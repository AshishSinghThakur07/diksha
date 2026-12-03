# DIKSHA — Coaching Management Platform

> A smart, scalable SaaS platform for coaching institutes in India.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + Tailwind CSS + PWA |
| Backend | Node.js + Express.js |
| Database | PostgreSQL 15+ (Mongoose schema validation) |
| Auth | JWT (HTTP-only cookies) + bcryptjs |
| Routing | React Router v6 |
| HTTP Client | Axios |

## Project Structure

```
diksha/
├── client/                  # React + Vite frontend
│   ├── public/
│   │   └── manifest.json    # PWA manifest
│   ├── src/
│   │   ├── components/      # Reusable UI components
│   │   ├── context/         # React context (AuthContext)
│   │   ├── pages/           # Route-level page components
│   │   ├── services/        # API service layer (Axios)
│   │   └── utils/           # Utility functions
│   ├── index.html
│   └── vite.config.js
├── server/                  # Express.js REST API
│   └── src/
│       ├── config/          # DB connection
│       ├── controllers/     # Route handlers
│       ├── middleware/      # Auth + error middleware
│       ├── models/          # Mongoose models
│       ├── routes/          # Express routes
│       └── utils/           # Helpers (JWT, crypto)
├── docs/                    # Architecture documentation
└── tools/                   # Development tools & audit scripts
```

## Getting Started

### Prerequisites
- Node.js >= 24
- PostgreSQL 15+ with a fresh database for DIKSHA

### Installation

```bash
# Install server dependencies
cd server && npm install && cd ..

# Install client dependencies
cd client && npm install && cd ..
```

### Configuration

```bash
# Server
cp server/.env.example server/.env
# Edit server/.env with DATABASE_URL and your JWT secret. For tests, set TEST_DATABASE_URL to a dedicated PostgreSQL database.
```

From the server directory, run `npm run migrate` to install the schema on a fresh PostgreSQL database. Production startup uses the runtime database role to verify that migrations are already applied. Development and isolated tests apply migrations at startup. Run `npm run seed` on a dedicated development database to create demo institutes and accounts.

The [production release runbook](docs/deployment/production-release.md) covers the same-origin container, migration and runtime database roles, staging verification, backups and rollback.

See [Modules 41–45](docs/modules/platform-41-45.md) for institute operations, workspace branding, custom-domain deployment, subscription analytics, and audit logs.

See [Modules 46–50](docs/modules/release-46-50.md) for security, performance, reliability, QA, and launch verification.

### Development

```bash
# Start Express API server (port 5000)
cd server && npm run dev

# Start React Vite client (port 5173) — in a separate terminal
cd client && npm run dev
```

### Architecture Audit

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\verify-diksha.ps1
```

## Roles

| Role | Description |
|---|---|
| SUPER_ADMIN | Platform-level admin |
| INSTITUTE_ADMIN | Institute owner/admin |
| BRANCH_ADMIN | Branch-level admin |
| TUTOR | Teacher/faculty |
| STUDENT | Enrolled student |
| PARENT | Parent/guardian |

## API Endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/signup` | Public | Institute onboarding: create a **new** institute + its owner (`role: owner`) and sign in. Body: `instituteName`, `fullName`, `email`, `password`, optional `phone`, `preferredLanguage` (`en`/`hi`). `role` / `instituteId` are rejected |
| POST | `/api/auth/login` | Public | Login with email + password; returns `user` incl. `role`, `instituteId`, `preferredLanguage`, `avatarUrl` |
| POST | `/api/auth/logout` | Protected | Logout (clear cookie) |
| GET | `/api/auth/me` | Protected | Get current user |
| POST | `/api/auth/forgot-password` | Public | Request password reset |
| POST | `/api/auth/reset-password` | Public | Reset password with token (single-use; token stored as SHA-256 digest) |
| GET | `/api/account/profile` | Protected | Get profile |
| PUT | `/api/account/profile` | Protected | Update profile |
| PUT | `/api/account/change-password` | Protected | Change password |
| POST | `/api/institutes` | Platform admin | Create an institute (normally created by signup) |
| GET | `/api/institutes` | Platform admin | List institutes |
| GET | `/api/institutes/:id` | Own institute | Get an institute (other tenants: `404`) |
| PUT | `/api/institutes/:id` | Institute owner | Update profile/contact/address/branding/settings; `status`, `subscriptionPlan`, `settings.maxBranches`/`maxStudents` are platform-admin only |
| DELETE | `/api/institutes/:id` | Institute owner | Archive (soft delete) |

Request/response shapes, onboarding decision and known limitations: [`docs/modules/module-03/mern-authentication.md`](docs/modules/module-03/mern-authentication.md).

### Tests

```bash
cd server && npm test            # node:test + isolated PostgreSQL schemas; tests live in the root tests/ folder
cd server && npm test -- auth    # only test files whose path contains "auth"
```

### Branch endpoints (`/api/branches`, see docs/modules/module-06/API.md)

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/api/branches`, `/api/branches/:id` | `branch.read` (scoped to your institute / branches) |
| POST | `/api/branches` | `branch.create` |
| PATCH | `/api/branches/:id` | `branch.update` |
| POST | `/api/branches/:id/{activate,suspend,archive}` | `branch.activate` / `branch.suspend` / `branch.archive` |
| GET / PATCH | `/api/branches/:id/settings` | `branch.read` / `branch.manage_settings` |
| GET / POST / DELETE | `/api/branches/:id/members`, `/member-candidates` | `branch.read_members` / `branch.manage_members` |
| GET / POST | `/api/branches/context`, `/api/branches/active` | `branch.read` (branch switching) |

### Plans and subscriptions (Module 07, see docs/modules/module-07/API.md)

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/api/plans`, `/api/plans/catalog`, `/api/plans/:id` | `plan.read` (institutes see only plans on offer) |
| POST / PATCH / PUT / POST | `/api/plans`, `/api/plans/:id`, `/:id/entitlements`, `/:id/{activate,deactivate,archive}` | `plan.manage` (platform only) |
| GET | `/api/subscription`, `/api/subscription/events` | `subscription.read` (your institute) |
| GET | `/api/subscription/entitlements` | `entitlement.read` (every role: what the plan allows + usage, no billing) |
| POST | `/api/subscription/{trial,cancel,revoke-cancellation,plan-change-request}` | `subscription.start_trial` / `.cancel` / `.request_change` |
| POST | `/api/subscription/{assign,activate,pause,past-due,renew,expire,change-plan}` | `subscription.manage` (platform only) |
| GET | `/api/subscriptions`, `/api/subscriptions/unsubscribed` | `subscription.manage` (platform overview) |

Plan changes are requests the platform applies. Limits (`branches.max`) are enforced on the server.

### Payment and billing

- [Module 38 · Online student fee collection](docs/modules/module-38/README.md)
- [Module 39 · SaaS billing and invoices](docs/modules/module-39/README.md)
- [Module 40 · SaaS checkout and subscription renewal](docs/modules/module-40/README.md)

PostgreSQL migration `004_billing.sql` installs the invoice and gateway ledgers. Checkout remains unavailable until the matching Razorpay account and webhook are configured.

## Tests

```bash
npm test          # server + tests/ against TEST_DATABASE_URL
npm run lint
cd server && npm run dev:demo   # API on a dedicated seeded DEMO_DATABASE_URL, then: cd client && npm run dev
```

## License

MIT — Ashish Singh
