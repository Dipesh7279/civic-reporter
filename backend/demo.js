const fs = require('node:fs/promises');
const path = require('node:path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const request = require('supertest');
const sharp = require('sharp');
const config = require('./db-config');

async function main() {
  const name = process.argv[2];
  const authorizedStage=config.host===process.env.STAGING_DB_HOST && !!config.ssl?.verifyIdentity &&
    name===process.env.STAGING_NEW_DATABASE && process.env.PUBLIC_SYNTHETIC_DEMO==='true';
  if (!/^civic_demo_[a-z0-9_]{1,32}$/.test(name || '') || (!['localhost', '127.0.0.1'].includes(config.host) && !authorizedStage)) {
    throw Error('Choose a fresh civic_demo_<name> database on local MySQL');
  }
  const conn = await mysql.createConnection({ ...config, multipleStatements: true });
  try {
    const base = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8');
    // CREATE DATABASE fails if the name exists, preserving every existing dataset.
    await conn.query(base.replace(/civic_db/g, name));
    process.env.DB_NAME = name;
    const migrate = require('./migrate');
    await migrate(conn);
    const hash = await bcrypt.hash('CivicDemo123', 8);
    for (const [account, role] of [
      ['asha', 'citizen'],
      ['ravi', 'citizen'],
      ['observer','citizen'],
      ['officer', 'officer'],
      ['senior', 'senior'],
      ['admin', 'admin'],
    ]) {
      await conn.query(
        'INSERT INTO users(name,email,password_hash,role,ward_id,category_id) VALUES(?,?,?,?,?,?)',
        [
          account,
          account + '@demo.test',
          hash,
          role,
          role === 'officer' ? 1 : null,
          role === 'officer' ? 3 : null,
        ],
      );
    }
    await conn.query("INSERT INTO dataset_info VALUES(1,'Synthetic demonstration data')");
    const api = request(require('./server'));
    async function login(who) {
      const r = await api
        .post('/api/auth/login')
        .send({ email: who + '@demo.test', password: 'CivicDemo123' })
        .expect(200);
      return 'Bearer ' + r.body.token;
    }
    const owner = await login('asha'),
      neighbor = await login('ravi'),
      officer = await login('officer');
    const spot = { category_id: 3, ward_id: 1, latitude: 21.152, longitude: 79.095 };
    // A legacy resolution is a useful control for the migration and the dashboard.
    await conn.query(
      `INSERT INTO issues(reporter_id,category_id,ward_id,description,latitude,longitude,status,
      created_at,due_at,resolved_at) SELECT id,3,1,'Library gate lamp — historical case',?,?,'resolved',
      NOW()-INTERVAL 12 DAY,NOW()-INTERVAL 9 DAY,NOW()-INTERVAL 10 DAY FROM users WHERE email='asha@demo.test'`,
      [spot.latitude, spot.longitude],
    );
    const [[before]]=await conn.query('SELECT COUNT(*) AS cases FROM issues');
    await migrate(conn);
    async function snapshot(){
      const [[row]]=await conn.query(`SELECT (SELECT COUNT(*) FROM issues) AS cases,
        (SELECT COUNT(*) FROM repair_attempts WHERE decision IS NULL) AS historical,
        (SELECT COUNT(*) FROM issue_deadlines d JOIN issues i ON d.issue_id=i.id AND d.original_due_at=i.due_at) AS original_deadlines`);
      return row;
    }
    const firstPass=await snapshot();
    await migrate(conn);
    const repeated=await snapshot();
    const assert=require('node:assert/strict');
    assert.deepEqual(firstPass,{cases:before.cases,historical:1,original_deadlines:1});
    assert.deepEqual(repeated,firstPass);
    console.log(JSON.stringify({before,firstPass,repeated}));
    async function image(lit) {
      const svg = Buffer.from(
        `<svg width="240" height="160" xmlns="http://www.w3.org/2000/svg"><rect width="240" height="160" fill="#334155"/><path d="M100 152V44h46" stroke="#cbd5e1" fill="none" stroke-width="6"/><circle cx="144" cy="52" r="12" fill="${lit ? '#fde68a' : '#475569'}"/></svg>`,
      );
      return 'data:image/png;base64,' + (await sharp(svg).png().toBuffer()).toString('base64');
    }
    const first = await api
      .post('/api/issues')
      .set('Authorization', owner)
      .send({ ...spot, description: 'Library gate lamp flickers', before_photo: await image(false) })
      .expect(201);
    const id = first.body.id;
    await api
      .post('/api/issues')
      .set('Authorization', neighbor)
      .send({ ...spot, choice: 'same', candidate_id: id })
      .expect(200);
    const update = (body) =>
      api
        .patch('/api/issues/' + id + '/status')
        .set('Authorization', officer)
        .send(body)
        .expect(200);
    const decide = (body) =>
      api
        .post('/api/issues/' + id + '/feedback')
        .set('Authorization', owner)
        .send(body)
        .expect(200);
    await update({ status: 'in_progress' });
    const firstRepair = await update({
      status: 'resolved',
      work_note: 'Replaced bulb',
      field_reason: 'Night shift camera unavailable',
    });
    await decide({
      attempt_id: firstRepair.body.attempt_id,
      decision: 'reopened',
      reason: 'Flicker returned at dusk',
    });
    await update({ status: 'in_progress' });
    const secondRepair = await update({
      status: 'resolved',
      work_note: 'Replaced ballast and checked the lamp',
      after_photo: await image(true),
    });
    await decide({ attempt_id: secondRepair.body.attempt_id, decision: 'confirmed' });
    await api
      .post('/api/issues')
      .set('Authorization', owner)
      .send({ ...spot, ward_id: 2, latitude: 21.16, description: 'Clinic entrance lamp has no crew' })
      .expect(201);
    console.log(
      'Ready:',
      name,
      '| 3 cases, 1 additional supporter, 1 confirmed, 1 reopened, 1 awaiting feedback.',
    );
  } finally {
    await conn.end();
    if (require.cache[require.resolve('./db')]) await require('./db').end();
  }
}
main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
