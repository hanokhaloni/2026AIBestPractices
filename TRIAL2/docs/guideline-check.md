# Guideline check

Checked on 2026-12-29 against the ten rules of the software project engineering guideline.
**Four are met, four are partly met, and two are still to do.** What is missing needs a repository
setting, a second person, or an environment that does not exist yet. The reasons are in [ADR 5](adr/0005-guideline-exceptions.md).

| #   | Rule                                            | State     | Evidence, or what is missing                                                                                         |
| --- | ----------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | Acceptance criteria before coding               | Met       | [Requirements](01-requirements.md), and [which test proves each](03-tasks.md#which-test-proves-what)                 |
| 2   | `main` is always releasable and protected       | **To do** | Protect `main` in the repository settings                                                                            |
| 3   | Small pull requests, reviewed by someone else   | **To do** | The first one is large, and needs a reviewer                                                                         |
| 4   | Tests run on every pull request and block merge | Partly    | `npm run verify` passes locally. The [pipeline](../README.md#switch-on-the-pipeline) must be switched on             |
| 5   | One build promoted unchanged                    | Partly    | The pipeline builds one image per commit. There are no environments to promote it through                            |
| 6   | No secrets anywhere                             | Met       | Only local example values. The automatic scan has not run yet                                                        |
| 7   | A rollback that has been tried                  | Partly    | Undoing the migration was tried locally. An image rollback needs a second version and preprod                        |
| 8   | Health checks, structured logs and alerts       | Partly    | `integration/operations` proves health and logs. The [alerts](../ops/alerts.yml) have not run in a monitoring system |
| 9   | Load and security testing start early           | Met       | Results below, [security review](04-security.md)                                                                     |
| 10  | Client decisions are written down               | Met       | Assumptions are marked, and open questions are listed. There is no real client                                       |

## What was run

All of it ran on one development machine, so the load result shows that the design is sound. It does
not predict production.

| Check                                                      | Result                                                     |
| ---------------------------------------------------------- | ---------------------------------------------------------- |
| Unit tests                                                 | 40 passed, 96% of the statements in business logic covered |
| Integration, contract and failure tests                    | 48 passed                                                  |
| Browser journeys and accessibility                         | 6 passed, in Chromium                                      |
| Load: 100 requests a second, 100,000 decisions, 10% writes | 97.5% under 88 ms (target: 300 ms), no failures            |
| Known vulnerabilities in dependencies                      | 0                                                          |
| Production build started, smoke test, clean stop           | Passed, without a container                                |
| Backup restored into a new database and compared           | Passed, with a nearly empty database                       |

## What was not run

- **Building the container image.** The machine could not download the base image. Each step of the
  `Dockerfile` was run by hand instead.
- **The pipeline, the secret scan and the code scan.** They run only on GitHub.
- **The alert rules** in a real Prometheus.
- **A real identity provider and a real notification service.**
