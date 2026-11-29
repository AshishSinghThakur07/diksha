// server/src/services/analytics/batchAcademicAnalytics.service.js
// Batch Academic Performance Summary, Score Distribution Buckets & Performance Trend (Module 35 Sprint 4).

const Result = require('../../models/Result');
const {
  OFFICIAL_RESULT_STATUSES,
  PROVISIONAL_RESULT_STATUSES,
  round2,
  buildResultScopeMatch,
} = require('./batchAnalyticsAccess.service');

const DISTRIBUTION_BUCKETS = Object.freeze([
  { bucket: '0-39', label: 'Below 40%', min: -Infinity, max: 40 },
  { bucket: '40-59', label: '40% - 59%', min: 40, max: 60 },
  { bucket: '60-74', label: '60% - 74%', min: 60, max: 75 },
  { bucket: '75-89', label: '75% - 89%', min: 75, max: 90 },
  { bucket: '90-100', label: '90% - 100%', min: 90, max: Infinity },
]);

const computeMedian = (sortedValues) => {
  if (!sortedValues.length) return null;
  const mid = Math.floor(sortedValues.length / 2);
  if (sortedValues.length % 2 === 1) {
    return round2(sortedValues[mid]);
  }
  return round2((sortedValues[mid - 1] + sortedValues[mid]) / 2);
};

const classifyBucket = (pct) => {
  for (const def of DISTRIBUTION_BUCKETS) {
    if (pct >= def.min && pct < def.max) return def.bucket;
  }
  return '0-39';
};

const getBatchAcademicMetrics = async ({ instituteId, batchId, enrolledStudentIds = [], filters = {} }) => {
  const baseMatch = buildResultScopeMatch({ batchId, enrolledStudentIds, filters });

  const [officialResults, provisionalResultsCount] = await Promise.all([
    Result.find({
      ...baseMatch,
      status: { $in: OFFICIAL_RESULT_STATUSES },
      isProvisional: false,
    })
      .byTenant(instituteId)
      .select('_id assessmentId quizId title sourceType percentage obtainedMarks maximumMarks passed publishedAt finalizedAt createdAt')
      .sort({ publishedAt: 1, finalizedAt: 1, createdAt: 1 })
      .lean(),
    Result.countDocuments({
      ...baseMatch,
      $or: [
        { isProvisional: true },
        { status: { $in: PROVISIONAL_RESULT_STATUSES } },
      ],
    }).byTenant(instituteId),
  ]);

  const bucketCounts = Object.fromEntries(DISTRIBUTION_BUCKETS.map((b) => [b.bucket, 0]));
  const sortedPercentages = [];
  let sumPct = 0;
  let passCount = 0;

  const eventMap = new Map();

  for (const doc of officialResults) {
    const pct = Number(doc.percentage) || 0;
    sortedPercentages.push(pct);
    sumPct += pct;
    if (doc.passed) passCount += 1;

    const bucketKey = classifyBucket(pct);
    bucketCounts[bucketKey] += 1;

    const eventKey = doc.assessmentId
      ? `assessment:${String(doc.assessmentId)}`
      : doc.quizId
        ? `quiz:${String(doc.quizId)}`
        : `result:${String(doc._id)}`;
    const occurredAt = doc.publishedAt || doc.finalizedAt || doc.createdAt;
    const dateKey = occurredAt ? new Date(occurredAt).toISOString().slice(0, 10) : null;

    const existing = eventMap.get(eventKey) || {
      eventKey,
      label: doc.title || 'Evaluation',
      sourceType: doc.sourceType || 'assessment',
      dateKey,
      firstOccurredAt: occurredAt,
      sumPct: 0,
      count: 0,
      passCount: 0,
      highest: pct,
      lowest: pct,
    };

    existing.sumPct += pct;
    existing.count += 1;
    if (doc.passed) existing.passCount += 1;
    if (pct > existing.highest) existing.highest = pct;
    if (pct < existing.lowest) existing.lowest = pct;
    if (occurredAt && (!existing.firstOccurredAt || new Date(occurredAt) < new Date(existing.firstOccurredAt))) {
      existing.firstOccurredAt = occurredAt;
      existing.dateKey = dateKey;
    }
    eventMap.set(eventKey, existing);
  }

  sortedPercentages.sort((a, b) => a - b);
  const officialCount = officialResults.length;
  const failCount = officialCount - passCount;

  const scoreDistribution = DISTRIBUTION_BUCKETS.map((def) => {
    const count = bucketCounts[def.bucket];
    return {
      bucket: def.bucket,
      label: def.label,
      count,
      percentage: officialCount > 0 ? round2((count / officialCount) * 100) : 0,
    };
  });

  const performanceTrend = [...eventMap.values()]
    .sort((a, b) => new Date(a.firstOccurredAt || 0) - new Date(b.firstOccurredAt || 0))
    .map((entry) => ({
      eventKey: entry.eventKey,
      label: entry.label,
      sourceType: entry.sourceType,
      dateKey: entry.dateKey,
      resultCount: entry.count,
      averagePercentage: round2(entry.sumPct / entry.count),
      highestPercentage: round2(entry.highest),
      lowestPercentage: round2(entry.lowest),
      passRatePercentage: round2((entry.passCount / entry.count) * 100),
    }));

  const hasTrendHistory = performanceTrend.length >= 2;
  const improvementDelta = hasTrendHistory
    ? round2(performanceTrend[performanceTrend.length - 1].averagePercentage - performanceTrend[0].averagePercentage)
    : null;

  return {
    academicSummary: {
      officialResultsCount: officialCount,
      provisionalResultsCount,
      averagePercentage: officialCount > 0 ? round2(sumPct / officialCount) : null,
      highestPercentage: officialCount > 0 ? round2(sortedPercentages[sortedPercentages.length - 1]) : null,
      lowestPercentage: officialCount > 0 ? round2(sortedPercentages[0]) : null,
      medianPercentage: computeMedian(sortedPercentages),
      passCount,
      failCount,
      passRatePercentage: officialCount > 0 ? round2((passCount / officialCount) * 100) : null,
      improvementDelta,
      sufficientTrendHistory: hasTrendHistory,
      sufficientData: officialCount > 0,
    },
    scoreDistribution,
    performanceTrend,
  };
};

module.exports = {
  DISTRIBUTION_BUCKETS,
  getBatchAcademicMetrics,
};
