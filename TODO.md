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
- [x] **Remove the kitchen "Test Order" button** (`pages/api/testOrder.js`
      and the button in `pages/kitchen.js`) and delete the test orders:
      Claude does this first thing on launch day.
- [x] Desktop home page DELIVERY / CARRYOUT buttons: styles fixed.

### Owner settings
- [x] **Stripe test (sandbox) webhook** with both events: done. The live one
      is made on launch day (step 4 below).
- [x] **reCAPTCHA keys**: added. To confirm: checkout shows "This site is
      protected by reCAPTCHA..." at the bottom (site key), and after a test
      order google.com/recaptcha/admin shows requests (secret key). At
      launch make sure both keys are in Vercel **Production** too.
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
- [x] **Kitchen app (Android)**: installed and in use (saved password,
      sound, screen on). Its Bluetooth printing stays OFF: the Pi prints.
      New versions: same download link, installs over the old one.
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
- [x] (not needed: the Pi prints website tickets) Star CloudPRNT setup. Keep
      the Star's own CloudPRNT turned OFF so it doesn't print plain copies.

### Testing (on the preview link): DONE (Dec 2026)
Rounds 1 to 4 passed. Fixed along the way: card payments (hold vs charge
mismatch), the kitchen missing an order after sitting idle (watchdog), Mark
ready feedback, checkout remembering contact details, coupons only in the
cart, the kitchen header wrapping, a new louder order sound.
- [x] **Full test of every kind of order**: carryout and delivery; Pay Now,
      Pay at Store, Pay at Door (cash with "paying with $50", and card); a
      tip; ASAP and scheduled; a coupon, a combo, the 1/3-topping deals; item
      notes and an order note. Check each on the kitchen screen, the printed
      receipt, the confirmation page and the email.
- [x] **Order timing**: confirmation page says "waiting", then "confirmed"
      after Accept; -5 / +5 before and after Accept; email arrives on Accept;
      a 10+ minute change sends an "updated time" email; cancelling a card
      order before Accept releases the hold.
- [x] **Kitchen tools**: Accept, Undo, Past Orders, wait times, pause online
      orders + a closed day, sold-out an item, cancel + refund a card order.
- [x] **Carryout or Delivery popup** (made quicker): Carryout is one tap;
      Delivery: pick a Google suggestion, the form fills in, DELIVER HERE
      continues; a far address shows the "outside our area" message.
      "Use my location" on a real iPhone too (if nothing fills in, enable
      the Geocoding API for the Maps key).
- [x] **New prices**: a $1 base (Garlic, BBQ, Butter Chicken, Shahi
      Paneer) and gluten free ($13.99 / $15.99 / +$1.99) show right in the
      cart and on the receipt.
- [x] **Paper menu page** and the home page link, on a phone.
- [x] **Real tablet test**: alerts and sound, screen stays on, locked to the
      kitchen page (Guided Access on iPad / Screen Pinning on Samsung).

---------------------------------------------------------------------------
## 2. Launch day (do in this order; Claude walks you through it)
---------------------------------------------------------------------------
Before the day: done. Both domains are connected in Vercel (Domains,
red-stone-site), records below in step 3.
Stripe: live account activated (no banners, bank account set for payouts).
Live keys are in Stripe > Developers > API keys (test mode OFF); they go
straight into Vercel in step 1. In Squarespace →
Domains → DNS, find the email records (MX / TXT) — **never touch those**.

0. [x] **Claude: remove the 🧪 Test Order button** and `/api/testOrder`
       (pushed to `mac-handoff` before the merge in step 2).
1. [x] **Vercel environment variables for Production** (not just Preview):
       - Stripe **live** keys (`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`,
         `STRIPE_SECRET_KEY`)
       - Firebase + Firebase Admin, both Google Maps keys, store lat/lng
       - Resend (`RESEND_API_KEY`, `ORDER_EMAIL_FROM`, `ORDER_EMAIL_REPLY_TO`,
         `HST_NUMBER`)
       - `CRON_SECRET` (long random text) and `ALERT_EMAILS` (missed-order alert)
       - `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_POSTHOG_KEY`
       - reCAPTCHA: `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY`
2. [x] **Merge `mac-handoff` → `main`** (Production deploys automatically).
3. [x] **Domain switch** (done Dec 13; needed Vercel > Settings >
       Environments > Production > "Auto-assign Custom Production Domains" ON,
       otherwise new builds never reach the domain and SSL hangs on
       "Generating"): in Squarespace DNS replace only the website records
       for `@` and `www` with Vercel's; wait until Vercel shows them valid and
       the site loads on redstonepizza.net. Vercel's records (both domains are
       already connected to red-stone-site, Production):
       - `@`   **A**     `198.49.23.145` -> `216.150.1.1`
       - `www` **CNAME** `ext-sq.squarespace.com` -> `f43188f6b224d40e.vercel-dns-017.com`
       Both are under Squarespace > Domains > DNS > Custom records. Leave
       everything else: Email Forwarding preset (MX mailgun, TXT spf),
       Domain Connect, send / rsend / resend._domainkey (order emails),
       mx._domainkey, _dmarc, openai-business-claim. Don't use "Vercel DNS" /
       nameservers (that would move email too).
       Optional, the day before: lower those two records' TTL (4 hrs now) to
       the smallest option, same Data, so the switch reaches people faster.
