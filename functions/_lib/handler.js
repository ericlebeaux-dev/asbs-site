import { createRuntime, handleHttp } from "../../server/app.js";
import { createKvStore } from "../../server/kv-store.js";
import { pagesMailerFromEnv } from "../../server/pages-mail.js";
import { createNodeResponse, stringEnv, toNodeRequest } from "../../server/fetch-adapter.js";
import { PRIVATE_PAGES } from "./private-html.js";
import { handlePilotRequest } from "../../server/pilot.js";

const stores = new WeakMap();
const limits = new Map();

function storeFor(env) {
  const binding = env.ASBS_STORE;
  if (binding && stores.has(binding)) return stores.get(binding);
  const store = createKvStore(binding);
  if (binding) stores.set(binding, store);
  return store;
}

export async function onPagesRequest(context) {
  const env = stringEnv(context.env);
  const pilot = await handlePilotRequest(context.request, env, context.env.ASBS_STORE);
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
