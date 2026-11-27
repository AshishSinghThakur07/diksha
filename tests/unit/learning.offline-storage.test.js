// tests/unit/learning.offline-storage.test.js
// Module 23 Sprint 05 — Account-Isolated Offline Storage Keying, Quota Error Normalization & Cleanup Tests.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let offline;

describe('Module 23 Sprint 05 — Offline Storage Keys, Isolation & Quota Handling', () => {
  before(async () => {
    offline = await import(pathToFileURL(path.resolve(__dirname, '../../client/src/utils/offlineStorage.js')).href);
  });

  it('builds strictly isolated per-institute & per-user account keys and cache URLs', () => {
    const keyA1 = offline.makeAccountKey({ _id: 'u1', instituteId: 'instA' });
    const keyA2 = offline.makeAccountKey({ _id: 'u2', instituteId: 'instA' });
    const keyB1 = offline.makeAccountKey({ _id: 'u1', instituteId: 'instB' });

    assert.equal(keyA1, 'instA:u1');
    assert.notEqual(keyA1, keyA2);
    assert.notEqual(keyA1, keyB1);
    assert.equal(offline.makeAccountKey(null), null);

    const url = offline.buildOfflineCacheUrl(keyA1, 'mat123');
    assert.ok(url.startsWith('/__diksha_offline__/'));
    assert.ok(!url.includes('/api/'));
    assert.notEqual(url, offline.buildOfflineCacheUrl(keyB1, 'mat123'));
  });

  it('normalizes QuotaExceededError safely without leaking raw internals', () => {
    const quotaErr = new Error('Storage quota exceeded');
    quotaErr.name = 'QuotaExceededError';
    const normalized = offline.normalizeStorageQuotaError(quotaErr);
    assert.equal(normalized.code, 'STORAGE_QUOTA_EXCEEDED');
    assert.match(normalized.message, /quota exceeded/i);
  });
});
