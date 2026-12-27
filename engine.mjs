export const tr = (s, l = 'en') => String(s).split('|')[l === 'de' ? 1 : 0] || String(s).split('|')[0]
export const states = {
  pending: 'Pending|Angefragt',
  confirmed: 'Confirmed|Bestätigt',
  completed: 'Completed|Abgeschlossen',
  cancelled: 'Cancelled|Storniert',
  absent: 'No-show|Nicht erschienen',
}
export const active = (b) => ['pending', 'confirmed'].includes(b.status)
export const uid = () => crypto.randomUUID()
export const pad = (n) => String(n).padStart(2, '0')
export const at = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60)
export const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
export const shift = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10)
export const weekday = (d) => (new Date(d).getUTCDay() + 6) % 7
export const week = (d) => shift(d, -weekday(d))
export const dates = (d, n) => Array.from({ length: n }, (_, i) => shift(d, i))
export const month = (d, n = 0) =>
  new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 10)
export const by = (a, id) => a.find((x) => x.id === id)
export function ensure(ok, m = 'Please check your entries.|Bitte Eingaben prüfen.') {
  if (!ok) throw new Error(m)
}
export function validDay(d) {
  return (
    typeof d === 'string' &&
    /^20\d\d-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    shift(d, 0) === d
  )
}
const formatters = new Map()
export function local(zone, time = Date.now()) {
  if (!formatters.has(zone))
    formatters.set(
      zone,
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }),
    )
  const p = Object.fromEntries(
    formatters
      .get(zone)
      .formatToParts(new Date(time))
      .map((o) => [o.type, o.value]),
  )
  return { date: p.year + '-' + p.month + '-' + p.day, m: +p.hour * 60 + Number(p.minute) }
}
function offset(zone, instant) {
  const p = local(zone, instant)
  return Date.parse(p.date) + p.m * 60000 - instant
}
// Skip gaps and repeated wall-clock times. Exclude appointments spanning a clock change.
export function clock(zone, date) {
  const noon = Date.parse(date) + 43200000,
    offsets = [...new Set([-1, 0, 1].map((n) => offset(zone, noon + n * 86400000)))]
  return (m) => {
    const utc = Date.parse(date) + m * 60000
    const candidates = offsets
      .map((o) => utc - o)
      .filter((t) => offsets.length === 1 || offset(zone, t) === utc - t)
    return candidates.length === 1 ? candidates[0] : NaN
  }
}
export function eventTime(zone, b) {
  return clock(zone, b.date)(b.start)
}
export const newHours = () => Array.from({ length: 7 }, (_, i) => (i < 5 ? [540, 1080] : null))
export const blank = () => ({
  version: 1,
  rev: 0,
  config: {
    name: 'My business',
    address: '',
    contact: '',
    intro: '',
    zone: 'Europe/Berlin',
    currency: 'EUR',
    step: 30,
    notice: 2,
    horizon: 60,
    cutoff: 12,
    auto: true,
    published: false,
  },
  staff: [],
  services: [],
  bookings: [],
  blocks: [],
})
export const busy = (a, b) => a.start < b.end && a.end > b.start
export const occupied = (b) => ({ start: b.start, end: b.start + b.duration + b.buffer })
export const belongs = (s, p) => s.active && p.active && (!s.staff.length || s.staff.includes(p.id))
export const slots = (db, query, now = Date.now(), admin = false, ignore = null) => {
  const { date, service, staff } = query,
    c = db.config,
    s = by(db.services, service),
    p = by(db.staff, staff)
  ensure(
    validDay(date) && s && p,
    'Choose a date, service and team member.|Datum, Leistung und Person wählen.',
  )
  const today = local(c.zone, now).date
  if (!belongs(s, p) || (!admin && (!c.published || date < today || date > shift(today, c.horizon))))
    return []
  const hours = p.hours[weekday(date)]
  if (!hours) return []
  const conflicts = [
    ...db.bookings
      .filter((b) => b.staff === staff && b.date === date && b.status !== 'cancelled' && b.id !== ignore)
      .map(occupied),
    ...db.blocks.filter((b) => b.staff === staff && date >= b.from && date <= b.to),
  ]
  const result = [],
    time = clock(c.zone, date)
  for (let start = hours[0]; start + s.duration + s.buffer <= hours[1]; start += c.step) {
    const end = start + s.duration + s.buffer,
      t = time(start)
    if (
      !Number.isFinite(t) ||
      time(end) - t !== (end - start) * 60000 ||
      (!admin && t < now + c.notice * 3600000)
    )
      continue
    if (!conflicts.some((b) => busy(b, { start, end }))) result.push(start)
  }
  return result
}
const str = (v, n, req = false) =>
  typeof v === 'string' &&
  v.trim().length <= n &&
  v.length <= n &&
  (!req || !!v.trim()) &&
  !/[\x00-\x1f]/.test(v)
