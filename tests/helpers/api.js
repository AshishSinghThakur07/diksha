// tests/helpers/api.js
// Boots the real Express app on an ephemeral port and talks to it over HTTP with Node's fetch.
// Authentication is a genuine signed JWT cookie, exactly what the browser sends.

const { src } = require('./server');

const app = src('app');
const { generateToken } = src('utils/jwt');

const start = () =>
  new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      const baseUrl = `http://127.0.0.1:${port}`;

      /**
       * @param {string} method
       * @param {string} path           e.g. '/api/branches'
       * @param {{ as?: object|null, body?: any, headers?: object, rawBody?: string, cookies?: object }} [options]
       *        as: a User document (signed in as them); null/undefined = anonymous
       */
      const request = async (method, path, { as, body, headers = {}, rawBody, cookies = {} } = {}) => {
        const h = { ...headers };
        const jar = { ...cookies };
        if (as) jar.token = generateToken(String(as._id));
        const cookieHeader = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
        if (cookieHeader) h.Cookie = h.Cookie ? `${h.Cookie}; ${cookieHeader}` : cookieHeader;
        let payload;
        if (rawBody !== undefined) {
          payload = rawBody;
          h['Content-Type'] = 'application/json';
        } else if (body !== undefined) {
          payload = JSON.stringify(body);
          h['Content-Type'] = 'application/json';
        }
        const res = await fetch(`${baseUrl}${path}`, { method, headers: h, body: payload, redirect: 'manual' });
        const text = await res.text();
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
        return { status: res.status, body: json, text, headers: res.headers };
      };

      resolve({
        baseUrl,
        request,
        get: (path, o) => request('GET', path, o),
        post: (path, o) => request('POST', path, o),
        patch: (path, o) => request('PATCH', path, o),
        put: (path, o) => request('PUT', path, o),
        delete: (path, o) => request('DELETE', path, o),
        stop: () => new Promise((done) => server.close(done)),
      });
    });
  });

module.exports = { start };
