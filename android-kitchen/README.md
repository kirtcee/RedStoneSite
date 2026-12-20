# Red Stone Kitchen (Android app)

The kitchen screen (`/kitchen` on the website) as an Android app for the
kitchen tablet, so it can print tickets to the Star printer over **Bluetooth**
(a website in Chrome can't). The screen inside is the normal kitchen website,
so website changes show up without a new app.

What the app adds:
- full screen, screen always on, Back never closes it
- the order sound plays without tapping "Enable Order Alerts"
- **Bluetooth printing**: a background service asks the website's print queue
  (`pages/api/cloudprnt.js`, the same one the printer can use directly) for
  tickets every 5 seconds (straight away after Accept / Print / Test Print),
  prints them over Bluetooth with Star's library, and reports back. It
  connects only while printing, so DoorDash and Skip can share the printer.
- starts printing again by itself when the tablet restarts
- `window.RedStoneApp` for the kitchen Settings (`components/KitchenSettings.js`):
  choose the printer, turn printing on, Bluetooth test, battery setting,
  kitchen address

## Install / update on the tablet
1. On the tablet open
   https://github.com/kirtcee/RedStoneSite/releases/download/kitchen-app/RedStoneKitchen.apk
   (or kitchen Settings > "Get the kitchen app").
2. Open the downloaded file. Android asks once to allow installing from
   Chrome: allow it. Updates install over the old one (login and printer
   choice are kept).
3. First start: it asks for the kitchen address: always
   `https://redstonepizza.net/kitchen`. (Never a Vercel preview link: those
   use test Stripe keys, so card orders can't be accepted. The kitchen
   screen shows a red warning if it's on one.)

## Building
GitHub Actions builds it (`.github/workflows/android-kitchen.yml`) whenever
something in this folder changes, and replaces the download above. The build
log is at
https://github.com/kirtcee/RedStoneSite/releases/download/kitchen-app-build-log/build.log

## Signing key
`kitchen-app.keystore` (password in `app/build.gradle.kts`) is the app's own
signing key, kept in the project on purpose so every build can update the
installed app. It is not a password to anything: it only lets Android match
updates to the app. The app is only installed by hand from the link above.
