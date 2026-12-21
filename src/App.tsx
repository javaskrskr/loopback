import {Closing,Themes,PersonalPDF,GuardDetail,Learn} from './components/Live'
import {stageTopics} from './utils/live'
import { Connect, PdfEditor, Viewer } from './components/Presentation';
import { openDeck, uploadDeck, type Deck } from './utils/pdf';
import { examples, numberOf, pageId, pageConfig, type PageEdits, type StageState } from './utils/pages';
import { useEffect, useRef, useState, lazy, Suspense } from 'react';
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
  generateMcAudio,
  generateStarterDemo,
  runAggregate,
  submitSignal,
} from './utils/api';
import { mergeAutomatic } from './utils/review';
import { buildSlidesFromClusters } from './utils/slides';
import { tryQuestion } from './utils/demo';
import { CollectTab } from './components/CollectTab';
import { TriageTab } from './components/TriageTab';
import { SlidesTab } from './components/SlidesTab';
import { BuildPackTab } from './components/BuildPackTab';
import { Notes, Pack, Recovery, type Note } from './components/Audience';
const Review = lazy(() => import('./components/Review').then((m) => ({ default: m.Review })));
import { HostTools } from './components/HostTools';
import { sessionId, postJson } from './utils/api';
import { Agenda, Questions, Stage, type Edit } from './components/Session';

