// Module 18 / Unit Tests — centralized calculation engine, timezone normalization, exclusions, threshold bands, insights, validators & exports.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { src } = require('../helpers/server');

const {
  SESSION_STATUS,
  toDateKeyInTimezone,
  getIsoWeekKey,
  resolveAttendancePolicy,
  isAttendedStatus,
  isConductedSessionEligible,
  calculateDelta,
  classifyAttendanceBand,
  resolveAnalyticsDateWindow,
  summarizeRecords,
  aggregateStudentAttendance,
} = src('attendance/calculations');
const {
  parse,
  baseAnalyticsFilterSchema,
  lowAttendanceQuerySchema,
} = src('validators/attendanceAnalytics.validator');
const { generateAttendanceInsights } = src('services/attendanceInsights.service');

describe('Module 18 — Centralized calculation engine & policy rules', () => {
  test('toDateKeyInTimezone respects institute/branch IANA timezone boundaries', () => {
    // 2026-10-12T20:00:00Z is 2026-10-13 01:30 AM in Asia/Kolkata (UTC+05:30)
    const instant = new Date('2026-10-12T20:00:00.000Z');
    assert.equal(toDateKeyInTimezone(instant, 'UTC'), '2026-10-12');
    assert.equal(toDateKeyInTimezone(instant, 'Asia/Kolkata'), '2026-10-13');
    assert.equal(getIsoWeekKey('2026-10-12'), '2026-W42');
  });

  test('resolveAttendancePolicy cascades branch timezone, institute settings, and query overrides', () => {
    const policy = resolveAttendancePolicy({
      instituteSettings: {
        timezone: 'Asia/Kolkata',
        attendanceLowThreshold: 80,
        attendanceNearThresholdMargin: 4,
        attendanceLateCountsAsPresent: false,
        attendanceLeaveCountsAsPresent: false,
      },
      branchSettings: { timezone: 'Asia/Dubai' },
      overrides: { lowAttendanceThreshold: 70, now: new Date('2026-10-12T21:00:00.000Z') },
    });

    assert.equal(policy.timezone, 'Asia/Dubai');
    assert.equal(policy.todayDateKey, '2026-10-13');
    assert.equal(policy.lowThreshold, 70);
    assert.equal(policy.nearThresholdMargin, 4);
    assert.equal(policy.lateCountsAsPresent, false);
    assert.equal(policy.leaveCountsAsPresent, false);
  });

  test('isAttendedStatus and summarizeRecords honor late/leave configuration cleanly', () => {
    assert.equal(isAttendedStatus('present', false, false), true);
    assert.equal(isAttendedStatus('late', false, false), false);
    assert.equal(isAttendedStatus('late', true, false), true);
    assert.equal(isAttendedStatus('leave', true, false), false);
    assert.equal(isAttendedStatus('leave', true, true), true);

    const summary = summarizeRecords(
      [{ status: 'present' }, { status: 'late' }, { status: 'leave' }, { status: 'absent' }, { status: 'unmarked' }],
      { lateCountsAsPresent: false, leaveCountsAsPresent: true }
    );
    assert.equal(summary.markedCount, 4);
    assert.equal(summary.attendedCount, 2);
    assert.equal(summary.attendancePercentage, 50);
  });

  test('excludes archived, cancelled, holiday, and future sessions from student aggregation & date window', () => {
    const stuId = '64b64b64b64b64b64b64b610';
    const base = { records: [{ studentId: stuId, status: 'present' }], lateCountsAsPresent: true };
    const sessions = [
      { _id: '1', batchId: 'b1', dateKey: '2026-10-10', attendanceDate: new Date('2026-10-10T00:00:00Z'), sessionStatus: SESSION_STATUS.FINALIZED, ...base },
      { _id: '2', batchId: 'b1', dateKey: '2026-10-11', attendanceDate: new Date('2026-10-11T00:00:00Z'), sessionStatus: SESSION_STATUS.CANCELLED, ...base },
      { _id: '3', batchId: 'b1', dateKey: '2026-10-12', attendanceDate: new Date('2026-10-12T00:00:00Z'), isHoliday: true, sessionStatus: SESSION_STATUS.FINALIZED, ...base },
      { _id: '4', batchId: 'b1', dateKey: '2026-10-25', attendanceDate: new Date('2026-10-25T00:00:00Z'), sessionStatus: SESSION_STATUS.MARKED, records: [{ studentId: stuId, status: 'absent' }] },
      { _id: '5', batchId: 'b1', dateKey: '2026-10-09', archivedAt: new Date(), sessionStatus: SESSION_STATUS.FINALIZED, ...base },
    ];

    assert.equal(isConductedSessionEligible(sessions[1], { todayDateKey: '2026-10-15' }), false);
    assert.equal(isConductedSessionEligible(sessions[2], { todayDateKey: '2026-10-15' }), false);
    assert.equal(isConductedSessionEligible(sessions[3], { todayDateKey: '2026-10-15' }), false);
    assert.equal(isConductedSessionEligible(sessions[3], { todayDateKey: '2026-10-15', includeFuture: true }), true);

    const agg = aggregateStudentAttendance(sessions, stuId, { todayDateKey: '2026-10-15' });
    assert.equal(agg.summary.totalSessions, 1);
    assert.equal(agg.summary.attendancePercentage, 100);
    assert.equal(agg.weeklyTrend.length, 1);
    assert.equal(agg.monthlyTrend.length, 1);

    const win = resolveAnalyticsDateWindow({ startDate: '2026-10-01', endDate: '2026-10-30' }, { todayDateKey: '2026-10-15' });
    assert.equal(win.endKey, '2026-10-15');
    assert.equal(win.clampedToToday, true);
  });

  test('calculateDelta and classifyAttendanceBand categorize threshold bands accurately', () => {
    assert.deepEqual(calculateDelta(82.5, 78.5), { delta: 4, direction: 'up' });
    assert.deepEqual(calculateDelta(70, 75), { delta: -5, direction: 'down' });
    assert.deepEqual(calculateDelta(null, 80), { delta: null, direction: 'insufficient_data' });

    assert.equal(classifyAttendanceBand(72, { lowThreshold: 75, nearThresholdMargin: 5 }).band, 'below_threshold');
    assert.equal(classifyAttendanceBand(77, { lowThreshold: 75, nearThresholdMargin: 5 }).band, 'near_threshold');
    assert.equal(classifyAttendanceBand(85, { lowThreshold: 75, nearThresholdMargin: 5 }).band, 'healthy');
    assert.equal(classifyAttendanceBand(null, { lowThreshold: 75, absentCount: 0 }).band, 'unmarked');
    assert.equal(classifyAttendanceBand(88, { lowThreshold: 75, absentCount: 3, repeatedAbsencesMin: 3 }).isRepeatedAbsence, true);
  });
});

