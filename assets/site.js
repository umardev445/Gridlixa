(function(root){
  'use strict';
  const MAXCOL=16384, MAXROW=1048576, MAXCSV=5*1024*1024;
  function colToNum(raw){
    const s=String(raw).trim().toUpperCase();
    if(!/^[A-Z]{1,3}$/.test(s)) throw Error('Enter Excel column letters, such as A, AA or XFD.');
    let n=0;for(const c of s)n=n*26+c.charCodeAt(0)-64;
    if(n>MAXCOL)throw Error('Excel columns end at XFD (16,384).');
    return n;
  }
  function numToCol(raw){
    const s=String(raw).trim();
    if(!/^\d+$/.test(s))throw Error('Enter a whole number from 1 to 16384.');
    let n=Number(s);if(!Number.isSafeInteger(n)||n<1||n>MAXCOL)throw Error('Enter a number from 1 to 16384.');
    let out='';while(n){n--;out=String.fromCharCode(65+n%26)+out;n=Math.floor(n/26);}
    return out;
  }
  function parseCell(s){
    const m=String(s).trim().toUpperCase().match(/^(\$?)([A-Z]{1,3})(\$?)([1-9]\d{0,6})$/);
    if(!m)throw Error('Use an A1 cell reference such as B2 or $B$2.');
    const c=colToNum(m[2]),r=Number(m[4]);if(r>MAXROW)throw Error('Excel row numbers must not exceed 1048576.');
    return {c,r,text:m[0]};
  }
  function parseRange(value){
    const seg=String(value).trim().split(':');
    if(seg.length>2||!seg[0])throw Error('Use a cell or rectangular range such as B2:B20.');
    const a=parseCell(seg[0]),b=seg.length===2?parseCell(seg[1]):a;
    if(b.c<a.c||b.r<a.r)throw Error('Enter the range from its top-left to bottom-right cell.');
    return {text:a.text+(seg.length===2?':'+b.text:''),rows:b.r-a.r+1,cols:b.c-a.c+1};
  }
  function sameShape(a,b){return a.rows===b.rows&&a.cols===b.cols;}
  function q(value){return '"'+String(value).replace(/"/g,'""')+'"';}
  function criterion(value,mode){
    if(mode==='cell')return parseCell(value).text;
    if(mode==='number'){
      const s=String(value).trim();if(!/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)||!Number.isFinite(Number(s)))throw Error('Enter a finite number for a numeric criterion.');
      return String(Number(s));
    }
    if(mode==='text')return q(value);
    throw Error('Choose a criterion type.');
  }
  function buildFormula(config){
    const fn=config.fn;
    if(fn==='XLOOKUP'){
      const lookup=parseRange(config.lookupRange),ret=parseRange(config.returnRange);
      if(lookup.rows!==1&&lookup.cols!==1)throw Error('The lookup range must be a single row or column.');
      if(!sameShape(lookup,ret))throw Error('For this builder, the lookup and return ranges must have the same dimensions.');
      const val=criterion(config.lookupValue,config.lookupMode);
      const missing=config.missing===undefined?'Not found':config.missing;
      return '=XLOOKUP('+[val,lookup.text,ret.text,q(missing),'0'].join(',')+')';
    }
    if(fn!=='SUMIFS'&&fn!=='COUNTIFS')throw Error('Choose SUMIFS, COUNTIFS or XLOOKUP.');
    const first=parseRange(config.range1),args=[];
    if(fn==='SUMIFS'){
      const sum=parseRange(config.sumRange);if(!sameShape(sum,first))throw Error('The sum range and criteria ranges must have the same dimensions.');
      args.push(sum.text);
    }
    args.push(first.text,criterion(config.value1,config.mode1));
    if(config.second){
      const second=parseRange(config.range2);if(!sameShape(first,second))throw Error('Both criteria ranges must have the same dimensions.');
      args.push(second.text,criterion(config.value2,config.mode2));
    }
    return '='+fn+'('+args.join(',')+')';
  }
  // RFC-style delimited text parsing, including escaped quotes and line breaks
  // inside quoted fields. No dynamic code or network requests.
  function parseCSV(input,delimiter=','){
    if([',',';','\t'].indexOf(delimiter)<0)throw Error('Unsupported delimiter.');
    let s=String(input).replace(/^\uFEFF/,'');
    if(s.length>MAXCSV)throw Error('The CSV is too large for this tool. Limit: 5 MB.');
    if(!s.length)return [];
    let out=[],row=[],cell='',quoted=false,afterQuote=false,started=false;
    function pushCell(){row.push(cell);cell='';afterQuote=false;started=false;}
    function pushRow(){pushCell();out.push(row);row=[];if(out.length>100000)throw Error('This tool supports up to 100,000 rows.');}
    for(let i=0;i<s.length;i++){
      const c=s[i];
      if(quoted){
        if(c==='"'){
          if(s[i+1]==='"'){cell+='"';i++;}
          else{quoted=false;afterQuote=true;}
        }else cell+=c;
        continue;
      }
      if(c===delimiter){pushCell();continue;}
      if(c==='\r'||c==='\n'){if(c==='\r'&&s[i+1]==='\n')i++;pushRow();continue;}
      if(afterQuote){if(c===' '||c==='\t'&&delimiter!=='\t')continue;throw Error('Unexpected text after a closing quote. Check the CSV delimiters and quotes.');}
      if(c==='"'){if(started||cell)throw Error('Unexpected quote in an unquoted field. Enclose the full field in double quotes.');quoted=true;started=true;continue;}
      started=true;cell+=c;
    }
    if(quoted)throw Error('A quoted CSV field was not closed.');
    if(started||afterQuote||cell.length||row.length)pushRow();
    return out;
  }
  function autoDelimiter(text){
    let best=',',score=-1;
    for(const d of [',',';','\t']){
      try{
        const rows=parseCSV(text,d).slice(0,20), first=rows[0]?.length||0;
        const equal=rows.filter(r=>r.length===first).length;
        const s= first>1 ? 100+equal*3+Math.min(first,20):0;
        if(s>score){best=d;score=s;}
      }catch(_){}
    }return best;
  }
  function cleanRows(rows,opts){
    let data=rows.map(row=>row.map(v=>opts.trim?String(v).trim():String(v)));
    let header=null;if(opts.header&&data.length)header=data.shift();
    let blanks=0,duplicates=0,seen=new Set(),kept=[];
    for(const row of data){
      if(opts.blank&&row.every(v=>v.trim()==='')){blanks++;continue;}
      const key=JSON.stringify(row);
      if(opts.duplicates&&seen.has(key)){duplicates++;continue;}
      seen.add(key);kept.push(row);
    }
    return {rows:header?[header,...kept]:kept,dataRows:kept.length,inputRows:data.length,blanks,duplicates,header:header!==null};
  }
  function encodeCSV(rows,delimiter=',',safety=true){
    function cell(value){
      let s=String(value??'');
      // Protect against imported spreadsheet formulas while preserving ordinary
      // signed numbers. The preview remains the original cleaned cell value.
      if(safety&&(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))&&!/^[-+]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s.trim()))s="'"+s;
      return s.includes(delimiter)||/["\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
    }
    return rows.map(row=>row.map(cell).join(delimiter)).join('\r\n')+(rows.length?'\r\n':'');
  }
  const api={colToNum,numToCol,parseRange,buildFormula,parseCSV,autoDelimiter,cleanRows,encodeCSV};
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  function $(id){return document.getElementById(id);}
  async function copyText(text){
    if(!text)throw Error('Nothing to copy yet.');
    if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(text);return;}
    const input=document.createElement('textarea');input.value=text;input.style.position='fixed';input.style.opacity='0';document.body.append(input);input.focus();input.select();
    const ok=document.execCommand('copy');input.remove();if(!ok)throw Error('Select and copy the text manually.');
  }
  function status(id,text,error=false){const el=$(id);if(el){el.textContent=text;el.classList.toggle('error',error);}}
  function setupNav(){
    const menu=$('menu-button'),nav=$('main-nav');
    if(menu&&nav){const close=()=>{menu.setAttribute('aria-expanded','false');nav.classList.remove('open');};menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));nav.classList.toggle('open',open);});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('open')){close();menu.focus();}});document.addEventListener('click',e=>{if(nav.classList.contains('open')&&!nav.contains(e.target)&&!menu.contains(e.target))close();});}
    document.querySelectorAll('[data-copy]').forEach(button=>button.addEventListener('click',async()=>{
      const value=button.parentElement.querySelector('[data-copy-value]')?.textContent;
      const original=button.textContent;try{await copyText(value);button.textContent='Copied';}catch(e){button.textContent='Select and copy';}setTimeout(()=>button.textContent=original,1600);
    }));
  }
  function setupSearch(){
    const dlg=$('site-search'),q=$('search-query'),results=$('search-results'),summary=$('search-summary');
    if(!dlg||!q||!results)return;
    const idx=window.GRIDLIXA_INDEX||[],base=document.body.dataset.root||'./';
    let opener=null;
    function show(){
      let words=q.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const ranked=idx.map(item=>{
        const title=item.title.toLowerCase(),text=(item.title+' '+item.keywords+' '+item.description+' '+item.category).toLowerCase();
        let score=0;
        for(const word of words){if(!text.includes(word))return {item,score:-1};score+=title.includes(word)?5:1;}
        if(words.length&&title.includes(words.join(' ')))score+=8;
        return {item,score};
      }).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score);
      results.replaceChildren();
      const selected=words.length?ranked.slice(0,12):ranked.slice(0,7);
      summary.textContent=words.length?ranked.length+' result'+(ranked.length===1?'':'s'):'Popular starting points';
      if(!selected.length){const p=document.createElement('p');p.className='search-empty';p.textContent='No resources found. Try a shorter term such as XLOOKUP, template or CSV.';results.append(p);return;}
      for(const {item} of selected){
        const a=document.createElement('a');a.className='result-link';a.href=base+item.path;
        const title=document.createElement('strong');title.textContent=item.title;
        const descr=document.createElement('span');descr.textContent=item.category+' · '+item.description;
        a.append(title,descr);results.append(a);
      }
    }
    function open(trigger){opener=trigger||document.activeElement;if(typeof dlg.showModal==='function'){if(!dlg.open)dlg.showModal();}else dlg.setAttribute('open','');show();q.focus();}
    function close(){if(typeof dlg.close==='function')dlg.close();else dlg.removeAttribute('open');opener?.focus();}
    document.querySelectorAll('[data-open-search]').forEach(b=>b.addEventListener('click',()=>open(b)));
    $('close-search')?.addEventListener('click',close);
    q.addEventListener('input',show);
    q.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();const first=results.querySelector('a');if(first)first.click();}else if(e.key==='ArrowDown'){results.querySelector('a')?.focus();}});
    dlg.addEventListener('click',e=>{if(e.target===dlg)close();});
    dlg.addEventListener('close',()=>opener?.focus());
    document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();open();}});
  }
  function setupFormula(){
    const form=$('formula-form');if(!form)return;
    const fn=$('formula-function'), second=$('second-condition'), output=$('formula-output'),copy=$('copy-result');
    function configure(){
      const x=fn.value==='XLOOKUP';$('lookup-fields').hidden=!x;$('criteria-fields').hidden=x;
      $('sum-range-field').hidden=fn.value!=='SUMIFS';$('second-fields').hidden=!second.checked;
      form.querySelectorAll('input,select').forEach(inp=>{inp.disabled=Boolean(inp.closest('[hidden]'));});
    }
    fn.addEventListener('change',configure);second.addEventListener('change',configure);configure();
    function generate(e){
      e?.preventDefault();try{
        const value=id=>$(id).value;
        const config={fn:fn.value,lookupRange:value('lookup-range'),returnRange:value('return-range'),lookupValue:value('lookup-value'),lookupMode:value('lookup-mode'),missing:value('lookup-missing'),sumRange:value('sum-range'),range1:value('criteria-range1'),mode1:value('criteria-mode1'),value1:value('criteria-value1'),second:second.checked,range2:value('criteria-range2'),mode2:value('criteria-mode2'),value2:value('criteria-value2')};
        output.textContent=buildFormula(config);copy.disabled=false;status('formula-status','Formula ready. Paste it into an empty Excel cell and verify the ranges.');
      }catch(err){output.textContent='';copy.disabled=true;status('formula-status',err.message,true);}
    }
    form.addEventListener('submit',generate);fn.addEventListener('change',generate);second.addEventListener('change',generate);
    $('formula-example').addEventListener('click',()=>{
      if(fn.value==='XLOOKUP'){$('lookup-value').value='P-102';$('lookup-mode').value='text';$('lookup-range').value='B6:B8';$('return-range').value='D6:D8';$('lookup-missing').value='Not found';}
      else{$('sum-range').value='D6:D9';$('criteria-range1').value='B6:B9';$('criteria-value1').value='East';$('criteria-mode1').value='text';second.checked=true;$('criteria-range2').value='C6:C9';$('criteria-value2').value='Paid';$('criteria-mode2').value='text';}
      configure();generate();
    });
    copy.addEventListener('click',async()=>{try{await copyText(output.textContent);status('formula-status','Formula copied.');}catch(e){status('formula-status',e.message,true);}});
    generate();
  }
  function setupColumn(){
    const form=$('column-form');if(!form)return;
    const direction=$('column-direction'),value=$('column-value'),output=$('column-output'),copy=$('column-copy');
    function convert(e){e?.preventDefault();try{
      if(direction.value==='to-number'){const num=colToNum(value.value);output.textContent=String(num);}
      else output.textContent=numToCol(value.value);
      copy.disabled=false;status('column-status','Conversion complete.');
    }catch(err){output.textContent='';copy.disabled=true;status('column-status',err.message,true);}}
    direction.addEventListener('change',()=>{value.value=direction.value==='to-number'?'AA':'27';value.placeholder=direction.value==='to-number'?'AA':'27';convert();});
    form.addEventListener('submit',convert);value.addEventListener('input',convert);
    copy.addEventListener('click',async()=>{try{await copyText(output.textContent);status('column-status','Result copied.');}catch(err){status('column-status',err.message,true);}});
    convert();
  }
  function setupCSV(){
    const form=$('csv-form');if(!form)return;
    const input=$('csv-input'),file=$('csv-file'),download=$('csv-download'),pre=$('csv-preview'),summary=$('csv-summary');
    let cleaned=null,delimOut=',';
    const sample='Name,Department,Hours\n Maya Chen ,Sales,8\nSam Rivera,Support,7\n Maya Chen ,Sales,8\n,,\nLee Noor,Design,6';
    const invalidate=()=>{cleaned=null;download.disabled=true;pre.replaceChildren();summary.textContent='Clean the data to see a preview.';status('csv-status','');};
    form.addEventListener('input',invalidate);
    $('csv-example').addEventListener('click',()=>{input.value=sample;invalidate();});
    file.addEventListener('change',async()=>{
      const f=file.files?.[0];if(!f)return;
      if(f.size>MAXCSV){status('csv-status','Choose a file smaller than 5 MB.',true);return;}
      try{input.value=await f.text();invalidate();status('csv-status','File loaded locally. Select Clean CSV to preview.');}catch(e){status('csv-status','Could not read the file.',true);}
    });
    form.addEventListener('submit',e=>{e.preventDefault();try{
      if(!input.value.trim())throw Error('Paste CSV data or choose a local file.');
      if(input.value.length>MAXCSV)throw Error('Limit input to 5 MB.');
      const choice=$('csv-delimiter').value;delimOut=choice==='auto'?autoDelimiter(input.value):choice==='tab'?'\t':choice;
      const rows=parseCSV(input.value,delimOut);
      if(!rows.length)throw Error('The file is empty.');
      const opts={header:$('csv-header').checked,trim:$('csv-trim').checked,blank:$('csv-blank').checked,duplicates:$('csv-duplicates').checked};
      const widths=rows.filter(r=>r.some(x=>x.trim()!=='')).map(r=>r.length),width=widths[0]||0;
      if(widths.some(n=>n!==width))throw Error('Rows have different numbers of columns. Check the delimiter or quote missing fields before cleaning.');
      cleaned=cleanRows(rows,opts);pre.replaceChildren();
      const table=document.createElement('table'), caption=document.createElement('caption');caption.textContent='Preview of the first 12 cleaned rows';table.append(caption);
      const tbody=document.createElement('tbody');table.append(tbody);
      cleaned.rows.slice(0,opts.header?13:12).forEach((r,i)=>{const tr=document.createElement('tr');for(const v of r){const el=document.createElement(opts.header&&i===0?'th':'td');if(el.tagName==='TH')el.scope='col';el.textContent=v;tr.append(el);}tbody.append(tr);});
      if(cleaned.rows.length)pre.append(table);else{const p=document.createElement('p');p.textContent='No rows remain.';pre.append(p);}
      summary.textContent=cleaned.dataRows+' data rows remain. '+cleaned.duplicates+' duplicate rows removed; '+cleaned.blanks+' empty rows removed.';
      download.disabled=!(cleaned.rows.length);status('csv-status','Preview ready. Your data stays on this device.');
    }catch(err){invalidate();status('csv-status',err.message,true);}});
    download.addEventListener('click',()=>{
      if(!cleaned||!cleaned.rows.length)return;
      const safe=$('csv-safe').checked;
      const blob=new Blob(['\uFEFF'+encodeCSV(cleaned.rows,delimOut,safe)],{type:'text/csv;charset=utf-8'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='gridlixa-cleaned.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      status('csv-status','Cleaned CSV download prepared.');
    });
    input.value=sample;
  }
  function init(){setupNav();setupSearch();setupFormula();setupColumn();setupCSV();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})(typeof globalThis==='object'?globalThis:this);
