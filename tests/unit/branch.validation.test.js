// Module 06 / Sprint 04 — branch profile validation.
//  1. server validator: normalization + every rule
//  2. client ⇄ server parity: the browser-side rules must agree with the authoritative server rules

const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { src } = require('../helpers/server');

const server = src('validators/branch.validator');

let client;
before(async () => {
  const file = path.resolve(__dirname, '../../client/src/utils/branchValidation.js');
  client = await import(pathToFileURL(file).href);
});

const ok = (schema, data) => {
  const r = schema.safeParse(data);
  assert.ok(r.success, `expected valid: ${JSON.stringify(data)} → ${r.error && JSON.stringify(r.error.issues)}`);
  return r.data;
};
const bad = (schema, data) => {
  const r = schema.safeParse(data);
  assert.equal(r.success, false, `expected invalid: ${JSON.stringify(data)}`);
  return r.error.issues;
};

describe('server normalization', () => {
  test('phone: +91 / 91 / leading 0 / separators are normalized', () => {
    for (const [input, expected] of [
      ['9876543210', '9876543210'],
      ['+91 98765 43210', '9876543210'],
      ['+91-98765-43210', '9876543210'],
      ['919876543210', '9876543210'],
      ['09876543210', '9876543210'],
      ['(98765) 43210', '9876543210'],
      ['', ''],
      ['   ', ''],
    ]) {
      assert.equal(server.normalizePhone(input.trim()), expected, input);
    }
  });

  test('slugify handles accents, symbols, runs of separators and length', () => {
    assert.equal(server.slugify('Lucknow — Main Branch!'), 'lucknow-main-branch');
    assert.equal(server.slugify('  Café   Délhi  '), 'cafe-delhi');
    assert.equal(server.slugify('---'), '');
    assert.equal(server.slugify('लखनऊ'), '');
    assert.equal(server.slugify('A'.repeat(200)).length, 80);
    assert.ok(!server.slugify(`${'a'.repeat(79)} b`).endsWith('-'));
  });

  test('create schema trims, upper-cases code, lower-cases email/slug, normalizes phones', () => {
    const data = ok(server.createBranchSchema, {
      name: '  Main  ',
      code: ' lko-01 ',
      slug: ' Main-Branch ',
      email: ' A@B.COM ',
      phone: '+91 98765 43210',
      contactPerson: { phone: '09123456780' },
    });
    assert.equal(data.name, 'Main');
    assert.equal(data.code, 'LKO-01');
    assert.equal(data.slug, 'main-branch');
    assert.equal(data.email, 'a@b.com');
    assert.equal(data.phone, '9876543210');
    assert.equal(data.contactPerson.phone, '9123456780');
  });
});

