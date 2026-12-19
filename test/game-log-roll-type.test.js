"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadScripts } = require("./helpers/load.js");

function gameLogRoll(type, advantage, values, name, request = {}) {
    const handlers = {};
    let result;
    const broker = {
        register() {},
        on(event, fn) { handlers[event] = fn; },
        _mbDispatch(message) { result = message.data; }
    };
    loadScripts(["src/dndbeyond/page-scripts/message-broker.js"], {
        window: { __beyond20_message_broker__: broker },
        addCustomEventListener(event, fn) { handlers[event] = fn; }
    });
    const rolls = values.map(value => ({
        type,
        parts: [{ faces: 20, formula: "1d20", rolls: [{ roll: value }], total: value }, "+", 1],
        total: value + 1
    }));
    const data = { rollId: "test" };
    handlers.MBPendingRoll({ name });
    handlers["dice/roll/pending"]({ data });
    handlers.MBFulfilledRoll({ rolls, request: { advantage, ...request } });
    handlers["dice/roll/fulfilled"]({ data });
    assert.equal(result.rolls.length, 1);
    return { ...result.rolls[0], action: result.action };
}

for (const [type, label] of [
    ["saving-throw", "save"], ["death-save", "save"],
    ["ability-check", "check"], ["skill-check", "check"],
    ["initiative", "check"], ["to-hit", "to hit"]
]) {
    test(`D&D Beyond keeps the ${type} label when combining d20s`, () => {
        assert.equal(gameLogRoll(type, 0, [9]).rollType, label);
        for (const [mode, dice, total] of [
            [3, [9, 14], 15], [4, [9, 14], 10],
            [6, [9, 14, 18], 19], [7, [9, 14, 4], 5]
        ]) {
            const roll = gameLogRoll(type, mode, dice);
            assert.equal(roll.rollType, label);
            assert.equal(roll.result.total, total);
        }
    });
}

test("D&D Beyond supplies the save label once after the ability and modifier", () => {
    for (const modifier of ["+1", "-2", "+0"]) {
        const request = { type: "saving-throw", name: "Dexterity", modifier };
        const title = `Dexterity Save (${modifier})`;
        for (const mode of [0, 3, 4]) {
            const roll = gameLogRoll("saving-throw", mode, mode ? [9, 14] : [9], title, request);
            assert.equal(roll.action, `Dexterity (${modifier})`);
            assert.equal(roll.rollType, "save");
        }
    }
    assert.equal(gameLogRoll("death-save", 0, [9], "Death Saving Throw", { type: "death-save" }).action, "Death");
    assert.equal(gameLogRoll("to-hit", 3, [9, 14], "Save the Queen", { type: "attack" }).action, "Save the Queen");
});
