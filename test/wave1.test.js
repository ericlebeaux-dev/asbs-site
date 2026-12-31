import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { buildHubSpotSubmission } from "../server/hubspot.js";
import { clientKeyFromSubmission, howHeardValue, intakeEntries, intakeNotes, writeFields } from "../server/softr.js";
import { TOPIC_ALIASES, resolveTopic } from "../server/topic-map.js";
import { BUDGET_RANGES, SERVICE_INTERESTS, validateInquiry, validateIntake } from "../server/validate.js";

const LEAD_ID = "5dfacc95-a894-4ff3-a028-dde4f9ab9cb2";
const WHEN = "2026-12-12T18:04:00.000Z";

function intake(overrides = {}) {
  return validateIntake({
    name: "Eric LeBeaux",
    organization: "Preview Co",
    email: "preview.person@example.com",
    consent: true,
    serviceInterest: "nonprofit-funding",
    howHeard: "referral",
    preferredContact: "Email",
    budgetRange: "prefer-to-discuss",
    solicitationNumber: "W9126G-26-R-0001",
    dueDate: "2026-12-20",
    primeOrSub: "sub",
    utmSource: "newsletter",
    utmMedium: "email",
    utmCampaign: "wave1",
    landingPage: "/?utm_source=newsletter",
    notes: "A readiness question.",
    ...overrides,
  });
}

test("legacy topic params resolve to a current intake option", () => {
  const options = ["operations", "contracting-readiness", "procurement-consulting", "supply-chain", "nonprofit-funding", "other"];
  const forms = fs.readFileSync("assets/js/forms.js", "utf8");
  const raw = forms.match(/var TOPIC_ALIASES = (\{.*?\});/);
  assert.ok(raw, "forms.js publishes TOPIC_ALIASES");
  const aliases = JSON.parse(raw[1]);
  for (const [key, value] of Object.entries(aliases)) {
    assert.equal(TOPIC_ALIASES[key], value, key);
  }
  assert.match(forms, /contractor-" \+ "starter/);
  assert.equal(resolveTopic("operations", options), "operations");
  assert.equal(resolveTopic("Veteran-Owned", options), "contracting-readiness");
  assert.equal(resolveTopic("nonprofit funding readiness", options), "nonprofit-funding");
  assert.equal(resolveTopic("janitorial", options), "operations");
  assert.equal(resolveTopic("quick-bid-review", options), "contracting-readiness");
  assert.equal(resolveTopic("not-a-real-topic", options), "");
  assert.equal(SERVICE_INTERESTS.includes("nonprofit-funding"), true);
  assert.match(fs.readFileSync("intake.html", "utf8"), /value="nonprofit-funding">Nonprofit funding readiness/);
  assert.match(fs.readFileSync("assets/js/forms.js", "utf8"), /function resolveTopic/);
});

