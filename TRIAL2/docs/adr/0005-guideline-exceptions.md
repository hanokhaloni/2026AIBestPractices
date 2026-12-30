# ADR 5: Exceptions to the guideline

**Status:** proposed, 2026-12-29. Needs approval from the team lead.
**Owner:** team lead. **Expires:** 2027-03-31.

## Context

The guideline allows an exception only when it is written down, with a reason, an owner and an expiry
date. This project is an example built in an empty repository, with no client and no cloud account.

## Decision

| Rule                                                 | Exception                                                     | Reason                                                             | Ends when                                |
| ---------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------- |
| Pull requests of about 100 lines                     | The first pull request holds the whole project                | There was nothing to change in small steps; it has ordered commits | The first pull request is merged         |
| Checks and scans run on every pull request           | The pipeline is written but switched off                      | GitHub reads it only from the repository root, outside this folder | The files in `ci` are copied             |
| One artifact is promoted through test, preprod, prod | There are no environments, and no infrastructure as code      | No cloud account or target platform was given                      | A target platform is chosen              |
| Dashboards show the golden signals                   | The metrics, queries and alerts exist; no dashboard was built | There is no monitoring system to build it in                       | The first environment exists             |
| Someone else checks each feature                     | Only automated tests have checked the acceptance criteria     | One author                                                         | A reviewer goes through the user stories |

## Consequences

The project shows how to work, but it is **not ready for production**. The
[guideline check](../guideline-check.md) lists what is still missing.
