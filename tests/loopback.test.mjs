import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Script } from 'node:vm';
import { handler } from '../server/routes.ts';
import { addSubmission, syncRoom } from '../server/room.ts';
import { buildSlidesFromClusters, runAggregationAndDecisions } from '../server/core.ts';
import { redactPiiDeterministic } from '../server/utils.ts';
import { exportSlidesStandaloneHtml, exportSlidesMarkdown } from '../src/utils/exporters.ts';
import { managedRequest } from '../server/managed.ts';

const snap = JSON.parse(readFileSync('src/data/demo-snapshot.json', 'utf8'));
const { submissions, aggregation, metrics, deck, usageLog, eventConfig } = snap;
const quarantine = submissions.filter((s) => s.guard.guard_action === 'quarantine_host_only');
const host = { passcode: randomUUID(), session: randomUUID() };
const guest = { passcode: randomUUID(), session: randomUUID() };
Object.assign(process.env, {
  HOST_PASSCODE: host.passcode,
  EVENT_PASSCODE: guest.passcode,
  GEMINI_API_KEY: 'offline-test-only',
  UPSTASH_REDIS_REST_URL: '',
  UPSTASH_REDIS_REST_TOKEN: '',
  VERCEL: '',
});
globalThis.fetch = async () => {
  throw new Error('Offline tests must not call a remote service');
};

async function request(name, body, expected = 200) {
  let status, data;
  await handler(name)(
    { method: name === 'health' ? 'GET' : 'POST', body },
    {
      status(n) {
        status = n;
        return this;
      },
      json(payload) {
        data = payload;
      },
    },
  );
  assert.equal(status, expected);
  return data;
}

test('recorded counts, timings, cost, tokens and audio agree with the snapshot', () => {
  assert.equal(submissions.length, metrics.totalSubmissions);
  assert.equal(quarantine.length, metrics.quarantinedCount);
  assert.equal(
    submissions.filter((s) => s.guard.guard_action === 'mask_and_allow').length,
    metrics.maskedCount,
  );
  assert.equal(
    Math.round(submissions.reduce((a, s) => a + s.guard.latencyMs, 0) / submissions.length),
    metrics.avgGuardLatencyMs,
  );
  for (const key of ['inputTokens', 'outputTokens', 'thoughtTokens', 'estimatedUsd']) {
    const sum = usageLog.reduce((a, item) => a + item[key], 0);
    assert.equal(Number(sum.toFixed(5)), metrics['total' + key[0].toUpperCase() + key.slice(1)]);
  }
  assert.equal(aggregation.clusters.length, metrics.clusterCount);
  assert.equal(deck.slides.length, metrics.slideCount);
  assert.equal(snap.briefs.length, metrics.briefCount);
  assert.equal(snap.briefs.filter((b) => b.starterDemo).length, metrics.starterDemoCount);
  if (metrics.ttsAvailable)
    assert.equal(readFileSync('public' + snap.mcAudio.publicUrl).toString('ascii', 0, 4), 'RIFF');
});

test('quarantine is excluded from clusters and projection', async () => {
  assert.deepEqual((await runAggregationAndDecisions({ submissions: quarantine })).clusters, []);
  const ids = new Set(aggregation.clusters.flatMap((c) => c.sourceSubmissionIds));
  for (const item of submissions) {
    assert.equal(ids.has(item.id), !quarantine.includes(item));
    if (quarantine.includes(item)) assert.ok(!JSON.stringify(deck).includes(item.rawInput));
  }
  const result = redactPiiDeterministic('hello@example.com or 090-1234-5678');
  assert.equal(result.text, '[REDACTED] or [REDACTED]');
  assert.deepEqual(result.spans, ['email', 'phone-jp']);
});

