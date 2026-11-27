// tests/unit/studyMaterial.client-presentation.test.js
// Sprint 08 — Client Study Material Presentation, URL Safety & Form Validation Tests (Module 22).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let pres;

describe('Module 22 Sprint 08 — Client Study Material Helpers', () => {
  before(async () => {
    pres = await import(pathToFileURL(path.resolve(__dirname, '../../client/src/utils/studyMaterialPresentation.js')).href);
  });

  it('accepts safe http/https URLs and rejects javascript:, data:, file:, and credentialed URLs', () => {
    assert.equal(pres.isSafeHttpUrl('https://diksha.edu/notes/ch1.pdf'), true);
    assert.equal(pres.isSafeHttpUrl('http://localhost:5000/sample'), true);
    for (const bad of ['', null, undefined, 'javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd', 'https://user:pass@evil.test/x']) {
      assert.equal(pres.isSafeHttpUrl(bad), false, String(bad));
    }
  });

  it('formats chapter labels, audiences, status/type badges, and validates client forms cleanly', () => {
    assert.equal(pres.formatChapterLabel({ chapterNumber: 3, chapterTitle: 'Optics' }), 'Ch. 3: Optics');
    assert.equal(pres.formatChapterLabel({ chapterNumber: 2 }), 'Chapter 2');
    assert.equal(pres.formatChapterLabel({ chapterTitle: 'Algebra' }), 'Algebra');
    assert.equal(pres.materialStatusMeta('published').label, 'Published');
    assert.equal(pres.materialTypeLabel('video_link'), 'Video Resource');

    const invalid = pres.validateMaterialClientForm({
      title: 'Hi',
      materialType: 'file',
      fileId: '',
      audienceType: 'batches',
      batchIds: [],
      status: 'scheduled',
      scheduledAt: '',
    });
    assert.ok(invalid.title);
    assert.ok(invalid.fileId);
    assert.ok(invalid.batchIds);
    assert.ok(invalid.scheduledAt);

    const valid = pres.validateMaterialClientForm({
      title: 'Electrostatics Notes',
      materialType: 'external_link',
      externalUrl: 'https://example.com/electrostatics',
      audienceType: 'institute',
      status: 'published',
    });
    assert.deepEqual(valid, {});
  });
});
