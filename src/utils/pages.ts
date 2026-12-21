import type { EventConfig } from '../types.ts';

// Public topic labels and original rehearsal prompts. No document text or file IDs.
export const audioTopics = [
  'AI audio overview',
  'Speaker introduction',
  'Audio model choices',
  'Japanese audio workflows',
  'Live translation demo',
  'Understanding audio',
  'Accents and noisy speech',
  'Streaming vs. batch transcripts',
  'Spoken corrections',
  'Decisions API',
  'Decision inputs and scores',
  'Sound classification',
  'Generating speech',
  'Choosing a TTS model',
  'Speech demo',
  'Pronunciation tests',
  'Speech in AI Studio',
  'Realtime conversations',
  'Live audio translation',
  'Speech quality',
  'Voice preferences',
  'Audio costs',
  'Live tools and state',
  'Live in AI Studio',
  'Live API examples',
  'Developer tools',
  'Making music',
  'Music generation',
  'Clips vs. songs',
  'Interactive jukebox',
  'Closing questions',
];
export const examples: Record<number, string> = {
  1: 'Which audio model would you start with for a bilingual meetup?',
  3: 'When would you choose a dedicated transcription model over a live agent?',
  5: '日英のライブ翻訳で、話者が途中で言語を変えたらどうなりますか？',
  8: 'When is a streaming transcript stable enough to show as subtitles?',
  9: 'How do you keep the final order correct when someone changes their mind mid-sentence?',
  10: 'How would you use the Decisions API to route a spoken audience question?',
  11: 'What should the app do when two routes get almost the same score?',
  12: '動物の声と背景の音をどう区別しますか？',
  14: 'How would you compare voice quality and latency between the two TTS options?',
  16: 'How do you test pronunciation of Japanese names in English sentences?',
  17: 'AI Studio で読み上げの速さを調整できますか？',
  19: 'Can a listener interrupt a translation while the speaker is still talking?',
  23: 'If a user interrupts a tool call, how does the agent keep track of what already happened?',
  24: 'How do I try a two-way voice conversation in AI Studio?',
  29: 'Would you use a short clip or a full track for a looping intro?',
  30: 'How can multiple listeners steer the jukebox without abrupt changes?',
};
export type Layer = {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
  color: 'dark' | 'light' | 'blue';
};
export type PageEdits = Record<number, Layer[]>;
export type Source = { key: string; count: number; slot?: string };
export type CardText = { label: string; title: string; bullets: string[] };
export type StageCard = CardText & { overview?: boolean; deadline?: number; ja?: CardText };
export type StageState = Source & {
  card?: StageCard;
  url: string;
  page: number;
  edits: PageEdits;
};
export function driveId(url: string) {
  return (
    /^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{15,100})(?:[/?#]|$)/.exec(url)?.[1] || ''
  );
}
export const pageId = (s: Source, p: number) => s.key + '-' + p;
export function numberOf(id: string, source: Source) {
  const n = Number(id.slice(source.key.length + 1));
  return Number.isInteger(n) && n >= 1 && n <= source.count && id === pageId(source, n) ? n : 0;
}
export function pageConfig(base: EventConfig, s: Source) {
  const audio = s.key.startsWith('audio-');
  const talk = base.talks.find((t) => t.id === s.slot);
  const title = talk?.title || (audio ? 'AI audio' : 'Presentation');
  return {
    ...base,
    title,
    titleJa: audio ? 'AI オーディオ' : 'プレゼンテーション',
    tagline: 'Audience Q&A',
    taglineJa: '質問',
    talks: Array.from({ length: s.count }, (_, i) => {
      const badge = 'Slide ' + (i + 1);
      const topic = audio ? audioTopics[i] : badge;
      return {
        id: pageId(s, i + 1),
        badge,
        title: topic,
        titleJa: '',
        speaker: talk?.speaker || title,
        summary: topic,
        summaryJa: '',
        tags: [],
      };
    }),
  };
}
export function submissionConfig(base: EventConfig, ids: string[]) {
  const talks = new Map<string, EventConfig['talks'][number]>();
  for (const id of new Set(ids)) {
    const match = /^((audio|pdf)-[a-f0-9]{16})-([1-9]\d{0,2})$/.exec(id);
    if (match && +match[3] <= 200) {
      const t = pageConfig(base, { key: match[1], count: +match[3] }).talks.at(-1)!;
      if (t.title) talks.set(id, t);
    }
  }
  if (!talks.size) return base;
  const legacy = base.talks.filter((t) => ids.includes(t.id));
  return {
    ...base,
    title: legacy.length ? base.title : [...talks.values()][0].speaker,
    talks: [...legacy, ...talks.values()],
  };
}
