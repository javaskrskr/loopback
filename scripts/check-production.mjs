import { readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { once } from 'node:events';

const child = spawn(process.execPath, ['server/start.mjs'], {
  env: {
    ...process.env,
    PORT: '0',
    LOOPBACK_BIND: '127.0.0.1',
    GEMINI_API_KEY: '',
    HOST_PASSCODE: '',
    LOOPBACK_LOCAL_DEV: 'false',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});
try {
  const [msg] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw new Error('Start failed');
    }),
  ]);
  const url = 'http://127.0.0.1:' + msg.toString().trim().split(' ').pop();
  const page = await (await fetch(url)).text();
  assert.match(page, /id="root"/);
  for (const path of [...page.matchAll(/"(\/assets\/[^"]+)"/g)]
    .map((m) => m[1])
    .concat(
      '/mc-wrapup.wav',
      '/favicon.svg',
      '/favicon.ico',
      '/favicon-32.png',
      '/apple-touch-icon.png',
      '/loopback-preview.jpg',
    )) {
    assert.equal((await fetch(url + path)).status, 200);
  }
  for (const path of ['/.env', '/server/core.ts', '/event.config.json'])
    assert.equal((await fetch(url + path)).status, 404);
  const worker = readdirSync('dist/assets').find(
    (name) => name.endsWith('.mjs') && name.startsWith('pdf.worker'),
  );
  assert.ok(worker);
  const asset = await fetch(url + '/assets/' + worker);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type'), /javascript/);
  const health = await (await fetch(url + '/api/health')).json();
  assert.equal(health.ok, true);
  assert.equal(health.liveConfigured, false);
  assert.equal((await fetch(url + '/api/submit', { method: 'POST', body: '{}' })).status, 503);
  console.log('Production HTML, assets, audio, API and replay-only checks passed.');
} finally {
  child.kill();
}
