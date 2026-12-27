import { createContext } from 'preact'
import { useContext, useRef, useEffect, useState } from 'preact/hooks'
import { tr, states as statuses } from './engine.mjs'
export const lang = document.documentElement.lang,
  base = lang === 'de' ? '/de/' : '/',
  t = (s) => tr(s, lang),
  locale = lang === 'de' ? 'de-DE' : 'en-GB'
export const Context = createContext(),
  useApp = () => useContext(Context)
export const num = (v, d = 2) => (v == null ? '—' : v.toLocaleString(locale, { maximumFractionDigits: d }))
export const date = (v, year = false) =>
  new Date(v + 'T00:00:00Z').toLocaleDateString(locale, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: year ? 'numeric' : undefined,
  })
export const I = ({ n, s = 18 }) => (
  <svg width={s} height={s} class="icon" aria-hidden="true">
    <use href={'#i-' + n} />
  </svg>
)
export function B({ i, children, cls = '', small = false, primary = false, ...props }) {
  return (
    <button
      type="button"
      class={'btn ' + (primary ? 'primary ' : '') + (small ? 'small ' : '') + cls}
      {...props}
    >
      {i && <I n={i} s={small ? 16 : 18} />}
      {children}
    </button>
  )
}
export function Tool({ i, label, cls = '', size = 18, ...props }) {
  return (
    <button type="button" title={t(label)} aria-label={t(label)} class={'tool ' + cls} {...props}>
      <I n={i} s={size} />
    </button>
  )
}
export function Modal({ title, children, wide = false, side = false, onClose }) {
  const ref = useRef(),
    { close } = useApp()
  const quit = onClose || close
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={t(title)}
      class={side ? 'drawer' : wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        quit()
      }}
    >
      <div class="modalHead">
        <h2>{t(title)}</h2>
        <Tool label="Close|Schließen" i="X" onClick={quit} />
      </div>
      <div class="modalBody stack">{children}</div>
    </dialog>
  )
}
export function Field({
  label,
  value,
  onChange,
  options,
  unit,
  type = 'text',
  cls = '',
  multiline = false,
  ...attr
}) {
  const input = { ...attr, value: value ?? '', onInput: (e) => onChange(e.currentTarget.value) }
  return (
    <label class={'field ' + cls}>
      {label && <span>{t(label)}</span>}
      <div class={'control ' + (unit ? 'withUnit ' : '')}>
        {options ? (
          <>
            <select {...input}>
              {options.map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
            <I n="ChevronDown" s={15} />
          </>
        ) : multiline ? (
          <textarea rows="3" {...input} />
        ) : (
          <input type={type} {...input} />
        )}
        {unit && <b>{unit}</b>}
      </div>
    </label>
  )
}
export const bind = (o, set, k) => ({ value: o[k], onChange: (v) => set({ ...o, [k]: v }) })
export function Check({ label, value, onChange }) {
  return (
    <label class="check">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.currentTarget.checked)} />
      <span>{t(label)}</span>
    </label>
  )
}
export function ErrorBox({ msg }) {
  return (
    msg && (
      <p role="alert" class="error">
        {t(msg)}
      </p>
    )
  )
}
export function useTask() {
  const [err, set] = useState(''),
    [busy, lock] = useState(false)
  async function run(fn) {
    if (busy) return
    set('')
    lock(true)
    try {
      await fn()
    } catch (e) {
      set(e.message || 'Something went wrong.|Fehler.')
    } finally {
      lock(false)
    }
  }
  return { err, busy, run, set }
}
export const Pair = ({ label, children }) => (
  <div class="pair">
    <span>{t(label)}</span>
    <strong>{children}</strong>
  </div>
)
export const Status = ({ v }) => (
  <span class={'status ' + v}>
    <i />
    {t(statuses[v])}
  </span>
)
export const Empty = ({ children, icon = 'Inbox' }) => (
  <div class="empty">
    <I n={icon} s={29} />
    {children}
  </div>
)
export function Foot({ label, disabled = false, children, onCancel }) {
  const { close } = useApp()
  return (
    <div class="foot">
      {children}
      <B onClick={onCancel || close}>{t('Cancel|Abbrechen')}</B>
      <B primary type="submit" disabled={disabled}>
        {t(label)}
      </B>
    </div>
  )
}
import { local, at, ics } from './engine.mjs'
const querySpace = new URLSearchParams(location.search).get('book')
export const route = document.body.dataset.mode,
  isDemo = route.startsWith('demo'),
  isOpen = route === 'open-desk',
  isTeam = route === 'desk',
  staffView = route.endsWith('desk'),
  personalBooking = route === 'book' && querySpace !== null,
  deskPath = base + (isDemo ? 'demo/' : isTeam ? 'team/' : 'admin/')
