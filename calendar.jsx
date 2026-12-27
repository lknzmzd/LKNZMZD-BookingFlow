import { useState, useEffect, useRef } from 'preact/hooks'
import { t, date, format, longDate, useApp, B, Tool, I, range, Portrait, Field, Status } from './ui.jsx'
import { shift, month, week, weekday, dates, local, by, at, pad, active } from './engine.mjs'
const short = (d) => format(d, { weekday: 'short' }).replace('.', '')
const monthTitle = (d) => format(d, { month: 'long', year: 'numeric' })
function Arrows({ move }) {
  return (
    <div class="arrows">
      <Tool i="ChevronLeft" label="Previous|Zurück" onClick={() => move(-1)} />
      <Tool i="ChevronRight" label="Next|Weiter" onClick={() => move(1)} />
    </div>
  )
}
export function Mini() {
  const { focus, today, select, view } = useApp()
  const [d, D] = useState(focus)
  useEffect(() => D(focus), [focus])
  const start = week(month(d)),
    days = dates(start, shift(start, 35) < month(d, 1) ? 42 : 35)
  return (
    <section class="mini">
      <div class="between">
        <b>{monthTitle(d)}</b>
        <Arrows move={(n) => D(month(d, n))} />
      </div>
      <div class="dates">
        {days.slice(0, 7).map((a) => (
          <span>{short(a)[0]}</span>
        ))}
        {days.map((x) => (
          <button
            class={
              (x === today ? 'today ' : '') +
              (x === focus ? 'focus ' : '') +
              (x.slice(0, 7) !== d.slice(0, 7) ? 'outside ' : '') +
              (view === 'week' && week(focus) === week(x) ? 'inweek' : '')
            }
            title={longDate(x)}
            onClick={() => select(x)}
          >
            <b>{+x.slice(8)}</b>
          </button>
        ))}
      </div>
    </section>
  )
}
export function TeamList() {
  const { db, selected, pick, open } = useApp()
  return (
    <div class="teamList">
      <div class="between">
        <h3>{t('Team calendars|Teamkalender')}</h3>
        {db.account?.role !== 'staff' && (
          <Tool
            label="Add team member|Teammitglied hinzufügen"
            i="Plus"
            size={16}
            onClick={() => open('staff')}
          />
        )}
      </div>
      {db.staff.map((p) => (
        <button class={'teamItem tone' + p.color} aria-pressed={selected(p.id)} onClick={() => pick(p.id)}>
          <b class="tick">{selected(p.id) && <I n="Check" s={13} />}</b>
          <Portrait p={p} size={25} />
          <span>{p.name}</span>
        </button>
      ))}
    </div>
  )
}
// Within each connected group of overlapping intervals, reuse lanes as soon as possible.
export function lanes(events) {
  let group = [],
    ends = [],
    last = 0
  const result = []
  function flush() {
    for (const b of group) result.push({ ...b, count: ends.length })
    group = []
    ends = []
  }
  for (const b of events.sort((a, b) => a.start - b.start || b.duration - a.duration)) {
    if (b.start >= last) flush()
    let lane = ends.findIndex((e) => e <= b.start)
    if (lane === -1) lane = ends.length
    ends[lane] = b.start + b.duration
    last = Math.max(last, ends[lane])
    group.push({ ...b, lane })
  }
  flush()
  return result
}
function MonthGrid({ days, get }) {
  const { today, focus, select, open } = useApp()
  return (
    <section class="monthGrid">
      {days.slice(0, 7).map((x) => (
        <b class="dayName">{short(x)}</b>
      ))}
      {days.map((d) => {
        const events = get(d)
        return (
          <div
            class={
              'monthCell ' +
              (today === d ? 'now ' : '') +
              (d.slice(0, 7) === focus.slice(0, 7) ? '' : 'outside')
            }
          >
            <button class="dayNum" onClick={() => select(d, 'day')}>
              {Number(d.slice(8))}
            </button>
            {events.slice(0, 3).map((b) => (
              <button class={'chip tone' + b.color} onClick={() => open(b.block ? 'block' : 'detail', b)}>
                {at(b.start)} {b.name}
              </button>
            ))}
            {events.length > 3 && (
              <button class="more" onClick={() => select(d, 'day')}>
                +{events.length - 3} {t('more|weitere')}
              </button>
            )}
            {events.length > 0 && (
              <button class="tinyCount" onClick={() => select(d, 'day')}>
                {events.length}
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
}
function Timeline({ days, get, clock }) {
  const { open, select, db, view, today, selected } = useApp()
  const groups = days.map((d) => ({ d, events: lanes(get(d)) }))
  const items = groups.flatMap((g) => g.events)
  const times = db.staff.filter((p) => selected(p.id)).flatMap((p) => p.hours.filter(Boolean))
  const start = Math.floor(
    Math.min(
      480,
      ...items.filter((b) => !b.block || b.duration !== 1440).map((b) => b.start),
      ...times.map((h) => h[0]),
    ) / 60,
  )
  const end = Math.ceil(
    Math.max(
      1140,
      ...items.filter((b) => !b.block || b.duration !== 1440).map((b) => b.start + b.duration),
      ...times.map((h) => h[1]),
    ) / 60,
  )
  const hours = Array.from({ length: end - start }, (_, i) => start + i)
  const offset = formatTimeZone(db.config.zone)
  const top = (m) => ((m / 60 - start) * 100) / (end - start) + '%'
  return (
    <div class={'weekGrid ' + view} style={{ '--n': days.length, '--hours': hours.length }}>
      <div class="weekHead">
        <div class="offset" title={db.config.zone}>
          {offset}
        </div>
        {days.map((d) => (
          <button onClick={() => select(d, 'day')} class={d === today ? 'now' : ''}>
            <span>{format(d, { weekday: view === 'day' ? 'long' : 'short' }).replace('.', '')}</span>
            <b>{+d.slice(8)}</b>
          </button>
        ))}
      </div>
      <div class="weekBody">
        <div class="scale">
          {hours.map((h) => (
            <span>{pad(h)}:00</span>
          ))}
        </div>
        {groups.map(({ d, events }) => {
          const people = db.staff.filter((p) => p.active && selected(p.id))
          return (
            <div class={'column ' + (d === today ? 'now' : '')}>
              {hours.map((h) => (
                <button
                  tabIndex="-1"
                  aria-label={longDate(d) + ' ' + at(h * 60)}
                  class="cell"
                  onClick={(e) => {
                    const box = e.currentTarget.getBoundingClientRect()
                    const start = h * 60 + ((e.clientY - box.top) / box.height > 0.5 ? 30 : 0)
                    open('new', { date: d, start, staff: people.length === 1 ? people[0].id : '' })
                  }}
                />
              ))}
              {events.map((b) => {
                const compact = b.duration < 55 || b.count > 1
                if (b.block && b.duration === 1440)
                  b = { ...b, start: start * 60, duration: (end - start) * 60 }
                const title =
                  b.name + ' · ' + range(b) + ' · ' + (b.block ? '' : b.serviceName + ' · ') + b.staffName
                return (
                  <button
                    aria-label={title}
                    title={title}
                    class={
                      'appt tone' +
                      b.color +
                      (b.block ? ' blocked' : '') +
                      (compact ? ' compact' : '') +
                      (b.duration >= 85 ? ' large' : '')
                    }
                    style={{
                      top: 'calc(' + top(b.start) + ' + 2px)',
                      height: 'calc(' + ((b.duration / 60) * 100) / (end - start) + '% - 4px)',
                      left: 'calc(' + (100 * b.lane) / b.count + '% + 4px)',
                      width: 'calc(' + 100 / b.count + '% - 8px)',
                    }}
                    onClick={() => open(b.block ? 'block' : 'detail', b)}
                  >
                    <b>{b.name}</b>
                    {b.duration >= 35 && <span>{b.block ? b.staffName : b.serviceName}</span>}
                    {b.duration >= 55 && <small>{range(b)}</small>}
                    {b.status === 'pending' && b.count === 1 && (
                      <i title={t('Awaiting confirmation|Unbestätigt')}>
                        <I n="Clock3" s={13} />
                      </i>
                    )}
                  </button>
                )
              })}
              {d === today && clock.m >= start * 60 && clock.m < end * 60 && (
                <div class="current" style={{ top: top(clock.m) }} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
function formatTimeZone(zone) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: zone,
    timeZoneName: 'shortOffset',
  }).formatToParts(new Date())
  return parts.find((x) => x.type === 'timeZoneName').value
}
export function Calendar() {
  const { db, focus, today, select, view, selected, open, clock, omit, filter, hide, choose } = useApp()
  const [popup, P] = useState(false),
    anchor = useRef()
  useEffect(() => {
    const close = (e) => {
      if (!anchor.current?.contains(e.target)) P(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  const days =
    view === 'day' ? [focus] : view === 'week' ? dates(week(focus), 7) : dates(week(month(focus)), 42)
  function move(i) {
    select(view === 'month' ? month(focus, i) : shift(focus, i * (view === 'day' ? 1 : 7)))
  }
  const get = (d) => {
    const wanted = (b) =>
      b.date === d && selected(b.staff) && (filter ? b.status === filter : b.status !== 'cancelled')
    const regular = db.bookings
      .filter(wanted)
      .map((b) => ({ ...b, color: by(db.staff, b.staff)?.color || 0 }))
    const blocks = filter
      ? []
      : db.blocks
          .filter((b) => d >= b.from && d <= b.to && selected(b.staff))
          .map((b) => ({
            ...b,
            block: true,
            color: 5,
            duration: b.end - b.start,
            name: b.reason || t('Time off|Abwesenheit'),
            staffName: by(db.staff, b.staff)?.name,
          }))
    return [...regular, ...blocks].sort((a, b) => a.start - b.start)
  }
  const title =
    view === 'day'
      ? longDate(focus)
      : view === 'week' && days[0].slice(0, 7) !== days.at(-1).slice(0, 7)
        ? format(days[0], { month: 'short' }) + ' – ' + format(days[6], { month: 'short', year: 'numeric' })
        : monthTitle(focus)
  return (
    <>
      <div class="toolbar">
        <div class="row">
          <B small onClick={() => select(today)}>
            {t('Today|Heute')}
          </B>
          <Arrows move={move} />
          <h2>{title}</h2>
        </div>
        <div class="row">
          <div class="switch">
            {[
              ['day', 'Day|Tag'],
              ['week', 'Week|Woche'],
              ['month', 'Month|Monat'],
            ].map(([v, n]) => (
              <button aria-pressed={view === v} onClick={() => select(focus, v)}>
                {t(n)}
              </button>
            ))}
          </div>
          <div class="pop" ref={anchor}>
            <Tool
              cls={'border ' + (filter || omit.length ? 'on' : '')}
              i="SlidersHorizontal"
              label="Filter calendar|Kalender filtern"
              onClick={() => P(!popup)}
            />
            {popup && (
              <div class="popup stack">
                <Field
                  label="Status"
                  value={filter}
                  onChange={choose}
                  options={[
                    ['', t('All except cancelled|Alle außer storniert')],
                    ['pending', t('Pending|Angefragt')],
                    ['confirmed', t('Confirmed|Bestätigt')],
                    ['completed', t('Completed|Abgeschlossen')],
                    ['absent', t('No-show|Nicht erschienen')],
                    ['cancelled', t('Cancelled|Storniert')],
                  ]}
                />
                <TeamList />
                <B
                  small
                  onClick={() => {
                    hide([])
                    choose('')
                    P(false)
                  }}
                >
                  {t('Reset filters|Filter zurücksetzen')}
                </B>
              </div>
            )}
          </div>
        </div>
      </div>
      {view === 'month' ? (
        <MonthGrid days={days} get={get} />
      ) : (
        <Timeline days={days} get={get} clock={clock} />
      )}
      <div class="under">
        <span>{db.config.zone}</span>
        <button class="text" onClick={() => open('block')}>
          <I n="CalendarOff" s={16} />
          {t('Block time|Zeit blockieren')}
        </button>
      </div>
    </>
  )
}
