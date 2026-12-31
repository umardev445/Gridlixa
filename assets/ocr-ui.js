(function(){
'use strict';
const $=id=>document.getElementById(id), form=$('ocr-form');if(!form)return;
const api=window.GridlixaOCR, file=$('ocr-file'),drop=$('ocr-drop'),preview=$('ocr-preview'),start=$('ocr-start'),sample=$('ocr-sample'),reset=$('ocr-reset'),status=$('ocr-status'),progress=$('ocr-progress'),results=$('ocr-results'),grid=$('ocr-grid'),summary=$('ocr-summary'),download=$('ocr-download');
const base=new URL(document.body.dataset.root+'assets/ocr/',location.href);const mode=form.dataset.format;
let rows=[],objectURL=null,input=null,busy=false,worker=null,job=0,workerLoading=null;
function setStatus(t,error=false){status.textContent=t;status.classList.toggle('error',error);}
function setBusy(b){busy=b;start.disabled=b||!input;file.disabled=b;sample.disabled=b;drop.setAttribute('aria-disabled',String(b));reset.disabled=false;progress.hidden=!b;}
function revoke(){if(objectURL)URL.revokeObjectURL(objectURL);objectURL=null;}
function clearGrid(){rows=[];grid.replaceChildren();results.hidden=true;summary.textContent='';}
function selectInput(blob,name){
 if(busy)return;
 if(!blob||!['image/jpeg','image/png'].includes(blob.type)){setStatus('Select a JPG or PNG image.',true);return;}
 if(blob.size>8*1024*1024){setStatus('Image is too large. Choose a JPG or PNG under 8 MB.',true);return;}
 job++;revoke();clearGrid();input=blob;objectURL=URL.createObjectURL(blob);preview.src=objectURL;preview.hidden=false;$('ocr-filename').textContent=name;setStatus('Image selected. When ready, extract the table.');setBusy(false);
}
file.addEventListener('change',()=>{let f=file.files[0];if(f)selectInput(f,f.name);});
drop.addEventListener('dragover',e=>{e.preventDefault();if(!busy)drop.classList.add('drag');});
drop.addEventListener('dragleave',()=>drop.classList.remove('drag'));
drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('drag');let f=e.dataTransfer.files[0];if(f)selectInput(f,f.name);});
sample.addEventListener('click',async()=>{if(busy)return;try{const res=await fetch(new URL(document.body.dataset.root+'assets/workbooks/ocr-sample.png',location.href));if(!res.ok)throw Error('Sample not available');selectInput(await res.blob(),'Gridlixa sample table');}catch(e){setStatus(e.message,true);}});
function cancel(){
 job++;let w=worker;worker=null;if(w)w.terminate().catch(()=>{});if(workerLoading){workerLoading.then(a=>a.terminate().catch(()=>{})).catch(()=>{});workerLoading=null;}
 revoke();input=null;file.value='';preview.hidden=true;preview.removeAttribute('src');$('ocr-filename').textContent='No image selected';clearGrid();setBusy(false);setStatus('Choose a clear table image to begin.');
}
reset.addEventListener('click',cancel);
function loadScript(){return new Promise((resolve,reject)=>{if(window.Tesseract)resolve();else{const s=document.createElement('script');s.src=new URL('tesseract.min.js',base);s.onload=resolve;s.onerror=()=>reject(Error('OCR files could not load. Reload this page and try again.'));document.head.append(s);}});}
async function prep(blob){
 const url=URL.createObjectURL(blob);try{
 const img=new Image();img.src=url;await img.decode();let w=img.naturalWidth,h=img.naturalHeight;
 if(!w||!h||w*h>28e6||Math.max(w,h)>7000)throw Error('Image dimensions exceed the supported limit. Crop the table and try again.');
 let scale=Math.min(2,2600/Math.max(w,h));let c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));let ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);return c;
 }finally{URL.revokeObjectURL(url);}
}
form.addEventListener('submit',async e=>{
 e.preventDefault();if(!input||busy)return;const id=++job;clearGrid();setBusy(true);progress.value=0;setStatus('Preparing the local OCR engine. First use downloads language files from Gridlixa.');
 try{
  const canvas=await prep(input);if(id!==job)return;
  await loadScript();if(id!==job)return;
  const opts={workerPath:new URL('worker.min.js',base).href,corePath:new URL('tesseract-core-lstm.js',base).href,langPath:base.href.replace(/\/$/,''),gzip:true,workerBlobURL:false,cacheMethod:'none',logger:m=>{
   if(id!==job)return;let n=Math.round((m.progress||0)*100);progress.value=n;setStatus(m.status==='recognizing text'?'Recognizing text: '+n+'%':m.status.charAt(0).toUpperCase()+m.status.slice(1)+'…');
  }};
  let promise=Tesseract.createWorker('eng',1,opts);workerLoading=promise;
  let w=await promise;if(workerLoading===promise)workerLoading=null;if(id!==job){await w.terminate();return;}worker=w;await w.setParameters({tessedit_pageseg_mode:6,preserve_interword_spaces:'1'});
  let res=await w.recognize(canvas,{}, {text:true,tsv:true});if(id!==job)return;
  let parsed=api.reconstruct(api.parseTSV(res.data.tsv));if(!parsed.rows.length)throw Error('No readable text was detected. Try a sharp, well-lit crop.');
  rows=parsed.rows;render();results.hidden=false;setStatus((parsed.truncated?'Result limited to 500 rows and 40 columns. ':'')+'Text detected. Review every cell against your image before downloading.');summary.textContent=rows.length+' rows × '+rows[0].length+' columns. Layout is estimated.';
 }catch(err){if(id===job)setStatus('Could not extract the table: '+(err.message||String(err)),true);}
 finally{if(id===job){if(worker){await worker.terminate().catch(()=>{});worker=null;}setBusy(false);}}
});
function render(){
 grid.replaceChildren();let tbl=document.createElement('table');tbl.className='ocr-table';let cap=document.createElement('caption');cap.textContent='Editable extracted cells';tbl.append(cap);let head=document.createElement('thead'),hr=document.createElement('tr');let blank=document.createElement('th');blank.textContent='Row';hr.append(blank);
 for(let j=0;j<(rows[0]||[]).length;j++){let th=document.createElement('th');th.scope='col';th.textContent=String(j+1);hr.append(th);}
 head.append(hr);tbl.append(head);let body=document.createElement('tbody');
 rows.forEach((row,i)=>{let tr=document.createElement('tr'),th=document.createElement('th');th.scope='row';th.textContent=String(i+1);tr.append(th);row.forEach((v,j)=>{let td=document.createElement('td'),inp=document.createElement('input');inp.type='text';inp.value=v;inp.maxLength=api.MAX_CELL;inp.setAttribute('aria-label','Row '+(i+1)+', column '+(j+1));inp.addEventListener('input',()=>rows[i][j]=inp.value);td.append(inp);tr.append(td);});body.append(tr);});tbl.append(body);grid.append(tbl);summary.textContent=rows.length+' rows × '+rows[0].length+' columns. Layout is estimated.';
}
$('ocr-add-row').addEventListener('click',()=>{if(rows.length>=api.MAX_ROWS)return;rows.push(Array(rows[0].length).fill(''));render();});
$('ocr-add-col').addEventListener('click',()=>{if(rows[0].length>=api.MAX_COLS)return;rows.forEach(r=>r.push(''));render();});
$('ocr-remove-row').addEventListener('click',()=>{if(rows.length>1){rows.pop();render();}});
$('ocr-remove-col').addEventListener('click',()=>{if(rows[0].length>1){rows.forEach(r=>r.pop());render();}});
download.addEventListener('click',()=>{
 if(!rows.length)return;try{const csv=mode==='csv',blob=csv?new Blob([api.safeCSV(rows,$('ocr-delimiter').value==='tab'?'\t':$('ocr-delimiter').value)],{type:'text/csv;charset=utf-8'}):new Blob([api.xlsx(rows,$('ocr-numbers').checked)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});const u=URL.createObjectURL(blob);let a=document.createElement('a');a.href=u;a.download='gridlixa-extracted.'+(csv?'csv':'xlsx');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1500);setStatus('Download prepared. Check the exported file against your image.');}catch(e){setStatus(e.message,true);}
});
})();
