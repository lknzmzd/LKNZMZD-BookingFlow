import { useState, useEffect } from 'preact/hooks'
import {
  Brand,
  t,
  base,
  call,
  bookPath,
  deskPath,
  lang,
  alternate,
  isDemo,
  personalBooking,
  I,
  Tool,
  B,
  Field,
  bind,
  Check,
  ErrorBox,
  Status,
  Footer,
  Portrait,
  Copy,
  Pair,
  useTask,
  submit,
  calendarFile,
  manageLink,
  money,
  format,
  longDate,
  range,
  tidy,
} from './ui.jsx'
import { by, local, dates, shift, at, active } from './engine.mjs'
export function Contacts({ x, X }) {
  return (
    <>
      <Field
        label="Full name|Vollständiger Name"
        autoComplete="name"
        required
        maxLength={90}
        {...bind(x, X, 'name')}
      />
      <div class="two">
        <Field
          label="Email|E-Mail"
          autoComplete="email"
          type="email"
          required
          maxLength={180}
          {...bind(x, X, 'email')}
        />
        <Field
          label="Phone · optional|Telefon · optional"
          type="tel"
          autoComplete="tel"
          maxLength={40}
          {...bind(x, X, 'phone')}
        />
      </div>
      <Field
        label="Notes · optional|Hinweise · optional"
        multiline
        maxLength={400}
        {...bind(x, X, 'note')}
      />
    </>
  )
}
export function SlotPicker({ db, x, X, request = call, admin = false, original, reload = 0 }) {
  const c = db.config,
    today = local(c.zone).date,
    start = admin ? null : today,
    end = admin ? null : shift(today, c.horizon)
  const [times, U] = useState(null),
    [err, E] = useState('')
  useEffect(() => {
    let mounted = true
    U(null)
    E('')
    if (!x.service || !x.staff || !x.date) return
    request({
      action: 'slots',
      date: x.date,
      service: x.service,
      staff: x.staff,
      id: original?.id,
      token: admin ? undefined : original?.token,
    })
      .then((data) => {
        if (mounted) {
          U(data.values)
          if (x.start != null && !data.values.includes(x.start)) X({ ...x, start: null })
        }
      })
      .catch((e) => {
        if (mounted) E(e.message)
      })
    return () => {
      mounted = false
    }
  }, [x.staff, x.date, x.service, reload])
  const day = (d) => X({ ...x, date: d, start: null })
  const from = x.date && (!start || x.date >= start) ? x.date : today
  return (
    <>
      <Field
        type="date"
        label={t('Date|Datum') + ' · ' + c.zone}
        value={x.date}
        min={start || undefined}
        max={end || undefined}
        required
        onChange={day}
      />
      {!admin && (
        <div class="dateStrip">
          {dates(from, 5).map((d) => (
            <button type="button" disabled={d > end} aria-pressed={x.date === d} onClick={() => day(d)}>
              {format(d, { weekday: 'short' })}
              <b>{Number(d.slice(8))}</b>
            </button>
          ))}
        </div>
      )}
      <ErrorBox msg={err} />
      {!err &&
        x.staff &&
        x.service &&
        x.date &&
        (times === null ? (
          <small>{t('Checking times…|Zeiten werden geprüft…')}</small>
        ) : times.length ? (
          <div class="slots">
            {times.map((m) => (
              <button type="button" aria-pressed={x.start === m} onClick={() => X({ ...x, start: m })}>
                {at(m)}
              </button>
            ))}
          </div>
        ) : (
          <p class="note">
            {t(
              'No available times. Try another date or team member.|Keine freien Zeiten. Anderen Tag oder andere Person wählen.',
            )}
          </p>
        ))}
    </>
  )
}
const emptyContact = { name: '', phone: '', email: '', note: '' }
export function Customer() {
  const [db, D] = useState(),
    [record, R] = useState(),
    [step, S] = useState(0),
    [x, X] = useState({}),
    [contact, C] = useState(emptyContact),
    [agree, A] = useState(false),
    [reload, U] = useState(0),
    task = useTask()
  useEffect(() => {
    task.run(async () => {
      const data = await call({ action: 'catalog' })
      if (!isDemo && !personalBooking && !location.hash.startsWith('#manage=') && !data.config.published) {
        location.replace(deskPath + location.hash)
        return
      }
      D(data)
      if (location.hash.startsWith('#manage=')) {
        const token = location.hash.slice(8)
        const info = await call({ action: 'lookup', token })
        R({ ...info.booking, token, change: info.change })
        S(3)
      }
    })
    const hash = () => {
      if (!location.hash || location.hash.startsWith('#manage=')) location.reload()
    }
    window.addEventListener('hashchange', hash)
    return () => window.removeEventListener('hashchange', hash)
  }, [])
  const c = db?.config,
    s = db && by(db.services, x.service),
    p = db && by(db.staff, x.staff)
  const available = (service) =>
    db.staff.filter((p) => !service.staff.length || service.staff.includes(p.id))
  const move = step === 4
  function choose(service) {
    const staff = available(service)
    X({ date: local(c.zone).date, service: service.id, staff: staff[0]?.id, start: null })
    S(1)
    task.set('')
  }
  async function action(kind) {
    const data = await call({
      action: kind,
      token: record?.token,
      x:
        kind === 'book'
          ? {
              ...x,
              ...contact,
              note: tidy(contact.note),
              terms: agree,
              price: s.price,
              duration: s.duration,
            }
          : x,
    }).catch((err) => {
      U((n) => n + 1)
      throw err
    })
    const next = { ...data.booking, token: data.token, change: data.change }
    history.replaceState(null, '', manageLink(next))
    window.scrollTo(0, 0)
    R(next)
    S(3)
  }
  function reschedule() {
    if (!by(db.services, record.service) || !by(db.staff, record.staff) || !c.published) {
      task.set(
        'Please contact the business to reschedule.|Für eine Änderung bitte direkt Kontakt aufnehmen.',
      )
      return
    }
    X({ date: record.date, staff: record.staff, service: record.service, start: null })
    S(4)
  }
  return (
    <div
      class="customer"
      data-update-safe={db && !task.busy && (step === 0 || step === 3) ? 'yes' : undefined}
    >
      <header>
        <Brand />
        <div class="row">
          <a href={alternate + location.hash} class="text">
            {lang === 'en' ? 'DE' : 'EN'}
          </a>
          <a href={deskPath} class="btn small">
            <I n="CalendarDays" />
            {isDemo ? t('Demo calendar|Demo-Kalender') : t('My calendar|Mein Kalender')}
          </a>
        </div>
      </header>
      <section class="bookLayout">
        <div class="bookIntro">
          <div class="emblem">
            <I n="CalendarCheck" s={33} />
          </div>
          {isDemo && <span class="demoTag">{t('Demo · this browser only|Demo · nur dieser Browser')}</span>}
          <h1>{c?.name || 'BookingFlow'}</h1>
          <p>
            {c?.intro ||
              t('Choose a service and a time that works for you.|Leistung und passenden Termin auswählen.')}
          </p>
          {c?.address && (
            <div class="row">
              <I n="MapPin" />
              {c.address}
            </div>
          )}
          {c?.contact && (
            <div class="row">
              <I n="Mail" />
              {c.contact}
            </div>
          )}
          {c && (
            <div class="row">
              <I n="Globe" />
              {c.zone}
            </div>
          )}
          {c && (
            <p class="policy">
              {c.cutoff
                ? t(
                    'Change or cancel up to %h before your appointment.|Bis %h vor dem Termin umbuchen oder stornieren.',
                  ).replace('%h', c.cutoff + ' ' + t(c.cutoff === 1 ? 'hour|Stunde' : 'hours|Stunden'))
                : t(
                    'You can change or cancel until the appointment starts.|Bis zum Terminbeginn umbuchen oder stornieren.',
                  )}
            </p>
          )}
        </div>
        <div class="booking paper stack">
          {step < 3 && c && (
            <div class="steps">
              {['Service|Leistung', 'Time|Zeit', 'Details'].map((k, i) => (
                <b class={i <= step ? 'reached' : ''}>
                  {i + 1} {t(k)}
                </b>
              ))}
            </div>
          )}
          {!db && !task.err && <p>{t('Checking availability…|Verfügbarkeit wird geprüft…')}</p>}
          {db && step === 0 && (
            <>
              <h2>{t('Choose a service|Leistung wählen')}</h2>
              {!c.published || !db.services.length ? (
                <p class="note">
                  {t(
                    'Online booking is currently closed. Please contact the business.|Die Online-Buchung ist zurzeit geschlossen. Bitte Kontakt aufnehmen.',
                  )}
                </p>
              ) : (
                db.services.map((v) => (
                  <button class="serviceChoice" onClick={() => choose(v)}>
                    <span>
                      <b>{v.name}</b>
                      {v.description && <p>{v.description}</p>}
                      <small>{v.duration} min</small>
                    </span>
                    <strong>{money(db, v.price)}</strong>
                  </button>
                ))
              )}
            </>
          )}
          {db && (step === 1 || move) && (
            <>
              <div class="between">
                <h2>{move ? t('Reschedule|Verschieben') : s.name}</h2>
                <button
                  class="text"
                  onClick={() => {
                    S(move ? 3 : 0)
                    task.set('')
                  }}
                >
                  {t('Back|Zurück')}
                </button>
              </div>
              {!move ? (
                <div class="staffChoices">
                  {available(s).map((v) => (
                    <button
                      class="row"
                      aria-pressed={v.id === x.staff}
                      onClick={() => X({ ...x, staff: v.id, start: null })}
                    >
                      <Portrait p={v} />
                      {v.name}
                    </button>
                  ))}
                </div>
              ) : (
                <p>
                  {record.serviceName} · {record.staffName}
                </p>
              )}
              <SlotPicker db={db} x={x} X={X} original={move ? record : null} reload={reload} />
              <B
                primary
                disabled={x.start == null || task.busy}
                onClick={() => (move ? task.run(() => action('move')) : S(2))}
              >
                {move ? t('Confirm change|Änderung bestätigen') : t('Continue|Weiter')}
              </B>
            </>
          )}
          {step === 2 && (
            <form class="stack" onSubmit={submit(task, () => action('book'))}>
              <div class="between">
                <h2>{t('Your details|Ihre Angaben')}</h2>
                <button
                  type="button"
                  class="text"
                  onClick={() => {
                    S(1)
                    task.set('')
                  }}
                >
                  {t('Change time|Zeit ändern')}
                </button>
              </div>
              <div class="summary">
                <b>
                  {s.name} · {money(db, s.price)}
                </b>
                <p>
                  {p.name} · {s.duration} min
                </p>
                <p>
                  {longDate(x.date)} · {at(x.start)} · {c.zone}
                </p>
              </div>
              <Contacts x={contact} X={C} />
              <Check
                label="I agree to the cancellation window and to my details being used for this booking.|Ich akzeptiere die Stornofrist und die Verwendung meiner Daten für die Buchung."
                value={agree}
                onChange={A}
              />
              <a target="_blank" rel="noopener" class="text" href={base + 'privacy/'}>
                {t('Privacy information|Datenschutzhinweise')}
              </a>
              <B type="submit" primary disabled={!agree || task.busy}>
                {c.auto ? t('Confirm booking|Termin bestätigen') : t('Request appointment|Termin anfragen')}
              </B>
            </form>
          )}
          {step === 3 && record && (
            <>
              <Status v={record.status} />
              <h2>{record.serviceName}</h2>
              <div class="summary">
                <b>
                  {longDate(record.date)} · {range(record)}
                </b>
                <p>
                  {record.staffName} · {money(db, record.price)}
                </p>
                <p>
                  {record.name} · {record.email}
                </p>
              </div>
              {record.status === 'pending' && (
                <p>
                  {t('Your request is waiting for staff approval.|Ihre Anfrage wartet auf Bestätigung.')}
                </p>
              )}
              {active(record) && (
                <>
                  <p class="note">
                    {t(
                      'Save the private link below. Anyone with it can view this reservation and request changes.|Privaten Link speichern. Wer ihn besitzt, kann den Termin einsehen und ändern.',
                    )}
                  </p>
                  <div class="row">
                    <Copy value={manageLink(record)} label="Copy private link|Privaten Link kopieren" />
                    <B i="CalendarPlus" onClick={() => calendarFile(c, record)}>
                      {t('Add to calendar|Zum Kalender')}
                    </B>
                  </div>
                  {record.change ? (
                    <div class="row">
                      <B onClick={reschedule}>{t('Reschedule|Verschieben')}</B>
                      <B
                        cls="danger"
                        disabled={task.busy}
                        onClick={() => {
                          if (confirm(t('Cancel this appointment?|Diesen Termin stornieren?')))
                            task.run(() => action('cancel'))
                        }}
                      >
                        {t('Cancel appointment|Termin stornieren')}
                      </B>
                    </div>
                  ) : (
                    <p>
                      {t(
                        'Contact the business for further changes.|Für Änderungen direkt Kontakt aufnehmen.',
                      )}
                    </p>
                  )}
                </>
              )}
              <a
                href={bookPath}
                class="text"
                onClick={(e) => {
                  e.preventDefault()
                  history.replaceState(null, '', bookPath)
                  location.reload()
                }}
              >
                {t('Book another appointment|Weiteren Termin buchen')}
              </a>
            </>
          )}
          <ErrorBox msg={task.err} />
        </div>
      </section>
      <Footer />
    </div>
  )
}
