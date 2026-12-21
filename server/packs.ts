import { randomUUID } from 'node:crypto';
import { getRecord, writeRecord, mutate, readRoom, published, roomView } from './room.ts';
import { runPersonalBuildBrief, runSafetyGuard, runStarterDemoGenerator } from './core.ts';
import { InputError, sendBrief, verifyAddress } from './delivery.ts';
import type { BuildBrief } from '../src/types.ts';
import { redactPiiDeterministic } from './utils.ts';
export type Selection = { alias: string; ids?: string[]; notes?: string[]; preferences?: string };
type Pending = {
  token: string;
  state: 'Queued' | 'Generating' | 'Failed' | 'Cancelled' | 'Ready';
  started?: number;
  input?: Selection;
  sendTo?: string;
  consentedAt: string;
};
function withHistory(brief: BuildBrief, old: BuildBrief | null) {
  if (!old) return brief;
  const { previous, ...snapshot } = old;
  const recent = [snapshot, ...(previous || [])].filter(
    (p) => Date.parse(p.consentedAt) > Date.now() - 7 * 86400000,
  );
  return { ...brief, previous: recent.slice(0, 2) };
}
export async function createPack(owner: string, input: Selection) {
  if (typeof input.alias !== 'string' || !/^[-_\p{L}\p{N}]{1,32}$/u.test(input.alias))
    throw new InputError('Check your alias.');
  if (input.ids && (!Array.isArray(input.ids) || input.ids.length > 200))
    throw new InputError('Choose up to 200 questions.');
  const room = await readRoom();
  const mine = roomView(room, owner, false).submissions.filter((s) =>
    input.ids ? input.ids.includes(s.id) : s.alias === input.alias,
  );
  if (input.ids && mine.length !== new Set(input.ids).size)
    throw new InputError('Selected questions are no longer available. Check your selection.');
  const ids = new Set(mine.map((s) => s.id));
  const clusters = published(room).filter((c) => c.sourceSubmissionIds.some((id) => ids.has(id)));
  const notes = input.notes || [];
  if (
    !Array.isArray(notes) ||
    notes.length > 20 ||
    notes.some((n) => typeof n !== 'string' || n.length > 2000) ||
    typeof (input.preferences ?? '') !== 'string' ||
    (input.preferences?.length || 0) > 350
  )
    throw new InputError('Selection too large.');
  const extra = [input.preferences, ...notes].filter(Boolean).join('\n');
  let clean = '';
  if (extra) {
    if (extra.length > 6000) throw new InputError('Use up to 6,000 characters of notes.');
    const checked = await runSafetyGuard(extra);
    if (!['allow', 'mask_and_allow'].includes(checked.guard.guard_action))
      throw new InputError('Remove sensitive content from the selected notes.');
    clean = checked.sanitizedInput;
  }
  const brief = await runPersonalBuildBrief({
    alias: input.alias,
    consent: true,
    submissions: mine.map((s) => ({ ...s, alias: input.alias })),
    clusters,
    selectedNotes: [clean],
  });
  return {
    ...brief,
    sources: mine.map((s) => {
      const c = clusters.find((c) => c.sourceSubmissionIds.includes(s.id));
      return {
        id: s.id,
        talkId: s.talkId,
        question: s.sanitizedInput,
        reply: c?.hostReply || '',
        ai: c?.aiInstantAnswer || '',
      };
    }),
  };
}
export async function runScheduled(owner: string) {
  const key = 'plan:' + owner;
  const plan = await getRecord<Pending>(key);
  if (!plan?.input) return;
  if (plan.state === 'Generating' && Date.now() - (plan.started || 0) < 300000)
    throw new InputError('Still generating.', 409);
  if (!['Queued', 'Generating'].includes(plan.state)) return;
  const current: Pending = { ...plan, state: 'Generating', started: Date.now() };
  if (!(await writeRecord(key, current, plan))) return;
  try {
    const generated = await createPack(owner, plan.input);
    const ready: Pending = { state: 'Ready', consentedAt: plan.consentedAt, token: plan.token };
    if ((await getRecord<Pending>(key))?.token !== plan.token) return;
    const old = await getRecord<BuildBrief>('pack:' + owner);
    const brief = withHistory(generated, old);
    if (!(await writeRecord('pack:' + owner, brief, old))) throw new InputError('Pack changed.', 409);
    if (!(await writeRecord(key, ready, current))) {
      const latest = await getRecord<Pending>(key);
      await writeRecord('pack:' + owner, latest?.state === 'Cancelled' ? null : old, brief);
      return;
    }
    if (plan.sendTo && (await getRecord<Pending>(key))?.token === plan.token)
      await sendBrief(owner, brief, plan.sendTo);
  } catch (e) {
    await writeRecord(
      key,
      { ...current, state: 'Failed', input: undefined, sendTo: undefined },
      current,
    );
    throw e;
  }
}
export async function packAction(owner: string, b: any) {
  const key = 'pack:' + owner,
    planKey = 'plan:' + owner;
  const pack = await getRecord<BuildBrief>(key);
  switch (b.action) {
    case 'read': {
      const plan = await getRecord<Pending>(planKey);
      return {
        brief: pack,
        scheduled: plan?.state,
        delivery: pack ? await getRecord('sent:' + owner + ':' + pack.id) : null,
      };
    }
    case 'request-code':
    case 'verify':
      return verifyAddress(owner, b);
    case 'cancel':
    case 'erase': {
      await writeRecord(planKey, { state: 'Cancelled', token: randomUUID(), consentedAt: '' });
      if (b.action === 'erase') {
        await writeRecord(key, null);
        await writeRecord('address:' + owner, null);
      }
      return { scheduled: 'Cancelled' };
    }
  }
  if (b.consent !== true) throw new InputError('Explicit consent required.');
  switch (b.action) {
    case 'schedule': {
      if (await getRecord('closed')) throw new InputError('The event ended. Generate now.');
      if (
        typeof b.alias !== 'string' ||
        !/^[-_\p{L}\p{N}]{1,32}$/u.test(b.alias) ||
        JSON.stringify(b).length > 20000
      )
        throw new InputError('Invalid selection.');
      const input = { alias: b.alias, notes: b.notes, ids: b.ids, preferences: b.preferences };
      const plan: Pending = {
        state: 'Queued',
        token: randomUUID(),
        input,
        consentedAt: new Date().toISOString(),
      };
      if (b.emailConsent === true && typeof b.address === 'string') {
        const verified = await getRecord<any>('address:' + owner);
        if (!verified?.verified || verified.address !== b.address)
          throw new InputError('Verify your email address first.');
        plan.sendTo = b.address;
      }
      await mutate<string[]>('queue', [], (owners) => [...new Set([...owners, owner])]);
      await writeRecord(planKey, plan, undefined, 86400);
      if (await getRecord('closed')) await runScheduled(owner);
      return { scheduled: 'Queued' };
    }
    case 'email':
      if (!pack || b.briefId !== pack.id) throw new InputError('Generate a brief first.');
      return sendBrief(owner, pack, b.address);
    case 'starter-demo': {
      if (!pack || pack.id !== b.briefId) throw new InputError('Generate your own brief first.');
      const { previous, sources, ...project } = pack;
      const starterDemo = await runStarterDemoGenerator({ brief: project });
      if (!(await writeRecord(key, { ...pack, starterDemo }, pack)))
        throw new InputError('Your brief changed. Refresh first.', 409);
      return { starterDemo };
    }
    case undefined:
    case 'brief': {
      const brief = withHistory(await createPack(owner, b), pack);
      if (!(await writeRecord(key, brief, pack)))
        throw new InputError('Your brief changed. Refresh first.', 409);
      return { brief };
    }
    default:
      throw new InputError('Unknown pack action.');
  }
}
