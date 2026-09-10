# Git Standards

## Branch Strategy
- `main` - Production ready code.
- `develop` - Integration branch for ongoing development.
- `feature/*` - For developing new features.
- `fix/*` - For bug fixes during development/testing.
- `hotfix/*` - For urgent production fixes.

## Branch Naming
- Features: `feature/module-XX-short-description`
- Fixes: `fix/module-XX-issue-description`
- Hotfixes: `hotfix/critical-issue-description`

## Commit Convention
Use conventional commits:
- `feat:` New feature
- `fix:` Bug fix
- `refactor:` Code refactoring (neither fixes a bug nor adds a feature)
- `docs:` Documentation changes
- `test:` Adding or updating tests
- `chore:` Maintenance tasks, dependency updates
- `security:` Security-related changes
- `perf:` Performance improvements
- `style:` Code formatting (spaces, semicolons, etc.)
- `ci:` CI/CD pipeline changes

**Format:** `type(scope): description` (Scope is optional but recommended as the module/component name)

## Pull Request Requirements
- Meaningful description of changes.
- Linked issues.
- Screenshots or screen recordings for UI changes.
- Test evidence (unit/e2e passed).
- At least one reviewer assigned.

## PR Review Checklist
- Does the code follow the coding standards?
- Are all tests passing?
- Is there any dead code or console logs left behind?
- Is the error handling adequate?
- Are new UI components accessible and responsive?

## Merge Strategy
- PRs to `develop`: **Squash merge**.
- PRs to `main`: **Merge commit**.

## Release Strategy
Releases are done via PR from `develop` to `main`.
- **Tag Format:** `v1.0.0` (Semantic Versioning).

## Rules
- `main` and `develop` are protected branches.
- Never force push to `main` or `develop`.
- Keep commits focused and atomic.
