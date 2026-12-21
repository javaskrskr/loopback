import { useState } from 'react';
import { ChevronDown, MessageCircle, Shield, SlidersHorizontal } from 'lucide-react';
import type { AggregationResult, EventConfig, QuestionCluster, Submission } from '../types';
import { Dest, type Edit } from './Session';

interface Props {
  push: (id: string) => void;
  jump?: (id: string) => void;
  current?: string;
  config: EventConfig;
  mode: 'replay' | 'live';
  submissions: Submission[];
  aggregation: AggregationResult;
  hostSteer: string;
  onHostSteerChange: (val: string) => void;
  onReaggregate: () => Promise<void>;
  edit: Edit;
  busy: boolean;
}

function Topic({
  push,
  item,
  edit,
  config,
  jump,
}: {
  push: (id: string) => void;
  jump?: (id: string) => void;
  item: QuestionCluster;
  edit: Edit;
  config: EventConfig;
}) {
  const [reply, setReply] = useState<string>();
  return (
    <article>
      <div className="between">
        <small>
          {jump && config.talks.some((t) => t.id === item.talkId) ? (
            <button className="link" onClick={() => jump(item.talkId)}>
              {config.talks.find((t) => t.id === item.talkId)?.badge} ·{' '}
              {config.talks.find((t) => t.id === item.talkId)?.title}
            </button>
          ) : (
            config.talks.find((t) => t.id === item.talkId)?.badge || 'Earlier session'
          )}{' '}
          · {item.askedByCount} {item.askedByCount === 1 ? 'person' : 'people'}
        </small>
        <Dest
          value={item.decision.route}
          change={(value) => edit(item.sourceSubmissionIds, 'route', value)}
        />
      </div>
      <p>{item.canonicalQuestion}</p>
      <div lang="ja" className="translation">
        {item.canonicalQuestionJa}
      </div>
      {item.hostReply && <blockquote>{item.hostReply}</blockquote>}
      <div className="row">
        <button
          className="link"
          onClick={() => setReply(reply === undefined ? item.hostReply || '' : undefined)}
        >
          <MessageCircle size={14} />
          {item.hostReply ? 'Edit reply' : 'Reply'}
        </button>
        {config.talks.some((t) => t.id === item.talkId) ? (
          <button className="link" onClick={() => push(item.sourceSubmissionIds[0])}>
            Push to Slides
          </button>
        ) : (
          <small>Switch presentation to add this question.</small>
        )}
        {item.aiInstantAnswer && (
          <details>
            <summary>
              Suggested answer <ChevronDown size={13} />
            </summary>
            <p>{item.aiInstantAnswer}</p>
            <div lang="ja">{item.aiInstantAnswerJa}</div>
            <small>
              {item.decision.model} · Route {Math.round(item.decision.routeConfidence * 100)}% ·{' '}
              {item.decision.latencyMs} ms · Crowd value {item.decision.crowd_value}/2 · Build potential{' '}
              {item.decision.build_potential}/2
            </small>
          </details>
        )}
      </div>
      {reply !== undefined && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            edit(item.sourceSubmissionIds, 'reply', reply.trim());
            setReply(undefined);
          }}
        >
          <textarea
            aria-label="Host reply"
            autoFocus
            className="textarea"
            value={reply}
            maxLength={1200}
            onChange={(e) => setReply(e.target.value)}
          />
          <button className="btn btn-primary">
            {!reply.trim() && item.hostReply ? 'Remove reply' : 'Save reply'}
          </button>
        </form>
      )}
    </article>
  );
}

export function TriageTab({
  push,
  jump,
  current,
  config,
  mode,
  submissions,
  aggregation,
  hostSteer,
  onHostSteerChange,
  onReaggregate,
  edit,
  busy,
}: Props) {
  const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const [filter, setFilter] = useState('All');
  const blocked = submissions.filter((s) => s.guard.guard_action === 'quarantine_host_only');
  const items = aggregation.clusters.filter(
    (c) =>
      filter === 'All' ||
      filter === c.decision.route ||
      (filter === 'This slide' && c.talkId === current) ||
      (filter === 'On stage' && c.decision.route === 'stage_qa') ||
      (filter === 'Answered' && (c.status === 'answered' || c.decision.route === 'ai_instant_answer')),
  );
  return (
    <section className="mine host-feed">
      <details className="settings">
        <summary>Routes & themes</summary>
        <div className="row filters">
          {Object.entries({
            stage_qa: 'Stage Q&A',
            ai_instant_answer: 'AI answer',
            speaker_followup: 'Speaker follow-up',
            konshinkai_topic: 'Networking',
          }).map(([v, k]) => (
            <button key={v} aria-pressed={filter === v} onClick={() => setFilter(v)}>
              {k} · {aggregation.clusters.filter((c) => c.decision.route === v).length}
            </button>
          ))}
        </div>
        {aggregation.emergingThemes.map((t) => (
          <p key={t.label}>
            {t.label} · {t.labelJa} × {t.count}
          </p>
        ))}
      </details>
      <div className="between">
        <div className="row filters">
          {['All', ...(current ? ['This slide'] : []), 'On stage', 'Answered', 'Held'].map((f) => (
            <button aria-pressed={filter === f} key={f} onClick={() => setFilter(f)}>
              {f === 'Held' && <Shield size={13} />}
              {f}
              {f === 'Held' && ' ' + blocked.length}
            </button>
          ))}
        </div>
      </div>
      {filter === 'Held' ? (
        <>
          <p className="quiet">Only the host can see these. They stay off the stage.</p>
          {blocked.map((s) => (
            <article key={s.id}>
              <small>{s.guard.reasons.join(' · ')}</small>
              <p>{s.sanitizedInput.replace('[QUARANTINED — HOST ONLY] ', '')}</p>
            </article>
          ))}
          {!blocked.length && <p>No questions held.</p>}
        </>
      ) : (
        <>
          {items
            .sort((a, b) => Number(b.talkId === current) - Number(a.talkId === current))
            .map((item) => (
              <Topic push={push} jump={jump} item={item} edit={edit} config={config} key={item.id} />
            ))}
          {!items.length && <p className="quiet">No questions here yet.</p>}
        </>
      )}
      <details className="settings">
        <summary>
          <SlidersHorizontal size={15} /> Host Steer · Grouping preferences
        </summary>
        <textarea
          aria-label="Host guidance"
          className="textarea"
          value={hostSteer}
          onChange={(e) => onHostSteerChange(e.target.value)}
          placeholder="What should the discussion prioritize?"
        />
        {Speech && mode === 'live' && (
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() => {
              const speech = new Speech();
              speech.onresult = (event: any) => onHostSteerChange(event.results[0][0].transcript);
              speech.start();
            }}
          >
            Dictate guidance
          </button>
        )}
        <button className="btn" disabled={busy || mode === 'replay'} onClick={onReaggregate}>
          {mode === 'replay' ? 'Available in live rooms' : 'Regroup questions'}
        </button>
      </details>
    </section>
  );
}