describe('Module 18 — Rule-based insights, strict validators & report export builders', () => {
  test('generateAttendanceInsights produces deterministic period-backed alerts & protects student PII when restricted', () => {
    const insights = generateAttendanceInsights({
      overviewSummary: { conductedSessions: 6, draftSessions: 1, unmarkedCount: 2, markedCount: 20, attendedCount: 14, averageAttendancePercentage: 70 },
      policy: { lowThreshold: 75, repeatedAbsencesMin: 2 },
      monthlyTrend: [
        { monthKey: '2026-09', attendancePercentage: 82 },
        { monthKey: '2026-10', attendancePercentage: 70 },
      ],
      batchComparisons: [{ batchId: 'b1', batch: { name: 'Alpha', batchCode: 'A1' }, markedCount: 20, conductedSessions: 6, absentCount: 6, averageAttendancePercentage: 70 }],
      studentBreakdown: [{ studentId: 's1', student: { fullName: 'Hidden Student', admissionNumber: 'A-1' }, absentCount: 3, markedCount: 5, attendancePercentage: 40 }],
      periodLabel: '2026-10',
      allowStudentDetails: false,
    });

    assert.ok(insights.some((i) => i.code === 'OVERALL_BELOW_THRESHOLD'));
    assert.ok(insights.some((i) => i.code === 'MONTHLY_TREND_DECREASED'));
    assert.ok(insights.some((i) => i.code === 'INCOMPLETE_MARKING'));
    assert.ok(insights.some((i) => i.code === 'BATCH_BELOW_THRESHOLD'));
    assert.equal(insights.some((i) => i.code === 'STUDENT_REPEATED_ABSENCES'), false);
  });

  test('validators enforce date ordering, bounded span, and report export helpers emit valid CSV & PDF', async () => {
    assert.throws(() => parse(baseAnalyticsFilterSchema, { startDate: '2026-10-20', endDate: '2026-10-10' }));
    assert.throws(() => parse(baseAnalyticsFilterSchema, { startDate: '2024-01-01', endDate: '2026-12-31' }));
    assert.throws(() => parse(lowAttendanceQuerySchema, { band: 'invalid_band' }));

    const fileUrl = pathToFileURL(path.resolve(__dirname, '../../client/src/utils/attendanceExport.js')).href;
    const mod = await import(fileUrl);
    const cols = [{ key: 'name', label: 'Batch' }, { key: 'attendancePercentage', label: 'Rate %' }];
    const rows = [{ name: 'Alpha (A1)', attendancePercentage: 84.5 }];
    const csv = mod.buildAnalyticsReportCsvString({ columns: cols, rows });
    const pdf = mod.buildAnalyticsReportPdfBytes({ title: 'Batch Report', columns: cols, rows });
    assert.ok(csv.includes('"Batch","Rate %"'));
    assert.ok(csv.includes('"Alpha (A1)","84.5"'));
    assert.ok(pdf.startsWith('%PDF-1.4\n'));
    assert.ok(pdf.endsWith('%%EOF'));
  });
});
