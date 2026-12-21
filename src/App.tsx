import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, LogOut, PackageOpen, X } from 'lucide-react';
import rawSnapshot from './data/demo-snapshot.json';
import type {
  AggregationResult,
  BuildBrief,
  DemoSnapshot,
  SlideItem,
  Submission,
  UsageRecord,
  RouteLane,
} from './types';
import {
  aiEditSlides,
  fetchHealth,
  type HealthResponse,
  type RoomView,
  readRoom,
  generateBuildBrief,
  generateMcAudio,
  generateStarterDemo,
  runAggregate,
  submitSignal,
} from './utils/api';
import { buildSlidesFromClusters } from './utils/slides';
import { tryQuestion } from './utils/demo';
import { CollectTab } from './components/CollectTab';
import { TriageTab } from './components/TriageTab';
import { SlidesTab } from './components/SlidesTab';
import { BuildPackTab } from './components/BuildPackTab';
import { Agenda, Questions, Stage, type Edit } from './components/Session';

const snapshot = rawSnapshot as unknown as DemoSnapshot;
type View = 'ask' | 'host' | 'pack' | 'editor';
const initialRole = location.hash === '#host' ? 'host' : 'ask';
const localDeck = import.meta.env.DEV ? import.meta.env.VITE_LOCAL_DECK || '' : '';

