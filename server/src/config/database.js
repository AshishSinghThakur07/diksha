// server/src/config/database.js
// MongoDB Atlas connection using Mongoose
// Reads MONGODB_URI from environment variables — never hardcoded

const mongoose = require('mongoose');

// Connection options for production-grade reliability
const MONGOOSE_OPTIONS = {
  // Auto-index in development only
  autoIndex: process.env.NODE_ENV !== 'production',
};

/**
 * Connect to MongoDB Atlas
 * Exits process on failure — server cannot run without a database.
 */
const connectDB = async () => {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    console.error('[DB] MONGODB_URI is not defined in environment variables.');
    process.exit(1);
  }

  try {
    const conn = await mongoose.connect(uri, MONGOOSE_OPTIONS);

    const { host, port, name } = conn.connection;
    console.log(`[DB] Connected → ${host}:${port || 'Atlas'}/${name}`);

    // Connection event listeners
    mongoose.connection.on('disconnected', () => {
      console.warn('[DB] Mongoose disconnected from MongoDB.');
    });

    mongoose.connection.on('reconnected', () => {
      console.info('[DB] Mongoose reconnected to MongoDB.');
    });

    mongoose.connection.on('error', (err) => {
      console.error('[DB] Mongoose connection error:', err.message);
    });

  } catch (error) {
    console.error('[DB] MongoDB connection failed:', error.message);
    process.exit(1);
  }
};

/**
 * Gracefully disconnect from MongoDB
 * Called during server shutdown (SIGTERM / SIGINT)
 */
const disconnectDB = async () => {
  try {
    await mongoose.connection.close();
    console.log('[DB] MongoDB connection closed gracefully.');
  } catch (error) {
    console.error('[DB] Error closing MongoDB connection:', error.message);
  }
};

module.exports = { connectDB, disconnectDB };
