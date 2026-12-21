import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Source, Layer, PageEdits } from './pages';
import { driveId } from './pages';
export type Deck = Source & { pdf: PDFDocumentProxy; url: string; bytes: Uint8Array };
async function drive(url: string) {
  const id = driveId(url);
  if (!id) throw Error('Use a Google Drive PDF link.');
  const bytes: Uint8Array[] = [];
  let total = 1,
    hash = '';
  for (let index = 0; index < total; index++) {
    const res = await fetch('/api/deck', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, index }),
    });
    if (!res.ok)
      throw Error('Drive could not open the PDF. Check download access or open a local copy.');
    const part = await res.json();
    if (index && hash !== part.digest) throw Error('PDF changed. Please reconnect.');
    total = part.total;
    hash = part.digest;
    bytes.push(Uint8Array.from(atob(part.data), (c) => c.charCodeAt(0)));
  }
  const merged = new Uint8Array(bytes.reduce((sum, b) => sum + b.length, 0));
  let offset = 0;
  for (const b of bytes) {
    merged.set(b, offset);
    offset += b.length;
  }
  return merged;
}
export async function openDeck(input: string | File): Promise<Deck> {
  const local = typeof input !== 'string';
  if (local && input.size > 24 * 1024 * 1024) throw Error('Choose a PDF under 24 MB.');
  const [lib, worker, bytes] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    local ? input.arrayBuffer().then((b) => new Uint8Array(b)) : drive(input),
  ]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice())).slice(0, 8),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('');
  const pdf = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 })
    .promise;
  if (pdf.numPages > 200) {
    await pdf.destroy();
    throw Error('Choose a deck with at most 200 pages.');
  }
  const text = (await (await pdf.getPage(1)).getTextContent()).items
    .map((i) => ('str' in i ? i.str : ''))
    .join(' ');
  const audio = pdf.numPages === 31 && /AI\s+AUDIO/i.test(text);
  return {
    pdf,
    bytes,
    count: pdf.numPages,
    key: (audio ? 'audio-' : 'pdf-') + hash,
    url: local ? '' : 'https://drive.google.com/file/d/' + driveId(input) + '/view',
  };
}
export async function renderPage(pdf: PDFDocumentProxy, n: number, width: number) {
  const page = await pdf.getPage(n);
  const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}
export function paint(canvas: HTMLCanvasElement, base: HTMLCanvasElement, layers: Layer[]) {
  const c = canvas.getContext('2d')!;
  const w = (canvas.width = base.width),
    h = (canvas.height = base.height);
  c.drawImage(base, 0, 0);
  for (const t of layers) {
    const x = (w * t.x) / 100,
      bw = (w * t.width) / 100,
      fs = (h * t.size) / 100,
      p = Math.min(fs * 0.26, bw * 0.15);
    c.font = '600 ' + fs + 'px sans-serif';
    const lines = [''];
    for (const token of t.text.split(/(\s+|[\u3000-\u9fff])/u)) {
      if (!token) continue;
      if (
        token.includes('\n') ||
        (c.measureText(lines.at(-1) + token).width > bw - 2 * p && lines.at(-1))
      )
        lines.push(token.trimStart());
      else lines[lines.length - 1] += token;
    }
    c.fillStyle = { dark: '#080c16', light: '#fff', blue: '#203bd6' }[t.color];
    const height = fs * 1.25 * lines.length + 2 * p;
    const y = Math.max(0, Math.min((h * t.y) / 100, h - height));
    c.save();
    c.translate(x, y);
    if (height > h) c.scale(1, h / height);
    c.fillRect(0, 0, bw, height);
    c.fillStyle = t.color === 'light' ? '#101629' : '#fff';
    c.textBaseline = 'middle';
    lines.forEach((s, i) => c.fillText(s, p, p + (i + 0.5) * fs * 1.25, bw - 2 * p));
    c.restore();
  }
}
export async function exportPdf(deck: Deck, edits: PageEdits) {
  const { PDFDocument } = await import('pdf-lib');
  const src = await PDFDocument.load(deck.bytes),
    out = await PDFDocument.create();
  const unchanged = src.getPageIndices().filter((i) => !edits[i + 1]?.length);
  const copies = await out.copyPages(src, unchanged);
  for (let n = 1; n <= deck.count; n++) {
    if (!edits[n]?.length) {
      out.addPage(copies.shift()!);
      continue;
    }
    const base = await renderPage(deck.pdf, n, 1920);
    const canvas = document.createElement('canvas');
    paint(canvas, base, edits[n]);
    const img = await out.embedJpg(canvas.toDataURL('image/jpeg', 0.96));
    const { width, height } = src.getPage(n - 1).getSize();
    out.addPage([width, height]).drawImage(img, { x: 0, y: 0, width, height });
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([(await out.save()).slice()], { type: 'application/pdf' }));
  a.download = 'loopback-edited.pdf';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
