// client/src/components/assignments/AssignmentCard.jsx
import React from 'react';
import { CalendarClock, CheckCircle2, ClipboardCheck, FileText, Users } from 'lucide-react';
import { Button, Card } from '../ui';
import {
  assignmentStatusMeta,
  assignmentTypeLabel,
  formatDueDateLabel,
  formatMarksDisplay,
  isPastDue,
  studentStatusMeta,
} from '../../utils/assignmentPresentation';

export const AssignmentCard = ({
  assignment,
  roleMode = 'student',
  onOpen,
  onEdit,
  onPublish,
  onClose,
  onArchive,
  onDelete,
  busyId = null,
}) => {
  const isStaff = roleMode === 'staff';
  const overdue = isPastDue(assignment.dueAt) && !assignment.mySubmission;
  const staffBadge = assignmentStatusMeta(assignment.status);
  const stuBadge = studentStatusMeta(assignment.studentStatus);
  const badge = isStaff ? staffBadge : stuBadge;
  const isBusy = busyId === assignment._id;
  const caps = assignment.capabilities || {};

  return (
    <Card className="flex flex-col justify-between p-4 border border-slate-200 hover:border-indigo-300 transition-colors">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.tone}`}>
              {badge.label}
            </span>
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
              {assignmentTypeLabel(assignment.assignmentType)}
            </span>
            {assignment.mySubmission?.isLate ? (
              <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-medium">
                Late
              </span>
            ) : null}
          </div>
          <span className="text-xs font-semibold text-slate-600 shrink-0">
            {isStaff ? `${assignment.maximumMarks} pts` : formatMarksDisplay(assignment.mySubmission, assignment.maximumMarks)}
          </span>
        </div>

        <div>
          <h3 className="text-base font-semibold text-slate-900 line-clamp-2">{assignment.title}</h3>
          {assignment.description ? (
            <p className="mt-1 text-xs text-slate-600 line-clamp-2">{assignment.description}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
          {assignment.subject?.name ? <span className="font-medium text-indigo-700">{assignment.subject.name}</span> : null}
          {assignment.chapterTitle ? <span>Ch: {assignment.chapterTitle}</span> : null}
          {assignment.batches?.length > 0 ? (
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {assignment.batches.map((b) => b.name).join(', ')}
            </span>
          ) : null}
        </div>

        <div className={`flex items-center gap-1.5 text-xs ${overdue ? 'text-rose-700 font-medium' : 'text-slate-600'}`}>
          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
          <span>Due: {formatDueDateLabel(assignment.dueAt)}</span>
        </div>

        {isStaff && assignment.stats ? (
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center text-xs">
            <div>
              <div className="font-semibold text-slate-900">{assignment.stats.submittedCount}</div>
              <div className="text-slate-500">Submitted</div>
            </div>
            <div>
              <div className="font-semibold text-slate-900">{assignment.stats.pendingCount}</div>
              <div className="text-slate-500">Pending</div>
            </div>
            <div>
              <div className="font-semibold text-emerald-700">{assignment.stats.evaluatedCount}</div>
              <div className="text-slate-500">Evaluated</div>
            </div>
          </div>
        ) : null}

        {!isStaff && assignment.mySubmission?.status === 'resubmission_requested' ? (
          <div className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs text-amber-800">
            Revision requested: {assignment.mySubmission.resubmissionReason || 'Check teacher feedback'}
          </div>
        ) : null}
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" variant="primary" onClick={() => onOpen?.(assignment)}>
          {isStaff ? (
            <span className="inline-flex items-center gap-1">
              <ClipboardCheck className="h-3.5 w-3.5" />
              Review & Evaluate
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              {assignment.mySubmission ? <CheckCircle2 className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
              {assignment.mySubmission ? 'View / Attempt' : 'Open & Submit'}
            </span>
          )}
        </Button>

        {isStaff ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {caps.canPublish ? (
              <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => onPublish?.(assignment)}>
                Publish
              </Button>
            ) : null}
            {caps.canEdit ? (
              <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => onEdit?.(assignment)}>
                Edit
              </Button>
            ) : null}
            {caps.canClose ? (
              <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => onClose?.(assignment)}>
                Close
              </Button>
            ) : null}
            {caps.canArchive ? (
              <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => onArchive?.(assignment)}>
                Archive
              </Button>
            ) : null}
            {caps.canDelete ? (
              <Button size="sm" variant="danger" disabled={isBusy} onClick={() => onDelete?.(assignment)}>
                Delete
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
};
