const mongoose = require('mongoose');
const { isDeepStrictEqual } = require('node:util');
const Collection = require('mongoose/lib/collection');
const { find, aggregate, update } = require('mingo');

const snake = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
const id = () => new mongoose.Types.ObjectId().toString();
const options = { scriptEnabled: false, useStrictMode: true };

function normalize(value) {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (value instanceof Date || value instanceof RegExp || Buffer.isBuffer(value)) return value;
  if (value._bsontype === 'Binary') return Buffer.from(value.value());
  if (value._bsontype === 'ObjectId') return value.toHexString();
  if (value instanceof mongoose.Document)
    return normalize(value.toObject({ depopulate: true, flattenMaps: true }));
  if (value instanceof Map) return normalize(Object.fromEntries(value));
  if (Array.isArray(value)) return Array.from(value, normalize);
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, normalize(child)]));
}

// Resolve filtered positional paths against the original array before applying the update.
function applyChanges(doc, changes, arrayFilters = []) {
  const modifiers = {};
  for (const [operator, assignments] of Object.entries(changes)) {
    const fields = {};
    for (const [path, value] of Object.entries(assignments)) {
      const match = /^(\w+)\.\$\[(\w+)\]\.(.+)$/.exec(path);
      if (!match) {
        fields[path] = value;
        continue;
      }
      const [, array, alias, child] = match;
      const condition = arrayFilters.find((filter) =>
        Object.keys(filter).some((key) => key.startsWith(alias + '.')),
      );
      if (!condition) throw new Error('Missing array filter for ' + alias);
      for (const [index, item] of (doc[array] || []).entries()) {
        if (find([{ [alias]: item }], condition, {}, options).hasNext())
          fields[array + '.' + index + '.' + child] = value;
      }
    }
    if (Object.keys(fields).length) modifiers[operator] = fields;
  }
  if (Object.keys(modifiers).length) update(doc, modifiers, [], {}, { queryOptions: options });
}

function restoreDates(value, schema) {
  if (!value || !schema) return;
  for (const [path, field] of Object.entries(schema.paths)) {
    if (!Object.hasOwn(value, path) || value[path] === null || value[path] === undefined) continue;
    if (field.instance === 'Date') value[path] = new Date(value[path]);
    else if (field.schema) {
      const children = Array.isArray(value[path]) ? value[path] : [value[path]];
      for (const child of children) restoreDates(child, field.schema);
    }
  }
}

function cursor(load) {
  return {
    toArray: load,
    async *[Symbol.asyncIterator]() {
      yield* await load();
    },
  };
}

class PostgresCollection extends Collection {
  get table() {
    return quote(snake(this.name));
  }

  get fields() {
    if (this.fieldMap) return this.fieldMap;
    const model = Object.values(this.conn.models).find(
      (entry) => entry.collection.name === this.name,
    );
    if (!model) throw new Error('Unknown application table ' + this.name);
    const fields = new Map();
    for (const [path, definition] of Object.entries(model.schema.paths)) {
      const key = path.split('.')[0];
      let column = key === '_id' ? 'id' : snake(key);
      if (this.name === 'users' && key === 'password') column = 'password_hash';
      fields.set(key, {
        column,
        omitNull: definition.defaultValue === undefined,
        schema: definition.schema,
        type: path.includes('.') ? 'Embedded' : definition.instance,
      });
    }
    this.fieldMap = fields;
    return fields;
  }

  decode(row) {
    const doc = {};
    for (const [key, { column, type, omitNull, schema }] of this.fields) {
      if (row[column] === undefined || (omitNull && row[column] === null)) continue;
      if (schema) {
        const items = Array.isArray(row[column]) ? row[column] : [row[column]];
        for (const item of items) restoreDates(item, schema);
      }
      doc[key] = row[column] !== null && type === 'Number' ? Number(row[column]) : row[column];
    }
    if (this.name === 'plan_entitlements' && row.unlimited) doc.limit = null;
    return doc;
  }

  values(doc) {
    const values = Object.entries(doc)
      .filter(([key, value]) => this.fields.has(key) && value !== undefined)
      .map(([key, value]) => {
        const { column, type } = this.fields.get(key);
        const json = ['Array', 'Embedded', 'Mixed'].includes(type);
        return [quote(column), value !== null && json ? JSON.stringify(value) : value];
      });
    if (this.name === 'plan_entitlements')
      values.push(['"unlimited"', doc.type === 'number' && doc.limit === null]);
    return values;
  }

