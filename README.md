# LKNZMZD BookingFlow 1.0.0

A bilingual appointment scheduler for one business and its team, built for Cloudflare Workers. Customers book available services. Staff manage the same schedule, review requests, and keep a visit history. The demo uses a fictional salon in Berlin.

[Deployment steps](CLOUDFLARE.md) · [Google Search launch checklist](SEO.md)

## Try it

The **private preview** opens the interactive demo calendar. Select **Booking page** and then **Open booking page**. Choose a service and a team member, select a future date and available time, and enter fictional contact details. Keep the private link, try rescheduling and return to the calendar. The preview stores data in that browser only. The workspace menu has a reset option.

The **production build** uses the following routes, also available under `/de/`.

| Path | Use |
| --- | --- |
| `/` | Live booking page. Closed until configured. |
| `/admin/` | Staff calendar behind the Worker access check |
| `/demo/` | Local demo calendar, isolated from production |
| `/demo/book/` | Demo customer flow in the same browser |
| `/online-booking/` | How to reserve and check a time |
| `/privacy/` | Data handling information to adapt before launch |

## Local setup

Use Node.js 24 and npm with optional and development dependencies enabled.

```sh
npm ci
npm run check
npm run test:worker
npm run dry-run
```

The check runs the scheduling tests, builds production HTML and JavaScript and verifies metadata, links and routing files. The Worker test launches Wrangler locally with isolated temporary storage, a disposable test key and outbound email disabled. It creates a team member and service, races two bookings for one slot, checks privacy boundaries, reschedules and cancels. Set TEST_PORT if 8887 is occupied. No Cloudflare login is needed for these local checks.

For interactive local work set a random development-only ADMIN_TOKEN of at least 32 characters in the ignored `.dev.vars` file. Keep email settings empty. Run `npx wrangler dev`, open the printed local address followed by `/admin/`, and use the key. Production and local data are separate. The optional `npm run preview:build` generates a static browser-only demonstration for private review. Always run `npm run check` to rebuild production before a Worker deployment.

## Team workflow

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

- One business, one shared administrative role and one Cloudflare Durable Object per deployment. Every authorized operator has access to all appointment data. No separate staff accounts, per-branch permissions or multi-business tenancy. Use a dedicated installation per business. The secret stays in memory in the active staff page. Refreshing requires sign-in.
- One appointment per person at a time, one regular shift per weekday, with optional blocks. Room capacity, group classes, repeat series, waiting lists and payment processing are outside this release.
- Designed for small calendars with up to 100 staff, 100 services, 1,000 time blocks and 5,000 appointment records. Reads load the active calendar into memory. Archive and review retention before reaching limits. An administrator may permanently delete inactive visits. Exports are records for review, not a database restore mechanism.
- Active staff pages refresh on focus and every minute outside dialogs. Stale writes fail. If another person changed the calendar, close the dialog and refresh before editing again.
- The demo uses local storage. Use test data only. Private preview changes never transfer to a production deployment. Live appointments persist in the Worker’s SQLite-backed Durable Object. Review commercial, privacy, backup and accessibility requirements before serving customers.
- Optional Resend notifications cover bookings, changes, approvals, cancellations and reminders for confirmed appointments more than 24 hours away. No email account, sender, live messages or credentials are bundled.

## Source map

`engine.mjs` defines dates, availability and validations shared by the demo and Worker. `worker.mjs` implements authenticated administration, public reservation endpoints, persistent storage, transactional writes and email alarms. The JSX files implement the UI. `build.mjs` generates language routes, assets, SEO data and third-party notices. The build output includes local Inter fonts and Lucide icons. The Worker serves the generated static assets and the booking API from the same origin.
