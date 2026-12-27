import test from 'node:test'
import assert from 'node:assert/strict'
import {
  blank,
  mutate,
  query,
  slots,
  at,
  local,
  clock,
  config,
  ics,
  shift,
  week,
  month,
  canChange,
} from './engine.mjs'
import { demo } from './demo.mjs'
const now = Date.parse('2026-03-20T08:00:00Z')
function setup() {
  const db = blank()
  const save = (action, x) => mutate(db, { action, rev: db.rev, x }, true, now)
  for (const name of ['Maya', 'Antonia'])
    save('staff', { name, role: 'Host', hours: Array(7).fill([540, 1080]), active: true, color: 0 })
  save('services', {
    name: 'Consultation',
    description: '',
    duration: 60,
    buffer: 15,
    price: 4500,
    staff: [],
    active: true,
  })
  save('config', { ...db.config, published: true })
  const q = {
    staff: db.staff[0].id,
    service: db.services[0].id,
    date: '2026-03-26',
    start: 540,
    price: 4500,
    duration: 60,
    terms: true,
    name: 'First visitor',
    email: 'qa@example.com',
    phone: '',
    note: '',
  }
  return {
    db,
    q,
    save,
    book: (x = {}) => mutate(db, { action: 'book', x: { ...q, ...x } }, false, now).item,
  }
}
test('Week, month and leap year boundaries', () => {
  assert.equal(week('2027-01-03'), '2026-12-28')
  assert.equal(month('2026-12-31', 1), '2027-01-01')
  assert.equal(shift('2024-02-28', 1), '2024-02-29')
})
test('Spring gap and fall fold are not schedulable', () => {
  assert.ok(Number.isNaN(clock('Europe/Berlin', '2026-03-29')(150)))
  assert.ok(Number.isNaN(clock('Europe/Berlin', '2026-10-25')(150)))
  assert.ok(Number.isNaN(clock('America/New_York', '2026-11-01')(90)))
})
test('Half-hour time zone', () => assert.equal(local('Asia/Kolkata', now).m, 810))
test('Inactive and private staff are excluded', () => {
  const { db } = setup()
  db.staff[0].active = false
  const cat = query(db, { action: 'catalog' })
  assert.equal(cat.staff.length, 1)
  assert.equal(cat.staff[0].hours, undefined)
  assert.equal(cat.bookings, undefined)
})
test('Reservations consume service duration and cleanup', () => {
  const { db, q, book } = setup()
  book()
  const a = slots(db, q, now)
  assert.equal(a[0], 630)
  assert.equal(a.at(-1), 990)
  assert.throws(() => book(), /unavailable/)
})
test('Other staff can serve at the same time', () => {
  const { db, book } = setup()
  book()
  book({ staff: db.staff[1].id })
  assert.equal(db.bookings.length, 2)
})
test('Staff assignments constrain booking', () => {
  const { db, book } = setup()
  db.services[0].staff = [db.staff[1].id]
  assert.throws(() => book())
})
test('Lead time and horizon are enforced', () => {
  const { db, q } = setup()
  assert.equal(slots(db, { ...q, date: '2026-03-20' }, now)[0], 660)
  assert.equal(slots(db, { ...q, date: '2027-03-21' }, now).length, 0)
})
test('Time off spans multiple days, with half-open end', () => {
  const { db, q, save } = setup()
  save('block', { from: '2026-03-25', to: q.date, staff: q.staff, start: 540, end: 600, reason: 'Break' })
  assert.equal(slots(db, q, now)[0], 600)
})
test('Block overlapping a reservation must be rejected', () => {
  const { db, q, book, save } = setup()
  book()
  assert.throws(() =>
    save('block', { from: q.date, to: q.date, staff: q.staff, start: 540, end: 600, reason: '' }),
  )
  assert.equal(db.blocks.length, 0)
})
test('Unapproved online requests hold slots', () => {
  const { db, book } = setup()
  db.config.auto = false
  assert.equal(book().status, 'pending')
  assert.throws(() => book())
})
test('Only a valid link can cancel. Cancellation releases time', () => {
  const { db, q, book } = setup(),
    b = book()
  assert.throws(() => mutate(db, { action: 'cancel', token: 'bad' }, false, now))
  mutate(db, { action: 'cancel', token: b.token }, false, now)
  assert.equal(slots(db, q, now)[0], 540)
})
test('Changing the date cannot take an occupied time or lose the original', () => {
  const { db, book, q } = setup(),
    a = book()
  book({ start: 660 })
  assert.throws(() =>
    mutate(db, { action: 'move', token: a.token, x: { date: q.date, start: 660 } }, false, now),
  )
  assert.equal(a.start, 540)
})
test('Rescheduling retains original price and duration', () => {
  const { db, book, q } = setup(),
    a = book()
  db.services[0].duration = 120
  db.services[0].price = 9500
  mutate(db, { action: 'move', token: a.token, x: { date: q.date, start: 690 } }, false, now)
  assert.equal(a.duration, 60)
  assert.equal(a.price, 4500)
})
test('Cutoff applies to cancellations', () => {
  const { db, book } = setup(),
    b = book(),
    near = Date.parse('2026-03-26T06:00:00Z')
  assert.equal(canChange(db.config, b, near), false)
  assert.throws(() => mutate(db, { action: 'cancel', token: b.token }, false, near))
})
test('Public requests cannot edit status or read the admin calendar', () => {
  const { db, book } = setup()
  const b = book()
  assert.throws(() => mutate(db, { action: 'paid', id: b.id }))
  assert.throws(() => query(db, { action: 'dashboard' }))
})
test('Stale admin changes fail', () => {
  const { db } = setup()
  assert.throws(() => mutate(db, { action: 'config', rev: 0, x: db.config }, true, now), /Schedule changed/)
})
test('Malformed and manipulated entries fail', () => {
  const { db, book } = setup()
  for (const args of [
    { email: 'invalid' },
    { price: 0 },
    { terms: false },
    { date: '2026-02-31' },
    { start: 601 },
    { note: 'a\nb' },
  ])
    assert.throws(() => book(args))
  assert.equal(db.bookings.length, 0)
})
test('Zone and currency cannot change for an existing calendar', () => {
  const { db, book, save } = setup()
  book()
  assert.throws(() => save('config', { ...db.config, zone: 'UTC' }))
  assert.throws(() => save('config', { ...db.config, currency: 'USD' }))
})
test('Calendar files use UTC, stable UID, no private access token', () => {
  const { db, book } = setup(),
    b = book(),
    v = ics(db.config, b)
  assert.match(v, /DTSTART:20260326T080000Z/)
  assert.match(v, /DTEND:20260326T090000Z/)
  assert.ok(v.includes(b.id) && !v.includes(b.token))
})
test('Bookings remain closed during setup', () => {
  const { db, book } = setup()
  db.config.published = false
  assert.throws(() => book())
})
test('Demo has four staff and no overlapping staff schedule', () => {
  const db = demo()
  assert.equal(db.staff.length, 4)
  for (const b of db.bookings) {
    assert.equal(
      db.bookings.some(
        (c) =>
          c.id !== b.id &&
          c.date === b.date &&
          c.staff === b.staff &&
          c.start >= b.start &&
          c.start < b.start + b.duration,
      ),
      false,
    )
  }
})
