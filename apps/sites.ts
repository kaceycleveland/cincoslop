// Keep browser, OAuth and socket host checks on the same set of origins.
export function sites(localPort?: string) {
  const host = localPort
    ? "cinco.localhost:" + localPort
    : "cinco.kleveland.dev";
  const apiHost = localPort ? "api." + host : "cinco-api.kleveland.dev";
  const scheme = localPort ? "http://" : "https://";
  return {
    host,
    apiHost,
    api: scheme + apiHost,
    origin: (slug = "") => scheme + (slug ? slug + "." : "") + host,
  };
}
export function browserSites() {
  return sites(
    location.hostname.endsWith(".localhost") ? location.port : undefined,
  );
}
