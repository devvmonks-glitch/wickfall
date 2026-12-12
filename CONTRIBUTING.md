# Contributing

Two developers, one repo. Keep it simple.

## Git workflow

- `main` must always build and run.
- Work on short-lived branches: `feat/lantern-sharing`, `fix/reconnect-timeout`, `docs/roadmap`.
- Open a pull request into `main`; the other person reviews before merging. Small PRs (under ~400 changed lines) get reviewed faster.
- Squash-merge, then delete the branch.
- Pull `main` before starting new work: `git pull --rebase`.

## Commit messages

Imperative, short subject: `Add lantern oil drain`, `Fix interpolation jitter at 20 Hz`.

## Code conventions (once code exists)

- TypeScript, strict mode.
- `client/` never imports from `server/` and vice versa; shared code lives in `shared/`.
- No allocations inside per-frame loops (reuse vectors, pool objects).
- The server is authoritative: clients send inputs, never results (positions, scores, inventory).
- Every new dependency gets a one-line justification in its PR and must work on the oldest Chrome we support.
- Never commit secrets. Server config comes from environment variables; `.env` is git-ignored.

## Performance rule

Any PR that touches rendering must state its draw-call and triangle impact on the Potato preset (from the in-game perf overlay, once it exists).
