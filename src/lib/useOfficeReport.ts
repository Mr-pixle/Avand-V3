import { useEffect, useState } from 'react'
import { api } from './remote'
import { useStore } from './store'
import type { OfficeReportData } from './officeReport'

export function useOfficeReport() {
  const {state,me}=useStore()
  const [result,setResult]=useState<{key:string;data:OfficeReportData}|null>(null)
  const key=`${me.id}:${me.teamId}`
  useEffect(()=>{let active=true; const load=()=>api<OfficeReportData>('/api/office/report').then(data=>{if(active)setResult({key,data})}).catch(()=>{if(active)setResult(null)}); void load(); const timer=setInterval(load,30000);return()=>{active=false;clearInterval(timer)}},[key,state.users,state.teams,state.tasks,state.timesheets,state.adminRequests])
  return result?.key===key?result.data:null
}
