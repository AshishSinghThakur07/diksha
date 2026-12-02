// client/src/components/analytics/AttendanceReportExporter.jsx
import React, { useMemo } from 'react';
import { Download, Printer } from 'lucide-react';
import { Button, Card } from '../ui';
import { Select } from '../forms';
import { EmptyState } from '../data-display';
import { Alert } from '../feedback';
import { buildAnalyticsReportCsvString, buildAnalyticsReportPdfBytes } from '../../utils/attendanceExport';
import { useWorkspaceBrand } from '../../services/platformOperationsService';
import { WorkspaceMark } from '../ui/WorkspaceMark';

const REPORT_TYPES = [
  { value: 'institute', label: 'Institute Summary Report' },
  { value: 'batch', label: 'Batch Attendance Report' },
  { value: 'student', label: 'Student Attendance Report' },
  { value: 'low_attendance', label: 'Low-Attendance Risk Report' },
  { value: 'teacher_activity', label: 'Teacher Marking Activity Report' },
  { value: 'daily', label: 'Daily Report' },
  { value: 'weekly', label: 'Weekly Report' },
  { value: 'monthly', label: 'Monthly Report' },
  { value: 'date_range', label: 'Date-Range Report' },
];

const COLUMNS_BY_TYPE = {
  batch: [
    { key: 'name', label: 'Batch' },
    { key: 'studentCount', label: 'Enrolled' },
    { key: 'conductedSessions', label: 'Sessions' },
    { key: 'presentCount', label: 'Present' },
    { key: 'absentCount', label: 'Absent' },
    { key: 'lateCount', label: 'Late' },
    { key: 'leaveCount', label: 'Leave' },
    { key: 'attendancePercentage', label: 'Rate %' },
  ],
  student: [
    { key: 'fullName', label: 'Student' },
    { key: 'admissionNumber', label: 'Adm No' },
    { key: 'markedCount', label: 'Marked' },
    { key: 'presentCount', label: 'Present' },
    { key: 'absentCount', label: 'Absent' },
    { key: 'lateCount', label: 'Late' },
    { key: 'attendancePercentage', label: 'Rate %' },
    { key: 'band', label: 'Band' },
  ],
  low_attendance: [
    { key: 'fullName', label: 'Student' },
    { key: 'admissionNumber', label: 'Adm No' },
    { key: 'markedCount', label: 'Marked' },
    { key: 'absentCount', label: 'Absent' },
    { key: 'attendancePercentage', label: 'Rate %' },
    { key: 'band', label: 'Band' },
  ],
  teacher_activity: [
    { key: 'fullName', label: 'Teacher' },
    { key: 'conductedSessions', label: 'Sessions' },
    { key: 'markedSessions', label: 'Marked' },
    { key: 'draftSessions', label: 'Drafts' },
    { key: 'finalizedSessions', label: 'Finalized' },
    { key: 'markingCompletionRate', label: 'Completion %' },
    { key: 'studentAttendancePercentage', label: 'Student Rate %' },
  ],
  weekly: [
    { key: 'weekKey', label: 'Week' },
    { key: 'sessionsCount', label: 'Sessions' },
    { key: 'presentCount', label: 'Present' },
    { key: 'absentCount', label: 'Absent' },
    { key: 'lateCount', label: 'Late' },
    { key: 'markedCount', label: 'Marked' },
    { key: 'attendancePercentage', label: 'Rate %' },
  ],
  monthly: [
    { key: 'monthKey', label: 'Month' },
    { key: 'sessionsCount', label: 'Sessions' },
    { key: 'presentCount', label: 'Present' },
    { key: 'absentCount', label: 'Absent' },
    { key: 'lateCount', label: 'Late' },
    { key: 'markedCount', label: 'Marked' },
    { key: 'attendancePercentage', label: 'Rate %' },
  ],
  daily: [
    { key: 'dateKey', label: 'Date' },
    { key: 'sessionsCount', label: 'Sessions' },
    { key: 'presentCount', label: 'Present' },
    { key: 'absentCount', label: 'Absent' },
    { key: 'lateCount', label: 'Late' },
    { key: 'markedCount', label: 'Marked' },
    { key: 'attendancePercentage', label: 'Rate %' },
  ],
};

