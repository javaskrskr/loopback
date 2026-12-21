import { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { BuildBrief, EventConfig, Submission } from '../types';
import { downloadBlob, exportBriefEml } from '../utils/exporters';

interface BuildPackTabProps {
  config: EventConfig;
  mode: 'replay' | 'live';
  alias: string;
  onAliasChange: (v: string) => void;
  submissions: Submission[];
  briefs: BuildBrief[];
  busy: boolean;
  onGenerateBrief: (alias: string) => Promise<void>;
  onGenerateStarterDemo: (brief: BuildBrief) => Promise<void>;
}

export function BuildPackTab({
  config,
  mode,
  alias,
  onAliasChange,
  submissions,
  briefs,
  busy,
  onGenerateBrief,
  onGenerateStarterDemo,
}: BuildPackTabProps) {
  const [consented, setConsented] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => setConsented(false), [alias]);

  const availableAliases = Array.from(
    new Set([
      ...briefs.map((b) => b.alias),
      ...submissions
        .filter((s) => s.guard.guard_action !== 'quarantine_host_only')
        .map((s) => s.alias),
      ...config.demoAliases,
    ])
  );

  const activeBrief = briefs.find((b) => b.alias === alias.trim());

  function copyText(text: string, id: string) {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <div className="grid-2">
      {/* Left: Opt-In Gate & Alias Selector */}
      <div className="stack-md">
        <div className="card">
          <h2 className="card-title">
            <ShieldCheck size={16} color="#5eead4" />
            Opt-In Personal Build Brief
          </h2>
          <p className="card-sub">
            Merges an attendee’s questions/notes + Host answers + talk context into a concrete
            “What to build next with your credits” brief. Strict opt-in: nothing runs until consent
            is checked.
          </p>

          <div className="stack-md">
            <div>
              <label className="label">Select Attendee Alias</label>
              <div className="chips" style={{ marginBottom: 8 }}>
                {availableAliases.slice(0, 10).map((a) => {
                  const hasBrief = briefs.some((b) => b.alias === a);
                  return (
                    <button
                      key={a}
                      type="button"
                      className={`chip ${alias === a ? 'active' : ''}`}
                      onClick={() => onAliasChange(a)}
                    >
                      @{a} {hasBrief ? '✓' : ''}
                    </button>
                  );
                })}
              </div>
              <input
                className="input"
                value={alias}
                onChange={(e) => onAliasChange(e.target.value)}
                placeholder="Or type any alias"
              />
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: 12,
                borderRadius: 12,
                background: 'var(--bg-elev)',
                border: consented
                  ? '1px solid rgba(94,234,212,0.45)'
                  : '1px solid var(--border)',
                cursor: 'pointer',
                fontSize: 12.5,
                lineHeight: 1.45,
                color: '#cbd5e1',
              }}
            >
              <input
                type="checkbox"
                checked={consented}
                onChange={(e) => setConsented(e.target.checked)}
                style={{ marginTop: 3, accentColor: '#2dd4bf' }}
              />
              <span>
                <strong>Opt-in Consent:</strong> I consent to generating a personalized Build Brief
                for alias <code>@{alias || 'anon'}</code> from my approved meetup notes and host
                answers. Only approved notes are used. No email is sent.
              </span>
            </label>

            <button
              className="btn btn-primary"
              disabled={busy || !consented || !alias.trim() || mode === 'replay'}
              onClick={() => onGenerateBrief(alias.trim())}
            >
              {busy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              {mode === 'replay'
                ? 'Switch to Live to Generate New Brief'
                : 'Consent & Generate Build Brief'}
            </button>
          </div>
        </div>

        {/* Generated Briefs List */}
        <div className="card">
          <h3 className="card-title">Generated Briefs ({briefs.length})</h3>
          <p className="card-sub">Click an alias to preview email, prompt, and starter demo.</p>
          <div className="stack-sm">
            {briefs.length === 0 ? (
              <div className="empty-state">No briefs generated yet.</div>
            ) : (
              briefs.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={`slide-thumb ${activeBrief?.id === b.id ? 'active' : ''}`}
                  onClick={() => onAliasChange(b.alias)}
                >
                  <div className="row-between">
                    <span style={{ fontFamily: 'var(--mono)', fontSize: 12, fontWeight: 700, color: '#5eead4' }}>
                      @{b.alias}
                    </span>
                    <div className="row">
                      {b.starterDemo && <span className="badge badge-indigo">Starter Demo</span>}
                      <span className="badge badge-neutral">
                        ${b.usage.estimatedUsd.toFixed(4)}
                      </span>
                    </div>
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{b.recommendedProject.name}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{b.headlineJa}</div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Right: Email Preview + Prompt + Starter Demo */}
      <div className="stack-md">
        {!activeBrief ? (
          <div className="card empty-state">Select or generate a consented Build Brief.</div>
        ) : (
          <>
            <div className="card">
              <div className="row-between" style={{ marginBottom: 10 }}>
                <div>
                  <h3 className="card-title">
                    <Mail size={15} color="#818cf8" />
                    HTML Email Preview · @{activeBrief.alias}
                  </h3>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Subject: {activeBrief.emailSubject}
                  </div>
                </div>
                <div className="row">
                  <button
                    className="btn btn-sm"
                    onClick={() =>
                      downloadBlob(
                        activeBrief.emailHtml,
                        `loopback-brief-${activeBrief.alias}.html`,
                        'text/html'
                      )
                    }
                  >
                    <Download size={13} /> .html
                  </button>
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() =>
                      downloadBlob(
                        exportBriefEml(activeBrief),
                        `loopback-brief-${activeBrief.alias}.eml`,
                        'message/rfc822'
                      )
                    }
                  >
                    .eml
                  </button>
                </div>
              </div>

              <iframe
                title={`Build brief email preview for ${activeBrief.alias}`}
                sandbox=""
                srcDoc={activeBrief.emailHtml}
                style={{
                  width: '100%',
                  height: 360,
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  background: '#0b0e14',
                }}
              />

              <hr className="divider" />
              <div className="row-between" style={{ marginBottom: 8 }}>
                <label className="label" style={{ margin: 0 }}>
                  1-Click Copy Prompt (Gemini / AI Studio / Antigravity)
                </label>
                <div className="row">
                  <button
                    className="btn btn-sm btn-indigo"
                    onClick={() => copyText(activeBrief.copyPrompt, activeBrief.id)}
                  >
                    {copiedId === activeBrief.id ? <Check size={13} /> : <Copy size={13} />}
                    {copiedId === activeBrief.id ? 'Copied!' : 'Copy Prompt'}
                  </button>
                  <a
                    className="btn btn-sm btn-ghost"
                    href="https://aistudio.google.com/apps"
                    target="_blank"
                    rel="noreferrer"
                    style={{ textDecoration: 'none' }}
                  >
                    AI Studio <ExternalLink size={12} />
                  </a>
                  <a className="btn btn-sm" href="https://gemini.google.com/app" target="_blank" rel="noreferrer">Gemini <ExternalLink size={12} /></a>
                  <a className="btn btn-sm" href="https://antigravity.google/" target="_blank" rel="noreferrer">Antigravity <ExternalLink size={12} /></a>
                </div>
              </div>
              <pre className="code-block" style={{ maxHeight: 160 }}>
                {activeBrief.copyPrompt}
              </pre>
            </div>

            {/* Runnable Starter Demo Card */}
            <div className="card">
              <div className="row-between" style={{ marginBottom: 8 }}>
                <div>
                  <h3 className="card-title">
                    <Code2 size={15} color="#5eead4" />
                    Runnable Starter Demo Pack
                  </h3>
                  <p className="card-sub" style={{ marginBottom: 0 }}>
                    Generates a single-file Node.js script + README using server-side credentials.
                  </p>
                </div>
                <button
                  className="btn btn-sm btn-primary"
                  disabled={busy || mode === 'replay'}
                  onClick={() => onGenerateStarterDemo(activeBrief)}
                >
                  {busy ? <Loader2 size={13} className="spin" /> : <Code2 size={13} />}
                  {activeBrief.starterDemo ? 'Regenerate Demo' : 'Generate Runnable Starter Demo'}
                </button>
              </div>

              {activeBrief.starterDemo ? (
                <div className="stack-sm">
                  <div
                    style={{
                      padding: '9px 12px',
                      borderRadius: 10,
                      background: 'rgba(52,211,153,0.08)',
                      border: '1px solid rgba(52,211,153,0.28)',
                      fontSize: 12,
                      color: '#a7f3d0',
                    }}
                  >
                    <strong>Security note:</strong> {activeBrief.starterDemo.securityNote}
                  </div>
                  <div className="row-between">
                    <span className="badge badge-cyan">{activeBrief.starterDemo.filename}</span>
                    <div className="row">
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() =>
                          copyText(activeBrief.starterDemo!.code, `code-${activeBrief.id}`)
                        }
                      >
                        {copiedId === `code-${activeBrief.id}` ? (
                          <Check size={12} />
                        ) : (
                          <Copy size={12} />
                        )}
                        Copy Code
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() =>
                          downloadBlob(
                            activeBrief.starterDemo!.code,
                            activeBrief.starterDemo!.filename,
                            'text/javascript'
                          )
                        }
                      >
                        <Download size={12} /> Script
                      </button>
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() =>
                          downloadBlob(
                            activeBrief.starterDemo!.readme,
                            `README-${activeBrief.alias}.md`,
                            'text/markdown'
                          )
                        }
                      >
                        README
                      </button>
                    </div>
                  </div>
                  <pre className="code-block">{activeBrief.starterDemo.code}</pre>
                </div>
              ) : (
                <div className="empty-state">
                  {mode === 'replay'
                    ? 'Select @builder-07 or @shibuya-dev to view pre-generated starter demos from the real run.'
                    : 'Click "Generate Runnable Starter Demo" to scaffold code for this brief.'}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
