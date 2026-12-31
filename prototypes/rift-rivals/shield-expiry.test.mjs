import assert from "node:assert/strict";
import { test } from "node:test";
import { Battle, fighter } from "./combat.ts";
import { empty } from "./protocol.ts";

function press(battle, body, action) {
  body.last = battle.t;
  body.input = { ...empty(), ...action };
}
function until(battle, tick) {
  while (battle.t < tick) battle.step();
}

test("Aegis never shortens active Shelter on either layout", () => {
  for (const layout of [0, 1]) {
    for (const stacks of [0, 1, 2, 3]) {
      const b = new Battle(layout);
      const target = fighter(1, 0, "Cairn", { x: 0, z: 0 }, { Aegis: stacks });
      const ally = fighter(2, 0, "Lumen", { x: 1, z: 0 });
      const enemy = fighter(3, 1, "Cairn", { x: 3, z: 0 });
      b.bodies = [target, ally, enemy];
      press(b, target, { press: "dodge", aim: { x: 1, z: 0 } });
      until(b, 2);
      press(b, ally, { press: "e" });
      b.step(); // Shelter while the teammate is still dodging.
      assert.equal(target.shield, 2000);
      assert.equal(target.expires, 43);
      until(b, 5); // Aegis activates on the first vulnerable tick.
      assert.equal(target.shield, 2000, "shields don't stack");
      assert.equal(target.expires, 43, `layout ${layout}, Aegis ×${stacks}`);
      until(b, 24);
      press(b, enemy, { basic: true, aim: { x: -1, z: 0 } });
      b.step();
      assert.equal(target.hp, target.max, "Shelter still absorbs a basic");
      assert.equal(target.shield, 800);
      until(b, 42);
      assert.equal(target.shield, 800);
      press(b, enemy, { basic: true, aim: { x: -1, z: 0 } });
      b.step();
      assert.equal(target.shield, 0);
      assert.equal(target.hp, target.max - 1200, "no immunity after expiry");
    }
  }
});

test("Aegis retains its own 20-tick duration after an exhausted shield", () => {
  for (const stacks of [1, 2, 3]) {
    const b = new Battle();
    const target = fighter(1, 0, "Cairn", { x: 0, z: 0 }, { Aegis: stacks });
    const ally = fighter(2, 0, "Lumen", { x: 0, z: 1 });
    const enemy = fighter(3, 1, "Slip", { x: 1, z: 0 });
    b.bodies = [target, ally, enemy];
    press(b, ally, { press: "e" });
    press(b, enemy, { press: "e", basic: true, aim: { x: -1, z: 0 } });
    b.step();
    assert.equal(target.shield, 0);
    assert.equal(target.expires, 41);
    assert.equal(target.hp, target.max - 300);
    press(b, target, { press: "dodge", aim: { x: -1, z: 0 } });
    until(b, 6);
    assert.equal(target.shield, stacks * 500);
    assert.equal(target.expires, 26, "do not revive old consumed expiry");
    until(b, 25);
    assert.equal(target.shield, stacks * 500);
    b.step();
    assert.equal(target.shield, 0);
  }
});
