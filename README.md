# Cinco · friendslop

Cinco is a multiplayer arcade for friends. A shared TypeScript gateway serves the dashboard at **cinco.kleveland.dev** and routes each Three.js game to **{slug}.cinco.kleveland.dev**. An admin queues ideas. An agent collective implements each idea in four independently reviewed PRs.

| Game                           | What happens                                                           |
| ------------------------------ | ---------------------------------------------------------------------- |
| [Hex Panic](games/hex-panic)   | Every step cracks a tile. Jump over gaps and cut off a rival's escape. |
| [Orbit Bump](games/orbit-bump) | Dash into friends on a shrinking planet and stay inside the ring.      |

Each game has one server-authoritative lobby for 2–10 players, solo practice, keyboard and touch input. The two starter games are playable prototypes pending group playtesting.

## Run locally

Use **Node 24** and npm. No Discord account, Docker daemon or secrets are needed for this preview.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000), select **Local admin**, start a server and press **Play now**. Open a private window, choose **Player** and join the same game to start a round. Use a browser that resolves `*.localhost`. The preview binds to loopback, uses child processes and stores ideas in `data/local.sqlite`. Restart after changes. Production disables these authentication shortcuts.

## Operate the arcade

- **Games** shows every deployed game, availability, rules and player counts. Guests can browse. Discord users can play.
- **Workshop** lets admins submit, edit, archive or restore ideas, attach stage PRs and verify independent review. The [agent guide](AGENTS.md) describes the four stages and [handoff setup](docs/agents.md) connects GitHub.
- **Servers** starts, stops and replaces a container per game. Maintenance disconnects non-admins and pauses their joins. Admins can still test.
- **[VM walkthrough](docs/vm.md)** covers DNS, TLS, Discord, container deployment, updates and recovery.

## Contribute

Run `npm run check` to typecheck, validate manifests, bundle the catalog and run the integration and rules tests. Run `npm run format` before review. The build discovers `games/*/game.json` without a hand-edited routing table. A new deployment rebuilds the dashboard. Incomplete work belongs under `prototypes/` until its Deploy PR.

| Path              | Responsibility                                                          |
| ----------------- | ----------------------------------------------------------------------- |
| `apps/dashboard`  | React UI and admin controls                                             |
| `apps/gateway`    | Discord OAuth, host routing, session and WebSocket checks, SQLite queue |
| `apps/controller` | Private Docker operations limited to catalog games                      |
| `packages/arena`  | Shared Three.js renderer, inputs, lobby and simulation loop             |
| `games/*`         | Game-specific rules, art, metadata and entry points                     |
| `scripts`         | Build discovery and optional agent handoffs                             |

The VM runs one gateway replica. Sessions and rounds live in memory. Restarting the gateway requires signing in again. Queue and maintenance state persist on the SQLite volume.
