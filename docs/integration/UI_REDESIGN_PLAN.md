# DIKSHA UI redesign implementation plan

The plan covers the ten redesign packages on `ui/premium-redesign`. The baseline is `da5ecdc` on PostgreSQL, with 75 route declarations serving 70 page files. Preserve route destinations and order, layout hierarchy outside the homepage, data sources, validation, authorization, workflows, and tenant branding. All product changes belong under `client/`.

| Package | Existing scope and implementation sequence | Acceptance check | Status |
| --- | --- | --- | --- |
| 01 Design foundation | Module 05 and shared React primitives. Introduce semantic monochrome tokens, Light/Dark/System, keyboard focus, feedback and reduced motion. | First paint, persistence, OS sync, focus, contrast, responsive primitives. | Planned |
| 02 Public landing | `/` and existing auth destinations. Build marketing navigation, hero, labelled product walkthrough, feature and role summaries, FAQ and footer. | Read-only preview with no private data, responsive links, real CTA destinations and accessible interactions. | Planned |
| 03 Application shell | The existing dashboard, auth and public layouts, role-based sidebar, mobile drawer, header and menus. | Same item order, role visibility, destinations and workflow state. | Planned |
| 04 Dashboards and analytics | Module 08 role dashboards and Modules 18, 34–35 charts, filters, activity and data states. | Existing values, queries and filters agree with baseline. Chart series remain distinguishable in both themes. | Planned |
| 05 Institute and user setup | Modules 03, 06, 09–10. Apply shared styles to signup, branch setup, users and account flows. | Original form contracts, validation, actions and access restrictions. | Planned |
| 06 Academics and people | Modules 09–16. Refine students, parents, teachers, batches, courses, subjects, sessions and timetable. | Original editing, assignment and scheduling behavior, accessible table and timetable overflow. | Planned |
| 07 Attendance and communications | Modules 17–20 and 25. Refine attendance states, announcements, threads, moderation and notifications. | Existing marking, targeting, acknowledgment and notification actions. | Planned |
| 08 Learning and assessment | Modules 21–35. Refine files, materials, offline content, assignments, questions, quizzes, exams, evaluation and results. | Original install and offline behavior, timers, autosave, scoring and publication. | Planned |
| 09 Finance and subscriptions | Modules 07 and 36–40. Refine fee detail, payment and reconciliation views, plans and SaaS invoices. | Values and action states agree with baseline. Fee and SaaS flows remain separate. | Planned |
| 10 Platform administration | Existing platform overview, plan and subscription screens. | Platform-only routes and real metrics. Record unavailable Modules 41–45 separately. | Planned |

## Baseline and scope gaps

- Module 01 is listed as unknown in the integration registry. It has no verifiable standalone scope. **BLOCKED**.
- Modules 02 and 04 are data foundations. Module 03 is session and identity. The UI reuses their current contracts. The PostgreSQL adapter already uses Mongoose schema validation internally and remains in place.
- Modules 05–36 are identified in `MODULE_REGISTRY.md`. Modules 37–40 have payment documentation and the current fee or SaaS surfaces. Module 37 has a manual recording and search API, but no standalone payment-management route for receipt reprints or the complete refund lifecycle. **BLOCKED** for those screens.
- Modules 41–45 have no numbered implementation or routes on the baseline. Custom domains, DNS and SSL verification, white-label configuration, SaaS revenue reporting, and dedicated audit-log management are **BLOCKED**. Existing platform overview, plans and subscription pages remain in scope.
- Frontend dependencies already include Tailwind, Lucide and Recharts. Build on the existing shared component APIs. Use Motion for bounded entrances, Radix for modal semantics, and Sonner behind the existing toast API. Use native tables and controls where those preserve semantics. A second animation engine and a table engine add no necessary functionality.

## Verification and handoff

Audit package diffs and run focused checks before continuing. Check layout at desktop, tablet and phone widths in both themes. Exercise keyboard focus, dialogs, light and dark switching, OS preference changes, reduced motion, loading, empty and error states. Capture representative screenshots with isolated data where browser access permits. Run frontend lint, the production build, PostgreSQL regression tests and a protected-path diff against the baseline before handoff. Record the outcome and commit for each package without creating empty commits.

Baseline checkout was clean. The preceding run on the same application code passed 2,150 PostgreSQL tests. The redesign baseline probe passed 84 client-contract tests.
