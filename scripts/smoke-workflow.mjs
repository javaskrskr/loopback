// Opt-in, paid integration check. Synthetic data only, in memory, no delivery.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createCanvas } from '@napi-rs/canvas';
import { handler } from '../server/routes.ts';
import { candidates, applySuggestions } from '../src/utils/review.ts';
import { pageConfig, pageId } from '../src/utils/pages.ts';
import { loadEventConfig } from '../server/utils.ts';
Object.assign(process.env, {
  UPSTASH_REDIS_REST_URL: '',
  UPSTASH_REDIS_REST_TOKEN: '',
  VERCEL: '',
  LOOPBACK_QUEUE: '',
  RESEND_API_KEY: '',
  LOOPBACK_MANAGED: 'true',
  HOST_PASSCODE: randomUUID(),
  EVENT_PASSCODE: randomUUID(),
});
const host = { session: randomUUID(), passcode: process.env.HOST_PASSCODE },
  guest = { session: randomUUID(), passcode: process.env.EVENT_PASSCODE };
let cost = 0;
async function call(route, auth, body = {}) {
  if (cost > 0.65) throw Error('Stop before additional paid calls.');
  let status, result;
  await handler(route)(
    { method: 'POST', body: { ...auth, ...body } },
    {
      status(n) {
        status = n;
        return this;
      },
      json(v) {
        result = v;
      },
    },
  );
  assert.equal(status, 200, route + ' ' + (body.action || '') + ' ' + result?.error);
  const usage =
    result.usage || result.submission?.usage || result.brief?.usage || result.starterDemo?.usage || [];
  if ((usage && route !== 'room' && route !== 'aggregate') || route === 'aggregate')
    for (const u of [usage].flat())
      if (u?.model) {
        cost += u.estimatedUsd;
        console.log(u.stage, u.model, u.latencyMs + 'ms', cost.toFixed(5) + ' cumulative estimated USD');
      }
  return result;
}
const stage = {
  url: 'https://drive.google.com/file/d/synthetic-file-for-tests/view',
  page: 2,
  count: 3,
  key: 'pdf-abcdef0123456789',
  edits: {},
};
const alias = 'test-guest',
  talkId = pageId(stage, 2),
  key = stage.key;
await call('room', host, { action: 'present', stage });
const c = createCanvas(850, 360),
  ctx = c.getContext('2d');
ctx.fillStyle = 'white';
ctx.fillRect(0, 0, 850, 360);
ctx.fillStyle = 'black';
ctx.font = '32px sans-serif';
ctx.fillText('Voice latency budget', 40, 80);
ctx.fillText('Input 150 ms  →  Model 300 ms  →  Output 90 ms', 40, 180);
const page = await call('review', host, {
  action: 'context',
  key,
  talkId,
  data: c.toDataURL('image/jpeg').split(',')[1],
  consent: true,
});
assert.match(page.title + ' ' + page.summary, /latency|150|300/i);
console.log('Synthetic image read successfully');
const { submission } = await call('submit', guest, {
  alias,
  talkId,
  rawInput: 'Which latency in this chart should I optimize first? 音声の遅延は？',
});
assert.equal(submission.guard.guard_action, 'allow');
const triage = await call('aggregate', host);
assert.ok(triage.clusters.length);
const cfg = pageConfig(loadEventConfig(), stage);
const items = candidates(triage.clusters, cfg, stage).map((i) => ({
  ...i,
  selected: true,
  placement: 'pair',
}));
const result = await call('review', host, {
  action: 'suggest',
  key,
  items,
  instruction: 'Explain why measuring model time matters.',
});
assert.ok(result.slides[0]?.id === items[0].id);
const revised = applySuggestions(items, result.slides);
assert.ok(revised[0].answer);
await call('review', host, { action: 'save', key, items: revised, baseVersion: 0, edits: {} });
console.log('Review and version saved');
await call('room', host, {
  action: 'override',
  field: 'reply',
  ids: [submission.id],
  value: 'Start by measuring the model phase.',
});
const { brief } = await call('build-pack', guest, {
  action: 'brief',
  alias,
  ids: [submission.id],
  notes: ['Try timing a bilingual voice interface.'],
  consent: true,
});
assert.ok(brief.emailHtml && brief.copyPrompt);
const { starterDemo } = await call('build-pack', guest, {
  action: 'starter-demo',
  briefId: brief.id,
  consent: true,
});
assert.ok(starterDemo.readme && starterDemo.code);
console.log('Build Pack, email preview and starter passed. No message sent or generated code run.');
