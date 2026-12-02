// client/src/components/analytics/BatchAttendanceTrendChart.jsx
// Responsive Recharts LineChart for Daily Batch Attendance Trend (Module 35).

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../ui';
import { EmptyState } from '../data-display';

export const BatchAttendanceTrendChart = ({ data = [] }) => {
  const chartData = (data || [])
    .filter((row) => row.attendancePercentage !== null && row.attendancePercentage !== undefined)
    .map((row) => ({
      ...row,
      attendancePercentage: Number(row.attendancePercentage),
    }));

  return (
    <Card>
      <Card.Header>
        <h2 className="text-base font-semibold text-slate-900">Attendance Trend</h2>
        <p className="text-xs text-slate-500">Chronological attendance rate across marked sessions (excluding cancelled days)</p>
      </Card.Header>
      <Card.Body>
        {chartData.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="No attendance trend recorded"
            description="Marked or finalized attendance sessions in the selected period will appear here."
          />
        ) : (
          <div className="h-64 w-full" role="region" aria-label="Batch Attendance Trend">
            <ResponsiveContainer minWidth={0} debounce={80} width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--ui-200))" />
                <XAxis dataKey="dateKey" tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                <Tooltip
                  formatter={(value) => [`${value}%`, 'Attendance %']}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: 'rgb(var(--ui-300))' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line isAnimationActive={false}
                  type="monotone"
                  dataKey="attendancePercentage"
                  name="Attendance %"
                  stroke="rgb(var(--ui-900))"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};
