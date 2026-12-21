import type { EventConfig, QuestionCluster, Submission } from '../types.ts';
import { cleanText } from './privacy.ts';
import type { StageCard } from './pages.ts';
import type { Frame } from './review.ts';

export function stageTopics(clusters: QuestionCluster[], config: EventConfig) {
  const byPage = new Map(config.talks.map((t, i) => [t.id, i + 1]));
  return clusters
    .filter(
      (c) =>
        byPage.has(c.talkId) &&
        c.decision.route === 'stage_qa' &&
        c.sourceSubmissionIds.length &&
        c.canonicalQuestion.trim(),
    )
    .map((c) => ({
      c,
      page: byPage.get(c.talkId)!,
      weight: Math.log2(1 + c.askedByCount) * 3 + c.decision.crowd_value + c.decision.routeConfidence,
    }))
    .sort((a, b) => b.weight - a.weight || a.page - b.page);
}
export type Topic = ReturnType<typeof stageTopics>[number];
export function response(c: QuestionCluster) {
  return cleanText(c.hostReply || c.aiInstantAnswer || 'Open question for the speaker');
}
export function japanese(s: Submission) {
  return s.lang === 'ja' || (s.lang === 'mixed' && /[ぁ-んァ-ヶ]/u.test(s.sanitizedInput));
}
export function answerFor(s: Submission, c?: QuestionCluster, ja = japanese(s)) {
  return c?.hostReply || (ja && c?.aiInstantAnswerJa) || c?.aiInstantAnswer;
}
export function followPrompt(
  s: Submission,
  c: QuestionCluster | undefined,
  config: EventConfig,
  ja = japanese(s),
) {
  const t = config.talks.find((t) => t.id === s.talkId);
  const context = t ? t.badge + ' · ' + t.title : 'Earlier session';
  if (s.guard.guard_action === 'quarantine_host_only') return '';
  if (ja)
    return cleanText(
      context +
        '\n質問：' +
        s.sanitizedInput +
        '\n' +
        (c?.learningPromptJa ||
          (c?.learningPrompt && /[ぁ-んァ-ヶ]/u.test(c.learningPrompt)
            ? c.learningPrompt
            : 'このテーマを具体例で説明して、理解を深めるための小さな実験と確認方法を提案してください。')) +
        (answerFor(s, c, ja)
          ? '\n参考（' + (c?.hostReply ? '登壇者' : 'AI') + '）：' + answerFor(s, c, ja)
          : ''),
    );
  return cleanText(
    context +
      '\nMy question: ' +
      s.sanitizedInput +
      '\n' +
      (c?.learningPrompt ||
        'Explain this concept with a concrete example. Separate slide evidence from assumptions. Give me a small experiment, expected output and one way to check my understanding.') +
      (c?.hostReply || c?.aiInstantAnswer
        ? '\nReference (' + (c.hostReply ? 'speaker' : 'AI') + '): ' + response(c)
        : ''),
  );
}
export function localCard(card: StageCard | undefined, ja: boolean) {
  return ja && card?.ja ? { ...card, ...card.ja } : card;
}

export function stageAnswer(c: QuestionCluster, ja = false) {
  if (c.hostReply) return (ja ? '登壇者（原文）' : 'Speaker') + ' · ' + cleanText(c.hostReply);
  const demo = c.decision.model === 'Local demo';
  const answer = (ja && c.aiInstantAnswerJa) || c.aiInstantAnswer;
  if (!answer) return ja ? '回答はまだありません' : 'No draft answer yet';
  const label = demo ? (ja ? '回答例' : 'Sample') : ja ? 'AI 回答' : 'AI';
  return label + (ja && !c.aiInstantAnswerJa ? ' (EN)' : '') + ' · ' + cleanText(answer);
}

export function overviewParts(bullet: string) {
  const [line, ...answer] = bullet.split('\n');
  const split = line.indexOf(' — ');
  return {
    meta: split < 0 ? '' : line.slice(0, split),
    question: split < 0 ? line : line.slice(split + 3),
    answer: answer.join('\n'),
  };
}

export function overviewFrame(
  count: number,
  rows: { page: number; question: string; label: string; askers?: number; answer?: string }[],
  ja = false,
): Frame {
  const last = String(count + 1);
  return {
    label: last,
    page: count + 1,
    sourceIds: [],
    slide: {
      id: 'live-overview',
      type: 'themes',
      badge: (ja ? '質疑応答 · ' : 'Live Q&A · ') + last + ' / ' + last,
      title: ja ? '会場の質問と回答' : 'What the room is asking',
      bullets: rows.length
        ? rows
            .slice(0, 4)
            .map((row) =>
              cleanText(
                [
                  row.label,
                  row.askers ? row.askers + (ja ? '人が質問' : ' asked') : '',
                  (ja ? 'スライド ' : 'Slide ') + row.page,
                ]
                  .filter(Boolean)
                  .join(' · ') +
                  ' — ' +
                  row.question +
                  (row.answer ? '\n' + row.answer : ''),
              ),
            )
        : [ja ? '質問が届くとここに表示されます。' : 'Questions will appear here as they come in.'],
      speakerNotes: '',
    },
  };
}
export function overview(topics: Topic[], config: EventConfig, ja = false) {
  return overviewFrame(
    config.talks.length,
    topics.map(({ c, page }) => ({
      page,
      label: (ja && c.themeJa) || c.theme,
      askers: c.askedByCount,
      question: (ja && c.canonicalQuestionJa) || c.canonicalQuestion,
      answer: stageAnswer(c, ja),
    })),
    ja,
  );
}
export function overviewCard(topics: Topic[], config: EventConfig, withDeck = true): StageCard {
  function text(ja: boolean) {
    const slide = overview(topics, config, ja).slide!;
    return {
      label: withDeck ? slide.badge : ja ? '質疑応答' : 'Live Q&A',
      title: slide.title,
      bullets: slide.bullets,
    };
  }
  return { overview: true, ...text(false), ja: text(true) };
}
export function closingFrames(topics: Topic[], config: EventConfig, details = false) {
  const frames: Frame[] = config.talks.map((_, i) => ({
    label: String(i + 1),
    page: i + 1,
    sourceIds: [],
  }));
  frames.push(overview(topics, config));
  if (!details) return frames;
  for (const { c, page } of topics)
    frames.push({
      label: 'Q' + (frames.length - config.talks.length),
      page,
      sourceIds: c.sourceSubmissionIds,
      slide: {
        id: c.id,
        type: 'qa',
        badge:
          'Closing Q&A · ' +
          config.talks[page - 1].badge +
          ' · ' +
          (c.hostReply ? 'Speaker' : c.aiInstantAnswer ? 'AI answer' : 'Discussion'),
        title: cleanText(c.canonicalQuestion),
        bullets: [response(c)],
        speakerNotes: '',
      },
    });
  return frames;
}
