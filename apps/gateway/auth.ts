import { createHash, randomBytes } from "node:crypto";
import { parseCookie } from "cookie";
import type { Express, Response } from "express";
import type { IncomingMessage } from "node:http";
import { local } from "./servers.ts";
import { db } from "./db.ts";
import { sites } from "../sites.ts";
import { catalog, required, findGame } from "../config.ts";

const id = local ? "" : required("DISCORD_CLIENT_ID");
const secret = local ? "" : required("DISCORD_CLIENT_SECRET");
const admins = local
  ? ["1"]
  : required("ADMIN_DISCORD_IDS")
      .split(",")
      .map((x) => x.trim());
if (!admins.every((x) => /^\d+$/.test(x)))
  throw Error("Invalid ADMIN_DISCORD_IDS");
export const port = local ? Number(process.env.PORT || 3000) : 3000;
export const { host, apiHost, api, origin } = sites(
  local ? String(port) : undefined,
);
export const gameOrigin = (source?: string) =>
  catalog.find((g) => source === origin(g.slug));
const random = () => randomBytes(32).toString("hex");
const cookie = local ? "cinco" : "__Host-cinco";
const options = {
  httpOnly: true,
  secure: !local,
  sameSite: "lax",
  path: "/",
} as const;
const callback = api + "/auth/callback";
type User = { id: string; name: string; admin: boolean; expires: number };
// Persist only token hashes so sign-ins survive an update without the database
// holding usable cookies.
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const saveSession = db.prepare("INSERT INTO sessions VALUES(?,?,?,?)");
const findSession = db.prepare("SELECT * FROM sessions WHERE token=?");
const dropSession = db.prepare("DELETE FROM sessions WHERE token=?");
const saveState = db.prepare("INSERT INTO states VALUES(?,?,?)");
const takeState = db.prepare("DELETE FROM states WHERE token=? RETURNING *");
setInterval(() => {
  for (const table of ["sessions", "states"])
    db.prepare(`DELETE FROM ${table} WHERE expires<=?`).run(Date.now());
}, 60000).unref();
function establish(res: Response, user: User) {
  const token = random();
  saveSession.run(hash(token), user.id, user.name, user.expires);
  res.cookie(cookie, token, { ...options, maxAge: user.expires - Date.now() });
}
const sessionToken = (req: IncomingMessage) =>
  hash(parseCookie(req.headers.cookie || "")[cookie] || "");
export function identity(req: IncomingMessage): User | undefined {
  const row = findSession.get(sessionToken(req)) as unknown as
    Omit<User, "admin"> | undefined;
  if (row && row.expires > Date.now())
    return {
      id: row.id,
      name: row.name,
      expires: row.expires,
      admin: admins.includes(row.id),
    };
}
// Log only Discord's short error code, never the request or a token.
async function rejected(step: string, response: globalThis.Response) {
  const body = (await response.json().catch(() => null)) as {
    error?: unknown;
  } | null;
  const reason = typeof body?.error === "string" ? body.error : "no error code";
  return Error(
    `Discord ${step} returned ${response.status}: ${reason.slice(0, 100)}`,
  );
}
export function auth(app: Express) {
  app.get("/auth/login", (req, res) => {
    const slug = findGame(String(req.query.game))?.slug || "";
    if (local) {
      const admin = req.query.role !== "player";
      establish(res, {
        id: admin ? "1" : random(),
        name: admin ? "Local admin" : "Player",
        admin,
        expires: Date.now() + 86400000,
      });
      return res.redirect(origin(slug));
    }
    const state = random();
    saveState.run(hash(state), slug, Date.now() + 300000);
    res.cookie(cookie + "-state", state, { ...options, maxAge: 300000 });
    const params = new URLSearchParams({
      client_id: id,
      redirect_uri: callback,
      response_type: "code",
      scope: "identify",
      state,
    });
    res.redirect("https://discord.com/oauth2/authorize?" + params);
  });
  app.get("/auth/callback", async (req, res) => {
    const { code, state } = req.query;
    if (
      local ||
      typeof code !== "string" ||
      typeof state !== "string" ||
      parseCookie(req.headers.cookie || "")[cookie + "-state"] !== state
    )
      return res.sendStatus(403);
    const request = takeState.get(hash(state)) as unknown as
      { slug: string; expires: number } | undefined;
    res.clearCookie(cookie + "-state", options);
    if (!request || request.expires < Date.now()) return res.sendStatus(403);
    try {
      const result = await fetch("https://discord.com/api/oauth2/token", {
        method: "POST",
        body: new URLSearchParams({
          client_id: id,
          client_secret: secret,
          grant_type: "authorization_code",
          code,
          redirect_uri: callback,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!result.ok) throw await rejected("token exchange", result);
      const { access_token } = (await result.json()) as {
        access_token: string;
      };
      const response = await fetch("https://discord.com/api/v10/users/@me", {
        headers: { authorization: "Bearer " + access_token },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw await rejected("profile request", response);
      const profile = (await response.json()) as {
        id: string;
        username: string;
      };
      if (!profile.id || !profile.username)
        throw Error("Discord profile is missing an id or username");
      establish(res, {
        id: profile.id,
        name: profile.username,
        admin: admins.includes(profile.id),
        expires: Date.now() + 86400000,
      });
      res.redirect(origin(request.slug));
    } catch (error) {
      console.error("Discord sign-in failed:", error);
      // Cloudflare replaces 502 and 504 bodies with its own error page.
      res
        .status(503)
        .send("Discord sign-in failed. Return to Cinco and try again.");
    }
  });
  app.post("/auth/logout", (req, res) => {
    dropSession.run(sessionToken(req));
    res.clearCookie(cookie, options).sendStatus(200);
  });
}
