// server/src/services/results/resultPolicy.service.js
// Configurable Rounding, Pass/Fail Thresholds, Grade Scale Mapping & Tie-Aware Rank Calculation (Module 33).

const Result = require('../../models/Result');
const { DEFAULT_GRADE_SCALE, ROUNDING_MODES, RESULT_STATUSES } = Result;

const roundByMode = (value, mode = ROUNDING_MODES.HALF_UP, decimals = 2) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const d = Math.max(0, Math.min(4, Number.isInteger(decimals) ? decimals : 2));
  const factor = 10 ** d;
  const scaled = num * factor;

  if (mode === ROUNDING_MODES.FLOOR) {
    return Math.floor(scaled + 1e-9) / factor;
  }
  if (mode === ROUNDING_MODES.CEIL) {
    return Math.ceil(scaled - 1e-9) / factor;
  }
  // half_up
  const sign = scaled < 0 ? -1 : 1;
  return (sign * Math.floor(Math.abs(scaled) + 0.5 + 1e-9)) / factor;
};

const normalizeGradeScale = (gradeScale) => {
  const source = Array.isArray(gradeScale) && gradeScale.length > 0 ? gradeScale : DEFAULT_GRADE_SCALE;
  return [...source]
    .map((band) => ({
      label: String(band.label || '').trim() || 'NA',
      minPercentage: Math.max(0, Math.min(100, Number(band.minPercentage ?? 0))),
      gradePoint: Math.max(0, Math.min(10, Number(band.gradePoint ?? 0))),
    }))
    .sort((a, b) => b.minPercentage - a.minPercentage);
};

const resolveGradeBand = (percentage, gradeScale) => {
  const scale = normalizeGradeScale(gradeScale);
  const pct = Number(percentage || 0);
  for (const band of scale) {
    if (pct >= band.minPercentage) {
      return { grade: band.label, gradePoint: band.gradePoint };
    }
  }
  const lowest = scale[scale.length - 1];
  return { grade: lowest?.label || 'F', gradePoint: lowest?.gradePoint ?? 0 };
};

const computeResultOutcomeMetrics = ({ obtainedMarks, maximumMarks, policySnapshot = {} }) => {
  const max = Math.max(0, Number(maximumMarks || 0));
  const ob = Number(obtainedMarks || 0);
  const roundingMode = policySnapshot.roundingMode || ROUNDING_MODES.HALF_UP;
  const roundDecimals = policySnapshot.roundDecimals ?? 2;
  const passPercentage = Number(policySnapshot.passPercentage ?? 40);
  const passingMarks =
    policySnapshot.passingMarks !== null && policySnapshot.passingMarks !== undefined
      ? Number(policySnapshot.passingMarks)
      : null;

  const rawPct = max > 0 ? (ob / max) * 100 : 0;
  const clampedRawPct = Math.max(-100, Math.min(100, rawPct));
  const percentage = Math.max(-100, Math.min(100, roundByMode(clampedRawPct, roundingMode, roundDecimals)));

  const passed =
    passingMarks !== null && passingMarks > 0 ? ob >= passingMarks : percentage >= passPercentage;

  const { grade, gradePoint } = resolveGradeBand(percentage, policySnapshot.gradeScale);

  return {
    obtainedMarks: roundByMode(ob, roundingMode, roundDecimals),
    maximumMarks: roundByMode(max, roundingMode, roundDecimals),
    percentage,
    passed,
    grade,
    gradePoint,
  };
};

const applyPolicyToSubjectBreakdowns = ({ subjectBreakdowns = [], policySnapshot = {} }) =>
  subjectBreakdowns.map((item) => {
    const computed = computeResultOutcomeMetrics({
      obtainedMarks: item.obtainedMarks,
      maximumMarks: item.maximumMarks,
      policySnapshot: {
        ...policySnapshot,
        passingMarks: null, // per-subject pass uses passPercentage unless component explicitly overrides
      },
    });
    return {
      ...item,
      obtainedMarks: computed.obtainedMarks,
      maximumMarks: computed.maximumMarks,
      percentage: computed.percentage,
      passed: computed.passed,
      grade: computed.grade,
      gradePoint: computed.gradePoint,
    };
  });

/**
 * Recomputes competition ranks (1, 1, 3) across non-archived results in the given cohort scope
 * when rankEnabled is enabled; clears rank to null when rankEnabled is false.
 */
const recalculateCohortRanks = async ({ instituteId, cohortFilter = {} }) => {
  const docs = await Result.find({
    ...cohortFilter,
    status: { $ne: RESULT_STATUSES.ARCHIVED },
  })
    .byTenant(instituteId)
    .select('_id obtainedMarks percentage policySnapshot.rankEnabled')
    .sort({ obtainedMarks: -1, percentage: -1, _id: 1 });

  const cohortSize = docs.length;
  if (cohortSize === 0) return { cohortSize: 0, rankedCount: 0 };

  let currentRank = 0;
  let lastScore = null;
  let rankedCount = 0;

  for (let idx = 0; idx < docs.length; idx += 1) {
    const doc = docs[idx];
    const rankEnabled = Boolean(doc.policySnapshot?.rankEnabled);
    if (!rankEnabled) {
      if (doc.rank !== null || doc.cohortSize !== cohortSize) {
        doc.rank = null;
        doc.cohortSize = cohortSize;
        await doc.save();
      }
      continue;
    }

    const scoreKey = `${doc.obtainedMarks}:${doc.percentage}`;
    if (lastScore === null || scoreKey !== lastScore) {
      currentRank = idx + 1;
      lastScore = scoreKey;
    }
    if (doc.rank !== currentRank || doc.cohortSize !== cohortSize) {
      doc.rank = currentRank;
      doc.cohortSize = cohortSize;
      await doc.save();
    }
    rankedCount += 1;
  }

  return { cohortSize, rankedCount };
};

module.exports = {
  roundByMode,
  normalizeGradeScale,
  resolveGradeBand,
  computeResultOutcomeMetrics,
  applyPolicyToSubjectBreakdowns,
  recalculateCohortRanks,
};
