#!/usr/bin/env python3
"""
Red Stone printer bridge (runs on the Raspberry Pi).

The Pi pretends to be a Bluetooth receipt printer. DoorDash, Skip and our
kitchen app all "print" to it over Bluetooth, and it passes each job, one at
a time, to the real Star printer plugged into it by USB, sending the
printer's answers (model, paper, cover...) back to whoever asked. Only the
Pi ever connects to the printer, so no app can hold it and block the others.

    DoorDash tablet --+
    Skip tablet ------+-- Bluetooth --> this Pi -- USB --> Star printer
    Kitchen app ------+

Pieces:
  Arbiter      whose turn it is: an app keeps the printer while it's sending
               (plus IDLE_RELEASE seconds of quiet), then the next one goes
  UsbPrinter   the USB connection to the Star (reconnects by itself)
  serve_client one Bluetooth connection (one tablet)
  Bluetooth    BlueZ over D-Bus: our name, always pairable, a "serial port"
               printer service, and auto-accepting pairing
  web page     http://redstone-bridge.local  status, settings, log

Settings live in /etc/redstone-bridge.json (also changeable on the web page).
Updates itself from GitHub (update.sh, every few minutes).
"""
import collections
import html
import json
import logging
import os
import select
import subprocess
import threading
import time
import urllib.parse

import escpos
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VERSION = "0.4.0"
CONFIG_PATH = os.environ.get("BRIDGE_CONFIG", "/etc/redstone-bridge.json")
DEFAULTS = {
    # the name tablets see: starts like the real Star's (TSP100IV-C0058) so apps
    # treat it as a Star; if an app won't accept it, use the exact real name
    "bt_name": "TSP100IV-Bridge",
    "pairing": True,  # let new tablets find and pair with the bridge
    # how pairing works. "DisplayYesNo": Android shows a 6-digit code and a
    # Pair button (the bridge accepts it by itself). This gives a "secure"
    # pairing, which Android needs before apps may open a printer connection.
    # ("NoInputNoOutput" pairs with no code, but apps then can't connect.)
    "pairing_mode": "DisplayYesNo",
    # "auto": a Star-like name (TSP..., Star...) passes Star's language straight
    # through; any other name (e.g. TM-m30III) = Epson mode: answer the apps'
    # Epson questions and translate their tickets into pictures for the Star.
    "mode": "auto",
    # Copy mode (testing): pass everything to a real Bluetooth printer at this
    # address and record both sides, to learn exactly what an app expects.
    "relay_mac": "",
    # Website tickets: the address from the kitchen (Settings > Printer setup,
    # "Copy"). The bridge checks it every few seconds, like the Star's own
    # CloudPRNT would, and prints new tickets by USB. Empty = off.
    "site_url": "",
    "site_poll_s": 5,
    "relay_channel": 1,
    "pin": "0000",  # PIN for pairing the Pi with that printer (often 0000 or 1234)
    "idle_release_s": 1.0,  # quiet time before the next app gets the printer
    "lock_wait_s": 120,  # how long an app waits for its turn
    "detailed_log": False,  # log the first bytes of everything (test prints only!)
    "web_port": 80,
}
SPP_UUID = "00001101-0000-1000-8000-00805f9b34fb"  # Bluetooth "serial port" (what printers use)
STAR_USB_VENDOR = 0x0519  # Star Micronics

log = logging.getLogger("bridge")


# ---------------------------------------------------------------- settings
class Config:
    def __init__(self, path=CONFIG_PATH):
        self.path = path
        self.data = dict(DEFAULTS)
        try:
            with open(path) as f:
                self.data.update(json.load(f))
        except FileNotFoundError:
            pass
        except Exception as e:  # a broken file shouldn't stop printing
            log.warning("config unreadable (%s), using defaults", e)

    def __getitem__(self, k):
        return self.data.get(k, DEFAULTS.get(k))

    def update(self, **kv):
        self.data.update(kv)
        try:
            with open(self.path, "w") as f:
                json.dump(self.data, f, indent=2)
        except Exception as e:
            log.warning("couldn't save settings: %s", e)


# ---------------------------------------------------------------- activity log
class Events:
    """The last few hundred things that happened, for the web page."""

    def __init__(self, keep=600):
        self.items = collections.deque(maxlen=keep)
        self.lock = threading.Lock()

    def add(self, who, what, data=b"", detailed=False):
        e = {"t": time.time(), "who": who, "what": what, "bytes": len(data)}
        if detailed and data:
            e["hex"] = data[:96].hex(" ")
        with self.lock:
            self.items.appendleft(e)
        log.info("%s: %s (%d bytes)", who, what, len(data))

    def recent(self, n=100):
        with self.lock:
            return list(self.items)[:n]


# ---------------------------------------------------------------- whose turn
class Arbiter:
    """One app at a time. An app gets the printer when it sends something and
    keeps it until it has been quiet for idle_release_s seconds (so a ticket
    sent in several pieces isn't mixed with another app's)."""

    def __init__(self, idle_release_s):
        self.idle = idle_release_s
        self.cond = threading.Condition()
        self.owner = None
        self.last = 0.0

    def acquire(self, client, wait_s):
        deadline = time.monotonic() + wait_s
        with self.cond:
            while self.owner is not None and self.owner is not client:
                if self._expired():
                    self._free()
                    continue
                left = deadline - time.monotonic()
                if left <= 0:
                    return False
                self.cond.wait(min(left, 0.1))
            self.owner = client
            self.last = time.monotonic()
            return True

    def touch(self, client):
        with self.cond:
            if self.owner is client:
                self.last = time.monotonic()

    def release(self, client):
        with self.cond:
            if self.owner is client:
                self._free()

    def current(self):
        with self.cond:
            if self.owner is not None and self._expired():
                self._free()
            return self.owner

    def _expired(self):
        return time.monotonic() - self.last > self.idle

    def _free(self):
        self.owner = None
        self.cond.notify_all()


# ---------------------------------------------------------------- one tablet
def is_status(pkt):
    """A Star "automatic status" packet (the printer's paper / cover / error
    report). Its first byte says how long it is: 0x2f -> 15 bytes."""
    if not pkt:
        return False
    h = pkt[0]
    if (h & 0x91) != 0x01:
        return False
    size = ((h >> 1) & 0x07) | ((h >> 2) & 0x08)
    return len(pkt) == size


