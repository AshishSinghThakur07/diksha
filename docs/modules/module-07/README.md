# Module 07 — SaaS Subscription Foundation

Establishes the subscription architecture beneath an Institute — **Plan → Entitlements → Subscription → Usage → Feature access** — with server-side
entitlement/limit enforcement, a trial foundation, an append-only history, platform plan management and an institute subscription page.
**No payment processing**: the boundary to the future payment module is documented (ARCHITECTURE §5).

**Status:** see [`VERIFICATION.md`](./VERIFICATION.md) (written in Sprint 10).

## Documents

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Audit, mapping of the brief to MERN, the six concepts, layering, decisions D1–D12, payment boundary |
| [DATA_MODEL.md](./DATA_MODEL.md) | `plans`, `plan_entitlements`, `subscriptions`, `subscription_events`, money, dates, migration |
| [LIFECYCLE.md](./LIFECYCLE.md) | Plan and subscription state machines, actions, cancellation, time-driven transitions |
| [ENTITLEMENTS.md](./ENTITLEMENTS.md) · [USAGE_LIMITS.md](./USAGE_LIMITS.md) · [UI.md](./UI.md) | the entitlement catalog, usage & feature gating, and the screens |
| AUTHORIZATION.md · API.md · TESTING.md · VERIFICATION.md | added as the sprints land |

## Sprints

| Sprint | Theme |
| --- | --- |
| 01 | Audit & architecture (docs) |
| 02 | Plan data model, money/currency, dev-safe seed plans |
| 03 | Plan entitlements, catalog, plan management API |
| 04 | Subscription model, lifecycle table, effective state |
| 05 | Trial & subscription service layer |
| 06 | Subscription events & audit |
| 07 | Feature gating & usage foundation (`branches.max` enforced) |
| 08 | Platform + institute subscription UI |
| 09 | Security, tamper tests, UX/accessibility |
| 10 | Full verification |
