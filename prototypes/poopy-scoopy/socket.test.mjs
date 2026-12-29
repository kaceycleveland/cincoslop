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
    send(a);
    await delay(80);
    send(a, { action: true });
    const planted = await until(() =>
      b.frame.players.find((p) => p.serial === serial && p.squat !== null),
    );
    const start = planted.squat;
    a.ws.close();
    await until(() => a.closed);
    await new Promise((resolve) =>
      a.ws.send(JSON.stringify({ x: 1, z: 0, action: false }), (err) => {
        assert.ok(err);
        resolve();
      }),
    );
    await until(() =>
      b.frame.players.find((p) => p.serial === serial && !p.connected),
    );
    const rejoin = open(port, "id-with-leading-zeros-0001");
    clients.push(rejoin);
    await until(() => rejoin.hello && rejoin.frame);
    assert.equal(rejoin.hello.serial, serial);
    assert.equal(rejoin.frame.own.fake, true);
    assert.equal(rejoin.frame.own.armed, false);
    send(rejoin, { action: true });
    await delay(70);
    send(rejoin);
    await until(() => rejoin.frame.own.armed);
    assert.equal(rejoin.frame.own.fake, true);
    assert.ok(
      !rejoin.frame.events.some(
        (e) => e.kind === "fake" && e.seat === rejoin.hello.you,
      ),
    );
    // The same committed squat remains until its normal drop; no automatic dash.
    const dog = me(rejoin);
    if (dog.squat !== null) {
      assert.equal(dog.squat, start);
      assert.equal(dog.x, planted.x);
      assert.equal(dog.z, planted.z);
    }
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
test(
  "actual socket result winner seats survive departure and a third identity",
  { timeout: 35000 },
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
    const a = open(port, "result-a");
    clients.push(a);
    await until(() => a.hello);
    const b = open(port, "result-b");
    clients.push(b);
    await until(() => b.hello && a.frame?.phase === "play");
    for (let w = 0; w < 6; w++) {
      await until(
        () =>
          a.frame?.phase === "play" &&
          a.frame.whistle === w &&
          b.frame?.phase === "play" &&
          b.frame.whistle === w,
      );
      const d = me(a).role === "dog" ? a : b;
      send(a);
      send(b);
      await until(() => d.frame.own.armed);
      send(d, { action: true });
      await until(() => me(d).squat !== null);
      const hold = setInterval(() => {
        send(d, { action: true });
      }, 70);
      try {
        await until(() => me(d).done || d.frame.phase !== "play");
      } finally {
        clearInterval(hold);
      }
      send(d);
      await until(() => a.frame.phase !== "play");
    }
    await until(() => a.frame.phase === "result" && b.frame.phase === "result");
    const names = (c) =>
      c.frame.players
        .filter((p) => c.frame.winners.includes(p.seat))
        .map((p) => [p.seat, p.serial, p.name, p.score]);
    const frozen = names(b);
    assert.equal(frozen.length, 2);
    assert.ok(frozen.every((p) => p[3] === 3));
    assert.deepEqual(names(a), frozen);
    const seat = a.hello.you,
      serial = a.hello.serial;
    a.ws.close();
    await until(() =>
      b.frame.players.some((p) => p.serial === serial && !p.connected),
    );
    const third = open(port, "result-newcomer");
    clients.push(third);
    await until(() => third.hello && third.frame?.phase === "result");
    assert.notEqual(third.hello.you, seat);
    assert.equal(me(third).role, "watch");
    assert.equal(me(third).score, 0);
    assert.deepEqual(names(third), frozen);
    const back = open(port, "result-a");
    clients.push(back);
    await until(() => back.hello && back.frame?.phase === "result");
    assert.equal(back.hello.serial, serial);
    assert.deepEqual(names(back), frozen);
    assert.deepEqual(names(b), frozen);
  },
);
