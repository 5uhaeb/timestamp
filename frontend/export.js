/* Self-contained exports: no remote scripts or upload of private earnings. */
function downloadReport(data,type,ext){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download='timestamp-timesheet.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function xlsxBytes(rows){
  const enc=new TextEncoder(),xml=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const sheet='<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>(typeof v==='number'&&Number.isFinite(v)?'<c r="'+String.fromCharCode(65+j)+(i+1)+'"><v>'+v+'</v></c>':'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>')).join('')+'</row>').join('')+'</sheetData></worksheet>';
  const files={'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>','_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>','xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Timesheet" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':sheet};
  const crc=b=>{let c=0xffffffff;for(const n of b){c^=n;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
  const make=(size,vals)=>{const b=new Uint8Array(size),v=new DataView(b.buffer);for(const [pos,width,n] of vals)width===2?v.setUint16(pos,n,true):v.setUint32(pos,n,true);return b;};
  const chunks=[],central=[];let offset=0,cs=0;
  for(const [name,raw] of Object.entries(files)){const n=enc.encode(name),d=enc.encode(raw),c=crc(d);const l=make(30,[[0,4,0x04034b50],[4,2,20],[14,4,c],[18,4,d.length],[22,4,d.length],[26,2,n.length]]);chunks.push(l,n,d);const h=make(46,[[0,4,0x02014b50],[4,2,20],[6,2,20],[16,4,c],[20,4,d.length],[24,4,d.length],[28,2,n.length],[42,4,offset]]);central.push(h,n);offset+=l.length+n.length+d.length;cs+=h.length+n.length;}
  const end=make(22,[[0,4,0x06054b50],[8,2,Object.keys(files).length],[10,2,Object.keys(files).length],[12,4,cs],[16,4,offset]]);return new Blob([...chunks,...central,end]);
}
function printTimesheet(rows){
  const w=window.open('','_blank');if(!w)throw Error('Allow pop-ups to print or save the PDF.');
  const doc=w.document;doc.title='Timestamp timesheet';
  const style=doc.createElement('style');
  style.textContent=`@page{size:A4 landscape;margin:10mm}
    *{box-sizing:border-box}body{font:10px Arial,sans-serif;color:#243241;margin:20px}
    h1{font-size:20px;font-weight:600;margin:0 0 14px;color:#183c34}
    table{width:100%;border-collapse:collapse;table-layout:fixed}
    th,td{border:1px solid #d8e0df;padding:5px 4px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
    th{background:#e8f4ef;color:#244a40;font-weight:700}
    td.fixed{white-space:nowrap;overflow-wrap:normal}th.fixed{overflow-wrap:normal}
    td.numeric,th.numeric{text-align:right;font-variant-numeric:tabular-nums}
    thead{display:table-header-group}
    tbody tr:nth-child(even){background:#f8faf9}
    tbody tr.total{font-weight:bold;background:#e8f4ef}
    tr{break-inside:avoid}
    .print-action{font:600 14px Arial,sans-serif;color:white;background:#176956;border:0;border-radius:6px;padding:10px 14px;cursor:pointer;margin-bottom:14px}
    @media print{body{margin:0}.print-action{display:none}th,tbody tr.total{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    @media screen{body{min-width:990px}}`;
  doc.head.append(style);
  const title=doc.createElement('h1');title.textContent='Timestamp timesheet';doc.body.append(title);
  const button=doc.createElement('button');button.type='button';button.className='print-action';button.textContent='Print / Save PDF';button.onclick=()=>w.print();doc.body.append(button);
  const table=doc.createElement('table'),columns=doc.createElement('colgroup');
  const weights={'Employee':13,'Date':11,'Client':10,'Project':11,'Task':9,'Start time':8,'End time':8,'Hours':7,'Status':9,'Rate':8,'Amount':10,'Notes':13};
  const fixed=new Set(['Date','Start time','End time','Hours','Status','Rate','Amount']);
  const numeric=new Set(['Hours','Rate','Amount']);
  const labels=rows[0]||[],total=labels.reduce((n,label)=>n+(weights[label]||10),0)||1;
  for(const label of labels){const col=doc.createElement('col');col.style.width=((weights[label]||10)/total*100)+'%';columns.append(col);}table.append(columns);
  for(let i=0;i<rows.length;i++){
    const part=i===0?table.createTHead():(table.tBodies[0]||table.createTBody()),tr=part.insertRow();
    const isTotal=i===rows.length-1&&i>0&&rows[i][0]==='TOTAL HOURS'&&labels.indexOf('Hours')>0;
    if(isTotal)tr.classList.add('total');
    rows[i].forEach((v,j)=>{
      if(isTotal&&j>0&&j<labels.indexOf('Hours'))return;
      const cell=doc.createElement(i===0?'th':'td');cell.textContent=v??'';
      if(isTotal&&j===0)cell.colSpan=labels.indexOf('Hours');
      if(fixed.has(labels[j]))cell.classList.add('fixed');
      if(numeric.has(labels[j])){cell.classList.add('numeric');if(i>0&&String(v??'').length>11)cell.style.fontSize='9px';}
      tr.append(cell);
    });
  }
  doc.body.append(table);w.focus();w.print();
}
function exportTimesheet(rows,format){
  if(format==='json')return downloadReport(JSON.stringify(rows.slice(1).map(r=>Object.fromEntries(rows[0].map((h,i)=>[h,r[i]]))),null,2),'application/json','json');
  if(format==='xlsx')return downloadReport(xlsxBytes(rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','xlsx');
  if(format==='pdf')return printTimesheet(rows);
  downloadReport('\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8','csv');
}

