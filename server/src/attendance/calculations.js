// server/src/attendance/calculations.js
// Pure, deterministic date normalization and attendance calculation engine for Module 17.
// Reused across attendance services, parent portal summaries, analytics, and unit tests.

const { resolveEffectiveSettings } = require('../config/localization');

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
  CANCELLED: 'cancelled',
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
const DEFAULT_NEAR_THRESHOLD_MARGIN = 5;
const DEFAULT_REPEATED_ABSENCES_THRESHOLD = 3;

const pad2 = (n) => String(n).padStart(2, '0');

const toDateKey = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
};

/**
 * Format a Date/instant into a YYYY-MM-DD calendar date in a specific IANA timezone.
 */
const toDateKeyInTimezone = (value = new Date(), timeZone = 'Asia/Kolkata') => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    if (map.year && map.month && map.day) {
      return `${map.year}-${map.month}-${map.day}`;
    }
  } catch {
    // Fall back to UTC calendar day when timezone is unsupported in host ICU build
  }
  return toDateKey(d);
};

/**
 * Compute ISO-8601 week key (`YYYY-Www`) matching MongoDB `$dateToString: { format: '%G-W%V' }`.
 */
const getIsoWeekKey = (input) => {
  const info = parseDateInfo(input);
  if (!info) return null;
  const dt = new Date(info.attendanceDate.getTime());
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const isoYear = dt.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((dt - yearStart) / 86400000 + 1) / 7);
  return `${isoYear}-W${pad2(weekNo)}`;
};

/**
 * Resolve effective attendance policy & timezone across Branch -> Institute -> Platform -> explicit query overrides.
 */
