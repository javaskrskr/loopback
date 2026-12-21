import type { Frame } from './review';
import { paint, renderPage, type Deck } from './pdf';
import type { PageEdits } from './pages';
import { downloadBlob } from './exporters';
export function generatedCanvas(frame: Frame) {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  const ctx = canvas.getContext('2d')!;
  const s = frame.slide!;
  ctx.fillStyle = '#14239b';
  ctx.fillRect(0, 0, 1600, 900);
  ctx.fillStyle = '#d8fe95';
  ctx.font = '600 28px sans-serif';
  ctx.fillText(s.badge, 84, 94, 1400);
  const lines: { text: string; font: string; size: number }[] = [];
  for (const [i, field] of [s.title, s.titleJa, s.subtitle, s.subtitleJa, ...s.bullets].entries()) {
    if (!field) continue;
    const size = i === 0 ? 66 : 40;
    const font = (i === 0 ? 'bold ' : '') + size + 'px sans-serif';
    ctx.font = font;
    let line = '';
    const wrap = () => {
      lines.push({ text: line.trimEnd(), font, size });
      line = '';
    };
    for (const word of field.match(/[\p{Script=Latin}\d_'’-]+|./gsu) || []) {
      if (word === '\n') {
        wrap();
        continue;
      }
      if (line && ctx.measureText(line + word).width > 1420) wrap();
      if (!line && !word.trim()) continue;
      if (ctx.measureText(word).width > 1420) {
        for (const ch of word) {
          if (ctx.measureText(line + ch).width > 1420) wrap();
          line += ch;
        }
      } else line += word;
    }
    lines.push({ text: line, font, size }, { text: '', font, size: 15 });
  }
  const h = lines.reduce((a, l) => a + l.size * 1.4, 0),
    scale = Math.min(1, 680 / h);
  ctx.translate(84, 160);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'white';
  ctx.textBaseline = 'top';
  let y = 0;
  for (const line of lines) {
    ctx.font = line.font;
    ctx.fillText(line.text, 0, y);
    y += line.size * 1.4;
  }
  return canvas;
}
export async function renderFrame(
  frame: Frame,
  deck: Deck | undefined,
  layers: PageEdits,
  width = 1600,
) {
  if (frame.slide) return generatedCanvas(frame);
  const base = await renderPage(deck!.pdf, frame.page, width);
  if (!layers[frame.page]?.length) return base;
  const canvas = document.createElement('canvas');
  paint(canvas, base, layers[frame.page]);
  return canvas;
}
export async function exportTimeline(
  frames: Frame[],
  layers: PageEdits,
  deck: Deck | undefined,
  format: string,
  report: (n: number) => void,
) {
  const clean = frames.map((f) => ({
    label: f.label,
    page: f.page,
    slide: f.slide
      ? {
          type: f.slide.type,
          badge: f.slide.badge,
          title: f.slide.title,
          titleJa: f.slide.titleJa,
          subtitle: f.slide.subtitle,
          subtitleJa: f.slide.subtitleJa,
          bullets: f.slide.bullets,
        }
      : undefined,
    layers: f.slide ? undefined : layers[f.page],
  }));
  if (format === 'JSON')
    return downloadBlob(JSON.stringify({ frames: clean }, null, 2), 'enhanced.json', 'application/json');
  if (format === 'Markdown')
    return downloadBlob(
      clean
        .map((f) =>
          [
            '## ' + f.label + ' · ' + (f.slide?.title || 'Original page ' + f.page),
            f.slide?.titleJa,
            f.slide?.subtitle,
            f.slide?.subtitleJa,
            ...(f.slide?.bullets || []),
            ...(f.layers?.map((l) => l.text) || []),
          ]
            .filter(Boolean)
            .join('\n\n'),
        )
        .join('\n\n---\n\n')
        .replaceAll('<', '&lt;'),
      'enhanced.md',
      'text/markdown',
    );
  const pdf = format === 'PDF' ? await (await import('pdf-lib')).PDFDocument.create() : undefined;
  const images: string[] = [];
  for (const frame of frames) {
    const canvas = await renderFrame(frame, deck, layers);
    const image = canvas.toDataURL('image/jpeg', 0.93);
    if (pdf) {
      const img = await pdf.embedJpg(image);
      const width = 960,
        height = (width * canvas.height) / canvas.width;
      pdf.addPage([width, height]).drawImage(img, { x: 0, y: 0, width, height });
    } else images.push(image);
    report(frames.indexOf(frame) + 1);
  }
  if (pdf) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([(await pdf.save()).slice()], { type: 'application/pdf' }));
    a.download = 'loopback-enhanced.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    return;
  }
  downloadBlob(
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>Loopback • Enhanced deck</title><style>body{margin:0;background:#090f25;color:white;text-align:center;font:18px sans-serif}img{display:block;width:100vw;height:90vh;object-fit:contain}button{padding:10px;margin:6px}</style><img alt="Slide"><button onclick="go(-1)">Previous</button><span></span><button onclick="go(1)">Next</button><button onclick="document.documentElement.requestFullscreen()">Present</button><script>const pages=${JSON.stringify(images)};let i=0;function go(d){i=Math.max(0,Math.min(i+d,pages.length-1));document.querySelector('img').src=pages[i];document.querySelector('span').textContent=(i+1)+' / '+pages.length}document.onkeydown=e=>{if(e.key==='ArrowRight')go(1);if(e.key==='ArrowLeft')go(-1)};go(0)</script></html>`,
    'enhanced.html',
    'text/html',
  );
}
