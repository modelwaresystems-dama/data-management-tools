/* ============================================================
   Diesel Chef — vendored .docx reader  (v1.0.0)
   Self-contained, no third-party library, no CDN.
   Parses a .docx (a ZIP) in the browser: reads word/document.xml
   via the ZIP central directory, inflates with the native
   DecompressionStream('deflate-raw'), then extracts paragraphs
   as structured blocks for the heuristic recipe importer.

   window.DieselChefDocx.docxToBlocks(arrayBuffer)
     -> Promise<[{ type:'heading'|'listitem'|'para', text, level, style }]>
   ============================================================ */
(function(){
  'use strict';
  const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';

  async function inflateRaw(bytes){
    if(typeof DecompressionStream==='undefined')
      throw new Error('This browser cannot unzip .docx (no DecompressionStream). Use a current Chrome, Edge or Safari, or paste the text.');
    const ds=new DecompressionStream('deflate-raw');
    const stream=new Blob([bytes]).stream().pipeThrough(ds);
    const buf=await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function readEntry(ab, wanted){
    const bytes=new Uint8Array(ab); const dv=new DataView(ab);
    // locate End Of Central Directory (0x06054b50), scanning backwards
    let eocd=-1;
    for(let i=bytes.length-22;i>=0;i--){ if(dv.getUint32(i,true)===0x06054b50){ eocd=i; break; } }
    if(eocd<0) throw new Error('Not a valid .docx file (no ZIP end record).');
    const count=dv.getUint16(eocd+10,true), cdOffset=dv.getUint32(eocd+16,true);
    let p=cdOffset;
    for(let i=0;i<count;i++){
      if(dv.getUint32(p,true)!==0x02014b50) break;           // central dir header
      const method=dv.getUint16(p+10,true);
      const compSize=dv.getUint32(p+20,true);
      const nameLen=dv.getUint16(p+28,true), extraLen=dv.getUint16(p+30,true), commentLen=dv.getUint16(p+32,true);
      const localOff=dv.getUint32(p+42,true);
      const name=new TextDecoder().decode(bytes.subarray(p+46,p+46+nameLen));
      if(name===wanted){
        const lNameLen=dv.getUint16(localOff+26,true), lExtraLen=dv.getUint16(localOff+28,true);
        const dataStart=localOff+30+lNameLen+lExtraLen;
        const comp=bytes.subarray(dataStart,dataStart+compSize);
        const raw = method===0 ? comp : await inflateRaw(comp);   // 0=stored, 8=deflate
        return new TextDecoder('utf-8').decode(raw);
      }
      p+=46+nameLen+extraLen+commentLen;
    }
    throw new Error(wanted+' not found inside the .docx.');
  }

  function parseXml(xml){
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    if(doc.getElementsByTagName('parsererror').length) throw new Error('Could not parse the document XML.');
    const ps=doc.getElementsByTagNameNS(W,'p');
    const blocks=[];
    for(let i=0;i<ps.length;i++){
      const p=ps[i];
      const ts=p.getElementsByTagNameNS(W,'t');
      let text=''; for(let j=0;j<ts.length;j++) text+=ts[j].textContent;
      text=text.replace(/ /g,' ').replace(/\s+/g,' ').trim();
      if(!text) continue;
      let style='', numbered=false, level=0;
      const pPr=p.getElementsByTagNameNS(W,'pPr')[0];
      if(pPr){
        const st=pPr.getElementsByTagNameNS(W,'pStyle')[0];
        if(st) style=(st.getAttributeNS(W,'val')||st.getAttribute('w:val')||'').toLowerCase();
        if(pPr.getElementsByTagNameNS(W,'numPr')[0]) numbered=true;
      }
      let type='para';
      const hm=style.match(/heading(\d)/);
      if(hm){ type='heading'; level=+hm[1]; }
      else if(style==='title'){ type='heading'; level=1; }
      else if(numbered || style.indexOf('listparagraph')>=0) type='listitem';
      blocks.push({type,text,level,style});
    }
    return blocks;
  }

  async function docxToBlocks(ab){
    const xml=await readEntry(ab,'word/document.xml');
    return parseXml(xml);
  }

  window.DieselChefDocx={ version:'1.0.0', docxToBlocks };
})();
