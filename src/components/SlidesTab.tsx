import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Trash2,
  Undo2,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { EventConfig, SlideItem, SlideType } from '../types';
import { downloadBlob, exportSlidesMarkdown, exportSlidesStandaloneHtml } from '../utils/exporters';

interface SlidesTabProps {
  insert?: (slide: SlideItem) => void;
  initialTalk?: string;
  config: EventConfig;
  mode: 'replay' | 'live';
  slides: SlideItem[];
  onChangeSlides: (next: SlideItem[], recordUndo?: boolean) => void;
  onUndo: () => void;
  canUndo: boolean;
  onAiEdit: (instruction: string) => Promise<void>;
  onResyncFromTriage: () => Promise<void>;
  onGenerateMcAudio: (script: string) => Promise<void>;
  mcAudio?: {
    mimeType: string;
    dataUrl?: string;
    publicUrl?: string;
    script: string;
    model: string;
  };
  lastAiSummary?: string;
  busy: boolean;
}

const AI_PRESETS = [
  'Shorten Talk 2 Q&A to 3 crisp bullets with Japanese headings and a warmer tone.',
  'Add a "60-Second Builder Recap" slide summarizing the top 3 takeaways in EN + JP.',
  'Make the Konshinkai slide more playful and invite beginners to share one weekend idea.',
];

