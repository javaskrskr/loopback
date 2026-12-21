import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Download,Maximize,X} from 'lucide-react'
import type {EventConfig,GuardResult,QuestionCluster,Submission} from '../types'
import {stageTopics,response,followPrompt,closingFrames,type Topic} from '../utils/live'
import {downloadBlob} from '../utils/exporters'
import {digest} from '../utils/review'
import {submissionConfig,type PageEdits,type StageState,numberOf} from '../utils/pages'
import {renderPage,type Deck} from '../utils/pdf'
import type {Note} from './Audience'

export function GuardDetail({guard:g}:{guard:GuardResult}){
 return <details className="guard"><summary>{g.guard_action==='allow'?'Checked':g.guard_action==='mask_and_allow'?'Masked':'Kept private'} · Safety report</summary>
 <div>{Object.entries({PII:g.has_pii_or_sensitive,Harassment:g.is_hate_or_harassment,Injection:g.is_prompt_injection,Security:g.security_risk,Safety:g.safety_risk}).map(([key,n])=><div className="score" key={key}><span>{key}</span><meter min={0} max={1} value={n||0}/><span>{n==null?'N/A':Math.round(n*100)+'%'}</span></div>)}</div>
 <small>Risk estimates · {g.model} · {g.latencyMs} ms. N/A means unmeasured.</small></details>
}
export function Learn({item,cluster,config}:{item:Submission;cluster?:QuestionCluster;config:EventConfig}){
 const [label,set]=useState('Copy prompt')
 const prompt=followPrompt(item,cluster,config)
 if(!prompt)return null
 return <details className="learn"><summary>Explore this question</summary><p>{prompt}</p><div className="row">
 <button className="btn" onClick={async()=>{try{await navigator.clipboard.writeText(prompt);set('Copied')}catch{set('Select the text above')}}}>{label}</button>
 <a href="https://gemini.google.com/app" target="_blank" rel="noreferrer">Gemini ↗</a><a href="https://antigravity.google/" target="_blank" rel="noreferrer">Antigravity ↗</a></div><small>Paste the prompt in your chosen tool. Nothing is sent automatically.</small></details>
}
export function PersonalPDF({deck,notes}:{deck:Deck;notes:Note[]}){
 const [msg,set]=useState('')
 const mine=notes.filter(n=>numberOf(n.talkId,deck))
 async function download(include:boolean){
 set('Preparing…')
 try{
 const {PDFDocument}=await import('pdf-lib')
 const pdf=await PDFDocument.load(deck.bytes.slice())
 if(include){
 const {generatedCanvas}=await import('../utils/enhanced')
 for(const n of mine){
 const page=numberOf(n.talkId,deck)
 for(const part of Array.from(n.text).join('').match(/.{1,350}/gsu)||[]){
 const canvas=generatedCanvas({page,label:'Private',sourceIds:[],slide:{id:n.id,type:'custom',title:'Slide '+page+' · '+n.type,badge:'Private notes · Original page '+page,bullets:[part],speakerNotes:''}})
 const img=await pdf.embedJpg(canvas.toDataURL('image/jpeg',.94));pdf.addPage([960,540]).drawImage(img,{x:0,y:0,width:960,height:540})
 }
 }}
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([(await pdf.save()).slice()],{type:'application/pdf'}));a.download=include?'loopback-private-notes.pdf':'loopback-slides.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);set('')
 }catch{set('PDF unavailable. Try reopening the deck.')}
 }
 return <details className="pdf-download"><summary><Download size={15}/> Download slides</summary><button className="btn" onClick={()=>download(false)}>Original PDF</button>{mine.length>0&&<button className="btn" onClick={()=>download(true)}>PDF + my notes ({mine.length})</button>}<p>Notes for this deck are appended with their original page numbers. Keep that copy private.</p>{msg}</details>
}
export function Signal({items,talkId}:{items:Submission[],talkId:string}){
 const seen=useRef(new Set(items.map(i=>i.id)))
 const [count,set]=useState(0)
 useEffect(()=>{
 const added=items.filter(i=>!seen.current.has(i.id)&&i.talkId===talkId&&i.guard.guard_action!=='quarantine_host_only')
 seen.current=new Set(items.map(i=>i.id));if(added.length)set(n=>n+added.length)
 },[items,talkId])
 useEffect(()=>{if(count){const id=setTimeout(()=>set(0),4200);return()=>clearTimeout(id)}},[count])
 return count?<div role="status" className="pulse-reaction" key={count}>✦ &nbsp; +{count} {count===1?'question':'questions'}</div>:null
}
export function Themes({topics,pending,onShow}:{topics:Topic[];pending:boolean;onShow:(id?:string)=>void}){
 return <section className="themes"><div className="between"><h2>What’s coming up</h2><small>{pending?'Grouping…':'Live Q&A'}</small></div>
 {!topics.length&&<p>Questions will group here automatically. Keep presenting.</p>}
 {topics.slice(0,3).map(({c,page})=><button key={c.id} onClick={()=>onShow(c.sourceSubmissionIds[0])}><span>{c.askedByCount}</span><div><strong>{c.theme}</strong><small>Page {page} · {c.canonicalQuestion}</small></div><ArrowRight size={16}/></button>)}</section>
}
function Source({deck,page}:{deck:Deck;page:number}){
 const ref=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{let active=true;renderPage(deck.pdf,page,1440).then(c=>{if(!active||!ref.current)return;ref.current.width=c.width;ref.current.height=c.height;ref.current.getContext('2d')!.drawImage(c,0,0)}).catch(()=>{});return()=>{active=false}},[deck,page])
 return <canvas ref={ref} aria-label={'Source page '+page}/>
}
export function Closing({review,config,clusters,deck,edits,pending,live,initial,onExit,send,finish,closed}:{review:()=>void;config:EventConfig;clusters:QuestionCluster[];deck?:Deck;edits:PageEdits;pending:boolean;live:boolean;initial?:string;onExit:()=>void;send:(page:number,card?:StageState['card'])=>void;finish:()=>Promise<void>;closed:boolean}){
 const topics=stageTopics(clusters,config)
 const [focus,pick]=useState(initial),[source,show]=useState(false),[full,expand]=useState(true)
 const [deadline,timer]=useState(0),[sec,tick]=useState(0),[status,say]=useState('')
 const pos=topics.findIndex(t=>t.c.sourceSubmissionIds.includes(focus||''))
 const current=topics[pos]
 const active=current?.c
 const n=current?.page||deck?.count||config.talks.length
 const card=deadline?{label:'Audience Q&A',title:'What are you still curious about?',bullets:['Add your questions now. Similar questions are grouped automatically.']}:
 active?{label:config.talks[n-1].badge+' · '+active.askedByCount+' asked',title:active.canonicalQuestion,bullets:[(active.hostReply?'Speaker · ':active.aiInstantAnswer?'AI · ':'')+response(active)]}:
 {label:'Live Q&A',title:'What the room is asking',bullets:topics.length?topics.slice(0,4).map(({c,page})=>c.theme+' · '+c.askedByCount+' asked · p. '+page):['Send a question to get started.']}
 const signature=JSON.stringify([n,source,card])
 useEffect(()=>{if(live)send(n,source?undefined:card)},[signature,live])
 function choose(index:number){show(false);timer(0);pick(topics[index]?.c.sourceSubmissionIds[0])}
 useEffect(()=>{if(!deadline)return;const id=setInterval(()=>{const left=Math.ceil((deadline-Date.now())/1000);tick(left);if(left<=0)choose(-1)},250);return()=>clearInterval(id)},[deadline])
 useEffect(()=>{function key(e:KeyboardEvent){if(e.key==='Escape'){if(source)show(false);else expand(false)}if(e.key==='ArrowRight')choose(pos+1);if(e.key==='ArrowLeft')choose(pos-1)}window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)})
 async function exportDeck(){if(!deck)return;try{const {exportTimeline}=await import('../utils/enhanced');await exportTimeline(closingFrames(topics,config),edits,deck,'PDF',i=>say('Rendering page '+i));say('Download ready')}catch{say('Unable to render this deck.')}}
 return <section className="closing">
 <div className="between"><button className="link" onClick={onExit}>← Host room</button><button className="btn" onClick={()=>expand(true)}>Present Q&A <Maximize size={15}/></button></div>
 <div className={full?'close-stage theatre':'close-stage'}>
 <div className="close-body">
 {source&&deck?<Source deck={deck} page={n}/>:<>
 <small>{card.label} {pending?' · Updating…':''}</small><h1>{card.title}</h1>
 {deadline?<><div className="clock">{Math.floor(sec/60)}:{String(sec%60).padStart(2,'0')}</div><button onClick={()=>choose(-1)}>Show themes now</button></>:active?<><p>{card.bullets[0]}</p>{deck&&<button className="source-button" onClick={()=>show(true)}>View source · Slide {n} ↗</button>}</>:<>
 {!topics.length&&<p>Questions will appear here as they come in.</p>}
 <div className="theme-grid">{topics.slice(0,4).map(({c,page},i)=><button key={c.id} onClick={()=>choose(i)}><small>{c.askedByCount} asked · {config.talks[page-1].badge}</small><strong>{c.theme}</strong><span>{c.canonicalQuestion}</span></button>)}</div>
 <div className="row">{[2,3].map(m=><button key={m} onClick={()=>{tick(m*60);timer(Date.now()+m*60000)}}>Give everyone {m} min</button>)}</div>
 </>}
 </>}
 </div>
 <div className="close-nav"><button onClick={()=>source?show(false):choose(-1)}>{source?'← Back to Q&A':'All themes'}</button>
 <button disabled={pos<0} onClick={()=>choose(pos-1)} aria-label="Previous topic"><ArrowLeft size={18}/></button>
 <span>{pos+1} / {topics.length}</span>
 <button disabled={!topics.length} onClick={()=>choose(pos+1)} aria-label="Next topic"><ArrowRight size={18}/></button>
 <button onClick={()=>expand(!full)}>{full?'Exit':'Present'} {full?<X size={16}/>:<Maximize size={16}/>}</button></div>
 </div>
 <div className="wrap-actions"><div><h2>Closing Q&A</h2><p>{topics.length} topics · Updated automatically. Choose any topic to discuss aloud.</p></div>
 <button className="btn" onClick={review}>Review deck</button><button className="btn" onClick={()=>downloadBlob(digest(clusters,submissionConfig(config,clusters.map(c=>c.talkId))),'host-digest.md','text/markdown')}>Host digest</button>
 {deck&&<button className="btn" onClick={exportDeck}>PDF + closing Q&A · {deck.count+topics.length} pages</button>}
 <button className="btn btn-primary" disabled={pending} onClick={finish}>{closed?'Reopen event':'End event & start packs'}</button></div>
 {status&&<p>{status}</p>}
 {topics.map(({c,page},i)=><button className="topic-row" key={c.id} onClick={()=>choose(i)}>{config.talks[page-1].badge} · {c.canonicalQuestion}</button>)}
 </section>
}
