# Spider Tag — Test stage

Workshop idea [#1](https://github.com/kaceycleveland/cincoslop/issues/5) · [Planning PR #6](https://github.com/kaceycleveland/cincoslop/pull/6) · [Development PR #10](https://github.com/kaceycleveland/cincoslop/pull/10)

**2026-12-28 UTC.** Tested a clean local checkout at merged Development commit `3b9d9f697be94f34b550a1e0c783327f412c676e` with the Test regressions below. No game runtime files changed; the tested implementation is the exact Development build. Linux x86-64, Node 24.24.0, npm 11.21.3. The participants were synthetic Node clients (two pursuing/escaping and up to ten simultaneous authenticated connections) and deterministic virtual Lobby objects, not people. No browser rendering, real device or public release was exercised. The local Chromium launcher lacked its executable; the previous Development browser attempt could not reach the isolated local gateway. No browser/device/FPS performance number or enjoyment score is asserted.

## 1. Bugs

**Pass — automated server/transport cases.** Reproduction: `npm ci` then `npm run test:prototypes`. This launches a temporary local game server with synthetic identity headers and exercises its real sockets; no existing server or credentials are needed. The new `lifecycle.test.mjs` and extended `socket.test.mjs` run alongside the existing surface/input tests.

| Scenario                                               | Expected / observed evidence                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Solo, two players, surface movement                    | Solo practice, expired intent stops, two players begin countdown. The real clients drove floor → south → west and floor → north. They touched across the west/north edge, converted the runner exactly once, both agreed taggers won, then rotated the initial tagger on replay.                                                                                                                                                                                       |
| Ten active seats, duplicate, eleventh, mid-round entry | Duplicate identity and eleventh socket rejected. Eight mid-round joins stayed spectators; after the last tagger disconnected, survivors saw an aborted result without personal wins. Reconnect got a new serial, no inherited win, remained spectator until reset. Next round **all ten connections** received identical active seat/serial/role roster: one tagger, nine runners.                                                                                     |
| Ties, timeout, repeat                                  | Ten complete virtual 60-second rounds with ten players: every seat started once, winners recorded exactly once, one-tick deadline and result boundaries correct, each player recorded nine runner wins and reset for round eleven. Two simultaneous eligible tags chose the lowest seat and counted once even with reversed join order. Existing tests cover last legal contact, no late scoring, grace and no cascade.                                                |
| Result disconnect, restart                             | Departing winner replaced by new serial and spectator with zero wins, new round clears old intent/tags/personal state; survivor retains only its previously earned win. Last tagger leaving with nine active runners aborts without scoring. Existing tests cover last runner leaving, countdown join and return to practice.                                                                                                                                          |
| Bad input / resource limits                            | Exact own x/z shape; malformed, extra identity/role fields, nonfinite values, out-of-range values, 513-byte payload and 100-message flood rejected or disconnected. Invalid peers removed from the active lobby without scoring. Direct binary input is rejected; the shared gateway normalizes data to text, so valid JSON binary becomes a neutral valid intent through that boundary, not an authority bypass. Binary with forged role is rejected through gateway. |
| Near-edge geometry                                     | 16 directed seam reversals, 1,000 exact horizontal wall circuits, top stop, vertex determinism, normalized diagonal speed, swept same/adjacent contact and opposite-wall rejection; 6,000 seeded paired near-vertex trajectories stay on legal surfaces, have bounded contiguous path segments and symmetric contact, within floating tolerance for distance. This is not a claim of zero geometric holonomy along every arbitrary floor/wall loop.                    |
| Round/input resets                                     | Session serial, role, intent, grace, tags and personal outcome reset as specified; snapshots cannot mutate authoritative state. The 35ms cadence test simulates sustained pointer/keyboard and neutral events and stays at ≤30 messages per 1s. Actual physical control events and graphical feedback are **pending human** on desktop and touch devices.                                                                                                              |

Test-author corrections during the run: initially asserted bit-identical floating-point distances; replaced with 1e-9 tolerance for the same mathematical distance. Initially expected direct binary rejection through the shared gateway, which deliberately converts frames to strings; corrected the test to verify the two actual boundaries separately and retain malformed-input rejection. Both final runs passed; these were test-expectation corrections, not gameplay changes.

**Untested — client visual behavior.** Keyboard/touch handlers, HUD, interpolation, camera, and disposal are present in the existing client and reviewed in source. Browser execution, visible camera continuity during seam traversal, responsive legibility/orientation, pointer release/cancel on physical devices, and repeated graphical resource/FPS measurements have not been observed. Do not infer these from socket or cadence tests. A long-running network soak and deliberate stalled-client backpressure stress are also untested; the ten full rounds above are deterministic virtual ticks, not ten minutes of network traffic.

## 2. Novelty

**Pass — distinct implemented mechanic, not a human enjoyment finding.** Hex Panic removes floor tiles to eliminate opponents; Orbit Bump shrinks the ring and knocks opponents off. Spider Tag retains five connected crawl surfaces and converts friends into teammates rather than removing them. The synthetic two-client round exercised divergent routes, with one taking the south/west walls while the other reached the north wall, then converting across the shared corner. This demonstrates the mechanical choice that distinguishes the game. Whether friends deliberately coordinate routes or use corners to outwit another human is **pending human**, not proven by a scripted route.

## 3. Fun and real devices

**Pending human.** No human playtest occurred. No invented laugh, frustration, rematch, slowest wait, or enjoyment rating. Before final merge, at least two people should play three rounds using keyboard and a real touch device, recording browser/device, actual waits, route choices, laughs/stuck moments, whether they choose a rematch, and one concrete improvement if needed. Test portrait/landscape, camera comfort, tags near all seams, legibility of roles, release/cancel, and disconnect/rejoin. Record measured browser FPS and repeated-round behavior, not merely the 30 Hz simulation target. If possible repeat with four to eight players; synthetic ten-seat coverage does not establish group fun.

## 4. Directives and exact check results

**Pass — local build and transport scope.** The game manifest, original procedural Three.js room/spiders, original SVG cover, slug and ten-seat cap are unchanged. Source and build contain Three.js, no outside assets; simulation and results server-owned. Actual local gateway checks loaded game shell/JS/CSS through the game Host, dashboard listed the game, missing session returned 401 and untrusted origin 403; unauthenticated socket refused. The existing production/root regression checks for gateway, authorization, admin lifecycle and subdomain routing all passed. A synthetic local admin started/stopped only the local game with an in-memory DB. This does not authenticate against live Discord or verify public routing. **Untested** visual Three.js execution and physical working controls; **pending human** physical devices/fun. Live Discord/DNS/TLS apply to later release verification, not an executed production test here.

Final observed commands:

- `npm ci`: 152 pinned packages installed.
- `npm run format`: passed; reverted unrelated tracked Planning-file formatting, preserving scope.
- `npm run test:prototypes`: 13 passed, 0 failed, 0 skipped (21.174s).
- `npm run cf:check`: TypeScript and released build passed, 12 passed, 0 failed, Wrangler 4.177.0 local dry run exited successfully. Released build was hex-panic/orbit-bump only, 3/75 custom domains, 14/15000 counted files, largest 548 KiB, Wrangler read 18 files, no bindings, no deployment.
- `npm run dev` + `SPIDER_GATEWAY_PORT=18352 npm run test:prototypes`: 13 passed, 0 failed, 0 skipped (21.428s). Build listed hex-panic, orbit-bump, spider-tag. Gateway listened locally; stopped after test. The actual local round output included `shared outcome taggers`, `Real socket replay and 10-seat/duplicate/forgery guards passed`, and `Ten active clients agreed on their fresh roster; abort/reconnect serial reset, binary/oversize/flood removed without scoring`.

To reproduce the optional actual gateway suite, use two local terminals (no public port, deployment or secrets):

```sh
NODE_ENV=test LOCAL_DB=:memory: PORT=18352 LOCAL_GAME_PORT=19532 npm run dev
# Once local health is ready, in a separate terminal from the same checkout:
SPIDER_GATEWAY_PORT=18352 npm run test:prototypes
# Then stop the local development server.
```

Exact preview-only artifact footprint (not public release assets): three Spider Tag static files totaling 575,194 bytes, largest 571,288 bytes. The server is separate, 14,327 bytes and not public.

| Local preview artifact             |  Bytes | SHA-256                                                            |
| ---------------------------------- | -----: | ------------------------------------------------------------------ |
| `games/spider-tag/app.js`          | 571288 | `5f3f4836b77aefa46254a3b7960062738d55a30783828126f79c690f41c7e1a1` |
| `games/spider-tag/app.css`         |   2578 | `4a78183acaaefb259a3147a394673af6a85e80cfc2171dacf6ae69710a553275` |
| `dashboard/spider-tag.svg`         |   1328 | `f208f768083c77a25ad4b6283e177bd0caf3a9a02096e77c9a60ea26e0eaed2d` |
| `servers/spider-tag.mjs` (private) |  14327 | `f4344a1cefb719dd30a047404af5db61bbb41b86516f0504c7f575ccbab6daf7` |

The exact regression blobs tested were `lifecycle.test.mjs` Git blob `1dbe73c8e1215d4a701c694ff87e6d10a77feaad` and `socket.test.mjs` Git blob `9a5305913d45a86b3cccc7ec785eff16cd30e8c5`. All remaining prototype blobs match the merged Development commit.

## Latest-base repeat

**2026-12-28 UTC, Test issue [#12](https://github.com/kaceycleveland/cincoslop/issues/12):** repeated all checks in a separate clean checkout pinned to `aa751c65f409223ac85d9e40d0356e79b36cffd7` (owner PR #11 only changed handoff workflow and documentation). The original 11 Development prototype blobs match exactly, and both Test regression blobs above are unchanged. `npm ci` installed 152 packages; formatting passed after reverting unrelated plan formatting; `npm run cf:check` passed 12/12 and the identical 3/75 domains, 14/15000 files, 548 KiB largest asset, no bindings local Wrangler dry run. Standalone `npm run test:prototypes` passed 13/13 in 21.236s; the actual local development gateway repeat passed 13/13 in 21.389s, including shared corner conversion, ten active clients, abort/reconnect and malformed/flood removal. All four preview artifact hashes in the table match exactly. The limitations and release hold below remain unchanged.

## Release recommendation

No known reproduced gameplay/server defect in the final automated tests. Review the Test PR independently and reproduce its critical cases. **Hold Deploy/release while required visual/browser, performance and control checks are untested.** Human fun and real devices are explicitly pending human, eligible for maintainer review under the rubric, not passed by simulation. No promotion to `games/`, lock changes, public routes, deploy, or production access occurred. Independent reviewer agreement or requested changes must be recorded on the exact final Test PR; author does not self-approve.
