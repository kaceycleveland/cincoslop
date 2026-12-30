import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
// This optional developer harness uses browser tooling installed outside the repo.
// All requests and synthetic identities stay on the fresh local preview.
const deps = process.env.NO_SEE_BROWSER_DEPS;
if (!deps)
  throw Error("Set NO_SEE_BROWSER_DEPS to an isolated browser-tool directory");
const require = createRequire(resolve(deps, "package.json"));
const { chromium: pw } = require("playwright-core");
const { default: chromium } = require("@sparticuz/chromium");
import { writeFile } from "node:fs/promises";
const port = Number(process.env.NO_SEE_TEST_PORT || 18437),
  api = `http://api.cinco.localhost:${port}`,
  dash = `http://cinco.localhost:${port}`,
  game = `http://no-see.cinco.localhost:${port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label, ms = 12000) {
  let end = Date.now() + ms;
  while (Date.now() < end) {
    const x = await fn();
    if (x) return x;
    await sleep(25);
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
  "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding",
];
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args,
  headless: true,
  timeout: 20000,
});
const desktop = await browser.newContext({
  viewport: { width: 800, height: 540 },
  deviceScaleFactor: 1,
});
const mobile = await browser.newContext({
  viewport: { width: 680, height: 410 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1.3,
  reducedMotion: "reduce",
});
// Force context creation to request no MSAA only for this test; actual app
// detects the actual returned context and activates its bundled FXAA pass.
await mobile.addInitScript(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, o) {
    return get.call(this, t, /^webgl/.test(t) ? { ...o, antialias: false } : o);
  };
});
const a = await desktop.newPage(),
  b = await mobile.newPage(),
  cdp = await mobile.newCDPSession(b);
const errors = [],
  badHttp = [],
  leaks = [],
  interactions = [];
function watch(page, id) {
  let x = {
    page,
    id,
    frame: null,
    frames: 0,
    history: [],
    sent: [],
    firstSocket: null,
  };
  page.on("pageerror", (e) => errors.push(`${id}: ${e}`));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().startsWith(game))
      badHttp.push([r.status(), r.url()]);
  });
  page.on("websocket", (s) => {
    if (!s.url().endsWith("/socket")) return;
    x.firstSocket = s;
    s.on("framereceived", (e) => {
      try {
        const f = JSON.parse(e.payload.toString());
        if (!("driving" in f)) return;
        x.frame = f;
        x.history.push(f);
        x.frames++;
        if (
          f.driving &&
          (f.previewTicks !== 0 ||
            f.road !== null ||
            ["route", "seed", "car", "x", "z", "gaps"].some((k) => k in f))
        )
          leaks.push({ id, epoch: f.epoch });
      } catch (e) {
        errors.push(String(e));
      }
    });
    s.on("framesent", (e) => {
      try {
        x.sent.push(JSON.parse(e.payload.toString()));
      } catch {}
    });
  });
  return x;
}
const A = watch(a, "desktop"),
  B = watch(b, "mobile");
const state = (x, p, l) => x.frame?.phase === p && x.frame.leg === l;
async function admin(action) {
  return await a.evaluate(
    async (url) =>
      (
        await fetch(url, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: "{}",
        })
      ).status,
    api + "/api/servers/no-see/" + action,
  );
}
const mobilePoints = {};
async function buttons() {
  for (const code of ["left", "right", "straight", "brake", "now"]) {
    const l = b.locator(`nav button[data-code="${code}"]`);
    if (await l.count()) {
      const z = await l.boundingBox();
      if (z)
        mobilePoints[code] = { x: z.x + z.width / 2, y: z.y + z.height / 2 };
    }
  }
}
let touching = false;
async function touchStart(points) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: points.map((p, i) => ({ ...p, id: i + 1 })),
  });
  touching = true;
}
async function touchEnd() {
  if (!touching) return;
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  touching = false;
}
const key = { left: "a", right: "d", straight: "w", brake: "s", now: "Space" };
async function call(x, code, epoch) {
  if (x.frame?.phase !== "run" || x.frame.epoch !== epoch || x.frame.driving)
    return false;
  if (x === A) {
    await a.keyboard.press(key[code]);
  } else {
    const p = mobilePoints[code];
    assert(p, "mobile button " + code);
    await touchStart([p]);
    await touchEnd();
  }
  interactions.push({ id: x.id, as: "passenger", code, epoch });
  return true;
}
async function drive(x, turn, gas, epoch, old) {
  if (x.frame?.phase !== "run" || x.frame.epoch !== epoch || !x.frame.driving)
    return old;
  if (turn === old.turn && gas === old.gas) return old;
  if (x === A) {
    const prev = new Set([
        ...(old.gas ? ["straight"] : []),
        ...(old.turn ? [old.turn] : []),
      ]),
      next = new Set([...(gas ? ["straight"] : []), ...(turn ? [turn] : [])]);
    for (const k of prev) if (!next.has(k)) await a.keyboard.up(key[k]);
    for (const k of next) if (!prev.has(k)) await a.keyboard.down(key[k]);
  } else {
    await touchEnd();
    const points = [];
    if (gas) points.push(mobilePoints.straight);
    if (turn) points.push(mobilePoints[turn]);
    if (points.length) await touchStart(points);
  }
  interactions.push({ id: x.id, as: "driver", turn, gas, epoch });
  return { turn, gas };
}
async function release(x) {
  if (x === A) {
    for (const k of ["a", "d", "w", "s"]) await a.keyboard.up(k);
  } else await touchEnd();
}
// Driver loop receives only its own frame, never passenger coordinates or route.
async function driver(x, epoch) {
  let old = { turn: "", gas: false };
  let lastLog = 0;
  try {
    while (x.frame?.epoch === epoch && x.frame.phase === "run") {
      const f = x.frame;
      const turn = ["left", "right"].includes(f.active) ? f.active : "";
      const gas = f.active !== "brake";
      old = await drive(x, turn, gas, epoch, old);
      if (Date.now() - lastLog > 4000) {
        lastLog = Date.now();
        console.log(
          "DRIVER",
          x.id,
          "leg",
          f.leg,
          "gate",
          f.gates,
          "speed",
          f.speed.toFixed(1),
          "call",
          f.active,
          "gas",
          old.gas,
        );
      }
      await sleep(20);
    }
  } finally {
    await release(x);
  }
}
// Passenger loop uses only its own road frame. It cannot send vehicle input.
// Inertia/latency deadband prompts STRAIGHT ahead of the desired center.
async function passenger(x, epoch) {
  let nextTime = 0;
  try {
    while (x.frame?.epoch === epoch && x.frame.phase === "run") {
      const f = x.frame;
      if (!f.road) throw Error("passenger lacks road");
      const dx = (f.road.gaps[f.gates] ?? 0) - f.road.x;
      const approaching = f.gates < 5;
      const desired =
        !approaching || Math.abs(dx) < 1.0
          ? "straight"
          : dx < 0
            ? "left"
            : "right";
      if (Date.now() >= nextTime) {
        let command = null;
        if (desired === "straight") {
          if (
            f.active === "left" ||
            f.active === "right" ||
            f.active === "brake"
          )
            command = "straight";
        } else if (f.active !== desired) {
          command = f.preview === desired ? "now" : desired;
        }
        if (command && (await call(x, command, epoch))) {
          nextTime = Date.now() + 200;
        }
      }
      await sleep(30);
    }
  } finally {
    await release(x);
  }
}
let started = false;
try {
  console.log("CHROME", browser.version());
  await a.goto(api + "/auth/login");
  await a.goto(dash);
  assert.equal(await admin("start"), 200);
  started = true;
  await b.goto(api + "/auth/login?role=player");
  await b.goto(dash);
  const games = await a.evaluate(
    async (url) => await (await fetch(url, { credentials: "include" })).json(),
    api + "/api/dashboard",
  );
  assert(games.games.some((g) => g.slug === "no-see" && g.running));
  console.log("dashboard discovery and local admin start PASS");
  await a.goto(game);
  await until(() => A.frame, "desktop frame");
  await a.keyboard.down("w");
  await until(() => A.frame.pedal === 1, "solo throttle");
  await a.evaluate(() => window.dispatchEvent(new Event("blur")));
  await until(() => A.frame.pedal === 0, "neutral after blur");
  await a.keyboard.up("w");
  assert.equal(A.frame.gates, 0);
  assert.equal(A.frame.left, 800);
  await b.goto(game);
  await until(
    () => A.frame?.seats.length === 2 && B.frame?.seats.length === 2,
    "two seats",
  );
  assert(A.frame.driving && !B.frame.driving);
  await until(
    async () =>
      (await a.locator("#ready").isVisible()) &&
      (await b.locator("#ready").isVisible()),
    "ready controls",
  );
  await a.locator("#ready").click({ timeout: 4000 });
  await b.locator("#ready").tap({ timeout: 4000 });
  console.log(
    "AA",
    await a.locator("#canvas").getAttribute("data-aa"),
    await b.locator("#canvas").getAttribute("data-aa"),
  );
  assert.equal(await a.locator("#canvas").getAttribute("data-aa"), "MSAA");
  assert.equal(await b.locator("#canvas").getAttribute("data-aa"), "FXAA");
  for (let leg = 1; leg <= 2; leg++) {
    await until(
      () =>
        state(A, "run", leg) &&
        state(B, "run", leg) &&
        A.frame.epoch === B.frame.epoch,
      `leg ${leg} ready`,
      20000,
    );
    const d = A.frame.driving ? A : B,
      p = A.frame.driving ? B : A;
    assert.equal(d.frame.road, null);
    assert(p.frame.road);
    await buttons();
    if (leg === 1) {
      // Verify the staging affordance on the actual touch passenger while
      // the driver stays parked. Consume it before beginning the drive.
      const epoch = p.frame.epoch;
      assert(p === B && d === A);
      assert(await call(p, "left", epoch));
      await until(
        () => p.frame.preview === "left" && p.frame.previewTicks > 0,
        "passenger countdown staged",
      );
      await p.page.waitForFunction(() =>
        document
          .querySelector("#preview-label")
          .textContent.startsWith("NEXT · "),
      );
      assert.equal(
        await d.page.locator("#preview-label").textContent(),
        "NEXT",
      );
      assert.equal(d.frame.previewTicks, 0);
      // Check the timer in landscape without stealing the road view.
      const layoutOk = () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector("#preview-label").getBoundingClientRect()
          .right <= innerWidth &&
        [...document.querySelectorAll("nav button")].every(
          (el) => el.getBoundingClientRect().bottom <= innerHeight,
        );
      assert(await b.evaluate(layoutOk));
      await b.setViewportSize({ width: 390, height: 844 });
      await b.waitForFunction(() => innerHeight > innerWidth);
      await buttons();
      assert(await call(p, "left", epoch));
      await p.page.waitForFunction(() =>
        document
          .querySelector("#preview-label")
          .textContent.startsWith("NEXT · "),
      );
      assert(await b.evaluate(layoutOk));
      await b.setViewportSize({ width: 680, height: 410 });
      await b.waitForFunction(() => innerWidth > innerHeight);
      await buttons();
      // Re-stage after rotation rather than assuming the old call is live.
      assert(await call(p, "left", epoch));
      await until(
        () => p.frame.preview === "left" && p.frame.previewTicks > 20,
        "fresh countdown after resize",
      );
      assert(await call(p, "now", epoch));
      await until(
        () => !p.frame.preview && p.frame.previewTicks === 0,
        "consumed countdown",
      );
      await p.page.waitForFunction(
        () => document.querySelector("#preview-label").textContent === "NEXT",
      );
      assert(await call(p, "straight", epoch));
      console.log(
        "PASS passenger expiry indicator, landscape and portrait layout, driver unchanged",
      );
    }
    while (d.frame.results.length < leg || p.frame.results.length < leg) {
      await until(
        () =>
          (d.frame.results.length >= leg && p.frame.results.length >= leg) ||
          (state(d, "run", leg) &&
            state(p, "run", leg) &&
            d.frame.epoch === p.frame.epoch),
        "leg control or results",
        12000,
      );
      if (d.frame.results.length >= leg && p.frame.results.length >= leg) break;
      const epoch = d.frame.epoch;
      console.log("RUN START", leg, d.id, p.id, "epoch", epoch);
      await Promise.all([driver(d, epoch), passenger(p, epoch)]);
      console.log(
        "LEG SEGMENT",
        leg,
        JSON.stringify(d.frame.results),
        "phase",
        d.frame.phase,
        "hits",
        d.frame.hits,
      );
    }
    assert.deepEqual(A.frame.results, B.frame.results);
    assert(A.frame.results[leg - 1].finished);
    assert.equal(A.frame.results[leg - 1].gates, 5);
    if (leg === 1) {
      assert(!d.frame.driving && p.frame.driving);
      assert.equal(p.frame.road, null);
    }
  }
  await until(
    () => A.frame.phase === "results" && B.frame.phase === "results",
    "both results",
  );
  const summaryTitle = A.frame.results.every((r) => !r.hits)
    ? "Clean Run"
    : "Both across";
  assert.equal(await a.locator("#title").textContent(), summaryTitle);
  assert.equal(await b.locator("#title").textContent(), summaryTitle);
  const completed = A.frame.results;
  await a.locator("#ready").click();
  await until(
    () => A.frame.seats.some((s) => s.me && s.ready),
    "first rematch vote",
  );
  assert.equal(B.frame.phase, "results");
  await b.locator("#ready").tap();
  await until(() => state(A, "run", 1) && state(B, "run", 1), "rematch");
  assert(B.frame.driving && !A.frame.driving);
  assert.equal(B.frame.road, null);
  assert.deepEqual(A.frame.results, []);
  assert.deepEqual(B.frame.results, []);
  await buttons();
  await touchStart([mobilePoints.straight, mobilePoints.left]);
  await until(() => B.frame.pedal === 1 && B.frame.wheel < 0, "two fingers");
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchCancel",
    touchPoints: [],
  });
  touching = false;
  await until(
    () => B.frame.pedal === 0 && Math.abs(B.frame.wheel) < 0.01,
    "cancel clears both inputs",
  );
  await a.keyboard.press("w");
  await a.keyboard.press("a");
  await until(
    () =>
      [A, B].every(
        (x) => x.frame.active === "straight" && x.frame.preview === "left",
      ),
    "live and staged calls",
  );
  await b.waitForFunction(
    () =>
      document.querySelector("#active").textContent.includes("Straight") &&
      document.querySelector("#preview").textContent.includes("Left"),
  );
  const sizes = await b.evaluate(() =>
    ["#active", "#preview"].map((sel) =>
      parseFloat(getComputedStyle(document.querySelector(sel)).fontSize),
    ),
  );
  assert(sizes[0] > sizes[1], "NOW more prominent than NEXT in landscape");
  await a.waitForFunction(() =>
    document.querySelector("#preview-label").textContent.startsWith("NEXT · "),
  );
  assert.equal(await b.locator("#preview-label").textContent(), "NEXT");
  await a.waitForFunction(
    () => document.querySelector("#preview-label").textContent === "NEXT · <1s",
    null,
    { timeout: 5500 },
  );
  await until(
    () => !A.frame.preview && A.frame.previewTicks === 0,
    "server deadline clears preview",
  );
  await a.waitForFunction(
    () => document.querySelector("#preview-label").textContent === "NEXT",
  );
  await a.keyboard.press("Space");
  assert(!A.frame.preview);
  await a.keyboard.press("a");
  await until(
    () => A.frame.preview === "left" && A.frame.previewTicks > 20,
    "fresh preview after expiry",
  );
  await a.keyboard.press("Space");
  await until(
    () => [A, B].every((x) => x.frame.active === "left" && !x.frame.preview),
    "NOW consumes preview",
  );
  await a.waitForFunction(
    () => document.querySelector("#preview-label").textContent === "NEXT",
  );
  console.log("PASS actual desktop expiry, <1s, re-stage and NOW clearing");
  await b.setViewportSize({ width: 390, height: 844 });
  await b.waitForFunction(
    () =>
      innerHeight > innerWidth &&
      document.querySelector("canvas").clientHeight > 300,
  );
  assert(
    await b.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll("nav button")].every(
          (el) => el.getBoundingClientRect().bottom <= innerHeight,
        ),
    ),
  );
  console.log(
    "PASS rematch, role reversal, cancellation, staged calls, resize",
    sizes,
  );
  assert.equal(leaks.length, 0);
  assert(
    B.sent.some((m) => m.type === "drive" && m.pedal === 1 && m.turn !== 0),
    "actual simultaneous touch gas and steer frame",
  );
  assert(
    A.sent.some((m) => m.type === "drive" && m.pedal === 1 && m.turn !== 0),
    "actual keyboard gas and steer frame",
  );
  assert.equal(errors.length, 0);
  assert.equal(badHttp.length, 0);
  assert(
    interactions.some(
      (v) => v.id === "mobile" && v.as === "driver" && v.turn && v.gas,
    ),
  );
  assert(
    interactions.some(
      (v) => v.id === "mobile" && v.as === "passenger" && v.code === "now",
    ),
  );
  assert(
    interactions.some(
      (v) => v.id === "desktop" && v.as === "passenger" && v.code === "now",
    ),
  );
  console.log(
    "PASS RESULTS",
    JSON.stringify(completed),
    "frames",
    A.frames,
    B.frames,
    "interactions",
    interactions.length,
    "leaks",
    leaks.length,
    "errors",
    errors.length,
    "badHttp",
    badHttp.length,
  );
  if (process.env.NO_SEE_EVIDENCE)
    await writeFile(
      process.env.NO_SEE_EVIDENCE,
      JSON.stringify(
        {
          results: completed,
          frames: [A.frames, B.frames],
          interactions,
          leaks,
          errors,
          badHttp,
        },
        null,
        2,
      ),
    );
} catch (e) {
  console.error(
    "FAIL",
    e.stack,
    "A",
    JSON.stringify(A.frame),
    "B",
    JSON.stringify(B.frame),
    "errors",
    errors,
    "http",
    badHttp,
    "interactions",
    interactions.slice(-15),
  );
  process.exitCode = 1;
} finally {
  if (started) {
    try {
      await a.goto(dash, { waitUntil: "domcontentloaded", timeout: 5000 });
      const stopped = await admin("stop");
      console.log("LOCAL ADMIN STOP", stopped);
      assert.equal(stopped, 200);
    } catch {
      console.error(
        "Local admin stop check incomplete; outer local process cleanup will run",
      );
    }
  }
  await Promise.race([browser.close(), sleep(2500)]);
  process.exit(process.exitCode ?? 0);
}
