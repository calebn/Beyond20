"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadScripts } = require("./helpers/load.js");

test("hidden custom bonuses roll locally while visible rolls use digital dice", async () => {
    let digital = 0, native = 0;
    class FakeDigitalDice { async roll() { digital++; } }
    const env = loadScripts(["src/dndbeyond/base/dice.js"], {
        document: { visibilityState: "hidden" },
        Beyond20RollRenderer: class { setBaseURL() {} setSettings() {} },
        DigitalDice: FakeDigitalDice,
        DigitalDiceManager: { isEnabled: () => true },
        chrome: { runtime: { getURL: () => "" } },
        getDefaultSettings: () => ({}), WhisperType: { YES: 1 }
    });
    const roller = new (env.get("DNDBRoller"))();
    env.get("dndbeyondDiceRoller")._settings = { "use-digital-dice": true };
    const rolls = [{ roll: async () => { native++; }, toJSON: () => ({}) }];
    await roller.resolveRolls("bonus", rolls, { type: "custom" });
    assert.equal(digital, 1);
    env.get("dndbeyondDiceRoller")._settings["roll-effects-enabled"] = true;
    await roller.resolveRolls("bonus", rolls, { type: "custom" });
    assert.equal(native, 1);
    assert.equal(digital, 1);
    env.context.document.visibilityState = "visible";
    await roller.resolveRolls("bonus", rolls, { type: "custom" });
    assert.equal(digital, 2);
});
