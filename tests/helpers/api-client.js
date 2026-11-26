// tests/helpers/api-client.js
// Runs the REAL Express app on an ephemeral port and talks to it over HTTP (global fetch), so tests
// exercise routing, cookies, middleware and the error handler — not just controller functions.
//
//   const app = await startApp();               // in before()
//   const call = app.client;                    // call('POST', '/api/auth/login', { body })
//   await app.close();                          // in after()
//
// Fixtures authenticate with a signed JWT instead of logging in (no bcrypt cost):
//   call('GET', '/api/auth/me', { cookie: authCookie(user) })

const http = require('http');
const { src } = require('./server');

/** Pull the `token=<jwt>` pair out of a list of Set-Cookie headers ('' if absent or cleared). */
const sessionCookie = (setCookie) => {
  const header = setCookie.find((c) => c.startsWith('token='));
  if (!header) return '';
  return header.split(';')[0] === 'token=' ? '' : header.split(';')[0];
};

const createHttpClient = (baseUrl) => async (method, path, { body, cookie, token } = {}) => {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON body */
  }
  const setCookie = res.headers.getSetCookie();
  return { status: res.status, body: json, setCookie, cookie: sessionCookie(setCookie) };
};

const startApp = async () => {
  const app = src('app');
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return {
    baseUrl,
    client: createHttpClient(baseUrl),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
};

/** Cookie header that authenticates as `user`, exactly as the server would have set it on login. */
const authCookie = (user) => {
  const { generateToken } = src('utils/jwt');
  return `token=${generateToken(user._id.toString())}`;
};

module.exports = { startApp, createHttpClient, authCookie, sessionCookie };
