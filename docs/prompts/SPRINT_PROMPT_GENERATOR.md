# SPRINT_PROMPT_GENERATOR

**Version:** 1.0
**Created Date:** 2026-09-10
**Last Updated:** 2026-09-10
**Applicable Modules:** All Sprints
**Dependencies:** MODULE_PROMPT_GENERATOR.md

## 1. Instructions
Generate sprint prompts to execute a single, focused iteration of a module. Provide this file to the AI to structure the sprint execution correctly.

## 2. Template

```markdown
# Sprint [MOD_NUM].[SPRINT_NUM] — [SPRINT_OBJECTIVE]

### 1. Required Inputs
- [What AI needs before starting]

### 2. Prerequisite Documents
- [Read these docs first]

### 3. Context
- [Previous sprint outputs]

### 4. Files to Create
- `path/to/file`: Purpose

### 5. Files to Modify
- `path/to/file`: Changes required

### 6. Database Changes
- [Migrations, Seed Data]

### 7. Backend Changes
- [Services, Repos, Middleware]

### 8. Frontend Changes
- [Pages, Hooks, Styles, Components]

### 9. API Changes
- [Endpoints modified/created]

### 10. Security Requirements
- [Auth/AuthZ scopes]

### 11. Validation Requirements
- [Zod schemas]

### 12. Testing Requirements
- [Unit/Integration targets]

### 13. Verification Checklist
- [Specific checks to verify DoD]

### 14. Expected Output
- [What the codebase should look like]

### 15. Stop Conditions
- Stop when: [Conditions]
- Do NOT: [Out of bounds actions]

### 16. Sprint Boundary Rules
- Do NOT modify other modules.
```

## 3. Rules for AI Execution
- Produce EXACTLY the files requested.
- If dependencies are missing, stop and prompt the user.
- Ensure all tests pass before declaring the sprint complete.

## 4. Common Pitfalls to Avoid
- Breaking tenant isolation.
- Adding client-side secrets.
- Committing incomplete code.
- Ignoring loading/error UI states.
