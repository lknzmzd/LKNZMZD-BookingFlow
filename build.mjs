import fs from 'node:fs'
import { build } from 'esbuild'
import * as L from 'lucide'
import sharp from 'sharp'
import { guides } from './guides.mjs'
import { tr } from './engine.mjs'
const origin = (process.env.SITE_ORIGIN || 'https://bookingflow.lknzmzd.com').replace(/\/$/, '')
if (!/^https:\/\/[a-z\d][a-z\d.-]*[a-z\d]$/i.test(origin))
  throw Error('Use an HTTPS origin without a path.')
const preview = process.argv.includes('--demo')
const dist = 'dist'
fs.rmSync(dist, { recursive: true, force: true })
const write = (name, body) => {
  const path = dist + '/' + name
  fs.mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true })
  fs.writeFileSync(path, body)
}
write('logo.svg', fs.readFileSync('logo.svg'))
write(
  'font.woff2',
  fs.readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'),
)
write(
  'licenses.txt',
  [
    '@fontsource-variable/inter/LICENSE',
    'lucide/LICENSE',
    'preact/LICENSE',
    'qrcode/license',
    'dijkstrajs/LICENSE.md',
    'otpauth/LICENSE.md',
    '@noble/hashes/LICENSE',
  ]
    .map((p) => p + '\n' + fs.readFileSync('node_modules/' + p, 'utf8'))
    .join('\n\n'),
)
await build({
  entryPoints: ['app.jsx', 'style.css'],
  bundle: true,
  external: ['/font.woff2'],
  splitting: true,
  jsx: 'automatic',
  jsxImportSource: 'preact',
  minify: true,
  format: 'esm',
  target: ['es2022'],
  outdir: dist,
  legalComments: 'eof',
})
const icons =
  'CalendarDays ListChecks Users Layers Contact ChartColumn Settings ChevronsUpDown Menu Bell Search Link Plus SlidersHorizontal Check ChevronLeft ChevronRight ChevronDown Clock3 CalendarOff Inbox X Download CalendarCheck MapPin Mail Globe CalendarPlus Copy Wallet Pencil List RefreshCw CircleHelp LockKeyhole ShieldCheck KeyRound UserPlus Eye EyeOff'.split(
    ' ',
  )
const sprite =
  '<svg aria-hidden="true" width="0" height="0" class="sprite" xmlns="http://www.w3.org/2000/svg">' +
  icons
    .map(
      (n) =>
        '<symbol id="i-' +
        n +
        '" viewBox="0 0 24 24">' +
        L[n][2]
          .map(
            ([tag, props]) =>
              '<' +
              tag +
              ' ' +
              Object.entries(props)
                .map(([k, v]) => k + '="' + v + '"')
                .join(' ') +
              '/>',
          )
          .join('') +
        '</symbol>',
    )
    .join('') +
  '</svg>'
