# coffeeshop

This template should help get you started developing with Vue 3 in Vite.

## Make it yours

Each café or church runs its own copy: its own Firebase project, its own Vercel
project, and its own brand. An admin sets the brand on the **Settings** page
(in the menu under Staff), and it goes live as soon as they save:

| Field | Example | Used for |
| --- | --- | --- |
| Shop name | `Grace Café` | Nav, page titles, the closed banner, the checkout text opt-in, ready texts, privacy policy and terms |
| Run by | `Grace Community Church` | Optional. Shown on the legal pages as "Grace Café is run by Grace Community Church" |
| Contact | `cafe@example.org` | Optional. Email or phone for questions and HELP on the legal pages. Without it they say "ask us at the counter" |

They're saved in Firestore at `settings/brand` (anyone can read it, only admins
can change it). The name in texts and on the legal pages should match the
brand you register with your SMS provider.

Until an admin saves the Settings page, the site falls back to the optional
`VITE_BRAND_NAME`, `VITE_BRAND_OPERATOR` and `VITE_BRAND_CONTACT` variables, then to
"Coffee Shop". `VITE_BRAND_NAME` is also the page title in `index.html`, which link
previews show because they don't run the app, so it's worth setting to the same
name in Vercel (redeploy after changing it). `.env.example` lists every variable.

To change the tab icon, edit the emoji in `index.html`'s `<link rel="icon">`.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Recommended Browser Setup

