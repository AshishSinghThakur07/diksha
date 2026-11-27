// client/src/components/files/FileUploadZone.jsx
// Drag-and-drop upload widget with category selector, description, progress, and validation feedback.

import React, { useRef, useState } from 'react';
import { CloudUpload, FileWarning, Loader2, X } from 'lucide-react';
import { useFileUpload } from '../../hooks/useFileUpload';
import { FILE_CATEGORY_OPTIONS, formatFileSize, getCategoryMaxBytes } from '../../utils/filePresentation';

/**
 * FileUploadZone
 * Props:
 *   onUploaded(fileDoc)  — called with the created File document on success
 *   defaultCategory      — pre-select a category (optional)
 *   allowedCategories    — subset of category values to show (optional)
 *   maxSizeBytes         — outer client-side cap override (optional, default 10 MB)
 *   onClose              — called when the user clicks close/cancel (optional)
 */
export const FileUploadZone = ({
  onUploaded,
  defaultCategory = 'general_document',
  allowedCategories = null,
  maxSizeBytes = 10 * 1024 * 1024,
  onClose,
}) => {
  const { upload, uploading, progress, error, reset } = useFileUpload();
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [category, setCategory] = useState(
    FILE_CATEGORY_OPTIONS.some((c) => c.value === defaultCategory) ? defaultCategory : 'general_document'
  );
  const [description, setDescription] = useState('');
  const [localError, setLocalError] = useState('');
  const fileInputRef = useRef(null);

  const visibleCategories = allowedCategories
    ? FILE_CATEGORY_OPTIONS.filter((c) => allowedCategories.includes(c.value))
    : FILE_CATEGORY_OPTIONS;

  const effectiveMaxBytes = Math.min(maxSizeBytes, getCategoryMaxBytes(category));

  const validateFile = (file, limitBytes = effectiveMaxBytes) => {
    if (!file) return 'No file selected.';
    if (file.size <= 0) return 'Selected file is empty.';
    if (file.size > limitBytes) {
      return `File exceeds the ${formatFileSize(limitBytes)} limit for this category (selected: ${formatFileSize(file.size)}).`;
    }
    return null;
  };

  const handleFiles = (files) => {
    const file = files?.[0];
    if (!file) return;
    const err = validateFile(file);
    if (err) {
      setLocalError(err);
      setSelectedFile(null);
      return;
    }
    setLocalError('');
    setSelectedFile(file);
  };

  const handleCategoryChange = (nextCat) => {
    setCategory(nextCat);
    if (selectedFile) {
      const nextLimit = Math.min(maxSizeBytes, getCategoryMaxBytes(nextCat));
      const err = validateFile(selectedFile, nextLimit);
      setLocalError(err || '');
    }
  };

  const onDragOver = (e) => {
    e.preventDefault();
    setDragging(true);
  };
  const onDragLeave = () => setDragging(false);
  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  };
  const onInputChange = (e) => handleFiles(e.target.files);

  const handleUpload = async () => {
    if (!selectedFile) return;
    const err = validateFile(selectedFile);
    if (err) {
      setLocalError(err);
      return;
    }
    try {
      const doc = await upload(selectedFile, {
        category,
        description: description.trim() || undefined,
      });
      onUploaded?.(doc);
      setSelectedFile(null);
      setDescription('');
      reset();
    } catch {
      // error is already in `error` from the hook
    }
  };

  const clearSelection = () => {
    setSelectedFile(null);
    setLocalError('');
    reset();
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const displayError = localError || error;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-slate-800">Upload File</h3>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Close upload panel"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Category selector */}
        <div>
          <label htmlFor="file-category" className="block text-sm font-medium text-slate-700 mb-1">
            Category
          </label>
          <select
            id="file-category"
            value={category}
            onChange={(e) => handleCategoryChange(e.target.value)}
            disabled={uploading}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
          >
            {visibleCategories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        {/* Optional description */}
        <div>
          <label htmlFor="file-description" className="block text-sm font-medium text-slate-700 mb-1">
            Description (optional)
          </label>
          <input
            id="file-description"
            type="text"
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={uploading}
            placeholder="Brief note about this file…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
          />
        </div>
      </div>

      {/* Drop zone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Drop file here or click to select"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={() => !uploading && fileInputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click(); }}
        className={[
          'flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 transition-colors cursor-pointer select-none',
          dragging ? 'border-primary-400 bg-primary-50' : 'border-slate-300 bg-slate-50 hover:border-primary-300 hover:bg-primary-50/50',
          uploading ? 'pointer-events-none opacity-60' : '',
        ].join(' ')}
      >
        <CloudUpload className="h-8 w-8 text-primary-400" />
        <div className="text-center">
          <p className="text-sm font-medium text-slate-700">
            {dragging ? 'Drop to upload' : 'Drag & drop a file here'}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            or <span className="text-primary-600 font-medium">click to browse</span> — max {formatFileSize(effectiveMaxBytes)}
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          className="sr-only"
          onChange={onInputChange}
          disabled={uploading}
          aria-hidden="true"
        />
      </div>

      {/* Selected file preview */}
      {selectedFile && (
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex-1 min-w-0">
            <p className="truncate text-sm font-medium text-slate-800">{selectedFile.name}</p>
            <p className="text-xs text-slate-500">{formatFileSize(selectedFile.size)}</p>
          </div>
          <button
            type="button"
            onClick={clearSelection}
            className="shrink-0 rounded p-1 text-slate-400 hover:text-slate-600"
            aria-label="Remove selected file"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Progress bar */}
      {uploading && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-slate-600">
            <span>Uploading…</span>
            <span>{progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-2 rounded-full bg-primary-500 transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Error */}
      {displayError && (
        <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 p-3">
          <FileWarning className="h-4 w-4 text-red-500 mt-0.5 shrink-0" />
          <p className="text-sm text-red-700">{displayError}</p>
        </div>
      )}

      {/* Upload button */}
      <div className="flex gap-3 justify-end">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={handleUpload}
          disabled={!selectedFile || Boolean(localError) || uploading}
          className="flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Uploading…
            </>
          ) : (
            <>
              <CloudUpload className="h-4 w-4" />
              Upload
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default FileUploadZone;
