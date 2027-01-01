import { bidReviewMail, bidReviewQuietSpam, saveBidReview, validateBidReview } from "./bid-review.js";
import { pageUriFromReferer, submitIntakeToHubSpot } from "./hubspot.js";
import { pagesMailerFromEnv } from "./pages-mail.js";
import { pilotKv } from "./pilot-kv.js";
import {
  adminTokenFromRequest,
  listUnsubscribes,
  saveUnsubscribe,
  tokensMatch,
  unsubToken,
  unsubscribesCsv,
  validEmail,
} from "./unsubscribe.js";

const limits = new Map();

const PRODUCTION_ORIGINS = new Set([
  "https://www.americanstandardbusinesssolutions.com",
  "https://americanstandardbusinesssolutions.com",
]);

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  if (!PRODUCTION_ORIGINS.has(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function json(status, payload, request) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(request),
    },
  });
}

function empty(status, request) {
  return new Response(null, { status, headers: corsHeaders(request) });
}

function clientIp(request) {
  return request.headers.get("cf-connecting-ip")
    || String(request.headers.get("x-forwarded-for") || "").split(",")[0].trim()
    || "unknown";
}

export const DEFAULT_BID_REVIEW_PAY_URL = "https://buy.stripe.com/8x2bJ3bYI8ZfbjygnZafS07";

function bidReviewPayUrl(env) {
  const raw = String(env.BID_REVIEW_PAY_URL || DEFAULT_BID_REVIEW_PAY_URL).trim();
  if (!/^https:\/\/[^\s]+$/i.test(raw)) return DEFAULT_BID_REVIEW_PAY_URL;
  return raw;
}

function bidReviewMessage(payUrl) {
  if (payUrl) {
    return "Your bid review request was saved. You'll get the written note within 3 business days after your payment and packet come in. Continue to the secure payment page. A review can't promise an award, a contract, or a certification.";
  }
  return "Your bid review request was saved. We'll email you a secure payment link. You'll get the written note within 3 business days after your payment and packet come in. A review can't promise an award, a contract, or a certification.";
}

function allowRate(request, bucket, limit = 20) {
  const key = `${clientIp(request)}:${bucket}`;
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (limits.get(key) || []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    limits.set(key, recent);
    return false;
  }
  recent.push(now);
  limits.set(key, recent);
  return true;
}

async function readBody(request) {
  const type = String(request.headers.get("content-type") || "");
  if (type.includes("application/json")) {
    try {
      return await request.json();
    } catch {
      const error = new Error("The form could not be read.");
      error.status = 400;
      throw error;
    }
  }
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const form = await request.formData();
    return Object.fromEntries(form.entries());
  }
  const text = await request.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return Object.fromEntries(new URLSearchParams(text));
  }
}

function queryParams(request) {
  const url = new URL(request.url);
  return {
    email: url.searchParams.get("e") || url.searchParams.get("email") || "",
    token: url.searchParams.get("t") || url.searchParams.get("token") || "",
  };
}

async function notifyOwner(env, record) {
  try {
    const mailer = pagesMailerFromEnv(env);
    if (!mailer || typeof mailer.notify !== "function") return { sent: false };
    const result = await mailer.notify(bidReviewMail(record));
    return { sent: result?.ownerSent === true };
  } catch {
    return { sent: false };
  }
}

function bidReviewNotes(record) {
  const lines = [
    "Bid review request ($149)",
    `Solicitation: ${record.solicitation}`,
    `Agency: ${record.agency}`,
    `Review request: ${record.reviewRequest}`,
    "Payment: pending",
    "Consent: yes",
  ];
  if (record.src) lines.push(`Source: ${record.src}`);
  if (record.utmSource) lines.push(`UTM source: ${record.utmSource}`);
  if (record.utmMedium) lines.push(`UTM medium: ${record.utmMedium}`);
  if (record.utmCampaign) lines.push(`UTM campaign: ${record.utmCampaign}`);
  if (record.utmTerm) lines.push(`UTM term: ${record.utmTerm}`);
  if (record.utmContent) lines.push(`UTM content: ${record.utmContent}`);
  return lines.join("\n");
}

function bidReviewPageUri(request) {
  const referer = request.headers.get("referer") || request.headers.get("referrer") || "";
  if (referer) return pageUriFromReferer(referer);
  try {
    const url = new URL(request.url);
    return `${url.origin}/bid-review/`;
  } catch {
    return "https://asbs-site.pages.dev/bid-review/";
  }
}

