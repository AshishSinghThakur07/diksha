// client/src/utils/sessionCleanup.js
// Account isolation and logout cleanup for TanStack Query, Zustand, IndexedDB, and Cache Storage (Module 23).

import { queryClient } from './queryClient';
import { useLearningStore } from '../store/learningStore';
import { clearAccountOfflineMaterials, clearAllOfflineStorage } from './offlineStorage';

export const clearClientSessionCaches = async ({ previousAccountKey = null, purgeAllOffline = true } = {}) => {
  try {
    queryClient.clear();
  } catch {
    // Ignore query cleanup failures
  }

  try {
    useLearningStore.getState().resetDeviceSessionState();
  } catch {
    // Ignore store cleanup failures
  }

  try {
    if (purgeAllOffline) {
      await clearAllOfflineStorage();
    } else if (previousAccountKey) {
      await clearAccountOfflineMaterials(previousAccountKey);
    }
  } catch {
    // Ignore browser storage cleanup errors in restricted contexts
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_USER_CACHES' });
    }
  } catch {
    // Ignore SW messaging failures
  }
};
