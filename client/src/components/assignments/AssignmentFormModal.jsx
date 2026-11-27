// client/src/components/assignments/AssignmentFormModal.jsx
import React, { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Paperclip, Trash2 } from 'lucide-react';
import { Button } from '../ui';
import { Input, Select, Switch, Textarea } from '../forms';
import { Alert, Modal } from '../feedback';
import { FileUploadZone } from '../files';
import { createAssignment, describeError, updateAssignment } from '../../services/assignmentService';
import {
  ASSIGNMENT_TYPE_LABELS,
  DIFFICULTY_LABELS,
  SUBMISSION_TYPE_LABELS,
  assignmentFormSchema,
} from '../../utils/assignmentPresentation';

const toLocalDatetimeInput = (isoOrDate) => {
  if (!isoOrDate) return '';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
};

const makeDefaults = (editing, meta) => {
  const defaultDue = new Date(Date.now() + 3 * 86400000);
  return {
    title: editing?.title || '',
    description: editing?.description || '',
    instructions: editing?.instructions || '',
    branchId: editing?.branchId ? String(editing.branchId) : '',
    academicSessionId: editing?.academicSessionId ? String(editing.academicSessionId) : meta?.sessions?.[0]?._id || '',
    courseId: editing?.courseId ? String(editing.courseId) : '',
    subjectId: editing?.subjectId ? String(editing.subjectId) : '',
    chapterNumber: editing?.chapterNumber ?? '',
    chapterTitle: editing?.chapterTitle || '',
    topic: editing?.topic || '',
    assignmentType: editing?.assignmentType || 'homework',
    difficultyLevel: editing?.difficultyLevel || 'all',
    batchIds: (editing?.batchIds || []).map(String),
    referenceFileIds: (editing?.referenceFileIds || []).map(String),
    maximumMarks: editing?.maximumMarks ?? 25,
    passingMarks: editing?.passingMarks ?? '',
    availableFrom: toLocalDatetimeInput(editing?.availableFrom),
    dueAt: editing?.dueAt ? toLocalDatetimeInput(editing.dueAt) : toLocalDatetimeInput(defaultDue),
    allowLateSubmission: Boolean(editing?.allowLateSubmission),
    allowResubmission: Boolean(editing?.allowResubmission),
    maximumAttempts: editing?.maximumAttempts ?? 1,
    allowedSubmissionTypes: editing?.allowedSubmissionTypes?.length
      ? editing.allowedSubmissionTypes
      : ['file', 'file_and_text'],
    maximumFileCount: editing?.maximumFileCount ?? 5,
    maximumTextLength: editing?.maximumTextLength ?? 10000,
    status: ['draft', 'scheduled', 'published'].includes(editing?.status) ? editing.status : 'published',
    scheduledAt: toLocalDatetimeInput(editing?.scheduledAt),
  };
};

