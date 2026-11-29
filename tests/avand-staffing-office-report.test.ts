import assert from 'node:assert/strict'
import { initialState, reducer } from '../src/lib/state'
import { guard, managesTaskScope } from '../src/lib/policy'
import { officeReportData, officeReportAll } from '../src/lib/officeReport'
import { emptyStaffing, staffingOf, phaseManagers, projectPeople } from '../src/lib/organization'
import { upgradeManualDocTypes } from '../server/migrations'
import { prepare } from '../server/sanitize'
import type { User, Project, Task, TimesheetDay, AdminRequest } from '../src/lib/types'

const user=(id:string,teamId:string,role:User['role']='member'):User=>({id,username:id,name:id,teamId,role,status:'active',capacity:8,createdAt:'2026-11-28'})
const owner=user('owner','mgt','ceo'), mg=user('mg','mgt'), pm=user('pm','ctl'), cd1=user('cd1','p1a'), cd2=user('cd2','p1a'), sd1=user('sd1','p1b'), sd2=user('sd2','p1b'), dd1=user('dd1','p2a'), dd2=user('dd2','p2a'), rd=user('rd','rd'), rd2=user('rd2','rd')
const users=[owner,mg,pm,cd1,cd2,sd1,sd2,dd1,dd2,rd,rd2]
const staff=emptyStaffing(); staff.pd={managerId:rd.id,designerIds:[rd2.id],assistantIds:[rd.id]}; staff.phase1={managerIds:[cd1.id,cd2.id],designerIds:[],assistantIds:[]}; staff.sd={managerIds:[sd1.id,sd2.id],designerIds:[],assistantIds:[]}; staff.phase2={managerIds:[dd1.id,dd2.id],designerIds:[],assistantIds:[]}
const project:Project={id:'P28',code:'P28',name:'Test project',type:'Office',phase1TeamId:'p1a',sdTeamId:'p1b',phase2TeamId:'p2a',mdrUrl:'https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuvwxyz1234567890/edit',mdrTab:'MDR',staffing:staff}
let s={...initialState(),users,session:owner.id}
const add=prepare({type:'projectAdd',project},owner,s.tasks).action; assert.equal(guard(s,add),null); s=reducer(s,add)
const saved=s.projects.find(p=>p.id===project.id)!;assert.deepEqual(saved.staffing?.pd?.designerIds,[]);assert.deepEqual(saved.staffing?.pd?.assistantIds,[rd.id,rd2.id]);assert.deepEqual(phaseManagers(staffingOf(saved,users).phase2),[dd1.id,dd2.id]);assert.ok(projectPeople(saved).includes(cd2.id))
const task=(u:User):Task=>({id:`task-${u.id}`,kind:'manual',source:'manual',name:u.name,projectId:project.id,order:1,parentId:null,assigneeUserId:u.id,statusId:'st-todo',workScope:'phase1'})
s={...s,tasks:Object.fromEntries(users.map(u=>[task(u).id,task(u)])),timesheets:Object.fromEntries(users.map(u=>[u.id,{id:u.id,userId:u.id,date:'2026-11-28'} as TimesheetDay])),adminRequests:users.map(u=>({id:u.id,userId:u.id} as AdminRequest))}
assert.ok(managesTaskScope(s,cd1,task(cd1)));assert.ok(managesTaskScope(s,cd2,task(cd1)));assert.ok(!managesTaskScope(s,dd1,task(cd1)))
for(const u of [pm,mg]){assert.ok(officeReportAll(s,u));const r=officeReportData(s,u);assert.equal(r.memberIds.length,users.length);assert.equal(r.timesheets.length,users.length);assert.equal(r.requests.length,users.length)}
for(const u of [cd1,sd1,dd1,rd]){const r=officeReportData(s,u);const allowed=users.filter(x=>x.teamId===u.teamId).map(x=>x.id);assert.deepEqual(r.memberIds,allowed);assert.deepEqual(r.timesheets.map(x=>x.userId),allowed);assert.deepEqual(r.requests.map(x=>x.userId),allowed);assert.deepEqual(r.taskIds,allowed.map(x=>`task-${x}`))}
const modified={...staffingOf(saved,users),phase1:{...staff.phase1,managerIds:[cd2.id]}};const update={type:'projectUpdate' as const,id:project.id,patch:{staffing:modified}};assert.equal(guard(s,update),null);s=reducer(s,update);assert.ok(!managesTaskScope(s,cd1,task(cd1)));assert.ok(managesTaskScope(s,cd2,task(cd1)))
assert.notEqual(guard(s,{...update,patch:{staffing:{...modified,phase1:{...modified.phase1,managerIds:[dd1.id]}}}}),null)
assert.equal(guard(s,{type:'projectUpdate',id:project.id,patch:{phase1TeamId:'',phase2TeamId:''}}),null)
assert.notEqual(guard(s,{type:'projectUpdate',id:project.id,patch:{phase1TeamId:'',sdTeamId:'',phase2TeamId:''}}),null)
const old={...s,projects:[{...project,staffing:{...staff,phase1:{managerId:cd1.id,designerIds:[],assistantIds:[]}}}]};const migrated=upgradeManualDocTypes(old);assert.deepEqual(phaseManagers(migrated.projects[0].staffing?.phase1),[cd1.id]);assert.deepEqual(migrated.projects[0].staffing?.pd?.assistantIds,[rd.id,rd2.id]);assert.deepEqual(upgradeManualDocTypes(migrated),migrated)
console.log('Multi-manager groups, manager scope and eligibility, legacy R&D migration and team-scoped office report data passed.')
