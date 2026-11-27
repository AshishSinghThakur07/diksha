// client/src/hooks/useOfflineMaterials.js
// Manages account-scoped offline material downloads (progress, cancel, retry, removal),
// IndexedDB/Cache Storage sync, and server reconnection revalidation (Module 23).

import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLearningStore } from '../store/learningStore';
import { useToast } from '../components/feedback/Toast';
import api from '../services/api';
import {
  describeError,
  getStudyMaterialResourceAccess,
  revalidateOfflineMaterials,
} from '../services/studyMaterialService';
import {
  clearAccountOfflineMaterials,
  getStorageQuotaEstimate,
  listOfflineMaterialsForAccount,
  makeAccountKey,
  normalizeStorageQuotaError,
  putOfflineMaterialRecord,
  readOfflineBlobUrl,
  removeOfflineMaterial,
  saveOfflineBlob,
} from '../utils/offlineStorage';

const activeAbortControllers = new Map();

export const useOfflineMaterials = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const accountKey = makeAccountKey(user);
  const syncingRef = useRef(false);

  const offlineItems = useLearningStore((s) => s.offlineItems);
  const offlineLoading = useLearningStore((s) => s.offlineLoading);
  const storageEstimate = useLearningStore((s) => s.storageEstimate);
  const downloads = useLearningStore((s) => s.downloads);
  const syncStatus = useLearningStore((s) => s.syncStatus);
  const lastSyncedAt = useLearningStore((s) => s.lastSyncedAt);

  const setAccountKey = useLearningStore((s) => s.setAccountKey);
  const setOfflineItems = useLearningStore((s) => s.setOfflineItems);
  const setOfflineLoading = useLearningStore((s) => s.setOfflineLoading);
  const setStorageEstimate = useLearningStore((s) => s.setStorageEstimate);
  const setDownloadState = useLearningStore((s) => s.setDownloadState);
  const clearDownloadState = useLearningStore((s) => s.clearDownloadState);
  const setSyncState = useLearningStore((s) => s.setSyncState);

  const refreshOfflineList = useCallback(async () => {
    if (!accountKey) {
      setAccountKey(null);
      setOfflineItems([]);
      return;
    }
    setAccountKey(accountKey);
    setOfflineLoading(true);
    try {
      const [items, est] = await Promise.all([
        listOfflineMaterialsForAccount(accountKey),
        getStorageQuotaEstimate(),
      ]);
      setOfflineItems(items);
      setStorageEstimate(est);
    } catch {
      // Keep UI functional even if IndexedDB is blocked in private mode
    } finally {
      setOfflineLoading(false);
    }
  }, [accountKey, setAccountKey, setOfflineItems, setOfflineLoading, setStorageEstimate]);

  useEffect(() => {
    refreshOfflineList();
  }, [refreshOfflineList]);

  const saveMaterialOffline = useCallback(
    async (material) => {
      if (!accountKey || !material?._id) return null;
      if (material.materialType !== 'file' || !material.file?.id) {
        addToast('Only file-backed materials can be downloaded for offline access.', 'warning');
        return null;
      }

      const materialId = String(material._id);
      const existingCtrl = activeAbortControllers.get(materialId);
      if (existingCtrl) existingCtrl.abort();

      const controller = new AbortController();
      activeAbortControllers.set(materialId, controller);
      setDownloadState(materialId, { status: 'downloading', progress: 0, error: null });

      try {
        // 1. Verify live authorization through Module 22 /access endpoint
        const access = await getStudyMaterialResourceAccess(materialId);

        let blob;
        if (access.fileAccess?.provider === 'cloudinary' && access.fileAccess?.url) {
          const resp = await fetch(access.fileAccess.url, { signal: controller.signal });
          if (!resp.ok) throw new Error('Failed to fetch signed file asset.');
          blob = await resp.blob();
          setDownloadState(materialId, { status: 'downloading', progress: 90, error: null });
        } else {
          const resp = await api.get(`/files/${encodeURIComponent(material.file.id)}/download`, {
            responseType: 'blob',
            timeout: 120_000,
            signal: controller.signal,
            onDownloadProgress: (evt) => {
              if (evt.total) {
                setDownloadState(materialId, {
                  status: 'downloading',
                  progress: Math.min(95, Math.round((evt.loaded * 100) / evt.total)),
                  error: null,
                });
              }
            },
          });
          blob = resp.data;
        }

        const record = await saveOfflineBlob({ accountKey, material, blob });
        setDownloadState(materialId, { status: 'saved', progress: 100, error: null });
        await refreshOfflineList();
        addToast(`"${material.title}" saved for offline learning.`, 'success');
        return record;
      } catch (err) {
        if (controller.signal.aborted || err?.name === 'CanceledError' || err?.name === 'AbortError') {
          clearDownloadState(materialId);
          addToast('Offline download cancelled.', 'info');
          return null;
        }
        const normalized = normalizeStorageQuotaError(err);
        const msg = err?.response ? describeError(err).message : normalized.message;
        setDownloadState(materialId, { status: 'failed', progress: 0, error: msg });
        await putOfflineMaterialRecord({
          accountKey,
          materialId,
          title: material.title,
          subjectName: material.subject?.name || '',
          category: material.category || 'Class Notes',
          materialType: material.materialType,
          mimeType: material.file?.mimeType || 'application/octet-stream',
          originalName: material.file?.originalName || material.title,
          sizeBytes: material.file?.sizeBytes || 0,
          savedAt: Date.now(),
          status: 'failed',
          errorMessage: msg,
        }).catch(() => {});
        await refreshOfflineList();
        addToast(msg, 'error');
        return null;
      } finally {
        activeAbortControllers.delete(materialId);
      }
    },
    [accountKey, addToast, clearDownloadState, refreshOfflineList, setDownloadState]
  );

  const cancelOfflineDownload = useCallback((materialId) => {
    const ctrl = activeAbortControllers.get(String(materialId));
    if (ctrl) ctrl.abort();
  }, []);

  const removeSavedMaterial = useCallback(
    async (materialId) => {
      if (!accountKey) return;
      await removeOfflineMaterial(accountKey, materialId);
      clearDownloadState(String(materialId));
      await refreshOfflineList();
      addToast('Removed from offline storage.', 'info');
    },
    [accountKey, addToast, clearDownloadState, refreshOfflineList]
  );

  const clearAllSaved = useCallback(async () => {
    if (!accountKey) return;
    await clearAccountOfflineMaterials(accountKey);
    await refreshOfflineList();
    addToast('Cleared all offline materials for this account.', 'info');
  }, [accountKey, addToast, refreshOfflineList]);

  const openOfflinePreview = useCallback(
    async (materialId) => {
      if (!accountKey) return null;
      return readOfflineBlobUrl(accountKey, materialId);
    },
    [accountKey]
  );

  const revalidateWithServer = useCallback(async () => {
    if (!accountKey || syncingRef.current) return null;
    const saved = offlineItems.filter((item) => item.status === 'saved');
    if (saved.length === 0) {
      setSyncState('synced', Date.now());
      return { removed: 0, updated: 0 };
    }
    syncingRef.current = true;
    setSyncState('syncing');
    try {
      const results = await revalidateOfflineMaterials(
        saved.map((item) => ({
          materialId: item.materialId,
          savedUpdatedAt: item.materialUpdatedAt || undefined,
        }))
      );
      let removed = 0;
      let updated = 0;
      for (const r of results) {
        if (r.status === 'revoked_or_deleted') {
          await removeOfflineMaterial(accountKey, r.materialId);
          removed += 1;
        } else if (r.status === 'updated' && r.material) {
          const existing = saved.find((s) => s.materialId === r.materialId);
          if (existing) {
            await putOfflineMaterialRecord({
              ...existing,
              title: r.material.title,
              materialUpdatedAt: r.material.updatedAt,
              needsRefresh: true,
            });
            updated += 1;
          }
        }
      }
      await refreshOfflineList();
      setSyncState('synced', Date.now());
      if (removed > 0) {
        addToast(`${removed} offline material(s) were removed because access expired or the item was archived.`, 'warning');
      }
      return { removed, updated };
    } catch {
      setSyncState('error');
      return null;
    } finally {
      syncingRef.current = false;
    }
  }, [accountKey, addToast, offlineItems, refreshOfflineList, setSyncState]);

  return {
    accountKey,
    offlineItems,
    offlineLoading,
    storageEstimate,
    downloads,
    syncStatus,
    lastSyncedAt,
    refreshOfflineList,
    saveMaterialOffline,
    cancelOfflineDownload,
    removeSavedMaterial,
    clearAllSaved,
    openOfflinePreview,
    revalidateWithServer,
  };
};

export default useOfflineMaterials;
