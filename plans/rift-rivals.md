# Rift Rivals — Planning (Cinco #5)

Workshop [issue #42](https://github.com/kaceycleveland/cincoslop/issues/42). Build an original 2D browser arena brawler, not a recreation of any existing game's characters, art, map, names, sounds or abilities.

## Hook and target group

For two to four friends who want a fast, expressive fight that rewards coordination more than memorization. The hook is **build together, fight together**: one player can shove enemies into a teammate's glowing hazard, save an ally with a shield, or trade damage for space while the teammate grabs a contested heal. Between rounds, players make visible upgrade choices; a loss is a chance to change the next fight, not a permanent disadvantage.

30-second explanation: Choose a fighter, move with WASD or a left stick, aim and attack with the mouse or right stick, use two abilities and dodge. Work with your teammate to knock out the other team before the arena closes. After each 45-second fight, pick one of three upgrades. They last until the match ends. Win three rounds to claim the match.

## Smallest playable version

- One overhead, orthographic Three.js arena, two mirrored wall layouts, four fighters and six stackable upgrade effects.
- Exactly two active competitors (1v1) or four (2v2); equal-size teams only, no AI teammate, no matchmaking, no persistent progression. Maximum four connected/reserved lobby seats. With three players in the lobby, wait for a fourth or for a player to voluntarily leave; show the reason and allow unready. A lone player can use a stationary practice target with no scores or upgrades. Start a new match only with exactly two or four connected, ready humans; a late join waits until the lobby resets.
- Three round wins; each round at most 45 seconds. No shops, minions, lanes, equipment recipes, simultaneous arenas, voice integration, accounts beyond existing gateway identity or external services. Larger tournaments are a later iteration, not a prerequisite.

## Controls and presentation

| Action                                  | Desktop                                 | Touch                                       |
| --------------------------------------- | --------------------------------------- | ------------------------------------------- |
| Move                                    | WASD or arrows                          | Left virtual stick                          |
| Aim and basic attack                    | Mouse position, hold primary button     | Hold right aiming stick outside dead zone   |
| Ability 1 / 2                           | Q / E                                   | Distinct labeled buttons beside right stick |
| Dodge                                   | Space                                   | Dodge button                                |
| Choose fighter, ready, upgrade, rematch | Click/tap or keyboard-focusable buttons | Same buttons                                |

Aim toward the pointer from the fighter; remember the last nonzero direction when a stick is released. Abilities use current aim; use no aim assist in v1. Basic attack fires on the server's cooldown while held. Q/E/dodge are explicit rising-edge requests with no repeat on held key. Touch targets ≥44 CSS px, independent pointer capture for both sticks, buttons do not consume the movement stick; cancel all held inputs on blur, pointer cancellation, backgrounding or disconnect. Never bind browser back or page scrolling outside the game surface. Keep menus keyboard accessible, and mark abilities ready with icon, name and cooldown numeral, not color alone.

## Arena and match

Use a 20 Hz server-authoritative tick with orthographic interpolation (20 Hz snapshots or less). Arena is a 24 × 18 unit rectangle centered at (0,0); players have radius 0.4. The server picks one of two mirrored layouts per round: two 1.4 × 3 rectangular pillars at x=±4, z=±2.5 (opposite diagonal for the other layout). Pillars block movement, projectiles and direct effects that require line of sight. Spawn at x=±8, z=0 (1v1) or z=±2 (2v2); alternate sides by round while retaining teams. Move at 4.5 units/s; clamp diagonal input to unit length. Dodge travels up to 2.4 units over 0.2 seconds, collision-clipped, with immunity from fighter damage only during the dash; 5-second cooldown. No immunity to zone damage.

1. Lobby: choose fighter (duplicates allowed), select ready. Server assigns seats in stable join order, alternating teams, shows assignments and locks roster for match after all active players ready. Reusable solo practice; leave practice immediately when a matched round begins. Start with a 3-second countdown, no movement or combat.
2. Fight: HP and cooldowns reset for all players at each new round; upgrades persist. No friendly fire. KO players spectate the remainder of the round. Healing motes at (0,±5) appear at 8 s and respawn 10 s after collection, restore 20 HP capped at max, cannot be consumed at full health. Resolve same-tick contact deterministically by distance then seat index; one collection only. No pickup through walls.
3. Safe zone: initially entire arena; show visible inset warning at 17 s, from 20–45 s shrink a centered rectangular safe area linearly from half-extents (12,9) to (2,2). Outside damage is 8 HP/s, escalating linearly to 20 HP/s at 45 s. Use fractional HP or integer fixed point; no frame-rate dependence. Zone ignores shields and dodge immunity. Keep both visible boundary and danger hatching.
4. Score once after each tick's simultaneous damage resolution: knock out all opponents to win. Simultaneous team wipe is a draw. At 45 s, compare surviving team's total current HP / original roster total maximum HP (KO counts zero, shields excluded), compare by cross-multiplying fixed-point totals (exact tie is draw). Countdown and upgrade clocks do not count toward 45 s. Wins persist; first to three wins ends match. Seven fought rounds maximum (including draws) to prevent stalling; if neither reached three, higher wins ends match, tied wins ends in draw. Show explicit round and match result and why.
5. Upgrade intermission (10 s) after nonfinal rounds: each active player receives three distinct server-dealt options; choose one, or deterministic default at timeout. Choices lock once confirmed, show teammate's selected card, start next countdown when all connected active players lock or time expires. No new cards for reconnects. Match end invites all active players to Rematch or return to lobby; reset all upgrades and scores, clear queued input, and require fresh ready.

## Four original fighters

These are first-pass tuning values to test, not balance claims. All share move and dodge. Basic attacks are direct directional hit arcs/bolts, not auto-targeted. Telegraph all damaging abilities; each cooldown starts only on an accepted cast. Projectiles despawn on first legal hit/wall/boundary or 1.2 s lifetime. No projectile penetration or homing.

| Fighter               |  HP | Basic                                       | Ability 1                                                                                                             | Ability 2                                                                                 |
| --------------------- | --: | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Cairn (bruiser)       | 125 | 12 HP, 1.7 range, 0.65 s cooldown, 100° arc | Faultline: 0.35 s windup, short 3 × 1.5 lane, 18 damage and 1.2-unit push, 7 s                                        | Bulwark: 25 shield, 2 s, 10 s                                                             |
| Glint (ranged caster) |  90 | 9 HP, 7 range, 0.8 s, bolt                  | Prism Pool: aimed center up to 4 units in clear line, 0.6 s warning, 1.7 radius, 6 damage every 0.5 s for 2 s, 9 s    | Flareburst: wide bolt, 20 damage, 6 range, 0.3 s windup, 8 s (distinct split visual only) |
| Slip (assassin)       |  90 | 11 HP, 1.5 range, 0.5 s, 90° arc            | Flicker: 3-unit collision-clipped dash with 0.25 s warning and 16 damage to enemies intersecting swept path once, 8 s | Mark: next landed basic within 3 s deals +12 damage (one charge), 9 s                     |
| Lumen (support)       | 105 | 8 HP, 5 range, 0.7 s, bolt                  | Beacon: restore 18 HP to closest living ally within 3 units and line of sight, self if none, 10 s                     | Shelter: 20 shield for self and allies within 2.5 units and line of sight, 2 s, 12 s      |

Bolts travel at 8 units/s; clamp range independently of lifetime. AoE and arc resolve against server shapes, not sprites; wall occlusion applies. Shield absorbs fighter damage before HP, never stacks (refresh to max of active and newly offered amount). KO cannot be revived. Push and dash use same sweep/collision. Ability telegraphs follow fixed aim/target at cast time; no later aim change, no cancel-and-refund. Server queues one cast per fighter at a time; clear on KO/reset, not on mere release. Disallow new fighter damage while dodging; both damage and healing resolve from start-of-tick live actors, apply shields then sum damage/heal, clamp and determine KO/win once. Explicitly document ordering in tests.

## Upgrade deck

Six original cards; each may be selected repeatedly up to three stacks (integer stack count). Server deals three distinct cards from uncapped effects per active player each intermission, using match/round/seat-seeded random derivation; ensure card IDs and offer epoch belong to that player. With at most six picks before round seven, at most two cards can be capped, so there are always at least four eligible.

| Card       | Per stack                                  | Cap (3 stacks) |
| ---------- | ------------------------------------------ | -------------- |
| Spark      | +10% base basic damage                     | +30%           |
| Swiftstep  | +5% base move speed (not dodge distance)   | +15%           |
| Deep Roots | +8 maximum HP; starts next round full      | +24 HP         |
| Afterglow  | +10% base ability damage only              | +30%           |
| Quick Cast | −8% base ability cooldown, not dodge/basic | −24%           |
| Aegis      | Gain 5 shield for 1 s on dodge completion  | +15 shield     |

Use additive modifiers, then one deterministic rounding rule (fixed-point HP and tick-ceiled cooldowns). No cooldown reset exploits mid-round, no multiplicative loops or stat transfers. Display both own and teammate's selected builds and opponent stacks openly at intermission end. Balance goals: shield/heal combos have counterplay via zone, burst damage have a visible telegraph; offer offense and defense choices without runaway scaling. No purchases or loot persistence.

## Style and social interaction

Use a bright, geometric floating garden with ivory stone, charcoal pillars and jade/magenta team accents, crisp orthographic silhouettes with shape/name markers, bespoke procedural tiles, shadows and readable rings. All original assets in the prototype; no imported franchise art/audio or remote fonts. Distinguish fighter roles by shape (Cairn hexagon, Glint diamond, Slip triangle, Lumen circle) and teams with solid vs striped outlines; telegraph danger with dashed boundaries and high-contrast inner fill. Avoid screen shake; respect reduced motion, cap effective pixel ratio to 2. Keep map, HP, time, score, upgrades and cooldowns legible on desktop and phone. Short ability descriptions and tooltips. Teammates can combo Faultline into Prism Pool, protect a close-range partner or contest a mote; this cooperative combat and build drafting distinguishes it from existing survival, tag, racing and solo gunplay games in Cinco.

## Join, leave, identity and authority

Use gateway-authenticated identity and its existing game session protocol; prototype-specific server/rules/client because the simple shared arena's one-action state cannot express two abilities and team scores. No changes to gateway, packages, release files or other games. Use original geometry, no new dependencies. Match seats are keyed by stable gateway player ID (string), not name. Reject duplicate live tabs and over-cap arrivals. In-match new identities cannot replace a roster seat; free seats may wait/spectate only, limited to four total connections/reservations; no interactions. A disconnected roster seat has a 10-second reconnect reservation: neutralize input immediately, keep HP/position/upgrades/round clock live (can be KO'd). Same identity may resume before expiry with fresh inputs; old socket/epoch messages cannot act. After expiry, forfeit the match to the still-connected opposing team (if both teams expire on the same tick, draw); no artificial score or rewards from practice or an abandoned lobby. In-match explicit leave follows disconnect policy; no early replacement or team switch. If all leave, cancel match after reservations expire and release memory. At lobby/rematch, expired seats free normally; clear match state and all timers.

