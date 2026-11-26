# DIKSHA Module Dependency Graph & Parallelism Strategy

**Last Updated:** 2026-11-26  
**Canonical Root:** `C:\Users\ASUS\OneDrive\Desktop\DIKSHA`  
**Target Branch:** `main`

---

## 1. Visual Dependency Graph

```mermaid
graph TD
    M00["Module 00\nMaster Foundation\n✅ MERGED"] --> M02["Module 02\nDatabase Foundation\n✅ MERGED"]
    M00 --> M03["Module 03\nAuthentication\n✅ MERGED"]
    M02 --> M04["Module 04\nMongoDB Foundation\n✅ MERGED"]
    M03 --> M04
    M04 --> M05["Module 05\nDesign System\n✅ MERGED"]
    M04 --> M06["Module 06\nBranch Management\n✅ MERGED"]
    M06 --> M07["Module 07\nSubscription\n✅ MERGED"]
    M07 --> M08["Module 08\nDashboard\n✅ MERGED"]
    M06 --> M09["Module 09\nStudent Management\n✅ ON MAIN"]
    M09 --> M10["Module 10\nParent Management\n✅ MERGED"]
    M09 --> M11["Module 11\nTutor Management\n✅ MERGED"]
    M02 --> M13["Module 13\nCourse/Subjects\n✅ MERGED"]
    M02 --> M14["Module 14\nAcademic Sessions\n✅ MERGED"]
    M11 --> M12["Module 12\nBatch Management\n✅ MERGED"]
    M13 --> M12
    M14 --> M12
    
    style M00 fill:#22c55e,stroke:#16a34a,color:#fff
    style M02 fill:#22c55e,stroke:#16a34a,color:#fff
    style M03 fill:#22c55e,stroke:#16a34a,color:#fff
    style M04 fill:#22c55e,stroke:#16a34a,color:#fff
    style M05 fill:#22c55e,stroke:#16a34a,color:#fff
    style M06 fill:#22c55e,stroke:#16a34a,color:#fff
    style M07 fill:#22c55e,stroke:#16a34a,color:#fff
    style M08 fill:#22c55e,stroke:#16a34a,color:#fff
    style M09 fill:#22c55e,stroke:#16a34a,color:#fff
    style M10 fill:#22c55e,stroke:#16a34a,color:#fff
    style M11 fill:#22c55e,stroke:#16a34a,color:#fff
    style M12 fill:#22c55e,stroke:#16a34a,color:#fff
    style M13 fill:#22c55e,stroke:#16a34a,color:#fff
    style M14 fill:#22c55e,stroke:#16a34a,color:#fff
```

---

## 2. Evidence Section: Why Each Dependency Exists

Every dependency edge in the graph represents concrete data schema, authorization, or lifecycle coupling:

- **Module 00 ➔ Module 02 & Module 03**: Module 00 defines repository configurations, base coding standards, error handling models, and environment architectures consumed by data layers and security.
- **Module 02, Module 03 ➔ Module 04**: Database multi-tenant base schemas and authentication user identifiers establish the fundamental collections and connection lifecycles managed by the MongoDB Foundation.
- **Module 04 ➔ Module 05 & Module 06**: The Design System and Branch Management rely on base tenant context resolution and database connectivity.
- **Module 06 ➔ Module 07 ➔ Module 08**: SaaS Subscriptions bind directly to tenant branches; the Admin Dashboard aggregates subscription tiers, metrics, and multi-branch data.
- **Module 06 ➔ Module 09 (Student Management)**: Student records require branch scoping (`branchId`), multi-tenant isolation, and foundational RBAC.
- **Module 09 ➔ Module 10 (Parent/Guardian Management)**: Parent entities establish direct 1-to-N or N-to-N relational associations with student entities (`studentId` references, emergency contacts, guardian portal linking). Parent models cannot validate or query unfinalized student schema interfaces.
- **Module 09 ➔ Module 11 (Tutor/Teacher Management)**: Tutor management links instructors to student mentoring, attendance logging, and assignment evaluation structures established in Module 09.
- **Module 02 ➔ Module 13 (Course & Subject Management)**: Module 13 depends exclusively on core multi-tenant schema foundations (Module 02) and basic authentication (Module 03). It defines curricular catalogs independently of active student or teacher allocations.
- **Module 02 ➔ Module 14 (Academic Session Management)**: Module 14 manages academic calendars, terms, and cycles, requiring only tenant database models (Module 02) and authentication (Module 03).
- **Modules 11, 13, 14 ➔ Module 12 (Batch/Class Management)**: A Batch is the operational intersection of assigned teachers (Module 11), academic terms/sessions (Module 14), and courses/subjects (Module 13). Its schema enforces foreign keys across all three modules.

