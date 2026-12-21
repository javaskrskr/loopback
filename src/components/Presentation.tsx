import { useState, useRef, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Maximize, Pencil, Undo2, Download, X } from 'lucide-react';
import { renderPage, paint, exportPdf, type Deck } from '../utils/pdf';
import { driveId, type Layer, type PageEdits, pageId } from '../utils/pages';
import type { TalkConfig, SlideItem } from '../types';

type Display = {
  deck: Deck;
  page: number;
  go: (n: number) => void;
  edits: PageEdits;
  talks: TalkConfig[];
};
function Art({
  deck,
  page,
  edits,
  place,
}: {
  deck: Deck;
  page: number;
  edits: PageEdits;
  place?: (x: number, y: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [base, set] = useState<HTMLCanvasElement>();
  const [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    renderPage(deck.pdf, page, 1600)
      .then((canvas) => {
        if (active) set(canvas);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [deck, page]);
  useEffect(() => {
    if (base && ref.current) paint(ref.current, base, edits[page] || []);
  }, [base, edits, page]);
  return (
    <div className="pdf-art">
      {!base && <span>{error ? 'Slide unavailable' : 'Opening slide…'}</span>}
      <canvas
        hidden={!base}
        aria-label={'Original slide ' + page}
        ref={ref}
        style={{ cursor: place ? 'crosshair' : 'default' }}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          place?.((100 * (e.clientX - box.x)) / box.width, (100 * (e.clientY - box.y)) / box.height);
        }}
      />
    </div>
  );
}
function Pager({ deck, page, go, talks }: Display) {
  return (
    <div className="pdf-pager">
      <button aria-label="Previous slide" disabled={page === 1} onClick={() => go(page - 1)}>
        <ChevronLeft size={18} />
      </button>
      <select aria-label="Choose slide" value={page} onChange={(e) => go(+e.target.value)}>
        {talks.map((t, i) => (
          <option key={t.id} value={i + 1}>
            {i + 1} / {deck.count}
            {t.title === t.badge ? '' : ' · ' + t.title}
          </option>
        ))}
      </select>
      <button aria-label="Next slide" disabled={page === deck.count} onClick={() => go(page + 1)}>
        <ChevronRight size={18} />
      </button>
    </div>
  );
}
export function Connect({
  connect,
  active,
  live,
  initial = '',
  loading,
}: {
  connect: (v: string | File) => void;
  active: boolean;
  live: boolean;
  initial?: string;
  loading: boolean;
}) {
  const [link, set] = useState(initial);
  return (
    <details className="settings" open={!active && !!initial}>
      <summary>{active ? 'Change slides' : 'Connect a Google Drive PDF'}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          connect(link.trim());
        }}
      >
        <input
          type="url"
          className="input"
          aria-label="Google Drive PDF link"
          placeholder="Paste Drive PDF link"
          value={link}
          onChange={(e) => set(e.target.value)}
        />
        <button className="btn" disabled={!driveId(link.trim()) || loading}>
          {live ? 'Share with room' : 'Connect'}
        </button>
      </form>
      <small>
        {live
          ? 'Joined guests will see this downloadable Drive PDF and edits.'
          : 'Use a downloadable Drive PDF or open a file on this device.'}
      </small>
      <div className="between">
        {!live && (
          <label className="link file-btn">
            Open local PDF
            <input
              type="file"
              accept="application/pdf"
              hidden
              onChange={(e) => {
                if (e.target.files?.[0]) connect(e.target.files[0]);
              }}
            />
          </label>
        )}
        {active && (
          <button className="link" onClick={() => connect('')}>
            Disconnect
          </button>
        )}
      </div>
    </details>
  );
}
export function Viewer(
  props: Display & { host: boolean; slides: SlideItem[]; edit?: () => void; follow?: () => void },
) {
  const { host, deck, page, go, edit, follow } = props;
  const [full, setFull] = useState(false);
  const [show, setShow] = useState(false);
  const qa = props.slides.find((s) => s.type === 'qa' && !s.hidden && s.talkId === pageId(deck, page));
  useEffect(() => {
    if (!full) return;
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setFull(false);
      if (e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight' && page < deck.count) go(page + 1);
      if (e.key === 'ArrowLeft' && page > 1) go(page - 1);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [full, page, go, deck]);
  useEffect(() => setShow(false), [page]);
  return (
    <section className="projection pdf-view">
      <div className="between">
        <h3>{host ? 'Stage screen' : follow ? 'Selected slide' : 'Following stage'}</h3>
        {host ? (
          <button className="link" onClick={edit}>
            <Pencil size={14} /> Edit slides
          </button>
        ) : follow ? (
          <button className="link" onClick={follow}>
            Follow stage
          </button>
        ) : (
          <small>{props.talks[page - 1]?.speaker}</small>
        )}
      </div>
      <div className={'project' + (full ? ' presenting' : '')}>
        {host && show && qa ? (
          <div className="screen">
            <small>{qa.badge}</small>
            <h3>{qa.title}</h3>
            {qa.bullets.map((q, i) => (
              <p key={i}>{q}</p>
            ))}
          </div>
        ) : (
          <Art {...props} key={deck.key + page} />
        )}
        <Pager {...props} />
        <div className="between player">
          {host ? (
            <button disabled={!qa} onClick={() => setShow(!show)}>
              {show && qa ? 'Back to slide' : 'Q&A · ' + (qa?.bullets.length || 0)}
            </button>
          ) : (
            <span>Questions go to slide {page}</span>
          )}
          <button onClick={() => setFull(!full)}>
            {full ? <X size={15} /> : <Maximize size={15} />}
            {full ? 'Exit' : host ? 'Present' : 'Expand'}
          </button>
        </div>
      </div>
    </section>
  );
}
export function PdfEditor(
  props: Display & {
    busy: boolean;
    rewrite?: (n: number, text: string, command: string) => Promise<string | undefined>;
    save: (edits: PageEdits) => void;
    slides: SlideItem[];
    done: () => void;
  },
) {
  const { deck, page, edits, save, slides } = props;
  const [history, setHistory] = useState<PageEdits[]>([]);
  const [selected, select] = useState(0);
  const [command, setCommand] = useState('');
  const [exporting, setExport] = useState(false);
  const [error, fail] = useState(false);
  const list = edits[page] || [];
  const idx = Math.min(selected, Math.max(list.length - 1, 0));
  const active = list[idx];
  const qa = slides.find((s) => s.type === 'qa' && !s.hidden && s.talkId === pageId(deck, page));
  function change(next: Layer[]) {
    setHistory((prev) => [...prev.slice(-39), edits]);
    save({ ...edits, [page]: next });
  }
  function add(text: string, x = 4, y = 83) {
    select(list.length);
    change([
      ...list,
      {
        text: text.slice(0, 200),
        x: Math.min(80, x),
        y: Math.min(90, y),
        width: Math.min(90, 100 - Math.min(80, x)),
        size: 4.8,
        color: 'blue',
      },
    ]);
  }
  function patch(update: Partial<Layer>) {
    change(list.map((l, i) => (idx === i ? { ...l, ...update } : l)));
  }
  return (
    <fieldset disabled={props.busy} className="pdf-edit">
      <div>
        <div className="project">
          <Art
            {...props}
            key={deck.key + page}
            place={(x, y) =>
              active
                ? patch({ x: Math.min(x, 100 - active.width), y: Math.min(90, y) })
                : add('New text', x, y)
            }
          />
          <Pager {...props} />
        </div>
        <div className="between pdf-actions">
          <button
            className="link"
            disabled={!history.length}
            onClick={() => {
              save(history.at(-1)!);
              setHistory(history.slice(0, -1));
            }}
          >
            <Undo2 size={15} /> Undo
          </button>
          <button
            className="btn"
            disabled={exporting}
            onClick={async () => {
              setExport(true);
              fail(false);
              try {
                await exportPdf(deck, edits);
              } catch {
                fail(true);
              } finally {
                setExport(false);
              }
            }}
          >
            <Download size={16} />
            {exporting ? 'Preparing PDF…' : 'Download edited PDF'}
          </button>
          <button className="btn btn-primary" onClick={props.done}>
            Done
          </button>
        </div>
        {error && <p role="alert">Couldn’t export this file. Your changes are still here.</p>}
      </div>
      <aside className="card">
        <h3>
          Slide {page} · {props.talks[page - 1].title}
        </h3>
        <p className="quiet">
          Click the page to place a text box. Use a solid background to cover existing text. The Drive
          original stays intact.
        </p>
        <div className="row">
          {list.map((l, i) => (
            <button
              className={'btn ' + (idx === i ? 'btn-primary' : '')}
              key={i}
              onClick={() => select(i)}
            >
              Text {i + 1}
            </button>
          ))}
          <button className="btn" disabled={list.length >= 15} onClick={() => add('New text')}>
            + Add text
          </button>
        </div>
        {active && (
          <>
            <textarea
              className="textarea"
              aria-label="Slide text"
              maxLength={200}
              value={active.text}
              onChange={(e) => patch({ text: e.target.value })}
            />
            <div className="between">
              <select
                aria-label="Text background"
                className="select"
                value={active.color}
                onChange={(e) => patch({ color: e.target.value as Layer['color'] })}
              >
                <option value="blue">Blue</option>
                <option value="dark">Dark</option>
                <option value="light">White</option>
              </select>
              <button className="link" onClick={() => change(list.filter((_, i) => idx !== i))}>
                Remove text
              </button>
            </div>
            {(['size', 'width', 'x', 'y'] as const).map((k, i) => (
              <label className="between" key={k}>
                {['Font size', 'Width', 'Left', 'Top'][i]}
                <input
                  type="range"
                  min={[2, 10, 0, 0][i]}
                  max={[12, 100 - active.x, 100 - active.width, 90][i]}
                  step=".1"
                  value={active[k]}
                  onChange={(e) => patch({ [k]: +e.target.value })}
                />
              </label>
            ))}
          </>
        )}
        {props.rewrite && (
          <details className="settings">
            <summary>Edit with agent</summary>
            <small>
              Gemini receives the topic, selected caption and instruction. PDF pages stay out of model
              requests.
            </small>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const result = await props.rewrite?.(page, active?.text || '', command);
                if (result) {
                  if (active) patch({ text: result });
                  else add(result);
                  setCommand('');
                }
              }}
            >
              <input
                className="input"
                aria-label="Caption instruction"
                placeholder="Write a brief Japanese takeaway"
                maxLength={1500}
                required
                value={command}
                onChange={(e) => setCommand(e.target.value)}
              />
              <button className="btn" disabled={props.busy || (!active && list.length >= 15)}>
                Apply
              </button>
            </form>
          </details>
        )}
        <h3>On-stage questions</h3>
        {!qa && <small>Questions routed here will appear automatically.</small>}
        {qa?.bullets.map((q, i) => (
          <button
            className="insert-q"
            key={i}
            disabled={list.length >= 15}
            onClick={() => add(q.replace(/^\[×\d+\] /, ''))}
          >
            {q}
            <small>+ Place on slide</small>
          </button>
        ))}
      </aside>
    </fieldset>
  );
}