const customerPath = (space) => base + '?book=' + encodeURIComponent(space)
export let bookPath = isDemo ? base + 'demo/book/' : personalBooking ? customerPath(querySpace) : base
let space
let opened
async function openCalendar(data) {
  // Serialize the first visit in two tabs so both use the same cookie.
  if (!opened) {
    const start = () => post('open', { action: 'start' })
    opened = navigator.locks ? navigator.locks.request('bookingflow-start', start) : start()
  }
  await opened
  const result = await post('open', { ...data, space })
  if (space && space !== result.space) {
    location.reload()
    throw Error('Calendar changed.|Kalender geändert.')
  }
  space = result.space
  bookPath = customerPath(space)
  return result
}
export function returnToSignIn() {
  history.replaceState(null, '', deskPath)
  location.reload()
}
export const alternate =
  (lang === 'en' ? '/de/' : '/') +
  location.pathname.slice(base.length) +
  (personalBooking ? '?book=' + encodeURIComponent(querySpace) : '')
export const initials = (s) =>
  s
    .split(' ')
    .map((a) => a[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
export const fold = (s) => String(s).toLowerCase().trim()
export const tidy = (s) => s.trim().replace(/[\r\n\t]+/g, ' ')
export const format = (d, options) =>
  new Date(d + 'T12:00Z').toLocaleDateString(locale, { timeZone: 'UTC', ...options })
export const longDate = (d) =>
  format(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
export const cash = (v, c) =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: c,
    minimumFractionDigits: v % 100 ? 2 : 0,
  }).format(v / 100)
export const money = (db, v) => cash(v, db.config.currency)
export const finish = (b) => at(b.start + b.duration)
export const range = (b) => at(b.start) + ' – ' + finish(b)
export const manageLink = (b) => location.origin + bookPath + '#manage=' + b.token
export const submit = (task, fn) => (e) => {
  e.preventDefault()
  task.run(fn)
}
export function download(name, body, type = 'text/csv;charset=utf-8') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type }))
  a.download = 'BookingFlow-' + name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export const calendarFile = (c, b) => download('appointment.ics', ics(c, b), 'text/calendar;charset=utf-8')
