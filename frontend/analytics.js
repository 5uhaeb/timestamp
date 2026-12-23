// Calendar-day aggregations: date-only entries do not acquire invented timestamps.
function dashboardRange(period,offset=0,customFrom='',customTo='',now=new Date()){
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  if(period==='custom'){
    if(!customFrom||!customTo||customFrom>customTo)return null;
    return {from:customFrom,to:customTo};
  }
  let start,end;
  if(period==='daily'){start=addDays(today,offset);end=start;}
  else if(period==='monthly'){start=new Date(today.getFullYear(),today.getMonth()+offset,1);end=new Date(start.getFullYear(),start.getMonth()+1,0);}
  else{
    const length=period==='biweekly'?14:7;
    start=addDays(today,-today.getDay()+offset*length-(length-7));end=addDays(start,length-1);
  }
  return {from:localDate(start),to:localDate(end)};
}
function aggregateDays(data,range){
  const start=dateFrom(range.from),end=dateFrom(range.to);
  const days=Math.round((Date.UTC(end.getFullYear(),end.getMonth(),end.getDate())-Date.UTC(start.getFullYear(),start.getMonth(),start.getDate()))/86400000)+1;
  const step=days<=31?1:days<=180?7:Math.ceil(days/20);
  const buckets=[];
  for(let i=0;i<days;i+=step){
    const a=addDays(start,i),b=addDays(start,Math.min(i+step-1,days-1));
    const from=localDate(a),to=localDate(b),rows=data.filter(e=>e.date>=from&&e.date<=to);
    buckets.push({label:shortDate(a)+(step>1?' – '+shortDate(b):''),hours:rows.reduce((n,e)=>n+e.minutes,0)/60,amount:rows.reduce((n,e)=>n+(Number.isFinite(e.rateCents)?earned(e):0),0)});
  }
  return buckets;
}
function chartScale(max){
  if(!(max>0))return 1;
  const raw=max/4,power=10**Math.floor(Math.log10(raw)),step=[1,2,2.5,5,10].find(n=>n*power>=raw)*power;
  return step*4;
}
function drawMetricChart(el,buckets,key,label,format,hasRows){
  if(el.chartInstance){el.chartInstance.destroy();el.chartInstance=null;}
  el.replaceChildren();
  if(hasRows&&typeof Chart!=='undefined'){
    const scroll=node('div',undefined,'metric-scroll'),wrapper=node('div',undefined,'canvas-chart'),canvas=node('canvas');
    wrapper.style.minWidth=Math.max(230,buckets.length*32)+'px';
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label',label+': '+buckets.map(b=>b.label+' '+format(b[key])).join('; '));
    wrapper.append(canvas);scroll.append(wrapper);el.append(scroll);
    el.chartInstance=new Chart(canvas,{type:'bar',data:{labels:buckets.map(b=>b.label),datasets:[{label,data:buckets.map(b=>b[key]),backgroundColor:key==='hours'?'#247b72':'#5476aa',borderRadius:4,maxBarThickness:45}]},options:{responsive:true,maintainAspectRatio:false,animation:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>label+': '+format(ctx.parsed.y)}}},scales:{x:{title:{display:true,text:el.closest('#comparison')?'Employee':'Date'},ticks:{maxRotation:50,minRotation:0,autoSkip:false},grid:{display:false}},y:{beginAtZero:true,title:{display:true,text:label},ticks:{callback:v=>format(v)},suggestedMax:chartScale(Math.max(...buckets.map(b=>b[key])))}}}});
    return;
  }
  if(!hasRows){el.append(node('p','No entries in this period.','chart-empty muted'));return;}
  const axis=node('div',undefined,'metric-axis'),max=chartScale(Math.max(...buckets.map(b=>b[key])));
  for(let i=4;i>=0;i--)axis.append(node('span',format(max*i/4)));
  const scroll=node('div',undefined,'metric-scroll'),plot=node('div',undefined,'metric-plot');
  plot.style.gridTemplateColumns='repeat('+buckets.length+', minmax(34px, 1fr))';
  plot.style.minWidth=(buckets.length*39)+'px';
  for(const b of buckets){
    const col=node('div',undefined,'metric-column'),bar=node('div',undefined,'metric-track'),fill=node('div',undefined,'metric-fill '+key);
    fill.style.height=(b[key]/max*100)+'%';bar.append(fill);
    const value=node('span',format(b[key]),'metric-tooltip');bar.append(value);
    bar.tabIndex=0;bar.title=b.label+' — '+label+': '+format(b[key]);bar.setAttribute('aria-label',bar.title);
    col.append(bar,node('span',b.label,'metric-label'));plot.append(col);
  }
  scroll.append(plot);el.append(axis,scroll);
}