describe('server rules', () => {
  const base = { name: 'Main Branch', code: 'MAIN' };

  test('required fields', () => {
    bad(server.createBranchSchema, {});
    bad(server.createBranchSchema, { name: 'Main Branch' });
    bad(server.createBranchSchema, { code: 'MAIN' });
    bad(server.createBranchSchema, { name: null, code: null });
    ok(server.createBranchSchema, base);
  });

  test('boundaries', () => {
    ok(server.createBranchSchema, { ...base, name: 'ab' });
    bad(server.createBranchSchema, { ...base, name: 'a' });
    ok(server.createBranchSchema, { ...base, name: 'x'.repeat(200) });
    bad(server.createBranchSchema, { ...base, name: 'x'.repeat(201) });
    ok(server.createBranchSchema, { ...base, code: 'A' });
    ok(server.createBranchSchema, { ...base, code: 'ABCDEFGHIJ' });
    bad(server.createBranchSchema, { ...base, code: 'ABCDEFGHIJK' });
    ok(server.createBranchSchema, { ...base, description: 'x'.repeat(1000) });
    bad(server.createBranchSchema, { ...base, description: 'x'.repeat(1001) });
    ok(server.createBranchSchema, { ...base, address: { pincode: '110001' } });
    bad(server.createBranchSchema, { ...base, address: { pincode: '1100011' } });
    ok(server.createBranchSchema, { ...base, address: { pincode: '' } });
  });

  test('wrong types are rejected, not coerced', () => {
    for (const bad_ of [{ name: 123 }, { name: ['Main'] }, { name: { $ne: 1 } }, { code: 42 }, { phone: 9876543210 }, { email: {} }]) {
      bad(server.createBranchSchema, { ...base, ...bad_ });
    }
  });

  test('unknown keys are reported by name without echoing their values', () => {
    let issues = bad(server.createBranchSchema, { ...base, instituteId: 'SECRET-VALUE' });
    assert.ok(issues.some((i) => i.code === 'unrecognized_keys'));
    try {
      server.parse(server.createBranchSchema, { ...base, instituteId: 'SECRET-VALUE' });
      assert.fail('should throw');
    } catch (err) {
      assert.equal(err.statusCode, 400);
      assert.equal(err.fieldErrors.instituteId, 'This field is not allowed.');
      assert.ok(!JSON.stringify(err.fieldErrors).includes('SECRET-VALUE'));
    }
    issues = bad(server.createBranchSchema, { ...base, address: { country: 'India', evil: 1 } });
    assert.ok(issues.length > 0);
  });

  test('update schema: partial but never empty', () => {
    ok(server.updateBranchSchema, { name: 'New name' });
    ok(server.updateBranchSchema, { address: { city: 'Lucknow' } });
    bad(server.updateBranchSchema, {});
    bad(server.updateBranchSchema, { status: 'archived' });
    bad(server.updateBranchSchema, { instituteId: '64b64b64b64b64b64b64b64b' });
  });

  test('list query: defaults, coercion, bounds, unknown keys stripped', () => {
    const d = ok(server.listQuerySchema, {});
    assert.deepEqual(d, { sort: 'name', page: 1, limit: 20 });
    const q = ok(server.listQuerySchema, { page: '2', limit: '50', status: 'active', instituteId: 'ignored', search: ' x ' });
    assert.deepEqual(q, { sort: 'name', page: 2, limit: 50, status: 'active', search: 'x' });
    bad(server.listQuerySchema, { limit: '101' });
    bad(server.listQuerySchema, { page: '0' });
    bad(server.listQuerySchema, { sort: 'passwordHash' });
    bad(server.listQuerySchema, { status: { $ne: 'x' } });
  });

  test('settings schema: nullable overrides, strict keys', () => {
    ok(server.updateSettingsSchema, { timezone: 'Asia/Kolkata', currency: 'inr', language: 'hi', dateFormat: 'YYYY-MM-DD', timeFormat: '24h' });
    assert.equal(ok(server.updateSettingsSchema, { currency: 'usd' }).currency, 'USD');
    ok(server.updateSettingsSchema, { timezone: null, language: null });
    for (const invalid of [{}, { language: 'fr' }, { timezone: 'Mars/Phobos' }, { timezone: '+05:30' }, { currency: 'XXXX' },
      { currency: 'ZZZ' }, { dateFormat: 'D/M/Y' }, { timeFormat: '25h' }, { instituteId: 'x' }, { language: undefined }]) {
      bad(server.updateSettingsSchema, invalid);
    }
  });
});

