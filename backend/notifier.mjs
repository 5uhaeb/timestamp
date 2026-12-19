export function notifierReady(env=process.env){return Boolean(env.BREVO_API_KEY&&env.BREVO_SENDER_EMAIL)}
export async function sendReport({recipient,subject,csv},env=process.env,request=fetch){
 if(!notifierReady(env))throw new Error('Notifier not configured');
 const response=await request('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':env.BREVO_API_KEY,'content-type':'application/json',accept:'application/json'},body:JSON.stringify({sender:{name:'Timestamp',email:env.BREVO_SENDER_EMAIL},to:[{email:recipient}],subject,textContent:'Your Timestamp timesheet is attached.',tags:['timestamp-report'],attachment:[{name:'timesheet.csv',content:Buffer.from(csv).toString('base64')}]}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw new Error('Notifier rejected request: '+response.status);
 return (await response.json()).messageId;
}
export function sharedCsv(rows){const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};return [['Date','Client','Project','Task','Hours'],...rows.map(e=>[e.date,e.client,e.projectName,e.task||'',(e.minutes/60).toFixed(4)])].map(r=>r.map(cell).join(',')).join('\r\n')}
