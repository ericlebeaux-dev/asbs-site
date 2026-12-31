# American Standard Business Solutions

Public website for American Standard Business Solutions, LLC, plus a small staging server for intake, vendor registration, contact messages, and a private dashboard. Free consultations are scheduled directly with ASBS. The public pages do not offer an on-site time picker.

The live site is GitHub Pages from `main` at <https://www.americanstandardbusinesssolutions.com/>. Do not merge this work, change the Pages source, or change DNS until the owner approves it.

## Run the staging server

```bash
export ASBS_DASHBOARD_PASSWORD='choose-a-long-password'
export ASBS_SESSION_SECRET='choose-another-long-secret'
npm start
```

Open <http://127.0.0.1:8787/>. The server listens on `127.0.0.1` unless `ASBS_HOST` is set. On Render it uses the `PORT` Render provides and listens on `0.0.0.0`. Copy `.env.example` for the full list of settings. Do not commit `.env` or the `data/` directory.

`npm test` runs the Node test suite. It does not call Google and it does not send email.

Owner alerts go to `info@americanstandardbusinesssolutions.com` once `GOOGLE_GMAIL_REFRESH_TOKEN` is set. That token is not in git. HubSpot and live sheet rows use the values in `.env.example` and still need their secrets on the server. See `docs/LEAD_DELIVERY.md`. A failed send does not undo a saved form. The local JSON file is not durable on Render.

## What is intentionally off

- Consulting package checkout. The five package prices are approved. Online checkout stays off. Paid work starts only after a written agreement.
- On-site consultation booking. `consult.html` does not load open times or call the Render booking API. Visitors use the phone number, email address, or contact form.
- Google Calendar invitations. Unused booking code, when credentials exist, still creates events with `sendUpdates=none` and without attendees. The site's own confirmation email is a separate Gmail send and stays off until `GOOGLE_GMAIL_REFRESH_TOKEN` is set.
- Google Analytics 4 is installed on the public pages with measurement ID `G-7GLXPEMQGJ`.
- Writing to Google Calendar, until the owner sets the OAuth variables in `.env.example` on the server.

See `docs/STAGING.md`, `docs/GOOGLE_CALENDAR_SETUP.md`, `docs/DEPLOYMENT.md`, `docs/CLOUDFLARE_PAGES.md`, and `docs/OWNER_APPROVAL_CHECKLIST.md`.

## Deploy to Cloudflare Pages

This branch can be hosted on the Cloudflare Pages free tier. Static files are copied to `dist/`. API routes run as Pages Functions in `functions/`. Do not merge this branch, change DNS, or deploy until the owner approves it. Render settings stay unchanged.

Build command: `npm run build:pages` or `npm run build`

Output directory: `dist`

Local check:

```bash
npm install
cp .dev.vars.example .dev.vars
npm run pages:dev
```

`wrangler pages dev` serves the site at `http://127.0.0.1:8788` by default. Set `ASBS_MAIL_MOCK=1` in `.dev.vars` to accept form posts without calling Gmail.

### Bindings

| Binding | Type | Purpose |
| --- | --- | --- |
| `ASBS_STORE` | KV namespace | Lead, booking, event, and vendor upload records. Pages Functions have no durable disk. |

Create the namespace in the Cloudflare dashboard and bind it as `ASBS_STORE`. Do not commit namespace ids or placeholder ids in `wrangler.toml`. Pages rejects invalid ids.

### Environment variable names

Set these in the Pages project. Names only. Do not commit values.

Required for a working preview:

- `ASBS_ENV`
- `ASBS_NOTIFY_EMAIL`
- `ASBS_DASHBOARD_PASSWORD`
- `ASBS_SESSION_SECRET`
- `ASBS_COOKIE_SECURE`

Email pilot pages, not linked from the main nav:

- `/bid-review/` paid bid review form ($149), stored under `bidreview:` in KV
- `/unsubscribe/` one-click unsubscribe, stored under `unsub:<email>`
- `GET /api/unsubscribes` CSV export, send `Authorization: Bearer` with `ADMIN_TOKEN`
- `node scripts/unsub-link.js <email>` prints the signed footer URL

Pilot env vars:

- `UNSUB_SECRET` signs unsubscribe links. If it is unset, `/unsubscribe/` asks the visitor to type the email and confirm.
- `ADMIN_TOKEN` protects the CSV export.
- `UNSUB_BASE_URL` optional base for `scripts/unsub-link.js`. Default `https://asbs-site.pages.dev`.
- `BID_REVIEW_PAY_URL` optional https payment link. The default is `https://buy.stripe.com/8x2bJ3bYI8ZfbjygnZafS07`. After a bid review is saved, the page sends the visitor there. An env value overrides the default.

Mail, pick one path:

- Gmail API (preferred, same as Render): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_GMAIL_REFRESH_TOKEN`
- Cloudflare Email Sending fallback: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_EMAIL_API_TOKEN`, `ASBS_MAIL_FROM`
- Local mock only: `ASBS_MAIL_MOCK`

