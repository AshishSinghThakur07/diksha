// Module 19 / Unit Tests (Sprint 06) — client announcement presentation & upload validation helpers.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

describe('Module 19 Sprint 06 — Client announcement presentation helpers', () => {
  test('priority/status metadata, audience description, file size & client file checks behave accurately', async () => {
    const fileUrl = pathToFileURL(path.resolve(__dirname, '../../client/src/utils/announcementPresentation.js')).href;
    const mod = await import(fileUrl);

    assert.equal(mod.priorityMeta('urgent').label, 'Urgent');
    assert.equal(mod.priorityMeta('invalid').label, 'Normal');
    assert.equal(mod.statusMeta('scheduled').label, 'Scheduled');
    assert.equal(mod.statusMeta('unknown').label, 'Unknown');

    assert.equal(mod.formatFileSize(1536), '1.5 KB');
    assert.equal(mod.formatDateTimeShort('bad'), '—');

    assert.equal(
      mod.describeAudience({ audienceType: 'batches', targetBatches: [{ name: 'JEE Alpha' }] }),
      'Batches: JEE Alpha'
    );
    assert.equal(
      mod.validateClientAttachment({ name: 'hack.exe', size: 100 }).includes('unsupported file type'),
      true
    );
    assert.equal(
      mod.validateClientAttachment({ name: 'huge.pdf', size: 6 * 1024 * 1024 }).includes('5 MB'),
      true
    );
    assert.equal(mod.validateClientAttachment({ name: 'notice.pdf', size: 2048 }), null);
  });
});
