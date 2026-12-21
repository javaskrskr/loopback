import { Brand } from './components/Brand';
import { rehearsalAnswer } from './utils/audioExamples';
import { localCard, overviewCard, stageTopics } from './utils/live';
import { Home, Passes } from './components/Home';
import { Closing, Themes, PersonalPDF, GuardDetail, Learn, Countdown } from './components/Live';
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
const SlidesTab = lazy(() => import('./components/SlidesTab').then((m) => ({ default: m.SlidesTab })));
import { BuildPackTab } from './components/BuildPackTab';
import { Notes, Pack, type Note } from './components/Audience';
const Review = lazy(() => import('./components/Review').then((m) => ({ default: m.Review })));
const HostTools = lazy(() => import('./components/HostTools').then((m) => ({ default: m.HostTools })));
import { sessionId, postJson } from './utils/api';
import { Agenda, Questions, Stage, type Edit } from './components/Session';

const snapshot = rawSnapshot as unknown as DemoSnapshot;
type View = 'closing' | 'ask' | 'host' | 'pack' | 'editor' | 'notes' | 'review';
const sandbox = import.meta.env.MODE === 'demo';
const joinToken = sandbox ? '' : location.hash.match(/^#join=([a-z0-9]{10})$/)?.[1] || '';
const initialRole =
  location.hash === '#host'
    ? 'host'
    : location.hash === '#closing'
      ? 'closing'
      : location.hash === '#pack'
        ? 'pack'
        : 'ask';
const localDeck = import.meta.env.DEV ? import.meta.env.VITE_LOCAL_DECK || '' : '';

export default function App() {
  const [health, setHealth] = useState<HealthResponse>();
  const [recovered, recover] = useState<BuildBrief>();
  const [home, setHome] = useState(
    !joinToken && !['#host', '#demo', '#closing', '#pack'].includes(location.hash),
  );
  const [joining, setJoining] = useState(!!joinToken);
  const [code, setCode] = useState(joinToken);
  const [live, setLive] = useState<{ passcode: string; host: boolean; name?: string }>();
  const [view, setView] = useState<View>(initialRole);
  const host = view === 'closing' || view === 'host' || view === 'editor' || view === 'review';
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
  const [agenda, setAgendaCard] = useState<RoomView['agendaCard']>();
  const [ja, setJa] = useState(() =>
    (localStorage.getItem('loopback-qa-language') || navigator.language).startsWith('ja'),
  );
  const agendaCard = localCard(agenda, ja);
  const [preview, setPreview] = useState(false);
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

  const [heldText, rememberHeld] = useState<Record<string, string>>({});
  const [checks, check] = useState<NonNullable<RoomView['checks']>>([]);
  const [held, heldCount] = useState(0);
  const [returning, restoreStage] = useState(false);
  function ending(id?: string) {
    restoreStage(false);
    push(id);
    show('closing');
  }
  const [closed, close] = useState(false);
  const notesKey = 'loopback-notes-' + mode + '-' + config.eventId + '-' + (live ? sessionId() : alias);
  const [book, storeBook] = useState<Record<string, Note[]>>({});
  const notes: Note[] = book[notesKey] || JSON.parse(localStorage.getItem(notesKey) || '[]');
  function saveNotes(list: Note[]) {
    storeBook({ ...book, [notesKey]: list });
    localStorage.setItem(notesKey, JSON.stringify(list));
  }
  const track = (usage: UsageRecord) => setUsageLog((log) => [...log, usage]);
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
            ? 'Event closed. Requested packs are being prepared.'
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
            i === 0 && (!sandbox || view === 'pack')
              ? snapshot.eventConfig.demoAliases[0]
              : 'guest-' + p,
            cfg,
            'sample-' + pageId(source, +p),
          ),
        )
      : [];
    for (const s of sample) {
      Object.assign(s.cluster, rehearsalAnswer(Number(s.item.talkId.split('-').at(-1))));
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
  async function connect(
    input: string | File,
    shared?: StageState,
    restoring = false,
    slot?: string,
    useText = false,
  ) {
    const seq = ++requestId.current;
    setOpening(true);
    setNotice(null);
    try {
      const sample = sandbox && input === 'sample';
      const file = sample ? await (await import('./utils/rehearsal')).rehearsalDeck() : input;
      const next = file ? await openDeck(file, passcode, shared?.slot || slot) : undefined;
      if (next && live?.host && typeof input !== 'string') next.url = await uploadDeck(next, passcode);
      if (next && live?.host && !shared) {
        const excerpts: string[] = [];
        if (useText) {
          for (let p = 1; p <= next.count && seq === requestId.current; p++) {
            const slide = await next.pdf.getPage(p);
            const text = await slide.getTextContent().catch(() => null);
            excerpts.push(
              text?.items
                .map((i) => ('str' in i ? i.str : ''))
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 1200) || '',
            );
          }
        }
        if (seq === requestId.current) {
          await readRoom(passcode, { action: 'page-text', key: next.key, excerpts });
          const total = excerpts.filter(Boolean).length;
          if (useText)
            flash(
              'info',
              total +
                ' of ' +
                next.count +
                ' pages contain readable text. For charts or scanned pages, use slide analysis.',
            );
        }
      }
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
      const n = shared?.page || saved?.page || (sample ? 5 : 1);
      setPreview(false);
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
    if (!home && !live) {
      if (sandbox) void connect('sample');
      else if (initialUrl) void connect(initialUrl);
    }
    return () => {
      requestId.current++;
    };
  }, [home]);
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
    if (sandbox) return;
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
    else restoreStage(false);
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
    setSubmissions(room.submissions);
    check(room.checks || []);
    heldCount(room.heldCount || 0);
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
      if (room.host) setOriginal(room.original || deck?.url || initialUrl || localDeck);
    }
  }

  const syncing = useRef(false);
  const retrySyncAt = useRef(0);
  // Polling is read-only unless the server reports new approved submissions.
  // A room lease coalesces work when multiple participants notice the same batch.
  useEffect(() => {
    if (!live || busy) return;
    if (retry) {
      const t = setTimeout(() => setRetry(false), 12000);
      return () => clearTimeout(t);
    }
    let cancelled = false;
    let timer: number;
    async function poll() {
      const request = version.current;
      try {
        const room = await readRoom(passcode);
        if (cancelled || request !== version.current) return;
        applyRoom(room);
        // Keep following the stage while the longer model request runs.
        const minePending = room.submissions.some(
          (s) => !room.clusters.some((c) => c.sourceSubmissionIds.includes(s.id)),
        );
        if (
          room.pending &&
          (room.host || minePending) &&
          !syncing.current &&
          Date.now() >= retrySyncAt.current
        ) {
          syncing.current = true;
          void readRoom(passcode, { action: 'sync' })
            .catch((e) => {
              retrySyncAt.current = Date.now() + 15000;
              if (!cancelled && room.host) flash('error', 'Grouping delayed. ' + e.message);
            })
            .finally(() => {
              syncing.current = false;
            });
        }
        timer = window.setTimeout(poll, room.pending ? 1800 : live?.host ? 2400 : 3200);
      } catch {
        if (cancelled) return;
        setRetry(true);
      }
    }
    timer = window.setTimeout(poll, pending ? 400 : 1600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [live, busy, paused, mcAudio, retry, deck]);

  async function join(e?: React.FormEvent, token = code) {
    e?.preventDefault();
    if (busy || !health) return;
    setBusy(true);
    try {
      const room = await readRoom(token);
      requestId.current++;
      setOpening(false);
      setDeck(undefined);
      setPage(1);
      setPin(0);
      setEdits({});
      setQaEditor(false);
      setLive({ passcode: token, host: room.host, name: room.roomName });
      setHome(false);
      setAlias(room.alias || room.submissions[0]?.alias || 'builder-' + sessionId().slice(0, 5));
      if (location.hash || location.search) window.history.replaceState(null, '', location.pathname);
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
      if (!e) throw err;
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
          const match =
            sandbox &&
            aggregation.clusters.find(
              (c) =>
                c.talkId === item.talkId &&
                c.id.startsWith('sample-') &&
                [c.canonicalQuestion, c.canonicalQuestionJa].includes(item.sanitizedInput),
            );
          const clusters = match
            ? aggregation.clusters.map((c) => {
                if (c !== match) return c;
                const aliases = [...new Set([...c.askedByAliases, name])];
                return {
                  ...c,
                  askedByAliases: aliases,
                  askedByCount: aliases.length,
                  sourceSubmissionIds: [...c.sourceSubmissionIds, item.id],
                };
              })
            : [demo.cluster, ...aggregation.clusters];
          const result = { ...aggregation, clusters };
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
      if (item.guard.guard_action === 'quarantine_host_only') {
        rememberHeld((old) => ({ ...old, [item.id]: input.rawInput || 'Voice question' }));
        if (live) check((old) => [item, ...old]);
        flash('info', 'Kept private. See your safety report below.');
      } else
        flash(
          'info',
          live
            ? 'Question received. We’ll update its destination here.'
            : sandbox
              ? 'Switch to Host and open slide 32 to see the top questions.'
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

  const audienceCard =
    !host && deck
      ? live
        ? roomStage?.key === deck.key
          ? roomStage.card
          : undefined
        : preview
          ? overviewCard(stageTopics(aggregation.clusters, config), config)
          : undefined
      : undefined;
  const mine = submissions.filter(
    (s) => (live || s.alias === alias.trim()) && s.guard.guard_action !== 'quarantine_host_only',
  );
  const usage = live
    ? [...submissions.flatMap((s) => s.usage), ...aggregation.usage, ...usageLog]
    : usageLog;
  const spend = usage.reduce((a, u) => a + u.estimatedUsd, 0);
  const blocked =
    held + submissions.filter((s) => s.guard.guard_action === 'quarantine_host_only').length;
  const reports = live
    ? checks
    : submissions.filter((s) => s.alias === alias && s.guard.guard_action === 'quarantine_host_only');
  if (home && !joining && !recovered)
    return (
      <Home
        recover={recover}
        health={health}
        demo={(target = 'ask') => {
          history.replaceState(null, '', location.pathname + '#' + (target === 'ask' ? 'demo' : target));
          setHome(false);
          show(target);
        }}
        legacy={() => {
          setJoining(true);
          setNotice(null);
        }}
        join={(token) => join(undefined, token)}
      />
    );
  return (
    <div className="shell">
      <header className="bar">
        <div className="wrap">
          <a href={location.pathname} className="wordmark">
            <Brand />
          </a>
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
              {live.host ? 'Host' : alias} · {live.name || 'Live'}
            </span>
          )}
          <div className="entry">
            {!live ? (
              <>
                <span className="demo">{deck ? 'PDF practice' : 'Replay'}</span>
                <button
                  className="join"
                  onClick={() => {
                    location.assign(location.pathname);
                  }}
                >
                  {sandbox ? 'Home' : 'Join live'} <ArrowRight size={15} />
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
          <div className="audience-bar">
            <nav className="subnav" aria-label="Audience tools">
              {(['ask', 'notes', 'pack'] as const).map((v, i) => (
                <button key={v} disabled={busy} aria-pressed={view === v} onClick={() => show(v)}>
                  {(ja ? ['質問', 'メモ', 'Build Pack'] : ['Ask', 'My Notes', 'My Build Pack'])[i]}
                </button>
              ))}
            </nav>
            <div className="audience-options">
              <select
                className="language"
                aria-label="Q&A language / 質問と回答の言語"
                value={ja ? 'ja' : 'en'}
                onChange={(e) => {
                  setJa(e.target.value === 'ja');
                  localStorage.setItem('loopback-qa-language', e.target.value);
                }}
              >
                <option value="en">English</option>
                <option value="ja">日本語</option>
              </select>
              {deck && (
                <PersonalPDF key={deck.key} deck={deck} notes={notes} ja={ja} card={audienceCard} />
              )}
            </div>
          </div>
        )}
        {closed && (
          <div className="feedback">
            {!host && ja
              ? 'イベントは終了しました。メモ、回答、Build Pack は引き続きご覧いただけます。'
              : 'Event closed · Your notes, replies and Build Pack are still available.'}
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
                <h2>Join with one code</h2>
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
                </>
              ) : (
                <p>This site is in demo mode. Ask the organizer for the live event link.</p>
              )}
              {notice && <span role="alert">{notice.text}</span>}
            </form>
          </div>
        )}
        {view === 'closing' && !opening && (
          <Closing
            {...{ config, deck, edits, pending, closed, finish }}
            previous={
              deck
                ? () => {
                    updateSource(deck.count);
                    restoreStage(true);
                    show('host');
                  }
                : undefined
            }
            review={() => show('review')}
            initial={pushId}
            live={!!live}
            clusters={aggregation.clusters}
            onExit={() => {
              if (deck) updateSource(page);
              else publish(null);
              show('host');
            }}
            send={(n, card) => {
              if (deck)
                publish({
                  page: n,
                  url: deck.url,
                  count: deck.count,
                  key: deck.key,
                  slot: deck.slot,
                  edits,
                  card,
                });
              else publish(null, card);
            }}
          />
        )}
        {!host && view !== 'pack' && reports.length > 0 && (
          <div className="reports">
            <strong>Only visible to you · Excluded from Q&A and packs</strong>
            {reports.map((s) => (
              <div key={s.id}>
                <small>
                  {config.talks.find((t) => t.id === s.talkId)?.badge} ·{' '}
                  {heldText[s.id] || 'Earlier submission'}
                </small>
                <GuardDetail ja={ja} guard={s.guard} />
              </div>
            ))}
          </div>
        )}
        {view === 'notes' && (
          <div className="notebook-wrap">
            <Notes
              named={!!live?.name}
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
              ja={ja}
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
          <div className={'columns' + (audienceCard && !pin ? ' guest-ending' : '')}>
            <div>
              <CollectTab
                ja={ja}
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
                example={sandbox && deck?.key.startsWith('audio-') ? examples[activePage] : undefined}
                onSubmitText={(talkId, rawInput, kind) => send({ talkId, rawInput, kind })}
                onSubmitAudio={async (talkId, audioBase64, audioMimeType) => {
                  await send({ talkId, audioBase64, audioMimeType });
                }}
              />
              <Questions
                ja={ja}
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
                ja={ja}
                preview={
                  !live
                    ? () => {
                        setPreview(!preview);
                        setPin(0);
                      }
                    : undefined
                }
                card={localCard(audienceCard, ja)}
                talks={config.talks}
                go={setPin}
                follow={pin ? () => setPin(0) : undefined}
              />
            ) : (
              <div>
                {live && agendaCard && (
                  <section className="card">
                    <small>
                      {ja ? '登壇者の画面' : 'On stage'} · {agendaCard.label}
                    </small>
                    <h2>{agendaCard.title}</h2>
                    <Countdown deadline={agendaCard.deadline} />
                    {agendaCard.bullets.map((v, i) => (
                      <p key={i} className="qa-copy">
                        {v}
                      </p>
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
                Host <span>主催者</span> · {live?.name && !deck ? 'Presentation setup' : config.title}
              </div>
              <div className="between host-title">
                <h1>{live?.name || (live ? 'Live room' : 'Host rehearsal')}</h1>
                <button className="btn btn-primary" disabled={opening} onClick={() => ending()}>
                  {deck ? 'Slide ' + (deck.count + 1) + ' · Live Q&A' : 'Closing Q&A'}{' '}
                  <ArrowRight size={16} />
                </button>
              </div>
              <p className="quiet intro">
                {deck
                  ? 'The final slide shows top questions and answers in English. Guests can choose 日本語 on their device.'
                  : 'Add your PDF to follow the original pages and get a closing Q&A slide automatically. You can also run Q&A without slides.'}
              </p>
              {closed && (
                <button className="btn" onClick={() => show('review')}>
                  Review deck
                </button>
              )}
              <Themes
                topics={stageTopics(aggregation.clusters, config)}
                pending={pending}
                onShow={ending}
              />
              <details className="settings">
                <summary>Question inbox & routing</summary>
                <TriageTab
                  push={ending}
                  jump={deck ? jump : undefined}
                  current={deck ? pageId(deck, page) : undefined}
                  key={deck?.key || 'base'}
                  {...{ config, mode, submissions, aggregation, hostSteer, busy, edit }}
                  onHostSteerChange={setHostSteer}
                  onReaggregate={handleReaggregate}
                />
              </details>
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
                  startFull={returning}
                  end={() => ending()}
                  signals={submissions}
                  auto={!paused}
                  talks={config.talks}
                  go={updateSource}
                  edit={() => {
                    setQaEditor(false);
                    show('editor');
                  }}
                />
              ) : null}
              <Connect
                key={original + (deck?.key || '')}
                loading={opening}
                initial={deck?.url?.startsWith('https://') ? deck.url : original}
                live={!!live}
                active={!!deck}
                talks={baseConfig.talks}
                connect={(v, slot, useText) => connect(v, undefined, false, slot, useText)}
              />
              {!deck && (
                <details className="settings">
                  <summary>Standalone slides & MC audio</summary>
                  <Stage slides={slides} editDeck={() => show('editor')} />
                </details>
              )}
              {live?.name && <Passes passcode={passcode} />}
              <Suspense fallback={<p>Loading room setup…</p>}>
                <HostTools
                  roomName={live?.name}
                  talks={baseConfig.talks}
                  restore={(s) => connect(s.url, s, true)}
                  key={deck?.key || 'room'}
                  {...{ deck, page, passcode }}
                  onUsage={track}
                />
              </Suspense>
              <div className="between sync">
                <span>
                  <i />
                  {sandbox
                    ? 'Rehearsal · sample answers'
                    : pending
                      ? 'Grouping questions…'
                      : 'Live Q&A updates automatically'}
                </span>
                {paused && (
                  <button className="link" onClick={resume}>
                    Resume standalone slides
                  </button>
                )}
              </div>
              <details className="settings">
                <summary>
                  Behind the scenes · Room activity <ChevronDown size={14} />
                </summary>
                <p>
                  {submissions.length + held} received · {blocked} held ·{' '}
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
                <p>
                  Ask → Voice transcribes a guest clip with Gemini. Decisions screens each submission.
                  The Aggregator drafts answers using available page context, then routing calls run in
                  parallel across themes. This is the swarm workflow. For optional MC audio, open the
                  standalone editor, select the takeaway slide and choose Generate MC Audio.
                </p>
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
          <>
            <details className="prompt-library" open={mine.length > 0}>
              <summary>
                {ja ? '質問ごとのプロンプト' : 'Prompts for every question'} · {mine.length}
              </summary>
              {mine.map((s) => (
                <div key={s.id}>
                  <p>{s.sanitizedInput}</p>
                  <Learn
                    item={s}
                    ja={ja}
                    config={config}
                    cluster={aggregation.clusters.find((c) => c.sourceSubmissionIds.includes(s.id))}
                  />
                </div>
              ))}
            </details>
            <Pack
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
            />
          </>
        )}
        {view === 'review' && (
          <Suspense fallback={<p>Opening review…</p>}>
            <Review
              key={deck?.key || 'agenda'}
              {...{ deck, passcode, config, edits }}
              clusters={aggregation.clusters}
              onUsage={track}
            />
          </Suspense>
        )}
        {view === 'editor' && (
          <>
            <div className="between editor-heading">
              <h1>Slide editor</h1>
              <button className="btn" onClick={() => show('review')}>
                Review deck
              </button>
              {deck ? (
                <button className="link" onClick={() => setQaEditor(!qaEditor)}>
                  {qaEditor ? 'Edit original slides' : 'Standalone slides & MC audio'}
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
              <Suspense fallback={<p>Opening slide editor…</p>}>
                <SlidesTab
                  {...{ config, mode, slides, busy, mcAudio, lastAiSummary }}
                  initialTalk={deck ? pageId(deck, page) : undefined}
                  onChangeSlides={updateSlidesWithUndo}
                  onUndo={handleUndo}
                  canUndo={undoStack.length > 0}
                  onAiEdit={handleAiEditSlides}
                  onResyncFromTriage={resume}
                  onGenerateMcAudio={handleGenerateMcAudio}
                />
              </Suspense>
            )}
          </>
        )}
      </main>
    </div>
  );
}
