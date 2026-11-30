# Before launch

Running list of things to finish before `mac-handoff` is merged into `main`
(which is what Vercel deploys to the live site).

## Must do (launch blockers)

### Accounts, keys and settings
- [x] **Stripe test payments + webhook on the preview link**: working (test
      card order reaches the kitchen, webhook returns 200).
- [ ] **Stripe at launch**: swap the test keys for the live ones in Vercel
      (Production only), create a live-mode webhook destination for
      `https://<domain>/api/stripeWebhook` (event `payment_intent.succeeded`,
      no `#` in the URL) and put its new `whsec_` secret in
      `STRIPE_WEBHOOK_SECRET` (Production), then redeploy. Apple Pay: add the
      live domain in Stripe → Payment method domains.
- [x] **Order confirmation emails** (working on previews) (`utils/orderEmail.js`, uses Resend):
      make a Resend account, add the domain `redstonepizza.net` in Resend →
      Domains and copy the DNS records it shows into Squarespace → Domains →
      DNS. Once Resend says Verified, create an API key (Sending access) and
      add to Vercel (Production and Preview): `RESEND_API_KEY` (Sensitive),
      `ORDER_EMAIL_FROM` = `Red Stone Pizza <orders@redstonepizza.net>`,
      optional `ORDER_EMAIL_REPLY_TO` (the store's inbox) and `HST_NUMBER`.
      Redeploy, place a test order with your own email. When it's on,
      Stripe's own receipt is skipped automatically.
- [x] **PostHog analytics** (key added, events showing) (`utils/analytics.js`): add `NEXT_PUBLIC_POSTHOG_KEY`
      = the Project token (starts `phc_`, PostHog → Settings → Project →
      General; NEVER the `phs_` key) in Vercel (Production and Preview) and
      `.env.local`, then redeploy. If PostHog's address bar says
      eu.posthog.com also add `NEXT_PUBLIC_POSTHOG_HOST` =
      `https://eu.i.posthog.com`. Then in PostHog make a funnel:
      `$pageview` (/menu) → `add_to_cart` → `$pageview` (/checkout) →
      `order_placed`. Off on the kitchen and stats pages.
- [ ] **Vercel Deployment Protection** was turned off for previews so Stripe
      can reach them. Decide whether to turn it back on after launch (preview
      links are then public to anyone who has the address).
- [x] **Google server key for delivery fees**: create a key with the
      **Routes API**, save it in Vercel (Production + Preview) and `.env.local`
      as `GOOGLE_MAPS_SERVER_KEY`. Without it delivery orders can't be priced.
- [ ] **Publish the updated Firestore rules**: copy all of `firestore.rules` into
      Firebase Console → Firestore Database → Rules → Publish. Needed for the
      kitchen's wait-time buttons (settings/waitTimes); until then they show
      "Couldn't save" and customers see 20 / 45 minutes.
- [ ] **Domain: launch on `redstonepizza.net`** (it currently runs the
      Squarespace site; `.ca` is taken, `.com` is $1,900, so skipped).
      Optional: buy `redstonepizzahamilton.ca` and point it at the `.net` site.
      **Before launch day**
      - In Vercel: Settings → Domains → add `redstonepizza.net` and
        `www.redstonepizza.net` (they show "invalid configuration" until the
        switch; note the DNS records Vercel shows).
      - In Squarespace: Domains → DNS settings. Check for email records (MX,
        and any TXT for email). **Never change or delete those.**
      **Launch day**
      - In Squarespace DNS, replace only the website records for `@` and
        `www` with the ones Vercel showed (usually an A record and a CNAME).
      - Wait for Vercel to show the domains as valid (minutes, sometimes a
        couple of hours) and check the site loads on the domain.
      - Add `https://redstonepizza.net/*` and `https://www.redstonepizza.net/*`
        to the Google Maps browser key's website list; add the domain in
        Firebase → Authentication → Settings → Authorized domains.
      - Stripe live webhook + Apple Pay domain (see the Stripe item above).
      - Point the Google Business listing at the new site.
      - Only then cancel the Squarespace **website** plan (keep the domain).
      Optional, no downtime: launch first at `order.redstonepizza.net` (one
      CNAME record) while Squarespace keeps the main address.
- [ ] **Check every Vercel environment variable is set for Production**
      (Firebase, Firebase Admin, Stripe, both Google keys), not just Preview.
- [ ] **Kitchen login**: make sure the staff account has a strong password.

### Pages
- [ ] **Review the Privacy Policy and Terms of Ordering drafts** (`/privacy`,
      `/terms`; text in `pages/privacy.js` and `pages/terms.js`). Check the
      details match how you actually run things (refunds, paying at the door,
      how long you keep records), and ideally have a lawyer look them over.
- [x] "Coming Soon" pages (Rewards, Order Tracker, Pizza Calculator) hidden
      for launch: removed from the menu bar and redirected to /menu
      (`next.config.js`). Bring each back when it's built.

### Testing
- [ ] **Test "use my location" on delivery** on a real iPhone (Vercel preview
      link): tap DELIVERY → Allow and check the address fills in. If nothing
      fills, enable the **Geocoding API** for the Maps key.
- [ ] **Full test order of every kind** on the preview link: carryout and
      delivery, pay now / pay at store / pay at door, ASAP and scheduled, a
      coupon and a combo. Check each one on the kitchen screen and its
      confirmation page.
- [ ] **Kitchen tablet test**: alerts, Accept, Undo, Past Orders, wait times.

- [ ] **Merge `mac-handoff` → `main`** to go live.

## Overlooked launch items (Nov 25)
Accounts (owner does these):
- [x] **Vercel Pro** ($20/mo): Hobby is non-commercial only. Then set Spend
      Management limits. Check the preview/production URLs and Stripe webhook
      URL still match if the team name changes.
- [x] **Stripe settings**: statement descriptor "RED STONE PIZZA", payout
      bank account + identity verification, Radar rules, dispute email alerts.
- [x] **Google Cloud / Firebase** (keys locked, budget, Blaze + daily backups): restrict Maps keys to the site's domains
      (add redstonepizza.net), billing budget alerts, Firestore backups.
- [ ] **Error + uptime alerts** (Sentry done; UptimeRobot left, at launch): Sentry (code done, `utils/errorReporting.js`):
      add `NEXT_PUBLIC_SENTRY_DSN` in Vercel (Production + Preview), redeploy.
      UptimeRobot: monitor https://redstonepizza.net every 5 min (after launch).
Code (Claude builds):
- [x] Kitchen "stop taking orders" switch + holiday closed dates (publish the new
      `settings/ordering` rule from firestore.rules in the Firebase console)
- [x] Missed-order alert (`pages/api/cron/missedOrders.js`, runs every minute on
      Production only): add in Vercel (Production) `CRON_SECRET` (long random
      text, Sensitive) and `ALERT_EMAILS` (owner's email, commas for more).
- [x] Cancel order button (reason, auto refund for card, email the customer)
- [x] Tips at checkout (delivery + Pay Now only: 10/15/20%, Other, No Tip)
- [x] Pay at Door: cash or card, "paying with $__" for change
- [x] Sold-out toggles per item from the kitchen (publish the new `settings/menu`
      rule from firestore.rules)
- [x] Link previews (Open Graph image), iPhone home-screen icon, robots.txt, sitemap
      (previews point at redstonepizza.net, so they work once the domain is switched)
- [x] Branded 404 page
- [x] Allergen note on builders
- [ ] Google Business Profile: add order + menu links (owner)

## Later: "Delivery by DoorDash" switch (DoorDash Drive API)
For short-staffed nights. A toggle on the kitchen screen (confirm step, like
the pause switch). While ON: delivery orders must be paid online (Pay at
Door hidden for delivery), and tapping Accept books a DoorDash driver for the
ready time (address, phone, order number, tip). Kitchen ticket shows driver
status; the customer's email/confirmation page get DoorDash's tracking link.
Decide first:
- [ ] What customers pay for delivery while ON (DoorDash charges ~$12.99 CAD,
      or ~$8.50 if DoorDash is the exclusive/first-choice provider): pass the
      real quote on, a flat higher fee (e.g. $7.99), or keep normal fees.
- [ ] Open Pay-at-Door orders when it's switched ON (show a warning count).
- [ ] No driver found: red alert on the ticket; send someone, call, or cancel/refund.
- [ ] Add about 10 min to the delivery wait time while ON?
Setup (owner): DoorDash Drive developer account + business verification and
card on file, sandbox keys for building/testing, production approval. Add
"delivery" to the service providers list in the Privacy Policy.
Before building: try Drive On-Demand by hand (merchant portal) on a few busy
nights to see real costs and driver reliability.

## Prank / fake order protection (pick which to build)
Card orders are already safe; these are for Pay at Store / Pay at Door.
- [ ] **Flag risky orders on the kitchen screen**: "First order from this
      number" badge, and "Call to confirm" on first-time numbers or big
      orders (e.g. over $60).
- [ ] **Block list**: a "Block this number" button on kitchen orders and Past
      Orders; the server then refuses pay-later orders from that number.
- [ ] **Pay-later limits**: orders over e.g. $75 must pay by card; at most 2
      open pay-later orders per phone number; first-time delivery customers
      must pay by card.
- [ ] **Bot protection**: reCAPTCHA or Firebase App Check on ordering
      (invisible to customers).
- [ ] **Text-message code** for pay-later orders (Firebase phone sign-in),
      maybe only the first time a number orders. Strongest; a little friction.

## Should do
- [ ] **Button design pass**: restyle the remaining buttons together (map
      popup CARRYOUT, CONTINUE FOR CARRYOUT/DELIVERY, etc.).
- [ ] Desktop home page DELIVERY / CARRYOUT buttons: their page-specific
      styles never apply (same `<Link>` scoping issue fixed on the mobile
      Order Online button).
- [x] **Order confirmation by email or text** (email done, utils/orderEmail.js) for Pay at Store / Pay at Door
      orders (card orders get Stripe's receipt email).
- [x] **A proper "page not found" page** (it's Next.js's plain default now).
- [x] **Social sharing preview**: an image and title for when the link is
      shared in texts or social media (`og:image` in `pages/_app.js`).
- [ ] Review the 7 remaining `npm audit` warnings (don't use `--force`).
- [ ] Clean out unused old images in `public/images` (old placeholders like
      `home/deal-*.jpg`, `menu_*.png`, `deal_title.jpg`).

## Hardware
- [ ] Kitchen tablet (iPad A16 11" 128GB recommended, or Galaxy Tab A11+), stand,
      always plugged in; UPS battery backup for modem, router and printer.
- [ ] Star TSP143IV UEWB for website orders; test whether Uber / DoorDash /
      Skip can print to it before buying used Bluetooth printers for them.
- [ ] Once the printer is here: automatic printing of website orders
      (Star CloudPRNT).

## Pizza builder graphics
Toppings are now drawn by placing single pieces (see `utils/pizzaPieces.js`
and the art list in `utils/pizzaToppingArt.js`). Current piece images are
placeholders cut from the old full-pizza layers.
- [ ] New piece art (256x256 transparent PNGs, 2-4 variations each) — start
      with Pepperoni, Mushroom, Green Pepper, Onion to check the style.
- [ ] Halal Chicken: own art (borrows Grilled Chicken for now).
- [ ] Ginger / Fresh Garlic and Coriander / Sumac currently share the same art.
- [ ] Spreads still use full layers: BBQ Drizzle, Chipotle Mayo Drizzle (and
      sauces/cheese). BBQ Drizzle has no left/right half images yet.
- [ ] Sauce Less/Extra, crust type and dairy-free cheese aren't
      shown on the pizza yet.
