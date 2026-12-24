import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from './server.mjs';
import {testDB} from './fixture-db.mjs';
import {prepareTimesheets} from './timesheets.mjs';
import {ObjectId} from 'mongodb';
test('HTTP workflows: roles, ownership, consent, hours-only access, filtering, approval, editing, deletion and revocation',async()=>{
 const db=testDB(),server=createApp(db).listen(0);
 await new Promise(r=>server.on('listening',r));const base='http://127.0.0.1:'+server.address().port+'/api/';
 async function call(path,method='GET',body,cookie,expected=200,extra={}){
  const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...extra},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const j=await r.json();assert.equal(r.status,expected,method+' '+path+' '+JSON.stringify(j));return {j,cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 try{
  const password='TestPassword123!';
  await call('auth/register','POST',{email:'bad@test.example',name:'Bad',password,role:'admin'},null,400);
  const users={};
  for(const [name,role] of [['Manager','manager'],['Employee','employee'],['Stranger','employee'],['OtherManager','manager']]){
   const email=name.toLowerCase()+'@test.example';await call('auth/register','POST',{email,name,password,role},null,201);
   const r=await call('auth/login','POST',{email,password});users[name]=r;assert.equal(r.j.user.role,role);assert.equal((await call('me','GET',undefined,r.cookie)).j.user.role,role);
  }
  const m=users.Manager.cookie,e=users.Employee.cookie,s=users.Stranger.cookie,o=users.OtherManager.cookie;
  const project=(await call('projects','POST',{client:'Acme',name:'Web',rate:50},e,201)).j;
  const date='2026-12-20',body={project:project._id,date,minutes:120,startTime:'09:00',endTime:'11:00',notes:'private note'};
  const entry=(await call('entries','POST',body,e,201)).j,id=entry._id;assert.equal(entry.status,'pending');
  await call('entries','POST',{...body,minutes:119},e,400);
  await call('entries','POST',body,s,400);
  await call('entries/'+id,'DELETE',undefined,s,404);
  await call('entries/'+id,'DELETE',undefined,m,404);
  await call('entries/'+id+'/status','PATCH',{status:'pending'},e);
  await call('team','GET',undefined,e,403);
  assert.deepEqual((await call('team','GET',undefined,m)).j,[]);
  await call('managers','POST',{email:'manager@test.example'},e);
  let shared=(await call('team','GET',undefined,m)).j[0];assert.equal(shared.scope,'hours');assert.equal(shared.entries[0].rateCents,undefined);assert.equal(shared.entries[0].notes,undefined);
  await call('entries/'+id,'DELETE',undefined,m,404);
  await call('team/invite','POST',{email:'employee@test.example'},e,403);
  const code=(await call('team/invite','POST',{email:'employee@test.example'},m,201)).j.code;
  await call('team/join','POST',{code,consent:true},s,404);
  await call('team/join','POST',{code,consent:false},e,400);
  await call('team/join','POST',{code,consent:true},e);
  await call('team/join','POST',{code,consent:true},e,404);
  shared=(await call('team?status=pending&from=2026-12-20&to=2026-12-20','GET',undefined,m)).j[0];assert.equal(shared.scope,'manage');assert.equal(shared.entries[0].rateCents,5000);assert.equal(shared.entries[0].notes,undefined);
  assert.equal((await call('team?employee='+users.Stranger.j.user.id,'GET',undefined,m)).j.length,0);
  await call('entries/'+id+'/status','PATCH',{status:'completed'},o,404);
  await call('entries/'+id+'/status','PATCH',{status:'completed'},m);
  assert.equal((await call('team?status=completed','GET',undefined,m)).j[0].entries.length,1);
  assert.equal((await call('team?status=pending','GET',undefined,m)).j[0].entries.length,0);
  await call('entries/'+id,'PUT',{date,minutes:180,startTime:'09:00',endTime:'12:00',notes:'injected'},m);
  let current=(await call('entries','GET',undefined,e)).j[0];assert.equal(current.status,'completed');assert.equal(current.minutes,180);assert.equal(current.notes,'private note');assert.equal(current.rateCents,5000);
  await call('entries/'+id+'/status','PATCH',{status:'in_progress'},m);
  assert.equal((await call('entries?status=in_progress','GET',undefined,e)).j.length,1);
  const own=(await call('entries','POST',body,e,201)).j._id;
  await call('entries/'+own,'DELETE',undefined,e,403,{'Sec-Fetch-Site':'cross-site'});
  await call('entries/'+own,'DELETE',undefined,e); // reproduces bodyless DELETE
  const other=(await call('entries','POST',body,e,201)).j._id;
  await call('entries/'+other,'DELETE',{},m);
  const grant=(await call('managers','GET',undefined,e)).j[0]._id;await call('managers/'+grant,'DELETE',undefined,e);
  await call('entries/'+id,'DELETE',{},m,404);assert.deepEqual((await call('team','GET',undefined,m)).j,[]);
  await call('entries/'+id,'DELETE',undefined,e);assert.deepEqual((await call('entries','GET',undefined,e)).j,[]);
 }finally{await new Promise(r=>server.close(r));}
});
test('migration retains legacy hours-only access and interprets absent roles safely',async()=>{
 const db=testDB(),m=new ObjectId(),e=new ObjectId();
 await db.collection('users').insertOne({_id:m,name:'Legacy manager',email:'legacy-manager@test.example'});await db.collection('users').insertOne({_id:e,name:'Legacy employee',email:'legacy-employee@test.example'});
 await db.collection('shares').insertOne({manager:m,owner:e});
 await prepareTimesheets(db);
 assert.equal((await db.collection('users').findOne({_id:m})).role,'manager');
 assert.equal((await db.collection('users').findOne({_id:e})).role,undefined);
 assert.equal((await db.collection('shares').findOne({manager:m})).scope,undefined);
});
