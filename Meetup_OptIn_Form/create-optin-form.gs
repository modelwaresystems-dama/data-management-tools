/**
 * DAMA South Africa: Meetup member opt-in Google Form builder
 *
 * Version 1.1.0 · 2026-12-19 05:00 UTC
 * Spec: "Claude outputs/Meetup_OptIn_Wording_2026-12-18.md" (section 2)
 *
 * HOW TO RUN (once, about 2 minutes):
 *   1. Sign in to the Google account that should own the form and its responses.
 *   2. Open https://script.google.com and click "New project".
 *   3. Replace the editor contents with this whole file and click Save.
 *   4. Choose the function "createOptInForm" and click Run. Approve the permissions
 *      prompt (Forms, Sheets and Drive, for your own account only).
 *   5. Open "Execution log": it prints the opt-in form link (paste this into the
 *      Contact Members message), the unsubscribe form link (paste this into the
 *      footer of every list email), the edit links, and the response sheet link.
 *
 * It creates TWO forms (opt-in and unsubscribe) that both write to ONE private
 * Google Sheet, on separate tabs. Before each send, remove every address on the
 * unsubscribe tab (and anyone who replied "unsubscribe") from the mailing list.
 *
 * Running it again creates another set of forms. Delete the spares in Drive if so.
 */

var SCRIPT_VERSION = '1.1.0';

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

var UNSUB_TITLE = 'Unsubscribe from DAMA South Africa emails';

var UNSUB_DESCRIPTION =
  'Enter the email address you receive DAMA South Africa emails at and we will ' +
  'remove it from our email list. This does not affect your Meetup membership. ' +
  'You can also reply "unsubscribe" to president@dama.org.za.';

var UNSUB_CONFIRMATION =
  'Done. We will remove this address from the DAMA South Africa email list ' +
  'before our next email. Your Meetup membership is not affected.';

function createOptInForm() {
  var sheet = SpreadsheetApp.create('DAMA SA email list (Responses)');
  var optIn = buildOptInForm_(sheet);
  var unsub = buildUnsubscribeForm_(sheet);

  Logger.log('Opt-in form builder v' + SCRIPT_VERSION);
  Logger.log('OPT-IN LINK (paste into the Meetup message): ' + optIn.getPublishedUrl());
  Logger.log('Opt-in short link: ' + safeShortUrl_(optIn));
  Logger.log('UNSUBSCRIBE LINK (paste into every email footer): ' + unsub.getPublishedUrl());
  Logger.log('Unsubscribe short link: ' + safeShortUrl_(unsub));
  Logger.log('Opt-in edit link: ' + optIn.getEditUrl());
  Logger.log('Unsubscribe edit link: ' + unsub.getEditUrl());
  Logger.log('Response sheet (both tabs): ' + sheet.getUrl());
}

function applyCommonSettings_(form) {
  // Do not collect Google account emails; anyone can respond without signing in.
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
}

function publish_(form, sheet) {
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());
  // Forms made by script can start unpublished; make sure it accepts responses.
  if (typeof form.setPublished === 'function') { form.setPublished(true); }
  form.setAcceptingResponses(true);
}

function emailItem_(form) {
  return form.addTextItem()
    .setTitle('Email address')
    .setRequired(true)
    .setValidation(FormApp.createTextValidation()
      .setHelpText('Please enter a valid email address.')
      .requireTextIsEmail()
      .build());
}

function buildUnsubscribeForm_(sheet) {
  var form = FormApp.create(UNSUB_TITLE);
  form.setDescription(UNSUB_DESCRIPTION);
  form.setConfirmationMessage(UNSUB_CONFIRMATION);
  applyCommonSettings_(form);
  emailItem_(form);
  publish_(form, sheet);
  return form;
}

function buildOptInForm_(sheet) {
  var form = FormApp.create(FORM_TITLE);
  form.setDescription(FORM_DESCRIPTION);
  form.setConfirmationMessage(CONFIRMATION);

  applyCommonSettings_(form);

  // 1. Full name
  form.addTextItem().setTitle('Full name').setRequired(true);

  // 2. Email address (validated)
  emailItem_(form);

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

  publish_(form, sheet);
  return form;
}

function safeShortUrl_(form) {
  try { return form.shortenFormUrl(form.getPublishedUrl()); } catch (e) { return '(not available)'; }
}
