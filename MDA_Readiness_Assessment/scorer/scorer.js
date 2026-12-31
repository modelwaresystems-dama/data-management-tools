/* MDA Readiness Scorer engine, scorer.js v1.3.2 (updated 2026-12-09 10:40 SAST; 1.3.2 shows ZST in the ZamStats name).
   Shared by the MDA Readiness Assessment console (Import & score) and the standalone scorer page.
   Same rules as mda_readiness_scorer.py v1.3.0, including the Option B sample intake gate. Ingests MDA response workbooks (MDA Metadata Pack
   template, or the 15-requirement Initial Data Pack) and scores D1-D13, M1-M10, C1-C5.
   Automated first pass: an assessor confirms every result. Modelware Systems. */
(function(root){
const SCORER_VERSION='1.3.6';
// Responses subfolder code -> institution name, used when a file does not name its institution.
const ENTITY_NAMES={CDR:'Centre for Infectious Disease Research in Zambia (CIDRZ)',CIDRZ:'Centre for Infectious Disease Research in Zambia (CIDRZ)',DPC:'Data Protection Commission (DPC)',ZCA:'Zambia Centre for Accountancy Studies (ZCAS)',ZCAS:'Zambia Centre for Accountancy Studies (ZCAS)',ZRA:'Zambia Revenue Authority (ZRA)',ZST:'Zambia Statistics Agency (ZamStats · ZST)',PSPF:'Public Service Pensions Fund (PSPF)',NAPSA:'National Pension Scheme Authority (NAPSA)',MOFNP:'Ministry of Finance and National Planning (MoFNP)',MoFNP:'Ministry of Finance and National Planning (MoFNP)',ZDH:'Zambia Statistics Agency (ZamStats · ZST)'};
function institutionFromPath(path){ const p=String(path||'').replace(/\\/g,'/'); const code=(p.includes('/')?p.split('/')[0]:(p.includes('__')?p.split('__')[0]:'')).trim(); return code?(ENTITY_NAMES[code.toUpperCase()]||code):''; }
function codeFromPath(path){ const p=String(path||'').replace(/\\/g,'/'); return (p.includes('/')?p.split('/')[0]:(p.includes('__')?p.split('__')[0]:'')).trim().toUpperCase(); }
// The Responses folder code is authoritative for known institutions, so stored names pick up name changes (e.g. ZST).
function institutionOf(r,alt){ const c=codeFromPath(r&&r.source_path)||codeFromPath(alt); return (c&&ENTITY_NAMES[c])||(r&&r.mda_name)||institutionFromPath(r&&r.source_path)||institutionFromPath(alt)||''; }
const TITLES={D1:'Dataset identity',D2:'Purpose and mandate use',D3:'Nomination rationale',D4:'Ownership and contacts',D5:'Source and authoritativeness',D6:'Subject/entity coverage',D7:'Structure and schema',D8:'Representation and volume',D9:'Coverage and history',D10:'Origination',D11:'Refresh and timeliness',D12:'Representative sample',D13:'Sharing and dependency context',M1:'Business metadata',M2:'Technical metadata',M3:'Operational metadata',M4:'Governance / stewardship',M5:'Data sensitivity classification',M6:'Data-quality metadata',M7:'Lifecycle / retention',M8:'Reference / master / identifier',M9:'Interoperability / exchange',M10:'Provenance / lineage',C1:'Privacy and DPC readiness',C2:'Hosting / data residency',C3:'Machine-readable + metadata',C4:'Data-sharing basis',C5:'Statutory registers maintained'};
const AS=(function(){
 const EMAIL='[\\w.+-]+@[\\w-]+\\.[\\w.]+', PHONE='\\+?\\d[\\d \\-]{7,}\\d', YEAR='\\b(19|20)\\d\\d\\b';
 const DATE='\\b(19|20)\\d\\d-\\d\\d(-\\d\\d)?\\b|\\b\\d{1,2}\\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\s+(19|20)\\d\\d\\b';
 const FREQ='daily|nightly|weekly|fortnight|monthly|quarterly|annual|yearly|real[- ]?time|event[- ]?driven|continuous|hourly|on (each|every)|per (employer )?(cycle|transaction)|batch';
 const VOLUME='\\d[\\d,.]*\\s*(k|m|bn|million|thousand|rows?|records?|entries|gb|mb|tb|kb)\\b|~\\s*\\d|approx\\w*\\.?\\s*\\d|estimate\\w*[^.]{0,40}\\d';
 const re=s=>new RegExp(s,'i');
 const words=t=>t.split(/\s+/).filter(Boolean).length;
 // [code, part, blockingIf, elements[[key,label,test,required,ask]]]
 const R=[
 ['D1','A',[],[['name','official name','\\w',1,"Give the dataset's official name."],
   ['desc','plain description',(t,x)=>words(t)>=8||!!x.description,1,'Add a short plain-language description of the dataset.'],
   ['id','identifier',(t,x)=>!!x.identifier||/\bID\b|identifier|\b[A-Z]{2,}-[A-Z0-9]+(-[A-Z0-9]+)*\b/.test(t),0,'Give the dataset an identifier (for example MDA-DATASET-001).']]],
 ['D2','A',[],[['purpose','purpose stated','\\b(purpose|for |used (to|for)|register|monitor|administer|support|enable|determine|maintain|calculate|identify|track|manage|assess|record|reconcile|process)',1,'State what the dataset is for.'],
   ['process','process / service / users','process|service|users?|consumers?|department|division|ministry|unit|team|reporting|forecast|administration|onboarding|payroll|servicing|enquir|collection|remittance',1,'Name the business process or service it supports and its main users.']]],
 ['D3','A',[],[['priority','priority / importance','high|medium|low|priority|core|critical|key|important',1,'State how important the dataset is to the mandate (priority).'],
   ['why','why it was chosen','representative|mandate|because|underpin|example|divers|core to|chosen|selected|covers|central',1,'Explain why this dataset was nominated and what makes it a good example.']]],
 ['D4','A',[],[['owner','data owner','owner|director|head of|department|commissioner|manager|division',1,'Name the Data Owner (role and person).'],
   ['custodian','steward / custodian / technical contact','steward|custodian|ict|dba|technical|support|it (department|unit)|administrator',1,'Name the steward/custodian and a technical contact.'],
   ['contact','reachable contact (email or phone)',EMAIL+'|'+PHONE,1,'Give reachable contact details (email or phone) for the owner and steward.']]],
 ['D5','A',[],[['system','source system','system|database|\\bdb\\b|application|portal|sql|erp|\\bnav\\b|platform|register|online|server',1,'Name the source system the data comes from.'],
   ['authority','authority status','authoritative|system of record|master|original|copy|derived|replica|golden|primary record',1,'State whether this is the authoritative record or a copy/derived version.']]],
 ['D6','A',[],[['subjects','subjects / entities',(t)=>words(t)>=3,1,'List the main subjects, people or events the data records.'],
   ['keys','identifying fields','\\bkey\\b|identifier|\\bid\\b|number|\\bno_?\\b|code|tpin|nrc|reference',1,'Name the fields that identify each subject (business keys).']]],
 ['D7','A',[],[['fields','field list',(t,x)=>(x.fields||0)>=3||/\b\d+ fields\b/i.test(t),1,'Supply a field list (data dictionary) for the dataset.'],
   ['meaning','field meanings',(t,x)=>(x.fields_meaning||0)>=3||/meaning|definition|description/i.test(t),1,'Give the business meaning of each field.'],
   ['types','datatypes',(t,x)=>(x.fields_type||0)>=3||/datatype|data type|\btypes?\b/i.test(t),1,'Give the datatype of each field.'],
   ['keys','key indicators',(t,x)=>(x.fields_key||0)>=1||/\bkeys?\b|\bpk\b|primary/i.test(t),1,'Mark which fields are keys (PK/FK/business key).']]],
 ['D8','A',[],[['format','file / storage format','csv|xml|json|sql|table|relational|parquet|excel|xlsx|pdf|structured|database|postgres|text file',1,'State the format the data is held or supplied in.'],
   ['volume','approximate size',VOLUME,1,'Give the approximate number of records and size.']]],
 ['D9','A',[],[['period','time period covered',YEAR,1,'State the time period covered and how far back it goes.'],
   ['scope','scope / exclusions','national|exclud|grain|covers|all |region|province|district|from|since|range|nationwide|institution',0,'State the coverage (areas/organisations) and anything left out.']]],
 ['D10','A',[],[['activity','originating activity','captur|collect|submi|registration|application|survey|derived|entered|form|upload|scann|generated|received',1,'Describe how the data is collected or produced.'],
   ['upstream','upstream input','portal|form|system|from|api|employer|member|source|applicant|feed|integration|document',1,'Name the main upstream input or source.']]],
 ['D11','A',[],[['freq','update frequency',FREQ,1,'State how often the data is updated.'],
   ['currency','last-updated / currency date','last (update|refresh|load)|as at|as of|'+DATE,1,'Give the date of the last update.'],
   ['delay','known delays','delay|lag|latency|within|\\bdays?\\b|\\bhours?\\b|same day|immediate',0,'State any delay between an event and it appearing in the data.']]],
 ['D12','A',[],[['sample','extract or substitute','sample|extract|synthetic|masked|redacted|substitute',1,'Provide a representative extract, or a masked/synthetic substitute.'],
   ['count','record count',(t,x)=>(x.sample_rows||0)>0||/\d[\d,]*[- ]?(row|record)/i.test(t),1,'State the record count of the sample.'],
   ['masking','masking / de-identification','mask|hash|synthetic|redact|de-?identif|pseudonym|fictitious|removed|anonymi',1,'State how the sample is masked or de-identified (or that it is raw and approved).'],
   ['approval','owner approval','approv|signed off|authori[sz]ed by|sign-off',1,'Confirm the Data Owner approved the sample, with date.'],
   ['period','sample period',YEAR,0,'State the period the sample covers.']]],
 ['D13','A',[],[['direction','who it is exchanged with','receiv|from|send|export|\\bto\\b|inbound|outbound|import|exchange|share',1,'Name who you receive the data from and who you send it to.'],
   ['method','exchange method','\\bapi\\b|sftp|file|portal|vpn|integration|interface|email|batch|router|exchange|gateway',1,'State the exchange method (file, API, portal) for each flow.'],
   ['agreement','agreement','mou|agreement|\\bdsa\\b|\\bsla\\b|contract',0,'Name the agreement covering each exchange.']]],
 ['M1','B',[],[['desc','plain description',(t)=>words(t)>=10&&!/^\s*see [dm]\d+\.?\s*$/i.test(t),1,'Write a plain-language description a non-technical colleague would understand.'],
   ['context','business context','purpose|used|for |register|service|process|consumer|users?|support|administ|maintain|identify',1,'Add the business context (what it is for, who uses it).']]],
 ['M2','B',[],[['schema','schema / field types',(t,x)=>(x.fields_type||0)>=3||/schema|dictionary|field|column|table/i.test(t),1,'Supply the schema with field types.'],
   ['keys','keys',(t,x)=>(x.fields_key||0)>=1||/\bkeys?\b|\bpk\b|identifier|primary/i.test(t),1,'Identify the keys.'],
   ['format','format / encoding','csv|utf|format|sql|encoding|json|xml|relational|structured|postgres',0,'State the format and encoding.'],
   ['aligned','schema matches sample',(t,x)=>(x.sample_rows||0)>0||/align|sample|consistent|matches/i.test(t),1,'Show that the schema matches the sample extract.']]],
 ['M3','B',[],[['source','source','source|system|database|\\bdb\\b|sql|portal|nav\\b|online',1,'Name the operational source.'],
   ['schedule','update schedule',FREQ,1,'State the update schedule.'],
   ['size','size',VOLUME,1,'Give the current size (records).'],
   ['last','last update','last|as at|as of|'+DATE,0,'Give the last-update date.'],
   ['version','version / status','version|\\bv\\d|status|live|production',0,'Give the version or operational status.']]],
 ['M4','B',[],[['owner','accountable owner','owner|director|head of|department|manager|commissioner|division',1,'Name the accountable owner.'],
   ['steward','steward / custodian','steward|custodian|ict|dba|support|administrator',1,'Name the steward or custodian.'],
   ['route','issue contact route',EMAIL+'|'+PHONE+'|issues? (to|contact)|helpdesk|service desk',1,'Give a contact route for raising data issues (email/phone).']]],
 ['M5','B',[],[['label','classification label','public|internal|confidential|restricted|secret|unclassified|sensitive|highly protected',1,'Give the classification label held as metadata.'],
   ['level','Government level 1-4','level\\s*[1-4]|\\b[1-4]\\s*\\((public|internal|confidential|secret)|four-level',1,'Map the label to the Government four-level scale (Level 1-4).'],
   ['flags','overlay flags (personal / sensitive / health / critical)',(t,x)=>!!x.flags_set||/personal|pii|sensitive|health|biometric|critical/i.test(t),1,'Set the overlay flags: personal, sensitive, health, critical, public-network.'],
   ['restrict','access / handling restrictions','access|role|restrict|need[- ]to[- ]know|encrypt|mask|least privilege|handling',1,'State the access and handling restrictions.']]],
 ['M6','B',[],[['issues','known issues (or none known)','issue|missing|duplicat|error|defect|gap|inconsisten|typo|reconcil|cleans|no (material|known) issues|unavailable',1,'List known data-quality issues, or state none are known.'],
   ['rules','existing checks / rules','check|rule|validat|control|detection|threshold|mandatory|format|reconcil|totals',1,'List the existing quality checks or rules.'],
   ['report','quality report','report|dashboard|scorecard|dq-\\d',0,'Attach any quality report.']]],
 ['M7','B',[],[['rule',"retention rule or 'not determined'",'\\d+\\s*(years?|months?)|permanent|indefinite|retain|retention|disposal|not determined',1,"State the retention or disposal rule, or 'not determined'."],
   ['ref','schedule / basis reference','schedule|policy|\\bact\\b|rs-\\d|records|regulation|s\\.\\s?\\d+',0,'Reference the retention schedule or legal basis.'],
   ['review','next review date','review|'+DATE,0,'Give the next review date.']]],
 ['M8','B',[],[['codes','code lists / identifier schemes','code|list|identifier|scheme|format|iso|reference|number',1,'List the code lists and identifier schemes used.'],
   ['source','owner / source / version','\\bv\\d|version|owner|source|issued|standard|from|\\d{3,}|9{3,}|format',1,'State where each code list comes from and its version or format.']]],
 ['M9','B',[],[['iface','interface','interface|\\bapi\\b|sftp|portal|integration|exchange|gateway|router|vpn|file',1,'Name each interface or exchange.'],
   ['party','counterparty',(t)=>/with|to |from|ministry|agency|bank|provider|employer|zamstats|pmec/i.test(t)||/\b[A-Z]{3,}\b/.test(t),1,'Name the other party for each exchange.'],
   ['fmt','format','csv|xml|json|api|file|payload|sql|iso',1,'State the exchange format.'],
   ['freq','frequency',FREQ,0,'State how often each exchange runs.'],
   ['std','mapping / standard','mapping|standard|iso|schema|specification',0,'State the mapping or standard used.']]],
 ['M10','B',[],[['origin','origin','origin|source|captur|from|submi|registration|portal|system',1,'State where the data originates.'],
   ['steps','main steps to current form','→|->|then|validat|process|integrat|feed|load|transform|steps|lineage|routed|posted|via|into',1,'Describe the main steps from source to the current dataset (a simple lineage).']]],
 ['C1','C',['personal','sensitive','health'],[['reg','DPC registration','registration|registered|dpc',0,'Confirm Data Protection Commissioner registration.'],
   ['rop','record of processing','record of processing|ropa|processing record',0,'Provide the record of processing.'],
   ['dpia','DPIA','dpia|impact assessment|data protection assessment',0,'Provide a DPIA.'],
   ['dpo','named DPO','\\bdpo\\b|data protection officer',0,'Name the Data Protection Officer.'],
   ['breach','breach process','breach|incident',0,'Describe the 24-hour breach-notification process.']]],
 ['C2','C',['personal','critical','health'],[['where','hosting location','hosted|data cent(re|er)|on-?prem|cloud|server|premises',1,'State where the data and backups are hosted.'],
   ['zm','in-country confirmation','zambia|lusaka|in-country|in country|local',1,'Confirm the data and backups are held in Zambia.']]],
 ['C3','C',['publicNetwork'],[['mr','machine-readable format','csv|xml|json|\\bapi\\b|machine|payload',1,'Confirm the exchanged data is machine-readable (format).'],
   ['meta','metadata travels with it','metadata|dictionary|schema|specification',1,'Confirm metadata (dictionary/schema) travels with the data.']]],
 ['C4','C',[],[['agree','agreement per flow','mou|\\bdsa\\b|\\bsla\\b|agreement|contract',1,'Provide the agreement (DSA/MoU/SLA) for each sharing flow.'],
   ['basis','lawful basis / officer','lawful|basis|act|section|s\\.\\s?\\d+|officer|coordinat',0,'State the lawful basis and the coordinating officer.']]],
 ['C5','C',[],[['reg','register named','register',1,'List the registers kept under written law.'],
   ['cite','section citation','\\bs\\.\\s?\\d+|section\\s+\\d+|\\bact\\b',1,'Cite the section of the Act that requires each register.']]],
 ];
 const RI={}; R.forEach(r=>RI[r[0]]=r);
 const ALWAYS=['D4','D5','D7','D12','M2','M4'];
 const PLACEHOLDER=/^\s*(\(?not (provided|given|known|supplied)\)?|tbc|tbd|n\/?a|none|nil|unknown|not sure\.?|unsure\.?|see [dm]\d+\.?|to follow\.?|sample to follow\.?|-+|\?+|pending\.?|not yet available\.?)\s*\.?\s*$/i;
 const HEDGE=/\bTBC\b|to be confirmed|not sure|unsure|not known|to follow|pending|not yet (supplied|available|documented)|unclear/i;
 const NEG=/\b(no|not|unsure|unknown|none|without|n\/a)\b/i;
 const reqMeta=c=>({title:TITLES[c],status:/^(D9|D13|M8|M9|C\d)$/.test(c)?'MNA':'M'});
 const oblig=c=>{ const s=reqMeta(c).status; if(s) return s==='MNA'?'Mandatory (N/A allowed)':'Mandatory'; return /^(D9|D13|M8|M9|C\d)$/.test(c)?'Mandatory (N/A allowed)':'Mandatory'; };
 const norm=v=>{ if(v==null) return ''; if(v instanceof Date) return v.toISOString().slice(0,10); return String(v).replace(/\s+/g,' ').trim(); };

 function scoreReq(code,text,status,extra){
  extra=extra||{}; const spec=RI[code], els=spec[3]; text=norm(text); const st=(status||'').toLowerCase();
  const res={code,part:spec[1],obligation:oblig(code),provided:status||'',response:text,found:[],missing:[],asks:[],notes:[]};
  const naAllowed=/n\/a/i.test(res.obligation);
  if(st.startsWith('not applicable')){
   const reason=text.replace(/^\(?not applicable\)?[:,.\s-]*/i,'');
   if(naAllowed && words(reason)>=4 && !PLACEHOLDER.test(reason)){ res.result='N/A'; res.score=null; res.notes.push('Not applicable, with a reason.'); return res; }
   res.notes.push(naAllowed?'Marked Not applicable without a usable reason.':'Not applicable is not allowed for this requirement.');
   res.asks.push('Answer the requirement, or give the reason it does not apply.');
   res.result='Not met'; res.score=0; res.missing=els.filter(e=>e[3]).map(e=>e[1]); return res;
  }
  const blank=!text||PLACEHOLDER.test(text), hedged=HEDGE.test(text);
  els.forEach(([k,label,test,req,ask])=>{
   let ok=false;
   if(!blank) ok= typeof test==='function'? !!test(text,extra) : re(test).test(text);
   else if(typeof test==='function' && Object.keys(extra).length) ok=!!test('',extra);
   if(ok) res.found.push(label); else if(req){ res.missing.push(label); res.asks.push(ask); } else res.missing.push(label+' (optional)');
  });
  const reqTotal=els.filter(e=>e[3]).length, reqFound=els.filter(e=>e[3]&&res.found.includes(e[1])).length;
  let result;
  if(code==='C1'){ const n=res.found.length; result=n>=3?'Met':(n>=1?'Partial':'Not met'); if(n<5) res.asks=els.filter(e=>!res.found.includes(e[1])).map(e=>e[4]); res.notes.push('Derived DPA checklist; the official DPC checklist is still pending.'); }
  else if(blank&&reqFound===0) result='Not met';
  else if(reqFound===reqTotal) result='Met';
  else if(reqFound===0) result=words(text)<6?'Not met':'Partial';
  else result='Partial';
  if(st.startsWith('not yet available')){ result='Not met'; res.notes.push('MDA marked this Not yet available.'); if(!res.asks.length) res.asks=els.filter(e=>e[3]).map(e=>e[4]); }
  if(hedged&&result==='Met'){ result='Partial'; res.notes.push('Answer contains TBC / unconfirmed wording.'); }
  if(code==='M7'&&/not determined/i.test(text)) res.notes.push("Recorded as 'not determined', which the criterion accepts; flag for follow-up.");
  if(st.startsWith('provided (restricted)')) res.notes.push('Evidence exists but is restricted.');
  res.result=result; res.score={'Met':2,'Partial':1,'Not met':0}[result];
  if(result==='Met') res.asks=[]; else if(!res.asks.length) res.asks=['Confirm the items still marked TBC or unconfirmed in this answer.'];
  return res;
 }
 function detectFlags(texts){
  const cl=[]; texts.forEach(x=>String(x||'').split(/[;.|\n]/).forEach(c=>{ if(c.trim()&&!NEG.test(c)) cl.push(c); }));
  const t=cl.join(' ');
  return {personal:/personal|\bpii\b|\bnrc\b|date of birth|names?\b|address|phone|identity/i.test(t),
   sensitive:/sensitive personal|biometric|ethnic|religio|politic|trade[- ]union|genetic/i.test(t),
   health:/health|medical|invalidity|disab/i.test(t), critical:/critical information|critical infrastructure/i.test(t),
   publicNetwork:/public network|internet|online portal|\.org\.zm|\.gov\.zm|web portal/i.test(t)};
 }
 function rollup(ds){
  const f=ds.flags, reqs=ds.requirements, blocking=[];
  reqs.forEach(r=>{ const sp=RI[r.code]; const b=ALWAYS.includes(r.code)||sp[2].some(x=>f[x]); r.blocking=b; if(b) blocking.push(r);
   if(b&&r.result==='N/A'&&sp[2].length){ r.notes.push("Claimed N/A, but the dataset's flags make this requirement apply."); r.result='Not met'; r.score=0; } });
  const app=reqs.filter(r=>r.result!=='N/A'); const pts=app.reduce((a,r)=>a+r.score,0), mx=2*app.length;
  const bf=blocking.filter(r=>r.result==='Not met').map(r=>r.code), bp=blocking.filter(r=>r.result==='Partial').map(r=>r.code);
  const gaps=app.filter(r=>r.result!=='Met').map(r=>r.code);
  const det=bf.length?'Not ready':((bp.length||gaps.length)?'Ready with gaps':'Ready');
  const part={}; ['A','B','C'].forEach(p=>{ const pr=app.filter(r=>r.part===p); part[p]=pr.length?Math.round(1000*pr.reduce((a,r)=>a+r.score,0)/(2*pr.length))/10:null; });
  const title=c=>(reqMeta(c).title||c);
  const reasons=[]; if(bf.length) reasons.push('Blocking evidence missing: '+bf.map(c=>c+' '+title(c)).join(', ')+'.');
  if(bp.length) reasons.push('Blocking evidence incomplete: '+bp.map(c=>c+' '+title(c)).join(', ')+'.');
  const other=gaps.filter(c=>!bf.includes(c)&&!bp.includes(c)); if(other.length) reasons.push('Other gaps: '+other.join(', ')+'.');
  ds.summary={determination:det,score_pct:mx?Math.round(1000*pts/mx)/10:null,part_pct:part,
   met:reqs.filter(r=>r.result==='Met').length,partial:reqs.filter(r=>r.result==='Partial').length,not_met:reqs.filter(r=>r.result==='Not met').length,na:reqs.filter(r=>r.result==='N/A').length,
   blocking_not_met:bf,blocking_partial:bp,flags_on:Object.keys(f).filter(k=>f[k]),reasons:reasons.join(' ')||'All applicable requirements met.'};
  return ds;
 }
 const rowsOf=(sh)=>(sh&&sh.rows)||[];
 // ---- layout 1: MDA Metadata Pack template ----
 function readPack(sheets,includeExamples){
  const out={layout:'mda_pack',mda_level:{},datasets:[]};
  sheets.filter(s=>/^00/i.test(s.name)).forEach(s=>rowsOf(s).forEach(r=>{ if(r&&norm(r[0])) out.mda_level[norm(r[0])]=norm(r[1]); }));
  out.mda_name=(Object.entries(out.mda_level).find(([k])=>/^mda/i.test(k))||['',''])[1];
  const schema={fields:0,fields_meaning:0,fields_type:0,fields_key:0}, flagsY={}, cls=[];
  sheets.forEach(s=>{ const t=s.name.toLowerCase();
   if(t.startsWith('03')) rowsOf(s).slice(3).forEach(r=>{ if(r&&norm(r[0])){ schema.fields++; schema.fields_meaning+=norm(r[1])?1:0; schema.fields_type+=norm(r[2])?1:0; const k=norm(r[5]).toLowerCase(); schema.fields_key+=(['pk','fk','bk'].includes(k)||k.includes('key'))?1:0; } });
   if(t.startsWith('05')) rowsOf(s).forEach(r=>{ if(r&&norm(r[0])){ const k=norm(r[0]), v=norm(r[1]); cls.push(k+': '+v); const kl=k.toLowerCase();
     [['personal','personal data'],['sensitive','sensitive'],['health','health'],['critical','critical'],['publicNetwork','public network']].forEach(([fl,p])=>{ if(kl.includes(p)&&v) flagsY[fl]=/^y/i.test(v); }); } });
  });
  sheets.forEach(s=>{ const tl=s.name.toLowerCase(), isEx=tl.startsWith('example');
   if(!(tl.startsWith('02')||tl.includes('dataset metadata')||(includeExamples&&isEx))) return; if(isEx&&!includeExamples) return;
   const ds={title:'',identifier:'',rows:{},sc:{}};
   rowsOf(s).forEach(r=>{ if(!r) return; const a=norm(r[0]);
    if(a==='Dataset title'){ ds.title=norm(r[1]); ds.identifier=norm(r[3]); }
    else if(/^[DMC]\d{1,2}$/.test(a)&&RI[a]) ds.rows[a]={response:norm(r[5]),provided:norm(r[6]),evidence:norm(r[7])};
    else if(a&&r.length>1&&a!=='Field'&&a!=='Code'&&!a.startsWith('PART')) ds.sc[a]=norm(r[1]); });
   if(!Object.values(ds.rows).some(v=>v.response||v.provided)) return;
   const sc=ds.sc, j=(keys)=>keys.filter(k=>sc[k]).map(k=>k+': '+sc[k]).join('; ');
   const own=j(['Data owner name','Data owner contact','Steward name','Steward contact','Custodian name','Custodian contact','Technical contact name','Technical contact email','Approver name','Approver contact','Issue contact name','Issue contact contact']);
   const src=j(['Authoritative status','System of record','Source system','System owner']);
   const smp=Object.keys(sc).filter(k=>/^sample/i.test(k)&&sc[k]).map(k=>k+': '+sc[k]).join('; ');
   const rc=(sc['Sample record count']||'').match(/\d+/);
   const extra=Object.assign({},schema,{sample_rows:rc?+rc[0]:0, identifier:!!ds.identifier&&!PLACEHOLDER.test(ds.identifier)&&!/not given/i.test(ds.identifier), flags_set:Object.keys(flagsY).length>0});
   const d7=ds.rows.D7||{}; if(!/03|schema|dictionary/i.test((d7.response||'')+(d7.evidence||''))) ['fields','fields_meaning','fields_type','fields_key'].forEach(k=>extra[k]=0);
   const reqs=R.map(([code])=>{ const r=ds.rows[code]||{response:'',provided:''}; let t=r.response;
    if((code==='D4'||code==='M4')&&own) t+=' | '+own; if(code==='D5'&&src) t+=' | '+src; if(code==='D12'&&smp) t+=' | '+smp; if(code==='M5'&&cls.length) t+=' | '+cls.join('; ');
    const x=scoreReq(code,t,r.provided,extra); if(code==='D12'&&norm(t).replace(/^[\s|]+|[\s|]+$/g,'')) applySampleGate(x,assessSample(null,null,null,t)); x.response=r.response; x.evidence=r.evidence||''; return x; });
   const allText=Object.values(ds.rows).filter(r=>!/^not/i.test(r.provided)).map(r=>r.response).concat(cls.filter(c=>c.includes(':')).map(c=>c.split(':').slice(1).join(':')));
   const flags=Object.assign(detectFlags(allText),flagsY);
   out.datasets.push(rollup({title:ds.title||s.name,identifier:ds.identifier,source_sheet:s.name,flags,requirements:reqs,
     priority:'', nomination:(ds.rows.D3||{}).response||'', catalog:{domain:sc['Business domain']||'',subject:sc['Subject area']||'',access:sc['Access route / distribution']||''}}));
  });
  const TODO_VAL=/\bto be (completed|confirmed|provided|nominated|supplied)\b|\bcomplete before submission\b|\bnot identified\b|^\s*unsigned\b/i;
  const has=p=>{const v=String((Object.entries(out.mda_level).find(([k])=>k.toLowerCase().startsWith(p))||['',''])[1]||'');return PLACEHOLDER.test(v)||TODO_VAL.test(v)?'':v;};
  out.mda_checks=[['Institution named',!!has('mda')],['Nominated representative named',!!has('nominated representative')],
   ['Authorised contact with email/phone',re(EMAIL+'|'+PHONE).test(has('authorised contact'))],['Submission date',!!has('submission date')],
   ['Restrictions summary',!!has('restrictions')],['Completeness declaration signed',!!has('signature')&&!!has('date signed')]].map(([c,ok])=>({check:c,ok}));
  return out;
 }
 // ---- layout 2: 15-requirement Initial Data Pack (Dataset Register) ----
 // ---- Sample intake gate: Option B minimum acceptance standard (same rules as the Python scorer) ----
 const SAMPLE_MIN_ROWS=20, PH_VAL=/\b(sample|example|demo|test|dummy|fictitious|fake|lorem|placeholder|xxx+|abc)\b/i;
 const REDACT_VAL=/^\s*(\[?redacted\]?|\[?masked\]?|\[?removed\]?|\[?hidden\]?|\*{2,}|x{3,}|#{2,}|-{3,})\s*$/i, NRC_VAL=/\b\d{6}\/\d{2}\/\d\b/;
 const PHONE_VAL=/^\s*(\+?260|0)[ -]?[79]\d([ -]?\d){7}\s*$/, EMAIL_VAL=new RegExp('^\\s*'+EMAIL+'\\s*$');
 const PROV_FROM_REAL=/synthetic[^.|;]{0,80}\b(generated|derived|based|calibrated|modell?ed|built|trained|fitted)\b[^.|;]{0,30}\b(from|on|against)\b[^.|;]{0,40}\b(real|production|live|actual|source|existing)\b/i;
 const PROV_INVENTED=/synthetic|fictitious|dummy|illustrative|made[- ]up|invented|hand[- ]built|fake/i;
 const PROV_OBFUSC=/mask|pseudonym|tokeni[sz]|de-?identif|anonymi[sz]|obfuscat|redact|hash|scrambl|format[- ]preserving|substitut/i;
 const PROV_REAL=/\b(real|production|live|actual)\b[^.|;]{0,30}\b(extract|records?|data)\b|\bextract of\b/i;
 const SECURE_MODE=/on[- ]site|enclave|secure (assessment|environment|room|facility)|remote (execution|profiling)|profiling (code|script)|aggregate (outputs?|profiles?) only|cannot (leave|be transferred)/i;
 const METHOD_TXT=/tokeni[sz]|pseudonym|format[- ]preserving|deterministic|keyed|hmac|substitut|lookup|date (shift|displacement)/i, KEYED_TXT=/\bkey(ed)?\b|salt|hmac|secret/i;
 const PROFILE_TXT=/profile (comparison|report|match|preserv)|source[- ]?(vs\.?|versus|to)[- ]?(submission|sample)|validated against (the )?(real|source|production)|profile[- ]preserv|fidelity (test|report)|(source|real) (data )?profile/i;
 const REMEDIATED_TXT=/\b(cleans(ed|ing)|de-?dup\w*|imput\w*|standardi[sz]ed|corrected|outliers? (removed|capped|excluded)|invalid (values|records) (removed|fixed|excluded)|nulls? (replaced|filled))\b/i;
 const NO_REMEDIATION_TXT=/\bno (cleansing|cleaning|deduplication|imputation|correction)\b|not (been )?(cleansed|cleaned|corrected|deduplicated)|as[- ]is/i;
 const RELEASE_TXT=/approv|authori[sz]|release|signed off|sign-off/i;
 const ACCEPT='Accept for DQ assessment', ESCALATE='Escalate to secure mode', STRUCTURAL='Structural only', RETURN='Return for remediation';
 const SAMPLE_ASK='Option B intake standard: provide (a) an obfuscated extract of real records (at least 100 rows, covering the periods, categories, valid and defective records in scope), with deterministic keyed tokens for identifiers, one-to-one substitution for categories, the obfuscation manifest and a source-versus-submission profile report; or (b) synthetic data generated from and validated against the real source profile, with that profile comparison; or (c) if no extract can leave the MDA, a secure assessment (on site, enclave, or approved profiling code returning aggregate profiles). Include code lists, Data Owner release approval, and confirm no cleansing was done before submission. Invented synthetic data is accepted for structural review only.';
 const GATE_ASKS={G03:'Put back the in-scope fields removed from the sample, tokenised rather than deleted.',G06:'Supply the code lists for the coded columns.',
  G07:'Resubmit the data as held: no cleansing, deduplication, imputation or outlier removal before assessment.',
  G08:"Supply the Data Owner's release approval for the sample, or protect the clear direct identifiers.",
  G09:'Document the obfuscation method (keyed deterministic tokens; key kept by the MDA) and replace constant REDACTED values with consistent tokens.',
  G10:'Supply a source-versus-submission profile report (nulls, distinct and duplicate counts, formats, distributions, DQ-rule results).'};
 const PROV_NOT_FROM_REAL=/\bnot\b[^.|;]{0,40}\b(extracted|derived|generated|based|taken|drawn)\b[^.|;]{0,40}\b(from|on)\b[^.|;]{0,40}\b(real|production|live|actual|source|existing)\b|\bno (real|production|live) (data|records)/i;
 const RESERVED_EMAIL=/@([\w-]+\.)*(example\.(org|com|net)|example|invalid|test|localhost)\s*$/i;
 const ID_HEADER=/^(?!.*date)(?:.*(\bid\b|_id\b|id$|\bno\b|no_|no\.|num|number|code$|_cd$|\bref|tpin|nrc|napsa|nhima|phone|mobile|account|a\/c|key|serial|reg_?no|regno))/i;
 function sampleProvenance(t){ t=t||''; if(PROV_NOT_FROM_REAL.test(t)&&PROV_INVENTED.test(t)) return 'Invented synthetic data'; if(PROV_FROM_REAL.test(t)) return 'Synthetic from real data'; if(PROV_INVENTED.test(t)) return 'Invented synthetic data';
  if(PROV_OBFUSC.test(t)) return 'Obfuscated real data'; if(PROV_REAL.test(t)) return 'Real data, not stated as masked'; return 'Not stated'; }
 function assessSample(header,data,sensFields,text){
  sensFields=sensFields||[]; text=text||''; const prov=sampleProvenance(text); const synthetic=/^(Invented synthetic|Synthetic from real)/.test(prov), invented=prov==='Invented synthetic data';
  const hasRows=header!=null; const hdr=(header||[]).filter(Boolean), n=hdr.length; const rows=(data||[]).map(r=>r.slice(0,n)); const checks=[];
  const add=(gate,c,ok,detail,mandatory,na)=>checks.push({gate,check:c,ok:!!ok,na:!!na,mandatory:mandatory!==false,detail});
  add('G05','Sample provenance is stated',prov!=='Not stated',prov!=='Not stated'?'Declared as: '+prov+'.':'The submission does not say whether the sample is obfuscated real data, synthetic data from real data, or invented.');
  add('G05','Sample is drawn from real data (obfuscated, or synthetic generated from it)',!invented,invented?'Invented synthetic data: acceptable for structural review only. It carries no real distribution, nulls or defects, so it cannot support classification or meaningful DQ assessment.':prov+'.');
  if(hasRows){
   add('G05','Enough rows to show real value patterns',rows.length>=SAMPLE_MIN_ROWS,rows.length+' row(s); at least '+SAMPLE_MIN_ROWS+' needed to see formats, nulls and value spread.');
   const tc=[]; rows.forEach(r=>r.forEach(c=>{ if(c&&!/^[\d\s.,:\/+-]+$/.test(c)) tc.push(c); })); const ph=tc.filter(c=>PH_VAL.test(c));
   add('G05','Values are not placeholders',(tc.length?ph.length/tc.length:0)<0.2,ph.length+' of '+tc.length+' text values are placeholders (e.g. '+([...new Set(ph)].sort().slice(0,3).join(', ')||'none')+').');
   const seq=[]; hdr.forEach((h,j)=>{ if(!ID_HEADER.test(h)) return; const nums=[]; rows.forEach(r=>{ const v=String(r[j]||'').replace(/\D/g,''); if(v&&v.length>=4) nums.push(+v); });
    if(nums.length>=3&&nums.length<1000&&(nums.every((x,i)=>i===0||x-nums[i-1]===1)||nums.some(x=>/^(\d)\1{3,}\d*$/.test(String(x))))) seq.push(h); });
   add('G05','Identifiers are not invented sequences',!seq.length,seq.length?'Sequential or repeated-digit identifiers in: '+seq.join(', '):'No invented sequences found.');
   const red=hdr.filter((h,j)=>{ const vals=rows.map(r=>r[j]).filter(Boolean); return vals.length&&vals.filter(v=>REDACT_VAL.test(v)).length>=0.8*vals.length; });
   add('G09','No field is replaced by one constant (REDACTED, stars)',!red.length,red.length?'Constant replacement in: '+red.join(', ')+'. Use a consistent, format-preserving token instead, or formally exclude the field from scope.':'No constant replacement found.');
   const cst=hdr.filter((h,j)=>rows.length>=3&&!red.includes(h)&&new Set(rows.map(r=>r[j]).filter(Boolean)).size===1);
   add('G10','Columns show value variety',cst.length<=Math.max(1,Math.floor(n/4)),cst.length?cst.length+' of '+n+' columns hold a single value: '+cst.slice(0,6).join(', '):'Every column varies.',false);
   const coded=hdr.filter((h,j)=>rows.length&&rows.filter(r=>r[j]).every(r=>/^\d{1,2}$/.test(r[j]))&&/gender|status|type|sex|marital|scanned|paid|approval|ministry|code/i.test(h));
   add('G06','Coded columns come with their code lists',!coded.length,coded.length?'Bare codes with no code list in the pack: '+coded.join(', '):'No bare codes.');
   if(sensFields.length){ const hl=hdr.join(' ').toLowerCase();
    const cov=sensFields.filter(([f,ph])=>String(ph||'').split(/[\/;()]| or /).some(t=>t.trim().length>2&&hl.includes(t.toLowerCase())));
    add('G03','Sensitive fields in scope are not deleted from the sample',cov.length>=sensFields.length/2,cov.length+' of '+sensFields.length+' sensitive catalogue fields appear as sample columns. Field deletion fails the gate while the field stays in scope; tokenise it instead.'); }
   const clear=[...new Set(rows.flatMap(r=>r.filter(Boolean).flatMap(c=>[['email',EMAIL_VAL],['phone',PHONE_VAL],['NRC',NRC_VAL]].filter(([k,p])=>p.test(c)&&!(k==='email'&&RESERVED_EMAIL.test(c))).map(([k])=>k))))].sort();
   if(synthetic) add('G08','No clear direct identifiers without release authority',true,'Not applicable: synthetic values.',true,true);
   else add('G08','No clear direct identifiers without release authority',!clear.length||RELEASE_TXT.test(text),clear.length?'Clear '+clear.join(', ')+' values in the sample'+(RELEASE_TXT.test(text)?' with release approval stated; confirm the release covers them.':' and no release authority stated.'):'No clear emails, phone numbers or NRCs found.');
  } else {
   add('G05','Sample rows checked',true,'Sample is a separate file; row-level checks run when it is received.',false,true);
   add('G08','Release authority for the sample is stated',RELEASE_TXT.test(text),RELEASE_TXT.test(text)?'Release approval stated.':'No Data Owner release approval stated for the sample.');
  }
  const rem=NO_REMEDIATION_TXT.test(text)?null:text.match(REMEDIATED_TXT);
  add('G07','No cleansing before submission',!rem,rem?"The submission says the data was changed before assessment ('"+rem[0]+"'). Defects must be left in: they are the findings.":'No cleansing, deduplication or imputation stated. Confirm with the transformation manifest.');
  if(prov==='Obfuscated real data'){ const method=text.match(METHOD_TXT), hashed=text.match(/hash/i), unkeyed=hashed&&!KEYED_TXT.test(text); const m=method||hashed;
   add('G09','Obfuscation method is documented and keyed',!!m&&!unkeyed,unkeyed?'Unkeyed hashing: identifiers such as TPIN, NRC or member numbers are a small, guessable domain and can be recovered by dictionary attack. Use keyed deterministic tokenisation (key held by the MDA, not submitted).':
    m?'Method stated: '+m[0]+'.':'Masking is claimed but the method is not stated (deterministic keyed tokens, one-to-one category substitution, format-preserving substitution, entity-consistent date shift).'); }
  else add('G09','Obfuscation method is documented and keyed',true,'Not applicable: '+prov.toLowerCase()+'.',true,true);
  if(prov==='Obfuscated real data'||prov==='Synthetic from real data') add('G10','Profile preservation is demonstrated',PROFILE_TXT.test(text),PROFILE_TXT.test(text)?'A source-versus-submission profile comparison is referenced.':'No source-versus-submission profile report. Nulls, distinct counts, duplicates, formats, distributions and DQ-rule results must be shown to match the real data within agreed tolerances; an assertion is not enough.');
  else add('G10','Profile preservation is demonstrated',true,'Not applicable: '+prov.toLowerCase()+'.',true,true);
  const fails=checks.filter(c=>c.mandatory&&!c.ok), adv=checks.filter(c=>!c.mandatory&&!c.ok);
  const verdict=invented?STRUCTURAL:(fails.length&&SECURE_MODE.test(text))?ESCALATE:fails.length?RETURN:ACCEPT;
  let summary=verdict+': '+(fails.length?fails.map(c=>c.gate+' '+c.check).join('; ')+' failed.':'every mandatory intake check passed.');
  if(adv.length) summary+=' Advisory: '+adv.map(c=>c.check).join('; ')+'.';
  if(invented) summary+=' Invented synthetic values support structural review only, not classification or DQ assessment.';
  return {rows:hasRows?rows.length:null,columns:hasRows?n:null,synthetic,provenance:prov,standard:'Option B minimum acceptance standard',checks,verdict,summary,failed_gates:[...new Set(fails.map(c=>c.gate))].sort()};
 }
 function applySampleGate(x,sc){ x.sample_check=sc; const v=sc.verdict; if(v===ACCEPT) return;
  const asks=[SAMPLE_ASK].concat(sc.failed_gates.filter(g=>GATE_ASKS[g]).map(g=>GATE_ASKS[g]));
  if(v===ESCALATE){ if(x.result==='Met'){ x.result='Partial'; x.score=1; } x.notes.push('Sample to be assessed in secure mode; the same gate applies there: '+sc.summary); x.asks=[...new Set((x.asks||[]).concat(asks))]; }
  else { x.result='Not met'; x.score=0; x.notes.push((v===STRUCTURAL?'Sample is structural only: ':'Sample returned for remediation: ')+sc.summary); x.asks=asks; } }
 const MAP15={D1:[1],D2:[2],D3:['priority'],D4:[3],D5:[4],D6:[5],D7:[6],D8:[6,7],D9:[7],D10:[8],D11:[9],D12:[15],D13:[14],
  M1:[1,2],M2:[6],M3:[4,7,9],M4:[3],M5:[10],M6:[12],M7:[11],M8:[13],M9:[14],M10:[4,8,14],
  C1:[10,'docs:privacy|data protection'],C2:['docs:cloud|hosting|hosted'],C3:[6,14],C4:[14,'docs:agreement|data-sharing|mou'],C5:['docs:register']};
 function readDataPack(sheets){
  const out={layout:'data_pack',mda_level:{},datasets:[]}; const by=p=>sheets.find(s=>p(s.name.toLowerCase()));
  const cover=by(t=>t.startsWith('cover')||t.includes('transmittal')); const coverText=[];
  if(cover) rowsOf(cover).forEach(r=>{ const v=(r||[]).map(norm).filter(Boolean); if(v.length) coverText.push(v.join(' | ')); });
  out.mda_level.cover=coverText; out.mda_name='';
  for(const l of coverText){ const mm=l.match(/^(.+?\(\w+\))\s*-\s*/); if(mm){ out.mda_name=mm[1]; break; } }
  const reg=by(t=>t.includes('register')&&t.includes('dataset')); const rows=rowsOf(reg); const hdr=(rows[0]||[]).map(norm);
  const colReq={}; hdr.forEach((h,i)=>{ const mm=h.match(/\[Req\s*(\d+)\]/i); if(mm){ (colReq[+mm[1]]=colReq[+mm[1]]||[]).push(i); } });
  const pri=hdr.findIndex(h=>/^priority/i.test(h));
  const fields={}; const fc=by(t=>t.includes('field')&&t.includes('catalog'));
  if(fc){ const fr=rowsOf(fc), fh=(fr[0]||[]).map(h=>norm(h).toLowerCase()); const ci=w=>fh.findIndex(h=>h.includes(w));
   const cRef=ci('dataset ref'),cF=ci('field'),cT=ci('type'),cS=ci('sensitivity'),cP=ci('physical');
   fr.slice(1).forEach(r=>{ const ref=cRef>=0?norm(r[cRef]):''; if(!ref) return; const f=fields[ref]=fields[ref]||{fields:0,fields_meaning:0,fields_type:0,fields_key:0,physical:0,sens:[]};
    f.fields++; f.fields_meaning+=norm(r[cF])?1:0; const ty=cT>=0?norm(r[cT]):''; f.fields_type+=ty?1:0; f.fields_key+=ty.toLowerCase()==='identifier'?1:0;
    const ph=cP>=0?norm(r[cP]):''; f.physical+=(ph&&!ph.startsWith('-'))?1:0; if(cS>=0&&norm(r[cS])){ f.sens.push(norm(r[cS]));
     if(/pii|personal|sensitive|restricted|confidential|financial|biometric|health/i.test(norm(r[cS]))) (f.sens_fields=f.sens_fields||[]).push([norm(r[cF]),ph]); } }); }
  const docs=[]; const dt=by(t=>t.includes('doc')&&(t.includes('tracker')||t.includes('support')));
  if(dt) rowsOf(dt).slice(1).forEach(r=>{ const v=(r||[]).map(norm); if(v.some(Boolean)) docs.push(v); });
  const clsWs=by(t=>t.includes('classification')); const labels=[];
  if(clsWs) rowsOf(clsWs).slice(1).forEach(r=>{ const a=norm((r||[])[0]); if(a&&a.split(' ').length<=3) labels.push(a); });
  const samples={}; const ss=by(t=>t.includes('sample'));
  if(ss){ let cur=null,hs=false; rowsOf(ss).forEach(r=>{ const a=norm((r||[])[0]); const mm=a.match(/^([A-Z]+-D\d+)\b/);
    if(mm){ cur=mm[1]; hs=false; samples[cur]=samples[cur]||{rows:0,header:[],data:[]}; return; }
    if(cur&&a){ const vals=(r||[]).map(norm); if(!hs){ hs=true; samples[cur].header=vals; } else { samples[cur].rows++; samples[cur].data.push(vals); } } }); }
  rows.slice(1).forEach(row=>{ const ref=norm(row[0]); if(!ref||!row.slice(1).some(c=>norm(c))) return;
   const get=n=>(colReq[n]||[]).map(i=>norm(row[i])).filter(Boolean).join(' ');
   const lab=n=>(colReq[n]||[]).filter(i=>norm(row[i])).map(i=>hdr[i].split('[')[0].trim()+': '+norm(row[i])).join(' | ');
   const f=fields[ref]||{fields:0,fields_meaning:0,fields_type:0,fields_key:0,physical:0,sens:[]}; const smp=samples[ref]||{rows:0};
   const provText=[get(15)].concat(coverText.filter(c=>/sample|extract|synthetic|mask/i.test(c))).join(' | ');
   const sampleCheck=smp.rows?assessSample(smp.header,smp.data,f.sens_fields,provText):null;
   const extra={fields:f.fields,fields_meaning:f.fields_meaning,fields_type:f.fields_type,fields_key:f.fields_key,sample_rows:smp.rows,identifier:true,description:!!get(1),flags_set:f.sens.length>0};
   const reqs=R.map(([code])=>{ const src=MAP15[code], texts=[];
    src.forEach(s=>{ if(typeof s==='number'){ const v=lab(s); if(v) texts.push(v); }
     else if(s==='priority'&&pri>=0){ const v=norm(row[pri]); if(v) texts.push('Priority: '+v); }
     else if(String(s).startsWith('docs:')){ const p=re(s.slice(5)); docs.forEach(d=>{ if(p.test((d[0]||'')+' '+(d[1]||''))) texts.push("Supporting doc '"+d[1]+"': "+(d[3]||'no status')+(d[6]?' ('+d[6]+')':'')); }); } });
    let text=texts.join(' | ');
    if(code==='D7'||code==='M2') text+=' | Field Catalogue: '+f.fields+' indicative fields, '+f.physical+' with physical names, '+f.fields_type+' with an indicative type';
    if(code==='D12'&&smp.rows) text+=' | Synthetic Samples sheet: '+smp.rows+' synthetic rows (fictitious values)';
    if(code==='M5'&&f.sens.length) text+=' | Field sensitivity flags: '+[...new Set(f.sens)].sort().join(', ');
    if(code==='M5'&&labels.length) text+=' | MDA scheme: '+labels.join(', ');
    const x=scoreReq(code,text,'',extra);
    if(code==='D7'&&x.result==='Met'&&((f.fields_type&&f.physical<f.fields*0.8)||/TBC|partial/i.test(get(6)))){ x.result='Partial'; x.score=1;
     x.notes.push('Field Catalogue is indicative: datatypes are generic and the full data dictionary is TBC or partial.');
     x.asks.push('Supply the extracted data dictionary (physical field name, meaning, datatype/length, key) for this dataset.'); }
    if(code==='M2'&&x.result==='Met'&&/TBC|partial|not yet/i.test(get(6))){ x.result='Partial'; x.score=1; x.notes.push('Schema only partly extracted; full technical metadata TBC.'); x.asks.push('Supply the full technical schema (types, lengths, keys, encoding).'); }
    if(code==='D12'&&!smp.rows){ x.result='Not met'; x.score=0; x.notes.push('Sample plan only: no sample rows for this dataset in the Synthetic Samples sheet.');
     x.asks=['Supply the masked or synthetic sample for this dataset, with record count, masking method and Data Owner approval.']; }
    if(code==='D12'&&sampleCheck) applySampleGate(x,sampleCheck);
    if(code==='C1'&&x.result==='Not met'&&/(privacy|data protection)[^|]*': (Available|Partial)/i.test(text)){ x.result='Partial'; x.score=1; x.notes.push('Privacy / data-protection documents are listed as available or partial, but the DPA duties are not itemised.'); }
    if(code==='M5'&&x.result!=='Met'&&labels.length) x.notes.push("Provisional mapping of the MDA's own labels to the Government scale, for the assessor to confirm: Public = Level 1, Internal = Level 2, Confidential = Level 3, Restricted = Level 4. If the label is an existing Government marking, its level is still to be confirmed.");
    if(['C1','C2','C4','C5'].includes(code)) x.notes.push('The 15-requirement request did not ask for this directly; scored from the Supporting Docs Tracker.');
    x.source_columns=src.map(s=>typeof s==='number'?'Req '+s:s).join(', ');
    return x; });
   const flags=detectFlags(row.map(norm).concat(f.sens));
   out.datasets.push(rollup({title:norm(row[1]),identifier:ref,source_sheet:reg.name,flags,requirements:reqs,priority:pri>=0?norm(row[pri]):'',nomination:'',sample_rows:smp.rows,sample_check:sampleCheck}));
  });
  const ct=coverText.join(' ');
  out.mda_checks=[['Institution named',!!out.mda_name],['Submission version and date',/version\s*\d/i.test(ct)&&re(YEAR).test(ct)],
   ['Nominated representative named',/nominated representative|submitted by|prepared by|contact person|focal point/i.test(ct)],['Authorised contact with email/phone',re(EMAIL+'|'+PHONE).test(ct)],
   ['Restrictions / assumptions stated',/assumption|restriction|limitation/i.test(ct)],['Completeness declaration signed',/signature|signed|declar/i.test(ct)]].map(([c,ok])=>({check:c,ok}));
  out.supporting_docs=docs.map(d=>({group:d[0],item:d[1],availability:d[3]||'',notes:d[6]||''}));
  out.classification_scheme=labels;
  return out;
 }
 // sheets: [{name, rows:[[...]]}] as the console's file extractor stores them
 // ---- layout 3: an MDA's own dataset register (e.g. CIDRZ); columns recognised by header words ----
 const REG_COLS=[['id',/dataset id|dataset ref|^id$|^ref|identifier/i],['title',/^dataset$|dataset name|dataset title|^title$|^name$/i],['sample',/sample|extract/i],
  ['categories',/personal data|data categor/i],['classification',/classif|sensitiv/i],['retention',/retention/i],['sharing',/shar|recipient|exchange/i],
  ['frequency',/frequen|update|refresh/i],['volume',/volume|record count|row count|size/i],['fields',/field|column/i],['tables',/table|entit/i],
  ['source',/source|system of record/i],['owner',/owner|steward|responsible|custodian|contact/i],['process',/process/i],['purpose',/purpose|description/i],
  ['priority',/priority|rationale|nominat/i],['quality',/quality/i],['lineage',/lineage/i],['legal',/legal|law|mandate|act\b/i],['hosting',/host|cloud|residen/i]];
 const REG_MAP={D1:['id','title','purpose'],D2:['purpose','process'],D3:['priority'],D4:['owner'],D5:['source'],D6:['tables','categories','purpose'],D7:['fields','tables'],
  D8:['volume'],D9:['volume'],D10:['process','source'],D11:['frequency'],D12:['sample'],D13:['sharing'],M1:['title','purpose'],M2:['fields','tables'],M3:['frequency','volume'],
  M4:['owner'],M5:['classification'],M6:['quality'],M7:[],M8:[],M9:['sharing'],M10:['source','lineage'],C1:['categories'],C2:['hosting'],C3:['sharing'],C4:['sharing'],C5:['legal','retention']};
 const nz=r=>(r||[]).filter(c=>norm(c)).length;
 function findHeader(rows,minCells){ minCells=minCells||3; const w=rows.slice(0,40).map(nz); const target=Math.max(minCells,Math.floor(0.5*Math.max(0,...w)));
  for(let i=0;i<w.length;i++) if(w[i]>=target&&i+1<rows.length&&nz(rows[i+1])>=2) return i; return null; }
 const sheetText=(sh,limit)=>rowsOf(sh).slice(0,limit||200).map(r=>(r||[]).map(norm).filter(Boolean)).filter(v=>v.length).map(v=>v.join(' | '));
 function readRegisterPack(sheets){
  const out={layout:'register',mda_level:{},datasets:[]}; const reg=sheets.find(s=>/register/i.test(s.name)); const rows=rowsOf(reg); const h=findHeader(rows);
  const hdr=(rows[h]||[]).map(norm); const col={};
  hdr.forEach((x,i)=>{ if(!x) return; const k=REG_COLS.find(([key,pat])=>pat.test(x)); if(k) (col[k[0]]=col[k[0]]||[]).push(i); });
  const readme=sheets.find(s=>/read|cover|transmittal/i.test(s.name)); const cover=readme?sheetText(readme):[]; out.mda_level.cover=cover;
  out.mda_name=cover.length?cover[0].split(/\s+[–—-]\s+|:/)[0].trim():'';
  const fields={}; const dic=sheets.find(s=>/dictionary|catalog/i.test(s.name));
  if(dic){ const dr=rowsOf(dic), dh=findHeader(dr); if(dh!=null){ const dhd=dr[dh].map(x=>norm(x).toLowerCase()); const ci=p=>{ const i=dhd.findIndex(x=>p.test(x)); return i<0?null:i; };
   const cRef=ci(/dataset/),cF=ci(/^field|column|name/),cD=ci(/descr|meaning|definition/),cT=ci(/type/),cS=ci(/personal|sensitiv|classif/); const g=(r,c)=>c!=null&&c<r.length?norm(r[c]):'';
   dr.slice(dh+1).forEach(r=>{ const ref=cRef!=null?g(r,cRef):'*', fld=g(r,cF); if(!fld) return;
    const f=fields[ref]=fields[ref]||{fields:0,fields_meaning:0,fields_type:0,fields_key:0,physical:0,sens:[],sens_fields:[]}; const desc=g(r,cD);
    f.fields++; f.physical++; f.fields_meaning+=desc?1:0; f.fields_type+=g(r,cT)?1:0; f.fields_key+=/primary key|\bkey\b|identifier/i.test(desc)?1:0;
    const sv=g(r,cS); if(sv&&!/^(none|n\/?a|public)/i.test(sv)){ f.sens.push(sv); f.sens_fields.push([fld,fld]); } }); } }
  const xt={}; sheets.forEach(s=>{ const t=s.name.toLowerCase(); if(/mask|anonymi|de-?ident/.test(t)) xt.masking=sheetText(s).join(' ');
   if(t.includes('evidence')) xt.evidence=sheetText(s).join(' '); if(/clearance|approval|sign/.test(t)) xt.clearance=sheetText(s).join(' '); });
  const samples={}; sheets.forEach(s=>{ if(!/sample|extract/i.test(s.name)) return; const sr=rowsOf(s), sh=findHeader(sr), mm=s.name.match(/([A-Z]{1,6}-?\d+)/); if(sh==null||!mm) return;
   const title=sr.slice(0,sh).map(r=>(r||[]).map(norm).filter(Boolean).join(' ')).join(' '); const data=sr.slice(sh+1).filter(r=>nz(r)).map(r=>r.map(norm));
   samples[mm[1]]={header:sr[sh].map(norm),data,rows:data.length,title}; });
  const empty={fields:0,fields_meaning:0,fields_type:0,fields_key:0,physical:0,sens:[],sens_fields:[]};
  rows.slice(h+1).forEach(r=>{ const ok=i=>i<r.length&&norm(r[i])&&!String(r[i]).startsWith('=');
   const get=k=>(col[k]||[]).filter(ok).map(i=>norm(r[i])).join(' '); const lab=k=>(col[k]||[]).filter(ok).map(i=>hdr[i]+': '+norm(r[i])).join(' | ');
   const ref=get('id'); if(!ref||!r.slice(1).some(c=>norm(c))) return; const f=fields[ref]||fields['*']||empty; const smp=samples[ref]||{rows:0};
   const sc=smp.rows?assessSample(smp.header,smp.data,f.sens_fields,[get('sample'),smp.title||'',xt.masking||''].filter(Boolean).join(' | ')):null;
   const extra={fields:f.fields,fields_meaning:f.fields_meaning,fields_type:f.fields_type,fields_key:f.fields_key,sample_rows:smp.rows,identifier:true,description:!!get('purpose'),flags_set:!!f.sens.length};
   const reqs=CODES.map(code=>{ let text=REG_MAP[code].map(lab).filter(Boolean).join(' | ');
    if((code==='D7'||code==='M2')&&f.fields) text+=' | Data dictionary: '+f.fields+' fields, '+f.fields_meaning+' described, '+f.fields_type+' with a type, '+f.fields_key+' keys';
    if((code==='D4'||code==='M4')&&xt.clearance) text+=' | Clearance: '+xt.clearance.slice(0,600);
    if(code==='D12'&&smp.rows) text+=' | Sample sheet: '+smp.rows+' rows. '+(xt.masking||'').slice(0,600);
    if(code==='C1'&&xt.clearance&&/data protection/i.test(xt.clearance)) text+=' | Clearance: DPO review against the Data Protection Act listed';
    const x=scoreReq(code,text,'',extra);
    if(code==='D12'&&!smp.rows){ x.result='Not met'; x.score=0; x.notes.push('No sample rows found for this dataset.'); }
    if(code==='D12'&&sc) applySampleGate(x,sc);
    if(!REG_MAP[code].length&&code!=='D7'&&code!=='M2') x.notes.push("This MDA's own register has no column for this requirement.");
    x.source_columns=REG_MAP[code].flatMap(k=>(col[k]||[]).map(i=>hdr[i])).join(', '); return x; });
   out.datasets.push(rollup({title:get('title'),identifier:ref,source_sheet:reg.name,flags:detectFlags(r.map(norm).concat(f.sens)),requirements:reqs,priority:get('priority'),nomination:'',
    sample_rows:smp.rows,sample_check:sc,field_catalogue:{fields:f.fields,physical:f.physical,fields_type:f.fields_type}})); });
  return out; }
 // ---- layout 4: a data workbook with no metadata pack ----
 const SAMPLE_ROW_CAP=50000;
 function sampleOnlyDataset(title,ident,header,data,total,prov,emb,source){
  const sc=assessSample(header,data,null,prov); sc.rows=total;
  const extra={fields:0,fields_meaning:0,fields_type:0,fields_key:0,sample_rows:total,identifier:false,description:false,flags_set:false}; let et='';
  if(emb){ Object.assign(extra,{fields:emb.vars,fields_meaning:emb.labelled,fields_type:emb.vars});
   et=emb.where?('Dictionary sheet(s) '+emb.where+': about '+emb.vars+' field rows'):('Embedded dictionary in the data file: '+emb.vars+' variables, '+emb.labelled+' with labels, '+emb.value_labels+' with value labels (code lists)'); }
  const reqs=CODES.map(code=>{ let text='';
   if(code==='D1') text=title; if((code==='D7'||code==='M2')&&et) text=et; if(code==='M8'&&emb&&emb.value_labels) text=et+'. Code lists are embedded as value labels.';
   if(code==='D12') text='Data file supplied: '+total+' rows. '+prov;
   const x=scoreReq(code,text,'',extra); if(code==='D12') applySampleGate(x,sc);
   if(!['D1','D7','M2','M8','D12'].includes(code)){ x.notes.push('No metadata pack received: only the data file.'); if(!x.asks.length) x.asks=['Complete the MDA Metadata Pack (02 Dataset Metadata) for this dataset.']; }
   x.source_columns=source; return x; });
  return rollup({title,identifier:ident,source_sheet:source,flags:detectFlags([title]),requirements:reqs,priority:'',nomination:'',sample_rows:total,sample_check:sc}); }
 function readSampleWorkbook(sheets,fileName){
  const out={layout:'sample_only',mda_level:{},datasets:[],mda_name:''}; const stem=String(fileName||'').replace(/\.[^.]+$/,'');
  const notes=[], doc=[]; let dictRows=0;
  sheets.forEach(s=>{ const head=sheetText(s,6).join(' ').toLowerCase();
   if(/field notes|scope and field|codebook/.test(head)||/notes|dictionary|readme|read me|^variables$|codebook|labels/.test(s.name.toLowerCase())){ doc.push(s.name); const t=sheetText(s,5000); notes.push(t.slice(0,60).join(' ')); dictRows+=Math.max(0,t.length-1); } });
  sheets.forEach(s=>{ if(doc.includes(s.name)) return; const rows=rowsOf(s); const h=findHeader(rows.slice(0,40)); if(h==null) return;
   const data=[]; let total=0; rows.slice(h+1).forEach(r=>{ if(nz(r)){ total++; if(data.length<SAMPLE_ROW_CAP) data.push(r.map(norm)); } }); if(!total) return;
   const titleRows=rows.slice(0,h).map(r=>(r||[]).map(norm).filter(Boolean).join(' ')).filter(Boolean).join(' ');
   const prov=[stem,s.name,titleRows].concat(notes).filter(Boolean).join(' | ');
   const emb=dictRows?{vars:dictRows,labelled:dictRows,value_labels:0,where:doc.join(', ')}:null;
   out.datasets.push(sampleOnlyDataset(sheets.length-doc.length>1?stem+' / '+s.name:stem,s.name,rows[h].map(norm),data,total,prov,emb,s.name)); });
  if(!out.datasets.length) throw new Error('No data table found in the workbook.');
  return out; }
 function scoreSheets(sheets,fileName,opts){
  opts=opts||{}; const titles=sheets.map(s=>s.name.toLowerCase()); let out;
  if(titles.some(t=>t.startsWith('02')||t.includes('dataset metadata'))) out=readPack(sheets,opts.includeExamples);
  else if(sheets.some(s=>/register/i.test(s.name)&&/dataset/i.test(s.name)&&rowsOf(s).slice(0,8).some(r=>(r||[]).some(c=>/\[Req\s*\d+\]/i.test(String(c||'')))))) out=readDataPack(sheets);
  else if(titles.some(t=>t.includes('register'))&&titles.some(t=>t.includes('dictionary')||t.includes('sample'))) out=readRegisterPack(sheets);
  else out=readSampleWorkbook(sheets,fileName);
  const ds=out.datasets; out.file=fileName||''; out.scored_at=opts.now||new Date().toISOString(); out.scorer_version=SCORER_VERSION;
  out.overall=ds.length?{datasets:ds.length,ready:ds.filter(d=>d.summary.determination==='Ready').length,ready_with_gaps:ds.filter(d=>d.summary.determination==='Ready with gaps').length,
   not_ready:ds.filter(d=>d.summary.determination==='Not ready').length,mean_score_pct:Math.round(10*ds.reduce((a,d)=>a+d.summary.score_pct,0)/ds.length)/10}:{datasets:0};
  return out;
 }
 return {scoreSheets, REQS:R, ALWAYS, assessSample, SAMPLE_MIN_ROWS};
})();

// ---- workbook I/O (needs SheetJS as XLSX) ----
const SAMPLE_MIN_ROWS_EXPORT=AS.SAMPLE_MIN_ROWS;
function sheetsFromArrayBuffer(XLSX,buf){
  const wb=XLSX.read(buf,{type:'array',cellDates:true});
  return wb.SheetNames.map(n=>({name:n,rows:XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,blankrows:true,defval:'',raw:false,dateNF:'yyyy-mm-dd'})}));
}
function sastStamp(iso){ // accepts an ISO time, or a stamp already in SAST (the Python scorer writes '2026-12-08 14:50 SAST')
  if(typeof iso==='string'&&/SAST\s*$/.test(iso)) return iso.trim();
  const d=iso?new Date(iso):new Date(); if(isNaN(d.getTime())) return String(iso);
  const t=new Date(d.getTime()+2*3600e3); return t.toISOString().slice(0,16).replace('T',' ')+' SAST'; }
const CODES=Object.keys(TITLES);
function buildScoredWorkbook(XLSX,results){
  results=Array.isArray(results)?results:[results];
  const wb=XLSX.utils.book_new();
  const sum=[['MDA Dataset & Metadata Readiness, automated scoring'],['Scorer','v'+SCORER_VERSION],['Generated',sastStamp()],['Status','Automated first pass. An assessor confirms each result before it is reported.'],[],
    ['Institution','Workbook','Layout','Scored at','Ref','Dataset','Determination','Score %','Part A %','Part B %','Part C %','Met','Partial','Not met','N/A','Flags','Why']];
  const mat=[['Institution','Ref','Dataset','Determination'].concat(CODES.map(c=>AS.ALWAYS.includes(c)?c+'*':c))];
  const det=[['Institution','Ref','Code','Requirement','Obligation','Blocking','Result','MDA status','Source / evidence','Response (as submitted)','Elements found','Elements missing','Notes']];
  const fu=[['Priority','Institution','Ref','Dataset','Code','Requirement','Result','What to ask the MDA for']];
  const chk=[['Institution','Workbook','Check','Result']];
  results.forEach(res=>{ const inst=res.mda_name||'';
    (res.mda_checks||[]).forEach(c=>chk.push([inst,res.file,c.check,c.ok?'Met':'Not met']));
    res.datasets.forEach(d=>{ const s=d.summary;
      sum.push([inst,res.file,res.layout,sastStamp(res.scored_at),d.identifier,d.title,s.determination,s.score_pct,s.part_pct.A,s.part_pct.B,s.part_pct.C,s.met,s.partial,s.not_met,s.na,s.flags_on.join(', '),s.reasons]);
      const by={}; d.requirements.forEach(r=>by[r.code]=r);
      mat.push([inst,d.identifier,d.title,s.determination].concat(CODES.map(c=>by[c]?by[c].result:'')));
      d.requirements.forEach(r=>{ det.push([inst,d.identifier,r.code,TITLES[r.code],r.obligation,r.blocking?'Yes':'',r.result,r.provided||'',r.source_columns||r.evidence||'',(r.response||'').slice(0,1500),r.found.join('; '),r.missing.join('; '),r.notes.join(' ')]);
        if((r.result==='Partial'||r.result==='Not met')&&r.asks.length) fu.push([r.blocking&&r.result==='Not met'?'1 Blocking':(r.blocking?'2 Blocking (incomplete)':'3 Gap'),inst,d.identifier,d.title,r.code,TITLES[r.code],r.result,[...new Set(r.asks)].join(' ')]); });
    }); });
  const head=fu.shift(); fu.sort((a,b)=>(a[0]+a[2]).localeCompare(b[0]+b[2])||CODES.indexOf(a[4])-CODES.indexOf(b[4])); fu.unshift(head);
  const add=(name,aoa,w)=>{ const ws=XLSX.utils.aoa_to_sheet(aoa); ws['!cols']=w.map(x=>({wch:x})); XLSX.utils.book_append_sheet(wb,ws,name); };
  add('Summary',sum,[30,40,10,18,12,40,16,8,8,8,8,5,7,7,5,22,80]);
  add('Matrix',mat,[26,12,36,16].concat(CODES.map(()=>8)));
  add('Detail',det,[24,12,6,26,20,8,9,14,18,70,34,34,40]);
  add('Follow-ups',fu,[20,24,12,34,6,26,9,90]);
  const su=[['Institution','Ref','Dataset','Verdict','Provenance','Rows','Gate','Check','Class','Result','Detail']];
  results.forEach(res=>res.datasets.forEach(d=>{ const sc=d.sample_check; if(!sc){ if(res.layout==='data_pack') su.push([res.mda_name||'',d.identifier,d.title,'No sample','','','','','','','No sample rows supplied for this dataset.']); return; }
    sc.checks.forEach(c=>su.push([res.mda_name||'',d.identifier,d.title,sc.verdict,sc.provenance||'',sc.rows==null?'file':sc.rows,c.gate||'',c.check,c.mandatory===false?'Advisory':'Mandatory',c.na?'N/A':(c.ok?'Pass':'Fail'),c.detail])); }));
  if(su.length>1) add('Sample intake gate',su,[24,12,30,24,26,6,6,44,10,7,80]);
  add('Institution checks',chk,[30,40,40,10]);
  add('Method',[['Scorer v'+SCORER_VERSION+'. Each requirement is checked for the elements its acceptance criterion asks for.'],
    ['Met = every required element present with no TBC wording. Partial = some elements, or TBC wording. Not met = blank, placeholder, or no required element. N/A = Not applicable with a reason, where allowed.'],
    ['Score % = points / (2 x applicable requirements). Determination: Not ready if an applicable blocking requirement is Not met; Ready with gaps if any requirement is short of Met; Ready otherwise.'],
    ['Blocking: D4, D5, D7, D12, M2, M4 always; C1 for personal/sensitive/health; C2 for personal/critical/health; C3 for public-network exchange.'],
    ['D12 sample intake gate (Option B minimum acceptance standard): every applicable mandatory check must pass, with no averaging and no conditional acceptance. Obfuscated real data, or synthetic data generated from real data, are preferred; invented synthetic data is Structural only and D12 is Not met. Checks: G05 provenance, at least '+SAMPLE_MIN_ROWS_EXPORT+' rows, no placeholders, no invented sequences; G09 no constant REDACTED replacement and a keyed, documented method (unkeyed hashing fails); G10 source-versus-submission profile report; G06 code lists; G03 no deletion of in-scope fields; G07 no cleansing before submission; G08 release authority for clear identifiers. Escalate to secure mode caps D12 at Partial; Return for remediation makes D12 Not met. Defects in the data are DQ findings, not intake failures.'],
    ['C1 uses a derived DPA checklist; the official DPC checklist is pending. Data Pack (15-requirement) columns are mapped onto D/M/C.'],
    ['Automated first pass: an assessor confirms each result. Definitions source: DM Artefact Metamodel (5W1H), Modelware Systems.']],[150]);
  return wb;
}
root.MDAScorer={version:SCORER_VERSION,codeFromPath,TITLES,CODES,scoreSheets:AS.scoreSheets,ALWAYS:AS.ALWAYS,assessSample:AS.assessSample,ENTITY_NAMES,institutionFromPath,institutionOf,sheetsFromArrayBuffer,buildScoredWorkbook,sastStamp};
})(typeof window!=='undefined'?window:globalThis);

