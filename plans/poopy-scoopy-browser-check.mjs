// Optional local Test-stage harness. Copy to a scratch folder containing the
// two browser-tool packages, run from the repository root with npm run dev
// on port 18392 and LOCAL_DB=:memory:. No production URLs, accounts or services.
import assert from "node:assert/strict";
import { chromium as pw } from "playwright-core";
import chromium from "@sparticuz/chromium";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const { WebSocket } = createRequire(join(process.cwd(), "package.json"))("ws");
const evidenceDir = dirname(fileURLToPath(import.meta.url));
import { request } from "node:http";
const port = 18392,
  host = "api.cinco.localhost:" + port,
  api = "http://" + host,
  dash = "http://cinco.localhost:" + port,
  game = "http://poopy-scoopy.cinco.localhost:" + port;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(20);
  }
  throw Error("timeout: " + label);
}
const args = [
  ...chromium.args.filter(
    (x) =>
      x !== "--single-process" &&
      x !== "--disable-web-security" &&
      x !== "--disable-site-isolation-trials" &&
      !x.startsWith("--disable-features="),
  ),
  "--host-resolver-rules=MAP *.cinco.localhost 127.0.0.1, MAP cinco.localhost 127.0.0.1",
  "--no-proxy-server",
];
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args,
  headless: true,
});
const errors = [],
  sockets = [];
const admin = await browser.newContext({
  viewport: { width: 1100, height: 760 },
});
const mobile = await browser.newContext({
  viewport: { width: 430, height: 820 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
});
function watch(page) {
  const x = { frame: null, hello: null, frames: 0, events: [], out: [] };
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("websocket", (s) => {
    s.on("framereceived", (e) => {
      try {
        const f = JSON.parse(e.payload.toString());
        if ("you" in f) x.hello = f;
        else {
          x.frame = f;
          x.frames++;
          for (const ev of f.events)
            x.events.push({ ...ev, tick: f.tick, whistle: f.whistle });
        }
      } catch {}
    });
    s.on("framesent", (e) => {
      try {
        x.out.push(JSON.parse(e.payload.toString()));
      } catch {}
    });
  });
  return x;
}
const a = await admin.newPage(),
  m = await mobile.newPage(),
  A = watch(a),
  M = watch(m);
const me = (x) => x.frame?.players.find((p) => p.serial === x.hello?.serial);
const distance = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const phase = (x, p, w) =>
  x.frame?.phase === p && (w === undefined || x.frame.whistle === w);
const call = (page, action) =>
  page.evaluate(
    async (url) =>
      (
        await fetch(url, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: "{}",
        })
      ).status,
    api + "/api/servers/poopy-scoopy/" + action,
  );
const touch = await mobile.newCDPSession(m);
const tap = (type, points) =>
  touch.send("Input.dispatchTouchEvent", { type, touchPoints: points });
const box = (id) => m.locator(id).boundingBox();
function point(b, dx = 0, dy = 0, id = 1) {
  return { x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 + dy, id };
}
const login = () =>
  new Promise((resolve, reject) => {
    const r = request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/auth/login?game=poopy-scoopy&role=player",
        headers: { Host: host },
      },
      (res) => {
        res.resume();
        if (res.statusCode !== 302)
          return reject(Error("login " + res.statusCode));
        resolve(res.headers["set-cookie"][0].split(";")[0]);
      },
    );
    r.on("error", reject);
    r.end();
  });
function raw(cookie, origin = game) {
  const ws = new WebSocket("ws://127.0.0.1:" + port + "/socket", {
    headers: {
      Host: host,
      Origin: origin,
      ...(cookie ? { Cookie: cookie } : {}),
    },
  });
  const c = { ws, cookie, hello: null, frame: null, closed: null, error: null };
  sockets.push(c);
  ws.on("error", (e) => (c.error = String(e)));
  ws.on("close", (n) => (c.closed = n));
  ws.on("message", (r) => {
    const f = JSON.parse(r.toString());
    if ("you" in f) c.hello = f;
    else c.frame = f;
  });
  return c;
}
let started = false,
  pulse;
