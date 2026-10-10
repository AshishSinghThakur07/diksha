# Module 07 — User interface

> The UI **presents** the subscription model; it enforces nothing. Every button the server would refuse is still refused by the
> server, and every figure shown is read from the API. If the UI is stale or tampered with, the worst outcome is a button that the
> server then answers with a 403/409.

There is **no checkout, no card form, no "upgrade now"** anywhere (payments do not exist — see ARCHITECTURE §5). Where a purchase
would go, the UI says so: *"Online payment isn't available yet. To change plan, send a request and the DIKSHA team will get in touch."*

## 1. Screens

### Institute administrator — `/dashboard/subscription`

| Section | What it shows | Actions (only those the server lists in `subscription.actions`) |
| --- | --- | --- |
| Current plan | plan, status badge, price, start, trial end / period end / grace end, "cancellation scheduled" and "access paused" notices | **Request plan change** (opens a plan picker; changes nothing), **Cancel at period end** / **Keep my subscription** |
| Usage | one meter per numeric entitlement ("2 of 10 branches", progress bar, "Almost at your limit" / "Limit reached"), features included / not included | — |
| Plans | every plan on offer as a card with price, trial and what it includes; the current plan is marked | **Start free trial** (once, on plans with a trial, when the institute never had a subscription) |
| History | the append-only event timeline, newest first, "Show older" | — |

States handled explicitly: loading skeleton · error with retry · forbidden (not an administrator) · no subscription (trial offer) ·
trialing · active · cancellation scheduled · past due (grace date) · paused · cancelled / expired (data stays viewable) · plan
change refused because usage exceeds the new plan (the numbers are shown in the dialog).

A platform administrator who opens this URL is redirected to `/platform/subscriptions`.

### Platform administrator

| Route | Purpose |
| --- | --- |
| `/platform/plans` | all plans (filter by status): table on wide screens, cards on phones |
| `/platform/plans/new` | create a plan (name, immutable code, interval, currency, price, trial, order) |
| `/platform/plans/:planId` | edit details (price/currency/interval lock once a subscription uses the plan), edit entitlements, **Put on offer / Take off offer / Archive**, live preview "as institutes see it" |
| `/platform/subscriptions` | every institute's subscription (search, status filter, pagination) + **institutes without a subscription** (so a plan can be assigned) |
| `/platform/subscriptions/:instituteId` | one institute: summary, usage, history, and **Assign plan / Activate / Renew period / Pause / Mark past due / Change plan / Expire now** |

The institute is named in the URL and sent as the `X-Institute-Id` header, which the server honours **only** for platform
administrators. A URL that is not a 24-hex id never reaches the API.

**Direct URLs.** Every `/platform/*` route is wrapped in `PlatformOnly`: anyone who is not a platform administrator sees "This area is
for platform administrators" instead of the screen. (Found during verification: without it an institute owner typing `/platform/plans`
saw the on-offer plans with a "New plan" button, and `/platform/subscriptions/<id>` showed *their own* subscription under a platform
heading, because the server ignores the institute header for them. No data leaked and every write was refused, but the screens should
not be reachable.) The guard is a convenience; the API refuses every platform action to everyone else regardless. Anonymous visitors are
redirected to the sign-in page.

**Change plan** shows the server's refusal when the institute already uses more than the new plan allows
("Branches: currently 2, the new plan allows 1") and then offers an explicit **Apply anyway** (existing data is kept, adding more
stays blocked).

### Where the plan shows up elsewhere

* **Branches list** — "Plan usage: 2 of 10 branches", or "You have used all the branches your plan allows", or "more branches than
  your plan allows … adding more is paused", with a link to the subscription page for administrators.
* **New branch** — a refusal because of the plan (limit reached, trial over, paused…) is explained in a warning (`PlanLimitNotice`)
  with what to do next, and the form data is kept.
* **Navigation** — owners get *Subscription*; platform administrators get their own menu (*Overview, Plans, Subscriptions*).

## 2. Code map

