import {useEffect,useRef,useState} from 'react'
import {ArrowRight,ArrowUpRight,ArrowLeft,Download} from 'lucide-react'
import {postJson,restoreId,type HealthResponse} from '../utils/api'
import {downloadBlob} from '../utils/exporters'
import './home.css'

function Waves(){
 const canvas=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{
 const node=canvas.current!,ctx=node.getContext('2d')!
 const motion=matchMedia('(prefers-reduced-motion: reduce)')
 let id=0,prev=-100
 function draw(time:number){
 if(!motion.matches)id=requestAnimationFrame(draw)
 if(time-prev<32)return
 prev=time
 const {width:w,height:h}=node.getBoundingClientRect()
 const ratio=Math.min(2,devicePixelRatio)
 if(!w||!h)return
 if(node.width!==Math.round(w*ratio)||node.height!==Math.round(h*ratio)){
 node.width=Math.round(w*ratio);node.height=Math.round(h*ratio)
 }
 ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h)
 const t=time*.00028
 for(let i=0;i<66;i++){
 const z=i/65
 ctx.fillStyle='hsla('+(188+61*z)+',93%,'+(44+15*z)+'%,'+(.42+.44*z)+')'
 ctx.beginPath()
 for(let j=0;j<=182;j++){
 const u=j/182,a=u*2*Math.PI
 const phase=a+.53*Math.sin(t)+z*.77
 const width=.39+.067*Math.cos(phase*3+t+z*3)
 const x=w*(.5+width*Math.sin(a+z*.62))
 const y=h*(.49+.246*Math.sin(2*a+z*2.85+.56*Math.sin(t))+.096*Math.sin(3*phase+t)+.13*(z-.5))
 const size=(.0014+.0011*(1+Math.sin(phase+t)))*Math.min(w,h)
 ctx.moveTo(x+size,y);ctx.arc(x,y,size,0,Math.PI*2)
 }
 ctx.fill()
 }
 }
 function reset(){cancelAnimationFrame(id);prev=-100;draw(performance.now())}
 const observer=new ResizeObserver(reset);observer.observe(node);motion.addEventListener('change',reset)
 return()=>{observer.disconnect();motion.removeEventListener('change',reset);cancelAnimationFrame(id)}
 },[])
 return <canvas className="waves" ref={canvas} aria-hidden="true"/>
}
function GoogleButton({client,login}:{client:string;login:(s:string)=>void}){
 const ref=useRef<HTMLDivElement>(null),cb=useRef(login);cb.current=login
 useEffect(()=>{
 let active=true
 function ready(){
 if(!active||!ref.current)return
 const id=(window as any).google?.accounts?.id
 id?.initialize({client_id:client,callback:(r:{credential:string})=>{if(active)cb.current(r.credential)}})
 id?.renderButton(ref.current,{type:'standard',size:'large',shape:'pill'})
 }
 const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.onload=ready
 if((window as any).google?.accounts)ready();else document.head.appendChild(script)
 return()=>{active=false;script.remove()}
 },[client])
 return <div ref={ref}/>
}
export function Home({health,join,demo,legacy}:{health?:HealthResponse;join:(token:string)=>Promise<void>;demo:()=>void;legacy:()=>void}){
 const hash=new URLSearchParams(location.hash.slice(1))
 const [mode,set]=useState(hash.has('room')?'guest':'')
 const [name,room]=useState(hash.get('room')||localStorage.getItem('lb-last-room')||'')
 const [secret,code]=useState(hash.get('join')||''),[login,email]=useState('')
 const [error,say]=useState(''),[busy,wait]=useState(false)
 const host=mode==='host'
 function open(v:string){set(v);code('');email('');say('');window.scrollTo(0,0)}
 async function enter(credential?:string){
 if(busy)return
 if(!name.trim()){say('Enter a room name first.');return}
 wait(true);say('')
 try{
 const key='lb-device-'+name.normalize('NFKC').trim().toLowerCase()
 const device=localStorage.getItem(key)||crypto.randomUUID()
 if(!host&&!login)localStorage.setItem(key,device)
 const r=await postJson<{token:string;owner:string}>('/api/room',{name,...(host?{action:'open-room',credential,admin:credential?'':secret}:{action:'join-room',login,secret,device})})
 localStorage.setItem('lb-last-room',name.trim());restoreId(r.owner);await join(r.token)
 }catch(e:any){say(e.message);wait(false)}
 }
 return <main className="landing">
 <header><button className="wordmark" onClick={()=>open('')}><svg width="40" height="36" viewBox="0 0 39 32" fill="none" aria-hidden="true"><path d="M17 22C9 30 2 25 3 18C4 10 10 5 16 9L24 22C30 29 36 21 36 14C36 6 28 4 23 10L16 21" stroke="currentColor" strokeWidth="5" strokeLinecap="round"/></svg>loopback</button>
 <nav><a href="#how">How it works</a><button onClick={demo}>Try the demo <ArrowUpRight size={17}/></button></nav></header>
 <section className="hero">
 {!mode?<article><div className="kicker"><i/> Live audience Q&A</div>
 <h1>Let the talk<br/>flow.</h1>
 <p>Ask from any slide. Loopback groups the room’s questions while the speaker presents, then brings them back for the finale.</p>
 <div className="actions"><button className="primary" onClick={()=>open('guest')}>Join as audience <ArrowRight size={19}/></button>
 <button onClick={()=>open('host')}>Host an event</button></div><button className="recover-link" onClick={legacy}>Recover a Build Pack or use a legacy code</button>
 </article>:<form onSubmit={e=>{e.preventDefault();void enter()}}>
 <button type="button" onClick={()=>open('')}><ArrowLeft size={17}/> Back</button>
 <h2>{host?'Host an event':'Join the audience'}</h2>
 <p>{host?'Choose a new room name or reopen an existing room.':'Use your event pass or the QR code on screen. You’ll get a fixed nickname in this room.'}</p>
 <label>Room name<input autoFocus required maxLength={64} value={name} onChange={e=>room(e.target.value)} placeholder="Tokyo meetup"/></label>
 {host&&health?.googleClientId&&<GoogleButton client={health.googleClientId} login={enter}/>}
 {!host&&<label>Guest ID · leave blank for QR access<input type="email" autoComplete="username" value={login} onChange={e=>email(e.target.value)} placeholder="guest-…@loopback.invalid"/></label>}
 <label>{host?'Organizer code':'Guest pass or QR code'}<input type="password" required autoComplete="current-password" value={secret} onChange={e=>code(e.target.value)}/></label>
 {health&&!health.liveConfigured&&<p role="alert">Live rooms are unavailable. Try the demo.</p>}
 {error&&<p role="alert">{error}</p>}
 <div className="actions"><button disabled={!health?.liveConfigured||busy} className="primary">{busy?'Joining…':host?'Open host room':'Join room'} <ArrowRight size={17}/></button></div>
 <small>{host?health?.room==='redis'?'Room saved in Upstash. Guest passes are created inside.':'Temporary room on this server. Restarting clears it.':'Questions go to Gemini for screening and may appear on stage. Private notes and ideas stay on this device unless you choose to share or include them.'}</small>
 </form>}
 <Waves/>
 </section>
 <section id="how"><h2>From the first slide to the next idea.</h2>
 <div>{[['Ask in the moment','Send text or a short voice clip. Gemini transcribes audio. The Decisions API checks for sensitive or harmful content before grouping.'],['See the room’s questions','Gemini groups related questions and drafts answers. Parallel Decisions API calls rank topics for the closing slides. The speaker can jump to any source page.'],['Take an idea home','Every accepted question gets a practice prompt. Choose what goes into your personal Build Pack. Where enabled, a Managed Agent drafts the pack and helps the host edit slides.']].map(([title,body],i)=><article key={title}><small>0{i+1}</small><h3>{title}</h3><p>{body}</p></article>)}</div></section>
 </main>
}
export function Passes({passcode}:{passcode:string}){
 const [count,set]=useState(1),[msg,say]=useState(''),[busy,wait]=useState(false)
 async function issue(){
 wait(true)
 try{
 const {passes}=await postJson<{passes:{login:string;secret:string;alias:string}[]}>('/api/room',{passcode,action:'passes',count})
 downloadBlob(['Guest ID,Guest pass,Nickname',...passes.map(p=>[p.login,p.secret,p.alias].join(','))].join('\r\n'),'loopback-guest-passes.csv','text/csv')
 say(passes.length+' passes created. Store the CSV securely. Each pass is shown only once.')
 }catch(e:any){say(e.message)}finally{wait(false)}
 }
 return <details className="settings"><summary>Generate guest passes</summary><p>Enter your attendance count. Give each person their own row and the room name. IDs look like email addresses but cannot receive mail. Passes last up to 7 days.</p><div className="row"><label>Guests <input style={{width:90}} min={1} max={1000} type="number" value={count||''} onChange={e=>set(Number(e.target.value))}/></label><button className="btn" disabled={busy||count<1||count>1000} onClick={issue}><Download size={16}/> Create CSV</button></div><p role="status">{msg}</p></details>
}