export function csv(rows) {
  return (
    '\ufeff' +
    rows
      .map((row) =>
        row
          .map((v) => {
            let s = String(v ?? '')
            if (/^\s*[+=@\-＝＋＠－]/.test(s)) s = "'" + s
            return '"' + s.replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n')
  )
}
export async function call(data) {
  if (isDemo) {
    const { localDemo } = await import('./demo.mjs')
    return localDemo({ ...data, lang, admin: staffView })
  }
  if (isOpen) return openCalendar(data)
  return post(staffView ? 'desk' : 'calendar', personalBooking ? { ...data, space: querySpace } : data)
}
export const auth = (action, fields = {}) => post('auth', { ...fields, action })
async function post(route, data) {
  const res = await fetch('/api/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: route === 'calendar' ? 'omit' : 'same-origin',
    body: JSON.stringify({ ...data, lang }),
  })
  const result = await res.json().catch(() => {
    throw Error('Could not reach the calendar. Please reload.|Kalender nicht erreichbar. Bitte neu laden.')
  })
  if (res.status === 401 && (route === 'desk' || data.action === 'account'))
    window.dispatchEvent(new Event('bf-expired'))
  if (!res.ok) throw Error(result.error || 'Unable to connect.|Verbindung fehlgeschlagen.')
  return result
}
export function Brand() {
  return (
    <a class="brand" href={staffView ? deskPath : bookPath}>
      <img src={__BF_ASSETS__ + 'logo.svg'} width="33" height="33" alt="" />
      BookingFlow
    </a>
  )
}
export function Portrait({ p, size = 28 }) {
  const n = ['m0', 'm1', 'm2', 'm3'].indexOf(p.id)
  if (!isDemo || n < 0)
    return (
      <b class={'avatar tone' + p.color} style={{ width: size, height: size }}>
        {initials(p.name)}
      </b>
    )
  const hair = ['#553324', '#292325', '#292024', '#994536'][n],
    skin = ['#f5ba88', '#ce8a62', '#925535', '#f4be9e'][n]
  return (
    <svg class="portrait" viewBox="0 0 60 60" width={size} height={size} aria-hidden="true">
      <rect width="60" height="60" fill={['#dfdafc', '#c7efe2', '#ffe0c5', '#c6e4ff'][n]} />
      {n !== 1 && <path d="M9 49Q8 23 14 15C16 1 43 2 47 17Q53 36 52 50Z" fill={hair} />}
      {n === 2 && (
        <g fill={hair}>
          {[15, 23, 31, 40, 47].map((x, i) => (
            <circle cx={x} cy={i === 0 || i === 4 ? 20 : 14} r={10} />
          ))}
        </g>
      )}
      <path d="M4 62Q6 48 24 46L36 46Q54 47 57 62" fill={['#f5effa', '#48575a', '#f6f1e7', '#553039'][n]} />
      <path fill={skin} d="M23 39H37V48Q30 56 23 48Z" />
      <path fill={skin} d="M14 24Q14 8 30 9Q47 9 46 27L44 36Q39 46 30 46Q18 46 15 33Z" />
      <path
        fill={hair}
        d={
          [
            'M11 33Q6 7 25 6Q45 0 49 23L46 31Q39 27 35 15Q30 23 15 26Z',
            'M14 29Q6 9 19 11Q26 -1 46 11Q51 14 45 30L41 20Q20 23 18 18Z',
            'M12 28Q4 14 19 9Q35 0 46 12Q55 21 45 28L41 19Q28 24 18 19Z',
            'M14 35Q4 9 22 7Q48 -1 48 26L45 31Q37 24 36 14Q28 21 16 24Z',
          ][n]
        }
      />
      {n === 1 && <path fill={hair} d="M15 31Q29 50 45 31Q42 47 30 47Q19 47 15 31" />}
      <g fill="#301e1a">
        <ellipse cx="23" cy="29" rx="1.5" ry="1.8" />
        <ellipse cx="37" cy="29" rx="1.5" ry="1.8" />
      </g>
      <path d="M26 37Q30 41 34 37" stroke="#6b2823" fill="none" stroke-width="1.8" stroke-linecap="round" />
    </svg>
  )
}
export function Copy({ value, label = 'Copy link|Link kopieren' }) {
  const [done, D] = useState(false),
    [fallback, F] = useState(false)
  return (
    <>
      <B
        i={done ? 'Check' : 'Copy'}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            D(true)
            setTimeout(() => D(false), 2200)
          } catch {
            F(true)
          }
        }}
      >
        {done ? t('Copied|Kopiert') : t(label)}
      </B>
      {fallback && <input class="fallback" readOnly value={value} onFocus={(e) => e.target.select()} />}
    </>
  )
}
export const stateOptions = (states) => Object.entries(states).map(([v, label]) => [v, t(label)])
export function Footer() {
  return (
    <footer>
      <span>LKNZMZD BookingFlow v{__BF_VERSION__}</span>
      <a href={base + 'privacy/'}>{t('Privacy|Datenschutz')}</a>
      <a href={alternate + location.hash}>{lang === 'en' ? 'Deutsch' : 'English'}</a>
    </footer>
  )
}
