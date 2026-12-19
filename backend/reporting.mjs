import { randomBytes, createHash } from 'node:crypto';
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
  return {folder,email,weekly,monthly,drive,emailDays,driveDays,emailTime,driveTime,timezone,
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
export function initReporting(app,db,phase){
  if(!db)return;
  const users=db.collection('users'),jobs=db.collection('reportJobs');
  const getUser=req=>users.findOne({_id:req.uid});
  const enqueue=async(u,job)=>{
    const s=u.reporting||{},recipient=job.kind==='email'?s.email:undefined,folder=job.kind==='drive'?folderID(s.folder):undefined;
    if(job.kind==='email'?!emailOK(recipient):!folder)return;
    const _id=hash(String(u._id)+':'+job.key);
    await jobs.updateOne({_id},{$setOnInsert:{owner:u._id,kind:job.kind,period:job.period,from:job.from,to:job.to,recipient,folder,status:'queued',attempts:0,created:new Date()}},{upsert:true});return _id;
  };
  if(phase==='worker'){
    app.use('/integration',async(req,res,next)=>{
      const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];if(!token)return err(res,'Unauthorized',401);
      const u=await users.findOne({reportToken:hash(token)});if(!u)return err(res,'Unauthorized',401);req.integrationUser=u;next();
    });
    app.post('/integration/claim',async(req,res)=>{
      const u=req.integrationUser,now=new Date();await users.updateOne({_id:u._id},{$set:{reportHeartbeat:now}});
      for(const job of dueReports(u.reporting||{},now))await enqueue(u,job);
      // Expired claims require review rather than silently duplicating a sent email.
      await jobs.updateMany({owner:u._id,status:'processing',leaseUntil:{$lt:now}},{$set:{status:'review',error:'Delivery outcome unknown; review before retrying'}});
      const j=await jobs.findOneAndUpdate({owner:u._id,status:'queued'},{$set:{status:'processing',leaseUntil:new Date(+now+15*60000)},$inc:{attempts:1}},{sort:{created:1},returnDocument:'after'});
      if(!j)return res.json({job:null});
      const rows=await db.collection('entries').find({owner:u._id,date:{$gte:j.from,$lte:j.to}},{projection:{_id:0,date:1,client:1,projectName:1,task:1,minutes:1}}).sort({date:1}).limit(10001).toArray();
      if(rows.length>10000){await jobs.updateOne({_id:j._id},{$set:{status:'failed',error:'Report exceeds 10,000 rows'}});return res.json({job:null});}
      res.json({job:{id:j._id,kind:j.kind,period:j.period,recipient:j.recipient,folder:j.folder,from:j.from,to:j.to,rows}});
    });
    app.post('/integration/result',async(req,res)=>{
      const {id,ok,error,link}=req.body;if(typeof id!=='string'||!/^\w{64}$/.test(id)||typeof ok!=='boolean')return err(res,'Invalid result');
      const result=await jobs.updateOne({_id:id,owner:req.integrationUser._id,status:'processing'},{$set:{status:ok?'delivered':'failed',finished:new Date(),error:ok?'':String(error||'Delivery failed').slice(0,300),link:ok&&typeof link==='string'&&/^https:\/\/docs\.google\.com\/spreadsheets\//.test(link)?link:''},$unset:{leaseUntil:''}});
      res.json({ok:!!result.matchedCount});
    });return;
  }
  app.get('/api/settings',async(req,res)=>res.json((await getUser(req)).reporting||{}));
  app.put('/api/settings',async(req,res)=>{
    const u=await getUser(req),s=normalizeSettings(req.body,u.reporting);if(!s)return err(res,'Check reporting destination, interval, time and timezone');
    await users.updateOne({_id:req.uid},{$set:{reporting:s}});
    // Do not send queued reports to outdated destinations.
    if(u.reporting?.email!==s.email||u.reporting?.folder!==s.folder||u.reporting?.weekly!==s.weekly||u.reporting?.drive!==s.drive||u.reporting?.monthly!==s.monthly)await jobs.updateMany({owner:req.uid,status:'queued'},{$set:{status:'cancelled',error:'Reporting preferences changed'}});
    res.json({ok:true});
  });
  app.get('/api/notifier/status',async(req,res)=>{const u=await getUser(req);res.json({configured:!!u.reportToken,connected:!!u.reportHeartbeat&&Date.now()-+u.reportHeartbeat<1800000,lastSeen:u.reportHeartbeat||null});});
  app.post('/api/reports/pair',async(req,res)=>{const token=randomBytes(32).toString('hex');await users.updateOne({_id:req.uid},{$set:{reportToken:hash(token)},$unset:{reportHeartbeat:''}});res.set('Cache-Control','no-store').json({token});});
  app.delete('/api/reports/pair',async(req,res)=>{await users.updateOne({_id:req.uid},{$unset:{reportToken:'',reportHeartbeat:''}});res.json({ok:true});});
  app.post('/api/reports/retry',async(req,res)=>{const id=req.body.id;if(typeof id!=='string'||!/^\w{64}$/.test(id))return err(res,'Invalid job');const u=await getUser(req);const job=await jobs.findOne({_id:id,owner:req.uid,status:'failed',attempts:{$lt:3}});if(!job||!u.reportToken||(job.kind==='email'?job.recipient!==u.reporting?.email:job.folder!==folderID(u.reporting?.folder)))return err(res,'Cannot retry this job');await jobs.updateOne({_id:id,owner:req.uid,status:'failed'},{$set:{status:'queued',error:''}});res.json({ok:true});});
  app.get('/api/reports/history',async(req,res)=>res.json(await jobs.find({owner:req.uid},{projection:{owner:0,recipient:0,folder:0}}).sort({created:-1}).limit(30).toArray()));
  for(const kind of ['email','drive'])app.post('/api/reports/'+kind,async(req,res)=>{
    const u=await getUser(req);if(!u.reportToken)return err(res,'Pair Google Apps Script first',503);
    const {from,to}=req.body;if(!dateOK(from)||!dateOK(to)||from>to)return err(res,'Choose a valid date range');
    if(await jobs.countDocuments({owner:req.uid,created:{$gt:new Date(Date.now()-3600000)},period:'manual'})>=5)return err(res,'Manual report limit reached',429);
    const id=await enqueue(u,{kind,period:'manual',from,to,key:'manual:'+kind+':'+randomBytes(12).toString('hex')});if(!id)return err(res,'Save a reporting destination first');res.status(202).json({accepted:true,id});
  });
}
