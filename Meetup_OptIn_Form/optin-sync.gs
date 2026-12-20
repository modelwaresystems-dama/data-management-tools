/**
 * DAMA South Africa: opt-in sync (runs inside Google, on every form submission)
 *
 * Version 1.1.0 · 2026-12-20 13:30 SAST (1.1.0: also reads opt-ins ticked on the certificate claim form)
 * Decisions: register "Link opt-ins to Meetup members" 1B 3B 4B 6A 8B 9A 10A 11A 12A.
 *
 * Every time someone submits the opt-in OR the unsubscribe form, this script:
 *   1. Reads the opt-ins, unsubscribes and the "Needs review" tab of the response sheet.
 *   2. Reads the Meetup roster (members.csv) from the private GitHub repo.
 *   3. Links each opt-in to a Meetup member: the member ID you typed in "Needs review",
 *      then a profile link, then a unique profile name, then a unique full name.
 *      Clashes and no-matches are listed in "Needs review" for you.
 *   4. Keeps a "Sync log" tab (email, member ID, how matched, status, welcomed at).
 *   5. Writes ONLY member IDs of opted-in people to the private repo
 *      (Meetup_Members/opted_in_ids.csv) for the Member Register badge. Emails stay in Google.
 *   6. Sends the welcome email from president@dama.org.za (a Gmail "Send mail as" address)
 *      when WELCOME_ENABLED is true, only to people who opt in after it was switched on.
 *   If anything fails, it emails you the error.
 *
 * Setup: see Meetup_OptIn_Form/README.md, section "Opt-in sync". Secrets live in
 * Project Settings → Script properties, never in this file.
 */
var SYNC_VERSION = '1.1.0';
var SHEET_ID = '1i59IEHlB3ynS03Cs0dXU1SrpifNrdg1pVuceTPLdYc0';
var TAB_OPTIN = 'Form responses 1', TAB_UNSUB = 'Form responses 2';
var TAB_REVIEW = 'Needs review', TAB_LOG = 'Sync log', TAB_CLAIMS = 'Certificate claims';
var REVIEW_HEADER = ['Email address', 'Full name', 'Meetup answer', 'Opted in', 'Why it needs you',
  'Candidates (member ID: location, joined)', 'Member ID (type here)', 'Status'];
var LOG_HEADER = ['Email address', 'Full name', 'Opted in', 'Member ID', 'How matched', 'Status', 'Welcomed at'];
var REPO = 'modelwaresystems-dama/modelware_app_storage', BRANCH = 'main';
var ROSTER_PATH = 'Meetup_Members/members.csv', IDS_PATH = 'Meetup_Members/opted_in_ids.csv';
var WORDING_URL = 'https://raw.githubusercontent.com/modelwaresystems-dama/data-management-tools/main/' +
  'Claude%20outputs/Meetup_OptIn_Wording_2026-12-18.md';