  async indexes() {
    const { rows } = await this.conn.pool.query(
      `
      SELECT idx.relname AS name, i.indisunique AS unique,
             pg_get_expr(i.indpred, i.indrelid) AS predicate,
             array_agg(a.attname::text ORDER BY k.pos) AS columns,
             array_agg(coalesce(i.indoption[k.pos::int - 1] & 1, 0) ORDER BY k.pos) AS descending
        FROM pg_index i
        JOIN pg_class idx ON idx.oid = i.indexrelid
        CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(num, pos)
        LEFT JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.num
       WHERE i.indrelid = to_regclass($1) AND i.indisvalid
       GROUP BY idx.relname, i.indexrelid, i.indisunique, pg_get_expr(i.indpred, i.indrelid)
    `,
      [this.table],
    );
    const properties = new Map(
      [...this.fields].map(([property, field]) => [field.column, property]),
    );
    return rows.map(({ name, unique, predicate, columns, descending }) => ({
      name,
      unique,
      predicate,
      key: Object.fromEntries(
        columns.map((column, index) => [
          properties.get(column) || column,
          descending[index] ? -1 : 1,
        ]),
      ),
    }));
  }

  predicate(filter) {
    const conditions = [],
      values = [];
    let complete = true;
    const bind = (value) => {
      values.push(value);
      return '$' + values.length;
    };
    const scalar = (v) => v instanceof Date || ['string', 'boolean', 'number'].includes(typeof v);
    const operators = {
      $eq: '=',
      $ne: 'IS DISTINCT FROM',
      $gt: '>',
      $gte: '>=',
      $lt: '<',
      $lte: '<=',
    };
    const collect = (query) => {
      for (const [key, value] of Object.entries(query)) {
        if (key === '$and') {
          value.forEach(collect);
          continue;
        }
        const field = this.fields.get(key);
        if (!field || !['String', 'Number', 'Date', 'Boolean', 'ObjectId'].includes(field.type)) {
          complete = false;
          continue;
        }
        const column = quote(field.column);
        if (scalar(value)) conditions.push(column + ' = ' + bind(value));
        else if (value === null) conditions.push(column + ' IS NULL');
        else if (
          value &&
          Object.getPrototypeOf(value) === Object.prototype &&
          Object.keys(value).length
        ) {
          for (const [op, operand] of Object.entries(value)) {
            if (op === '$in' && Array.isArray(operand) && operand.every(scalar)) {
              conditions.push(operand.length ? column + ' = ANY(' + bind(operand) + ')' : 'FALSE');
            } else if (op === '$ne' && operand === null) conditions.push(column + ' IS NOT NULL');
            else if (Object.hasOwn(operators, op) && scalar(operand))
              conditions.push(column + ' ' + operators[op] + ' ' + bind(operand));
            else complete = false;
          }
        } else complete = false;
      }
    };
    collect(filter);
    return { conditions, values, complete };
  }

  async candidates(filter, client = this.conn.pool, search, window = {}) {
    const { conditions, values } = this.predicate(filter);
    if (search !== undefined) {
      values.push(search);
      conditions.push(
        "to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, '')) @@ websearch_to_tsquery('english', $" +
          values.length +
          ')',
      );
    }
    const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
    const sort = Object.entries(window.sort || {}).map(
      ([key, direction]) =>
        quote(this.fields.get(key).column) +
        (direction === -1 ? ' DESC NULLS LAST' : ' ASC NULLS FIRST'),
    );
    let sql = 'SELECT * FROM ' + this.table + where;
    if (sort.length) sql += ' ORDER BY ' + sort.join(', ');
    if (window.limit) {
      values.push(Math.abs(window.limit));
      sql += ' LIMIT $' + values.length;
    }
    if (window.skip) {
      values.push(window.skip);
      sql += ' OFFSET $' + values.length;
    }
    const result = await client.query(sql, values);
    return result.rows.map((row) => this.decode(row));
  }

