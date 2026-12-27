import {
  randomBytes,
  scryptSync,
  createHash,
  timingSafeEqual,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto'
import { Buffer } from 'node:buffer'
import { Secret, TOTP } from 'otpauth'
import { tr, by } from './engine.mjs'

const min = 60000,
  hour = 60 * min,
  day = 24 * hour
const token = () => randomBytes(32).toString('base64url')
const digest = (s) => createHash('sha256').update(s).digest('hex')
const equal = (a, b) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)))
const wrong = 'Check your email and password.|E-Mail-Adresse und Passwort prüfen.'
const expired =
  'This link is invalid or expired. Request a new one.|Link ungültig oder abgelaufen. Neuen Link anfordern.'
const invalidCode =
  'Use a new authenticator code or an unused recovery code.|Neuen App-Code oder unbenutzten Wiederherstellungscode eingeben.'
export class AccountError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
function requireThat(ok, message = 'Check your entries.|Eingaben prüfen.', status = 400) {
  if (!ok) throw new AccountError(status, message)
}
const str = (x) => (typeof x === 'string' ? x : '')
const emailOf = (v) => str(v).trim().toLowerCase()
function validEmail(v) {
  requireThat(
    v.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v),
    'Enter a valid email address.|Gültige E-Mail-Adresse eingeben.',
  )
}
function hashPassword(p, salt) {
  return scryptSync(p, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }).toString('hex')
}
function newPassword(v) {
  const p = str(v)
  requireThat(
    p.length >= 15 && p.length <= 256 && p.trim().length > 0,
    'Choose a password with 15–256 characters.|Passwort mit 15–256 Zeichen wählen.',
  )
  const salt = token()
  return salt + ':' + hashPassword(p, salt)
}
function verifyPassword(user, value) {
  const [salt, expected] = (user?.password || 'unused-salt:unused').split(':')
  const actual = hashPassword(str(value).slice(0, 256), salt)
  requireThat(equal(expected, actual) && user?.enabled && str(value).length <= 256, wrong, 401)
}
function keyFor(env) {
  requireThat(
    str(env.MFA_KEY).length >= 32,
    'Configure the MFA_KEY Worker secret first.|Zuerst das Worker-Secret MFA_KEY konfigurieren.',
    503,
  )
  return createHash('sha256').update(env.MFA_KEY).digest()
}
function seal(env, id, value) {
  const iv = randomBytes(12),
    c = createCipheriv('aes-256-gcm', keyFor(env), iv)
  c.setAAD(Buffer.from(id))
  return Buffer.concat([iv, c.update(value, 'utf8'), c.final(), c.getAuthTag()]).toString('base64url')
}
function unseal(env, id, value) {
  const buf = Buffer.from(value, 'base64url')
  const c = createDecipheriv('aes-256-gcm', keyFor(env), buf.subarray(0, 12))
  c.setAAD(Buffer.from(id))
  c.setAuthTag(buf.subarray(-16))
  return Buffer.concat([c.update(buf.subarray(12, -16)), c.final()]).toString()
}
const otp = (email, secret) =>
  new TOTP({
    issuer: 'BookingFlow',
    label: email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secret),
  })
function otpStep(email, secret, code, now) {
  requireThat(/^\d{6}$/.test(code), invalidCode)
  const delta = otp(email, secret).validate({ token: code, window: 1, timestamp: now })
  requireThat(delta !== null, invalidCode)
  return Math.floor(now / 30000) + delta
}
export const mailEnabled = (env) =>
  Boolean(env.RESEND_API_KEY && env.MAIL_FROM && /^https:\/\/[a-z\d.-]+$/i.test(env.PUBLIC_ORIGIN))
