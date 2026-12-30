# Requirements

A client decision that nobody wrote down is a dispute waiting to happen. Decision Log gives each
decision one record, a date and a written answer from the client.

> This is an example project. There is no real client, so every value marked **assumed** was chosen by
> the team. In a real project, the client confirms each one before feature work begins.

## Scope

| Included                                          | Not included in version 1                   |
| ------------------------------------------------- | ------------------------------------------- |
| Record, confirm, reject and list decisions        | Editing or deleting a decision              |
| History of who did what                           | Attachments and comments                    |
| Roles per project: lead, client, viewer           | Screens for managing projects and members   |
| Notifying one external system                     | Sending email or WhatsApp messages directly |
| English interface; Hebrew text displays correctly | Hebrew interface                            |

A correction is recorded as a new decision, so the old one stays visible. Projects and members are
managed with a command (see the [runbook](runbook.md#manage-projects-and-members)).

A change to this table is a change request: it gets its own estimate and written approval.

## User stories

### US-1 Record a decision

As a project lead, I record what the client decided, so that the team can rely on it.

- **1.1** A lead can save a title, details, effect and date. The decision is then "Waiting for the client".
- **1.2** Every field is required, and the date must be real and not in the future.
- **1.3** Pressing the button twice, or repeating it after a network failure, records one decision.
- **1.4** A client or viewer cannot record a decision.

### US-2 Answer a decision

As the client contact, I confirm or reject a decision, so that my answer is on record.

- **2.1** A client can confirm. The answer is stored with their name and the time.
- **2.2** A client can reject, but only with a reason.
- **2.3** Nobody can change an answer once it is given. Of several simultaneous answers, one wins.
- **2.4** A lead cannot answer, including their own decisions.

### US-3 Find decisions

As a project member, I look up what was decided.

- **3.1** Decisions appear newest first, in pages, and none is skipped or repeated.
- **3.2** I can filter by status, and I see how many decisions wait for the client.
- **3.3** An empty list and a failure each say so in plain words.
- **3.4** Each decision has a history that cannot be edited.

### US-4 Keep projects private

As a client, I trust that other clients cannot see my project.

- **4.1** Only signed-in people get data. Invalid and expired sign-ins are refused.
- **4.2** Someone outside a project gets the same answer as for a project that does not exist.
- **4.3** A decision cannot be reached through a different project.

### US-5 Notify another system

As a team, we want our task system to know when a decision is recorded or answered.

- **5.1** An event is sent for each recorded, confirmed or rejected decision. It holds ids, never text.
- **5.2** If the receiver is slow, broken or down, users notice nothing, and the event arrives later.
- **5.3** After 8 failed tries the event is set aside, an alert fires, and a person can send it again.
- **5.4** Notifications can be switched off without a new release.

## Quality targets

| Subject       | Target (assumed)                                                       |
| ------------- | ---------------------------------------------------------------------- |
| Load          | 200 users, peak of 50 requests a second, 100,000 decisions             |
| Response time | 95% of API requests under 300 ms at peak                               |
| Availability  | 99.5% a month                                                          |
| Recovery      | Back within 4 hours (RTO), losing at most 15 minutes of data (RPO)     |
| Data class    | Internal business data. Personal data is limited to names and user ids |
| Accessibility | No problems found by automatic WCAG checks on the main screens         |
| Browsers      | Current versions of Chrome, Edge, Firefox and Safari. Chrome is tested |
| Support       | Working days, 09:00–17:00, for 3 months after go-live                  |

## Agreed before the start

| Subject          | Answer (assumed)                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Decision maker   | One named client contact, who answers open questions within 2 working days                                                                                                                                   |
| Sign-in          | The organisation's own identity provider, through OpenID Connect. No local passwords                                                                                                                         |
| Penetration test | At least 4 weeks before go-live, leaving time for fixes and a retest                                                                                                                                         |
| Integration      | Notification service: [contract](../contracts/notification-event.schema.json), simulator in `tools`, first real connection planned in the [runbook](runbook.md#first-connection-to-the-notification-service) |

## Open questions

No task depends on these. Each needs an answer before a real go-live.

- How long must decisions be kept, and who may ask for deletion?
- Does a client contact need to be reminded when a decision waits too long?