try {
  console.log("CHROMIUM", browser.version());
  await a.goto(api + "/auth/login");
  await a.goto(dash);
  assert.equal(await call(a, "start"), 200);
  started = true;
  await m.goto(api + "/auth/login?role=player");
  await m.goto(dash);
  assert.equal(await call(m, "stop"), 403);
  const anonymous = raw(null);
  await until(() => anonymous.error || anonymous.closed, "anonymous rejection");
  assert.equal(anonymous.hello, null);
  const wrong = raw(await login(), dash);
  await until(() => wrong.error || wrong.closed, "wrong origin rejection");
  assert.equal(wrong.hello, null);
  await m.goto(game);
  await until(
    () => M.hello && phase(M, "waiting") && me(M)?.role === "scooper",
    "solo practice",
  );
  assert.ok(await m.locator("canvas").isVisible());
  let stick = await box("#stick"),
    action = await box("#action");
  const before = { ...me(M) };
  await tap("touchStart", [point(stick, stick.width * 0.4, 0)]);
  await sleep(320);
  await tap("touchCancel", []);
  await sleep(140);
  const after = { ...me(M) };
  await sleep(300);
  assert.ok(distance(before, after) > 0.5);
  const drift = distance(after, me(M));
  assert.ok(drift < 0.3);
  console.log(
    "SOLO_TOUCH",
    distance(before, after).toFixed(2),
    "CANCEL_DRIFT",
    drift.toFixed(2),
  );

  await a.goto(game);
  await until(
    () => A.hello && phase(A, "play", 0) && phase(M, "play", 0),
    "duel start",
    15000,
  );
  assert.equal(me(M).role, "dog");
  assert.equal(me(A).role, "scooper");
  // Separate roster/scoreboard test after timing-sensitive harness attempts.
  // Do not assert a manually timed catch or bluff here.
  const dx0 = { ...me(A) };
  await a.keyboard.down("KeyD");
  await sleep(200);
  await a.keyboard.up("KeyD");
  await sleep(100);
  assert.ok(distance(dx0, me(A)) > 0.1);
  console.log("DESKTOP_MOVED", distance(dx0, me(A)).toFixed(2));
  // Wait for two-player first match to enter its next playable exchange,
  // then add eight actual gateway sessions while roster is locked.
  await until(
    () => A.frame.phase === "play" && A.frame.whistles === 6,
    "locked duel",
  );
  // Add eight distinct actual local gateway sessions while a match is running.
  const watchers = (
    await Promise.all(Array.from({ length: 8 }, () => login()))
  ).map((c) => raw(c));
  await until(
    () =>
      watchers.every((x) => x.hello && x.frame) &&
      A.frame.players.length === 10,
    "ten connected",
    12000,
  );
  assert.ok(
    watchers.every((x) => me(x)?.role === "watch" && me(x).score === 0),
  );
  const duplicate = raw(watchers[0].cookie);
  await until(() => duplicate.closed, "duplicate");
  assert.equal(duplicate.closed, 4002);
  const extra = raw(await login());
  await until(() => extra.closed, "eleventh");
  assert.equal(extra.closed, 4003);
  pulse = setInterval(() => {
    for (const p of watchers)
      if (p.ws.readyState === WebSocket.OPEN)
        p.ws.send('{"x":0,"z":0,"action":false}');
  }, 250);
  // Spectator forged input containing only valid movement must not affect position.
  const initial = { ...me(watchers[0]) };
  watchers[0].ws.send('{"x":1,"z":0,"action":true}');
  await sleep(220);
  assert.equal(distance(initial, me(watchers[0])), 0);
  assert.equal(me(watchers[0]).score, 0);
  console.log(
    "CAP",
    10,
    "DUPLICATE",
    duplicate.closed,
    "ELEVENTH",
    extra.closed,
    "WATCHER_NO_MOVE",
    true,
  );
  await until(
    () => phase(A, "result") && phase(M, "result"),
    "two-player complete",
    60000,
  );
  const scores = (f) =>
    f.players.filter((p) => p.role !== "watch").map((p) => [p.serial, p.score]);
  assert.deepEqual(scores(A.frame), scores(M.frame));
  assert.equal(
    scores(A.frame).reduce((s, p) => s + p[1], 0),
    6,
  );
  assert.ok(watchers.every((x) => me(x)?.score === 0));
  console.log("DUEL_RESULT", JSON.stringify(scores(A.frame)), A.frame.winners);
  // All ten authenticated participants remain for next full 10-whistle match.
  await until(
    () =>
      phase(A, "play", 0) && A.frame.whistles === 10 && M.frame.whistles === 10,
    "ten-player rematch",
    12000,
  );
  await until(
    () =>
      phase(A, "result") &&
      phase(M, "result") &&
      A.frame.whistles === 10 &&
      M.frame.whistles === 10 &&
      watchers.every((x) => phase(x, "result") && x.frame.whistles === 10),
    "ten match complete",
    100000,
  );
  const final = scores(A.frame);
  assert.equal(final.length, 10);
  assert.equal(
    final.reduce((s, p) => s + p[1], 0),
    50,
  );
  assert.deepEqual(final, scores(M.frame));
  for (const w of watchers) assert.deepEqual(final, scores(w.frame));
  assert.ok(final.every((p) => p[1] === 5));
  assert.equal(A.frame.winners.length, 10);
  console.log(
    "TEN_RESULT",
    JSON.stringify(final),
    "MATCHING_ALL_10",
    true,
    "TIE",
    A.frame.winners.length,
  );
  await Promise.all([
    m.screenshot({ path: join(evidenceDir, "ten-mobile.png") }),
    a.screenshot({ path: join(evidenceDir, "ten-desktop.png") }),
  ]);
  assert.equal(errors.length, 0);
  console.log(
    "BROWSER_FRAMES",
    A.frames,
    M.frames,
    "PAGE_ERRORS",
    errors.length,
  );
  // Return desktop to dashboard, stop actual local server; sockets close.
  await a.goto(dash);
  assert.equal(await call(a, "stop"), 200);
  started = false;
  await until(() => watchers.every((x) => x.closed), "stop closed clients");
  console.log("ADMIN_STOP", 200, "SOCKETS_CLOSED", true);
} finally {
  if (pulse) clearInterval(pulse);
  if (started) {
    try {
      await a.goto(dash);
      console.log("CLEANUP_STOP", await call(a, "stop"));
    } catch {}
  }
  for (const c of sockets) c.ws.terminate();
  await browser.close();
}
