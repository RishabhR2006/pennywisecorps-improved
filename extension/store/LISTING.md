# PennyWise extension: store listing

Everything the four stores ask for, ready to paste. `<site>` is the website address on Cloudflare Pages:
`https://pennywisecorps.pages.dev`. The packages are built for that address:
`node tools/build-extension.js https://pennywisecorps.pages.dev`.

Packages (in `extension/dist/`):
- Chrome Web Store, Microsoft Edge Add-ons, Opera add-ons: `pennywise-chromium-1.0.0.zip`
- Firefox Add-ons: `pennywise-firefox-1.0.0.zip`

Pictures (in this folder): `screenshot-1-month.png`, `screenshot-2-private.png`, `screenshot-3-website.png`
(1280x800), `promo-small-440x280.png`, `promo-marquee-1400x560.png`, `logo-300.png`, and the 128 px icon at
`extension/src/icons/icon-128.png`. The names and amounts in the screenshots are made-up test data.

## Texts

**Name:** PennyWise

**Short description** (Chrome "summary", at most 132 characters; also Firefox "summary"):
Your PennyWise budget in the toolbar: what is left to spend this month, bills due soon, and quick spending notes.

**Description:**

PennyWise is a simple budgeting app. This extension puts your month in your browser toolbar.

What it does
- Shows how much is left to spend this month, how much you have spent of your budget, and how many days are left.
- Lists bills that are overdue or due in the next 7 days.
- Lets you note spending in a category in two taps, without opening a tab.
- Opens the full PennyWise website for everything else: budget plans, monthly reviews, wishes, long-term goals,
  bills and streaming plans.

Private by design
- Your records can be read only by your own account.
- No ads, no analytics, no trackers. Your data is never sold or shared.
- The extension asks for no browser permissions: it cannot read or change the websites you visit.
- It talks only to the PennyWise database. Log out and nothing stays behind.

You need a free PennyWise account; make one on the website. Amounts are shown in Indian rupees.

**Category:** Chrome: Productivity. Edge: Productivity. Firefox: Other. Opera: Productivity.

**Language:** English

**Website / homepage:** `<site>/`
**Support / contact email:** pennywisecorps@gmail.com (the address the app already shows; confirm with Nakul who reads it)
**Privacy policy URL:** `https://pennywisecorps.pages.dev/privacy.html`

## Chrome Web Store: Privacy practices tab

- **Single purpose:** Shows the signed-in user's PennyWise budget summary and bills due soon, and lets them record
  spending in their own PennyWise account.
- **Permission justification:** none requested (the manifest has no `permissions` and no `host_permissions`).
- **Remote code:** No, I am not using remote code. (All JavaScript is in the package; supabase-js is bundled as
  `vendor/supabase.js`.)
- **Data usage**, tick:
  - Personally identifiable information (the account's email address and first name)
  - Authentication information (email and password, sent only to sign in)
  - Financial and payment information (the user's own budget amounts, spending and bills)
  Leave everything else unticked (health, personal communications, location, web history, user activity, website
  content).
- **Certify all three:** not sold to third parties; not used or transferred for purposes unrelated to the single
  purpose; not used or transferred to determine creditworthiness or for lending.

## Microsoft Edge Add-ons (Partner Center)

Same package and texts as Chrome. Properties: category Productivity; privacy policy required: yes, `https://pennywisecorps.pages.dev/privacy.html`;
"Does your product access, collect or transmit personal information?" Yes (email, name, password for sign-in, and the
user's own budget records, sent only to the PennyWise database). Notes for certification:

> PennyWise is a budgeting app. The popup signs in to the user's own PennyWise account (Supabase) and shows their
> month. It requests no browser permissions and has no content scripts or background script. A test account can be
> provided on request.

## Firefox Add-ons (addons.mozilla.org)

- Upload `pennywise-firefox-1.0.0.zip`, "On this site" (listed).
- The manifest already declares Firefox's data collection: `authenticationInfo`, `personallyIdentifyingInfo`,
  `financialAndPaymentInfo` (required), and the add-on ID `{6f1d1d6c-2a5e-4f43-9c1e-3b7f6f0c8a51}` (never change it).
- "Do you need to submit source code?" No: nothing is minified by us. Notes for reviewers:

> vendor/supabase.js is the unmodified file dist/umd/supabase.js from the npm package @supabase/supabase-js 2.120.0
> (https://unpkg.com/@supabase/supabase-js@2.120.0/dist/umd/supabase.js). The fonts are unmodified files from
> @fontsource-variable/geist 5.3.1 and @fontsource-variable/bricolage-grotesque 5.3.2 (OFL). Everything else is
> hand-written and unminified. The popup signs in to the user's own PennyWise account (Supabase) and shows their
> month; no permissions, no content scripts, no background script. A test account can be provided on request.

- License: All Rights Reserved (or the licence you and Nakul choose). Privacy policy: paste the text of
  `public/privacy.html` or link `https://pennywisecorps.pages.dev/privacy.html`.

## Opera add-ons

Upload `pennywise-chromium-1.0.0.zip`; same texts, screenshots and privacy policy URL.

## Not possible from Windows

Safari needs an Apple Developer account (US$99 a year) and Xcode on a Mac. Brave, Vivaldi and other Chromium browsers
install from the Chrome Web Store, so they are covered by the Chrome listing.
