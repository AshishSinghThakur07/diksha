const { isIP } = require('node:net');

function integer(env, key, fallback, min, max) {
  const value = env[key] === undefined || env[key] === '' ? fallback : Number(env[key]);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${key} must be an integer from ${min} to ${max}.`);
  return value;
}

function databaseOptions(url, env = process.env) {
  let uri;
  try { uri = new URL(url); } catch { throw new Error('DATABASE_URL must be a PostgreSQL URL.'); }
  if (!['postgres:', 'postgresql:'].includes(uri.protocol) || !uri.hostname || uri.pathname.length < 2) {
    throw new Error('DATABASE_URL must identify a PostgreSQL host and database.');
  }
  if (env.NODE_ENV === 'production') {
    const mode = uri.searchParams.get('sslmode');
    if ((mode && mode !== 'verify-full') || uri.searchParams.has('ssl') ||
        uri.searchParams.has('uselibpqcompat')) throw new Error('PostgreSQL production TLS must verify the hostname and trust chain.');
    if (uri.searchParams.has('sslkey') || uri.searchParams.has('sslcert')) {
      throw new Error('Set database TLS credentials through the deployment provider’s approved trust configuration.');
    }
    uri.searchParams.set('sslmode', 'verify-full');
  }
  return {
    connectionString: uri.toString(),
    max: integer(env, 'PG_POOL_MAX', 10, 2, 100),
    connectionTimeoutMillis: integer(env, 'PG_CONNECT_TIMEOUT_MS', 5000, 250, 60000),
    statement_timeout: integer(env, 'PG_STATEMENT_TIMEOUT_MS', 30000, 1000, 300000),
    lock_timeout: integer(env, 'PG_LOCK_TIMEOUT_MS', 5000, 250, 60000),
    idle_in_transaction_session_timeout: integer(env, 'PG_IDLE_TRANSACTION_TIMEOUT_MS', 30000, 1000, 300000),
  };
}

function proxyAddresses(raw) {
  if (!raw) return false;
  const addresses = raw.split(',').map((address) => address.trim());
  for (const address of addresses) {
    const [host, bits, extra] = address.split('/');
    const version = isIP(host);
    if (!version || extra !== undefined || (bits !== undefined &&
        (!/^\d+$/.test(bits) || Number(bits) < 1 || Number(bits) > (version === 4 ? 32 : 128)))) {
      throw new Error('TRUST_PROXY must contain only explicit proxy IP addresses or CIDR ranges.');
    }
  }
  return addresses;
}

function canonicalOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.origin === value?.replace(/\/$/, '') && !isIP(url.hostname) &&
        url.hostname.includes('.') && !['localhost', 'localhost.localdomain'].includes(url.hostname)) return url.origin;
  } catch { /* An unset or invalid URL is rejected by the caller. */ }
  return null;
}

function validateRuntime(env = process.env) {
  const environment = env.NODE_ENV || 'development';
  if (!['development', 'test', 'production'].includes(environment)) throw new Error('NODE_ENV must be development, test, or production.');
  const port = integer(env, 'PORT', 5000, 1, 65535);
  const trustedProxies = proxyAddresses(env.TRUST_PROXY);
  if (!env.JWT_SECRET) throw new Error('JWT_SECRET is required.');
  if (environment === 'production') {
    if (env.JWT_SECRET.length < 32 || /^\s*(test|demo|example|replace|change|development)[-_]/i.test(env.JWT_SECRET)) {
      throw new Error('JWT_SECRET must be an independently generated production secret of at least 32 characters.');
    }
    if (!canonicalOrigin(env.CLIENT_URL)) throw new Error('CLIENT_URL must be the canonical HTTPS origin in production.');
    if (env.DIKSHA_CUSTOM_DOMAIN_TARGET && !env.DIKSHA_PUBLIC_HOSTS) {
      throw new Error('Configure DIKSHA_PUBLIC_HOSTS before enabling custom domains.');
    }
    const mail = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'];
    if (mail.some((key) => env[key]) && !mail.every((key) => env[key])) {
      throw new Error('Set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM together.');
    }
  }
  databaseOptions(env.DATABASE_URL, env);
  return { port, environment, trustedProxies };
}

module.exports = { validateRuntime, databaseOptions, proxyAddresses, canonicalOrigin, integer };
