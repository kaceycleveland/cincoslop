import { test } from "node:test";
import assert from "node:assert/strict";
import { Match, deal } from "./match.ts";
import { fighter, Battle } from "./combat.ts";
import { zone, travel, visible, layouts } from "./rules.ts";
import { parse, empty, Limits } from "./protocol.ts";
function advance(m, n) {
  for (let i = 0; i < n; i++) m.step();
}
function roster(n = 2) {
  const m = new Match();
  for (let i = 0; i < n; i++) m.join("id" + i, "same");
  for (const p of m.seats)
    m.act(p, { type: "ready", value: true, epoch: m.epoch });
  return m;
}
function duel(a = "Cairn", b = "Cairn") {
  const battle = new Battle();
  battle.bodies = [
    fighter(1, 0, a, { x: -0.5, z: 0 }),
    fighter(2, 1, b, { x: 0.5, z: 0 }),
  ];
  return battle;
}
function input(b, p, action) {
  p.last = b.t;
  p.input = { ...empty(), ...action };
}
test("practice is unscored, three wait, two or four lock teams for 60 frozen ticks", () => {
  const solo = roster(1);
  advance(solo, 910);
  assert.equal(solo.phase, "lobby");
  assert.deepEqual(solo.wins, [0, 0]);
  assert.equal(roster(3).phase, "lobby");
  for (const n of [2, 4]) {
    const m = roster(n);
    assert.deepEqual(
      m.active.map((p) => p.team),
      [0, 1, 0, 1].slice(0, n),
    );
    assert.equal(
      m.act(m.seats[0], { ...empty(), epoch: m.epoch, basic: true }),
      false,
    );
    advance(m, 59);
    assert.equal(m.phase, "countdown");
    m.step();
    assert.equal(m.phase, "fight");
    assert.equal(m.battle.t, 0);
  }
});
test("reservations clear held attacks, reject replacements and settle staggered expiry without a phantom winner", () => {
  const m = roster();
  advance(m, 60);
  const [a, b] = m.seats;
  const spectator = m.join("c", "late");
  assert(!m.act(spectator, { ...empty(), epoch: m.epoch }));
  assert(!m.join("id0", "duplicate"));
  m.act(a, { ...empty(), basic: true, epoch: m.epoch });
  m.disconnect(a);
  assert(!m.battle.bodies[0].input.basic);
  advance(m, 199);
  assert.equal(m.join("id0", "a"), a);
  m.disconnect(a);
  advance(m, 10);
  m.disconnect(b);
  advance(m, 189);
  assert.equal(m.phase, "fight");
  m.step();
  assert.match(m.message, /Draw.*No connected opponent/);
  advance(m, 10);
  assert.equal(m.phase, "lobby");
  assert.deepEqual(m.seats, [spectator]);
});
test("forfeit only to connected opposition, simultaneous expiry draws, all gone releases state", () => {
  const m = roster(4);
  m.disconnect(m.seats[0]);
  advance(m, 200);
  assert.match(m.message, /Rose wins.*forfeit/);
  const n = roster(4);
  n.disconnect(n.seats[0]);
  n.disconnect(n.seats[1]);
  advance(n, 200);
  assert.match(n.message, /Draw/);
  const gone = roster();
  for (const p of gone.seats) gone.disconnect(p);
  advance(gone, 200);
  assert.equal(gone.seats.length, 0);
  assert.equal(gone.battle.bodies.length, 0);
});
test("disconnect immediately before or after the scoring tick preserves one award, one offer and the same seat", () => {
  for (const before of [true, false]) {
    const m = roster();
    advance(m, 60);
    const [a, b] = m.seats;
    const fight = m.epoch;
    const [attacker, target] = m.battle.bodies;
    attacker.pos = { x: 0, z: 0 };
    target.pos = { x: 1, z: 0 };
    target.hp = 1200;
    assert(m.act(a, { ...empty(), epoch: fight, basic: true }));
    if (before) m.disconnect(b);
    m.step();
    if (!before) m.disconnect(b);
    assert.equal(m.phase, "draft");
    assert.equal(target.hp, 0);
    assert.deepEqual(m.wins, [1, 0]);
    const offer = [...b.offer],
      draft = m.epoch;
    advance(m, 4);
    assert.equal(m.join(b.id, b.name), b);
    assert.deepEqual(b.offer, offer);
    assert.equal(m.epoch, draft);
    assert(!m.act(b, { ...empty(), epoch: fight, basic: true }));
    for (const p of [a, b])
      assert(m.act(p, { type: "pick", epoch: draft, card: p.offer[0] }));
    m.step();
    assert.equal(m.round, 2);
    assert.deepEqual(m.wins, [1, 0]);
    assert.deepEqual(b.build, { [offer[0]]: 1 });
  }
});
test("reservation expiry on a lethal tick settles the forfeit before combat", () => {
  const m = roster();
  advance(m, 60);
  const [a, b] = m.seats;
  m.disconnect(a);
  advance(m, 199);
  const [attacker, target] = m.battle.bodies;
  attacker.pos = { x: 0, z: 0 };
  target.pos = { x: 1, z: 0 };
  target.hp = 900;
  m.battle.bolts.push({
    owner: a.seat,
    pos: attacker.pos,
    aim: attacker.aim,
    damage: 900,
    range: 3,
    r: 0.3,
    until: 220,
  });
  m.step();
  assert.equal(m.phase, "end");
  assert.match(m.message, /Rose wins.*forfeit/);
  assert.deepEqual(m.wins, [0, 0]);
  assert.equal(target.hp, 900);
  assert.equal(m.seats[0], b);
});
test("draws count toward seven. Draft locks one eligible card per seat, stable reconnect, defaults and fresh reset", () => {
  const m = roster();
  for (let n = 1; n <= 7; n++) {
    advance(m, 60);
    assert.equal(m.battle.bodies[0].pos.x, n % 2 ? -8 : 8);
    for (const b of m.battle.bodies) b.hp = 0;
    m.step();
    if (n === 7) break;
    assert.equal(m.phase, "draft");
    const [a, b] = m.active,
      offer = [...a.offer];
    assert.equal(new Set(offer).size, 3);
    m.disconnect(a);
    m.join(a.id, a.name);
    assert.deepEqual(a.offer, offer);
    const pick = { type: "pick", epoch: m.epoch, card: offer[1] };
    assert(!m.act(a, { ...pick, epoch: m.epoch - 1 }));
    assert(!m.act(a, { ...pick, card: "invalid" }));
    assert(m.act(a, pick));
    assert(!m.act(a, pick));
    const d = b.offer[0],
      old = b.build[d] ?? 0;
    advance(m, 199);
    assert.equal(m.phase, "draft");
    m.step();
    assert.equal(b.build[d], old + 1);
  }
  assert.match(m.message, /Draw.*Round limit/);
  assert(m.act(m.seats[0], { type: "lobby", epoch: m.epoch }));
  assert(m.seats.every((s) => !s.ready && !Object.keys(s.build).length));
  assert.deepEqual(m.wins, [0, 0]);
  assert(
    !deal({ Spark: 3, Aegis: 3 }, 12).some((c) =>
      ["Spark", "Aegis"].includes(c),
    ),
  );
});
test("first to three ends once and exact timeout compares fractions ignoring shield", () => {
  const m = roster();
  for (let i = 0; i < 3; i++) {
    advance(m, 60);
    m.battle.bodies[1].hp = 0;
    m.step();
    if (i < 2) advance(m, 200);
  }
  advance(m, 40);
  assert.deepEqual(m.wins, [3, 0]);
  assert.equal(m.phase, "end");
  const d = duel("Cairn", "Glint");
  d.t = 900;
  const [a, b] = d.bodies;
  a.hp = 6250;
  b.hp = 4500;
  a.shield = 2000;
  assert.equal(d.result().winner, -1);
  b.hp++;
  assert.equal(d.result().winner, 1);
});
test("simultaneous, lethal basics are a double KO regardless of seat order", () => {
  const d = duel();
  for (const p of d.bodies) {
    p.hp = 1200;
    input(d, p, { basic: true });
  }
  d.step();
  assert.equal(d.result().reason, "Double KO");
});
test("new shield absorbs simultaneous fighter damage, then net healing and overflow clamp once", () => {
  const d = duel("Cairn", "Slip");
  const [a, b] = d.bodies;
  const ally = fighter(3, 0, "Lumen", { x: 0, z: 1 });
  d.bodies.push(ally);
  a.hp = 500;
  input(d, a, { press: "e" });
  input(d, b, { basic: true, press: "e" });
  input(d, ally, { press: "q" });
  d.step();
  assert.equal(a.shield, 200);
  assert.equal(a.hp, 2300);
  assert.equal(b.mark, 0);
  // Healing is simultaneous even without a shield and the nominal hit would KO.
  const e = duel("Lumen", "Cairn");
  e.bodies[0].hp = 400;
  input(e, e.bodies[0], { press: "q" });
  input(e, e.bodies[1], { basic: true });
  e.step();
  assert.equal(e.bodies[0].hp, 1000);
});
test("dodge immune ticks 1–4, first vulnerable tick applies Aegis, zone bypasses both", () => {
  const d = duel();
  const [a, b] = d.bodies;
  a.pos = { x: 11.6, z: 0 };
  b.pos = { x: 10.6, z: 0 };
  b.aim = { x: 1, z: 0 };
  a.build.Aegis = 1;
  d.t = 700;
  input(d, a, { press: "dodge", aim: { x: 1, z: 0 }, basic: true });
  const hp = a.hp;
  let loss = 0;
  for (let i = 1; i <= 5; i++) {
    input(d, b, { basic: true });
    b.cd.basic = 0;
    d.step();
    loss += zone(d.t).damage;
    assert.equal(a.hp, hp - loss - (i === 5 ? 700 : 0));
    if (i <= 4) assert.equal(a.cd.basic, 0);
  }
  assert.equal(a.shield, 0);
  assert.deepEqual(zone(400), { x: 12, z: 9, damage: 40 });
  assert.deepEqual(zone(900), { x: 2, z: 2, damage: 100 });
});
test("motes break ties by seat, skip full HP, heal once and respawn after 200 ticks", () => {
  const d = duel();
  d.t = 159;
  for (const p of d.bodies) {
    p.pos.z = 5;
    p.hp -= 100;
  }
  d.bodies.reverse();
  d.step();
  assert.equal(d.bodies[1].hp, 12500);
  assert.equal(d.bodies[0].hp, 12400);
  assert.equal(d.motes[1].at, 360);
  advance(d, 200);
  assert.equal(d.bodies[0].hp, 12500);
});
test("movement is normalized and stops after six ticks, walls block line of sight and swept dashes", () => {
  const d = duel(),
    p = d.bodies[0];
  input(d, p, { move: { x: 1, z: 1 } });
  advance(d, 8);
  assert(Math.abs(Math.hypot(p.pos.x + 0.5, p.pos.z) - 1.35) < 1e-8);
  const from = { x: 2, z: 2.5 };
  assert(!visible(from, { x: 6, z: 2.5 }, layouts[0]));
  assert(
    Math.abs(travel(from, { x: 1, z: 0 }, 3, 0.4, layouts[0]) - 0.9) < 1e-8,
  );
});
test("Faultline winds up then pushes, Flicker hits once, Prism Pool pulses four times, Shelter protects only allies", () => {
  const d = duel();
  input(d, d.bodies[0], { press: "q" });
  advance(d, 7);
  assert.equal(d.bodies[1].hp, 12500);
  d.step();
  assert.equal(d.bodies[1].pos.x, 1.7);
  assert.equal(d.bodies[1].hp, 10700);
  const f = duel("Slip");
  input(f, f.bodies[0], { press: "q" });
  advance(f, 12);
  assert.equal(f.bodies[1].hp, 10900);
  assert.equal(f.bodies[0].pos.x, 2.5);
  const g = duel("Glint");
  g.bodies[1].pos.x = 3.5;
  input(g, g.bodies[0], { press: "q" });
  advance(g, 54);
  assert.equal(g.bodies[1].hp, 10100);
  assert.equal(g.pools.length, 0);
  const l = duel("Lumen");
  input(l, l.bodies[0], { press: "e" });
  l.step();
  assert.equal(l.bodies[0].shield, 2000);
  assert.equal(l.bodies[1].shield, 0);
});
test("bolt clips walls, Flareburst hits once, full projectile budget rejects the cast without cooldown", () => {
  const d = duel("Glint"),
    [a, b] = d.bodies;
  input(d, a, { press: "e" });
  advance(d, 8);
  assert.equal(b.hp, 10500);
  a.pos = { x: 2, z: 2.5 };
  b.pos = { x: 6, z: 2.5 };
  input(d, a, { basic: true });
  advance(d, 8);
  assert.equal(d.bolts.length, 0);
  assert.equal(b.hp, 10500);
  d.bolts = Array.from({ length: 32 }, () => ({
    pos: a.pos,
    aim: a.aim,
    range: 7,
    owner: 1,
    r: 0.13,
    until: 100,
    damage: 1,
  }));
  a.cd.e = 0;
  input(d, a, { press: "e" });
  d.step();
  assert.equal(a.cd.e, 0);
  assert.equal(a.cast, null);
});
test("schema and separate rate limits reject forged state, oversize, unknown actions and floods", () => {
  assert(parse(JSON.stringify(empty())));
  for (const input of [
    { team: 1 },
    { hp: 1 },
    { seq: -1 },
    { press: "teleport" },
    { move: { x: 2, z: 0 } },
    { basic: "true" },
  ])
    assert(!parse(JSON.stringify({ ...empty(), ...input })));
  assert(!parse(" ".repeat(512) + "{}"));
  const limits = new Limits();
  for (let i = 0; i < 10; i++) assert(limits.accept(true, 0));
  assert(!limits.accept(true, 0));
  for (let i = 0; i < 5; i++) assert(limits.accept(false, 0));
  assert(!limits.accept(false, 0));
});
