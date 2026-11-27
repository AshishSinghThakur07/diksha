// Module 19 / Unit Tests — Comprehensive Error Handling across Validation, Attachments, Hooks, Services, Middleware & Client Helpers.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const multer = require(require.resolve('multer', { paths: [path.resolve(__dirname, '../../server/node_modules')] }));
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const { errorHandler } = src('middleware/error.middleware');
const Announcement = src('models/Announcement');
const announcementService = src('services/announcement.service');
const {
  MAX_ATTACHMENT_BYTES,
  validateAttachmentFile,
} = src('services/announcementAttachments.service');
const {
  registerAnnouncementHook,
  onAnnouncementPublished,
  onAnnouncementScheduled,
  onAnnouncementAcknowledged,
} = src('services/announcementHooks.service');
const { loadAccessContext } = src('authorization/accessContext');

let describeError;
let presentation;

before(async () => {
  await db.connect();
  await db.syncIndexes(Announcement);
  ({ describeError } = await import(
    pathToFileURL(path.resolve(__dirname, '../../client/src/utils/describeError.js')).href
  ));
  presentation = await import(
    pathToFileURL(path.resolve(__dirname, '../../client/src/utils/announcementPresentation.js')).href
  );
});

after(async () => {
  await db.disconnect();
});

const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.body = payload;
    return res;
  };
  return res;
};

