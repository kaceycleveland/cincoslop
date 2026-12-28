import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, request } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import { dot } from "./surface.ts";
const until = async (fn, ms = 15000) => {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const p = fn();
    if (p) return p;
    await delay(25);
  }
  throw Error("Timed out waiting for synthetic socket frame");
};
async function availablePort() {
  const s = createServer();
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const port = s.address().port;
  await new Promise((r) => s.close(r));
  return port;
}
function get(port, path, headers = {}, body) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        headers: {
          ...headers,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        method: body === undefined ? "GET" : "POST",
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () =>
          resolve({ status: res.statusCode, data, headers: res.headers }),
        );
      },
    );
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
function connect(url, headers) {
  const ws = new WebSocket(url, { headers }),
    c = { ws, latest: null, hello: null, closed: null, frames: 0, error: null };
  ws.on("error", (e) => {
    c.error = e;
  });
  ws.on("close", (code) => (c.closed = code));
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    if ("you" in m) c.hello = m;
    else {
      if (c.latest) assert.ok(m.tick > c.latest.tick);
      c.latest = m;
      c.frames++;
    }
  });
  return c;
}
const self = (c) =>
  c.latest?.players.find(
    (p) => p.seat === c.hello?.you && p.serial === c.hello?.serial,
  );
function send(c, dir) {
  const p = self(c);
  let x = 0,
    z = 0;
  if (p && dir) {
    x = dot(dir, p.pose.right);
    z = -dot(dir, p.pose.forward);
  }
  if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify({ x, z }));
}
test(
  "Real authenticated local rounds: corner tag, ten active seats, abort/rejoin, abuse guards",
  { timeout: 65000 },
  async (t) => {
    // Optional manual gateway run uses exclusively loopback, real local sessions
    // and the public entry/auth/socket paths; default CI exercises game server.
    const gatewayPort = process.env.SPIDER_GATEWAY_PORT
      ? Number(process.env.SPIDER_GATEWAY_PORT)
      : 0;
    const clients = [];
    let child, cleanupGateway, openFor, port, headersFor;
    t.after(async () => {
      for (const c of clients) c.ws.terminate();
      if (child) {
        child.kill();
        await once(child, "exit").catch(() => {});
      }
      if (cleanupGateway) await cleanupGateway();
    });
    if (gatewayPort) {
      assert.ok(
        Number.isInteger(gatewayPort) &&
          gatewayPort > 1024 &&
          gatewayPort < 65536,
      );
      port = gatewayPort;
      const api = "api.cinco.localhost:" + port,
        origin = "http://cinco.localhost:" + port,
        gameHost = "spider-tag.cinco.localhost:" + port;
      const login = async (admin = false) => {
        const r = await get(
          port,
          "/auth/login?game=spider-tag" + (admin ? "" : "&role=player"),
          { host: api },
        );
        assert.equal(r.status, 302);
        return r.headers["set-cookie"][0].split(";")[0];
      };
      const admin = await login(true),
        start = await get(
          port,
          "/api/servers/spider-tag/start",
          { host: api, origin, cookie: admin },
          {},
        );
      assert.equal(start.status, 200, start.data);
      cleanupGateway = () =>
        get(
          port,
          "/api/servers/spider-tag/stop",
          { host: api, origin, cookie: admin },
          {},
        );
      const dashboard = await get(port, "/api/dashboard", {
        host: api,
        origin,
        cookie: admin,
      });
      assert.equal(dashboard.status, 200);
      assert.ok(
        JSON.parse(dashboard.data).games.some(
          (g) => g.slug === "spider-tag" && g.running,
        ),
      );
      const html = await get(port, "/", { host: gameHost });
      assert.equal(html.status, 200);
      assert.match(html.data, /entry.js/);
      for (const name of ["app.js", "app.css"]) {
        const asset = await get(port, "/games/spider-tag/" + name, {
          host: gameHost,
        });
        assert.equal(asset.status, 200);
        assert.ok(asset.data.length > 100);
      }
      assert.equal(
        (
          await get(port, "/api/session", {
            host: api,
            origin: "http://" + gameHost,
          })
        ).status,
        401,
      );
      assert.equal(
        (
          await get(port, "/api/session", {
            host: api,
            origin: "http://" + gameHost,
            cookie: admin,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await get(port, "/api/session", {
            host: api,
            origin: "https://untrusted.invalid",
            cookie: admin,
          })
        ).status,
        403,
      );
      const cookies = new Map([["player0", admin]]);
      headersFor = async (user) => {
        if (!cookies.has(user)) cookies.set(user, await login());
        return {
          host: api,
          origin: "http://" + gameHost,
          cookie: cookies.get(user),
        };
      };
    } else {
      port = await availablePort();
      const key = "synthetic-test-key-not-a-credential";
      child = spawn(process.execPath, ["prototypes/spider-tag/server.ts"], {
        env: {
          PATH: process.env.PATH,
          ARENA_KEY: key,
          LOCAL_PORT: String(port),
        },
        stdio: ["ignore", "ignore", "inherit"],
      });
      const deadline = Date.now() + 5000;
      while (true) {
        try {
          if (
            (await get(port, "/health", { authorization: "Bearer " + key }))
              .status === 200
          )
            break;
        } catch {}
        if (Date.now() > deadline) throw Error("Game server did not start");
        await delay(50);
      }
      assert.equal((await get(port, "/health")).status, 403);
      headersFor = async (user) => ({
        authorization: "Bearer " + key,
        "x-player-id": user,
        "x-player-name": encodeURIComponent(user),
      });
    }
    const url = "ws://127.0.0.1:" + port + "/socket";
    const open = async (user) => {
      const c = connect(url, await headersFor(user));
      clients.push(c);
      return c;
    };
    const a = await open("player0");
    await until(() => a.hello && a.latest?.phase === "practice");
    const unauthorized = connect(url, {});
    clients.push(unauthorized);
    await until(() => unauthorized.closed || unauthorized.error);
    const duplicate = await open("player0");
    await until(() => duplicate.closed === 4002);
    const b = await open("player1");
    await until(() => b.hello);
    let timer = setInterval(() => {
      send(a);
      send(b);
    }, 40);
    t.after(() => clearInterval(timer));
    await until(
      () => a.latest?.phase === "playing" && b.latest?.phase === "playing",
      5000,
    );
    clearInterval(timer);
    let tagger = self(a).role === "tagger" ? a : b,
      runner = tagger === a ? b : a,
      taggerStage = 0,
      runnerStage = 0;
    const taggedFaces = new Set(),
      runnerFaces = new Set();
    let previous;
    timer = setInterval(() => {
      const x = self(tagger),
        y = self(runner);
      if (!x || !y) return;
      if (tagger.latest.phase !== "playing") {
        send(tagger);
        send(runner);
        return;
      }
      taggedFaces.add(x.pose.face);
      runnerFaces.add(y.pose.face);
      previous = { tagger: x.pose.face, runner: y.pose.face };
      if (taggerStage === 0) {
        if (x.pose.face === "south" && x.pose.position[1] >= 1.2)
          taggerStage = 1;
      }
      if (taggerStage === 1 && x.pose.face === "west") taggerStage = 2;
      send(
        tagger,
        taggerStage === 0
          ? x.pose.face === "floor"
            ? [0, 0, 1]
            : [0, 1, 0]
          : taggerStage === 1
            ? [-1, 0, 0]
            : [0, 0, -1],
      );
      if (
        runnerStage === 0 &&
        y.pose.face === "north" &&
        y.pose.position[1] >= 1.2
      )
        runnerStage = 1;
      if (runnerStage === 1 && y.pose.position[0] <= -6.65) runnerStage = 2;
      send(
        runner,
        runnerStage === 0
          ? y.pose.face === "floor"
            ? [0, 0, -1]
            : [0, 1, 0]
          : runnerStage === 1
            ? [-1, 0, 0]
            : null,
      );
    }, 40);
    try {
      await until(
        () => a.latest?.phase === "result" && b.latest?.phase === "result",
        12000,
      );
    } catch (e) {
      console.error(
        "Synthetic driver stalled",
        taggerStage,
        runnerStage,
        self(tagger)?.pose,
        self(runner)?.pose,
      );
      throw e;
    }
    assert.equal(a.latest.outcome, "taggers");
    assert.equal(b.latest.outcome, "taggers");
    assert.equal(self(tagger).tags, 1);
    assert.equal(self(runner).role, "tagger");
    assert.equal(self(tagger).pose.face, "west");
    assert.equal(self(runner).pose.face, "north");
    assert.ok(
      taggedFaces.has("floor") &&
        taggedFaces.has("south") &&
        taggedFaces.has("west"),
    );
    assert.ok(runnerFaces.has("floor") && runnerFaces.has("north"));
    assert.equal(previous.tagger, "west");
    assert.equal(previous.runner, "north");
    console.log(
      "Real socket corner conversion",
      self(tagger).pose,
      self(runner).pose,
      "shared outcome",
      a.latest.outcome,
    );
    const oldTagger = tagger.hello.you;
    await until(
      () =>
        a.latest?.phase === "playing" &&
        b.latest?.phase === "playing" &&
        a.latest.round >= 2,
      9000,
    );
    assert.notEqual(a.latest.startingTagger, oldTagger);
    assert.equal(a.latest.players.filter((p) => p.role === "tagger").length, 1);
    clearInterval(timer);
    timer = setInterval(() => {
      send(a);
      send(b);
      for (const c of clients) if (c.hello && c !== a && c !== b) send(c);
    }, 40);
    const extras = [];
    for (let i = 2; i < 10; i++) {
      const c = await open("player" + i);
      await until(() => c.hello);
      extras.push(c);
    }
    await until(() => a.latest.players.length === 10);
    assert.ok(
      a.latest.players.filter((p) => p.role === "spectator").length >= 8,
    );
    const extra = await open("eleven");
    await until(() => extra.closed === 4003);
    const bad = extras.pop();
    bad.ws.send('{"x":0,"z":0,"role":"tagger"}');
    await until(() => bad.closed === 4004);
    assert.ok(
      a.latest.players.every(
        (p) =>
          !Object.hasOwn(p, "id") &&
          !Object.hasOwn(p, "inputTick") &&
          !Object.hasOwn(p, "intent"),
      ),
    );
    console.log(
      "Real socket replay and 10-seat/duplicate/forgery guards passed",
    );
    // The second round began with two active players. Refill the vacated
    // eighth spectator slot, leave the sole active tagger, then reconnect.
    // All ten connected clients must be eligible in the next full round.
    await until(() => a.latest.players.length === 9);
    const refill = await open("player9");
    await until(
      () => refill.hello && self(refill) && a.latest.players.length === 10,
    );
    assert.notEqual(refill.hello.serial, bad.hello.serial);
    assert.equal(self(refill).role, "spectator");
    const departing = self(a).role === "tagger" ? a : b;
    const survivor = departing === a ? b : a;
    const departedUser = departing === a ? "player0" : "player1";
    const departedSerial = departing.hello.serial;
    departing.ws.close();
    await until(
      () =>
        survivor.latest?.phase === "result" &&
        survivor.latest.outcome === "aborted",
    );
    assert.ok(survivor.latest.players.every((p) => p.personal === null));
    const rejoined = await open(departedUser);
    await until(() => rejoined.hello && self(rejoined)?.role === "spectator");
    assert.notEqual(rejoined.hello.serial, departedSerial);
    assert.equal(self(rejoined).wins, 0);
    const connected = [survivor, ...extras, refill, rejoined];
    assert.equal(connected.length, 10);
    await until(
      () =>
        connected.every(
          (c) =>
            c.latest?.phase === "playing" &&
            c.latest.round >= 3 &&
            c.latest.players.length === 10,
        ),
      10000,
    );
    for (const c of connected) {
      assert.equal(
        c.latest.players.filter((p) => p.role === "tagger").length,
        1,
      );
      assert.equal(
        c.latest.players.filter((p) => p.role === "runner").length,
        9,
      );
      assert.ok(
        c.latest.players.every(
          (p) => p.tags === 0 && p.personal === null && p.convertedAt === -1,
        ),
      );
    }
    // Validate that every active seat is present, not just ten connected sockets.
    const roster = connected[0].latest.players.map((p) => [
      p.seat,
      p.serial,
      p.role,
    ]);
    assert.equal(new Set(roster.map((p) => p[1])).size, 10);
    assert.ok(
      connected.every(
        (c) =>
          JSON.stringify(
            c.latest.players.map((p) => [p.seat, p.serial, p.role]),
          ) === JSON.stringify(roster),
      ),
    );
    const badBinary = connected.find(
      (c) => self(c).role === "runner" && c !== survivor,
    );
    // Gateway deliberately forwards data.toString(), so a valid JSON binary
    // payload becomes a neutral text intent there. The internal socket rejects
    // binary directly; malformed binary is invalid on either boundary.
    if (gatewayPort) {
      const before = badBinary.latest.tick;
      badBinary.ws.send(Buffer.from('{"x":0,"z":0}'));
      await until(() => badBinary.latest.tick > before);
      assert.equal(badBinary.closed, null);
      badBinary.ws.send(Buffer.from('{"x":0,"z":0,"role":"tagger"}'));
    } else {
      badBinary.ws.send(Buffer.from('{"x":0,"z":0}'));
    }
    await until(() => badBinary.closed === 4004);
    assert.equal(survivor.latest.phase, "playing");
    await until(() => survivor.latest.players.length === 9);
    const badPayload = connected.find(
      (c) => c !== badBinary && c !== survivor && self(c).role === "runner",
    );
    badPayload.ws.send("x".repeat(513));
    await until(() => badPayload.closed !== null);
    await until(() => survivor.latest.players.length === 8);
    const flood = connected.find(
      (c) =>
        c !== badBinary &&
        c !== badPayload &&
        c !== survivor &&
        self(c).role === "runner",
    );
    for (let i = 0; i < 100; i++) flood.ws.send('{"x":0,"z":0}');
    await until(() => flood.closed !== null);
    await until(() => survivor.latest.players.length === 7);
    assert.equal(survivor.latest.phase, "playing");
    assert.ok(
      survivor.latest.players.every((p) => p.tags === 0 && p.personal === null),
    );
    console.log(
      "Ten active clients agreed on their fresh roster; abort/reconnect serial reset, binary/oversize/flood removed without scoring",
    );
  },
);
