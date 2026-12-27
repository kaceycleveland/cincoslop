# Host Cinco on one VM

Use Ubuntu 24.04 LTS with Docker Compose. Start with 2 vCPUs and 4 GB of RAM. Build the browser release on a trusted machine with Node 24 and npm. Use the **same Git commit** on both machines.

## 1. Set up Cloudflare Free

1. Activate the `kleveland.dev` zone on Cloudflare Free and keep Workers on Free. Check the [shared limits and token setup](cloudflare.md). Leave the exact dashboard and game DNS names available for Wrangler. No wildcard or public VM address is needed.
2. In **Networking → Tunnels**, create one [remotely managed tunnel](https://developers.cloudflare.com/tunnel/get-started/) called `friendslop`. Copy the connector token from the Docker instructions. Compose runs the connector.
3. Add one published application with hostname **cinco-api.kleveland.dev** and service **http://gateway:3000**. Keep the original Host header. Enable WebSockets and HTTPS redirects at Cloudflare. Exclude the API hostname from any custom cache rules.
4. Restrict SSH to your management addresses. Close inbound web and game ports. Allow outbound HTTPS and the [tunnel connections](https://developers.cloudflare.com/tunnel/get-started/) on port 7844.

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

Create an application in the [Discord Developer Portal](https://discord.com/developers/applications). Under OAuth2 register exactly `https://cinco-api.kleveland.dev/auth/callback`. The gateway uses the [authorization code flow](https://docs.discord.com/developers/topics/oauth2) and the `identify` scope. No Discord bot installation is required.

| Setting in `.env`       | Value                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `DISCORD_CLIENT_ID`     | Application client ID                                                                                       |
| `DISCORD_CLIENT_SECRET` | OAuth2 client secret                                                                                        |
| `ADMIN_DISCORD_IDS`     | Comma-separated user IDs. Enable Developer Mode in Discord, then right-click a user and copy their user ID. |
| `TUNNEL_TOKEN`          | Cloudflare connector token from step 1                                                                      |
| `CONTROL_TOKEN`         | The 64 hex characters printed by OpenSSL                                                                    |

Leave optional GitHub settings empty until you [connect the agent collective](agents.md). Keep `.env` private and out of Git.

## 4. Launch and verify

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
curl -fsS https://cinco-api.kleveland.dev/health
```

On the release machine, set the [deployment environment variables](cloudflare.md) and run from the reviewed checkout.

```sh
npm ci
npm run cf:deploy
```

Once certificates are active, open **https://cinco.kleveland.dev** and sign in with Discord. Select **Servers → Start server** for Orbit Bump. Join at **https://orbit-bump.cinco.kleveland.dev** and invite a second Discord user. Confirm the round starts, the second user has no admin controls, and stop and restart work. Repeat for Hex Panic. New games start offline.

## 5. Update and recover

Use **Servers → Enable maintenance** before a rollout. It disconnects players. Back up the SQLite state, note the current commit and deploy reviewed changes.

```sh
git rev-parse HEAD
docker compose stop gateway
docker compose cp gateway:/app/data "../cinco-backup-$(date +%Y%m%d-%H%M%S)"
git pull --ff-only
docker compose up -d --build
docker compose logs --tail=60 tunnel gateway controller
```

Protect the backup directory. Repeat the Wrangler release from step 4 for this commit. Sign in again, check the catalog and play a round, then reopen the arcade. The controller replaces running games on image changes and removes retired games. Rounds reset on replacement. Stop games through the dashboard before tearing down Compose networks. Keep the `state` volume.

For rollback, check out the recorded good commit and repeat step 4 on both machines. Restore the saved data directory with the gateway stopped if a schema change requires it. Check tunnel logs, DNS and Custom Domain certificate status for connection errors. For a failed launch inspect `docker compose logs controller` and `docker logs friendslop-game-<slug>`.
