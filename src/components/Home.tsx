import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  Download,
  Github,
  Eye,
  EyeOff,
  ChevronDown,
  Mic,
  ShieldCheck,
  Languages,
  Network,
  Bot,
  Volume2,
  FileDown,
} from 'lucide-react';
import { postJson, restoreId, type HealthResponse } from '../utils/api';
import { downloadBlob } from '../utils/exporters';
import './home.css';
import { Brand, loopPath } from './Brand';
import { Tour, type DemoView } from './Tour';
import type { BuildBrief } from '../types';
import { Recovery } from './Audience';
const sandbox = import.meta.env.MODE === 'demo';
const repo = 'https://github.com/javaskrskr/loopback';
const deployGuide = repo + '/blob/main/SELF_HOSTING.md';

function LightLoop() {
  return (
    <svg className="light-loop" viewBox="0 0 1000 500" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="spectrum" x1="0" y1=".4" x2="1" y2=".65">
          <stop stopColor="#9ef4ff" />
          <stop offset=".45" stopColor="#3c91ff" />
          <stop offset="1" stopColor="#8078ff" />
        </linearGradient>
        <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="white" />
          <stop offset=".45" stopColor="#e8faff" />
          <stop offset=".95" stopColor="#aacdff" stopOpacity=".03" />
        </linearGradient>
        <linearGradient id="reflection" x1="0" y1="0" x2="0" y2="1">
          <stop offset=".3" stopColor="#628dff" stopOpacity="0" />
          <stop offset="1" stopColor="#9cdaff" />
        </linearGradient>
        <radialGradient id="halo-fade" gradientUnits="userSpaceOnUse" cx="500" cy="250" r="445">
          <stop offset=".18" stopColor="white" stopOpacity="0" />
          <stop offset=".46" stopColor="white" stopOpacity=".14" />
          <stop offset=".83" stopColor="white" />
        </radialGradient>
        <mask id="halo-mask" maskUnits="userSpaceOnUse" x="-350" y="-350" width="1700" height="1200">
          <rect x="-350" y="-350" width="1700" height="1200" fill="url(#halo-fade)" />
        </mask>
        <path id="orbit" d={loopPath} pathLength="2250" />
        {[70, 32, 14, 5].map((n) => (
          <filter key={n} id={'blur' + n} x="-60%" y="-70%" width="220%" height="240%">
            <feGaussianBlur stdDeviation={n} />
          </filter>
        ))}
      </defs>
      <g className="halo" stroke="url(#spectrum)">
        <use href="#orbit" strokeWidth="108" opacity=".64" filter="url(#blur70)" />
        <use href="#orbit" strokeWidth="49" filter="url(#blur32)" />
        <use href="#orbit" strokeWidth="22" filter="url(#blur14)" />
        <use href="#orbit" stroke="url(#reflection)" strokeWidth="48" filter="url(#blur32)" />
        <use href="#orbit" stroke="url(#reflection)" strokeWidth="23" filter="url(#blur14)" />
        <use href="#orbit" stroke="url(#rim)" strokeWidth="20" filter="url(#blur5)" />
        <use href="#orbit" stroke="url(#rim)" strokeWidth="8" />
        <use
          href="#orbit"
          strokeWidth="30"
          stroke="#ffffff"
          strokeDasharray="192 933"
          strokeLinecap="round"
          filter="url(#blur14)"
          className="glint"
        />
      </g>
    </svg>
  );
}

const systems = [
  ['Voice questions', Mic],
  ['Safety screening', ShieldCheck],
  ['Bilingual answers', Languages],
  ['Parallel routing · Swarm', Network],
  ['Managed Agent', Bot],
  ['Closing audio', Volume2],
] as const;

function TechMenu() {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false;
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  return (
    <details
      className="tech-menu"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          ref.current!.open = false;
          ref.current!.querySelector('summary')?.focus();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }}
    >
      <summary>
        Technology <ChevronDown size={15} />
      </summary>
      <div>
        {systems.map(([name, Icon], i) => (
          <a
            href={'#system-' + i}
            key={name}
            onClick={() => {
              const section = document.getElementById('system-' + i) as HTMLDetailsElement;
              section.open = true;
              ref.current!.open = false;
            }}
          >
            <Icon size={21} />
            {name}
          </a>
        ))}
      </div>
    </details>
  );
}

