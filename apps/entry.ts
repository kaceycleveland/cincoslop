import { browserSites } from "./sites.ts";

// The same public static shell backs every Custom Domain. Game code only
// starts after the gateway accepts this exact origin and its Discord session.
async function boot() {
  const { origin, api } = browserSites();
  let folder = "dashboard";
  if (location.origin !== origin()) {
    const slug = location.hostname.split(".")[0];
    if (location.origin !== origin(slug)) throw Error("Unknown game");
    const status = await fetch(api + "/api/session", {
      credentials: "include",
    });
    if (status.status === 401) {
      if (sessionStorage.getItem("cinco-login")) {
        sessionStorage.removeItem("cinco-login");
        throw Error("Sign-in cookie unavailable");
      }
      sessionStorage.setItem("cinco-login", "1");
      location.replace(api + "/auth/login?game=" + slug);
      return;
    }
    if (!status.ok) throw Error("Game unavailable");
    sessionStorage.removeItem("cinco-login");
    folder = "games/" + slug;
  }
  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = "/" + folder + "/app.css";
  document.head.append(style);
  const code = "/" + folder + "/app.js";
  await import(code);
}
boot().catch(() => {
  const root = document.getElementById("root")!;
  root.textContent = "Could not connect to Cinco. Refresh or ";
  const a = document.createElement("a");
  a.href = browserSites().origin();
  a.textContent = "return to the arcade.";
  root.append(a);
});
