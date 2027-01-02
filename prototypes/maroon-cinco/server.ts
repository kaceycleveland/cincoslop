import { createServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { stalled } from "./transport.ts";
import { Band, parse } from "./band.ts";
const key = process.env.ARENA_KEY;
if (!key) throw Error("Missing game key");
const auth = (s?: string) => s === "Bearer " + key;
const band = new Band();
const http = createServer((req, res) => {
  if (
    !auth(req.headers.authorization) ||
    req.method !== "GET" ||
    req.url !== "/health"
  )
    return res.writeHead(403).end();
  res.end(JSON.stringify({ players: band.active().length }));
});
const server = new WebSocketServer({
  server: http,
  path: "/socket",
  maxPayload: 512,
  perMessageDeflate: false,
  verifyClient: ({ req }: { req: import("node:http").IncomingMessage }) =>
    auth(req.headers.authorization),
});
const peers = new Map<
  WebSocket,
  { id: string; last: number; times: number[]; ping: number; delay: number }
>();
server.on("connection", (ws, req) => {
  ws.on("error", () => ws.terminate());
  const id = req.headers["x-player-id"],
    n = req.headers["x-player-name"];
  if (
    typeof id !== "string" ||
    !id ||
    id.length > 128 ||
    typeof n !== "string" ||
    n.length > 512
  )
    return ws.close(4001, "Invalid identity");
  let name: string;
  try {
    name = decodeURIComponent(n).slice(0, 24);
  } catch {
    return ws.close(4001, "Invalid name");
  }
  if (band.seats.has(id) && !band.seats.get(id)?.until)
    return ws.close(4002, "Already playing in another tab");
  if (!band.add(id, name, performance.now()))
    return ws.close(4003, "Set in progress or stage full. Try again shortly.");
  const peer = {
    id,
    last: performance.now(),
    times: [] as number[],
    ping: 0,
    delay: 0,
  };
  peers.set(ws, peer);
  ws.on("message", (raw, binary) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    peer.times = peer.times.filter((t) => now - t < 1000);
    if (peer.times.push(now) > 16) return ws.close(4008, "Too many inputs");
    const c = !binary && parse(raw.toString());
    if (!c) return ws.close(4004, "Invalid input");
    peer.last = now;
    if (c.action === "ping") {
      if (peer.ping) peer.delay = Math.min(100, (now - peer.ping) / 2);
      peer.ping = 0;
      return;
    }
    band.input(id, c, now, peer.delay);
  });
  ws.on("close", () => {
    if (peers.delete(ws)) band.remove(id, performance.now());
  });
});
const timer = setInterval(() => {
  const now = performance.now();
  band.step(now);
  for (const [ws, p] of peers) {
    if (stalled(now - p.last, ws.bufferedAmount)) {
      ws.terminate();
      continue;
    }
    if (ws.readyState !== WebSocket.OPEN) continue;
    // A missed heartbeat snapshot must not permanently silence the probe.
    // Retry at most once per second while retaining the idle-close bound.
    const ping = now - p.last > 1000 && (!p.ping || now - p.ping >= 1000);
    if (ping) p.ping = now;
    ws.send(JSON.stringify({ ...band.frame(p.id, now), ping }));
  }
}, 60);
http.on("close", () => clearInterval(timer));
http.listen(
  Number(process.env.LOCAL_PORT || 9000),
  process.env.LOCAL_PORT ? "127.0.0.1" : "0.0.0.0",
);
