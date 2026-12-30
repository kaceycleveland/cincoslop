# Playtest report

Complete this during Development. Copy it to `plans/<slug>-playtest.md` and include it in the Development PR, or in the Test PR for a game already in that older stage. Record build SHA, test date, browsers, devices, participants and which observations came from people or simulated clients. Mark each area **pass**, **fail**, **untested** or **pending human** with evidence. Agents use **pending human** only for fun and real devices, which a maintainer judges on the Deploy PR.

1. **Bugs.** Test solo practice, two players, ten clients, duplicate tabs, the eleventh join, bad input, mid-round entry, reconnect, disconnect during scoring, ties, restart and repeated rounds. Try touch and keyboard. Record reproduction steps, expected and actual results and regression coverage.
2. **Novelty.** Compare with two existing games. Describe the choice players make differently, how it affects friends and when the difference appeared during play.
3. **Fun.** Observe at least two people for three rounds. Ask what made them laugh, when they felt stuck and whether they chose a rematch. Record the slowest wait, a frustrating moment and a concrete change to retest. Simulated clients can test mechanics. They cannot establish enjoyment.
4. **Directives.** Confirm Three.js rendering, Discord-only play, protected admin actions, bounded input, authoritative results, ≤10 seats, working controls, original assets, catalog metadata and consistent subdomain routing. Include `npm run cf:check` results, file counts and the largest asset size.

List unresolved defects and the release recommendation. The independent reviewer repeats critical cases and records agreement or requested changes. Do not approve that PR with a failed or untested area. Items that are **pending human** may proceed to the Deploy PR and must be listed in it. A maintainer settles them before merging.
