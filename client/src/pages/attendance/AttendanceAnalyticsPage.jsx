// client/src/pages/attendance/AttendanceAnalyticsPage.jsx
// /dashboard/analytics — Attendance Analytics & Insights Dashboard (Module 18).

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  Layers,
  Percent,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, PageTitle } from '../../components/ui';
import { Input, Select } from '../../components/forms';
import { EmptyState, Skeleton } from '../../components/data-display';
import { Alert, Modal, useToast } from '../../components/feedback';
import Tabs, { tabId, tabPanelId } from '../../components/ui/Tabs';
import {
  AttendanceAnalyticsFilters,
  AttendanceDistributionChart,
  AttendanceInsightCard,
  AttendanceKpiCard,
  AttendanceReportExporter,
  AttendanceTrendChart,
  BatchComparisonChart,
  LowAttendanceTable,
  StudentAttendanceAnalytics,
  TeacherAnalyticsPanel,
} from '../../components/analytics';
import {
  describeError,
  formatAttendancePercentage,
  getAnalyticsOverview,
  getAttendanceAnalyticsReports,
  getAttendanceInsights,
  getBatchComparisonAnalytics,
  getCurrentMonthKey,
  getDailyAnalytics,
  getLowAttendanceAnalytics,
  getMonthlyAnalytics,
  getMyParentChildrenAnalytics,
  getMyStudentAnalytics,
  getMyTeacherAnalytics,
  getStudentAnalyticsById,
  getSubjectAnalytics,
  getTodayDateKey,
  getWeeklyAnalytics,
} from '../../services/attendanceAnalyticsService';
import { listBatches } from '../../services/batchService';
import { listBranches } from '../../services/branchService';
import { listTutors } from '../../services/tutorService';
import { listSubjects } from '../../services/subjectService';
import { listAcademicSessions } from '../../services/academicSessionService';

const ADMIN_TABS = [
  { id: 'overview', label: 'Overview & Trends' },
  { id: 'batches', label: 'Batches & Subjects' },
  { id: 'periods', label: 'Daily / Weekly / Monthly' },
  { id: 'low', label: 'Low Attendance Monitor' },
  { id: 'reports', label: 'Reports & Exports' },
];

const TEACHER_TABS = [
  { id: 'teacher', label: 'My Classes & Marking' },
  { id: 'low', label: 'Low Attendance & Insights' },
  { id: 'reports', label: 'Reports & Exports' },
];

const INITIAL_FILTERS = {
  academicSessionId: '',
  branchId: '',
  batchId: '',
  subjectId: '',
  teacherId: '',
  month: '',
  startDate: '',
  endDate: '',
  lowAttendanceThreshold: 75,
};

