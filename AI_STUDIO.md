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

## 2. Understand what the buttons call

| Button | Server route | What does the work |
| --- | --- | --- |
| Join live or automatic refresh | `POST /api/room` | Verifies the code and returns the appropriate session view. No model call. |
| Send | `POST /api/submit` | Flash-Lite classifies text. Flash processes audio. Decision 2 evaluates four moderation questions together. Local patterns and an extra model pass handle masking. |
| Automatic grouping or host regroup | `POST /api/room` action `sync` or `POST /api/aggregate` | Hydrogen clusters approved notes. Decision 2 routes each cluster and scores demand and build potential. |
| Stage updates | `src/utils/slides.ts` | The host page rebuilds the deck from new clusters and replies. No extra model call. |
| Apply AI Edit | `POST /api/slides`, action `ai-edit` | A model or managed agent returns edited JSON. Undo keeps a local previous copy. |
| Consent & generate my brief | `POST /api/build-pack`, action `brief` | Uses the current alias's approved notes and matching published answers. |
| Generate Runnable Starter Demo | Same route, action `starter-demo` | Generates a script and README on request. Loopback never runs the generated code. |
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

- `noul` returns a probability. [runSafetyGuard](server/core.ts) quarantines harassment or injection at 0.65 and requests masking for PII at 0.55. A quarantine choice also blocks the item. Missing moderation results fail closed.
- `choice` selects one named option. The real router has four destinations, including speaker follow-up and konshinkai. The host can override it.
- `score` uses an ordered rubric. Loopback uses three levels for crowd value and build potential. Tune thresholds against reviewed JP/EN examples before relying on them at a new event. The Decision 1 fallback may behave differently.

### Managed agent

