require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

module.exports = async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
  });
  const sql = fs
    .readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8')
    .replace(/civic_db/g, 'civic_test');
  await conn.query('DROP DATABASE IF EXISTS civic_test');
  await conn.query(sql);
  await conn.end();
};