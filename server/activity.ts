import { randomUUID, createHash } from 'node:crypto'
import { entriesOf, type Collection } from '../src/lib/collections'
import type { State } from '../src/lib/state'
import type { Change, Db, Tx } from './db'

export type Activity = {id:string; at:string; actor_id:string|null; action:string; module:string; entity_id:string|null; project_id:string|null; task_id:string|null; result:'success'|'failed'; detail:Record<string,unknown>}
const ignored=new Set<Collection>(['audit','notifications','lastRead','scores','writeQueue'])
// Store only changed fields. Credentials and binary content never enter the audit record.
function safe(value:unknown,key=''):unknown {
  if(/password|passphrase|credential|token|secret|private.?key|authorization|cookie|hash/i.test(key))return '[redacted]'
  if(typeof value==='string'){
    if(value.startsWith('data:')||value.length>16000)return {length:value.length,sha256:createHash('sha256').update(value).digest('hex')}
    if(/^(https?:|postgres(?:ql)?:)/i.test(value)){try{const u=new URL(value);u.username='';u.password='';u.search='';u.hash='';return u.protocol.startsWith('postgres')?'[redacted]':u.href}catch{return '[redacted]'}}
    return value
  }
  if(Array.isArray(value))return value.length>100?{count:value.length,sha256:createHash('sha256').update(JSON.stringify(value)).digest('hex')}:value.map(v=>safe(v))
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,safe(v,k)]))
  return value
}
export function activity(action:string,module:string,actor?:{id:string;username:string}|null,result:Activity['result']='success',detail:Record<string,unknown>={},entityId:string|null=null,projectId:string|null=null,taskId:string|null=null):Activity{
  return {id:randomUUID(),at:new Date().toISOString(),actor_id:actor?.id??null,action,module,entity_id:entityId,project_id:projectId,task_id:taskId,result,detail:{username:actor?.username??'system',...detail}}
}
export function changesToActivity(before:State,after:State,changes:Change[],actorId:string|null,action:string):Activity[]{
  const actor=before.users.find(u=>u.id===actorId)??after.users.find(u=>u.id===actorId)??null
  const rows:Activity[]=[]
  for(const ch of changes){if(ignored.has(ch.kind))continue
    const old=new Map(entriesOf(ch.kind,before[ch.kind]))
    for(const [id,value] of [...ch.upsert,...ch.del.map(id=>[id,undefined] as [string,unknown])]){
      const prev=old.get(id), a=(prev??{}) as Record<string,unknown>, b=(value??{}) as Record<string,unknown>
      const fields=[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]))
      if(!fields.length)continue
      const rec=value??prev, r=rec as Record<string,unknown>, taskId=ch.kind==='tasks'?id:typeof r?.taskId==='string'?r.taskId:null, projectId=ch.kind==='projects'?id:typeof r?.projectId==='string'?r.projectId:taskId?(after.tasks[taskId]??before.tasks[taskId])?.projectId??null:null
      const result=ch.kind==='syncRuns'&&b.state==='failed'?'failed':'success'
      rows.push(activity(action,ch.kind,actor,result,{operation:prev===undefined?'create':value===undefined?'delete':'update',previous:prev===undefined?null:safe(Object.fromEntries(fields.map(k=>[k,a[k]??null]))),new:value===undefined?null:safe(Object.fromEntries(fields.map(k=>[k,b[k]??null]))),fields},id,projectId,taskId))
    }
  }return rows
}
export async function insertActivity(db:Db|Tx,rows:Activity[]){
  for(let i=0;i<rows.length;i+=100)await db.query('INSERT INTO activity_log SELECT * FROM jsonb_populate_recordset(NULL::activity_log,$1::jsonb) ON CONFLICT (id) DO NOTHING',[JSON.stringify(rows.slice(i,i+100))])
}
export async function readActivity(db:Db|Tx,limit?:number,offset=0){return (await db.query<Activity>('SELECT id,at::text,actor_id,action,module,entity_id,project_id,task_id,result,detail FROM activity_log ORDER BY at DESC,id DESC'+(limit?' LIMIT $1 OFFSET $2':''),limit?[limit,offset]:[])).rows}
