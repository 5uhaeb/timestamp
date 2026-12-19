// Install once under the Google account that will deliver reports.
// Only the platform operator installs this script. Clients do not need Google authorization.
const TIMESTAMP_API = 'https://timestamp-api-vbb4.onrender.com';
function initializeTimestampSecret() {
  const props=PropertiesService.getScriptProperties();
  let secret=props.getProperty('TIMESTAMP_WORKER_TOKEN');
  if(!secret){secret=(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'').toLowerCase();props.setProperty('TIMESTAMP_WORKER_TOKEN',secret);}
  const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,secret,Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
  console.log('TIMESTAMP_WORKER_HASH = '+digest);
}
function listTimestampClients() {
  const clients=timestampRequest('clients').clients;
  for(const c of clients)console.log(JSON.stringify(c));
  console.log('Review account, email and folder. Set TIMESTAMP_APPROVE_ID and TIMESTAMP_APPROVE_KEY in Script Properties for the client you approve.');
}
function approveTimestampClient() {
  const props=PropertiesService.getScriptProperties(),id=props.getProperty('TIMESTAMP_APPROVE_ID'),key=props.getProperty('TIMESTAMP_APPROVE_KEY');
  if(!id||!key)throw Error('Set TIMESTAMP_APPROVE_ID and TIMESTAMP_APPROVE_KEY from listTimestampClients first.');
  const result=timestampRequest('approve',{id,key});
  if(result.ok){props.deleteProperty('TIMESTAMP_APPROVE_ID');props.deleteProperty('TIMESTAMP_APPROVE_KEY');console.log('Client approved.');}
}
function revokeTimestampClient() {
  const props=PropertiesService.getScriptProperties(),id=props.getProperty('TIMESTAMP_APPROVE_ID');
  if(!id)throw Error('Set TIMESTAMP_APPROVE_ID to the account to revoke.');
  timestampRequest('revoke',{id});props.deleteProperty('TIMESTAMP_APPROVE_ID');props.deleteProperty('TIMESTAMP_APPROVE_KEY');
}
function installTimestamp() {
  if (!PropertiesService.getScriptProperties().getProperty('TIMESTAMP_WORKER_TOKEN')) throw Error('Run initializeTimestampSecret first.');
  timestampRequest('clients');
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='pollTimestamp').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('pollTimestamp').timeBased().everyMinutes(5).create();
  pollTimestamp();
}
function timestampRequest(path, body) {
  const token=PropertiesService.getScriptProperties().getProperty('TIMESTAMP_WORKER_TOKEN');
  const r=UrlFetchApp.fetch(TIMESTAMP_API+'/integration/'+path,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+token},payload:JSON.stringify(body||{}),muteHttpExceptions:true,followRedirects:false});
  if(r.getResponseCode()!==200)throw Error('Timestamp HTTP '+r.getResponseCode());
  return JSON.parse(r.getContentText());
}
function safeCell(v) { const s=String(v==null?'':v);return /^\s*[=+@-]|^[\t\r\n]/.test(s)?"'"+s:s; }
function reportTotalMinutes(j){return j.rows.reduce((n,r)=>n+r.minutes,0);}
function reportRows(j){return [['Date','Client','Project','Task','Hours'],...j.rows.map(r=>[r.date,safeCell(r.client),safeCell(r.projectName),safeCell(r.task),r.minutes/60]),['TOTAL HOURS','','','',reportTotalMinutes(j)/60]];}
function timestampCsv(rows){return rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');}
function pollTimestamp() {
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
  try {
    for(let i=0;i<3;i++){
      const j=timestampRequest('claim',{canEmail:MailApp.getRemainingDailyQuota()>0}).job;if(!j)break;
      const title='Timestamp '+j.period+' '+j.from+' to '+j.to+' [TS-'+j.id.slice(0,16)+']';
      let link='',success=false,error='';
      try {
        const rows=reportRows(j);
        if(j.kind==='drive'){
          const folder=DriveApp.getFolderById(j.folder);
          const existing=folder.getFilesByName(title);
          if(existing.hasNext()){link=existing.next().getUrl();}
          else {const sheet=SpreadsheetApp.create(title);const tab=sheet.getSheets()[0];tab.setName('Timesheet');tab.getRange(1,1,rows.length,5).setValues(rows);tab.setFrozenRows(1);tab.getRange(1,1,1,5).setFontWeight('bold');tab.autoResizeColumns(1,5);tab.getRange(2,5,rows.length-1,1).setNumberFormat('0.00');tab.getRange(rows.length,1,1,5).setFontWeight('bold').setBackground('#e8f4ef');DriveApp.getFileById(sheet.getId()).moveTo(folder);link=sheet.getUrl();}
        }else{
          if(MailApp.getRemainingDailyQuota()<1)throw Error('Daily Gmail quota reached');
          const total=reportTotalMinutes(j);
          GmailApp.sendEmail(j.recipient,title,'Period: '+j.from+' to '+j.to+'\nTotal hours: '+(total/60).toFixed(2)+'\nPlease find the timesheet attached.',{attachments:[Utilities.newBlob(timestampCsv(rows),'text/csv','timesheet.csv')]});
          // Record the exact subject and recipient for narrowly scoped sent-mail cleanup.
          PropertiesService.getScriptProperties().setProperty('SENT_'+j.id,JSON.stringify({title,recipient:j.recipient,at:Date.now()}));
        }
        success=true;
      }catch(e){error=String(e.message||e).slice(0,300);}
      timestampRequest('result',{id:j.id,claimId:j.claimId,ok:success,error,link});
    }
    cleanupTimestampSent();
  }finally{lock.releaseLock();}
}
function cleanupTimestampSent(){
  const props=PropertiesService.getScriptProperties(), all=props.getProperties();
  Object.keys(all).filter(k=>k.indexOf('SENT_')===0).forEach(k=>{
    const m=JSON.parse(all[k]);if(Date.now()-m.at<72*3600000)return;
    const threads=GmailApp.search('in:sent subject:"'+m.title.replace(/"/g,'')+'"',0,10);
    let found=false;
    threads.forEach(t=>t.getMessages().forEach(message=>{
      if(message.getFrom().toLowerCase().includes('suhaebn.shaik@gmail.com') && message.getSubject()===m.title && message.getTo().toLowerCase()===m.recipient.toLowerCase() && message.getDate().getTime()<=Date.now()-72*3600000){message.moveToTrash();found=true;}
    }));
    if(found||Date.now()-m.at>30*86400000)props.deleteProperty(k);
  });
}
