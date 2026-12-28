import { configure } from "./cloudflare.mjs";
import { createHash } from "node:crypto";
import { build } from "esbuild";
import {
  readdir,
  readFile,
  mkdir,
  writeFile,
  copyFile,
  rm,
} from "node:fs/promises";
import { z } from "zod";
const game = z
  .object({
    slug: z.string().regex(/^[a-z][a-z0-9-]{0,34}[a-z0-9]$/),
    name: z.string().min(2).max(40),
    genre: z.string().min(2),
    pitch: z.string().min(10),
    rules: z.string().min(20),
    maxPlayers: z.number().int().min(2).max(10),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
  })
  .strict();
await rm("dist", { recursive: true, force: true });
await mkdir("dist/public/dashboard", { recursive: true });
const catalog = [];
const builds = {};
// Adding a game edits the lockfile's workspace entries. Only third-party
// packages can affect a game that is already running.
const lock = JSON.stringify(
  Object.entries(
    JSON.parse(await readFile("package-lock.json", "utf8")).packages,
  ).filter(([path, entry]) => path.includes("node_modules/") && !entry.link),
);
const browser = async (entry, outfile) =>
  build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: "esm",
    target: "es2022",
    outfile,
    loader: { ".woff2": "file" },
    assetNames: "[name]",
  });
const server = async (entry, outfile) =>
  build({
    entryPoints: [entry],
    bundle: true,
    packages: "external",
    platform: "node",
    format: "esm",
    target: "node24",
    outfile,
  });
const roots = ["games"];
if (process.argv.includes("--preview")) roots.push("prototypes");
for (const root of roots)
  for (const dir of await readdir(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const src = root + "/" + dir.name;
    const item = game.parse(
      JSON.parse(await readFile(src + "/game.json", "utf8")),
    );
    if (item.slug === "api" || item.slug !== dir.name)
      throw Error("Slug mismatch: " + dir.name);
    if (catalog.some((g) => g.slug === item.slug))
      throw Error("Duplicate slug: " + item.slug);
    catalog.push(item);
    await browser(
      src + "/client.ts",
      "dist/public/games/" + item.slug + "/app.js",
    );
    const bundle = "dist/servers/" + item.slug + ".mjs";
    await server(src + "/server.ts", bundle);
    // The controller uses this to restart only games whose server changed.
    builds[item.slug] = createHash("sha256")
      .update(process.version)
      .update(lock)
      .update(await readFile(bundle))
      .digest("hex");
    await copyFile(
      src + "/cover.svg",
      "dist/public/dashboard/" + item.slug + ".svg",
    );
  }
if (!catalog.length) throw Error("Empty catalog");
await writeFile("dist/catalog.json", JSON.stringify(catalog));
await writeFile("dist/builds.json", JSON.stringify(builds));
await browser("apps/dashboard/main.tsx", "dist/public/dashboard/app.js");
for (const app of ["gateway", "controller"])
  await server("apps/" + app + "/main.ts", "dist/" + app + ".mjs");
await browser("apps/entry.ts", "dist/public/entry.js");
await writeFile(
  "dist/public/index.html",
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23c2fa56'/%3E%3Ctext x='6' y='24' font-size='26' font-weight='bold'%3EC%3C/text%3E%3C/svg%3E"><title>Cinco • Cincoslop</title><script type="module" src="/entry.js"></script></head><body><div id="root"></div></body></html>`,
);
await configure(catalog, process.argv.includes("--preview"));
console.log("Built", catalog.map((g) => g.slug).join(", "));
