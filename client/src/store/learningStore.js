// client/src/store/learningStore.js
// Zustand client store for offline index snapshot, active downloads, network sync state, and PWA update status (Module 23).
// Server material data lives in TanStack Query; this store holds client-only device/PWA/offline state.

import { create } from 'zustand';

export const useLearningStore = create((set) => ({
  accountKey: null,
  offlineItems: [],
  offlineLoading: false,
  storageEstimate: { usage: null, quota: null, supported: false },
  downloads: {}, // { [materialId]: { progress: 0-100, status: 'downloading'|'failed'|'saved', error?: string } }
  lastSyncedAt: null,
  syncStatus: 'idle', // 'idle' | 'syncing' | 'synced' | 'error'
  swUpdateReady: false,
  applySwUpdate: null,

  setAccountKey: (accountKey) => set({ accountKey }),
  setOfflineItems: (offlineItems) => set({ offlineItems }),
  setOfflineLoading: (offlineLoading) => set({ offlineLoading }),
  setStorageEstimate: (storageEstimate) => set({ storageEstimate }),

  setDownloadState: (materialId, patch) =>
    set((state) => ({
      downloads: {
        ...state.downloads,
        [materialId]: { ...(state.downloads[materialId] || {}), ...patch },
      },
    })),

  clearDownloadState: (materialId) =>
    set((state) => {
      const next = { ...state.downloads };
      delete next[materialId];
      return { downloads: next };
    }),

  setSyncState: (syncStatus, lastSyncedAt = undefined) =>
    set((state) => ({
      syncStatus,
      lastSyncedAt: lastSyncedAt !== undefined ? lastSyncedAt : state.lastSyncedAt,
    })),

  setSwUpdate: (swUpdateReady, applySwUpdate = null) => set({ swUpdateReady, applySwUpdate }),

  resetDeviceSessionState: () =>
    set({
      accountKey: null,
      offlineItems: [],
      downloads: {},
      lastSyncedAt: null,
      syncStatus: 'idle',
    }),
}));

export default useLearningStore;
