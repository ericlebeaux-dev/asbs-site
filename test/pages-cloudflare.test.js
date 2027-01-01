import assert from "node:assert/strict";
import test from "node:test";
import { createKvStore } from "../server/kv-store.js";
import { pagesMailerFromEnv } from "../server/pages-mail.js";
import { createNodeResponse, toNodeRequest } from "../server/fetch-adapter.js";
import { createRuntime, handleHttp } from "../server/app.js";
import { onPagesRequest, pagesHubSpotEnv } from "../functions/_lib/handler.js";
import { HUBSPOT_FORM_GUID, HUBSPOT_PORTAL_ID } from "../server/hubspot.js";

test("kv store saves an intake lead and survives a reload", async () => {
  const memory = new Map();
  const kv = {
    async get(key) { return memory.has(key) ? memory.get(key) : null; },
    async put(key, value) { memory.set(key, value); },
  };
  const store = createKvStore(kv);
  await store.ready();
  const saved = await store.createCustomerLead({
    name: "Test Customer",
    organization: "Example Consulting Co",
    email: "pages.store@example.com",
    phone: "(281) 555-0100",
    serviceInterest: "operations",
  }, { sourceForm: "intake", submissionId: "11111111-1111-4111-8111-111111111111" });
  await store.flush();
  const again = createKvStore(kv);
  await again.ready();
  assert.equal(again.snapshot().leads.length, 1);
  assert.equal(again.snapshot().leads[0].id, saved.lead.id);
});

test("mock mailer reports an owner alert without calling Gmail", async () => {
  const mailer = pagesMailerFromEnv({
    ASBS_MAIL_MOCK: "1",
    ASBS_NOTIFY_EMAIL: "info@americanstandardbusinesssolutions.com",
  }, async () => {
    throw new Error("fetch should not run");
  });
  const result = await mailer.notify({
    kind: "intake",
    name: "Test Customer",
    email: "visitor@example.com",
    phone: "(281) 555-0100",
    organization: "Example Consulting Co",
    summaryLines: ["Interest: operations"],
  });
  assert.equal(mailer.mock, true);
  assert.equal(result.ownerSent, true);
  assert.equal(result.customerSent, false);
});

test("pages runtime accepts an intake and records a mocked owner alert", async () => {
  const store = createKvStore();
  await store.ready();
  const mailer = pagesMailerFromEnv({
    ASBS_MAIL_MOCK: "1",
    ASBS_NOTIFY_EMAIL: "info@americanstandardbusinesssolutions.com",
  });
  const runtime = createRuntime({
    env: {
      ASBS_ENV: "staging",
      ASBS_NOTIFY_EMAIL: "info@americanstandardbusinesssolutions.com",
      ASBS_MAIL_MOCK: "1",
    },
    store,
    mailer,
    pagesMode: true,
    hubspotFetch: async () => new Response("{}", { status: 200 }),
  });
  const request = new Request("http://127.0.0.1/api/intake", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Test Customer",
      organization: "Example Consulting Co",
      email: "pages.intake@example.com",
      phone: "(281) 555-0100",
      consent: true,
      company_url: "",
      serviceInterest: "contracting-readiness",
      leadSource: "website",
    }),
  });
  const req = await toNodeRequest(request);
  const res = createNodeResponse();
  await handleHttp(req, res, runtime);
  await store.flush();
  const response = res.toResponse();
  const data = await response.json();
  assert.equal(response.status, 201);
  assert.equal(typeof data.leadId, "string");
  assert.equal(store.snapshot().leads.length, 1);
});

test("live site origins can preflight the Pages inquiry API", async () => {
  for (const origin of [
    "https://www.americanstandardbusinesssolutions.com",
    "https://americanstandardbusinesssolutions.com",
  ]) {
    const response = await onPagesRequest({
      request: new Request("https://asbs-site.pages.dev/api/inquiries", {
        method: "OPTIONS",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        },
      }),
      env: {},
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
    assert.match(response.headers.get("access-control-allow-headers"), /Content-Type/);
  }
});

test("bid review returns 503 when ASBS_STORE is missing and intake still runs", async () => {
  const missing = await onPagesRequest({
    request: new Request("https://asbs-site.pages.dev/api/bid-review", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://www.americanstandardbusinesssolutions.com",
      },
      body: JSON.stringify({
        name: "Test Customer",
        company: "Example Consulting Co",
        email: "missing.store@example.com",
        solicitation: "FA3300-00-R-0001",
        agency: "Example Agency",
        reviewRequest: "Please review the packet.",
        consent: true,
      }),
    }),
    env: {},
  });
  const missingBody = await missing.json();
  assert.equal(missing.status, 503);
  assert.match(missingBody.message, /storage is not configured/);
  assert.equal(missing.headers.get("access-control-allow-origin"), "https://www.americanstandardbusinesssolutions.com");

  const intake = await onPagesRequest({
    request: new Request("https://asbs-site.pages.dev/api/intake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test Customer",
        organization: "Example Consulting Co",
        email: "intake.nostore@example.com",
        phone: "(281) 555-0100",
        consent: true,
        company_url: "",
        serviceInterest: "contracting-readiness",
        leadSource: "website",
      }),
    }),
    env: { HUBSPOT_INTAKE_ENABLED: "0" },
    hubspotFetch: async () => {
      throw new Error("HubSpot should stay off for this intake check");
    },
  });
  assert.equal(intake.status, 201);
});

test("pages.dev defaults HubSpot on, and other hosts stay off unless configured", async () => {
  const preview = pagesHubSpotEnv(new Request("https://asbs-site.pages.dev/api/health"), {});
  assert.equal(preview.HUBSPOT_INTAKE_ENABLED, "1");
  assert.equal(preview.HUBSPOT_PORTAL_ID, HUBSPOT_PORTAL_ID);
  assert.equal(preview.HUBSPOT_FORM_GUID, HUBSPOT_FORM_GUID);

  const disabled = pagesHubSpotEnv(new Request("https://asbs-site.pages.dev/api/health"), {
    HUBSPOT_INTAKE_ENABLED: "0",
  });
  assert.equal(disabled.HUBSPOT_INTAKE_ENABLED, "0");

  const local = pagesHubSpotEnv(new Request("http://127.0.0.1/api/health"), {});
  assert.equal(local.HUBSPOT_INTAKE_ENABLED, undefined);

  const other = pagesHubSpotEnv(new Request("https://preview.asbs-site.pages.dev/api/health"), {});
  assert.equal(other.HUBSPOT_INTAKE_ENABLED, undefined);

  const health = await onPagesRequest({
    request: new Request("https://asbs-site.pages.dev/api/health"),
    env: {},
  });
  const body = await health.json();
  assert.equal(health.status, 200);
  assert.equal(body.leads.hubspotEnabled, true);

  const localHealth = await onPagesRequest({
    request: new Request("http://127.0.0.1:8788/api/health"),
    env: {},
  });
  const localBody = await localHealth.json();
  assert.equal(localBody.leads.hubspotEnabled, false);
});
