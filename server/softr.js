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

const CLIENT_NAMES = {
  name: ["name", "client", "client name", "full name", "contact name"],
  organization: ["business", "business name", "company", "organization"],
  email: ["email", "email address"],
  phone: ["phone", "phone number"],
  stage: ["stage"],
};

const INTAKE_NAMES = {
  name: ["name", "contact name", "full name", "client name"],
  organization: ["business", "business name", "company", "organization"],
  email: ["email", "email address"],
  phone: ["phone", "phone number"],
  topic: ["topic", "service interest", "interest"],
  notes: ["notes", "message"],
  city: ["city", "business city"],
  state: ["state", "business state"],
  reference: ["reference", "lead id", "submission id"],
  consent: ["consent"],
};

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

  return {
    configured: config.configured,
    async pushIntake({ intake, leadId } = {}) {
      if (!config.configured) return { ok: false, skipped: true, reason: "not_configured" };
      try {
        const tables = await loadSchema();
        if (!tables.clients || !tables.intake) {
          return finish(log, leadId, { ok: false, skipped: false, reason: "missing_table" });
        }
        const clientBuilt = assignFields(tables.clients.fields, clientValues(intake));
        const client = await createRecord(config.clientsTableId, clientBuilt.fields);
        const intakeBuilt = assignFields(tables.intake.fields, intakeValues(intake, leadId));
        const row = await createRecord(config.intakeTableId, intakeBuilt.fields);
        return finish(log, leadId, {
          ok: true,
          skipped: false,
          reason: null,
          clientId: client?.id || null,
          intakeId: row?.id || null,
          missing: [...clientBuilt.missing, ...intakeBuilt.missing],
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

export function clientValues(intake = {}) {
  return {
    name: text(intake.name),
    organization: text(intake.organization),
    email: text(intake.email),
    phone: text(intake.phone),
    stage: "Lead",
  };
}

export function intakeValues(intake = {}, leadId = "") {
  return {
    name: text(intake.name),
    organization: text(intake.organization),
    email: text(intake.email),
    phone: text(intake.phone),
    topic: text(intake.serviceInterest),
    notes: text(intake.notes),
    city: text(intake.businessCity),
    state: text(intake.businessState),
    reference: text(leadId),
    consent: intake.consent === true ? "yes" : "",
  };
}

export function assignFields(fieldDefs, values) {
  const fields = {};
  const missing = [];
  const list = Array.isArray(fieldDefs) ? fieldDefs : [];
  for (const [key, value] of Object.entries(values)) {
    if (value == null || value === "") continue;
    const aliases = INTAKE_NAMES[key] || CLIENT_NAMES[key] || [];
    const match = list.find((field) => aliases.includes(normalize(field.name)) && field.readonly !== true);
    if (!match) {
      missing.push(key);
      continue;
    }
    let written = match.type === "CHECKBOX" ? value === true || value === "yes" : value;
    if (match.type === "PHONE") written = String(written).slice(0, 25);
    fields[match.id] = written;
  }
  return { fields, missing };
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
  if (result.missing?.length) entry.missing = result.missing;
  if (typeof log === "function") log(entry);
  else console.info(JSON.stringify(entry));
  return result;
}

function text(value) {
  return value == null ? "" : String(value).trim();
}

function normalize(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}
