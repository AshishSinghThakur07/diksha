// tests/helpers/server.js
// Resolves modules from the server project, so tests in the root tests/ folder
// share ONE copy of mongoose with the application code.

const path = require('path');
const { createRequire } = require('module');

const serverDir = path.resolve(__dirname, '../../server');
const serverRequire = createRequire(path.join(serverDir, 'package.json'));

/** require() a file under server/src, e.g. src('models/Branch') */
const src = (relative) => serverRequire(path.join(serverDir, 'src', relative));

module.exports = { serverDir, serverRequire, src };
