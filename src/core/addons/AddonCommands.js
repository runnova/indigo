import { createSignal } from "solid-js";

const [addonCommands, setAddonCommands] = createSignal([]);

export const getAddonCommands = addonCommands;

function cleanOptions(options) {
  if (!Array.isArray(options)) return [];

  return options
    .filter(
      (option) =>
        option && typeof option.name === "string" && option.name.trim(),
    )
    .map((option) => ({
      name: option.name.trim(),
      description:
        typeof option.description === "string" ? option.description : "",
      type: typeof option.type === "string" ? option.type : "text",
      placeholder:
        typeof option.placeholder === "string"
          ? option.placeholder
          : typeof option.description === "string"
            ? option.description
            : "",
      required: option.required !== false,
    }));
}

const cleanName = (name) => String(name ?? "").trim().replace(/^\//, "");

export function registerAddonCommand(provider, definition) {
  const name = cleanName(definition?.name);
  if (!/^[a-z0-9_-]{1,32}$/i.test(name)) {
    throw new Error(`Invalid addon command name: ${definition?.name ?? "(empty)"}`);
  }
  if (typeof definition.run !== "function") {
    throw new Error(`Addon command /${name} needs a run function`);
  }

  const command = {
    name,
    description:
      typeof definition.description === "string" ? definition.description : "",
    options: cleanOptions(definition.options),
    addonId: provider.id,
    registeredBy: provider.name || provider.id,
    providerIcon: provider.icon || null,
    addon: true,
    run: definition.run,
  };

  setAddonCommands((list) => [
    ...list.filter((c) => !(c.addonId === provider.id && c.name === name)),
    command,
  ]);

  return () => unregisterAddonCommand(provider.id, name);
}

export function unregisterAddonCommand(addonId, name) {
  const target = cleanName(name);
  setAddonCommands((list) =>
    list.filter((c) => !(c.addonId === addonId && c.name === target)),
  );
}

export function removeAddonCommands(addonId) {
  setAddonCommands((list) => list.filter((c) => c.addonId !== addonId));
}

export function updateAddonProvider(addonId, patch = {}) {
  setAddonCommands((list) =>
    list.map((c) => {
      if (c.addonId !== addonId) return c;
      return {
        ...c,
        ...(patch.name ? { registeredBy: patch.name } : {}),
        ...(patch.icon ? { providerIcon: patch.icon } : {}),
      };
    }),
  );
}

export function findAddonCommand(name) {
  const target = cleanName(name);
  return addonCommands().find((c) => c.name === target) ?? null;
}

export function getAddonCommandsFor(addonId) {
  return addonCommands().filter((c) => c.addonId === addonId);
}

export async function runAddonCommand(command, args, ctx) {
  if (!command?.addon || typeof command.run !== "function") return;
  return await command.run(args ?? {}, ctx ?? {});
}