export const schema = [
  'CREATE TABLE IF NOT EXISTS bf_users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,role TEXT NOT NULL,staff TEXT UNIQUE,password TEXT,enabled INTEGER NOT NULL DEFAULT 1,mfa TEXT,step INTEGER NOT NULL DEFAULT -1)',
  "CREATE UNIQUE INDEX IF NOT EXISTS bf_owner ON bf_users(role) WHERE role='owner'",
  'CREATE TABLE IF NOT EXISTS bf_sessions(id TEXT PRIMARY KEY,uid TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,pending TEXT,until_ms INTEGER)',
  'CREATE TABLE IF NOT EXISTS bf_links(id TEXT PRIMARY KEY,uid TEXT NOT NULL,kind TEXT NOT NULL,expires INTEGER NOT NULL,UNIQUE(uid,kind))',
  'CREATE TABLE IF NOT EXISTS bf_codes(id TEXT PRIMARY KEY,uid TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS bf_limits(k TEXT PRIMARY KEY,n INTEGER NOT NULL,expires INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS bf_limits_expiry ON bf_limits(expires)',
]
export const accountInfo = (u) => ({ id: u.id, email: u.email, role: u.role, staff: u.staff, mfa: !!u.mfa })
export function staffScope(u, q, db) {
  if (u.role === 'owner') return
  const id = u.staff
  const ok =
    q.action === 'dashboard' ||
    (['book', 'block'].includes(q.action) && q.x?.staff === id) ||
    (q.action === 'unblock' && by(db.blocks, q.id)?.staff === id) ||
    (['cancel', 'status', 'move'].includes(q.action) &&
      by(db.bookings, q.id)?.staff === id &&
      (q.action !== 'move' || q.x?.staff === id))
  requireThat(ok, 'This action is restricted.|Für diese Aktion fehlt die Berechtigung.', 403)
}
export function scoped(db, user) {
  const account = accountInfo(user)
  if (user.role === 'owner') return { ...db, account }
  const id = user.staff
  return {
    rev: db.rev,
    config: db.config,
    account,
    staff: db.staff.filter((p) => p.id === id),
    services: db.services
      .filter((s) => !s.staff.length || s.staff.includes(id))
      .map((s) => ({ ...s, staff: s.staff.filter((x) => x === id) })),
    blocks: db.blocks.filter((b) => b.staff === id),
    bookings: db.bookings.filter((b) => b.staff === id).map(({ token, paid, ...b }) => b),
  }
}
// All credential reads and writes run synchronously inside one CalendarStore transaction.
// Network operations happen after commit. Only digests of bearer tokens are persisted.
export class Accounts {
  constructor(sql, env) {
    this.sql = sql
    this.env = env
    for (const stmt of schema) sql.exec(stmt)
  }
  one(query, ...args) {
    return this.sql.exec(query, ...args).toArray()[0]
  }
  limit(ip, q, now) {
    // Keep failed authentication attempts even if the operation itself rolls back.
    const a = q.action,
      slow = ['login', 'register', 'accept', 'reset', 'password', 'begin', 'disable', 'confirm'].includes(a)
    this.sql.exec('DELETE FROM bf_limits WHERE expires<=?', now)
    const bucket = (k, max, window) => {
      const row = this.one(
        'INSERT INTO bf_limits VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n',
        digest(k),
        now + window,
      )
      requireThat(
        row.n <= max,
        'Too many attempts. Please wait before trying again.|Zu viele Versuche. Bitte später erneut versuchen.',
        429,
      )
    }
    bucket('auth:' + ip, 100, min)
    if (slow) bucket('verify:' + ip, 25, 5 * min)
    if (a === 'login') bucket('login:' + emailOf(q.email), 10, 5 * min)
    if (a === 'forgot') {
      bucket('mail:' + ip, 8, 15 * min)
      bucket('recipient:' + emailOf(q.email), 3, 15 * min)
    }
    if (a === 'invite') bucket('invite:' + ip, 20, 15 * min)
    if (a === 'register') bucket('setup:' + ip, 6, 15 * min)
  }
  session(raw, db, now) {
    const u = this.one(
      'SELECT u.*,s.id AS sid,s.expires,s.pending,s.until_ms FROM bf_sessions s JOIN bf_users u ON u.id=s.uid WHERE s.id=? AND s.expires>? AND u.enabled=1',
      digest(raw),
      now,
    )
    requireThat(
      u && (u.role === 'owner' || by(db.staff, u.staff)?.active),
      'Please sign in again.|Bitte erneut anmelden.',
      401,
    )
    return u
  }
  revoke(id) {
    this.sql.exec('DELETE FROM bf_sessions WHERE uid=?', id)
    this.sql.exec('DELETE FROM bf_links WHERE uid=?', id)
  }
  issue(uid, remember, now) {
    const value = token(),
      life = remember ? 30 * day : 12 * hour
    this.sql.exec(
      'INSERT INTO bf_sessions(id,uid,created,expires) VALUES (?,?,?,?)',
      digest(value),
      uid,
      now,
      now + life,
    )
    this.sql.exec(
      'DELETE FROM bf_sessions WHERE id IN (SELECT id FROM bf_sessions WHERE uid=? ORDER BY created DESC,rowid DESC LIMIT -1 OFFSET 10)',
      uid,
    )
    return { data: { ok: true }, cookie: { value, seconds: remember ? life / 1000 : null } }
  }
  second(u, input, now) {
    if (!u.mfa) return
    const code = str(input).replace(/[\s-]/g, '').toUpperCase()
    if (/^[A-F0-9]{16}$/.test(code)) {
      const deleted = this.one(
        'DELETE FROM bf_codes WHERE uid=? AND id=? RETURNING uid',
        u.id,
        digest(code),
      )
      requireThat(deleted, invalidCode)
      return
    }
    const step = otpStep(u.email, unseal(this.env, u.id, u.mfa), code, now)
    requireThat(step > u.step, invalidCode)
    this.sql.exec('UPDATE bf_users SET step=? WHERE id=?', step, u.id)
  }
  link(user, kind, lang, now) {
    const value = token(),
      invite = kind === 'invite',
      t = (s) => tr(s, lang)
    this.sql.exec(
      'INSERT OR REPLACE INTO bf_links VALUES (?,?,?,?)',
      digest(value),
      user.id,
      kind,
      now + (invite ? 2 * day : 30 * min),
    )
    const path = (lang === 'de' ? '/de/' : '/') + 'admin/#' + kind + '=' + value
    const subject = invite
      ? t('Your BookingFlow invitation|Ihre BookingFlow-Einladung')
      : t('Reset your BookingFlow password|BookingFlow-Passwort zurücksetzen')
    const note = invite
      ? t(
          'Create your staff account within 48 hours.|Teambenutzerkonto innerhalb von 48 Stunden einrichten.',
        )
      : t(
          'This link expires in 30 minutes. Ignore this message if you did not request it.|Dieser Link gilt 30 Minuten. Falls Sie ihn nicht angefordert haben, ignorieren Sie diese Nachricht.',
        )
    return {
      path,
      mail: {
        to: [user.email],
        subject,
        text: subject + '\n\n' + note + '\n\n' + this.env.PUBLIC_ORIGIN + path,
      },
    }
  }
  run(q, raw, db, now = Date.now()) {
    const { action: a } = q,
      email = emailOf(q.email),
      env = this.env
    const done = { data: { ok: true } },
      clear = { ...done, cookie: { value: '', seconds: 0 } }
    const owner = this.one("SELECT id FROM bf_users WHERE role='owner'")
    const setup = env.OWNER_SETUP_KEY
    this.sql.exec('DELETE FROM bf_links WHERE expires<=?', now)
    this.sql.exec('DELETE FROM bf_sessions WHERE expires<=?', now)
    this.sql.exec('UPDATE bf_sessions SET pending=NULL,until_ms=NULL WHERE until_ms<=?', now)
    if (a === 'state')
      return {
        data: {
          registered: !!owner,
          ready: !!owner || str(setup).length >= 32,
          emailEnabled: mailEnabled(env),
        },
      }
    if (a === 'register') {
      requireThat(
        !owner && str(setup).length >= 32 && equal(str(q.setup), setup),
        'Owner setup is closed or the setup key is invalid.|Einrichtung geschlossen oder Einrichtungsschlüssel ungültig.',
        403,
      )
      validEmail(email)
      const uid = crypto.randomUUID()
      this.sql.exec(
        "INSERT INTO bf_users(id,email,role,password) VALUES(?,?,'owner',?)",
        uid,
        email,
        newPassword(q.password),
      )
      return this.issue(uid, q.remember === true, now)
    }
    if (a === 'login') {
      const u = this.one('SELECT * FROM bf_users WHERE email=?', email)
      verifyPassword(u, q.password)
      requireThat(u.role === 'owner' || by(db.staff, u.staff)?.active, wrong, 401)
      if (u.mfa && !q.code) return { data: { challenge: true } }
      this.second(u, q.code, now)
      return this.issue(u.id, q.remember === true, now)
    }
    if (a === 'logout') {
      this.sql.exec('DELETE FROM bf_sessions WHERE id=?', digest(raw))
      return clear
    }
    if (a === 'forgot') {
      requireThat(
        mailEnabled(env),
        'Email recovery is not configured. Contact the business.|E-Mail-Wiederherstellung nicht eingerichtet. Betrieb kontaktieren.',
        503,
      )
      validEmail(email)
      const u = this.one(
        'SELECT * FROM bf_users WHERE email=? AND password IS NOT NULL AND enabled=1',
        email,
      )
      if (!u || (u.role === 'staff' && !by(db.staff, u.staff)?.active)) return done
      return { ...done, mail: this.link(u, 'reset', q.lang, now).mail }
    }
    if (a === 'reset' || a === 'accept') {
      const kind = a === 'reset' ? 'reset' : 'invite'
      const u = this.one(
        'SELECT u.* FROM bf_users u JOIN bf_links l ON l.uid=u.id WHERE l.id=? AND l.kind=? AND l.expires>? AND u.enabled=1',
        digest(str(q.token)),
        kind,
        now,
      )
      requireThat(
        u && (kind === 'reset') === !!u.password && (u.role === 'owner' || by(db.staff, u.staff)?.active),
        expired,
      )
      if (kind === 'invite')
        requireThat(u.email === email, 'Use the invited email address.|Die eingeladene Adresse verwenden.')
      if (u.mfa && !q.code) return { data: { challenge: true } }
      this.second(u, q.code, now)
      this.sql.exec('UPDATE bf_users SET password=? WHERE id=?', newPassword(q.password), u.id)
      this.revoke(u.id)
      return done
    }
    const me = this.session(raw, db, now)
    if (a === 'account') {
      const data = {
        account: accountInfo(me),
        mfaReady: str(env.MFA_KEY).length >= 32,
        emailEnabled: mailEnabled(env),
        expires: me.expires,
        sessions: this.one('SELECT COUNT(*) AS n FROM bf_sessions WHERE uid=?', me.id).n,
        codes: this.one('SELECT COUNT(*) AS n FROM bf_codes WHERE uid=?', me.id).n,
      }
      if (me.role === 'owner')
        data.members = this.sql
          .exec(
            "SELECT id,email,staff,enabled,password IS NOT NULL AS registered,mfa IS NOT NULL AS mfa FROM bf_users WHERE role='staff'",
          )
          .toArray()
      return { data }
    }
    if (a === 'logoutAll') {
      this.revoke(me.id)
      return clear
    }
    if (['invite', 'suspend', 'resume', 'withdraw'].includes(a)) {
      requireThat(me.role === 'owner', 'Owner access required.|Nur für Inhaber.', 403)
      const p = by(db.staff, q.staff)
      requireThat(p, 'Choose a team member.|Teammitglied wählen.')
      const user = this.one('SELECT * FROM bf_users WHERE staff=?', p.id)
      if (a === 'withdraw') {
        requireThat(user && !user.password)
        this.revoke(user.id)
        this.sql.exec('DELETE FROM bf_users WHERE id=?', user.id)
        return done
      }
      if (a === 'invite') {
        validEmail(email)
        requireThat(
          p.active &&
            !user?.password &&
            !this.one('SELECT id FROM bf_users WHERE email=? AND id<>?', email, user?.id || ''),
          'Choose an active person and an unused email.|Aktive Person und unbenutzte Adresse wählen.',
        )
        const uid = user?.id || crypto.randomUUID()
        this.revoke(uid)
        this.sql.exec(
          "INSERT INTO bf_users(id,email,role,staff) VALUES(?,?,'staff',?) ON CONFLICT(id) DO UPDATE SET email=excluded.email",
          uid,
          email,
          p.id,
        )
        const { path, mail } = this.link({ email, id: uid }, 'invite', q.lang, now)
        return { data: { path }, mail: mailEnabled(env) ? mail : null }
      }
      requireThat(user?.password && (a !== 'resume' || p.active))
      this.revoke(user.id)
      this.sql.exec('UPDATE bf_users SET enabled=? WHERE id=?', a === 'resume' ? 1 : 0, user.id)
      return done
    }
    if (a === 'confirm') {
      requireThat(
        !me.mfa && me.pending && me.until_ms > now,
        'Start two-factor setup again.|Zwei-Faktor-Einrichtung erneut starten.',
      )
      const step = otpStep(me.email, unseal(env, me.id, me.pending), str(q.code).trim(), now)
      const codes = Array.from({ length: 8 }, () => randomBytes(8).toString('hex').toUpperCase())
      this.sql.exec('UPDATE bf_users SET mfa=?,step=? WHERE id=?', me.pending, step, me.id)
      this.sql.exec('DELETE FROM bf_codes WHERE uid=?', me.id)
      for (const code of codes) this.sql.exec('INSERT INTO bf_codes VALUES(?,?)', digest(code), me.id)
      this.revoke(me.id)
      return { data: { codes }, cookie: clear.cookie }
    }
    requireThat(['begin', 'disable', 'password'].includes(a))
    verifyPassword(me, q.current)
    if (a === 'begin') {
      requireThat(!me.mfa)
      const secret = new Secret({ size: 20 }).base32
      this.sql.exec(
        'UPDATE bf_sessions SET pending=?,until_ms=? WHERE id=?',
        seal(env, me.id, secret),
        now + 10 * min,
        me.sid,
      )
      return { data: { secret, uri: otp(me.email, secret).toString() } }
    }
    this.second(me, q.code, now)
    if (a === 'disable') {
      requireThat(me.mfa)
      this.sql.exec('UPDATE bf_users SET mfa=NULL,step=-1 WHERE id=?', me.id)
      this.sql.exec('DELETE FROM bf_codes WHERE uid=?', me.id)
    } else this.sql.exec('UPDATE bf_users SET password=? WHERE id=?', newPassword(q.password), me.id)
    this.revoke(me.id)
    return clear
  }
}
