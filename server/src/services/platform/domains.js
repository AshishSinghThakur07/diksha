const { Resolver } = require('node:dns').promises;
const tls = require('node:tls');
const { domainToASCII } = require('node:url');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const AppError = require('../../utils/AppError');
const { logEvent } = require('./audit');
const { readConfiguration } = require('./configuration');

const resolver = new Resolver({ timeout: 2000, tries: 2 });

function normalizeHostname(input) {
  if (typeof input !== 'string' || !/^[\p{L}\p{N}.-]+$/u.test(input.trim())) return null;
  const hostname = domainToASCII(input.trim().toLowerCase().replace(/\.$/, ''));
  const labels = hostname.split('.');
  if (hostname.length > 237 || labels.length < 2 || !/[a-z]/.test(labels.at(-1)) ||
    !labels.every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) return null;
  return hostname;
}

const ingressTarget = () => normalizeHostname(process.env.DIKSHA_CUSTOM_DOMAIN_TARGET);
function centralHosts() {
  const configured = (process.env.DIKSHA_PUBLIC_HOSTS || '').split(',').map(normalizeHostname).filter(Boolean);
  try {
    const clientHost = normalizeHostname(new URL(process.env.CLIENT_URL).hostname);
    if (clientHost) configured.push(clientHost);
  } catch { /* optional */ }
  return configured;
}
const proofName = (host) => `_diksha-verification.${host}`;
const proofValue = (token) => `diksha-verification=${token}`;

const network = {
  async txt(name) { return resolver.resolveTxt(name); },
  async cname(name) { return resolver.resolveCname(name); },
  certificate(hostname, target) {
    // Only the configured ingress is dialed. A tenant-controlled A/AAAA record is never used as a destination.
    return new Promise((resolve) => {
      const socket = tls.connect({ host: target, port: 443, servername: hostname, rejectUnauthorized: true,
        checkServerIdentity: (_name, cert) => tls.checkServerIdentity(hostname, cert) });
      const timer = setTimeout(() => { socket.destroy(); resolve(null); }, 5000);
      socket.once('secureConnect', () => {
        clearTimeout(timer);
        const expires = new Date(socket.getPeerCertificate()?.valid_to);
        resolve(socket.authorized && expires > new Date() ? expires : null);
        socket.destroy();
      });
      socket.once('error', () => { clearTimeout(timer); resolve(null); });
      socket.once('close', () => { clearTimeout(timer); resolve(null); });
    });
  },
};

function isReady(row, now = Date.now()) {
  return row?.status === 'ready' && new Date(row.last_checked_at).getTime() > now - 48 * 60 * 60 * 1000 &&
    new Date(row.expires_cert_at).getTime() > now;
}

function domainView(row) {
  return row ? {
    hostname: row.hostname, status: row.status === 'ready' && !isReady(row) ? 'recheck_required' : row.status,
    challengeExpiresAt: row.challenge_expires_at, challengeExpired: !row.dns_verified_at && new Date(row.challenge_expires_at) <= new Date(),
    lastCheckedAt: row.last_checked_at, certificateExpiresAt: row.expires_cert_at,
    txtHost: proofName(row.hostname), txtValue: proofValue(row.challenge), cnameTarget: ingressTarget(),
  } : null;
}

async function getDomain(instituteId) {
  const { rows: [domain] } = await mongoose.connection.pool.query('SELECT * FROM institute_domains WHERE institute_id = $1', [instituteId]);
  return domain;
}

async function requestDomain(id, input, actor) {
  const hostname = normalizeHostname(input);
  const configured = centralHosts();
  if (!hostname || hostname.split('.').length < 3 || /\.(local|localhost|internal|test|invalid|example|onion)$/.test(hostname) ||
    hostname === ingressTarget() || configured.includes(hostname)) throw AppError.badRequest('Enter a custom public subdomain, such as learn.yourschool.in.');
  return mongoose.connection.runTransaction(async (client) => {
    const { domainChallengeHours } = await readConfiguration();
    const { rows: [row] } = await client.query(`INSERT INTO institute_domains (institute_id, hostname, challenge, challenge_expires_at)
      VALUES ($1,$2,$3,now() + $4 * interval '1 hour') ON CONFLICT (institute_id) DO NOTHING RETURNING *`,
    [id, hostname, randomBytes(24).toString('hex'), domainChallengeHours]);
    if (!row) {
      const previous = await getDomain(id);
      if (previous?.hostname === hostname) return domainView(previous);
      throw AppError.conflict('Remove the current custom domain before registering a different one.');
    }
    await logEvent(client, id, actor, 'domain.requested', { hostname });
    return domainView(row);
  });
}

