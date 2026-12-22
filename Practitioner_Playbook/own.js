/* Practitioner Playbook: "Your own use case" mode (register 2adf7062 c20, c22, c21).
   The capstone is built here, step by step, in the same ten method steps the Playbook teaches.
   Saved in this browser, to the participant's folder in the cohort repository, and as a download.
   Day 3: "Generate my dashboard data" adds the use case to the training dataset (own-gen.js). */
(function () {
  const KEY = 'pp.own.v1', GK = 'pp.own.gh', SCHEMA = 'pp.own.v1';
  const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const VER = (document.querySelector('meta[name=version]') || {}).content || '';
  const fresh = () => ({ schema: SCHEMA, who: '', uc: {}, up: { kpis: [{}, {}] }, kits: { picked: [], adapted: [] }, confirm: { roles: [{}, {}], value: {} },
    down: { dataProducts: [], dataProductsNew: '', domains: [], platform: [], cdes: [{}, {}], controls: [{ hitl: true }] }, eval: { reqs: [{}, {}] }, evidence: {}, agents: {}, reuse: {}, finance: {} });
  let S = fresh(); try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.schema === SCHEMA) S = Object.assign(fresh(), o) } catch (_) { }
  let D = null, BASE = null, OUT = null;
  const root = $('#own'); if (!root) return;

  /* -------- the steps: method step, capstone step, and the fields each one holds -------- */
  const STEPS = [
    { n: 1, cap: [1], t: 'Name the decision', h: 'Write the one business decision your use case improves, as a question, and the person who owns it. If nobody owns it, it is not a lighthouse.' },
    { n: 2, cap: [2], t: 'Trace up, and say how you will measure it', h: 'Who must feel the change, what you promise them in their words, the outcome that proves it, where it sits in the value stream, and two or three KPIs with a baseline, a target and the better direction.' },
    { n: 3, cap: [3], t: 'Close the gaps from the kits (Reference)', h: 'Pick the capability that must improve and the process that carries the decision from the starter kits. Everything you take from a kit starts as Reference.' },
    { n: 4, cap: [4], t: 'Adapt in your organisation\'s language', h: 'Rename what you took from the kits in your organisation\'s words, and say why. A renamed element is Adapted.' },
    { n: 5, cap: [5, 12], t: 'Confirm with the owner: people and the value case', h: 'Who confirmed it and when, the roles that must run the use case with the skill each needs and has today (1 to 5), and the first value case. The operating model passes only when skills held reach 80% of those needed, 3 of 4 KPIs have a named owner who accepted, and 70% of affected people use it daily once it is live. Step 12 comes back here after the finance module.' },
    { n: 6, cap: [6, 7], t: 'Trace down, and make it trustworthy', h: 'Only the data products your decision needs, their domains and the platform services. Then the critical data elements, a quality rule with a threshold on each, and at least one human-in-the-loop control. Judge each CDE against the decision it feeds: its unfit level, a trip point set from harm, a data gate that stops unfit records before the model, and causes fixed at the source.' },
    { n: 7, cap: [8], t: 'Evaluate before the AI decides', h: 'Evaluation requirements written from your claims and risks, never from the model, each with its threshold. Then your verdict, and the share of cases the AI may decide alone.' },
    { n: 8, cap: [9], t: 'Keep the evidence behind the verdict', h: 'The evaluation dataset and its size, who accepted the risk at the gate, and how an incident becomes a regression case.' },
    { n: 9, cap: [10], t: 'Agents only on what is stable', h: 'Could an agent orchestrate your process end to end? Which use cases would it reuse, and what must be stable first?' },
    { n: 10, cap: [11], t: 'Reuse first', h: 'Which of your elements came from what already exists, and which are new? Replace any new one the reference already has.' },
    { n: 11, cap: [13, 14, 15], t: 'Day 3: generate your dashboard data', h: 'Your use case joins the training dataset with 24 months of synthetic data. Open it in the dashboard, answer the six questions, then regenerate with each failure scenario.' }
  ];
  const lib = layer => D ? [...D.elements, ...(D.library || [])].filter(e => e.layer === layer).filter((e, i, a) => a.findIndex(x => x.id === e.id) === i) : [];
  const opts = (layer, cur, none) => `<option value="">${none || 'Choose…'}</option>` + lib(layer).map(e => `<option value="${esc(e.id)}"${e.id === cur ? ' selected' : ''}>${e.level ? 'L' + e.level + ' ' : ''}${esc(e.id)} · ${esc(e.name)}</option>`).join('');
  const inp = (path, label, ph, type) => `<label>${label}<input data-p="${path}" value="${esc(get(path))}" placeholder="${esc(ph || '')}"${type ? ' type="' + type + '"' : ''}></label>`;
  const area = (path, label, ph) => `<label>${label}<textarea data-p="${path}" placeholder="${esc(ph || '')}">${esc(get(path))}</textarea></label>`;
  const sel = (path, label, layer, none) => `<label>${label}<select data-p="${path}">${opts(layer, get(path), none)}</select></label>`;
  const TECH = [['ATF-01', 'Forecasting'], ['ATF-02', 'Classification and risk scoring'], ['ATF-03', 'Anomaly detection'], ['ATF-04', 'Optimisation'], ['ATF-05', 'Retrieval and recommendation'], ['ATF-06', 'Document extraction and entity resolution'], ['ATF-07', 'Generative AI (RAG and LLM)'], ['ATF-08', 'Agentic orchestration']];
  const chk = (path, layer) => `<div class="ochips">${lib(layer).map(e => `<label class="ochip"><input type="checkbox" data-arr="${path}" value="${esc(e.id)}"${(get(path) || []).includes(e.id) ? ' checked' : ''}> ${esc(e.id)} · ${esc(e.name)}</label>`).join('') || '<span class="none">None in the reference: type your own below.</span>'}</div>`;
  function get(p) { return p.split('.').reduce((o, k) => o == null ? o : o[k], S) ?? '' }
  function set(p, v) { const ks = p.split('.'); let o = S; ks.slice(0, -1).forEach((k, i) => { if (o[k] == null) o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k] }); o[ks[ks.length - 1]] = v }
  const rows = (arr, cols, add) => `<div class="scroll"><table class="otab"><thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>${(get(arr) || []).map((r, i) =>
    `<tr>${cols.map(c => `<td>${c[2] === 'dir' ? `<select data-p="${arr}.${i}.${c[0]}"><option${get(arr + '.' + i + '.' + c[0]) === 'Lower' ? '' : ' selected'}>Higher</option><option${get(arr + '.' + i + '.' + c[0]) === 'Lower' ? ' selected' : ''}>Lower</option></select>`
      : c[2] === 'bool' ? `<input type="checkbox" data-pb="${arr}.${i}.${c[0]}"${get(arr + '.' + i + '.' + c[0]) ? ' checked' : ''}>`
      : c[2] === 'cde' ? `<select data-p="${arr}.${i}.${c[0]}">${opts('Critical data elements', get(arr + '.' + i + '.' + c[0]), 'New CDE (name it)')}</select>`
      : `<input data-p="${arr}.${i}.${c[0]}" value="${esc(get(arr + '.' + i + '.' + c[0]))}" placeholder="${esc(c[3] || '')}"${c[2] === 'n' ? ' inputmode="decimal"' : ''}>`}</td>`).join('')}<td><button class="ox" data-del="${arr}.${i}" aria-label="Remove row">×</button></td></tr>`).join('')}</tbody></table></div><button data-add="${arr}">＋ ${add}</button>`;

  /* register 2adf7062 c25: trip point = accepted harm / harm if every value were wrong, per CDE (method c016e64e) */
  function tripText() { const cs = (S.down.cdes || []).filter(c => c && (c.ref || c.name)); if (!cs.length) return 'Add a CDE to see its trip point. A CDE gets a trip point only once your use case has its own decision table that answers its question.';
    return 'Trip points: ' + cs.map(c => { const a = parseFloat(c.acceptedHarm), h = parseFloat(c.harmAll), nm = c.name || c.ref;
      return esc(nm) + ' ' + (isFinite(a) && isFinite(h) ? (h > 0 ? (Math.round(a / h * 1000) / 10) + '% unfit' : 'none (a wrong value never changes the decision)') : 'not measured yet (enter both harms)') }).join(' · ') +
      '. Above its trip point a CDE is unfit for the decision: its failing records are stopped before the model, and only fixing the causes makes it fit.' }
  function body(n) {
    switch (n) {
      case 1: return `<div class="orow">${inp('uc.name', 'Use case name', 'e.g. Detect safety risk and coach drivers')}${inp('uc.owner', 'Decision owner (role)', 'e.g. Fleet safety manager')}</div>${area('uc.decision', 'The decision, as a question', 'Which …, and who …?')}`;
      case 2: return `<div class="orow">${sel('up.stakeholder', 'Stakeholder who must feel the change', 'Stakeholders', 'New stakeholder (name it)')}${inp('up.stakeholderName', 'or a new stakeholder', 'e.g. Workshop supervisors')}</div>
        ${area('up.vp', 'What you promise them, in their words', 'I get …')}
        <div class="orow">${sel('up.outcome', 'Outcome that proves it', 'Outcomes', 'New outcome (name it)')}${inp('up.outcomeName', 'or a new outcome', '')}${sel('up.stage', 'Value stage', 'Value stages')}</div>
        <h4>KPIs (two or three; the first is the outcome KPI)</h4>${rows('up.kpis', [['name', 'KPI', '', 'e.g. Trips without a safety event'], ['unit', 'Unit', '', '%'], ['baseline', 'Baseline', 'n'], ['target', 'Target', 'n'], ['dir', 'Better is', 'dir'], ['owner', 'Named owner', '', 'e.g. T. Mokoena'], ['acc', 'Accepted', 'bool']], 'Add a KPI')}<p class="msg">Name a person for each KPI, not only a role, and tick Accepted once they have agreed to own it. The operating model test needs 3 of 4 KPIs with an owner who accepted.</p>`;
      case 3: return `<div class="orow">${sel('up.capability', 'Capability that must improve', 'Capabilities')}${sel('kits.process', 'Process from the kit', 'Processes', 'None from the kit')}${sel('kits.decisionTable', 'Decision table from the kit', 'Decisions', 'None from the kit')}</div>
        ${inp('up.process', 'Your process name (as your organisation calls it)', 'e.g. Coach drivers on safety risk')}<p class="msg">All three start as <span class="st r">Reference</span>. Rename them in step 4 and get them confirmed in step 5.</p>`;
      case 4: { const ids = [get('up.capability'), get('kits.process'), get('kits.decisionTable')].filter(Boolean);
        if (!ids.length) return '<p class="msg">Pick from the kits in step 3 first.</p>';
        const E = Object.fromEntries((D ? [...D.elements, ...(D.library || [])] : []).map(e => [e.id, e]));
        return `<div class="scroll"><table class="otab"><thead><tr><th>From the kit</th><th>Your name for it</th><th>Why</th><th>Status</th></tr></thead><tbody>${ids.map(id => { const i = adIx(id);
          return `<tr><td><b>${esc(id)}</b> ${esc((E[id] || {}).name || '')}</td><td><input data-p="kits.adapted.${i}.newName" value="${esc(get('kits.adapted.' + i + '.newName'))}"></td><td><input data-p="kits.adapted.${i}.note" value="${esc(get('kits.adapted.' + i + '.note'))}"></td><td>${get('kits.adapted.' + i + '.newName') ? '<span class="st a">Adapted</span>' : '<span class="st r">Reference</span>'}</td></tr>` }).join('')}</tbody></table></div>` }
      case 5: return `<div class="orow">${inp('confirm.by', 'Confirmed by (name and role)', '')}${inp('confirm.on', 'On', '', 'date')}</div>
        <h4>Roles that must run it (skill 1 to 5)</h4>${rows('confirm.roles', [['role', 'Role', '', 'e.g. Driver coach'], ['required', 'Needs', 'n'], ['current', 'Has today', 'n']], 'Add a role')}
        <h4>Value case (rand)</h4><div class="orow">${inp('confirm.value.note', 'The benefit, in a sentence', 'e.g. Fewer collisions and claims')}${inp('confirm.value.benefit', 'Annual benefit at full adoption', '2400000')}${inp('confirm.value.build', 'Build cost (Year 0)', '950000')}${inp('confirm.value.run', 'Run cost a year', '420000')}</div>
        <h4>Step 12: check the value case (after the finance module)</h4><div class="orow">${inp('finance.unit', 'Cost of one unit of work', 'e.g. R165 per coaching session')}${inp('finance.cashablePct', 'Share of the benefit that is cashable (%)', '30')}</div>${area('finance.downside', 'The downside scenario, and what it does to the case', 'Adoption 0.85 and a 6-month delay: …')}`;
      case 6: return `<h4>Data products your decision needs</h4>${chk('down.dataProducts', 'Data products')}${inp('down.dataProductsNew', 'New data products (comma separated)', '')}
        <h4>Data domains</h4>${chk('down.domains', 'Data domains')}<h4>Platform services</h4>${chk('down.platform', 'Platform services')}
        <h4>Is the data fit for the decision?</h4>${area('down.harm', 'The harm: what a wrong value makes the decision do', 'e.g. The AI alone closes an alert that was critical')}
        <h4>Critical data elements: a quality rule and its pass threshold, then the harm that sets the trip point</h4>${rows('down.cdes', [['ref', 'CDE', 'cde'], ['name', 'Name, if new', '', ''], ['rule', 'Quality rule', '', 'e.g. Every event carries a valid driver ID'], ['threshold', 'Pass threshold %', 'n'], ['acceptedHarm', 'Accepted harm (% of decisions)', 'n', '1'], ['harmAll', 'Harm if every value were wrong (% of decisions)', 'n', '40']], 'Add a CDE')}
        <p class="msg otrip">${tripText()}</p>
        <h4>Controls (at least one human-in-the-loop)</h4>${rows('down.controls', [['text', 'Control', '', 'A coach reviews every flag before …'], ['hitl', 'Human in the loop', 'bool'], ['gate', 'Gate', '', 'G5']], 'Add a control')}`;
      case 7: return `<h4>Evaluation requirements, from your claims and risks</h4>${rows('eval.reqs', [['text', 'Requirement', '', 'Flagged drivers are correct in at least 85% of reviewed cases'], ['threshold', 'Threshold', 'n']], 'Add a requirement')}
        <div class="orow"><label>Your verdict<select data-p="eval.verdict">${['', 'Not yet evaluated', 'Restricted pilot: a person decides every case', 'Good enough to recommend; a person decides', 'Good enough to decide within its rights', 'Reject: do not run'].map(v => `<option${get('eval.verdict') === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>${inp('eval.alonePct', 'Share of cases the AI decides alone (%)', '0')}</div>${area('eval.humanOnly', 'What always stays a human decision', '')}
        <h4>AI technique (one or more; it decides the evaluation suite and the dashboard's By AI technique group)</h4><div class="ochips">${TECH.map(([id, n]) => `<label class="ochip"><input type="checkbox" data-arr="eval.techniques" value="${id}"${(get('eval.techniques') || []).includes(id) ? ' checked' : ''}> ${id} · ${esc(n)}</label>`).join('')}</div>${(get('eval.techniques') || []).length ? '' : '<p class="msg">Pick your technique: until you do, the generator files your use case under lighthouse 1\'s technique (classification and risk scoring).</p>'}${inp('eval.technique', 'Your technique in one line', 'e.g. Gradient-boosted classifier that scores each repair for bay type')}`;
      case 8: return `<div class="orow">${inp('evidence.dataset', 'Evaluation dataset', 'Golden set of reviewed cases')}${inp('evidence.size', 'Size (cases)', '400')}${inp('evidence.acceptedBy', 'Who accepted the risk, at which gate', '')}</div>${area('evidence.incident', 'How an incident becomes a regression case', '')}`;
      case 9: return `<div class="orow"><label>Could an agent orchestrate the process end to end?<select data-p="agents.could">${['', 'No, not yet', 'Yes, once the parts are stable', 'Yes, now'].map(v => `<option${get('agents.could') === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>${inp('agents.reusesText', 'Use cases it would reuse', 'e.g. Alert triage')}</div>${area('agents.stableFirst', 'What must be stable first', '')}`;
      case 10: { const r = reuse(); return `<p>${r.reused.length} of your ${r.reused.length + r.new.length} picked elements already exist in the reference thread; ${r.new.length} are new.</p>
        <div class="orow"><div><h4>Reused</h4><p class="msg">${esc(r.reused.join(', ') || 'none yet')}</p></div><div><h4>New</h4><p class="msg">${esc(r.new.join(', ') || 'none yet')}</p></div></div>${area('reuse.replaced', 'Which new element did you replace with one that already exists, and why?', '')}` }
      case 11: return `<p class="msg">Your trainer gives you the cohort repository and its token on Day 3. Without them, ask for the training dataset file and choose it below.</p>
        <div class="orow"><label>Scenario<select id="oScen">${Object.entries(window.OwnGen ? OwnGen.SCENARIOS : {}).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
        <label>Training dataset<select id="oSrc"><option value="gh">From the cohort repository</option><option value="file">From a file I choose</option></select></label><label id="oFileL" hidden>Dataset file<input type="file" id="oFile" accept=".json,application/json"></label></div>
        <div class="oacts"><button class="pri" id="oGen">Generate my dashboard data</button><button id="oDl" disabled>Download my dashboard data</button></div><p class="msg" id="oGenMsg" aria-live="polite"></p>
        <div class="gap" id="oHow" hidden><b>Open it in the dashboard:</b> go to the course page, Day 3, and open the value realisation dashboard. Use <b>Connection</b> with your folder <code id="oFolder"></code> in the cohort repository, or <b>Open local JSON</b> with the file you downloaded. Choose your use case <b id="oUC"></b> at the top.</div>`;
    }
  }
  function adIx(id) { S.kits.adapted = S.kits.adapted || []; let i = S.kits.adapted.findIndex(a => a.id === id); if (i < 0) { S.kits.adapted.push({ id }); i = S.kits.adapted.length - 1 } return i }
  function reuse() { const ref = new Set(D ? D.elements.map(e => e.id) : []); const picked = [get('up.stakeholder'), get('up.outcome'), get('up.stage'), get('up.capability'), ...(S.down.dataProducts || []), ...(S.down.domains || []), ...(S.down.platform || []), ...(S.down.cdes || []).map(c => c.ref)].filter(Boolean);
    const extra = [S.up.stakeholderName, S.up.outcomeName, S.up.process, ...(String(S.down.dataProductsNew || '').split(',').map(x => x.trim())), ...(S.down.cdes || []).filter(c => !c.ref && c.name).map(c => c.name)].filter(Boolean);
    const u = [...new Set(picked)]; return { reused: u.filter(x => ref.has(x)), new: [...u.filter(x => !ref.has(x)), ...extra] } }
  const done = n => { const g = p => String(get(p) || '').trim(); switch (n) {
    case 1: return g('uc.name') && g('uc.decision') && g('uc.owner'); case 2: return (g('up.stakeholder') || g('up.stakeholderName')) && g('up.vp') && g('up.stage') && (S.up.kpis || []).filter(k => k.name && k.baseline !== undefined && k.baseline !== '' && k.target !== undefined && k.target !== '').length >= 2;
    case 3: return g('up.capability') && g('up.process'); case 4: return (S.kits.adapted || []).some(a => a.newName); case 5: return g('confirm.by') && (S.confirm.roles || []).filter(r => r.role).length >= 2 && g('confirm.value.benefit') && g('confirm.value.build');
    case 6: return ((S.down.dataProducts || []).length || g('down.dataProductsNew')) && (S.down.cdes || []).filter(c => (c.ref || c.name) && c.threshold).length >= 1 && (S.down.controls || []).some(c => c.text && c.hitl);
    case 7: return (S.eval.reqs || []).filter(r => r.text && r.threshold).length >= 2 && g('eval.verdict') && g('eval.alonePct') !== '' && (S.eval.techniques || []).length > 0; case 8: return g('evidence.dataset') && g('evidence.acceptedBy');
    case 9: return g('agents.could') && g('agents.stableFirst'); case 10: return g('reuse.replaced'); case 11: return !!S.generated } };

  let OPEN = +(sessionStorage.getItem('pp.own.open') || 1);
  function render() {
    const nd = STEPS.filter(s => done(s.n)).length;
    root.innerHTML = `<h2>Your own use case: the capstone, step by step</h2>
      <p class="tx">Use the same ten method steps on a use case from your own work. Each step matches a capstone step in the course: after the module and its quiz, come back here and fill in that step. Do not reuse lighthouse 1; it is the teaching example. Everything here is saved in this browser as you type.</p>
      <div class="orow"><label>Your name<input data-p="who" value="${esc(S.who)}" placeholder="Name and surname"></label><div class="oprog"><b>${nd} of ${STEPS.length}</b> steps complete<div class="bar"><i class="p" style="width:${nd / STEPS.length * 100}%"></i></div></div></div>
      <details class="conn" id="oConn"${S._ghOpen ? ' open' : ''}><summary>Cohort repository: save your use case to your folder</summary>
        <div class="row"><label>Owner<input id="oO"></label><label>Cohort repository<input id="oR"></label><label>Token (from your trainer)<input id="oT" type="password" autocomplete="off"></label></div>
        <div class="oacts"><button id="oSave">Save to my folder</button><button id="oOpenGh">Open my folder's copy</button><button id="oDlUc">Download my use case (JSON)</button><label class="obtn">Open a use case file<input type="file" id="oUp" accept=".json,application/json" hidden></label><button id="oReset">Start again</button></div>
        <p class="msg" id="oMsg" aria-live="polite">${S.savedAt ? 'Saved in this browser ' + new Date(S.savedAt).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not saved yet.'}</p></details>
      ${STEPS.map(s => `<details class="ostep${done(s.n) ? ' ok' : ''}" data-step="${s.n}"${OPEN === s.n ? ' open' : ''}><summary><span class="onum">${s.n <= 10 ? s.n : '★'}</span><span><b>${esc(s.t)}</b><small>Capstone step${s.cap.length > 1 ? 's' : ''} ${s.cap.join(', ')}${s.n <= 10 ? ' · method step ' + s.n : ''}</small></span><span class="ost">${done(s.n) ? '✓ complete' : 'to do'}</span></summary>
        <p class="msg">${esc(s.h)}</p>${OPEN === s.n ? body(s.n) : ''}</details>`).join('')}`;
    const g = (() => { try { return JSON.parse(localStorage.getItem(GK) || '{}') } catch (_) { return {} } })();
    $('#oO').value = g.owner || 'modelwaresystems-dama'; $('#oR').value = g.repo || 'golden-thread-course-cohort-01'; $('#oT').value = g.tok || '';
    if (OPEN === 11) wireGen();
  }
  const save = () => { S.savedAt = new Date().toISOString(); S.playbookVersion = VER; try { localStorage.setItem(KEY, JSON.stringify(S)) } catch (_) { } const m = $('#oMsg'); if (m) m.textContent = 'Saved in this browser ' + new Date().toLocaleTimeString('en-ZA', { timeStyle: 'short' }) };
  root.addEventListener('input', e => { const t = e.target; if (t.dataset.p) { set(t.dataset.p, t.value); save(); refreshHead() } else if (t.dataset.pb) { set(t.dataset.pb, t.checked); save(); refreshHead() }
    else if (t.dataset.arr) { const a = new Set(get(t.dataset.arr) || []); t.checked ? a.add(t.value) : a.delete(t.value); set(t.dataset.arr, [...a]); save(); refreshHead() }
    else if (['oO', 'oR', 'oT'].includes(t.id)) { localStorage.setItem(GK, JSON.stringify({ owner: $('#oO').value.trim(), repo: $('#oR').value.trim(), tok: $('#oT').value.trim() })) } });
  root.addEventListener('change', e => { const t = e.target; if (t.tagName === 'SELECT' && t.dataset.p) { set(t.dataset.p, t.value); save(); if (t.closest('.ostep[data-step="3"]')) render(); else refreshHead() } });
  function refreshHead() { const ot = root.querySelector('.otrip'); if (ot) ot.innerHTML = tripText(); const nd = STEPS.filter(s => done(s.n)).length; const p = root.querySelector('.oprog'); if (p) p.innerHTML = `<b>${nd} of ${STEPS.length}</b> steps complete<div class="bar"><i class="p" style="width:${nd / STEPS.length * 100}%"></i></div>`;
    root.querySelectorAll('.ostep').forEach(d => { const ok = !!done(+d.dataset.step); d.classList.toggle('ok', ok); d.querySelector('.ost').textContent = ok ? '✓ complete' : 'to do' }) }
  root.addEventListener('toggle', e => { const d = e.target; if (!d.classList || !d.classList.contains('ostep') || !d.open) return; const n = +d.dataset.step; if (OPEN === n) return; OPEN = n; sessionStorage.setItem('pp.own.open', n); render(); root.querySelector(`.ostep[data-step="${n}"]`).scrollIntoView({ block: 'nearest' }) }, true);
  root.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.add) { const a = get(b.dataset.add) || []; a.push(b.dataset.add === 'down.controls' ? { hitl: true } : {}); set(b.dataset.add, a); save(); render(); return }
    if (b.dataset.del) { const ks = b.dataset.del.split('.'), i = +ks.pop(), a = get(ks.join('.')); a.splice(i, 1); save(); render(); return }
    if (b.id === 'oDlUc') { dl(JSON.stringify(S, null, 1), 'my-use-case-' + (slug(S.who) || 'participant') + '.json'); return }
    if (b.id === 'oReset') { if (prompt('Type START AGAIN to clear your use case in this browser') === 'START AGAIN') { S = fresh(); save(); render() } return }
    if (b.id === 'oSave') { await ghSave(); return } if (b.id === 'oOpenGh') { await ghOpen(); return } });
  root.addEventListener('change', e => { if (e.target.id !== 'oUp') return; const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { const o = JSON.parse(r.result); if (o.schema !== SCHEMA) throw new Error('not a Playbook use case file'); S = Object.assign(fresh(), o); save(); render(); $('#oMsg').textContent = 'Opened ' + f.name } catch (x) { $('#oMsg').textContent = 'Could not open: ' + x.message } }; r.readAsText(f) });
  const slug = v => (v || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const dl = (txt, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove() };
  const b64 = t => { const u = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s) };
  const unb64 = t => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), c => c.charCodeAt(0)));
  function ghc() { const o = $('#oO').value.trim(), r = $('#oR').value.trim(), t = $('#oT').value.trim(); if (!o || !r || !t) throw new Error('Fill in the owner, the cohort repository and the token from your trainer.'); return { o, r, t } }
  async function gh(path, opt = {}, raw) { const c = ghc(); const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(c.o)}/${encodeURIComponent(c.r)}/contents/${path}`, { ...opt, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + c.t, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } });
    if (res.status === 404) return null; if (!res.ok) throw new Error(res.status === 401 ? 'The token was refused. Check it with your trainer.' : res.status === 403 ? 'The token cannot write to this repository.' : 'GitHub answered ' + res.status); return raw ? res.text() : res.json() }
  async function put(path, text, msg) { const old = await gh(path); return gh(path, { method: 'PUT', body: JSON.stringify({ message: msg, content: b64(text), ...(old && old.sha ? { sha: old.sha } : {}) }) }) }
  const folder = () => 'participants/' + slug(S.who);
  async function ghSave() { const m = $('#oMsg'); if (!slug(S.who)) { m.textContent = 'Type your name at the top first.'; return } m.textContent = 'Saving to ' + folder() + '…';
    try { save(); await put(folder() + '/usecase.json', JSON.stringify(S, null, 1), 'Use case: ' + S.who + ' (' + (S.uc.name || 'untitled') + ')'); m.textContent = 'Saved to ' + folder() + '/usecase.json at ' + new Date().toLocaleTimeString('en-ZA', { timeStyle: 'short' }) } catch (x) { m.textContent = x.message } }
  async function ghOpen() { const m = $('#oMsg'); if (!slug(S.who)) { m.textContent = 'Type your name at the top first.'; return } try { const t = await gh(folder() + '/usecase.json', {}, true); if (!t) { m.textContent = 'Nothing saved in ' + folder() + ' yet.'; return } S = Object.assign(fresh(), JSON.parse(t)); save(); render(); $('#oMsg').textContent = 'Opened ' + folder() + '/usecase.json' } catch (x) { m.textContent = x.message } }

  /* -------- Day 3: generate -------- */
  function toGen() { const o = JSON.parse(JSON.stringify(S)); o.down.dataProductsNew = String(S.down.dataProductsNew || '').split(',').map(x => x.trim()).filter(Boolean);
    o.agents.reuses = String(S.agents.reusesText || '').split(',').map(x => x.trim()).filter(Boolean); return o }
  function wireGen() { const src = $('#oSrc'), fl = $('#oFileL'); src.onchange = () => { fl.hidden = src.value !== 'file' };
    $('#oFile').onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); $('#oGenMsg').textContent = 'Reading ' + f.name + '…'; r.onload = () => { try { BASE = JSON.parse(r.result); $('#oGenMsg').textContent = 'Training dataset ' + ((BASE.meta || {}).dataVersion || '') + ' ready.' } catch (x) { $('#oGenMsg').textContent = 'That file is not a dataset: ' + x.message } }; r.readAsText(f) };
    $('#oDl').onclick = () => { if (OUT) dl(JSON.stringify(OUT.data), 'golden_thread.json') };
    $('#oGen').onclick = async () => { const m = $('#oGenMsg');
      const miss = STEPS.filter(s => s.n <= 7 && !done(s.n)).map(s => s.n); if (miss.length) { m.textContent = 'Finish method step' + (miss.length > 1 ? 's ' : ' ') + miss.join(', ') + ' first: the generator needs your decision, KPIs, value case, data, controls and evaluation.'; return }
      if (!window.OwnGen) { m.textContent = 'The generator did not load. Reload the page.'; return }
      try { if (src.value === 'gh') { m.textContent = 'Reading the training dataset from the cohort repository…'; const t = await gh('dataset/golden_thread.json', {}, true); if (!t) throw new Error('The cohort repository has no dataset/golden_thread.json. Ask your trainer.'); BASE = JSON.parse(t) }
        if (!BASE) throw new Error('Choose the training dataset file first.');
        m.textContent = 'Generating…'; await new Promise(r => setTimeout(r, 30));
        OUT = OwnGen.generate(BASE, toGen(), { scenario: $('#oScen').value }); S.generated = { at: new Date().toISOString(), useCase: OUT.useCase, scenario: OUT.scenario }; save();
        $('#oDl').disabled = false; $('#oUC').textContent = OUT.useCase + ' ' + (S.uc.name || ''); $('#oFolder').textContent = folder(); $('#oHow').hidden = false;
        let where = ''; if (src.value === 'gh' && slug(S.who)) { m.textContent = 'Saving to ' + folder() + '…'; await put(folder() + '/golden_thread.json', JSON.stringify(OUT.data), 'Dashboard data: ' + S.who + ' (' + OUT.useCase + ', ' + OUT.scenario + ')'); await put(folder() + '/usecase.json', JSON.stringify(S, null, 1), 'Use case: ' + S.who); where = ' Saved to ' + folder() + '/golden_thread.json.' }
        dl(JSON.stringify(OUT.data), 'golden_thread.json');
        m.textContent = 'Done: your use case is ' + OUT.useCase + ', scenario "' + OUT.scenario + '", ' + Object.values(OUT.counts).reduce((a, b) => a + b, 0) + ' records and ' + OUT.links + ' links added.' + where + ' A copy was downloaded.'; refreshHead()
      } catch (x) { m.textContent = 'Not generated: ' + x.message } } }

  fetch('data/lighthouses.json?v=' + VER, { cache: 'no-cache' }).then(r => r.json()).then(d => { D = d; render() }).catch(() => render());
  render();
  if (location.hash === '#own') setTimeout(() => root.scrollIntoView(), 50);
})();
