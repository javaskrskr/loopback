# Deploy your own Loopback

[Try a sample talk](https://loopback-1.vercel.app/) · [Read the live event checklist](README.md#live-mode) · [Google AI Studio and Cloud Run](AI_STUDIO.md)

The public demo runs in one browser. Switch roles in the same tab to see both sides. For a real audience, deploy a separate copy under your organization's accounts. **BYOK means the organizer brings their own Gemini API key.** Guests only need an invite.

## Before you deploy

Your organization pays for any Gemini requests, hosting and Redis usage. Check quotas, pricing and budget alerts with each provider before inviting guests. Use a dedicated project and database for your event. Keep the demo and live data separate.

| Server setting | Where to get it |
| --- | --- |
| `GEMINI_API_KEY` | In [Google AI Studio](https://aistudio.google.com/apikey), choose your own project and create a [Gemini API key](https://aistudio.google.com/docs/api-key). Check access to the models in [the model configuration](server/core.ts). |
| `HOST_PASSCODE` | Generate a long random organizer code with a password manager. Keep it private and different from the sample code and any guest code. |
| `UPSTASH_REDIS_REST_URL` | Create a Redis database in [Upstash](https://console.upstash.com/) and copy the HTTPS REST URL. |
| `UPSTASH_REDIS_REST_TOKEN` | Copy the read/write REST token for that same database. |

Keep these values in your deployment's server settings. Never put them in a deploy link, Git, a slide, an attendee form or a `VITE_` variable. Named rooms use individual passes or a QR invite. `EVENT_PASSCODE` is only for the older shared-code flow. For Google sign-in instead of a host code, use the manual setup with [Google host configuration](AI_STUDIO.md#named-rooms-and-google-hosts).

## Vercel

[Deploy your own copy on Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fjavaskrskr%2Floopback&env=GEMINI_API_KEY,HOST_PASSCODE,UPSTASH_REDIS_REST_URL,UPSTASH_REDIS_REST_TOKEN&envDescription=Use%20your%20own%20Gemini%20key%2C%20private%20host%20code%20and%20Upstash%20credentials.&envLink=https%3A%2F%2Fgithub.com%2Fjavaskrskr%2Floopback%2Fblob%2Fmain%2FSELF_HOSTING.md)

1. Choose your own team and a new repository. The [deploy button](https://vercel.com/docs/deploy-button/environment-variables) passes setting names only. Enter the four values above in your new project.
2. Alternatively, fork the repository and import your fork in Vercel. Add the server settings to Production under **Settings → Environment Variables**. Keep production credentials away from untrusted previews.
3. Use the repository root, Vite, Node 24, `npm run build` and output directory `dist`. The root contains the `api/` functions. Deploy again after changing settings.

## Google AI Studio and Cloud Run

Follow the [publish walkthrough](AI_STUDIO.md#3-publish-from-ai-studio) or [deploy the Docker image from source](AI_STUDIO.md#4-deploy-directly-from-the-local-folder-without-github). Store private values in Secret Manager and reference them in your Cloud Run revision. Use Redis for rooms shared across instances. Choose the Node server for [optional email delivery and background jobs](AI_STUDIO.md#production-services). Managed agent requests are opt-in and stored by Google. Review consent before enabling them.

## Rehearse before sharing

1. Visit `/api/health` on **your** domain. Look for `ok: true`, `liveConfigured: true` and `room: "redis"`. These indicate configuration only. A missing endpoint usually means a static build or missing server routes.
2. Select **Host an event**, enter a fresh room name and your organizer code, share a sample PDF and generate one guest pass. Keep the host tab open.
3. Join from a second browser. Ask a harmless question about the slide. Check that it reaches the host, appears in the closing Q&A when routed to stage, and has a model response in room activity. This test can consume quota.
4. If the room fails, verify the REST URL and token pair. If answers fail, check model access and quota in the key's project. Rotate exposed credentials at the provider and redeploy.

## Static demo only

Run `npm ci` and `npm run build:demo`. Publish only `.loopback-local/site/` as static files. The video link points to the [public recording](https://loopback-1.vercel.app/Loopback.mp4). No environment variables or API routes are needed. Sample answers work offline once loaded. Separate devices cannot share a live room.
