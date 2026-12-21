<p align="center">
  <a href="https://loopback-qa.vercel.app/"><img src="public/loopback-preview.jpg" width="100%" alt="Loopback. Who wrote slide 32? Live audience Q&amp;A in English and Japanese."></a>
</p>

<p align="center">
  <strong><a href="https://loopback-qa.vercel.app/">Try Loopback</a></strong> &nbsp; · &nbsp;
  <a href="https://loopback-qa.vercel.app/Loopback.mp4">Watch the 42-second demo</a> &nbsp; · &nbsp;
  <a href="https://loopback-qa.vercel.app/#closing">Go straight to slide 32</a>
</p>

<p align="center">
  <a href="https://github.com/javaskrskr/loopback/actions/workflows/ci.yml"><img src="https://github.com/javaskrskr/loopback/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-99e5d3"></a>
  <a href="https://github.com/javaskrskr/loopback/releases"><img alt="GitHub release" src="https://img.shields.io/github/v/release/javaskrskr/loopback?include_prereleases&amp;color=9ebfff"></a>
</p>

# Loopback

The speaker brings 31 slides. The audience writes the last one.

Loopback groups questions as people ask them. Press Next at the end of a talk and the closing slide shows the top questions, short answers and the slides that prompted them. The speaker can present in English while attendees read along in Japanese.

