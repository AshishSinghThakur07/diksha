// client/src/components/assignments/AssignmentDetailPanel.jsx
import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, CalendarClock, Download, Eye, FileText } from 'lucide-react';
import { Button } from '../ui';
import { Skeleton } from '../data-display';
import { Alert, Modal, useToast } from '../feedback';
import {
  downloadFile,
  fetchFilePreviewSource,
  getAssignmentById,
  getMySubmissionHistory,
} from '../../services/assignmentService';
import {
  assignmentTypeLabel,
  formatDueDateLabel,
  studentStatusMeta,
} from '../../utils/assignmentPresentation';
import { AssignmentSubmissionForm } from './AssignmentSubmissionForm';
import { SubmissionHistoryList } from './SubmissionHistoryList';

export const AssignmentDetailPanel = ({
  assignmentId,
  isOpen,
  onClose,
  role = 'student',
  onUpdated,
}) => {
  const { addToast } = useToast();
  const [assignment, setAssignment] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [busyFileId, setBusyFileId] = useState(null);

  const loadDetail = useCallback(async () => {
    if (!assignmentId || !isOpen) return;
    setLoading(true);
    setError(null);
    try {
      const asg = await getAssignmentById(assignmentId);
      setAssignment(asg);
      if (role === 'student') {
        const hist = await getMySubmissionHistory(assignmentId);
        setAttempts(hist?.attempts || []);
      } else {
        setAttempts([]);
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to load assignment details.');
    } finally {
      setLoading(false);
    }
  }, [assignmentId, isOpen, role]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleOpenRefFile = async (file, preview = false) => {
    try {
      setBusyFileId(file.id);
      if (preview) {
        const src = await fetchFilePreviewSource(file.id);
        if (src?.url) {
          window.open(src.url, '_blank', 'noopener,noreferrer');
          return;
        }
      }
      await downloadFile(file.id, file.originalName);
    } catch {
      addToast('Unable to open attachment right now.', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={assignment?.title || 'Assignment Details'}
      size="lg"
    >
      {loading ? (
        <div className="space-y-3 py-4">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : error ? (
        <Alert variant="error">{error}</Alert>
      ) : assignment ? (
        <div className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {assignment.studentStatus ? (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    studentStatusMeta(assignment.studentStatus).tone
                  }`}
                >
                  {studentStatusMeta(assignment.studentStatus).label}
                </span>
              ) : null}
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                {assignmentTypeLabel(assignment.assignmentType)}
              </span>
              {assignment.subject?.name ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                  <BookOpen className="h-3 w-3" /> {assignment.subject.name}
                </span>
              ) : null}
            </div>
            <div className="text-sm font-semibold text-slate-800">
              Max Marks: {assignment.maximumMarks}
              {assignment.passingMarks !== null && assignment.passingMarks !== undefined
                ? ` (Pass: ${assignment.passingMarks})`
                : ''}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
            <div className="flex items-center gap-1.5">
              <CalendarClock className="h-4 w-4 text-slate-500" />
              <span>Due: {formatDueDateLabel(assignment.dueAt)}</span>
            </div>
            <div>
              Teacher: <span className="font-medium">{assignment.creator?.fullName || 'Instructor'}</span>
            </div>
            {assignment.chapterTitle || assignment.topic ? (
              <div className="sm:col-span-2">
                Chapter / Topic: {assignment.chapterTitle || '—'} {assignment.topic ? `• ${assignment.topic}` : ''}
              </div>
            ) : null}
          </div>

          {assignment.description ? (
            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Overview</h4>
              <p className="text-sm text-slate-800 whitespace-pre-wrap">{assignment.description}</p>
            </div>
          ) : null}

          {assignment.instructions ? (
            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Instructions</h4>
              <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800 whitespace-pre-wrap">
                {assignment.instructions}
              </div>
            </div>
          ) : null}

          {assignment.referenceFiles?.length > 0 ? (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reference Files</h4>
              <div className="space-y-1.5">
                {assignment.referenceFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs"
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                      <FileText className="h-3.5 w-3.5 text-indigo-600" />
                      {file.originalName}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="ghost" disabled={busyFileId === file.id} onClick={() => handleOpenRefFile(file, true)}>
                        <Eye className="h-3.5 w-3.5 mr-1" /> Preview
                      </Button>
                      <Button size="sm" variant="secondary" disabled={busyFileId === file.id} onClick={() => handleOpenRefFile(file, false)}>
                        <Download className="h-3.5 w-3.5 mr-1" /> Download
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {role === 'student' ? (
            <div className="space-y-4">
              <AssignmentSubmissionForm
                assignment={assignment}
                latestSubmission={attempts[0] || assignment.mySubmission || null}
                attemptCount={attempts.length || assignment.attemptCount || 0}
                onSubmitted={() => {
                  addToast('Assignment submitted successfully.', 'success');
                  loadDetail();
                  onUpdated?.();
                }}
              />
              <SubmissionHistoryList attempts={attempts} maximumMarks={assignment.maximumMarks} />
            </div>
          ) : null}

          {role === 'parent' && assignment.childSubmissions?.length > 0 ? (
            <div className="space-y-3 border-t border-slate-200 pt-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Child Submission & Evaluation Summary (Read-Only)
              </h4>
              {assignment.childSubmissions.map((cs) => (
                <div key={cs.student._id} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <div className="text-sm font-semibold text-slate-900">
                    {cs.student.fullName} ({cs.student.admissionNumber})
                  </div>
                  <SubmissionHistoryList
                    attempts={cs.submission ? [cs.submission] : []}
                    maximumMarks={assignment.maximumMarks}
                  />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
};
