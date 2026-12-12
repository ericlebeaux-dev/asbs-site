import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { createApp } from "../server/app.js";
import {
  clientEntries,
  clientKeyFromSubmission,
  softrConfigFromEnv,
  softrFromEnv,
  writeFields,
} from "../server/softr.js";

const ENV = {
  SOFTR_PUSH_ENABLED: "1",
  SOFTR_API_KEY: "softr-test-key",
  SOFTR_DATABASE_ID: "db1",
  SOFTR_CLIENTS_TABLE_ID: "clients",
  SOFTR_INTAKE_TABLE_ID: "intake",
};

const TABLES = JSON.parse(fs.readFileSync(new URL("./fixtures/softr-tables.json", import.meta.url), "utf8"));
const LEAD_ID = "66666666-6666-4666-8666-666666666666";
const WHEN = "2026-12-10T01:04:00.000Z";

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
    businessDescription: "A small firm.",
    industry: "Facilities",
    timeline: "This quarter",
    consultationType: "free consultation",
    leadSource: "website",
    consent: true,
    ...overrides,
  };
}

test("Softr push stays off unless every setting is present", async () => {
  let called = false;
  const client = softrFromEnv({}, async () => { called = true; return new Response("{}"); });
  const result = await client.pushIntake({ intake: intake(), leadId: LEAD_ID, submittedAt: WHEN });
  assert.equal(client.configured, false);
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "not_configured");
  assert.equal(called, false);
  assert.equal(softrConfigFromEnv({ ...ENV, SOFTR_API_KEY: "" }).configured, false);
});

test("a configured push maps the real Clients and Intake_Submissions columns", async () => {
  const calls = [];
  const logs = [];
  const client = softrFromEnv(ENV, async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method, body: options.body ? JSON.parse(options.body) : null, headers: options.headers });
    if (String(url).endsWith("/tables")) return json(TABLES);
    const table = String(url).includes("/tables/clients/") ? "clients" : "intake";
    return json({ data: { id: `${table}-row`, tableId: table, fields: {} } });
  }, { log: (entry) => logs.push(entry) });
  const result = await client.pushIntake({ intake: intake(), leadId: LEAD_ID, submittedAt: WHEN });
  assert.equal(result.ok, true);
  assert.equal(calls[0].url, "https://tables-api.softr.io/api/v1/databases/db1/tables");
  assert.equal(calls[0].method, "GET");
  assert.equal(calls.some((call) => call.url.includes("studio-api.softr.io")), false);
  const clientBody = calls[1].body.fields;
  assert.equal(clientBody.c_display_name, "Preview Co");
  assert.equal(clientBody.c_email, "preview.person@example.com");
  assert.equal(clientBody.c_phone, "(281) 555-0100");
  assert.equal(clientBody.c_stage, "Lead");
  assert.equal(clientBody.c_client_key, "WEB-66666666");
  assert.equal(clientBody.c_created, "2026-12-10");
  assert.equal(clientBody.c_internal_notes, `Website intake ${LEAD_ID} topic: contracting-readiness`);
  assert.equal(clientBody.c_invited, undefined);
  assert.equal(clientBody.c_invite_date, undefined);
  assert.equal(clientBody.c_pilot, undefined);
  assert.equal(clientBody.c_disclosure, undefined);
  const intakeBody = calls[2].body.fields;
  assert.equal(intakeBody.i_contact_name, "Preview Person");
  assert.equal(intakeBody.i_contact_email, "preview.person@example.com");
  assert.equal(intakeBody.i_contact_phone, "(281) 555-0100");
  assert.equal(intakeBody.i_business, "Preview Co");
  assert.equal(intakeBody.i_city, "Dallas");
  assert.equal(intakeBody.i_state, "TX");
  assert.equal(intakeBody.i_description, "A small firm.");
  assert.equal(intakeBody.i_industry, "Facilities");
  assert.equal(intakeBody.i_timeline, "This quarter");
  assert.equal(intakeBody.i_consultation, "free consultation");
  assert.equal(intakeBody.i_how_heard, "website");
  assert.equal(intakeBody.i_services, "contracting-readiness");
  assert.equal(intakeBody.i_notes, "A readiness question.");
  assert.equal(intakeBody.i_consent_date, "2026-12-10");
  assert.equal(intakeBody.i_client_key, "WEB-66666666");
  assert.equal(intakeBody.i_stage, "Lead");
  assert.equal(intakeBody.i_submitted, WHEN);
  assert.equal(intakeBody.i_goal, undefined);
  assert.equal(intakeBody.i_contact_title, undefined);
  assert.equal(intakeBody.i_preferred, undefined);
  assert.equal(intakeBody.i_zip, undefined);
  assert.equal(result.dropped.includes("intake_notes"), false);
  assert.equal(result.dropped.includes("consent_date"), false);
  assert.equal(JSON.stringify(logs).includes("preview.person@example.com"), false);
  assert.equal(JSON.stringify(logs).includes("A readiness question"), false);
});

