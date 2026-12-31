/** Pages mail. Gmail API stays the primary path. Mock is for local verification only. */

import { buildMessages, customerConfirmationsEnabled, mailerFromEnv, notifyAddress, MAILBOX } from "./mail.js";

export function pagesMailerFromEnv(env = {}, fetchImpl = globalThis.fetch) {
  if (String(env.ASBS_MAIL_MOCK || "").trim() === "1") return mockMailer(env);
  const gmail = mailerFromEnv(env, fetchImpl);
  if (gmail.configured) return gmail;
  const cloudflare = cloudflareMailerFromEnv(env, fetchImpl);
  if (cloudflare.configured) return cloudflare;
  return gmail;
}

function mockMailer(env) {
  const owner = notifyAddress(env);
  const customerConfirmations = customerConfirmationsEnabled(env);
  return {
    configured: true,
    customerConfirmations,
    transport: "mock",
    mock: true,
    from: MAILBOX,
    owner,
    reason: null,
    async notify(submission) {
      const ownerOnly = submission.ownerOnly === true || !customerConfirmations;
      const messages = buildMessages(submission, { owner: owner || "info@americanstandardbusinesssolutions.com", customerConfirmations });
      console.log(JSON.stringify({
        event: "mail_mock",
        ownerSent: true,
        customerSent: ownerOnly ? false : true,
        ownerTo: messages.owner.to,
        ownerSubject: messages.owner.subject,
        kind: submission.kind || "",
      }));
      return {
        sent: ownerOnly ? false : true,
        customerSent: ownerOnly ? false : true,
        ownerSent: true,
        reason: null,
      };
    },
  };
}

export function cloudflareMailerFromEnv(env = {}, fetchImpl = globalThis.fetch) {
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const token = String(env.CLOUDFLARE_EMAIL_API_TOKEN || "").trim();
  const from = String(env.ASBS_MAIL_FROM || "").trim();
  const owner = notifyAddress(env);
  const customerConfirmations = customerConfirmationsEnabled(env);
  const configured = Boolean(accountId && token && from);
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/email/sending/send`;

  async function send(message) {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: message.to,
        from,
        subject: message.subject,
        text: message.text,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.success !== true) {
      throw new Error("Cloudflare Email Sending did not accept the message.");
    }
  }

  return {
    configured,
    customerConfirmations,
    transport: "cloudflare_email",
    mock: false,
    from: from || MAILBOX,
    owner,
    reason: configured ? null : "Cloudflare Email Sending is not configured.",
    async notify(submission) {
      if (!configured || !owner) return { sent: false, reason: "not_configured", customerSent: false, ownerSent: false };
      const ownerOnly = submission.ownerOnly === true || !customerConfirmations;
      const messages = buildMessages(submission, { owner, customerConfirmations });
      let customerSent = false;
      let ownerSent = false;
      if (!ownerOnly) {
        try {
          await send(messages.customer);
          customerSent = true;
        } catch {
          customerSent = false;
        }
      }
      try {
        await send(buildMessages(submission, { customerSent, owner, customerConfirmations: ownerOnly ? customerConfirmations : true }).owner);
        ownerSent = true;
      } catch {
        ownerSent = false;
      }
      return {
        sent: customerSent,
        customerSent,
        ownerSent,
        reason: ownerOnly
          ? (ownerSent ? null : "send_failed")
          : (customerSent ? null : "send_failed"),
      };
    },
  };
}
