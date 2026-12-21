import type { AggregationResult, QuestionCluster, RouteLane, Submission } from '../src/types.ts';
import { loadEventConfig } from './utils.ts';
import { randomUUID } from 'node:crypto';

type Entry = { owner: string; submission: Submission };
type Publication = AggregationResult & { sources: string[]; steer: string };
type Overrides = Record<string, string>;
type Room = { entries: Entry[]; publication: Publication; overrides: Overrides };
const empty = (): Publication => ({
  clusters: [],
  emergingThemes: [],
  updatedAt: '',
  usage: [],
  sources: [],
  steer: '',
});
const local: Room = { entries: [], publication: empty(), overrides: {} };
let expires = 0;
let active = '';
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

function key(suffix: string) {
  return 'loopback:' + loadEventConfig().eventId + ':' + suffix;
}

export async function readRoom(): Promise<Room> {
  if (roomMode() === 'memory') {
    if (Date.now() >= expires) {
      Object.assign(local, { entries: [], publication: empty(), overrides: {} });
    }
    return local;
  }
  const [items, saved, edits] = await transaction([
    ['LRANGE', key('inbox'), 0, limit - 1],
    ['GET', key('recap')],
    ['HGETALL', key('edits')],
  ]);
  const overrides: Overrides = {};
  for (let i = 0; i < edits.length; i += 2) overrides[edits[i]] = edits[i + 1];
  return {
    entries: items.map((item: string) => JSON.parse(item)),
    publication: saved ? JSON.parse(saved) : empty(),
    overrides,
  };
}

export async function addSubmission(entry: Entry) {
  if (roomMode() === 'memory') {
    const room = await readRoom();
    room.entries = [entry, ...room.entries].slice(0, limit);
    expires = Date.now() + ttl * 1000;
    return;
  }
  const inbox = key('inbox');
  await transaction([
    ['LPUSH', inbox, JSON.stringify(entry)],
    ['LTRIM', inbox, 0, limit - 1],
    ['EXPIRE', inbox, ttl],
  ]);
}

export function approved(room: Room) {
  return room.entries
    .map((e) => e.submission)
    .filter((s) => ['allow', 'mask_and_allow'].includes(s.guard.guard_action));
}

// Keep human edits separate from model snapshots, including while a new batch is in flight.
export async function saveOverride(
  ids: string[],
  field: 'reply' | 'route' | 'preference' | 'stage',
  value: string,
) {
  const edits = ids.map((id) => [field + ':' + id, value]);
  if (roomMode() === 'memory') {
    expires = Date.now() + ttl * 1000;
    Object.assign(local.overrides, Object.fromEntries(edits));
  } else {
    await transaction([
      ['HSET', key('edits'), ...edits.flat()],
      ['EXPIRE', key('edits'), ttl],
    ]);
  }
}

export function published(room: Room): QuestionCluster[] {
  const subs = new Map(approved(room).map((s) => [s.id, s]));
  const edits = room.overrides;
  return room.publication.clusters.flatMap((c) => {
    const groups = new Map<RouteLane, string[]>();
    for (const id of c.sourceSubmissionIds) {
      if (!subs.has(id)) continue;
      const route = (edits['route:' + id] || edits['preference:' + id] || c.decision.route) as RouteLane;
      groups.set(route, [...(groups.get(route) || []), id]);
    }
    return [...groups].map(([route, ids]) => {
      const aliases = [...new Set(ids.map((id) => subs.get(id)!.alias))];
      const reply = ids.map((id) => edits['reply:' + id]).find((v) => v !== undefined) ?? c.hostReply;
      return {
        ...c,
        id: groups.size > 1 ? c.id + '-' + route : c.id,
        sourceSubmissionIds: ids,
        askedByAliases: aliases,
        askedByCount: aliases.length,
        hostReply: reply,
        status: reply ? ('answered' as const) : c.status,
        decision: { ...c.decision, route },
      };
    });
  });
}

