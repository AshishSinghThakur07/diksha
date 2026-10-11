# Module 09 — Enrollment (admission) workflow

How a student record comes into existence, what can stop it, and what is guaranteed when it does or does not. Code: `student.service.js`
(`createStudent`, `changeStudentStatus`), `student/admission.js`, `student/capacity.js`, `models/Student.js`.

A student **record** is created. A login **account** is not: no `User`, no password, no membership, no `userId` (ARCHITECTURE.md §6).

## 1. The admission, step by step

```
POST /api/students   { branchId, firstName, …personal data… }
  1  authenticate                          401   (protect)
  2  role holds student.create             403   (route gate, then again in the service) — before anything is read
  3  validate the body (strict)            400   unknown / server-controlled keys are refused BY NAME; a phone or an e-mail is required
  4  resolve the branch in the caller's tenant AND branch scope        404   (a sibling, another tenant's and a missing branch look identical)
  5  student.create on THAT branch         403   BRANCH_SUSPENDED (institute administrators only) · BRANCH_ARCHIVED (nobody)
  6  the plan: entitlement + room          403   PLAN_LIMIT_REACHED (limit 0 → "not included in your plan") · SUBSCRIPTION_REQUIRED / _PAUSED / …
  7  issue the admission number (atomic)  
  8  ONE insert: student + opening enrollment                         409   DUPLICATE_STUDENT (a unique index answers — even for simultaneous requests)
  9  verify the plan AFTER the write       403   PLAN_LIMIT_REACHED — the record is removed again (see §4)
 10  record STUDENT_CREATED                (never fails the request)
 11  201 + the student
```

The order is deliberate. Everything that can refuse the request *without* a side effect (3–6) happens before the number is issued (7), so **a refused
request consumes no admission number and writes nothing**. The client sends only who the student is and which branch; the institute (from the
session), the number, the status (`active`), the enrollment, every audit field and the plan are the server's.

| Field | Source |
| --- | --- |
| `instituteId` | the authenticated session (`AccessContext`) |
| `branchId` | the body — a *claim*, accepted only after step 4 |
| `admissionNumber` | `student/admission.js` — the body may not carry one (400) |
| `status` | always `active` (the body may not carry one) |
| `enrollments[0]` | `{ branchId, startedAt: server clock, startedBy: the admitting user }` |
| `admissionDate` | the body, or today (server clock); a real calendar day, at most one day ahead (time zones) |
| `createdBy` / `updatedBy` | the admitting user |
| the plan and its usage | Module 07, on the server — a `limit` / `plan` / `usage` in the body, query, headers or cookies is ignored or refused |

## 2. The admission number

`STU-<year of the admission date>-<sequence>` — `STU-2026-0001`, `STU-2026-0042`, `STU-2026-12345`.

* **Unique per institute** (decision S1): a unique index on `(instituteId, admissionNumber)` is the database-level guarantee. Another institute may
  have the same number; another *branch* of the same institute may not.
* **Server-only**: the strict schemas refuse an `admissionNumber` in a body, so a client can neither choose nor guess one.
* **Atomic**: the sequence is one `findOneAndUpdate({ $inc }, { upsert })` on a `Counter` document per `(institute, year)`. Thirty simultaneous
  admissions receive exactly 1…30. Two simultaneous *first* admissions of a year collide on the counter's unique index and the loser retries.
* **Collision**: if the unique index ever rejects a number (one imported from elsewhere), the admission takes the next number — at most five times.
* **Per year**: a 2025 admission date draws from the 2025 sequence, whatever today is.
* **Policy**: prefix `STU` and four-digit padding are a platform default in one module; a per-institute prefix is a future setting. A number, once
  issued, is immutable (`immutable: true` on the field), so changing the policy never renumbers anyone.
* **Gaps**: numbers are **unique, not gap-free**. An admission that fails after its number was issued (a duplicate; a plan limit verified after the
  write) leaves a gap. Nothing in DIKSHA may rely on consecutive numbers.

## 3. Duplicate prevention

A derived key identifies "the same student" in one institute: the normalized name (lowercase, accent-stripped, whitespace collapsed) plus the **date
of birth**; without one, plus the **phone**; without one, plus the **e-mail**. It is stored as a SHA-256 digest (no personal value in the index) under a
**unique partial index** on `(instituteId, dedupeKey)`.

* Two identical submissions — a double click, a retry, ten simultaneous requests — make **one** student; the rest are `409 DUPLICATE_STUDENT`.
* The check is the *database's*, not a read-then-write in the application, so a race cannot slip a duplicate in.
* A genuine namesake with the same date of birth is told apart by a **middle name**; the message says so. Siblings share a phone but not a name, twins
  share a birthday but not a name, so neither collides.
