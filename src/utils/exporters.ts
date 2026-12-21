import type { BuildBrief, EventConfig, SlideItem } from '../types';

export function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function esc(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function exportSlidesMarkdown(slides: SlideItem[], config: EventConfig): string {
  const visible = slides.filter((s) => !s.hidden);
  const header = `---\nmarp: true\ntheme: default\npaginate: true\ntitle: ${config.title}\n---\n\n`;
  return (
    header +
    visible
      .map((s) => {
        const lines = [
          `<!-- ${s.badge} -->`,
          `# ${s.title}`,
          s.titleJa ? `## ${s.titleJa}` : '',
          s.subtitle ? `\n*${s.subtitle}*` : '',
          s.subtitleJa ? `*${s.subtitleJa}*` : '',
          '',
          ...s.bullets.map((b) => `- ${b}`),
          '',
        ];
        return lines.filter((l) => l !== undefined).join('\n');
      })
      .join('\n\n---\n\n')
  );
}

export function exportSlidesStandaloneHtml(slides: SlideItem[], config: EventConfig): string {
  const visible = slides.filter((s) => !s.hidden);
  const jsonSlides = JSON.stringify(
    visible.map(({ title, titleJa, subtitle, subtitleJa, type, badge, bullets }) => ({
      title,
      titleJa,
      subtitle,
      subtitleJa,
      type,
      badge,
      bullets,
    })),
  ).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(config.title)} — loopback Offline Deck</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#090d14;color:#eef2f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans JP',sans-serif;height:100vh;overflow:hidden;display:flex;flex-direction:column}
  .stage{flex:1;min-height:0;overflow:auto;display:flex;align-items:safe center;justify-content:center;padding:4vw}
  .card{width:100%;max-width:1120px;min-height:62vh;background:radial-gradient(circle at top right,#16253b,#0f1522 60%);border:1px solid #263248;border-radius:28px;padding:clamp(28px,5vw,64px);display:flex;flex-direction:column;justify-content:center;box-shadow:0 30px 90px rgba(0,0,0,.55)}
  .badge{display:inline-flex;align-self:flex-start;font-family:ui-monospace,monospace;font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#5eead4;background:rgba(94,234,212,.1);border:1px solid rgba(94,234,212,.3);padding:6px 14px;border-radius:999px;margin-bottom:24px}
  h1{font-size:clamp(28px,4vw,52px);line-height:1.12;letter-spacing:-.025em;margin-bottom:10px}
  .ja{font-size:clamp(18px,2.2vw,28px);color:#9fb2cf;margin-bottom:18px;font-weight:500}
  .sub{font-size:clamp(15px,1.5vw,21px);color:#b7c5da;margin-bottom:26px;line-height:1.45}
  ul{list-style:none;display:grid;gap:14px}
  li{font-size:clamp(16px,1.7vw,23px);line-height:1.45;padding:14px 18px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
  .bar{display:flex;align-items:center;justify-content:space-between;padding:14px 24px;border-top:1px solid #1d2638;background:#0b1019;font-size:13px;color:#8fa0bb}
  button{background:#182235;color:#e6eefc;border:1px solid #2e3d57;padding:8px 14px;border-radius:10px;cursor:pointer;font-weight:600}
  button:hover{background:#22304a}
</style>
</head>
<body>
  <div class="stage"><div class="card" id="card"></div></div>
  <div class="bar">
    <div><strong>loopback</strong> · ${esc(config.title)}</div>
    <div style="display:flex;gap:10px;align-items:center">
      <button onclick="go(-1)">← Prev</button>
      <span id="counter"></span>
      <button onclick="go(1)">Next →</button>
      <button onclick="document.documentElement.requestFullscreen?.()">Fullscreen</button>
    </div>
  </div>
<script>
  const slides=${jsonSlides};let i=0;
  function esc(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function render(){
    const s=slides[i];if(!s)return;
    document.getElementById('card').innerHTML=
      '<div class="badge">'+esc(s.badge)+'</div>'+
      '<h1>'+esc(s.title)+'</h1>'+
      (s.titleJa?'<div class="ja">'+esc(s.titleJa)+'</div>':'')+
      (s.subtitle?'<div class="sub">'+esc(s.subtitle)+(s.subtitleJa?'<br><span style="color:#8ea1be;font-size:.88em">'+esc(s.subtitleJa)+'</span>':'')+'</div>':'')+
      '<ul>'+(s.bullets||[]).map(b=>'<li>'+esc(b)+'</li>').join('')+'</ul>';
    document.getElementById('counter').textContent=(i+1)+' / '+slides.length;
  }
  function go(d){i=Math.max(0,Math.min(slides.length-1,i+d));render();}
  window.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key===' ')go(1);if(e.key==='ArrowLeft')go(-1);});
  render();
</script>
</body>
</html>`;
}

export function exportBriefEml(brief: BuildBrief): string {
  const boundary = '----loopback-boundary';
  return [
    `From: loopback Meetup Host <noreply@loopback.local>`,
    `To: ${brief.alias}@attendee.local`,
    `Subject: ${brief.emailSubject.replace(/[\r\n]/g, ' ')}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ``,
    `--${boundary}`,
    `Content-Type: text/plain; charset="UTF-8"`,
    ``,
    `${brief.headline}`,
    `${brief.headlineJa}`,
    ``,
    brief.nextStepSummary,
    ``,
    `Recommended Project: ${brief.recommendedProject.name}`,
    brief.recommendedProject.goal,
    `First Milestone: ${brief.recommendedProject.firstMilestone}`,
    ``,
    `Starter Prompt:`,
    brief.copyPrompt,
    ``,
    `--${boundary}`,
    `Content-Type: text/html; charset="UTF-8"`,
    ``,
    brief.emailHtml,
    ``,
    `--${boundary}--`,
  ].join('\r\n');
}
