// client/src/pages/attendance/AttendancePage.jsx
// /dashboard/attendance — Role-aware Attendance Management Workspace (Module 17).

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DashboardLayout } from '../../layouts';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, PageTitle } from '../../components/ui';
import { Input, Select } from '../../components/forms';
import { EmptyState, Skeleton } from '../../components/data-display';
import { Alert, useToast } from '../../components/feedback';
import Tabs, { tabId, tabPanelId } from '../../components/ui/Tabs';
import AttendanceStatusBadge from '../../components/attendance/AttendanceStatusBadge';
import AttendanceMarkingTable from '../../components/attendance/AttendanceMarkingTable';
import AttendanceAnalyticsPanel from '../../components/attendance/AttendanceAnalyticsPanel';
import AttendanceReportsPanel from '../../components/attendance/AttendanceReportsPanel';
import AttendanceStudentParentView from '../../components/attendance/AttendanceStudentParentView';
import {
  bulkMarkAttendance,
  createAttendanceSession,
  deleteAttendanceSession,
  describeError,
  exportAttendanceCsv,
  exportAttendancePdf,
  formatAttendancePercentage,
  getAttendanceAnalytics,
  getAttendanceReports,
  getAttendanceSession,
  getCurrentMonthKey,
  getMyParentChildrenAttendance,
  getMyStudentAttendance,
  getMyTeacherAttendance,
  getTodayDateKey,
  listAttendanceSessions,
  updateAttendanceSession,
} from '../../services/attendanceService';
import { listBatches } from '../../services/batchService';
import { listTutors } from '../../services/tutorService';
import { listSubjects } from '../../services/subjectService';
import { listAcademicSessions } from '../../services/academicSessionService';
import { listTimetables } from '../../services/timetableService';
import { listStudents } from '../../services/studentService';
import { useWorkspaceBrand } from '../../services/platformOperationsService';

const WORKSPACE_TABS = [
  { id: 'mark', label: 'Sessions & Marking' },
  { id: 'analytics', label: 'Analytics & Insights' },
  { id: 'reports', label: 'Reports & Export' },
];

