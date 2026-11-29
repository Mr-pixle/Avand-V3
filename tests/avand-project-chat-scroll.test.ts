import assert from 'node:assert/strict'
import { initialState, reducer } from '../src/lib/state'
import { channelMembers } from '../src/lib/domain'
import { guard } from '../src/lib/policy'
import { sortedProjectChannels, projectChatNav } from '../src/lib/projectChat'
import { navigationHash, readNavigation } from '../src/lib/navigation'
import { scrollSteps } from '../src/lib/modalScroll'
import { viewOf } from '../server/view'
import type { Project, User, ChatMessage } from '../src/lib/types'

const user=(id:string,teamId:string,rolePermissions?:User['rolePermissions']):User=>({id,username:id,name:id,teamId,role:'member',status:'active',capacity:8,createdAt:'2026-11-28',rolePermissions})
const member=user('member','p1b'), restricted=user('restricted','p1a',[]), ca=user('ca','sup',[]), disabled={...member,id:'disabled',status:'disabled' as const}
const p=(id:string,name:string):Project=>({id,code:id,name,type:'Office',phase1TeamId:'p1a',phase2TeamId:'p2a',mdrUrl:'',mdrTab:'MDR'})
const projects=[...Array.from({length:60},(_,i)=>p(`P${60-i}`,`Project ${60-i}`)),{...p('DELETED','A Deleted Project'),deletedAt:'2026-11-28'}, {...p('ARCHIVE','Alpha Archive'),archivedAt:'2026-11-28'}]
const history:ChatMessage={id:'old-message',channelId:'project:P40',userId:ca.id,text:'Previous project message',at:'2026-11-01T10:00:00Z',mentions:[]}
const base={...initialState(),projects,users:[member,restricted,ca,disabled],messages:[history],session:member.id}
const channels=projects.map(x=>`project:${x.id}`).filter(id=>channelMembers(base,id).includes(member.id))
const sorted=sortedProjectChannels(projects,channels)
assert.equal(sorted.length,61);assert.equal(sorted[0],'project:ARCHIVE');assert.equal(sorted[1],'project:P1');assert.equal(sorted.at(-1),'project:P60')
assert.ok(channelMembers(base,'project:P40').includes(member.id));assert.ok(channelMembers(base,'project:P40').includes(ca.id));assert.ok(!channelMembers(base,'project:P40').includes(restricted.id));assert.ok(!channelMembers(base,'project:P40').includes(disabled.id));assert.deepEqual(channelMembers(base,'project:DELETED'),[])
assert.deepEqual(readNavigation(navigationHash(projectChatNav('P40'))),{page:'pchat',channelId:'project:P40'})
const first={type:'sendMessage' as const,channelId:'project:P40',text:'New project message'};assert.equal(guard(base,first),null);assert.notEqual(guard({...base,session:restricted.id},first),null); assert.notEqual(guard(base,{...first,channelId:'project:DELETED'}),null);assert.notEqual(guard(base,{...first,channelId:'unknown'}),null)
const next=reducer(base,first);assert.deepEqual(next.messages.filter(m=>m.channelId==='project:P40').map(m=>m.text),[history.text,first.text]);assert.equal(next.messages.filter(m=>m.channelId==='project:P60').length,0)
assert.equal(viewOf(next,member).messages?.length,2);assert.equal(viewOf(next,restricted).messages?.length,0)
assert.deepEqual(scrollSteps(100,[{top:20,max:50},{top:100,max:300}]),[50,170]);assert.deepEqual(scrollSteps(-100,[{top:30,max:50},{top:150,max:300}]),[0,80]);assert.deepEqual(scrollSteps(20,[{top:50,max:50},{top:300,max:300}]),[50,300]);assert.deepEqual(scrollSteps(10,[{top:0,max:100},{top:20,max:300}]),[10,20]);assert.deepEqual(scrollSteps(1000,[{top:0,max:100}]),[100])
console.log('All 61 visible projects, alphabetical channels, correct shortcut/history/write access, deleted/custom-role isolation and nested modal wheel boundaries passed.')
