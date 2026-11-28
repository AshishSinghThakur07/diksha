// client/src/components/assessments/AssessmentBuilderModal.jsx
// 4-Step Assessment Builder Wizard Modal (Scope & Batches -> Questions & Snapshots -> Policies -> Schedule & Publish).

import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CheckCircle2, Eye, Plus, Play, ShieldCheck, Trash2 } from 'lucide-react';
import { Alert, Modal, useToast } from '../feedback';
import { Button, Tabs } from '../ui';
import { Checkbox, Input, NumberInput, Select, Switch, Textarea } from '../forms';
import { Badge } from '../data-display';
import { AssessmentQuestionPickerModal } from './AssessmentQuestionPickerModal';
import {
  createAssessment,
  describeError,
  getAssessmentById,
  publishAssessment,
  removeAssessmentQuestion,
  reorderAssessmentQuestions,
  updateAssessment,
  updateAssessmentQuestionItem,
  validateAssessmentConfig,
} from '../../services/assessmentService';
import {
  ASSESSMENT_TYPES,
  ASSESSMENT_TYPE_META,
  NAVIGATION_POLICY_OPTIONS,
  NEGATIVE_POLICY_OPTIONS,
  RESULT_RELEASE_OPTIONS,
  REVIEW_POLICY_OPTIONS,
  SUBMISSION_POLICY_OPTIONS,
  VISIBILITY_OPTIONS,
  assessmentFormSchema,
  buildAssessmentDefaults,
  buildAssessmentPayload,
} from '../../utils/assessmentPresentation';
import { QUESTION_TYPE_META, canShowAcademicFilterSubject } from '../../utils/questionBankPresentation';

