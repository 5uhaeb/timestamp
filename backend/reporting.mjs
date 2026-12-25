import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { DateTime } from 'luxon';
const hash = s => createHash('sha256').update(s).digest('hex');
const emailOK = s => typeof s==='string' && s.length<255 && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(s);
const dateOK = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && DateTime.fromISO(s).isValid;
const folderID = s => typeof s==='string' && s.match(/^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)(?:\?[^\s]*)?$/)?.[1];
const timeOK = s => typeof s==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
const intervalOK = n => Number.isInteger(n)&&n>=1&&n<=365;
const err = (res,error,status=400)=>res.status(status).json({error});
export function normalizeSettings(x,previous={},now=new Date()){
  const {folder='',email='',weekly=false,monthly=false,drive=false,emailDays=7,driveDays=7,emailTime='09:00',driveTime='09:00',timezone='Asia/Kolkata'}=x;
  if(typeof folder!=='string'||(folder&&!folderID(folder))||typeof email!=='string'||(email&&!emailOK(email))||[weekly,monthly,drive].some(v=>typeof v!=='boolean')||!intervalOK(emailDays)||!intervalOK(driveDays)||!timeOK(emailTime)||!timeOK(driveTime)||typeof timezone!=='string'||!DateTime.now().setZone(timezone).isValid||((weekly||monthly)&&!email)||(drive&&!folder))return null;
  const today=DateTime.fromJSDate(now).setZone(timezone).toISODate();
  return {folder,email:email.trim().toLowerCase(),weekly,monthly,drive,emailDays,driveDays,emailTime,driveTime,timezone,
    emailAnchor: previous.weekly&&previous.emailDays===emailDays&&previous.timezone===timezone&&previous.emailAnchor||today,
    driveAnchor: previous.drive&&previous.driveDays===driveDays&&previous.timezone===timezone&&previous.driveAnchor||today};
}
export function dueReports(s,now=new Date()){
  const d=DateTime.fromJSDate(now).setZone(s.timezone||'Asia/Kolkata');if(!d.isValid)return [];
  const day=d.startOf('day'), today=day.toISODate(), time=d.toFormat('HH:mm'), out=[];
  for(const [kind,enabled,days,anchor,at] of [['email',s.weekly,s.emailDays||7,s.emailAnchor,s.emailTime||'09:00'],['drive',s.drive,s.driveDays||7,s.driveAnchor,s.driveTime||'09:00']]){
    if(!enabled||!anchor||time<at)continue;
    const n=Math.round(day.diff(DateTime.fromISO(anchor,{zone:d.zoneName}),'days').days);
    const end=days===7?day.minus({days:day.weekday%7}):day.minus({days:n%days});
    if(days===7?end.toISODate()<=anchor:n<days)continue;
    // Seven-day reports always cover the most recently completed Sunday-Saturday week.
    const boundary=end;
    out.push({kind,period:'interval',from:boundary.minus({days}).toISODate(),to:boundary.minus({days:1}).toISODate(),key:kind+':'+end.toISODate()});
  }
  if(s.monthly&&time>=(s.emailTime||'09:00')){
    const end=day.startOf('month');out.push({kind:'email',period:'monthly',from:end.minus({months:1}).toISODate(),to:end.minus({days:1}).toISODate(),key:'monthly:'+end.toISODate()});
  }
  return out;
}
// The operator explicitly approves each account/destination pair. A public
// registration cannot turn the shared Gmail account into an open mail relay.
export function destinationKey(s={}) {
  return hash(JSON.stringify([String(s.email||'').toLowerCase(),folderID(s.folder)||'']));
}
export function isApproved(u) {
  return !!u.reportingApproval && u.reportingApproval.key===destinationKey(u.reporting);
}
export function workerAuthorized(token,expected=process.env.TIMESTAMP_WORKER_HASH) {
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||typeof expected!=='string'||!/^[a-f0-9]{64}$/.test(expected))return false;
  return timingSafeEqual(Buffer.from(hash(token),'hex'),Buffer.from(expected,'hex'));
}
const workerConfigured=()=>/^[a-f0-9]{64}$/.test(process.env.TIMESTAMP_WORKER_HASH||'');
const jobMatches=(j,u)=>isApproved(u)&&(j.kind==='email'?j.recipient===u.reporting?.email:j.kind==='drive'&&j.folder===folderID(u.reporting?.folder));
export function initReporting(app,db,phase){
  if(!db)return;
  const users=db.collection('users'),jobs=db.collection('reportJobs'),state=db.collection('reportingState');
  const getUser=req=>users.findOne({_id:req.uid});
  const enqueue=async(u,job)=>{
    const s=u.reporting||{},recipient=job.kind==='email'?s.email:undefined,folder=job.kind==='drive'?folderID(s.folder):undefined;
    if(!isApproved(u)||(job.kind==='email'?!emailOK(recipient):!folder))return;
    const _id=hash(String(u._id)+':'+destinationKey(s)+':'+job.key);
    await jobs.updateOne({_id},{$setOnInsert:{owner:u._id,kind:job.kind,period:job.period,from:job.from,to:job.to,recipient,folder,status:'queued',attempts:0,created:new Date()}},{upsert:true});return _id;
  };
  if(phase==='worker'){
    app.use('/integration',async(req,res,next)=>{
      const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      if(!workerAuthorized(token))return err(res,'Unauthorized',401);
      res.set('Cache-Control','no-store');next();
    });
    app.post('/integration/clients',async(req,res)=>{
      const all=await users.find({$or:[{'reporting.email':{$type:'string',$ne:''}},{'reporting.folder':{$type:'string',$ne:''}}]},{projection:{email:1,name:1,reporting:1,reportingApproval:1}}).sort({_id:1}).limit(500).toArray();
      res.json({clients:all.map(u=>({id:String(u._id),account:u.email,name:u.name,email:u.reporting?.email||'',folder:u.reporting?.folder||'',key:destinationKey(u.reporting),approved:isApproved(u)}))});
    });
    app.post('/integration/approve',async(req,res)=>{
      const {id,key}=req.body;
      if(typeof id!=='string'||!ObjectId.isValid(id)||typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))return err(res,'Invalid request');
      const u=await users.findOne({_id:new ObjectId(id)});
      if(!u||key!==destinationKey(u.reporting)||!(u.reporting?.email||folderID(u.reporting?.folder)))return err(res,'Client settings changed; review again',409);
      const result=await users.updateOne({_id:u._id,reporting:u.reporting},{$set:{reportingApproval:{key,at:new Date()}}});
      if(!result.matchedCount)return err(res,'Client settings changed; review again',409);
      res.json({ok:true});
    });
    app.post('/integration/revoke',async(req,res)=>{
      const {id}=req.body;if(typeof id!=='string'||!ObjectId.isValid(id))return err(res,'Invalid account');
      const owner=new ObjectId(id);await users.updateOne({_id:owner},{$unset:{reportingApproval:''}});
      await jobs.updateMany({owner,status:'queued'},{$set:{status:'cancelled',error:'Reporting access revoked'}});res.json({ok:true});
    });
    app.post('/integration/claim',async(req,res)=>{
      const now=new Date();await state.updateOne({_id:'google'},{$set:{heartbeat:now}},{upsert:true});
      // Schedule only operator-approved accounts; process one combined durable queue.
      const approved=await users.find({'reportingApproval.key':{$type:'string'}},{projection:{reporting:1,reportingApproval:1}}).toArray();
      const eligible=approved.filter(isApproved),byOwner=new Map(eligible.map(u=>[String(u._id),u]));
      for(const u of eligible)for(const job of dueReports(u.reporting||{},now))await enqueue(u,job);
      await jobs.updateMany({kind:'drive',status:'processing',leaseUntil:{$lt:now},attempts:{$lt:3}},{$set:{status:'queued',error:'Retrying interrupted Drive delivery'},$unset:{leaseUntil:'',claimId:''}});
      await jobs.updateMany({status:'processing',leaseUntil:{$lt:now}},{$set:{status:'review',error:'Delivery outcome unknown; review before retrying'}});
      if(!eligible.length)return res.json({job:null});
      // Drop obsolete jobs rather than releasing stale destinations to the worker.
      for(let i=0;i<20;i++){
        const claimId=randomBytes(16).toString('hex');
        const j=await jobs.findOneAndUpdate({owner:{$in:eligible.map(u=>u._id)},status:'queued',...(req.body?.canEmail===false?{kind:'drive'}:{})},{$set:{status:'processing',claimId,leaseUntil:new Date(+now+15*60000)},$inc:{attempts:1}},{sort:{created:1},returnDocument:'after'});
        if(!j)return res.json({job:null});
        const u=await users.findOne({_id:j.owner},{projection:{reporting:1,reportingApproval:1}});
        if(!u||!byOwner.has(String(j.owner))||!jobMatches(j,u)){
          await jobs.updateOne({_id:j._id,claimId},{$set:{status:'cancelled',error:'Reporting destination changed'},$unset:{leaseUntil:'',claimId:''}});continue;
        }
        // Limit central delivery to five email attempts per approved account/day.
        if(j.kind==='email'){
          const dayStart=new Date(+now-24*3600000);
          const recent=await jobs.countDocuments({owner:j.owner,kind:'email',finished:{$gte:dayStart},status:{$in:['delivered','failed']}});
          if(recent>=5){await jobs.updateOne({_id:j._id,claimId},{$set:{status:'failed',finished:now,error:'Daily email limit reached; retry tomorrow'},$unset:{leaseUntil:'',claimId:''}});continue;}
        }
        const rows=await db.collection('entries').find({owner:j.owner,date:{$gte:j.from,$lte:j.to}},{projection:{_id:0,date:1,client:1,projectName:1,task:1,minutes:1}}).sort({date:1}).limit(10001).toArray();
        if(rows.length>10000){await jobs.updateOne({_id:j._id,claimId},{$set:{status:'failed',finished:now,error:'Report exceeds 10,000 rows'},$unset:{leaseUntil:'',claimId:''}});continue;}
        res.json({job:{id:j._id,claimId,kind:j.kind,period:j.period,recipient:j.recipient,folder:j.folder,from:j.from,to:j.to,rows}});return;
      }res.json({job:null});
    });
    app.post('/integration/result',async(req,res)=>{
      const {id,claimId,ok,error,link}=req.body;if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||typeof claimId!=='string'||!/^[a-f0-9]{32}$/.test(claimId)||typeof ok!=='boolean')return err(res,'Invalid result');
      const result=await jobs.updateOne({_id:id,claimId,status:'processing'},{$set:{status:ok?'delivered':'failed',finished:new Date(),error:ok?'':String(error||'Delivery failed').slice(0,300),link:ok&&typeof link==='string'&&/^https:\/\/docs\.google\.com\/spreadsheets\//.test(link)?link:''},$unset:{leaseUntil:'',claimId:''}});
      res.json({ok:!!result.matchedCount});
    });return;
  }
  app.get('/api/settings',async(req,res)=>res.json((await getUser(req)).reporting||{}));
  app.put('/api/settings',async(req,res)=>{
    const u=await getUser(req),s=normalizeSettings(req.body,u.reporting);if(!s)return err(res,'Check reporting destination, interval, time and timezone');
    const changed=destinationKey(u.reporting)!==destinationKey(s);
    await users.updateOne({_id:req.uid},{$set:{reporting:s},...(changed?{$unset:{reportingApproval:''}}:{})});
    if(changed||u.reporting?.weekly!==s.weekly||u.reporting?.drive!==s.drive||u.reporting?.monthly!==s.monthly)await jobs.updateMany({owner:req.uid,status:'queued'},{$set:{status:'cancelled',error:'Reporting preferences changed'}});
    res.json({ok:true,approved:!changed&&isApproved(u)});
  });
  app.get('/api/notifier/status',async(req,res)=>{
    const u=await getUser(req),s=await state.findOne({_id:'google'});
    res.json({configured:workerConfigured(),connected:workerConfigured()&&!!s?.heartbeat&&Date.now()-+s.heartbeat<1800000,approved:isApproved(u),hasDestination:!!(u.reporting?.email||u.reporting?.folder),lastSeen:s?.heartbeat||null});
  });
  app.post('/api/reports/retry',async(req,res)=>{
    const id=req.body.id;if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))return err(res,'Invalid job');
    const u=await getUser(req),job=await jobs.findOne({_id:id,owner:req.uid,status:'failed',attempts:{$lt:3}});
    if(!job||!jobMatches(job,u))return err(res,'Cannot retry this job');
    await jobs.updateOne({_id:id,owner:req.uid,status:'failed'},{$set:{status:'queued',error:''}});res.json({ok:true});
  });
  app.get('/api/reports/history',async(req,res)=>res.json(await jobs.find({owner:req.uid},{projection:{owner:0,recipient:0,folder:0,claimId:0}}).sort({created:-1}).limit(30).toArray()));
  for(const kind of ['email','drive'])app.post('/api/reports/'+kind,async(req,res)=>{
    const u=await getUser(req);if(!workerConfigured())return err(res,'Reporting service is being configured',503);
    if(!isApproved(u))return err(res,'Reporting destinations are awaiting administrator approval',409);
    const {from,to}=req.body;if(!dateOK(from)||!dateOK(to)||from>to)return err(res,'Choose a valid date range');
    if(await jobs.countDocuments({owner:req.uid,created:{$gt:new Date(Date.now()-3600000)},period:'manual'})>=5)return err(res,'Manual report limit reached',429);
    const id=await enqueue(u,{kind,period:'manual',from,to,key:'manual:'+kind+':'+randomBytes(12).toString('hex')});if(!id)return err(res,'Save a reporting destination first');res.status(202).json({accepted:true,id});
  });
}