describe('client ⇄ server parity', () => {
  const baseline = {
    name: 'Lucknow Main Branch', code: 'LKO01', slug: 'lucknow-main', description: 'Flagship',
    phone: '9876543210', email: 'lko@example.com', contactName: 'A. Verma', contactPhone: '9123456780',
    line1: '12 Hazratganj', line2: '', city: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001', country: 'India',
  };

  const variants = {
    name: ['', ' ', 'a', 'ab', '  ab  ', 'x'.repeat(200), 'x'.repeat(201), 'लखनऊ शाखा', 'A\tB'],
    code: ['', ' ', 'A', 'lko01', ' LKO01 ', 'AB-CD', '-AB', 'AB-', 'A B', 'ABCDEFGHIJ', 'ABCDEFGHIJK', 'a_b', 'ÀB', 'A--B', '12345'],
    slug: ['', '  ', 'ok-slug', 'Ok-Slug', 'bad slug', 'double--dash', '-lead', 'trail-', 'x'.repeat(80), 'x'.repeat(81), 'under_score'],
    description: ['', 'x'.repeat(1000), 'x'.repeat(1001)],
    phone: ['', '9876543210', '+91 98765 43210', '919876543210', '09876543210', '5876543210', '12345', '98765432101', 'abcdefghij', '+1 555 123 4567'],
    email: ['', 'a@b.co', ' A@B.CO ', 'nope', 'a@b', 'a b@c.com', `${'x'.repeat(250)}@b.co`, '@b.co'],
    contactName: ['', 'x'.repeat(100), 'x'.repeat(101)],
    contactPhone: ['', '9123456780', '1', '+91 91234 56780'],
    line1: ['', 'x'.repeat(200), 'x'.repeat(201)],
    line2: ['', 'x'.repeat(200), 'x'.repeat(201)],
    city: ['', 'x'.repeat(100), 'x'.repeat(101)],
    state: ['', 'x'.repeat(100), 'x'.repeat(101)],
    pincode: ['', '226001', '22600', '2260011', 'abcdef', ' 226001 ', '22 6001'],
    country: ['', 'x'.repeat(100), 'x'.repeat(101)],
  };

  const serverResult = (clientValues) => server.createBranchSchema.safeParse(client.toCreatePayload(clientValues));

  test('the baseline is valid on both sides', () => {
    const c = client.validateBranchValues(baseline);
    assert.equal(c.isValid, true, JSON.stringify(c.errors));
    assert.equal(serverResult(c.values).success, true);
  });

  for (const [field, values] of Object.entries(variants)) {
    test(`field "${field}": client and server agree on validity and on the normalized value`, () => {
      for (const value of values) {
        const raw = { ...baseline, [field]: value };
        const c = client.validateBranchValues(raw);
        const s = serverResult(c.values);
        assert.equal(
          s.success,
          c.isValid,
          `${field}=${JSON.stringify(value)}: client ${c.isValid ? 'accepts' : 'rejects'}, server ${s.success ? 'accepts' : 'rejects'} ` +
            `${s.success ? '' : JSON.stringify(s.error.issues.map((i) => i.path.join('.') + ': ' + i.message))}`
        );
        if (s.success) {
          assert.equal(s.data.name, c.values.name);
          assert.equal(s.data.code, c.values.code);
          assert.equal(s.data.phone, c.values.phone);
          assert.equal(s.data.email, c.values.email);
          assert.equal(s.data.contactPerson.phone, c.values.contactPhone);
          assert.equal(s.data.address.pincode, c.values.pincode);
          if (c.values.slug) assert.equal(s.data.slug, c.values.slug);
        }
      }
    });
  }

  test('slugify is identical on both sides', () => {
    for (const input of ['Lucknow — Main Branch!', '  Café   Délhi  ', '---', 'लखनऊ', 'A'.repeat(200), `${'a'.repeat(79)} b`, 'Ünï-çødé', '']) {
      assert.equal(client.slugify(input), server.slugify(input), JSON.stringify(input));
    }
  });

  test('normalizePhone is identical on both sides', () => {
    for (const input of ['9876543210', '+91 98765 43210', '919876543210', '09876543210', '(98765) 43210', '  98765-43210  ']) {
      assert.equal(client.normalizePhone(input), server.normalizePhone(input.trim()), input);
    }
  });

  test('regexes are identical', () => {
    assert.equal(client.BRANCH_CODE_REGEX.source, src('models/Branch').BRANCH_CODE_REGEX.source);
  });
});

describe('client payload builders', () => {
  const branch = {
    id: '1', name: 'Main', code: 'MAIN', slug: 'main', description: '', phone: '9876543210', email: '',
    contactPerson: { name: 'A', phone: '' },
    address: { line1: 'x', line2: '', city: 'Lucknow', state: 'UP', pincode: '226001', country: 'India' },
  };

  test('toUpdatePayload sends only what changed, nested', () => {
    const initial = client.branchToFormValues(branch);
    assert.equal(client.toUpdatePayload(initial, initial), null);
    assert.equal(client.isDirty(initial, initial), false);

    const changed = { ...initial, name: '  Main 2  ', city: 'Kanpur', contactPhone: '+91 91234 56780' };
    assert.deepEqual(client.toUpdatePayload(initial, changed), {
      name: 'Main 2',
      contactPerson: { phone: '9123456780' },
      address: { city: 'Kanpur' },
    });
    assert.equal(client.isDirty(initial, changed), true);
  });

  test('whitespace-only edits are not "dirty"; an emptied slug is never sent', () => {
    const initial = client.branchToFormValues(branch);
    assert.equal(client.isDirty(initial, { ...initial, name: ' Main ' }), false);
    assert.equal(client.toUpdatePayload(initial, { ...initial, slug: '' }), null);
  });

  test('toCreatePayload omits an empty slug', () => {
    const v = client.validateBranchValues({ ...client.EMPTY_BRANCH_FORM, name: 'Main', code: 'main' }).values;
    const payload = client.toCreatePayload(v);
    assert.ok(!('slug' in payload));
    assert.equal(payload.code, 'MAIN');
  });

  test('server errors map back to form fields', () => {
    assert.deepEqual(
      client.mapServerErrors({ 'address.pincode': 'bad', 'contactPerson.phone': 'bad2', code: 'dup' }),
      { pincode: 'bad', contactPhone: 'bad2', code: 'dup' }
    );
  });
});
