import { OverviewGrid } from './OverviewGrid';
import { overviewParts } from '../utils/live';
import { Signal, Countdown } from './Live';
import { useState, useRef, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Maximize, Pencil, Undo2, Download, X, FileUp } from 'lucide-react';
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
function Pager({ deck, page, go, talks, canEnd, ja }: Display & { canEnd?: boolean; ja?: boolean }) {
  const count = deck.count + (canEnd === undefined ? 0 : 1);
  return (
    <div className="pdf-pager">
      <button aria-label="Previous slide" disabled={page === 1} onClick={() => go(page - 1)}>
        <ChevronLeft size={18} />
      </button>
      <select aria-label="Choose slide" value={page} onChange={(e) => go(+e.target.value)}>
        {talks.map((t, i) => (
          <option key={t.id} value={i + 1}>
            {i + 1} / {count}
            {t.title === t.badge ? '' : ' · ' + t.title}
          </option>
        ))}
        {canEnd !== undefined && (
          <option disabled={!canEnd} value={count}>
            {count} / {count} · {ja ? '質疑応答' : 'Live Q&A overview'}
          </option>
        )}
      </select>
      <button
        aria-label="Next slide"
        disabled={page >= count || (page === deck.count && !canEnd)}
        onClick={() => go(page + 1)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}
export function Connect({
  connect,
  talks,
  active,
  live,
  initial = '',
  loading,
}: {
  connect: (v: string | File, slot?: string, useText?: boolean) => void;
  talks: TalkConfig[];
  active: boolean;
  live: boolean;
  initial?: string;
  loading: boolean;
}) {
  const [useText, setText] = useState(true);
  const [slot, assign] = useState('');
  const [link, set] = useState(driveId(initial) ? initial : '');
  const [file, choose] = useState<File>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, drag] = useState(false);
  const body = (
    <form
      className="deck-connect"
      onSubmit={(e) => {
        e.preventDefault();
        if (!loading && (file || driveId(link.trim()))) connect(file || link.trim(), slot, useText);
      }}
    >
      <button
        className={'drop-pdf' + (dragging ? ' over' : '')}
        type="button"
        onClick={() => fileInput.current?.click()}
        disabled={loading}
        onDragOver={(e) => {
          e.preventDefault();
          drag(true);
        }}
        onDragLeave={() => drag(false)}
        onDrop={(e) => {
          e.preventDefault();
          drag(false);
          if (!loading && e.dataTransfer.files[0]) choose(e.dataTransfer.files[0]);
        }}
      >
        <FileUp size={27} strokeWidth={1.5} />
        <strong>{file?.name || 'Choose a PDF'}</strong>
        <small>{file ? 'Choose another file' : 'or drop it here'}</small>
      </button>
      <input
        type="file"
        accept="application/pdf"
        hidden
        ref={fileInput}
        onChange={(e) => {
          if (e.target.files?.[0]) choose(e.target.files[0]);
          e.target.value = '';
        }}
      />
      {file ? (
        <button className="link" type="button" onClick={() => choose(undefined)}>
          Remove file
        </button>
      ) : import.meta.env.MODE === 'demo' ? null : (
        <label>
          Or use a Google Drive PDF
          <input
            type="url"
            className="input"
            aria-label="Google Drive PDF link"
            placeholder="Paste a downloadable Drive link"
            value={link}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      )}
      {live && (
        <>
          <label className="pick">
            <input type="checkbox" checked={useText} onChange={(e) => setText(e.target.checked)} />
            Use slide text for answers. Relevant excerpts go to Gemini. Images require separate approval.
          </label>
          <details>
            <summary>Match to an agenda talk (optional)</summary>
            <select
              aria-label="Presentation slot"
              className="input"
              value={slot}
              onChange={(e) => assign(e.target.value)}
            >
              <option value="">Use PDF title</option>
              {talks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.badge} · {t.title}
                </option>
              ))}
            </select>
          </details>
        </>
      )}
      <button
        type="submit"
        className="btn btn-primary"
        disabled={(!file && !driveId(link.trim())) || loading}
      >
        {loading ? 'Opening…' : live ? 'Share with room' : 'Open for practice'}
      </button>
      <small>
        {live
          ? 'Attendees can save a copy. Only share files you can distribute. Uploaded files stay in room storage for up to 24 hours.'
          : 'Only visible to you. Practice questions stay out of live rooms.'}
      </small>
      {active && (
        <button type="button" className="link" disabled={loading} onClick={() => connect('')}>
          Disconnect
        </button>
      )}
    </form>
  );
  return active ? (
    <details className="settings change-deck">
      <summary>
        Change slides · {import.meta.env.MODE === 'demo' ? 'Local PDF' : 'PDF or Google Drive'}
      </summary>
      {body}
    </details>
  ) : (
    <section className="card add-deck">
      <h2>Add your slides</h2>
      {body}
    </section>
  );
}
export function Viewer(
  props: Display & {
    ja?: boolean;
    preview?: () => void;
    startFull?: boolean;
    end?: () => void;
    signals?: import('../types').Submission[];
    auto?: boolean;
    presentCard?: (card?: import('../utils/pages').StageState['card']) => void;
    card?: import('../utils/pages').StageState['card'];
    host: boolean;
    slides: SlideItem[];
    edit?: () => void;
    follow?: () => void;
  },
) {
  const { host, deck, page, go, edit, follow } = props;
  const [full, setFull] = useState(!!props.startFull);
  const ja = props.ja;
  const onFinal = !!props.card && !follow && !host;
  const shownPage = onFinal ? deck.count + 1 : page;
  function advance(n: number) {
    if (n > deck.count && !host) {
      if (props.card) follow?.();
      else props.preview?.();
      return;
    }
    if (n > deck.count && host) {
      props.end?.();
      return;
    }
    go(n);
  }
  useEffect(() => {
    if (!full) return;
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setFull(false);
      if (e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight' && !onFinal) advance(shownPage + 1);
      if (e.key === 'ArrowLeft') {
        if (shownPage > 1) go(shownPage - 1);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [full, shownPage, go, deck, props.end, props.card, follow]);

  return (
    <section className="projection pdf-view">
      <div className="between">
        <h3>
          {host
            ? 'Stage screen'
            : follow
              ? ja
                ? '選択中のスライド'
                : 'Selected slide'
              : ja
                ? '登壇者の画面'
                : 'Following stage'}
        </h3>
        {host ? (
          <button className="link" onClick={edit}>
            <Pencil size={14} /> Edit slides
          </button>
        ) : follow ? (
          <button className="link" onClick={follow}>
            {ja ? '登壇者の画面に戻る' : 'Follow stage'}
          </button>
        ) : (
          <small>{props.talks[page - 1]?.speaker}</small>
        )}
      </div>
      <div className={'project' + (full ? ' presenting' : '')}>
        {!host && props.card && !follow ? (
          <div className="public-qa" lang={ja ? 'ja' : 'en'}>
            <small>{props.card.label}</small>
            <h3>{props.card.title}</h3>
            <Countdown deadline={props.card.deadline} />
            {props.card.overview ? (
              <OverviewGrid full={full} ja={ja} content={JSON.stringify(props.card.bullets)}>
                {props.card.bullets.map((bullet, i) => {
                  const { meta, question, answer } = overviewParts(bullet);
                  return (
                    <article key={i}>
                      {meta && <small>{meta}</small>}
                      <strong>{question}</strong>
                      {answer && <span className="qa-copy">{answer}</span>}
                    </article>
                  );
                })}
              </OverviewGrid>
            ) : (
              props.card.bullets.map((b, i) => (
                <p key={i} className="qa-copy">
                  {b}
                </p>
              ))
            )}
          </div>
        ) : (
          <Art {...props} key={deck.key + page} />
        )}
        {host && <Signal items={props.signals || []} talkId={pageId(deck, page)} />}
        <Pager
          {...props}
          page={shownPage}
          go={advance}
          canEnd={host || !!props.card || !!props.preview}
        />
        <div className="between player">
          {host ? (
            <button onClick={props.end}>Slide {deck.count + 1} · Live Q&A →</button>
          ) : props.preview ? (
            <button onClick={props.preview}>
              {props.card
                ? ja
                  ? 'スライドに戻る'
                  : 'Back to slides'
                : ja
                  ? '質疑応答を見る'
                  : 'Preview Q&A'}
            </button>
          ) : (
            <span>
              {ja ? '質問先のスライド' : 'Questions go to slide'} {page}
            </span>
          )}
          <button onClick={() => setFull(!full)}>
            {full ? <X size={15} /> : <Maximize size={15} />}
            {full ? (ja ? '閉じる' : 'Exit') : host ? 'Present' : ja ? '拡大' : 'Expand'}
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
        {!props.rewrite && (
          <details className="settings">
            <summary>Try sample edit</summary>
            <p>Practice adds a local caption. Join live as host for custom AI edits.</p>
            <button
              className="btn"
              type="button"
              onClick={() => add('Key idea · ' + props.talks[page - 1].title)}
            >
              Add sample caption
            </button>
          </details>
        )}
      </aside>
    </fieldset>
  );
}