---

## 3. Safe Parallelism Analysis

Because DIKSHA leverages isolated git worktrees, development can proceed concurrently across multiple features without file locks. However, parallelism safety divides into two distinct categories:

1. **Fully Independent Worktrees (Safe for Concurrent Development & Immediate Merging)**:
   - **Module 13 (`feature/module-13-course-subjects`)** and **Module 14 (`feature/module-14-academic-sessions`)** only require merged base foundations (02/03). They do not share domain models with each other or with Module 09. They can be verified and merged into `main` without waiting for Module 09 completion.
2. **Downstream Dependent Worktrees (Safe for Concurrent Coding, BLOCKED for Merging)**:
   - **Module 10** and **Module 11** can write code against stable interface drafts, but schema drift in Module 09 (currently in progress on sprints 09–10) risks breaking integration. Merging them before Module 09 is prohibited.
   - **Module 12** aggregates Modules 11, 13, and 14. Developing Module 12 is feasible, but it cannot be verified or merged until all upstream dependencies reside on `main`.

---

## 4. Proposed Integration Order

To minimize regression risk and eliminate merge conflicts, integration into `main` must strictly adhere to the following phased sequence:

| Phase | Module ID & Target | Prerequisites | Status / Action |
|:---|:---|:---|:---|
| **Phase 1** | **Module 13** (Course & Subjects) | Modules 02, 03 | **MERGED** (`aa18905`) |
| **Phase 2** | **Module 14** (Academic Sessions) | Modules 02, 03 | **MERGED** (`f579893`) |
| **Phase 3** | **Module 09** (Student Management) | Module 06 | **ON MAIN** (`f6b103e`: Sprints 01–08 + security suite PASS; `VERIFICATION.md` not separately authored) |
| **Phase 4** | **Module 10** (Parent Management) | Module 09 | **MERGED** (`e4d965d`) |
| **Phase 5** | **Module 11** (Tutor Management) | Module 09 | **MERGED** (`f99e9a0`) |
| **Phase 6** | **Module 12** (Batch Management) | Modules 09, 11, 13, 14 | **MERGED** (`e84cfc0`; Tutor contract wired to Module 11) |

---

## 5. Hard Dependency Rules

1. **Rule 1 (Module 09 Gate)**: Modules 10 and 11 are strictly **BLOCKED** from merging until Module 09 reaches `MERGED` status on `main` with all sprint 01–10 tests passing.
2. **Rule 2 (Module 12 Multi-Gate)**: Module 12 is strictly **BLOCKED** from merging until Module 11, Module 13, and Module 14 are all confirmed as `MERGED` on `main`.
3. **Rule 3 (No Premature Upstream Mocks)**: No module dependent on an in-flight module may be merged using temporary mocks or stubs in lieu of the canonical merged upstream schemas.
4. **Rule 4 (Linear Verification)**: Each merged module updates `main`, requiring subsequent modules to pull the latest `main` into their worktree before executing Gate 4 and Gate 6 verification.

---

## 6. Parallel Development vs. Dependency Merge Policy

> **CRITICAL ARCHITECTURAL POLICY:**  
> **Development can proceed in parallel, but MERGING must follow strict dependency order.**

- Engineers and subagents are empowered to build features concurrently across their assigned worktrees (`diksha-module-10`, `diksha-module-11`, `diksha-module-12`, `diksha-module-13`, `diksha-module-14`).
- Parallel development reduces latency and isolates work-in-progress code.
- However, **merging code into `main` alters the platform contract**. If a dependent module merges before its parent, contract drift, schema collisions, and unresolvable runtime exceptions occur.
- Therefore, no PR, branch integration, or cherry-pick may bypass the dependency hierarchy outlined in this document.
