/** Direct KV helpers for the email pilot. Keys stay outside the JSON lead store. */

export function memoryPilotKv() {
  const data = new Map();
  return {
    async get(key) {
      return data.has(key) ? data.get(key) : null;
    },
    async put(key, value) {
      data.set(key, String(value));
    },
    async list({ prefix = "" } = {}) {
      const keys = [...data.keys()]
        .filter((name) => name.startsWith(prefix))
        .sort()
        .map((name) => ({ name }));
      return { keys, list_complete: true };
    },
  };
}

export function pilotKv(binding) {
  if (binding && typeof binding.get === "function" && typeof binding.put === "function") {
    return binding;
  }
  return memoryPilotKv();
}

export async function listPrefix(kv, prefix) {
  if (!kv || typeof kv.list !== "function") return [];
  const names = [];
  let cursor;
  do {
    const page = await kv.list({ prefix, cursor });
    for (const key of page.keys || []) names.push(key.name);
    cursor = page.list_complete === false ? page.cursor : undefined;
  } while (cursor);
  return names;
}
