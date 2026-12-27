import { randomBytes } from "node:crypto";
import { parseCookie } from "cookie";
import type { Express, Response } from "express";
import type { IncomingMessage } from "node:http";
import { local } from "./servers.ts";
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
export const host = local ? "localhost:" + port : "cinco.kleveland.dev";
export const origin = (slug = "") =>
  (local ? "http://" : "https://") + (slug ? slug + "." : "") + host;
export const gameHost = (name?: string) =>
  catalog.find((g) => name === g.slug + "." + host);
const random = () => randomBytes(32).toString("hex");
const cookie = local ? "cinco" : "__Host-cinco";
const options = {
  httpOnly: true,
  secure: !local,
  sameSite: "lax",
  path: "/",
} as const;
const callback = origin() + "/auth/callback";
type User = { id: string; name: string; admin: boolean; expires: number };
const sessions = new Map<string, User>();
const tickets = new Map<
  string,
  { user: User; slug: string; expires: number }
>();
const states = new Map<string, { slug: string; expires: number }>();
setInterval(() => {
  for (const map of [sessions, tickets, states])
    for (const [k, v] of map) if (v.expires <= Date.now()) map.delete(k);
}, 60000).unref();
function establish(res: Response, user: User, slug = "") {
  const token = random();
  sessions.set(slug + ":" + token, user);
  res.cookie(cookie, token, { ...options, maxAge: user.expires - Date.now() });
}
export function identity(req: IncomingMessage, slug = "") {
  const token = parseCookie(req.headers.cookie || "")[cookie];
  const user = sessions.get(slug + ":" + token);
  if (user && user.expires > Date.now()) return user;
}
export function redeem(token: string, slug: string, res: Response) {
  const ticket = tickets.get(token);
  if (
    !ticket ||
    ticket.slug !== slug ||
    ticket.expires <= Date.now() ||
    ticket.user.expires <= Date.now()
  )
    return res.status(403).send("Link expired. Return to Cinco and try again.");
  tickets.delete(token);
  establish(res, ticket.user, slug);
  res.redirect("/");
}
export function auth(app: Express) {
  app.get("/play/:slug", (req, res) => {
    const { slug } = req.params;
    if (!findGame(slug)) return res.sendStatus(404);
    const user = identity(req);
    if (!user) return res.redirect("/auth/login?game=" + slug);
    const ticket = random();
    tickets.set(ticket, { slug, user, expires: Date.now() + 30000 });
    res.redirect(origin(slug) + "/join/" + ticket);
  });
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
      return res.redirect(slug ? "/play/" + slug : "/");
    }
    const state = random();
    states.set(state, { slug, expires: Date.now() + 300000 });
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
    const request = states.get(state);
    states.delete(state);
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
      if (!result.ok) throw Error();
      const { access_token } = (await result.json()) as {
        access_token: string;
      };
      const response = await fetch("https://discord.com/api/v10/users/@me", {
        headers: { authorization: "Bearer " + access_token },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw Error();
      const profile = (await response.json()) as {
        id: string;
        username: string;
      };
      if (!profile.id || !profile.username) throw Error();
      establish(res, {
        id: profile.id,
        name: profile.username,
        admin: admins.includes(profile.id),
        expires: Date.now() + 86400000,
      });
      res.redirect(request.slug ? "/play/" + request.slug : "/");
    } catch {
      res
        .status(502)
        .send("Discord sign-in failed. Return to Cinco and try again.");
    }
  });
  app.post("/auth/logout", (req, res) => {
    const user = identity(req);
    if (user) user.expires = 0;
    res.clearCookie(cookie, options).sendStatus(200);
  });
}
