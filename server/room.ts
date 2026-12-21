import type { QuestionCluster, Submission } from '../src/types.ts';
import { loadEventConfig } from './utils.ts';

type Entry = { owner: string; submission: Submission };
type Room = { entries: Entry[]; published: QuestionCluster[] };
const local: Room = { entries: [], published: [] };
let expires = 0;
const ttl = 86400;
const limit = 200;

export function roomMode() {
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token, VERCEL } = process.env;
  if (url?.startsWith('https://') && token) return 'redis';
  if (url || token || VERCEL) return 'unconfigured';
  return 'memory';
}

async function transaction(commands: (string | number)[][]) {
  const response = await fetch(process.env.UPSTASH_REDIS_REST_URL + '/multi-exec', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + process.env.UPSTASH_REDIS_REST_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!response.ok) throw new Error('Room unavailable');
  const results = await response.json();
  if (results.some((r: any) => r.error)) throw new Error('Room unavailable');
  return results.map((r: any) => r.result);
}

function roomKeys() {
  const prefix = 'loopback:' + loadEventConfig().eventId;
  return [prefix + ':inbox', prefix + ':published'];
}

export async function readRoom(): Promise<Room> {
  if (roomMode() === 'memory') {
    if (Date.now() >= expires) {
      local.entries = [];
      local.published = [];
    }
    return local;
  }
  const [inbox, published] = roomKeys();
  const [items, clusters] = await transaction([['LRANGE', inbox, 0, limit - 1], ['GET', published]]);
  return { entries: items.map((item: string) => JSON.parse(item)), published: JSON.parse(clusters || '[]') };
}

export async function addSubmission(entry: Entry) {
  if (roomMode() === 'memory') {
    const room = await readRoom();
    room.entries = [entry, ...room.entries].slice(0, limit);
    expires = Date.now() + ttl * 1000;
    return;
  }
  const [key] = roomKeys();
  await transaction([['LPUSH', key, JSON.stringify(entry)], ['LTRIM', key, 0, limit - 1], ['EXPIRE', key, ttl]]);
}

export async function publishClusters(clusters: QuestionCluster[]) {
  if (roomMode() === 'memory') {
    (await readRoom()).published = clusters;
    expires = Date.now() + ttl * 1000;
    return;
  }
  await transaction([['SET', roomKeys()[1], JSON.stringify(clusters), 'EX', ttl]]);
}

export function roomView(room: Room, owner: string, host: boolean) {
  const submissions = room.entries.filter(e => host || e.owner === owner).map(e => e.submission);
  return {
    submissions: host ? submissions : submissions.filter(s => s.guard.guard_action !== 'quarantine_host_only'),
    clusters: host ? room.published : [],
  };
}
