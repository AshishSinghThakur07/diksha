# DIKSHA — Coaching Management Platform

> A smart, scalable SaaS platform for coaching institutes in India.

## Tech Stack (MERN)

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite + Tailwind CSS + PWA |
| Backend | Node.js + Express.js |
| Database | MongoDB + Mongoose |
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
- Node.js >= 18
- MongoDB (local or MongoDB Atlas)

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
# Edit server/.env with your MongoDB URI and JWT secret
```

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
| POST | `/api/auth/signup` | Public | Register new user |
| POST | `/api/auth/login` | Public | Login with email + password |
| POST | `/api/auth/logout` | Protected | Logout (clear cookie) |
| GET | `/api/auth/me` | Protected | Get current user |
| POST | `/api/auth/forgot-password` | Public | Request password reset |
| POST | `/api/auth/reset-password` | Public | Reset password with token |
| GET | `/api/account/profile` | Protected | Get profile |
| PUT | `/api/account/profile` | Protected | Update profile |
| PUT | `/api/account/change-password` | Protected | Change password |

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

No payment gateway yet: a plan change is a *request* the platform applies. Limits (`branches.max`) are enforced on the server.

## Tests

```bash
npm test          # server + tests/ against a real in-memory MongoDB
npm run lint
cd server && npm run dev:demo   # API on a seeded throw-away database (no Atlas needed), then: cd client && npm run dev
```

## License

MIT — Ashish Singh
