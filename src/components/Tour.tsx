import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';

export type DemoView = 'ask' | 'host' | 'closing' | 'pack';

const tour = [
  {
    view: 'ask',
    title: 'Ask in the moment',
    copy: 'Type a question or record a voice clip on the slide that sparked it.',
    action: 'Try a question',
    tone: '#72dfff',
  },
  {
    view: 'host',
    title: 'Follow the room',
    copy: 'Watch related questions come together while you present.',
    action: 'Open host demo',
    tone: '#bda4ff',
  },
  {
    view: 'closing',
    title: 'One last slide',
    copy: 'See the top questions, short answers and original slide numbers together.',
    action: 'Preview Q&A',
    tone: '#9df4d1',
  },
  {
    view: 'pack',
    title: 'Build it later',
    copy: 'Take a practice prompt home and turn an idea into a small project.',
    action: 'Explore Build Pack',
    tone: '#ffba97',
  },
] as const;

function TourArt({ view, tone }: { view: DemoView; tone: string }) {
  const id = 'tour-' + view;
  return (
    <svg viewBox="0 0 360 260" aria-hidden="true" className="tour-art" fill="none">
      <defs>
        <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="80%">
          <stop stopColor="white" />
          <stop offset="0.4" stopColor={tone} />
          <stop offset="1" stopColor={tone} stopOpacity=".04" />
        </linearGradient>
        <radialGradient id={id + '-glow'}>
          <stop stopColor={tone} stopOpacity=".34" />
          <stop offset="1" stopColor={tone} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="180" cy="132" rx="200" ry="132" fill={'url(#' + id + '-glow)'} />
      <g stroke={'url(#' + id + ')'} strokeLinecap="round">
        {view === 'ask' &&
          Array.from({ length: 42 }, (_, i) => {
            const amplitude =
              9 + 89 * Math.exp(-((i - 16) ** 2) / 83) + 45 * Math.exp(-((i - 31) ** 2) / 27);
            return (
              <ellipse
                key={i}
                cx={16 + 8 * i}
                cy={135 + Math.sin(i * 0.18) * 12}
                rx={amplitude * 0.23}
                ry={amplitude}
                transform={'skewX(-9) translate(22 0)'}
              />
            );
          })}
        {view === 'host' &&
          Array.from({ length: 42 }, (_, i) => (
            <path
              key={i}
              strokeWidth="1.25"
              d={
                'M-25 ' +
                (25 + 5.1 * i) +
                ' C 124 ' +
                (210 - i * 6) +
                ' 216 ' +
                (-40 + i * 9) +
                ' 385 135'
              }
            />
          ))}
        {view === 'closing' &&
          Array.from({ length: 12 }, (_, i) => (
            <rect
              key={i}
              x={112 - i * 3.6}
              y={38 + i * 4.7}
              rx="14"
              width="194"
              height="125"
              transform="rotate(-15 180 130)"
              fill="#0d302f"
              fillOpacity=".4"
              strokeWidth="1.6"
            />
          ))}
        {view === 'closing' && (
          <g stroke={tone} strokeWidth="6" transform="rotate(-15 180 130)">
            <path d="M93 125h81 M93 153h138 M93 178h107" />
          </g>
        )}
        {view === 'pack' &&
          Array.from({ length: 25 }, (_, i) => (
            <path
              key={i}
              transform={'translate(0 ' + i * 5 + ')'}
              d="M 64 68 L180 12 296 68 180 124Z"
              strokeLinejoin="round"
              strokeWidth="1.55"
            />
          ))}
      </g>
    </svg>
  );
}

export function Tour({ demo }: { demo: (view: DemoView) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [edge, change] = useState({ start: true, end: false });
  function move(step: number) {
    const el = track.current!;
    const first = el.children[0] as HTMLElement,
      second = el.children[1] as HTMLElement;
    el.scrollBy({
      left: step * (second.offsetLeft - first.offsetLeft),
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  return (
    <section id="how">
      <div className="tour-heading">
        <h2>From the first slide to the next idea.</h2>
        <div>
          <button disabled={edge.start} aria-label="Previous feature" onClick={() => move(-1)}>
            <ArrowLeft />
          </button>
          <button disabled={edge.end} aria-label="Next feature" onClick={() => move(1)}>
            <ArrowRight />
          </button>
        </div>
      </div>
      <div
        className="tour-track"
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          const start = el.scrollLeft < 2,
            end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
          if (start !== edge.start || end !== edge.end) change({ start, end });
        }}
      >
        {tour.map(({ title, copy, view, tone, action }) => (
          <article key={view} className={'tour-card ' + view}>
            <h3>{title}</h3>
            <p>{copy}</p>
            <TourArt view={view} tone={tone} />
            <button onClick={() => demo(view)}>
              {action} <ArrowUpRight size={16} />
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
