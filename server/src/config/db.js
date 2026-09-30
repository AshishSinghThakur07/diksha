// server/src/config/db.js
// Backward-compatibility re-export — use database.js going forward

const { connectDB, disconnectDB } = require('./database');
module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.disconnectDB = disconnectDB;
