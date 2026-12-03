const express = require('express');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { canonicalOrigin } = require('./runtime');

const policy = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
  "img-src 'self' data: blob: https:", "connect-src 'self' https://api.cloudinary.com https://res.cloudinary.com",
  "frame-src 'self' blob: https://res.cloudinary.com https://www.youtube-nocookie.com https://player.vimeo.com",
  "media-src 'self' blob: https://res.cloudinary.com", "worker-src 'self' blob:", "object-src 'none'",
  "base-uri 'self'", "frame-ancestors 'self'", "form-action 'self'",
].join('; ');

function mountClient(app) {
  const root = path.resolve(__dirname, '../../../client/dist');
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  const origin = canonicalOrigin(process.env.CLIENT_URL);
  const primaryHostname = origin ? new URL(origin).host : null;
  const publicPaths = new Set(['/', '/support']);
  const canonicalHost = (req) => primaryHostname && req.get('Host')?.toLowerCase() === primaryHostname;

  app.get('/robots.txt', (req, res) => {
    res.type('text/plain').set('Cache-Control', 'no-cache').send(
      canonicalHost(req)
        ? `User-agent: *\nAllow: /$\nAllow: /support$\nAllow: /assets/\nAllow: /appearance.js\nDisallow: /\nSitemap: ${origin}/sitemap.xml\n`
        : 'User-agent: *\nDisallow: /\n');
  });
  app.get('/sitemap.xml', (req, res) => {
    if (!canonicalHost(req)) return res.sendStatus(404);
    const locations = Array.from(publicPaths, (route) => `<url><loc>${origin}${route}</loc></url>`).join('');
    res.type('application/xml').set('Cache-Control', 'no-cache')
      .send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locations}</urlset>`);
  });
  app.use((req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();
    res.set('Content-Security-Policy', policy);
    next();
  });
  app.use('/assets', express.static(path.join(root, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false, index: false }));
  app.use(express.static(root, { index: false, redirect: false, setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));
  app.get('*', (req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/') || path.extname(req.path) || !req.accepts('html')) return next();
    const indexable = canonicalHost(req) && publicPaths.has(req.path);
    const seo = indexable ? `<link rel="canonical" href="${origin}${req.path}" />\n<meta property="og:url" content="${origin}${req.path}" />` : '';
    if (!indexable) res.set('X-Robots-Tag', 'noindex, nofollow');
    res.type('html').set('Cache-Control', 'no-cache').send(html.replace('<!-- diksha-canonical -->', seo));
  });
}

module.exports = { mountClient };
