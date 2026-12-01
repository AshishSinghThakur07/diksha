const mongoose = require('mongoose');
const Connection = require('../database/postgres-connection');
const Collection = require('../database/postgres-collection');

mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);
mongoose.setDriver({ Connection, Collection });

const connectDB = (url = process.env.DATABASE_URL, schema = 'public') =>
  mongoose.connection.openDatabase(url, schema);
const disconnectDB = () => mongoose.connection.close();

module.exports = { connectDB, disconnectDB };
