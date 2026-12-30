# Security review

The most valuable thing here is **trust in the record**: an attacker gains most by reading another
client's decisions, or by faking an answer. This review covers the design and the code. It does not
replace the penetration test.

## What could an attacker try?

| Attempt                                  | Protection                                                                     | Test                     |
| ---------------------------------------- | ------------------------------------------------------------------------------ | ------------------------ |
| Read another project by changing an id   | Membership is checked on every request; the answer does not reveal what exists | `integration/api`        |
| Confirm as someone else                  | The name and role come from our database, never from the request               | `integration/api`        |
| Use a forged, expired or foreign token   | Signature, issuer, audience, expiry and algorithm are checked                  | `integration/api`        |
| Trick a user into the attacker's sign-in | `state` and PKCE; a sign-in this browser did not start is refused              | `e2e/journeys`           |
| Run a script through decision text       | Text is never treated as HTML, and a strict content security policy            | `e2e/journeys`           |
| Inject SQL                               | Values are always sent separately from the query                               | `integration/api`        |
| Rewrite history                          | An append-only trigger, and an answer can be given only once                   | `integration/database`   |
| Learn about the system from errors       | Safe messages with a reference id; details go only to the log                  | `integration/api`        |
| Read secrets or decisions in the logs    | Neither is logged, and tokens are removed as a safety net                      | `integration/operations` |
| Overload the service                     | Limits on requests, body size, page size and query time                        | `integration/api`        |
| Arrive through a dependency              | Exact versions, `npm audit`, and install scripts disabled in the image build   | `npm run audit`          |

## OWASP Top 10:2025

| Risk                                       | Where it is handled                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| A01 Broken access control                  | `DecisionService`, one membership check used by every operation                 |
| A02 Security misconfiguration              | `config.ts` stops the start on bad settings; security headers; non-root image   |
| A03 Software supply chain failures         | Locked versions, audit, Dependabot, pipeline actions pinned by commit           |
| A04 Cryptographic failures                 | HTTPS required in production for sign-in and notifications; no own cryptography |
| A05 Injection                              | Parameterised SQL, schema validation, text-only rendering                       |
| A06 Insecure design                        | This review, and rules enforced again by the database                           |
| A07 Authentication failures                | The identity provider handles passwords and extra factors                       |
| A08 Software or data integrity failures    | One image per commit; decision, history and event saved together                |
| A09 Security logging and alerting failures | Refused requests and membership changes are logged; alerts in `ops`             |
| A10 Mishandling of exceptional conditions  | One error handler; [failure table](02-architecture.md#when-something-fails)     |

## Before production

- [ ] Use two database users: one that owns the tables and runs migrations, and one for the
      application without the right to change tables. A table owner can remove the history trigger.
- [ ] Require TLS to the database, and turn on encryption at rest.
- [ ] Keep `DATABASE_URL` and `NOTIFICATIONS_TOKEN` in a secrets manager.
- [ ] Close port 9090 to everything except monitoring.
- [ ] Switch on the secret and code scans, which have **not** run yet.
- [ ] Alert on unusual numbers of refused requests (401, 403 and 404).
- [ ] Check against OWASP ASVS at the level agreed with the client, then hold the penetration test.
