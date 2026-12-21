import { scope, inRoom } from './room.ts';
import { randomInt, createHash } from 'node:crypto';
import { getRecord, writeRecord, rateLimit } from './room.ts';
import { loadEventConfig } from './utils.ts';
import type { BuildBrief } from '../src/types.ts';

export function emailReady() {
  return Boolean(process.env.RESEND_API_KEY && process.env.LOOPBACK_FROM);
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export class InputError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
async function mail(to: string, subject: string, text: string, id: string, html?: string) {
  if (!emailReady())
    throw new InputError('Email delivery is not configured. Download your EML instead.', 503);
  const { Resend } = await import('resend');
  const { data, error } = await new Resend(process.env.RESEND_API_KEY).emails.send(
    { from: process.env.LOOPBACK_FROM!, to: [to], subject: subject.replace(/[\r\n]/g, ' '), text, html },
    { idempotencyKey: id },
  );
  if (error || !data?.id)
    throw new InputError('Email service did not confirm acceptance. Check status before retrying.', 502);
  return data.id;
}
type Challenge = { address: string; digest: string; verified: boolean; expires: number };
export async function verifyAddress(owner: string, body: any) {
  const key = 'address:' + owner;
  if (body.action === 'request-code') {
    const address = String(body.address || '')
      .trim()
      .toLowerCase();
    if (
      body.consent !== true ||
      !/^\S+@[^@\s]+\.[^@\s]+$/.test(address) ||
      address.length > 254 ||
      /[<>,;:]/.test(address)
    )
      throw new InputError('Enter one email address.');
    if (
      !(await rateLimit('address:' + hash(address), 2, 600)) ||
      !(await rateLimit('challenge', 30, 600))
    )
      throw new InputError('Verification limit reached.', 429);
    const code = String(randomInt(100000, 1000000));
    const digest = hash(owner + address + code);
    await mail(
      address,
      'Verify your Loopback address',
      'Your verification code is ' + code + '. Expires in 10 minutes.',
      digest,
    );
    await writeRecord(
      key,
      { address, digest, verified: false, expires: Date.now() + 600000 },
      undefined,
      600,
    );
    return { state: 'Code sent' };
  }
  const pending = await getRecord<Challenge>(key);
  if (
    !pending ||
    pending.verified ||
    pending.expires < Date.now() ||
    !(await rateLimit(key, 6, 600)) ||
    hash(owner + pending.address + String(body.code)) !== pending.digest
  )
    throw new InputError('Code unavailable or incorrect.');
  const verified = { ...pending, verified: true, expires: Date.now() + 86400000 };
  if (!(await writeRecord(key, verified, pending, 86400))) throw new InputError('Request a new code.');
  return { state: 'Verified', address: pending.address };
}
export async function sendBrief(owner: string, brief: BuildBrief, address: string) {
  const verified = await getRecord<Challenge>('address:' + owner);
  if (!verified?.verified || verified.expires < Date.now() || address !== verified.address)
    throw new InputError('Verify your address again.');
  const key = 'sent:' + owner + ':' + brief.id;
  const existing = await getRecord<{ state: string; time: number }>(key);
  if (existing && existing.state !== 'Unconfirmed') return existing;
  if (existing && Date.now() - existing.time > 23 * 3600000)
    throw new InputError('Check the previous delivery first.');
  const start = { state: 'Sending', time: existing?.time || Date.now() };
  if (!(await writeRecord(key, start, existing)))
    throw new InputError('Delivery already in progress.', 409);
  try {
    const id = await mail(
      address,
      brief.emailSubject,
      brief.headline + '\n' + brief.nextStepSummary + '\n' + brief.copyPrompt,
      hash(loadEventConfig().eventId + scope() + key),
      brief.emailHtml,
    );
    const result = { ...start, state: 'Accepted' };
    await writeRecord(key, result);
    const space = scope();
    await inRoom('', () => writeRecord('receipt:' + id, { space, key }));
    return result;
  } catch (e) {
    await writeRecord(key, { ...start, state: 'Unconfirmed' });
    throw e;
  }
}
export async function receipt(headers: any, raw: string) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret || !raw) throw new InputError('Invalid receipt.', 403);
  const { Resend } = await import('resend');
  const event = new Resend(process.env.RESEND_API_KEY).webhooks.verify({
    payload: raw,
    webhookSecret: secret,
    headers: {
      id: headers['svix-id'],
      timestamp: headers['svix-timestamp'],
      signature: headers['svix-signature'],
    },
  });
  if (
    event.type !== 'email.delivered' &&
    event.type !== 'email.bounced' &&
    event.type !== 'email.failed'
  )
    return;
  const ref = await inRoom('', () =>
    getRecord<{ space: string; key: string }>('receipt:' + event.data.email_id),
  );
  if (ref)
    await inRoom(ref.space, () =>
      writeRecord(ref.key, { state: event.type.split('.')[1], time: Date.now() }),
    );
}