const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
const text = (x, n, req = false) => {
  ensure(str(x, n, req), 'Check required fields and text lengths.|Pflichtfelder und Textlängen prüfen.')
  return x.trim()
}
const email = (v) => str(v, 180, true) && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v)
const timePair = (s, e) => integer(s, 0, 1439) && integer(e, s + 1, 1440)
export function config(value, db) {
  const { name, address, contact, intro, zone, currency, step, notice, horizon, cutoff, auto, published } =
    value
  ensure(
    str(zone, 55, true) &&
      Intl.supportedValuesOf('timeZone').concat('UTC', 'Europe/Kyiv', 'Asia/Kolkata').includes(zone),
    'Choose a valid time zone.|Gültige Zeitzone wählen.',
  )
  ensure(
    [
      'EUR',
      'USD',
      'GBP',
      'PLN',
      'TRY',
      'AZN',
      'CHF',
      'CAD',
      'AUD',
      'INR',
      'SEK',
      'DKK',
      'NOK',
      'AED',
    ].includes(currency) &&
      [10, 15, 20, 30, 60].includes(step) &&
      integer(notice, 0, 720) &&
      integer(horizon, 1, 365) &&
      integer(cutoff, 0, 720) &&
      typeof auto === 'boolean' &&
      typeof published === 'boolean',
  )
  if (db.bookings.length)
    ensure(
      zone === db.config.zone && currency === db.config.currency,
      'Time zone and currency are locked after the first booking.|Nach erster Buchung sind Zeitzone und Währung fest.',
    )
  if (published)
    ensure(
      db.services.some((s) => db.staff.some((p) => belongs(s, p))),
      'Add an active service and team member first.|Zuerst Leistung und Teammitglied aktivieren.',
    )
  return {
    name: text(name, 90, true),
    address: text(address, 160),
    contact: text(contact, 120),
    intro: text(intro, 350),
    zone,
    currency,
    step,
    notice,
    horizon,
    cutoff,
    auto,
    published,
  }
}
function member(x, id) {
  ensure(
    Array.isArray(x.hours) &&
      x.hours.length === 7 &&
      x.hours.every((r) => r === null || (Array.isArray(r) && r.length === 2 && timePair(...r))) &&
      integer(x.color, 0, 5) &&
      typeof x.active === 'boolean',
    'Check working days, start and end times.|Arbeitstage und Zeiten prüfen.',
  )
  return {
    id,
    name: text(x.name, 64, true),
    role: text(x.role, 64),
    hours: x.hours,
    color: x.color,
    active: x.active,
  }
}
function service(x, id, db) {
  ensure(
    integer(x.duration, 5, 720) &&
      integer(x.buffer, 0, 180) &&
      integer(x.price, 0, 99999999) &&
      typeof x.active === 'boolean' &&
      Array.isArray(x.staff) &&
      x.staff.every((k) => by(db.staff, k)),
    'Check duration, buffer, staff and price.|Dauer, Puffer, Team und Preis prüfen.',
  )
  return {
    id,
    name: text(x.name, 68, true),
    description: text(x.description, 260),
    duration: x.duration,
    buffer: x.buffer,
    price: x.price,
    active: x.active,
    staff: [...new Set(x.staff)],
  }
}
const publicRecord = ({
  id,
  name,
  email,
  phone,
  service,
  staff,
  serviceName,
  staffName,
  date,
  start,
  duration,
  status,
  price,
}) => ({
  id,
  name,
  email,
  phone,
  service,
  staff,
  serviceName,
  staffName,
  date,
  start,
  duration,
  status,
  price,
})
export function catalog(db) {
  const staff = db.staff
    .filter((p) => p.active)
    .map(({ id, name, role, color }) => ({ id, name, role, color }))
  return {
    config: db.config,
    services: db.services.filter((s) => staff.some((p) => belongs(s, { ...p, active: true }))),
    staff,
  }
}
export const canChange = (c, b, now = Date.now()) =>
  active(b) && eventTime(c.zone, b) > now + c.cutoff * 3600000
