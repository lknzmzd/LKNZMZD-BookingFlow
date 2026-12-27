# BookingFlow 1.1 • Cloudflare deployment

Use **Workers with static assets**. The Worker serves the site and API together. One SQLite-backed Durable Object stores this business's calendar and accounts.

## If you already run version 1.0

**Keep the existing Worker and its storage.** Set a fresh `OWNER_SETUP_KEY` in the Worker’s runtime secrets before deploying if possible. A Git integration tracking `main` can start the build as soon as the release lands. If it already deployed, add the key now and refresh the admin page. Published calendars continue to accept public appointments during owner setup. Until the key is configured and the owner is registered, nobody can enter the new dashboard.

- Preserve `CALENDAR`, `CalendarStore`, the `v1` migration and the object name `main` in the same Cloudflare account. The new account tables are created alongside the existing data on first use. There is no import or new database ID. Record the current deployment and confirm your recovery plan before upgrading.
- Retire the shared `ADMIN_TOKEN`. Version 1.1 rejects it for both sign-in and first-owner registration. Close old dashboard tabs and update any clients relying on the old authorization header.
- Existing appointment links and business settings remain in the same calendar. Each team member needs a separate invitation for dashboard access.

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

Check **Settings → Domains & Routes**. Keep the existing domain or add the custom domain on the active zone and verify HTTPS. Check existing DNS before adding a route. The repository does not replace DNS records. Only the exact configured HTTPS origin can use the live account and dashboard APIs. If changing hosts, set both origins to the same HTTPS URL without a path or trailing slash, then rebuild and redeploy. Use a separate Worker and separate storage for staging. Disable unused alternate hosts.

## Runtime secrets

In the Worker's **Settings → Variables and Secrets**, choose **Secret** for each value. Save and deploy the runtime changes. Keep values out of Git, build logs and chat. Generate independent random values for the first two keys, each with at least 32 characters. For example, run `openssl rand -hex 32` separately for each and store the results in your password manager.

| Name | When to set it | Purpose |
|---|---|---|
| `OWNER_SETUP_KEY` | Once, before opening registration | Restricts creation of the single owner. Remove after setup. |
| `MFA_KEY` | Before anyone enables two-factor authentication | Encrypts authenticator secrets. Keep a recoverable, protected copy and keep the same key across releases. |
| `RESEND_API_KEY` | For password resets, emailed invitations and appointment mail | Sending API key from [Resend](https://resend.com/docs/api-reference/emails/send-email) |
| `MAIL_FROM` | With the Resend key | Sender on a verified domain, for example `Bookings <appointments@your-domain.example>`. Replace the placeholder. |

For a new deployment, the Worker can be created before the secrets are added. Account registration stays closed without the setup key. From a signed-in CLI, `npx wrangler secret put OWNER_SETUP_KEY` prompts privately. Repeat with the other names. Verify the Cloudflare account and Worker first. Adding a live secret can publish a Worker version.

## First sign-in and team setup

1. Open [the dashboard](https://bookingflow.lknzmzd.com/admin/) or [the German dashboard](https://bookingflow.lknzmzd.com/de/admin/). Choose a working email address you control, enter the setup key, and create a unique 15–256 character password. Check the email carefully as it will receive recovery links.
2. Sign in again in a separate window. Confirm the right calendar, then remove `OWNER_SETUP_KEY` and any obsolete `ADMIN_TOKEN` from Cloudflare. Setup closes automatically on first registration. Setting a new key cannot reset an owner.
3. In **My account**, choose **Set up authenticator**. Enter the current password, scan the QR code locally or type the manual key in an authenticator app, and verify a six-digit code within ten minutes. Save the eight single-use recovery codes privately before closing. Sign in again with a fresh code. Each person controls their own second factor. Replacing `MFA_KEY` without migrating the encrypted values prevents existing app codes from working. Password reset preserves two-factor verification. There is no bypass for a lost device and lost recovery codes.
4. For a new calendar, set business details, time zone, currency, employees, hours, services, policies and publication in the dashboard. For an existing calendar, check those values before changing them.
5. Under **Team → Staff access**, select an active person and their individual email. The invitation expires in 48 hours. Send it through Resend or copy the link and deliver it directly to the intended person. Replacing or withdrawing an invitation invalidates the old link. Suspending a login revokes its sessions. Suspending login alone keeps the person bookable. Change their availability separately if needed.

## Email and session checks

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

- **Origin error** — Use the configured HTTPS host for the dashboard. A preview hostname will fail the origin check. A static-only deployment has no account API.
- **No owner form** — Check the runtime setup secret length, account and environment. If the sign-in form is already visible, the calendar has an owner. First-time setup never recovers an account.
- **Login or registration fails under load** — Inspect Worker and Durable Object errors and CPU usage. Password hashing intentionally requires substantial CPU and memory. Test on the intended plan before rollout. Keep rate limits on authentication and public bookings. Exclude API responses from caching and avoid logging credentials, contact details, cookies, private links or request bodies.
- **Rollback** — Prefer a compatible v1.1 revision. A rollback to 1.0 restores its shared-token model and cannot use the new logins. Restrict access first. Keep the Durable Object and its migration history intact. Code rollback does not revert data. Protect calendar and account backups and test recovery separately.

[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Durable Object migrations](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/) · [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
