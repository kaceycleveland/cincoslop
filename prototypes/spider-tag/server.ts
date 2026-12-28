import { createServer, type IncomingMessage } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { Lobby, parseIntent, TICKS } from "./round.ts";
import game from "./game.json" with { type: "json" };
const key = process.env.ARENA_KEY;
if (!key) throw Error("No game key");
const lobby = new Lobby(game.maxPlayers);
const authorized = (auth?: string) => auth === "Bearer " + key;
const http = createServer((req, res) => {
  if (
    req.method !== "GET" ||
    req.url !== "/health" ||
    !authorized(req.headers.authorization)
  ) {
    res.writeHead(403).end();
    return;
  }
  res
    .writeHead(200, { "content-type": "application/json" })
    .end(JSON.stringify({ players: lobby.players.size }));
});
const wss = new WebSocketServer({
  server: http,
  path: "/socket",
  maxPayload: 512,
  perMessageDeflate: false,
  verifyClient: ({ req }: { req: IncomingMessage }) =>
    authorized(req.headers.authorization),
});
const peers = new Map<
  WebSocket,
  { id: string; last: number; window: number; sent: number }
>();
wss.on("connection", (ws, req) => {
  ws.on("error", () => ws.terminate());
  const id = req.headers["x-player-id"],
    encodedName = req.headers["x-player-name"];
  if (
    typeof id !== "string" ||
    !id ||
    id.length > 128 ||
    typeof encodedName !== "string" ||
    encodedName.length > 512
  ) {
    ws.close(4001, "Invalid gateway identity");
    return;
  }
  let name: string;
  try {
    name = decodeURIComponent(encodedName).slice(0, 24);
  } catch {
    ws.close(4001, "Invalid gateway identity");
    return;
  }
  if (lobby.players.has(id)) {
    ws.close(4002, "Already playing in another tab");
    return;
  }
  const p = lobby.add(id, name || "Player");
  if (!p) {
    ws.close(4003, "Lobby full");
    return;
  }
  const peer = { id, last: Date.now(), window: Date.now(), sent: 0 };
  peers.set(ws, peer);
  ws.send(JSON.stringify({ you: p.seat, serial: p.serial }));
  ws.on("message", (raw, binary) => {
    if (!peers.has(ws) || ws.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (now - peer.window >= 1000) {
      peer.window = now;
      peer.sent = 0;
    }
    if (++peer.sent > 60) {
      lobby.setIntent(id, 0, 0);
      ws.close(4008, "Too many inputs");
      return;
    }
    const intent = binary ? undefined : parseIntent(raw.toString());
    if (!intent) {
      lobby.setIntent(id, 0, 0);
      ws.close(4004, "Bad input");
      return;
    }
    peer.last = now;
    lobby.setIntent(id, ...intent);
  });
  ws.on("close", () => {
    if (peers.delete(ws)) lobby.remove(id);
  });
});
const timer = setInterval(() => {
  lobby.step();
  const frame = JSON.stringify(lobby.frame()),
    now = Date.now();
  for (const [ws, peer] of peers) {
    if (now - peer.last > 30000) ws.terminate();
    else if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 64000)
      ws.send(frame);
  }
}, 1000 / TICKS);
http.on("close", () => clearInterval(timer));
http.listen(
  Number(process.env.LOCAL_PORT || 9000),
  process.env.LOCAL_PORT ? "127.0.0.1" : "0.0.0.0",
);