- Chromium-based browsers (Chrome, Edge, Brave, etc.):
  - [Vue.js devtools](https://chromewebstore.google.com/detail/vuejs-devtools/nhdogjmejiglipccpnnnanhbledajbpd)
  - [Turn on Custom Object Formatter in Chrome DevTools](http://bit.ly/object-formatters)
- Firefox:
  - [Vue.js devtools](https://addons.mozilla.org/en-US/firefox/addon/vue-js-devtools/)
  - [Turn on Custom Object Formatter in Firefox DevTools](https://fxdx.dev/firefox-devtools-custom-object-formatters/)

## Customize configuration

See [Vite Configuration Reference](https://vite.dev/config/).

## Project Setup

```sh
npm install
```

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Compile and Minify for Production

```sh
npm run build
```

### Tests

```sh
npm test                  # unit tests: pricing, rewards, reports, drink options, phone numbers
npm run test:emulators    # database rules and api/ functions, against fresh emulators (needs Java 25+)
npm run test:all          # both
```

`test:emulators` starts its own Firebase emulators, runs the tests and shuts them
down, so stop `npm run emulators` first (they use the same ports). The tests wipe
the emulators' data; they refuse to run against anything but localhost.

- `tests/unit`: plain logic in `src/` and `shared/`
- `tests/rules`: who can read and write what in `firestore.rules`
- `tests/api`: the `api/` functions, called the way Vercel calls them

GitHub Actions (`.github/workflows/ci.yml`) runs all of them and the build on
every pull request. The **Tests and build** check has to pass before a pull
request can be merged into `main`. When you change behavior on purpose, update
the test that covers it in the same pull request.

## Phone numbers and text notifications

Customers can verify a phone number with a texted code to track orders without an
account, get a text when their order is ready, and keep their punch card. A phone
guest who later registers keeps the same Firebase user, so their history carries
over. An existing account that adds a number with guest history gets it merged in.

Codes and texts go through Twilio from the Vercel functions in `api/`. Set these
in Vercel → Project → Settings → Environment Variables:

| Variable | What it is |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT` | The JSON key of a Firebase service account (Firebase console → Project settings → Service accounts → Generate new private key), pasted as one line |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | From the Twilio console |
| `TWILIO_VERIFY_SERVICE_SID` | A Twilio Verify service (`VA...`), used for sign-in codes |
| `TWILIO_FROM` | A registered sending number (`+1...`) or Messaging Service SID (`MG...`), used for "ready" texts |

US texting needs a registered sender (A2P 10DLC or a verified toll-free number).

### Turning it on

Both features start **off**, so deploying this changes nothing for customers.
An admin turns them on in **Cashier**, and the server checks the same switches:

- **Phone sign-in** lets customers verify a number to track orders and earn drinks
  without an account. It needs `FIREBASE_SERVICE_ACCOUNT` and the Twilio Verify variables.
  Verify sends from Twilio's own numbers, so it works before your sender is approved.
- **Ready texts** texts opted-in customers when their order is marked ready. It needs
  `TWILIO_FROM` with an approved sender. Turn it on once Twilio approves the campaign.

Rollout:

1. Merge to `main` and let Vercel deploy.
2. Deploy the Firestore rules: `npm run deploy:rules`. Do this after the new site is
   live, because the new rules stop the old site from listing every order.
3. Set the Vercel variables above and redeploy, then turn on **Phone sign-in**.
4. When Twilio approves the sender, set `TWILIO_FROM` and turn on **Ready texts**.

### Local development

```sh
npm run emulators            # Firebase Auth + Firestore emulators (needs Java 25+)
npm run dev:api:emulators    # the api/ functions, with SMS dev mode
npm run dev:emulators        # the app, using the emulators
```

`dev:api` runs Node with `require()` of ES modules turned off, like Vercel's
function runtime, so a dependency that would crash on Vercel crashes locally too.
`GET /api/health` reports which server modules load and which settings are present.

In SMS dev mode every code is `123456` and texts are printed by `dev:api` instead
of being sent. Dev mode refuses to run on Vercel production.

## Push notifications

Customers waiting on an order can tap **Notify me when it's ready**. When staff
mark the order Ready, the server sends one browser notification, even if the page
is closed. It's free and needs no approval, and works in Chrome, Edge, Firefox and
Safari on Mac and Android. On iPhone, browsers only allow it for sites added to
the Home Screen, so the button is hidden there.

To turn it on, make a key pair once and set three variables in Vercel, then redeploy:

```sh
npx web-push generate-vapid-keys
```

| Variable | Value |
| --- | --- |
| `VITE_VAPID_PUBLIC_KEY` | The public key (it's built into the site, so it's public) |
| `VAPID_PRIVATE_KEY` | The private key. Keep it secret |
| `VAPID_SUBJECT` | `mailto:` an address you read, or the site's `https://` URL. Optional on Vercel, where it defaults to the production URL |

Without the keys the button doesn't show. Keep the same keys afterwards: new keys
break notifications that customers already turned on. Subscriptions are stored per
order in `orderPush/{orderId}`, which only the server can read, and deleted once sent.
`/api/health` shows whether the variables are set.

## Rewards for guests

Loyalty is buy 5, get the 6th free, counted on the account. Guests who order
without signing in see a **Start earning free drinks** card on the order tracker.
If they then create an account, sign in, or sign in with their phone on the same
device, the order they're waiting on is added to the account, its drinks go on
the punch card, and it takes the account's name in place of the one typed at
checkout (`POST /api/account/claim-order`). Only a guest order from the
last day that no account owns yet can be claimed, and only once.
Earlier guest orders aren't matched up yet.

## Payments, promo codes and reports

- **Cash or Venmo:** set the shop's Venmo username on **Settings → Payments**.
  Customers then choose cash or Venmo at checkout. Venmo customers get a
  **Pay with Venmo** button on the order tracker with the amount and a note
  filled in. Staff see each order's method on the Cashier page, can switch it,
  and mark it paid as before. With no username set, everyone pays cash.
- **Free drinks:** the punch card (buy 5, the 6th is free), the promo code, and
  **Make free** on the Cashier page, for drinks on the house. Each free drink
  records why (`freeReason`: `reward`, `promo` or `comp`).
- **Promo code:** staff set it on the Cashier page. It makes the priciest drink
  in an order free, for anyone who enters it, until staff change it or turn it
  off. Customers can't read the code (`settings/promo`). Checkout checks it with
  `POST /api/promo/check`, and `firestore.rules` checks it again on the order.
- **Reports:** closing the shop on the Cashier page saves a report of the
  session (every order since it opened) to **Reports**: drinks made, drinks sold
  for money, free drinks by reason, and expected revenue from cash and Venmo
  separately. Staff and admins see reports; admins can correct or delete them.
  The math is in `src/pricing.js` (`summarizeSession`).

These need the rules in `firestore.rules`, so deploy them after updating.

## Customers

Admins see every account on **Settings → Customers**: how close each person is
to a free drink (buy 5, the 6th is free) and how many drinks they've ordered.
Tap a column to sort by name, progress or total; tap again to reverse. Listing
accounts needs the `users` read rule for admins in `firestore.rules`, so deploy
the rules after updating (`firebase deploy --only firestore:rules`).

Tap a name to manage the account (these go through `api/admin/*`, admins only):
- **Rename** it. Orders not picked up yet show the new name too.
- **Change the role** to customer, staff or admin. Admins can't change their
  own role, so the shop always keeps an admin.
- **Delete** it: the sign-in, punch card and contact details are removed and
  past orders lose the name, the same as a customer deleting their own account.
  Admin accounts can't be deleted; change their role first.

## Deleting an account

Customers can delete their own account from **Profile → Delete account**. The
`POST /api/account/delete` function removes their user doc and Firebase Auth user
and keeps their orders with the name replaced by "Deleted customer" and no link
to the account. It needs `FIREBASE_SERVICE_ACCOUNT`. Staff accounts can't be
deleted this way; an admin can remove them from **Settings → Customers**.

The privacy policy (`/privacy`) and terms (`/terms`) describe this, the SMS
program and the opt-in. Keep them in sync with what the app does.

## Password reset

**Forgot password?** on the Login page goes to `/reset-password`, which emails a
reset link through Firebase Auth. That's free on the Spark plan. The page always
says "if there's an account…", so it never reveals whether an email is
registered.

Firebase console settings:

1. **Authentication → Settings → Authorized domains:** add the site's domain (for
   example `jcf-coffee.vercel.app`), so the email's continue button returns to the
   site. Without it, the email is still sent, just without that button.
2. **Optional, Authentication → Templates → Password reset:** set **Customize action
   URL** to `https://<your-domain>/reset-password`. Reset links then open this
   site's own page, which signs the customer in after the change. Without it, they
   open Firebase's default page. The action URL applies to all of Firebase's email
   templates, but the site only sends reset emails.

The same Templates page sets the email's sender name and wording.
