# DIKSHA

![License](https://img.shields.io/badge/license-MIT-blue)

DIKSHA is a Coaching Center SaaS Platform for India, built with Next.js, TypeScript, Tailwind CSS, and Supabase.

## Tech Stack
- Framework: Next.js (App Router)
- Language: TypeScript
- Styling: Tailwind CSS
- Database/Auth: Supabase
- Testing: Vitest & Playwright

## Getting Started

### Prerequisites
- Node.js 18+
- Supabase CLI (optional, for local development)

### Install
```bash
npm install
```

### Environment Setup
Copy `.env.example` to `.env.local` and fill in your Supabase keys.

### Development Server
```bash
npm run dev
```

## Project Structure
- `src/`: Client components, app router, hooks, utils
- `server/`: Server-side business logic
- `shared/`: Code shared between client and server
- `database/`: Migrations, seeds, functions, policies

## Contributing
See the docs folder for more information on contributing.

## License
MIT
