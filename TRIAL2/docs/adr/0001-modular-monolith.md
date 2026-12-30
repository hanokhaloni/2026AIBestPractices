# ADR 1: One application with clear inner boundaries

**Status:** accepted, 2026-12-29

## Context

The system has one main concept, one team and a peak of 50 requests a second.

## Decision

Build one application in TypeScript, on Node, Fastify and PostgreSQL. Separate business rules, use
cases and adapters inside it, and let lint enforce the direction of imports.

## Alternatives

- **Separate services** for decisions and notifications. This adds deployments, network failures and
  monitoring, with no need for separate scaling.
- **A layered application without enforced boundaries.** It is quicker to start, but rules soon leak
  into HTTP handlers and SQL, where they are hard to test.

## Consequences

- One thing to deploy, monitor and debug.
- Business rules are tested in milliseconds, without a database.
- There are a few more files and interfaces than the smallest possible version.
- The notification worker can become its own process later without changing the business rules.