async function forwardBidReview(env, record, request, kv, fetchImpl) {
  const status = {
    ok: false,
    status: 0,
    skipped: false,
    reason: null,
    time: new Date().toISOString(),
  };
  try {
    const result = await submitIntakeToHubSpot({
      intake: {
        name: record.name,
        email: record.email,
        phone: record.phone,
        organization: record.company,
        notes: bidReviewNotes(record),
      },
      leadId: record.id,
      submittedAt: record.createdAt,
      pageUri: bidReviewPageUri(request),
      pageName: "ASBS Bid Review",
      env,
      fetchImpl: fetchImpl || globalThis.fetch,
    });
    status.ok = result.ok === true;
    status.status = Number(result.status) || 0;
    status.skipped = result.skipped === true;
    status.reason = result.reason || null;
    if (result.detail) status.detail = String(result.detail).slice(0, 500);
  } catch {
    status.reason = "unexpected";
  }
  record.hubspot = status;
  try {
    await kv.put(`bidreview:${record.id}`, JSON.stringify(record));
  } catch {
    console.warn(JSON.stringify({ event: "bid_review_hubspot_store", leadId: record.id, ok: false }));
  }
  return status;
}

function hubspotDelivery(status) {
  return {
    ok: status?.ok === true,
    status: Number(status?.status) || 0,
    skipped: status?.skipped === true,
    reason: status?.reason || null,
  };
}

export async function handlePilotRequest(request, env = {}, kvBinding, options = {}) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";
  if (path !== "/api/bid-review" && path !== "/api/unsubscribe" && path !== "/api/unsubscribes") {
    return null;
  }
  const kv = pilotKv(kvBinding || env.ASBS_STORE);

  if (path === "/api/bid-review") {
    if (request.method === "OPTIONS") return empty(204, request);
    if (request.method !== "POST") return json(405, { message: "That method is not allowed." }, request);
    if (!allowRate(request, "bid-review")) {
      return json(429, { message: "Too many requests. Wait a few minutes and try again." }, request);
    }
    try {
      const body = await readBody(request);
      const payUrl = bidReviewPayUrl(env);
      if (bidReviewQuietSpam(body)) {
        console.info(JSON.stringify({ event: "bid_review_spam", dropped: true }));
        return json(201, {
          ok: true,
          message: bidReviewMessage(payUrl),
          payUrl: payUrl || undefined,
        }, request);
      }
      const fields = validateBidReview(body);
      const record = await saveBidReview(kv, fields);
      const mail = await notifyOwner(env, record);
      const hubspot = hubspotDelivery(await forwardBidReview(env, record, request, kv, options.fetchImpl));
      return json(201, {
        ok: true,
        id: record.id,
        email: { sent: mail.sent === true },
        payUrl: payUrl || undefined,
        message: bidReviewMessage(payUrl),
        hubspot,
      }, request);
    } catch (error) {
      return json(error.status || 500, {
        message: error.status ? error.message : "Something went wrong. Nothing was saved.",
        fields: error.fields || undefined,
      }, request);
    }
  }

  if (path === "/api/unsubscribe") {
    if (request.method === "OPTIONS") return empty(204, request);
    if (request.method !== "POST" && request.method !== "GET") {
      return json(405, { message: "That method is not allowed." }, request);
    }
    if (!allowRate(request, "unsubscribe", 30)) {
      return json(429, { message: "Too many requests. Wait a few minutes and try again." }, request);
    }
    try {
      const query = queryParams(request);
      const body = request.method === "POST" ? await readBody(request) : {};
      const email = validEmail(query.email || body.email || body.e);
      const token = String(query.token || body.token || body.t || "").trim();
      const secret = String(env.UNSUB_SECRET || "").trim();
      if (!email) return json(400, { message: "Enter a valid email address." }, request);
      if (secret) {
        if (!tokensMatch(token, unsubToken(email, secret))) {
          return json(403, { message: "That unsubscribe link was not accepted." }, request);
        }
      } else if (body.confirm !== true && body.confirm !== "true" && body.confirm !== "on" && request.method !== "GET") {
        return json(400, { message: "Confirm the email address to unsubscribe." }, request);
      } else if (!secret && request.method === "GET") {
        return json(400, { message: "Type the email address and confirm to unsubscribe." }, request);
      }
      const record = await saveUnsubscribe(kv, email);
      return json(200, {
        ok: true,
        email: record.email,
        message: "Done. You won't get more email from ASBS at this address.",
      }, request);
    } catch (error) {
      return json(error.status || 500, { message: error.status ? error.message : "The unsubscribe request could not be saved." }, request);
    }
  }

  if (request.method !== "GET") return json(405, { message: "That method is not allowed." }, request);
  const expected = String(env.ADMIN_TOKEN || "").trim();
  if (!expected) return json(503, { message: "The unsubscribe export is not configured." }, request);
  if (!tokensMatch(adminTokenFromRequest(request), expected)) {
    return json(401, { message: "That admin token was not accepted." }, request);
  }
  const rows = await listUnsubscribes(kv);
  return new Response(unsubscribesCsv(rows), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Disposition": "attachment; filename=\"unsubscribes.csv\"",
      ...corsHeaders(request),
    },
  });
}