const snapshot = rawSnapshot as unknown as DemoSnapshot;
type View = 'closing'|'ask' | 'host' | 'pack' | 'editor' | 'notes' | 'review';
const joinToken = location.hash.match(/^#join=([a-z0-9]{10})$/)?.[1] || '';
const initialRole = location.hash === '#host' ? 'host' : 'ask';
const localDeck = import.meta.env.DEV ? import.meta.env.VITE_LOCAL_DECK || '' : '';

export default function App() {
  const [health, setHealth] = useState<HealthResponse>();
  const [recovered, recover] = useState<BuildBrief>();
  const [joining, setJoining] = useState(!!joinToken);
  const [code, setCode] = useState(joinToken);
  const [live, setLive] = useState<{ passcode: string; host: boolean }>();
  const [view, setView] = useState<View>(initialRole);
  const host = view==='closing'||view === 'host' || view === 'editor' || view === 'review';
  const mode = live ? 'live' : 'replay';
  const baseConfig = live && health ? health.eventConfig : snapshot.eventConfig;
  const passcode = live?.passcode || '';
  const [alias, setAlias] = useState(snapshot.eventConfig.demoAliases[0]);
  const [talkId, setTalkId] = useState('');
  const [original, setOriginal] = useState('');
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
  const [deck, setDeck] = useState<Deck>();
  const [page, setPage] = useState(1);
  const [pin, setPin] = useState(0);
  const [edits, setEdits] = useState<PageEdits>({});
  const [opening, setOpening] = useState(false);
  const [qaEditor, setQaEditor] = useState(false);
  const [agendaCard, setAgendaCard] = useState<RoomView['agendaCard']>();
  const [roomStage, setRoomStage] = useState<StageState | null>(null);
  const requestId = useRef(0);
  const syncVersion = useRef(0);
  const outbox = useRef(Promise.resolve());
  const activePage = pin || page;
  const [topics, setTopics] = useState<Record<string, string>>({});
  const config = deck ? pageConfig(baseConfig, deck) : baseConfig;
  if (deck && live) for (const t of config.talks) if (topics[t.id]) t.title = topics[t.id];
  const initialUrl =
    sessionStorage.getItem('loopback-pdf') ?? localStorage.getItem('loopback-drive') ?? localDeck;

  const [pushId, push] = useState<string>();
  const [insertion, insert] = useState<SlideItem>();
  const [checks,check]=useState<NonNullable<RoomView['checks']>>([])
  const [held,heldCount]=useState(0)
  function ending(id?:string){push(id);show('closing')}
  const [closed, close] = useState(false);
  const notesKey = 'loopback-notes-' + mode + '-' + config.eventId + '-' + (live ? sessionId() : alias);
  const [book, storeBook] = useState<Record<string, Note[]>>({});
  const notes: Note[] = book[notesKey] || JSON.parse(localStorage.getItem(notesKey) || '[]');
  function saveNotes(list: Note[]) {
    storeBook({ ...book, [notesKey]: list });
    localStorage.setItem(notesKey, JSON.stringify(list));
  }
  const track = (usage: UsageRecord) => setUsageLog((log) => [...log, usage]);
  function openReview(id?: string, slide?: SlideItem) {
    insert(slide);
    push(id);
    show('review');
  }
  async function finish() {
    if (busy) return;
    setBusy(true);
    try {
      const result = live
        ? await postJson<any>('/api/review', { passcode, action: closed ? 'reopen' : 'finish-event' })
        : { closed: !closed };
      close(result.closed);
      flash(
        result.failed ? 'error' : 'info',
        result.failed
          ? 'Some pack jobs need attention.'
          : result.closed
            ? 'Event closed. Your deck is still private.'
            : 'Questions reopened.',
      );
    } catch (e: any) {
      flash('error', e.message);
    } finally {
      setBusy(false);
    }
  }
  function resetReplay(source?: Deck) {
    close(false);
    const cfg = source ? pageConfig(snapshot.eventConfig, source) : snapshot.eventConfig;
    const sample = source?.key.startsWith('audio-')
      ? Object.entries(examples).map(([p, text], i) =>
          tryQuestion(
            text,
            pageId(source, +p),
            i === 0 ? snapshot.eventConfig.demoAliases[0] : 'guest-' + p,
            cfg,
            'sample-' + pageId(source, +p),
          ),
        )
      : [];
    for(const s of sample){
      const id=s.item.talkId
      const p=Number(id.split('-').at(-1))
      const answers:Record<number,string>={1:'Start with a short bilingual recording. Compare transcription accuracy, latency and cost on the same clip.',11:'When scores are close, ask for clarification. Compare both routes on examples before choosing a threshold.',10:'List the possible destinations, score the request against each and use a fallback for uncertain cases.',16:'人名の読み方を短い例文で比較し、日本語話者に確認してもらいましょう。'}
      s.cluster.aiInstantAnswer=answers[p]||'Try two short examples for '+s.cluster.theme.toLowerCase()+'. Compare the results and note where they differ.'
    }
    const result = source
      ? { clusters: sample.map((s) => s.cluster), emergingThemes: [], usage: [], updatedAt: '' }
      : snapshot.aggregation;
    setSubmissions(source ? sample.map((s) => s.item) : snapshot.submissions);
    setAggregation(result);
    setUsageLog(source ? [] : snapshot.usageLog);
    setHostSteer(source ? '' : snapshot.hostSteer);
    setBriefs(source ? [] : snapshot.briefs);
    setMcAudio(source ? undefined : snapshot.mcAudio);
    setUndoStack([]);
    setPaused(false);
    setHighlight('');
    setTalkId('');
    currentSlides.current = source
      ? buildSlidesFromClusters(result.clusters, [], cfg)
      : snapshot.deck.slides;
    setSlides(currentSlides.current);
  }
  function publish(next: StageState | null, agendaCard?: StageState['card']) {
    if (!live?.host) return;
    const seq = ++syncVersion.current;
    setRoomStage(next);
    outbox.current = outbox.current.then(async () => {
      if (seq !== syncVersion.current) return;
      try {
        await readRoom(passcode, { action: 'present', stage: next, agendaCard });
      } catch (e) {
        flash('error', 'Stage could not sync. Check the connection and try again.');
      }
    });
  }
  async function connect(input: string | File, shared?: StageState, restoring = false, slot?: string) {
    const seq = ++requestId.current;
    setOpening(true);
    setNotice(null);
    try {
      const next = input ? await openDeck(input, passcode, shared?.slot || slot) : undefined;
      if (next && live?.host && typeof input !== 'string') next.url = await uploadDeck(next, passcode);
      if (seq !== requestId.current) {
        next?.pdf.destroy();
        return;
      }
      if (shared && (shared.key !== next?.key || shared.count !== next?.count)) {
        next?.pdf.destroy();
        throw Error('The Drive PDF changed. Ask the host to reconnect it.');
      }
      const saved =
        next && !live
          ? JSON.parse(sessionStorage.getItem('loopback-pages-' + next.key) || 'null')
          : null;
      const nextEdits = shared?.edits || saved?.edits || {};
      const n = shared?.page || saved?.page || 1;
      setDeck(next);
      setPin(0);
      setPage(n);
      setEdits(nextEdits);
      setQaEditor(false);
      if (!live) {
        sessionStorage.setItem('loopback-pdf', next?.url || '');
        if (next?.url && next.url !== localDeck) localStorage.setItem('loopback-drive', next.url);
        else localStorage.removeItem('loopback-drive');
        resetReplay(next);
      } else if (!shared || restoring) {
        publish(
          next
            ? {
                key: next.key,
                slot: next.slot,
                count: next.count,
                url: next.url,
                page: n,
                edits: nextEdits,
              }
            : null,
        );
        refreshDeck(aggregation, next ? pageConfig(baseConfig, next) : baseConfig, true);
        setPaused(false);
      }
    } catch (e: any) {
      if (seq === requestId.current) flash('error', e.message || 'Could not load this PDF.');
    } finally {
      if (seq === requestId.current) setOpening(false);
    }
  }
  useEffect(() => {
    if (initialUrl) void connect(initialUrl);
    return () => {
      requestId.current++;
    };
  }, []);
  useEffect(
    () => () => {
      deck?.pdf.destroy();
    },
    [deck],
  );
  useEffect(() => {
    if (!live) return;
    if (!roomStage) {
      if (!live.host) {
        setDeck(undefined);
        setPin(0);
        requestId.current++;
        setOpening(false);
      }
      return;
    }
    if (deck?.key !== roomStage.key) {
      void connect(roomStage.url, roomStage);
    } else if (!live.host) {
      setPage(roomStage.page);
      setEdits(roomStage.edits);
    }
  }, [roomStage?.key, roomStage?.page, JSON.stringify(roomStage?.edits), deck?.key, live]);
  function updateSource(n: number, layers = edits) {
    if (!deck || n < 1 || n > deck.count) return;
    setPage(n);
    setEdits(layers);
    const state = {
      page: n,
      edits: layers,
      url: deck.url,
      slot: deck.slot,
      key: deck.key,
      count: deck.count,
    };
    if (live) publish(state);
    else sessionStorage.setItem('loopback-pages-' + deck.key, JSON.stringify(state));
  }
  function jump(id: string) {
    if (!deck) return;
    const n = numberOf(id, deck);
    if (n) host ? updateSource(n) : setPin(n);
    window.scrollTo(0, 0);
  }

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
    if (next === 'host') setPin(0);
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
    const previous = currentSlides.current;
    if (force) {
      currentSlides.current = next;
      setSlides(next);
    } else if (!paused) {
      currentSlides.current = next;
      setSlides((old) => mergeAutomatic(previous, old, next));
    }
  }

  function applyRoom(room: RoomView, first = false) {
    const result = {
      clusters: room.clusters,
      emergingThemes: room.emergingThemes,
      usage: room.usage,
      updatedAt: room.updatedAt,
    };
    if (!room.host || first) setRoomStage(room.stage);
    setAgendaCard(room.agendaCard);
    setTopics(room.topics || {});
    setSubmissions(room.submissions);check(room.checks||[]);heldCount(room.heldCount||0)
    setPending(room.pending);
    close(room.closed);
    setAggregation(result);
    if (room.host)
      refreshDeck(
        result,
        !first && deck
          ? config
          : room.stage
            ? pageConfig(health!.eventConfig, room.stage)
            : health?.eventConfig,
        first,
      );
    if (first) {
      setHostSteer(room.hostSteer || '');
      if (room.host) setOriginal(room.original || deck?.url || initialUrl);
    }
  }

  // Polling is read-only unless the server reports new approved submissions.
  // A room lease coalesces work when multiple participants notice the same batch.
  useEffect(() => {
    if (!live || busy) return;
    if(retry){const t=setTimeout(()=>setRetry(false),12000);return()=>clearTimeout(t)}
    let cancelled = false;
    let timer: number;
    async function poll(sync: boolean) {
      const request = version.current;
      try {
        const room = await readRoom(passcode, sync ? { action: 'sync' } : {});
        if (cancelled || request !== version.current) return;
        applyRoom(room);
        timer = window.setTimeout(() => poll(room.pending), room.pending ? 1800 : live?.host?2400:4300);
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
  }, [live, busy, paused, mcAudio, retry, deck]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !health) return;
    setBusy(true);
    try {
      const room = await readRoom(code);
      requestId.current++;
      setOpening(false);
      setDeck(undefined);
      setPage(1);
      setPin(0);
      setEdits({});
      setQaEditor(false);
      setLive({ passcode: code, host: room.host });
      setAlias(room.submissions[0]?.alias || 'builder-' + sessionId().slice(0, 5));
      if (joinToken) window.history.replaceState(null, '', location.pathname);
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
    kind?: string;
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
      if (deck && !numberOf(input.talkId, deck)) throw Error('Choose a slide.');
      const name = alias.trim();
      if (!/^[\p{L}\p{N}_-]{1,32}$/u.test(name))
        throw new Error('Use letters, digits, hyphens or underscores in your alias.');
      setAlias(name);
      let item: Submission;
      if (!live) {
        const demo = tryQuestion(input.rawInput || '', input.talkId, name, config);
        item = demo.item;
        if (input.kind === 'idea' || input.kind === 'note') item.kind = input.kind;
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
        {if(live)check(old=>[item,...old]);flash('info','Kept private. See your safety report below.')}
      else
        flash(
          'info',
          live
            ? 'Question received. We’ll update its destination here.'
            : 'Added to the demo stage. Switch to Host to see it.',
        );
      if (deck) setPin(0);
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
    const next = buildSlidesFromClusters(
      aggregation.clusters,
      aggregation.emergingThemes,
      config,
      Boolean(mcAudio),
    );
    setSlides(mergeAutomatic(currentSlides.current, slides, next));
    currentSlides.current = next;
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

  async function rewriteLayer(page: number, text: string, instruction: string) {
    if (!live?.host || !deck) return;
    setBusy(true);
    try {
      const topic = config.talks[page - 1];
      const res = await aiEditSlides({
        passcode,
        slides: [
          {
            id: 'caption',
            type: 'custom',
            talkId: topic.id,
            badge: topic.badge,
            title: text,
            subtitle: topic.title,
            bullets: [],
            speakerNotes: '',
          },
        ],
        instruction:
          'Return a single slide. Write only its title as a short caption, at most 120 characters. Topic is in subtitle. ' +
          instruction,
      });
      setUsageLog((list) => [...list, res.usage]);
      return res.slides[0].title.slice(0, 200);
    } catch (e: any) {
      flash('error', e.message);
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
    (s) => (live || s.alias === alias.trim()) && s.guard.guard_action !== 'quarantine_host_only',
  );
  const usage = live
    ? [...submissions.flatMap((s) => s.usage), ...aggregation.usage, ...usageLog]
    : usageLog;
  const spend = usage.reduce((a, u) => a + u.estimatedUsd, 0);
  const blocked = held+submissions.filter((s) => s.guard.guard_action === 'quarantine_host_only').length;
  const reports=live?checks:submissions.filter(s=>s.alias===alias&&s.guard.guard_action==='quarantine_host_only')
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
                <span className="demo">{deck ? 'PDF practice' : 'Replay'}</span>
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
        {!host && (
          <nav className="subnav" aria-label="Audience tools">
            {(['ask', 'notes', 'pack'] as const).map((v, i) => (
              <button key={v} disabled={busy} aria-pressed={view === v} onClick={() => show(v)}>
                {['Ask', 'My Notes', 'My Build Pack'][i]}
              </button>
            ))}
          </nav>
        )}
        {closed && (
          <div className="feedback">
            Event closed · Your notes, replies and Build Pack are still available.
          </div>
        )}
        {opening && (
          <p className="feedback" role="status">
            Opening presentation…
          </p>
        )}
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
        {recovered && (
          <div className="scrim">
            <section className="join-box" role="dialog" aria-label="Recovered Build Pack">
              <button className="btn" onClick={() => recover(undefined)}>
                Close private copy
              </button>
              <h2>Your saved Build Pack</h2>
              {recovered.keyTakeaways.map((v, i) => (
                <p key={i}>{v}</p>
              ))}
              <BuildPackTab
                mode="replay"
                alias={recovered.alias}
                onAliasChange={() => {}}
                config={config}
                submissions={[]}
                briefs={[recovered]}
                busy={false}
                onGenerateBrief={async () => {}}
                onGenerateStarterDemo={async () => {}}
              />
            </section>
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
                  <small>
                    Your code determines your role. Questions may appear on stage. Raw text or audio goes
                    to Gemini before masking. Loopback drops the recording after processing.{' '}
                    {health.managed ? 'Google stores managed agent requests.' : ''}
                  </small>
                  <details>
                    <summary>Privacy & recovery</summary>
                    <small>
                      QR codes last 4 hours. Inbox and room uploads expire after 24 hours of storage.
                      Packs and revisions last up to 7 days in Redis. Memory rooms reset on restart.
                      Private notes stay in this browser until deleted. Verification addresses expire in
                      24 hours. Delivery records last up to 7 days. Provider retention is separate. Save
                      your private recovery code in My Notes.
                    </small>
                  </details>

                  <button className="btn btn-primary" disabled={busy}>
                    Join room <ArrowRight size={16} />
                  </button>
                  <Recovery
                    recover={(v) => {
                      recover(v);
                      setJoining(false);
                      setCode('');
                    }}
                  />
                </>
              ) : (
                <p>This site is in demo mode. Ask the organizer for the live event link.</p>
              )}
              {notice && <span role="alert">{notice.text}</span>}
            </form>
          </div>
        )}
        {!host&&deck&&<PersonalPDF deck={deck} notes={notes}/>}
        {view==='closing'&&<Closing {...{config,deck,edits,pending,closed,finish}} initial={pushId} live={!!live} clusters={aggregation.clusters}
         onExit={()=>{if(deck)updateSource(page);else publish(null);show('host')}}
         send={(n,card)=>{if(deck)publish({page:n,url:deck.url,count:deck.count,key:deck.key,slot:deck.slot,edits,card});else publish(null,card)}}/>}
        {!host&&view!=='pack'&&reports.length>0&&<div className="reports"><strong>Only visible to you · Excluded from Q&A and packs</strong>{reports.map(s=><GuardDetail key={s.id} guard={s.guard}/>)}</div>}
        {view === 'notes' && (
          <div className="notebook-wrap">
            <Notes
              {...{ notes, busy, closed }}
              save={saveNotes}
              live={!!live}
              jump={(id) => {
                show('ask');
                if (deck) jump(id);
                else setTalkId(id);
              }}
              share={(n) =>
                send({
                  talkId: n.talkId || (deck ? pageId(deck, activePage) : talkId),
                  rawInput: n.text,
                  kind: n.type,
                })
              }
            />
            <Questions
              jump={
                deck
                  ? (id) => {
                      show('ask');
                      jump(id);
                    }
                  : undefined
              }
              items={mine}
              clusters={aggregation.clusters}
              {...{ config, edit, highlight }}
            />
          </div>
        )}
        {view === 'ask' && !opening && (
          <div className="columns">
            <div>
              <CollectTab
                {...{ config, mode, alias, setTalkId, busy, closed }}
                onPrivate={(text, type) => {
                  const id = deck ? pageId(deck, activePage) : talkId;
                  saveNotes([
                    {
                      id: crypto.randomUUID(),
                      text,
                      type,
                      talkId: id,
                      label: config.talks.find((t) => t.id === id)?.badge || config.title,
                    },
                    ...notes,
                  ]);
                  setPin(0);
                  flash('info', 'Saved privately in My Notes.');
                }}
                onDraft={live && deck && !pin ? () => setPin(page) : undefined}
                talkId={deck ? pageId(deck, activePage) : talkId}
                deckPage={deck ? activePage : undefined}
                onAliasChange={setAlias}
                onSubmitText={(talkId, rawInput, kind) => send({ talkId, rawInput, kind })}
                onSubmitAudio={async (talkId, audioBase64, audioMimeType) => {
                  await send({ talkId, audioBase64, audioMimeType });
                }}
              />
              <Questions
                jump={deck ? jump : undefined}
                items={mine}
                clusters={aggregation.clusters}
                {...{ config, edit, highlight }}
              />
              {!deck && (
                <button className="pack-link" onClick={() => show('pack')}>
                  <PackageOpen size={22} />
                  <span>
                    My build pack<small>Turn your questions into a starter project</small>
                  </span>
                  <ArrowRight size={18} />
                </button>
              )}
            </div>
            {deck ? (
              <Viewer
                {...{ deck, edits, slides, host }}
                page={activePage}
                card={live && !pin ? roomStage?.card : undefined}
                talks={config.talks}
                go={setPin}
                follow={pin ? () => setPin(0) : undefined}
              />
            ) : (
              <div>
                {live && agendaCard && (
                  <section className="card">
                    <small>On stage · {agendaCard.label}</small>
                    <h2>{agendaCard.title}</h2>
                    {agendaCard.bullets.map((v, i) => (
                      <p key={i}>{v}</p>
                    ))}
                  </section>
                )}
                <Agenda
                  {...{ config, talkId }}
                  choose={(id) => {
                    setTalkId(talkId === id ? '' : id);
                    document.querySelector('textarea')?.focus();
                  }}
                />
              </div>
            )}
          </div>
        )}
        {view === 'host' && (
          <div className="columns host-columns">
            <div>
              <div className="eyebrow">
                Host <span>主催者</span> · {config.title}
              </div>
              <div className="between host-title">
                <h1>Live room</h1>
                <button className="btn btn-primary" disabled={opening} onClick={()=>ending()}>Closing Q&A <ArrowRight size={16}/></button>
              </div>
              <p className="quiet intro">Keep presenting. Loopback groups questions and prepares answers for the end of your talk.</p>
              <Themes topics={stageTopics(aggregation.clusters,config)} pending={pending} onShow={ending}/>
              <details className="settings"><summary>Question inbox & routing</summary>
              <TriageTab
                push={ending}
                jump={deck ? jump : undefined}
                current={deck ? pageId(deck, page) : undefined}
                key={deck?.key || 'base'}
                {...{ config, mode, submissions, aggregation, hostSteer, busy, edit }}
                onHostSteerChange={setHostSteer}
                onReaggregate={handleReaggregate}
              /></details>
            </div>
            <div className="sticky">
              {deck ? (
                <Viewer
                  {...{ deck, edits, slides, page, host }}
                  presentCard={(card) => {
                    if (live)
                      publish({
                        key: deck.key,
                        slot: deck.slot,
                        count: deck.count,
                        url: deck.url,
                        page,
                        edits,
                        card,
                      });
                  }}
                  end={()=>ending()} signals={submissions} auto={!paused}
                  talks={config.talks}
                  go={updateSource}
                  edit={() => {
                    setQaEditor(false);
                    show('editor');
                  }}
                />
              ) : (
                <Stage slides={slides} editDeck={() => show('editor')} />
              )}
              <HostTools
                talks={baseConfig.talks}
                restore={(s) => connect(s.url, s, true)}
                key={deck?.key || 'room'}
                {...{ deck, page, passcode }}
                onUsage={track}
              />
              <Connect
                key={original + (deck?.key || '')}
                loading={opening}
                initial={original || (!live ? deck?.url : '')}
                live={!!live}
                active={!!deck}
                talks={baseConfig.talks}
                connect={(v, slot) => connect(v, undefined, false, slot)}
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
                  Behind the scenes · Room activity <ChevronDown size={14} />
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
                {!live && !deck && (
                  <p>
                    Recorded batch · {snapshot.metrics.avgGuardLatencyMs} ms mean guard time · 163.9 s
                    total
                  </p>
                )}
                {live && (
                  <p>
                    {health?.room} · {health?.tasks ? 'Cloud Tasks configured' : 'Browser sync'} ·{' '}
                    {health?.email ? 'Email configured' : 'Download only'}
                    <br />
                    {health?.managed
                      ? 'Managed agent enabled · Google stores agent requests'
                      : 'Direct Gemini model calls'}
                  </p>
                )}
                <details>
                  <summary>Model calls · {usage.length}</summary>
                  {usage.map((u, i) => (
                    <p key={i}>
                      {u.stage} · {u.model} · {u.latencyMs} ms
                      <br />
                      In {u.inputTokens} · Out {u.outputTokens} · Thinking {u.thoughtTokens} · ≈ $
                      {u.estimatedUsd.toFixed(5)}
                    </p>
                  ))}
                </details>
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
        {(view === 'review' || view === 'editor') && (
          <button className="link back" onClick={() => show('host')}>
            <ArrowLeft size={16} /> {host ? 'Host room' : 'My questions'}
          </button>
        )}
        {view === 'pack' && live && health?.managed && (
          <p className="feedback">Google stores managed agent requests for build packs.</p>
        )}
        {view === 'pack' && (
          <><details className="prompt-library" open={mine.length>0}><summary>Prompts for every question · {mine.length}</summary>{mine.map(s=><div key={s.id}><p>{s.sanitizedInput}</p><Learn item={s} config={config} cluster={aggregation.clusters.find(c=>c.sourceSubmissionIds.includes(s.id))}/></div>)}</details><Pack
            {...{ config, passcode, alias, mine, briefs, setBriefs, busy, closed, notes }}
            key={mode + config.eventId}
            onBusy={setBusy}
            email={!!health?.email}
            topic={
              config.talks.find((t) => t.id === (deck ? pageId(deck, activePage) : talkId))?.title ||
              config.title
            }
            onAliasChange={setAlias}
            clusters={aggregation.clusters}
            onGenerateStarterDemo={handleGenerateStarterDemo}
          /></>
        )}
        {view === 'review' && (
          <Suspense fallback={<p>Opening review…</p>}>
            <Review
              insertion={insertion}
              slides={slides}
              rewrite={live ? rewriteLayer : undefined}
              reply={(ids, value) => edit(ids, 'reply', value)}
              key={(deck?.key || config.eventId) + mode}
              {...{ config, deck, edits, page, submissions, passcode, pending, pushId, closed, finish }}
              onUsage={track}
              clusters={aggregation.clusters}
              onPresent={(frame, layers) => {
                if (!deck) {
                  if (live && frame.slide)
                    publish(null, {
                      label: frame.slide.badge,
                      title: frame.slide.title,
                      bullets: frame.slide.bullets,
                    });
                  return;
                }
                setPage(frame.page);
                if (live)
                  publish({
                    key: deck.key,
                    slot: deck.slot,
                    count: deck.count,
                    url: deck.url,
                    page: frame.page,
                    edits: layers,
                    card: frame.slide
                      ? {
                          label: frame.slide.badge,
                          title: frame.slide.title,
                          bullets: frame.slide.bullets,
                        }
                      : undefined,
                  });
              }}
            />
          </Suspense>
        )}
        {view === 'editor' && (
          <>
            <div className="between editor-heading">
              <h1>Slide editor</h1>
              <button className="btn" onClick={() => openReview()}>
                Review combined deck
              </button>
              {deck ? (
                <button className="link" onClick={() => setQaEditor(!qaEditor)}>
                  {qaEditor ? 'Edit original slides' : 'Edit generated Q&A'}
                </button>
              ) : (
                <small>
                  {paused
                    ? 'Manual edits · Resume from the host room to restore automatic updates'
                    : 'Editing pauses stage updates'}
                </small>
              )}
            </div>
            {deck && !qaEditor ? (
              <PdfEditor
                {...{ deck, edits, slides, page }}
                talks={config.talks}
                go={updateSource}
                rewrite={live ? rewriteLayer : undefined}
                busy={busy}
                save={(e) => updateSource(page, e)}
                done={() => show('host')}
              />
            ) : (
              <SlidesTab
                insert={deck ? (s) => openReview(undefined, s) : undefined}
                {...{ config, mode, slides, busy, mcAudio, lastAiSummary }}
                initialTalk={deck ? pageId(deck, page) : undefined}
                onChangeSlides={updateSlidesWithUndo}
                onUndo={handleUndo}
                canUndo={undoStack.length > 0}
                onAiEdit={handleAiEditSlides}
                onResyncFromTriage={resume}
                onGenerateMcAudio={handleGenerateMcAudio}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
