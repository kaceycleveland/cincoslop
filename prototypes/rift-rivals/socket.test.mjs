import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { WebSocket } from "ws";
import { empty } from "./protocol.ts";

async function wait(predicate) {
  for (let i = 0; i < 250; i++) {
    if (await predicate()) return;
    await sleep(20);
  }
  assert.fail("Arena did not reach expected state");
}
test(
  "direct local arena • admission, capacity, stale input, framing, reconnect and cleanup",
  { timeout: 40000 },
  async (t) => {
    const listener = createServer().listen(0, "127.0.0.1");
    await once(listener, "listening");
    const port = listener.address().port;
    await new Promise((r) => listener.close(r));
    const fixture = "rift-local-fixture";
    const child = spawn(
      process.execPath,
      ["prototypes/rift-rivals/server.ts"],
      {
        env: { LOCAL_PORT: String(port), ARENA_KEY: fixture },
        stdio: ["ignore", "ignore", "inherit"],
      },
    );
    const clients = [];
    t.after(async () => {
      for (const c of clients) c.ws.terminate();
      if (child.exitCode === null && child.signalCode === null) {
        const done = once(child, "exit");
        child.kill();
        await done;
      }
    });
    const url = "127.0.0.1:" + port,
      authorization = "Bearer " + fixture;
    const health = () =>
      fetch("http://" + url + "/health", { headers: { authorization } });
    await wait(async () => {
      try {
        return (await health()).ok;
      } catch {
        return false;
      }
    });
    assert.equal((await fetch("http://" + url + "/health")).status, 403);
    function open(id, key = authorization) {
      const ws = new WebSocket("ws://" + url + "/socket", {
        headers: {
          authorization: key,
          "x-player-id": id,
          "x-player-name": "Player",
        },
      });
      const c = { ws, send: (action) => ws.send(JSON.stringify(action)) };
      clients.push(c);
      ws.on("error", () => {});
      ws.on("message", (raw) => (c.frame = JSON.parse(String(raw))));
      ws.on("close", (code) => (c.code = code));
      return c;
    }
    const denied = open("guest", "invalid");
    await wait(() => denied.code);
    assert(!denied.frame);
    const a = open("a");
    await wait(() => a.frame);
    const dup = open("a");
    await wait(() => dup.code);
    assert.equal(dup.code, 4002);
    const b = open("b");
    await wait(() => b.frame && a.frame.seats.length === 2);
    for (const c of [a, b])
      c.send({ type: "ready", value: true, epoch: c.frame.epoch, seq: 1 });
    await wait(() => a.frame.phase === "countdown");
    const c = open("c"),
      d = open("d");
    await wait(() => c.frame && d.frame && a.frame.seats.length === 4);
    assert.equal(
      c.frame.seats.find((s) => s.seat === c.frame.me).active,
      false,
    );
    const extra = Array.from({ length: 7 }, (_, i) => open("extra" + i));
    await wait(() => extra.every((e) => e.code));
    for (const e of extra) {
      assert.equal(e.code, 4003);
      assert(!e.frame);
    }
    assert.equal((await (await health()).json()).players, 4);
    await wait(() => a.frame.phase === "fight");
    a.send({ ...empty(), epoch: a.frame.epoch, seq: 2, move: { x: 1, z: 0 } });
    await wait(() => a.frame.bodies[0].pos.x > -8);
    a.send({ ...empty(), epoch: a.frame.epoch, seq: 2, press: "dodge" });
    a.send({ ...empty(), epoch: a.frame.epoch - 1, seq: 3, press: "dodge" });
    await wait(() => a.frame.t > 10);
    assert.equal(a.frame.bodies[0].cd.dodge, 0);
    const aSeat = a.frame.me;
    a.ws.close();
    await wait(() => b.frame.seats[0].away > 0);
    const resumed = open("a");
    await wait(() => resumed.frame);
    assert.equal(resumed.frame.me, aSeat);
    assert.equal(resumed.frame.phase, "fight");
    c.send({ ...empty(), hp: 100 });
    d.ws.send(Buffer.from(JSON.stringify(empty())));
    await wait(() => c.code && d.code);
    assert.equal(c.code, 4004);
    assert.equal(d.code, 4004);
    await wait(() => resumed.frame.seats.length === 2);
    const flood = open("e"),
      large = open("f");
    await wait(() => flood.frame && large.frame);
    for (let i = 0; i < 20; i++) flood.send({ ...empty(), seq: i });
    large.ws.send("x".repeat(513));
    await wait(() => flood.code && large.code);
    assert.equal(flood.code, 4008);
    assert.equal(large.code, 1009);

    // Approach using normal input, then close the losing socket during
    // the last attack cooldown. Exact tick ordering is covered in match.test.
    const fightEpoch = resumed.frame.epoch;
    let seq = 0;
    const stream = setInterval(() => {
      const actor = resumed.frame.bodies[0];
      if (resumed.frame.phase !== "fight") return;
      const close = actor.pos.x >= 6.5;
      resumed.send({
        ...empty(),
        epoch: fightEpoch,
        seq: ++seq,
        move: { x: close ? 0 : 1, z: 0 },
        basic: close,
      });
    }, 80);
    t.after(() => clearInterval(stream));
    await wait(() => resumed.frame.bodies[1].hp < 12500);
    const deadline = Date.now() + 11000;
    while (resumed.frame.bodies[1].hp > 1200 && Date.now() < deadline)
      await sleep(20);
    assert.equal(resumed.frame.bodies[1].hp, 500);
    const lethal = resumed.frame.bodies[0].cd.basic;
    await wait(() => resumed.frame.t >= lethal - 4);
    b.ws.close();
    await wait(() => resumed.frame.seats[1].away > 0);
    await wait(() => resumed.frame.phase === "draft");
    clearInterval(stream);
    assert.equal(resumed.frame.t, lethal);
    assert.equal(resumed.frame.bodies[1].hp, 0);
    assert.deepEqual(resumed.frame.wins, [1, 0]);
    const returned = open("b");
    await wait(() => returned.frame);
    assert.equal(returned.frame.me, b.frame.me);
    assert.equal(returned.frame.epoch, resumed.frame.epoch);
    assert.equal(returned.frame.offer.length, 3);
    returned.send({ ...empty(), epoch: fightEpoch, seq: 1, basic: true });
    for (const client of [returned, resumed])
      client.send({
        type: "pick",
        epoch: client.frame.epoch,
        seq: ++seq,
        card: client.frame.offer[0],
      });
    await wait(() => returned.frame.phase === "countdown");
    assert.equal(returned.frame.round, 2);
    assert.deepEqual(returned.frame.wins, [1, 0]);
    assert.equal(returned.frame.bodies[1].cd.basic, 0);
    console.log(
      "disconnect across KO at tick",
      lethal,
      "rejoined draft and carried one score",
    );
  },
);
