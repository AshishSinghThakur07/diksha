// client/src/components/analytics/AttendanceTrendChart.jsx
import React from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../ui';
import { EmptyState } from '../data-display';

export const AttendanceTrendChart = ({
  title = 'Attendance Trend',
  subtitle = '',
  data = [],
  xKey = 'dateKey',
  threshold = 75,
  emptyTitle = 'No trend records yet',
  emptyDescription = 'Attendance sessions in this period will populate the trend chart.',
}) => {
  const chartData = (data || []).map((row) => ({
    ...row,
    label: row[xKey] || row.label || '',
    attendancePercentage: row.attendancePercentage ?? 0,
  }));

  return (
    <Card>
      <Card.Header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          {threshold ? (
            <span className="text-xs font-medium text-slate-500">Target: {threshold}%</span>
          ) : null}
        </div>
      </Card.Header>
      <Card.Body>
        {chartData.length === 0 ? (
          <EmptyState headingLevel={3} title={emptyTitle} description={emptyDescription} />
        ) : (
          <div className="h-64 w-full" role="region" aria-label={title}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(value, name) => (name === 'attendancePercentage' ? [`${value}%`, 'Attendance %'] : [value, name])}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {threshold ? (
                  <ReferenceLine y={Number(threshold)} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: `${threshold}%`, position: 'insideTopRight', fontSize: 10, fill: '#b45309' }} />
                ) : null}
                <Line
                  type="monotone"
                  dataKey="attendancePercentage"
                  name="Attendance %"
                  stroke="#1d4ed8"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};

export default AttendanceTrendChart;
