# Working on Decision Log with AI

- Start from an acceptance criterion in `docs/01-requirements.md`. If none covers the request, ask.
- Write the failing test first. Tests must check the requirement, not repeat the code.
- Run `npm run verify` before saying that something works.
- `src/domain` imports nothing from outside itself. `src/app` imports only `domain`. Lint enforces it.
- Every query for project data goes through a membership check in `DecisionService`.
- Never log decision text, tokens or request bodies.
- Never edit a migration that has been merged. Add a new one that also works with the previous version.
- Ask before adding a dependency. Check that the package exists, is maintained, and is needed.
- Use only the invented people in `tools/dev-users.ts`. No real names or client data anywhere.
- Keep each pull request to one thing, about 100 changed lines.
- Update the document that describes what you changed, in the same pull request.
