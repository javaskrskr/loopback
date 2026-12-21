import { answerFor } from '../utils/live';
import { useEffect, useState } from 'react';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { postJson, sessionId, restoreId } from '../utils/api';
import { BuildPackTab } from './BuildPackTab';
import type { BuildBrief, EventConfig, QuestionCluster, Submission } from '../types';
export type Note = { id: string; text: string; type: 'note' | 'idea'; talkId: string; label: string };
export function Notes({
  named,
  notes,
  save,
  jump,
  share,
  busy,
  closed,
  live,
}: {
  named: boolean;
  notes: Note[];
  save: (n: Note[]) => void;
  jump: (id: string) => void;
  share: (n: Note) => Promise<boolean>;
  busy: boolean;
  closed: boolean;
  live: boolean;
}) {
  const [active, set] = useState<Note>();
  const [sharing, confirm] = useState('');
  return (
    <section className="notebook">
      <div className="between">
        <h1>My notes</h1>
        <button
          className="btn"
          onClick={() =>
            set({ id: crypto.randomUUID(), type: 'note', talkId: '', text: '', label: 'General' })
          }
        >
          + New note
        </button>
      </div>
      <p className="quiet intro">
        <LockKeyhole size={15} /> Notes and ideas stay on this device. The host sees only copies you
        share. Tick individual items in Build Pack to use them privately with Gemini.
      </p>
      {active && (
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            save([active, ...notes.filter((n) => n.id !== active.id)]);
            set(undefined);
          }}
        >
          <textarea
            aria-label="Edit note"
            className="textarea"
            autoFocus
            maxLength={2000}
            value={active.text}
            onChange={(e) => set({ ...active, text: e.target.value })}
          />
          <div className="row">
            <button className="btn btn-primary" disabled={!active.text.trim()}>
              Save note
            </button>
            <button type="button" className="btn" onClick={() => set(undefined)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {!notes.length && !active && (
        <p>In Ask, choose Private note or Idea to save a thought with the slide.</p>
      )}
      {notes.map((n) => (
        <article key={n.id} className="card">
          <button className="link" onClick={() => jump(n.talkId)}>
            {n.label} · Private {n.type}
          </button>
          <p>{n.text}</p>
          <div className="row">
            <button className="link" onClick={() => set(n)}>
              Edit
            </button>
            <button className="link" onClick={() => save(notes.filter((x) => x.id !== n.id))}>
              Delete
            </button>
            {!closed && (
              <button
                className="link"
                disabled={busy}
                onClick={async () => {
                  if (sharing === n.id) {
                    if (await share(n)) confirm('');
                  } else confirm(n.id);
                }}
              >
                {sharing === n.id ? 'Confirm public copy' : 'Share with host'}
              </button>
            )}
          </div>
          {sharing === n.id && (
            <small>
              The copy may appear on stage after safety checks.{' '}
              <button onClick={() => confirm('')}>Cancel</button>
            </small>
          )}
        </article>
      ))}
      {live && (
        <details className="settings">
          <summary>Recover Live questions and packs</summary>
          <p>
            Keep this private code safe. Anyone with the code can retrieve your pack for up to 7 days.
            Event access is also required to see your questions. Device-only notes stay here.
          </p>
          <button className="btn" onClick={() => navigator.clipboard.writeText(sessionId())}>
            Copy my recovery code
          </button>
          {named ? (
            <p>
              Rejoin with your guest ID or the same QR browser. Use the room name with your recovery code
              for a saved pack.
            </p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                restoreId(String(new FormData(e.currentTarget).get('owner')).trim());
                location.reload();
              }}
            >
              <input
                className="input"
                name="owner"
                type="password"
                required
                pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"
                placeholder="Your saved code"
              />
              <button className="btn">Restore & rejoin</button>
            </form>
          )}
        </details>
      )}
    </section>
  );
}
function localBrief(alias: string, topic: string, takeaways: string[]): BuildBrief {
  const headline = topic + ' · Weekend prototype';
  const goal =
    'Build a small comparison tool for ' +
    topic +
    '. Record a test case, compare two answers and mark the more useful one.';
  const usage = {
    stage: 'practice',
    model: 'Local example',
    inputTokens: 0,
    outputTokens: 0,
    thoughtTokens: 0,
    latencyMs: 0,
    estimatedUsd: 0,
  };
  const copyPrompt =
    goal +
    ' Use Vite and React. Keep Gemini credentials on the server. Start with these examples: ' +
    JSON.stringify(takeaways);
  const escape = (s: string) =>
    s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const code =
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>Comparison notebook</title><style>body{font:18px system-ui;margin:6vw;max-width:780px}textarea{width:95%;padding:12px}button{padding:12px;background:#263cbe;color:white}</style><h1>' +
    escape(topic) +
    '</h1><p>' +
    escape(takeaways[0] || goal) +
    '</p><textarea placeholder="First result"></textarea><textarea placeholder="Second result"></textarea><button onclick="pick(0)">Prefer first</button> <button onclick="pick(1)">Prefer second</button><ol></ol><script>function pick(i){const row=document.createElement("li");row.textContent=document.querySelectorAll("textarea")[i].value;document.querySelector("ol").append(row)}</script></html>';
  return {
    id: crypto.randomUUID(),
    alias,
    consentedAt: new Date().toISOString(),
    headline,
    headlineJa: '週末の試作',
    nextStepSummary: goal,
    linkedTalks: [topic],
    keyTakeaways: takeaways,
    copyPrompt,
    emailSubject: headline,
    emailHtml:
      '<!doctype html><meta charset="utf-8"><main style="font:16px system-ui;padding:22px"><small>Loopback · Practice</small><h2>' +
      escape(headline) +
      '</h2><p>' +
      escape(goal) +
      '</p><ul>' +
      takeaways.map((t) => '<li>' + escape(t) + '</li>').join('') +
      '</ul><h3>Build prompt</h3><p>' +
      escape(copyPrompt) +
      '</p></main>',
    recommendedProject: {
      name: headline,
      goal,
      architectureNote: 'Local comparison notebook → optional server-side Gemini endpoint',
      estimatedCreditUse: 'Offline example · no API usage',
      firstMilestone: 'Compare two results for the same input.',
    },
    usage,
    starterDemo: {
      title: headline,
      description: 'Browser comparison notebook · practice example',
      filename: 'comparison.html',
      id: crypto.randomUUID(),
      alias,
      code,
      readme:
        'Open comparison.html locally. Enter two answers and select your preferred result. Reload to clear. No credentials required.',
      securityNote: 'Works offline. Do not paste credentials.',
      createdAt: new Date().toISOString(),
      usage,
    },
  };
}
type Props = {
  config: EventConfig;
  passcode: string;
  notes: Note[];
  alias: string;
  onAliasChange: (s: string) => void;
  mine: Submission[];
  clusters: QuestionCluster[];
  briefs: BuildBrief[];
  setBriefs: (b: BuildBrief[]) => void;
  email: boolean;
  closed: boolean;
  busy: boolean;
  onGenerateStarterDemo: (b: BuildBrief) => Promise<void>;
  topic: string;
  onBusy: (v: boolean) => void;
};
export function Pack(props: Props) {
  const { passcode, notes, mine, config, alias, briefs, setBriefs, clusters, topic } = props;
  const live = !!passcode;
  const [chosen, choose] = useState<string[]>(() => mine.map((s) => s.id));
  const [prefs, preferences] = useState('');
  const [language, lang] = useState('English');
  const [status, setStatus] = useState('');
  const [scheduled, scheduledState] = useState('');
  const [address, email] = useState('');
  const [verified, verify] = useState('');
  const [otp, code] = useState('');
  const [requested, request] = useState(false);
  const [later, deliver] = useState(false);
  const [delivery, state] = useState('');
  const [working, wait] = useState(false);
  const b = briefs.find((x) => live || x.alias === alias);
  const newer = b?.sources?.some((s) =>
    clusters.some((c) => c.sourceSubmissionIds.includes(s.id) && (c.hostReply || '') !== s.reply),
  );
  const call = (action: string, data: Record<string, unknown> = {}) =>
    postJson<any>('/api/build-pack', { passcode, action, ...data });
  const selected = mine.filter((s) => chosen.includes(s.id));
  const context = selected.map((s) => {
    const c = clusters.find((c) => c.sourceSubmissionIds.includes(s.id));
    const t = config.talks.find((t) => t.id === s.talkId);
    return (
      (t ? t.badge + ' · ' + t.title : 'Earlier session') +
      ' — ' +
      s.sanitizedInput +
      (c?.hostReply
        ? ' · Host: ' + c.hostReply
        : c?.aiInstantAnswer
          ? ' · AI: ' + answerFor(s, c)
          : ' · Open')
    );
  });
  const personal = notes.filter((n) => chosen.includes(n.id)).map((n) => n.label + ' · ' + n.text);
  useEffect(() => {
    if (!live || working || props.busy) return;
    let cancelled = false,
      timer: number;
    async function load() {
      try {
        const data = await call('read');
        if (cancelled) return;
        setBriefs(data.brief ? [data.brief] : []);
        scheduledState(data.scheduled || '');
        state(data.delivery?.state || '');
        if (
          ['Queued', 'Generating'].includes(data.scheduled) ||
          ['Accepted', 'Sending'].includes(data.delivery?.state)
        )
          timer = window.setTimeout(load, 7000);
      } catch (e: any) {
        if (!cancelled) setStatus(e.message);
      }
    }
    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [passcode, props.closed, scheduled, working, props.busy]);
  async function act(fn: () => Promise<void>) {
    if (working) return;
    setStatus('');
    wait(true);
    props.onBusy(true);
    try {
      await fn();
    } catch (e: any) {
      setStatus(e.message);
    } finally {
      wait(false);
      props.onBusy(false);
    }
  }
  function generate(schedule = false) {
    return act(async () => {
      const data = {
        alias,
        ids: selected.map((s) => s.id),
        notes: personal,
        preferences: (language + ' · ' + topic + ' · ' + prefs).slice(0, 350),
        consent: true,
      };
      if (!live) {
        setBriefs([
          localBrief(alias, topic, [...context, ...personal]),
          ...briefs.filter((x) => x.alias !== alias),
        ]);
        setStatus('Practice pack ready · built locally.');
        return;
      }
      if (schedule) {
        const res = await call('schedule', {
          ...data,
          address: verified,
          emailConsent: later && !!verified,
        });
        scheduledState(res.scheduled);
        return;
      }
      const res = await call('brief', data);
      setBriefs([res.brief]);
      state('');
      setStatus('Ready · ' + res.brief.usage.model);
    });
  }
  function option(id: string, label: string) {
    return (
      <label key={id} className="pick">
        <input
          type="checkbox"
          checked={chosen.includes(id)}
          onChange={(e) => choose(e.target.checked ? [...chosen, id] : chosen.filter((x) => x !== id))}
        />
        {label}
      </label>
    );
  }
  return (
    <section className="personal">
      <h1>My Build Pack</h1>
      <p className="quiet intro">From your questions to a weekend project. Email is optional. </p>
      <div className="card choices">
        <h3>{topic}</h3>
        <small>
          {live
            ? 'Selected questions, related replies, chosen notes and preferences go to Gemini. Queued selections stay on the server up to 24 hours. Save your private code to retrieve a pack for up to 7 days with Redis.'
            : 'Practice · use a local example or open a recorded pack below. No API calls or emails.'}
        </small>
        <details open={notes.length > 0}>
          <summary>
            Choose sources · {selected.length} question{selected.length === 1 ? '' : 's'},{' '}
            {personal.length} private notes
          </summary>
          {mine.map((s) => option(s.id, s.sanitizedInput))}
          {notes.map((n) => option(n.id, 'Private · ' + n.text))}
          {!notes.length && !mine.length && (
            <p>Start with a topic below, or save a private note in Ask.</p>
          )}
        </details>
        <div className="row">
          <input
            className="input"
            aria-label="Project preferences"
            value={prefs}
            onChange={(e) => preferences(e.target.value)}
            placeholder="Interests, time or credit budget"
            maxLength={200}
          />
          <select aria-label="Brief language" value={language} onChange={(e) => lang(e.target.value)}>
            <option>English</option>
            <option>日本語</option>
            <option>English + 日本語</option>
          </select>
        </div>
        <div className="row">
          <button
            className="btn btn-primary"
            disabled={props.busy || working || !alias.trim()}
            onClick={() => generate()}
          >
            {working ? 'Working…' : live ? 'Consent & generate my brief' : 'Create practice pack'}
            <ArrowRight size={16} />
          </button>
          {live && !props.closed && scheduled !== 'Queued' && (
            <button className="btn" disabled={working} onClick={() => generate(true)}>
              Consent & generate after event
            </button>
          )}
        </div>
        {scheduled && (
          <div className="between">
            <span>After event · {scheduled}</span>
            {['Queued', 'Generating'].includes(scheduled) && (
              <button
                className="link"
                onClick={() =>
                  act(async () => {
                    await call('cancel');
                    scheduledState('Cancelled');
                  })
                }
              >
                Withdraw consent
              </button>
            )}
          </div>
        )}
        {status && <p role="status">{status}</p>}
      </div>
      {newer && (
        <p className="feedback">
          A speaker reply changed. Generate again to include it. No email will be sent.
        </p>
      )}
      {b && (
        <div className="card choices">
          <h3>Takeaways</h3>
          {b.sources?.length ? (
            <details>
              <summary>Sources used · {b.sources.length}</summary>
              {b.sources.map((s) => (
                <p key={s.id}>
                  {config.talks.find((t) => t.id === s.talkId)?.badge || 'Earlier session'} ·{' '}
                  {s.question}
                  <br />
                  {s.reply ? 'Host · ' + s.reply : s.ai ? 'AI · ' + s.ai : 'Awaiting reply'}
                </p>
              ))}
            </details>
          ) : null}
          {b.previous?.map((p) => (
            <details key={p.id}>
              <summary>Previous · {new Date(p.consentedAt).toLocaleString()}</summary>
              <BuildPackTab
                {...props}
                mode="replay"
                alias={p.alias}
                submissions={[]}
                briefs={[p]}
                onGenerateBrief={() => Promise.resolve()}
              />
            </details>
          ))}
          {b.keyTakeaways.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
          <p>{b.recommendedProject.architectureNote}</p>
          <small>
            {b.recommendedProject.estimatedCreditUse} · Estimate only. Your balance is unknown.
          </small>
          {context.length > 0 && (
            <details>
              <summary>Latest replies & open questions</summary>
              {context.map((s, i) => (
                <p key={i}>{s}</p>
              ))}
            </details>
          )}
        </div>
      )}
      <BuildPackTab
        {...props}
        mode={live ? 'live' : 'replay'}
        submissions={mine}
        onGenerateBrief={() => generate()}
      />
      <div className="card choices">
        <h3>Email me my Build Pack</h3>
        {!live || !props.email ? (
          <p className="quiet">
            Delivery is unavailable here.{' '}
            {b
              ? 'Use Email preview & export above to download HTML or EML.'
              : 'Create a pack to preview and download it.'}
          </p>
        ) : (
          <>
            <small>
              Verify one address. Verification expires in 24 hours. No automatic emails unless you opt
              in.
            </small>
            {!verified ? (
              <>
                <input
                  className="input"
                  type="email"
                  placeholder="Your email"
                  value={address}
                  onChange={(e) => email(e.target.value)}
                />
                <button
                  className="btn"
                  disabled={working || !address}
                  onClick={() =>
                    act(async () => {
                      await call('request-code', { address, consent: true });
                      request(true);
                    })
                  }
                >
                  Send verification code
                </button>
                {requested && (
                  <div className="row">
                    <input
                      className="input"
                      placeholder="Six-digit code"
                      value={otp}
                      onChange={(e) => code(e.target.value)}
                    />
                    <button
                      className="btn"
                      onClick={() =>
                        act(async () => verify((await call('verify', { code: otp })).address))
                      }
                    >
                      Verify
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p>{verified}</p>
                {!props.closed && (
                  <label>
                    <input type="checkbox" checked={later} onChange={(e) => deliver(e.target.checked)} />{' '}
                    Include email when I schedule my after-event pack above.
                  </label>
                )}
                {b && (
                  <button
                    className="btn"
                    disabled={working || (!!delivery && delivery !== 'Unconfirmed')}
                    onClick={() =>
                      act(async () =>
                        state(
                          (await call('email', { briefId: b.id, address: verified, consent: true }))
                            .state,
                        ),
                      )
                    }
                  >
                    Send this pack now
                  </button>
                )}
              </>
            )}
            {delivery && <p>Delivery · {delivery}</p>}
          </>
        )}
        {live && (
          <p>
            <button
              className="link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(sessionId());
                  setStatus('Private code copied. Use Join live → Recover a pack within 7 days.');
                } catch {
                  setStatus('Clipboard unavailable. Try My Notes.');
                }
              }}
            >
              Copy private recovery code
            </button>
          </p>
        )}
        {live && b && (
          <button
            className="link"
            onClick={() =>
              act(async () => {
                await call('erase');
                setBriefs([]);
                verify('');
                scheduledState('Cancelled');
              })
            }
          >
            Delete my saved pack & cancel pending requests
          </button>
        )}
      </div>
    </section>
  );
}
export function Recovery({
  recover,
  standalone,
}: {
  standalone?: boolean;
  recover: (brief: BuildBrief) => void;
}) {
  const [roomName, room] = useState('');
  const [msg, say] = useState('');
  const [code, set] = useState('');
  return (
    <details open={standalone}>
      <summary hidden={standalone}>Recover a pack</summary>
      <p>
        Already generated a pack? Enter the private recovery code you copied from My Notes or My Build
        Pack within 7 days. Leave the room name blank for an older event without a room name.
      </p>
      <input
        className="input"
        placeholder="Room name, if used"
        value={roomName}
        onChange={(e) => room(e.target.value)}
      />
      <input
        type="password"
        className="input"
        placeholder="Private recovery code"
        value={code}
        onChange={(e) => set(e.target.value)}
      />
      <button
        className="btn"
        type="button"
        onClick={async () => {
          try {
            const res = await postJson<{ brief: BuildBrief; scheduled: string }>('/api/build-pack', {
              action: 'recover',
              roomName,
              recovery: code.trim(),
            });
            if (res.brief) recover(res.brief);
            else say('Status · ' + res.scheduled);
          } catch (e: any) {
            say(e.message);
          }
        }}
      >
        Retrieve my copy
      </button>
      {msg && <p role="status">{msg}</p>}
    </details>
  );
}
