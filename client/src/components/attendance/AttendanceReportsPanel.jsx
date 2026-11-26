// client/src/components/attendance/AttendanceReportsPanel.jsx
import React from 'react';
import { Button, Card } from '../ui';
import { Input, Select } from '../forms';
import { EmptyState, Skeleton } from '../data-display';
import { Alert } from '../feedback';
import AttendanceStatusBadge from './AttendanceStatusBadge';
import AttendanceSummaryCards from './AttendanceSummaryCards';
import { exportAttendanceCsv, exportAttendancePdf } from '../../services/attendanceService';

export const AttendanceReportsPanel = ({
  report,
  loading,
  error,
  filters,
  batches = [],
  academicSessions = [],
  tutors = [],
  subjects = [],
  students = [],
  onFilterChange,
  onApply,
  onPageChange,
  onExportAllCsv,
  onExportPdf,
  exporting = false,
}) => {
  const records = report?.records || [];
  const pagination = report?.pagination || { page: 1, pages: 1, total: 0 };

  return (
    <div className="space-y-6">
      <Card className="print:hidden">
        <Card.Body className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
          <Select
            label="Batch"
            value={filters.batchId}
            onChange={(e) => onFilterChange({ ...filters, batchId: e.target.value })}
            options={[
              { value: '', label: 'All Accessible Batches' },
              ...batches.map((b) => ({ value: b.id, label: `${b.name} (${b.batchCode})` })),
            ]}
          />
          {academicSessions.length > 0 && (
            <Select
              label="Academic Session"
              value={filters.academicSessionId || ''}
              onChange={(e) => onFilterChange({ ...filters, academicSessionId: e.target.value })}
              options={[
                { value: '', label: 'All Sessions' },
                ...academicSessions.map((s) => ({ value: s.id, label: `${s.name} (${s.sessionCode})` })),
              ]}
            />
          )}
          {tutors.length > 0 && (
            <Select
              label="Teacher"
              value={filters.teacherId || ''}
              onChange={(e) => onFilterChange({ ...filters, teacherId: e.target.value })}
              options={[
                { value: '', label: 'All Teachers' },
                ...tutors.map((t) => ({ value: t.id, label: t.fullName })),
              ]}
            />
          )}
          {subjects.length > 0 && (
            <Select
              label="Subject"
              value={filters.subjectId || ''}
              onChange={(e) => onFilterChange({ ...filters, subjectId: e.target.value })}
              options={[
                { value: '', label: 'All Subjects' },
                ...subjects.map((s) => ({ value: s.id, label: `${s.name} (${s.subjectCode})` })),
              ]}
            />
          )}
          {students.length > 0 && (
            <Select
              label="Student"
              value={filters.studentId || ''}
              onChange={(e) => onFilterChange({ ...filters, studentId: e.target.value })}
              options={[
                { value: '', label: 'All Students' },
                ...students.map((st) => ({ value: st.id, label: `${st.fullName} (${st.admissionNumber})` })),
              ]}
            />
          )}
          <Select
            label="Status"
            value={filters.status}
            onChange={(e) => onFilterChange({ ...filters, status: e.target.value })}
            options={[
              { value: '', label: 'All Marked Statuses' },
              { value: 'present', label: 'Present' },
              { value: 'absent', label: 'Absent' },
              { value: 'late', label: 'Late' },
              { value: 'leave', label: 'Leave' },
              { value: 'unmarked', label: 'Unmarked' },
            ]}
          />
          <Input
            label="Specific Date"
            type="date"
            value={filters.date || ''}
            onChange={(e) => onFilterChange({ ...filters, date: e.target.value })}
          />
          <Input
            label="Start Date"
            type="date"
            value={filters.startDate}
            onChange={(e) => onFilterChange({ ...filters, startDate: e.target.value })}
          />
          <Input
            label="End Date"
            type="date"
            value={filters.endDate}
            onChange={(e) => onFilterChange({ ...filters, endDate: e.target.value })}
          />
          <div className="flex flex-wrap gap-2 lg:col-span-2">
            <Button type="button" variant="primary" onClick={onApply} disabled={loading}>
              Run Report
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pagination.total === 0 || exporting}
              onClick={() => (onExportAllCsv ? onExportAllCsv() : exportAttendanceCsv(records))}
            >
              {exporting ? 'Exporting...' : 'Export CSV'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pagination.total === 0 || exporting}
              onClick={() =>
                onExportPdf
                  ? onExportPdf()
                  : exportAttendancePdf({ title: 'DIKSHA Attendance Report', summary: report?.summary, rows: records })
              }
            >
              Download PDF
            </Button>
            <Button type="button" variant="secondary" onClick={() => window.print()}>
              Print
            </Button>
          </div>
        </Card.Body>
      </Card>

      {error && <Alert variant="error" title="Report query failed">{error.message}</Alert>}

      {loading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : !report ? null : (
        <>
          <AttendanceSummaryCards summary={report.summary} />

          <Card>
            <Card.Header className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Detailed Attendance Log ({pagination.total})
              </h3>
            </Card.Header>
            <Card.Body>
              {records.length === 0 ? (
                <EmptyState
                  headingLevel={4}
                  title="No attendance entries matched"
                  description="Try widening your date range or clearing the status filter."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5">Student</th>
                        <th className="px-4 py-2.5">Batch</th>
                        <th className="px-4 py-2.5">Subject / Teacher</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {records.map((r, idx) => (
                        <tr key={`${r.sessionId}-${r.studentId}-${idx}`}>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{r.dateKey}</td>
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-slate-900">{r.student?.fullName || r.studentId}</p>
                            <p className="font-mono text-xs text-slate-500">{r.student?.admissionNumber || ''}</p>
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">
                            {r.batch ? `${r.batch.name} (${r.batch.batchCode})` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            {r.subject?.name || 'Daily Roll Call'}
                            {r.teacher?.fullName ? ` · ${r.teacher.fullName}` : ''}
                          </td>
                          <td className="px-4 py-2.5"><AttendanceStatusBadge status={r.status} /></td>
                          <td className="px-4 py-2.5 text-xs text-slate-500">{r.remarks || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {pagination.pages > 1 && (
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600 print:hidden">
                  <span>Page {pagination.page} of {pagination.pages}</span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={pagination.page <= 1}
                      onClick={() => onPageChange(pagination.page - 1)}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={pagination.page >= pagination.pages}
                      onClick={() => onPageChange(pagination.page + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </Card.Body>
          </Card>
        </>
      )}
    </div>
  );
};

export default AttendanceReportsPanel;
