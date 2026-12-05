const mysql = require('mysql2/promise');
const config = require('../db-config');
module.exports = async () => {
  const name = process.env.CIVIC_TEST_SCHEMA;
  if (!['localhost', '127.0.0.1'].includes(config.host) || !/^civic_test_[0-9a-f]{16}$/.test(name)) return;
  const conn = await mysql.createConnection(config);
  try {
    await conn.query('DROP DATABASE ??', [name]);
  } finally {
    await conn.end();
  }
};
