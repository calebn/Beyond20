"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadScripts } = require("./helpers/load.js");

function gameLogRoll(type, advantage, values) {
    const handlers = {};
    let result;
    const broker = {
        register() {},
        on(event, fn) { handlers[event] = fn; },
        _mbDispatch(message) { result = message.data.rolls; }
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
    handlers.MBPendingRoll({ request: { advantage } });
    handlers["dice/roll/pending"]({ data });
    handlers.MBFulfilledRoll({ rolls });
    handlers["dice/roll/fulfilled"]({ data });
    assert.equal(result.length, 1);
    return result[0];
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