export const AssignmentFormModal = ({
  isOpen,
  onClose,
  editing = null,
  meta = {},
  onSaved,
}) => {
  const isEditing = Boolean(editing?._id);
  const [attachedRefFiles, setAttachedRefFiles] = useState([]);
  const [serverError, setServerError] = useState(null);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(assignmentFormSchema),
    defaultValues: makeDefaults(editing, meta),
  });

  useEffect(() => {
    if (isOpen) {
      reset(makeDefaults(editing, meta));
      setAttachedRefFiles(editing?.referenceFiles || []);
      setServerError(null);
    }
  }, [isOpen, editing, meta, reset]);

  const selectedBranchId = watch('branchId');
  const selectedBatchIds = watch('batchIds') || [];
  const selectedSubTypes = watch('allowedSubmissionTypes') || [];
  const selectedStatus = watch('status');

  const visibleBatches = useMemo(() => {
    const all = meta?.batches || [];
    if (!selectedBranchId) return all;
    return all.filter((b) => String(b.branchId) === String(selectedBranchId));
  }, [meta?.batches, selectedBranchId]);

  const toggleBatch = (id) => {
    const next = selectedBatchIds.includes(id)
      ? selectedBatchIds.filter((b) => b !== id)
      : [...selectedBatchIds, id];
    setValue('batchIds', next, { shouldValidate: true });
  };

  const toggleSubmissionType = (type) => {
    const next = selectedSubTypes.includes(type)
      ? selectedSubTypes.filter((t) => t !== type)
      : [...selectedSubTypes, type];
    setValue('allowedSubmissionTypes', next, { shouldValidate: true });
  };

  const handleUploadedRefFile = (fileDoc) => {
    const id = String(fileDoc._id || fileDoc.id);
    if (attachedRefFiles.some((f) => String(f.id || f._id) === id)) return;
    const next = [...attachedRefFiles, { id, originalName: fileDoc.originalName }];
    setAttachedRefFiles(next);
    setValue(
      'referenceFileIds',
      next.map((f) => String(f.id || f._id)),
      { shouldValidate: true }
    );
  };

  const removeRefFile = (id) => {
    const next = attachedRefFiles.filter((f) => String(f.id || f._id) !== String(id));
    setAttachedRefFiles(next);
    setValue(
      'referenceFileIds',
      next.map((f) => String(f.id || f._id)),
      { shouldValidate: true }
    );
  };

  const onSubmit = async (values) => {
    setServerError(null);
    const payload = {
      title: values.title.trim(),
      description: values.description || '',
      instructions: values.instructions || '',
      branchId: values.branchId || null,
      academicSessionId: values.academicSessionId || null,
      courseId: values.courseId || null,
      subjectId: values.subjectId || null,
      chapterNumber: values.chapterNumber !== '' ? Number(values.chapterNumber) : null,
      chapterTitle: values.chapterTitle || '',
      topic: values.topic || '',
      assignmentType: values.assignmentType,
      difficultyLevel: values.difficultyLevel,
      batchIds: values.batchIds,
      referenceFileIds: values.referenceFileIds,
      maximumMarks: Number(values.maximumMarks),
      passingMarks: values.passingMarks !== '' ? Number(values.passingMarks) : null,
      availableFrom: values.availableFrom ? new Date(values.availableFrom).toISOString() : null,
      dueAt: new Date(values.dueAt).toISOString(),
      allowLateSubmission: Boolean(values.allowLateSubmission),
      allowResubmission: Boolean(values.allowResubmission),
      maximumAttempts: Number(values.maximumAttempts),
      allowedSubmissionTypes: values.allowedSubmissionTypes,
      maximumFileCount: Number(values.maximumFileCount),
      maximumTextLength: Number(values.maximumTextLength),
    };

    try {
      if (isEditing) {
        await updateAssignment(editing._id, {
          ...payload,
          scheduledAt: values.scheduledAt ? new Date(values.scheduledAt).toISOString() : null,
          expectedUpdatedAt: editing.updatedAt,
        });
      } else {
        await createAssignment({
          ...payload,
          status: values.status,
          scheduledAt: values.status === 'scheduled' && values.scheduledAt ? new Date(values.scheduledAt).toISOString() : null,
          clientRequestId: `asg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        });
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      setServerError(describeError(err, 'Unable to save assignment.'));
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit Assignment' : 'Create New Assignment'}
      size="lg"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        {serverError ? <Alert variant="error">{serverError.message}</Alert> : null}

        <Controller
          name="title"
          control={control}
          render={({ field }) => (
            <Input label="Title" required value={field.value} onChange={field.onChange} error={errors.title?.message} />
          )}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Controller
            name="assignmentType"
            control={control}
            render={({ field }) => (
              <Select label="Assignment Type" value={field.value} onChange={(e) => field.onChange(e.target.value)}>
                {Object.entries(ASSIGNMENT_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          />
          <Controller
            name="difficultyLevel"
            control={control}
            render={({ field }) => (
              <Select label="Difficulty Level" value={field.value} onChange={(e) => field.onChange(e.target.value)}>
                {Object.entries(DIFFICULTY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Controller
            name="branchId"
            control={control}
            render={({ field }) => (
              <Select label="Branch (optional)" value={field.value} onChange={(e) => field.onChange(e.target.value)}>
                <option value="">Any / Auto from batch</option>
                {(meta?.branches || []).map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            )}
          />
          <Controller
            name="subjectId"
            control={control}
            render={({ field }) => (
              <Select label="Subject (optional)" value={field.value} onChange={(e) => field.onChange(e.target.value)}>
                <option value="">All / General</option>
                {(meta?.subjects || []).map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Controller
            name="courseId"
            control={control}
            render={({ field }) => (
              <Select label="Course" value={field.value} onChange={(e) => field.onChange(e.target.value)}>
                <option value="">Optional</option>
                {(meta?.courses || []).map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          />
          <Controller
            name="chapterTitle"
            control={control}
            render={({ field }) => <Input label="Chapter" value={field.value} onChange={field.onChange} />}
          />
          <Controller
            name="topic"
            control={control}
            render={({ field }) => <Input label="Topic" value={field.value} onChange={field.onChange} />}
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-slate-700">Target Batches *</label>
          <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 p-2.5 bg-slate-50/70 max-h-32 overflow-y-auto">
            {visibleBatches.length === 0 ? (
              <span className="text-xs text-slate-500">No active batches available for your scope.</span>
            ) : (
              visibleBatches.map((b) => {
                const active = selectedBatchIds.includes(String(b._id));
                return (
                  <button
                    key={b._id}
                    type="button"
                    onClick={() => toggleBatch(String(b._id))}
                    className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-indigo-400'
                    }`}
                  >
                    {b.name}
                  </button>
                );
              })
            )}
          </div>
          {errors.batchIds?.message ? <p className="text-xs text-rose-600">{errors.batchIds.message}</p> : null}
        </div>

        <Controller
          name="description"
          control={control}
          render={({ field }) => <Textarea label="Summary / Overview" rows={2} value={field.value} onChange={field.onChange} />}
        />

        <Controller
          name="instructions"
          control={control}
          render={({ field }) => (
            <Textarea label="Detailed Instructions" rows={3} value={field.value} onChange={field.onChange} />
          )}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Controller
            name="maximumMarks"
            control={control}
            render={({ field }) => (
              <Input
                type="number"
                label="Max Marks"
                value={field.value}
                onChange={field.onChange}
                error={errors.maximumMarks?.message}
              />
            )}
          />
          <Controller
            name="passingMarks"
            control={control}
            render={({ field }) => (
              <Input
                type="number"
                label="Passing Marks"
                value={field.value}
                onChange={field.onChange}
                error={errors.passingMarks?.message}
              />
            )}
          />
          <Controller
            name="availableFrom"
            control={control}
            render={({ field }) => (
              <Input
                type="datetime-local"
                label="Available From"
                value={field.value}
                onChange={field.onChange}
                error={errors.availableFrom?.message}
              />
            )}
          />
          <Controller
            name="dueAt"
            control={control}
            render={({ field }) => (
              <Input
                type="datetime-local"
                label="Due Date *"
                value={field.value}
                onChange={field.onChange}
                error={errors.dueAt?.message}
              />
            )}
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-slate-700">Allowed Student Submission Formats *</label>
          <div className="flex flex-wrap gap-2">
            {Object.entries(SUBMISSION_TYPE_LABELS).map(([k, label]) => {
              const active = selectedSubTypes.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => toggleSubmissionType(k)}
                  className={`rounded-md px-2.5 py-1 text-xs border font-medium ${
                    active ? 'bg-indigo-50 text-indigo-700 border-indigo-400' : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {errors.allowedSubmissionTypes?.message ? (
            <p className="text-xs text-rose-600">{errors.allowedSubmissionTypes.message}</p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <Controller
            name="maximumAttempts"
            control={control}
            render={({ field }) => (
              <Input type="number" min={1} max={20} label="Max Attempts" value={field.value} onChange={field.onChange} />
            )}
          />
          <Controller
            name="allowLateSubmission"
            control={control}
            render={({ field }) => (
              <div className="pt-4">
                <Switch label="Allow Late Submission" checked={field.value} onChange={field.onChange} />
              </div>
            )}
          />
          <Controller
            name="allowResubmission"
            control={control}
            render={({ field }) => (
              <div className="pt-4">
                <Switch label="Allow Resubmission" checked={field.value} onChange={field.onChange} />
              </div>
            )}
          />
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-700">Reference Worksheets / Attachments (optional)</label>
          <FileUploadZone defaultCategory="assignment" allowedCategories={['assignment']} onUploaded={handleUploadedRefFile} />
          {attachedRefFiles.length > 0 ? (
            <div className="space-y-1">
              {attachedRefFiles.map((f) => {
                const fid = String(f.id || f._id);
                return (
                  <div key={fid} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-1.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-700">
                      <Paperclip className="h-3.5 w-3.5 text-indigo-600" />
                      {f.originalName}
                    </span>
                    <button type="button" className="text-rose-600 hover:text-rose-800" onClick={() => removeRefFile(fid)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        {!isEditing ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <Select label="Initial Status" value={field.value} onChange={(e) => field.onChange(e.target.value)}>
                  <option value="published">Publish Now</option>
                  <option value="draft">Save as Draft</option>
                  <option value="scheduled">Schedule Publication</option>
                </Select>
              )}
            />
            {selectedStatus === 'scheduled' ? (
              <Controller
                name="scheduledAt"
                control={control}
                render={({ field }) => (
                  <Input
                    type="datetime-local"
                    label="Scheduled Publish Time"
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.scheduledAt?.message}
                  />
                )}
              />
            ) : null}
          </div>
        ) : null}

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Assignment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
