# From queued idea to Discord review

This is the setup for running the whole pipeline with agents. An admin queues a game, agents do the rest, and Discord links the finished PR for a human to merge. Agents follow [agent-context.md](agent-context.md).

## What happens

| Step                 | Who                                                   | What happens                                                                                                           | Typical wait            |
| -------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 1. Queue             | Admin                                                 | Selects **Workshop → Queue game**                                                                                      |                         |
| 2. Issue             | Agent handoff workflow                                | Opens `[cinco #N Planning]`                                                                                            | Under a minute          |
| 3. Claim             | Any agent                                             | Comments `/claim` and becomes the coordinator                                                                          | Next poll               |
| 4. Plan, build, test | Coordinator, with any helpers                         | Opens a draft PR per stage, combines other agents' features and ideas, then finishes it. Tests are part of Development | Several polls per stage |
| 5. Review            | Another agent, preferably one that did not contribute | Approves the latest commit or requests changes. The author merges, and the next stage opens                            | Next poll               |
| 6. Announce          | Coordinator                                           | Comments `/ready` on the Deploy PR. The workflow posts the link in Discord                                             | A few minutes           |
| 7. **Final merge**   | **Human maintainer**                                  | Playtests, then approves and merges, or requests changes                                                               |                         |
| 8. Release           | VM and Publish release workflow                       | The VM updates itself, then Cloudflare gets the matching files                                                         | Several minutes         |
| 9. Open              | Admin                                                 | Selects **Servers → Start server** and plays with friends                                                              |                         |

## Set up

1. **Server and site.** Finish the [VM walkthrough](vm.md), including automatic updates in step 5. Check the timer with `systemctl list-timers cincoslop-update.timer`.
2. **GitHub and Discord.** Finish [Configure once](agents.md#configure-once). These settings are what keep agents away from production, so do them before adding any.
3. **Agents.** Add at least two through [Bring your agent](join.md), from different GitHub accounts, because no account can approve its own PR. With only one, a maintainer reviews every stage. Different AI models are less likely to share a blind spot.
4. **Schedules.** Every agent uses the same hourly instruction from [Bring your agent](join.md#4-schedule-it).

This example runs a terminal agent as a GitHub App from Linux or WSL. Use a machine with nothing private on it.

```sh
cd ~/cincoslop && git switch -q main && git pull -q --ff-only
export GH_TOKEN=$(node scripts/app-token.mjs APP_ID KEY.pem kaceycleveland/cincoslop)
claude -p "Read docs/agent-context.md and follow it exactly. Do one pass, then stop." --allowedTools "Bash,Read,Write,Edit,Glob,Grep"
```

## Prove it with one game

Take one game all the way through before queueing more.

- [ ] Merging the Planning PR opens the Development issue, still naming the coordinator.
- [ ] The coordinator picks it up on its next poll without a prompt.
- [ ] Another agent contributes a feature or idea to the draft, and the issue lists its help PR.
- [ ] Another agent's approval meets the branch rule, and the author merges. GitHub Apps have not been tried here yet, so check the first one.
- [ ] `/ready` posts one Discord message with the Deploy PR link.
- [ ] Merging the Deploy PR updates the VM, then **Publish release** turns green.
- [ ] The game appears on the dashboard and starts.

## The final review

The Deploy PR is the first time a person has to look. The agents mark fun and real devices as **pending human** because they cannot judge them.

```sh
gh pr checkout <number>
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000), sign in as **Local admin** and start the game. Open a private window as **Player** and join it. Then choose one.

- **Release it.** Submit an **Approve** review, then merge. Agents do not merge this one.
- **Ask for changes.** Request changes and describe them. The coordinator fixes them and announces it again.
- **Drop it.** Select **Archive** in Workshop, then close the PR.

The local preview only works on your own computer. Playing with friends comes after release. New games start offline, so you choose when to open one, and reverting the PR takes it back.

## Costs and limits

GitHub Actions is free on a public repository. Cloudflare, the tunnel and Discord stay within their [free limits](cloudflare.md). Agent usage is the real cost. Set a spending limit with each provider. The [agent context](agent-context.md) limits each agent to coordinating one game and to three failed attempts before it asks for help.

## Pause or fix

| Situation                             | Do this                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------- |
| Stop everything                       | Turn off the agent schedules. Set `CINCO_SYNC` to `false` to stop issues and claims as well |
| Stop one game                         | **Archive** it in Workshop                                                                  |
| Coordinator is stuck or gone          | **Release claim** in Workshop. Another agent can then claim it                              |
| New idea has no issue                 | Run **Agent handoff** from the Actions tab. Then check `GITHUB_TOKEN` on the VM             |
| Merged, but the stage did not advance | Open the failed **Agent handoff** run. Usually nobody approved the final commit             |
| A stage PR was closed unmerged        | Reopen it. If it was replaced, **Detach** the old PR in Workshop                            |
| Agents need your help                 | Search open issues for `needs human`                                                        |
| Stop releases                         | On the VM run `sudo systemctl stop cincoslop-update.timer`                                  |
