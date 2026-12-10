import assert from "node:assert/strict";
import test from "node:test";
import { assignFields, softrConfigFromEnv, softrFromEnv } from "../server/softr.js";
import { createApp } from "../server/app.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";

const ENV = {
  SOFTR_PUSH_ENABLED: "1",
  SOFTR_API_KEY: "softr-test-key",
  SOFTR_DATABASE_ID: "db1",
  SOFTR_CLIENTS_TABLE_ID: "clients",
  SOFTR_INTAKE_TABLE_ID: "intake",
};

const TABLES = {
  data: [
    {
      id: "clients",
      name: "Clients",
      fields: [
        { id: "c-name", name: "Name", type: "SINGLE_LINE_TEXT" },
        { id: "c-biz", name: "Business", type: "SINGLE_LINE_TEXT" },
        { id: "c-email", name: "Email", type: "EMAIL" },
        { id: "c-phone", name: "Phone", type: "PHONE" },
        { id: "c-stage", name: "Stage", type: "SELECT" },
      ],
    },
    {
      id: "intake",
      name: "Intake_Submissions",
      fields: [
        { id: "i-name", name: "Name", type: "SINGLE_LINE_TEXT" },
        { id: "i-biz", name: "Business", type: "SINGLE_LINE_TEXT" },
        { id: "i-email", name: "Email", type: "EMAIL" },
        { id: "i-phone", name: "Phone", type: "PHONE" },
        { id: "i-topic", name: "Topic", type: "SINGLE_LINE_TEXT" },
        { id: "i-notes", name: "Notes", type: "LONG_TEXT" },
        { id: "i-ref", name: "Reference", type: "SINGLE_LINE_TEXT" },
        { id: "i-consent", name: "Consent", type: "CHECKBOX" },
      ],
    },
  ],
};

function intake(overrides = {}) {
  return {
    name: "Preview Person",
    organization: "Preview Co",
    email: "preview.person@example.com",
    phone: "(281) 555-0100",
    serviceInterest: "contracting-readiness",
    notes: "A readiness question.",
    businessCity: "Dallas",
    businessState: "TX",
    consent: true,
    ...overrides,
  };
}

test("Softr push stays off unless every setting is present", async () => {
  let called = false;
  const client = softrFromEnv({}, async () => { called = true; return new Response("{}"); });
  const result = await client.pushIntake({ intake: intake(), leadId: "lead-1" });
  assert.equal(client.configured, false);
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "not_configured");
  assert.equal(called, false);
  assert.equal(softrConfigFromEnv({ ...ENV, SOFTR_API_KEY: "" }).configured, false);
});

test("a configured push creates a Lead client and an intake row with field ids", async () => {
  const calls = [];
  const client = softrFromEnv(ENV, async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method, body: options.body ? JSON.parse(options.body) : null, headers: options.headers });
    if (String(url).endsWith("/tables")) return json(TABLES);
    const table = String(url).includes("/tables/clients/") ? "clients" : "intake";
    return json({ data: { id: `${table}-row`, tableId: table, fields: {} } });
  });
  const result = await client.pushIntake({ intake: intake(), leadId: "lead-1" });
  assert.equal(result.ok, true);
  assert.equal(result.clientId, "clients-row");
  assert.equal(result.intakeId, "intake-row");
  assert.equal(calls.length, 3);
  assert.equal(calls.every((call) => call.headers["Softr-Api-Key"] === "softr-test-key"), true);
  assert.equal(calls.some((call) => call.url.includes("studio-api.softr.io")), false);
  assert.equal(calls.some((call) => /\/users|invite/i.test(call.url)), false);
  const clientBody = calls[1].body.fields;
  assert.equal(clientBody["c-stage"], "Lead");
  assert.equal(clientBody["c-email"], "preview.person@example.com");
  assert.equal(clientBody.Email, undefined);
  const intakeBody = calls[2].body.fields;
  assert.equal(intakeBody["i-topic"], "contracting-readiness");
  assert.equal(intakeBody["i-ref"], "lead-1");
  assert.equal(intakeBody["i-consent"], true);
  assert.equal(JSON.stringify(calls).includes("ssn"), false);
});

test("a Softr failure does not reject the saved intake", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "asbs-softr-"));
  const app = createApp({
    dataDir,
    rootDir: path.resolve("."),
    env: {
      ASBS_ENV: "staging",
      ASBS_DASHBOARD_PASSWORD: "test-dashboard-password",
      ASBS_SESSION_SECRET: "test-session-secret",
      ...ENV,
    },
    calendar: { configured: false, reason: "test", async listBusy() { throw new Error("no"); } },
    mailer: { configured: false, async notify() { return { sent: false }; } },
    softrFetch: async () => new Response("no", { status: 503 }),
  });
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const response = await fetch(base + "/api/intake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Preview Person",
        organization: "Preview Co",
        email: "softr.fail@example.com",
        phone: "(281) 555-0100",
        serviceInterest: "operations",
        consent: true,
        clientSubmissionId: "66666666-6666-4666-8666-666666666666",
      }),
    });
    const data = await response.json();
    assert.equal(response.status, 201);
    assert.match(data.message, /Request received/);
    assert.equal(data.softr.ok, false);
    assert.equal(data.softr.skipped, false);
  } finally {
    app.server.close();
    await once(app.server, "close");
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("unknown Softr columns are skipped and named, not invented", () => {
  const built = assignFields(
    [{ id: "only-email", name: "Email", type: "EMAIL" }],
    { email: "a@example.com", topic: "operations", stage: "Lead" },
  );
  assert.deepEqual(built.fields, { "only-email": "a@example.com" });
  assert.deepEqual(built.missing.sort(), ["stage", "topic"]);
  const phone = assignFields(
    [{ id: "phone", name: "Phone", type: "PHONE" }],
    { phone: "1".repeat(40) },
  );
  assert.equal(phone.fields.phone.length, 25);
});

function json(body) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}
