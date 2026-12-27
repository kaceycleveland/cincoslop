import { createServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { type Player, type Rules, type Frame } from "./model.ts";

export function serve(max: number, rules: Rules) {
  const key = process.env.ARENA_KEY;
  if (!key) throw Error("No game key");
  const peers = new Map<
    WebSocket,
    { p: Player; dx: number; dz: number; action: boolean; last: number }
  >();
  const authorized = (auth?: string) => auth === "Bearer " + key;
  const http = createServer((req, res) => {
    if (req.url !== "/health" || !authorized(req.headers.authorization)) {
      res.writeHead(403).end();
      return;
    }
    res.end(JSON.stringify({ players: peers.size }));
  });
  const wss = new WebSocketServer({
    server: http,
    path: "/socket",
    maxPayload: 512,
    verifyClient: ({ req }: { req: import("node:http").IncomingMessage }) =>
      authorized(req.headers.authorization),
  });
  let phase: Frame["phase"] = "practice",
    time = 0,
    winner = "",
    floor = rules.reset();
  function reset() {
    floor = rules.reset();
    let i = 0;
    for (const { p } of peers.values()) {
      const angle = (i++ * 2 * Math.PI) / peers.size;
      Object.assign(p, {
        x: Math.sin(angle) * 5,
        z: Math.cos(angle) * 5,
        vx: 0,
        vz: 0,
        alive: true,
        power: 0,
        cool: 0,
      });
    }
  }
  wss.on("connection", (ws, req) => {
    ws.on("error", () => ws.terminate());
    const id = String(req.headers["x-player-id"]);
    if ([...peers.values()].some((v) => v.p.id === id))
      return ws.close(4002, "Already playing in another tab");
    if (peers.size >= max) return ws.close(4003, "Lobby full");
    const color = Array.from({ length: 10 }, (_, i) => i).find(
      (i) => ![...peers.values()].some((v) => v.p.color === i),
    )!;
    const name = decodeURIComponent(String(req.headers["x-player-name"])).slice(
      0,
      24,
    );
    const p: Player = {
      id,
      name,
      color,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      alive: phase === "practice",
      cool: 0,
      power: 0,
      wins: 0,
    };
    const peer = { p, dx: 0, dz: 0, action: false, last: Date.now() };
    peers.set(ws, peer);
    ws.send(JSON.stringify({ you: color }));
    ws.on("message", (raw) => {
      try {
        const { x, z, action } = JSON.parse(raw.toString());
        if (
          !Number.isFinite(x) ||
          !Number.isFinite(z) ||
          Math.abs(x) > 1 ||
          Math.abs(z) > 1
        )
          return;
        peer.last = Date.now();
        const length = Math.max(1, Math.hypot(x, z));
        peer.dx = x / length;
        peer.dz = z / length;
        peer.action = action === true;
      } catch {
        ws.close(4004, "Bad input");
      }
    });
    ws.on("close", () => peers.delete(ws));
  });
  const dt = 1 / 30;
  function tick() {
    const players = [...peers.values()].map((v) => v.p);
    if (players.length < 2 && phase !== "practice") {
      phase = "practice";
      reset();
      time = 0;
    }
    if (!players.length) {
      time = 0;
      floor = rules.reset();
      return;
    }
    time += dt;
    if (phase === "practice" && players.length >= 2) {
      phase = "countdown";
      time = 0;
      reset();
    }
    if (phase === "result" && time > 4) {
      phase = "countdown";
      time = 0;
      reset();
    }
    if (phase === "countdown" && time >= 3) {
      phase = "playing";
      time = 0;
      reset();
    }
    if (phase === "playing" || phase === "practice") {
      for (const peer of peers.values()) {
        const { p, dx, dz, action, last } = peer;
        if (!p.alive) continue;
        if (Date.now() - last > 1000) {
          peer.dx = 0;
          peer.dz = 0;
          peer.action = false;
        }
        p.cool = Math.max(0, p.cool - dt);
        p.power = Math.max(0, p.power - dt);
        if (action && p.cool === 0 && (dx || dz)) {
          p.power = rules.dash;
          p.cool = 2;
          p.vx = dx * 13;
          p.vz = dz * 13;
        }
        if (!p.power) {
          p.vx += (dx * 5.6 - p.vx) * 0.16;
          p.vz += (dz * 5.6 - p.vz) * 0.16;
        }
        p.x += p.vx * dt;
        p.z += p.vz * dt;
      }
      rules.step(floor, players, phase === "practice" ? 0 : time, dt);
      const alive = players.filter((p) => p.alive);
      if (phase === "practice" && !alive.length) reset();
      if (phase === "playing" && (alive.length <= 1 || time >= 60)) {
        winner = "Draw";
        if (alive.length === 1) {
          alive[0].wins++;
          winner = alive[0].name + " wins!";
        }
        phase = "result";
        time = 0;
      }
    }
    const frame = JSON.stringify({
      ...floor,
      players: players.map((p) => ({ ...p, id: "" })),
      phase,
      time,
      winner,
    });
    for (const [ws, peer] of peers) {
      if (Date.now() - peer.last > 30000) ws.terminate();
      else if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 64000)
        ws.send(frame);
    }
  }
  setInterval(tick, 1000 / 30);
  http.listen(
    Number(process.env.LOCAL_PORT || 9000),
    process.env.LOCAL_PORT ? "127.0.0.1" : "0.0.0.0",
  );
}
