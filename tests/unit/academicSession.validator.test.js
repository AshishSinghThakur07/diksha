// Module 14 / Sprint 3 — input validation for the Academic Session API. Strict bodies (unknown keys are
// refused BY NAME), real dates, end >= start, a closed set of statuses, and list queries that cannot widen
// anything.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const v = src('validators/academicSession.validator');

/** The field → message map of a 400, or null when the input is valid. */
const errorsOf = (schema, data) => {
  try {
    v.parse(schema, data);
    return null;
  } catch (err) {
    assert.equal(err.statusCode, 400);
    assert.equal(err.errorCode, 'VALIDATION_ERROR');
    return err.fieldErrors;
  }
};
const ok = (schema, data) => v.parse(schema, data);

const VALID = { name: '2025-26', sessionCode: '2025-26', startDate: '2025-06-01', endDate: '2026-04-30' };

describe('createSessionSchema', () => {
  const create = (data) => ok(v.createSessionSchema, { ...VALID, ...data });
  const bad = (data) => errorsOf(v.createSessionSchema, { ...VALID, ...data });

  test('accepts a well-formed session and transforms dates to UTC midnight', () => {
    const parsed = create({});
    assert.equal(parsed.startDate.toISOString(), '2025-06-01T00:00:00.000Z');
    assert.equal(parsed.endDate.toISOString(), '2026-04-30T00:00:00.000Z');
    assert.equal(parsed.sessionCode, '2025-26');
  });

  test('end date cannot be before the start date — equal dates ARE allowed (end >= start)', () => {
    assert.ok(bad({ startDate: '2025-06-10', endDate: '2025-06-01' }).endDate);
    assert.equal(create({ startDate: '2025-06-01', endDate: '2025-06-01' }).endDate.toISOString(), '2025-06-01T00:00:00.000Z');
  });

  test('rejects malformed or impossible dates', () => {
    for (const d of ['2026-02-30', '05/05/2026', '2025-6-1', '2025-06-01T10:00:00Z', '', 'tomorrow', 20250601]) {
      assert.ok(bad({ startDate: d }).startDate, String(d));
    }
  });

  test('session name is required, up to 100 characters', () => {
    assert.ok(bad({ name: '' }).name);
    assert.ok(bad({ name: 'x'.repeat(101) }).name);
    assert.equal(create({ name: 'x'.repeat(100) }).name.length, 100);
  });

  test('session code: letters, digits, spaces, hyphens, dots, slashes; 2-30 characters', () => {
    for (const c of ['2025-26', '2025/26', 'Session 1', 'A1']) assert.equal(create({ sessionCode: c }).sessionCode, c);
    for (const c of ['', 'a', '<script>', 'code;DROP', 'x'.repeat(31), '{"$ne":1}']) {
      assert.ok(bad({ sessionCode: c }).sessionCode, JSON.stringify(c));
    }
  });

  test('branchId is optional and nullable — omitted or null means institute-wide', () => {
    assert.equal(create({}).branchId, undefined);
    assert.equal(create({ branchId: null }).branchId, null);
    assert.equal(create({ branchId: '507f1f77bcf86cd799439011' }).branchId, '507f1f77bcf86cd799439011');
    assert.ok(bad({ branchId: 'nope' }).branchId);
  });

  test('strict body: status, isCurrent, archivedAt, instituteId, createdBy are refused by name — mass-assignment defence', () => {
    for (const key of ['status', 'isCurrent', 'archivedAt', 'instituteId', 'createdBy', 'updatedBy']) {
      const err = bad({ [key]: 'x' });
      assert.ok(err[key], key);
      assert.equal(err[key], 'This field is not allowed.');
    }
  });
});

describe('updateSessionSchema', () => {
  const update = (data) => ok(v.updateSessionSchema, data);
  const bad = (data) => errorsOf(v.updateSessionSchema, data);

  test('at least one field is required', () => {
    assert.ok(bad({})._);
  });

  test('status, sessionCode, branchId and isCurrent cannot be edited here', () => {
    for (const key of ['status', 'sessionCode', 'branchId', 'isCurrent']) {
      assert.ok(bad({ name: 'x', [key]: 'x' })[key], key);
    }
  });

  test('a partial edit is accepted', () => {
    assert.equal(update({ name: 'Renamed' }).name, 'Renamed');
    assert.equal(update({ description: 'note' }).description, 'note');
  });
});

describe('changeStatusSchema', () => {
  test('accepts the four statuses; refuses anything else', () => {
    for (const s of ['upcoming', 'active', 'completed', 'archived']) {
      assert.equal(ok(v.changeStatusSchema, { status: s }).status, s);
    }
    for (const s of ['ACTIVE', 'cancelled', '', 5, null]) {
      assert.ok(errorsOf(v.changeStatusSchema, { status: s }).status, String(s));
    }
  });

  test('reason is optional, capped at 200 characters', () => {
    assert.equal(ok(v.changeStatusSchema, { status: 'active', reason: 'moving on' }).reason, 'moving on');
    assert.ok(errorsOf(v.changeStatusSchema, { status: 'active', reason: 'x'.repeat(201) }).reason);
  });
});

describe('listQuerySchema', () => {
  test('defaults and coercion', () => {
    const q = ok(v.listQuerySchema, {});
    assert.deepEqual([q.sort, q.page, q.limit], ['-startDate', 1, 20]);
  });

  test('a stray / unsupported field is stripped, not an error (query schemas are lenient)', () => {
    const q = ok(v.listQuerySchema, { instituteId: 'anything', page: '2' });
    assert.equal(q.instituteId, undefined);
    assert.equal(q.page, 2);
  });

  test('unsupported sort and out-of-range page/limit are refused', () => {
    assert.ok(errorsOf(v.listQuerySchema, { sort: 'nope' }).sort);
    assert.ok(errorsOf(v.listQuerySchema, { limit: 0 }).limit);
    assert.ok(errorsOf(v.listQuerySchema, { limit: 51 }).limit);
  });

  test('current, when given, must be exactly "true" or "false"', () => {
    assert.equal(ok(v.listQuerySchema, { current: 'true' }).current, 'true');
    assert.ok(errorsOf(v.listQuerySchema, { current: 'yes' }).current);
  });
});
