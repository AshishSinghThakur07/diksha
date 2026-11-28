// client/src/components/questionBank/QuestionList.jsx
// Responsive Question Bank Repository List with selection, collection assignment, preview, versions & archive actions (Module 26).

import { Archive, Eye, FolderPlus, History, Paperclip, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { Button, Card } from '../ui';
import { Badge, EmptyState, Skeleton } from '../data-display';
import { Checkbox } from '../forms';
import { ListPagination } from '../students/ListPagination';
import {
  getDifficultyBadgeProps,
  getStatusBadgeProps,
  getTypeBadgeProps,
} from '../../utils/questionBankPresentation';

export const QuestionList = ({
  questions = [],
  pagination = { page: 1, pages: 1, total: 0, limit: 20 },
  isLoading = false,
  selectedIds = [],
  onToggleSelect,
  onSelectAllVisible,
  onPageChange,
  onPreview,
  onEdit,
  onHistory,
  onArchive,
  onRestore,
  activeBankId = '',
  onRemoveFromBank,
  onCreateNew,
}) => {
  const selectedSet = new Set(selectedIds);
  const allVisibleSelected = questions.length > 0 && questions.every((q) => selectedSet.has(String(q._id)));

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="p-4">
            <Skeleton className="h-5 w-1/3 mb-2" />
            <Skeleton className="h-4 w-5/6" />
          </Card>
        ))}
      </div>
    );
  }

  if (!questions.length) {
    return (
      <EmptyState
        title="No matching questions found"
        description="Adjust your search filters or create a new reusable question in your institute bank."
        action={
          onCreateNew ? (
            <Button type="button" onClick={onCreateNew}>
              <FolderPlus className="w-4 h-4 mr-1.5" />
              Create Question
            </Button>
          ) : null
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1 text-xs text-slate-500">
        <Checkbox
          label={`Select all ${questions.length} visible question(s)`}
          checked={allVisibleSelected}
          onChange={() => onSelectAllVisible(questions.map((q) => String(q._id)), !allVisibleSelected)}
        />
        <span>{pagination.total} total matching record(s)</span>
      </div>

      {questions.map((q) => {
        const typeMeta = getTypeBadgeProps(q.questionType);
        const diffMeta = getDifficultyBadgeProps(q.difficulty);
        const statusMeta = getStatusBadgeProps(q.status);
        const isChecked = selectedSet.has(String(q._id));

        return (
          <Card
            key={q._id}
            className={`p-4 transition-colors ${isChecked ? 'border-primary-400 bg-primary-50/20' : 'border-slate-200'}`}
          >
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <div className="pt-1">
                  <Checkbox
                    checked={isChecked}
                    onChange={() => onToggleSelect(String(q._id))}
                    aria-label="Select question"
                  />
                </div>
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={typeMeta.badge}>{typeMeta.label}</Badge>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${diffMeta.colorClass}`}>
                      {diffMeta.label}
                    </span>
                    <Badge variant={statusMeta.badge}>{statusMeta.label}</Badge>
                    <Badge variant="neutral">v{q.version}</Badge>
                    <span className="text-xs font-medium text-slate-600">
                      +{q.marks} {q.negativeMarks > 0 ? `/ -${q.negativeMarks}` : ''} marks
                    </span>
                    {q.attachments?.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <Paperclip className="w-3 h-3" /> {q.attachments.length}
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-medium text-slate-900 line-clamp-2">{q.questionText}</p>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {q.subject?.name && <span className="font-medium text-slate-700">{q.subject.name}</span>}
                    {q.course?.name && <span>• {q.course.name}</span>}
                    {q.chapterTitle && (
                      <span>
                        • {q.chapterNumber ? `Ch ${q.chapterNumber}: ` : ''}
                        {q.chapterTitle}
                      </span>
                    )}
                    {q.topic && <span>• {q.topic}</span>}
                    {q.creator?.fullName && <span>• By {q.creator.fullName}</span>}
                  </div>

                  {q.tags?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {q.tags.map((tag) => (
                        <span key={tag} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <Button type="button" variant="secondary" size="sm" onClick={() => onPreview(q)}>
                  <Eye className="w-3.5 h-3.5 mr-1" />
                  Preview
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => onHistory(q)}>
                  <History className="w-3.5 h-3.5 mr-1" />
                  History
                </Button>
                {q.capabilities?.canEdit && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(q)}>
                    <Pencil className="w-3.5 h-3.5 mr-1" />
                    Edit
                  </Button>
                )}
                {activeBankId && onRemoveFromBank && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onRemoveFromBank(activeBankId, String(q._id))}
                    className="text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" />
                    Remove from Bank
                  </Button>
                )}
                {q.capabilities?.canArchive && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Archive question"
                    title="Archive question"
                    onClick={() => onArchive(q._id)}
                  >
                    <Archive className="w-3.5 h-3.5 text-amber-600" />
                  </Button>
                )}
                {q.capabilities?.canRestore && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Restore question"
                    title="Restore question"
                    onClick={() => onRestore(q._id)}
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                  </Button>
                )}
              </div>
            </div>
          </Card>
        );
      })}

      <ListPagination
        pagination={pagination}
        shown={questions.length}
        onPage={onPageChange}
        label="Question bank pagination"
      />
    </div>
  );
};