function access(db, token) {
  const b = db.bookings.find((x) => x.token === token && token)
  ensure(b, 'Booking link is invalid.|Buchungslink ist ungültig.')
  return b
}
export function query(db, q, admin = false, now = Date.now()) {
  const { action } = q
  if (action === 'dashboard') {
    ensure(admin, 'Sign in required.|Anmeldung erforderlich.')
    return db
  }
  if (action === 'catalog') return catalog(db)
  if (action === 'lookup') {
    const b = access(db, q.token)
    return { booking: publicRecord(b), change: canChange(db.config, b, now) }
  }
  if (action === 'slots') {
    const b = q.token ? access(db, q.token) : admin ? by(db.bookings, q.id) : null
    if (q.token) ensure(canChange(db.config, b, now) && b.service === q.service && b.staff === q.staff)
    return slots(
      b
        ? {
            ...db,
            services: db.services.map((s) =>
              s.id === b.service ? { ...s, duration: b.duration, buffer: b.buffer } : s,
            ),
          }
        : db,
      q,
      now,
      admin,
      b?.id,
    )
  }
  throw Error('Unknown action')
}
export const reads = ['catalog', 'slots', 'lookup', 'dashboard']
const unavailable =
  'That time is unavailable. Choose a different slot.|Termin nicht verfügbar. Andere Uhrzeit wählen.'
