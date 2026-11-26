// Module 09 / Sprint 05 — the student list's client-side logic:
//   • the status labels / variants, names, initials, UTC day formatting and the "Showing x–y of z" text
//   • the list filters travel through the URL as UNTRUSTED input (sanitized), and the search text never does
//   • the sort / status / archived / page-size options equal what the server's validator accepts (no drift)

const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { src } = require('../helpers/server');

const { SORTS, ARCHIVED_MODES, listQuerySchema, parse } = src('validators/student.validator');
const { STUDENT_STATUS } = src('models/Student');

let p;

before(async () => {
  p = await import(pathToFileURL(path.resolve(__dirname, '../../client/src/utils/studentPresentation.js')).href);
});

const params = (query) => new URLSearchParams(query);

describe('status presentation', () => {
  test('every server status has a label, a variant and a description — and nothing else does', () => {
    assert.deepEqual([...p.STATUSES].sort(), Object.values(STUDENT_STATUS).sort());
    for (const status of p.STATUSES) {
      const meta = p.statusMeta(status);
      assert.ok(meta.label && meta.label !== 'Unknown', status);
      assert.ok(meta.variant, status);
      assert.ok(meta.description.length > 10, `${status}: the meaning is written out, not only coloured`);
    }
  });

  test('labels are distinct (meaning never rests on colour alone)', () => {
    const labels = p.STATUSES.map((s) => p.statusMeta(s).label);
    assert.equal(new Set(labels).size, labels.length);
  });

  test('unknown, missing or inherited keys are "Unknown", never an exception or a prototype member', () => {
    for (const bad of [undefined, null, '', 'ACTIVE', 'deleted', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 5, {}, []]) {
      assert.equal(p.statusMeta(bad).label, 'Unknown', String(bad));
    }
  });
});

describe('names, initials, days and ranges', () => {
  test('fullName joins the parts that exist', () => {
    assert.equal(p.fullName({ firstName: 'Ravi', middleName: 'Kumar', lastName: 'Sharma' }), 'Ravi Kumar Sharma');
    assert.equal(p.fullName({ firstName: 'Ravi', lastName: 'Sharma' }), 'Ravi Sharma');
    assert.equal(p.fullName({ firstName: 'Ravi', middleName: '  ', lastName: '' }), 'Ravi');
    assert.equal(p.fullName(null), '');
    assert.equal(p.fullName({}), '');
  });

  test('initials: first + last (or middle), letters only, at most two, safe on empty input', () => {
    assert.equal(p.initials({ firstName: 'Ravi', middleName: 'Kumar', lastName: 'Sharma' }), 'RS');
    assert.equal(p.initials({ firstName: 'Ravi', middleName: 'Kumar' }), 'RK');
    assert.equal(p.initials({ firstName: 'ravi' }), 'R');
    assert.equal(p.initials({ firstName: 'Ánanya', lastName: 'Iyer' }), 'ÁI');
    assert.equal(p.initials(null), '');
    assert.ok(p.initials({ firstName: 'Ravi', lastName: 'Sharma' }).length <= 2);
  });

  test('a stored day is shown as that calendar day in UTC — never the previous day west of Greenwich', () => {
    assert.equal(p.formatDay('2026-06-15'), '15 Jun 2026');
    assert.equal(p.formatDay('2026-06-15T00:00:00.000Z'), '15 Jun 2026');
    assert.equal(p.formatDay(new Date('2026-01-01T00:00:00.000Z')), '1 Jan 2026');
    assert.equal(p.formatDay('2026-12-31T00:00:00.000Z'), '31 Dec 2026');
  });

  test('a bad or missing day is empty text, not "Invalid Date"', () => {
    for (const bad of [undefined, null, '', 'tomorrow', '2026-13-45', {}]) assert.equal(p.formatDay(bad), '', String(bad));
  });

  test('rangeText: "Showing 21–40 of 87", empty when there is nothing to show', () => {
    assert.equal(p.rangeText({ page: 2, limit: 20, total: 87 }, 20), 'Showing 21–40 of 87');
    assert.equal(p.rangeText({ page: 1, limit: 20, total: 1 }, 1), 'Showing 1–1 of 1');
    assert.equal(p.rangeText({ page: 5, limit: 20, total: 87 }, 7), 'Showing 81–87 of 87');
    for (const [pagination, shown] of [[null, 5], [{ page: 1, limit: 20, total: 0 }, 0], [{ page: 1, limit: 20, total: 5 }, 0], [{ page: 1, limit: 20, total: 'x' }, 5], [{ page: 1, limit: 20, total: 5 }, NaN]]) {
      assert.equal(p.rangeText(pagination, shown), '', JSON.stringify([pagination, shown]));
    }
  });
});

