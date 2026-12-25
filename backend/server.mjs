import {initTimesheets,prepareTimesheets,emailValid,safeUser,fail,oid} from './timesheets.mjs';
import {initReporting} from './reporting.mjs';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import {MongoClient,ObjectId} from 'mongodb';
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {digest,newSession,SESSION_MS,setSessionCookie,clearSessionCookie,requireSession} from './session.mjs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export function createApp(db){
const app=express();app.disable('x-powered-by');app.set('trust proxy',1);app.use(helmet());app.use(express.json({limit:'32kb'}));
app.get('/health',(_,res)=>res.json({status:'ok',database:db?'connected':'unconfigured'}));
app.use('/integration',rateLimit({windowMs:60000,limit:60}));
initReporting(app,db,'worker');
app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');if(!db)return res.status(503).json({error:'Database not configured'});next()});
app.use('/api/auth',rateLimit({windowMs:900000,limit:20}));
app.post('/api/auth/register',async(req,res)=>{let {email,password,name,role='employee'}=req.body||{};if(!['employee','manager'].includes(role))return fail(res,'Invalid role'); if(!emailValid(email)||typeof password!=='string'||password.length<12||password.length>128||typeof name!=='string'||!name.trim()||name.length>100)return fail(res);email=email.toLowerCase();const salt=randomBytes(16).toString('hex');try{await db.collection('users').insertOne({email,name:name.trim(),role,salt,hash:scryptSync(password,salt,64).toString('hex'),created:new Date()});res.status(201).json({ok:true})}catch(e){if(e.code===11000)return fail(res,'Account unavailable',409);throw e}});
app.post('/api/auth/login',async(req,res)=>{let {email,password}=req.body;if(!emailValid(email)||typeof password!=='string'||password.length>128)return fail(res,'Invalid credentials',401);const u=await db.collection('users').findOne({email:email.toLowerCase()});const candidate=scryptSync(password,u?.salt||'invalid',64);if(!u||!timingSafeEqual(candidate,Buffer.from(u.hash,'hex')))return fail(res,'Invalid credentials',401);const token=newSession();await db.collection('sessions').insertOne({_id:digest(token),user:u._id,role:safeUser(u).role,expires:new Date(Date.now()+SESSION_MS)});setSessionCookie(res,token);res.json({token,user:safeUser(u)})});
app.use('/api',(req,res,next)=>requireSession(db)(req,res,next));
app.get('/api/me',async(req,res)=>{const u=await db.collection('users').findOne({_id:req.uid});if(!u){await db.collection('sessions').deleteOne({_id:req.session});clearSessionCookie(res);return fail(res,'Session expired',401);}res.json({user:safeUser(u)});});
app.post('/api/logout',async(req,res)=>{await db.collection('sessions').deleteOne({_id:req.session});clearSessionCookie(res);res.json({ok:true})});
app.get('/api/projects',async(req,res)=>res.json(await db.collection('projects').find({owner:req.uid}).toArray()));
app.post('/api/projects',async(req,res)=>{const {name,rate,client=name}=req.body;if(typeof client!=='string'||!client.trim()||client.length>120||typeof name!=='string'||!name.trim()||name.length>120||typeof rate!=='number'||!Number.isFinite(rate)||rate<0||rate>100000)return fail(res);const p={owner:req.uid,client:client.trim(),name:name.trim(),rateCents:Math.round(rate*100)};const r=await db.collection('projects').insertOne(p);res.status(201).json({_id:r.insertedId,...p})});
app.patch('/api/me',async(req,res)=>{const name=req.body?.name;if(typeof name!=='string'||!name.trim()||name.length>100)return fail(res,'Invalid name');await db.collection('users').updateOne({_id:req.uid},{$set:{name:name.trim()}});res.json({user:safeUser(await db.collection('users').findOne({_id:req.uid}))});});
app.put('/api/projects/:id',async(req,res)=>{const id=oid(req.params.id),{name,rate,tasks,paymentDays,paymentTime}=req.body||{};if(!id||typeof name!=='string'||!name.trim()||name.length>120||typeof rate!=='number'||!Number.isFinite(rate)||rate<0||rate>100000)return fail(res);if(tasks!==undefined&&(!Array.isArray(tasks)||tasks.length>200||tasks.some(t=>typeof t!=='string'||!t.trim()||t.length>120)))return fail(res,'Invalid tasks');if(paymentDays!==undefined&&(!Number.isInteger(paymentDays)||paymentDays<1||paymentDays>365))return fail(res,'Invalid payment interval');if(paymentTime!==undefined&&(typeof paymentTime!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(paymentTime)))return fail(res,'Invalid payment time');const r=await db.collection('projects').updateOne({_id:id,owner:req.uid},{$set:{name:name.trim(),rateCents:Math.round(rate*100),...(tasks!==undefined?{tasks:[...new Set(tasks.map(t=>t.trim()))]}:{}),...(paymentDays!==undefined?{paymentDays}:{}),...(paymentTime!==undefined?{paymentTime}:{})}});if(!r.matchedCount)return fail(res,'Project not found',404);res.json({ok:true});});
app.put('/api/projects/:id/tasks',async(req,res)=>{const id=oid(req.params.id),{oldName,name}=req.body||{};if(!id||typeof oldName!=='string'||typeof name!=='string'||!name.trim()||name.length>120)return fail(res);const p=await db.collection('projects').findOne({_id:id,owner:req.uid});if(!p||!p.tasks?.includes(oldName))return fail(res,'Task not found',404);if(oldName!==name.trim()&&p.tasks.includes(name.trim()))return fail(res,'Task already exists',409);const r=await db.collection('projects').updateOne({_id:id,owner:req.uid,tasks:p.tasks},{$set:{tasks:p.tasks.map(t=>t===oldName?name.trim():t)}});if(!r.matchedCount)return fail(res,'Project changed; refresh',409);res.json({ok:true});});
initTimesheets(app,db);
app.post('/api/projects/:id/tasks',async(req,res)=>{const id=oid(req.params.id),name=req.body.name;if(!id||typeof name!=='string'||!name.trim()||name.length>120)return fail(res);const r=await db.collection('projects').updateOne({_id:id,owner:req.uid},{$addToSet:{tasks:name.trim()}});res.status(r.matchedCount?200:404).json({ok:!!r.matchedCount})});
initReporting(app,db,'user');
app.use((err,req,res,next)=>{console.error(err.name);res.status(err.status===422?422:500).json({error:err.status===422?err.message:'Internal error'})});
return app;
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 const uri=process.env.MONGODB_URI;let db;
 if(uri){const client=new MongoClient(uri,{serverSelectionTimeoutMS:5000});await client.connect();db=client.db('timestamp');await db.collection('users').createIndex({email:1},{unique:true});await db.collection('sessions').createIndex({expires:1},{expireAfterSeconds:0});await db.collection('users').createIndex({reportToken:1},{sparse:true,unique:true});await db.collection('reportJobs').createIndex({owner:1,status:1,created:1});await prepareTimesheets(db);}
 createApp(db).listen(process.env.PORT||3000,'0.0.0.0');
}


