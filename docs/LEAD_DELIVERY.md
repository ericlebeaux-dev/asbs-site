# Lead delivery (A01)

The public site on `www.americanstandardbusinesssolutions.com` is static. Its forms call `https://asbs-staging.onrender.com` when the hostname is the production domain (`assets/js/config.js`). The Render service is named `asbs-staging`, `render.yaml` sets `ASBS_ENV=staging`, and auto-deploy is off. This branch does not rename that service, change DNS, or turn on a deploy.

## What is durable today

The API writes each accepted intake to `store.json` under `ASBS_DATA_DIR` (default `./data`). On Render's free plan that disk is ephemeral. A restart can erase it. It is not the system of record.

HubSpot is not called unless all three of these are set on the server:

- `HUBSPOT_INTAKE_ENABLED=1`
- `HUBSPOT_PORTAL_ID`
- `HUBSPOT_FORM_GUID`

The ids already present in `server/hubspot.js` are a candidate the owner can confirm, not a default target. Portal `247883336` is a HubSpot portal id. Form `2f694034-1873-43f6-b6f8-f57264d7c5f8` is the form guid in that file. This branch does not treat either value as an instruction to post.

Owner email is not sent unless both `GOOGLE_GMAIL_REFRESH_TOKEN` and `ASBS_NOTIFY_EMAIL` are set. The From mailbox in `server/mail.js` is `americanstandardsolutions@gmail.com`. That address is not used as the recipient until `ASBS_NOTIFY_EMAIL` is set to it, or to a different address the owner chooses. Visitor confirmation mail stays off unless `ASBS_CUSTOMER_CONFIRMATIONS=1`.

Google Sheets appends only when the sheets token and spreadsheet id are set. Rows stay labeled test until `SHEETS_LIVE_WRITES=1`.

`GET /api/health` reports `leads.durable`. That flag is true only when HubSpot intake is enabled with both ids, or when live sheet writes are on. A local JSON save is acknowledged to the visitor either way. The response includes `durable: false` when no external store is configured.

## Deduping

The browser keeps one `clientSubmissionId` for the attempt and sends it again on retry. The same id returns the original reference, does not write a second lead, and does not send another owner alert, HubSpot post, or sheet row. Three different ids are three records, including when the email address is the same. A request with no id still updates the existing customer record for that email, which is the older behavior.

Success copy says "Request received" and includes the lead id. It does not reserve a time and does not name a response window. A failed save keeps the form and does not show that confirmation.

## What the owner still has to decide

1. Who receives new requests (`ASBS_NOTIFY_EMAIL`), and whether visitor confirmation mail should ever be on.
2. Whether HubSpot portal `247883336` and form `2f694034-1873-43f6-b6f8-f57264d7c5f8` are the system of record. If yes, set the three HubSpot variables on the server. If no, name the replacement.
3. Whether the Google Sheet is a second record, and whether `SHEETS_LIVE_WRITES=1` is approved.
4. Whether the service named `asbs-staging` is an accepted production receiver, or whether a different host should replace the URL in `assets/js/config.js`.
5. A response-time promise, if one is going to be published. None is published in this branch.
