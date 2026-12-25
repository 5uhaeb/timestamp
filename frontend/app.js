const bulkSelections={personal:new Set(),team:new Set()};
let projects = [], entries = [], editing = null, weekOffset = 0, account = null, team = [], teamVisible = [], periodOffset = 0, teamEditing = null;
const $ = id => document.getElementById(id);
const formData = form => Object.fromEntries(new FormData(form));
const localDate = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
const dateFrom = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y,m-1,d); };
const addDays = (d,n) => new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const shortDate = d => d.toLocaleDateString(undefined,{month:'short',day:'numeric'});
const prettyDate = s => dateFrom(s).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
const formatHours = n => Math.floor(n/60)+'h '+String(n%60).padStart(2,'0')+'m';
const formatMoney = n => new Intl.NumberFormat(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
const earned = e => e.minutes * e.rateCents / 6000;
const node = (tag,content,cls) => { const n=document.createElement(tag); if(content!==undefined)n.textContent=content;if(cls)n.className=cls;return n; };
let toastTimer;
function toast(text,good=false){const el=$('toast');el.textContent=text;el.className=good?'success':'error';el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4500);}
function message(text='', good=false){const el=$('dashboard').hidden?$('auth-message'):$('message');el.textContent=text;el.classList.toggle('success',good);}
async function api(path,method='GET',body){
  const r=await fetch('/api/'+path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},...(body!==undefined||method==='DELETE'?{body:JSON.stringify(body??{})}:{})});
  let j;try{j=await r.json();}catch{throw Error('Server unavailable. Please try again.');}
  if(!r.ok){const err=new Error(j.error||'Request failed');err.status=r.status;if(r.status===401&&!path.startsWith('auth/')&&!$('dashboard').hidden)showSignIn('Your session expired. Please sign in again.');throw err;}
  return j;
}
function bind(id,fn){$(id).addEventListener('submit',async e=>{e.preventDefault();message();const form=e.currentTarget,button=form.querySelector('button[type="submit"],button:not([type])');if(button)button.disabled=true;try{await fn(formData(form),form);}catch(err){message(err.message);}finally{if(button)button.disabled=false;updateEntryAvailability();}});}
// Region-based IANA time zones preserve daylight-saving rules for scheduled reports.
// A bundled list supports browsers without Intl.supportedValuesOf.
const fallbackTimezones = ["Africa/Abidjan","Africa/Accra","Africa/Addis_Ababa","Africa/Algiers","Africa/Asmara","Africa/Bamako","Africa/Bangui","Africa/Banjul","Africa/Bissau","Africa/Blantyre","Africa/Brazzaville","Africa/Bujumbura","Africa/Cairo","Africa/Casablanca","Africa/Ceuta","Africa/Conakry","Africa/Dakar","Africa/Dar_es_Salaam","Africa/Djibouti","Africa/Douala","Africa/El_Aaiun","Africa/Freetown","Africa/Gaborone","Africa/Harare","Africa/Johannesburg","Africa/Juba","Africa/Kampala","Africa/Khartoum","Africa/Kigali","Africa/Kinshasa","Africa/Lagos","Africa/Libreville","Africa/Lome","Africa/Luanda","Africa/Lubumbashi","Africa/Lusaka","Africa/Malabo","Africa/Maputo","Africa/Maseru","Africa/Mbabane","Africa/Mogadishu","Africa/Monrovia","Africa/Nairobi","Africa/Ndjamena","Africa/Niamey","Africa/Nouakchott","Africa/Ouagadougou","Africa/Porto-Novo","Africa/Sao_Tome","Africa/Tripoli","Africa/Tunis","Africa/Windhoek","America/Adak","America/Anchorage","America/Anguilla","America/Antigua","America/Araguaina","America/Argentina/Buenos_Aires","America/Argentina/Catamarca","America/Argentina/Cordoba","America/Argentina/Jujuy","America/Argentina/La_Rioja","America/Argentina/Mendoza","America/Argentina/Rio_Gallegos","America/Argentina/Salta","America/Argentina/San_Juan","America/Argentina/San_Luis","America/Argentina/Tucuman","America/Argentina/Ushuaia","America/Aruba","America/Asuncion","America/Atikokan","America/Bahia","America/Bahia_Banderas","America/Barbados","America/Belem","America/Belize","America/Blanc-Sablon","America/Boa_Vista","America/Bogota","America/Boise","America/Cambridge_Bay","America/Campo_Grande","America/Cancun","America/Caracas","America/Cayenne","America/Cayman","America/Chicago","America/Chihuahua","America/Ciudad_Juarez","America/Costa_Rica","America/Coyhaique","America/Creston","America/Cuiaba","America/Curacao","America/Danmarkshavn","America/Dawson","America/Dawson_Creek","America/Denver","America/Detroit","America/Dominica","America/Edmonton","America/Eirunepe","America/El_Salvador","America/Fort_Nelson","America/Fortaleza","America/Glace_Bay","America/Goose_Bay","America/Grand_Turk","America/Grenada","America/Guadeloupe","America/Guatemala","America/Guayaquil","America/Guyana","America/Halifax","America/Havana","America/Hermosillo","America/Indiana/Indianapolis","America/Indiana/Knox","America/Indiana/Marengo","America/Indiana/Petersburg","America/Indiana/Tell_City","America/Indiana/Vevay","America/Indiana/Vincennes","America/Indiana/Winamac","America/Inuvik","America/Iqaluit","America/Jamaica","America/Juneau","America/Kentucky/Louisville","America/Kentucky/Monticello","America/Kralendijk","America/La_Paz","America/Lima","America/Los_Angeles","America/Lower_Princes","America/Maceio","America/Managua","America/Manaus","America/Marigot","America/Martinique","America/Matamoros","America/Mazatlan","America/Menominee","America/Merida","America/Metlakatla","America/Mexico_City","America/Miquelon","America/Moncton","America/Monterrey","America/Montevideo","America/Montserrat","America/Nassau","America/New_York","America/Nome","America/Noronha","America/North_Dakota/Beulah","America/North_Dakota/Center","America/North_Dakota/New_Salem","America/Nuuk","America/Ojinaga","America/Panama","America/Paramaribo","America/Phoenix","America/Port-au-Prince","America/Port_of_Spain","America/Porto_Velho","America/Puerto_Rico","America/Punta_Arenas","America/Rankin_Inlet","America/Recife","America/Regina","America/Resolute","America/Rio_Branco","America/Santarem","America/Santiago","America/Santo_Domingo","America/Sao_Paulo","America/Scoresbysund","America/Sitka","America/St_Barthelemy","America/St_Johns","America/St_Kitts","America/St_Lucia","America/St_Thomas","America/St_Vincent","America/Swift_Current","America/Tegucigalpa","America/Thule","America/Tijuana","America/Toronto","America/Tortola","America/Vancouver","America/Whitehorse","America/Winnipeg","America/Yakutat","Antarctica/Casey","Antarctica/Davis","Antarctica/DumontDUrville","Antarctica/Macquarie","Antarctica/Mawson","Antarctica/McMurdo","Antarctica/Palmer","Antarctica/Rothera","Antarctica/Syowa","Antarctica/Troll","Antarctica/Vostok","Arctic/Longyearbyen","Asia/Aden","Asia/Almaty","Asia/Amman","Asia/Anadyr","Asia/Aqtau","Asia/Aqtobe","Asia/Ashgabat","Asia/Atyrau","Asia/Baghdad","Asia/Bahrain","Asia/Baku","Asia/Bangkok","Asia/Barnaul","Asia/Beirut","Asia/Bishkek","Asia/Brunei","Asia/Chita","Asia/Colombo","Asia/Damascus","Asia/Dhaka","Asia/Dili","Asia/Dubai","Asia/Dushanbe","Asia/Famagusta","Asia/Gaza","Asia/Hebron","Asia/Ho_Chi_Minh","Asia/Hong_Kong","Asia/Hovd","Asia/Irkutsk","Asia/Jakarta","Asia/Jayapura","Asia/Jerusalem","Asia/Kabul","Asia/Kamchatka","Asia/Karachi","Asia/Kathmandu","Asia/Khandyga","Asia/Kolkata","Asia/Krasnoyarsk","Asia/Kuala_Lumpur","Asia/Kuching","Asia/Kuwait","Asia/Macau","Asia/Magadan","Asia/Makassar","Asia/Manila","Asia/Muscat","Asia/Nicosia","Asia/Novokuznetsk","Asia/Novosibirsk","Asia/Omsk","Asia/Oral","Asia/Phnom_Penh","Asia/Pontianak","Asia/Pyongyang","Asia/Qatar","Asia/Qostanay","Asia/Qyzylorda","Asia/Riyadh","Asia/Sakhalin","Asia/Samarkand","Asia/Seoul","Asia/Shanghai","Asia/Singapore","Asia/Srednekolymsk","Asia/Taipei","Asia/Tashkent","Asia/Tbilisi","Asia/Tehran","Asia/Thimphu","Asia/Tokyo","Asia/Tomsk","Asia/Ulaanbaatar","Asia/Urumqi","Asia/Ust-Nera","Asia/Vientiane","Asia/Vladivostok","Asia/Yakutsk","Asia/Yangon","Asia/Yekaterinburg","Asia/Yerevan","Atlantic/Azores","Atlantic/Bermuda","Atlantic/Canary","Atlantic/Cape_Verde","Atlantic/Faroe","Atlantic/Madeira","Atlantic/Reykjavik","Atlantic/South_Georgia","Atlantic/St_Helena","Atlantic/Stanley","Australia/Adelaide","Australia/Brisbane","Australia/Broken_Hill","Australia/Darwin","Australia/Eucla","Australia/Hobart","Australia/Lindeman","Australia/Lord_Howe","Australia/Melbourne","Australia/Perth","Australia/Sydney","Europe/Amsterdam","Europe/Andorra","Europe/Astrakhan","Europe/Athens","Europe/Belgrade","Europe/Berlin","Europe/Bratislava","Europe/Brussels","Europe/Bucharest","Europe/Budapest","Europe/Busingen","Europe/Chisinau","Europe/Copenhagen","Europe/Dublin","Europe/Gibraltar","Europe/Guernsey","Europe/Helsinki","Europe/Isle_of_Man","Europe/Istanbul","Europe/Jersey","Europe/Kaliningrad","Europe/Kirov","Europe/Kyiv","Europe/Lisbon","Europe/Ljubljana","Europe/London","Europe/Luxembourg","Europe/Madrid","Europe/Malta","Europe/Mariehamn","Europe/Minsk","Europe/Monaco","Europe/Moscow","Europe/Oslo","Europe/Paris","Europe/Podgorica","Europe/Prague","Europe/Riga","Europe/Rome","Europe/Samara","Europe/San_Marino","Europe/Sarajevo","Europe/Saratov","Europe/Simferopol","Europe/Skopje","Europe/Sofia","Europe/Stockholm","Europe/Tallinn","Europe/Tirane","Europe/Ulyanovsk","Europe/Vaduz","Europe/Vatican","Europe/Vienna","Europe/Vilnius","Europe/Volgograd","Europe/Warsaw","Europe/Zagreb","Europe/Zurich","Indian/Antananarivo","Indian/Chagos","Indian/Christmas","Indian/Cocos","Indian/Comoro","Indian/Kerguelen","Indian/Mahe","Indian/Maldives","Indian/Mauritius","Indian/Mayotte","Indian/Reunion","Pacific/Apia","Pacific/Auckland","Pacific/Bougainville","Pacific/Chatham","Pacific/Chuuk","Pacific/Easter","Pacific/Efate","Pacific/Fakaofo","Pacific/Fiji","Pacific/Funafuti","Pacific/Galapagos","Pacific/Gambier","Pacific/Guadalcanal","Pacific/Guam","Pacific/Honolulu","Pacific/Kanton","Pacific/Kiritimati","Pacific/Kosrae","Pacific/Kwajalein","Pacific/Majuro","Pacific/Marquesas","Pacific/Midway","Pacific/Nauru","Pacific/Niue","Pacific/Norfolk","Pacific/Noumea","Pacific/Pago_Pago","Pacific/Palau","Pacific/Pitcairn","Pacific/Pohnpei","Pacific/Port_Moresby","Pacific/Rarotonga","Pacific/Saipan","Pacific/Tahiti","Pacific/Tarawa","Pacific/Tongatapu","Pacific/Wake","Pacific/Wallis"];
const commonTimezones = {
  'UTC':'Coordinated Universal Time (UTC)',
  'Asia/Kolkata':'India — Kolkata (IST)',
  'America/Los_Angeles':'US / Canada — Pacific',
  'America/Denver':'US / Canada — Mountain',
  'America/Chicago':'US / Canada — Central',
  'America/New_York':'US / Canada — Eastern',
  'America/Phoenix':'Arizona — Phoenix',
  'America/Anchorage':'Alaska — Anchorage',
  'Pacific/Honolulu':'Hawaii — Honolulu',
  'Europe/London':'UK — London',
  'Europe/Paris':'Central Europe — Paris',
  'Asia/Dubai':'UAE — Dubai',
  'Asia/Singapore':'Singapore',
  'Asia/Tokyo':'Japan — Tokyo',
  'Australia/Sydney':'Australia — Sydney',
  'Pacific/Auckland':'New Zealand — Auckland'
};
function validTimezone(zone){try{return typeof zone==='string'&&!!zone&&!!new Intl.DateTimeFormat('en',{timeZone:zone});}catch{return false;}}
function timezoneLabel(zone){return commonTimezones[zone]||zone.replaceAll('_',' ').replaceAll('/',' / ');}
function timezoneGroups(saved,local,supported){
  const selected=validTimezone(saved)?saved:validTimezone(local)?local:'UTC';
  const available=[...new Set([...Object.keys(commonTimezones),...fallbackTimezones,...supported,selected,local])].filter(validTimezone);
  const used=new Set(),groups=[];
  function group(label,zones){
    const items=[];for(const zone of zones){if(!available.includes(zone)||used.has(zone))continue;used.add(zone);items.push({value:zone,label:timezoneLabel(zone)+(zone===local?' (Your device)':'')});}
    if(items.length)groups.push({label,items});
  }
  group('Current selection',[selected,local]);
  group('Common time zones',Object.keys(commonTimezones));
  const regions=[...new Set(available.filter(z=>!used.has(z)).map(z=>z.split('/')[0]))].sort();
  for(const region of regions)group(region,available.filter(z=>z.split('/')[0]===region).sort((a,b)=>timezoneLabel(a).localeCompare(timezoneLabel(b))));
  return {selected,groups};
}
function populateTimezones(select,saved){
  let local='UTC',supported=[];
  try{local=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}catch{}
  try{supported=Intl.supportedValuesOf('timeZone');}catch{}
  const {selected,groups}=timezoneGroups(saved,local,supported);
  select.replaceChildren();
  for(const {label,items} of groups){const g=document.createElement('optgroup');g.label=label;for(const item of items)g.append(new Option(item.label,item.value));select.append(g);}
  select.value=selected;
}

