# Owner decisions

This branch does not deploy, merge, send live mail, or write to HubSpot or Google Sheets.

## Decided December 9, 2026

- Lead alerts: `info@americanstandardbusinesssolutions.com` (`ASBS_NOTIFY_EMAIL`).
- System of record: HubSpot portal `247883336`, form `2f694034-1873-43f6-b6f8-f57264d7c5f8`, with `HUBSPOT_INTAKE_ENABLED=1`.
- Google Sheet rows are live (`SHEETS_LIVE_WRITES=1`) on spreadsheet `11sOtEsVOixlTSWpqMEHWz9lcewtume7-QM6a0W2DqNY`.
- No reply-time promise anywhere on the public site or in confirmation mail.
- The 30/60/90 roadmap is a deliverable ASBS builds with the client. The site does not say whether that roadmap is free or paid.

The exact Render values, including which secrets still have to be typed in, are in `docs/LEAD_DELIVERY.md`. They are also the non-secret lines in `.env.example`. Nothing has been saved on the Render service.

## Still open

- Whether `asbs-staging.onrender.com` stays the form host for the production domain.
- Engagements (`packages.html`) stays `noindex, nofollow` and out of the sitemap until the owner says otherwise.
- A permissioned case example. The markup slot is in the home page source with `data-proof-slot="case-example"` and `hidden`, so visitors do not see it.
- Any service beyond the four already published: growth and expansion, business readiness, government opportunities, and commercial opportunities.
- Whether the 30/60/90 roadmap is included with the free consultation or only after a written agreement.
- Softr Database push. The code is off until the owner supplies `SOFTR_API_KEY`, `SOFTR_DATABASE_ID`, `SOFTR_CLIENTS_TABLE_ID`, and `SOFTR_INTAKE_TABLE_ID`. It creates rows only. It does not create app users or send invites. See `docs/SOFTR_PUSH.md`.

## Photography

Stock photos are credited in `docs/IMAGE_CREDITS.md`. They are not ASBS clients, staff, testimonials, or results.

## Measurement

`docs/WEEKLY_REPORT_TEMPLATE.md` defines the funnel. A 14–28 day baseline starts only after this branch is on a host that receives traffic. Fewer than 100 intake sessions in a comparison window is directional.
