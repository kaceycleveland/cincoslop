# Cloudflare tools for Cinco releases

Use Cloudflare's documentation server for routine PR work, a separate read-only account connection for release inspection, and the existing Wrangler commands for publication. Neither a hosted model nor a second Worker is required.

## 1. Give contributors current Cloudflare documentation

Merge [cloudflare-docs.toml](examples/cloudflare-docs.toml) into your Codex configuration, preserving other settings. Restart Codex and check `codex mcp get cloudflare-docs`. This enables only documentation search on Cloudflare's [public MCP server](https://github.com/cloudflare/mcp-server-cloudflare). Keep search queries free of private logs, credentials and source code.

Try this in a PR review.

> Check the current Workers Free limits for static assets and Custom Domains. Compare them with scripts/cloudflare.mjs and the output of npm run cf:check. Report changed limits, unexpected bindings, new hosts and any missing release evidence. Make no account changes.

For broader implementation help, Cloudflare also publishes a [Codex skills plugin](https://github.com/cloudflare/skills). It bundles more tools than the search-only setup. Review its permissions and avoid duplicate MCP connections. To install it, run both commands and start a new Codex session.

```sh
codex plugin marketplace add cloudflare/skills
codex plugin add cloudflare@cloudflare
```

## 2. Inspect the account from a trusted review session

The [Cloudflare API MCP server](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/) supports OAuth and bearer tokens. Its API execution tool can make changes if the credential allows them. Use a dedicated read-only credential to enforce the boundary.

1. Scope the token to the target Cloudflare account and the `kleveland.dev` zone. Use Zone Read, [DNS Read](https://developers.cloudflare.com/api/dns/records/methods/list/) and [Workers Scripts Read](https://developers.cloudflare.com/api/workers/domains/methods/list/). Add [Cloudflare Tunnel Read](https://developers.cloudflare.com/api/tunnels/methods/list/) only for connector status. Account-level Worker access can expose other projects. If that scope is too broad, share a sanitized preflight summary instead.
2. Merge [cloudflare-audit.toml](examples/cloudflare-audit.toml) into a trusted operator's Codex config. Inject `CINCO_CF_READ_TOKEN` from the operator's secret store into that session only. Keep production credentials out of PR processes and agent prompts.
3. Restart Codex and check `codex mcp get cinco-audit`. This confirms configuration only. Ask the agent to call `whoami` and perform a read against the intended zone to confirm access.

For a release review, try this prompt.

> Use only reads. Compare the generated dist/wrangler.json with friendslop-cinco on kleveland.dev. Report missing or conflicting hostnames, projected Worker and DNS counts, and whether cinco-api.kleveland.dev points to a proxied Tunnel. If authorized, check the tunnel's connector status. Redact IDs and credentials. Identify anything you could not verify. Do not deploy or repair anything.

DNS alone cannot establish that the gateway is reachable. Verify `https://cinco-api.kleveland.dev/health` and a two-player round separately. Remove unused connections with `codex mcp remove <name>` and revoke the dedicated token when it is no longer needed.

## 3. Keep one release path

- **PRs** — [Arcade CI](../.github/workflows/ci.yml) already runs `npm run cf:check` without Cloudflare credentials. [Agent handoff](agents.md) tracks work independently. It does not publish a release.
- **Before rollout** — On a trusted checkout of the reviewed commit, `npm run cf:preflight` checks inventory. It expects `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. A read-only inventory token works here. The MCP connection and Wrangler login do not populate these variables. Never run unreviewed build scripts with account credentials.
- **Production** — Follow the [VM walkthrough](vm.md) and [Wrangler release steps](cloudflare.md) from the same commit. Only the release operator needs a write-capable token. The VM keeps its separate Tunnel connector token. Confirm the deployed game list, Discord login and WebSockets before reopening the arcade.
- **Optional automation** — Once a Git remote exists, use a manually dispatched [GitHub Actions release](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) restricted to reviewed main commits. Check the VM revision before publishing and isolate deploy credentials from PRs. Check [environment protection availability](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) for the repository plan. Keep the trusted local release path if the required controls are unavailable.

## Alternatives and cost

| Tool                                                                          | Fit for Cinco                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)     | Git integration can publish the browser assets on push. It cannot update our Docker VM by itself. Avoid running two publishers. Free includes [3,000 build minutes per month](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/). |
| [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/)  | Optional summaries of redacted build failures. Free includes 10,000 neurons per day. Keep inference outside the release gate and gameplay.                                                                                                                 |
| [AI Gateway](https://developers.cloudflare.com/ai-gateway/reference/pricing/) | Useful later for model traffic controls. Provider inference may still cost money. Avoid sending raw logs or secrets to a model.                                                                                                                            |

For private GitHub repositories, budget [Actions usage](https://docs.github.com/en/billing/concepts/product-billing/github-actions) separately. Enabling the current 15-minute handoff schedule can run the job 96 times per day.
