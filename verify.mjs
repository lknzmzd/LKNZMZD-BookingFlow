import fs from 'node:fs'
import assert from 'node:assert/strict'
import { guides } from './guides.mjs'
const origin = (process.env.SITE_ORIGIN || 'https://bookingflow.lknzmzd.com').replace(/\/$/, '')
const file = (path) => 'dist' + path + (path.endsWith('/') ? 'index.html' : '')
const read = (path) => fs.readFileSync(file(path), 'utf8')
const { version, build, commit, assets } = JSON.parse(read('/version.json'))
assert.equal(version, JSON.parse(fs.readFileSync('package.json', 'utf8')).version)
assert.match(build, /^[a-f0-9]{20}$/)
assert.equal(assets, '/assets/' + build + '/')
if (commit !== null) assert.match(commit, /^[0-9a-f]{40}$/i)
const headers = read('/_headers')
assert.ok(headers.includes('X-BookingFlow-Build: ' + build))
assert.ok(headers.includes('/assets/*\n  Cache-Control: public, max-age=31536000, immutable'))
assert.ok(headers.split('\n').filter((l) => l.startsWith('/')).length <= 100)
const fresh = (path) =>
  assert.ok(headers.includes('\n' + path + '\n  Cache-Control: no-store'), 'Cacheable entry: ' + path)
for (const route of ['/version.json', '/app.js', '/style.css', '/404.html']) fresh(route)
assert.ok(read('/app.js').includes(assets + 'app.js'))
assert.ok(read('/style.css').includes(assets + 'style.css'))
assert.ok(read(assets + 'style.css').includes(assets + 'font.woff2'))
assert.ok(read(assets + 'app.js').includes(version))
assert.ok(read(assets + 'app.js').includes('/version.json'))
const checkPage = (path, html, app = true) => {
  fresh(path)
  assert.ok(html.includes('name="bookingflow-build" content="' + build + '"'))
  assert.ok(html.includes('href="' + assets + 'style.css"'))
  assert.ok(!html.includes('src="/app.js"'))
  if (app) assert.ok(html.includes('src="' + assets + 'app.js"'))
}
const checkFile = (path) =>
  assert.ok(fs.existsSync(file(path)) && fs.statSync(file(path)).size > 0, 'Missing output ' + path)
for (const name of [
  'app.js',
  'style.css',
  'social.png',
  'logo.svg',
  'font.woff2',
  'licenses.txt',
  '_headers',
  'robots.txt',
  'sitemap.xml',
  '404.html',
])
  checkFile('/' + name)
assert.match(read('/404.html'), /noindex/)
assert.match(read('/_headers'), /Content-Security-Policy/)
assert.ok(read('/robots.txt').includes('Sitemap: ' + origin + '/sitemap.xml'))
assert.ok(!fs.existsSync('dist/review.html'))
const urls = Array.from(read('/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g), (m) => m[1])
const titles = new Set(),
  descriptions = new Set()
assert.equal(urls.length, 16)
assert.equal(new Set(urls).size, 16)
for (const [id] of guides) {
  const path = '/' + (id ? id + '/' : '')
  for (const lang of ['en', 'de']) {
    const page = (lang === 'en' ? '' : '/de') + path
    const canonical = origin + page
    assert.ok(urls.includes(canonical), canonical)
    const html = read(page)
    assert.ok(html.includes('<html lang="' + lang + '">'))
    assert.ok(html.includes('rel="canonical" href="' + canonical + '"'))
    assert.ok(html.includes('property="og:url" content="' + canonical + '"'))
    assert.ok(!html.includes('noindex'))
    assert.match(html, /<h1>[^<]+<\/h1>/)
    for (const alt of ['en', 'de', 'x-default']) {
      const dest = origin + (alt === 'de' ? '/de' : '') + path
      assert.ok(html.includes('hreflang="' + alt + '" href="' + dest + '"'))
    }
    titles.add(html.match(/<title>(.+?)<\/title>/)[1])
    descriptions.add(html.match(/name="description" content="(.+?)"/)[1])
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1])
    assert.equal(schema.url, canonical)
    assert.equal(schema.inLanguage, lang)
    assert.equal(schema['@type'], id ? 'WebPage' : 'WebApplication')
    for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const target = new URL(href, canonical)
      assert.equal(target.origin, origin)
      checkFile(target.pathname)
    }
    checkPage(page, html, !id)
  }
}
assert.equal(titles.size, urls.length)
assert.equal(descriptions.size, urls.length)
const modules = fs.readdirSync('dist' + assets).filter((n) => n.endsWith('.js'))
for (const name of modules) {
  for (const [, chunk] of read(assets + name).matchAll(/["']\.\/([\w.-]+\.js)["']/g))
    checkFile(assets + chunk)
}
console.log(
  'Verified',
  urls.length,
  'localized URLs, metadata, structured data, internal links and',
  modules.length,
  'JavaScript modules.',
)

for (const pre of ['/', '/de/']) {
  for (const [suffix, role] of [
    ['admin/', 'open-desk'],
    ['team/', 'desk'],
    ['demo/', 'demo-desk'],
    ['demo/book/', 'demo-book'],
  ]) {
    const contents = read(pre + suffix)
    checkPage(pre + suffix, contents)
    assert.match(contents, /noindex/)
    assert.ok(contents.includes('data-mode="' + role + '"'))
    assert.ok(!urls.includes(origin + pre + suffix))
  }
  assert.ok(read(pre).includes('data-mode="book"'))
}
assert.ok(!fs.readdirSync('dist').some((f) => f.includes('worker') || f.includes('vars')))
