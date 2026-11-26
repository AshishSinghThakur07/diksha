// client/src/components/attendance/AttendanceCalendar.jsx
import React, { useMemo, useState } from 'react';
import { Button, Card } from '../ui';
import AttendanceStatusBadge from './AttendanceStatusBadge';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const STATUS_TILE = {
  present:  'bg-emerald-50 border-emerald-200 text-emerald-900',
  absent:   'bg-rose-50 border-rose-200 text-rose-900',
  late:     'bg-amber-50 border-amber-200 text-amber-900',
  leave:    'bg-sky-50 border-sky-200 text-sky-900',
  mixed:    'bg-indigo-50 border-indigo-200 text-indigo-900',
  unmarked: 'bg-slate-50 border-slate-200 text-slate-500',
};

const shiftMonth = (monthKey, delta) => {
  const [y, m] = String(monthKey).split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
};

export const AttendanceCalendar = ({ monthKey, onMonthChange, calendarDays = [], historyRows = [] }) => {
  const [selectedDateKey, setSelectedDateKey] = useState(null);

  const { year, monthIndex, cells, selectedEntry, selectedDaySessions } = useMemo(() => {
    const [y, m] = String(monthKey || '').split('-').map((n) => parseInt(n, 10));
    const safeYear = Number.isFinite(y) ? y : new Date().getUTCFullYear();
    const safeIdx = Number.isFinite(m) ? m - 1 : new Date().getUTCMonth();

    const byKey = new Map((calendarDays || []).map((d) => [d.dateKey, d]));
    const firstWeekday = new Date(Date.UTC(safeYear, safeIdx, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(safeYear, safeIdx + 1, 0)).getUTCDate();

    const list = [];
    for (let i = 0; i < firstWeekday; i += 1) list.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateKey = `${safeYear}-${String(safeIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      list.push({
        day,
        dateKey,
        entry: byKey.get(dateKey) || null,
      });
    }
    return {
      year: safeYear,
      monthIndex: safeIdx,
      cells: list,
      selectedEntry: selectedDateKey ? byKey.get(selectedDateKey) || null : null,
      selectedDaySessions: selectedDateKey ? (historyRows || []).filter((r) => r.dateKey === selectedDateKey) : [],
    };
  }, [monthKey, calendarDays, selectedDateKey, historyRows]);

  return (
    <Card>
      <Card.Header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Monthly Attendance Calendar — {MONTH_NAMES[monthIndex]} {year}
          </h3>
          <p className="text-xs text-slate-500">
            Daily status rollup across scheduled and daily class sessions.
          </p>
        </div>
        {onMonthChange && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onMonthChange(shiftMonth(monthKey, -1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onMonthChange(shiftMonth(monthKey, 1))}
            >
              Next
            </Button>
          </div>
        )}
      </Card.Header>
      <Card.Body className="space-y-4">
        <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-1">{w}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-2">
          {cells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="min-h-[68px] rounded-lg bg-slate-50/40" aria-hidden="true" />;
            }
            const status = cell.entry?.status || null;
            const tileCls = status
              ? (STATUS_TILE[status] || STATUS_TILE.unmarked)
              : 'bg-white border-slate-200 text-slate-700';

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => setSelectedDateKey((prev) => (prev === cell.dateKey ? null : cell.dateKey))}
                aria-pressed={selectedDateKey === cell.dateKey}
                title={
                  cell.entry
                    ? `${cell.dateKey}: ${cell.entry.status} (${cell.entry.attendedCount}/${cell.entry.markedCount} attended)`
                    : `${cell.dateKey}: No sessions`
                }
                className={`min-h-[58px] sm:min-h-[70px] rounded-lg border p-1.5 sm:p-2 text-left flex flex-col justify-between transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${tileCls} ${
                  selectedDateKey === cell.dateKey ? 'ring-2 ring-primary-500' : ''
                }`}
              >
                <span className="text-xs font-semibold">{cell.day}</span>
                {cell.entry ? (
                  <div className="space-y-1">
                    <AttendanceStatusBadge status={cell.entry.status} />
                    {cell.entry.sessionsCount > 1 && (
                      <p className="text-[10px] font-medium opacity-80">
                        {cell.entry.attendedCount}/{cell.entry.markedCount} classes
                      </p>
                    )}
                  </div>
                ) : (
                  <span className="text-[10px] text-slate-400">—</span>
                )}
              </button>
            );
          })}
        </div>

        {selectedDateKey && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">Details for {selectedDateKey}</span>
              <div className="flex items-center gap-2">
                {selectedEntry ? (
                  <AttendanceStatusBadge status={selectedEntry.status} />
                ) : (
                  <span className="text-slate-500">No session recorded on this date</span>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedDateKey(null)}
                  className="text-slate-500 hover:text-slate-800 underline"
                >
                  Close
                </button>
              </div>
            </div>
            {selectedEntry && (
              <p className="text-slate-600">
                Sessions: {selectedEntry.sessionsCount} · Marked: {selectedEntry.markedCount} · Attended: {selectedEntry.attendedCount}
              </p>
            )}
            {selectedDaySessions.length > 0 && (
              <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {selectedDaySessions.map((row) => (
                  <li key={row.sessionId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <p className="font-medium text-slate-900">
                        {row.subject?.name || 'Daily Roll Call'}
                        {row.batch ? ` · ${row.batch.name}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {row.teacher?.fullName ? `Teacher: ${row.teacher.fullName}` : 'Staff roll call'}
                        {row.remarks ? ` · Note: ${row.remarks}` : ''}
                      </p>
                    </div>
                    <AttendanceStatusBadge status={row.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <span className="font-medium">Legend:</span>
          <AttendanceStatusBadge status="present" />
          <AttendanceStatusBadge status="absent" />
          <AttendanceStatusBadge status="late" />
          <AttendanceStatusBadge status="leave" />
          <AttendanceStatusBadge status="mixed" />
          <AttendanceStatusBadge status="unmarked" />
        </div>
      </Card.Body>
    </Card>
  );
};

export default AttendanceCalendar;
