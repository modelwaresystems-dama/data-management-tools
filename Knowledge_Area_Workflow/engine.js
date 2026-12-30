/* Workflow rules. Used unchanged by the page and by the access-code worker.
   All names, questions and role wording come from the private configuration file, never from here. */
/* ENGINE-START */
const KAW = (() => {
  const TEXT = ["covers", "managesAssets", "why", "evergreen", "digitalPlatform", "whyClassification", "objection", "answer", "support"];
  const FIELDS = ["label", "classification", "introducedBy", ...TEXT];
  const CODES = ["P", "F", "I", "N"], CONFIDENCE = ["High", "Medium", "Low"];
  const fail = m => { throw new Error(m); };
  const str = (v, name, need) => {
    const s = typeof v === "string" ? v.trim() : "";
    if (need && !s) fail(name + " is needed.");
    if (s.length > 8000) fail(name + " is too long.");
    return s;
  };
  // A short fingerprint of the wording, so a finding can be tied to the wording it was made on.
  const hash = w => h32(JSON.stringify(FIELDS.map(f => w[f] || "")));
  const h32 = s => { let h = 0x811c9dc5; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, "0"); };
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  const fileOf = id => slug(id) + ".json";

  // Evidence the master design file already holds. It is a draft, so it never makes an exhibit complete.
  function onFile(master, k) {
    const name = id => (master.knowledgeAreas.find(x => x.id === id) || { label: id }).label, f = { EX1: [], EX2: [], EX5: [] };
    const put = (ex, label, text, source) => { if (text) (f[ex] = f[ex] || []).push({ label, text, source: source || "" }); };
    put("EX1", "Definition", k.definition, k.definitionSource);
    put("EX1", "Professional concern", k.professionalConcern, k.concernSource);
    put("EX1", "Activities", (k.candidateActivities || []).join(", "), k.concernSource);
    if (k.nearestCompetingArea) put("EX2", "Boundary with " + name(k.nearestCompetingArea), k.boundary, k.concernSource);
    for (const s of master.scopeBoundaries || []) if (s.claimedBy.includes(k.id)) put("EX2", s.subject, "Owner: " + name(s.owner) + ". " + s.ruling, s.status);
    for (const r of master.relations || []) if (r.subject === k.id || r.object === k.id)
      put("EX5", name(r.subject) + " " + r.predicate.split(":").pop().replace(/[A-Z]/g, c => " " + c.toLowerCase()) + " " + name(r.object), (r.carries ? "Carries: " + r.carries + ". " : "") + (r.sourcePassage || "No source passage recorded."), r.source);
    for (const [ex, list] of Object.entries(k.evidenceOnFile || {})) for (const e of list) put(ex, e.label, e.text, e.source);
    return f;
  }

  // The proposals held in the master design file.
  function bases(master) {
    const out = [];
    const add = (o, p, extra) => {
      const w = { label: o.label, classification: p.classification, introducedBy: extra || "" };
      for (const f of TEXT) w[f] = p[f] || "";
      out.push({ id: o.id, wording: w, agreed: !!p.proposerAgreed, proposer: p.proposedBy || "", onFile: onFile(master, o) });
    };
    for (const k of master.knowledgeAreas) if (k.proposal && k.proposal.stage !== "Suggested") add(k, k.proposal);
    for (const c of master.otherConcepts) if (c.proposal && c.proposal.stage !== "Suggested") add(c, c.proposal, c.introducedBy);
    return out;
  }

  // The rules for one classification. "byClassification" may change a protocol, or an exhibit's columns, claim or guidance.
  function cfgFor(cfg, cls) {
    const o = (cfg.byClassification || {})[cls];
    if (!o) return cfg;
    const out = { ...cfg, protocols: cfg.protocols.map(p => ({ ...p, ...((o.protocols || {})[p.id] || {}) })) };
    for (const k of ["exhibitColumns", "exhibitNeeds", "exhibitClaims"]) out[k] = { ...(cfg[k] || {}), ...(o[k] || {}) };
    return out;
  }

  // Follow the gates from the first one. Returns where the answers lead.
  function route(cfg, answers) {
    let g = cfg.gates[0], path = [];
    while (g) {
      const a = (answers || {})[g.id];
      path.push(g.id);
      if (!a || (a.answer !== "yes" && a.answer !== "no")) return { path, next: g.id };
      const to = g[a.answer];
      if (to.classification) return { path, classification: to.classification, by: g.id };
      if (to.stop) return { path, stop: to.stop };
      g = cfg.gates.find(x => x.id === to.gate);
    }
    fail("The gate configuration is broken.");
  }

  function derive(cfg, base, rec) {
    const ev = (rec && rec.events) || [], made = ev.find(e => e.act === "create");
    if (!base && !made) fail("Unknown proposal.");
    const w = { ...(base ? base.wording : made.wording) };
    for (const e of ev) if (e.act === "revise") Object.assign(w, e.changes);
    cfg = cfgFor(cfg, w.classification);
    const h = hash(w);
    const agreed = !!(base && base.agreed && hash(base.wording) === h) || ev.some(e => e.act === "agree" && e.hash === h);
    const appeals = ev.filter(e => e.act === "appeal").map(a => ({ ...a, ruling: ev.find(e => e.act === "rule" && e.target === a.n) || null }));
    const appealOf = f => appeals.find(a => a.finding === f.n);

    const defs = cfg.protocols.filter(p => p.appliesTo.includes(w.classification));
    const uses = p => p.uses || [], exIds = [...new Set([...(cfg.exhibitBase || []), ...defs.flatMap(uses)])].sort();
    // Every exhibit is a list of pieces: what the master file holds, then each row or note the proposer added. Each piece is ranked by the roles that check the exhibit.
    const ranked = ev.filter(e => e.act === "rank");
    const exhibits = exIds.map(x => {
      const file = (base && base.onFile && base.onFile[x]) || [], by = defs.filter(p => uses(p).includes(x)), key = new Map();
      const entries = ev.filter(e => e.act === "evidence" && e.target === x).map(e => ({ ...e, withdrawn: ev.find(w => w.act === "withdraw" && w.target === x && w.entry === e.n) || null })), live = entries.filter(e => !e.withdrawn), last = live[live.length - 1];
      const piece = (k, o) => { const q = { key: k, ...o, ranks: [] }; key.set(k, q); return q; };
      const onFile = file.map(f => piece("f" + h32(f.label + f.text), f));
      const added = entries.map(e => ({ n: e.n, at: e.at, by: e.by, text: e.text, complete: e.complete, hash: e.hash, file: e.file || null, withdrawn: e.withdrawn,
        tables: e.withdrawn ? [] : (e.tables || []).map((t, i) => ({ name: t.name, columns: t.columns, rows: t.rows.map((cells, r) => piece([e.n, i, r].join("."), { cells })) })),
        piece: e.withdrawn || (e.tables || []).length ? null : piece(String(e.n), {}) }));
      for (const e of ranked) if (e.target === x) for (const k in e.ranks) if (key.has(k)) { const q = key.get(k); q.ranks = [...q.ranks.filter(r => r.by.id !== e.by.id || r.by.role !== e.by.role), { rank: e.ranks[k], by: e.by }]; }
      return { id: x, onFile, added, count: key.size, checkedBy: by.map(p => p.id), rankedBy: by.length ? [...new Set(by.map(p => p.role))] : [cfg.steps.review],
        status: last ? (last.complete ? "supplied" : "partial") : file.length ? "partial" : "missing" };
    });
    const protocols = defs.map(p => {
      const history = ev.filter(e => e.target === p.id && ["finding", "respond", "confirm"].includes(e.act));
      const last = history.filter(e => e.act === "finding").pop();
      const x = { id: p.id, phase: p.phase, history, last: last || null, status: "waiting" };
      if (!last) return x;
      const sure = history.filter(e => e.act === "confirm" && e.n > last.n).pop();
      x.newEvidence = exhibits.some(y => uses(p).includes(y.id) && y.added.some(e => e.n > (sure || last).n));
      const answered = history.some(e => e.act === "respond" && e.n > last.n);
      const before = history.some(e => e.act === "respond" && e.n < last.n);
      const ap = appealOf(last);
      const bad = last.code === "F" || last.code === "I";
      if (bad && !before) x.status = answered ? "recheck" : "returned";
      else if ((sure || last).hash !== h) x.status = "outdated";
      else if (ap && ap.ruling && ap.ruling.upheld) x.status = "overturned";
      else x.status = bad ? "disputed" : "done";
      return x;
    });
    const fin = x => ["done", "disputed", "overturned"].includes(x.status);
    const phases = [...new Set(defs.map(p => p.phase))].sort();
    for (const x of protocols) x.open = agreed && protocols.every(y => y.phase >= x.phase || fin(y));
    const tested = agreed && protocols.length > 0 && protocols.every(fin);

    const views = ev.filter(e => e.act === "view"), closes = ev.filter(e => e.act === "close");
    const lastClose = closes[closes.length - 1] || null;
    const closed = tested && !!lastClose && lastClose.hash === h;
    const decisions = ev.filter(e => e.act === "decide"), lastDecision = decisions[decisions.length - 1] || null;
    const dAppeal = lastDecision && appealOf(lastDecision);
    const reopened = !!(dAppeal && dAppeal.ruling && dAppeal.ruling.upheld);
    const current = lastDecision && lastDecision.hash === h && !reopened ? lastDecision : null;
    const approved = closed && !!current && current.code === "P";

    const A = cfg.appeals || null, pending = appeals.filter(a => !a.ruling);
    const mainRole = cfg.steps;
    const live = a => a.target === "decision" ? current && a.finding === current.n : protocols.some(p => p.last && p.last.n === a.finding && p.status === "disputed");
    const pendingP = pending.filter(a => a.target !== "decision" && live(a)), pendingD = pending.filter(a => a.target === "decision" && live(a));
    const byPanel = A && A.decider === "nearest";

    const todo = [], add = (act, target, roles, extra) => todo.push({ act, target: target === undefined ? null : target, roles, ...extra });
    if (!approved) {
      if (!agreed) add("agree", null, [mainRole.proposal]);
      for (const x of protocols) {
        const owner = [defs.find(p => p.id === x.id).role];
        if (x.status === "returned" && agreed) add("respond", x.id, [mainRole.proposal]);
        else if (x.open && x.status === "outdated") add("finding", x.id, owner, { confirm: true });
        else if (x.open && ["waiting", "recheck"].includes(x.status)) add("finding", x.id, owner);
      }
      if (tested && !closed) {
        add("view", null, [mainRole.review]);
        if (views.length && !(byPanel && pendingP.length)) add("close", null, [mainRole.review]);
      }
      if (byPanel && tested && views.length) for (const a of pendingP) add("rule", a.n, [mainRole.review]);
      if (A && !byPanel) for (const a of pendingP) add("rule", a.n, [mainRole.decision]);
      for (const a of pendingD) add("rule", a.n, [mainRole.decision]);
      if (closed && !pendingP.length && (!current || current.code === "I")) add("decide", null, [mainRole.decision]);
    }
    const can = [];
    if (!approved) can.push({ act: "revise", roles: [mainRole.proposal] }, ...exhibits.flatMap(x => [{ act: "evidence", target: x.id, roles: [mainRole.proposal] }, ...(x.added.some(e => !e.withdrawn) ? [{ act: "withdraw", target: x.id, roles: [mainRole.proposal] }] : []),
      ...((cfg.evidenceRanks || []).length && agreed && x.count ? [{ act: "rank", target: x.id, roles: x.rankedBy }] : [])]));
    if (A) {
      const who = A.who === "proposer" ? [mainRole.proposal] : cfg.roles.map(r => r.id);
      if (A.decider !== "decisionOnly" && !closed)
        for (const x of protocols) if (x.status === "disputed" && x.last.code === "F" && !appealOf(x.last)) can.push({ act: "appeal", target: x.id, roles: who });
      if (current && current.code === "F" && !appealOf(current)) can.push({ act: "appeal", target: "decision", roles: who });
    }
    // The same real person acting in more than one role on this proposal.
    const parts = {}, note = (person, role) => { if (person && role) (parts[person] = parts[person] || new Set()).add(role); };
    if (base) note(base.proposer, mainRole.proposal);
    for (const e of ev) note(e.by.person, e.by.role);
    const overlaps = Object.entries(parts).filter(([, r]) => r.size > 1).map(([person, r]) => ({ person, roles: [...r],
      reasons: [...new Set(ev.filter(e => e.by.person === person && e.overlapReason).map(e => e.overlapReason))] }));

    const step = approved ? "approved" : !agreed ? "proposal" : !tested ? "protocols" : !closed ? "review" : current && current.code !== "I" ? "ended" : "decision";
    const stage = approved ? cfg.stages[2] : closed ? cfg.stages[1] : cfg.stages[0];
    return { id: base ? base.id : rec.id, isNew: !base, wording: w, hash: h, agreed, stage, step, phases, exhibits, protocols, views, closes, closed, tested, decisions,
      decision: current, reopened, approved, appeals, todo, can, overlaps, parts, gates: made ? made.gates : null, events: ev, lastAt: ev.length ? ev[ev.length - 1].at : null };
  }

  // What one person may see. A reviewer who has not recorded a view yet does not see what others found.
  function view(cfg, base, rec, me) {
    const s = derive(cfg, base, rec), roles = (me && me.roles) || [];
    const mineOnly = roles.includes(cfg.steps.review) && !s.views.some(v => v.by.id === me.id) && !s.closed;
    delete s.parts;
    const slim = e => e && e.tables ? { ...e, tables: e.tables.map(t => ({ name: t.name, count: t.rows.length })) } : e;
    s.events = s.events.map(slim);
    const own = e => e.by.id === me.id;
    if (mineOnly) {
      const cover = e => (own(e) || !["finding", "respond", "confirm", "view", "close", "appeal", "rule", "decide", "rank"].includes(e.act)) ? e :
        { n: e.n, at: e.at, act: e.act, target: e.target, by: e.by, hidden: true };
      s.events = s.events.map(cover);
      s.views = s.views.map(cover); s.closes = s.closes.map(cover); s.decisions = s.decisions.map(cover);
      s.appeals = s.appeals.map(a => own(a) ? { ...a, ruling: a.ruling && cover(a.ruling) } : { ...cover(a), finding: a.finding, ruling: a.ruling && cover(a.ruling) });
      if (s.decision) s.decision = cover(s.decision);
      for (const p of s.protocols) {
        const hide = p.last && !own(p.last);
        p.history = p.history.map(cover); p.last = p.last && cover(p.last);
        if (hide) p.status = ["waiting", "recheck", "returned", "outdated"].includes(p.status) ? "underway" : "recorded";
      }
      for (const x of s.exhibits) for (const q of piecesOf(x)) q.ranks = q.ranks.filter(own);
      s.blind = true;
      // An offer to appeal or answer would itself reveal the code.
      s.can = s.can.filter(c => c.act !== "appeal");
      s.todo = s.todo.filter(t => !["respond", "rule", "close"].includes(t.act));
    }
    const mine = t => t.roles.some(r => roles.includes(r));
    s.todo = s.todo.map(t => ({ ...t, mine: mine(t) && !(t.act === "view" && s.views.some(own)) && !(t.act === "close" && !s.views.some(own)) }));
    s.can = s.can.map(t => ({ ...t, mine: mine(t) }));
    return s;
  }

  const piecesOf = x => [...x.onFile, ...x.added.flatMap(e => e.piece ? [e.piece] : e.tables.flatMap(t => t.rows))];
  // The contents of an exhibit, typed in or read from a workbook, as plain text cells.
  const ROWS = 300, CELL = 2000;
  const tables = list => {
    let left = ROWS, size = 0;
    const out = (Array.isArray(list) ? list : []).slice(0, 20).map(t => {
      const columns = (Array.isArray(t.columns) ? t.columns : []).slice(0, 20).map(c => String(c === null || c === undefined ? "" : c).slice(0, 120));
      const rows = (Array.isArray(t.rows) ? t.rows : []).map(r => columns.map((_, i) => String(Array.isArray(r) && r[i] !== null && r[i] !== undefined ? r[i] : "").trim())).filter(r => r.some(Boolean));
      for (const r of rows) for (const c of r) { size += c.length; if (c.length > CELL) fail("One cell holds more than " + CELL + " characters. Shorten it, or put the detail in a file."); }
      if ((left -= rows.length) < 0) fail("That is more than " + ROWS + " rows. Split it, or keep only the rows that support this exhibit.");
      return { name: String(t.name || "").slice(0, 80), columns, rows };
    }).filter(t => t.rows.length);
    if (size > 80000) fail("That is too much text for one entry. Split it into parts.");
    return out;
  };
  const FILE = /^[a-z0-9-]{1,80}\/[0-9a-f]{16}-[A-Za-z0-9._-]{1,100}$/, TYPES = /\.(xlsx|xls|csv|docx|pptx|pdf|png|jpg|jpeg|txt|md)$/i, MB = 5;
  // Someone must rank every piece an exhibit holds before judging it.
  const unranked = (cfg, s, ids, by) => (cfg.evidenceRanks || []).length ? s.exhibits.filter(x => ids.includes(x.id) && piecesOf(x).some(q => !q.ranks.some(by))).map(x => x.id) : [];

  const evidence = list => (Array.isArray(list) ? list : []).slice(0, 20).map(e => ({ ref: str(e && e.ref, "Evidence"), exhibit: str(e && e.exhibit, "Exhibit").slice(0, 20) })).filter(e => e.ref);

  // Add one action to a record. Nothing already recorded is ever changed or removed.
  function act(cfg, base, rec, a, me, at) {
    const roles = me.roles || [], events = (rec && rec.events) || [], n = events.length + 1;
    const out = (role, e, s, id) => {
      const by = { id: me.id, name: me.name, person: me.person, role };
      const parts = s ? { ...s.parts } : {};
      const others = [...(parts[me.person] || [])].filter(r => r !== role), reason = str(a.overlapReason, "Reason");
      if (others.length && !reason) { const x = new Error("The same person already holds another role on this proposal. A reason is needed."); x.overlap = others; throw x; }
      return { id, events: [...events, { n, at, act: a.act, by, ...e, ...(others.length ? { overlapReason: reason } : {}) }] };
    };
    if (a.act === "create") {
      if (base || events.length) fail("That proposal already exists.");
      if (!roles.includes(cfg.steps.proposal)) fail("Your role cannot do this.");
      const r = route(cfg, a.gates);
      if (r.next) fail("Every gate on the path needs an answer.");
      if (r.stop) fail(r.stop);
      const gates = {};
      for (const g of r.path) gates[g] = { answer: a.gates[g].answer, text: str(a.gates[g].text, "The reason for gate " + g, true) };
      const w = { label: str(a.wording && a.wording.label, "A name", true).slice(0, 120), classification: r.classification };
      for (const f of ["introducedBy", ...TEXT]) w[f] = str(a.wording[f], f);
      for (const g of r.path) { const f = cfg.gates.find(x => x.id === g).field; if (f !== "whyClassification" || g === r.by) w[f] = gates[g].text; }
      need(cfg, w);
      const id = "dmka:new:" + slug(w.label);
      return out(cfg.steps.proposal, { wording: w, gates }, null, id);
    }
    const s = derive(cfg, base, rec), id = s.id, tgt = a.target === undefined ? null : a.target;
    const slot = a.act === "confirm" ? s.todo.find(t => t.act === "finding" && t.confirm && t.target === tgt)
      : [...s.todo, ...s.can].find(t => t.act === a.act && (t.target === undefined ? null : t.target) === tgt);
    if (!slot) fail("That step is not open. Someone may have moved the proposal on. Reload and look again.");
    const role = slot.roles.find(r => roles.includes(r)) || fail("Your role cannot do this.");
    const text = need => str(a.text, "A written explanation", need), H = s.hash, ev = evidence(a.evidence);
    const go = e => out(role, e, s, id);
    switch (a.act) {
      case "agree": need(cfg, s.wording); return go({ hash: H });
      case "revise": {
        const changes = {};
        for (const f of FIELDS) if (a.changes && typeof a.changes[f] === "string" && a.changes[f].trim() !== s.wording[f]) changes[f] = str(a.changes[f], f);
        if (!Object.keys(changes).length) fail("Nothing was changed.");
        const w = { ...s.wording, ...changes };
        if (!cfg.classifications.includes(w.classification)) fail("Unknown classification.");
        need(cfg, w);
        const was = {}; for (const f in changes) was[f] = s.wording[f];
        return go({ changes, was, text: text(true) });
      }
      case "evidence": {
        if (typeof a.complete !== "boolean") fail("Say whether this completes the exhibit.");
        const t = tables(a.tables), note = str(a.text, "What this evidence shows"), f = a.file && typeof a.file === "object" ? { name: str(a.file.name, "The file name", true).slice(0, 120), path: String(a.file.path) } : null;
        if (f && (!FILE.test(f.path) || !f.path.startsWith(slug(id) + "/"))) fail("That file does not belong to this proposal.");
        if (!t.length && !f && !note) fail("Add a file, type the contents or write a note.");
        if (t.length && JSON.stringify(events).length > 600000) fail("This proposal holds as many rows as one record can. Add a file without its rows, or a note.");
        return go({ target: tgt, text: note, tables: t, ...(f ? { file: f } : {}), complete: a.complete, hash: H });
      }
      case "withdraw": {
        const e = s.exhibits.find(x => x.id === tgt).added.find(e => e.n === a.entry);
        if (!e || e.withdrawn) fail("That entry cannot be withdrawn.");
        return go({ target: tgt, entry: a.entry, text: text(true) });
      }
      case "rank": {
        const has = new Set(piecesOf(s.exhibits.find(x => x.id === tgt)).map(q => q.key)), ranks = {};
        for (const [k, v] of Object.entries(a.ranks || {})) { if (!has.has(k) || !cfg.evidenceRanks.includes(v)) fail("That evidence has changed. Reload and rank it again."); ranks[k] = v; }
        if (!Object.keys(ranks).length) fail("Choose a rank first.");
        return go({ target: tgt, ranks });
      }
      case "finding": {
        if (!CODES.includes(a.code)) fail("Choose a finding.");
        const open = unranked(cfg, s, cfgFor(cfg, s.wording.classification).protocols.find(p => p.id === tgt).uses || [], r => r.by.role === role);
        if (open.length) fail("Rank every piece of evidence in " + open.join(" and ") + " first.");
        if ("PF".includes(a.code) && !ev.length) fail("This finding needs evidence. With no evidence, record it as insufficient.");
        return go({ target: tgt, code: a.code, text: text(true), evidence: ev, hash: H });
      }
      case "confirm": return go({ target: tgt, text: text(), hash: H });
      case "respond": return go({ target: tgt, text: text(true), evidence: ev, hash: H });
      case "view": {
        if (s.views.some(v => v.by.id === me.id)) fail("You have already recorded your view. It cannot be replaced.");
        const open = unranked(cfg, s, s.exhibits.filter(x => !x.checkedBy.length).map(x => x.id), r => r.by.id === me.id);
        if (open.length) fail("Rank every piece of evidence in " + open.join(" and ") + " first.");
        if (!CONFIDENCE.includes(a.confidence)) fail("Choose how confident you are in the evidence.");
        return go({ text: text(true), confidence: a.confidence, gaps: str(a.gaps, "What is missing", true), hash: H });
      }
      case "close":
        if (!s.views.some(v => v.by.id === me.id)) fail("Record your own view first.");
        return go({ text: text(true), hash: H });
      case "decide": {
        if (!CODES.includes(a.code)) fail("Choose a decision.");
        const ref = str(a.ref, "The reference for the decision", a.code === "P").slice(0, 300);
        return go({ code: a.code, text: text(true), ref, hash: H });
      }
      case "appeal": {
        if (!ev.length) fail("An appeal needs evidence.");
        const f = tgt === "decision" ? s.decision : s.protocols.find(p => p.id === tgt).last;
        return go({ target: tgt, finding: f.n, text: text(true), evidence: ev, hash: H });
      }
      case "rule":
        if (typeof a.upheld !== "boolean") fail("Choose whether the appeal succeeds.");
        if (role === cfg.steps.review && !s.views.some(v => v.by.id === me.id)) fail("Record your own view first.");
        return go({ target: tgt, upheld: a.upheld, text: text(true) });
    }
    fail("Unknown action.");
  }
  function need(cfg, w) {
    const f = ["label", "covers", "why", "whyClassification", "objection", "answer", ...(cfg.needs[w.classification] || [])];
    const miss = f.filter(x => !w[x]);
    if (miss.length) { const e = new Error("The proposal is incomplete."); e.missing = miss; throw e; }
  }

  // Access codes. Only a fingerprint is stored, so the list never shows a code that works.
  const CODE = /^ka(-[a-z2-9]{5}){5}$/;
  const newCode = () => {
    const abc = "abcdefghjkmnpqrstuvwxyz23456789"; let s = "";
    while (s.length < 25) for (const b of crypto.getRandomValues(new Uint8Array(40))) if (b < 248 && s.length < 25) s += abc[b % 31];
    return "ka-" + s.match(/.{5}/g).join("-");
  };
  const digest = async c => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(c)))].map(b => b.toString(16).padStart(2, "0")).join("");

  // Reads and writes through a small store: read(path) -> {text, sha} or null, list(dir) -> names, write(path, text, sha, message) -> true, or false when the file has moved on.
  function service(store, root) {
    const j = async (p, needed) => { const f = await store.read(p); if (!f) { if (needed) fail("A data file is missing."); return null; } return { data: JSON.parse(f.text), sha: f.sha }; };
    const setup = async () => {
      const [c, p, m] = await Promise.all([j(root + "/workflow_app/workflow.json", 1), j(root + "/workflow_app/people.json", 1), j(root + "/ontology.json", 1)]);
      if (!["test", "live"].includes(c.data.mode)) fail("The mode must be test or live.");
      return { cfg: c.data, people: p.data.people, peopleSha: p.sha, bases: bases(m.data), dir: root + "/workflow_app/" + c.data.mode };
    };
    const who = (x, id) => x.people.find(p => p.id === id) || fail("That person is not on the list.");
    const pub = m => ({ id: m.id, name: m.name, roles: m.roles });
    return {
      // Who holds this code, or null.
      async holder(code) {
        if (!CODE.test(code)) return null;
        const h = await digest(code), p = (await j(root + "/workflow_app/people.json", 1)).data.people.find(p => p.codeHash === h);
        return p ? p.id : null;
      },
      async state(id) {
        const x = await setup(), me = who(x, id), names = (await store.list(x.dir)).filter(n => n.endsWith(".json"));
        const recs = await Promise.all(names.map(async n => (await j(x.dir + "/" + n)).data)), byId = new Map(recs.map(r => [r.id, r]));
        const all = x.bases.map(b => view(x.cfg, b, byId.get(b.id), me));
        for (const r of recs) if (!x.bases.some(b => b.id === r.id)) all.push(view(x.cfg, null, r, me));
        return { me: pub(me), cfg: x.cfg, proposals: all };
      },
      async act(id, a) {
        const x = await setup(), me = who(x, id);
        const pid = a.act === "create" ? "dmka:new:" + slug(a.wording && a.wording.label) : String(a.proposal || "");
        const base = x.bases.find(b => b.id === pid) || null, path = x.dir + "/" + fileOf(pid);
        for (let i = 0; i < 4; i++) {
          const cur = await j(path);
          if (cur && cur.data.id !== pid) fail("Two proposals share a file name.");
          if (!cur && !base && a.act !== "create") fail("Unknown proposal.");
          const next = act(x.cfg, base, cur && cur.data, a, me, new Date().toISOString());
          if (await store.write(path, JSON.stringify(next, null, 2) + "\n", cur && cur.sha, `Workflow ${x.cfg.mode}: ${a.act}${a.target ? " " + a.target : ""}, ${slug(pid.split(":").pop())}, by ${me.name}`))
            return { proposal: view(x.cfg, base, next, me) };
        }
        fail("Others are saving at the same time. Try again.");
      },
      // Keep an evidence file. Its name carries a fingerprint of its contents, so a kept file never changes.
      async upload(id, pid, name, data) {
        const x = await setup(), me = who(x, id);
        if (!me.roles.includes(x.cfg.steps.proposal)) fail("Your role cannot do this.");
        const safe = String(name || "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-100);
        if (!TYPES.test(safe)) fail("Use an Excel, Word, PowerPoint, PDF, CSV, image or text file.");
        if (!data || data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) fail("The file could not be read.");
        if (data.length > MB * 1024 * 1024 * 4 / 3 + 4) fail("The file is larger than " + MB + " MB.");
        if (!x.bases.some(b => b.id === pid) && !(await store.list(x.dir)).includes(fileOf(pid))) fail("Unknown proposal.");
        const path = slug(pid) + "/" + (await digest(data)).slice(0, 16) + "-" + safe;
        await store.keep(x.dir + "/files/" + path, data, `Workflow ${x.cfg.mode}: evidence file, ${slug(pid.split(":").pop())}, by ${me.name}`);
        return { name: String(name).slice(0, 120), path };
      },
      async file(id, path) {
        const x = await setup(); who(x, id);
        if (!FILE.test(path)) fail("Unknown file.");
        return store.raw(x.dir + "/files/" + path);
      }
    };
  }

  // The store both the page and the worker use: the GitHub contents API.
  function github(o) {
    const url = p => `https://api.github.com/repos/${o.owner}/${o.repo}/contents/${p.split("/").map(encodeURIComponent).join("/")}`;
    const H = { Authorization: "Bearer " + o.token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(o.agent ? { "User-Agent": o.agent } : {}) };
    const get = async p => {
      const r = await fetch(url(p) + `?ref=${encodeURIComponent(o.branch)}&t=${Date.now()}`, { headers: H, ...(o.agent ? {} : { cache: "no-store" }) });
      if (r.status === 404) return null;
      if (!r.ok) fail(r.status === 401 ? "GitHub did not accept the token." : "GitHub could not be read (" + r.status + ").");
      return r.json();
    };
    return {
      async read(p) { const f = await get(p); return f && { sha: f.sha, text: new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\s/g, "")), c => c.charCodeAt(0))) }; },
      async list(p) { return ((await get(p)) || []).filter(f => f.type === "file").map(f => f.name); },
      async raw(p) {
        const r = await fetch(url(p) + `?ref=${encodeURIComponent(o.branch)}`, { headers: { ...H, Accept: "application/vnd.github.raw+json" } });
        if (!r.ok) fail("The file could not be opened (" + r.status + ").");
        return r;
      },
      // Save a new file from base64. The same file saved twice is already there, which is fine.
      async keep(p, content, message) {
        const r = await fetch(url(p), { method: "PUT", headers: H, body: JSON.stringify({ message, content, branch: o.branch }) });
        if (r.status === 409) fail("Others are saving at the same time. Try again.");
        if (!r.ok && !(r.status === 422 && await get(p))) fail("The file could not be saved (" + r.status + ").");
      },
      async write(p, text, sha, message) {
        const b = new TextEncoder().encode(text); let s = ""; for (const c of b) s += String.fromCharCode(c);
        const r = await fetch(url(p), { method: "PUT", headers: H, body: JSON.stringify({ message, content: btoa(s), branch: o.branch, ...(sha ? { sha } : {}) }) });
        if (r.status === 409 || r.status === 422) return false;
        if (!r.ok) fail(r.status === 403 || r.status === 404 ? "This token cannot save to the repository." : "GitHub could not save (" + r.status + ").");
        return true;
      }
    };
  }
  return { FIELDS, TEXT, cfgFor, route, derive, view, act, bases, hash, slug, fileOf, newCode, digest, service, github };
})();
/* ENGINE-END */
if (typeof module !== "undefined") module.exports = KAW;
