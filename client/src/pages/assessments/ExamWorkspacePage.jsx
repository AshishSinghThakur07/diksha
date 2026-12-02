// client/src/pages/assessments/ExamWorkspacePage.jsx
// /dashboard/assessments/:assessmentId/attempt — Stateful Split-Panel Examination Workspace (Module 30).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CloudOff,
  Loader2,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Badge } from '../../components/data-display';
import { Modal } from '../../components/feedback';
import { QuestionNavigation } from '../../components/mcq/QuestionNavigation';
import { UnifiedQuestionRenderer } from '../../components/questions/advanced/UnifiedQuestionRenderer';
import { summarizeQuestionPalette } from '../../utils/mcqSelectionEngine';
import {
  batchSaveAttemptResponses,
  describeError,
  getAssessmentInstructionsForAttempt,
  getAttemptStatusSummary,
  getAttemptTimerHeartbeat,
  markAttemptQuestionReview,
  saveAttemptQuestionResponse,
  startOrResumeAssessmentAttempt,
  submitAssessmentAttempt,
} from '../../services/assessmentAttemptService';
import {
  calculateRemainingSecondsFromOffset,
  formatCountdownClock,
  useAttemptStore,
} from '../../stores/useAttemptStore';

export const ExamWorkspacePage = () => {
  const { assessmentId } = useParams();
  const navigate = useNavigate();

  const attempt = useAttemptStore((s) => s.attempt);
  const timer = useAttemptStore((s) => s.timer);
  const clockOffsetMs = useAttemptStore((s) => s.clockOffsetMs);
  const questions = useAttemptStore((s) => s.questions);
  const activeIndex = useAttemptStore((s) => s.activeIndex);
  const responsesByQuestionId = useAttemptStore((s) => s.responsesByQuestionId);
  const pendingQueue = useAttemptStore((s) => s.pendingQueue);
  const saveStatus = useAttemptStore((s) => s.saveStatus);
  const lastError = useAttemptStore((s) => s.lastError);
  const submissionReceipt = useAttemptStore((s) => s.submissionReceipt);

  const initFromBundle = useAttemptStore((s) => s.initFromBundle);
  const resetAttemptSession = useAttemptStore((s) => s.resetAttemptSession);
  const syncTimerState = useAttemptStore((s) => s.syncTimerState);
  const canNavigateToIndex = useAttemptStore((s) => s.canNavigateToIndex);
  const navigateTo = useAttemptStore((s) => s.navigateTo);
  const setAnswerDraft = useAttemptStore((s) => s.setAnswerDraft);
  const clearAnswerDraft = useAttemptStore((s) => s.clearAnswerDraft);
  const markQuestionFlagLocal = useAttemptStore((s) => s.markQuestionFlagLocal);
  const applyServerSaveAck = useAttemptStore((s) => s.applyServerSaveAck);
  const markPendingFailure = useAttemptStore((s) => s.markPendingFailure);
  const setSubmissionReceipt = useAttemptStore((s) => s.setSubmissionReceipt);

  const [actionError, setActionError] = useState('');
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const autoResumedRef = useRef(false);
  const flushInFlightRef = useRef(false);
  const clientStartKeyRef = useRef(`start_${assessmentId}_${Date.now()}`);
  const clientSubmitKeyRef = useRef(null);

  useEffect(() => {
    autoResumedRef.current = false;
    resetAttemptSession();
    return () => resetAttemptSession();
  }, [assessmentId, resetAttemptSession]);

  const instructionsQuery = useQuery({
    queryKey: ['attempt-instructions', assessmentId],
    queryFn: () => getAssessmentInstructionsForAttempt(assessmentId),
    enabled: Boolean(assessmentId) && !attempt,
  });

  const handleStartOrResume = useCallback(async () => {
    setStarting(true);
    setActionError('');
    try {
      const data = await startOrResumeAssessmentAttempt(assessmentId, {
        clientStartRequestId: clientStartKeyRef.current,
      });
      initFromBundle(data, Date.now());
    } catch (err) {
      setActionError(describeError(err, 'Unable to start or resume this examination.'));
    } finally {
      setStarting(false);
    }
  }, [assessmentId, initFromBundle]);

  // Automatic seamless refresh recovery when student reloads browser mid-exam
  useEffect(() => {
    const code = instructionsQuery.data?.eligibility?.code;
    if (code === 'RESUME_ACTIVE' && !attempt && !autoResumedRef.current) {
      autoResumedRef.current = true;
      handleStartOrResume();
    }
  }, [instructionsQuery.data, attempt, handleStartOrResume]);

  // Flush dirty queue using batch recovery endpoint
  const flushPendingQueue = useCallback(async () => {
    const state = useAttemptStore.getState();
    const currentAttempt = state.attempt;
    if (!currentAttempt || currentAttempt.status !== 'in_progress' || flushInFlightRef.current) return true;

    const entries = Object.values(state.pendingQueue);
    if (entries.length === 0) return true;

    flushInFlightRef.current = true;
    try {
      const payload = {
        currentQuestionIndex: state.activeIndex,
        items: entries.map((e) => ({
          questionId: e.questionId,
          response: e.responsePayload || {},
          expectedRevision: e.expectedRevision,
          clientSaveId: e.clientSaveId,
        })),
      };
      const data = await batchSaveAttemptResponses(currentAttempt._id, payload);
      const ackByQ = new Map((data.results || []).map((r) => [String(r.questionId), r]));
      for (const entry of entries) {
        const res = ackByQ.get(String(entry.questionId));
        if (res) {
          applyServerSaveAck({
            questionId: entry.questionId,
            clientSaveId: entry.clientSaveId,
            serverResponse: res.response,
            staleIgnored: Boolean(res.staleIgnored),
            timer: data.timer,
            clientNowMs: Date.now(),
          });
        }
      }
      return true;
    } catch (err) {
      const status = err?.response?.status;
      if (status === 409 && err?.response?.data?.code === 'ATTEMPT_EXPIRED') {
        try {
          const summary = await getAttemptStatusSummary(currentAttempt._id);
          setSubmissionReceipt({
            attempt: { ...currentAttempt, status: summary.status, submittedAt: summary.submittedAt },
            timer: summary.timer,
            autoExpired: true,
          });
        } catch {
          // ignore follow-up status check failure
        }
        return false;
      }
      const msg = describeError(err, 'Save delayed. Retrying queued answers...');
      markPendingFailure(
        entries.map((e) => e.questionId),
        msg,
        !status || status >= 500
      );
      return false;
    } finally {
      flushInFlightRef.current = false;
    }
  }, [applyServerSaveAck, markPendingFailure, setSubmissionReceipt]);

  // Debounced autosave when pendingQueue changes
  const pendingCount = Object.keys(pendingQueue).length;
  useEffect(() => {
    if (!attempt || attempt.status !== 'in_progress' || pendingCount === 0) return undefined;
    const delay = saveStatus === 'retrying' ? 3000 : 700;
    const id = setTimeout(() => {
      flushPendingQueue();
    }, delay);
    return () => clearTimeout(id);
  }, [attempt, pendingCount, saveStatus, flushPendingQueue]);

  // Flush automatically when network comes back online
  useEffect(() => {
    const onOnline = () => {
      flushPendingQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushPendingQueue]);

  // Guard accidental reload when unsaved local changes exist
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (attempt?.status === 'in_progress' && Object.keys(useAttemptStore.getState().pendingQueue).length > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [attempt?.status]);

  // Client countdown synced to server clock offset
  useEffect(() => {
    if (!attempt || !timer?.expiresAt || attempt.status !== 'in_progress') {
      setRemainingSeconds(0);
      return undefined;
    }
    const updateTick = () => {
      setRemainingSeconds(calculateRemainingSecondsFromOffset(timer.expiresAt, clockOffsetMs, Date.now()));
    };
    updateTick();
    const id = setInterval(updateTick, 1000);
    return () => clearInterval(id);
  }, [attempt, timer?.expiresAt, clockOffsetMs]);

  // Periodic server heartbeat & auto-submission reconciliation on clock expiry
  useEffect(() => {
    if (!attempt?._id || attempt.status !== 'in_progress') return undefined;
    const syncNow = async () => {
      try {
        const data = await getAttemptTimerHeartbeat(attempt._id);
        syncTimerState(data.timer, Date.now());
        if (data.timer?.status && data.timer.status !== 'in_progress') {
          setSubmissionReceipt({
            attempt: { ...attempt, status: data.timer.status, submittedAt: data.timer.submittedAt },
            timer: data.timer,
            autoExpired: true,
          });
        }
      } catch {
        // tolerate transient network glitches silently
      }
    };

    const interval = setInterval(syncNow, 20000);
    return () => clearInterval(interval);
  }, [attempt, syncTimerState, setSubmissionReceipt]);

  const activeQuestion = questions[activeIndex] || null;
  const activeQId = activeQuestion ? String(activeQuestion.questionId || activeQuestion._id) : '';
  const activeEntry = activeQId ? responsesByQuestionId[activeQId] || {} : {};
  const paletteStats = useMemo(
    () => summarizeQuestionPalette(questions, responsesByQuestionId),
    [questions, responsesByQuestionId]
  );

  const handleSelectQuestion = async (nextIdx) => {
    if (!navigateTo(nextIdx)) return;
    const nextQ = questions[nextIdx];
    const nextQId = nextQ ? String(nextQ.questionId || nextQ._id) : '';
    const nextEntry = nextQId ? useAttemptStore.getState().responsesByQuestionId[nextQId] : null;
    if (attempt?.status === 'in_progress' && nextQId && (!nextEntry || !nextEntry.revision)) {
      try {
        const res = await saveAttemptQuestionResponse(attempt._id, nextQId, {
          markVisitedOnly: true,
          currentQuestionIndex: nextIdx,
        });
        applyServerSaveAck({
          questionId: nextQId,
          serverResponse: res.response,
          timer: res.timer,
          clientNowMs: Date.now(),
        });
      } catch {
        // visit sync is best-effort
      }
    }
  };

  const handleToggleFlag = async (qId) => {
    if (!attempt || attempt.status !== 'in_progress') return;
    const cur = responsesByQuestionId[qId];
    if (!cur || (attempt.assessmentSnapshot?.reviewPolicy === 'lock_reviewed' && cur.lockedByReview)) return;
    const nextMarked = !cur.flaggedForReview;
    setActionError('');
    try {
      const data = await markAttemptQuestionReview(attempt._id, qId, nextMarked);
      markQuestionFlagLocal(qId, data.response?.markedForReview, data.response?.lockedByReview);
    } catch (err) {
      setActionError(describeError(err, 'Unable to update review marker.'));
    }
  };

  const handleFinalSubmit = async () => {
    if (!attempt?._id || submitting) return;
    setSubmitting(true);
    setActionError('');
    try {
      await flushPendingQueue();
      if (!clientSubmitKeyRef.current) {
        clientSubmitKeyRef.current = `sub_${attempt._id}_${Date.now()}`;
      }
      const receipt = await submitAssessmentAttempt(attempt._id, {
        clientSubmitRequestId: clientSubmitKeyRef.current,
      });
      setSubmitModalOpen(false);
      setSubmissionReceipt(receipt);
    } catch (err) {
      setActionError(describeError(err, 'Unable to finalize submission. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const isSequential = attempt?.assessmentSnapshot?.navigationPolicy === 'sequential';
  const lowTime = attempt?.status === 'in_progress' && remainingSeconds <= 300;

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button type="button" variant="secondary" size="sm" onClick={() => navigate('/dashboard/assessments')}>
              <ArrowLeft className="w-4 h-4 mr-1" /> Assessments
            </Button>
            <PageTitle
              title={attempt?.assessmentSnapshot?.title || instructionsQuery.data?.assessment?.title || 'Assessment Workspace'}
              subtitle={
                attempt
                  ? `Attempt #${attempt.attemptNumber} · ${attempt.totalQuestions} Questions · ${attempt.assessmentSnapshot?.totalMarks || 0} Marks`
                  : 'Review examination instructions and timing rules before starting.'
              }
            />
          </div>

          {attempt && (
            <div className="flex flex-wrap items-center gap-2.5">
              {attempt.status === 'in_progress' && (
                <>
                  <span role="status"
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      saveStatus === 'retrying' || saveStatus === 'error'
                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                        : saveStatus === 'saving'
                        ? 'border-sky-200 bg-sky-50 text-sky-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {saveStatus === 'saving' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {(saveStatus === 'retrying' || saveStatus === 'error') && <CloudOff className="w-3.5 h-3.5" />}
                    {(saveStatus === 'saved' || saveStatus === 'idle') && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {saveStatus === 'saving'
                      ? 'Saving...'
                      : saveStatus === 'retrying'
                      ? 'Retrying offline save...'
                      : saveStatus === 'error'
                      ? 'Save error'
                      : 'All answers saved'}
                  </span>

                  <span role="timer" aria-label="Time remaining"
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-semibold tabular-nums ${
                      lowTime
                        ? 'border-slate-500 bg-canvas text-ink'
                        : 'border-transparent bg-ink text-inverse'
                    }`}
                  >
                    <Clock aria-hidden="true" className="h-4 w-4" />
                    {lowTime && <span className="text-xs">Ending soon</span>}
                    {formatCountdownClock(remainingSeconds)}
                  </span>
                </>
              )}
              {attempt.status !== 'in_progress' && (
                <Badge variant={attempt.status === 'invalidated' ? 'danger' : 'success'}>
                  Status: {String(attempt.status).replace(/_/g, ' ').toUpperCase()}
                </Badge>
              )}
            </div>
          )}
        </div>

        {(actionError || lastError) && (
          <Card className="p-3 border-rose-300 bg-rose-50 text-rose-800 text-xs sm:text-sm flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {actionError || lastError}
            </span>
            {pendingCount > 0 && (
              <Button type="button" size="sm" variant="secondary" onClick={flushPendingQueue}>
                <RefreshCw className="w-3.5 h-3.5 mr-1" /> Retry Save
              </Button>
            )}
          </Card>
        )}

        {/* Pre-Start Instructions Screen */}
        {!attempt && (
          <Card className="p-6 max-w-3xl space-y-5">
            {instructionsQuery.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-slate-600 py-8 justify-center">
                <Loader2 className="w-4 h-4 animate-spin" /> Checking examination eligibility...
              </div>
            ) : instructionsQuery.isError ? (
              <div className="text-sm text-rose-600">{describeError(instructionsQuery.error, 'Assessment unavailable.')}</div>
            ) : (
              (() => {
                const { assessment: info, attemptsUsed, maxAttempts, eligibility } = instructionsQuery.data || {};
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">{info?.title}</h2>
                        {info?.description && <p className="text-sm text-slate-600 mt-1">{info.description}</p>}
                      </div>
                      <Badge variant={eligibility?.eligible ? 'success' : 'warning'}>
                        {eligibility?.eligible ? 'Eligible' : eligibility?.code?.replace(/_/g, ' ')}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <span className="text-slate-500 block">Duration</span>
                        <strong className="text-sm text-slate-900">{info?.durationMinutes} min</strong>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <span className="text-slate-500 block">Questions</span>
                        <strong className="text-sm text-slate-900">{info?.questionCount}</strong>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <span className="text-slate-500 block">Total / Pass Marks</span>
                        <strong className="text-sm text-slate-900">
                          {info?.totalMarks} / {info?.passingMarks}
                        </strong>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <span className="text-slate-500 block">Attempts Used</span>
                        <strong className="text-sm text-slate-900">
                          {attemptsUsed} / {maxAttempts}
                        </strong>
                      </div>
                    </div>

                    {info?.instructions && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm text-slate-700 whitespace-pre-wrap">
                        {info.instructions}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        Navigation: <strong className="capitalize">{info?.navigationPolicy}</strong> · Review:{' '}
                        <strong className="capitalize">{String(info?.reviewPolicy || '').replace(/_/g, ' ')}</strong>
                      </span>

                      <Button
                        type="button"
                        disabled={!eligibility?.eligible || starting}
                        onClick={handleStartOrResume}
                      >
                        <Play className="w-4 h-4 mr-1.5" />
                        {starting
                          ? 'Preparing Paper...'
                          : eligibility?.code === 'RESUME_ACTIVE'
                          ? 'Resume Active Attempt'
                          : 'Start Examination'}
                      </Button>
                    </div>

                    {!eligibility?.eligible && (
                      <p className="text-xs text-amber-700 font-medium">{eligibility?.reason}</p>
                    )}
                  </>
                );
              })()
            )}
          </Card>
        )}

        {/* Submission Receipt View */}
        {attempt && (submissionReceipt || attempt.status !== 'in_progress') && (
          <Card className="p-6 max-w-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {attempt.status === 'auto_submitted'
                    ? 'Examination Auto-Submitted'
                    : attempt.status === 'invalidated'
                    ? 'Attempt Invalidated'
                    : 'Examination Submitted Successfully'}
                </h2>
                <p className="text-xs text-slate-600">
                  Your responses are locked and recorded cleanly with server timestamp verification.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="text-slate-500 block">Status</span>
                <strong className="capitalize text-slate-900">{String(attempt.status).replace(/_/g, ' ')}</strong>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="text-slate-500 block">Questions Answered</span>
                <strong className="text-slate-900">
                  {attempt.answeredCount ?? paletteStats.counts.answered + paletteStats.counts.answeredAndMarked} /{' '}
                  {attempt.totalQuestions}
                </strong>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="text-slate-500 block">Submitted At</span>
                <strong className="text-slate-900">
                  {attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString() : 'Recorded'}
                </strong>
              </div>
            </div>

            <div className="pt-2">
              <Button type="button" onClick={() => navigate('/dashboard/assessments')}>
                Back to Assessments
              </Button>
            </div>
          </Card>
        )}

        {/* Active Split Examination Workspace */}
        {attempt && attempt.status === 'in_progress' && !submissionReceipt && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8 space-y-4">
              {activeQuestion ? (
                <>
                  {activeEntry.lockedByReview && (
                    <Card className="p-3 border-amber-300 bg-amber-50 text-amber-800 text-xs font-medium">
                      This question was marked as reviewed and is locked by assessment policy.
                    </Card>
                  )}

                  <UnifiedQuestionRenderer
                    question={activeQuestion}
                    questionNumber={activeIndex + 1}
                    totalQuestions={questions.length}
                    value={activeEntry.responsePayload || {}}
                    flaggedForReview={Boolean(activeEntry.flaggedForReview)}
                    onChange={(qId, nextPayload) => setAnswerDraft(qId, nextPayload)}
                    onClear={(qId) => clearAnswerDraft(qId)}
                    onToggleFlag={(qId) => handleToggleFlag(qId)}
                    disabled={Boolean(activeEntry.lockedByReview)}
                  />
                </>
              ) : (
                <Card className="p-8 text-center text-sm text-slate-500">No questions loaded in this attempt.</Card>
              )}
            </div>

            <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
              <QuestionNavigation
                questions={questions}
                activeIndex={activeIndex}
                responsesByQuestionId={responsesByQuestionId}
                onSelectIndex={handleSelectQuestion}
                canSelectIndex={isSequential ? canNavigateToIndex : null}
                disablePrev={isSequential && !canNavigateToIndex(activeIndex - 1)}
                disableNext={activeIndex >= questions.length - 1 || (isSequential && !canNavigateToIndex(activeIndex + 1))}
                onPrev={() => handleSelectQuestion(activeIndex - 1)}
                onNext={() => handleSelectQuestion(activeIndex + 1)}
              />

              <Card className="p-4 space-y-3 border-primary-200 bg-primary-50/30">
                <div className="flex items-center justify-between text-xs text-slate-700">
                  <span>Progress</span>
                  <strong>
                    {paletteStats.counts.answered + paletteStats.counts.answeredAndMarked} / {paletteStats.counts.total} Answered
                  </strong>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  className="w-full"
                  disabled={submitting}
                  onClick={() => setSubmitModalOpen(true)}
                >
                  <Send className="w-4 h-4 mr-1.5" />
                  Submit Examination
                </Button>
              </Card>
            </div>
          </div>
        )}
      </div>

      {/* Submit Confirmation Modal */}
      <Modal
        isOpen={submitModalOpen}
        onClose={() => !submitting && setSubmitModalOpen(false)}
        title="Confirm Examination Submission"
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" disabled={submitting} onClick={() => setSubmitModalOpen(false)}>
              Cancel & Continue Exam
            </Button>
            <Button type="button" variant="primary" disabled={submitting} onClick={handleFinalSubmit}>
              {submitting ? 'Submitting...' : 'Confirm & Submit'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm text-slate-700">
          <p>Once submitted, your answers are finalized and cannot be edited further.</p>
          <div className="grid grid-cols-3 gap-2 text-xs text-center">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5">
              <span className="block text-emerald-700">Answered</span>
              <strong className="text-base text-emerald-900">
                {paletteStats.counts.answered + paletteStats.counts.answeredAndMarked}
              </strong>
            </div>
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5">
              <span className="block text-amber-700">Marked</span>
              <strong className="text-base text-amber-900">
                {paletteStats.counts.markedForReview + paletteStats.counts.answeredAndMarked}
              </strong>
            </div>
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5">
              <span className="block text-rose-700">Unanswered</span>
              <strong className="text-base text-rose-900">
                {paletteStats.counts.unanswered + paletteStats.counts.notVisited}
              </strong>
            </div>
          </div>
          {pendingCount > 0 && (
            <p className="text-xs text-amber-700 font-medium">
              {pendingCount} queued answer(s) will be synced immediately before finalizing submission.
            </p>
          )}
        </div>
      </Modal>
    </DashboardLayout>
  );
};

export default ExamWorkspacePage;
