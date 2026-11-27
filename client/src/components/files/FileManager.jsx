// client/src/components/files/FileManager.jsx
// Main file manager view: search, category tabs, sort, pagination, file grid/list, upload & replace.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Loader2,
  Plus,
  Search,
  SortAsc,
  SortDesc,
} from 'lucide-react';
import { FileCard } from './FileCard';
import { FileUploadZone } from './FileUploadZone';
import { FilePreviewModal } from './FilePreviewModal';
import {
  downloadFile,
  listFiles,
  permanentDeleteFile,
  replaceFile,
  restoreFile,
  softDeleteFile,
} from '../../services/fileService';
import { FILE_CATEGORY_OPTIONS } from '../../utils/filePresentation';
import { useToast } from '../feedback/Toast';
import { useAuth } from '../../context/AuthContext';

const CATEGORIES = [{ value: '', label: 'All' }, ...FILE_CATEGORY_OPTIONS];

const SORT_OPTIONS = [
  { value: 'createdAt', label: 'Upload date' },
  { value: 'originalName', label: 'Name' },
  { value: 'sizeBytes', label: 'Size' },
];

const PAGE_SIZE = 16;

const isAdmin = (role) => ['owner', 'admin', 'institute_admin', 'branch_admin'].includes(role);
const isTutor = (role) => role === 'teacher' || role === 'tutor';
const canRoleUpload = (role) => role && !['parent', 'super_admin'].includes(role);