class Client:
    """One Bluetooth connection, as a raw file descriptor (what BlueZ gives us)."""

    def __init__(self, fd, name):
        self.fd = fd
        self.name = name
        self.closed = False
        self.wlock = threading.Lock()
        self.since = time.time()
        self.jobs = 0
        self.bytes_in = 0
        self.last_status = None  # last status we passed on (copies aren't repeated)

    def recv(self, timeout=0.5):
        r, _, _ = select.select([self.fd], [], [], timeout)
        if not r:
            return None  # nothing yet
        data = os.read(self.fd, 4096)
        return data  # b"" = disconnected

    def send(self, data):
        with self.wlock:
            view = memoryview(data)
            while view:
                n = os.write(self.fd, view)
                view = view[n:]

    def close(self):
        if not self.closed:
            self.closed = True
            try:
                os.close(self.fd)
            except OSError:
                pass


REPLY_DELAY_S = 0.04  # how long the real TM-m30III took to answer


def epson_mode(config):
    m = str(config["mode"]).lower()
    if m in ("epson", "star"):
        return m == "epson"
    name = str(config["bt_name"]).lower()
    return not (name.startswith("tsp") or name.startswith("star"))


class Bridge:
    def __init__(self, config, printer, events):
        self.config = config
        self.printer = printer
        self.events = events
        self.arbiter = Arbiter(config["idle_release_s"])
        self.clients = []
        self.clock = threading.Lock()
        self.last_status = b""  # the printer's last answer nobody was waiting for
        # copy mode: a connection to the real printer, opened ahead of time so
        # the tablet never waits for it (DoorDash gives up after ~3 seconds)
        self.relay_sock = None
        self.relay_lock = threading.Lock()
        self.relay_busy = False
        threading.Thread(target=self.relay_keeper, daemon=True).start()

    @staticmethod
    def drop(sock):
        # shutdown first: a plain close() leaves the link open while another
        # thread is still waiting on it, and then the printer says "busy"
        try:
            sock.shutdown(2)
        except OSError:
            pass
        try:
            sock.close()
        except OSError:
            pass

    def relay_keeper(self):
        import socket
        wait = 0
        while True:
            time.sleep(1)
            mac = str(self.config["relay_mac"]).strip()
            with self.relay_lock:
                if not mac:
                    if self.relay_sock:
                        self.drop(self.relay_sock)
                        self.relay_sock = None
                    wait = 0
                    continue
                if self.relay_busy:
                    continue
                if self.relay_sock:
                    # the printer hung up while idle? (readable + empty = closed)
                    try:
                        r, _, _ = select.select([self.relay_sock], [], [], 0)
                        if r and not self.relay_sock.recv(4096, socket.MSG_DONTWAIT):
                            raise OSError("closed")
                    except OSError:
                        self.drop(self.relay_sock)
                        self.relay_sock = None
                    continue
            if wait > 0:
                wait -= 1
                continue
            sock = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_STREAM, socket.BTPROTO_RFCOMM)
            sock.settimeout(15)
            try:
                sock.connect((mac, int(self.config["relay_channel"])))
                sock.settimeout(None)
            except OSError as e:
                self.drop(sock)
                self.events.add("Bridge", f"copy mode: can't reach the real printer {mac} yet ({e}), trying again in 10 seconds")
                wait = 10
                continue
            with self.relay_lock:
                if self.relay_sock or self.relay_busy or str(self.config["relay_mac"]).strip() != mac:
                    self.drop(sock)
                else:
                    self.relay_sock = sock
                    self.events.add("Bridge", f"copy mode: connected to the real printer {mac}, ready for a tablet")

    # After a tablet sends something, pass the printer's answer back to it.
    # Over USB this Star repeats its status every time it's read, so only read
    # for a moment after each send, and don't pass on repeated status copies
    # (a flood of them buries the real answer and the app gives up).
    def forward_replies(self, client, sent=b"", window_s=0.6):
        # a short message (a question, not a ticket) or Star's "send me your
        # status" (ESC ACK SOH) always gets one status back, even if unchanged
        asked = len(sent) <= 32 or b"\x1b\x06\x01" in sent
        dups = 0
        for pkt in self.printer.read_replies(window_s):
            if is_status(pkt):
                if asked:
                    asked = False  # answer this one, then skip repeats
                elif pkt == client.last_status:
                    dups += 1
                    if dups >= 2:
                        break  # nothing new to say
                    continue
                client.last_status = pkt
            try:
                client.send(pkt)
            except OSError:
                return
            self.events.add(client.name, "printer answered", pkt, self.config["detailed_log"])

    # (older path, kept for tests) a reply goes to whoever has the printer
    def on_printer_reply(self, data):
        owner = self.arbiter.current()
        if owner is not None and not owner.closed:
            try:
                owner.send(data)
                self.events.add(owner.name, "printer answered", data, self.config["detailed_log"])
                return
            except OSError:
                pass
        self.last_status = data[-64:]

    def print_page(self, who, rows):
        """a translated ticket -> the Star (waits its turn like everyone else)"""
        me = Client(-1, f"{who} (translated)")
        if not self.arbiter.acquire(me, self.config["lock_wait_s"]):
            self.events.add(who, "translated ticket: printer busy too long, dropped")
            return
        try:
            self.printer.write(escpos.star_page(rows))
            self.events.add(who, f"printed a translated ticket ({len(rows)} dot rows)")
        except Exception as e:
            self.events.add(who, f"printer error: {e}")
        finally:
            self.arbiter.release(me)

    def serve_epson(self, client):
        """Epson mode: answer the app ourselves, translate its tickets"""
        detailed = self.config["detailed_log"]
        tr = escpos.EpsonTranslator(lambda what, data=b"": self.events.add(client.name, what, data, detailed))
        while True:
            data = client.recv(0.5)
            if data is None:
                page = tr.take_page_if_idle()
                if page:
                    self.print_page(client.name, page)
                continue
            if not data:
                break
            client.bytes_in += len(data)
            self.events.add(client.name, "sent (Epson)", data, detailed)
            answers, pages = tr.feed(data)
            # Answer like the real printer: after a short pause, and together
            # with the answers to anything else the app sent meanwhile
            # (it answered "14 00 00 0f 16" in one go, ~50 ms later).
            if answers:
                deadline = time.monotonic() + REPLY_DELAY_S
                while (left := deadline - time.monotonic()) > 0:
                    more = client.recv(left)
                    if more is None:
                        break
                    if not more:
                        break
                    client.bytes_in += len(more)
                    self.events.add(client.name, "sent (Epson)", more, detailed)
                    a2, p2 = tr.feed(more)
                    answers += a2
                    pages += p2
                client.send(answers)
                self.events.add(client.name, "we answered", answers, detailed)
            for page in pages:
                client.jobs += 1
                self.print_page(client.name, page)
        page = tr._flush_page()  # it hung up with something unprinted
        if page:
            self.print_page(client.name, page)

    def serve_relay(self, client):
        """Copy mode: tablet <-> real printer, recording both sides"""
        import socket

        mac = str(self.config["relay_mac"]).strip()
        with self.relay_lock:
            real, self.relay_sock = self.relay_sock, None
            self.relay_busy = True
        try:
            if real is None:
                # not ready yet: connect now (the tablet may give up meanwhile)
                real = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_STREAM, socket.BTPROTO_RFCOMM)
                real.settimeout(15)
                try:
                    real.connect((mac, int(self.config["relay_channel"])))
                except OSError as e:
                    self.events.add(client.name, f"copy mode: couldn't connect to the printer {mac} ({e})")
                    self.drop(real)
                    return
                real.settimeout(None)
            self.events.add(client.name, f"copy mode: talking to the real printer {mac}")
            stop = threading.Event()

            def printer_to_tablet():
                try:
                    while not stop.is_set():
                        r, _, _ = select.select([real], [], [], 0.5)
                        if not r:
                            continue
                        data = real.recv(4096)
                        if not data:
                            self.events.add(client.name, "copy mode: the real printer hung up")
                            break
                        client.send(data)
                        self.events.add(client.name, "REAL PRINTER answered", data, True)
                except OSError:
                    pass
                stop.set()

            t = threading.Thread(target=printer_to_tablet, daemon=True)
            t.start()
            try:
                while not stop.is_set():
                    data = client.recv(0.5)
                    if data is None:
                        continue
                    if not data:
                        break
                    client.bytes_in += len(data)
                    self.events.add(client.name, "app sent", data, True)
                    real.sendall(data)
            finally:
                stop.set()
                t.join(2)
                self.drop(real)
        finally:
            with self.relay_lock:
                self.relay_busy = False

    def serve_client(self, client):
        with self.clock:
            self.clients.append(client)
        if str(self.config["relay_mac"]).strip():
            self.events.add(client.name, f"connected (copy mode -> {self.config['relay_mac']})")
            try:
                self.serve_relay(client)
            except OSError as e:
                self.events.add(client.name, f"connection ended after {client.bytes_in} bytes ({e})")
            finally:
                client.close()
                with self.clock:
                    if client in self.clients:
                        self.clients.remove(client)
                self.events.add(client.name, "disconnected")
            return
        self.events.add(client.name, "connected" + (" (Epson mode)" if epson_mode(self.config) else ""))
        if epson_mode(self.config):
            try:
                self.serve_epson(client)
            except OSError as e:
                self.events.add(client.name, f"connection ended after {client.bytes_in} bytes ({e})")
            finally:
                client.close()
                with self.clock:
                    if client in self.clients:
                        self.clients.remove(client)
                self.events.add(client.name, "disconnected")
            return
        busy = False
        try:
            while True:
                data = client.recv(0.5)
                if data is None:
                    if busy and self.arbiter.current() is not client:
                        busy = False  # its turn ended
                    continue
                if not data:
                    break
                client.bytes_in += len(data)
                if not self.arbiter.acquire(client, self.config["lock_wait_s"]):
                    self.events.add(client.name, "gave up waiting for the printer", data)
                    continue
                if not busy:
                    busy = True
                    client.jobs += 1
                    self.events.add(client.name, "printing", data, self.config["detailed_log"])
                elif self.config["detailed_log"]:
                    self.events.add(client.name, "sent", data, True)
                try:
                    self.printer.write(data)
                    self.forward_replies(client, data)
                except Exception as e:
                    self.events.add(client.name, f"printer error: {e}")
                self.arbiter.touch(client)
        except OSError as e:
            secs = time.time() - client.since
            if client.bytes_in == 0:
                self.events.add(client.name, f"hung up after {secs:.1f}s without sending anything ({e})")
            else:
                self.events.add(client.name, f"connection error after {client.bytes_in} bytes ({e})")
        finally:
            self.arbiter.release(client)
            client.close()
            with self.clock:
                if client in self.clients:
                    self.clients.remove(client)
            self.events.add(client.name, "disconnected")

    def start_client(self, fd, name):
        c = Client(fd, name)
        threading.Thread(target=self.serve_client, args=(c,), daemon=True, name=f"client-{name}").start()
        return c


