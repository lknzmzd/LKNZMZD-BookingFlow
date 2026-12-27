# BookingFlow Google Search launch checklist

The proposed public origin is `https://bookingflow.lknzmzd.com`. This is a technical preparation checklist. Search Console verification, public indexing and rankings are separate from the build. Do not submit a private preview.

## Included in the production build

Each route has unique HTML copy and metadata in English and German. The build supplies self-referencing canonical URLs, en/de/x-default hreflang, a public sitemap, robots.txt, social card, WebApplication markup for the booking page and WebPage markup for guides. Admin and demo pages carry noindex and are excluded from the sitemap. Appointment details are never written into generated HTML or search metadata. Keep customer, invitation and password reset links private. Never collect URL fragments in analytics. Share only the public page for acquisition. The protected team pages remove invitation and reset fragments before showing the form. Keep /admin/ and /team/ out of the sitemap. Test the public booking link with its full ?book= parameter on a different device before sharing it with customers. Use /admin/ as the direct link to open a personal calendar.

| Route | Search intent |
|---|---|
| `/` | Online appointment booking |
| `/online-booking/` | Selecting a service and confirming an appointment |
| `/team-calendar/` | Scheduling a small service team |
| `/salon-scheduling/` | Salon service times, staff and cleanup buffers |
| `/reschedule-appointment/` | Changing and cancelling a visit |
| `/appointment-reminders/` | ICS calendar downloads and email reminders |
| `/booking-reports/` | Measuring completed visits and missed appointments |
| `/privacy/` | Handling customer information |

German versions use the same path under `/de/`. Guides link to related articles, the booking page or the demo. These topics were chosen for their relevance. They are not measured search-volume claims.

## Before launch

1. Set SITE_ORIGIN at build time and PUBLIC_ORIGIN in Wrangler if changing hosts. Build with `npm run check`. Review the business contact, service names, local language, location and privacy details. Update the copy in guides.mjs with actual business details before local search marketing. Add location-specific schema only when accurate information is available.
2. Check HTTPS, the English and German landing pages, internal links and the real 404 response. Verify that customers can use the live calendar. Keep production accessible to crawlers and private previews restricted.
3. Check [robots.txt](https://bookingflow.lknzmzd.com/robots.txt), [sitemap.xml](https://bookingflow.lknzmzd.com/sitemap.xml) and [social.png](https://bookingflow.lknzmzd.com/social.png) on the final host. Restrict duplicates on alternative hosts.
4. Verify the property in [Google Search Console](https://search.google.com/search-console), submit the public sitemap URL, and use URL Inspection for the home page and representative guides in both languages. Check the structured data in [Schema Markup Validator](https://validator.schema.org/). Indexing remains at Google's discretion.
5. Link the live booking page from the LKNZMZD catalog and appropriate business pages. Use the actual public URL rather than a GitHub, admin, private appointment or demo URL. Review queries, landing pages, countries and device traffic after launch.

[Google multilingual page guidance](https://developers.google.com/search/docs/specialty/international/localized-versions) · [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
