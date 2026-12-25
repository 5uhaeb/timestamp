import {ObjectId} from 'mongodb';
import {randomBytes} from 'node:crypto';
import {digest} from './session.mjs';

export const roleOf=u=>u?.role==='manager'?'manager':'employee';
export const emailValid=e=>typeof e==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)&&e.length<255;
export const safeUser=u=>({id:String(u._id),email:u.email,name:u.name,role:roleOf(u)});
export const fail=(res,msg='Invalid input',status=400)=>res.status(status).json({error:msg});
export const oid=s=>typeof s==='string'&&/^[a-f0-9]{24}$/i.test(s)?new ObjectId(s):null;
export const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const statuses=['pending','in_progress','completed'];
const timeValid=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const toMinutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const same=(a,b)=>String(a)===String(b);
const statusOf=e=>e.status==='approved'?'completed':statuses.includes(e.status)?e.status:'pending';

export async function prepareTimesheets(db){
  await db.collection('entries').createIndex({owner:1,date:-1});
  await db.collection('shares').createIndex({manager:1,owner:1});
  await db.collection('teamInvites').createIndex({expires:1},{expireAfterSeconds:0});
  // Existing recipients already have hours-only grants. Recognize those legacy managers.
  const legacy=await db.collection('shares').distinct('manager');
  if(legacy.length)await db.collection('users').updateMany({_id:{$in:legacy},role:{$exists:false}},{$set:{role:'manager'}});
  // Missing employee roles and pending statuses are interpreted lazily; no destructive migration.
}
async function actor(db,req){return db.collection('users').findOne({_id:req.uid},{projection:{name:1,email:1,role:1}});}
async function manageableOwners(db,req){
  const user=await actor(db,req);
  if(roleOf(user)!=='manager')return [];
  const shares=await db.collection('shares').find({manager:req.uid,scope:'manage'}).toArray();
  if(!shares.length)return [];
  const members=await db.collection('users').find({_id:{$in:shares.map(s=>s.owner)},role:{$ne:'manager'}},{projection:{_id:1}}).toArray();
  return members.map(u=>u._id);
}
async function entryQuery(db,req,id,teamOnly=false){
  const owners=await manageableOwners(db,req);
  if(!teamOnly)owners.push(req.uid);
  return {_id:id,owner:{$in:owners}};
}
export function filterQuery(input={}){
  const {from,to,status}=input;
  if((from!==undefined&&from!==''&&!validDate(from))||(to!==undefined&&to!==''&&!validDate(to))||(from&&to&&from>to)||(status!==undefined&&status!==''&&status!=='all'&&!statuses.includes(status)))return null;
  const query={};
  if(from||to)query.date={...(from?{$gte:from}:{}),...(to?{$lte:to}:{})};
  if(status&&status!=='all')query.status=status==='pending'?{$in:['pending','rejected',null]}:status==='completed'?{$in:['completed','approved']}:status;
  return query;
}
function entryView(e,financial=true,includeNotes=true){
  const base={_id:e._id,owner:e.owner,date:e.date,client:e.client,project:e.project,projectName:e.projectName,task:e.task||'',minutes:e.minutes,startTime:e.startTime||'',endTime:e.endTime||'',status:statusOf(e)};
  return financial?{...base,rateCents:e.rateCents,...(includeNotes?{notes:e.notes||''}:{})}:base;
}
async function entryData(db,body,owner,previous){
  const {project,date,minutes,notes='',task='',startTime='',endTime=''}=body||{};
  const id=oid(project);
  if(!id||!validDate(date)||!Number.isInteger(minutes)||minutes<1||minutes>1440||typeof notes!=='string'||notes.length>2000||typeof task!=='string')return null;
  if(startTime!==''||endTime!==''){
    if(!timeValid(startTime)||!timeValid(endTime)||((toMinutes(endTime)-toMinutes(startTime)+1440)%1440||1440)!==minutes)return null;
  }
  const p=await db.collection('projects').findOne({_id:id,owner});
  if(!p||(task&&!((p.tasks||[]).includes(task))&&!(previous&&same(previous.project,id)&&previous.task===task)))return null;
  return {task,owner,project:id,date,minutes,notes,startTime,endTime,client:p.client,projectName:p.name,rateCents:previous&&same(previous.project,id)?previous.rateCents:p.rateCents,status:previous?statusOf(previous):'pending',updated:new Date(),reviewedBy:null,reviewedAt:null};
}
async function readEntries(db,query){
  const entries=await db.collection('entries').find(query).sort({date:-1,_id:-1}).limit(10001).toArray();
  if(entries.length>10000){const err=new Error('Select a narrower date range (maximum 10,000 entries).');err.status=422;throw err;}
  return entries;
}

