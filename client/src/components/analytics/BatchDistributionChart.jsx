// client/src/components/analytics/BatchDistributionChart.jsx
// Responsive Recharts BarChart for Batch Score Distribution Buckets (Module 35).

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../ui';
import { EmptyState } from '../data-display';

export const BatchDistributionChart = ({ data = [], hasOfficialResults = false }) => {
  const chartData = (data || []).map((b) => ({
    ...b,
    count: Number(b.count ?? 0),
    percentage: Number(b.percentage ?? 0),
  }));

  return (
    <Card>
      <Card.Header>
        <h2 className="text-base font-semibold text-slate-900">Score Distribution</h2>
        <p className="text-xs text-slate-500">Spread of official result scores across 5 percentage bands</p>
      </Card.Header>
      <Card.Body>
        {!hasOfficialResults ? (
          <EmptyState
            headingLevel={3}
            title="No scored results to distribute"
            description="Official finalized or published results will populate the 5 percentage bands."
          />
        ) : (
          <div className="h-64 w-full" role="region" aria-label="Batch Score Distribution">
            <ResponsiveContainer minWidth={0} debounce={80} width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--ui-200))" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'rgb(var(--ui-600))' }} />
                <Tooltip
                  formatter={(value, _name, item) => [`${value} (${item?.payload?.percentage ?? 0}%)`, 'Results']}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.label || label}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: 'rgb(var(--ui-300))' }}
                />
                <Bar isAnimationActive={false} dataKey="count" name="Results Count" fill="rgb(var(--ui-900))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};