export const AssessmentBuilderModal = ({
  isOpen,
  onClose,
  assessment = null,
  meta = {},
  onOpenPreview,
}) => {
  const [savedId, setSavedId] = useState(assessment?._id ? String(assessment._id) : '');
  const [step, setStep] = useState('scope');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [serverError, setServerError] = useState('');
  const [validationResult, setValidationResult] = useState(null);

  const isEdit = Boolean(savedId);
  const queryClient = useQueryClient();
  const toast = useToast();

  const detailQuery = useQuery({
    queryKey: ['assessment-builder-detail', savedId],
    queryFn: () => getAssessmentById(savedId, true),
    enabled: Boolean(isOpen && savedId),
  });

  const activeAssessment = detailQuery.data?.assessment || assessment;
  const activeQuestions = detailQuery.data?.questions || [];
  const isLocked = Boolean(
    activeAssessment && (activeAssessment.snapshotLocked || activeAssessment.status !== 'draft' || (activeAssessment.attemptCount || 0) > 0)
  );

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(assessmentFormSchema),
    defaultValues: buildAssessmentDefaults(null),
  });

  useEffect(() => {
    if (!isOpen) return;
    setServerError('');
    setValidationResult(null);
    const nextId = assessment?._id ? String(assessment._id) : '';
    setSavedId(nextId);
    setStep('scope');
    reset(buildAssessmentDefaults(assessment || null));
  }, [isOpen, assessment, reset]);

  useEffect(() => {
    if (!isOpen || !detailQuery.data?.assessment) return;
    reset(buildAssessmentDefaults(detailQuery.data.assessment));
  }, [isOpen, detailQuery.data, reset]);

  const watchBranchId = watch('branchId');
  const watchCourseId = watch('courseId');
  const watchSubjectId = watch('subjectId');
  const watchBatchIds = watch('batchIds') || [];
  const watchVisibility = watch('visibility');
  const watchNegPolicy = watch('negativeMarkingPolicy');

  const filteredSubjects = useMemo(() => {
    const allSubjects = meta.subjects || [];
    const links = meta.courseSubjects || [];
    return allSubjects.filter((s) => canShowAcademicFilterSubject(watchCourseId, s._id, links));
  }, [meta.subjects, meta.courseSubjects, watchCourseId]);

  const filteredBatches = useMemo(() => {
    const allBatches = meta.batches || [];
    if (!watchBranchId) return allBatches;
    return allBatches.filter((b) => String(b.branchId) === String(watchBranchId));
  }, [meta.batches, watchBranchId]);

  useEffect(() => {
    if (!watchCourseId || !watchSubjectId) return;
    if (!canShowAcademicFilterSubject(watchCourseId, watchSubjectId, meta.courseSubjects || [])) {
      setValue('subjectId', '');
    }
  }, [watchCourseId, watchSubjectId, meta.courseSubjects, setValue]);

  const refreshQueries = (idToRefresh = savedId) => {
    queryClient.invalidateQueries({ queryKey: ['assessments'] });
    queryClient.invalidateQueries({ queryKey: ['assessment-summary'] });
    if (idToRefresh) {
      queryClient.invalidateQueries({ queryKey: ['assessment-builder-detail', idToRefresh] });
      queryClient.invalidateQueries({ queryKey: ['assessment-detail', idToRefresh] });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async ({ values, nextStep = null }) => {
      const payload = buildAssessmentPayload(values, {
        isEdit,
        expectedUpdatedAt: activeAssessment?.updatedAt || null,
      });
      if (isEdit) {
        const updated = await updateAssessment(savedId, payload);
        return { assessment: updated, nextStep };
      }
      const res = await createAssessment(payload);
      return { assessment: res.assessment, nextStep };
    },
    onSuccess: ({ assessment: doc, nextStep }) => {
      const newId = String(doc._id);
      setSavedId(newId);
      setServerError('');
      refreshQueries(newId);
      toast.success(isEdit ? 'Assessment draft updated.' : 'Assessment draft created. Add questions next.');
      if (nextStep) setStep(nextStep);
    },
    onError: (err) => {
      setServerError(describeError(err, 'Could not save assessment.'));
    },
  });

  const removeQuestionMut = useMutation({
    mutationFn: (questionId) => removeAssessmentQuestion(savedId, questionId),
    onSuccess: () => {
      refreshQueries(savedId);
      toast.success('Question removed from assessment.');
    },
    onError: (err) => toast.error(describeError(err, 'Failed to remove question.')),
  });

  const reorderMut = useMutation({
    mutationFn: (orderedIds) => reorderAssessmentQuestions(savedId, orderedIds),
    onSuccess: () => refreshQueries(savedId),
    onError: (err) => toast.error(describeError(err, 'Failed to reorder questions.')),
  });

  const updateItemMarksMut = useMutation({
    mutationFn: ({ questionId, marks }) => updateAssessmentQuestionItem(savedId, questionId, { marks }),
    onSuccess: () => refreshQueries(savedId),
    onError: (err) => toast.error(describeError(err, 'Could not update marks.')),
  });

  const validateMut = useMutation({
    mutationFn: () => validateAssessmentConfig(savedId),
    onSuccess: (data) => setValidationResult(data),
    onError: (err) => toast.error(describeError(err, 'Validation check failed.')),
  });

  const publishMut = useMutation({
    mutationFn: () => publishAssessment(savedId, {}),
    onSuccess: (doc) => {
      toast.success(doc.status === 'scheduled' ? 'Assessment scheduled for release.' : 'Assessment published cleanly!');
      refreshQueries(savedId);
      onClose();
    },
    onError: (err) => setServerError(describeError(err, 'Publish failed.')),
  });

  const toggleBatch = (bid) => {
    const next = watchBatchIds.includes(bid) ? watchBatchIds.filter((x) => x !== bid) : [...watchBatchIds, bid];
    setValue('batchIds', next);
  };

  const moveQuestion = (index, delta) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= activeQuestions.length) return;
    const copy = activeQuestions.map((q) => String(q.questionId));
    [copy[index], copy[targetIdx]] = [copy[targetIdx], copy[index]];
    reorderMut.mutate(copy);
  };

  const handleSave = (nextStep = null) =>
    handleSubmit((values) => saveMutation.mutate({ values, nextStep }))();

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="xl"
        title={isEdit ? `Assessment Builder — ${activeAssessment?.title || ''}` : 'Create New Assessment'}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2">
              {isEdit && onOpenPreview && (
                <Button type="button" variant="secondary" size="sm" onClick={() => onOpenPreview(savedId)}>
                  <Eye className="w-3.5 h-3.5 mr-1" /> Preview Paper
                </Button>
              )}
              {isEdit && step === 'publish' && (
                <Button type="button" variant="secondary" size="sm" loading={validateMut.isPending} onClick={() => validateMut.mutate()}>
                  <ShieldCheck className="w-3.5 h-3.5 mr-1" /> Validate Config
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Close
              </Button>
              {!isLocked && (
                <Button
                  type="button"
                  variant={step === 'publish' && isEdit ? 'secondary' : 'primary'}
                  loading={saveMutation.isPending || isSubmitting}
                  onClick={() => handleSave(step === 'scope' && !isEdit ? 'questions' : null)}
                >
                  {isEdit ? 'Save Configuration' : 'Create Draft & Continue'}
                </Button>
              )}
              {isEdit && !isLocked && step === 'publish' && (
                <Button type="button" loading={publishMut.isPending} onClick={() => publishMut.mutate()}>
                  <Play className="w-3.5 h-3.5 mr-1" /> Publish Assessment
                </Button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {serverError && (
            <Alert variant="error" title="Error">
              {serverError}
            </Alert>
          )}

          {isLocked && (
            <Alert variant="info" title="Immutable Snapshot Active">
              This assessment is {activeAssessment?.status}. Structural questions and marks are frozen to preserve attempt integrity. Fork a Draft Revision from Details to edit questions.
            </Alert>
          )}

          <Tabs
            activeKey={step}
            onChange={(nextKey) => {
              if (!isEdit && nextKey !== 'scope') {
                toast.error('Save the draft configuration first before adding questions.');
                return;
              }
              setStep(nextKey);
            }}
            tabs={[
              { key: 'scope', label: '1. Scope & Batches' },
              { key: 'questions', label: `2. Questions (${activeQuestions.length})` },
              { key: 'policies', label: '3. Marks & Policies' },
              { key: 'publish', label: '4. Schedule & Publish' },
            ]}
          />

          <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
            {step === 'scope' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <Input label="Assessment Title" required placeholder="e.g. NEET Unit Test — Thermodynamics" {...register('title')} error={errors.title?.message} />
                  </div>
                  <Select label="Assessment Type" placeholder="" {...register('assessmentType')}>
                    {ASSESSMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {ASSESSMENT_TYPE_META[t]?.label || t}
                      </option>
                    ))}
                  </Select>
                </div>

                <Textarea label="Description (optional)" rows={2} placeholder="Brief overview for faculty & students..." {...register('description')} />
                <Textarea label="Candidate Instructions" rows={3} placeholder="Rules shown prior to test start (marking scheme, calculator rules, etc.)..." {...register('instructions')} />

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <Select label="Branch Scope" placeholder="" {...register('branchId')}>
                    <option value="">Institute-Wide</option>
                    {(meta.branches || []).map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                  <Select label="Academic Session" placeholder="" {...register('academicSessionId')}>
                    <option value="">Any Session</option>
                    {(meta.sessions || []).map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                  <Select label="Course" placeholder="" {...register('courseId')}>
                    <option value="">All Courses</option>
                    {(meta.courses || []).map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                  <Select label="Subject" placeholder="" {...register('subjectId')}>
                    <option value="">All Subjects</option>
                    {filteredSubjects.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input label="Chapter Numbers (comma-separated)" placeholder="e.g. 1, 2, 4" {...register('chaptersInput')} />
                  <Input label="Topics (comma-separated)" placeholder="e.g. Laws of Motion, Work & Energy" {...register('topicsInput')} />
                </div>

                <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/60">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Select label="Audience Visibility" placeholder="" {...register('visibility')}>
                      {VISIBILITY_OPTIONS.map((v) => (
                        <option key={v.value} value={v.value}>
                          {v.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  {watchVisibility === 'batch_restricted' && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-700">Assigned Batches ({watchBatchIds.length} selected)</p>
                      {filteredBatches.length === 0 ? (
                        <p className="text-xs text-slate-500">No active batches available for the selected branch.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                          {filteredBatches.map((b) => (
                            <div key={b._id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                              <Checkbox
                                label={`${b.name} (${b.batchCode})`}
                                checked={watchBatchIds.includes(String(b._id))}
                                onChange={() => toggleBatch(String(b._id))}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {step === 'questions' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-xs text-slate-700 space-y-0.5">
                    <p className="font-semibold text-slate-900">
                      Snapshot Summary: {activeAssessment?.questionCount || 0} Question(s) · {activeAssessment?.totalMarks || 0} Total Marks
                    </p>
                    <p className="text-slate-500">
                      Questions added here are frozen by version so Question Bank edits never alter this test.
                    </p>
                  </div>
                  {!isLocked && (
                    <Button type="button" size="sm" onClick={() => setPickerOpen(true)}>
                      <Plus className="w-4 h-4 mr-1" /> Select / Sample Questions
                    </Button>
                  )}
                </div>

                {activeQuestions.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-xl">
                    No questions selected yet. Use Select / Sample Questions to compose this paper.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                    {activeQuestions.map((item, idx) => (
                      <div key={item._id} className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-slate-800">Q{idx + 1}</span>
                            <Badge variant={QUESTION_TYPE_META[item.questionType]?.badge || 'neutral'}>
                              {QUESTION_TYPE_META[item.questionType]?.label || item.questionType}
                            </Badge>
                            <span className="text-slate-500">Frozen qv{item.questionVersion}</span>
                          </div>
                          <p className="text-sm text-slate-900 mt-1 line-clamp-2">{item.questionSnapshot?.questionText}</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <NumberInput
                            label=""
                            step="0.25"
                            min={0.25}
                            max={1000}
                            className="w-20"
                            disabled={isLocked}
                            defaultValue={item.marks}
                            onBlur={(e) => {
                              const nextM = Number(e.target.value);
                              if (!isLocked && Number.isFinite(nextM) && nextM >= 0.25 && nextM !== item.marks) {
                                updateItemMarksMut.mutate({ questionId: item.questionId, marks: nextM });
                              }
                            }}
                          />
                          {!isLocked && (
                            <>
                              <Button type="button" variant="ghost" size="sm" disabled={idx === 0} onClick={() => moveQuestion(idx, -1)}>
                                <ArrowUp className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={idx === activeQuestions.length - 1}
                                onClick={() => moveQuestion(idx, 1)}
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removeQuestionMut.mutate(item.questionId)}
                              >
                                <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {step === 'policies' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <NumberInput label="Duration (Minutes)" required min={1} max={1440} {...register('durationMinutes')} error={errors.durationMinutes?.message} />
                  <NumberInput label="Passing Marks" step="0.25" min={0} max={50000} {...register('passingMarks')} error={errors.passingMarks?.message} />
                  <NumberInput label="Max Attempts Allowed" min={1} max={100} {...register('maxAttempts')} error={errors.maxAttempts?.message} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select label="Negative Marking Policy" placeholder="" {...register('negativeMarkingPolicy')}>
                    {NEGATIVE_POLICY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                  {watchNegPolicy === 'custom_ratio' && (
                    <NumberInput label="Custom Negative Ratio (0 to 1)" step="0.05" min={0} max={1} {...register('customNegativeRatio')} />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select label="Navigation Policy" placeholder="" {...register('navigationPolicy')}>
                    {NAVIGATION_POLICY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                  <Select label="Review Policy" placeholder="" {...register('reviewPolicy')}>
                    {REVIEW_POLICY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                  <Select label="Result Release Policy" placeholder="" {...register('resultReleasePolicy')}>
                    {RESULT_RELEASE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                  <Select label="Submission Policy" placeholder="" {...register('submissionPolicy')}>
                    {SUBMISSION_POLICY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="flex flex-wrap gap-6 pt-1">
                  <Controller
                    control={control}
                    name="shuffleQuestions"
                    render={({ field }) => (
                      <Switch label="Randomize Question Order per Attempt" checked={Boolean(field.value)} onChange={(e) => field.onChange(e.target.checked)} />
                    )}
                  />
                  <Controller
                    control={control}
                    name="shuffleOptions"
                    render={({ field }) => (
                      <Switch label="Randomize MCQ Options / Matching Columns" checked={Boolean(field.value)} onChange={(e) => field.onChange(e.target.checked)} />
                    )}
                  />
                </div>
              </div>
            )}

            {step === 'publish' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input type="datetime-local" label="Scheduled Auto-Publish Time (Optional)" {...register('scheduledPublishAt')} />
                  <NumberInput label="Late Start Grace (Minutes)" min={0} max={180} {...register('lateStartGraceMinutes')} error={errors.lateStartGraceMinutes?.message} />
                  <Input type="datetime-local" label="Availability Window Start (Optional)" {...register('startsAt')} />
                  <Input type="datetime-local" label="Availability Window End (Optional)" {...register('endsAt')} error={errors.endsAt?.message} />
                </div>

                {validationResult && (
                  <Alert
                    variant={validationResult.valid ? 'success' : 'warning'}
                    title={validationResult.valid ? 'Ready to Publish' : 'Configuration Issues Detected'}
                  >
                    {validationResult.valid ? (
                      <div className="flex items-center gap-2 text-xs">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        Validated {validationResult.summary.questionCount} questions totaling {validationResult.summary.computedTotalMarks} marks.
                      </div>
                    ) : (
                      <ul className="list-disc pl-4 text-xs space-y-1">
                        {validationResult.issues.map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    )}
                  </Alert>
                )}
              </div>
            )}
          </form>
        </div>
      </Modal>

      {isEdit && (
        <AssessmentQuestionPickerModal
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          assessment={activeAssessment}
          existingQuestionIds={activeQuestions.map((q) => q.questionId)}
          meta={meta}
          onUpdated={() => refreshQueries(savedId)}
        />
      )}
    </>
  );
};
