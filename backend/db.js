const mysql = require('mysql2/promise');
const config = require('./db-config');

module.exports = mysql.createPool({
  ...config,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
});