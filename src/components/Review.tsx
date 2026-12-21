import { useEffect, useState, useRef } from 'react';
import type { EventConfig, QuestionCluster, UsageRecord } from '../types';
import { stageTopics, response, overviewFrame } from '../utils/live';
import {
  candidates,
  makeTimeline,
  applySuggestions,
  type PickItem,
  type Revision,
  type Frame,
} from '../utils/review';
import { postJson } from '../utils/api';
import type { PageEdits } from '../utils/pages';
import type { Deck } from '../utils/pdf';
import { renderFrame, exportTimeline } from '../utils/enhanced';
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

export function Review({
  config,
  deck,
  passcode,
  edits,
  clusters,
  onUsage,
}: {
  config: EventConfig;
  deck?: Deck;
  passcode: string;
  edits: PageEdits;
  clusters: QuestionCluster[];
  onUsage: (u: UsageRecord) => void;
}) {
  const source = { key: deck?.key || 'agenda', count: deck?.count || config.talks.length };
  const storage = 'lb-review-' + config.eventId + '-' + source.key;
  const api = (action: string, body: Record<string, unknown> = {}) =>
    postJson<any>('/api/review', { passcode, key: source.key, action, ...body });
  const [versions, list] = useState<Revision[]>([]);
  const [selected, version] = useState(0),
    [index, go] = useState(-1);
  const [format, choose] = useState('PDF'),
    [msg, say] = useState(''),
    [busy, wait] = useState(false);
  const [ready, loaded] = useState(false),
    [command, type] = useState('');
  const [details, include] = useState(false);
  const [draft, change] = useState<PickItem[]>();
  const [original] = useState(() => {
    const topics = stageTopics(clusters, config);
    return candidates(
      topics.map((t) => t.c),
      config,
      source,
    ).map((row) => {
      const c = topics.find((t) => t.c.sourceSubmissionIds.includes(row.ids[0]))!.c;
      return {
        ...row,
        selected: true,
        placement: 'appendix' as const,
        answer:
          (c.hostReply
            ? 'Speaker · '
            : c.aiInstantAnswer
              ? c.decision.model === 'Local demo'
                ? 'Sample · '
                : 'AI draft · '
              : '') + response(c),
      };
    });
  });
  const saved = versions.find((v) => v.version === selected);
  const rows = saved?.items || draft || original;
  const legacy = saved && rows.some((r) => r.selected && r.placement !== 'appendix');
  const { frames: timeline, layers } = makeTimeline(source, rows, saved?.edits || edits, config);
  const overview = overviewFrame(
    source.count,
    rows
      .filter((r) => r.selected)
      .map((r) => ({
        ...r,
        askers: clusters.find((c) => c.sourceSubmissionIds.includes(r.ids[0]))?.askedByCount,
      })),
  );
  const frames = legacy
    ? timeline
    : [
        ...timeline.slice(0, source.count),
        overview,
        ...(details
          ? timeline.slice(source.count).map((f, i) => ({
              ...f,
              label: 'Q' + (i + 1),
              slide: f.slide ? { ...f.slide, badge: 'Q' + (i + 1) + ' · Slide ' + f.page } : undefined,
            }))
          : []),
      ];
  const first = !legacy
    ? source.count
    : frames.some((f) => f.sourceIds.length)
      ? frames.findIndex((f) => f.sourceIds.length)
      : frames.findIndex((f) => layers[f.page]?.length || (f.slide && deck));
  const at = index < 0 ? Math.max(0, first) : Math.min(index, frames.length - 1);
  const frame = frames[at];
  const active = rows.find((r) => r.ids.includes(frame.sourceIds[0]));
  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const vs = passcode
          ? (await api('history')).versions
          : JSON.parse(localStorage.getItem(storage) || '[]');
        if (current) {
          list(vs);

          loaded(true);
        }
      } catch (e: any) {
        if (current) say(e.message);
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [storage, passcode]);
  async function job(fn: () => Promise<void>) {
    wait(true);
    say('');
    try {
      await fn();
    } catch (e: any) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  async function save() {
    const baseVersion = versions.at(-1)?.version || 0;
    const revision: Revision = passcode
      ? (await api('save', { items: rows, edits, baseVersion })).revision
      : { version: baseVersion + 1, source, items: rows, edits, createdAt: new Date().toISOString() };
    const next = [...versions.filter((v) => v.version !== revision.version), revision].slice(-10);
    if (!passcode) localStorage.setItem(storage, JSON.stringify(next));
    list(next);
    version(revision.version);
    say('Private version saved.');
  }
  function replace(row: PickItem) {
    change(rows.map((r) => (r === active ? row : r)));
  }
  return (
    <section className="archive">
      <h1>Review deck</h1>
      <p>Private copy · Original slides followed by closing Q&A. Changes here stay off stage.</p>
      <div className="row">
        <select
          className="input"
          aria-label="Deck version"
          value={selected}
          onChange={(e) => {
            version(+e.target.value);
            include(false);
            go(-1);
            say('');
          }}
        >
          <option value={0}>Current draft · {source.count} original + 1 overview</option>
          {versions.map((v) => (
            <option key={v.version} value={v.version}>
              Saved v{v.version} · {new Date(v.createdAt).toLocaleString()}
            </option>
          ))}
        </select>
        <select
          className="input"
          aria-label="Export format"
          value={format}
          onChange={(e) => choose(e.target.value)}
        >
          {['PDF', 'HTML', 'Markdown', 'JSON'].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            job(async () => {
              await exportTimeline(frames, layers, deck, format, (n) => say('Rendering page ' + n));
              say('Download ready');
            })
          }
        >
          Download
        </button>
        {!saved && (
          <button className="btn btn-primary" disabled={busy || !ready} onClick={() => job(save)}>
            Save version
          </button>
        )}
      </div>
      {!legacy && rows.length > 0 && (
        <label className="pick" style={{ display: 'flex', marginBottom: 16 }}>
          <input
            type="checkbox"
            checked={details}
            onChange={(e) => {
              include(e.target.checked);
              go(source.count + (e.target.checked ? 1 : 0));
            }}
          />{' '}
          Include individual Q&A pages ({rows.length})
        </label>
      )}
      {msg && <p role="status">{msg}</p>}
      <div className="archive-body">
        <div>
          <Preview frame={frame} deck={deck} layers={layers} />
          <div className="between">
            <button className="btn" disabled={!at} onClick={() => go(at - 1)}>
              Previous
            </button>
            <span>
              Page {at + 1} of {frames.length}
            </span>
            <button className="btn" disabled={at === frames.length - 1} onClick={() => go(at + 1)}>
              Next
            </button>
          </div>
        </div>
        <aside>
          <label>
            Go to page
            <select className="input" value={at} onChange={(e) => go(+e.target.value)}>
              {frames.map((f, i) => (
                <option key={i} value={i}>
                  {i + 1} · {f.slide?.title || config.talks[f.page - 1]?.title}
                </option>
              ))}
            </select>
          </label>
          {frame.slide?.id === 'live-overview' && rows.length > 0 && (
            <>
              <h3>Explore questions</h3>
              {rows.map((r, i) => (
                <button
                  key={r.id}
                  className="topic-row"
                  onClick={() => {
                    include(true);
                    go(source.count + i + 1);
                  }}
                >
                  {r.label} · Slide {r.page}
                </button>
              ))}
            </>
          )}
          {!saved && active && (
            <>
              <h3>Q&A from slide {active.page}</h3>
              <label>
                Question
                <textarea
                  aria-label="Question"
                  disabled={busy}
                  className="input"
                  maxLength={1000}
                  value={active.question}
                  onChange={(e) => replace({ ...active, question: e.target.value })}
                />
              </label>
              <label>
                Answer
                <textarea
                  aria-label="Answer"
                  disabled={busy}
                  className="input"
                  maxLength={2000}
                  rows={5}
                  value={active.answer}
                  onChange={(e) => replace({ ...active, answer: e.target.value })}
                />
              </label>
              {passcode && (
                <>
                  <input
                    className="input"
                    value={command}
                    placeholder="Shorten the answer"
                    onChange={(e) => type(e.target.value)}
                  />
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      job(async () => {
                        const res = await api('suggest', {
                          items: [{ ...active, answer: 'AI draft · ' + active.answer }],
                          instruction: command || 'Shorten the answer',
                        });
                        onUsage(res.usage);
                        replace(applySuggestions([{ ...active, answer: '' }], res.slides)[0]);
                        say('AI edit applied to this draft.');
                      })
                    }
                  >
                    Apply AI edit
                  </button>
                </>
              )}
            </>
          )}
          {!saved && draft && (
            <button className="link" onClick={() => change(undefined)}>
              Reset draft edits
            </button>
          )}
          {saved && <p>Saved copy · Read only</p>}
        </aside>
      </div>
    </section>
  );
}
