import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import express from "express";
import { handoff, queue } from "../apps/gateway/queue.ts";

test("Admin queue changes start the handoff, but the workflow's own do not", async (t) => {
  let starts = 0;
  const app = express();
  app.use(express.json(), (req, res, next) => {
    res.locals.agent = req.headers["x-agent"] === "1";
    next();
  });
  app.use(
    queue(new DatabaseSync(":memory:"), async () => {
      starts++;
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const send = async (method, path, body, agent = "0") =>
    (
      await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method,
        headers: { "Content-Type": "application/json", "x-agent": agent },
        body: JSON.stringify(body),
      })
    ).status;
  const idea = { title: "Squish", brief: "Boop the goo." };
  assert.equal(await send("POST", "/", { title: "x" }), 400);
  assert.equal(starts, 0);
  assert.equal(await send("POST", "/", idea), 201);
  assert.equal(starts, 1);
  assert.equal(await send("PATCH", "/1", { version: 1, pr: 7 }, "1"), 200);
  assert.equal(starts, 1);
  assert.equal(await send("PATCH", "/1", { version: 1, archived: true }), 409);
  assert.equal(starts, 1);
  assert.equal(await send("PATCH", "/1", { version: 2, archived: true }), 200);
  assert.equal(starts, 2);
});
test("Handoff dispatches the main workflow and never throws or logs the token", async (t) => {
  const logs = [];
  t.mock.method(console, "log", (...x) => logs.push(x.join(" ")));
  t.mock.method(console, "error", (...x) => logs.push(x.join(" ")));
  const calls = [];
  const reply = (status) => async (url, options) => {
    calls.push([url, options]);
    return new Response(null, { status });
  };
  await handoff(reply(204), "", "o/r");
  assert.equal(calls.length, 0, "off without a token");
  await handoff(reply(204), "secret", "o/r");
  assert.equal(
    calls[0][0],
    "https://api.github.com/repos/o/r/actions/workflows/collective.yml/dispatches",
  );
  assert.equal(calls[0][1].headers.Authorization, "Bearer secret");
  assert.deepEqual(JSON.parse(calls[0][1].body), { ref: "main" });
  await handoff(reply(403), "secret", "o/r");
  await handoff(() => Promise.reject(Error("offline")), "secret", "o/r");
  assert.deepEqual(logs, [
    "Agent handoff started",
    "Agent handoff did not start: GitHub returned 403",
    "Agent handoff did not start: offline",
  ]);
});
test("Development advances straight to Deploy and older Test items move there", async (t) => {
  Object.assign(process.env, {
    GITHUB_REPOSITORY: "o/r",
    AGENT_LOGINS: "author,reviewer",
  });
  const { queue } = await import("../apps/gateway/queue.ts?stages");
  const db = new DatabaseSync(":memory:");
  queue(db, async () => {});
  const add = db.prepare(
    "INSERT INTO ideas(title,brief,stage,pr,history) VALUES('Squish','Boop the goo.',?,?,?)",
  );
  add.run(1, 8, "[7]");
  add.run(2, 9, "[5,6]");
  add.run(4, null, "[1,2,3,4]");
  const app = express();
  app.use(
    express.json(),
    queue(db, async () => {}),
  );
  const row = (id) => ({
    ...db.prepare("SELECT stage,pr,history FROM ideas WHERE id=?").get(id),
  });
  const moved = { stage: 3, pr: null, history: "[5,6,null]" };
  const shipped = { stage: 4, pr: null, history: "[1,2,3,4]" };
  assert.deepEqual(row(2), moved);
  assert.deepEqual(row(3), shipped);
  queue(db, async () => {});
  assert.deepEqual(row(2), moved, "a restart changes nothing");

  const real = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (!String(url).startsWith("https://api.github.com/"))
      return real(url, options);
    const pr = Number(String(url).match(/pulls\/(\d+)/)[1]);
    if (String(url).includes("/reviews"))
      return Response.json([
        {
          user: { id: 2, login: "reviewer" },
          state: "APPROVED",
          commit_id: "abc",
        },
      ]);
    return Response.json({
      merged: true,
      base: { ref: "main" },
      head: { sha: "abc" },
      user: { id: 1, login: "author" },
      title: `[cinco #1 ${pr === 8 ? "Development" : "Deploy"}] Squish`,
    });
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const patch = async (body) =>
    (
      await fetch(`http://127.0.0.1:${server.address().port}/1`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    ).status;
  assert.equal(await patch({ version: 1, advance: true }), 200);
  assert.deepEqual(row(1), { stage: 3, pr: null, history: "[7,8,null]" });
  assert.equal(await patch({ version: 2, pr: 10 }), 200);
  assert.equal(await patch({ version: 3, advance: true }), 200);
  assert.deepEqual(row(1), { stage: 4, pr: null, history: "[7,8,null,10]" });
});
