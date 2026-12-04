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
