/**
 * Softr Database API push. Off unless SOFTR_PUSH_ENABLED=1 and the ids are set.
 * Creates database rows only. It does not call the App Users API and does not send invites.
 *
 * Docs:
 * - https://docs.softr.io/api/overview
 * - https://docs.softr.io/api/records/create-record
 * - https://docs.softr.io/api/tables/list-tables
 * - https://docs.softr.io/api/authentication
 */

export const SOFTR_API_BASE = "https://tables-api.softr.io/api/v1";
export const SOFTR_TIMEOUT_MS = 8000;

const BLOCKED_COLUMNS = new Set(["Eric_invited", "Invite_date"]);

export function softrConfigFromEnv(env = {}) {
  const enabled = String(env.SOFTR_PUSH_ENABLED || "").trim() === "1";
  const apiKey = String(env.SOFTR_API_KEY || "").trim();
  const databaseId = String(env.SOFTR_DATABASE_ID || "").trim();
  const clientsTableId = String(env.SOFTR_CLIENTS_TABLE_ID || "").trim();
  const intakeTableId = String(env.SOFTR_INTAKE_TABLE_ID || "").trim();
  return {
    enabled,
    apiKey,
    databaseId,
    clientsTableId,
    intakeTableId,
    configured: Boolean(enabled && apiKey && databaseId && clientsTableId && intakeTableId),
  };
}

