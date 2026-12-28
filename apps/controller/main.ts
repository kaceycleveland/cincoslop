import express from "express";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { findGame, required, catalog } from "../config.ts";
const secret = required("CONTROL_TOKEN");
const app = express();
const exec = promisify(execFile);
const docker = async (...args: string[]) =>
  (await exec("docker", args, { timeout: 20000 })).stdout.trim();
const busy = new Set<string>();
const image = "cincoslop-game:local";
const prefix = "cincoslop-game-";
const network = "cincoslop_games";
const buildLabel = "dev.kleveland.cinco.build";
const builds: Record<string, string> = JSON.parse(
  readFileSync("dist/builds.json", "utf8"),
);
async function managed(name: string) {
  const listed = await docker(
    "ps",
    "-a",
    "--filter",
    "label=dev.kleveland.cinco=game",
    "--format",
    "{{.Names}}",
  );
  return listed.split("\n").includes(name);
}
async function launch(slug: string) {
  const name = prefix + slug;
  const key = createHmac("sha256", secret).update(slug).digest("hex");
  await docker(
    "run",
    "-d",
    "--pull=never",
    "--name",
    name,
    "--label",
    "dev.kleveland.cinco=game",
    "--label",
    buildLabel + "=" + builds[slug],
    "--network",
    network,
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--memory=192m",
    "--cpus=0.75",
    "--pids-limit=64",
    "--restart=unless-stopped",
    "-e",
    "ARENA_KEY=" + key,
    image,
    "node",
    "dist/servers/" + slug + ".mjs",
  );
}
app.get("/status", async (req, res) => {
  if (req.headers.authorization !== "Bearer " + secret)
    return res.sendStatus(403);
  try {
    const names = await docker(
      "ps",
      "-a",
      "--filter",
      "label=dev.kleveland.cinco=game",
      "--format",
      "{{.Names}}",
    );
    res.json(
      names
        .split("\n")
        .filter((name) => name.startsWith(prefix))
        .map((name) => name.slice(prefix.length)),
    );
  } catch {
    res.sendStatus(502);
  }
});
app.post("/:slug/:action", async (req, res) => {
  if (req.headers.authorization !== "Bearer " + secret)
    return res.sendStatus(403);
  const { slug, action } = req.params;
  if (!findGame(slug) || !["start", "stop", "restart"].includes(action))
    return res.sendStatus(404);
  if (busy.has(slug)) return res.sendStatus(409);
  busy.add(slug);
  try {
    const name = prefix + slug;
    const exists = await managed(name);
    if (exists && action !== "start") await docker("rm", "-f", name);
    if (action === "start" && exists) await docker("start", name);
    else if (action !== "stop") await launch(slug);
    res.sendStatus(200);
  } catch (err) {
    console.error(
      "Container action failed:",
      slug,
      action,
      (err as any).stderr,
    );
    res.sendStatus(502);
  } finally {
    busy.delete(slug);
  }
});
// Replace running games only when their own server bundle changed, so other
// rounds survive an update. Retire removed games.
const active = await docker(
  "ps",
  "-a",
  "--filter",
  "label=dev.kleveland.cinco=game",
  "--format",
  "{{.Names}}",
);
for (const name of active.split("\n")) {
  if (!name.startsWith(prefix)) continue;
  const slug = name.slice(prefix.length);
  if (!/^[a-z][a-z0-9-]+$/.test(slug)) continue;
  const build = await docker(
    "inspect",
    "-f",
    `{{index .Config.Labels "${buildLabel}"}}`,
    name,
  );
  const key = createHmac("sha256", secret).update(slug).digest("hex");
  const env = JSON.parse(
    await docker("inspect", "-f", "{{json .Config.Env}}", name),
  );
  if (
    !findGame(slug) ||
    !env.includes("ARENA_KEY=" + key) ||
    build !== builds[slug]
  ) {
    await docker("rm", "-f", name);
    if (findGame(slug)) await launch(slug);
  }
}
app.listen(8081, "0.0.0.0", () =>
  console.log("Controller ready", catalog.length),
);
