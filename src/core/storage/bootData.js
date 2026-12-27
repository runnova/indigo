import { getItem, keys } from "./kv.js";

const values = new Map();

export async function loadBootData({ keys: wanted = [], prefixes = [] } = {}) {
  const names = new Set(wanted);

  if (prefixes.length) {
    for (const key of await keys()) {
      if (prefixes.some((prefix) => String(key).startsWith(prefix))) {
        names.add(key);
      }
    }
  }

  await Promise.all(
    [...names].map(async (key) => {
      if (key == null) return;
      const value = await getItem(key);
      if (value != null) values.set(key, value);
    }),
  );
}

export function bootItem(key) {
  if (key == null || !values.has(key)) return null;
  return values.get(key);
}

export function takeBootItem(key) {
  const value = bootItem(key);
  if (key != null) values.delete(key);
  return value;
}

export function takeBootPrefix(prefix) {
  const taken = new Map();
  for (const key of [...values.keys()]) {
    if (String(key).startsWith(prefix)) {
      taken.set(key, values.get(key));
      values.delete(key);
    }
  }
  return taken;
}
