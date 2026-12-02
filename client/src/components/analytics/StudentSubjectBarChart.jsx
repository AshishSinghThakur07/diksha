// client/src/components/analytics/StudentSubjectBarChart.jsx
// Responsive Recharts BarChart for Subject-Wise Average & Pass Performance (Module 34).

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

export const StudentSubjectBarChart = ({ data = [] }) => {
  const chartData = (data || []).map((row) => ({
    ...row,
    name: row.subjectName || 'Subject',
    averagePercentage: Number(row.averagePercentage ?? 0),
    marksYieldRate: Number(row.marksYieldRate ?? 0),
  }));

  return (
    <Card>
      <Card.Header>
        <h2 className="text-base font-semibold text-slate-900">Subject-Wise Performance</h2>
        <p className="text-xs text-slate-500">Average percentage across finalized subject components</p>
      </Card.Header>
      <Card.Body>
        {chartData.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="No subject breakdown available"
            description="Completed subject evaluations will display comparative subject bars here."
          />
        ) : (
          <div className="h-64 w-full" role="region" aria-label="Subject-Wise Performance">
            <ResponsiveContainer minWidth={0} debounce={80} width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--ui-200))" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                <Tooltip
                  formatter={(value, name) => [`${value}%`, name]}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: 'rgb(var(--ui-300))' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar isAnimationActive={false} dataKey="averagePercentage" name="Average %" fill="rgb(var(--ui-900))" radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="marksYieldRate" name="Marks Yield %" fill="rgb(var(--ui-400))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};