* The message never reveals the existing student (no number, no id).
* **Archiving releases the key** (the person may be admitted again, with a new number). A withdrawn but *not archived* student still holds it.
* Edits are held to the same rule: changing a name or date of birth into another student's identity is a `409`.

## 4. The plan limit

`students.max` is **enforced on the server on every path that takes a seat**: admission and reinstating a completed / withdrawn student. Usage is the
number of real student *records* in an enrolled status (`active`, `inactive`, `suspended`) that are not archived (`subscription/usage.js`, meter
`students`) — counted when asked, never stored, never taken from the client. Completed, withdrawn and archived students do not occupy a seat.

1. **Before the write** (`assertStudentCapacity`): permission says *who* may admit; the entitlement says *how many*. No subscription, a paused or
   expired one, an exhausted limit — each is refused with its own code. A limit of 0 reads "Student management is not included in your current plan."
2. **After the write** (`enforceStudentLimitAfterWrite`): a check followed by a write is not atomic, so concurrent requests could all pass step 1. Every
   writer therefore counts again once its own record is stored and **removes its own record** if the total is over the limit. The writer that stores
   *last* sees every survivor, so the surviving set can never exceed the limit — even under a race. The price: simultaneous writers *at the boundary*
   may all back out; a retry then succeeds. (The same pattern as `branches.max`.) If the count cannot be verified (`USAGE_UNKNOWN`), the record is also
   removed — deny by default.
3. **No other route gets around it.** `PATCH` cannot carry a status (400); a status change to an enrolled state from an ended one goes through the same
   two steps; the only code that creates a student is `createStudent`. The rollback is the **only** place a student document is ever removed, and only
   the one this very request wrote a moment earlier.

Tested with simultaneous requests: twelve admissions against a limit of five never store more than five and every answer is a clean `201` or `403`;
the stored count always equals the number of `201` answers.

## 5. Atomicity — what is and is not one write

| Operation | Writes | Guarantee |
| --- | --- | --- |
| admission | one `students` insert (the student **with** its opening enrollment) | atomic: a document is stored whole or not at all — no orphan enrollment can exist |
| status change (enrolled → completed / withdrawn) | one `findOneAndUpdate`: the status **and** the closing of the open enrollment | atomic; the status is pinned in the filter, so a concurrent change matches nothing (`409 STALE_STUDENT`) |
| reinstatement | one `findOneAndUpdate`: the status **and** a pushed new enrollment | atomic; then verified against the plan (rolled back by a second single update if over the limit) |
| admission number | one atomic `$inc` | unique; a gap if the admission later fails |
| audit event | one `student_events` insert **after** the change | written after the fact and **never fails the request** (a failure is logged by event type and error name, never the record); the facts that matter most (who admitted, who ended an enrollment and why) are inside the student document and so atomic with it |

No multi-document transaction is used or imitated: the project's databases are standalone `mongod` instances, and the design makes the student +
enrollment pair a single document so that none is needed. If an operation fails, nothing but a number gap can remain.

| Failure | What remains |
| --- | --- |
| validation, scope, permission, plan | nothing — refused before any write, no number consumed |
| duplicate | no student, no event; the number it took is a gap |
| plan limit verified after the write | no student (removed), no event; the number is a gap |
| the audit write fails | the student exists and is correct; the failure is in the log |

## 6. Student status changes (the lifecycle)

`active ⇄ inactive ⇄ suspended` keep the student enrolled. `→ completed` / `→ withdrawn` **end** the open enrollment (with who, when, why).
`completed` / `withdrawn → active` **reinstates**: a new enrollment opens and a seat is taken again (§4). The table of legal transitions is in
DATA_MODEL.md §3 and `student/lifecycle.js`. Archiving (a completed or withdrawn student only) hides the record, never deletes it.

## 7. Existing student *accounts*

Before this module the `students` usage meter counted login accounts (`User` with role `student`). Those accounts carry no admission data and no branch,
so they are **not** converted into records: the migration only counts them and reports the number. After the meter replacement an institute that had
such accounts shows fewer students used — the accounts were never students. Institutes admit their students through the new workflow; a later module
connects a verified login to a record (never by e-mail alone).

## 8. Known limitations

* Numbers can have gaps (§2). A plan-limit boundary race can refuse several simultaneous admissions (§4); a retry succeeds.
* An admission cannot choose its own number, and a number cannot be corrected — a deliberate property.
* Branch transfer is not implemented: a student's branch is immutable (a later, enrollment-aware operation).
* The audit trail is written after the change, not atomically with it (§5).
* No bulk import. No restore of an archived student.
