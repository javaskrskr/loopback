export interface TalkConfig {
  id: string;
  badge: string;
  speaker: string;
  title: string;
  titleJa: string;
  summary: string;
  summaryJa: string;
  tags: string[];
}

export interface EventConfig {
  eventId: string;
  title: string;
  titleJa: string;
  tagline: string;
  taglineJa: string;
  date: string;
  venue: string;
  passcode: string;
  languages: string[];
  defaultTone: string;
  konshinkaiPrompt: string;
  konshinkaiPromptJa: string;
  talks: TalkConfig[];
  demoAliases: string[];
}

export type GuardAction = 'allow' | 'mask_and_allow' | 'quarantine_host_only';
export type SubmissionKind = 'question' | 'note' | 'idea';
export type RouteLane = 'stage_qa' | 'ai_instant_answer' | 'speaker_followup' | 'konshinkai_topic';

export interface GuardResult {
  security_risk?:number;
  safety_risk?:number;
  is_hate_or_harassment: number;
  has_pii_or_sensitive: number;
  is_prompt_injection: number;
  guard_action: GuardAction;
  guard_confidence: number;
  actionProbabilities: Record<string, number>;
  reasons: string[];
  redactedSpans: string[];
  model: string;
  latencyMs: number;
}

export interface UsageRecord {
  stage: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  estimatedUsd: number;
  latencyMs: number;
}

export interface Submission {
  id: string;
  alias: string;
  talkId: string;
  lang: 'en' | 'ja' | 'mixed';
  kind: SubmissionKind;
  topicTags: string[];
  rawInput: string;
  sanitizedInput: string;
  inputSource: 'text' | 'audio';
  transcript?: string;
  guard: GuardResult;
  createdAt: string;
  usage: UsageRecord[];
}

export interface ClusterDecision {
  route: RouteLane;
  routeConfidence: number;
  routeProbabilities: Record<string, number>;
  crowd_value: number; // 0-2 score
  build_potential: number; // 0-2 score
  needs_host_answer: boolean;
  needs_host_probability: number;
  model: string;
  latencyMs: number;
}

export interface QuestionCluster {
  id: string;
  talkId: string;
  theme: string;
  themeJa: string;
  canonicalQuestion: string;
  canonicalQuestionJa: string;
  summary: string;
  askedByAliases: string[];
  askedByCount: number;
  sourceSubmissionIds: string[];
  status: 'unresolved' | 'answered';
  learningPrompt?:string;
  learningPromptJa?:string;
  aiInstantAnswer?: string;
  aiInstantAnswerJa?: string;
  hostReply?: string;
  decision: ClusterDecision;
  pushedToSlides?: boolean;
}

export interface AggregationResult {
  clusters: QuestionCluster[];
  emergingThemes: Array<{
    label: string;
    labelJa: string;
    count: number;
    talkId: string;
  }>;
  usage: UsageRecord[];
  updatedAt: string;
}

export type SlideType = 'title' | 'qa' | 'answers' | 'themes' | 'konshinkai' | 'takeaway' | 'custom';

export interface SlideItem {
  id: string;
  type: SlideType;
  talkId?: string;
  badge: string;
  title: string;
  subtitle?: string;
  titleJa?: string;
  subtitleJa?: string;
  bullets: string[];
  speakerNotes: string;
  hidden?: boolean;
  sourceClusterIds?: string[];
  hasAudioWrapup?: boolean;
}

export interface DeckState {
  slides: SlideItem[];
  lastAiInstruction?: string;
  updatedAt: string;
  revision: number;
}

export interface StarterDemo {
  id: string;
  alias: string;
  title: string;
  description: string;
  filename: string;
  code: string;
  readme: string;
  securityNote: string;
  createdAt: string;
  usage: UsageRecord;
}

export interface BuildBrief {
  sources?: { id: string; talkId: string; question: string; reply: string; ai: string }[];
  previous?: BuildBrief[];
  id: string;
  alias: string;
  consentedAt: string;
  headline: string;
  headlineJa: string;
  nextStepSummary: string;
  recommendedProject: {
    name: string;
    goal: string;
    architectureNote: string;
    estimatedCreditUse: string;
    firstMilestone: string;
  };
  linkedTalks: string[];
  keyTakeaways: string[];
  copyPrompt: string;
  emailSubject: string;
  emailHtml: string;
  starterDemo?: StarterDemo;
  usage: UsageRecord;
}

export interface SnapshotMetrics {
  totalSubmissions: number;
  allowedCount: number;
  maskedCount: number;
  quarantinedCount: number;
  clusterCount: number;
  slideCount: number;
  briefCount: number;
  starterDemoCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalThoughtTokens: number;
  totalEstimatedUsd: number;
  avgGuardLatencyMs: number;
  totalPipelineLatencyMs: number;
  modelsUsed: string[];
  runDate: string;
  ttsAvailable: boolean;
}

export interface DemoSnapshot {
  eventConfig: EventConfig;
  submissions: Submission[];
  aggregation: AggregationResult;
  hostSteer: string;
  deck: DeckState;
  briefs: BuildBrief[];
  mcAudio?: {
    mimeType: string;
    dataUrl?: string;
    publicUrl?: string;
    script: string;
    durationNote?: string;
    model: string;
  };
  metrics: SnapshotMetrics;
  usageLog: UsageRecord[];
}
