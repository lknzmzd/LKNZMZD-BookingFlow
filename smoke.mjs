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
    'OWNER_SETUP_KEY:' + key,
    '--var',
    'MFA_KEY:' + crypto.randomUUID(),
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
async function post(route, q, session = '', url = origin, headers = {}) {
  const response = await fetch(origin + '/api/' + route, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: url,
      ...(session ? { cookie: session } : {}),
      ...headers,
    },
    body: JSON.stringify(q),
  })
  assert.match(response.headers.get('cache-control') || '', /no-store/)
  const cookie = response.headers.get('set-cookie') || ''
  return { status: response.status, data: await response.json(), cookie, session: cookie.split(';')[0] }
}
const auth = (q, session) => post('auth', q, session)
const request = (q, session, url) => post(session ? 'desk' : 'calendar', q, session, url)
const pass = crypto.randomUUID(),
  email = 'owner@example.com'
const sign = { action: 'login', email, password: pass }

try {
  for (let i = 0; i < 240 && !log.includes('Ready on http') && command.exitCode === null; i++)
    await delay(1000)
  assert.ok(log.includes('Ready on http'), log.slice(-900))
  const { assets, build, version } = JSON.parse(readFileSync('dist/version.json', 'utf8'))
  for (const path of [
    '/version.json',
    '/admin/?bfv=' + build,
    '/?book=testing',
    assets + 'app.js',
    assets + 'style.css',
    assets + 'font.woff2',
    assets + 'logo.svg',
    ...Array.from(
      readFileSync('dist/sitemap.xml', 'utf8').matchAll(/<loc>(.*?)<\/loc>/g),
      (r) => new URL(r[1]).pathname,
    ),
    '/admin/',
    '/team/',
    '/de/team/',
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
    if (path === '/missing-test') continue
    const cache = r.headers.get('cache-control') || ''
    assert.equal(r.headers.get('x-bookingflow-build'), build, path)
    assert.equal(r.headers.get('x-bookingflow-version'), version, path)
    if (path.startsWith(assets)) {
      assert.match(cache, /immutable/, path + ' ' + cache)
      assert.doesNotMatch(cache, /no-store/, path)
    } else {
      assert.match(cache, /no-store/, path + ' ' + cache)
      assert.doesNotMatch(cache, /immutable/, path)
    }
    if (path === '/version.json') assert.equal(JSON.parse(new TextDecoder().decode(content)).build, build)
    if (path.includes('/admin/')) assert.ok(new TextDecoder().decode(content).includes(assets + 'app.js'))
  }
  console.log(
    'Passed both languages, dashboards, asset versions, cache policies, version manifest and 404 routing.',
  )
  const board = { action: 'dashboard' }
  assert.equal((await request(board)).status, 401)
  assert.equal((await post('desk', board, '', origin, { authorization: 'Bearer ' + key })).status, 401)
  assert.equal((await post('auth', sign, '', 'https://example.org')).status, 403)
  const create = { ...sign, action: 'register', setup: key, remember: true }
  assert.equal((await auth({ ...create, setup: 'wrong' })).status, 403)
  const firstOwner = await auth(create)
  assert.equal(firstOwner.status, 200, JSON.stringify(firstOwner.data))
  assert.match(firstOwner.cookie, /HttpOnly; SameSite=Strict; Max-Age=2592000/)
  assert.equal((await auth(create)).status, 403)
  const owner = firstOwner.session
  assert.equal((await auth({ ...sign, password: 'wrong' })).status, 401)
  assert.equal((await auth({ action: 'forgot', email })).status, 503)
  assert.equal((await post('desk', board, owner, 'https://example.org')).status, 403)
  let db = (await request(board, owner)).data
  assert.equal(db.account.role, 'owner')
  assert.equal(db.rev, 0)
  assert.equal(db.emailEnabled, false)
  const save = async (action, x) => {
    const res = await request({ action, x, rev: db.rev }, owner)
    assert.equal(res.status, 200, JSON.stringify(res.data).slice(0, 200))
    db = res.data
  }
  await save('staff', {
    name: 'Second',
    role: 'Host',
    hours: Array(7).fill([540, 1020]),
    active: true,
    color: 1,
  })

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
  const all = (await request(board, owner)).data
  assert.equal(all.bookings.length, 2)
  const address = 'staff@example.com',
    invite = { action: 'invite', staff: x.staff, email: address }
  const link = await auth(invite, owner)
  assert.equal(link.status, 200)
  const activate = { action: 'accept', email: address, token: link.data.path.split('=')[1], password: pass }
  assert.equal((await auth(activate)).status, 200)
  assert.equal((await auth(activate)).status, 400)
  const login = await auth({ ...sign, email: address })
  assert.equal(login.status, 200)
  assert.ok(!login.cookie.includes('Max-Age'))
  const staff = login.session
  const desk = (await request(board, staff)).data
  assert.equal(desk.staff.length, 1)
  assert.equal(desk.bookings.length, 2)
  assert.ok(!JSON.stringify(desk).includes(token))
  assert.ok(!('token' in desk.bookings[1]))
  assert.equal((await post('calendar', { action: 'catalog' }, owner)).data.bookings, undefined)
  const other = db.staff[1].id
  for (const action of [
    'config',
    'staff',
    'services',
    'paid',
    'edit',
    'erase',
    'book',
    'move',
    'unblock',
  ]) {
    assert.equal(
      (await request({ action, rev: desk.rev, id: desk.bookings[1].id, x: { ...x, staff: other } }, staff))
        .status,
      403,
      action,
    )
  }
  const created = await request({ action: 'book', x: { ...x, staff: other }, rev: all.rev }, owner)
  assert.equal(created.status, 200)
  const secretBooking = created.data.bookings.at(-1)
  assert.equal((await request(board, staff)).data.bookings.length, 2)
  assert.equal(
    (await request({ action: 'cancel', id: secretBooking.id, rev: created.data.rev }, staff)).status,
    403,
  )
  const own = await request({ action: 'cancel', id: desk.bookings[1].id, rev: created.data.rev }, staff)
  assert.equal(own.status, 200)
  assert.equal(own.data.bookings.length, 2)
  assert.equal((await auth(invite, staff)).status, 403)
  assert.equal((await auth({ action: 'suspend', staff: x.staff }, owner)).status, 200)
  assert.equal((await request(board, staff)).status, 401)
  assert.equal((await auth({ ...sign, email: address })).status, 401)
  assert.equal((await auth({ action: 'resume', staff: x.staff }, owner)).status, 200)
  assert.equal((await request(board, staff)).status, 401)
  console.log('Passed single-use onboarding, role enforcement, calendar isolation and session revocation.')
  const start = await auth({ action: 'begin', current: pass }, owner)
  assert.equal(start.status, 200)
  const { URI } = await import('otpauth')
  const code = URI.parse(start.data.uri).generate()
  const enabled = await auth({ action: 'confirm', code }, owner)
  assert.equal(enabled.status, 200)
  assert.equal(enabled.data.codes.length, 8)
  assert.equal((await request(board, owner)).status, 401)
  assert.equal((await auth(sign)).data.challenge, true)
  assert.equal((await auth({ ...sign, code })).status, 400)
  const recover = { ...sign, code: enabled.data.codes[0] }
  const newSession = await auth(recover)
  assert.equal(newSession.status, 200)
  assert.equal((await auth(recover)).status, 400)
  const disable = await auth(
    { action: 'disable', current: pass, code: enabled.data.codes[1] },
    newSession.session,
  )
  assert.equal(disable.status, 200)
  const finalSession = await auth(sign)
  assert.equal(finalSession.status, 200)
  assert.match((await auth({ action: 'logout' }, finalSession.session)).cookie, /Max-Age=0/)
  assert.equal((await request(board, finalSession.session)).status, 401)
  console.log(
    'Passed authenticator enrollment, replay rejection, single-use recovery, logout and MFA changes.',
  )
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
