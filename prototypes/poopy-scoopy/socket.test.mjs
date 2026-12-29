import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, request } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
async function until(fn, ms = 5000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    const r = fn();
    if (r) return r;
    await delay(20);
  }
  throw Error("local server wait timeout");
}
async function unusedPort() {
  const s = createServer();
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}
const fixtureKey = "local-poopy-synthetic-fixture-only";
function req(port, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const r = request({ hostname: "127.0.0.1", port, path, headers }, (res) => {
      let body = "";
      res.on("data", (x) => (body += x));
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    r.on("error", reject);
    r.end();
  });
}
function open(port, id, key = fixtureKey) {
  const ws = new WebSocket("ws://127.0.0.1:" + port + "/socket", {
    headers: {
      authorization: "Bearer " + key,
      "x-player-id": id,
      "x-player-name": encodeURIComponent("Fixture " + id),
    },
  });
  const c = { ws, hello: null, frame: null, closed: null, error: null };
  ws.on("error", (e) => (c.error = e));
  ws.on("close", (code) => (c.closed = code));
  ws.on("message", (raw) => {
    const d = JSON.parse(raw);
    if ("you" in d) c.hello = d;
    else {
      if (c.frame) assert.ok(d.tick > c.frame.tick);
      c.frame = d;
    }
  });
  return c;
}
const me = (c) => c.frame?.players.find((p) => p.serial === c.hello?.serial);
const send = (c, extra = {}) => {
  if (c.ws.readyState === WebSocket.OPEN)
    c.ws.send(JSON.stringify({ x: 0, z: 0, action: false, ...extra }));
};
test(
  "actual server sockets: gateway identity, reserved seats, cap, malformed/flood and cleanup",
  { timeout: 20000 },
  async (t) => {
    const port = await unusedPort(),
      clients = [];
    const child = spawn(
      process.execPath,
      ["prototypes/poopy-scoopy/server.ts"],
      {
        env: {
          ...process.env,
          ARENA_KEY: fixtureKey,
          LOCAL_PORT: String(port),
        },
        stdio: "ignore",
      },
    );
    t.after(async () => {
      for (const c of clients) c.ws.terminate();
      if (child.exitCode === null) {
        child.kill();
        await once(child, "exit");
      }
    });
    for (let i = 0; i < 100; i++) {
      try {
        if (
          (
            await req(port, "/health", {
              authorization: "Bearer " + fixtureKey,
            })
          ).status === 200
        )
          break;
      } catch {}
      await delay(30);
    }
    assert.equal((await req(port, "/health")).status, 403);
    const unauthorized = open(port, "unknown", "wrong");
    clients.push(unauthorized);
    await until(() => unauthorized.error);
    assert.match(String(unauthorized.error), /401/);
    const a = open(port, "id-with-leading-zeros-0001");
    clients.push(a);
    await until(() => a.hello);
    const b = open(port, "id-2");
    clients.push(b);
    await until(() => a.frame?.phase === "play" && b.frame?.phase === "play");
    assert.equal(me(a).role, "dog");
    assert.equal(me(b).role, "scooper");
    const duplicate = open(port, "id-2");
    clients.push(duplicate);
    assert.equal(await until(() => duplicate.closed), 4002);
    const serial = a.hello.serial;
    a.ws.close();
    await until(() =>
      b.frame.players.find((p) => p.serial === serial && !p.connected),
    );
    const rejoin = open(port, "id-with-leading-zeros-0001");
    clients.push(rejoin);
    await until(() => rejoin.hello && rejoin.frame);
    assert.equal(rejoin.hello.serial, serial);
    const watches = [];
    for (let i = 0; i < 8; i++) {
      const w = open(port, "watch-" + i);
      clients.push(w);
      watches.push(w);
      await until(() => w.hello && w.frame);
      assert.equal(me(w).role, "watch");
    }
    const eleventh = open(port, "extra");
    clients.push(eleventh);
    assert.equal(await until(() => eleventh.closed), 4003);
    const watch = watches[0],
      prior = [me(watch).x, me(watch).z];
    send(watch, { x: 1, action: true });
    await delay(200);
    assert.deepEqual([me(watch).x, me(watch).z], prior);
    send(watches[1], { score: 999 });
    assert.equal(await until(() => watches[1].closed), 4004);
    watches[2].ws.send(Buffer.from("binary"));
    assert.equal(await until(() => watches[2].closed), 4004);
    for (let i = 0; i < 61; i++) send(watches[3]);
    assert.equal(await until(() => watches[3].closed), 4008);
    assert.ok(
      rejoin.frame.players.every((p) => !("id" in p) && !("fake" in p)),
    );
    assert.ok(rejoin.frame.own);
    for (const c of clients) c.ws.terminate();
    await until(() => true);
    await delay(150);
    assert.equal(
      JSON.parse(
        (await req(port, "/health", { authorization: "Bearer " + fixtureKey }))
          .body,
      ).players,
      0,
    );
  },
);
