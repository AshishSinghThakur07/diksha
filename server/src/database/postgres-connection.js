const { AsyncLocalStorage } = require('node:async_hooks');
const mongoose = require('mongoose');
const { Pool } = require('pg');
const { migrate, verifyApplied } = require('../../scripts/postgres-migrate');
const { databaseOptions } = require('../config/runtime');
const { event } = require('../utils/operationalLog');

class PostgresConnection extends mongoose.Connection {
  constructor(base) {
    super(base);
    this.sessions = new AsyncLocalStorage();
  }

  get pool() {
    return this.sessions.getStore() || this.connectionPool;
  }

  get inTransaction() {
    return Boolean(this.sessions.getStore());
  }

  async openDatabase(connectionString, schema = 'public') {
    if (!connectionString) throw new Error('DATABASE_URL must identify a PostgreSQL database');
    if (!/^[a-z][a-z0-9_]*$/.test(schema)) throw new Error('Invalid PostgreSQL schema');
    this.schema = schema;
    this.connectionPool = new Pool({
      ...databaseOptions(connectionString),
      allowExitOnIdle: process.env.NODE_ENV === 'test',
      options: '-c search_path=' + schema,
    });
    this.connectionPool.on('error', (error) => event('error', 'postgres.idle_error', { code: error.code || 'UNKNOWN' }));
    let client;
    try {
      client = await this.connectionPool.connect();
      if (process.env.NODE_ENV === 'production') {
        await verifyApplied(client);
      } else {
        if (schema !== 'public') await client.query('CREATE SCHEMA IF NOT EXISTS "' + schema + '"');
        await migrate({ query: client.query.bind(client), exec: client.query.bind(client) });
      }
      this.onOpen();
    } catch (error) {
      client?.release();
      await this.connectionPool.end();
      throw error;
    }
    client.release();
    return this;
  }

  async runTransaction(work, { repeatableRead = false } = {}) {
    const active = this.sessions.getStore();
    if (active) return work(active);
    const client = await this.connectionPool.connect();
    try {
      await client.query(repeatableRead ? 'BEGIN ISOLATION LEVEL REPEATABLE READ' : 'BEGIN');
      const result = await this.sessions.run(client, () => work(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      if (error.code === '23505') {
        const fields = error.detail?.match(/^Key \(([^)]+)\)/)?.[1].split(', ') || [];
        error.code = 11000;
        error.keyPattern = Object.fromEntries(
          fields.map((field) => [field.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), 1]),
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  transactionForCollection(name, work) {
    return this.runTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [this.schema + '.' + name]);
      return work(client);
    });
  }

  async doClose() {
    await this.connectionPool?.end();
  }
}

module.exports = PostgresConnection;
