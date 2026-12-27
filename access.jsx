import { useEffect, useState } from 'preact/hooks'
import {
  t,
  lang,
  base,
  returnToSignIn,
  alternate,
  I,
  B,
  Brand,
  Check,
  Copy,
  Field,
  ErrorBox,
  Modal,
  submit,
  useTask,
  useApp,
  bind,
  auth,
} from './ui.jsx'
import { by } from './engine.mjs'

export function takeLink() {
  const m = location.hash.match(/^#(reset|invite)=([A-Za-z0-9_-]+)$/)
  if (!m) return null
  history.replaceState(null, '', location.pathname)
  return { mode: m[1] === 'invite' ? 'accept' : 'reset', token: m[2] }
}
function Password({ label = 'Password|Passwort', fresh = false, ...props }) {
  const [show, S] = useState(false)
  return (
    <div class="pw">
      <Field
        label={label}
        type={show ? 'text' : 'password'}
        required
        maxLength={256}
        minLength={fresh ? 15 : 1}
        autoComplete={fresh ? 'new-password' : 'current-password'}
        {...props}
      />
      <button
        class="tool"
        aria-label={t(show ? 'Hide password|Passwort ausblenden' : 'Show password|Passwort anzeigen')}
        type="button"
        onClick={() => S(!show)}
      >
        <I n={show ? 'EyeOff' : 'Eye'} />
      </button>
    </div>
  )
}
function NewPassword({ f, F }) {
  return (
    <>
      <Password fresh label="New password|Neues Passwort" {...bind(f, F, 'password')} />
      <small class="pwHint">{t('Use at least 15 characters.|Mindestens 15 Zeichen verwenden.')}</small>
      <Password fresh label="Confirm password|Passwort bestätigen" {...bind(f, F, 'repeat')} />
    </>
  )
}
const match = (f) => {
  if (f.password !== f.repeat) throw Error('Passwords do not match.|Passwörter stimmen nicht überein.')
}
const titles = {
  login: 'Welcome back|Willkommen zurück',
  register: 'Create owner account|Inhaberkonto erstellen',
  forgot: 'Forgot your password?|Passwort vergessen?',
  accept: 'Join the team|Dem Team beitreten',
  reset: 'Reset your password|Passwort zurücksetzen',
  verify: 'Verify your sign-in|Anmeldung bestätigen',
}
const buttons = {
  login: 'Sign in|Anmelden',
  register: 'Create account|Konto erstellen',
  forgot: 'Send reset link|Link senden',
  accept: 'Activate account|Konto aktivieren',
  reset: 'Reset password|Passwort ändern',
  verify: 'Verify code|Code bestätigen',
}
const prompts = {
  login: 'Sign in to your BookingFlow calendar.|Beim BookingFlow-Kalender anmelden.',
  register:
    'Use your one-time setup key to claim this calendar.|Kalender mit dem einmaligen Einrichtungsschlüssel übernehmen.',
  forgot:
    'Enter your account email to request a reset link.|E-Mail-Adresse eingeben, um einen Link anzufordern.',
  accept: 'Use the email address from your invitation.|E-Mail-Adresse aus der Einladung verwenden.',
  reset: 'Choose a new password for your account.|Ein neues Passwort für das Konto wählen.',
  verify:
    'Enter the six-digit code from your authenticator app or one of your recovery codes.|Sechsstelligen App-Code oder Wiederherstellungscode eingeben.',
}
function Code({ value, onChange }) {
  return (
    <Field
      label="Authentication or recovery code|App- oder Wiederherstellungscode"
      required
      autoComplete="one-time-code"
      autoCapitalize="characters"
      spellcheck={false}
      value={value}
      onChange={onChange}
      maxLength={24}
    />
  )
}
const empty = { email: '', password: '', repeat: '', setup: '', remember: false, code: '', current: '' }
export function SignIn({ link, onLogin, initialError }) {
  const [state, S] = useState(null),
    [mode, M] = useState(link?.mode || 'login'),
    [f, F] = useState(empty),
    [challenge, C] = useState(false),
    [message, N] = useState(''),
    task = useTask()
  const load = () =>
    task.run(async () => {
      const info = await auth('state')
      S(info)
      if (!link && !info.registered) M('register')
    })
  useEffect(() => {
    load()
  }, [])
  const show = challenge ? 'verify' : mode,
    fresh = ['register', 'reset', 'accept'].includes(mode)
  function go(m, msg = '') {
    M(m)
    F({ ...empty, email: f.email })
    C(false)
    N(msg)
    task.set('')
  }
  async function action() {
    if (fresh) match(f)
    const data = await auth(mode, {
      email: f.email,
      password: f.password,
      remember: f.remember,
      setup: f.setup,
      code: f.code,
      token: mode === 'reset' || mode === 'accept' ? link?.token : undefined,
    })
    if (data.challenge) {
      C(true)
      return
    }
    if (mode === 'forgot') {
      go(
        'login',
        'If the address is registered, check your inbox for a link valid for 30 minutes.|Bei registrierter Adresse erhalten Sie einen Link für 30 Minuten.',
      )
      return
    }
    if (mode === 'reset' || mode === 'accept') {
      await auth('logout')
      go(
        'login',
        mode === 'accept'
          ? 'Account activated. Sign in to your calendar.|Konto aktiviert. Zum Kalender anmelden.'
          : 'Password updated. Sign in again.|Passwort geändert. Erneut anmelden.',
      )
      return
    }
    await onLogin()
  }
  return (
    <div class="signin">
      <div class="accessHeader">
        <Brand />
        {!link && (
          <a href={alternate + location.hash} class="text">
            <I n="Globe" s={16} />
            {lang === 'en' ? 'Deutsch' : 'English'}
          </a>
        )}
      </div>
      <div class="accessCard stack">
        <span class="accessIcon">
          <I
            n={
              challenge
                ? 'ShieldCheck'
                : mode === 'forgot'
                  ? 'Mail'
                  : mode === 'register' || mode === 'accept'
                    ? 'UserPlus'
                    : 'LockKeyhole'
            }
            s={25}
          />
        </span>
        <div>
          <h1>{t(titles[show])}</h1>
          <p>{t(prompts[show])}</p>
        </div>
        {message && (
          <p class="note" role="status">
            {t(message)}
          </p>
        )}
        {!state && !task.err && <p>{t('Connecting…|Verbinden…')}</p>}
        {state && !state.ready && (
          <p class="note">
            {t(
              'Set OWNER_SETUP_KEY in Cloudflare, then reload to create your account.|OWNER_SETUP_KEY in Cloudflare einrichten und zum Erstellen des Kontos neu laden.',
            )}
          </p>
        )}
        {state?.ready && (
          <form class="stack" onSubmit={submit(task, action)}>
            {challenge ? (
              <Code {...bind(f, F, 'code')} />
            ) : (
              <>
                {mode === 'register' && (
                  <Field
                    label="One-time setup key|Einrichtungsschlüssel"
                    type="password"
                    autoComplete="off"
                    required
                    {...bind(f, F, 'setup')}
                  />
                )}
                {mode !== 'reset' && (
                  <Field
                    label="Email address|E-Mail-Adresse"
                    type="email"
                    placeholder="name@example.com"
                    autoComplete="username"
                    required
                    maxLength={254}
                    {...bind(f, F, 'email')}
                  />
                )}
                {fresh && <NewPassword f={f} F={F} />}
                {mode === 'login' && <Password {...bind(f, F, 'password')} />}
                {['login', 'register'].includes(mode) && (
                  <div class="between">
                    <Check
                      label="Remember me for 30 days|30 Tage angemeldet bleiben"
                      {...bind(f, F, 'remember')}
                    />
                    {mode === 'login' && (
                      <button type="button" class="text" onClick={() => go('forgot')}>
                        {t('Forgot password?|Passwort vergessen?')}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            {mode === 'forgot' && !state.emailEnabled && (
              <p class="note">
                {t(
                  'Email recovery is not configured. Contact the business owner.|E-Mail-Wiederherstellung nicht eingerichtet. Inhaber kontaktieren.',
                )}
              </p>
            )}
            <B primary type="submit" disabled={task.busy || (mode === 'forgot' && !state.emailEnabled)}>
              {t(buttons[show])}
            </B>
            {((mode !== 'login' && mode !== 'register') || challenge) && (
              <button type="button" class="text backSign" onClick={() => go('login')}>
                {t('Back to sign in|Zurück zur Anmeldung')}
              </button>
            )}
          </form>
        )}
        <ErrorBox msg={task.err || (!state && initialError)} />
        {!state && task.err && <B onClick={load}>{t('Retry|Erneut versuchen')}</B>}
        <div class="accessFoot">
          <a class="text" href={base + 'admin/'}>
            {t('Open my calendar without signing in|Eigenen Kalender ohne Anmeldung öffnen')}
          </a>
          <a class="text" href={base}>
            <I n="CalendarDays" s={17} />
            {t('Book an appointment|Termin buchen')}
          </a>
        </div>
      </div>
      <div class="accessLegal">
        LKNZMZD · BookingFlow v{__BF_VERSION__} <a href={base + 'privacy/'}>{t('Privacy|Datenschutz')}</a>
      </div>
    </div>
  )
}
function QR({ uri }) {
  const [src, S] = useState('')
  useEffect(() => {
    let on = true
    import('qrcode')
      .then(async ({ default: qr }) => {
        const url = await qr.toDataURL(uri, { margin: 4, width: 280 })
        if (on) S(url)
      })
      .catch(() => {})
    return () => {
      on = false
    }
  }, [uri])
  return src ? (
    <img
      class="authQR"
      alt={t('Authenticator QR code|QR-Code für Authenticator')}
      width="210"
      height="210"
      src={src}
    />
  ) : null
}
function StaffAccess({ info, update }) {
  const { db } = useApp(),
    task = useTask(),
    [staff, P] = useState(''),
    [email, E] = useState(''),
    [link, L] = useState(null)
  const member = info.members.find((m) => m.staff === staff)
  const options = db.staff.filter(
    (p) => p.active && !info.members.some((m) => m.staff === p.id && m.registered),
  )
  async function invite() {
    const result = await auth('invite', { staff, email })
    L(result)
    P('')
    E('')
    await update()
  }
  const change = (action, id) =>
    task.run(async () => {
      if (!confirm(t('Confirm this access change?|Zugriff wirklich ändern?'))) return
      await auth(action, { staff: id })
      L(null)
      await update()
    })
  return (
    <div class="stack accessBlock">
      <h3>{t('Staff access|Teamzugänge')}</h3>
      <p>
        {t(
          'Each login can schedule visits and block time on one calendar. Reports, payments, exports and business settings stay with the owner.|Jeder Zugang verwaltet Termine und Sperrzeiten in einem Kalender. Berichte, Zahlungen, Exporte und Einstellungen bleiben beim Inhaber.',
        )}
      </p>
      {info.members.map((m) => (
        <div class="between memberRow">
          <div>
            <strong>{by(db.staff, m.staff)?.name}</strong>
            <small>{m.email}</small>
            <small>
              {t(
                !m.registered
                  ? 'Invitation pending|Einladung ausstehend'
                  : !m.enabled
                    ? 'Suspended|Gesperrt'
                    : !by(db.staff, m.staff)?.active
                      ? 'Inactive|Inaktiv'
                      : m.mfa
                        ? 'Active · 2FA|Aktiv · 2FA'
                        : 'Active|Aktiv',
              )}
            </small>
          </div>
          <B
            small
            disabled={task.busy}
            onClick={() => change(!m.registered ? 'withdraw' : m.enabled ? 'suspend' : 'resume', m.staff)}
          >
            {t(
              !m.registered
                ? 'Withdraw|Zurückziehen'
                : m.enabled
                  ? 'Suspend|Sperren'
                  : 'Restore access|Freischalten',
            )}
          </B>
        </div>
      ))}
      {!!options.length ? (
        <form class="stack" onSubmit={submit(task, invite)}>
          <Field
            label="Team calendar|Teamkalender"
            options={[['', t('Select a person|Person auswählen')], ...options.map((p) => [p.id, p.name])]}
            value={staff}
            required
            onChange={(id) => {
              P(id)
              E(info.members.find((m) => m.staff === id)?.email || '')
              L(null)
            }}
          />
          <Field
            type="email"
            label="Staff email|E-Mail des Teammitglieds"
            required
            maxLength={254}
            value={email}
            onChange={E}
          />
          <B i="UserPlus" type="submit" disabled={task.busy} primary>
            {t(
              member
                ? 'Replace invitation|Einladung ersetzen'
                : info.emailEnabled
                  ? 'Send invitation|Einladung senden'
                  : 'Create invitation link|Einladungslink erstellen',
            )}
          </B>
        </form>
      ) : (
        <small>
          {t(
            'Add an active person in Team to invite them.|Zum Einladen zuerst eine aktive Person unter Team hinzufügen.',
          )}
        </small>
      )}
      {link && (
        <div class="stack paper">
          <p>
            {t(
              link.sent
                ? 'Invitation accepted by email provider. Valid for 48 hours.|Versand vom Anbieter angenommen. 48 Stunden gültig.'
                : 'Share this private link directly with the invited person. It expires in 48 hours. No email was sent.|Privaten Link direkt mit der eingeladenen Person teilen. 48 Stunden gültig. Keine E-Mail gesendet.',
            )}
          </p>
          <Copy value={location.origin + link.path} />
        </div>
      )}
      <ErrorBox msg={task.err} />
    </div>
  )
}

export function Account({ team = false }) {
  const { logout, db, open } = useApp(),
    [info, S] = useState(null),
    [mode, M] = useState(''),
    [f, F] = useState(empty),
    [enrol, Set] = useState(),
    [codes, C] = useState(null),
    task = useTask()
  const update = async () => {
    const v = await auth('account')
    if (v.account.id !== db.account.id) return location.reload()
    S(v)
  }
  useEffect(() => {
    task.run(update)
  }, [])
  const go = (m) => {
    M(m)
    F(empty)
    task.set('')
    Set(null)
  }
  async function action() {
    if (mode === 'password') match(f)
    const data = await auth(mode, { current: f.current, password: f.password, code: f.code })
    if (mode === 'begin') {
      Set(data)
      M('confirm')
      F(empty)
      return
    }
    if (mode === 'confirm') {
      Set(null)
      C(data.codes)
      F(empty)
      return
    }
    returnToSignIn()
  }
  const titles = {
    begin: 'Set up two-factor authentication|Zwei-Faktor-Anmeldung einrichten',
    confirm: 'Verify your authenticator|Authenticator bestätigen',
    disable: 'Turn off two-factor authentication|Zwei-Faktor-Anmeldung deaktivieren',
    password: 'Change password|Passwort ändern',
  }
  if (codes)
    return (
      <Modal title="Save recovery codes|Wiederherstellungscodes sichern" onClose={() => returnToSignIn()}>
        <p>
          {t(
            'Two-factor authentication is on. Save these single-use codes somewhere safe before leaving this page. You will need a code if you lose your phone.|Zwei-Faktor-Anmeldung aktiviert. Einmalcodes vor Verlassen der Seite sicher aufbewahren. Bei Verlust des Telefons wird ein Code benötigt.',
          )}
        </p>
        <div class="paper two recovery">
          {codes.map((c) => (
            <code>{c}</code>
          ))}
        </div>
        <Copy label="Copy recovery codes|Codes kopieren" value={codes.join('\n')} />
        <B primary onClick={() => returnToSignIn()}>
          {t('Saved, sign in again|Gespeichert, erneut anmelden')}
        </B>
      </Modal>
    )
  return (
    <Modal
      title={
        team ? 'Staff access|Teamzugänge' : mode ? titles[mode] : 'Account & security|Konto und Sicherheit'
      }
    >
      {!info && !task.err && <p>{t('Loading…|Wird geladen…')}</p>}
      {info &&
        (team && info.members ? (
          <StaffAccess info={info} update={update} />
        ) : mode ? (
          <form class="stack" onSubmit={submit(task, action)}>
            {mode === 'confirm' ? (
              <>
                <p>
                  {t(
                    'Scan the QR code in your authenticator or enter this key manually. Finish within ten minutes.|QR-Code in der App scannen oder Schlüssel manuell eingeben. Innerhalb von zehn Minuten abschließen.',
                  )}
                </p>
                <QR uri={enrol.uri} />
                <code class="authSecret">{enrol.secret}</code>
                <Field
                  label="Six-digit code|Sechsstelliger Code"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  required
                  {...bind(f, F, 'code')}
                />
              </>
            ) : (
              <>
                <Password label="Current password|Aktuelles Passwort" {...bind(f, F, 'current')} />
                {mode === 'password' && <NewPassword f={f} F={F} />}
                {info.account.mfa && <Code {...bind(f, F, 'code')} />}
              </>
            )}
            <small>
              {t(
                'After a security change, sign in again on each device.|Nach einer Sicherheitsänderung auf jedem Gerät neu anmelden.',
              )}
            </small>
            <div class="foot">
              <B disabled={task.busy} onClick={() => go('')}>
                {t('Back|Zurück')}
              </B>
              <B primary type="submit" disabled={task.busy}>
                {t(
                  mode === 'begin'
                    ? 'Continue|Weiter'
                    : mode === 'confirm'
                      ? 'Enable|Aktivieren'
                      : 'Confirm|Bestätigen',
                )}
              </B>
            </div>
          </form>
        ) : (
          <>
            <div class="paper stack">
              <b>{info.account.email}</b>
              <span>
                {t(info.account.role === 'owner' ? 'Business owner|Inhaber' : 'Staff|Team')} ·{' '}
                {info.sessions} {t('active session(s)|aktive Sitzung(en)')}
              </span>
              <small>
                {t('Session ends|Sitzungsende')} · {new Date(info.expires).toLocaleString(lang)}
              </small>
            </div>
            <B i="KeyRound" onClick={() => go('password')}>
              {t('Change password|Passwort ändern')}
            </B>
            <div class="stack accessBlock">
              <h3>{t('Two-factor authentication|Zwei-Faktor-Anmeldung')}</h3>
              <p>
                {info.account.mfa
                  ? t('Enabled. Remaining recovery codes|Aktiv. Verbleibende Wiederherstellungscodes') +
                    ' · ' +
                    info.codes
                  : t(
                      'Require a code from an authenticator app when signing in.|Bei der Anmeldung einen zusätzlichen App-Code verlangen.',
                    )}
              </p>
              {info.account.mfa || info.mfaReady ? (
                <B i="ShieldCheck" onClick={() => go(info.account.mfa ? 'disable' : 'begin')}>
                  {t(
                    info.account.mfa
                      ? 'Disable two-factor authentication|Zwei-Faktor-Anmeldung ausschalten'
                      : 'Set up authenticator|Authenticator einrichten',
                  )}
                </B>
              ) : (
                <p class="note">
                  {t(
                    'Ask the operator to configure MFA_KEY on the Worker.|MFA_KEY im Worker einrichten lassen.',
                  )}
                </p>
              )}
            </div>
            {info.members && (
              <B i="Users" onClick={() => open('access')}>
                {t('Manage staff access|Teamzugänge verwalten')}
              </B>
            )}
            {!info.emailEnabled && (
              <small>
                {t(
                  'Email recovery is currently off. Configure Resend in Cloudflare to enable it.|E-Mail-Wiederherstellung ist aus. Resend in Cloudflare einrichten.',
                )}
              </small>
            )}
            <div class="between accessBlock">
              <B onClick={() => task.run(logout)}>{t('Sign out|Abmelden')}</B>
              <B
                cls="danger"
                disabled={task.busy}
                onClick={() =>
                  task.run(async () => {
                    await auth('logoutAll')
                    returnToSignIn()
                  })
                }
              >
                {t('Sign out everywhere|Überall abmelden')}
              </B>
            </div>
          </>
        ))}
      <ErrorBox msg={task.err} />
    </Modal>
  )
}
