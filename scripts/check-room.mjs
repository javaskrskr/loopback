// Check the configured storage without model calls or touching a real event.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { loadEventConfig } from '../server/utils.ts';
import {
  getRecord,
  writeRecord,
  addSubmission,
  readRoom,
  published,
  syncRoom,
  roomMode,
} from '../server/room.ts';
import { handler } from '../server/routes.ts';
const config = loadEventConfig();
config.eventId = 'test-' + randomUUID();
const alias = randomUUID();
const snap = JSON.parse(readFileSync('src/data/demo-snapshot.json', 'utf8'));
const question = snap.submissions[0];
const cluster = snap.aggregation.clusters.find((c) => c.sourceSubmissionIds.includes(question.id));
const host = { session: randomUUID(), passcode: process.env.HOST_PASSCODE };
const guest = { session: alias, passcode: process.env.EVENT_PASSCODE };
async function call(body) {
  let status, data;
  await handler('room')(
    { method: 'POST', body },
    {
      status(n) {
        status = n;
        return this;
      },
      json(value) {
        data = value;
      },
    },
  );
  assert.equal(status, 200, 'Room request failed. Check private codes and storage.');
  return data;
}
try {
  assert.equal((await call(host)).host, true);
  const name = 'Test ' + randomUUID();
  const opened = await call({ name, action: 'open-room', admin: host.passcode });
  const { passes } = await call({ passcode: opened.token, action: 'passes', count: 3 });
  const ticket = { name, action: 'join-room', ...passes[0] };
  const first = await call(ticket),
    again = await call(ticket);
  assert.ok(first.owner === again.owner && first.alias === again.alias && first.token !== again.token);
  assert.ok((await call({ passcode: first.token })).roomName === name);
  assert.equal((await call({ passcode: opened.token })).host, true);
  console.log('Named room, ticket issuance and stable identity passed.');

  const writes = await Promise.all(
    [1, 2].map((version) => writeRecord('test-race', { version }, null, 60)),
  );
  assert.equal(writes.filter(Boolean).length, 1);
  const winner = await getRecord('test-race');
  assert.equal(winner.version, writes.indexOf(true) + 1);
  assert.ok(await writeRecord('test-race', null, winner, 60));
  assert.ok(await writeRecord('test-race', { version: 3 }, null, 60));
  assert.equal((await call(guest)).host, false);
  const stage = {
    key: 'audio-1234567890abcdef',
    count: 31,
    page: 11,
    edits: {},
    url: 'https://drive.google.com/file/d/mock-file-for-test-only/view',
  };
  await call({ ...host, action: 'present', stage });
  assert.deepEqual((await call(guest)).stage, stage);
  await call({ ...host, action: 'present', stage: null });
  assert.equal((await call(guest)).stage, null);
  await addSubmission({ owner: alias, submission: question });
  assert.equal((await call(host)).pending, true);
  await syncRoom(async () => ({ ...snap.aggregation, clusters: [cluster] }));
  assert.equal((await call(guest)).pending, false);
  assert.equal((await call(guest)).clusters.length, 1);
  await call({ ...host, action: 'override', field: 'reply', value: 'Test reply', ids: [question.id] });
  assert.equal(published(await readRoom())[0].hostReply, 'Test reply');
  assert.equal((await call({ ...guest, session: randomUUID() })).clusters.length, 0);
  console.log(
    'Host and guest access, slide sharing, automatic sync, overrides and session isolation passed.',
    roomMode(),
  );
} catch (err) {
  console.error('Room check failed', err.code || err.cause?.code || err.name);
  process.exitCode = 1;
}