const downloadFile = (content, mimeType, filename) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const AttendanceReportExporter = ({
  report,
  reportType = 'institute',
  onReportTypeChange,
  onPageChange,
  onFetchAllForExport,
  loading = false,
  exporting = false,
}) => {
  const columns = useMemo(() => COLUMNS_BY_TYPE[reportType] || COLUMNS_BY_TYPE.daily, [reportType]);
  const { data: brand } = useWorkspaceBrand();
  const rows = report?.rows || [];
  const pagination = report?.pagination || { page: 1, pages: 1, total: 0 };

  const handleExport = async (format) => {
    const sourceRows = onFetchAllForExport ? await onFetchAllForExport(reportType) : rows;
    if (!sourceRows) return;
    if (format === 'csv') {
      const csv = buildAnalyticsReportCsvString({ columns, rows: sourceRows });
      downloadFile(csv, 'text/csv;charset=utf-8;', `diksha-analytics-${reportType}.csv`);
    } else {
      const pdf = buildAnalyticsReportPdfBytes({
        title: `${brand?.displayName || 'DIKSHA'} — ${REPORT_TYPES.find((r) => r.value === reportType)?.label || reportType}`,
        subtitle: `Period: ${report?.periodLabel || 'All'} | Avg: ${report?.summary?.averageAttendancePercentage ?? '-'}%`,
        columns,
        rows: sourceRows,
      });
      downloadFile(pdf, 'application/pdf', `diksha-analytics-${reportType}.pdf`);
    }
  };

  return (
    <Card>
      <Card.Header className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="w-full sm:w-72">
          <Select
            label="Report Type"
            value={reportType}
            onChange={(e) => onReportTypeChange(e.target.value)}
            options={REPORT_TYPES}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" disabled={exporting || rows.length === 0} onClick={() => handleExport('csv')}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={exporting || rows.length === 0} onClick={() => handleExport('pdf')}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export PDF
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </Card.Header>
      <Card.Body className="space-y-4">
        {brand && <div className="flex items-center gap-3 text-sm font-semibold text-ink">
          <WorkspaceMark brand={brand} className="h-8 w-8" />{brand.displayName}
        </div>}
        {report?.truncated && (
          <Alert variant="info" title="Controlled Export Limit Applied">
            Export capped safely at {report.maxExportRows} rows to protect performance. Narrow your date range or batch filter for full extracts.
          </Alert>
        )}

        {rows.length === 0 ? (
          <EmptyState headingLevel={3} title="No report rows" description="Adjust your date range or filters to generate this report." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <tr>
                    {columns.map((c) => (
                      <th key={c.key} className="px-3 py-2">{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row, idx) => (
                    <tr key={`${reportType}-${idx}`} className="hover:bg-slate-50">
                      {columns.map((c) => (
                        <td key={c.key} className="px-3 py-2 text-slate-700">
                          {row[c.key] === null || row[c.key] === undefined ? '—' : String(row[c.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination.pages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-500 print:hidden">
                <span>Page {pagination.page} of {pagination.pages} ({pagination.total} records)</span>
                <div className="flex gap-2">
                  <Button type="button" size="xs" variant="secondary" disabled={loading || pagination.page <= 1} onClick={() => onPageChange(pagination.page - 1)}>
                    Previous
                  </Button>
                  <Button type="button" size="xs" variant="secondary" disabled={loading || pagination.page >= pagination.pages} onClick={() => onPageChange(pagination.page + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card.Body>
    </Card>
  );
};

export default AttendanceReportExporter;
