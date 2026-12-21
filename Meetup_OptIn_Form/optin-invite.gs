/**
 * DAMA South Africa: one-time opt-in invitation to webinar attendees (decision 12A)
 *
 * Version 1.1.0 · 2026-12-21 13:45 SAST (1.1.0: Bounced and Skip statuses, bounced_log.csv)
 * Register "One-time opt-in invite to Teams attendees: decisions" (21 Dec 2026), all A:
 *   i1 every Teams attendee with an email, except Modelware addresses
 *   i2 this script sends from president@ only the rows you tick in the "Invites" tab
 *   i3 candidates come from the private repo; each send is logged here AND as a one-way
 *      hash in Meetup_Members/invited_log.csv, so nobody can be offered twice (POPIA s69)
 *   i4 batches of 25 (at most 25 emails per run)
 *   i5 the wording below, with the February 2027 Thursday series added (your comment)
 *
 * This file goes into the SAME Apps Script project as optin-sync.gs ("DAMA opt-in sync"),
 * as another script file. It uses that file's helpers (ghGet_, props_, norm_, normEmail_,
 * colIdx_) and its script properties (GITHUB_TOKEN, SEND_FROM, UNSUBSCRIBE_URL, REPLY_TO).
 *
 * Functions you run (Run menu in the Apps Script editor):
 *   inviteRefresh()      fills/updates the "Invites" tab from the private repo. Safe to rerun.
 *   inviteSendTest()     sends ONE sample invitation to you, so you see exactly what goes out.
 *   inviteSendApproved() sends the rows you ticked (max 25 per run), logs them, never twice.
 * Emails stay in Google and in the private repo. Nothing is sent without your tick.
 *
 * Statuses you can type in the Status column (1.1.0):
 *   bounced ...   the invitation bounced (type e.g. "bounced 5.4.1"). inviteRefresh then adds the
 *                 address, as a one-way hash, to Meetup_Members/bounced_log.csv; the Member Register
 *                 shows a "Bounced" badge and nothing in this project emails that address again.
 *   skip ...      never send this row (e.g. "skip: DAMA International"). Kept on every refresh.
 */
var INVITE_VERSION = '1.1.0';
var INVITE_TAB = 'Invites', INVITE_BATCH = 25;
var INVITE_CANDIDATES = 'Meetup_Members/derived/invite_candidates.csv';
var INVITE_LOG = 'Meetup_Members/invited_log.csv', BOUNCE_LOG = 'Meetup_Members/bounced_log.csv';
var INVITE_OPTIN_URL = 'https://forms.gle/c3enZ4Ef3AFSwzuv5';
var INVITE_HEADER = ['Approve', 'Email address', 'First name', 'Last webinar', 'Last date', 'Sessions',
  'Member ID', 'Batch', 'Status', 'Sent at'];
var INVITE_SUBJECT = 'Thanks for joining the DAMA SA webinar: may we keep you posted?';
var INVITE_BODY = [
  'Hi {first_name},',
  '',
  'Thank you for joining the {session} webinar on {date}. DAMA South Africa runs free webinars every month on data management, data modelling and governance.',
  '',
  'Our next series is "A Data & AI Practitioners Playbook to Measure and Monitor your AI Use-Case Portfolio": four consecutive Thursdays from 4 February 2027, 4 to 5pm SAST.',
  '',
  'Would you like us to email you the invitations, recordings and attendance certificates? If so, please say yes here: {optin_link} (it takes 30 seconds).',
  '',
  'If you don\'t, you need do nothing. This is the only email you will get from us about it, and we won\'t add you to any list. If you\'ve already said yes, please ignore this.',
  '',
  'Kind regards,',
  'Howard Diesel',
  'President, DAMA South Africa',
  '',
  '--',
  'You\'re receiving this single message because you attended a DAMA South Africa webinar on Microsoft Teams. To make sure we never contact you again: {unsubscribe_link}'
].join('\n');

