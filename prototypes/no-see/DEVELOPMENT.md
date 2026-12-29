# No See — Development review follow-up

This is a local verification note for Development PR #39, not the Test-stage report or a release announcement. The plan's [transport-boundary decision](../../plans/no-see.md#development-transport-boundary-evidence-review-follow-up) remains pending human maintainer. No runtime game or shared gateway code was changed in this follow-up.

## Reproducing the local checks

Use a clean checkout with Node 24. From the repo root:

```sh
npm ci
npm run format
npm run cf:check
npm run test:prototypes
PORT=18437 LOCAL_GAME_PORT=19437 LOCAL_DB=:memory: npm run dev
```

The last command starts the **local** preview only. Open `http://cinco.localhost:18437`, sign in with the local-only admin, start No See, and join the game in a second independent browser profile as an ordinary local player. Ready both seats. Drive with keyboard WASD/arrows, or hold gas and steering simultaneously on touchscreen pads. The passenger sees the route and uses A/D to stage a direction, Space/NOW to commit it, W/STRAIGHT to release steering, S/BRAKE to advise braking. Swap roles for the second leg. Stop the local game and the preview after checking the matching results.

Optional Linux headless automation: install Playwright Core 1.66.1 and `@sparticuz/chromium` 158.0.1 in a disposable directory **outside** the repository. No project dependency or lockfile changes are needed. With the fresh local preview running on the same machine/network namespace:

```sh
NO_SEE_BROWSER_DEPS=/absolute/path/to/disposable-browser-tools \
  timeout 170 node prototypes/no-see/browser-check.mjs
```

The directory should contain the two browser packages under `node_modules`. `NO_SEE_TEST_PORT` defaults to 18437; if changed, also change the preview port. Optional `NO_SEE_EVIDENCE` writes a JSON summary to an explicitly chosen local file. This helper starts/stops the local test game and uses synthetic local admin/player identities. It does not connect to production. Its driver controller consumes only its own frame and accepted calls; passenger controller reads only its own road frame and uses ordinary UI calls. It applies actual keyboard events and CDP touch events, not direct vehicle commands. Layouts, software-rendering load, and input timing vary, so a failed automated drive is reported rather than silently retried or claimed as a clean run. The helper requests real no-MSAA context creation on the emulated touch client to exercise the actual FXAA fallback. Use the outer timeout or stop the disposable preview if a browser shuts down slowly.

## Observed results, December 29, 2026

- Isolated full-repository checkout, Node 24.24.0/npm 11.21.3: `npm ci` exit 0 (155 packages, npm emitted an install-script advisory), `npm run format` exit 0 (unrelated pre-existing `plans/spider-tag.md` formatting drift restored and not included), `npm run cf:check` exit 0 (74/74 released tests, 6/75 domains, 23/15000 public files, largest 560 KiB, Wrangler local dry-run), `npm run test:prototypes` exit 0 (6/6), `npm run dev` built all six preview games and healthy local gateway.
- Added direct binary regression: the valid text call is accepted, same bytes as binary close 4004, no new preview reaches driver, paused reserved seat clears calls/pedal. A separate loopback test through the unchanged real gateway independently reproduced the reviewer's limitation: bounded valid JSON in a binary message became a text call accepted by both views, passenger remained connected, driver road null, speed/pedal zero. The two tests describe different transport boundaries. No production credentials, real identities, or production endpoints used.
- Full authenticated local UI run, real Chromium 158.0.8127.0; desktop 800×540 DPR 1 and emulated landscape touch 680×410 DPR 1.3 and reduced-motion preference. Native MSAA on desktop; forced no-MSAA on touch exercised the actual FXAA branch. The full-throttle automated driver on keyboard (touch passenger) finished all 5 gates in 30.70 s with 3 hits; after swapping, the touch driver (keyboard passenger) finished all 5 gates in 36.30 s with 3 hits. Both showed **Both across**, identical final result objects; the helper checked 1,602 and 1,597 received frames, zero leaked driver road fields, actual outgoing simultaneous gas+steer input on both keyboard and touch, 95 UI interactions, no browser errors or failed game HTTP responses, and local admin stop HTTP 200. Exit 0. Six recovery sequences were exercised; this was **not a clean run** or a human fun/skill assessment.
- Earlier attempts are not counted as wins: tool sessions initially isolated localhost; one otherwise clean 24.55 s keyboard leg aborted on the test harness's redundant touch-end at swap; a subsequent harness aborted on impact; another moderate-speed full UI match finished the first leg clean in 28.30 s but the touch driver timed out after two impacts despite clearing five gates. The final helper handles recovery and true multi-touch release; no claim it guarantees a win on every layout. The author's earlier separate relay run and reviewer's full-gateway socket run reported clean results, distinct from this browser run.

Independent review of this updated exact commit remains required. Physical phones, human play/fun, manual real-device AA/performance, actual controlled latency and reduced-frame-rate measurements, and further browser rematches await Test/human verification. The maintainer must explicitly decide whether bounded normalized browser JSON is acceptable or a production gateway framing fix is required before promoting this game; no release or gateway change is authorized here.
