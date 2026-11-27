// client/src/components/assignments/TeacherSubmissionsPanel.jsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Download, Eye, RotateCcw } from 'lucide-react';
import { Button } from '../ui';
import { EmptyState, Skeleton } from '../data-display';
import { Input, Select, Textarea } from '../forms';
import { Alert, Modal, useToast } from '../feedback';
import {
  describeError,
  downloadFile,
  evaluateSubmission,
  fetchFilePreviewSource,
  listAssignmentSubmissions,
  requestResubmission,
  updateEvaluation,
} from '../../services/assignmentService';
import {
  createEvaluationFormSchema,
  formatDueDateLabel,
  formatMarksDisplay,
  requestResubmissionFormSchema,
  studentStatusMeta,
} from '../../utils/assignmentPresentation';

export const TeacherSubmissionsPanel = ({ assignment, isOpen, onClose, onEvaluated }) => {
  const { addToast } = useToast();
  const [data, setData] = useState({ submissions: [], stats: null, assignment: null });
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [activeSub, setActiveSub] = useState(null);
  const [actionMode, setActionMode] = useState('evaluate'); // 'evaluate' | 'resubmit'
  const [formErr, setFormErr] = useState(null);

  const loadRoster = useCallback(async () => {
    if (!assignment?._id || !isOpen) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listAssignmentSubmissions(assignment._id, { status: statusFilter });
      setData(res || { submissions: [], stats: null });
      if (res?.submissions?.length > 0) {
        setActiveSub((prev) =>
          prev ? res.submissions.find((s) => s._id === prev._id) || res.submissions[0] : res.submissions[0]
        );
      } else {
        setActiveSub(null);
      }
    } catch (err) {
      setError(describeError(err, 'Unable to load student submissions.'));
    } finally {
      setLoading(false);
    }
  }, [assignment?._id, isOpen, statusFilter]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  const maxMarks = assignment?.maximumMarks || 100;
  const evalSchema = useMemo(() => createEvaluationFormSchema(maxMarks), [maxMarks]);

  const evalForm = useForm({
    resolver: zodResolver(evalSchema),
    defaultValues: { marksAwarded: 0, teacherFeedback: '' },
  });

  const resubForm = useForm({
    resolver: zodResolver(requestResubmissionFormSchema),
    defaultValues: { reason: '', teacherFeedback: '' },
  });

  useEffect(() => {
    if (activeSub) {
      evalForm.reset({
        marksAwarded: activeSub.marksAwarded ?? 0,
        teacherFeedback: activeSub.teacherFeedback || '',
      });
      resubForm.reset({ reason: '', teacherFeedback: '' });
      setFormErr(null);
    }
  }, [activeSub, evalForm, resubForm]);

  const handleOpenFile = async (file, preview = false) => {
    try {
      if (preview) {
        const src = await fetchFilePreviewSource(file.id);
        if (src?.url) {
          window.open(src.url, '_blank', 'noopener,noreferrer');
          return;
        }
      }
      await downloadFile(file.id, file.originalName);
    } catch {
      addToast('Unable to open submission attachment.', 'error');
    }
  };

  const submitEvaluation = async (values) => {
    if (!activeSub) return;
    setFormErr(null);
    try {
      const alreadyEvaluated = activeSub.status === 'evaluated';
      if (alreadyEvaluated) {
        await updateEvaluation(activeSub._id, values);
      } else {
        await evaluateSubmission(activeSub._id, values);
      }
      addToast('Evaluation saved successfully.', 'success');
      await loadRoster();
      onEvaluated?.();
    } catch (err) {
      setFormErr(describeError(err, 'Unable to save evaluation.'));
    }
  };

  const submitResubmissionReq = async (values) => {
    if (!activeSub) return;
    setFormErr(null);
    try {
      await requestResubmission(activeSub._id, values);
      addToast('Resubmission requested from student.', 'success');
      setActionMode('evaluate');
      await loadRoster();
      onEvaluated?.();
    } catch (err) {
      setFormErr(describeError(err, 'Unable to request resubmission.'));
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Review Submissions — ${assignment?.title || ''}`} size="xl">
      <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1">
        {data.stats ? (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-lg bg-slate-50 p-3 text-center text-xs">
            <div>
              <div className="font-bold text-slate-900">{data.stats.totalSubmissions}</div>
              <div className="text-slate-500">Total</div>
            </div>
            <div>
              <div className="font-bold text-indigo-700">{data.stats.submitted}</div>
              <div className="text-slate-500">Pending Review</div>
            </div>
            <div>
              <div className="font-bold text-emerald-700">{data.stats.evaluated}</div>
              <div className="text-slate-500">Evaluated</div>
            </div>
            <div>
              <div className="font-bold text-amber-700">{data.stats.resubmissionRequested}</div>
              <div className="text-slate-500">Revision Req.</div>
            </div>
            <div>
              <div className="font-bold text-rose-700">{data.stats.lateCount}</div>
              <div className="text-slate-500">Late</div>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Submission Statuses</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under Review</option>
            <option value="evaluated">Evaluated</option>
            <option value="resubmission_requested">Revision Requested</option>
          </Select>
          <span className="text-xs text-slate-500">Maximum Marks: {maxMarks}</span>
        </div>

        {error ? <Alert variant="error">{error.message}</Alert> : null}

        {loading ? (
          <Skeleton className="h-48 w-full" />
        ) : data.submissions.length === 0 ? (
          <EmptyState title="No submissions yet" description="No students matching the selected filter have submitted." />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 space-y-2 max-h-96 overflow-y-auto pr-1">
              {data.submissions.map((s) => {
                const badge = studentStatusMeta(s.status);
                const selected = activeSub?._id === s._id;
                return (
                  <button
                    key={s._id}
                    type="button"
                    onClick={() => setActiveSub(s)}
                    className={`w-full text-left rounded-lg border p-3 transition-colors ${
                      selected ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {s.student?.fullName || 'Student'}
                      </span>
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.tone}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                      <span>Attempt #{s.attemptNumber} {s.isLate ? '• Late' : ''}</span>
                      <span className="font-medium text-slate-700">{formatMarksDisplay(s, maxMarks)}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 space-y-4">
              {activeSub ? (
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-900">
                        {activeSub.student?.fullName || 'Student'} (Attempt #{activeSub.attemptNumber})
                      </h4>
                      <p className="text-xs text-slate-500">Submitted {formatDueDateLabel(activeSub.submittedAt)}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant={actionMode === 'evaluate' ? 'primary' : 'secondary'}
                        onClick={() => setActionMode('evaluate')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Grade
                      </Button>
                      <Button
                        size="sm"
                        variant={actionMode === 'resubmit' ? 'primary' : 'secondary'}
                        onClick={() => setActionMode('resubmit')}
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1" /> Request Revision
                      </Button>
                    </div>
                  </div>

                  {activeSub.textResponse ? (
                    <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-800 whitespace-pre-wrap">
                      {activeSub.textResponse}
                    </div>
                  ) : null}

                  {activeSub.files?.length > 0 ? (
                    <div className="space-y-1.5">
                      {activeSub.files.map((file) => (
                        <div key={file.id} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-1.5 text-xs">
                          <span className="font-medium text-slate-800 truncate">{file.originalName}</span>
                          <div className="flex items-center gap-1.5">
                            <Button size="sm" variant="ghost" onClick={() => handleOpenFile(file, true)}>
                              <Eye className="h-3.5 w-3.5 mr-1" /> Preview
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => handleOpenFile(file, false)}>
                              <Download className="h-3.5 w-3.5 mr-1" /> Download
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {formErr ? <Alert variant="error">{formErr.message}</Alert> : null}

                  {actionMode === 'evaluate' ? (
                    <form onSubmit={evalForm.handleSubmit(submitEvaluation)} className="space-y-3 border-t border-slate-100 pt-3">
                      <Controller
                        name="marksAwarded"
                        control={evalForm.control}
                        render={({ field }) => (
                          <Input
                            type="number"
                            min={0}
                            max={maxMarks}
                            label={`Marks Awarded (max ${maxMarks})`}
                            value={field.value}
                            onChange={field.onChange}
                            error={evalForm.formState.errors.marksAwarded?.message}
                          />
                        )}
                      />
                      <Controller
                        name="teacherFeedback"
                        control={evalForm.control}
                        render={({ field }) => (
                          <Textarea
                            label="Teacher Feedback"
                            rows={3}
                            placeholder="Share constructive comments..."
                            value={field.value}
                            onChange={field.onChange}
                            error={evalForm.formState.errors.teacherFeedback?.message}
                          />
                        )}
                      />
                      <div className="flex justify-end">
                        <Button type="submit" variant="primary" disabled={evalForm.formState.isSubmitting}>
                          {evalForm.formState.isSubmitting ? 'Saving...' : activeSub.status === 'evaluated' ? 'Update Evaluation' : 'Publish Evaluation'}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={resubForm.handleSubmit(submitResubmissionReq)} className="space-y-3 border-t border-slate-100 pt-3">
                      <Controller
                        name="reason"
                        control={resubForm.control}
                        render={({ field }) => (
                          <Input
                            label="Revision Reason *"
                            placeholder="Explain clearly what needs to be corrected..."
                            value={field.value}
                            onChange={field.onChange}
                            error={resubForm.formState.errors.reason?.message}
                          />
                        )}
                      />
                      <Controller
                        name="teacherFeedback"
                        control={resubForm.control}
                        render={({ field }) => (
                          <Textarea
                            label="Additional Notes"
                            rows={2}
                            value={field.value}
                            onChange={field.onChange}
                          />
                        )}
                      />
                      <div className="flex justify-end">
                        <Button type="submit" variant="primary" disabled={resubForm.formState.isSubmitting}>
                          {resubForm.formState.isSubmitting ? 'Sending...' : 'Request Resubmission'}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
