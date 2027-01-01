import { createRuntime, handleHttp } from "../../server/app.js";
import { createKvStore } from "../../server/kv-store.js";
import { pagesMailerFromEnv } from "../../server/pages-mail.js";
import { createNodeResponse, stringEnv, toNodeRequest } from "../../server/fetch-adapter.js";
import { PRIVATE_PAGES } from "./private-html.js";
import { handlePilotRequest } from "../../server/pilot.js";
import { HUBSPOT_FORM_GUID, HUBSPOT_PORTAL_ID } from "../../server/hubspot.js";

const stores = new WeakMap();
const limits = new Map();

function storeFor(env) {
  const binding = env.ASBS_STORE;
  if (binding && stores.has(binding)) return stores.get(binding);
  const store = createKvStore(binding);
  if (binding) stores.set(binding, store);
  return store;
}

export function pagesHubSpotEnv(request, env = {}) {
  const merged = { ...env };
  let hostname = "";
  try { hostname = new URL(request.url).hostname; } catch { hostname = ""; }
  if (hostname !== "asbs-site.pages.dev") return merged;
  if (!Object.prototype.hasOwnProperty.call(env, "HUBSPOT_INTAKE_ENABLED")) merged.HUBSPOT_INTAKE_ENABLED = "1";
  if (!String(env.HUBSPOT_PORTAL_ID || "").trim()) merged.HUBSPOT_PORTAL_ID = HUBSPOT_PORTAL_ID;
  if (!String(env.HUBSPOT_FORM_GUID || "").trim()) merged.HUBSPOT_FORM_GUID = HUBSPOT_FORM_GUID;
  return merged;
}

function bidReviewPath(request) {
  try {
    const path = new URL(request.url).pathname.replace(/\/$/, "") || "/";
    return path === "/api/bid-review";
  } catch {
    return false;
  }
}

function missingStoreResponse(request) {
  const origin = request.headers.get("Origin") || "";
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (origin === "https://www.americanstandardbusinesssolutions.com" || origin === "https://americanstandardbusinesssolutions.com") {
    headers["Access-Control-Allow-Origin"] = origin;
    headers.Vary = "Origin";
    headers["Access-Control-Allow-Credentials"] = "true";
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
  }
  return new Response(JSON.stringify({
    message: "Bid review storage is not configured. Nothing was saved.",
  }), { status: 503, headers });
}

export async function onPagesRequest(context) {
  const env = pagesHubSpotEnv(context.request, stringEnv(context.env));
  if (bidReviewPath(context.request) && context.request.method !== "OPTIONS" && !context.env.ASBS_STORE) {
    return missingStoreResponse(context.request);
  }
  const pilot = await handlePilotRequest(context.request, env, context.env.ASBS_STORE, {
    fetchImpl: context.hubspotFetch,
  });
  if (pilot) return pilot;
  const store = storeFor(context.env);
  if (typeof store.ready === "function") await store.ready();
  const runtime = createRuntime({
    env: {
      ASBS_ENV: env.ASBS_ENV || "staging",
      ASBS_COOKIE_SECURE: env.ASBS_COOKIE_SECURE || "1",
      ...env,
    },
    store,
    mailer: pagesMailerFromEnv(env),
    hubspotFetch: context.hubspotFetch,
    pagesMode: true,
    privatePages: PRIVATE_PAGES,
    limits,
  });
  const req = await toNodeRequest(context.request);
  const res = createNodeResponse();
  try {
    await handleHttp(req, res, runtime);
  } catch (error) {
    if (!res.writableEnded) {
      const status = error.status || 500;
      const body = JSON.stringify({
        message: error.status ? error.message : "Something went wrong. Nothing was saved.",
        fields: error.fields || undefined,
      });
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(body);
    }
  }
  if (typeof store.flush === "function") await store.flush();
  return res.toResponse();
}
