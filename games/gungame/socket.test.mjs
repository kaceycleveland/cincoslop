import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, request } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";

async function until(fn, ms = 15000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const result = fn();
    if (result) return result;
    await delay(25);
  }
  throw Error("Timed out waiting for synthetic local socket frame");
}
async function port() {
  const s = createServer();
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}
function http(p, path, headers = {}, body) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port: p,
        path,
        headers: {
          ...headers,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        method: body === undefined ? "GET" : "POST",
      },
      (res) => {
        let data = "";
        res.on("data", (v) => (data += v));
        res.on("end", () =>
          resolve({ code: res.statusCode, data, headers: res.headers }),
        );
      },
    );
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
function client(url, headers) {
  const ws = new WebSocket(url, { headers }),
    c = { ws, hello: null, frame: null, closed: null, error: null };
  ws.on("error", (e) => (c.error = e));
  ws.on("close", (code) => (c.closed = code));
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    if ("you" in m) c.hello = m;
    else {
      if (c.frame) assert.ok(m.tick > c.frame.tick);
      c.frame = m;
    }
  });
  return c;
}
const self = (c) =>
  c.frame?.players.find(
    (p) => p.seat === c.hello?.you && p.serial === c.hello?.serial,
  );
function send(c, extra = {}) {
  const p = self(c);
  if (c.ws.readyState === WebSocket.OPEN && p)
    c.ws.send(
      JSON.stringify({
        moveX: 0,
        moveZ: 0,
        yaw: p.yaw,
        pitch: p.pitch,
        fire: false,
        round: c.frame.round,
        ...extra,
      }),
    );
}
test(
  "actual local sockets: identity, two-player elimination, respawn, late join/abort/reset, limits and malformed input",
  { timeout: 40000 },
  async (t) => {
    const clients = [];
    let child;
    let cleanup;
    let p;
    let headers;
    const optional = Number(process.env.GUNGAME_GATEWAY_PORT || 0);
    t.after(async () => {
      for (const c of clients) c.ws.terminate();
      if (cleanup) await cleanup();
      if (child && child.exitCode === null) {
        child.kill();
        await once(child, "exit").catch(() => {});
      }
    });
    if (optional) {
      // Only ephemeral fixture sessions in local gateway mode, never real account data.
      assert.ok(
        Number.isInteger(optional) && optional > 1024 && optional < 65536,
      );
      p = optional;
      const api = "api.cinco.localhost:" + p,
        origin = "http://cinco.localhost:" + p,
        game = "gungame.cinco.localhost:" + p;
      async function login(admin = false) {
        const r = await http(
          p,
          "/auth/login?game=gungame" + (admin ? "" : "&role=player"),
          { host: api },
        );
        assert.equal(r.code, 302);
        return r.headers["set-cookie"][0].split(";")[0];
      }
      const admin = await login(true),
        player = await login();
      assert.equal(
        (
          await http(
            p,
            "/api/servers/gungame/start",
            { host: api, origin, cookie: player },
            {},
          )
        ).code,
        403,
      );
      assert.equal(
        (
          await http(
            p,
            "/api/servers/gungame/start",
            { host: api, origin, cookie: admin },
            {},
          )
        ).code,
        200,
      );
      cleanup = () =>
        http(
          p,
          "/api/servers/gungame/stop",
          { host: api, origin, cookie: admin },
          {},
        );
      assert.ok(
        JSON.parse(
          (
            await http(p, "/api/dashboard", {
              host: api,
              origin,
              cookie: admin,
            })
          ).data,
        ).games.some((g) => g.slug === "gungame" && g.running),
      );
      for (const path of [
        "/",
        "/games/gungame/app.js",
        "/games/gungame/app.css",
      ])
        assert.equal((await http(p, path, { host: game })).code, 200);
      assert.equal(
        (await http(p, "/api/session", { host: api, origin: "http://" + game }))
          .code,
        401,
      );
      assert.equal(
        (
          await http(p, "/api/session", {
            host: api,
            origin: "http://" + game,
            cookie: admin,
          })
        ).code,
        200,
      );
      const saved = [admin, player];
      headers = async (n) => ({
        host: api,
        origin: "http://" + game,
        cookie: saved[n] ?? (saved[n] = await login()),
      });
    } else {
      p = await port();
      const fixture = "synthetic-gungame-test-only";
      child = spawn(
        process.execPath,
        [new URL("./server.ts", import.meta.url).pathname],
        {
          env: { ...process.env, ARENA_KEY: fixture, LOCAL_PORT: String(p) },
          stdio: ["ignore", "pipe", "inherit"],
        },
      );

      const start = Date.now();
      for (;;) {
        try {
          if (
            (await http(p, "/health", { authorization: "Bearer " + fixture }))
              .code === 200
          )
            break;
        } catch {}
        if (Date.now() - start > 8000) throw Error("game not ready");
        await delay(30);
      }
      assert.equal((await http(p, "/health")).code, 403);
      headers = async (n) => ({
        authorization: "Bearer " + fixture,
        "x-player-id": "synthetic-" + n,
        "x-player-name": "P" + n,
      });
    }
    const url = "ws://127.0.0.1:" + p + "/socket";
    async function add(n) {
      const c = client(url, await headers(n));
      clients.push(c);
      return c;
    }
    const a = await add(0);
    await until(() => a.frame?.phase === "practice");
    const b = await add(1);
    await until(
      () => a.frame?.phase === "playing" && b.frame?.phase === "playing",
    );
    assert.notEqual(a.hello.serial, b.hello.serial);
    const dup = await add(0);
    await until(() => dup.closed);
    assert.equal(dup.closed, 4002);
    const first = self(a),
      other = self(b);
    const yaw = Math.atan2(other.x - first.x, -(other.z - first.z)),
      pitch = Math.atan2(
        -0.4,
        Math.hypot(other.x - first.x, other.z - first.z),
      );
    const start = Date.now();
    while (self(a).rung === 0 && Date.now() - start < 8000) {
      send(a, { yaw, pitch, fire: true });
      send(b);
      await delay(60);
    }
    assert.equal(self(a).rung, 1);
    send(a);
    send(b);
    assert.ok(
      a.frame.events.some(
        (e) => e.kind === "elimination" && e.serial === a.hello.serial,
      ),
    );
    await until(() => self(b)?.alive);
    assert.equal(self(b).rung, 0);
    await until(
      () =>
        b.frame.players.find((q) => q.serial === a.hello.serial)?.rung === 1,
    );
    const spec = await add(2);
    await until(() => self(spec));
    assert.equal(self(spec).active, false);
    // A departed active participant must not award a win, even with waiting seat.
    const prevRound = a.frame.round;
    b.ws.close();
    await until(() => a.frame?.winner?.includes("aborted"));
    assert.equal(self(a).wins, 0);
    await until(
      () =>
        a.frame?.round !== prevRound &&
        a.frame?.phase === "countdown" &&
        self(spec)?.active,
      10000,
    );
    assert.equal(self(a).rung, 0);
    await until(() => a.frame?.phase === "playing");
    const rejoined = await add(1);
    await until(() => self(rejoined));
    assert.notEqual(rejoined.hello.serial, b.hello.serial);
    assert.equal(self(rejoined).active, false);
    assert.equal(self(rejoined).rung, 0);
    send(rejoined, { fire: true, moveZ: 1, round: prevRound });
    await delay(100);
    assert.equal(self(rejoined).rung, 0);
    const others = [];
    for (let i = 3; i < 10; i++) {
      const c = await add(i);
      others.push(c);
      await until(() => c.hello);
    }
    await until(() => a.frame.players.length === 10);
    const full = await add(10);
    await until(() => full.closed);
    assert.equal(full.closed, 4003);
    const bad = others[0];
    bad.ws.send(
      JSON.stringify({
        moveX: 0,
        moveZ: 0,
        yaw: 0,
        pitch: 0,
        fire: false,
        round: a.frame.round,
        position: { x: 0 },
      }),
    );
    await until(() => bad.closed);
    assert.equal(bad.closed, 4004);
    await until(() => a.frame.players.length === 9);
    const flood = await add(10);
    await until(() => self(flood));
    for (let j = 0; j < 65; j++) send(flood);
    await until(() => flood.closed);
    assert.equal(flood.closed, 4008);
    await until(() => a.frame.players.length === 9);
    console.log(
      optional
        ? "Authenticated local gateway path verified (synthetic clients)."
        : "Private game server verified (synthetic clients).",
    );
  },
);
