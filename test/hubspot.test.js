import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../server/app.js";
import {
  BID_REVIEW_PAGE_URI,
  HUBSPOT_FORM_GUID,
  HUBSPOT_PORTAL_ID,
  HUBSPOT_TIMEOUT_MS,
  INTAKE_PAGE_NAME,
  INTAKE_PAGE_URI,
  buildHubSpotSubmission,
  hubspotConfigFromEnv,
  pageUriFromReferer,
  splitName,
  scrubHubSpotDetail,
  submitIntakeToHubSpot,
  trackedHubSpotPageUri,
} from "../server/hubspot.js";
import { validateIntake } from "../server/validate.js";

const LEAD_ID = "5dfacc95-a894-4ff3-a028-dde4f9ab9cb2";
const SUBMITTED = "2026-11-11T00:40:00.000Z";

function intake(overrides = {}) {
  return validateIntake({
    name: "TEST ASBS HubSpot Sync - Do Not Contact",
    organization: "TEST - delete me",
    email: "asbs-hubspot-test-20261110@example.com",
    phone: "000-000-0000",
    consent: true,
    company_url: "",
    based: "Testville, TX",
    serviceInterest: "operations",
    serviceArea: "Greater Houston",
    timeline: "Next quarter",
    notes: "TEST SUBMISSION - delete",
    naics: "541611",
    nigp: "918-00 (test)",
    code_description: "Test record for HubSpot sync",
    ...overrides,
  });
}

function fieldMap(submission) {
  return Object.fromEntries(submission.fields.map((field) => [field.name, field.value]));
}

test("intake fields map to the public HubSpot form without a token or tracking context", () => {
  const saved = intake();
  const submission = buildHubSpotSubmission(saved, {
    leadId: LEAD_ID,
    submittedAt: SUBMITTED,
    pageUri: INTAKE_PAGE_URI,
  });
  const fields = fieldMap(submission);
  assert.deepEqual(splitName(saved.name), {
    firstname: "TEST ASBS HubSpot Sync - Do Not",
    lastname: "Contact",
  });
  assert.equal(fields.firstname, "TEST ASBS HubSpot Sync - Do Not");
  assert.equal(fields.lastname, "Contact");
  assert.equal(fields.email, "asbs-hubspot-test-20261110@example.com");
  assert.equal(fields.phone, "000-000-0000");
  assert.equal(fields.company, "TEST - delete me");
  assert.match(fields.naics, /^541611 - /);
  assert.equal(fields.nigp, "918-00 - (test)");
  assert.equal(fields.code_description, "Test record for HubSpot sync");
  assert.equal(fields.message.startsWith("TEST SUBMISSION - delete\n"), true);
  assert.match(fields.message, /Service area: Greater Houston/);
  assert.match(fields.message, /Services of interest: Growth, expansion, and readiness/);
  assert.match(fields.message, /Timeline: Next quarter/);
  assert.equal(fields.client_key, undefined);
  assert.equal(submission.fields.some((field) => field.name === "client_key"), false);
  assert.match(fields.message, /Client key: WEB-5DFACC95/);
  assert.match(fields.message, new RegExp(`Submission id: ${LEAD_ID}`));
  assert.match(fields.message, new RegExp(`Submitted: ${SUBMITTED}`));
  assert.equal(submission.context.pageUri, INTAKE_PAGE_URI);
  assert.equal(submission.context.pageName, INTAKE_PAGE_NAME);
  assert.equal("hutk" in submission.context, false);
  assert.equal("ipAddress" in submission.context, false);
  assert.equal(submission.fields.every((field) => field.objectTypeId === "0-1"), true);
  assert.equal(pageUriFromReferer(""), INTAKE_PAGE_URI);
  assert.equal(pageUriFromReferer("https://www.americanstandardbusinesssolutions.com/intake.html"), INTAKE_PAGE_URI);
  assert.equal(trackedHubSpotPageUri("https://www.americanstandardbusinesssolutions.com/bid-review/", BID_REVIEW_PAGE_URI), "https://www.americanstandardbusinesssolutions.com/bid-review/");
  assert.equal(trackedHubSpotPageUri("https://americanstandardbusinesssolutions.com/bid-review/", BID_REVIEW_PAGE_URI), "https://americanstandardbusinesssolutions.com/bid-review/");
  assert.equal(trackedHubSpotPageUri("https://asbs-site.pages.dev/bid-review/", BID_REVIEW_PAGE_URI), BID_REVIEW_PAGE_URI);
  assert.equal(trackedHubSpotPageUri("https://preview.asbs-site.pages.dev/bid-review/", BID_REVIEW_PAGE_URI), BID_REVIEW_PAGE_URI);
  assert.equal(hubspotConfigFromEnv({}).portalId, HUBSPOT_PORTAL_ID);
  assert.equal(hubspotConfigFromEnv({}).formGuid, HUBSPOT_FORM_GUID);
  assert.equal(HUBSPOT_TIMEOUT_MS, 8000);
  const named = buildHubSpotSubmission(saved, {
    leadId: LEAD_ID,
    submittedAt: SUBMITTED,
    pageName: "ASBS Bid Review",
  });
  assert.equal(named.context.pageName, "ASBS Bid Review");
  assert.equal(submission.context.pageName, INTAKE_PAGE_NAME);
  assert.equal(splitName("Ada").lastname, "");
  assert.deepEqual(splitName("Eric LeBeaux"), { firstname: "Eric", lastname: "LeBeaux" });
  assert.deepEqual(splitName("Mary Ann Smith"), { firstname: "Mary Ann", lastname: "Smith" });
  const single = fieldMap(buildHubSpotSubmission(intake({ name: "Ada" }), { leadId: LEAD_ID, submittedAt: SUBMITTED }));
  assert.equal(single.firstname, "Ada");
  assert.equal(single.lastname, undefined);
  const spaced = fieldMap(buildHubSpotSubmission(intake({ name: "  Eric   LeBeaux  " }), { leadId: LEAD_ID, submittedAt: SUBMITTED }));
  assert.equal(spaced.firstname, "Eric");
  assert.equal(spaced.lastname, "LeBeaux");
});

