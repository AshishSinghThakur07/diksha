// server/src/attendance/calculations.js
// Pure, deterministic date normalization and attendance calculation engine for Module 17.
// Reused across attendance services, parent portal summaries, analytics, and unit tests.

const ATTENDANCE_RECORD_STATUS = Object.freeze({
  PRESENT:  'present',
  ABSENT:   'absent',
  LATE:     'late',
  LEAVE:    'leave',
  UNMARKED: 'unmarked',
});

const RECORD_STATUS_VALUES = Object.freeze(Object.values(ATTENDANCE_RECORD_STATUS));
const MARKED_STATUSES = Object.freeze([
  ATTENDANCE_RECORD_STATUS.PRESENT,
  ATTENDANCE_RECORD_STATUS.ABSENT,
  ATTENDANCE_RECORD_STATUS.LATE,
  ATTENDANCE_RECORD_STATUS.LEAVE,
]);

const SESSION_STATUS = Object.freeze({
  DRAFT:     'draft',
  MARKED:    'marked',
  FINALIZED: 'finalized',
});

const SESSION_STATUS_VALUES = Object.freeze(Object.values(SESSION_STATUS));

const UTC_DAY_NAMES = Object.freeze([
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
]);

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_REGEX = /^\d{4}-\d{2}$/;
const DEFAULT_LOW_ATTENDANCE_THRESHOLD = 75;

const pad2 = (n) => String(n).padStart(2, '0');

const toDateKey = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
};

/**
 * Parse a YYYY-MM-DD string (strictly validating real calendar dates) or Date/ISO instant
 * into a UTC midnight Date, YYYY-MM-DD dateKey, and dayOfWeek name.
 */
const parseDateInfo = (input) => {
  if (input === null || input === undefined || input === '') return null;

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (DATE_KEY_REGEX.test(trimmed)) {
      const [y, m, d] = trimmed.split('-').map((n) => parseInt(n, 10));
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
        return null;
      }
      return {
        attendanceDate: dt,
        dateKey: trimmed,
        dayOfWeek: UTC_DAY_NAMES[dt.getUTCDay()],
      };
    }
  }

  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  const attendanceDate = new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
  );
  return {
    attendanceDate,
    dateKey: toDateKey(attendanceDate),
    dayOfWeek: UTC_DAY_NAMES[attendanceDate.getUTCDay()],
  };
};

const monthBounds = (monthKey) => {
  if (typeof monthKey !== 'string' || !MONTH_KEY_REGEX.test(monthKey.trim())) return null;
  const [y, m] = monthKey.trim().split('-').map((n) => parseInt(n, 10));
  if (m < 1 || m > 12) return null;
  const startDate = new Date(Date.UTC(y, m - 1, 1));
  const endDate = new Date(Date.UTC(y, m, 0));
  return {
    monthKey: monthKey.trim(),
    startDate,
    endDate,
    startKey: toDateKey(startDate),
    endKey: toDateKey(endDate),
    daysInMonth: endDate.getUTCDate(),
  };
};

const isMarkedStatus = (status) => MARKED_STATUSES.includes(status);

const isAttendedStatus = (status, lateCountsAsPresent = true) =>
  status === ATTENDANCE_RECORD_STATUS.PRESENT ||
  (Boolean(lateCountsAsPresent) && status === ATTENDANCE_RECORD_STATUS.LATE);

/**
 * Attendance percentage rounded to 2 decimal places.
 * Unmarked sessions are excluded from denominator; returns `null` when markedCount === 0.
 */
const calculatePercentage = (attendedCount, markedCount) => {
  if (!markedCount || markedCount <= 0) return null;
  return Math.round((attendedCount / markedCount) * 10000) / 100;
};

const summarizeRecords = (records = [], { lateCountsAsPresent = true } = {}) => {
  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let leaveCount = 0;
  let unmarkedCount = 0;

  for (const r of records) {
    switch (r?.status) {
      case ATTENDANCE_RECORD_STATUS.PRESENT:
        presentCount += 1;
        break;
      case ATTENDANCE_RECORD_STATUS.ABSENT:
        absentCount += 1;
        break;
      case ATTENDANCE_RECORD_STATUS.LATE:
        lateCount += 1;
        break;
      case ATTENDANCE_RECORD_STATUS.LEAVE:
        leaveCount += 1;
        break;
      default:
        unmarkedCount += 1;
        break;
    }
  }

  const totalRecords = records.length;
  const markedCount = presentCount + absentCount + lateCount + leaveCount;
  const attendedCount = presentCount + (lateCountsAsPresent ? lateCount : 0);

  return {
    totalRecords,
    markedCount,
    unmarkedCount,
    presentCount,
    absentCount,
    lateCount,
    leaveCount,
    attendedCount,
    lateCountsAsPresent: Boolean(lateCountsAsPresent),
    attendancePercentage: calculatePercentage(attendedCount, markedCount),
  };
};

const deriveCalendarDayStatus = (statuses = []) => {
  const marked = statuses.filter(isMarkedStatus);
  if (!marked.length) return ATTENDANCE_RECORD_STATUS.UNMARKED;
  const unique = [...new Set(marked)];
  if (unique.length === 1) return unique[0];
  if (unique.includes(ATTENDANCE_RECORD_STATUS.ABSENT)) {
    return marked.every((s) => s === ATTENDANCE_RECORD_STATUS.ABSENT)
      ? ATTENDANCE_RECORD_STATUS.ABSENT
      : 'mixed';
  }
  if (unique.includes(ATTENDANCE_RECORD_STATUS.LATE)) return ATTENDANCE_RECORD_STATUS.LATE;
  return 'mixed';
};

