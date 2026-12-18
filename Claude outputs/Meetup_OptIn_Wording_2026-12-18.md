# Meetup opt-in wording: join question, Google Form and member message

Version 1.0.0 · Drafted 2026-12-18 · Group: DAMA South Africa Data Management

Decided by Howard on 2026-12-18: members opt in through a **join question** (new joiners) and a **Google Form** linked from a **Contact Members** message (existing members). Howard posts the message and edits the join questions himself; this file holds the wording only.

`[SENDER]` marks the organisation named as the sender and responsible party in the consent text. It is still an open decision (see below) and must be filled in before anything goes live.

## 1. Join question (Manage group → Settings → New members → Questions)

> Would you like to receive our event news and data management updates by email as well as on Meetup? If yes, please type your email address and "I agree". You can unsubscribe at any time. (Optional)

Notes:
- Keep it optional. Meetup does not let you require an email, and a forced answer is not freely given consent.
- Answers arrive in the "New members joined" notification in Gmail, so the roster thread can pick up the addresses together with the explicit "I agree".

## 2. Google Form

**Title:** Stay in touch with DAMA South Africa

**Description:**
> Join our email list for event announcements, DAMA SA news and data management resources. We will only use your details to send you these updates. You can unsubscribe at any time by replying "unsubscribe" or using the link in any email.

**Fields:**
1. Full name (short answer, required)
2. Email address (short answer, required, email validation)
3. Organisation (short answer, optional)
4. Role (short answer, optional)
5. Meetup profile name (short answer, optional; lets us match you to the group roster)
6. Consent (checkbox, required):
   > I agree that `[SENDER]` may email me event announcements and data management updates. I understand I can unsubscribe at any time.

**Settings:** do not collect respondents' Google account emails automatically; responses go to a Google Sheet that only Howard can open.

## 3. Contact Members message (Manage group → Contact members → All members)

**Subject:** Get DAMA South Africa updates in your inbox

> Hi everyone,
>
> Thank you for being part of DAMA South Africa Data Management. Meetup keeps your email address private, which is a good thing, but it means we can only reach you here.
>
> If you'd also like our event announcements, DAMA SA news and data management resources by email, you can sign up here: `[GOOGLE FORM LINK]`
>
> It takes under a minute, it's entirely optional, and you can unsubscribe at any time. Nothing changes for your Meetup membership either way.
>
> Kind regards,
> Howard

## Open decision

**D4. Who is the sender and responsible party named in the consent text?** (changes real work: it decides whose list this legally is under POPIA)
- A. *(Recommended)* DAMA South Africa: the group's name, which is what members joined.
- B. Modelware Systems: your company; members may find this surprising, so the form must say so plainly.
- C. Both, named separately with a separate consent tick for each.
