import { createPortal } from 'react-dom';
import { useEffect, useState, useRef, useMemo } from 'react';
import { Check, ArrowUp, ArrowDown, Undo2, Download, Mic, Maximize, X } from 'lucide-react';
import type { EventConfig, Submission, QuestionCluster, UsageRecord } from '../types';
import { PdfEditor } from './Presentation';
import {
  insertSlide,
  candidates,
  makeTimeline,
  applySuggestions,
  splitItem,
  mergeItems,
  digest,
  placements,
  type Revision,
  type Frame,
  type Placement,
  type PickItem,
} from '../utils/review';
import { postJson } from '../utils/api';
import { submissionConfig, type PageEdits } from '../utils/pages';
import type { Deck } from '../utils/pdf';
import { renderFrame, exportTimeline } from '../utils/enhanced';
import { downloadBlob } from '../utils/exporters';

function Preview({
  frame,
  deck,
  layers,
  mini,
}: {
  frame: Frame;
  deck?: Deck;
  layers: PageEdits;
  mini?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, fail] = useState(false);
  useEffect(() => {
    let current = true;
    fail(false);
    renderFrame(frame, deck, layers, mini ? 245 : 1600)
      .then((c) => {
        if (!current || !ref.current) return;
        const out = ref.current;
        out.width = c.width;
        out.height = c.height;
        out.getContext('2d')!.drawImage(c, 0, 0);
      })
      .catch(() => {
        if (current) fail(true);
      });
    return () => {
      current = false;
    };
  }, [frame, deck, layers, mini]);
  return error ? (
    <p>Page unavailable. Reopen the original PDF.</p>
  ) : (
    <canvas ref={ref} aria-label={'Preview ' + frame.label} />
  );
}
type Props = {
  insertion?: import('../types').SlideItem;
  slides: import('../types').SlideItem[];
  rewrite?: (n: number, text: string, command: string) => Promise<string | undefined>;
  reply: (ids: string[], value: string) => void;
  deck?: Deck;
  config: EventConfig;
  edits: PageEdits;
  page: number;
  clusters: QuestionCluster[];
  submissions: Submission[];
  passcode: string;
  pending: boolean;
  pushId?: string;
  onUsage: (u: UsageRecord) => void;
  closed: boolean;
  finish: () => Promise<void>;
  onPresent: (frame: Frame, layers: PageEdits) => void;
};
export function Review({
  insertion,
  slides,
  rewrite,
  reply,
  deck,
  config,
  edits,
  page,
  clusters,
  submissions,
  passcode,
  pending,
  pushId,
  onUsage,
  closed,
  finish,
  onPresent,
}: Props) {
  const source = { key: deck?.key || 'agenda', count: deck?.count || config.talks.length };
  const live = !!passcode;
  const storage = 'lb-review-' + config.eventId + '-' + source.key;
  const api = (action: string, body: Record<string, unknown> = {}) =>
    postJson<any>('/api/review', { passcode, key: source.key, action, ...body });
  const [versions, setVersions] = useState<Revision[]>([]);
  const [rows, setRows] = useState<PickItem[]>([]);
  const [history, setHistory] = useState<{ rows: PickItem[]; edits: PageEdits }[]>([]);
  const [scope, setScope] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, say] = useState('');
  const [query, search] = useState('');
  const [filter, setFilter] = useState('All');
  const [index, select] = useState(page - 1);
  const [annotate, setAnnotate] = useState(false);
  const [thumbs, showThumbs] = useState(false);
  const [full, expand] = useState(false);
  const [original, before] = useState(false);
  const [onlyPage, limitToPage] = useState(false);
  const [prompt, command] = useState('');
  const [snapshot, setSnapshot] = useState(edits);
  const [proposal, propose] = useState<PickItem[]>();
  const [format, setFormat] = useState('PDF');
  const [summaryOnly, setSummaryOnly] = useState(false);
  const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const timeline = useMemo(
    () => makeTimeline(source, proposal || rows, snapshot, config),
    [source.key, source.count, proposal, rows, snapshot, config],
  );
  const frames = timeline.frames;
  const at = Math.max(0, Math.min(index, frames.length - 1));
  const frame = frames[at];
  const preview = original
    ? frames.find((f) => f.page === frame.page && !f.sourceIds.length && !f.slide) || {
        page: frame.page,
        label: String(frame.page),
        sourceIds: [],
      }
    : frame;
  const selected = (proposal || rows).filter((r) => r.selected);
  const latest = versions.at(-1);
  const saved =
    !!latest &&
    JSON.stringify([latest.items, latest.edits]) === JSON.stringify([rows, snapshot]) &&
    !proposal;
  const fresh = candidates(clusters, config, source, rows).slice(rows.length);
  const cluster = (r: PickItem) =>
    clusters.find((c) => c.sourceSubmissionIds.some((id) => r.ids.includes(id)));
  const filtered = rows.filter(
    (r) =>
      (!scope || r.origin === scope) &&
      (filter === 'All' ||
        (filter === 'Selected' && r.selected) ||
        (filter === 'Recommended' && cluster(r)?.decision.route === 'stage_qa') ||
        (filter === 'Follow-up' && cluster(r)?.decision.route === 'speaker_followup')) &&
      (r.question + ' ' + r.label + ' ' + r.page).toLowerCase().includes(query.toLowerCase()),
  );
  function change(next: PickItem[], focus?: PickItem) {
    setHistory((h) => [...h.slice(-24), { rows, edits: snapshot }]);
    setRows(next);
    propose(undefined);
    before(false);
    say('');
    if (focus) {
      const list = makeTimeline(source, next, snapshot, config).frames;
      const n = list.findIndex((f) => f.slide?.id === focus.id || f.sourceIds.includes(focus.ids[0]));
      select(
        n < 0
          ? Math.max(
              0,
              list.findIndex((f) => f.page === focus.page),
            )
          : n,
      );
    }
  }
  function patch(item: PickItem, value: Partial<PickItem>) {
    const updated = { ...item, ...value };
    change(
      rows.map((r) => (r === item ? updated : r)),
      updated,
    );
  }
  // Importing a generated Q&A replaces the matching automatic picks for this page.
  function include(items: PickItem[], item: PickItem, slide: import('../types').SlideItem) {
    const covered = new Set(
      clusters
        .filter((c) => slide.sourceClusterIds?.includes(c.id))
        .flatMap((c) => c.sourceSubmissionIds),
    );
    const other = items.filter(
      (r) =>
        !(r.authored && r.page === item.page && r.label === item.label && r.question === item.question),
    );
    return [
      ...other.map((r) =>
        r.selected && r.page === item.page && r.ids.some((id) => covered.has(id))
          ? { ...r, selected: false }
          : r,
      ),
      item,
    ];
  }
  function move(i: number, step: number) {
    const result = rows.slice();
    const [r] = result.splice(i, 1);
    result.splice(i + step, 0, r);
    change(result, r);
  }
  async function suggest(data = rows) {
    const active = data.filter((r) => r.selected && !r.lock && (!onlyPage || r.page === frame.page));
    if (!active.length)
      return say('Select an unlocked question. Open Edit question & order to unlock a manual edit.');
    setBusy('Preparing suggestions…');
    try {
      if (!live) {
        propose(
          data.map((r) =>
            !active.includes(r)
              ? r
              : {
                  ...r,
                  label: 'Key idea · ' + r.label,
                  question: r.question.replace(/^How (can|do) (we|I) /i, 'How to '),
                  detail: r.detail || 'Discuss a concrete example, then compare the trade-offs.',
                  placement: r.placement === 'after' ? 'pair' : r.placement,
                },
          ),
        );
        say('Practice example · Compare a two-page layout. No model call.');
      } else {
        const result = await api('suggest', { items: active, instruction: prompt });
        const addExample = /example|explanation|second slide|例|解釋|解説|說明|説明/i.test(prompt);
        const next = applySuggestions(data, result.slides).map((r, i) =>
          addExample && r !== data[i] && r.placement === 'after'
            ? { ...r, placement: 'pair' as const }
            : r,
        );
        if (!result.slides.some((s: any) => data.some((r) => s.id === r.id)))
          throw Error('The agent changed the references. Keep your draft and retry.');
        propose(next);
        onUsage(result.usage);
        say('Draft by ' + result.usage.model + ' · Check answers before accepting.');
      }
      const chosen = active[0];
      if (chosen)
        select(
          Math.max(
            0,
            makeTimeline(source, data, snapshot, config).frames.findIndex((f) =>
              f.sourceIds.includes(chosen.ids[0]),
            ),
          ),
        );
    } catch (e: any) {
      say(e.message + ' Manual editing is still available.');
    } finally {
      setBusy('');
    }
  }
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const vs: Revision[] = live
          ? (await api('history')).versions
          : JSON.parse(localStorage.getItem(storage) || '[]');
        if (cancelled) return;
        setVersions(vs);
        if (vs.length) setSnapshot(vs.at(-1)!.edits);
        let initial = candidates(clusters, config, source, vs.at(-1)?.items);
        if (insertion) {
          if (!vs.length) initial.forEach((r) => (r.selected = false));
          const n = config.talks.findIndex((t) => t.id === insertion.talkId) + 1 || page;
          const inserted = insertSlide(insertion, n, config.talks[n - 1].id);
          initial = include(initial, inserted, insertion);
          select(
            makeTimeline(source, initial, edits, config).frames.findIndex(
              (f) => f.slide?.id === inserted.id,
            ),
          );
        }
        if (pushId) {
          for (const r of initial)
            r.selected =
              r.ids.includes(pushId) || !!vs.at(-1)?.items.some((t) => t.id === r.id && t.selected);
          const idx = makeTimeline(source, initial, edits, config).frames.findIndex((f) =>
            f.sourceIds.includes(pushId),
          );
          if (idx >= 0) select(idx);
        }
        if (!pushId && !insertion)
          select(
            Math.max(
              0,
              makeTimeline(source, initial, edits, config).frames.findIndex((f) => f.page === page),
            ),
          );
        setRows(initial);
        setReady(true);
        if (live && !vs.length && !insertion && !pushId && !pending && initial.some((r) => r.selected))
          void suggest(initial);
      } catch (e: any) {
        say(e.message);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!full) return;
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') expand(false);
      if (e.key === 'ArrowRight') select(Math.min(frames.length - 1, at + 1));
      if (e.key === 'ArrowLeft') select(Math.max(0, at - 1));
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [full, at, frames.length]);
  const liveFrame = useRef(onPresent);
  liveFrame.current = onPresent;
  useEffect(() => {
    if (full) liveFrame.current(frame, timeline.layers);
  }, [full, at]);
  async function save() {
    setBusy('Saving…');
    try {
      const baseVersion = latest?.version || 0;
      const revision: Revision = live
        ? (await api('save', { baseVersion, items: rows, edits: snapshot })).revision
        : {
            source,
            items: rows,
            version: baseVersion + 1,
            edits: snapshot,
            createdAt: new Date().toISOString(),
          };
      const next = [...versions.filter((v) => v.version !== revision.version).slice(-9), revision];
      if (!live) localStorage.setItem(storage, JSON.stringify(next));
      setRows(revision.items);
      setSnapshot(revision.edits);
      setVersions(next);
      say('Version ' + revision.version + ' saved · ' + frames.length + ' pages. Original preserved.');
    } catch (e: any) {
      say(e.message);
    } finally {
      setBusy('');
    }
  }
  async function download() {
    setBusy('Preparing download…');
    try {
      const list = summaryOnly
        ? makeTimeline(
            source,
            rows.map((r) => (r.placement === 'overlay' ? { ...r, placement: 'after' } : r)),
            snapshot,
            config,
          ).frames.filter((f) => f.slide && f.sourceIds.length)
        : frames;
      if (!list.length) throw Error('Choose at least one inserted page.');
      await exportTimeline(list, timeline.layers, deck, format, (n) =>
        setBusy('Rendering ' + n + ' of ' + list.length),
      );
      say('Export ready · ' + list.length + ' pages');
    } catch (e: any) {
      say(e.message);
    } finally {
      setBusy('');
    }
  }
  useEffect(() => {
    if (!full) return;
    const root = document.getElementById('root')!;
    const previous = document.body.style.overflow;
    root.inert = true;
    document.body.style.overflow = 'hidden';
    return () => {
      root.inert = false;
      document.body.style.overflow = previous;
    };
  }, [full]);
  const player = (
    <div className={full ? 'enhanced projecting' : 'enhanced'}>
      <Preview frame={preview} deck={deck} layers={original ? {} : timeline.layers} />
      <div className="pdf-pager">
        <button disabled={!at} aria-label="Previous page" onClick={() => select(at - 1)}>
          ←
        </button>
        <select aria-label="Deck timeline" value={at} onChange={(e) => select(+e.target.value)}>
          {frames.map((f, i) => (
            <option key={i} value={i}>
              {f.label} · {f.slide?.title || config.talks[f.page - 1]?.title || 'Original'}
            </option>
          ))}
        </select>
        <button disabled={at >= frames.length - 1} aria-label="Next page" onClick={() => select(at + 1)}>
          →
        </button>
      </div>
      <div className="player between">
        <span>
          {at + 1} / {frames.length}
        </span>
        <button
          disabled={!full && (!!proposal || !!busy)}
          onClick={() => {
            before(false);
            expand(!full);
          }}
        >
          {full ? <X size={15} /> : <Maximize size={15} />}
          {full ? 'Exit' : live ? 'Present to room' : 'Present'}
        </button>
      </div>
    </div>
  );
  return (
    <section className="review">
      <div className="between page-title">
        <div>
          <div className="eyebrow">Host · Finish presentation</div>
          <h1>Review your deck</h1>
        </div>
        <button
          className="btn btn-primary"
          disabled={
            !ready || !!busy || !!proposal || saved || (!rows.length && !Object.keys(snapshot).length)
          }
          onClick={save}
        >
          <Check size={16} />
          {saved ? 'Saved · v' + latest?.version : 'Update deck'}
        </button>
      </div>
      <p className="quiet intro">
        {selected.length} of {rows.length} items selected · {source.count} original pages →{' '}
        {frames.length} in this draft. Saving keeps a separate copy.
      </p>
      {pending && <p className="feedback">Grouping the final questions. You can review now.</p>}
      {ready &&
        latest &&
        Object.keys(edits).length > 0 &&
        JSON.stringify(edits) !== JSON.stringify(snapshot) && (
          <button
            className="link"
            onClick={() => {
              change(rows);
              setSnapshot(edits);
            }}
          >
            Use latest stage captions instead of saved captions
          </button>
        )}
      {ready && fresh.length > 0 && (
        <button className="btn" onClick={() => change([...rows, ...fresh])}>
          Review {fresh.length} new questions
        </button>
      )}
      {(message || busy) && (
        <div className="feedback" role="status">
          {busy || message}
        </div>
      )}
      {annotate && deck ? (
        <PdfEditor
          deck={deck}
          edits={snapshot}
          page={frame.page}
          go={(n) => select(frames.findIndex((f) => f.page === n && !f.slide))}
          talks={config.talks}
          busy={!!busy}
          slides={slides}
          rewrite={rewrite}
          save={(value) => {
            change(rows);
            setSnapshot(value);
          }}
          done={() => setAnnotate(false)}
        />
      ) : (
        <div className="review-grid">
          <aside className="stage-preview">
            {full ? createPortal(player, document.body) : player}
            <details onToggle={(e) => showThumbs(e.currentTarget.open)}>
              <summary>Nearby pages</summary>
              {thumbs && (
                <div className="thumb-strip">
                  {frames.map(
                    (f, i) =>
                      Math.abs(i - at) < 3 && (
                        <button
                          key={i}
                          aria-pressed={i === at}
                          onClick={() => {
                            before(false);
                            select(i);
                          }}
                        >
                          <Preview frame={f} deck={deck} layers={timeline.layers} mini />
                          {f.label}
                        </button>
                      ),
                  )}
                </div>
              )}
            </details>
            {deck && !proposal && (
              <div className="between tools">
                <button className="link" disabled={!!busy} onClick={() => setAnnotate(true)}>
                  Edit original page {frame.page}
                </button>
                <select
                  aria-label="Insert a slide"
                  value=""
                  disabled={!!busy}
                  onChange={(e) => {
                    const item = insertSlide(
                      slides[+e.target.value],
                      frame.page,
                      config.talks[frame.page - 1].id,
                    );
                    change(include(rows, item, slides[+e.target.value]), item);
                  }}
                >
                  <option disabled value="">
                    Insert from editor…
                  </option>
                  {slides.map(
                    (s, i) =>
                      !s.hidden && (
                        <option key={s.id} value={i}>
                          {s.badge} · {s.title}
                        </option>
                      ),
                  )}
                </select>
              </div>
            )}
            <div className="between tools">
              {deck && (
                <button className="link" onClick={() => before(!original)}>
                  {original ? 'Show changes' : 'Compare original ' + frame.page}
                </button>
              )}
              <button
                className="link"
                disabled={!history.length || !!proposal || !!busy}
                onClick={() => {
                  setRows(history.at(-1)!.rows);
                  setSnapshot(history.at(-1)!.edits);
                  before(false);
                  setHistory(history.slice(0, -1));
                }}
              >
                <Undo2 size={15} /> Undo
              </button>
              <select
                aria-label="Restore version"
                disabled={!!busy || !!proposal}
                value=""
                onChange={(e) => {
                  const v = versions[+e.target.value];
                  if (v) {
                    change(v.items);
                    setSnapshot(v.edits);
                  }
                }}
              >
                <option value="">Versions ({versions.length})</option>
                {versions.map((v, i) => (
                  <option value={i} key={i}>
                    Restore v{v.version}
                  </option>
                ))}
              </select>
            </div>
            {proposal ? (
              <div className="card ai-review">
                <h3>Suggested changes</h3>
                {proposal.map(
                  (r, i) =>
                    r !== rows[i] && (
                      <details key={r.id}>
                        <summary>{r.question}</summary>
                        <p>{r.answer}</p>
                        <p>{r.detail}</p>
                        <button
                          className="link"
                          onClick={() => {
                            const next = proposal.map((v, j) => (i === j ? rows[j] : v));
                            propose(next.some((v, j) => v !== rows[j]) ? next : undefined);
                          }}
                        >
                          Keep original for this question
                        </button>
                      </details>
                    ),
                )}
                <div className="row">
                  <button className="btn btn-primary" onClick={() => change(proposal)}>
                    Accept draft
                  </button>
                  <button className="btn" onClick={() => propose(undefined)}>
                    Discard
                  </button>
                </div>
              </div>
            ) : (
              <details className="settings">
                <summary>{live ? 'Edit with agent' : 'Try a sample AI edit'}</summary>
                {live ? (
                  <>
                    <div className="row">
                      {['Use English and Japanese', 'Add a worked example', 'Shorten the answer'].map(
                        (v) => (
                          <button className="link" key={v} onClick={() => command(v)}>
                            {v}
                          </button>
                        ),
                      )}
                    </div>
                    <textarea
                      className="textarea"
                      aria-label="Deck instruction"
                      value={prompt}
                      onChange={(e) => command(e.target.value)}
                      placeholder="Add a practical example in Japanese."
                    />
                    {Speech && (
                      <button
                        className="btn"
                        onClick={() => {
                          const speech = new Speech();
                          speech.onresult = (e: any) => command(e.results[0][0].transcript);
                          speech.start();
                        }}
                      >
                        <Mic size={14} /> Dictate
                      </button>
                    )}
                  </>
                ) : (
                  <p>
                    Practice uses a local layout example. Join live as host to write your own prompt.
                  </p>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={onlyPage}
                    onChange={(e) => limitToPage(e.target.checked)}
                  />{' '}
                  Only selected questions on page {frame.page}
                </label>
                <small>
                  Manual edits are locked. To include one, clear Lock edits in Edit question & order.
                </small>
                <button className="btn" disabled={!!busy} onClick={() => suggest()}>
                  {live ? 'Apply AI Edit' : 'Preview example'}
                </button>
              </details>
            )}
            <div className="export-row">
              <select
                aria-label="Export format"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                {['PDF', 'HTML', 'JSON', 'Markdown'].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              <button
                className="btn btn-primary"
                disabled={!ready || !!busy || !!proposal}
                onClick={download}
              >
                <Download size={15} /> Download {format}
              </button>
            </div>
            <label>
              <input
                type="checkbox"
                checked={summaryOnly}
                onChange={(e) => setSummaryOnly(e.target.checked)}
              />{' '}
              Inserted slides only
            </label>
            <small>
              PDF and offline HTML include the original artwork. JSON and Markdown contain the outline
              and edits. Share only material you have permission to distribute.
            </small>
            <details className="settings" open>
              <summary>Event wrap-up</summary>
              <button
                className="link"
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
                Download host digest
              </button>
              <p>
                Finish closes new questions and starts opted-in packs. It does not publish this deck.
              </p>
              <button
                className="btn"
                disabled={pending || !!busy}
                onClick={async () => {
                  setBusy('Updating event…');
                  try {
                    await finish();
                  } finally {
                    setBusy('');
                  }
                }}
              >
                {closed ? 'Reopen event' : 'Finish event'}
              </button>
            </details>
          </aside>
          <section className="review-list" inert={!!busy || !!proposal}>
            <div className="between">
              <h2>Audience questions</h2>
              <select
                aria-label="Filter questions"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {['All', 'Recommended', 'Selected', 'Follow-up'].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>
            {!deck && (
              <select
                aria-label="Review talk"
                className="input"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
              >
                <option value="">All talks</option>
                {config.talks.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.badge} · {t.title}
                  </option>
                ))}
              </select>
            )}
            <input
              className="input"
              type="search"
              placeholder="Search questions or slide number"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <div className="row">
              <button
                className="link"
                onClick={() =>
                  change(rows.map((r) => (filtered.includes(r) ? { ...r, selected: true } : r)))
                }
              >
                Select all
              </button>
              <button
                className="link"
                onClick={() =>
                  change(rows.map((r) => (filtered.includes(r) ? { ...r, selected: false } : r)))
                }
              >
                Clear selection
              </button>
            </div>
            {!filtered.length && <p className="quiet">No eligible questions here yet.</p>}
            {filtered.map((r) => {
              const i = rows.indexOf(r),
                c = cluster(r),
                next = rows[i + 1];
              return (
                <article key={r.id} className={r.selected ? 'chosen' : ''}>
                  <div className="between">
                    <button
                      className="link"
                      onClick={() => {
                        before(false);
                        select(frames.findIndex((f) => f.page === r.page));
                      }}
                    >
                      {deck ? 'Slide ' + r.page : config.talks.find((t) => t.id === r.origin)?.badge} ·{' '}
                      {r.authored ? 'From editor' : (c?.askedByCount || r.ids.length) + ' asked'}
                    </button>
                    <small>
                      {r.authored
                        ? 'Manual'
                        : r.answer
                          ? 'Answered'
                          : c?.aiInstantAnswer
                            ? 'AI suggestion'
                            : 'Open'}{' '}
                      · {c?.decision.route.replaceAll('_', ' ')}{' '}
                      {c?.decision.model !== 'Local demo' && c
                        ? Math.round(c.decision.routeConfidence * 100) + '%'
                        : ''}
                    </small>
                  </div>
                  <label className="pick">
                    <input
                      type="checkbox"
                      checked={r.selected}
                      onChange={(e) => patch(r, { selected: e.target.checked })}
                    />
                    {r.question}
                  </label>
                  {r.selected && (
                    <>
                      {c?.hostReply && c.hostReply !== r.answer && (
                        <button
                          className="link"
                          onClick={() => patch(r, { answer: c.hostReply!, lock: true })}
                        >
                          Use latest host reply · {c.hostReply}
                        </button>
                      )}
                      <div className="row">
                        {!r.authored && (
                          <select
                            aria-label="Placement"
                            value={r.placement}
                            onChange={(e) => patch(r, { placement: e.target.value as Placement })}
                          >
                            {Object.entries(placements)
                              .filter(([k]) => deck || k !== 'overlay')
                              .map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                          </select>
                        )}
                        <select
                          aria-label="Target page"
                          value={r.page}
                          onChange={(e) => patch(r, { page: +e.target.value })}
                        >
                          {config.talks.map((t, j) => (
                            <option key={j} value={j + 1}>
                              Page {j + 1}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        aria-label="Answer for deck"
                        placeholder="Add an answer or leave open"
                        className="textarea"
                        value={r.answer}
                        maxLength={1200}
                        onChange={(e) => patch(r, { answer: e.target.value, lock: true })}
                      />
                      {r.answer.trim() && c && (
                        <button
                          className="link"
                          disabled={c.hostReply === r.answer}
                          onClick={() => reply(r.ids, r.answer)}
                        >
                          {c.hostReply === r.answer ? 'Shared with askers' : 'Also reply to askers'}
                        </button>
                      )}
                      {r.placement === 'overlay' && r.question.length + r.answer.length > 195 && (
                        <small>Too long for an overlay. Added as a separate page.</small>
                      )}
                      {!r.answer && c?.aiInstantAnswer && (
                        <button
                          className="link"
                          onClick={() =>
                            patch(r, { answer: 'AI draft · ' + c.aiInstantAnswer, lock: true })
                          }
                        >
                          Use suggested answer
                        </button>
                      )}
                      {r.placement === 'pair' && (
                        <textarea
                          className="textarea"
                          aria-label="Explanation"
                          value={r.detail}
                          placeholder="Explanation or example"
                          maxLength={1200}
                          onChange={(e) => patch(r, { detail: e.target.value, lock: true })}
                        />
                      )}
                      <details>
                        <summary>Edit question & order</summary>
                        <textarea
                          className="textarea"
                          value={r.question}
                          onChange={(e) => patch(r, { question: e.target.value, lock: true })}
                        />
                        <input
                          className="input"
                          aria-label="Explanation title"
                          value={r.label}
                          onChange={(e) => patch(r, { label: e.target.value, lock: true })}
                        />
                        <div className="row">
                          <button className="btn" disabled={!i} onClick={() => move(i, -1)}>
                            <ArrowUp size={14} />
                          </button>
                          <button className="btn" disabled={!next} onClick={() => move(i, 1)}>
                            <ArrowDown size={14} />
                          </button>
                          {!r.authored && !next?.authored && next?.origin === r.origin && (
                            <button
                              className="link"
                              onClick={() =>
                                change([...rows.slice(0, i), mergeItems(r, next), ...rows.slice(i + 2)])
                              }
                            >
                              Merge next
                            </button>
                          )}
                          {r.ids.length > 1 && (
                            <button
                              className="link"
                              onClick={() =>
                                change(rows.flatMap((s) => (s === r ? splitItem(r, submissions) : [s])))
                              }
                            >
                              Split
                            </button>
                          )}
                          {r.authored ? (
                            <button className="link" onClick={() => change(rows.filter((x) => x !== r))}>
                              Remove inserted slide
                            </button>
                          ) : (
                            <label>
                              <input
                                type="checkbox"
                                checked={!!r.lock}
                                onChange={(e) => patch(r, { lock: e.target.checked })}
                              />{' '}
                              Lock edits
                            </label>
                          )}
                        </div>
                      </details>
                    </>
                  )}
                </article>
              );
            })}
          </section>
        </div>
      )}
    </section>
  );
}
