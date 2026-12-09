/* Modelware team visuals  v1.1.1  (2026-12-09)
 * 1.1.1: prints with full colour (bars, heat cells), names beside the quadrant dots + style key,
 *        per-person blocks two to a row and never split across a page.
 * ---------------------------------------------------------------------------
 * The cohort / team visuals of the Capability Pilot (dlk-pilot, "11 · Cohort insights"),
 * moved into one file so the Thinking Styles and Strengths team views draw exactly the
 * same charts as the Pilot. The Pilot is the reference design.
 *
 *   MWTV.thinking(people)          people: [{alias, thinking:{CS,AS,AR,CR,dominant}}]
 *       -> Gregorc quadrant, cohort average profile, dominant style, per-person scores
 *   MWTV.strengths(people, N)      people: [{alias, strengths:[{rank,theme,domain}]}], N = 10 or 34
 *       -> domain mix (weighted 35-rank), most-common themes, per-person domain mix,
 *          coverage gaps, team shape radar + heat table with the Omni balanced benchmark
 *
 *   MWTV.pdmma(people, kas, opts)  v1.1.0  people: [{alias, ka:{<oid>: currentMastery}}], kas: [{oid, abbr, name}]
 *       -> the PDMMA Viewer's team visuals: team radar (team mean + per-person overlays, KA codes as axes),
 *          heat map person x Knowledge Area, strongest-to-weakest bars. opts: {id, named (default true), req: {<oid>: level}}
 *   MWTV.wire(root)                 hooks up the per-person tick boxes of every radar drawn by MWTV.pdmma
 *
 * Works with each app's own colour tokens (falls back across --muted/--ink-soft/--ink-2 etc.).
 */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const LINE = "var(--line,#d9dee2)", MUTED = "var(--muted,var(--ink-soft,var(--ink-2,#5c6673)))",
        TRACK = "var(--panel2,var(--surface-2,#eef2f1))", PANEL = "var(--panel,var(--surface,#fff))",
        ACC = "var(--accent,#2f5bd0)", ACCI = "var(--accent-ink,var(--accent,#1b3a8f))", MONO = "var(--mono,ui-monospace,monospace)";
  const TSI_C = { CS: "#c9742e", AS: "#b8991c", AR: "#d1612a", CR: "#2a7fb8" };
  const TSI_NM = { CS: "Concrete Sequential", AS: "Abstract Sequential", AR: "Abstract Random", CR: "Concrete Random" };
  const DOMS = ["Executing", "Influencing", "Relationship Building", "Strategic Thinking"];
  const SFI_DOMC = { "Executing": "#7e3f98", "Influencing": "#d9822b", "Relationship Building": "#2f80c4", "Strategic Thinking": "#2e9e5b" };
  const TS_DOMC = { "Executing": "#2f6fb2", "Influencing": "#d9822b", "Relationship Building": "#9099a3", "Strategic Thinking": "#e3b93c" };
  const TEAM_PAL = ["#2a7fb8", "#d1612a", "#2e9e5b", "#7e3f98", "#b8991c", "#c0498a", "#1b9e9e", "#8a6d3b", "#4463c9", "#cf4b4b", "#5a9e2e", "#a24bb5", "#277d9e", "#b06a1e"];

  const css = document.createElement("style");
  css.textContent = ".mwtv .ci-fld{display:block;font-size:12px;font-weight:700;color:" + MUTED + ";text-transform:uppercase;letter-spacing:.04em;margin:0 0 4px}" +
    ".mwtv .ci-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px;align-items:start}" +
    ".mwtv .mwtv-muted{color:" + MUTED + ";font-size:12px}.mwtv .mwtv-pill{display:inline-block;border:1px solid " + LINE + ";border-radius:999px;padding:1px 8px;font-size:11px;margin:2px}" +
    ".mwtv h4{margin:18px 0 6px;font-size:15px}.mwtv .mwtv-sw{display:inline-flex;border:1px solid " + LINE + ";border-radius:999px;overflow:hidden}" +
    ".mwtv .mwtv-sw button{font:inherit;font-size:12px;padding:4px 12px;border:0;background:transparent;color:inherit;cursor:pointer}.mwtv .mwtv-sw button.on{background:" + ACC + ";color:#fff}";
  document.head.appendChild(css);

  function ciBar(label, val, max, col, note) {
    const w = max ? Math.max(0, Math.min(100, 100 * val / max)) : 0;
    return '<div style="display:flex;align-items:center;gap:8px;margin:3px 0;font-size:12px"><span style="width:160px;flex:0 0 160px;font-family:' + MONO + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(label) + '</span><span style="flex:1;background:' + TRACK + ';border-radius:5px;height:14px;position:relative;min-width:60px"><i style="position:absolute;left:0;top:0;bottom:0;width:' + w.toFixed(1) + '%;background:' + col + ';border-radius:5px"></i></span><span style="width:60px;text-align:right;font-variant-numeric:tabular-nums">' + (note != null ? note : val) + '</span></div>';
  }

  /* ---------------- Thinking Styles ---------------- */
  function tsiQuadrant(tsp) {
    const S = 300, pad = 30, cx = S / 2, cy = S / 2, half = (S - 2 * pad) / 2;
    let g = '<rect x="' + pad + '" y="' + pad + '" width="' + (S - 2 * pad) + '" height="' + (S - 2 * pad) + '" fill="none" stroke="' + LINE + '"/>';
    g += '<line x1="' + cx + '" y1="' + pad + '" x2="' + cx + '" y2="' + (S - pad) + '" stroke="' + LINE + '" stroke-dasharray="3 3"/><line x1="' + pad + '" y1="' + cy + '" x2="' + (S - pad) + '" y2="' + cy + '" stroke="' + LINE + '" stroke-dasharray="3 3"/>';
    [["CS", pad + 6, pad + 15, "start"], ["AS", S - pad - 6, pad + 15, "end"], ["CR", pad + 6, S - pad - 7, "start"], ["AR", S - pad - 6, S - pad - 7, "end"]].forEach(l => { g += '<text x="' + l[1] + '" y="' + l[2] + '" font-size="11" font-weight="700" text-anchor="' + l[3] + '" fill="' + TSI_C[l[0]] + '">' + l[0] + '</text>'; });
    g += '<text x="' + cx + '" y="' + (pad - 8) + '" font-size="9" text-anchor="middle" fill="' + MUTED + '">Sequential</text><text x="' + cx + '" y="' + (S - pad + 17) + '" font-size="9" text-anchor="middle" fill="' + MUTED + '">Random</text>';
    tsp.forEach(p => { const t = p.thinking, CS = +t.CS || 0, AS = +t.AS || 0, AR = +t.AR || 0, CR = +t.CR || 0; const x = ((AS + AR) - (CS + CR)) / 120, y = ((CR + AR) - (CS + AS)) / 120; const px = (cx + x * half).toFixed(1), py = (cy + y * half).toFixed(1), col = TSI_C[t.dominant] || "#888";
      g += '<circle cx="' + px + '" cy="' + py + '" r="6" fill="' + col + '" fill-opacity="0.78" stroke="#fff"><title>' + esc(p.alias) + ' — ' + (TSI_NM[t.dominant] || "") + '</title></circle>' +
        '<text x="' + (+px + 8) + '" y="' + (+py + 3) + '" font-size="8.5" fill="#333">' + esc(String(p.alias || "").split(" ")[0]) + '</text>'; });
    return '<svg viewBox="0 0 ' + S + ' ' + S + '" width="100%" style="max-width:320px;height:auto">' + g + '</svg>' +
      '<div style="font-size:11px;margin-top:4px">' + ["CS", "AS", "AR", "CR"].map(k => '<span style="margin-right:10px;white-space:nowrap"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + TSI_C[k] + ';vertical-align:middle"></span> ' + k + ' ' + TSI_NM[k] + '</span>').join("") + '<br><span class="mwtv-muted">Dot colour = dominant style.</span></div>';
  }
  function tsiRadar(tsp) {
    const keys = ["CS", "AS", "AR", "CR"], mean = {}; keys.forEach(k => mean[k] = tsp.reduce((a, p) => a + (+p.thinking[k] || 0), 0) / tsp.length);
    const cx = 150, cy = 150, R = 100, max = 60, ang = { CS: -90, AS: 0, AR: 90, CR: 180 }; const pt = (k, v) => { const a = ang[k] * Math.PI / 180, r = R * (v / max); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
    let g = ""; [20, 40, 60].forEach(rr => { g += '<polygon points="' + keys.map(k => pt(k, rr).join(",")).join(" ") + '" fill="none" stroke="' + LINE + '"/>'; });
    keys.forEach(k => { const e = pt(k, 60); g += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0] + '" y2="' + e[1] + '" stroke="' + LINE + '"/>'; });
    g += '<polygon points="' + keys.map(k => pt(k, mean[k]).join(",")).join(" ") + '" fill="' + ACC + '" fill-opacity="0.18" stroke="' + ACCI + '" stroke-width="2"/>';
    keys.forEach(k => { const c = pt(k, mean[k]); g += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="3" fill="' + TSI_C[k] + '"/>'; });
    const lp = { CS: [cx, cy - R - 8, "middle"], AS: [cx + R + 12, cy + 3, "start"], AR: [cx, cy + R + 17, "middle"], CR: [cx - R - 12, cy + 3, "end"] };
    keys.forEach(k => { const l = lp[k]; g += '<text x="' + l[0] + '" y="' + l[1] + '" font-size="11" font-weight="700" text-anchor="' + l[2] + '" fill="' + TSI_C[k] + '">' + k + ' ' + Math.round(mean[k]) + '</text>'; });
    return '<svg viewBox="0 0 300 300" width="100%" style="max-width:320px;height:auto">' + g + '</svg>';
  }
  function tsiDominant(tsp) { const keys = ["CS", "AS", "AR", "CR"], cnt = { CS: 0, AS: 0, AR: 0, CR: 0 }; tsp.forEach(p => { if (cnt[p.thinking.dominant] != null) cnt[p.thinking.dominant]++; }); return keys.map(k => ciBar(k + " · " + TSI_NM[k], cnt[k], tsp.length, TSI_C[k], cnt[k])).join(""); }
  function tsiPerPerson(tsp) { const keys = ["CS", "AS", "AR", "CR"]; let h = '<div class="mwpp">'; tsp.forEach(p => { h += '<div class="mwpb" style="margin:8px 0"><div style="font-size:12px;font-weight:600">' + esc(p.alias) + ' <span class="mwtv-muted" style="font-weight:400">· ' + (TSI_NM[p.thinking.dominant] || "") + '</span></div>'; keys.forEach(k => { h += ciBar(k, +p.thinking[k] || 0, 60, TSI_C[k], (+p.thinking[k] || 0)); }); h += "</div>"; }); return h + "</div>"; }

  function thinking(tsp) {
    if (!tsp.length) return '<div class="mwtv"><div class="mwtv-muted">No Thinking Styles results in this selection.</div></div>';
    return '<div class="mwtv"><div class="ci-two" style="margin-top:8px"><div><div class="ci-fld">Gregorc quadrant</div>' + tsiQuadrant(tsp) + '</div><div><div class="ci-fld">Cohort average profile</div>' + tsiRadar(tsp) + '</div></div>' +
      '<div class="ci-fld" style="margin-top:14px">Dominant style across the cohort</div>' + tsiDominant(tsp) +
      '<div class="ci-fld" style="margin-top:14px">Per-person scores (0–60)</div>' + tsiPerPerson(tsp) + '</div>';
  }

  /* ---------------- Strengths ---------------- */
  const sfW = (strengths, N) => { const s = { Executing: 0, Influencing: 0, "Relationship Building": 0, "Strategic Thinking": 0 }; (strengths || []).forEach(x => { if (x.rank <= N && s[x.domain] != null) s[x.domain] += 35 - x.rank; }); return s; };
  function sfiDomainMix(sfp, N) { const sum = { Executing: 0, Influencing: 0, "Relationship Building": 0, "Strategic Thinking": 0 }; let tot = 0; sfp.forEach(p => { const s = sfW(p.strengths, N); DOMS.forEach(d => { sum[d] += s[d]; tot += s[d]; }); }); const mx = Math.max(1, ...DOMS.map(d => sum[d])); return DOMS.map(d => ciBar(d, sum[d], mx, SFI_DOMC[d], Math.round(sum[d]) + " (" + (tot ? Math.round(100 * sum[d] / tot) : 0) + "%)")).join(""); }
  function sfiTopThemes(sfp, N) { const theme = {}, dmap = {}; sfp.forEach(p => p.strengths.forEach(x => { dmap[x.theme] = x.domain; if (x.rank <= N) theme[x.theme] = (theme[x.theme] || 0) + (N >= 34 ? 35 - x.rank : 1); })); const arr = Object.entries(theme).sort((a, b) => b[1] - a[1]).slice(0, N >= 34 ? 34 : 12); const mx = arr.length ? arr[0][1] : 1; return arr.length ? arr.map(([t, c]) => ciBar(t, c, mx, SFI_DOMC[dmap[t]] || ACC, c)).join("") : '<div class="mwtv-muted">—</div>'; }
  function sfiPerPerson(sfp, N) { let h = ""; sfp.forEach(p => { const s = sfW(p.strengths, N); const tot = DOMS.reduce((a, dm) => a + s[dm], 0) || 1; let seg = ""; DOMS.forEach(dm => { const c = s[dm] || 0; if (c <= 0) return; const pct = 100 * c / tot; seg += '<span style="width:' + pct.toFixed(1) + '%;background:' + SFI_DOMC[dm] + ';display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:700;overflow:hidden" title="' + dm + ': ' + c + ' (' + Math.round(pct) + '%)">' + (pct >= 9 ? Math.round(pct) + "%" : "") + '</span>'; }); h += '<div class="mwpb" style="margin:5px 0;font-size:12px"><span style="font-weight:600">' + esc(p.alias) + '</span><div style="display:flex;height:18px;border-radius:5px;overflow:hidden;background:' + TRACK + ';margin-top:2px">' + seg + '</div></div>'; }); return h + '<div style="margin-top:8px;font-size:11px">' + DOMS.map(d => '<span style="margin-right:12px"><span style="display:inline-block;width:10px;height:10px;background:' + SFI_DOMC[d] + ';border-radius:2px;vertical-align:middle"></span> ' + d + '</span>').join("") + '</div>'; }
  function sfiGaps(sfp, N) { if (N >= 34) return ""; const inTop = new Set(), all = {}; sfp.forEach(p => p.strengths.forEach(x => { all[x.theme] = x.domain; if (x.rank <= N) inTop.add(x.theme); })); const gaps = Object.keys(all).filter(t => !inTop.has(t)).sort(); if (!gaps.length) return '<div class="mwtv-muted">Every theme appears in someone’s Top ' + N + '.</div>'; return '<div>' + gaps.map(t => '<span class="mwtv-pill" title="' + esc(all[t]) + '" style="border-color:' + (SFI_DOMC[all[t]] || LINE) + '">' + esc(t) + '</span>').join(" ") + '</div>'; }

  const tsHeat = (v, max) => { const t = max > 0 ? Math.max(0, Math.min(1, v / max)) : 0; return "hsl(" + Math.round(5 + 115 * t) + ",62%," + Math.round(78 - 16 * t) + "%)"; };
  function tsStacked(rows) { let h = ""; rows.forEach(r => { const tot = DOMS.reduce((a, d) => a + r.s[d], 0) || 1; let seg = "";
      DOMS.forEach(d => { const pct = 100 * r.s[d] / tot; if (pct <= 0) return; seg += '<span style="width:' + pct.toFixed(1) + '%;background:' + TS_DOMC[d] + ';display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:700;overflow:hidden" title="' + d + ': ' + Math.round(r.s[d]) + ' (' + Math.round(pct) + '%)">' + (pct >= 8 ? Math.round(pct) + "%" : "") + '</span>'; });
      h += '<div style="display:flex;align-items:center;gap:8px;margin:3px 0;font-size:12px"><span style="width:150px;flex:0 0 150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' + (r.omni ? ";font-weight:800" : "") + '">' + esc(r.name) + (r.omni ? " ◆" : "") + '</span><div style="flex:1;display:flex;height:17px;border-radius:5px;overflow:hidden;background:' + TRACK + (r.omni ? ";outline:2px dashed #555;outline-offset:1px" : "") + '">' + seg + '</div></div>'; });
    return h + '<div style="margin-top:8px;font-size:11px">' + DOMS.map(d => '<span style="margin-right:12px"><span style="display:inline-block;width:10px;height:10px;background:' + TS_DOMC[d] + ';border-radius:2px;vertical-align:middle"></span> ' + d + '</span>').join("") + '<span style="margin-right:12px">◆ Omni = balanced benchmark</span></div>'; }
  function tsRadar(rows, maxv) { const cx = 160, cy = 150, R = 108, ang = { Executing: -90, Influencing: 0, "Relationship Building": 90, "Strategic Thinking": 180 };
    const pt = (d, v) => { const a = ang[d] * Math.PI / 180, r = R * (maxv ? v / maxv : 0); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
    let g = ""; [0.25, 0.5, 0.75, 1].forEach(f => { g += '<polygon points="' + DOMS.map(d => pt(d, maxv * f).join(",")).join(" ") + '" fill="none" stroke="' + LINE + '"/>'; });
    DOMS.forEach(d => { const e = pt(d, maxv); g += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0] + '" y2="' + e[1] + '" stroke="' + LINE + '"/>'; });
    rows.forEach((r, i) => { const col = r.omni ? "#333" : TEAM_PAL[i % TEAM_PAL.length]; const pts = DOMS.map(d => pt(d, r.s[d]).join(",")).join(" ");
      g += '<polygon points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="' + (r.omni ? 2.2 : 1.3) + '"' + (r.omni ? ' stroke-dasharray="5 3"' : ' stroke-opacity="0.72"') + '><title>' + esc(r.name) + '</title></polygon>'; });
    const lp = { Executing: [cx, cy - R - 6, "middle"], Influencing: [cx + R + 8, cy + 3, "start"], "Relationship Building": [cx, cy + R + 16, "middle"], "Strategic Thinking": [cx - R - 8, cy + 3, "end"] };
    DOMS.forEach(d => { const l = lp[d]; g += '<text x="' + l[0] + '" y="' + l[1] + '" font-size="10" font-weight="700" text-anchor="' + l[2] + '" fill="' + TS_DOMC[d] + '">' + d.replace("Relationship Building", "Rel. Building").replace("Strategic Thinking", "Strategic") + '</text>'; });
    return '<svg viewBox="-6 0 372 300" width="100%" style="max-width:360px;height:auto">' + g + '</svg>'; }
  function tsTable(people) { let maxCell = 0; people.forEach(p => DOMS.forEach(d => { if (p.s[d] > maxCell) maxCell = p.s[d]; }));
    const stats = {}; DOMS.forEach(d => { const v = people.map(p => p.s[d]); const mean = v.reduce((a, b) => a + b, 0) / (v.length || 1);
      const sd = v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (v.length - 1)) : 0; stats[d] = { mean, sd }; });
    const ranked = DOMS.slice().sort((a, b) => stats[b].mean - stats[a].mean); const LAB = ["Strongest", "Medium", "Good", "Weakest"]; const cmt = {}; ranked.forEach((d, i) => cmt[d] = LAB[i]);
    let h = '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:11.5px;white-space:nowrap"><thead><tr><th style="text-align:left;padding:4px 6px;position:sticky;left:0;background:' + PANEL + '">Domain</th>' +
      people.map(p => '<th style="padding:4px 5px;text-align:center;font-weight:600" title="' + esc(p.name) + '">' + esc(p.name.split(" ")[0]) + '<br><span class="mwtv-muted" style="font-weight:400;font-size:9.5px">' + esc((p.name.split(" ")[1] || "").slice(0, 6)) + '</span></th>').join("") +
      '<th style="padding:4px 6px;text-align:right">Mean</th><th style="padding:4px 6px;text-align:right">StdDev</th><th style="padding:4px 6px">Team</th></tr></thead><tbody>';
    DOMS.forEach(d => { h += '<tr><td style="padding:4px 6px;font-weight:700;position:sticky;left:0;background:' + PANEL + '"><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:' + TS_DOMC[d] + ';margin-right:5px"></span>' + d + '</td>' +
        people.map(p => '<td style="padding:4px 5px;text-align:center;background:' + tsHeat(p.s[d], maxCell) + ';color:#1a1a1a">' + Math.round(p.s[d]) + '</td>').join("") +
        '<td style="padding:4px 6px;text-align:right;font-weight:700">' + stats[d].mean.toFixed(1) + '</td><td style="padding:4px 6px;text-align:right">' + stats[d].sd.toFixed(1) + '</td>' +
        '<td style="padding:4px 6px"><span class="mwtv-pill" style="font-size:10px">' + cmt[d] + '</span></td></tr>'; });
    return h + '</tbody></table></div><div class="mwtv-muted" style="margin-top:6px">Mean &amp; StdDev are across the ' + people.length + ' selected people (Omni excluded). <b>Team</b> ranks the domains by mean: Strongest → Weakest.</div>'; }

  /* N = 10 (Top 10) or 34 (All). Omni = each domain gets an equal share of the same total. */
  function strengths(sfp, N) {
    N = N >= 34 ? 34 : 10;
    if (!sfp.length) return '<div class="mwtv"><div class="mwtv-muted">No Strengths results in this selection.</div></div>';
    const lab = N >= 34 ? "all 34 themes" : "top 10 themes";
    const total = Array.from({ length: N }, (_, i) => 34 - i).reduce((a, b) => a + b, 0);
    const people = sfp.map(p => ({ name: p.alias, s: sfW(p.strengths, N) }));
    const omni = { name: "Omni", omni: true, s: { Executing: total / 4, Influencing: total / 4, "Relationship Building": total / 4, "Strategic Thinking": total / 4 } };
    const rows = [omni].concat(people); let maxv = 0; rows.forEach(r => DOMS.forEach(d => { if (r.s[d] > maxv) maxv = r.s[d]; })); maxv = Math.ceil(maxv / 25) * 25 || 150;
    return '<div class="mwtv">' +
      '<div class="ci-two" style="margin-top:10px"><div><div class="ci-fld">Domain mix (weighted, ' + lab + ')</div>' + sfiDomainMix(sfp, N) + '</div><div><div class="ci-fld">' + (N >= 34 ? "Themes ranked across the team (weighted)" : "Most-common themes (in top 10)") + '</div>' + sfiTopThemes(sfp, N) + '</div></div>' +
      '<div class="ci-fld" style="margin-top:14px">Per-person domain breakdown (weighted)</div>' + sfiPerPerson(sfp, N) +
      (N < 34 ? '<div class="ci-fld" style="margin-top:14px">Coverage — themes in nobody’s top 10</div>' + sfiGaps(sfp, N) : "") +
      '<h4>Team Strengths <span class="mwtv-muted" style="font-weight:400">— ' + lab + ' weighted (35−rank) by domain, with the <b>Omni</b> balanced benchmark</span></h4>' +
      '<div class="ci-two" style="margin-top:4px"><div><div class="ci-fld">Domain mix per person (100%)</div>' + tsStacked(rows) + '</div><div><div class="ci-fld">Team shape (radar)</div>' + tsRadar(rows, maxv) + '</div></div>' +
      '<div class="ci-fld" style="margin-top:16px">Domain scores by person · heat-mapped</div>' + tsTable(people) + '</div>';
  }
  /* A Top 10 / All switch; onChange(N) is called with 10 or 34 */
  function nSwitch(N, id) { return '<span class="mwtv"><span class="mwtv-sw" id="' + id + '"><button type="button" data-n="10"' + (N < 34 ? ' class="on"' : "") + '>Top 10</button><button type="button" data-n="34"' + (N >= 34 ? ' class="on"' : "") + '>All 34</button></span></span>'; }

  /* ---------------- PDMMA (same drawing as the PDMMA Viewer's Team view) ---------------- */
  const PCOL = ["#e4572e", "#17bebb", "#76b041", "#ffc914", "#9c51b6", "#2e86de", "#d81159", "#8f5b3a", "#3d9970", "#f39237", "#5c6bc0", "#c2185b"];
  const MCOL = { "-1": "#c0c7d0", "0": "#d98b84", "1": "#e0a35c", "2": "#e3c45c", "3": "#b2c76a", "4": "#5fae86", "5": "#2f9e6a" };
  const mcol = v => v == null ? MCOL["-1"] : MCOL[String(Math.max(0, Math.min(5, Math.floor(v))))];
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  css.textContent += ".mwtv svg.mwr{max-width:100%;height:auto}.mwtv .mwr polygon.grid{fill:none;stroke:" + LINE + "}.mwtv .mwr line.axis{stroke:" + LINE + "}" +
    ".mwtv .mwr text.sp{fill:" + MUTED + ";font:700 11px " + MONO + "}.mwtv .mwr text.rg{fill:" + MUTED + ";font:9px " + MONO + ";opacity:.8}" +
    ".mwtv .mwr polygon.pT{fill:color-mix(in srgb," + ACC + " 18%,transparent);stroke:" + ACC + ";stroke-width:2.6;stroke-linejoin:round}" +
    ".mwtv .mwr polygon.pR{fill:none;stroke:#c0392b;stroke-width:1.8;stroke-dasharray:6 4;stroke-linejoin:round}.mwtv .mwsw.r{border-top:3px dashed #c0392b}" +
    ".mwtv .mwr polygon.pP{fill:none;stroke-width:1.5;stroke-linejoin:round}.mwtv .mwr polygon.pP.off{display:none}" +
    ".mwtv .mwrwrap{display:flex;gap:18px;flex-wrap:wrap;align-items:center;justify-content:center}.mwtv .mwleg{display:flex;flex-direction:column;gap:6px;font-size:12px;min-width:160px}" +
    ".mwtv .mwleg label{display:flex;gap:7px;align-items:center;cursor:pointer}.mwtv .mwsw{width:22px;border-top:3px solid " + ACC + "}" +
    ".mwtv table.mwheat{border-collapse:collapse;font-size:12px}.mwtv table.mwheat th,.mwtv table.mwheat td{padding:4px 3px;text-align:center;white-space:nowrap;border-bottom:1px solid " + LINE + "}" +
    ".mwtv table.mwheat th{font:700 10px " + MONO + ";color:" + MUTED + "}.mwtv table.mwheat .l{text-align:left}.mwtv table.mwheat td.c{color:#fff;font-weight:700;font-family:" + MONO + ";min-width:30px}" +
    ".mwtv .mwpp{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));column-gap:22px}" +
    ".mwtv,.mwtv *{-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
    "@media print{.mwtv .mwr polygon.pP.off{display:none}.mwtv .mwleg label input{display:none}.mwtv .mwpb,.mwtv .ci-two>div,.mwtv .mwrwrap,.mwtv table,.mwtv svg{break-inside:avoid}.mwtv .ci-fld{break-after:avoid}}";
  function pdRadar(kas, series, W) {
    const N = kas.length, cx = W / 2, cy = W / 2, R = Math.round(W * .36), ang = i => -Math.PI / 2 + i / N * 2 * Math.PI,
      pt = (i, v) => [cx + Math.max(0, v || 0) / 5 * R * Math.cos(ang(i)), cy + Math.max(0, v || 0) / 5 * R * Math.sin(ang(i))];
    let g = ""; for (let r = 1; r <= 5; r++) g += '<polygon class="grid" points="' + kas.map((_, i) => pt(i, r).join(",")).join(" ") + '"/><text class="rg" x="' + (cx + 4) + '" y="' + (pt(0, r)[1] + 3) + '">M' + r + '</text>';
    kas.forEach((a, i) => { const p = pt(i, 5), ca = Math.cos(ang(i)); g += '<line class="axis" x1="' + cx + '" y1="' + cy + '" x2="' + p[0] + '" y2="' + p[1] + '"/><text class="sp" x="' + (cx + (R + 16) * ca) + '" y="' + (cy + (R + 16) * Math.sin(ang(i)) + 3) + '" text-anchor="' + (Math.abs(ca) < .3 ? "middle" : ca > 0 ? "start" : "end") + '"><title>' + esc(a.name || "") + '</title>' + esc(a.abbr) + '</text>'; });
    series.forEach(s => { g += '<polygon class="' + s.cls + '" ' + (s.attrs || "") + ' points="' + s.vals.map((v, i) => pt(i, v).join(",")).join(" ") + '"><title>' + esc(s.title || "") + '</title></polygon>'; });
    return '<svg class="mwr" viewBox="0 0 ' + W + ' ' + W + '" width="' + W + '" height="' + W + '" role="img" aria-label="PDMMA team radar">' + g + '</svg>';
  }
  let PDN = 0;
  function pdmma(people, kas, opts) {
    opts = opts || {}; const named = opts.named !== false, id = opts.id || ("mwpd" + (++PDN));
    const ok = people.filter(p => p.ka && kas.some(k => p.ka[k.oid] != null));
    const K = kas.filter(k => ok.some(p => p.ka[k.oid] != null));
    if (!ok.length || K.length < 3) return '<div class="mwtv"><div class="mwtv-muted">No PDMMA results in this selection.</div></div>';
    const tm = K.map(k => mean(ok.map(p => p.ka[k.oid]).filter(v => v != null)));
    const series = named ? ok.map((p, j) => ({ cls: "pP off", attrs: 'data-r="' + j + '" style="stroke:' + PCOL[j % PCOL.length] + '"', title: p.alias, vals: K.map(k => p.ka[k.oid]) })) : [];
    series.push({ cls: "pT", title: "Team mean", vals: tm });
    const rq = opts.req ? K.map(k => opts.req[k.oid] != null ? +opts.req[k.oid] : null) : null, hasR = rq && rq.every(v => v != null);
    if (hasR) series.push({ cls: "pR", title: "Required", vals: rq });
    const leg = '<div class="mwleg"><div style="display:flex;gap:7px;align-items:center"><span class="mwsw"></span><b>Team mean</b> (current)</div>' + (hasR ? '<div style="display:flex;gap:7px;align-items:center"><span class="mwsw r"></span><b>Required</b></div>' : "") +
      (named ? ok.map((p, j) => '<label><input type="checkbox" data-r="' + j + '"><span class="mwsw" style="border-color:' + PCOL[j % PCOL.length] + '"></span>' + esc(p.alias) + '</label>').join("") : "") +
      '<div class="mwtv-muted">Centre = M0, rim = M5. ' + (named ? "Tick a name to overlay that person. " : "") + 'Hover a code for the Knowledge Area name.</div></div>';
    const all = ok.flatMap(p => K.map(k => p.ka[k.oid]).filter(v => v != null));
    let heat = "";
    if (named) {
      heat = '<div style="overflow-x:auto"><table class="mwheat"><thead><tr><th class="l">Person</th>' + K.map(k => '<th title="' + esc(k.name || "") + '">' + esc(k.abbr) + '</th>').join("") + '<th>Mean</th></tr></thead><tbody>' +
        ok.map(p => { const v = K.map(k => p.ka[k.oid]), m = mean(v.filter(x => x != null)); return '<tr><td class="l">' + esc(p.alias) + '</td>' + v.map(x => x == null ? '<td>—</td>' : '<td class="c" style="background:' + mcol(x) + '">' + x.toFixed(1) + '</td>').join("") + '<td class="c" style="background:' + mcol(m) + '">' + (m == null ? "—" : m.toFixed(1)) + '</td></tr>'; }).join("") +
        '<tr><td class="l"><b>Team mean</b></td>' + tm.map(m => '<td class="c" style="background:' + mcol(m) + '">' + m.toFixed(1) + '</td>').join("") + '<td class="c" style="background:' + mcol(mean(all)) + '">' + mean(all).toFixed(1) + '</td></tr></tbody></table></div>';
    }
    const order = K.map((k, i) => ({ k, m: tm[i] })).sort((a, b) => b.m - a.m);
    const bars = order.map(x => ciBar(x.k.abbr + " · " + (x.k.name || ""), x.m, 5, mcol(x.m), "M" + x.m.toFixed(1))).join("");
    return '<div class="mwtv" id="' + id + '"><div class="mwtv-muted" style="margin-bottom:6px">' + ok.length + ' ' + (ok.length === 1 ? "person" : "people") + ' with a PDMMA · team mean M' + mean(all).toFixed(1) + '</div>' +
      '<div class="ci-fld">Team profile across the Knowledge Areas</div><div class="mwrwrap">' + pdRadar(K, series, 420) + leg + '</div>' +
      (heat ? '<div class="ci-fld" style="margin-top:14px">Current mastery by person and Knowledge Area</div>' + heat : "") +
      '<div class="ci-fld" style="margin-top:14px">Where the team is strongest and weakest (team mean)</div>' + bars + '</div>';
  }
  function wire(root) {
    (root || document).querySelectorAll(".mwtv .mwleg input[data-r]").forEach(cb => cb.onchange = () => {
      const w = cb.closest(".mwtv"); const p = w && w.querySelector('polygon.pP[data-r="' + cb.dataset.r + '"]'); if (p) p.classList.toggle("off", !cb.checked); });
  }

  window.MWTV = { version: "1.1.1", thinking, strengths, pdmma, wire, nSwitch, TSI_C, TSI_NM, SFI_DOMC, TS_DOMC };
})();
