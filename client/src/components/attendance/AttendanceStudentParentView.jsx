// client/src/components/attendance/AttendanceStudentParentView.jsx
// Shared read-only attendance view for authenticated STUDENT (/api/attendance/student/me)
// and PARENT (/api/attendance/parent/children) accounts with monthly calendar & child selector.

import React from 'react';
import { Button, Card } from '../ui';
import { EmptyState, ProgressBar } from '../data-display';
import AttendanceCalendar from './AttendanceCalendar';
import AttendanceStatusBadge from './AttendanceStatusBadge';
import AttendanceSummaryCards from './AttendanceSummaryCards';
import { exportAttendanceCsv, exportAttendancePdf, formatAttendancePercentage } from '../../services/attendanceService';

export const AttendanceStudentParentView = ({
  role,
  studentData,
  overallStudentData = null,
  parentChildren = [],
  overallParentChildren = [],
  selectedChildId,
  onSelectChild,
  monthKey,
  onMonthChange,
}) => {
  const activeRecord =
    role === 'parent'
      ? parentChildren.find((c) => c.student.id === selectedChildId) || parentChildren[0] || null
      : studentData;

  const overallRecord =
    role === 'parent'
      ? overallParentChildren.find((c) => c.student.id === (activeRecord?.student?.id || selectedChildId)) || null
      : overallStudentData;

  if (role === 'student' && studentData && studentData.linked === false) {
    return (
      <EmptyState
        headingLevel={2}
        title="Student profile link pending"
        description="Your login account is not yet linked to a student admission profile. Ask an institute administrator to link your account."
      />
    );
  }

  if (role === 'parent' && parentChildren.length === 0) {
    return (
      <EmptyState
        headingLevel={2}
        title="No linked children found"
        description="No active guardian-student relationships are currently linked to your parent portal profile."
      />
    );
  }

  if (!activeRecord) return null;

  const historyRows = (activeRecord.history || []).map((h) => ({
    ...h,
    student: activeRecord.student,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          {role === 'parent' && parentChildren.length > 0 ? (
            <>
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Child:</span>
              {parentChildren.map((child) => {
                const selected = child.student.id === activeRecord.student.id;
                return (
                  <Button
                    key={child.student.id}
                    type="button"
                    size="sm"
                    variant={selected ? 'primary' : 'secondary'}
                    onClick={() => onSelectChild(child.student.id)}
                  >
                    {child.student.fullName} ({child.student.admissionNumber})
                  </Button>
                );
              })}
            </>
          ) : (
            <div className="text-sm font-semibold text-slate-900">
              {activeRecord.student?.fullName} <span className="font-mono text-xs text-slate-500">({activeRecord.student?.admissionNumber})</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={historyRows.length === 0}
            onClick={() =>
              exportAttendanceCsv(historyRows, `attendance-${activeRecord.student?.admissionNumber || 'student'}-${monthKey}.csv`)
            }
          >
            Download CSV
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={historyRows.length === 0}
            onClick={() =>
              exportAttendancePdf(
                {
                  title: `${activeRecord.student?.fullName || 'Student'} Attendance (${monthKey})`,
                  summary: activeRecord.summary,
                  rows: historyRows,
                },
                `attendance-${activeRecord.student?.admissionNumber || 'student'}-${monthKey}.pdf`
              )
            }
          >
            Download PDF
          </Button>
        </div>
      </div>

      {overallRecord?.summary && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Overall Cumulative Attendance</h3>
          <AttendanceSummaryCards summary={overallRecord.summary} label="Cumulative Attendance Rate" />
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Monthly Attendance ({monthKey})</h3>
        <AttendanceSummaryCards summary={activeRecord.summary} label={`Monthly Attendance (${monthKey})`} />
      </div>

      {activeRecord.batchBreakdown?.length > 0 && (
        <Card>
          <Card.Header>
            <h3 className="text-base font-semibold text-slate-900">Batch-Wise Attendance Summary</h3>
          </Card.Header>
          <Card.Body className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {activeRecord.batchBreakdown.map((b) => {
              const pct = b.attendancePercentage ?? 0;
              const color = b.attendancePercentage === null ? 'primary' : pct >= 75 ? 'success' : pct >= 60 ? 'warning' : 'danger';
              return (
                <div key={b.batchId} className="rounded-lg border border-slate-200 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">
                      {b.batch?.name || 'Batch'} ({b.batch?.batchCode || ''})
                    </span>
                    <span className="font-bold text-primary-700">
                      {formatAttendancePercentage(b.attendancePercentage)}
                    </span>
                  </div>
                  <ProgressBar value={pct} max={100} color={color} />
                  <p className="text-[11px] text-slate-500">
                    Present {b.presentCount} · Late {b.lateCount} · Absent {b.absentCount} · Leave {b.leaveCount}
                  </p>
                </div>
              );
            })}
          </Card.Body>
        </Card>
      )}

      <AttendanceCalendar
        monthKey={monthKey}
        onMonthChange={onMonthChange}
        calendarDays={activeRecord.monthlyCalendar || []}
        historyRows={historyRows}
      />

      <Card>
        <Card.Header>
          <h3 className="text-base font-semibold text-slate-900">
            Session History ({historyRows.length})
          </h3>
        </Card.Header>
        <Card.Body>
          {historyRows.length === 0 ? (
            <EmptyState
              headingLevel={4}
              title="No attendance recorded for this period"
              description="Try switching months using the calendar controls above."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Batch</th>
                    <th className="px-4 py-2.5">Subject / Teacher</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyRows.map((h) => (
                    <tr key={h.sessionId}>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{h.dateKey}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {h.batch ? `${h.batch.name} (${h.batch.batchCode})` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {h.subject?.name || 'Daily Roll Call'}
                        {h.teacher?.fullName ? ` · ${h.teacher.fullName}` : ''}
                      </td>
                      <td className="px-4 py-2.5"><AttendanceStatusBadge status={h.status} /></td>
                      <td className="px-4 py-2.5 text-xs text-slate-500">{h.remarks || '—'}</td>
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

export default AttendanceStudentParentView;
