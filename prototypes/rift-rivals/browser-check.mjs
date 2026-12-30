// Optional developer check. Browser packages live outside this workspace.
// Run against a fresh local npm run dev with PORT set in both processes.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { deck } from "./rules.ts";
import { setTimeout as sleep } from "node:timers/promises";
import { mkdir } from "node:fs/promises";
const require = createRequire(import.meta.url);
const chromium = require("@sparticuz/chromium").default;
const { chromium: pw } = require("playwright-core");
const port = Number(process.env.PORT || 3000);
const api = "http://api.cinco.localhost:" + port,
  dash = "http://cinco.localhost:" + port,
  game = "http://rift-rivals.cinco.localhost:" + port;
const browser = await pw.launch({
  executablePath: await chromium.executablePath(),
  args: [
    "--no-proxy-server",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--disable-dev-shm-usage",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--host-resolver-rules=MAP *.cinco.localhost 127.0.0.1, MAP cinco.localhost 127.0.0.1",
  ],
});
console.log("Chrome", browser.version());
const errors = [],
  players = [];
const motionCheck = process.argv.includes("--motion");
await mkdir("test-results", { recursive: true });
async function until(fn, label, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await sleep(50);
  }
  throw Error(
    label +
      " " +
      JSON.stringify(
        players.map((p) => [
          p.f?.phase,
          p.f?.round,
          p.f?.t,
          p.f?.wins,
          p.f?.seats.length,
        ]),
      ) +
      " " +
      errors.join(","),
  );
}
async function start(admin, mobile = false) {
  const ctx = await browser.newContext({
    viewport: mobile
      ? { width: 360, height: 640 }
      : { width: 920, height: 640 },
    hasTouch: mobile,
    isMobile: mobile,
    ...(motionCheck
      ? { reducedMotion: mobile ? "reduce" : "no-preference" }
      : {}),
  });
  if (motionCheck)
    await ctx.addInitScript((observe) => {
      if (location.hostname !== "rift-rivals.cinco.localhost") return;
      // Software-rendered Chromium on shared test hosts can starve the
      // real socket/input timers with four 60fps WebGL render loops. Only
      // the opt-in harness limits render callbacks; actual game code and
      // authoritative clock/input intervals are unchanged.
      const nativeRAF = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) => {
        const target = performance.now() + 80;
        const gated = (now) => {
          if (now < target) nativeRAF(gated);
          else callback(now);
        };
        return nativeRAF(gated);
      };
      if (!observe) return;
      // Record actual overlay fills and strokes without modifying them.
      // Keep a bounded set of observed colors/styles, not a frame history.
      const seen = new Set();
      window.motionWitness = () => [...seen];
      const scratch = document.createElement("canvas").getContext("2d");
      const relevant = new Set(
        [
          "#ac21465c",
          "#ac21461c",
          "#99254288",
          "#99254299",
          "#b51c43",
          "#ff882245",
          "#ff882218",
          "#be344c60",
          "#be344c22",
          "#ae2547",
          "#b53526",
          "#3d69cf",
          "#ffffff44",
          "#b72953",
          "#102239",
        ].map((color) => {
          scratch.fillStyle = color;
          return scratch.fillStyle;
        }),
      );
      const prototype = CanvasRenderingContext2D.prototype;
      for (const method of ["fill", "fillRect", "stroke", "strokeRect"]) {
        const original = prototype[method];
        prototype[method] = function (...args) {
          if (this.canvas.parentElement?.id === "board" && seen.size < 256) {
            const style = method.startsWith("fill")
              ? this.fillStyle
              : this.strokeStyle;
            if (relevant.has(style)) {
              const dash = method.startsWith("stroke")
                ? this.getLineDash().join(",")
                : "";
              seen.add([method, style, dash].join("|"));
            }
          }
          return original.apply(this, args);
        };
      }
    }, admin || mobile);
  const p = await ctx.newPage(),
    player = { p };
  players.push(player);
  p.on("pageerror", (e) => {
    errors.push(String(e));
    console.error(e);
  });
  p.on("websocket", (s) =>
    s.on("framereceived", ({ payload }) => {
      player.f = JSON.parse(String(payload));
    }),
  );
  p.setDefaultTimeout(9000);
  await p.goto(api + "/auth/login" + (admin ? "" : "?role=player"));
  await p.waitForURL(dash + "/");
  await p.getByText("Rift Rivals", { exact: true }).first().waitFor();
  const result = await p.evaluate(
    async (url) =>
      (
        await fetch(url, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).status,
    api + "/api/servers/rift-rivals/start",
  );
  assert.equal(result, admin ? 200 : 403);
  await p.goto(game);
  await until(() => player.f, "game entry");
  return player;
}
const shot = async (p, name) => {
  await p.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await p.screenshot({ path: "test-results/" + name + ".png" });
};
// Verify the actual server-selected walls in every browser, and capture
// the board before inputs (both diagonal variants). Screenshot review uses
// the painted wall centers, not merely a value copied from the frame.
let firstDuelLayout;
async function inspectLayout(group, mode, round, previous) {
  await until(
    () => group.every((x) => x.f?.phase === "fight" && x.f.round === round),
    "layout round",
  );
  const walls = group[0].f.walls;
  const expected = [
    [
      { x: 4, z: 2.5 },
      { x: -4, z: -2.5 },
    ],
    [
      { x: 4, z: -2.5 },
      { x: -4, z: 2.5 },
    ],
  ];
  assert(expected.some((x) => JSON.stringify(x) === JSON.stringify(walls)));
  for (const p of group) assert.deepEqual(p.f.walls, walls);
  if (previous) assert.notDeepEqual(walls, previous);
  if (round === 1 && mode === "duel") firstDuelLayout = walls;
  if (round === 1 && mode === "teams" && firstDuelLayout)
    assert.notDeepEqual(walls, firstDuelLayout);
  if (round <= 2) {
    const p = group[0].p;
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    await p.locator("#board").screenshot({
      path: "test-results/layout-" + mode + "-" + round + ".png",
    });
  }
  console.log("layout", mode, round, JSON.stringify(walls));
  return walls;
}
async function choose(player, hero) {
  await player.p.locator(".hero", { hasText: hero }).click();
  await until(
    () => player.f.seats.find((s) => s.seat === player.f.me)?.hero === hero,
    "fighter",
  );
}
async function ready() {
  await Promise.all(
    players.map(({ p }) =>
      p.getByRole("button", { name: "Ready", exact: true }).click(),
    ),
  );
  await until(() => players.every((x) => x.f.phase === "fight"), "fight");
}
async function checkPhone(p) {
  const boxes = await p.evaluate(() =>
    ["board", "move", "aim", "q", "e", "dodge"].map((id) =>
      document.getElementById(id).getBoundingClientRect().toJSON(),
    ),
  );
  const [map, ...controls] = boxes;
  for (const r of controls) {
    assert(
      r.width >= 44 &&
        r.height >= 44 &&
        r.left >= 0 &&
        r.top >= 0 &&
        r.bottom <= p.viewportSize().height &&
        r.right <= p.viewportSize().width,
      JSON.stringify(r),
    );
    assert(
      r.left >= map.right ||
        r.right <= map.left ||
        r.top >= map.bottom ||
        r.bottom <= map.top,
      "obscured map",
    );
  }
  console.log("phone board", map.width, map.height);
  return controls;
}
async function expectMotion(p, mode) {
  await p.waitForFunction(
    (mode) => document.querySelector("#board").dataset.motion === mode,
    mode,
  );
}
async function expectPaint(p, method, color, pattern = undefined) {
  await p.waitForFunction(
    ({ method, color, pattern }) => {
      const c = document.createElement("canvas").getContext("2d");
      c.fillStyle = color;
      const normalized = c.fillStyle;
      return window.motionWitness().some((entry) => {
        const [m, style, dash] = entry.split("|");
        const actual = dash ? dash.split(",").map(Number) : [];
        return (
          m === method &&
          style === normalized &&
          (!pattern ||
            (actual.length === pattern.length &&
              actual.every((n, i) => Math.abs(n - pattern[i]) < 0.001)))
        );
      });
    },
    { method, color, pattern },
  );
}
async function duel(a, b) {
  await shot(a.p, "lobby");
  await ready();
  if (motionCheck) {
    await expectMotion(a.p, "standard");
    await expectMotion(b.p, "reduced");
    await b.p.emulateMedia({ reducedMotion: "no-preference" });
    await expectMotion(b.p, "standard");
    await b.p.emulateMedia({ reducedMotion: "reduce" });
    await expectMotion(b.p, "reduced");
    console.log("live media preference toggled without reload");
  }
  const [move, aim] = await checkPhone(b.p);
  const cdp = await b.p.context().newCDPSession(b.p);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [move, aim].map((r, id) => ({
      id,
      x: r.x + r.width * 0.2,
      y: r.y + r.height * 0.5,
    })),
  });
  await until(
    () => b.f.bodies[1].pos.x < 7 && b.f.bodies[1].cd.basic > 0,
    "two sticks",
  );
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await b.p.locator("#e").tap();
  await until(() => b.f.bodies[1].mark > 0, "touch mark");
  if (motionCheck) {
    await expectPaint(b.p, "stroke", "#b72953");
    await b.p.locator("#dodge").tap();
    await until(() => b.f.bodies[1].cd.dodge > 0, "touch dodge");
    await expectPaint(b.p, "stroke", "#102239", [0.12, 0.09]);
    console.log("static Mark and dashed dodge drawn in reduced mode");
  }
  await shot(b.p, "phone");
  await b.p.setViewportSize({ width: 640, height: 360 });
  await checkPhone(b.p);
  await shot(b.p, "landscape");
  const seat = b.f.me;
  b.f = null;
  await b.p.reload();
  await until(() => b.f?.phase === "fight" && b.f.me === seat, "rejoin");
  console.log("rejoined", seat);
  let previousLayout;
  for (let round = 1; round <= 3; round++) {
    previousLayout = await inspectLayout([a, b], "duel", round, previousLayout);
    await until(() => a.f.phase === "fight" && a.f.round === round, "round");
    if (motionCheck && round === 1) {
      // Let the authoritative zone enter the narrowing phase; verify both
      // paint palettes and hatching while clients see the same server tick/zone.
      await until(() => a.f.t >= 410 && b.f.t >= 410, "zone narrowing", 25000);
      await expectPaint(a.p, "fillRect", "#ac21465c");
      await expectPaint(b.p, "fillRect", "#ac21461c");
      await expectPaint(a.p, "stroke", "#99254288");
      await expectPaint(b.p, "stroke", "#99254299");
      await expectPaint(a.p, "strokeRect", "#b51c43", [0.36, 0.14]);
      await expectPaint(b.p, "strokeRect", "#b51c43", [0.36, 0.14]);
      await shot(a.p, "motion-standard-zone");
      await shot(b.p, "motion-reduced-zone");
      console.log(
        "standard/reduced zone fill, hatching and dashed boundary drawn",
      );
    }
    const sign = round % 2 ? 1 : -1,
      key = sign > 0 ? "d" : "a";
    const box = await a.p.locator("#board").boundingBox();
    await a.p.mouse.move(
      box.x + box.width * (0.5 + sign * 0.38),
      box.y + box.height * 0.5,
    );
    await a.p.mouse.down();
    await a.p.keyboard.down(key);
    await until(() => sign * a.f.bodies[0].pos.x >= 1.6, "move");
    await a.p.keyboard.up(key);
    await a.p.keyboard.press("q");
    await until(() => a.f.bodies[0].cd.q > 0, "cast");
    if (motionCheck && round === 1) {
      await expectPaint(a.p, "fill", "#ff882245");
      await expectPaint(b.p, "fill", "#ff882218");
      await expectPaint(a.p, "fill", "#be344c60");
      await expectPaint(b.p, "fill", "#be344c22");
      await expectPaint(a.p, "stroke", "#b53526", [0.23, 0.14]);
      await expectPaint(b.p, "stroke", "#b53526", [0.23, 0.14]);
      await expectPaint(a.p, "stroke", "#ae2547", []);
      await expectPaint(b.p, "stroke", "#ae2547", []);
      console.log(
        "standard/reduced cast and active pool actual paint, dashed cast",
      );
    }
    if (round === 1) await shot(a.p, "duel");
    await sleep(700);
    await a.p.keyboard.press("e");
    await until(
      () => a.f.phase === "draft" || a.f.phase === "end",
      "round result",
      52000,
    );
    await a.p.mouse.up();
    console.log("round", round, a.f.t, a.f.message, a.f.wins);
    assert.equal(a.f.wins[0], round);
    if (round === 3) break;
    if (round === 1) await shot(a.p, "draft");
    await Promise.all(
      [a, b].map(({ p }) => p.locator("#panel button").first().click()),
    );
  }
  await shot(a.p, "result");
  await a.p.getByText("Rematch").click();
  await until(() => a.f.phase === "lobby" && !a.f.wins[0], "fresh lobby");
}
// Use the clear central lane, then aim at the original spawn in this row.
// Drive the game exclusively through browser input. Snapshots are observations.
async function advanceAndFire({ p }, index, round) {
  const sign = round % 2 ? 1 : -1;
  const row = index === 0 ? -1 : 1;
  const actor = players[index];
  const horizontal = sign > 0 ? "d" : "a";
  // Stop and observe the accepted position after releasing vertical input.
  // The old one-sided test could pass after overshooting the 1.2-unit
  // center passage, especially with Swiftstep or delayed browser callbacks.
  for (let attempt = 0; attempt < 12; attempt++) {
    const z = actor.f.bodies[index].pos.z;
    if (Math.abs(z) <= 0.4) break;
    const vertical = z > 0 ? "w" : "s";
    await p.keyboard.down(vertical);
    await sleep(80);
    await p.keyboard.up(vertical);
    await sleep(160);
  }
  assert(
    Math.abs(actor.f.bodies[index].pos.z) <= 0.4,
    "settled center lane " + JSON.stringify(actor.f.bodies[index].pos),
  );
  await p.keyboard.down(horizontal);
  try {
    await until(
      () => actor.f.bodies[index].pos.x * sign >= 5.35,
      "cross pillars",
      motionCheck ? 10000 : 6000,
    );
  } catch (e) {
    console.error("cross position", actor.f.bodies[index].pos, actor.f.walls);
    throw e;
  } finally {
    await p.keyboard.up(horizontal);
  }
  const box = await p.locator("#board").boundingBox();
  await p.mouse.move(
    box.x + box.width * (0.5 + (sign * 8) / 26),
    box.y + box.height * (0.5 + (row * 2) / 19.5),
  );
  await p.mouse.down();
  await until(() => actor.f.bodies[index].cd.basic > 0, "basic attack");
  await p.keyboard.press("e");
  await until(() => actor.f.bodies[index].cd.e > 0, "team ability");
}
// Lock one teammate at a time so the same server decision can be checked
// from both teams before the final choice advances the round.
async function teamDraft(round, picks) {
  const [a, b, c, d] = players;
  const card = (i) =>
    players[i].p.locator("#panel button").nth((i + round) % 3);
  const offers = players.map(({ f }) => f.offer);
  const builds = a.f.seats.map((s) => s.build);
  const orientation = round === 1 ? "portrait" : "landscape";
  await card(0).focus();
  const focused = await card(0).elementHandle();
  await card(2).click();
  await until(() => players.every(({ f }) => f.seats[2].locked), "first lock");
  players.forEach(({ f }, i) => {
    assert.deepEqual(f.offer, offers[i]);
    assert.equal(f.pick, i === 2 ? picks[2] : undefined);
    assert.equal(f.allyPick, i === 0 ? picks[2] : undefined);
    assert(f.seats.every((s) => !("offer" in s) && !("pick" in s)));
    assert.deepEqual(
      f.seats.map((s) => s.build),
      builds,
    );
  });
  await card(3).click();
  await until(() => players.every(({ f }) => f.seats[3].locked), "second lock");
  await Promise.all(
    players.map(async ({ p, f }, i) => {
      const ally = i < 2 ? picks[i + 2] : undefined;
      assert.equal(f.allyPick, ally);
      const status = p.locator("#draft-ally");
      await status
        .filter({ hasText: ally ? ally + " locked" : "Choosing" })
        .waitFor();
      assert(await p.locator("#team-builds").isHidden());
    }),
  );
  assert(
    await focused.evaluate(
      (el) => el.isConnected && document.activeElement === el,
    ),
  );
  await focused.dispose();
  const panel = await b.p.locator("#panel").evaluate((el) => {
    const info = el.querySelector("#draft-ally").getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return {
      height: el.clientHeight,
      content: el.scrollHeight,
      allyVisible: info.bottom <= box.bottom && info.top >= box.top,
      buttons: [...el.querySelectorAll("button")].map(
        (x) => x.getBoundingClientRect().height,
      ),
    };
  });
  assert.equal(panel.buttons.length, 3);
  assert(panel.buttons.every((h) => h >= 44));
  console.log("private picks, stable focus", orientation, panel);
  await Promise.all([
    shot(a.p, "team-focus-" + round),
    shot(b.p, "team-draft-" + orientation),
  ]);
  await a.p.keyboard.press("Enter");
  await until(
    () => a.f.pick === picks[0] && c.f.allyPick === picks[0],
    "keyboard lock",
  );
  assert.equal(d.f.allyPick, undefined);
  await card(1).tap();
}

