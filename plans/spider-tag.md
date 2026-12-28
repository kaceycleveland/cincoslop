# Spider Tag — Planning

Workshop idea [#1 / issue #5](https://github.com/kaceycleveland/cincoslop/issues/5) · Stage: Planning · Proposed slug: `spider-tag`

**Status:** Design proposal for independent review. No prototype, production changes, live playtest or deployment is included in this stage.

## Hook and audience

A tiny spider on the floor can sprint straight up the wall and cut around a corner to escape a friend. The friend who tags it gains a teammate rather than eliminating a player. The tension changes from one pursuer versus a room full of runners to a coordinated hunt as the web closes in. The last untagged spiders try to survive the clock.

For 2–10 friends, with the sweet spot expected to be 4–8, short rounds and no prior skill or setup beyond the existing Cinco lobby. Original low-poly spiders and an oversized ordinary bedroom make the climb readable and amusing. No gore or realistic scary imagery. Solo practice teaches wall traversal without pretending to test multiplayer.

**30-second explanation:** You're a tiny spider in a big room. Use WASD or the touch stick to crawl across the floor, up any wall and around corners. One spider starts as a tagger. If a tagger touches you, you become a tagger too, so help catch the others. Runners win if anyone stays untagged until time runs out; taggers win if everyone is converted. Watch the role badges, not just colors. Next round starts automatically.

## First playable scope

- One enclosed, recognizable room, approximately 14 × 10 × 6 world units, with a floor and four climbable walls. The whole floor and wall-to-wall vertical seams are traversable; the top boundary stops motion. No ceiling traversal in v1. A bed, desk and rug establish scale; at first use wall-safe decorative geometry outside the crawl/contact paths, not invisible collision or complex furniture climbing.
- Distinct low-poly eight-legged spiders with visible body direction, foot cycle, and body plane aligned to the current surface. Use reusable primitive meshes, materials and original SVG cover; no external asset calls.
- A high trailing, surface-oriented third-person view. Show a room landmark, edge guide, and a surface icon to make walls and transitions understandable. Near-camera wall/geometry may fade or be clipped **visually**; gameplay surfaces never disappear from the server. Avoid sudden camera snaps, occluding the player, or showing apparently reachable opponents behind a solid blocker. No first-person or VR requirement.
- No projectile, web trap, jump, stamina, ability tree, items, voice/chat, bots, procedural rooms or persistent progression. The social choice is pursuing versus escaping and coordinating separate routes. Add nothing else until traversal and conversion work reliably with two humans.

## Controls and camera

| Input | Action |
| --- | --- |
| WASD / arrow keys | Crawl in the displayed screen-relative tangent directions. |
| Touch pointer stick | Equivalent two-axis analog crawl; lift/cancel releases the stick. |
| Release / blur / disconnect | Immediately neutralize local input; server expires stale input. |

Keyboard diagonals and the touch stick are normalized to a unit-length intent. There is no attack button: proximity and a valid contact path trigger a tag. Use a fixed local movement basis per surface, transported across a seam, with camera orientation eased to that basis; no client-reported view or position determines authoritative movement. Holding forward over an edge continues the same crawl direction onto the next face rather than reversing or requiring a second input. Camera smoothing is visual only; use a consistent transported basis for inputs during the transition, no accumulated roll drift after a full circuit. Make the seam indication and a clear role label readable at phone widths. Avoid introducing camera gestures that compete with the touch stick.

## Round loop and roles

Initial tuning values, to be tested rather than treated as balanced facts:

| State | Behavior |
| --- | --- |
| Connecting / solo practice | Show lobby count and instructions. One spider can crawl all surfaces safely, with no scoring or simulated friends. |
| Countdown | With at least two players, reset surfaces and roles, show 3 seconds and a clear starting tagger marker. Freeze tag decisions. |
| Playing | 60-second round. One starting tagger; all others runners. Taggers move at 5.5 units/s and runners at 5.0 units/s initially. Server chooses separated, legal start points at least 3 units apart along the connected surfaces. |
| Conversion | Contact within a proposed 0.85 surface-distance radius with a valid unobstructed path converts the runner immediately, once. The new tagger can move and join the hunt, but cannot convert others until 0.5 seconds later. No eliminated players. |
| End | All eligible runners converted before the deadline: taggers win. One or more runners remaining when the 60-second deadline is reached: those runners win. Server result is final. Show each surviving/converted player's own outcome, then 4 seconds before the next countdown. |
| Replay | Reset positions, roles, grace and time; rotate the starting tagger among current eligible players so the same friend is not repeatedly chosen when membership is stable. |

Use authoritative tick-based round start/end and an integer tick conversion lock (30 Hz target). At the deadline, evaluate timeout before any later contact; contact during the last legal tick can win. Compute conversions from the roles at the beginning of a tick so simultaneous contacts do not cascade or award duplicate tags. When two taggers reach the same runner, apply one conversion, with a fixed server ordering for any attribution. Distinct role shapes/icons (e.g. ring/crown plus labeled HUD) supplement colors, and a brief readable visual burst shows conversion. No need to add scoring complexity: optional session-only team wins and a personal tags/survived readout reset on leaving the lobby; no public identity or persistent leaderboard.

## Technical approach and feasibility

Current shared `packages/arena/server.ts` (30 Hz) integrates only x/z positions, and its generic round ends on survival/elimination. `packages/arena/client.ts` uses planar orthographic arenas, so forcing walls or infection into its existing Rules interface would be misleading. Use dedicated prototype-side simulation and Three.js presentation under `prototypes/spider-tag/` in the **Development** stage. Reuse the existing gateway routing/authentication, workspace/build discovery, applicable connection/lifecycle and input conventions, avoiding changes to production games/shared arena semantics. If a reusable helper is necessary, isolate it initially and have it reviewed in Development.

- **Server surface model:** Use explicit face IDs (floor, north, south, east, west), local bounded coordinates, tangent basis vectors and outward-to-room normal. A face transition transports remaining movement across a predefined adjacency/edge transform and rotates the tangent basis continuously. Clamp to legal face bounds, stop at nonadjacent/top edges, handle an exact vertex deterministically by sorted seam order, cap seam iterations per tick. Do not use arbitrary client collision physics or client-controlled positions. Build tests around reversible adjacent face transforms, conservation of traveled distance, legal coordinate bounds, and no drift over repeated loops.
- **Tag geometry:** Evaluate same-face contact from plane distance. For immediately adjacent faces, unfold around the shared edge and test the path within the shared seam; this ensures two spiders touching across a floor/wall or wall/wall seam can convert. Reject faces that are not directly adjacent and paths outside their legal face bounds, across disconnected surfaces or through an actual blocking collider. Use a server-authoritative segment/obstacle test if gameplay collision obstacles are introduced; v1 decorations are not obstacles. A 3D world-distance-only test is not sufficient. Use a bounded swept/closest-contact test over each tick's traversed surface segments so a crossing at speed cannot skip a valid tag. Make the rule symmetric and test both directions at each seam. No tagging through the room or inferred tags from the renderer.
- **Snapshots:** Round phase, server tick/time, eligible roster, role, surface/position, movement orientation, serialized outcome and tags only. Client uses interpolation for visual smoothness and animates the spider limbs from traveled movement. Do not expose Discord IDs or private identity keys in snapshots, as the existing shared server masks IDs. Never accept client-proposed identities, coordinates, role, score, tags, phase, timer, or admin privileges. Only bounded directional and neutral intents.
- **Networking:** Use the same authenticated gateway socket and internal arena authorization, 2–10 seats, duplicate-ID guard, bounded payload/rate and message validation. Validate finite normalized axes, reject malformed traffic, clamp or discard oversize/unknown input; bound tick, per-peer message processing and broadcasts/backpressure. No client message changes membership, score, or administrative state. Server tick owns transitions, and each frame is an immutable view of the authoritative state. Keep session gates and origin controls unchanged.
- **Performance:** One room, ≤10 figures, shared geometry/materials and simple lighting; no remote assets, dynamic Worker handles, paid services, expensive shadows or postprocessing. Cap display pixel ratio at 2 as in existing clients, keep the scene/render loop bounded; dispose on leave. Aim to sustain 30 Hz server ticks and playable 30 FPS on the tested mobile browser, record actual results in Test. Do not promise measured performance now.
- **Packaging:** Preview only via `npm run dev` in Development. Proposed slug equals folder/game manifest; match current metadata and auth conventions. No edits to `games/`, workspace lock, Cloudflare routes, VM, secrets or production code in Planning. A Deploy PR will be a separately reviewed human-controlled decision. Cloudflare remains Free under documented asset and domain budgets.

## Join, leave and abuse cases

- One player practices. The second starts countdown; players who arrive during countdown are eligible at the next reset if before start. Joins while playing become spectators in the room HUD with a visible next-round wait; never spawn a runner in progress. Spectators count toward the 10-seat cap. Prevent duplicate identity sessions just as current arena does.
- A disconnect removes the player from the simulation and neutralizes its input. No disconnection counts as a successful tag, win or loss. A sole remaining tagger disappearing, or the final runner disappearing without conversion, aborts the current round without awarding a win and restarts with remaining eligible players after a clear message; with fewer than two, return to solo practice. Non-final leaves remove that participant and continue. A mid-round reconnect follows the same spectator policy; never resurrect previous movement or roles. A new round rebuilds the roster from connected peers and clears all conversion timers.
- Invalid intents, floods, duplicate tabs, eleventh join, old socket packets, stale frame, spectating input, and resource exhaustion must not let a client move, tag or score outside its assigned active state. Track monotonic server ticks; stale snapshots cannot regress displayed role. Avoid user-supplied HTML; label text safely. Rejoining and restarting should not leak intervals, listeners, peers, mesh resources or animation loops.
- No unfair tags via corner shortcuts through geometry, camera advantage, same-tick chain reaction, or misrepresented role due to color blindness. No hiding under unrendered decorative objects. Clear start spacing and no spawn tag before countdown.

## How it is different

Hex Panic removes the floor to force elimination; Orbit Bump shrinks a ring and uses knockback. Spider Tag keeps the room intact, makes walls navigable and changes the social relationship when touched. A converted runner can immediately choose a second approach route or cut off a friend on another wall instead of waiting for the next round. The original interaction to verify in playtest is whether teammates actively coordinate routes across surfaces and whether runners use a corner to outwit pursuit. The room is not merely a different skin over a flat arena.

## Development and Test acceptance plan

Prioritize the first two-client loop before art polish: **floor → wall → second wall → valid corner tag → both clients agree → reset roles.** Only add polish when this is clear with keyboard and touch.

| Check | Expected evidence |
| --- | --- |
| Surface math | Deterministic unit tests for all four floor seams, all four wall seams in both directions, top stop, vertices, reverse traversal, bounded long circuits and normalized diagonal speed. Fixed tick/time; verify no penetration, jump or coordinate drift. |
| Tag decisions | Two-client and deterministic server tests for same face, each adjacent seam, fast crossing, nonadjacent/opposite wall, beyond-radius, blocker where applicable, duplicate actors, grace, no same-tick cascade, last legal tick/deadline and simultaneous tags. Exact one conversion and consistent team result. |
| Round lifecycle | Solo, 2 and 10 players, 11th rejection, start/countdown join boundary, spectator mid-round, duplicate tab, reconnect and disconnect of last runner/tagger, repeated resets, tie/timing, clean return to practice, no phantom scoring. |
| Keyboard and touch | Desktop keyboard plus a real touch device when available; test all seam approaches, diagonal input, hold across corner, release/cancel, focus loss, camera continuity, resize/portrait/landscape, role badge legibility at narrow widths. Record devices, screenshot/video and any untested cases. |
| Authority and resources | Simulated malicious client input (forged IDs, coords, tags, scores, role/phase, malformed/nonfinite/oversize/flood) rejected; gateway auth/Origin/Host/session, internal secret access, seat limits, stale input and backpressure; 10 clients for repeated rounds, server tick and client FPS observed, no unbounded resource growth. |
| Real group fun | At least two people playing three rounds under `docs/playtest.md`; observe route choices, laughs, stuck moments, actual slowest wait and willingness to rematch. Test 2-player fairness as well as larger groups if available. Simulated tests do not establish fun. |
| Repository checks | On exact implementation SHA: Node 24, `npm ci`, `npm run format`, `npm run cf:check`; run local preview on two authenticated-local browser sessions. Document checks, asset footprint, and fail/untested items before Deploy. |

The Test stage must record actual build SHA, test date, devices/browsers and participants and mark bugs, novelty, fun, and directives pass/fail/untested. Block Deploy if any required evidence is missing; no claims of a playable or released game at Planning. The release operator is responsible for later live checks and rollback; this document-only change has no production behavior or assets to roll back.

## Planning reviewer checklist

- [ ] A second agent can implement the 30-second explanation without inventing team rules.
- [ ] Wall traversal and the camera approach are feasible with bounded surface geometry; no shared planar rules are silently treated as 3D.
- [ ] Runner/tagger transitions, timing and lifecycle are explicit for 2–10 players.
- [ ] There is a genuine social choice distinct from Hex Panic and Orbit Bump, and a concrete test for it.
- [ ] No request for credentials, production changes, real release or scope beyond Planning.

Review this plan on the latest commit. Development, Test and Deploy remain separate stages with their own evidence and review.
