import assert from "node:assert/strict";
import test from "node:test";
import { Match } from "./match.ts";
import { draftAlly, teamBuilds } from "./team-build.ts";
import { deck } from "./rules.ts";

const frame = (m, p) => JSON.parse(JSON.stringify(m.frame(p)));
function match(n) {
  const m = new Match();
  const seats = Array.from({ length: n }, (_, i) =>
    m.join("id" + i, "Player " + i),
  );
  for (const p of seats)
    assert(m.act(p, { type: "ready", value: true, epoch: m.epoch, seq: 1 }));
  return { m, seats };
}
function draft(m) {
  while (m.phase === "countdown") m.step();
  assert.equal(m.phase, "fight");
  for (const b of m.battle.bodies) if (b.team === 1) b.hp = 0;
  m.step();
  assert.equal(m.phase, "draft");
}
function pick(m, p, card, seq = 2) {
  return m.act(p, { type: "pick", card, epoch: m.epoch, seq });
}

test("accepted ally pick is visible only to the active same-team seat; offers are private", () => {
  const { m, seats } = match(4);
  draft(m);
  const partners = [2, 3, 0, 1];
  for (let i = 0; i < 4; i++) {
    const f = frame(m, seats[i]);
    assert.deepEqual(f.offer, seats[i].offer);
    assert.equal(f.allyPick, undefined);
    assert.match(draftAlly(f).status, /Choosing/);
    assert(f.seats.every((p) => !("offer" in p) && !("pick" in p)));
  }
  const timeoutCard = seats[3].offer[0];
  for (let i = 0; i < 3; i++) {
    const p = seats[i],
      invalid = deck.find((card) => !p.offer.includes(card));
    assert(!pick(m, p, invalid));
    assert(pick(m, p, p.offer[0]));
    assert(!pick(m, p, p.offer[1], 3));
    for (let j = 0; j < 4; j++) {
      const f = frame(m, seats[j]);
      assert.equal(f.pick, seats[j].pick);
      assert.equal(f.allyPick, seats[partners[j]].pick);
      assert(!teamBuilds(f));
      assert(f.seats.every((s) => !("offer" in s) && !("pick" in s)));
      assert(f.seats.every((s) => !Object.keys(s.build).length));
    }
  }
  m.disconnect(seats[2]);
  assert.equal(frame(m, seats[0]).allyPick, seats[2].pick);
  assert.equal(m.join(seats[2].id, seats[2].name), seats[2]);
  assert.equal(frame(m, seats[2]).allyPick, seats[0].pick);
  // Last remaining player times out. All commitments are applied together.
  const chosen = seats
    .slice(0, 3)
    .map((p) => p.pick)
    .concat(timeoutCard);
  while (m.phase === "draft") m.step();
  for (const p of seats) {
    const f = frame(m, p);
    assert.equal(f.allyPick, undefined);
    assert.equal(draftAlly(f), undefined);
    assert.equal(f.round, 2);
    const groups = teamBuilds(f);
    assert.deepEqual(
      groups.map((g) => g.name),
      ["Jade", "Rose"],
    );
    for (const player of groups.flatMap((g) => g.players)) {
      const i = seats.findIndex((s) => s.seat === player.seat);
      assert.equal(player.cards, chosen[i] + " ×1");
    }
  }
  while (m.phase === "countdown") m.step();
  assert.equal(teamBuilds(frame(m, seats[0])), undefined);
  m.lobby();
  assert(!draftAlly(frame(m, seats[0])));
  assert(!teamBuilds(frame(m, seats[0])));
});

test("solo, duel, initial countdown and inactive viewers have no teammate pick or stack strip", () => {
  for (const n of [1, 2, 3, 4]) {
    const { m, seats } = match(n);
    for (const p of seats) {
      const f = frame(m, p);
      assert.equal(f.allyPick, undefined);
      assert(!draftAlly(f));
      assert(!teamBuilds(f));
    }
    if (n !== 2) continue;
    draft(m);
    assert(pick(m, seats[0], seats[0].offer[0]));
    const watcher = m.join("watch", "Watching");
    for (const p of [...seats, watcher]) {
      const f = frame(m, p);
      assert.equal(f.allyPick, undefined);
      assert(!draftAlly(f));
      assert(!teamBuilds(f));
    }
  }
});

test("repeated card stacks are ordered by deck and don't mutate public frame", () => {
  const { m, seats } = match(4);
  m.round = 7;
  seats[2].build = { "Quick Cast": 3, Spark: 2, "Deep Roots": 1 };
  const f = frame(m, seats[0]),
    before = JSON.stringify(f);
  assert.equal(
    teamBuilds(f)[0].players[1].cards,
    "Spark ×2 · Deep Roots ×1 · Quick Cast ×3",
  );
  assert.equal(JSON.stringify(f), before);
});
