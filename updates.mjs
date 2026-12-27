// The only thing we replace on upgrade is the current document. The
// persistent calendar cookie, local demo storage and booking links survive.
export function watchRelease(win, current) {
  const doc = win.document
  const startup = new URL(win.location.href)
  const target = startup.searchParams.get('bfv')
  if (target === current) {
    startup.searchParams.delete('bfv')
    win.history.replaceState(win.history.state, '', startup.href)
  }
  let pending = null
  let checking = false
  let leaving = false

  function apply() {
    if (!pending || leaving || doc.hidden) return
    if (!doc.querySelector('[data-update-safe="yes"]') || doc.querySelector('dialog[open]')) return
    if (doc.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) return

    const url = new URL(win.location.href)
    if (url.searchParams.get('bfv') === pending) return
    url.searchParams.set('bfv', pending)
    leaving = true
    win.location.replace(url.href)
  }

  async function check() {
    if (doc.hidden || checking || leaving) return
    checking = true
    try {
      const response = await win.fetch('/version.json', {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
      })
      if (!response.ok) return
      const { build } = await response.json()
      if (typeof build !== 'string' || !/^[0-9a-f]{20}$/.test(build)) return
      pending = build !== current ? build : null
      apply()
    } catch {
      // A rollout or network interruption must never break an active calendar.
    } finally {
      checking = false
    }
  }

  // A visibility change, a tab restored from history, or a long-running
  // session can all encounter a newer release. Defer while editing.
  win.addEventListener('pageshow', check)
  win.addEventListener('focus', check)
  doc.addEventListener('visibilitychange', check)
  win.setInterval(check, 120000)
  win.setInterval(() => {
    if (pending) apply()
  }, 5000)
  return check
}
