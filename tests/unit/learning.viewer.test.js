// tests/unit/learning.viewer.test.js
// Module 23 Sprint 04 — MaterialViewer Resolution & Safe Media Embed Tests.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let viewer;

describe('Module 23 Sprint 04 — MaterialViewer Safe Helpers', () => {
  before(async () => {
    viewer = await import(pathToFileURL(path.resolve(__dirname, '../../client/src/utils/materialViewerHelpers.js')).href);
  });

  it('extracts safe YouTube/Vimeo embed URLs and rejects unsafe schemes or non-allowlisted hosts', () => {
    assert.equal(viewer.resolveSafeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    assert.equal(viewer.resolveSafeEmbedUrl('https://youtu.be/dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    assert.equal(viewer.resolveSafeEmbedUrl('https://vimeo.com/12345678'), 'https://player.vimeo.com/video/12345678');
    assert.equal(viewer.resolveSafeEmbedUrl('javascript:alert(1)'), null);
    assert.equal(viewer.resolveSafeEmbedUrl('https://evil.example/watch?v=123'), null);
  });

  it('resolves viewer modes cleanly across PDF, images, video links, external links, and unsupported docs', () => {
    assert.equal(viewer.resolveViewerKind({ materialType: 'file', file: { mimeType: 'application/pdf' } }), 'pdf');
    assert.equal(viewer.resolveViewerKind({ materialType: 'file', file: { mimeType: 'image/png' } }), 'image');
    assert.equal(viewer.resolveViewerKind({ materialType: 'file', file: { mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } }), 'download_only');
    assert.equal(viewer.resolveViewerKind({ materialType: 'video_link', externalUrl: 'https://youtu.be/dQw4w9WgXcQ' }), 'video_embed');
    assert.equal(viewer.resolveViewerKind({ materialType: 'external_link', externalUrl: 'https://ncert.nic.in' }), 'external_link');
  });
});
