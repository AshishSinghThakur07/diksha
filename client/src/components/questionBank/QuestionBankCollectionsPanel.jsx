// client/src/components/questionBank/QuestionBankCollectionsPanel.jsx
// Reusable Question Bank Collections CRUD, Visibility Management, Archive/Restore & Quick Filtering (Module 26).

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, FolderKanban, Pencil, Plus, RotateCcw } from 'lucide-react';
import { Modal, useToast } from '../feedback';
import { Button, Card } from '../ui';
import { Input, Select, Textarea } from '../forms';
import { Badge, EmptyState } from '../data-display';
import {
  archiveQuestionBank,
  createQuestionBank,
  describeError,
  restoreQuestionBank,
  updateQuestionBank,
} from '../../services/questionBankService';
import {
  BANK_VISIBILITY_META,
  questionBankCollectionSchema,
} from '../../utils/questionBankPresentation';

export const QuestionBankCollectionsPanel = ({
  banks = [],
  meta = {},
  selectedBankId = '',
  onSelectBank,
  isLoading = false,
}) => {
  const [editorBank, setEditorBank] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const queryClient = useQueryClient();
  const toast = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(questionBankCollectionSchema),
    defaultValues: { name: '', description: '', branchId: '', academicSessionId: '', courseId: '', subjectId: '', visibility: 'department' },
  });

  useEffect(() => {
    if (!modalOpen) return;
    if (editorBank) {
      reset({
        name: editorBank.name || '',
        description: editorBank.description || '',
        branchId: editorBank.branchId ? String(editorBank.branchId) : '',
        academicSessionId: editorBank.academicSessionId ? String(editorBank.academicSessionId) : '',
        courseId: editorBank.courseId ? String(editorBank.courseId) : '',
        subjectId: editorBank.subjectId ? String(editorBank.subjectId) : '',
        visibility: editorBank.visibility || 'department',
      });
    } else {
      reset({ name: '', description: '', branchId: '', academicSessionId: '', courseId: '', subjectId: '', visibility: 'department' });
    }
  }, [modalOpen, editorBank, reset]);

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      const payload = {
        name: values.name,
        description: values.description || '',
        branchId: values.branchId || null,
        academicSessionId: values.academicSessionId || null,
        courseId: values.courseId || null,
        subjectId: values.subjectId || null,
        visibility: values.visibility,
      };
      if (editorBank?._id) {
        return updateQuestionBank(editorBank._id, { ...payload, expectedUpdatedAt: editorBank.updatedAt });
      }
      return createQuestionBank(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['question-banks'] });
      queryClient.invalidateQueries({ queryKey: ['question-bank-meta'] });
      toast.success(editorBank ? 'Collection updated.' : 'Question bank collection created.');
      setModalOpen(false);
    },
    onError: (err) => toast.error(describeError(err, 'Failed to save question bank collection.')),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, restore }) => (restore ? restoreQuestionBank(id) : archiveQuestionBank(id)),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['question-banks'] });
      queryClient.invalidateQueries({ queryKey: ['question-bank-meta'] });
      toast.success(vars.restore ? 'Collection restored.' : 'Collection archived.');
    },
    onError: (err) => toast.error(describeError(err, 'Failed to update collection status.')),
  });

  return (
    <>
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-primary-600" />
            <h3 className="text-sm font-semibold text-slate-900">Question Bank Collections</h3>
            <Badge variant="neutral">{banks.length}</Badge>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setEditorBank(null);
              setModalOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            New Collection
          </Button>
        </div>

        {isLoading ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading collections...</div>
        ) : banks.length === 0 ? (
          <EmptyState
            title="No collections yet"
            description="Group reusable questions into topical or subject-wise collections without duplicating questions."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {banks.map((bank) => {
              const visMeta = BANK_VISIBILITY_META[bank.visibility] || BANK_VISIBILITY_META.department;
              const isSelected = String(selectedBankId) === String(bank._id);
              return (
                <div
                  key={bank._id}
                  className={`rounded-xl border p-3.5 transition-all flex flex-col justify-between gap-3 ${
                    isSelected ? 'border-primary-500 bg-primary-50/40 ring-1 ring-primary-200' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectBank(isSelected ? '' : String(bank._id))}
                        className="text-left font-semibold text-sm text-slate-900 hover:text-primary-700"
                      >
                        {bank.name}
                      </button>
                      <Badge variant={bank.status === 'archived' ? 'danger' : visMeta.badge}>
                        {bank.status === 'archived' ? 'Archived' : visMeta.label}
                      </Badge>
                    </div>
                    {bank.description && <p className="text-xs text-slate-500 line-clamp-2">{bank.description}</p>}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>{bank.questionCount || 0} question(s)</span>
                      {bank.subject?.name && <span>• {bank.subject.name}</span>}
                      {bank.branch?.name && <span>• {bank.branch.name}</span>}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <Button
                      type="button"
                      variant={isSelected ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => onSelectBank(isSelected ? '' : String(bank._id))}
                    >
                      {isSelected ? 'Showing Items' : 'Filter Questions'}
                    </Button>
                    <div className="flex items-center gap-1">
                      {bank.capabilities?.canEdit && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label="Edit collection"
                          onClick={() => {
                            setEditorBank(bank);
                            setModalOpen(true);
                          }}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      {bank.capabilities?.canArchive && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label="Archive collection"
                          onClick={() => archiveMutation.mutate({ id: bank._id, restore: false })}
                        >
                          <Archive className="w-3.5 h-3.5 text-amber-600" />
                        </Button>
                      )}
                      {bank.capabilities?.canRestore && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label="Restore collection"
                          onClick={() => archiveMutation.mutate({ id: bank._id, restore: true })}
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        size="md"
        title={editorBank ? 'Edit Question Bank Collection' : 'New Question Bank Collection'}
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="question-bank-collection-form" loading={saveMutation.isPending || isSubmitting}>
              {editorBank ? 'Save Changes' : 'Create Collection'}
            </Button>
          </div>
        }
      >
        <form id="question-bank-collection-form" onSubmit={handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
          <Input label="Collection Name" required placeholder="e.g. Organic Chemistry Rapid Fire" {...register('name')} error={errors.name?.message} />
          <Textarea label="Description" rows={3} placeholder="Describe scope, target exams, or notes..." {...register('description')} error={errors.description?.message} />
          <Select label="Visibility" placeholder="" {...register('visibility')}>
            <option value="department">Department / Assigned Branches</option>
            <option value="institute">Institute-Wide</option>
            <option value="private">Private (Owner Only)</option>
          </Select>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select label="Branch Scope" placeholder="" {...register('branchId')}>
              <option value="">Institute-Wide</option>
              {(meta.branches || []).map((b) => (
                <option key={b._id} value={b._id}>{b.name}</option>
              ))}
            </Select>
            <Select label="Subject" placeholder="" {...register('subjectId')}>
              <option value="">Any Subject</option>
              {(meta.subjects || []).map((s) => (
                <option key={s._id} value={s._id}>{s.name}</option>
              ))}
            </Select>
          </div>
        </form>
      </Modal>
    </>
  );
};
