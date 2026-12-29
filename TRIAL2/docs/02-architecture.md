# Architecture

One application and one PostgreSQL database. It is a modular monolith: small enough to run and
debug as one piece, with boundaries that allow a part to be replaced.

```mermaid
flowchart LR
  user([Browser])
  idp[Identity provider<br/>OpenID Connect]
  receiver[Notification service]
  monitoring[Monitoring]
  subgraph application [Decision Log]
    web[Web page] --> http[HTTP adapter]
    http --> service[Decision service<br/>and business rules]
    service --> store[PostgreSQL adapter]
    worker[Notification worker] --> store
    worker --> notifier[Notification adapter]
  end
  db[(PostgreSQL)]
  user --> web
  user -->|signs in| idp
  http -->|gets public keys| idp
  store --> db
  notifier -->|events| receiver
  monitoring -->|admin port| http
```

## The dependency rule

Code points inwards: `adapters` → `app` → `domain`. The domain knows nothing about HTTP or SQL, and
`app` states what it needs as interfaces in `ports.ts`. Lint fails when an import breaks this rule.
`src/server.ts` is the only file that connects the real parts.

## Recording a decision

The decision, its history entry and its notification are saved in **one transaction**. Sending
happens later, in the background. A slow or broken receiver can therefore never lose an event or
delay a user ([ADR 2](adr/0002-notifications-through-an-outbox.md)).

```mermaid
sequenceDiagram
  actor Lead
  participant App as Decision Log
  participant DB as PostgreSQL
  participant Receiver as Notification service
  Lead->>App: Record (with a request id)
  App->>App: Check token, membership, role and input
  App->>DB: Save decision + history + event together
  App-->>Lead: Saved
  loop Every second
    App->>DB: Take events that are due
    App->>Receiver: Send (3 second limit)
    alt Accepted
      App->>DB: Mark as delivered
    else Failed
      App->>DB: Try again later, up to 8 times
    end
  end
```

## Data

| Table                         | Holds                                   | Worth knowing                                                                           |
| ----------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------- |
| `projects`, `project_members` | Who has which role in which project     | Every access decision reads this, not the token                                         |
| `decisions`                   | The decision and its answer             | The database itself refuses an answer without a person, or a rejection without a reason |
| `audit_events`                | History                                 | A trigger refuses changes and deletes                                                   |
| `outbox`                      | Notifications waiting, sent or given up | Several instances can share the work                                                    |

Lists use a cursor (time and id) rather than page numbers, so the last page is as fast as the first,
and new decisions do not shift the pages.

## When something fails

| What fails           | What the user sees                                | What the system does                                            | Proven by                    |
| -------------------- | ------------------------------------------------- | --------------------------------------------------------------- | ---------------------------- |
| Notification service | Nothing                                           | Retries with a growing delay, then sets aside and alerts        | `resilience/dependencies`    |
| Database             | "Temporarily unavailable", within about 2 seconds | Answers 503, stays alive, reconnects by itself                  | `resilience/dependencies`    |
| Identity provider    | "Sign-in is temporarily unavailable"              | Keys already loaded work for up to 10 minutes; then answers 503 | `resilience/dependencies`    |
| One instance         | At most one failed request                        | Holds no state. Its unsent events return after 30 seconds       | Not rehearsed: needs preprod |
| A lost reply         | Presses the button again                          | Recognises the request id and returns the first result          | `integration/api`            |
| Two answers at once  | The second person is told it was already answered | The database lets only one through                              | `integration/api`            |

Every network call has a time limit: 2 seconds to connect to the database, 5 seconds for a query, and
3 seconds for the identity provider and the notification service.

## Deployment

One container image runs in every environment, and settings come from environment variables
([list](../.env.example)). At least two instances run behind a load balancer that ends TLS.

- Port 3000 serves users. The load balancer checks `/health/ready`.
- Port 9090 serves `/metrics`, and must be open to the monitoring network only.
- Set `TRUSTED_PROXY_HOPS=1` behind one load balancer. Otherwise all users share one rate limit.
- The rate limit is counted per instance, so the real limit grows with the number of instances.

## Decisions

1. [One application with clear inner boundaries](adr/0001-modular-monolith.md)
2. [Notifications through an outbox](adr/0002-notifications-through-an-outbox.md)
3. [Sign-in from the identity provider, permissions from our database](adr/0003-sign-in-and-permissions.md)
4. [A small web page without a framework](adr/0004-web-page-without-a-framework.md)
5. [Exceptions to the guideline](adr/0005-guideline-exceptions.md)
