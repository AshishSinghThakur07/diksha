// client/src/components/analytics/StudentAttendanceAnalytics.jsx
import React, { useState } from 'react';
import { CalendarCheck2, CheckCircle2, Clock, Percent, UserX } from 'lucide-react';
import { Card } from '../ui';
import { EmptyState } from '../data-display';
import { Alert } from '../feedback';
import AttendanceCalendar from '../attendance/AttendanceCalendar';
import AttendanceStatusBadge from '../attendance/AttendanceStatusBadge';
import AttendanceKpiCard from './AttendanceKpiCard';
import AttendanceTrendChart from './AttendanceTrendChart';
import { formatAttendancePercentage, getCurrentMonthKey } from '../../utils/attendanceExport';

export const StudentAttendanceAnalytics = ({
  data,
  monthKey,
  onMonthChange,
  titlePrefix = 'Student Attendance Analytics',
}) => {
  const [selectedDay, setSelectedDay] = useState(null);

  if (!data) return null;

  const summary = data.summary || {};
  const threshold = data.policy?.lowThreshold ?? 75;
  const activeMonth = monthKey || getCurrentMonthKey();

  return (
    <div className="space-y-6">
      {data.warning && (
        <Alert variant="warning" title="Attendance Threshold Alert">
          {data.warning.message}
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <AttendanceKpiCard
          title="Attendance Rate"
          value={formatAttendancePercentage(summary.attendancePercentage)}
          subtitle={`Target ${threshold}%`}
          icon={Percent}
          tone={summary.attendancePercentage !== null && summary.attendancePercentage < threshold ? 'rose' : 'emerald'}
        />
        <AttendanceKpiCard
          title="Counted Classes"
          value={summary.markedCount ?? 0}
          subtitle={`${summary.totalSessions ?? 0} total session(s)`}
          icon={CalendarCheck2}
          tone="primary"
        />
        <AttendanceKpiCard title="Present" value={summary.presentCount ?? 0} icon={CheckCircle2} tone="emerald" />
        <AttendanceKpiCard title="Absent" value={summary.absentCount ?? 0} icon={UserX} tone="rose" />
        <AttendanceKpiCard
          title="Late / Leave"
          value={`${summary.lateCount ?? 0} / ${summary.leaveCount ?? 0}`}
          subtitle={summary.lastMarkedDate ? `Last marked ${summary.lastMarkedDate}` : 'No marked classes'}
          icon={Clock}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AttendanceTrendChart
          title={`${titlePrefix} — Monthly Trend`}
          data={data.monthlyTrend || []}
          xKey="monthKey"
          threshold={threshold}
        />
        <AttendanceTrendChart
          title={`${titlePrefix} — Weekly Trend`}
          data={data.weeklyTrend || []}
          xKey="weekKey"
          threshold={threshold}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AttendanceCalendar
            monthKey={activeMonth}
            calendarDays={data.monthlyCalendar || []}
            selectedDateKey={selectedDay?.dateKey || null}
            onMonthChange={onMonthChange || (() => {})}
            onSelectDay={setSelectedDay}
          />
          {selectedDay && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              Selected {selectedDay.dateKey}: {selectedDay.attendedCount}/{selectedDay.markedCount} marked attended ({selectedDay.sessionsCount} session(s)).
            </div>
          )}
        </div>

        <Card>
          <Card.Header>
            <h2 className="text-base font-semibold text-slate-900">Subject & Batch Breakdown</h2>
          </Card.Header>
          <Card.Body className="space-y-4">
            {(data.subjectBreakdown || []).length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase text-slate-500">Subjects</p>
                {data.subjectBreakdown.map((sub) => (
                  <div key={sub.subjectId} className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2 text-xs">
                    <span className="font-medium text-slate-800">{sub.subject?.name || sub.subjectId}</span>
                    <span className="font-semibold text-slate-900">
                      {formatAttendancePercentage(sub.attendancePercentage)} ({sub.markedCount})
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Batches</p>
              {(data.batchBreakdown || []).length === 0 ? (
                <p className="text-xs text-slate-500">No batch attendance recorded yet.</p>
              ) : (
                data.batchBreakdown.map((b) => (
                  <div key={b.batchId} className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2 text-xs">
                    <span className="font-medium text-slate-800">{b.batch ? `${b.batch.name} (${b.batch.batchCode})` : b.batchId}</span>
                    <span className="font-semibold text-slate-900">
                      {formatAttendancePercentage(b.attendancePercentage)} ({b.markedCount})
                    </span>
                  </div>
                ))
              )}
            </div>
          </Card.Body>
        </Card>
      </div>

      <Card>
        <Card.Header>
          <h2 className="text-base font-semibold text-slate-900">Attendance History</h2>
        </Card.Header>
        <Card.Body>
          {(data.history || []).length === 0 ? (
            <EmptyState headingLevel={3} title="No attendance history" description="Marked and conducted sessions appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Batch</th>
                    <th className="px-3 py-2">Subject</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.history.slice(0, 40).map((row) => (
                    <tr key={`${row.sessionId}-${row.dateKey}`}>
                      <td className="px-3 py-2 font-medium text-slate-800">{row.dateKey}</td>
                      <td className="px-3 py-2 text-slate-700">{row.batch ? `${row.batch.name}` : row.batchId}</td>
                      <td className="px-3 py-2 text-slate-600">{row.subject?.name || 'Daily'}</td>
                      <td className="px-3 py-2">
                        <AttendanceStatusBadge status={row.status} />
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-500">{row.remarks || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card.Body>
      </Card>
    </div>
  );
};

export default StudentAttendanceAnalytics;
