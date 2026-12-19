# Meetup opt-in wording: join question, Google Form and member message

Version 1.4.0 · Drafted 2026-12-18 · Updated 2026-12-19 09:00 UTC · Group: DAMA South Africa Data Management

Decided by Howard on 2026-12-18: members opt in through a **join question** (new joiners) and a **Google Form** linked from a **Contact Members** message (existing members). Howard posts the message and edits the join questions himself; this file holds the wording only.

The sender and responsible party named in the consent text is **DAMA South Africa** (decided by Howard on 2026-12-18). Emails to the opt-in list are sent from **president@dama.org.za** (Howard, 2026-12-18).

## 1. Join question (Manage group → Settings → New members → Questions)

**Superseded 2026-12-19:** Meetup allows only 5 join questions and all are in use, so Howard put the opt-in link in the new-member welcome message instead.

> Would you like to receive our event news and data management updates by email as well as on Meetup? If yes, please type your email address and "I agree" (emails come from president@dama.org.za). You can unsubscribe at any time. (Optional)

Notes:
- Keep it optional. Meetup does not let you require an email, and a forced answer is not freely given consent.
- Answers arrive in the "New members joined" notification in Gmail, so the roster thread can pick up the addresses together with the explicit "I agree".

## 2. Google Form

**Title:** Stay in touch with DAMA South Africa

**Description:**
> Join our email list for event announcements, DAMA SA news and data management resources. We will only use your details to send you these updates. You can unsubscribe at any time by replying "unsubscribe" to president@dama.org.za or using the link in any email. Our emails come from president@dama.org.za.

**Fields:**
1. Full name (short answer, required)
2. Email address (short answer, required, email validation)
3. Organisation (short answer, optional)
4. Role (short answer, optional)
5. Meetup profile name (short answer, optional; lets us match you to the group roster)
6. Consent (checkbox, required):
   > I agree that DAMA South Africa may email me from president@dama.org.za event announcements and data management updates. I understand I can unsubscribe at any time.

**Settings:** do not collect respondents' Google account emails automatically; responses go to a Google Sheet that only Howard can open.

## 3. Contact Members message (Manage group → Contact members → All members)

**Subject:** Season's greetings from DAMA South Africa

> Hi everyone,
>
> Season's greetings from all of us at DAMA South Africa! As the year draws to a close, thank you to everyone who joined us at our events this year. Your questions, discussions and willingness to share your experience are what make this community worth belonging to. We wish you and your families a restful festive season and a happy new year.
>
> Meetup keeps your email address private, which is a good thing, but it means we can only reach you here. If you'd also like our event announcements, DAMA SA news and data management resources by email, you can sign up here: https://forms.gle/c3enZ4Ef3AFSwzuv5
>
> It takes under a minute, it's entirely optional, and you can unsubscribe at any time. Nothing changes for your Meetup membership either way.
>
> Kind regards,
> Howard

## 4. Welcome email (sent automatically by the opt-in sync, once approved)

Status: **DRAFT, not approved.** Nothing gets sent until Howard sets the script property `WELCOME_ENABLED` to `true` in the opt-in sync Apps Script (see `Meetup_OptIn_Form/README.md`, "Opt-in sync"). Setting it is the approval. The sync reads the subject and body between the markers below, so keep the markers, the `Subject:` line and the ```text fence. `{first_name}` and `{unsubscribe_link}` are filled in for each person.

Sender (decision 12A, 2026-12-19, replacing 5B): **president@dama.org.za**, sent through howarddiesel@gmail.com as a Gmail "Send mail as" address, shown as "DAMA South Africa". This keeps the consent text true. It goes only to people who opt in after go-live (decision 10A), and it is sent the moment they submit the form (decision 11A).

<!-- welcome-email:start -->
Subject: Welcome to the DAMA South Africa email list

```text
Hi {first_name},

Thank you for joining the DAMA South Africa email list. You'll now hear from us
by email about upcoming events, DAMA SA news and data management resources, as
well as on Meetup.

A few things to know:
- We email about once or twice a month, usually ahead of an event.
- Our events stay on Meetup: https://www.meetup.com/dama-sa-data-management-meetup/
- Questions or ideas for a session? Just reply to this email.

We're glad to have you with us.

Kind regards,
Howard Diesel
President, DAMA South Africa

--
You are receiving this because you signed up for DAMA South Africa email updates.
To unsubscribe, use this form: {unsubscribe_link}
or reply "unsubscribe" to this email.
DAMA South Africa · president@dama.org.za
```
<!-- welcome-email:end -->

## Decisions

**D5. Sending address:** decided 2026-12-18, **president@dama.org.za** for all opt-in list emails. The Contact Members message itself is sent by Meetup on Howard's behalf.

**D4. Sender and responsible party in the consent text:** decided 2026-12-18, **DAMA South Africa**.
