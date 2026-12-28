# Spider Tag — Deploy-stage candidate

Workshop idea [#1](https://github.com/kaceycleveland/cincoslop/issues/5) · [Planning #6](https://github.com/kaceycleveland/cincoslop/pull/6) · [Development #10](https://github.com/kaceycleveland/cincoslop/pull/10) · [Test #13](https://github.com/kaceycleveland/cincoslop/pull/13) · [Test evidence](spider-tag-playtest.md) · [Deploy issue #14](https://github.com/kaceycleveland/cincoslop/issues/14)

**Status: release HOLD.** Prepared locally on 2026-12-28 UTC from current main `d9b3e2da17e5a274052b2a591e3a5744f4a0a250` (tree `000b51d91bb95134de66877b7be37fdd88e5a223`), reconciling the frozen promotion from merged Test base `9d5487c09cb3419b9f29ff6bb11b059092976884`. The intervening owner PR #15 changed only the handoff script and its test; all 12 reviewed prototype source blob IDs match. This is a proposed production promotion, not a deployment. Required native browser/control/performance tests and human fun/device checks remain outstanding from Test; see the rubric below. A distinct reviewer must review the exact Deploy PR, and a human maintainer must settle the unmet checks before merging. Merging production paths into `main` is a release trigger; do not merge or announce this candidate as release-ready while these checks remain unresolved.

## Scope and verification

- Move all 12 files, including the three reviewed regression files, from `prototypes/spider-tag/` into `games/spider-tag/`, with no duplicate preview slug. Eleven files are byte-identical to the approved Test-stage source; the sole change is the spawned local game-server path in `socket.test.mjs`, from `prototypes/spider-tag/server.ts` to `games/spider-tag/server.ts`.
- The runtime simulation, original procedural Three.js art, client controls, metadata and server limits do not change. The root workspace glob already includes `games/*`. Offline npm lock generation added only the `games/spider-tag` package and its `node_modules/@cinco/spider-tag` workspace link; no third-party dependency versions or root configuration change.
- Production catalog build now lists Hex Panic, Orbit Bump and Spider Tag (max players 10). The assets-only Worker locally generates exactly four custom domains: dashboard `cinco.kleveland.dev`, `hex-panic.cinco.kleveland.dev`, `orbit-bump.cinco.kleveland.dev`, and new `spider-tag.cinco.kleveland.dev`. The API is not a Worker custom domain. Only the static `dist/public` directory is configured for upload; the arena server remains under `dist/servers` for the VM.
- Existing Hex Panic and Orbit Bump controller build fingerprints match the prior Test preview exactly. No shared gateway, controller, workflow, database, VM configuration or secret changes.

Actual fresh current-base results on Linux x86-64, Node 24.24.0, npm 11.21.3, synthetic local inputs only:

| Check                                                                               | Actual result                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm install --package-lock-only --ignore-scripts --offline`                        | Previously generated offline; verified byte-identical lock on current base, adding only the two workspace records.                                                                                                                             |
| `npm ci`                                                                            | Passed; 153 pinned packages installed.                                                                                                                                                                                                         |
| `npm run format` and scoped Prettier check                                          | Passed; unrelated plan-only formatting reverted.                                                                                                                                                                                               |
| `npm run test:prototypes`                                                           | Exit 0, zero tests because the sole prototype's tests were moved, not removed from test coverage.                                                                                                                                              |
| `npm run cf:check`                                                                  | TypeScript/released build and all 26 tests passed (13 promoted Spider Tag + 13 existing tests including owner handoff coverage), 0 failed/skipped, 21.711s test duration. Wrangler 4.177.0 dry run exited successfully; no bindings or upload. |
| `npm run dev` + `SPIDER_GATEWAY_PORT=18352 node --test games/spider-tag/*.test.mjs` | 13/13 passed in 22.584s; actual loopback gateway, authenticated synthetic HTTP/WS and local server start/stop. No production connection.                                                                                                       |

The first local dry-run attempt overlapped the preview build and lost its generated Wrangler config; the sequential rerun after the local server stopped passed in full. Do not run both builds against the same dist directory concurrently.

The real local round again observed two clients taking the floor/south/west and floor/north routes, one valid corner conversion, consistent taggers-win results, rotated initial tagger, then ten active clients agreeing on the same seat/serial/role roster. Duplicate and eleventh connections were refused; last-tagger departure aborted without scoring; rejoin identity serial was reset; malformed/flood/oversize peers were removed without scoring. The pure tests still cover ten complete 60-second virtual rounds, all seat rotation, exact seam reversal, top/vertex/diagonal movement, 6,000 seeded paired trajectories, simultaneous tags, grace and timeout. Gateway checks exercised missing-session refusal, invalid origin, exact game shell and static assets. They did not log into live Discord.

For repeatable local review, run `npm ci`, `npm run format`, `npm run cf:check`, and `npm run test:prototypes` from a clean candidate checkout. To repeat the optional actual local gateway test:

```sh
NODE_ENV=test LOCAL_DB=:memory: PORT=18352 LOCAL_GAME_PORT=19532 npm run dev
# In another local terminal, after health is ready:
SPIDER_GATEWAY_PORT=18352 node --test games/spider-tag/*.test.mjs
# Stop the local server after the test.
```

## Release footprint

The local candidate's production build reports **4/75 domains, 17/15000 static files, largest 558 KiB** (project guards; see [Cloudflare budget](../docs/cloudflare.md)). Wrangler read 22 asset-classified files and completed dry-run with no bindings. No account inventory, DNS collision, actual shared budget, or billing check was made; the authorized operator runs the existing release preflight before publication. The three Spider Tag static assets add 575,194 bytes; public asset hashes are unchanged from the Test preview. The separate server bundle changed only its five esbuild source-path comments from `prototypes/` to `games/`, not code.

| Candidate artifact                      |  Bytes | SHA-256                                                            |
| --------------------------------------- | -----: | ------------------------------------------------------------------ |
| `dist/public/games/spider-tag/app.js`   | 571288 | `5f3f4836b77aefa46254a3b7960062738d55a30783828126f79c690f41c7e1a1` |
| `dist/public/games/spider-tag/app.css`  |   2578 | `4a78183acaaefb259a3147a394673af6a85e80cfc2171dacf6ae69710a553275` |
| `dist/public/dashboard/spider-tag.svg`  |   1328 | `f208f768083c77a25ad4b6283e177bd0caf3a9a02096e77c9a60ea26e0eaed2d` |
| `dist/servers/spider-tag.mjs` (private) |  14302 | `d699144ffaa0da4ff14c611089d42495d2e26f607a72b789e56503a07d1671be` |

## How to playtest before the human merge

**Hold:** native rendering/control behavior, browser performance and long network soak/backpressure are untested. No reliable native browser executable was available in the test environment. Use a local development instance, not production, before the merge. The prior Test report marks real-device and human fun work pending human, not passed by automated simulation.

1. Open the local dashboard at `http://cinco.localhost:18352` from the documented loopback dev session. Use the existing local sign-in flow/admin to start Spider Tag. Join from two distinct synthetic local identities, using separate browser sessions/profiles, at the Spider Tag local subdomain. Confirm true browser rendering before treating HTTP shell success as rendering. Record browser/version, viewport/device and participant identity labels without personal data.
2. One player practices across floor and all four walls. Desktop use WASD or arrows; touch use the analog stick, including sustained drag, diagonals, lift/cancel, focus loss and rejoin. Check portrait and landscape, seam orientation, camera continuity, landmarks/labels, role icons without relying on color, top stop, floor→wall→second-wall routes and no phantom movement when controls release. Compare actual desktop and mobile dashboards for readable and usable controls.
3. With both players: one tagger starts after a 3s countdown; runner tries a different route. Touch across a valid corner converts them; both should see the same team result and personal readout, automatically replaying after 4 seconds with rotated initial tagger. Try escaping for the full minute, joining mid-round as spectator and disconnecting/reconnecting. Do not add attacks/ceiling movement.
4. Two people play at least three rounds under the [Test rubric](../docs/playtest.md), recording actual slowest wait, laugh/stuck moments, voluntary rematch and concrete change to retest if needed. If possible repeat with four to eight people. Human fun is not inferred from a scripted path. Record measured FPS (target playable 30 FPS on tested mobile browser) and observed server tick cadence with ten clients; repeat sessions, test stalled peer/backpressure and disposal/resource growth. Synthetic 10 full virtual rounds and a brief real ten-client roster are not a sustained network measurement.
5. Independently review critical cases and the exact final Deploy PR. Resolve defects or missing required evidence; do not describe untested items as passed. Record human/device/fun outcomes in the review or updated evidence before the human merge. Require green CI and the maintainer's approval. This candidate has not established enjoyment or actual production readiness.

## Authorized operator: VM and release smoke, after the hold is resolved

Follow [VM release/rollback guide](../docs/vm.md) and [Cloudflare release guide](../docs/cloudflare.md). These are future operator-only actions, **not** executed in local preparation.

- Confirm the approved final PR/commit, current green checks, release environment and existing operator-controlled update/release automation. The maintainer merges the Deploy PR; no agent merge. Do not alter secrets, broaden access, bypass safeguards, or purchase services.
- Verify the VM updater served the exact merged commit (release health and logs). Confirm the new game appears offline in the dashboard until a human admin starts it. Existing shared database remains untouched by this change. Check existing games remain available; no intended restart of unchanged arena builds from the workspace link alone.
- Ensure the same reviewed commit is used by the authorized Cloudflare workflow or release operator. The existing preflight checks account inventory and collisions; verify generated assets-only configuration, budget, successful static publication, correct Custom Domain DNS and TLS, and API Tunnel health. Do not expose the server bundle or credentials.
- With two distinct real Discord identities, confirm login/session, dashboard catalog and approved admin start/stop/restart; a non-admin must not be able to manage servers. Verify `https://spider-tag.cinco.kleveland.dev` loads assets and connects through authenticated API/WS. Play a corner conversion, observe common outcome and reset, try normal reconnect/duplicate/spectator behavior. Check no unauthorized origin/Host/session access. Record actual dates, versions and results of the rollout; a GitHub merge alone is not verification.
- If health, auth, static assets, DNS/TLS, gameplay, resource bounds or regression in another game fail, stop making release changes and notify the maintainer. The operator may pause the affected game through the dashboard. Follow the documented rollback: human reverts the Deploy PR via GitHub, then verifies VM and Cloudflare are both on the resulting reviewed prior-release commit, the dashboard no longer catalogs Spider Tag as released, previous games work, and the protected database/state remains intact. Check retired domain/certificate state through the authorized release process; do not manually broaden routes or expose ports. Retain logs and repro evidence.

**No deployment occurred.** No live VM/Discord/Cloudflare account access, DNS/TLS check, credentials, payments, or real playtest data were used. This candidate does not satisfy the release gate until the human and required browser/performance evidence is resolved.
