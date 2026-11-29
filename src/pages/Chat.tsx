import { projectTypeLabel } from '@/lib/displayLabels'
import { TeamName } from '@/components/ItemIcon'
import { compareTeams } from '@/lib/brand'
import { useEffect, useMemo, useRef } from 'react'
import { ArrowUpRight, Bell, Hash, Lock, Megaphone, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sortedProjectChannels } from '@/lib/projectChat'
import { cn } from '@/lib/utils'
import { channelMembers, useFmt, useStore } from '@/lib/store'
import { Empty, Initials, PageHeader } from '@/components/common'
import { Conversation } from '@/components/Conversation'
import { ProjectChatMembers } from '@/components/ProjectChatMembers'
import { NotifItem } from './Notifications'

export function channelName(store: ReturnType<typeof useStore>, id: string) {
  if (id === 'general') return 'General Chat'
  if (id === 'announce') return 'Studio Announcements'
  const p = store.projectById[id.replace('project:', '')]
  return p ? p.name : id
}

export function ChatPage({ kind }: { kind: 'project' | 'general' }) {
  const store = useStore()
  const { state, dispatch, myChannels, unreadIn, me, can, userById, teamById, projectById, myNotifs } = store
  const { n } = useFmt()
  const channels = kind==='project'?sortedProjectChannels(state.projects,myChannels):myChannels.filter(c=>!c.startsWith('project:'))
  const current = state.nav.channelId && channels.includes(state.nav.channelId) ? state.nav.channelId : channels[0]
  const members = useMemo(() => (current ? channelMembers(state, current) : []), [state, current])
  const channelPane = useRef<HTMLDivElement>(null)
  useEffect(()=>{const pane=channelPane.current,selected=pane?.querySelector<HTMLElement>('[aria-current="page"]');if(!pane||!selected)return;const outer=pane.getBoundingClientRect(),inner=selected.getBoundingClientRect();if(inner.top<outer.top)pane.scrollTop+=inner.top-outer.top;else if(inner.bottom>outer.bottom)pane.scrollTop+=inner.bottom-outer.bottom},[current])
  const byTeam = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const id of members) { const t = userById[id]?.teamId ?? ''; m.set(t, [...(m.get(t) ?? []), id]) }
    return [...m.entries()].sort(([a],[b])=>compareTeams(teamById[a],teamById[b]))
  }, [members, userById,teamById])
  const go = (id: string) => dispatch({ type: 'nav', nav: { page: kind === 'project' ? 'pchat' : 'chat', channelId: id } })

  if (!current) return <Empty icon={<Lock className="h-6 w-6" />} title="No project chat membership yet." hint="Project team members can access the chat for their project." />
  const canPost = current !== 'announce' || can.perm('announce.post')
  const project = current.startsWith('project:') ? projectById[current.slice(8)] : undefined

  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow={kind === 'project' ? 'Chat' : 'Organization'} title={kind === 'project' ? 'Project Chat' : 'General Chat'}>
        {kind === 'project' ? 'All projects have a dedicated channel. Sync, document and write-back updates appear there automatically.' : 'Studio chat and announcements from authorized staff.'}
      </PageHeader>

      <div className="grid grid-cols-1 overflow-hidden glass-card lg:h-[max(460px,calc(100dvh-240px))] lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_260px]">
        <nav className="flex min-h-0 min-w-0 flex-col border-b bg-foreground/[0.03] lg:border-b-0 lg:border-e" aria-label="Channels">
          <div className="eyebrow shrink-0 px-4 pb-1.5 pt-4">{kind === 'project' ? `All Projects (${n(channels.length)})` : 'Channels'}</div>
          <div ref={channelPane} tabIndex={0} aria-label="Channel list" className="flex min-h-0 max-h-48 flex-col gap-0.5 overflow-y-auto overscroll-y-contain px-2 pb-3 thin-scroll lg:max-h-none lg:flex-1">
            {channels.map((c) => {
              const u = unreadIn(c)
              const Icon = c === 'announce' ? Megaphone : Hash
              return (
                <button key={c} aria-current={c===current?'page':undefined} title={channelName(store,c)} onClick={() => go(c)} className={cn('flex shrink-0 items-center gap-2 rounded-md px-2.5 py-2 text-start text-[13px]', c === current ? 'bg-background font-semibold shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{channelName(store, c)}</span>
                  {c.startsWith('project:') && <span className="mono text-[10px] text-muted-foreground">{c.slice(8)}</span>}
                  {u > 0 && c !== current && <span className="num rounded-full bg-azure px-1.5 text-[10.5px] font-semibold text-azure-foreground">{n(u)}</span>}
                </button>
              )
            })}
          </div>
        </nav>

        <section className="flex min-h-0 min-w-0 flex-col">
          <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 font-semibold">{current === 'announce' ? <Megaphone className="h-4 w-4" /> : <Hash className="h-4 w-4" />}{channelName(store, current)}</div>
              <div className="num text-[11.5px] text-muted-foreground">{n(members.length)} members{project ? `, ${project.code}, ${projectTypeLabel(project.type)}` : ''}</div>
            </div>
            {project && <Button size="sm" variant="outline" onClick={() => dispatch({ type: 'nav', nav: { page: 'project', projectId: project.id } })}>Project Page <ArrowUpRight className="h-3.5 w-3.5" /></Button>}
            {project&&<ProjectChatMembers project={project} className="xl:hidden"/>}
          </header>
          <Conversation key={current} scope={{kind:'channel',id:current}} memberIds={members} disabled={!canPost} focusId={state.nav.messageId}/>
          {!canPost&&<div className="border-t p-3">
              <div className="flex items-center gap-2 rounded-md bg-foreground/[0.03] px-3 py-2.5 text-[12.5px] text-muted-foreground"><Lock className="h-3.5 w-3.5" /> Only the CEO, manager, project control and system administrator will publish notifications. Use “General Chat” to chat.</div>
          </div>}
        </section>

        <aside className="hidden min-h-0 flex-col border-s xl:flex">
          {kind === 'general' && (
            <div className="border-b">
              <div className="flex items-center justify-between px-4 pb-1 pt-3"><span className="flex items-center gap-1.5 text-[13px] font-semibold"><Bell className="h-3.5 w-3.5" /> My Recent Notifications</span>
                <button className="text-[11.5px] text-azure hover:underline" onClick={() => dispatch({ type: 'nav', nav: { page: 'notifications' } })}>All</button></div>
              <div className="max-h-[260px] divide-y overflow-y-auto thin-scroll">{myNotifs.slice(0, 4).map((x) => <NotifItem key={x.id} n={x} compact />)}</div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-1.5 px-4 pb-1 pt-3 text-[13px] font-semibold"><span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> Members ({n(members.length)})</span>{project&&<ProjectChatMembers project={project}/>}</div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 thin-scroll">
            {byTeam.map(([tid, ids]) => (
              <div key={tid} className="mt-2">
                <div className="px-2 text-[11px] text-muted-foreground"><TeamName team={teamById[tid]} /></div>
                {ids.map((id) => {
                  const u = userById[id]
                  return (
                    <button key={id} onClick={() => can.editUser(id) && dispatch({ type: 'openProfile', id })} className={cn('flex w-full items-center gap-2 rounded px-2 py-1 text-start text-[12.5px]', can.editUser(id) ? 'hover:bg-accent' : 'cursor-default')}>
                      <Initials user={u} size={22} /><span className="min-w-0 flex-1 truncate">{u.name}{id === me.id && <span className="text-muted-foreground"> (you)</span>}</span>
                      <bdi className="mono text-[10.5px] text-muted-foreground">@{u.username}</bdi>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  )
}

