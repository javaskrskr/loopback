# loopback

Turn English and Japanese meetup questions into moderated Q&A, projector slides and a personal weekend project. Try the recorded Tokyo meetup first. Replay works without a Gemini key.

**[Wire up AI Studio and publish Loopback](AI_STUDIO.md)** · [Event settings](event.config.json) · [Recorded run](src/data/demo-snapshot.json) · [MIT license](LICENSE)

## Run on your laptop

Use Node 22.18+ or Node 24 LTS. The server runs TypeScript directly. From the project root run these commands.

```sh
npm ci
npm run dev
```

Open the localhost URL Vite prints. To request a different port use `npm run dev -- --port 5183`.

1. In **Collect**, click **Masked** to see two redacted examples. Only approved submissions appear in this feed.
2. In **Triage & Host**, inspect the four quarantined examples, change a route or host reply and click **Push to Slides**. This rebuilds the deck. Use **Undo** to restore the previous version.
3. In **Slides**, edit a title, hide or reorder slides, then **Present Fullscreen**. Use ←, → and Escape. The final replay slide has a bilingual audio clip. Download **HTML Deck** for offline projection. Markdown includes notes. JSON includes hidden slides and notes for editing. Audio plays in the app and is separate from the HTML export.
4. In **Build Pack**, choose `builder-07` or `shibuya-dev` for a saved starter. Download the script and README into a separate folder for each. Review generated code before running it. Export the brief as HTML or EML, or copy the prompt and open your preferred tool. No mail is sent.

## Live mode

If `.env` already has a working Gemini key, leave it in place. Otherwise use `cp -n .env.example .env` and fill in `GEMINI_API_KEY` privately. Restart Vite after changes. Never use a `VITE_` prefix for secrets.

- On the default local Vite server, choose **Live API** and join with `TOKYO26` to exercise host controls. This public demo code is a local convenience. A configured `HOST_PASSCODE` overrides it. Production requires a separate host secret.
- For a two-browser test, set distinct `EVENT_PASSCODE` and `HOST_PASSCODE` in `.env`. Join with the event code in a second tab and send a sample. Keep that tab open. On the host tab click **Refresh inbox**, then **Triage & Host → Re-run Triage**. Review, reply and **Push to Slides** to publish the Q&A context for briefs.
- From the original attendee tab, select the same alias and click the consent checkbox and **Consent & Generate Build Brief**. Generating code takes another click. A fresh page gets a new random attendee session. Asking for another alias cannot retrieve another session's notes.
- Use `LOOPBACK_MANAGED=true` to opt into managed slide editing, briefs and starter generation. Google stores these agent interactions. Ordinary model requests use `store: false`. Read the [data flow and setup guide](AI_STUDIO.md) before using real participant data.

## Architecture

```mermaid
flowchart TD
  UI[React and Vite] -->|Replay| Snapshot[Recorded JSON and WAV]
  UI -->|Live /api| API[Same-origin Node or Vercel handlers]
  API -->|Text or audio| Collector[Collector · Interactions API]
  Collector --> Guard[Guard · Decisions API]
  Guard -->|Allow| Inbox[Event inbox]
  Guard -->|Mask| Mask[Local redaction and Gemini masking]
  Mask --> Inbox
  Guard -->|Quarantine| Log[Host moderation only]
  Inbox -->|Host runs triage| Agg[Aggregator · Interactions API]
  Agg --> Router[Decision maker · Decisions API]
  Router --> Host[Host review and replies]
  Host -->|Push| Slides[Slide builder and editor]
  Host -->|Published answers| Brief[Opt-in Build Pack]
  Inbox -->|Own approved notes and consent| Brief
  Slides -->|Edit| Engine[Gemini model or managed Antigravity agent]
  Brief --> Engine
  Slides -->|Optional| Audio[Gemini TTS]
```

The shared implementation lives in [server/routes.ts](server/routes.ts) and [server/core.ts](server/core.ts). [Vite](vite.config.ts) and the [production Node server](server/start.mjs) use the same HTTP adapter. [Vercel functions](api) call those handlers directly. Only the server holds credentials. The browser supplies attendee or host codes and a temporary session ID.

## Recorded results

The saved **December 21, 2026** run used 18 synthetic bilingual submissions across three talks. It made 54 recorded calls, using Flash-Lite, Decision 2, Hydrogen and Flash TTS. The original slide edit and briefs used direct Gemini model calls. The managed agent passed a separate live smoke test with one bilingual question, a host reply, a slide edit and an opt-in brief.

