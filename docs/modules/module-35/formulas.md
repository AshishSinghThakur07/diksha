# Module 35 — Batch Analytics Mathematical Formulas & Source Mapping

## 1. Source Datasets (Reused Without Duplication)

| Domain | Source Model / Service | Reuse Rule |
|---|---|---|
| Batch Roster & Scope | `Batch` (`server/src/models/Batch.js`), `Student` (`Student.js`), `Tutor` (`Tutor.js`) | Active roster uses `Batch.students[].studentId`; status breakdown distinguishes `Student.status === 'active'` vs inactive/archived. |
| Official Results | `Result` (`server/src/models/Result.js`) | Official academic averages use `status IN ['finalized', 'published', 'corrected']` and `isProvisional === false`. Provisional (`isProvisional === true` or `status IN ['draft', 'pending_review']`) are counted separately. |
| Assessments | `Assessment` (`Assessment.js`), `AssessmentAttempt` (`AssessmentAttempt.js`), `AssessmentEvaluation` (`AssessmentEvaluation.js`) | Participation, submission counts, and pending manual reviews come directly from `Assessment`, `AssessmentAttempt`, and `AssessmentEvaluation.pendingManualCount`. |
| Quizzes | `Quiz` (`Quiz.js`), `QuizAttempt` (`QuizAttempt.js`) | Official quizzes (`mode === 'official_quiz'`, `includeInResults === true`) contribute to batch assessment metrics; practice quizzes are excluded from official batch KPIs. |
| Attendance | `AttendanceSession` (`AttendanceSession.js`) + `server/src/attendance/calculations.js` | Excludes `sessionStatus === 'cancelled'`. Attendance statuses reuse `isMarkedStatus` (`present`, `absent`, `late`, `leave`) and `isAttendedStatus` (`present`, `late`). |
| Academic Structure | `AcademicSession`, `Course`, `Subject` | Used strictly for dimension lookup and filtering. |

---

## 2. Core Metrics & Exact Formulas

All percentage calculations round cleanly to 2 decimal places (`Math.round(val * 100) / 100`) and return `null` when denominator is `0` (`sufficientData: false`).

### Category A — Batch Overview Metrics
1. **Total Enrolled Students**: `count(Batch.students)` (`>= 0`).
2. **Active Students**: count of enrolled `Student` docs with `status === 'active'`.
3. **Completion / Participation Rate (%)**:
   $$\text{ParticipationRate} = \frac{\text{Distinct enrolled students with } \ge 1 \text{ submitted assessment/quiz or official result}}{\text{Total enrolled students}} \times 100$$
   - Denominator = `0` → `null`.
4. **Assessments & Official Quizzes Conducted**: count of scoped `Assessment` (`status` in `published/active/closed/archived`) + `Quiz` (`mode = 'official_quiz'`, `status` in `published/closed`).
5. **Batch Average Score (%)**: arithmetic mean of `Result.percentage` across scoped official non-provisional results (`0` results → `null`).
6. **Pending Assessments / Evaluations**: count of scoped `AssessmentAttempt` in `submitted`/`evaluation_pending` or `AssessmentEvaluation` with `pendingManualCount > 0`.

### Category B — Academic Performance Metrics
- **Published Batch Average (%)**: `AVG(percentage)` over official results (`finalized | published | corrected`, `isProvisional: false`).
- **Highest Score (%)**: `MAX(percentage)` over official results (`null` if empty).
- **Lowest Score (%)**: `MIN(percentage)` over official results (`null` if empty).
- **Median Score (%)**: exact sorted middle value (average of two middle values when even count; `null` if empty).
- **Pass Percentage (%)**: $\frac{\text{count}(passed === true)}{\text{count}(\text{official results})} \times 100$ (`null` if empty).
- **Score Distribution Buckets**:
  - `0-39` (`< 40%`)
  - `40-59` (`>= 40%` and `< 60%`)
  - `60-74` (`>= 60%` and `< 75%`)
  - `75-89` (`>= 75%` and `< 90%`)
  - `90-100` (`>= 90%`)
- **Performance Trend Over Time**: chronological series grouped by evaluation/publish date key (`YYYY-MM-DD`) and source event, ordered ascending (`avgPercentage`, `resultCount`, `passRate`).
- **Improvement Delta (percentage points)**:
  $$\Delta = \text{Last event average} - \text{First event average}$$
  Requires `>= 2` distinct chronological assessment/quiz events (`insufficient_history` otherwise).

### Category C — Attendance Metrics (Module 17/18 Reuse)
- Excludes `cancelled` sessions; respects `dateFrom`/`dateTo` (using `dateKey` lexicographical filter `YYYY-MM-DD`).
- Aggregate counts across all enrolled students' attendance records in scoped sessions:
  - `markedCount = presentCount + absentCount + lateCount + leaveCount`
  - `attendedCount = presentCount + lateCount`
  - **Batch Attendance Percentage (%)**: `calculatePercentage(attendedCount, markedCount)` (`null` when `markedCount === 0`).
- **Low-Attendance Count**: number of enrolled students whose individual marked attendance percentage `< threshold` (default `75`, validated `1..100`) and `markedCount >= 1`.
- **Attendance Trend Series**: grouped by `dateKey` sorted ascending (`attendancePercentage`, `presentCount`, `absentCount`, `lateCount`, `leaveCount`, `markedCount`, `sessionCount`).

### Category D — Assessment & Subject Comparisons
- **Assessment-Wise Breakdown**:
  - For each scoped `Assessment`: `assignedCount` (= batch roster or target roster), `submittedCount`, `participationRate`, `evaluatedCount`, `pendingManualCount`, `averagePercentage`, `highestPercentage`, `lowestPercentage`, `passCount`, `failCount`, `provisionalCount`, `isProvisionalOnly`.
- **Subject-Wise Comparison**:
  - Aggregated from `Result.subjectBreakdowns` (when populated) or top-level `Result.subjectId` across official results: `averagePercentage`, `highestPercentage`, `lowestPercentage`, `passRate`, `resultCount`.

### Category E & F — Student Comparison & Non-Punitive Follow-Up Insights
- **Student Comparison Row** (never exposed to Student/Parent; Teacher sees assigned batches only):
  - `studentId`, `studentName`, `admissionNumber`, `status`, `officialResultCount`, `averagePercentage`, `highestPercentage`, `passRate`, `attendancePercentage`, `markedSessions`, `flags[]`.
- **Non-Punitive Advisory Indicators** (rule-based operational support signals — never automated disciplinary or teacher-quality judgments):
  - `low_attendance`: student has `markedSessions >= 1` and `attendancePercentage < threshold` (`75%` default).
  - `needs_academic_support`: student has `officialResultCount >= 2` and `averagePercentage < supportThreshold` (`40%`).
  - `pending_manual_review`: batch has evaluations with `pendingManualCount > 0`.
  - `insufficient_data`: batch has `0` official results or `0` attendance sessions.

### Platform Aggregate Summary (`SUPER_ADMIN` Only)
- Exposes **only** anonymized global totals (`totalInstitutesWithBatches`, `totalActiveBatches`, `totalEnrolledStudentSlots`, `totalPublishedResults`, `globalPassRatePercentage`) with **zero** institute names, student names, emails, batch titles, or individual marks.
