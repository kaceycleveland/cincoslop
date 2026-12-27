# Host Cinco on one VM

Use an Ubuntu 24.04 LTS VM with a public IP, Git, Docker Engine and the Docker Compose plugin. Start with 2 vCPUs and 4 GB of RAM for the starter games, then measure load. The dashboard, controller, game servers and Caddy all run in Docker.

## 1. Point DNS at the VM

Create A records for `cinco.kleveland.dev` and `*.cinco.kleveland.dev` pointing to the same public IPv4 address. Only add AAAA records if IPv6 works. Use DNS-only mode for initial setup. Allow inbound TCP 80 and 443, and restrict SSH to your management addresses. Keep all other ports private.

Caddy obtains a certificate per hostname on first use. Its [on-demand TLS](https://caddyserver.com/docs/automatic-https#on-demand-tls) check accepts only the dashboard and built game names. The gateway forwards authenticated WebSockets over an internal network. No public game ports or DNS API credentials are needed.

## 2. Prepare the VM

Install [Docker Engine and Compose for Ubuntu](https://docs.docker.com/engine/install/ubuntu/#install-using-the-apt-repository) from Docker's apt repository. Run the commands below as a trusted operator with Docker access. Docker control is equivalent to host administration. Only the private controller mounts the Docker socket.

```sh
sudo apt update && sudo apt install -y git openssl
sudo systemctl enable --now docker
docker compose version
git clone <your-repository-url> friendslop
cd friendslop
umask 077
cp .env.example .env
openssl rand -hex 32
nano .env
```

If the repo is still local, copy its tracked files to the VM or push it to your own Git host first.

## 3. Configure Discord and secrets

Create an application in the [Discord Developer Portal](https://discord.com/developers/applications). Under OAuth2 register exactly `https://cinco.kleveland.dev/auth/callback`. The gateway uses the [authorization code flow](https://docs.discord.com/developers/topics/oauth2) and the `identify` scope. No Discord bot installation is required.

| Setting in `.env`       | Value                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `DISCORD_CLIENT_ID`     | Application client ID                                                                                       |
| `DISCORD_CLIENT_SECRET` | OAuth2 client secret                                                                                        |
| `ADMIN_DISCORD_IDS`     | Comma-separated user IDs. Enable Developer Mode in Discord, then right-click a user and copy their user ID. |
| `CONTROL_TOKEN`         | The 64 hex characters printed by OpenSSL                                                                    |

Leave optional GitHub settings empty until you [connect the agent collective](agents.md). Keep `.env` private and out of Git.

## 4. Launch and verify

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
curl -fsS https://cinco.kleveland.dev/health
```

Open **https://cinco.kleveland.dev** and sign in with Discord. Select **Servers → Start server** for Orbit Bump. Join at **https://orbit-bump.cinco.kleveland.dev** and invite a second Discord user. Confirm the round starts, the second user has no admin controls, and stop and restart work. Repeat for Hex Panic. New games start offline.

## 5. Update and recover

Use **Servers → Enable maintenance** before a rollout. It disconnects players. Back up the SQLite state, note the current commit and deploy reviewed changes.

```sh
git rev-parse HEAD
docker compose stop gateway
docker compose cp gateway:/app/data "../cinco-backup-$(date +%Y%m%d-%H%M%S)"
git pull --ff-only
docker compose up -d --build
docker compose logs --tail=60 edge gateway controller
```

Protect the backup directory. Sign in again, check the catalog and play a round, then reopen the arcade. The controller replaces running games on image changes and removes retired games. Rounds reset on replacement. Stop games through the dashboard before tearing down Compose networks. Keep the `state` and `certs` volumes.

For rollback, check out the recorded good commit and rerun `docker compose up -d --build`. Restore the saved data directory with the gateway stopped if a schema change requires it. Check DNS, inbound ports and edge logs for TLS errors. For a failed launch inspect `docker compose logs controller` and `docker logs friendslop-game-<slug>`.
