import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createApp, type AppConfig } from '../server/http'

const staticDir = await mkdtemp(path.join(tmpdir(), 'avand-web-update-'))
const index = path.join(staticDir, 'index.html')
const assets = path.join(staticDir, 'assets')
const script = path.join(assets, 'index-Abc_D-09.js')
const render = (asset: string) => `<!doctype html><html><head></head><body><script src="/assets/${asset}.js"></script></body></html>`
const app = createApp({
  staticDir,
  version: 'test',
  core: {} as AppConfig['core'],
  db: {} as AppConfig['db'],
  jobs: {} as AppConfig['jobs'],
  secureCookies: false, syncEveryHours: 2, writebackDelaySec: 120, schedule: false,
})
const server = createServer((req, res) => { void app(req, res) })

try {
  await writeFile(index, render('old'))
  await mkdir(assets)
  const code = '/* release script */'.repeat(100)
  const gzip = gzipSync(code)
  await writeFile(script, code)
  await writeFile(script + '.gz', gzip)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const base = `http://127.0.0.1:${address.port}`
  const before = await fetch(base + '/')
  assert.equal(before.status, 200)
  assert.match(await before.text(), /\/assets\/old\.js/)

  await writeFile(index, render('new'))
  for (const url of ['/', '/index.html', '/projects']) {
    const after = await fetch(base + url)
    assert.equal(after.status, 200)
    assert.equal(after.headers.get('cache-control'), 'no-cache')
    const html = await after.text()
    assert.match(html, /\/assets\/new\.js/)
    assert.match(html, /name="taraz-server" content="test"/)
  }
  for (const missing of ['/assets/stale.js', '/assets/missing', '/auth/missing.css', '/missing.svg']) {
    const response = await fetch(base + missing)
    assert.equal(response.status, 404)
    assert.doesNotMatch(response.headers.get('content-type') ?? '', /html/)
  }
  const url = base + '/assets/' + path.basename(script)
  const compressed = await fetch(url, { headers: { 'accept-encoding': 'gzip' } })
  assert.match(compressed.headers.get('cache-control')!, /immutable/)
  assert.equal(compressed.headers.get('vary'), 'Accept-Encoding')
  assert.equal(compressed.headers.get('content-encoding'), 'gzip')
  assert.equal(Number(compressed.headers.get('content-length')), gzip.length)
  assert.equal(await compressed.text(), code)
  const head = await fetch(url, { method: 'HEAD', headers: { 'accept-encoding': 'gzip;q=0, *' } })
  assert.equal(head.headers.get('content-encoding'), null)
  assert.equal(Number(head.headers.get('content-length')), code.length)
  assert.equal(await head.text(), '')
  const validated = await fetch(url, { headers: { 'if-none-match': head.headers.get('etag')! } })
  assert.equal(validated.status, 304)
  assert.equal(await validated.text(), '')
  console.log('Updated entry point, SPA navigation, missing assets, gzip, cache validation and HEAD passed.')
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()))
  await unlink(index)
  await unlink(script)
  await unlink(script + '.gz')
  await rmdir(assets)
  await rmdir(staticDir)
}