describe('URL parameters are untrusted input', () => {
  test('defaults when the URL says nothing', () => {
    assert.deepEqual(p.readFilters(params('')), { ...p.DEFAULT_FILTERS });
    assert.deepEqual(p.readFilters(null), { ...p.DEFAULT_FILTERS });
    assert.deepEqual(p.readFilters(undefined), { ...p.DEFAULT_FILTERS });
  });

  test('valid values are kept', () => {
    const id = '0123456789abcdef01234567';
    const f = p.readFilters(params(`status=withdrawn&branch=${id}&from=2026-01-01&to=2026-06-30&archived=only&sort=name&page=3`));
    assert.deepEqual(f, { search: '', status: 'withdrawn', branch: id, from: '2026-01-01', to: '2026-06-30', archived: 'only', sort: 'name', page: 3 });
  });

  test('anything unexpected falls back to the default instead of being sent on', () => {
    const f = p.readFilters(params([
      'status=deleted', 'branch=not-an-id', 'from=2026-02-30', 'to=yesterday', 'archived=all', 'sort=-password', 'page=abc',
    ].join('&')));
    assert.deepEqual(f, { ...p.DEFAULT_FILTERS });
  });

  test('injection-shaped values are discarded', () => {
    for (const evil of ['{"$ne":null}', '$where', '../../etc/passwd', '<script>alert(1)</script>', "'; DROP TABLE students;--", '__proto__', 'constructor']) {
      const f = p.readFilters(params(new URLSearchParams({ status: evil, branch: evil, from: evil, to: evil, archived: evil, sort: evil, page: evil }).toString()));
      assert.deepEqual(f, { ...p.DEFAULT_FILTERS }, evil);
    }
  });

  test('the page number is bounded and a number', () => {
    assert.equal(p.readFilters(params('page=0')).page, 1);
    assert.equal(p.readFilters(params('page=-4')).page, 1);
    assert.equal(p.readFilters(params('page=2.9')).page, 2);
    assert.equal(p.readFilters(params('page=99999999999999999999')).page, 1);
    assert.equal(p.readFilters(params('page=500000')).page, 100000);
  });

  test('a branch id that is not exactly 24 hex characters is refused', () => {
    for (const bad of ['0123456789abcdef0123456', '0123456789abcdef012345678', '0123456789abcdef0123456g', ' 0123456789abcdef01234567', '']) {
      assert.equal(p.readFilters(params(new URLSearchParams({ branch: bad }).toString())).branch, '', JSON.stringify(bad));
    }
  });
});

describe('the search text never travels through the URL (it is usually a student\'s name)', () => {
  test('?search= in the address bar is ignored', () => {
    assert.equal(p.readFilters(params('search=Ravi%20Kumar')).search, '');
    assert.equal(p.readFilters(params('search=9876543210')).search, '');
  });

  test('toUrlParams does not write it', () => {
    const url = p.toUrlParams({ ...p.DEFAULT_FILTERS, search: 'Ravi Kumar', status: 'active' }).toString();
    assert.equal(url, 'status=active');
    assert.ok(!/search|Ravi|Kumar/i.test(url));
  });

  test('but it IS sent to the API (the request, over HTTPS, is how the server searches)', () => {
    assert.equal(p.toApiParams({ ...p.DEFAULT_FILTERS, search: '  Ravi Kumar  ' }).search, 'Ravi Kumar');
    assert.equal('search' in p.toApiParams({ ...p.DEFAULT_FILTERS, search: '   ' }), false);
  });
});