# ---------------------------------------------------------------- the Star, by USB
class UsbPrinter:
    """The Star printer on USB (bulk out = to the printer, bulk in = its answers).
    Keeps trying to (re)connect; a reader thread passes answers to on_reply."""

    def __init__(self, events, on_reply):
        self.events = events
        self.on_reply = on_reply
        self.dev = self.ep_out = self.ep_in = None
        self.name = ""
        self.status = b""
        self.wlock = threading.Lock()
        self.rlock = threading.Lock()

    @property
    def connected(self):
        return self.ep_out is not None

    def _connect(self):
        import usb.core
        import usb.util

        dev = usb.core.find(idVendor=STAR_USB_VENDOR)
        if dev is None:
            return False
        try:
            dev.set_configuration()
        except Exception:
            pass  # already configured
        cfg = dev.get_active_configuration()
        for intf in cfg:
            out_ep = usb.util.find_descriptor(
                intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_OUT
                and usb.util.endpoint_type(e.bmAttributes) == usb.util.ENDPOINT_TYPE_BULK
            )
            in_ep = usb.util.find_descriptor(
                intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_IN
                and usb.util.endpoint_type(e.bmAttributes) == usb.util.ENDPOINT_TYPE_BULK
            )
            if out_ep is None:
                continue
            try:
                if dev.is_kernel_driver_active(intf.bInterfaceNumber):
                    dev.detach_kernel_driver(intf.bInterfaceNumber)  # (the "usblp" driver)
            except Exception:
                pass
            usb.util.claim_interface(dev, intf.bInterfaceNumber)
            self.dev, self.ep_out, self.ep_in = dev, out_ep, in_ep
            try:
                self.name = f"{usb.util.get_string(dev, dev.iManufacturer)} {usb.util.get_string(dev, dev.iProduct)}"
            except Exception:
                self.name = "Star printer"
            self.events.add("USB", f"printer connected: {self.name}")
            return True
        return False

    def _drop(self, why):
        if self.connected:
            self.events.add("USB", f"printer disconnected ({why})")
        self.dev = self.ep_out = self.ep_in = None

    def write(self, data):
        if not self.connected:
            raise IOError("printer not connected by USB")
        with self.wlock:
            try:
                for i in range(0, len(data), 4096):
                    self.ep_out.write(data[i : i + 4096], timeout=15000)
            except Exception as e:
                self._drop(str(e))
                raise

    def read_replies(self, window_s):
        """the printer's answers for the next window_s seconds (one packet at a time)"""
        if self.ep_in is None:
            return
        deadline = time.monotonic() + window_s
        with self.rlock:
            while time.monotonic() < deadline:
                try:
                    data = bytes(self.ep_in.read(512, timeout=100))
                except Exception as e:
                    if "timeout" in str(e).lower() or "timed out" in str(e).lower():
                        continue
                    self._drop(str(e))
                    return
                if data:
                    yield data

    def run(self):
        """keep the USB connection up; check the printer's status now and then"""
        while True:
            if not self.connected:
                try:
                    if not self._connect():
                        time.sleep(3)
                        continue
                except Exception as e:
                    log.warning("USB connect failed: %s", e)
                    time.sleep(3)
                    continue
            time.sleep(5)
            try:
                for pkt in self.read_replies(0.2):
                    self.status = pkt
                    break
            except Exception:
                pass


