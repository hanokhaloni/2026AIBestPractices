# Runbook

Start with the symptom. The commands assume `DATABASE_URL` is set, and `$URL` is the address of the
service. In the production image, use `node dist/cli.js` where this page says `npm run cli`.

## First three checks

1. `curl $URL/health/live`: is it running, and which version?
2. `curl $URL/health/ready`: can it reach its database?
3. Did anything change just before the problem? If a release did, [roll back](#roll-back) first.

A user's error message includes a reference. Search the logs for it: every line of that request has
the same value in `reqId`, and notifications carry it as `correlationId`.

## Service is down

- **`live` does not answer:** read the last log lines. "Invalid configuration" lists every wrong
  setting. Otherwise restart the instance.
- **`live` answers but `ready` gives 503:** the database cannot be reached. Check that it is running,
  its connection limit, and the network. The service reconnects by itself, so do not restart it.

## Many errors

Search the logs for `"request failed"` and look at `err`.

| `err` contains                            | Meaning                       | Do                                            |
| ----------------------------------------- | ----------------------------- | --------------------------------------------- |
| `ECONNREFUSED`, `Connection terminated`   | The database is unreachable   | See above                                     |
| `timeout exceeded when trying to connect` | All connections are busy      | See [slow responses](#slow-responses)         |
| `Sign-in is temporarily unavailable`      | The identity provider is down | Check its status page. Nothing to fix here    |
| Anything else                             | Probably a bug                | Roll back, then open a bug with the reference |

## Slow responses

1. Look at `db_pool_connections{state="waiting"}`. Above zero, requests are queuing for the database.
2. Find slow queries:
   `SELECT now() - query_start AS age, state, query FROM pg_stat_activity ORDER BY age DESC LIMIT 10;`
3. Compare traffic with the agreed peak of 50 requests a second. Above it, add an instance.

## Notifications not arriving

Users are not affected. Look for "notification will be retried" or "notification gave up" in the
logs; `reason` says why.

| `reason`                                   | Do                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------- |
| `timeout`, `connection failed`, `HTTP 5xx` | Contact the owner of the receiver. Retries continue by themselves   |
| `HTTP 401`, `HTTP 403`                     | Replace the token, then requeue                                     |
| `HTTP 400`, `HTTP 422`                     | The contract is broken. Compare with `contracts`, fix, then requeue |
| `unexpected response`                      | Something else answered, often a proxy. Check `NOTIFICATIONS_URL`   |

Send given-up events again, after the cause is fixed: `npm run cli notifications requeue`

To stop sending, set `NOTIFICATIONS_ENABLED=false` and restart. Waiting events stay and are sent when
it is on again. Events that happen while it is off are not saved for later.

## Release

1. Check that the pipeline is green on `main`, and note the version that runs now.
2. In preprod: apply migrations, deploy the image, run the smoke and load tests, and rehearse the
   rollback.
3. Get approval from the named person.
4. In prod: `npm run cli migrate up`, deploy **the same image**, then
   `ops/smoke.sh $URL <version>`.
5. Watch errors and response times for 30 minutes. Send the changelog to the client.

Migrations run before the new version, and must also work with the old one.

## Roll back

1. Deploy the previous image. Do **not** undo migrations: the previous version works with them.
2. Run `ops/smoke.sh $URL <previous version>`.
3. Tell the client, and only then look for the cause.

`migrate down` deletes data. Use it only in development.

## Back up and restore

The target is to lose at most 15 minutes, so the database needs continuous backup with point-in-time
recovery. Set this up in the platform; a nightly backup is not enough.

- **Drill, at least twice a year:** `DATABASE_URL=... ops/restore-drill.sh`. It restores a copy next to
  the original, compares it and removes it. Run it in a quiet hour, with a user that may create databases.
- **Real restore:** restore into a **new** database, check it, change `DATABASE_URL`, and restart.
  Keep the damaged database until the incident review is finished.

After a restore, some notifications can be sent twice. Receivers ignore repeated ids.

## Manage projects and members

```bash
npm run cli project add "City library app"                       # prints the project id
npm run cli member set <projectId> <userId> "Dana Levi" lead     # lead, client or viewer
npm run cli member remove <projectId> <userId>
```

`userId` is the `sub` value of the person's token. Changes work from the next request, and are logged
with `"audit":true`.

## First connection to the notification service

The real service is reachable only from production, so its first use is planned as its own step and
never as part of a release.

1. Agree on a time with the owner of the receiver, who must be available. Confirm that they accept
   [the contract](../contracts/notification-event.schema.json) and ignore repeated ids.
2. Set the address and token, and turn on `NOTIFICATIONS_ENABLED`.
3. Record one decision in a test project. Check "notification delivered" in the log, and ask the owner
   to confirm that it arrived.
4. Watch for an hour. At any problem, turn the flag off: users are not affected.

## What to watch

| Signal     | Query                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------- |
| Latency    | `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))` |
| Traffic    | `sum(rate(http_request_duration_seconds_count[5m]))`                                     |
| Errors     | `sum(rate(http_request_duration_seconds_count{status=~"5.."}[5m]))`                      |
| Saturation | `db_pool_connections`, `nodejs_eventloop_lag_p99_seconds`                                |

Build the first dashboard from these four rows. The alerts are in [`ops/alerts.yml`](../ops/alerts.yml).

## Accounts and dates to fill in

| Item                       | Owner | Expires |
| -------------------------- | ----- | ------- |
| TLS certificate            | —     | —       |
| Identity provider client   | —     | —       |
| Notification service token | —     | —       |
| Database password          | —     | —       |
