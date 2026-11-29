import { standardTeams } from '../src/lib/brand'
import { diffData, getMeta, loadData, setMeta, tx, writeChanges, type Db } from './db'
import { PROJECT_STAGES, taskStage } from '../src/lib/projectProgress'
import { staffingOf, taskScope, ensureProjectPhases, rdStaff } from '../src/lib/organization'
import type { Data } from '../src/lib/collections'
import type { WorkScope } from '../src/lib/types'
import { statusesFor } from '../src/lib/domain'

/** Preserve legacy manual Doc Type IDs and history; only fill missing work-item metadata. */
export function upgradeManualDocTypes(data: Data): Data {
  const tasks = { ...data.tasks }
  for (const t of Object.values(data.tasks)) {
    if (t.kind !== 'doctype' || t.source !== 'manual') continue
    const statuses = statusesFor(data, t) ?? []
    const statusId = t.statusId ?? (statuses.find(s => s.category === 'todo') ?? statuses[0])?.id
    const workScope = t.workScope ?? taskScope(data.tasks, t)
    const projectStage = t.projectStage ?? taskStage(data.tasks, t)
    const reporterId = t.reporterId ?? t.createdBy
    if (statusId !== t.statusId || workScope !== t.workScope || projectStage !== t.projectStage || reporterId !== t.reporterId)
      tasks[t.id] = { ...t, statusId, workScope, projectStage, reporterId }
  }
  const projects=data.projects.map(p=>p.staffing?.pd?.designerIds.length?{...p,staffing:{...p.staffing,pd:rdStaff(p.staffing.pd)}}:p)
  return { ...data, tasks, projects }
}

export async function migrateManualDocTypes(db: Db) {
  await tx(db, async c => {
    await c.query('SELECT pg_advisory_xact_lock(20261125, 1)')
    const before = await loadData(c)
    await writeChanges(c, diffData(before, upgradeManualDocTypes(before)))
  })
}

export const ORGANIZATION_MIGRATION = '20261106_01_project_organization'
export const WORKSPACE_MIGRATION = '20261107_01_workspace'
export const OFFICE_MIGRATION = '20261107_02_deadline_visits'
export async function migrateOffice(db: Db) {
  await tx(db, async c => {
    await c.query('SELECT pg_advisory_xact_lock(20261107, 2)')
    if (await getMeta(c, OFFICE_MIGRATION)) return
    await setMeta(c, OFFICE_MIGRATION, { appliedAt: new Date().toISOString(), collections: ['deadlinePreferences', 'deadlineEvents', 'siteVisits'] })
  })
}
/** New JSON entity kinds need no destructive DDL. Missing collections load as empty records. */
export async function migrateWorkspace(db: Db) {
  await tx(db, async c => {
    await c.query('SELECT pg_advisory_xact_lock(20261107, 1)')
    if (await getMeta(c, WORKSPACE_MIGRATION)) return
    await setMeta(c, WORKSPACE_MIGRATION, { appliedAt: new Date().toISOString(), collections: ['documents', 'importantLinks', 'mindMaps', 'stickyNotes', 'reminders'] })
  })
}
export function upgradeOrganization(data: Data): Data {
  const projects = data.projects.map((p) => p.staffing ? p : { ...p, revitTeamId: p.revitTeamId ?? (data.teams.some((t) => t.id === 'rvt') ? 'rvt' : undefined), staffing: staffingOf(p, data.users) })
  const tasks = Object.fromEntries(Object.entries(data.tasks).map(([id, t]) => {
    if (t.workScope || (t.kind !== 'document' && t.kind !== 'manual')) return [id, t]
    const teamId = t.assigneeTeamId ?? data.users.find((u) => u.id === t.assigneeUserId)?.teamId
    const kind = data.teams.find((tm) => tm.id === teamId)?.kind
    const scope: WorkScope | undefined = kind === 'revit' ? 'phase2' : taskScope(data.tasks, t) ?? (kind === 'phase1' || kind === 'phase2' ? kind : undefined)
    return [id, scope ? { ...t, workScope: scope } : t]
  }))
  return { ...data, projects, tasks }
}

