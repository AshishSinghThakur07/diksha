// Module 19 / Unit Tests — Sprint 03 strict Zod validation, mass-assignment rejection, attachment signature guards, and error classifiers.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { src } = require('../helpers/server');

const {
  parse,
  createAnnouncementSchema,
  updateAnnouncementSchema,
  listAnnouncementsQuerySchema,
} = src('validators/announcement.validator');
const {
  MAX_ATTACHMENT_BYTES,
  sanitizeFileName,
  hasValidMagicBytes,
  validateAttachmentFile,
} = src('services/announcementAttachments.service');
const { errorHandler } = src('middleware/error.middleware');

describe('Module 19 Sprint 03 — Validators, Attachments & Error Handling', () => {
  test('rejects mass-assignment keys, missing audience refs, and invalid schedule/expiry dates', () => {
    assert.throws(() =>
      parse(createAnnouncementSchema, {
        title: 'Test Notice',
        content: 'Body text here',
        instituteId: '64b64b64b64b64b64b64b601',
      })
    );

    assert.throws(() =>
      parse(createAnnouncementSchema, {
        title: 'Scheduled Missing Date',
        content: 'Body text here',
        action: 'schedule',
      })
    );

    assert.throws(() =>
      parse(createAnnouncementSchema, {
        title: 'Expiry Before Schedule',
        content: 'Body text here',
        action: 'schedule',
        scheduledAt: '2026-12-10T10:00:00.000Z',
        expiresAt: '2026-12-09T10:00:00.000Z',
      })
    );

    assert.throws(() =>
      parse(createAnnouncementSchema, {
        title: 'Batches Without IDs',
        content: 'Body text here',
        audienceType: 'batches',
        targetBatchIds: [],
      })
    );

    assert.throws(() => parse(updateAnnouncementSchema, {}));

    const query = parse(listAnnouncementsQuerySchema, { search: '  exam ', page: '2', limit: '15' });
    assert.equal(query.search, 'exam');
    assert.equal(query.page, 2);
    assert.equal(query.limit, 15);
  });

  test('validates file MIME, magic bytes, filename sanitization, and size limits', () => {
    assert.equal(sanitizeFileName('../../../etc/passwd'), 'passwd');
    assert.equal(hasValidMagicBytes(Buffer.from('%PDF-1.4\n...'), 'application/pdf'), true);
    assert.equal(hasValidMagicBytes(Buffer.from('MZ\x90\x00evil'), 'application/pdf'), false);
    assert.equal(hasValidMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d]), 'image/png'), true);

    assert.throws(
      () =>
        validateAttachmentFile({
          originalname: 'malware.exe',
          mimetype: 'application/x-msdownload',
          size: 500,
          buffer: Buffer.from('MZ'),
        }),
      (err) => err.errorCode === 'UNSUPPORTED_FILE_TYPE'
    );

    assert.throws(
      () =>
        validateAttachmentFile({
          originalname: 'spoof.pdf',
          mimetype: 'application/pdf',
          size: 256,
          buffer: Buffer.from('<html>script</html>'),
        }),
      (err) => err.errorCode === 'INVALID_FILE_SIGNATURE'
    );

    assert.throws(
      () =>
        validateAttachmentFile({
          originalname: 'huge.pdf',
          mimetype: 'application/pdf',
          size: MAX_ATTACHMENT_BYTES + 1,
          buffer: Buffer.from('%PDF-1.4'),
        }),
      (err) => err.statusCode === 413 && err.errorCode === 'FILE_TOO_LARGE'
    );
  });

  test('global errorHandler maps MulterError LIMIT_FILE_SIZE -> 413 and describeError classifies 413/503', async () => {
    let status = null;
    let body = null;
    const mockRes = {
      status(s) {
        status = s;
        return this;
      },
      json(b) {
        body = b;
      },
    };
    errorHandler({ name: 'MulterError', code: 'LIMIT_FILE_SIZE', message: 'File too large' }, {}, mockRes, () => {});
    assert.equal(status, 413);
    assert.equal(body.code, 'FILE_TOO_LARGE');

    const descUrl = pathToFileURL(path.resolve(__dirname, '../../client/src/utils/describeError.js')).href;
    const { describeError } = await import(descUrl);
    assert.equal(describeError({ response: { status: 413, data: { message: 'Too big', code: 'FILE_TOO_LARGE' } } }).kind, 'fileTooLarge');
    assert.equal(describeError({ response: { status: 503, data: { message: 'DB down' } } }).kind, 'unavailable');
  });
});
