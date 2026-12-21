
const DB_NAME = "indigo";
const DB_VERSION = 1;

export const STORES = {
  kv: "kv",
  serverCache: "serverCache",
  channelCache: "channelCache",
};

const SCHEMA = {
  [STORES.kv]: { keyPath: "id", indexes: [] },
  [STORES.serverCache]: {
    keyPath: "id",
    indexes: [{ name: "src", keyPath: "src", unique: false }],
  },
  [STORES.channelCache]: {
    keyPath: "id",
    indexes: [{ name: "src", keyPath: "src", unique: false }],
  },
};

let dbPromise = null;

function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }

    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      console.warn("[idb] could not open database", err);
      resolve(null);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      for (const [name, opts] of Object.entries(SCHEMA)) {
        const store = db.objectStoreNames.contains(name)
          ? request.transaction.objectStore(name)
          : db.createObjectStore(name, { keyPath: opts.keyPath });

        for (const index of opts.indexes) {
          if (!store.indexNames.contains(index.name)) {
            store.createIndex(index.name, index.keyPath, {
              unique: index.unique,
            });
          }
        }
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };

    request.onerror = () => {
      console.warn("[idb] open failed", request.error);
      resolve(null);
    };

    request.onblocked = () => {
      console.warn("[idb] open blocked by another tab");
    };
  });

  return dbPromise;
}

export const idbReady = () => openDatabase().then((db) => !!db);

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
  });
}

async function withStore(storeName, mode, fn) {
  const db = await openDatabase();
  if (!db) return undefined;

  try {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const result = await fn(store, tx);
    await txDone(tx);
    return result;
  } catch (err) {
    console.warn(`[idb] ${mode} on ${storeName} failed`, err);
    return undefined;
  }
}

export function idbGet(storeName, key, fallback = undefined) {
  return withStore(storeName, "readonly", (store) =>
    requestToPromise(store.get(key)),
  ).then((record) => (record === undefined ? fallback : record));
}

export function idbPut(storeName, record) {
  return withStore(storeName, "readwrite", (store) =>
    requestToPromise(store.put(record)),
  ).then(() => true);
}

export function idbDelete(storeName, key) {
  return withStore(storeName, "readwrite", (store) =>
    requestToPromise(store.delete(key)),
  ).then(() => true);
}

export function idbGetAll(storeName) {
  return withStore(storeName, "readonly", (store) =>
    requestToPromise(store.getAll()),
  ).then((rows) => rows ?? []);
}

export function idbGetAllByIndex(storeName, indexName, value) {
  return withStore(storeName, "readonly", (store) =>
    requestToPromise(store.index(indexName).getAll(value)),
  ).then((rows) => rows ?? []);
}

export function idbGetAllKeys(storeName) {
  return withStore(storeName, "readonly", (store) =>
    requestToPromise(store.getAllKeys()),
  ).then((keys) => keys ?? []);
}

export function idbClear(storeName) {
  return withStore(storeName, "readwrite", (store) =>
    requestToPromise(store.clear()),
  ).then(() => true);
}

export function idbWriteBatch(storeName, ops) {
  if (!ops?.length) return Promise.resolve(true);

  return withStore(storeName, "readwrite", (store) => {
    for (const op of ops) {
      if (op && op.delete) store.delete(op.id);
      else store.put(op);
    }
  }).then(() => true);
}

export function idbDeleteBySource(storeName, src) {
  return withStore(storeName, "readwrite", (store) => {
    const index = store.index("src");
    const request = index.openKeyCursor(IDBKeyRange.only(src));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      store.delete(cursor.primaryKey);
      cursor.continue();
    };
  }).then(() => true);
}
