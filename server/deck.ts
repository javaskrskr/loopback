import { privateFile } from './files.ts';
import { driveId, type StageState } from '../src/utils/pages.ts';
import { createHash } from 'node:crypto';
const maxBytes = 24 * 1024 * 1024;
// Small chunks also fit the serverless JSON response limit after base64 encoding.
const chunk = 2 * 1024 * 1024;
let cached: { id: string; bytes: Buffer; expires: number; digest: string } | undefined;
let loading: Promise<void> | undefined;
async function download(id: string) {
  const response = await fetch(
    'https://drive.usercontent.google.com/download?id=' + id + '&export=download&confirm=t',
    { signal: AbortSignal.timeout(30000), redirect: 'error' },
  );
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > maxBytes)
    throw Error();
  const parts: Uint8Array[] = [];
  let n = 0;
  for await (const part of response.body as any) {
    n += part.length;
    if (n > maxBytes) throw Error();
    parts.push(part);
  }
  const bytes = Buffer.concat(parts);
  if (bytes.subarray(0, 5).toString() !== '%PDF-') throw Error();
  cached = {
    id,
    bytes,
    expires: Date.now() + 300000,
    digest: createHash('sha256').update(bytes).digest('hex').slice(0, 16),
  };
}
export async function deckChunk(id: string, index: number) {
  if (
    typeof id !== 'string' ||
    !/^[a-zA-Z0-9_-]{15,100}$/.test(id) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= maxBytes / chunk
  )
    throw Error();
  if (loading) await loading.catch(() => {});
  if (!cached || cached.id !== id || Date.now() >= cached.expires) {
    if (loading) throw Error();
    loading = download(id).finally(() => {
      loading = undefined;
    });
    await loading;
  }
  if (!cached || cached.id !== id || index * chunk >= cached.bytes.length) throw Error();
  return {
    data: cached.bytes.subarray(index * chunk, (index + 1) * chunk).toString('base64'),
    total: Math.ceil(cached.bytes.length / chunk),
    digest: cached.digest,
  };
}
export function validStage(s: StageState) {
  if (
    !s ||
    typeof s.url !== 'string' ||
    (!privateFile(s.url) &&
      (s.url !== 'https://drive.google.com/file/d/' + driveId(s.url) + '/view' || !driveId(s.url))) ||
    typeof s.key !== 'string' ||
    !/^(audio|pdf)-[a-f0-9]{16}$/.test(s.key)
  )
    return false;
  const page = (n: number) => Number.isInteger(n) && n >= 1 && n <= s.count;
  if (
    (s.card !== undefined &&
      (!s.card ||
        typeof s.card.title !== 'string' ||
        typeof s.card.label !== 'string' ||
        !Array.isArray(s.card.bullets) ||
        !s.card.bullets.every((b) => typeof b === 'string'))) ||
    !page(s.count) ||
    s.count > 200 ||
    (s.key.startsWith('audio-') && s.count !== 31) ||
    !page(s.page) ||
    !s.edits ||
    typeof s.edits !== 'object' ||
    JSON.stringify(s).length > 48000
  )
    return false;
  return Object.entries(s.edits).every(
    ([p, layers]) =>
      page(+p) &&
      Array.isArray(layers) &&
      layers.length <= 15 &&
      layers.every(
        (l) =>
          l &&
          typeof l.text === 'string' &&
          l.text.length <= 200 &&
          [l.x, l.y, l.size, l.width].every((n) => Number.isFinite(n) && n >= 0 && n <= 100) &&
          l.size >= 2 &&
          l.size <= 12 &&
          l.width >= 5 &&
          ['dark', 'light', 'blue'].includes(l.color),
      ),
  );
}