var MAX_SENDS_PER_RUN = 50;
var LINK_RE = /meetup\.com\/(?:[^\s\/?#]+\/){0,2}members\/(\d+)/i;

/* =========================== pure logic (tested in node) =========================== */
function norm_(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}
function normEmail_(s) { return String(s || '').trim().toLowerCase(); }
function colIdx_(header, needles) {
  var h = header.map(norm_);
  for (var n = 0; n < needles.length; n++) for (var i = 0; i < h.length; i++) if (h[i].indexOf(needles[n]) >= 0) return i;
  return -1;
}
function cellAt_(row, i) { return i < 0 || i >= row.length || row[i] == null ? '' : String(row[i]).trim(); }

/** roster rows (array of arrays, header first) -> {byId, byName} */
function indexRoster_(rows) {
  var h = rows[0], iId = colIdx_(h, ['member id']), iName = colIdx_(h, ['name']),
      iLoc = colIdx_(h, ['location']), iJoin = colIdx_(h, ['joined group']);
  var byId = {}, byName = {};
  for (var r = 1; r < rows.length; r++) {
    var id = cellAt_(rows[r], iId); if (!id) continue;
    byId[id] = { name: cellAt_(rows[r], iName), loc: cellAt_(rows[r], iLoc), joined: cellAt_(rows[r], iJoin) };
    var k = norm_(byId[id].name); (byName[k] = byName[k] || []).push(id);
  }
  return { byId: byId, byName: byName };
}
function candidatesText_(ids, byId) {
  var out = ids.slice(0, 6).map(function (id) { var m = byId[id]; return id + ': ' + (m.loc || '?') + ', joined ' + (m.joined || '?'); });
  if (ids.length > 6) out.push('+' + (ids.length - 6) + ' more');
  return out.join(' | ');
}
/** -> {id, how, why, cands} */
function matchOne_(fullName, meetup, typedId, prevManual, R) {
  typedId = String(typedId || '').replace(/\D/g, '');
  if (typedId) {
    if (R.byId[typedId]) return { id: typedId, how: 'chosen by you', why: '', cands: [] };
    return { id: '', how: '', why: 'The member ID you typed is not in the Meetup export', cands: [] };
  }
  if (prevManual && R.byId[prevManual]) return { id: prevManual, how: 'chosen by you', why: '', cands: [] };
  var m = LINK_RE.exec(meetup || '');
  if (m) {
    if (R.byId[m[1]]) return { id: m[1], how: 'profile link', why: '', cands: [] };
    return { id: '', how: '', why: 'Profile link not in the Meetup export (joined after your last download?)', cands: [] };
  }
  var tries = [[meetup, 'Meetup profile name'], [fullName, 'full name']];
  for (var t = 0; t < tries.length; t++) {
    var key = norm_(tries[t][0]); if (!key || key.indexOf('http') === 0) continue;
    var ids = R.byName[key] || [];
    if (ids.length === 1) return { id: ids[0], how: tries[t][1], why: '', cands: [] };
    if (ids.length > 1) return { id: '', how: '', why: ids.length + ' Meetup members are called "' + String(tries[t][0]).trim() + '"', cands: ids };
  }
  return { id: '', how: '', why: 'No Meetup member with this name', cands: [] };
}
/**
 * optinRows/unsubRows/reviewRows/logRows: arrays with header first. Timestamps are Date objects.
 * Returns {log: rows for Sync log (no header), review: rows for Needs review (no header)}.
 */
function buildSync_(optinRows, unsubRows, reviewRows, logRows, R, fmtDate) {
  var h = optinRows[0] || [];
  var iTs = colIdx_(h, ['timestamp']), iEmail = colIdx_(h, ['email']),
      iName = colIdx_(h, ['full name']), iMeet = colIdx_(h, ['meetup']);
  if (iEmail < 0) throw new Error('No email column on "' + TAB_OPTIN + '"');
  var unsub = {}, uh = unsubRows[0] || [], iU = colIdx_(uh, ['email']);
  for (var u = 1; u < unsubRows.length; u++) { var ue = normEmail_(cellAt_(unsubRows[u], iU)); if (ue) unsub[ue] = true; }
  var typed = {};
  if (reviewRows.length) {
    var rh = reviewRows[0], iRe = colIdx_(rh, ['email']), iRid = colIdx_(rh, ['type here']);
    for (var v = 1; v < reviewRows.length; v++) { var e = normEmail_(cellAt_(reviewRows[v], iRe)); if (e) typed[e] = cellAt_(reviewRows[v], iRid); }
  }
  var prev = {};
  for (var l = 1; l < logRows.length; l++) {
    prev[normEmail_(logRows[l][0])] = { id: cellAt_(logRows[l], 3), how: cellAt_(logRows[l], 4), welcomed: cellAt_(logRows[l], 6) };
  }
  var people = {}, order = [];
  for (var r = 1; r < optinRows.length; r++) {
    var row = optinRows[r], email = normEmail_(cellAt_(row, iEmail));
    if (!email || email.indexOf('@') < 0) continue;
    var ts = iTs >= 0 && row[iTs] instanceof Date ? row[iTs] : null;
    var p = people[email];
    if (!p) { p = people[email] = { email: email, ts: ts, name: '', meetup: '' }; order.push(email); }
    else if (ts && (!p.ts || ts < p.ts)) p.ts = ts;        // keep FIRST opt-in time
    p.name = cellAt_(row, iName) || p.name;                 // latest non-empty details win
    p.meetup = cellAt_(row, iMeet) || p.meetup;
  }
  var log = [], review = [];
  order.forEach(function (email) {
    var p = people[email], pv = prev[email] || {};
    var m = matchOne_(p.name, p.meetup, typed[email], pv.how === 'chosen by you' ? pv.id : '', R);
    var status = unsub[email] ? 'unsubscribed' : 'subscribed', when = p.ts ? fmtDate(p.ts) : '';
    log.push([email, p.name, when, m.id, m.how, status, pv.welcomed || '']);
    if (m.why || m.how === 'chosen by you') {
      review.push([email, p.name, p.meetup, when, m.why, m.cands.length ? candidatesText_(m.cands, R.byId) : '',
        typed[email] || (m.how === 'chosen by you' ? m.id : ''),
        m.id ? 'Linked' : (status === 'unsubscribed' ? 'Unsubscribed' : 'Waiting for you')]);
    }
  });
  return { log: log, review: review, people: people };
}
/**
 * 1.1.0: people who ticked the optional email-list box on the certificate claim form count as
 * opt-ins. Their claim rows are reshaped to the opt-in tab's columns and appended.
 */
function mergeClaimOptins_(optinRows, claimRows) {
  if (!claimRows || claimRows.length < 2 || !optinRows || !optinRows.length) return optinRows;
  var oh = optinRows[0], ch = claimRows[0];
  var iConsent = colIdx_(ch, ['email list']);
  if (iConsent < 0) return optinRows;
  var pick = [['timestamp', colIdx_(ch, ['timestamp'])], ['email', colIdx_(ch, ['email address'])],
    ['full name', colIdx_(ch, ['full name'])], ['meetup', colIdx_(ch, ['meetup'])], ['consent', iConsent]];
  var extra = [];
  for (var r = 1; r < claimRows.length; r++) {
    if (!cellAt_(claimRows[r], iConsent)) continue;
    var row = oh.map(function () { return ''; });
    pick.forEach(function (p) { var oi = colIdx_(oh, [p[0]]); if (oi >= 0 && p[1] >= 0) row[oi] = claimRows[r][p[1]]; });
    extra.push(row);
  }
  return optinRows.concat(extra);
}
function parseTemplate_(text) {
  var m = /<!--\s*welcome-email:start\s*-->([\s\S]*?)<!--\s*welcome-email:end\s*-->/.exec(text);
  if (!m) throw new Error('Welcome email markers not found in the wording doc');
  var s = /^Subject:\s*(.+)$/m.exec(m[1]), b = /```text\n([\s\S]*?)\n```/.exec(m[1]);
  if (!s || !b) throw new Error('Welcome email block needs a "Subject:" line and a ```text body');
  return { subject: s[1].trim(), body: b[1] };
}

/* =========================== Google side =========================== */
function props_() { return PropertiesService.getScriptProperties(); }

/** Run once after pasting the script and setting the Script properties. */
function setup() {
  if (!props_().getProperty('GITHUB_TOKEN')) throw new Error('Add the GITHUB_TOKEN script property first (README).');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'onFormSubmitSync') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('onFormSubmitSync').forSpreadsheet(SHEET_ID).onFormSubmit().create();
  Logger.log('Trigger installed: runs on every opt-in and unsubscribe submission.');
  syncNow();
}
function onFormSubmitSync(e) { syncNow(); }

/** Also safe to run by hand (e.g. after replacing members.csv or typing IDs in Needs review). */
function syncNow() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(120000)) { Logger.log('Another run is busy; skipped.'); return; }
  try { runSync_(); }
  catch (err) {
    Logger.log('FAILED: ' + err.stack);
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'DAMA opt-in sync failed',
      'The opt-in sync (v' + SYNC_VERSION + ') failed:\n\n' + err.stack +
      '\n\nRun syncNow from the Apps Script editor once it is fixed.');
  } finally { lock.releaseLock(); }
}

