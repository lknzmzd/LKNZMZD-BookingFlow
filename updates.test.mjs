import { test } from 'node:test'
import assert from 'node:assert/strict'
import { watchRelease } from './updates.mjs'

const before = 'a'.repeat(20)
const after = 'b'.repeat(20)
function fixture(path = '/admin/#insights') {
  const events = {},
    timers = {},
    visits = [],
    requests = []
  const state = { safe: true, modal: false, editing: false }
  const event = (type, listener) => {
    events[type] = listener
  }
  const win = {
    document: {
      hidden: false,
      addEventListener: event,
      querySelector: (selector) => (selector === 'dialog[open]' ? state.modal : state.safe),
      activeElement: { matches: () => state.editing },
    },
    location: { href: 'https://appointments.example' + path, replace: (to) => visits.push(to) },
    history: {
      state: null,
      replaceState(_, title, href) {
        win.location.href = href
      },
    },
    addEventListener: event,
    setInterval(fn, ms) {
      timers[ms] = fn
    },
    async fetch(path, options) {
      requests.push({ path, options })
      return { ok: true, json: async () => ({ build: after }) }
    },
  }
  return { state, win, events, timers, visits, requests }
}

test('A restored tab checks the release without sending booking details or credentials', async () => {
  const { win, events, visits, requests } = fixture('/de/?book=calendar#manage=appointment')
  watchRelease(win, before)
  await events.pageshow()
  await events.focus()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].path, '/version.json')
  assert.equal(requests[0].options.cache, 'no-store')
  assert.equal(requests[0].options.credentials, 'omit')
  assert.equal(requests[0].options.referrerPolicy, 'no-referrer')
  assert.deepEqual(visits, [
    'https://appointments.example/de/?book=calendar&bfv=' + after + '#manage=appointment',
  ])
})

test('Background tabs, account forms, active inputs and dialogs defer the refresh until idle', async () => {
  const { state, win, events, timers, visits, requests } = fixture()
  watchRelease(win, before)
  win.document.hidden = true
  await timers[120000]()
  assert.equal(requests.length, 0)
  win.document.hidden = false
  state.safe = false
  await events.visibilitychange()
  assert.equal(visits.length, 0)
  state.safe = true
  state.modal = true
  timers[5000]()
  assert.equal(visits.length, 0)
  state.modal = false
  state.editing = true
  timers[5000]()
  assert.equal(visits.length, 0)
  state.editing = false
  timers[5000]()
  assert.deepEqual(visits, ['https://appointments.example/admin/?bfv=' + after + '#insights'])
})

test('Matching releases remove only the refresh parameter. Stale HTML cannot loop', async () => {
  for (const current of [before, after]) {
    const { win, events, visits } = fixture('/?book=abc&bfv=' + after + '#manage=xyz')
    watchRelease(win, current)
    await events.pageshow()
    assert.equal(visits.length, 0)
    if (current === after)
      assert.equal(win.location.href, 'https://appointments.example/?book=abc#manage=xyz')
  }
})

test('Offline, unavailable and malformed release metadata leave the page in place', async () => {
  const { win, events, visits } = fixture()
  watchRelease(win, before)
  for (const respond of [
    async () => {
      throw Error('offline')
    },
    async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => ({ build: 'invalid' }) }),
    async () => ({
      ok: true,
      json: async () => {
        throw Error('invalid JSON')
      },
    }),
  ]) {
    win.fetch = respond
    await events.focus()
  }
  assert.equal(visits.length, 0)
})
