// tests/helpers/queryLog.js
// Records every database operation Mongoose issues while a function runs, so a test can assert on HOW MANY queries a feature makes
// (the N+1 guard) and WHAT they look like (bounded, tenant-scoped) — not just on what it returns.
//
//   const { ops, result } = await recordQueries(() => service.getInstituteDashboard(access));
//   ops → [{ collection: 'branches', method: 'aggregate', args: [...] }, …]

const { mongoose } = require('./db');

/**
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<{ ops: Array<{ collection: string, method: string, args: any[] }>, result: T }>}
 */
const recordQueries = async (fn) => {
  const ops = [];
  mongoose.set('debug', (collection, method, ...args) => {
    ops.push({ collection, method, args });
  });
  try {
    const result = await fn();
    return { ops, result };
  } finally {
    mongoose.set('debug', false);
  }
};

module.exports = { recordQueries };
