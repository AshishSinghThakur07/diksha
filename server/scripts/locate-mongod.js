// server/scripts/locate-mongod.js
// Finds a locally installed `mongod` so the test runner does not have to download a ~700 MB binary.
// Honours MONGOMS_SYSTEM_BINARY if already set. Returns null when nothing is found
// (mongodb-memory-server then falls back to downloading its own binary on first use).

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const newestWindowsInstall = () => {
  const root = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'MongoDB', 'Server');
  if (!fs.existsSync(root)) return null;
  const versions = fs
    .readdirSync(root)
    .filter((v) => fs.existsSync(path.join(root, v, 'bin', 'mongod.exe')))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  return versions.length ? path.join(root, versions[0], 'bin', 'mongod.exe') : null;
};

const onPath = () => {
  try {
    const finder = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(finder, ['mongod'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split(/\r?\n/)[0];
    return out && fs.existsSync(out) ? out : null;
  } catch {
    return null;
  }
};

const locateMongod = () => {
  if (process.env.MONGOMS_SYSTEM_BINARY && fs.existsSync(process.env.MONGOMS_SYSTEM_BINARY)) {
    return process.env.MONGOMS_SYSTEM_BINARY;
  }
  return onPath() || (process.platform === 'win32' ? newestWindowsInstall() : null);
};

/** Sets MONGOMS_SYSTEM_BINARY (and silences the version-mismatch check) when a local mongod exists. */
const useLocalMongodIfAvailable = () => {
  const binary = locateMongod();
  if (binary) {
    process.env.MONGOMS_SYSTEM_BINARY = binary;
    process.env.MONGOMS_SYSTEM_BINARY_VERSION_CHECK = process.env.MONGOMS_SYSTEM_BINARY_VERSION_CHECK || 'false';
  }
  return binary;
};

module.exports = { locateMongod, useLocalMongodIfAvailable };
