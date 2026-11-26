// client/src/components/attendance/AttendanceAnalyticsPanel.jsx
import React, { useState } from 'react';
import { Button, Card } from '../ui';
import { Input, Select } from '../forms';
import { EmptyState, ProgressBar, Skeleton } from '../data-display';
import { Alert, Modal } from '../feedback';
import AttendanceSummaryCards from './AttendanceSummaryCards';
import AttendanceCalendar from './AttendanceCalendar';
import {
  formatAttendancePercentage,
  getBatchAttendance,
  getCurrentMonthKey,
  getStudentAttendance,
  describeError,
} from '../../services/attendanceService';

export const AttendanceAnalyticsPanel = ({
  analytics,
  loading,
  error,
  filters,
  batches = [],
  academicSessions = [],
  tutors = [],
  subjects = [],
  onFilterChange,
  onRefresh,
}) => {
  const [inspectingStudent, setInspectingStudent] = useState(null);
  const [studentDetail, setStudentDetail] = useState(null);
  const [studentMonth, setStudentMonth] = useState(getCurrentMonthKey());
  const [studentLoading, setStudentLoading] = useState(false);

  const [inspectingBatch, setInspectingBatch] = useState(null);
  const [batchDetail, setBatchDetail] = useState(null);
  const [batchLoading, setBatchLoading] = useState(false);

  const openBatchModal = async (batchId) => {
    try {
      setInspectingBatch(batchId);
      setBatchLoading(true);
      const data = await getBatchAttendance(batchId, {
        startDate: filters.startDate || undefined,
        endDate: filters.endDate || undefined,
      });
      setBatchDetail(data);
    } catch (err) {
      setBatchDetail({ error: describeError(err)?.message || 'Failed to load batch attendance summary.' });
    } finally {
      setBatchLoading(false);
    }
  };

  const openStudentModal = async (studentId, month = studentMonth) => {
    try {
      setInspectingStudent(studentId);
      setStudentLoading(true);
      const data = await getStudentAttendance(studentId, { month });
      setStudentDetail(data);
    } catch (err) {
      setStudentDetail({ error: describeError(err)?.message || 'Failed to load student calendar.' });
    } finally {
      setStudentLoading(false);
    }
  };

  const handleMonthChange = (nextMonth) => {
    setStudentMonth(nextMonth);
    if (inspectingStudent) {
      openStudentModal(inspectingStudent, nextMonth);
    }
  };

  return (
    <div className="space-y-6">
      {/* Analytics Filters */}
      <Card>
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
          <Input
            label="From Date"
            type="date"
            value={filters.startDate}
            onChange={(e) => onFilterChange({ ...filters, startDate: e.target.value })}
          />
          <Input
            label="To Date"
            type="date"
            value={filters.endDate}
            onChange={(e) => onFilterChange({ ...filters, endDate: e.target.value })}
          />
          <Input
            label="Low Attendance Threshold (%)"
            type="number"
            min="0"
            max="100"
            value={filters.lowAttendanceThreshold}
            onChange={(e) => onFilterChange({ ...filters, lowAttendanceThreshold: e.target.value })}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="primary" onClick={onRefresh} disabled={loading}>
              Apply Filters
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={() =>
                onFilterChange({
                  batchId: '',
                  academicSessionId: '',
                  teacherId: '',
                  subjectId: '',
                  startDate: '',
                  endDate: '',
                  lowAttendanceThreshold: 75,
                })
              }
            >
              Reset
            </Button>
          </div>
        </Card.Body>
      </Card>

      {error && <Alert variant="error" title="Analytics unavailable">{error.message}</Alert>}

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
      ) : !analytics ? null : (
        <>
          <AttendanceSummaryCards summary={analytics.summary} />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 rounded-xl border border-slate-200 bg-white p-4 text-center">
            <div>
              <p className="text-[11px] font-semibold uppercase text-slate-500">Enrolled Students</p>
              <p className="text-lg font-bold text-slate-900">{analytics.totalEnrolledStudents ?? 0}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-slate-500">Marked Students</p>
              <p className="text-lg font-bold text-slate-900">{analytics.totalMarkedStudents ?? 0}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-slate-500">Finalized Sessions</p>
              <p className="text-lg font-bold text-emerald-700">{analytics.summary?.finalizedSessions ?? 0}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-slate-500">Marked Sessions</p>
              <p className="text-lg font-bold text-primary-700">{analytics.summary?.markedSessions ?? 0}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-slate-500">Draft Sessions</p>
              <p className="text-lg font-bold text-amber-700">{analytics.summary?.draftSessions ?? 0}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Batch Attendance Breakdown */}
            <Card>
              <Card.Header>
                <h3 className="text-base font-semibold text-slate-900">Batch-Wise Attendance Rate</h3>
              </Card.Header>
              <Card.Body className="space-y-4">
                {!analytics.batchSummaries?.length ? (
                  <EmptyState
                    headingLevel={4}
                    title="No sessions in range"
                    description="Create or mark attendance sessions to view batch analytics."
                  />
                ) : (
                  analytics.batchSummaries.map((b) => {
                    const pct = b.attendancePercentage;
                    const color = pct === null ? 'primary' : pct >= 75 ? 'success' : pct >= 60 ? 'warning' : 'danger';
                    return (
                      <div key={b.batchId} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-800">
                            {b.batch?.name || 'Batch'} ({b.batch?.batchCode || ''})
                            {typeof b.enrolledStudents === 'number' ? ` · ${b.enrolledStudents} enrolled` : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-slate-600">
                              {formatAttendancePercentage(pct)} · {b.totalSessions} session(s)
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => openBatchModal(b.batchId)}
                            >
                              Roster
                            </Button>
                          </div>
                        </div>
                        <ProgressBar value={pct ?? 0} max={100} color={color} />
                      </div>
                    );
                  })
                )}
              </Card.Body>
            </Card>

            {/* Daily Trend */}
            <Card>
              <Card.Header>
                <h3 className="text-base font-semibold text-slate-900">Daily Attendance Trend</h3>
              </Card.Header>
              <Card.Body className="space-y-3">
                {!analytics.dailyTrend?.length ? (
                  <EmptyState
                    headingLevel={4}
                    title="No daily trend data"
                    description="Marked attendance sessions across dates will plot here."
                  />
                ) : (
                  analytics.dailyTrend.slice(-14).map((d) => {
                    const pct = d.attendancePercentage ?? 0;
                    const color = d.attendancePercentage === null ? 'primary' : pct >= 75 ? 'success' : pct >= 60 ? 'warning' : 'danger';
                    return (
                      <div key={d.dateKey} className="grid grid-cols-[95px_1fr_54px] items-center gap-3 text-xs">
                        <span className="font-mono text-slate-600">{d.dateKey}</span>
                        <ProgressBar value={pct} max={100} color={color} />
                        <span className="text-right font-semibold text-slate-800">
                          {formatAttendancePercentage(d.attendancePercentage)}
                        </span>
                      </div>
                    );
                  })
                )}
              </Card.Body>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Weekly & Monthly Trends */}
            <Card>
              <Card.Header>
                <h3 className="text-base font-semibold text-slate-900">Weekly & Monthly Trends</h3>
              </Card.Header>
              <Card.Body className="space-y-4">
                {analytics.monthlyTrend?.length > 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase text-slate-500">Monthly Rollup</p>
                    {analytics.monthlyTrend.map((m) => (
                      <div key={m.monthKey} className="grid grid-cols-[80px_1fr_54px] items-center gap-3 text-xs">
                        <span className="font-mono text-slate-600">{m.monthKey}</span>
                        <ProgressBar value={m.attendancePercentage ?? 0} max={100} color="primary" />
                        <span className="text-right font-semibold text-slate-800">
                          {formatAttendancePercentage(m.attendancePercentage)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
                {analytics.weeklyTrend?.length > 0 ? (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <p className="text-xs font-semibold uppercase text-slate-500">Recent Weeks</p>
                    {analytics.weeklyTrend.slice(-8).map((w) => (
                      <div key={w.weekKey} className="grid grid-cols-[80px_1fr_54px] items-center gap-3 text-xs">
                        <span className="font-mono text-slate-600">{w.weekKey}</span>
                        <ProgressBar value={w.attendancePercentage ?? 0} max={100} color="success" />
                        <span className="text-right font-semibold text-slate-800">
                          {formatAttendancePercentage(w.attendancePercentage)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No weekly or monthly trends available yet.</p>
                )}
              </Card.Body>
            </Card>

            {/* Absence Trends */}
            <Card>
              <Card.Header>
                <h3 className="text-base font-semibold text-slate-900">Absence & Leave Distribution</h3>
              </Card.Header>
              <Card.Body>
                {!analytics.absenceTrends?.length ? (
                  <p className="text-sm text-slate-500">No absences or leaves recorded in this filter window.</p>
                ) : (
                  <div className="space-y-2">
                    {analytics.absenceTrends.slice(0, 8).map((st) => (
                      <div key={st.studentId} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs">
                        <div>
                          <span className="font-medium text-slate-900">{st.student?.fullName || st.studentId}</span>
                          <span className="ml-2 text-slate-500">
                            Absent {st.absentCount} · Leave {st.leaveCount} · Late {st.lateCount}
                          </span>
                        </div>
                        <Button type="button" size="sm" variant="secondary" onClick={() => openStudentModal(st.studentId)}>
                          Calendar
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Card.Body>
            </Card>
          </div>

          {/* Low Attendance Students */}
          <Card>
            <Card.Header className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Students Below {analytics.threshold}% Attendance ({analytics.lowAttendanceStudents?.length || 0})
                </h3>
                <p className="text-xs text-slate-500">
                  Excludes unmarked records so pending roll calls never inflate low-attendance alerts.
                </p>
              </div>
            </Card.Header>
            <Card.Body>
              {!analytics.lowAttendanceStudents?.length ? (
                <p className="text-sm text-slate-600">All marked students currently meet the threshold.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Student</th>
                        <th className="px-4 py-2.5">Present</th>
                        <th className="px-4 py-2.5">Absent</th>
                        <th className="px-4 py-2.5">Late</th>
                        <th className="px-4 py-2.5">Marked</th>
                        <th className="px-4 py-2.5">Rate</th>
                        <th className="px-4 py-2.5 text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.lowAttendanceStudents.map((st) => (
                        <tr key={st.studentId}>
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-slate-900">{st.student?.fullName || st.studentId}</p>
                            <p className="font-mono text-xs text-slate-500">{st.student?.admissionNumber || ''}</p>
                          </td>
                          <td className="px-4 py-2.5">{st.presentCount}</td>
                          <td className="px-4 py-2.5 text-rose-700 font-semibold">{st.absentCount}</td>
                          <td className="px-4 py-2.5">{st.lateCount}</td>
                          <td className="px-4 py-2.5">{st.markedCount}</td>
                          <td className="px-4 py-2.5 font-bold text-rose-700">
                            {formatAttendancePercentage(st.attendancePercentage)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => openStudentModal(st.studentId)}
                            >
                              Calendar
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
        </>
      )}

      <Modal
        isOpen={Boolean(inspectingStudent)}
        onClose={() => {
          setInspectingStudent(null);
          setStudentDetail(null);
        }}
        title={studentDetail?.student ? `${studentDetail.student.fullName} — Attendance Calendar` : 'Student Attendance'}
        size="xl"
      >
        {studentLoading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : studentDetail?.error ? (
          <Alert variant="error">{studentDetail.error}</Alert>
        ) : studentDetail ? (
          <div className="space-y-4">
            <AttendanceSummaryCards summary={studentDetail.summary} />
            <AttendanceCalendar
              monthKey={studentMonth}
              onMonthChange={handleMonthChange}
              calendarDays={studentDetail.monthlyCalendar || []}
              historyRows={studentDetail.history || []}
            />
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={Boolean(inspectingBatch)}
        onClose={() => {
          setInspectingBatch(null);
          setBatchDetail(null);
        }}
        title={batchDetail?.batch ? `${batchDetail.batch.name} — Batch Attendance Roster` : 'Batch Attendance Summary'}
        size="xl"
      >
        {batchLoading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : batchDetail?.error ? (
          <Alert variant="error">{batchDetail.error}</Alert>
        ) : batchDetail ? (
          <div className="space-y-4">
            <AttendanceSummaryCards summary={batchDetail.summary} label="Batch Attendance Progress" />
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">Present</th>
                    <th className="px-3 py-2">Absent</th>
                    <th className="px-3 py-2">Late</th>
                    <th className="px-3 py-2">Leave</th>
                    <th className="px-3 py-2">Rate</th>
                    <th className="px-3 py-2 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {(batchDetail.rosterSummary || []).map((r) => (
                    <tr key={r.studentId}>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {r.fullName} <span className="font-mono text-slate-500">({r.admissionNumber})</span>
                      </td>
                      <td className="px-3 py-2">{r.presentCount}</td>
                      <td className="px-3 py-2 text-rose-700 font-semibold">{r.absentCount}</td>
                      <td className="px-3 py-2">{r.lateCount}</td>
                      <td className="px-3 py-2">{r.leaveCount}</td>
                      <td className="px-3 py-2 font-semibold">{formatAttendancePercentage(r.attendancePercentage)}</td>
                      <td className="px-3 py-2 text-right">
                        <Button type="button" size="sm" variant="secondary" onClick={() => openStudentModal(r.studentId)}>
                          Calendar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

export default AttendanceAnalyticsPanel;
