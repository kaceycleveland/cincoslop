import express from "express";
import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { WebSocket, WebSocketServer } from "ws";
import {
  auth,
  identity,
  gameHost,
  origin,
  host,
  port,
  redeem,
} from "./auth.ts";
import {
  local,
  control,
  status,
  address,
  key,
  managedGames,
} from "./servers.ts";
import { catalog, findGame } from "../config.ts";
import { ideas, queue, repo } from "./queue.ts";

const app = express();
app.disable("x-powered-by");
mkdirSync("data", { recursive: true });
const db = new DatabaseSync(
  local ? process.env.LOCAL_DB || "data/local.sqlite" : "data/cinco.sqlite",
);
db.exec("PRAGMA journal_mode=WAL");
db.exec("CREATE TABLE IF NOT EXISTS maintenance (enabled INTEGER PRIMARY KEY)");
let maintenance = !!db.prepare("SELECT enabled FROM maintenance").get();
const live = new Set<WebSocket>();
const assets = new Map(
  catalog.map((g) => [g.slug, express.static("dist/" + g.slug)]),
);
const agentToken = process.env.AGENT_TOKEN;
if (agentToken && agentToken.length < 32) throw Error("AGENT_TOKEN too short");
app.use((req, res, next) => {
  res.set({
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' " +
      (local ? "ws:" : "wss:") +
      "; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  });
  if (req.path === "/health") return res.json({ ok: true });
  if (req.path === "/tls/allow")
    return res.sendStatus(
      req.query.domain === host || gameHost(String(req.query.domain))
        ? 200
        : 404,
    );
  const game = gameHost(req.headers.host);
  if (game) {
    if (req.method !== "GET") return res.sendStatus(405);
    if (req.path.startsWith("/join/"))
      return redeem(req.path.slice(6), game.slug, res);
    if (!identity(req, game.slug))
      return res.redirect(origin() + "/play/" + game.slug);
    if (req.path === "/home") return res.redirect(origin());
    return assets.get(game.slug)!(req, res, () => res.sendStatus(404));
  }
  if (req.headers.host !== host) return res.sendStatus(404);
  res.locals.agent =
    !!agentToken &&
    req.headers.authorization === "Bearer " + agentToken &&
    req.path.startsWith("/api/ideas");
  if (
    req.method !== "GET" &&
    req.method !== "HEAD" &&
    !res.locals.agent &&
    req.headers.origin !== origin()
  )
    return res.sendStatus(403);
  next();
});

app.use(express.json({ limit: "20kb" }));
auth(app);
app.get("/api/dashboard", async (req, res) => {
  const user = identity(req);
  const managed = user?.admin ? await managedGames() : [];
  const games = await Promise.all(
    catalog.map(async (game) => ({
      ...game,
      ...(await status(game.slug)),
      url: origin(game.slug),
    })),
  );
  for (const game of games)
    if (!game.running && managed?.includes(game.slug)) game.error = "Unhealthy";
  res.json({
    games,
    local,
    maintenance,
    user: user ? { name: user.name, admin: user.admin } : null,
    ...(user?.admin
      ? {
          controller: !!managed,
          ideas: ideas(db),
          repo,
          agent: !!agentToken,
          uptime: process.uptime(),
        }
      : {}),
  });
});
app.use(
  "/api/ideas",
  (req, res, next) => {
    if (res.locals.agent || identity(req)?.admin) return next();
    res.sendStatus(403);
  },
  queue(db),
);
app.post("/api/maintenance", (req, res) => {
  if (!identity(req)?.admin) return res.sendStatus(403);
  if (typeof req.body?.enabled !== "boolean") return res.sendStatus(400);
  db.exec(
    req.body.enabled
      ? "INSERT OR IGNORE INTO maintenance VALUES(1)"
      : "DELETE FROM maintenance",
  );
  maintenance = req.body.enabled;
  if (maintenance)
    for (const socket of live) socket.close(4005, "Arcade under maintenance");
  res.sendStatus(200);
});
app.post("/api/servers/:slug/:action", async (req, res) => {
  if (!identity(req)?.admin) return res.sendStatus(403);
  const { slug, action } = req.params;
  if (
    !findGame(slug) ||
    (action !== "start" && action !== "restart" && action !== "stop")
  )
    return res.sendStatus(404);
  try {
    await control(slug, action);
    res.sendStatus(200);
  } catch {
    res
      .status(502)
      .json({ error: "Server action failed. Check controller logs." });
  }
});
app.use(express.static("dist/dashboard"));
app.use(((err, req, res, next) => {
  res.status(err.status === 400 ? 400 : 500).json({ error: "Request failed" });
}) as express.ErrorRequestHandler);
const server = createServer(app);
const sockets = new WebSocketServer({ noServer: true, maxPayload: 512 });
server.on("upgrade", (req, socket, head) => {
  const game = gameHost(req.headers.host);
  const user = game && identity(req, game.slug);
  if (
    !user ||
    !game ||
    req.url !== "/socket" ||
    req.headers.origin !== origin(game.slug)
  )
    return socket.destroy();
  sockets.handleUpgrade(req, socket, head, (client) => {
    if (!user.admin) {
      if (maintenance) return client.close(4005, "Arcade under maintenance");
      live.add(client);
      client.on("close", () => live.delete(client));
    }
    const arena = new WebSocket("ws://" + address(game.slug) + "/socket", {
      headers: {
        authorization: "Bearer " + key(game.slug),
        "x-player-id": user.id,
        "x-player-name": encodeURIComponent(user.name),
      },
      handshakeTimeout: 4000,
      maxPayload: 65536,
    });
    let sent = 0;
    const timer = setInterval(() => {
      sent = 0;
      if (user.expires <= Date.now()) client.close(4001, "Sign in again");
    }, 1000);
    client.on("message", (data) => {
      if (++sent > 60) return client.close(4008, "Too many inputs");
      if (arena.readyState === 1) arena.send(data.toString());
    });
    arena.on("message", (data) => {
      if (client.readyState === 1 && client.bufferedAmount < 64000)
        client.send(data.toString());
    });
    client.on("close", () => {
      clearInterval(timer);
      arena.close();
    });
    arena.on("close", (code, msg) =>
      client.close(
        code >= 4000 && code <= 4999 ? code : 4000,
        msg.toString() || "Server offline",
      ),
    );
    client.on("error", () => client.terminate());
    arena.on("error", () => client.close(4000, "Server offline"));
  });
});
server.listen(port, local ? "127.0.0.1" : "0.0.0.0", () =>
  console.log("Cinco listening at " + origin()),
);
