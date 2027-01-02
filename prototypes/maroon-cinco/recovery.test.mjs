import test from "node:test";
import assert from "node:assert/strict";
import { AudioStage, Take } from "./sound.ts";
import { BAR, Band, parse } from "./band.ts";
import { stalled } from "./transport.ts";

function audioRig() {
  const stage = new AudioStage(),
    calls = [];
  const ctx = {
    state: "running",
    currentTime: 3,
    createBuffer: (_, size) => ({
      getChannelData: () => new Float32Array(size),
    }),
    createBufferSource: () => ({
      connect() {},
      disconnect() {
        this.detached = true;
      },
      stop() {
        this.stopped = true;
      },
      start(time) {
        this.time = time;
        calls.push(this);
      },
    }),
  };
  stage.ctx = ctx;
  stage.output = {};
  const mix = (bar) => ({
    bar,
    cue: -1,
    parts: [[{ slot: 0, offset: 0, pad: 1 }], [], [], []],
  });
  const frame = (bar) => ({
    state: "live",
    take: 2,
    start: 0,
    from: 0,
    bar,
    current: mix(bar),
    next: bar === 24 ? null : mix(bar + 1),
    bow: null,
  });
  return { stage, ctx, calls, frame };
}

test("audio-only suspension and tab hiding cancel all jobs and rejoin exactly once across the 35 ms margin", () => {
  for (const state of ["interrupted", "suspended", "hidden"])
    for (const lead of [34, 35, 36]) {
      const { stage, ctx, calls, frame } = audioRig();
      const f = frame(3),
        at = 4 * BAR;
      stage.pump(f, at - 170, false);
      assert.equal(calls.length, 2);
      if (state !== "hidden") ctx.state = state;
      stage.pump(f, at - 120, state === "hidden");
      assert(calls.every((c) => c.stopped && c.detached));
      assert(stage.waiting(f));
      assert.equal(stage.queued.size, 0);
      ctx.state = "running";
      ctx.currentTime = 11;
      stage.pump(f, at - lead, false);
      stage.pump(f, at - lead, false);
      assert(stage.waiting(f));
      assert.equal(stage.resumeAt, lead >= 35 ? 4 : 5);
      assert.equal(calls.length, lead >= 35 ? 4 : 2);
      const next = frame(4);
      stage.pump(next, at, false);
      assert.equal(stage.waiting(next), lead < 35);
      if (lead < 35) {
        for (let ms = 100; ms < BAR - 200; ms += 100)
          stage.pump(next, at + ms, false);
        assert.equal(calls.length, 2);
        ctx.currentTime = 14;
        stage.pump(next, at + BAR - 100, false);
        stage.pump(next, at + BAR - 99, false);
        stage.pump(frame(5), at + BAR, false);
        assert(!stage.waiting(frame(5)));
      }
      assert.equal(calls.length, 4);
      for (const call of calls.slice(2))
        assert.equal(call.time, lead >= 35 ? 11 + lead / 1000 : 14.1);
    }
});

test("a late revision cannot start mid-bar, a removed pending part cancels only its own job", () => {
  const { stage, frame, calls } = audioRig();
  const f = frame(2),
    at = 3 * BAR;
  stage.pump({ ...f, next: null }, at - 50, false);
  stage.pump(f, at - 20, false);
  stage.pump(frame(3), at, false);
  assert.equal(calls.length, 0);
  assert(stage.waiting(frame(3)));
  const g = frame(3);
  stage.pump(g, at + BAR - 100, false);
  assert.equal(calls.length, 2);
  g.next.parts[0] = [];
  stage.pump(g, at + BAR - 70, false);
  assert(calls[1].stopped);
  assert(!calls[0].stopped);
  assert.equal(stage.queued.size, 1);
});

test("repeated snapshots play one bow, cap voices and drop references on reset", () => {
  const { stage, frame, calls } = audioRig();
  const f = frame(23);
  stage.pump(f, 24 * BAR - 70, false);
  const last = frame(24);
  last.bow = { bar: 24, pads: [0, -1, -1, -1] };
  for (let ms = 0; ms <= 1800; ms += 40) {
    for (let copy = 0; copy < 3; copy++) stage.pump(last, 24 * BAR + ms, false);
  }
  assert.equal(
    [...stage.queued.keys()].filter((k) => k.startsWith("bow-")).length,
    1,
  );
  assert.equal(
    calls.filter((x) => x.buffer === stage.buffers.get(0)).length,
    1,
  );
  for (let i = 0; i < 100; i++) stage.play(0, i % 4);
  assert.equal(stage.sources.size, 32);
  stage.reset();
  assert(calls.every((c) => c.stopped && c.detached));
  assert.equal(stage.sources.size + stage.queued.size, 0);
});