export function softrFromEnv(env = process.env, fetchImpl = globalThis.fetch, { timeoutMs = SOFTR_TIMEOUT_MS, log } = {}) {
  const config = softrConfigFromEnv(env);
  let schema = null;

  async function request(method, path, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${SOFTR_API_BASE}${path}`, {
        method,
        headers: {
          "Softr-Api-Key": config.apiKey,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await response.text();
      let payload = {};
      if (text) {
        try { payload = JSON.parse(text); } catch { payload = {}; }
      }
      if (!response.ok) {
        const error = new Error("Softr did not accept the request.");
        error.status = response.status;
        throw error;
      }
      return payload;
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadSchema() {
    if (schema) return schema;
    const payload = await request("GET", `/databases/${encodeURIComponent(config.databaseId)}/tables`);
    const tables = Array.isArray(payload.data) ? payload.data : [];
    schema = {
      clients: tables.find((table) => table.id === config.clientsTableId) || null,
      intake: tables.find((table) => table.id === config.intakeTableId) || null,
    };
    return schema;
  }

  async function createRecord(tableId, fields) {
    const payload = await request(
      "POST",
      `/databases/${encodeURIComponent(config.databaseId)}/tables/${encodeURIComponent(tableId)}/records`,
      { fields },
    );
    return payload.data || null;
  }

  async function createResilient(tableId, fields, optionalFields, dropped) {
    try {
      return await createRecord(tableId, fields);
    } catch (error) {
      if (Number(error.status) !== 400) throw error;
      const next = { ...fields };
      const removed = [];
      for (const item of optionalFields || []) {
        if (item.id in next) {
          delete next[item.id];
          removed.push(item.source);
        }
      }
      if (!removed.length || !Object.keys(next).length) throw error;
      dropped.push(...removed);
      return await createRecord(tableId, next);
    }
  }

  return {
    configured: config.configured,
    async pushIntake({ intake, leadId, submittedAt: when } = {}) {
      if (!config.configured) return { ok: false, skipped: true, reason: "not_configured" };
      try {
        const tables = await loadSchema();
        if (!tables.clients || !tables.intake) {
          return finish(log, leadId, { ok: false, skipped: false, reason: "missing_table" });
        }
        const submittedAt = text(when) || new Date().toISOString();
        const clientBuilt = writeFields(tables.clients.fields, clientEntries(intake, leadId, submittedAt));
        const intakeBuilt = writeFields(tables.intake.fields, intakeEntries(intake, leadId, submittedAt));
        const dropped = [...clientBuilt.dropped, ...intakeBuilt.dropped];
        let clientId = null;
        let intakeId = null;
        if (Object.keys(clientBuilt.fields).length) {
          const client = await createRecord(config.clientsTableId, clientBuilt.fields);
          clientId = client?.id || null;
        }
        if (Object.keys(intakeBuilt.fields).length) {
          const row = await createResilient(config.intakeTableId, intakeBuilt.fields, intakeBuilt.optionalFields, dropped);
          intakeId = row?.id || null;
        }
        if (!clientId && !intakeId) {
          return finish(log, leadId, { ok: false, skipped: true, reason: "empty_record", dropped });
        }
        return finish(log, leadId, {
          ok: true,
          skipped: false,
          reason: null,
          clientId,
          intakeId,
          dropped,
        });
      } catch (error) {
        return finish(log, leadId, {
          ok: false,
          skipped: false,
          reason: error?.name === "AbortError" ? "timeout" : "request_failed",
          status: Number(error?.status) || 0,
        });
      }
    },
  };
}

export function clientKeyFromSubmission(id) {
  const compact = String(id || "").replace(/[^A-Za-z0-9]/g, "");
  if (!compact) return "";
  return `WEB-${compact.slice(0, 8).toUpperCase()}`;
}

export function clientEntries(intake = {}, leadId = "", submittedAt = "") {
  const business = text(intake.organization);
  const contact = text(intake.name);
  const topic = text(intake.serviceInterest);
  return [
    entry("Display_name", business || contact, "name"),
    entry("Email", intake.email, "email"),
    entry("Phone", intake.phone, "phone"),
    entry("Stage", "Lead", "stage"),
    entry("Client_key", clientKeyFromSubmission(leadId), "client_key"),
    entry("Created_date", submittedAt, "created_at"),
    entry("Internal_notes", leadId ? `Website intake ${leadId} topic: ${topic}` : "", "internal_notes"),
  ];
}

export function howHeardValue(intake = {}) {
  const heard = text(intake.howHeard);
  const utm = [intake.utmSource, intake.utmMedium, intake.utmCampaign].map(text).filter(Boolean);
  const bits = [];
  if (heard) bits.push(heard);
  if (utm.length) bits.push(`utm:${utm.join("/")}`);
  if (text(intake.landingPage)) bits.push(`land:${text(intake.landingPage)}`);
  return bits.join(" | ") || text(intake.leadSource);
}

export function intakeNotes(intake = {}) {
  const lines = [];
  if (text(intake.notes)) lines.push(text(intake.notes));
  const add = (label, value) => {
    const line = text(value);
    if (line) lines.push(`${label}: ${line}`);
  };
  add("Preferred contact", intake.preferredContact);
  add("Budget range", intake.budgetRange);
  add("Solicitation", intake.solicitationNumber);
  add("Due date", intake.dueDate);
  add("Prime or sub", intake.primeOrSub);
  if (text(intake.howHeard) || text(intake.utmSource) || text(intake.utmMedium) || text(intake.utmCampaign) || text(intake.landingPage)) {
    add("Attribution", howHeardValue(intake));
  }
  return lines.join("\n");
}

export function intakeEntries(intake = {}, leadId = "", submittedAt = "") {
  const consentWhen = intake.consent === true ? (text(intake.consentAt) || text(submittedAt)) : "";
  return [
    entry("contact_name", intake.name, "name"),
    entry("contact_email", intake.email, "email"),
    entry("contact_phone", intake.phone, "phone"),
    entry("business_legal_name", intake.organization, "organization"),
    entry("business_city", intake.businessCity, "city"),
    entry("business_state", intake.businessState, "state"),
    entry("business_description", intake.businessDescription, "business_description"),
    entry("industry", intake.industry, "industry"),
    entry("timeline", intake.timeline, "timeline"),
    entry("consultation_type", intake.consultationType, "consultation_type"),
    entry("how_heard", howHeardValue(intake), "how_heard"),
    entry("preferred_contact_method", intake.preferredContact, "preferred_contact"),
    entry("services_interested", intake.serviceInterest, "topic"),
    entry("intake_notes", intakeNotes(intake), "intake_notes", true),
    entry("consent_date", consentWhen, "consent_date", true),
    entry("Client_key", clientKeyFromSubmission(leadId), "client_key"),
    entry("Stage", "Lead", "stage"),
    entry("Submitted_at", submittedAt, "submitted_at"),
  ];
}

export function writeFields(fieldDefs, entries) {
  const fields = {};
  const dropped = [];
  const optionalFields = [];
  const list = Array.isArray(fieldDefs) ? fieldDefs : [];
  for (const item of entries) {
    if (!text(item.value)) continue;
    if (BLOCKED_COLUMNS.has(item.column)) {
      dropped.push(item.column);
      continue;
    }
    const match = list.find((field) => field.name === item.column && field.readonly !== true);
    if (!match) {
      dropped.push(item.source);
      continue;
    }
    const written = coerceField(match, item.value);
    if (written == null || written === "") {
      dropped.push(item.source);
      continue;
    }
    fields[match.id] = written;
    if (item.optional) optionalFields.push({ id: match.id, source: item.source });
  }
  return { fields, dropped, optionalFields };
}

function entry(column, value, source, optional = false) {
  return { column, value: text(value), source, optional };
}

function coerceField(field, value) {
  const type = String(field.type || "SINGLE_LINE_TEXT").toUpperCase();
  if (type === "CHECKBOX") return value === true || value === "yes";
  if (type === "PHONE") return String(value).slice(0, 25);
  if (type === "SELECT" || type === "SINGLE_SELECT") return matchingOption(field, value);
  if (type === "MULTI_SELECT" || type === "MULTIPLE_SELECT" || type === "MULTISELECT") {
    const label = matchingOption(field, value);
    return label ? [label] : null;
  }
  if (type === "DATE") return isoDate(value);
  if (type === "DATETIME" || type === "DATE_TIME" || type === "CREATED_TIME") return isoDateTime(value);
  const textValue = type === "DATE" ? isoDate(value) : String(value);
  if (type === "SINGLE_LINE_TEXT" || type === "EMAIL" || type === "URL") return textValue.slice(0, 1024);
  return textValue;
}

function matchingOption(field, value) {
  const wanted = String(value).trim().toLowerCase();
  const found = optionLabels(field).find((label) => label.toLowerCase() === wanted);
  return found || null;
}

function optionLabels(field) {
  const options = field.options;
  const choices = Array.isArray(options)
    ? options
    : options?.choices || options?.options || options?.values || [];
  if (!Array.isArray(choices)) return [];
  return choices.map((choice) => {
    if (typeof choice === "string") return choice;
    return text(choice.label || choice.name || choice.value);
  }).filter(Boolean);
}

function isoDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function isoDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString();
}

function finish(log, leadId, result) {
  const entry = {
    event: "softr_intake",
    leadId: leadId || null,
    ok: result.ok === true,
    skipped: result.skipped === true,
    reason: result.reason || null,
    status: Number(result.status) || 0,
  };
  if (result.dropped?.length) entry.dropped = [...new Set(result.dropped)];
  if (typeof log === "function") log(entry);
  else console.info(JSON.stringify(entry));
  return result;
}

function text(value) {
  return value == null ? "" : String(value).trim();
}

