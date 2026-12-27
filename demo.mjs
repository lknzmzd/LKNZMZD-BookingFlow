import { at, local, week, shift, blank, uid, mutate, query, reads } from './engine.mjs'
export function demo() {
  const db = blank()
  Object.assign(db.config, {
    name: 'Studio Forma',
    intro: 'Hair, skin and beauty appointments in the heart of Berlin.',
    address: 'Berlin · Demo studio',
    contact: 'studio@example.com',
    published: true,
  })
  db.staff = [
    ['Sofia Klein', 'Hair stylist'],
    ['Leo Martín', 'Colorist'],
    ['Maya Brooks', 'Skin therapist'],
    ['Nina Weber', 'Nail artist'],
  ].map(([name, role], color) => ({
    id: 'm' + color,
    name,
    role,
    color,
    active: true,
    hours: Array.from({ length: 7 }, () => [480, 1140]),
  }))
  db.services = [
    ['Haircut & style', 60, 6500, 0],
    ['Color & tone', 90, 11000, 1],
    ['Glow facial', 60, 8500, 2],
    ['Gel manicure', 60, 5500, 3],
    ['Blowout', 60, 4800, 0],
    ['Balayage', 120, 15500, 1],
    ['Skin consultation', 60, 6000, 2],
    ['Nail art', 90, 8500, 3],
    ['Cut & blowout', 90, 9500, 0],
    ['Hydra facial', 90, 12500, 2],
    ['Root touch-up', 60, 7000, 1],
    ['Classic manicure', 60, 4200, 3],
  ].map(([name, duration, price, staff], i) => ({
    id: 's' + i,
    name,
    duration,
    price,
    staff: ['m' + staff],
    description: '',
    active: true,
    buffer: 0,
  }))
  const names = [
    'Emma Wilson',
    'Noah Becker',
    'Isla Kim',
    'Ava Martin',
    'Liam Davis',
    'Mia Fischer',
    'Eva Müller',
    'Theo Silva',
    'Sofia Chen',
    'Amelia Clark',
    'Lea Braun',
    'Luca Keller',
    'Ella Rossi',
    'James Park',
    'Mila Young',
    'Max Lewis',
    'Ruby Stone',
    'Hugo Weber',
    'Ivy Walker',
    'Nora Vogel',
    'Lily Green',
    'Alex Diaz',
    'Anna Meier',
    'Ben Scott',
    'Clara Meyer',
    'Lena Hoff',
    'Zoe Young',
    'Oscar Lang',
    'Aria Jones',
    'Sophie King',
    'Felix Stein',
  ]
  const current = local(db.config.zone),
    monday = week(current.date)
  const pattern = [
    [
      [9, 8],
      [11.5, 2],
      [14, 1],
      [16.5, 3],
    ],
    [
      [8.5, 3],
      [10.5, 5],
      [13.5, 4],
      [15.5, 9],
    ],
    [
      [9.5, 2],
      [11, 8],
      [14.5, 7],
      [17, 10],
    ],
    [
      [8.5, 1],
      [10.5, 11],
      [13, 9],
      [15.5, 0],
    ],
    [
      [9, 4],
      [11, 7],
      [13.5, 5],
      [16, 2],
    ],
    [
      [10, 9],
      [12, 0],
      [14, 3],
      [16.5, 8],
    ],
    [
      [9, 3],
      [11, 5],
      [14, 6],
      [16, 0],
    ],
  ]
  for (let j = -1; j < 3; j++) {
    let n = 0
    pattern.forEach((list, k) =>
      list.forEach(([h, index]) => {
        const s = db.services[index],
          p = db.staff[+s.staff[0].slice(1)],
          date = shift(monday, k + j * 7),
          start = h * 60,
          name = names[(n + 31 + j * 6) % names.length],
          past = date < current.date || (date === current.date && start + s.duration <= current.m)
        const stamp = Date.parse(date) - (n + 1) * 3600000
        db.bookings.push({
          id: uid(),
          token: uid(),
          name,
          email: name.replace(' ', '.').toLowerCase() + '@example.com',
          phone: '',
          note: '',
          staff: p.id,
          service: s.id,
          staffName: p.name,
          serviceName: s.name,
          duration: s.duration,
          buffer: 0,
          price: s.price,
          date,
          start,
          status: past ? 'completed' : n % 9 === 1 ? 'pending' : 'confirmed',
          paid: past && n % 7 !== 1,
          created: stamp,
          updated: stamp,
          lang: 'en',
          source: 'web',
        })
        n++
      }),
    )
  }
  return db
}
const key = 'bookingflow-demo-1'
function run(data) {
  const db = JSON.parse(localStorage.getItem(key) || 'null') || demo()
  if (data.action === 'reset') {
    const d = demo()
    localStorage.setItem(key, JSON.stringify(d))
    return d
  }
  const out = reads.includes(data.action)
    ? query(db, data, data.admin)
    : mutate(db, data, data.admin).output
  if (!localStorage.getItem(key) || !reads.includes(data.action))
    localStorage.setItem(key, JSON.stringify(db))
  return Array.isArray(out) ? { values: out } : out
}
export function localDemo(data) {
  return navigator.locks ? navigator.locks.request(key, () => run(data)) : run(data)
}
