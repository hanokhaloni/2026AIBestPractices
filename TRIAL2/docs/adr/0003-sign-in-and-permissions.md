# ADR 3: Sign-in from the identity provider, permissions from our database

**Status:** accepted, 2026-12-29

## Context

Users already have accounts with the organisation. The same person can be a lead in one project and a
viewer in another.

## Decision

- Sign in with OpenID Connect (authorization code with PKCE). The server checks the signature, issuer,
  audience and expiry of every token.
- Take only the user id from the token. Read the role from `project_members` on every request.
- Keep the token in the page's memory, never in browser storage.

## Alternatives

- **Roles inside the token.** Removing someone would take effect only when their token expires, and
  every project would need its own group in the identity provider.
- **A server session with a cookie.** This is a good choice too, and hides the token from the page
  completely. It needs shared session storage and protection against cross-site requests.

## Consequences

- Removing a member takes effect on their next request.
- Reloading the page asks for sign-in again. This is usually one click, because the identity provider
  remembers the user.
- Any provider that follows the standard and signs access tokens as RS256 JWTs should work. The user id
  is the `sub` value. **Only the local development provider has been tested.** Test with the real one
  in the first sprint.
