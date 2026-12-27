import { DurableObject } from 'cloudflare:workers'
import { blank, mutate, query, reads, eventTime, by, tr, at, states } from './engine.mjs'
import { Accounts, AccountError, mailEnabled as enabled, staffScope, scoped } from './accounts.mjs'

const response = (data, status = 200, cookie = null, local = false) => {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  })
  if (cookie)
    headers.set(
      'Set-Cookie',
      (local ? 'bf_dev=' : '__Host-bf=') +
        cookie.value +
        '; Path=/; HttpOnly; SameSite=Strict' +
        (local ? '' : '; Secure') +
        (cookie.seconds == null ? '' : '; Max-Age=' + cookie.seconds),
    )
  return Response.json(data, { status, headers })
}
const error = (message, status = 400) => response({ error: message }, status)
const invalid = 'Request failed. Check your entries.|Anfrage fehlgeschlagen. Eingaben prüfen.'
const unauthorized = 'Please sign in again.|Bitte erneut anmelden.'
export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    const route = url.pathname.slice(5)
    if (!['auth', 'calendar', 'desk'].includes(route)) return error('Not found', 404)
    if (req.method !== 'POST' || req.headers.get('content-type') !== 'application/json')
      return error('JSON POST only', 405)
    const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    if (!local && url.protocol !== 'https:') return error('HTTPS required', 403)
    if ((route !== 'calendar' || req.headers.has('origin')) && req.headers.get('origin') !== url.origin)
      return error('Origin', 403)
    if (route !== 'calendar' && !local && url.origin !== env.PUBLIC_ORIGIN)
      return error('Open the configured BookingFlow domain.|Konfigurierte BookingFlow-Domain öffnen.', 403)
    if (req.headers.has('authorization')) return error(unauthorized, 401)
    const length = Number(req.headers.get('content-length'))
    if (!length || length > 16384) return error('Request size', 413)
    let payload
    try {
      payload = await req.json()
      if (!payload || typeof payload.action !== 'string') throw Error()
    } catch {
      return error(invalid)
    }
    if (
      route === 'calendar' &&
      !['catalog', 'lookup', 'slots', 'book', 'cancel', 'move'].includes(payload.action)
    )
      return error(unauthorized, 401)
    const raw =
      (req.headers.get('cookie') || '')
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith(local ? 'bf_dev=' : '__Host-bf='))
        ?.split('=')[1] || ''
    const stub = env.CALENDAR.get(env.CALENDAR.idFromName('main'))
    try {
      const result = await stub.handle(payload, route, req.headers.get('CF-Connecting-IP') || 'local', raw)
      return response(result.data, result.status, result.cookie, local)
    } catch {
      return error('Calendar unavailable. Please reload.|Kalender nicht verfügbar. Bitte neu laden.', 503)
    }
  },
}

async function sendAccountMail(env, mail) {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({ from: env.MAIL_FROM, ...mail }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) console.warn('BookingFlow account email rejected', res.status)
    return res.ok
  } catch {
    console.warn('BookingFlow account email unavailable')
    return false
  }
}

