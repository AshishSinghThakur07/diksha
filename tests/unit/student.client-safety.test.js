// Module 09 / Sprint 05 — static safety checks over the student client files (the code that handles records about minors):
//   • nothing is kept in the browser (no localStorage / sessionStorage / IndexedDB / Cache API), nothing is logged to the console
//   • nothing is injected as HTML or evaluated
//   • every route a student page links to is a route App.jsx really defines (a button can never lead to a broken page)
//   • no student data is built into a URL
//   • the service worker never stores an API response (student records are personal data)

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CLIENT = path.resolve(__dirname, '../../client/src');

/** Every client file that is about students: by folder, by name, plus the hooks they use. */
const studentFiles = () => {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(jsx?|mjs)$/.test(entry.name)) out.push(full);
    }
  };
  walk(CLIENT);
  return out.filter((f) => {
    const rel = path.relative(CLIENT, f).split(path.sep).join('/');
    return /(^|\/)students\//.test(rel) || /[Ss]tudent/.test(path.basename(f)) || rel === 'hooks/useDebouncedValue.js';
  });
};

/** The code without its comments (a comment may say "never in localStorage"). */
const codeOf = (file) =>
  fs.readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

const FILES = studentFiles();
const rel = (f) => path.relative(CLIENT, f).split(path.sep).join('/');

