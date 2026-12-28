# Cloudflare Free and Wrangler

Cinco uses one **assets-only Worker** for the dashboard and every game's browser files. Wrangler creates an exact [Custom Domain and certificate](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#certificates) per hostname. This covers nested names like `hex-panic.cinco.kleveland.dev` without purchasing Advanced Certificate Manager.

One outbound [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/) connects `cinco-api.kleveland.dev` to the VM. The API keeps the Discord cookie on its own host. Only the dashboard can make administrative browser requests. A game can check its session and open its own authenticated WebSocket. Client bundles are public. The VM enforces access to play.

## Budget

[Static asset requests are free and unlimited](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/). Cinco has no dynamic Worker handler. The gateway, Discord, SQLite, agent queue and 30 Hz game loops stay on the VM. There are no KV, D1, R2, Durable Object, Queues or paid build dependencies.

| Resource                                                                                                 |           Cloudflare Free | Cinco guard                                           |
| -------------------------------------------------------------------------------------------------------- | ------------------------: | ----------------------------------------------------- |
| [Workers per account](https://developers.cloudflare.com/workers/platform/limits/)                        |                       100 | One for Cinco, projected account total ≤95            |
| [Custom Domains per zone](https://developers.cloudflare.com/workers/platform/limits/#routes-and-domains) |                       100 | Dashboard + up to 74 games, projected zone total ≤95  |
| [DNS records](https://developers.cloudflare.com/dns/manage-dns-records/)                                 |   200 on newer Free zones | Projected zone total ≤190, including existing records |
| [Static assets per version](https://developers.cloudflare.com/workers/platform/limits/)                  | 20,000 files, 25 MiB each | 15,000 files, 20 MiB each                             |
| [Tunnels per account](https://developers.cloudflare.com/tunnel/features/tunnels-for-platforms/)          |            1,000 included | Reuse a single tunnel, no per-game tunnel             |

These are conservative project limits. Check the dashboard before creating the first tunnel and keep the zone and Workers on Free. The preflight estimates shared capacity at deployment time. It cannot enforce billing settings, prevent changes by other projects or cover VM and domain costs.

## Publish a reviewed release

The release operator manages Cloudflare hosting, DNS, TLS and the Tunnel. Game development and PR review run separately, without Cloudflare account access.

1. Complete the [VM setup](vm.md) through the API health check. Verify the proxied `cinco-api` CNAME targets the tunnel. Leave the dashboard and game names free of conflicting records.
2. On a trusted release machine use Node 24 and `npm ci`. Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the release environment. Scope the token to the selected account and `kleveland.dev`. Grant Workers Scripts Edit, Workers Routes Edit, Zone Read and DNS Read for [Worker deployment](https://developers.cloudflare.com/workers/authorization/workers/) and inventory checks. Keep this token outside the VM, public build, PR jobs and Git.
3. Run the appropriate command below from the repository root. The [release workflow](agents.md) can do this after each VM update. Keep its token in the `production` environment, limited to `main`.

| Command                | Effect                                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| `npm run cf:check`     | Build production, test, check the asset budget and run Wrangler locally in dry-run mode. No account needed. |
| `npm run cf:preflight` | Run the checks and read Cloudflare inventory to estimate usage and reject DNS collisions.                   |
| `npm run cf:deploy`    | Repeat preflight and publish the generated configuration using the pinned Wrangler CLI.                     |

Edit `wrangler.template.json` in source control. The build emits `dist/wrangler.json` from released manifests and uploads only `dist/public`. Local previews include prototypes and omit the deployment configuration. After a release inspect the Custom Domains, test Discord login and join a live game. When retiring a game, review stale DNS and certificates before removing any unused resources.
