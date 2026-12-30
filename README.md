# Cinco · cincoslop

Cinco is a multiplayer arcade for friends. Wrangler publishes the dashboard at **cinco.kleveland.dev** and each Three.js client at **{slug}.cinco.kleveland.dev** on Cloudflare Workers Static Assets. One Cloudflare Tunnel connects **cinco-api.kleveland.dev** to the VM for Discord, management and WebSockets. An admin queues ideas. An agent collective implements each idea in four independently reviewed PRs.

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
- **Workshop** lets admins submit, edit, archive or restore ideas, attach stage PRs and verify independent review. The [agent guide](AGENTS.md) describes the three stages and [handoff setup](docs/agents.md) connects GitHub.
- **Servers** starts, stops and replaces a container per game. Maintenance disconnects non-admins and pauses their joins. Admins can still test.
- **[VM walkthrough](docs/vm.md)** covers DNS, TLS, Discord, container deployment, updates and recovery.

## Cloudflare Free

Run `npm run cf:check` for the build, tests, budget checks and local Wrangler dry run. See [Cloudflare setup and limits](docs/cloudflare.md) for the live preflight and publication commands. The free-tier design uses one assets-only project, automatic per-game TLS and one tunnel. There are no dynamic Worker handlers or storage bindings.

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
| `deploy`          | Automatic VM updates                                                    |

The VM runs one gateway replica, or two briefly during an update. Rounds live in memory. Sign-ins, the queue and maintenance state persist on the SQLite volume. Updates from `main` [roll out automatically](docs/vm.md) without taking the arcade offline.
