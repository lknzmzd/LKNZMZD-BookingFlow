# LKNZMZD BookingFlow 1.1.0

A bilingual appointment scheduler for one business and its team, built for Cloudflare Workers. Customers book available services. Staff manage the same schedule, review requests, and keep a visit history. The demo uses a fictional salon in Berlin.

[Deployment steps](CLOUDFLARE.md) · [Google Search launch checklist](SEO.md)

## What changed in 1.1

**Upgrading an existing calendar?** Add a fresh `OWNER_SETUP_KEY` to the existing Worker before deployment if possible. Open `/admin/` to create the owner account once. The former `ADMIN_TOKEN` no longer grants access. Keep the Durable Object and its migration history in place. See [the upgrade instructions](CLOUDFLARE.md) for runtime secrets, recovery and rollout checks.

| Who | Access |
|---|---|
| Customer | Book without a login. View, reschedule or cancel one appointment via its private link, subject to the change deadline. |
| Owner | All calendars, clients, paid and unpaid markers, reports, exports, services, staff access and business settings. |
| Invited staff | View their own appointments and contact details, create and move their visits, approve requests, mark attendance, cancel and manage their own time blocks. |

The Worker checks permissions on every calendar request. Staff responses exclude customer management tokens, paid markers and other employees’ visits. The public booking endpoint never grants administrative access.

- **Owner and staff sign-in** uses email and a 15–256 character password. Under **Team → Staff access**, invite an active person by email or send a private invitation link. Invitations last 48 hours and can be replaced or withdrawn. Suspend access to sign that person out on all devices.
- **Remember me** keeps a session for up to 30 days on a trusted device. Otherwise the server expires the browser session after 12 hours. **My account** shows the expiry and active session count and supports both single-device and all-device sign-out.
- **Forgot password?** sends a one-use recovery link valid for 30 minutes once Resend is configured. Changing or resetting a password revokes existing sessions. Set up email before relying on account recovery.
- **Two-factor authentication** is optional for both roles. Under **My account**, verify the current password and use the QR code or manual key with an authenticator app. Keep the eight single-use recovery codes in a safe place. Password recovery still requires a second factor when enabled.

Passwords use salted scrypt. The server stores digests of session, invitation, recovery and password-reset tokens. Authenticator secrets are encrypted using the independent `MFA_KEY` runtime secret. Do not lose or replace that key without planning for existing users. The Worker enforces a same-origin policy for the dashboard and throttles repeated account requests.

## Try it

Open `/demo/` for the interactive demo calendar. Select **Booking page** and then **Open booking page**. Choose a service and a team member, select a future date and available time, and enter fictional contact details. Keep the private link, try rescheduling and return to the calendar. The demo stores data in that browser only. The workspace menu has a reset option. Use the Worker to test real account features.

The **production build** uses the following routes, also available under `/de/`.

| Path | Use |
| --- | --- |
| `/` | Live booking page. Closed until configured. |
| `/admin/` | Owner setup, sign-in and private role-based calendar |
| `/demo/` | Local demo calendar, isolated from production |
| `/demo/book/` | Demo customer flow in the same browser |
| `/online-booking/` | How to reserve and check a time |
| `/privacy/` | Data handling information to adapt before launch |

## Local setup

Use Node.js 24 and npm with optional and development dependencies enabled.

```sh
npm ci
npm run release
```

This runs `npm run check` (unit tests, production build and site verification), `npm run test:worker` (Wrangler and Miniflare integration tests), and `npm run dry-run` (deployment packaging). The tests use disposable local storage and intercept outbound account mail. They cover permissions, invitation reuse, HTTPS cookies, recovery, session revocation, authenticators, competing bookings and customer links. Set `TEST_PORT` if 8887 is occupied. No Cloudflare login or live email credentials are needed.

For interactive local work, create the ignored `.dev.vars` file with independent development-only values for `OWNER_SETUP_KEY` and `MFA_KEY`, each at least 32 characters. Leave email settings unset. Run `npm run dev`, open the printed localhost address followed by `/admin/`, and create the owner. Use test data only. Localhost uses a separate development cookie. Production requires HTTPS.

