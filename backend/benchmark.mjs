import {setTimeout as delay} from 'node:timers/promises';
const base=new URL(process.env.STAGING_API_URL);
if(base.protocol!=='https:' || base.pathname!=='/api' || base.search || base.hash) throw Error('Set the authorized HTTPS staging API ending in /api');
const count=Number(process.env.REQUESTS || 30),parallel=Number(process.env.CONCURRENCY || 3);
const idle=Number(process.env.IDLE_SECONDS || 960);
if(!Number.isInteger(count)||count<1||count>200||!Number.isInteger(parallel)||parallel<1||parallel>10||!Number.isInteger(idle)||idle<1) throw Error('Invalid benchmark parameters');
async function login(email){
 const r=await fetch(base+'/auth/login',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({email,password:process.env.STAGING_DEMO_PASSWORD})});
 if(!r.ok) throw Error('Staging login failed'); return (await r.json()).token;
}
const admin=await login('admin@demo.test'),officer=await login('officer@demo.test');
async function read(path,token){
 const r=await fetch(base+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(90000)});
 if(!r.ok)throw Error('HTTP '+r.status);return r.json();
}
const impact=await read('/analytics/impact',admin);
if(impact.dataset!=='Synthetic demonstration data')throw Error('Expected synthetic staging database');
console.log(JSON.stringify({environment:'staging',cases:impact.support.length,attempts:impact.counts.total,count,parallel,idle}));
for(const path of ['/issues/assigned',...['summary','wards','hotspots','officers','trend','impact'].map(p=>'/analytics/'+p)]){
 const token=path.startsWith('/issues')?officer:admin;
 async function measure(){const start=performance.now();try{await read(path,token);return {ms:Math.round(performance.now()-start),ok:true};}
 catch(err){return {ms:Math.round(performance.now()-start),ok:false,error:err.message};}}
 await delay(idle*1000);
 const first=await measure(),results=[];
 let issued=0;
 await Promise.all(Array.from({length:Math.min(count,parallel)},async()=>{while(issued++<count)results.push(await measure());}));
 const timings=results.filter(x=>x.ok).map(x=>x.ms).sort((a,b)=>a-b);
 const middle=Math.floor(timings.length/2);
 let median=null;
 if(timings.length>0){
   median=timings.length%2===1 ? timings[middle] : (timings[middle-1]+timings[middle])/2;
 }
 const p95=timings[Math.ceil(.95*timings.length)-1]??null;
 console.log(JSON.stringify({path,first_after_client_idle:first,warm_requests:count,concurrency:Math.min(count,parallel),median_ms:median,p95_ms:p95,errors:count-timings.length}));
}
