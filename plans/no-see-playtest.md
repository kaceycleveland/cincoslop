# No See playtest

[Workshop #4 · Test #44](https://github.com/kaceycleveland/cincoslop/issues/44) · [Plan](no-see.md) · [Development #39](https://github.com/kaceycleveland/cincoslop/pull/39) · December 30, 2026

**Recommendation.** Submit for independent Test review. The automated checks below passed. Keep physical controls and human enjoyment pending human on the Deploy PR. No release was performed.

## Build and participants

Test build `7635040d7f2ed2bd15f4fbe19c5df4e093724f5a` on development merge `c8eaf9d6789a997156091a4a3daa1829e35fb5d9`. The only game change is the compact instruction styling. Two automated players used separate headless Chrome 159.0.8154.113 contexts on Windows. Desktop used an 800 × 540 viewport and keyboard. Emulated touch used 680 × 410 at DPR 1.3 with reduced motion, then 390 × 844. No human players or physical phones participated.

The local copy of the prototype runtime and site helper matched the merge before the CSS change. Git could not resolve github.com locally, so the browser runs used cached Node 25.7, Three.js 0.187, esbuild and Playwright 1.58.2 with a temporary loopback relay to the real prototype server. The relay supplied synthetic seats. The browser helper’s login and dashboard setup were replaced locally for this run. Its driver followed the calls in its own socket view. The passenger read its own road data and used normal UI controls. The timing below comes from the game clock.

## Bugs and controls — pass

| Run                                                                               | Keyboard driver    | Touch driver after swap | Observations                                                               |
| --------------------------------------------------------------------------------- | ------------------ | ----------------------- | -------------------------------------------------------------------------- |
| Merged prototype, no added delay                                                  | 5 gates in 18.60 s | 5 gates in 18.65 s      | Zero hits. 977 desktop and 970 mobile frames.                              |
| Test build, 40 ms added each way, animation callbacks spaced at least 65 ms apart | 5 gates in 18.70 s | 5 gates in 18.65 s      | Zero hits. 1,070 desktop and 1,048 mobile frames including rematch checks. |

Both sessions agreed on each result. No driver frame exposed the route. No page errors or failed game HTTP responses were observed. The delay was applied to each direction of the relay. Callback throttling simulated slow drawing, without changing the 20 Hz game rules. These settings describe a local stress check, not measured network latency or a device benchmark.

- **Previous failure.** The [Development reviewer](https://github.com/kaceycleveland/cincoslop/pull/39#pullrequestreview-6555984875) saw a first-leg timeout with three gates and six impacts during an automated browser attempt. Repeat the [browser check](../games/no-see/DEVELOPMENT.md) with two seats and let the passenger guide both legs. The expected outcome for that controller is five gates per leg. Both repeat runs above finished. The cause of that timeout is unconfirmed. Random layouts and scheduling can affect the controller. Keep the finish assertions and record any recurrence.
- **Call timing.** The new automated test completed all 24 layouts with two ticks of delay on the passenger view and another two on driver reactions, no hits. NEXT can be promoted at tick 79. It expires at tick 80. NOW at 80 or 81 did nothing until a new direction was staged. Both players saw fresh instructions. A 40-second timeout during recovery counted exactly once.
- **Compact display.** Both calls had equal size on short screens. After the change, with STRAIGHT active and LEFT staged, the emulated landscape driver showed 20.4 px for NOW and 13 px for NEXT. Space promoted LEFT and cleared the preview. Portrait resize kept all controls visible without horizontal scrolling. Human comprehension remains to be checked.
- **Input and lifecycle.** Solo throttle moved the gauge without scoring. Blur cleared throttle. Both control methods sent simultaneous steering and gas. Cancelling both touches released them. One rematch vote held the result. Two votes reset the board and reversed the starting driver. The browser check entered the rematch and tested its inputs. Simulation tests covered three consecutive timeout matches and alternating starters. Ties do not apply to a shared result.
- **Seats and recovery.** Two clients played. The next eight unique connections and the eleventh were rejected with 4003, and a duplicate tab with 4002. An outsider could not take a disconnected seat. Rejoin restored the passenger, dropped stale input and kept driver data private. Disconnect one tick before scoring froze play. Reconnect awarded one finish. Expiry cleared the abandoned match.
- **Input validation.** The direct socket test rejected binary data with 4004 and excessive messages with 4008. Forged fields, wrong roles and stale commands could not move the car. The gateway converts bounded browser JSON to text under the [accepted contract](https://github.com/kaceycleveland/cincoslop/issues/38#issuecomment-8211121870).

## Novelty — pass for the observed mechanics

In a rally with a co-driver, the driver also sees the road. In blindfolded maze guidance, a player can stop between instructions. Here the passenger can prepare a future turn while a moving driver follows a different one. The rematch captured the distinction directly. The driver kept STRAIGHT while LEFT was visible as a preview, then received LEFT only when the passenger committed it. The swap required both players to use each side of that exchange.

## Fun and devices — pending human

Two friends should play at least three rounds on physical desktop and phone hardware. Compare voice with the silent controls. With STRAIGHT active, stage LEFT and check whether the driver waits for NOW. Repeat after swapping. Record the longest wait, a laugh or frustrating miss, whether they choose another match and one concrete change to retest. Check actual finger release, orientation, visual clarity and motion comfort. Automated completion cannot establish these outcomes.

## Directives — pass within the tested scope

- The prototype uses original Three.js scenery, cover and dashboard geometry. Both browser sessions exercised native desktop antialiasing and a real FXAA fallback on an emulated phone with multisampling disabled. Server-owned roles, route filtering, scoring and the two-seat cap are covered above.
- **Full repository evidence.** [Merge CI](https://github.com/kaceycleveland/cincoslop/actions/runs/52689180392) passed `npm ci`, `npm run cf:check` and six baseline prototype tests. The 74 released tests passed. The assets-only dry run reported 6/75 domains, 23/15,000 files and a largest file of 560 KiB. This is the existing released catalog. No See is still a prototype.
- **Gateway evidence.** The [Development checks](../games/no-see/DEVELOPMENT.md) and [independent review](https://github.com/kaceycleveland/cincoslop/pull/39#pullrequestreview-6552496830) covered local authenticated subdomain routing, catalog discovery, admin start/stop, non-admin denial and rejection without the required origin or session. No auth or gateway code changed here. No live Discord sign-in or production smoke test was performed.
- **Repeat.** Run `npm ci`, `npm run format`, `npm run cf:check`, `npm run test:prototypes` and `npm run dev` in a clean Node 24 checkout. Use the browser helper instructions linked above. Locally the scoped TypeScript and Prettier checks passed, and `npm run test:prototypes` passed 14/14 including two socket subtests. Full repository checks on the Test commit are tracked by PR CI.

## Release iteration candidate: show the staging deadline

A passenger can stage a direction, leave it pending while watching the next gap, and press NOW after the four-second expiry without knowing why no call arrived. Show the remaining staging time beside the passenger's NEXT label from the existing authoritative server clock. Display `<1s` during the final fraction; expire or consume the display with the existing cue. The driver sees the same NEXT and NOW as before and receives zero countdown ticks; no vehicle, timer, score, route, collision or call-rule changes. The actual gameplay benefit still needs two humans.

Local before/after authenticated gateway preview, Node 24.24.0/npm 11.21.3, Chromium 158.0.8127.0, desktop 800 × 540 and independent emulated touch 680 × 410 (DPR 1.3, reduced motion). Both runs used ordinary keyboard/touch controls and synthetic local identities.

| Build                       | Keyboard driver | Touch driver after swap | Outcome                                           |
| --------------------------- | --------------- | ----------------------- | ------------------------------------------------- |
| Published revision 887c68f  | 19.25 s, 0 hits | 26.20 s, 1 hit          | Five gates each, matching results, local stop 200 |
| Candidate with expiry label | 23.55 s, 0 hits | 30.95 s, 2 hits         | Five gates each, matching results, local stop 200 |

These are different random layouts and the candidate includes extra stationary UI checks. Do not infer a timing or fun improvement from this comparison. In the candidate, the actual touch passenger staged, rotated between landscape and 390 × 844 portrait, restaged and committed, with no horizontal overflow or buttons below the viewport; the desktop driver label stayed NEXT. On the rematch, the desktop passenger showed a live deadline, then `<1s`, then no countdown on expiry, and a fresh stage committed successfully. The touch driver still had no countdown and the compact NOW retained its font-size advantage. Verified 1,609 / 1,548 frames, 74 recorded UI interactions, no driver road/deadline leakage, no page errors or failed game HTTP responses. Browser helper exit 0, not a clean run. Automated simulated inputs, not human or physical-device play.

New pure regression covers 80 ticks, 60 after STRAIGHT, 1 at the final tick, zero on expiry/commit/brake/pause/resume/role swap/results, and no countdown to either driver. Full local `npm run cf:check` passed 92/92 released tests, 7/75 domains, 26/15,000 files, 582 KiB largest, Wrangler dry-run only. `npm run test:prototypes` passed with zero prototype tests, as expected after promotion. `npm ci`, `npm run format` and `npm run dev` passed; unrelated existing spider-tag formatting restored, only No See files changed. Pending human: see whether a first-time passenger uses the timer to avoid a missed NOW and whether the driver stays focused on the active instruction. No production update performed.