export function mutate(db, q, admin = false, now = Date.now()) {
  const { action, x = {} } = q,
    c = db.config
  let notify = null,
    item = null
  if (!admin)
    ensure(['book', 'cancel', 'move'].includes(action), 'Sign in required.|Anmeldung erforderlich.')
  if (admin)
    ensure(
      q.rev === db.rev,
      'Schedule changed. Refresh and retry.|Kalender geändert. Aktualisieren und erneut versuchen.',
    )
  if (action === 'config') {
    db.config = config(x, db)
  } else if (['staff', 'services'].includes(action)) {
    const list = db[action],
      prior = x.id && by(list, x.id)
    ensure(x.id ? prior : list.length < 100)
    const id = prior?.id || uid()
    item = action === 'staff' ? member(x, id) : service(x, id, db)
    if (prior) Object.assign(prior, item)
    else list.push(item)
    if (db.config.published && !db.services.some((s) => db.staff.some((p) => belongs(s, p))))
      db.config = { ...db.config, published: false }
  } else if (action === 'block') {
    const { from, to, staff, start, end } = x
    ensure(
      db.blocks.length < 1000 &&
        validDay(from) &&
        validDay(to) &&
        from <= to &&
        by(db.staff, staff) &&
        timePair(start, end),
      'Check the date and time range.|Zeitraum prüfen.',
    )
    ensure(
      !db.bookings.some(
        (b) =>
          active(b) &&
          b.staff === staff &&
          b.date >= from &&
          b.date <= to &&
          busy({ start, end }, occupied(b)),
      ),
      'Move conflicting appointments before blocking this time.|Überschneidende Termine zuerst verschieben.',
    )
    db.blocks.push({ id: uid(), from, to, staff, start, end, reason: text(x.reason, 100) })
  } else if (action === 'unblock') {
    db.blocks = db.blocks.filter((b) => b.id !== q.id)
  } else if (action === 'book') {
    const { date, start, staff, service } = x,
      p = by(db.staff, staff),
      s = by(db.services, service)
    ensure(
      db.bookings.length < 5000,
      'Calendar capacity reached. Contact the business.|Kapazität erreicht. Anbieter kontaktieren.',
    )
    ensure(email(x.email), 'Enter a valid email address.|Gültige E-Mail-Adresse eingeben.')
    ensure(slots(db, x, now, admin).includes(start), unavailable)
    if (!admin)
      ensure(
        x.terms === true && x.price === s.price && x.duration === s.duration,
        'Please review the current service details.|Aktuelle Leistungsdaten prüfen.',
      )
    item = {
      id: uid(),
      token: uid(),
      name: text(x.name, 90, true),
      email: x.email.trim().toLowerCase(),
      phone: text(x.phone, 40),
      note: text(x.note, 400),
      staff,
      service,
      staffName: p.name,
      serviceName: s.name,
      duration: s.duration,
      buffer: s.buffer,
      price: s.price,
      date,
      start,
      status: admin || c.auto ? 'confirmed' : 'pending',
      paid: false,
      created: now,
      updated: now,
      lang: q.lang === 'de' ? 'de' : 'en',
      source: admin ? 'staff' : 'web',
    }
    db.bookings.push(item)
    notify = 'book'
  } else if (['cancel', 'move', 'status', 'paid', 'edit', 'erase'].includes(action)) {
    item = admin ? by(db.bookings, q.id) : access(db, q.token)
    ensure(item)
    if (!admin)
      ensure(
        canChange(c, item, now),
        'Change window closed. Contact the business.|Änderungsfrist abgelaufen. Anbieter kontaktieren.',
      )
    if (action === 'cancel') {
      ensure(active(item))
      item.status = 'cancelled'
      notify = 'cancel'
    }
    if (action === 'move') {
      const staff = admin ? x.staff : item.staff
      ensure(active(item))
      const shadow = {
        ...db,
        services: db.services.map((s) =>
          s.id === item.service ? { ...s, duration: item.duration, buffer: item.buffer } : s,
        ),
      }
      ensure(
        slots(shadow, { ...x, service: item.service, staff }, now, admin, item.id).includes(x.start),
        unavailable,
      )
      item.date = x.date
      item.start = x.start
      item.staff = staff
      item.staffName = by(db.staff, staff).name
      notify = 'move'
    }
    if (action === 'status') {
      ensure(active(item) && ['confirmed', 'completed', 'absent'].includes(x.status))
      if (x.status !== 'confirmed')
        ensure(
          eventTime(c.zone, item) <= now,
          'This appointment has not started yet.|Dieser Termin hat noch nicht begonnen.',
        )
      item.status = x.status
      if (x.status === 'confirmed') notify = 'confirmed'
    }
    if (action === 'paid') {
      item.paid = !item.paid
    }
    if (action === 'edit') {
      ensure(email(x.email))
      item.name = text(x.name, 90, true)
      item.phone = text(x.phone, 40)
      item.note = text(x.note, 400)
      if (x.email !== item.email) {
        item.email = x.email.trim().toLowerCase()
        item.token = uid()
      }
    }
    if (action === 'erase') {
      ensure(
        !active(item),
        'Cancel or finish the booking first.|Termin zuerst stornieren oder abschließen.',
      )
      db.bookings = db.bookings.filter((b) => b.id !== item.id)
    }
    item.updated = now
  } else throw Error('Unknown action')
  db.rev++
  return {
    item,
    notify,
    output: admin
      ? db
      : { booking: publicRecord(item), token: item.token, change: canChange(c, item, now) },
  }
}
export function ics(c, b) {
  const esc = (x) =>
    String(x)
      .replaceAll('\\', '\\\\')
      .replaceAll(',', '\\,')
      .replaceAll(';', '\\;')
      .replace(/\r?\n/g, '\\n')
  const iso = (t) => new Date(t).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z'
  const start = eventTime(c.zone, b)
  const fields = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LKNZMZD//BookingFlow 1.0//EN',
    'BEGIN:VEVENT',
    'UID:' + b.id + '@bookingflow.lknzmzd.com',
    'DTSTAMP:' + iso(Date.now()),
    'DTSTART:' + iso(start),
    'DTEND:' + iso(start + b.duration * 60000),
    'SUMMARY:' + esc(b.serviceName + ' · ' + c.name),
    'LOCATION:' + esc(c.address),
    'DESCRIPTION:' + esc(b.staffName + ' · ' + c.contact),
    'STATUS:' + (b.status === 'pending' ? 'TENTATIVE' : 'CONFIRMED'),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return (
    fields
      .map((f) => {
        let result = '',
          line = 0
        for (const letter of f) {
          const size = new TextEncoder().encode(letter).length
          if (line + size > 74) {
            result += '\r\n '
            line = 1
          }
          line += size
          result += letter
        }
        return result
      })
      .join('\r\n') + '\r\n'
  )
}
