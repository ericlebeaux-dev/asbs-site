import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { handlePilotRequest } from "../server/pilot.js";
import { memoryPilotKv } from "../server/pilot-kv.js";
import { signedUnsubUrl, unsubToken } from "../server/unsubscribe.js";
import { BID_REVIEW_PAGE_URI, HUBSPOT_FORM_GUID, HUBSPOT_PORTAL_ID } from "../server/hubspot.js";

const root = path.resolve(".");

function read(file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

async function call(kv, env, pathname, { method = "POST", body, headers = {}, fetchImpl } = {}) {
  const request = new Request("https://asbs-site.pages.dev" + pathname, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const response = await handlePilotRequest(request, env, kv, fetchImpl ? { fetchImpl } : {});
  const text = await response.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* CSV stays text. */ }
  return { status: response.status, data, headers: response.headers, text };
}

function bidPayload(overrides = {}) {
  return {
    name: "Test Customer",
    company: "Example Consulting Co",
    email: "pilot.review@example.com",
    phone: "",
    solicitation: "FA3300-00-R-0001",
    agency: "Example Agency",
    reviewRequest: "Please review the past bid package.",
    consent: true,
    company_url: "",
    src: "email-pilot",
    utmSource: "newsletter",
    utmMedium: "email",
    utmCampaign: "bid-review",
    ...overrides,
  };
}

test("bid review and unsubscribe pages stay noindex and off the public lists", () => {
  for (const file of ["bid-review/index.html", "unsubscribe/index.html"]) {
    const html = read(file);
    assert.match(html, /noindex, nofollow/);
    assert.equal(/katy/i.test(html), false, file);
    assert.equal(html.includes("\u2014"), false, file);
    assert.equal(html.includes("\u2013"), false, file);
    assert.equal(/artificial intelligence|\bAI\b/.test(html), false, file);
    assert.equal(/Eric LeBeaux/.test(html), false, file);
    assert.equal(html.includes("streetAddress"), false, file);
  }
  const review = read("bid-review/index.html");
  assert.match(review, /Book a bid review/);
  assert.match(review, /Send us a past or upcoming bid packet, and we'll send back a short written note with the 2 or 3 things we'd fix\./);
  assert.match(review, /within 3 business days after your payment and packet come in/);
  assert.equal(review.includes("after payment clears"), false);
  assert.equal(review.includes("Your review starts once payment clears"), false);
  assert.match(review, /A review can't promise an award, a contract, or a certification\./);
  assert.match(review, /Texas Veteran-Owned Business \(Texas Veterans Commission verified\)/);
  assert.match(review, /The consultation is free\. The bid packet review is \$149\. You'll get the written note within 3 business days after your payment and packet come in\. If we miss that window, you get a full refund\. The full \$149 comes off the bid readiness kit if you go ahead\./);
  assert.equal(/No charge|reply time|free bid review|free review/i.test(review), false);
  const unsub = read("unsubscribe/index.html");
  assert.match(unsub, /Enter your email to stop messages from ASBS\./);
  assert.match(unsub, /Done\. You won't get more email from ASBS at this address\./);
  assert.match(unsub, /id="unsubConfirm" hidden/);
  assert.equal(/\bpilot\b/i.test(unsub), false);
  assert.match(unsub, /\(281\) 925-7980/);
  assert.match(review, /\(281\) 925-7980/);
  assert.equal(review.includes("SAM registration"), false);
  assert.equal(read("index.html").includes("bid-review"), false);
  assert.equal(read("index.html").includes("unsubscribe/"), false);
  assert.equal(read("sitemap.xml").includes("bid-review"), false);
  assert.equal(read("sitemap.xml").includes("unsubscribe"), false);
  assert.match(read("robots.txt"), /Disallow: \/bid-review\//);
  assert.match(read("robots.txt"), /Disallow: \/unsubscribe\//);
});

test("bid review and unsubscribe preflight allow the live site origins", async () => {
  const kv = memoryPilotKv();
  for (const origin of [
    "https://www.americanstandardbusinesssolutions.com",
    "https://americanstandardbusinesssolutions.com",
  ]) {
    for (const pathname of ["/api/bid-review", "/api/unsubscribe", "/api/inquiries"]) {
      if (pathname === "/api/inquiries") continue;
      const request = new Request("https://asbs-site.pages.dev" + pathname, {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        },
      });
      const response = await handlePilotRequest(request, {}, kv);
      assert.equal(response.status, 204, pathname);
      assert.equal(response.headers.get("access-control-allow-origin"), origin);
      assert.equal(response.headers.get("access-control-allow-methods"), "GET, POST, OPTIONS");
      assert.match(response.headers.get("access-control-allow-headers"), /Content-Type/);
    }
  }
  const blocked = await handlePilotRequest(new Request("https://asbs-site.pages.dev/api/bid-review", {
    method: "OPTIONS",
    headers: { Origin: "https://example.com" },
  }), {}, kv);
  assert.equal(blocked.status, 204);
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
});

test("bid review stores a KV record and still succeeds when mail is off", async () => {
  const kv = memoryPilotKv();
  const saved = await call(kv, { ASBS_NOTIFY_EMAIL: "info@americanstandardbusinesssolutions.com" }, "/api/bid-review", {
    body: bidPayload(),
  });
  assert.equal(saved.status, 201);
  assert.equal(saved.data.ok, true);
  assert.equal(saved.data.payUrl, "https://buy.stripe.com/8x2bJ3bYI8ZfbjygnZafS07");
  const raw = await kv.get(`bidreview:${saved.data.id}`);
  const record = JSON.parse(raw);
  assert.equal(record.email, "pilot.review@example.com");
  assert.equal(record.payment, "pending");
  assert.equal(record.src, "email-pilot");
  assert.equal(record.utmSource, "newsletter");
  assert.equal(record.utmCampaign, "bid-review");
});

test("bid review uses the default Stripe payment link and keeps the paid thank-you behind paid=1", () => {
  const review = read("bid-review/index.html");
  const script = read("assets/js/bid-review.js");
  assert.match(review, /id="paidThanks" hidden/);
  assert.match(review, /Payment received\. Your 3 business day clock starts once we have your payment and packet\./);
  assert.match(script, /params\(\)\.get\("paid"\) === "1"/);
  assert.match(script, /thanks\.hidden = true/);
  assert.match(read("assets/js/config.js"), /https:\/\/buy\.stripe\.com\/8x2bJ3bYI8ZfbjygnZafS07/);
  assert.equal(review.includes("\u2014"), false);
  assert.equal(review.includes("\u2013"), false);
});

test("bid review returns the default Stripe link, and an env override replaces it", async () => {
  const kv = memoryPilotKv();
  const saved = await call(kv, {}, "/api/bid-review", {
    body: bidPayload({ email: "default.pay@example.com" }),
  });
  assert.equal(saved.status, 201);
  assert.equal(saved.data.payUrl, "https://buy.stripe.com/8x2bJ3bYI8ZfbjygnZafS07");
});

test("bid review returns the payment URL when BID_REVIEW_PAY_URL is set", async () => {
  const kv = memoryPilotKv();
  const saved = await call(kv, { BID_REVIEW_PAY_URL: "https://pay.example/bid-review" }, "/api/bid-review", {
    body: bidPayload({ email: "pay.review@example.com" }),
  });
  assert.equal(saved.status, 201);
  assert.equal(saved.data.payUrl, "https://pay.example/bid-review");
  assert.match(saved.data.message, /within 3 business days after your payment and packet come in/);
});

test("bid review honeypot looks successful and does not store", async () => {
  const kv = memoryPilotKv();
  const spam = await call(kv, {}, "/api/bid-review", {
    body: bidPayload({ company_url: "https://spam.example", email: "spam.review@example.com" }),
  });
  assert.equal(spam.status, 201);
  const listed = await kv.list({ prefix: "bidreview:" });
  assert.equal(listed.keys.length, 0);
});

test("unsubscribe accepts a signed token and the CSV export needs ADMIN_TOKEN", async () => {
  const kv = memoryPilotKv();
  const secret = "pilot-unsub-secret";
  const email = "Pilot.User@Example.com";
  const token = unsubToken(email, secret);
  const saved = await call(kv, { UNSUB_SECRET: secret }, `/api/unsubscribe?e=${encodeURIComponent(email)}&t=${token}`, {
    body: { email, token },
  });
  assert.equal(saved.status, 200);
  const stored = JSON.parse(await kv.get("unsub:pilot.user@example.com"));
  assert.equal(stored.email, "pilot.user@example.com");
  assert.equal(typeof stored.unsubscribedAt, "string");

  const denied = await call(kv, { ADMIN_TOKEN: "admin-secret" }, "/api/unsubscribes", { method: "GET" });
  assert.equal(denied.status, 401);
  const exported = await call(kv, { ADMIN_TOKEN: "admin-secret" }, "/api/unsubscribes", {
    method: "GET",
    headers: { Authorization: "Bearer admin-secret" },
  });
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get("content-type"), /text\/csv/);
  assert.match(exported.text, /pilot.user@example.com/);
});

test("unsubscribe form fallback works when UNSUB_SECRET is unset", async () => {
  const kv = memoryPilotKv();
  const saved = await call(kv, {}, "/api/unsubscribe", {
    body: { email: "fallback@example.com", confirm: true },
  });
  assert.equal(saved.status, 200);
  assert.equal(JSON.parse(await kv.get("unsub:fallback@example.com")).email, "fallback@example.com");
});

test("RFC 8058 one-click POST unsubscribes with the signed query params", async () => {
  const kv = memoryPilotKv();
  const secret = "pilot-unsub-secret";
  const email = "oneclick@example.com";
  const token = unsubToken(email, secret);
  const request = new Request(`https://asbs-site.pages.dev/api/unsubscribe?e=${encodeURIComponent(email)}&t=${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "List-Unsubscribe=One-Click",
  });
  const response = await handlePilotRequest(request, { UNSUB_SECRET: secret }, kv);
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(await kv.get("unsub:oneclick@example.com")).email, "oneclick@example.com");
});

test("bid review forwards an allowed HubSpot payload and still returns the pay URL when HubSpot fails", async () => {
  const allowed = new Set(["email", "firstname", "lastname", "phone", "company", "message", "naics", "nigp", "code_description"]);
  const enabled = {
    HUBSPOT_INTAKE_ENABLED: "1",
    HUBSPOT_PORTAL_ID: HUBSPOT_PORTAL_ID,
    HUBSPOT_FORM_GUID: HUBSPOT_FORM_GUID,
  };
  const kv = memoryPilotKv();
  const calls = [];
  const saved = await call(kv, enabled, "/api/bid-review", {
    body: bidPayload({
      name: "Test Customer",
      company: "Example Consulting Co",
      email: "bid.hubspot@example.com",
      phone: "(281) 555-0100",
      src: "email-pilot",
      utmSource: "newsletter",
    }),
    fetchImpl: async (_url, init) => {
      calls.push(JSON.parse(init.body));
      return new Response("{}", { status: 200 });
    },
  });
  assert.equal(saved.status, 201);
  assert.equal(saved.data.payUrl, "https://buy.stripe.com/8x2bJ3bYI8ZfbjygnZafS07");
  assert.deepEqual(saved.data.hubspot, { ok: true, status: 200, skipped: false, reason: null });
  assert.equal("detail" in saved.data.hubspot, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].fields.every((field) => allowed.has(field.name)), true);
  const fields = Object.fromEntries(calls[0].fields.map((field) => [field.name, field.value]));
  assert.equal(fields.email, "bid.hubspot@example.com");
  assert.equal(fields.company, "Example Consulting Co");
  assert.equal(fields.message.startsWith("Bid review request ($149)"), true);
  assert.match(fields.message, /Solicitation: FA3300-00-R-0001/);
  assert.match(fields.message, /Agency: Example Agency/);
  assert.match(fields.message, /Payment: pending/);
  assert.match(fields.message, /Consent: yes/);
  assert.match(fields.message, /Source: email-pilot/);
  assert.match(fields.message, /UTM source: newsletter/);
  assert.equal(calls[0].context.pageName, "ASBS Bid Review");
  assert.equal(calls[0].context.pageUri, BID_REVIEW_PAGE_URI);
  assert.equal("hutk" in calls[0].context, false);
  assert.equal("ipAddress" in calls[0].context, false);
  const record = JSON.parse(await kv.get(`bidreview:${saved.data.id}`));
  assert.equal(record.hubspot.ok, true);
  assert.equal(record.payment, "pending");

  const disabledKv = memoryPilotKv();
  let disabledCalls = 0;
  const disabled = await call(disabledKv, { HUBSPOT_INTAKE_ENABLED: "0" }, "/api/bid-review", {
    body: bidPayload({ email: "bid.disabled@example.com" }),
    fetchImpl: async () => {
      disabledCalls += 1;
      return new Response("{}", { status: 200 });
    },
  });
  assert.equal(disabled.status, 201);
  assert.equal(disabledCalls, 0);

  const spamKv = memoryPilotKv();
  let spamCalls = 0;
  const spam = await call(spamKv, enabled, "/api/bid-review", {
    body: bidPayload({ company_url: "https://spam.example", email: "bid.spam@example.com" }),
    fetchImpl: async () => {
      spamCalls += 1;
      return new Response("{}", { status: 200 });
    },
  });
  assert.equal(spam.status, 201);
  assert.equal(spamCalls, 0);

  const failKv = memoryPilotKv();
  const failed = await call(failKv, enabled, "/api/bid-review", {
    body: bidPayload({ email: "bid.fail@example.com" }),
    fetchImpl: async () => {
      throw new Error("network down");
    },
  });
  assert.equal(failed.status, 201);
  assert.equal(failed.data.payUrl, "https://buy.stripe.com/8x2bJ3bYI8ZfbjygnZafS07");
  const failedRecord = JSON.parse(await failKv.get(`bidreview:${failed.data.id}`));
  assert.equal(failedRecord.hubspot.ok, false);
  assert.deepEqual(failed.data.hubspot, { ok: false, status: 0, skipped: false, reason: null });
  assert.equal(JSON.stringify(failed.data).includes("detail"), false);
});

test("bid review sends HubSpot a tracked production page URI", async () => {
  const enabled = {
    HUBSPOT_INTAKE_ENABLED: "1",
    HUBSPOT_PORTAL_ID: HUBSPOT_PORTAL_ID,
    HUBSPOT_FORM_GUID: HUBSPOT_FORM_GUID,
  };
  const cases = [
    { headers: {}, expected: BID_REVIEW_PAGE_URI },
    {
      headers: { Referer: "https://asbs-site.pages.dev/bid-review/" },
      expected: BID_REVIEW_PAGE_URI,
    },
    {
      headers: { Referer: "https://www.americanstandardbusinesssolutions.com/bid-review/" },
      expected: "https://www.americanstandardbusinesssolutions.com/bid-review/",
    },
  ];
  for (const [index, item] of cases.entries()) {
    const calls = [];
    const saved = await call(memoryPilotKv(), enabled, "/api/bid-review", {
      headers: item.headers,
      body: bidPayload({ email: `bid.pageuri.${index}@example.com` }),
      fetchImpl: async (_url, init) => {
        calls.push(JSON.parse(init.body));
        return new Response("{}", { status: 200 });
      },
    });
    assert.equal(saved.status, 201);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].context.pageUri, item.expected);
    assert.equal(calls[0].context.pageName, "ASBS Bid Review");
  }
});

test("bid review stores a scrubbed HubSpot error detail and logs spam and store failures without personal data", async () => {
  const enabled = {
    HUBSPOT_INTAKE_ENABLED: "1",
    HUBSPOT_PORTAL_ID: HUBSPOT_PORTAL_ID,
    HUBSPOT_FORM_GUID: HUBSPOT_FORM_GUID,
  };
  const kv = memoryPilotKv();
  const rejected = await call(kv, enabled, "/api/bid-review", {
    body: bidPayload({ email: "bid.detail@example.com", phone: "(281) 555-0199" }),
    fetchImpl: async () => new Response("Rejected bid.detail@example.com (281) 555-0199", { status: 400 }),
  });
  assert.equal(rejected.status, 201);
  assert.deepEqual(rejected.data.hubspot, { ok: false, status: 400, skipped: false, reason: null });
  assert.equal(JSON.stringify(rejected.data).includes("bid.detail@example.com"), false);
  assert.equal(JSON.stringify(rejected.data).includes("Rejected"), false);
  const stored = JSON.parse(await kv.get(`bidreview:${rejected.data.id}`));
  assert.match(stored.hubspot.detail, /\[redacted\]/);
  assert.equal(stored.hubspot.detail.includes("bid.detail@example.com"), false);

  const logs = [];
  const originalInfo = console.info;
  const originalWarn = console.warn;
  console.info = (line) => logs.push(String(line));
  console.warn = (line) => logs.push(String(line));
  try {
    const spam = await call(memoryPilotKv(), enabled, "/api/bid-review", {
      body: bidPayload({ company_url: "https://spam.example", email: "bid.spam-log@example.com", name: "Spam Person" }),
    });
    assert.equal(spam.status, 201);

    const failing = memoryPilotKv();
    const originalPut = failing.put.bind(failing);
    let writes = 0;
    failing.put = async (key, value) => {
      writes += 1;
      if (writes > 1) throw new Error("kv write failed");
      return originalPut(key, value);
    };
    const saved = await call(failing, enabled, "/api/bid-review", {
      body: bidPayload({ email: "bid.store@example.com" }),
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    assert.equal(saved.status, 201);
  } finally {
    console.info = originalInfo;
    console.warn = originalWarn;
  }
  const joined = logs.join("\n");
  assert.match(joined, /bid_review_spam/);
  assert.match(joined, /bid_review_hubspot_store/);
  assert.equal(joined.includes("bid.spam-log@example.com"), false);
  assert.equal(joined.includes("Spam Person"), false);
  assert.equal(joined.includes("bid.store@example.com"), false);
});

test("unsubscribe does not forward to HubSpot", async () => {
  const kv = memoryPilotKv();
  let calls = 0;
  const saved = await call(kv, {
    HUBSPOT_INTAKE_ENABLED: "1",
    HUBSPOT_PORTAL_ID: HUBSPOT_PORTAL_ID,
    HUBSPOT_FORM_GUID: HUBSPOT_FORM_GUID,
  }, "/api/unsubscribe", {
    body: { email: "unsub.hubspot@example.com", confirm: true },
    fetchImpl: async () => {
      calls += 1;
      return new Response("{}", { status: 200 });
    },
  });
  assert.equal(saved.status, 200);
  assert.equal(calls, 0);
});

test("unsub-link script prints a signed preview URL", () => {
  const result = spawnSync(process.execPath, ["scripts/unsub-link.js", "footer@example.com"], {
    encoding: "utf8",
    env: { ...process.env, UNSUB_SECRET: "pilot-unsub-secret", UNSUB_BASE_URL: "https://asbs-site.pages.dev" },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), signedUnsubUrl("footer@example.com", "pilot-unsub-secret", "https://asbs-site.pages.dev"));
});
