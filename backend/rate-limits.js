const {createHash}=require('node:crypto');
const db=require('./db');
// MySQL serializes increments across replicas. LAST_INSERT_ID is connection-local.
function limiter(scope, maximum, identity) {
  return async (req,res,next)=>{
    const id=identity(req);
    if (!id) return next();
    const hash=createHash('sha256').update(scope+'|'+id).digest();
    const window=Math.floor(Date.now()/900000);
    let conn;
    try {
      conn=await db.getConnection();
      const [result]=await conn.query(
        'INSERT INTO request_limits VALUES(?,?,LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE hits=LAST_INSERT_ID(hits+1)',
        [hash,window]);
      if (result.insertId===1) await conn.query('DELETE FROM request_limits WHERE window_id<? LIMIT 100',[window-1]);
      if(result.insertId>maximum) {
        res.set('Retry-After',String(900-Math.floor(Date.now()/1000)%900));
        return res.status(429).json({error:'Please wait before trying again'});
      }
    } catch(err){return next(err);} finally {conn?.release();}
    next();
  };
}
module.exports={
  login:limiter('login',40,req=>req.ip),
  register:limiter('register',15,req=>req.ip),
  photo:limiter('photo',25,req=>(req.body?.after_photo || req.body?.before_photo) && String(req.user.id)),
  limiter
};