function authMode(register){$('login').hidden=register;$('register').hidden=!register;for(const [id,active] of [['show-login',!register],['show-register',register]]){$(id).classList.toggle('selected',active);$(id).setAttribute('aria-pressed',String(active));}$('auth-title').textContent=register?'Create your account':'Welcome back';$('auth-desc').textContent=register?'Start tracking your time and projects.':'Sign in to your Timestamp account.';message();}
$('show-login').onclick=()=>authMode(false);
$('show-register').onclick=()=>authMode(true);
bind('register',async(d,f)=>{await api('auth/register','POST',d);f.reset();authMode(false);$('login').elements.email.value=d.email;message('Account created. Sign in to get started.',true);});
function showSignIn(notice=''){
  $('dashboard').hidden=true;$('session-check').hidden=true;$('auth').hidden=false;
  teamRequest++;projects=[];entries=[];team=[];teamVisible=[];account=null;editing=null;teamEditing=null;weekOffset=0;periodOffset=0;activeView='';$('toast').hidden=true;$('invite-result').hidden=true;$('invite-result').textContent='';if($('team-edit-dialog').open)$('team-edit-dialog').close();
  for(const id of ['chart','earnings-chart']){if($(id).chartInstance)$(id).chartInstance.destroy();$(id).chartInstance=null;$(id).replaceChildren();}
  for(const id of ['logs','project-list','manager-list','team-list','delivery-history','comparison'])$(id).replaceChildren();
  for(const id of ['entry','project','report-settings','manager-form','export-form'])$(id).reset();
  $('delivery-from').value='';$('delivery-to').value='';$('user-name').textContent='Account';$('initials').textContent='T';
  $('login').elements.password.value='';document.title='Timestamp — Timesheets';authMode(false);if(notice)message(notice);
}
async function openWorkspace(user){
  account=user;$('profile-form').elements.name.value=user.name;$('profile-email').textContent=user.email;document.querySelectorAll('[data-nav="employees"]').forEach(a=>a.hidden=user.role!=='manager');const manager=user.role==='manager';$('role-label').textContent=manager?'Manager workspace':'Employee workspace';$('manager-tools').hidden=!manager;$('employee-tools').hidden=manager;$('become-manager').hidden=manager;$('overview-scope-wrap').hidden=!manager;$('overview-scope').value='personal';$('team-heading').textContent=manager?'Team management':'Manager access';
  const name=user?.name||'Account';$('user-name').textContent=name;$('initials').textContent=name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
  $('today-label').textContent=new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  resetEntry();$('report-settings').reset();await refresh();const settings=await api('settings');const sf=$('report-settings').elements;
  sf.folder.value=settings.folder||'';sf.email.value=settings.email||'';sf.weekly.checked=settings.weekly??true;sf.monthly.checked=settings.monthly??true;sf.drive.checked=settings.drive??true;
  populateTimezones(sf.timezone,settings.timezone);for(const k of ['emailDays','driveDays','emailTime','driveTime'])if(settings[k]!=null)sf[k].value=settings[k];
  await refreshDelivery();$('auth').hidden=true;$('session-check').hidden=true;$('dashboard').hidden=false;if(!location.hash&&manager)navigate('team');else renderView();
}
let restoring=false;
async function restoreSession(){
  if(restoring)return;restoring=true;
  $('auth').hidden=true;$('dashboard').hidden=true;$('session-check').hidden=false;$('session-retry').hidden=true;
  $('session-heading').textContent='Opening Timestamp';$('session-status').textContent='Checking your session…';
  try{const {user}=await api('me');await openWorkspace(user);}
  catch(err){if(err.status===401)showSignIn();else{$('session-heading').textContent='Unable to connect';$('session-status').textContent='Your session has not been cleared. Try again to reconnect.';$('session-retry').hidden=false;}}
  finally{restoring=false;}
}
$('session-retry').onclick=restoreSession;
bind('login',async(d)=>{const {user}=await api('auth/login','POST',d);history.replaceState(null,'',user.role==='manager'?'#team':'#overview');$('login').elements.password.value='';await restoreSession();});
$('logout').onclick=async()=>{const button=$('logout');button.disabled=true;try{await api('logout','POST',{});showSignIn('Signed out successfully.');}catch(err){if(err.status===401)showSignIn();else message('Sign-out could not be confirmed. Please try again.');}finally{button.disabled=false;}};
function updateEntryAvailability(){ $('save-entry').disabled=!projects.length; $('entry-hint').hidden=!!projects.length; }
function resetEntry(){editing=null;$('entry').reset();$('entry').elements.date.value=localDate(new Date());$('entry-title').textContent='Log time';$('save-entry').textContent='Save time entry';$('cancel-edit').hidden=true;}
$('cancel-edit').onclick=resetEntry;
bind('project',async(d,f)=>{await api('projects','POST',{...d,rate:Number(d.rate)});f.reset();await refresh();message('Project added.',true);});
bind('entry',async(d)=>{const minutes=duration(d);if(minutes<1||minutes>1440)throw Error('Enter between one minute and 24 hours.');const wasEditing=!!editing;await api('entries'+(editing?'/'+editing:''),editing?'PUT':'POST',{project:d.project,date:d.date,minutes,notes:d.notes,task:d.task||'',startTime:d.startTime||'',endTime:d.endTime||''});resetEntry();await refresh();message(wasEditing?'Time entry updated.':'Time entry saved.',true);});
function week(){const now=new Date();const start=addDays(new Date(now.getFullYear(),now.getMonth(),now.getDate()-now.getDay()),weekOffset*7);return {start,end:addDays(start,7)};}
function inRange(e,start,end){return e.date>=localDate(start)&&e.date<localDate(end);}
function duration(d){
  if(d.startTime||d.endTime){if(!d.startTime||!d.endTime)throw Error('Enter both start and end times.');const min=t=>Number(t.slice(0,2))*60+Number(t.slice(3));return (min(d.endTime)-min(d.startTime)+1440)%1440||1440;}
  return Math.round(Number(d.hours)*60);
}
function syncDuration(form){const f=form.elements;const a=f.startTime.value,b=f.endTime.value;if(a&&b)f.hours.value=duration({startTime:a,endTime:b})/60;}
for(const id of ['entry','team-edit-form'])for(const key of ['startTime','endTime'])$(id).elements[key].addEventListener('change',()=>syncDuration($(id)));
function renderSummary(){
  const period=$('dashboard-period').value,custom=period==='custom';
  $('custom-range').hidden=!custom;for(const id of ['prev-week','next-week','current-week'])$(id).disabled=custom;
  const range=dashboardRange(period,period==='weekly'?weekOffset:periodOffset,$('overview-from').value,$('overview-to').value);
  if(range&&dateFrom(range.to).getFullYear()-dateFrom(range.from).getFullYear()>10){$('week-label').textContent='Choose a range of 10 years or less';return;}
  if(!range){$('week-label').textContent='Choose dates';for(const id of ['summary','earnings','project-count','chart-total'])$(id).textContent='—';for(const id of ['chart','earnings-chart'])drawMetricChart($(id),[],'hours','Hours',String,false);$('comparison').hidden=true;return;}
  $('week-label').textContent=shortDate(dateFrom(range.from))+' – '+shortDate(dateFrom(range.to));
  $('chart-period-label').textContent=prettyDate(range.from)+' – '+prettyDate(range.to);
  const scope=account?.role==='manager'?$('overview-scope').value:'personal';
  const filtered=rows=>rows.filter(e=>e.date>=range.from&&e.date<=range.to);
  const subset=filtered(scope==='personal'?entries:team.flatMap(p=>p.entries));
  const minutes=subset.reduce((n,e)=>n+e.minutes,0),amount=subset.reduce((n,e)=>n+(Number.isFinite(e.rateCents)?earned(e):0),0);
  $('summary').textContent=formatHours(minutes);$('earnings').textContent=formatMoney(amount);
  $('earnings-label').textContent=scope==='personal'?'Private':'Authorized rates only';
  $('project-count').textContent=new Set(subset.map(e=>String(e.project))).size;$('chart-total').textContent=formatHours(minutes);
  const buckets=aggregateDays(subset,range);
  drawMetricChart($('chart'),buckets,'hours','Hours',v=>Number(v.toFixed(2))+'h',subset.length>0);
  drawMetricChart($('earnings-chart'),buckets,'amount','Earnings',v=>formatMoney(v),subset.some(e=>Number.isFinite(e.rateCents)));
  const comp=$('comparison');comp.hidden=scope!=='compare';for(const c of comp.querySelectorAll('.metric-chart'))c.chartInstance?.destroy();comp.replaceChildren();if(scope==='compare'){
    comp.append(node('h3','Employee comparison'));const list=team.map(p=>({name:p.name,scope:p.scope,rows:filtered(p.entries)}));
    const comparison=list.map(p=>({label:p.name,hours:p.rows.reduce((n,e)=>n+e.minutes,0)/60,amount:p.rows.reduce((n,e)=>n+(Number.isFinite(e.rateCents)?earned(e):0),0)}));
    const hourChart=node('div',undefined,'metric-chart'),moneyChart=node('div',undefined,'metric-chart');
    comp.append(node('p','Hours by employee','muted'),hourChart,node('p','Earnings by employee (authorized only)','muted'),moneyChart);
    drawMetricChart(hourChart,comparison,'hours','Hours',v=>Number(v.toFixed(2))+'h',list.length>0);
    const authorized=comparison.filter((_,i)=>list[i].scope==='manage');drawMetricChart(moneyChart,authorized,'amount','Earnings',v=>formatMoney(v),authorized.length>0);
  }
}
for(const [id,delta] of [['prev-week',-1],['next-week',1]])$(id).onclick=()=>{if($('dashboard-period').value==='weekly')weekOffset+=delta;else periodOffset+=delta;renderSummary();renderHistory();};
$('current-week').onclick=()=>{weekOffset=0;periodOffset=0;renderSummary();renderHistory();};
$('dashboard-period').onchange=()=>{periodOffset=0;renderSummary();};for(const id of ['overview-from','overview-to','overview-scope'])$(id).onchange=renderSummary;
function historyRange(){
  const period=$('filter-period').value,now=new Date(),w=week();
  if(period==='week')return {from:localDate(w.start),to:localDate(addDays(w.end,-1))};
  if(period==='month')return dashboardRange('monthly',0);
  if(period==='custom')return {from:$('history-from').value,to:$('history-to').value};
  return {from:'',to:''};
}
function historyRows(){const {from,to}=historyRange(),project=$('filter-project').value,status=$('history-status').value;return entries.filter(e=>(project==='all'||e.project===project)&&(!from||e.date>=from)&&(!to||e.date<=to)&&(status==='all'||(e.status||'pending')===status));}
for(const id of ['filter-period','filter-project','history-status','history-from','history-to'])$(id).onchange=renderHistory;
function renderHistory(){
  $('history-custom').hidden=$('filter-period').value!=='custom';
  const visible=historyRows();$('history-count').textContent=visible.length+' '+(visible.length===1?'entry':'entries')+' · '+formatHours(visible.reduce((n,e)=>n+e.minutes,0));
  $('logs').replaceChildren();$('empty-history').hidden=!!visible.length;$('logs').closest('table').hidden=!visible.length;
  for(const e of visible){const row=$('logs').insertRow();const vals=[prettyDate(e.date)+(e.startTime?' · '+e.startTime+'–'+e.endTime:''),null,formatHours(e.minutes),formatMoney(earned(e)),e.status||'pending',e.notes||'—'];const labels=['Date','Project / task','Hours','Earnings','Status','Notes','Actions'];
    vals.forEach((v,i)=>{const cell=row.insertCell();cell.dataset.label=labels[i];if(i===1){cell.append(node('strong',e.projectName+(e.task?' / '+e.task:'')),node('small',''));}else if(i===4)cell.append(statusSelect(e));else cell.textContent=v;});
    const action=row.insertCell();action.dataset.label=labels[6];action.append(selectionBox(e._id,'personal'));const edit=node('button','Edit','table-action');edit.type='button';edit.onclick=()=>{editing=e._id;const f=$('entry').elements;$('entry-client').value=e.client;syncProjects();f.project.value=e.project;syncTasks();if(e.task&&![...f.task.options].some(o=>o.value===e.task))f.task.add(new Option(e.task+' (historical)',e.task));f.task.value=e.task||'';f.date.value=e.date;f.hours.value=e.minutes/60;f.startTime.value=e.startTime||'';f.endTime.value=e.endTime||'';f.notes.value=e.notes;$('entry-title').textContent='Edit time entry';$('save-entry').textContent='Update entry';$('cancel-edit').hidden=false;navigate('log-time');f.project.focus({preventScroll:true});};const del=node('button','Delete','table-action danger');del.type='button';del.onclick=()=>deleteEntry(e,del,false);const menu=node('details');menu.append(node('summary','Actions'),edit,del);action.append(menu);}
}
async function deleteEntry(e,button,teamEntry){
  if(!confirm('Delete this time entry permanently?'))return;button.disabled=true;
  try{await api('entries/'+e._id,'DELETE',{});if(teamEntry){for(const p of [...team,...teamVisible])p.entries=p.entries.filter(x=>x._id!==e._id);renderTeamEntries();}else{entries=entries.filter(x=>x._id!==e._id);if(editing===e._id)resetEntry();renderHistory();}renderSummary();toast('Time entry deleted.',true);}
  catch(err){toast(err.message);button.disabled=false;}
}
$('history-export').onclick=()=>{const f=$('export-form').elements,r=historyRange();f.from.value=r.from;f.to.value=r.to;f.status.value=$('history-status').value;syncExport();f.project.value=$('filter-project').value==='all'?'':$('filter-project').value;syncExportTasks();f.task.value='';navigate('reports');};
function renderProjects(){const list=$('project-list');list.replaceChildren();if(!projects.length)list.append(node('p','No projects yet.','muted'));for(const p of projects){const item=node('div',undefined,'project-item'),left=node('div');left.append(node('strong',p.name),node('small',(p.tasks||[]).join(' · ')),node('small',formatMoney(p.rateCents/100)+' / hr'+(p.paymentDays?' · Payment every '+p.paymentDays+' days':'')));const edit=node('button','Edit','secondary small');edit.type='button';edit.onclick=()=>{const f=$('project-edit-form');f.elements.id.value=p._id;f.elements.name.value=p.name;f.elements.rate.value=p.rateCents/100;f.elements.tasks.value=(p.tasks||[]).join('\n');f.elements.paymentDays.value=p.paymentDays||30;f.elements.paymentTime.value=p.paymentTime||'09:00';$('project-edit-dialog').showModal();};item.append(left,edit);list.append(item);}}

