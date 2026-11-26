// client/src/components/analytics/LowAttendanceTable.jsx
import React from 'react';
import { Button, Card } from '../ui';
import { EmptyState, ProgressBar } from '../data-display';
import { formatAttendancePercentage } from '../../utils/attendanceExport';

const BAND_PILLS = [
  { id: 'below', label: 'Below Threshold' },
  { id: 'near', label: 'Near Threshold' },
  { id: 'repeated_absences', label: 'Repeated Absences' },
  { id: 'healthy', label: 'Healthy Attendance' },
  { id: 'all', label: 'All Flagged' },
];

const BAND_BADGE = {
  below_threshold: 'bg-rose-100 text-rose-800',
  near_threshold: 'bg-amber-100 text-amber-800',
  healthy: 'bg-emerald-100 text-emerald-800',
  unmarked: 'bg-slate-100 text-slate-700',
};

export const LowAttendanceTable = ({
  data,
  band = 'below',
  onBandChange,
  onInspectStudent,
  onPageChange,
  loading = false,
}) => {
  const counts = data?.counts || {};
  const students = data?.students || [];
  const pagination = data?.pagination || { page: 1, pages: 1, total: 0 };
  const threshold = data?.policy?.lowThreshold ?? 75;

  return (
    <Card>
      <Card.Header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Low-Attendance Monitor</h2>
            <p className="text-xs text-slate-500">
              Evaluated on marked conducted sessions only (threshold: {threshold}%, evaluated: {counts.totalEvaluated ?? 0})
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Attendance threshold filter">
            {BAND_PILLS.map((pill) => {
              const active = band === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => onBandChange(pill.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    active ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
      </Card.Header>
      <Card.Body>
        {students.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="No students match this band"
            description={`No evaluated students fell into "${BAND_PILLS.find((p) => p.id === band)?.label || band}" for the active filter.`}
          />
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">Marked</th>
                    <th className="px-3 py-2">Present</th>
                    <th className="px-3 py-2">Absent</th>
                    <th className="px-3 py-2">Late / Leave</th>
                    <th className="px-3 py-2">Rate</th>
                    <th className="px-3 py-2">Status Band</th>
                    {onInspectStudent && <th className="px-3 py-2 text-right">Details</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.map((st) => (
                    <tr key={st.studentId} className="hover:bg-slate-50">
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{st.student?.fullName || st.studentId}</div>
                        <div className="text-xs text-slate-500">{st.student?.admissionNumber || ''}</div>
                      </td>
                      <td className="px-3 py-2 text-slate-700">{st.markedCount}</td>
                      <td className="px-3 py-2 text-emerald-700 font-medium">{st.presentCount}</td>
                      <td className="px-3 py-2 text-rose-700 font-medium">{st.absentCount}</td>
                      <td className="px-3 py-2 text-slate-600">{st.lateCount} / {st.leaveCount}</td>
                      <td className="px-3 py-2 min-w-[120px]">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-800">{formatAttendancePercentage(st.attendancePercentage)}</span>
                          <div className="flex-1">
                            <ProgressBar value={st.attendancePercentage ?? 0} />
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${BAND_BADGE[st.band] || BAND_BADGE.unmarked}`}>
                          {String(st.band || 'unmarked').replace(/_/g, ' ')}
                        </span>
                      </td>
                      {onInspectStudent && (
                        <td className="px-3 py-2 text-right">
                          <Button type="button" size="xs" variant="ghost" onClick={() => onInspectStudent(st.studentId)} disabled={loading}>
                            Inspect
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination.pages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Page {pagination.page} of {pagination.pages} ({pagination.total} students)</span>
                <div className="flex gap-2">
                  <Button type="button" size="xs" variant="secondary" disabled={pagination.page <= 1} onClick={() => onPageChange(pagination.page - 1)}>
                    Previous
                  </Button>
                  <Button type="button" size="xs" variant="secondary" disabled={pagination.page >= pagination.pages} onClick={() => onPageChange(pagination.page + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Card.Body>
    </Card>
  );
};

export default LowAttendanceTable;
