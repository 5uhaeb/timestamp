// Install once under the Google account that will deliver reports.
// Script Properties: TIMESTAMP_TOKEN = token from Timestamp > Settings.
const TIMESTAMP_API = 'https://timestamp-api-vbb4.onrender.com';
function installTimestamp() {
  if (!PropertiesService.getScriptProperties().getProperty('TIMESTAMP_TOKEN')) throw Error('Set TIMESTAMP_TOKEN in Project Settings > Script properties first.');
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='pollTimestamp').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('pollTimestamp').timeBased().everyMinutes(5).create();
  pollTimestamp();
}
function timestampRequest(path, body) {
  const token=PropertiesService.getScriptProperties().getProperty('TIMESTAMP_TOKEN');
  const r=UrlFetchApp.fetch(TIMESTAMP_API+'/integration/'+path,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+token},payload:JSON.stringify(body||{}),muteHttpExceptions:true,followRedirects:false});
  if(r.getResponseCode()!==200)throw Error('Timestamp HTTP '+r.getResponseCode());
  return JSON.parse(r.getContentText());
}
function safeCell(v) { const s=String(v==null?'':v);return /^\s*[=+@-]|^[\t\r\n]/.test(s)?"'"+s:s; }
function reportRows(j){return [['Date','Client','Project','Task','Hours'],...j.rows.map(r=>[r.date,safeCell(r.client),safeCell(r.projectName),safeCell(r.task),r.minutes/60])];}
function timestampCsv(rows){return rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');}
function pollTimestamp() {
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
  try {
    for(let i=0;i<3;i++){
      const j=timestampRequest('claim').job;if(!j)break;
      const title='Timestamp '+j.period+' '+j.from+' to '+j.to+' [TS-'+j.id.slice(0,16)+']';
      let link='',success=false,error='';
      try {
        const rows=reportRows(j);
        if(j.kind==='drive'){
          const folder=DriveApp.getFolderById(j.folder);
          const existing=folder.getFilesByName(title);
          if(existing.hasNext()){link=existing.next().getUrl();}
          else {const sheet=SpreadsheetApp.create(title);const tab=sheet.getSheets()[0];tab.setName('Timesheet');tab.getRange(1,1,rows.length,5).setValues(rows);tab.setFrozenRows(1);tab.getRange(1,1,1,5).setFontWeight('bold');tab.autoResizeColumns(1,5);if(rows.length>1)tab.getRange(2,5,rows.length-1,1).setNumberFormat('0.00');DriveApp.getFileById(sheet.getId()).moveTo(folder);link=sheet.getUrl();}
        }else{
          if(MailApp.getRemainingDailyQuota()<1)throw Error('Daily Gmail quota reached');
          const total=j.rows.reduce((n,r)=>n+r.minutes,0);
          GmailApp.sendEmail(j.recipient,title,'Period: '+j.from+' to '+j.to+'\nTotal hours: '+(total/60).toFixed(2)+'\nTimesheet attached. Private earnings are excluded.',{attachments:[Utilities.newBlob(timestampCsv(rows),'text/csv','timesheet.csv')]});
          // Record the exact subject and recipient for narrowly scoped sent-mail cleanup.
          PropertiesService.getScriptProperties().setProperty('SENT_'+j.id,JSON.stringify({title,recipient:j.recipient,at:Date.now()}));
        }
        success=true;
      }catch(e){error=String(e.message||e).slice(0,300);}
      timestampRequest('result',{id:j.id,ok:success,error,link});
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
      if(message.getSubject()===m.title && message.getTo().toLowerCase()===m.recipient.toLowerCase() && message.getDate().getTime()<=Date.now()-72*3600000){message.moveToTrash();found=true;}
    }));
    if(found||Date.now()-m.at>30*86400000)props.deleteProperty(k);
  });
}
