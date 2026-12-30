const isRecord = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);
const isString = (value) => typeof value === "string";
const isStringArray = (value) => Array.isArray(value) && value.every(isString);
export function portable(url) {
  return (
    url !== "dms.mistium.com" &&
    url !== "dms.originchats.com" &&
    !url.startsWith("/") &&
    !(url in {}) &&
    !/[\\\s?#@]|:\/\//.test(url) &&
    URL.canParse("wss://" + url)
  );
}
export function readLayout(data) {
  if (
    !isRecord(data) ||
    data.version !== 1 ||
    !Array.isArray(data.servers) ||
    !Array.isArray(data.folders)
  ) {
    throw new Error("Unsupported server list");
  }
  const seen = new Set();
  const servers = data.servers.map((s) => {
    if (!isRecord(s) || !isString(s.url) || !portable(s.url) || seen.has(s.url))
      throw new Error("Invalid server");
    seen.add(s.url);
    return {
      url: s.url,
    };
  });
  const folders = data.folders
    .map((f) => {
      if (
        !isRecord(f) ||
        !isString(f.id) ||
        !isString(f.name) ||
        !isStringArray(f.serverUrls)
      )
        throw new Error("Invalid folder");
      const color =
        isString(f.color) && /^#[0-9a-f]{6}$/i.test(f.color)
          ? f.color
          : undefined;
      return {
        id: f.id,
        name: f.name,
        color,
        serverUrls: f.serverUrls.filter((url) => seen.delete(url)),
      };
    })
    .filter((f) => f.serverUrls.length);
  return {
    version: 1,
    servers,
    folders,
  };
}
export function mergeLayout(remote, local, base) {
  if (base) {
    const localKeys = new Set(local.servers.map((s) => s.url));
    const remoteKeys = new Set(remote.servers.map((s) => s.url));
    const common = new Set(
      base.servers
        .map((s) => s.url)
        .filter((url) => localKeys.has(url) && remoteKeys.has(url)),
    );
    const shared = (layout) =>
      readLayout({
        ...layout,
        servers: layout.servers.filter((s) => common.has(s.url)),
      });
    if (
      same(shared(remote), shared(base)) &&
      !same(shared(local), shared(base))
    ) {
      [remote, local] = [local, remote];
    }
  }
  const known = new Set(remote.servers.map((s) => s.url));
  const before = new Set(base?.servers.map((s) => s.url));
  const localUrls = new Set(local.servers.map((s) => s.url));
  const keep = (url) => !before.has(url) || localUrls.has(url);
  const added = local.servers.filter(
    (s) => !known.has(s.url) && !before.has(s.url),
  );
  const extras = new Set(added.map((s) => s.url));
  const folders = remote.folders.map((f) => ({
    ...f,
    serverUrls: f.serverUrls.filter(keep),
  }));
  for (const f of local.folders) {
    const urls = f.serverUrls.filter((url) => extras.has(url));
    if (!urls.length) continue;
    const existing = folders.find((folder) => folder.id === f.id);
    if (existing) existing.serverUrls.push(...urls);
    else
      folders.push({
        ...f,
        serverUrls: urls,
      });
  }
  return {
    version: 1,
    servers: [...remote.servers.filter((s) => keep(s.url)), ...added],
    folders: folders.filter((f) => f.serverUrls.length),
  };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function syncLayout(client) {
  let last = client.local();
  let revision;
  let running = false;
  let pending = false;
  let refresh = true;
  let stopped = false;
  let previous = "";
  async function sync() {
    pending = true;
    if (running || stopped) return;
    running = true;
    try {
      while (pending && client.enabled()) {
        pending = false;
        if (refresh || revision === undefined) {
          refresh = false;
          const result = await client.load();
          if (!client.enabled()) return;
          const local = client.local();
          const remote = result.exists ? readLayout(result.value) : undefined;
          if (remote?.servers.some((s) => !client.shareable(s.url)))
            throw new Error("Unsupported server address");
          const first = revision === undefined && !client.marker;
          const retry =
            revision === undefined &&
            client.marker === "pending:" + result.revision;
          if (remote && !retry) {
            let next = first ? mergeLayout(remote, local) : remote;
            if (first && next.servers.length > remote.servers.length) {
              const extras = next.servers
                .slice(remote.servers.length)
                .map((s) => s.url);
              if (!(await client.importLocal(extras))) {
                stopped = true;
                return;
              }
              if (!client.enabled()) return;
            }
            if (!same(local, last) && !first)
              next =
                result.revision === revision
                  ? local
                  : mergeLayout(remote, local, last);
            const known = new Set(local.servers.map((s) => s.url));
            const added = next.servers
              .map((s) => s.url)
              .filter((url) => !known.has(url));
            if (added.length && !(await client.confirm(added))) {
              stopped = true;
              return;
            }
            if (!client.enabled()) return;
            if (!same(local, client.local())) {
              refresh = true;
              pending = true;
              continue;
            }
            if (!same(local, next)) client.apply(next, added);
          }
          revision = result.revision;
          last =
            remote ??
            (first || retry
              ? {
                  version: 1,
                  servers: [],
                  folders: [],
                }
              : local);
          client.mark(revision || "cleared");
        }
        const value = client.local();
        if (same(last, value)) continue;
        client.mark("pending:" + revision);
        try {
          const result = await client.save(value, revision);
          if (!client.enabled()) return;
          revision = result.revision;
          last = value;
          client.mark(revision);
        } catch (error) {
          if (!(
            error instanceof Error &&
            "status" in error &&
            error.status === 412
          ))
            throw error;
          pending = true;
          refresh = true;
        }
      }
    } catch (error) {
      refresh = true;
      if (client.enabled())
        client.failed(
          error instanceof Error ? error : new Error("Could not sync"),
          () => void sync(),
        );
    } finally {
      running = false;
    }
  }
  return {
    refresh(current) {
      if (current && current === revision) return;
      refresh = true;
      return sync();
    },
    changed(layout) {
      const next = JSON.stringify(layout);
      if (next === previous) return;
      previous = next;
      queueMicrotask(() => void sync());
    },
  };
}
