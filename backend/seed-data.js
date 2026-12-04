require('dotenv').config();
const bcrypt = require('bcrypt');
const db = require('./db');

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

const CENTERS = [
  { ward: 1, lat: 21.1458, lng: 79.0882 },
  { ward: 1, lat: 21.1610, lng: 79.0750 },
  { ward: 2, lat: 21.1200, lng: 79.1000 },
  { ward: 2, lat: 21.1350, lng: 79.1200 },
  { ward: 3, lat: 21.1700, lng: 79.0500 }
];
const TOTAL = 600;

async function seed() {
  if(process.env.NODE_ENV==='production' || !['localhost','127.0.0.1'].includes(process.env.DB_HOST))
    throw Error('Bulk synthetic data requires local development MySQL');
  const hash = await bcrypt.hash('citizen123', 10);
  for (let i = 1; i <= 20; i++) {
    await db.query(
      'INSERT IGNORE INTO users (name, email, password_hash) VALUES (?,?,?)',
      [`Seed Citizen ${i}`, `seed${i}@civic.test`, hash]
    );
  }
  const [citizens] = await db.query("SELECT id FROM users WHERE email LIKE 'seed%@civic.test'");
  const [cats] = await db.query('SELECT id, sla_hours FROM categories');
  const [officers] = await db.query("SELECT id, ward_id, category_id FROM users WHERE role = 'officer'");

  for (let n = 0; n < TOTAL; n++) {
    const center = pick(CENTERS);
    const cat = pick(cats);
    const officer = officers.find(o => o.ward_id === center.ward && o.category_id === cat.id);
    const lat = center.lat + rnd(-0.003, 0.003);
    const lng = center.lng + rnd(-0.003, 0.003);
    const slaMin = cat.sla_hours * 60;
    const roll = Math.random();
    const resolved = roll < 0.7;

    let status, createdAgo, resolveAfter = null;   // all values in minutes
    if (resolved) {
      status = 'resolved';
      createdAgo = Math.floor(rnd(slaMin * 2, 60 * 24 * 60));
      resolveAfter = Math.floor(slaMin * rnd(0.3, 1.8));   // above 1.0 means SLA breached
    } else {
      status = roll < 0.85 ? 'in_progress' : 'assigned';
      createdAgo = Math.floor(rnd(30, slaMin * 0.9));      // still inside the deadline
    }

    const resolvedSql = resolved
      ? 'DATE_ADD(DATE_SUB(NOW(), INTERVAL ? MINUTE), INTERVAL ? MINUTE)'
      : 'NULL';
    const params = [
      pick(citizens).id, cat.id, center.ward, 'SEED data',
      lat.toFixed(6), lng.toFixed(6), status, officer ? officer.id : null,
      createdAgo, createdAgo, cat.sla_hours
    ];
    if (resolved) params.push(createdAgo, resolveAfter);

    const [r] = await db.query(
      `INSERT INTO issues
         (reporter_id, category_id, ward_id, description, latitude, longitude,
          status, assigned_to, created_at, due_at, resolved_at)
       VALUES (?,?,?,?,?,?,?,?,
               DATE_SUB(NOW(), INTERVAL ? MINUTE),
               DATE_ADD(DATE_SUB(NOW(), INTERVAL ? MINUTE), INTERVAL ? HOUR),
               ${resolvedSql})`,
      params
    );

    const k = Math.floor(rnd(0, 5));   // 0 to 4 upvotes
    for (let j = 0; j < k; j++) {
      await db.query('INSERT IGNORE INTO upvotes (issue_id, user_id) VALUES (?,?)',
        [r.insertId, pick(citizens).id]);
    }
  }
  await require('./migrate')(db);
  await db.query("INSERT INTO dataset_info VALUES(1,'Includes synthetic demonstration data') ON DUPLICATE KEY UPDATE label='Includes synthetic demonstration data'");
  console.log(`Seeded ${TOTAL} issues`);
  process.exit(0);
}

seed().catch(err => { console.error(err); process.exit(1); });