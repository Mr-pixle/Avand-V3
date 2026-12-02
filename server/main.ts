// Taraz server: `node server-dist/main.mjs`. Configuration comes from the environment (see README › Deployment).
import { resolveRole } from '../src/lib/accessRoles'
import { migrateArchitecturalStages, migrateProjectPhases, migratePhase2Team, migrateAvandTeams, migrateOrganization, migrateStages, migrateWorkspace, migrateOffice, migrateManualDocTypes } from './migrations'
import { createServer } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import { existsSync, readFileSync } from 'node:fs'
import { setIdBase, type State } from '../src/lib/state'
import { refreshToday } from '../src/lib/seed'
import { setPassword } from './auth'
import { productionState } from './bootstrap'
import { connect, diffData, isEmpty, loadData, migrate, tx, writeChanges, setMeta } from './db'
import { Core } from './core'
import { Jobs } from './jobs'
import { createApp } from './http'
import { createSheetsClient, loadServiceAccount } from './sheets'
import { BackupGate, DailyBackup } from './dailyBackup'

export const VERSION = '17.0.0'

export interface ServerOptions {
  env?: NodeJS.ProcessEnv
  port?: number
  log?: (m: string) => void
}

export async function startServer(opts: ServerOptions = {}) {
  const env = opts.env ?? process.env
  const log = opts.log ?? ((m: string) => console.log(`[taraz] ${m}`))
  const url = env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is required (postgres://user:pass@host:5432/db)')
  const certPath=env.AVAND_TLS_CERT_FILE,keyPath=env.AVAND_TLS_KEY_FILE
  if(!!certPath!==!!keyPath)throw new Error('Set both AVAND_TLS_CERT_FILE and AVAND_TLS_KEY_FILE to enable HTTPS.')
  const tls=certPath&&keyPath?{cert:readFileSync(certPath),key:readFileSync(keyPath)}:undefined
  const db = connect(url)
  await migrate(db)

  if (await isEmpty(db)) {
    if(env.TARAZ_SEED==='demo')throw new Error('Demo seeding is disabled in the server distribution')
    const seed = (() => {
      const username = (env.TARAZ_ADMIN_USERNAME ?? '').trim().toLowerCase()
      const password = env.TARAZ_ADMIN_PASSWORD ?? ''
      if (!/^[a-z0-9._-]{3,24}$/.test(username) || password.length < 8) throw new Error('Empty database: set TARAZ_ADMIN_USERNAME and TARAZ_ADMIN_PASSWORD (8+ characters) for the CEO account.')
      return productionState({ username, password, name: env.TARAZ_ADMIN_NAME?.trim() || "CEOs" })
    })()
    log('empty database: initializing administrator and system configuration')
    await tx(db, async (c) => {
      await writeChanges(c, diffData(null, seed.state))
      for (const p of seed.passwords) await setPassword(c, p.userId, p.password)
      await setMeta(c, 'createdAt', new Date().toISOString())
    })
  }

  await migrateOrganization(db)
  await migrateStages(db)
  await migrateWorkspace(db)
  await migrateOffice(db)
  await migrateAvandTeams(db)
  await migratePhase2Team(db)
  await migrateProjectPhases(db)
  await migrateArchitecturalStages(db)
  await migrateManualDocTypes(db)
  const data = await loadData(db)
  const state: State = { ...data, users: data.users.map(user => resolveRole(data.roleDefinitions, user)), session: null, nav: { page: 'home' }, openTaskId: null, profileUserId: null, theme: 'system', profileTab: 'profile', denial: null }
  // ids made by this process never collide with ids of an earlier run
  setIdBase(`${Date.now().toString(36)}-`)
  refreshToday()
  const core = new Core(db, state)
  await core.commit(state) // migrate/reconcile derived scores atomically before accepting requests
  // a run cut short by a restart would otherwise look busy forever
  if (state.syncRuns.some((r) => r.state === 'running')) {
    await core.exclusive(() => core.commit({ ...core.state, syncRuns: core.state.syncRuns.map((r) => (r.state === 'running' ? { ...r, state: 'failed', log: [...r.log, { level: 'error', text: "The server was restarted in the middle of the run; the run was unfinished." }] } : r)) }))
  }

  const sa = loadServiceAccount(env)
  const sheets = sa ? createSheetsClient(sa, { apiBase: env.SHEETS_API_BASE, tokenUrl: env.GOOGLE_TOKEN_URL }) : null
  if (!sheets) log('Google service account not set: Sync and Write-back will report it until GOOGLE_SERVICE_ACCOUNT_FILE is configured')
  const syncEveryHours = Number(env.TARAZ_SYNC_EVERY_HOURS ?? 2)
  const writebackDelaySec = Number(env.TARAZ_WRITEBACK_DELAY_SEC ?? 120)
  const schedule = env.TARAZ_SYNC_SCHEDULE !== 'off'
  const [h0, h1] = (env.TARAZ_SYNC_HOURS ?? '8-19').split('-').map(Number)
  const jobs = new Jobs(core, sheets, { writebackDelaySec, syncEveryHours, schedule, hours: [h0, h1], log })
  jobs.start()
  const backupGate=new BackupGate(), dailyBackup=new DailyBackup(db,env,backupGate,log,!opts.env||!!env.AVAND_BACKUP_DIR||env.AVAND_BACKUP_SCHEDULE==='on')

  const staticDir = env.TARAZ_STATIC_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../web-dist')
  const app = createApp({
    core, jobs, db, staticDir: existsSync(path.join(staticDir, 'index.html')) ? staticDir : null,
    secureCookies: !!tls || env.TARAZ_COOKIE_SECURE === '1',
    syncEveryHours, writebackDelaySec, schedule, version: VERSION,
    messageFileMB:Number(env.AVAND_MESSAGE_FILE_MB??12),
    backupGate,dailyBackup,
  })
  const server = tls?createHttpsServer(tls,(req,res)=>{void app(req,res)}):createServer((req, res) => { void app(req, res) })
  server.keepAliveTimeout = 65_000
  const port = opts.port ?? Number(env.PORT ?? 8080)
  await new Promise<void>((res) => server.listen(port, env.HOST ?? '0.0.0.0', () => res()))
  const address = server.address()
  const actualPort = typeof address === 'object' && address ? address.port : port
  log(`listening on :${actualPort}${tls?' (HTTPS)':''} (${core.state.users.length} users, ${Object.keys(core.state.tasks).length} tasks)`)
  dailyBackup.start()
  return {
    port: actualPort, core, jobs, db,dailyBackup,
    async close() {
      jobs.stop()
      await dailyBackup.stop()
      server.closeAllConnections?.()
      await new Promise<void>((res) => server.close(() => res()))
      await db.end()
    },
  }
}

const isMain = process.argv[1] && /main\.(mjs|ts|js)$/.test(process.argv[1])
if (isMain) {
  startServer().catch((e) => { console.error(`[taraz] ${e instanceof Error ? e.message : e}`); process.exit(1) })
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(0))
}