| Measurement | Result |
| --- | ---: |
| Allowed / masked / quarantined | 12 / 2 / 4 |
| Mean Decisions guard call | 206 ms |
| Full batch elapsed | 163.863 s |
| Clusters / slides | 8 / 7 |
| Sample opt-in briefs / starters / MC clips | 3 / 2 / 1 |
| Input / output / thinking tokens | 29,544 / 20,255 / 12,738 |
| Total tokens | 62,537 |
| Estimated model cost | $0.25627 |

The 206 ms figure covers the Decisions call alone. Collection, extra masking and full generation take longer. These are sample outcomes, not a general accuracy benchmark. The saved estimate was originally $0.25510. Updating Flash-Lite and TTS rates against [Google's price list](https://aistudio.google.com/docs/pricing) yields about **$0.26** after per-call rounding. Probes, later tests, hosting and storage are excluded. Check the project's billing dashboard for actual charges. Live totals cover the visible room submissions and actions tracked in the current tab. See [pricing.ts](server/pricing.ts) for assumptions.

The replay keeps the measured usage and latency. Demo contact details were redacted and the two generated starter scripts were updated for SDK 3, browser escaping and local binding. All replay content, including simulated quarantine items, is bundled publicly. Never seed the replay with private event data.

## Hosting

**Google AI Studio** supports importing from GitHub and publishing to Cloud Run. For exact steps, a paste-ready Build prompt and direct deployment from this folder, see [AI_STUDIO.md](AI_STUDIO.md).

**Vercel** can deploy straight from this directory. Use the Vite preset, `npm run build`, output `dist`, and Node 24. Keep the root at this directory so Vercel sees the `api/` functions. For a replay-only site, leave production secrets unset.

```sh
npx vercel@latest login
npx vercel@latest link
npx vercel@latest deploy
npx vercel@latest deploy --prod
```

For a live event, configure [Upstash Redis REST](https://upstash.com/docs/redis/features/restapi) for a shared inbox across functions. Add these **Production** secrets through Project Settings or the CLI prompts. Use distinct random event and host codes. Keep the host code private.

```sh
npx vercel@latest env add GEMINI_API_KEY --environment production --sensitive
npx vercel@latest env add HOST_PASSCODE --environment production --sensitive
npx vercel@latest env add EVENT_PASSCODE --environment production --sensitive
npx vercel@latest env add UPSTASH_REDIS_REST_URL --environment production --sensitive
npx vercel@latest env add UPSTASH_REDIS_REST_TOKEN --environment production --sensitive
npx vercel@latest deploy --prod
```

Optionally set `LOOPBACK_MANAGED=true` in Production before redeploying. Check `/api/health` for `liveConfigured: true` and `room: "redis"`. Preview deployments need their own settings and a separate database or event ID. See the [Vercel deployment](https://vercel.com/docs/cli/deploy) and [environment variable](https://vercel.com/docs/cli/env) guides.

## Reuse at another meetup

1. Give [event.config.json](event.config.json) a unique `eventId` for every event. Update titles, date, venue, talks, JP/EN labels, tone, networking prompts and example aliases. Keep at least one talk, with a unique stable ID for each. The config passcode is public demo data.
2. Restart or redeploy. Live mode loads the event from the server. The Tokyo replay stays independent. Change the example prompts in [CollectTab](src/components/CollectTab.tsx) and [SlidesTab](src/components/SlidesTab.tsx) if your talks differ. Edit [slide templates](src/utils/slides.ts) for the closing message.
3. For a new public replay, update [synthetic inputs](src/data/seed-inputs.json), sample aliases, replies and script in [the seed runner](scripts/run-seed-pipeline.mjs). Review the results before publishing. Rotate the private codes and disable live access after the event.

## Verification

```sh
npm test
npm run build
node scripts/check-production.mjs
git check-ignore -v .env
npm start
```

The build type-checks React, server and function code. The production check briefly opens a local port. `npm start` serves the build and API on port 8080 or `PORT`. `npm run preview` only serves static replay.

The following optional checks call Google and can consume quota. The smoke test uses synthetic data and needs a local memory room without Redis settings. The seed runner replaces the replay JSON and, when TTS succeeds, its WAV.

```sh
npm run probe
npm run probe:agent
LOOPBACK_MANAGED=true node --env-file=.env scripts/smoke-live.mjs
npm run seed:run
```