function room(n = 4) {
  const band = new Band();
  let seq = 0;
  for (let i = 0; i < n; i++) assert(band.add(String(i), "seat " + i, 0));
  const send = (i, action, value = 0, now = 0, bar = band.bar) =>
    band.input(
      String(i),
      { seq: ++seq, take: band.take, bar, action, value },
      now,
    );
  const roles = () => band.active().map((p) => p.role);
  const start = (now = 0) => {
    for (let i = 0; i < n; i++) send(i, "consent", 1, now);
    for (let i = 0; i < n; i++) send(i, "ready", 1, now);
  };
  return { band, send, roles, start };
}
test("a full room swaps only on a matching recipient approval between takes", () => {
  const { band, send, roles, start } = room();
  start();
  send(0, "swap", 1, band.start);
  assert.equal(band.offer, null);
  band.step(band.start + 25 * BAR);
  const t = band.start + 25 * BAR;
  send(0, "role", 2, t);
  send(0, "swap", 2, t);
  const first = band.offer.token;
  send(0, "accept", first, t);
  send(1, "accept", first, t);
  send(2, "swap", 0, t);
  assert.deepEqual(roles(), [0, 1, 2, 3]);
  send(2, "decline", first, t);
  assert.equal(band.offer, null);
  send(0, "swap", 2, t);
  send(2, "accept", first, t);
  assert.deepEqual(roles(), [0, 1, 2, 3]);
  band.step(t + 12000);
  assert.equal(band.offer, null);
  for (let i = 0; i < 10; i++) {
    send(0, "swap", 2, t + 12001);
    send(0, "decline", band.offer.token, t + 12001);
  }
  send(3, "consent", 1, t + 12002);
  send(3, "ready", 1, t + 12002);
  send(0, "swap", 2, t + 12002);
  const token = band.offer.token;
  assert.equal(
    parse(JSON.stringify(["accept", 42, 1, 24, token])).value,
    token,
  );
  assert.equal(
    parse(JSON.stringify(["accept", 42, 1, 24, 2 ** 31])),
    undefined,
  );
  send(2, "accept", token, t + 12003);
  assert.deepEqual(roles(), [2, 1, 0, 3]);
  assert.equal(band.offer, null);
  assert(band.active().every((p) => !p.consent && !p.ready));
  send(2, "swap", 3, t + 12004);
  band.remove("3", t + 12005);
  assert.equal(band.offer, null);
});

test("disconnect before, on or after scoring cancels consent without retroactive points", () => {
  for (const offset of [-1, 0, 1]) {
    const { band, start, send } = room(3);
    start();
    const take = new Take(),
      t = band.start + 2 * BAR;
    band.step(t - BAR);
    take.update(band.frame("0", t - BAR));
    for (const [seat, ms] of [
      [0, 300],
      [1, 600],
      [0, 1500],
      [1, 1800],
    ])
      send(seat, "pad", 1, t + ms, 2);
    take.update(band.frame("0", t + 1800));
    assert.equal(take.bars.length, 2);
    band.remove("1", t + BAR + offset);
    band.step(t + BAR + 10);
    assert.equal(band.score, offset < 0 ? 0 : 1);
    assert(!band.recording);
    take.update(band.frame("0", t + BAR + 10));
    assert.equal(take.bars.length, 0);
    assert.throws(() => take.render(), /Incomplete/);
    band.step(t + BAR + 10002);
    assert.equal(band.seats.size, 2);
  }
});

test("server marks committed changes and clears, including a repeated identical lock", () => {
  const { band, start, send } = room(2);
  send(0, "mode", 2);
  start();
  for (const bar of [1, 2]) {
    send(0, "pad", 2, band.start + bar * BAR + 100, bar);
    send(0, "lock", 0, band.start + (bar + 1) * BAR + 10, bar + 1);
  }
  assert.deepEqual(band.changed, [true, false, false, false]);
  band.step(band.start + 4 * BAR);
  assert(!band.changed.some(Boolean));
  send(0, "clear", 0, band.start + 4 * BAR + 1);
  band.step(band.start + 5 * BAR);
  assert.deepEqual(band.changed, [true, false, false, false]);
  assert.deepEqual(band.current.parts[0], []);
});

test("slow-client thresholds and repeated sets keep histories and room state bounded", () => {
  assert(!stalled(15000, 64000));
  assert(stalled(15001, 0));
  assert(stalled(0, 64001));
  const { band, start } = room();
  const take = new Take();
  for (let n = 0; n < 64; n++) {
    start(n * 61000);
    for (let i = 0; i <= 25; i++) {
      const now = band.start + i * BAR;
      band.step(now);
      for (let copy = 0; copy < 2; copy++) take.update(band.frame("0", now));
      assert.equal(take.bars.length, Math.min(24, i));
    }
    assert(take.confirmed);
    assert.equal(band.seats.size, 4);
    assert(band.previous.concat(band.drafts).every((part) => !part.length));
    assert.equal(band.next, null);
  }
});

test("a quick rejoin cannot revive the old loop after a disconnect", () => {
  const { band, start, send } = room(3);
  send(0, "mode", 2);
  start();
  const t = band.start;
  send(1, "pad", 1, t + BAR + 250, 1);
  send(1, "lock", 0, t + 2 * BAR + 50, 2);
  band.step(t + 3 * BAR);
  assert.equal(band.current.parts[1].length, 1);
  band.remove("1", t + 3 * BAR + 100);
  assert(band.add("1", "return", t + 3 * BAR + 150));
  band.step(t + 4 * BAR);
  assert.equal(band.current.parts[1].length, 0);
  assert(band.changed[1]);
  assert.equal(band.recording, false);
});