const cover = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="DejaVu Sans,sans-serif"><rect width="1200" height="630" fill="#f1efff"/><text x="78" y="146" font-size="31" font-weight="bold" fill="#6245e6">LKNZMZD</text><text x="72" y="292" font-size="96" font-weight="bold" fill="#17202e">BookingFlow</text><text x="76" y="393" fill="#48576e" font-size="40">Book appointments.</text><text x="76" y="456" fill="#48576e" font-size="40">Manage your calendar.</text><g transform="translate(738 85) scale(10.2)">${fs
    .readFileSync('logo.svg', 'utf8')
    .replace(/<svg[^>]*>/, '')
    .replace('</svg>', '')}</g></svg>`,
)
await sharp(cover).png({ palette: true }).toFile('dist/social.png')
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
const url = (lang, id) => (lang === 'de' ? '/de/' : '/') + (id ? id + '/' : '')
const urls = []
for (const lang of ['en', 'de']) {
  const t = (s) => tr(s, lang),
    home = url(lang, ''),
    alt = lang === 'de' ? 'en' : 'de'
  for (const [id, title, desc, h1, p1, h2, p2, cta] of guides) {
    const path = url(lang, id),
      canonical = origin + path,
      name = t(title) + ' | LKNZMZD BookingFlow'
    const content = `<article class="guide"><div class="guideTop"><a class="brand" href="${home}"><img width="35" height="36" src="/logo.svg" alt="">BookingFlow</a><a href="${url(alt, id)}" lang="${alt}">${lang === 'de' ? 'English' : 'Deutsch'}</a></div>
 <div class="guideBox"><h1>${t(title)}</h1><p>${t(desc)}</p><a class="btn primary" href="${home}${cta || ''}">${t('Open BookingFlow|BookingFlow öffnen')}</a>
 <h2>${t(h1)}</h2><p>${t(p1)}</p><h2>${t(h2)}</h2><p>${t(p2)}</p>
 <h2>${t('More from BookingFlow|Weitere Funktionen')}</h2><div class="links">${guides
   .filter((g) => g[0] !== id)
   .map((g) => '<a href="' + url(lang, g[0]) + '">' + t(g[1]) + '</a>')
   .join(
     '',
   )}</div></div><footer>LKNZMZD · BookingFlow 1.2 · <a href="/licenses.txt">${t('Licenses|Lizenzen')}</a></footer></article>`
    const json = {
      '@context': 'https://schema.org',
      '@type': id ? 'WebPage' : 'WebApplication',
      name: id ? t(title) : 'BookingFlow',
      url: canonical,
      description: t(desc),
      inLanguage: lang,
      publisher: { '@type': 'Organization', name: 'LKNZMZD' },
      ...(!id
        ? {
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'Any',
            softwareVersion: '1.2.0',
          }
        : {}),
    }
    const meta = ['en', 'de', 'x-default']
      .map((l) => '<link rel="alternate" hreflang="' + l + '" href="' + origin + url(l, id) + '">')
      .join('')
    const body = id
      ? content
      : sprite +
        '<div id="root"></div><details class="guideLink"><summary>' +
        t('BookingFlow guides|BookingFlow-Ratgeber') +
        '</summary>' +
        content +
        '</details><noscript>' +
        t('Enable JavaScript to book an appointment.|JavaScript aktivieren, um einen Termin zu buchen.') +
        '</noscript>'
    const html = `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(name)}</title><meta name="description" content="${escape(t(desc))}"><link rel="canonical" href="${canonical}">${meta}<link rel="preload" href="/font.woff2" as="font" type="font/woff2" crossorigin><link rel="icon" href="/logo.svg"><link rel="stylesheet" href="/style.css"><meta name="theme-color" content="#6245e6"><meta property="og:url" content="${canonical}"><meta property="og:site_name" content="BookingFlow"><meta property="og:title" content="${escape(name)}"><meta property="og:type" content="website"><meta property="og:description" content="${escape(t(desc))}"><meta property="og:image" content="${origin}/social.png"><meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${JSON.stringify(json)}</script>${id ? '' : '<script type="module" src="/app.js"></script>'}</head><body>${body}</body></html>`
    const mode = preview ? 'demo-desk' : 'book'
    write(path.slice(1) + 'index.html', html.replace('<body>', '<body data-mode="' + mode + '">'))
    if (!id)
      for (const [dir, role] of [
        ['admin', preview ? 'demo-desk' : 'open-desk'],
        ['team',preview?'demo-desk':'desk'],
        ['demo', 'demo-desk'],
        ['demo/book', 'demo-book'],
      ]) {
        const head =
          '<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">'
        write(
          home.slice(1) + dir + '/index.html',
          html.slice(0, html.indexOf('<link rel="canonical"')) +
            head +
            '<link rel="stylesheet" href="/style.css"><link rel="icon" href="/logo.svg"><script type="module" src="/app.js"></script></head><body data-mode="' +
            role +
            '">' +
            sprite +
            '<div id="root"></div></body></html>',
        )
      }
    urls.push(canonical)
  }
}
write(
  '404.html',
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>Page not found | BookingFlow</title><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><main class="empty"><h1>Page not found</h1><a class="btn primary" href="/">Open BookingFlow</a></main></html>',
)
write(
  'sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => '<url><loc>' + u + '</loc></url>').join('\n') +
    '\n</urlset>',
)
write('robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n')
write(
  '_headers',
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; base-uri 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; form-action 'none'
/font.woff2
  Cache-Control: public, max-age=604800
`,
)
console.log('Built', urls.length, 'localized pages for', origin)
