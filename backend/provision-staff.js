const bcrypt=require('bcrypt');
const db=require('./db');
async function main(){
  const {STAFF_EMAIL:email,STAFF_NAME:name,STAFF_ROLE:role,STAFF_PASSWORD:password}=process.env;
  if(!email || !name || !['officer','senior','admin'].includes(role) || !password || password.length<16 || /@(demo|civic)\.test$/i.test(email))
    throw Error('Supply a named staff account, role and unique password of 16+ characters via environment');
  const ward=role==='officer'?Number(process.env.STAFF_WARD):null;
  const category=role==='officer'?Number(process.env.STAFF_CATEGORY):null;
  if(role==='officer' && (!ward || !category)) throw Error('Officers require ward and category IDs');
  await db.query('INSERT INTO users(email,name,role,password_hash,ward_id,category_id) VALUES(?,?,?,?,?,?)',
    [email,name,role,await bcrypt.hash(password,12),ward,category]);
}
main().catch(err=>{console.error(err.code || err.message);process.exitCode=1;}).finally(()=>db.end());
