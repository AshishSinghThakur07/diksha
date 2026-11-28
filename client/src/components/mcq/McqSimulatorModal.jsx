// client/src/components/mcq/McqSimulatorModal.jsx
// Interactive Staff MCQ Engine Simulator integrating Module 26 Question Bank with Module 27 Renderer, Palette & Server Scoring.

import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Play, RotateCcw, Shuffle } from 'lucide-react';
import { Alert, Modal, useToast } from '../feedback';
import { Button, Card } from '../ui';
import { Badge } from '../data-display';
import { Select, Switch } from '../forms';
import {
  describeError,
  evaluateMcqPreview,
  previewMcqDelivery,
} from '../../services/mcqEngineService';
import { useMcqSessionStore } from '../../stores/useMcqSessionStore';
import { MCQQuestionRenderer } from './MCQQuestionRenderer';
import { QuestionNavigation } from './QuestionNavigation';

export const McqSimulatorModal = ({
  isOpen,
  onClose,
  questionIds = [],
  questionBankId = '',
  title = 'MCQ Engine Simulator',
}) => {
  const toast = useToast();
  const {
    questions,
    activeIndex,
    responsesByQuestionId,
    initSession,
    goToQuestion,
    nextQuestion,
    prevQuestion,
    setSelection,
    clearResponse,
    toggleFlag,
    resetSession,
  } = useMcqSessionStore();

  const [seed, setSeed] = useState('staff-preview-1');
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [maskOptionIds, setMaskOptionIds] = useState(true);
  const [partialMode, setPartialMode] = useState('partial_proportional');
  const [evalResult, setEvalResult] = useState(null);

  const loadMutation = useMutation({
    mutationFn: () =>
      previewMcqDelivery({
        ...(questionIds.length ? { questionIds } : {}),
        ...(questionBankId && !questionIds.length ? { questionBankId } : {}),
        seed,
        shuffleQuestions,
        shuffleOptions,
        maskOptionIds,
      }),
    onSuccess: (data) => {
      setEvalResult(null);
      initSession(data.questions || []);
    },
    onError: (err) => toast.error(describeError(err, 'Failed to load MCQ delivery preview.')),
  });

  useEffect(() => {
    if (!isOpen) {
      resetSession();
      setEvalResult(null);
      return;
    }
    if (questionIds.length > 0 || questionBankId) {
      loadMutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const evalMutation = useMutation({
    mutationFn: () =>
      evaluateMcqPreview({
        items: questions.map((q) => ({
          questionId: String(q.questionId),
          version: q.version,
          selectedOptionIds: responsesByQuestionId[String(q.questionId)]?.selectedOptionIds || [],
        })),
        seed,
        shuffleQuestions,
        shuffleOptions,
        maskOptionIds,
        includeAnswerKey: true,
        policy: { partialMarkingMode: partialMode },
      }),
    onSuccess: (data) => {
      setEvalResult(data);
      toast.success(`Server score: ${data.summary.totalMarksObtained} / ${data.summary.totalMaxMarks}`);
    },
    onError: (err) => toast.error(describeError(err, 'Evaluation failed.')),
  });

  const activeQuestion = questions[activeIndex] || null;
  const activeId = activeQuestion ? String(activeQuestion.questionId) : '';
  const activeState = responsesByQuestionId[activeId] || { selectedOptionIds: [], flaggedForReview: false };
  const activeBreakdown = evalResult?.breakdown?.find((b) => String(b.questionId) === activeId) || null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={title}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={loadMutation.isPending}
              onClick={() => {
                setSeed(`staff-preview-${Date.now()}`);
                setTimeout(() => loadMutation.mutate(), 0);
              }}
            >
              <Shuffle className="w-3.5 h-3.5 mr-1.5" />
              Reshuffle Seed
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => loadMutation.mutate()}>
              <RotateCcw className="w-3.5 h-3.5 mr-1" />
              Reload
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Close
            </Button>
            {questions.length > 0 && (
              <Button
                type="button"
                loading={evalMutation.isPending}
                onClick={() => evalMutation.mutate()}
              >
                <Play className="w-3.5 h-3.5 mr-1.5" />
                Evaluate Server-Side
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Simulator Policy & Randomization Bar */}
        <Card className="p-3.5 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <Switch label="Shuffle Questions" checked={shuffleQuestions} onChange={(e) => setShuffleQuestions(e.target.checked)} />
            <Switch label="Shuffle Options" checked={shuffleOptions} onChange={(e) => setShuffleOptions(e.target.checked)} />
            <Switch label="Mask Option IDs" checked={maskOptionIds} onChange={(e) => setMaskOptionIds(e.target.checked)} />
          </div>
          <div className="min-w-[200px]">
            <Select label="Partial Marking Policy" placeholder="" value={partialMode} onChange={(e) => setPartialMode(e.target.value)}>
              <option value="partial_proportional">Partial Proportional</option>
              <option value="all_or_nothing">All or Nothing</option>
              <option value="partial_net">Partial Net Deduction</option>
            </Select>
          </div>
        </Card>

        {evalResult && (
          <Alert variant="success" title="Authoritative Server Evaluation Result">
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
              <span className="inline-flex items-center gap-1 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Score: {evalResult.summary.totalMarksObtained} / {evalResult.summary.totalMaxMarks} ({evalResult.summary.percentage}%)
              </span>
              <Badge variant="success">Correct: {evalResult.summary.correctCount}</Badge>
              <Badge variant="warning">Partial: {evalResult.summary.partialCount}</Badge>
              <Badge variant="danger">Wrong: {evalResult.summary.incorrectCount}</Badge>
              <Badge variant="neutral">Unanswered: {evalResult.summary.unansweredCount}</Badge>
            </div>
          </Alert>
        )}

        {loadMutation.isPending ? (
          <div className="py-12 text-center text-sm text-slate-500">Generating randomized key-stripped MCQ delivery...</div>
        ) : !activeQuestion ? (
          <div className="py-12 text-center text-sm text-slate-500">Select MCQ questions to launch simulation.</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-8 space-y-3">
              <MCQQuestionRenderer
                question={activeQuestion}
                questionNumber={activeIndex + 1}
                totalQuestions={questions.length}
                selectedOptionIds={activeState.selectedOptionIds}
                flaggedForReview={activeState.flaggedForReview}
                onChangeSelection={setSelection}
                onClearSelection={clearResponse}
                onToggleFlag={toggleFlag}
                disabled={Boolean(evalResult)}
                showCorrectKey={Boolean(evalResult)}
                correctOptionIds={activeBreakdown?.correctOptionIds || []}
                explanation={activeBreakdown?.explanation || ''}
              />
              {activeBreakdown && (
                <div className="text-xs text-slate-600 px-1">
                  Result: <strong className="uppercase">{activeBreakdown.evaluationStatus}</strong> ({activeBreakdown.awardedMarks} / {activeBreakdown.maxMarks} marks)
                </div>
              )}
            </div>

            <div className="lg:col-span-4 lg:sticky lg:top-2">
              <QuestionNavigation
                questions={questions}
                activeIndex={activeIndex}
                responsesByQuestionId={responsesByQuestionId}
                onSelectIndex={goToQuestion}
                onPrev={prevQuestion}
                onNext={nextQuestion}
              />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
