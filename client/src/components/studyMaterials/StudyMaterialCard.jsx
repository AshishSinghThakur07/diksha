// client/src/components/studyMaterials/StudyMaterialCard.jsx
import React from 'react';
import {
  Archive,
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  Video,
} from 'lucide-react';
import { Button, Card } from '../ui';
import { formatFileSize } from '../../utils/filePresentation';
import {
  describeMaterialAudience,
  difficultyLabel,
  formatChapterLabel,
  materialStatusMeta,
  materialTypeLabel,
} from '../../utils/studyMaterialPresentation';

const TypeIcon = ({ materialType }) => {
  if (materialType === 'video_link') return <Video className="h-4 w-4 text-rose-600" />;
  if (materialType === 'external_link') return <Globe className="h-4 w-4 text-sky-600" />;
  return <FileText className="h-4 w-4 text-primary-600" />;
};

export const StudyMaterialCard = ({
  material,
  showManagement = false,
  onView,
  onDownload,
  onEdit,
  onPublish,
  onUnpublish,
  onArchive,
  onRestore,
  onDelete,
  busyId = null,
}) => {
  const statusInfo = materialStatusMeta(material.status);
  const chapter = formatChapterLabel(material);
  const isBusy = busyId === material._id;
  const caps = material.capabilities || {};

  return (
    <Card className="flex flex-col justify-between transition-shadow hover:shadow-md">
      <Card.Body className="space-y-3">
        {/* Top badges */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-medium text-primary-700 border border-primary-100">
              <TypeIcon materialType={material.materialType} />
              {material.category || 'Class Notes'}
            </span>
            {showManagement && (
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusInfo.tone}`}>
                {statusInfo.label}
              </span>
            )}
          </div>
          {material.difficultyLevel && material.difficultyLevel !== 'all' && (
            <span className="text-[11px] font-medium text-slate-500 bg-slate-100 rounded px-2 py-0.5">
              {difficultyLabel(material.difficultyLevel)}
            </span>
          )}
        </div>

        {/* Title & description */}
        <div>
          <h3 className="text-base font-semibold text-slate-900 line-clamp-2">{material.title}</h3>
          {material.description && (
            <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">{material.description}</p>
          )}
        </div>

        {/* Academic metadata */}
        <div className="flex flex-wrap gap-1.5 text-xs text-slate-600">
          {material.subject?.name && (
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
              <BookOpen className="h-3 w-3 text-slate-500" />
              {material.subject.name}
            </span>
          )}
          {material.course?.name && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">{material.course.name}</span>
          )}
          {chapter && (
            <span className="rounded-md bg-amber-50 px-2 py-0.5 text-amber-800 border border-amber-100">{chapter}</span>
          )}
          {material.topic && (
            <span className="rounded-md bg-slate-50 px-2 py-0.5 text-slate-600 border border-slate-200">{material.topic}</span>
          )}
        </div>

        {/* Resource & audience summary */}
        <div className="text-xs text-slate-500 space-y-1 border-t border-slate-100 pt-2">
          <div className="flex items-center justify-between gap-2">
            <span>
              {materialTypeLabel(material.materialType)}
              {material.file?.sizeBytes ? ` · ${formatFileSize(material.file.sizeBytes)}` : ''}
            </span>
            {material.publishedAt && (
              <span>{new Date(material.publishedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
            )}
          </div>
          <p className="truncate">
            Scope: <span className="font-medium text-slate-700">{describeMaterialAudience(material)}</span>
            {material.creator?.fullName ? ` · By ${material.creator.fullName}` : ''}
          </p>
        </div>

        {/* Tags */}
        {material.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {material.tags.slice(0, 5).map((tag) => (
              <span key={tag} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                #{tag}
              </span>
            ))}
          </div>
        )}
      </Card.Body>

      {/* Actions */}
      <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 rounded-b-xl">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" size="sm" variant="primary" onClick={() => onView?.(material)}>
            <Eye className="h-3.5 w-3.5 mr-1" />
            View
          </Button>
          {material.materialType === 'file' ? (
            <Button type="button" size="sm" variant="secondary" onClick={() => onDownload?.(material)}>
              <Download className="h-3.5 w-3.5 mr-1" />
              Download
            </Button>
          ) : (
            <Button type="button" size="sm" variant="secondary" onClick={() => onDownload?.(material)}>
              <ExternalLink className="h-3.5 w-3.5 mr-1" />
              Open Link
            </Button>
          )}
        </div>

        {showManagement && (
          <div className="flex flex-wrap items-center gap-1">
            {caps.canEdit && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onEdit?.(material)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-50"
                title="Edit material"
                aria-label={`Edit ${material.title}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {caps.canPublish && material.status !== 'archived' && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onPublish?.(material)}
                className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 disabled:opacity-50"
                title="Publish now"
                aria-label={`Publish ${material.title}`}
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            )}
            {caps.canUnpublish && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onUnpublish?.(material)}
                className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50 disabled:opacity-50"
                title="Move to draft"
                aria-label={`Unpublish ${material.title}`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            {caps.canArchive && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onArchive?.(material)}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-50"
                title="Archive material"
                aria-label={`Archive ${material.title}`}
              >
                <Archive className="h-3.5 w-3.5" />
              </button>
            )}
            {caps.canRestore && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onRestore?.(material)}
                className="rounded-lg p-1.5 text-primary-600 hover:bg-primary-50 disabled:opacity-50"
                title="Restore to draft"
                aria-label={`Restore ${material.title}`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            {caps.canDelete && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDelete?.(material)}
                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                title="Delete material"
                aria-label={`Delete ${material.title}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
};

export default StudyMaterialCard;
