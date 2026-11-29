// client/src/components/analytics/BatchScoreTrendChart.jsx
// Responsive Recharts LineChart for Chronological Batch Average & Pass Rate Trends (Module 35).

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

export const BatchScoreTrendChart = ({ data = [] }) => {
  const chartData = (data || []).map((row) => ({
    ...row,
    shortLabel: row.dateKey ? `${row.label} (${row.dateKey})` : row.label,
    averagePercentage: Number(row.averagePercentage ?? 0),
    passRatePercentage: Number(row.passRatePercentage ?? 0),
  }));

  return (
    <Card>
      <Card.Header>
        <h2 className="text-base font-semibold text-slate-900">Batch Score & Pass Rate Trend</h2>
        <p className="text-xs text-slate-500">Chronological average score and pass percentage across evaluated events</p>
      </Card.Header>
      <Card.Body>
        {chartData.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="No chronological trend data yet"
            description="Official assessment or quiz results within the selected filters will appear here."
          />
        ) : (
          <div className="h-64 w-full" role="region" aria-label="Batch Score and Pass Rate Trend">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="dateKey" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(value, name) => [`${value}%`, name]}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.shortLabel || label}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="averagePercentage"
                  name="Batch Avg %"
                  stroke="#1d4ed8"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="passRatePercentage"
                  name="Pass Rate %"
                  stroke="#059669"
                  strokeWidth={2}
                  strokeDasharray="4 2"
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};
