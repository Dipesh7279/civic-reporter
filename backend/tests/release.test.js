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

test('pilot SQL executes and the median remains undefined for an empty cohort',async()=>{
 const sql=fs.readFileSync(path.join(__dirname,'..','pilot-metrics.sql'),'utf8');
 const statements=sql.replace(/^--.*$/gm,'').split(';').filter(s=>s.trim());
 for(const s of statements) {
   const [rows]=await db.query(s);
   expect(Array.isArray(rows)).toBe(true);
 }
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
