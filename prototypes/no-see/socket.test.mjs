import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";

const fixtureKey = "local-no-see-test-fixture";
async function until(fn, label, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const result = fn();
    if (result) return result;
    await delay(20);
  }
  throw Error("Timeout: " + label);
}

// Direct arena test only. The existing gateway normalizes WebSocket messages
// to text before forwarding; it cannot convey the browser's binary opcode.
test(
  "direct arena accepts text calls but rejects the identical JSON as binary",
  { timeout: 20000 },
  async (t) => {
    const listener = createServer();
    listener.listen(0, "127.0.0.1");
    await once(listener, "listening");
    const port = listener.address().port;
    await new Promise((resolve) => listener.close(resolve));
    const child = spawn(process.execPath, ["prototypes/no-see/server.ts"], {
      env: { ...process.env, ARENA_KEY: fixtureKey, LOCAL_PORT: String(port) },
      stdio: "ignore",
    });
    const clients = [];
    t.after(async () => {
      for (const { ws } of clients) ws.terminate();
      if (child.exitCode === null && child.signalCode === null) {
        child.kill();
        await once(child, "exit");
      }
    });
    let healthy = false;
    for (let i = 0; i < 100 && !healthy; i++) {
      try {
        healthy = (
          await fetch(`http://127.0.0.1:${port}/health`, {
            headers: { authorization: `Bearer ${fixtureKey}` },
            signal: AbortSignal.timeout(500),
          })
        ).ok;
      } catch {}
      if (!healthy) await delay(30);
    }
    assert(healthy, "local arena started");
    function connect(id) {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/socket`, {
        headers: {
          authorization: `Bearer ${fixtureKey}`,
          "x-player-id": id,
          "x-player-name": id,
        },
      });
      const client = {
        ws,
        frame: null,
        history: [],
        closed: null,
        error: null,
      };
      clients.push(client);
      ws.on("message", (raw) => {
        client.frame = JSON.parse(raw.toString());
        client.history.push(client.frame);
      });
      ws.on("close", (code) => (client.closed = code));
      ws.on("error", (error) => (client.error = error));
      return client;
    }
    const a = connect("Fixture-driver");
    await until(() => a.frame, "driver frame");
    const b = connect("Fixture-passenger");
    await until(() => a.frame.seats.length === 2 && b.frame, "two seats");
    assert(a.frame.driving && !b.frame.driving);
    function send(c, action) {
      c.ws.send(JSON.stringify({ epoch: c.frame.epoch, ...action }));
    }
    for (const c of [a, b]) send(c, { type: "ready" });
    const ping = setInterval(() => {
      for (const c of [a, b])
        if (c.ws.readyState === WebSocket.OPEN) send(c, { type: "ping" });
    }, 200);
    t.after(() => clearInterval(ping));
    await until(
      () => a.frame.phase === "run" && b.frame.phase === "run",
      "leg starts",
    );
    await t.test(
      "reject duplicate tabs and late joins through the eleventh client",
      async () => {
        const duplicate = connect("Fixture-driver");
        const extras = Array.from({ length: 9 }, (_, i) =>
          connect("late-" + i),
        );
        await until(
          () => duplicate.closed && extras.every((c) => c.closed),
          "rejected joins",
        );
        assert.equal(duplicate.closed, 4002);
        for (const c of extras) {
          assert.equal(c.closed, 4003);
          assert.equal(c.frame, null);
        }
        assert.equal(a.frame.seats.length, 2);
        assert.equal(b.frame.seats.length, 2);
      },
    );
    const left = JSON.stringify({
      epoch: b.frame.epoch,
      type: "call",
      code: "left",
    });
    b.ws.send(left);
    await until(() => a.frame.preview === "left", "valid text stage received");
    send(b, { type: "call", code: "brake" });
    await until(
      () => a.frame.active === "brake" && !a.frame.preview,
      "stage cleared",
    );
    const after = a.history.length;
    // Same UTF-8 bytes and current valid command, only transport opcode differs.
    b.ws.send(Buffer.from(left, "utf8"));
    assert.equal(await until(() => b.closed, "binary rejected"), 4004);
    await until(() => a.frame.phase === "paused", "reserved seat pauses round");
    assert(a.history.slice(after).every((f) => f.preview !== "left"));
    assert.equal(a.frame.road, null);
    assert.equal(a.frame.preview, "");
    assert.equal(a.frame.active, "");
    assert.equal(a.frame.pedal, 0);
    assert.equal(a.error, null);
    await t.test(
      "reserve the dropped seat, reject stale input and enforce the message budget",
      async () => {
        const outsider = connect("other");
        assert.equal(await until(() => outsider.closed, "reserved"), 4003);
        const back = connect("Fixture-passenger");
        await until(
          () => back.frame && back.frame.phase === "resume",
          "passenger rejoined",
        );
        assert(!back.frame.driving);
        const oldEpoch = b.frame.epoch;
        await until(
          () => back.frame.phase === "run" && a.frame.phase === "run",
          "resume completes",
        );
        assert.notEqual(back.frame.epoch, oldEpoch);
        back.ws.send(left);
        send(back, { type: "drive", pedal: 1, turn: 1 });
        send(back, { type: "call", code: "right" });
        await until(() => a.frame.preview === "right", "fresh call");
        assert.equal(a.frame.speed, 0);
        assert.equal(a.frame.road, null);
        assert(a.history.slice(after).every((f) => f.preview !== "left"));
        for (let i = 0; i < 61; i++) send(back, { type: "ping" });
        assert.equal(await until(() => back.closed, "rate limit"), 4008);
        await until(
          () => a.frame.phase === "paused",
          "pause after excessive input",
        );
        assert.equal(a.frame.preview, "");
      },
    );
  },
);
