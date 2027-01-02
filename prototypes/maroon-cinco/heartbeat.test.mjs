import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { WebSocket } from "ws";

async function wait(predicate, message, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await predicate()) return;
    await sleep(20);
  }
  assert.fail(message);
}

test(
  "a missed heartbeat snapshot retries without ending a consenting take",
  { timeout: 15000 },
  async (t) => {
    const listener = createServer().listen(0, "127.0.0.1");
    await once(listener, "listening");
    const port = listener.address().port;
    await new Promise((resolve) => listener.close(resolve));
    const key = "synthetic-maroon-heartbeat";
    const child = spawn(
      process.execPath,
      ["prototypes/maroon-cinco/server.ts"],
      {
        env: { LOCAL_PORT: String(port), ARENA_KEY: key },
        stdio: ["ignore", "ignore", "inherit"],
      },
    );
    const clients = [];
    t.after(async () => {
      for (const c of clients) c.ws.terminate();
      if (child.exitCode === null && child.signalCode === null) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
    });
    const authorization = "Bearer " + key;
    await wait(async () => {
      try {
        return (
          await fetch(`http://127.0.0.1:${port}/health`, {
            headers: { authorization },
          })
        ).ok;
      } catch {
        return false;
      }
    }, "local game failed to start");
    function open(id, loseFirst) {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/socket`, {
        headers: { authorization, "x-player-id": id, "x-player-name": id },
      });
      const c = { ws, frame: null, seq: 0, pings: [], replies: 0 };
      clients.push(c);
      ws.on("error", () => {});
      c.send = (action, value) =>
        ws.send(
          JSON.stringify([action, ++c.seq, c.frame.take, c.frame.bar, value]),
        );
      ws.on("message", (raw) => {
        c.frame = JSON.parse(String(raw));
        if (!c.frame.ping) return;
        c.pings.push(c.frame.now);
        if (loseFirst && c.pings.length === 1) return;
        c.send("ping", 0);
        c.replies++;
      });
      return c;
    }
    const a = open("A", false),
      b = open("B", true);
    await wait(
      () => a.frame?.seats.length === 2 && b.frame?.seats.length === 2,
      "two seats not admitted",
    );
    for (const c of [a, b]) {
      c.send("consent", 1);
      c.send("ready", 1);
    }
    await wait(
      () => a.frame?.state === "live" && b.frame?.state === "live",
      "take not started",
    );
    const take = a.frame.take;
    await wait(
      () => b.pings.length >= 2 && b.replies >= 1,
      "ignored first ping was never retried",
    );
    assert.ok(
      b.pings[1] - b.pings[0] >= 1000,
      "retry must not flood snapshots",
    );
    // No more pad input. A subsequent heartbeat proves B's response reset the clock.
    await wait(() => b.replies >= 2, "later heartbeat was never sent");
    for (const c of [a, b]) {
      assert.equal(c.ws.readyState, WebSocket.OPEN);
      assert.equal(c.frame.take, take);
      assert.equal(c.frame.state, "live");
      assert.equal(c.frame.recording, true);
      assert.ok(c.frame.seats.every((seat) => !seat.away));
    }
  },
);
