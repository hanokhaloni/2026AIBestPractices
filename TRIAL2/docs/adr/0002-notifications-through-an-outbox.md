# ADR 2: Notifications through an outbox

**Status:** accepted, 2026-12-29

## Context

Another system must hear about each decision. It is connected only in production, and it can be slow
or down. Users must not notice, and events must not be lost.

## Decision

Save each event in an `outbox` table, in the same transaction as the decision. A background worker
sends it, retries with a growing delay, and sets it aside after 8 tries.

## Alternatives

- **Send during the user's request.** A slow receiver then delays users, and a crash between saving
  and sending loses the event.
- **A message queue.** It is one more system to run, and saving to both a database and a queue still
  needs an outbox to be safe.

## Consequences

- No event is lost while the database is safe.
- An event can arrive **more than once**, and the order is not guaranteed. The receiver must ignore
  an id it has already seen, and use `occurredAt` for ordering. This is part of the contract.
- Events usually leave within about a second, not instantly.
- Delivered rows stay in the table. Add a cleanup when it passes about a million rows.