export const AttendancePage = () => {
  const { user } = useAuth();
  const { data: brand } = useWorkspaceBrand();
  const { addToast } = useToast();
  const role = user?.role;
  const isAdmin = ['owner', 'admin'].includes(role);
  const isStaff = isAdmin || role === 'teacher';

  const [activeTab, setActiveTab] = useState('mark');
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);

  // Catalogs & Staff state
  const [batches, setBatches] = useState([]);
  const [tutors, setTutors] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [academicSessions, setAcademicSessions] = useState([]);
  const [timetables, setTimetables] = useState([]);
  const [students, setStudents] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [teacherData, setTeacherData] = useState(null);
  const [teacherDate, setTeacherDate] = useState(getTodayDateKey());

  // Selected session for marking/editing
  const [activeSessionData, setActiveSessionData] = useState(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Create session form state (admin)
  const [createForm, setCreateForm] = useState({
    batchId: '',
    attendanceDate: getTodayDateKey(),
    timetableEntryId: '',
    subjectId: '',
    teacherId: '',
    academicSessionId: '',
    lateCountsAsPresent: true,
    notes: '',
  });
  const [listFilterBatchId, setListFilterBatchId] = useState('');
  const [listFilterDate, setListFilterDate] = useState('');
  const [listFilterTeacherId, setListFilterTeacherId] = useState('');
  const [listFilterSubjectId, setListFilterSubjectId] = useState('');

  // Analytics & Reports state
  const [analyticsFilters, setAnalyticsFilters] = useState({
    batchId: '',
    academicSessionId: '',
    teacherId: '',
    subjectId: '',
    startDate: '',
    endDate: '',
    lowAttendanceThreshold: 75,
  });
  const [analyticsData, setAnalyticsData] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState(null);

  const [reportFilters, setReportFilters] = useState({
    batchId: '',
    academicSessionId: '',
    teacherId: '',
    subjectId: '',
    studentId: '',
    status: '',
    date: '',
    startDate: '',
    endDate: '',
    page: 1,
    limit: 25,
  });
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState(null);
  const [exporting, setExporting] = useState(false);

  // Student / Parent state
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey());
  const [studentViewData, setStudentViewData] = useState(null);
  const [overallStudentViewData, setOverallStudentViewData] = useState(null);
  const [parentChildren, setParentChildren] = useState([]);
  const [overallParentChildren, setOverallParentChildren] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState('');

  const availableBatchesForSelect = useMemo(() => {
    if (isAdmin) return batches;
    if (role === 'teacher' && teacherData?.assignedBatches) return teacherData.assignedBatches;
    return [];
  }, [isAdmin, role, batches, teacherData]);

  const batchTimetableSlots = useMemo(() => {
    if (!createForm.batchId) return [];
    return timetables.filter((t) => t.batchId === createForm.batchId && t.status === 'active');
  }, [timetables, createForm.batchId]);

  const openSessionEditor = useCallback(async (sessionId) => {
    try {
      setSessionLoading(true);
      const data = await getAttendanceSession(sessionId);
      setActiveSessionData(data);
    } catch (err) {
      addToast(describeError(err)?.message || 'Failed to open attendance session.', 'error');
    } finally {
      setSessionLoading(false);
    }
  }, [addToast]);

  const loadBaseWorkspace = useCallback(async () => {
    try {
      setLoading(true);
      setErrorState(null);

      if (isAdmin) {
        const [sessRes, batchRes, tutorRes, subjRes, acadRes, ttRes, stuRes] = await Promise.all([
          listAttendanceSessions({
            batchId: listFilterBatchId || undefined,
            date: listFilterDate || undefined,
            teacherId: listFilterTeacherId || undefined,
            subjectId: listFilterSubjectId || undefined,
            limit: 30,
          }),
          listBatches({ limit: 100 }).catch(() => ({ batches: [] })),
          listTutors({ limit: 100 }).catch(() => ({ tutors: [] })),
          listSubjects({ limit: 100 }).catch(() => ({ subjects: [] })),
          listAcademicSessions({ limit: 50 }).catch(() => ({ sessions: [] })),
          listTimetables({ limit: 200 }).catch(() => ({ timetables: [] })),
          listStudents({ status: 'active', limit: 50 }).catch(() => ({ students: [] })),
        ]);
        setSessions(sessRes.sessions || []);
        setBatches(batchRes.batches || []);
        setTutors(tutorRes.tutors || []);
        setSubjects(subjRes.subjects || []);
        setAcademicSessions(acadRes.sessions || []);
        setTimetables(ttRes.timetables || []);
        setStudents(stuRes.students || []);
      } else if (role === 'teacher') {
        const data = await getMyTeacherAttendance({ date: teacherDate });
        setTeacherData(data);
        setSessions(data.recentSessions || []);
      } else if (role === 'student') {
        const [monthlyRes, overallRes] = await Promise.all([
          getMyStudentAttendance({ month: monthKey }),
          getMyStudentAttendance(),
        ]);
        setStudentViewData(monthlyRes);
        setOverallStudentViewData(overallRes);
      } else if (role === 'parent') {
        const [monthlyRes, overallRes] = await Promise.all([
          getMyParentChildrenAttendance({ month: monthKey }),
          getMyParentChildrenAttendance(),
        ]);
        const children = monthlyRes.children || [];
        setParentChildren(children);
        setOverallParentChildren(overallRes.children || []);
        setSelectedChildId((prev) =>
          children.some((c) => c.student.id === prev) ? prev : (children[0]?.student.id || '')
        );
      }
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, role, listFilterBatchId, listFilterDate, listFilterTeacherId, listFilterSubjectId, teacherDate, monthKey]);

  const loadAnalytics = useCallback(async () => {
    if (!isStaff) return;
    try {
      setAnalyticsLoading(true);
      setAnalyticsError(null);
      const res = await getAttendanceAnalytics(analyticsFilters);
      setAnalyticsData(res);
    } catch (err) {
      setAnalyticsError(describeError(err));
    } finally {
      setAnalyticsLoading(false);
    }
  }, [isStaff, analyticsFilters]);

  const loadReports = useCallback(async (overrideFilters = null) => {
    if (!isStaff) return;
    try {
      setReportLoading(true);
      setReportError(null);
      const res = await getAttendanceReports(overrideFilters || reportFilters);
      setReportData(res);
    } catch (err) {
      setReportError(describeError(err));
    } finally {
      setReportLoading(false);
    }
  }, [isStaff, reportFilters]);

  useEffect(() => {
    loadBaseWorkspace();
  }, [loadBaseWorkspace]);

  useEffect(() => {
    if (!isStaff) return;
    if (activeTab === 'analytics') loadAnalytics();
    if (activeTab === 'reports') loadReports();
  }, [activeTab, isStaff, loadAnalytics, loadReports]);

  const handleAdminCreateSession = async (e) => {
    e.preventDefault();
    if (!createForm.batchId || !createForm.attendanceDate) {
      addToast('Select a batch and date first.', 'error');
      return;
    }
    try {
      setSaving(true);
      const payload = {
        batchId: createForm.batchId,
        attendanceDate: createForm.attendanceDate,
        timetableEntryId: createForm.timetableEntryId || null,
        subjectId: createForm.subjectId || null,
        teacherId: createForm.teacherId || null,
        academicSessionId: createForm.academicSessionId || null,
        lateCountsAsPresent: Boolean(createForm.lateCountsAsPresent),
        notes: createForm.notes || '',
      };
      const created = await createAttendanceSession(payload);
      addToast('Attendance session ready for marking.', 'success');
      await Promise.all([loadBaseWorkspace(), openSessionEditor(created.id)]);
    } catch (err) {
      addToast(describeError(err)?.message || 'Failed to create attendance session.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTeacherOpenOrStart = async ({ batchId, timetableEntryId = null, existingSession = null }) => {
    if (existingSession?.id) {
      await openSessionEditor(existingSession.id);
      return;
    }
    try {
      setSaving(true);
      const created = await createAttendanceSession({
        batchId,
        attendanceDate: teacherDate,
        timetableEntryId,
      });
      addToast('Session initialized for roll call.', 'success');
      await Promise.all([loadBaseWorkspace(), openSessionEditor(created.id)]);
    } catch (err) {
      addToast(describeError(err)?.message || 'Unable to start attendance session.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBulkRecords = async (payload) => {
    if (!activeSessionData?.session?.id) return;
    try {
      setSaving(true);
      await bulkMarkAttendance(activeSessionData.session.id, payload);
      addToast('Attendance saved successfully.', 'success');
      await Promise.all([
        openSessionEditor(activeSessionData.session.id),
        loadBaseWorkspace(),
      ]);
    } catch (err) {
      addToast(describeError(err)?.message || 'Could not save attendance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFinalize = async (nextStatus) => {
    if (!activeSessionData?.session?.id) return;
    try {
      setSaving(true);
      await updateAttendanceSession(activeSessionData.session.id, {
        sessionStatus: nextStatus,
        expectedUpdatedAt: activeSessionData.session.updatedAt,
      });
      addToast(`Session marked as ${nextStatus}.`, 'success');
      await Promise.all([
        openSessionEditor(activeSessionData.session.id),
        loadBaseWorkspace(),
      ]);
    } catch (err) {
      addToast(describeError(err)?.message || 'Failed to update session status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSession = async (sessionId) => {
    try {
      setSaving(true);
      await deleteAttendanceSession(sessionId);
      addToast('Attendance session removed.', 'success');
      setActiveSessionData(null);
      await loadBaseWorkspace();
    } catch (err) {
      addToast(describeError(err)?.message || 'Failed to delete session.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportReports = async (format) => {
    try {
      setExporting(true);
      const full = await getAttendanceReports({ ...reportFilters, page: 1, limit: 500 });
      const rows = full.records || [];
      if (format === 'pdf') {
        exportAttendancePdf({ title: `${brand?.displayName || 'DIKSHA'} Attendance Report`, summary: full.summary, rows });
      } else {
        exportAttendanceCsv(rows);
      }
      addToast(`Attendance ${format.toUpperCase()} downloaded (${rows.length} rows).`, 'success');
    } catch (err) {
      addToast(describeError(err)?.message || 'Failed to export report.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-7xl space-y-6">
        <PageTitle
          title="Attendance Management"
          subtitle={
            isAdmin
              ? 'Take daily or timetable attendance, monitor student participation rates, and export verified reports.'
              : role === 'teacher'
                ? 'Mark attendance for your assigned classes and track batch attendance health.'
                : role === 'parent'
                  ? 'Review your children’s session attendance, calendars, and summaries.'
                  : 'Inspect your attendance percentage, monthly calendar, and daily logs.'
          }
        />

        {errorState && (
          <Alert variant="error" title="Could not load attendance workspace">
            <p>{errorState.message}</p>
          </Alert>
        )}

        {loading && !activeSessionData ? (
          <div className="space-y-4">
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl" />
          </div>
        ) : !isStaff ? (
          <AttendanceStudentParentView
            role={role}
            studentData={studentViewData}
            overallStudentData={overallStudentViewData}
            parentChildren={parentChildren}
            overallParentChildren={overallParentChildren}
            selectedChildId={selectedChildId}
            onSelectChild={setSelectedChildId}
            monthKey={monthKey}
            onMonthChange={setMonthKey}
          />
        ) : (
          <div className="space-y-6">
            <Tabs
              idPrefix="attendance-workspace"
              label="Attendance Workspace Sections"
              tabs={WORKSPACE_TABS}
              value={activeTab}
              onChange={setActiveTab}
            />

            {activeTab === 'mark' && (
              <div
                role="tabpanel"
                id={tabPanelId('attendance-workspace', 'mark')}
                aria-labelledby={tabId('attendance-workspace', 'mark')}
                className="space-y-6"
              >
                {/* Teacher Today's Timetable & Assigned Batches */}
                {role === 'teacher' && (
                  <div className="space-y-4">
                    {!teacherData?.linked ? (
                      <EmptyState
                        headingLevel={3}
                        title="Teacher profile not linked"
                        description="Your login account is not yet linked to an active Tutor profile with batch assignments."
                      />
                    ) : (
                      <>
                        <Card>
                          <Card.Header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <h2 className="text-base font-semibold text-slate-900">
                                Classes &amp; Attendance Tasks — {teacherData.dateKey} ({teacherData.dayOfWeek})
                              </h2>
                              <p className="text-xs text-slate-500">
                                Start or update roll call for your timetable classes or assigned batches.
                              </p>
                            </div>
                            <div className="w-full sm:w-48">
                              <Input
                                aria-label="Target Date"
                                type="date"
                                value={teacherDate}
                                onChange={(e) => setTeacherDate(e.target.value)}
                              />
                            </div>
                          </Card.Header>
                          <Card.Body className="space-y-4">
                            {teacherData.todayTasks?.length > 0 && (
                              <div className="space-y-2">
                                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  Timetable Slots Today
                                </h3>
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                                  {teacherData.todayTasks.map((task) => (
                                    <div key={task.timetableEntryId} className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
                                      <div className="space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-sm font-semibold text-slate-900">
                                            {task.batch?.name || 'Batch'}
                                          </span>
                                          <AttendanceStatusBadge status={task.status} />
                                        </div>
                                        <p className="text-xs text-slate-600">
                                          {task.startTime}–{task.endTime}
                                          {task.room ? ` · Room ${task.room}` : ''}
                                          {task.title ? ` · ${task.title}` : ''}
                                        </p>
                                        <p className="text-xs text-slate-500">{task.rosterCount} enrolled student(s)</p>
                                      </div>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={task.existingSession ? 'secondary' : 'primary'}
                                        disabled={saving}
                                        onClick={() => handleTeacherOpenOrStart(task)}
                                      >
                                        {task.existingSession ? 'View / Edit Attendance' : 'Take Attendance'}
                                      </Button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="space-y-2">
                              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                Assigned Batches — Daily Sessions ({teacherData.assignedBatches?.length || 0})
                              </h3>
                              {!teacherData.assignedBatches?.length ? (
                                <p className="text-sm text-slate-500">No batches are assigned to your profile yet.</p>
                              ) : (
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                                  {teacherData.assignedBatches.map((b) => (
                                    <div key={b.id} className="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3">
                                      <div>
                                        <p className="text-sm font-semibold text-slate-900">
                                          {b.name} ({b.batchCode})
                                        </p>
                                        <p className="text-xs text-slate-500">{b.rosterCount} enrolled student(s)</p>
                                      </div>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={b.dailySession ? 'secondary' : 'primary'}
                                        disabled={saving}
                                        onClick={() =>
                                          handleTeacherOpenOrStart({
                                            batchId: b.id,
                                            existingSession: b.dailySession,
                                          })
                                        }
                                      >
                                        {b.dailySession ? 'Open Session' : 'Start Daily Roll Call'}
                                      </Button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </Card.Body>
                        </Card>
                      </>
                    )}
                  </div>
                )}

                {/* Admin Create Session Bar */}
                {isAdmin && (
                  <Card>
                    <Card.Header>
                      <h2 className="text-base font-semibold text-slate-900">Create Attendance Session</h2>
                    </Card.Header>
                    <Card.Body>
                      <form onSubmit={handleAdminCreateSession} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
                        <Select
                          label="Batch"
                          required
                          value={createForm.batchId}
                          onChange={(e) => setCreateForm((p) => ({ ...p, batchId: e.target.value, timetableEntryId: '' }))}
                          options={[
                            { value: '', label: 'Select batch...' },
                            ...batches.map((b) => ({ value: b.id, label: `${b.name} (${b.batchCode})` })),
                          ]}
                        />
                        <Input
                          label="Attendance Date"
                          type="date"
                          required
                          value={createForm.attendanceDate}
                          onChange={(e) => setCreateForm((p) => ({ ...p, attendanceDate: e.target.value }))}
                        />
                        <Select
                          label="Timetable Slot (Optional)"
                          value={createForm.timetableEntryId}
                          onChange={(e) => setCreateForm((p) => ({ ...p, timetableEntryId: e.target.value }))}
                          options={[
                            { value: '', label: 'Daily Batch Session' },
                            ...batchTimetableSlots.map((slot) => ({
                              value: slot.id,
                              label: `${slot.dayOfWeek} ${slot.startTime}-${slot.endTime} ${slot.subject?.name || slot.title || ''}`,
                            })),
                          ]}
                        />
                        <Select
                          label="Subject (Optional)"
                          value={createForm.subjectId}
                          onChange={(e) => setCreateForm((p) => ({ ...p, subjectId: e.target.value }))}
                          options={[
                            { value: '', label: 'Default / Any Subject' },
                            ...subjects.map((s) => ({ value: s.id, label: `${s.name} (${s.subjectCode})` })),
                          ]}
                        />
                        <Select
                          label="Teacher (Optional)"
                          value={createForm.teacherId}
                          onChange={(e) => setCreateForm((p) => ({ ...p, teacherId: e.target.value }))}
                          options={[
                            { value: '', label: 'Default / Unspecified' },
                            ...tutors.map((t) => ({ value: t.id, label: t.fullName })),
                          ]}
                        />
                        <Select
                          label="Academic Session (Optional)"
                          value={createForm.academicSessionId}
                          onChange={(e) => setCreateForm((p) => ({ ...p, academicSessionId: e.target.value }))}
                          options={[
                            { value: '', label: 'Default Session' },
                            ...academicSessions.map((s) => ({ value: s.id, label: `${s.name} (${s.sessionCode})` })),
                          ]}
                        />
                        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 pb-2">
                          <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                            checked={createForm.lateCountsAsPresent}
                            onChange={(e) => setCreateForm((p) => ({ ...p, lateCountsAsPresent: e.target.checked }))}
                          />
                          Count Late as Attended
                        </label>
                        <Button type="submit" variant="primary" disabled={saving}>
                          {saving ? 'Creating...' : 'Create & Open Marking'}
                        </Button>
                      </form>
                    </Card.Body>
                  </Card>
                )}

                {/* Active Marking Editor */}
                {sessionLoading ? (
                  <Skeleton className="h-64 w-full rounded-xl" />
                ) : activeSessionData?.session ? (
                  <AttendanceMarkingTable
                    session={activeSessionData.session}
                    auditEvents={activeSessionData.auditEvents || []}
                    saving={saving}
                    onSaveBulk={handleSaveBulkRecords}
                    onToggleFinalize={handleToggleFinalize}
                    onDeleteSession={handleDeleteSession}
                    canDelete={isAdmin}
                    canMarkAllAbsent={isStaff}
                  />
                ) : null}

                {/* Recent / Existing Attendance Sessions */}
                <Card>
                  <Card.Header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-base font-semibold text-slate-900">
                      Recent Attendance Sessions ({sessions.length})
                    </h2>
                    {isAdmin && (
                      <div className="flex flex-wrap gap-2">
                        <Select
                          aria-label="Filter sessions by batch"
                          value={listFilterBatchId}
                          onChange={(e) => setListFilterBatchId(e.target.value)}
                          options={[
                            { value: '', label: 'All Batches' },
                            ...batches.map((b) => ({ value: b.id, label: `${b.name} (${b.batchCode})` })),
                          ]}
                        />
                        <Input
                          aria-label="Filter sessions by date"
                          type="date"
                          value={listFilterDate}
                          onChange={(e) => setListFilterDate(e.target.value)}
                        />
                        {tutors.length > 0 && (
                          <Select
                            aria-label="Filter sessions by teacher"
                            value={listFilterTeacherId}
                            onChange={(e) => setListFilterTeacherId(e.target.value)}
                            options={[
                              { value: '', label: 'All Teachers' },
                              ...tutors.map((t) => ({ value: t.id, label: t.fullName })),
                            ]}
                          />
                        )}
                        {subjects.length > 0 && (
                          <Select
                            aria-label="Filter sessions by subject"
                            value={listFilterSubjectId}
                            onChange={(e) => setListFilterSubjectId(e.target.value)}
                            options={[
                              { value: '', label: 'All Subjects' },
                              ...subjects.map((s) => ({ value: s.id, label: s.name })),
                            ]}
                          />
                        )}
                      </div>
                    )}
                  </Card.Header>
                  <Card.Body>
                    {sessions.length === 0 ? (
                      <EmptyState
                        headingLevel={4}
                        title="No attendance sessions yet"
                        description="Create a session above to begin recording attendance."
                      />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-slate-200 text-sm">
                          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                            <tr>
                              <th className="px-4 py-2.5">Date</th>
                              <th className="px-4 py-2.5">Batch</th>
                              <th className="px-4 py-2.5">Slot / Subject</th>
                              <th className="px-4 py-2.5">Summary</th>
                              <th className="px-4 py-2.5">Status</th>
                              <th className="px-4 py-2.5 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {sessions.map((s) => (
                              <tr key={s.id} className={activeSessionData?.session?.id === s.id ? 'bg-primary-50/40' : ''}>
                                <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{s.dateKey}</td>
                                <td className="px-4 py-2.5 font-medium text-slate-900">
                                  {s.batch ? `${s.batch.name} (${s.batch.batchCode})` : s.batchId}
                                </td>
                                <td className="px-4 py-2.5 text-xs text-slate-600">
                                  {s.timetableEntry ? `${s.timetableEntry.startTime}–${s.timetableEntry.endTime}` : 'Daily'}
                                  {s.subject ? ` · ${s.subject.name}` : ''}
                                </td>
                                <td className="px-4 py-2.5 text-xs text-slate-600">
                                  P {s.summary?.presentCount ?? 0} · A {s.summary?.absentCount ?? 0} · L {s.summary?.lateCount ?? 0} ·{' '}
                                  <span className="font-semibold text-slate-900">
                                    {formatAttendancePercentage(s.summary?.attendancePercentage)}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5"><AttendanceStatusBadge status={s.sessionStatus} /></td>
                                <td className="px-4 py-2.5 text-right">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={activeSessionData?.session?.id === s.id ? 'primary' : 'secondary'}
                                    onClick={() => openSessionEditor(s.id)}
                                  >
                                    {activeSessionData?.session?.id === s.id ? 'Editing' : 'Mark / Inspect'}
                                  </Button>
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

            {activeTab === 'analytics' && (
              <div
                role="tabpanel"
                id={tabPanelId('attendance-workspace', 'analytics')}
                aria-labelledby={tabId('attendance-workspace', 'analytics')}
              >
                <AttendanceAnalyticsPanel
                  analytics={analyticsData}
                  loading={analyticsLoading}
                  error={analyticsError}
                  filters={analyticsFilters}
                  batches={availableBatchesForSelect}
                  academicSessions={isAdmin ? academicSessions : []}
                  tutors={isAdmin ? tutors : []}
                  subjects={isAdmin ? subjects : []}
                  onFilterChange={setAnalyticsFilters}
                  onRefresh={loadAnalytics}
                />
              </div>
            )}

            {activeTab === 'reports' && (
              <div
                role="tabpanel"
                id={tabPanelId('attendance-workspace', 'reports')}
                aria-labelledby={tabId('attendance-workspace', 'reports')}
              >
                <AttendanceReportsPanel
                  report={reportData}
                  loading={reportLoading}
                  error={reportError}
                  filters={reportFilters}
                  batches={availableBatchesForSelect}
                  academicSessions={isAdmin ? academicSessions : []}
                  tutors={isAdmin ? tutors : []}
                  subjects={isAdmin ? subjects : []}
                  students={isAdmin ? students : []}
                  onFilterChange={setReportFilters}
                  onApply={() => {
                    const resetPage = { ...reportFilters, page: 1 };
                    setReportFilters(resetPage);
                    loadReports(resetPage);
                  }}
                  onPageChange={(nextPage) => {
                    const updated = { ...reportFilters, page: nextPage };
                    setReportFilters(updated);
                    loadReports(updated);
                  }}
                  onExportAllCsv={() => handleExportReports('csv')}
                  onExportPdf={() => handleExportReports('pdf')}
                  exporting={exporting}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default AttendancePage;
