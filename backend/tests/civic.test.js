const request = require('supertest');
const bcrypt = require('bcrypt');
const app = require('../server');
const db = require('../db');
const { runEscalation } = require('../jobs/escalation');

beforeEach(async () => {
  await db.query('DELETE FROM request_limits');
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

const submitReport = (token, over = {}) =>
  request(app)
    .post('/api/issues')
    .set('Authorization', `Bearer ${token}`)
    .send({
      category_id: 1, ward_id: 1, description: 'test',
      latitude: 21.1458, longitude: 79.0882, ...over,
    });

const report = async (token, over={}) => {
  const first=await submitReport(token,over);
  if(first.status!==409 || !first.body.matches?.length) return first;
  return submitReport(token,{...over,choice:'same',candidate_id:first.body.matches[0].id});
};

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
async function staff(email) {
  const r = await request(app).post('/api/auth/login').send({email,password:'x'}).expect(200);
  return 'Bearer ' + r.body.token;
}

test('an unstaffed case is routed once and becomes actionable', async () => {
  const token = await citizenToken('owner@t.test');
  const {body:issue} = await report(token,{ward_id:2});
  const admin = await staff('a@t.test');
  const senior = await staff('s@t.test');
  const {body:queue} = await request(app).get('/api/issues/unassigned').set('Authorization',admin).expect(200);
  expect(queue[0]).toMatchObject({id:issue.id,age_minutes:0});
  const target = queue[0].candidates[0];
  const assign = () => request(app).post('/api/issues/'+issue.id+'/assign').set('Authorization',admin)
    .send({assignee_id:target.id,reason:'No local coverage'});
  const outcomes = await Promise.all([assign(),assign()]);
  expect(outcomes.map(r=>r.status).sort()).toEqual([200,409]);
  await request(app).patch('/api/issues/'+issue.id+'/status').set('Authorization',senior).send({status:'in_progress'}).expect(200);
  const [[history]] = await db.query("SELECT COUNT(*) AS n FROM issue_updates WHERE issue_id=? AND new_status='assigned'",[issue.id]);
  expect(history.n).toBe(1);
  await request(app).patch('/api/issues/'+issue.id+'/status').set('Authorization',senior)
    .send({status:'resolved',work_note:'Restored service',field_reason:'No camera on shift'}).expect(200);
});
test('scheduled escalation makes an unstaffed report startable and preserves the service deadline',async () => {
  const {body:issue} = await report(await citizenToken('owner@t.test'),{ward_id:2});
  await db.query('UPDATE issues SET due_at=NOW()-INTERVAL 1 HOUR WHERE id=?',[issue.id]);
  await Promise.all([runEscalation(),runEscalation()]);
  const [[row]] = await db.query('SELECT i.status,d.original_due_at FROM issues i JOIN issue_deadlines d ON d.issue_id=i.id WHERE i.id=?',[issue.id]);
  expect(row.status).toBe('assigned');
  expect(row.original_due_at.toISOString()).toBe(issue.due_at);
  await request(app).patch('/api/issues/'+issue.id+'/status').set('Authorization',await staff('s@t.test')).send({status:'in_progress'}).expect(200);
});

const sharp = require('sharp');
const authed = (token) => 'Bearer '+token;
async function samplePhoto() {
  const bytes=await sharp({create:{width:64,height:40,channels:3,background:'#297b70'}})
    .jpeg().withExif({IFD0:{Artist:'Private camera label'}}).toBuffer();
  return 'data:image/jpeg;base64,'+bytes.toString('base64');
}
test('neighbors choose a case, see resident-only history, and keep adjacent lamps separate on retry',async()=>{
  const owner=await citizenToken('a@t.test1');
  const neighbor=await citizenToken('b@t.test1');
  const {body:issue}=await report(owner,{description:'West lamp'});
  const preview=await submitReport(neighbor);
  expect(preview.status).toBe(409);
  expect(preview.body.matches[0]).toMatchObject({id:issue.id,description:'West lamp'});
  expect(await count('upvotes')).toBe(0);
  const join={choice:'same',candidate_id:issue.id,request_id:'join-case-1'};
  await Promise.all([submitReport(neighbor,join),submitReport(neighbor,join)]);
  expect(await count('issues')).toBe(1);
  expect(await count('upvotes')).toBe(1);
  const fresh=await request(app).post('/api/auth/login').send({email:'b@t.test1',password:'pass1234'}).expect(200);
  const mine=await request(app).get('/api/issues/mine').set('Authorization',authed(fresh.body.token)).expect(200);
  expect(mine.body[0]).toMatchObject({id:issue.id,relationship:'supporter'});
  await db.query("UPDATE issue_updates SET note='private dispatch detail' WHERE issue_id=?",[issue.id]);
  for(const token of [owner,neighbor]){
    const history=await request(app).get('/api/issues/'+issue.id+'/timeline').set('Authorization',authed(token)).expect(200);
    expect(history.body.issue.original_due_at).toBe(issue.due_at);
    expect(history.body.timeline.every(event=>event.note===null)).toBe(true);
  }
  const separate={choice:'different',latitude:21.14584,request_id:'adjacent-lamp'};
  const results=await Promise.all([submitReport(neighbor,separate),submitReport(neighbor,separate)]);
  expect(results[0].body.id).toBe(results[1].body.id);
  expect(await count('issues')).toBe(2);
});

test('photo evidence, resident verification, stale feedback and retries stay tied to the repair',async()=>{
  const owner=authed(await citizenToken('one@t.test')),neighbor=authed(await citizenToken('two@t.test'));
  const unrelated=authed(await citizenToken('three@t.test')),officer=await staff('o@t.test');
  const photo=await samplePhoto();
  const {body:issue}=await report(owner.slice(7),{before_photo:photo});
  await report(neighbor.slice(7));
  const path='/api/issues/'+issue.id;
  const status=(body)=>request(app).patch(path+'/status').set('Authorization',officer).send(body);
  const feedback=(user,body)=>request(app).post(path+'/feedback').set('Authorization',user).send(body);
  await status({status:'in_progress'}).expect(200);
  await status({status:'resolved',work_note:'Lamp repaired'}).expect(400);
  await status({status:'resolved',work_note:'Lamp repaired',after_photo:'data:image/png;base64,YWJj'}).expect(400);
  const work={status:'resolved',work_note:'Replaced bulb',after_photo:photo,request_id:'first-repair'};
  const {body:first}=await status(work).expect(200);
  await status(work).expect(200);
  const {body:timeline}=await request(app).get(path+'/timeline').set('Authorization',neighbor).expect(200);
  for(const route of ['/photos/after/'+first.attempt_id,'/photos/before/'+timeline.before[0].id]){
    const img=await request(app).get(path+route).set('Authorization',neighbor).expect(200);
    const metadata=await sharp(img.body).metadata();
    expect(metadata.format).toBe('jpeg');
    expect(metadata.exif).toBeUndefined();
    await request(app).get(path+route).set('Authorization',unrelated).expect(403);
  }
  await request(app).get(path+'/timeline').set('Authorization',unrelated).expect(403);
  const decision={attempt_id:first.attempt_id,decision:'reopened',reason:'Flickers after sunset'};
  for(const outcome of ['confirmed','reopened']){
    await feedback(neighbor,{...decision,decision:outcome}).expect(403);
  }
  await feedback(owner,{...decision,reason:''}).expect(400);
  await Promise.all([feedback(owner,decision).expect(200),feedback(owner,decision).expect(200)]);
  await status({status:'in_progress'}).expect(200);
  const {body:second}=await status({status:'resolved',work_note:'Replaced ballast',field_reason:'Camera unavailable'}).expect(200);
  await feedback(owner,decision).expect(200);
  await feedback(owner,{attempt_id:second.attempt_id,decision:'confirmed'}).expect(200);
  await feedback(owner,{attempt_id:second.attempt_id,decision:'confirmed'}).expect(200);
  const history=await request(app).get(path+'/timeline').set('Authorization',owner).expect(200);
  expect(history.body.repairs.map(r=>r.decision)).toEqual(['reopened','confirmed']);
  expect(history.body.timeline.filter(r=>r.new_status==='reopened')).toHaveLength(1);
  expect(history.body.timeline.filter(r=>r.new_status==='resolved')).toHaveLength(2);
});
test('an older photo-free resolution migrates once and the seven-day rule still applies',async()=>{
  const token=await citizenToken('old@t.test');
  const {body:issue}=await report(token);
  await db.query("UPDATE issues SET status='resolved',resolved_at=NOW()-INTERVAL 8 DAY WHERE id=?",[issue.id]);
  const migrate=require('../migrate');
  await migrate(db);
  await migrate(db);
  const {body}=await request(app).get('/api/issues/'+issue.id+'/timeline').set('Authorization',authed(token)).expect(200);
  expect(body.repairs).toHaveLength(1);
  expect(body.before).toHaveLength(0);
  expect(body.repairs[0].decision).toBeNull();
  await request(app).post('/api/issues/'+issue.id+'/reopen').set('Authorization',authed(token))
    .send({attempt_id:body.repairs[0].id,reason:'Still dark'}).expect(409);
});

test('a newly eligible officer wins dispatch eligibility and mixed escalation/dispatch keeps a truthful timeline',async()=>{
  const {body:issue}=await report(await citizenToken('dispatch@t.test'),{ward_id:2});
  const admin=await staff('a@t.test');
  const [[senior]]=await db.query("SELECT id FROM users WHERE role='senior'");
  const route=target=>request(app).post('/api/issues/'+issue.id+'/assign').set('Authorization',admin)
    .send({assignee_id:target,reason:'Coverage change'});
  const [[officer]]=await db.query("SELECT id FROM users WHERE role='officer'");
  await db.query('UPDATE users SET ward_id=2 WHERE id=?',[officer.id]);
  await route(senior.id).expect(400);
  await db.query('UPDATE issues SET due_at=NOW()-INTERVAL 1 HOUR WHERE id=?',[issue.id]);
  const [assignment]=await Promise.all([route(officer.id),runEscalation()]);
  expect([200,409]).toContain(assignment.status);
  const [[current]]=await db.query('SELECT status,assigned_to,escalation_level FROM issues WHERE id=?',[issue.id]);
  expect(current).toMatchObject({status:'assigned',assigned_to:senior.id,escalation_level:1});
  const [[events]]=await db.query("SELECT COUNT(*) AS n FROM issue_updates WHERE issue_id=? AND old_status='reported' AND new_status='assigned'",[issue.id]);
  expect(events.n).toBe(1);
});
test('impact separates supporting accounts from incident pairs and repair attempts',async()=>{
  const owner=await citizenToken('impact1@t.test'),neighbor=await citizenToken('impact2@t.test');
  const {body:old}=await report(owner);
  await db.query("UPDATE issues SET created_at=NOW()-INTERVAL 12 DAY,resolved_at=NOW()-INTERVAL 10 DAY,status='resolved' WHERE id=?",[old.id]);
  await require('../migrate')(db);
  const {body:fresh}=await report(owner);
  await report(neighbor);
  await report(neighbor);
  // An old self-upvote remains stored but contributes zero additional residents.
  await db.query('INSERT INTO upvotes(issue_id,user_id) VALUES(?,?)',[fresh.id,fresh.reporter_id]);
  const admin=await staff('a@t.test');
  const read=()=>request(app).get('/api/analytics/impact').set('Authorization',admin).expect(200);
  const {body}=await read();
  expect(body.counts).toEqual({total:1,awaiting:1,reopened:0,confirmed:0});
  expect(body.support.find(i=>i.id===fresh.id).supporters).toBe(1);
  expect(body.nearby).toHaveLength(1);
  expect(body.nearby[0]).toMatchObject({case_id:fresh.id,previous_id:old.id,metres:0});
  expect(body.reopens).toHaveLength(0);
});
test('invalid and oversized before photos leave no case or timeline behind',async()=>{
  const token=await citizenToken('image@t.test');
  const wrong=await submitReport(token,{before_photo:'data:image/jpeg;base64,YWJj'});
  expect(wrong.status).toBe(400);
  const large=await submitReport(token,{before_photo:'data:image/png;base64,'+'A'.repeat(2796300)});
  expect(large.status).toBe(413);
  expect(await count('issues')).toBe(0);
  expect(await count('issue_updates')).toBe(0);
});
