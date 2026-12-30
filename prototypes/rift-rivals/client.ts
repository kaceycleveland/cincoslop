import { browserSites } from "../../apps/sites.ts";
import { cards, heroes, kits, teams, colors } from "./rules.ts";
import type { Frame } from "./match.ts";
import { controls } from "./input.ts";
import { arena } from "./scene.ts";
import { teammateHud } from "./ally-hud.ts";
import { draftAlly, teamBuilds } from "./team-build.ts";
import "./style.css";
const root = document.getElementById("root")!;
document.title = "Rift Rivals • Cinco";
root.innerHTML = `<header><strong>RIFT <i>RIVALS</i></strong><span id="score"></span><strong id="time"></strong></header>
<section id="ally-hud" aria-label="Teammate status" hidden>
<div class="ally-identity"><span id="ally-name"></span><span id="ally-hp"></span><span id="ally-status"></span></div>
<div class="ally-abilities"><span class="ally-ability" id="ally-q"><span class="ally-ability-name"></span><span class="ally-ability-state"></span></span><span class="ally-ability" id="ally-e"><span class="ally-ability-name"></span><span class="ally-ability-state"></span></span><span class="ally-ability" id="ally-dodge"><span class="ally-ability-name"></span><span class="ally-ability-state"></span></span></div></section>
<section id="team-builds" aria-label="Committed team builds" hidden></section>
<main><section id="field"><div id="board"></div><div id="call"></div></section><aside id="panel"></aside></main>
<footer><div class="stick" id="move"><b></b><small>MOVE</small></div>
<div id="actions"><button id="q"></button><button id="e"></button><button id="dodge"></button></div>
<div class="stick" id="aim"><b></b><small>AIM / FIRE</small></div></footer>
<div id="status" role="status">Connecting to the garden…</div>`;
const get = (id: string) => document.getElementById(id)!;
const board = get("board"),
  panel = get("panel"),
  status = get("status"),
  call = get("call");
const input = controls(board),
  update = arena(board);
let ws: WebSocket,
  seq = 0,
  frame: Frame | undefined,
  lastMenu = "",
  retries = 0;
const send = (a: object) => {
  if (frame && ws.readyState === WebSocket.OPEN)
    ws.send(JSON.stringify({ ...a, seq: ++seq, epoch: frame.epoch }));
};
function add(tag: string, value: string, button?: () => void) {
  const el = document.createElement(tag);
  el.textContent = value;
  if (button) el.onclick = button;
  panel.append(el);
  return el;
}
function menu(f: Frame) {
  const me = f.seats.find((s) => s.seat === f.me)!;
  // Other players locking picks must not replace the draft buttons or
  // interrupt keyboard focus. Ally status is updated independently below.
  const key = JSON.stringify(
    f.phase === "draft"
      ? [f.phase, f.epoch, me.active, f.pick, f.offer, me.build]
      : [
          f.phase,
          f.epoch,
          f.seats.map((p) => [p.seat, p.hero, p.ready, !!p.away, p.locked]),
          f.pick,
        ],
  );
  if (key === lastMenu) return;
  lastMenu = key;
  const focus = document.activeElement?.textContent;
  panel.replaceChildren();
  if (f.phase === "lobby") {
    add("small", "THE FLOATING GARDEN   /   " + f.seats.length + " OF 4");
    add("h2", "Choose your fighter");
    add(
      "p",
      "WASD + hold click or use both sticks. Q / E cast, Space dodges. Win three rounds.",
    );
    heroes.forEach((hero, i) => {
      const btn = add(
        "button",
        ["⬢", "◆", "▲", "●"][i] + "  " + hero + "  ·  " + kits[hero].hp,
        () => send({ type: "select", hero }),
      ) as HTMLButtonElement;
      btn.className = "hero";
      btn.setAttribute("aria-pressed", String(hero === me.hero));
      btn.disabled = me.ready;
    });
    const k = kits[me.hero];
    add("p", k.q + " / " + k.e + " — " + k.tip);
    for (const s of f.seats) {
      const row = add(
        "div",
        teams[s.team] +
          "  ·  " +
          (s === me ? "You" : s.name) +
          "  /  " +
          s.hero +
          (s.ready ? "  ✓" : ""),
      );
      row.style.color = colors[s.team];
    }
    add(
      "p",
      f.seats.length === 1
        ? "Practice on the target while you wait."
        : f.seats.length === 3
          ? "Need four for teams. Wait for one more or leave for a duel."
          : "Everyone ready starts " +
            (f.seats.length === 2 ? "a duel." : "2v2."),
    );
    add("button", me.ready ? "Unready" : "Ready", () =>
      send({ type: "ready", value: !me.ready }),
    ).className = "primary";
    add("a", "Leave arena").setAttribute("href", browserSites().origin());
  } else if (f.phase === "draft" && me.active) {
    add("small", "ROUND " + f.round + "   /   BUILD YOUR KIT");
    add("h2", f.message);
    if (f.pick) add("p", f.pick + " locked. Waiting for rivals…");
    else
      for (const card of f.offer)
        add("button", card + " · " + cards[card], () =>
          send({ type: "pick", card }),
        );
    add(
      "p",
      "Your build • " +
        (Object.entries(me.build)
          .map(([card, n]) => card + " ×" + n)
          .join(" / ") || "First pick"),
    );
    const info = add("p", "");
    info.id = "draft-ally";
    info.setAttribute("role", "status");
    info.hidden = true;
  } else if (f.phase === "end") {
    add("small", "MATCH COMPLETE");
    add("h2", f.message);
    if (me.active)
      add("button", "Rematch", () => send({ type: "lobby" })).className =
        "primary";
    add("a", "Return to arcade").setAttribute("href", browserSites().origin());
  }
  panel.hidden = !panel.childElementCount;
  if (focus)
    Array.from(panel.querySelectorAll("button"))
      .find((e) => e.textContent === focus)
      ?.focus();
}
function displayAlly(f: Frame) {
  const model = teammateHud(f);
  get("ally-hud").hidden = !model;
  if (!model) return;
  const name = "Ally · " + model.name + " · " + model.hero;
  get("ally-name").textContent = name;
  get("ally-name").title = name;
  get("ally-hp").textContent = "HP " + model.hp + "/" + model.max;
  get("ally-status").textContent = model.status;
  for (const ability of model.abilities) {
    const chip = get("ally-" + ability.slot);
    chip.dataset.state = ability.state;
    chip.querySelector(".ally-ability-name")!.textContent = ability.name;
    chip.querySelector(".ally-ability-state")!.textContent = ability.text;
  }
}

