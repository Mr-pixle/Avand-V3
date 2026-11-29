import { compareProjectNames } from './projectDetails'
import type { Nav } from './state'
import type { Project } from './types'

export const projectChatNav=(projectId:string):Nav=>({page:'pchat',channelId:`project:${projectId}`})
export function sortedProjectChannels(projects:readonly Project[],channels:readonly string[]) {
  const available=new Set(channels)
  return projects.filter(p=>!p.deletedAt&&available.has(`project:${p.id}`)).slice().sort((a,b)=>compareProjectNames(a.name,b.name)||compareProjectNames(a.code,b.code)||a.id.localeCompare(b.id)).map(p=>`project:${p.id}`)
}
