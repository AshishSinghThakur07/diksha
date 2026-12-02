// client/src/components/analytics/BatchComparisonChart.jsx
import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../ui';
import { EmptyState } from '../data-display';

export const BatchComparisonChart = ({
  batches = [],
  subjects = [],
  title = 'Batch Attendance Comparison',
}) => {
  const batchChartData = (batches || [])
    .filter((b) => b.markedCount > 0)
    .slice(0, 12)
    .map((b) => ({
      name: b.batch ? `${b.batch.batchCode}` : b.batchId,
      fullName: b.batch ? `${b.batch.name} (${b.batch.batchCode})` : b.batchId,
      attendancePercentage: b.averageAttendancePercentage ?? 0,
      absencePercentage: b.absencePercentage ?? 0,
    }));

  const subjectChartData = (subjects || [])
    .filter((s) => s.markedCount > 0)
    .slice(0, 12)
    .map((s) => ({
      name: s.subject ? s.subject.subjectCode : s.subjectId,
      attendancePercentage: s.attendancePercentage ?? 0,
      conductedSessions: s.conductedSessions || 0,
    }));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <Card.Header>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">Attendance vs absence rate across accessible batches</p>
        </Card.Header>
        <Card.Body>
          {batchChartData.length === 0 ? (
            <EmptyState headingLevel={3} title="No batch data" description="Conducted sessions across batches will appear here." />
          ) : (
            <div className="h-64 w-full" role="region" aria-label={title}>
              <ResponsiveContainer minWidth={0} debounce={80} width="100%" height="100%">
                <BarChart data={batchChartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--ui-200))" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                  <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                  <Tooltip formatter={(v, n) => [`${v}%`, n]} contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar isAnimationActive={false} dataKey="attendancePercentage" name="Attendance %" fill="rgb(var(--ui-900))" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} dataKey="absencePercentage" name="Absence %" fill="rgb(var(--ui-600))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card.Body>
      </Card>

      <Card>
        <Card.Header>
          <h2 className="text-base font-semibold text-slate-900">Subject-Wise Attendance</h2>
          <p className="text-xs text-slate-500">Calculated strictly from subject-tagged timetable/attendance sessions</p>
        </Card.Header>
        <Card.Body>
          {subjectChartData.length === 0 ? (
            <EmptyState
              headingLevel={3}
              title="No subject-tagged attendance"
              description="Link attendance sessions to timetable subjects to populate subject comparison."
            />
          ) : (
            <div className="h-64 w-full" role="region" aria-label="Subject-wise attendance chart">
              <ResponsiveContainer minWidth={0} debounce={80} width="100%" height="100%">
                <BarChart data={subjectChartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--ui-200))" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                  <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                  <Tooltip formatter={(v, n) => (n === 'Attendance %' ? [`${v}%`, n] : [v, n])} contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar isAnimationActive={false} dataKey="attendancePercentage" name="Attendance %" fill="rgb(var(--ui-500))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card.Body>
      </Card>
    </div>
  );
};

export default BatchComparisonChart;