test('health, access codes, inbox isolation, host-only actions and strict opt-in', async () => {
  const publicData = JSON.stringify(await request('health'));
  for (const secret of [host.passcode, guest.passcode, process.env.GEMINI_API_KEY])
    assert.ok(!publicData.includes(secret));
  await request('room', { ...guest, passcode: eventConfig.passcode }, 401);
  await addSubmission({ owner: guest.session, submission: submissions[0] });
  await addSubmission({ owner: guest.session, submission: quarantine[0] });
  assert.equal((await request('room', guest)).submissions.length, 1);
  assert.equal((await request('room', { ...guest, session: randomUUID() })).submissions.length, 0);
  const hostRoom=await request('room',host)
 assert.equal(hostRoom.submissions.length,1)
 assert.equal(hostRoom.heldCount,1)
 assert.equal(hostRoom.checks.length,0)
 assert.equal((await request('room',guest)).checks.length,1)
  for (const name of ['aggregate', 'slides', 'tts']) await request(name, guest, 403);
  for (const action of ['brief', 'starter-demo']) {
    for (const consent of [false, 'false', undefined])
      await request('build-pack', { ...guest, action, consent }, 400);
  }
  await request('slides', { ...host, clusters: [{ sourceSubmissionIds: [quarantine[0].id] }] }, 400);
  await request('submit', { ...guest, alias: 'invalid alias', talkId: 'talk-1', rawInput: 'test' }, 400);
});

test('push rebuilds routes and replies without exporting hidden content or event codes', () => {
  const clusters = structuredClone(aggregation.clusters);
  clusters[0].decision.route = 'ai_instant_answer';
  clusters[0].hostReply = 'A new reply';
  const slides = buildSlidesFromClusters(clusters, aggregation.emergingThemes, eventConfig);
  assert.ok(slides.find((s) => s.type === 'answers').bullets.some((b) => b.includes('A new reply')));
  assert.ok(!JSON.stringify(slides).includes(eventConfig.passcode));
  slides.push({ ...slides[0], hidden: true, title: 'HIDDEN_TEST' });
  const html = exportSlidesStandaloneHtml(slides, eventConfig);
  assert.ok(!html.includes('HIDDEN_TEST'));
  assert.ok(!exportSlidesMarkdown(slides, eventConfig).includes('HIDDEN_TEST'));
  new Script(html.split('<script>')[1].split('</script>')[0]);
});

test('starter downloads contain parseable Node and browser scripts', () => {
  for (const { starterDemo } of snap.briefs) {
    if (!starterDemo) continue;
    const { code } = starterDemo;
    const check = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: code });
    assert.equal(check.status, 0, check.stderr.toString());
    if (code.includes('String.raw`<!doctype html>'))
      new Script(code.slice(code.indexOf('<script>') + 8, code.indexOf('</script>')));
  }
});

test('managed agent uses an isolated sandbox without environment secrets', () => {
  const params = managedRequest({ input: 'test', response_format: { schema: { type: 'object' } } });
  assert.deepEqual(params.environment, { type: 'remote', network: 'disabled' });
  assert.ok(!JSON.stringify(params).includes(process.env.GEMINI_API_KEY));
});

test('serverless live mode requires shared storage and scopes Redis operations to the event', async () => {
  process.env.VERCEL = '1';
  const previous = globalThis.fetch;
  try {
    assert.equal((await request('health')).liveConfigured, false);
    process.env.UPSTASH_REDIS_REST_URL = 'https://example.invalid';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
    const calls = [];
    globalThis.fetch = async (url, init) => {
      assert.equal(url, 'https://example.invalid/multi-exec');
      assert.equal(init.headers.Authorization, 'Bearer test-token');
      const commands = JSON.parse(init.body);
      calls.push(commands);
      return Response.json(
        commands.map(([op]) => ({
          result: op === 'LRANGE' ? [calls[0][0][2]] : op === 'GET' ? null : 'OK',
        })),
      );
    };
    const status = await request('health');
    assert.equal(status.room, 'redis');
    await addSubmission({ owner: guest.session, submission: submissions[1] });
    assert.equal((await request('room', guest)).submissions[0].id, submissions[1].id);
    assert.deepEqual(
      calls[0].map((c) => c[0]),
      ['LPUSH', 'LTRIM', 'EXPIRE'],
    );
    assert.equal(calls[0][2][2], 86400);
    assert.equal(calls[1][0][1], 'loopback:' + status.eventConfig.eventId + ':inbox');
  } finally {
    globalThis.fetch = previous;
    process.env.VERCEL = process.env.UPSTASH_REDIS_REST_URL = process.env.UPSTASH_REDIS_REST_TOKEN = '';
  }
});

