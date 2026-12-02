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
  const sql = [];
  const pool = mongoose.connection.pool;
  const query = pool.query;
  pool.query = function(statement, ...args) {
    sql.push(typeof statement === 'string' ? statement : statement.text);
    return query.call(this, statement, ...args);
  };
  const prototype = Object.getPrototypeOf(mongoose.connection.collection('users'));
  const originals = new Map();
  for (const method of ['find', 'findOne', 'countDocuments', 'aggregate', 'distinct', 'insertOne', 'insertMany', 'updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany']) {
    const original = prototype[method];
    originals.set(method, original);
    prototype[method] = function (...args) {
      ops.push({ collection: this.name, method, args });
      return original.apply(this, args);
    };
  }
  try {
    const result = await fn();
    return { ops, sql, result };
  } finally {
    pool.query = query;
    for (const [method, original] of originals) prototype[method] = original;
  }
};

module.exports = { recordQueries };
