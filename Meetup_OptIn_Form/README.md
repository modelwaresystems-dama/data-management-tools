# Meetup opt-in Google Form

Version 1.2.0 · 2026-12-19 05:30 UTC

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

## Clean send list (decided by Howard 2026-12-19)

In the response sheet, rename the empty `Sheet1` tab to `Clean send list`, type
`Full name` in A1 and `Email address` in B1, then paste this into A2:

```
=ARRAYFORMULA(IFERROR(SORTN(FILTER('Form responses 1'!B2:C, 'Form responses 1'!C2:C<>"", ISNA(MATCH(LOWER(TRIM('Form responses 1'!C2:C)), LOWER(TRIM('Form responses 2'!B2:B)), 0))), 9^9, 2, 2, TRUE), ""))
```

It lists every opted-in person once (duplicate emails dropped) and leaves out any address
on the unsubscribe tab, comparing emails case- and space-insensitively. Copy the send list
from this tab only. If Sheets reports a formula parse error, your locale uses semicolons:
replace every `,` with `;`.

Rule it enforces: an unsubscribe is permanent. If someone unsubscribes and later opts in
again, they stay excluded until you delete their row from the unsubscribe tab.

## Before each send

Copy addresses from the `Clean send list` tab. Anyone who replied "unsubscribe" by email
must be added to the unsubscribe form (or its tab) first, so the formula drops them too.

No member data lives in this repository.
