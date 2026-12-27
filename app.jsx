import { watchRelease } from './updates.mjs'
import { Account, SignIn, takeLink } from './access.jsx'
import { render } from 'preact'
import { useState, useEffect, useRef } from 'preact/hooks'
import { Calendar, Mini, TeamList } from './calendar.jsx'
import { Customer } from './customer.jsx'
import { Forms } from './forms.jsx'
import {
  I,
  B,
  Tool,
  Brand,
  Context,
  useApp,
  t,
  base,
  isDemo,
  isOpen,
  isTeam,
  returnToSignIn,
  lang,
  staffView,
  call,
  auth,
  ErrorBox,
  useTask,
  Field,
  Portrait,
  Footer,
  Status,
  Empty,
  format,
  longDate,
  money,
  fold,
  range,
  csv,
  download,
  Copy,
  submit,
  initials,
  stateOptions,
} from './ui.jsx'
import { by, states, active, local, month, shift, at } from './engine.mjs'
const pages = {
  calendar: ['CalendarDays', 'Calendar|Kalender'],
  appointments: ['ListChecks', 'Appointments|Termine'],
  clients: ['Users', 'Clients|Kunden'],
  services: ['Layers', 'Services|Leistungen'],
  staff: ['Contact', 'Team|Team'],
  insights: ['ChartColumn', 'Reports|Berichte'],
}
const pageCode = () => (Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'calendar')
function Desk() {
  const [db, D] = useState(null),
    [link] = useState(() => (isTeam ? takeLink() : null)),
    [checking, Loading] = useState(true),
    [requestedPage, G] = useState(pageCode),
    [modal, M] = useState(null),
    [menu, T] = useState(false),
    [focus, F] = useState(''),
    [view, V] = useState(window.innerWidth < 780 ? 'day' : 'week'),
    [omit, hide] = useState([]),
    [filter, choose] = useState(''),
    [toast, N] = useState(''),
    [now, update] = useState(Date.now()),
    [needle, Q] = useState(''),
    task = useTask()
  const restricted = db?.account?.role === 'staff'
  const allowed = (p) => !restricted || ['calendar', 'appointments'].includes(p)
  const page = allowed(requestedPage) ? requestedPage : 'calendar'
  const identity = useRef('')
  async function refresh() {
    const next = await call({ action: 'dashboard' })
    if (identity.current && identity.current !== next.account?.id) return location.reload()
    identity.current = next.account?.id || ''
    D((prev) => (prev && prev.rev > next.rev ? prev : next))
  }
  useEffect(() => {
    const expire = () => {
      D(null)
      M(null)
      T(false)
      identity.current = ''
      Loading(false)
    }
    window.addEventListener('bf-expired', expire)
    if (link) Loading(false)
    else
      refresh()
        .catch((e) => {
          if (!isTeam) task.set(e.message)
        })
        .finally(() => Loading(false))
    const tick = setInterval(() => update(Date.now()), 30000)
    const route = () => {
      if (/^#(invite|reset)=/.test(location.hash)) return location.reload()
      G(pageCode())
      M(null)
      T(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', route)
    return () => {
      window.removeEventListener('bf-expired', expire)
      clearInterval(tick)
      window.removeEventListener('hashchange', route)
    }
  }, [])
  useEffect(() => {
    if (!db || modal) return
    const sync = () => {
      if (!document.hidden)
        refresh().catch(() => task.set('Could not refresh. Try again.|Aktualisierung fehlgeschlagen.'))
    }
    const timer = setInterval(sync, 60000)
    window.addEventListener('focus', sync)
    window.addEventListener('storage', sync)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', sync)
      window.removeEventListener('storage', sync)
    }
  }, [!!db, modal])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => N(''), 3000)
    return () => clearTimeout(t)
  }, [toast])
  if (!db) {
    if (checking || !isTeam)
      return (
        <section class="center">
          <div class="stack">
            <Brand />
            {!task.err && <p>{t('Loading calendar…|Kalender wird geladen…')}</p>}
            <ErrorBox msg={task.err} />
            {task.err && (
              <B primary onClick={() => location.reload()}>
                {t('Retry|Erneut versuchen')}
              </B>
            )}
          </div>
        </section>
      )
    return (
      <SignIn
        link={link}
        initialError={task.err}
        onLogin={async () => {
          task.set('')
          await refresh()
        }}
      />
    )
  }
  const clock = local(db.config.zone, now),
    today = clock.date,
    pending = db.bookings.filter((b) => b.status === 'pending').length
  function go(p, q = '') {
    Q(q)
    G(p)
    T(false)
    M(null)
    location.hash = p
    window.scrollTo(0, 0)
  }
  function select(d, v = view) {
    F(d)
    V(v)
    T(false)
    if (page !== 'calendar') go('calendar')
  }
  function open(type, record, extra) {
    T(false)
    M({ type, record, extra })
  }
  async function save(action, x = {}, id) {
    const next = await call({ action, x, id, rev: db.rev })
    if (next.account?.id !== db.account?.id) return location.reload()
    D(next)
    M(null)
    N(t('Changes saved|Änderungen gespeichert'))
    if (action === 'book' || action === 'move') {
      F(x.date)
      choose('')
      hide([])
      if (action === 'book') {
        const b = next.bookings.at(-1)
        if (b) open('detail', b)
      }
    }
    if (action === 'reset') {
      hide([])
      choose('')
      F('')
      go('calendar')
    }
  }
  const selected = (id) => !omit.includes(id)
  function pick(id) {
    hide(selected(id) ? [...omit, id] : omit.filter((x) => x !== id))
  }
  const ctx = {
    page,
    db,
    clock,
    today,
    focus: focus || today,
    view,
    select,
    open,
    go,
    close: () => M(null),
    save,
    notify: N,
    pick,
    omit,
    hide,
    selected,
    filter,
    choose,
    needle,
    Q,
    logout: async () => {
      await auth('logout')
      returnToSignIn()
    },
    refresh,
  }
  return (
    <Context.Provider value={ctx}>
      {menu && (
        <button class="scrim" onClick={() => T(false)} aria-label={t('Close menu|Menü schließen')} />
      )}
      <aside class={menu ? 'visible' : ''}>
        <Brand />
        <nav>
          {Object.entries(pages)
            .filter(([v]) => allowed(v))
            .map(([v, [i, title]]) => (
              <button
                class={'nav ' + (page === v ? 'sel' : '')}
                aria-current={page === v ? 'page' : undefined}
                onClick={() => go(v)}
              >
                <I n={i} s={19} />
                {t(title)}
                {v === 'appointments' && pending > 0 && <b>{pending}</b>}
              </button>
            ))}
        </nav>
        <Mini />
        <TeamList />
        <div class="bottom">
          {isTeam && (
            <button class="nav" onClick={() => open('account')}>
              <I n="ShieldCheck" s={19} />
              {t('My account|Mein Konto')}
            </button>
          )}
          {!restricted && (
            <button class="nav" onClick={() => open('settings')}>
              <I n="Settings" s={19} />
              {t('Settings|Einstellungen')}
            </button>
          )}
          <button class="profile" onClick={() => open('workspace')}>
            <b class="studio">{initials(db.config.name)}</b>
            <span>
              {db.config.name}
              <small>
                {isDemo
                  ? t('Demo workspace|Demo-Bereich')
                  : isOpen
                    ? t('This browser|Dieser Browser')
                    : t(restricted ? 'Staff|Team' : 'Business owner|Inhaber')}
              </small>
            </span>
            <I n="ChevronsUpDown" s={15} />
          </button>
        </div>
      </aside>
      <main data-update-safe={modal || menu || needle ? undefined : 'yes'}>
        <div class="mobile">
          <Tool i="Menu" label="Menu|Menü" onClick={() => T(true)} />
          <Brand />
          <button onClick={() => open('workspace')}>{isDemo ? 'Demo' : initials(db.config.name)}</button>
        </div>
        <header>
          <h1>{t(pages[page][1])}</h1>
          <div class="actions">
            <Tool i="Search" label="Search|Suchen" onClick={() => open('search')} size={20} />
            <Tool
              i="Bell"
              label="Notifications|Benachrichtigungen"
              cls={pending ? 'bell' : ''}
              onClick={() => open('alerts')}
              size={20}
            />
            <b class="divider" />
            <B i="Link" onClick={() => open('share')}>
              {t('Booking page|Buchungsseite')}
            </B>
            <B
              i="Plus"
              primary
              onClick={() => open(page === 'services' || page === 'staff' ? page : 'new')}
            >
              {t(
                page === 'staff'
                  ? 'Add member|Person hinzufügen'
                  : page === 'services'
                    ? 'Add service|Leistung hinzufügen'
                    : 'New appointment|Neuer Termin',
              )}
            </B>
          </div>
        </header>
        <ErrorBox msg={task.err} />
        {isOpen && !db.config.published && page === 'calendar' && (
          <section class="startCard">
            <span class="startIcon">
              <I n="CalendarCheck" s={23} />
            </span>
            <div>
              <strong>{t('Your calendar is ready|Dein Kalender ist bereit')}</strong>
              <p>
                {t(
                  'Add an appointment now or set up your customer booking page. Keep using this browser to manage your calendar.|Jetzt Termine anlegen oder die Buchungsseite einrichten. Diesen Browser für den Kalender weiterverwenden.',
                )}
              </p>
            </div>
            <B small onClick={() => open('settings')}>
              {t('Set up booking page|Buchungsseite einrichten')}
            </B>
          </section>
        )}
        {isTeam && !restricted && !db.config.published && (
          <button class="note setup" onClick={() => open('settings')}>
            {t(
              'Online booking is paused. Add your team and services, then enable bookings in Settings.|Buchung pausiert. Team und Leistungen anlegen und Buchungen in den Einstellungen aktivieren.',
            )}
          </button>
        )}
        {page === 'calendar' ? (
          <Calendar />
        ) : page === 'insights' ? (
          <Reports />
        ) : page === 'services' || page === 'staff' ? (
          <Catalog key={page} />
        ) : (
          <Records key={page} />
        )}
        <Footer />
      </main>
      {modal && ['account', 'access'].includes(modal.type) ? (
        <Account key={modal.type} team={modal.type === 'access'} />
      ) : (
        modal && <Forms key={modal.type + (modal.record?.id || '')} {...modal} />
      )}
      {toast && !modal && (
        <div class="toast" role="status">
          {toast}
        </div>
      )}
    </Context.Provider>
  )
}
function Catalog() {
  const { db, page, open } = useApp(),
    staff = page === 'staff'
  return (
    <div class="stack data">
      {staff && (
        <div class="row">
          {isTeam && (
            <B primary i="UserPlus" onClick={() => open('access')}>
              {t('Staff access|Teamzugänge')}
            </B>
          )}
          <B i="CalendarOff" onClick={() => open('block')}>
            {t('Block time|Zeit blockieren')}
          </B>
          <B i="List" onClick={() => open('blocks')}>
            {t('Time off|Abwesenheiten')} ({db.blocks.length})
          </B>
        </div>
      )}
      {!db[page].length && (
        <Empty>
          {t(
            'Use the add button to create your first entry.|Über die Schaltfläche oben den ersten Eintrag anlegen.',
          )}
        </Empty>
      )}
      {db[page].map((p) => (
        <button class="listrow" onClick={() => open(page, p)}>
          {staff ? (
            <Portrait p={p} size={44} />
          ) : (
            <b class="square">
              <I n="Layers" s={21} />
            </b>
          )}
          <span>
            <strong>{p.name}</strong>
            <small>
              {staff
                ? p.role
                : p.duration +
                  ' min · ' +
                  money(db, p.price) +
                  ' · ' +
                  (p.staff.length
                    ? p.staff.map((k) => by(db.staff, k)?.name).join(', ')
                    : t('All team members|Gesamtes Team'))}
            </small>
          </span>
          <b class={'status ' + (p.active ? 'confirmed' : 'cancelled')}>
            {p.active ? t('Active|Aktiv') : t('Inactive|Inaktiv')}
          </b>
          <I n="Pencil" s={16} />
        </button>
      ))}
    </div>
  )
}
export const matches = (b, q) =>
  fold([b.name, b.phone, b.email, b.serviceName, b.staffName, b.date].join(' ')).includes(fold(q))