async function committedBuilds(round) {
  const [a, b] = players;
  const orientation = round === 1 ? "portrait" : "landscape";
  await Promise.all(
    players.map(async ({ p, f }) => {
      assert.equal(f.phase, "countdown");
      assert.equal(f.allyPick, undefined);
      assert.equal(f.pick, undefined);
      assert.deepEqual(f.offer, []);
      const strip = p.locator("#team-builds");
      await strip.waitFor();
      const rows = await strip
        .locator("p")
        .evaluateAll((nodes) =>
          nodes.map((el) => [
            el.firstChild.textContent,
            el.lastChild.textContent,
          ]),
        );
      const expected = [0, 2, 1, 3].map((i) => {
        const s = f.seats[i];
        return [
          (f.me === s.seat ? "You" : s.name) + " · " + s.hero,
          deck
            .filter((card) => s.build[card])
            .map((card) => card + " ×" + s.build[card])
            .join(" · "),
        ];
      });
      assert.deepEqual(rows, expected);
      const size = await strip.evaluate((el) => ({
        width: el.clientWidth,
        height: el.clientHeight,
        content: el.scrollHeight,
        overflow: el.scrollWidth - el.clientWidth,
        clear:
          el.getBoundingClientRect().bottom <=
          document.querySelector("#board").getBoundingClientRect().top,
      }));
      assert.equal(size.overflow, 0);
      assert(size.clear);
      if (p === b.p) console.log("committed builds", orientation, size);
    }),
  );
  await Promise.all([
    a.p.screenshot({ path: "test-results/team-builds-" + round + ".png" }),
    b.p.screenshot({
      path: "test-results/team-builds-" + orientation + ".png",
    }),
  ]);
}
async function teamMatch(a, b) {
  const c = await start(false),
    d = await start(false);
  await choose(c, "Lumen");
  await choose(d, "Cairn");
  await b.p.setViewportSize({ width: 360, height: 640 });
  await ready();
  assert.deepEqual(
    a.f.seats.map((p) => p.team),
    [0, 1, 0, 1],
  );
  await shot(a.p, "teams");
  let previousLayout;
  for (let round = 1; round <= 3; round++) {
    previousLayout = await inspectLayout(
      players,
      "teams",
      round,
      previousLayout,
    );
    await until(
      () => players.every((x) => x.f.phase === "fight" && x.f.round === round),
      "team round",
    );
    if (round === 2) await b.p.setViewportSize({ width: 640, height: 360 });
    await b.p.locator("#team-builds").waitFor({ state: "hidden" });
    await checkPhone(b.p);
    await Promise.all([
      advanceAndFire(a, 0, round),
      advanceAndFire(c, 2, round),
    ]);
    if (motionCheck && round === 1) {
      await expectPaint(a.p, "stroke", "#3d69cf", []);
      await expectPaint(b.p, "stroke", "#3d69cf", []);
      await expectPaint(a.p, "fill", "#ffffff44");
      // Reduced mode keeps the shield stroke but not the tinted fill.
      const reducedFill = await b.p.evaluate(() => {
        const c = document.createElement("canvas").getContext("2d");
        c.fillStyle = "#ffffff44";
        return window.motionWitness().includes("fill|" + c.fillStyle + "|");
      });
      assert.equal(reducedFill, false);
      console.log(
        "standard shield fill and both static shield outlines; reduced has no tint",
      );
    }
    if (round === 1) await shot(a.p, "team-combat");
    const phase = round === 3 ? "end" : "draft";
    await until(
      () => players.every((x) => x.f.phase === phase),
      "team result",
      52000,
    );
    await Promise.all([a.p.mouse.up(), c.p.mouse.up()]);
    for (const player of players) assert.deepEqual(player.f.wins, [round, 0]);
    console.log("teams", round, a.f.t, a.f.message, a.f.wins);
    if (phase === "end") break;
    if (round === 1) await shot(a.p, "team-draft");
    const picks = players.map(({ f }, i) => f.offer[(i + round) % 3]);
    await teamDraft(round, picks);
    await until(
      () => players.every((x) => x.f.round === round + 1),
      "apply cards",
    );
    players.forEach(({ f }, i) => {
      const seat = f.seats.find((s) => s.seat === f.me);
      assert(seat.build[picks[i]] > 0);
      assert.equal(
        Object.values(seat.build).reduce((n, x) => n + x, 0),
        round,
      );
    });
    console.log("picks", picks);
    await committedBuilds(round);
  }
  await shot(a.p, "team-result");
  await a.p.getByText("Rematch").click();
  const fresh = () =>
    players.every(
      ({ f }) =>
        f.phase === "lobby" &&
        f.round === 0 &&
        f.seats.length === 4 &&
        f.wins.every((x) => x === 0) &&
        f.seats.every(
          (s) => !s.ready && !s.active && !Object.keys(s.build).length,
        ),
    );
  await until(fresh, "four-player reset");
  console.log("all four reset");
  const admin = await a.p.context().newPage();
  await admin.goto(dash);
  await ready();
  const sockets = players.map(({ p }) =>
    p.waitForEvent("websocket", { timeout: 15000 }),
  );
  const status = await admin.evaluate(
    async (url) =>
      (
        await fetch(url, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
      ).status,
    api + "/api/servers/rift-rivals/restart",
  );
  assert.equal(status, 200);
  await Promise.all(sockets);
  await until(fresh, "restart and reconnect");
  assert(players.every(({ f }) => f.seats.every((s) => s.hero === "Cairn")));
  console.log("restart", status, "four clients reconnected in a fresh lobby");
  await admin.close();
}
try {
  const a = await start(true),
    b = await start(false, true);
  await choose(a, "Glint");
  await choose(b, "Slip");
  if (!process.argv.includes("--teams")) await duel(a, b);
  await teamMatch(a, b);
  assert.deepEqual(errors, []);
} finally {
  for (const player of players)
    if (player.p && !player.p.isClosed()) await player.p.close();
  await browser.close();
}
