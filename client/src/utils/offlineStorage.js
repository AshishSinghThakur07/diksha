/* global indexedDB, caches */
// client/src/utils/offlineStorage.js
// Account-isolated IndexedDB metadata + versioned Cache Storage manager for offline study materials (Module 23).
// Never stores authentication tokens or raw /api/ responses; restricted blobs are stored strictly under
// explicit user-initiated "Save for Offline" actions and purged on logout or account switch.

export const OFFLINE_DB_NAME = 'diksha-learning-offline';
export const OFFLINE_DB_VERSION = 1;
export const OFFLINE_STORE_NAME = 'offlineMaterials';
export const OFFLINE_CACHE_PREFIX = 'diksha-offline-materials-';
export const OFFLINE_CACHE_NAME = `${OFFLINE_CACHE_PREFIX}v1`;

export const makeAccountKey = (user) => {
  const userId = user?._id || user?.id;
  const instituteId = user?.instituteId;
  if (!userId || !instituteId) return null;
  return `${String(instituteId)}:${String(userId)}`;
};

export const makeOfflineRecordKey = (accountKey, materialId) => `${accountKey}::${String(materialId)}`;

export const buildOfflineCacheUrl = (accountKey, materialId) =>
  `/__diksha_offline__/${encodeURIComponent(accountKey)}/${encodeURIComponent(String(materialId))}`;

export const isOfflineStorageSupported = () =>
  typeof window !== 'undefined' &&
  typeof window.indexedDB !== 'undefined' &&
  typeof window.caches !== 'undefined';

export const getStorageQuotaEstimate = async () => {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      return {
        usage: typeof est.usage === 'number' ? est.usage : null,
        quota: typeof est.quota === 'number' ? est.quota : null,
        supported: true,
      };
    }
  } catch {
    // Storage estimate unavailable
  }
  return { usage: null, quota: null, supported: false };
};

const openOfflineDb = () =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OFFLINE_STORE_NAME)) {
        const store = db.createObjectStore(OFFLINE_STORE_NAME, { keyPath: 'key' });
        store.createIndex('by_account', 'accountKey', { unique: false });
        store.createIndex('by_savedAt', 'savedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
  });

const withStore = async (mode, fn) => {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE_NAME, mode);
    const store = tx.objectStore(OFFLINE_STORE_NAME);
    let result;
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('IndexedDB transaction failed.'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('IndexedDB transaction aborted.'));
    };
    try {
      const req = fn(store);
      if (req && typeof req === 'object' && 'onsuccess' in req) {
        req.onsuccess = () => {
          result = req.result;
        };
      }
    } catch (err) {
      reject(err);
    }
  });
};

export const cleanupStaleOfflineCaches = async () => {
  if (typeof caches === 'undefined') return [];
  const names = await caches.keys();
  const stale = names.filter((n) => n.startsWith(OFFLINE_CACHE_PREFIX) && n !== OFFLINE_CACHE_NAME);
  await Promise.all(stale.map((n) => caches.delete(n)));
  return stale;
};

export const listOfflineMaterialsForAccount = async (accountKey) => {
  if (!accountKey || typeof indexedDB === 'undefined') return [];
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE_NAME, 'readonly');
    const store = tx.objectStore(OFFLINE_STORE_NAME);
    const idx = store.index('by_account');
    const req = idx.getAll(accountKey);
    req.onsuccess = () => {
      const items = (req.result || []).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
      db.close();
      resolve(items);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to list offline materials.'));
    };
  });
};

export const putOfflineMaterialRecord = async (record) => {
  if (!record?.accountKey || !record?.materialId) {
    throw new Error('accountKey and materialId are required.');
  }
  const normalized = {
    ...record,
    key: makeOfflineRecordKey(record.accountKey, record.materialId),
  };
  await withStore('readwrite', (store) => store.put(normalized));
  return normalized;
};

