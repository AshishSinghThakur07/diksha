// client/src/components/quizzes/QuizBuilderModal.jsx
// Teacher & Admin Quiz Builder Wizard Modal: Configuration + Question Bank / Seeded Pool Selection (Module 32).

import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Shuffle, Trash2 } from 'lucide-react';
import { Alert, Modal, useToast } from '../feedback';
import { Button, Tabs } from '../ui';
import { Checkbox, Input, NumberInput, SearchInput, Select, Switch, Textarea } from '../forms';
import { Badge } from '../data-display';
import { listQuestionBanks, listQuestions } from '../../services/questionBankService';
import {
  createQuiz,
  describeError,
  getQuizById,
  publishQuiz,
  removeQuizQuestion,
  sampleQuizPool,
  selectQuizQuestions,
  updateQuiz,
} from '../../services/quizService';
import {
  QUIZ_RESULT_VISIBILITY_OPTIONS,
  QUIZ_SCORING_OPTIONS,
  QUIZ_VISIBILITY_OPTIONS,
  TEACHER_QUIZ_TYPES,
  QUIZ_TYPE_META,
  buildQuizDefaults,
  buildQuizPayload,
  quizBuilderSchema,
} from '../../utils/quizPresentation';

export const QuizBuilderModal = ({ isOpen, onClose, quiz = null, meta = {} }) => {
  const [savedId, setSavedId] = useState(quiz?._id ? String(quiz._id) : '');
  const [tab, setTab] = useState('config');
  const [serverError, setServerError] = useState('');
  const [qSearch, setQSearch] = useState('');
  const [poolBankId, setPoolBankId] = useState('');
  const [poolCount, setPoolCount] = useState(5);

  const queryClient = useQueryClient();
  const toast = useToast();

  const detailQuery = useQuery({
    queryKey: ['quiz-builder-detail', savedId],
    queryFn: () => getQuizById(savedId, false),
    enabled: Boolean(isOpen && savedId),
  });

  const activeQuiz = detailQuery.data?.quiz || quiz;
  const activeQuestions = activeQuiz?.questions || [];
  const isLocked = Boolean(activeQuiz?.snapshotLocked || (activeQuiz?.attemptCount || 0) > 0);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(quizBuilderSchema),
    defaultValues: buildQuizDefaults(null),
  });

  useEffect(() => {
    if (!isOpen) return;
    setServerError('');
    setSavedId(quiz?._id ? String(quiz._id) : '');
    setTab('config');
    reset(buildQuizDefaults(quiz || null));
  }, [isOpen, quiz, reset]);

  const selectedVisibility = watch('visibility');
  const selectedScoring = watch('scoringPolicy');
  const selectedSubjectId = watch('subjectId');
  const batchIds = watch('batchIds') || [];

  const questionsQuery = useQuery({
    queryKey: ['quiz-bank-picker', qSearch, selectedSubjectId],
    queryFn: () => listQuestions({ search: qSearch, subjectId: selectedSubjectId, status: 'published', limit: 25 }),
    enabled: Boolean(isOpen && savedId && tab === 'questions'),
  });

  const banksQuery = useQuery({
    queryKey: ['quiz-bank-list'],
    queryFn: () => listQuestionBanks({ status: 'active', limit: 50 }),
    enabled: Boolean(isOpen && savedId && tab === 'questions'),
  });

  const onSaveConfig = async (values) => {
    setServerError('');
    try {
      const payload = buildQuizPayload(values);
      const saved = savedId ? await updateQuiz(savedId, payload) : await createQuiz(payload);
      setSavedId(String(saved._id));
      toast.success(savedId ? 'Quiz configuration updated.' : 'Draft quiz saved. Now add questions.');
      queryClient.invalidateQueries({ queryKey: ['quizzes'] });
      queryClient.invalidateQueries({ queryKey: ['quiz-builder-detail', String(saved._id)] });
      setTab('questions');
    } catch (err) {
      setServerError(describeError(err, 'Could not save quiz configuration.'));
    }
  };

  const addQuestionMutation = useMutation({
    mutationFn: (qId) => selectQuizQuestions(savedId, [{ questionId: qId }], false),
    onSuccess: () => {
      toast.success('Question added to quiz snapshot.');
      queryClient.invalidateQueries({ queryKey: ['quiz-builder-detail', savedId] });
      queryClient.invalidateQueries({ queryKey: ['quizzes'] });
    },
    onError: (err) => toast.error(describeError(err, 'Could not add question.')),
  });

  const removeQuestionMutation = useMutation({
    mutationFn: (qId) => removeQuizQuestion(savedId, qId),
    onSuccess: () => {
      toast.success('Question removed.');
      queryClient.invalidateQueries({ queryKey: ['quiz-builder-detail', savedId] });
      queryClient.invalidateQueries({ queryKey: ['quizzes'] });
    },
    onError: (err) => toast.error(describeError(err, 'Could not remove question.')),
  });

  const sampleMutation = useMutation({
    mutationFn: () =>
      sampleQuizPool(savedId, {
        questionBankId: poolBankId || undefined,
        subjectId: selectedSubjectId || undefined,
        count: Number(poolCount || 5),
        seed: `quiz-${savedId}-${Date.now()}`,
      }),
    onSuccess: (res) => {
      toast.success(`Added ${res.sampledCount} question(s) from pool.`);
      queryClient.invalidateQueries({ queryKey: ['quiz-builder-detail', savedId] });
      queryClient.invalidateQueries({ queryKey: ['quizzes'] });
    },
    onError: (err) => toast.error(describeError(err, 'Could not sample questions from pool.')),
  });

  const publishMutation = useMutation({
    mutationFn: () => publishQuiz(savedId),
    onSuccess: () => {
      toast.success('Quiz published and ready for students.');
      queryClient.invalidateQueries({ queryKey: ['quizzes'] });
      onClose();
    },
    onError: (err) => setServerError(describeError(err, 'Could not publish quiz.')),
  });

  const existingIds = new Set(activeQuestions.map((q) => String(q.questionId)));
  const poolQuestions = (questionsQuery.data?.items || []).filter((q) => !existingIds.has(String(q._id)));

  const toggleBatch = (id) => {
    const cur = new Set(batchIds);
    if (cur.has(id)) cur.delete(id);
    else cur.add(id);
    setValue('batchIds', [...cur], { shouldValidate: true });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={activeQuiz?.title ? `Quiz Builder — ${activeQuiz.title}` : 'Create Practice / Classroom Quiz'}
      size="xl"
    >
      <div className="space-y-4">
        {serverError && <Alert variant="danger" title="Error">{serverError}</Alert>}

        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'config', label: '1. Configuration & Rules' },
            { id: 'questions', label: `2. Questions (${activeQuestions.length})`, disabled: !savedId },
          ]}
        />

        {tab === 'config' && (
          <form onSubmit={handleSubmit(onSaveConfig)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Quiz Title *"
                placeholder="e.g., Kinematics Chapter 1 Practice"
                error={errors.title?.message}
                {...register('title')}
              />
              <Select
                label="Quiz Type"
                error={errors.quizType?.message}
                {...register('quizType')}
              >
                {TEACHER_QUIZ_TYPES.map((t) => (
                  <option key={t} value={t}>{QUIZ_TYPE_META[t]?.label || t}</option>
                ))}
              </Select>

              <Select label="Subject (Optional)" {...register('subjectId')}>
                <option value="">All / Multi-Subject</option>
                {(meta.subjects || []).map((s) => (
                  <option key={s._id} value={String(s._id)}>{s.name}</option>
                ))}
              </Select>

              <Input label="Topics (comma separated)" placeholder="e.g., Vectors, Motion" {...register('topicsText')} />
            </div>

            <Textarea label="Description / Instructions" rows={2} {...register('description')} />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <NumberInput
                label="Duration (minutes, blank = untimed)"
                min={1}
                max={360}
                disabled={isLocked}
                {...register('durationMinutes')}
              />
              <NumberInput
                label="Attempt Limit (0 = unlimited)"
                min={0}
                max={50}
                {...register('attemptLimit')}
              />
              <NumberInput label="Passing Marks" min={0} step="0.5" {...register('passingMarks')} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select label="Audience Visibility" {...register('visibility')}>
                {QUIZ_VISIBILITY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </Select>
              <Select label="Scoring Policy" disabled={isLocked} {...register('scoringPolicy')}>
                {QUIZ_SCORING_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </Select>

              {selectedScoring === 'custom_ratio' && (
                <NumberInput
                  label="Custom Negative Ratio (0 - 1)"
                  min={0}
                  max={1}
                  step="0.05"
                  {...register('customNegativeRatio')}
                />
              )}

              <Select label="Result & Explanation Visibility" {...register('resultVisibility')}>
                {QUIZ_RESULT_VISIBILITY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </Select>
            </div>

            {selectedVisibility === 'batch_restricted' && (
              <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                <span className="text-xs font-semibold text-slate-700 block">Assigned Batches *</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto">
                  {(meta.batches || []).map((b) => (
                    <Checkbox
                      key={b._id}
                      label={b.name}
                      checked={batchIds.includes(String(b._id))}
                      onChange={() => toggleBatch(String(b._id))}
                    />
                  ))}
                </div>
                {errors.batchIds && <p className="text-xs text-rose-600">{errors.batchIds.message}</p>}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <Controller
                name="randomizeQuestions"
                control={control}
                render={({ field }) => (
                  <Switch label="Randomize Questions" checked={field.value} onChange={field.onChange} />
                )}
              />
              <Controller
                name="randomizeOptions"
                control={control}
                render={({ field }) => (
                  <Switch label="Randomize Options" checked={field.value} onChange={field.onChange} />
                )}
              />
              <Controller
                name="showExplanations"
                control={control}
                render={({ field }) => (
                  <Switch label="Show Explanations" checked={field.value} onChange={field.onChange} />
                )}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input type="datetime-local" label="Starts At (optional)" {...register('startsAt')} />
              <Input
                type="datetime-local"
                label="Ends At (optional)"
                error={errors.endsAt?.message}
                {...register('endsAt')}
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : savedId ? 'Update Configuration' : 'Save Draft & Pick Questions'}
              </Button>
            </div>
          </form>
        )}

        {tab === 'questions' && savedId && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[180px]">
                <Select label="Sample from Bank (Optional)" value={poolBankId} onChange={(e) => setPoolBankId(e.target.value)}>
                  <option value="">Any Published Question</option>
                  {(banksQuery.data?.items || []).map((bk) => (
                    <option key={bk._id} value={String(bk._id)}>{bk.name}</option>
                  ))}
                </Select>
              </div>
              <div className="w-28">
                <NumberInput label="Count" min={1} max={50} value={poolCount} onChange={(e) => setPoolCount(e.target.value)} />
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={isLocked || sampleMutation.isPending}
                onClick={() => sampleMutation.mutate()}
              >
                <Shuffle className="w-4 h-4 mr-1.5" />
                {sampleMutation.isPending ? 'Sampling...' : 'Random Sample'}
              </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Question Bank Pool</h4>
                  <SearchInput value={qSearch} onChange={(e) => setQSearch(e.target.value)} placeholder="Search stems..." />
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {poolQuestions.map((q) => (
                    <div key={q._id} className="p-2.5 rounded border border-slate-200 flex items-start justify-between gap-2 text-xs">
                      <div>
                        <p className="font-medium text-slate-800 line-clamp-2">{q.questionText}</p>
                        <div className="flex items-center gap-1.5 mt-1">
                          <Badge variant="neutral">{q.questionType}</Badge>
                          <span className="text-slate-500">{q.marks} pts</span>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={isLocked || addQuestionMutation.isPending}
                        onClick={() => addQuestionMutation.mutate(q._id)}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))}
                  {poolQuestions.length === 0 && (
                    <p className="text-xs text-slate-500 py-4 text-center">No additional published questions found.</p>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Selected Quiz Questions ({activeQuestions.length} · {activeQuiz?.totalMarks || 0} Marks)
                  </h4>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {activeQuestions.map((q, idx) => (
                    <div key={q.questionId} className="p-2.5 rounded border border-slate-200 flex items-start justify-between gap-2 text-xs bg-white">
                      <div>
                        <span className="font-semibold text-primary-700 mr-1">Q{idx + 1}.</span>
                        <span className="text-slate-800">{q.questionSnapshot?.questionText}</span>
                        <div className="text-slate-500 mt-1">{q.questionType} · {q.marks} Marks</div>
                      </div>
                      {!isLocked && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => removeQuestionMutation.mutate(q.questionId)}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                        </Button>
                      )}
                    </div>
                  ))}
                  {activeQuestions.length === 0 && (
                    <p className="text-xs text-slate-500 py-4 text-center">Add or sample at least 1 question before publishing.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-slate-100">
              <Button type="button" variant="secondary" onClick={() => setTab('config')}>Back to Config</Button>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
                {activeQuiz?.status === 'draft' && (
                  <Button
                    type="button"
                    disabled={activeQuestions.length === 0 || publishMutation.isPending}
                    onClick={() => publishMutation.mutate()}
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" />
                    {publishMutation.isPending ? 'Publishing...' : 'Publish Quiz'}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
