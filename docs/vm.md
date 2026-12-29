# Host Cinco on one VM

Use Ubuntu 24.04 LTS with Docker Compose. Start with 2 vCPUs and 4 GB of RAM. Build the browser release on a trusted machine with Node 24 and npm. Use the **same Git commit** on both machines.

## 1. Set up Cloudflare Free

1. Activate the `kleveland.dev` zone on Cloudflare Free and keep Workers on Free. Check the [shared limits and token setup](cloudflare.md). Leave the exact dashboard and game DNS names available for Wrangler. No wildcard or public VM address is needed.
2. In **Networking → Tunnels**, create one [remotely managed tunnel](https://developers.cloudflare.com/tunnel/get-started/) called `cincoslop`. Copy the connector token from the Docker instructions. Compose runs the connector.
3. Add one published application with hostname **cinco-api.kleveland.dev** and service **http://gateway:3000**. Keep the original Host header. Enable WebSockets and HTTPS redirects at Cloudflare. Exclude the API hostname from any custom cache rules.
4. Restrict SSH to your management addresses. Close inbound web and game ports. Allow outbound HTTPS and the [tunnel connections](https://developers.cloudflare.com/tunnel/get-started/) on port 7844. Allow outbound SSH on port 22 for Git pulls from GitHub.

## 2. Prepare the VM

Install [Docker Engine and Compose for Ubuntu](https://docs.docker.com/engine/install/ubuntu/#install-using-the-apt-repository) from Docker's apt repository. Run the commands below as a trusted operator with Docker access. Docker control is equivalent to host administration. Only the private controller mounts the Docker socket.

```sh
sudo apt update && sudo apt install -y git openssl openssh-client
sudo systemctl enable --now docker
docker compose version
```

### Authorize the VM on GitHub

The repository is private, so a new VM cannot clone it yet. Create a [deploy key](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys), which reaches only this repository. Run Git as your normal user without `sudo`, or it will not find the key.

```sh
install -d -m 700 ~/.ssh
ssh-keygen -t ed25519 -N "" -C cincoslop-vm -f ~/.ssh/cincoslop_deploy
cat ~/.ssh/cincoslop_deploy.pub
```

In the GitHub repository open **Settings → Deploy keys → Add deploy key**. Paste the printed public key, title it `cincoslop-vm` and leave **Allow write access** off. The private key has no passphrase, so keep it on the VM. Delete the deploy key on GitHub if the VM is retired or compromised.

### Clone and create the environment file

Merge the release to `main` first, since the clone checks out `main`.

```sh
git clone -c core.sshCommand="ssh -i ~/.ssh/cincoslop_deploy -o IdentitiesOnly=yes" git@github.com:kaceycleveland/cincoslop.git
cd cincoslop
umask 077
cp .env.example .env
openssl rand -hex 32
nano .env
```

On first connection, answer `yes` only if the ED25519 fingerprint matches [GitHub's published value](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints), `SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU`. The clone saves the key setting, so `git pull` in step 5 needs no further login. The optional `GITHUB_TOKEN` in `.env` is separate. It lets the gateway [read pull requests and start the agent handoff](agents.md#configure-once).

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

## 5. Automatic updates

Protect `main` first as described in the [agent setup](agents.md), because this deploys whatever reaches it. If the VM predates the updater, run `git pull --ff-only` once. Then install the timer as your normal user.

```sh
bash deploy/update.sh
bash deploy/install.sh
```

Every two minutes the VM checks `main`. When something that ships has changed, it does the following.

1. Builds the new image, which runs the typecheck and tests, while the old release serves.
2. Starts a new gateway beside the old one and waits until it is healthy.
3. Tells the old gateway to stop taking connections. Players finish their rounds through it for up to 10 minutes. Sign-ins carry over.
4. Restarts only the games whose server code or dependencies changed. Their rounds reset. Other games keep running. The first automatic update restarts every game once.

A failed build or health check leaves the old release running and retries after an hour. Merging plans, prototypes or docs never redeploys. New games appear on the dashboard as offline until an admin selects **Start server**.

With `CINCO_RELEASE=true` GitHub waits for the VM to serve the release, then publishes the browser files to Cloudflare. Otherwise run `npm run cf:deploy` yourself from the same commit.

```sh
journalctl -u cincoslop-update -n 50           # What happened
bash deploy/update.sh --force                  # Retry or redeploy now
sudo systemctl stop cincoslop-update.timer     # Pause updates
sudo systemctl start cincoslop-update.timer    # Resume
```

## 6. Recover

**Roll back** by reverting the pull request on GitHub. The VM and Cloudflare return to the previous release the same way they update. Database changes must stay readable by the previous release.

**Back up** the SQLite state with updates paused. The gateway is offline during the copy. The updater will not start a gateway that you stopped.

```sh
sudo systemctl stop cincoslop-update.timer
docker compose stop gateway
docker compose cp gateway:/app/data "../cinco-backup-$(date +%Y%m%d-%H%M%S)"
docker compose start gateway
sudo systemctl start cincoslop-update.timer
```

Protect the backup directory. Keep the `state` volume. Stop games through the dashboard before tearing down Compose networks. Check tunnel logs, DNS and Custom Domain certificate status for connection errors. For a failed launch inspect `docker compose logs controller` and `docker logs cincoslop-game-<slug>`.