function runSync_() {
  var ss = SpreadsheetApp.openById(SHEET_ID), tz = ss.getSpreadsheetTimeZone();
  var fmt = function (d) { return Utilities.formatDate(d, tz, 'yyyy-MM-dd HH:mm'); };
  var reviewSh = ss.getSheetByName(TAB_REVIEW) || ss.insertSheet(TAB_REVIEW);
  var logSh = ss.getSheetByName(TAB_LOG) || ss.insertSheet(TAB_LOG);
  var values = function (sh) { return sh.getLastRow() ? sh.getDataRange().getValues() : []; };
  var R = indexRoster_(Utilities.parseCsv(ghGet_(ROSTER_PATH).text.replace(/^\uFEFF/, '')));
  var claimsSh = ss.getSheetByName(TAB_CLAIMS);
  var optins = mergeClaimOptins_(values(ss.getSheetByName(TAB_OPTIN)), claimsSh ? values(claimsSh) : []);
  var res = buildSync_(optins, values(ss.getSheetByName(TAB_UNSUB)),
    values(reviewSh).map(function (r) { return r.map(String); }), values(logSh), R, fmt);

  var welcomed = sendWelcomes_(res);                 // fills "Welcomed at" in res.log
  writeTab_(reviewSh, REVIEW_HEADER, res.review);
  writeTab_(logSh, LOG_HEADER, res.log);

  var ids = res.log.filter(function (r) { return r[3] && r[5] === 'subscribed'; })
    .map(function (r) { return r[3] + ',' + r[2]; });
  ghPutIfChanged_(IDS_PATH, 'member_id,opted_in_at\n' + ids.join('\n') + (ids.length ? '\n' : ''));
  Logger.log('sync v' + SYNC_VERSION + ': ' + res.log.length + ' opt-ins, ' + ids.length + ' linked and subscribed, ' +
    res.review.filter(function (r) { return r[7] === 'Waiting for you'; }).length + ' waiting for you, ' + welcomed + ' welcomed.');
}

