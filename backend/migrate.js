const fs = require('node:fs/promises');
const path = require('node:path');
const db = require('./db');

async function migrate(connection) {
  const folder = path.join(__dirname, 'migrations');
  for (const name of (await fs.readdir(folder)).filter((n) => n.endsWith('.sql')).sort()) {
    const sql = await fs.readFile(path.join(folder, name), 'utf8');
    for (const statement of sql
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)) {
      await connection.query(statement);
    }
  }
}

if (require.main === module) {
  migrate(db)
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => db.end());
}
module.exports = migrate;