function renderOptions(){const sel=$('entry').elements.project,filter=$('filter-project');const old=sel.value,oldFilter=filter.value;sel.replaceChildren(new Option('Choose a project',''));filter.replaceChildren(new Option('All projects','all'));for(const p of projects){sel.add(new Option(p.name,p._id));filter.add(new Option(p.name,p._id));}if(projects.some(p=>p._id===old))sel.value=old;else if(projects.length===1)sel.value=projects[0]._id;if(projects.some(p=>p._id===oldFilter))filter.value=oldFilter;updateEntryAvailability();}
async function refresh(){[projects,entries]=await Promise.all([api('projects'),api('entries')]);renderOptions();setupSelectors();renderSummary();renderHistory();renderProjects();await refreshTeam();}
const views={overview:'Overview','log-time':'Log time',history:'Timesheets',projects:'Projects',profile:'My profile',employees:'Employees',reports:'Exports',settings:'Email & Drive',team:'Manager access',help:'Help'};
const extraViews=new Set(['reports','settings','team','help','profile','employees']);
let activeView='';
function setMore(open){$('mobile-menu').hidden=!open;$('more-nav').setAttribute('aria-expanded',String(open));}
function renderView(requested=location.hash.slice(1),focus=false){
  const view=Object.hasOwn(views,requested)&&(requested!=='employees'||account?.role==='manager')?requested:'overview';
  const changed=activeView!==view;activeView=view;
  document.querySelectorAll('[data-view]').forEach(el=>{el.hidden=el.id!==view;});
  document.querySelectorAll('[data-nav]').forEach(a=>{const selected=a.dataset.nav===view;a.classList.toggle('active',selected);if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  $('more-nav').classList.toggle('active',extraViews.has(view));setMore(false);
  $('page-title').textContent=views[view];$('page-crumb').textContent=views[view];document.title=views[view]+' | Timestamp';
  document.querySelector('.top-action').hidden=view==='log-time';
  if(view==='overview')requestAnimationFrame(()=>{for(const id of ['chart','earnings-chart'])$(id).chartInstance?.resize();});
  if(changed){message();window.scrollTo({top:0,behavior:'instant'});if(focus)$('page-title').focus({preventScroll:true});}
}
function navigate(view){if(location.hash!=='#'+view)location.hash=view;renderView(view);}
window.addEventListener('hashchange',()=>{if(!$('dashboard').hidden)renderView(location.hash.slice(1),true);});
$('more-nav').onclick=()=>setMore($('mobile-menu').hidden);
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]');
  if(a&&!$('dashboard').hidden&&Object.hasOwn(views,a.hash.slice(1))&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();const view=a.hash.slice(1);if(location.hash!=='#'+view)history.pushState(null,'','#'+view);renderView(view,true);}
  else if(!$('mobile-menu').hidden&&!$('mobile-menu').contains(e.target)&&!$('more-nav').contains(e.target))setMore(false);
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('mobile-menu').hidden){setMore(false);$('more-nav').focus();}});
window.addEventListener('popstate',()=>{if(!$('dashboard').hidden)renderView(location.hash.slice(1),true);});
matchMedia('(max-width:820px)').addEventListener('change',()=>setMore(false));