test("HubSpot retries once after a timeout or 5xx and does not retry a 4xx", async () => {
  const saved = intake({ name: "Ada Lovelace", email: "ada@example.com", notes: "Hello" });
  const logs = [];
  let timeouts = 0;
  const enabled = {
    HUBSPOT_INTAKE_ENABLED: "1",
    HUBSPOT_PORTAL_ID: HUBSPOT_PORTAL_ID,
    HUBSPOT_FORM_GUID: HUBSPOT_FORM_GUID,
  };
  const timeoutResult = await submitIntakeToHubSpot({
    intake: saved,
    leadId: LEAD_ID,
    submittedAt: SUBMITTED,
    env: enabled,
    timeoutMs: 20,
    log: (entry) => logs.push(entry),
    fetchImpl: (_url, init) => new Promise((resolve, reject) => {
      timeouts += 1;
      if (timeouts === 1) {
        const fail = () => {
          const error = new Error("timed out");
          error.name = "TimeoutError";
          reject(error);
        };
        if (init.signal.aborted) fail();
        else init.signal.addEventListener("abort", fail, { once: true });
        return;
      }
      resolve(new Response("{}", { status: 200 }));
    }),
  });
  assert.equal(timeouts, 2);
  assert.equal(timeoutResult.status, 200);
  assert.equal(timeoutResult.ok, true);

  let serverErrors = 0;
  const recovered = await submitIntakeToHubSpot({
    intake: saved,
    leadId: LEAD_ID,
    submittedAt: SUBMITTED,
    env: enabled,
    log: (entry) => logs.push(entry),
    fetchImpl: async () => {
      serverErrors += 1;
      return new Response("busy", { status: serverErrors === 1 ? 503 : 200 });
    },
  });
  assert.equal(serverErrors, 2);
  assert.equal(recovered.status, 200);

  let rejected = 0;
  const clientError = await submitIntakeToHubSpot({
    intake: saved,
    leadId: LEAD_ID,
    submittedAt: SUBMITTED,
    env: enabled,
    log: (entry) => logs.push(entry),
    fetchImpl: async () => {
      rejected += 1;
      return new Response("no", { status: 400 });
    },
  });
  assert.equal(rejected, 1);
  assert.equal(clientError.ok, false);
  assert.equal(clientError.status, 400);
  assert.equal(clientError.detail, "no");

  const logged = JSON.stringify(logs);
  assert.equal(logged.includes("ada@example.com"), false);
  assert.equal(logged.includes("Ada Lovelace"), false);
  assert.equal(logs.every((entry) => entry.leadId === LEAD_ID && entry.event === "hubspot_intake"), true);
});