/* =========================== pure logic (tested in node) =========================== */
var MONTHS_ = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December'];
function longDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? (+m[3]) + ' ' + MONTHS_[+m[2] - 1] + ' ' + m[1] : '';
}
function fillInvite_(c, optinUrl, unsubUrl) {
  var session = String(c.last_session || '').trim();
  var date = longDate_(c.last_date);
  var body = (date ? INVITE_BODY.split('{date}').join(date) : INVITE_BODY.split(' on {date}').join(''))
    .split('{first_name}').join(String(c.first_name || '').trim() || 'there')
    .split('{optin_link}').join(optinUrl)
    .split('{unsubscribe_link}').join(unsubUrl);
  body = session ? body.split('{session}').join(session)
    : body.split('the {session} webinar').join('a DAMA South Africa webinar');
  return { subject: INVITE_SUBJECT, body: body };
}
function csvObjects_(rows) {
  if (!rows.length) return [];
  var h = rows[0].map(function (x) { return String(x).replace(/^\uFEFF/, '').trim(); });
  return rows.slice(1).filter(function (r) { return r.join('').trim(); }).map(function (r) {
    var o = {}; h.forEach(function (k, i) { o[k] = r[i] == null ? '' : String(r[i]); }); return o;
  });
}
/**
 * Merge the candidates into the existing tab rows.
 * existing: tab rows without header. logged: {sha: true}. blocked: {email: reason} (opted in / unsubscribed).
 * Returns rows in tab order: existing rows first (status refreshed), then new candidates; unsent,
 * unblocked rows get batch numbers of 25 in that order. Rows are never removed.
 */
function mergeInvites_(candidates, existing, logged, blocked, hash) {
  var seen = {}, rows = existing.map(function (r) {
    var row = INVITE_HEADER.map(function (_, i) { return r[i] == null ? '' : r[i]; });
    seen[normEmail_(row[1])] = true;
    return row;
  });
  candidates.forEach(function (c) {
    var e = normEmail_(c.email);
    if (!e || seen[e]) return;
    seen[e] = true;
    rows.push([false, e, c.first_name || '', c.last_session || '', c.last_date || '', c.sessions || '',
      c.member_id || '', '', '', '']);
  });
  var n = 0;
  rows.forEach(function (row) {
    var e = normEmail_(row[1]);
    if (row[8] === 'sent' || isKept_(row[8])) { row[0] = row[8] === 'sent' ? row[0] : false; return; }
    if (logged[hash(e)]) { row[8] = 'sent'; row[0] = false; return; }
    if (blocked[e]) { row[8] = blocked[e]; row[0] = false; row[7] = ''; return; }
    row[8] = '';
    row[7] = Math.floor(n / INVITE_BATCH) + 1;
    n++;
  });
  return rows;
}
/** Statuses you typed by hand that a refresh must never overwrite. */
function isKept_(status) { return /^\s*(bounced|skip)/i.test(String(status || '')); }
function isBounced_(status) { return /^\s*bounced/i.test(String(status || '')); }
/** Bounced rows not yet in the bounce log -> log lines (email_sha256,member_id,bounced_at,reason). */
function bounceLines_(rows, loggedBounces, hash, today) {
  return rows.filter(function (r) { return isBounced_(r[8]) && !loggedBounces[hash(r[1])]; }).map(function (r) {
    var reason = String(r[8]).replace(/^\s*bounced[\s:,-]*/i, '').replace(/[,\r\n]/g, ' ').trim();
    return [hash(r[1]), r[6] || '', today, reason].join(',');
  });
}
/** Indices of rows to send now: ticked, unsent, not logged, not blocked; at most INVITE_BATCH. */
function pickToSend_(rows, logged, blocked, hash) {
  var out = [];
  for (var i = 0; i < rows.length && out.length < INVITE_BATCH; i++) {
    var r = rows[i], e = normEmail_(r[1]);
    if (r[0] !== true || r[8] || !e || logged[hash(e)] || blocked[e]) continue;
    out.push(i);
  }
  return out;
}

