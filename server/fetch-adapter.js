/** Convert a Fetch API Request/Response pair to the Node-style objects used by server/app.js. */

export async function toNodeRequest(request) {
  const url = new URL(request.url);
  const headers = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  const ip = request.headers.get("cf-connecting-ip")
    || String(request.headers.get("x-forwarded-for") || "").split(",")[0].trim()
    || "unknown";
  let body = Buffer.alloc(0);
  if (request.method !== "GET" && request.method !== "HEAD") {
    body = Buffer.from(await request.arrayBuffer());
  }
  const req = {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    socket: { remoteAddress: ip },
    pause() {},
    resume() {},
    destroy() {},
    on(event, callback) {
      if (event === "data") req._data = callback;
      if (event === "error") req._error = callback;
      if (event === "end") {
        queueMicrotask(() => {
          if (body.length && req._data) req._data(body);
          callback();
        });
      }
      return req;
    },
  };
  return req;
}

export function createNodeResponse() {
  const headers = new Headers();
  const chunks = [];
  const res = {
    writableEnded: false,
    statusCode: 200,
    setHeader(name, value) {
      headers.set(name, String(value));
    },
    writeHead(status, extra) {
      res.statusCode = status;
      if (extra) {
        for (const [name, value] of Object.entries(extra)) headers.set(name, String(value));
      }
    },
    write(chunk) {
      if (chunk != null) chunks.push(Buffer.from(chunk));
    },
    end(chunk) {
      if (chunk != null) chunks.push(Buffer.from(chunk));
      res.writableEnded = true;
    },
    toResponse() {
      const body = chunks.length ? Buffer.concat(chunks) : null;
      return new Response(body, { status: res.statusCode, headers });
    },
  };
  return res;
}

export function stringEnv(env = {}) {
  const out = {};
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}
