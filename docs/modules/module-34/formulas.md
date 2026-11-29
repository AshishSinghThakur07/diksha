# Module 34 — Student Performance Analytics: Data Sources & Metric Formulas

Every metric uses guarded denominators (`denominator > 0 ? ... : null` or `0`) and distinguishes official results from provisional, practice, and incomplete/unsubmitted work.

---

## 1. Metric Formulas & Denominators

1. **Official Completed Results (`officialCount`):**
   - Count of non-provisional `Result` documents matching the viewer's permitted visibility (`['published', 'corrected']` for Student/Parent; `['finalized', 'published', 'corrected']` for Staff unless provisional explicitly toggled).
2. **Average Score (`averagePercentage`):**
   - Weighted mean percentage across `officialCount` records (when `officialCount > 0`):
     `round((sum(result.percentage) / officialCount), 2)` — equal weight per official evaluation record, OR `null` when `officialCount === 0`.
   - **Aggregate Marks Ratio (`aggregateMarksPercentage`):**
     `sum(obtainedMarks) / sum(maximumMarks) * 100` when `sum(maximumMarks) > 0`, else `null`.
3. **Highest & Lowest Official Score (`highestPercentage`, `lowestPercentage`):**
   - `max(result.percentage)` and `min(result.percentage)` over official records, or `null` when `officialCount === 0`.
4. **Pass Rate (`passRate`):**
   - `round((passedOfficialCount / officialCount) * 100, 2)` when `officialCount > 0`, else `null`.
5. **Subject Average (`subjectAnalytics`):**
   - Unwinds `Result.subjectBreakdowns` for official records (filtered by optional `subjectId` and date window), grouping by `(subjectId || subjectName)`:
     - `attemptsCount`: number of scored component entries (`isPendingEvaluation: false`)
     - `averagePercentage`: `round(avg(component.percentage), 2)`
     - `marksPercentage`: `sum(max) > 0 ? round(sum(obtained) / sum(max) * 100, 2) : null`
     - `passRate`: `round(passedCount / attemptsCount * 100, 2)`
6. **Chronological Score Trend (`scoreTrends`) & Improvement Delta (`improvementDelta`):**
   - Ordered ascending by `(publishedAt || finalizedAt || createdAt)` over selected date window.
   - `improvementDelta`: Requires **at least 2 official results** (`n >= 2`). Splits series chronologically into earlier half `H1` (`0..floor(n/2)-1`) and recent half `H2` (`floor(n/2)..n-1`), computing `round(mean(H2) - mean(H1), 2)`.
   - Also tracks `latestDelta`: `last - secondLast` when `n >= 2`.
   - Trend classification (`sufficientData = n >= 2`): `'improving'` (`delta >= 2`), `'declining'` (`delta <= -2`), `'steady'` (`-2 < delta < 2`), `'insufficient_data'` (`n < 2`).
7. **Question-Type & Difficulty Accuracy (`questionTypeAnalytics`, `difficultyAnalytics`):**
   - Derived via MongoDB `$aggregate` over Module 31 `QuestionEvaluation` joined to Module 26 `Question` (filtered strictly to attempts belonging to finalized/published `Result` scopes for students/parents, or evaluated attempts for staff):
     - Evaluated items: `status` in `['correct', 'incorrect', 'partial', 'unanswered', 'evaluated', 're_evaluated', 'invalid_response']` (excludes `pending_manual_review` / `error`).
     - `accuracyRate`: `round((correctCount / totalQuestions) * 100, 2)` when `totalQuestions > 0`, else `null`.
     - `marksYieldRate`: `sum(maximumMarks) > 0 ? round((sum(awardedMarks) / sum(maximumMarks)) * 100, 2) : null`.
8. **Topic Analytics & Strength/Weakness Indicators (`topicAnalytics`):**
   - Grouped by `(subjectId, topic)` across `QuestionEvaluation + Question` and `QuizAttempt.questionBreakdown` (official non-self-practice quizzes).
   - **Minimum Observation Rule:** Strength (`marksYieldRate >= 75%`) and Focus/Weakness (`marksYieldRate < 50%`) tags are ONLY emitted when `questionCount >= 3`; topics with `< 3` questions are tagged `'insufficient_data'` so small samples never trigger misleading claims.
9. **Attempt Completion & Pending Metrics:**
   - Assigned published/active/closed `Assessment`s for student's active `Batch`es compared against submitted/auto-submitted `AssessmentAttempt`s (`pendingAssessmentsCount`, `completionRate = assignedCount > 0 ? round(completedCount / assignedCount * 100, 2) : null`).
   - `inProgressAttemptsCount` and `provisionalResultsCount` reported separately without polluting official averages.
10. **Practice Performance (`practiceSummary`):**
    - Aggregated over `QuizAttempt` where `isSelfPractice === true` and `status` in `['submitted', 'auto_submitted']` — strictly isolated in its own panel.
11. **Attendance Correlation (`attendanceCorrelation`):**
    - Computed only when `AttendanceRecord` observations >= 3 AND caller holds attendance visibility; returns `attendanceRate`, `presentDays`, `totalSessions`, and `observationNote` cleanly without inventing causal conclusions.