function renewChallenge(id, actor) {
  return mongoose.connection.runTransaction(async (client) => {
    const { domainChallengeHours } = await readConfiguration();
    const { rows: [row] } = await client.query(`UPDATE institute_domains SET challenge = $2,
      challenge_expires_at = now() + $3 * interval '1 hour', last_checked_at = NULL WHERE institute_id = $1
      AND dns_verified_at IS NULL AND challenge_expires_at <= now() RETURNING *`,
    [id, randomBytes(24).toString('hex'), domainChallengeHours]);
    if (!row) throw AppError.conflict('A DNS challenge can be renewed after it expires.');
    await logEvent(client, id, actor, 'domain.challenge_renewed', { hostname: row.hostname });
    return domainView(row);
  });
}

async function runCheck(row) {
  const target = ingressTarget();
  const [txt, cnames] = await Promise.allSettled([network.txt(proofName(row.hostname)), network.cname(row.hostname)]);
  if (txt.status === 'rejected' && !['ENODATA', 'ENOTFOUND', 'NXDOMAIN'].includes(txt.reason?.code)) {
    throw new AppError(503, 'DNS lookup is temporarily unavailable. Try again shortly.');
  }
  if (txt.status !== 'fulfilled' || !txt.value.some((record) => record.join('') === proofValue(row.challenge))) return { status: 'awaiting_dns', expires: null };
  if (!target || cnames.status !== 'fulfilled' || !cnames.value.map(normalizeHostname).includes(target)) return { status: 'awaiting_routing', expires: null };
  const expires = await network.certificate(row.hostname, target);
  return { status: expires ? 'ready' : 'awaiting_tls', expires };
}

async function verifyDomain(id, actor) {
  const row = await getDomain(id);
  if (!row) throw AppError.notFound('No custom domain is registered.');
  if (row.last_checked_at && Date.now() - new Date(row.last_checked_at).getTime() < 15000) {
    throw new AppError(429, 'Wait 15 seconds between verification checks.');
  }
  const started = new Date();
  if (!row.dns_verified_at && new Date(row.challenge_expires_at) <= started) {
    throw AppError.conflict('This DNS challenge expired. Renew the challenge and replace your TXT record.');
  }
  const { status, expires } = await runCheck(row);
  return mongoose.connection.runTransaction(async (client) => {
    const { rows: [updated] } = await client.query(`UPDATE institute_domains SET status = $3, expires_cert_at = $4,
      last_checked_at = $5, dns_verified_at = CASE WHEN $3 = 'awaiting_dns' THEN NULL ELSE COALESCE(dns_verified_at, $5) END
      WHERE institute_id = $1 AND challenge = $2 AND (dns_verified_at IS NOT NULL OR challenge_expires_at > clock_timestamp())
      AND (last_checked_at IS NULL OR last_checked_at < $5) RETURNING *`,
    [id, row.challenge, status, expires, started]);
    if (!updated) throw AppError.conflict('The custom domain changed during verification.');
    if (actor || row.status !== status) await logEvent(client, id, actor, 'domain.checked', { hostname: row.hostname, status });
    return domainView(updated);
  }).catch((error) => {
    if (error.code === 11000) throw AppError.conflict('Another institute has already verified that hostname.');
    throw error;
  });
}

function removeDomain(id, actor) {
  return mongoose.connection.runTransaction(async (client) => {
    const { rows: [removed] } = await client.query('DELETE FROM institute_domains WHERE institute_id = $1 RETURNING hostname', [id]);
    if (removed) await logEvent(client, id, actor, 'domain.removed', removed);
  });
}

async function resolveRequestDomain(req) {
  if (!ingressTarget()) return null;
  const raw = req.get('host');
  if (typeof raw !== 'string') return null;
  const host = normalizeHostname(raw.replace(/:\d+$/, ''));
  const central = centralHosts();
  const restrictUnknownHosts = process.env.NODE_ENV === 'production' || central.length > 0;
  if (!host) return process.env.NODE_ENV === 'production' ? { ready: false } : null;
  if (central.includes(host)) return null;
  const { rows: [row] } = await mongoose.connection.pool.query(`SELECT d.institute_id, d.status, d.last_checked_at, d.expires_cert_at,
    i.status AS institute_status FROM institute_domains d JOIN institutes i ON i.id = d.institute_id
    WHERE d.hostname = $1 AND d.dns_verified_at IS NOT NULL`, [host]);
  if (row) return { hostname: host, instituteId: row.institute_id, ready: isReady(row) && row.institute_status === 'active' };
  return restrictUnknownHosts ? { ready: false } : null;
}

function startDomainChecks() {
  if (!ingressTarget() || process.env.NODE_ENV === 'test') return () => {};
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const { rows } = await mongoose.connection.pool.query(`SELECT institute_id FROM institute_domains
        WHERE dns_verified_at IS NOT NULL AND last_checked_at < now() - interval '12 hours' ORDER BY last_checked_at LIMIT 24`);
      for (const { institute_id: id } of rows) await verifyDomain(id, null).catch(() => {});
    } catch (error) {
      console.error('[domains] Scheduled verification unavailable:', error.code || error.name);
    } finally { running = false; }
  }, 15 * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { requestDomain, verifyDomain, renewChallenge, removeDomain, resolveRequestDomain, domainView, getDomain, ingressTarget, startDomainChecks, network };
