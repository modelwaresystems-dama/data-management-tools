/**
 * DAMA South Africa: webinar attendance certificates (claim, match, email)
 *
 * Version 1.1.0 · 2026-12-30 12:15 SAST
 *   1.1.0: GitHub calls retry brief connection failures (3 retries, 2-15 s apart); a failure
 *          email goes out only when 3 runs in a row fail (about 45 minutes), or at once for an
 *          error retrying can't fix (token rejected, file missing). One email when it recovers.
 * Decisions (register "Webinar CPD certificates: decisions", 20 Dec 2026):
 *   1A certificate of attendance with hours + "evidence of CPD" line, no accredited points
 *   2B claimable for 2026 webinars and every webinar from now on
 *   3C Teams 45+ minutes where a Teams report exists, else your LinkedIn thank-you list,
 *      plus an attendance code you announce in the webinar (from now on)
 *   4A claim form with an optional opt-in box   5C you approve every claim in the Member Register
 *   6A scheduled length, rounded down to the half hour   7A DAMA SA, signed by you, from president@
 *   8A random certificate ID + public verify page   9A log in the private repo
 *
 * This file goes into the SAME Apps Script project as optin-sync.gs ("DAMA opt-in sync"),
 * as a second script file. It shares the GITHUB_TOKEN and SEND_FROM script properties.
 *
 * What it does:
 *   - certCreateClaimForm(): once. Builds the "Claim your attendance certificate" form on the
 *     email-list response sheet (new tab "Certificate claims") and a Google Slides template.
 *   - On every claim: checks the claim against confirmed attendance in the private repo,
 *     writes the claim WITHOUT the email to Meetup_Members/certificate_claims.csv for you to
 *     approve in the Member Register, and emails the claimant that it was received.
 *   - Every 15 minutes (certTick): refreshes the webinar list on the form, re-checks claims
 *     still waiting for attendance data, and emails the PDF certificate for every claim you
 *     issued in the Member Register (or a "could not confirm" note for one you rejected).
 * Emails never leave Google. If a run fails, it emails you the error.
 */
var CERT_VERSION = '1.1.0';
var CERT_RETRY_WAITS_MS = [2000, 5000, 15000];   // 1.1.0: waits between attempts of one GitHub call
var CERT_FAILS_BEFORE_EMAIL = 3;                // 1.1.0: consecutive failed runs before a connection failure is emailed
var CERT_SHEET_ID = '1i59IEHlB3ynS03Cs0dXU1SrpifNrdg1pVuceTPLdYc0';   // DAMA SA email list (Responses)
var CERT_TAB = 'Certificate claims', CERT_LOG_TAB = 'Certificate log';
var CERT_REPO = 'modelwaresystems-dama/modelware_app_storage', CERT_BRANCH = 'main';
var CERT_P = {
  att: 'Meetup_Members/derived/event_attendance.csv',
  events: 'Meetup_Members/derived/events.csv',
  codes: 'Meetup_Members/session_codes.csv',
  claims: 'Meetup_Members/certificate_claims.csv',
  certs: 'Meetup_Members/webinar_certificates.csv',
  sent: 'Meetup_Members/certificate_sent.csv'
};
var CERT_FROM_DATE = '2026-01-01';            // 2B
var CERT_MIN_TEAMS_MINUTES = 45;              // 3A/3C
var CERT_DEFAULT_HOURS = 1.5;                 // 6A when no Teams report gives the length
var CERT_VERIFY_URL = 'https://modelwaresystems-dama.github.io/data-management-tools/Webinar_Certificate_Verify/verify.html';
var CERT_MAX_SENDS = 40;
var CERT_LOG_HEADER = ['Claim ID', 'Submitted', 'Email address', 'Full name', 'Webinar', 'Status', 'Acknowledged at', 'Answered at', 'Certificate ID'];
var CERT_CLAIMS_HEADER = ['claim_id', 'submitted_at', 'name', 'meetup', 'webinar_date', 'webinar_title', 'code', 'status', 'evidence', 'member_id', 'session_id', 'hours'];
var CERT_CONSENT_TEXT =
  'I agree that DAMA South Africa may email me from president@dama.org.za event ' +
  'announcements and data management updates. I understand I can unsubscribe at any time.';