export const AttendanceAnalyticsPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const role = user?.role;
  const isAdmin = ['owner', 'admin'].includes(role);
  const isTeacher = role === 'teacher';
  const isStaff = isAdmin || isTeacher;

  const [activeTab, setActiveTab] = useState(isTeacher ? 'teacher' : 'overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorState, setErrorState] = useState(null);

  // Shared filter catalogs
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [academicSessions, setAcademicSessions] = useState([]);
  const [branches, setBranches] = useState([]);
  const [batches, setBatches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [tutors, setTutors] = useState([]);

  // Staff / Owner / Admin analytics payloads
  const [overviewData, setOverviewData] = useState(null);
  const [batchCompData, setBatchCompData] = useState(null);
  const [subjectData, setSubjectData] = useState(null);
  const [dailyDate, setDailyDate] = useState(getTodayDateKey());
  const [dailyData, setDailyData] = useState(null);
  const [weeklyData, setWeeklyData] = useState(null);
  const [monthlyData, setMonthlyData] = useState(null);
  const [insightsData, setInsightsData] = useState(null);
  const [teacherData, setTeacherData] = useState(null);

  // Low-attendance monitor state
  const [lowBand, setLowBand] = useState('below');
  const [lowPage, setLowPage] = useState(1);
  const [lowData, setLowData] = useState(null);

  // Report state
  const [reportType, setReportType] = useState('institute');
  const [reportPage, setReportPage] = useState(1);
  const [reportData, setReportData] = useState(null);
  const [exporting, setExporting] = useState(false);

  // Student inspection modal (for Owner/Admin/Teacher)
  const [inspectStudentId, setInspectStudentId] = useState(null);
  const [inspectStudentData, setInspectStudentData] = useState(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Student / Parent portal state
  const [portalMonth, setPortalMonth] = useState(getCurrentMonthKey());
  const [studentPortalData, setStudentPortalData] = useState(null);
  const [parentChildrenData, setParentChildrenData] = useState(null);
  const [selectedChildId, setSelectedChildId] = useState('');

  const loadCatalogs = useCallback(async () => {
    if (!isStaff) return;
    try {
      const [sessRes, batchRes, subRes, branchRes, tutorRes] = await Promise.all([
        listAcademicSessions({ limit: 50 }).catch(() => ({ academicSessions: [] })),
        listBatches({ limit: 100 }).catch(() => ({ batches: [] })),
        listSubjects({ limit: 100 }).catch(() => ({ subjects: [] })),
        isAdmin ? listBranches({ limit: 50 }).catch(() => ({ branches: [] })) : Promise.resolve({ branches: [] }),
        isAdmin ? listTutors({ limit: 100 }).catch(() => ({ tutors: [] })) : Promise.resolve({ tutors: [] }),
      ]);
      setAcademicSessions(sessRes.academicSessions || sessRes.sessions || []);
      setBatches(batchRes.batches || []);
      setSubjects(subRes.subjects || []);
      setBranches(branchRes.branches || []);
      setTutors(tutorRes.tutors || []);
    } catch {
      // Non-fatal catalog error
    }
  }, [isAdmin, isStaff]);

  const loadStaffAnalytics = useCallback(
    async (filterOverride = filters) => {
      if (!isStaff) return;
      try {
        setRefreshing(true);
        setErrorState(null);
        const query = {
          academicSessionId: filterOverride.academicSessionId || undefined,
          branchId: filterOverride.branchId || undefined,
          batchId: filterOverride.batchId || undefined,
          subjectId: filterOverride.subjectId || undefined,
          teacherId: filterOverride.teacherId || undefined,
          month: filterOverride.month || undefined,
          startDate: filterOverride.startDate || undefined,
          endDate: filterOverride.endDate || undefined,
          lowAttendanceThreshold: filterOverride.lowAttendanceThreshold || 75,
        };

        const tasks = [
          getInsightsDataSafe(query),
          getLowAttendanceAnalytics({ ...query, band: lowBand, page: lowPage, limit: 15 }),
          getAttendanceAnalyticsReports({ ...query, reportType, page: reportPage, limit: 20 }),
        ];

        if (isAdmin) {
          tasks.push(
            getAnalyticsOverview(query),
            getBatchComparisonAnalytics({ ...query, limit: 20 }),
            getSubjectAnalytics(query),
            getDailyAnalytics({ ...query, date: dailyDate }),
            getWeeklyAnalytics(query),
            getMonthlyAnalytics(query)
          );
        } else if (isTeacher) {
          tasks.push(getMyTeacherAnalytics(query));
        }

        const results = await Promise.all(tasks);
        setInsightsData(results[0]);
        setLowData(results[1]);
        setReportData(results[2]);

        if (isAdmin) {
          setOverviewData(results[3]);
          setBatchCompData(results[4]);
          setSubjectData(results[5]);
          setDailyData(results[6]);
          setWeeklyData(results[7]);
          setMonthlyData(results[8]);
        } else if (isTeacher) {
          setTeacherData(results[3]);
        }
      } catch (err) {
        setErrorState(describeError(err));
      } finally {
        setRefreshing(false);
        setLoading(false);
      }
    },
    [dailyDate, filters, isAdmin, isStaff, isTeacher, lowBand, lowPage, reportPage, reportType]
  );

  const getInsightsDataSafe = async (query) => {
    try {
      return await getAttendanceInsights(query);
    } catch {
      return { insights: [] };
    }
  };

  const loadRolePortal = useCallback(async () => {
    if (isStaff) return;
    try {
      setRefreshing(true);
      setErrorState(null);
      if (role === 'student') {
        const res = await getMyStudentAnalytics({ month: portalMonth || undefined });
        setStudentPortalData(res);
      } else if (role === 'parent') {
        const res = await getMyParentChildrenAnalytics({ month: portalMonth || undefined });
        setParentChildrenData(res);
        if (res.children?.length && !selectedChildId) {
          setSelectedChildId(res.children[0].student.id);
        }
      }
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, [isStaff, portalMonth, role, selectedChildId]);

  useEffect(() => {
    loadCatalogs();
  }, [loadCatalogs]);

  useEffect(() => {
    if (isStaff) loadStaffAnalytics();
    else loadRolePortal();
  }, [isStaff, loadRolePortal, loadStaffAnalytics]);

  const handleInspectStudent = async (studentId) => {
    try {
      setInspectStudentId(studentId);
      setInspectLoading(true);
      const data = await getStudentAnalyticsById(studentId, {
        month: filters.month || undefined,
        startDate: filters.startDate || undefined,
        endDate: filters.endDate || undefined,
        lowAttendanceThreshold: filters.lowAttendanceThreshold || 75,
      });
      setInspectStudentData(data);
    } catch (err) {
      addToast({ variant: 'error', title: 'Could not load student analytics', description: describeError(err)?.message });
      setInspectStudentId(null);
    } finally {
      setInspectLoading(false);
    }
  };

  const handleFetchExportRows = async (type) => {
    try {
      setExporting(true);
      const res = await getAttendanceAnalyticsReports({
        academicSessionId: filters.academicSessionId || undefined,
        branchId: filters.branchId || undefined,
        batchId: filters.batchId || undefined,
        subjectId: filters.subjectId || undefined,
        teacherId: filters.teacherId || undefined,
        month: filters.month || undefined,
        startDate: filters.startDate || undefined,
        endDate: filters.endDate || undefined,
        lowAttendanceThreshold: filters.lowAttendanceThreshold || 75,
        reportType: type,
        exportMode: 'export',
        limit: 500,
      });
      return res.rows || [];
    } catch (err) {
      addToast({ variant: 'error', title: 'Export failed', description: describeError(err)?.message });
      return null;
    } finally {
      setExporting(false);
    }
  };

  const renderAdminTabs = () => {
    const ovSummary = overviewData?.summary || {};
    const threshold = overviewData?.policy?.lowThreshold ?? filters.lowAttendanceThreshold ?? 75;

    return (
      <div className="space-y-6">
        <AttendanceAnalyticsFilters
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters(INITIAL_FILTERS)}
          onRefresh={() => loadStaffAnalytics(filters)}
          loading={refreshing}
          academicSessions={academicSessions}
          branches={branches}
          batches={batches}
          subjects={subjects}
          tutors={tutors}
          showStaffFilters
          showThreshold
        />

        <Tabs items={ADMIN_TABS} activeId={activeTab} onChange={setActiveTab} label="Attendance analytics views" />

        {activeTab === 'overview' && (
          <div id={tabPanelId('overview')} role="tabpanel" aria-labelledby={tabId('overview')} className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <AttendanceKpiCard title="Active Students" value={ovSummary.totalActiveStudents ?? 0} subtitle={`${ovSummary.totalActiveBatches ?? 0} active batches`} icon={Users} tone="primary" />
              <AttendanceKpiCard
                title="Average Attendance"
                value={formatAttendancePercentage(ovSummary.averageAttendancePercentage)}
                subtitle={`${ovSummary.attendedCount ?? 0} attended / ${ovSummary.markedCount ?? 0} marked`}
                icon={Percent}
                tone={ovSummary.averageAttendancePercentage !== null && ovSummary.averageAttendancePercentage < threshold ? 'rose' : 'emerald'}
              />
              <AttendanceKpiCard title="Conducted Sessions" value={ovSummary.conductedSessions ?? 0} subtitle={`${ovSummary.finalizedSessions ?? 0} finalized`} icon={CalendarDays} tone="slate" />
              <AttendanceKpiCard title="Present / Absent" value={`${ovSummary.presentCount ?? 0} / ${ovSummary.absentCount ?? 0}`} subtitle={`Late ${ovSummary.lateCount ?? 0} · Leave ${ovSummary.leaveCount ?? 0}`} icon={Activity} tone="emerald" />
              <AttendanceKpiCard title="Below Threshold" value={ovSummary.belowThresholdStudentsCount ?? 0} subtitle={`Target ${threshold}%`} icon={AlertTriangle} tone={ovSummary.belowThresholdStudentsCount > 0 ? 'rose' : 'emerald'} />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <AttendanceTrendChart
                title="Daily Attendance Trend"
                subtitle="Ordered chronological trend excluding future and cancelled sessions"
                data={overviewData?.dailyTrend || []}
                xKey="dateKey"
                threshold={threshold}
              />
              <AttendanceTrendChart
                title="Monthly Attendance Trend"
                subtitle="Monthly attendance rate progression"
                data={overviewData?.monthlyTrend || []}
                xKey="monthKey"
                threshold={threshold}
              />
            </div>

            <AttendanceDistributionChart
              distribution={overviewData?.statusDistribution || []}
              trendRows={overviewData?.monthlyTrend?.length ? overviewData.monthlyTrend : overviewData?.dailyTrend || []}
              xKey={overviewData?.monthlyTrend?.length ? 'monthKey' : 'dateKey'}
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <Card.Header>
                  <h2 className="text-base font-semibold text-slate-900">Best-Performing Batches</h2>
                </Card.Header>
                <Card.Body>
                  {(overviewData?.bestBatches || []).length === 0 ? (
                    <EmptyState headingLevel={3} title="No scored batches" description="Batches appear after attendance marking." />
                  ) : (
                    <div className="space-y-2">
                      {overviewData.bestBatches.map((b) => (
                        <div key={b.batchId} className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2 text-sm">
                          <span className="font-medium text-slate-900">{b.batch ? `${b.batch.name} (${b.batch.batchCode})` : b.batchId}</span>
                          <span className="font-semibold text-emerald-700">{formatAttendancePercentage(b.averageAttendancePercentage)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card.Body>
              </Card>

              <Card>
                <Card.Header>
                  <h2 className="text-base font-semibold text-slate-900">Lowest-Attendance Batches</h2>
                </Card.Header>
                <Card.Body>
                  {(overviewData?.lowestBatches || []).length === 0 ? (
                    <EmptyState headingLevel={3} title="No scored batches" description="Batches appear after attendance marking." />
                  ) : (
                    <div className="space-y-2">
                      {overviewData.lowestBatches.map((b) => (
                        <div key={b.batchId} className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2 text-sm">
                          <span className="font-medium text-slate-900">{b.batch ? `${b.batch.name} (${b.batch.batchCode})` : b.batchId}</span>
                          <span className="font-semibold text-rose-700">{formatAttendancePercentage(b.averageAttendancePercentage)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card.Body>
              </Card>
            </div>

            <AttendanceInsightCard insights={insightsData?.insights || overviewData?.insights || []} />
          </div>
        )}

        {activeTab === 'batches' && (
          <div id={tabPanelId('batches')} role="tabpanel" aria-labelledby={tabId('batches')} className="space-y-6">
            {subjectData?.coverage?.dependencyNote && (
              <Alert variant="info" title="Subject Coverage Basis">
                {subjectData.coverage.dependencyNote}
              </Alert>
            )}

            <BatchComparisonChart
              batches={batchCompData?.batches || []}
              subjects={subjectData?.subjects || []}
            />

            <Card>
              <Card.Header className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Batch Comparison Details</h2>
                  <p className="text-xs text-slate-500">
                    Comparison Basis: {batchCompData?.comparisonBasis?.academicSession?.name || 'All Academic Sessions'} · {batchCompData?.comparisonBasis?.periodLabel || 'Current window'}
                  </p>
                </div>
                <Layers className="h-4 w-4 text-slate-400" />
              </Card.Header>
              <Card.Body>
                {(batchCompData?.batches || []).length === 0 ? (
                  <EmptyState headingLevel={3} title="No batch records" description="Batches will appear once attendance is marked." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Batch</th>
                          <th className="px-3 py-2">Enrolled</th>
                          <th className="px-3 py-2">Sessions</th>
                          <th className="px-3 py-2">Avg Attendance</th>
                          <th className="px-3 py-2">Absent %</th>
                          <th className="px-3 py-2">Trend</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {batchCompData.batches.map((b) => (
                          <tr key={b.batchId}>
                            <td className="px-3 py-2 font-medium text-slate-900">{b.batch ? `${b.batch.name} (${b.batch.batchCode})` : b.batchId}</td>
                            <td className="px-3 py-2 text-slate-700">{b.studentCount}</td>
                            <td className="px-3 py-2 text-slate-700">{b.conductedSessions}</td>
                            <td className="px-3 py-2 font-semibold text-slate-900">{formatAttendancePercentage(b.averageAttendancePercentage)}</td>
                            <td className="px-3 py-2 text-rose-700">{formatAttendancePercentage(b.absencePercentage)}</td>
                            <td className="px-3 py-2 text-xs text-slate-600">
                              {b.trendDirection === 'up' ? `Up (+${b.trendDelta}%)` : b.trendDirection === 'down' ? `Down (${b.trendDelta}%)` : b.trendDirection}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card.Body>
            </Card>
          </div>
        )}

        {activeTab === 'periods' && (
          <div id={tabPanelId('periods')} role="tabpanel" aria-labelledby={tabId('periods')} className="space-y-6">
            <Card>
              <Card.Header className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Daily Snapshot</h2>
                  <p className="text-xs text-slate-500">Per-day classes conducted and present/absent breakdown</p>
                </div>
                <div className="w-48">
                  <Input label="Daily Date" type="date" value={dailyDate} onChange={(e) => setDailyDate(e.target.value)} />
                </div>
              </Card.Header>
              <Card.Body className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <AttendanceKpiCard title="Conducted" value={dailyData?.summary?.classesConductedToday ?? 0} />
                <AttendanceKpiCard title="Rate" value={formatAttendancePercentage(dailyData?.summary?.attendancePercentage)} />
                <AttendanceKpiCard title="Present" value={dailyData?.summary?.presentCount ?? 0} tone="emerald" />
                <AttendanceKpiCard title="Absent" value={dailyData?.summary?.absentCount ?? 0} tone="rose" />
                <AttendanceKpiCard title="Late / Leave" value={`${dailyData?.summary?.lateCount ?? 0} / ${dailyData?.summary?.leaveCount ?? 0}`} tone="amber" />
              </Card.Body>
            </Card>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <AttendanceKpiCard
                title="Week-over-Week Comparison"
                value={formatAttendancePercentage(weeklyData?.weekOverWeek?.currentWeek?.attendancePercentage)}
                subtitle={
                  weeklyData?.weekOverWeek?.previousWeek
                    ? `Previous: ${weeklyData.weekOverWeek.previousWeek.attendancePercentage ?? '—'}%`
                    : 'Need >= 2 weeks for delta'
                }
                delta={weeklyData?.weekOverWeek?.delta}
                direction={weeklyData?.weekOverWeek?.direction}
              />
              <AttendanceKpiCard
                title="Month-over-Month Comparison"
                value={formatAttendancePercentage(monthlyData?.monthOverMonth?.currentMonth?.attendancePercentage)}
                subtitle={
                  monthlyData?.monthOverMonth?.previousMonth
                    ? `Previous (${monthlyData.monthOverMonth.previousMonth.monthKey}): ${monthlyData.monthOverMonth.previousMonth.attendancePercentage ?? '—'}%`
                    : 'Need prior month data for delta'
                }
                delta={monthlyData?.monthOverMonth?.delta}
                direction={monthlyData?.monthOverMonth?.direction}
              />
            </div>

            <AttendanceTrendChart
              title="Weekly Attendance Trend"
              data={weeklyData?.weeklyTrend || []}
              xKey="weekKey"
              threshold={threshold}
            />
          </div>
        )}

        {activeTab === 'low' && (
          <div id={tabPanelId('low')} role="tabpanel" aria-labelledby={tabId('low')} className="space-y-6">
            <LowAttendanceTable
              data={lowData}
              band={lowBand}
              onBandChange={(b) => {
                setLowBand(b);
                setLowPage(1);
              }}
              onPageChange={setLowPage}
              onInspectStudent={handleInspectStudent}
              loading={inspectLoading}
            />
            <AttendanceInsightCard insights={insightsData?.insights || []} />
          </div>
        )}

        {activeTab === 'reports' && (
          <div id={tabPanelId('reports')} role="tabpanel" aria-labelledby={tabId('reports')}>
            <AttendanceReportExporter
              report={reportData}
              reportType={reportType}
              onReportTypeChange={(rt) => {
                setReportType(rt);
                setReportPage(1);
              }}
              onPageChange={setReportPage}
              onFetchAllForExport={handleFetchExportRows}
              loading={refreshing}
              exporting={exporting}
            />
          </div>
        )}
      </div>
    );
  };

  const renderTeacherView = () => (
    <div className="space-y-6">
      <AttendanceAnalyticsFilters
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
        onRefresh={() => loadStaffAnalytics(filters)}
        loading={refreshing}
        academicSessions={academicSessions}
        batches={batches}
        showStaffFilters={false}
        showThreshold
      />

      <Tabs items={TEACHER_TABS} activeId={activeTab} onChange={setActiveTab} label="Teacher analytics sections" />

      {activeTab === 'teacher' && (
        <div id={tabPanelId('teacher')} role="tabpanel" aria-labelledby={tabId('teacher')}>
          <TeacherAnalyticsPanel data={teacherData} />
        </div>
      )}

      {activeTab === 'low' && (
        <div id={tabPanelId('low')} role="tabpanel" aria-labelledby={tabId('low')} className="space-y-6">
          <LowAttendanceTable
            data={lowData}
            band={lowBand}
            onBandChange={(b) => {
              setLowBand(b);
              setLowPage(1);
            }}
            onPageChange={setLowPage}
            onInspectStudent={handleInspectStudent}
            loading={inspectLoading}
          />
          <AttendanceInsightCard insights={insightsData?.insights || []} />
        </div>
      )}

      {activeTab === 'reports' && (
        <div id={tabPanelId('reports')} role="tabpanel" aria-labelledby={tabId('reports')}>
          <AttendanceReportExporter
            report={reportData}
            reportType={reportType}
            onReportTypeChange={(rt) => {
              setReportType(rt);
              setReportPage(1);
            }}
            onPageChange={setReportPage}
            onFetchAllForExport={handleFetchExportRows}
            loading={refreshing}
            exporting={exporting}
          />
        </div>
      )}
    </div>
  );

  const renderStudentOrParentView = () => {
    if (role === 'student') {
      if (studentPortalData && studentPortalData.linked === false) {
        return (
          <EmptyState
            headingLevel={2}
            title="Student profile link pending"
            description="Your account must be linked to an admitted student profile before attendance analytics can display."
          />
        );
      }
      return (
        <div className="space-y-4">
          <div className="flex justify-end">
            <div className="w-48">
              <Input label="Month Filter" type="month" value={portalMonth} onChange={(e) => setPortalMonth(e.target.value)} />
            </div>
          </div>
          <StudentAttendanceAnalytics data={studentPortalData} monthKey={portalMonth} onMonthChange={setPortalMonth} titlePrefix="My Attendance" />
        </div>
      );
    }

    const children = parentChildrenData?.children || [];
    if (parentChildrenData && children.length === 0) {
      return (
        <EmptyState
          headingLevel={2}
          title="No linked children found"
          description="No active guardian-student links exist on your parent profile."
        />
      );
    }

    const activeChild = children.find((c) => c.student.id === selectedChildId) || children[0] || null;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          {children.length > 1 ? (
            <div className="w-full sm:w-72">
              <Select
                label="Select Child"
                value={activeChild?.student?.id || ''}
                onChange={(e) => setSelectedChildId(e.target.value)}
                options={children.map((c) => ({
                  value: c.student.id,
                  label: `${c.student.fullName} (${c.student.admissionNumber})`,
                }))}
              />
            </div>
          ) : (
            <div className="text-sm font-medium text-slate-700">
              {activeChild ? `${activeChild.student.fullName} (${activeChild.student.admissionNumber})` : ''}
            </div>
          )}
          <div className="w-48">
            <Input label="Month Filter" type="month" value={portalMonth} onChange={(e) => setPortalMonth(e.target.value)} />
          </div>
        </div>

        {activeChild?.enrolledBatches?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {activeChild.enrolledBatches.map((b) => (
              <span key={b.id} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                Batch: {b.name} ({b.batchCode})
              </span>
            ))}
          </div>
        )}

        <StudentAttendanceAnalytics
          data={activeChild}
          monthKey={portalMonth}
          onMonthChange={setPortalMonth}
          titlePrefix={activeChild?.student?.fullName || 'Child Attendance'}
        />
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageTitle
          title="Attendance Analytics & Insights"
          subtitle={
            isAdmin
              ? 'Institute and branch attendance KPIs, Recharts trend analysis, rule-based insights, threshold monitoring, and reports'
              : isTeacher
                ? 'Assigned batch completion rates, student attendance trends, frequent absences, and reporting'
                : 'Personal and child attendance insights, monthly calendars, and attendance history'
          }
        />

        {errorState && (
          <Alert variant="error" title={errorState.title || 'Unable to load attendance analytics'}>
            {errorState.message}
          </Alert>
        )}

        {loading ? (
          <Skeleton lines={8} />
        ) : isAdmin ? (
          renderAdminTabs()
        ) : isTeacher ? (
          renderTeacherView()
        ) : (
          renderStudentOrParentView()
        )}

        <Modal
          isOpen={Boolean(inspectStudentId)}
          onClose={() => {
            setInspectStudentId(null);
            setInspectStudentData(null);
          }}
          title={inspectStudentData?.student?.fullName || 'Student Attendance Analytics'}
          size="xl"
        >
          {inspectLoading ? (
            <Skeleton lines={6} />
          ) : (
            <div className="space-y-4">
              <StudentAttendanceAnalytics data={inspectStudentData} monthKey={filters.month || getCurrentMonthKey()} />
              <div className="flex justify-end">
                <Button type="button" variant="secondary" onClick={() => setInspectStudentId(null)}>
                  Close
                </Button>
              </div>
            </div>
          )}
        </Modal>
      </div>
    </DashboardLayout>
  );
};

export default AttendanceAnalyticsPage;
