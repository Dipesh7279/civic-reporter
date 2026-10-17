const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const dbConfig = require('../db-config');

module.exports = async () => {
  if (!['localhost', '127.0.0.1'].includes(dbConfig.host)) {
  throw new Error(`Refusing to run tests against non-local database: ${dbConfig.host}`);
}
  const conn = await mysql.createConnection({
    ...dbConfig,
    multipleStatements: true,
  });
  const sql = fs
    .readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8')
    .replace(/civic_db/g, 'civic_test');
  await conn.query('DROP DATABASE IF EXISTS civic_test');
  await conn.query(sql);
  await conn.end();
};