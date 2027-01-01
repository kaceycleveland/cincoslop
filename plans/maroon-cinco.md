# Maroon Cinco

[Workshop #52 · Cinco idea 6](https://github.com/kaceycleveland/cincoslop/issues/52) · Planning

## The hook

For 2–4 friends who want to make something together, even if nobody plays an instrument. The drummer drops the last hit. The bassist hears the gap, fills it on the next pass and the whole band gets to hear the change.

**Explain it in 30 seconds.** Pick guitar, bass, drums or keys. Follow the leader’s flashing cue, tap your own answer and lock it in. Hear everyone’s parts play together. Keep your favorite bit or change it when the spotlight moves. Chase a shared Encore score in Rhythm or turn the prompts off and jam. If everyone agrees, take the mix home.

In No See, one navigator tells a driver what to do. Here a different friend sets the direction each turn and each answer changes what the next leader hears. In Orbit Bump a mistake can put you out. Here a rest can be an invitation.

## One minute on stage

One original, sparse backing track leaves space for four distinct Web Audio instruments. A bar of count-in leads into six four-bar phrases at 100 BPM in 4/4. The set lasts 60 seconds including the count-in. Four lit arches on a Three.js stage show who is playing. A moving beat marker and labeled shapes convey the cue without sound or color.

1. **Call.** During the count-in or previous fourth bar, the highlighted leader picks **Steady** or **Offbeat** by beat three. Default to Steady on timeout or a missing leader. The chosen cue plays in bar one. Everyone sees their instrument’s response lane a full bar ahead, over the last locked groove.
2. **Answer.** In bar two everyone, including the leader, taps a one-bar part. Drums pick kit sounds, bass picks low notes, guitar picks short plucks and keys pick chord stabs. Four pads per role, at most one hit per eighth-note slot. Hear each tap immediately as a quiet local preview. The shared band keeps playing the previous parts.
3. **Decide.** See the accepted hits and gaps. By beat three of bar three, **Lock** replaces your part, **Clear** leaves silence and doing nothing keeps your old part. Start with empty parts. The server freezes one combined revision for the next downbeat.
4. **Listen.** In bar four the new mix lands together. Show whose parts changed. Pass the spotlight to the next connected seat unless this is the final Listen bar. After the sixth mix, stop cleanly, show the result and offer Save if eligible, swap instruments and Ready again.

**Rhythm.** Each role gets two timing targets per answer, with the placement varying by cue and role. Any pad works. Award each seat at most one credit per target within ±100 ms. A phrase earns one Encore light if two different seats each hit both targets. Six lights possible, no individual ranking. Score only new taps, never a replay. Keep the lanes when scoring is off.

**Free Jam.** Remove leader prompts, grades and restricted answer bars. Play continuously over the backing and previously locked parts. Each of the first 22 performance bars starts a fresh draft. Lock or clear by beat three of the following bar for the next downbeat. Label the draft bar so edits never target the wrong part. Use bar 23 to keep, lock or clear the last draft. Bar 24 is Listen, with no new draft. Each player can snap to eighths or preserve a small timing offset within each slot. Nobody changes another player’s timing.

**Band Bow.** In both modes, show a final-beat cue at the start of bar 23. During beats 1–2 of bar 24, each player can tap one existing pad to choose an ending accent. The server accepts only the first valid choice per seat. At beat 3 it freezes the choices and sends one final event for this set and loop revision, even if everyone rests. On beat 4 play the confirmed accents together once over the unchanged locked parts. A missed choice is a rest. It costs no Encore and never spoils a take. End at 60 seconds as usual.

## Controls and seats

- Use D/F/J/K or click or tap four large pads. Use 1/2 for the cues, Space to lock and Backspace to clear while the instrument has focus. Provide labeled buttons for every action, including timing assist, mute, volume and Stop recording. Ignore key repeat, release pointers on cancel and reset input on blur.
- Join from the Cinco dashboard through the Discord session gate. Tap **Enable sound** to start or resume audio. One person can practice a repeating cue with no score or recording. First seated player proposes mode and scoring. Settings changes reset readiness. Start with 2–4 ready players in unique roles. Reject duplicate tabs and a fifth seat.
- Lock the lineup at count-in. New arrivals wait until the next set. Hold a lost seat for the same gateway identity for ten seconds, then release it. Silence its part at the next boundary and skip absent leaders. On return or tab resume, refresh the clock and revision, resume playback on the next safe downbeat and accept input from the next full answer or jam bar. Never backfill points or sounds. Below two connected players, end the take and return to practice.

## What the band shares

The VM owns the clock, roles, phrase, cue, scoring and loop revisions. Send compact pad and control intents over the authenticated game socket. Derive timing from server arrival with a bounded round-trip adjustment. Ignore client claims about identity, time, scores or privileges. Validate phase, role ownership, round, draft bar, sequence and pad range. Cap each message at 512 bytes and each seat at 16 messages per second. Drop stale or duplicate inputs and close persistent floods or stalled sockets.

Broadcast the current and pending parts with a revision and effective bar. Repeat the snapshot so clients can catch up with live play. Schedule once per revision, bar, role and slot against the local audio clock. Resume on the next safe downbeat without replaying missed hits. This trades instant remote sound for a predictable groove. For live play, keep only current parts, pending changes and two draft bars per role. Cap simultaneous voices and clear timers, audio nodes and buffers on exit. Cloudflare serves self-contained static assets. No audio streams or new services.

## Taking the mix home

Recording defaults off. Before each count-in, explain that each participant with a complete take can save the mix. Require a separate, explicit yes from every seated player for this take. Silence or refusal allows normal play without recording. Show a recording indicator and Stop to everyone. Withdrawal, disconnect, roster change or uncertain consent cancels export for everyone and discards the unfinished take.

Only during a consenting set, each client keeps the committed arrangement in memory by take, revision and effective bar. Count duplicate snapshots once. If a client misses a revision and cannot account for a performance bar, disable Save on that client for the rest of the take. The first version has no history recovery. A later snapshot restores live play only.

Save requires complete local history and server confirmation of the full sequence, including the final loop revision and its matching Band Bow event. A confirmed empty event is valid. Render the confirmed arrangement locally to a 57.6-second WAV with the backing, locked parts for each of the 24 bars and only the confirmed ending accents. The mix can differ from what a player heard through their speakers. Exclude count-in, local previews, names and uncommitted edits. Offer a deliberate download. Discard buffers and revoke file URLs on exit or rematch. No upload or persistent in-game copy. Explain that downloaded files cannot be recalled.

Use original sounds, visuals and musical material throughout. Leave extra seats, microphone capture, effects, separate tracks, authorized file import, stem analysis and GPU integration for separately scoped work. No paid APIs.

## What would prove it works

- In Development, launch through `npm run dev` and the dashboard in two independent sessions. Play both modes, then test three and four seats, solo practice, a fifth join and 10/11 attempts. Check duplicate tabs, full rooms, late joins, lost leaders, expiry, restart and rematches.
- Simulate asymmetric delay, stale revisions, duplicate locks, floods, missing snapshots and background/resume. When both clients receive a change in time, they must play it once on the same bar. Verify score bounds, automatic defaults, silence after Clear and bounded memory across sets.
- **Free Jam paper test.** A and B consent and have revision 7. A locks a replacement for bar 4 and plays revision 8. B stays connected but misses every copy of revision 8. B receives revision 9 for bar 5 and rejoins the groove on the next safe downbeat without backfilling bar 4. Revision 9 cannot establish what belonged in bar 4, so B cannot save this take. A may save only with complete, confirmed history and continuing unanimous consent. Repeat with duplicate snapshots and verify no doubled live or exported hits. Withdraw consent after the gap and verify neither client can save.
- Test audio interruption separately from reconnect. In the scheduler harness resume just inside and outside the scheduling margin. Drop old jobs, show Waiting, rebuild the clock mapping once audio runs and play the current revision exactly once on the next eligible downbeat. On iPhone Safari, enable sound with a tap, lock and unlock the screen while the desktop plays on. Keep the socket connected if possible and tap Enable sound again if needed. Record whether the socket stayed open.
- In both modes, send duplicate choices, a second pad and a late choice at beat 3. Only the first valid pad per seat counts. Repeat with one absent seat and two players still connected. Both clients must resolve the same finish and play it once on beat 4 even if the event arrives twice. Check unchanged loops, score and end time.
- For a consenting take, verify the WAV includes each confirmed accent once and excludes rejected choices. Repeat with everyone resting. A confirmed empty finish allows export if the take is otherwise complete. Withhold the final event or its matching revision separately and verify Save stays disabled.
- Test refusal, withdrawal, disconnect and missing final confirmation. None may offer a file. For a consenting take check the rendered length, audible roles and exclusion of previews. A four-bar fixture at 48 kHz should contain 460,800 frames. Save a full take, leave the game and open it in the device player. Verify both roles and 57.6 seconds of music.
- **Pending human.** Observe two friends for three rounds. Have one secretly leave a gap or change a part. Ask the other what changed and listen for their answer on the next pass. Record wait time, frustration and voluntary rematches. Check phone audio unlock, touch reach and actual playback. Report evidence and retests under the [playtest rubric](../docs/playtest.md).
