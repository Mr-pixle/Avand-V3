import { useState } from 'react'
import { Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Initials } from '@/components/common'
import { useStore } from '@/lib/store'
import { projectChatEligible } from '@/lib/domain'
import { canEditChatMembers } from '@/lib/policy'
import { useWorkspaceSave } from '@/lib/useWorkspaceSave'
import type {Project} from '@/lib/types'

export function ProjectChatMembers({project,label='Manage Members',className}:{project:Project;label?:string;className?:string}){
 const {state,me}=useStore(),[open,setOpen]=useState(false)
 if(!canEditChatMembers(state,me,project.id))return null
 return <><Button size="sm" variant="outline" className={className} onClick={()=>setOpen(true)}><Users className="size-4"/>{label}</Button>{open&&<MemberEditor project={project} onClose={()=>setOpen(false)}/>}</>
}
function MemberEditor({project,onClose}:{project:Project;onClose:()=>void}){
 const {state,me,activeUsers,teamById}=useStore();const eligible=activeUsers.filter(u=>projectChatEligible(state,u));const [ids,setIds]=useState<string[]>(()=>project.chatMemberIds?.filter(id=>eligible.some(u=>u.id===id))??eligible.map(u=>u.id)),[all,setAll]=useState(project.chatMemberIds===undefined),[search,setSearch]=useState('');const {save,busy}=useWorkspaceSave()
 const visible=eligible.filter(u=>`${u.name} ${u.username} ${teamById[u.teamId]?.name??''}`.toLowerCase().includes(search.toLowerCase()))
 return <Dialog open onOpenChange={v=>!v&&!busy&&onClose()}><DialogContent className="sm:max-w-lg" dir="ltr"><DialogHeader><DialogTitle>Chat Members · {project.name}</DialogTitle><DialogDescription>Choose who can read, post and download attachments in this project chat. This does not change project or organization membership.</DialogDescription></DialogHeader><label className="flex items-center gap-2 rounded-md border p-3 text-sm"><input type="checkbox" checked={all} onChange={e=>{setAll(e.target.checked);if(e.target.checked)setIds(eligible.map(u=>u.id))}}/> All users with project access (including future members)</label><Input placeholder="Find user or team" value={search} onChange={e=>setSearch(e.target.value)}/><div className="flex items-center justify-between text-xs text-muted-foreground"><span>{all?eligible.length:ids.length} selected</span><button type="button" disabled={all} onClick={()=>setIds(prev=>[...new Set([...prev,...visible.map(u=>u.id)])])}>Select filtered</button><button type="button" disabled={all} onClick={()=>setIds(prev=>prev.filter(id=>!visible.some(u=>u.id===id)))}>Clear filtered</button></div><div className="max-h-[45dvh] overflow-y-auto rounded-lg border p-2 thin-scroll">{visible.map(u=><label key={u.id} className="flex items-center gap-2 rounded-md p-2 hover:bg-accent"><input type="checkbox" checked={all||ids.includes(u.id)} disabled={all} onChange={e=>setIds(prev=>e.target.checked?[...prev,u.id]:prev.filter(id=>id!==u.id))}/><Initials user={u} size={26}/><span className="min-w-0 flex-1 text-sm">{u.name}<span className="block text-xs text-muted-foreground">@{u.username} · {teamById[u.teamId]?.name??''}</span></span></label>)}{!visible.length&&<p className="p-3 text-sm text-muted-foreground">No matching users.</p>}</div>{!all&&!ids.includes(me.id)&&<p className="text-xs text-muted-foreground">You will lose access to this chat. You can still manage its members from the project page if authorized.</p>}<DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={async()=>{if(await save({type:'projectChatMembers',id:project.id,memberIds:all?null:ids},'Project chat members updated'))onClose()}}>Save members</Button></DialogFooter></DialogContent></Dialog>
}
