import { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ExternalLink,
  Maximize,
  MessageCircle,
  Settings2,
  X,
} from 'lucide-react';
import type { EventConfig, QuestionCluster, RouteLane, SlideItem, Submission } from '../types';

export const routes = {
  stage_qa: 'On stage',
  ai_instant_answer: 'AI answer',
  speaker_followup: 'Speaker follow-up',
  konshinkai_topic: 'Networking',
};
export type Edit = (ids: string[], field: 'preference' | 'route' | 'reply', value: string) => void;
export function Dest({ value, change }: { value: RouteLane; change: (v: string) => void }) {
  return (
    <label className="destination">
      {routes[value]} <ChevronDown size={13} />
      <select aria-label="Change destination" value={value} onChange={(e) => change(e.target.value)}>
        <option value="">Automatic</option>
        {Object.entries(routes).map(([id, title]) => (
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
  items,
  clusters,
  config,
  highlight,
  edit,
}: {
  items: Submission[];
  clusters: QuestionCluster[];
  config: EventConfig;
  highlight?: string;
  edit: Edit;
}) {
  return (
    <section className="mine">
      <h2>
        Your questions <span className="count">{items.length}</span>
      </h2>
      {!items.length && <p className="quiet">You’ll see replies here as they come in.</p>}
      {items.map((s) => {
        const c = clusters.find((c) => c.sourceSubmissionIds.includes(s.id));
        const answer = c?.hostReply || (c?.decision.route === 'ai_instant_answer' && c.aiInstantAnswer);
        return (
          <article key={s.id} className={highlight === s.id ? 'recent' : ''}>
            <div className="between">
              <small>
                {config.talks.find((t) => t.id === s.talkId)?.badge}{' '}
                {s.guard.guard_action === 'mask_and_allow' && ' · Details hidden'}
              </small>
              {c ? (
                <Dest value={c.decision.route} change={(v) => edit([s.id], 'preference', v)} />
              ) : (
                <small>Grouping…</small>
              )}
            </div>
            <p>{s.sanitizedInput}</p>
            {answer && (
              <details open={highlight === s.id}>
                <summary>
                  <MessageCircle size={14} /> {c.hostReply ? 'Host reply' : 'AI answer'}{' '}
                  <ChevronDown size={14} />
                </summary>
                <p>{answer}</p>
              </details>
            )}
          </article>
        );
      })}
    </section>
  );
}

function previewUrl(link: string) {
  const match = link.match(/^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)(?:\/|$)/);
  return match ? 'https://drive.google.com/file/d/' + match[1] + '/preview' : '';
}

export function Stage({
  slides,
  original,
  changeOriginal,
  editDeck,
}: {
  slides: SlideItem[];
  original: string;
  changeOriginal: (link: string) => void;
  editDeck: () => void;
}) {
  const [full, setFull] = useState(false);
  const [page, setPage] = useState(0);
  const [showDeck, setShowDeck] = useState(true);
  const [link, setLink] = useState('');
  const src = previewUrl(original);
  const visible = slides.filter(
    (s) => !s.hidden && ['qa', 'answers', 'themes', 'konshinkai', 'takeaway', 'custom'].includes(s.type),
  );
  const idx = Math.min(page, Math.max(0, visible.length - 1));
  const slide = visible[idx];
  const display = Boolean(src && showDeck);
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
        {src && (
          <div className="project-tabs">
            <button aria-pressed={display} onClick={() => setShowDeck(true)}>
              Original slides
            </button>
            <button aria-pressed={!display} onClick={() => setShowDeck(false)}>
              Live Q&A
            </button>
            <a href={original} target="_blank" rel="noreferrer" aria-label="Open PDF in Drive">
              <ExternalLink size={15} />
            </a>
          </div>
        )}
        {src && <iframe title="Original talk slides" hidden={!display} allowFullScreen src={src} />}
        {!display && (
          <div className="screen">
            <small>{slide?.badge || 'LIVE Q&A'}</small>
            <h3>{slide?.title || 'Waiting for questions'}</h3>
            <span>{slide?.titleJa}</span>
            {active.map((b, i) => (
              <p key={i}>{b}</p>
            ))}
          </div>
        )}
        <div className="between player">
          {!display && visible.length > 0 ? (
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
      <details className="settings">
        <summary>
          <Settings2 size={15} /> {src ? 'Change original slides' : 'Connect a Google Drive PDF'}
        </summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            changeOriginal(link.trim());
            setShowDeck(true);
            setLink('');
          }}
        >
          <input
            className="input"
            type="url"
            aria-label="Google Drive PDF link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="Paste Drive link"
          />
          <button className="btn" disabled={!previewUrl(link)}>
            Connect
          </button>
          {src && (
            <button type="button" className="btn" onClick={() => changeOriginal('')}>
              Disconnect
            </button>
          )}
        </form>
        <small>Only this browser uses the link. Q&A stays separate from the PDF.</small>
      </details>
    </aside>
  );
}
