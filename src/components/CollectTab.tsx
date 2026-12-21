import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, Mic, Square, Loader2 } from 'lucide-react';
import type { EventConfig } from '../types';

interface CollectTabProps {
  onPrivate: (text: string, kind: 'idea' | 'note') => void;
  closed: boolean;
  onDraft?: () => void;
  deckPage?: number;
  config: EventConfig;
  mode: 'replay' | 'live';
  alias: string;
  onAliasChange: (v: string) => void;
  talkId: string;
  setTalkId: (id: string) => void;
  busy: boolean;
  onSubmitText: (talkId: string, text: string, kind?: string) => Promise<boolean>;
  onSubmitAudio: (talkId: string, audioBase64: string, mimeType: string) => Promise<void>;
}

export function CollectTab({
  onPrivate,
  closed,
  onDraft,
  deckPage,
  config,
  mode,
  alias,
  onAliasChange,
  talkId,
  setTalkId,
  busy,
  onSubmitText,
  onSubmitAudio,
}: CollectTabProps) {
  const [kind, choose] = useState('question');
  const [privateMode, setPrivate] = useState(closed);
  const privateOnly = privateMode || closed;
  const [drafts, saveDrafts] = useState<Record<string, string>>({});
  const field = closed && kind === 'question' ? 'note' : kind;
  const text = drafts[field] || '';
  const setText = (value: string) => saveDrafts((prev) => ({ ...prev, [field]: value }));
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micActive = useRef(false);
  const chunksRef = useRef<Blob[]>([]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy || recording) return;
    if (privateOnly) {
      onPrivate(text.trim(), kind === 'idea' ? 'idea' : 'note');
      setText('');
      return;
    }
    if (await onSubmitText(talkId, text.trim(), kind === 'question' ? undefined : kind)) setText('');
  }

  useEffect(() => {
    micActive.current = true;
    return () => {
      micActive.current = false;
      const rec = mediaRecorderRef.current;
      if (rec) {
        rec.onstop = null;
        rec.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  async function toggleMic() {
    setMicError('');
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!micActive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm'
        : 'audio/mp4';
      const rec = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      const timer = window.setTimeout(() => {
        if (rec.state === 'recording') rec.stop();
      }, 30000);
      rec.onstop = async () => {
        clearTimeout(timer);
        setRecording(false);
        rec.stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const result = String(reader.result || '');
          const base64 = result.split(',')[1] || '';
          if (base64 && micActive.current) {
            await onSubmitAudio(talkId, base64, mimeType);
          }
        };
        reader.readAsDataURL(blob);
      };
      onDraft?.();
      rec.start();
      mediaRecorderRef.current = rec;
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setMicError('Microphone access unavailable. Use text input or sample chips.');
    }
  }

  const selected = config.talks.find((t) => t.id === talkId);
  return (
    <section>
      <div className="eyebrow">
        Audience <span>参加者</span>
        <span className="compact-title">{config.title}</span>
      </div>
      <h1>{privateOnly ? 'Save a thought' : 'Ask a question'}</h1>
      <p className="quiet intro">
        {privateOnly
          ? 'Only you can see this on this device. You can opt in to using it later.'
          : deckPage
            ? 'Ask in English or Japanese. Your question stays with this slide.'
            : 'Ask in English or Japanese. We’ll group similar questions and bring them to the right speaker.'}
      </p>
      <div className="row categories">
        {['question', 'note', 'idea'].map((k, i) => (
          <button
            key={k}
            disabled={recording || (closed && i === 0)}
            aria-pressed={
              i === 0 ? !privateOnly : privateOnly && (i === 1 ? kind !== 'idea' : kind === 'idea')
            }
            onClick={() => {
              choose(k);
              setPrivate(i !== 0);
            }}
          >
            {['Question', 'Private note', 'Idea'][i]}
          </button>
        ))}
      </div>
      <form className="composer" onSubmit={handleSubmit}>
        {deckPage ? (
          <div className="pdf-topic">
            Slide {deckPage} · {selected?.title}
          </div>
        ) : (
          <label className="talk-picker">
            <span>{selected ? selected.badge + ' · ' + selected.speaker : 'Auto-detect talk'}</span>
            <ChevronDown size={15} />
            <select
              aria-label="Choose a talk"
              disabled={recording || busy}
              value={talkId}
              onChange={(e) => setTalkId(e.target.value)}
            >
              <option value="">Auto-detect talk</option>
              {config.talks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.badge} · {t.speaker}
                </option>
              ))}
            </select>
          </label>
        )}
        <textarea
          value={text}
          maxLength={2000}
          aria-label="Your question"
          disabled={busy || recording}
          onChange={(e) => {
            if (!text && e.target.value) onDraft?.();
            setText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
          }}
          placeholder={
            recording
              ? 'Listening…'
              : privateOnly
                ? 'Write something to remember…'
                : deckPage
                  ? 'Ask about ' + selected?.title + '…'
                  : 'What are you curious about?'
          }
          rows={3}
        />
        <div className="between">
          <label className="alias">
            <span>@</span>
            <input
              aria-label="Anonymous alias"
              disabled={busy || recording}
              maxLength={32}
              value={alias}
              onChange={(e) => onAliasChange(e.target.value)}
              required
              placeholder="Your alias"
            />
          </label>
          <div className="row">
            {mode === 'live' && !privateOnly && (
              <button
                type="button"
                className="btn mic"
                disabled={busy}
                title="Record up to 30 seconds"
                onClick={toggleMic}
              >
                {recording ? (
                  <>
                    <Square size={15} /> Stop & send
                  </>
                ) : (
                  <Mic size={19} aria-label="Record audio" />
                )}
              </button>
            )}
            {!recording && (
              <button className="btn btn-primary send" disabled={busy || !text.trim() || !alias.trim()}>
                {busy ? (
                  <Loader2 className="spin" size={17} />
                ) : (
                  <>
                    {privateOnly ? 'Save privately' : 'Send'} <ArrowUp size={18} />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </form>
      {!privateOnly && (
        <details className="settings quick">
          <summary>Quick samples & alias</summary>
          <div className="row">
            {[
              'How would you test this in production?',
              '日本語ではどう使えますか？',
              'How do I compare latency? 遅延の目安は？',
            ].map((s) => (
              <button
                key={s}
                onClick={() => {
                  onDraft?.();
                  setText(s);
                }}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="row">
            {config.demoAliases.slice(0, 5).map((a) => (
              <button key={a} onClick={() => onAliasChange(a)}>
                @{a}
              </button>
            ))}
          </div>
        </details>
      )}
      {micError && <p role="alert">{micError}</p>}
      <small className="caption">
        {privateOnly
          ? 'Private · not shared with the room'
          : mode === 'live'
            ? 'Questions may appear on stage. Gemini processes text or up to 30 seconds of audio before masking. Leave out private details.'
            : 'Demo room · Try sending a question. Only you can see it.'}
      </small>
    </section>
  );
}
