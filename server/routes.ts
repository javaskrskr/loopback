import { deckChunk, validStage } from './deck.ts';
import { numberOf, type StageState } from '../src/utils/pages.ts';
import {
  buildSlidesFromClusters,
  getModels,
  hasApiKey,
  runAggregationAndDecisions,
  runAiEditSlides,
  runMcWrapupTts,
  runPersonalBuildBrief,
  runStarterDemoGenerator,
  runSubmitPipeline,
} from './core.ts';
import { loadEventConfig, readEnvDotFileIfNeeded } from './utils.ts';
import {
  addSubmission,
  published,
  readRoom,
  roomMode,
  roomView,
  saveOverride,
  syncRoom,
} from './room.ts';
import type { QuestionCluster } from '../src/types.ts';

export const routes = ['deck', 'health', 'room', 'submit', 'aggregate', 'slides', 'build-pack', 'tts'];
const validAlias = (s: unknown) => typeof s === 'string' && /^[\p{L}\p{N}_-]{1,32}$/u.test(s);
const validString = (s: unknown, limit: number) =>
  typeof s === 'string' && s.trim() && s.length <= limit;

export function handler(route: string) {
  return async (req: any, res: any) => {
    const fail = (status: number, error: string) => res.status(status).json({ error });
    const ok = (value: unknown) => res.status(200).json(value);
    if (req.method !== (route === 'health' ? 'GET' : 'POST')) return fail(405, 'Method not allowed.');
    try {
      readEnvDotFileIfNeeded();
      const config = loadEventConfig();
      const local =
        process.env.LOOPBACK_LOCAL_DEV === 'true' && !process.env.VERCEL && !process.env.K_SERVICE;
      const guestCode = process.env.EVENT_PASSCODE?.trim() || (local ? 'GUEST26' : '');
      const hostCode = process.env.HOST_PASSCODE?.trim() || (local ? config.passcode : '');
      const managed = process.env.LOOPBACK_MANAGED === 'true';
      const privateHostCode = hostCode && (local || hostCode !== config.passcode);
      const liveConfigured = Boolean(
        hasApiKey() && privateHostCode && hostCode !== guestCode && roomMode() !== 'unconfigured',
      );
      if (route === 'health') {
        return ok({
          ok: true,
          liveConfigured,
          managed,
          room: roomMode(),
          models: getModels(),
          eventConfig: { ...config, passcode: '' },
          eventTitle: config.title,
          passcodeRequired: true,
        });
      }
      if (route === 'deck') {
        try {
          return ok(await deckChunk(req.body?.id, req.body?.index));
        } catch {
          return fail(400, 'Drive PDF unavailable. Use a downloadable PDF up to 24 MB.');
        }
      }
      if (!liveConfigured)
        return fail(503, 'Live mode needs a server key, a private host code and a configured room.');
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const host = body.passcode === hostCode;
      if (!host && (!guestCode || body.passcode !== guestCode))
        return fail(401, 'Invalid event or host code.');
      if (!host && !['room', 'submit', 'build-pack'].includes(route))
        return fail(403, 'Host access required.');
      const owner = body.session;
      if (typeof owner !== 'string' || !/^[a-f0-9-]{36}$/i.test(owner))
        return fail(400, 'Join the event first.');
      switch (route) {
        case 'room': {
          if (body.action === 'present') {
            if (!host) return fail(403, 'Host access required.');
            if (body.stage !== null && !validStage(body.stage))
              return fail(400, 'Invalid slide or too many edits.');
            await saveOverride(['current'], 'stage', JSON.stringify(body.stage));
          }
          if (body.action === 'sync') await syncRoom(runAggregationAndDecisions);
          if (body.action === 'override') {
            const room = await readRoom();
            const { field, value, ids } = body;
            if (
              !Array.isArray(ids) ||
              !ids.length ||
              ids.length > 200 ||
              !ids.every((id) =>
                room.entries.some(
                  (e) =>
                    (host || e.owner === owner) &&
                    e.submission.id === id &&
                    e.submission.guard.guard_action !== 'quarantine_host_only',
                ),
              )
            ) {
              return fail(403, 'Question unavailable.');
            }
            if (!host && field !== 'preference') return fail(403, 'Host access required.');
            if (
              field === 'reply'
                ? typeof value !== 'string' || value.length > 1200
                : !['preference', 'route'].includes(field) ||
                  ![
                    '',
                    'stage_qa',
                    'speaker_followup',
                    'ai_instant_answer',
                    'konshinkai_topic',
                  ].includes(value)
            )
              return fail(400, 'Invalid question edit.');
            await saveOverride(ids, field, value);
          }
          const current = await readRoom();
          return ok({
            host,
            stage: JSON.parse(current.overrides['stage:current'] || 'null'),
            ...roomView(current, owner, host),
            original: host ? process.env.ORIGINAL_DECK_URL : undefined,
          });
        }
        case 'submit': {
          const stage: StageState | null = JSON.parse(
            (await readRoom()).overrides['stage:current'] || 'null',
          );
          if (typeof body.talkId !== 'string') return fail(400, 'Choose a slide or talk.');
          if (stage && !numberOf(body.talkId, stage))
            return fail(409, 'The presentation changed. Choose a slide again.');
          if (
            !validAlias(body.alias) ||
            (!stage && body.talkId !== '' && !config.talks.some((t) => t.id === body.talkId))
          )
            return fail(
              400,
              'Choose a talk and an alias of 1–32 letters, digits, underscores or hyphens.',
            );
          if (
            body.audioBase64
              ? !validString(body.audioBase64, 3500000) ||
                !['audio/webm', 'audio/mp4', 'audio/wav'].includes(body.audioMimeType)
              : !validString(body.rawInput, 2000)
          )
            return fail(400, 'Use up to 2,000 characters or a short audio clip.');
          const submission = await runSubmitPipeline({
            alias: body.alias,
            talkId: body.talkId,
            rawInput: body.rawInput,
            audioBase64: body.audioBase64,
            audioMimeType: body.audioMimeType,
          });
          await addSubmission({ owner, submission });
          if (!host && submission.guard.guard_action === 'quarantine_host_only') {
            return ok({
              submission: { ...submission, rawInput: '', sanitizedInput: '', transcript: undefined },
            });
          }
          return ok({ submission });
        }
        case 'aggregate': {
          if (!(await syncRoom(runAggregationAndDecisions, String(body.hostSteer || '').slice(0, 1000))))
            return fail(409, 'Questions are still being grouped. Try again shortly.');
          return ok(roomView(await readRoom(), owner, true));
        }
        case 'slides': {
          if (body.action === 'ai-edit') {
            if (!body.slides?.length || !validString(body.instruction, 2000))
              return fail(400, 'Add slides and an instruction.');
            return ok(await runAiEditSlides({ slides: body.slides, instruction: body.instruction }));
          }
          const approved = new Set(
            (await readRoom()).entries
              .filter((e) => ['allow', 'mask_and_allow'].includes(e.submission.guard.guard_action))
              .map((e) => e.submission.id),
          );
          const clusters: QuestionCluster[] = body.clusters || [];
          if (
            !clusters.every(
              (c) =>
                c.sourceSubmissionIds?.length && c.sourceSubmissionIds.every((id) => approved.has(id)),
            )
          )
            return fail(400, 'Sources changed. Refresh and re-run triage first.');
          const slides = buildSlidesFromClusters(
            clusters,
            body.emergingThemes || [],
            config,
            Boolean(body.hasAudioWrapup),
          );
          for (const c of clusters) {
            if (c.hostReply) await saveOverride(c.sourceSubmissionIds, 'reply', c.hostReply);
          }
          return ok({ slides, summary: 'Built slides from approved clusters.' });
        }
        case 'build-pack': {
          if (body.consent !== true) return fail(400, 'Explicit consent required.');
          if (body.action === 'starter-demo') {
            if (!body.brief?.consentedAt || !validAlias(body.brief.alias))
              return fail(400, 'Generate a brief first.');
            return ok({ starterDemo: await runStarterDemoGenerator({ brief: body.brief }) });
          }
          if (!validAlias(body.alias)) return fail(400, 'Enter a valid anonymous alias.');
          const room = await readRoom();
          const { submissions } = roomView(room, owner, false);
          const mine = submissions.filter(
            (s) => s.alias === body.alias && s.guard.guard_action !== 'quarantine_host_only',
          );
          const ids = new Set(mine.map((s) => s.id));
          const clusters = published(room).filter((c) =>
            c.sourceSubmissionIds.some((id) => ids.has(id)),
          );
          return ok({
            brief: await runPersonalBuildBrief({
              alias: body.alias,
              consent: true,
              submissions: mine,
              clusters,
            }),
          });
        }
        case 'tts':
          if (!validString(body.script, 1000)) return fail(400, 'Use a script of 1–1,000 characters.');
          return ok(await runMcWrapupTts({ script: body.script, voice: body.voice }));
        default:
          return fail(404, 'Unknown API route.');
      }
    } catch (err: any) {
      const status = Number(err?.status);
      if (status === 429)
        return fail(429, 'Gemini quota or rate limit reached. Try later or switch to Replay.');
      return fail(
        502,
        'Could not complete ' + route + '. Check the room, model access and server settings.',
      );
    }
  };
}
