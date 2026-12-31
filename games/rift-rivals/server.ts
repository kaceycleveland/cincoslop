import { createServer, type IncomingMessage } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { Limits, parse } from "./protocol.ts";
import { Match } from "./match.ts";
const key = process.env.ARENA_KEY;
if (!key) throw Error("Missing arena key");
const auth = (req: IncomingMessage) =>
  req.headers.authorization === "Bearer " + key;
const match = new Match();
const http = createServer((req, res) => {
  if (req.method !== "GET" || req.url !== "/health" || !auth(req)) {
    res.writeHead(403).end();
    return;
  }
  res
    .writeHead(200, { "content-type": "application/json" })
    .end(JSON.stringify({ players: match.seats.length }));
});
const wss = new WebSocketServer({
  server: http,
  path: "/socket",
  maxPayload: 512,
  perMessageDeflate: false,
  verifyClient: ({ req }: { req: IncomingMessage }) => auth(req),
});
const peers = new Map<
  WebSocket,
  { seat: Match["seats"][number]; pong: number }
>();
wss.on("connection", (ws, req) => {
  ws.on("error", () => ws.terminate());
  const id = req.headers["x-player-id"],
    encoded = req.headers["x-player-name"];
  if (
    typeof id !== "string" ||
    !id ||
    id.length > 128 ||
    typeof encoded !== "string" ||
    encoded.length > 512
  )
    return ws.close(4001, "Invalid identity");
  let name: string;
  try {
    name = decodeURIComponent(encoded).slice(0, 24);
  } catch {
    return ws.close(4001, "Invalid name");
  }
  if (match.seats.some((p) => p.id === id && !p.until))
    return ws.close(4002, "Already playing in another tab");
  const seat = match.join(id, name || "Player");
  if (!seat) return ws.close(4003, "Arena full");
  const peer = { seat, pong: match.now };
  const limits = new Limits();
  let seq = -1;
  peers.set(ws, peer);
  ws.on("pong", () => (peer.pong = match.now));
  ws.on("close", () => {
    if (peers.delete(ws)) match.disconnect(seat);
  });
  ws.on("message", (data, binary) => {
    if (!peers.has(ws) || ws.readyState !== WebSocket.OPEN) return;
    const a = binary ? undefined : parse(data.toString());
    if (!a) return ws.close(4004, "Invalid action");
    if (!limits.accept(a.type === "input", performance.now()))
      return ws.close(4008, "Too many inputs");
    if (a.seq <= seq) return;
    seq = a.seq;
    match.act(seat, a);
  });
  ws.send(JSON.stringify(match.frame(seat)));
});
const timer = setInterval(() => {
  match.step();
  for (const [ws, peer] of peers) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (match.now - peer.pong > 120 || ws.bufferedAmount > 64000) {
      ws.terminate();
      continue;
    }
    if (match.now % 40 === 0) ws.ping();
    ws.send(JSON.stringify(match.frame(peer.seat)));
  }
}, 50);
function stop() {
  clearInterval(timer);
  for (const ws of wss.clients) ws.terminate();
  wss.close();
  http.close();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
http.listen(
  Number(process.env.LOCAL_PORT || 9000),
  process.env.LOCAL_PORT ? "127.0.0.1" : "0.0.0.0",
);
