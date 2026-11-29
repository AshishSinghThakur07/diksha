// client/src/pages/quizzes/QuizPlayPage.jsx
// /dashboard/quizzes/:quizId/play — Interactive Quiz Player, Live Countdown & Instant Review Workspace (Module 32).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Clock, Loader2, Play, RotateCcw, Send, XCircle } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Badge } from '../../components/data-display';
import { Alert, Modal, useToast } from '../../components/feedback';
import { QuestionNavigation } from '../../components/mcq/QuestionNavigation';
import { UnifiedQuestionRenderer } from '../../components/questions/advanced/UnifiedQuestionRenderer';
import {
  describeError,
  getQuizAttemptResult,
  getQuizDetails,
  saveQuizAttemptResponses,
  startOrResumeQuizAttempt,
  submitQuizAttempt,
} from '../../services/quizService';
import { ELIGIBILITY_BADGE_META, formatQuizCountdown, formatQuizDuration } from '../../utils/quizPresentation';

export const QuizPlayPage = () => {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [session, setSession] = useState(null); // { attempt, timer, questions }
  const [activeIndex, setActiveIndex] = useState(0);
  const [drafts, setDrafts] = useState({});
  const [flags, setFlags] = useState({});
  const [outcome, setOutcome] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const autoSubRef = useRef(false);

  const detailQuery = useQuery({
    queryKey: ['quiz-student-detail', quizId],
    queryFn: () => getQuizDetails(quizId),
    enabled: Boolean(quizId),
  });

  const applySessionBundle = useCallback((bundle) => {
    setSession(bundle);
    setOutcome(null);
    setActiveIndex(0);
    const nextDrafts = {};
    const nextFlags = {};
    for (const q of bundle.questions || []) {
      nextDrafts[q.questionId] = q.savedState?.responsePayload || {};
      nextFlags[q.questionId] = Boolean(q.savedState?.flaggedForReview);
    }
    setDrafts(nextDrafts);
    setFlags(nextFlags);
    setRemainingSeconds(bundle.timer?.remainingSeconds ?? null);
    autoSubRef.current = false;
  }, []);

  const handleStartOrResume = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await startOrResumeQuizAttempt(quizId, { clientStartRequestId: `qstart_${quizId}_${Date.now()}` });
      applySessionBundle(data);
    } catch (err) {
      setErrorMsg(describeError(err, 'Unable to start quiz attempt.'));
    } finally {
      setBusy(false);
    }
  };

  const handleViewHistoryResult = async (attemptId) => {
    setBusy(true);
    setErrorMsg('');
    try {
      const data = await getQuizAttemptResult(quizId, attemptId);
      setOutcome(data.outcome);
    } catch (err) {
      setErrorMsg(describeError(err, 'Could not load quiz result.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAttempt = useCallback(
    async ({ auto = false } = {}) => {
      if (!session?.attempt?._id) return;
      setBusy(true);
      setErrorMsg('');
      try {
        const items = (session.questions || []).map((q) => ({
          questionId: q.questionId,
          response: drafts[q.questionId] || {},
          flaggedForReview: Boolean(flags[q.questionId]),
        }));
        const res = await submitQuizAttempt(quizId, session.attempt._id, {
          clientSubmitRequestId: `qsub_${session.attempt._id}`,
          responses: auto ? undefined : items,
        });
        setOutcome(res.outcome);
        setSession(null);
        setConfirmOpen(false);
        detailQuery.refetch();
        toast.success(auto ? 'Quiz time expired and was auto-submitted.' : 'Quiz submitted and scored!');
      } catch (err) {
        setErrorMsg(describeError(err, 'Failed to submit quiz.'));
      } finally {
        setBusy(false);
      }
    },
    [session, drafts, flags, quizId, detailQuery, toast]
  );

  // Live countdown ticker when quiz is timed
  useEffect(() => {
    if (!session || remainingSeconds === null) return undefined;
    if (remainingSeconds <= 0) {
      if (!autoSubRef.current) {
        autoSubRef.current = true;
        handleSubmitAttempt({ auto: true });
      }
      return undefined;
    }
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => (prev === null ? null : Math.max(0, prev - 1)));
    }, 1000);
    return () => clearInterval(timer);
  }, [session, remainingSeconds, handleSubmitAttempt]);

  const handleAnswerChange = (qId, nextPayload) => {
    setDrafts((prev) => ({ ...prev, [qId]: nextPayload }));
    if (session?.attempt?._id) {
      saveQuizAttemptResponses(quizId, session.attempt._id, {
        questionId: qId,
        response: nextPayload,
        flaggedForReview: Boolean(flags[qId]),
      }).catch(() => {});
    }
  };

  const handleToggleFlag = (qId) => {
    const nextVal = !flags[qId];
    setFlags((prev) => ({ ...prev, [qId]: nextVal }));
    if (session?.attempt?._id) {
      saveQuizAttemptResponses(quizId, session.attempt._id, {
        questionId: qId,
        response: drafts[qId] || {},
        flaggedForReview: nextVal,
      }).catch(() => {});
    }
  };

  const responsesByQuestionId = useMemo(() => {
    const map = {};
    for (const q of session?.questions || []) {
      const payload = drafts[q.questionId] || {};
      const hasVal =
        (Array.isArray(payload.selectedOptionIds) && payload.selectedOptionIds.length > 0) ||
        Boolean(payload.textResponse?.trim()) ||
        (payload.blankResponses && Object.keys(payload.blankResponses).length > 0);
      map[q.questionId] = { isAnswered: hasVal, flaggedForReview: Boolean(flags[q.questionId]) };
    }
    return map;
  }, [session, drafts, flags]);

  const activeQuestion = session?.questions?.[activeIndex] || null;
  const info = detailQuery.data?.quiz;
  const eligibility = detailQuery.data?.eligibility;
  const attempts = detailQuery.data?.attempts || [];

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageTitle
            title={session?.attempt?.quizSnapshot?.title || info?.title || 'Quiz Workspace'}
            subtitle="Interactive Quiz Execution & Instant Practice Feedback"
          />
          <div className="flex items-center gap-2">
            {session && remainingSeconds !== null && (
              <Badge variant={remainingSeconds <= 60 ? 'danger' : 'warning'} className="text-sm px-3 py-1">
                <Clock className="w-3.5 h-3.5 mr-1 inline" /> {formatQuizCountdown(remainingSeconds)}
              </Badge>
            )}
            <Button type="button" variant="secondary" onClick={() => navigate('/dashboard/quizzes')}>
              <ArrowLeft className="w-4 h-4 mr-1" /> Back to Quizzes
            </Button>
          </div>
        </div>

        {errorMsg && <Alert variant="danger" title="Quiz Error">{errorMsg}</Alert>}

        {/* Submitted Result & Review Breakdown */}
        {outcome && (
          <Card className="p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Quiz Result — Attempt #{outcome.attemptNumber}</h2>
                <p className="text-xs text-slate-500">Status: {String(outcome.status || '').replace(/_/g, ' ')}</p>
              </div>
              {outcome.resultsReleased && outcome.scoreSummary ? (
                <div className="flex items-center gap-3">
                  <Badge variant={outcome.scoreSummary.passed ? 'success' : 'warning'} className="text-sm px-3 py-1">
                    {outcome.scoreSummary.awardedMarks} / {outcome.scoreSummary.maximumMarks} ({outcome.scoreSummary.percentage}%)
                  </Badge>
                </div>
              ) : (
                <Badge variant="info">Results Released Later</Badge>
              )}
            </div>

            {outcome.resultsReleased && outcome.questionBreakdown?.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Question Feedback & Explanations
                </h3>
                {outcome.questionBreakdown.map((item) => (
                  <div key={item.questionId} className="rounded-lg border border-slate-200 p-4 space-y-2 bg-slate-50/40">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-slate-900">
                        <span className="font-bold mr-1">Q{item.order}.</span> {item.questionText}
                      </p>
                      <Badge variant={item.isCorrect ? 'success' : item.status === 'partial' ? 'warning' : 'danger'}>
                        {item.isCorrect ? (
                          <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> +{item.awardedMarks}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1"><XCircle className="w-3 h-3" /> {item.awardedMarks}/{item.maximumMarks}</span>
                        )}
                      </Badge>
                    </div>
                    {item.explanation && (
                      <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded p-2.5">
                        <strong>Explanation:</strong> {item.explanation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              {eligibility?.canStart && (
                <Button type="button" onClick={handleStartOrResume}>
                  <RotateCcw className="w-4 h-4 mr-1.5" /> Retry Quiz
                </Button>
              )}
              <Button type="button" variant="secondary" onClick={() => setOutcome(null)}>
                View Quiz Overview
              </Button>
            </div>
          </Card>
        )}

        {/* Pre-Start Quiz Details & History */}
        {!session && !outcome && (
          <Card className="p-6 max-w-3xl space-y-5">
            {detailQuery.isLoading ? (
              <div className="flex items-center justify-center py-8 text-sm text-slate-500 gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading quiz instructions...
              </div>
            ) : info ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{info.title}</h2>
                    {info.description && <p className="text-sm text-slate-600 mt-1">{info.description}</p>}
                  </div>
                  <Badge variant={ELIGIBILITY_BADGE_META[eligibility?.reasonCode]?.badge || 'neutral'}>
                    {ELIGIBILITY_BADGE_META[eligibility?.reasonCode]?.label || eligibility?.reasonCode}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                    <span className="text-slate-500 block">Questions</span>
                    <strong className="text-sm text-slate-900">{info.questionCount}</strong>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                    <span className="text-slate-500 block">Duration</span>
                    <strong className="text-sm text-slate-900">{formatQuizDuration(info.durationMinutes)}</strong>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                    <span className="text-slate-500 block">Scoring</span>
                    <strong className="text-sm text-slate-900 capitalize">{String(info.scoringPolicy).replace(/_/g, ' ')}</strong>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                    <span className="text-slate-500 block">Attempts Used</span>
                    <strong className="text-sm text-slate-900">
                      {eligibility?.attemptsUsed || 0} / {eligibility?.attemptLimit || '∞'}
                    </strong>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={(!eligibility?.canStart && !eligibility?.canResume) || busy}
                    onClick={handleStartOrResume}
                  >
                    <Play className="w-4 h-4 mr-1.5" />
                    {busy ? 'Loading Quiz...' : eligibility?.canResume ? 'Resume Quiz' : 'Start Quiz'}
                  </Button>
                </div>

                {attempts.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Attempt History</h4>
                    <div className="space-y-2">
                      {attempts.map((a) => (
                        <div key={a._id} className="flex items-center justify-between text-xs p-2.5 rounded border border-slate-200">
                          <span>Attempt #{a.attemptNumber} · {String(a.status).replace(/_/g, ' ')}</span>
                          <div className="flex items-center gap-3">
                            {a.scoreSummary && <strong>{a.scoreSummary.awardedMarks}/{a.scoreSummary.maximumMarks} ({a.scoreSummary.percentage}%)</strong>}
                            {a.status !== 'in_progress' && (
                              <Button type="button" size="sm" variant="secondary" onClick={() => handleViewHistoryResult(a._id)}>
                                Review
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : null}
          </Card>
        )}

        {/* Active Quiz Workspace */}
        {session && activeQuestion && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8 space-y-4">
              <UnifiedQuestionRenderer
                question={activeQuestion}
                questionNumber={activeIndex + 1}
                totalQuestions={session.questions.length}
                value={drafts[activeQuestion.questionId] || {}}
                flaggedForReview={Boolean(flags[activeQuestion.questionId])}
                onChange={handleAnswerChange}
                onClear={(qId) => handleAnswerChange(qId, {})}
                onToggleFlag={handleToggleFlag}
              />
            </div>

            <div className="lg:col-span-4 space-y-4">
              <QuestionNavigation
                questions={session.questions}
                activeIndex={activeIndex}
                responsesByQuestionId={responsesByQuestionId}
                onSelectIndex={setActiveIndex}
                disablePrev={activeIndex <= 0}
                disableNext={activeIndex >= session.questions.length - 1}
                onPrev={() => setActiveIndex((i) => Math.max(0, i - 1))}
                onNext={() => setActiveIndex((i) => Math.min(session.questions.length - 1, i + 1))}
              />
              <Button type="button" className="w-full" disabled={busy} onClick={() => setConfirmOpen(true)}>
                <Send className="w-4 h-4 mr-1.5" /> Submit Quiz
              </Button>
            </div>
          </div>
        )}
      </div>

      <Modal
        isOpen={confirmOpen}
        onClose={() => !busy && setConfirmOpen(false)}
        title="Confirm Quiz Submission"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirmOpen(false)}>Keep Practicing</Button>
            <Button type="button" disabled={busy} onClick={() => handleSubmitAttempt({ auto: false })}>
              {busy ? 'Scoring...' : 'Submit Now'}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-slate-600">Ready to submit your quiz and compute your score?</p>
      </Modal>
    </DashboardLayout>
  );
};

export default QuizPlayPage;
