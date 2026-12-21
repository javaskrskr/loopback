import { cleanText, cleanFields } from './privacy.ts';
import type { QuestionCluster, SlideItem, EventConfig, Submission } from '../types.ts';
import { pageId, numberOf, type PageEdits, type Source } from './pages.ts';

export const placements = {
  after: 'Insert after',
  pair: 'Q&A + explanation',
  overlay: 'Place on slide',
  appendix: 'Appendix',
  takeaway: 'Takeaway',
  network: 'Networking',
  update: 'Update Q&A',
};
export type Placement = keyof typeof placements;
export type PickItem = {
  authored?: SlideItem;
  id: string;
  ids: string[];
  origin: string;
  page: number;
  question: string;
  answer: string;
  label: string;
  selected: boolean;
  placement: Placement;
  detail: string;
  lock?: boolean;
};
export type Revision = {
  version: number;
  source: Source;
  items: PickItem[];
  edits: PageEdits;
  createdAt: string;
};
export type Frame = { label: string; page: number; slide?: SlideItem; sourceIds: string[] };
export function insertSlide(slide: SlideItem, page: number, origin: string): PickItem {
  const id = 'insert-' + crypto.randomUUID();
  return {
    authored: { ...slide, id, hidden: false, sourceClusterIds: undefined },
    id,
    ids: [],
    origin,
    page,
    question: slide.title || 'New slide',
    answer: slide.bullets.join('\n'),
    label: slide.badge,
    selected: true,
    placement: 'after',
    detail: '',
    lock: true,
  };
}
export const itemKey = (ids: string[]) => [...ids].sort().join('+');
export function candidates(
  clusters: QuestionCluster[],
  cfg: EventConfig,
  source: Source,
  prior: PickItem[] = [],
) {
  const rows = prior.map((r) => {
    const replacement =
      !r.authored &&
      clusters.find(
        (c) =>
          c.talkId === r.origin &&
          c.sourceSubmissionIds[0]?.startsWith('sample-') &&
          c.canonicalQuestion === r.question,
      );
    return replacement
      ? { ...r, ids: replacement.sourceSubmissionIds, id: itemKey(replacement.sourceSubmissionIds) }
      : { ...r };
  });
  const used = new Set(rows.flatMap((i) => i.ids));
  for (const c of clusters) {
    const page =
      source.key === 'agenda'
        ? cfg.talks.findIndex((t) => t.id === c.talkId) + 1
        : numberOf(c.talkId, source);
    const ids = c.sourceSubmissionIds.filter((i) => !used.has(i));
    if (!page || !ids.length) continue;
    ids.forEach((id) => used.add(id));
    rows.push({
      id: itemKey(ids),
      ids,
      origin: c.talkId,
      page,
      question: c.canonicalQuestion,
      answer: c.hostReply || '',
      label: c.theme,
      detail: '',
      selected:
        !prior.length &&
        c.decision.route === 'stage_qa' &&
        (c.decision.model === 'Local demo' || c.decision.routeConfidence >= 0.55 || !!c.hostReply),
      placement: c.decision.route === 'konshinkai_topic' ? 'network' : 'after',
    });
  }
  return rows;
}
export function splitItem(item: PickItem, submissions: Submission[]): PickItem[] {
  return item.ids.map((id) => ({
    ...item,
    id,
    ids: [id],
    question: submissions.find((s) => s.id === id)?.sanitizedInput || item.question,
    lock: true,
  }));
}
export function mergeItems(first: PickItem, second: PickItem) {
  if (first.origin !== second.origin) throw Error('Only questions from the same source can be merged.');
  const ids = [...first.ids, ...second.ids];
  return {
    ...first,
    ids,
    id: itemKey(ids),
    question: [first.question, second.question].join(' / '),
    answer: [first.answer, second.answer].filter(Boolean).join(' · '),
    lock: true,
  };
}
export function makeTimeline(source: Source, items: PickItem[], edits: PageEdits, config: EventConfig) {
  const frames: Frame[] = [];
  const layers: PageEdits = Object.fromEntries(
    Object.entries(edits).map(([p, list]) => [p, list.map((l) => ({ ...l, text: cleanText(l.text) }))]),
  );
  const selected = items
    .filter((r) => r.selected)
    .map((r) => ({
      ...r,
      question: cleanText(r.question),
      label: cleanText(r.label),
      answer: cleanText(r.answer),
      detail: cleanText(r.detail),
    }));
  const ending = ['appendix', 'network', 'takeaway'];
  function card(
    r: PickItem,
    label: string,
    heading: string,
    lines: string[],
    kind: SlideItem['type'] = 'qa',
  ): Frame {
    return {
      page: r.page,
      label,
      sourceIds: r.ids,
      slide: {
        id: 'card-' + r.id + '-' + label,
        type: kind,
        badge: label + ' · ' + heading,
        talkId: r.origin,
        title: r.question,
        bullets: lines.filter(Boolean),
        speakerNotes: '',
      },
    };
  }
  for (let n = 1; n <= source.count; n++) {
    const original: Frame = { label: String(n), page: n, sourceIds: [] };
    if (source.key === 'agenda') {
      const t = config.talks[n - 1];
      original.slide = {
        id: 'base-' + n,
        type: 'title',
        badge: t.badge,
        title: t.title,
        titleJa: t.titleJa,
        bullets: [t.speaker, t.summary],
        speakerNotes: '',
      };
    }
    frames.push(original);
    let count = 0;
    const suffix = () => String(n) + (count < 26 ? String.fromCharCode(65 + count++) : '.' + ++count);
    let group: Frame | undefined;
    for (const r of selected.filter((i) => i.page === n && !ending.includes(i.placement))) {
      if (r.authored) {
        const label = suffix();
        frames.push({
          page: n,
          label,
          sourceIds: [],
          slide: {
            ...cleanFields(r.authored),
            id: r.id,
            title: r.question,
            badge: r.label,
            bullets: r.answer.split('\n'),
            speakerNotes: '',
          },
        });
        continue;
      }
      const answer = r.answer || 'Open question · 回答待ち';
      if (
        r.placement === 'overlay' &&
        !original.slide &&
        r.question.length + r.answer.length <= 195 &&
        (layers[n]?.length || 0) < Math.min(15, (edits[n]?.length || 0) + 3)
      ) {
        const existing = layers[n] || [];
        const authored = edits[n]?.length || 0;
        layers[n] = [
          ...existing,
          {
            text: [r.question, r.answer].filter(Boolean).join(' — '),
            size: 4,
            x: 4,
            y: 70 - 24 * (existing.length - authored),
            width: 92,
            color: 'blue',
          },
        ];
        original.sourceIds.push(...r.ids);
      } else if (r.placement === 'update' && group?.slide) {
        group.slide.bullets.push(r.question + ' — ' + answer);
        group.sourceIds.push(...r.ids);
      } else {
        group = card(r, suffix(), 'Audience Q&A', [answer]);
        frames.push(group);
        if (r.placement === 'pair') {
          const extra = card(r, suffix(), 'Explanation', [r.detail || answer], 'answers');
          extra.slide!.title = r.label || 'A closer look';
          frames.push(extra);
        }
      }
    }
  }
  for (const kind of ending)
    for (const r of selected.filter((i) => i.placement === kind)) {
      frames.push(
        card(
          r,
          String(frames.length + 1),
          r.placement === 'appendix' ? 'Closing Q&A · Slide ' + r.page : placements[r.placement],
          [r.answer, r.detail],
          kind === 'network' ? 'konshinkai' : kind === 'takeaway' ? 'takeaway' : 'qa',
        ),
      );
    }
  return { frames, layers };
}
export function validateReview(
  items: PickItem[],
  source: Source,
  approved: Submission[],
  config: EventConfig,
) {
  if (
    !Array.isArray(items) ||
    items.length > 200 ||
    !source ||
    !Number.isInteger(source.count) ||
    source.count < 1 ||
    source.count > 200
  )
    return false;
  const seen = new Set<string>();
  return items.every((r) => {
    if (
      !r ||
      !Array.isArray(r.ids) ||
      r.ids.length > 200 ||
      !r.ids.every((id) => typeof id === 'string') ||
      !Object.hasOwn(placements, r.placement) ||
      typeof r.selected !== 'boolean' ||
      !Number.isInteger(r.page) ||
      r.page < 1 ||
      r.page > source.count ||
      !['question', 'answer', 'detail', 'label'].every(
        (k) => typeof (r as any)[k] === 'string' && (r as any)[k].length <= 3000,
      ) ||
      !r.question.trim()
    )
      return false;
    if (
      source.key === 'agenda'
        ? !config.talks.some((t) => t.id === r.origin)
        : !numberOf(r.origin, source)
    )
      return false;
    if (r.authored) {
      const s = r.authored;
      if (
        !/^insert-[a-f0-9-]{36}$/.test(r.id) ||
        seen.has(r.id) ||
        r.ids.length ||
        !r.lock ||
        r.placement !== 'after' ||
        s.hidden ||
        s.id !== r.id ||
        !['title', 'qa', 'themes', 'answers', 'konshinkai', 'custom', 'takeaway'].includes(s.type) ||
        ![s.title, s.titleJa, s.subtitle, s.subtitleJa, s.badge, s.speakerNotes].every(
          (v) => v === undefined || (typeof v === 'string' && v.length <= 3000),
        ) ||
        !Array.isArray(s.bullets) ||
        !s.bullets.every((v) => typeof v === 'string')
      )
        return false;
      seen.add(r.id);
      return true;
    }
    if (!r.ids.length || r.id !== itemKey(r.ids)) return false;
    return r.ids.every((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return approved.some(
        (s) =>
          s.id === id &&
          s.talkId === r.origin &&
          ['allow', 'mask_and_allow'].includes(s.guard.guard_action),
      );
    });
  });
}
export function digest(clusters: QuestionCluster[], config: EventConfig) {
  const todo = clusters
    .filter(
      (c) =>
        !c.hostReply &&
        c.decision.route !== 'ai_instant_answer' &&
        c.decision.route !== 'konshinkai_topic',
    )
    .sort((a, b) => b.askedByCount - a.askedByCount);
  const network = clusters.filter((c) => c.decision.route === 'konshinkai_topic');
  const keyPoints = clusters.filter((c) => c.hostReply && c.decision.route === 'stage_qa');
  const section = (name: string, group: QuestionCluster[]) =>
    '## ' +
    name +
    '\n\n' +
    (group
      .map(
        (c) =>
          '- ' +
          (config.talks.find((t) => t.id === c.talkId)?.badge || 'Earlier talk') +
          ' · ' +
          (group === keyPoints ? c.hostReply : c.canonicalQuestion) +
          ' (×' +
          c.askedByCount +
          ')',
      )
      .join('\n') || 'No items');
  return cleanText(
    [
      '# Private event digest',
      section('Speaker follow-up', todo),
      section('Networking', network),
      section('Host takeaways', keyPoints),
      ...config.talks.map((t) => {
        const rows = clusters
          .filter((c) => c.talkId === t.id)
          .sort((a, b) => b.askedByCount - a.askedByCount);
        return rows.length
          ? '## ' +
              t.badge +
              ' · ' +
              t.title +
              (/^(pdf|audio)-/.test(t.id) ? ' · ' + t.id.split('-')[1].slice(-4) : '') +
              '\n\n' +
              rows
                .map(
                  (c) =>
                    '- ' +
                    c.canonicalQuestion +
                    ' (×' +
                    c.askedByCount +
                    ', ' +
                    c.decision.route +
                    ')\n  ' +
                    (c.hostReply
                      ? 'Host · ' + c.hostReply
                      : c.decision.route === 'ai_instant_answer' && c.aiInstantAnswer
                        ? 'AI · ' + c.aiInstantAnswer
                        : 'Awaiting follow-up'),
                )
                .join('\n')
          : '';
      }),
    ]
      .filter(Boolean)
      .join('\n\n'),
  ).replaceAll('<', '&lt;');
}
export function reviewSlides(rows: PickItem[]): SlideItem[] {
  return rows.map((r) => ({
    id: r.id,
    type: 'qa',
    badge: 'Source ' + r.page,
    title: r.question,
    talkId: r.origin,
    subtitle: r.label,
    bullets: [r.answer, r.detail],
    speakerNotes: '',
  }));
}
export function applySuggestions(rows: PickItem[], slides: SlideItem[]) {
  return rows.map((r) => {
    const s = slides.find((s) => s.id === r.id);
    if (!s || r.lock || !r.selected) return r;
    return {
      ...r,
      question: s.title || r.question,
      label: s.subtitle || r.label,
      answer:
        r.answer && !r.answer.startsWith('AI draft · ')
          ? r.answer
          : s.bullets[0]
            ? 'AI draft · ' + s.bullets[0]
            : r.answer,
      detail: s.bullets.slice(1).join(' ') || r.detail,
    };
  });
}

// Replace only untouched generated slides. Retain the host's order, deletions and new slides.
export function mergeAutomatic(base: SlideItem[], current: SlideItem[], incoming: SlideItem[]) {
  const previous = new Map(base.map((s) => [s.id, s]));
  const updates = new Map(incoming.map((s) => [s.id, s]));
  const retained = current.flatMap((s) => {
    const original = previous.get(s.id);
    if (!original || JSON.stringify(s) !== JSON.stringify(original)) return [s];
    return updates.has(s.id) ? [updates.get(s.id)!] : [];
  });
  const additions = incoming.filter((s) => !previous.has(s.id) && !current.some((c) => c.id === s.id));
  if (JSON.stringify(base) === JSON.stringify(current)) return incoming;
  const end = retained.findIndex((s) => s.type === 'konshinkai' || s.type === 'takeaway');
  retained.splice(end < 0 ? retained.length : end, 0, ...additions);
  return retained;
}
