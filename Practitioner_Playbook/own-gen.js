/* Practitioner Playbook: "Generate my dashboard data" (register 2adf7062 c21).
   Adds a participant's own use case to the anonymised training dataset, so it can be opened in the
   value realisation dashboard. The structure is copied from the teaching lighthouse (lighthouse 1),
   so every tab has the same kind of records; the participant's own words and numbers replace the
   names, KPIs, targets, value case, controls, CDEs, evaluation and decision rights.
   Runs in the browser (window.OwnGen) and in node (module.exports) so it can be tested.
   Everything it writes is synthetic and marked dataClass GENERATED. */
(function (root) {
  const GEN_VERSION = '1.5.0';
  const TEMPLATE = 'U04';
  const MONTHS = (() => { const a = []; for (let y = 2025; y <= 2026; y++) for (let m = 1; m <= 12; m++) a.push(y + '-' + String(m).padStart(2, '0')); return a })();
  /* types whose records belong to one use case and are copied for the participant's */
  const OWN_TYPES = ['AIUseCase', 'BusinessDecision', 'BusinessProcess', 'AIModel', 'Control', 'ControlAssessment', 'Risk', 'RemediationAction',
    'DecisionRightsPolicy', 'Initiative', 'KPIDefinition', 'KPITarget', 'KPIObservation', 'BenefitCommitment', 'BenefitObservation', 'BenefitAttribution',
    'BenefitEvidence', 'BenefitTrendPoint', 'InitiativeCost', 'GateAssessment', 'ReadinessAssessment', 'ReadinessEvidence', 'AccountabilityAssignment',
    'SkillAssessment', 'EvidenceArtifact', 'UseCaseProcessMap', 'ProcessModel', 'DecisionTable', 'FinancialPeriod', 'RuntimeConsumption',
    'FundingCondition', 'FundingRisk', 'PolicyCheck', 'DriftReading', 'AIEvalRequirement', 'AIEvalRun', 'EvalSpecification', 'EvalGateDecision', 'AgentExecution', 'CostAllocation', 'CostItem', 'CloudResource', 'AllocationRule'];
  const PARENT_FIELDS = ['kpi', 'benefit', 'initiative', 'control', 'requirement', 'observation', 'component', 'costItem'];
  /* shared records that list use cases: the new one is added beside the template, except where the participant chose */
  const NO_LIST_COPY = new Set(['Stakeholder', 'ValueProposition', 'AIUseCase', 'BusinessCapability', 'StakeholderJourney', 'DQRemediationCase', 'DQCascade', 'MetadataQualityCheck']);
  const SKIP_VERBS = new Set(['orchestrates', 'reopens']);
  const SCENARIOS = {
    track: 'On track: the KPIs move towards target and benefits start to show',
    stuck: 'Benefit stuck: the KPIs stay near baseline and no benefit is realised',
    control: 'Control failed: a blocking control is assessed Not effective',
    eval: 'AI beyond its verdict: the model is live, key evaluations fail, and the AI still decides alone'
  };

  function rng(seedStr) { let h = 1779033703 ^ seedStr.length; for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19 }
    let a = h >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
  const r1 = x => Math.round(x * 10) / 10, r0 = x => Math.round(x);
  const num = (x, d) => { const n = parseFloat(String(x ?? '').replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : d };
  const clone = o => JSON.parse(JSON.stringify(o));

  function nextUC(ids) { let n = 27; while (ids.has('U' + n)) n++; return 'U' + n }

  function generate(base, own, opt) {
    opt = opt || {};
    const scen = SCENARIOS[opt.scenario] ? opt.scenario : 'track';
    const d = clone(base), E = d.baseline.entities, L = d.baseline.links;
    const T = TEMPLATE, all = new Set(); Object.values(E).forEach(v => v.forEach(e => all.add(e.id)));
    if (!E.AIUseCase || !E.AIUseCase.some(u => u.id === T)) throw new Error('This dataset has no ' + T + ' to copy the structure from.');
    const N = nextUC(all), nn = N.slice(1);
    const R = rng((own.who || '') + '|' + (own.uc && own.uc.name || '') + '|' + scen);
    const noise = s => (R() * 2 - 1) * s;

    /* 1. the template's own records */
    const owned = new Set([T]), byType = {};
    let grew = true;
    while (grew) { grew = false;
      for (const t of OWN_TYPES) for (const e of (E[t] || [])) { if (owned.has(e.id)) continue;
        const hit = e.useCase === T || (t === 'AIUseCase' ? false : PARENT_FIELDS.some(f => typeof e[f] === 'string' && owned.has(e[f])));
        if (hit && t === 'CostAllocation' && !owned.has(e.component)) continue;
        if (hit) { owned.add(e.id); grew = true } } }
    const typeOf = {}; Object.entries(E).forEach(([t, v]) => v.forEach(e => { typeOf[e.id] = t }));
    /* 2. new ids */
    const MAP = {};
    owned.forEach(id => { let x = id.replace(/\bU04\b/g, N).replace(/U04(?=[-_.])/g, N).replace(/\b([KB])04-(\d\d)\b/g, '$1' + nn + '-$2');
      if (x === id) x = id.replace(/^([A-Z]{1,3})04(?=-)/, '$1' + nn).replace(/^(DEC|RSK)-04$/, '$1-' + nn);
      if (x === id) x = id + '-' + N; if (all.has(x)) x = x + '-P'; MAP[id] = x });
    const remapStr = s => MAP[s] || s.replace(/\bU04\b/g, N).replace(/\b([KB])04-(\d\d)\b/g, '$1' + nn + '-$2').replace(/\bDEC-04\b/g, 'DEC-' + nn).replace(/U04(?=[-_.])/g, N);
    const walk = o => Array.isArray(o) ? o.map(walk) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k === T ? N : k, walk(v)])) : typeof o === 'string' ? remapStr(o) : o;
    const NEW = {};
    owned.forEach(id => { const t = typeOf[id]; const src = E[t].find(e => e.id === id); const c = walk(src); c.id = MAP[id];
      if ('dataClass' in c) c.dataClass = 'GENERATED'; (NEW[t] = NEW[t] || []).push(c) });
    const one = t => (NEW[t] || [])[0];
    const uc = one('AIUseCase'), dec = one('BusinessDecision'), prc = one('BusinessProcess'), mdl = one('AIModel'), ini = (NEW.Initiative || []).find(i => i.useCase === N);
    /* 3. shared records that list the template also list the new use case */
    Object.entries(E).forEach(([t, v]) => { if (NO_LIST_COPY.has(t)) return; v.forEach(e => { if (owned.has(e.id)) return;
      Object.keys(e).forEach(k => { if (Array.isArray(e[k]) && e[k].includes(T) && !e[k].includes(N)) e[k].push(N) }) }) });

    /* 4. the participant's thread */
    const P = own || {}, U = P.uc || {}, UP = P.up || {}, DN = P.down || {}, EV = P.eval || {}, CF = P.confirm || {}, VAL = CF.value || {};
    const newEnt = (t, id, fields) => { const tpl = (E[t] || [])[0] || {}; const o = { id }; Object.keys(tpl).forEach(k => { if (k === 'id') return; const v = tpl[k];
        o[k] = Array.isArray(v) ? [] : v && typeof v === 'object' ? {} : typeof v === 'number' ? v : typeof v === 'string' ? '' : v });
      Object.assign(o, fields, { dataClass: 'GENERATED' }); (E[t] = E[t] || []).push(o); all.add(id); typeOf[id] = t; return o };
    const LN = []; const link = (s, v, t) => LN.push({ id: 'REL-' + N + '-' + String(LN.length + 1).padStart(3, '0'), source: s, verb: v, target: t, validFrom: '2025-01-01', validTo: null, confidence: 'Draft', dataClass: 'GENERATED' });
    const pick = (t, ref, name, idNew) => { if (ref && all.has(ref) && typeOf[ref] === t) return ref; if (!name) return null; return newEnt(t, idNew, { name }).id };

    uc.name = U.name || 'My use case'; uc.modelled = true; uc.dataClass = 'GENERATED'; uc.participant = P.who || ''; uc.trainingNote = 'Added by the Practitioner Playbook (Your own use case). Synthetic.';
    if (U.decision) dec.name = U.decision; if (U.owner) dec.owner = U.owner;
    if (UP.process) prc.name = UP.process;
    if (ini) { ini.name = U.name ? U.name + ' (pilot)' : ini.name }
    const stk = pick('Stakeholder', UP.stakeholder, UP.stakeholderName, 'STK-' + N);
    if (stk) { uc.stakeholders = [stk]; const s = E.Stakeholder.find(x => x.id === stk); if (Array.isArray(s.useCases) && !s.useCases.includes(N)) s.useCases.push(N) }
    const out = pick('BusinessOutcome', UP.outcome, UP.outcomeName, 'OUT-' + N);
    const stage = UP.stage && typeOf[UP.stage] === 'ValueStage' ? UP.stage : (uc.stages || [])[0];
    uc.stages = stage ? [stage] : [];
    let vp = null; if (UP.vp) { vp = newEnt('ValueProposition', 'VP-' + N, { name: UP.vp, stakeholder: stk || '', useCases: [N], definition: UP.vp, definitionSource: 'Participant, in the stakeholder\'s words' });
      if (stk) link(stk, 'receives', vp.id); if (out) link(vp.id, 'contributes to', out) }
    if (out && UP.outcomeName && stage) { const vs = (E.ValueStage.find(s => s.id === stage) || {}).valueStream; if (vs) link(out, 'realized through', vs) }

    /* KPIs: the participant's own, with baseline, target and better direction */
    const kp = (UP.kpis || []).filter(k => k && k.name).slice(0, 4);
    const tK = (NEW.KPIDefinition || []).sort((a, b) => a.id < b.id ? -1 : 1);
    const drop = new Set();
    if (kp.length) tK.forEach((k, i) => { if (i >= kp.length) { drop.add(k.id); return }
      const p = kp[i], up = !/^(low|down|less|decrease)/i.test(p.dir || 'Higher');
      const b = num(p.baseline, 0), t = num(p.target, up ? b * 1.2 : b * 0.8);
      Object.assign(k, { name: p.name, unit: p.unit || k.unit, direction: up ? 'Higher' : 'Lower', definition: p.definition || p.name, formula: p.formula || 'Participant definition', previousName: undefined, participantKPI: true, ownerPerson: (p.owner || '').trim() || undefined, ownerAcceptance: (p.owner || '').trim() ? (p.acc ? 'Accepted' : 'Named, not accepted') : 'Role only' });
      const tg = (NEW.KPITarget || []).find(x => x.kpi === k.id); if (tg) Object.assign(tg, { baseline: b, target: t, targetBy: '2027-12' });
      const prog = (m, i2) => scen === 'stuck' ? 0.04 * (i2 / 23) : Math.max(0, Math.min(1, (i2 - 4) / 19)) * 0.85;
      const span = Math.abs(t - b) || Math.abs(b) * 0.1 || 1;
      (NEW.KPIObservation || []).filter(o => o.kpi === k.id).forEach(o => { const i2 = MONTHS.indexOf(o.period); if (i2 < 0) return;
        let v = b + (t - b) * prog(o.period, i2) + noise(span * 0.05); if (p.unit === '%' || /%/.test(k.unit || '')) v = Math.max(0, Math.min(100, v)); o.actual = r1(v) }) });
    /* v3.20.0 (operating model method OM5/OM6): the template's named people belong to its own use case; a participant names their own, so copied gate assignments keep the role only */
    (NEW.AccountabilityAssignment || []).forEach(a => { if (a.person || a.acceptance) { delete a.person; delete a.acceptance; a.note = 'Role only: name the person at your own gate review' } });
    if (drop.size) { ['KPIDefinition', 'KPITarget', 'KPIObservation'].forEach(t => { NEW[t] = (NEW[t] || []).filter(x => !drop.has(x.id) && !drop.has(x.kpi)) }) }
    if (kp.length) uc.principalKPI = kp.map(k => k.name).join('; ');

    /* value case: annual benefit at full adoption, build cost (Year 0), run cost (a year) */
    const ic0 = d.reference && d.reference.costModel && d.reference.costModel.investmentCases && d.reference.costModel.investmentCases[T];
    const tplAnnual = ic0 && ic0.benefits ? 12 * ((ic0.benefits.alertsPerMonth || 0) * (ic0.benefits.minutesSaved || 0) / 60 * (ic0.benefits.labourRatePerHour || 0) * (ic0.benefits.labourRealisationPct || 0) / 100 + (ic0.benefits.dispatchesPerMonth || 0) * (ic0.benefits.costPerDispatch || 0) * (ic0.benefits.dispatchReductionPct || 0) / 100) : 0;
    const tplBuild = ic0 ? (ic0.year0 || []).reduce((s, x) => s + x[1], 0) : 0, tplRun = ic0 ? (ic0.opex || []).reduce((s, x) => s + (x.byYear || [0])[0], 0) : 0;
    const fb = num(VAL.benefit, 0) > 0 && tplAnnual ? num(VAL.benefit, 0) / tplAnnual : 1;
    const fc = num(VAL.build, 0) > 0 && tplBuild ? num(VAL.build, 0) / tplBuild : 1;
    const fr = num(VAL.run, 0) > 0 && tplRun ? num(VAL.run, 0) / tplRun : 1;
    const scaleZAR = (o, f) => { Object.keys(o).forEach(k => { if (typeof o[k] === 'number' && /ZAR$/.test(k)) o[k] = r0(o[k] * f) }) };
    (NEW.BenefitCommitment || []).forEach(b => { if (b.forecastByMonth) Object.keys(b.forecastByMonth).forEach(m => { b.forecastByMonth[m] = Math.round(b.forecastByMonth[m] * fb * 100) / 100 }) });
    ['BenefitObservation', 'BenefitTrendPoint'].forEach(t => (NEW[t] || []).forEach(o => { scaleZAR(o, fb); if (scen === 'stuck') { if ('realisedZAR' in o) o.realisedZAR = 0; if ('claimableZAR' in o) o.claimableZAR = 0; if ('verifiedFraction' in o) o.verifiedFraction = 0 } }));
    if (scen === 'stuck') (NEW.BenefitCommitment || []).forEach(b => { b.actualStatus = 'Not realised'; if (b.status === 'Validated') b.status = 'Committed' });
    (NEW.InitiativeCost || []).forEach(c => scaleZAR(c, fc));
    (NEW.FinancialPeriod || []).forEach(c => scaleZAR(c, fc));
    (NEW.CostItem || []).forEach(c => scaleZAR(c, c.costType === 'Run' ? fr : fc));
    if (ic0) { const ic = walk(ic0); ic.useCase = N; ic.decision = dec.id; ic.title = uc.name + ' (participant value case, synthetic)'; ic.source = 'Practitioner Playbook, Your own use case (' + (P.who || 'participant') + ')';
      ic.year0 = (ic.year0 || []).map(x => [x[0], r0(x[1] * fc)]); (ic.opex || []).forEach(x => { x.byYear = (x.byYear || []).map(v => r0(v * fr)) });
      if (ic.benefits) { ic.benefits.alertsPerMonth = r0((ic.benefits.alertsPerMonth || 0) * fb); ic.benefits.dispatchesPerMonth = r0((ic.benefits.dispatchesPerMonth || 0) * fb) }
      if (scen === 'stuck' && ic.benefits) ic.benefits.adoptionByYear = (ic.benefits.adoptionByYear || []).map(a => Math.round(a * 0.3));
      ic.participantInputs = { annualBenefitAtFullAdoption: num(VAL.benefit, null), build: num(VAL.build, null), runPerYear: num(VAL.run, null) };
      const cm = d.reference.costModel; cm.investmentCases[N] = ic;
      if (cm.calibration && cm.calibration.useCases && cm.calibration.useCases[T]) cm.calibration.useCases[N] = walk(cm.calibration.useCases[T]);
      if (cm.drivers && cm.drivers.useCases && cm.drivers.useCases[T]) cm.drivers.useCases[N] = walk(cm.drivers.useCases[T]) }

    /* controls: the participant's, the first replaces the template's */
    const cs = (DN.controls || []).filter(c => c && (c.text || c.name));
    const tc = one('Control'), tca = (NEW.ControlAssessment || [])[0];
    cs.forEach((c, i) => { let ctl = tc, ca = tca;
      if (i > 0) { ctl = clone(tc); ctl.id = tc.id + '-' + (i + 1); NEW.Control.push(ctl); if (tca) { ca = clone(tca); ca.id = 'CAS-' + ctl.id; ca.control = ctl.id; NEW.ControlAssessment.push(ca) } link(ctl.id, 'assures', N) }
      ctl.requirement = c.text || c.name; ctl.humanInTheLoop = !!c.hitl; if (c.gate) ctl.gate = c.gate });
    if (tca) tca.result = scen === 'control' ? 'Not effective' : 'Effective';
    if (scen === 'control') { const ra = one('RemediationAction'); if (ra) { ra.name = 'Fix the failed control: ' + (tc.requirement || ''); ra.gap = 'Control not effective'; ra.status = 'Open' } }

    /* CDEs with a quality rule and threshold; new ones sit on the first data product the participant chose */
    const dps = (DN.dataProducts || []).filter(x => typeOf[x] === 'DataProduct');
    (Array.isArray(DN.dataProductsNew) ? DN.dataProductsNew : []).filter(Boolean).forEach((nm, i) => { const id = 'DPR-' + N + '-' + (i + 1);
      newEnt('DataProduct', id, { name: nm, purpose: 'Participant\'s data product (synthetic)', governanceStatus: 'Proposed', qualityScore: 70, availability: 99, consumers: 1, freshness: 'Daily' }); dps.push(id) });
    const fitIn = [];
    (DN.cdes || []).filter(c => c && (c.ref || c.name)).forEach((c, i) => { let id = c.ref && typeOf[c.ref] === 'CriticalDataElement' ? c.ref : null;
      if (!id) { id = 'CDE-' + N + '-' + (i + 1); newEnt('CriticalDataElement', id, { name: c.name, dataProduct: dps[0] || '', definition: c.definition || c.name, owningDomain: '' }) }
      const thr = num(c.threshold, 95), rid = 'DQR-' + N + '-' + (i + 1);
      newEnt('DataQualityRule', rid, { cde: id, name: c.rule || ('Quality of ' + (c.name || id)), dimension: c.dimension || 'Completeness', threshold: thr });
      MONTHS.forEach((m, j) => { const v = scen === 'control' && i === 0 ? thr - 6 + noise(2) : thr - 4 + Math.min(1, j / 12) * 6 + noise(1.2);
        newEnt('DataQualityResult', 'DQO-' + rid + '-' + m, { rule: rid, period: m, passRate: r1(Math.min(100, v)) }) });
      fitIn.push({ c, i, id, rid, thr }) });

    /* 5c. data fit for the decision (register 2adf7062 c25, method c016e64e): trip point = accepted harm / harm if every value were wrong,
       per CDE; unfit level = 100 - the rule's pass rate; nothing averaged or combined. No harm entered = Not measured yet for that CDE. */
    if (fitIn.length) {
      const RF = (d.reference.dataFit = d.reference.dataFit || {}), WARN = RF.warnMonths || 3, decId = dec ? dec.id : 'DEC-' + nn, fitIds = [], remIds = [];
      const res = rid => (E.DataQualityResult || []).filter(x => x.rule === rid).sort((a, b) => a.period < b.period ? -1 : 1).map(x => r1(100 - x.passRate));
      const rows = fitIn.map(({ c, id, rid, thr }) => {
        const u = res(rid), now = Math.max(0, u[u.length - 1]), six = u.slice(-7), tr = r1((six[six.length - 1] - six[0]) / 6), thU = r1(100 - thr);
        const acc = num(c.acceptedHarm, null), all = num(c.harmAll, null), has = acc != null && all != null;
        const trip = has && all > 0 ? r1(acc / all * 100) : null;
        let st, why, mtt = null;
        if (!has) { st = 'Not measured yet'; why = 'No harm estimate for this decision yet' }
        else if (all === 0) { st = 'No effect found'; why = 'A wrong value never changes the decision' }
        else if (now > trip) { st = 'Tripped'; why = 'Unfit level is above the trip point' }
        else if (tr > 0 && (trip - now) / tr <= WARN) { st = 'Warning'; mtt = r1((trip - now) / tr); why = 'Rising: reaches the trip point in about ' + mtt + ' months' }
        else { st = 'Fit'; why = 'Below its trip point' }
        const target = trip != null ? trip : thU, gap = r1(Math.max(0, now - target)), rem = r1(0.2 + Math.abs(noise(0.15))), nw = r1(Math.max(0, rem + tr)), net = r1(rem - nw);
        const row = { id: 'DDF-' + N + '-' + id, useCase: N, decisions: [decId], cde: id, decisionInputs: [], rule: rid, period: '2026-12', unfitPct: r1(now), fitPct: r1(100 - now), blankPct: null,
          harmIfAllWrongPct: has ? all : null, acceptedHarmPct: has ? acc : null, tripPointPct: trip, thresholdUnfitPct: thU, targetUnfitPct: target, state: st, stateReason: why,
          trendPointsPerMonth: tr, monthsToTrip: mtt, pastGatePct: st === 'Tripped' ? r1(trip * 0.5) : null, pastGateLimitPct: st === 'Tripped' ? trip : null, pastGateRule: st === 'Tripped' ? rid : null,
          causesRemovedPerMonth: rem, newCausesPerMonth: nw, netPerMonth: net, monthsToFit: gap === 0 ? 0 : net > 0 ? r1(gap / net) : null,
          basis: 'Unfit level = 100 - the rule pass rate.' + (has ? ' Trip point = accepted harm / harm if every value were wrong (participant estimate).' : ''), dataClass: 'GENERATED' };
        if (gap > 0) { const rcId = 'DQREM-' + N + '-' + (remIds.length + 1), recs = 900, stop = r0(recs * now / 100), fix = r0(stop * 0.92), open = r0(stop * 1.5);
          newEnt('DQRemediationCase', rcId, { name: 'Remediate ' + ((c.name || id)), cde: id, dataProduct: dps[0] || '', useCases: [N], fitRows: [row.id], trigger: N + ': ' + r1(now) + '% unfit against a ' + (trip != null ? 'trip point' : 'limit') + ' of ' + target + '%',
            steward: '', owner: '', openedOn: '2026-12-05', status: 'Open', recordsPerMonth: recs, recordsOf: N, recordsStoppedPerMonth: stop, recordsFixedPerMonth: fix, openRecords: open, monthsToClear: fix > stop ? r1(open / (fix - stop)) : null,
            unfitPct: r1(now), targetUnfitPct: target, gapPoints: gap, causesRemovedPerMonth: rem, newCausesPerMonth: nw, netPerMonth: net, monthsToFit: row.monthsToFit,
            estimate: 'Months to fit = gap / (causes removed - new causes). Months to clear = open records / (records fixed - records stopped).',
            route: ['Record stopped at the gate', 'Alert sent to a person, marked with the unfit value', 'Record sent to the data steward', 'Corrected record goes back through the gate', 'Cause fixed at the source'], basis: 'Synthetic remediation figures for the participant\'s use case', dataClass: 'GENERATED' });
          row.remediationCase = rcId; remIds.push(rcId) }
        fitIds.push(row.id); return row });
      rows.forEach(r => newEnt('DecisionDataFit', r.id, r));
      const un = rows.filter(r => r.state !== 'No effect found' && r.state !== 'Not measured yet').map(r => r.unfitPct), lo = un.length ? Math.max(...un) : 0, hi = Math.min(100, un.reduce((a, b) => a + b, 0)), al = num(EV.alonePct, 0);
      newEnt('DecisionDataGate', 'GATE-' + N, { useCase: N, period: '2026-12', recordsPerMonth: 900, rule: 'Stop the failing record only; the rest of the CDE keeps flowing', stoppedPctLow: r1(lo), stoppedPctHigh: r1(hi), designAlonePct: al,
        supportedAloneLowPct: r1(al * (1 - hi / 100)), supportedAloneHighPct: r1(al * (1 - lo / 100)), inputs: rows.map(r => r.cde), route: 'To a person, marked with the unfit value; the record goes to remediation',
        basis: 'Low: failures fall on different records. High: they fall on the same records. From the December pass rates', dataClass: 'GENERATED' });
      const accs = rows.map(r => r.acceptedHarmPct).filter(x => x != null);
      newEnt('DecisionQualitySpecification', 'DQS-' + N, { useCase: N, decision: decId, decisionTables: [], outcomeKPI: '', harm: DN.harm || 'Not stated yet', acceptedHarmPct: accs.length ? Math.min(...accs) : null,
        acceptedHarmText: accs.length ? 'Up to ' + Math.min(...accs) + '% of decisions, for each CDE' : 'Not estimated yet', modelNeeds: EV.technique || '', dataFit: fitIds, gate: 'GATE-' + N, approvedBy: P.who || 'Participant', approvedOn: '', basis: 'Participant estimate (Playbook step 6)', dataClass: 'GENERATED' });
      RF.scope = RF.scope || {}; RF.scope[N] = { scope: 'Decision inputs', text: 'Judged on the ' + rows.length + ' CDE' + (rows.length === 1 ? '' : 's') + ' its decision uses', measured: true };
    }

    /* evaluation: requirements with thresholds, the share of cases the AI decides alone */
    const reqs = (EV.reqs || []).filter(r => r && r.text);
    const aer = (NEW.AIEvalRequirement || []).sort((a, b) => a.id < b.id ? -1 : 1);
    reqs.slice(0, aer.length).forEach((r, i) => { aer[i].name = r.text; if (r.threshold !== '' && r.threshold != null) aer[i].threshold = num(r.threshold, aer[i].threshold); aer[i].participant = true });
    (NEW.AIEvalRun || []).forEach((run, i) => { const q = aer.find(a => a.id === run.requirement); if (!q) return; const ge = q.operator === '>=';
      const fail = scen === 'eval' && i % 2 === 0; const th = q.threshold || 1;
      run.observed = r1(fail ? (ge ? th * 0.6 : th * 1.6 + 1) : (ge ? th * 1.15 + 0.5 : Math.max(0, th * 0.7))); if (run.ci95) run.ci95 = [r1(run.observed * 0.9), r1(run.observed * 1.1)] });
    /* own-gen 1.4.0 (operating model card: daily use counts only once live): a generated model in Production is live, so its change readiness record says so */
    if (scen === 'eval' && mdl) (NEW.ReadinessEvidence || []).filter(r => r.dimension === 'Change readiness' && 'live' in r).forEach(r => { r.live = true; r.text = (r.trainedPct != null ? r.trainedPct + '% of affected users trained, ' : '') + (r.adoptionPct != null ? r.adoptionPct + '% using the AI output in their daily work' : 'live: daily use is measured') });
    /* own-gen 1.5.0 (OM7, readiness_rules.py): the matching scorecard row uses the live rule, the lower of trained % and daily use % */
    if (scen === 'eval' && mdl) { const re = (NEW.ReadinessEvidence || []).find(r => r.dimension === 'Change readiness' && r.live);
      (NEW.ReadinessAssessment || []).filter(a => a.dimension === 'Change readiness' && a.kind === 'scorecard').forEach(a => { if (!re) return; const lo = Math.min(re.trainedPct ?? 0, re.adoptionPct ?? 0);
        a.score = lo >= 80 ? 5 : lo >= 65 ? 4 : lo >= 50 ? 3 : lo >= 35 ? 2 : 1; a.evidence = [re.id + ' ' + re.text]; a.rule = 'Live: lower of trained % and daily use %: 80+ 5, 65 4, 50 3, 35 2, else 1' }) }
    if (scen === 'eval' && mdl) { mdl.deployment = 'Production';
      /* live traces: the AI closed most cases alone although its verdict does not allow it */
      (NEW.AgentExecution || []).filter(t => t.kind === 'Model trace').forEach((t, i) => { if (t.period < '2026-10') return;
        t.environment = 'Production (AI output acted on)'; if (i % 5) { t.decidedBy = 'AI alone'; t.policyMode = 'AI acts' } }) }
    const alone = Math.max(0, Math.min(100, num(EV.alonePct, null) ?? 50));
    const drp = one('DecisionRightsPolicy');
    if (drp) { const rest = 100 - alone; drp.straightThroughPct = r0(scen === 'eval' ? Math.max(alone, 80) : alone);
      const lo = drp.straightThroughPct / 100; if (drp.tiers && drp.tiers.length === 3) { drp.tiers[0].share = r1(lo * 100) / 100; drp.tiers[1].share = Math.round((1 - lo) * 0.65 * 100) / 100; drp.tiers[2].share = Math.round((1 - lo - drp.tiers[1].share) * 100) / 100 }
      drp.modeShares = { AI_ACTS: lo, HUMAN_CONFIRMS: drp.tiers ? drp.tiers[1].share : r1(rest * 0.65) / 100, HUMAN_DECIDES: drp.tiers ? drp.tiers[2].share : r1(rest * 0.35) / 100 };
      drp.participantVerdict = EV.verdict || ''; drp.humanOnlyRule = EV.humanOnly || drp.humanOnlyRule; delete drp.acuityShares; delete drp.alertMix }

    /* operating model: roles with the skill each needs and has */
    const roles = (CF.roles || []).filter(r => r && r.role);
    const ska = one('SkillAssessment');
    if (ska && roles.length) { const cov = roles.map(r => Math.min(1, num(r.current, 0) / Math.max(1, num(r.required, 1))));
      ska.rolesRequired = roles.length; ska.rolesAssessed = roles.length; ska.coveragePct = r0(100 * cov.reduce((a, b) => a + b, 0) / roles.length);
      const gaps = roles.filter(r => num(r.current, 0) < num(r.required, 0)).map(r => r.role); ska.gap = gaps.length ? 'Gaps: ' + gaps.join(', ') : 'No critical gap'; ska.roles = roles }

    /* shared components (platform, data products, projects): the new use case takes the template's share, and every
       use case's share of that component is scaled back so the shares still add up to 100% */
    const shared = (E.CostAllocation || []).filter(c => c.useCase === T && !owned.has(c.component));
    shared.forEach(c => { const nc = clone(c); nc.id = c.id.replace(/U04/g, N) + (c.id.includes('U04') ? '' : '-' + N); nc.useCase = N; nc.dataClass = 'GENERATED';
      (NEW.CostAllocation = NEW.CostAllocation || []).push(nc);
      const grp = E.CostAllocation.filter(x => x.component === c.component).concat([nc]); const sum = grp.reduce((a, x) => a + (x.share || 0), 0);
      if (sum > 1.0001) grp.forEach(x => { if (x.previousShare === undefined && x !== nc) x.previousShareBeforeParticipant = x.share; x.share = Math.round(x.share / sum * 10000) / 10000 });
      const rule = (E.AllocationRule || []).find(r => r.id === c.ruleId); if (rule && rule.weights && rule.weights[T] !== undefined && rule.weights[N] === undefined) rule.weights[N] = rule.weights[T] });
    if (CF.value && CF.value.note) { const b1 = one('BenefitCommitment'); if (b1) b1.name = CF.value.note }

    /* 5. links: copy the template's, then rewire the spine to the participant's picks */
    const keepL = L.filter(l => (owned.has(l.source) || owned.has(l.target)) && !SKIP_VERBS.has(l.verb));
    keepL.forEach(l => { const s = MAP[l.source] || l.source, t = MAP[l.target] || l.target;
      if (drop.has(s) || drop.has(t)) return;
      if (s === N && l.verb === 'consumes' && dps.length) return;
      if (l.verb === 'uses' && typeOf[l.target] === 'BusinessCapability' && UP.capability) return;
      if (l.verb === 'measures' && typeOf[l.target] === 'ValueStage') { link(s, l.verb, stage || t); return }
      link(s, l.verb, t) });
    dps.forEach(x => link(N, 'consumes', x));
    if (UP.capability && typeOf[UP.capability] === 'BusinessCapability') link(prc.id, 'uses', UP.capability);

    /* 5b. AI technique (register 2adf7062 c24): the participant's own families decide the dashboard's By AI technique category and the evaluation suite; with no pick it keeps lighthouse 1's */
    const fams = (EV.techniques || []).filter(f => /^ATF-0[1-8]$/.test(f));
    if (fams.length) { const pm = (NEW.UseCaseProcessMap || []).find(x => x.useCase === N);
      if (pm) { pm.techniqueFamilies = fams.slice(); const nm = fams.map(f => ((E.AITechniqueFamily || []).find(a => a.id === f) || { name: f }).name); pm.aiTechnique = EV.technique || nm.join(' plus '); pm.techniqueFrom = 'participant' }
      (E.AITechniqueFamily || []).forEach(a => { const l = (a.useCases || []).filter(u => u !== N); if (fams.includes(a.id)) l.push(N); a.useCases = l }) }
    /* 6. write */
    Object.entries(NEW).forEach(([t, v]) => { E[t] = (E[t] || []).concat(v) });
    LN.forEach(l => L.push(l));
    const m = d.meta; m.participant = { who: P.who || '', useCase: N, name: uc.name, scenario: scen, scenarioText: SCENARIOS[scen], generated: new Date().toISOString(), generator: 'Practitioner Playbook own-gen ' + GEN_VERSION, structureFrom: 'Lighthouse 1 (teaching example)' };
    m.dataVersion = (m.dataVersion || '') + '+own.' + N; m.note = (m.note ? m.note + ' ' : '') + 'Includes ' + (P.who || 'a participant') + '\'s own use case ' + N + ' (synthetic, scenario: ' + scen + ').';
    return { data: d, useCase: N, counts: Object.fromEntries(Object.entries(NEW).map(([t, v]) => [t, v.length])), links: LN.length, scenario: scen };
  }
  const api = { generate, SCENARIOS, GEN_VERSION, TEMPLATE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OwnGen = api;
})(typeof window !== 'undefined' ? window : globalThis);
