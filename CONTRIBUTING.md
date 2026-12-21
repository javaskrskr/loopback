# Contributing to Loopback

Try the [rehearsal](README.md#walk-through-the-demo) first. A useful first patch might improve a Japanese label, keyboard navigation or a failing test with synthetic slides.

## Set up a branch

Fork the repository, clone your fork and create a branch for one change. Install Node 22.18+ or Node 24 and run the following from the project root.

```sh
npm ci
npm run dev
```

Replay works without secrets. Vite loads server settings from local environment files. Keep real presentations, room passes, webhook payloads, service credentials and participant data outside the patch. Use an invented event with fictional attendees.

## Where to work

- Start with `src/components/Home.tsx` for onboarding and `src/App.tsx` for role navigation.
- Stage presentation and closing Q&A use `Presentation.tsx`, `Live.tsx` and `OverviewGrid.tsx` in `src/components`.
- Server routes live in `server/routes.ts`. Check room ownership, consent and data retention when changing how records move between the audience, host and AI services.
- Read [asset notes](ASSETS.md) before replacing a replay. Seed and probe commands can spend API credit.

## Before opening a pull request

```sh
npm test
npm run build
node scripts/check-production.mjs
git diff --check
```

GitHub Actions repeats the offline checks on Node 22 and 24 and starts a separate Docker replay. To reproduce the latter, run `docker build -t loopback:local .` followed by `bash scripts/check-container.sh` with Docker, Node and curl installed.

Include the user-visible problem, how to reproduce it, and the checks you ran. Add a regression test for behavior changes. For interface changes, try the affected roles on a phone and a projector in English and Japanese. Share only redacted screenshots. Call out anything you could not verify.

Read the [code of conduct](CODE_OF_CONDUCT.md). Use [private reporting](SECURITY.md) for security issues.
