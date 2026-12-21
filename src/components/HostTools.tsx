import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { postJson } from '../utils/api';
import { renderPage, type Deck } from '../utils/pdf';
import { pageId } from '../utils/pages';
import type { UsageRecord } from '../types';
export function HostTools({
  roomName,
  talks,
  restore,
  passcode,
  deck,
  page,
  onUsage,
}: {
  roomName?: string;
  talks: import('../types').TalkConfig[];
  restore: (s: import('../utils/pages').StageState) => void;
  passcode: string;
  deck?: Deck;
  page: number;
  onUsage: (u: UsageRecord) => void;
}) {
  const [library, list] = useState<import('../utils/pages').StageState[]>([]);
  const [invite, set] = useState('');
  const [loading, busy] = useState(false);
  const [info, say] = useState('');
  const [consent, allow] = useState(false);
  const [results, change] = useState<Record<number, { title: string; summary: string }>>({});
  const current = results[page];
  async function task(f: () => Promise<void>) {
    busy(true);
    say('');
    try {
      await f();
    } catch (e: any) {
      say(e.message);
    } finally {
      busy(false);
    }
  }
  const api = (action: string, data: Record<string, unknown> = {}) =>
    postJson<any>('/api/review', { passcode, action, ...data });
  async function index(all = false) {
    if (!deck) return;
    for (const n of all ? Array.from({ length: deck.count }, (_, i) => i + 1) : [page]) {
      say('Reading page ' + n + '…');
      const canvas = await renderPage(deck.pdf, n, 1250);
      const result = await api('context', {
        key: deck.key,
        talkId: pageId(deck, n),
        consent,
        data: canvas.toDataURL('image/jpeg', 0.85).split(',')[1],
      });
      change((r) => ({ ...r, [n]: result }));
      if (result.usage && !result.cached) onUsage(result.usage);
    }
    say('Page context available for new questions.');
  }
  return (
    <details className="settings host-tools">
      <summary>Room setup & slide analysis</summary>
      {passcode ? (
        <>
          <button
            className="link"
            onClick={() =>
              task(async () => {
                const { sources } = await postJson<{ sources: import('../utils/pages').StageState[] }>(
                  '/api/room',
                  { passcode, action: 'sources' },
                );
                list(sources);
                say(sources.length ? 'Select a PDF to present again.' : 'No other decks in this room.');
              })
            }
          >
            Switch presentation
          </button>
          {library.map((s, i) => (
            <button
              key={s.key}
              className="btn"
              disabled={s.key === deck?.key || loading}
              onClick={() => restore(s)}
            >
              {talks.find((t) => t.id === s.slot)?.title || 'Talk ' + (i + 1)} · {s.count} pages ·{' '}
              {s.key.slice(-4)}
            </button>
          ))}
          <div className="row">
            <button
              className="btn"
              disabled={loading}
              onClick={() => task(async () => set((await api('invite')).code))}
            >
              {invite ? 'Rotate code' : 'Create 4-hour QR invite'}
            </button>
            <button
              className="link"
              onClick={() =>
                task(async () => {
                  await api('revoke');
                  set('');
                  say('QR code revoked.');
                })
              }
            >
              Revoke QR
            </button>
          </div>
          {invite && (
            <div>
              <QRCodeSVG
                size={142}
                value={
                  location.origin +
                  location.pathname +
                  '#join=' +
                  invite +
                  (roomName ? '&room=' + encodeURIComponent(roomName) : '')
                }
              />
              <p>
                {roomName && roomName + ' · '}Guest code · {invite}
              </p>
              <small>Only share your deployed event URL. Localhost only works on this device.</small>
            </div>
          )}
          {deck && (
            <>
              <label className="pick">
                <input type="checkbox" checked={consent} onChange={(e) => allow(e.target.checked)} />I
                have permission to send slide images to Gemini for analysis. This uses API credits.
              </label>
              <div className="row">
                <button
                  className="btn"
                  disabled={!consent || loading}
                  onClick={() => task(() => index())}
                >
                  Read slide {page}
                </button>
                <button
                  className="link"
                  disabled={!consent || loading}
                  onClick={() => task(() => index(true))}
                >
                  Read all {deck.count} pages
                </button>
              </div>
              {!current && (
                <button
                  className="link"
                  onClick={() => change({ ...results, [page]: { title: 'Slide ' + page, summary: '' } })}
                >
                  Enter a topic manually
                </button>
              )}
              {current && (
                <>
                  <input
                    className="input"
                    aria-label="Slide topic"
                    value={current.title}
                    onChange={(e) =>
                      change({ ...results, [page]: { ...current, title: e.target.value } })
                    }
                  />
                  <textarea
                    className="textarea"
                    aria-label="Slide context"
                    value={current.summary}
                    onChange={(e) =>
                      change({ ...results, [page]: { ...current, summary: e.target.value } })
                    }
                  />
                  <button
                    className="btn"
                    disabled={!current.title.trim() || loading}
                    onClick={() =>
                      task(async () => {
                        await api('context', {
                          key: deck.key,
                          talkId: pageId(deck, page),
                          replace: true,
                          title: current.title,
                          summary: current.summary,
                          consent: true,
                        });
                        say('Context saved.');
                      })
                    }
                  >
                    Save topic for guests & AI
                  </button>
                </>
              )}
            </>
          )}
        </>
      ) : (
        <p>
          Join live as host to share a QR invite or opt into Gemini page analysis. Practice uses local
          page labels.
        </p>
      )}
      {info && <small role="status">{info}</small>}
    </details>
  );
}
