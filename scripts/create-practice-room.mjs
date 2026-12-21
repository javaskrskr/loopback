// Run locally with node --env-file=.env scripts/create-practice-room.mjs
// Keep the resulting practice credentials private.
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { enter, slug, issuePracticeCode, issue } from '../server/access.ts';
import { inRoom, roomMode } from '../server/room.ts';
const admin = process.env.HOST_PASSCODE?.trim();
if (!admin || roomMode() !== 'redis' || process.env.K_SERVICE || process.env.VERCEL)
  throw Error('Use local Node with an organizer code and Upstash configured.');
const name = 'Loopback Lab ' + randomBytes(4).toString('hex');
await enter({ action: 'open-room', admin, name }, admin);
await inRoom(slug(name), async () => {
  const code = await issuePracticeCode();
  const {
    passes: [guest],
  } = await issue(1);
  const dir = await mkdtemp(join(tmpdir(), 'loopback-room-'));
  const path = join(dir, 'sign-in.json');
  await writeFile(
    path,
    JSON.stringify(
      { name, code, guest, codeExpires: new Date(Date.now() + 86400000).toISOString() },
      null,
      2,
    ),
    { mode: 0o600, flag: 'wx' },
  );
  console.log('Local sign-in details written to ' + path);
});
