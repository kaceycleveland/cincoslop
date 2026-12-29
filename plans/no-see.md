# No See

[Workshop #4 · Planning issue #36](https://github.com/kaceycleveland/cincoslop/issues/36) · `no-see` · two friends · one shared result

## The hook

Rain on the glass. A lit opening in a line of roadworks. Your passenger calls “Left next” while you’re still threading the current gap. You hold the wheel straight until they hit **NOW**. A moment later they shout “Straight!” and you both hear the tires roll over the bridge joint.

**Teach it in 30 seconds.** The driver has the wheel and pedals but can only see the instruments. The passenger sees the road and calls the moves. Get through five gaps before time runs out. Swap seats for a different run. Finish both together, then try it without a single hit.

For two friends on a call or sharing a quiet room with separate screens. No microphone required. The question after a near miss should be “Did I say it too soon, or did you turn too late?”

## What each player does

- **Driver.** A close 3D view of a stitched steering wheel, amber speedometer, pedal indicators and the passenger’s two-line call display. The windshield is opaque. No scenery, reflected lane markers, minimap, automatic turn hints or directional collision cues. Use W/S or up/down for gas/brake and A/D or left/right to steer. On touch, hold a left or right pad with one thumb and gas or brake with the other. Release to coast and center the wheel. Brake wins simultaneous pedals, opposite directions cancel.
- **Passenger.** A stable forward view over the hood from the right seat. Both hood corners and the car’s center stripe are visible for judging clearance. See the speed and a small copy of the driver’s wheel. No vehicle controls. A/D or left/right stages **NEXT LEFT** or **NEXT RIGHT** without replacing the active instruction. Space sends the staged direction to **NOW** and clears the preview. W sends **STRAIGHT** immediately while preserving the preview. S sends **BRAKE** immediately and clears both prior calls. Use the same five large labeled buttons on touch. Show both players exactly which calls the server accepted.
- **Timing is the passenger’s job.** A new live call replaces the old one and fades after 2 s. A preview expires after 4 s. NOW with no preview does nothing. STRAIGHT means release steering and proceed, including after braking. Calls are advice only. They never touch steering, throttle or brakes. Keep words and arrows together so color and audio are optional.

In a normal rally the driver can see the next corner. In a blindfolded maze the guide can wait for a stationary player. Here the passenger must describe a future move without interrupting the current one, then time the handoff while the car is still moving. The driver decides how much speed to risk.

## First playable run

One original coastal causeway at blue hour. Two 240 m legs, one car, no traffic or upgrades. The server picks a fresh gate layout per leg and never repeats the first layout on the swap.

1. With one player, show “Waiting for passenger” and an unscored dashboard control check. Once both are connected and ready, the first arrival drives. Show both names and roles, then count down 3 s with inputs cleared.
2. Each leg starts centered at rest with 40 s. Pass through openings at 40, 80, 120, 160 and 200 m. The last 40 m lead to the lighthouse finish. Show both players a shared timer and cleared gate count. The passenger alone sees the openings.
3. On a miss, give a short, non-directional impact cue. Count one hit, clear calls and controls, freeze for 1 s with the clock running, then restart centered at rest 22 m before that gate. Keep earlier clears. Require fresh input. No elimination or repeated scoring during recovery.
4. Finish or timeout leads to a 5 s seat swap with a new layout and empty input buffers. Always give the second driver a turn. Start the second leg after its own 3 s countdown. A finish crossing on the final tick counts. Timeouts include recovery.
5. Finish both legs to win. Zero hits across both earns **Clean Run**. Show each driver’s time, gates and hits, with a shared total time only if both finished. Otherwise show the missed leg and progress. No individual winner or tie-break. Both players select Rematch to reset, alternating the starting driver.

## Road and handling

Use a 20 Hz authoritative simulation. The flat deck spans 10.8 m. Keep the 1.8 m car’s center within ±4.5 m by clamping at the rails. Each 4.4 m opening is centered at −2.4, 0 or +2.4 m. Start with a side gap, change lane at every gate and include at least one full left-to-right or right-to-left crossing. Choose among the 24 valid layouts on the server. The first gate should be visible from the start.

- Each tick, update forward speed first. Gas adds 5 m/s², coasting removes 2 m/s² and braking removes 9 m/s². Clamp to 0–14 m/s. Move steering toward −1, 0 or +1 by at most 0.2 per tick.
- Advance by speed × 0.05 m and shift laterally by that distance × 0.32 × steering. Releasing the wheel straightens the car without moving it back to lane center. The driver must actively choose every lane.
- Interpolate lateral position at the exact gate crossing. A center within 1.3 m of the opening center passes, including equality. Resolve each gate once. Use this same collision geometry for the passenger’s visible barriers. Interpolate rendered motion between frames and snap on resets.

At full speed, gaps arrive about 2.86 s apart. A 4.8 m lane change at full lock takes about 1.07 s before steering transitions. That leaves time to stage the next call. Check real input delay and missed calls before tightening the clock.

## Art and readability

Aim for stylized realism in Three.js. Put warm roadwork lamps against cool slate water, wet asphalt, painted concrete, steel rails and a distant lighthouse. Model the dashboard and road with original geometry, procedural surface detail and restrained lighting. Use a broad reflection under each lamp, raised reflective chevrons and a distinct open arch. Keep rain away from the opening silhouette. No camera shake, outside assets or remote services.

Request WebGL antialiasing and verify the actual context. If native multisampling is absent, apply a bundled FXAA pass. Cap device pixel ratio at 2, reuse geometry and materials, instance repeating rails and keep text in a sharp DOM overlay. Fit controls outside critical sightlines on phone and desktop. Test moving diagonal rails, steering-wheel edges and gate readability at low and high pixel densities. A renderer flag alone is insufficient evidence.

## Seats, isolation and recovery

Keep the prototype, manifest, cover, client, server and adjacent tests under `prototypes/no-see/`. Reuse the authenticated gateway contract. Set `maxPlayers` to 2. Reject duplicate live tabs and all other arrivals while both seats are occupied or reserved. No spectators.

- Use gateway identities only. Server-owned roles determine input permissions and outgoing fields. Build each view from an allowlist. Never send the driver the route, seed, world position, offsets, gate targets or passenger camera, even during countdown, recovery or reconnect. Clear the previous view on swap before revealing the next route.
- Accept only bounded control states, fixed call codes and ready/rematch actions in the appropriate phase. Reject invalid roles, stale leg numbers, malformed or binary frames, payloads over 512 bytes and more than 60 messages/s per connection. Limit calls to six per second. Keep only one active call and one preview. Render names as text.
- Release controls on blur, key release and pointer cancellation. Send held state at 20 Hz and neutralize stale controls after 250 ms. On disconnect, freeze the clock and car, clear calls and reserve the seat for 15 s. Resume the same leg and role after a 3 s countdown for the same identity. On expiry abandon the run and return the remaining player to waiting. If both drop, keep the reservation only until the first deadline. Clear expired empty sessions, dispose GPU resources and stop listeners and timers on exit.

## Evidence required before promotion

- **Rules.** Enumerate every layout. Test acceleration, coasting, braking, steering reversal, rail clamp, exact gate edges and just outside, recovery, last-tick finish, timeout, two clean legs, one failed leg and repeated rematches. Reproduce staging a left while driving right, STRAIGHT preserving it, NOW consuming it, BRAKE clearing it and expiration on the boundary.
- **Isolation.** Compare serialized driver frames across different hidden layouts with identical public state. Test reconnect and swap for leaks. Replay passenger calls with no driver input and verify the car stays still. Test input flooding, forged roles, stale controls, duplicate tabs, disconnect during scoring, reservation expiry and ten attempted clients with exactly two seats.
- **Local play.** Run repository checks and `npm run dev`. Use two independent sessions, drive both legs on keyboard and touch, and complete a run with calls alone. Check resize, simultaneous touches, blur, reduced frame rate, simulated latency and both antialiasing paths. Capture both views without exposing identities. Verify dashboard discovery, authenticated routing, admin start/stop and asset limits.
- **Pending human.** Two friends play three rounds on real desktop and phone hardware. Compare voice with silent calls. Record where they oversteered, whether the driver felt involved, the longest wait and whether they chose a rematch. Follow the [playtest rubric](../docs/playtest.md). No gameplay or performance claims at Planning.

## Development transport-boundary evidence (review follow-up)

The original binary-frame rejection requirement deliberately remains on record. The direct No See arena rejects even a valid JSON command carried in a binary WebSocket message (close 4004). Its adjacent socket regression first accepts the same bytes as a text call, clears the call, sends those bytes as binary, checks that the other seat never observes the new preview, and verifies the reserved-seat pause and cleared controls.

The existing shared gateway, however, forwards browser WebSocket data via `data.toString()` as text. The independent Development reviewer reproduced a passenger's bounded valid JSON in a browser binary message arriving as an accepted text call. The arena cannot distinguish the original browser frame's opcode after that transformation. This does not establish a bypass of identity, role, command schema, epoch, or size limits; it means browser-to-arena binary rejection is **not** established by the direct socket test. Malformed/oversize payloads and unauthorized/stale actions still follow their existing checks. No shared gateway code is changed here.

**Pending maintainer decision before promotion:** amend the contract to explicitly accept normalized bounded valid JSON irrespective of the original browser opcode (direct arena binary rejection remains), or arrange a separate owner-controlled gateway change that preserves/rejects binary framing and verify it end-to-end. The first option avoids a production change if transport opcode is not a required distinction; the second preserves the original exact requirement. Neither is represented as approved yet.
