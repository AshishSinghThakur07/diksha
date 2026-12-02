# DIKSHA UI redesign implementation plan

The plan covers the ten redesign packages on `ui/premium-redesign`. The baseline is `da5ecdc` on PostgreSQL, with 75 route declarations serving 70 page files. The public homepage uses a colorful marketing palette. The internal app and account screens use monochrome Light, Dark and System modes, subtle surface elevation, and visible focus indicators. Route destinations, role filters, data sources, validation, authorization and tenant branding stay with their existing implementations.

| Package | Existing scope and implementation sequence | Acceptance check | Status |
| --- | --- | --- | --- |
| 01 Design foundation | Semantic monochrome tokens, Light/Dark/System, shared controls and feedback. | First paint with JavaScript bundle blocked, persistence, OS changes, reduced motion and dialog focus restoration. | `66db470`, `980a145` |
| 02 Public landing | Scoped colorful palette, marketing navigation, interactive read-only preview, feature and role summaries, FAQ and footer. | Mobile menu, real signup destination, keyboard-operated preview, zero reported axe A/AA violations on homepage in Light and Dark. | `768f375`, `980a145` |
| 03 Application shell | Role-based sidebar, mobile drawer, account menu, existing navigation hierarchy. | Identical role URLs and navigation counts across all six seeded roles. Mobile drawer closes on Escape and restores focus. | `106165e` |
| 04 Dashboards and analytics | Real metrics with stable number formatting, theme-aware chart axes, legends and tooltips. | 40 focused dashboard and analytics presentation tests. Existing data fields and query parameters are retained. | `eaae855` |
| 05 Institute and user setup | Sign-in, signup and password recovery styling, accessible password controls and user directory. | Original auth destinations and API contract, visible leaf titles, browser check for the existing user search query. | `fc69909` |
| 06 Academics and people | Native table styling, wrapping timetable entries, clearer profiles and batch filters. | Existing scheduling and assignment code, mobile table containment and keyboard focus. | `670fbbf` |
| 07 Attendance and communications | Explicit selected marks, better focus in feeds and a steady unread indicator. | Existing actions, status labels, tenant checks and notification delivery rules. | `ad65b6d` |
| 08 Learning and assessment | Monochrome learning surfaces, readable material cards, labelled autosave and timer states. | Existing state lifecycle and protected PWA, question, assessment and results code. | `5aade97` |
| 09 Finance and subscriptions | Tabular currency, invoice status labels and correctly rendered fee metric icons. | Existing currency formatting, distinct fee and SaaS routes, current checkout and invoice workflows. | `8300e18`, `de59cdf` |
| 10 Platform administration | Existing platform overview, subscription directory and plan screens. | Existing platform-only guard and recorded scope gaps for Modules 41–45. | `164394d` |

## Baseline and scope gaps

- Module 01 is listed as unknown in the integration registry. It has no verifiable standalone scope. **BLOCKED**.
- Modules 02 and 04 are data foundations. Module 03 is session and identity. The UI reuses their current contracts. The PostgreSQL adapter already uses Mongoose schema validation internally and remains in place.
- Modules 05–36 are identified in `MODULE_REGISTRY.md`. Modules 37–40 have payment documentation and the current fee or SaaS surfaces. Module 37 has a manual recording and search API, but no standalone payment-management route for receipt reprints or the complete refund lifecycle. **BLOCKED** for those screens.
- Modules 41–45 have no numbered implementation or routes on the baseline. Custom domains, DNS and SSL verification, white-label configuration, SaaS revenue reporting, and dedicated audit-log management are **BLOCKED**. Existing platform overview, plans and subscription pages remain in scope.
- Frontend dependencies already include Tailwind, Lucide and Recharts. Build on the existing shared component APIs. Use Motion for bounded entrances, Radix for modal semantics, and Sonner behind the existing toast API. Use native tables and controls where those preserve semantics. A second animation engine and a table engine add no necessary functionality.

## Verification and handoff

The Chromium runs captured baseline and redesigned views at 1440 px, 834 px and 390 px. Signed-in screenshots used a separate seeded PostgreSQL database. Managed interactive preview was blocked by a relay timeout. Browser coverage is representative. [Baseline homepage](ui-redesign/landing-before.webp) · [Colorful homepage](ui-redesign/landing-after.webp) · [Monochrome dashboard](ui-redesign/dashboard-dark.webp)

- Baseline lint and build passed. The baseline probe passed 84 client-contract tests.
- `npm run lint`, `npm --prefix client run lint` and `npm --prefix client run build` passed. The build still reports its large-chunk warning. The main JS chunk changed from 362.44 kB to 443.26 kB gzip, with dedicated font assets and the added UI dependencies.
- `npm --prefix server test` with isolated PostgreSQL passed **2,150 of 2,150 tests**. Chromium also passed the six-role shell and navigation checks, user search, and representative academic, communication, learning, finance and platform routes.
- The protected-path diff passed with `git diff --exit-code da5ecdc -- server client/src/App.jsx client/src/services client/src/hooks client/src/store client/src/utils client/src/constants/navigation.jsx client/public client/vite.config.js`.

The implemented scope passed these checks. Missing modules and the managed preview remain blocked.
