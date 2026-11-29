// client/src/components/analytics/StudentScoreTrendChart.jsx
// Responsive Recharts LineChart for Chronological Score Trends (Module 34).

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

export const StudentScoreTrendChart = ({ data = [] }) => {
  const chartData = (data || []).map((row) => ({
    ...row,
    shortLabel: row.dateLabel || row.label,
    percentage: Number(row.percentage ?? 0),
  }));

  return (
    <Card>
      <Card.Header>
        <h2 className="text-base font-semibold text-slate-900">Score Trend Over Time</h2>
        <p className="text-xs text-slate-500">Chronological official published/finalized score percentages</p>
      </Card.Header>
      <Card.Body>
        {chartData.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="No score trend records yet"
            description="Official published results within the selected window will populate this chart."
          />
        ) : (
          <div className="h-64 w-full" role="region" aria-label="Score Trend Over Time">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(value) => [`${value}%`, 'Score %']}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.label || label}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="percentage"
                  name="Score %"
                  stroke="#1d4ed8"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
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
