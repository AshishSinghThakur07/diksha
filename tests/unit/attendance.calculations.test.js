// Module 17 / Unit Tests — attendance calculations, date helpers, percentage rules, and Zod validators.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { src } = require('../helpers/server');

const {
  ATTENDANCE_RECORD_STATUS,
  SESSION_STATUS,
  parseDateInfo,
  monthBounds,
  calculatePercentage,
  summarizeRecords,
  deriveCalendarDayStatus,
  aggregateStudentAttendance,
} = src('attendance/calculations');
const {
  parse,
  createSessionSchema,
  updateSessionSchema,
  bulkMarkRecordsSchema,
  updateSingleRecordSchema,
  listSessionsQuerySchema,
  analyticsQuerySchema,
  reportsQuerySchema,
} = src('validators/attendance.validator');

describe('attendance calculations & percentage rules', () => {
  test('parseDateInfo normalizes YYYY-MM-DD at midnight UTC and derives uppercase weekday', () => {
    const info = parseDateInfo('2026-10-12');
    assert.ok(info);
    assert.equal(info.dateKey, '2026-10-12');
    assert.equal(info.attendanceDate.toISOString(), '2026-10-12T00:00:00.000Z');
    assert.equal(info.dayOfWeek, 'MONDAY');

    assert.equal(parseDateInfo('2026-02-30'), null);
    assert.equal(parseDateInfo('invalid-date'), null);
  });

  test('monthBounds computes exact UTC month boundaries and rejects invalid months', () => {
    const bounds = monthBounds('2026-02');
    assert.ok(bounds);
    assert.equal(bounds.startKey, '2026-02-01');
    assert.equal(bounds.endKey, '2026-02-28');
    assert.equal(monthBounds('2026-13'), null);
  });

  test('unmarked records are excluded from percentage denominator and never counted as absent', () => {
    const records = [
      { status: ATTENDANCE_RECORD_STATUS.PRESENT },
      { status: ATTENDANCE_RECORD_STATUS.LATE },
      { status: ATTENDANCE_RECORD_STATUS.ABSENT },
      { status: ATTENDANCE_RECORD_STATUS.LEAVE },
      { status: ATTENDANCE_RECORD_STATUS.UNMARKED },
      { status: ATTENDANCE_RECORD_STATUS.UNMARKED },
    ];

    const latePresent = summarizeRecords(records, { lateCountsAsPresent: true });
    assert.equal(latePresent.presentCount, 1);
    assert.equal(latePresent.lateCount, 1);
    assert.equal(latePresent.absentCount, 1);
    assert.equal(latePresent.leaveCount, 1);
    assert.equal(latePresent.unmarkedCount, 2);
    assert.equal(latePresent.markedCount, 4);
    assert.equal(latePresent.attendedCount, 2);
    assert.equal(latePresent.attendancePercentage, 50);

    const lateExcluded = summarizeRecords(records, { lateCountsAsPresent: false });
    assert.equal(lateExcluded.markedCount, 4);
    assert.equal(lateExcluded.attendedCount, 1);
    assert.equal(lateExcluded.attendancePercentage, 25);

    assert.equal(calculatePercentage(0, 0), null);
  });

  test('deriveCalendarDayStatus handles single, mixed, and unmarked states accurately', () => {
    assert.equal(deriveCalendarDayStatus(['unmarked']), 'unmarked');
    assert.equal(deriveCalendarDayStatus(['present', 'unmarked']), 'present');
    assert.equal(deriveCalendarDayStatus(['absent', 'absent']), 'absent');
    assert.equal(deriveCalendarDayStatus(['present', 'absent']), 'mixed');
    assert.equal(deriveCalendarDayStatus(['present', 'late']), 'late');
  });

  test('aggregateStudentAttendance builds summary, monthlyCalendar, batchBreakdown, and history', () => {
    const stuId = '64b64b64b64b64b64b64b601';
    const otherId = '64b64b64b64b64b64b64b602';
    const sessions = [
      {
        _id: 's1',
        batchId: 'b1',
        batch: { id: 'b1', name: 'Alpha', batchCode: 'ALP' },
        dateKey: '2026-10-12',
        attendanceDate: new Date('2026-10-12T00:00:00.000Z'),
        sessionStatus: SESSION_STATUS.FINALIZED,
        lateCountsAsPresent: true,
        records: [
          { studentId: stuId, status: 'present', remarks: 'On time' },
          { studentId: otherId, status: 'absent', remarks: '' },
        ],
      },
      {
        _id: 's2',
        batchId: 'b1',
        batch: { id: 'b1', name: 'Alpha', batchCode: 'ALP' },
        dateKey: '2026-10-13',
        attendanceDate: new Date('2026-10-13T00:00:00.000Z'),
        sessionStatus: SESSION_STATUS.MARKED,
        lateCountsAsPresent: true,
        records: [{ studentId: stuId, status: 'unmarked', remarks: '' }],
      },
    ];

    const agg = aggregateStudentAttendance(sessions, stuId);
    assert.equal(agg.summary.totalSessions, 2);
    assert.equal(agg.summary.markedCount, 1);
    assert.equal(agg.summary.unmarkedCount, 1);
    assert.equal(agg.summary.presentCount, 1);
    assert.equal(agg.summary.attendancePercentage, 100);
    assert.equal(agg.monthlyCalendar.length, 2);
    assert.equal(agg.batchBreakdown.length, 1);
    assert.equal(agg.history.length, 2);
  });
});