/**
 * Aggregate a single student's attendance across hydrated/plain AttendanceSession records.
 * Unmarked entries remain visible in `unmarkedCount` & `history`, never counted as `absent`.
 */
const aggregateStudentAttendance = (sessions = [], studentId, { lateCountsAsPresentOverride = null } = {}) => {
  const sid = String(studentId);
  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let leaveCount = 0;
  let unmarkedCount = 0;
  let attendedCount = 0;
  let lastMarkedDate = null;

  const calendarMap = new Map();
  const batchMap = new Map();
  const history = [];

  for (const session of sessions) {
    if (!session || session.archivedAt) continue;
    const rec = (session.records || []).find((r) => String(r.studentId) === sid);
    if (!rec) continue;

    const status = rec.status || ATTENDANCE_RECORD_STATUS.UNMARKED;
    const countLateAsPresent =
      lateCountsAsPresentOverride !== null
        ? Boolean(lateCountsAsPresentOverride)
        : session.lateCountsAsPresent !== false;

    const marked = isMarkedStatus(status);
    if (status === ATTENDANCE_RECORD_STATUS.PRESENT) presentCount += 1;
    else if (status === ATTENDANCE_RECORD_STATUS.ABSENT) absentCount += 1;
    else if (status === ATTENDANCE_RECORD_STATUS.LATE) lateCount += 1;
    else if (status === ATTENDANCE_RECORD_STATUS.LEAVE) leaveCount += 1;
    else unmarkedCount += 1;

    if (marked) {
      if (isAttendedStatus(status, countLateAsPresent)) attendedCount += 1;
      if (!lastMarkedDate || session.dateKey > lastMarkedDate) {
        lastMarkedDate = session.dateKey;
      }
    }

    const dayEntry = calendarMap.get(session.dateKey) || {
      dateKey: session.dateKey,
      statuses: [],
      sessionsCount: 0,
      markedCount: 0,
      attendedCount: 0,
    };
    dayEntry.statuses.push(status);
    dayEntry.sessionsCount += 1;
    if (marked) {
      dayEntry.markedCount += 1;
      if (isAttendedStatus(status, countLateAsPresent)) dayEntry.attendedCount += 1;
    }
    calendarMap.set(session.dateKey, dayEntry);

    const bId = String(session.batchId?._id || session.batchId);
    const bEntry = batchMap.get(bId) || {
      batchId: bId,
      batch: session.batch || null,
      presentCount: 0,
      absentCount: 0,
      lateCount: 0,
      leaveCount: 0,
      unmarkedCount: 0,
      markedCount: 0,
      attendedCount: 0,
    };
    if (status === ATTENDANCE_RECORD_STATUS.PRESENT) bEntry.presentCount += 1;
    else if (status === ATTENDANCE_RECORD_STATUS.ABSENT) bEntry.absentCount += 1;
    else if (status === ATTENDANCE_RECORD_STATUS.LATE) bEntry.lateCount += 1;
    else if (status === ATTENDANCE_RECORD_STATUS.LEAVE) bEntry.leaveCount += 1;
    else bEntry.unmarkedCount += 1;
    if (marked) {
      bEntry.markedCount += 1;
      if (isAttendedStatus(status, countLateAsPresent)) bEntry.attendedCount += 1;
    }
    batchMap.set(bId, bEntry);

    history.push({
      sessionId: String(session.id || session._id),
      dateKey: session.dateKey,
      attendanceDate: session.attendanceDate,
      batchId: bId,
      batch: session.batch || null,
      subject: session.subject || null,
      teacher: session.teacher || null,
      timetableEntry: session.timetableEntry || null,
      sessionStatus: session.sessionStatus,
      status,
      remarks: rec.remarks || '',
      markedAt: rec.markedAt || session.markedAt || null,
      updatedAt: rec.updatedAt || session.updatedAt || null,
    });
  }

  const markedCount = presentCount + absentCount + lateCount + leaveCount;
  const summary = {
    totalSessions: history.length,
    markedCount,
    unmarkedCount,
    presentCount,
    absentCount,
    lateCount,
    leaveCount,
    attendedCount,
    attendancePercentage: calculatePercentage(attendedCount, markedCount),
    lastMarkedDate,
  };

  const monthlyCalendar = [...calendarMap.values()]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .map((d) => ({
      dateKey: d.dateKey,
      status: deriveCalendarDayStatus(d.statuses),
      statuses: d.statuses,
      sessionsCount: d.sessionsCount,
      markedCount: d.markedCount,
      attendedCount: d.attendedCount,
    }));

  const batchBreakdown = [...batchMap.values()].map((b) => ({
    ...b,
    attendancePercentage: calculatePercentage(b.attendedCount, b.markedCount),
  }));

  history.sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  return {
    summary,
    monthlyCalendar,
    batchBreakdown,
    history,
  };
};

module.exports = {
  ATTENDANCE_RECORD_STATUS,
  RECORD_STATUS_VALUES,
  MARKED_STATUSES,
  SESSION_STATUS,
  SESSION_STATUS_VALUES,
  UTC_DAY_NAMES,
  DATE_KEY_REGEX,
  MONTH_KEY_REGEX,
  DEFAULT_LOW_ATTENDANCE_THRESHOLD,
  toDateKey,
  parseDateInfo,
  monthBounds,
  isMarkedStatus,
  isAttendedStatus,
  calculatePercentage,
  summarizeRecords,
  deriveCalendarDayStatus,
  aggregateStudentAttendance,
};