export const FileManager = ({
  showDeleted = false,
  filterCategory = null,
  onFileSelect = null,
  onFilesChanged = null,
  compact = false,
}) => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const role = user?.role;
  const admin = isAdmin(role);
  const tutor = isTutor(role);
  const allowUpload = canRoleUpload(role);

  // Fallback capability flags (overridden by server `file.capabilities` per item)
  const canDelete = admin || tutor || role === 'student';
  const canRestore = admin;
  const canPermanentDelete = admin;
  const canReplace = admin || tutor || role === 'student';

  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState(filterCategory || '');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [statusFilter, setStatusFilter] = useState(showDeleted && admin ? 'soft_deleted' : 'active');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);
  const [replaceTarget, setReplaceTarget] = useState(null);
  const replaceInputRef = useRef(null);
  const searchTimer = useRef(null);

  useEffect(() => {
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebouncedSearch(search), 350);
    return () => clearTimeout(searchTimer.current);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, category, sortBy, sortOrder, statusFilter]);

  const fetchFiles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listFiles({
        search: debouncedSearch,
        category,
        status: statusFilter,
        sortBy,
        sortOrder,
        page,
        limit: PAGE_SIZE,
      });
      setFiles(data.files || []);
      setTotal(data.pagination?.total ?? 0);
      setTotalPages(data.pagination?.pages ?? 1);
    } catch (err) {
      setError(err?.message || 'Failed to load files.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, category, statusFilter, sortBy, sortOrder, page]);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  const notifyRefresh = () => {
    fetchFiles();
    onFilesChanged?.();
  };

  const handleUploaded = (fileDoc) => {
    setUploadOpen(false);
    addToast({ type: 'success', message: `"${fileDoc.originalName}" uploaded successfully.` });
    notifyRefresh();
  };

  const handleDownload = async (file) => {
    try {
      await downloadFile(file._id, file.originalName);
    } catch (err) {
      addToast({ type: 'error', message: err?.message || 'Download failed.' });
    }
  };

  const handleDelete = async (file) => {
    if (!window.confirm(`Move "${file.originalName}" to trash? Admins can restore it later.`)) return;
    try {
      await softDeleteFile(file._id);
      addToast({ type: 'success', message: `"${file.originalName}" moved to trash.` });
      notifyRefresh();
    } catch (err) {
      addToast({ type: 'error', message: err?.message || 'Delete failed.' });
    }
  };

  const handleRestore = async (file) => {
    try {
      await restoreFile(file._id);
      addToast({ type: 'success', message: `"${file.originalName}" restored.` });
      notifyRefresh();
    } catch (err) {
      addToast({ type: 'error', message: err?.message || 'Restore failed.' });
    }
  };

  const handlePermanentDelete = async (file) => {
    if (!window.confirm(`Permanently delete "${file.originalName}"? This cannot be undone.`)) return;
    try {
      await permanentDeleteFile(file._id);
      addToast({ type: 'success', message: `"${file.originalName}" permanently deleted.` });
      notifyRefresh();
    } catch (err) {
      addToast({ type: 'error', message: err?.message || 'Permanent delete failed.' });
    }
  };

  const triggerReplace = (file) => {
    setReplaceTarget(file);
    if (replaceInputRef.current) {
      replaceInputRef.current.value = '';
      replaceInputRef.current.click();
    }
  };

  const handleReplaceInputChange = async (e) => {
    const newFile = e.target.files?.[0];
    const target = replaceTarget;
    setReplaceTarget(null);
    if (!newFile || !target) return;
    try {
      const updated = await replaceFile(target._id, newFile);
      addToast({ type: 'success', message: `Replaced "${target.originalName}" with "${updated.originalName}".` });
      notifyRefresh();
    } catch (err) {
      addToast({ type: 'error', message: err?.message || 'Replace failed.' });
    }
  };

  const toggleOrder = () => setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));

  return (
    <div className="space-y-4">
      <input
        ref={replaceInputRef}
        type="file"
        className="sr-only"
        onChange={handleReplaceInputChange}
        aria-hidden="true"
      />

      {uploadOpen && allowUpload && (
        <FileUploadZone
          onUploaded={handleUploaded}
          defaultCategory={category || 'general_document'}
          onClose={() => setUploadOpen(false)}
        />
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files…"
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>

        <div className="flex items-center gap-1">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort files by"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={toggleOrder}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-500 hover:bg-slate-50 transition-colors"
            aria-label={`Sort ${sortOrder === 'asc' ? 'descending' : 'ascending'}`}
          >
            {sortOrder === 'asc' ? <SortAsc className="h-4 w-4" /> : <SortDesc className="h-4 w-4" />}
          </button>
        </div>

        {admin && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter file status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="active">Active</option>
            <option value="soft_deleted">Trash</option>
            <option value="delete_failed">Delete Failed</option>
          </select>
        )}

        {allowUpload && (
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Upload
          </button>
        )}
      </div>

      {/* Category tabs */}
      {!filterCategory && (
        <div className="flex gap-1 overflow-x-auto pb-1">
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setCategory(c.value)}
              className={[
                'shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                category === c.value
                  ? 'bg-primary-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
              ].join(' ')}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      {!loading && (
        <p className="text-xs text-slate-500">
          {total} file{total !== 1 ? 's' : ''}
          {debouncedSearch && ` matching "${debouncedSearch}"`}
        </p>
      )}

      {loading && (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-primary-400" />
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {!loading && !error && files.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 py-16">
          <FolderOpen className="h-10 w-10 text-slate-300" />
          <p className="text-sm font-medium text-slate-500">No files found</p>
          {allowUpload && statusFilter === 'active' && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="text-sm text-primary-600 hover:underline"
            >
              Upload the first file
            </button>
          )}
        </div>
      )}

      {!loading && !error && files.length > 0 && (
        <div className={compact ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'}>
          {files.map((file) => (
            <FileCard
              key={file._id}
              file={file}
              compact={compact}
              canDelete={canDelete}
              canRestore={canRestore}
              canPermanentDelete={canPermanentDelete}
              canReplace={canReplace}
              onPreview={setPreviewFile}
              onDownload={handleDownload}
              onDelete={handleDelete}
              onRestore={handleRestore}
              onPermanentDelete={handlePermanentDelete}
              onReplace={triggerReplace}
              onSelect={onFileSelect}
            />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="rounded-lg border border-slate-300 p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm text-slate-600">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="rounded-lg border border-slate-300 p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
};

export default FileManager;
