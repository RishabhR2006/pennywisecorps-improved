# PennyWise (improved copy)

PennyWise is a personal budgeting web app. You split your monthly salary into budget categories, record what you spend,
plan wishes and long-term goals as monthly savings, keep a list of bills, and get a monthly recap. Pay with UPI opens
the person's own UPI app with a payment filled in and files it under the right budget category from its remark
("rent" goes to Rent, "eggs" to Groceries). It also handles repeating payments, bank statement imports, shared
budgets and other currencies, and works offline once installed. There is also a browser extension and an Android and
iPhone app (`mobile/`).

This repository is a copy of [nakuldm/pennywisecorps](https://github.com/nakuldm/pennywisecorps) with bugs fixed,
a new database setup, and a full visual redesign. The original repository is unchanged.

## How it runs

The website is plain files in `public/`: no server of its own. It is published on **Cloudflare Pages** (see
"Publishing the website" below), and all data lives in Supabase. The sample listings on the Ideas pages are in
`public/data/explore.json` and are searched in the browser (`public/js/pw-search.js`). Every library and font is in
`public/vendor/` (unchanged copies from npm, checked against npm's published checksums), so pages load nothing from
other companies' servers.

Security headers are written once, in `public/_headers` (the file Cloudflare Pages reads). `public/_redirects` sends
`/` to the log-in page.

### Try it on your own computer

```bash
npm install
npm start            # preview on http://localhost:3000, sending exactly the headers in public/_headers
```

## Database (Supabase)

The site needs a Supabase project. Its address and public key live in one file: `public/js/config.js`.

To set up a new project:

1. Create a project at [supabase.com](https://supabase.com) (free plan is fine).
2. In the project, open **SQL Editor**, paste all of `supabase/schema.sql`, and click **Run**. It creates the seven
   tables, turns on Row Level Security (each account can read and change only its own rows), adds a trigger that
   creates a profile row at sign-up, and adds three starter streaming services. It is safe to run more than once.
   It ends with the Pay with UPI part (payments list, remembered categories, a fresh start each month); a project set
   up before 20 December 2026 needs `supabase/migrations/2026-12-20-upi-payments.sql` and then
   `supabase/migrations/2026-12-20-everyday.sql` (repeating payments, imports, shared budgets, currency and
   leftover money; until it has run, the pages that need it show a short notice). Its hourly job uses the
   **pg_cron** extension, which the file switches on itself; where that is not allowed, everything else still works.
3. Accounts use real email addresses. Supabase's built-in email service only delivers to the project's own team
   (2 emails an hour), so for the public you need your own email sender: see "Emails for everyone" below. Until that
   is set up, keep **Authentication → Sign In / Providers → Confirm email** off, so people can sign up and log in
   straight away.
4. Open **Settings → API Keys → Legacy** and copy the project URL and the **anon public** key into
   `public/js/config.js`. Never put the `service_role` / secret key in the site. If you change project, also change
   the two Supabase addresses in `public/_headers` (connect-src).
5. Open **Authentication → URL Configuration**: set **Site URL** to the website's address and add
   `https://<your-site>/**` under **Redirect URLs**, so the links in confirmation and reset emails come back to the site.

### Emails for everyone (password reset, email confirmation)

1. Buy a domain (for example at Cloudflare Registrar, about US$10 a year).
2. Make a free account at an email-sending service such as Resend, add the domain there, and add the DNS records it
   shows (in Cloudflare, they can be added for you).
3. In Supabase, **Authentication → Emails → SMTP Settings**: switch on custom SMTP and paste the service's SMTP details
   (the password is an API key from the service: paste it yourself, never into this repository).
4. Then switch **Confirm email** on.

Before step 3, every account must have a real email. Accounts made before December 2026 used made-up
`username@gmail.com` addresses, which are real people's inboxes: once emails can be sent, a reset link for such an
account would go to a stranger. Their owners log in with the username and add their email on the Profile page
("Log-in email"). The only such account in PennyWiseProj on 19 Dec 2026 was the owner's.

## Publishing the website (Cloudflare Pages)

1. Make a free account at [dash.cloudflare.com](https://dash.cloudflare.com).
2. **Workers & Pages → Create → Pages → Connect to Git**, allow Cloudflare to see only this repository, pick it.
3. Build settings: framework preset **None**, build command empty, build output directory **`public`**. Deploy.
4. The site is then at `https://<project-name>.pages.dev`, and every push to `main` publishes the new version.
5. Put that address into Supabase (step 5 of the database setup) and build the extension with it (below).

## Browser extension

`extension/src` is the extension: a toolbar popup that shows what is left to spend this month, bills due in the next
7 days, and a quick "note spending" form. It asks for no browser permissions at all, never reads the pages you visit,
and talks only to the PennyWise database. Build it with the website's address:

```bash
node tools/build-extension.js https://<project-name>.pages.dev
```

This writes `extension/dist/pennywise-chromium-<version>.zip` (Chrome Web Store, Microsoft Edge Add-ons, Opera
add-ons) and `extension/dist/pennywise-firefox-<version>.zip` (Firefox Add-ons). Store texts, privacy answers and
pictures are in `extension/store/`. To try it unpacked: open the browser's extensions page, turn on developer mode
and load the folder `extension/dist/chromium`.

## Pay with UPI and the remark model

- `public/pay.html` (`js/pages/pay.js`, `js/pw-pay.js`): pay a UPI ID or a scanned QR code (UPI and Bharat QR). On a
  phone it opens the person's UPI app with the payment filled in; on a computer it shows a QR code to scan. Then the
  payment is added to the right category in one step (`pw_record_payment`, safe to retry: it is never added twice).
  "Add one I paid" takes a payment made elsewhere, or a pasted bank SMS or UPI receipt, which it reads.
- PennyWise never moves money and never sees a bank account or UPI PIN. It cannot read UPI or bank history (no UPI
  app or bank offers that to other apps), so it knows only the payments made through it or added by hand. Many UPI
  apps, Google Pay among them, refuse a payment to a personal UPI ID that a website or another app opened, sometimes
  with a misleading "You've exceeded the bank limit" even for Rs 1 (no money is taken). The Pay page's
  "UPI app said bank limit, or refused it?" box then shows how to pay by hand (copy the UPI ID, paste it in the UPI
  app) and still files the payment; the Android app opens that box by itself when the UPI app reports a failure.
- Bank SMS (Android app): on the Import page, "Read bank messages" reads the bank's payment texts on the phone
  (js/pw-sms.js; only senders like "HDFCBK", never people) and lists each payment; a sure category is filled in,
  otherwise the person says what it was for or picks one. Optional notification for each new bank payment.
  Details: mobile/README.md, "Bank SMS (Android)".
- "Scan & pay" is the main button on the Overview (first and full width on phones): it opens Pay with UPI with
  the camera already running (pay.html?scan=1).
- A scanned QR code goes to the UPI app as written (a shop's merchant code, reference, mode and signature included),
  so the app sees what it would see if it scanned the code itself; PennyWise only adds what the code leaves out
  (amount, note), and nothing to a signed code. UPI IDs are sent with a plain "@", as UPI apps write them.
- The remark model (`js/pw-remark.js` + `js/pw-remark-model.js`, built by `tools/remark-model/`) runs in the
  browser: it reads a remark like "eggs", "uber to office" or "jio recharge" and picks a category from the person's
  own list. It learns from the person's choices (`category_rules`), remembers payees, and asks when it is unsure.
- Each month starts fresh: on the 1st (where the person lives) spending goes back to zero, and last month's numbers
  stay in the monthly review (`pw_start_month` when a page opens, plus an hourly pg_cron job).
- Tests: `tools/tests/unit.js` (UPI links, QR codes, bank messages, the model: `node tools/tests/unit.js`) and
  `tools/db-test/` (the database part on an in-memory Postgres: `npm install && npm test` there).
- Launch checklist: `node tools/tests/safety.js` (caps, picture text, row security, no texting, no self-starting
  functions) and `tools/db-test/limits.mjs` (the caps in `supabase/migrations/2026-12-23-limits.sql`).

## Everyday features

- **Quick add**: the + button (or the N key, or the app's home-screen shortcut) takes one line such as "120 eggs" or
  "uber 240 yesterday" and files it like Pay with UPI does. Offline, it waits on the device and is sent when back
  online (`js/pw-everyday.js`, `PWLogic.parseQuick`). The microphone button fills the box by voice ("two fifty
  for petrol" -> "250 for petrol", `PWLogic.spokenText`): the browser's speech service on the website (not
  Firefox), the phone's own voice typing in the Android app (`PennyWiseAppPlugin.listen`, no microphone
  permission needed). It never saves by itself; the first use explains where the sound goes and asks.
- **Heads-up** on the overview (`js/pages/dashboard.alerts.js`, `PWLogic.categoryAlerts`): categories over budget,
  80% used while the month is much less far along, or running out before the month ends at the pace so far
  (rent-like categories, mostly one repeating payment, only when over). Each can be hidden for the month
  (`pw_alerts_hidden_<account id>`); it comes back if it gets worse.
- **Safe to spend today and this week** on the overview: what is left, less the repeating payments still to come,
  shared over the days left; and this week against a usual week (`js/pages/dashboard.today.js`).
- **Found in your spending** (Repeating payments): `PWLogic.findRepeats` looks at the last 6 months of payments for the
  same payee and about the same amount (within 10%) about once a month (one month may be missing), paid in the last
  45 days and not yet a repeating payment; "Add" opens the form filled in (category from those payments), "Not a
  repeat" keeps a scrambled code on the device (`pennywise_repeat_no_<account id>`).
- **Repeating payments** (`repeat.html`): added on their day by the database (`pw_run_repeats`, also hourly), or
  listed under "Coming up" to add, pay with UPI or skip. Bills and Streaming plans have a "Repeat monthly" link.
- **Reminders**: in the app, phone notifications the day before and on the day of each bill and repeating payment,
  a mid-month check (the 15th and a week before the month ends, only when a category needs a look) and an optional
  evening check (all set on the phone). On the website, a calendar file (.ics) with the same dates.
  Everywhere, a heads-up when a category reaches 80% and when it goes over.
- **Leftover money** (Profile): start fresh, carry each category's unspent money into next month, or save it toward
  a wish or goal. **Move money** between categories on the Spending page (`pw_move_budget`).
- **Currency** (Profile): amounts are shown in the chosen currency's style (nothing is converted). Pay with UPI stays
  for Indian rupees only.
- **Import a statement** (`import.html`): CSV, Excel (SheetJS 0.20.3) and PDF (pdf.js 6.5.438, also password
  protected) are read in the browser. Money coming in is left out, lines already in PennyWise are found (same line,
  same UPI reference, or same amount within a day with a word in common), and earlier months go to history only
  (`pw_import_payments`).
- **Shared budgets** (`shared.html`): a household or trip with up to 12 people, joined with an 8-letter code valid
  for 7 days. Everyone adds what they paid; it shows who paid what and the fewest payments to even it out.
- **Year in review** (`year.html`, `js/pages/year.js`, `PWLogic.yearReview`): the year month by month (from the
  saved month records, the month in progress worked out live like Monthly review), where it went, the biggest
  payment, places paid most often, busiest weekday, days with no spending, and a 1080x1350 picture drawn on the device
  (amounts only with "Show amounts"). Month | Year switch on both review pages; the Overview offers it from 15 Dec to
  31 Jan (`js/pages/dashboard.year.js`, hidden per year with `pennywise_year_hide_<account id>_<year>`).
- **Split a bill** (`split.html`, `js/pw-split.js`, `js/pw-pdf.js`): one bill shared equally (tip, round up, names)
  or a group plan (people, spends split equally / by shares / exact amounts / percent, the fewest payments to settle,
  mark paid). Counted in paise so shares add up exactly. Makes a PDF on the device (pages drawn on a canvas, so any
  language and the rupee sign work), with UPI QR codes to pay back when a UPI ID is given. Plans stay on the device
  (`pennywise_splits_<account id>`, kept through log-out, removed with the plan or the account); "Add my share to my
  spending" saves one payment.
- **Get paid** (Pay with UPI, third mode; `js/pages/getpaid.js`): a QR code of the person's own UPI ID with the
  amount and note filled in, for someone else to scan with their UPI app. The UPI ID is kept on the profile
  (`profiles.upi_id`, `upi_name`); opened directly with `pay.html?get=1&am=1200&tn=Goa%20trip`.
- **Bills from bank messages** (Android app, Import page): `PWSms.readBills` finds bills a message says are due
  (card, electricity, mobile, loan EMI and more; the same bill from several messages is listed once), to tick and
  add to Bills and recharges.
- **Cash in hand** (Overview; `js/pages/dashboard.cash.js`): cash taken out or received (`cash_moves` "in"),
  corrections after counting ("fix"), less spending paid in cash: a payment whose `client_ref` starts with
  `cash-`, made by quick add with "Paid in cash" on, so deleting it gives the cash back. `pw_cash_in_hand()` adds
  it up. On Import, an ATM line goes to cash in hand (once per line), not to spending.
- **Installable website**: `manifest.webmanifest` and `sw.js` (pages and libraries cached, never data).
- **App lock** (Android): fingerprint, face or screen lock when the app opens or comes back after a minute
  (`PennyWiseAppPlugin.java`).
- **Home-screen widget** (Android): "Safe to spend today" with Scan & pay and Add (`TodayWidget.java`,
  `res/layout/widget_today.xml`). The Overview hands over the figure as finished text (`PW.sendWidget` in
  `pw-everyday.js`, other pages after a quick add); the widget never goes online, hides the amount while the app
  lock is on, is blanked at log-out, and asks to open the app when its figure is from an earlier day.
- **Get the app** (`download.html`, `js/pages/download.js`, opens without logging in; "Get the app" in the corner of the
  Overview, `js/pages/dashboard.app.js`, hidden inside the apps): the Android app file, and installing the site as a
  Windows app from Edge or Chrome (the browser's own install question, or its menu steps). The Android file is
  `public/app/PennyWise.apk`, described by `public/app/android.json` (version, size, SHA-256); without them the page
  offers the home screen instead. How to make a new one: `mobile/README.md`, "The app people download".
- **Hindi** (`js/pw-i18n.js` + `js/i18n/hi.js`): chosen on the Profile page or the log-in pages, kept per device
  (`pennywise_lang`). `pw-theme.js` loads the two files only when Hindi is chosen and keeps the page hidden until it is
  translated; the translator rewrites text and labels as the page is read and as it changes, from exact sentences and
  patterns (numbers, amounts, dates). Category, bill and payee names are the person's own and are never translated.
  Charts (`PWTheme.chart`), reminders, the widget and the voice prompt (`pw-native.js`) are translated too; voice
  listens in hi-IN. Quick add and the category guess understand Hindi notes ("120 रुपये का दूध", `pw-logic.js`,
  `pw-remark.js`). Covered: Overview, Spending, Pay with UPI, Profile, log-in pages, quick add, search, reminders,
  widget; other pages have Hindi menus and buttons and English text. Android: `res/values-hi/strings.xml`.
- Tests: `node tools/tests/unit.js` (quick add, safe to spend, statements, settle up, calendar file) and
  `tools/db-test/everyday.mjs` (the database functions, including other users being kept out).

## What changed in this copy

**Off the laptop, real accounts and a browser extension (December 2026)**

- No server needed: the Ideas search runs in the browser on `data/explore.json` (checked on 22 searches: identical
  results to the old `/api/search`); `server.js` is now only a local preview that applies `public/_headers`.
- Libraries and fonts are served from the site (`public/vendor/`, `css/fonts.css`): supabase-js 2.120.0,
  Chart.js 4.6.3, html2pdf.js 0.10.1, flatpickr 4.6.13, Font Awesome Free 6.5.2, Bricolage Grotesque and Geist
  (licences next to each). The Content-Security-Policy now allows scripts, styles and fonts from this site only.
- Real email accounts: sign-up asks for an email and agreement to the privacy notice; log-in takes the email (an old
  username still works); "Forgot password?" opens `reset.html` (ask for a link, then choose a new password).
- Profile page, "Account and privacy": change log-in email or password, download all your data as a file, and delete
  the account (hold the button; needs `delete_my_account` from `supabase/schema.sql`, also in
  `supabase/migrations/2026-12-19-delete-my-account.sql`).
- `privacy.html`: plain-language privacy notice, linked from every page footer and the sign-up form.
- Page names work with and without `.html` (Cloudflare serves `dashboard.html` at `/dashboard`).
- The browser extension (`extension/`, built by `tools/build-extension.js`).

**Security, privacy, streaming logos and an opening animation (December 2026)**

- Security headers (then in `server.js`, now in `public/_headers`): a strict Content-Security-Policy (scripts then only
  from this site, unpkg, jsDelivr and cdnjs; no inline scripts; data only to this Supabase project, read from `public/js/config.js`; images only from this
  site), no referrer sent to other sites, no framing, browser features the app never uses switched off, pages and API
  answers never cached, search engines told to stay out (`X-Robots-Tag` and `public/robots.txt`), HTTPS-only rules when
  served over HTTPS, a small request-size limit and a rate limit of 120 API requests a minute per address.
  If you start storing service logos on another host in `media_services.logo_url`, add that host to `img-src`.
- Every page script moved out of the HTML into `public/js/pages/<page>.js` (needed for the policy above, and for a
  browser extension later). The four inline `onclick` buttons are wired with listeners instead.
- Privacy: logging out now removes everything PennyWise kept in the browser (form drafts, chosen streaming plans, the
  goal or wish picked on Ideas, recent searches, the login). If "Keep me logged in" was not ticked, 15 minutes with
  no activity signs you out the same way, and logging back in returns to the page you were on.
- Streaming logos: Netflix, Prime Video and YouTube show their logos on Streaming plans and on matching bills
  (`PW.brandLogo` in `pw-ui.js`). Prime Video's comes from Wikimedia Commons ("Amazon Prime Video logo (2024).svg",
  public domain; the logos stay their owners' trademarks). A logo that fails to load falls back to the letter or emoji.
- Opening animation (`public/js/pw-intro.js`, styles at the end of `app.css`, `img/intro-mark.svg`): once per visit the
  "i" tile appears on black, its red dot settles onto the i of the wordmark as the word opens out, then the logo
  flies to its usual place. About 2.8 s; any click or key skips it; skipped when the device asks for reduced motion;
  it always clears itself within a few seconds.
- Known and not fixed here: "Export PDF" stalls in the headless test browser (it did before these changes too).

**Second remake: motion, small interactions and real-life handling (December 2026)**

- New look on the same colours: near-black `#0b0a0c`, warm off-white text, pink `#ff3366` and gold `#ffcf4a`.
  Headings in Bricolage Grotesque, text in Geist. Spacing and motion come from shared CSS variables in `app.css`,
  and every animation turns off when the device asks for reduced motion.
- Small interactions (`public/js/pw-craft.js`, loaded on every page):
  - Delete buttons are "hold to delete": hold for about a second (mouse, touch, or Enter/Space). This replaces the
    "Are you sure?" pop-up for deletes. "Mark as paid" still asks first.
  - Tick boxes are sliding switches; a single highlight glides between the bills sort buttons and the sidebar links.
  - Save buttons show their progress in place ("Adding…", then a tick with "Added") instead of greying out.
  - Search with Ctrl+K (or the search box in the sidebar), a + quick-add menu, a drag slider with a tilting value
    bubble on Wishes (months) and Goals (years), grey placeholder rows while lists load, and sections that fade in
    as you scroll.
- Log-in and sign-up pages: the PennyWise wordmark is drawn as particles that fly in, scatter away from the mouse and
  burst on click (`public/js/pw-signature.js`). It pauses when off-screen, and shows a still image when motion is
  reduced or the browser cannot draw it. `time.mp4` is no longer used there (the file is kept).
- Real-life handling:
  - Half-typed new wishes, goals, bills, budget categories and sign-ups are kept in the browser and come back after
    a reload. Passwords are never saved.
  - Offline: a banner appears and saving waits until you are back online. A double click saves only once.
  - An expired login opens a "Log in again" box on the same page, so nothing typed is lost. Coming back later goes
    to log in and then straight back to the page you were on (`Login.html?next=...`).
  - Videos pause while the tab is hidden; phones get safe-area padding and 44 px tap targets.
- Checked in a test browser at 375, 768 and 1440 px wide, with and without reduced motion, with sample data and an
  empty account: no script errors, no broken links or images, no sideways scrolling.

**First redesign (all 15 pages)**

- Same colours (near-black, PennyWise pink `#ff3366`, gold and green), new layout. One stylesheet,
  `public/css/app.css`, replaces `global.css` and `components.css`. Type is Familjen Grotesk with IBM Plex Mono for
  small labels.
- App pages share a left sidebar (Overview, Spending, Monthly review, Wishes, Long-term goals, Bills and recharges,
  Streaming plans) that becomes a full-screen menu on phones. Log in, Sign up and Complete profile have their own
  simpler layouts.
- The overview opens with a banner where the team's diamonds video (`dash.mp4`) rains behind the greeting (a
  strip above it on phones; a pause button; a still picture for visitors who ask their system for less motion),
  then four numbers (salary, spent, left to spend, saved for goals) instead of the old slideshow. The About page
  shows the six feature pictures as a grid instead of a carousel.
- Pink accents: the larger logo, small capital labels, page titles ending on a pink full stop (like the dot in the
  logo), number-card icons, text links, table headings, the current page in the sidebar, and pink borders on hover.
- Tab icon: the "i" from the wordmark (white serif i with the logo's red dot, #EC1D22) on a black rounded square,
  as `img/favicon.svg`, plus `img/favicon-32.png`, `img/apple-touch-icon.png` and `favicon.ico`. It replaces the
  squashed wordmark. Tab titles are short "Page | PennyWise" names (Dashboard, Spending, Wishes, Goals, Bills...).
- About page pictures redrawn as real pixel art with the same layout, colours and glow. The old AI-made images had
  garbled words ("Assign" and "optimize" scrambled, "cducation", "mobIle", "UCCOMING", "ENTERT", "VIL", "ALMOST
  MANAGED"). Every word is now typed, drawn on the font's pixel grid so it stays sharp, and the example numbers add
  up (₹24,000 over 6 months = ₹4,000 a month; ₹6,00,000 over 5 years = ₹10,000 a month). Wording that promised
  things the app does not do ("pay ... just like a UPI app", "every second counts") now matches the app (pay links,
  due dates). The generator is in `tools/about-art/` (see its README) so wording can be changed later. Font: Press
  Start 2P (SIL OFL); icons: Font Awesome Free (CC BY 4.0).
- Bills are one list with due-date badges, sort chips and a cleaner Add a bill pop-up. Streaming services show their
  real logos where a free-licence file exists (Netflix, YouTube) and the monthly total at the top.
- Copy is shorter and plainer throughout; buttons say what they do.
- Bugs found while redesigning: searches on the Explore pages failed for every category with a "type" filter (cars,
  bikes, clothing, electronics, watches and most goal types) because the filter and the category shared one URL
  name; the server now reads the first as the category and the second as the filter. "Log out" now always signs out
  (the log-in page handles `?logout=1`). Empty fields no longer show "required" errors just because you clicked
  away, which also stopped the Cancel edit button on Wishes/Goals jumping away from the pointer. Monthly review no
  longer crashes when you step to a second month.
- `img/about-logo.webp` and `logo.png` are no longer used by any page; they are kept in case the team wants them
  back.

**Broken before, fixed now**

- Every page that talks to the database crashed on load: the pages loaded the newest supabase-js 2.x (unpinned), which
  now declares a global `supabase`, and each page declared its own `const supabase`. The library version is now pinned
  (2.120.0) and the pages no longer clash with it.
- The old Supabase project is paused, and the pages used three different keys (one of them corrupted). All pages now
  read one `config.js`; `supabase/schema.sql` recreates the database from scratch.
- Names, notes and categories were never HTML-escaped (`PW.escapeHtml` produced `<lt;` instead of `&lt;`), so text
  like `<b>` was interpreted as HTML.
- Sign-up saved the profile without a logged-in session, which fails whenever email confirmation is on.
- Monthly review: stepping to an earlier month recalculated it from today's numbers and overwrote that month's saved
  record. Earlier months are now read-only; with no earlier record it says so instead of reporting "up 100%".
- Wishes / long-term goals: **Edit** deleted the item at once and only re-created it if you saved again. Editing now
  updates the same row, adjusts Goal Savings by the difference, and has a Cancel button.
- Bills: six sample bills dated 2023 were re-inserted whenever the list was empty (also right after deleting your
  last bill). "Pay & Record" recorded the payment on click, before paying. Paying and recording are now separate
  ("Pay online" and "Mark as paid", with a confirmation). Due dates could show a day early west of UTC.
- Budget allocation used a made-up ₹50,000 salary when none was saved; it now asks you to add your salary first.
- Explore pages called `http://localhost:3000` directly, so search failed anywhere else; non-matching searches were
  shown as if they matched. Results are now labelled as sample listings and non-matches are marked.
- Only 4 of 15 pages loaded the icon font (in two versions), so icons were invisible on the rest. All pages now load
  Font Awesome 6.5.2.
- Lookups that can legitimately find nothing (`.single()`) logged errors; they now use `.maybeSingle()`.

**Numbers and charts**

- Dashboard doughnut slices now add up to the salary (spent, goal savings, budgeted but not yet spent, not budgeted).
- Bar charts show every category name, keep value labels clear of the legend, and re-measure once the web font loads
  (labels were clipped, e.g. "ntertainment").
- Money is formatted the Indian way everywhere (₹1,23,456). A category at exactly 100% says "Fully used".
- The streaming page total adds up only the plans you say you pay for, not the cheapest plan of every service.

**Design and content**

- Page titles were pushed off-centre (and off-screen on phones) by a CSS trick that the slide-in animation cancelled.
- Fake content removed: the "Today's Market" chart (made-up prices) is now a real "This month so far" summary;
  placeholder address/phone, dead links and a newsletter form that subscribed nobody are gone; the year is current.
- About page described features that do not exist yet (bank integration, AI budgeting, investment advice, two-step
  verification). It now describes what the app does, and those ideas are listed under "Our Vision".
- Media: login video 69 MB → 6.8 MB, About images 13.1 MB → 0.44 MB (WebP); the dashboard video is 1.7 MB.
  Profile photos are resized to 256 px before saving (they were stored up to 2 MB and loaded on every page).
- "Remember me" on the login page now works; already-logged-in visitors skip the login form.
