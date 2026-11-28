// client/src/components/questionBank/QuestionEditorModal.jsx
// Full Question Create/Edit Modal using React Hook Form + Zod, Module 21 attachments,
// duplicate detection warning, and optimistic concurrency conflict feedback (Module 26).

import { useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, FileText, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Alert, Modal, useToast } from '../feedback';
import { Button } from '../ui';
import { Checkbox, Input, NumberInput, Select, Switch, Textarea } from '../forms';
import { Badge } from '../data-display';
import { FilePreviewModal, FileUploadZone } from '../files';
import {
  checkQuestionDuplicate,
  createQuestion,
  describeError,
  getQuestionById,
  updateQuestion,
} from '../../services/questionBankService';
import {
  ADVANCED_STRUCTURED_TYPES,
  OPTION_BASED_TYPES,
  QUESTION_TYPES,
  QUESTION_TYPE_META,
  buildAdvancedEditorDefaults,
  buildQuestionEditorDefaults,
  buildQuestionPayload,
  canShowAcademicFilterSubject,
  createDefaultAdvancedEditorConfig,
  createEmptyOption,
  createTrueFalseOptions,
  questionEditorSchema,
  validateAdvancedEditorConfig,
} from '../../utils/questionBankPresentation';
import { AdvancedTypeEditorFields } from '../questions/advanced';

