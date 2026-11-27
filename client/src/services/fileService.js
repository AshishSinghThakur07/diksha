// client/src/services/fileService.js
// Axios-based API client for all /api/files/* endpoints (Module 21).

import api from './api';

/** Remove falsy / empty params before sending to the server. */
const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );

// ─── Metadata ────────────────────────────────────────────────────────────────

export const getFileMeta = async () => {
  const res = await api.get('/files/meta');
  return res.data.data;
};

// ─── Listing ─────────────────────────────────────────────────────────────────

/**
 * GET /api/files
 * @param {object} params - { category, status, search, page, limit, sortBy, sortOrder, branchId }
 */
export const listFiles = async (params = {}) => {
  const res = await api.get('/files', { params: cleanParams(params) });
  return res.data.data;
};

// ─── Single file ─────────────────────────────────────────────────────────────

export const getFileById = async (id) => {
  const res = await api.get(`/files/${encodeURIComponent(id)}`);
  return res.data.data.file;
};

// ─── Access, Preview & Download ──────────────────────────────────────────────

export const getFileAccessUrl = async (id, params = {}) => {
  const res = await api.get(`/files/${encodeURIComponent(id)}/access`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

/**
 * Resolve a previewable URL (signed Cloudinary URL or ephemeral Blob object URL for DB fallback).
 * Caller MUST invoke `revoke()` when unmounting or changing file if present.
 */
export const fetchFilePreviewSource = async (id) => {
  const access = await getFileAccessUrl(id);
  if (access.provider === 'cloudinary' && access.url) {
    return { url: access.url, access, revoke: null };
  }

  const res = await api.get(`/files/${encodeURIComponent(id)}/preview`, {
    responseType: 'blob',
    timeout: 30_000,
  });
  const blobUrl = URL.createObjectURL(res.data);
  return {
    url: blobUrl,
    access,
    revoke: () => URL.revokeObjectURL(blobUrl),
  };
};

/**
 * Download a file transparently for both Cloudinary (signed URL) and MongoDB fallback (Blob stream).
 */
export const downloadFile = async (id, fallbackFilename = 'download') => {
  const access = await getFileAccessUrl(id);

  if (access.provider === 'cloudinary') {
    const dlRes = await api.get(`/files/${encodeURIComponent(id)}/download`);
    const signedUrl = dlRes.data?.data?.url || access.url;
    if (signedUrl) {
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
      return;
    }
  }

  const res = await api.get(`/files/${encodeURIComponent(id)}/download`, {
    responseType: 'blob',
    timeout: 60_000,
  });
  const blobUrl = URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = access.originalName || fallbackFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(blobUrl);
};

// ─── Upload ───────────────────────────────────────────────────────────────────

/**
 * POST /api/files/upload
 * Direct multipart upload (server proxies to Cloudinary or stores in MongoDB).
 * Returns the created File document.
 */
export const uploadFile = async (file, meta = {}, onProgress = null) => {
  const formData = new FormData();
  formData.append('file', file);
  Object.entries(meta).forEach(([k, v]) => {
    if (v !== null && v !== undefined && v !== '') {
      formData.append(k, String(v));
    }
  });

  const res = await api.post('/files/upload', formData, {
    headers: { 'Content-Type': undefined },
    timeout: 120_000,
    onUploadProgress: onProgress
      ? (evt) => {
          if (evt.total) {
            onProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        }
      : undefined,
  });
  return res.data.data.file;
};

export const getUploadSignature = async (params = {}) => {
  const res = await api.post('/files/upload-signature', cleanParams(params));
  return res.data.data;
};

export const completeDirectUpload = async (payload) => {
  const res = await api.post('/files/complete-upload', payload);
  return res.data.data.file;
};

// ─── Lifecycle ────────────────────────────────────────────────────────────────

export const softDeleteFile = async (id) => {
  const res = await api.delete(`/files/${encodeURIComponent(id)}`);
  return res.data.data.file;
};

export const restoreFile = async (id) => {
  const res = await api.post(`/files/${encodeURIComponent(id)}/restore`, {});
  return res.data.data.file;
};

export const permanentDeleteFile = async (id) => {
  const res = await api.delete(`/files/${encodeURIComponent(id)}/permanent`);
  return res.data.data;
};

export const replaceFile = async (id, newFile, meta = {}, onProgress = null) => {
  const formData = new FormData();
  formData.append('file', newFile);
  Object.entries(meta).forEach(([k, v]) => {
    if (v !== null && v !== undefined && v !== '') {
      formData.append(k, String(v));
    }
  });

  const res = await api.post(`/files/${encodeURIComponent(id)}/replace`, formData, {
    headers: { 'Content-Type': undefined },
    timeout: 120_000,
    onUploadProgress: onProgress
      ? (evt) => {
          if (evt.total) onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      : undefined,
  });
  return res.data.data.file;
};

// ─── Orphans ──────────────────────────────────────────────────────────────────

export const listOrphanFiles = async () => {
  const res = await api.get('/files/orphans');
  return res.data.data;
};

export const cleanupOrphanFiles = async (options = { dryRun: false }) => {
  const res = await api.post('/files/orphans/cleanup', options);
  return res.data.data;
};

// ─── Storage Usage ────────────────────────────────────────────────────────────

export const getStorageUsage = async () => {
  const res = await api.get('/files/usage');
  return res.data.data.usage;
};

export const reconcileStorageUsage = async () => {
  const res = await api.post('/files/usage/reconcile', {});
  return res.data.data.usage;
};
