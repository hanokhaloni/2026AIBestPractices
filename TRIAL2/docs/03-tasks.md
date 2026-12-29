# Tasks

Eleven tasks in four steps, each small enough for one or two pull requests. Copy them to Jira as they
are: the step is the epic. Estimates are for one developer who knows the stack.

"Built" means that the code and automated tests exist and pass. The task is **done** only when someone
other than the author has also checked it in the test environment. That has not happened yet.

## Step 1: Walking skeleton

| Task                               | Acceptance criteria                                                      | Days | State                                                           |
| ---------------------------------- | ------------------------------------------------------------------------ | ---- | --------------------------------------------------------------- |
| **T2-1** Project and local setup   | A new developer runs the project from the README in under 30 minutes     | 1    | Built. Not yet tried by a new developer                         |
| **T2-2** Pipeline                  | Every pull request runs all checks and scans, and a failure blocks merge | 1    | Written, [not switched on](../README.md#switch-on-the-pipeline) |
| **T2-3** Database, health and logs | Migrations go up and down; health shows the version; logs carry one id   | 1    | Built                                                           |
| **T2-4** Sign-in                   | 4.1                                                                      | 2    | Built. Not tried with a real provider                           |

## Step 2: Main journey

| Task                              | Acceptance criteria | Days | State |
| --------------------------------- | ------------------- | ---- | ----- |
| **T2-5** Record a decision        | 1.1–1.4, 4.2        | 2    | Built |
| **T2-6** Answer a decision        | 2.1–2.4, 4.3        | 2    | Built |
| **T2-7** List, filter and history | 3.1–3.4             | 2    | Built |

## Step 3: Integration

| Task                   | Acceptance criteria                       | Days | State                                 |
| ---------------------- | ----------------------------------------- | ---- | ------------------------------------- |
| **T2-8** Notifications | 5.1–5.4, tested against a simulator first | 3    | Built. Not tried with a real receiver |

## Step 4: Ready for production

| Task                               | Acceptance criteria                                                       | Days | State                                              |
| ---------------------------------- | ------------------------------------------------------------------------- | ---- | -------------------------------------------------- |
| **T2-9** Load and failure tests    | Targets hold at twice the peak; the system recovers from lost connections | 2    | Built. To be repeated in preprod                   |
| **T2-10** Operations               | Alerts, smoke test, runbook and restore drill work                        | 2    | Built. Alerts not yet tried in a monitoring system |
| **T2-11** Environments and release | Infrastructure as code; the same image reaches prod through preprod       | 5    | **Not started.** Needs a target platform           |

T2-4 comes before the features because every feature depends on knowing the user. T2-11 should start
as early as possible in a real project: it is the walking skeleton's last part, and it finds access
and network problems while they are cheap.

## Which test proves what

| Criterion     | Test                                                                                |
| ------------- | ----------------------------------------------------------------------------------- |
| 1.1, 1.4      | `unit/decision`, `integration/api`, `e2e/journeys`                                  |
| 1.2           | `unit/decision`, `integration/api`                                                  |
| 1.3           | `integration/api`: "returns the first decision when the same request arrives again" |
| 2.1, 2.2      | `unit/decision`, `integration/api`, `e2e/journeys`                                  |
| 2.3           | `integration/api`: "accepts exactly one of several simultaneous answers"            |
| 2.4           | `unit/decision`, `integration/api`                                                  |
| 3.1, 3.2      | `integration/api`: "pages through every decision once", "filters by status"         |
| 3.3           | `e2e/journeys` checks the empty list and the failure messages                       |
| 3.4           | `integration/database`: "protect the audit log"                                     |
| 4.1, 4.2, 4.3 | `integration/api`: "access (US-4)"                                                  |
| 5.1           | `contract/notifications`, `unit/decision-service`                                   |
| 5.2           | `resilience/dependencies`                                                           |
| 5.3           | `unit/notification-worker`, `integration/outbox`                                    |
| 5.4           | `unit/decision-service`, `unit/config`                                              |
| Load, speed   | `load/run`                                                                          |
| Accessibility | `e2e/journeys`: "no detectable accessibility problems"                              |
