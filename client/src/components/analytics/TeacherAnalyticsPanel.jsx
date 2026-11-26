// client/src/components/analytics/TeacherAnalyticsPanel.jsx
import React from 'react';
import { ClipboardCheck, Clock3, Users, Percent } from 'lucide-react';
import { Card } from '../ui';
import { EmptyState } from '../data-display';
import AttendanceKpiCard from './AttendanceKpiCard';
import AttendanceTrendChart from './AttendanceTrendChart';
import { formatAttendancePercentage } from '../../utils/attendanceExport';

export const TeacherAnalyticsPanel = ({ data }) => {
  if (!data) return null;

  if (data.linked === false) {
    return (
      <EmptyState
        headingLevel={2}
        title="Tutor profile link pending"
        description="Link your user account to a Teacher profile to unlock assigned batch analytics and marking completion metrics."
      />
    );
  }

  const activity = data.markingActivity || {};
  const studentAtt = data.studentAttendance || {};
  const threshold = data.policy?.lowThreshold ?? 75;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AttendanceKpiCard
          title="Marking Completion"
          value={formatAttendancePercentage(activity.markingCompletionRate)}
          subtitle={`${activity.sessionsMarkedCount ?? 0} marked of ${activity.conductedSessionsCount ?? 0} sessions`}
          icon={ClipboardCheck}
          tone="primary"
        />
        <AttendanceKpiCard
          title="Awaiting Marking"
          value={activity.awaitingMarkingCount ?? 0}
          subtitle={`${activity.draftSessionsCount ?? 0} draft + ${activity.todayPendingTimetableSlotsCount ?? 0} today slots`}
          icon={Clock3}
          tone={activity.awaitingMarkingCount > 0 ? 'amber' : 'emerald'}
        />
        <AttendanceKpiCard
          title="Assigned Student Rate"
          value={formatAttendancePercentage(studentAtt.averageAttendancePercentage)}
          subtitle={`${studentAtt.attendedCount ?? 0} attended / ${studentAtt.markedCount ?? 0} marked`}
          icon={Percent}
          tone={studentAtt.averageAttendancePercentage !== null && studentAtt.averageAttendancePercentage < threshold ? 'rose' : 'emerald'}
        />
        <AttendanceKpiCard
          title="Assigned Batches"
          value={(data.assignedBatches || []).length}
          subtitle={`${activity.expectedTimetableSlotsCount ?? 0} active timetable slots`}
          icon={Users}
          tone="slate"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AttendanceTrendChart title="Assigned Batches — Weekly Attendance" data={data.weeklyTrend || []} xKey="weekKey" threshold={threshold} />
        <AttendanceTrendChart title="Assigned Batches — Monthly Attendance" data={data.monthlyTrend || []} xKey="monthKey" threshold={threshold} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <Card.Header>
            <h2 className="text-base font-semibold text-slate-900">Batch Performance Comparison</h2>
          </Card.Header>
          <Card.Body>
            {(data.assignedBatches || []).length === 0 ? (
              <EmptyState headingLevel={3} title="No assigned batches" description="Batches assigned to this teacher will appear here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Batch</th>
                      <th className="px-3 py-2">Students</th>
                      <th className="px-3 py-2">Sessions</th>
                      <th className="px-3 py-2">Attendance %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.assignedBatches.map((b) => (
                      <tr key={b.batchId}>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {b.batch ? `${b.batch.name} (${b.batch.batchCode})` : b.batchId}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{b.studentCount}</td>
                        <td className="px-3 py-2 text-slate-700">{b.conductedSessions}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">{formatAttendancePercentage(b.averageAttendancePercentage)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card.Body>
        </Card>

        <Card>
          <Card.Header>
            <h2 className="text-base font-semibold text-slate-900">Students With Frequent Absences</h2>
            <p className="text-xs text-slate-500">Scoped strictly to your assigned batches</p>
          </Card.Header>
          <Card.Body>
            {(data.frequentAbsenceStudents || []).length === 0 ? (
              <EmptyState headingLevel={3} title="No frequent-absence alerts" description="No assigned students exceed the absence threshold." />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Student</th>
                      <th className="px-3 py-2">Absent</th>
                      <th className="px-3 py-2">Marked</th>
                      <th className="px-3 py-2">Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.frequentAbsenceStudents.map((st) => (
                      <tr key={st.studentId}>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900">{st.student?.fullName || st.studentId}</div>
                          <div className="text-xs text-slate-500">{st.student?.admissionNumber || ''}</div>
                        </td>
                        <td className="px-3 py-2 font-semibold text-rose-700">{st.absentCount}</td>
                        <td className="px-3 py-2 text-slate-700">{st.markedCount}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">{formatAttendancePercentage(st.attendancePercentage)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card.Body>
        </Card>
      </div>
    </div>
  );
};

export default TeacherAnalyticsPanel;
