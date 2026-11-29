import { isFlowTask, isWorkItem } from './domain'
import { canViewTask } from './policy'
import type { State } from './state'
import type { User } from './types'

export function officeReportAll(state:Pick<State,'teams'>, me:User) {
  return me.status==='active'&&state.teams.some(t=>t.id===me.teamId&&!t.archived&&(t.id==='ctl'||t.id==='mgt'||t.brandCode==='PM'||t.brandCode==='MG'))
}
export function officeReportUser(state:Pick<State,'teams'|'users'>,me:User,id:string) {
  return me.status==='active'&&state.users.some(u=>u.id===id&&(officeReportAll(state,me)||u.teamId===me.teamId))
}
export function officeReportData(state:State, me:User) {
  const allowed=new Set(state.users.filter(u=>officeReportUser(state,me,u.id)).map(u=>u.id))
  return { memberIds:[...allowed], taskIds:Object.values(state.tasks).filter(t=>t.assigneeUserId&&allowed.has(t.assigneeUserId)&&!t.archivedAt&&!t.removedFromMdr&&(isWorkItem(t)||isFlowTask(t))&&canViewTask(state,me,t)).map(t=>t.id), timesheets:Object.values(state.timesheets).filter(d=>allowed.has(d.userId)), requests:state.adminRequests.filter(r=>allowed.has(r.userId)) }
}
export type OfficeReportData=ReturnType<typeof officeReportData>