function options(el,items,first){const old=el.value;el.replaceChildren(new Option(first,''));for(const [label,value] of items)el.add(new Option(label,value));if([...el.options].some(o=>o.value===old))el.value=old;}
function syncTasks(){const p=projects.find(p=>p._id===$('entry').elements.project.value);options($('entry-task'),(p?.tasks||[]).map(t=>[t,t]),'No task');}
function syncProjects(){const c='';options($('entry').elements.project,projects.filter(p=>!c||p.client===c).map(p=>[p.name,p._id]),'Choose project');syncTasks();}
function syncExport(){const c='';options($('export-project'),projects.filter(p=>!c||p.client===c).map(p=>[p.name,p._id]),'All projects');syncExportTasks();}
function syncExportTasks(){const p=$('export-project').value,c='';options($('export-task'),[...new Set(projects.filter(x=>(!p||x._id===p)&&(!c||x.client===c)).flatMap(x=>[...(x.tasks||[]),...entries.filter(e=>e.project===x._id).map(e=>e.task).filter(Boolean)]))].map(t=>[t,t]),'All tasks');}
function setupSelectors(){const clients=[...new Set(projects.map(p=>p.client))].map(c=>[c,c]);options($('entry-client'),clients,'All clients');options($('export-client'),clients,'All clients');syncProjects();syncExport();}
$('entry-client').onchange=syncProjects;$('entry').elements.project.onchange=syncTasks;$('export-client').onchange=syncExport;$('export-project').onchange=syncExportTasks;
bind('report-settings',async(d,f)=>{await api('settings','PUT',{folder:d.folder,email:d.email,weekly:!!d.email&&f.elements.weekly.checked,monthly:!!d.email&&f.elements.monthly.checked,drive:!!d.folder&&f.elements.drive.checked,timezone:d.timezone,emailDays:Number(d.emailDays),driveDays:Number(d.driveDays),emailTime:d.emailTime,driveTime:d.driveTime});message('Reporting preferences saved.',true);await refreshDelivery();});
async function refreshDelivery(){const [status,history]=await Promise.all([api('notifier/status'),api('reports/history')]);$('integration-status').textContent=!status.hasDestination?'Add your email or Drive folder to begin.':!status.approved?'Preferences saved. Awaiting administrator approval.':status.connected?'Automatic reporting active':status.configured?'Reporting ready; waiting for delivery service':'Reporting service setup is pending';$('delivery-history').replaceChildren();if(!history.length)$('delivery-history').append(node('p','No delivery history yet.','muted'));for(const j of history){const row=node('div',undefined,'project-item'),details=node('div');details.append(node('strong',j.kind+' · '+j.from+' – '+j.to),node('small',j.status+(j.error?' · '+j.error:'')));row.append(details);if(j.link){const a=node('a','Open sheet');a.href=j.link;a.target='_blank';a.rel='noopener';row.append(a);} if(j.status==='failed'&&j.attempts<3){const retry=node('button','Retry','secondary');retry.type='button';retry.onclick=async()=>{try{await api('reports/retry','POST',{id:j._id});await refreshDelivery()}catch(e){message(e.message)}};row.append(retry);} $('delivery-history').append(row);}}
$('refresh-delivery').onclick=()=>refreshDelivery().catch(e=>message(e.message));
for(const kind of ['email','drive'])$('send-'+kind).onclick=async()=>{try{const w=week(),from=$('delivery-from').value||localDate(w.start),to=$('delivery-to').value||localDate(addDays(w.end,-1));if(from>to)throw Error('Choose a valid date range.');await api('reports/'+kind,'POST',{from,to});message('Report queued for delivery.',true);await refreshDelivery();}catch(e){message(e.message)}};
function csvCell(v){if(typeof v==='number'&&Number.isFinite(v))return String(v);let s=String(v??'');if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
function exportRows(items,format,financial=true,includeNotes=false){
  const headers=['Employee','Date','Project','Task','Start time','End time','Hours',...(financial?['Rate','Amount']:[]),...(includeNotes?['Notes']:[])];
  const rows=[headers];for(const e of items)rows.push([e.employee,e.date,e.projectName,e.task||'',e.startTime||'',e.endTime||'',Number((e.minutes/60).toFixed(4)),...(financial?[Number.isFinite(e.rateCents)?e.rateCents/100:'',Number.isFinite(e.rateCents)?Number(earned(e).toFixed(2)):'']:[]),...(includeNotes?[e.notes||'']:[])]);
  if(format!=='json')rows.push(['TOTAL HOURS','','','','','',Number((items.reduce((n,e)=>n+e.minutes,0)/60).toFixed(4)),...(financial?['',Number(items.reduce((n,e)=>n+(Number.isFinite(e.rateCents)?earned(e):0),0).toFixed(2))]:[]),...(includeNotes?['']:[])]);
  exportTimesheet(rows,format);
}
bind('export-form',async(d,f)=>{
  if(d.from&&d.to&&d.from>d.to)throw Error('Invalid date range');
  const selected=entries.filter(e=>(!d.from||e.date>=d.from)&&(!d.to||e.date<=d.to)&&(!d.client||e.client===d.client)&&(!d.project||e.project===d.project)&&(!d.task||e.task===d.task)&&(d.status==='all'||(e.status||'pending')===d.status)).map(e=>({...e,employee:account.name}));
  exportRows(selected,d.format,f.elements.private.checked,true);
});
let teamRequest=0;
function teamFilters(){return {employee:$('team-employee').value,from:$('team-from').value,to:$('team-to').value,status:$('team-status').value};}
async function refreshTeamEntries(){
  if(account?.role!=='manager')return;
  const request=++teamRequest,filters=teamFilters();$('team-export').disabled=true;$('team-list').replaceChildren(node('div',undefined,'loading-skeleton'));
  try{if(filters.from&&filters.to&&filters.from>filters.to)throw Error('Choose a valid date range.');
    const query=new URLSearchParams(Object.entries(filters).filter(([,v])=>v));
    const result=await api('team?'+query);if(request!==teamRequest||!account)return;teamVisible=result;renderTeamEntries();$('team-export').disabled=false;
  }catch(e){if(request===teamRequest){teamVisible=[];$('team-list').replaceChildren(node('p',e.message,'muted'));$('team-total').textContent='';$('team-earnings').textContent='';}}
}
function renderTeamEntries(){
  const list=$('team-list');list.replaceChildren();
  const items=teamVisible.flatMap(p=>p.entries);$('team-total').textContent=items.length+' entries · '+formatHours(items.reduce((n,e)=>n+e.minutes,0));$('team-earnings').textContent='Authorized earnings: '+formatMoney(items.reduce((n,e)=>n+(Number.isFinite(e.rateCents)?earned(e):0),0));
  if(!items.length)list.append(node('p','No team entries match these filters.','muted'));
  for(const p of teamVisible){if(!p.entries.length)continue;const group=node('div',undefined,'team-group');group.append(node('h3',p.name+' · '+(p.scope==='manage'?'Full access':'Hours only')));
    for(const e of p.entries){const row=node('div',undefined,'team-entry'),info=node('div');info.append(node('strong',e.projectName+(e.task?' / '+e.task:'')),node('small',prettyDate(e.date)+(e.startTime?' · '+e.startTime+'–'+e.endTime:'')),node('small',formatHours(e.minutes)+(Number.isFinite(e.rateCents)?' · '+formatMoney(earned(e)):'')));if(p.scope==='manage')row.append(selectionBox(e._id,'team'));row.append(info,p.scope==='manage'?statusSelect(e):node('span',statusLabel(e.status),'status-pill '+(e.status||'pending')));
      if(p.scope==='manage'){const actions=node('div',undefined,'team-actions');for(const [label,action] of [['Edit',()=>openTeamEdit(e,p)],['Delete',b=>deleteEntry(e,b,true)]]){const btn=node('button',label,'table-action'+(label==='Delete'?' danger':''));btn.type='button';btn.onclick=()=>action(btn);actions.append(btn);}row.append(actions);}group.append(row);}
    list.append(group);
  }
}
function openTeamEdit(e,p){teamEditing=e;const f=$('team-edit-form').elements;f.date.value=e.date;f.hours.value=e.minutes/60;f.startTime.value=e.startTime||'';f.endTime.value=e.endTime||'';$('team-edit-context').textContent=p.name+' · '+e.projectName;$('team-edit-error').textContent='';$('team-edit-dialog').showModal();}
$('close-team-edit').onclick=()=>$('team-edit-dialog').close();
$('team-edit-form').onsubmit=async ev=>{ev.preventDefault();const f=ev.currentTarget,b=f.querySelector('.primary');b.disabled=true;try{const d=formData(f);await api('entries/'+teamEditing._id,'PUT',{date:d.date,minutes:duration(d),startTime:d.startTime,endTime:d.endTime});$('team-edit-dialog').close();toast('Employee entry updated.',true);await refreshTeam();}catch(e){$('team-edit-error').textContent=e.message;toast(e.message);}finally{b.disabled=false;}};
async function reviewEntry(e,status){try{await api('entries/'+e._id+'/status','PATCH',{status});toast('Timesheet '+status+'.',true);await refreshTeam();}catch(err){toast(err.message);}}
for(const id of ['team-employee','team-from','team-to','team-status'])$(id).onchange=refreshTeamEntries;
$('team-export').onclick=()=>{try{exportRows(teamVisible.flatMap(p=>p.entries.map(e=>({...e,employee:p.name}))),$('team-format').value,true,false);}catch(e){toast(e.message);}};
async function refreshTeam(){
  const shares=await api('managers');$('manager-list').replaceChildren();
  if(!shares.length)$('manager-list').append(node('p','No managers have access yet.','muted'));
  for(const m of shares){const row=node('div',undefined,'project-item'),info=node('div');info.append(node('strong',m.email),node('small',m.scope==='manage'?'Full management access':'Hours-only access'));const b=node('button','Revoke','secondary');b.onclick=async()=>{if(!confirm('Revoke this manager’s access?'))return;try{await api('managers/'+m._id,'DELETE',{});await refreshTeam();toast('Manager access revoked.',true);}catch(e){toast(e.message)}};row.append(info,b);$('manager-list').append(row);}
  if(account?.role==='manager'){team=await api('team');renderEmployees();options($('team-employee'),team.map(p=>[p.name,p.id]),'All employees');await refreshTeamEntries();renderSummary();}
}
bind('manager-form',async(d,f)=>{await api('managers','POST',d);f.reset();await refreshTeam();message('Hours-only access granted.',true);});
bind('invite-form',async(d,f)=>{const {code}=await api('team/invite','POST',d);$('invite-result').hidden=false;$('invite-result').textContent='Share this one-time invite code with '+d.email+' (expires in 7 days): '+code;f.reset();});
bind('join-form',async(d,f)=>{await api('team/join','POST',{code:d.code.trim(),consent:f.elements.consent.checked});f.reset();await refreshTeam();toast('Joined manager’s team.',true);});
$('become-manager').onclick=async()=>{if(!confirm('Switch to a manager account? You can create employee invitations.'))return;try{await api('team/become-manager','POST',{});await restoreSession();navigate('team');}catch(e){toast(e.message);}};
restoreSession();

function statusLabel(s){return ({pending:'Pending',in_progress:'In progress',completed:'Completed'})[s]||'Pending';}
function statusSelect(e){const sel=node('select');sel.setAttribute('aria-label','Timesheet status');for(const v of ['pending','in_progress','completed'])sel.add(new Option(statusLabel(v),v));sel.value=e.status||'pending';sel.onchange=async()=>{sel.disabled=true;try{await api('entries/'+e._id+'/status','PATCH',{status:sel.value});await refresh();toast('Status updated.',true);}catch(err){sel.value=e.status||'pending';toast(err.message);}finally{sel.disabled=false;}};return sel;}
bind('profile-form',async(d)=>{const {user}=await api('me','PATCH',{name:d.name});account=user;$('user-name').textContent=user.name;$('initials').textContent=user.name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();toast('Profile updated.',true);});
function renderEmployees(){const list=$('employee-details');list.replaceChildren();if(!team.length)list.append(node('p','No employees connected. Invite employees in Manager access.','muted'));for(const p of team){const item=node('div',undefined,'project-item'),info=node('div');info.append(node('strong',p.name),node('small',p.email||''),node('small',formatHours(p.entries.reduce((n,e)=>n+e.minutes,0))+' · '+p.entries.filter(e=>e.status==='completed').length+' completed · '+new Set(p.entries.map(e=>e.project)).size+' projects'));const b=node('button','View timesheets','secondary');b.onclick=()=>{$('team-employee').value=p.id;navigate('team');refreshTeamEntries();};item.append(info,b);list.append(item);}}


function selectionBox(id,scope){const c=node('input');c.type='checkbox';c.className='bulk-check';c.dataset.scope=scope;c.dataset.entry=id;c.setAttribute('aria-label','Select timesheet');c.checked=bulkSelections[scope].has(id);c.onchange=()=>{if(c.checked)bulkSelections[scope].add(id);else bulkSelections[scope].delete(id);updateBulk(scope);};return c;}
function updateBulk(scope){const visible=[...document.querySelectorAll('.bulk-check[data-scope="'+scope+'"]')];$('bulk-count-'+scope).textContent=visible.filter(c=>c.checked).length+' selected';}
for(const scope of ['personal','team']){ $('bulk-all-'+scope).onchange=()=>{for(const c of document.querySelectorAll('.bulk-check[data-scope="'+scope+'"]')){c.checked=$('bulk-all-'+scope).checked;c.onchange();}};$('bulk-apply-'+scope).onclick=async()=>{const ids=[...document.querySelectorAll('.bulk-check[data-scope="'+scope+'"]:checked')].map(c=>c.dataset.entry);if(!ids.length)return toast('Select timesheets first.');if(ids.length>500)return toast('Select up to 500 entries.');const b=$('bulk-apply-'+scope);b.disabled=true;try{const result=await api('entries/bulk/status','PATCH',{ids,status:$('bulk-status-'+scope).value});bulkSelections[scope].clear();$('bulk-all-'+scope).checked=false;await refresh();updateBulk(scope);toast(result.updated+' timesheets updated.',true);}catch(e){toast(e.message);}finally{b.disabled=false;}};}
$('project-edit-cancel').onclick=()=>$('project-edit-dialog').close();
$('project-edit-form').onsubmit=async ev=>{ev.preventDefault();const f=ev.currentTarget,d=Object.fromEntries(new FormData(f));const b=f.querySelector('button[type=submit]');b.disabled=true;try{await api('projects/'+d.id,'PUT',{name:d.name,rate:Number(d.rate),tasks:d.tasks.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),paymentDays:Number(d.paymentDays),paymentTime:d.paymentTime});$('project-edit-dialog').close();await refresh();toast('Project updated.',true);}catch(e){toast(e.message);}finally{b.disabled=false;}};
