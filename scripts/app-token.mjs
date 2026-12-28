// Print a one-hour GitHub token for an agent that signs in as a GitHub App.
// Usage: node scripts/app-token.mjs <app-id> <private-key.pem> <owner/repo>
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export async function appToken(appId, key, repo, request = fetch) {
  const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({ iat: now - 60, exp: now + 540, iss: appId });
  const signature = createSign("RSA-SHA256").update(body).sign(key);
  const call = async (path, options) => {
    const response = await request("https://api.github.com" + path, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${body}.${signature.toString("base64url")}`,
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error(path + " returned " + response.status);
    return response.json();
  };
  const { id } = await call(`/repos/${repo}/installation`);
  const { token } = await call(`/app/installations/${id}/access_tokens`, {
    method: "POST",
    // Never hand an agent access to another repository the app can reach.
    body: JSON.stringify({ repositories: [repo.split("/")[1]] }),
  });
  return token;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [appId, keyFile, repo] = process.argv.slice(2);
  if (!appId || !keyFile || !/^[\w.-]+\/[\w.-]+$/.test(repo || ""))
    throw Error("Usage: app-token.mjs <app-id> <private-key.pem> <owner/repo>");
  console.log(await appToken(appId, readFileSync(keyFile), repo));
}
