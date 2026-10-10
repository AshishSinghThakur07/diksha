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
cd server && npm test            # node:test + in-memory MongoDB; tests live in the root tests/ folder
cd server && npm test -- auth    # only test files whose path contains "auth"
```

## License

MIT — Ashish Singh
