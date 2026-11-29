// client/src/components/quizzes/QuizTeacherOverviewModal.jsx
// Teacher Participation KPIs, Question Accuracy Breakdown & Attempt Summary Modal (Module 32).

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Modal } from '../feedback';
import { Badge } from '../data-display';
import { Button } from '../ui';
import { describeError, getQuizOverview } from '../../services/quizService';

export const QuizTeacherOverviewModal = ({ isOpen, onClose, quizId }) => {
  const overviewQuery = useQuery({
    queryKey: ['quiz-overview', quizId],
    queryFn: () => getQuizOverview(quizId),
    enabled: Boolean(isOpen && quizId),
  });

  const data = overviewQuery.data;
  const p = data?.participation || {};

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Quiz Analytics — ${data?.quiz?.title || 'Overview'}`} size="xl">
      {overviewQuery.isLoading ? (
        <div className="flex items-center justify-center py-10 text-sm text-slate-500 gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading quiz analytics...
        </div>
      ) : overviewQuery.isError ? (
        <p className="text-sm text-rose-600 py-4">{describeError(overviewQuery.error, 'Could not load quiz overview.')}</p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500 block">Participants / Attempts</span>
              <strong className="text-base text-slate-900">
                {p.uniqueStudentsCount || 0} / {p.totalAttempts || 0}
              </strong>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500 block">Average Score</span>
              <strong className="text-base text-slate-900">
                {p.averageScore ?? 0} ({p.averagePercentage ?? 0}%)
              </strong>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500 block">Pass Rate</span>
              <strong className="text-base text-emerald-700">{p.passRate ?? 0}%</strong>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500 block">High / Low %</span>
              <strong className="text-base text-slate-900">
                {p.highestPercentage ?? 0}% / {p.lowestPercentage ?? 0}%
              </strong>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Question Accuracy</h4>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="p-2.5">#</th>
                    <th className="p-2.5">Question</th>
                    <th className="p-2.5">Correct</th>
                    <th className="p-2.5">Incorrect</th>
                    <th className="p-2.5">Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.questionAnalytics || []).map((qa) => (
                    <tr key={qa.questionId}>
                      <td className="p-2.5 font-medium">Q{qa.order}</td>
                      <td className="p-2.5 max-w-xs truncate">{qa.questionText}</td>
                      <td className="p-2.5 text-emerald-700">{qa.correctCount}</td>
                      <td className="p-2.5 text-rose-700">{qa.incorrectCount}</td>
                      <td className="p-2.5">
                        <Badge variant={qa.accuracyRate >= 60 ? 'success' : 'warning'}>{qa.accuracyRate}%</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Recent Student Attempts</h4>
            <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="p-2.5">Student</th>
                    <th className="p-2.5">Attempt</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.attempts || []).map((a) => (
                    <tr key={a.attemptId}>
                      <td className="p-2.5 font-medium">{a.studentName}</td>
                      <td className="p-2.5">#{a.attemptNumber}</td>
                      <td className="p-2.5 capitalize">{String(a.status || '').replace(/_/g, ' ')}</td>
                      <td className="p-2.5">
                        {a.scoreSummary ? `${a.scoreSummary.awardedMarks}/${a.scoreSummary.maximumMarks} (${a.scoreSummary.percentage}%)` : '—'}
                      </td>
                    </tr>
                  ))}
                  {(!data?.attempts || data.attempts.length === 0) && (
                    <tr><td colSpan={4} className="p-4 text-center text-slate-500">No attempts recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
          </div>
        </div>
      )}
    </Modal>
  );
};
