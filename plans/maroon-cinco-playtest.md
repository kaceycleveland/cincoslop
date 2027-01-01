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
- **Untested** · Full-length Jam, sustained floods and slow sockets, a disconnect precisely at scoring, long-run cleanup, live asymmetric delay, hidden-tab scheduler boundaries, missed effective revisions and withheld finale confirmation. The proposed gap regression still needs a contributor. At four occupied seats a direct role swap is unavailable. Players can choose only vacant roles. The current stage highlights your role but lacks a per-role changed-part marker. Solo practice uses a click, repeating targets and local pads. Audio interruption recovery needs a timing harness and a real device check.

## Novelty and feel

**Pass for the mechanical distinction.** No See gives one navigator control over a driver’s next decision. Here the first leader selected Offbeat, then another player took the cue while the first player’s part continued. Orbit Bump eliminates opponents. Here a player could remove one drum hit in bar 8 while both stayed in the band.

**Pending human.** Observe two friends for three rounds. Ask one to leave a gap without telling the other. Ask the other what changed and watch for a musical answer. Record the longest wait, a frustrating moment, laughter and voluntary rematches. Retest one change. On a phone, check touch reach, audio unlock, screen lock and recovery with a connected socket. Verify both roles by ear in the saved file after leaving the game.

## Directives and checks

**Pass locally.** Gateway-supplied seats, four-player cap, authenticated local game route, original Three.js geometry and procedural Web Audio, bounded intents and server-owned timing. No microphone, uploads, external runtime services or persisted takes. No production or shared files changed. **Untested** against live Discord, production routing or deployed admin controls.

In the isolated copy, `npm ci --offline --ignore-scripts` installed 157 packages. `npm run format` also reformatted an unrelated Spider Tag document in the copy, which was excluded. `npm run cf:check` passed 120 tests and Wrangler dry run. The released build contained 29 regular files, largest 595,116 bytes, and excluded this prototype. The preview contained 32 files, including a 558,734-byte Maroon Cinco JavaScript bundle and 3,158-byte CSS. `npm run test:prototypes` passed 8/8. Repeat on all help commits and resolve the untested cases before final review.