var CERT_Q = { email: 'Email address', name: 'Full name (as it appears on your certificate)',
  meetup: 'Meetup or LinkedIn profile link (optional, helps us find you)', webinar: 'Which webinar did you attend?',
  code: 'Attendance code (if one was announced in the webinar)', optin: 'DAMA South Africa email list (optional)' };

/* =========================== pure logic (tested in node) =========================== */
function certNorm_(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\([^)]*\)/g, ' ').replace(/[^a-z\s,'-]/g, ' ').replace(/['-]/g, '').replace(/\s+/g, ' ').trim();
}
/** keys a name can match on: full, first+last, and "Surname, First" turned round */
function certKeys_(s) {
  var n = certNorm_(s), keys = {};
  var forms = [n.replace(/,/g, ' ')];
  var m = /^([^,]+),\s*(.+)$/.exec(n); if (m) forms.push(m[2] + ' ' + m[1]);
  forms.forEach(function (f) {
    var t = f.split(' ').filter(function (x) { return x.length > 0; });
    if (!t.length) return;
    keys[t.join(' ')] = true;
    if (t.length > 2) keys[t[0] + ' ' + t[t.length - 1]] = true;
  });
  return Object.keys(keys);
}
function certCsv_(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  var rows = [], row = [], f = '', q = false;
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (ch !== '\r') f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  var h = rows.shift() || [];
  return rows.filter(function (r) { return r.length > 1 || r[0]; }).map(function (r) {
    var o = {}; h.forEach(function (k, i) { o[k.trim()] = (r[i] || '').trim(); }); return o;
  });
}
function certCsvOut_(header, rows) {
  var q = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return [header.join(',')].concat(rows.map(function (r) { return header.map(function (k) { return q(r[k]); }).join(','); })).join('\n') + '\n';
}
/** Teams span "HH:MM"→ hours, rounded down to the half hour (6A) */
function certHalfHours_(minutes) { var h = Math.floor(minutes / 30) / 2; return h > 0 ? h : CERT_DEFAULT_HOURS; }

/**
 * Builds the webinar list: one entry per date from CERT_FROM_DATE, titled with the Meetup event
 * title when a thank-you session is linked to one, else the Teams meeting title, plus any
 * future session you gave a code in session_codes.csv (date,title,code).
 * -> [{date, title, label, teams:bool, hours}]
 */
function certWebinars_(events, codes, teamsSpans) {
  var by = {};
  events.forEach(function (e) {
    if (!e.date || e.date < CERT_FROM_DATE || e.counted === 'no') return;
    var w = by[e.date] = by[e.date] || { date: e.date, title: '', teamsTitle: '', teams: false };
    if (e.source === 'teams') { w.teams = true; w.teamsTitle = w.teamsTitle || e.event; }
    else if (e.event && !w.title) w.title = e.event;
  });
  codes.forEach(function (c) {
    if (!c.date || c.date < CERT_FROM_DATE) return;
    var w = by[c.date] = by[c.date] || { date: c.date, title: '', teamsTitle: '', teams: false };
    if (c.title) w.title = c.title;
    if (+c.hours > 0) w.hours = +c.hours;
  });
  return Object.keys(by).sort().reverse().map(function (d) {
    var w = by[d], title = w.title || w.teamsTitle || 'DAMA South Africa webinar';
    var span = teamsSpans[d], set = +(w.hours || 0);
    return { date: d, title: title, label: d + ' · ' + title, teams: w.teams,
      hours: set > 0 ? set : (span ? certHalfHours_(span) : CERT_DEFAULT_HOURS) };
  });
}
/** the date out of a dropdown label "2026-10-19 · Title" */
function certLabelDate_(label) { var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(label || '')); return m ? m[1] : ''; }

/**
 * Checks one claim. att = event_attendance rows; codes = {date: code}; webinar = entry from certWebinars_.
 * -> {status: 'matched'|'review'|'waiting', evidence, member_id, session_id, code}
 * status 'matched' means the evidence rule is met; you still approve it (5C).
 */
