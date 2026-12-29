# Poopy Scoopy

[Workshop #3 · Planning issue #27](https://github.com/kaceycleveland/cincoslop/issues/27) · `poopy-scoopy` · 2–10 friends · about a minute

## The hook

Your friend’s corgi backs up to the flower bed and starts to squat. You swing. The corgi bolts, your scoop snaps shut on air, and the dog leaves a little masterpiece right behind you.

**Teach it in 30 seconds.** Dogs, hold the button to poop. Let go early once to fake it and run. People, stand near a squatting dog and tap to scoop. Start before it lands or you’ll be too late. Each poop is worth one point to whoever wins that exchange. Everyone gets to play both sides. Most points wins.

Aim for friends sharing a call, especially groups of 3–6. Two people should have a complete bluffing game even in silence. With more friends, two dogs can squat together to bait a double swing while a third sneaks away.

## One yard, one button

Use a fixed elevated Three.js view of a 16 × 10 m lawn. Fit the whole field on screen. Put a pink flamingo, flower bed and paddling pool **outside** the playable edges so friends can call out corners. Make everything from original shapes. Dogs have floppy ears and a wagging tail that freezes during the squat. People carry oversized yellow scoopers. Show a white chevron over you, distinct paw and shovel icons, and a readable countdown. No aiming, obstacles, player collision, inventory, upgrades or extra maps in the first build.

- **Desktop.** WASD or arrows move. Space holds the squat or starts a scoop on press. Ignore key repeat.
- **Touch.** Left thumb steers, right thumb holds or taps the big PAW or SCOOP button. Track pointers independently. Show the same action and cooldown hints on both layouts.
- **Feedback.** Everyone sees a squat ring fill, a scoop circle wind up and jaws snap. Only the dog sees whether its fake is available. A miss leaves the scooper holding an empty bag. A catch or escape pops a named +1 at the spot. Clear held inputs on blur, pointer cancellation, disconnect and role changes. Require a fresh press after each whistle.

## The exchange

Run at 20 server ticks per second. These timings are initial playtest values.

1. **Run.** Each dog owes one poop per whistle. Dogs move at 5 m/s and people at 5.5 m/s. Show the four-second deadline shrinking around each dog’s paw icon.
2. **Bluff.** A squat plants the dog for 1.2 s. Release during the first 0.8 s to cancel once and dash 3 m in the steering direction, clamped to the lawn. Use the last facing if idle. A second squat, or one held to the cutoff, always finishes. At 4 s, start a compulsory real squat for any dog still running and lock any squat in progress. A fake cannot dodge the deadline.
3. **Scoop.** A tap plants a circle of radius 2 m at the person’s feet. The person can keep moving. After 0.8 s the jaws cover that fixed circle for 0.9 s. Rearm 2.4 s after the tap. A bag can collect several piles, so dogs have a reason to split up.
4. **Score.** A pile stays scoopable for 0.5 s from landing. A covering scoop during that window wins its owner one point. If several qualify on the same tick, use nearest circle center, then the rotating seat order. Otherwise the dog earns one point when the pile expires. Remove it immediately on resolution. Use inclusive starts and exclusive ends for all time windows. Each dog awards exactly one point.

**Why guess?** If the dog starts at 0.0 s, a scoop tapped at 0.6 covers 1.4–2.3 s and catches the real drop at 1.2 while it’s still fresh. A fake at 0.7 puts the dog outside that circle on open grass. An immediate second squat lands at 1.9 and expires at 2.4, before the scooper can even tap again at 3.0. Waiting to see a pile always loses. Waiting until the fake cutoff leaves just 0.1 s to react. Check that tradeoff with real latency before tuning.

## Match and seats

- With one player, offer unscored scoop practice against a stationary training pup that cycles real and fake squats. Show “Waiting for a friend.” With two or more, count down three seconds and lock the connected roster at kickoff.
- Each whistle assigns the first half of the seat order, rounded up, as dogs. The rest are people. Rotate the order one seat after each whistle. Play the smallest whole number of rotations giving at least six whistles, so each player gets the same number of turns as a dog and the same number as a person. For example, three friends play six whistles and each gets four turns as a dog and two with a scoop.
- Keep positions between whistles. Start on evenly spaced lawn spots, with a default facing toward center. After all piles resolve, clear circles and cooldowns and show the next roles for 1.3 s before movement resumes. A whistle takes at most 7 s including that reveal. End with the leaderboard instead of the last reveal. Share first place on a tie. Start a fresh countdown after five seconds of results.
- Mid-match arrivals watch with “Playing next round.” Reserve disconnected seats for their gateway identity, clear movement and keep the current exchange running under the normal deadlines. Reconnecting restores the same role and score. If anyone is still missing at the end of that exchange, void the interrupted match, explain why and restart with the connected roster. This avoids farming an absent opponent. With fewer than two at the boundary, return to waiting. Empty lobbies clear all match state.

## What makes it different

In tag, catching up is enough. Here the faster human can shadow the dog all day and still waste a swing. In a reaction game like whack-a-mole, seeing the target is the cue to hit it. Here the target arrives too late to react. The fun to test is whether a friend who fooled you once can get you to hesitate on the next **real** squat.

## Implementation and abuse cases

Keep the prototype in `prototypes/poopy-scoopy/` with its manifest, original SVG cover, package, Three.js client, server, isolated simulation and adjacent tests. Follow the existing authenticated game socket and health contract. Leave shared packages, gateway, dashboard and release catalog unchanged.

- Only the gateway supplies identity. Keep IDs as strings. Reject duplicate live tabs and an eleventh seat, counting watchers and reserved seats. Render bounded names as text. Spectators cannot move or score.
- Accept only finite normalized movement and a boolean action state. Reject unknown fields, binary messages, malformed data, payloads over 512 bytes and over 60 messages per second per socket. Coalesce movement and debounce action edges on the server. Clear stale input and drop stalled peers. Never trust client timing, position, role, target, score or admin claims.
- The server owns the clock, movement, fake allowance, circles, pile lifetime and scoring. Bound state to ten seats, one pending pile per dog and one circle per person. Use one simulation loop, skip backlogged sends and dispose listeners, animation frames and GPU resources on exit.

## Checks before promotion

- **Automated.** At 20 Hz test release on ticks 15 and 16, forced squat on tick 80, fake into a fence, early and late scoops, circle edge, exact expiry, overlapping claims, multi-catch, repeat spam and one point per dog. For every roster size 2–10 verify role counts, match bounds, ties, cleanup and rematches. Cover spoofing, stale input, duplicate tabs, the eleventh join, spectators, reconnect and a disconnect on the scoring tick.
- **Local play.** Run the repository checks and `npm run dev`. Try solo practice, then two independent browser sessions. Reproduce the worked bluff and a clean catch, swap roles, compare scores and rematch. Exercise keyboard and simultaneous touch, blur, cancellation, phone layout and ten clients. Verify authenticated routing and admin start/stop. Record results using the [playtest rubric](../docs/playtest.md).
- **Pending human.** Play three rounds with at least two friends on physical desktop and mobile. Ask who fooled whom and whether they want another round. Record the longest idle wait and whether people can tell a whiff from lag. If always shadowing or always faking wins, retest one timing change at a time. No fun or device claims yet.
