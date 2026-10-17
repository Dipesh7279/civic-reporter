const request = require('supertest');
const bcrypt = require('bcrypt');
const app = require('../server');
const db = require('../db');
const { runEscalation } = require('../jobs/escalation');

beforeEach(async () => {
  await db.query('DELETE FROM escalations');
  await db.query('DELETE FROM issue_updates');
  await db.query('DELETE FROM upvotes');
  await db.query('DELETE FROM issues');
  await db.query('DELETE FROM users');
  const hash = await bcrypt.hash('x', 4);
  await db.query(
    `INSERT INTO users (name, email, password_hash, role, ward_id, category_id) VALUES
       ('Officer', 'o@t.test', ?, 'officer', 1, 1),
       ('Senior',  's@t.test', ?, 'senior', NULL, NULL),
       ('Admin',   'a@t.test', ?, 'admin',  NULL, NULL)`,
    [hash, hash, hash]
  );
});

afterAll(() => db.end());

async function citizenToken(email) {
  await request(app).post('/api/auth/register').send({ name: 'Citizen', email, password: 'pass1234' });
  const res = await request(app).post('/api/auth/login').send({ email, password: 'pass1234' });
  return res.body.token;
}

const report = (token, over = {}) =>
  request(app)
    .post('/api/issues')
    .set('Authorization', `Bearer ${token}`)
    .send({
      category_id: 1, ward_id: 1, description: 'test',
      latitude: 21.1458, longitude: 79.0882, ...over,
    });

const count = async (table) => {
  const [[r]] = await db.query(`SELECT COUNT(*) AS n FROM ${table}`);
  return r.n;
};

describe('duplicate detection', () => {
  test('merges a nearby report of the same category into an upvote', async () => {
    const t1 = await citizenToken('a@x.test');
    const t2 = await citizenToken('b@x.test');

    const first = await report(t1);
    expect(first.status).toBe(201);

    const second = await report(t2, { latitude: 21.14583, longitude: 79.08823 });
    expect(second.status).toBe(200);
    expect(second.body.duplicate).toBe(true);
    expect(second.body.merged_into).toBe(first.body.id);

    expect(await count('issues')).toBe(1);
    expect(await count('upvotes')).toBe(1);
  });

  test('keeps a far-away report as a separate issue', async () => {
    const t = await citizenToken('a@x.test');
    await report(t);
    const far = await report(t, { latitude: 21.15 });
    expect(far.status).toBe(201);
    expect(await count('issues')).toBe(2);
  });

  test('keeps a different category at the same spot as a separate issue', async () => {
    const t = await citizenToken('a@x.test');
    await report(t);
    const other = await report(t, { category_id: 2 });
    expect(other.status).toBe(201);
    expect(await count('issues')).toBe(2);
  });

  test('does not let one user upvote the same issue twice', async () => {
    const t1 = await citizenToken('a@x.test');
    const t2 = await citizenToken('b@x.test');
    await report(t1);

    const a = await report(t2, { latitude: 21.14583 });
    const b = await report(t2, { latitude: 21.14583 });
    expect(a.body.already_upvoted).toBe(false);
    expect(b.body.already_upvoted).toBe(true);
    expect(await count('upvotes')).toBe(1);
  });
});

describe('SLA escalation', () => {
  const makeOverdue = (id) =>
    db.query('UPDATE issues SET due_at = NOW() - INTERVAL 1 HOUR WHERE id = ?', [id]);
  const state = async (id) => {
    const [[r]] = await db.query(
      `SELECT i.escalation_level AS level, u.role AS assignee_role
       FROM issues i JOIN users u ON u.id = i.assigned_to WHERE i.id = ?`, [id]
    );
    return r;
  };

  test('moves officer to senior to admin, then stops', async () => {
    const t = await citizenToken('a@x.test');
    const { body } = await report(t);
    expect((await state(body.id)).assignee_role).toBe('officer');

    await makeOverdue(body.id);
    await runEscalation();
    expect(await state(body.id)).toEqual({ level: 1, assignee_role: 'senior' });

    await makeOverdue(body.id);
    await runEscalation();
    expect(await state(body.id)).toEqual({ level: 2, assignee_role: 'admin' });

    await makeOverdue(body.id);
    const moved = await runEscalation();
    expect(moved).toBe(0);
    expect((await state(body.id)).level).toBe(2);
  });

  test('two overlapping jobs escalate an issue only once', async () => {
    const t = await citizenToken('a@x.test');
    const { body } = await report(t);
    await makeOverdue(body.id);

    const [a, b] = await Promise.all([runEscalation(), runEscalation()]);
    expect(a + b).toBe(1);
    expect((await state(body.id)).level).toBe(1);
    expect(await count('escalations')).toBe(1);
  });
});