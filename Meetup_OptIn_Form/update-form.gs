/**
 * DAMA South Africa: change the opt-in form's Meetup field to ask for the profile link
 *
 * Version 1.0.0 · 2026-12-19 10:40 SAST
 * Decision 9A (decision register "Link opt-ins to Meetup members").
 *
 * HOW TO RUN (once, about 1 minute):
 *   1. Sign in to howarddiesel@gmail.com (the account that owns the form).
 *   2. Open https://script.google.com and click "New project".
 *   3. Replace the editor contents with this whole file and click Save.
 *   4. Choose the function "updateMeetupField" and click Run. Approve the permissions
 *      prompt (Forms and Drive, for your own account only).
 *   5. Check "Execution log": it says which form it changed, or why it changed nothing.
 *
 * What it does: finds the opt-in form whose responses go to "DAMA SA email list (Responses)",
 * renames question 5 from "Meetup profile name" to "Meetup profile link", keeps it optional,
 * and only accepts answers that look like a Meetup profile link. Existing responses are not
 * touched. Running it twice is safe: the second run finds nothing left to change.
 */
var SCRIPT_VERSION = '1.0.0';
var SHEET_ID = '1i59IEHlB3ynS03Cs0dXU1SrpifNrdg1pVuceTPLdYc0';
var FORM_TITLE = 'Stay in touch with DAMA South Africa';
var OLD_TITLE = 'Meetup profile name';
var NEW_TITLE = 'Meetup profile link';
var HELP =
  'Optional. On Meetup, open your profile and copy the link from the address bar ' +
  '(it looks like https://www.meetup.com/members/123456789/). It lets us match you to the ' +
  'DAMA South Africa Meetup group.';

function updateMeetupField() {
  Logger.log('Form updater v' + SCRIPT_VERSION);
  var files = DriveApp.searchFiles(
    'title = "' + FORM_TITLE + '" and mimeType = "application/vnd.google-apps.form" and trashed = false');
  var form = null;
  while (files.hasNext()) {
    var f = FormApp.openById(files.next().getId());
    try { if (f.getDestinationId() === SHEET_ID) { form = f; break; } } catch (e) { /* no destination */ }
  }
  if (!form) { Logger.log('No opt-in form found that writes to the response sheet. Nothing changed.'); return; }

  var items = form.getItems(FormApp.ItemType.TEXT);
  var item = null;
  for (var i = 0; i < items.length; i++) {
    var t = items[i].getTitle();
    if (t === OLD_TITLE || t === NEW_TITLE) { item = items[i].asTextItem(); break; }
  }
  if (!item) { Logger.log('No "' + OLD_TITLE + '" question on ' + form.getEditUrl() + '. Nothing changed.'); return; }

  item.setTitle(NEW_TITLE)
    .setHelpText(HELP)
    .setRequired(false)
    .setValidation(FormApp.createTextValidation()
      .setHelpText('Please paste your Meetup profile link, for example https://www.meetup.com/members/123456789/ , or leave this blank.')
      .requireTextMatchesPattern('.*meetup\\.com/.*members/[0-9]+.*')
      .build());
  Logger.log('Done. Question 5 is now "' + NEW_TITLE + '" (optional, link check on) in ' + form.getEditUrl());
}
