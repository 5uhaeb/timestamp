import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSettings,dueReports } from './reporting.mjs';
const now=new Date('2026-12-19T05:00:00Z');
const base={email:'recipient@example.com',folder:'https://drive.google.com/drive/folders/test-id',weekly:true,monthly:true,drive:true,timezone:'Asia/Kolkata',emailDays:7,driveDays:2,emailTime:'09:00',driveTime:'10:00'};
test('valid settings and stable anchors',()=>{const s=normalizeSettings(base,{},now);assert.equal(s.emailAnchor,'2026-12-19');assert.equal(normalizeSettings(base,s,new Date('2026-12-20')).emailAnchor,s.emailAnchor)});
test('reject malicious destinations, bad intervals and invalid zone',()=>{for(const x of [{email:'x@a.com,y@b.com'},{folder:'https://evil.example/folders/abc'},{emailDays:0},{timezone:'invalid-zone'},{emailTime:'24:00'}])assert.equal(normalizeSettings({...base,...x},{},now),null)});
test('weekly range is Sunday to Saturday',()=>{const s=normalizeSettings(base,{},now);const j=dueReports(s,new Date('2026-12-27T06:00:00Z')).find(j=>j.period==='interval'&&j.kind==='email');assert.equal(j.from,'2026-12-20');assert.equal(j.to,'2026-12-26')});
test('monthly range crosses year correctly',()=>{const s=normalizeSettings(base,{},now);const j=dueReports(s,new Date('2027-01-01T04:00:00Z')).find(j=>j.period==='monthly'); assert.equal(j.from,'2026-12-01');assert.equal(j.to,'2026-12-31')});
test('schedule respects separate time and frequency',()=>{const s=normalizeSettings(base,{},now);assert.equal(dueReports(s,new Date('2026-12-21T04:00:00Z')).some(j=>j.kind==='drive'),false);assert.equal(dueReports(s,new Date('2026-12-21T05:00:00Z')).some(j=>j.kind==='drive'),true)});
import { createHash,randomBytes } from 'node:crypto';
import { destinationKey,isApproved,workerAuthorized,initReporting } from './reporting.mjs';
import express from 'express';
import { ObjectId } from 'mongodb';
test('central worker authenticates only with private secret, never verifier or legacy client token',()=>{
 const secret=randomBytes(32).toString('hex'), hash=createHash('sha256').update(secret).digest('hex');
 assert.equal(workerAuthorized(secret,hash),true);
 assert.equal(workerAuthorized(hash,hash),false);
 assert.equal(workerAuthorized(randomBytes(32).toString('hex'),hash),false);
 assert.equal(workerAuthorized(secret,''),false);
});
test('operator approval is bound to exact recipient and folder, not editable schedule',()=>{
 const u={reporting:base,reportingApproval:{key:destinationKey(base)}};
 assert.equal(isApproved(u),true);
 assert.equal(isApproved({...u,reporting:{...base,emailDays:30}}),true);
 assert.equal(isApproved({...u,reporting:{...base,email:'other@example.com'}}),false);
 assert.equal(isApproved({...u,reporting:{...base,folder:'https://drive.google.com/drive/folders/other'}}),false);
 assert.equal(isApproved({reporting:base,reportToken:'legacy'}),false);
});
test('central claim scopes report rows to the owning approved account and blocks legacy worker tokens',async()=>{
 const secret=randomBytes(32).toString('hex');process.env.TIMESTAMP_WORKER_HASH=createHash('sha256').update(secret).digest('hex');
 const approved={_id:new ObjectId(),reporting:{...base,weekly:false,monthly:false,drive:false},reportingApproval:{key:destinationKey(base)}};
 const denied={_id:new ObjectId(),reporting:base};
 const job={_id:'a'.repeat(64),owner:approved._id,kind:'email',period:'manual',recipient:base.email,from:'2026-12-01',to:'2026-12-19'};
 let rowOwner,projection,claimed=false,lookup;
 const db={collection(name){return ({
  users:{find(){return {toArray:async()=>[approved,denied]}},findOne:async(q)=>{lookup=q._id;return approved;}},
  reportJobs:{updateMany:async()=>{},findOneAndUpdate:async(q,u)=>{assert.deepEqual(q.owner.$in,[approved._id]);if(claimed)return null;claimed=true;return {...job,claimId:u.$set.claimId}},countDocuments:async()=>0,updateOne:async()=>({matchedCount:1})},
  reportingState:{updateOne:async()=>{}},
  entries:{find(q,opts){rowOwner=q.owner;projection=opts.projection;return {sort(){return this},limit(){return this},toArray:async()=>[{date:'2026-12-19',minutes:60,client:'A'}]}}}
 })[name]}};
 const app=express();app.use(express.json());initReporting(app,db,'worker');
 const server=app.listen(0);await new Promise(resolve=>server.on('listening',resolve));
 const url='http://127.0.0.1:'+server.address().port;
 try{
  const call=(path,t,body={})=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify(body)});
  assert.equal((await call('/integration/claim',randomBytes(32).toString('hex'))).status,401);
  const r=await call('/integration/claim',secret),data=await r.json();assert.equal(r.status,200);assert.equal(data.job.recipient,base.email);assert.equal(data.job.rows.length,1);assert.equal(String(rowOwner),String(approved._id));assert.equal(String(lookup),String(approved._id));assert.equal(projection.rateCents,undefined);assert.equal(projection.notes,undefined);
  assert.equal((await call('/integration/result',secret,{id:data.job.id,claimId:'wrong',ok:true})).status,400);
  assert.equal((await call('/integration/result',secret,{id:data.job.id,claimId:data.job.claimId,ok:true})).status,200);
 }finally{server.close();delete process.env.TIMESTAMP_WORKER_HASH;}
});
