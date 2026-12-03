const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const dist = path.resolve(__dirname, '../client/dist');
const map = JSON.parse(fs.readFileSync(path.join(dist, '.vite/manifest.json'), 'utf8'));
const entry = Object.keys(map).find((key) => map[key].isEntry && key.endsWith('index.html'));
assert.ok(entry, 'The Vite manifest must include the public application entry.');

const files = new Set();
function traverse(key) {
  const chunk = map[key];
  assert.ok(chunk, `Missing Vite manifest entry ${key}`);
  if (files.has(chunk.file)) return;
  files.add(chunk.file);
  for (const imported of chunk.imports || []) traverse(imported);
}
traverse(entry);

let compressed = 0;
for (const file of files) {
  if (file.endsWith('.js')) compressed += zlib.gzipSync(fs.readFileSync(path.join(dist, file))).length;
}
assert.ok(compressed <= 300 * 1024, `Landing JavaScript is ${compressed} bytes gzip, over the 300 KiB budget.`);

const manifest = JSON.parse(fs.readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.start_url, '/');
for (const icon of manifest.icons) {
  const image = fs.readFileSync(path.join(dist, icon.src.replace(/^\//, '')));
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(`${image.readUInt32BE(16)}x${image.readUInt32BE(20)}`, icon.sizes);
}
assert.ok(manifest.icons.some(({ purpose }) => purpose === 'maskable'));
assert.ok(fs.existsSync(path.join(dist, 'sw.js')));
console.log(`Landing JavaScript: ${compressed} bytes gzip across ${files.size} static chunks. Install assets verified.`);
