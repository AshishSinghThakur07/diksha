// client/src/components/analytics/BatchSubjectComparisonChart.jsx
// Responsive Recharts BarChart comparing Subjects inside the Batch (Module 35).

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

export const BatchSubjectComparisonChart = ({ data = [] }) => {
  const chartData = (data || []).map((row) => ({
    ...row,
    averagePercentage: Number(row.averagePercentage ?? 0),
    passRatePercentage: Number(row.passRatePercentage ?? 0),
  }));

  return (
    <Card>
      <Card.Header>
        <h2 className="text-base font-semibold text-slate-900">Subject-Wise Comparison</h2>
        <p className="text-xs text-slate-500">Average percentage and pass rate across subjects in this batch</p>
      </Card.Header>
      <Card.Body>
        {chartData.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="No subject breakdown available"
            description="Official subject-tagged assessment or consolidated results will appear here."
          />
        ) : (
          <div className="h-64 w-full" role="region" aria-label="Batch Subject Comparison">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="subjectName" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(value, name) => [`${value}%`, name]}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="averagePercentage" name="Average %" fill="#0284c7" radius={[4, 4, 0, 0]} />
                <Bar dataKey="passRatePercentage" name="Pass Rate %" fill="#16a34a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};