# ---------------------------------------------------------------- Bluetooth (BlueZ over D-Bus)
def run_bluetooth(bridge, config, events):
    import dbus
    import dbus.mainloop.glib
    import dbus.service
    from gi.repository import GLib

    dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
    bus = dbus.SystemBus()

    def device_name(path):
        try:
            props = dbus.Interface(bus.get_object("org.bluez", path), "org.freedesktop.DBus.Properties")
            return str(props.Get("org.bluez.Device1", "Alias"))
        except Exception:
            return str(path).split("/")[-1]

    def trust(path):
        try:
            props = dbus.Interface(bus.get_object("org.bluez", path), "org.freedesktop.DBus.Properties")
            props.Set("org.bluez.Device1", "Trusted", True)
        except Exception:
            pass

    class Profile(dbus.service.Object):
        @dbus.service.method("org.bluez.Profile1", in_signature="oha{sv}", out_signature="")
        def NewConnection(self, device, fd, props):
            trust(device)
            details = ", ".join(f"{k}={v}" for k, v in dict(props).items()) or "no details"
            events.add(device_name(device), f"opening the printer connection ({details})")
            bridge.start_client(fd.take(), device_name(device))

        @dbus.service.method("org.bluez.Profile1", in_signature="o", out_signature="")
        def RequestDisconnection(self, device):
            pass

        @dbus.service.method("org.bluez.Profile1", in_signature="", out_signature="")
        def Release(self):
            pass

    class Agent(dbus.service.Object):
        """accepts pairing without a code (like most receipt printers)"""

        @dbus.service.method("org.bluez.Agent1", in_signature="", out_signature="")
        def Release(self):
            pass

        @dbus.service.method("org.bluez.Agent1", in_signature="o", out_signature="s")
        def RequestPinCode(self, device):
            trust(device)
            pin = str(config["pin"] or "0000")
            events.add(device_name(device), f"pairing: asked for a PIN, gave {pin}")
            return pin

        @dbus.service.method("org.bluez.Agent1", in_signature="o", out_signature="u")
        def RequestPasskey(self, device):
            trust(device)
            events.add(device_name(device), "pairing: asked for a passkey")
            return dbus.UInt32(0)

        @dbus.service.method("org.bluez.Agent1", in_signature="ouq", out_signature="")
        def DisplayPasskey(self, device, passkey, entered):
            pass

        @dbus.service.method("org.bluez.Agent1", in_signature="os", out_signature="")
        def DisplayPinCode(self, device, pincode):
            pass

        @dbus.service.method("org.bluez.Agent1", in_signature="ou", out_signature="")
        def RequestConfirmation(self, device, passkey):
            trust(device)
            events.add(device_name(device), f"pairing: confirmed code {passkey}")

        @dbus.service.method("org.bluez.Agent1", in_signature="o", out_signature="")
        def RequestAuthorization(self, device):
            trust(device)
            events.add(device_name(device), "pairing: accepted (no code)")

        @dbus.service.method("org.bluez.Agent1", in_signature="os", out_signature="")
        def AuthorizeService(self, device, uuid):
            trust(device)
            events.add(device_name(device), f"allowed service {uuid}")

        @dbus.service.method("org.bluez.Agent1", in_signature="", out_signature="")
        def Cancel(self):
            pass

    profile = Profile(bus, "/redstone/printer")
    agent = Agent(bus, "/redstone/agent")
    pm = dbus.Interface(bus.get_object("org.bluez", "/org/bluez"), "org.bluez.ProfileManager1")
    pm.RegisterProfile(
        profile,
        SPP_UUID,
        {
            "Name": "Serial Port",
            "Role": "server",
            "Channel": dbus.UInt16(1),
            "RequireAuthentication": False,
            "RequireAuthorization": False,
            "AutoConnect": True,
        },
    )
    am = dbus.Interface(bus.get_object("org.bluez", "/org/bluez"), "org.bluez.AgentManager1")
    am.RegisterAgent(agent, str(config["pairing_mode"]))
    am.RequestDefaultAgent(agent)
    apply_adapter_settings(bus, config, events)
    events.add("Bluetooth", f'ready as "{config["bt_name"]}"')
    GLib.MainLoop().run()