[Run locally](#run-on-your-laptop) · [Docker](#try-the-docker-replay) · [Set up a live event](AI_STUDIO.md) · [Architecture](#architecture) · [Contribute](CONTRIBUTING.md)

## Try it in a minute

1. Open the [audience view](https://loopback-qa.vercel.app/#demo) on slide 5. Click **Try a Japanese question**, then **Send**.
2. Switch to **Host** in the same tab. Two people have now asked about switching languages mid-sentence. Open **Slide 32** to see their question in English.
3. Exit the slideshow and return to **Audience**. Choose **日本語** and preview the Q&A. Open **My Build Pack** to take the question home as a project prompt.

| Ask on slide 5 | Read the answer in Japanese | Take home a Build Pack |
| :---: | :---: | :---: |
| [![Question composed in Japanese](docs/media/question.jpg)](https://loopback-qa.vercel.app/#demo) | [![Japanese closing slide](docs/media/japanese.jpg)](https://loopback-qa.vercel.app/#closing) | [![Project prompt and starter](docs/media/pack.jpg)](https://loopback-qa.vercel.app/#pack) |

The public demo runs in your browser with an original practice deck and sample answers. It requires no account or API key. The example button matches a prepared question. New text stays local and receives no live AI translation.

## What the speaker sees

[![Host overview with the grouped audience questions and draft answers on slide 32](docs/media/closing.jpg)](https://loopback-qa.vercel.app/#closing)

Open a topic to discuss it aloud or jump back to its source. After the talk, save a revised deck with the original pages intact. [See the host controls](docs/media/host.jpg).

| | Public demo | Self-hosted live event |
| --- | --- | --- |
| Slides | 31-page listening lab or local PDF | Shared PDF and synchronized stage |
| Audience | Switch roles in one tab | Named rooms and individual guest passes |
| Answers | Prepared bilingual examples | Gemini moderation, grouping and slide context |
| Build Pack | Local comparison project | Opt-in generation and optional verified email |

To reproduce the static site, run `npm ci` and `npm run build:demo`, then serve `.loopback-local/site/` over HTTP. The walkthrough links to the [hosted MP4](https://loopback-qa.vercel.app/Loopback.mp4), distributed separately from the source. The standard build below includes the server and a recorded meetup.

## Try the Docker replay

From a checkout of this repository, run the following commands with Docker running.

```sh
docker build -t loopback:local .
docker run --rm -p 127.0.0.1:8080:8080 loopback:local
```

Open [localhost:8080](http://localhost:8080) and choose **Try the demo**. No cloud account is required. The image contains a recorded example. Supply live settings at runtime only.

## Run on your laptop

Use Node 22.18+ or Node 24 LTS. The server runs TypeScript directly. From the project root run these commands.

```sh
npm ci
npm run dev
```

Open the localhost URL Vite prints. To request a different port use `npm run dev -- --port 5183`.

### Walk through the demo

1. Choose **Try the demo** for the audience view. On the homepage, **How it works** also offers direct entry to **Open host demo**, **Preview Q&A** and **Explore Build Pack**. Switch between **Audience** and **Host** in rehearsal. Typed examples use local rules. The event snapshot contains an earlier synthetic Gemini run.
2. In **Host → Add your slides**, paste a Drive PDF link or choose a local file, then choose **Open for practice**. The recognized 31-page AI audio deck has 16 bilingual practice questions with authored sample answers. When a deck is already connected, use **Change slides · PDF or Google Drive** below the stage. Switch to **Audience → Preview Q&A** and select **日本語** to read them in Japanese. The demo does not translate newly typed questions. Other PDFs start empty. Switch to **Audience**, ask about slide 11 and save a private idea.
3. Choose **Host → Present**. The last page is a live overview. With 10 original slides, the pager ends at 11. Press Next on slide 10 to see the most popular on-stage questions. On short screens, use the question controls to see all four answers without changing the slide number. Press Left to go straight back to slide 10. Try a two-minute pause, **Show themes now**, a topic, **View source** and **Back to Q&A**. Use the arrow keys to walk through ranked topics.
4. **Exit** leaves the full-screen stage. Download the digest or the combined PDF. **Review deck** opens the overview. Enable **Include individual Q&A pages** to edit or export the optional detail cards. Save a private version to keep the changes. The original source is untouched.
5. Return to **Audience**. Open **Download slides** beside the language menu (the download icon on small screens) and choose **PDF + my notes** or open **My Build Pack**. Try the prompt for each question. Select any notes to include in a practice pack. Its starter is a small example with instructions that runs locally.

## Live mode

Copy `.env.example` to `.env` if needed. Use server secrets for `GEMINI_API_KEY`, the Upstash REST URL and token, and either an organizer code (`HOST_PASSCODE`) or Google host login. See [AI Studio and Google sign-in](AI_STUDIO.md#named-rooms-and-google-hosts). Restart after configuration changes. Keep credentials out of Vite client variables.

1. **Host an event** opens a named room or resumes it. Pick a fresh name per event. All configured hosts can open any room. Use **Generate guest passes** for one ID and secret per attendee, or **Room setup & slide analysis** for a four-hour QR invite. No new environment variables are needed per room.
2. **Join as audience** takes the room name, guest ID and pass. Leave the ID blank for QR access. The server assigns a nickname tied to the guest pass, or to the browser for a QR guest. Share one CSV row per attendee, never the entire file. The guest ID cannot receive email.
3. In **Add your slides**, choose or drop a PDF you can distribute, or paste a downloadable Drive link. Select **Share with room** once. New live rooms start without demo questions. Selecting a talk slot is optional. Live sharing uses the PDF text for answers by default. Clear the checkbox before sharing to skip text extraction. **Read slide** and **Read all** separately authorize sending images to Gemini. An explicit slide summary takes precedence over extracted text. Use **Regroup questions** to refresh old answers.
4. Keep presenting. The collector accepts text or up to 30 seconds of recorded speech through **Ask → Voice**. Decisions checks PII, harassment, injection, security and safety. Only allowed questions go to the room. Held text is removed before storage. Only the author sees the risk report. The host gets a count. Private notes and ideas stay local unless explicitly included in a pack or shared as a separate submission.
5. A room lease coordinates automatic grouping. Keep the host tab open unless Cloud Tasks is configured. The projector shows a temporary count for new questions on the current page. No live approval or publish step is needed. Only stage-routed topics appear in Closing Q&A. Other accepted questions still get a practice prompt. Routing can be changed from **Question inbox & routing** or by the asker.
6. The final overview shows up to four public questions and their draft answers in English. Each audience member can select **日本語** for Q&A, prompts, the timer and the PDF overview on their device. A written speaker reply takes precedence and stays in its original language. The original PDF and spoken remarks are unchanged. Expand a topic to discuss it aloud, or jump to its source and back. **Exit → End event & start packs** closes submissions and runs consented requests. For a private edited export choose **Review deck**. **Apply AI edit** works on the selected closing card in live mode. A saved version can be viewed on reopening the source. For a spoken wrap-up, select **Edit slides → Standalone slides & MC audio**, select the takeaway slide, then choose **Generate MC Audio**. This reads your script. There is no continuous stage recording or interpretation.
7. **My Build Pack** offers immediate or after-event generation. Private notes and ideas start unchecked. Email delivery needs a separately verified address, Resend and consent. HTML and EML work without delivery. Save your private recovery code and room name. Anyone with those details can retrieve your stored pack.
8. Use `LOOPBACK_MANAGED=true` for managed slide edits, briefs and starter generation. Google stores managed interactions. Look in **Behind the scenes** for actual model calls. The old single event remains available under **Join as audience → Have an older invite with just one code?** with distinct `EVENT_PASSCODE` and `HOST_PASSCODE`.

Use **Open my saved Build Pack** on the home page for a previously generated copy. Enter your room name and saved private recovery code. You can use the eye button to verify an organizer code or guest pass you have typed.

For a separate local rehearsal, run `node --env-file=.env scripts/create-practice-room.mjs` with the configured organizer code and Upstash pair. This creates a new room and writes private sign-in details in a temporary directory outside the app. The temporary organizer code works only for that room on the local development server for 24 hours. The guest pass works for up to seven days. A live rehearsal uses the configured model services. Keep the credentials off the projector.

Redis retains the most recent 200 submissions. Inbox, recap, stage, text excerpts and upload records have separate 24-hour windows. Pack, room identity, image summaries and revision records last up to seven days after their latest write. Memory rooms disappear on restart. Device notes and practice versions persist locally. Plan a load test before a large event.

## Architecture

```mermaid
flowchart TD
  UI[React and Vite] -->|Replay| Snapshot[Recorded JSON and WAV]
  UI -->|Live /api| API[Same-origin Node or Vercel handlers]
  API -->|Text or audio| Collector[Collector · Interactions API]
  Collector --> Guard[Guard · Decisions API]
  Guard -->|Allow| Inbox[Event inbox]
  Guard -->|Held or sensitive| Report[Owner-only safety report]
  Inbox --> Prompt[Practice prompt for every accepted question]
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
  API -->|Permitted page images| Context[Gemini page context]
  Context --> Agg
  Host --> Review[Post-talk review and version history]
  Review --> Engine
  Review --> Export[Enhanced deck]
  API --> Store[Redis or process memory]
  API -->|Optional| Tasks[Cloud Tasks and authenticated worker]
  Tasks --> Agg
  Tasks --> Brief
  Brief -->|Separate verification and consent| Delivery[Resend and signed receipts]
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

### Separate integration checks

[The workflow smoke test](scripts/smoke-workflow.mjs) exercised a synthetic chart and a bilingual question through Gemini page analysis, Collector, Decision 2 moderation and routing, Hydrogen aggregation, a managed slide proposal, saved revision, host reply, opt-in brief and starter. The managed result reported `antigravity-preview-09-2026`. Tracked model usage for that run was about USD 0.13, a lower bound excluding probes, auxiliary guard calls, sandbox and infrastructure. No balance was confirmed. The 18-item recording above was preserved.

The offline suite covers 32 cases, including simulated Responses from Google and Resend, ownership, queue cancellation, late replies and revision conflicts. A separate Redis test uses an isolated event. A local 31-page rehearsal opened the overview at page 32 with 16 optional detail cards. A 10-page test produced an 11-page PDF by default. A separate two-browser check used synthetic slides and simulated Google responses for live routing, post-event packs and deck edits. Delivery and Cloud Tasks have no production verification yet. Avoid claiming successful delivery based on a preview or provider acceptance.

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

1. Use a new room name for each event. Change the deployment namespace in [event.config.json](event.config.json) if needed. Update titles, date, venue, talks, JP/EN labels, tone, networking prompts and example aliases. Keep at least one talk, with a unique stable ID for each. The config passcode is public demo data.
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
# Isolated synthetic image, managed review and starter. Disables Redis, email and Tasks internally.
node --env-file=.env scripts/smoke-workflow.mjs
npm run seed:run
```

## Project links

[Event settings](event.config.json) · [Recorded run](src/data/demo-snapshot.json) · [Demo assets](ASSETS.md) · [Release notes](CHANGELOG.md) · [Open-source readiness](OPEN_SOURCE_READINESS.md)

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Private security reports](SECURITY.md) · [MIT license](LICENSE)
