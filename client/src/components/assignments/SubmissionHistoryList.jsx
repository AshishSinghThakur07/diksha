// client/src/components/assignments/SubmissionHistoryList.jsx
import React, { useState } from 'react';
import { Clock, Download, Eye, History, MessageSquare } from 'lucide-react';
import { Button } from '../ui';
import { useToast } from '../feedback';
import { downloadFile, fetchFilePreviewSource } from '../../services/assignmentService';
import { formatDueDateLabel, formatMarksDisplay, studentStatusMeta } from '../../utils/assignmentPresentation';

export const SubmissionHistoryList = ({ attempts = [], maximumMarks = 100 }) => {
  const { addToast } = useToast();
  const [busyFileId, setBusyFileId] = useState(null);

  const handleDownload = async (file) => {
    try {
      setBusyFileId(file.id);
      await downloadFile(file.id, file.originalName);
    } catch {
      addToast('Unable to download attachment right now.', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  const handlePreview = async (file) => {
    try {
      setBusyFileId(file.id);
      const src = await fetchFilePreviewSource(file.id);
      if (src?.url) {
        window.open(src.url, '_blank', 'noopener,noreferrer');
      } else {
        await downloadFile(file.id, file.originalName);
      }
    } catch {
      addToast('Preview unavailable for this file format; downloading instead.', 'info');
    } finally {
      setBusyFileId(null);
    }
  };

  if (!attempts || attempts.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
        No submission attempts recorded yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
        <History className="h-3.5 w-3.5" />
        Submission Attempts ({attempts.length})
      </div>

      {attempts.map((sub) => {
        const badge = studentStatusMeta(sub.status);
        return (
          <div key={sub._id} className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">Attempt #{sub.attemptNumber}</span>
                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${badge.tone}`}>
                  {badge.label}
                </span>
                {sub.isLate ? (
                  <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-medium">
                    Late Submission
                  </span>
                ) : null}
              </div>
              <div className="text-xs font-semibold text-slate-800">
                Marks: {formatMarksDisplay(sub, maximumMarks)}
              </div>
            </div>

            <div className="flex items-center gap-1 text-xs text-slate-500">
              <Clock className="h-3.5 w-3.5" />
              Submitted {formatDueDateLabel(sub.submittedAt)}
            </div>

            {sub.textResponse ? (
              <div className="rounded-md bg-slate-50 p-2.5 text-sm text-slate-800 whitespace-pre-wrap">
                {sub.textResponse}
              </div>
            ) : null}

            {sub.files?.length > 0 ? (
              <div className="space-y-1.5">
                {sub.files.map((file) => (
                  <div
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs"
                  >
                    <span className="font-medium text-slate-800 truncate">{file.originalName}</span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyFileId === file.id}
                        onClick={() => handlePreview(file)}
                      >
                        <Eye className="h-3.5 w-3.5 mr-1" /> Preview
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyFileId === file.id}
                        onClick={() => handleDownload(file)}
                      >
                        <Download className="h-3.5 w-3.5 mr-1" /> Download
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {sub.teacherFeedback || sub.resubmissionReason ? (
              <div className="rounded-md border border-indigo-100 bg-indigo-50/70 p-2.5 text-xs text-slate-800 space-y-1">
                <div className="flex items-center gap-1 font-semibold text-indigo-900">
                  <MessageSquare className="h-3.5 w-3.5" />
                  Teacher Feedback {sub.evaluator?.fullName ? `— ${sub.evaluator.fullName}` : ''}
                </div>
                {sub.resubmissionReason ? (
                  <div className="text-amber-900 font-medium">Revision Note: {sub.resubmissionReason}</div>
                ) : null}
                {sub.teacherFeedback ? <div>{sub.teacherFeedback}</div> : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};
