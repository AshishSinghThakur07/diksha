// client/src/pages/analytics/StudentPerformanceAnalyticsPage.jsx
// /dashboard/student-analytics — Personal, Parent Child & Staff Scoped Student Performance Analytics (Module 34).

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CheckCircle2, Clock, Sparkles, TrendingUp } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Card, PageTitle } from '../../components/ui';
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
import { getMyChildren } from '../../services/parentPortalService';
import {
  describeError,
  getChildStudentAnalytics,
  getMyStudentAnalytics,
  getStaffStudentAnalytics,
  listStaffAnalyticsStudents,
} from '../../services/studentAnalyticsService';
import { StudentScoreTrendChart } from '../../components/analytics/StudentScoreTrendChart';
import { StudentSubjectBarChart } from '../../components/analytics/StudentSubjectBarChart';
import { StudentQuestionTypeChart } from '../../components/analytics/StudentQuestionTypeChart';
import {
  TOPIC_INDICATOR_META,
  TREND_META,
  formatDeltaPoints,
  formatNullablePercent,
} from '../../utils/studentAnalyticsPresentation';

const STAFF_ROLES = new Set(['owner', 'admin', 'teacher', 'institute_admin', 'branch_admin', 'tutor']);

export const StudentPerformanceAnalyticsPage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const isStaff = STAFF_ROLES.has(user?.role);
  const isParent = user?.role === 'parent';
  const isStudent = user?.role === 'student';

  const [selectedChildId, setSelectedChildId] = useState('');
  const [selectedStaffStudentId, setSelectedStaffStudentId] = useState('');
  const [staffBatchId, setStaffBatchId] = useState('');
  const [includeUnpublishedFinalized, setIncludeUnpublishedFinalized] = useState(true);
  const [staffSearch, setStaffSearch] = useState('');
  const debouncedStaffSearch = useDebouncedValue(staffSearch, 300);

  const [subjectId, setSubjectId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const metaQuery = useQuery({
    queryKey: ['student-analytics-meta'],
    queryFn: getAssessmentMeta,
    enabled: Boolean(user && isStaff),
  });

  const subjectsQuery = useQuery({
    queryKey: ['student-analytics-subjects'],
    queryFn: () => listSubjects({ limit: 100 }),
    enabled: Boolean(user && isStaff),
  });

  const childrenQuery = useQuery({
    queryKey: ['student-analytics-children'],
    queryFn: getMyChildren,
    enabled: Boolean(user && isParent),
  });

  const childrenList = useMemo(() => childrenQuery.data?.children || [], [childrenQuery.data?.children]);

  useEffect(() => {
    if (isParent && childrenList.length > 0 && !selectedChildId) {
      setSelectedChildId(childrenList[0].id);
    }
  }, [isParent, childrenList, selectedChildId]);

  const staffStudentsQuery = useQuery({
    queryKey: ['student-analytics-staff-list', debouncedStaffSearch, staffBatchId],
    queryFn: () => listStaffAnalyticsStudents({ search: debouncedStaffSearch, batchId: staffBatchId, limit: 30 }),
    enabled: Boolean(user && isStaff),
  });

  const staffStudents = useMemo(() => staffStudentsQuery.data?.items || [], [staffStudentsQuery.data?.items]);

  useEffect(() => {
    if (isStaff && staffStudents.length > 0 && !staffStudents.some((s) => s._id === selectedStaffStudentId)) {
      setSelectedStaffStudentId(staffStudents[0]._id);
    }
  }, [isStaff, staffStudents, selectedStaffStudentId]);

  const filterParams = useMemo(() => {
    const out = {};
    if (subjectId) out.subjectId = subjectId;
    if (startDate) out.startDate = new Date(`${startDate}T00:00:00.000Z`).toISOString();
    if (endDate) out.endDate = new Date(`${endDate}T23:59:59.999Z`).toISOString();
    if (isStaff && !includeUnpublishedFinalized) out.includeUnpublishedFinalized = false;
    return out;
  }, [subjectId, startDate, endDate, isStaff, includeUnpublishedFinalized]);

  const analyticsQuery = useQuery({
    queryKey: ['student-analytics', user?.role, selectedChildId, selectedStaffStudentId, filterParams],
    queryFn: () => {
      if (isStudent) return getMyStudentAnalytics(filterParams);
      if (isParent) return getChildStudentAnalytics(selectedChildId, filterParams);
      return getStaffStudentAnalytics(selectedStaffStudentId, filterParams);
    },
    enabled: Boolean(
      user && (isStudent || (isParent && selectedChildId) || (isStaff && selectedStaffStudentId))
    ),
  });

  const refreshData = () => {
    queryClient.invalidateQueries({ queryKey: ['student-analytics'] });
  };

  const data = analyticsQuery.data;
  const official = data?.overview?.officialOverview || {};
  const provisional = data?.overview?.provisionalOverview || {};
  const practice = data?.overview?.practiceOverview || {};
  const completion = data?.overview?.completionOverview || {};
  const progress = data?.trends?.progress || {};
  const trendMeta = TREND_META[progress.trendDirection] || TREND_META.insufficient_data;
  const attCorr = data?.trends?.attendanceCorrelation || {};

  const subjectOptions = useMemo(() => {
    const map = new Map();
    for (const s of subjectsQuery.data?.items || subjectsQuery.data?.subjects || []) {
      map.set(String(s._id), s.name);
    }
    for (const s of data?.subjects || []) {
      if (s.subjectId && !map.has(s.subjectId)) map.set(s.subjectId, s.subjectName);
    }
    return [{ value: '', label: 'All Subjects' }, ...[...map.entries()].map(([value, label]) => ({ value, label }))];
  }, [subjectsQuery.data, data?.subjects]);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageTitle
          title={
            isParent
              ? 'Child Performance Analytics'
              : isStaff
                ? 'Student Performance Analytics'
                : 'My Performance Analytics'
          }
          subtitle={
            isStaff
              ? 'Inspect verified student progress trends, subject mastery, question-type accuracy, and pending evaluations.'
              : 'Track published exam trends, subject strengths, question-type accuracy, and assessment completion.'
          }
          onRefresh={refreshData}
          refreshing={analyticsQuery.isFetching}
        />

        <Card>
          <Card.Body className="flex flex-wrap items-end gap-3">
            {isParent && (
              <Select
                label="Linked Child"
                value={selectedChildId}
                onChange={(e) => setSelectedChildId(e.target.value)}
                options={
                  childrenList.length > 0
                    ? childrenList.map((c) => ({ value: c.id, label: `${c.fullName} (${c.admissionNumber})` }))
                    : [{ value: '', label: 'No linked student' }]
                }
              />
            )}
            {isStaff && (
              <>
                <Select
                  label="Batch"
                  value={staffBatchId}
                  onChange={(e) => {
                    setStaffBatchId(e.target.value);
                    setSelectedStaffStudentId('');
                  }}
                  options={[
                    { value: '', label: 'All Scoped Batches' },
                    ...(metaQuery.data?.batches || []).map((b) => ({ value: b._id, label: b.name })),
                  ]}
                />
                <SearchInput
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Find student..."
                  className="w-52"
                />
                <Select
                  label="Student"
                  value={selectedStaffStudentId}
                  onChange={(e) => setSelectedStaffStudentId(e.target.value)}
                  options={
                    staffStudents.length > 0
                      ? staffStudents.map((s) => ({ value: s._id, label: `${s.fullName} (${s.admissionNumber})` }))
                      : [{ value: '', label: 'No students in scope' }]
                  }
                />
              </>
            )}
            <Select
              label="Subject"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              options={subjectOptions}
            />
            <Input label="From Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            <Input label="To Date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            {isStaff && (
              <label className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={includeUnpublishedFinalized}
                  onChange={(e) => setIncludeUnpublishedFinalized(e.target.checked)}
                />
                <span>Include Finalized Unpublished</span>
              </label>
            )}
          </Card.Body>
        </Card>

        {analyticsQuery.error && (
          <Alert variant="error" title="Could not load student analytics">
            <p>{describeError(analyticsQuery.error).message}</p>
          </Alert>
        )}

        {analyticsQuery.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : !data ? (
          <EmptyState
            headingLevel={2}
            title="Select a student to view analytics"
            description="Official finalized results and assessment history will render once a student record is selected."
          />
        ) : (
          <>
            <section aria-label="Official Performance Summary">
              <h2 className="mb-3 text-base font-semibold text-slate-900">
                Official Performance Summary — {data.student?.fullName}
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <StatCard
                  label="Completed Official Results"
                  value={official.completedResultsCount ?? 0}
                  icon={CheckCircle2}
                />
                <StatCard
                  label="Average Official Score"
                  value={formatNullablePercent(official.averagePercentage)}
                  icon={Award}
                />
                <StatCard
                  label="Highest Score"
                  value={formatNullablePercent(official.highestPercentage)}
                  icon={Sparkles}
                />
                <StatCard
                  label="Progress Delta"
                  value={formatDeltaPoints(progress.improvementDelta)}
                  icon={TrendingUp}
                />
                <StatCard
                  label="Pending Assessments"
                  value={completion.pendingAssessmentsCount ?? 0}
                  icon={Clock}
                />
              </div>
            </section>

            <section aria-label="Trend and Tier Context" className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card>
                <Card.Body className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Progress Trajectory</h2>
                    <Badge variant={trendMeta.variant}>{trendMeta.label}</Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    {progress.sufficientData
                      ? `Earlier avg ${formatNullablePercent(progress.earlierAveragePercentage)} → Recent avg ${formatNullablePercent(progress.recentAveragePercentage)} across ${progress.observationCount} official records.`
                      : 'At least 2 official completed records are required before estimating trajectory.'}
                  </p>
                </Card.Body>
              </Card>

              <Card>
                <Card.Body className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Practice &amp; Provisional</h2>
                    <Badge variant="secondary">Separated</Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    Self-practice quizzes: {practice.practiceAttemptsCount ?? 0} attempts (avg{' '}
                    {formatNullablePercent(practice.averagePercentage)}). Provisional records:{' '}
                    {provisional.provisionalResultsCount ?? 0}.
                  </p>
                </Card.Body>
              </Card>

              <Card>
                <Card.Body className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Attendance Context</h2>
                    <Badge variant={attCorr.available ? 'primary' : 'secondary'}>
                      {attCorr.available ? 'Active' : 'Insufficient'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    {attCorr.available
                      ? `${attCorr.attendancePercentage}% attendance across ${attCorr.totalSessions} marked sessions alongside ${formatNullablePercent(attCorr.averageAcademicPercentage)} academic avg.`
                      : 'Attendance context requires at least 3 marked sessions and 1 official result.'}
                  </p>
                </Card.Body>
              </Card>
            </section>

            <section aria-label="Performance Visualizations" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <StudentScoreTrendChart data={data.trends?.series || []} />
              <StudentSubjectBarChart data={data.subjects || []} />
            </section>

            <section aria-label="Question & Topic Insights" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <StudentQuestionTypeChart data={data.questionAnalytics?.questionTypes || []} />

              <Card>
                <Card.Header>
                  <h2 className="text-base font-semibold text-slate-900">Topic Mastery &amp; Focus Areas</h2>
                  <p className="text-xs text-slate-500">
                    Indicators appear only once a topic reaches at least 3 graded questions
                  </p>
                </Card.Header>
                <Card.Body>
                  {(data.questionAnalytics?.topics || []).length === 0 ? (
                    <EmptyState
                      headingLevel={3}
                      title="No topic observations yet"
                      description="Topic accuracy bars will populate after graded question evaluations."
                    />
                  ) : (
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                      {data.questionAnalytics.topics.map((t, idx) => {
                        const meta = TOPIC_INDICATOR_META[t.indicator] || TOPIC_INDICATOR_META.insufficient_data;
                        return (
                          <div
                            key={`${t.topic}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-slate-900">{t.topic}</p>
                              <p className="text-slate-500">
                                {t.questionCount} questions · Accuracy {formatNullablePercent(t.accuracyRate)} · Marks{' '}
                                {formatNullablePercent(t.marksYieldRate)}
                              </p>
                            </div>
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card.Body>
              </Card>
            </section>

            <Card>
              <Card.Header>
                <h2 className="text-base font-semibold text-slate-900">Assessment &amp; Quiz History</h2>
              </Card.Header>
              <Card.Body>
                {(data.history?.items || []).length === 0 ? (
                  <EmptyState
                    headingLevel={3}
                    title="No result records yet"
                    description="Completed assessments and quizzes will appear here."
                  />
                ) : (
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableHeader>Title</TableHeader>
                        <TableHeader>Type</TableHeader>
                        <TableHeader>Score</TableHeader>
                        <TableHeader>%</TableHeader>
                        <TableHeader>Grade</TableHeader>
                        <TableHeader>State</TableHeader>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {data.history.items.map((item) => (
                        <TableRow key={item._id}>
                          <TableCell className="font-medium text-slate-900">{item.title}</TableCell>
                          <TableCell className="capitalize">{String(item.sourceType).replace('_', ' ')}</TableCell>
                          <TableCell>
                            {item.obtainedMarks} / {item.maximumMarks}
                          </TableCell>
                          <TableCell>{formatNullablePercent(item.percentage)}</TableCell>
                          <TableCell>{item.grade || '—'}</TableCell>
                          <TableCell>
                            <Badge variant={item.isProvisional ? 'warning' : item.passed ? 'success' : 'danger'}>
                              {item.isProvisional ? 'Provisional' : item.passed ? 'Pass' : 'Fail'}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </Card.Body>
            </Card>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default StudentPerformanceAnalyticsPage;