def apply_adapter_settings(bus, config, events):
    """name, always visible and pairable (if pairing is on)"""
    import dbus

    try:
        om = dbus.Interface(bus.get_object("org.bluez", "/"), "org.freedesktop.DBus.ObjectManager")
        for path, ifaces in om.GetManagedObjects().items():
            if "org.bluez.Adapter1" not in ifaces:
                continue
            props = dbus.Interface(bus.get_object("org.bluez", path), "org.freedesktop.DBus.Properties")
            props.Set("org.bluez.Adapter1", "Powered", True)
            props.Set("org.bluez.Adapter1", "Alias", config["bt_name"])
            props.Set("org.bluez.Adapter1", "DiscoverableTimeout", dbus.UInt32(0))
            props.Set("org.bluez.Adapter1", "PairableTimeout", dbus.UInt32(0))
            props.Set("org.bluez.Adapter1", "Discoverable", bool(config["pairing"]))
            props.Set("org.bluez.Adapter1", "Pairable", bool(config["pairing"]))
    except Exception as e:
        events.add("Bluetooth", f"couldn't apply settings: {e}")


# ---------------------------------------------------------------- printing pictures on the Star
# The same test picture in the printer languages a Star might use. The test
# buttons on the status page print each one; whichever comes out clean is the
# one the bridge will use for our website tickets and translated app tickets.
DOTS = 576  # 80 mm paper = 576 dots wide (72 bytes per row)