  async select(filter, settings = {}, client) {
    filter = normalize(filter);
    let search;
    const extractText = (clause) => {
      if (clause.$text) {
        if (!['courses', 'subjects'].includes(this.name))
          throw new Error('No text index on ' + this.name);
        search = clause.$text.$search;
        delete clause.$text;
      }
      if (clause.$and) clause.$and.forEach(extractText);
    };
    extractText(filter);
    const sort = settings.sort instanceof Map ? Object.fromEntries(settings.sort) : settings.sort;
    const native =
      this.predicate(filter).complete &&
      Object.entries(sort || {}).every(
        ([key, dir]) =>
          this.fields.has(key) &&
          [1, -1].includes(dir) &&
          !['Mixed', 'Array', 'Embedded'].includes(this.fields.get(key).type),
      );
    const rows = await this.candidates(filter, client, search, native ? { ...settings, sort } : {});
    let result = find(rows, native ? {} : filter, settings.projection || {}, options);
    if (!native) {
      if (sort) result = result.sort(sort);
      if (settings.skip) result = result.skip(settings.skip);
      if (settings.limit) result = result.limit(Math.abs(settings.limit));
    }
    return result.all();
  }

  find(filter = {}, settings) {
    const options = { ...settings };
    const result = cursor(() => this.select(filter, options));
    result.sort = (sort) => { options.sort = sort; return result; };
    return result;
  }
  async findOne(filter, settings) {
    return (await this.select(filter, { ...settings, limit: 1 }))[0] || null;
  }
  async countDocuments(filter = {}) {
    const { conditions, values, complete } = this.predicate(normalize(filter));
    if (!complete) return (await this.select(filter)).length;
    const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
    const { rows } = await this.conn.pool.query(
      'SELECT count(*) AS n FROM ' + this.table + where,
      values,
    );
    return Number(rows[0].n);
  }
  estimatedDocumentCount() {
    return this.countDocuments();
  }
  async distinct(field, filter = {}) {
    return [...new Set((await this.select(filter)).flatMap((row) => row[field] ?? []))];
  }

  aggregate(stages) {
    return cursor(async () => {
      const pipeline = normalize(stages);
      const group = pipeline.at(-1)?.$group;
      const matches = pipeline.slice(0, -1);
      const groupField =
        typeof group?._id === 'string' &&
        group._id.startsWith('$') &&
        this.fields.get(group._id.slice(1));
      if (
        groupField &&
        Object.keys(group).length === 2 &&
        group.n?.$sum === 1 &&
        matches.every((stage) => stage.$match)
      ) {
        const { conditions, values, complete } = this.predicate({
          $and: matches.map((stage) => stage.$match),
        });
        if (complete) {
          const column = quote(groupField.column);
          const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
          const { rows } = await this.conn.pool.query(
            'SELECT ' +
              column +
              ' AS _id, count(*) AS n FROM ' +
              this.table +
              where +
              ' GROUP BY ' +
              column,
            values,
          );
          return rows.map((row) => ({ _id: row._id, n: Number(row.n) }));
        }
      }
      let rows = await this.candidates(pipeline[0]?.$match || {});
      let pending = [];
      for (const stage of pipeline) {
        if (stage.$unionWith) throw new Error('Cross-collection union is unsupported.');
        if (!stage.$lookup) {
          pending.push(stage);
          continue;
        }
        rows = aggregate(rows, pending, options);
        pending = [];
        const { from, localField, foreignField } = stage.$lookup;
        const source = this.conn.collection(from);
        let filter = {};
        if (
          localField &&
          foreignField &&
          !localField.includes('.') &&
          rows.every((row) => row[localField] !== null && row[localField] !== undefined)
        ) {
          const keys = [...new Set(rows.flatMap((row) => row[localField]))];
          filter = { [foreignField]: { $in: keys } };
        }
        const related = rows.length ? await source.candidates(filter) : [];
        rows = aggregate(rows, [stage], { ...options, collectionResolver: () => related });
      }
      return aggregate(rows, pending, options);
    });
  }

  async insert(doc, client) {
    const data = normalize(doc);
    data._id ||= id();
    const entries = this.values(data);
    const columns = entries.map(([column]) => column).join(', ');
    const parameters = entries.map((_, i) => '$' + (i + 1)).join(', ');
    await client.query(
      'INSERT INTO ' + this.table + ' (' + columns + ') VALUES (' + parameters + ')',
      entries.map(([, v]) => v),
    );
    return data._id;
  }

  async transaction(work) {
    return this.conn.transactionForCollection(this.name, work);
  }
  insertOne(doc) {
    return this.transaction(async (client) => ({
      acknowledged: true,
      insertedId: await this.insert(doc, client),
    }));
  }
  insertMany(docs) {
    return this.transaction(async (client) => {
      const insertedIds = {};
      for (const [i, doc] of docs.entries()) insertedIds[i] = await this.insert(doc, client);
      return { acknowledged: true, insertedCount: docs.length, insertedIds };
    });
  }

