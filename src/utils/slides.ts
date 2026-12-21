import type { AggregationResult, EventConfig, QuestionCluster, SlideItem } from '../types.ts';

export function buildSlidesFromClusters(
  clusters: QuestionCluster[],
  emergingThemes: AggregationResult['emergingThemes'],
  cfg: EventConfig,
  hasAudioWrapup = false,
): SlideItem[] {
  const slides: SlideItem[] = [
    {
      id: 'slide-title',
      type: 'title',
      badge: 'LIVE RECAP',
      title: cfg.title,
      titleJa: cfg.titleJa,
      subtitle: cfg.tagline,
      subtitleJa: cfg.taglineJa,
      bullets: [
        `${cfg.venue} · ${cfg.date}`,
        'Anonymous JP/EN Q&A · 質問をお寄せください',
        `${clusters.length} clustered signals routed via Decisions API`,
      ],
      speakerNotes:
        'Welcome everyone! Tonight every question passes a 1-pass safety guard before hitting these live slides.',
    },
  ];

  // One stage Q&A slide per talk with stage_qa or high-value items
  for (const talk of cfg.talks) {
    const talkClusters = clusters.filter((c) => c.talkId === talk.id);
    if (talkClusters.length === 0) continue;

    const stageItems = talkClusters.filter((c) => c.decision.route === 'stage_qa');
    if (!stageItems.length) continue;
    const chosen = stageItems;

    slides.push({
      id: `slide-qa-${talk.id}`,
      type: 'qa',
      talkId: talk.id,
      badge: `${talk.badge} · STAGE Q&A`,
      title: talk.title,
      titleJa: talk.titleJa,
      subtitle: `Speaker: ${talk.speaker}`,
      bullets: chosen.map((c) => {
        const hostPart = c.hostReply ? ` → Host: ${c.hostReply}` : '';
        return `[×${c.askedByCount}] ${[c.canonicalQuestion, c.canonicalQuestionJa].filter(Boolean).join(' / ')}${hostPart}`;
      }),
      speakerNotes: chosen
        .map(
          (c) =>
            `• ${c.theme} (crowd_value ${c.decision.crowd_value}/2, build_potential ${c.decision.build_potential}/2): ${c.aiInstantAnswer || ''}`,
        )
        .join('\n'),
      sourceClusterIds: chosen.map((c) => c.id),
    });
  }

  // AI Instant Answers slide
  const instant = clusters.filter(
    (c) => c.decision.route === 'ai_instant_answer' || c.decision.route === 'speaker_followup',
  );
  if (instant.length > 0) {
    slides.push({
      id: 'slide-instant-answers',
      type: 'answers',
      hidden: true,
      badge: 'INSTANT ANSWERS',
      title: 'Quick Answers & Speaker Follow-ups',
      titleJa: '即答カード＆登壇者フォローアップ',
      subtitle: 'Answered off-stage so we save live mic time for big trade-offs.',
      bullets: instant.map(
        (c) => `${c.canonicalQuestion} → ${c.hostReply || c.aiInstantAnswer || c.summary}`,
      ),
      speakerNotes: 'Share these links and follow-ups in the event Discord / chat after the session.',
      sourceClusterIds: instant.map((c) => c.id),
    });
  }

  // Emerging Themes slide
  if (emergingThemes.length > 0) {
    slides.push({
      id: 'slide-themes',
      type: 'themes',
      badge: 'ROOM PULSE',
      title: 'Emerging Themes Tonight',
      titleJa: '今夜の会場トレンド',
      subtitle: 'Synthesized from approved anonymous notes and questions.',
      bullets: emergingThemes.slice(0, 5).map((t) => `${t.label} / ${t.labelJa} (×${t.count})`),
      speakerNotes: 'Point out cross-talk patterns connecting latency, safety, and shipping speed.',
    });
  }

  // Konshinkai topics slide
  const konshinkai = clusters.filter((c) => c.decision.route === 'konshinkai_topic');
  slides.push({
    id: 'slide-konshinkai',
    type: 'konshinkai',
    badge: 'KONSHINKAI · 懇親会',
    title: 'Networking Conversation Starters',
    titleJa: '懇親会トークテーマ',
    subtitle: cfg.konshinkaiPrompt,
    subtitleJa: cfg.konshinkaiPromptJa,
    bullets:
      konshinkai.length > 0
        ? konshinkai.map((c) =>
            [c.canonicalQuestion, c.canonicalQuestionJa, c.hostReply].filter(Boolean).join(' / '),
          )
        : [
            'What is one agent workflow you want to ship before Monday?',
            'Where do you put your safety / PII guardrails today?',
            'Fastest way you turned a prototype into a team demo?',
          ],
    speakerNotes: 'Keep this slide on the projector while drinks and snacks open!',
    sourceClusterIds: konshinkai.map((c) => c.id),
  });

  // Final Takeaway slide (with optional TTS wrap-up)
  slides.push({
    id: 'slide-takeaway',
    type: 'takeaway',
    badge: 'TAKEAWAYS · BUILD NEXT',
    title: 'Turn Tonight’s Signal Into a Weekend Demo',
    titleJa: '今夜の学びを週末デモにしよう',
    subtitle: 'Opt in on the Build Pack tab to generate your personalized starter brief.',
    bullets: [
      ...clusters
        .filter((c) => c.decision.route === 'stage_qa')
        .slice(0, 3)
        .map((c) => c.hostReply || c.aiInstantAnswer || c.summary),
      ...(!clusters.length
        ? ['Ask a question in English or Japanese.', '日本語でも英語でも質問できます。']
        : []),
    ],
    speakerNotes: 'Play the optional bilingual MC wrap-up audio clip here to close the room.',
    hasAudioWrapup,
  });

  return slides;
}