export class CalendarStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.storage = ctx.storage
    this.sql = ctx.storage.sql
    this.rate = new Map()
    this.accounts = new Accounts(this.sql, env)
    this.sql.exec('CREATE TABLE IF NOT EXISTS setup (id INTEGER PRIMARY KEY, body TEXT NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS appointments (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS mail (id TEXT PRIMARY KEY, booking TEXT, kind TEXT, due INTEGER, tries INTEGER DEFAULT 0)',
    )
  }
  metadata() {
    const base = this.sql.exec('SELECT body FROM setup WHERE id=1').toArray()[0]
    if (!base) return blank()
    return JSON.parse(base.body)
  }
  load() {
    const db = this.metadata()
    db.bookings = this.sql
      .exec('SELECT body FROM appointments')
      .toArray()
      .map((r) => JSON.parse(r.body))
    return db
  }
  limit(ip, read) {
    const bucket = Math.floor(Date.now() / 60000),
      k = ip + ':' + read
    if (this.rate.size > 3000)
      for (const [id, b] of this.rate) if (b.bucket !== bucket) this.rate.delete(id)
    const prev = this.rate.get(k),
      count = prev?.bucket === bucket ? prev.count + 1 : 1
    this.rate.set(k, { count, bucket })
    return count <= (read ? 120 : 12)
  }
  auth(q, ip, raw) {
    try {
      const now = Date.now()
      this.accounts.limit(ip, q, now)
      const result = this.storage.transactionSync(() => this.accounts.run(q, raw, this.metadata(), now))
      if (result.mail) {
        const delivery = sendAccountMail(this.env, result.mail)
        if (q.action === 'invite')
          return delivery.then((sent) => ({ data: { ...result.data, sent }, status: 200 }))
        this.ctx.waitUntil(delivery)
      }
      return { data: result.data, cookie: result.cookie, status: 200 }
    } catch (e) {
      if (e instanceof AccountError) return { status: e.status, data: { error: e.message } }
      return {
        status: 503,
        data: {
          error:
            'Account service unavailable. Check the Worker configuration.|Kontodienst nicht verfügbar. Worker-Einstellungen prüfen.',
        },
      }
    }
  }
  async handle(q, route, ip, raw) {
    if (route === 'auth') return this.auth(q, ip, raw)
    const admin = route === 'desk'
    let user
    const read = reads.includes(q.action)
    if (!admin && !this.limit(ip, read))
      return {
        status: 429,
        data: {
          error:
            'Too many requests. Retry in a minute.|Zu viele Anfragen. In einer Minute erneut versuchen.',
        },
      }
    const email = enabled(this.env)
    let result,
      db,
      changed = false
    // A single SQLite transaction rechecks availability and writes the winning reservation.
    try {
      this.storage.transactionSync(() => {
        if (admin) user = this.accounts.session(raw, this.metadata(), Date.now())
        db = this.load()
        if (admin) staffScope(user, q, db)
        if (read) {
          result = query(db, q, admin)
          return
        }
        const { item, output, notify } = mutate(db, q, admin)
        if (q.action === 'staff' && !item.active) {
          const account = this.accounts.one('SELECT id FROM bf_users WHERE staff=?', item.id)
          if (account) this.accounts.revoke(account.id)
        }
        const { bookings, ...metadata } = db
        this.sql.exec('INSERT OR REPLACE INTO setup VALUES (1, ?)', JSON.stringify(metadata))
        if (q.action === 'erase') {
          this.sql.exec('DELETE FROM appointments WHERE id=?', item.id)
          this.sql.exec('DELETE FROM mail WHERE booking=?', item.id)
        } else if (item?.token) {
          this.sql.exec('INSERT OR REPLACE INTO appointments VALUES (?, ?)', item.id, JSON.stringify(item))
          if (notify || q.action === 'status') {
            this.sql.exec('DELETE FROM mail WHERE booking=?', item.id)
            if (email && notify) {
              const put = (kind, due) =>
                this.sql.exec(
                  'INSERT INTO mail(id,booking,kind,due) VALUES(?,?,?,?)',
                  crypto.randomUUID(),
                  item.id,
                  kind,
                  due,
                )
              put(notify, Date.now())
              const reminder = eventTime(db.config.zone, item) - 86400000
              if (item.status === 'confirmed' && reminder > Date.now()) put('reminder', reminder)
              changed = true
            }
          }
        }
        result = output
      })
    } catch (e) {
      if (e instanceof AccountError) return { status: e.status, data: { error: e.message } }
      const message = e.message.includes('|') ? e.message : invalid
      return {
        status: message.includes('unavailable') || message.includes('Schedule changed') ? 409 : 400,
        data: { error: message },
      }
    }
    if (changed) await this.schedule()
    if (admin) {
      result = scoped(result, user)
    }
    if (user?.role === 'owner') {
      result = {
        ...result,
        mailFailures: this.sql.exec('SELECT count(*) AS n FROM mail WHERE tries>=5').one().n,
      }
    }
    return {
      status: 200,
      data: { ...(!Array.isArray(result) ? result : { values: result }), emailEnabled: email },
    }
  }
  async schedule() {
    const due = this.sql.exec('SELECT MIN(due) AS due FROM mail WHERE tries<5').one().due
    if (due) await this.storage.setAlarm(Math.max(Date.now() + 500, due))
  }
  async alarm() {
    const jobs = this.sql
      .exec('SELECT * FROM mail WHERE due<=? AND tries<5 ORDER BY due LIMIT 8', Date.now())
      .toArray()
    for (const job of jobs) {
      const db = this.load(),
        b = by(db.bookings, job.booking),
        c = db.config
      if (!b || !this.sql.exec('SELECT 1 FROM mail WHERE id=?', job.id).toArray().length) continue
      if (job.kind === 'reminder' && (b.status !== 'confirmed' || eventTime(c.zone, b) <= Date.now())) {
        this.sql.exec('DELETE FROM mail WHERE id=?', job.id)
        continue
      }
      try {
        const t = (s) => tr(s, b.lang)
        const subject =
          (job.kind === 'reminder' ? t('Appointment reminder|Terminerinnerung') : t(states[b.status])) +
          ' · ' +
          c.name
        const link = this.env.PUBLIC_ORIGIN + (b.lang === 'de' ? '/de/' : '/') + '#manage=' + b.token
        const body = [
          subject,
          b.serviceName + ' · ' + b.staffName,
          b.date + ' ' + at(b.start) + ' (' + c.zone + ')',
          c.address,
          c.contact,
          b.status === 'cancelled' ? '' : t('Manage booking|Termin verwalten') + '\n' + link,
        ]
          .filter(Boolean)
          .join('\n\n')
        if (!enabled(this.env)) throw Error()
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + this.env.RESEND_API_KEY,
            'Content-Type': 'application/json',
            'Idempotency-Key': job.id,
          },
          body: JSON.stringify({ from: this.env.MAIL_FROM, to: [b.email], subject, text: body }),
          signal: AbortSignal.timeout(8000),
        })
        if (!res.ok) throw Error()
        this.sql.exec('DELETE FROM mail WHERE id=?', job.id)
      } catch {
        this.sql.exec(
          'UPDATE mail SET tries=tries+1,due=? WHERE id=?',
          Date.now() + 60000 * 2 ** job.tries,
          job.id,
        )
      }
    }
    await this.schedule()
  }
}