Accept only bounded schema messages for input (finite directional vector, held basic bool, pressed action enums and monotonic integer sequence/round epoch), lobby select/ready and offer selection; identity, positions, HP, team, scores, damage, clock, RNG/cards, and cooldown all belong to the server. Reject malformed, oversized (>512 bytes), unknown action/keys, stale epoch or out-of-order sequence, invalid values and impossible phase actions. Respect existing gateway's normalized bounded JSON contract (direct arena rejects binary; browser gateway may normalize valid JSON); validate content regardless of framing. Rate-limit per peer (≤30 input messages/s burst 10, separate ≤5 menu requests/s), expire held input after 300 ms of silence, clamp vector, enforce server tick and action cooldown. Unknown or untrusted values never flow to DOM as HTML. Cap active projectiles to 32 total, ongoing effects to 8, no infinite history or timer per packet; a failed allocation rejects cast before cooldown starts. Max four seats/reservations; close invalid clients and clear handlers on stop. No additional credentials, outbound calls or personal data.

## Test plan (future evidence, not completed)

- Pure seeded simulation tests: two/four ready assignment, third waiting; solo practice no scoring; stable teams and spawn side alternation, range/collision at edges including swept dash and wall occlusion, unit-length diagonals, hit and shield priority, enemy-only damage, simultaneous KO, healing single claimant/caps, zone boundary 17/20/45 seconds; cooldown ticks and action edge/hold/watchdog; all four abilities and caps, projectile/effect lifetime/budget.
- Round/match cases: countdown frozen, one score per round, 45 s comparison normalizes max HP, double KO and exact timeout draw, three wins and seven-round cap, draft three eligible distinct choices each round with deterministic defaults, reject forged/duplicate/stale/other-player selection, additive stacking and reset on fresh match.
- Socket lifecycle: authenticated gateway identities, invalid/gross payloads, replay/oversize/flood, clients forging team/HP, no action from spectator/KO, disconnect while attacking/casting, reconnect old socket reset during combat and draft, exact reservation expiry and forfeit, simultaneous disconnect, rematch cleanup, full lobby.
- Actual local browser tests with two and four authenticated synthetic clients: full 1v1 and 2v2 match including a draft, mobile/touch + keyboard on separate seats, assess layout at 360 × 640 and landscape, visual cues and focus, rejoin after disconnect and full rematch. Record commands, actual results and screenshots; no real devices or fun claims from scripted browser runs.
- Human group play pending human: compare how quickly four newcomers understand a role, aim, dodge and draft; whether combinations feel earned rather than random, defensive builds stall, spawns feel fair, and phone controls obscure threats. Track round completion times and first-picked upgrades; adjust balance only from evidence.
- Run Node 24, npm ci, npm run format, npm run cf:check, npm run test:prototypes and npm run dev; keep all implementation and regression files in prototypes/rift-rivals/ until the human-gated Deploy stage. Check no shared runtime changes or production deploy. Revert prototype locally if needed; release rollback is a separate human-operated prior release.