let lastBuilds = "";
function displayBuilds(f: Frame) {
  const draft = draftAlly(f);
  const info = document.getElementById("draft-ally");
  if (info) {
    info.hidden = !draft;
    const value = draft ? "Ally · " + draft.name + " — " + draft.status : "";
    if (info.textContent !== value) info.textContent = value;
  }

  const groups = teamBuilds(f);
  const strip = get("team-builds");
  strip.hidden = !groups;
  const key = JSON.stringify(groups ?? null);
  if (key === lastBuilds) return;
  lastBuilds = key;
  strip.replaceChildren();
  if (!groups) return;
  for (const group of groups) {
    const column = document.createElement("section");
    column.className = "build-team";
    const title = document.createElement("small");
    title.textContent = group.name + " · COMMITTED BUILDS";
    column.append(title);
    for (const player of group.players) {
      const row = document.createElement("p");
      const name = document.createElement("b");
      name.textContent = player.name + " · " + player.hero;
      name.title = name.textContent;
      const cards = document.createElement("span");
      cards.textContent = player.cards;
      row.append(name, cards);
      column.append(row);
    }
    strip.append(column);
  }
}
function display(f: Frame) {
  if (f.epoch !== frame?.epoch) input.reset();
  frame = f;
  update(f);
  menu(f);
  displayAlly(f);
  displayBuilds(f);
  const me = f.seats.find((s) => s.seat === f.me)!,
    body = f.bodies.find((b) => b.seat === me.seat);
  const solo = f.phase === "lobby" && f.seats.length === 1;
  const playing = solo || (f.phase === "fight" && me.active && !!body?.hp);
  root.dataset.phase = f.phase;
  get("score").textContent =
    f.phase === "lobby"
      ? "First to 3 • 1v1 / 2v2"
      : "Jade  " + f.wins[0] + "   /   " + f.wins[1] + "  Rose";
  get("time").textContent =
    f.phase === "lobby"
      ? ""
      : f.phase === "end"
        ? "FINAL"
        : f.phase === "fight"
          ? "R" + f.round + "   " + Math.ceil((900 - f.t) / 20) + "s"
          : Math.ceil(f.left / 20) + "s";
  const away = f.seats.find((s) => s.away);
  call.textContent =
    f.phase === "countdown"
      ? "Round " + f.round + " • " + Math.ceil(f.left / 20)
      : f.phase === "lobby"
        ? solo
          ? "Practice • No score"
          : "Waiting for players"
        : f.phase === "end"
          ? ""
          : !me.active
            ? "Watching • Next match"
            : away
              ? "Rejoining • " + Math.ceil(away.away / 20) + "s"
              : f.phase === "fight" && !body?.hp
                ? "KO • Spectating"
                : f.phase === "fight" && f.t >= 340
                  ? f.t < 400
                    ? "Zone closes soon"
                    : "Stay inside the line"
                  : "";
  get("actions").parentElement!.hidden = !playing;
  if (!playing || !body) return;
  const k = kits[me.hero];
  for (const key of ["q", "e", "dodge"] as const) {
    const element = get(key),
      remaining = Math.max(0, (body.cd[key] - f.t) / 20);
    const name = key === "dodge" ? "Dodge" : k[key];
    element.textContent =
      (key === "dodge" ? "↝ Space" : key === "q" ? "✦ Q" : "◇ E") +
      " · " +
      (remaining ? remaining.toFixed(1) : "Ready") +
      "\n" +
      name;
    element.title =
      key === "dodge"
        ? "Dodge toward movement or aim"
        : k.tip.split(" • ")[key === "q" ? 0 : 1];
    element.classList.toggle("cool", remaining > 0);
  }
}
setInterval(() => {
  const f = frame,
    b = f?.bodies.find((b) => b.seat === f.me);
  if (
    !f ||
    !b?.hp ||
    document.hidden ||
    !(f.phase === "fight" || (f.phase === "lobby" && f.seats.length === 1))
  )
    return;
  send(input.read(b.pos));
}, 50);
function connect() {
  ws = new WebSocket(browserSites().api.replace(/^http/, "ws") + "/socket");
  ws.onmessage = (e) => {
    status.hidden = true;
    retries = 0;
    display(JSON.parse(e.data));
  };
  ws.onclose = (e) => {
    input.reset();
    get("ally-hud").hidden = true;
    const draft = document.getElementById("draft-ally");
    if (draft) draft.hidden = true;
    get("team-builds").hidden = true;
    get("team-builds").replaceChildren();
    lastBuilds = "";
    frame = undefined;
    lastMenu = "";
    status.hidden = false;
    if (
      [4001, 4002, 4003, 4004, 4005, 4008].includes(e.code) ||
      ++retries > 10
    ) {
      status.textContent =
        (e.reason || "Connection lost") + " • Refresh to retry";
    } else {
      status.textContent = "Connection lost • Rejoining…";
      setTimeout(connect, 650);
    }
  };
}
connect();
