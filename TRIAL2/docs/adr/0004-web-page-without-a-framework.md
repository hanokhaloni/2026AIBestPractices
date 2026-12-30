# ADR 4: A small web page without a framework

**Status:** accepted, 2026-12-29

## Context

The interface is one page with a list and two short forms.

## Decision

Write it in plain TypeScript, HTML and CSS, compiled by the same compiler as the server.

## Alternatives

- **React or Angular**, which the team knows well. Each adds a build chain and regular updates that a
  single page does not repay.

## Consequences

- There are no browser dependencies to update or scan, and a strict content security policy is easy.
- The page updates its elements by hand. This stops being pleasant beyond two or three screens.
- **Revisit** this decision when a third screen is needed. The API does not change either way.
