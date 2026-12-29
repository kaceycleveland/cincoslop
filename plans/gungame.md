# Gungame — Planning: Relay Rumble

Workshop idea [#2 / issue #18](https://github.com/kaceycleveland/cincoslop/issues/18) · Stage: Planning · Proposed slug: `gungame`

**Status:** Approved Planning design, with Development art-direction clarification from the operator: use distinct fictional FPS guns, not toy gadgets. The development prototype and evidence are tracked separately; no production deployment.

## Hook and audience

A first-person arcade FPS competition in a compact industrial arena: every time you tag out a friend, your gun transforms into the next of 15 fictional guns. Your lead is visible, but your next gun changes how you play. The last rung is an especially close-range light pulse, so the leader has to get back into the action to finish while everyone else catches up. First to complete all 15 wins. No one sits out after a tag.

For 2–10 friends, expected sweet spot 3–6, quick rematches and no prior shooter experience required. Keep the original game title for the Workshop and use an original in-game subtitle, Relay Rumble. The visuals use original, stylized fictional FPS gun silhouettes and geometric armored avatars, with no real weapon replicas, borrowed assets, recognizable maps, gore or copied game interface.

**30-second explanation:** Move around the arena, aim and hold the fire button to fire a fictional shot. Tag out another player to advance one rung and get a new gun. If you get tagged out, you respawn with your current gun; your progress never goes backwards. Watch the shared 15-step board: the player on top becomes the one to beat. The first to finish all 15 wins. At the timer, the highest completed rung wins; equal leaders draw. Play again automatically.

## First playable scope

- One enclosed, flat-floor 3D room with a central open loop, four colored landmarks and two short side passages around simple visible rectangular blockers. No stairs, jumping, doors, breakable cover, vertical traversal or multi-map rotation. Make routes and opponents readable rather than building a large empty map. Use one server-defined static geometry description for collision and visual meshes.
- Three.js first-person camera at fixed avatar height, simple stylized avatars with readable seat color, silhouette/number and short labels; a distinct fictional gun silhouette and visible feedback in the player's view. A local colored cue and a short flash show a confirmed tag, transform and respawn; reduce motion option, no camera shake by default.
- A compact shared progression board with all connected competitors, current 1–15 rung, countdown and clearly marked leader (joint leaders if tied). Tags/transform cues are visible to friends, but do not render opponents through walls (snapshots still contain positions, not full anti-cheat protection). Label patterns in addition to colors. A struggling player can choose routes favoring their current pulse rather than being stuck watching the leader.
- No loadouts, inventory, ammo economy, real weapons, purchases, teams, chat, persistent progression, external assets or new shared-package features. A single original SVG cover and primitive meshes/materials are enough for v1. No music required.

## Controls

| Input                                     | Action                                                                                                                                                                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| WASD / arrows                             | Move relative to current horizontal view. Diagonals normalized.                                                                                                                                                                            |
| Mouse                                     | Click to enable pointer lock; move to look, hold primary click to fire. Escape releases camera and neutralizes input. Offer drag-to-look and an explicit fire button when pointer lock is unavailable.                                     |
| Touch                                     | Left pointer stick moves; right-half drag looks, dedicated large fire button can be held simultaneously. Lift/cancel releases each pointer independently. Avoid browser scrolling/zooming only on active play surfaces, keep menus usable. |
| Focus loss, visibility change, disconnect | Clear movement and fire, release pointer captures/lock; server independently expires stale intent.                                                                                                                                         |

Show controls before entering play. Camera look is locally responsive, but server accepts only bounded finite view and movement intent and decides all scoring. Keep aim readable at phone widths, with an uncluttered center reticle and progress board; both landscape and portrait remain usable. Avoid auto-aim or exclusive mouse-only features in v1.

## Round and progression

Initial timing targets, not demonstrated balance:

| State     | Behavior                                                                                                                                                                                                                                                                                                                         |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Practice  | One player can move, look and tag a non-player geometric practice target. A completed ladder loops for practice only; practice never grants competitive wins.                                                                                                                                                                    |
| Countdown | When 2–10 seats are connected, show 3 seconds; reset rungs to 1 and place players at separated legal starts. Freeze competitive movement/fire; include arrivals before playing begins.                                                                                                                                           |
| Playing   | Up to 4 minutes. Every avatar starts with the same small tag meter. Confirmed pulses drain it; the last eligible rival to deplete it advances exactly one rung, regardless of other contributors. No assists advance anyone, and self/environment/leave events never count.                                                      |
| Respawn   | A tagged-out player waits about 1 second, then returns at a server-selected free start, retaining current rung. Brief visible protection (about 1 second) is cancelled before the first otherwise eligible outgoing shot; down players cannot shoot, and still-protected/down targets cannot be hit. Reset tag meter on respawn. |
| Finish    | Advancing from rung 15 completes the ladder. Distinct completions in the same server tick tie; finish once, freeze input/score, show the result and progress. At 4 minutes, compare completed rungs only; equal highest rungs draw. Deadline checked before new scoring.                                                         |
| Rematch   | Show result about 4 seconds, then countdown again with current roster. Session-only wins optional; reset all round timers, meter, cooldowns and input.                                                                                                                                                                           |

All 15 guns are original fictional arcade abstractions. Implement them from a small set of shared visual/query patterns, not 15 bespoke simulations. One tag-out per rung, including the final close-range pulse; no bonus leaps or losing rungs. Start with these identities, then tune the virtual ranges and cadence during Development/Test:

| Rung | Gun       | On-screen feel                                                |
| ---- | --------- | ------------------------------------------------------------- |
| 1    | Warden    | Simple bright single pulse.                                   |
| 2    | Vesper    | A paired pulse with one shared tag event per target.          |
| 3    | Morrow    | Broad short-range fan.                                        |
| 4    | Lancer    | Narrow long-reaching light.                                   |
| 5    | Rook      | Quick soft pulses.                                            |
| 6    | Comet     | Deliberate heavier pulse with a longer pause.                 |
| 7    | Ribbon    | Wide middle-range sweep.                                      |
| 8    | Flicker   | Lightweight pair with a shorter pause.                        |
| 9    | Lantern   | Slow bright short-range sweep.                                |
| 10   | Prism     | Narrow pulse with a bright split visual, still one tag event. |
| 11   | Popper    | Broad near-range pulse.                                       |
| 12   | Spark     | Fast, low-meter-drain single pulse.                           |
| 13   | Beacon    | Precise slower light, visible on the board.                   |
| 14   | Ripple    | Broad, modest-reach pulse.                                    |
| 15   | Last Word | Short reach energy ring; visible finale.                      |

Use three bounded query shapes (narrow line, paired line, short fan/ring) with shared server resolution and simple numeric gameplay tuning, not physics projectiles or real-world firearm behavior. The final rung is deliberately harder to finish from a distance. Make every rung visually distinguishable in the HUD; if a variant feels redundant, retune it in the same shared shape family. Only the server's confirmed tag event promotes a player and triggers the transform. Keep the tag meter/feedback clear and don't rely on color alone.

## Technical approach and feasibility

- Current `packages/arena/server.ts` and `client.ts` are planar survival/knockback helpers, not first-person ladder scoring. Like Spider Tag's dedicated `round.ts`, build a game-specific, deterministic simulation and strict input parser under `prototypes/gungame/`. Reuse the existing gateway/authenticated socket, connection, manifest and lifecycle conventions. Require no shared or production-package change in the first prototype.
- Use a 30 Hz authoritative tick. Server owns legal movement, yaw/pitch limits, collision with room geometry, virtual pulse/obstacle intersection, cooldown, target meter, respawn, protection, rung, deadline and result. Renderer can interpolate but never decide a hit. Derive the virtual query from the player's server position and accepted view intent, and reject blocked or out-of-range targets. Bound the arena and max query count by the 10-seat roster and fixed shape table. No client-proposed tag, target ID, position, score, time or admin action.
- Process one accepted virtual pulse per eligible cooldown. Resolve pulses from an immutable start-of-tick view; for multiple contributors to the same tag-out, apply a fixed, documented ordering (rotating seat priority per tick) and attribute exactly one decisive event. A pulse crossing more than one avatar can drain at most one eligible target (nearest legal intersection); a pair/fan cannot produce two rung advances in one tick. Apply all accepted promotions, then decide simultaneous finish and the deadline. Do not carry old gun events into the next rung.
- Use the existing server-side identity header/authorization checks without exposing actual Discord IDs to clients; ephemeral seat/serial for presentation. Validate finite normalized movement, wrapped horizontal look, bounded vertical look and strict boolean fire; bounded message size (512 bytes as existing), no binary/unknown fields, server rate cap (60/s maximum following Spider Tag), neutral stale input (at most 1 second), socket timeout/backpressure, no unbounded lists or particles; lifetime cleanups. Treat player names as text. Reject unsupported or forged input before it reaches simulation.
- For spawn selection, choose from fixed separated legal pads, prefer free space not occupied by opponents, and use consistent short protection. Never place an avatar inside a blocker; if every pad is temporarily invalid, wait for a legal pad rather than spawn in geometry. Bound all loops and preserve player progress.
- Snapshot tick, phase/clock, masked seat/serial, alive/respawn, tag meter, rung, visible pose, events with bounded sequence and final result; send no server secrets or account IDs. Use visual smoothing only, not hit claims from client interpolation. Start with current gateway local preview; no networking integrations or settings changes.
- Three.js using simple reusable meshes, low-cost lighting, capped device pixel ratio (2), limited pulse effects and no remote textures, costly shadows or postprocessing. Target stable 30 Hz and playable 30 FPS on phone, measure rather than promise. Match existing game manifest fields, slug and cover conventions. Assets-only Cloudflare budget and VM trust boundaries remain unchanged. No real account access, Cloudflare/VM work or production code in Planning.

## Join, leave and abuse cases

- Solo practice; joining before countdown ends competes in the reset. Mid-round entries (including reconnects) spectate with next-round time, no attacks or ability to manipulate score. Spectators count toward ≤10 seats; duplicate identity is rejected. Reconnect never resurrects obsolete movement or rung. All connected seats eligible after reset.
- Disconnect removes the participant and its input atomically. A leave does not grant a tag/advance, and prior queued input from the old connection cannot score. With fewer than two active remaining players, abort without a win and return to practice or new countdown if spectators are waiting. Otherwise continue; departed players cannot win at deadline. Rejoin follows spectator rule; no stale-state transfer.
- Prevent impossible position/view values, wall bypass, rapid-fire packets, old session/input reuse, malformed/oversize/flood and spectators firing. Test protection boundary, simultaneous tags, duplicate pulses, grant-once, deadline, disconnect while tag pending, timeout, ties, reset, 11th join and 10-client bounds. No gameplay chat, public personal data or persistent identity leaderboard.
- No hiding by disconnecting/rejoining to recover score, no spawn farming through immediate unavoidable tags, no leader wallhack. Repeated intentional teaming is an ordinary social choice in a friends-only lobby; no public ranking or reward system. Keep spectator information from granting unfair active inputs. A stuck final rung or frustrating long waits is a balance defect to retest, not evidence of fun.

## Original interaction and differences

Hex Panic is about surviving disappearing tiles; Orbit Bump is about pushing rivals off a ring. Relay Rumble does not remove players from the round or change the floor; an advancing player repeatedly changes what kind of encounter they prefer while opponents remain in play. Unlike a conventional static-loadout arena, the shared visible ladder makes the changing leader a social focal point and the short-range last rung gives friends a last comeback window. The choice to test is whether a friend near the finish takes a risk in the open, while a trailing friend chooses a different route to suit their own current gun. The requested genre's progression concept is the inspiration only, not copied assets, levels or specific real-world weapon roster.

## Development and Test acceptance plan

First playable milestone: two actual local browser windows join, play an entire 15-rung round with at least one genuine visible transform and respawn, agree on the winner, then reset; test keyboard and browser touch input. Build the smallest loop first, then fill all 15 table entries before submitting Development.

| Check                  | Required evidence                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Progression and timing | Deterministic tests of all 15 advances, meter depletion, no assist advance, missed/blocked pulse, cooldown held/released input, protected/down/spectator no scoring, simultaneous finish draw, last legal tick and deadline, timer tie/highest rung and repeat reset. Test no double advance per pulse/tick, no outdated pulse after transformation.                                           |
| Geometry               | Fixed test arena: legal walks and diagonal normalization, no crossing blockers/bounds, exact closest legal virtual target, visible wall blocking, no out-of-range hits, no spawn overlap, capped iterations/query count.                                                                                                                                                                       |
| Lifecycle and security | One practice player, 2 and 10 active clients, 11th denied, duplicate tabs, countdown join, spectate/reconnect, disconnect during tag/finish, stale messages and forged IDs/position/score/role/time, malformed/nonfinite/extra/binary/oversize/flood input, timeout/backpressure, cleanup across repeated rounds. Verify existing gateway auth/session/origin/host and seat limit stay intact. |
| Controls and visuals   | Actual two clients via `npm run dev` on Node 24; desktop pointer lock and fallback, focus loss, keyboard, touch multi-pointer move/look/fire/lift/cancel, resize/portrait/landscape, readable 15-step board, feedback, no stuck input; record browser/devices and screenshots where useful. Actual real device testing can remain pending human in Test.                                       |
| Novelty and pacing     | Compare routes and last-rung pursuit choices with Hex Panic and Orbit Bump during repeated play. Record whether 15 advances happen before deadline, time to first tag, downtime, slowest wait, finals stalls, input fairness and one change to retest. No claim of fun from simulated clients. Human fun test: ≥2 people, ≥3 rounds per `docs/playtest.md`; mark pending human until observed. |
| Repository and release | Node 24, `npm ci`, `npm run format`, `npm run cf:check`, `npm run test:prototypes` on exact staged SHA. Report test counts, failures, asset size/file budget and untested items; full local two-client round, no production verification in Planning. Human operator alone does final production merge, authenticated release smoke and rollback.                                              |

Test stage records actual SHA/date/participants/devices, bugs, novelty, fun and directives using the rubric; hold Deploy for failed/untested areas except explicitly pending human fun/real devices. Planning requests only independent design review and does not implement or release anything.

## Planning reviewer checklist

- [ ] 30-second rules, controls and 15 distinct fictional gun rungs are unambiguous.
- [ ] One compact arena, reusable virtual queries and server-owned ladder are feasible in the existing stack.
- [ ] Join/leave, tie, spawn, deadline, scoring, abuse handling, desktop and touch behavior are specified.
- [ ] Original social choice differs from two existing Cinco games and has concrete playtest criteria.
- [ ] Only this plan is changed; no deployment, production changes or actual playtest claims.
