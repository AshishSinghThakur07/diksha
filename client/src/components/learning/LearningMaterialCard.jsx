// client/src/components/learning/LearningMaterialCard.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CheckCircle2, Download, ExternalLink, FileText, Globe, Video } from 'lucide-react';
import { Button, Card } from '../ui';
import { BookmarkButton } from './BookmarkButton';
import { OfflineSaveButton } from './OfflineSaveButton';
import { formatFileSize } from '../../utils/filePresentation';
import { formatChapterLabel, materialTypeLabel } from '../../utils/studyMaterialPresentation';
import { useLearningStore } from '../../store/learningStore';

const TypeIcon = ({ materialType }) => {
  if (materialType === 'video_link') return <Video className="h-4 w-4 text-rose-600" />;
  if (materialType === 'external_link') return <Globe className="h-4 w-4 text-sky-600" />;
  return <FileText className="h-4 w-4 text-primary-600" />;
};

export const LearningMaterialCard = ({ material, onDownload, offlineActionSlot = null }) => {
  const offlineItems = useLearningStore((s) => s.offlineItems);
  const offlineRecord = offlineItems.find((i) => i.materialId === material._id && i.status === 'saved');
  const chapter = formatChapterLabel(material);

  return (
    <Card className="flex flex-col justify-between transition-shadow hover:shadow-md">
      <Card.Body className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-50 border border-primary-100 px-2.5 py-0.5 text-xs font-medium text-primary-700">
            <TypeIcon materialType={material.materialType} />
            {material.category || 'Class Notes'}
          </span>
          {offlineRecord && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              Saved Offline
            </span>
          )}
        </div>

        <div>
          <Link
            to={`/dashboard/learn/materials/${material._id}`}
            className="text-base font-semibold text-slate-900 hover:text-primary-700 line-clamp-2"
          >
            {material.title}
          </Link>
          {material.description && (
            <p className="mt-1 text-xs text-slate-600 line-clamp-2">{material.description}</p>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {material.subject?.name && (
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
              <BookOpen className="h-3 w-3 text-slate-500" />
              {material.subject.name}
            </span>
          )}
          {chapter && (
            <span className="rounded-md bg-amber-50 border border-amber-100 px-2 py-0.5 text-amber-800">{chapter}</span>
          )}
          {material.topic && (
            <span className="rounded-md bg-slate-50 border border-slate-200 px-2 py-0.5 text-slate-600">{material.topic}</span>
          )}
        </div>

        <div className="border-t border-slate-100 pt-2 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>
            {materialTypeLabel(material.materialType)}
            {material.file?.sizeBytes ? ` · ${formatFileSize(material.file.sizeBytes)}` : ''}
          </span>
          <span>
            {material.creator?.fullName ? `${material.creator.fullName} · ` : ''}
            {material.publishedAt
              ? new Date(material.publishedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
              : ''}
          </span>
        </div>
      </Card.Body>

      <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 rounded-b-xl">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link to={`/dashboard/learn/materials/${material._id}`}>
            <Button type="button" size="sm" variant="primary">Open</Button>
          </Link>
          {onDownload && (
            <Button type="button" size="sm" variant="secondary" onClick={() => onDownload(material)}>
              {material.materialType === 'file' ? (
                <>
                  <Download className="h-3.5 w-3.5 mr-1" />
                  Download
                </>
              ) : (
                <>
                  <ExternalLink className="h-3.5 w-3.5 mr-1" />
                  Open Link
                </>
              )}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <BookmarkButton materialId={material._id} isBookmarked={Boolean(material.isBookmarked)} />
          {offlineActionSlot || <OfflineSaveButton material={material} />}
        </div>
      </div>
    </Card>
  );
};

export default LearningMaterialCard;
