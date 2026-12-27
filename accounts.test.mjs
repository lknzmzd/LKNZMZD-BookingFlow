import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { URI } from 'otpauth'
import { Accounts, AccountError } from './accounts.mjs'
import { blank } from './engine.mjs'

const time = Date.UTC(2026, 1, 1, 12),
  hour = 3600000,
  day = 24 * hour
const email = 'owner@example.com',
  password = crypto.randomUUID()
const login = { action: 'login', email, password }
function fixture(t) {
  const env = {
    ADMIN_TOKEN: crypto.randomUUID(),
    OWNER_SETUP_KEY: crypto.randomUUID(),
    MFA_KEY: crypto.randomUUID(),
    PUBLIC_ORIGIN: 'https://appointments.example',
    MAIL_FROM: 'calendar@example.com',
    RESEND_API_KEY: 'test-only',
  }
  const file = new DatabaseSync(':memory:')
  t.after(() => file.close())
  const sql = {
    exec(q, ...args) {
      const result = file.prepare(q).all(...args)
      return { toArray: () => result }
    },
  }
  file.exec(
    "CREATE TABLE appointments(id TEXT PRIMARY KEY,body TEXT NOT NULL);INSERT INTO appointments VALUES('old','existing');",
  )
  const api = new Accounts(sql, env)
  const db = blank()
  db.staff.push({ id: 's1', active: true })
  function run(q, session = '', now = time) {
    file.exec('BEGIN')
    try {
      const r = api.run(q, session, db, now)
      file.exec('COMMIT')
      return r
    } catch (e) {
      file.exec('ROLLBACK')
      throw e
    }
  }
  const claim = { action: 'register', email, password, setup: env.OWNER_SETUP_KEY }
  const register = () => run(claim).cookie.value
  return { api, db, env, claim, run, register }
}
const fails = (status) => (e) => e instanceof AccountError && e.status === status
test('Existing calendar tables survive setup and the former shared token cannot claim ownership', (t) => {
  const { api, env, claim, run, register } = fixture(t)
  delete env.OWNER_SETUP_KEY
  assert.equal(run({ action: 'state' }).data.ready, false)
  assert.throws(() => run({ ...claim, setup: env.ADMIN_TOKEN }), fails(403))
  env.OWNER_SETUP_KEY = claim.setup
  assert.throws(() => run({ ...claim, setup: env.ADMIN_TOKEN }), fails(403))
  assert.throws(() => run({ ...claim, password: 'short' }), fails(400))
  const sid = register()
  delete env.ADMIN_TOKEN
  delete env.OWNER_SETUP_KEY
  assert.equal(run({ action: 'state' }).data.registered, true)
  assert.equal(run({ action: 'account' }, sid).data.account.role, 'owner')
  assert.equal(api.one('SELECT body FROM appointments').body, 'existing')
  assert.notEqual(api.one('SELECT password FROM bf_users').password, password)
  assert.notEqual(api.one('SELECT id FROM bf_sessions').id, sid)
  assert.throws(() => run(claim), fails(403))
})
test('Browser-session and remembered sessions expire at 12 hours and 30 days', (t) => {
  const { register, run, api, db } = fixture(t)
  const sid = register(),
    saved = run({ ...login, remember: true }).cookie
  assert.equal(saved.seconds, 2592000)
  assert.equal(api.session(sid, db, time + 12 * hour - 1).role, 'owner')
  assert.throws(() => api.session(sid, db, time + 12 * hour), fails(401))
  assert.equal(api.session(saved.value, db, time + 30 * day - 1).role, 'owner')
  assert.throws(() => api.session(saved.value, db, time + 30 * day), fails(401))
})
test('Account recovery is generic, single-use, invalidates older links and revokes sessions', (t) => {
  const { register, run, api, db } = fixture(t)
  const existing = register(),
    forgot = { action: 'forgot', email, lang: 'de' }
  const first = run(forgot),
    unknown = run({ ...forgot, email: 'missing@example.com' })
  assert.deepEqual(first.data, unknown.data)
  assert.ok(!unknown.mail)
  assert.deepEqual(first.mail.to, [email])
  assert.match(first.mail.text, /https:\/\/appointments.example\/de\/admin\/#reset=/)
  const next = run(forgot),
    p = crypto.randomUUID()
  const reset = { action: 'reset', password: p, token: next.mail.text.split('=').at(-1) }
  assert.throws(() => run({ ...reset, token: first.mail.text.split('=').at(-1) }), fails(400))
  assert.notEqual(api.one('SELECT id FROM bf_links').id, reset.token)
  assert.throws(() => run({ ...reset, action: 'accept' }), fails(400))
  assert.equal(run(reset).data.ok, true)
  assert.throws(() => api.session(existing, db, time), fails(401))
  assert.throws(() => run(reset), fails(400))
  assert.throws(() => run(login), fails(401))
  assert.ok(run({ ...login, password: p }).cookie.value)
})
test('Expired password links and withdrawn staff invitations cannot be redeemed', (t) => {
  const { register, run } = fixture(t)
  const sid = register(),
    f = run({ action: 'forgot', email })
  assert.throws(
    () => run({ action: 'reset', password, token: f.mail.text.split('=').at(-1) }, '', time + hour / 2),
    fails(400),
  )
  const q = { action: 'invite', email: 'staff@example.com', staff: 's1' }
  const invited = run(q, sid),
    accept = { action: 'accept', email: q.email, password, token: invited.data.path.split('=')[1] }
  assert.throws(() => run({ ...accept, email }), fails(400))
  run({ action: 'withdraw', staff: 's1' }, sid)
  assert.throws(() => run(accept), fails(400))
  const again = run(q, sid)
  assert.throws(
    () => run({ ...accept, token: again.data.path.split('=')[1] }, '', time + 2 * day),
    fails(400),
  )
})
test('Encrypted MFA, recovery and password reset keep the second factor enabled', (t) => {
  const { register, api, run } = fixture(t)
  const sid = register(),
    begin = run({ action: 'begin', current: password }, sid)
  assert.ok(!api.one('SELECT pending FROM bf_sessions').pending.includes(begin.data.secret))
  const code = URI.parse(begin.data.uri).generate({ timestamp: time })
  const result = run({ action: 'confirm', code }, sid)
  assert.ok(!api.one('SELECT mfa FROM bf_users').mfa.includes(begin.data.secret))
  const f = run({ action: 'forgot', email }),
    replacement = crypto.randomUUID()
  const reset = { action: 'reset', password: replacement, token: f.mail.text.split('=').at(-1) }
  assert.equal(run(reset).data.challenge, true)
  assert.throws(() => run({ ...reset, code }), fails(400))
  run({ ...reset, code: result.data.codes[0] })
  assert.equal(run({ ...login, password: replacement }).data.challenge, true)
  assert.throws(() => run({ ...login, password: replacement, code: result.data.codes[0] }), fails(400))
  const next = URI.parse(begin.data.uri).generate({ timestamp: time + 30000 })
  assert.ok(run({ ...login, password: replacement, code: next }, '', time + 30000).cookie.value)
})
test('A password change revokes all devices and single-device logout preserves others', (t) => {
  const { register, api, db, run } = fixture(t)
  const sid = register(),
    other = run(login).cookie.value
  run({ action: 'logout' }, other)
  assert.throws(() => api.session(other, db, time), fails(401))
  const third = run(login).cookie.value
  run({ action: 'password', current: password, password: crypto.randomUUID() }, sid)
  for (const v of [sid, third]) assert.throws(() => api.session(v, db, time), fails(401))
})
test('Login throttling persists between instances and releases at the window boundary', (t) => {
  const { api, env } = fixture(t)
  for (let i = 0; i < 10; i++) api.limit('test', login, time)
  const restarted = new Accounts(api.sql, env)
  assert.throws(() => restarted.limit('new ip', login, time + 1000), fails(429))
  restarted.limit('test', login, time + 300000)
})
