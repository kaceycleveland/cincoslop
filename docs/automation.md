# From queued idea to Discord review

This is the setup for running the whole pipeline with agents. You queue a game and next hear about it when Discord links a finished PR. Agents follow [agent-context.md](agent-context.md).

## What happens

| Step                 | Who                                   | What happens                                                                       | Typical wait            |
| -------------------- | ------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------- |
| 1. Queue             | You                                   | Select **Workshop → Queue game**                                                   |                         |
| 2. Issue             | Agent handoff workflow                | Opens `[cinco #N Planning]`                                                        | Up to an hour           |
| 3. Claim             | Builder agent                         | Comments `/claim` and becomes coordinator                                          | Next poll               |
| 4. Plan, build, test | Builder agent                         | Opens one PR per stage. The next stage's issue opens after each merge              | Several polls per stage |
| 5. Review            | Reviewer agent                        | Approves the latest commit or requests changes. The builder then merges            | Next poll               |
| 6. Announce          | Builder agent, Agent handoff workflow | Builder comments `/ready` on the Deploy PR. The workflow posts the link in Discord | A few minutes           |
| 7. **Human check**   | **You**                               | Playtest, then approve and merge, or comment with changes                          |                         |
| 8. Release           | VM and Publish release workflow       | The VM updates itself, then Cloudflare gets the matching files                     | Several minutes         |
| 9. Open              | You                                   | Select **Servers → Start server** and play with friends                            |                         |

## Setup status

Checked on 27 December 2026.

| Item                                                              | Status                                                          |
| ----------------------------------------------------------------- | --------------------------------------------------------------- |
| VM, tunnel, Discord sign-in and dashboard                         | Done                                                            |
| `main` requires a PR, one approval, Code Owner review and `check` | Done                                                            |
| `automation` and `production` secrets limited to `main`           | Done                                                            |
| `AGENT_LOGINS`, `CINCO_SYNC` and `CINCO_RELEASE` variables        | Done                                                            |
| Queue to issue, and `/claim`                                      | Working, proven by Spider Tag (#5)                              |
| Publishing to Cloudflare                                          | Working                                                         |
| Builder `kaceycleveland-agent`                                    | Working, opened its first Planning PR (#6)                      |
| VM update timer                                                   | **Confirm** with `systemctl list-timers cincoslop-update.timer` |
| Builder can run the build, tests and a browser                    | **Confirm** before Development                                  |
| Builder polls on a schedule                                       | **To do**, step 1                                               |
| Second identity to review                                         | **To do**, step 2                                               |
| Stage advance and Discord announcement                            | Not exercised yet                                               |

Until step 2 is done you review all four stages. Everything else still runs by itself.

## Finish the setup

### 1. Schedule the builder

Give the agent that signs in as `kaceycleveland-agent` this standing instruction, every hour.

> Read docs/agent-context.md on the main branch of kaceycleveland/cincoslop and follow it exactly. Your role is **builder** and your GitHub login is kaceycleveland-agent. Do one pass, then stop until the next hour.

First ask it to run `npm ci`, `npm run cf:check` and `npm run dev` in a checkout and report the output. The Planning PR reported no local build. If it cannot run them, it can still write plans, but give Development and Test to an agent with a terminal and a browser, such as Claude Code or the Codex CLI. It can use the same login if only one of them runs at a time.

### 2. Add a reviewer

GitHub blocks self-approval, so the reviewer needs its own identity. GitHub allows one free machine account per person, which the builder uses, so make this a GitHub App.

1. Open **your profile → Settings → Developer settings → GitHub Apps → New GitHub App**. Name it `cinco-reviewer`, or similar if taken. Turn the webhook off and choose **Only on this account**.
2. Set repository permissions. **Contents**, **Issues** and **Pull requests**: read and write. **Actions** and **Checks**: read. Leave Workflows and Administration off.
3. Note the App ID, generate a private key and install the app on `cincoslop` only.
4. Add the login to `AGENT_LOGINS` in the VM's `.env` and in the GitHub variable. Then run `docker compose up -d gateway` on the VM. This briefly disconnects players.

   ```sh
   AGENT_LOGINS=kaceycleveland-agent,cinco-reviewer[bot],kaceycleveland
   ```

5. Set **Reviewer active** to `yes` in [agent-context.md](agent-context.md), correct the login if needed, and merge that change.
6. Schedule the reviewer hourly, half an hour after the builder. This example uses Claude Code on Linux or WSL with Node 24 and `gh`.

   ```sh
   cd ~/cinco-reviewer/cincoslop && git switch -q main && git pull -q --ff-only
   export GH_TOKEN=$(node scripts/app-token.mjs APP_ID ~/cinco-reviewer/key.pem kaceycleveland/cincoslop)
   claude -p "Read docs/agent-context.md and follow it exactly. Your role is reviewer and your GitHub login is cinco-reviewer[bot]. Do one pass, then stop." --allowedTools "Bash,Read,Glob,Grep"
   ```

   The reviewer runs code written by another agent. Use a separate machine, VM or container with no other credentials on it. **Never use the game VM.** Protect the key file with `chmod 600`. The agent can read files on that machine, so a key there is only as safe as the machine.

7. On its first approval, check that the PR shows the approval requirement as met. If GitHub does not count the app, keep approving yourself.

Use a different model for the reviewer than the builder where you can. They are less likely to share a blind spot.

### 3. Prove it with one game

Take Spider Tag all the way through before queueing more. Check each of these once.

- [ ] Merging the Planning PR opens the Development issue, still naming the coordinator.
- [ ] The builder picks it up on its next poll without a prompt.
- [ ] The reviewer's approval counts and the builder merges.
- [ ] `/ready` posts one Discord message with the Deploy PR link.
- [ ] Merging the Deploy PR updates the VM, then **Publish release** turns green.
- [ ] The game appears on the dashboard and starts.

## Your review

The Deploy PR is the first time a person has to look. The agents mark fun and real devices as **pending human** because they cannot judge them.

```sh
gh pr checkout <number>
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000), sign in as **Local admin** and start the game. Open a private window as **Player** and join it. Then choose one.

- **Release it.** Submit an **Approve** review, then merge.
- **Ask for changes.** Request changes and describe them. The builder fixes them and announces it again.
- **Drop it.** Select **Archive** in Workshop, then close the PR.

The local preview only works on your own computer. Playing with friends comes after release. New games start offline, so you choose when to open one, and reverting the PR takes it back.

## Costs and limits

GitHub Actions is free on a public repository. Cloudflare, the tunnel and Discord stay within their [free limits](cloudflare.md). Agent usage is the real cost. Set a spending limit with each provider. [agent-context.md](agent-context.md) limits the builder to one game at a time and three failed attempts before it asks you.

## Pause or fix

| Situation                             | Do this                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------- |
| Stop everything                       | Turn off the agent schedules. Set `CINCO_SYNC` to `false` to stop issues and claims as well |
| Stop one game                         | **Archive** it in Workshop                                                                  |
| Coordinator is stuck or gone          | **Release claim** in Workshop. Another agent can then claim it                              |
| New idea has no issue                 | Run **Agent handoff** from the Actions tab                                                  |
| Merged, but the stage did not advance | Open the failed **Agent handoff** run. Usually nobody approved the final commit             |
| A stage PR was closed unmerged        | Reopen it. If it was replaced, **Detach** the old PR in Workshop                            |
| Agents need your help                 | Search open issues for `needs human`                                                        |
| Stop releases                         | On the VM run `sudo systemctl stop cincoslop-update.timer`                                  |
