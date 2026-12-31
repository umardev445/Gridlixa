/* Gridlixa local OCR table reconstruction and safe XLSX/CSV export.
   OCR is approximate; editable result and human review are required. */
(function(root){
'use strict';
const MAX_ROWS=500, MAX_COLS=40, MAX_CELL=1000;
function median(a){let b=a.slice().sort((x,y)=>x-y);return b.length?b[Math.floor(b.length/2)]:1;}
function parseTSV(tsv){
 return String(tsv||'').split(/\r?\n/).slice(1).map(l=>{
  const p=l.split('\t');if(p.length<12||Number(p[0])!==5)return null;
  const [x,y,w,h,conf]=p.slice(6,11).map(Number);const text=p.slice(11).join('\t').trim();
  if(!text||![x,y,w,h,conf].every(Number.isFinite)||w<=0||h<=0)return null;
  return {x,y,w,h,conf,text};
 }).filter(Boolean);
}
function reconstruct(words){
 if(!words.length)return {rows:[],confidence:null,wordCount:0,truncated:false};
 let height=Math.max(4,median(words.map(w=>w.h))), tol=Math.max(5,height*.63);
 const lines=[];
 for(const w of words.slice().sort((a,b)=>(a.y+a.h/2)-(b.y+b.h/2)||a.x-b.x)){
  const cy=w.y+w.h/2;let row=lines[lines.length-1];
  if(!row||Math.abs(cy-row.cy)>tol)lines.push(row={cy,words:[]});
  row.words.push(w);row.cy=row.words.reduce((a,v)=>a+v.y+v.h/2,0)/row.words.length;
 }
 // Split line into visually separated cells. Ordinary inter-word spaces remain in a cell.
 const runs=lines.map(l=>{
  const a=l.words.sort((x,y)=>x.x-y.x), groups=[];
  for(const w of a){
   let g=groups[groups.length-1];const gap=g?w.x-g.right:0;
   if(!g||gap>Math.max(12,height*1.0)){groups.push({x:w.x,right:w.x+w.w,text:w.text})}
   else{g.text+=' '+w.text;g.right=Math.max(g.right,w.x+w.w)}
  }return groups;
 });
 // Build column anchors from a well-populated line; include additional clearly separated columns.
 let widest=runs.reduce((a,b)=>b.length>a.length?b:a,[]);
 let anchors=widest.map(r=>r.x).slice(0,MAX_COLS);
 if(!anchors.length)return {rows:[],confidence:null,wordCount:0,truncated:false};
 let truncated=lines.length>MAX_ROWS||widest.length>MAX_COLS;
 const split=anchors.map((x,i)=>i===0?-Infinity:(anchors[i-1]+x)/2);
 const rows=runs.slice(0,MAX_ROWS).map(rr=>{
  const arr=Array(anchors.length).fill('');
  rr.forEach(g=>{
   let i=0;for(let j=1;j<split.length;j++)if(g.x>=split[j])i=j;
   if(arr[i])arr[i]+=' '+g.text;else arr[i]=g.text;
  });
  return arr.map(t=>t.slice(0,MAX_CELL));
 });
 const conf=words.filter(w=>w.conf>=0);return {rows,confidence:conf.length?Math.round(conf.reduce((a,w)=>a+w.conf,0)/conf.length):null,wordCount:words.length,truncated};
}
function safeCSV(rows,delimiter=','){
 if(![',',';','\t'].includes(delimiter))throw Error('Unsupported separator.');
 return '\uFEFF'+rows.map(row=>row.map(value=>{
  let s=String(value??'');
  if((/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))&&!/^[-+]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s.trim()))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
 }).join(delimiter)).join('\r\n')+'\r\n';
}
const enc=new TextEncoder();
function xml(s){return String(s??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');}
function col(n){let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
let crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(data){let c=0xffffffff;for(const x of data)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function zipStore(files){
 const parts=[],cd=[];let offset=0;const u=(n)=>new Uint8Array(n);const view=b=>new DataView(b.buffer);
 for(const [name,content] of Object.entries(files)){
  const fn=enc.encode(name),data=enc.encode(content),crc=crc32(data),h=u(30),v=view(h);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,fn.length,true);
  const c=u(46),cv=view(c);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,fn.length,true);cv.setUint32(42,offset,true);
  parts.push(h,fn,data);cd.push(c,fn);offset+=h.length+fn.length+data.length;
 }
 const csize=cd.reduce((a,b)=>a+b.length,0),e=u(22),ev=view(e),n=Object.keys(files).length;ev.setUint32(0,0x06054b50,true);ev.setUint16(8,n,true);ev.setUint16(10,n,true);ev.setUint32(12,csize,true);ev.setUint32(16,offset,true);
 const out=u(offset+csize+e.length);let p=0;for(const a of [...parts,...cd,e]){out.set(a,p);p+=a.length;}return out;
}
function xlsx(rows,plainNumbers=false){
 if(!rows.length||!rows[0].length)throw Error('No cells to export.');
 if(rows.length>MAX_ROWS||rows.some(r=>r.length>MAX_COLS))throw Error('Too many cells.');
 const X='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const cells=rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((value,j)=>{
  let raw=String(value??'').slice(0,MAX_CELL), ref=col(j)+(i+1);
  // Preserve leading zero IDs and high precision values; only opt-in simple decimal numbers.
  if(plainNumbers&&/^-?(?:0|[1-9]\d{0,13})(?:\.\d{1,8})?$/.test(raw)&&raw.replace(/[^0-9]/g,'').length<=15&&Number.isFinite(Number(raw))&&!(raw.length>1&&raw[0]==='0'&&raw[1]!=='.'))return '<c r="'+ref+'"><v>'+Number(raw)+'</v></c>';
  return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(raw)+'</t></is></c>';
 }).join('')+'</row>').join('');
 return zipStore({
  '[Content_Types].xml':X+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':X+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':X+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Extracted table" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':X+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml':X+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+cells+'</sheetData></worksheet>'
 });
}
const api={parseTSV,reconstruct,safeCSV,xlsx,MAX_ROWS,MAX_COLS,MAX_CELL};
if(typeof module==='object'&&module.exports)module.exports=api;else root.GridlixaOCR=api;
})(typeof globalThis==='object'?globalThis:this);
