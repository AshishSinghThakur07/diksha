# Documentation Standards

## Documentation Strategy

### Documentation Structure
All documentation is stored in the `/docs` directory with the following structure:
- `/docs/product/` - Product standards, guidelines, and strategies.
- `/docs/decisions/` - Architecture Decision Records (ADRs).
- `/docs/modules/` - Module-specific documentation.
- `/docs/api/` - API endpoint documentation.
- `/docs/database/` - Database schema documentation.

### When to Document
Document any of the following:
- Architecture decisions and technology choices.
- New API endpoints or modifications.
- Database schema changes.
- Security considerations and compliance implementations.
- Complex business logic or non-obvious algorithms.

### Documentation Formats
- Use **Markdown** (.md) for all documentation.
- Use **Mermaid diagrams** for visualizing architectures, flows, and state machines.
- Use **Code comments** (JSDoc) for function-level and component-level details.

### ADR (Architecture Decision Record) System
- **Location:** `docs/decisions/`
- **Naming:** `ADR-NNN-title.md` (e.g., `ADR-001-application-architecture.md`)
- **Required for:** Technology choices, architectural changes, security decisions, and breaking changes.
- Use the standard `ADR-TEMPLATE.md`.

### Module Documentation
Each major module should have its own folder in `docs/modules/module-XX/` containing:
- `README.md` (Overview)
- Prerequisites and dependencies.
- Implementation details.
- Verification steps.
- Module-specific decisions.

### Other Documentation
- **API Documentation:** Keep `docs/api/` updated with endpoint descriptions, input schemas, and response types.
- **Database Documentation:** Keep `docs/database/` updated with schema diagrams and dictionary.
- **README Maintenance:** The root `README.md` must be kept current with setup instructions and project overview.
- **Document Inventory:** Maintain a master list or index of available documentation.

### Review Process
Documentation updates are required as part of the PR process and Definition of Done (DoD). Reviewers must verify that relevant docs were added or updated.