/* =========================== Google side =========================== */
function sha256Hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s).trim().toLowerCase(), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function inviteLogged_(path) {
  path = path || INVITE_LOG;
  var cur = ghGet_(path), set = {};
  csvObjects_(cur.text ? Utilities.parseCsv(cur.text) : []).forEach(function (o) { if (o.email_sha256) set[o.email_sha256] = true; });
  var header = path === BOUNCE_LOG ? 'email_sha256,member_id,bounced_at,reason\n' : 'email_sha256,member_id,invited_at,batch\n';
  return { set: set, text: cur.text || header, sha: cur.sha, path: path };
}
/** Opted-in and unsubscribed addresses from the response sheet: never invite those. */
function inviteBlocked_(ss) {
  var blocked = {};
  [[TAB_OPTIN, 'already opted in'], [TAB_UNSUB, 'unsubscribed']].forEach(function (t) {
    var sh = ss.getSheetByName(t[0]);
    if (!sh || !sh.getLastRow()) return;
    var v = sh.getDataRange().getValues(), c = colIdx_(v[0].map(String), ['email']);
    if (c < 0) return;
    v.slice(1).forEach(function (r) { var e = normEmail_(r[c]); if (e) blocked[e] = t[1]; });
  });
  return blocked;
}
function inviteSheet_() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sh = ss.getSheetByName(INVITE_TAB) || ss.insertSheet(INVITE_TAB);
  return { ss: ss, sh: sh };
}
function inviteRows_(sh) {
  return sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, INVITE_HEADER.length).getValues() : [];
}
function inviteWrite_(sh, rows) {
  sh.clearContents();
  sh.getRange(1, 1, 1, INVITE_HEADER.length).setValues([INVITE_HEADER]).setFontWeight('bold');
  sh.setFrozenRows(1);
  if (!rows.length) return;
  sh.getRange(2, 2, rows.length, INVITE_HEADER.length - 1).setNumberFormat('@');
  sh.getRange(2, 1, rows.length, INVITE_HEADER.length).setValues(rows);
  sh.getRange(2, 1, rows.length, 1).insertCheckboxes();
}

/** Fill or update the Invites tab. Rerun any time; it never removes a row or un-sends anything. */
function inviteRefresh() {
  var s = inviteSheet_(), logged = inviteLogged_();
  var cands = csvObjects_(Utilities.parseCsv(ghGet_(INVITE_CANDIDATES).text.replace(/^\uFEFF/, '')));
  var rows = mergeInvites_(cands, inviteRows_(s.sh), logged.set, inviteBlocked_(s.ss), sha256Hex_);
  inviteWrite_(s.sh, rows);
  inviteBackfillLog_(rows, logged);
  var bounces = inviteLogged_(BOUNCE_LOG);
  var bl = bounceLines_(rows, bounces.set, sha256Hex_, Utilities.formatDate(new Date(), 'Africa/Johannesburg', 'yyyy-MM-dd'));
  if (bl.length) { invitePutLog_(bounces, bl); Logger.log(bl.length + ' bounce(s) added to ' + BOUNCE_LOG + '.'); }
  var waiting = rows.filter(function (r) { return !r[8]; }).length;
  Logger.log('invite v' + INVITE_VERSION + ': ' + rows.length + ' rows, ' + waiting + ' waiting in ' +
    Math.ceil(waiting / INVITE_BATCH) + ' batch(es) of ' + INVITE_BATCH + ', ' +
    rows.filter(function (r) { return r[8] === 'sent'; }).length + ' sent. Tick "Approve" on a batch, then run inviteSendApproved.');
}

/** One sample to you (the account running the script), using the first waiting row. */
function inviteSendTest() {
  var P = props_(), s = inviteSheet_(), rows = inviteRows_(s.sh);
  var r = rows.filter(function (x) { return !x[8]; })[0];
  if (!r) throw new Error('No waiting rows. Run inviteRefresh first.');
  var me = Session.getEffectiveUser().getEmail();
  var m = fillInvite_({ first_name: r[2], last_session: r[3], last_date: String(r[4]) },
    P.getProperty('OPTIN_URL') || INVITE_OPTIN_URL, P.getProperty('UNSUBSCRIBE_URL') || '{unsubscribe link missing}');
  GmailApp.sendEmail(me, '[TEST, would go to ' + r[1] + '] ' + m.subject, m.body,
    { from: P.getProperty('SEND_FROM') || 'president@dama.org.za', name: 'DAMA South Africa' });
  Logger.log('Test invitation sent to ' + me + ' (nothing logged, nobody else emailed).');
}

