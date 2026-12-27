import { useState } from 'preact/hooks'
import { BookingRow, matches } from './app.jsx'
import { Contacts, SlotPicker } from './customer.jsx'
import {
  useApp,
  B,
  Modal,
  Tool,
  Check,
  Field,
  Foot,
  Pair,
  ErrorBox,
  Empty,
  t,
  isDemo,
  isTeam,
  isOpen,
  alternate,
  base,
  lang,
  bookPath,
  useTask,
  submit,
  bind,
  tidy,
  money,
  longDate,
  range,
  manageLink,
  calendarFile,
  Copy,
  call,
  Status,
  I,
  format,
  Portrait,
} from './ui.jsx'
import {
  by,
  shift,
  local,
  active,
  at,
  minutes,
  newHours,
  ensure,
  belongs,
  eventTime,
  states,
} from './engine.mjs'
const num = (n) => (Number.isFinite(n) ? n : 0)
const formPrice = (v) => {
  ensure(/^\d{1,6}([.,]\d{1,2})?$/.test(String(v)), 'Check the price.|Preis prüfen.')
  return Math.round(Number(String(v).replace(',', '.')) * 100)
}
const names = (a) => a.map((x) => [x.id, x.name])
function Form({ title, label = 'Save|Speichern', task, action, children, disabled = false }) {
  return (
    <Modal title={title}>
      <form class="stack" onSubmit={submit(task, action)}>
        {children}
        <ErrorBox msg={task.err} />
        <Foot label={label} disabled={disabled || task.busy} />
      </form>
    </Modal>
  )
}
function Editor({ r, mode }) {
  const { db, today, focus, save, open, refresh } = useApp(),
    move = mode === 'move',
    edit = mode === 'edit',
    task = useTask()
  const catalog = db.services.filter((s) => db.staff.some((p) => belongs(s, p)))
  const first = catalog.find((s) => !r?.staff || s.staff.includes(r.staff) || !s.staff.length) || catalog[0]
  const team = (s) => db.staff.filter((p) => s && belongs(s, p))
  const [x, X] = useState(() =>
    edit
      ? r
      : move
        ? { ...r, start: null }
        : {
            date: r?.date || focus,
            start: r?.start ?? null,
            service: first?.id,
            staff: team(first).find((p) => p.id === r?.staff)?.id || team(first)[0]?.id,
            name: r?.name || '',
            email: r?.email || '',
            phone: r?.phone || '',
            note: '',
          },
  )
  const [reload, U] = useState(0)
  const service = by(db.services, x.service)
  async function action() {
    const v = { ...x, note: tidy(x.note) }
    try {
      await save(edit ? 'edit' : move ? 'move' : 'book', v, r?.id)
    } catch (e) {
      if (!edit) {
        await refresh()
        U((n) => n + 1)
      }
      throw e
    }
  }
  const title = edit
    ? 'Edit contact|Kontakt bearbeiten'
    : move
      ? 'Reschedule|Verschieben'
      : 'New appointment|Neuer Termin'
  if (!edit && (!service || !team(service).length))
    return (
      <Modal title={title}>
        <p>
          {t(
            'Activate a team member and a service before scheduling.|Vor der Terminvergabe Teammitglied und Leistung aktivieren.',
          )}
        </p>
        {db.account?.role !== 'staff' && (
          <>
            {' '}
            <B onClick={() => open('staff')}>{t('Add member|Person hinzufügen')}</B>
            <B primary onClick={() => open('services')}>
              {t('Add service|Leistung hinzufügen')}
            </B>
          </>
        )}
      </Modal>
    )
  return (
    <Form
      title={title}
      label={mode === 'new' ? 'Create appointment|Termin anlegen' : 'Save|Speichern'}
      task={task}
      disabled={!edit && x.start == null}
      action={action}
    >
      {!edit && (
        <>
          {move ? (
            <p>
              {r.name} · {r.serviceName} · {range(r)}
            </p>
          ) : (
            <Field
              label="Service|Leistung"
              value={x.service}
              onChange={(v) => X({ ...x, service: v, staff: team(by(db.services, v))[0].id, start: null })}
              options={catalog.map((s) => [
                s.id,
                s.name + ' · ' + s.duration + ' min · ' + money(db, s.price),
              ])}
            />
          )}
          <Field
            label="Team member|Teammitglied"
            value={x.staff}
            onChange={(v) => X({ ...x, staff: v, start: null })}
            options={[['', t('Choose|Auswählen')], ...names(team(service))]}
            required
          />
          <SlotPicker
            admin
            db={db}
            request={async (data) => ({ values: (await import('./engine.mjs')).query(db, data, true) })}
            x={x}
            X={X}
            original={move ? r : null}
            reload={reload}
          />
        </>
      )}
      {!move && <Contacts x={x} X={X} />}
      {mode === 'new' && (
        <small>
          {t(
            'Staff entries are confirmed immediately. Check past dates carefully.|Team-Einträge werden sofort bestätigt. Vergangene Daten prüfen.',
          )}
        </small>
      )}
      {edit && (
        <small>
          {t(
            'Changing the email address replaces the private link.|Eine neue E-Mail-Adresse ersetzt den privaten Link.',
          )}
        </small>
      )}
    </Form>
  )
}
function Detail({ r: b }) {
  const { db, save, open } = useApp(),
    task = useTask()
  const owner = db.account?.role !== 'staff'
  const act = (action, x = {}) => task.run(() => save(action, x, b.id))
  return (
    <Modal title={b.name}>
      <div class="between">
        <Status v={b.status} />
        <small>
          {b.source === 'web' ? t('Online booking|Online-Buchung') : t('Staff booking|Teambuchung')}
        </small>
      </div>
      <div class="summary">
        <h2>{b.serviceName}</h2>
        <p>
          {longDate(b.date)} · {range(b)} · {db.config.zone}
        </p>
        <p>
          {b.staffName} · {money(db, b.price)}
          {owner && ' · ' + (b.paid ? t('Paid|Bezahlt') : t('Unpaid|Offen'))}
        </p>
      </div>
      <div class="between">
        <div>
          <p>{b.email}</p>
          <p>{b.phone}</p>
        </div>
        {owner && (
          <Tool i="Pencil" label="Edit contact|Kontakt bearbeiten" onClick={() => open('edit', b)} />
        )}
      </div>
      {b.note && <p>{b.note}</p>}
      {active(b) && (
        <>
          {b.status === 'pending' && (
            <B primary disabled={task.busy} onClick={() => act('status', { status: 'confirmed' })}>
              {t('Approve appointment|Termin bestätigen')}
            </B>
          )}
          <div class="row">
            <B i="CalendarDays" onClick={() => open('move', b)}>
              {t('Reschedule|Verschieben')}
            </B>
            <B i="CalendarPlus" onClick={() => calendarFile(db.config, b)}>
              {t('Add to calendar|Zum Kalender')}
            </B>
          </div>
          {owner && (
            <Copy label="Copy private booking link|Privaten Buchungslink kopieren" value={manageLink(b)} />
          )}
          {eventTime(db.config.zone, b) <= Date.now() && (
            <div class="row">
              <B primary onClick={() => act('status', { status: 'completed' })}>
                {t('Complete|Abschließen')}
              </B>
              <B onClick={() => act('status', { status: 'absent' })}>{t('No-show|Nicht erschienen')}</B>
            </div>
          )}
        </>
      )}
      <div class="row">
        {owner && (
          <B i="Wallet" onClick={() => act('paid')}>
            {b.paid ? t('Mark unpaid|Als offen markieren') : t('Mark paid|Als bezahlt markieren')}
          </B>
        )}
        {active(b) ? (
          <B
            cls="danger"
            onClick={() => {
              if (confirm(t('Cancel this appointment?|Termin stornieren?'))) act('cancel')
            }}
          >
            {t('Cancel appointment|Termin stornieren')}
          </B>
        ) : (
          owner && (
            <B
              cls="danger"
              onClick={() => {
                if (
                  confirm(
                    t(
                      'Permanently delete this record and remove it from reports?|Eintrag endgültig löschen und aus Berichten entfernen?',
                    ),
                  )
                )
                  act('erase')
              }}
            >
              {t('Delete record|Eintrag löschen')}
            </B>
          )
        )}
      </div>
      <ErrorBox msg={task.err} />
    </Modal>
  )
}
function Entry({ r, mode }) {
  const { save, db } = useApp(),
    task = useTask(),
    staff = mode === 'staff'
  const [x, X] = useState(
    r
      ? staff
        ? r
        : { ...r, price: (r.price / 100).toFixed(2) }
      : staff
        ? { name: '', role: '', active: true, hours: newHours(), color: db.staff.length % 6 }
        : { name: '', duration: 60, price: '0.00', buffer: 0, description: '', staff: [], active: true },
  )
  const field = (k) => bind(x, X, k)
  function setHours(i, v) {
    X({ ...x, hours: x.hours.map((a, j) => (j === i ? v : a)) })
  }
  async function action() {
    await save(
      mode,
      staff
        ? x
        : {
            ...x,
            duration: +x.duration,
            buffer: +x.buffer,
            description: tidy(x.description),
            price: formPrice(x.price),
          },
    )
  }
  return (
    <Form title={staff ? 'Team member|Teammitglied' : 'Service|Leistung'} task={task} action={action}>
      <Field required label="Name" maxLength={staff ? 64 : 68} {...field('name')} />
      {staff ? (
        <>
          <Field label="Role|Rolle" maxLength={64} {...field('role')} />
          <div class="row">
            {['Purple|Violett', 'Blue|Blau', 'Mint|Mint', 'Orange', 'Pink', 'Grey|Grau'].map((name, i) => (
              <button
                type="button"
                class={'paint tone' + i}
                aria-pressed={i === x.color}
                aria-label={t(name)}
                onClick={() => X({ ...x, color: i })}
              >
                {x.color === i && <I n="Check" />}
              </button>
            ))}
          </div>
          <h3>{t('Weekly availability|Wochenplan')}</h3>
          {x.hours.map((h, i) => {
            const name = format(shift('2026-01-05', i), { weekday: 'short' })
            return (
              <div class="hours">
                <Check label={name} value={!!h} onChange={(v) => setHours(i, v ? [540, 1080] : null)} />
                {h ? (
                  <>
                    {[0, 1].map((k) => (
                      <Field
                        required
                        type="time"
                        aria-label={name + ' ' + t(k ? 'End|Ende' : 'Start')}
                        value={at(h[k])}
                        onChange={(v) => setHours(i, k ? [h[0], minutes(v)] : [minutes(v), h[1]])}
                      />
                    ))}
                  </>
                ) : (
                  <small>{t('Day off|Frei')}</small>
                )}
              </div>
            )
          })}
          <small>
            {t(
              'Changes affect future availability. Existing bookings keep their times.|Änderungen gelten für die Verfügbarkeit. Bereits gebuchte Zeiten bleiben erhalten.',
            )}
          </small>
        </>
      ) : (
        <>
          <Field label="Description|Beschreibung" multiline maxLength={260} {...field('description')} />
          <Field
            label="Price|Preis"
            inputMode="decimal"
            unit={db.config.currency}
            required
            {...field('price')}
          />
          <div class="two">
            <Field
              required
              type="number"
              label="Duration|Dauer"
              min="5"
              max="720"
              unit="min"
              {...field('duration')}
            />
            <Field
              type="number"
              label="Buffer after|Puffer danach"
              min="0"
              max="180"
              required
              unit="min"
              {...field('buffer')}
            />
          </div>
          <h3>{t('Available team|Verfügbares Team')}</h3>
          <small>
            {t('Leave all unchecked to allow anyone on the team.|Keine Auswahl bedeutet das gesamte Team.')}
          </small>
          {db.staff.map((p) => (
            <Check
              label={p.name}
              value={x.staff.includes(p.id)}
              onChange={(v) =>
                X({ ...x, staff: v ? [...x.staff, p.id] : x.staff.filter((k) => k !== p.id) })
              }
            />
          ))}
        </>
      )}
      <Check label="Active|Aktiv" {...field('active')} />
    </Form>
  )
}
function Block({ r }) {
  const { save, focus, db, open } = useApp(),
    task = useTask(),
    [x, X] = useState({
      from: focus,
      to: focus,
      start: 540,
      end: 600,
      reason: '',
      staff: db.staff[0]?.id || '',
    }),
    [full, A] = useState(false)
  if (r)
    return (
      <Modal title="Blocked time|Gesperrte Zeit">
        <p>
          {by(db.staff, r.staff)?.name} · {r.reason}
        </p>
        <b>
          {r.from} – {r.to} · {at(r.start)} – {at(r.end)}
        </b>
        <B onClick={() => task.run(() => save('unblock', {}, r.id))}>{t('Unblock time|Freigeben')}</B>
        <ErrorBox msg={task.err} />
      </Modal>
    )
  return (
    <Form
      title="Block time|Zeit blockieren"
      task={task}
      disabled={!db.staff.length}
      action={() => save('block', full ? { ...x, start: 0, end: 1440 } : x)}
    >
      <Field label="Team member|Teammitglied" required options={names(db.staff)} {...bind(x, X, 'staff')} />
      <div class="two">
        <Field
          label="From|Von"
          type="date"
          required
          value={x.from}
          onChange={(v) => X({ ...x, from: v, to: v > x.to ? v : x.to })}
        />
        <Field label="Through|Bis" type="date" min={x.from} required {...bind(x, X, 'to')} />
      </div>
      <Check label="All day|Ganztägig" value={full} onChange={A} />
      {!full && (
        <div class="two">
          {['start', 'end'].map((k) => (
            <Field
              label={k === 'start' ? 'Start' : 'End|Ende'}
              required
              type="time"
              value={at(x[k])}
              onChange={(v) => X({ ...x, [k]: minutes(v) })}
            />
          ))}
        </div>
      )}
      <Field label="Reason|Grund" maxLength={100} {...bind(x, X, 'reason')} />
      <button class="text" type="button" onClick={() => open('blocks')}>
        {t('View blocked times|Sperrzeiten ansehen')}
      </button>
    </Form>
  )
}
function Settings() {
  const { db, save, open } = useApp(),
    task = useTask(),
    [x, X] = useState(db.config)
  const field = (k) => bind(x, X, k),
    options = (a) => a.map((k) => [k, k])
  const send = () =>
    save('config', {
      ...x,
      intro: tidy(x.intro),
      step: +x.step,
      notice: +x.notice,
      horizon: +x.horizon,
      cutoff: +x.cutoff,
    })
  return (
    <Form title="Settings|Einstellungen" task={task} action={send}>
      <Field label="Business name|Firmenname" required maxLength={90} {...field('name')} />
      <Field label="Public introduction|Begrüßung" multiline maxLength={350} {...field('intro')} />
      <Field
        label="Location or meeting instructions|Ort oder Treffpunkt"
        maxLength={160}
        {...field('address')}
      />
      <Field label="Public contact|Kontakt" maxLength={120} {...field('contact')} />
      <div class="two">
        <Field
          label="Time zone|Zeitzone"
          options={options(['UTC', ...Intl.supportedValuesOf('timeZone')])}
          disabled={!!db.bookings.length}
          {...field('zone')}
        />
        <Field
          label="Currency|Währung"
          options={options('EUR USD GBP PLN TRY AZN CHF CAD AUD INR SEK DKK NOK AED'.split(' '))}
          disabled={!!db.bookings.length}
          {...field('currency')}
        />
      </div>
      <small>
        {t(
          'Set currency and zone before booking. Both lock after the first appointment.|Währung und Zeitzone vor der ersten Buchung wählen. Danach sind sie fest.',
        )}
      </small>
      <div class="two">
        <Field
          label="Start interval|Zeitabstand"
          options={[10, 15, 20, 30, 60].map((k) => [k, k + ' min'])}
          {...field('step')}
        />
        {['notice', 'horizon', 'cutoff'].map((k, i) => (
          <Field
            label={
              [
                'Minimum notice (h)|Vorlauf (Std.)',
                'Book ahead (days)|Vorausbuchung (Tage)',
                'Change cutoff (h)|Änderungsfrist (Std.)',
              ][i]
            }
            type="number"
            required
            min={i === 1 ? 1 : 0}
            max={i === 1 ? 365 : 720}
            {...field(k)}
          />
        ))}
      </div>
      <Check
        label="Confirm online bookings automatically|Online-Termine automatisch bestätigen"
        {...field('auto')}
      />
      <Check label="Enable public bookings|Öffentliche Buchung aktivieren" {...field('published')} />
      {isOpen && (
        <small>
          {t(
            'Check your services and working hours before sharing. After saving, select Booking page to copy your link.|Leistungen und Arbeitszeiten vor dem Teilen prüfen. Nach dem Speichern unter Buchungsseite den Link kopieren.',
          )}
        </small>
      )}
      <p class="note">
        {db.emailEnabled
          ? t('Email delivery configured|E-Mail-Versand eingerichtet')
          : t(
              'Email delivery is off. Share the private link with your client.|E-Mail-Versand aus. Privaten Link direkt teilen.',
            )}{' '}
        {db.mailFailures > 0 &&
          t('Failed deliveries|Fehlgeschlagene Zustellungen') + ' · ' + db.mailFailures}
      </p>
      <a class="text" href={alternate + location.hash}>
        {lang === 'en' ? 'Deutsch' : 'English'}
      </a>
    </Form>
  )
}
function Info({ mode, r }) {
  const { db, open, logout, save, notify, close, refresh, today } = useApp(),
    [q, Q] = useState(''),
    task = useTask()
  if (mode === 'blocks')
    return (
      <Modal title="Blocked times|Sperrzeiten">
        {!db.blocks.length && <Empty>{t('No blocked times|Keine Sperrzeiten')}</Empty>}
        {db.blocks.map((b) => (
          <B onClick={() => open('block', b)}>
            {by(db.staff, b.staff).name} · {b.from} · {at(b.start)} · {b.reason}
          </B>
        ))}
        <B primary onClick={() => open('block')}>
          {t('Block time|Zeit blockieren')}
        </B>
      </Modal>
    )
  if (mode === 'workspace')
    return (
      <Modal title={db.config.name}>
        <p>
          {isDemo
            ? t(
                'This sample workspace is saved in this browser only. Use fictional details. Email delivery is disabled.|Die Demo wird nur in diesem Browser gespeichert. Nur Beispieldaten verwenden. E-Mail-Versand ist deaktiviert.',
              )
            : isOpen
              ? t(
                  'This browser opens your calendar automatically. Bookings are stored on Cloudflare. Clearing cookies or switching browsers will disconnect you. Export records you need to keep.|Dieser Browser öffnet den Kalender automatisch. Buchungen liegen bei Cloudflare. Nach dem Löschen von Cookies oder einem Browserwechsel fehlt der Zugriff. Wichtige Einträge exportieren.',
                )
              : t('Team calendar|Teamkalender')}
        </p>
        {isTeam && (
          <B i="ShieldCheck" onClick={() => open('account')}>
            {t('Account & security|Konto und Sicherheit')}
          </B>
        )}
        {db.account?.role !== 'staff' && (
          <B i="Settings" onClick={() => open('settings')}>
            {t('Settings|Einstellungen')}
          </B>
        )}
        <B
          i="RefreshCw"
          onClick={() =>
            task.run(async () => {
              await refresh()
              close()
              notify(t('Updated|Aktualisiert'))
            })
          }
        >
          {t('Refresh calendar|Aktualisieren')}
        </B>
        <a class="btn" href={base + 'online-booking/'}>
          {t('Booking guide|Buchungshilfe')}
        </a>
        {isDemo ? (
          <B
            cls="danger"
            onClick={() => {
              if (
                confirm(
                  t(
                    'Replace all demo changes with the original samples?|Alle Demo-Änderungen zurücksetzen?',
                  ),
                )
              )
                task.run(() => save('reset'))
            }}
          >
            {t('Reset demo|Demo zurücksetzen')}
          </B>
        ) : isOpen ? (
          <a class="text" href={base + 'demo/'}>
            {t('Explore a sample calendar|Beispielkalender ansehen')}
          </a>
        ) : (
          <B onClick={() => task.run(logout)}>{t('Sign out|Abmelden')}</B>
        )}
        <ErrorBox msg={task.err} />
      </Modal>
    )
  if (mode === 'share')
    return (
      <Modal title="Booking page|Buchungsseite">
        <h2>{db.config.name}</h2>
        {isDemo && (
          <p class="note">
            {t(
              'Demo only. Bookings are visible in this browser. Use sample contact details.|Nur Demo. Buchungen bleiben in diesem Browser. Beispieldaten verwenden.',
            )}
          </p>
        )}
        {!db.config.published && (
          <p>{t('Bookings are paused in Settings.|Buchungen sind in den Einstellungen pausiert.')}</p>
        )}
        {isOpen && !db.config.published ? (
          <B primary i="Settings" onClick={() => open('settings')}>
            {t('Set up booking page|Buchungsseite einrichten')}
          </B>
        ) : (
          <>
            {isOpen && (
              <p>
                {t(
                  'Share this link with customers. They can choose a service and book without an account.|Diesen Link mit Kunden teilen. Sie können ohne Konto eine Leistung auswählen und buchen.',
                )}
              </p>
            )}
            <div class="summary">{location.origin + bookPath}</div>
            <div class="row">
              <a class="btn primary" href={bookPath}>
                {t('Open booking page|Buchungsseite öffnen')}
              </a>
              <Copy value={location.origin + bookPath} />
            </div>
          </>
        )}
      </Modal>
    )
  const search = mode === 'search',
    client = mode === 'client'
  const list = db.bookings
    .filter((b) => (search ? matches(b, q) : client ? b.email === r.email : b.status === 'pending'))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
  return (
    <Modal
      wide
      title={
        client
          ? r.name
          : search
            ? 'Search appointments|Termine suchen'
            : 'Pending approval|Bestätigung ausstehend'
      }
    >
      {search && (
        <Field
          type="search"
          autoFocus
          aria-label={t('Search|Suchen')}
          placeholder={t('Name, email, service…|Name, E-Mail, Leistung…')}
          value={q}
          onChange={Q}
        />
      )}
      {client && (
        <>
          <p>
            {r.email} · {r.phone}
          </p>
          <B
            i="Plus"
            onClick={() => open('new', { name: r.name, email: r.email, phone: r.phone, date: today })}
          >
            {t('Book again|Erneut buchen')}
          </B>
        </>
      )}
      {!list.length && <Empty>{t('No appointments|Keine Termine')}</Empty>}
      {list.map((b) => (
        <BookingRow b={b} />
      ))}
    </Modal>
  )
}
export function Forms({ type, record }) {
  const Component = ['staff', 'services'].includes(type)
    ? Entry
    : ['new', 'move', 'edit'].includes(type)
      ? Editor
      : { detail: Detail, block: Block, settings: Settings }[type] || Info
  return <Component mode={type} r={record} />
}
