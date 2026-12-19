/**
 * DAMA South Africa: Meetup member opt-in Google Form builder
 *
 * Version 1.0.0 · 2026-12-19 04:55 UTC
 * Spec: "Claude outputs/Meetup_OptIn_Wording_2026-12-18.md" (section 2)
 *
 * HOW TO RUN (once, about 2 minutes):
 *   1. Sign in to the Google account that should own the form and its responses.
 *   2. Open https://script.google.com and click "New project".
 *   3. Replace the editor contents with this whole file and click Save.
 *   4. Choose the function "createOptInForm" and click Run. Approve the permissions
 *      prompt (Forms, Sheets and Drive, for your own account only).
 *   5. Open "Execution log": it prints the public form link (paste this into the
 *      Contact Members message), the edit link, and the response sheet link.
 *
 * Running it again creates a second, separate form. Delete the spare in Drive if so.
 */

var SCRIPT_VERSION = '1.0.0';

var FORM_TITLE = 'Stay in touch with DAMA South Africa';

var FORM_DESCRIPTION =
  'Join our email list for event announcements, DAMA SA news and data management ' +
  'resources. We will only use your details to send you these updates. You can ' +
  'unsubscribe at any time by replying "unsubscribe" to president@dama.org.za or ' +
  'using the link in any email. Our emails come from president@dama.org.za.';

var CONSENT_TEXT =
  'I agree that DAMA South Africa may email me from president@dama.org.za event ' +
  'announcements and data management updates. I understand I can unsubscribe at any time.';

var CONFIRMATION =
  'Thank you, you are on the DAMA South Africa email list. ' +
  'Reply "unsubscribe" to president@dama.org.za at any time to be removed.';

function createOptInForm() {
  var form = FormApp.create(FORM_TITLE);
  form.setDescription(FORM_DESCRIPTION);
  form.setConfirmationMessage(CONFIRMATION);

  // Settings from the spec: do not collect Google account emails; anyone can respond.
  if (typeof form.setEmailCollectionType === 'function') {
    form.setEmailCollectionType(FormApp.EmailCollectionType.DO_NOT_COLLECT);
  } else {
    form.setCollectEmail(false);
  }
  try { form.setRequireLogin(false); } catch (e) { /* consumer accounts: not applicable */ }
  form.setLimitOneResponsePerUser(false); // would force a Google sign-in
  form.setAllowResponseEdits(false);
  form.setShowLinkToRespondAgain(false);
  form.setPublishingSummary(false);       // respondents cannot see others' answers
  form.setProgressBar(false);

  // 1. Full name
  form.addTextItem().setTitle('Full name').setRequired(true);

  // 2. Email address (validated)
  form.addTextItem()
    .setTitle('Email address')
    .setRequired(true)
    .setValidation(FormApp.createTextValidation()
      .setHelpText('Please enter a valid email address.')
      .requireTextIsEmail()
      .build());

  // 3. Organisation (optional)
  form.addTextItem().setTitle('Organisation').setRequired(false);

  // 4. Role (optional)
  form.addTextItem().setTitle('Role').setRequired(false);

  // 5. Meetup profile name (optional)
  form.addTextItem()
    .setTitle('Meetup profile name')
    .setHelpText('Optional. Lets us match you to the DAMA South Africa Meetup group roster.')
    .setRequired(false);

  // 6. Consent (required checkbox)
  var consent = form.addCheckboxItem();
  consent.setTitle('Consent')
    .setChoices([consent.createChoice(CONSENT_TEXT)])
    .setRequired(true);

  // Responses go to a new Google Sheet owned by (and only shared with) this account.
  var sheet = SpreadsheetApp.create(FORM_TITLE + ' (Responses)');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  // Forms made by script can start unpublished; make sure it accepts responses.
  if (typeof form.setPublished === 'function') { form.setPublished(true); }
  form.setAcceptingResponses(true);

  Logger.log('Opt-in form builder v' + SCRIPT_VERSION);
  Logger.log('PUBLIC LINK (paste into the Meetup message): ' + form.getPublishedUrl());
  Logger.log('Short link: ' + safeShortUrl_(form));
  Logger.log('Edit link: ' + form.getEditUrl());
  Logger.log('Response sheet: ' + sheet.getUrl());
}

function safeShortUrl_(form) {
  try { return form.shortenFormUrl(form.getPublishedUrl()); } catch (e) { return '(not available)'; }
}
