import type {EventConfig,QuestionCluster,Submission} from '../types.ts'
import { cleanText } from './privacy.ts'
import type {Frame} from './review.ts'

export function stageTopics(clusters:QuestionCluster[],config:EventConfig){
 const byPage=new Map(config.talks.map((t,i)=>[t.id,i+1]))
 return clusters.filter(c=>byPage.has(c.talkId)&&c.decision.route==='stage_qa'&&c.sourceSubmissionIds.length&&c.canonicalQuestion.trim())
 .map(c=>({c,page:byPage.get(c.talkId)!,weight:Math.log2(1+c.askedByCount)*3+c.decision.crowd_value+c.decision.routeConfidence}))
 .sort((a,b)=>b.weight-a.weight||a.page-b.page)
}
export type Topic=ReturnType<typeof stageTopics>[number]
export function response(c:QuestionCluster){
 return cleanText(c.hostReply||c.aiInstantAnswer||'Open question for the speaker')
}
export function followPrompt(s:Submission,c:QuestionCluster|undefined,config:EventConfig){
 const t=config.talks.find(t=>t.id===s.talkId)
 const context=t?t.badge+' · '+t.title:'Earlier session'
 if(s.guard.guard_action==='quarantine_host_only')return ''
 if(s.lang==='ja')return cleanText(context+'\n質問：'+s.sanitizedInput+'\n'+(c?.learningPrompt||'このテーマを具体例で説明して、理解を深めるための小さな実験と確認方法を提案してください。'))
 return cleanText(context+'\nMy question: '+s.sanitizedInput+'\n'+(c?.learningPrompt||'Explain this concept with a concrete example. Separate slide evidence from assumptions. Give me a small experiment, expected output and one way to check my understanding.')+(c?.hostReply||c?.aiInstantAnswer?'\nReference ('+(c.hostReply?'speaker':'AI')+'): '+response(c):''))
}
export function closingFrames(topics:Topic[],config:EventConfig){
 const frames:Frame[]=config.talks.map((_,i)=>({label:String(i+1),page:i+1,sourceIds:[]}))
 for(const {c,page} of topics)frames.push({label:'Q'+(frames.length-config.talks.length+1),page,sourceIds:c.sourceSubmissionIds,slide:{id:c.id,type:'qa',badge:'Closing Q&A · '+config.talks[page-1].badge+' · '+(c.hostReply?'Speaker':c.aiInstantAnswer?'AI answer':'Discussion'),title:cleanText(c.canonicalQuestion),bullets:[response(c)],speakerNotes:''}})
 return frames
}
