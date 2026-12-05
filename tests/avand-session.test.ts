import assert from 'node:assert/strict'
import { api, RemoteStore } from '../src/lib/remote'

// Each run has its own Node process. Stand-ins model only HTTP and the event stream.
class Events { addEventListener() {} close() {} }
Object.defineProperty(globalThis, 'EventSource', { value: Events, configurable: true })
let failLogout = true
let expired = false
let logoutCalls = 0
let stateResponse = () => Promise.resolve(Response.json({ me: 'user', token: '1', full: true, data: {} }))
globalThis.fetch = async path => {
  if (path === '/api/session') return Response.json({ me: { id: 'user' }, server: {} })
  if (String(path).startsWith('/api/state?')) return expired ? new Response(null, { status: 401 }) : stateResponse()
  if (path === '/api/auth/logout') {
    logoutCalls++
    if (failLogout) throw new TypeError('Connection lost')
    return Response.json({ ok: true })
  }
  return new Response('<html></html>')
}

await assert.rejects(api('/unexpected-html'), /invalid API response/)
const store = new RemoteStore({ nav: { page: 'settings' }, theme: 'system', denial: null, openTaskId: null, profileUserId: null, profileTab: 'profile' })
await store.boot()
await store.logout()
assert.equal(store.snapshot().session, 'user')
assert.equal(store.snapshot().nav.page, 'settings')
assert.match(store.snapshot().denial!.title!, /not confirmed/)
let resolveState!: (value: Response) => void
stateResponse = () => new Promise(resolve => { resolveState = resolve })
const pending = store.load()
failLogout = false
await store.logout()
resolveState(Response.json({ me: 'user', token: 'stale', full: true, data: {} }))
await pending
assert.equal(store.snapshot().session, null)
assert.equal(store.phase, 'anon')
expired = true
await store.boot()
assert.equal(store.phase, 'anon')
assert.equal(logoutCalls, 2)
console.log('Invalid API response, failed and successful logout, late response and expired session passed.')
