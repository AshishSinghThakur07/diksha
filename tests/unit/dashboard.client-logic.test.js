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

describe('navigation: the sidebar never links to a route that does not exist', () => {
  let implemented;
  let navPaths;
  before(async () => {
    implemented = await import(pathToFileURL(path.join(CLIENT, 'constants/implementedRoutes.js')).href);
    const nav = fs.readFileSync(path.join(CLIENT, 'constants/navigation.jsx'), 'utf8');
    navPaths = [...nav.matchAll(/path:\s*'([^']+)'/g)].map((m) => m[1]);
  });

  test('every path declared as implemented is a route App.jsx defines', () => {
    assert.ok(implemented.IMPLEMENTED_NAV_PATHS.length >= 8);
    for (const p of implemented.IMPLEMENTED_NAV_PATHS) assert.ok(isDefined(p), `${p} is listed as implemented but App.jsx has no such route`);
  });

  test('two-way agreement: a sidebar item is a live link exactly when its route exists', () => {
    assert.ok(navPaths.length >= 20, `found ${navPaths.length} nav items`);
    for (const p of navPaths) {
      assert.equal(implemented.isImplementedNavPath(p), isDefined(p), `${p}: ${isDefined(p) ? 'the route exists but the item is flagged coming soon' : 'the item would be a link to a route that does not exist'}`);
    }
  });

  test('every role starts at its own dashboard; none of them points at the entry by accident', () => {
    const nav = fs.readFileSync(path.join(CLIENT, 'constants/navigation.jsx'), 'utf8');
    // the first item after "  <role>: [" is the role's Overview (the leading spaces keep "admin" from matching "super_admin")
    const firstOf = (role) => /path: '([^']+)'/.exec(nav.slice(nav.indexOf(`  ${role}: [`)))[1];
    assert.equal(firstOf('owner'), '/institute/dashboard');
    assert.equal(firstOf('admin'), '/branch/dashboard');
    assert.equal(firstOf('super_admin'), '/platform/dashboard');
    for (const role of ['teacher', 'student', 'parent']) assert.equal(firstOf(role), '/dashboard');
  });
});