function certCheck_(claim, att, codes, webinar) {
  var date = webinar ? webinar.date : certLabelDate_(claim.webinar);
  var out = { status: 'review', evidence: '', member_id: '', session_id: '', code: 'none' };
  var want = codes[date] ? String(codes[date]).trim().toLowerCase() : '';
  var given = String(claim.code || '').trim().toLowerCase();
  if (want) out.code = !given ? 'missing' : (given === want ? 'correct' : 'wrong');
  else if (given) out.code = 'not set for this webinar';
  var rows = att.filter(function (r) { return r.date === date && r.counted !== 'no'; });
  if (!rows.length) {
    out.status = 'waiting';
    out.evidence = out.code === 'correct' ? 'attendance code correct; attendance lists not in yet' : 'no attendance data for this date yet';
    return out;
  }
  var mid = (/meetup\.com\/(?:[^\s\/?#]+\/){0,2}members\/(\d+)/i.exec(claim.meetup || '') || [])[1] || '';
  var ck = {}; certKeys_(claim.name).forEach(function (k) { ck[k] = true; });
  var hit = function (r) {
    if (mid && r.member_id === mid) return true;
    return certKeys_(r.name).some(function (k) { return ck[k]; });
  };
  var teams = rows.filter(function (r) { return r.source === 'teams'; });
  var li = rows.filter(function (r) { return r.source !== 'teams'; });
  var tHit = teams.filter(hit), lHit = li.filter(hit);
  var best = tHit.sort(function (a, b) { return (+b.minutes || 0) - (+a.minutes || 0); })[0];
  if (best) { out.member_id = best.member_id; out.session_id = best.session_id; }
  else if (lHit[0]) { out.member_id = lHit[0].member_id; out.session_id = lHit[0].session_id; }
  if (teams.length) {
    if (best && (+best.minutes || 0) >= CERT_MIN_TEAMS_MINUTES) { out.status = 'matched'; out.evidence = 'Teams ' + best.minutes + ' min'; }
    else if (best) out.evidence = 'Teams only ' + (best.minutes || '?') + ' min (under ' + CERT_MIN_TEAMS_MINUTES + ')';
    else if (lHit[0]) out.evidence = 'in your thank-you list but not in the Teams report';
    else out.evidence = 'name not in the Teams report';
  } else {
    if (lHit[0]) { out.status = 'matched'; out.evidence = 'LinkedIn thank-you list'; }
    else out.evidence = 'name not in your thank-you list';
  }
  if (out.code === 'wrong' || out.code === 'missing') { out.status = 'review'; out.evidence += '; attendance code ' + out.code; }
  else if (out.code === 'correct') out.evidence += '; code correct';
  if (out.status === 'review' && out.code === 'correct' && !best && !lHit[0]) out.evidence = 'attendance code correct, name not in the lists';
  return out;
}

/** 1.1.0: true for failures that a later attempt can fix (network blips, GitHub 429/5xx) */
function certIsTransient_(msg) {
  return /Address unavailable|DNS error|timed out|timeout|Service (temporarily )?unavailable|Bad Gateway|unexpected error|Exception: Request failed|GitHub (429|5\d\d)\b/i.test(String(msg || ''));
}
/**
 * 1.1.0: calls fn(); on a transient failure (thrown error, or a result with a 429/5xx code) waits
 * and tries again, once per entry in waits. sleep(ms) is injected so node tests run instantly.
 */
function certRetry_(fn, waits, sleep) {
  for (var i = 0; ; i++) {
    var res, err = null;
    try { res = fn(); } catch (e) { err = e; }
    var code = !err && res && typeof res.getResponseCode === 'function' ? res.getResponseCode() : 0;
    var retryable = err ? certIsTransient_(err.message || err) : (code === 429 || code >= 500);
    if (!retryable || i >= waits.length) { if (err) throw err; return res; }
    sleep(waits[i]);
  }
}
/**
 * 1.1.0: what to do after a run. state = {fails, since, mailedAt}; returns the new state and
 * whether to send a failure email or a recovered email.
 */
function certAfterRun_(state, ok, errMsg, now) {
  var st = { fails: state.fails || 0, since: state.since || 0, mailedAt: state.mailedAt || 0 };
  if (ok) {
    var recovered = st.mailedAt > 0;
    return { state: { fails: 0, since: 0, mailedAt: 0 }, sendFailure: false, sendRecovered: recovered };
  }
  st.fails += 1; if (!st.since) st.since = now;
  var due = certIsTransient_(errMsg) ? st.fails >= CERT_FAILS_BEFORE_EMAIL : true;
  var throttled = st.mailedAt && now - st.mailedAt < 6 * 3600 * 1000;   // at most one failure email per 6 hours
  var send = due && !throttled;
  if (send) st.mailedAt = now;
  return { state: st, sendFailure: send, sendRecovered: false };
}

/** random certificate ID like DSA-7K3M-Q9TX-2BFW (alphabet without 0 O 1 I L) */
function certNewId_(rand) {
  var A = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', s = '';
  for (var i = 0; i < 12; i++) s += A.charAt(Math.floor(rand() * A.length));
  return 'DSA-' + s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8);
}

/* =========================== Google side =========================== */
function certProps_() { return PropertiesService.getScriptProperties(); }

/** Run ONCE: builds the claim form on the response sheet and a Slides certificate template. */
function certCreateClaimForm() {
  var ss = SpreadsheetApp.openById(CERT_SHEET_ID);
  var form = FormApp.create('Claim your DAMA South Africa attendance certificate');
  form.setDescription(
    'Attended a DAMA South Africa webinar? Claim a Certificate of Attendance, which you may submit as evidence ' +
    'of continuing professional development. We check your claim against the webinar attendance and email the ' +
    'certificate to the address you give. We use that address only to send your certificate, unless you also ' +
    'join our email list below.');
  try { form.setEmailCollectionType(FormApp.EmailCollectionType.DO_NOT_COLLECT); } catch (e) { form.setCollectEmail(false); }
  try { form.setRequireLogin(false); } catch (e) {}
  form.setLimitOneResponsePerUser(false); form.setAllowResponseEdits(false); form.setShowLinkToRespondAgain(true);
  form.setPublishingSummary(false); form.setProgressBar(false);
  form.setConfirmationMessage('Thank you. We have your claim and will email your certificate once we have confirmed ' +
    'your attendance, usually within a few days. Attended another webinar? Submit the form again for each one.');
  form.addTextItem().setTitle(CERT_Q.email).setRequired(true)
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().setHelpText('Please enter a valid email address.').build());
  form.addTextItem().setTitle(CERT_Q.name).setRequired(true)
    .setHelpText('Use the name you joined the webinar with, so we can find you in the attendance list.');
  form.addTextItem().setTitle(CERT_Q.meetup).setRequired(false);
  form.addListItem().setTitle(CERT_Q.webinar).setRequired(true).setChoiceValues(['(the list fills in automatically)']);
  form.addTextItem().setTitle(CERT_Q.code).setRequired(false);
  var opt = form.addCheckboxItem(); opt.setTitle(CERT_Q.optin).setRequired(false)
    .setChoices([opt.createChoice(CERT_CONSENT_TEXT)]);
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush(); Utilities.sleep(3000);
  var tab = ss.getSheets().filter(function (sh) { var u = sh.getFormUrl(); return u && u.indexOf(form.getId()) >= 0; })[0];
  if (tab) tab.setName(CERT_TAB);
  var tpl = certCreateTemplate_();
  var P = certProps_();
  P.setProperty('CERT_FORM_ID', form.getId());
  P.setProperty('CERT_TEMPLATE_ID', tpl.getId());
  Logger.log('Certificates v' + CERT_VERSION);
  Logger.log('CLAIM LINK (use in the webinar chat, thank-you comment, Meetup event and Meetup message): ' + form.getPublishedUrl());
  try { Logger.log('Claim short link: ' + form.shortenFormUrl(form.getPublishedUrl())); } catch (e) {}
  Logger.log('Form edit link: ' + form.getEditUrl());
  Logger.log('Certificate template (add your signature image and logo here): ' + tpl.getUrl());
  Logger.log('Next: run certSetup.');
}

function certCreateTemplate_() {
  var deck = SlidesApp.create('DAMA SA webinar certificate template');
  var s = deck.getSlides()[0]; s.getPageElements().forEach(function (e) { e.remove(); });
  var W = deck.getPageWidth(), H = deck.getPageHeight();
  var red = '#c8102e', ink = '#1d2433', grey = '#5d6678';
  s.getBackground().setSolidFill('#ffffff');
  s.insertShape(SlidesApp.ShapeType.RECTANGLE, 0, 0, W, 14).getFill().setSolidFill(red);
  s.insertShape(SlidesApp.ShapeType.RECTANGLE, 0, H - 14, W, 14).getFill().setSolidFill(red);
  var box = function (text, top, h, size, bold, color) {
    var t = s.insertTextBox(text, 40, top, W - 80, h); var st = t.getText().getTextStyle();
    st.setFontFamily('Arial').setFontSize(size).setBold(!!bold).setForegroundColor(color || ink);
    t.getText().getParagraphStyle().setParagraphAlignment(SlidesApp.ParagraphAlignment.CENTER); return t;
  };
  box('DAMA SOUTH AFRICA', 34, 24, 14, true, red);
  box('Certificate of Attendance', 62, 44, 30, true);
  box('This certifies that', 116, 22, 13, false, grey);
  box('{{name}}', 140, 40, 26, true);
  box('attended the webinar', 186, 22, 13, false, grey);
  box('{{webinar}}', 210, 50, 17, true);
  box('{{date}}  ·  {{hours}} hours', 262, 24, 14);
  box('This certificate may be submitted as evidence of continuing professional development.', 292, 22, 10, false, grey);
  s.insertLine(SlidesApp.LineCategory.STRAIGHT, W / 2 - 110, H - 78, W / 2 + 110, H - 78).getLineFill().setSolidFill(ink);
  box('Howard Diesel, President, DAMA South Africa', H - 74, 20, 11, true);
  box('Certificate ID {{id}}  ·  verify at {{verify}}', H - 46, 20, 8, false, grey);
  deck.saveAndClose();
  return DriveApp.getFileById(deck.getId());
}

/** Run once after certCreateClaimForm: installs the triggers and runs one tick. */
function certSetup() {
  if (!certProps_().getProperty('GITHUB_TOKEN')) throw new Error('GITHUB_TOKEN script property is missing (see optin-sync setup).');
  if (!certProps_().getProperty('CERT_FORM_ID')) throw new Error('Run certCreateClaimForm first.');
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'certOnSubmit' || t.getHandlerFunction() === 'certTick') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('certOnSubmit').forSpreadsheet(CERT_SHEET_ID).onFormSubmit().create();
  ScriptApp.newTrigger('certTick').timeBased().everyMinutes(15).create();
  Logger.log('Triggers installed: on every claim, and every 15 minutes.');
  certTick();
}
function certOnSubmit(e) {
  try { if (e && e.range && e.range.getSheet().getName() !== CERT_TAB) return; } catch (x) {}
  certTick();
}
function certTick() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(120000)) { Logger.log('Another run is busy; skipped.'); return; }
  var P = certProps_(), ok = true, msg = '', stack = '';
  try { certRun_(); }
  catch (err) { ok = false; msg = String(err.message || err); stack = err.stack || msg; Logger.log('FAILED: ' + stack); }
  finally { lock.releaseLock(); }
  var prev = { fails: +P.getProperty('CERT_FAILS') || 0, since: +P.getProperty('CERT_FAIL_SINCE') || 0,
    mailedAt: +P.getProperty('CERT_LAST_ERROR_MAIL') || 0 };
  var r = certAfterRun_(prev, ok, msg, Date.now());
  P.setProperties({ CERT_FAILS: String(r.state.fails), CERT_FAIL_SINCE: String(r.state.since), CERT_LAST_ERROR_MAIL: String(r.state.mailedAt) });
  var me = Session.getEffectiveUser().getEmail(), tz = Session.getScriptTimeZone();
  if (r.sendFailure) {
    MailApp.sendEmail(me, 'DAMA certificate claims failed',
      'The certificate script (v' + CERT_VERSION + ') has failed ' + r.state.fails + ' run(s) in a row since ' +
      Utilities.formatDate(new Date(r.state.since), tz, 'd MMM HH:mm') + (certIsTransient_(msg) ?
      ', each after retrying. It keeps trying every 15 minutes.' : '. Retrying will not fix this one.') +
      '\n\nLast error:\n' + stack +
      '\n\nClaims are kept in the sheet and nothing is lost. You get one email when it recovers.');
  } else if (r.sendRecovered) {
    MailApp.sendEmail(me, 'DAMA certificate claims recovered',
      'The certificate script (v' + CERT_VERSION + ') is running normally again. Nothing was lost.');
  } else if (!ok) Logger.log('Failure ' + r.state.fails + ' in a row; no email yet.');
}

