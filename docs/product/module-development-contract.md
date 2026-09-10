# Module Development Contract

## Module Lifecycle
```mermaid
flowchart LR
    A[Module] --> B[10 Sprints]
    B --> C[Sprint Verification]
    C --> D[Module Integration]
    D --> E[Module Verification]
    E --> F[Next Module]
```

## Sprint Structure
Each sprint consists of the following phases:
1. **Sprint Scope Definition**
2. **Sprint Implementation**
3. **Sprint Testing**
4. **Sprint Verification**
5. **Sprint Documentation**
6. **Sprint Sign-off**

## Sprint Rules
- Each sprint must implement, test, verify, fix, and document its scope.
- **Never silently carry known critical bugs.** Fix them in the sprint.
- Each sprint must pass verification before the next sprint can begin.

## Module Rules
- A module must have all prerequisite documents approved before development begins.
- Modules must have clear boundaries and well-defined interfaces.
- A module must not implement functionality belonging to another module.
- Module verification must pass before work on the next module begins.

## Integration Rules
- New modules must not break existing modules. Run regression tests.
- Integration testing is required when modules interact.
- Database migration compatibility must be ensured across modules.

## Change Control
If implementation requires an architectural change:
1. Identify the conflict.
2. Explain the reason.
3. Explain alternatives.
4. Recommend a solution.
5. Document the decision (ADR).
6. Implement ONLY after approval.

## Requirements
- **Module Documentation:** Must cover API, data models, and business logic.
- **Handoff:** Handoff requirements between modules must be clearly defined and signed off by the receiving module lead.
