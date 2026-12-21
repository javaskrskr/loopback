import { answerFor } from '../utils/live';
import { GuardDetail, Learn } from './Live';
import { useState } from 'react';
import { ArrowRight, Check, ChevronDown, Maximize, MessageCircle, X } from 'lucide-react';
import type { EventConfig, QuestionCluster, RouteLane, SlideItem, Submission } from '../types';

export const routes = {
  stage_qa: 'On stage',
  ai_instant_answer: 'AI answer',
  speaker_followup: 'Speaker follow-up',
  konshinkai_topic: 'Networking',
};
export type Edit = (ids: string[], field: 'preference' | 'route' | 'reply', value: string) => void;
export function Dest({
  value,
  change,
  ja,
}: {
  value: RouteLane;
  change: (v: string) => void;
  ja?: boolean;
}) {
  const labels = ja
    ? {
        stage_qa: '会場で回答',
        ai_instant_answer: 'AI 回答',
        speaker_followup: '登壇者に確認',
        konshinkai_topic: '懇親会',
      }
    : routes;
  return (
    <label className="destination">
      {labels[value]} <ChevronDown size={13} />
      <select aria-label="Change destination" value={value} onChange={(e) => change(e.target.value)}>
        <option value="">{ja ? '自動' : 'Automatic'}</option>
        {Object.entries(labels).map(([id, title]) => (
          <option value={id} key={id}>
            {title}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Artwork() {
  return (
    <svg viewBox="0 0 400 210" aria-hidden="true" className="art" preserveAspectRatio="xMidYMid slice">
      <rect width="400" height="210" fill="#213fe4" />
      <g transform="translate(339 108) rotate(-35) scale(.80)">
        {Array.from({ length: 22 }, (_, i) => (
          <ellipse
            key={i}
            rx={154 - i * 3.3}
            ry={65 - i * 1.55}
            transform={'rotate(' + i * 4.8 + ')'}
            stroke={i > 14 ? '#d0fc6a' : '#fff'}
            strokeWidth="1.75"
            fill="none"
          />
        ))}
      </g>
      <circle cx="339" cy="108" r="16" fill="#d0fc6a" />
    </svg>
  );
}

export function Agenda({
  config,
  talkId,
  choose,
}: {
  config: EventConfig;
  talkId: string;
  choose: (id: string) => void;
}) {
  return (
    <aside className="agenda">
      <div className="poster">
        <Artwork />
        <div>
          {new Date(config.date + 'T00:00:00').toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </div>
        <h2>{config.title}</h2>
        <div>{config.venue}</div>
      </div>
      <div className="agenda-list">
        <h3>
          Talks <span lang="ja">プログラム</span>
        </h3>
        {config.talks.map((t, i) => (
          <button key={t.id} aria-pressed={talkId === t.id} onClick={() => choose(t.id)}>
            <span className="number">{String(i + 1).padStart(2, '0')}</span>
            <span>
              {t.title}
              <small>{t.speaker}</small>
            </span>
            {talkId === t.id && <Check size={16} />}
          </button>
        ))}
      </div>
    </aside>
  );
}

export function Questions({
  ja,
  jump,
  items,
  clusters,
  config,
  highlight,
  edit,
}: {
  jump?: (id: string) => void;
  ja: boolean;
  items: Submission[];
  clusters: QuestionCluster[];
  config: EventConfig;
  highlight?: string;
  edit: Edit;
}) {
  return (
    <section className="mine">
      <h2>
        {ja ? 'あなたの質問' : 'Your questions'} <span className="count">{items.length}</span>
      </h2>
      {!items.length && (
        <p className="quiet">
          {ja ? '回答が届くとここに表示されます。' : 'You’ll see replies here as they come in.'}
        </p>
      )}
      {items.map((s) => {
        const c = clusters.find((c) => c.sourceSubmissionIds.includes(s.id));
        const answer = answerFor(s, c, ja);
        return (
          <article key={s.id} className={highlight === s.id ? 'recent' : ''}>
            <div className="between">
              <small>
                {jump && config.talks.some((t) => t.id === s.talkId) ? (
                  <button className="link" onClick={() => jump(s.talkId)}>
                    {config.talks.find((t) => t.id === s.talkId)?.badge} ·{' '}
                    {config.talks.find((t) => t.id === s.talkId)?.title}
                  </button>
                ) : (
                  config.talks.find((t) => t.id === s.talkId)?.badge || 'Earlier session'
                )}{' '}
                {s.guard.guard_action === 'mask_and_allow' && ' · Details hidden'}
              </small>
              {c ? (
                <Dest ja={ja} value={c.decision.route} change={(v) => edit([s.id], 'preference', v)} />
              ) : (
                <small>{ja ? '集計中…' : 'Grouping…'}</small>
              )}
            </div>
            <p>{s.sanitizedInput}</p>
            <GuardDetail ja={ja} guard={s.guard} />
            <Learn item={s} ja={ja} cluster={c} config={config} />
            {answer && c && (
              <details open={highlight === s.id}>
                <summary>
                  <MessageCircle size={14} />{' '}
                  {c.hostReply
                    ? ja
                      ? '登壇者の回答（原文）'
                      : 'Host reply'
                    : c.decision.model === 'Local demo'
                      ? ja
                        ? '回答例'
                        : 'Sample answer'
                      : ja
                        ? 'AI 回答'
                        : 'AI answer'}{' '}
                  <ChevronDown size={14} />
                </summary>
                <p lang={!c.hostReply && ja && c.aiInstantAnswerJa ? 'ja' : undefined}>{answer}</p>
              </details>
            )}
          </article>
        );
      })}
    </section>
  );
}

export function Stage({ slides, editDeck }: { slides: SlideItem[]; editDeck: () => void }) {
  const [full, setFull] = useState(false);
  const [page, setPage] = useState(0);
  const visible = slides.filter(
    (s) => !s.hidden && ['qa', 'answers', 'themes', 'konshinkai', 'takeaway', 'custom'].includes(s.type),
  );
  const idx = Math.min(page, Math.max(0, visible.length - 1));
  const slide = visible[idx];
  const active = slide?.bullets || [];
  return (
    <aside className="projection">
      <div className="between">
        <h3>Stage screen</h3>
        <button className="link" onClick={editDeck}>
          Edit slides <ArrowRight size={15} />
        </button>
      </div>
      <div
        className={full ? 'project presenting' : 'project'}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setFull(false);
          if (e.key === 'ArrowRight') setPage(Math.max(0, Math.min(visible.length - 1, idx + 1)));
          if (e.key === 'ArrowLeft') setPage(Math.max(0, idx - 1));
        }}
      >
        <div className="screen">
          <small>{slide?.badge || 'LIVE Q&A'}</small>
          <h3>{slide?.title || 'Waiting for questions'}</h3>
          <span>{slide?.titleJa}</span>
          {active.map((b, i) => (
            <p key={i}>{b}</p>
          ))}
        </div>
        <div className="between player">
          {visible.length > 0 ? (
            <div className="row">
              <button aria-label="Previous" disabled={!idx} onClick={() => setPage(idx - 1)}>
                ←
              </button>
              <small>
                {idx + 1} / {visible.length}
              </small>
              <button
                aria-label="Next"
                disabled={idx >= visible.length - 1}
                onClick={() => setPage(idx + 1)}
              >
                →
              </button>
            </div>
          ) : (
            <span />
          )}
          <button onClick={() => setFull(!full)}>
            {full ? <X size={15} /> : <Maximize size={15} />}
            {full ? 'Exit' : 'Present'}
          </button>
        </div>
      </div>
    </aside>
  );
}
