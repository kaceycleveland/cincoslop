import { test } from "node:test";
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { appToken } from "../scripts/app-token.mjs";

test("App token request is signed, short-lived and limited to one repository", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
  });
  const calls = [];
  const token = await appToken("42", privateKey, "o/r", async (url, init) => {
    calls.push([url, init]);
    return Response.json(
      url.endsWith("/installation") ? { id: 7 } : { token: "t" },
    );
  });
  assert.equal(token, "t");
  const [url, init] = calls[1];
  assert.equal(url, "https://api.github.com/app/installations/7/access_tokens");
  assert.deepEqual(JSON.parse(init.body), { repositories: ["r"] });
  const [head, claims, signature] =
    init.headers.Authorization.slice(7).split(".");
  const valid = createVerify("RSA-SHA256")
    .update(head + "." + claims)
    .verify(publicKey, signature, "base64url");
  assert.ok(valid);
  const { iss, iat, exp } = JSON.parse(Buffer.from(claims, "base64url"));
  assert.equal(iss, "42");
  assert.ok(exp - iat <= 600);
});
