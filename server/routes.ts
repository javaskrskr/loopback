import { enter, issue, lookup, googleReady, slug } from './access.ts';
import { inRoom } from './room.ts';
import { sharedFile, rememberStage, sources } from './files.ts';
import { cleanText } from '../src/utils/privacy.ts';
import { packAction } from './packs.ts';
import { emailReady, receipt, InputError } from './delivery.ts';
import { workflow, queueSync, tasksReady, executeJob, workerAllowed } from './workflow.ts';
import { getRecord, writeRecord, rateLimit } from './room.ts';
import { deckChunk, validStage, validCard, publicCard } from './deck.ts';
import { numberOf, type StageState } from '../src/utils/pages.ts';
import {
  buildSlidesFromClusters,
  getModels,
  hasApiKey,
  runAggregationAndDecisions,
  runAiEditSlides,
  runMcWrapupTts,
  runSubmitPipeline,
} from './core.ts';
import { loadEventConfig, readEnvDotFileIfNeeded } from './utils.ts';
import { addSubmission, readRoom, roomMode, roomView, saveOverride, syncRoom } from './room.ts';
import type { QuestionCluster } from '../src/types.ts';

export const routes = [
  'worker',
  'receipt',
  'review',
  'deck',
  'health',
  'room',
  'submit',
  'aggregate',
  'slides',
  'build-pack',
  'tts',
];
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
      const hostCode =
        process.env.HOST_PASSCODE?.trim() || (local && !googleReady() ? config.passcode : '');
      const managed = process.env.LOOPBACK_MANAGED === 'true';
      const privateHostCode = hostCode && (local || hostCode !== config.passcode);
      const liveConfigured = Boolean(
        hasApiKey() &&
        ((privateHostCode && hostCode !== guestCode) || googleReady()) &&
        roomMode() !== 'unconfigured',
      );
      if (route === 'health') {
        return ok({
          ok: true,
          liveConfigured,
          organizerCodeEnabled: Boolean(privateHostCode && hostCode !== guestCode),
          googleClientId: googleReady() ? process.env.GOOGLE_CLIENT_ID : undefined,
          email: emailReady(),
          tasks: tasksReady(),
          managed,
          room: roomMode(),
          models: getModels(),
          eventConfig: { ...config, passcode: '' },
          eventTitle: config.title,
          passcodeRequired: true,
        });
      }
      if (route === 'deck' && !req.body?.action) {
        try {
          return ok(await deckChunk(req.body?.id, req.body?.index));
        } catch {
          return fail(400, 'Drive PDF unavailable. Use a downloadable PDF up to 24 MB.');
        }
      }
      if (route === 'receipt') {
        try {
          await receipt(req.headers, req.raw);
          return ok({ ok: true });
        } catch {
          return fail(403, 'Invalid delivery receipt.');
        }
      }
      if (route === 'worker') {
        if (!tasksReady() || !(await workerAllowed(req.headers?.authorization || '')))
          return fail(403, 'Worker access required.');
        if (typeof req.body.id !== 'string' || !/^[a-f0-9-]{36}$/.test(req.body.id))
          return fail(400, 'Invalid job.');
        if (req.body.space && !/^[a-f0-9]{24}$/.test(req.body.space)) return fail(400, 'Invalid space.');
        await inRoom(req.body.space || '', () => executeJob(req.body.id));
        return ok({ ok: true });
      }
      if (!liveConfigured)
        return fail(503, 'Live mode needs a server key, a private host code and a configured room.');
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const admin = privateHostCode && hostCode !== guestCode ? hostCode : '';
      if (route === 'room' && ['open-room', 'join-room'].includes(body.action))
        return ok(await enter(body, admin, local));
      if (route === 'build-pack' && body.action === 'recover') {
        if (
          typeof body.recovery !== 'string' ||
          !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.recovery)
        )
          return fail(400, 'Check your private code.');
        const result = await inRoom(body.roomName ? slug(String(body.roomName)) : '', () =>
          packAction(body.recovery, { action: 'read' }),
        );
        if (!('brief' in result && result.brief) && !('scheduled' in result && result.scheduled))
          return fail(404, 'No saved pack. Check the code and retention period.');
        return ok(result);
      }
      const account = typeof body.passcode === 'string' ? await lookup(body.passcode) : null;
      const host = account ? account.host : !!admin && body.passcode === admin;
      if (account) {
        body.session = account.owner;
        body.alias = account.alias;
      }
      return await inRoom(account ? slug(account.name) : '', async () => {
        if (
          !account &&
          !host &&
          (!admin || !guestCode || body.passcode !== guestCode) &&
          !(
            typeof body.passcode === 'string' &&
            body.passcode.length === 10 &&
            body.passcode === (await getRecord('invite'))
          )
        )
          return fail(401, 'Invalid event or host code.');
        if (!host && !['room', 'submit', 'build-pack', 'deck'].includes(route))
          return fail(403, 'Host access required.');
        const owner = body.session;
        if (typeof owner !== 'string' || !/^[a-f0-9-]{36}$/i.test(owner))
          return fail(400, 'Join the event first.');
        const billable =
          ['aggregate', 'tts', 'slides', 'submit'].includes(route) ||
          (route === 'build-pack' && !body.action) ||
          ['schedule', 'brief', 'starter-demo', 'context', 'suggest', 'request-code'].includes(
            body.action,
          );
        if (
          billable &&
          (!(await rateLimit('actor:' + owner, host ? 60 : 12)) ||
            !(await rateLimit('event', Number(process.env.LOOPBACK_REQUEST_LIMIT || 450), 3600)))
        )
          return fail(429, 'Event request limit reached.');
        switch (route) {
          case 'deck':
            return ok(await sharedFile(body, host));
          case 'room': {
            if (body.action === 'passes') {
              if (!account?.host) return fail(403, 'Named room host required.');
              return ok(await issue(body.count));
            }
            if (body.action === 'page-text') {
              if (!host) return fail(403, 'Host access required.');
              const { key, excerpts } = body;
              if (
                typeof key !== 'string' ||
                !/^(audio|pdf)-[a-f0-9]{16}$/.test(key) ||
                !Array.isArray(excerpts) ||
                excerpts.length > 200 ||
                excerpts.some((s) => typeof s !== 'string' || s.length > 1200)
              )
                return fail(400, 'Invalid PDF excerpts.');
              const context = Object.fromEntries(
                excerpts.map((s, i) => [key + '-' + (i + 1), cleanText(s)]),
              );
              await writeRecord('excerpts:' + key, context, undefined, 86400);
              return ok({ ok: true });
            }
            if (body.action === 'sources') {
              if (!host) return fail(403, 'Host access required.');
              return ok({ sources: await sources() });
            }
            if (body.action === 'present') {
              if (!host) return fail(403, 'Host access required.');
              if (
                body.stage !== null &&
                (!validStage(body.stage) ||
                  (body.stage.slot !== undefined && !config.talks.some((t) => t.id === body.stage.slot)))
              )
                return fail(400, 'Invalid slide or too many edits.');
              if (body.stage === null) {
                const card = body.agendaCard;
                if (card && !validCard(card)) return fail(400, 'Invalid agenda page.');
                await saveOverride(['agenda'], 'stage', JSON.stringify(card ? publicCard(card) : null));
              }
              if (body.stage) {
                for (const layers of Object.values(body.stage.edits) as any[][])
                  for (const layer of layers) layer.text = cleanText(layer.text);
                if (body.stage.card) body.stage.card = publicCard(body.stage.card);
              }
              await saveOverride(['current'], 'stage', JSON.stringify(body.stage));
              if (body.stage) await rememberStage(body.stage);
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
                      e.submission.guard.guard_action === 'allow',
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
            const stage = JSON.parse(current.overrides['stage:current'] || 'null');
            const [closed, pages] = await Promise.all([
              getRecord('closed'),
              stage ? getRecord<Record<string, { title: string }>>('pages:' + stage.key) : null,
            ]);
            return ok({
              host,
              roomName: account?.name,
              alias: account?.alias,
              stage,
              agendaCard: stage ? undefined : JSON.parse(current.overrides['stage:agenda'] || 'null'),
              topics: Object.fromEntries(Object.entries(pages || {}).map(([key, v]) => [key, v.title])),
              closed: !!closed,
              ...roomView(current, owner, host),
              original: host ? process.env.ORIGINAL_DECK_URL : undefined,
            });
          }
          case 'submit': {
            if (await getRecord('closed')) return fail(409, 'This event has ended.');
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
            if (['question', 'idea', 'note'].includes(body.kind)) submission.kind = body.kind;
            if (submission.guard.guard_action !== 'allow') {
              submission.guard.guard_action = 'quarantine_host_only';
              submission.guard.redactedSpans = [];

              submission.rawInput = '';
              submission.sanitizedInput = '';
              submission.transcript = undefined;
              submission.topicTags = [];
            }
            await addSubmission({ owner, submission });
            if (submission.guard.guard_action !== 'quarantine_host_only')
              await queueSync().catch(() => {});
            if (!host && submission.guard.guard_action === 'quarantine_host_only') {
              return ok({
                submission: { ...submission, rawInput: '', sanitizedInput: '', transcript: undefined },
              });
            }
            return ok({ submission });
          }
          case 'aggregate': {
            if (
              !(await syncRoom(runAggregationAndDecisions, String(body.hostSteer || '').slice(0, 1000)))
            )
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
                .filter((e) => e.submission.guard.guard_action === 'allow')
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
          case 'build-pack':
            return ok(await packAction(owner, body));
          case 'review':
            return ok(await workflow(body));
          case 'tts':
            if (!validString(body.script, 1000)) return fail(400, 'Use a script of 1–1,000 characters.');
            return ok(await runMcWrapupTts({ script: body.script, voice: body.voice }));
          default:
            return fail(404, 'Unknown API route.');
        }
      });
    } catch (err: any) {
      if (err instanceof InputError) return fail(err.status, err.message);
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