export function BookingRow({ b }) {
  const { db, open } = useApp(),
    p = by(db.staff, b.staff)
  return (
    <button class="listrow" onClick={() => open('detail', b)}>
      <Portrait p={p} size={38} />
      <span>
        <strong>{b.name}</strong>
        <small>
          {b.serviceName} · {b.staffName}
        </small>
      </span>
      <span>
        <b>{longDate(b.date)}</b>
        <small>{range(b)}</small>
      </span>
      <Status v={b.status} />
    </button>
  )
}
function exportList(list) {
  const fields = 'date start duration serviceName staffName name email phone note status price paid'.split(
    ' ',
  )
  download(
    'appointments.csv',
    csv([
      fields,
      ...list.map((b) =>
        fields.map((k) =>
          k === 'start' ? at(b.start) : k === 'price' ? (b.price / 100).toFixed(2) : b[k],
        ),
      ),
    ]),
  )
}
function Records() {
  const { db, page, today, needle, Q, open } = useApp(),
    [filter, S] = useState(''),
    [limit, L] = useState(40)
  const clients = page === 'clients'
  const data = db.bookings
    .filter((b) => matches(b, needle) && (!filter || b.status === filter))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
  const upcoming = data.filter((x) => x.date >= today),
    older = data.filter((x) => x.date < today).reverse()
  const contacts = new Map()
  for (const b of data) {
    const entry = contacts.get(b.email) || { n: 0 }
    contacts.set(b.email, { ...b, n: entry.n + 1 })
  }
  const list = clients
    ? [...contacts.values()].sort((a, b) => a.name.localeCompare(b.name))
    : [...upcoming, ...older]
  return (
    <div class="stack data">
      <div class="row">
        <Field
          aria-label={t('Search|Suchen')}
          type="search"
          placeholder={t('Name, email, service…|Name, E-Mail, Leistung…')}
          value={needle}
          onChange={Q}
        />
        {!clients && (
          <Field
            aria-label="Status"
            value={filter}
            onChange={S}
            options={[['', t('All statuses|Alle Status')], ...stateOptions(states)]}
          />
        )}
        {db.account?.role !== 'staff' && (
          <B
            i="Download"
            disabled={!list.length}
            onClick={() =>
              clients
                ? download(
                    'clients.csv',
                    csv([
                      ['Name', 'Email', 'Phone', 'Appointments'],
                      ...list.map((b) => [b.name, b.email, b.phone, b.n]),
                    ]),
                  )
                : exportList(list)
            }
          >
            CSV
          </B>
        )}
      </div>
      {!list.length && <Empty>{t('No matching records|Keine passenden Einträge')}</Empty>}
      {list.slice(0, limit).map((b) =>
        clients ? (
          <button class="listrow" onClick={() => open('client', b)}>
            <b class="square">{initials(b.name)}</b>
            <span>
              <strong>{b.name}</strong>
              <small>
                {b.email} · {b.phone}
              </small>
            </span>
            <strong>
              {b.n} {t('visits booked|Buchungen')}
            </strong>
          </button>
        ) : (
          <BookingRow b={b} />
        ),
      )}
      {list.length > limit && <B onClick={() => L(limit + 40)}>{t('Show more|Mehr anzeigen')}</B>}
    </div>
  )
}
function Reports() {
  const { db, today } = useApp(),
    [from, F] = useState(month(today)),
    [to, T] = useState(shift(month(today, 1), -1)),
    [member, M] = useState('')
  const rows = db.bookings.filter((b) => b.date >= from && b.date <= to && (!member || b.staff === member)),
    done = rows.filter((b) => b.status === 'completed'),
    paid = rows.filter((b) => b.paid)
  const total = (arr) =>
    money(
      db,
      arr.reduce((s, b) => s + b.price, 0),
    )
  const groups = [
    ['Appointments|Termine', rows.length],
    ['Completed|Abgeschlossen', done.length],
    ['Cancelled|Storniert', rows.filter((b) => b.status === 'cancelled').length],
    ['No-shows|Nicht erschienen', rows.filter((b) => b.status === 'absent').length],
    ['Service value completed|Erbrachte Leistungen', total(done)],
    ['Marked paid|Als bezahlt markiert', total(paid)],
  ]
  return (
    <div class="stack data">
      <div class="row filters">
        <Field label="From|Von" type="date" value={from} onChange={F} />
        <Field label="To|Bis" type="date" value={to} onChange={T} />
        <Field
          label="Team"
          options={[['', t('Everyone|Alle')], ...db.staff.map((p) => [p.id, p.name])]}
          value={member}
          onChange={M}
        />
        <B i="Download" onClick={() => exportList(rows)}>
          CSV
        </B>
      </div>
      <div class="stats">
        {groups.map(([label, val]) => (
          <div class="paper">
            <small>{t(label)}</small>
            <h2>{val}</h2>
          </div>
        ))}
      </div>
      <div class="paper stack">
        <h2>{t('Bookings by service|Buchungen nach Leistung')}</h2>
        {db.services.map((s) => {
          const n = rows.filter((b) => b.service === s.id && b.status !== 'cancelled').length
          return (
            <div>
              <div class="between">
                <b>{s.name}</b>
                {n}
              </div>
              <progress max={rows.length || 1} value={n} />
            </div>
          )
        })}
        <small>
          {t(
            'Service totals exclude cancellations. Payment flags are manual and do not process money.|Leistungszahlen ohne Stornierungen. Zahlungsstatus wird manuell erfasst, ohne Zahlungsabwicklung.',
          )}
        </small>
      </div>
    </div>
  )
}
// Preserve unexpired 1.1 invitation and recovery links sent to /admin/.
if (isOpen && /^#(invite|reset)=/.test(location.hash)) location.replace(base + 'team/' + location.hash)
else {
  render(staffView ? <Desk /> : <Customer />, document.getElementById('root'))
  watchRelease(window, __BF_BUILD__)
}