| Concern | File |
| --- | --- |
| API calls | `services/subscriptionService.js`, `services/planService.js` (no ids, prices or statuses in bodies) |
| Plan hints for the whole app | `context/SubscriptionContext.jsx` (`active`, `entitlement(key)`, `hasFeature`, `isAtLimit`, `can(permission)`) — hints only |
| Pure logic (unit-tested against the server) | `utils/money.js`, `utils/subscriptionPresentation.js`, `utils/planForm.js`, `utils/describeError.js` |
| Components | `components/subscription/*` (badges, `UsageMeter`, `EntitlementList`, `PlanCard`, `ActionDialog`, `PlanPickerDialog`, `SubscriptionActionBar`, `SubscriptionSummary`, `SubscriptionHistory`, `PlanLimitNotice`, `PlanForm`, `EntitlementEditor`) |
| Pages | `pages/subscription/SubscriptionPage.jsx`, `pages/platform/*` |

## 3. Money in the browser

Prices travel as **integer minor units** and are never computed with floats. The plan form takes major units as text (`"1499.50"`),
converts them with a string parser (`parseMajorToMinor`), refuses more decimals than the currency has (JPY 0, INR 2, KWD 3) and shows
stored values with `Intl.NumberFormat`. `tests/unit/subscription.client-logic.test.js` proves the client and server formatters and
parsers agree for every tested currency and amount, and that every payload the form builds is accepted by the server's own validators.

## 4. Accessibility

* One `h1` per page, sections are labelled `h2`s; the page heading receives focus on arrival.
* Every control has a visible label; errors are tied to their input (`aria-invalid`, `aria-describedby`) and summarised in a
  `role="alert"` banner that takes focus; the first invalid field is focused.
* **Meaning never depends on colour alone**: statuses are words ("Past due"), included / not-included rows carry visually-hidden
  text ("Included:" / "Not included:"), usage meters show the figures and a note ("Limit reached"), and `role="progressbar"`
  exposes value, maximum and a spoken value text.
* Dialogs are `aria-modal`, named, move focus in, close on Escape and return focus to the button that opened them (verified).
* Tables have a phone alternative (cards); touch targets are ≥ 40 px; buttons are full-width on phones.
* Text contrast ≥ 4.5:1 (the audit found and fixed "Not included" rows at 2.56:1).

Design-system defects found by the audit and fixed, because they affect everything: `Alert` titles were `<h4>` (skipping heading
levels) — now paragraphs; required asterisks on `Select` / `Textarea` / `DateInput` were red-500 (3.8:1) and announced — now red-600 and
`aria-hidden`, with `aria-required` on the control.

## 5. Responsiveness and PWA

Verified at 375 px (no horizontal scroll, stacked full-width actions, cards instead of tables) and at 1024 px (the plan editor's
two-column layout moves to `xl` because the sidebar leaves too little width at `lg`). The production build was checked as an
installable PWA: the manifest (standalone, scope `/`, 192 / 512 / maskable icons — all present) and a generated service worker
that precaches the app shell and the new pages' bundle.

Caching of subscription data: the existing runtime rule caches only `GET`s to an `https://api.*` origin (`NetworkFirst`, 24 h);
same-origin `/api` requests (the development proxy and a same-origin deployment) are not cached at all. Either way the cached
data is used only for **display** when offline — every write is re-checked by the server and fails offline with the existing
offline banner, so a stale plan can never enable anything.

## 6. Verification performed

| Check | How | Result |
| --- | --- | --- |
| Build | `vite build` | passes |
| Client logic parity | `tests/unit/subscription.client-logic.test.js` | passes |
| Mechanical accessibility audit | `tests/tools/a11y-audit.browser.js` run on every new page and dialog | 0 findings after fixes |
| Keyboard behaviour of dialogs | focus in / Escape / focus return | verified |
| Responsive | 375 px, 768 px (tablet) and 1024 px in the in-app browser: no horizontal scroll, layouts adapt (cards ↔ tables, 1 / 2 / 4 plan columns, hamburger navigation below `lg`) | verified |
| End-to-end flows | institute: view, request refused with numbers, request recorded, trial state with days left, plan-limit notice on branch create; platform: assign list, assign a plan to an institute with none, forced plan change, create / validate / save entitlements / put a plan on offer | verified against the demo stack |
| Direct URLs | anonymous → sign-in; institute owner on every `/platform/*` URL → "for platform administrators", with the underlying API answering 403 | verified |
| States | loading skeleton, error with retry (network failure injected for the subscription call only, then recovered), empty ("never had a subscription", "No history yet"), forbidden | verified |

`axe-core` was **not** run: it is not a dependency of the repository and was not installed without approval. The audit script covers
the mechanical rules (names, labels, ids, ARIA references, headings, landmarks, contrast); a screen-reader pass and an axe run remain
recommended before release.