function certRun_() {
  var P = certProps_(), ss = SpreadsheetApp.openById(CERT_SHEET_ID), tz = ss.getSpreadsheetTimeZone();
  var stamp = function (d) { return Utilities.formatDate(d || new Date(), tz, 'yyyy-MM-dd HH:mm'); };
  var att = certCsv_(certGh_(CERT_P.att).text), events = certCsv_(certGh_(CERT_P.events).text);
  var codesRows = certCsv_(certGh_(CERT_P.codes).text), codes = {};
  codesRows.forEach(function (c) { if (c.date && c.code) codes[c.date] = c.code; });
  var spans = certTeamsSpans_(events);
  var webinars = certWebinars_(events, codesRows, spans), byLabel = {}, byDate = {};
  webinars.forEach(function (w) { byLabel[w.label] = w; byDate[w.date] = w; });
  certRefreshDropdown_(webinars);

  var claimSh = ss.getSheetByName(CERT_TAB);
  if (!claimSh) throw new Error('No "' + CERT_TAB + '" tab. Run certCreateClaimForm first.');
  var logSh = ss.getSheetByName(CERT_LOG_TAB) || ss.insertSheet(CERT_LOG_TAB);
  var vals = claimSh.getLastRow() > 1 ? claimSh.getDataRange().getValues() : [];
  var h = (vals[0] || []).map(String), col = function (t) { return h.indexOf(t); };
  var iTs = col('Timestamp'), iE = col(CERT_Q.email), iN = col(CERT_Q.name), iM = col(CERT_Q.meetup), iW = col(CERT_Q.webinar), iC = col(CERT_Q.code);
  var logVals = logSh.getLastRow() > 1 ? logSh.getDataRange().getDisplayValues().slice(1) : [];
  var log = {}; logVals.forEach(function (r) { log[r[0]] = r; });

  var claims = [], logOut = [];
  for (var r = 1; r < vals.length; r++) {
    var row = vals[r], ts = row[iTs] instanceof Date ? row[iTs] : new Date(row[iTs]);
    var email = String(row[iE] || '').trim().toLowerCase(); if (!email) continue;
    var id = 'C' + Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, ts.toISOString() + '|' + email)
      .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('').slice(0, 10);
    var claim = { name: String(row[iN] || '').trim(), meetup: String(row[iM] || '').trim(), webinar: String(row[iW] || ''), code: String(row[iC] || '') };
    var w = byLabel[claim.webinar] || byDate[certLabelDate_(claim.webinar)];
    var chk = certCheck_(claim, att, codes, w);
    claims.push({ claim_id: id, submitted_at: stamp(ts), name: claim.name, meetup: claim.meetup,
      webinar_date: w ? w.date : certLabelDate_(claim.webinar), webinar_title: w ? w.title : claim.webinar,
      code: chk.code, status: chk.status, evidence: chk.evidence, member_id: chk.member_id, session_id: chk.session_id,
      hours: w ? w.hours : CERT_DEFAULT_HOURS });
    var prev = log[id] || [];
    logOut.push([id, stamp(ts), email, claim.name, claim.webinar, chk.status, prev[6] || '', prev[7] || '', prev[8] || '']);
  }
  certPutIfChanged_(CERT_P.claims, certCsvOut_(CERT_CLAIMS_HEADER, claims), 'Certificate claims: update');

  // acknowledgements + answers
  var from = P.getProperty('SEND_FROM') || 'president@dama.org.za';
  var canSend = GmailApp.getAliases().indexOf(from) >= 0 || Session.getEffectiveUser().getEmail() === from;
  var decided = {}; certCsv_(certGh_(CERT_P.certs).text).forEach(function (c) { decided[c.claim_id] = c; });
  var sentFile = certGh_(CERT_P.sent), sentRows = certCsv_(sentFile.text), sent = {};
  sentRows.forEach(function (s) { sent[s.claim_id] = s; });
  var budget = CERT_MAX_SENDS, newSent = [];
  if (!canSend) Logger.log(from + ' is not a Send mail as address here; nothing sent this run.');
  logOut.forEach(function (L) {
    if (!canSend || budget <= 0) return;
    var id = L[0], email = L[2], first = (L[3].split(/\s+/)[0] || 'there'), d = decided[id];
    if (!L[6]) {
      GmailApp.sendEmail(email, 'We have your DAMA South Africa certificate claim',
        'Hi ' + first + ',\n\nThank you for claiming your attendance certificate for "' + L[4].replace(/^\d{4}-\d{2}-\d{2} · /, '') +
        '". We check every claim against the webinar attendance and will email your certificate once it is confirmed, usually within a few days.\n\n' +
        'DAMA South Africa\n' + from, { from: from, name: 'DAMA South Africa' });
      L[6] = stamp(); budget--;
    }
    if (d && !sent[id] && budget > 0) {
      if (d.status === 'issued') {
        var pdf = certPdf_(d);
        GmailApp.sendEmail(email, 'Your DAMA South Africa certificate of attendance',
          'Hi ' + first + ',\n\nThank you for joining "' + d.webinar_title + '" on ' + d.webinar_date + '. Your Certificate of Attendance (' +
          d.hours + ' hours) is attached. You may submit it as evidence of continuing professional development.\n\n' +
          'Anyone can check it is genuine at ' + CERT_VERIFY_URL + '#' + d.cert_id + '\n\nDAMA South Africa\n' + from,
          { from: from, name: 'DAMA South Africa', attachments: [pdf] });
      } else if (d.status === 'rejected') {
        GmailApp.sendEmail(email, 'Your DAMA South Africa certificate claim',
          'Hi ' + first + ',\n\nWe could not confirm your attendance at "' + (d.webinar_title || L[4]) + '" from the attendance records, so we ' +
          'have not issued a certificate. If you did attend, perhaps under a different name or from a colleague\'s connection, just reply to ' +
          'this email and we will look again.\n\nDAMA South Africa\n' + from, { from: from, name: 'DAMA South Africa' });
      } else return;
      sent[id] = { claim_id: id, cert_id: d.cert_id || '', status: d.status, sent_at: stamp() };
      newSent.push(sent[id]); L[7] = sent[id].sent_at; L[8] = d.cert_id || ''; budget--;
    } else if (sent[id]) { L[7] = L[7] || sent[id].sent_at; L[8] = L[8] || sent[id].cert_id; }
  });
  if (newSent.length) certPutIfChanged_(CERT_P.sent, certCsvOut_(['claim_id', 'cert_id', 'status', 'sent_at'], sentRows.concat(newSent)), 'Certificates: record sent emails');
  logSh.clearContents();
  logSh.getRange(1, 1, logOut.length + 1, CERT_LOG_HEADER.length).setNumberFormat('@').setValues([CERT_LOG_HEADER].concat(logOut));
  logSh.getRange(1, 1, 1, CERT_LOG_HEADER.length).setFontWeight('bold'); logSh.setFrozenRows(1);
  Logger.log('certificates v' + CERT_VERSION + ': ' + claims.length + ' claims, ' + newSent.length + ' answered this run, ' + webinars.length + ' webinars on the form.');
}