The optional `npm run preview:build` generates a browser-only demo for private review. Always run `npm run check` again to restore the production build before deploying.

## Operating the calendar

The owner manages business configuration, exports and reports. Staff can follow appointment and time-block steps on their assigned calendar.

1. Set the business identity, public contact, time zone and currency. Add team members, working days and hours, and a color for each person.
2. Add services with durations, fees, cleanup buffers and eligible team members. An empty team selection enables every active person.
3. Choose start intervals, minimum notice, advance booking window and the cutoff for changes. Choose automatic confirmation or staff approval. Enable public booking when ready.
4. Use Day, Week or Month. Select a calendar date, filter by team or status and click a free area to start scheduling. A valid time must be selected. A click inside an appointment opens its details. Staff can record past visits and bypass the public lead time. They still use eligible staff, hours and capacity checks.
5. The notification bell lists pending requests. Approve or cancel them promptly. Pending requests reserve capacity until acted on. Complete a visit or mark it missed after its start. The paid flag is manual bookkeeping. No card charges, refunds, invoices or subscription billing are performed.
6. Manage breaks, training and holidays with **Block time**. One block spanning several days repeats over the selected hours on each day. Resolve active appointment conflicts first. Existing bookings keep their agreed time, duration and price after catalog edits.
7. Search by email, client, staff, date or service. Client records group appointments by email. Edits apply to a single appointment. Changing an email regenerates its private link. Export CSV from Appointments, Clients or Reports. Exports contain personal data, so restrict access and delete unneeded copies.
8. Reports use appointment dates, inclusive, in the business time zone. Completed values use historical prices. Amounts marked paid can include payments received before a visit. Review both before reconciliation.

## Customer workflow

Availability reflects the business time zone. Unavailable, overlapping, ambiguous or nonexistent clock times are excluded. Pending and confirmed reservations hold time. A cancellation releases it. Availability is rechecked in the same SQLite transaction as the write, so concurrent submissions cannot win the same resource and time. A customer move keeps the original service and person. If the new time is taken, the existing appointment remains intact.

The private management link permits access to a single appointment. Anyone with the link can see that appointment and make allowed changes before the deadline. Customers should save it even if email delivery is configured. Links use random tokens in the URL fragment. Treat them as confidential. Calendar downloads are ICS snapshots. Re-import after changes. There is no two-way Google Calendar or Outlook sync.

## Operating boundaries

- One business, one owner, one account per invited staff calendar and one Cloudflare Durable Object per deployment. For different businesses, deploy separate Workers and storage. This release has no cross-business account system.
- One appointment per person at a time, one regular shift per weekday, with optional blocks. Room capacity, group classes, repeat series, waiting lists and payment processing are outside this release.
- Designed for small calendars with up to 100 staff, 100 services, 1,000 time blocks and 5,000 appointment records. Reads load the active calendar into memory. Archive and review retention before reaching limits. An administrator may permanently delete inactive visits. Exports are records for review, not a database restore mechanism.
- Active staff pages refresh on focus and every minute outside dialogs. Stale writes fail. If another person changed the calendar, close the dialog and refresh before editing again.
- The demo uses local storage. Use test data only. Private preview changes never transfer to a production deployment. Live appointments persist in the Worker’s SQLite-backed Durable Object. Review commercial, privacy, backup and accessibility requirements before serving customers.
- Optional Resend notifications cover bookings, changes, approvals, cancellations and reminders for confirmed appointments more than 24 hours away. No email account, sender, live messages or credentials are bundled.

## Source map

`engine.mjs` defines dates, availability and validations shared by the demo and Worker. `worker.mjs` implements authenticated administration, public reservation endpoints, persistent storage, transactional writes and email alarms. `accounts.mjs` defines account storage, role checks and session handling. `access.jsx` implements registration, sign-in, invitations and security settings. Other JSX files implement the booking and calendar screens. `build.mjs` generates language routes, assets, SEO data and third-party notices. The build output includes local Inter fonts and Lucide icons. The Worker serves the generated static assets and the booking API from the same origin.
