#!/bin/bash
# Red Stone printer bridge: installs (or re-installs) everything on a Raspberry Pi
# running Raspberry Pi OS (64-bit, Bookworm or newer). On the Pi, run:
#
#   curl -sL https://raw.githubusercontent.com/kirtcee/RedStoneSite/mac-handoff/pi-bridge/install.sh | sudo bash
#
# What it does:
#   - installs Python's Bluetooth / USB pieces and git
#   - downloads the bridge (only the pi-bridge folder of the project) to /opt/redstone
#   - makes the Pi's Bluetooth look like a printer (device type "printer")
#   - stops Linux's own printer driver grabbing the Star (the bridge talks to it directly)
#   - starts the bridge now and on every boot, and checks GitHub for updates every 5 minutes
#   - names the Pi "redstone-bridge"
set -e
BRANCH="${BRANCH:-mac-handoff}"
DIR=/opt/redstone
REPO=https://github.com/kirtcee/RedStoneSite.git

if [ "$(id -u)" != "0" ]; then echo "Run it with sudo (see the top of this file)."; exit 1; fi

echo "== Installing what the bridge needs"
apt-get update -y
apt-get install -y git bluez python3-dbus python3-gi python3-usb python3-pil fonts-dejavu-core

echo "== Downloading the bridge ($BRANCH)"
if [ ! -d "$DIR/.git" ]; then
  git clone --depth 1 --branch "$BRANCH" --filter=blob:none --sparse "$REPO" "$DIR"
  git -C "$DIR" sparse-checkout set pi-bridge
else
  git -C "$DIR" fetch --depth 1 origin "$BRANCH"
  git -C "$DIR" reset --hard FETCH_HEAD
fi
echo "$BRANCH" > "$DIR/.branch"

echo "== Bluetooth: look like a printer, always visible"
CONF=/etc/bluetooth/main.conf
setkey() { # setkey Key Value  (in [General])
  if grep -qE "^#?\s*$1\s*=" "$CONF"; then
    sed -i -E "s|^#?\s*$1\s*=.*|$1 = $2|" "$CONF"
  else
    sed -i -E "s|^\[General\]|[General]\n$1 = $2|" "$CONF"
  fi
}
setkey Class 0x040680
setkey DiscoverableTimeout 0
setkey PairableTimeout 0
systemctl restart bluetooth

echo "== Stop Linux's printer driver taking the Star"
echo "blacklist usblp" > /etc/modprobe.d/redstone-no-usblp.conf
rmmod usblp 2>/dev/null || true

echo "== Start the bridge (now and on every boot) and auto-updates"
cat > /etc/systemd/system/redstone-bridge.service <<UNIT
[Unit]
Description=Red Stone printer bridge
After=bluetooth.service network-online.target
Wants=bluetooth.service network-online.target

[Service]
ExecStart=/usr/bin/python3 $DIR/pi-bridge/bridge.py
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
cat > /etc/systemd/system/redstone-update.service <<UNIT
[Unit]
Description=Red Stone bridge: get updates from GitHub

[Service]
Type=oneshot
ExecStart=/bin/bash $DIR/pi-bridge/update.sh
UNIT
cat > /etc/systemd/system/redstone-update.timer <<UNIT
[Unit]
Description=Red Stone bridge: check for updates every 5 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now redstone-bridge.service redstone-update.timer
systemctl restart redstone-bridge.service

echo "== Name the Pi redstone-bridge"
hostnamectl set-hostname redstone-bridge || true
sed -i -E "s/^127\.0\.1\.1.*/127.0.1.1\tredstone-bridge/" /etc/hosts || true

IP=$(hostname -I | awk '{print $1}')
echo
echo "=============================================================="
echo " Done. The bridge is running."
echo " Status page:  http://$IP   (or http://redstone-bridge.local)"
echo " Next: plug the Star printer into the Pi by USB, then pair the"
echo " tablets with the Bluetooth printer named on the status page."
echo "=============================================================="
