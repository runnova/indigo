// Pure server-list layout helpers shared by the Rotur sync engine and tests.

const isRecord = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);

function canParseUrl(url) {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

export function isShareableServer(url, dmsServer) {
  return (
    typeof url === "string" &&
    url.length > 0 &&
    url !== "dms.mistium.com" &&
    url !== "dms.originchats.com" &&
    url !== dmsServer &&
    !url.startsWith("/") &&
    !(url in {}) &&
    !/[\\\s?#@]|:\/\//.test(url) &&
    canParseUrl("wss://" + url)
  );
}

export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function readLayout(
  data,
  isShareable = (url) => isShareableServer(url),
) {
  if (
    !isRecord(data) ||
    data.version !== 1 ||
    !Array.isArray(data.servers) ||
    !Array.isArray(data.folders)
  ) {
    throw new Error("Unsupported server list");
  }

  const seen = new Set();

  const servers = data.servers.map((server) => {
    if (
      !isRecord(server) ||
      typeof server.url !== "string" ||
      !isShareable(server.url) ||
      seen.has(server.url)
    ) {
      throw new Error("Invalid server");
    }
    seen.add(server.url);
    return { url: server.url };
  });

  const folders = data.folders
    .map((folder) => {
      if (
        !isRecord(folder) ||
        typeof folder.id !== "string" ||
        typeof folder.name !== "string" ||
        !Array.isArray(folder.serverUrls) ||
        folder.serverUrls.some((url) => typeof url !== "string")
      ) {
        throw new Error("Invalid folder");
      }
      const color =
        typeof folder.color === "string" && /^#[0-9a-f]{6}$/i.test(folder.color)
          ? folder.color.toLowerCase()
          : undefined;
      return {
        id: folder.id,
        name: folder.name,
        color,
        serverUrls: folder.serverUrls.filter((url) => seen.delete(url)),
      };
    })
    .filter((folder) => folder.serverUrls.length);

  return { version: 1, servers, folders };
}

export function mergeLayout(
  remote,
  local,
  base,
  isShareable = (url) => isShareableServer(url),
) {
  if (base) {
    const localKeys = new Set(local.servers.map((server) => server.url));
    const remoteKeys = new Set(remote.servers.map((server) => server.url));
    const common = new Set(
      base.servers
        .map((server) => server.url)
        .filter((url) => localKeys.has(url) && remoteKeys.has(url)),
    );
    const shared = (layout) =>
      readLayout(
        {
          ...layout,
          servers: layout.servers.filter((server) => common.has(server.url)),
        },
        isShareable,
      );

    if (same(shared(remote), shared(base)) && !same(shared(local), shared(base))) {
      [remote, local] = [local, remote];
    }
  }

  const known = new Set(remote.servers.map((server) => server.url));
  const before = new Set(base?.servers.map((server) => server.url));
  const localUrls = new Set(local.servers.map((server) => server.url));
  const keep = (url) => !before.has(url) || localUrls.has(url);
  const added = local.servers.filter(
    (server) => !known.has(server.url) && !before.has(server.url),
  );
  const extras = new Set(added.map((server) => server.url));
  const folders = remote.folders.map((folder) => ({
    ...folder,
    serverUrls: folder.serverUrls.filter(keep),
  }));

  for (const folder of local.folders) {
    const urls = folder.serverUrls.filter((url) => extras.has(url));
    if (!urls.length) continue;
    const existing = folders.find((candidate) => candidate.id === folder.id);
    if (existing) existing.serverUrls.push(...urls);
    else folders.push({ ...folder, serverUrls: urls });
  }

  return {
    version: 1,
    servers: [...remote.servers.filter((server) => keep(server.url)), ...added],
    folders: folders.filter((folder) => folder.serverUrls.length),
  };
}