export const QuestionEditorModal = ({
  isOpen,
  onClose,
  question = null,
  meta = {},
  defaultBankId = '',
}) => {
  const isEdit = Boolean(question?._id);
  const queryClient = useQueryClient();
  const toast = useToast();

  const [attachments, setAttachments] = useState([]);
  const [previewFile, setPreviewFile] = useState(null);
  const [serverError, setServerError] = useState('');
  const [duplicateInfo, setDuplicateInfo] = useState(null);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [advancedConfig, setAdvancedConfig] = useState(() => createDefaultAdvancedEditorConfig('matching'));

  const detailQuery = useQuery({
    queryKey: ['question-detail', question?._id],
    queryFn: () => getQuestionById(question._id, { includeAnswerKey: true }),
    enabled: Boolean(isOpen && isEdit && question?._id),
  });

  const activeQuestion = isEdit ? detailQuery.data || question : null;

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(questionEditorSchema),
    defaultValues: buildQuestionEditorDefaults(null),
  });

  const { fields, append, remove, replace } = useFieldArray({
    control,
    name: 'options',
  });

  useEffect(() => {
    if (!isOpen) return;
    setServerError('');
    setDuplicateInfo(null);
    setAllowDuplicate(false);

    if (isEdit && activeQuestion) {
      reset(buildQuestionEditorDefaults(activeQuestion));
      setAdvancedConfig(buildAdvancedEditorDefaults(activeQuestion));
      setAttachments(activeQuestion.attachments || []);
    } else if (!isEdit) {
      const defaults = buildQuestionEditorDefaults(null);
      if (defaultBankId) defaults.questionBankId = String(defaultBankId);
      reset(defaults);
      setAdvancedConfig(createDefaultAdvancedEditorConfig('matching'));
      setAttachments([]);
    }
  }, [isOpen, isEdit, activeQuestion, defaultBankId, reset]);

  const watchType = watch('questionType');
  const watchCourseId = watch('courseId');
  const watchSubjectId = watch('subjectId');
  const watchQuestionText = watch('questionText');
  const watchOptions = watch('options');

  const isOptionType = OPTION_BASED_TYPES.has(watchType);
  const isAdvancedStructuredType = ADVANCED_STRUCTURED_TYPES.has(watchType);
  const isImageChoiceMode =
    watchType === 'image_based' && ['single_choice', 'multiple_choice'].includes(advancedConfig?.imageInteractionMode || 'single_choice');
  const isTrueFalse = watchType === 'true_false';

  const filteredSubjects = useMemo(() => {
    const allSubjects = meta.subjects || [];
    const links = meta.courseSubjects || [];
    return allSubjects.filter((s) => canShowAcademicFilterSubject(watchCourseId, s._id, links));
  }, [meta.subjects, meta.courseSubjects, watchCourseId]);

  useEffect(() => {
    if (!watchCourseId || !watchSubjectId) return;
    if (!canShowAcademicFilterSubject(watchCourseId, watchSubjectId, meta.courseSubjects || [])) {
      setValue('subjectId', '');
    }
  }, [watchCourseId, watchSubjectId, meta.courseSubjects, setValue]);

  const handleAdvancedConfigChange = (nextCfg) => {
    setAdvancedConfig(nextCfg);
    if (watchType === 'image_based') {
      const nextMode = nextCfg?.imageInteractionMode || 'single_choice';
      if (['single_choice', 'multiple_choice'].includes(nextMode)) {
        const current = watchOptions || [];
        if (current.length < 2) {
          replace([createEmptyOption(0), createEmptyOption(1), createEmptyOption(2), createEmptyOption(3)]);
        } else if (nextMode === 'single_choice') {
          let foundFirst = false;
          replace(
            current.map((opt) => {
              if (opt.isCorrect && !foundFirst) {
                foundFirst = true;
                return opt;
              }
              return { ...opt, isCorrect: false };
            })
          );
        }
      }
    }
  };

  const handleQuestionTypeChange = (nextType) => {
    setValue('questionType', nextType, { shouldValidate: true });
    setDuplicateInfo(null);
    if (nextType === 'true_false') {
      replace(createTrueFalseOptions());
    } else if (OPTION_BASED_TYPES.has(nextType) || nextType === 'image_based') {
      const current = watchOptions || [];
      if (current.length < 2 || current.every((o) => o.optionId === 'opt_true' || o.optionId === 'opt_false')) {
        replace([createEmptyOption(0), createEmptyOption(1), createEmptyOption(2), createEmptyOption(3)]);
      } else if (nextType === 'single_choice') {
        let foundFirst = false;
        replace(
          current.map((opt) => {
            if (opt.isCorrect && !foundFirst) {
              foundFirst = true;
              return opt;
            }
            return { ...opt, isCorrect: false };
          })
        );
      }
    } else {
      replace([]);
    }
    if (ADVANCED_STRUCTURED_TYPES.has(nextType)) {
      setAdvancedConfig((prev) => ({
        ...createDefaultAdvancedEditorConfig(nextType),
        ...prev,
        subQuestions:
          nextType === 'multi_part' && (!Array.isArray(prev?.subQuestions) || prev.subQuestions.length < 2)
            ? createDefaultAdvancedEditorConfig('multi_part').subQuestions
            : prev?.subQuestions || createDefaultAdvancedEditorConfig(nextType).subQuestions,
      }));
    }
  };

  const handleToggleOptionCorrect = (targetIndex) => {
    const current = watchOptions || [];
    const isImageSingle = watchType === 'image_based' && (advancedConfig?.imageInteractionMode || 'single_choice') === 'single_choice';
    if (watchType === 'single_choice' || watchType === 'true_false' || isImageSingle) {
      replace(
        current.map((opt, idx) => ({
          ...opt,
          isCorrect: idx === targetIndex,
        }))
      );
    } else {
      setValue(`options.${targetIndex}.isCorrect`, !current[targetIndex]?.isCorrect, { shouldValidate: true });
    }
  };

  const duplicateMutation = useMutation({
    mutationFn: (payload) => checkQuestionDuplicate(payload),
    onSuccess: (data) => {
      setDuplicateInfo(data);
      if (!data.hasDuplicate) {
        toast.success('No duplicate questions found in this institute.');
      }
    },
    onError: (err) => toast.error(describeError(err, 'Failed to check for duplicates.')),
  });

  const handleManualDuplicateCheck = () => {
    if (!watchQuestionText || String(watchQuestionText).trim().length < 3) {
      toast.error('Enter at least 3 characters of the question stem before checking duplicates.');
      return;
    }
    duplicateMutation.mutate({
      subjectId: watchSubjectId || null,
      questionType: watchType,
      questionText: String(watchQuestionText).trim(),
      options: (isOptionType || isImageChoiceMode)
        ? (watchOptions || [])
            .filter((o) => String(o.text || '').trim())
            .map((o, idx) => ({ optionId: o.optionId || `opt_${idx + 1}`, text: o.text.trim(), order: idx + 1 }))
        : [],
      excludeQuestionId: isEdit ? activeQuestion._id : null,
    });
  };

  const saveMutation = useMutation({
    mutationFn: async (formValues) => {
      const payload = buildQuestionPayload(formValues, {
        attachmentFileIds: attachments.map((f) => String(f.id || f._id)),
        isEdit,
        expectedUpdatedAt: activeQuestion?.updatedAt || null,
        allowDuplicate,
        advancedConfig,
      });
      if (isEdit) {
        return updateQuestion(activeQuestion._id, payload);
      }
      return createQuestion(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['questions'] });
      queryClient.invalidateQueries({ queryKey: ['question-summary'] });
      queryClient.invalidateQueries({ queryKey: ['question-banks'] });
      queryClient.invalidateQueries({ queryKey: ['question-bank-meta'] });
      if (isEdit && activeQuestion?._id) {
        queryClient.invalidateQueries({ queryKey: ['question-detail', activeQuestion._id] });
        queryClient.invalidateQueries({ queryKey: ['question-versions', activeQuestion._id] });
      }
      toast.success(isEdit ? 'Question updated and new version saved.' : 'Question created in question bank.');
      onClose();
    },
    onError: (err) => {
      const msg = describeError(err, 'Could not save question.');
      setServerError(msg);
      if (err?.response?.data?.code === 'DUPLICATE_QUESTION') {
        setDuplicateInfo({ hasDuplicate: true, duplicateCount: 1, matches: [] });
      }
    },
  });

  const onSubmit = (values) => {
    setServerError('');
    const advValidation = validateAdvancedEditorConfig(values.questionType, advancedConfig, {
      attachmentCount: attachments.length,
      options: values.options || [],
      acceptedAnswersText: values.acceptedAnswersText || '',
    });
    if (!advValidation.valid) {
      setServerError(advValidation.message);
      return;
    }
    saveMutation.mutate(values);
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="xl"
        title={isEdit ? `Edit Question (v${activeQuestion?.version || 1})` : 'Create New Question'}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3 w-full">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={duplicateMutation.isPending}
              onClick={handleManualDuplicateCheck}
            >
              Check Duplicate
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="question-editor-form"
                loading={saveMutation.isPending || isSubmitting}
                disabled={isEdit && detailQuery.isLoading}
              >
                {isEdit ? 'Save New Version' : 'Create Question'}
              </Button>
            </div>
          </div>
        }
      >
        {isEdit && detailQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading protected question key & history...</div>
        ) : (
          <form id="question-editor-form" onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            {serverError && (
              <Alert variant="error" title="Save failed">
                {serverError}
              </Alert>
            )}

            {activeQuestion?.usageCount > 0 && (
              <Alert variant="info" title="Historical Integrity Protected">
                This question is referenced by {activeQuestion.usageCount} assessment(s). Saving edits creates a new version (v{(activeQuestion.version || 1) + 1}) while preserving all previous snapshots untouched.
              </Alert>
            )}

            {duplicateInfo?.hasDuplicate && (
              <Alert variant="warning" title="Potential Duplicate Detected">
                <div className="space-y-2 text-xs">
                  <p>
                    An identical question prompt/options signature already exists in this institute ({duplicateInfo.duplicateCount} match).
                  </p>
                  <Checkbox
                    label="Allow saving as an intentional duplicate"
                    checked={allowDuplicate}
                    onChange={(e) => setAllowDuplicate(e.target.checked)}
                  />
                </div>
              </Alert>
            )}

            {/* Question Type & Lifecycle */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Select
                label="Question Type"
                required
                placeholder=""
                value={watchType}
                onChange={(e) => handleQuestionTypeChange(e.target.value)}
                error={errors.questionType?.message}
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_META[t]?.label || t}
                  </option>
                ))}
              </Select>

              <Select label="Difficulty" required placeholder="" {...register('difficulty')} error={errors.difficulty?.message}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </Select>

              <Select label="Publication Status" placeholder="" {...register('status')} error={errors.status?.message}>
                <option value="draft">Draft (Author / Admin Only)</option>
                <option value="published">Published (Department Reusable)</option>
              </Select>
            </div>

            {/* Question Stem */}
            <Textarea
              label="Question Text"
              required
              rows={4}
              placeholder="Write a clear, unambiguous question prompt..."
              {...register('questionText')}
              error={errors.questionText?.message}
            />

            {/* Options / Type-Specific Answer Key */}
            {isOptionType ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">Answer Options & Key</h4>
                    <p className="text-xs text-slate-500">
                      {watchType === 'multiple_choice'
                        ? 'Select all correct options.'
                        : 'Select exactly one correct answer option.'}
                    </p>
                  </div>
                  {!isTrueFalse && fields.length < 10 && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => append(createEmptyOption(fields.length))}
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      Add Option
                    </Button>
                  )}
                </div>

                {errors.options?.message && (
                  <p className="text-xs font-medium text-red-600">{errors.options.message}</p>
                )}

                <div className="space-y-2">
                  {fields.map((field, index) => {
                    const isChecked = Boolean(watchOptions?.[index]?.isCorrect);
                    return (
                      <div
                        key={field.id}
                        className={`flex items-start gap-2.5 rounded-lg border p-2.5 bg-white ${
                          isChecked ? 'border-emerald-400 ring-1 ring-emerald-200' : 'border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleOptionCorrect(index)}
                          title="Mark as correct option"
                          className={`mt-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            isChecked
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300 bg-white text-transparent hover:border-slate-400'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <div className="flex-1">
                          <Input
                            placeholder={`Option ${index + 1}`}
                            disabled={isTrueFalse}
                            {...register(`options.${index}.text`)}
                            error={errors.options?.[index]?.text?.message}
                          />
                        </div>
                        {!isTrueFalse && fields.length > 2 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Remove option"
                            onClick={() => remove(index)}
                            className="mt-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-6 pt-1">
                  {watchType === 'multiple_choice' && (
                    <Controller
                      control={control}
                      name="partialMarkingAllowed"
                      render={({ field }) => (
                        <Switch
                          label="Allow Partial Marking"
                          checked={Boolean(field.value)}
                          onChange={(e) => field.onChange(e.target.checked)}
                        />
                      )}
                    />
                  )}
                  <Controller
                    control={control}
                    name="shuffleOptionsDefault"
                    render={({ field }) => (
                      <Switch
                        label="Shuffle Options by Default"
                        checked={Boolean(field.value)}
                        onChange={(e) => field.onChange(e.target.checked)}
                      />
                    )}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {isAdvancedStructuredType && (
                  <AdvancedTypeEditorFields
                    questionType={watchType}
                    advancedConfig={advancedConfig}
                    onChange={handleAdvancedConfigChange}
                    optionsFields={fields}
                    register={register}
                    errors={errors}
                    onAppendOption={() => append(createEmptyOption(fields.length))}
                    onRemoveOption={(idx) => remove(idx)}
                    watchOptions={watchOptions}
                    onToggleOptionCorrect={handleToggleOptionCorrect}
                  />
                )}

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <ShieldCheck className="w-4 h-4 text-primary-600" />
                    Protected Answer Key & Evaluation Rules
                  </div>

                  {(watchType === 'fill_blank' ||
                    watchType === 'short_answer' ||
                    (watchType === 'image_based' && ['fill_blank', 'short_answer'].includes(advancedConfig?.imageInteractionMode))) && (
                    <>
                      <Textarea
                        label={
                          watchType === 'fill_blank' || advancedConfig?.imageInteractionMode === 'fill_blank'
                            ? 'Accepted Exact Answers (one per line or comma-separated)'
                            : 'Accepted Auto-Grade Keywords / Answers (optional for hybrid grading)'
                        }
                        required={watchType === 'fill_blank' || advancedConfig?.imageInteractionMode === 'fill_blank'}
                        rows={3}
                        placeholder="e.g., 9.8&#10;9.81"
                        {...register('acceptedAnswersText')}
                        error={errors.acceptedAnswersText?.message}
                      />
                      <div className="flex flex-wrap gap-6">
                        <Controller
                          control={control}
                          name="caseSensitive"
                          render={({ field }) => (
                            <Switch label="Case Sensitive" checked={Boolean(field.value)} onChange={(e) => field.onChange(e.target.checked)} />
                          )}
                        />
                        <Controller
                          control={control}
                          name="trimWhitespace"
                          render={({ field }) => (
                            <Switch label="Trim Whitespace" checked={Boolean(field.value)} onChange={(e) => field.onChange(e.target.checked)} />
                          )}
                        />
                      </div>
                    </>
                  )}

                  {['long_answer', 'descriptive', 'subjective'].includes(watchType) && (
                    <div className="grid grid-cols-2 gap-4">
                      <NumberInput label="Minimum Word Count (optional)" min={0} max={10000} {...register('minWordCount')} error={errors.minWordCount?.message} />
                      <NumberInput label="Maximum Word Count (optional)" min={1} max={20000} {...register('maxWordCount')} error={errors.maxWordCount?.message} />
                    </div>
                  )}

                  <Textarea
                    label="Reference / Model Answer (for evaluators)"
                    rows={3}
                    placeholder="Expected key steps or sample solution..."
                    {...register('sampleAnswer')}
                    error={errors.sampleAnswer?.message}
                  />
                  <Textarea
                    label="Grading Rubric"
                    rows={2}
                    placeholder="Step-wise marks breakdown..."
                    {...register('rubric')}
                    error={errors.rubric?.message}
                  />
                </div>
              </div>
            )}

            {/* Marks & Explanation */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <NumberInput label="Marks" required step="0.25" min={0.25} max={1000} {...register('marks')} error={errors.marks?.message} />
              <NumberInput label="Negative Marks" step="0.25" min={0} max={1000} {...register('negativeMarks')} error={errors.negativeMarks?.message} />
            </div>

            <Textarea
              label="Solution Explanation (protected from students until evaluation/review)"
              rows={2}
              placeholder="Explain why the correct answer holds..."
              {...register('explanation')}
              error={errors.explanation?.message}
            />

            {/* Academic Mapping */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-4">
              <h4 className="text-sm font-semibold text-slate-900">Academic Syllabus & Categorization</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <Select label="Branch Scope" placeholder="" {...register('branchId')}>
                  <option value="">Institute-Wide (All Branches)</option>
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
                  <option value="">Select Subject</option>
                  {filteredSubjects.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <NumberInput label="Chapter #" min={1} max={999} placeholder="e.g. 4" {...register('chapterNumber')} error={errors.chapterNumber?.message} />
                <Input label="Chapter Title" placeholder="e.g. Thermodynamics" {...register('chapterTitle')} error={errors.chapterTitle?.message} />
                <Input label="Topic" placeholder="e.g. Carnot Cycle" {...register('topic')} error={errors.topic?.message} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Learning Outcome" placeholder="Competency addressed by this question" {...register('learningOutcome')} error={errors.learningOutcome?.message} />
                <Input label="Tags (comma-separated)" placeholder="e.g. neet, numerical, high-yield" {...register('tagsInput')} error={errors.tagsInput?.message} />
              </div>

              {!isEdit && (meta.questionBanks || []).length > 0 && (
                <Select label="Also Add to Collection (Optional)" placeholder="" {...register('questionBankId')}>
                  <option value="">None (Save to master repository only)</option>
                  {(meta.questionBanks || []).map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              )}

              {isEdit && (
                <Input
                  label="Version Change Note"
                  placeholder="Describe what you modified for the audit trail"
                  {...register('changeNote')}
                  error={errors.changeNote?.message}
                />
              )}
            </div>

            {/* Module 21 Question Attachments */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">Diagrams & Attachments</h4>
                <Badge variant="neutral">{attachments.length} / 10 attached</Badge>
              </div>

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((file) => {
                    const fid = String(file.id || file._id);
                    return (
                      <div
                        key={fid}
                        className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                      >
                        <FileText className="w-3.5 h-3.5 text-primary-600" />
                        <span className="font-medium text-slate-800 max-w-[180px] truncate">{file.originalName}</span>
                        <button
                          type="button"
                          onClick={() => setPreviewFile({ _id: fid, ...file })}
                          className="text-primary-600 hover:underline inline-flex items-center gap-0.5"
                        >
                          <Eye className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((x) => String(x.id || x._id) !== fid))}
                          className="text-slate-400 hover:text-red-600"
                          aria-label="Remove attachment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {attachments.length < 10 && (
                <FileUploadZone
                  defaultCategory="question_bank"
                  allowedCategories={['question_bank', 'study_material']}
                  onUploaded={(fileDoc) => {
                    const fid = String(fileDoc._id || fileDoc.id);
                    setAttachments((prev) =>
                      prev.some((x) => String(x.id || x._id) === fid)
                        ? prev
                        : [
                            ...prev,
                            {
                              id: fid,
                              originalName: fileDoc.originalName,
                              mimeType: fileDoc.mimeType,
                              sizeBytes: fileDoc.sizeBytes,
                              extension: fileDoc.extension,
                            },
                          ]
                    );
                  }}
                />
              )}
            </div>
          </form>
        )}
      </Modal>

      <FilePreviewModal
        isOpen={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        file={previewFile}
      />
    </>
  );
};
