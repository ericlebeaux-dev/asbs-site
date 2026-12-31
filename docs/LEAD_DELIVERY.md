# Lead delivery

The public site on `www.americanstandardbusinesssolutions.com` is static. Its forms call `https://asbs-staging.onrender.com` when the hostname is the production domain (`assets/js/config.js`). The Render service is named `asbs-staging`, `render.yaml` sets `ASBS_ENV=staging`, and auto-deploy is off. Do not change Render from this branch. Copy the values below into the Render Environment tab only when the owner deploys.

The local JSON file under `ASBS_DATA_DIR` is still written first. On Render's free plan that disk is ephemeral. It is not the system of record.

## Owner decisions (December 9, 2026)

1. Lead alerts go to `info@americanstandardbusinesssolutions.com`.
2. HubSpot is the system of record: portal `247883336`, form `2f694034-1873-43f6-b6f8-f57264d7c5f8`.
3. The Google Sheet receives live rows, not the `[TEST]` label.
4. No reply-time promise is published.

A new submission id saves one lead, then sends one owner email, one HubSpot post, and one sheet row when those paths are configured. The same submission id returns the original reference and does not send a second email, HubSpot post, or sheet row.

On the Cloudflare Pages preview host `asbs-site.pages.dev`, HubSpot intake defaults on with the public portal and form ids above. No HubSpot secret is required. An explicit `HUBSPOT_INTAKE_ENABLED`, `HUBSPOT_PORTAL_ID`, or `HUBSPOT_FORM_GUID` value overrides that default, including `HUBSPOT_INTAKE_ENABLED=0`. Localhost and other preview hostnames stay off unless those variables are set. When the custom domain moves to Cloudflare, add that hostname to the Pages default list. Contact inquiries and bid review requests on that Pages host are forwarded to the same HubSpot form. A HubSpot failure does not change the visitor response.

Softr is a later, optional copy. It stays off until `SOFTR_PUSH_ENABLED=1` and the database and table ids are set. See `docs/SOFTR_PUSH.md`. A Softr failure does not change the visitor's "Request received" response, and a retried submission id does not create a second Softr row.

## Set these on Render at deploy time

Non-secret values:

| Variable | Value |
|---|---|
| `ASBS_NOTIFY_EMAIL` | `info@americanstandardbusinesssolutions.com` |
| `HUBSPOT_INTAKE_ENABLED` | `1` |
| `HUBSPOT_PORTAL_ID` | `247883336` |
| `HUBSPOT_FORM_GUID` | `2f694034-1873-43f6-b6f8-f57264d7c5f8` |
| `SHEETS_LIVE_WRITES` | `1` |
| `SHEETS_LIBRARY_ID` | `11sOtEsVOixlTSWpqMEHWz9lcewtume7-QM6a0W2DqNY` |

Secrets. Leave them out of git. The server does not send mail, post to HubSpot, or append a sheet until the matching secret exists. HubSpot's form post uses the public form ids above and does not need an API token.

| Variable | What it is |
|---|---|
| `GOOGLE_CLIENT_ID` | Google OAuth client id already used for Calendar |
| `GOOGLE_CLIENT_SECRET` | Matching client secret |
| `GOOGLE_GMAIL_REFRESH_TOKEN` | Refresh token for `americanstandardsolutions@gmail.com` with only `gmail.send`. This is the From mailbox. It is not the alert recipient. |
| `GOOGLE_SHEETS_REFRESH_TOKEN` | Refresh token that can append to the sheet. It can be a different token from Calendar and Gmail. |
| `ASBS_DASHBOARD_PASSWORD` | Already required for the private dashboard |
| `ASBS_SESSION_SECRET` | Already required for the dashboard cookie |

Do not set `ASBS_CUSTOMER_CONFIRMATIONS`. Visitor mail stays off.

`GET /api/health` reports `leads.durable` as true when HubSpot intake is enabled with both ids, or when the sheet writer is configured and `SHEETS_LIVE_WRITES=1`. `leads.notifyConfigured` is true only when Gmail is configured and `ASBS_NOTIFY_EMAIL` is set. `leads.softrConfigured` is true only when the Softr flag and all four ids are set. Softr does not make the lead durable.

## Still open

Whether the service named `asbs-staging` remains the production form host, or the URL in `assets/js/config.js` should change. No reply window is set.
