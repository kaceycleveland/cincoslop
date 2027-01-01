import { direction, origin, type Point } from "./rules.ts";
export function controls(host: HTMLElement) {
  const keys = new Set<string>();
  let move = origin(),
    aim = origin(),
    mouse: Point | undefined,
    fire = false,
    trigger = false;
  let press: "q" | "e" | "dodge" | null = null;
  const actions = { KeyQ: "q", KeyE: "e", Space: "dodge" } as const;
  const sticks = new Map<number, HTMLElement>();
  const reset = () => {
    keys.clear();
    trigger = fire = false;
    press = null;
    mouse = undefined;
    move = origin();
    aim = origin();
    for (const el of sticks.values()) el.style.transform = "";
    sticks.clear();
  };
  window.addEventListener("blur", reset);
  document.addEventListener("visibilitychange", reset);
  window.addEventListener("pointercancel", reset);
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.code === "Space" && e.target instanceof HTMLButtonElement) return;
    if (!/^(Arrow(Up|Down|Left|Right)|Key[WASDQE]|Space)$/.test(e.code)) return;
    e.preventDefault();
    keys.add(e.code);
    if (Object.hasOwn(actions, e.code))
      press = actions[e.code as keyof typeof actions];
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  function pointer(e: PointerEvent) {
    if (e.pointerType === "touch") return;
    const r = host.getBoundingClientRect();
    mouse = {
      x: ((e.clientX - r.left) / r.width) * 26 - 13,
      z: ((e.clientY - r.top) / r.height) * 19.5 - 9.75,
    };
  }
  host.onpointermove = pointer;
  host.onpointerdown = (e) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    host.setPointerCapture(e.pointerId);
    pointer(e);
    fire = true;
  };
  host.onlostpointercapture = () => (fire = false);
  for (const id of ["move", "aim"]) {
    const pad = document.getElementById(id)!,
      knob = pad.firstElementChild as HTMLElement;
    function update(e: PointerEvent) {
      if (sticks.get(e.pointerId) !== knob) return;
      const r = pad.getBoundingClientRect();
      const v = direction(
        {
          x: (e.clientX - r.left - r.width / 2) / (r.width * 0.36),
          z: (e.clientY - r.top - r.height / 2) / (r.width * 0.36),
        },
        true,
      );
      knob.style.transform =
        "translate(" +
        v.x * r.width * 0.32 +
        "px," +
        v.z * r.height * 0.32 +
        "px)";
      const active = Math.hypot(v.x, v.z) > 0.18;
      if (id === "move") move = active ? v : origin();
      else {
        mouse = undefined;
        trigger = active;
        aim = active ? direction(v) : origin();
      }
    }
    pad.onpointerdown = (e) => {
      if ([...sticks.values()].includes(knob)) return;
      pad.setPointerCapture(e.pointerId);
      sticks.set(e.pointerId, knob);
      update(e);
    };
    pad.onpointermove = update;
    pad.onlostpointercapture = (e) => {
      if (sticks.delete(e.pointerId)) {
        knob.style.transform = "";
        if (id === "move") move = origin();
        else {
          trigger = false;
          aim = origin();
        }
      }
    };
  }
  for (const id of ["q", "e", "dodge"] as const) {
    const btn = document.getElementById(id)!;
    btn.onpointerdown = (e) => {
      e.preventDefault();
      press = id;
    };
    btn.onclick = (e) => {
      if (e.detail === 0) press = id;
      btn.blur();
    };
  }
  const down = (key: string, arrow: string) =>
    Number(keys.has("Key" + key) || keys.has("Arrow" + arrow));
  return {
    reset,
    read(pos: Point) {
      const x = down("D", "Right") - down("A", "Left"),
        z = down("S", "Down") - down("W", "Up");
      const action = {
        type: "input",
        move: x || z ? direction({ x, z }) : move,
        aim: mouse
          ? direction({ x: mouse.x - pos.x, z: mouse.z - pos.z })
          : aim,
        basic: fire || trigger,
        press,
      };
      press = null;
      return action;
    },
  };
}
