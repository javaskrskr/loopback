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

### Walk through the demo

1. **Audience** opens first. Type a question and send it. Talk selection is automatic unless you pick a speaker. This local rehearsal uses simple rules for new questions. It never calls a model. The preloaded examples come from the recorded Gemini run.
2. Switch to **Host**. Find the question in the queue and on the **Stage screen**. Open **Held** to inspect blocked examples. Change a destination or reply to see the stage update. **Room activity** contains model metrics.
3. In **Host → Connect a Google Drive PDF**, paste a downloadable Drive link or open a file locally. The app recognizes the 31-page AI audio talk and loads original bilingual practice questions for its topics. Other PDFs get numbered pages and an empty queue. Disconnect to restore the meetup replay. Switching decks resets rehearsal questions.
4. Go to slide 11 and switch to **Audience**. The question box follows the presenter. Use the slide menu to ask about another page. Sending resumes following. On **Host**, click a question’s slide label to jump back to the diagram. **This slide** filters the queue. **Q&A** shows the approved stage questions for that page.
5. **Edit slides** opens that PDF page. Place a question, add a caption or cover text with a solid box. Use **Undo** or **Remove text** to reverse an edit. **Download edited PDF** renders changed pages as images and copies unchanged pages. The original stays intact. PDF edits are visual overlays and cannot recover embedded images as editable PowerPoint objects. They are unsuitable for redacting sensitive material.
6. **Edit generated Q&A** opens the automatic deck for that page. Manual changes to the generated deck pause its updates. Resume rebuilds it from questions. This editor exports the generated slides as HTML, Markdown or JSON. PDF edits stay separate and do not pause grouping.
7. Disconnect the deck and return to **Audience → My build pack**. Try the saved examples for `builder-07` or `shibuya-dev`. Download each starter script and README into a separate folder and review the code. Export a brief as HTML or EML. No mail is sent.

## Live mode

If `.env` already has a working Gemini key, leave it in place. Otherwise use `cp -n .env.example .env` and fill in `GEMINI_API_KEY` privately. Restart Vite after changes. Never use a `VITE_` prefix for secrets.

- Select **Join live**. Your code determines your role. Set distinct `EVENT_PASSCODE` and `HOST_PASSCODE` values in `.env`. Only local Vite uses the defaults `GUEST26` and `TOKYO26` when the corresponding value is missing. Production requires a private host code.
- Join with each code in separate tabs. Send text or a short voice memo as the attendee. Open tabs check the room every few seconds. New approved questions trigger grouping, routing and slide updates automatically. One browser holds a processing lease per batch. Keep at least one tab open. Closing all tabs pauses processing until someone reconnects.
- Guests can change the destination beside their own question. Hosts can override it, reply, pause stage updates or refine **Grouping preferences**. Replies and routing overrides survive regrouping. Review questions before projecting sensitive events. Use **Pause** to freeze the projection while processing continues.
- The attendee's **My build pack** combines their approved questions with current replies. Only explicit consent triggers generation. Starter code takes a separate click. Keep the same tab and alias to retain access.
- Use `LOOPBACK_MANAGED=true` to opt into managed slide editing, briefs and starter generation. Google stores these interactions. Ordinary model requests use `store: false`. Read the [setup guide](AI_STUDIO.md) before using real participant data.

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
  Inbox -->|Automatic batches| Agg[Aggregator · Interactions API]
  Agg --> Router[Decision maker · Decisions API]
  Router --> Slides[Live Q&A and takeaway slides]
  Router --> Host[Optional host overrides and replies]
  Host --> Slides
  Host -->|Answers| Brief[Opt-in Build Pack]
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
2. Restart or redeploy. Live mode loads the event from the server. The Tokyo replay stays independent. Change the example prompts in [SlidesTab](src/components/SlidesTab.tsx) if your talks differ. Edit [slide templates](src/utils/slides.ts) for the closing message.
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

With configured room credentials, `node --env-file=.env scripts/check-room.mjs` verifies both roles, sync and reply persistence in a separate event namespace with synthetic data. It uses the configured store and makes no model calls.

The following optional checks call Google and can consume quota. The smoke test uses synthetic data and needs a local memory room without Redis settings. The seed runner replaces the replay JSON and, when TTS succeeds, its WAV.

```sh
npm run probe
npm run probe:agent
LOOPBACK_MANAGED=true node --env-file=.env scripts/smoke-live.mjs
npm run seed:run
```
