# Meetup opt-in Google Form

Version 1.0.0 · 2026-12-19 04:55 UTC

`create-optin-form.gs` is a one-time Google Apps Script that builds the DAMA South Africa
opt-in form exactly as specified in `Claude outputs/Meetup_OptIn_Wording_2026-12-18.md`
(section 2): title, description, the six fields, the required consent checkbox, no
Google-account email collection, and a private response Google Sheet.

Run it from https://script.google.com while signed in to the account that should own the
form (steps are in the file header). The execution log prints the public link to paste
into the Meetup Contact Members message.

No member data lives here. Responses stay in the owner's Google Sheet.
