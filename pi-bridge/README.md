# Red Stone printer bridge (Raspberry Pi)

A Raspberry Pi that pretends to be a Bluetooth receipt printer, so DoorDash,
Skip and our kitchen app can all print to the one Star printer. DoorDash holds
its Bluetooth connection open, which used to block everyone else; now it only
holds the connection to the Pi, and the Pi takes turns passing each app's
tickets to the Star over USB (and the Star's answers back).

```
DoorDash tablet --+
Skip tablet ------+-- Bluetooth --> Raspberry Pi -- USB --> Star printer
Kitchen app ------+
```

Files: `bridge.py` (the program), `install.sh` (sets up a Pi), `update.sh`
(the Pi gets new versions from GitHub every 5 minutes by itself).
If the bridge is ever down, pair DoorDash with the Star directly again (or
write orders down) and tell Claude what the status page showed.

## What to buy
- Raspberry Pi 4 Model B (2 GB or 4 GB) or Raspberry Pi 5
- its official power supply
- a 32 GB microSD card (SanDisk / Samsung)
- a case (one with a small fan is nice)
- a USB cable from the Pi to the Star (the one DoorDash used fits the Star)

(a "Raspberry Pi 4 starter kit" has everything but the printer cable)

## Setting it up (about 30 to 45 minutes)
1. **Put the system on the card** (on the Mac): install **Raspberry Pi
   Imager** from raspberrypi.com/software. Choose:
   - Device: Raspberry Pi 4 (or 5)
   - Operating system: Raspberry Pi OS (other) > **Raspberry Pi OS Lite (64-bit)**
   - Storage: the microSD card
   - Next > **Edit settings**: hostname `redstone-bridge`; a username and
     password (write them down); your **Wi-Fi** name and password, country
     CA; time zone America/Toronto. Services tab: **Enable SSH** (password).
   - Save > Yes > write it.
2. Put the card in the Pi and plug in the power (and a network cable to the
   router if it's close). Wait 2 minutes.
3. **Install the bridge**: on the Mac open Terminal and type (with your
   username):
   ```
   ssh yourname@redstone-bridge.local
   ```
   Type `yes`, then the password. Then paste:
   ```
   curl -sL https://raw.githubusercontent.com/kirtcee/RedStoneSite/mac-handoff/pi-bridge/install.sh | sudo bash
   ```
   It takes a few minutes and ends with the status page address.
4. **Plug the Star into the Pi by USB.** On every tablet, **unpair the
   Star** in Android's Bluetooth settings (so nothing connects to it directly).
5. **Open the status page** in a browser (Mac or tablet):
   `http://redstone-bridge.local` or the address the installer showed.
   It should say the printer is connected.
6. The bridge starts as **TSP100IV-Bridge** (the real Star is TSP100IV-C0058).
   If DoorDash doesn't accept it, change the name on the status page to
   exactly `TSP100IV-C0058` and save.
7. **DoorDash tablet**: Android Bluetooth > pair with that name. In DoorDash's
   printer settings, choose it and do a **test print**.
8. **Skip**: the same.
9. **Kitchen app**: ☰ > Settings > This tablet: printing > Connect by
   **Bluetooth** > Choose > the bridge. Bluetooth Test.
10. The real test: DoorDash connected, then a kitchen 🧪 Test order: both print.

Send Claude a screenshot of the status page after each step that doesn't work.
For a closer look, tick "Detailed log" on the status page (test prints only:
it records ticket contents), do one DoorDash test print, then send the
downloaded log.

## Website tickets (our own orders)

The bridge also prints our website's kitchen tickets by USB, so no tablet
has to stay connected for them.

1. In the kitchen: ☰ > Settings > "Printer setup (one time)", tap **Copy**
   next to the address.
2. Open the bridge's page (http://redstone-bridge.local), paste it under
   **Website tickets**, tap **Save**. Within a few seconds it says "Working".
3. In the kitchen, Settings > **Test Print**. The test ticket comes out of the Star.

It checks the website every 5 seconds (the same way the Star's own
CloudPRNT would) and reports any problem on the bridge page and in the
kitchen's Printer activity. When the site moves to redstonepizza.net,
copy the new address and paste it again.