test("Display_name uses the contact name when the business name is blank", () => {
  const built = writeFields(TABLES.data[0].fields, clientEntries({ name: "Preview Person", organization: "" }, LEAD_ID, WHEN));
  assert.equal(built.fields.c_display_name, "Preview Person");
});

test("a select value that is not an option is dropped and an empty record is not posted", async () => {
  const tables = structuredClone(TABLES);
  const services = tables.data[1].fields.find((field) => field.name === "services_interested");
  services.type = "SELECT";
  services.options = { choices: [{ id: "svc-other", label: "Something else" }] };
  const calls = [];
  const client = softrFromEnv(ENV, async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method, body: options.body ? JSON.parse(options.body) : null });
    if (String(url).endsWith("/tables")) return json(tables);
    return json({ data: { id: "row", fields: {} } });
  });
  const result = await client.pushIntake({ intake: intake(), leadId: LEAD_ID, submittedAt: WHEN });
  const intakeBody = calls[2].body.fields;
  assert.equal(intakeBody.i_services, undefined);
  assert.equal(result.dropped.includes("topic"), true);
  const blocked = writeFields(
    [{ id: "c_invited", name: "Eric_invited", type: "CHECKBOX" }],
    [{ column: "Eric_invited", value: "yes", source: "invite" }],
  );
  assert.deepEqual(blocked.fields, {});
  assert.deepEqual(blocked.dropped, ["Eric_invited"]);
  const emptyClient = softrFromEnv(ENV, async (url) => {
    calls.push({ url: String(url), empty: true });
    return json({
      data: [
        { id: "clients", name: "Clients", fields: [{ id: "c_invited", name: "Eric_invited", type: "CHECKBOX" }] },
        { id: "intake", name: "Intake_Submissions", fields: [{ id: "i_title", name: "contact_title", type: "SINGLE_LINE_TEXT" }] },
      ],
    });
  });
  const before = calls.length;
  const skipped = await emptyClient.pushIntake({ intake: { name: "Preview Person" }, leadId: "", submittedAt: "" });
  assert.equal(skipped.reason, "empty_record");
  assert.equal(calls.slice(before).some((call) => call.empty && String(call.url).includes("/records")), false);
  assert.equal(clientKeyFromSubmission(LEAD_ID), "WEB-66666666");
  const phone = writeFields(
    [{ id: "c_phone", name: "Phone", type: "PHONE" }],
    [{ column: "Phone", value: "1".repeat(40), source: "phone" }],
  );
  assert.equal(phone.fields.c_phone.length, 25);
});

test("intake_notes and consent_date are skipped when those columns are not on the table", () => {
  const fields = TABLES.data[1].fields.filter((field) => field.name !== "intake_notes" && field.name !== "consent_date");
  const built = writeFields(fields, [
    { column: "contact_name", value: "Preview Person", source: "name" },
    { column: "intake_notes", value: "A note", source: "intake_notes", optional: true },
    { column: "consent_date", value: WHEN, source: "consent_date", optional: true },
  ]);
  assert.deepEqual(built.fields, { i_contact_name: "Preview Person" });
  assert.deepEqual(built.dropped.sort(), ["consent_date", "intake_notes"]);
});

test("a Softr 400 on intake_notes or consent_date retries once without those columns", async () => {
  let intakePosts = 0;
  const client = softrFromEnv(ENV, async (url, options = {}) => {
    const target = String(url);
    if (target.endsWith("/tables")) return json(TABLES);
    if (target.includes("/tables/intake/")) {
      intakePosts += 1;
      if (intakePosts === 1) return new Response("{\"message\":\"unknown field\"}", { status: 400 });
      return json({ data: { id: "intake-row", fields: {} } });
    }
    return json({ data: { id: "clients-row", fields: {} } });
  });
  const result = await client.pushIntake({ intake: intake(), leadId: LEAD_ID, submittedAt: WHEN });
  assert.equal(result.ok, true);
  assert.equal(intakePosts, 2);
  assert.equal(result.dropped.includes("intake_notes"), true);
  assert.equal(result.dropped.includes("consent_date"), true);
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

function json(body) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}