describe('attendance strict Zod validators', () => {
  test('reject unknown/privileged mass-assignment keys and invalid calendar dates', () => {
    assert.throws(() =>
      parse(createSessionSchema, {
        batchId: '64b64b64b64b64b64b64b601',
        attendanceDate: '2026-10-12',
        instituteId: '64b64b64b64b64b64b64b699',
      })
    );

    assert.throws(() =>
      parse(createSessionSchema, {
        batchId: '64b64b64b64b64b64b64b601',
        attendanceDate: '2026-02-31',
      })
    );

    assert.throws(() =>
      parse(updateSessionSchema, {
        branchId: '64b64b64b64b64b64b64b699',
        notes: 'Hijacked',
      })
    );

    assert.throws(() =>
      parse(bulkMarkRecordsSchema, {
        records: [{ studentId: '64b64b64b64b64b64b64b601', status: 'present', markedBy: '64b64b64b64b64b64b64b699' }],
      })
    );

    assert.throws(() =>
      parse(updateSingleRecordSchema, {})
    );
  });

  test('query validators strip unknown tenant keys and accept full filter parameters', () => {
    const listQ = parse(listSessionsQuerySchema, {
      instituteId: 'evil',
      batchId: '64b64b64b64b64b64b64b601',
      studentId: '64b64b64b64b64b64b64b602',
      teacherId: '64b64b64b64b64b64b64b603',
      subjectId: '64b64b64b64b64b64b64b604',
      academicSessionId: '64b64b64b64b64b64b64b605',
      status: 'absent',
      date: '2026-10-12',
    });
    assert.equal(listQ.instituteId, undefined);
    assert.equal(listQ.status, 'absent');

    const analyticsQ = parse(analyticsQuerySchema, {
      teacherId: '64b64b64b64b64b64b64b603',
      subjectId: '64b64b64b64b64b64b64b604',
      studentId: '64b64b64b64b64b64b64b602',
      status: 'late',
    });
    assert.equal(analyticsQ.status, 'late');

    const reportsQ = parse(reportsQuerySchema, {
      academicSessionId: '64b64b64b64b64b64b64b605',
      subjectId: '64b64b64b64b64b64b64b604',
      date: '2026-10-12',
      status: 'leave',
    });
    assert.equal(reportsQ.date, '2026-10-12');
    assert.equal(reportsQ.status, 'leave');
  });

  test('PDF & CSV export helpers emit valid PDF 1.4 header/trailer and CSV content', async () => {
    const fileUrl = pathToFileURL(path.resolve(__dirname, '../../client/src/utils/attendanceExport.js')).href;
    const mod = await import(fileUrl);
    const rows = [
      {
        dateKey: '2026-10-12',
        student: { fullName: 'Aarav', admissionNumber: 'ADM-1' },
        batch: { name: 'Alpha', batchCode: 'ALP' },
        status: 'present',
        remarks: 'Good',
      },
    ];
    const pdf = mod.buildAttendancePdfBytes({
      title: 'Test PDF',
      summary: { attendancePercentage: 100, markedCount: 1, presentCount: 1, absentCount: 0, lateCount: 0, leaveCount: 0 },
      rows,
    });
    assert.ok(pdf.startsWith('%PDF-1.4\n'));
    assert.ok(pdf.includes('xref'));
    assert.ok(pdf.endsWith('%%EOF'));

    const csv = mod.buildAttendanceCsvString(rows);
    assert.ok(csv.includes('Academic Session'));
    assert.ok(csv.includes('"2026-10-12"'));
  });
});
