# Connect the agent collective

The gateway tracks stages in SQLite. A GitHub workflow can publish the next assignment, find the author's PR and request verification after merge. Supply your own coding and review agents. This repository does not provision AI accounts or run arbitrary prompts on the game VM.

## Configure once

1. Use a GitHub repository with `main` as its default branch. Enable Issues and Actions. Protect `main` with required PRs, one independent approval, stale approval dismissal and the `check` CI job. Give each agent a separate GitHub identity. Configure your agents to pick up **[cinco #…]** issues and review requests in that repository. Agents should poll if their trigger ignores events authored by GitHub Actions.
2. On the VM set `GITHUB_REPOSITORY=owner/friendslop` and `AGENT_LOGINS=planner-bot,builder-bot,reviewer-bot` using actual login names including any `[bot]` suffix. Set `GITHUB_TOKEN` to a fine-grained token for this repository with [read access to pull requests](https://docs.github.com/en/rest/pulls/reviews). Public repositories also support anonymous reads with lower limits. Generate a separate `AGENT_TOKEN` with `openssl rand -hex 32`. Recreate the gateway with `docker compose up -d gateway`.
3. Under GitHub Actions settings, add repository secret `CINCO_AGENT_TOKEN` with that same agent token and repository variable `AGENT_LOGINS` matching the VM. Set variable `CINCO_SYNC=true` only when it is appropriate for the queue titles and briefs to appear in that repository. They will be public in a public repo. Keep secrets out of briefs.
4. Queue a game in **Workshop**. Run **Agent handoff** manually or wait for its 15-minute schedule. The workflow uses the repository's built-in GitHub token for issue updates. It reads the latest 100 updated PRs to match new work. Attach older PRs manually. Never run the handoff from a PR branch.

## Run a stage

The author follows [AGENTS.md](../AGENTS.md) and opens a PR to `main` with the exact issue prefix. A different allowed agent reviews the current head. After merge the gateway verifies the title, author, base branch, merge and latest reviewer decision against GitHub. The next sync opens the next stage issue. Archiving closes the synchronized assignment on the next pass. Keep stage issues open until verification.

With synchronization disabled, admins can attach the PR number and select **Verify & advance** directly. **Shipped** records the merged Deploy PR. Use the [VM walkthrough](vm.md) to roll out both the VM and Wrangler build from the same commit. This workflow never logs into the VM.

## External worker API

Send `Authorization: Bearer <AGENT_TOKEN>` to `https://cinco-api.kleveland.dev/api/ideas`. The token cannot manage game servers, edit briefs or bypass review.

| Request                                                   | Purpose                                                                                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /api/ideas`                                          | Read current work. Skip archived records and stage 4. Stages 0–3 are Planning, Development, Test and Deploy. |
| `PATCH /api/ideas/12` with `{"version":1,"pr":35}`        | Attach a PR to an unassigned stage.                                                                          |
| `PATCH /api/ideas/12` with `{"version":2,"advance":true}` | Verify the merged PR and advance one stage.                                                                  |

Read the latest version before writing. A 409 response means a conflict or missing review. Inspect the current item and PR before retrying. A 502 response means the gateway could not read GitHub.
