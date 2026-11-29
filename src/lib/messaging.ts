import type { State } from './state'
import type { ChatMessage, Comment, MessageFile, Notification, User, NotifLink } from './types'
import { channelMembers, parseMentions } from './domain'
import { canViewTask, has } from './policy'
import { isActiveProjectId } from './projectDetails'

export type MessageScope={kind:'channel'|'task';id:string}
export type ConversationMessage=ChatMessage|Comment
export const MESSAGE_REACTIONS=['👍','❤️','😂','🎉','✅','👀'] as const
export const MESSAGE_MAX_FILES=8, MESSAGE_HARD_FILE_BYTES=24*1024*1024, MESSAGE_DEFAULT_FILE_BYTES=12*1024*1024, MESSAGE_TOTAL_BYTES=24*1024*1024
export const MESSAGE_EXTENSIONS=['png','jpg','jpeg','gif','webp','pdf','doc','docx','xls','xlsx','ppt','pptx','dwg','dxf','rvt','ifc','skp','zip','rar','7z','txt','csv','mp3','wav','ogg','opus','webm','m4a','aac','flac'] as const
export const messageExtension=(name:string)=>name.split('.').at(-1)?.toLowerCase()??''
export function validMessageFilename(name:unknown):name is string {return typeof name==='string'&&name.length>0&&name.length<=200&&!/[\\/:\x00-\x1f\x7f]/.test(name)&&!/(^|\.)(exe|com|bat|cmd|ps1|vbs|js|jse|msi|scr|dll|lnk|hta|html|htm|svg|jar|reg|sh)(\.|$)/i.test(name)&&MESSAGE_EXTENSIONS.includes(messageExtension(name) as typeof MESSAGE_EXTENSIONS[number])}
export type MessagingAction=
 | {type:'messageSend';scope:MessageScope;id:string;text:string;files?:MessageFile[];replyTo?:string;forward?:{scope:MessageScope;id:string}}
 | {type:'messageManage';scope:MessageScope;id:string;op:'edit'|'delete'|'reaction'|'pin';text?:string;emoji?:string;value?:boolean}
 | {type:'messageUnread';scope:MessageScope;id:string}
