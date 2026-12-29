# Poopy Scoopy — Deploy candidate (human-only merge)

[Workshop Deploy #34](https://github.com/kaceycleveland/cincoslop/issues/34) · [Planning #28](https://github.com/kaceycleveland/cincoslop/pull/28) · [Development #30](https://github.com/kaceycleveland/cincoslop/pull/30) · [Test #33](https://github.com/kaceycleveland/cincoslop/pull/33) · [Reviewed helper #32](https://github.com/kaceycleveland/cincoslop/pull/32) · [Test report](poopy-scoopy-playtest.md).

Base is merged Test `29c3a324f234d9fe1fdf2b229a71552eafcfbe5e`. Move all ten reviewed prototype files to `games/poopy-scoopy/`, nine byte-for-byte and the socket regression with only its two server paths changed and formatted. Include JohnnyTNguyen's independently reviewed helper `seeded-rounds.test.mjs` from exact same-repository commit `d5e7ed11e2ee384082f932dcedc89ecab9e30549`, blob `de96f79de645853a3da522a6afbee767d6ffab06`; it was approved in #32 after Test #33 merged, so carry the contribution into this promotion instead of reopening Test. No duplicate prototype slug. Root package lock adds only the existing game workspace and its link. No runtime gameplay, dependency versions, gateway, controller, database, workflows, credentials, infrastructure or other games changed. **Human maintainer alone merges the Deploy PR. No actual deployment performed.**

## Local verification and footprint

Actual fresh isolated Node 24.24.0/npm 11.21.3, December 29 UTC:

- `npm install --package-lock-only --ignore-scripts --cache ../poopy-deploy-npm-cache --no-audit --no-fund`: exit 0, only seven lockfile lines, two new workspace/link records. Lock blob `ee696dcd8c3d8ca6f64b3aa43a7dd62815c4f9d2`.
- `npm ci --cache ../poopy-deploy-npm-cache`: exit 0, 155 packages; existing npm proxy and esbuild/workerd lifecycle warnings. `npm run format`: exit 0; excluded existing unrelated Spider Tag formatting. All game runtime blobs exactly preserved; two socket server spawn paths changed, formatting only otherwise, blob `aa41fdc96e5b03e2d4e8f0f9d40e811a06cde242`.
- `XDG_CONFIG_HOME="$PWD/../poopy-deploy-xdg" npm run cf:check`: exit 0, **74 tests passed, zero failures**, includes 26 promoted Poopy Scoopy tests (22 from Test plus 4 from helper), five released game manifests built. Wrangler 4.177.0 local dry-run read 30 files, upload 0.31 KiB / gzip 0.22 KiB, no bindings. No account, release or deployment.
- `npm run test:prototypes`: exit 0, zero tests discovered because the entire prototype moved to the normal released suite. No tests removed.

Production asset budget: **6/75 domains, 23/15000 files, largest 560 KiB**. Generated exact Custom Domain `poopy-scoopy.cinco.kleveland.dev` plus dashboard and four other game domains; API excluded and only `./public` served. Catalog contains five released games and exactly one Poopy Scoopy, max ten. Local build artifacts compared against the actual Test+helper preview from the prior pass: all three public game artifacts byte-identical; private server bytes identical after normalizing only the esbuild source-path comments; build fingerprints of the other four games unchanged. New game public artifacts total 576,192 bytes.

| Artifact                                  |  Bytes | SHA-256                                                            |
| ----------------------------------------- | -----: | ------------------------------------------------------------------ |
| `dist/public/games/poopy-scoopy/app.js`   | 569331 | `933bb0a56ab6157782dfeb8a345e9154ebf89539f17d6bcc6695b69e3eb0db20` |
| `dist/public/games/poopy-scoopy/app.css`  |   4833 | `06b7b459e46288c3322cd35f2b493b6584fe2c1d5519a2edaabe005d50511e1c` |
| `dist/public/dashboard/poopy-scoopy.svg`  |   2028 | `70faa51ba16e612a3fcddc664f7024d006f23b785e9ef8e6e4f5f060d99500e6` |
| `dist/servers/poopy-scoopy.mjs` (private) |  16662 | `4375b2d049ddb55dce2ec7f6b3f2f1b2d7784367554821b9616b6c8bd1035ce9` |

## Actual local browser round on the promotion

`LOCAL_DB=:memory: PORT=18392 LOCAL_GAME_PORT=19481 npm run dev` built all five games; dashboard HTTP health check passed. Copied the exact existing [optional local browser harness](poopy-scoopy-browser-check.mjs), Git blob `1cb04ca83a7040d242b0b624db3e961bf122b236`, into an external scratch folder with playwright-core 1.66.1 and @sparticuz/chromium 158.0.1. Native headless Chromium 158.0.8127.0, independent 1100×760 desktop and 430×820 touch-emulated contexts:

- Solo touch moved 1.92 m; cancellation drift 0.00 m. Keyboard moved 2.75 m.
- Both real browser contexts played all six whistles and agreed 3–3. Eight additional authenticated synthetic WS clients joined as watchers at zero; watcher steering had no movement effect. Duplicate closed 4002 and eleventh identity 4003.
- Full ten-player rematch finished all ten whistles; every client agreed each five points, total 50, all ten winners. Desktop/mobile result screenshots inspected; readable score rows and winner message. 2,516/2,612 browser snapshots; zero page errors.
- Actual no-cookie and wrong-origin upgrades refused; non-admin stop 403, admin start/stop 200, all sockets closed. Local dev stopped; port no longer reachable. No production endpoint accessed.

This run repeated full-roster/keyboard/touch evidence, not a newly timed clean catch/bluff; prior exact Test independent reviewer actually observed both through local gateway sockets, and Development has earlier timed browser evidence of the unchanged simulation. No real human, real phone, human latency or fun claim.

## How to playtest before human merge

Use the Deploy PR's exact checkout command, Node 24, `npm ci`, `npm run dev`. Open `http://cinco.localhost:3000`, Local admin starts Poopy Scoopy; use another browser profile as Player. WASD/arrows or left touch stick to move, SPACE/PAW hold squat and early release once to bluff, SPACE/SCOOP plants a circle before the drop. Try a clean catch, fake then real squat, a late miss, role swaps, shared scores, rejoin, mid-round watcher, restart and full rematch.

**Pending human:** physical desktop/mobile controls and portrait/landscape, actual OS blur/touch cancel, three rounds with at least two friends, real latency/readability, longest idle wait, laughter/confusion and voluntary rematch, whether shadowing/faking dominates. Follow [rubric](../docs/playtest.md) and [Test report](poopy-scoopy-playtest.md); hold release for failures, retest one timing change at a time. No production identity, DNS/TLS, shared account capacity, live VM or player connectivity verified.

## Human release verification and rollback

Only the authorized maintainers follow the existing [VM](../docs/vm.md) and [Cloudflare](../docs/cloudflare.md) procedure from the same approved commit: check Free account capacity, exact Custom Domain availability and release preflight, then human merges. Confirm **Publish release** green and VM health from the same commit; check dashboard discovery at `cinco.kleveland.dev`, authenticated `poopy-scoopy.cinco.kleveland.dev`, valid DNS/TLS and Discord sign-in with two actual authorized identities, full round, non-admin denied management, admin start/stop/restart and seat cap. New game is initially offline. No new Worker, tunnel, direct public game port or credential.

If rollout fails, authorized operator stops the affected game through the dashboard and reverts the Deploy merge through a reviewed GitHub PR; existing update/publish restores prior release. Confirm prior games and gateway health; preserve state volume, no DB schema change. Authorized operator checks leftover DNS/cert records if needed. Agents never merge this PR or touch infrastructure.
