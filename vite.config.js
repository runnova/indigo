
import { relative } from "node:path";
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { VitePWA } from "vite-plugin-pwa";

// src/state.js builds the app store from one-shot boot data loaded in
// src/index.jsx, and src/App.jsx persists that store on every change. A hot
// update that lands on either of them re-runs the module chain without that
// boot data, so the store falls back to defaults and gets written over the
// saved servers and settings. Full-reload those updates instead: a reload
// re-reads everything from IndexedDB.
const STORE_MODULES = ["/src/state.js", "/src/App.jsx"];

function storeHmrFullReload() {
  // Same walk vite does in propagateUpdate: climb importers until a module
  // that accepts the update (self-accepting components, solid-refresh).
  const collectBoundaries = (node, chain, traversed, boundaries) => {
    if (traversed.has(node)) return;
    traversed.add(node);
    if (node.id && node.isSelfAccepting === undefined) return;
    if (node.isSelfAccepting || node.acceptedHmrExports) {
      boundaries.push(node);
      return;
    }
    for (const importer of node.importers) {
      if (importer.acceptedHmrDeps?.has(node)) {
        boundaries.push(importer);
        continue;
      }
      if (!chain.includes(importer)) {
        collectBoundaries(importer, [...chain, importer], traversed, boundaries);
      }
    }
  };

  return {
    name: "indigo-store-hmr-full-reload",
    hotUpdate({ file, modules }) {
      const environment = this.environment;
      if (environment.name !== "client" || !modules?.length) return;

      const boundaries = [];
      const traversed = new Set();
      for (const mod of modules) {
        collectBoundaries(mod, [mod], traversed, boundaries);
      }

      const touchesStore = modules.some((mod) => STORE_MODULES.includes(mod.url));
      if (!touchesStore && !boundaries.some((mod) => STORE_MODULES.includes(mod.url))) {
        return;
      }

      environment.logger.info(
        `[hmr] full reload: ${relative(process.cwd(), file)} updates the app store`,
        { timestamp: true },
      );
      environment.hot.send({ type: "full-reload" });
      return [];
    },
  };
}

export default defineConfig(({ command }) => {
  const base = command === "build" ? "./" : "/";

  return {
    base,
    plugins: [
      solid(),
      storeHmrFullReload(),
      VitePWA({
        base,
        registerType: "autoUpdate",
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globIgnores: ["**/version.json"],
          importScripts: ["notification-sw.js"]
        },
        manifest: {
          id: base,
          name: "Indigo",
          short_name: "Indigo",
          description: "Indigo application",
          theme_color: "#171717",
          background_color: "#171717",
          display: "standalone",
          start_url: base,
          scope: base,
          icons: [
            {
              src: `${base}icon_small.svg`,
              sizes: "any",
              type: "image/svg+xml",
              purpose: "any"
            },
            {
              src: `${base}icon_small.png`,
              sizes: "192x192",
              type: "image/png",
              purpose: "any"
            }
          ]
        }
      })
    ]
  };
});
