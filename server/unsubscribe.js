import crypto from "node:crypto";
import { listPrefix } from "./pilot-kv.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function validEmail(value) {
  const email = normalizeEmail(value);
  return EMAIL.test(email) ? email : "";
}

export function unsubToken(email, secret) {
  return crypto.createHmac("sha256", String(secret)).update(normalizeEmail(email)).digest("hex");
}

export function tokensMatch(actual, expected) {
  const left = Buffer.from(String(actual || ""), "utf8");
  const right = Buffer.from(String(expected || ""), "utf8");
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
}

export function unsubKey(email) {
  return `unsub:${normalizeEmail(email)}`;
}

export async function saveUnsubscribe(kv, email, now = new Date()) {
  const normalized = validEmail(email);
  if (!normalized) {
    const error = new Error("Enter a valid email address.");
    error.status = 400;
    throw error;
  }
  const record = { email: normalized, unsubscribedAt: now.toISOString() };
  await kv.put(unsubKey(normalized), JSON.stringify(record));
  return record;
}

export async function listUnsubscribes(kv) {
  const names = await listPrefix(kv, "unsub:");
  const rows = [];
  for (const name of names) {
    const raw = await kv.get(name);
    let record = { email: name.slice("unsub:".length), unsubscribedAt: "" };
    try {
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.email) record = { email: parsed.email, unsubscribedAt: parsed.unsubscribedAt || "" };
    } catch {
      // Keep the key email if the stored value is not JSON.
    }
    rows.push(record);
  }
  rows.sort((a, b) => a.email.localeCompare(b.email));
  return rows;
}

export function unsubscribesCsv(rows) {
  const lines = ["email,unsubscribedAt"];
  for (const row of rows) {
    const email = String(row.email || "").replace(/"/g, '""');
    const at = String(row.unsubscribedAt || "").replace(/"/g, '""');
    lines.push(`"${email}","${at}"`);
  }
  return `${lines.join("\n")}\n`;
}

export function adminTokenFromRequest(request) {
  const header = request.headers.get("authorization") || "";
  const bearer = header.match(/^Bearer\s+(\S+)$/i);
  if (bearer) return bearer[1];
  return request.headers.get("x-admin-token")
    || request.headers.get("admin_token")
    || request.headers.get("admin-token")
    || "";
}

export function signedUnsubUrl(email, secret, baseUrl) {
  const normalized = validEmail(email);
  if (!normalized) throw new Error("Enter a valid email address.");
  if (!String(secret || "").trim()) throw new Error("UNSUB_SECRET is not set.");
  const root = String(baseUrl || "https://asbs-site.pages.dev").replace(/\/$/, "");
  const token = unsubToken(normalized, secret);
  return `${root}/unsubscribe/?e=${encodeURIComponent(normalized)}&t=${encodeURIComponent(token)}`;
}
