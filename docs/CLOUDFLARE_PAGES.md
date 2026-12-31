# Deploy to Cloudflare Pages

This is a preparation guide. Do not create the Pages project, change DNS, or turn Render off until the owner approves a cutover.

The live site stays on GitHub Pages. Its forms call `https://asbs-site.pages.dev/api`. The earlier Render service `asbs-staging` is not the form host for this setup. Mail today is not SMTP. `server/mail.js` sends with the Gmail API over HTTPS as `americanstandardsolutions@gmail.com`. Owner alerts go to `ASBS_NOTIFY_EMAIL`, which is `info@americanstandardbusinesssolutions.com`. Visitor confirmation mail stays off unless `ASBS_CUSTOMER_CONFIRMATIONS=1`.

Pages Functions cannot open SMTP sockets. They can call HTTPS APIs. Keep Gmail API as the first choice. It is already in this repository, it is free, and it can send to the owner mailbox.

## What Eric configures in Cloudflare

1. Sign in to the existing Cloudflare account. A Pages project named `asbs-site` may already be connected to this GitHub repository. Do not create a paid plan for this preview.
2. Create a KV namespace, for example `asbs-store`. Create a second namespace for previews if you want preview data kept apart.
3. Bind that namespace to the Pages project as `ASBS_STORE` for Production and Preview. Do not put placeholder ids in `wrangler.toml`.
4. If a preview is approved, use this GitHub repository and the `cloudflare-pages` branch. Production branch can stay unused until a later decision.
5. Set the build command to `npm run build:pages`.
6. Set the output directory to `dist`.
7. Confirm the Functions directory is `functions`.
8. Add the environment variables listed in the README. Put secrets in the dashboard, not in git. For the email pilot, set `UNSUB_SECRET` and `ADMIN_TOKEN`. `BID_REVIEW_PAY_URL` defaults to the public Stripe link. Set it only to override that default.
9. After the first preview deploy, open `/api/health` on the `pages.dev` host. `ok` should be true. On `asbs-site.pages.dev`, HubSpot intake defaults on with the public portal and form ids. `leads.hubspotEnabled` should be true. Do not add a HubSpot secret. When the custom domain moves to Cloudflare, add that hostname to the Pages HubSpot default list.

Do not attach `www.americanstandardbusinesssolutions.com` or change DNS until the owner approves that later step. The live domain can keep serving GitHub Pages while forms call the Pages Functions host. The HubSpot hostname default currently covers only `asbs-site.pages.dev`.

## Mail paths

Preferred: copy the existing Gmail OAuth values. Pages Functions call `https://gmail.googleapis.com` with `fetch`. No SMTP.

Fallback: Cloudflare Email Sending REST API.

- Pages Functions do not support the Workers `send_email` binding. The Function calls `POST https://api.cloudflare.com/client/v4/accounts/{account_id}/email/sending/send` with an API token.
- On the Workers Free plan, Email Sending can deliver only to verified destination addresses. Add and verify `info@americanstandardbusinesssolutions.com` under Email Service destination addresses.
- Sending to any visitor address needs Workers Paid. Leave visitor confirmations off.
- The From address must use a domain onboarded for Email Sending. That usually means Cloudflare DNS for the sending domain or a subdomain.
- MailChannels free Workers sending ended in 2024. Do not use that old endpoint.

If neither Gmail nor Cloudflare Email is configured, the form still saves when KV is bound, HubSpot can still receive the intake, and `/api/health` reports `mail.configured: false`.

Local verification uses `ASBS_MAIL_MOCK=1`. That path logs `mail_mock` and does not send mail.

## What stays limited on the free plan

- KV is eventually consistent. Two submissions at the same moment can race.
- Free Workers CPU time is small. A heavy intake that also talks to HubSpot, Sheets, Gmail, and Softr may need a later plan check.
- Free KV writes are capped per day.
- The private dashboard still needs `ASBS_DASHBOARD_PASSWORD` and `ASBS_SESSION_SECRET`.
- Document upload stays off until the B2 and Documenso variables are set.

## Cutover later

1. Point `assets/js/config.js` at same-origin `/api` for the live domain.
2. Attach the custom domain on the Pages project.
3. Keep Render running until the owner confirms a live form alert.
4. Do not delete the Render service from this branch.