describe('Module 19 Error Handling — Attachments, Hooks, Middleware, Services & Client Classification', () => {
  test('validateAttachmentFile rejects missing buffers, oversized files (>5 MB), disallowed MIME/ext, and spoofed magic bytes', () => {
    assert.throws(
      () => validateAttachmentFile(null),
      (err) => err.statusCode === 400 && err.errorCode === 'ATTACHMENT_MISSING'
    );
    assert.throws(
      () => validateAttachmentFile({ originalname: 'empty.pdf', mimetype: 'application/pdf', buffer: Buffer.alloc(0), size: 0 }),
      (err) => err.statusCode === 400 && err.errorCode === 'ATTACHMENT_MISSING'
    );
    assert.throws(
      () =>
        validateAttachmentFile({
          originalname: 'huge.pdf',
          mimetype: 'application/pdf',
          buffer: Buffer.from('%PDF-1.4\n'),
          size: MAX_ATTACHMENT_BYTES + 1,
        }),
      (err) => err.statusCode === 413 && err.errorCode === 'FILE_TOO_LARGE'
    );
    assert.throws(
      () =>
        validateAttachmentFile({
          originalname: 'script.js',
          mimetype: 'application/javascript',
          buffer: Buffer.from('alert(1)'),
          size: 8,
        }),
      (err) => err.statusCode === 400 && err.errorCode === 'UNSUPPORTED_FILE_TYPE'
    );
    // Extension mismatch even with PDF MIME
    assert.throws(
      () =>
        validateAttachmentFile({
          originalname: 'bad.png',
          mimetype: 'application/pdf',
          buffer: Buffer.from('%PDF-1.4\n'),
          size: 9,
        }),
      (err) => err.statusCode === 400 && err.errorCode === 'UNSUPPORTED_FILE_TYPE'
    );
    // Spoofed magic bytes (EXE disguised as PDF / PNG / NUL in TXT)
    assert.throws(
      () =>
        validateAttachmentFile({
          originalname: 'fake.pdf',
          mimetype: 'application/pdf',
          buffer: Buffer.from('MZ\x90\x00evil'),
          size: 8,
        }),
      (err) => err.statusCode === 400 && err.errorCode === 'INVALID_FILE_SIGNATURE'
    );
    assert.throws(
      () =>
        validateAttachmentFile({
          originalname: 'fake.png',
          mimetype: 'image/png',
          buffer: Buffer.from('NOTPNG1234'),
          size: 10,
        }),
      (err) => err.statusCode === 400 && err.errorCode === 'INVALID_FILE_SIGNATURE'
    );
    assert.throws(
      () =>
        validateAttachmentFile({
          originalname: 'binary.txt',
          mimetype: 'text/plain',
          buffer: Buffer.from('abc\x00def'),
          size: 7,
        }),
      (err) => err.statusCode === 400 && err.errorCode === 'INVALID_FILE_SIGNATURE'
    );
  });

  test('errorHandler maps MulterError & MongoServerSelectionError to safe structured responses', () => {
    const resTooBig = mockRes();
    errorHandler(new multer.MulterError('LIMIT_FILE_SIZE'), {}, resTooBig, () => {});
    assert.equal(resTooBig.statusCode, 413);
    assert.equal(resTooBig.body.code, 'FILE_TOO_LARGE');

    const resUnexpected = mockRes();
    errorHandler(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'avatar'), {}, resUnexpected, () => {});
    assert.equal(resUnexpected.statusCode, 400);
    assert.equal(resUnexpected.body.code, 'UPLOAD_VALIDATION_ERROR');

    const dbErr = new Error('Topology destroyed');
    dbErr.name = 'MongoServerSelectionError';
    const resDb = mockRes();
    errorHandler(dbErr, {}, resDb, () => {});
    assert.equal(resDb.statusCode, 503);
    assert.equal(resDb.body.code, 'DATABASE_UNAVAILABLE');
  });

  test('announcementHooks isolate handler exceptions so publish/schedule/acknowledge flows never abort', async () => {
    let secondHandlerCalled = false;
    const unsub1 = registerAnnouncementHook('published', async () => {
      throw new Error('Notification transport offline');
    });
    const unsub2 = registerAnnouncementHook('published', async () => {
      secondHandlerCalled = true;
    });

    try {
      await onAnnouncementPublished({
        _id: '64a100000000000000000001',
        instituteId: '64a100000000000000000002',
        audienceType: 'institute',
        priority: 'high',
        requiresAcknowledgement: true,
      });
      await onAnnouncementScheduled({
        _id: '64a100000000000000000001',
        instituteId: '64a100000000000000000002',
        scheduledAt: new Date(),
      });
      await onAnnouncementAcknowledged({
        instituteId: '64a100000000000000000002',
        announcementId: '64a100000000000000000001',
        userId: '64a100000000000000000003',
        acknowledgedAt: new Date(),
      });
      assert.equal(secondHandlerCalled, true);
    } finally {
      unsub1();
      unsub2();
    }
  });

  test('client describeError & announcementPresentation classify HTTP errors and guard invalid attachment/date inputs', () => {
    assert.equal(describeError({ response: { status: 413, data: { message: 'Too big' } } }).kind, 'fileTooLarge');
    assert.equal(describeError({ response: { status: 503, data: { message: 'DB down' } } }).kind, 'unavailable');
    assert.equal(describeError({ response: { status: 409, data: { message: 'Modified' } } }).kind, 'conflict');
    assert.equal(describeError({ response: { status: 403, data: { message: 'Denied' } } }).kind, 'forbidden');
    assert.equal(describeError({ response: { status: 404, data: { message: 'Missing' } } }).kind, 'notFound');
    assert.equal(describeError(new Error('Network Error')).kind, 'network');

    assert.equal(presentation.formatDateTimeShort(null), '—');
    assert.equal(presentation.formatDateTimeShort('invalid-date'), '—');
    assert.match(presentation.validateClientAttachment({ name: 'bad.exe', size: 100 }), /unsupported/i);
    assert.match(
      presentation.validateClientAttachment({ name: 'huge.pdf', size: presentation.MAX_CLIENT_ATTACHMENT_BYTES + 10 }),
      /5 MB/
    );
    assert.equal(presentation.validateClientAttachment({ name: 'ok.pdf', size: 1024 }), null);
  });

  describe('service-level lifecycle state error checks', () => {
    let w;
    let ownerAccess;

    beforeEach(async () => {
      await db.clear();
      w = await build({ subscriptions: true });
      ownerAccess = await loadAccessContext(w.ownerA, w.A._id);
    });

    test('acknowledging unpublished draft fails with ANNOUNCEMENT_NOT_PUBLISHED and archived rejects attachments', async () => {
      const draft = await announcementService.createAnnouncement(ownerAccess, {
        title: 'Draft Notice',
        content: 'Draft body.',
        audienceType: 'institute',
        requiresAcknowledgement: true,
        action: 'draft',
      });

      await assert.rejects(
        () => announcementService.acknowledgeAnnouncement(ownerAccess, draft.id),
        (err) => err.statusCode === 400 && err.errorCode === 'ANNOUNCEMENT_NOT_PUBLISHED'
      );

      await announcementService.publishAnnouncement(ownerAccess, draft.id, {});
      await announcementService.archiveAnnouncement(ownerAccess, draft.id, {});

      await assert.rejects(
        () => announcementService.acknowledgeAnnouncement(ownerAccess, draft.id),
        (err) => err.statusCode === 400 && err.errorCode === 'ANNOUNCEMENT_NOT_PUBLISHED'
      );

      await assert.rejects(
        () =>
          announcementService.addAttachment(ownerAccess, draft.id, {
            originalname: 'doc.pdf',
            mimetype: 'application/pdf',
            buffer: Buffer.from('%PDF-1.4\n'),
            size: 9,
          }),
        (err) => err.statusCode === 409 && err.errorCode === 'ANNOUNCEMENT_ARCHIVED'
      );
    });
  });
});
