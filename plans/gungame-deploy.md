# Gungame — Deploy candidate (human-only merge)

Workshop [Deploy issue #25](https://github.com/kaceycleveland/cincoslop/issues/25) · [Planning #20](https://github.com/kaceycleveland/cincoslop/pull/20) · [Development #22](https://github.com/kaceycleveland/cincoslop/pull/22) · [Test #24](https://github.com/kaceycleveland/cincoslop/pull/24) · [Test report](gungame-playtest.md).

Candidate base: merged Test `6d7759cd6d01cf4176540e71b746e16f8e85f4c2`. Promotion only: move ten reviewed files from `prototypes/gungame/` to `games/gungame/` including all three regression files. No duplicate preview slug. Add exactly the Gungame workspace and its link to the existing npm lockfile; no new third-party dependencies, no changes to gateway, controller, database, credentials, workflows or release configuration. This candidate has not been deployed. **Agents must never merge this PR.** The maintainer decides release after independent review and the human playtest/real-device checks below.

## Local verification and footprint

Actual clean cloud Node 24.24.0/npm 11.21.3 results:

| Check                                                                                                   | Actual result                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm install --package-lock-only --ignore-scripts --offline`                                            | Exit 0; exactly two added workspace records (game and link), no other lock changes.                                                                                                                                                                                                                  |
| `npm ci`                                                                                                | Exit 0 with existing npm proxy/install-script warnings; no new dependency versions.                                                                                                                                                                                                                  |
| `npm run format`                                                                                        | Exit 0; unrelated prior Spider Tag table formatting omitted. All ten moved source blobs still exact.                                                                                                                                                                                                 |
| `npm run cf:check`                                                                                      | Exit 0; all 48 tests passed, zero failed, including 20 promoted Gungame tests. Built four released game manifests. Wrangler 4.177.0 dry run read 26 assets, 0.31 KiB / gzip 0.22 KiB, no bindings, dry-run exit. No deployment.                                                                      |
| `npm run test:prototypes`                                                                               | Exit 0, zero tests discovered because this prototype's tests now run under normal released tests; none removed.                                                                                                                                                                                      |
| `LOCAL_DB=:memory: npm run dev` + `GUNGAME_GATEWAY_PORT=3000 node --test games/gungame/socket.test.mjs` | Built four games; actual local authenticated synthetic gateway test 1/1, 12.32s. Admin-only start, local session/static assets, two-client elimination and respawn, reconnect/old-round rejection, abort/restart, duplicate/11th join refusal and flood/malformed refusal. Stopped the local server. |

Production local budget: **5/75 domains, 20/15000 static files, largest 560 KiB**. Generated Wrangler routes are dashboard plus four game custom domains, including `gungame.cinco.kleveland.dev`; assets directory is only `./public`. API excluded. No account inventory/DNS or actual deployment. Gungame adds 578,905 bytes of static files relative to prior three-game build. All three public game artifacts are byte-identical to Test preview; the private server bundle matches exactly after normalizing only esbuild source-path comments from `prototypes/gungame/` to `games/gungame/`. Controller build fingerprints for Hex Panic, Orbit Bump and Spider Tag unchanged.

| Gungame artifact                     |  Bytes | SHA-256                                                            |
| ------------------------------------ | -----: | ------------------------------------------------------------------ |
| `dist/public/games/gungame/app.js`   | 573407 | `9179fae31e1fc91f2501376f5e82a6aa641be9a1d185b83aa16c9ecffec37686` |
| `dist/public/games/gungame/app.css`  |   4264 | `a5139070a3ff275e83256fea50498f1f29cbc2c12a4aa65e103fb2a41fa8d5fe` |
| `dist/public/dashboard/gungame.svg`  |   1234 | `ad4e3ccc5db71bc4fca7f216681c4301b2fe20b10683a4a3bf15fb174cd1d9dd` |
| `dist/servers/gungame.mjs` (private) |  16759 | `b25861c39ba3d932e6f96e3885bf1984a6fdc3e5a4dcc65b3c73f14fb6bc0b54` |

Prior author actual Windows Chrome 159 (two separate browser contexts, portable Node 24) tested identical runtime source and verified the complete four-minute timed result, keyboard/drag, mobile-emulated touch, elimination/respawn and reset, zero page errors. This promotion has no runtime changes and exact preview asset parity. No new browser-native run on this Deploy head is claimed. An independent reviewer must review the exact promotion and a human settles the pending checks before merging.

## How to playtest before merging (human maintainer)

```sh
gh pr checkout <Deploy PR number>
npm ci
npm run dev
```

Open `http://cinco.localhost:3000` and choose **Local admin** to start Gungame. In a separate browser profile/private context, choose **Player**; open Gungame in both. Use WASD/arrows and mouse drag or Lock Aim; FIRE/Space, with touch stick/drag/FIRE on a phone. Each elimination upgrades one of 15 fictional weapons. Confirm both clients agree on progress, respawn, timed or final-rung result, and next-round reset. Test desktop pointer lock and Escape, real OS focus changes, physical touch move/look/fire/cancel/release, portrait/landscape readability and rejoin. For human fun, play at least three rounds with two or more actual friends per the [rubric](../docs/playtest.md), observe stalls, frustration, laughter, time to first elimination, final-rung pacing and voluntary rematch. Previously actual scripted Chrome round timed out at 1/15 rather than a 15-rung finish; all 15 advances are deterministically covered, not a human balance claim. Don't imply that a timed test demonstrates fun or physical-device support.

**Pending human before merge:** physical mobile/desktop device controls (pointer lock, actual OS blur/focus, touch), real group pacing/fun and timed/15-rung completion experience. Hold release for failures. No actual Discord identity, DNS/TLS, VM start/stop or production connectivity has been tested.

## Human release verification and rollback

Only the authorized release operator follows the existing [VM](../docs/vm.md) and [Cloudflare](../docs/cloudflare.md) procedure from the same approved commit. Check Free-account shared capacity, exact Custom Domain availability and release preflight, then human merges the Deploy PR. Confirm **Publish release** green and VM health from the same commit; verify dashboard discovery at `cinco.kleveland.dev`, authenticated game session at `gungame.cinco.kleveland.dev`, valid TLS and Discord sign-in with two actual authorized identities, player cap, admin-only Start/Stop/restart and one full round. New entry begins offline until administrator starts it. No separate Worker or tunnel; game server remains VM-only. Do not expose direct game port or credentials.

For a failed release, stop the affected game through authorized dashboard controls and have the operator revert the Deploy merge through a reviewed GitHub PR; the existing update/publish system restores the previous release. Confirm prior games still work and gateway health, preserve database/state, no schema changes in this PR. If Gungame's retired Custom Domain remains, authorized operator checks stale DNS/certificate records under existing procedures. Agents neither deploy, touch infrastructure nor merge this PR.
