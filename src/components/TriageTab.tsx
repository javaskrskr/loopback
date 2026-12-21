import {
  ArrowRight,
  Compass,
  Loader2,
  MessageSquare,
  Presentation,
  RefreshCw,
  ShieldBan,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import type { AggregationResult, EventConfig, QuestionCluster, RouteLane, Submission } from '../types';

interface TriageTabProps {
  config: EventConfig;
  mode: 'replay' | 'live';
  submissions: Submission[];
  aggregation: AggregationResult;
  hostSteer: string;
  onHostSteerChange: (val: string) => void;
  onReaggregate: () => Promise<void>;
  onUpdateHostReply: (clusterId: string, reply: string) => void;
  onOverrideRoute: (clusterId: string, lane: RouteLane) => void;
  onPushToSlides: () => Promise<void>;
  busy: boolean;
}

const LANES: Array<{
  key: RouteLane;
  title: string;
  titleJa: string;
  desc: string;
  icon: any;
  badgeClass: string;
}> = [
  {
    key: 'stage_qa',
    title: 'Stage Q&A',
    titleJa: 'ステージQ&A',
    desc: 'High room-value questions to answer live on stage.',
    icon: MessageSquare,
    badgeClass: 'badge-cyan',
  },
  {
    key: 'ai_instant_answer',
    title: 'AI Instant Answer',
    titleJa: '即答カード',
    desc: 'Fast technical answers handled off-stage.',
    icon: Zap,
    badgeClass: 'badge-indigo',
  },
  {
    key: 'speaker_followup',
    title: 'Speaker Follow-up',
    titleJa: '登壇者フォロー',
    desc: 'Deep or repo-specific follow-ups after the talk.',
    icon: ArrowRight,
    badgeClass: 'badge-mask',
  },
  {
    key: 'konshinkai_topic',
    title: 'Konshinkai Topics',
    titleJa: '懇親会テーマ',
    desc: 'Open networking starters for drinks & demos.',
    icon: Users,
    badgeClass: 'badge-allow',
  },
];

export function TriageTab({
  config,
  mode,
  submissions,
  aggregation,
  hostSteer,
  onHostSteerChange,
  onReaggregate,
  onUpdateHostReply,
  onOverrideRoute,
  onPushToSlides,
  busy,
}: TriageTabProps) {
  const quarantined = submissions.filter((s) => s.guard.guard_action === 'quarantine_host_only');
  const talkBadge = (id: string) => config.talks.find((t) => t.id === id)?.badge || id;

  return (
    <div className="stack-md">
      {/* Host Control Bar */}
      <div className="card">
        <div className="row-between" style={{ alignItems: 'flex-end', gap: 14 }}>
          <div style={{ flex: 1, minWidth: 280 }}>
            <label className="label">
              <Compass size={11} style={{ verticalAlign: -1, marginRight: 5 }} />
              Host Steer Directive (guides Aggregator framing)
            </label>
            <input
              className="input"
              value={hostSteer}
              onChange={(e) => onHostSteerChange(e.target.value)}
              placeholder="e.g., Prioritize practical latency and JP/EN safety guardrails for tonight's live Q&A."
            />
          </div>
          <div className="row">
            <button
              className="btn btn-indigo"
              onClick={onReaggregate}
              disabled={busy || mode === 'replay'}
              title={mode === 'replay' ? 'Switch to Live Mode to re-run Gemini' : 'Re-cluster & re-route'}
            >
              {busy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
              Re-run Triage
            </button>
            <button className="btn btn-primary" onClick={onPushToSlides} disabled={busy}>
              <Presentation size={15} />
              Push to Slides
            </button>
          </div>
        </div>

        {aggregation.emergingThemes.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <label className="label">
              <Sparkles size={11} style={{ verticalAlign: -1, marginRight: 5 }} />
              Emerging Themes Across Approved Submissions
            </label>
            <div className="chips">
              {aggregation.emergingThemes.map((t, i) => (
                <span key={i} className="badge badge-cyan">
                  {t.label} · {t.labelJa} ×{t.count}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4 Decisions API Routing Lanes */}
      <div className="lanes-grid">
        {LANES.map((lane) => {
          const Icon = lane.icon;
          const items = aggregation.clusters.filter((c) => c.decision.route === lane.key);
          return (
            <div key={lane.key} className="card">
              <div className="row-between" style={{ marginBottom: 4 }}>
                <h3 className="card-title">
                  <Icon size={15} />
                  {lane.title}{' '}
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
                    {lane.titleJa}
                  </span>
                </h3>
                <span className={`badge ${lane.badgeClass}`}>{items.length}</span>
              </div>
              <p className="card-sub" style={{ marginBottom: 12 }}>
                {lane.desc}
              </p>

              <div className="stack-sm">
                {items.length === 0 ? (
                  <div className="empty-state" style={{ padding: 18 }}>
                    No clusters routed here yet.
                  </div>
                ) : (
                  items.map((c: QuestionCluster) => (
                    <div
                      key={c.id}
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        background: 'var(--bg-elev)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div className="row-between" style={{ marginBottom: 6 }}>
                        <div className="row">
                          <span className="badge badge-neutral">{talkBadge(c.talkId)}</span>
                          <span className="badge badge-indigo">×{c.askedByCount}</span>
                          <span
                            className={`badge ${
                              c.status === 'answered' ? 'badge-allow' : 'badge-mask'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                        <select
                          className="select"
                          style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }}
                          value={c.decision.route}
                          onChange={(e) => onOverrideRoute(c.id, e.target.value as RouteLane)}
                        >
                          {LANES.map((l) => (
                            <option key={l.key} value={l.key}>
                              → {l.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.4 }}>
                        {c.canonicalQuestion}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {c.canonicalQuestionJa}
                      </div>

                      <div className="chips" style={{ marginTop: 8 }}>
                        <span className="badge badge-neutral">
                          crowd_value: {c.decision.crowd_value.toFixed(2)}/2
                        </span>
                        <span className="badge badge-neutral">
                          build_potential: {c.decision.build_potential.toFixed(2)}/2
                        </span>
                        {c.decision.needs_host_answer && (
                          <span className="badge badge-mask">needs_host_answer</span>
                        )}
                        <span className="badge badge-neutral">
                          conf {Math.round(c.decision.routeConfidence * 100)}%
                        </span>
                      </div>

                      {c.aiInstantAnswer && (
                        <div
                          style={{
                            marginTop: 9,
                            padding: '8px 10px',
                            borderRadius: 9,
                            background: 'rgba(94,234,212,0.06)',
                            border: '1px solid rgba(94,234,212,0.18)',
                            fontSize: 12,
                            color: '#cbd5e1',
                            lineHeight: 1.45,
                          }}
                        >
                          <strong style={{ color: '#5eead4' }}>AI draft:</strong> {c.aiInstantAnswer}
                        </div>
                      )}

                      <div style={{ marginTop: 8 }}>
                        <input
                          className="input"
                          style={{ fontSize: 12, padding: '7px 10px' }}
                          value={c.hostReply || ''}
                          onChange={(e) => onUpdateHostReply(c.id, e.target.value)}
                          placeholder="Add optional Host reply (injected into slides & Build Packs)..."
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Host-Only Quarantine Moderation Log */}
      <div
        className="card"
        style={{ borderColor: 'rgba(251,113,133,0.38)', background: 'rgba(251,113,133,0.04)' }}
      >
        <div className="row-between" style={{ marginBottom: 8 }}>
          <h3 className="card-title" style={{ color: '#fda4af' }}>
            <ShieldBan size={16} />
            Host-Only Quarantine Moderation Log ({quarantined.length})
          </h3>
          <span className="badge badge-quarantine">NEVER SHOWN ON PUBLIC SLIDES</span>
        </div>
        <p className="card-sub">
          Items blocked by the Safety Guard (prompt injection, hate/harassment, scam spam) stay strictly isolated here for organizer audit.
        </p>

        {quarantined.length === 0 ? (
          <div className="empty-state">No quarantined items.</div>
        ) : (
          <div className="stack-sm">
            {quarantined.map((q) => (
              <div
                key={q.id}
                style={{
                  padding: 11,
                  borderRadius: 10,
                  background: 'rgba(8,11,18,0.6)',
                  border: '1px solid rgba(251,113,133,0.28)',
                  fontSize: 12.5,
                }}
              >
                <div className="row-between" style={{ marginBottom: 5 }}>
                  <div className="row">
                    <span style={{ fontFamily: 'var(--mono)', fontWeight: 700 }}>@{q.alias}</span>
                    <span className="badge badge-neutral">{talkBadge(q.talkId)}</span>
                    {q.guard.reasons.map((r) => (
                      <span key={r} className="badge badge-quarantine">
                        {r}
                      </span>
                    ))}
                  </div>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--text-dim)' }}>
                    {q.guard.latencyMs}ms · {q.guard.model}
                  </span>
                </div>
                <div style={{ color: '#fecdd3', fontFamily: 'var(--mono)', fontSize: 12 }}>
                  {q.sanitizedInput}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