test("intake keeps optional phone, budget, scoping fields, consent time, and attribution", () => {
  const saved = intake({ phone: "" });
  assert.equal(saved.phone, "");
  assert.equal(saved.serviceInterest, "nonprofit-funding");
  assert.equal(saved.howHeard, "referral");
  assert.equal(saved.leadSource, "referral");
  assert.equal(saved.preferredContact, "Email");
  assert.equal(saved.budgetRange, "prefer-to-discuss");
  assert.equal(BUDGET_RANGES.includes(saved.budgetRange), true);
  assert.equal(saved.solicitationNumber, "W9126G-26-R-0001");
  assert.equal(saved.dueDate, "2026-12-20");
  assert.equal(saved.primeOrSub, "sub");
  assert.equal(saved.utmSource, "newsletter");
  assert.equal(saved.utmMedium, "email");
  assert.equal(saved.utmCampaign, "wave1");
  assert.equal(saved.landingPage, "/?utm_source=newsletter");
  assert.match(saved.consentAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.throws(() => intake({ phone: "281" }), /at least 10 digits/);
  assert.throws(() => intake({ dueDate: "tomorrow" }), /YYYY-MM-DD/);
});

test("contact phone is optional and preferred contact is kept", () => {
  const contact = fs.readFileSync("contact.html", "utf8");
  assert.equal(/name="phone"[^>]*required/.test(contact), false);
  assert.match(contact, /Preferred contact \(Phone or Email\)/);
  const saved = validateInquiry({
    name: "Preview Person",
    organization: "Preview Co",
    email: "preview.person@example.com",
    phone: "",
    topic: "consulting",
    message: "Hello",
    consent: true,
    preferredContact: "Phone",
    utmSource: "google",
    utmMedium: "cpc",
    utmCampaign: "brand",
    landingPage: "/contact.html",
  });
  assert.equal(saved.phone, "");
  assert.equal(saved.preferredContact, "Phone");
  assert.equal(saved.utmSource, "google");
  assert.equal(saved.landingPage, "/contact.html");
});

test("HubSpot and Softr share one Client_key and keep notes, consent date, and how heard", () => {
  const saved = intake();
  const key = clientKeyFromSubmission(LEAD_ID);
  assert.equal(key, "WEB-5DFACC95");
  const hubspot = buildHubSpotSubmission(saved, { leadId: LEAD_ID, submittedAt: WHEN });
  const fields = Object.fromEntries(hubspot.fields.map((field) => [field.name, field.value]));
  assert.equal(fields.client_key, undefined);
  assert.equal(hubspot.fields.some((field) => field.name === "client_key"), false);
  assert.equal(fields.firstname, "Eric");
  assert.equal(fields.lastname, "LeBeaux");
  assert.match(fields.message, /Client key: WEB-5DFACC95/);
  assert.match(fields.message, /How heard: referral/);
  assert.match(fields.message, /UTM: newsletter\/email\/wave1/);
  assert.match(fields.message, /Landing page: \/\?utm_source=newsletter/);
  assert.match(fields.message, /Nonprofit funding readiness/);
  const heard = howHeardValue(saved);
  assert.match(heard, /referral/);
  assert.match(heard, /utm:newsletter\/email\/wave1/);
  const notes = intakeNotes(saved);
  assert.match(notes, /A readiness question\./);
  assert.match(notes, /Solicitation: W9126G-26-R-0001/);
  const tables = JSON.parse(fs.readFileSync("test/fixtures/softr-tables.json", "utf8"));
  const built = writeFields(tables.data[1].fields, intakeEntries({ ...saved, consentAt: WHEN }, LEAD_ID, WHEN));
  assert.equal(built.fields.i_client_key, key);
  assert.equal(built.fields.i_notes, notes);
  assert.equal(built.fields.i_consent_date, "2026-12-12");
  assert.equal(built.fields.i_how_heard, heard);
  assert.equal(built.fields.i_preferred, "Email");
  assert.equal(built.dropped.includes("intake_notes"), false);
  assert.equal(built.dropped.includes("consent_date"), false);
});

test("public pages keep the consultation free and hide internal handoff copy", () => {
  const pages = ["index.html", "services.html", "packages.html", "intake.html", "thanks.html", "privacy.html", "about.html"];
  for (const file of pages) {
    const html = fs.readFileSync(file, "utf8");
    assert.equal(/katy/i.test(html), false, file);
    assert.equal(/cash offer|this app|major bids/i.test(html), false, file);
    assert.match(html, /\(281\) 925-7980/);
  }
  for (const file of ["packages.html", "intake.html", "thanks.html"]) {
    const html = fs.readFileSync(file, "utf8");
    const amounts = [...html.matchAll(/\$([0-9][0-9,]*)/g)].map((match) => match[1]);
    for (const amount of amounts) assert.equal(amount, "149", `${file} $${amount}`);
    if (file !== "thanks.html") assert.match(html, /The consultation is free\. The bid packet review is \$149\./);
  }
  const site = ["index.html", "about.html", "contact.html", "services.html", "refunds/index.html", "terms.html", "privacy.html"].map((file) => fs.readFileSync(file, "utf8")).join("\n");
  assert.equal(/minority-owned|minority-led/i.test(site), false);
  assert.equal(/opened chemical|product and facility|merchandise/i.test(site), false);
  assert.match(site, /Monday to Friday, 9:00 a\.m\. to 5:00 p\.m\. Central Time/);
  assert.equal(site.includes("8:00 a.m."), false);
  const home = fs.readFileSync("index.html", "utf8");
  assert.equal((home.match(/You submit in your own name/g) || []).length, 1);
  assert.match(home, /id="credentials"/);
  assert.match(home, /UEI<\/span><strong>MXEQNQLXY1G9/);
  assert.match(home, /CAGE<\/span><strong>20KS7/);
  assert.match(home, /561210/);
  assert.match(home, /Who you'll speak with/);
  assert.doesNotMatch(home, /\bEric\b|LeBeaux/);
  assert.match(home, /What happens after you book or sign/);
  assert.equal(home.includes("Owner approval needed"), false);
  assert.equal(home.includes("Permissioned case example"), false);
  assert.match(home, /data-proof-slot="case-example"[^>]*hidden/);
  assert.match(home, /intake\.html\?topic=veteran-owned/);
  assert.match(home, /intake\.html\?topic=nonprofit-funding/);
  assert.match(fs.readFileSync("packages.html", "utf8"), /Information/);
  assert.match(fs.readFileSync("packages.html", "utf8"), /Guided/);
  assert.match(fs.readFileSync("packages.html", "utf8"), /Done-for-you/);
  assert.match(fs.readFileSync("packages.html", "utf8"), /Government Contracting/);
  assert.match(fs.readFileSync("packages.html", "utf8"), /Marketing &amp; Lead Gen/);
  assert.equal(fs.readFileSync("packages.html", "utf8").includes("Online checkout is off"), false);
  assert.match(fs.readFileSync("intake.html", "utf8"), /protected health information/i);
  assert.match(fs.readFileSync("privacy.html", "utf8"), /protected health information/i);
  assert.equal(fs.readFileSync("privacy.html", "utf8").includes("disk copy"), false);
  assert.match(fs.readFileSync("thanks.html", "utf8"), /What happens next/);
  assert.match(fs.readFileSync("intake.html", "utf8"), /What happens next/);
  assert.match(fs.readFileSync("services.html", "utf8"), /<details class="fold">/);
  assert.match(fs.readFileSync("assets/js/asbs.js", "utf8"), /utm_source/);
  assert.match(fs.readFileSync("assets/js/asbs.js", "utf8"), /asbs\.landing/);
  assert.match(fs.readFileSync("assets/js/forms.js", "utf8"), /utmSource/);
  assert.match(fs.readFileSync("intake.html", "utf8"), /name="howHeard"/);
});
