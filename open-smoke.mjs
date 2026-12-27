// Run the real Worker with no mail, account, setup or MFA settings.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { build } from 'esbuild'
import { local, shift, weekday } from './engine.mjs'

const conf = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
const bundle = await build({
  entryPoints: [conf.main],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  external: ['cloudflare:*'],
})
const origin = 'https://bookingflow.example'
let outgoing = 0
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: conf.compatibility_date,
    compatibilityFlags: conf.compatibility_flags,
    durableObjects: { CALENDAR: { className: 'CalendarStore', useSQLite: true } },
    bindings: { PUBLIC_ORIGIN: origin },
    outboundService: () => {
      outgoing++
      return new Response('', { status: 403 })
    },
  }),
)
async function send(route, action, fields = {}, cookie = '', source = origin) {
  const response = await mf.dispatchFetch(origin + '/api/' + route, {
    method: 'POST',
    headers: { origin: source, 'content-type': 'application/json', cookie },
    body: JSON.stringify({ action, ...fields }),
  })
  const data = await response.json()
  return { data, status: response.status, cookie: response.headers.get('set-cookie') || '' }
}
async function open(cookie = '', lang = 'en') {
  const r = await send('open', 'start', {}, cookie)
  assert.equal(r.status, 200)
  assert.match(
    r.cookie,
    /^__Host-bf-space=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Strict; Secure; Max-Age=31536000$/,
  )
  const saved = r.cookie.split(';')[0]
  const result = await send('open', 'dashboard', { lang }, saved)
  assert.equal(result.status, 200, result.data.error)
  return { cookie: saved, db: result.data }
}
try {
  assert.equal((await send('auth', 'state')).data.ready, false)
  assert.equal((await send('open', 'start', {}, '', 'https://foreign.example')).status, 403)
  assert.equal((await send('open', 'dashboard')).status, 401)
  const a = await open(),
    b = await open('', 'de')
  const { space, rev } = a.db
  assert.match(space, /^[a-f0-9]{64}$/)
  assert.notEqual(space, b.db.space)
  assert.equal(b.db.staff[0].name, 'Ich')
  assert.ok(!JSON.stringify(a.db).includes(a.cookie.split('=')[1]))
  assert.equal(a.db.emailEnabled, false)
  assert.equal(a.db.bookings.length, 0)
  const published = await send(
    'open',
    'config',
    { space, rev, x: { ...a.db.config, name: 'North Studio', published: true } },
    a.cookie,
  )
  assert.equal(published.status, 200, published.data.error)
  assert.equal((await send('open', 'config', { space, rev, x: a.db.config }, b.cookie)).status, 409)
  assert.equal((await send('desk', 'dashboard', {}, a.cookie)).status, 401)
  assert.equal((await send('calendar', 'dashboard', { space }, a.cookie)).status, 401)
  assert.equal((await send('calendar', 'catalog', { space: 'main' })).status, 404)
  const pub = await send('calendar', 'catalog', { space })
  assert.equal(pub.status, 200, pub.data.error)
  assert.equal(pub.data.config.name, 'North Studio')
  assert.equal(pub.data.bookings, undefined)
  assert.equal((await send('calendar', 'catalog')).data.config.published, false)
  let date = shift(local(a.db.config.zone).date, 3)
  while (weekday(date) > 4) date = shift(date, 1)
  const x = {
    name: 'Example',
    email: 'visitor@example.com',
    phone: '',
    note: '',
    staff: 'self',
    service: 'visit',
    date,
    start: 600,
    duration: 30,
    price: 0,
    terms: true,
  }
  const booked = await send('calendar', 'book', { space, x })
  assert.equal(booked.status, 200, booked.data.error)
  const { token } = booked.data
  assert.ok(token)
  assert.equal((await send('calendar', 'lookup', { token, space: b.db.space })).status, 400)
  assert.equal((await send('calendar', 'lookup', { token })).status, 400)
  const restored = await open(a.cookie)
  assert.equal(restored.db.space, space)
  assert.equal(restored.db.bookings[0].email, x.email)
  const different = await send('open', 'dashboard', { space }, b.cookie)
  assert.equal(different.data.space, b.db.space)
  assert.equal(different.data.bookings.length, 0)
  const visitor = await open('__Host-bf-space=' + space)
  assert.notEqual(visitor.db.space, space)
  assert.equal(visitor.db.bookings.length, 0)
  assert.equal((await send('calendar', 'move', { space, token, x: { date, start: 660 } })).status, 200)
  assert.equal((await send('calendar', 'lookup', { space, token })).data.booking.start, 660)
  assert.equal((await send('calendar', 'cancel', { space, token })).status, 200)
  assert.equal((await open(a.cookie)).db.bookings[0].status, 'cancelled')
  assert.equal(outgoing, 0)
  console.log(
    'Passed zero-secret startup, browser isolation, refresh, sharing, public booking, rescheduling and cancellation.',
  )
} finally {
  await mf.dispose()
}
