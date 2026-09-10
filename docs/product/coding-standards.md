# Coding Standards

## Naming Conventions
- **Files:** `kebab-case` for components (e.g., `user-profile.tsx`), `camelCase` for utilities (e.g., `formatDate.ts`).
- **Components:** `PascalCase` (e.g., `UserProfile`).
- **Functions:** `camelCase` (e.g., `getUserById`).
- **Constants:** `UPPER_SNAKE_CASE` (e.g., `MAX_FILE_SIZE`).
- **Types/Interfaces:** `PascalCase` (e.g., `UserProfile`). Prefixing interfaces with 'I' is NOT required.
- **Enums:** `PascalCase` name, `UPPER_SNAKE_CASE` values.
- **Database:** `snake_case` everywhere (tables, columns).
- **CSS classes:** Tailwind utility-first, custom classes in `kebab-case`.
- **Boolean variables:** Prefix with `is`, `has`, `can`, or `should` (e.g., `isActive`, `hasPermission`).

## Component Conventions
- Use functional components only.
- Props interface defined directly above the component.
- Destructure props in the function signature.
- **Server Components by default.** Use `'use client'` only when interactivity or hooks are needed.
- Max component length: ~200 lines. Split if larger.
- One component per file (small helper components are allowed in the same file).
- Use `forwardRef` for components that need a ref.

## Function Conventions
- Follow the Single Responsibility Principle.
- Max ~50 lines per function. Refactor if larger.
- Use early returns for guard clauses.
- Prefer `async/await` over `.then()` chains.
- Always handle errors in async functions.
- Use `try/catch` at boundary layers.

## Type Conventions
- Prefer `type` over `interface` (unless extending).
- No `any` — use `unknown` and narrow down with type guards.
- Export types from dedicated type files if used across multiple modules.
- Use Zod for runtime validation, infer types from schemas.
- Use generic types for reusable patterns.

## Import Conventions
- **Order:**
  1. React/Next.js imports
  2. External libraries
  3. Alias imports (`@/`, `@server/`, `@shared/`)
  4. Relative imports
- Use path aliases.
- Avoid circular imports.
- Use barrel exports (`index.ts`) for public APIs to encapsulate internal module structure.

## Error Handling
- Never swallow errors silently.
- Use typed error responses (e.g., `ApiError`).
- Log errors server-side with context.
- Show user-friendly messages client-side.
- Use error boundaries for component errors.

## Comments
- Self-documenting code preferred over inline comments.
- Use JSDoc for public functions and complex logic.
- TODO format: `// TODO(module-XX): description`
- **No commented-out code in commits.**

## Anti-patterns to Avoid
- Giant components
- Duplicated logic (violating DRY)
- Deeply nested conditionals
- Unnecessary abstractions
- Unused dependencies
- Dead code
- Unexplained magic values
