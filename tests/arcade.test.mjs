import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { WebSocket } from "ws";
import { reviewed as verify } from "../apps/gateway/queue.ts";
import { rules as orbit } from "../games/orbit-bump/rules.ts";
import { rules as hex } from "../games/hex-panic/rules.ts";
import { hexes } from "../packages/arena/model.ts";

test("Review requires a matching merged PR and independent approval of current head", async () => {
  const reviewed = (item, request) =>
    verify(item, request, ["author", "reviewer"]);
  const item = { id: 21, stage: 1, pr: 1 };
  const pr = {
    merged: true,
    base: { ref: "main" },
    title: "[cinco #21 Development] Findings",
    user: { id: 5, login: "author" },
    head: { sha: "abc" },
  };
  const review = {
    user: { id: 6, login: "reviewer" },
    state: "APPROVED",
    commit_id: "abc",
  };
  const mock = (votes) => async (url) =>
    Response.json(url.includes("/reviews") ? votes : pr);
  assert.equal(await reviewed(item, mock([review])), true);
  for (const votes of [
    [],
    [{ ...review, user: { id: 9, login: "unlisted" } }],
    [{ ...review, user: pr.user }],
    [{ ...review, commit_id: "old" }],
    [review, { ...review, state: "CHANGES_REQUESTED" }],
  ]) {
    assert.equal(await reviewed(item, mock(votes)), false);
  }
  const lead = { ...review, user: { id: 7, login: "Lead" } };
  const led = (votes) =>
    verify({ ...item, coordinator: "lead" }, mock(votes), [
      "author",
      "reviewer",
      "lead",
    ]);
  assert.equal(await led([review]), false, "coordinator has not signed off");
  assert.equal(await led([review, lead]), true);
  assert.equal(
    await led([review, { ...lead, state: "CHANGES_REQUESTED" }]),
    false,
  );
  pr.user.login = "lead";
  assert.equal(await led([review]), true, "coordinator authored it");
  pr.user.login = "author";
  pr.merged = false;
  assert.equal(await reviewed(item, mock([review])), false);
});
test("Orbit applies a dash impulse and shrinks the ring", () => {
  const a = { x: 0, z: 0, power: 0.1, vx: 10, vz: 0, alive: true };
  const b = { ...a, power: 0, x: 1, vx: 0 };
  const floor = orbit.reset();
  orbit.step(floor, [a, b], 0, 1 / 30);
  assert.ok(b.vx > 10);
  orbit.step(floor, [b], 49, 1 / 30);
  assert.equal(b.alive, false);
});
test("Hex tiles fall after a delay and a leap clears a missing tile", () => {
  const floor = hex.reset(),
    p = { ...hexes[0], alive: true, power: 0 };
  hex.step(floor, [p], 0, 0.1);
  assert.equal(floor.tiles[0], 1);
  p.power = 0.1;
  hex.step(floor, [p], 1, 1);
  assert.ok(p.alive);
  p.power = 0;
  hex.step(floor, [p], 1.1, 0.1);
  assert.equal(p.alive, false);
});
test(
  "Gateway, access controls, queue, subdomains and multiplayer lifecycle",
  { timeout: 25000 },
  async (t) => {
    const token = "a".repeat(40);
    const gateway = spawn(process.execPath, ["dist/gateway.mjs", "--local"], {
      env: {
        ...process.env,
        NODE_ENV: "test",
        AGENT_TOKEN: token,
        AGENT_LOGINS: "builder,reviewer",
        LOCAL_DB: ":memory:",
        PORT: "18341",
        LOCAL_GAME_PORT: "19420",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const root = "api.cinco.localhost:18341",
      origin = "http://cinco.localhost:18341";
    const slug = "orbit-bump",
      game = slug + ".cinco.localhost:18341";
    // Connect to loopback with an explicit Host header, even on CI without wildcard DNS.
    async function send(
      path,
      cookie = "",
      body,
      host = root,
      source = origin,
      auth = "",
    ) {
      const { request } = await import("node:http");
      return new Promise((resolve, reject) => {
        const req = request(
          {
            hostname: "127.0.0.1",
            port: 18341,
            path,
            method: body
              ? path.startsWith("/api/ideas/")
                ? "PATCH"
                : "POST"
              : "GET",
            headers: {
              host,
              origin: source,
              cookie,
              authorization: auth,
              "content-type": "application/json",
            },
          },
          (res) => {
            let data = "";
            res.on("data", (part) => (data += part));
            res.on("end", () =>
              resolve({
                code: res.statusCode,
                cookie: res.headers["set-cookie"]?.[0].split(";")[0],
                to: res.headers.location,
                json: () => JSON.parse(data),
              }),
            );
          },
        );
        req.on("error", reject);
        req.end(JSON.stringify(body));
      });
    }
    const sockets = [];
    let admin;
    t.after(async () => {
      for (const ws of sockets) ws.terminate();
      if (admin && gateway.exitCode === null)
        await send("/api/servers/" + slug + "/stop", admin, {});
      gateway.kill();
    });
    await once(gateway.stdout, "data");
    admin = (await send("/auth/login")).cookie;
    const player = (await send("/auth/login?role=player")).cookie;
    const start = "/api/servers/" + slug + "/start";
    assert.equal((await send(start, player, {})).code, 403);
    assert.equal(
      (await send("/api/maintenance", player, { enabled: true })).code,
      403,
    );
    assert.equal(
      (await send(start, admin, {}, root, "http://" + game)).code,
      403,
    );
    assert.equal((await send("/api/ideas", player)).code, 403);
    assert.equal((await send("/", admin, undefined, "evil." + root)).code, 404);
    assert.equal(
      (await send("/api/session", "", undefined, root, "http://" + game)).code,
      401,
    );
    assert.equal(
      (
        await send(
          "/api/session",
          admin,
          undefined,
          root,
          "https://untrusted.example",
        )
      ).code,
      403,
    );
    assert.equal(
      (await send("/api/dashboard", admin, undefined, root, "http://" + game))
        .code,
      403,
    );
    const idea = { title: "Going up", brief: "Race to the top." };
    assert.equal((await send("/api/ideas", admin, idea)).code, 201);
    const agent = "Bearer " + token;
    assert.equal(
      (await send("/api/ideas", "", undefined, root, "", agent)).json()[0]
        .title,
      idea.title,
    );
    assert.equal(
      (
        await send(
          "/api/ideas/1",
          "",
          { version: 1, archived: true },
          root,
          "",
          agent,
        )
      ).code,
      403,
    );
    const patch = async (body, auth = agent) =>
      (
        await send(
          "/api/ideas/1",
          auth ? "" : admin,
          body,
          root,
          auth ? "" : origin,
          auth,
        )
      ).code;
    const claim = { version: 1, coordinator: "builder", cursor: 9 };
    assert.equal(await patch({ ...claim, coordinator: "stranger" }), 409);
    assert.equal(await patch({ version: 1, coordinator: null }), 403);
    assert.equal(await patch(claim), 200);
    assert.equal(await patch({ version: 2, coordinator: null }, ""), 200);
    const [released] = (await send("/api/ideas", admin)).json();
    assert.equal(released.coordinator, null);
    assert.equal(released.cursor, 9);
    assert.equal(await patch({ version: 3, pr: 42 }), 200);
    assert.equal(
      (await send("/api/ideas/1", admin, { version: 1, archived: true })).code,
      409,
    );
    assert.equal(
      (await send("/api/ideas/1", admin, { version: 4, archived: true })).code,
      200,
    );
    assert.equal((await send(start, admin, {})).code, 200);
    async function join(cookie) {
      assert.equal(
        (await send("/api/session", cookie, undefined, root, "http://" + game))
          .code,
        200,
      );
      return cookie;
    }
    function connect(cookie) {
      const ws = new WebSocket("ws://127.0.0.1:18341/socket", {
        headers: { host: root, cookie, origin: "http://" + game },
      });
      sockets.push(ws);
      return ws;
    }
    async function denied(cookie, source, host = root) {
      const rejected = new WebSocket("ws://127.0.0.1:18341/socket", {
        headers: { host, cookie, origin: source },
      });
      sockets.push(rejected);
      await once(rejected, "error");
    }
    await denied("", "http://" + game);
    await denied(admin, origin);
    await denied(admin, "http://" + game, "unknown.cinco.localhost:18341");
    const first = await join(player);
    assert.equal(
      (await send("/api/maintenance", admin, { enabled: true })).code,
      200,
    );
    assert.equal((await once(connect(first), "close"))[0], 4005);
    assert.equal(
      (await send("/api/maintenance", admin, { enabled: false })).code,
      200,
    );
    const ws = connect(first);
    await once(ws, "message");
    assert.equal((await once(connect(first), "close"))[0], 4002);
    for (let i = 1; i < 10; i++)
      await once(
        connect(await join((await send("/auth/login?role=player")).cookie)),
        "message",
      );
    assert.equal((await once(connect(await join(admin)), "close"))[0], 4003);
    const [frame] = await once(ws, "message");
    assert.equal(JSON.parse(frame).players.length, 10);
    assert.equal((await send("/auth/logout", player, {})).code, 200);
    assert.equal(
      (await send("/api/session", first, undefined, root, "http://" + game))
        .code,
      401,
    );
    assert.equal((await once(ws, "close"))[0], 4001);
    assert.equal(
      (await send("/api/servers/" + slug + "/restart", admin, {})).code,
      200,
    );
    assert.equal(
      (await send("/api/dashboard", player)).json().ideas,
      undefined,
    );
  },
);