export const STAGES_MIGRATION = '20261106_02_project_stages'
export function upgradeStages(data: Data): Data {
  const tasks = Object.fromEntries(Object.entries(data.tasks).map(([id, t]) => {
    if ((t.projectStage && PROJECT_STAGES.includes(t.projectStage)) || (t.kind !== 'manual' && t.kind !== 'document')) return [id, t]
    const stage = taskStage(data.tasks, t)
    return [id, stage ? { ...t, projectStage: stage } : t]
  }))
  return { ...data, tasks }
}

/** Version marker and data writes share a transaction; the lock makes reruns/concurrent startups safe. */
export async function migrateOrganization(db: Db) {
  await tx(db, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(20261106, 1)')
    if (await getMeta(c, ORGANIZATION_MIGRATION)) return
    const before = await loadData(c)
    const after = upgradeOrganization(before)
    await writeChanges(c, diffData(before, after))
    await setMeta(c, ORGANIZATION_MIGRATION, { appliedAt: new Date().toISOString(), projects: after.projects.length, tasks: Object.keys(after.tasks).length })
  })
}

export async function migrateStages(db: Db) {
  await tx(db, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(20261106, 2)')
    if (await getMeta(c, STAGES_MIGRATION)) return
    const before = await loadData(c)
    const after = upgradeStages(before)
    await writeChanges(c, diffData(before, after))
    await setMeta(c, STAGES_MIGRATION, { appliedAt: new Date().toISOString(), tasks: Object.keys(after.tasks).length })
  })
}

export async function migrateAvandTeams(db: Db) {
 await tx(db,async c=>{await c.query('SELECT pg_advisory_xact_lock(20261109, 1)');if(await getMeta(c,'20261109_avand_teams'))return;const before=await loadData(c);const after={...before,teams:standardTeams(before.teams)};await writeChanges(c,diffData(before,after));await setMeta(c,'20261109_avand_teams',{appliedAt:new Date().toISOString()})})
}

/** Fold the former Revit slot into Phase 2 without touching task assignees or work history. */
export async function migratePhase2Team(db: Db) {
  await tx(db, async (c) => {
    const key = '20261114_phase2_team'
    await c.query('SELECT pg_advisory_xact_lock(20261114, 1)')
    if (await getMeta(c, key)) return
    const data = await loadData(c)
    const projects = data.projects.map((project) => {
      const { revitTeamId, ...rest } = project
      const phase2TeamId = project.phase2TeamId || revitTeamId || ''
      const teams = project.teamIds?.filter((id) => id !== revitTeamId && data.teams.find(team => team.id === id)?.kind !== 'revit')
      return { ...rest, phase2TeamId, staffing: staffingOf({ ...project, phase2TeamId }, data.users), teamIds: teams }
    })
    const tasks = Object.fromEntries(Object.entries(data.tasks).map(([id, task]) => [id, task.workScope === 'revit' ? { ...task, workScope: 'phase2' as const } : task]))
    await writeChanges(c, diffData(data, { ...data, projects, tasks }))
    await setMeta(c, key, { appliedAt: new Date().toISOString() })
  })
}

export function upgradeProjectPhases(data: Data): Data {
  const projects = data.projects.map(p => ({ ...p, sdTeamId: p.sdTeamId ?? p.phase1TeamId, staffing: staffingOf(p, data.users) }))
  return { ...data, projects, tasks: projects.reduce(ensureProjectPhases, data.tasks) }
}

export async function migrateProjectPhases(db: Db) {
  await tx(db, async c => {
    const key = '20261124_project_phases'
    await c.query('SELECT pg_advisory_xact_lock(20261124, 1)')
    if (await getMeta(c, key)) return
    const before = await loadData(c)
    await writeChanges(c, diffData(before, upgradeProjectPhases(before)))
    await setMeta(c, key, { appliedAt: new Date().toISOString() })
  })
}

/** Fill previously unclassified items using the revised eight-stage catalog after phase migration. Existing classifications and permissions are retained. */
export async function migrateArchitecturalStages(db: Db) {
  await tx(db, async c => {
    const key = '20261124_architectural_stage_catalog'
    await c.query('SELECT pg_advisory_xact_lock(20261124, 2)')
    if (await getMeta(c, key)) return
    const before = await loadData(c)
    await writeChanges(c, diffData(before, upgradeStages(before)))
    await setMeta(c, key, { appliedAt: new Date().toISOString() })
  })
}