In the default path, Loopback supplies task instructions and JSON schemas to [Gemini Interactions](https://aistudio.google.com/docs/interactions-overview). In managed mode the same tasks use Google’s hosted Antigravity agent. AI Studio's own coding assistant helps edit the repository. The runtime agent operates only when a live action requests it.

1. Run `npm run probe:agent` to verify access using a tiny JSON task. This creates a stored agent interaction.
2. Set `LOOPBACK_MANAGED=true` on the **server**, restart and check `/api/health` for `managed: true`. This is a configuration indicator. Verify a real call with the next step.
3. Use **Join live** with the host code, then **Edit slides → Edit with Agent**. Try “Set the English title on slide 1 to Welcome, Tokyo. Keep everything else.” Confirm the success banner reports `antigravity-preview-09-2026`. Try Undo. The Build Pack confirmation also reports the actual provider.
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

**Use this route once your project files are in a GitHub repository.** Uncommitted local files do not appear in a GitHub import. If you want to keep the code local, skip to the next section.

1. In [AI Studio Build](https://aistudio.google.com/apps), choose **Web** and use **+ → Import from GitHub**. Select the repository and branch containing `src/`, `server/`, `api/`, `public/`, the lockfile and `event.config.json`. Check the **Code** tab. [Build mode documentation](https://aistudio.google.com/docs/aistudio-build-mode) covers import and sync.
2. Use this prompt if AI Studio asks how to run the imported app.

> Keep the existing Loopback app and its replay data. Use Node 24, install from package-lock.json, run npm run build, then npm start. Serve both the React build and /api routes from server/start.mjs on the runtime PORT. Keep server/routes.ts and all credentials server-side. Preserve the Vercel handlers for separate deployments. Verify GET /api/health returns JSON, test replay and show me the preview. Do not regenerate the seed data, print secrets or publish.

3. Open **Settings → Secrets**. Check the server's `GEMINI_API_KEY` and confirm which project is charged. AI Studio may supply its own project key. Your laptop's ignored `.env` does not travel with the repo. For a public **replay**, leave `HOST_PASSCODE` unset. For **live**, add the following server settings.

| Setting | Value |
| --- | --- |
| `GEMINI_API_KEY` | Key for the intended project |
| `HOST_PASSCODE` | Long random private host code, different from the demo and attendee codes |
| `EVENT_PASSCODE` | Separate temporary code to give attendees. Without one only the host can join |
| `LOOPBACK_MANAGED` | Optional. Set to `true` only after reviewing storage and testing access |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Optional for one Node process. Use both for a shared room across instances and restarts |

### Connect the slides in the Studio preview

1. Open **Host → Connect a Google Drive PDF**. Paste a Drive file link and choose **Connect**. The file must be downloadable without sign-in, at most 24 MB and 200 pages. The preview remembers the link in this browser. **Open local PDF** stays on this device and works in rehearsal only. The app never changes Drive permissions.
2. For a live event join with the host code, then choose **Share with room** to send the link, current page and captions to joined attendees. Check permission to show the entire file first. An optional server variable `ORIGINAL_DECK_URL` prefills the host field. Sharing remains an explicit host action. New guests follow the current page automatically. Ask from another tab using the guest code and verify the slide label.
3. PDF.js renders the pages. The server downloads a Drive PDF in memory and reuses a recent copy for up to five minutes. Live room storage keeps the shared link, page number and edits with the event overrides. **Disconnect** stops sharing through the room. It cannot revoke previously viewed links. Never commit the PDF, credentials or link.
4. The collector and aggregator receive the slide ID and a topic label for recognized audio pages. The PDF bytes and embedded text are excluded from prompts. The agent in the PDF editor receives the selected caption, topic and instruction. Check its result before presenting. In live mode, caption changes sync to guests. **Edit generated Q&A** retains the full structured agent editor.


4. Check preview, including **Join live** if configured. Use a synthetic question. Confirm that the attendee sees Ask a question and My build pack, while the host sees Room questions and Stage screen. Test mic access on the HTTPS deployment. Dictation uses the browser's speech recognition where available.
5. Click **Publish** at the upper right. Review the project, tier and URL, then confirm **Publish your app** if ready to make it public. [Google's publishing guide](https://aistudio.google.com/docs/aistudio-deploying) describes Cloud Run hosting and Starter Tier limits. A hosting allowance does not guarantee Gemini quota.
6. Open the published URL followed by `/api/health`. Expect JSON with `ok: true`. For live, look for `liveConfigured: true`. Test separate guest and host tabs again on that URL. Leave the tabs open. The host queue and stage update automatically.

## 4. Deploy directly from the local folder without GitHub

For a Google-hosted replay using a billing-enabled project, use [Cloud Run source deployment](https://docs.cloud.google.com/run/docs/deploying-source-code). This command uploads the project and creates a public service. It can incur cloud charges. Replace the project ID first. Tokyo is an example region.

```sh
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud meta list-files-for-upload
gcloud run deploy loopback --source . --region asia-northeast1 --allow-unauthenticated
```

Inspect the upload list before deploying. The included `.gcloudignore` excludes local secrets. [Google's Node buildpack](https://docs.cloud.google.com/docs/buildpacks/nodejs) uses the build and start scripts. For live, add the settings above in Cloud Run under **Edit and deploy new revision → Variables & Secrets**, using [Secret Manager references](https://cloud.google.com/run/docs/configuring/services/secrets) for private values. Deploy the revision and check health. For a Vercel deployment, follow [the CLI instructions](README.md#hosting).

## 5. Run a small event safely

- Use **Replay** for an unrestricted public demo. Live is a small-event MVP. Anyone who knows the attendee code can trigger paid calls. Use strong temporary codes, restrict access, set appropriate project limits and add rate limiting before broad distribution. The app has no individual sign-in or hard spending cap.
- The collector and guard receive original text or audio-derived text before masking. Explain that to attendees. Avoid private content. Moderation is fallible. Review slides before presenting them. Keep the host inbox off the projector.
- The server holds up to 200 submissions. Memory mode loses them on restart, scale-to-zero or instance changes. For a real event, use [Upstash Redis REST](https://upstash.com/docs/redis/features/restapi) with an HTTPS endpoint and a write-capable token. Vercel live mode requires both. Redis inbox, recap and edit keys each expire 24 hours after the last write to that key. Use a new event ID for each meetup. Quarantine text is available to hosts only in live mode.
- Draft slide edits, unfinished host replies, generated briefs and attendee session IDs stay in the page. Export before leaving live mode or reloading. Saved replies and destinations apply across sessions automatically. Generated Q&A edits stay on the host device. Shared PDF positions and overlays sync to the room.
- If health returns HTML, the host is serving only the static frontend. Use `npm start` after building, or deploy the root project to Vercel. If live stays disabled, check the server settings, distinct codes and Redis pair. For 429 responses, use Replay while checking [quota and rate limits](https://aistudio.google.com/docs/rate-limits).
