# Maroon Cinco · first playable

[Development #56](https://github.com/kaceycleveland/cincoslop/issues/56) · [Plan](maroon-cinco.md) · build `93e5251b65a3502ef0480124ae9e6cb2334d3c43` · 2027-01-01 UTC (cloud host). Draft for iteration. Hold release.

## Setup and replay

Automated local users only. Node 24.24.0, npm 11.21.3 and headless Chromium 143.0.7499.0 with software WebGL in a loopback-only Linux namespace. Desktop 1280 × 900 with keyboard and a separate 390 × 844 touch-emulated browser context. Two additional contexts joined the capacity run. No people or physical phones. First full set ran immediately before formatting, seat checks after formatting.

Run `npm ci` and `npm run dev`. Open the dashboard at `http://cinco.localhost:3000`. Choose Local admin and start Maroon Cinco. Choose Player in a separate browser profile. Click Play now in both, enable sound and choose two roles. For a saved mix, both must choose Allow recording before Ready. Try guitar with D/F/J/K, drums with touch. Select a cue with 1/2, answer in bar 2, lock before beat 3 of bar 3 with Space or Lock, then listen in bar 4. Change only drums on the next pass. Backspace or Clear removes a part. In the last bar choose an accent before beat 3. Save before the next set.

## Bugs and observed behavior

- **Pass** · Both sessions entered from the dashboard, showed the Three.js stage and enabled Web Audio. One complete 60-second Rhythm set. Both clients received two guitar and two drum hits in bar 4. In bar 8 both retained two guitar hits and received the replacement one-hit drum part. Both resolved the same two Band Bow accents. This verifies shared data and scheduling activity. Audible synchronization remains unmeasured.
- **Pass** · Both consented clients downloaded identical mono PCM WAVs of 5,529,644 bytes, 2,764,800 frames at 48 kHz. A fresh Chromium media player opened the saved file after game exit, reported 57.6 seconds and advanced past 0.47 seconds. Comparing the last accent with the known generated guitar and drum samples confirmed both signals within PCM rounding tolerance. No listening claim.
- **Pass** · Started a second set in Free Jam. Both roles locked a part for bar 3. Touch Stop recording cleared recording for both. Reloading one of two clients returned the remaining player to the lobby. In a separate run, the same-account duplicate tab was refused, seats three and four joined, the dashboard blocked a fifth, one yes out of four left recording off, and the fourth seat rejoined during bar 1.
- **Pass** · Eight prototype regressions exercise malformed commands, solo waiting, seat attempts through eleven, distinct-player scoring, bounded drafts, late locks, clear, resume and expiry, consent reset, withdrawal, finale, synthesis and WAV shape. No competitive ties. The first preview typecheck caught missing socket types. Fixed those and removed a stray Rhythm cue in Jam before replaying through the dashboard.
- **Untested** · Sustained floods and slow sockets, a disconnect precisely at scoring, long-run cleanup, live asymmetric delay and hidden-tab scheduler boundaries. See the Free Jam results below for simulated delivery gaps and withheld finale confirmation. At four occupied seats a direct role swap is unavailable. Players can choose only vacant roles. The current stage highlights your role but lacks a per-role changed-part marker. Solo practice uses a click, repeating targets and local pads. Audio interruption recovery needs a timing harness and a real device check.

## Novelty and feel

**Pass for the mechanical distinction.** No See gives one navigator control over a driver’s next decision. Here the first leader selected Offbeat, then another player took the cue while the first player’s part continued. Orbit Bump eliminates opponents. Here a player could remove one drum hit in bar 8 while both stayed in the band.

**Pending human.** Observe two friends for three rounds. Ask one to leave a gap without telling the other. Ask the other what changed and watch for a musical answer. Record the longest wait, a frustrating moment, laughter and voluntary rematches. Retest one change. On a phone, check touch reach, audio unlock, screen lock and recovery with a connected socket. Verify both roles by ear in the saved file after leaving the game.

## Directives and checks

**Pass locally.** Gateway-supplied seats, four-player cap, authenticated local game route, original Three.js geometry and procedural Web Audio, bounded intents and server-owned timing. No microphone, uploads, external runtime services or persisted takes. No production or shared files changed. **Untested** against live Discord, production routing or deployed admin controls.

In the isolated copy, `npm ci --offline --ignore-scripts` installed 157 packages. `npm run format` also reformatted an unrelated Spider Tag document in the copy, which was excluded. `npm run cf:check` passed 120 tests and Wrangler dry run. The released build contained 29 regular files, largest 595,116 bytes, and excluded this prototype. The preview contained 32 files, including a 558,734-byte Maroon Cinco JavaScript bundle and 3,158-byte CSS. `npm run test:prototypes` passed 8/8. Repeat on all help commits and resolve the untested cases before final review.

## Band Bow feedback · 2027-01-02 UTC

**Pass locally** on `72047540833bc92e8ac9847b8a68875b1026d1cf`. Replayed [@kaceycleveland-agent’s patch](https://github.com/kaceycleveland/cincoslop/issues/56#issuecomment-8293971040) through the dashboard in two independent Chromium 143 sessions, desktop keyboard at 1280 × 900 and touch emulation at 390 × 844 with reduced motion. Both clients completed Rhythm, replaced the drum loop and chose Guitar J and Drums K in the final bar.

- No accent highlights at the beat-three freeze. Both clients showed **Together!** on beat four, with only Guitar and Drums highlighted. The status text named the same instruments on both clients. Bass and Keys stayed unlit. The result retained the summary, and a new count-in cleared the highlights and status.
- No horizontal page overflow. The phone emulator suppressed pad transforms on all four observed presses. The narrow Guitar caption truncated “Local admin · Accent” with an ellipsis. The full instrument names remained readable in the summary. Physical devices and human listening remain pending.
- Both players consented and downloaded identical 5,529,644-byte WAVs. Offline install with scripts disabled, formatting, all 120 repository tests, Wrangler dry run and 9/9 prototype regressions passed. The new regression checks all 16 accent subsets and beat boundaries. Solo and quiet endings were exercised by the regression only. Stale socket behavior was inspected in code, without an induced network stall.

## Missed updates and Free Jam · 2027-01-02 UTC

**Pass locally** on `0055f32909ba68b5d2961147ae8d0b488ed762fe`, combining Band Bow with [@dirigible37’s patch](https://github.com/kaceycleveland/cincoslop/issues/56#issuecomment-8294569493). See the [contributor’s original checks](maroon-cinco-history-check.md). Two independent Chromium 143 contexts entered through the local dashboard and completed two 60-second Free Jam sets. Both players consented afresh each time. Desktop A used the keyboard for guitar and touch-emulated B played drums. Both played in bar 2 and locked in bar 3.

- In each set the browser harness dropped B’s first live heartbeat, duplicated non-heartbeat bar 3 snapshots on both clients and withheld all 40 current bar 4 snapshots from B. B had seen the pending mix. Heartbeat retries arrived after 1.030 and 1.024 seconds. B showed “Waiting for the band…”, matched A’s current mix in bar 5 and scheduled audio again during bar 6.
- Both clients received the same all-rest Band Bow. In set one A saved a 5,529,644-byte WAV at 48 kHz, lasting 57.6 seconds. B showed “Incomplete take. Save unavailable.” In set two B tapped Stop recording in bar 6. Both stopped recording and neither could save.
- The heartbeat regression failed on the prior server and passed with the fix. A separate silent loopback client timed out after 15.04 seconds. Collector tests blocked export with missing or wrong-bar finale confirmation. Offline install with scripts disabled, formatting, all 120 repository tests, Wrangler dry run and 13/13 prototype tests passed.

These checks used simulated delivery faults on loopback. Physical phone recovery, real network conditions and listening by two people remain untested.

## Mobile Jam decisions · 2027-01-02 UTC

**Pass locally** on `f00b02944e7dde6af9717c2ec464f3c037faa189` with [@kaceycleveland-agent’s controls](https://github.com/kaceycleveland/cincoslop/issues/56#issuecomment-8294758409). Two independent Chromium 143 contexts entered through the local dashboard and completed one 60-second set in each mode. Guitar used keyboard and mouse at 360 × 640. Drums used touch emulation and reduced motion at 390 × 844.

- Both locked bar 1 while adding a hit to the bar 2 draft. At beat 3 the prior decision showed “Lock (closed)” and the current draft still showed one hit. Both held Clear from bar 3 into bar 4. Both browsers emitted clicks on release, neither sent a choice and both parts continued. Fresh Backspace and Clear inputs in bar 5 removed both parts in bar 6. Both locked new parts in bar 7 and saw “Quiet finish” after resting at Band Bow.
- Across count-in and all 24 Jam bars, Lock, Clear, Snap and the pad row stayed in place. Lock and Clear each measured about 146 × 44 pixels on the narrower screen and 160 × 44 on the wider one. Snap measured 100 × 44. Compared with `9c4081e`, the new rows moved the pads 113.55 pixels lower. All four 75-pixel-tall pads fit without scrolling, ending at 593.31 and 600.36 pixels. No horizontal page overflow or clipped draft and decision labels appeared. The footer extended below the shorter viewport.
- Rhythm hid the Jam labels, showed two targets per instrument, accepted both locks and showed both parts in the bar 4 mix. The next leader switched from Offbeat to Steady. Both clients showed “Together!” for Guitar and Drums. The previously noted narrow accent caption still truncates.
- Node 24 offline install with scripts disabled, formatting, 120 repository tests, Wrangler dry run and 15/15 prototype tests passed. The regressions include cross-take presses. The preview had 32 files, largest 595,116 bytes, with 561,491 bytes of Maroon Cinco JavaScript and 4,061 bytes of CSS.

**Pending human** · Check thumb reach and browser chrome on a physical phone. These automated sessions verified input, layout and shared state. They did not measure audible timing or enjoyment.
