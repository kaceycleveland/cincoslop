import { browserSites } from "../sites.ts";
import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  Gamepad2,
  Plus,
  Server,
  LogOut,
  Dices,
  ArrowUpRight,
  Users,
  Info,
  Power,
  RotateCw,
  Play,
  Workflow,
  X,
  Check,
  Archive,
  FolderOpen,
  GitPullRequest,
  Radio,
  Trophy,
} from "lucide-react";
import {
  stages,
  testStage,
  type Dashboard,
  type Idea,
  type Action,
} from "../shared.ts";
import "./style.css";

const { api } = browserSites();
type Game = Dashboard["games"][number];
async function request(url: string, body?: unknown, method = "POST") {
  const r = await fetch(
    api + url,
    body === undefined
      ? { credentials: "include" }
      : {
          credentials: "include",
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const json = await r.json().catch(() => null);
  if (!r.ok)
    throw Error(
      json?.error ||
        "Request failed (" + r.status + "). Refresh and try again.",
    );
  return json;
}
function App() {
  const [data, set] = useState<Dashboard>();
  const [tab, go] = useState("Games"),
    [error, fail] = useState(""),
    [busy, loading] = useState("");
  const [rules, show] = useState<Game>(),
    [editing, edit] = useState<Idea | null>(),
    [archive, archived] = useState(false);
  async function refresh() {
    set(await request("/api/dashboard"));
  }
  useEffect(() => {
    const reload = () =>
      refresh().catch(() =>
        fail("Could not reach Cinco. Check your connection."),
      );
    reload();
    const interval = setInterval(() => {
      if (!document.hidden) reload();
    }, 15000);
    document.addEventListener("visibilitychange", onVisibility);
    function onVisibility() {
      if (!document.hidden) reload();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        show(undefined);
        edit(undefined);
      }
    }
    window.addEventListener("keydown", escape);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  async function act(url: string, body: unknown = {}, method = "POST") {
    loading(url);
    fail("");
    try {
      await request(url, body, method);
      edit(undefined);
      await refresh();
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    } finally {
      loading("");
    }
  }
  if (!data) return <main>{error || "Loading Cinco…"}</main>;
  const { games, user, local, ideas = [], repo } = data;
  const admin = user?.admin;
  function navigate(t: string) {
    go(t);
    fail("");
  }
  const active = admin ? tab : "Games";
  const online = games.filter((g) => g.running).length;
  const total = games.reduce((n, g) => n + g.players, 0);
  const tabs = [
    ["Games", Gamepad2],
    ["Workshop", Workflow],
    ["Servers", Server],
  ] as const;
  const control = (game: Game, a: Action) => {
    if (
      a !== "start" &&
      !confirm(
        `${a === "stop" ? "Stop" : "Restart"} ${game.name}? All players will disconnect.`,
      )
    )
      return;
    act("/api/servers/" + game.slug + "/" + a);
  };
  const start = (g: Game) => (
    <button
      disabled={!!busy}
      className="primary"
      onClick={() => control(g, "start")}
    >
      <Power />
      {busy.includes(g.slug) ? "Starting…" : "Start server"}
    </button>
  );
  const badge = (g: Game) => (
    <span className={"badge " + (g.running ? "live" : "")}>
      <i />
      {g.error || (g.running ? "Online" : "Offline")}
    </span>
  );
  const change = (item: Idea, fields: object) =>
    act("/api/ideas/" + item.id, { version: item.version, ...fields }, "PATCH");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (editing) await change(editing, fields);
    else if (await act("/api/ideas", fields)) {
      archived(false);
      navigate("Workshop");
    }
  }
  return (
    <>
      <header>
        <div className="wrap bar">
          <a className="brand" href="/">
            <Dices />
            cinco
          </a>
          {admin && (
            <nav>
              {tabs.map(([t, Icon]) => (
                <button
                  key={t}
                  onClick={() => navigate(t)}
                  className={active === t ? "current" : ""}
                >
                  <Icon />
                  {t}
                </button>
              ))}
            </nav>
          )}
          <div className="user">
            {user ? (
              <>
                <span className="avatar">{user.name[0].toUpperCase()}</span>
                <div>
                  <strong>{user.name}</strong>
                  <small>{admin ? "Admin" : "Player"}</small>
                </div>
                <button
                  className="icon"
                  aria-label="Sign out"
                  onClick={() => act("/auth/logout")}
                >
                  <LogOut />
                </button>
              </>
            ) : (
              <>
                {local && <a href={api + "/auth/login?role=player"}>Player</a>}
                <a className="btn primary" href={api + "/auth/login"}>
                  {local ? "Local admin" : "Sign in with Discord"}
                  <ArrowUpRight />
                </a>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="heading">
          <div>
            <div className="eyebrow">
              <i /> CINCO ARCADE
            </div>
            <h1>{active === "Games" ? "Game room" : active}</h1>
          </div>
          {admin && active !== "Servers" && (
            <button className="primary" onClick={() => edit(null)}>
              <Plus />
              Queue game
            </button>
          )}
        </div>
        {active === "Games" && (
          <>
            <div className="stats">
              <span>
                <Gamepad2 />
                {games.length} games
              </span>
              <span>
                <Radio />
                {online} online
              </span>
              <span>
                <Users />
                {total} playing
              </span>
            </div>
            <div className="games">
              {games.map((g) => (
                <article key={g.slug}>
                  <div
                    className="cover"
                    style={{
                      backgroundImage: "url(/dashboard/" + g.slug + ".svg)",
                    }}
                  >
                    {badge(g)}
                    <div className="poster" aria-hidden>
                      {g.name.split(" ").map((s, i) => (
                        <div
                          key={i}
                          style={{
                            fontSize:
                              (s.length > 5 ? 54 / s.length : 11.1) + "cqw",
                          }}
                        >
                          {s}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="body">
                    <div className="row">
                      <h2>{g.name}</h2>
                      <span className="players">
                        <Users />
                        {g.players} / {g.maxPlayers}
                      </span>
                    </div>
                    <p>{g.pitch}</p>
                    <div className="actions">
                      <button className="plain" onClick={() => show(g)}>
                        <Info />
                        How to play
                      </button>
                      {data.maintenance && !admin ? (
                        <button disabled>Maintenance</button>
                      ) : g.running ? (
                        g.players >= g.maxPlayers ? (
                          <button disabled>Lobby full</button>
                        ) : (
                          <a className="btn primary" href={g.url}>
                            <Play fill="currentColor" />
                            {user
                              ? "Play now"
                              : local
                                ? "Sign in to play"
                                : "Play with Discord"}
                          </a>
                        )
                      ) : admin ? (
                        start(g)
                      ) : (
                        <button disabled>Server offline</button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        {active === "Servers" && (
          <>
            <div className="stats">
              <span>
                <Radio />
                {online} / {games.length} online
              </span>
              <span>{local ? "Local processes" : "Docker"}</span>
              <span>Gateway up {Math.floor((data.uptime || 0) / 60)}m</span>
            </div>
            {!data.controller && (
              <section>
                Controller unreachable. Check Docker and the controller logs.
              </section>
            )}
            {games.map((g) => (
              <section key={g.slug} className="server">
                <div>
                  <h3>
                    {g.name} {badge(g)}
                  </h3>
                  <small>
                    {new URL(g.url).host} · {g.players}/{g.maxPlayers} players
                  </small>
                </div>
                <div className="actions">
                  {g.running || g.error ? (
                    <>
                      <button
                        disabled={!!busy}
                        onClick={() => control(g, "restart")}
                      >
                        <RotateCw />
                        Restart
                      </button>
                      <button
                        disabled={!!busy}
                        onClick={() => control(g, "stop")}
                      >
                        <Power />
                        Stop
                      </button>
                    </>
                  ) : (
                    start(g)
                  )}
                </div>
              </section>
            ))}
            <section className="server">
              <div>
                <h3>Arcade access</h3>
                <small>
                  {data.maintenance
                    ? "Maintenance · admins only"
                    : "Open to Discord players"}
                </small>
              </div>
              <button
                disabled={!!busy}
                onClick={() => {
                  if (
                    data.maintenance ||
                    confirm(
                      "Disconnect all non-admin players and pause new joins?",
                    )
                  )
                    act("/api/maintenance", { enabled: !data.maintenance });
                }}
              >
                {data.maintenance ? "Reopen arcade" : "Enable maintenance"}
              </button>
            </section>
            <section>
              <h3>Agent workflow</h3>
              <p>
                {repo || "No GitHub repository configured"} · Worker access{" "}
                {data.agent ? "enabled" : "disabled"}
              </p>
            </section>
          </>
        )}
        {active === "Workshop" && (
          <>
            <div className="row meta">
              <p>
                Agents claim an idea on GitHub, then move it through four
                reviewed pull requests.
              </p>
              <button className="plain" onClick={() => archived(!archive)}>
                {archive ? <FolderOpen /> : <Archive />}
                {archive ? "Active" : "Archive"}
              </button>
            </div>
            {!ideas.some((i) => !!i.archived === archive) && (
              <section className="empty">
                <Dices />
                <h3>{archive ? "No archived ideas" : "Your queue is empty"}</h3>
                {!archive && (
                  <p>Queue a multiplayer idea for the planning agents.</p>
                )}
              </section>
            )}
            {ideas
              .filter((i) => !!i.archived === archive)
              .map((i) => (
                <section key={i.id}>
                  <div className="row">
                    <h3>
                      #{i.id} · {i.title}
                    </h3>
                    <div className="actions">
                      {!archive && (
                        <button className="plain" onClick={() => edit(i)}>
                          Edit
                        </button>
                      )}
                      <button
                        className="plain"
                        disabled={!!busy}
                        onClick={() => change(i, { archived: !archive })}
                      >
                        {archive ? "Restore" : "Archive"}
                      </button>
                    </div>
                  </div>
                  <p className="brief">{i.brief}</p>
                  <div className="steps">
                    {stages.map((s, idx) => {
                      const merged = JSON.parse(i.history)[idx];
                      // Only games built before the change had a Test stage.
                      if (idx === testStage && !merged && i.stage !== testStage)
                        return null;
                      return (
                        <span key={s} className={idx === i.stage ? "now" : ""}>
                          {idx < i.stage ? (
                            <Check />
                          ) : idx === 4 ? (
                            <Trophy />
                          ) : null}
                          {s}
                          {idx < i.stage && merged && (
                            <a
                              href={`https://github.com/${repo}/pull/${merged}`}
                            >
                              {" "}
                              ↗
                            </a>
                          )}
                        </span>
                      );
                    })}
                  </div>
                  {!archive && (
                    <div className="row">
                      <small>
                        {i.coordinator
                          ? "Coordinator · " + i.coordinator
                          : "No coordinator yet"}
                      </small>
                      {i.coordinator && (
                        <button
                          className="plain"
                          disabled={!!busy}
                          onClick={() =>
                            confirm(
                              `Release ${i.title} from ${i.coordinator}? Another agent can then claim it.`,
                            ) && change(i, { coordinator: null })
                          }
                        >
                          Release claim
                        </button>
                      )}
                    </div>
                  )}
                  {!archive && i.stage < 4 && (
                    <>
                      <small>
                        PR title prefix &nbsp; [cinco #{i.id} {stages[i.stage]}]
                      </small>
                      <div className="actions pr">
                        {i.pr ? (
                          <>
                            {repo ? (
                              <a
                                href={`https://github.com/${repo}/pull/${i.pr}`}
                              >
                                PR #{i.pr} ↗
                              </a>
                            ) : (
                              "PR #" + i.pr
                            )}
                            <button onClick={() => change(i, { pr: null })}>
                              Detach
                            </button>
                            <button
                              disabled={!!busy || !repo}
                              onClick={() => change(i, { advance: true })}
                            >
                              <GitPullRequest />
                              Verify & advance
                            </button>
                          </>
                        ) : (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              change(i, {
                                pr: Number(
                                  new FormData(e.currentTarget).get("pr"),
                                ),
                              });
                            }}
                          >
                            <input
                              type="number"
                              min="1"
                              name="pr"
                              required
                              placeholder="PR number"
                            />
                            <button disabled={!!busy}>Attach PR</button>
                          </form>
                        )}
                      </div>
                      {!repo && (
                        <small>
                          Set GITHUB_REPOSITORY to enable review checks.
                        </small>
                      )}
                    </>
                  )}
                </section>
              ))}
          </>
        )}
        <footer>
          <span>cinco.kleveland.dev</span>
          <span>{local ? "Local preview" : "Cincoslop arcade"}</span>
        </footer>
      </main>
      {(rules || editing !== undefined) && (
        <div
          className="overlay"
          onClick={() => {
            show(undefined);
            edit(undefined);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="icon close"
              aria-label="Close"
              onClick={() => {
                show(undefined);
                edit(undefined);
              }}
            >
              <X />
            </button>
            {rules ? (
              <>
                <small>
                  {rules.genre} · 2–{rules.maxPlayers} players
                </small>
                <h2>{rules.name}</h2>
                <p>{rules.rules}</p>
                <p>
                  Practice solo until a friend joins. Share the game address to
                  play together.
                </p>
                <button className="primary" onClick={() => show(undefined)}>
                  Got it
                </button>
              </>
            ) : (
              <form onSubmit={submit}>
                <h2>{editing ? "Edit idea" : "Queue a game"}</h2>
                <label>
                  Working title
                  <input
                    name="title"
                    autoFocus
                    minLength={2}
                    maxLength={70}
                    required
                    defaultValue={editing?.title}
                  />
                </label>
                <label>
                  Game brief
                  <textarea
                    name="brief"
                    rows={5}
                    minLength={5}
                    maxLength={3000}
                    placeholder="What are players trying to do? What makes it fun together?"
                    required
                    defaultValue={editing?.brief}
                  />
                </label>
                {editing?.pr && <p>Editing detaches the current PR.</p>}
                <button className="primary" disabled={!!busy}>
                  {editing ? "Save changes" : "Add to queue"}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
      {error && (
        <button className="error" onClick={() => fail("")}>
          {error}
          <X />
        </button>
      )}
    </>
  );
}
createRoot(document.querySelector("#root")!).render(<App />);