const resolveAttendancePolicy = ({ instituteSettings = null, branchSettings = null, overrides = {} } = {}) => {
  const { effective } = resolveEffectiveSettings(instituteSettings, branchSettings);
  const timezone = effective.timezone || 'Asia/Kolkata';
  const now = overrides.now ? new Date(overrides.now) : new Date();
  const todayDateKey = toDateKeyInTimezone(now, timezone) || toDateKey(now);

  const rawThreshold =
    overrides.lowAttendanceThreshold !== undefined
      ? overrides.lowAttendanceThreshold
      : instituteSettings?.attendanceLowThreshold;
  const lowThreshold =
    Number.isFinite(Number(rawThreshold)) && Number(rawThreshold) >= 1 && Number(rawThreshold) <= 100
      ? Number(rawThreshold)
      : DEFAULT_LOW_ATTENDANCE_THRESHOLD;

  const rawMargin =
    overrides.nearMargin !== undefined
      ? overrides.nearMargin
      : instituteSettings?.attendanceNearThresholdMargin;
  const nearThresholdMargin =
    Number.isFinite(Number(rawMargin)) && Number(rawMargin) >= 0 && Number(rawMargin) <= 25
      ? Number(rawMargin)
      : DEFAULT_NEAR_THRESHOLD_MARGIN;

  const lateCountsAsPresent =
    overrides.lateCountsAsPresent !== undefined
      ? Boolean(overrides.lateCountsAsPresent)
      : instituteSettings?.attendanceLateCountsAsPresent !== false;

  const leaveCountsAsPresent =
    overrides.leaveCountsAsPresent !== undefined
      ? Boolean(overrides.leaveCountsAsPresent)
      : Boolean(instituteSettings?.attendanceLeaveCountsAsPresent);

  const repeatedAbsencesMin =
    Number.isInteger(Number(overrides.repeatedAbsencesMin)) && Number(overrides.repeatedAbsencesMin) >= 1
      ? Number(overrides.repeatedAbsencesMin)
      : DEFAULT_REPEATED_ABSENCES_THRESHOLD;

  return {
    timezone,
    todayDateKey,
    lowThreshold,
    nearThresholdMargin,
    lateCountsAsPresent,
    leaveCountsAsPresent,
    repeatedAbsencesMin,
    includeFuture: Boolean(overrides.includeFuture),
  };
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

const isAttendedStatus = (status, lateCountsAsPresent = true, leaveCountsAsPresent = false) =>
  status === ATTENDANCE_RECORD_STATUS.PRESENT ||
  (Boolean(lateCountsAsPresent) && status === ATTENDANCE_RECORD_STATUS.LATE) ||
  (Boolean(leaveCountsAsPresent) && status === ATTENDANCE_RECORD_STATUS.LEAVE);

/**
 * Exclude archived, cancelled, holiday, and (by default) future sessions from conducted attendance stats.
 */
const isConductedSessionEligible = (session, { todayDateKey = null, includeFuture = false } = {}) => {
  if (!session || session.archivedAt) return false;
  if (session.isHoliday) return false;
  if (session.sessionStatus === SESSION_STATUS.CANCELLED) return false;
  if (!includeFuture && todayDateKey && session.dateKey && session.dateKey > todayDateKey) {
    return false;
  }
  return true;
};

/**
 * Attendance percentage rounded to 2 decimal places.
 * Unmarked sessions are excluded from denominator; returns `null` when markedCount === 0.
 */
const calculatePercentage = (attendedCount, markedCount) => {
  if (!markedCount || markedCount <= 0) return null;
  return Math.round((attendedCount / markedCount) * 10000) / 100;
};

const calculateDelta = (currentPct, previousPct) => {
  if (currentPct === null || currentPct === undefined || previousPct === null || previousPct === undefined) {
    return { delta: null, direction: 'insufficient_data' };
  }
  const delta = Math.round((Number(currentPct) - Number(previousPct)) * 100) / 100;
  let direction = 'flat';
  if (delta > 0.01) direction = 'up';
  else if (delta < -0.01) direction = 'down';
  return { delta, direction };
};

const classifyAttendanceBand = (
  percentage,
  {
    lowThreshold = DEFAULT_LOW_ATTENDANCE_THRESHOLD,
    nearThresholdMargin = DEFAULT_NEAR_THRESHOLD_MARGIN,
    absentCount = 0,
    repeatedAbsencesMin = DEFAULT_REPEATED_ABSENCES_THRESHOLD,
  } = {}
) => {
  const isRepeatedAbsence = Number(absentCount) >= repeatedAbsencesMin;
  if (percentage === null || percentage === undefined) {
    return {
      band: 'unmarked',
      isBelowThreshold: false,
      isNearThreshold: false,
      isHealthy: false,
      isRepeatedAbsence,
    };
  }
  const pct = Number(percentage);
  const nearCeiling = Math.min(100, Number(lowThreshold) + Number(nearThresholdMargin));
  if (pct < Number(lowThreshold)) {
    return { band: 'below_threshold', isBelowThreshold: true, isNearThreshold: false, isHealthy: false, isRepeatedAbsence };
  }
  if (pct < nearCeiling) {
    return { band: 'near_threshold', isBelowThreshold: false, isNearThreshold: true, isHealthy: false, isRepeatedAbsence };
  }
  return { band: 'healthy', isBelowThreshold: false, isNearThreshold: false, isHealthy: true, isRepeatedAbsence };
};

const resolveAnalyticsDateWindow = (query = {}, policy = {}) => {
  const includeFuture = query.includeFuture !== undefined ? Boolean(query.includeFuture) : Boolean(policy.includeFuture);
  const todayDateKey = policy.todayDateKey || toDateKey(new Date());

  let startKey = query.startDate || null;
  let endKey = query.endDate || null;
  if (query.date) {
    startKey = query.date;
    endKey = query.date;
  } else if (query.month) {
    const bounds = monthBounds(query.month);
    if (bounds) {
      startKey = bounds.startKey;
      endKey = bounds.endKey;
    }
  }

  let clampedToToday = false;
  if (!includeFuture && todayDateKey) {
    if (!endKey || endKey > todayDateKey) {
      endKey = todayDateKey;
      clampedToToday = true;
    }
  }

  return {
    startKey,
    endKey,
    todayDateKey,
    includeFuture,
    clampedToToday,
  };
};

const summarizeRecords = (records = [], { lateCountsAsPresent = true, leaveCountsAsPresent = false } = {}) => {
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
  const attendedCount =
    presentCount +
    (lateCountsAsPresent ? lateCount : 0) +
    (leaveCountsAsPresent ? leaveCount : 0);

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
    leaveCountsAsPresent: Boolean(leaveCountsAsPresent),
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
const aggregateStudentAttendance = (
  sessions = [],
  studentId,
  {
    lateCountsAsPresentOverride = null,
    leaveCountsAsPresentOverride = null,
    todayDateKey = null,
    includeFuture = false,
  } = {}
) => {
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
  const weeklyMap = new Map();
  const monthlyMap = new Map();
  const subjectMap = new Map();
  const history = [];

  for (const session of sessions) {
    if (!isConductedSessionEligible(session, { todayDateKey, includeFuture })) continue;
    const rec = (session.records || []).find((r) => String(r.studentId) === sid);
    if (!rec) continue;

    const status = rec.status || ATTENDANCE_RECORD_STATUS.UNMARKED;
    const countLateAsPresent =
      lateCountsAsPresentOverride !== null
        ? Boolean(lateCountsAsPresentOverride)
        : session.lateCountsAsPresent !== false;
    const countLeaveAsPresent =
      leaveCountsAsPresentOverride !== null
        ? Boolean(leaveCountsAsPresentOverride)
        : false;

    const marked = isMarkedStatus(status);
    const attended = marked && isAttendedStatus(status, countLateAsPresent, countLeaveAsPresent);

    if (status === ATTENDANCE_RECORD_STATUS.PRESENT) presentCount += 1;
    else if (status === ATTENDANCE_RECORD_STATUS.ABSENT) absentCount += 1;
    else if (status === ATTENDANCE_RECORD_STATUS.LATE) lateCount += 1;
    else if (status === ATTENDANCE_RECORD_STATUS.LEAVE) leaveCount += 1;
    else unmarkedCount += 1;

    if (marked) {
      if (attended) attendedCount += 1;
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
      if (attended) dayEntry.attendedCount += 1;
    }
    calendarMap.set(session.dateKey, dayEntry);

    const accumulateBucket = (map, key, extra = {}) => {
      const entry = map.get(key) || {
        ...extra,
        sessionsCount: 0,
        presentCount: 0,
        absentCount: 0,
        lateCount: 0,
        leaveCount: 0,
        unmarkedCount: 0,
        markedCount: 0,
        attendedCount: 0,
      };
      entry.sessionsCount += 1;
      if (status === ATTENDANCE_RECORD_STATUS.PRESENT) entry.presentCount += 1;
      else if (status === ATTENDANCE_RECORD_STATUS.ABSENT) entry.absentCount += 1;
      else if (status === ATTENDANCE_RECORD_STATUS.LATE) entry.lateCount += 1;
      else if (status === ATTENDANCE_RECORD_STATUS.LEAVE) entry.leaveCount += 1;
      else entry.unmarkedCount += 1;
      if (marked) {
        entry.markedCount += 1;
        if (attended) entry.attendedCount += 1;
      }
      map.set(key, entry);
    };

    const bId = String(session.batchId?._id || session.batchId);
    accumulateBucket(batchMap, bId, { batchId: bId, batch: session.batch || null });

    const weekKey = getIsoWeekKey(session.dateKey);
    if (weekKey) accumulateBucket(weeklyMap, weekKey, { weekKey });

    const monthKey = session.dateKey ? String(session.dateKey).slice(0, 7) : null;
    if (monthKey) accumulateBucket(monthlyMap, monthKey, { monthKey });

    if (session.subjectId) {
      const subId = String(session.subjectId?._id || session.subjectId);
      accumulateBucket(subjectMap, subId, { subjectId: subId, subject: session.subject || null });
    }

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

  const withPct = (entry) => ({
    ...entry,
    attendancePercentage: calculatePercentage(entry.attendedCount, entry.markedCount),
  });

  const batchBreakdown = [...batchMap.values()].map(withPct);
  const subjectBreakdown = [...subjectMap.values()].map(withPct);
  const weeklyTrend = [...weeklyMap.values()]
    .sort((a, b) => a.weekKey.localeCompare(b.weekKey))
    .map(withPct);
  const monthlyTrend = [...monthlyMap.values()]
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map(withPct);

  history.sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  return {
    summary,
    monthlyCalendar,
    batchBreakdown,
    subjectBreakdown,
    weeklyTrend,
    monthlyTrend,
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
  DEFAULT_NEAR_THRESHOLD_MARGIN,
  DEFAULT_REPEATED_ABSENCES_THRESHOLD,
  toDateKey,
  toDateKeyInTimezone,
  getIsoWeekKey,
  parseDateInfo,
  monthBounds,
  resolveAttendancePolicy,
  isMarkedStatus,
  isAttendedStatus,
  isConductedSessionEligible,
  calculatePercentage,
  calculateDelta,
  classifyAttendanceBand,
  resolveAnalyticsDateWindow,
  summarizeRecords,
  deriveCalendarDayStatus,
  aggregateStudentAttendance,
};
