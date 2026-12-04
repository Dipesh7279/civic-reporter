const fs = require('node:fs/promises');
const path = require('node:path');
const mysql = require('mysql2/promise');
const config = require('../db-config');
const migrate = require('../migrate');

module.exports = async () => {
  if (!['localhost', '127.0.0.1'].includes(config.host)) throw Error('Tests require local MySQL');
  const name = 'civic_test_' + require('node:crypto').randomBytes(8).toString('hex');
  const conn = await mysql.createConnection({ ...config, multipleStatements: true });
  try {
    const sql = await fs.readFile(path.join(__dirname, '..', 'schema.sql'), 'utf8');
    await conn.query(sql.replace(/civic_db/g, name));
    process.env.CIVIC_TEST_SCHEMA = name;
    await migrate(conn);
  } finally {
    await conn.end();
  }
};