  async bulkWrite(operations) {
    return this.transaction(async () => {
      let matchedCount = 0,
        modifiedCount = 0,
        upsertedCount = 0;
      for (const operation of operations) {
        if (!operation.updateOne) throw new Error('Unsupported PostgreSQL bulk operation');
        const { filter, update: changes, upsert } = operation.updateOne;
        const result = await this.updateOne(filter, changes, { upsert });
        matchedCount += result.matchedCount;
        modifiedCount += result.modifiedCount;
        upsertedCount += result.upsertedCount;
      }
      return { acknowledged: true, matchedCount, modifiedCount, upsertedCount };
    });
  }

  async modify(filter, modifier, settings = {}, mode = 'one') {
    return this.transaction(async (client) => {
      const rows = await this.select(
        filter,
        { sort: settings.sort, limit: mode === 'many' ? 0 : 1 },
        client,
      );
      const changes = normalize(modifier);
      const onInsert = changes.$setOnInsert || {};
      delete changes.$setOnInsert;
      let previous = null,
        current = null,
        upsertedId = null,
        modifiedCount = 0;
      for (const doc of rows) {
        previous = structuredClone(doc);
        applyChanges(doc, changes, normalize(settings.arrayFilters));
        current = doc;
        if (isDeepStrictEqual(previous, doc)) continue;
        const fields = this.values(doc).filter(([column]) => column !== '"id"');
        const assigns = fields.map(([column], i) => column + ' = $' + (i + 1));
        for (const key of Object.keys(previous)) {
          if (!(key in doc) && this.fields.has(key))
            assigns.push(quote(this.fields.get(key).column) + ' = NULL');
        }
        if (assigns.length)
          await client.query(
            'UPDATE ' +
              this.table +
              ' SET ' +
              assigns.join(', ') +
              ' WHERE id = $' +
              (fields.length + 1),
            [...fields.map(([, v]) => v), doc._id],
          );
        modifiedCount++;
      }
      if (!rows.length && settings.upsert) {
        const doc = {};
        const copyEqualities = (part) => {
          for (const [key, value] of Object.entries(part)) {
            if (key === '$and') value.forEach(copyEqualities);
            else if (!key.startsWith('$') && (value === null || typeof value !== 'object'))
              doc[key] = value;
          }
        };
        copyEqualities(normalize(filter));
        Object.assign(doc, onInsert);
        applyChanges(doc, changes, normalize(settings.arrayFilters));
        upsertedId = await this.insert(doc, client);
        current = { ...doc, _id: upsertedId };
      }
      if (mode === 'find') {
        const result = settings.returnDocument === 'after' ? current : previous;
        const value =
          result && settings.projection
            ? find([result], {}, settings.projection, options).next()
            : result;
        return settings.includeResultMetadata ? { value } : value;
      }
      return {
        acknowledged: true,
        matchedCount: rows.length,
        modifiedCount,
        upsertedCount: upsertedId ? 1 : 0,
        upsertedId,
      };
    });
  }
  updateOne(f, m, s) {
    return this.modify(f, m, s);
  }
  updateMany(f, m, s) {
    return this.modify(f, m, s, 'many');
  }
  findOneAndUpdate(f, m, s) {
    return this.modify(f, m, s, 'find');
  }

  async remove(filter, many, returnDoc = false, settings = {}) {
    return this.transaction(async (client) => {
      const rows = await this.select(filter, { sort: settings.sort, limit: many ? 0 : 1 }, client);
      if (rows.length)
        await client.query('DELETE FROM ' + this.table + ' WHERE id = ANY($1::text[])', [
          rows.map((row) => row._id),
        ]);
      if (!returnDoc) return { acknowledged: true, deletedCount: rows.length };
      const value =
        rows.length && settings.projection
          ? find(rows, {}, settings.projection, options).next()
          : rows[0] || null;
      return settings.includeResultMetadata ? { value } : value;
    });
  }
  deleteOne(f) {
    return this.remove(f, false);
  }
  deleteMany(f = {}) {
    return this.remove(f, true);
  }
  findOneAndDelete(f, settings) {
    return this.remove(f, false, true, settings);
  }
}

module.exports = PostgresCollection;
