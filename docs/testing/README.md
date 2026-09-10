# Testing Strategy

This document outlines the testing philosophy and strategy for ensuring the reliability of the DIKSHA platform.

## Testing Philosophy

- **Test behavior, not implementation**: Focus on what the code does from a user's or consumer's perspective, rather than how it's written internally. This makes tests resilient to refactoring.

## Testing Pyramid

The testing strategy follows a standard pyramid model:
1.  **Unit Tests (Many)**: Fast, isolated tests for individual functions and components.
2.  **Integration Tests (Moderate)**: Tests that verify how different parts of the system work together (e.g., API + Database).
3.  **End-to-End (E2E) Tests (Few)**: Comprehensive tests simulating real user flows in a browser environment.

## Tools

- **Vitest**: Test runner for Unit and Integration tests (faster alternative to Jest).
- **React Testing Library**: For testing React components by simulating user interactions.
- **Playwright**: For robust, cross-browser End-to-End testing.

## Test File Naming and Location

- **Naming**: `*.test.ts` (for logic), `*.test.tsx` (for components).
- **Location**: A separate `tests/` directory at the root, mirroring the structure of the `src/` and `server/` directories.

## Unit Tests

- Focus on: Pure utility functions, Zod schemas, custom React hooks, and complex pure business logic.

## Integration Tests

- Focus on: API Route Handlers, Service layer functions, and database repository operations.
- These tests often require a test database environment to verify actual SQL execution and RLS policy enforcement.

## E2E Tests

- Focus on: Critical user flows that span the entire stack.
- Examples: User authentication (login/signup), Tenant onboarding, creating a batch, assigning a student.

## Security Tests

- Specific integration tests dedicated to verifying security boundaries:
    - Testing RLS policies to ensure cross-tenant access is blocked.
    - Attempting auth bypass or accessing protected routes without a session.

## What to Test vs. What Not to Test

- **Do Test**: Complex logic, edge cases, critical security boundaries, user-facing UI workflows.
- **Don't Test**: Simple boilerplate code, third-party library internals, purely visual layout details (unless critical).

## Mocking Strategy

- **Unit Tests**: Mock external dependencies heavily (e.g., Supabase client, network requests).
- **Integration Tests**: Minimize mocking; use a real (test) database if possible, but mock external third-party APIs (like email services).

## CI Integration

- Automated testing integrated into the CI/CD pipeline (GitHub Actions/Vercel).
- Tests run automatically on every Pull Request.
- PRs are blocked from merging if tests fail.

## Coverage Targets

- Aim for **80%+ code coverage** on critical paths (services, API, authentication). Coverage is a metric, not the absolute goal; meaningful tests are more important than 100% coverage.

## Test Data Management

- Use factories or dedicated seed scripts to generate consistent test data (fixtures) before test runs. Ensure test data is isolated and cleaned up after execution.
