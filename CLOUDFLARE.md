# BookingFlow on Cloudflare Workers

Use a Worker with static assets and a SQLite-backed Durable Object. Serving only the static files cannot run the live appointment API. No D1 database identifier, KV namespace, OAuth client or manual SQL initialization is required.

| Workers Builds setting | Value |
|---|---|
| Repository | [lknzmzd/LKNZMZD-BookingFlow](https://github.com/lknzmzd/LKNZMZD-BookingFlow) |
| Worker name | `lknzmzd-bookingflow` |
| Production branch | `main` |
| Root directory | `/` |
| Build command | `npm run check` |
| Deploy command | `npx wrangler deploy` |
| Node build variable | `NODE_VERSION=24` |
| Static assets | `./dist` configured in `wrangler.jsonc` |
| Worker entry point | `worker.mjs` |
| Durable Object | `CALENDAR` bound to `CalendarStore`, migration `v1` |
| Proposed custom domain | `bookingflow.lknzmzd.com` |
| Required runtime secret | `ADMIN_TOKEN` |
| Optional email runtime secrets | `RESEND_API_KEY` and `MAIL_FROM` |
| Default build origin | `SITE_ORIGIN=https://bookingflow.lknzmzd.com` |
| Runtime origin for email links | `PUBLIC_ORIGIN` in `wrangler.jsonc` |

## Connect Git and configure the Worker

1. In [Cloudflare](https://dash.cloudflare.com/), go to Workers & Pages and import a Git repository as a Worker. Allow the GitHub integration to read this private repository. Use the settings above and keep automated dependency installation enabled. Install development and optional dependencies to include the build tools.
2. Confirm the production branch and Worker name. If the hostname will differ, change the build variable SITE_ORIGIN and the PUBLIC_ORIGIN value in the Wrangler file to the same final HTTPS origin without a trailing slash. The build variable creates permanent links, language alternates and the sitemap. The runtime variable creates customer links for email. Rebuild when changing domains.
3. Deploy the first revision. The migration provisions the SQLite-backed class. The API returns 503 while the admin secret is missing or shorter than 32 characters. This is expected for an unconfigured Worker. Keep the original Durable Object binding, class name and migration history on future updates.
4. In the Worker's runtime settings add **ADMIN_TOKEN** as an encrypted secret. Generate a unique random value of 32 bytes or more using a password manager. Never reuse GitHub credentials or the shared-account keyword. Do not send the value in chat or commit it. The CLI alternative is `npx wrangler secret put ADMIN_TOKEN` with interactive entry from an authenticated machine. Confirm the selected Cloudflare account first.
5. Check existing DNS records. Add the custom domain under **Settings → Domains & Routes** on an active zone. Allow certificate issuance and verify HTTPS. Avoid replacing a route used by another application. Disable unused preview or workers.dev routes once the custom domain works. Use a separate Worker and data binding for staging.
6. Open `https://bookingflow.lknzmzd.com/admin/` and sign in. Set business details, currency, time zone, advance notice, change window and booking interval. Add people and services, then enable public bookings. Use the live home page for customers. Never share the admin secret with customers.
7. Before promoting the site, run a test with fictional data, download an ICS file, check private-link changes, approve a pending appointment, export CSV and cancel the test appointment. Verify the same booking appears in a separate staff browser. Review the [SEO checklist](SEO.md).

## Optional email

Configure a verified sending domain and sender address with [Resend](https://resend.com/docs/api-reference/emails/send-email). Add RESEND_API_KEY and MAIL_FROM as encrypted runtime secrets. MAIL_FROM may be a verified sender such as `Bookings <appointments@your-domain.example>`. Replace the placeholder. Leave both absent to disable mail. Confirm that PUBLIC_ORIGIN already points to the live hostname. Use an inbox you control for the first test.

New booking messages use the active interface language. A confirmed booking over 24 hours away also queues a reminder for 24 hours before the visit. Rescheduling replaces queued jobs. Cancelling removes the reminder. Email jobs use SQLite plus Durable Object alarms with bounded retries and per-job idempotency keys. Settings displays failed deliveries after five attempts. A successful provider request is not a guarantee of inbox delivery. Check provider activity and follow up manually on failures. No messages are sent by the demo.

## Operations

Use HTTPS and restrict staff access. Consider Cloudflare Access on the admin routes and appropriate edge rate limits or additional bot controls on the API. The built-in in-memory throttle limits anonymous traffic per IP and can reset on eviction. It is not a substitute for edge protection. Individual operators share one admin role. Rotate the key when access changes. Restrict exports and review data retention and privacy information with your business before launch.

```sh
npm ci
npm run check
npm run test:worker
npm run dry-run
```

For manual deployment only, use `npx wrangler login`, confirm the account with `npx wrangler whoami`, then use `npx wrangler deploy`. The dry run does not publish. If the build cannot find package.json, select the repository root and main. For a service error, check the secret length, Durable Object migration and runtime logs without logging contact details, authorization headers or booking links.

Use a compatible prior Worker version to roll back application changes, and revert the source change before the next build. Do not delete the Durable Object namespace or change its identity during rollback. Rolling back code does not roll back booking records. Plan and test recovery separately.

[Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Durable Object migrations](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/) · [Alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)
