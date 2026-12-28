import { setTimeout as delay } from "node:timers/promises";
import { sites } from "../apps/sites.ts";

const target = process.argv[2];
if (!/^[0-9a-f]{40}$/.test(target || "")) throw Error("Pass a release ID");
const deadline = Date.now() + 25 * 60000;
let seen = "";
for (;;) {
  const release = await fetch(sites().api + "/health", {
    signal: AbortSignal.timeout(10000),
  })
    .then(async (r) => (r.ok ? (await r.json()).release : "HTTP " + r.status))
    .catch((e) => e.message);
  if (release === target) break;
  if (release !== seen) console.log("VM is serving:", release);
  seen = release;
  if (Date.now() > deadline)
    throw Error(
      "The VM never served this release. Check journalctl -u cincoslop-update there.",
    );
  await delay(15000);
}
console.log("VM is serving", target);