/** meeting length per date from Teams sessions (events.csv length_min, build_attendance 1.4.0+) */
function certTeamsSpans_(events) {
  var out = {};
  events.forEach(function (e) {
    var m = +e.length_min || 0;
    if (e.source === 'teams' && m > (out[e.date] || 0)) out[e.date] = m;
  });
  return out;
}

function certRefreshDropdown_(webinars) {
  var P = certProps_(), form = FormApp.openById(P.getProperty('CERT_FORM_ID'));
  var item = form.getItems(FormApp.ItemType.LIST).filter(function (i) { return i.getTitle() === CERT_Q.webinar; })[0];
  if (!item) return;
  var want = webinars.map(function (w) { return w.label; });
  var have = item.asListItem().getChoices().map(function (c) { return c.getValue(); });
  if (want.length && JSON.stringify(want) !== JSON.stringify(have)) item.asListItem().setChoiceValues(want);
}

function certPdf_(d) {
  var P = certProps_(), tplId = P.getProperty('CERT_TEMPLATE_ID');
  var folderId = P.getProperty('CERT_FOLDER_ID'), folder;
  try { folder = folderId ? DriveApp.getFolderById(folderId) : null; } catch (e) { folder = null; }
  if (!folder) { folder = DriveApp.createFolder('DAMA SA webinar certificates'); P.setProperty('CERT_FOLDER_ID', folder.getId()); }
  var copy = DriveApp.getFileById(tplId).makeCopy('tmp ' + d.cert_id, folder), deck = SlidesApp.openById(copy.getId());
  var dt = new Date(d.webinar_date + 'T12:00:00Z');
  var nice = Utilities.formatDate(dt, 'Africa/Johannesburg', 'd MMMM yyyy');
  var map = { '{{name}}': d.name, '{{webinar}}': d.webinar_title, '{{date}}': nice, '{{hours}}': String(d.hours),
    '{{id}}': d.cert_id, '{{verify}}': CERT_VERIFY_URL.replace(/^https:\/\//, '') };
  Object.keys(map).forEach(function (k) { deck.replaceAllText(k, map[k]); });
  deck.saveAndClose();
  var blob = copy.getAs('application/pdf').setName(d.name + ' - ' + d.webinar_date + ' - DAMA SA certificate.pdf');
  folder.createFile(blob); copy.setTrashed(true);
  return blob;
}

/* ---------- GitHub (private repo) ---------- */
function certGhUrl_(path) { return 'https://api.github.com/repos/' + CERT_REPO + '/contents/' + path.split('/').map(encodeURIComponent).join('/'); }
function certGhHeaders_() { return { Authorization: 'Bearer ' + certProps_().getProperty('GITHUB_TOKEN'), 'X-GitHub-Api-Version': '2022-11-28' }; }
function certFetch_(url, opts) {   // 1.1.0: every GitHub call retries brief failures
  return certRetry_(function () { return UrlFetchApp.fetch(url, opts); }, CERT_RETRY_WAITS_MS, function (ms) { Utilities.sleep(ms); });
}
function certGh_(path) {
  var meta = certFetch_(certGhUrl_(path) + '?ref=' + CERT_BRANCH, { headers: certGhHeaders_(), muteHttpExceptions: true });
  if (meta.getResponseCode() === 404) return { text: '', sha: null };
  if (meta.getResponseCode() !== 200) throw new Error('GitHub ' + meta.getResponseCode() + ' reading ' + path + ': ' + meta.getContentText().slice(0, 200));
  var sha = JSON.parse(meta.getContentText()).sha, h = certGhHeaders_(); h.Accept = 'application/vnd.github.raw';
  h = { headers: h, muteHttpExceptions: true };
  var raw = certFetch_(certGhUrl_(path) + '?ref=' + CERT_BRANCH, h);
  if (raw.getResponseCode() !== 200) throw new Error('GitHub ' + raw.getResponseCode() + ' reading ' + path);
  return { text: raw.getContentText('UTF-8'), sha: sha };
}
function certPutIfChanged_(path, text, msg) {
  var cur = certGh_(path); if (cur.text === text) return;
  var body = { message: msg + ' [skip ci]', branch: CERT_BRANCH, content: Utilities.base64Encode(text, Utilities.Charset.UTF_8) };
  if (cur.sha) body.sha = cur.sha;
  var r = certFetch_(certGhUrl_(path), { method: 'put', contentType: 'application/json', headers: certGhHeaders_(), payload: JSON.stringify(body), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('GitHub ' + r.getResponseCode() + ' writing ' + path + ': ' + r.getContentText().slice(0, 200));
}

if (typeof module !== 'undefined') module.exports = { certNorm_: certNorm_, certKeys_: certKeys_, certCsv_: certCsv_, certCsvOut_: certCsvOut_,
  certWebinars_: certWebinars_, certCheck_: certCheck_, certNewId_: certNewId_, certLabelDate_: certLabelDate_, certHalfHours_: certHalfHours_, certTeamsSpans_: certTeamsSpans_,
  certIsTransient_: certIsTransient_, certRetry_: certRetry_, certAfterRun_: certAfterRun_ };
