import type { AggregationResult, QuestionCluster, RouteLane, Submission } from '../src/types.ts';
import { cleanText } from '../src/utils/privacy.ts';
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
import { AsyncLocalStorage } from 'node:async_hooks';
const context = new AsyncLocalStorage<string>();
export const scope = () => context.getStore() || '';
export function inRoom<T>(name: string, run: () => T) {
  return context.run(name, run);
}
const memoryRooms = new Map<string, { room: Room; expires: number; active: string }>();
function memory() {
  let saved = memoryRooms.get(scope());
  if (!saved) {
    saved = { room: { entries: [], publication: empty(), overrides: {} }, expires: 0, active: '' };
    memoryRooms.set(scope(), saved);
  }
  return saved;
}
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
  return (
    'loopback:' + loadEventConfig().eventId + ':' + (scope() ? 'space:' + scope() + ':' : '') + suffix
  );
}

export async function readRoom(): Promise<Room> {
  if (roomMode() === 'memory') {
    const local = memory().room;
    if (Date.now() >= memory().expires) {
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
    memory().expires = Date.now() + ttl * 1000;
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
  return room.entries.map((e) => e.submission).filter((s) => s.guard.guard_action === 'allow');
}

// Keep human edits separate from model snapshots, including while a new batch is in flight.
export async function saveOverride(
  ids: string[],
  field: 'reply' | 'route' | 'preference' | 'stage',
  value: string,
) {
  if (field === 'reply') value = cleanText(value);
  const edits = ids.map((id) => [field + ':' + id, value]);
  if (roomMode() === 'memory') {
    memory().expires = Date.now() + ttl * 1000;
    Object.assign(memory().room.overrides, Object.fromEntries(edits));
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
    const groups = new Map<string, string[]>();
    for (const id of c.sourceSubmissionIds) {
      if (!subs.has(id)) continue;
      const route = (edits['route:' + id] || edits['preference:' + id] || c.decision.route) as RouteLane;
      const groupKey = JSON.stringify([route, edits['reply:' + id] ?? c.hostReply ?? '']);
      groups.set(groupKey, [...(groups.get(groupKey) || []), id]);
    }
    return [...groups].map(([k, ids]) => {
      const route = JSON.parse(k)[0] as RouteLane;
      const aliases = [...new Set(ids.map((id) => subs.get(id)!.alias))];
      const reply = ids.map((id) => edits['reply:' + id]).find((v) => v !== undefined) ?? c.hostReply;
      return {
        ...c,
        id: groups.size > 1 ? c.id + '-' + route + '-' + ids[0] : c.id,
        sourceSubmissionIds: ids,
        askedByAliases: aliases,
        askedByCount: new Set(
          room.entries.filter((e) => ids.includes(e.submission.id)).map((e) => e.owner),
        ).size,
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
  } else if (memory().active) return false;
  else memory().active = lease;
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
      if (pages.has(undefined) || !pages.size) return false;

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
    } else memory().room.publication = publication;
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
    else memory().active = '';
  }
}

export function ownSubmissions(room: Room, owner: string) {
  return room.entries
    .filter((e) => e.owner === owner && e.submission.guard.guard_action === 'allow')
    .map((e) => e.submission);
}
export function roomView(room: Room, owner: string, host: boolean) {
  const submissions = room.entries.filter((e) => host || e.owner === owner).map((e) => e.submission);
  const mine = new Set(submissions.map((s) => s.id));
  const clusters = published(room);
  return {
    heldCount: host ? submissions.filter((s) => s.guard.guard_action !== 'allow').length : undefined,
    checks: host
      ? []
      : submissions
          .filter((s) => s.guard.guard_action !== 'allow')
          .map((s) => ({ id: s.id, guard: s.guard, talkId: s.talkId })),
    submissions: host
      ? submissions
          .filter((s) => s.guard.guard_action === 'allow')
          .map((s) => ({
            ...s,
            rawInput: '',
            transcript: undefined,
            guard: { guard_action: s.guard.guard_action },
          }))
      : ownSubmissions(room, owner),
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

// Private event records survive room expiry. Compare-and-swap protects concurrent editors.
const records = new Map<string, { raw: string; until: number }>();
export const retention = 7 * 86400;
export async function getRecord<T>(name: string): Promise<T | null> {
  const k = key('records:' + name);
  const stored = records.get(k);
  const raw =
    roomMode() === 'redis'
      ? (await transaction([['GET', k]]))[0]
      : stored && stored.until > Date.now()
        ? stored.raw
        : null;
  return raw ? JSON.parse(raw) : null;
}
export async function writeRecord(name: string, value: unknown, before?: unknown, seconds = retention) {
  const k = key('records:' + name);
  const raw = JSON.stringify(value);
  const expected = before === undefined ? '*' : before === null ? '' : JSON.stringify(before);
  if (roomMode() === 'redis') {
    const lua =
      "local old = redis.call('GET', KEYS[1]) or ''; if old == 'null' then old = '' end; if ARGV[1] ~= '*' and old ~= ARGV[1] then return 0 end; redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]); return 1";
    return !!(await transaction([['EVAL', lua, 1, k, expected, raw, seconds]]))[0];
  }
  const saved = records.get(k);
  if (
    expected !== '*' &&
    expected !== (saved && saved.until > Date.now() && saved.raw !== 'null' ? saved.raw : '')
  )
    return false;
  records.set(k, { raw, until: Date.now() + 1000 * seconds });
  return true;
}
export async function mutate<T>(name: string, initial: T, change: (old: T) => T) {
  for (let i = 0; i < 6; i++) {
    const before = await getRecord<T>(name);
    const next = change(before ?? initial);
    if (await writeRecord(name, next, before)) return next;
  }
  throw Object.assign(Error('Conflict'), { status: 409 });
}
export async function rateLimit(name: string, limit: number, window = 60) {
  const k = 'rate:' + name + ':' + Math.floor(Date.now() / 1000 / window);
  if (roomMode() === 'redis') {
    const id = key(k);
    return (
      (
        await transaction([
          ['INCR', id],
          ['EXPIRE', id, window * 2],
        ])
      )[0] <= limit
    );
  }
  const count = ((await getRecord<number>(k)) || 0) + 1;
  await writeRecord(k, count, undefined, window * 2);
  return count <= limit;
}
