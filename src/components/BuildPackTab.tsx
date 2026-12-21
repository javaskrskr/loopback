import { useState } from 'react';
import { ArrowUpRight, ChevronDown, Copy, Download, Loader2 } from 'lucide-react';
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
  mode,
  alias,
  onAliasChange,
  submissions,
  briefs,
  busy,
  onGenerateBrief,
  onGenerateStarterDemo,
}: BuildPackTabProps) {
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');
  const live = mode === 'live';
  const aliases = Array.from(
    new Set([alias, ...briefs.map((b) => b.alias), ...(live ? submissions.map((s) => s.alias) : [])]),
  );
  const b = briefs.find((x) => live || x.alias === alias.trim());
  const demo = b?.starterDemo;
  async function copy(value: string, kind: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(''), 1700);
    } catch {
      setError('Select and copy the text below. Clipboard access is disabled.');
    }
  }
  return (
    <section className="pack">
      {!live && aliases.length > 1 && (
        <label>
          Practice alias{' '}
          <select
            className="select"
            aria-label="Practice alias"
            value={alias}
            onChange={(e) => onAliasChange(e.target.value)}
          >
            {aliases.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
      )}
      {b && (
        <>
          <div>
            <h2>{b.recommendedProject.name}</h2>
            <p>{b.recommendedProject.goal}</p>
          </div>
          <div className="card">
            <h3>First step</h3>
            <p>{b.recommendedProject.firstMilestone}</p>
            <div className="row">
              <button className="btn btn-primary" onClick={() => copy(b.copyPrompt, 'prompt')}>
                <Copy size={15} />
                {copied === 'prompt' ? 'Copied' : 'Copy prompt'}
              </button>
              {[
                ['AI Studio', 'https://aistudio.google.com/apps'],
                ['Gemini', 'https://gemini.google.com/app'],
                ['Antigravity', 'https://antigravity.google/'],
              ].map(([name, url]) => (
                <a className="btn" key={name} href={url} target="_blank" rel="noreferrer">
                  {name}
                  <ArrowUpRight size={15} />
                </a>
              ))}
            </div>
            <small>Copy the prompt and paste it in the tool you open. These links open a new tab.</small>
            <details>
              <summary>
                Read prompt <ChevronDown size={14} />
              </summary>
              <p>{b.copyPrompt}</p>
            </details>
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="card">
            <div className="between">
              <div>
                <h3>Try a small working example</h3>
                <p>
                  A starter demo is a tiny project you can download and run yourself. The README explains
                  each step. No deployment is required.
                </p>
              </div>
              {live && (
                <button disabled={busy} className="btn" onClick={() => onGenerateStarterDemo(b)}>
                  {busy && <Loader2 className="spin" size={16} />}
                  {demo ? 'Regenerate' : 'Generate demo'}
                </button>
              )}
            </div>
            {demo ? (
              <>
                <p>{demo.description}</p>
                <small>
                  {demo.securityNote} Review the code before running it. Never paste a key into browser
                  code.
                </small>
                <div className="row">
                  <button
                    className="btn"
                    onClick={() =>
                      downloadBlob(
                        demo.code,
                        demo.filename,
                        demo.filename.endsWith('.html') ? 'text/html' : 'text/javascript',
                      )
                    }
                  >
                    <Download size={15} />
                    {demo.filename}
                  </button>
                  <button
                    className="btn"
                    onClick={() => downloadBlob(demo.readme, 'README.md', 'text/markdown')}
                  >
                    README
                  </button>
                  <button className="link" onClick={() => copy(demo.code, 'code')}>
                    {copied === 'code' ? 'Copied' : 'Copy code'}
                  </button>
                </div>
                <details>
                  <summary>
                    Review code <ChevronDown size={14} />
                  </summary>
                  <small>{demo.securityNote}</small>
                  <pre className="code-block">{demo.code}</pre>
                </details>
              </>
            ) : (
              <small>No starter generated yet.</small>
            )}
          </div>
          <details className="card">
            <summary>
              Email preview &amp; export <ChevronDown size={15} />
            </summary>
            <p>{b.emailSubject}</p>
            <details>
              <summary>Plain text</summary>
              <p>{b.nextStepSummary}</p>
              <p>{b.copyPrompt}</p>
            </details>
            <iframe
              style={{ width: '100%', height: 410, border: 0 }}
              sandbox=""
              title="Email preview"
              srcDoc={b.emailHtml}
            />
            <div className="row">
              <button
                className="btn"
                onClick={() => downloadBlob(b.emailHtml, 'brief.html', 'text/html')}
              >
                Download HTML
              </button>
              <button
                className="btn"
                onClick={() => downloadBlob(exportBriefEml(b), 'brief.eml', 'message/rfc822')}
              >
                Download EML
              </button>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
