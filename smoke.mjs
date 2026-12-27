import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { rmSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { shift, local, blank } from './engine.mjs'
const key = crypto.randomUUID(),
  port = Number(process.env.TEST_PORT || 8887),
  path = mkdtempSync(join(tmpdir(), 'bookingflow-'))
const origin = 'http://127.0.0.1:' + port
const command = spawn(
  process.execPath,
  [
    'node_modules/wrangler/bin/wrangler.js',
    'dev',
    '--local',
    '--ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--inspector-port',
    String(port + 500),
    '--persist-to',
    path,
    '--var',
    'ADMIN_TOKEN:' + key,
    '--var',
    'RESEND_API_KEY:',
    '--var',
    'MAIL_FROM:',
  ],
  {
    detached: process.platform !== 'win32',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
  },
)
let log = ''
for (const stream of [command.stdout, command.stderr])
  stream.on('data', (v) => {
    log += v.toString().replaceAll(key, '[test key]')
  })
async function request(q, password = '', url = origin) {
  const response = await fetch(origin + '/api/calendar', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: url,
      ...(password ? { authorization: 'Bearer ' + password } : {}),
    },
    body: JSON.stringify(q),
  })
  assert.match(response.headers.get('cache-control') || '', /no-store/)
  return { status: response.status, data: await response.json() }
}
try {
  for (let i = 0; i < 240 && !log.includes('Ready on http') && command.exitCode === null; i++)
    await delay(1000)
  assert.ok(log.includes('Ready on http'), log.slice(-900))
  for (const path of [
    ...Array.from(
      readFileSync('dist/sitemap.xml', 'utf8').matchAll(/<loc>(.*?)<\/loc>/g),
      (r) => new URL(r[1]).pathname,
    ),
    '/admin/',
    '/demo/',
    '/demo/book/',
    '/de/admin/',
    '/de/demo/',
    '/de/demo/book/',
    '/app.js',
    '/style.css',
    '/font.woff2',
    '/logo.svg',
    '/social.png',
    '/sitemap.xml',
    '/robots.txt',
    '/missing-test',
  ]) {
    const r = await fetch(origin + path, { redirect: 'manual' })
    assert.equal(r.status, path === '/missing-test' ? 404 : 200, path)
    if (path === '/') assert.ok(r.headers.has('content-security-policy'))
    const content = await r.arrayBuffer()
    assert.ok(content.byteLength)
  }
  console.log('Passed both language versions, dashboards, assets, headers and 404 routing.')
  const board = { action: 'dashboard' }
  assert.equal((await request(board)).status, 401)
  assert.equal((await request(board, 'invalid')).status, 401)
  assert.equal((await request(board, key, 'https://example.org')).status, 403)
  let db = (await request(board, key)).data
  assert.equal(db.rev, 0)
  assert.equal(db.emailEnabled, false)
  async function save(action, x) {
    const res = await request({ action, x, rev: db.rev }, key)
    assert.equal(res.status, 200, JSON.stringify(res.data).slice(0, 200))
    db = res.data
  }
  await save('staff', {
    name: 'QA',
    role: 'Host',
    hours: Array(7).fill([540, 1020]),
    active: true,
    color: 0,
  })
  await save('services', {
    name: 'Consultation',
    description: '',
    duration: 60,
    buffer: 15,
    price: 4500,
    staff: [],
    active: true,
  })
  await save('config', { ...db.config, published: true })
  const date = shift(local(db.config.zone).date, 4)
  const x = {
    name: 'Test',
    email: 'qa@example.com',
    phone: '',
    note: 'sample',
    date,
    service: db.services[0].id,
    staff: db.staff[0].id,
    start: 540,
    terms: true,
    price: 4500,
    duration: 60,
  }
  const req = { action: 'book', x }
  const results = await Promise.all([request(req), request(req)])
  assert.deepEqual(
    results.map((r) => r.status).sort(),
    [200, 409],
    JSON.stringify(results.map((r) => r.status)),
  )
  const { token } = results.find((r) => r.status === 200).data
  assert.ok(token)
  const pub = await request({ action: 'catalog' })
  assert.equal(pub.data.bookings, undefined)
  assert.ok(!JSON.stringify(pub.data).includes('qa@example.com'))
  const booked = await request({ action: 'slots', ...x })
  assert.ok(!booked.data.values.includes(600) && booked.data.values.includes(630))
  const wrong = await request({ action: 'cancel', token: crypto.randomUUID() })
  assert.equal(wrong.status, 400)
  const m = await request({ action: 'move', token, x: { date, start: 660 } })
  assert.equal(m.data.booking.start, 660)
  assert.equal((await request({ action: 'lookup', token })).data.booking.start, 660)
  const cancel = await request({ action: 'cancel', token })
  assert.equal(cancel.data.booking.status, 'cancelled')
  const next = await request(req)
  assert.equal(next.status, 200)
  assert.equal((await request(board, key)).data.bookings.length, 2)
  console.log(
    'Passed private admin access, origin guard, public data separation, atomic slot contention (200 + 409), buffer, token checks, move, cancel and rebook.',
  )
} catch (error) {
  console.error(log.slice(-1600))
  throw error
} finally {
  try {
    if (process.platform !== 'win32') process.kill(-command.pid, 'SIGTERM')
    else command.kill()
  } catch {}
  for (let i = 0; i < 40 && command.exitCode == null && command.signalCode == null; i++) await delay(150)
  rmSync(path, { force: true, recursive: true, maxRetries: 4 })
}
