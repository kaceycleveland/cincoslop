import { readFile, writeFile, readdir, stat } from "node:fs/promises";
import { sites } from "../apps/sites.ts";

// Leave room for other projects sharing the kleveland.dev zone.
export const budget = { domains: 75, files: 15000, bytes: 20 * 1024 * 1024 };
export function checkLimits(domains, files) {
  if (domains.length > budget.domains)
    throw Error("Cinco Custom Domain budget exceeded");
  if (files.length > budget.files)
    throw Error("Cinco static file budget exceeded");
  for (const file of files)
    if (file.size > budget.bytes)
      throw Error("Oversized static asset: " + file.name);
}
export async function configure(catalog, preview) {
  const { host, api } = sites();
  const directory = "dist/public";
  await writeFile(
    directory + "/_headers",
    `/*
  Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src ${api} ${api.replace("https:", "wss:")}; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Cache-Control: no-cache
`,
  );
  if (preview) return;
  const config = JSON.parse(await readFile("wrangler.template.json", "utf8"));
  if (
    Object.keys(config).some(
      (k) =>
        ![
          "$schema",
          "name",
          "compatibility_date",
          "workers_dev",
          "preview_urls",
          "assets",
        ].includes(k),
    ) ||
    config.workers_dev !== false ||
    config.preview_urls !== false ||
    Object.keys(config.assets).join() !== "directory" ||
    config.assets.directory !== "./dist/public"
  )
    throw Error("Expected an assets-only Wrangler configuration");
  const domains = [host, ...catalog.map((g) => g.slug + "." + host)];
  const files = [];
  for (const name of await readdir(directory, { recursive: true })) {
    const info = await stat(directory + "/" + name);
    if (!info.isFile()) continue;
    if (
      !/^(index\.html|entry\.js|_headers|(dashboard|games[\\/][a-z0-9-]+)[\\/][\w.-]+\.(js|css|woff2|svg|png|webp|jpg|glb|ogg|mp3|wasm))$/.test(
        name,
      )
    )
      throw Error("Unexpected public file: " + name);
    files.push({ name, size: info.size });
  }
  checkLimits(domains, files);
  const generated = {
    ...config,
    $schema: "../node_modules/wrangler/config-schema.json",
    assets: { directory: "./public" },
    routes: domains.map((pattern) => ({ pattern, custom_domain: true })),
  };
  await writeFile("dist/wrangler.json", JSON.stringify(generated, null, 2));
  console.log(
    `Cloudflare · assets only · ${domains.length}/${budget.domains} domains · ${files.length}/${budget.files} files · largest ${Math.ceil(Math.max(...files.map((f) => f.size)) / 1024)} KiB`,
  );
}
