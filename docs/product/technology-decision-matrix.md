# Technology Decision Matrix

| Technology | Purpose | Alternative Considered | Why Selected | Cost | Scalability | Risk |
|---|---|---|---|---|---|---|
| **Next.js 14+** | Frontend + API | Remix, Vite+Express | Full-stack React, App Router, Vercel integration, SSR/SSG, large ecosystem | Free | High (Vercel auto-scale) | Low |
| **React 18+** | UI Library | Vue, Svelte | Market standard, largest ecosystem, talent pool | Free | High | Low |
| **TypeScript 5+** | Type Safety | JavaScript | Catches errors early, better DX, self-documenting | Free | N/A | Low |
| **Tailwind CSS 3+** | Styling | CSS Modules, styled-components | Utility-first, fast development, consistent design, small bundle | Free | N/A | Low |
| **Supabase** | Backend-as-a-Service | Firebase, custom backend | PostgreSQL, open-source, generous free tier, Auth+Storage+Realtime, India region | Free tier, then $25/mo | High | Medium (vendor) |
| **PostgreSQL** | Database | MySQL, MongoDB | Relational, RLS, mature, best for multi-tenant SaaS | Via Supabase | High | Low |
| **Supabase Auth** | Authentication | NextAuth, Auth0, Clerk | Integrated with Supabase, free tier, JWT, social auth | Free tier | High | Low |
| **Supabase Storage** | File Storage | AWS S3, Cloudinary | Integrated, RLS on storage, free tier | Free tier | High | Low |
| **Vercel** | Deployment | Railway, Render, AWS | Best Next.js hosting, auto-deploy, preview, free tier | Free tier, then $20/mo | High (auto) | Low |
| **Zod** | Validation | Yup, Joi | TypeScript-first, schema inference, small bundle | Free | N/A | Low |
| **Vitest** | Unit Testing | Jest | Fast, Vite-native, ESM, compatible API | Free | N/A | Low |
| **Playwright** | E2E Testing | Cypress | Cross-browser, fast, reliable, free | Free | N/A | Low |
| **next-pwa** | PWA Support | Workbox direct | Simple Next.js integration, Workbox under hood | Free | N/A | Low |
| **Git/GitHub** | Version Control | GitLab, Bitbucket | Industry standard, free, Vercel integration, Actions | Free | N/A | Low |
| **Lucide React** | Icons | Heroicons, FontAwesome | Tree-shakable, consistent, free, active | Free | N/A | Low |
