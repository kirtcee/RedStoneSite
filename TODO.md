# Launch checklist

Everything still to do, in three groups. `mac-handoff` is the working
branch; merging it into `main` is what puts it on the live site.

---------------------------------------------------------------------------
## 1. Before launch (still to do)
---------------------------------------------------------------------------

### Decisions
- [x] **Prank protection (launch)**: orders over $70 must be paid online;
      max 2 unfinished pay-in-person orders per phone number; warning line
      under the checkout details. Bot protection (invisible reCAPTCHA) built, needs its keys (below).
      Kept for later if pranks increase: a text-message code.
- [x] **Privacy Policy and Terms**: reviewed, approved.

### Small code fixes (Claude)
- [ ] **Remove the kitchen "Test Order" button** (`pages/api/testOrder.js`
      and the button in `pages/kitchen.js`) and delete the TEST ORDER orders.
- [x] Desktop home page DELIVERY / CARRYOUT buttons: styles fixed.

### Owner settings
- [ ] **Stripe test webhook**: Developers → Webhooks → your preview
      destination → Edit → also tick `payment_intent.amount_capturable_updated`
      (cards are now held at checkout and charged on Accept).
- [ ] **reCAPTCHA keys** (invisible bot check, code done): google.com/recaptcha/admin
      → create → **Score based (v3)** → domains `redstonepizza.net`,
      `vercel.app`, `localhost`. In Vercel (Production + Preview) and
      `.env.local`: `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` (site key) and
      `RECAPTCHA_SECRET_KEY` (secret key, Sensitive). Redeploy, place a test order.