test('one automatic batch handles simultaneous polls and preserves overrides', async () => {
  let calls = 0;
  const run = async ({ submissions: safe }) => {
    calls++;
    assert.ok(safe.every((s) => s.guard.guard_action !== 'quarantine_host_only'));
    return {
      ...aggregation,
      clusters: [aggregation.clusters.find((c) => c.sourceSubmissionIds.includes(submissions[0].id))],
    };
  };
  await Promise.all([syncRoom(run), syncRoom(run)]);
  await syncRoom(run);
  assert.equal(calls, 1);
  const ids = [submissions[0].id];
  await request('room', { ...guest, action: 'override', field: 'reply', value: 'no', ids }, 403);
  await request('room', {
    ...guest,
    action: 'override',
    field: 'preference',
    value: 'speaker_followup',
    ids,
  });
  await request('room', { ...host, action: 'override', field: 'reply', value: 'Test answer', ids });
  await addSubmission({ owner: randomUUID(), submission: submissions[1] });
  await syncRoom(run);
  const result = await request('room', guest);
  assert.equal(result.pending, false);
  assert.equal(result.clusters[0].hostReply, 'Test answer');
  assert.equal(result.clusters[0].decision.route, 'speaker_followup');
  assert.deepEqual(result.clusters[0].sourceSubmissionIds, ids);
  assert.deepEqual(result.clusters[0].askedByAliases, []);
});

import { pageConfig, pageId, numberOf, submissionConfig } from '../src/utils/pages.ts';
const stage = {
  key: 'audio-1234567890abcdef',
  count: 31,
  url: 'https://drive.google.com/file/d/fake-id-for-test-only/view',
  page: 11,
  edits: { 11: [{ text: '質問', x: 5, y: 80, width: 90, size: 5, color: 'blue' }] },
};

test('the connected audio deck replaces the unrelated agenda and builds per-page Q&A', () => {
  const config = pageConfig(eventConfig, stage);
  assert.equal(config.talks.length, 31);
  const id = pageId(stage, 11);
  assert.match(submissionConfig(eventConfig, [id]).talks[0].title, /Decision inputs/);
  assert.equal(numberOf(pageId(stage, 32), stage), 0);
  assert.equal(numberOf(id, { ...stage, key: 'pdf-0000000000000000' }), 0);
  const clusters = [10, 11].map((n) => ({
    ...aggregation.clusters[0],
    talkId: pageId(stage, n),
    canonicalQuestion: 'Question ' + n,
    decision: { ...aggregation.clusters[0].decision, route: 'stage_qa' },
  }));
  const qa = buildSlidesFromClusters(clusters, [], config).filter((s) => s.type === 'qa');
  assert.equal(qa.length, 2);
  assert.equal(qa[1].talkId, id);
  assert.match(qa[1].bullets[0], /Question 11/);
  assert.doesNotMatch(qa[1].bullets[0], /Question 10/);
});
test('only the host shares a valid deck, guests can refer back to earlier slides', async () => {
  const present = { action: 'present', stage };
  await request('room', { ...guest, ...present }, 403);
  await request('room', { ...host, ...present, stage: { ...stage, page: 32 } }, 400);
  await request('room', { ...host, ...present, stage: { ...stage, url: 'https://example.com' } }, 400);
  await request('deck', { id: 'http://example.com', index: 0 }, 400);
  await request('room', { ...host, ...present });
  assert.deepEqual((await request('room', guest)).stage, stage);
  await request(
    'submit',
    { ...guest, alias: 'learner', rawInput: 'Why?', talkId: pageId(stage, 32) },
    409,
  );
  await request('room', { ...host, ...present, stage: { ...stage, page: 12 } });
  const a = { ...submissions[0], id: 'earlier', talkId: pageId(stage, 11) };
  const b = { ...a, id: 'current', talkId: pageId(stage, 12) };
  for (const submission of [a, b]) await addSubmission({ owner: guest.session, submission });
  await syncRoom(async () => ({
    ...aggregation,
    clusters: [{ ...aggregation.clusters[0], sourceSubmissionIds: [a.id, b.id] }],
  }));
  const inbox = await request('room', guest);
  assert.equal(inbox.stage.page, 12);
  for (const sub of [a, b]) {
    const c = inbox.clusters.find((c) => c.sourceSubmissionIds.includes(sub.id));
    assert.equal(c.talkId, sub.talkId);
    assert.equal(c.decision.route, 'speaker_followup');
    assert.deepEqual(c.sourceSubmissionIds, [sub.id]);
  }
  await request('room', { ...host, ...present, stage: null });
  assert.equal((await request('room', guest)).stage, null);
});
