import type {
  AggregationResult,
  BuildBrief,
  EventConfig,
  QuestionCluster,
  SlideItem,
  StarterDemo,
  Submission,
  UsageRecord,
} from '../types';

export interface HealthResponse {
  organizerCodeEnabled?: boolean;
  googleClientId?: string;
  liveConfigured: boolean;
  email: boolean;
  tasks: boolean;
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
export function sessionId() {
  const id = sessionStorage.getItem('lb-owner') || crypto.randomUUID();
  sessionStorage.setItem('lb-owner', id);
  return id;
}
export function restoreId(id: string) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw Error('Invalid recovery code.');
  sessionStorage.setItem('lb-owner', id);
}
export async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const session = sessionId();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, session }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Server unavailable (' + res.status + ')');
  return data as T;
}

export type RoomView = AggregationResult & {
  alias?: string;
  roomName?: string;
  host: boolean;
  submissions: Submission[];
  topics?: Record<string, string>;
  agendaCard?: import('./pages').StageState['card'];
  checks?: Pick<Submission, 'id' | 'guard' | 'talkId'>[];
  heldCount?: number;
  pending: boolean;
  closed: boolean;
  hostSteer?: string;
  original?: string;
  stage: import('./pages').StageState | null;
};

export function readRoom(passcode: string, data: Record<string, unknown> = {}) {
  return postJson<RoomView>('/api/room', { passcode, ...data });
}

export function submitSignal(params: {
  passcode: string;
  alias: string;
  talkId: string;
  kind?: string;
  rawInput?: string;
  audioBase64?: string;
  audioMimeType?: string;
}) {
  return postJson<{ submission: Submission }>('/api/submit', params);
}

export function runAggregate(params: {
  passcode: string;
  hostSteer?: string;
  existingClusters: QuestionCluster[];
}) {
  return postJson<AggregationResult>('/api/aggregate', params);
}

export function aiEditSlides(params: { passcode: string; slides: SlideItem[]; instruction: string }) {
  return postJson<{ slides: SlideItem[]; summary: string; usage: UsageRecord }>('/api/slides', {
    action: 'ai-edit',
    ...params,
  });
}

export function generateBuildBrief(params: { passcode: string; alias: string; consent: boolean }) {
  return postJson<{ brief: BuildBrief }>('/api/build-pack', { action: 'brief', ...params });
}

export function generateStarterDemo(params: { passcode: string; brief: BuildBrief }) {
  return postJson<{ starterDemo: StarterDemo }>('/api/build-pack', {
    action: 'starter-demo',
    consent: true,
    passcode: params.passcode,
    briefId: params.brief.id,
  });
}

export function generateMcAudio(params: { passcode: string; script: string; voice?: string }) {
  return postJson<{
    audioBase64: string;
    mimeType: string;
    script: string;
    model: string;
    usage: UsageRecord;
  }>('/api/tts', params);
}
