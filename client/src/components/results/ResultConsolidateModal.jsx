// client/src/components/results/ResultConsolidateModal.jsx
// Admin & Teacher Wizard Modal to Consolidate Results from Module 31 Evaluations & Module 32 Quizzes (Module 33).

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '../ui';
import { Alert, Modal, useToast } from '../feedback';
import { Input, NumberInput, Select } from '../forms';
import {
  consolidateAssessmentResults,
  consolidateQuizResults,
  consolidateTermResults,
  describeError,
} from '../../services/resultService';
import { ROUNDING_MODE_OPTIONS, consolidateFormSchema } from '../../utils/resultPresentation';

export const ResultConsolidateModal = ({
  isOpen,
  onClose,
  assessments = [],
  quizzes = [],
  batches = [],
  onConsolidated,
}) => {
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(consolidateFormSchema),
    defaultValues: {
      mode: 'assessment',
      assessmentId: '',
      quizId: '',
      batchId: '',
      termCode: '',
      title: '',
      assessmentIds: [],
      quizIds: [],
      passPercentage: 40,
      roundingMode: 'half_up',
      roundDecimals: 2,
      rankEnabled: false,
      allowProvisional: false,
    },
  });

  useEffect(() => {
    if (isOpen) {
      setServerError('');
      reset();
    }
  }, [isOpen, reset]);

  const mode = watch('mode');
  const selectedAssessmentIds = watch('assessmentIds') || [];
  const selectedQuizIds = watch('quizIds') || [];

  const toggleId = (field, current, id) => {
    if (current.includes(id)) {
      setValue(field, current.filter((x) => x !== id));
    } else {
      setValue(field, [...current, id]);
    }
  };

  const onSubmit = async (vals) => {
    try {
      setSubmitting(true);
      setServerError('');
      const policy = {
        passPercentage: Number(vals.passPercentage ?? 40),
        roundingMode: vals.roundingMode,
        roundDecimals: Number(vals.roundDecimals ?? 2),
        rankEnabled: Boolean(vals.rankEnabled),
        allowProvisional: Boolean(vals.allowProvisional),
      };

      let summary;
      if (vals.mode === 'assessment') {
        summary = await consolidateAssessmentResults(vals.assessmentId, policy);
      } else if (vals.mode === 'quiz') {
        summary = await consolidateQuizResults(vals.quizId, policy);
      } else {
        summary = await consolidateTermResults({
          batchId: vals.batchId,
          ...(vals.termCode?.trim() ? { termCode: vals.termCode.trim() } : {}),
          ...(vals.title?.trim() ? { title: vals.title.trim() } : {}),
          assessmentIds: vals.assessmentIds || [],
          quizIds: vals.quizIds || [],
          ...policy,
        });
      }

      toast.success(
        `Consolidated: ${summary.createdCount || 0} created, ${summary.updatedCount || 0} updated${
          summary.blockedIncompleteCount ? ` (${summary.blockedIncompleteCount} pending evaluations skipped)` : ''
        }.`
      );
      onConsolidated?.(summary);
      onClose?.();
    } catch (err) {
      setServerError(describeError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={() => !submitting && onClose?.()} title="Consolidate Results" size="lg">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && <Alert variant="error">{serverError}</Alert>}

        <Select
          label="Consolidation Source"
          {...register('mode')}
          options={[
            { value: 'assessment', label: 'Assessment Evaluations (Module 31)' },
            { value: 'quiz', label: 'Quiz Outcomes (Module 32)' },
            { value: 'term', label: 'Multi-Component Term Scorecard' },
          ]}
        />

        {mode === 'assessment' && (
          <Select
            label="Assessment"
            {...register('assessmentId')}
            error={errors.assessmentId?.message}
            options={[
              { value: '', label: 'Select assessment...' },
              ...assessments.map((a) => ({ value: a._id, label: `${a.title} (${a.status})` })),
            ]}
          />
        )}

        {mode === 'quiz' && (
          <Select
            label="Official Quiz"
            {...register('quizId')}
            error={errors.quizId?.message}
            options={[
              { value: '', label: 'Select quiz...' },
              ...quizzes.filter((q) => !q.isSelfPractice).map((q) => ({ value: q._id, label: `${q.title} (${q.status})` })),
            ]}
          />
        )}

        {mode === 'term' && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Batch"
                {...register('batchId')}
                error={errors.batchId?.message}
                options={[
                  { value: '', label: 'Select batch...' },
                  ...batches.map((b) => ({ value: b._id, label: `${b.name} (${b.batchCode})` })),
                ]}
              />
              <Input label="Term Code" placeholder="e.g. TERM-1" {...register('termCode')} />
            </div>
            <Input label="Scorecard Title" placeholder="Term 1 Consolidated Report" {...register('title')} />

            <div>
              <p className="mb-1 text-xs font-medium text-slate-700">Include Assessments</p>
              <div className="max-h-28 space-y-1 overflow-y-auto rounded border border-slate-200 bg-white p-2">
                {assessments.map((a) => (
                  <label key={a._id} className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={selectedAssessmentIds.includes(a._id)}
                      onChange={() => toggleId('assessmentIds', selectedAssessmentIds, a._id)}
                    />
                    <span>{a.title}</span>
                  </label>
                ))}
                {assessments.length === 0 && <p className="text-xs text-slate-400">No assessments available.</p>}
              </div>
              {errors.assessmentIds && <p className="mt-1 text-xs text-rose-600">{errors.assessmentIds.message}</p>}
            </div>

            <div>
              <p className="mb-1 text-xs font-medium text-slate-700">Include Quizzes</p>
              <div className="max-h-28 space-y-1 overflow-y-auto rounded border border-slate-200 bg-white p-2">
                {quizzes
                  .filter((q) => !q.isSelfPractice)
                  .map((q) => (
                    <label key={q._id} className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={selectedQuizIds.includes(q._id)}
                        onChange={() => toggleId('quizIds', selectedQuizIds, q._id)}
                      />
                      <span>{q.title}</span>
                    </label>
                  ))}
                {quizzes.filter((q) => !q.isSelfPractice).length === 0 && (
                  <p className="text-xs text-slate-400">No institute quizzes available.</p>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <NumberInput
            label="Pass Percentage (%)"
            min={0}
            max={100}
            {...register('passPercentage')}
            error={errors.passPercentage?.message}
          />
          <Select label="Rounding Mode" {...register('roundingMode')} options={ROUNDING_MODE_OPTIONS} />
          <NumberInput label="Decimals" min={0} max={4} {...register('roundDecimals')} />
        </div>

        <div className="flex flex-wrap gap-6 pt-1 text-sm text-slate-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" {...register('rankEnabled')} />
            <span>Enable Cohort Ranking</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" {...register('allowProvisional')} />
            <span>Allow Provisional Drafts for Pending Evaluations</span>
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Consolidating...' : 'Generate Draft Results'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
