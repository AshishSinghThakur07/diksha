// client/src/hooks/useFileUpload.js
// Hook managing multipart upload state, progress, and deduplication via clientRequestId.

import { useCallback, useRef, useState } from 'react';
import { uploadFile } from '../services/fileService';

/** Generate a simple UUID v4 without external dependencies. */
const uuidv4 = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/**
 * useFileUpload
 *
 * Returns:
 *   upload(file, meta)  — start an upload; returns the created File document
 *   uploading           — boolean
 *   progress            — 0–100
 *   error               — string | null
 *   reset               — clear state
 */
export const useFileUpload = () => {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const clientRequestIdRef = useRef(null);

  const reset = useCallback(() => {
    setUploading(false);
    setProgress(0);
    setError(null);
    clientRequestIdRef.current = null;
  }, []);

  /**
   * @param {File}   file
   * @param {object} meta   - { category, accessLevel?, resourceScope?, linkedEntityType?, linkedEntityId? }
   * @returns {Promise<object>}  the created File document
   */
  const upload = useCallback(
    async (file, meta = {}) => {
      setError(null);
      setUploading(true);
      setProgress(0);

      // Generate a fresh deduplication id for every upload attempt
      clientRequestIdRef.current = uuidv4();

      try {
        const result = await uploadFile(
          file,
          { ...meta, clientRequestId: clientRequestIdRef.current },
          (pct) => setProgress(pct)
        );
        setProgress(100);
        return result;
      } catch (err) {
        const msg = err?.response?.data?.message || err?.message || 'Upload failed.';
        setError(msg);
        throw err;
      } finally {
        setUploading(false);
      }
    },
    []
  );

  return { upload, uploading, progress, error, reset };
};
