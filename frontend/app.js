let projects = [], entries = [], editing = null, weekOffset = 0;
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
function message(text='', good=false){const el=$('dashboard').hidden?$('auth-message'):$('message');el.textContent=text;el.classList.toggle('success',good);}
async function api(path,method='GET',body){
  const r=await fetch('/api/'+path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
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
  projects=[];entries=[];editing=null;weekOffset=0;activeView='';
  for(const id of ['logs','project-list','manager-list','team-list','delivery-history','chart'])$(id).replaceChildren();
  for(const id of ['entry','project','report-settings','manager-form','export-form'])$(id).reset();
  $('delivery-from').value='';$('delivery-to').value='';$('user-name').textContent='Account';$('initials').textContent='T';
  $('login').elements.password.value='';document.title='Timestamp — Timesheets';authMode(false);if(notice)message(notice);
}
async function openWorkspace(user){
  const name=user?.name||'Account';$('user-name').textContent=name;$('initials').textContent=name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
  $('today-label').textContent=new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  resetEntry();$('report-settings').reset();await refresh();const settings=await api('settings');const sf=$('report-settings').elements;
  sf.folder.value=settings.folder||'';sf.email.value=settings.email||'';sf.weekly.checked=settings.weekly??true;sf.monthly.checked=settings.monthly??true;sf.drive.checked=settings.drive??true;
  populateTimezones(sf.timezone,settings.timezone);for(const k of ['emailDays','driveDays','emailTime','driveTime'])if(settings[k]!=null)sf[k].value=settings[k];
  await refreshDelivery();$('auth').hidden=true;$('session-check').hidden=true;$('dashboard').hidden=false;renderView();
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
bind('login',async(d)=>{await api('auth/login','POST',d);$('login').elements.password.value='';await restoreSession();});
$('logout').onclick=async()=>{const button=$('logout');button.disabled=true;try{await api('logout','POST',{});showSignIn('Signed out successfully.');}catch(err){if(err.status===401)showSignIn();else message('Sign-out could not be confirmed. Please try again.');}finally{button.disabled=false;}};
function updateEntryAvailability(){ $('save-entry').disabled=!projects.length; $('entry-hint').hidden=!!projects.length; }
function resetEntry(){editing=null;$('entry').reset();$('entry').elements.date.value=localDate(new Date());$('entry-title').textContent='Log time';$('save-entry').textContent='Save time entry';$('cancel-edit').hidden=true;}
$('cancel-edit').onclick=resetEntry;
bind('project',async(d,f)=>{await api('projects','POST',{...d,rate:Number(d.rate)});f.reset();await refresh();message('Project added.',true);});
bind('entry',async(d)=>{const minutes=Math.round(Number(d.hours)*60);if(minutes<1||minutes>1440)throw Error('Enter between one minute and 24 hours.');const wasEditing=!!editing;await api('entries'+(editing?'/'+editing:''),editing?'PUT':'POST',{project:d.project,date:d.date,minutes,notes:d.notes,task:d.task||''});resetEntry();await refresh();message(wasEditing?'Time entry updated.':'Time entry saved.',true);});
function week(){const now=new Date();const start=addDays(new Date(now.getFullYear(),now.getMonth(),now.getDate()-now.getDay()),weekOffset*7);return {start,end:addDays(start,7)};}
function inRange(e,start,end){return e.date>=localDate(start)&&e.date<localDate(end);}
function renderSummary(){const {start,end}=week();const subset=entries.filter(e=>inRange(e,start,end));const minutes=subset.reduce((n,e)=>n+e.minutes,0);$('week-label').textContent=shortDate(start)+' – '+shortDate(addDays(end,-1));$('summary').textContent=formatHours(minutes);$('earnings').textContent=formatMoney(subset.reduce((n,e)=>n+earned(e),0));$('project-count').textContent=new Set(subset.map(e=>String(e.project))).size;$('chart-total').textContent=formatHours(minutes);const days=Array.from({length:7},(_,i)=>{const d=addDays(start,i);return {d,min:subset.filter(e=>e.date===localDate(d)).reduce((n,e)=>n+e.minutes,0)};});const max=Math.max(60,...days.map(x=>x.min));$('chart').replaceChildren();for(const {d,min} of days){const day=node('div',undefined,'day'+(localDate(d)===localDate(new Date())?' today':''));const value=node('span',min?Number((min/60).toFixed(1))+'h':'0h','day-value');const track=node('div',undefined,'bar-track');const fill=node('div',undefined,'bar-fill');fill.style.height=(min/max*100)+'%';track.append(fill);day.append(value,track,node('span',d.toLocaleDateString(undefined,{weekday:'short'}),'day-label'));day.setAttribute('aria-label',prettyDate(localDate(d))+': '+formatHours(min));$('chart').append(day);}}
for(const [id,delta] of [['prev-week',-1],['next-week',1]])$(id).onclick=()=>{weekOffset+=delta;renderSummary();renderHistory();};
$('current-week').onclick=()=>{weekOffset=0;renderSummary();renderHistory();};
$('filter-period').onchange=renderHistory;$('filter-project').onchange=renderHistory;
function renderHistory(){const {start,end}=week();const now=new Date(),monthStart=new Date(now.getFullYear(),now.getMonth(),1),monthEnd=new Date(now.getFullYear(),now.getMonth()+1,1);const period=$('filter-period').value,project=$('filter-project').value;const visible=entries.filter(e=>(project==='all'||e.project===project)&&(period==='all'||(period==='week'?inRange(e,start,end):inRange(e,monthStart,monthEnd))));$('history-count').textContent=visible.length+' '+(visible.length===1?'entry':'entries')+' · '+formatHours(visible.reduce((n,e)=>n+e.minutes,0));$('logs').replaceChildren();$('empty-history').hidden=!!visible.length;$('logs').closest('table').hidden=!visible.length;for(const e of visible){const row=$('logs').insertRow();const vals=[prettyDate(e.date),null,formatHours(e.minutes),formatMoney(earned(e)),e.notes||'—'];const labels=['Date','Client / project','Hours','Earnings','Notes','Actions'];vals.forEach((v,i)=>{const cell=row.insertCell();cell.dataset.label=labels[i];if(i===1){cell.append(node('strong',e.projectName+(e.task?' / '+e.task:'')),node('small',e.client));}else cell.textContent=v;});const action=row.insertCell();action.dataset.label=labels[5];const edit=node('button','Edit','table-action');edit.type='button';edit.onclick=()=>{editing=e._id;const f=$('entry').elements;$('entry-client').value=e.client;syncProjects();f.project.value=e.project;syncTasks();f.task.value=e.task||'';f.date.value=e.date;f.hours.value=e.minutes/60;f.notes.value=e.notes;$('entry-title').textContent='Edit time entry';$('save-entry').textContent='Update entry';$('cancel-edit').hidden=false;navigate('log-time');f.project.focus({preventScroll:true});};const del=node('button','Delete','table-action danger');del.type='button';del.onclick=async()=>{if(!confirm('Delete this time entry?'))return;try{await api('entries/'+e._id,'DELETE');if(editing===e._id)resetEntry();await refresh();message('Time entry deleted.',true);}catch(err){message(err.message);}};action.append(edit,del);}}
function renderProjects(){const list=$('project-list');list.replaceChildren();if(!projects.length){list.append(node('p','No projects yet. Add your first project above.','muted'));}for(const p of projects){const item=node('div',undefined,'project-item'),left=node('div');left.append(node('strong',p.name),node('small',p.client));item.append(left,node('span',formatMoney(p.rateCents/100)+' / hr','rate'));const b=node('button','Add task','secondary small');b.type='button';b.onclick=async()=>{const name=prompt('Task name');if(!name?.trim())return;try{await api('projects/'+p._id+'/tasks','POST',{name});await refresh();message('Task added.',true)}catch(e){message(e.message)}};item.append(b);list.append(item);}}
function renderOptions(){const sel=$('entry').elements.project,filter=$('filter-project');const old=sel.value,oldFilter=filter.value;sel.replaceChildren(new Option('Choose a project',''));filter.replaceChildren(new Option('All projects','all'));for(const p of projects){sel.add(new Option(p.client+' / '+p.name,p._id));filter.add(new Option(p.name,p._id));}if(projects.some(p=>p._id===old))sel.value=old;else if(projects.length===1)sel.value=projects[0]._id;if(projects.some(p=>p._id===oldFilter))filter.value=oldFilter;updateEntryAvailability();}
async function refresh(){[projects,entries]=await Promise.all([api('projects'),api('entries')]);renderOptions();setupSelectors();renderSummary();renderHistory();renderProjects();await refreshTeam();}
const views={overview:'Overview','log-time':'Log time',history:'Timesheets',projects:'Projects & clients',reports:'Exports',settings:'Email & Drive',team:'Manager access',help:'Help'};
const extraViews=new Set(['reports','settings','team','help']);
let activeView='';
function setMore(open){$('mobile-menu').hidden=!open;$('more-nav').setAttribute('aria-expanded',String(open));}
function renderView(requested=location.hash.slice(1),focus=false){
  const view=Object.hasOwn(views,requested)?requested:'overview';
  const changed=activeView!==view;activeView=view;
  document.querySelectorAll('[data-view]').forEach(el=>{el.hidden=el.id!==view;});
  document.querySelectorAll('[data-nav]').forEach(a=>{const selected=a.dataset.nav===view;a.classList.toggle('active',selected);if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  $('more-nav').classList.toggle('active',extraViews.has(view));setMore(false);
  $('page-title').textContent=views[view];$('page-crumb').textContent=views[view];document.title=views[view]+' | Timestamp';
  document.querySelector('.top-action').hidden=view==='log-time';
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
function syncProjects(){const c=$('entry-client').value;options($('entry').elements.project,projects.filter(p=>!c||p.client===c).map(p=>[p.client+' / '+p.name,p._id]),'Choose project');syncTasks();}
function syncExport(){const c=$('export-client').value;options($('export-project'),projects.filter(p=>!c||p.client===c).map(p=>[p.client+' / '+p.name,p._id]),'All projects');syncExportTasks();}
function syncExportTasks(){const p=$('export-project').value,c=$('export-client').value;options($('export-task'),[...new Set(projects.filter(x=>(!p||x._id===p)&&(!c||x.client===c)).flatMap(x=>x.tasks||[]))].map(t=>[t,t]),'All tasks');}
function setupSelectors(){const clients=[...new Set(projects.map(p=>p.client))].map(c=>[c,c]);options($('entry-client'),clients,'All clients');options($('export-client'),clients,'All clients');syncProjects();syncExport();}
$('entry-client').onchange=syncProjects;$('entry').elements.project.onchange=syncTasks;$('export-client').onchange=syncExport;$('export-project').onchange=syncExportTasks;
bind('report-settings',async(d,f)=>{await api('settings','PUT',{folder:d.folder,email:d.email,weekly:!!d.email&&f.elements.weekly.checked,monthly:!!d.email&&f.elements.monthly.checked,drive:!!d.folder&&f.elements.drive.checked,timezone:d.timezone,emailDays:Number(d.emailDays),driveDays:Number(d.driveDays),emailTime:d.emailTime,driveTime:d.driveTime});message('Reporting preferences saved.',true);await refreshDelivery();});
async function refreshDelivery(){const [status,history]=await Promise.all([api('notifier/status'),api('reports/history')]);$('integration-status').textContent=!status.hasDestination?'Add your email or Drive folder to begin.':!status.approved?'Preferences saved. Awaiting administrator approval.':status.connected?'Automatic reporting active':status.configured?'Reporting ready; waiting for delivery service':'Reporting service setup is pending';$('delivery-history').replaceChildren();if(!history.length)$('delivery-history').append(node('p','No delivery history yet.','muted'));for(const j of history){const row=node('div',undefined,'project-item'),details=node('div');details.append(node('strong',j.kind+' · '+j.from+' – '+j.to),node('small',j.status+(j.error?' · '+j.error:'')));row.append(details);if(j.link){const a=node('a','Open sheet');a.href=j.link;a.target='_blank';a.rel='noopener';row.append(a);} if(j.status==='failed'&&j.attempts<3){const retry=node('button','Retry','secondary');retry.type='button';retry.onclick=async()=>{try{await api('reports/retry','POST',{id:j._id});await refreshDelivery()}catch(e){message(e.message)}};row.append(retry);} $('delivery-history').append(row);}}
$('refresh-delivery').onclick=()=>refreshDelivery().catch(e=>message(e.message));
for(const kind of ['email','drive'])$('send-'+kind).onclick=async()=>{try{const w=week(),from=$('delivery-from').value||localDate(w.start),to=$('delivery-to').value||localDate(addDays(w.end,-1));if(from>to)throw Error('Choose a valid date range.');await api('reports/'+kind,'POST',{from,to});message('Report queued for delivery.',true);await refreshDelivery();}catch(e){message(e.message)}};
function csvCell(v){let s=String(v??'');if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
bind('export-form',async(d,f)=>{if(d.from&&d.to&&d.from>d.to)throw Error('Invalid date range');const priv=f.elements.private.checked;const rows=[['Date','Client','Project','Task','Hours','Notes',...(priv?['Hourly rate','Earnings']:[])]];const selected=entries.filter(e=>(!d.from||e.date>=d.from)&&(!d.to||e.date<=d.to)&&(!d.client||e.client===d.client)&&(!d.project||e.project===d.project)&&(!d.task||e.task===d.task));for(const e of selected){rows.push([e.date,e.client,e.projectName,e.task||'',Number((e.minutes/60).toFixed(4)),e.notes,...(priv?[Number((e.rateCents/100).toFixed(2)),Number(earned(e).toFixed(2))]:[])]);}if(d.format!=='json')rows.push(['TOTAL HOURS','','','',Number((selected.reduce((n,e)=>n+e.minutes,0)/60).toFixed(4)),'',...(priv?['',Number(selected.reduce((n,e)=>n+earned(e),0).toFixed(2))]:[])]);exportTimesheet(rows,d.format);});

async function refreshTeam(){const [shares,team]=await Promise.all([api('managers'),api('team')]);$('manager-list').replaceChildren();$('team-list').replaceChildren();if(!shares.length)$('manager-list').append(node('p','No managers have access yet.','muted'));if(!team.length)$('team-list').append(node('p','No shared timesheets yet.','muted'));for(const m of shares){const row=node('div',undefined,'project-item');const b=node('button','Revoke','secondary');b.onclick=async()=>{try{await api('managers/'+m._id,'DELETE');await refreshTeam()}catch(e){message(e.message)}};row.append(node('span',m.email),b);$('manager-list').append(row)}for(const person of team){const group=node('div');group.append(node('h3',person.name));for(const e of person.entries){const row=node('div',undefined,'project-item');row.append(node('span',[e.date,e.client,e.projectName,e.task].filter(Boolean).join(' / ')),node('strong',formatHours(e.minutes)));group.append(row)}$('team-list').append(group)}}
bind('manager-form',async(d,f)=>{await api('managers','POST',d);f.reset();await refreshTeam();message('Manager access granted.',true)});


restoreSession();