4. [x] **Stripe live webhook**: new destination
       `https://redstonepizza.net/api/stripeWebhook` (events
       `payment_intent.succeeded` AND `payment_intent.amount_capturable_updated`, no `#`), put its `whsec_` secret in
       `STRIPE_WEBHOOK_SECRET` (Production), redeploy.
5. [x] **Stripe Apple Pay**: Settings → Payment method domains → add
       redstonepizza.net.
6. [x] **Domain everywhere else**: Google Maps browser key website list
       (`https://redstonepizza.net/*`, `https://www.redstonepizza.net/*`);
       Firebase → Authentication → Settings → Authorized domains.
7. [x] **Kitchen app and printer address**: in the kitchen app ☰ > Settings
       > Kitchen address > Change to https://redstonepizza.net/kitchen, log
       in (tick "Remember on this tablet"). Then kitchen Settings > Printer
       setup > Copy the address, paste it on the Pi bridge page
       (redstone-bridge.local) under Website tickets, Save, and Test Print.
8. [x] **Real order with your own card**, check it reaches the kitchen,
       printer and email, then cancel/refund it from the kitchen screen.
9. [x] **Delete test orders** from before launch (Claude can help).
10. [x] **UptimeRobot**: monitor https://redstonepizza.net every 5 minutes.
11. [x] (skipped for now) **PostHog**: Settings → filter out internal/test users with hosts
        containing `vercel.app`.
12. [x] **Google Business Profile**: add the order and menu links.
13. [ ] **Vercel Deployment Protection**: decide whether to turn it back on
        for preview links (the printer can't sign in, so only after the
        printer points at redstonepizza.net).
14. [ ] Only then cancel the Squarespace **website** plan (keep the domain
        and email).

---------------------------------------------------------------------------
## 3. Later (not needed for launch)
---------------------------------------------------------------------------
- [ ] **More locations: bring back the carryout map.** The Carryout or
      Delivery popup used to show a map of the store before "Continue for
      carryout"; it was taken out to make carryout one tap. With more than one
      store, show the map again so customers pick which store to pick up from
      (the map code is still in `components/ServiceSelector.js`, StoreMap).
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
- [ ] **Our own POS + one system for everything** (big project; not the
      highest ROI yet, build when the shop is ready for it). Idea: every order
      (phone, walk-in, website, DoorDash / Uber / Skip) lands in ONE system,
      so we finally have real data instead of paper.
      Pieces, roughly in build order:
      1. **Order-taking screen** (walk-in + phone) on the tablet, as fast as
         pen and paper: big buttons for top sellers, tap-grid toppings with
         Whole/Left/Right, phone number lookup + "same as last time", deals
         applied automatically, ticket prints on save, same kitchen screen.
         First: photos of real handwritten tickets + top 10 items, then a
         prototype staff try during a quiet time (no payments needed).
      2. **Card payments with Stripe Terminal** (counter reader WisePOS E /
         S700; M2 or Tap to Pay for drivers). "Charge" sends the exact amount
         to the reader. Fix Clover's failed-tap problem: separate yellow
         "Processing, keep the customer" / green APPROVED / red DID NOT GO
         THROUGH (loud, repeats), ~15 s slow-connection warning, connection
         check before charging, order stays UNPAID and can't be closed
         without a warning. Cash: change due + drawer kick via the Star printer.
      3. **AI phone ordering** (see the item above): AI builds the order from
         the call, reads it back to confirm, it goes straight into the system.
         Phone is most of our orders, so this is the biggest win of all.
      4. **One big screen** with the delivery apps (item above), their orders
         pulled into the same data where possible.
      5. **Smart timing + KDS**: learn how long orders really take, set the
         website wait times automatically, sort the KDS by what to make first,
         show current wait / how busy.
      6. **Business insights**: sales per item, customer habits, what to
         promote or drop, busy times.
      7. **Inventory by the gram**: recipes per item (grams of cheese,
         toppings, dough...), stock goes down with every order, weekly order
         list made automatically, real food cost per item.
      8. **Costs, margins, profit** per item / day / channel.
      9. **Staff + scheduling**: clock in/out, who worked when, schedules
         suggested from busy times, order speed by time and by staff pairing.
      Before switching off Clover: find the lease end date and buyout cost
      (call the number on the lease charge). Run both side by side until then.
- [ ] **Ad tracking: switch on** (code is live, off until these are in Vercel,
      then Redeploy): NEXT_PUBLIC_META_PIXEL_ID, META_CAPI_TOKEN (Sensitive),
      NEXT_PUBLIC_GOOGLE_ADS_ID (AW-...), NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_LABEL.
      Meta: verify redstonepizza.net (DNS TXT in Squarespace). Google: turn on
      Enhanced conversions (Google tag). Test with a pay-in-store order, check
      Events Manager / Google Ads, cancel it. Optional META_TEST_EVENT_CODE while
      testing (remove after). Links: Meta ads add
      utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}};
      flyers / QR codes use ?src=flyer (any word). Report: kitchen Order History,
      "Where orders came from".
- [ ] **4G/LTE backup internet** (do this one soon, cheap and high value):
      a router with a data SIM that takes over when the shop internet is slow
      or down (~$100–$200 + a small data plan). Protects card payments,
      website orders, the kitchen tablet and printers. Needed before the POS.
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
