# Meetup opt-in Google Form

Version 1.4.0 · 2026-12-19 09:00 UTC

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


## Change the Meetup field to a profile link (update-form.gs, decision 9A)

Run `update-form.gs` once in the same way (function `updateMeetupField`). It renames question 5 to
"Meetup profile link", keeps it optional, and only accepts answers that look like a Meetup profile link. That gives the
opt-in sync an exact member ID. Existing responses are not changed.

## Opt-in sync (optin-sync.gs, decisions 11A and 12A)

`optin-sync.gs` runs inside your Google account every time someone submits the opt-in **or** the unsubscribe form. It:

- links each opt-in to their Meetup member (by the ID you typed, then profile link, then a unique profile name, then a unique full name)
- lists clashes and no-matches in a **Needs review** tab, where you type the right member ID
- keeps a **Sync log** tab
- writes only member IDs to the private repo (`Meetup_Members/opted_in_ids.csv`) for the Member Register's "Opted in" badge
- sends the welcome email from president@dama.org.za once you switch it on

Email addresses never leave Google. If a run fails, it emails you the error.

Since v1.1.0 (20 Dec 2026) it also counts people who tick the optional email-list box on the webinar certificate claim form (`Webinar_Certificates/`) as opt-ins.

### Setup (about 15 minutes, once)

1. **GitHub token.** Open https://github.com/settings/personal-access-tokens/new and create a fine-grained token with access to the **modelware_app_storage** repository only, with **Contents: Read and write**. Give it an expiry you'll remember, and copy it.
2. **Script.** Signed in as howarddiesel@gmail.com, open https://script.google.com, click **New project**, paste the whole of `optin-sync.gs`, name it "DAMA opt-in sync", and click **Save**.
3. **Script properties.** In **Project Settings** (gear icon), under **Script properties**, add:
   - `GITHUB_TOKEN`: the token from step 1.
   - `UNSUBSCRIBE_URL`: the unsubscribe form link (starts with https://).
   - `SEND_FROM`: `president@dama.org.za`
4. **Run setup.** Choose `setup` and click **Run**, then approve the permissions (Sheets, Gmail send, external requests, triggers). It installs the trigger and runs one sync. Check the sheet for the **Needs review** and **Sync log** tabs.
5. **Run the form change.** Run `update-form.gs` (above) so new opt-ins give their profile link.

### Switching on the welcome email (after you approve the wording)

1. **Add president@dama.org.za as a Send mail as address.** In Gmail, go to **Settings → See all settings → Accounts and Import → Send mail as → Add another email address**. Enter `DAMA South Africa` and `president@dama.org.za`, untick "Treat as an alias" if you prefer replies to go to president@, then follow the SMTP or verification steps for your dama.org.za mail provider.
2. **Turn it on.** In the script's **Script properties**, add `WELCOME_ENABLED` = `true`. Setting this is your approval of the wording in section 4 of `Claude outputs/Meetup_OptIn_Wording_2026-12-18.md`.

The next submission after you turn it on records the go-live time. From then on, each new opt-in gets the welcome the moment they submit. People who opted in earlier don't get one, unsubscribes never do, and nobody gets it twice. If president@ isn't set up as a Send mail as address, the script sends nothing and emails you.

To stop sending, set `WELCOME_ENABLED` to `false`. Gmail allows a free account about 100 recipients a day from scripts.

### Day to day

- **Someone appears in Needs review:** type their member ID in **Member ID (type here)**, then run `syncNow` in the script editor, or wait for the next submission.
- **New Meetup export:** replace `Meetup_Members/members.csv` in the private repo, then run `syncNow`.

## One-time opt-in invitation to webinar attendees (optin-invite.gs, decision 12A)

Version 1.1.0, 21 Dec 2026 (1.1.0 adds Bounced and Skip). Register "One-time opt-in invite to Teams attendees: decisions" (all A).

Every Teams attendee whose email Teams recorded (except Modelware addresses, anyone who already opted in and anyone who unsubscribed) gets **one** invitation to join the email list, from president@dama.org.za, and only after you tick their row. POPIA section 69 allows one approach to someone you met through an earlier contact, never a second, so every send is logged in the sheet and as a one-way hash in the private repo (`Meetup_Members/invited_log.csv`). No later build will offer that address again.

The list comes from the private repo (`Meetup_Members/derived/invite_candidates.csv`, rebuilt by the "Meetup confirmed attendance" Action), most sessions attended first. On 21 Dec 2026 it held 255 people in 11 batches of 25.

### Setup (5 minutes, once)

1. Open the **DAMA opt-in sync** Apps Script project, click **+ → Script**, name it `optin-invite`, paste the whole of `optin-invite.gs` and click **Save**. It uses the same script properties as the opt-in sync (`GITHUB_TOKEN`, `SEND_FROM`, `UNSUBSCRIBE_URL`). Optional: `OPTIN_URL` if the opt-in form link ever changes.
2. Run `inviteRefresh`. A new tab **Invites** appears in the response sheet, one row per person, with a **Batch** number.
3. Run `inviteSendTest`. One sample goes to you (the Google account running the script), marked TEST, so you can see exactly what people will get. Nobody else is emailed and nothing is logged.

### Sending a batch

1. In the **Invites** tab, tick **Approve** on the rows you want to go (for example all of batch 1). Untick anyone you don't want to invite.
2. Run `inviteSendApproved`. It sends at most 25 per run and marks each row **sent** with the time. Gmail on a free account allows about 100 script recipients a day, so send up to 3 batches a day.
3. Run `inviteRefresh` whenever new Teams reports have come in; it adds new attendees as new rows and never removes or resends anything.

The Member Register shows an **Invited** badge on members who were invited.

### Bounces and rows you never want sent (1.1.0)

Bounces come back to the president@dama.org.za mailbox, which the script can't read. When one arrives, type `bounced` and the code in that row's **Status** (for example `bounced 5.4.1`), then run `inviteRefresh`. The address goes, as a one-way hash, into `Meetup_Members/bounced_log.csv` in the private repo, and the Member Register shows a red **Bounced** badge. Use the filter "Invitation bounced" to list them. To keep a row from ever being sent, type `skip` and a reason (for example `skip: DAMA International`). A refresh never overwrites either status.

### The invitation (approved 21 Dec 2026, i5 with your comment)

Subject: Thanks for joining the DAMA SA webinar: may we keep you posted?

```text
Hi {first_name},

Thank you for joining the {session} webinar on {date}. DAMA South Africa runs free webinars every month on data management, data modelling and governance.

Our next series is "A Data & AI Practitioners Playbook to Measure and Monitor your AI Use-Case Portfolio": four consecutive Thursdays from 4 February 2027, 4 to 5pm SAST.

Would you like us to email you the invitations, recordings and attendance certificates? If so, please say yes here: {optin_link} (it takes 30 seconds).

If you don't, you need do nothing. This is the only email you will get from us about it, and we won't add you to any list. If you've already said yes, please ignore this.

Kind regards,
Howard Diesel
President, DAMA South Africa

--
You're receiving this single message because you attended a DAMA South Africa webinar on Microsoft Teams. To make sure we never contact you again: {unsubscribe_link}
```