describe('filters → URL and API', () => {
  const FULL = {
    search: 'ravi', status: 'active', branch: '0123456789abcdef01234567', from: '2026-01-01', to: '2026-06-30', archived: 'include', sort: '-name', page: 4,
  };

  test('the URL carries only what differs from the defaults, and round-trips (without the search text)', () => {
    assert.equal(p.toUrlParams({ ...p.DEFAULT_FILTERS }).toString(), '');
    assert.deepEqual(p.readFilters(p.toUrlParams(FULL)), { ...FULL, search: '' });
    assert.deepEqual(p.readFilters(p.toUrlParams({ ...p.DEFAULT_FILTERS })), { ...p.DEFAULT_FILTERS });
  });

  test('the API request uses the server\'s parameter names and only the parameters that are set', () => {
    assert.deepEqual(p.toApiParams({ ...p.DEFAULT_FILTERS }), { limit: p.PAGE_SIZE, page: 1 });
    assert.deepEqual(p.toApiParams(FULL), {
      limit: p.PAGE_SIZE, page: 4, search: 'ravi', status: 'active', branch: FULL.branch, admittedFrom: '2026-01-01', admittedTo: '2026-06-30', archived: 'include', sort: '-name',
    });
  });

  test('every request the client builds is accepted by the server\'s validator', () => {
    const accepted = parse(listQuerySchema, Object.fromEntries(Object.entries(p.toApiParams(FULL)).map(([k, v]) => [k, String(v)])));
    assert.equal(accepted.status, 'active');
    assert.equal(accepted.page, 4);
    assert.equal(accepted.limit, p.PAGE_SIZE);
    assert.equal(accepted.search, 'ravi');
    parse(listQuerySchema, { limit: String(p.PAGE_SIZE) });
  });

  test('hasActiveFilters: filters narrow the list; the sort and the page do not', () => {
    assert.equal(p.hasActiveFilters({ ...p.DEFAULT_FILTERS }), false);
    assert.equal(p.hasActiveFilters({ ...p.DEFAULT_FILTERS, sort: 'name', page: 9 }), false);
    for (const change of [{ search: 'a' }, { status: 'active' }, { branch: FULL.branch }, { from: '2026-01-01' }, { to: '2026-01-01' }, { archived: 'only' }, { archived: 'include' }]) {
      assert.equal(p.hasActiveFilters({ ...p.DEFAULT_FILTERS, ...change }), true, JSON.stringify(change));
    }
    assert.equal(p.hasActiveFilters({ ...p.DEFAULT_FILTERS, search: '   ' }), false);
  });

  test('describeFilters says in words what is in effect', () => {
    assert.equal(p.describeFilters({ ...p.DEFAULT_FILTERS }), '');
    const text = p.describeFilters(FULL, { branchName: 'Main Branch' });
    for (const part of ['matching "ravi"', 'status active', 'in Main Branch', 'admitted 1 Jan 2026 to 30 Jun 2026', 'including archived']) assert.ok(text.includes(part), part);
    assert.ok(p.describeFilters({ ...p.DEFAULT_FILTERS, from: '2026-01-01' }).includes('admitted since 1 Jan 2026'));
    assert.ok(p.describeFilters({ ...p.DEFAULT_FILTERS, to: '2026-01-01' }).includes('admitted up to 1 Jan 2026'));
    assert.ok(p.describeFilters({ ...p.DEFAULT_FILTERS, archived: 'only' }).includes('archived only'));
    assert.ok(p.describeFilters({ ...p.DEFAULT_FILTERS, branch: FULL.branch }).includes('the chosen branch'));
  });
});

describe('the options equal what the server accepts', () => {
  test('sort options = the server\'s SORTS, in labels a person can read', () => {
    assert.deepEqual(p.SORT_OPTIONS.map((o) => o.value).sort(), [...SORTS].sort());
    for (const option of p.SORT_OPTIONS) assert.ok(option.label.length > 3, option.value);
    assert.ok(SORTS.includes(p.DEFAULT_FILTERS.sort));
  });

  test('archived options = the server\'s archived modes, and the default is "exclude" on both sides', () => {
    assert.deepEqual(p.ARCHIVED_OPTIONS.map((o) => o.value).sort(), [...ARCHIVED_MODES].sort());
    assert.equal(p.DEFAULT_FILTERS.archived, 'exclude');
    assert.equal(parse(listQuerySchema, {}).archived, 'exclude');
  });

  test('the defaults equal the server\'s defaults, and the page size is within the server\'s limit', () => {
    const server = parse(listQuerySchema, {});
    assert.equal(server.sort, p.DEFAULT_FILTERS.sort);
    assert.equal(server.page, p.DEFAULT_FILTERS.page);
    assert.ok(p.PAGE_SIZE >= 1 && p.PAGE_SIZE <= 50);
    assert.ok(p.STATUSES.every((s) => parse(listQuerySchema, { status: s }).status === s));
  });
});
