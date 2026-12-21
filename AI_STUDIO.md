# Connect Loopback to Google AI Studio

For a first test, keep the app on your laptop and use AI Studio for the API project. Once the live flow works, publish the same app from AI Studio or deploy directly from this directory. No Google Slides OAuth setup is needed.

## 1. Pick the project that owns your credits

1. Open [Google AI Studio → API keys](https://aistudio.google.com/apikey). If the project you expect is missing, go to **Dashboard → Projects → Import projects** and select your Google Cloud project.
2. Check the project and billing tier before creating a key. Use a key belonging to the project with the intended quota or credits. If the existing key works, reuse it for the local check. Never paste the key into a chat, a slide, a browser form in Loopback or source control. [Google's key guide](https://aistudio.google.com/docs/api-key) explains project selection and key types.
3. Locally, put the key in the ignored `.env` file as `GEMINI_API_KEY`. Use [the example](.env.example) for field names. Restart the server after editing it.

```sh
npm run probe
npm run dev
```

Check for `ok: true` in the model probes. Decision 2 should show typed answers and zero output tokens. The TTS probe should have `hasAudio: true` when available. Probes use small synthetic inputs and can incur charges. If the project lacks model access, check the specific model and quota before changing billing. Replay needs no credentials.

### Named rooms and Google hosts

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients), configure branding and audience, then create a **Web application** OAuth client. Add the exact app origins under authorized JavaScript origins, including `http://localhost:5183` for local testing and the deployed HTTPS origin. For a preview use the app's actual origin. If an embedded preview blocks sign-in, test the app in a separate tab on a registered origin. Follow [Google’s client setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).
2. In the server environment set `GOOGLE_CLIENT_ID` to the web client ID and `LOOPBACK_GOOGLE_HOSTS` to the three organizer email addresses, separated by commas. Keep the allowlist server-side. For Google-only host access leave `HOST_PASSCODE` unset in production. Setting a private code enables an additional organizer login. Loopback uses [server verification of Google ID tokens](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token). A Studio editor login does not automatically sign someone in to this app.
3. Configure the Upstash REST pair once. In **Host an event** enter a room name before using the Google button or organizer code. All allowlisted hosts share access. From **Generate guest passes**, choose 1–1,000 attendees per CSV, up to 3,000 issued per room. Distribute one row privately to each guest. The email-shaped IDs are temporary login identifiers. They have no inbox. The server saves a hash of each ID and random pass combination. The current room session token lasts 24 hours.
4. For walk-ins use **Room setup & slide analysis → Create 4-hour QR invite**. The link includes the room name. Returning from the same browser with a valid invite restores the nickname. Rotating an invite prevents new joins with the old code. Existing sessions last until expiry. The individual guest passes work across devices. On-device notes do not travel with the pass.

## 2. Understand what the buttons call

| Button | Server route | What does the work |
| --- | --- | --- |
| Join live or automatic refresh | `POST /api/room` | Actions `open-room`, `join-room` and `passes` handle organizers and guests. Subsequent requests use a room-bound token. |
| Send | `POST /api/submit` | Flash-Lite classifies text. Flash processes audio. Decision 2 scores five risk categories and selects an action in one call. Only an allow result can enter live grouping. |
| Automatic grouping or host regroup | `POST /api/room` action `sync` or `POST /api/aggregate` | Hydrogen clusters approved notes. Decision 2 routes each cluster and scores demand and build potential. |
| Stage updates | `src/utils/slides.ts` | The closing stage in `src/components/Live.tsx` broadcasts topics, answers, countdown and source-page jumps via the room API. No separate publish step. |
| Apply AI Edit | `POST /api/slides`, action `ai-edit` | A model or managed agent returns edited JSON. Undo keeps a local previous copy. |
| Consent & generate my brief | `POST /api/build-pack`, action `brief` | Checks the session, approved sources, selected private notes and related replies. |
| Generate Runnable Starter Demo | Same route, action `starter-demo` | Generates a script and README on request. Loopback never runs the generated code. |
| Read slide | `POST /api/review`, action `context` | Authorized image → Gemini → editable cached title and summary |
| Review deck | `POST /api/review`, actions `history`, `suggest` and `save` | Source-checked questions and an optional managed proposal. Save verifies the revision number. |
| Finish event | `POST /api/review`, action `finish-event` | Closes new submissions and processes opted-in requests. |
| Schedule and retrieve | `POST /api/build-pack`, actions `schedule`, `cancel`, `read`, `recover`, `erase` | Owner-scoped exports and status |
| Email | `POST /api/build-pack`, actions `request-code`, `verify`, `email` | Address challenge and consent, followed by signed delivery events on the Node backend |
| Generate MC Audio | `POST /api/tts` | Flash TTS synthesizes the wrap-up on the takeaway slide. |

### Decisions API

The app already registers the questions in code. There is no classifier to train or separate key to create in AI Studio. [Google's Decisions API](https://aistudio.google.com/docs/decisions-api) evaluates independent questions over the same input in one pass. Here is a minimal server-side example using the installed SDK.

```ts
import { GoogleGenAI } from '@google/genai';

const beta = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
});

const result = await beta.decisions.create({
  model: 'gemini-decision-2',
  input: 'How should we measure voice latency? 日本語でも使えますか？',
  questions: {
    needs_host: { type: 'noul', instructions: 'Does only the organizer know the answer?' },
    route: {
      type: 'choice',
      instructions: 'Pick a destination.',
      criteria: { stage: 'Group discussion', followup: 'Individual follow-up' },
    },
    value: {
      type: 'score',
      instructions: 'Rate usefulness to the room.',
      criteria: ['Niche', 'Several attendees', 'Most attendees'],
    },
  },
});
console.log(result.answers);
```

- `noul` returns a probability. [runSafetyGuard](server/core.ts) holds harassment, injection, security or safety risk at 0.65 and requests masking for PII at 0.55. Live submissions requiring masking also stay private. A quarantine choice also blocks the item. Missing moderation results fail closed.
- `choice` selects one named option. The real router has four destinations, including speaker follow-up and konshinkai. The host can override it.
- `score` uses an ordered rubric. Loopback uses three levels for crowd value and build potential. Tune thresholds against reviewed JP/EN examples before relying on them at a new event. The Decision 1 fallback may behave differently.

### Managed agent

In the default path, Loopback supplies task instructions and JSON schemas to [Gemini Interactions](https://aistudio.google.com/docs/interactions-overview). In managed mode the same tasks use Google’s hosted Antigravity agent. AI Studio's own coding assistant helps edit the repository. The runtime agent operates only when a live action requests it.

1. Run `npm run probe:agent` to verify access using a tiny JSON task. This creates a stored agent interaction.
2. Set `LOOPBACK_MANAGED=true` on the **server**, restart and check `/api/health` for `managed: true`. This is a configuration indicator. Verify a real call with the next step.
3. Choose **Host an event**, then open **Edit slides**. With a PDF loaded, choose **Standalone slides & MC audio** for the standalone editor. Try “Set the English title on slide 1 to Welcome, Tokyo. Keep everything else.” Confirm the success banner reports `antigravity-preview-09-2026`. Try Undo. The Build Pack confirmation also reports the actual provider.
4. For a repeatable end-to-end check without changing the replay, run `LOOPBACK_MANAGED=true node --env-file=.env scripts/smoke-live.mjs` with Redis variables unset. It uses a fresh in-process room.

[server/managed.ts](server/managed.ts) supplies the agent ID, an isolated remote environment with network access disabled, instructions and the output schema. With the same beta client the core call looks like this.

```ts
const edit = await beta.interactions.create({
  agent: 'antigravity-preview-09-2026',
  environment: { type: 'remote', network: 'disabled' },
  tools: [{ type: 'code_execution' }],
  store: true,
  input: 'Suggest a short bilingual title for a Tokyo meetup recap.',
});
console.log(edit.output_text);
```

No saved custom agent ID is needed. See Google's [managed agent quickstart](https://aistudio.google.com/docs/managed-agents-quickstart) and [inline customization guide](https://aistudio.google.com/docs/custom-agents). Loopback supplies no API key or other environment variables to the remote sandbox. Managed requests require storage. Disable this option for events where those interactions should not be stored. The direct model path uses `store: false`, which controls Interactions history. Review Google's data terms separately.

Agent access errors 403/404 fall back to a direct model. Other failures such as timeouts surface as errors to avoid retrying a costly agent task. Inspect the returned model name. Longer tasks may hit hosting time limits. If needed, turn managed mode off and retry a smaller edit.

## 3. Publish from AI Studio

**Use this route once the desired revision is on GitHub.** Uncommitted local files do not appear in a GitHub import. If you want to keep the code local, skip to the next section.

1. In [AI Studio Build](https://aistudio.google.com/apps), choose **Web** and use **+ → Import from GitHub**. Select the repository and branch containing `src/`, `server/`, `api/`, `public/`, the lockfile and `event.config.json`. Check the **Code** tab. [Build mode documentation](https://aistudio.google.com/docs/aistudio-build-mode) covers import and sync.
2. Use this prompt if AI Studio asks how to run the imported app.

> Keep the existing Loopback app and its replay data. Use Node 24, install from package-lock.json, run npm run build, then npm start. Serve both the React build and /api routes from server/start.mjs on the runtime PORT. Keep server/routes.ts and all credentials server-side. Preserve the Vercel handlers for separate deployments. Verify GET /api/health returns JSON, test replay and show me the preview. Do not regenerate the seed data, print secrets or publish.

3. Open **Settings → Secrets**. Check the server's `GEMINI_API_KEY` and confirm which project is charged. AI Studio may supply its own project key. Your laptop's ignored `.env` does not travel with the repo. For a public **replay**, leave organizer login settings unset. For **live**, add the following server settings.

| Setting | Value |
| --- | --- |
| `GEMINI_API_KEY` | Key for the intended project |
| `HOST_PASSCODE` | Private organizer code, optional with Google login |
| `GOOGLE_CLIENT_ID`, `LOOPBACK_GOOGLE_HOSTS` | Web client and comma-separated allowlist for Google host login |
| `EVENT_PASSCODE` | Optional legacy single-event guest code |
| `LOOPBACK_MANAGED` | Optional. Set to `true` only after reviewing storage and testing access |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional for one Node process. Use both for a shared room across instances and restarts |

### Connect the slides in the Studio preview

1. In the demo, open **Host → Add your slides**. Paste a Drive file link and choose **Open for practice**. The file must be downloadable without sign-in, at most 24 MB and 200 pages. The preview remembers the link in this browser. A local PDF opened for practice stays on this device. The app never changes Drive permissions.
2. For a live event sign in as host, then choose **Share with room** to send the link, current page and captions to joined attendees. Check permission to show the entire file first. An optional server variable `ORIGINAL_DECK_URL` prefills the host field. Sharing remains an explicit host action. New guests follow the current page automatically. Ask from another tab using the guest code and verify the slide label.
3. PDF.js renders the pages. The server downloads a Drive PDF in memory and reuses a recent copy for up to five minutes. Live room storage keeps the shared link, page number and edits with the event overrides. **Disconnect** stops sharing through the room. It cannot revoke previously viewed links. Never commit the PDF, credentials or link.
4. When **Use slide text for answers** is enabled, the browser extracts up to 1,200 characters per page. The server masks recognizable sensitive patterns before caching. Relevant excerpts go to Gemini with questions. Scans and diagrams may have no usable text. Authorize **Read slide** or **Read all** explicitly for image analysis. Corrected summaries override extracted text.
5. For a private source use **Choose a PDF → Share with room**. An authorized copy is stored for up to 24 hours. Joined guests can download the original PDF or add personal note pages locally.
6. Test in two tabs with synthetic data. Join as host and guest, present the final page, submit a question and advance once more. Stage-routed questions and answers appear on the extra final overview slide automatically. Switch the audience language to **日本語** and check the Japanese answers and overview PDF while the stage stays in English. A ten-slide source should show 11 pages, including the overview. Review and export include the overview by default. Individual Q&A pages are optional. Check **My Build Pack** for a prompt even when a question stays off stage. Publishing the app is a separate hosting step.
7. Click **Publish** at the upper right. Review the project, tier and URL, then confirm **Publish your app** if ready to make it public. [Google's publishing guide](https://aistudio.google.com/docs/aistudio-deploying) describes Cloud Run hosting and Starter Tier limits. A hosting allowance does not guarantee Gemini quota.
8. Open the published URL followed by `/api/health`. Expect JSON with `ok: true`. For live, look for `liveConfigured: true`. Test separate guest and host tabs again on that URL. Leave the tabs open. The host queue and stage update automatically.

## 4. Deploy directly from the local folder without GitHub

For a Google-hosted replay using a billing-enabled project, use [Cloud Run source deployment](https://docs.cloud.google.com/run/docs/deploying-source-code). This command uploads the project and creates a public service. It can incur cloud charges. Replace the project ID first. Tokyo is an example region.

```sh
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud meta list-files-for-upload
gcloud run deploy loopback --source . --region asia-northeast1 --allow-unauthenticated
```

Inspect the upload list before deploying. The included `.gcloudignore` excludes local secrets. Cloud Run source builds use the [Dockerfile](Dockerfile) in this checkout. It runs Node 24 as an unprivileged user. For live, add the settings above in Cloud Run under **Edit and deploy new revision → Variables & Secrets**, using [Secret Manager references](https://cloud.google.com/run/docs/configuring/services/secrets) for private values. Deploy the revision and check health. For a Vercel deployment, follow [the self-hosting guide](SELF_HOSTING.md#vercel).

### Rolling forward and back after publishing

AI Studio [publishes a Cloud Run service](https://aistudio.google.com/docs/aistudio-deploying). The managed Starter Tier restricts IAM changes, extra APIs and service accounts. For CI-driven deployment use a standard billing-enabled project that you control. Locate the existing service, project and region in Cloud Run. Confirm you can deploy revisions there before connecting any automation.

[GitHub Actions](.github/workflows/ci.yml) tests commits without cloud credentials. Publishing a GitHub release alone leaves the live service unchanged. For automatic delivery, configure a separate [Cloud Build trigger](https://docs.cloud.google.com/run/docs/continuous-deployment-with-cloud-build) for approved release tags in your project. Restrict tag creation to maintainers, use a least-privilege deploy identity and have the trigger deploy the exact tested commit with zero traffic. Do not run a second independent publisher from AI Studio against the same service during rollout.

For a manual rehearsal, check out a clean, tested tag first. Replace the sample values with the existing service settings. Record the revision currently serving traffic. These commands can incur costs.

```sh
PROJECT=your-project
REGION=asia-northeast1
SERVICE=loopback
gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format='yaml(status.traffic)'
gcloud run deploy "$SERVICE" --project "$PROJECT" --region "$REGION" --source . --no-traffic --tag candidate
```

Use the candidate URL to check `/api/health`, static assets, sign-in, session sync, a synthetic guest pack and PDF export. Register the candidate origin for OAuth where needed. Keep Redis, event ID and record formats compatible across revisions. Avoid a random percentage split during a talk. Requests for HTML, lazy-loaded assets and API updates could reach different versions. Switch between events and refresh open tabs.

```sh
GOOD=previous-serving-revision
NEXT=verified-candidate-revision
gcloud run services update-traffic "$SERVICE" --project "$PROJECT" --region "$REGION" --to-revisions "$NEXT=100"
```

If the smoke checks fail after promotion, use the [Cloud Run rollback procedure](https://docs.cloud.google.com/run/docs/rollouts-rollbacks-traffic-migration). Traffic changes do not undo data writes, queued jobs or email.

```sh
gcloud run services update-traffic "$SERVICE" --project "$PROJECT" --region "$REGION" --to-revisions "$GOOD=100"
```

## 5. Run a small event safely

- Use **Replay** for an unrestricted public demo. Live is a small-event MVP. Anyone who knows the attendee code can trigger paid calls. Use strong temporary codes, restrict access, set appropriate project limits and enforce identity at the edge before broad distribution. Per-session and event request limits are built in. Random browser sessions do not prevent deliberate abuse. Named passes identify attendees. There is no hard spending cap.
- The collector and guard receive original text or audio-derived text before masking. Explain that to attendees. Avoid private content. Moderation is fallible. Review slides before presenting them. Keep the host inbox off the projector.
- The server holds up to 200 submissions. Memory mode loses them on restart, scale-to-zero or instance changes. For a real event, use [Upstash Redis REST](https://upstash.com/docs/redis/features/restapi) with an HTTPS endpoint and a write-capable token. Vercel live mode requires both. Redis inbox, recap and edit keys each expire 24 hours after the last write to that key. Use a fresh room name per event. Held text is stripped before storage. The author receives a private report and the host sees only a count.
- Unsaved drafts stay in the page. **Save version** saves up to ten live revisions per source. A deck revision contains the selections, authored pages and overlays. Reopening the original file with the same talk slot restores access. Pack records include up to two previous versions. Use **Copy private recovery code** to retain access beyond the tab. Keep this bearer secret out of slides, email and logs.
- If health returns HTML, the host is serving only the static frontend. Use `npm start` after building, or deploy the root project to Vercel. If live stays disabled, check the server settings, distinct codes and Redis pair. For 429 responses, use Replay while checking [quota and rate limits](https://aistudio.google.com/docs/rate-limits).

## Production services

### Check the right build first

Local edits do not automatically appear in an existing Studio import. Check the Code tab for `server/access.ts`, `src/components/Home.tsx` and `src/components/Live.tsx`. The preview should show **Host an event** and **Join as audience**. Inspect `/api/health` for live, Redis, managed, tasks and email settings. These flags describe configuration. Verify the integrations separately.

The parallel work sometimes called a swarm happens in `runAggregationAndDecisions`. Gemini groups approved sources by slide. The server asks Decisions for a route and scores for each cluster in parallel. Only stage-routed topics enter the finale. The app ranks those by unique askers, audience relevance and route confidence. The Managed Agent handles optional edits, build briefs and starter examples when enabled. Voice input and MC synthesis use separate audio paths.

### Cloud Tasks and the worker

1. Deploy the same Node backend on Cloud Run with shared Redis and the same event ID, model settings and email configuration on both services. Choose an HTTPS worker origin without a trailing slash. Use the [Google HTTP task guide](https://docs.cloud.google.com/tasks/docs/creating-http-target-tasks) to create a queue and dedicated invoker service account. Grant the producer permission to enqueue in that queue and act as that account. Grant the invoker access to the worker. The producer uses Application Default Credentials.
2. Set `LOOPBACK_QUEUE=projects/PROJECT/locations/REGION/queues/QUEUE`, `LOOPBACK_WORKER=https://WORKER_HOST` and `LOOPBACK_INVOKER=SERVICE_ACCOUNT_EMAIL` on both services. The producer enqueues a random ID. The worker checks the Google ID token audience and verified service account at `POST /api/worker`. Confirm unauthorized requests get 403. Test the chosen ingress and authentication configuration with a synthetic task before relying on unattended delivery.
3. Verify the queue drains with the browser closed. Check failed jobs in Cloud Tasks. An interrupted generation lease can be retried after five minutes. A completed or cancelled plan is skipped. A failed generation can be requested again from the attendee view. Without these settings, polling handles grouping and the finish request handles scheduled packs synchronously. Long requests may time out. Use the Node deployment for the worker and receipts. The bundled Vercel wrappers cover the interactive APIs.

### Resend and recovery

A Google sign-in identifies a host. Guest pass IDs provide access to a room. Neither gives Loopback permission to send mail. Use a real mailbox for the attendee challenge. To deliver to attendees, [verify a sending domain](https://resend.com/docs/dashboard/domains/introduction) you control in Resend, including the prescribed DNS records, and set a sender such as `Loopback <packs@updates.example.org>` on that domain.

Configure `RESEND_API_KEY` and `LOOPBACK_FROM` on the server. Register the Node URL ending in `/api/receipt` for delivered, bounced and failed events. Set `RESEND_WEBHOOK_SECRET` to enable [signature verification](https://resend.com/docs/webhooks/verify-webhooks-requests). Without receipts, provider acceptance cannot establish delivery.

Check `/api/health` for `email: true` after restarting the Node service. This only checks that the key and sender exist. Confirm the sender in Resend and verify the webhook separately. An [email.delivered event](https://resend.com/docs/webhooks/event-types) means the recipient server accepted the message. Check the mailbox and spam folder during rehearsal.

Use a consenting test address. **Send verification code** sends a real message. Enter the six digits within ten minutes. Verification lasts 24 hours. Choose **Send this pack now** or opt into email *before* scheduling. A content download needs no address. The delivery record and [provider idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) are tied to the event, session and pack. Check unconfirmed provider results before retrying. An accepted message cannot be recalled. The current message includes the brief and prompt. Review it before sending.

The shared inbox, presentation file and pending selections have separate 24-hour lifetimes. Invite codes expire after four hours. Pack, revision, page context and delivery records use a seven-day expiration after writes. A later write can extend a record. The server does not save raw microphone recordings. Private notes remain on the device unless shared or explicitly included. **Delete my saved pack** clears the current pack, its embedded history and the verification record and cancels pending consent. It cannot remove downloaded copies, delivered emails or provider records. Check each provider's retention policy independently.

### Verification boundary

An earlier local workflow smoke used a synthetic chart and question with real Google services. It verified image analysis, moderation, routing, managed review and an opt-in brief and starter. Run `node --env-file=.env scripts/smoke-workflow.mjs` only when paid requests and agent storage are appropriate. This script disables Redis, mail and task dispatch internally. Queue delivery and real email require separate tests in the intended environment. The named-room browser check uses simulated Google responses. The Upstash room check uses a separate test namespace. Google host sign-in needs a configured web client and real test identities. The existing public recording remains unchanged.
