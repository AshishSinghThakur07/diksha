// client/src/components/assignments/AssignmentSubmissionForm.jsx
import React, { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Paperclip, Send, Trash2 } from 'lucide-react';
import { Button } from '../ui';
import { Select, Textarea } from '../forms';
import { Alert } from '../feedback';
import { FileUploadZone } from '../files';
import { describeError, resubmitAssignment, submitAssignment } from '../../services/assignmentService';
import {
  SUBMISSION_TYPE_LABELS,
  createSubmissionFormSchema,
  isPastDue,
} from '../../utils/assignmentPresentation';

export const AssignmentSubmissionForm = ({
  assignment,
  latestSubmission = null,
  attemptCount = 0,
  onSubmitted,
}) => {
  const allowedTypes = useMemo(
    () =>
      assignment?.allowedSubmissionTypes?.length
        ? assignment.allowedSubmissionTypes
        : ['file', 'text', 'file_and_text'],
    [assignment]
  );

  const schema = useMemo(() => createSubmissionFormSchema(assignment), [assignment]);
  const [attachedFiles, setAttachedFiles] = useState([]);
  const [serverError, setServerError] = useState(null);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      submissionType: allowedTypes[0],
      textResponse: '',
      fileIds: [],
    },
  });

  const selectedType = watch('submissionType');
  const textValue = watch('textResponse') || '';
  const maxAttempts = assignment?.maximumAttempts || 1;
  const maxFiles = assignment?.maximumFileCount || 5;
  const maxText = assignment?.maximumTextLength || 10000;

  const isClosed = assignment?.status !== 'published';
  const overdueBlocked = isPastDue(assignment?.dueAt) && !assignment?.allowLateSubmission;
  const canSubmitAttempt =
    !isClosed &&
    !overdueBlocked &&
    attemptCount < maxAttempts &&
    (!latestSubmission ||
      latestSubmission.status === 'resubmission_requested' ||
      Boolean(assignment?.allowResubmission));

  const handleFileUploaded = (fileDoc) => {
    const id = String(fileDoc._id || fileDoc.id);
    if (attachedFiles.some((f) => f.id === id)) return;
    if (attachedFiles.length >= maxFiles) return;
    const nextFiles = [...attachedFiles, { id, name: fileDoc.originalName, extension: fileDoc.extension }];
    setAttachedFiles(nextFiles);
    setValue(
      'fileIds',
      nextFiles.map((f) => f.id),
      { shouldValidate: true }
    );
  };

  const removeAttachedFile = (id) => {
    const nextFiles = attachedFiles.filter((f) => f.id !== id);
    setAttachedFiles(nextFiles);
    setValue(
      'fileIds',
      nextFiles.map((f) => f.id),
      { shouldValidate: true }
    );
  };

  const submitHandler = async (values) => {
    setServerError(null);
    const clientRequestId = `${assignment._id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      submissionType: values.submissionType,
      textResponse: values.textResponse || '',
      fileIds: values.submissionType === 'text' ? [] : values.fileIds,
      clientRequestId,
    };

    try {
      const result =
        latestSubmission &&
        (latestSubmission.status === 'resubmission_requested' || assignment?.allowResubmission)
          ? await resubmitAssignment(latestSubmission._id, payload)
          : await submitAssignment(assignment._id, payload);

      setAttachedFiles([]);
      reset({ submissionType: values.submissionType, textResponse: '', fileIds: [] });
      onSubmitted?.(result.submission);
    } catch (err) {
      setServerError(describeError(err, 'Unable to submit assignment right now.'));
    }
  };

  if (isClosed) {
    return (
      <Alert variant="warning" title="Submissions Closed">
        This assignment is closed and no longer accepts new submissions.
      </Alert>
    );
  }

  if (overdueBlocked && !latestSubmission) {
    return (
      <Alert variant="error" title="Deadline Passed">
        The deadline has passed and late submissions are disabled for this assignment.
      </Alert>
    );
  }

  if (!canSubmitAttempt) {
    return (
      <Alert variant="info" title="Submission Recorded">
        You have used {attemptCount} of {maxAttempts} allowed attempt(s). Wait for teacher feedback.
      </Alert>
    );
  }

  return (
    <form onSubmit={handleSubmit(submitHandler)} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">
          {latestSubmission ? `Submit Attempt #${attemptCount + 1}` : 'Submit Your Work'}
        </h4>
        <span className="text-xs text-slate-500">
          Attempt {attemptCount + 1} of {maxAttempts}
        </span>
      </div>

      {isPastDue(assignment?.dueAt) && assignment?.allowLateSubmission ? (
        <Alert variant="warning">This assignment is past its due date. Your submission will be flagged as late.</Alert>
      ) : null}

      {serverError ? <Alert variant="error">{serverError.message}</Alert> : null}

      <Controller
        name="submissionType"
        control={control}
        render={({ field }) => (
          <Select
            label="Submission Format"
            value={field.value}
            onChange={(e) => field.onChange(e.target.value)}
            error={errors.submissionType?.message}
          >
            {allowedTypes.map((type) => (
              <option key={type} value={type}>
                {SUBMISSION_TYPE_LABELS[type] || type}
              </option>
            ))}
          </Select>
        )}
      />

      {selectedType === 'text' || selectedType === 'file_and_text' ? (
        <div className="space-y-1">
          <Controller
            name="textResponse"
            control={control}
            render={({ field }) => (
              <Textarea
                label="Written Response"
                rows={5}
                placeholder="Type your solution, summary, or teacher notes..."
                value={field.value}
                onChange={field.onChange}
                error={errors.textResponse?.message}
              />
            )}
          />
          <div className="text-right text-xs text-slate-500">
            {textValue.length} / {maxText} characters
          </div>
        </div>
      ) : null}

      {selectedType === 'file' || selectedType === 'file_and_text' ? (
        <div className="space-y-2.5">
          <div className="text-xs font-medium text-slate-700">
            Attach Submission Files (max {maxFiles}; allowed: {(assignment?.allowedFileTypes || []).join(', ').toUpperCase()})
          </div>
          {attachedFiles.length < maxFiles ? (
            <FileUploadZone
              defaultCategory="assignment"
              allowedCategories={['assignment']}
              onUploaded={handleFileUploaded}
            />
          ) : null}

          {attachedFiles.length > 0 ? (
            <div className="space-y-1.5">
              {attachedFiles.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 text-slate-800 truncate">
                    <Paperclip className="h-3.5 w-3.5 text-indigo-600" />
                    {file.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAttachedFile(file.id)}
                    className="text-rose-600 hover:text-rose-800"
                    aria-label={`Remove ${file.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {errors.fileIds?.message ? <p className="text-xs text-rose-600">{errors.fileIds.message}</p> : null}
        </div>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          <Send className="h-4 w-4 mr-1.5" />
          {isSubmitting ? 'Submitting...' : latestSubmission ? 'Submit New Attempt' : 'Submit Assignment'}
        </Button>
      </div>
    </form>
  );
};