export default function App() {
  const [health, setHealth] = useState<HealthResponse>();
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');
  const [live, setLive] = useState<{ passcode: string; host: boolean }>();
  const [view, setView] = useState<View>(initialRole);
  const host = view === 'host' || view === 'editor';
  const mode = live ? 'live' : 'replay';
  const config = live && health ? health.eventConfig : snapshot.eventConfig;
  const passcode = live?.passcode || '';
  const [alias, setAlias] = useState(snapshot.eventConfig.demoAliases[0]);
  const [talkId, setTalkId] = useState('');
  const [original, setOriginal] = useState(sessionStorage.getItem('loopback-pdf') ?? localDeck);
  const [submissions, setSubmissions] = useState<Submission[]>(snapshot.submissions);
  const [aggregation, setAggregation] = useState<AggregationResult>(snapshot.aggregation);
  const [hostSteer, setHostSteer] = useState(snapshot.hostSteer);
  const [slides, setSlides] = useState<SlideItem[]>(snapshot.deck.slides);
  const [undoStack, setUndoStack] = useState<SlideItem[][]>([]);
  const [lastAiSummary, setLastAiSummary] = useState<string>();
  const [briefs, setBriefs] = useState<BuildBrief[]>(snapshot.briefs);
  const [mcAudio, setMcAudio] = useState(snapshot.mcAudio);
  const [usageLog, setUsageLog] = useState<UsageRecord[]>(snapshot.usageLog);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [highlight, setHighlight] = useState('');
  const version = useRef(0);
  const currentSlides = useRef(snapshot.deck.slides);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (notice?.kind !== 'info') return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  function show(next: View) {
    setView(next);
    setNotice(null);
    window.scrollTo(0, 0);
  }
  function flash(kind: 'info' | 'error', text: string) {
    setNotice({ kind, text });
  }

  function refreshDeck(result: AggregationResult, event = config, force = false) {
    const next = buildSlidesFromClusters(
      result.clusters,
      result.emergingThemes,
      event,
      Boolean(mcAudio),
    );
    currentSlides.current = next;
    if (!paused || force) setSlides(next);
  }

  function applyRoom(room: RoomView, first = false) {
    const result = {
      clusters: room.clusters,
      emergingThemes: room.emergingThemes,
      usage: room.usage,
      updatedAt: room.updatedAt,
    };
    setSubmissions(room.submissions);
    setPending(room.pending);
    setAggregation(result);
    if (room.host) refreshDeck(result, health?.eventConfig, first);
    if (first) {
      setHostSteer(room.hostSteer || '');
      if (room.original) setOriginal(room.original);
    }
  }

  // Polling is read-only unless the server reports new approved submissions.
  // A room lease coalesces work when multiple participants notice the same batch.
  useEffect(() => {
    if (!live || busy || retry) return;
    let cancelled = false;
    let timer: number;
    async function poll(sync: boolean) {
      const request = version.current;
      try {
        const room = await readRoom(passcode, sync ? { action: 'sync' } : {});
        if (cancelled || request !== version.current) return;
        applyRoom(room);
        timer = window.setTimeout(() => poll(room.pending), room.pending ? 2400 : 5500);
      } catch {
        if (cancelled) return;
        setRetry(true);
      }
    }
    timer = window.setTimeout(() => poll(pending), pending ? 400 : 1600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [live, busy, paused, mcAudio, retry]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !health) return;
    setBusy(true);
    try {
      const room = await readRoom(code);
      setLive({ passcode: code, host: room.host });
      setAlias('builder-' + crypto.randomUUID().slice(0, 5));
      setJoining(false);
      setCode('');
      setBriefs([]);
      setMcAudio(undefined);
      setUsageLog([]);
      setUndoStack([]);
      setPaused(false);
      setTalkId('');
      setHighlight('');
      applyRoom(room, true);
      show(room.host ? 'host' : 'ask');
    } catch (err: any) {
      flash('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  async function send(input: {
    talkId: string;
    rawInput?: string;
    audioBase64?: string;
    audioMimeType?: string;
  }) {
    if (busy) return false;
    setBusy(true);
    setRetry(false);
    setNotice(null);
    version.current++;
    try {
      const name = alias.trim();
      if (!/^[\p{L}\p{N}_-]{1,32}$/u.test(name))
        throw new Error('Use letters, digits, hyphens or underscores in your alias.');
      setAlias(name);
      let item: Submission;
      if (!live) {
        const demo = tryQuestion(input.rawInput || '', input.talkId, name, config);
        item = demo.item;
        if (!demo.held) {
          const result = { ...aggregation, clusters: [demo.cluster, ...aggregation.clusters] };
          setAggregation(result);
          refreshDeck(result);
        }
      } else {
        item = (await submitSignal({ ...input, passcode, alias: name })).submission;
        setPending(item.guard.guard_action !== 'quarantine_host_only');
      }
      if (!live || item.guard.guard_action !== 'quarantine_host_only')
        setSubmissions((prev) => [item, ...prev]);
      setHighlight(item.id);
      if (item.guard.guard_action === 'quarantine_host_only')
        flash('info', 'Held for review. This won’t appear on stage.');
      else
        flash(
          'info',
          live
            ? 'Question received. We’ll update its destination here.'
            : 'Added to the demo stage. Switch to Host to see it.',
        );
      return true;
    } catch (err: any) {
      flash('error', err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const edit: Edit = async (ids, field, value) => {
    if (live) {
      if (busy) return;
      setBusy(true);
      version.current++;
      try {
        applyRoom(await readRoom(passcode, { action: 'override', field, value, ids }));
      } catch (err: any) {
        flash('error', err.message);
      } finally {
        setBusy(false);
      }
      return;
    }
    const result: AggregationResult = {
      ...aggregation,
      clusters: aggregation.clusters.flatMap((c) => {
        const selected = c.sourceSubmissionIds.filter((id) => ids.includes(id));
        if (!selected.length) return [c];
        if (field === 'reply')
          return [
            { ...c, hostReply: value, status: value ? ('answered' as const) : ('unresolved' as const) },
          ];
        const route = (value ||
          snapshot.aggregation.clusters.find((t) => t.sourceSubmissionIds.includes(selected[0]))
            ?.decision.route ||
          'stage_qa') as RouteLane;
        const group = (sourceSubmissionIds: string[], lane: RouteLane) => {
          const askedByAliases = [
            ...new Set(
              submissions.filter((s) => sourceSubmissionIds.includes(s.id)).map((s) => s.alias),
            ),
          ];
          return {
            ...c,
            id: sourceSubmissionIds[0],
            sourceSubmissionIds,
            askedByAliases,
            askedByCount: askedByAliases.length,
            decision: { ...c.decision, route: lane },
          };
        };
        const other = c.sourceSubmissionIds.filter((id) => !ids.includes(id));
        return [group(selected, route), ...(other.length ? [group(other, c.decision.route)] : [])];
      }),
    };
    setAggregation(result);
    refreshDeck(result);
  };

  async function handleReaggregate() {
    setBusy(true);
    try {
      const result = await runAggregate({ passcode, hostSteer, existingClusters: aggregation.clusters });
      setAggregation(result);
      refreshDeck(result);
      flash('info', 'Updated the discussion groups.');
    } catch (err: any) {
      flash('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  function updateSlidesWithUndo(next: SlideItem[], recordUndo = true) {
    if (recordUndo) setUndoStack((prev) => [...prev.slice(-14), slides]);
    setPaused(true);
    setSlides(next);
  }
  function handleUndo() {
    if (!undoStack.length) return;
    setSlides(undoStack[undoStack.length - 1]);
    setUndoStack(undoStack.slice(0, -1));
    setPaused(true);
  }
  async function resume() {
    setUndoStack((prev) => [...prev.slice(-14), slides]);
    setSlides(currentSlides.current);
    setPaused(false);
  }
  async function handleAiEditSlides(instruction: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await aiEditSlides({ passcode, slides, instruction });
      updateSlidesWithUndo(res.slides, true);
      setLastAiSummary(`${instruction} — ${res.summary}`);
      if (res.usage) setUsageLog((prev) => [...prev, res.usage]);
      flash('info', `AI edit · ${res.usage.model} · ${res.summary}`);
    } catch (err: any) {
      flash('error', err.message || 'AI Slide edit failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateMcAudio(script: string) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await generateMcAudio({ passcode, script });
      const dataUrl = `data:${res.mimeType};base64,${res.audioBase64}`;
      setMcAudio({
        mimeType: res.mimeType,
        dataUrl,
        script: res.script,
        model: res.model,
      });
      updateSlidesWithUndo(
        slides.map((s) => (s.type === 'takeaway' ? { ...s, hasAudioWrapup: true } : s)),
        false,
      );
      if (res.usage) setUsageLog((prev) => [...prev, res.usage]);
      flash('info', `Generated bilingual MC wrap-up audio with ${res.model}.`);
    } catch (err: any) {
      flash('error', err.message || 'TTS generation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateBrief(targetAlias: string) {
    setBusy(true);
    setNotice(null);
    try {
      const { brief } = await generateBuildBrief({
        passcode,
        alias: targetAlias,
        consent: true,
      });
      setBriefs((prev) => [brief, ...prev.filter((b) => b.alias !== brief.alias)]);
      if (brief.usage) setUsageLog((prev) => [...prev, brief.usage]);
      flash('info', `Generated Build Brief for @${targetAlias} · ${brief.usage.model}`);
    } catch (err: any) {
      flash('error', err.message || 'Build brief generation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateStarterDemo(brief: BuildBrief) {
    setBusy(true);
    setNotice(null);
    try {
      const { starterDemo } = await generateStarterDemo({ passcode, brief });
      setBriefs((prev) => prev.map((b) => (b.id === brief.id ? { ...b, starterDemo } : b)));
      if (starterDemo.usage) setUsageLog((prev) => [...prev, starterDemo.usage]);
      flash('info', `Generated runnable starter demo: ${starterDemo.filename}`);
    } catch (err: any) {
      flash('error', err.message || 'Starter demo generation failed.');
    } finally {
      setBusy(false);
    }
  }

  const mine = submissions.filter(
    (s) => s.alias === alias.trim() && s.guard.guard_action !== 'quarantine_host_only',
  );
  const usage = live
    ? [...submissions.flatMap((s) => s.usage), ...aggregation.usage, ...usageLog]
    : usageLog;
  const spend = usage.reduce((a, u) => a + u.estimatedUsd, 0);
  const blocked = submissions.filter((s) => s.guard.guard_action === 'quarantine_host_only').length;
  return (
    <div className="shell">
      <header className="bar">
        <div className="wrap">
          <div className="wordmark">
            <svg width="37" height="34" viewBox="0 0 39 32" fill="none" aria-hidden="true">
              <path
                d="M17 22C9 30 2 25 3 18C4 10 10 5 16 9L24 22C30 29 36 21 36 14C36 6 28 4 23 10L16 21"
                stroke="currentColor"
                strokeWidth="5.3"
                strokeLinecap="round"
              />
            </svg>
            loopback
          </div>
          {!live ? (
            <nav className="roles" aria-label="Demo perspective">
              <button aria-pressed={!host} disabled={busy} onClick={() => show('ask')}>
                Audience
              </button>
              <button aria-pressed={host} disabled={busy} onClick={() => show('host')}>
                Host
              </button>
            </nav>
          ) : (
            <span className="role-live">
              <i />
              {live.host ? 'Host' : 'Audience'} · Live
            </span>
          )}
          <div className="entry">
            {!live ? (
              <>
                <span className="demo">Demo</span>
                <button
                  className="join"
                  onClick={() => {
                    setJoining(true);
                    setNotice(null);
                  }}
                >
                  Join live <ArrowRight size={15} />
                </button>
              </>
            ) : (
              <button
                className="join"
                disabled={busy}
                onClick={() => {
                  location.hash = '';
                  location.reload();
                }}
              >
                Leave <LogOut size={15} />
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap body">
        {retry && (
          <div className="feedback error" role="status">
            Couldn’t update the room. Your submitted questions are saved.
            <button onClick={() => setRetry(false)}>Retry</button>
          </div>
        )}
        {notice && !joining && (
          <div className={'feedback ' + notice.kind} role="status">
            {notice.text}
            <button aria-label="Dismiss" onClick={() => setNotice(null)}>
              <X size={15} />
            </button>
          </div>
        )}
        {joining && (
          <div className="scrim" onClick={() => setJoining(false)}>
            <form
              className="join-box"
              role="dialog"
              aria-label="Join live"
              onClick={(e) => e.stopPropagation()}
              onSubmit={join}
            >
              <div className="between">
                <h2>Join live</h2>
                <button aria-label="Close" type="button" onClick={() => setJoining(false)}>
                  <X size={18} />
                </button>
              </div>
              {health?.liveConfigured ? (
                <>
                  <p>{health.eventConfig.title}</p>
                  <label>
                    Event or host code
                    <input
                      className="input"
                      type="password"
                      autoComplete="off"
                      required
                      autoFocus
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </label>
                  <small>Your code opens the right view. Only organizers use the host code.</small>

                  <button className="btn btn-primary" disabled={busy}>
                    Join room <ArrowRight size={16} />
                  </button>
                </>
              ) : (
                <p>This site is in demo mode. Ask the organizer for the live event link.</p>
              )}
              {notice && <span role="alert">{notice.text}</span>}
            </form>
          </div>
        )}
        {view === 'ask' && (
          <div className="columns">
            <div>
              <CollectTab
                {...{ config, mode, alias, talkId, setTalkId, busy }}
                onAliasChange={setAlias}
                onSubmitText={(talkId, rawInput) => send({ talkId, rawInput })}
                onSubmitAudio={async (talkId, audioBase64, audioMimeType) => {
                  await send({ talkId, audioBase64, audioMimeType });
                }}
              />
              <Questions items={mine} clusters={aggregation.clusters} {...{ config, edit, highlight }} />
              <button className="pack-link" onClick={() => show('pack')}>
                <PackageOpen size={22} />
                <span>
                  My build pack<small>Turn your questions into a starter project</small>
                </span>
                <ArrowRight size={18} />
              </button>
            </div>
            <Agenda
              {...{ config, talkId }}
              choose={(id) => {
                setTalkId(talkId === id ? '' : id);
                document.querySelector('textarea')?.focus();
              }}
            />
          </div>
        )}
        {view === 'host' && (
          <div className="columns host-columns">
            <div>
              <div className="eyebrow">
                Host <span>主催者</span> · {config.title}
              </div>
              <h1>Room questions</h1>
              <p className="quiet intro">
                {pending
                  ? 'Grouping new questions…'
                  : paused
                    ? 'Stage updates paused to protect your slide edits.'
                    : 'Similar questions are grouped automatically. Change a destination or reply when needed.'}
              </p>
              <TriageTab
                {...{ config, mode, submissions, aggregation, hostSteer, busy, edit }}
                onHostSteerChange={setHostSteer}
                onReaggregate={handleReaggregate}
              />
            </div>
            <div className="sticky">
              <Stage
                slides={slides}
                original={original}
                changeOriginal={(link) => {
                  setOriginal(link);
                  sessionStorage.setItem('loopback-pdf', link);
                }}
                editDeck={() => show('editor')}
              />
              <div className="between sync">
                <span>
                  <i />
                  {paused ? 'Manual slides' : pending ? 'Updating…' : 'Auto-update on'}
                </span>
                <button className="link" onClick={() => (paused ? resume() : setPaused(true))}>
                  {paused ? 'Resume' : 'Pause'}
                </button>
              </div>
              <details className="settings">
                <summary>
                  Room activity <ChevronDown size={14} />
                </summary>
                <p>
                  {submissions.length} received · {blocked} held ·{' '}
                  {submissions.filter((s) => s.guard.guard_action === 'mask_and_allow').length} masked
                </p>
                <p>
                  {usage
                    .reduce((a, u) => a + u.inputTokens + u.outputTokens + u.thoughtTokens, 0)
                    .toLocaleString()}{' '}
                  tokens · ≈ ${spend.toFixed(4)}
                </p>
                {!live && (
                  <p>
                    Recorded batch · {snapshot.metrics.avgGuardLatencyMs} ms mean guard time · 163.9 s
                    total
                  </p>
                )}
                {live && (
                  <p>
                    {health?.managed
                      ? 'Managed agent enabled · Google stores agent requests'
                      : 'Direct Gemini model calls'}
                  </p>
                )}
                {submissions
                  .filter((s) => s.guard.guard_action !== 'quarantine_host_only')
                  .map((s) => (
                    <p key={s.id}>
                      <b>{s.alias}</b> · {s.guard.model} · {s.guard.latencyMs} ms
                      <br />
                      {s.sanitizedInput}
                      <br />
                      <small>
                        Harassment {Math.round(s.guard.is_hate_or_harassment * 100)}% · PII{' '}
                        {Math.round(s.guard.has_pii_or_sensitive * 100)}% · Injection{' '}
                        {Math.round(s.guard.is_prompt_injection * 100)}%
                      </small>
                    </p>
                  ))}
              </details>
            </div>
          </div>
        )}
        {(view === 'pack' || view === 'editor') && (
          <button className="link back" onClick={() => show(host ? 'host' : 'ask')}>
            <ArrowLeft size={16} /> {host ? 'Host room' : 'My questions'}
          </button>
        )}
        {view === 'pack' && live && health?.managed && (
          <p className="feedback">Google stores managed agent requests for build packs.</p>
        )}
        {view === 'pack' && (
          <BuildPackTab
            {...{ config, mode, alias, submissions, briefs, busy }}
            onAliasChange={setAlias}
            onGenerateBrief={handleGenerateBrief}
            onGenerateStarterDemo={handleGenerateStarterDemo}
          />
        )}
        {view === 'editor' && (
          <>
            <div className="between editor-heading">
              <h1>Slide editor</h1>
              <small>
                {paused
                  ? 'Manual edits · Resume from the host room to restore automatic updates'
                  : 'Editing pauses stage updates'}
              </small>
            </div>
            <SlidesTab
              {...{ config, mode, slides, busy, mcAudio, lastAiSummary }}
              onChangeSlides={updateSlidesWithUndo}
              onUndo={handleUndo}
              canUndo={undoStack.length > 0}
              onAiEdit={handleAiEditSlides}
              onResyncFromTriage={resume}
              onGenerateMcAudio={handleGenerateMcAudio}
            />
          </>
        )}
      </main>
    </div>
  );
}
