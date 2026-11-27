// client/src/components/studyMaterials/StudyMaterialDetailModal.jsx
import React, { useState } from 'react';
import { Download, ExternalLink, Eye } from 'lucide-react';
import { Button } from '../ui';
import { Modal } from '../feedback';
import { FilePreviewModal } from '../files';
import { formatFileSize, isPreviewable } from '../../utils/filePresentation';
import {
  describeMaterialAudience,
  difficultyLabel,
  formatChapterLabel,
  languageLabel,
  materialStatusMeta,
  materialTypeLabel,
} from '../../utils/studyMaterialPresentation';

export const StudyMaterialDetailModal = ({ material, isOpen, onClose, onDownload }) => {
  const [previewFile, setPreviewFile] = useState(null);

  if (!material) return null;

  const statusInfo = materialStatusMeta(material.status);
  const chapter = formatChapterLabel(material);
  const canPreviewFile =
    material.materialType === 'file' &&
    material.file?.id &&
    isPreviewable(material.file?.mimeType);

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title={material.title} size="lg">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary-50 border border-primary-100 px-2.5 py-0.5 text-xs font-semibold text-primary-700">
              {material.category}
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusInfo.tone}`}>
              {statusInfo.label}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
              {materialTypeLabel(material.materialType)}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
              {difficultyLabel(material.difficultyLevel)}
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
              {languageLabel(material.language)}
            </span>
          </div>

          {material.description && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-sm text-slate-700 whitespace-pre-line">
              {material.description}
            </div>
          )}

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
            {material.subject?.name && (
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Subject</dt>
                <dd className="text-slate-900">{material.subject.name}</dd>
              </div>
            )}
            {material.course?.name && (
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Course</dt>
                <dd className="text-slate-900">{material.course.name}</dd>
              </div>
            )}
            {chapter && (
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Chapter</dt>
                <dd className="text-slate-900">{chapter}</dd>
              </div>
            )}
            {material.topic && (
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Topic</dt>
                <dd className="text-slate-900">{material.topic}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Audience Scope</dt>
              <dd className="text-slate-900">{describeMaterialAudience(material)}</dd>
            </div>
            {material.creator?.fullName && (
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Published By</dt>
                <dd className="text-slate-900">{material.creator.fullName}</dd>
              </div>
            )}
            {material.file && (
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Attached File</dt>
                <dd className="text-slate-900">
                  {material.file.originalName} ({formatFileSize(material.file.sizeBytes)})
                </dd>
              </div>
            )}
          </dl>

          {material.tags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {material.tags.map((tag) => (
                <span key={tag} className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                  #{tag}
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
            {canPreviewFile && (
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setPreviewFile({
                    _id: material.file.id,
                    originalName: material.file.originalName,
                    mimeType: material.file.mimeType,
                    sizeBytes: material.file.sizeBytes,
                  })
                }
              >
                <Eye className="h-4 w-4 mr-1.5" />
                Preview Resource
              </Button>
            )}
            <Button type="button" variant="primary" onClick={() => onDownload?.(material)}>
              {material.materialType === 'file' ? (
                <>
                  <Download className="h-4 w-4 mr-1.5" />
                  Download File
                </>
              ) : (
                <>
                  <ExternalLink className="h-4 w-4 mr-1.5" />
                  Open External Resource
                </>
              )}
            </Button>
          </div>
        </div>
      </Modal>

      {previewFile && <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />}
    </>
  );
};

export default StudyMaterialDetailModal;