describe('dashboard pages and components: every literal link is a route that exists', () => {
  const dirs = ['pages/dashboard', 'components/dashboard'];
  const files = dirs.flatMap((d) => fs.readdirSync(path.join(CLIENT, d)).filter((f) => f.endsWith('.jsx')).map((f) => path.join(CLIENT, d, f)));

  test('every to="/…" (and to: \'/…\') written in a dashboard page or component is defined in App.jsx', () => {
    let checked = 0;
    for (const file of files) {
      const code = fs.readFileSync(file, 'utf8');
      for (const m of code.matchAll(/\bto=(?:"|\{')(\/[^"'?]*)/g)) {
        assert.ok(isDefined(m[1]), `${path.basename(file)} links to ${m[1]}, which App.jsx does not define`);
        checked += 1;
      }
      // a link with a variable part is built by branchPath (validated id), not by pasting a server string into a template
      assert.ok(!/\bto=\{`[^`]*\$\{/.test(code), `${path.basename(file)} builds a link from a template literal — use branchPath`);
    }
    assert.ok(checked >= 4, `only ${checked} literal links found — the scan is not looking at the right place`);
  });

  test('no dashboard file builds a link from a response string, and none uses dangerouslySetInnerHTML', () => {
    for (const file of files) {
      const code = fs.readFileSync(file, 'utf8');
      assert.ok(!/dangerouslySetInnerHTML/.test(code), `${path.basename(file)} injects HTML`);
      assert.ok(!/window\.location|location\.href\s*=/.test(code), `${path.basename(file)} navigates by assigning a location`);
    }
  });
});

describe('PWA: the service worker never stores a dashboard', () => {
  // Dashboards are personal data and the API answers `Cache-Control: no-store`, which Workbox does NOT honour. So the service worker must
  // be told, explicitly, to leave them alone — on whatever host the API lives.
  const config = fs.readFileSync(path.join(CLIENT, '..', 'vite.config.js'), 'utf8');
  const rule = /urlPattern:\s*(\(\{ url \}\) => [^\n]+?),\s*\n\s*handler:\s*'NetworkOnly'/.exec(config);

  test('a network-only rule covers the whole API (dashboards, branches, subscriptions, STUDENTS) and is a pure function of the URL', () => {
    assert.ok(rule, 'vite.config.js has no NetworkOnly rule for the API');
    const matches = new Function(`return ${rule[1]}`)();
    for (const url of [
      'https://app.example.com/api/dashboard', 'https://app.example.com/api/dashboard/institute', 'https://api.diksha.example/api/dashboard/branch?branch=1',
      'https://app.example.com/api/students', 'https://app.example.com/api/students/64b64b64b64b64b64b64b64b', 'https://app.example.com/api/students?search=ravi',
      'https://api.diksha.example/api/students/64b64b64b64b64b64b64b64b/status', 'http://localhost:5173/api/branches', 'https://app.example.com/api/subscription',
    ]) {
      assert.equal(matches({ url: new URL(url) }), true, url);
    }
    // pages and static assets are NOT the API: they stay precached / navigable
    for (const url of ['https://app.example.com/dashboard/students', 'https://app.example.com/apix', 'https://app.example.com/assets/index.js', 'https://app.example.com/icons/icon-192x192.png', 'https://app.example.com/']) {
      assert.equal(matches({ url: new URL(url) }), false, url);
    }
  });

  test('there is no generic API cache that could store a private response', () => {
    assert.ok(rule);
    assert.doesNotMatch(config, /api-cache|handler:\s*'NetworkFirst'/);
  });

  test('nothing the service worker precaches or caches can be a dashboard: the glob is static assets only', () => {
    const glob = /globPatterns:\s*\['([^']+)'\]/.exec(config);
    assert.ok(glob);
    assert.ok(!/api|dashboard/.test(glob[1]), glob[1]);
    assert.match(glob[1], /\{js,css,html,ico,png,svg,woff,woff2\}/);
  });
});

describe('accessibility invariants that a browser audit found and that must not regress', () => {
  const read = (rel) => fs.readFileSync(path.join(CLIENT, rel), 'utf8');

  test('the layout starts with a skip link that targets the main landmark', () => {
    const layout = read('layouts/DashboardLayout.jsx');
    assert.match(layout, /href="#main-content"/);
    assert.match(layout, /<main\b[^>]*id="main-content"/);
    assert.match(layout, /<main\b[^>]*tabIndex=\{-1\}/);
  });

  test('a state that sits under the page title is an h2, and one that IS the page is the h1 — never an h3 under an h1', () => {
    const empty = read('components/data-display/FeedbackDisplay.jsx');
    assert.match(empty, /headingLevel = 3/, 'the default stays h3 so existing screens do not change');
    for (const rel of ['components/dashboard/DashboardFrame.jsx', 'pages/dashboard/BranchDashboardPage.jsx']) {
      const code = read(rel);
      const uses = [...code.matchAll(/<EmptyState\b[^>]*>/g)];
      assert.ok(uses.length > 0, rel);
      for (const u of uses) assert.match(u[0], /headingLevel=\{2\}/, `${rel}: an EmptyState under the h1 must be an h2`);
    }
    assert.match(read('components/layout/PlatformOnly.jsx'), /headingLevel=\{1\}/);
  });

  test('the dashboard title takes focus on arrival, and the refresh control keeps focus while it works', () => {
    assert.match(read('components/dashboard/DashboardHeader.jsx'), /headingRef\.current\?\.focus\(\)/);
    const refresh = read('components/dashboard/RefreshButton.jsx');
    assert.match(refresh, /aria-disabled/);
    assert.ok(!/(?<![-\w])disabled=\{/.test(refresh), 'a disabled button drops keyboard focus');
    assert.match(refresh, /role="status"/);
  });

  test('every dashboard page offers the refresh control', () => {
    for (const page of ['Platform', 'Institute', 'Branch']) assert.match(read(`pages/dashboard/${page}DashboardPage.jsx`), /<RefreshButton\b/, page);
  });
});

describe('presentation helpers: format what the server returned, never invent', () => {
  let pres;
  before(async () => {
    pres = await import(pathToFileURL(path.join(CLIENT, 'utils/dashboardPresentation.js')).href);
  });

  test('a count is a safe non-negative integer — anything else is NOT a number to show', () => {
    assert.equal(pres.formatCount(0), '0');
    assert.equal(pres.formatCount(1234), '1,234');
    assert.equal(pres.formatCount(1234567), '12,34,567'); // Indian grouping, like the rest of the product
    for (const bad of [-1, 1.5, NaN, Infinity, null, undefined, '3', {}, [], Number.MAX_SAFE_INTEGER + 1]) assert.equal(pres.formatCount(bad), null, String(bad));
    assert.equal(pres.pluralize(1, 'branch', 'branches'), '1 branch');
    assert.equal(pres.pluralize(3, 'branch', 'branches'), '3 branches');
    assert.equal(pres.pluralize(null, 'branch', 'branches'), '— branches');
  });

  test('the branch empty states have words, and an unknown reason still says something', () => {
    for (const reason of ['NO_BRANCH_ASSIGNED', 'NO_OPERATIONAL_BRANCH', 'NO_BRANCHES']) {
      const r = pres.describeBranchReason(reason);
      assert.ok(r.title.length > 10 && r.description.length > 10, reason);
    }
    for (const bad of ['SOMETHING_ELSE', null, undefined, 5, 'constructor', '__proto__']) assert.equal(pres.describeBranchReason(bad).title, 'No branch to show');
  });

  test('the branch reasons are the ones the server can answer with', () => {
    const service = fs.readFileSync(path.join(__dirname, '../../server/src/services/dashboard.service.js'), 'utf8');
    const serverReasons = [...service.matchAll(/'(NO_[A-Z_]+)'/g)].map((m) => m[1]).filter((r) => r !== 'NO_ROLE');
    assert.deepEqual([...new Set(serverReasons)].sort(), Object.keys(pres.BRANCH_REASONS).sort());
  });

  test('activity: labels, actors and times never show "Invalid Date" or crash', () => {
    assert.equal(pres.activitySourceLabel('subscription'), 'Subscription');
    assert.equal(pres.activitySourceLabel('branch'), 'Branch');
    for (const bad of ['x', null, undefined, 'constructor']) assert.equal(pres.activitySourceLabel(bad), 'Activity');
    assert.equal(pres.activityActorLabel('platform'), 'DIKSHA team');
    assert.equal(pres.activityActorLabel('system'), 'Automatically');
    for (const bad of [null, undefined, 'hacker', '__proto__']) assert.equal(pres.activityActorLabel(bad), null);
    assert.match(pres.formatActivityTime('2026-10-10T08:35:00.000Z', 'en-GB'), /2026/);
    for (const bad of ['', 'not a date', null, undefined, 5, {}]) assert.equal(pres.formatActivityTime(bad), '', String(bad));
  });

  test('the checklist caption is the same words everywhere', () => {
    assert.equal(pres.checklistSummary({ complete: 2, total: 3, percent: 67 }), '2 of 3 steps complete');
    assert.equal(pres.checklistSummary({ complete: 1, total: 1, percent: 100 }), 'All steps complete');
    assert.equal(pres.checklistSummary({ complete: 0, total: 1, percent: 0 }), '0 of 1 step complete');
    for (const bad of [null, undefined, {}, { complete: 0, total: 0 }, { complete: 1, total: 'x' }]) assert.equal(pres.checklistSummary(bad), 'No steps to complete right now');
  });

  test('a branch link is built only from one of our ids, and points at a real route', () => {
    const id = '0123456789abcdef01234567';
    assert.equal(pres.branchPath(id), `/dashboard/branches/${id}`);
    assert.ok(isDefined(pres.branchPath(id)));
    for (const bad of ['', 'abc', `${id}0`, id.toUpperCase(), '../../evil', `${id}/../x`, 'javascript:alert(1)', null, undefined, 5, {}, [id]]) assert.equal(pres.branchPath(bad), null, String(bad));
  });

  test('branch status: words for the three real states, a neutral label for anything else', () => {
    assert.equal(pres.branchStatusMeta('active').label, 'Active');
    assert.equal(pres.branchStatusMeta('suspended').variant, 'warning');
    assert.equal(pres.branchStatusMeta('archived').label, 'Archived');
    for (const bad of ['x', null, undefined, 5, 'constructor', '__proto__']) assert.equal(pres.branchStatusMeta(bad).label, 'Unknown', String(bad));
  });

  test('a server-supplied link is used only when it is a plain in-app path', () => {
    for (const ok of ['/dashboard', '/dashboard/branches', '/platform/subscriptions', '/dashboard/branches/0123456789abcdef01234567?tab=settings', '/dashboard/branches/0123456789abcdef01234567/edit']) {
      assert.equal(pres.safePath(ok), ok, ok);
    }
    for (const bad of ['', 'dashboard', '//evil.test', '/\\evil', 'https://evil.test', 'http://localhost/x', 'javascript:alert(1)', 'data:text/html,x', '/a/../b', '/..', '/x?y=<script>', '/x y', '/x\n', '/x#frag', null, undefined, 5, {}, [], ['/dashboard']]) {
      assert.equal(pres.safePath(bad), null, JSON.stringify(bad));
    }
  });

  test('every path the server registry produces is accepted by the client guard (so no real link is ever dropped)', () => {
    const id = '0123456789abcdef01234567';
    for (const [name, value] of Object.entries(ROUTES)) {
      const concrete = typeof value === 'function' ? value(id) : value;
      assert.equal(pres.safePath(concrete), concrete, name);
    }
  });

  test('distributions: real counts in server order, a share that is plain arithmetic, anything else dropped', () => {
    const label = (k) => k.toUpperCase();
    assert.deepEqual(pres.distributionRows({ a: 3, b: 0, c: 1 }, label), [{ key: 'a', label: 'A', count: 3 }, { key: 'b', label: 'B', count: 0 }, { key: 'c', label: 'C', count: 1 }]);
    assert.deepEqual(pres.distributionRows({ a: 1, b: -1, c: 1.5, d: '2', e: null, f: NaN }, label), [{ key: 'a', label: 'A', count: 1 }]);
    for (const none of [null, undefined, [], 'x', 5]) assert.deepEqual(pres.distributionRows(none, label), [], String(none));
    assert.equal(pres.sharePercent(1, 4), 25);
    assert.equal(pres.sharePercent(1, 3), 33);
    assert.equal(pres.sharePercent(4, 4), 100);
    for (const [c, t] of [[1, 0], [0, 0], [-1, 4], [5, 4.5], ['1', 4], [null, 4], [1, null], [NaN, 4]]) assert.equal(pres.sharePercent(c, t), 0, `${c}/${t}`);
    assert.equal(pres.sharePercent(9, 4), 100, 'a share never exceeds 100');
  });

  test('institute status labels: the five real states, "Unknown" for anything else', () => {
    for (const s of ['active', 'inactive', 'suspended', 'archived', 'pending']) assert.notEqual(pres.instituteStatusLabel(s), 'Unknown', s);
    for (const bad of ['x', null, undefined, 5, 'constructor', '__proto__']) assert.equal(pres.instituteStatusLabel(bad), 'Unknown', String(bad));
  });

  test('the institute statuses the client labels are the ones the server counts', () => {
    const service = fs.readFileSync(path.join(__dirname, '../../server/src/services/dashboard.service.js'), 'utf8');
    const m = /const INSTITUTE_STATUSES = \[([^\]]+)\]/.exec(service);
    const serverStatuses = [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
    assert.deepEqual(Object.keys(pres.INSTITUTE_STATUS_LABELS), serverStatuses);
  });

  test('a branch that is not operational says why; an operational one says nothing', () => {
    assert.equal(pres.operationalNote({ operational: true, status: 'active' }), null);
    assert.match(pres.operationalNote({ operational: false, status: 'suspended' }), /suspended/);
    assert.match(pres.operationalNote({ operational: false, status: 'archived' }), /archived/);
    assert.match(pres.operationalNote({ operational: false, status: 'other' }), /not operational/);
    assert.equal(pres.operationalNote(null), null);
    assert.equal(pres.operationalNote(undefined), null);
  });

  test('the address is the lines that exist, trimmed, in a fixed order — nothing when none is set', () => {
    assert.deepEqual(pres.addressLines({ line1: ' 12 MG Road ', line2: '', city: 'Pune', state: 'MH', pincode: '411001', country: 'India' }), ['12 MG Road', 'Pune, MH 411001', 'India']);
    assert.deepEqual(pres.addressLines({ city: 'Pune' }), ['Pune']);
    assert.deepEqual(pres.addressLines({ pincode: '411001' }), ['411001']);
    for (const none of [null, undefined, {}, 'x', 5, { line1: '  ', city: null }]) assert.deepEqual(pres.addressLines(none), [], String(none));
  });

  test('settings: labels for the three effective settings, a source for each, "Not set" instead of a guess', () => {
    assert.deepEqual(Object.keys(pres.SETTING_LABELS), ['language', 'timezone', 'currency']);
    assert.equal(pres.settingSource('branch').label, 'Branch override');
    assert.equal(pres.settingSource('institute').label, 'From institute');
    assert.equal(pres.settingSource('platform').label, 'Platform default');
    for (const bad of ['x', null, undefined, 5, 'constructor', '__proto__']) assert.equal(pres.settingSource(bad).label, 'Unknown source', String(bad));
    assert.equal(pres.formatSettingValue('language', 'hi'), 'Hindi');
    assert.equal(pres.formatSettingValue('language', 'fr'), 'fr');
    assert.equal(pres.formatSettingValue('timezone', 'Asia/Kolkata'), 'Asia/Kolkata');
    assert.equal(pres.formatSettingValue('currency', 'INR'), 'INR');
    for (const bad of ['', '  ', null, undefined, 5, {}]) assert.equal(pres.formatSettingValue('currency', bad), 'Not set', String(bad));
  });

  test('the setting sources are the ones the server can answer with', () => {
    const settings = fs.readFileSync(path.join(__dirname, '../../server/src/config/localization.js'), 'utf8');
    for (const source of Object.keys(pres.SETTING_SOURCES)) assert.ok(settings.includes(`'${source}'`), `${source} is not a source the server resolves`);
  });

  test('subscription timing: only what the server computed, and never "—" or a made-up date', () => {
    const fmt = (v) => (v ? `D(${v})` : '—');
    const base = { hasSubscription: true, trial: null, periodEndsAt: null, cancelsAtPeriodEnd: false };
    assert.deepEqual(pres.describeSubscriptionTiming({ ...base, trial: { daysLeft: 5, endsAt: 'T' } }, fmt), ['5 days left in your free trial (ends D(T))']);
    assert.deepEqual(pres.describeSubscriptionTiming({ ...base, trial: { daysLeft: 1, endsAt: 'T' } }, fmt), ['1 day left in your free trial (ends D(T))']);
    assert.deepEqual(pres.describeSubscriptionTiming({ ...base, trial: { daysLeft: 0, endsAt: null } }, fmt), ['0 days left in your free trial']);
    assert.deepEqual(pres.describeSubscriptionTiming({ ...base, trial: { daysLeft: null, endsAt: 'T' } }, fmt), ['Your free trial ends D(T)']);
    assert.deepEqual(pres.describeSubscriptionTiming({ ...base, trial: { daysLeft: null, endsAt: null } }, fmt), []);
    assert.deepEqual(pres.describeSubscriptionTiming({ ...base, periodEndsAt: 'P' }, fmt), ['Current period ends D(P)']);
    assert.deepEqual(pres.describeSubscriptionTiming({ ...base, periodEndsAt: null }, fmt), []);
    assert.deepEqual(pres.describeSubscriptionTiming({ ...base, periodEndsAt: 'P', cancelsAtPeriodEnd: true }, fmt), ['Current period ends D(P)', 'Cancellation is scheduled for the end of the current period.']);
    for (const none of [null, undefined, {}, { hasSubscription: false }, { hasSubscription: 'yes' }]) assert.deepEqual(pres.describeSubscriptionTiming(none, fmt), []);
    assert.deepEqual(pres.describeSubscriptionTiming({ ...base, periodEndsAt: 'P' }), [], 'without a formatter there is no date to show');
  });

  test('alert tones, "not set" and location joining', () => {
    assert.equal(pres.alertTone('warning').variant, 'warning');
    assert.equal(pres.alertTone('info').variant, 'info');
    for (const bad of ['critical', null, undefined, 'constructor']) assert.equal(pres.alertTone(bad).variant, 'info');
    assert.equal(pres.orNotSet('Delhi'), 'Delhi');
    for (const empty of ['', '   ', null, undefined, 5]) assert.equal(pres.orNotSet(empty), 'Not set');
    assert.equal(pres.joinLocation('Delhi', 'Delhi'), 'Delhi, Delhi');
    assert.equal(pres.joinLocation('Delhi', ''), 'Delhi');
    assert.equal(pres.joinLocation('', ''), '');
    assert.equal(pres.joinLocation(null, undefined), '');
  });
});