export function SlidesTab({
  insert,
  initialTalk,
  config,
  mode,
  slides,
  onChangeSlides,
  onUndo,
  canUndo,
  onAiEdit,
  onResyncFromTriage,
  onGenerateMcAudio,
  mcAudio,
  lastAiSummary,
  busy,
}: SlidesTabProps) {
  const [selectedIdx, setSelectedIdx] = useState(() =>
    initialTalk
      ? Math.max(
          0,
          slides.findIndex((s) => s.talkId === initialTalk && s.type === 'qa'),
        )
      : 0,
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [dictating, setDictating] = useState(false);
  const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  function dictate() {
    const speech = new Speech();
    speech.lang = navigator.language;
    speech.onresult = (e: any) =>
      setAiPrompt((prev) => [prev, e.results[0][0].transcript].filter(Boolean).join(' '));
    speech.onend = () => setDictating(false);
    speech.start();
    setDictating(true);
  }
  const [aiPrompt, setAiPrompt] = useState('');
  const [ttsScript, setTtsScript] = useState(
    mcAudio?.script ||
      `Thank you for joining ${config.title}. 皆さん、ありがとうございました！ Enjoy the konshinkai!`,
  );

  const safeIdx = Math.min(Math.max(0, selectedIdx), Math.max(0, slides.length - 1));
  const activeSlide = slides[safeIdx];

  const visible = slides.map((s, i) => (s.hidden ? -1 : i)).filter((i) => i >= 0);
  function present() {
    if (!visible.length) return;
    if (activeSlide.hidden) setSelectedIdx(visible[0]);
    setFullscreen(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  }

  function exitPresenter() {
    setFullscreen(false);
    if (document.fullscreenElement) void document.exitFullscreen();
  }

  useEffect(() => {
    function onChange() {
      if (!document.fullscreenElement) setFullscreen(false);
    }
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (!fullscreen && (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')) return;
      if (e.key === 'ArrowRight') {
        setSelectedIdx(
          fullscreen
            ? (visible.find((i) => i > safeIdx) ?? safeIdx)
            : Math.min(slides.length - 1, safeIdx + 1),
        );
      } else if (e.key === 'ArrowLeft') {
        setSelectedIdx(
          fullscreen
            ? ([...visible].reverse().find((i) => i < safeIdx) ?? safeIdx)
            : Math.max(0, safeIdx - 1),
        );
      } else if (e.key === 'Escape' && fullscreen) {
        exitPresenter();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slides, safeIdx, fullscreen]);

  function updateActive(patch: Partial<SlideItem>) {
    if (!activeSlide) return;
    const next = slides.map((s, i) => (i === safeIdx ? { ...s, ...patch } : s));
    onChangeSlides(next, true);
  }

  function addBlankSlide() {
    const newSlide: SlideItem = {
      id: `slide-custom-${Date.now().toString(36)}`,
      type: 'custom',
      badge: 'CUSTOM SLIDE',
      title: 'New Slide Title',
      titleJa: '新しいスライド',
      subtitle: 'Edit inline or use AI Edit-by-Prompt below.',
      bullets: ['Point one', 'Point two'],
      speakerNotes: '',
    };
    const next = [...slides];
    next.splice(safeIdx + 1, 0, newSlide);
    onChangeSlides(next, true);
    setSelectedIdx(safeIdx + 1);
  }

  function duplicateSlide() {
    if (!activeSlide) return;
    const copy: SlideItem = {
      ...activeSlide,
      id: `slide-copy-${Date.now().toString(36)}`,
      title: `${activeSlide.title} (Copy)`,
    };
    const next = [...slides];
    next.splice(safeIdx + 1, 0, copy);
    onChangeSlides(next, true);
    setSelectedIdx(safeIdx + 1);
  }

  function deleteSlide() {
    if (slides.length <= 1) return;
    const next = slides.filter((_, i) => i !== safeIdx);
    onChangeSlides(next, true);
    setSelectedIdx(Math.max(0, safeIdx - 1));
  }

  function moveSlide(dir: -1 | 1) {
    const target = safeIdx + dir;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    const [item] = next.splice(safeIdx, 1);
    next.splice(target, 0, item);
    onChangeSlides(next, true);
    setSelectedIdx(target);
  }

  async function handleRunAiEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!aiPrompt.trim() || busy) return;
    await onAiEdit(aiPrompt.trim());
    setAiPrompt('');
  }

  const audioSrc = mcAudio?.dataUrl || mcAudio?.publicUrl;

  return (
    <div className="stack-md">
      {/* Top Action Toolbar */}
      <div className="card" style={{ padding: '12px 16px' }}>
        <div className="row-between">
          <div className="row">
            <button className="btn btn-sm btn-primary" onClick={present} disabled={!visible.length}>
              <Maximize2 size={13} /> Present Fullscreen
            </button>
            {insert && activeSlide && !activeSlide.hidden && (
              <button className="btn btn-sm btn-primary" onClick={() => insert(activeSlide)}>
                Insert into original deck
              </button>
            )}
            <button className="btn btn-sm" onClick={onResyncFromTriage} disabled={busy}>
              <RefreshCw size={13} /> Resume auto-update
            </button>
            <button className="btn btn-sm" onClick={addBlankSlide}>
              <Plus size={13} /> Blank Slide
            </button>
            <button className="btn btn-sm btn-ghost" onClick={onUndo} disabled={!canUndo}>
              <Undo2 size={13} /> Undo
            </button>
          </div>
          <div className="row">
            <button
              className="btn btn-sm"
              onClick={() =>
                downloadBlob(
                  exportSlidesStandaloneHtml(slides, config),
                  'loopback-deck.html',
                  'text/html',
                )
              }
            >
              <Download size={13} /> HTML Deck
            </button>
            <button
              className="btn btn-sm"
              onClick={() =>
                downloadBlob(exportSlidesMarkdown(slides, config), 'loopback-deck.md', 'text/markdown')
              }
            >
              <Download size={13} /> Markdown
            </button>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() =>
                downloadBlob(
                  JSON.stringify({ event: config.title, slides }, null, 2),
                  'loopback-deck.json',
                  'application/json',
                )
              }
            >
              Private JSON · includes notes
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Slide Thumbnails + Stage/Editor */}
      <div className="slides-layout">
        {/* Left Rail */}
        <div className="card" style={{ padding: 12 }}>
          <div className="label" style={{ marginBottom: 8 }}>
            Deck ({slides.length} slides)
          </div>
          <div className="stack-sm" style={{ maxHeight: 680, overflowY: 'auto' }}>
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                className={`slide-thumb ${idx === safeIdx ? 'active' : ''} ${
                  s.hidden ? 'hidden-slide' : ''
                }`}
                onClick={() => setSelectedIdx(idx)}
              >
                <div className="row-between">
                  <span
                    style={{
                      fontFamily: 'var(--mono)',
                      fontSize: 10,
                      color: idx === safeIdx ? 'var(--accent)' : 'var(--text-dim)',
                      fontWeight: 700,
                    }}
                  >
                    #{idx + 1} · {s.type.toUpperCase()}
                  </span>
                  {s.hidden && <EyeOff size={11} color="#94a3b8" />}
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.3 }}>{s.title}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Center/Right: Preview + Inline Editor + AI Edit */}
        <div className="stack-md">
          {activeSlide && (
            <div className={`slide-stage ${fullscreen ? 'fullscreen' : ''}`}>
              <div className="row-between">
                <span className="badge badge-cyan">{activeSlide.badge}</span>
                {fullscreen && (
                  <button
                    className="btn btn-sm"
                    onClick={exitPresenter}
                    style={{ background: 'rgba(15,21,33,0.85)' }}
                  >
                    <Minimize2 size={13} /> Exit (ESC)
                  </button>
                )}
              </div>
              <h1 className="slide-stage-title">{activeSlide.title}</h1>
              {activeSlide.titleJa && <div className="slide-stage-ja">{activeSlide.titleJa}</div>}
              {activeSlide.subtitle && (
                <div className="slide-stage-sub">
                  {activeSlide.subtitle}
                  {activeSlide.subtitleJa && (
                    <div style={{ opacity: 0.78, marginTop: 3 }}>{activeSlide.subtitleJa}</div>
                  )}
                </div>
              )}
              <ul className="slide-bullets">
                {activeSlide.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>

              {activeSlide.hasAudioWrapup && audioSrc && (
                <div
                  style={{
                    marginTop: 18,
                    padding: '10px 14px',
                    borderRadius: 12,
                    background: 'rgba(94,234,212,0.08)',
                    border: '1px solid rgba(94,234,212,0.28)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="badge badge-cyan">
                    <Volume2 size={12} /> Bilingual MC Wrap-Up
                  </span>
                  <audio controls src={audioSrc} style={{ height: 32, flex: 1, minWidth: 200 }} />
                </div>
              )}

              <div
                style={{
                  position: 'absolute',
                  right: 18,
                  bottom: 14,
                  fontFamily: 'var(--mono)',
                  fontSize: 11,
                  color: 'var(--text-dim)',
                }}
              >
                {fullscreen ? visible.indexOf(safeIdx) + 1 : safeIdx + 1} /{' '}
                {fullscreen ? visible.length : slides.length} · loopback
              </div>
            </div>
          )}

          {/* Slide Navigation + Actions */}
          <div className="row-between">
            <div className="row">
              <button
                className="btn btn-sm"
                onClick={() => setSelectedIdx(Math.max(0, safeIdx - 1))}
                disabled={safeIdx === 0}
              >
                <ChevronLeft size={14} /> Prev
              </button>
              <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--text-muted)' }}>
                Slide {safeIdx + 1} / {slides.length}
              </span>
              <button
                className="btn btn-sm"
                onClick={() => setSelectedIdx(Math.min(slides.length - 1, safeIdx + 1))}
                disabled={safeIdx >= slides.length - 1}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
            {activeSlide && (
              <div className="row">
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => moveSlide(-1)}
                  disabled={safeIdx === 0}
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => moveSlide(1)}
                  disabled={safeIdx >= slides.length - 1}
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={duplicateSlide}
                  title="Duplicate slide"
                >
                  <Copy size={13} />
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => updateActive({ hidden: !activeSlide.hidden })}
                  title={activeSlide.hidden ? 'Show slide' : 'Hide slide'}
                >
                  {activeSlide.hidden ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <button
                  className="btn btn-sm btn-danger"
                  onClick={deleteSlide}
                  disabled={slides.length <= 1}
                  title="Delete slide"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )}
          </div>

          {/* AI Edit-by-Prompt Card */}
          <div className="card" style={{ borderColor: 'rgba(129,140,248,0.38)' }}>
            <h3 className="card-title">
              <Wand2 size={15} color="#3348ce" />
              Edit with Agent
            </h3>
            {mode === 'replay' ? (
              <>
                <p className="card-sub">
                  Practice uses a local example. Join live as host for a custom AI prompt.
                </p>
                <button
                  className="btn"
                  disabled={!activeSlide}
                  onClick={() =>
                    onChangeSlides(
                      slides.map((s) =>
                        s === activeSlide
                          ? { ...s, title: 'Key idea · ' + s.title, bullets: s.bullets.slice(0, 3) }
                          : s,
                      ),
                      true,
                    )
                  }
                >
                  Try sample edit · Undo available
                </button>
              </>
            ) : (
              <>
                <p className="card-sub">
                  Update the structured slide JSON via Gemini with one instruction — full Undo supported.
                </p>
                <form onSubmit={handleRunAiEdit} className="row" style={{ alignItems: 'stretch' }}>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 260 }}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder='e.g., "Shorten Talk 2 Q&A to 3 crisp bullets with Japanese headings and a warmer tone"'
                  />
                  {Speech && mode === 'live' && (
                    <button type="button" className="btn" disabled={dictating || busy} onClick={dictate}>
                      {dictating ? 'Listening…' : 'Dictate'}
                    </button>
                  )}
                  <button type="submit" className="btn btn-indigo" disabled={busy || !aiPrompt.trim()}>
                    {busy ? <Loader2 size={14} className="spin" /> : <Wand2 size={14} />}
                    Apply AI Edit
                  </button>
                </form>
                <div className="chips" style={{ marginTop: 10 }}>
                  {AI_PRESETS.map((p) => (
                    <button key={p} type="button" className="chip" onClick={() => setAiPrompt(p)}>
                      {p}
                    </button>
                  ))}
                </div>
              </>
            )}
            {lastAiSummary && (
              <div style={{ marginTop: 10, fontSize: 12, color: '#3043a2' }}>
                Last AI edit: {lastAiSummary}
              </div>
            )}
          </div>

          {/* Inline Manual Editor */}
          {activeSlide && (
            <div className="card">
              <h3 className="card-title">Edit slide</h3>
              <p className="card-sub">Edit any field directly — projector preview updates instantly.</p>
              <div className="stack-md">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: 12 }}>
                  <div>
                    <label className="label">Badge</label>
                    <input
                      className="input"
                      value={activeSlide.badge}
                      onChange={(e) => updateActive({ badge: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label">Slide Type</label>
                    <select
                      className="select"
                      value={activeSlide.type}
                      onChange={(e) => updateActive({ type: e.target.value as SlideType })}
                    >
                      {(
                        [
                          'title',
                          'qa',
                          'answers',
                          'themes',
                          'konshinkai',
                          'takeaway',
                          'custom',
                        ] as SlideType[]
                      ).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label className="label">Title (EN)</label>
                    <input
                      className="input"
                      value={activeSlide.title}
                      onChange={(e) => updateActive({ title: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label">Title (JP)</label>
                    <input
                      className="input"
                      value={activeSlide.titleJa || ''}
                      onChange={(e) => updateActive({ titleJa: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label className="label">Subtitle (EN)</label>
                    <input
                      className="input"
                      value={activeSlide.subtitle || ''}
                      onChange={(e) => updateActive({ subtitle: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label">Subtitle (JP)</label>
                    <input
                      className="input"
                      value={activeSlide.subtitleJa || ''}
                      onChange={(e) => updateActive({ subtitleJa: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <label className="label">Bullets (one per line)</label>
                  <textarea
                    className="textarea"
                    rows={5}
                    value={activeSlide.bullets.join('\n')}
                    onChange={(e) =>
                      updateActive({
                        bullets: e.target.value.split('\n'),
                      })
                    }
                  />
                </div>

                <div>
                  <label className="label">Speaker Notes</label>
                  <textarea
                    className="textarea"
                    rows={2}
                    value={activeSlide.speakerNotes}
                    onChange={(e) => updateActive({ speakerNotes: e.target.value })}
                  />
                </div>

                {activeSlide.type === 'takeaway' && (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: 'var(--bg-elev)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div className="row-between" style={{ marginBottom: 8 }}>
                      <label className="label" style={{ margin: 0 }}>
                        Closing audio
                      </label>
                      {mcAudio && <span className="badge badge-cyan">{mcAudio.model}</span>}
                    </div>
                    <div className="row" style={{ alignItems: 'stretch' }}>
                      <input
                        className="input"
                        style={{ flex: 1, minWidth: 240 }}
                        value={ttsScript}
                        onChange={(e) => setTtsScript(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={busy || mode === 'replay'}
                        onClick={() => onGenerateMcAudio(ttsScript)}
                      >
                        <Volume2 size={13} /> Generate MC Audio
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