/** Send the ticked rows (max 25 per run). Each address is logged before the next is sent. */
function inviteSendApproved() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(120000)) { Logger.log('Another run is busy; skipped.'); return; }
  try {
    var P = props_(), s = inviteSheet_(), rows = inviteRows_(s.sh), logged = inviteLogged_();
    var from = P.getProperty('SEND_FROM') || 'president@dama.org.za';
    var unsub = P.getProperty('UNSUBSCRIBE_URL') || '', optin = P.getProperty('OPTIN_URL') || INVITE_OPTIN_URL;
    if (GmailApp.getAliases().indexOf(from) < 0) throw new Error(from + ' is not a "Send mail as" address in this Gmail account. Nothing was sent.');
    if (unsub.indexOf('https://') !== 0) throw new Error('UNSUBSCRIBE_URL script property is missing. Nothing was sent.');
    var blocked = inviteBlocked_(s.ss), pick = pickToSend_(rows, logged.set, blocked, sha256Hex_);
    if (!pick.length) { Logger.log('Nothing ticked to send. Tick "Approve" on the rows of a batch first.'); return; }
    var stamp = Utilities.formatDate(new Date(), 'Africa/Johannesburg', 'yyyy-MM-dd HH:mm'), added = [];
    pick.forEach(function (i) {
      var r = rows[i], m = fillInvite_({ first_name: r[2], last_session: r[3], last_date: String(r[4]) }, optin, unsub);
      GmailApp.sendEmail(normEmail_(r[1]), m.subject, m.body,
        { from: from, name: 'Howard Diesel, DAMA South Africa', replyTo: P.getProperty('REPLY_TO') || from });
      r[8] = 'sent'; r[9] = stamp + ' SAST'; r[0] = false;
      added.push([sha256Hex_(r[1]), r[6] || '', stamp, r[7] || ''].join(','));
      s.sh.getRange(i + 2, 1, 1, INVITE_HEADER.length).setValues([r]);   // logged in the sheet at once
    });
    invitePutLog_(logged, added);
    Logger.log('invite v' + INVITE_VERSION + ': sent ' + pick.length + ' invitation(s) from ' + from + ' and logged them.');
  } catch (err) {
    Logger.log('FAILED: ' + err.stack);
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'DAMA opt-in invitation run failed',
      'The invitation run (v' + INVITE_VERSION + ') failed:\n\n' + err.stack +
      '\n\nRows already marked "sent" in the Invites tab were sent and will never be sent again.');
    throw err;
  } finally { lock.releaseLock(); }
}

/** Rows marked sent in the sheet but missing from the repo log (e.g. a failed GitHub write) are added. */
function inviteBackfillLog_(rows, logged) {
  var add = rows.filter(function (r) { return r[8] === 'sent' && !logged.set[sha256Hex_(r[1])]; })
    .map(function (r) { return [sha256Hex_(r[1]), r[6] || '', String(r[9]).replace(' SAST', ''), r[7] || ''].join(','); });
  if (add.length) invitePutLog_(logged, add);
}
function invitePutLog_(logged, lines) {
  if (!lines.length) return;
  for (var attempt = 0; attempt < 3; attempt++) {
    var cur = attempt ? inviteLogged_(logged.path) : logged;
    var text = cur.text.replace(/\n*$/, '\n') + lines.join('\n') + '\n';
    var body = { message: 'Opt-in invitation: log ' + lines.length + (logged.path === BOUNCE_LOG ? ' bounced' : ' sent'), branch: BRANCH,
      content: Utilities.base64Encode(text, Utilities.Charset.UTF_8) };
    if (cur.sha) body.sha = cur.sha;
    var r = UrlFetchApp.fetch(ghUrl_(logged.path || INVITE_LOG), { method: 'put', contentType: 'application/json', headers: ghHeaders_(),
      payload: JSON.stringify(body), muteHttpExceptions: true });
    if (r.getResponseCode() < 300) return;
    if (r.getResponseCode() !== 409 && r.getResponseCode() !== 422) break;
    Utilities.sleep(2000);
  }
  throw new Error('Could not write ' + (logged.path || INVITE_LOG) + ' (the sends ARE recorded in the Invites tab; inviteRefresh will retry the log).');
}

if (typeof module !== 'undefined') module.exports = { fillInvite_: fillInvite_, mergeInvites_: mergeInvites_, pickToSend_: pickToSend_, longDate_: longDate_, csvObjects_: csvObjects_, bounceLines_: bounceLines_, isKept_: isKept_, INVITE_HEADER: INVITE_HEADER };