export const MESSAGING_ACTIONS=new Set(['messageSend','messageManage','messageUnread'])
export const validScope=(s:unknown):s is MessageScope=>!!s&&typeof s==='object'&&['channel','task'].includes((s as MessageScope).kind)&&typeof (s as MessageScope).id==='string'&&(s as MessageScope).id.length<=512
export const conversationMessages=(s:Pick<State,'messages'|'comments'>,scope:MessageScope):ConversationMessage[]=>scope.kind==='channel'?s.messages.filter(m=>m.channelId===scope.id):s.comments.filter(m=>m.taskId===scope.id)
export const messageAt=(s:Pick<State,'messages'|'comments'>,scope:MessageScope,id:string)=>conversationMessages(s,scope).find(m=>m.id===id)
export const messageScope=(m:ConversationMessage):MessageScope=>'channelId'in m?{kind:'channel',id:m.channelId}:{kind:'task',id:m.taskId}
export function conversationAccess(s:State,u:User|undefined,scope:MessageScope) {return !!u&&u.status==='active'&&validScope(scope)&&(scope.kind==='channel'?channelMembers(s,scope.id).includes(u.id):!!s.tasks[scope.id]&&canViewTask(s,u,s.tasks[scope.id]))}
export function messageAccess(s:State,u:User|undefined,m:ConversationMessage){return conversationAccess(s,u,messageScope(m))&&(!m.forwardScope||conversationAccess(s,u,m.forwardScope))}
export function conversationPost(s:State,u:User|undefined,scope:MessageScope){return conversationAccess(s,u,scope)&&(scope.kind==='channel'?scope.id!=='announce'||has(u,'announce.post'):!s.tasks[scope.id].archivedAt&&!s.tasks[scope.id].removedFromMdr&&isActiveProjectId(s.projects,s.tasks[scope.id].projectId))}
export const canPinMessage=(u:User|undefined)=>has(u,'plan.all')||has(u,'announce.post')
const validText=(text:unknown)=>typeof text==='string'&&text.length<=12000
export function messagingGuard(s:State,action:MessagingAction):string|null {
 const u=s.users.find(u=>u.id===s.session),scope=action.scope
 if(!validScope(scope)||!conversationAccess(s,u,scope))return 'This conversation is not accessible.'
 if(action.type==='messageSend'){
   if(!conversationPost(s,u,scope))return 'You cannot post in this conversation.'
   if(!/^msg-[a-zA-Z0-9_-]{16,80}$/.test(action.id)||!validText(action.text))return 'Invalid message.'
   const existing=[...s.messages,...s.comments].find(m=>m.id===action.id)
   if(existing)return existing.userId===u!.id&&messageAt(s,scope,action.id)?null:'Message ID already in use.'
   if(action.files!==undefined&&(!Array.isArray(action.files)||action.files.length>MESSAGE_MAX_FILES||action.files.some(f=>!f||!validMessageFilename(f.name)||!Number.isInteger(f.size)||f.size<1||f.size>MESSAGE_HARD_FILE_BYTES||typeof f.mime!=='string'||typeof f.dataUrl!=='string')||action.files.reduce((n,f)=>n+f.size,0)>MESSAGE_TOTAL_BYTES))return 'Invalid message files or file limit exceeded.'
   if(action.replyTo&&!messageAt(s,scope,action.replyTo))return 'Reply must refer to a message in this conversation.'
   if(action.forward){const f=action.forward;if(!validScope(f.scope)||!conversationAccess(s,u,f.scope))return 'Forwarded message is not accessible.';const source=messageAt(s,f.scope,f.id);if(!source||!messageAccess(s,u,source)||source.deletedAt||('system'in source&&source.system))return 'Message cannot be forwarded.';if(action.files?.length)return 'Forwarding cannot include additional files.';if(s.users.some(person=>conversationAccess(s,person,scope)&&!messageAccess(s,person,source)))return 'The destination includes people who cannot access the original conversation.'}
   if(!action.text.trim()&&!action.files?.length&&!action.forward)return 'Enter a message or add files.'
   return null
 }
 const m=messageAt(s,scope,action.id);if(!m)return 'Message not found.'
 if(action.type==='messageUnread')return scope.kind==='channel'?null:'Only chat channels support unread markers.'
 if(!messageAccess(s,u,m)||m.deletedAt||('system'in m&&m.system))return 'This message cannot be changed.'
 if(action.op==='pin')return canPinMessage(u)&&typeof action.value==='boolean'?null:'Pinning requires management permission.'
 if(action.op==='reaction')return MESSAGE_REACTIONS.includes(action.emoji as typeof MESSAGE_REACTIONS[number])?null:'Invalid reaction.'
 if(m.userId!==u!.id||!conversationPost(s,u,scope))return 'Only the sender may change this message.'
 if(action.op==='delete')return null
 if(action.op==='edit')return validText(action.text)&&(action.text!.trim()||m.files?.length)?null:'Enter a message.'
 return 'Unknown message operation.'
}
export function applyMessaging(s:State,a:MessagingAction,at=new Date().toISOString()):State {
 const uid=s.session!, scope=a.scope
 if(a.type==='messageUnread'){const m=messageAt(s,scope,a.id)!;const before=conversationMessages(s,scope).filter(x=>x.at<m.at).reduce((t,x)=>x.at>t?x.at:t,'');return {...s,lastRead:{...s.lastRead,[`${uid}|${scope.id}`]:before}}}
 if(a.type==='messageManage'){
   const target=messageAt(s,scope,a.id)!, mentions=a.op==='edit'?parseMentions(a.text!,s.users).filter(id=>s.users.some(u=>u.id===id&&conversationAccess(s,u,scope))):target.mentions
   const change=<T extends ConversationMessage>(m:T):T=>{if(m.id!==a.id)return m;switch(a.op){case 'edit':return {...m,text:a.text!.trim(),mentions,editedAt:at};case 'delete':return {...m,deletedAt:at,pinnedAt:undefined,pinnedBy:undefined};case 'pin':return {...m,pinnedAt:a.value?at:undefined,pinnedBy:a.value?uid:undefined};case 'reaction':{const ids=m.reactions?.[a.emoji!]??[];return {...m,reactions:{...m.reactions,[a.emoji!]:ids.includes(uid)?ids.filter(id=>id!==uid):[...ids,uid]}}}}}
   const link:NotifLink=scope.kind==='task'?{type:'task',id:scope.id,messageId:a.id}:{type:'chat',channelId:scope.id,messageId:a.id}
   const notices:Notification[]=a.op==='edit'?mentions.filter(id=>id!==uid&&!target.mentions.includes(id)&&!s.notifications.some(n=>n.userId===id&&n.link&&'messageId'in n.link&&n.link.messageId===a.id&&n.kind==='mention')).map(id=>({id:`edit-notice-${a.id}-${id}`,userId:id,at,kind:'mention',title:`${s.users.find(u=>u.id===uid)?.name??'User'} mentioned you`,body:a.text!.slice(0,200),actorId:uid,link,read:false})):[]
   return scope.kind==='channel'?{...s,messages:s.messages.map(change),notifications:[...notices,...s.notifications]}:{...s,comments:s.comments.map(change),notifications:[...notices,...s.notifications]}
 }
 if(messageAt(s,scope,a.id))return s
 const source=a.forward?messageAt(s,a.forward.scope,a.forward.id):undefined
 const text=source?source.text:a.text.trim(),files=source?.files??a.files??[]
 const allowed=s.users.filter(u=>conversationAccess(s,u,scope)).map(u=>u.id)
 const mentions=parseMentions(text,s.users).filter(id=>allowed.includes(id))
 const common={id:a.id,userId:uid,at,text,mentions,files,replyTo:a.replyTo,forwarded:!!source,forwardScope:source?(source.forwardScope??messageScope(source)):undefined}
 const parent=a.replyTo?messageAt(s,scope,a.replyTo):undefined
 const task=scope.kind==='task'?s.tasks[scope.id]:undefined
 const recipients=new Set(scope.kind==='channel'?allowed:[task?.assigneeUserId,task?.reporterId,task?.createdBy,task?.reviewerId,...(task?.participantIds??[]),...s.users.filter(u=>u.teamId===task?.assigneeTeamId).map(u=>u.id)].filter((x):x is string=>!!x))
 mentions.forEach(id=>recipients.add(id));if(parent?.userId)recipients.add(parent.userId)
 const link:NotifLink=scope.kind==='task'?{type:'task',id:scope.id,messageId:a.id}:{type:'chat',channelId:scope.id,messageId:a.id}
 const name=s.users.find(u=>u.id===uid)?.name??'User'
 const notices:Notification[]=[...recipients].filter(id=>id!==uid&&allowed.includes(id)).map(id=>({id:`notice-${a.id}-${id}`,userId:id,actorId:uid,at,kind:mentions.includes(id)?'mention':scope.kind==='task'?'comment':scope.id==='announce'?'announce':'message',title:mentions.includes(id)?`${name} mentioned you`:parent?.userId===id?`${name} replied to you`:`New ${scope.kind==='task'?'comment':'message'} from ${name}`,body:text.slice(0,200)||`${files.length} attachment(s)`,link,read:false}))
 return scope.kind==='channel'?{...s,messages:[...s.messages,{...common,channelId:scope.id}],notifications:[...notices,...s.notifications],lastRead:{...s.lastRead,[`${uid}|${scope.id}`]:at}}:{...s,comments:[...s.comments,{...common,taskId:scope.id}],notifications:[...notices,...s.notifications]}
}

export function canDownloadMessageFile(s:State,u:User,url:string) {return [...s.messages,...s.comments].some(m=>!m.deletedAt&&m.files?.some(f=>f.dataUrl===url)&&messageAccess(s,u,m))}
