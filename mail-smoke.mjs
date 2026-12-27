// Exercise production cookie behavior and the actual Worker mail adapter.
// All outbound HTTP is intercepted inside this temporary Workers runtime.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { build } from 'esbuild'

const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
const bundle = await build({
  entryPoints: [config.main],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  external: ['cloudflare:*'],
})
const origin = 'https://booking.example.com'
const key = crypto.randomUUID()
const email = 'owner@example.com'
const mailbox = []
const mf = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    durableObjects: { CALENDAR: { className: 'CalendarStore', useSQLite: true } },
    bindings: {
      OWNER_SETUP_KEY: key,
      PUBLIC_ORIGIN: origin,
      MAIL_FROM: 'BookingFlow <appointments@example.com>',
      RESEND_API_KEY: 'test-only',
    },
    outboundService: async (req) => {
      mailbox.push({ url: req.url, body: await req.json(), header: req.headers.get('authorization') })
      return new Response('{}', { status: 200 })
    },
  }),
)
async function request(action, fields, cookie = '', host = origin, path = 'auth') {
  const res = await mf.dispatchFetch(host + '/api/' + path, {
    method: 'POST',
    headers: { origin: host, 'content-type': 'application/json', cookie },
    body: JSON.stringify({ action, ...fields }),
  })
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie') || '' }
}
try {
  assert.equal((await request('state', {}, '', 'https://preview.example.com')).status, 403)
  const register = await request('register', {
    email,
    setup: key,
    password: crypto.randomUUID(),
    remember: true,
  })
  assert.equal(register.status, 200, register.data.error)
  assert.match(
    register.cookie,
    /^__Host-bf=[\w-]+; Path=\/; HttpOnly; SameSite=Strict; Secure; Max-Age=2592000$/,
  )
  const sid = register.cookie.split(';')[0]
  assert.equal((await request('account', {}, sid)).status, 200)
  const staff = await request(
    'staff',
    {
      rev: 0,
      x: { name: 'Host', role: 'Host', hours: Array(7).fill([540, 1020]), active: true, color: 0 },
    },
    sid,
    origin,
    'desk',
  )
  assert.equal(staff.status, 200)
  const invited = 'staff@example.com'
  const invite = await request('invite', { staff: staff.data.staff[0].id, email: invited }, sid)
  assert.equal(invite.data.sent, true)
  assert.deepEqual(mailbox[0].body.to, [invited])
  assert.equal(mailbox[0].body.text.split('\n').at(-1), origin + invite.data.path)
  const forgot = await request('forgot', { email, lang: 'de' })
  assert.deepEqual(forgot.data, { ok: true })
  for (let n = 0; mailbox.length < 2 && n < 100; n++) await delay(25)
  assert.equal(mailbox.length, 2)
  for (const item of mailbox) {
    assert.equal(item.url, 'https://api.resend.com/emails')
    assert.equal(item.header, 'Bearer test-only')
    assert.equal(item.body.from, 'BookingFlow <appointments@example.com>')
  }
  assert.deepEqual(mailbox[1].body.to, [email])
  const link = new URL(mailbox[1].body.text.split('\n').at(-1))
  assert.equal(link.origin, origin)
  assert.equal(link.pathname, '/de/admin/')
  assert.match(link.hash, /^#reset=[\w-]+$/)
  const password = crypto.randomUUID()
  const reset = { token: link.hash.split('=')[1], password }
  assert.equal((await request('reset', reset)).status, 200)
  assert.equal((await request('reset', reset)).status, 400)
  assert.equal((await request('account', {}, sid)).status, 401)
  const login = await request('login', { email, password })
  assert.equal(login.status, 200)
  assert.ok(!login.cookie.includes('Max-Age'))
  const cookie = login.cookie.split(';')[0]
  assert.equal((await request('logoutAll', {}, cookie)).status, 200)
  assert.equal((await request('account', {}, cookie)).status, 401)
  console.log(
    'Passed HTTPS origin and cookie checks, intercepted invitations, password recovery and revocation.',
  )
} finally {
  await mf.dispose()
}
