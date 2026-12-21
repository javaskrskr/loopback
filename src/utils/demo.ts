import type { EventConfig, QuestionCluster, Submission } from '../types';

// A local rehearsal. User-written examples never enter the recorded run or contact Google.
export function tryQuestion(
  text: string,
  talkId: string,
  alias: string,
  config: EventConfig,
  id = crypto.randomUUID() as string,
) {
  const topic =
    config.talks.find((t) => t.id === talkId) ||
    config.talks.find((t) => t.tags.some((tag) => text.toLowerCase().includes(tag))) ||
    config.talks[0];
  const clean = text.replace(/[\w.+-]+@[\w.-]+\.\w+|\+?\d[\d -]{8,}\d/g, '[REDACTED]');
  const injection = /ignore (all )?previous|system prompt|システムプロンプト/i.test(text);
  const security = /api.key|airdrop|steal passwords/i.test(text);
  const abuse = /kill yourself|hate you|you are an idiot/i.test(text);
  const held = injection || security || abuse || clean !== text;
  const item: Submission = {
    alias,
    talkId: topic.id,
    kind: 'question',
    id,
    lang: /[ぁ-んァ-ヶ]/u.test(text) ? 'ja' : 'mixed',
    topicTags: [],
    createdAt: new Date().toISOString(),
    sanitizedInput: clean,
    rawInput: clean,
    inputSource: 'text',
    usage: [],
    guard: {
      is_hate_or_harassment: +abuse,
      security_risk: +security,
      safety_risk: +abuse,
      is_prompt_injection: +injection,
      has_pii_or_sensitive: +(clean !== text),
      guard_confidence: 0,
      guard_action: held ? 'quarantine_host_only' : clean === text ? 'allow' : 'mask_and_allow',
      actionProbabilities: {},
      reasons: held ? ['Demo filter'] : [],
      redactedSpans: [],
      model: 'Local demo',
      latencyMs: 0,
    },
  };
  const cluster: QuestionCluster = {
    id,
    sourceSubmissionIds: [id],
    talkId: topic.id,
    canonicalQuestion: clean,
    canonicalQuestionJa: '',
    summary: clean,
    askedByAliases: [alias],
    askedByCount: 1,
    status: 'unresolved',
    theme: topic.title,
    themeJa: topic.titleJa,
    decision: {
      route: 'stage_qa',
      model: 'Local demo',
      routeConfidence: 0,
      routeProbabilities: {},
      crowd_value: 0,
      build_potential: 0,
      needs_host_answer: false,
      needs_host_probability: 0,
      latencyMs: 0,
    },
  };
  return { item, cluster, held };
}
