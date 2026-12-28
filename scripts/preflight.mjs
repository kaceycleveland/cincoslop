import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { sites } from "../apps/sites.ts";

export function projected(config, workers, bindings, records) {
  const names = config.routes.map((r) => r.pattern);
  const incoming = names.filter(
    (name) =>
      !bindings.some((b) => b.hostname === name && b.service === config.name),
  );
  for (const name of incoming) {
    const owner = bindings.find((b) => b.hostname === name);
    if (owner || records.some((r) => r.name === name))
      throw Error(
        `Existing hostname needs manual review: ${name} (${owner ? "owned by Worker " + owner.service : "DNS record without a Worker domain"}, ${bindings.length} Worker domains visible)`,
      );
  }
  if (
    !records.some(
      (r) =>
        r.name === sites().apiHost &&
        r.proxied &&
        r.type === "CNAME" &&
        r.content.endsWith(".cfargotunnel.com"),
    )
  )
    throw Error("Set up the proxied cinco-api Tunnel hostname first");
  // Count existing bindings until Cloudflare actually removes them.
  const totals = {
    workers:
      workers.length + Number(!workers.some((w) => w.id === config.name)),
    domains: bindings.length + incoming.length,
    records: records.length + incoming.length,
  };
  if (totals.workers > 95 || totals.domains > 95 || totals.records > 190)
    throw Error(
      "Insufficient shared free-tier headroom: " + JSON.stringify(totals),
    );
  return totals;
}
export async function preflight(config, env = process.env, request = fetch) {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: id } = env;
  if (!token || !id || !/^[0-9a-f]{32}$/i.test(id))
    throw Error(
      "Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN for the release check",
    );
  async function list(path) {
    const rows = [];
    for (let page = 1; ; page++) {
      const url = new URL("https://api.cloudflare.com/client/v4" + path);
      // Some lists do not document paging, so only ask for later pages.
      if (page > 1) url.searchParams.set("page", String(page));
      const response = await request(url, {
        headers: { Authorization: "Bearer " + token },
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok)
        throw Error(
          "Cannot read " + url.pathname + " (" + response.status + ")",
        );
      const data = await response.json();
      if (!data.success || !Array.isArray(data.result))
        throw Error("Invalid Cloudflare API response");
      rows.push(...data.result);
      if (
        !data.result_info?.total_pages ||
        page >= data.result_info.total_pages
      ) {
        if (data.result_info?.total_count > rows.length)
          throw Error("Incomplete Cloudflare list: " + url.pathname);
        return rows;
      }
    }
  }
  const zones = await list("/zones?name=kleveland.dev&account.id=" + id);
  const zone = zones.find(
    (z) =>
      z.name === "kleveland.dev" &&
      z.account.id === id &&
      z.status === "active",
  );
  if (!zone)
    throw Error("No active kleveland.dev zone in the selected account");
  const [workers, domains, records] = await Promise.all([
    list("/accounts/" + id + "/workers/scripts"),
    list("/accounts/" + id + "/workers/domains"),
    list("/zones/" + zone.id + "/dns_records?per_page=100"),
  ]);
  return projected(
    config,
    workers,
    domains.filter((d) => d.zone_name === zone.name),
    records,
  );
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = JSON.parse(await readFile("dist/wrangler.json", "utf8"));
  console.log(
    "Projected account Workers, zone Custom Domains and DNS records",
    await preflight(config),
  );
}