- [x] **Publish the Firestore rules** (done): copy all of `firestore.rules` into
      Firebase Console → Firestore Database → Rules → Publish (needed for the
      kitchen's wait times, pause/closed days and sold-out buttons).
- [x] **Kitchen login**: strong password set.

### Hardware
- [x] Kitchen tablet (ordered): Galaxy Tab A11+ (or iPad A16 11" if it's on sale near
      $390), stand or mount, long charging cable, always plugged in.
- [x] Receipt printer (ordered): Star TSP143IV-UE (USB + Ethernet, by the router) or
      -UEWB (Wi-Fi). Thermal paper (3 1/8" x 230'). Check whether Uber /
      DoorDash / Skip can print to it too.
- [ ] UPS battery backup (skipped for now; moved to Later).
- [x] Portable card machine: already have one.
- [x] Automatic printing built (Star CloudPRNT): tickets print on Accept.
- [ ] **Kitchen app (Android, Bluetooth printing)**: on the kitchen tablet
      download https://github.com/kirtcee/RedStoneSite/releases/download/kitchen-app/RedStoneKitchen.apk
      and install it (allow installing from Chrome once). First start: the
      kitchen address (mac-handoff branch link + /kitchen). Then ☰ >
      Settings > This tablet: choose the paired Star printer, Bluetooth
      Test, turn on "Print tickets from this tablet", tap "Allow" for running
      all the time. Only ONE tablet prints. Test Print, then a test order.
- [x] **Printer bridge (working)**: the Raspberry Pi pretends to be an Epson
      TM-m30III Bluetooth printer and prints to the Star by USB. Tested
      together, all at once: DoorDash (auto print + duplicate), Uber Eats,
      Skip. Setup that works:
      - **DoorDash + Uber Eats** -> Pi (Bluetooth name **TM-m30III**,
        Epson mode) -> Star by USB.
      - **Skip** -> straight to the Star's own Bluetooth (TSP100IV-C0058).
        Skip only lists real Star printers, so it can't use the Pi. The Star
        prints USB and Bluetooth side by side fine.
      - Status page: http://redstone-bridge.local (or 192.168.2.156).
      - If DoorDash says "no printer setup": restart the Lenovo.
      - Keep the UEWB (its Bluetooth is what Skip uses). Plan B (a second
        printer) is no longer needed.
- [x] **Website tickets through the Pi** (bridge 0.4.0): set up and tested.
      Test Print works, and DoorDash, Uber Eats, Skip and a website ticket
      all printed when pressed at the same time. Keep "Print tickets from
      this tablet" OFF in the kitchen app.
- [ ] A real shift with all four printing (watch for any missed ticket; if
      one is missed, download log.json from the bridge page right away).
- [ ] At launch: kitchen Settings > Printer setup, Copy the redstonepizza.net
      address, paste it on the bridge page under Website tickets, Save, Test
      Print.
- [x] (old, replaced by the bridge) **DoorDash and Skip print over Bluetooth, not USB**: an app connected
      by USB holds the printer and our kitchen tickets stop. Unplug the USB
      cable, pair both apps by Bluetooth, keep the printer's network cable in
      (our tickets come that way). Test: DoorDash, Skip, then kitchen Test
      Print with both apps open. If ours stalls, check Settings > Printer
      activity (Star "Auto Connection" Bluetooth setting is the next suspect).
      In the Bell router, reserve 192.168.2.151 for the printer.
- [ ] **Set up the Star printer**: kitchen ☰ > Settings > Printer setup (one
      time). Open the kitchen on the address that stays the same (the
      `mac-handoff` branch link in Vercel, not a one-off deploy link), copy the
      Server URL into the printer's CloudPRNT settings, polling 5 seconds,
      then Test Print. Pick copies (e.g. 2 for deliveries) and which orders
      print.

### Testing (on the preview link)
- [ ] **Full test of every kind of order**: carryout and delivery; Pay Now,
      Pay at Store, Pay at Door (cash with "paying with $50", and card); a
      tip; ASAP and scheduled; a coupon, a combo, the 1/3-topping deals; item
      notes and an order note. Check each on the kitchen screen, the printed
      receipt, the confirmation page and the email.
- [ ] **Order timing**: confirmation page says "waiting", then "confirmed"
      after Accept; -5 / +5 before and after Accept; email arrives on Accept;
      a 10+ minute change sends an "updated time" email; cancelling a card
      order before Accept releases the hold.
- [ ] **Kitchen tools**: Accept, Undo, Past Orders, wait times, pause online
      orders + a closed day, sold-out an item, cancel + refund a card order.
- [ ] **"Use my location"** on delivery on a real iPhone (if nothing fills
      in, enable the Geocoding API for the Maps key).
- [ ] **Real tablet test**: alerts and sound, screen stays on, locked to the
      kitchen page (Guided Access on iPad / Screen Pinning on Samsung).

---------------------------------------------------------------------------
## 2. Launch day (do in this order; Claude walks you through it)
---------------------------------------------------------------------------
Before the day: in Vercel → Settings → Domains, add `redstonepizza.net` and
`www.redstonepizza.net` and note the DNS records it shows. In Squarespace →
Domains → DNS, find the email records (MX / TXT) — **never touch those**.

1. [ ] **Vercel environment variables for Production** (not just Preview):
       - Stripe **live** keys (`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`,
         `STRIPE_SECRET_KEY`)
       - Firebase + Firebase Admin, both Google Maps keys, store lat/lng
       - Resend (`RESEND_API_KEY`, `ORDER_EMAIL_FROM`, `ORDER_EMAIL_REPLY_TO`,
         `HST_NUMBER`)
       - `CRON_SECRET` (long random text) and `ALERT_EMAILS` (missed-order alert)
       - `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_POSTHOG_KEY`
2. [ ] **Merge `mac-handoff` → `main`** (Production deploys automatically).
3. [ ] **Domain switch**: in Squarespace DNS replace only the website records
       for `@` and `www` with Vercel's; wait until Vercel shows them valid and
       the site loads on redstonepizza.net.
4. [ ] **Stripe live webhook**: new destination
       `https://redstonepizza.net/api/stripeWebhook` (events
       `payment_intent.succeeded` AND `payment_intent.amount_capturable_updated`, no `#`), put its `whsec_` secret in
       `STRIPE_WEBHOOK_SECRET` (Production), redeploy.
5. [ ] **Stripe Apple Pay**: Settings → Payment method domains → add
       redstonepizza.net.
6. [ ] **Domain everywhere else**: Google Maps browser key website list
       (`https://redstonepizza.net/*`, `https://www.redstonepizza.net/*`);
       Firebase → Authentication → Settings → Authorized domains.
7. [ ] **Kitchen app and printer address**: in the kitchen app ☰ > Settings
       > Kitchen address > Change to https://redstonepizza.net/kitchen, log
       in, then turn "Print tickets from this tablet" off and on again (it
       picks up the new print address). If the printer's own CloudPRNT is
       used too, put the new Server URL into the printer. Test Print.
8. [ ] **Real order with your own card**, check it reaches the kitchen,
       printer and email, then cancel/refund it from the kitchen screen.
9. [ ] **Delete test orders** from before launch (Claude can help).
10. [ ] **UptimeRobot**: monitor https://redstonepizza.net every 5 minutes.
11. [ ] **PostHog**: Settings → filter out internal/test users with hosts
        containing `vercel.app`.
12. [ ] **Google Business Profile**: add the order and menu links.
13. [ ] **Vercel Deployment Protection**: decide whether to turn it back on
        for preview links (the printer can't sign in, so only after the
        printer points at redstonepizza.net).
14. [ ] Only then cancel the Squarespace **website** plan (keep the domain
        and email).

---------------------------------------------------------------------------
## 3. Later (not needed for launch)
- [ ] **More locations: bring back the carryout map.** The Carryout or
      Delivery popup used to show a map of the store before "Continue for
      carryout"; it was taken out to make carryout one tap. With more than one
      store, show the map again so customers pick which store to pick up from
      (the map code is still in `components/ServiceSelector.js`, StoreMap).
---------------------------------------------------------------------------
- [ ] **Kitchen display screen (KDS)**: a TV in the kitchen showing accepted
      orders only (`/kitchen/display`), big tickets, due timers; receipts then
      mainly for deliveries. TV 32"–43" + a mini PC running Chrome.
- [ ] **"Delivery by DoorDash" switch** (DoorDash Drive API) for short-staffed
      nights: while ON, delivery must be paid online and Accept books a
      DoorDash driver (status on the ticket, tracking link to the customer).
      Decide first: what customers pay for delivery while ON (DoorDash ~$12.99
      CAD, ~$8.50 if exclusive); what happens to open Pay-at-Door orders; no
      driver found → alert/cancel; add ~10 min to the delivery wait.
      Setup (owner): Drive developer account, sandbox keys, production
      approval; add "delivery" to the Privacy Policy's service providers.
      Try Drive On-Demand by hand on a few busy nights first.
- [ ] UPS battery backup for modem, router and printer (APC BE425M ~$62 or BX1500M).
- [ ] **One big order screen**: mini PC (upgradeable RAM/storage) + 24"–27"
      touch monitor, Windows Snap layout with 4 tiles: our kitchen screen,
      Uber Eats and DoorDash browser order managers, Skip (if it has a
      browser version; else keep its tablet). Test each platform's browser
      version for reliable new-order sounds first. ~$500–$700.
- [ ] **Phone orders with AI note-taking**: calls to 905-385-9888 go
      through a phone service (Twilio or Telnyx; keep the number by moving it
      or forwarding to it). Staff answer as normal; the call is turned into
      live text (Deepgram / AssemblyAI) shown on the kitchen tablet; an AI
      model fills in a draft order from it using the real menu and prices
      (same pricing as the website); a "Phone order" card appears, staff check
      it and tap Confirm, then it runs and prints like any order. Needs: a
      short "this call may be recorded" message at the start, a line in the
      Privacy Policy, which phone company we use now. Rough cost a few cents
      per call. Build in steps: live transcript, then the AI draft order.
      Later option: AI answers calls by itself.
- [ ] Text messages ("your order is ready / out for delivery").
- [ ] Customer accounts, order history, one-tap reorder.
- [ ] Edit the menu, prices and deals without code.
- [ ] Bring back Rewards, Order Tracker and the Pizza Calculator (hidden and
      redirected to /menu in `next.config.js`).
- [ ] Button design pass (map popup CARRYOUT, CONTINUE FOR CARRYOUT/DELIVERY…).
- [ ] Review the `npm audit` warnings (don't use `--force`).
- [ ] Clean out unused old images in `public/images` (`home/deal-*.jpg`,
      `menu_*.png`, `deal_title.jpg`, `byo_thumb.png`…).
- [ ] Optional: buy `redstonepizzahamilton.ca` / a free `.store` domain and
      point it at redstonepizza.net.
- [ ] **Pizza builder graphics**: new topping piece art (256x256 PNGs, 2–4
      variations; start with Pepperoni, Mushroom, Green Pepper, Onion);
      Halal Chicken its own art; Ginger/Fresh Garlic and Coriander/Sumac
      share art; BBQ and Chipotle Mayo drizzles still full layers (no BBQ
      halves); sauce Less/Extra, crust type and dairy-free cheese not drawn.

---------------------------------------------------------------------------
## Done
---------------------------------------------------------------------------
Stripe test payments + webhook; confirmation emails (Resend, domain
verified); PostHog; Sentry; Google server key for delivery fees; Vercel Pro;
Stripe account settings; Google Cloud / Firebase lockdown (keys, budget,
Blaze, daily backups); pause orders + closed days; missed-order alert;
cancel + refund; tips; cash/card at the door; sold-out toggles; link
previews + icons; 404 page; allergen note; item and order notes; Coming
Soon pages hidden; 1/3-topping pizza deals; new angled pizza photos.
