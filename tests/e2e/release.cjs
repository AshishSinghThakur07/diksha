const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const client = createRequire(path.resolve(__dirname, '../../client/package.json'));
const server = createRequire(path.resolve(__dirname, '../../server/package.json'));
const { chromium } = client('playwright');
const PDFDocument = server('pdfkit');
const axe = client.resolve('axe-core/axe.min.js');

const roles = {
  owner: '/dashboard/users', admin: '/dashboard/timetables', teacher: '/dashboard/attendance',
  student: '/dashboard/learn', parent: '/dashboard/fees', platform: '/platform/configuration',
};
const login = async (context, role) => {
  const email = role === 'platform' ? 'platform@diksha.example.com' : `${role}@insta.example.com`;
  const response = await context.request.post('/api/auth/login', { data: { email, password: 'Diksha@123' } });
  assert.equal(response.status(), 200, await response.text());
};

async function materialFixture(browser, baseURL) {
  const context = await browser.newContext({ baseURL });
  try {
    await login(context, 'owner');
    const document = new PDFDocument();
    const bytes = await new Promise((resolve, reject) => {
      const chunks = [];
      document.on('data', (chunk) => chunks.push(chunk));
      document.on('end', () => resolve(Buffer.concat(chunks)));
      document.on('error', reject);
      document.text('Isolated DIKSHA offline release fixture.');
      document.end();
    });
    const upload = await context.request.post('/api/files/upload', { multipart: {
      file: { name: 'offline-release.pdf', mimeType: 'application/pdf', buffer: bytes },
      category: 'study_material', accessLevel: 'institute',
    } });
    assert.equal(upload.status(), 201, await upload.text());
    const fileId = (await upload.json()).data.file._id;
    const result = await context.request.post('/api/study-materials', { data: {
      title: 'Release offline exercise PDF', materialType: 'file', fileId, audienceType: 'institute', status: 'published',
    } });
    assert.equal(result.status(), 201, await result.text());
    return (await result.json()).data.material._id;
  } finally { await context.close(); }
}

async function checkLanding(browser, baseURL) {
  const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
  try {
    await context.addInitScript({ path: axe });
    const page = await context.newPage();
    for (const width of [1440, 834, 390]) {
      await page.setViewportSize({ width, height: 960 });
      await page.goto('/');
      await page.getByRole('heading', { level: 1, name: /Run your coaching institute/ }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    for (const appearance of ['light', 'dark', 'system']) {
      await page.getByLabel('Appearance', { exact: true }).selectOption(appearance);
      await page.waitForFunction((mode) => document.documentElement.dataset.appearance === mode, appearance);
      await page.reload();
      await page.getByRole('heading', { level: 1, name: /Run your coaching institute/ }).waitFor();
      const findings = await page.evaluate(async () => (await window.axe.run({
        runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'],
      })).violations.flatMap((item) => item.nodes.map((node) => ({ rule: item.id, target: node.target, message: node.failureSummary }))));
      assert.deepEqual(findings, [], appearance);
    }
    await page.getByRole('tab', { name: 'Learning' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Study materials' }).waitFor();
    await page.getByRole('link', { name: 'Support', exact: true }).click();
    await page.getByRole('heading', { level: 1, name: 'DIKSHA support' }).waitFor();
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active));
    await page.reload();
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await context.setOffline(true);
    await page.goto('/support');
    await page.getByRole('heading', { level: 1, name: 'DIKSHA support' }).waitFor();
  } finally { await context.close(); }
}

async function checkAdmissionBranches(page) {
  const contextRoute = '**/api/branches/context';
  const response = await page.request.get('/api/branches/context');
  assert.equal(response.status(), 200);
  const contextBody = await response.json();
  const branch = contextBody.data.branches.find((item) => item.status === 'active');
  assert.ok(branch, 'The demo owner has a branch that accepts admissions.');

  await page.route(contextRoute, async (route) => {
    await page.getByRole('status').filter({ hasText: 'Loading branches' }).waitFor();
    const forbidden = { ...branch, id: '111111111111111111111111', name: 'Unavailable branch', status: 'archived' };
    await route.fulfill({ json: { ...contextBody, data: { ...contextBody.data, branches: [branch, forbidden] } } });
  });
  await page.goto('/dashboard/students/new');
  const picker = page.getByRole('form', { name: 'Admit a student' }).getByRole('combobox', { name: 'Branch', exact: true });
  await picker.waitFor();
  assert.equal(await picker.inputValue(), branch.id);
  assert.equal(await picker.locator('option').count(), 2);
  await page.unroute(contextRoute);

  await page.route(contextRoute, (route) => route.fulfill({ json: { ...contextBody, data: { ...contextBody.data, branches: [] } } }));
  await page.reload();
  await page.getByRole('heading', { name: 'No branches available for admission' }).waitFor();
  assert.equal(await picker.count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Manage branches' }).getAttribute('href'), '/dashboard/branches');
  await page.unroute(contextRoute);
}

async function checkRole(browser, baseURL, role, materialId) {
  const context = await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1440, height: 960 } });
  try {
    await login(context, role);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/dashboard');
    if (role === 'platform') await page.waitForURL('**/platform/dashboard');
    const navigation = page.getByRole('navigation', { name: 'Main navigation' });
    await navigation.waitFor();
    const links = await navigation.getByRole('link').evaluateAll((items) => items.map((node) => node.getAttribute('href')));
    assert.ok(links.length > 0 && (role === 'platform' ? links.includes('/platform/configuration') : links.every((url) => !url.startsWith('/platform/'))), `${role} navigation: ${links.join(', ')}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Open sidebar menu' }).click();
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Open sidebar menu');
    await page.goto(roles[role]);
    await page.getByRole('button', { name: 'Open sidebar menu' }).waitFor();
    assert.equal(new URL(page.url()).pathname, roles[role]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (role === 'owner') await checkAdmissionBranches(page);
    if (role === 'student') {
      await page.goto(`/dashboard/learn/materials/${materialId}`);
      await page.getByRole('heading', { name: 'Release offline exercise PDF' }).waitFor();
      await page.getByTitle('Save for offline reading').click();
      await page.getByRole('button', { name: 'Remove offline copy' }).waitFor();
      assert.ok((await page.evaluate(() => caches.keys())).some((name) => name.startsWith('diksha-offline-materials-')));
      await context.setOffline(true);
      await page.getByText('Viewing Offline Copy', { exact: true }).waitFor();
      await page.locator('iframe[src^="blob:"]').waitFor();
      await context.setOffline(false);
      await page.getByRole('button', { name: 'Open sidebar menu' }).click();
      await page.getByRole('button', { name: 'Sign out' }).click();
      await page.waitForURL('**/auth/login');
      await page.waitForFunction(async () => !(await caches.keys()).some((name) => name.startsWith('diksha-offline-materials-')));
    }
    assert.deepEqual(errors, [], role);
    console.log(`Release browser check passed for ${role}.`);
  } finally { await context.close(); }
}

async function main() {
  const base = new URL(process.argv[2] || 'http://127.0.0.1:5098');
  if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1') throw new Error('Browser checks require an isolated loopback demo.');
  const browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH || undefined });
  try {
    const materialId = await materialFixture(browser, base.href);
    await checkLanding(browser, base.href);
    for (const role of Object.keys(roles)) await checkRole(browser, base.href, role, materialId);
  } finally { await browser.close(); }
}

main().catch((error) => {
  console.error(error.stack);
  process.exitCode = 1;
});
