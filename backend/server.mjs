import {initReporting} from './reporting.mjs';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import {MongoClient,ObjectId} from 'mongodb';
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {digest,newSession,SESSION_MS,setSessionCookie,clearSessionCookie,requireSession} from './session.mjs';
const app=express();app.disable('x-powered-by');app.set('trust proxy',1);app.use(helmet());app.use(express.json({limit:'32kb'}));
const uri=process.env.MONGODB_URI;
let db;
if(uri){const client=new MongoClient(uri,{serverSelectionTimeoutMS:5000});await client.connect();db=client.db('timestamp');await db.collection('users').createIndex({email:1},{unique:true});await db.collection('sessions').createIndex({expires:1},{expireAfterSeconds:0});await db.collection('users').createIndex({reportToken:1},{sparse:true,unique:true});await db.collection('reportJobs').createIndex({owner:1,status:1,created:1});}
app.get('/health',(_,res)=>res.json({status:'ok',database:db?'connected':'unconfigured'}));
app.use('/integration',rateLimit({windowMs:60000,limit:60}));
initReporting(app,db,'worker');
app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');if(!db)return res.status(503).json({error:'Database not configured'});next()});
app.use('/api/auth',rateLimit({windowMs:900000,limit:20}));
const emailValid=e=>typeof e==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)&&e.length<255;
const safeUser=u=>({id:String(u._id),email:u.email,name:u.name,role:u.role||'employee'});
const fail=(res,msg='Invalid input',status=400)=>res.status(status).json({error:msg});
app.post('/api/auth/register',async(req,res)=>{let {email,password,name,role='employee'}=req.body; if(!['employee','manager'].includes(role))return fail(res,'Invalid role'); if(!emailValid(email)||typeof password!=='string'||password.length<12||password.length>128||typeof name!=='string'||!name.trim()||name.length>100)return fail(res);email=email.toLowerCase();const salt=randomBytes(16).toString('hex');try{await db.collection('users').insertOne({email,name:name.trim(),role,salt,hash:scryptSync(password,salt,64).toString('hex'),created:new Date()});res.status(201).json({ok:true})}catch(e){if(e.code===11000)return fail(res,'Account unavailable',409);throw e}});
app.post('/api/auth/login',async(req,res)=>{let {email,password}=req.body;if(!emailValid(email)||typeof password!=='string'||password.length>128)return fail(res,'Invalid credentials',401);const u=await db.collection('users').findOne({email:email.toLowerCase()});const candidate=scryptSync(password,u?.salt||'invalid',64);if(!u||!timingSafeEqual(candidate,Buffer.from(u.hash,'hex')))return fail(res,'Invalid credentials',401);const token=newSession();await db.collection('sessions').insertOne({_id:digest(token),user:u._id,expires:new Date(Date.now()+SESSION_MS)});setSessionCookie(res,token);res.json({token,user:safeUser(u)})});
app.use('/api',(req,res,next)=>requireSession(db)(req,res,next));
app.get('/api/me',async(req,res)=>{const u=await db.collection('users').findOne({_id:req.uid});if(!u){await db.collection('sessions').deleteOne({_id:req.session});clearSessionCookie(res);return fail(res,'Session expired',401);}res.json({user:safeUser(u)});});
app.post('/api/logout',async(req,res)=>{await db.collection('sessions').deleteOne({_id:req.session});clearSessionCookie(res);res.json({ok:true})});
app.get('/api/projects',async(req,res)=>res.json(await db.collection('projects').find({owner:req.uid}).toArray()));
app.post('/api/projects',async(req,res)=>{const {client,name,rate}=req.body;if(typeof client!=='string'||!client.trim()||client.length>120||typeof name!=='string'||!name.trim()||name.length>120||typeof rate!=='number'||!Number.isFinite(rate)||rate<0||rate>100000)return fail(res);const p={owner:req.uid,client:client.trim(),name:name.trim(),rateCents:Math.round(rate*100)};const r=await db.collection('projects').insertOne(p);res.status(201).json({_id:r.insertedId,...p})});
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
async function entryScope(uid){const u=await db.collection('users').findOne({_id:uid},{projection:{role:1}});const owners=[uid];if(u?.role==='manager'){const shares=await db.collection('shares').find({manager:uid}).toArray();owners.push(...shares.map(s=>s.owner));}return {owner:{$in:owners}};}
const oid=s=>typeof s==='string'&&/^[a-f0-9]{24}$/i.test(s)?new ObjectId(s):null;
async function entry(req,res){const {project,date,minutes,notes='',task=''}=req.body;const id=oid(project);if(!id||!validDate(date)||!Number.isInteger(minutes)||minutes<1||minutes>1440||typeof notes!=='string'||notes.length>2000)return null;const p=await db.collection('projects').findOne({_id:id,owner:req.uid});if(!p||typeof task!=='string'||(task&&!((p.tasks||[]).includes(task))))return null;return {task,owner:req.uid,project:id,date,minutes,notes,client:p.client,projectName:p.name,rateCents:p.rateCents}}
app.get('/api/entries',async(req,res)=>res.json(await db.collection('entries').find({owner:req.uid}).sort({date:-1}).limit(10000).toArray()));
app.post('/api/entries',async(req,res)=>{const e=await entry(req,res);if(!e)return fail(res);const r=await db.collection('entries').insertOne(e);res.status(201).json({_id:r.insertedId,...e})});
app.put('/api/entries/:id',async(req,res)=>{const id=oid(req.params.id),e=await entry(req,res);if(!id||!e)return fail(res);const r=await db.collection('entries').updateOne({_id:id,owner:req.uid},{$set:e});res.status(r.matchedCount?200:404).json({ok:!!r.matchedCount})});
app.delete('/api/entries/:id',async(req,res)=>{const id=oid(req.params.id);if(!id)return fail(res);const r=await db.collection('entries').deleteOne({_id:id,...await entryScope(req.uid)});if(!r.deletedCount)return fail(res,'Entry not found or access denied',404);res.json({ok:true})});
app.post('/api/projects/:id/tasks',async(req,res)=>{const id=oid(req.params.id),name=req.body.name;if(!id||typeof name!=='string'||!name.trim()||name.length>120)return fail(res);const r=await db.collection('projects').updateOne({_id:id,owner:req.uid},{$addToSet:{tasks:name.trim()}});res.status(r.matchedCount?200:404).json({ok:!!r.matchedCount})});
initReporting(app,db,'user');
app.get('/api/managers',async(req,res)=>res.json(await db.collection('shares').find({owner:req.uid},{projection:{email:1}}).toArray()));
app.post('/api/managers',async(req,res)=>{const email=req.body.email;if(!emailValid(email))return fail(res);const manager=await db.collection('users').findOne({email:email.toLowerCase()});if(!manager||manager.role!=='manager'||manager._id.equals(req.uid))return fail(res,'Manager must have a separate account');await db.collection('shares').updateOne({owner:req.uid,manager:manager._id},{$set:{email:manager.email}}, {upsert:true});res.json({ok:true})});
app.delete('/api/managers/:id',async(req,res)=>{const id=oid(req.params.id);if(!id)return fail(res);await db.collection('shares').deleteOne({_id:id,owner:req.uid});res.json({ok:true})});
app.get('/api/team',async(req,res)=>{const actor=await db.collection('users').findOne({_id:req.uid});if(actor?.role!=='manager')return res.json([]);const shares=await db.collection('shares').find({manager:req.uid}).toArray();const result=[];for(const share of shares){const user=await db.collection('users').findOne({_id:share.owner},{projection:{name:1}});const entries=await db.collection('entries').find({owner:share.owner},{projection:{_id:0,date:1,client:1,projectName:1,task:1,minutes:1}}).sort({date:-1}).toArray();result.push({name:user?.name||'Employee',entries})}res.json(result)});
app.use((err,req,res,next)=>{console.error(err.name);res.status(500).json({error:'Internal error'})});
app.listen(process.env.PORT||3000,'0.0.0.0');

