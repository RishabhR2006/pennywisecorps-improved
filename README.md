# PennyWise (improved copy)

PennyWise is a personal budgeting web app. You split your monthly salary into budget categories, record what you spend,
plan wishes and long-term goals as monthly savings, keep a list of bills, and get a monthly recap.

This repository is a copy of [nakuldm/pennywisecorps](https://github.com/nakuldm/pennywisecorps) with bugs fixed,
a new database setup, and a full visual redesign. The original repository is unchanged.

## Run it locally

```bash
npm install
npm start            # serves the site and the product-search API on http://localhost:3000
```

Open http://localhost:3000. Pages are plain HTML in `public/`; `server.js` serves them and the sample product search
used by the Explore pages (`/api/search`).

## Database (Supabase)

The site needs a Supabase project. Its address and public key live in one file: `public/js/config.js`.

To set up a new project:

1. Create a project at [supabase.com](https://supabase.com) (free plan is fine).
2. In the project, open **SQL Editor**, paste all of `supabase/schema.sql`, and click **Run**. It creates the seven
   tables, turns on Row Level Security (each account can read and change only its own rows), adds a trigger that
   creates a profile row at sign-up, and adds three starter streaming services. It is safe to run more than once.
3. Open **Authentication → Sign In / Providers** and switch **Confirm email** off. Usernames are turned into
   addresses like `username@gmail.com` that nobody can receive mail at, so confirmation emails can never arrive.
4. Open **Settings → API Keys → Legacy** and copy the project URL and the **anon public** key into
   `public/js/config.js`. Never put the `service_role` / secret key in the site.

## What changed in this copy

**Redesign (all 15 pages)**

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
