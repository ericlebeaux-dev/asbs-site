import crypto from "node:crypto";
import { isQuietSpam } from "./validate.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(status, message, fields) {
  const error = new Error(message);
  error.status = status;
  if (fields) error.fields = fields;
  throw error;
}

function text(value, max, label, required = false) {
  const cleaned = String(value || "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
  if (required && !cleaned) fail(400, `${label} is required.`, [label]);
  if (cleaned.length > max) fail(400, `${label} must be ${max} characters or fewer.`);
  return cleaned;
}

function token(value, max) {
  const cleaned = String(value || "").trim().slice(0, max);
  if (!cleaned) return "";
  if (!/^[A-Za-z0-9_.:-]+$/.test(cleaned)) return "";
  return cleaned;
}

export function validateBidReview(body = {}) {
  const name = text(body.name, 120, "Name", true);
  const company = text(body.company || body.organization, 160, "Company", true);
  const email = text(body.email, 160, "Email", true).toLowerCase();
  if (!EMAIL.test(email)) fail(400, "Enter a valid email address.", ["Email"]);
  const phone = text(body.phone, 40, "Phone");
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 15) fail(400, "Enter a phone number with at least 10 digits, or leave it blank.", ["Phone"]);
  }
  const solicitation = text(body.solicitation, 200, "Solicitation number or name", true);
  const agency = text(body.agency, 160, "Agency", true);
  const reviewRequest = text(body.reviewRequest || body.message, 4000, "What you want reviewed", true);
  if (body.consent !== true && body.consent !== "true" && body.consent !== "on") {
    fail(400, "Consent to be contacted is required before ASBS can save this request.", ["Consent"]);
  }
  return {
    name,
    company,
    email,
    phone,
    solicitation,
    agency,
    reviewRequest,
    consent: true,
    src: token(body.src, 80),
    utmSource: token(body.utmSource || body.utm_source, 40),
    utmMedium: token(body.utmMedium || body.utm_medium, 40),
    utmCampaign: token(body.utmCampaign || body.utm_campaign, 40),
    utmTerm: token(body.utmTerm || body.utm_term, 40),
    utmContent: token(body.utmContent || body.utm_content, 40),
  };
}

export function bidReviewQuietSpam(body, now = Date.now()) {
  return isQuietSpam(body, now);
}

export async function saveBidReview(kv, fields, now = new Date()) {
  const id = crypto.randomUUID();
  const record = {
    id,
    ...fields,
    createdAt: now.toISOString(),
    payment: "pending",
  };
  await kv.put(`bidreview:${id}`, JSON.stringify(record));
  return record;
}

export function bidReviewMail(record) {
  return {
    kind: "bidreview",
    name: record.name,
    email: record.email,
    phone: record.phone,
    organization: record.company,
    ownerSubject: "ASBS website submission: Bid review",
    summaryLines: [
      `Company: ${record.company}`,
      `Email: ${record.email}`,
      record.phone ? `Phone: ${record.phone}` : "",
      `Solicitation: ${record.solicitation}`,
      `Agency: ${record.agency}`,
      `Review request: ${record.reviewRequest}`,
      `Payment: ${record.payment || "pending"}`,
      record.src ? `Source: ${record.src}` : "",
      record.utmSource ? `UTM source: ${record.utmSource}` : "",
      record.utmMedium ? `UTM medium: ${record.utmMedium}` : "",
      record.utmCampaign ? `UTM campaign: ${record.utmCampaign}` : "",
    ].filter(Boolean),
  };
}