export function initTimesheets(app,db){
  app.get('/api/entries',async(req,res)=>{
    const filter=filterQuery(req.query);if(!filter)return fail(res);
    res.json((await readEntries(db,{owner:req.uid,...filter})).map(e=>entryView(e)));
  });
  app.post('/api/entries',async(req,res)=>{
    const e=await entryData(db,req.body,req.uid);if(!e)return fail(res,'Check project, duration and start/end times');
    const r=await db.collection('entries').insertOne(e);res.status(201).json(entryView({...e,_id:r.insertedId}));
  });
  app.put('/api/entries/:id',async(req,res)=>{
    const id=oid(req.params.id);if(!id)return fail(res);
    const query=await entryQuery(db,req,id),old=await db.collection('entries').findOne(query);
    if(!old)return fail(res,'Entry not found or access denied',404);
    // Managers can edit time/date/task on existing employee projects, not impersonate an owner.
    const own=same(old.owner,req.uid);
    const input=own?req.body:{...req.body,project:String(old.project),task:old.task||'',notes:old.notes||''};
    const e=await entryData(db,input,old.owner,old);if(!e)return fail(res,'Check project, duration and start/end times');
    const result=await db.collection('entries').updateOne({_id:id,owner:old.owner,...(old.updated?{updated:old.updated}:{updated:{$exists:false}})},{$set:e});
    if(!result.matchedCount)return fail(res,'Entry changed. Refresh and try again.',409);
    res.json(entryView({...e,_id:id},true,own));
  });
  app.delete('/api/entries/:id',async(req,res)=>{
    const id=oid(req.params.id);if(!id)return fail(res);
    const result=await db.collection('entries').deleteOne(await entryQuery(db,req,id));
    if(!result.deletedCount)return fail(res,'Entry not found or access denied',404);
    res.json({ok:true});
  });
  app.patch('/api/entries/bulk/status',async(req,res)=>{
    const {ids,status}=req.body||{};
    if(!Array.isArray(ids)||!ids.length||ids.length>500||!ids.every(x=>oid(x))||!statuses.includes(status))return fail(res,'Select 1–500 entries and a valid status');
    const unique=[...new Set(ids)].map(oid),owners=[req.uid,...await manageableOwners(db,req)],query={_id:{$in:unique},owner:{$in:owners}};
    const found=await db.collection('entries').find(query).toArray();
    if(found.length!==unique.length)return fail(res,'One or more entries are unavailable or not authorized',404);
    const result=await db.collection('entries').updateMany(query,{$set:{status,reviewedBy:req.uid,reviewedAt:new Date(),updated:new Date()}});
    res.json({ok:result.matchedCount===unique.length,updated:result.matchedCount});
  });
  app.patch('/api/entries/:id/status',async(req,res)=>{
    const id=oid(req.params.id),status=req.body?.status;
    if(!id||!statuses.includes(status))return fail(res);
    const result=await db.collection('entries').updateOne(await entryQuery(db,req,id),{$set:{status,reviewedBy:req.uid,reviewedAt:new Date(),updated:new Date()}});
    if(!result.matchedCount)return fail(res,'Entry not found or access denied',404);
    res.json({ok:true,status});
  });
  app.get('/api/managers',async(req,res)=>res.json(await db.collection('shares').find({owner:req.uid},{projection:{email:1,scope:1}}).toArray()));
  app.post('/api/managers',async(req,res)=>{
    const email=req.body?.email;if(!emailValid(email))return fail(res);
    const manager=await db.collection('users').findOne({email:email.toLowerCase()});
    if(!manager||roleOf(manager)!=='manager'||same(manager._id,req.uid))return fail(res,'Manager must have a separate manager account');
    await db.collection('shares').updateOne({owner:req.uid,manager:manager._id},{$setOnInsert:{scope:'hours'},$set:{email:manager.email}},{upsert:true});
    res.json({ok:true});
  });
  app.delete('/api/managers/:id',async(req,res)=>{
    const id=oid(req.params.id);if(!id)return fail(res);
    const share=await db.collection('shares').findOne({_id:id,owner:req.uid});
    if(share)await db.collection('shares').deleteMany({owner:req.uid,manager:share.manager});res.json({ok:true});
  });
  app.post('/api/team/become-manager',async(req,res)=>{
    if((await db.collection('shares').findOne({owner:req.uid,scope:'manage'})))return fail(res,'Revoke full manager access before changing your role.',409);
    await db.collection('users').updateOne({_id:req.uid},{$set:{role:'manager'}});res.json({ok:true});
  });
  app.post('/api/team/invite',async(req,res)=>{
    const user=await actor(db,req);if(roleOf(user)!=='manager')return fail(res,'Manager access required',403);
    const email=req.body?.email;if(!emailValid(email)||email.toLowerCase()===user.email)return fail(res,'Enter a separate employee email');
    const code=randomBytes(18).toString('base64url');
    await db.collection('teamInvites').insertOne({_id:digest(code),manager:req.uid,email:email.toLowerCase(),expires:new Date(Date.now()+7*86400000)});
    res.status(201).json({code});
  });
  app.post('/api/team/join',async(req,res)=>{
    const user=await actor(db,req),code=req.body?.code;
    if(roleOf(user)!=='employee'||typeof code!=='string'||! /^[A-Za-z0-9_-]{24}$/.test(code)||req.body?.consent!==true)return fail(res,'Employee account and explicit consent required');
    const invite=await db.collection('teamInvites').findOneAndDelete({_id:digest(code),email:user.email,expires:{$gt:new Date()}});
    if(!invite)return fail(res,'Invalid, expired or already used invitation',404);
    const manager=await db.collection('users').findOne({_id:invite.manager});
    if(roleOf(manager)!=='manager'||same(manager._id,req.uid))return fail(res,'Manager unavailable');
    await db.collection('shares').updateOne({owner:req.uid,manager:manager._id},{$set:{email:manager.email,scope:'manage',granted:new Date()}},{upsert:true});
    res.json({ok:true});
  });
  app.get('/api/team',async(req,res)=>{
    const user=await actor(db,req);if(roleOf(user)!=='manager')return fail(res,'Manager access required',403);
    const filter=filterQuery(req.query);if(!filter)return fail(res);
    const employee=req.query.employee;
    if(employee&&(!oid(employee)))return fail(res);
    const shares=await db.collection('shares').find({manager:req.uid,...(employee?{owner:oid(employee)}:{})}).toArray();
    const members=await db.collection('users').find({_id:{$in:shares.map(s=>s.owner)}},{projection:{name:1,email:1,role:1}}).toArray();
    const allEntries=await readEntries(db,{owner:{$in:members.map(m=>m._id)},...filter});
    const result=members.map(m=>{
      const manage=roleOf(m)==='employee'&&shares.some(s=>same(s.owner,m._id)&&s.scope==='manage');
      return {id:String(m._id),name:m.name,email:m.email,scope:manage?'manage':'hours',entries:allEntries.filter(e=>same(e.owner,m._id)).map(e=>entryView(e,manage,false))};
    });
    res.json(result);
  });
}
