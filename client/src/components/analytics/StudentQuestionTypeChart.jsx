// client/src/components/analytics/StudentQuestionTypeChart.jsx
// Responsive Recharts BarChart for Question-Type Accuracy & Marks Yield (Module 34).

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
import { formatQuestionTypeLabel } from '../../utils/studentAnalyticsPresentation';

export const StudentQuestionTypeChart = ({ data = [] }) => {
  const chartData = (data || []).map((row) => ({
    ...row,
    label: formatQuestionTypeLabel(row.questionType),
    accuracyRate: Number(row.accuracyRate ?? 0),
    marksYieldRate: Number(row.marksYieldRate ?? 0),
  }));

  return (
    <Card>
      <Card.Header>
        <h2 className="text-base font-semibold text-slate-900">Question-Type Accuracy</h2>
        <p className="text-xs text-slate-500">Exact correctness rate vs weighted marks yield across evaluated formats</p>
      </Card.Header>
      <Card.Body>
        {chartData.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="No question-level observations yet"
            description="Published question evaluations will display format accuracy here."
          />
        ) : (
          <div className="h-64 w-full" role="region" aria-label="Question-Type Accuracy">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(value, name) => [`${value}%`, name]}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="accuracyRate" name="Accuracy %" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="marksYieldRate" name="Marks Yield %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};
