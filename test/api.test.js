import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { clientIp, createApp, loadConfig } from "../server/app.js";
import { mailerFromEnv } from "../server/mail.js";
import { sheetsFromEnv } from "../server/sheets.js";

const NOW = "2026-10-26T12:00:00.000Z";

function disconnectedCalendar() {
  return {
    configured: false,
    reason: "not configured in test",
    async listBusy() { throw new Error("listBusy should not run"); },
    async createEvent() { throw new Error("createEvent should not run"); },
    async updateEvent() { throw new Error("updateEvent should not run"); },
    async deleteEvent() { throw new Error("deleteEvent should not run"); },
  };
}

async function start({ env = {}, calendar = disconnectedCalendar(), password = "test-dashboard-password", mailer, sheets, hubspotFetch, hubspotTimeoutMs, hubspotLog } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "asbs-"));
  const app = createApp({
    dataDir,
    rootDir: path.resolve("."),
    now: () => new Date(NOW),
    calendar,
    hubspotFetch: hubspotFetch || (async () => new Response("{}", { status: 200 })),
    ...(hubspotTimeoutMs ? { hubspotTimeoutMs } : {}),
    ...(hubspotLog ? { hubspotLog } : {}),
    ...(mailer ? { mailer } : {}),
    ...(sheets ? { sheets } : {}),
    env: {
      ASBS_ENV: "staging",
      ASBS_DASHBOARD_PASSWORD: password,
      ASBS_SESSION_SECRET: password ? "test-session-secret" : "",
      ...env,
    },
  });
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  return {
    app,
    base: `http://127.0.0.1:${app.server.address().port}`,
    async stop() {
      app.server.close();
      await once(app.server, "close");
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

async function api(base, method, pathname, body, headers = {}) {
  const response = await fetch(base + pathname, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = {};
  if (text) data = JSON.parse(text);
  return { status: response.status, data, headers: response.headers };
}

function customer(overrides = {}) {
  return {
    name: "Test Customer",
    organization: "Example Consulting Co",
    email: "test.customer@example.com",
    phone: "(281) 555-0100",
    consent: true,
    company_url: "",
    ...overrides,
  };
}

test("hosted PORT binds all interfaces and local default stays loopback", () => {
  const local = loadConfig({ env: { PORT: "", ASBS_HOST: "", ASBS_PORT: "" } });
  assert.equal(local.host, "127.0.0.1");
  assert.equal(local.port, 8787);
  const hosted = loadConfig({ env: { PORT: "10000", ASBS_HOST: "", ASBS_PORT: "8787" } });
  assert.equal(hosted.host, "0.0.0.0");
  assert.equal(hosted.port, 10000);
  const pinned = loadConfig({ env: { PORT: "10000", ASBS_HOST: "127.0.0.1" } });
  assert.equal(pinned.host, "127.0.0.1");
  assert.equal(pinned.port, 10000);
});

test("health, packages, and static protections", async () => {
  const ctx = await start();
  try {
    const health = await api(ctx.base, "GET", "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.calendar.connected, false);
    assert.equal(health.data.payments.livePackageCheckout, false);
    assert.equal(health.data.timezone, "America/Chicago");
    assert.equal(health.data.intakeRevision, "2026-11-11-autodeploy-probe");
    assert.equal(health.data.turnstile.enabled, false);
    assert.equal(health.data.turnstile.siteKey, undefined);

    const packages = await api(ctx.base, "GET", "/api/packages");
    assert.equal(packages.data.purchasable, false);
    assert.equal(packages.data.pricingStatus, "approved");
    assert.deepEqual(
      packages.data.packages.map((item) => [item.id, item.name, item.price]),
      [
        ["free-consultation", "Free consultation", "Free"],
        ["bid-readiness-assessment", "Bid Readiness Assessment", "$199"],
        ["quick-bid-review", "Quick Bid Review", "$249"],
        ["sam-registration-prep", "SAM.gov Registration Prep", "$349"],
        ["registration-bundle", "Registration Bundle", "$599"],
        ["certification-support", "Certification support", "$599 each"],
        ["contractor-launch", "Contractor Launch", "$999"],
        ["monitor", "Monitor", "$350/month"],
        ["starter-bid", "Starter Bid", "$1,000/month"],
        ["growth", "Growth", "$1,800/month"],
        ["full-capture", "Full Capture", "$2,800/month"],
      ],
    );
    assert.equal(health.data.payments.pricingStatus, "approved");
    assert.equal(health.data.payments.livePackageCheckout, false);
    assert.equal(health.data.bookingHorizonDays, 365);
    assert.equal(health.data.mail.configured, false);
    assert.equal(health.data.mail.from, undefined);
    assert.equal(health.data.mail.customerConfirmations, false);
    assert.equal(JSON.stringify(health.data).includes("americanstandardsolutions@gmail.com"), false);
    assert.equal(health.data.mail.transport, "gmail_api");
    const healthz = await api(ctx.base, "GET", "/healthz");
    assert.equal(healthz.status, 200);
    assert.equal(healthz.data.ok, true);
    assert.equal(healthz.data.mail, false);
    assert.equal(healthz.data.customerConfirmations, false);
    assert.equal(JSON.stringify(healthz.data).includes("@"), false);

    const home = await fetch(ctx.base + "/");
    assert.equal(home.status, 200);
    assert.match(await home.text(), /Start free consultation|Request a free consultation/);

    assert.equal((await fetch(ctx.base + "/server/app.js")).status, 404);
    assert.equal((await fetch(ctx.base + "/.env")).status, 404);
    assert.equal((await fetch(ctx.base + "/assets/../../server/app.js")).status, 404);
    assert.equal((await api(ctx.base, "GET", "/api/dashboard")).status, 401);
  } finally {
    await ctx.stop();
  }
});

test("health can report customer confirmations without an address", async () => {
  const ctx = await start({ env: { ASBS_CUSTOMER_CONFIRMATIONS: "1" } });
  try {
    const health = await api(ctx.base, "GET", "/api/health");
    assert.equal(health.data.mail.customerConfirmations, true);
    assert.equal(health.data.mail.configured, false);
    assert.equal(health.data.mail.from, undefined);
    const healthz = await api(ctx.base, "GET", "/healthz");
    assert.equal(healthz.data.customerConfirmations, true);
    assert.equal(healthz.data.mail, false);
    assert.equal(JSON.stringify(health.data).includes("@"), false);
    assert.equal(JSON.stringify(healthz.data).includes("@"), false);
  } finally {
    await ctx.stop();
  }
});

test("intake validates, deduplicates, and rejects sensitive fields", async () => {
  const ctx = await start();
  try {
    const intake = {
      ...customer(),
      businessCity: "Katy",
      businessState: "TX",
      serviceArea: "Nationwide",
      businessDescription: "Office supply reseller.",
      industry: "Facilities",
      serviceInterest: "contracting-readiness",
      contractingLevel: ["federal"],
      leadSource: "website",
      challenges: "Need a readiness checklist.",
    };
    const first = await api(ctx.base, "POST", "/api/intake", intake);
    assert.equal(first.status, 201);
    assert.equal(first.data.duplicate, false);
    const second = await api(ctx.base, "POST", "/api/intake", intake);
    assert.equal(second.status, 200);
    assert.equal(second.data.duplicate, true);
    assert.equal(second.data.leadId, first.data.leadId);

    const rejected = await api(ctx.base, "POST", "/api/intake", { ...intake, ssn: "000-00-0000" });
    assert.equal(rejected.status, 400);
    const noConsent = await api(ctx.base, "POST", "/api/intake", { ...intake, email: "other@example.com", consent: false });
    assert.equal(noConsent.status, 400);

    const login = await api(ctx.base, "POST", "/api/auth/login", { password: "test-dashboard-password" });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie");
    const dash = await api(ctx.base, "GET", "/api/dashboard", null, { cookie: cookie.split(";")[0] });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.leads.length, 1);
    assert.match(dash.data.report.financial.note, /No verified collected revenue|not revenue|not synced/i);
    assert.equal(dash.data.report.financial.verifiedCollectedCents, 0);
  } finally {
    await ctx.stop();
  }
});

test("booking prevents double booking and reports a disconnected calendar", async () => {
  const ctx = await start();
  try {
    const slots = await api(ctx.base, "GET", "/api/slots?type=discovery_15");
    assert.equal(slots.data.calendarConnected, false);
    const first = slots.data.slots[0];
    const second = slots.data.slots[1];
    const third = slots.data.slots[2];
    const payload = {
      ...customer(),
      type: "discovery_15",
      meetingMode: "phone",
      serviceInterest: "contracting-readiness",
      start: first.start,
    };
    const booked = await api(ctx.base, "POST", "/api/bookings", payload);
    assert.equal(booked.status, 201);
    assert.equal(booked.data.calendar.eventCreated, false);
    assert.match(booked.data.calendar.message, /not on the owner's Google Calendar/i);
    assert.ok(booked.data.cancelToken);

    const conflict = await api(ctx.base, "POST", "/api/bookings", { ...payload, email: "second@example.com" });
    assert.equal(conflict.status, 409);
    const buffered = await api(ctx.base, "POST", "/api/bookings", { ...payload, email: "third@example.com", start: second.start });
    assert.equal(buffered.status, 409);

    const moved = await api(ctx.base, "POST", `/api/bookings/${booked.data.bookingId}/reschedule`, {
      token: booked.data.cancelToken,
      start: third.start,
    });
    assert.equal(moved.status, 200);
    assert.equal(Date.parse(moved.data.start), Date.parse(third.start));

    const badCancel = await api(ctx.base, "POST", `/api/bookings/${booked.data.bookingId}/cancel`, { token: "nope" });
    assert.equal(badCancel.status, 403);
    const cancelled = await api(ctx.base, "POST", `/api/bookings/${booked.data.bookingId}/cancel`, { token: booked.data.cancelToken });
    assert.equal(cancelled.status, 200);
    const open = await api(ctx.base, "GET", "/api/slots?type=discovery_15");
    assert.equal(open.data.slots.some((slot) => slot.start === first.start), true);
  } finally {
    await ctx.stop();
  }
});

test("connected calendar creates one event and rolls back when creation fails", async () => {
  const calls = [];
  const calendar = {
    configured: true,
    reason: null,
    async listBusy() {
      return [{ start: new Date("2026-10-27T14:00:00.000Z"), end: new Date("2026-10-27T14:15:00.000Z") }];
    },
    async createEvent(booking) {
      calls.push(booking);
      if (booking.email === "fail@example.com") throw Object.assign(new Error("Calendar rejected the event."), { status: 503 });
      return { eventId: "evt_1", meetLink: "https://meet.google.com/aaa-bbbb-ccc" };
    },
    async updateEvent() { return { eventId: "evt_1", meetLink: "https://meet.google.com/aaa-bbbb-ccc" }; },
    async deleteEvent(id) { calls.push(["delete", id]); },
  };
  const ctx = await start({ calendar });
  try {
    const slots = await api(ctx.base, "GET", "/api/slots?type=qualified_30");
    assert.equal(slots.data.slots.some((slot) => slot.start === "2026-10-27T14:00:00.000Z"), false);
    // Wednesday 1:00 p.m. and 2:00 p.m. Central. Tuesday is no longer offered.
    const start = "2026-10-28T18:00:00.000Z";
    const booked = await api(ctx.base, "POST", "/api/bookings", {
      ...customer({ email: "meet@example.com" }),
      type: "qualified_30",
      meetingMode: "meet",
      serviceInterest: "quick-bid-review",
      packageId: "quick-bid-review",
      start,
    });
    assert.equal(booked.status, 201);
    assert.equal(booked.data.calendar.eventCreated, true);
    assert.equal(booked.data.meetLink, "https://meet.google.com/aaa-bbbb-ccc");
    assert.equal(calls[0].attendees, undefined);

    const failed = await api(ctx.base, "POST", "/api/bookings", {
      ...customer({ email: "fail@example.com" }),
      type: "qualified_30",
      meetingMode: "phone",
      serviceInterest: "supplies",
      start: "2026-10-28T19:00:00.000Z",
    });
    assert.equal(failed.status, 503);
    const again = await api(ctx.base, "GET", "/api/slots?type=qualified_30");
    assert.equal(again.data.slots.some((slot) => slot.start === slots.data.slots[1].start), true);

    const removed = await api(ctx.base, "POST", `/api/bookings/${booked.data.bookingId}/cancel`, { token: booked.data.cancelToken });
    assert.equal(removed.status, 200);
    assert.deepEqual(calls.at(-1), ["delete", "evt_1"]);
  } finally {
    await ctx.stop();
  }
});

test("vendor registration stores a private document the public site cannot read", async () => {
  const ctx = await start();
  try {
    const pdf = Buffer.from("%PDF-1.1\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF").toString("base64");
    const saved = await api(ctx.base, "POST", "/api/vendors", {
      legalName: "Example Supply LLC",
      contactName: "Pat Example",
      email: "vendor@example.com",
      phone: "(713) 555-0199",
      services: "Janitorial supplies",
      coverage: "Texas",
      teamingInterest: "later",
      consent: true,
      company_url: "",
      document: { filename: "redacted-w9.pdf", mimeType: "application/pdf", dataBase64: pdf },
    });
    assert.equal(saved.status, 201);
    assert.match(saved.data.message, /does not guarantee/i);
    const hidden = await fetch(ctx.base + "/data/uploads/nope.pdf");
    assert.equal(hidden.status, 404);
    const login = await api(ctx.base, "POST", "/api/auth/login", { password: "wrong-password" });
    assert.equal(login.status, 401);
    const good = await api(ctx.base, "POST", "/api/auth/login", { password: "test-dashboard-password" });
    const cookie = good.headers.get("set-cookie").split(";")[0];
    const file = await fetch(ctx.base + `/api/documents/${saved.data.documentId}`, { headers: { cookie } });
    assert.equal(file.status, 200);
    assert.equal(file.headers.get("content-type"), "application/pdf");
    const anonymous = await fetch(ctx.base + `/api/documents/${saved.data.documentId}`);
    assert.equal(anonymous.status, 401);

    const payment = await api(ctx.base, "PATCH", `/api/leads/${saved.data.leadId}`, {
      payment: { amountCents: 100, attestation: "maybe" },
    }, { cookie });
    assert.equal(payment.status, 400);
  } finally {
    await ctx.stop();
  }
});

test("a quote is saved when confirmation email throws", async () => {
  const ctx = await start({
    mailer: {
      configured: true,
      async notify() {
        throw new Error("mailbox unavailable");
      },
    },
  });
  try {
    const quote = await api(ctx.base, "POST", "/api/quotes", {
      name: "Test Customer",
      organization: "Example Consulting Co",
      email: "quote.customer@example.com",
      phone: "",
      buyer_type: "Government",
      services: ["Office Supplies (424120)"],
      quantity_scope: "One case of paper",
      timeline: "November",
      details: "Need a quote for copy paper.",
      consent: true,
      company_url: "",
      _honey: "",
    });
    assert.equal(quote.status, 201);
    assert.equal(quote.data.email.sent, false);
    assert.match(quote.data.message, /quote request was received/i);
    assert.match(quote.data.message, /does not set a response time/);
    assert.doesNotMatch(quote.data.message, /promptly|business day/i);
    assert.doesNotMatch(quote.data.message, /confirmation email was sent/i);

    const refused = await api(ctx.base, "POST", "/api/quotes", {
      name: "Test Customer",
      email: "other.quote@example.com",
      consent: false,
    });
    assert.equal(refused.status, 400);
  } finally {
    await ctx.stop();
  }
});

test("dashboard trends follow the selected Central Time range", async () => {
  const ctx = await start();
  try {
    const viewed = await api(ctx.base, "POST", "/api/events", {
      name: "page_view",
      path: "/index.html",
      viewport: "desktop",
    });
    assert.equal(viewed.status, 204);
    const login = await api(ctx.base, "POST", "/api/auth/login", { password: "test-dashboard-password" });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const dash = await api(ctx.base, "GET", "/api/dashboard?days=30", null, { cookie });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.report.spanDays, 30);
    assert.equal(dash.data.report.trends.length, 30);
    assert.equal(dash.data.report.trends.at(-1).date, "2026-10-26");
    assert.equal(dash.data.report.trends.at(-1).pageViews, 1);
    assert.equal(dash.data.report.trends[0].pageViews, 0);
    assert.equal(dash.data.report.website.topPages[0].path, "/index.html");
    assert.match(dash.data.report.persistence, /restart/i);
    const fallback = await api(ctx.base, "GET", "/api/dashboard?days=14", null, { cookie });
    assert.equal(fallback.data.report.spanDays, 7);
    assert.equal(fallback.data.report.trends.length, 7);
    const quarter = await api(ctx.base, "GET", "/api/reports/weekly?days=90", null, { cookie });
    assert.equal(quarter.data.trends.length, 90);
  } finally {
    await ctx.stop();
  }
});

test("dashboard login is unavailable until a password is configured", async () => {
  const ctx = await start({ password: "" });
  try {
    const login = await api(ctx.base, "POST", "/api/auth/login", { password: "anything" });
    assert.equal(login.status, 503);
  } finally {
    await ctx.stop();
  }
});

test("CORS allows the production website origin on API routes", async () => {
  const ctx = await start();
  try {
    const origin = "https://www.americanstandardbusinesssolutions.com";
    const preflight = await fetch(ctx.base + "/api/health", {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "GET",
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
    assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");

    const apex = await fetch(ctx.base + "/api/events", {
      method: "OPTIONS",
      headers: {
        Origin: "https://americanstandardbusinesssolutions.com",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type",
      },
    });
    assert.equal(apex.status, 204);
    assert.equal(apex.headers.get("access-control-allow-origin"), "https://americanstandardbusinesssolutions.com");
    assert.equal(apex.headers.get("access-control-allow-credentials"), "true");

    const health = await api(ctx.base, "GET", "/api/health", null, { Origin: origin });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("access-control-allow-origin"), origin);
    assert.equal(health.headers.get("access-control-allow-credentials"), "true");

    const blocked = await fetch(ctx.base + "/api/health", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "GET" },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.headers.get("access-control-allow-origin"), null);
    assert.equal(blocked.headers.get("access-control-allow-credentials"), null);
  } finally {
    await ctx.stop();
  }
});

test("intake stores NAICS and NIGP on the lead and does not send mail", async () => {
  const notices = [];
  const mailer = {
    configured: false,
    async notify(submission) {
      notices.push(submission);
      return { sent: false, customerSent: false, ownerSent: false, reason: "not_configured" };
    },
  };
  const ctx = await start({ mailer });
  try {
    const file = await fetch(ctx.base + "/assets/codes/naics-2022.json");
    assert.equal(file.status, 200);
    assert.match(file.headers.get("content-type") || "", /json/);
    const naics = [
      "541511 — Custom Computer Programming Services",
      "541512 — Computer Systems Design Services",
    ].join("\n");
    const nigp = ["910-39 — visitor note", "905"].join("\n");
    const intake = {
      ...customer({ email: "codes.customer@example.com" }),
      businessCity: "Katy",
      businessState: "TX",
      serviceArea: "Texas",
      businessDescription: "Software and facilities support.",
      industry: "Professional services",
      serviceInterest: "free-consultation",
      contractingLevel: ["federal", "state"],
      naics,
      nigp,
    };
    const saved = await api(ctx.base, "POST", "/api/intake", intake);
    assert.equal(saved.status, 201);
    assert.equal(saved.data.email.sent, false);
    assert.equal(notices.length, 1);
    assert.match(notices[0].summaryLines.join("\n"), /NAICS: 541511 - Custom Computer Programming Services; 541512 - Computer Systems Design Services/);
    assert.match(notices[0].summaryLines.join("\n"), /NIGP: 910-39 - visitor note; 905/);

    const rejected = await api(ctx.base, "POST", "/api/intake", {
      ...intake,
      email: "bad.code@example.com",
      naics: "000000",
    });
    assert.equal(rejected.status, 400);

    const login = await api(ctx.base, "POST", "/api/auth/login", { password: "test-dashboard-password" });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const dash = await api(ctx.base, "GET", "/api/dashboard", null, { cookie });
    const lead = dash.data.leads.find((item) => item.email === "codes.customer@example.com");
    assert.ok(lead);
    assert.equal(lead.intake.naics, [
      "541511 - Custom Computer Programming Services",
      "541512 - Computer Systems Design Services",
    ].join("\n"));
    assert.equal(lead.intake.nigp, ["910-39 - visitor note", "905"].join("\n"));
    assert.equal(dash.data.leads.some((item) => item.email === "bad.code@example.com"), false);
  } finally {
    await ctx.stop();
  }
});

test("step 1 alone is a valid intake and a full intake keeps the work description", async () => {
  const ctx = await start({
    mailer: { configured: false, async notify() { return { sent: false, reason: "not_configured" }; } },
  });
  try {
    const step1 = await api(ctx.base, "POST", "/api/intake", {
      ...customer({ email: "step1.only@example.com" }),
      based: "Katy, TX",
      serviceInterest: "operations",
      notes: "Opening a second location.",
      leadSource: "",
    });
    assert.equal(step1.status, 201);
    assert.equal(step1.data.email.sent, false);

    const conflict = await api(ctx.base, "POST", "/api/intake", {
      ...customer({ email: "conflict.codes@example.com" }),
      based: "Katy, TX",
      serviceInterest: "contracting-readiness",
      contractingLevel: ["federal", "none"],
    });
    assert.equal(conflict.status, 400);

    const full = await api(ctx.base, "POST", "/api/intake", {
      ...customer({ email: "full.intake@example.com" }),
      businessCity: "Katy",
      businessState: "TX",
      serviceInterest: "contracting-readiness",
      contractingLevel: ["federal", "local"],
      serviceArea: "Greater Houston",
      industry: "Software",
      businessDescription: "Custom software for offices.",
      naics: "541511",
      nigp: "123-45",
      code_description: "We write custom software for small offices.",
      uei: "Z12345678901",
      timeline: "Next quarter",
      leadSource: "referral",
    });
    assert.equal(full.status, 201);

    const login = await api(ctx.base, "POST", "/api/auth/login", { password: "test-dashboard-password" });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const dash = await api(ctx.base, "GET", "/api/dashboard", null, { cookie });
    const first = dash.data.leads.find((item) => item.email === "step1.only@example.com");
    const second = dash.data.leads.find((item) => item.email === "full.intake@example.com");
    assert.equal(first.intake.businessCity, "Katy");
    assert.equal(first.intake.businessState, "TX");
    assert.equal(first.intake.serviceArea, "");
    assert.equal(first.intake.industry, "");
    assert.equal(first.intake.businessDescription, "");
    assert.equal(first.intake.code_description, "");
    assert.equal(first.intake.notes, "Opening a second location.");
    assert.equal(first.intake.leadSource, "");
    assert.equal(second.intake.code_description, "We write custom software for small offices.");
    assert.match(second.intake.naics, /541511 - Custom Computer Programming Services/);
    assert.equal(second.intake.nigp, "123-45");
    assert.equal(second.intake.uei, "Z12345678901");
    assert.equal(dash.data.leads.some((item) => item.email === "conflict.codes@example.com"), false);
  } finally {
    await ctx.stop();
  }
});

test("client IP uses the first forwarded address only from a proxy", () => {
  assert.equal(clientIp({
    headers: { "x-forwarded-for": "203.0.113.8, 10.0.0.4" },
    socket: { remoteAddress: "10.20.0.8" },
  }), "203.0.113.8");
  assert.equal(clientIp({
    headers: { "x-forwarded-for": "203.0.113.8" },
    socket: { remoteAddress: "::ffff:10.0.0.4" },
  }), "203.0.113.8");
  assert.equal(clientIp({
    headers: { "x-forwarded-for": "203.0.113.8" },
    socket: { remoteAddress: "8.8.8.8" },
  }), "8.8.8.8");
  assert.equal(clientIp({
    headers: {},
    socket: { remoteAddress: "203.0.113.9" },
  }), "203.0.113.9");
});

test("login limits follow the forwarded client IP", async () => {
  const ctx = await start();
  try {
    for (let i = 0; i < 8; i += 1) {
      const attempt = await api(ctx.base, "POST", "/api/auth/login", { password: "nope" }, { "x-forwarded-for": "203.0.113.10" });
      assert.equal(attempt.status, 401);
    }
    const blocked = await api(ctx.base, "POST", "/api/auth/login", { password: "nope" }, { "x-forwarded-for": "203.0.113.10" });
    assert.equal(blocked.status, 429);
    const other = await api(ctx.base, "POST", "/api/auth/login", { password: "nope" }, { "x-forwarded-for": "203.0.113.11" });
    assert.equal(other.status, 401);
  } finally {
    await ctx.stop();
  }
});

test("honeypot and too-fast intake or vendor posts look successful but are not stored", async () => {
  let hubspotCalls = 0;
  const ctx = await start({
    hubspotFetch: async () => {
      hubspotCalls += 1;
      return new Response("{}", { status: 200 });
    },
  });
  const started = Date.parse(NOW);
  try {
    const honeypot = await api(ctx.base, "POST", "/api/intake", {
      ...customer({ email: "bot.intake@example.com", name: "Bot Person" }),
      based: "Testville, TX",
      serviceInterest: "operations",
      company_url: "https://spam.example",
      formStartedAt: started - 20000,
    });
    assert.equal(honeypot.status, 201);
    assert.match(honeypot.data.message, /intake was received/i);

    const rushed = await api(ctx.base, "POST", "/api/intake", {
      ...customer({ email: "rushed.intake@example.com" }),
      based: "Testville, TX",
      serviceInterest: "operations",
      company_url: "",
      formStartedAt: started - 500,
    });
    assert.equal(rushed.status, 201);

    const real = await api(ctx.base, "POST", "/api/intake", {
      ...customer({ email: "real.intake@example.com" }),
      based: "Testville, TX",
      serviceInterest: "operations",
      company_url: "",
      formStartedAt: started - 10000,
      notes: "A real note.",
    });
    assert.equal(real.status, 201);
    assert.equal(real.data.hubspot.skipped, true);
    assert.equal(real.data.hubspot.status, 0);

    const vendorBot = await api(ctx.base, "POST", "/api/vendors", {
      legalName: "Bot Supply",
      contactName: "Bot Vendor",
      email: "bot.vendor@example.com",
      phone: "(713) 555-0199",
      services: "Supplies",
      coverage: "Texas",
      teamingInterest: "no",
      consent: true,
      company_url: "filled",
      formStartedAt: started - 20000,
    });
    assert.equal(vendorBot.status, 201);
    assert.match(vendorBot.data.message, /does not guarantee/i);

    const login = await api(ctx.base, "POST", "/api/auth/login", { password: "test-dashboard-password" });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const dash = await api(ctx.base, "GET", "/api/dashboard", null, { cookie });
    const emails = dash.data.leads.map((lead) => lead.email);
    assert.equal(emails.includes("bot.intake@example.com"), false);
    assert.equal(emails.includes("rushed.intake@example.com"), false);
    assert.equal(emails.includes("bot.vendor@example.com"), false);
    assert.equal(emails.includes("real.intake@example.com"), true);
    assert.equal(hubspotCalls, 0);
  } finally {
    await ctx.stop();
  }
});

test("three intake requests stay three records and a retry does not alert again", async () => {
  const notices = [];
  let hubspotCalls = 0;
  const ctx = await start({
    env: {
      HUBSPOT_INTAKE_ENABLED: "1",
      HUBSPOT_PORTAL_ID: "247883336",
      HUBSPOT_FORM_GUID: "2f694034-1873-43f6-b6f8-f57264d7c5f8",
    },
    mailer: {
      configured: true,
      owner: "owner@example.com",
      async notify(submission) {
        notices.push(submission.email);
        return { sent: false, customerSent: false, ownerSent: true };
      },
    },
    hubspotFetch: async () => {
      hubspotCalls += 1;
      return new Response("{}", { status: 200 });
    },
  });
  try {
    const ids = [
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
      "33333333-3333-4333-8333-333333333333",
    ];
    const saved = [];
    for (const id of ids) {
      const response = await api(ctx.base, "POST", "/api/intake", {
        ...customer({ email: "same.person@example.com", phone: "" }),
        serviceInterest: "contracting-readiness",
        clientSubmissionId: id,
      });
      assert.equal(response.status, 201);
      assert.equal(response.data.replay, false);
      assert.equal(response.data.durable, true);
      assert.match(response.data.message, /Request received\. Reference /);
      assert.doesNotMatch(response.data.message, /promptly|business day/i);
      saved.push(response.data.leadId);
    }
    assert.equal(new Set(saved).size, 3);
    const replay = await api(ctx.base, "POST", "/api/intake", {
      ...customer({ email: "same.person@example.com", phone: "" }),
      serviceInterest: "operations",
      notes: "This retry must not create another alert.",
      clientSubmissionId: ids[0],
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.data.replay, true);
    assert.equal(replay.data.leadId, saved[0]);
    assert.equal(notices.length, 3);
    assert.equal(hubspotCalls, 3);

    const viewed = await api(ctx.base, "POST", "/api/events", {
      name: "intake_view",
      path: "/intake.html",
      viewport: "mobile",
      meta: {
        id: "intake",
        sessionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        source: "newsletter",
        email: "leak-check@example.net",
        notes: "please call",
      },
    });
    assert.equal(viewed.status, 204);
    await api(ctx.base, "POST", "/api/events", {
      name: "intake_view",
      path: "/intake.html",
      viewport: "mobile",
      meta: { id: "intake", sessionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
    });
    await api(ctx.base, "POST", "/api/events", {
      name: "consult_cta_click",
      path: "/services.html",
      viewport: "desktop",
      meta: { id: "consult_cta" },
    });
    const blocked = await api(ctx.base, "POST", "/api/events", {
      name: "qualified_lead",
      path: "/",
      viewport: "desktop",
      meta: { id: "qualified" },
    });
    assert.equal(blocked.status, 400);

    const login = await api(ctx.base, "POST", "/api/auth/login", { password: "test-dashboard-password" });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const dash = await api(ctx.base, "GET", "/api/dashboard", null, { cookie });
    const leads = dash.data.leads.filter((lead) => lead.email === "same.person@example.com");
    assert.equal(leads.length, 3);
    assert.equal(dash.data.report.website.acceptedIntakes, 3);
    assert.equal(dash.data.report.website.intakeSessions, 1);
    assert.equal(dash.data.report.website.consultCtaClicks, 1);
    assert.equal(JSON.stringify(dash.data).includes("leak-check@example.net"), false);
    assert.equal(JSON.stringify(dash.data).includes("please call"), false);
  } finally {
    await ctx.stop();
  }
});

test("HubSpot, owner email, and live sheet rows fire once and a retry is quiet", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ href: String(url), body: options.body ? String(options.body) : "" });
    if (String(url).includes("oauth2.googleapis.com")) {
      return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const env = {
    GOOGLE_CLIENT_ID: "client",
    GOOGLE_CLIENT_SECRET: "secret",
    GOOGLE_GMAIL_REFRESH_TOKEN: "gmail-token",
    GOOGLE_SHEETS_REFRESH_TOKEN: "sheets-token",
    SHEETS_LIBRARY_ID: "sheet-id",
    SHEETS_LIVE_WRITES: "1",
    ASBS_NOTIFY_EMAIL: "info@americanstandardbusinesssolutions.com",
    HUBSPOT_INTAKE_ENABLED: "1",
    HUBSPOT_PORTAL_ID: "247883336",
    HUBSPOT_FORM_GUID: "2f694034-1873-43f6-b6f8-f57264d7c5f8",
  };
  const ctx = await start({
    env,
    mailer: mailerFromEnv(env, fetchImpl),
    sheets: sheetsFromEnv(env, fetchImpl),
    hubspotFetch: async (url, options = {}) => {
      calls.push({ href: String(url), body: options.body ? String(options.body) : "", hubspot: true });
      return new Response("{}", { status: 200 });
    },
  });
  const submissionId = "55555555-5555-4555-8555-555555555555";
  const payload = {
    ...customer({ organization: "Plain Example Co" }),
    serviceInterest: "contracting-readiness",
    clientSubmissionId: submissionId,
  };
  try {
    const first = await api(ctx.base, "POST", "/api/intake", payload);
    assert.equal(first.status, 201);
    assert.equal(first.data.replay, false);
    assert.equal(first.data.durable, true);
    assert.equal(first.data.hubspot.ok, true);
    assert.equal(first.data.sheets.written, true);
    const replay = await api(ctx.base, "POST", "/api/intake", payload);
    assert.equal(replay.status, 200);
    assert.equal(replay.data.replay, true);
    assert.equal(replay.data.leadId, first.data.leadId);
    const sends = calls.filter((call) => call.href.includes("/messages/send"));
    const sheets = calls.filter((call) => call.href.includes("sheets.googleapis.com") && call.href.includes(":append"));
    const hubspot = calls.filter((call) => call.hubspot);
    assert.equal(sends.length, 1);
    const raw = JSON.parse(sends[0].body).raw;
    const pad = raw.length % 4 === 0 ? "" : "=".repeat(4 - (raw.length % 4));
    const notice = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64").toString("utf8");
    assert.match(notice, /To: info@americanstandardbusinesssolutions.com/);
    assert.doesNotMatch(notice, /promptly|business day/i);
    assert.equal(sheets.length, 1);
    assert.match(sheets[0].body, /Plain Example Co/);
    assert.doesNotMatch(sheets[0].body, /\[TEST\]/);
    assert.equal(hubspot.length, 1);
    assert.match(hubspot[0].href, /247883336\/2f694034-1873-43f6-b6f8-f57264d7c5f8/);
    const example = fs.readFileSync(path.join(path.resolve("."), ".env.example"), "utf8");
    assert.match(example, /^ASBS_NOTIFY_EMAIL=info@americanstandardbusinesssolutions\.com$/m);
    assert.match(example, /^HUBSPOT_INTAKE_ENABLED=1$/m);
    assert.match(example, /^HUBSPOT_PORTAL_ID=247883336$/m);
    assert.match(example, /^HUBSPOT_FORM_GUID=2f694034-1873-43f6-b6f8-f57264d7c5f8$/m);
    assert.match(example, /^SHEETS_LIVE_WRITES=1$/m);
    assert.match(example, /^GOOGLE_GMAIL_REFRESH_TOKEN=$/m);
    assert.match(example, /^GOOGLE_SHEETS_REFRESH_TOKEN=$/m);
  } finally {
    await ctx.stop();
  }
});
