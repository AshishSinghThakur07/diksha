// client/src/pages/analytics/BatchAnalyticsPage.jsx
// /dashboard/batch-analytics — Comprehensive Batch Academic, Attendance & Student Comparison Analytics (Module 35).

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Download,
  TrendingUp,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import {
  Badge,
  EmptyState,
  Skeleton,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/data-display';
import { Input, SearchInput, Select } from '../../components/forms';
import { Alert } from '../../components/feedback';
import { useAuth } from '../../context/AuthContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { listSubjects } from '../../services/subjectService';
import { getAssessmentMeta } from '../../services/assessmentService';
import {
  describeError,
  exportBatchAnalyticsFile,
  getBatchAnalyticsDashboard,
  listAnalyticsBatches,
} from '../../services/batchAnalyticsService';
import { BatchScoreTrendChart } from '../../components/analytics/BatchScoreTrendChart';
import { BatchDistributionChart } from '../../components/analytics/BatchDistributionChart';
import { BatchSubjectComparisonChart } from '../../components/analytics/BatchSubjectComparisonChart';
import { BatchAttendanceTrendChart } from '../../components/analytics/BatchAttendanceTrendChart';
import {
  ATTENDANCE_PERIOD_OPTIONS,
  COMPARISON_SORT_OPTIONS,
  INSIGHT_SEVERITY_META,
  STUDENT_FLAG_META,
  formatDeltaPoints,
  formatNullablePercent,
} from '../../utils/batchAnalyticsPresentation';

const STAFF_ROLES = new Set(['owner', 'admin', 'teacher', 'institute_admin', 'branch_admin', 'tutor']);

export const BatchAnalyticsPage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isStaff = STAFF_ROLES.has(user?.role);

  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [academicSessionId, setAcademicSessionId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [attendancePeriod, setAttendancePeriod] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [attendanceThreshold, setAttendanceThreshold] = useState(75);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [sortBy, setSortBy] = useState('averagePercentage');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [exportError, setExportError] = useState('');
  const [exportingFormat, setExportingFormat] = useState('');

  const batchesQuery = useQuery({
    queryKey: ['batch-analytics-batches'],
    queryFn: () => listAnalyticsBatches(),
    enabled: Boolean(user && isStaff),
  });

  const metaQuery = useQuery({
    queryKey: ['batch-analytics-meta'],
    queryFn: getAssessmentMeta,
    enabled: Boolean(user && isStaff),
  });

  const subjectsQuery = useQuery({
    queryKey: ['batch-analytics-subjects'],
    queryFn: () => listSubjects({ limit: 100 }),
    enabled: Boolean(user && isStaff),
  });

  const batches = useMemo(() => batchesQuery.data?.items || [], [batchesQuery.data?.items]);

  useEffect(() => {
    if (isStaff && batches.length > 0 && !batches.some((b) => b.batchId === selectedBatchId)) {
      setSelectedBatchId(batches[0].batchId);
    }
  }, [isStaff, batches, selectedBatchId]);

  const queryParams = useMemo(() => {
    const out = {
      attendancePeriod,
      attendanceThreshold,
      page,
      limit: 10,
      sortBy,
      sortDir,
    };
    if (academicSessionId) out.academicSessionId = academicSessionId;
    if (subjectId) out.subjectId = subjectId;
    if (attendancePeriod === 'custom') {
      if (dateFrom) out.dateFrom = dateFrom;
      if (dateTo) out.dateTo = dateTo;
    }
    if (debouncedSearch) out.search = debouncedSearch;
    return out;
  }, [
    academicSessionId,
    subjectId,
    attendancePeriod,
    dateFrom,
    dateTo,
    attendanceThreshold,
    debouncedSearch,
    sortBy,
    sortDir,
    page,
  ]);

  const dashboardQuery = useQuery({
    queryKey: ['batch-analytics-dashboard', selectedBatchId, queryParams],
    queryFn: () => getBatchAnalyticsDashboard(selectedBatchId, queryParams),
    enabled: Boolean(user && isStaff && selectedBatchId),
  });

  const subjectOptions = useMemo(() => {
    const map = new Map();
    const subjRows = subjectsQuery.data?.items || subjectsQuery.data?.subjects || [];
    for (const s of subjRows) {
      if (s._id) map.set(s._id, s.name);
    }
    return [{ value: '', label: 'All Subjects' }, ...[...map.entries()].map(([value, label]) => ({ value, label }))];
  }, [subjectsQuery.data]);

  const sessionOptions = useMemo(() => {
    const sessions = metaQuery.data?.sessions || metaQuery.data?.academicSessions || [];
    return [
      { value: '', label: 'All Sessions' },
      ...sessions.map((s) => ({ value: s._id, label: s.name })),
    ];
  }, [metaQuery.data]);

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['batch-analytics-dashboard', selectedBatchId] });
  };

  const handleExport = async (format) => {
    if (!selectedBatchId) return;
    setExportError('');
    setExportingFormat(format);
    try {
      const blob = await exportBatchAnalyticsFile(selectedBatchId, format, queryParams);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `batch-analytics-${selectedBatchId}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(describeError(err).message);
    } finally {
      setExportingFormat('');
    }
  };

  const data = dashboardQuery.data;
  const overview = data?.overview || {};
  const academicSummary = data?.academicSummary || {};
  const attendanceSummary = data?.attendanceSummary || {};
  const studentRows = data?.studentComparison?.items || [];
  const pagination = data?.studentComparison?.pagination || { page: 1, totalPages: 1, totalItems: 0 };
  const insights = data?.batchInsights || [];

  if (!isStaff) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <PageTitle
            title="Batch Analytics"
            subtitle="Cohort and batch comparisons are restricted to institute and teaching staff."
          />
          <Alert variant="warning" title="Staff Access Required">
            <p>Batch-level comparisons and peer performance views are unavailable for student or parent accounts.</p>
          </Alert>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageTitle
          title="Batch Analytics & Academic Performance"
          subtitle="Unified cohort academic averages, score distributions, attendance integration, assessment benchmarks, and student support insights."
          onRefresh={handleRefresh}
          refreshing={dashboardQuery.isFetching}
        />

        <Card>
          <Card.Body className="flex flex-wrap items-end gap-3">
            <Select
              label="Batch"
              value={selectedBatchId}
              onChange={(e) => {
                setSelectedBatchId(e.target.value);
                setPage(1);
              }}
              options={
                batches.length > 0
                  ? batches.map((b) => ({
                    value: b.batchId,
                    label: `${b.name} (${b.batchCode}) — ${b.enrolledCount} students`,
                  }))
                  : [{ value: '', label: 'No scoped batches available' }]
              }
            />
            <Select
              label="Academic Session"
              value={academicSessionId}
              onChange={(e) => {
                setAcademicSessionId(e.target.value);
                setPage(1);
              }}
              options={sessionOptions}
            />
            <Select
              label="Subject"
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                setPage(1);
              }}
              options={subjectOptions}
            />
            <Select
              label="Attendance Period"
              value={attendancePeriod}
              onChange={(e) => {
                setAttendancePeriod(e.target.value);
                setPage(1);
              }}
              options={[...ATTENDANCE_PERIOD_OPTIONS]}
            />
            {attendancePeriod === 'custom' && (
              <>
                <Input label="From Date" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                <Input label="To Date" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </>
            )}
            <Input
              label="Low Attendance % Threshold"
              type="number"
              min={1}
              max={100}
              className="w-40"
              value={attendanceThreshold}
              onChange={(e) => setAttendanceThreshold(Number(e.target.value) || 75)}
            />
            <div className="ml-auto flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={!selectedBatchId || Boolean(exportingFormat)}
                onClick={() => handleExport('csv')}
              >
                <Download className="mr-1.5 h-4 w-4" />
                {exportingFormat === 'csv' ? 'Exporting...' : 'Export CSV'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!selectedBatchId || Boolean(exportingFormat)}
                onClick={() => handleExport('json')}
              >
                <Download className="mr-1.5 h-4 w-4" />
                {exportingFormat === 'json' ? 'Exporting...' : 'Export JSON'}
              </Button>
            </div>
          </Card.Body>
        </Card>

        {exportError && (
          <Alert variant="error" title="Export Failed">
            <p>{exportError}</p>
          </Alert>
        )}

        {dashboardQuery.error && (
          <Alert variant="error" title="Could not load batch analytics">
            <p>{describeError(dashboardQuery.error).message}</p>
          </Alert>
        )}

        {dashboardQuery.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : !data ? (
          <EmptyState
            headingLevel={2}
            title="Select a batch to inspect analytics"
            description="Choose one of your accessible batches above to view academic scores, attendance, assessments, and student comparisons."
          />
        ) : (
          <>
            <section aria-label="Batch Overview Metrics">
              <h2 className="mb-3 text-base font-semibold text-slate-900">
                Overview — {data.batch?.name} ({data.batch?.batchCode})
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
                <StatCard
                  label="Enrolled Students"
                  value={`${overview.totalEnrolledStudents ?? 0} (${overview.activeStudentsCount ?? 0} active)`}
                  icon={Users}
                />
                <StatCard
                  label="Participation Rate"
                  value={formatNullablePercent(overview.batchCompletionRate)}
                  icon={CheckCircle2}
                />
                <StatCard
                  label="Official Batch Avg"
                  value={formatNullablePercent(academicSummary.averagePercentage)}
                  icon={Award}
                />
                <StatCard
                  label="Pass Rate / Trend"
                  value={`${formatNullablePercent(academicSummary.passRatePercentage)} (${formatDeltaPoints(academicSummary.improvementDelta)})`}
                  icon={TrendingUp}
                />
                <StatCard
                  label="Batch Attendance"
                  value={formatNullablePercent(attendanceSummary.batchAttendancePercentage)}
                  icon={CalendarCheck}
                />
                <StatCard
                  label="Pending Manual Review"
                  value={overview.pendingManualEvaluationsCount ?? 0}
                  icon={Clock}
                />
              </div>
            </section>

            <section aria-label="Batch Operational Insights">
              <Card>
                <Card.Header>
                  <h2 className="text-base font-semibold text-slate-900">Batch Operational Insights</h2>
                  <p className="text-xs text-slate-500">Non-punitive cohort indicators for academic support and follow-up</p>
                </Card.Header>
                <Card.Body className="space-y-2">
                  {insights.length === 0 ? (
                    <p className="text-sm text-slate-600">Batch performance and attendance indicators look steady across available records.</p>
                  ) : (
                    insights.map((item) => {
                      const meta = INSIGHT_SEVERITY_META[item.severity] || INSIGHT_SEVERITY_META.info;
                      return (
                        <div key={item.code} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
                          <span className="text-sm text-slate-700">{item.message}</span>
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </div>
                      );
                    })
                  )}
                </Card.Body>
              </Card>
            </section>

            <section aria-label="Performance and Attendance Visualizations" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <BatchScoreTrendChart data={data.performanceTrend} />
              <BatchDistributionChart
                data={data.scoreDistribution}
                hasOfficialResults={(academicSummary.officialResultsCount || 0) > 0}
              />
              <BatchSubjectComparisonChart data={data.subjectComparison} />
              <BatchAttendanceTrendChart data={data.attendanceTrend} />
            </section>

            <section aria-label="Assessment Breakdown">
              <Card>
                <Card.Header>
                  <h2 className="text-base font-semibold text-slate-900">Assessment &amp; Official Quiz Benchmarks</h2>
                  <p className="text-xs text-slate-500">Participation rate, official averages, high/low bounds, and pending evaluations</p>
                </Card.Header>
                <Card.Body>
                  {(data.assessmentComparison || []).length === 0 ? (
                    <EmptyState
                      headingLevel={3}
                      title="No conducted assessments or official quizzes"
                      description="Published assessments or official quizzes assigned to this batch will appear here."
                    />
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Title</TableHead>
                          <TableHead>Subject</TableHead>
                          <TableHead>Participation</TableHead>
                          <TableHead>Official Avg</TableHead>
                          <TableHead>High / Low</TableHead>
                          <TableHead>Pass Rate</TableHead>
                          <TableHead>Pending / Provisional</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(data.assessmentComparison || []).map((row) => (
                          <TableRow key={row.itemId}>
                            <TableCell className="font-medium text-slate-900">{row.title}</TableCell>
                            <TableCell>{row.subject?.name || 'General'}</TableCell>
                            <TableCell>
                              {row.submittedCount}/{row.targetStudentCount} ({formatNullablePercent(row.participationRate)})
                            </TableCell>
                            <TableCell>{formatNullablePercent(row.averagePercentage)}</TableCell>
                            <TableCell>
                              {formatNullablePercent(row.highestPercentage)} / {formatNullablePercent(row.lowestPercentage)}
                            </TableCell>
                            <TableCell>{formatNullablePercent(row.passRatePercentage)}</TableCell>
                            <TableCell>
                              {row.pendingManualCount} manual · {row.provisionalResultCount} provisional
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </Card.Body>
              </Card>
            </section>

            <section aria-label="Student Comparison">
              <Card>
                <Card.Header className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Enrolled Student Comparison</h2>
                    <p className="text-xs text-slate-500">
                      Showing {studentRows.length} of {pagination.totalItems} enrolled students (Official Avg · Attendance · Follow-Up Flags)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SearchInput
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search student name or ID..."
                      className="w-56"
                    />
                    <Select
                      label="Sort By"
                      value={sortBy}
                      onChange={(e) => {
                        setSortBy(e.target.value);
                        setPage(1);
                      }}
                      options={[...COMPARISON_SORT_OPTIONS]}
                    />
                    <Select
                      label="Order"
                      value={sortDir}
                      onChange={(e) => {
                        setSortDir(e.target.value);
                        setPage(1);
                      }}
                      options={[
                        { value: 'desc', label: 'Descending' },
                        { value: 'asc', label: 'Ascending' },
                      ]}
                    />
                  </div>
                </Card.Header>
                <Card.Body className="space-y-4">
                  {studentRows.length === 0 ? (
                    <EmptyState
                      headingLevel={3}
                      title="No matching enrolled students"
                      description="Try clearing the search query or enrolling students in this batch."
                    />
                  ) : (
                    <>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Student</TableHead>
                            <TableHead>Admission #</TableHead>
                            <TableHead>Evaluated</TableHead>
                            <TableHead>Official Avg</TableHead>
                            <TableHead>Pass Rate</TableHead>
                            <TableHead>Attendance %</TableHead>
                            <TableHead>Indicators</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {studentRows.map((row) => (
                            <TableRow key={row.studentId}>
                              <TableCell className="font-medium text-slate-900">
                                {row.studentName}{' '}
                                {row.isTopPerformer && <Badge variant="success">Top Performer</Badge>}
                              </TableCell>
                              <TableCell>{row.admissionNumber || '—'}</TableCell>
                              <TableCell>{row.completedCount}</TableCell>
                              <TableCell>{formatNullablePercent(row.averagePercentage)}</TableCell>
                              <TableCell>{formatNullablePercent(row.passRatePercentage)}</TableCell>
                              <TableCell>{formatNullablePercent(row.attendancePercentage)}</TableCell>
                              <TableCell>
                                <div className="flex flex-wrap gap-1">
                                  {(row.flags || []).map((flag) => {
                                    const meta = STUDENT_FLAG_META[flag] || { label: flag, variant: 'secondary' };
                                    return (
                                      <Badge key={flag} variant={meta.variant}>
                                        {meta.label}
                                      </Badge>
                                    );
                                  })}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>

                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>
                          Page {pagination.page} of {pagination.totalPages}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={pagination.page <= 1}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                          >
                            Previous
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={pagination.page >= pagination.totalPages}
                            onClick={() => setPage((p) => p + 1)}
                          >
                            Next
                          </Button>
                        </div>
                      </div>
                    </>
                  )}
                </Card.Body>
              </Card>
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default BatchAnalyticsPage;
