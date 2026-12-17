# Recruit calls

Asked for: the Call queue, My calls and Audit queue from the owner's placement tracker prototype, approved on 2026-12-17 ("Yes, start with calls").

## What it does

- **Call queue**: leads to phone. Import from Excel (.xlsx) or CSV; duplicates by mobile are skipped. HR assigns leads to recruiters; a recruiter sees only their own.
- **Logging a call**: round (1 to 5), mode, outcome, minutes, next call time, recording link, remarks. Save as draft or submit for audit. Submitting moves the lead: a good outcome goes to the next round, a closing outcome ends calling, Do not contact blocks new calls until HR reopens the lead.
- **My calls**: drafts, calls waiting for audit, audited calls with feedback.
- **Audit queue**: five checks, a verdict (Pass, Coaching needed, Escalated) and written feedback. Nobody audits their own call. New role: Quality Auditor, who sees only submitted calls and their leads.

## Approaches

1. Leads in their own table, registered as candidates once they are worth it. Picked: a bought list of 2,000 numbers must not flood Candidates & KYC or the talent pool.
2. Import leads straight into `candidates`, as the prototype does. One table fewer, but every wrong number becomes a candidate record with KYC.

## Calls made

- All call writes go through two database functions, so a recruiter cannot set their own audit verdict or reassign a lead.
- Only Indian 10-digit mobiles, as for candidates.
- Not included: click-to-call through Exotel, moving a vacancy application's stage from a call outcome, the Activity feed.