test("a rejected HubSpot response keeps a truncated error detail without PII", async () => {
  const saved = intake({ name: "Ada Lovelace", email: "ada@example.com", notes: "Hello" });
  const logs = [];
  const long = `Invalid email ada@example.com and phone (281) 555-0100. ${"x".repeat(600)}`;
  const result = await submitIntakeToHubSpot({
    intake: saved,
    leadId: LEAD_ID,
    submittedAt: SUBMITTED,
    env: {
      HUBSPOT_INTAKE_ENABLED: "1",
      HUBSPOT_PORTAL_ID: HUBSPOT_PORTAL_ID,
      HUBSPOT_FORM_GUID: HUBSPOT_FORM_GUID,
    },
    log: (entry) => logs.push(entry),
    fetchImpl: async () => new Response(long, { status: 400 }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.detail.length <= 500, true);
  assert.equal(result.detail.includes("ada@example.com"), false);
  assert.equal(result.detail.includes("555-0100"), false);
  assert.match(result.detail, /\[redacted\]/);
  assert.equal(scrubHubSpotDetail("a".repeat(520)).length, 500);
  const logged = JSON.stringify(logs);
  assert.equal(logged.includes("ada@example.com"), false);
  assert.equal(logged.includes(result.detail), false);
});

test("a HubSpot failure still saves the intake and records hubspotStatus", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "asbs-hubspot-"));
  let calls = 0;
  const app = createApp({
    dataDir,
    rootDir: path.resolve("."),
    now: () => new Date("2026-11-11T00:40:00.000Z"),
    calendar: { configured: false, reason: "test", async listBusy() { throw new Error("no"); } },
    mailer: { configured: false, async notify() { return { sent: false }; } },
    hubspotFetch: async () => {
      calls += 1;
      throw new Error("network down");
    },
    hubspotTimeoutMs: 20,
    env: {
      ASBS_ENV: "staging",
      ASBS_DASHBOARD_PASSWORD: "test-dashboard-password",
      ASBS_SESSION_SECRET: "test-session-secret",
      HUBSPOT_INTAKE_ENABLED: "1",
      HUBSPOT_PORTAL_ID: HUBSPOT_PORTAL_ID,
      HUBSPOT_FORM_GUID: HUBSPOT_FORM_GUID,
    },
  });
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const response = await fetch(base + "/api/intake", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Referer: "https://www.americanstandardbusinesssolutions.com/intake.html",
      },
      body: JSON.stringify({
        name: "TEST ASBS HubSpot Sync - Do Not Contact",
        organization: "TEST - delete me",
        email: "hubspot.down@example.com",
        phone: "000-000-0000",
        consent: true,
        based: "Testville, TX",
        serviceInterest: "operations",
        notes: "TEST SUBMISSION - delete",
      }),
    });
    const data = await response.json();
    assert.equal(response.status, 201);
    assert.equal(data.hubspot.ok, false);
    assert.equal(data.hubspot.status, 0);
    assert.equal(calls, 2);
    const login = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "test-dashboard-password" }),
    });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const dash = await fetch(base + "/api/dashboard", { headers: { cookie } });
    const body = await dash.json();
    const lead = body.leads.find((item) => item.email === "hubspot.down@example.com");
    assert.equal(lead.hubspotStatus.ok, false);
    assert.equal(lead.hubspotStatus.status, 0);
  } finally {
    app.server.close();
    await once(app.server, "close");
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("pages contact inquiries forward allowed HubSpot fields and Render inquiries do not", async () => {
  const allowed = new Set(["email", "firstname", "lastname", "phone", "company", "message", "naics", "nigp", "code_description"]);
  async function postInquiry(pagesMode, hubspotFetch) {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "asbs-inquiry-"));
    const app = createApp({
      dataDir,
      rootDir: path.resolve("."),
      pagesMode,
      hubspotFetch,
      env: {
        ASBS_ENV: "staging",
        ASBS_DASHBOARD_PASSWORD: "test-dashboard-password",
        ASBS_SESSION_SECRET: "test-session-secret",
        HUBSPOT_INTAKE_ENABLED: "1",
        HUBSPOT_PORTAL_ID: HUBSPOT_PORTAL_ID,
        HUBSPOT_FORM_GUID: HUBSPOT_FORM_GUID,
      },
    });
    app.server.listen(0, "127.0.0.1");
    await once(app.server, "listening");
    const base = `http://127.0.0.1:${app.server.address().port}`;
    try {
      const response = await fetch(base + "/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test Customer",
          organization: "Example Consulting Co",
          email: "contact.hubspot@example.com",
          phone: "(281) 555-0100",
          topic: "consulting",
          message: "Please call about a notice.",
          consent: true,
        }),
      });
      assert.equal(response.status, 201);
    } finally {
      app.server.close();
      await once(app.server, "close");
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  }

  const pagesCalls = [];
  await postInquiry(true, async (_url, init) => {
    pagesCalls.push(JSON.parse(init.body));
    return new Response("{}", { status: 200 });
  });
  assert.equal(pagesCalls.length, 1);
  const fields = Object.fromEntries(pagesCalls[0].fields.map((field) => [field.name, field.value]));
  assert.equal(pagesCalls[0].fields.every((field) => allowed.has(field.name)), true);
  assert.equal(fields.email, "contact.hubspot@example.com");
  assert.equal(fields.company, "Example Consulting Co");
  assert.match(fields.message, /^Website contact\nTopic: consulting\nPlease call about a notice\./);
  assert.equal(JSON.stringify(pagesCalls[0]).includes("Please call about a notice."), true);

  let renderCalls = 0;
  await postInquiry(false, async () => {
    renderCalls += 1;
    return new Response("{}", { status: 200 });
  });
  assert.equal(renderCalls, 0);
});
