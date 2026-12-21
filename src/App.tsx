import { useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  LayoutDashboard,
  MessageSquarePlus,
  Package,
  Presentation,
  Radio,
  History,
  ShieldAlert,
} from 'lucide-react';
import rawSnapshot from './data/demo-snapshot.json';
import type {
  AggregationResult,
  BuildBrief,
  DemoSnapshot,
  RouteLane,
  SlideItem,
  Submission,
  UsageRecord,
} from './types';
import {
  aiEditSlides,
  fetchHealth,
  type HealthResponse,
  readRoom,
  generateBuildBrief,
  generateMcAudio,
  generateStarterDemo,
  pushClustersToSlides,
  runAggregate,
  submitSignal,
} from './utils/api';
import { buildSlidesFromClusters } from './utils/slides';
import { CollectTab } from './components/CollectTab';
import { TriageTab } from './components/TriageTab';
import { SlidesTab } from './components/SlidesTab';
import { BuildPackTab } from './components/BuildPackTab';

const snapshot = rawSnapshot as unknown as DemoSnapshot;

type TabKey = 'collect' | 'triage' | 'slides' | 'build';

export default function App() {
  const [mode, setMode] = useState<'replay' | 'live'>('replay');
  const [health, setHealth] = useState<HealthResponse>();
  const [joining, setJoining] = useState(false);
  const [host, setHost] = useState(true);
  const liveAvailable = health?.liveConfigured;
  const config = mode === 'live' && health ? health.eventConfig : snapshot.eventConfig;
  const [tab, setTab] = useState<TabKey>('collect');
  const [passcode, setPasscode] = useState('');
  const [alias, setAlias] = useState(snapshot.eventConfig.demoAliases[0] || 'builder-07');

  const [submissions, setSubmissions] = useState<Submission[]>(snapshot.submissions);
  const [aggregation, setAggregation] = useState<AggregationResult>(snapshot.aggregation);
  const [hostSteer, setHostSteer] = useState(snapshot.hostSteer || '');
  const [slides, setSlides] = useState<SlideItem[]>(snapshot.deck.slides);
  const [undoStack, setUndoStack] = useState<SlideItem[][]>([]);
  const [lastAiSummary, setLastAiSummary] = useState<string | undefined>(
    snapshot.deck.lastAiInstruction
  );
  const [briefs, setBriefs] = useState<BuildBrief[]>(snapshot.briefs);
  const [mcAudio, setMcAudio] = useState(snapshot.mcAudio);
  const [usageLog, setUsageLog] = useState<UsageRecord[]>(snapshot.usageLog || []);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchHealth().then(setHealth).catch(() => setHealth(undefined));
  }, []);

  function switchMode(next: 'replay' | 'live') {
    if (busy) return;
    setNotice(null);
    if (next === 'live') {
      if (!liveAvailable) return flash('info', 'Replay is available. Live needs a configured server. See README → Hosting.');
      if (mode === 'replay') setJoining(true);
      return;
    }
    setJoining(false);
    setPasscode('');
    if (mode === 'replay') return;
    setHost(true);
    setMode('replay');
    setTab('collect');
    setAlias(snapshot.eventConfig.demoAliases[0]);
    setSubmissions(snapshot.submissions);
    setAggregation(snapshot.aggregation);
    setHostSteer(snapshot.hostSteer);
    setSlides(snapshot.deck.slides);
    setUndoStack([]);
    setLastAiSummary(snapshot.deck.lastAiInstruction);
    setBriefs(snapshot.briefs);
    setMcAudio(snapshot.mcAudio);
    setUsageLog(snapshot.usageLog);
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (!health || busy) return;
    setBusy(true);
    try {
      const room = await readRoom(passcode);
      setHost(room.host);
      setJoining(false);
      setMode('live');
      setTab('collect');
      setAlias('builder-' + crypto.randomUUID().slice(0, 6));
      setSubmissions(room.submissions);
      setAggregation({clusters: room.clusters, emergingThemes: [], usage: [], updatedAt: new Date().toISOString()});
      setHostSteer('');
      setSlides(room.host ? buildSlidesFromClusters(room.clusters, [], health.eventConfig) : []);
      setUndoStack([]);
      setLastAiSummary(undefined);
      setBriefs([]);
      setMcAudio(undefined);
      setUsageLog(room.submissions.flatMap(s => s.usage));
      flash('info', room.host ? 'Host connected. Refresh the inbox to see new questions, then run triage.' : 'Joined. Keep this tab open to use your questions in Build Pack.');
    } catch (err: any) {
      flash('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  async function refreshInbox() {
    const room = await readRoom(passcode);
    setSubmissions(room.submissions);
    setUsageLog(prev => [...room.submissions.flatMap(s => s.usage),
      ...prev.filter(u => !['collector','safety_guard','safety_mask'].includes(u.stage))]);
  }

  const metrics = useMemo(() => {
    const blocked = submissions.filter((s) => s.guard.guard_action === 'quarantine_host_only').length;
    const masked = submissions.filter((s) => s.guard.guard_action === 'mask_and_allow').length;
    const totalUsd = usageLog.reduce((acc, u) => acc + (u.estimatedUsd || 0), 0);
    const totalTokens = usageLog.reduce(
      (acc, u) => acc + (u.inputTokens || 0) + (u.outputTokens || 0) + (u.thoughtTokens || 0),
      0
    );
    return {
      blocked,
      masked,
      totalUsd,
      totalTokens,
    };
  }, [submissions, usageLog]);

  function flash(kind: 'info' | 'error', text: string) {
    setNotice({ kind, text });
  }

  async function handleSubmitText(talkId: string, rawInput: string) {
    setBusy(true);
    setNotice(null);
    try {
      const { submission } = await submitSignal({ passcode, alias, talkId, rawInput });
      if (host || submission.guard.guard_action !== 'quarantine_host_only') {
        setSubmissions((prev) => [submission, ...prev]);
      }
      setUsageLog((prev) => [...prev, ...submission.usage]);
      flash(
        'info',
        `Guard decision: ${submission.guard.guard_action} (${submission.guard.latencyMs}ms · ${submission.guard.model})`
      );
    } catch (err: any) {
      flash('error', err.message || 'Submission failed.');
      return false;
    } finally {
      setBusy(false);
    }
    return true;
  }

  async function handleSubmitAudio(talkId: string, audioBase64: string, audioMimeType: string) {
    setBusy(true);
    setNotice(null);
    try {
      const { submission } = await submitSignal({
        passcode,
        alias,
        talkId,
        audioBase64,
        audioMimeType,
      });
      if (host || submission.guard.guard_action !== 'quarantine_host_only') {
        setSubmissions((prev) => [submission, ...prev]);
      }
      setUsageLog((prev) => [...prev, ...submission.usage]);
      flash(
        'info',
        `Audio transcribed & guarded: ${submission.guard.guard_action} (${submission.guard.latencyMs}ms)`
      );
    } catch (err: any) {
      flash('error', err.message || 'Audio submission failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReaggregate() {
    setBusy(true);
    setNotice(null);
    try {
      await refreshInbox();
      const res = await runAggregate({
        passcode,
        hostSteer,
        existingClusters: aggregation.clusters,
      });
      setAggregation(res);
      setUsageLog((prev) => [...prev, ...res.usage]);
      flash('info', `Aggregated & routed ${res.clusters.length} clusters via Decisions API.`);
    } catch (err: any) {
      flash('error', err.message || 'Aggregation failed.');
    } finally {
      setBusy(false);
    }
  }

  function handleUpdateHostReply(clusterId: string, reply: string) {
    setAggregation((prev) => ({
      ...prev,
      clusters: prev.clusters.map((c) => (c.id === clusterId ? { ...c, hostReply: reply, status: reply.trim() ? 'answered' : 'unresolved' } : c)),
    }));
  }

  function handleOverrideRoute(clusterId: string, lane: RouteLane) {
    setAggregation((prev) => ({
      ...prev,
      clusters: prev.clusters.map((c) =>
        c.id === clusterId ? { ...c, decision: { ...c.decision, route: lane } } : c
      ),
    }));
  }

  function updateSlidesWithUndo(next: SlideItem[], recordUndo = true) {
    if (recordUndo) {
      setUndoStack((prev) => [...prev.slice(-14), slides]);
    }
    setSlides(next);
  }

  function handleUndo() {
    if (!undoStack.length) return;
    setSlides(undoStack[undoStack.length - 1]);
    setUndoStack(undoStack.slice(0, -1));
  }

  async function handlePushToSlides() {
    if (mode === 'replay') {
      const next = buildSlidesFromClusters(aggregation.clusters, aggregation.emergingThemes, config, Boolean(mcAudio));
      updateSlidesWithUndo(next, true);
      setTab('slides');
      flash('info', 'Pushed current host replies & triage state into slide preview.');
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const res = await pushClustersToSlides({
        passcode,
        clusters: aggregation.clusters,
        emergingThemes: aggregation.emergingThemes,
        hasAudioWrapup: Boolean(mcAudio),
      });
      updateSlidesWithUndo(res.slides, true);
      setTab('slides');
      flash('info', `Pushed ${res.slides.length} live slides from approved clusters.`);
    } catch (err: any) {
      flash('error', err.message || 'Push to slides failed.');
    } finally {
      setBusy(false);
    }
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
        false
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
      setBriefs((prev) =>
        prev.map((b) => (b.id === brief.id ? { ...b, starterDemo } : b))
      );
      if (starterDemo.usage) setUsageLog((prev) => [...prev, starterDemo.usage]);
      flash('info', `Generated runnable starter demo: ${starterDemo.filename}`);
    } catch (err: any) {
      flash('error', err.message || 'Starter demo generation failed.');
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ key: TabKey; label: string; icon: any; count: number }> = [
    { key: 'collect', label: 'Collect', icon: MessageSquarePlus, count: submissions.length },
    { key: 'triage', label: 'Triage & Host', icon: LayoutDashboard, count: aggregation.clusters.length },
    { key: 'slides', label: 'Slides', icon: Presentation, count: slides.length },
    { key: 'build', label: 'Build Pack', icon: Package, count: briefs.length },
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark">lb</div>
            <div>
              <div className="brand-name">
                loopback
                <span className="badge badge-neutral" style={{ fontSize: 10 }}>
                  {config.venue.split('·')[0].trim()}
                </span>
              </div>
              <div className="brand-sub">{config.title}</div>
            </div>
          </div>

          <div className="topbar-controls">
            <div className="mode-toggle" role="tablist" aria-label="API Mode">
              <button
                type="button"
                className={`mode-btn ${mode === 'replay' ? 'active' : ''}`}
                onClick={() => switchMode('replay')}
              >
                <span className="dot replay" />
                <History size={12} />
                Replay Snapshot
              </button>
              <button
                type="button"
                className={`mode-btn ${mode === 'live' ? 'active' : ''}`}
                onClick={() => switchMode('live')}
              >
                <span className={`dot ${liveAvailable ? 'live' : ''}`} />
                <Radio size={12} />
                Live API
              </button>
            </div>

            <div className="pill passcode" title="Temporary event passcode">
              <KeyRound size={12} color="#5eead4" />
              {mode === 'replay' ? 'DEMO · ' + config.passcode : host ? 'HOST' : 'ATTENDEE'}
            </div>

            <div className="pill metrics" title="Estimated model token cost and guard counts">
              <ShieldAlert size={12} color="#fb7185" />
              <span className="cost">≈ ${metrics.totalUsd.toFixed(4)}</span>
              <span>·</span>
              <span className="blocked">{metrics.blocked} blocked</span>
              <span>·</span>
              <span className="masked">{metrics.masked} masked</span>
            </div>
          </div>
        </div>

        <nav className="tabs-bar">
          <div className="tabs-inner">
            {tabs.filter(t => host || t.key === 'collect' || t.key === 'build').map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  className={`tab-btn ${tab === t.key ? 'active' : ''}`}
                  onClick={() => setTab(t.key)}
                >
                  <Icon size={14} />
                  {t.label}
                  <span className="tab-count">{t.count}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="main" key={mode}>
        {joining && (
          <form className="card join-form" onSubmit={join}>
            <label htmlFor="code">Join {health?.eventConfig.title}</label>
            <input autoFocus required type="password" id="code" className="input" placeholder="Event or host code"
              autoComplete="off" value={passcode} onChange={e => setPasscode(e.target.value)} />
            <button className="btn btn-primary" disabled={busy}>Join live</button>
            <button type="button" className="btn" disabled={busy} onClick={() => switchMode('replay')}>Cancel</button>
          </form>
        )}
        <div className="run-summary">
          <span>{mode === 'replay' ? 'Recorded run' : health?.managed ? 'Managed agent enabled · Google stores agent interactions' : 'Gemini models'} · {metrics.totalTokens.toLocaleString('en-US')} tokens</span>
          {mode === 'replay' && <span>{snapshot.metrics.avgGuardLatencyMs} ms mean guard · {(snapshot.metrics.totalPipelineLatencyMs/1000).toFixed(1)} s full run</span>}
          {mode === 'live' && host && <button className="btn btn-sm" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await refreshInbox(); flash('info', 'Inbox refreshed. Run triage to update clusters.'); }
            catch (e: any) { flash('error', e.message); } finally { setBusy(false); }
          }}>Refresh inbox</button>}
        </div>
        {notice && (
          <div className={`status-banner ${notice.kind}`}>
            <span>{notice.text}</span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setNotice(null)}
              style={{ padding: '2px 8px' }}
            >
              ×
            </button>
          </div>
        )}

        {tab === 'collect' && (
          <CollectTab
            decisionModel={mode === 'live' ? health?.models.decision : snapshot.submissions[0]?.guard.model}
            config={config}
            mode={mode}
            alias={alias}
            onAliasChange={setAlias}
            submissions={submissions}
            busy={busy}
            onSubmitText={handleSubmitText}
            onSubmitAudio={handleSubmitAudio}
          />
        )}

        {tab === 'triage' && (
          <TriageTab
            config={config}
            mode={mode}
            submissions={submissions}
            aggregation={aggregation}
            hostSteer={hostSteer}
            onHostSteerChange={setHostSteer}
            onReaggregate={handleReaggregate}
            onUpdateHostReply={handleUpdateHostReply}
            onOverrideRoute={handleOverrideRoute}
            onPushToSlides={handlePushToSlides}
            busy={busy}
          />
        )}

        {tab === 'slides' && (
          <SlidesTab
            config={config}
            mode={mode}
            slides={slides}
            onChangeSlides={updateSlidesWithUndo}
            onUndo={handleUndo}
            canUndo={undoStack.length > 0}
            onAiEdit={handleAiEditSlides}
            onResyncFromTriage={handlePushToSlides}
            onGenerateMcAudio={handleGenerateMcAudio}
            mcAudio={mcAudio}
            lastAiSummary={lastAiSummary}
            busy={busy}
          />
        )}

        {tab === 'build' && (
          <BuildPackTab
            config={config}
            mode={mode}
            alias={alias}
            onAliasChange={setAlias}
            submissions={submissions}
            briefs={briefs}
            busy={busy}
            onGenerateBrief={handleGenerateBrief}
            onGenerateStarterDemo={handleGenerateStarterDemo}
          />
        )}
      </main>
    </div>
  );
}
