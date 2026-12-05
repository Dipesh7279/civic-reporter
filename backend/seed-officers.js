require('dotenv').config();
const bcrypt = require('bcrypt');
const db = require('./db');

async function seed() {
  if (!['127.0.0.1','localhost'].includes(process.env.DB_HOST) || !/^civic_demo_/.test(process.env.DB_NAME) || process.env.NODE_ENV==='production')
    throw Error('Shared staff accounts require a local synthetic demo schema');
  const hash = await bcrypt.hash('officer123', 10);
  const [wards] = await db.query('SELECT id FROM wards');
  const [cats] = await db.query('SELECT id FROM categories');

  // One officer per ward x category
  for (const w of wards) {
    for (const c of cats) {
      await db.query(
        `INSERT IGNORE INTO users (name, email, password_hash, role, ward_id, category_id)
         VALUES (?,?,?,?,?,?)`,
        [`Officer W${w.id} C${c.id}`, `officer.w${w.id}.c${c.id}@civic.test`, hash, 'officer', w.id, c.id]
      );
    }
  }

  // Escalation targets (used in a later phase)
  await db.query(
    `INSERT IGNORE INTO users (name, email, password_hash, role) VALUES (?,?,?,?)`,
    ['Senior Officer', 'senior@civic.test', hash, 'senior']
  );
  await db.query(
    `INSERT IGNORE INTO users (name, email, password_hash, role) VALUES (?,?,?,?)`,
    ['Admin', 'admin@civic.test', hash, 'admin']
  );

  console.log('Seed complete');
  process.exit(0);
}

seed().catch(err => { console.error(err); process.exit(1); });