// client/src/components/analytics/AttendanceDistributionChart.jsx
import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../ui';
import { EmptyState } from '../data-display';

const STATUS_COLORS = {
  present: 'rgb(var(--ui-900))',
  absent: 'rgb(var(--ui-600))',
  late: 'rgb(var(--ui-400))',
  leave: 'rgb(var(--ui-500))',
};

export const AttendanceDistributionChart = ({
  distribution = [],
  trendRows = [],
  xKey = 'monthKey',
  title = 'Status Distribution',
}) => {
  const pieData = (distribution || []).filter((d) => d.count > 0);
  const stackedData = (trendRows || []).map((r) => ({
    label: r[xKey] || r.dateKey || r.weekKey || '',
    present: r.presentCount || 0,
    absent: r.absentCount || 0,
    late: r.lateCount || 0,
    leave: r.leaveCount || 0,
  }));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card>
        <Card.Header>
          <h2 className="text-base font-semibold text-slate-900">Present vs Absent Breakdown</h2>
          <p className="text-xs text-slate-500">Proportional share across marked records only</p>
        </Card.Header>
        <Card.Body>
          {pieData.length === 0 ? (
            <EmptyState headingLevel={3} title="No marked attendance" description="Status share appears once records are marked." />
          ) : (
            <div className="h-64 w-full" role="region" aria-label={title}>
              <ResponsiveContainer minWidth={0} debounce={80} width="100%" height="100%">
                <PieChart>
                  <Pie isAnimationActive={false}
                    data={pieData}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={2}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.key} fill={STATUS_COLORS[entry.key] || 'rgb(var(--ui-400))'} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value, name) => [value, name]} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card.Body>
      </Card>

      <Card>
        <Card.Header>
          <h2 className="text-base font-semibold text-slate-900">Period Status Stacked Breakdown</h2>
          <p className="text-xs text-slate-500">Volume of present, late, leave, and absent counts over time</p>
        </Card.Header>
        <Card.Body>
          {stackedData.length === 0 ? (
            <EmptyState headingLevel={3} title="No period breakdown" description="Periodic counts appear when sessions are conducted." />
          ) : (
            <div className="h-64 w-full" role="region" aria-label="Status Stacked Bar Chart">
              <ResponsiveContainer minWidth={0} debounce={80} width="100%" height="100%">
                <BarChart data={stackedData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--ui-200))" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                  <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar isAnimationActive={false} dataKey="present" name="Present" stackId="a" fill={STATUS_COLORS.present} />
                  <Bar isAnimationActive={false} dataKey="late" name="Late" stackId="a" fill={STATUS_COLORS.late} />
                  <Bar isAnimationActive={false} dataKey="leave" name="Leave" stackId="a" fill={STATUS_COLORS.leave} />
                  <Bar isAnimationActive={false} dataKey="absent" name="Absent" stackId="a" fill={STATUS_COLORS.absent} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card.Body>
      </Card>
    </div>
  );
};

export default AttendanceDistributionChart;
