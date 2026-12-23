/* submission.js: print and submission copies of a document page (cover, document control, contents, PDF or Word).
   The version and date come from the page's own <meta name="version"> and <meta name="updated"> tags. */
(function(){
'use strict';
const $=s=>document.querySelector(s), meta=n=>(document.querySelector('meta[name="'+n+'"]')||{}).content||'';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const KEY='mdaSubmission.v1';
const PROJECT='Digital Zambia Acceleration Project', CONTRACT='ZM-SZ-466193-CS-QBS';
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const longDate=v=>{const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(v);return m?(+m[3])+' '+['January','February','March','April','May','June','July','August','September','October','November','December'][m[2]-1]+' '+m[1]:v;};
const title=()=>{const h=$('header.top h1').cloneNode(true);h.querySelectorAll('.vb').forEach(x=>x.remove());return h.textContent.trim();};
const heads=()=>[...document.querySelectorAll('.page h2')].map(h=>h.textContent.trim().replace(/^(\d+\.)\s*/,'$1 '));
const safe=s=>s.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();

/* ---------- form ---------- */
const FIELDS=[['to','Submitted to','text','Smart Zambia Institute (SZI)'],['by','Prepared by','text',''],['ref','Document reference','text',''],['date','Submission date','date',''],['status','Status','select','Draft for Client approval']];
const STATUS=['Draft for Client approval','Revised draft','Final'];
function saved(){try{return JSON.parse(localStorage.getItem(KEY))||{};}catch(e){return {};}}
function buildDialog(){
  const s=saved(), d=document.createElement('dialog'); d.id='subDlg'; d.setAttribute('aria-labelledby','subTitle');
  d.innerHTML='<form method="dialog"><h3 id="subTitle">Create a submission</h3><p class="small muted">These details go on the cover page. A blank field is left off the cover.</p>'
   +FIELDS.map(([k,l,t,def])=>{const v=k==='date'?today():(s[k]!==undefined?s[k]:def);
     return '<label for="sub_'+k+'">'+l+'</label>'+(t==='select'?'<select id="sub_'+k+'">'+STATUS.map(o=>'<option'+(o===v?' selected':'')+'>'+o+'</option>').join('')+'</select>':'<input id="sub_'+k+'" type="'+t+'" value="'+esc(v)+'">');}).join('')
   +'<div class="acts"><button type="button" id="subPdf" class="pri">Print or save as PDF</button><button type="button" id="subDoc" class="pri">Download Word</button><button type="submit">Close</button></div><p class="small muted" id="subMsg" role="status"></p></form>';
  document.body.appendChild(d);
  $('#subPdf').onclick=()=>{const v=values();d.close();printSubmission(v);};
  $('#subDoc').onclick=async()=>{const m=$('#subMsg');m.textContent='Building the Word file...';try{const v=values();download(fileName(v)+'.docx',await buildDocx(v));m.textContent='Saved as '+fileName(v)+'.docx';}catch(e){m.textContent='The Word file could not be built: '+e.message;}};
}
function values(){const v={};FIELDS.forEach(([k])=>v[k]=$('#sub_'+k).value.trim());try{localStorage.setItem(KEY,JSON.stringify({to:v.to,by:v.by,ref:v.ref,status:v.status}));}catch(e){}return v;}
const fileName=v=>safe((v.ref?v.ref+' - ':'')+title()+' v'+meta('version')+' '+(v.date||today()));
const control=v=>[['Project',PROJECT],['Contract',CONTRACT],['Document reference',v.ref],['Version',meta('version')],['Status',v.status],['Submission date',longDate(v.date)],['Text last updated',meta('updated')],['Submitted to',v.to],['Prepared by',v.by]].filter(r=>r[1]);

/* ---------- print or PDF ---------- */
function printSubmission(v){
  const old=$('#subCover'); if(old) old.remove();
  const c=document.createElement('section'); c.id='subCover';
  c.innerHTML='<div class="cv"><p class="cvp">'+esc(PROJECT)+'</p><h1>'+esc(title())+'</h1><table>'+control(v).map(r=>'<tr><th scope="row">'+esc(r[0])+'</th><td>'+esc(r[1])+'</td></tr>').join('')+'</table></div>'
   +'<div class="ct"><h2>Contents</h2><ul>'+heads().map(h=>'<li>'+esc(h)+'</li>').join('')+'</ul></div>';
  document.body.insertBefore(c,document.body.firstChild);
  const t=document.title; document.title=fileName(v); document.body.classList.add('submission');
  const done=()=>{document.body.classList.remove('submission');document.title=t;c.remove();window.removeEventListener('afterprint',done);};
  window.addEventListener('afterprint',done); window.print();
}

/* ---------- Word (.docx) ---------- */
function download(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}
const CRC=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc(b){let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function zip(files){
  const te=new TextEncoder(),out=[],dir=[];let off=0;const now=new Date();
  const tm=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1),dt=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  for(const [n,data] of files){
    const nb=te.encode(n),b=typeof data==='string'?te.encode(data):data,c=crc(b);
    const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(10,tm,true);h.setUint16(12,dt,true);h.setUint32(14,c,true);h.setUint32(18,b.length,true);h.setUint32(22,b.length,true);h.setUint16(26,nb.length,true);
    out.push(new Uint8Array(h.buffer),nb,b);
    const e=new DataView(new ArrayBuffer(46));e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);e.setUint16(6,20,true);e.setUint16(8,0x800,true);e.setUint16(12,tm,true);e.setUint16(14,dt,true);e.setUint32(16,c,true);e.setUint32(20,b.length,true);e.setUint32(24,b.length,true);e.setUint16(28,nb.length,true);e.setUint32(42,off,true);
    dir.push(new Uint8Array(e.buffer),nb);off+=30+nb.length+b.length;
  }
  const size=dir.reduce((a,x)=>a+x.length,0),z=new DataView(new ArrayBuffer(22));z.setUint32(0,0x06054b50,true);z.setUint16(8,files.length,true);z.setUint16(10,files.length,true);z.setUint32(12,size,true);z.setUint32(16,off,true);
  return new Blob([...out,...dir,new Uint8Array(z.buffer)],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
async function svgPng(svg){
  const c=svg.cloneNode(true),vb=svg.viewBox.baseVal,k=2.5;let s;
  c.setAttribute('width',vb.width*k);c.setAttribute('height',vb.height*k);c.setAttribute('xmlns','http://www.w3.org/2000/svg');c.setAttribute('font-family','Calibri, Arial, sans-serif');
  s=new XMLSerializer().serializeToString(c);
  const LIGHT={'--dia-line':'#6b7d8c','--dia-accent':'#0b5d8a','--ink':'#1b2733','--muted':'#5b6b7b'};
  s=s.replace(/var\((--[\w-]+)\)/g,(m,n)=>LIGHT[n]||'#1b2733');
  const im=new Image();await new Promise((ok,no)=>{im.onload=ok;im.onerror=()=>no(new Error('the diagram could not be drawn'));im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s);});
  const cv=document.createElement('canvas');cv.width=vb.width*k;cv.height=vb.height*k;const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.drawImage(im,0,0,cv.width,cv.height);
  const bl=await new Promise(r=>cv.toBlob(r,'image/png'));return {data:new Uint8Array(await bl.arrayBuffer()),w:vb.width,h:vb.height,alt:svg.getAttribute('aria-label')||'Diagram'};
}
const NSW='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const HEAD='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function runs(node,f){
  let x='';f=f||{};
  node.childNodes.forEach(n=>{
    if(n.nodeType===3){const t=n.nodeValue.replace(/\s+/g,' ');if(t)x+='<w:r>'+((f.b||f.i||f.c)?'<w:rPr>'+(f.c?'<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>':'')+(f.b?'<w:b/>':'')+(f.i?'<w:i/>':'')+'</w:rPr>':'')+'<w:t xml:space="preserve">'+esc(t)+'</w:t></w:r>';}
    else if(n.nodeType===1){const t=n.tagName.toLowerCase();if(t==='br')x+='<w:r><w:br/></w:r>';else if(t!=='ul'&&t!=='ol')x+=runs(n,{b:f.b||t==='b'||t==='strong'||n.classList.contains('det'),i:f.i||t==='i'||t==='em',c:f.c||t==='code'});}
  });return x;
}
const trimP=x=>x.replace(/^(<w:r>(?:<w:rPr>.*?<\/w:rPr>)?<w:t xml:space="preserve">) /,'$1').replace(/ (<\/w:t><\/w:r>)$/,'$1');
const para=(style,x,extra)=>'<w:p><w:pPr>'+(style?'<w:pStyle w:val="'+style+'"/>':'')+(extra||'')+'</w:pPr>'+trimP(x)+'</w:p>';
const txt=(t,rp)=>'<w:r>'+(rp?'<w:rPr>'+rp+'</w:rPr>':'')+'<w:t xml:space="preserve">'+esc(t)+'</w:t></w:r>';
const TW=9638;
function widths(rows,n){ // share the width by the longest word and the amount of text in each column
  const w=[];for(let c=0;c<n;c++){let tot=0,word=0;rows.forEach(r=>{const t=(r[c]?r[c].textContent:'').trim();tot+=t.length;t.split(/\s+/).forEach(k=>word=Math.max(word,k.length));});w[c]=Math.max(word*1.35+2,Math.min(60,Math.sqrt(tot/rows.length)*4));}
  const s=w.reduce((a,b)=>a+b,0),r=w.map(v=>Math.floor(v/s*TW));r[n-1]+=TW-r.reduce((a,b)=>a+b,0);return r;
}
function table(t){
  const trs=[...t.rows],rows=trs.map(r=>[...r.cells]),n=Math.max(...rows.map(r=>r.length)),w=widths(rows,n);
  return '<w:tbl><w:tblPr><w:tblStyle w:val="DocTable"/><w:tblW w:w="'+TW+'" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>'+w.map(v=>'<w:gridCol w:w="'+v+'"/>').join('')+'</w:tblGrid>'
   +rows.map((r,i)=>{const hd=!!trs[i].closest('thead');return '<w:tr><w:trPr><w:cantSplit/>'+(hd?'<w:tblHeader/>':'')+'</w:trPr>'+w.map((v,c)=>'<w:tc><w:tcPr><w:tcW w:w="'+v+'" w:type="dxa"/>'+(hd?'<w:shd w:val="clear" w:color="auto" w:fill="E3EDF3"/>':'')+'</w:tcPr>'+para('TableText',r[c]?runs(r[c],{b:hd}):'')+'</w:tc>').join('')+'</w:tr>';}).join('')+'</w:tbl>'+para('TableGap','');
}
async function buildDocx(v){
  const pics=[];let body='',nums=[],hid=0;
  const list=(el,lv)=>{const o=el.tagName==='OL',id=o?(nums.push(el.getAttribute('type')==='a'?'a':'1'),nums.length+1):1;
    [...el.children].forEach(li=>{body+=para('ListParagraph',runs(li),'<w:numPr><w:ilvl w:val="'+lv+'"/><w:numId w:val="'+id+'"/></w:numPr>');[...li.children].filter(k=>/^(UL|OL)$/.test(k.tagName)).forEach(k=>list(k,Math.min(lv+1,2)));});};
  const walk=async el=>{for(const e of el.children){const t=e.tagName;
    if(t==='H2'){hid++;body+='<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:bookmarkStart w:id="'+hid+'" w:name="_Toc'+hid+'"/>'+txt(e.textContent.trim().replace(/^(\d+\.)\s*/,'$1 '))+'<w:bookmarkEnd w:id="'+hid+'"/></w:p>';}
    else if(t==='P')body+=para(e.classList.contains('lead')?'Note':e.classList.contains('cap')?'Caption':'',runs(e),e.nextElementSibling&&/^(UL|OL|TABLE)$/.test(e.nextElementSibling.tagName)?'<w:keepNext/>':'');
    else if(t==='UL'||t==='OL')list(e,0);
    else if(t==='TABLE')body+=table(e);
    else if(e.classList.contains('figure')){const p=await svgPng(e.querySelector('svg'));pics.push(p);const k=pics.length,cx=Math.round(4.9*914400),cy=Math.round(cx*p.h/p.w);
      body+='<w:p><w:pPr><w:keepNext/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+k+'" name="Figure '+k+'" descr="'+esc(p.alt)+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+k+'" name="fig'+k+'.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdP'+k+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';}
    else if(t==='DIV')await walk(e);
  }};
  await walk($('.page'));
  const cov=para('CoverProject',txt(PROJECT))+para('Title',txt(title()))
   +'<w:tbl><w:tblPr><w:tblStyle w:val="DocTable"/><w:tblW w:w="'+TW+'" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="2900"/><w:gridCol w:w="'+(TW-2900)+'"/></w:tblGrid>'
   +control(v).map(r=>'<w:tr><w:tc><w:tcPr><w:tcW w:w="2900" w:type="dxa"/></w:tcPr>'+para('TableText',txt(r[0],'<w:b/>'))+'</w:tc><w:tc><w:tcPr><w:tcW w:w="'+(TW-2900)+'" w:type="dxa"/></w:tcPr>'+para('TableText',txt(r[1]))+'</w:tc></w:tr>').join('')+'</w:tbl>';
  const hs=heads();
  // contents: links to each section. No page numbers, because Word would have to ask the reader to update them on opening
  const toc=para('ContentsTitle',txt('Contents'),'<w:pageBreakBefore/>')+hs.map((h,i)=>'<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:hyperlink w:anchor="_Toc'+(i+1)+'">'+txt(h)+'</w:hyperlink></w:p>').join('');
  const doc=HEAD+'<w:document '+NSW+'><w:body>'+cov+toc+'<w:p><w:r><w:br w:type="page"/></w:r></w:p>'+body+'<w:sectPr><w:footerReference w:type="default" r:id="rIdF"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr></w:body></w:document>';
  const st=(id,name,pp,rp,based,next)=>'<w:style w:type="paragraph" w:styleId="'+id+'"><w:name w:val="'+name+'"/>'+(based===null?'':'<w:basedOn w:val="Normal"/>')+(next?'<w:next w:val="Normal"/>':'')+'<w:qFormat/><w:pPr>'+pp+'</w:pPr><w:rPr>'+rp+'</w:rPr></w:style>';
  const styles=HEAD+'<w:styles '+NSW+'><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:color w:val="1B2733"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault></w:docDefaults>'
   +'<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:style>'
   +st('Heading1','heading 1','<w:keepNext/><w:keepLines/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="0"/>','<w:b/><w:color w:val="0B5D8A"/><w:sz w:val="30"/>','',1)
   +st('Title','Title','<w:spacing w:before="120" w:after="600" w:line="240" w:lineRule="auto"/>','<w:b/><w:color w:val="0B5D8A"/><w:sz w:val="56"/>')
   +st('CoverProject','Cover Project','<w:spacing w:before="2600" w:after="0"/>','<w:color w:val="5B6B7B"/><w:sz w:val="26"/>')
   +st('ContentsTitle','Contents Title','<w:spacing w:after="200"/>','<w:b/><w:color w:val="0B5D8A"/><w:sz w:val="30"/>')
   +st('TOC1','toc 1','<w:spacing w:after="80"/>','')
   +st('ListParagraph','List Paragraph','<w:spacing w:after="60"/>','')+st('TableText','Table Text','<w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/>','<w:sz w:val="18"/>')
   +st('TableGap','Table Gap','<w:spacing w:after="60" w:line="120" w:lineRule="exact"/>','<w:sz w:val="8"/>')
   +st('Caption','caption','<w:spacing w:after="200"/><w:jc w:val="center"/>','<w:color w:val="5B6B7B"/><w:sz w:val="18"/>')
   +st('Note','Note','<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="0B5D8A"/></w:pBdr><w:ind w:left="200"/>','')
   +'<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
   +'<w:style w:type="table" w:styleId="DocTable"><w:name w:val="Document Table"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(b=>'<w:'+b+' w:val="single" w:sz="4" w:space="0" w:color="C6D0D8"/>').join('')+'</w:tblBorders></w:tblPr></w:style></w:styles>';
  const lvl=(i,f,t)=>'<w:lvl w:ilvl="'+i+'"><w:start w:val="1"/><w:numFmt w:val="'+f+'"/><w:lvlText w:val="'+t+'"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="'+(400+i*360)+'" w:hanging="300"/></w:pPr></w:lvl>';
  const abs=[['bullet'],...nums.map(k=>[k])];
  const numbering=HEAD+'<w:numbering '+NSW+'>'+abs.map(([k],i)=>'<w:abstractNum w:abstractNumId="'+i+'"><w:multiLevelType w:val="hybridMultilevel"/>'+[0,1,2].map(l=>k==='bullet'?lvl(l,'bullet','•'):lvl(l,k==='a'?'lowerLetter':'decimal','%'+(l+1)+'.')).join('')+'</w:abstractNum>').join('')+abs.map((_,i)=>'<w:num w:numId="'+(i+1)+'"><w:abstractNumId w:val="'+i+'"/></w:num>').join('')+'</w:numbering>';
  const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships/',rel=(id,t,g)=>'<Relationship Id="'+id+'" Type="'+R+t+'" Target="'+g+'"/>',RH=HEAD+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
  const footer=HEAD+'<w:ftr '+NSW+'><w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="'+TW+'"/></w:tabs></w:pPr>'+txt(title()+' · v'+meta('version'),'<w:color w:val="5B6B7B"/><w:sz w:val="16"/>')+'<w:r><w:tab/></w:r>'+txt('Page ','<w:sz w:val="16"/>')+'<w:fldSimple w:instr=" PAGE "><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>'+txt(' of ','<w:sz w:val="16"/>')+'<w:fldSimple w:instr=" NUMPAGES "><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>';
  const ct='application/vnd.openxmlformats-officedocument.wordprocessingml.';
  return zip([['[Content_Types].xml',HEAD+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+[['document','document.main'],['styles','styles'],['numbering','numbering'],['settings','settings'],['footer1','footer']].map(p=>'<Override PartName="/word/'+p[0]+'.xml" ContentType="'+ct+p[1]+'+xml"/>').join('')+'<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'],
   ['_rels/.rels',RH+rel('rId1','officeDocument','word/document.xml')+'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'],
   ['docProps/core.xml',HEAD+'<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>'+esc(title())+'</dc:title><dc:creator>'+esc(v.by)+'</dc:creator><cp:version>'+esc(meta('version'))+'</cp:version></cp:coreProperties>'],
   ['word/document.xml',doc],['word/styles.xml',styles],['word/numbering.xml',numbering],['word/footer1.xml',footer],
   ['word/settings.xml',HEAD+'<w:settings '+NSW+'><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>'],
   ['word/_rels/document.xml.rels',RH+rel('rIdS','styles','styles.xml')+rel('rIdN','numbering','numbering.xml')+rel('rIdT','settings','settings.xml')+rel('rIdF','footer','footer1.xml')+pics.map((p,i)=>rel('rIdP'+(i+1),'image','media/fig'+(i+1)+'.png')).join('')+'</Relationships>'],
   ...pics.map((p,i)=>['word/media/fig'+(i+1)+'.png',p.data])]);
}
buildDialog();
$('#btnPrint').onclick=()=>window.print();
$('#btnSubmit').onclick=()=>$('#subDlg').showModal();
})();