def test_rows(height=240):
    """rows of 72 bytes: a black bar, stripes, a checkerboard, then a wedge"""
    rows = []
    for y in range(height):
        if y < 40:
            row = bytes([0xFF] * 72)
        elif y < 100:
            row = bytes([0xFF if (y // 6) % 2 == 0 else 0x00] * 72)
        elif y < 170:
            row = bytes([0xF0 if (y // 8) % 2 == 0 else 0x0F] * 72)
        else:
            filled = int((y - 170) / 70 * 72)
            row = bytes([0xFF] * filled + [0x00] * (72 - filled))
        rows.append(row)
    return rows


def star_prnt_image(rows, cut=True):
    """StarPRNT: ESC GS S (raster image), then cut"""
    w = len(rows[0])
    h = len(rows)
    out = bytearray(b"\x1b\x40")  # initialize
    out += b"\x1b\x1d\x53\x01" + bytes([w & 0xFF, w >> 8, h & 0xFF, h >> 8, 0]) + b"".join(rows)
    out += b"\n\n\n"
    if cut:
        out += b"\x1b\x64\x02"  # feed and partial cut
    return bytes(out)


def star_graphic_raster(rows, cut=True):
    """Star Graphic mode (raster): ESC * r ... b n1 n2 data, then form feed"""
    out = bytearray(b"\x1b*rR" + b"\x1b*rA" + b"\x1b*rP0\x00")
    if cut:
        out += b"\x1b*rE13\x00"  # end-of-page action: cut
    for r in rows:
        out += b"b" + bytes([len(r) & 0xFF, len(r) >> 8]) + r
    out += b"\x1b\x0c\x00" + b"\x1b*rB"  # form feed (prints + cuts), leave raster mode
    return bytes(out)


def escpos_image(rows, cut=True):
    """ESC/POS (Epson): GS v 0, then cut (in case the printer is set to ESC/POS)"""
    w = len(rows[0])
    h = len(rows)
    out = bytearray(b"\x1b\x40")
    out += b"\x1d\x76\x30\x00" + bytes([w & 0xFF, w >> 8, h & 0xFF, h >> 8]) + b"".join(rows)
    out += b"\n\n\n"
    if cut:
        out += b"\x1d\x56\x42\x00"
    return bytes(out)


TEST_FORMATS = {
    "a": ("Test A (StarPRNT)", star_prnt_image),
    "b": ("Test B (Star raster)", star_graphic_raster),
    "c": ("Test C (ESC/POS)", escpos_image),
}


class WebsiteTickets:
    """Our website's kitchen tickets -> the Star (by USB).

    Speaks the same CloudPRNT conversation as the printer itself
    (pages/api/cloudprnt.js): POST "anything to print?", GET the ticket
    picture, print it, DELETE "done" (or the error, so it's tried again)."""

    MAC = "pi:redstone-bridge"

    def __init__(self, bridge):
        self.bridge = bridge
        self.events = bridge.events
        self.config = bridge.config
        self.state = {"ok": None, "last_check": 0, "last_error": "", "printed": 0, "last_print": 0}
        self.poke = threading.Event()
        threading.Thread(target=self.run, daemon=True).start()

    def url(self):
        return str(self.config["site_url"]).strip()

    @staticmethod
    def with_params(base, params):
        q = urllib.parse.urlencode(params)
        return base + ("&" if "?" in base else "?") + q

    @staticmethod
    def http(method, url, body=None, ctype=None):
        import urllib.error
        import urllib.request

        req = urllib.request.Request(url, data=body, method=method)
        if ctype:
            req.add_header("Content-Type", ctype)
        req.add_header("User-Agent", "RedStoneBridge/" + VERSION)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read() if e.fp else b""

    def run(self):
        last_err = ""
        while True:
            self.poke.wait(max(2, int(self.config["site_poll_s"])))
            self.poke.clear()
            if not self.url():
                self.state["ok"] = None
                continue
            try:
                self.check_once()
                self.state.update(ok=True, last_error="")
                if last_err:
                    self.events.add("Website", "reaching the website again")
                last_err = ""
            except Exception as e:
                msg = str(e) or e.__class__.__name__
                self.state.update(ok=False, last_error=msg)
                if msg != last_err:  # don't fill the log with the same error
                    self.events.add("Website", f"problem: {msg}")
                last_err = msg

    def check_once(self):
        base = self.url()
        printer = self.bridge.printer
        status = "200 OK" if printer.connected else "503 Printer not connected to the Pi"
        body = json.dumps({"statusCode": status, "printerMAC": self.MAC, "printingInProgress": False}).encode()
        code, data = self.http("POST", base, body, "application/json")
        self.state["last_check"] = time.time()
        if code == 401:
            raise Exception("the website refused the address (copy it again from the kitchen Settings)")
        if code != 200:
            raise Exception(f"website answered {code}")
        reply = json.loads(data or b"{}")
        if not reply.get("jobReady") or not printer.connected:
            return
        token = str(reply.get("jobToken") or "")
        q = {"type": "image/png", "mac": self.MAC}
        if token:
            q["token"] = token
        code, png = self.http("GET", self.with_params(base, q))
        if code == 404:
            return  # someone else (the kitchen app) took it
        if code != 200:
            raise Exception(f"ticket download answered {code}")
        error = None
        try:
            rows = png_rows(png)
            error = self.print_rows(rows)
        except Exception as e:
            error = f"couldn't read the ticket picture ({e})"
        done = {"code": "200 OK" if error is None else "520 " + error[:80], "mac": self.MAC}
        if token:
            done["token"] = token
        self.http("DELETE", self.with_params(base, done))
        if error is None:
            self.state["printed"] += 1
            self.state["last_print"] = time.time()
            self.events.add("Website", f"printed a ticket ({len(rows)} dot rows)")
            self.poke.set()  # more waiting? check again right away
        else:
            self.events.add("Website", f"ticket not printed: {error}")

    def print_rows(self, rows):
        bridge = self.bridge
        me = Client(-1, "Website ticket")
        if not bridge.arbiter.acquire(me, bridge.config["lock_wait_s"]):
            return "printer busy too long (an app kept printing)"
        try:
            bridge.printer.write(escpos.star_page(rows))
            return None
        except Exception as e:
            return f"printer error: {e}"
        finally:
            bridge.arbiter.release(me)


def png_rows(png):
    """a ticket picture -> rows of printer dots (576 wide, 1 = black)"""
    import io

    from PIL import Image

    img = Image.open(io.BytesIO(png))
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
        bg.alpha_composite(img)
        img = bg
    img = img.convert("L")
    w, h = img.size
    if w > escpos.DOTS:
        h = max(1, round(h * escpos.DOTS / w))
        img = img.resize((escpos.DOTS, h))
        w = escpos.DOTS
    page = Image.new("L", (escpos.DOTS, h), 255)
    page.paste(img, ((escpos.DOTS - w) // 2, 0))
    bw = page.point(lambda v: 255 if v < 128 else 0).convert("1", dither=Image.Dither.NONE)
    raw = bw.tobytes()
    rb = escpos.ROW_BYTES
    return [raw[i * rb : (i + 1) * rb] for i in range(h)]


def print_test(bridge, which):
    label, make = TEST_FORMATS[which]
    data = make(test_rows())
    me = Client(-1, f"Status page {label}")
    if not bridge.arbiter.acquire(me, 30):
        bridge.events.add("Status page", f"{label}: printer busy, try again")
        return
    try:
        bridge.printer.write(data)
        bridge.events.add("Status page", f"{label}: sent", data[:40], bridge.config["detailed_log"])
    except Exception as e:
        bridge.events.add("Status page", f"{label}: printer error: {e}")
    finally:
        bridge.arbiter.release(me)


SCAN = {"running": False, "found": []}  # Bluetooth devices nearby (copy mode)


def scan_nearby(events):
    """look for Bluetooth devices for 15 seconds"""
    if SCAN["running"]:
        return
    SCAN["running"] = True
    events.add("Bluetooth", "scanning for printers nearby (15 seconds)...")
    try:
        subprocess.run(["bluetoothctl", "--timeout", "15", "scan", "on"], capture_output=True, text=True, timeout=30)
        out = subprocess.run(["bluetoothctl", "devices"], capture_output=True, text=True, timeout=10).stdout
        found = []
        for line in out.splitlines():
            parts = line.split(" ", 2)
            if len(parts) >= 2 and parts[0] == "Device":
                found.append({"mac": parts[1], "name": parts[2] if len(parts) > 2 else parts[1]})
        SCAN["found"] = found
        events.add("Bluetooth", f"scan done: {len(found)} device(s)")
    except Exception as e:
        events.add("Bluetooth", f"scan failed: {e}")
    finally:
        SCAN["running"] = False


def paired_macs():
    try:
        out = subprocess.run(["bluetoothctl", "devices", "Paired"], capture_output=True, text=True, timeout=10).stdout
    except Exception:
        return []
    return [ln.split()[1] for ln in out.splitlines() if ln.startswith("Device ") and len(ln.split()) > 1]


def start_copying(config, events, mac):
    """pair with the real printer and send everything to it"""
    events.add("Bluetooth", f"pairing with the real printer {mac} (PIN {config['pin']})...")
    r = subprocess.run(["bluetoothctl", "pair", mac], capture_output=True, text=True, timeout=40)
    subprocess.run(["bluetoothctl", "trust", mac], capture_output=True, text=True, timeout=10)
    tail = (r.stdout + r.stderr).strip().splitlines()[-1:] or [""]
    events.add("Bluetooth", f"pairing result: {tail[0]}")
    config.update(relay_mac=mac)
    events.add("Bridge", f"copy mode ON: tablets' printing now goes to {mac} and is recorded")


def forget_paired(events):
    """remove every paired tablet (they then pair again from scratch)"""
    try:
        out = subprocess.run(["bluetoothctl", "devices", "Paired"], capture_output=True, text=True, timeout=10).stdout
        macs = [line.split()[1] for line in out.splitlines() if line.startswith("Device ")]
        for mac in macs:
            subprocess.run(["bluetoothctl", "remove", mac], capture_output=True, text=True, timeout=10)
        events.add("Bluetooth", f"forgot {len(macs)} paired tablet(s); pair them again")
    except Exception as e:
        events.add("Bluetooth", f"couldn't forget paired tablets: {e}")


def set_bt_name_and_pairing(config, events):
    """called from the web page after a settings change"""
    try:
        import dbus

        apply_adapter_settings(dbus.SystemBus(), config, events)
        events.add("Bluetooth", f'name "{config["bt_name"]}", pairing {"on" if config["pairing"] else "off"}')
    except Exception as e:
        events.add("Bluetooth", f"couldn't change settings: {e}")


# ---------------------------------------------------------------- web page
PAGE = """<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Red Stone Printer Bridge</title>
<style>
body{{font-family:-apple-system,system-ui,Roboto,sans-serif;margin:0;padding:16px;background:#eef3fb;color:#111}}
h1{{font-size:24px;margin:0 0 12px}} h2{{font-size:18px;margin:18px 0 8px}}
.card{{background:#fff;border-radius:16px;padding:14px 16px;margin-bottom:12px;box-shadow:0 2px 10px rgba(0,0,0,.06)}}
.ok{{color:#0b7a3b;font-weight:700}} .bad{{color:#c62828;font-weight:700}}
table{{width:100%;border-collapse:collapse;font-size:15px}} td{{padding:6px 4px;border-top:1px solid #eee;vertical-align:top}}
.t{{color:#666;white-space:nowrap}} code{{font-size:12px;word-break:break-all;color:#555}}
input[type=text]{{font-size:17px;padding:8px 12px;border:1px solid #ccc;border-radius:999px;width:260px;max-width:100%}}
button{{font-size:16px;font-weight:700;padding:9px 18px;border:0;border-radius:999px;background:#0b1f44;color:#fff;margin-top:6px}}
label{{display:block;margin:8px 0}}
</style>
<script>
// refresh every few seconds, but not while something is being typed
var editing = false;
document.addEventListener("input", function () {{ editing = true; }});
setInterval(function () {{
  var a = document.activeElement;
  if (!editing && !(a && a.tagName === "INPUT")) location.reload();
}}, {refresh}000);
</script></head><body>
<h1>Red Stone Printer Bridge</h1>
<div class="card">
<div>Printer (USB): {printer}</div>
<div>Bluetooth name: <b>{bt_name}</b> &nbsp; Pairing: {pairing}</div>
<div>Connected tablets: {clients}</div>
<div>Using the printer now: {owner}</div>
<div class="t">Version {version}, running since {since}</div>
</div>
{site_card}
<div class="card"><h2>Settings</h2>
<form method="post" action="/settings">
<label>Bluetooth name (what tablets see)<br><input type="text" name="bt_name" value="{bt_name_attr}"></label>
<label><input type="checkbox" name="pairing" {pairing_checked}> Let new tablets pair</label>
<label><input type="checkbox" name="detailed_log" {detailed_checked}> Detailed log (only for test prints: it records ticket contents)</label>
<button type="submit">Save</button>
</form>
<form method="post" action="/forget" onsubmit="return confirm('Forget all paired tablets? They will need to pair again.')">
<button type="submit" style="background:#c62828">Forget paired tablets</button>
</form></div>
{copy_card}
<div class="card"><h2>Printer language test</h2>
<p>Tap each one and note which prints a clean black bar, stripes, checkers and a wedge, then cuts.</p>
<form method="post" action="/test-a" style="display:inline"><button type="submit">Test A</button></form>
<form method="post" action="/test-b" style="display:inline"><button type="submit">Test B</button></form>
<form method="post" action="/test-c" style="display:inline"><button type="submit">Test C</button></form>
</div>
<div class="card"><h2>Activity (newest first)</h2>
<table>{rows}</table>
<p><a href="/log.json">Download the log</a> &nbsp; <a href="/system">System log</a></p></div>
</body></html>"""


def make_handler(bridge, config, events, printer, started):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, code, body, ctype="text/html; charset=utf-8"):
            b = body.encode() if isinstance(body, str) else body
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(b)

        def do_GET(self):
            if self.path.startswith("/log.json"):
                return self._send(200, json.dumps(events.recent(300), indent=1), "application/json")
            if self.path.startswith("/system"):
                out = []
                for title, cmd in (
                    ("Bluetooth log", ["journalctl", "-u", "bluetooth", "-n", "60", "--no-pager"]),
                    ("Bridge log", ["journalctl", "-u", "redstone-bridge", "-n", "60", "--no-pager"]),
                    ("Paired tablets", ["bluetoothctl", "devices", "Paired"]),
                    ("Bluetooth adapter", ["bluetoothctl", "show"]),
                ) + tuple(
                    (f"Device {m}", ["bluetoothctl", "info", m])
                    for m in paired_macs()
                ):
                    try:
                        r = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
                        text = (r.stdout or "") + (r.stderr or "")
                    except Exception as e:
                        text = str(e)
                    out.append(f"===== {title} =====\n{text}")
                return self._send(200, "\n\n".join(out), "text/plain; charset=utf-8")
            if self.path.startswith("/status.json"):
                return self._send(200, json.dumps(status()), "application/json")
            rows = []
            for e in events.recent(120):
                t = time.strftime("%I:%M:%S %p", time.localtime(e["t"]))
                extra = f'<br><code>{html.escape(e["hex"])}</code>' if e.get("hex") else ""
                size = f' ({e["bytes"]} bytes)' if e["bytes"] else ""
                rows.append(
                    f'<tr><td class="t">{t}</td><td><b>{html.escape(e["who"])}</b></td>'
                    f'<td>{html.escape(e["what"])}{size}{extra}</td></tr>'
                )
            st = status()
            self._send(
                200,
                PAGE.format(
                    refresh=5,
                    printer=f'<span class="ok">{html.escape(st["printer"])}</span>' if st["printer_ok"] else '<span class="bad">not found, check the USB cable and that the printer is on</span>',
                    bt_name=html.escape(config["bt_name"]),
                    bt_name_attr=html.escape(config["bt_name"], quote=True),
                    pairing="on" if config["pairing"] else "off",
                    clients=html.escape(", ".join(st["clients"]) or "none"),
                    owner=html.escape(st["owner"] or "nobody"),
                    version=VERSION,
                    since=time.strftime("%b %d %I:%M %p", time.localtime(started)),
                    pairing_checked="checked" if config["pairing"] else "",
                    detailed_checked="checked" if config["detailed_log"] else "",
                    rows="".join(rows) or "<tr><td>Nothing yet.</td></tr>",
                    copy_card=copy_card(),
                    site_card=site_card(),
                ),
            )

        def do_POST(self):
            if self.path.startswith("/copy-"):
                n = int(self.headers.get("Content-Length") or 0)
                form = urllib.parse.parse_qs(self.rfile.read(n).decode())
                if self.path.startswith("/copy-scan"):
                    pin = (form.get("pin", [""])[0] or "0000").strip()[:16]
                    config.update(pin=pin)
                    threading.Thread(target=scan_nearby, args=(events,), daemon=True).start()
                elif self.path.startswith("/copy-use"):
                    mac = (form.get("mac", [""])[0]).strip()[:17]
                    threading.Thread(target=start_copying, args=(config, events, mac), daemon=True).start()
                elif self.path.startswith("/copy-stop"):
                    config.update(relay_mac="")
                    events.add("Bridge", "copy mode OFF")
                self.send_response(303)
                self.send_header("Location", "/")
                self.end_headers()
                return
            if self.path.startswith("/test-"):
                which = self.path[len("/test-") :][:1]
                if which in TEST_FORMATS:
                    print_test(bridge, which)
                self.send_response(303)
                self.send_header("Location", "/")
                self.end_headers()
                return
            if self.path.startswith("/site"):
                n = int(self.headers.get("Content-Length") or 0)
                form = urllib.parse.parse_qs(self.rfile.read(n).decode())
                url = (form.get("site_url", [""])[0]).strip()[:500]
                if url == "off":
                    config.update(site_url="")
                    events.add("Website", "website tickets turned off")
                elif url.startswith("https://") or url.startswith("http://"):
                    config.update(site_url=url)
                    events.add("Website", f"website address saved ({urllib.parse.urlsplit(url).netloc})")
                    bridge.website.poke.set()
                elif url:
                    events.add("Website", "that doesn't look like a website address (it should start with https://)")
                self.send_response(303)
                self.send_header("Location", "/")
                self.end_headers()
                return
            if self.path.startswith("/forget"):
                forget_paired(events)
                self.send_response(303)
                self.send_header("Location", "/")
                self.end_headers()
                return
            if not self.path.startswith("/settings"):
                return self._send(404, "not found")
            n = int(self.headers.get("Content-Length") or 0)
            form = urllib.parse.parse_qs(self.rfile.read(n).decode())
            name = (form.get("bt_name", [""])[0] or config["bt_name"]).strip()[:40]
            config.update(bt_name=name, pairing="pairing" in form, detailed_log="detailed_log" in form)
            set_bt_name_and_pairing(config, events)
            self.send_response(303)
            self.send_header("Location", "/")
            self.end_headers()

    def site_card():
        site = bridge.website
        url = str(config["site_url"]).strip()
        st = site.state
        parts = ['<div class="card"><h2>Website tickets</h2>']
        if not url:
            parts.append('<p class="bad">Off: no website address yet.</p>'
                         "<p>In the kitchen: Settings, Printer setup (one time), tap Copy next to the address. "
                         "Paste it here and Save.</p>")
        else:
            shown = html.escape(urllib.parse.urlsplit(url).netloc or url[:40])
            if st["ok"] is None:
                parts.append(f"<p>Checking {shown}...</p>")
            elif st["ok"]:
                last = time.strftime("%I:%M:%S %p", time.localtime(st["last_check"]))
                parts.append(f'<p><span class="ok">Working</span>: checks {shown} every {int(config["site_poll_s"])} seconds (last {last}).</p>')
            else:
                parts.append(f'<p class="bad">Problem: {html.escape(st["last_error"])}</p>')
            if st["printed"]:
                when = time.strftime("%I:%M %p", time.localtime(st["last_print"]))
                parts.append(f"<p>Printed {st['printed']} ticket(s) since starting, last at {when}.</p>")
        parts.append('<form method="post" action="/site"><label>Website print address<br>'
                     '<input type="text" name="site_url" placeholder="Paste the address here" autocomplete="off" style="width:100%"></label>'
                     '<button type="submit">Save</button></form>')
        if url:
            parts.append('<form method="post" action="/site" onsubmit="return confirm(\'Stop printing website tickets on this Pi?\')">'
                         '<input type="hidden" name="site_url" value="off"><button type="submit" style="background:#c62828">Turn off</button></form>')
        parts.append("</div>")
        return "".join(parts)

    def copy_card():
        relay = str(config["relay_mac"]).strip()
        parts = ['<div class="card"><h2>Copy a real printer (testing)</h2>']
        if relay:
            parts.append(f'<p class="bad">Copy mode is ON: tablets print to {html.escape(relay)} and both sides are recorded.</p>'
                         '<form method="post" action="/copy-stop"><button type="submit">Stop copy mode</button></form>')
        else:
            parts.append("<p>Turn the other printer on, then scan. Copy mode sends the apps' printing to it and records what it answers.</p>")
        parts.append(f'<form method="post" action="/copy-scan"><label>PIN for the printer <input type="text" name="pin" value="{html.escape(str(config["pin"]), quote=True)}" style="width:90px"></label>'
                     f'<button type="submit">{"Scanning..." if SCAN["running"] else "Scan for printers (15 s)"}</button></form>')
        for d in SCAN["found"]:
            parts.append(f'<form method="post" action="/copy-use" style="margin:6px 0"><input type="hidden" name="mac" value="{html.escape(d["mac"], quote=True)}">'
                         f'<button type="submit" style="background:#1f3fd1">Copy this one</button> {html.escape(d["name"])} <code>{html.escape(d["mac"])}</code></form>')
        parts.append("</div>")
        return "".join(parts)

    def status():
        owner = bridge.arbiter.current()
        with bridge.clock:
            names = [c.name for c in bridge.clients]
        return {
            "version": VERSION,
            "printer_ok": printer.connected,
            "printer": printer.name if printer.connected else "",
            "clients": names,
            "owner": owner.name if owner else None,
            "bt_name": config["bt_name"],
            "pairing": config["pairing"],
        }

    return Handler


# ---------------------------------------------------------------- start
def ensure_packages(events):
    """Epson mode draws text with Pillow and DejaVu fonts; install them once if missing"""
    try:
        import PIL  # noqa: F401

        if os.path.exists("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"):
            return
    except ImportError:
        pass
    events.add("Bridge", "installing the picture library and fonts (one time)...")
    r = subprocess.run(
        ["apt-get", "install", "-y", "python3-pil", "fonts-dejavu-core"],
        capture_output=True, text=True, timeout=900,
        env={**os.environ, "DEBIAN_FRONTEND": "noninteractive"},
    )
    escpos._fonts = None  # load the fonts again
    events.add("Bridge", "picture library installed" if r.returncode == 0 else f"install failed: {r.stderr[-300:]}")


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    config = Config()
    events = Events()
    holder = {}
    printer = UsbPrinter(events, lambda data: holder["bridge"].on_printer_reply(data))
    bridge = Bridge(config, printer, events)
    holder["bridge"] = bridge
    bridge.website = WebsiteTickets(bridge)
    started = time.time()
    events.add("Bridge", f"started (version {VERSION}), {'Epson' if epson_mode(config) else 'Star'} mode")
    threading.Thread(target=ensure_packages, args=(events,), daemon=True).start()

    threading.Thread(target=printer.run, daemon=True, name="usb").start()
    web = ThreadingHTTPServer(("0.0.0.0", int(config["web_port"])), make_handler(bridge, config, events, printer, started))
    threading.Thread(target=web.serve_forever, daemon=True, name="web").start()
    while True:  # Bluetooth (restarts itself if BlueZ restarts)
        try:
            run_bluetooth(bridge, config, events)
        except Exception as e:
            events.add("Bluetooth", f"stopped: {e}; restarting")
            time.sleep(5)


if __name__ == "__main__":
    main()
