// client/src/components/attendance/AttendanceSummaryCards.jsx
import React from 'react';
import { StatCard, ProgressBar } from '../data-display';
import { formatAttendancePercentage } from '../../services/attendanceService';

export const AttendanceSummaryCards = ({ summary, label = 'Attendance Progress' }) => {
  if (!summary) return null;
  const pct = summary.attendancePercentage;
  const barColor =
    pct === null || pct === undefined
      ? 'primary'
      : pct >= 75
        ? 'success'
        : pct >= 60
          ? 'warning'
          : 'danger';

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Attendance Rate"
          value={formatAttendancePercentage(pct)}
          subtitle={
            summary.markedCount > 0
              ? `${summary.attendedCount ?? 0} attended of ${summary.markedCount} marked`
              : 'No marked sessions yet'
          }
        />
        <StatCard
          title="Present & Late"
          value={summary.presentCount ?? 0}
          subtitle={`${summary.lateCount ?? 0} late arrival(s)`}
        />
        <StatCard
          title="Absent & Leave"
          value={summary.absentCount ?? 0}
          subtitle={`${summary.leaveCount ?? 0} approved leave(s)`}
        />
        <StatCard
          title="Sessions Tracked"
          value={summary.totalSessions ?? summary.markedCount ?? 0}
          subtitle={
            summary.unmarkedCount > 0
              ? `${summary.unmarkedCount} unmarked excluded from %`
              : summary.lastMarkedDate
                ? `Last marked: ${summary.lastMarkedDate}`
                : 'Unmarked sessions excluded'
          }
        />
      </div>

      {pct !== null && pct !== undefined && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <ProgressBar
            label={label}
            value={pct}
            max={100}
            color={barColor}
            showValue
          />
        </div>
      )}
    </div>
  );
};

export default AttendanceSummaryCards;
