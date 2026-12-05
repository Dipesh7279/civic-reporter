const request=require('supertest');
const app=require('../server');
const db=require('../db');
const validate=require('../public-config');
const fs=require('node:fs');
const path=require('node:path');

beforeEach(()=>db.query('DELETE FROM request_limits'));
afterAll(()=>db.end());

test('production requires distinct secrets and exact HTTPS origins',()=>{
  const env={NODE_ENV:'production',JWT_SECRET:'a'.repeat(40),JOB_KEY:'b'.repeat(40),DB_HOST:'host',DB_USER:'app',
    DB_PASSWORD:'value',DB_NAME:'staging',FRONTEND_URL:'https://preview.example.org'};
  expect(()=>validate(env)).not.toThrow();
  for(const override of [{JWT_SECRET:'short'},{JOB_KEY:env.JWT_SECRET},{FRONTEND_URL:'http://preview.example.org'},
    {DB_HOST:''}]) expect(()=>validate({...env,...override})).toThrow();
});

test.each([['login',40],['register',15]])('%s returns 429 and Retry-After at its public limit',async(route,n)=>{
  for(let i=0;i<n;i++) {
    const response=await request(app).post('/api/auth/'+route).send({email:'nobody@example.invalid',password:'x'});
    expect(response.status).toBe(route==='login'?401:400);
  }
  const blocked=await request(app).post('/api/auth/'+route).send({});
  expect(blocked.status).toBe(429);
  expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
});

test('photos share an account quota and text reports remain available',async()=>{
 const token=require('jsonwebtoken').sign({id:400,role:'citizen'},process.env.JWT_SECRET);
 const post=photo=>request(app).post('/api/issues').set('Authorization','Bearer '+token).send(photo?{before_photo:'invalid'}:{});
 for(let n=0;n<25;n++)await post(true).expect(400);
 await post(true).expect(429);
 await post(false).expect(400);
});

test('pilot queries honor the seven-day cutoff, distinct witnesses and waiting cases',async()=>{
  const mysql=require('mysql2/promise');
  const conn=await mysql.createConnection({...require('../db-config'),database:process.env.DB_NAME});
  const sql=fs.readFileSync(path.join(__dirname,'..','pilot-metrics.sql'),'utf8');
  const [confirmation,support,dispatch]=sql.replace(/^--.*$/gm,'').split(';').filter(s=>s.trim());
  try {
    // Connection-local fixtures shadow the real tables and disappear on close.
    for (const ddl of [
      'repair_attempts(repaired_at DATETIME, decided_at DATETIME, decision VARCHAR(24))',
      'issues(id INT,reporter_id INT,created_at DATETIME)',
      'upvotes(issue_id INT,user_id INT)',
      'case_intake(issue_id INT,initially_unassigned BOOLEAN)',
      'issue_updates(issue_id INT,new_status VARCHAR(24),created_at DATETIME)'
    ]) await conn.query('CREATE TEMPORARY TABLE '+ddl);
    const [[empty]]=await conn.query(dispatch);
    expect(empty).toMatchObject({waiting:0,median_seconds_among_assigned:null});
    await conn.query(`INSERT INTO repair_attempts VALUES
      ('2020-01-06','2020-01-13','confirmed'),('2020-01-07','2020-01-08','reopened'),
      ('2020-01-08','2020-01-16','confirmed'),('2020-01-09',NULL,NULL),(NOW(),NOW(),'confirmed')`);
    const [weeks]=await conn.query(confirmation);
    expect(weeks).toHaveLength(1);
    expect(weeks[0]).toMatchObject({attempts:4,confirmed:1,reopened:1,awaiting:2});
    expect(Number(weeks[0].confirmed_pct)).toBe(25);
    await conn.query("INSERT INTO issues VALUES (1,10,'2020-01-06'),(2,10,'2020-01-06'),(3,20,'2020-01-06'),(4,20,'2020-01-06')");
    await conn.query('INSERT INTO upvotes VALUES (1,10),(1,30),(1,30),(2,30),(2,40)');
    const [[witnesses]]=await conn.query(support);
    expect(witnesses).toEqual({residents:2,cases_joined:2});
    await conn.query('INSERT INTO case_intake VALUES (1,1),(2,1),(3,1),(4,0)');
    await conn.query(`INSERT INTO issue_updates VALUES
      (1,'assigned','2020-01-06 00:00:10'),(1,'assigned','2020-01-06 01:00:00'),
      (2,'assigned','2020-01-06 00:00:30'),(4,'assigned','2020-01-06 00:00:01')`);
    const [[routing]]=await conn.query(dispatch);
    expect(routing).toMatchObject({initially_unassigned:3,waiting:1});
    expect(Number(routing.median_seconds_among_assigned)).toBe(20);
  } finally {await conn.end();}
});

test('health returns a failure status when MySQL is unavailable',async()=>{
 const mock=jest.spyOn(db,'query').mockRejectedValueOnce(new Error('Synthetic outage'));
 const log=jest.spyOn(console,'error').mockImplementation(()=>{});
 try {await request(app).get('/health').expect(500,{ok:false});}
 finally {mock.mockRestore();log.mockRestore();}
});
test('scheduled endpoint reports a case-level escalation failure',async()=>{
 const original=process.env.JOB_KEY;
 process.env.JOB_KEY='synthetic-monitor-key';
 const poolQuery=jest.spyOn(db,'query').mockResolvedValueOnce([[{id:300}]]);
 const conn={beginTransaction:async()=>{},query:async()=>{throw Error('Synthetic row failure');},
   rollback:async()=>{},release:()=>{}};
 const acquire=jest.spyOn(db,'getConnection').mockResolvedValueOnce(conn);
 const log=jest.spyOn(console,'error').mockImplementation(()=>{});
 try {
   await request(app).post('/api/jobs/escalate').expect(401);
   await request(app).post('/api/jobs/escalate').set('x-job-key',process.env.JOB_KEY).expect(500,{ok:false});
 } finally {
   if(original===undefined) delete process.env.JOB_KEY;else process.env.JOB_KEY=original;
   poolQuery.mockRestore();acquire.mockRestore();log.mockRestore();
 }
});
test('staff provisioning creates a named officer who can sign in and access the queue', async () => {
  const exec = require('node:util').promisify(require('node:child_process').execFile);
  const email = 'named-officer@example.invalid';
  const password = require('node:crypto').randomBytes(24).toString('hex');
  const env = {
    ...process.env, DB_NAME: process.env.CIVIC_TEST_SCHEMA,
    STAFF_EMAIL: email, STAFF_NAME: 'Test officer', STAFF_ROLE: 'officer',
    STAFF_PASSWORD: password, STAFF_WARD: '1', STAFF_CATEGORY: '1',
  };
  const script = path.resolve(__dirname, '..', 'provision-staff.js');
  await exec(process.execPath, [script], { env });
  await expect(exec(process.execPath, [script], { env: { ...env, STAFF_ROLE: 'admin' } }))
    .rejects.toMatchObject({ code: 1 });
  const login = await request(app).post('/api/auth/login').send({ email, password }).expect(200);
  expect(login.body.user).toMatchObject({ name: 'Test officer', role: 'officer' });
  const auth = 'Bearer ' + login.body.token;
  await request(app).get('/api/issues/assigned').set('Authorization', auth).expect(200);
  await request(app).get('/api/analytics/summary').set('Authorization', auth).expect(403);
});
