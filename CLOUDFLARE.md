# BookingFlow 1.2.1 on Cloudflare

**No app secrets are required.** Use a Worker with static assets and the existing SQLite-backed Durable Object binding. Cloudflare’s normal deployment authorization still applies. The personal calendar needs no login, setup token, database ID or email provider.

## Upgrade or launch

1. Keep the existing Worker name, account, `CALENDAR` binding, `CalendarStore` class and `v1` migration. No database reset or data import is needed. The GitHub integration may deploy automatically on pushes to `main`.
2. Deploy with the settings below. Use the same HTTPS hostname when returning to a calendar. No changes to DNS or runtime secrets are needed for an existing installation with the correct domain.
3. Visit [My calendar](https://bookingflow.lknzmzd.com/admin/). You should immediately see the calendar without a sign-in screen. The root address opens the dashboard when the original team calendar is unpublished. The German dashboard is at `/de/admin/`. Use **Team**, **Services** and **Settings** to customize the defaults.
4. Enable public booking in **Settings** and save. Use **Booking page → Copy link** to share the customer page. The `?book=` parameter selects only the public page. Do not remove it. In another browser, book a test appointment via that link, save the private link and check the appointment in the first browser. The second browser should see its own dashboard at `/admin/`.
5. **Existing v1.1 users** can still open the original private team calendar at [Team](https://bookingflow.lknzmzd.com/team/) using their existing account. A published team calendar stays available to customers at `/`. Keep its existing keys if in use, especially `MFA_KEY`. Personal calendars never inherit the team's permissions, bookings or email sender.

### Check a deployment when Chrome shows an older version

1. Check the latest commit on `main` and its **Workers Builds** result. In Cloudflare, confirm **Deployments** shows the intended version receiving production traffic. Verify the custom domain is attached to this Worker in **Settings → Domains & Routes**.
2. Open [version.json](https://bookingflow.lknzmzd.com/version.json) on the custom domain. Compare `version` with package.json and `commit` with GitHub. The commit comes from `WORKERS_CI_COMMIT_SHA` and can be null on a local build. Compare the `build` field with the HTML response header `X-BookingFlow-Build`. A missing or older manifest warrants checking the deployment, hostname and cache rules before changing anything in the browser.
3. For an old tab created before automatic updates were available, open [the dashboard with a new URL](https://bookingflow.lknzmzd.com/admin/?bfv=1.2.1). On Windows, Ctrl+Shift+R also requests a fresh page. Keep site data and cookies intact. Verify **BookingFlow v1.2.1** in the footer.
4. If a custom Cache Rule overrides response headers, exclude BookingFlow HTML, `/version.json`, `/app.js`, `/style.css` and `/api/*` from forced caching. If necessary, purge affected URLs only. Never purge unrelated projects to refresh one app.

The build places scripts, dynamic imports, styles, fonts and logos under an immutable release directory. HTML, release metadata and the legacy entry points use `Cache-Control: no-store`. The legacy script requests fresh HTML while preserving the original page, query and fragment. The updater does not clear cookies, storage or calendar records. It defers reload while a dialog, login or customer booking form is active. The build remains usable when the release check fails.

### How automatic access works

The Worker sets a random private `__Host-bf-space` cookie (Secure, HttpOnly, SameSite=Strict, up to 365 days renewed on dashboard start). No user-entered key is involved. Calendar data lives in separate Durable Objects on Cloudflare. The public booking ID cannot authorize a management request. No personal-calendar email is sent.

Use a trusted browser profile and allow cookies. Switching profiles, changing hostnames or clearing site data loses automatic access. A published calendar can keep accepting bookings after you lose access. Pause bookings before switching devices. Clearing the cookie does not erase cloud records. There is no automated recovery or account migration for a personal calendar. Use the protected team option if multiple operators need shared access. Monitor request and storage usage, apply appropriate edge rate limits to `/api/open` and `/api/calendar`, and plan for retention and support before broad distribution.

## Worker settings

In [Cloudflare](https://dash.cloudflare.com/), select **Workers & Pages**. Open the existing Worker and its Builds settings. For a new installation, import the GitHub repository as a Worker and enable automatic dependency installation including development and optional dependencies.

| Setting | Value |
|---|---|
| GitHub | [lknzmzd/LKNZMZD-BookingFlow](https://github.com/lknzmzd/LKNZMZD-BookingFlow) |
| Worker name | `lknzmzd-bookingflow` |
| Production branch | `main` |
| Root directory | `/` |
| Build command | `npm run check` |
| Deploy command | `npx wrangler deploy` |
| Build environment | `NODE_VERSION=24` |
| Entry point and assets | `worker.mjs`, `./dist` with `ASSETS` |
| Worker compatibility flag | `nodejs_compat` |
| Durable Object | `CALENDAR` → `CalendarStore`, migration `v1` |
| Custom domain | `bookingflow.lknzmzd.com` |
| Build origin | `SITE_ORIGIN=https://bookingflow.lknzmzd.com` by default |
| Runtime origin | `PUBLIC_ORIGIN` in [wrangler.jsonc](wrangler.jsonc) |

Check **Settings → Domains & Routes**. Keep the existing domain or add the custom domain on the active zone and verify HTTPS. Check existing DNS before adding a route. The repository does not replace DNS records. Only the configured HTTPS origin can use the optional team account and dashboard APIs. If changing hosts, set both origins to the same HTTPS URL without a path or trailing slash, then rebuild and redeploy. Use a separate Worker and separate storage for staging. Disable unused alternate hosts.

## Optional protected team setup

Skip this section and the following team sign-in checks for personal calendars. These settings apply only to the separate, original team calendar. They do not convert personal calendars into team calendars.

### Team runtime secrets

In the Worker's **Settings → Variables and Secrets**, choose **Secret** for each value. Save and deploy the runtime changes. Keep values out of Git, build logs and chat. Generate independent random values for the first two keys, each with at least 32 characters. For example, run `openssl rand -hex 32` separately for each and store the results in your password manager.

| Name | When to set it | Purpose |
|---|---|---|
| `OWNER_SETUP_KEY` | Once, before opening registration | Restricts creation of the single owner. Remove after setup. |
| `MFA_KEY` | Before anyone enables two-factor authentication | Encrypts authenticator secrets. Keep a recoverable, protected copy and keep the same key across releases. |
| `RESEND_API_KEY` | For password resets, emailed invitations and appointment mail | Sending API key from [Resend](https://resend.com/docs/api-reference/emails/send-email) |
| `MAIL_FROM` | With the Resend key | Sender on a verified domain, for example `Bookings <appointments@your-domain.example>`. Replace the placeholder. |

For a new deployment, the Worker can be created before the secrets are added. Account registration stays closed without the setup key. From a signed-in CLI, `npx wrangler secret put OWNER_SETUP_KEY` prompts privately. Repeat with the other names. Verify the Cloudflare account and Worker first. Adding a live secret can publish a Worker version.

### First team sign-in

1. Open [the team dashboard](https://bookingflow.lknzmzd.com/team/) or [the German team dashboard](https://bookingflow.lknzmzd.com/de/team/). Choose a working email address you control, enter the setup key, and create a unique 15–256 character password. Check the email carefully as it will receive recovery links.
2. Sign in again in a separate window. Confirm the right calendar, then remove `OWNER_SETUP_KEY` and any obsolete `ADMIN_TOKEN` from Cloudflare. Setup closes automatically on first registration. Setting a new key cannot reset an owner.
3. In **My account**, choose **Set up authenticator**. Enter the current password, scan the QR code locally or type the manual key in an authenticator app, and verify a six-digit code within ten minutes. Save the eight single-use recovery codes privately before closing. Sign in again with a fresh code. Each person controls their own second factor. Replacing `MFA_KEY` without migrating the encrypted values prevents existing app codes from working. Password reset preserves two-factor verification. There is no bypass for a lost device and lost recovery codes.
4. For a new calendar, set business details, time zone, currency, employees, hours, services, policies and publication in the dashboard. For an existing calendar, check those values before changing them.
5. Under **Team → Staff access**, select an active person and their individual email. The invitation expires in 48 hours. Send it through Resend or copy the link and deliver it directly to the intended person. Replacing or withdrawing an invitation invalidates the old link. Suspending a login revokes its sessions. Suspending login alone keeps the person bookable. Change their availability separately if needed.

### Team email and session checks

- With both mail secrets configured, test **Forgot password?** using a controlled inbox. The response is intentionally generic. The newest link works once for 30 minutes. Successful resets and password changes revoke all sessions. Without email configuration, password recovery is unavailable and private invitation links still work.
- Account emails are sent directly. Check Resend activity and Worker warnings if delivery fails, then request a new link. Avoid click tracking or link rewriting on private emails. The booking queue separately retries failures up to five times and schedules a reminder 24 hours before eligible confirmed visits. Check **Settings** for failed booking emails. Demo data never triggers mail.
- Verify the production cookie `__Host-bf` is Secure, HttpOnly, SameSite=Strict and scoped to `/`. Ordinary sessions expire within 12 hours. **Remember me** sets a 30-day limit. Use it only on a trusted device. Test **Sign out everywhere** from a second browser.
- Verify staff can schedule on their own calendar and cannot access other employees, reports or settings. In a private browser, use fictional details and a controlled inbox to book without signing in. Check one private link, move the appointment and cancel it. Verify the changes on the calendar. Follow the [SEO checklist](SEO.md).

## Verification and operations

```sh
npm ci
npm run release
```

This runs the unit tests, production build, metadata and link checks, a local Worker test with disposable storage and a Wrangler dry run. It does not publish. For a manual release, authenticate with `npx wrangler login`, confirm the account using `npx wrangler whoami`, then run `npx wrangler deploy` from the repository root after verification.

- **Origin error** — Use the configured HTTPS host for the team dashboard. A preview hostname will fail the team origin check. A static-only deployment has no account API.
- **No owner form** — Check the runtime setup secret length, account and environment. If the sign-in form is already visible, the calendar has an owner. First-time setup never recovers an account.
- **Login or registration fails under load** — Inspect Worker and Durable Object errors and CPU usage. Password hashing intentionally requires substantial CPU and memory. Test on the intended plan before rollout. Keep rate limits on authentication and public bookings. Exclude API responses from caching and avoid logging credentials, contact details, cookies, private links or request bodies.
- **Rollback** — Prefer a compatible v1.2 revision. Older versions do not serve personal calendars or their public links. A rollback to 1.0 restores its shared-token model and cannot use the new logins. Restrict access first. Keep the Durable Object and its migration history intact. Code rollback does not revert data. Protect calendar and account backups and test recovery separately.

[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Durable Object migrations](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/) · [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
