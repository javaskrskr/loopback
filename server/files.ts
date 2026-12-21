import { randomUUID } from 'node:crypto';
import { InputError } from './delivery.ts';
import { readRoom, getRecord, writeRecord, rateLimit, mutate } from './room.ts';
import type { StageState } from '../src/utils/pages.ts';

type Metadata = { total: number; complete: boolean };
const ttl = 24 * 3600;
const size = 2 * 1024 * 1024;
export const privateFile = (url: string) => /^room:[a-f0-9-]{36}$/.test(url);
export async function sharedFile(body: any, host: boolean) {
  const { action, url, total, index, data } = body;
  if (action !== 'download' && !host) throw new InputError('Host access required.', 403);
  if (action === 'begin') {
    if (body.consent !== true || !Number.isInteger(total) || total < 1 || total > 12)
      throw new InputError('Check permission and PDF size.');
    if (!(await rateLimit('uploads', 15, 3600))) throw new InputError('Upload limit reached.', 429);
    const url = 'room:' + randomUUID();
    await writeRecord(url, { total, complete: false }, null, ttl);
    return { url };
  }
  if (typeof url !== 'string' || !privateFile(url)) throw new InputError('Invalid file.');
  const meta = await getRecord<Metadata>(url);
  if (!meta || !Number.isInteger(index) || index < 0 || index >= meta.total)
    throw new InputError('File expired or missing.', 404);
  const key = url + ':' + index;
  if (action === 'download') {
    if (!host && JSON.parse((await readRoom()).overrides['stage:current'] || 'null')?.url !== url)
      throw new InputError('This file is not on stage.', 403);
    const part = meta.complete && (await getRecord<string>(key));
    if (!part) throw new InputError('File expired or missing.', 404);
    return { total: meta.total, data: part };
  }
  if (action !== 'upload' || meta.complete || typeof data !== 'string' || data.length > 2796204)
    throw new InputError('Invalid upload.');
  const bytes = Buffer.from(data, 'base64');
  if (
    !bytes.length ||
    bytes.length > size ||
    bytes.toString('base64') !== data ||
    (!index && bytes.subarray(0, 5).toString() !== '%PDF-')
  )
    throw new InputError('Check PDF format.');
  if (!(await writeRecord(key, data, null, ttl))) throw new InputError('Duplicate part.', 409);
  if (index === meta.total - 1) {
    for (let i = 0; i < index; i++)
      if (!(await getRecord(url + ':' + i))) throw new InputError('Incomplete upload.');
    await writeRecord(url, { ...meta, complete: true }, meta, ttl);
  }
  return { ok: true };
}
export async function rememberStage(stage: StageState) {
  const { card, ...base } = stage;
  const old = await getRecord<StageState>('source:' + stage.key);
  await writeRecord('source:' + stage.key, base, undefined, ttl);
  if (!old)
    await mutate<string[]>('sources', [], (keys) => [...new Set([...keys, stage.key])].slice(-12));
}
export async function sources() {
  const keys = (await getRecord<string[]>('sources')) || [];
  return (await Promise.all(keys.map((key) => getRecord<StageState>('source:' + key)))).filter(Boolean);
}
