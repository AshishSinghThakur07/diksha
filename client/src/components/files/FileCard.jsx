// client/src/components/files/FileCard.jsx
// Displays a single File document with metadata, server-derived capabilities, and action buttons.

import React from 'react';
import {
  Archive,
  Check,
  Download,
  Eye,
  File,
  FileImage,
  FileText,
  FileVideo,
  Headphones,
  LayoutList,
  MoreVertical,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  formatFileSize,
  getCategoryColor,
  getCategoryLabel,
  getMimeIcon,
  getStatusColor,
  getStatusLabel,
  isPreviewable,
} from '../../utils/filePresentation';

const ICON_MAP = {
  image: FileImage,
  video: FileVideo,
  audio: Headphones,
  pdf: FileText,
  archive: Archive,
  spreadsheet: LayoutList,
  presentation: LayoutList,
  file: File,
};

const MimeIcon = ({ mimeType, className = 'h-6 w-6' }) => {
  const icon = getMimeIcon(mimeType);
  const Icon = ICON_MAP[icon] || File;
  return <Icon className={className} />;
};

export const FileCard = ({
  file,
  canDelete = false,
  canRestore = false,
  canPermanentDelete = false,
  canReplace = false,
  onPreview,
  onDownload,
  onDelete,
  onRestore,
  onPermanentDelete,
  onReplace,
  onSelect,
  compact = false,
}) => {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuRef = React.useRef(null);

  React.useEffect(() => {
    if (!menuOpen) return undefined;
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const caps = file.capabilities || {};
  const allowDelete = caps.canDelete !== undefined ? caps.canDelete : canDelete;
  const allowRestore = caps.canRestore !== undefined ? caps.canRestore : canRestore;
  const allowPermanentDelete =
    caps.canPermanentDelete !== undefined ? caps.canPermanentDelete : canPermanentDelete;
  const allowReplace = caps.canReplace !== undefined ? caps.canReplace : canReplace;
  const previewable = caps.canPreview !== undefined ? caps.canPreview : isPreviewable(file.mimeType);

  const isSoftDeleted = file.status === 'soft_deleted';
  const isDeleteFailed = file.status === 'delete_failed';
  const isActive = file.status === 'active';
  const uploaderName = file.uploader?.fullName || file.uploadedBy?.fullName || file.uploadedBy?.name;

  if (compact) {
    return (
      <div
        className={`flex items-center gap-3 rounded-lg border px-4 py-3 bg-white transition-colors ${
          isSoftDeleted || isDeleteFailed
            ? 'border-amber-200 bg-amber-50/50 opacity-85'
            : 'border-slate-200 hover:border-primary-200'
        }`}
      >
        <div className="shrink-0 text-slate-500">
          <MimeIcon mimeType={file.mimeType} className="h-5 w-5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="truncate text-sm font-medium text-slate-800">{file.originalName}</p>
          <p className="text-xs text-slate-500">
            {formatFileSize(file.sizeBytes)} · {getCategoryLabel(file.category)}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isActive && onSelect && (
            <button
              type="button"
              onClick={() => onSelect(file)}
              className="rounded px-2 py-1 text-xs font-medium text-primary-600 hover:bg-primary-50 transition-colors"
            >
              Select
            </button>
          )}
          {isActive && previewable && onPreview && (
            <button type="button" onClick={() => onPreview(file)} className="rounded p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 transition-colors" aria-label="Preview file">
              <Eye className="h-4 w-4" />
            </button>
          )}
          {isActive && onDownload && (
            <button type="button" onClick={() => onDownload(file)} className="rounded p-1.5 text-slate-400 hover:text-primary-600 hover:bg-primary-50 transition-colors" aria-label="Download file">
              <Download className="h-4 w-4" />
            </button>
          )}
          {allowDelete && isActive && onDelete && (
            <button type="button" onClick={() => onDelete(file)} className="rounded p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors" aria-label="Delete file">
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {allowRestore && isSoftDeleted && onRestore && (
            <button type="button" onClick={() => onRestore(file)} className="rounded p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 transition-colors" aria-label="Restore file">
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col rounded-xl border bg-white p-4 shadow-sm transition-colors ${
        isSoftDeleted || isDeleteFailed
          ? 'border-amber-200 bg-amber-50/40 opacity-85'
          : 'border-slate-200 hover:border-primary-200 hover:shadow'
      }`}
    >
      {/* Icon + status badge row */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
          <MimeIcon mimeType={file.mimeType} className="h-5 w-5" />
        </div>
        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getStatusColor(file.status)}`}>
          {getStatusLabel(file.status)}
        </span>
      </div>

      {/* File name */}
      <p className="mb-1 line-clamp-2 text-sm font-semibold text-slate-800 leading-tight" title={file.originalName}>
        {file.originalName}
      </p>
      {file.description && (
        <p className="mb-2 line-clamp-1 text-xs text-slate-500" title={file.description}>
          {file.description}
        </p>
      )}

      {/* Meta */}
      <div className="mt-auto space-y-1 pt-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getCategoryColor(file.category)}`}>
            {getCategoryLabel(file.category)}
          </span>
          <span className="text-xs text-slate-400">{formatFileSize(file.sizeBytes)}</span>
        </div>
        {uploaderName && (
          <p className="text-xs text-slate-400 truncate">by {uploaderName}</p>
        )}
        {file.createdAt && (
          <p className="text-xs text-slate-400">
            {new Date(file.createdAt).toLocaleDateString()}
          </p>
        )}
      </div>

      {/* Action row */}
      <div className="flex items-center gap-1 mt-3 pt-3 border-t border-slate-100">
        {isActive && onSelect && (
          <button
            type="button"
            onClick={() => onSelect(file)}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 transition-colors"
          >
            <Check className="h-3.5 w-3.5" />
            Select
          </button>
        )}
        {isActive && previewable && onPreview && (
          <button type="button" onClick={() => onPreview(file)} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium text-primary-600 hover:bg-primary-50 transition-colors">
            <Eye className="h-3.5 w-3.5" />
            Preview
          </button>
        )}
        {isActive && onDownload && (
          <button type="button" onClick={() => onDownload(file)} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors">
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
        )}

        {/* Overflow menu for lifecycle actions */}
        {(allowDelete || allowRestore || allowPermanentDelete || allowReplace) && (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label="More actions"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 bottom-full mb-1 z-20 min-w-[170px] rounded-xl border border-slate-200 bg-white shadow-lg py-1">
                {allowReplace && isActive && onReplace && (
                  <button type="button" onClick={() => { setMenuOpen(false); onReplace(file); }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                    <RefreshCw className="h-4 w-4" /> Replace
                  </button>
                )}
                {allowDelete && isActive && onDelete && (
                  <button type="button" onClick={() => { setMenuOpen(false); onDelete(file); }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50">
                    <Trash2 className="h-4 w-4" /> Move to Trash
                  </button>
                )}
                {allowRestore && isSoftDeleted && onRestore && (
                  <button type="button" onClick={() => { setMenuOpen(false); onRestore(file); }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-green-700 hover:bg-green-50">
                    <RotateCcw className="h-4 w-4" /> Restore
                  </button>
                )}
                {allowPermanentDelete && onPermanentDelete && (
                  <button type="button" onClick={() => { setMenuOpen(false); onPermanentDelete(file); }} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-700 hover:bg-red-50">
                    <Trash2 className="h-4 w-4" /> Delete Permanently
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default FileCard;
