import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {digest,newSession,SESSION_MS,setSessionCookie,clearSessionCookie,requireSession,COOKIE_NAME} from './session.mjs';
test('secure cookie persists across independent requests, supports existing Bearer clients and revokes on logout',async()=>{
 const sessions=new Map();
 const db={collection:()=>({findOne:async q=>{const s=sessions.get(q._id);return s?.expires>q.expires.$gt?s:null;}})};
 const app=express();app.use(express.json());
 app.post('/login',(_,res)=>{const token=newSession();sessions.set(digest(token),{_id:digest(token),user:'u1',expires:new Date(Date.now()+SESSION_MS)});setSessionCookie(res,token);res.json({token});});
 app.use(requireSession(db));
 app.get('/me',(req,res)=>res.json({user:req.uid}));
 app.post('/logout',(req,res)=>{sessions.delete(req.session);clearSessionCookie(res);res.json({ok:true});});
 const server=app.listen(0);await new Promise(r=>server.on('listening',r));const base='http://127.0.0.1:'+server.address().port;
 try{
  const login=await fetch(base+'/login',{method:'POST'}),data=await login.json(),header=login.headers.get('set-cookie');
  assert.match(header,new RegExp('^'+COOKIE_NAME+'='));for(const flag of ['HttpOnly','Secure','SameSite=Strict','Path=/','Max-Age=86400'])assert.ok(header.includes(flag),flag);
  const cookie=header.split(';')[0];
  assert.equal((await fetch(base+'/me')).status,401);
  for(let i=0;i<2;i++)assert.deepEqual(await (await fetch(base+'/me',{headers:{Cookie:cookie}})).json(),{user:'u1'});
  assert.equal((await fetch(base+'/me',{headers:{Authorization:'Bearer '+data.token}})).status,200);
  assert.equal((await fetch(base+'/logout',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json','Sec-Fetch-Site':'cross-site'},body:'{}'})).status,403);
  assert.equal((await fetch(base+'/logout',{method:'POST',headers:{Cookie:cookie}})).status,403);
  const logout=await fetch(base+'/logout',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:'{}'});
  assert.equal(logout.status,200);assert.match(logout.headers.get('set-cookie'),/Expires=Thu, 01 Jan 1970/);
  assert.equal((await fetch(base+'/me',{headers:{Cookie:cookie}})).status,401);
  const another=await fetch(base+'/login',{method:'POST'}),next=await another.json();
  sessions.get(digest(next.token)).expires=new Date(0);
  assert.equal((await fetch(base+'/me',{headers:{Cookie:another.headers.get('set-cookie').split(';')[0]}})).status,401);
 }finally{await new Promise(r=>server.close(r))}
});
