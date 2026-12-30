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
  const hash = w => {
    let h = 0x811c9dc5;
    for (const c of JSON.stringify(FIELDS.map(f => w[f] || ""))) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(16).padStart(8, "0");
  };
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  const fileOf = id => slug(id) + ".json";

  // The proposals held in the master design file.
  function bases(master) {
    const out = [];
    const add = (o, p, extra) => {
      const w = { label: o.label, classification: p.classification, introducedBy: extra || "" };
      for (const f of TEXT) w[f] = p[f] || "";
      out.push({ id: o.id, wording: w, agreed: !!p.proposerAgreed, proposer: p.proposedBy || "" });
    };
    for (const k of master.knowledgeAreas) if (k.proposal && k.proposal.stage !== "Suggested") add(k, k.proposal);
    for (const c of master.otherConcepts) if (c.proposal && c.proposal.stage !== "Suggested") add(c, c.proposal, c.introducedBy);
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
    const h = hash(w);
    const agreed = !!(base && base.agreed && hash(base.wording) === h) || ev.some(e => e.act === "agree" && e.hash === h);
    const appeals = ev.filter(e => e.act === "appeal").map(a => ({ ...a, ruling: ev.find(e => e.act === "rule" && e.target === a.n) || null }));
    const appealOf = f => appeals.find(a => a.finding === f.n);

    const defs = cfg.protocols.filter(p => p.appliesTo.includes(w.classification));
    const protocols = defs.map(p => {
      const history = ev.filter(e => e.target === p.id && ["finding", "respond", "confirm"].includes(e.act));
      const last = history.filter(e => e.act === "finding").pop();
      const x = { id: p.id, phase: p.phase, history, last: last || null, status: "waiting" };
      if (!last) return x;
      const sure = history.filter(e => e.act === "confirm" && e.n > last.n).pop();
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
    if (!approved) can.push({ act: "revise", roles: [mainRole.proposal] });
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
    return { id: base ? base.id : rec.id, isNew: !base, wording: w, hash: h, agreed, stage, step, phases, protocols, views, closes, closed, tested, decisions,
      decision: current, reopened, approved, appeals, todo, can, overlaps, parts, gates: made ? made.gates : null, events: ev, lastAt: ev.length ? ev[ev.length - 1].at : null };
  }

  // What one person may see. A reviewer who has not recorded a view yet does not see what others found.
  function view(cfg, base, rec, me) {
    const s = derive(cfg, base, rec), roles = (me && me.roles) || [];
    const mineOnly = roles.includes(cfg.steps.review) && !s.views.some(v => v.by.id === me.id) && !s.closed;
    delete s.parts;
    const own = e => e.by.id === me.id;
    if (mineOnly) {
      const cover = e => (own(e) || !["finding", "respond", "confirm", "view", "close", "appeal", "rule", "decide"].includes(e.act)) ? e :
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
      case "finding": {
        if (!CODES.includes(a.code)) fail("Choose a finding.");
        if ("PF".includes(a.code) && !ev.length) fail("This finding needs evidence. With no evidence, record it as insufficient.");
        return go({ target: tgt, code: a.code, text: text(true), evidence: ev, hash: H });
      }
      case "confirm": return go({ target: tgt, text: text(), hash: H });
      case "respond": return go({ target: tgt, text: text(true), evidence: ev, hash: H });
      case "view": {
        if (s.views.some(v => v.by.id === me.id)) fail("You have already recorded your view. It cannot be replaced.");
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
      async write(p, text, sha, message) {
        const b = new TextEncoder().encode(text); let s = ""; for (const c of b) s += String.fromCharCode(c);
        const r = await fetch(url(p), { method: "PUT", headers: H, body: JSON.stringify({ message, content: btoa(s), branch: o.branch, ...(sha ? { sha } : {}) }) });
        if (r.status === 409 || r.status === 422) return false;
        if (!r.ok) fail(r.status === 403 || r.status === 404 ? "This token cannot save to the repository." : "GitHub could not save (" + r.status + ").");
        return true;
      }
    };
  }
  return { FIELDS, TEXT, route, derive, view, act, bases, hash, slug, fileOf, newCode, digest, service, github };
})();
/* ENGINE-END */
if (typeof module !== "undefined") module.exports = KAW;
