// Uses a single synthetic submission in an isolated, process-local room.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handler } from '../server/routes.ts';
import { loadEventConfig } from '../server/utils.ts';
import { roomMode } from '../server/room.ts';

assert.equal(roomMode(), 'memory', 'Run smoke tests locally without a configured Redis store.');
process.env.HOST_PASSCODE = randomUUID();
process.env.EVENT_PASSCODE = randomUUID();
const host = {session: randomUUID(), passcode: process.env.HOST_PASSCODE};
const guest = {session: randomUUID(), passcode: process.env.EVENT_PASSCODE};
async function post(route, auth, data = {}) {
  let status;
  let value;
  await handler(route)({method: 'POST', body: {...data, ...auth}}, {
    status(n) { status = n; return this; },
    json(result) { value = result; },
  });
  assert.equal(status, 200, route + ' ' + value?.error);
  return value;
}
const alias = 'smoke-test';
const {submission} = await post('submit', guest, {alias, talkId: loadEventConfig().talks[0].id,
  rawInput: 'How can I reduce tool latency? 日本語の音声にも使えますか？'});
assert.equal(submission.guard.guard_action, 'allow');
assert.equal((await post('room', host)).submissions.length, 1);
assert.equal((await post('room', {...guest, session: randomUUID()})).submissions.length, 0);
console.log('Guard and separate attendee/host inboxes passed.', submission.guard.model);
const triage = await post('aggregate', host);
assert.ok(triage.clusters.length);
triage.clusters[0].hostReply = 'Measure the slowest call before changing concurrency.';
const {slides} = await post('slides', host, {action:'build', ...triage});
assert.ok(JSON.stringify(slides).includes('slowest call'));
console.log('Aggregation, routing, host reply and slides passed.');
const edit = await post('slides', host, {action:'ai-edit', slides: [slides[0]], instruction: 'Set English title to "Loopback check".'});
console.log('Slide result', edit.summary, edit.slides[0].title);
assert.equal(edit.slides[0].title, 'Loopback check');
console.log('Slide edit passed.', edit.usage.model);
const {brief} = await post('build-pack', guest, {action:'brief', consent:true, alias});
assert.ok(brief.emailHtml && brief.copyPrompt && brief.alias === alias);
console.log('Build brief passed.', brief.usage.model);
