// Module 20 / Unit Tests — Client Presentation & Validation Helpers for Batch Communities.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

describe('Module 20 Sprint 06 — Client community presentation helpers', () => {
  test('community statuses, post type tones, author role labels & post snippets render safely', async () => {
    const pres = await import(
      pathToFileURL(path.resolve(__dirname, '../../client/src/utils/communityPresentation.js')).href
    );

    assert.equal(pres.communityStatusMeta('active').label, 'Active');
    assert.equal(pres.communityStatusMeta('locked').label, 'Locked');
    assert.equal(pres.communityStatusMeta('unexpected').label, 'Unknown');

    assert.match(pres.postTypeTone('Study Resource'), /emerald/);
    assert.match(pres.postTypeTone('Unknown Type'), /slate/);

    assert.equal(pres.formatAuthorRoleLabel('TUTOR'), 'Teacher');
    assert.equal(pres.formatAuthorRoleLabel('STUDENT'), 'Student');
    assert.equal(pres.formatAuthorRoleLabel('unknown'), 'Member');

    assert.equal(pres.safePostSnippet('', 100), '');
    assert.equal(pres.safePostSnippet('Short text', 100), 'Short text');
    assert.equal(pres.safePostSnippet('A'.repeat(250), 20), `${'A'.repeat(20)}…`);
    assert.equal(pres.formatDateTimeShort(null), '—');
    assert.match(pres.validateClientAttachment({ name: 'bad.exe', size: 100 }), /unsupported/i);
  });
});