function writeTab_(sh, header, rows) {
  var want = [header].concat(rows);
  var have = sh.getLastRow() ? sh.getDataRange().getDisplayValues() : [];
  if (JSON.stringify(have) === JSON.stringify(want.map(function (r) { return r.map(String); }))) return;
  sh.clearContents();
  sh.getRange(1, 1, want.length, header.length).setNumberFormat('@').setValues(want);
  sh.getRange(1, 1, 1, header.length).setFontWeight('bold');
  sh.setFrozenRows(1);
}

function sendWelcomes_(res) {
  var P = props_();
  if (String(P.getProperty('WELCOME_ENABLED')).toLowerCase() !== 'true') return 0;
  var goLive = P.getProperty('WELCOME_GO_LIVE');
  if (!goLive) {
    P.setProperty('WELCOME_GO_LIVE', new Date().toISOString());
    Logger.log('Welcome email switched on. Only people who opt in from now on get one.');
    return 0;
  }
  var from = P.getProperty('SEND_FROM') || 'president@dama.org.za';
  var unsubUrl = P.getProperty('UNSUBSCRIBE_URL') || '';
  if (GmailApp.getAliases().indexOf(from) < 0) throw new Error(from + ' is not a "Send mail as" address in this Gmail account. Add it (README) or change SEND_FROM. Nothing was sent.');
  if (unsubUrl.indexOf('https://') !== 0) throw new Error('UNSUBSCRIBE_URL script property is missing. Nothing was sent.');
  var start = new Date(goLive), tpl = null, sent = 0;
  for (var i = 0; i < res.log.length && sent < MAX_SENDS_PER_RUN; i++) {
    var row = res.log[i], p = res.people[row[0]];
    if (row[5] !== 'subscribed' || row[6] || !p.ts || p.ts <= start) continue;
    tpl = tpl || parseTemplate_(UrlFetchApp.fetch(WORDING_URL).getContentText());
    var first = (p.name.split(/\s+/)[0] || 'there');
    GmailApp.sendEmail(row[0], tpl.subject,
      tpl.body.split('{first_name}').join(first).split('{unsubscribe_link}').join(unsubUrl),
      { from: from, name: 'DAMA South Africa', replyTo: P.getProperty('REPLY_TO') || from });
    row[6] = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    sent++;
  }
  return sent;
}

/* ---------- GitHub (private repo) ---------- */
function ghUrl_(path) { return 'https://api.github.com/repos/' + REPO + '/contents/' + path.split('/').map(encodeURIComponent).join('/'); }
function ghHeaders_() { return { Authorization: 'Bearer ' + props_().getProperty('GITHUB_TOKEN'), 'X-GitHub-Api-Version': '2022-11-28' }; }
function ghGet_(path) {
  var meta = UrlFetchApp.fetch(ghUrl_(path) + '?ref=' + BRANCH, { headers: ghHeaders_(), muteHttpExceptions: true });
  if (meta.getResponseCode() === 404) return { text: '', sha: null };
  if (meta.getResponseCode() !== 200) throw new Error('GitHub ' + meta.getResponseCode() + ' reading ' + path + ': ' + meta.getContentText().slice(0, 200));
  var sha = JSON.parse(meta.getContentText()).sha;
  var h = ghHeaders_(); h.Accept = 'application/vnd.github.raw';
  var raw = UrlFetchApp.fetch(ghUrl_(path) + '?ref=' + BRANCH, { headers: h });
  return { text: raw.getContentText('UTF-8'), sha: sha };
}
function ghPutIfChanged_(path, text) {
  var cur = ghGet_(path);
  if (cur.text === text) return;
  var body = { message: 'Opt-in sync: update ' + path + ' [skip ci]', branch: BRANCH,
    content: Utilities.base64Encode(text, Utilities.Charset.UTF_8) };
  if (cur.sha) body.sha = cur.sha;
  var r = UrlFetchApp.fetch(ghUrl_(path), { method: 'put', contentType: 'application/json', headers: ghHeaders_(),
    payload: JSON.stringify(body), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('GitHub ' + r.getResponseCode() + ' writing ' + path + ': ' + r.getContentText().slice(0, 200));
}

if (typeof module !== 'undefined') module.exports = { norm_: norm_, matchOne_: matchOne_, indexRoster_: indexRoster_, buildSync_: buildSync_, mergeClaimOptins_: mergeClaimOptins_, parseTemplate_: parseTemplate_, LINK_RE: LINK_RE };
