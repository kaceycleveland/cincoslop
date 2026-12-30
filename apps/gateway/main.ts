import express from "express";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import {
  auth,
  identity,
  gameOrigin,
  apiHost,
  origin,
  host,
  port,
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
import { db } from "./db.ts";

const app = express();
app.disable("x-powered-by");
const readMaintenance = db.prepare("SELECT enabled FROM maintenance");
const underMaintenance = () => !!readMaintenance.get();
const live = new Set<WebSocket>();
const release = process.env.RELEASE || "dev";
const assets = express.static("dist/public");
const agentToken = process.env.AGENT_TOKEN;
if (agentToken && agentToken.length < 32) throw Error("AGENT_TOKEN too short");
app.use((req, res, next) => {
  res.set({
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' " +
      (local ? "http://" + apiHost + " ws://" + apiHost : "'self'") +
      "; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  });
  if (req.path === "/health") return res.json({ ok: true, release });
  const source = req.headers.origin;
  if (local && req.headers.host === "localhost:" + port) {
    if (req.path === "/auth/login")
      return res.redirect("http://" + apiHost + req.originalUrl);
    return res.redirect(origin());
  }
  if (
    local &&
    (req.headers.host === host || gameOrigin("http://" + req.headers.host))
  )
    return assets(req, res, () => res.sendStatus(404));
  if (req.headers.host !== apiHost) return res.sendStatus(404);
  res.locals.agent =
    !!agentToken &&
    req.headers.authorization === "Bearer " + agentToken &&
    req.path.startsWith("/api/ideas");
  // Permit game origins to ask only about their own session, never to read
  // dashboard state or send administrative actions with the API cookie.
  if (
    source === origin() ||
    (req.path === "/api/session" && gameOrigin(source) && req.method === "GET")
  ) {
    res.vary("Origin");
    res.set({
      "Access-Control-Allow-Origin": source!,
      "Access-Control-Allow-Credentials": "true",
    });
    if (req.method === "OPTIONS") {
      res.set({
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, PATCH",
        "Access-Control-Max-Age": "600",
      });
      return res.sendStatus(204);
    }
  } else if (
    !res.locals.agent &&
    (source || !["GET", "HEAD"].includes(req.method))
  )
    return res.sendStatus(403);
  next();
});
app.get("/api/session", (req, res) => {
  if (!gameOrigin(req.headers.origin)) return res.sendStatus(403);
  res.sendStatus(identity(req) ? 200 : 401);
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
    maintenance: underMaintenance(),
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
  if (req.body.enabled)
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
    // Cloudflare replaces 502 responses, including their CORS headers.
    res
      .status(503)
      .json({ error: "Server action failed. Check controller logs." });
  }
});

app.use(((err, req, res, next) => {
  res.status(err.status === 400 ? 400 : 500).json({ error: "Request failed" });
}) as express.ErrorRequestHandler);
const server = createServer(app);
const sockets = new WebSocketServer({ noServer: true, maxPayload: 512 });
server.on("upgrade", (req, socket, head) => {
  const game = gameOrigin(req.headers.origin);
  const user = game && identity(req);
  if (!user || !game || req.url !== "/socket" || req.headers.host !== apiHost)
    return socket.destroy();
  sockets.handleUpgrade(req, socket, head, (client) => {
    if (!user.admin) {
      if (underMaintenance())
        return client.close(4005, "Arcade under maintenance");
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
      // Another gateway may have handled the sign-out or maintenance switch.
      if (!identity(req)) client.close(4001, "Sign in again");
      else if (!user.admin && underMaintenance())
        client.close(4005, "Arcade under maintenance");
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
if (!local) {
  // During an update the replacement is already serving. Refuse new
  // connections but let current rounds finish through this gateway.
  let draining = false;
  process.on("SIGTERM", () => {
    if (draining) return;
    draining = true;
    server.close(() => process.exit());
    setTimeout(() => {
      for (const client of sockets.clients)
        client.close(4000, "Cinco updated. Rejoin to continue.");
      setTimeout(() => process.exit(), 2000);
    }, 600000);
  });
}
