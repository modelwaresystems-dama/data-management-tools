# Meetup opt-in Google Form

Version 1.1.0 · 2026-12-19 05:00 UTC

`create-optin-form.gs` is a one-time Google Apps Script that builds two Google Forms for
DAMA South Africa, both writing to one private Google Sheet (separate tabs):

1. **Opt-in form** "Stay in touch with DAMA South Africa", exactly as specified in
   `Claude outputs/Meetup_OptIn_Wording_2026-12-18.md` (section 2): six fields, required
   consent checkbox, no Google-account email collection.
2. **Unsubscribe form** "Unsubscribe from DAMA South Africa emails": one validated email
   field. Its link goes in the footer of every list email (POPIA s69 opt-out).

Decided by Howard on 2026-12-19: unsubscribe = Google Form link + reply "unsubscribe";
owner account = howarddiesel@gmail.com.

## Run it

Sign in to howarddiesel@gmail.com, open https://script.google.com, New project, paste the
whole file, Save, select `createOptInForm`, Run, approve permissions. The execution log
prints the opt-in link, the unsubscribe link, both edit links and the sheet link.

Tip: in each form's Responses tab, turn on "Get email notifications for new responses"
so unsubscribes reach you immediately.

## Footer for every list email (from president@dama.org.za)

> You are receiving this because you signed up for DAMA South Africa email updates.
> To unsubscribe, use this form: `[UNSUBSCRIBE LINK]` or reply "unsubscribe" to this email.
> DAMA South Africa · president@dama.org.za

## Before each send

Remove every address on the sheet's unsubscribe tab, and anyone who replied
"unsubscribe", from the send list. Never re-add a removed address unless they opt in again.

No member data lives in this repository.