export function pending(room: Room) {
  return approved(room).some((s) => !room.publication.sources.includes(s.id));
}

// One browser does the work on behalf of the room. Only release our own lease.
export async function syncRoom(
  run: (params: { submissions: Submission[]; hostSteer: string }) => Promise<AggregationResult>,
  steer?: string,
) {
  const redis = roomMode() === 'redis';
  const lease = randomUUID();
  if (redis) {
    if (!(await transaction([['SET', key('processing'), lease, 'NX', 'EX', 175]]))[0]) return false;
  } else if (active) return false;
  else active = lease;
  try {
    const room = await readRoom();
    const submissions = approved(room);
    if (!pending(room) && steer === undefined) return true;
    const hostSteer = steer ?? room.publication.steer;
    const result = await run({ submissions, hostSteer });
    if (submissions.length && !result.clusters.length) throw new Error('Missing aggregation');
    // The approved source controls the page. Cross-page merges go to individual follow-up.
    const byId = new Map(submissions.map((s) => [s.id, s.talkId]));
    result.clusters = result.clusters.filter((c) => {
      const pages = new Set(c.sourceSubmissionIds.map((id) => byId.get(id)));
      if (![...pages].some((id) => /^(audio|pdf)-/.test(id || ''))) return true;
      if (pages.size !== 1) return false;
      c.talkId = byId.get(c.sourceSubmissionIds[0])!;
      return true;
    });
    // If Gemini omitted a source, keep it in speaker follow-up instead of losing it.
    const covered = new Set(result.clusters.flatMap((c) => c.sourceSubmissionIds));
    for (const s of submissions) {
      if (covered.has(s.id)) continue;
      result.clusters.push({
        id: s.id,
        talkId: s.talkId,
        sourceSubmissionIds: [s.id],
        askedByAliases: [s.alias],
        askedByCount: 1,
        canonicalQuestion: s.sanitizedInput,
        canonicalQuestionJa: '',
        summary: s.sanitizedInput,
        theme: 'Follow-up',
        themeJa: 'フォローアップ',
        status: 'unresolved',
        decision: {
          route: 'speaker_followup',
          model: 'Fallback',
          routeConfidence: 0,
          routeProbabilities: {},
          crowd_value: 0,
          build_potential: 0,
          needs_host_answer: true,
          needs_host_probability: 0,
          latencyMs: 0,
        },
      });
    }
    const publication = { ...result, sources: submissions.map((s) => s.id), steer: hostSteer };
    if (redis) {
      await transaction([
        [
          'EVAL',
          "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3]) end",
          2,
          key('processing'),
          key('recap'),
          lease,
          JSON.stringify(publication),
          ttl,
        ],
      ]);
    } else local.publication = publication;
    return true;
  } finally {
    if (redis)
      await transaction([
        [
          'EVAL',
          "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end",
          1,
          key('processing'),
          lease,
        ],
      ]);
    else active = '';
  }
}

export function roomView(room: Room, owner: string, host: boolean) {
  const submissions = room.entries.filter((e) => host || e.owner === owner).map((e) => e.submission);
  const mine = new Set(submissions.map((s) => s.id));
  const clusters = published(room);
  return {
    submissions: host
      ? submissions
      : submissions.filter((s) => s.guard.guard_action !== 'quarantine_host_only'),
    clusters: host
      ? clusters
      : clusters.flatMap((c) => {
          const ids = c.sourceSubmissionIds.filter((id) => mine.has(id));
          return ids.length ? [{ ...c, sourceSubmissionIds: ids, askedByAliases: [] }] : [];
        }),
    emergingThemes: host ? room.publication.emergingThemes : [],
    usage: host ? room.publication.usage : [],
    updatedAt: room.publication.updatedAt,
    pending: pending(room),
    hostSteer: host ? room.publication.steer : undefined,
  };
}
