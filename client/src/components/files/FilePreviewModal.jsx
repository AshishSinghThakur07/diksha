// client/src/components/files/FilePreviewModal.jsx
// Inline PDF/image preview supporting both signed Cloudinary URLs and private MongoDB binary streams.

import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, Loader2, X } from 'lucide-react';
import { downloadFile, fetchFilePreviewSource } from '../../services/fileService';
import { formatFileSize, isPreviewable } from '../../utils/filePresentation';

export const FilePreviewModal = ({ file, onClose }) => {
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isExternalUrl, setIsExternalUrl] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      setIsExternalUrl(false);
      setError(null);
      return undefined;
    }

    let cancelled = false;
    let revokeFn = null;

    const loadPreview = async () => {
      if (!isPreviewable(file.mimeType)) {
        setPreviewUrl(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const result = await fetchFilePreviewSource(file._id);
        if (cancelled) {
          result.revoke?.();
          return;
        }
        revokeFn = result.revoke || null;
        setPreviewUrl(result.url);
        setIsExternalUrl(!result.revoke);
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Failed to load preview.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadPreview();

    return () => {
      cancelled = true;
      revokeFn?.();
    };
  }, [file]);

  if (!file) return null;

  const handleDownload = () => {
    downloadFile(file._id, file.originalName).catch(() => {});
  };

  const previewable = isPreviewable(file.mimeType);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview: ${file.originalName}`}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="relative flex flex-col w-full max-w-4xl max-h-[90vh] rounded-2xl bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-3 shrink-0">
          <div className="flex-1 min-w-0">
            <p className="truncate text-sm font-semibold text-slate-800">{file.originalName}</p>
            <p className="text-xs text-slate-400">{formatFileSize(file.sizeBytes)}</p>
          </div>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
          {previewUrl && isExternalUrl && (
            <a
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Close preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto bg-slate-100 flex items-center justify-center min-h-[300px]">
          {loading && (
            <div className="flex flex-col items-center gap-3 text-slate-500">
              <Loader2 className="h-8 w-8 animate-spin" />
              <p className="text-sm">Loading preview…</p>
            </div>
          )}

          {error && !loading && (
            <div className="text-center p-8">
              <p className="text-sm text-red-600 mb-3">{error}</p>
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center gap-2 mx-auto rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 transition-colors"
              >
                <Download className="h-4 w-4" />
                Download Instead
              </button>
            </div>
          )}

          {!loading && !error && !previewable && (
            <div className="text-center p-8">
              <p className="text-sm text-slate-500 mb-3">This file type cannot be previewed inline.</p>
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center gap-2 mx-auto rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 transition-colors"
              >
                <Download className="h-4 w-4" />
                Download File
              </button>
            </div>
          )}

          {!loading && !error && previewUrl && previewable && (
            <>
              {file.mimeType?.startsWith('image/') && (
                <img
                  src={previewUrl}
                  alt={file.originalName}
                  className="max-h-[75vh] max-w-full object-contain rounded"
                />
              )}
              {file.mimeType === 'application/pdf' && (
                <iframe
                  src={previewUrl}
                  title={file.originalName}
                  className="w-full h-[75vh]"
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default FilePreviewModal;
