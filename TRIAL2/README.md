# Decision Log

A small service where a project lead records what a client decided, and the client confirms or
rejects it. Nobody has to search old messages to find out what was agreed.

It is also a worked example of our software project engineering guideline: requirements,
architecture, tasks, code, tests and operations, all in this folder. All people, projects and
targets in it are invented.

## Run it locally

You need Node 22 or later (24 is used in production) and Docker.

```bash
cp .env.example .env
npm ci
docker compose up -d --wait     # database
npm run cli migrate up          # tables
npm run seed                    # example project
npm run dev:services            # sign-in page and notification simulator; keep it open
npm run dev                     # in a second terminal
```

Open <http://localhost:3000>, press **Sign in** and choose who to be. No passwords are involved.

- **Dana** leads the project and records decisions.
- **Omer** is the client contact, and confirms or rejects them.
- **Noa** can only read. **Eli** is not a member and sees nothing.

To see how the system behaves when the notification service fails, run
`SIMULATOR_MODE=error npm run dev:services`. The other modes are `refuse`, `slow` and `garbage`.

## Check your work

`npm run verify` runs everything a pull request must pass. The database must be running, and the
browser tests need `npx playwright install chromium` once.

| Command                    | What it checks                                              |
| -------------------------- | ----------------------------------------------------------- |
| `npm run test:unit`        | Business rules, with a coverage limit of 80%                |
| `npm run test:integration` | Real server and database, contracts, and broken connections |
| `npm run test:e2e`         | Main user journeys in a browser, and accessibility          |
| `npm run test:load`        | Performance targets, with 100,000 decisions                 |

After changing an API schema, run `npm run openapi` to update the published contract.

## Find your way

| Folder         | Contents                                                                    |
| -------------- | --------------------------------------------------------------------------- |
| `src/domain`   | Business rules. No framework, no database                                   |
| `src/app`      | Use cases, and the interfaces (`ports.ts`) they need                        |
| `src/adapters` | HTTP, PostgreSQL, sign-in and notifications                                 |
| `web`          | Browser interface                                                           |
| `migrations`   | Database changes                                                            |
| `contracts`    | What we promise the notification service                                    |
| `tools`        | Local sign-in page, simulator and example data. Not in the production image |
| `ops`          | Alerts, smoke test and restore drill                                        |
| `ci`           | GitHub settings, [waiting to be switched on](#switch-on-the-pipeline)       |

| Document                                   | Answers                                       |
| ------------------------------------------ | --------------------------------------------- |
| [Requirements](docs/01-requirements.md)    | What must it do, and how well?                |
| [Architecture](docs/02-architecture.md)    | How is it built, and what if a part fails?    |
| [Tasks](docs/03-tasks.md)                  | What was done, and which test proves it?      |
| [Security review](docs/04-security.md)     | What could an attacker try?                   |
| [Runbook](docs/runbook.md)                 | How do I release, roll back and fix it?       |
| [Guideline check](docs/guideline-check.md) | Which guideline rules are met, and which not? |
| [Decision records](docs/adr)               | Why was it built this way?                    |
| [API contract](docs/api/openapi.json)      | Which requests can I send?                    |

## Switch on the pipeline

GitHub reads its settings only from the root of a repository, and this project stays inside its own
folder. From the repository root:

```bash
mkdir -p .github/workflows
cp TRIAL2/ci/trial2.yml .github/workflows/
cp TRIAL2/ci/dependabot.yml TRIAL2/ci/pull_request_template.md .github/
```

Then protect `main` in the repository settings: require a pull request, one approval, and the checks
`verify`, `secrets` and `code-scan`.
