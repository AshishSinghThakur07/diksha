const mongoose = require('mongoose');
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
  if (Array.isArray(value)) return value.map(normalize);
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, normalize(child)]));
}

function cursor(load) {
  return { toArray: load, async *[Symbol.asyncIterator]() { yield* await load(); } };
}

class PostgresCollection extends Collection {
  get table() { return quote(snake(this.name)); }

  get fields() {
    if (this.fieldMap) return this.fieldMap;
    const model = Object.values(this.conn.models).find((entry) => entry.collection.name === this.name);
    if (!model) throw new Error('Unknown application table ' + this.name);
    const fields = new Map();
    for (const [path, definition] of Object.entries(model.schema.paths)) {
      const key = path.split('.')[0];
      let column = key === '_id' ? 'id' : snake(key);
      if (this.name === 'users' && key === 'password') column = 'password_hash';
      fields.set(key, { column, omitNull: definition.defaultValue === undefined, type: path.includes('.') ? 'Embedded' : definition.instance });
    }
    this.fieldMap = fields;
    return fields;
  }

  decode(row) {
    const doc = {};
    for (const [key, {column, type, omitNull}] of this.fields) {
      if (row[column] === undefined || (omitNull && row[column] === null)) continue;
      doc[key] = row[column] !== null && type === 'Number' ? Number(row[column]) : row[column];
    }
    return doc;
  }

  values(doc) {
    return Object.entries(doc).filter(([key, value]) => this.fields.has(key) && value !== undefined)
      .map(([key, value]) => {
        const { column, type } = this.fields.get(key);
        const json = ['Array', 'Embedded', 'Mixed'].includes(type);
        return [quote(column), value !== null && json ? JSON.stringify(value) : value];
      });
  }

  async candidates(filter, client = this.conn.pool) {
    const conditions = [], values = [];
    const collect = (query) => {
      for (const [key, value] of Object.entries(query)) {
        if (key === '$and') { value.forEach(collect); continue; }
        if (value === null || value === undefined || typeof value === 'object' || !this.fields.has(key)) continue;
        const { column, type } = this.fields.get(key);
        if (['Array','Embedded','Mixed'].includes(type)) continue;
        values.push(value);
        conditions.push(quote(column) + ' = $' + values.length);
      }
    };
    collect(filter);
    const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
    const result = await client.query('SELECT * FROM ' + this.table + where, values);
    return result.rows.map((row) => this.decode(row));
  }

  async select(filter, settings = {}, client) {
    filter = normalize(filter);
    const rows = await this.candidates(filter, client);
    let result = find(rows, filter, settings.projection || {}, options);
    if (settings.sort) result = result.sort(Object.fromEntries(settings.sort instanceof Map ? settings.sort : Object.entries(settings.sort)));
    if (settings.skip) result = result.skip(settings.skip);
    if (settings.limit) result = result.limit(Math.abs(settings.limit));
    return result.all();
  }

  find(filter = {}, settings) { return cursor(() => this.select(filter, settings)); }
  async findOne(filter, settings) { return (await this.select(filter, { ...settings, limit: 1 }))[0] || null; }
  async countDocuments(filter = {}) { return (await this.select(filter)).length; }
  estimatedDocumentCount() { return this.countDocuments(); }
  async distinct(field, filter = {}) {
    return [...new Set((await this.select(filter)).flatMap((row) => row[field] ?? []))];
  }

  aggregate(stages) {
    return cursor(async () => {
      const pipeline = normalize(stages);
      const sources = new Map();
      for (const stage of pipeline) {
        if (stage.$lookup) {
          const name = stage.$lookup.from;
          sources.set(name, await this.conn.collection(name).candidates({}));
        }
      }
      return aggregate(await this.candidates(pipeline[0]?.$match || {}), pipeline,
        { ...options, collectionResolver: (name) => sources.get(name) });
    });
  }

  async insert(doc, client) {
    const data = normalize(doc);
    data._id ||= id();
    const entries = this.values(data);
    const columns = entries.map(([column]) => column).join(', ');
    const parameters = entries.map((_, i) => '$' + (i + 1)).join(', ');
    await client.query('INSERT INTO ' + this.table + ' (' + columns + ') VALUES (' + parameters + ')', entries.map(([,v]) => v));
    return data._id;
  }

  async transaction(work) {
    return this.conn.transactionForCollection(this.name, work);
  }
  insertOne(doc) {
    return this.transaction(async (client) => ({ acknowledged: true, insertedId: await this.insert(doc, client) }));
  }
  insertMany(docs) {
    return this.transaction(async (client) => {
      const insertedIds = {};
      for (const [i, doc] of docs.entries()) insertedIds[i] = await this.insert(doc, client);
      return {acknowledged: true, insertedCount: docs.length, insertedIds};
    });
  }

  async bulkWrite(operations) {
    return this.transaction(async () => {
      let matchedCount = 0, modifiedCount = 0, upsertedCount = 0;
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
      const rows = await this.select(filter, {sort:settings.sort, limit: mode === 'many' ? 0 : 1}, client);
      const changes = normalize(modifier);
      const onInsert = changes.$setOnInsert || {};
      delete changes.$setOnInsert;
      let previous = null, current = null, upsertedId = null, modifiedCount = 0;
      for (const doc of rows) {
        previous = structuredClone(doc);
        if (Object.keys(changes).length) update(doc, changes, settings.arrayFilters, {}, options);
        current = doc;
        const fields = this.values(doc).filter(([column]) => column !== '"id"');
        const assigns = fields.map(([column],i) => column+' = $'+(i+1));
        for (const key of Object.keys(previous)) {
          if (!(key in doc) && this.fields.has(key)) assigns.push(quote(this.fields.get(key).column)+' = NULL');
        }
        if (assigns.length) await client.query('UPDATE '+this.table+' SET '+assigns.join(', ')+' WHERE id = $'+(fields.length+1), [...fields.map(([,v])=>v),doc._id]);
        modifiedCount++;
      }
      if (!rows.length && settings.upsert) {
        const doc = Object.fromEntries(Object.entries(normalize(filter)).filter(([k,v]) => !k.startsWith('$') && typeof v !== 'object'));
        Object.assign(doc, onInsert);
        if (Object.keys(changes).length) update(doc, changes, settings.arrayFilters, {}, options);
        upsertedId = await this.insert(doc, client);
        current = {...doc, _id:upsertedId};
      }
      if (mode === 'find') {
        const value = settings.returnDocument === 'after' ? current : previous;
        return settings.includeResultMetadata ? {value} : value;
      }
      return {acknowledged:true, matchedCount:rows.length, modifiedCount, upsertedCount:upsertedId ? 1 : 0, upsertedId};
    });
  }
  updateOne(f,m,s) { return this.modify(f,m,s); }
  updateMany(f,m,s) { return this.modify(f,m,s,'many'); }
  findOneAndUpdate(f,m,s) { return this.modify(f,m,s,'find'); }

  async remove(filter, many, returnDoc = false) {
    return this.transaction(async (client) => {
      const rows = await this.select(filter, {limit: many ? 0 : 1}, client);
      if (rows.length) await client.query('DELETE FROM '+this.table+' WHERE id = ANY($1::text[])', [rows.map((row)=>row._id)]);
      return returnDoc ? rows[0] || null : {acknowledged:true, deletedCount:rows.length};
    });
  }
  deleteOne(f) { return this.remove(f,false); }
  deleteMany(f = {}) { return this.remove(f,true); }
  findOneAndDelete(f) { return this.remove(f,false,true); }
}

module.exports = PostgresCollection;
