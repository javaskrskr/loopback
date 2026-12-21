import {createHash, randomUUID,randomBytes} from 'node:crypto'
import {OAuth2Client} from 'google-auth-library'
import {getRecord,writeRecord,inRoom,rateLimit,scope} from './room.ts'
import {InputError} from './delivery.ts'

const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
export const googleHosts=()=> (process.env.LOOPBACK_GOOGLE_HOSTS||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean)
export const googleReady=()=>Boolean(process.env.GOOGLE_CLIENT_ID&&googleHosts().length)
type Account={host:boolean;alias:string;owner:string;name:string}
type Space={name:string;guests:Record<string,{alias:string;owner:string}>}
export const slug=(name:string)=>hash(name.normalize('NFKC').toLowerCase().trim()).slice(0,24)
const aliasFor=(owner:string)=>['Indigo','Coral','Cedar','Lunar','Sage','Azure','Moss','Iris'][parseInt(owner[0],16)%8]+'-'+owner.slice(1,7)
export async function lookup(code:string){
 if(!/^lb\.[a-f0-9]{64}$/.test(code))return null
 return inRoom('',()=>getRecord<Account>('access:'+hash(code)))
}
async function googleHost(token:string){
 if(!token||!googleReady())return false
 try{
 const ticket=await new OAuth2Client().verifyIdToken({idToken:token,audience:process.env.GOOGLE_CLIENT_ID})
 const p=ticket.getPayload()
 return !!(p?.email_verified&&p.email&&googleHosts().includes(p.email.toLowerCase()))
 }catch{return false}
}
export async function enter(b:any,admin:string){
 const name=String(b.name||'').trim()
 if(!name||name.length>64||/[<>\r\n]/.test(name))throw new InputError('Choose a room name up to 64 characters.')
 const id=slug(name)
 const host=b.action==='open-room'
 if(host&&!(admin&&admin===b.admin)&&!await googleHost(b.credential))throw new InputError('Use an authorized Google account or organizer code.',403)
 const account=await inRoom(id,async()=>{
 let space=await getRecord<Space>('identity')
 if(host&&!space){
 space={name,guests:{}}
 if(!await writeRecord('identity',space,null))throw new InputError('Room just created. Reopen it.',409)
 }
 if(!space)throw new InputError('Check the room name and pass.',401)
 let owner=randomUUID() as string
 if(!host){
 const login=String(b.login||'').trim().toLowerCase()
 const secret=String(b.secret||'').trim()
 const ticket=login&&space.guests[hash(login+'|'+secret)]
 if(ticket)owner=ticket.owner
 else if(login||!secret||secret!==await getRecord('invite'))throw new InputError('Invalid or expired guest pass.',401)
 else {
 const device=String(b.device||'')
 if(!/^[a-f0-9-]{36}$/.test(device))throw new InputError('Enable browser storage to rejoin.')
 const key='device:'+hash(device)
 await writeRecord(key,owner,null)
 owner=(await getRecord<string>(key))!
 }
 }
 return {owner,host,name:space.name,alias:host?'Host':aliasFor(owner)}
 })
 const token='lb.'+randomBytes(32).toString('hex')
 await writeRecord('access:'+hash(token),account,undefined,86400)
 return {token,...account}
}
export async function issue(count:number){
 if(!scope()||!Number.isInteger(count)||count<1||count>1000)throw new InputError('Choose 1–1,000 guest passes in a named room.')
 if(!await rateLimit('passes',15,3600))throw new InputError('Try again later.',429)
 const space=await getRecord<Space>('identity')
 if(!space)throw new InputError('Room expired.')
 const guests={...space.guests}
 if(Object.keys(guests).length+count>3000)throw new InputError('Room pass limit reached.')
 const passes=Array.from({length:count},()=>{
 const owner=randomUUID(),alias=aliasFor(owner)
 const login='guest-'+randomBytes(6).toString('hex')+'@loopback.invalid'
 const secret=randomBytes(9).toString('hex')
 guests[hash(login+'|'+secret)]={owner,alias}
 return {login,secret,alias}
 })
 if(!await writeRecord('identity',{...space,guests},space))throw new InputError('Another host issued passes. Retry.',409)
 return {passes}
}