describe('the student client files', () => {
  test('there are student files to check (the scan itself is not broken)', () => {
    const names = FILES.map(rel);
    for (const expected of [
      'utils/studentPresentation.js', 'utils/studentValidation.js', 'utils/studentLifecycle.js', 'services/studentService.js', 'hooks/useStudentList.js', 'hooks/useStudent.js',
      'pages/students/StudentListPage.jsx', 'pages/students/StudentCreatePage.jsx', 'pages/students/StudentDetailsPage.jsx', 'pages/students/StudentEditPage.jsx',
      'components/students/StudentForm.jsx', 'components/students/StudentList.jsx', 'components/students/StudentProfile.jsx', 'components/students/StudentLifecycleActions.jsx',
    ]) assert.ok(names.includes(expected), expected);
  });

  test('nothing about a student is kept in the browser: no web storage, no IndexedDB, no Cache API', () => {
    for (const file of FILES) {
      const code = codeOf(file);
      assert.ok(!/\b(localStorage|sessionStorage|indexedDB|IDBDatabase|openDatabase)\b/.test(code), `${rel(file)}: browser storage`);
      assert.ok(!/\bcaches\s*\./.test(code), `${rel(file)}: Cache API`);
      assert.ok(!/document\.cookie/.test(code), `${rel(file)}: cookies`);
      assert.ok(!/navigator\.serviceWorker/.test(code), `${rel(file)}: service worker`);
    }
  });

  test('nothing is written to the console (no personal data in a log)', () => {
    for (const file of FILES) assert.ok(!/\bconsole\s*\./.test(codeOf(file)), rel(file));
  });

  test('nothing is injected as HTML and nothing is evaluated', () => {
    for (const file of FILES) {
      const code = codeOf(file);
      assert.ok(!/dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write/.test(code), `${rel(file)}: HTML injection`);
      assert.ok(!/\beval\s*\(|new\s+Function\s*\(|setTimeout\s*\(\s*['"`]/.test(code), `${rel(file)}: evaluation`);
    }
  });

  test('the files make their requests through the shared API client only (no raw fetch / XHR / third-party host)', () => {
    for (const file of FILES) {
      const code = codeOf(file);
      assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket|new\s+EventSource/.test(code), `${rel(file)}: raw network call`);
      assert.ok(!/https?:\/\/(?!localhost)/.test(code.replace(/xmlns="[^"]*"/g, '')), `${rel(file)}: an external URL`);
    }
  });

  test('no student detail is put into a URL (navigation, links and API paths carry ids and filter codes only)', () => {
    for (const file of FILES) {
      const urlLines = codeOf(file).split('\n').filter((line) => /navigate\(|\bto=|href=|api\.(get|post|patch|put|delete)\(/.test(line));
      for (const line of urlLines) {
        // an interpolation of a name, phone, e-mail, date of birth or the search text into a link, a navigation or an API path
        assert.ok(
          !/\$\{[^}]*\b(phone|email|firstName|middleName|lastName|fullName|dateOfBirth|searchText|search)\b[^}]*\}/.test(line),
          `${rel(file)}: personal data in a URL: ${line.trim()}`
        );
      }
    }
  });

  test('the search text is held in memory only: the list page never writes it to the address bar', () => {
    const page = codeOf(path.join(CLIENT, 'pages/students/StudentListPage.jsx'));
    assert.match(page, /useState\(''\)/, 'the search text is component state');
    assert.ok(!/setParams\([^)]*search/i.test(page), 'setParams never receives the search text');
    const presentation = codeOf(path.join(CLIENT, 'utils/studentPresentation.js'));
    const toUrl = presentation.slice(presentation.indexOf('export const toUrlParams'), presentation.indexOf('export const hasActiveFilters'));
    assert.ok(toUrl.includes('new URLSearchParams()'), 'the slice is the function (the scan itself works)');
    assert.ok(!/filters\.search|['"]search['"]/.test(toUrl), 'toUrlParams has no search parameter');
  });
});

describe('every link of the student pages is a route App.jsx defines', () => {
  const app = fs.readFileSync(path.join(CLIENT, 'App.jsx'), 'utf8');
  const routes = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*');
  const defined = (concrete) => routes.some((pattern) => new RegExp(`^${pattern.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(concrete));

  test('literal destinations (to="/…" and navigate(\'/…\')) exist', () => {
    const found = [];
    for (const file of FILES) {
      const code = codeOf(file);
      for (const m of code.matchAll(/\bto=(?:"([^"]+)"|\{\s*'([^']+)'\s*\})/g)) found.push([rel(file), m[1] || m[2]]);
      for (const m of code.matchAll(/navigate\(\s*'([^']+)'/g)) found.push([rel(file), m[1]]);
    }
    assert.ok(found.length >= 5, 'the scan found the links (otherwise this test proves nothing)');
    for (const [file, target] of found) {
      assert.ok(target.startsWith('/'), `${file}: ${target} is not an absolute in-app path`);
      assert.ok(!target.startsWith('//'), `${file}: ${target} is protocol-relative`);
      assert.ok(defined(target), `${file}: ${target} is not a route in App.jsx`);
    }
  });

  test('computed destinations go through a helper, never an inline template built from a record', () => {
    for (const file of FILES) {
      const code = codeOf(file);
      assert.ok(!/\bto=\{`/.test(code), `${rel(file)}: to={\`…\`}`);
      assert.ok(!/navigate\(\s*`/.test(code), `${rel(file)}: navigate(\`…\`)`);
    }
  });

  test('the student routes require a session, like the other dashboard pages', () => {
    for (const route of ['/dashboard/students', '/dashboard/students/new', '/dashboard/students/:studentId', '/dashboard/students/:studentId/edit']) {
      const line = app.split('\n').find((l) => l.includes(`path="${route}"`));
      assert.ok(line, `${route} is defined`);
      assert.match(line, /element=\{<ProtectedRoute>.*<\/ProtectedRoute>\}/, route);
    }
  });
});

describe('the service worker never stores an API response', () => {
  const config = fs.readFileSync(path.resolve(__dirname, '../../client/vite.config.js'), 'utf8');

  test('the first runtime rule is NetworkOnly for every /api path, on whatever host', () => {
    const first = config.slice(config.indexOf('runtimeCaching'));
    const firstRule = first.slice(first.indexOf('{'), first.indexOf('},') + 2);
    assert.match(firstRule, /handler:\s*'NetworkOnly'/);
    assert.match(firstRule, /url\.pathname\s*===\s*'\/api'/);
    assert.match(firstRule, /url\.pathname\.startsWith\('\/api\/'\)/);
  });
});
