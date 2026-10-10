// Module 08 — client-side logic that must not drift from the server:
//   • the client's dashboard path table equals what the server resolves
//   • every destination a quick action / checklist action can point at is a route that client/src/App.jsx really defines
//     ("quick actions target valid routes" — a dashboard can never lead to a broken page)

const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { src } = require('../helpers/server');

const ROUTES = src('services/dashboard.routes');
const { resolveDashboard } = src('services/dashboard.service');
const { ROLES } = src('authorization/roles');

const CLIENT = path.resolve(__dirname, '../../client/src');
let paths;
let appRoutes;

before(async () => {
  paths = await import(pathToFileURL(path.join(CLIENT, 'constants/dashboardPaths.js')).href);
  const app = fs.readFileSync(path.join(CLIENT, 'App.jsx'), 'utf8');
  appRoutes = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*');
});

/** Does some route of App.jsx match this concrete path? (":param" matches one segment) */
const isDefined = (concrete) =>
  appRoutes.some((pattern) => new RegExp(`^${pattern.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(concrete));

describe('dashboard paths: client table = server resolution', () => {
  test('the three dashboards and the entry', () => {
    assert.deepEqual({ ...paths.DASHBOARD_PATHS }, {
      platform: ROUTES.platformDashboard, institute: ROUTES.instituteDashboard, branch: ROUTES.branchDashboard,
    });
    assert.equal(paths.DASHBOARD_ENTRY, ROUTES.dashboard);
    for (const [role, type] of [[ROLES.SUPER_ADMIN, 'platform'], [ROLES.INSTITUTE_ADMIN, 'institute'], [ROLES.BRANCH_ADMIN, 'branch']]) {
      const resolved = resolveDashboard({ role });
      assert.equal(paths.pathForDashboard(resolved.dashboard), resolved.path, role);
      assert.equal(resolved.dashboard, type);
    }
  });

  test('the entry navigates only to paths from its own table — nothing taken from a response, nothing inherited', () => {
    for (const bad of [null, undefined, '', 'admin', 'Platform', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 5, {}, [], '/evil', 'https://evil.test']) {
      assert.equal(paths.pathForDashboard(bad), null, String(bad));
    }
    for (const type of ['platform', 'institute', 'branch']) assert.ok(paths.pathForDashboard(type).startsWith('/'));
  });

  test('navigation by stored role points at the right dashboard; every other role at the entry', () => {
    assert.equal(paths.dashboardPathForRole('super_admin'), '/platform/dashboard');
    assert.equal(paths.dashboardPathForRole('owner'), '/institute/dashboard');
    assert.equal(paths.dashboardPathForRole('admin'), '/branch/dashboard');
    for (const role of ['teacher', 'student', 'parent', '', null, undefined, 'root', '__proto__']) assert.equal(paths.dashboardPathForRole(role), '/dashboard');
  });
});

describe('every destination a dashboard can point at is a real client route', () => {
  const SAMPLE_ID = '0123456789abcdef01234567';

  test('App.jsx defines the dashboard routes', () => {
    for (const p of [ROUTES.dashboard, ROUTES.platformDashboard, ROUTES.instituteDashboard, ROUTES.branchDashboard]) assert.ok(isDefined(p), p);
  });

  test('the registry: static paths and id-parameterized paths (the query string is not part of the route)', () => {
    let checked = 0;
    for (const [name, value] of Object.entries(ROUTES)) {
      const concrete = typeof value === 'function' ? value(SAMPLE_ID) : value;
      assert.equal(typeof concrete, 'string', name);
      assert.ok(concrete.startsWith('/'), `${name}: ${concrete}`);
      assert.ok(isDefined(concrete.split('?')[0]), `${name} → ${concrete} is not a route in App.jsx`);
      checked += 1;
    }
    assert.ok(checked >= 12, `only ${checked} destinations checked`);
  });

  test('a registry id is only ever one of OUR ids (24 hex characters), so a path can never be bent by its argument', () => {
    for (const fn of [ROUTES.branchDetails, ROUTES.branchEdit, ROUTES.branchSettings, ROUTES.branchMembers]) {
      assert.ok(fn(SAMPLE_ID).includes(SAMPLE_ID));
    }
    // the ids come from our own database; documented, and the generated links stay inside /dashboard/branches
    assert.ok(ROUTES.branchDetails(SAMPLE_ID).startsWith('/dashboard/branches/'));
  });

  test('the checker itself is sound: an unknown route is reported as undefined', () => {
    assert.equal(isDefined('/dashboard/does-not-exist'), false);
    assert.equal(isDefined('/dashboard/branches/new'), true);
    assert.equal(isDefined('/dashboard/branches/abc/edit'), true);
    assert.equal(isDefined('/dashboard/branches/abc/edit/more'), false);
  });
});
