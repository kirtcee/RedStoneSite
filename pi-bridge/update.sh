#!/bin/bash
# Gets the newest bridge from GitHub (run every 5 minutes by redstone-update.timer)
# and restarts it when something changed. Ticket printing pauses for a
# couple of seconds while it restarts.
DIR=/opt/redstone
BRANCH=$(cat "$DIR/.branch" 2>/dev/null || echo mac-handoff)
cd "$DIR" || exit 0
OLD=$(git rev-parse HEAD)
git fetch --depth 1 origin "$BRANCH" -q || exit 0
NEW=$(git rev-parse FETCH_HEAD)
if [ "$OLD" != "$NEW" ]; then
  git reset --hard FETCH_HEAD -q
  # if the installer itself changed, its new settings are applied by running it again by hand
  systemctl restart redstone-bridge.service
  echo "updated $OLD -> $NEW"
fi
