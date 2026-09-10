# Definition of Done (DoD)

## Feature DoD Checklist
Before a feature can be marked as complete, the following criteria must be met:
- [ ] UI implemented and matches design principles
- [ ] Business logic implemented server-side
- [ ] Database schema/changes applied
- [ ] Input validation (client + server using Zod)
- [ ] Authentication enforced
- [ ] Authorization enforced (RBAC + Row Level Security)
- [ ] Error handling implemented
- [ ] Loading states implemented (Skeletons/Suspense)
- [ ] Empty states implemented
- [ ] Responsive design verified (mobile → desktop)
- [ ] Accessibility verified (keyboard, screen reader, contrast)
- [ ] Unit tests written (Vitest)
- [ ] Integration tests written (if applicable)
- [ ] Security review passed
- [ ] Multi-tenant isolation verified (Platform/Institute/Branch)
- [ ] Documentation updated
- [ ] No lint errors
- [ ] TypeScript strict mode passes
- [ ] Code review approved

## Sprint DoD
- All planned features meet the Feature DoD.
- Sprint goals achieved.
- Zero critical or high-priority bugs carried over.
- Sprint demonstration completed.
- Sprint verification passed and documented.

## Module DoD
- All constituent sprints meet Sprint DoD.
- Module integration tests passing.
- Module documentation complete and reviewed.
- Pre-deployment security review completed.
- Module verification sign-off obtained.

## When something is NOT done
Common traps to avoid:
- "It works on my machine"
- UI is done but API is mocked.
- Code is merged but not documented.
- Tests are passing but edge cases are unhandled.
- Security rules are deferred to later.
