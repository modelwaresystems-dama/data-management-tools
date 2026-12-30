# Webinar attendance certificates (DAMA South Africa)

Version 1.1.0 · 2026-12-30 12:15 SAST (certificate-claims.gs 1.1.0: retries brief GitHub connection failures; emails only after 3 failed runs in a row, or at once for a token or missing-file error, and once when it recovers)

Attendees claim a **Certificate of Attendance** for a DAMA SA webinar, you approve each claim in the
Meetup Member Register, and the certificate is emailed as a PDF from president@dama.org.za. Anyone can
check a certificate at the public verify page.

Decisions (register "Webinar CPD certificates: decisions", 20 Dec 2026): 1A, 2B, 3C, 4A, 5C, 6A, 7A, 8A, 9A, 10A.

| Part | Where | What it does |
|---|---|---|
| Claim form + script | `certificate-claims.gs`, runs in Google (howarddiesel@gmail.com) | Form: email, name, profile link, webinar (list fills itself), attendance code, optional email-list box. Checks each claim against confirmed attendance, writes it **without the email** to `Meetup_Members/certificate_claims.csv` (private repo), acknowledges the claim, and every 15 minutes emails the PDF for claims you issued, or a "could not confirm" note for claims you rejected. |
| Approving | Meetup Member Register v1.3.0, **Certificates** tab | Issue or reject claims (edit the title and hours first if needed). Writes `Meetup_Members/webinar_certificates.csv` and adds the certificate to the verify list. Also where you set attendance codes (`session_codes.csv`). |
| Verify | `Webinar_Certificate_Verify/verify.html` (public) | Shows name, webinar, date and hours for a certificate ID. `certificates.json` holds each record AES-GCM encrypted with a key derived from its own ID, so the public file reveals nothing without the ID. |
| Email list | `Meetup_OptIn_Form/optin-sync.gs` v1.1.0 | People who tick the email-list box on the claim form become opt-ins, through the same sync and welcome email. |
| Hours | `Meetup_Members/scripts/build_attendance.py` v1.4.0 | Adds `length_min` (Teams meeting length) to `derived/events.csv`; the certificate shows it rounded down to the half hour, 1.5 when unknown, or the Hours you set with the code. |

**Evidence rule (3C):** where a Teams report exists for the date, the claimant must be in it for 45+ minutes;
otherwise their name must be in your LinkedIn thank-you list. Where you set an attendance code for a date,
the claim also needs the right code. Claims that meet the rule show **meets the rule**; everything else
shows **needs you**. Nothing is sent until you issue or reject it (5C).

## Setup (about 15 minutes, once)

1. **Token.** The opt-in sync's `GITHUB_TOKEN` already has Contents read and write on modelware_app_storage. Nothing new for the script.
2. **Add the script.** Open the "DAMA opt-in sync" project at https://script.google.com, click **+ → Script**, name it `certificate-claims`, paste the whole of `certificate-claims.gs`, Save. Paste the new `optin-sync.gs` (v1.1.0) over the old one too.
3. **Create the form.** Choose `certCreateClaimForm`, click **Run**, approve the new permissions (Forms, Slides, Drive). The Execution log prints the **claim link**, the form edit link and the certificate template link.
4. **Brand the template.** Open the template link: add your signature image above the line and the DAMA SA logo. Keep the `{{name}}`, `{{webinar}}`, `{{date}}`, `{{hours}}`, `{{id}}` and `{{verify}}` placeholders.
5. **Switch it on.** Choose `certSetup`, click **Run**. It installs the triggers (every claim, and every 15 minutes) and fills the webinar list on the form.
6. **Register token.** In the Member Register, the token under **Connection** needs **Contents: read and write** on both modelware_app_storage and data-management-tools (for the verify list). If it only has the first, certificates still go out and the page tells you the verify list was not updated.

Gmail allows a free account about 100 script emails a day; the script sends at most 40 per run.

## Per webinar

1. Before: Member Register → Certificates → **Attendance codes**: date, title, code (and hours if it isn't 1.5).
2. During: the opening slide line, and announce the code in the second half (texts in `promotion.md`).
3. At the end: paste the claim link in the Teams chat.
4. After: claim link in your thank-you comment. Approve claims in the Certificates tab.
