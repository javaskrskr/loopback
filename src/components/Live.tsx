import { OverviewGrid } from './OverviewGrid';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, Maximize, X } from 'lucide-react';
import type { EventConfig, GuardResult, QuestionCluster, Submission } from '../types';
import {
  stageTopics,
  stageAnswer,
  followPrompt,
  closingFrames,
  overviewCard,
  localCard,
  japanese,
  type Topic,
} from '../utils/live';
import { downloadBlob } from '../utils/exporters';
import { digest } from '../utils/review';
import { submissionConfig, type PageEdits, type StageState, numberOf } from '../utils/pages';
import { renderPage, type Deck } from '../utils/pdf';
import type { Note } from './Audience';

export function GuardDetail({ guard: g, ja }: { guard: GuardResult; ja?: boolean }) {
  return (
    <details className="guard">
      <summary>
        {g.guard_action === 'allow'
          ? ja
            ? '確認済み'
            : 'Checked'
          : g.guard_action === 'mask_and_allow'
            ? ja
              ? '伏せ字処理済み'
              : 'Masked'
            : ja
              ? '非公開'
              : 'Kept private'}{' '}
        · {ja ? '安全性レポート' : 'Safety report'}
      </summary>
      <div>
        {Object.entries({
          PII: g.has_pii_or_sensitive,
          Harassment: g.is_hate_or_harassment,
          Injection: g.is_prompt_injection,
          Security: g.security_risk,
          Safety: g.safety_risk,
        }).map(([key, n]) => (
          <div className="score" key={key}>
            <span>{key}</span>
            <meter min={0} max={1} value={n || 0} />
            <span>{n == null ? 'N/A' : Math.round(n * 100) + '%'}</span>
          </div>
        ))}
      </div>
      <small>
        Risk estimates · {g.model} · {g.latencyMs} ms. N/A means unmeasured.
      </small>
    </details>
  );
}
export function Learn({
  item,
  ja = japanese(item),
  cluster,
  config,
}: {
  item: Submission;
  ja?: boolean;
  cluster?: QuestionCluster;
  config: EventConfig;
}) {
  const [label, set] = useState('');
  const prompt = followPrompt(item, cluster, config, ja);
  if (!prompt) return null;
  return (
    <details className="learn">
      <summary>{ja ? 'この質問を深掘りする' : 'Explore this question'}</summary>
      <p>{prompt}</p>
      <div className="row">
        <button
          className="btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(prompt);
              set(ja ? 'コピーしました' : 'Copied');
            } catch {
              set(ja ? '上のテキストを選択してください' : 'Select the text above');
            }
          }}
        >
          {label || (ja ? 'プロンプトをコピー' : 'Copy prompt')}
        </button>
        <a href="https://gemini.google.com/app" target="_blank" rel="noreferrer">
          Gemini ↗
        </a>
        <a href="https://antigravity.google/" target="_blank" rel="noreferrer">
          Antigravity ↗
        </a>
      </div>
      <small>
        {ja
          ? '使いたいツールに貼り付けてください。自動送信はされません。'
          : 'Paste the prompt in your chosen tool. Nothing is sent automatically.'}
      </small>
    </details>
  );
}
export function PersonalPDF({
  deck,
  notes,
  ja,
  card,
}: {
  deck: Deck;
  notes: Note[];
  ja: boolean;
  card?: StageState['card'];
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      const el = menu.current;
      if (el?.open && !el.contains(event.target as Node)) el.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);
  const [last, remember] = useState<StageState['card']>();
  useEffect(() => {
    if (card?.overview) remember(card);
  }, [card]);
  const shared = localCard(card?.overview ? card : last, ja);
  const [msg, set] = useState('');
  const mine = notes.filter((n) => numberOf(n.talkId, deck));
  async function download(include: boolean, withOverview = false) {
    set('Preparing…');
    try {
      const { PDFDocument } = await import('pdf-lib');
      const pdf = await PDFDocument.load(deck.bytes.slice());
      if (shared && withOverview) {
        const { generatedCanvas } = await import('../utils/enhanced');
        const canvas = generatedCanvas({
          label: String(deck.count + 1),
          page: deck.count + 1,
          sourceIds: [],
          slide: {
            type: 'themes',
            id: 'live-overview',
            badge: shared.label,
            title: shared.title,
            bullets: shared.bullets,
            speakerNotes: '',
          },
        });
        const image = await pdf.embedJpg(canvas.toDataURL('image/jpeg', 0.94));
        pdf.addPage([960, 540]).drawImage(image, { x: 0, y: 0, width: 960, height: 540 });
      }
      if (include) {
        const { generatedCanvas } = await import('../utils/enhanced');
        for (const n of mine) {
          const page = numberOf(n.talkId, deck);
          for (const part of Array.from(n.text)
            .join('')
            .match(/.{1,350}/gsu) || []) {
            const canvas = generatedCanvas({
              page,
              label: 'Private',
              sourceIds: [],
              slide: {
                id: n.id,
                type: 'custom',
                title: 'Slide ' + page + ' · ' + n.type,
                badge: 'Private notes · Original page ' + page,
                bullets: [part],
                speakerNotes: '',
              },
            });
            const img = await pdf.embedJpg(canvas.toDataURL('image/jpeg', 0.94));
            pdf.addPage([960, 540]).drawImage(img, { x: 0, y: 0, width: 960, height: 540 });
          }
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([(await pdf.save()).slice()], { type: 'application/pdf' }));
      a.download = include
        ? 'loopback-private-notes.pdf'
        : withOverview
          ? 'loopback-overview.pdf'
          : 'loopback-slides.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      set('');
    } catch {
      set('PDF unavailable. Try reopening the deck.');
    }
  }
  return (
    <details
      ref={menu}
      className="pdf-download"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.currentTarget.open = false;
          e.currentTarget.querySelector('summary')?.focus();
        }
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
    >
      <summary>
        <Download size={16} /> <span>{ja ? 'スライドをダウンロード' : 'Download slides'}</span>
      </summary>
      <div className="download-options">
        {shared && (
          <button className="btn btn-primary" onClick={() => download(false, true)}>
            {ja ? 'PDF ＋ 質疑応答' : 'PDF + live overview'}
          </button>
        )}
        <button className="btn" onClick={() => download(false)}>
          {ja ? '元の PDF' : 'Original PDF'}
        </button>
        {mine.length > 0 && (
          <button className="btn" onClick={() => download(true, !!shared)}>
            {ja ? 'PDF ＋ メモ' : 'PDF + my notes'} ({mine.length}){' '}
            {shared ? (ja ? ' ＋ 質疑応答' : ' + overview') : ''}
          </button>
        )}
        {shared && (
          <p>
            {ja
              ? 'このタブで最後に表示された質疑応答を含みます。'
              : 'Includes the latest overview shown in this tab.'}
          </p>
        )}
        <p>
          {ja
            ? 'メモには元のページ番号が付きます。メモ付きの資料は共有しないでください。'
            : 'Notes for this deck are appended with their original page numbers. Keep that copy private.'}
        </p>
        {msg}
      </div>
    </details>
  );
}
export function Signal({ items, talkId }: { items: Submission[]; talkId: string }) {
  const seen = useRef(new Set(items.map((i) => i.id)));
  const [count, set] = useState(0);
  useEffect(() => {
    const added = items.filter(
      (i) =>
        !seen.current.has(i.id) &&
        i.talkId === talkId &&
        i.guard.guard_action !== 'quarantine_host_only',
    );
    seen.current = new Set(items.map((i) => i.id));
    if (added.length) set((n) => n + added.length);
  }, [items, talkId]);
  useEffect(() => {
    if (count) {
      const id = setTimeout(() => set(0), 4200);
      return () => clearTimeout(id);
    }
  }, [count]);
  return count ? (
    <div role="status" className="pulse-reaction" key={count}>
      ✦ &nbsp; +{count} {count === 1 ? 'question' : 'questions'}
    </div>
  ) : null;
}
export function Themes({
  topics,
  pending,
  onShow,
}: {
  topics: Topic[];
  pending: boolean;
  onShow: (id?: string) => void;
}) {
  return (
    <section className="themes">
      <div className="between">
        <h2>What’s coming up</h2>
        <small>{pending ? 'Grouping…' : 'Live Q&A'}</small>
      </div>
      {!topics.length ? (
        <p>Questions will group here automatically. Keep presenting.</p>
      ) : (
        <p>Ranked by unique attendees, audience relevance and routing confidence.</p>
      )}
      {topics.slice(0, 4).map(({ c, page }) => (
        <button key={c.id} onClick={() => onShow(c.sourceSubmissionIds[0])}>
          <span>{c.askedByCount}</span>
          <div>
            <strong>{c.theme}</strong>
            <small>
              Page {page} · {c.canonicalQuestion}
            </small>
            <small className="answer-line">{stageAnswer(c)}</small>
          </div>
          <ArrowRight size={16} />
        </button>
      ))}
    </section>
  );
}
export function Countdown({ deadline }: { deadline?: number }) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    if (!deadline) return;
    set(Date.now());
    const id = setInterval(() => set(Date.now()), 500);
    return () => clearInterval(id);
  }, [deadline]);
  if (!deadline) return null;
  const sec = Math.max(0, Math.ceil((deadline - now) / 1000));
  return (
    <strong>
      {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}
    </strong>
  );
}
function Source({ deck, page }: { deck: Deck; page: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    renderPage(deck.pdf, page, 1440)
      .then((c) => {
        if (!active || !ref.current) return;
        ref.current.width = c.width;
        ref.current.height = c.height;
        ref.current.getContext('2d')!.drawImage(c, 0, 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [deck, page]);
  return <canvas ref={ref} aria-label={'Source page ' + page} />;
}
export function Closing({
  previous,
  review,
  config,
  clusters,
  deck,
  edits,
  pending,
  live,
  initial,
  onExit,
  send,
  finish,
  closed,
}: {
  previous?: () => void;
  review: () => void;
  config: EventConfig;
  clusters: QuestionCluster[];
  deck?: Deck;
  edits: PageEdits;
  pending: boolean;
  live: boolean;
  initial?: string;
  onExit: () => void;
  send: (page: number, card?: StageState['card']) => void;
  finish: () => Promise<void>;
  closed: boolean;
}) {
  const topics = stageTopics(clusters, config);
  const [focus, pick] = useState(initial),
    [source, show] = useState(false),
    [full, expand] = useState(true);
  const [deadline, timer] = useState(0),
    [sec, tick] = useState(0),
    [status, say] = useState('');
  const pos = topics.findIndex((t) => t.c.sourceSubmissionIds.includes(focus || ''));
  const current = topics[pos];
  const active = current?.c;
  const n = current?.page || deck?.count || config.talks.length;
  const card: NonNullable<StageState['card']> = deadline
    ? {
        deadline,
        label: 'Audience Q&A',
        title: 'What are you still curious about?',
        bullets: ['Add your questions now. Similar questions are grouped automatically.'],
        ja: {
          label: '質疑応答',
          title: 'ほかに聞きたいことはありますか？',
          bullets: ['今のうちに質問を送ってください。似た質問は自動でまとめられます。'],
        },
      }
    : active
      ? {
          label: config.talks[n - 1].badge + ' · ' + active.askedByCount + ' asked',
          title: active.canonicalQuestion,
          bullets: [stageAnswer(active)],
          ja: {
            label:
              (deck ? 'スライド ' + n : active.themeJa || active.theme) +
              ' · ' +
              active.askedByCount +
              '人が質問',
            title: active.canonicalQuestionJa || active.canonicalQuestion,
            bullets: [stageAnswer(active, true)],
          },
        }
      : overviewCard(topics, config, !!deck);
  const signature = JSON.stringify([n, source, card]);
  useEffect(() => {
    if (live) send(n, source && current ? undefined : card);
  }, [signature, live, !!current]);
  function choose(index: number) {
    show(false);
    timer(0);
    pick(topics[index]?.c.sourceSubmissionIds[0]);
  }
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      tick(left);
      if (left <= 0) choose(-1);
    }, 250);
    return () => clearInterval(id);
  }, [deadline]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (source) show(false);
        else expand(false);
      }
      if (e.key === 'ArrowRight') choose(pos + 1);
      if (e.key === 'ArrowLeft') {
        if (source) show(false);
        else if (pos < 0 && !deadline && previous) previous();
        else choose(pos - 1);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  async function exportDeck() {
    if (!deck) return;
    try {
      const { exportTimeline } = await import('../utils/enhanced');
      await exportTimeline(closingFrames(topics, config), edits, deck, 'PDF', (i) =>
        say('Rendering page ' + i),
      );
      say('Download ready');
    } catch {
      say('Unable to render this deck.');
    }
  }
  return (
    <section className="closing">
      <div className="between">
        <button className="link" onClick={onExit}>
          ← Host room
        </button>
        <button className="btn" onClick={() => expand(true)}>
          Present Q&A <Maximize size={15} />
        </button>
      </div>
      <div className={full ? 'close-stage theatre' : 'close-stage'}>
        <div className="close-body">
          {source && deck && current ? (
            <Source deck={deck} page={n} />
          ) : (
            <>
              <small>
                {card.label} {pending ? ' · Updating…' : ''}
              </small>
              <h1>{card.title}</h1>
              {deadline ? (
                <>
                  <div className="clock">
                    {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}
                  </div>
                  <button onClick={() => choose(-1)}>Show themes now</button>
                </>
              ) : active ? (
                <>
                  <p>{card.bullets[0]}</p>
                  {deck && (
                    <button className="source-button" onClick={() => show(true)}>
                      View source · Slide {n} ↗
                    </button>
                  )}
                </>
              ) : (
                <>
                  {!topics.length && <p>Questions will appear here as they come in.</p>}
                  <OverviewGrid full={full} content={signature}>
                    {topics.slice(0, 4).map(({ c, page }, i) => (
                      <button key={c.id} onClick={() => choose(i)}>
                        <small>
                          {c.askedByCount} asked · {config.talks[page - 1].badge} · {c.theme}
                        </small>
                        <strong>{c.canonicalQuestion}</strong>
                        <span>{stageAnswer(c)}</span>
                      </button>
                    ))}
                  </OverviewGrid>
                  <div className="row extra-time">
                    {[2, 3].map((m) => (
                      <button
                        key={m}
                        onClick={() => {
                          tick(m * 60);
                          timer(Date.now() + m * 60000);
                        }}
                      >
                        Give everyone {m} min
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
        <div className="close-nav">
          <button onClick={() => (source ? show(false) : choose(-1))}>
            {source ? '← Back to Q&A' : 'All themes'}
          </button>
          {pos < 0 && !deadline && previous ? (
            <button onClick={previous} aria-label="Previous slide">
              <ArrowLeft size={18} /> Slide {deck?.count}
            </button>
          ) : (
            <button disabled={pos < 0} onClick={() => choose(pos - 1)} aria-label="Previous topic">
              <ArrowLeft size={18} />
            </button>
          )}
          <span>
            {pos < 0
              ? topics.length + (topics.length === 1 ? ' topic' : ' topics')
              : pos + 1 + ' / ' + topics.length}
          </span>
          <button disabled={!topics.length} onClick={() => choose(pos + 1)} aria-label="Next topic">
            <ArrowRight size={18} />
          </button>
          <button onClick={() => expand(!full)}>
            {full ? 'Exit' : 'Present'} {full ? <X size={16} /> : <Maximize size={16} />}
          </button>
        </div>
      </div>
      <div className="wrap-actions">
        <div>
          <h2>Closing Q&A</h2>
          <p>{topics.length} topics · Updated automatically. Choose any topic to discuss aloud.</p>
        </div>
        <button className="btn" onClick={review}>
          Review deck
        </button>
        <button
          className="btn"
          onClick={() =>
            downloadBlob(
              digest(
                clusters,
                submissionConfig(
                  config,
                  clusters.map((c) => c.talkId),
                ),
              ),
              'host-digest.md',
              'text/markdown',
            )
          }
        >
          Host digest
        </button>
        {deck && (
          <button className="btn" onClick={exportDeck}>
            PDF + overview · {deck.count + 1} pages
          </button>
        )}
        <button className="btn btn-primary" disabled={pending} onClick={finish}>
          {closed ? 'Reopen event' : 'End event & start packs'}
        </button>
      </div>
      {status && <p>{status}</p>}
      {topics.map(({ c, page }, i) => (
        <button className="topic-row" key={c.id} onClick={() => choose(i)}>
          {config.talks[page - 1].badge} · {c.canonicalQuestion}
        </button>
      ))}
    </section>
  );
}
