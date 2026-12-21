import type { AggregationResult, BuildBrief, EventConfig, QuestionCluster, SlideItem, StarterDemo, Submission, UsageRecord } from '../types';

export interface HealthResponse {
  liveConfigured: boolean;
  eventConfig: EventConfig;
  room: 'redis' | 'memory' | 'unconfigured';
  managed: boolean;
  models: { fast: string; reasoning: string; decision: string; tts: string };
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health', { cache: 'no-store' });
  if (!res.ok) throw new Error('Health check unavailable');
  return res.json();
}

// A private random ID scopes the attendee's inbox to this page.
let session: string;
async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  session ??= crypto.randomUUID();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, session }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Server unavailable (' + res.status + ')');
  return data as T;
}

export function readRoom(passcode: string) {
  return postJson<{host: boolean; submissions: Submission[]; clusters: QuestionCluster[]}>('/api/room', {passcode});
}

export function submitSignal(params: {
  passcode: string; alias: string; talkId: string; rawInput?: string; audioBase64?: string; audioMimeType?: string;
}) {
  return postJson<{submission: Submission}>('/api/submit', params);
}

export function runAggregate(params: {passcode: string; hostSteer?: string; existingClusters: QuestionCluster[]}) {
  return postJson<AggregationResult>('/api/aggregate', params);
}

export function pushClustersToSlides(params: {
  passcode: string; clusters: QuestionCluster[]; emergingThemes: AggregationResult['emergingThemes']; hasAudioWrapup?: boolean;
}) {
  return postJson<{slides: SlideItem[]}>('/api/slides', {action: 'build', ...params});
}

export function aiEditSlides(params: {passcode: string; slides: SlideItem[]; instruction: string}) {
  return postJson<{slides: SlideItem[]; summary: string; usage: UsageRecord}>('/api/slides', {action: 'ai-edit', ...params});
}

export function generateBuildBrief(params: {passcode: string; alias: string; consent: boolean}) {
  return postJson<{brief: BuildBrief}>('/api/build-pack', {action: 'brief', ...params});
}

export function generateStarterDemo(params: {passcode: string; brief: BuildBrief}) {
  return postJson<{starterDemo: StarterDemo}>('/api/build-pack', {
    action: 'starter-demo', consent: true, ...params,
  });
}

export function generateMcAudio(params: {passcode: string; script: string; voice?: string}) {
  return postJson<{
    audioBase64: string; mimeType: string; script: string; model: string; usage: UsageRecord;
  }>('/api/tts', params);
}