Optional, same names as Render:

- `ASBS_CUSTOMER_CONFIRMATIONS`
- `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID`
- `GOOGLE_SHEETS_REFRESH_TOKEN`, `SHEETS_LIBRARY_ID`, `SHEETS_LIVE_WRITES`
- `HUBSPOT_INTAKE_ENABLED`, `HUBSPOT_PORTAL_ID`, `HUBSPOT_FORM_GUID`
- `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
- `SOFTR_PUSH_ENABLED`, `SOFTR_API_KEY`, `SOFTR_DATABASE_ID`, `SOFTR_CLIENTS_TABLE_ID`, `SOFTR_INTAKE_TABLE_ID`
- `DOCS_ENABLED`, `POC_PAGE_ENABLED`, `DOCS_S3_ENDPOINT`, `DOCS_S3_REGION`, `DOCS_S3_BUCKET`, `DOCS_S3_KEY_ID`, `DOCS_S3_SECRET`, `DOCS_MAX_BYTES`
- `DOCUMENSO_API_TOKEN`, `DOCUMENSO_TEMPLATE_ID`, `DOCUMENSO_BASE_URL`, `DOCUMENSO_DELETE_COMPLETED`
- `ASBS_MIN_NOTICE_HOURS`, `ASBS_BUFFER_MINUTES`, `ASBS_SLOT_DAYS`

`assets/js/config.js` sends the live GitHub Pages domain to `https://asbs-site.pages.dev`. A `*.pages.dev` preview uses same-origin `/api`. The custom domain stays on GitHub Pages until a later DNS change.

Owner dashboard steps are in `docs/CLOUDFLARE_PAGES.md`.

## Document upload and signature

`GET /poc/onboarding` is served by the Render API. It stays off unless `DOCS_ENABLED=1` and the Backblaze B2 settings below are all set. It is not a GitHub Pages file. The authority step is labeled “Sample - pending attorney review”. The form text is the sample created in Documenso, not in this repository.

The browser posts each file to the API as `multipart/form-data`. The API checks the type, the 10 MB cap, and the file's first bytes, then writes the object with SSE-B2 (`ServerSideEncryption: AES256`). It does not use a presigned PUT, and it does not accept the file as base64 JSON. The bucket name, region, endpoint, and keys come from the environment. The free B2 account already uses region `us-west-004` and endpoint `https://s3.us-west-004.backblazeb2.com`. The application key cannot change bucket settings, and custom CORS rules cannot be set from the B2 web UI, so the bucket stays at the default of no origins. Uploads do not need a CORS origin. An owner download is a 60-second presigned GET opened as a normal browser navigation, which also does not need CORS. The upload ticket lasts about 15 minutes and allows 5 files. While `DOCS_ENABLED` is unset, `/poc/onboarding` and `/api/poc/` respond 404 and the rest of the API is unchanged.

Turnstile on this page fails closed, including when siteverify cannot be reached, and the hostname must match the request host. The normal intake form still treats a Turnstile outage as allow-through. Leave `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` unset to keep the honeypot-only behavior.

Documenso uses API v2 at `DOCUMENSO_BASE_URL` (default `https://app.documenso.com/api/v2`). `DOCUMENSO_API_TOKEN` is sent as the raw Authorization value, without a Bearer prefix. `DOCUMENSO_TEMPLATE_ID` may be the template envelope id (`envelope_...`) or the legacy numeric template id. An envelope id uses `POST /envelope/use` with a JSON string in the multipart `payload` field and `distributeDocument: true`. A numeric id uses `POST /template/use`. A draft that was not emailed is sent with `POST /envelope/distribute`. The free plan has no webhooks, so an owner status check polls, then stores the signed PDF, the certificate from `GET /envelope/{envelopeId}/certificate/download`, and an audit snapshot. Each Documenso call logs its step, HTTP status, and a short error message. The token, file bytes, and tax identifiers are not logged. Completed envelopes often cannot be deleted; set `DOCUMENSO_DELETE_COMPLETED=1` only if deletion should be attempted.

No TIN or file bytes are written to HubSpot, logs, or analytics. A short status line may be sent to the existing HubSpot form: `documents received: W9, COI; authorization: pending`.

| Variable | Purpose |
| --- | --- |
| DOCS_ENABLED | `1` turns document upload on |
| DOCS_S3_ENDPOINT | B2 S3 endpoint |
| DOCS_S3_REGION | B2 region, such as `us-west-004` |
| DOCS_S3_BUCKET | Private bucket name |
| DOCS_S3_KEY_ID | B2 application key id |
| DOCS_S3_SECRET | B2 application key |
| DOCS_MAX_BYTES | Optional cap, never above 10 MB |
| DOCUMENSO_API_TOKEN | Documenso API token |
| DOCUMENSO_TEMPLATE_ID | Sample template id |
| DOCUMENSO_BASE_URL | Optional API base |
| DOCUMENSO_DELETE_COMPLETED | `1` attempts to delete the envelope after download |