export const normalizeStorageQuotaError = (err) => {
  const msg = String(err?.message || '');
  if (err?.name === 'QuotaExceededError' || /quota/i.test(msg)) {
    const e = new Error('Browser offline storage quota exceeded. Please remove older saved materials and retry.');
    e.code = 'STORAGE_QUOTA_EXCEEDED';
    return e;
  }
  return err instanceof Error ? err : new Error(msg || 'Offline storage operation failed.');
};

export const saveOfflineBlob = async ({ accountKey, material, blob }) => {
  if (!accountKey || !material?._id || !blob) {
    throw new Error('Missing account, material, or file data for offline save.');
  }
  if (!isOfflineStorageSupported()) {
    throw new Error('Offline storage (Cache Storage & IndexedDB) is unsupported in this browser.');
  }

  await cleanupStaleOfflineCaches();
  const cacheUrl = buildOfflineCacheUrl(accountKey, material._id);
  const cache = await caches.open(OFFLINE_CACHE_NAME);

  const mimeType = blob.type || material.file?.mimeType || 'application/octet-stream';
  const safeResponse = new Response(blob, {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(blob.size || 0),
      'X-Diksha-Offline': '1',
    },
  });

  try {
    await cache.put(cacheUrl, safeResponse);
  } catch (err) {
    throw normalizeStorageQuotaError(err);
  }

  const record = {
    key: makeOfflineRecordKey(accountKey, material._id),
    accountKey,
    materialId: String(material._id),
    title: material.title,
    subjectName: material.subject?.name || '',
    category: material.category || 'Class Notes',
    chapterTitle: material.chapterTitle || '',
    chapterNumber: material.chapterNumber || null,
    materialType: material.materialType,
    mimeType,
    originalName: material.file?.originalName || material.title,
    sizeBytes: blob.size || material.file?.sizeBytes || 0,
    cacheUrl,
    savedAt: Date.now(),
    materialUpdatedAt: material.updatedAt || null,
    status: 'saved',
    errorMessage: null,
  };

  try {
    await putOfflineMaterialRecord(record);
    return record;
  } catch (err) {
    await cache.delete(cacheUrl).catch(() => {});
    throw normalizeStorageQuotaError(err);
  }
};

export const readOfflineBlobUrl = async (accountKey, materialId) => {
  if (!accountKey || !materialId || typeof caches === 'undefined') return null;
  const cacheUrl = buildOfflineCacheUrl(accountKey, materialId);
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  const match = await cache.match(cacheUrl);
  if (!match) return null;
  const blob = await match.blob();
  const url = URL.createObjectURL(blob);
  return {
    url,
    mimeType: blob.type || match.headers.get('Content-Type') || 'application/octet-stream',
    sizeBytes: blob.size,
    revoke: () => URL.revokeObjectURL(url),
  };
};

export const removeOfflineMaterial = async (accountKey, materialId) => {
  if (!accountKey || !materialId) return;
  const key = makeOfflineRecordKey(accountKey, materialId);
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    await cache.delete(buildOfflineCacheUrl(accountKey, materialId));
  }
  if (typeof indexedDB !== 'undefined') {
    await withStore('readwrite', (store) => store.delete(key));
  }
};

export const clearAccountOfflineMaterials = async (accountKey) => {
  if (!accountKey) return;
  const items = await listOfflineMaterialsForAccount(accountKey).catch(() => []);
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    await Promise.all(items.map((item) => cache.delete(item.cacheUrl || buildOfflineCacheUrl(accountKey, item.materialId))));
  }
  if (typeof indexedDB !== 'undefined') {
    await Promise.all(items.map((item) => withStore('readwrite', (store) => store.delete(item.key)).catch(() => {})));
  }
};

export const clearAllOfflineStorage = async () => {
  if (typeof caches !== 'undefined') {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(OFFLINE_CACHE_PREFIX)).map((n) => caches.delete(n)));
  }
  if (typeof indexedDB !== 'undefined') {
    await withStore('readwrite', (store) => store.clear()).catch(() => {});
  }
};
