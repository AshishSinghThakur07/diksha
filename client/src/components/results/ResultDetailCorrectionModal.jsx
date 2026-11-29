// client/src/components/results/ResultDetailCorrectionModal.jsx
// Subject Breakdown, Immutable Audit History & Authorized Result Correction Modal (Module 33).

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Button } from '../ui';
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../data-display';
import { Alert, Modal, useToast } from '../feedback';
import { Input, NumberInput } from '../forms';
import {
  correctResult,
  describeError,
  getResultAuditHistory,
} from '../../services/resultService';
import {
  RESULT_STATUS_META,
  correctionFormSchema,
  formatPercentage,
  formatScorePair,
} from '../../utils/resultPresentation';

export const ResultDetailCorrectionModal = ({
  isOpen,
  onClose,
  result,
  canCorrect = false,
  isStaff = false,
  onCorrected,
}) => {
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  const auditQuery = useQuery({
    queryKey: ['result-audit', result?._id],
    queryFn: () => getResultAuditHistory(result._id),
    enabled: Boolean(isOpen && isStaff && result?._id),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(correctionFormSchema),
    defaultValues: {
      obtainedMarks: result?.obtainedMarks ?? 0,
      teacherFeedback: result?.teacherFeedback || '',
      rankEnabled: Boolean(result?.policySnapshot?.rankEnabled),
      reason: '',
    },
  });

  useEffect(() => {
    if (result && isOpen) {
      setServerError('');
      reset({
        obtainedMarks: result.obtainedMarks ?? 0,
        teacherFeedback: result.teacherFeedback || '',
        rankEnabled: Boolean(result.policySnapshot?.rankEnabled),
        reason: '',
      });
    }
  }, [result, isOpen, reset]);

  if (!result) return null;

  const statusMeta = RESULT_STATUS_META[result.status] || { label: result.status, variant: 'secondary' };
  const allowAmendForm =
    canCorrect && ['finalized', 'published', 'corrected'].includes(result.status);

  const onSubmit = async (vals) => {
    try {
      setSubmitting(true);
      setServerError('');
      const updated = await correctResult(result._id, {
        obtainedMarks: Number(vals.obtainedMarks),
        teacherFeedback: vals.teacherFeedback || '',
        rankEnabled: Boolean(vals.rankEnabled),
        reason: vals.reason.trim(),
      });
      toast.success('Result amended and recorded in immutable audit history.');
      onCorrected?.(updated);
      onClose?.();
    } catch (err) {
      setServerError(describeError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose?.()}
      title={`Result Details — ${result.student?.fullName || result.title}`}
      size="xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">{result.title}</p>
            <p className="text-xs text-slate-500">
              {result.student?.admissionNumber ? `Admission #${result.student.admissionNumber} · ` : ''}
              Score {formatScorePair(result.obtainedMarks, result.maximumMarks)} ·{' '}
              {formatPercentage(result.percentage)} · Grade {result.grade || '—'}
              {result.rank ? ` · Rank #${result.rank}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {result.isProvisional && <Badge variant="warning">Provisional</Badge>}
            <Badge variant={result.passed ? 'success' : 'danger'}>
              {result.passed ? 'Passed' : 'Failed'}
            </Badge>
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
          </div>
        </div>

        {result.teacherFeedback && (
          <div className="rounded-lg border border-primary-100 bg-primary-50/40 p-3 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">Teacher Feedback: </span>
            {result.teacherFeedback}
          </div>
        )}

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Subject & Component Breakdown
          </h3>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>Subject / Source</TableHeader>
                <TableHeader>Type</TableHeader>
                <TableHeader>Marks</TableHeader>
                <TableHeader>%</TableHeader>
                <TableHeader>Grade</TableHeader>
                <TableHeader>Status</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {(result.subjectBreakdowns || []).map((row, idx) => (
                <TableRow key={`${row.sourceId || idx}`}>
                  <TableCell>
                    <p className="font-medium text-slate-900">{row.subjectName || row.sourceTitle}</p>
                    {row.sourceTitle && row.subjectName !== row.sourceTitle && (
                      <p className="text-xs text-slate-500">{row.sourceTitle}</p>
                    )}
                  </TableCell>
                  <TableCell className="capitalize">{String(row.sourceType || '').replace('_', ' ')}</TableCell>
                  <TableCell>{formatScorePair(row.obtainedMarks, row.maximumMarks)}</TableCell>
                  <TableCell>{formatPercentage(row.percentage)}</TableCell>
                  <TableCell>{row.grade || '—'}</TableCell>
                  <TableCell>
                    <Badge variant={row.isPendingEvaluation ? 'warning' : row.passed ? 'success' : 'danger'}>
                      {row.isPendingEvaluation ? 'Pending' : row.passed ? 'Pass' : 'Fail'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {allowAmendForm && (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/40 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Authorized Score & Feedback Correction</h3>
            {serverError && <Alert variant="error">{serverError}</Alert>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <NumberInput
                label={`Obtained Marks (Max ${result.maximumMarks})`}
                step="0.25"
                {...register('obtainedMarks')}
                error={errors.obtainedMarks?.message}
              />
              <Input
                label="Updated Teacher Feedback"
                {...register('teacherFeedback')}
                error={errors.teacherFeedback?.message}
              />
            </div>
            <Input
              label="Mandatory Correction Audit Reason"
              placeholder="e.g. Approved re-evaluation of question #4 (+2 marks)"
              {...register('reason')}
              error={errors.reason?.message}
            />
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" {...register('rankEnabled')} />
                <span>Include in Cohort Rank Calculation</span>
              </label>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Saving Correction...' : 'Apply Audited Correction'}
              </Button>
            </div>
          </form>
        )}

        {isStaff && (
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Immutable Audit Trail (v{result.currentVersion || 1})
            </h3>
            {auditQuery.isLoading ? (
              <p className="text-xs text-slate-400">Loading audit history...</p>
            ) : (
              <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                {(auditQuery.data?.history || []).map((entry) => (
                  <div
                    key={entry._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">v{entry.version} · {entry.action}</span>
                      {entry.previousStatus && (
                        <span className="text-slate-500"> ({entry.previousStatus} → {entry.nextStatus})</span>
                      )}
                      {entry.reason && <p className="text-slate-600">{entry.reason}</p>}
                    </div>
                    <div className="text-right text-slate-500">
                      <p>{entry.actorName || entry.actorRole}</p>
                      <p>{entry.occurredAt ? new Date(entry.occurredAt).toLocaleString() : ''}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
