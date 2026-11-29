import { useCallback, useRef, type ForwardedRef } from 'react'

/** Consume vertical wheel movement in nested scroll regions, stopping at the modal boundary. */
export function scrollSteps(delta:number,regions:readonly {top:number;max:number}[]) {
  let remaining=delta
  return regions.map(({top,max})=>{const next=Math.max(0,Math.min(max,top+remaining)); remaining-=next-top;return next})
}

/** Keep Radix's background scroll lock, but route wheel movement inside the modal. */
export function useModalScroll<T extends HTMLElement>(forwarded:ForwardedRef<T>) {
  const previous=useRef<T|null>(null)
  const handle=useCallback((event:WheelEvent)=>{
    const root=previous.current
    if(!root||event.defaultPrevented||event.ctrlKey||event.shiftKey||Math.abs(event.deltaX)>Math.abs(event.deltaY)||!event.deltaY||!(event.target instanceof Element))return
    if(!root.contains(event.target))return
    const regions:HTMLElement[]=[]
    let el:Element|null=event.target
    while(el&&root.contains(el)){
      if(el instanceof HTMLElement&&/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+1)regions.push(el)
      if(el===root)break
      el=el.parentElement
    }
    if(!regions.length||!event.cancelable)return
    const units=event.deltaMode===1?16:event.deltaMode===2?regions[0].clientHeight:1
    const next=scrollSteps(event.deltaY*units,regions.map(el=>({top:el.scrollTop,max:el.scrollHeight-el.clientHeight})))
    event.preventDefault()
    regions.forEach((el,i)=>{if(el.scrollTop!==next[i])el.scrollTop=next[i]})
  },[])
  return useCallback((node:T|null)=>{
    previous.current?.removeEventListener('wheel',handle)
    previous.current=node
    node?.addEventListener('wheel',handle,{passive:false})
    if(typeof forwarded==='function')forwarded(node);else if(forwarded)forwarded.current=node
  },[forwarded,handle])
}
