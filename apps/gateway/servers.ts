import { spawn, type ChildProcess } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { setTimeout as delay } from "node:timers/promises";
import { catalog, required } from "../config.ts";
import type { Action, Status } from "../shared.ts";
export const local =
  process.argv.includes("--local") && process.env.NODE_ENV !== "production";
const token = local
  ? randomBytes(32).toString("hex")
  : required("CONTROL_TOKEN");
if (token.length < 32)
  throw Error("Use a random CONTROL_TOKEN of 32+ characters");
const children = new Map<string, ChildProcess>();
const port = (slug: string) =>
  Number(process.env.LOCAL_GAME_PORT || 19000) +
  catalog.findIndex((g) => g.slug === slug);
export const address = (slug: string) =>
  local ? "127.0.0.1:" + port(slug) : "cincoslop-game-" + slug + ":9000";
export const key = (slug: string) =>
  createHmac("sha256", token).update(slug).digest("hex");
// Offline games have no container, so Docker asks the host's DNS about them. A
// slow answer would hold one of Node's four lookup threads and hide the games
// that are running. This resolver does not use those threads.
const resolver = new Resolver({ timeout: 1000, tries: 1 });
export async function status(slug: string): Promise<Status> {
  try {
    const [name, gamePort] = address(slug).split(":");
    const ip = local ? name : (await resolver.resolve4(name))[0];
    const response = await fetch("http://" + ip + ":" + gamePort + "/health", {
      signal: AbortSignal.timeout(1200),
      headers: { authorization: "Bearer " + key(slug) },
    });
    if (response.ok) {
      const { players } = (await response.json()) as Status;
      if (Number.isInteger(players)) return { running: true, players };
    }
    return { running: false, players: 0, error: "Unhealthy" };
  } catch {
    return { running: false, players: 0 };
  }
}
export async function managedGames(): Promise<string[] | null> {
  if (local) return [...children.keys()];
  try {
    const result = await fetch("http://controller:8081/status", {
      headers: { authorization: "Bearer " + token },
      signal: AbortSignal.timeout(1800),
    });
    return result.ok ? ((await result.json()) as string[]) : null;
  } catch {
    return null;
  }
}
export async function control(slug: string, action: Action) {
  if (local) {
    const proc = children.get(slug);
    if (proc && action !== "start") {
      await new Promise<void>((resolve) => {
        proc.once("exit", () => resolve());
        proc.kill();
      });
    }
    if (action !== "stop" && !children.has(slug)) {
      const game = spawn(process.execPath, ["dist/servers/" + slug + ".mjs"], {
        stdio: "inherit",
        env: { ARENA_KEY: key(slug), LOCAL_PORT: String(port(slug)) },
      });
      children.set(slug, game);
      game.on("exit", () => children.delete(slug));
    }
  } else {
    const result = await fetch(
      "http://controller:8081/" + slug + "/" + action,
      {
        method: "POST",
        headers: { authorization: "Bearer " + token },
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!result.ok) throw Error("Controller error " + result.status);
  }
  if (action !== "stop") {
    for (let i = 0; i < 25; i++) {
      if ((await status(slug)).running) return;
      await delay(200);
    }
    throw Error("Server failed health check");
  }
}
if (local) {
  process.on("exit", () => {
    for (const p of children.values()) p.kill();
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => process.exit());
}
