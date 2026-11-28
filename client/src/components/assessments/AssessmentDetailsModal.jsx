// client/src/components/assessments/AssessmentDetailsModal.jsx
// Read-only inspector + Lifecycle Governance Controls (Validate, Publish, Unpublish, Close, Archive, Fork Revision).

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CheckCircle2, Copy, Eye, Lock, Play, ShieldAlert } from 'lucide-react';
import { Alert, Modal, useToast } from '../feedback';
import { Button } from '../ui';
import { Badge } from '../data-display';
import {
  archiveAssessment,
  closeAssessment,
  createAssessmentRevision,
  describeError,
  getAssessmentById,
  publishAssessment,
  unpublishAssessment,
  validateAssessmentConfig,
} from '../../services/assessmentService';
import { ASSESSMENT_STATUS_META, ASSESSMENT_TYPE_META } from '../../utils/assessmentPresentation';

export const AssessmentDetailsModal = ({
  isOpen,
  onClose,
  assessmentId,
  onOpenBuilder,
  onOpenPreview,
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const detailQuery = useQuery({
    queryKey: ['assessment-detail', assessmentId],
    queryFn: () => getAssessmentById(assessmentId, false),
    enabled: Boolean(isOpen && assessmentId),
  });

  const validateQuery = useQuery({
    queryKey: ['assessment-validate', assessmentId],
    queryFn: () => validateAssessmentConfig(assessmentId),
    enabled: Boolean(isOpen && assessmentId),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['assessments'] });
    queryClient.invalidateQueries({ queryKey: ['assessment-summary'] });
    queryClient.invalidateQueries({ queryKey: ['assessment-detail', assessmentId] });
    queryClient.invalidateQueries({ queryKey: ['assessment-validate', assessmentId] });
  };

  const publishMut = useMutation({
    mutationFn: () => publishAssessment(assessmentId, {}),
    onSuccess: (doc) => {
      toast.success(doc.status === 'scheduled' ? 'Assessment scheduled cleanly.' : 'Assessment published cleanly.');
      refreshAll();
    },
    onError: (err) => toast.error(describeError(err, 'Publish failed.')),
  });

  const unpublishMut = useMutation({
    mutationFn: () => unpublishAssessment(assessmentId),
    onSuccess: () => {
      toast.success('Assessment returned to draft.');
      refreshAll();
    },
    onError: (err) => toast.error(describeError(err, 'Could not unpublish assessment.')),
  });

  const closeMut = useMutation({
    mutationFn: () => closeAssessment(assessmentId),
    onSuccess: () => {
      toast.success('Assessment window closed.');
      refreshAll();
    },
    onError: (err) => toast.error(describeError(err, 'Failed to close assessment.')),
  });

  const archiveMut = useMutation({
    mutationFn: () => archiveAssessment(assessmentId),
    onSuccess: () => {
      toast.success('Assessment archived.');
      refreshAll();
      onClose();
    },
    onError: (err) => toast.error(describeError(err, 'Archive failed.')),
  });

  const revisionMut = useMutation({
    mutationFn: () => createAssessmentRevision(assessmentId, { copyQuestions: true }),
    onSuccess: (data) => {
      toast.success(`Created editable draft revision v${data.assessment.assessmentVersion}.`);
      refreshAll();
      onClose();
      onOpenBuilder?.(data.assessment);
    },
    onError: (err) => toast.error(describeError(err, 'Failed to create revision.')),
  });

  const assessment = detailQuery.data?.assessment || null;
  const validation = validateQuery.data || null;
  const caps = assessment?.capabilities || {};

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={assessment ? assessment.title : 'Assessment Details'}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex flex-wrap items-center gap-2">
            {onOpenPreview && assessment && (
              <Button type="button" variant="secondary" size="sm" onClick={() => onOpenPreview(assessment._id)}>
                <Eye className="w-3.5 h-3.5 mr-1" /> Preview Paper
              </Button>
            )}
            {caps.canPublish && (
              <Button
                type="button"
                size="sm"
                loading={publishMut.isPending}
                disabled={validation && !validation.valid}
                onClick={() => publishMut.mutate()}
              >
                <Play className="w-3.5 h-3.5 mr-1" /> Publish
              </Button>
            )}
            {caps.canUnpublish && (
              <Button type="button" variant="secondary" size="sm" loading={unpublishMut.isPending} onClick={() => unpublishMut.mutate()}>
                Unpublish
              </Button>
            )}
            {caps.canClose && (
              <Button type="button" variant="secondary" size="sm" loading={closeMut.isPending} onClick={() => closeMut.mutate()}>
                Close Now
              </Button>
            )}
            {caps.canCreateRevision && (
              <Button type="button" variant="secondary" size="sm" loading={revisionMut.isPending} onClick={() => revisionMut.mutate()}>
                <Copy className="w-3.5 h-3.5 mr-1" /> Fork Draft Revision
              </Button>
            )}
            {caps.canArchive && (
              <Button type="button" variant="ghost" size="sm" loading={archiveMut.isPending} onClick={() => archiveMut.mutate()}>
                <Archive className="w-3.5 h-3.5 mr-1 text-rose-600" /> Archive
              </Button>
            )}
          </div>
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {detailQuery.isLoading || !assessment ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading assessment details...</div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={ASSESSMENT_TYPE_META[assessment.assessmentType]?.badge || 'neutral'}>
              {ASSESSMENT_TYPE_META[assessment.assessmentType]?.label || assessment.assessmentType}
            </Badge>
            <Badge variant={ASSESSMENT_STATUS_META[assessment.status]?.badge || 'neutral'}>
              {ASSESSMENT_STATUS_META[assessment.status]?.label || assessment.status}
            </Badge>
            <Badge variant="neutral">Rev v{assessment.assessmentVersion}</Badge>
            {assessment.snapshotLocked && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                <Lock className="w-3 h-3" /> Snapshot Locked
              </span>
            )}
          </div>

          {validation && !validation.valid && (
            <Alert variant="warning" title="Publish Readiness Checks">
              <ul className="list-disc pl-4 space-y-1 text-xs">
                {validation.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </Alert>
          )}

          {validation?.valid && (
            <Alert variant="success" title="Configuration Validated">
              <div className="flex items-center gap-2 text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Ready for publication: {validation.summary.questionCount} question(s), {validation.summary.computedTotalMarks} marks, {validation.summary.durationMinutes} min.
              </div>
            </Alert>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs rounded-xl border border-slate-200 p-3.5 bg-slate-50/70">
            <div>
              <p className="text-slate-500">Questions</p>
              <p className="font-semibold text-slate-900">{assessment.questionCount}</p>
            </div>
            <div>
              <p className="text-slate-500">Total Marks</p>
              <p className="font-semibold text-slate-900">{assessment.totalMarks} (Pass: {assessment.passingMarks})</p>
            </div>
            <div>
              <p className="text-slate-500">Duration</p>
              <p className="font-semibold text-slate-900">{assessment.durationMinutes} min</p>
            </div>
            <div>
              <p className="text-slate-500">Max Attempts</p>
              <p className="font-semibold text-slate-900">{assessment.maxAttempts}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 p-3 space-y-1">
              <p className="font-semibold text-slate-800">Academic Scope & Batches</p>
              <p className="text-slate-600">Subject: {assessment.subject?.name || 'All Subjects'}</p>
              <p className="text-slate-600">Course: {assessment.course?.name || 'All Courses'}</p>
              <p className="text-slate-600">
                Batches: {(assessment.batches || []).length ? assessment.batches.map((b) => b.name).join(', ') : assessment.visibility}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 space-y-1">
              <p className="font-semibold text-slate-800">Delivery & Evaluation Rules</p>
              <p className="text-slate-600">Navigation: {assessment.navigationPolicy}</p>
              <p className="text-slate-600">Result Release: {assessment.resultReleasePolicy}</p>
              <p className="text-slate-600">Randomize Questions/Options: {assessment.shuffleQuestions ? 'Yes' : 'No'} / {assessment.shuffleOptions ? 'Yes' : 'No'}</p>
            </div>
          </div>

          {!caps.canViewAnswerKeys && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Interactive student timed attempt launching will activate in Module 30.
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
