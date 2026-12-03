const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const { ROLES } = require('../authorization/roles');
const { protect, authorize } = require('../middleware/auth.middleware');
const noStore = require('../middleware/noStore');
const { parse } = require('../validators/branch.validator');
const directory = require('../services/platform/institutes');
const domains = require('../services/platform/domains');
const branding = require('../services/platform/branding');
const { listEvents } = require('../services/platform/audit');
const { getAnalytics, analyticsCsv } = require('../services/platform/analytics');
const configuration = require('../services/platform/configuration');
const { metrics } = require('../services/operationsStatus');
const { toCanonicalRole } = require('../authorization/roles');

const id = z.string().regex(/^[a-f0-9]{24}$/i).transform((value) => value.toLowerCase());
const status = z.enum(['active', 'inactive', 'pending', 'suspended', 'archived']);
const date = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/);
const range = z.object({ from: date.optional(), to: date.optional() }).strict();
const directoryQuery = z.object({ search: z.string().trim().max(120).optional(), status: status.optional(),
  page: z.coerce.number().int().min(1).max(10000).optional() }).strict();
const statusChange = z.object({ status, expectedStatus: status, reason: z.string().trim().min(5).max(300) }).strict();
const reason = z.string().trim().min(5).max(300);
const override = z.union([
  z.object({ value: z.union([z.boolean(), z.number().int().nonnegative(), z.null()]), reason }).strict(),
  z.object({ inherit: z.literal(true), reason }).strict(),
]);
const configurationChange = z.object({ domainChallengeHours: z.number().int().min(1).max(168), collectUsage: z.boolean(), reason }).strict();
const brandChange = z.object({ displayName: z.string().trim().min(2).max(100),
  accentColor: z.string().regex(/^#[a-fA-F0-9]{6}$/).transform((value) => value.toLowerCase()),
  logoUrl: z.string().trim().max(1200), logoFileId: id.nullable().optional(), faviconFileId: id.nullable().optional() }).strict();
const domainChange = z.object({ hostname: z.string().trim().min(4).max(237) }).strict();
const auditQuery = z.object({ instituteId: id.optional(), before: z.string().regex(/^[1-9]\d{0,18}$/).optional(),
  type: z.enum(['institute.status', 'institute.sessions_revoked', 'institute.entitlement_updated',
    'domain.requested', 'domain.checked', 'domain.removed', 'domain.challenge_renewed',
    'branding.updated', 'platform.configuration_updated']).optional() }).strict();

const handle = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res)).catch(next);
const ok = (res, data) => res.json({ success: true, data });
const actor = (req) => String(req.user._id);
const own = (req) => String(req.user.instituteId);
const target = (req) => parse(id, req.params.id);
const ownerOnly = authorize(ROLES.INSTITUTE_ADMIN);

const platform = express.Router();
platform.use(noStore, protect, authorize(ROLES.SUPER_ADMIN));
platform.get('/operations', (_req, res) => ok(res, metrics()));
platform.get('/institutes', handle(async (req, res) => ok(res, await directory.listInstitutes(parse(directoryQuery, req.query)))));
platform.get('/institutes/:id', handle(async (req, res) => ok(res, await directory.instituteDetail(target(req)))));
platform.patch('/institutes/:id/status', handle(async (req, res) => ok(res, await directory.changeStatus(target(req), parse(statusChange, req.body), actor(req)))));
platform.get('/institutes/:id/usage', handle(async (req, res) => ok(res, await directory.instituteUsage(target(req)))));
platform.post('/institutes/:id/revoke-sessions', handle(async (req, res) =>
  ok(res, await directory.revokeSessions(target(req), actor(req), parse(z.object({ reason }).strict(), req.body).reason))));
platform.put('/institutes/:id/entitlements/:key', handle(async (req, res) =>
  ok(res, await directory.updateOverride(target(req), req.params.key, parse(override, req.body), actor(req)))));
platform.get('/configuration', handle(async (_req, res) => ok(res, await configuration.readConfiguration())));
platform.put('/configuration', handle(async (req, res) =>
  ok(res, await configuration.writeConfiguration(own(req), actor(req), parse(configurationChange, req.body)))));
platform.get('/analytics', handle(async (req, res) => ok(res, await getAnalytics(parse(range, req.query)))));
platform.get('/analytics.csv', handle(async (req, res) => {
  const report = await getAnalytics(parse(range, req.query));
  res.attachment('diksha-saas-collections.csv').type('text/csv').send(analyticsCsv(report));
}));
platform.get('/audit', handle(async (req, res) => ok(res, await listEvents(mongoose.connection.pool, parse(auditQuery, req.query)))));

function registerWorkspace(router, base, resolveId, manage) {
  router.get(`${base}/branding`, handle(async (req, res) => ok(res, await branding.readBranding(resolveId(req),
    { editor: [ROLES.SUPER_ADMIN, ROLES.INSTITUTE_ADMIN].includes(toCanonicalRole(req.user.role)) }))));
  router.put(`${base}/branding`, manage, handle(async (req, res) => ok(res, await branding.writeBranding(
    resolveId(req), actor(req), parse(brandChange, req.body), toCanonicalRole(req.user.role) === ROLES.SUPER_ADMIN))));
  router.delete(`${base}/branding`, manage, handle(async (req, res) => ok(res, await branding.resetBranding(resolveId(req), actor(req)))));
  router.get(`${base}/domain`, manage, handle(async (req, res) => {
    const targetId = resolveId(req);
    await branding.readBranding(targetId); // Unknown institute must be a 404, never an empty configuration.
    ok(res, { domain: domains.domainView(await domains.getDomain(targetId)), ingressConfigured: Boolean(domains.ingressTarget()) });
  }));
  router.post(`${base}/domain`, manage, handle(async (req, res) => {
    const targetId = resolveId(req);
    await branding.readBranding(targetId);
    ok(res, await domains.requestDomain(targetId, parse(domainChange, req.body).hostname, actor(req)));
  }));
  router.post(`${base}/domain/verify`, manage, handle(async (req, res) => ok(res, await domains.verifyDomain(resolveId(req), actor(req)))));
  router.post(`${base}/domain/renew-challenge`, manage, handle(async (req, res) => ok(res, await domains.renewChallenge(resolveId(req), actor(req)))));
  router.delete(`${base}/domain`, manage, handle(async (req, res) => {
    await domains.removeDomain(resolveId(req), actor(req));
    res.sendStatus(204);
  }));
}

registerWorkspace(platform, '/institutes/:id', target, authorize(ROLES.SUPER_ADMIN));
const workspace = express.Router();
workspace.use(noStore, protect);
registerWorkspace(workspace, '', own, ownerOnly);

const publicBranding = handle(async (req, res) => {
  noStore(req, res, () => {});
  ok(res, req.customDomain?.ready ? await branding.readBranding(req.customDomain.instituteId) : null);
});

const brandingAsset = handle(async (req, res) => {
  noStore(req, res, () => {});
  const file = await branding.readAsset(target(req), req.customDomain);
  res.set('X-Content-Type-Options', 'nosniff');
  if (file.binary_data) return res.type(file.mime_type).send(file.binary_data);
  res.redirect(file.secure_url);
});

module.exports = { platform, workspace, publicBranding, brandingAsset };
