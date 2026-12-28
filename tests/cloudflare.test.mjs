import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { budget, checkLimits } from "../scripts/cloudflare.mjs";
import { projected, preflight } from "../scripts/preflight.mjs";
const read = async (name) => JSON.parse(await readFile("dist/" + name, "utf8"));
const config = await read("wrangler.json");
const tunnel = {
  name: "cinco-api.kleveland.dev",
  type: "CNAME",
  content: "example.cfargotunnel.com",
  proxied: true,
};
test("Only static assets and released Custom Domains ship to Cloudflare", async () => {
  const games = await read("catalog.json");
  assert.equal(config.main, undefined);
  assert.deepEqual(config.assets, { directory: "./public" });
  assert.equal(config.workers_dev, false);
  assert.deepEqual(config.routes, [
    { pattern: "cinco.kleveland.dev", custom_domain: true },
    ...games.map(({ slug }) => ({
      pattern: slug + ".cinco.kleveland.dev",
      custom_domain: true,
    })),
  ]);
  assert.throws(
    () => checkLimits(Array(budget.domains + 1), []),
    /Domain budget/,
  );
  assert.throws(() => checkLimits([], Array(budget.files + 1)), /file budget/);
  assert.throws(
    () => checkLimits([], [{ name: "big", size: budget.bytes + 1 }]),
    /Oversized/,
  );
});
test("Preflight counts prior deployments once and refuses collisions or exhausted shared quotas", () => {
  const hostname = config.routes[0].pattern;
  const existing = [{ hostname, service: config.name }];
  const n = config.routes.length;
  assert.deepEqual(
    projected(config, [{ id: config.name }], existing, [
      tunnel,
      { name: hostname },
    ]),
    { workers: 1, domains: n, records: n + 1 },
  );
  assert.throws(
    () => projected(config, [], [], [{ name: hostname }, tunnel]),
    /manual review/,
  );
  assert.throws(() => projected(config, [], [], []), /Tunnel/);
  assert.throws(
    () => projected(config, Array(95).fill({}), [], [tunnel]),
    /headroom/,
  );
  assert.throws(
    () => projected(config, [], Array(95).fill({}), [tunnel]),
    /headroom/,
  );
  assert.throws(
    () => projected(config, [], [], [tunnel, ...Array(189).fill({})]),
    /headroom/,
  );
});
test("Read-only release check follows pagination and fails closed on API failures", async () => {
  const id = "a".repeat(32);
  const env = { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: "local-test" };
  const mock = async (url, init) => {
    assert.equal(init.method, undefined);
    if (url.pathname.endsWith("/zones"))
      return Response.json({
        success: true,
        result: [
          {
            id: "zone",
            name: "kleveland.dev",
            status: "active",
            account: { id },
          },
        ],
      });
    if (url.pathname.endsWith("/dns_records"))
      return Response.json({
        success: true,
        result_info: { total_pages: 2 },
        result: [url.searchParams.get("page") === "2" ? tunnel : {}],
      });
    // Cloudflare does not document a page parameter for Worker domains.
    if (url.pathname.endsWith("/domains") && !url.searchParams.has("page"))
      return Response.json({
        success: true,
        result: [
          {
            hostname: config.routes[0].pattern,
            service: config.name,
            zone_name: "kleveland.dev",
          },
          {
            hostname: "other.example",
            service: "x",
            zone_name: "other.example",
          },
        ],
      });
    return Response.json({ success: true, result: [] });
  };
  const totals = await preflight(config, env, mock);
  assert.equal(totals.domains, config.routes.length);
  assert.equal(totals.records, config.routes.length + 1);
  await assert.rejects(
    preflight(config, env, async (url, init) =>
      url.pathname.endsWith("/scripts")
        ? Response.json({
            success: true,
            result: [],
            result_info: { total_count: 3 },
          })
        : mock(url, init),
    ),
    /Incomplete/,
  );
  await assert.rejects(
    preflight(config, env, async () => new Response(null, { status: 403 })),
    /Cannot read/,
  );
});