function Technology({ health }: { health?: HealthResponse }) {
  const models = health?.models;
  const features = [
    [
      models?.fast,
      'In a live room, tap Ask → Voice to send up to 30 seconds. Gemini transcribes English, Japanese or a mix, then associates the question with a slide. The stage microphone stays off.',
    ],
    [
      models?.decision,
      'The Decisions API screens for personal information, harassment, injection and security or safety risks. Held submissions stay out of the public Q&A.',
    ],
    [
      models?.reasoning,
      'Gemini groups similar questions on each slide and drafts an answer with a reason, using available page context. The presenter sees English. Guests can switch to 日本語 on their phones.',
    ],
    [
      models?.decision,
      'Loopback sends a Decisions API request for each group in parallel. This is the app’s swarm pattern. It ranks suitable topics by audience size, relevance and routing confidence.',
    ],
    [
      health?.managed ? 'Antigravity · configured' : health ? 'Direct Gemini mode' : undefined,
      'When enabled, the agent handles requested slide edits, Build Pack briefs and starter demos. Google stores these requests. Live question grouping runs separately.',
    ],
    [
      models?.tts,
      'In the standalone slide editor, select the takeaway slide and choose Generate MC Audio. Gemini reads your wrap-up script on demand. Spoken comments on stage are not translated live.',
    ],
  ];
  return (
    <section id="technology">
      <div>
        <small>Inside Loopback</small>
        <h2>
          What runs
          <br />
          behind the talk?
        </h2>
        <p>
          These tools run in live rooms. The demo uses recorded or sample answers. Check room activity in
          the host view for model calls.
        </p>
      </div>
      <div className="services">
        {features.map(([model, body], i) => (
          <details key={i} id={'system-' + i} open={i === 0}>
            <summary>
              <small>0{i + 1}</small>
              {systems[i][0]}
            </summary>
            <p>{body}</p>
            {model && <small>{model}</small>}
          </details>
        ))}
      </div>
    </section>
  );
}
type GoogleIdentity = {
  initialize(options: { client_id: string; callback: (result: { credential: string }) => void }): void;
  renderButton(el: HTMLElement, options: Record<string, string>): void;
};
let googleLoader: Promise<GoogleIdentity> | undefined;
function loadGoogle() {
  if (!googleLoader) {
    googleLoader = new Promise<GoogleIdentity>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.referrerPolicy = 'strict-origin-when-cross-origin';
      script.onload = () => {
        const id = (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google
          ?.accounts?.id;
        if (id) resolve(id);
        else reject();
      };
      script.onerror = () => reject();
      document.head.appendChild(script);
    }).catch((error) => {
      googleLoader = undefined;
      throw error;
    });
  }
  return googleLoader;
}
function GoogleButton({ client, login }: { client: string; login: (s: string) => void }) {
  const ref = useRef<HTMLDivElement>(null),
    cb = useRef(login);
  cb.current = login;
  const [attempt, retry] = useState(0),
    [failed, fail] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    let active = true;
    fail(false);
    const timeout = setTimeout(() => {
      if (active && !el.querySelector('iframe')?.getBoundingClientRect().height) fail(true);
    }, 6000);
    loadGoogle()
      .then((id) => {
        if (!active) return;
        id.initialize({
          client_id: client,
          callback: (result) => {
            if (active) cb.current(result.credential);
          },
        });
        id.renderButton(el, { type: 'standard', size: 'large', shape: 'pill' });
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
      clearTimeout(timeout);
      el.replaceChildren();
    };
  }, [client, attempt]);
  return (
    <div className="google-login">
      <div ref={ref} />
      {failed && (
        <div role="alert">
          <small>
            Google sign-in is unavailable here. The organizer can check that {location.origin} is an
            authorized JavaScript origin.
          </small>
          <button type="button" className="link" onClick={() => retry(attempt + 1)}>
            Retry Google sign-in
          </button>
        </div>
      )}
    </div>
  );
}
export function Home({
  health,
  join,
  demo,
  legacy,
  recover,
}: {
  health?: HealthResponse;
  join: (token: string) => Promise<void>;
  demo: (view?: DemoView) => void;
  legacy: () => void;
  recover: (brief: BuildBrief) => void;
}) {
  const hash = new URLSearchParams(location.hash.slice(1));
  const params = new URLSearchParams(location.search);
  const [mode, set] = useState(
    sandbox
      ? ''
      : hash.has('room')
        ? 'guest'
        : ['host', 'guest'].includes(params.get('role') || '')
          ? params.get('role')!
          : '',
  );
  const [visible, reveal] = useState(false);
  const [name, room] = useState(
    hash.get('room') || params.get('room') || localStorage.getItem('lb-last-room') || '',
  );
  const [secret, code] = useState(hash.get('join') || ''),
    [login, email] = useState('');
  const [error, say] = useState(''),
    [busy, wait] = useState(false);
  const host = mode === 'host';
  function open(v: string) {
    history.replaceState(null, '', location.pathname);
    reveal(false);
    set(v);
    code('');
    email('');
    say('');
    window.scrollTo(0, 0);
  }
  async function enter(credential?: string) {
    if (busy) return;
    if (!name.trim()) {
      say('Enter a room name first.');
      return;
    }
    wait(true);
    say('');
    try {
      const key = 'lb-device-' + name.normalize('NFKC').trim().toLowerCase();
      const device = localStorage.getItem(key) || crypto.randomUUID();
      if (!host && !login) localStorage.setItem(key, device);
      const r = await postJson<{ token: string; owner: string }>('/api/room', {
        name,
        ...(host
          ? { action: 'open-room', credential, admin: credential ? '' : secret.trim() }
          : { action: 'join-room', login, secret, device }),
      });
      localStorage.setItem('lb-last-room', name.trim());
      restoreId(r.owner);
      await join(r.token);
    } catch (e: any) {
      say(e.message);
      wait(false);
    }
  }
  return (
    <main className={mode ? 'landing' : 'landing welcome'}>
      <header>
        <button className="wordmark" onClick={() => open('')}>
          <Brand />
        </button>
        <nav>
          <a href="#how">How it works</a>
          <TechMenu />
          <a href={repo} target="_blank" rel="noreferrer" className="repo">
            <Github size={18} />
            GitHub
            <ArrowUpRight size={15} />
          </a>
          <button onClick={() => demo()}>
            Try the demo <ArrowUpRight size={17} />
          </button>
        </nav>
      </header>
      <section className="hero">
        {!mode ? (
          <article className="invitation">
            <LightLoop />
            <div className="headline">
              <div className="kicker">
                <i /> {sandbox ? 'Open source · English / 日本語' : 'Live audience Q&A'}
              </div>
              <h1>Let the talk flow.</h1>
              <p>
                {sandbox
                  ? 'Turn audience questions into a final Q&A slide. Try the sample talk without a key, or host your own with Gemini.'
                  : 'Ask in English or Japanese. See the top questions and answers on the final slide.'}
              </p>
            </div>
            <div className="entry-actions">
              {sandbox ? (
                <>
                  <div className="actions">
                    <button className="primary" onClick={() => demo('ask')}>
                      Try demo <ArrowRight size={19} />
                    </button>
                    <a href={deployGuide} target="_blank" rel="noreferrer">
                      Deploy your own <ArrowUpRight size={17} />
                    </a>
                  </div>
                  <div className="demo-links">
                    <button className="recover-link" onClick={() => demo('host')}>
                      Try hosting
                    </button>
                    <button className="recover-link" onClick={() => demo('closing')}>
                      See slide 32 <ArrowRight size={16} />
                    </button>
                    <a className="recover-link" href="https://loopback-1.vercel.app/Loopback.mp4">
                      Watch demo · 42s
                    </a>
                  </div>
                </>
              ) : (
                <>
                  <div className="actions">
                    <button className="primary" onClick={() => open('guest')}>
                      Join as audience <ArrowRight size={19} />
                    </button>
                    <button onClick={() => open('host')}>Host an event</button>
                  </div>
                  <button className="recover-link" onClick={() => open('pack')}>
                    <FileDown size={16} /> Open my saved Build Pack
                  </button>
                </>
              )}
            </div>
          </article>
        ) : mode === 'pack' ? (
          <article className="lookup">
            <button onClick={() => open('')}>
              <ArrowLeft size={17} />
              Back
            </button>
            <h2>Open my saved Build Pack</h2>
            <Recovery standalone recover={recover} />
          </article>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void enter();
            }}
          >
            <button type="button" onClick={() => open('')}>
              <ArrowLeft size={17} /> Back
            </button>
            <h2>{host ? 'Host an event' : 'Join the audience'}</h2>
            <p>
              {host
                ? health?.googleClientId
                  ? 'Enter the room name, then sign in with your approved Google account.'
                  : 'Enter a new or existing room name and the organizer code you were given. Google sign-in is not configured here.'
                : 'Use your event pass or the QR code on screen. You’ll get a fixed nickname in this room.'}
            </p>
            <label>
              Room name
              <input
                autoFocus
                required
                maxLength={64}
                value={name}
                onChange={(e) => room(e.target.value)}
                placeholder="Tokyo meetup"
              />
            </label>
            {host && health?.googleClientId && (
              <>
                <GoogleButton client={health.googleClientId} login={enter} />
                {health.organizerCodeEnabled && (
                  <small className="login-divider">or use an organizer code</small>
                )}
              </>
            )}
            {!host && (
              <label>
                Guest ID · leave blank for QR access
                <input
                  type="email"
                  autoComplete="username"
                  value={login}
                  onChange={(e) => email(e.target.value)}
                  placeholder="guest-…@loopback.invalid"
                />
              </label>
            )}
            {(!host || health?.organizerCodeEnabled !== false) && (
              <>
                <div className="credentials">
                  <label htmlFor="entry-code">{host ? 'Organizer code' : 'Guest pass or QR code'}</label>
                  <div>
                    <input
                      id="entry-code"
                      type={visible ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={secret}
                      onChange={(e) => code(e.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={visible ? 'Hide code' : 'Show code'}
                      aria-pressed={visible}
                      onClick={() => reveal(!visible)}
                    >
                      {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                      {visible ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
                <div className="actions">
                  <button disabled={!health?.liveConfigured || busy} className="primary">
                    {busy ? 'Joining…' : host ? 'Open host room' : 'Join room'} <ArrowRight size={17} />
                  </button>
                </div>
              </>
            )}
            {health && !health.liveConfigured && (
              <p role="alert">Live rooms are unavailable. Try the demo.</p>
            )}
            {error && <p role="alert">{error}</p>}
            {!host && (
              <button type="button" className="recover-link" onClick={legacy}>
                Have an older invite with just one code?
              </button>
            )}
            <small>
              {host
                ? health?.room === 'redis'
                  ? 'Room saved in Upstash. Guest passes are created inside.'
                  : 'Temporary room on this server. Restarting clears it.'
                : 'Questions go to Gemini for screening and may appear on stage. Private notes and ideas stay on this device unless you choose to share or include them.'}
            </small>
          </form>
        )}
        {mode && <LightLoop />}
      </section>
      <Tour demo={demo} />
      <Technology health={health} />
      <footer>
        <div>
          <small>
            Open source · MIT license ·{' '}
            <a className="source-link" href={repo} target="_blank" rel="noreferrer">
              GitHub ↗
            </a>
          </small>
          <h2>Run your own event.</h2>
          <p>
            Bring your own Gemini API key (BYOK). Deploy a copy on Vercel or Cloud Run, connect Upstash
            Redis and invite your audience. You control the accounts and pay for usage. Guests never need
            a key.
          </p>
        </div>
        <a href={deployGuide} target="_blank" rel="noreferrer">
          Deployment guide
          <ArrowUpRight size={18} />
        </a>
      </footer>
    </main>
  );
}
export function Passes({ passcode }: { passcode: string }) {
  const [count, set] = useState(1),
    [msg, say] = useState(''),
    [busy, wait] = useState(false);
  async function issue() {
    wait(true);
    try {
      const { passes } = await postJson<{ passes: { login: string; secret: string; alias: string }[] }>(
        '/api/room',
        { passcode, action: 'passes', count },
      );
      downloadBlob(
        [
          'Guest ID,Guest pass,Nickname',
          ...passes.map((p) => [p.login, p.secret, p.alias].join(',')),
        ].join('\r\n'),
        'loopback-guest-passes.csv',
        'text/csv',
      );
      say(passes.length + ' passes created. Store the CSV securely. Each pass is shown only once.');
    } catch (e: any) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <details className="settings">
      <summary>Generate guest passes</summary>
      <p>
        Enter your attendance count. Give each person their own row and the room name. IDs look like
        email addresses but cannot receive mail. Passes last up to 7 days.
      </p>
      <div className="row">
        <label>
          Guests{' '}
          <input
            style={{ width: 90 }}
            min={1}
            max={1000}
            type="number"
            value={count || ''}
            onChange={(e) => set(Number(e.target.value))}
          />
        </label>
        <button className="btn" disabled={busy || count < 1 || count > 1000} onClick={issue}>
          <Download size={16} /> Create CSV
        </button>
      </div>
      <p role="status">{msg}</p>
    </details>
  );
}
