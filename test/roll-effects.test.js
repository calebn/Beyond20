"use strict";
const effectScripts = require("./helpers/effect-scripts.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadScripts, forceDice } = require("./helpers/load.js");

function toHost(val) {
    return val === undefined ? undefined : JSON.parse(JSON.stringify(val));
}

function withRollEffects(overrides = {}) {
    const settings = { "roll-effects-enabled": true, ...overrides };
    return (key, fallback) => settings[key] ?? fallback;
}

function createEffectsEnv() {
    return loadScripts(
        [
            "src/common/constants.js",
            "src/common/utils.js",
            ...effectScripts,
            "src/common/settings.js",
            "src/dndbeyond/base/utils.js"
        ],
        {
            window: { location: { href: "https://www.dndbeyond.com/characters/123" } },
            document: { body: { id: "" }, dispatchEvent: () => {} },
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            alertify: { set: () => {}, defaults: {}, dialog: () => {} },
            key_modifiers: {},
            chrome: {
                runtime: {
                    getURL: (p) => `chrome-extension://test/${p}`,
                    sendMessage: () => {}
                },
                storage: { local: { get: () => {}, set: () => {} }, sync: { get: () => {} } }
            },
            DigitalDiceManager: { isEnabled: () => false },
            dndbeyondDiceRoller: {
                queryWhisper: async () => 0,
                queryAdvantage: async () => 0,
                handleRollRequest: () => {}
            },
            addEffect: (props, label) => {
                props.effects = props.effects || [];
                if (!props.effects.includes(label)) props.effects.push(label);
            },
            character: null
        }
    );
}

const env = createEffectsEnv();
const RollType = env.get("RollType");
const WhisperType = env.get("WhisperType");
const character_settings = env.get("character_settings");
const getDefaultSettings = env.get("getDefaultSettings");
const getPopupEffectSettingKeys = env.get("getPopupEffectSettingKeys");
const normalizeCustomRollEffects = env.get("normalizeCustomRollEffects");
const resolveD20RollEffects = env.get("resolveD20RollEffects");
const applyResolvedAdvantage = env.get("applyResolvedAdvantage");
const resolveDamageRollEffects = env.get("resolveDamageRollEffects");
const getActiveRollEffectsSummary = env.get("getActiveRollEffectsSummary");
const buildClearActiveEffectsPatch = env.get("buildClearActiveEffectsPatch");
const buildConsumedEffectsPatch = env.get("buildConsumedEffectsPatch");
const applyOptionKeyModifiers = env.get("applyOptionKeyModifiers");
const ROLL_TIMING = env.get("ROLL_TIMING");
const REMIND_MODES = env.get("REMIND_MODES");
const ROLL_EFFECT_REGISTRY = env.get("ROLL_EFFECT_REGISTRY");
const getEffectTimingNote = env.get("getEffectTimingNote");
const partitionD20RollEffects = env.get("partitionD20RollEffects");
const buildPostRollAction = env.get("buildPostRollAction");
const ROLL_EFFECT_PARTY_CLASSES = env.get("ROLL_EFFECT_PARTY_CLASSES");
const CONDITION_ROLL_EFFECTS = env.get("CONDITION_ROLL_EFFECTS");
const normalizePinnedEffects = env.get("normalizePinnedEffects");
const normalizePartyClasses = env.get("normalizePartyClasses");
const getSelfDetectedEffectKeys = env.get("getSelfDetectedEffectKeys");
const getPromotedRollEffects = env.get("getPromotedRollEffects");
const isEffectItemActive = env.get("isEffectItemActive");
const getActiveRollEffectItems = env.get("getActiveRollEffectItems");
const searchRollEffects = env.get("searchRollEffects");
const getRollEffectsPreview = env.get("getRollEffectsPreview");
const getTargetedSheetHints = env.get("getTargetedSheetHints");

test("existing 6 effect keys preserve exact names and defaults in character_settings", () => {
    const defaults = getDefaultSettings(character_settings);
    for (const key of [
        "effects-exhaustion-2024",
        "effects-exhaustion-2014",
        "effects-bless",
        "effects-bane",
        "effects-enlarge",
        "effects-reduce"
    ]) {
        assert.equal(defaults[key], false, `${key} should default to false`);
    }
    assert.equal(defaults["effects-auto-conditions"], false);
    assert.equal(defaults["effects-bardic-inspiration-die"], "1d6");
    assert.equal(defaults["effects-aura-of-protection-bonus"], "+3");
    assert.equal(defaults["effects-cover"], "none");
    assert.deepEqual(toHost(defaults["effects-custom"]), []);
    assert.deepEqual(toHost(defaults["effects-manual-conditions"]), []);
});

test("Advanced roll effects default on in the fork build and still preserve the six original popup options when disabled", () => {
    const options = env.get("options_list");
    assert.equal(getDefaultSettings(options)["roll-effects-enabled"], true);
    assert.equal(options["roll-effects-enabled"].advanced, true);
    assert.deepEqual(toHost(getPopupEffectSettingKeys(false)), [
        "effects-exhaustion-2024", "effects-exhaustion-2014", "effects-bless",
        "effects-bane", "effects-enlarge", "effects-reduce"
    ]);
});

test("switching roll effects preserves Bless, Bane and custom dice without consuming disabled effects", async () => {
    const local = createEffectsEnv();
    const saved = {
        "effects-bless": true, "effects-bane": true, "custom-roll-dice": "+2",
        "effects-auto-conditions": true, "effects-bardic-inspiration": true,
        "effects-custom": [{ id: "extra", name: "Extra", enabled: true, scopes: ["attack", "damage"], bonus: "+5" }]
    };
    const globalSettings = {};
    const patches = [];
    const requests = [];
    const reminders = [];
    local.context.chrome.runtime.sendMessage = req => requests.push(req);
    local.context.showPostRollEffectsReminder = (...args) => reminders.push(args);
    local.context.character = {
        _settings: saved,
        mergeCharacterSettings: patch => {
            patches.push(patch);
            Object.assign(saved, patch);
        },
        type: () => "Character",
        getGlobalSetting: (key, fallback) => globalSettings[key] ?? fallback,
        getSetting: (key, fallback) => saved[key] ?? fallback,
        hasClass: () => false, hasClassFeature: () => false, hasFeat: () => false, hasRacialTrait: () => false,
        getDict: () => ({ type: "Character", name: "Lyra", settings: { ...saved }, conditions: ["Poisoned"], exhaustion: 2 })
    };
    const roll = async (type, args = {}) => {
        await local.get("sendRoll")(local.context.character, type, "1d20", args);
        return requests.pop();
    };
    const attack = () => local.run('buildAttackRoll(character, "item", "Dagger", "", {"Attack Type":"Melee"}, ["1d4"], ["Piercing"], "+5")');
    for (const enabled of [undefined, true, false]) {
        globalSettings["roll-effects-enabled"] = enabled;
        const req = await roll("attack", await attack());
        assert.equal(req.character.settings["custom-roll-dice"].trim(), enabled ? "+2 +1d4 -1d4 +5" : "+2 +1d4 -1d4");
        assert.deepEqual(toHost(req.damages), enabled ? ["1d4", "+5"] : ["1d4"]);
        assert.equal(req.advantage, enabled ? RollType.DISADVANTAGE : RollType.NORMAL);
        assert.equal(saved["custom-roll-dice"], "+2");
        if (!enabled) {
            assert.deepEqual(toHost(req.effects), ["Bless", "Bane"]);
            assert.equal((await roll("death-save")).character.settings["custom-roll-dice"], "+2");
            assert.equal((await roll("saving-throw", { ability: "DEX" })).character.settings["custom-roll-dice"].trim(), "+2 +1d4 -1d4");
        }
        assert.equal(reminders.length, enabled ? 1 : 0);
        reminders.length = 0;
    }
    assert.equal(saved["effects-bardic-inspiration"], true);
    saved["effects-custom"][0].oneShot = true;
    await roll("attack", await attack());
    assert.equal(patches.length, 0);
    assert.equal(saved["effects-custom"][0].enabled, true);
    globalSettings["roll-effects-enabled"] = true;
    await roll("attack", await attack());
    assert.equal(patches.length, 1);
    assert.equal(saved["effects-custom"][0].enabled, false);
    globalSettings["roll-effects-enabled"] = false;
    saved["effects-exhaustion-2024"] = true;
    assert.equal((await roll("initiative")).character.settings["custom-roll-dice"].trim(), "+2 -4");
    saved["effects-exhaustion-2024"] = false;
    saved["effects-exhaustion-2014"] = true;
    assert.equal((await roll("skill", { ability: "DEX" })).advantage, RollType.DISADVANTAGE);
    saved["effects-exhaustion-2014"] = false;
    for (const [key, die, advantage] of [["effects-enlarge", "+1d4", RollType.ADVANTAGE], ["effects-reduce", "-1d4", RollType.DISADVANTAGE]]) {
        saved[key] = true;
        assert.deepEqual(toHost((await attack()).damages), ["1d4", die]);
        assert.equal((await roll("ability", { ability: "STR" })).advantage, advantage);
        saved[key] = false;
    }
});

test("getPopupEffectSettingKeys only references valid non-hidden character_settings keys", () => {
    const keys = getPopupEffectSettingKeys(true);
    assert.ok(keys.includes("effects-bless"));
    assert.ok(keys.includes("effects-bardic-inspiration"));
    assert.ok(keys.includes("effects-auto-conditions"));
    for (const key of keys) {
        assert.ok(character_settings[key], `Missing character_settings entry for ${key}`);
        assert.ok(!character_settings[key].hidden, `${key} should not be hidden`);
    }
});

test("Bless and Bane stack on attacks, saving throws, and death saves", () => {
    const settings = { "effects-bless": true, "effects-bane": true };
    for (const req of [
        { type: "attack", "to-hit": "+5" },
        { type: "spell-attack", "to-hit": "+7" },
        { type: "saving-throw", ability: "CON" },
        { type: "death-save" }
    ]) {
        const res = resolveD20RollEffects(req, settings, {});
        assert.deepEqual(toHost(res.bonusTerms), ["+1d4", "-1d4"]);
        assert.equal(res.rollBonus, "+1d4 -1d4");
        assert.deepEqual(toHost(res.appliedLabels), ["Bless", "Bane"]);
    }

    // Should not apply to skill checks or damage-only attack payloads
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Stealth", ability: "DEX" }, settings, {}).rollBonus, "");
    assert.equal(resolveD20RollEffects({ type: "attack", rollAttack: false, "to-hit": "+5" }, settings, {}).rollBonus, "");
    assert.equal(resolveD20RollEffects({ type: "spell-attack" }, settings, {}).rollBonus, "");
});

test("Exhaustion 2024 and 2014 backward compatibility", () => {
    const s2024 = { "effects-exhaustion-2024": true };
    const atk2024 = resolveD20RollEffects({ type: "attack", "to-hit": "+5" }, s2024, { exhaustion: 2 });
    assert.equal(atk2024.rollBonus, "-4");
    assert.deepEqual(toHost(atk2024.appliedLabels), ["Exhaustion (2)"]);

    const s2014 = { "effects-exhaustion-2014": true };
    const chk2014 = resolveD20RollEffects({ type: "skill", skill: "Athletics", ability: "STR" }, s2014, { exhaustion: 1 });
    assert.equal(chk2014.advantageDelta, "disadvantage");
    assert.deepEqual(toHost(chk2014.appliedLabels), ["Exhaustion (1)"]);

    const atkLvl1 = resolveD20RollEffects({ type: "attack", "to-hit": "+5" }, s2014, { exhaustion: 1 });
    assert.equal(atkLvl1.advantageDelta, "none");
    assert.deepEqual(toHost(atkLvl1.appliedLabels), []);

    const atkLvl3 = resolveD20RollEffects({ type: "attack", "to-hit": "+5" }, s2014, { exhaustion: 3 });
    assert.equal(atkLvl3.advantageDelta, "disadvantage");
    assert.deepEqual(toHost(atkLvl3.appliedLabels), ["Exhaustion (3)"]);
});

test("Enlarge and Reduce apply STR advantage/disadvantage and melee/unarmed/Shadow Blade damage", () => {
    const enlarge = { "effects-enlarge": true };
    assert.equal(resolveD20RollEffects({ type: "ability", ability: "STR" }, enlarge, {}).advantageDelta, "advantage");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "STR" }, enlarge, {}).advantageDelta, "advantage");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "DEX" }, enlarge, {}).advantageDelta, "none");

    const meleeDmg = resolveDamageRollEffects({ name: "Longsword", properties: { "Attack Type": "Melee" } }, enlarge);
    assert.deepEqual(toHost(meleeDmg.damages), [{ formula: "+1d4", type: "Enlarge", label: "Enlarge" }]);
    const shadowDmg = resolveDamageRollEffects({ name: "Shadow Blade", properties: {} }, { "effects-reduce": true });
    assert.deepEqual(toHost(shadowDmg.damages), [{ formula: "-1d4", type: "Reduce", label: "Reduce" }]);
    const bowDmg = resolveDamageRollEffects({ name: "Longbow", properties: { "Attack Type": "Ranged" } }, enlarge);
    assert.deepEqual(toHost(bowDmg.damages), []);
});

test("core and extended effect scoping rules", () => {
    // Guidance: checks and initiative, NOT attacks or saves
    const guidance = { "effects-guidance": true };
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Perception", ability: "WIS" }, guidance).rollBonus, "+1d4");
    assert.equal(resolveD20RollEffects({ type: "initiative" }, guidance).rollBonus, "+1d4");
    assert.equal(resolveD20RollEffects({ type: "attack", "to-hit": "+5" }, guidance).rollBonus, "");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "DEX" }, guidance).rollBonus, "");

    // Aura of Protection: saves ONLY, NOT death-save
    const aura = { "effects-aura-of-protection": true, "effects-aura-of-protection-bonus": "+4" };
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "WIS" }, aura).rollBonus, "+4");
    assert.equal(resolveD20RollEffects({ type: "death-save" }, aura).rollBonus, "");

    // Cover: DEX saves only
    const halfCover = { "effects-cover": "half" };
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "DEX" }, halfCover).rollBonus, "+2");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "CON" }, halfCover).rollBonus, "");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "DEX" }, { "effects-cover": "three-quarters" }).rollBonus, "+5");

    // Pass without Trace: Stealth only
    const pwt = { "effects-pass-without-trace": true };
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Stealth", ability: "DEX" }, pwt).rollBonus, "+10");
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Acrobatics", ability: "DEX" }, pwt).rollBonus, "");

    // Enhance Ability & Hex: chosen ability checks only
    const enhance = { "effects-enhance-ability": true, "effects-enhance-ability-stat": "CHA" };
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Persuasion", ability: "CHA" }, enhance).advantageDelta, "advantage");
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Stealth", ability: "DEX" }, enhance).advantageDelta, "none");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "CHA" }, enhance).advantageDelta, "none");

    const hex = { "effects-hex-check": true, "effects-hex-check-stat": "STR" };
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Athletics", ability: "STR" }, hex).advantageDelta, "disadvantage");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "STR" }, hex).advantageDelta, "none");

    // Synaptic Static: attack, check, CON save only
    const synaptic = { "effects-synaptic-static": true };
    assert.equal(resolveD20RollEffects({ type: "attack", "to-hit": "+6" }, synaptic).rollBonus, "-1d6");
    assert.equal(resolveD20RollEffects({ type: "ability", ability: "INT" }, synaptic).rollBonus, "-1d6");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "CON" }, synaptic).rollBonus, "-1d6");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "WIS" }, synaptic).rollBonus, "");

    // Boldness Elixir stacks with Bless
    const blessAndElixir = { "effects-bless": true, "effects-boldness-elixir": true };
    assert.equal(resolveD20RollEffects({ type: "attack", "to-hit": "+5" }, blessAndElixir).rollBonus, "+1d4 +1d4");

    // Gift of Alacrity: initiative only
    const alacrity = { "effects-gift-of-alacrity": true };
    assert.equal(resolveD20RollEffects({ type: "initiative" }, alacrity).rollBonus, "+1d8");
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Acrobatics", ability: "DEX" }, alacrity).rollBonus, "");

    // Dodge: DEX save only
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "DEX" }, { "effects-dodge": true }).advantageDelta, "advantage");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "STR" }, { "effects-dodge": true }).advantageDelta, "none");

    // Crusader's Mantle: Melee, Ranged, Unarmed Strike weapon attacks; NOT spell attacks
    const mantle = { "effects-crusaders-mantle": true };
    assert.deepEqual(
        toHost(resolveDamageRollEffects({ name: "Longbow", attackSource: "item", properties: { "Attack Type": "Ranged" } }, mantle).damages),
        [{ formula: "+1d4", type: "Radiant", label: "Crusader's Mantle" }]
    );
    assert.deepEqual(
        toHost(resolveDamageRollEffects({ name: "Unarmed Strike", attackSource: "action", properties: { "Attack Type": "Unarmed Strike" } }, mantle).damages),
        [{ formula: "+1d4", type: "Radiant", label: "Crusader's Mantle" }]
    );
    assert.deepEqual(
        toHost(resolveDamageRollEffects({ name: "Fire Bolt", attackSource: "spell", properties: {} }, mantle).damages),
        []
    );
});

test("one-shot consumption respects lock flag and roll scope", () => {
    const unlocked = { "effects-guidance": true, "effects-guidance-lock": false, "effects-bardic-inspiration": true, "effects-bardic-inspiration-die": "1d10" };
    // Rolling an attack does NOT consume Guidance (out of scope), DOES consume Bardic Inspiration
    const atk = resolveD20RollEffects({ type: "attack", "to-hit": "+5" }, unlocked);
    assert.equal(atk.rollBonus, "+1d10");
    assert.deepEqual(toHost(atk.consumedSettings), ["effects-bardic-inspiration"]);

    // Rolling a skill check consumes Guidance when unlocked
    const chk = resolveD20RollEffects({ type: "skill", skill: "Insight", ability: "WIS" }, unlocked);
    assert.deepEqual(toHost(chk.consumedSettings), ["effects-bardic-inspiration", "effects-guidance"]);

    // Locked one-shot effect is NOT consumed
    const locked = { "effects-guidance": true, "effects-guidance-lock": true };
    const chkLocked = resolveD20RollEffects({ type: "ability", ability: "INT" }, locked);
    assert.equal(chkLocked.rollBonus, "+1d4");
    assert.deepEqual(toHost(chkLocked.consumedSettings), []);
});

test("5e Advantage/Disadvantage cancellation honors exact rules, QUERY, and manual override", () => {
    // 1+ Adv + 1+ Disadv in effects -> cancel -> RollType.NORMAL
    const both = resolveD20RollEffects(
        { type: "attack", "to-hit": "+5" },
        { "effects-help": true, "effects-vicious-mockery": true, "effects-auto-conditions": true },
        { conditions: ["Poisoned", "Blinded"] }
    );
    assert.equal(both.advantageDelta, "cancel");
    const reqCancel = { advantage: RollType.ADVANTAGE };
    assert.equal(applyResolvedAdvantage(reqCancel, "cancel"), RollType.NORMAL);

    // Pre-existing OVERRIDE_ADVANTAGE + disadvantage delta -> RollType.NORMAL
    const reqOverride = { advantage: RollType.OVERRIDE_ADVANTAGE };
    assert.equal(applyResolvedAdvantage(reqOverride, "disadvantage"), RollType.NORMAL);

    // Pre-existing DISADVANTAGE + advantage delta -> RollType.NORMAL
    const reqDis = { advantage: RollType.DISADVANTAGE };
    assert.equal(applyResolvedAdvantage(reqDis, "advantage"), RollType.NORMAL);

    // QUERY, DOUBLE, THRICE are preserved
    for (const special of [RollType.QUERY, RollType.DOUBLE, RollType.THRICE]) {
        const reqSpecial = { advantage: special };
        assert.equal(applyResolvedAdvantage(reqSpecial, "advantage"), special);
        assert.equal(applyResolvedAdvantage(reqSpecial, "cancel"), special);
    }

    // Manual override preserves player hotkey choice
    const reqManual = { advantage: RollType.SUPER_ADVANTAGE };
    assert.equal(applyResolvedAdvantage(reqManual, "disadvantage", { manualOverride: true }), RollType.SUPER_ADVANTAGE);
});

test("D&D Beyond conditions auto-apply only when enabled and merge cleanly with manual overrides", () => {
    const state = { conditions: ["Poisoned", "Restrained"] };
    const disabled = resolveD20RollEffects({ type: "attack", "to-hit": "+5" }, { "effects-auto-conditions": false }, state);
    assert.equal(disabled.advantageDelta, "none");

    const enabled = resolveD20RollEffects({ type: "attack", "to-hit": "+5" }, { "effects-auto-conditions": true }, state);
    assert.equal(enabled.advantageDelta, "disadvantage");
    assert.deepEqual(toHost(enabled.disadvantageSources), ["Poisoned", "Restrained"]);

    // Restrained affects DEX save but not CON save
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "DEX" }, { "effects-auto-conditions": true }, state).advantageDelta, "disadvantage");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "CON" }, { "effects-auto-conditions": true }, state).advantageDelta, "none");

    // Manual condition override applies even when auto-conditions is false, and deduplicates with sheet
    const manualAndAuto = resolveD20RollEffects(
        { type: "attack", "to-hit": "+5" },
        { "effects-auto-conditions": true, "effects-manual-conditions": ["Poisoned", "Invisible"] },
        { conditions: ["Poisoned"] }
    );
    assert.deepEqual(toHost(manualAndAuto.disadvantageSources), ["Poisoned"]);
    assert.deepEqual(toHost(manualAndAuto.advantageSources), ["Invisible"]);
    assert.equal(manualAndAuto.advantageDelta, "cancel");
});

test("custom roll effects normalize malformed inputs, filter by scope, and consume one-shots", () => {
    const normalized = normalizeCustomRollEffects([
        null,
        "bad",
        { id: "c1", name: "  <script>Smite</script>  ", enabled: true, bonus: "1d6; alert(1)", advantage: "weird", scopes: ["damage", "bogus"], damageType: "Radiant", oneShot: true },
        { id: "c2", name: "Magic Weapon", enabled: true, bonus: " 1d4 + 1 ", advantage: "advantage", scopes: ["attack", "damage"], ability: "dexterity", damageType: "Force", oneShot: true },
        { id: "c2", name: "Duplicate ID ignored", enabled: true, bonus: "+5", scopes: ["attack"] }
    ]);
    assert.equal(normalized.length, 2);
    assert.equal(normalized[0].bonus, "");
    assert.equal(normalized[0].advantage, "none");
    assert.deepEqual(toHost(normalized[0].scopes), ["damage"]);
    assert.equal(normalized[1].bonus, "+1d4+1");
    assert.equal(normalized[1].ability, "DEX");

    const settings = { "effects-custom": normalized };
    const d20 = resolveD20RollEffects({ type: "attack", "to-hit": "+5", ability: "DEX" }, settings);
    assert.equal(d20.rollBonus, "+1d4+1");
    assert.equal(d20.advantageDelta, "advantage");
    assert.deepEqual(toHost(d20.consumedCustomIds), ["c2"]);

    const dmg = resolveDamageRollEffects({ name: "Rapier", properties: { "Attack Type": "Melee" } }, settings);
    assert.deepEqual(toHost(dmg.damages), [{ formula: "+1d4+1", type: "Force", label: "Magic Weapon" }]);
    assert.deepEqual(toHost(dmg.consumedCustomIds), ["c2"]);

    const patch = buildConsumedEffectsPatch(settings, [], ["c2"]);
    assert.equal(patch["effects-custom"][1].enabled, false);
});

test("buildClearActiveEffectsPatch clears active effects while preserving rule prefs, selectors, and locks", () => {
    const current = {
        "effects-bless": true,
        "effects-bane": true,
        "effects-bardic-inspiration": true,
        "effects-bardic-inspiration-die": "1d10",
        "effects-bardic-inspiration-lock": true,
        "effects-aura-of-protection": true,
        "effects-aura-of-protection-bonus": "+5",
        "effects-cover": "three-quarters",
        "effects-enhance-ability": true,
        "effects-enhance-ability-stat": "DEX",
        "effects-auto-conditions": true,
        "effects-exhaustion-2024": true,
        "effects-exhaustion-2014": false,
        "effects-manual-conditions": ["Poisoned"],
        "effects-custom": [{ id: "c1", name: "Favor", enabled: true, bonus: "+2d4", scopes: ["attack"], oneShot: false }]
    };

    const patch = buildClearActiveEffectsPatch(current);
    assert.equal(patch["effects-bless"], false);
    assert.equal(patch["effects-bane"], false);
    assert.equal(patch["effects-bardic-inspiration"], false);
    assert.equal(patch["effects-cover"], "none");
    assert.deepEqual(toHost(patch["effects-manual-conditions"]), []);
    assert.equal(patch["effects-custom"].length, 1);
    assert.equal(patch["effects-custom"][0].enabled, false);

    // Preserved keys are omitted from patch
    assert.equal(patch["effects-auto-conditions"], undefined);
    assert.equal(patch["effects-exhaustion-2024"], undefined);
    assert.equal(patch["effects-bardic-inspiration-die"], undefined);
    assert.equal(patch["effects-bardic-inspiration-lock"], undefined);
    assert.equal(patch["effects-aura-of-protection-bonus"], undefined);
    assert.equal(patch["effects-enhance-ability-stat"], undefined);
});

test("sendRoll does not consume one-shot effects when queryWhisper or queryAdvantage is cancelled", async () => {
    const localEnv = createEffectsEnv();
    let mergedPatches = [];
    let sentMessages = 0;

    localEnv.context.dndbeyondDiceRoller.queryWhisper = async () => null;
    localEnv.context.chrome.runtime.sendMessage = () => { sentMessages++; };
    localEnv.context.character = {
        type: () => "Character",
        getGlobalSetting: withRollEffects({ "whisper-type": WhisperType.QUERY }),
        getSetting: (k, d) => d,
        mergeCharacterSettings: (patch) => { mergedPatches.push(patch); },
        getDict: () => ({
            name: "Aria",
            type: "Character",
            conditions: [],
            exhaustion: 0,
            settings: {
                "effects-guidance": true,
                "effects-guidance-lock": false
            }
        })
    };

    await localEnv.run(`sendRoll(character, "skill", "1d20+5", { skill: "Stealth", ability: "DEX" })`);
    assert.equal(mergedPatches.length, 0);
    assert.equal(sentMessages, 0);

    // Now resolve whisper and confirm one-shot consumption occurs and dual-scope custom attack+damage applies to both
    localEnv.context.dndbeyondDiceRoller.queryWhisper = async () => WhisperType.NO;
    let lastReq = null;
    localEnv.context.chrome.runtime.sendMessage = (req) => { lastReq = req; };
    const charSettings = {
        "effects-guidance": true,
        "effects-guidance-lock": false,
        "effects-custom": [
            { id: "c1", name: "Combo", enabled: true, bonus: "+1d4", damageType: "Force", scopes: ["attack", "damage"], oneShot: true }
        ]
    };
    localEnv.context.character = {
        _settings: charSettings,
        type: () => "Character",
        hasClass: () => false,
        hasClassFeature: () => false,
        hasFeat: () => false,
        hasRacialTrait: () => false,
        getGlobalSetting: withRollEffects(),
        getSetting: (k, d) => charSettings[k] !== undefined ? charSettings[k] : d,
        mergeCharacterSettings: (patch) => {
            mergedPatches.push(patch);
            Object.assign(charSettings, patch);
        },
        getDict: () => ({
            name: "Aria",
            type: "Character",
            conditions: [],
            exhaustion: 0,
            settings: { ...charSettings }
        })
    };

    await localEnv.run(`
        (async () => {
            const props = await buildAttackRoll(character, "item", "Shortsword", "", { "Attack Type": "Melee" }, ["1d6+3"], ["Piercing"], "+5");
            await sendRoll(character, "attack", "1d6+3", props);
        })()
    `);
    assert.ok(lastReq);
    assert.ok(lastReq.damages.includes("+1d4"));
    assert.ok(lastReq.character.settings["custom-roll-dice"].includes("+1d4"));
    assert.equal(lastReq._pendingConsumedEffects, undefined);
    assert.equal(mergedPatches.length, 1);
    assert.equal(charSettings["effects-custom"][0].enabled, false);
    // Guidance is check-only, so attack roll did not consume it
    assert.equal(charSettings["effects-guidance"], true);
});

test("getActiveRollEffectsSummary builds UI summary badges for buffs, debuffs, conditions, exhaustion, and custom effects", () => {
    const summary = getActiveRollEffectsSummary(
        {
            "effects-bless": true,
            "effects-bardic-inspiration": true,
            "effects-bardic-inspiration-die": "1d8",
            "effects-exhaustion-2024": true,
            "effects-auto-conditions": true,
            "effects-custom": [{ id: "c1", name: "Haste", enabled: true, bonus: "+2", scopes: ["save"], ability: "DEX" }]
        },
        { exhaustion: 2, conditions: ["Poisoned"] }
    );
    assert.deepEqual(
        toHost(summary.map(item => ({ id: item.id, label: item.label, tone: item.tone, quickRoll: Boolean(item.quickRoll) }))),
        [
            { id: "effects-bless", label: "Bless +1d4", tone: "buff", quickRoll: false },
            { id: "effects-bardic-inspiration", label: "Bardic 1d8", tone: "buff", quickRoll: true },
            { id: "effects-exhaustion-2024", label: "Exhaustion 2 (-4)", tone: "debuff", quickRoll: false },
            { id: "condition:Poisoned", label: "Poisoned", tone: "condition", quickRoll: false },
            { id: "custom:c1", label: "Haste +2", tone: "buff", quickRoll: false }
        ]
    );
});

test("buildAttackRoll doubles positive damage effect dice on crits without inverting negative penalties", async () => {
    const localEnv = createEffectsEnv();
    const makeChar = (settings, critRule = 0) => ({
        _settings: settings,
        type: () => "Character",
        hasClass: () => false,
        hasClassFeature: () => false,
        hasFeat: () => false,
        hasRacialTrait: () => false,
        getGlobalSetting: withRollEffects({ "critical-homebrew": critRule }),
        getSetting: (k, d) => (settings[k] !== undefined ? settings[k] : d),
        getDict: () => ({ name: "Talia", type: "Character", settings })
    });

    // Crusader's Mantle + Enlarge + positive custom damage -> all add crit dice
    localEnv.context.character = makeChar({
        "effects-crusaders-mantle": true,
        "effects-enlarge": true,
        "effects-custom": [
            { id: "c-pos", name: "Smite", enabled: true, bonus: "+2d6+3", damageType: "Fire", scopes: ["damage"], oneShot: false },
            { id: "c-mix", name: "Chaos", enabled: true, bonus: "+1d8-1d4", damageType: "Force", scopes: ["damage"], oneShot: false },
            { id: "c-flat", name: "Flat", enabled: true, bonus: "+5", damageType: "Slashing", scopes: ["damage"], oneShot: false }
        ]
    });
    const posProps = await localEnv.run(`
        buildAttackRoll(character, "item", "Longsword", "", { "Attack Type": "Melee" }, ["1d8+4"], ["Slashing"], "+7")
    `);
    assert.deepEqual(toHost(posProps["critical-damages"]), ["1d8", "1d4", "1d4", "2d6", "1d8"]);
    assert.deepEqual(toHost(posProps["critical-damage-types"]), ["Slashing", "Enlarge", "Radiant", "Fire", "Force"]);

    // Reduce (-1d4) and negative custom damage (-2d6) must NOT add crit damage
    localEnv.context.character = makeChar({
        "effects-reduce": true,
        "effects-custom": [
            { id: "c-neg", name: "Curse", enabled: true, bonus: "-2d6", damageType: "Necrotic", scopes: ["damage"], oneShot: false }
        ]
    });
    const negProps = await localEnv.run(`
        buildAttackRoll(character, "item", "Longsword", "", { "Attack Type": "Melee" }, ["1d8+4"], ["Slashing"], "+7")
    `);
    assert.deepEqual(toHost(negProps.damages), ["1d8+4", "-1d4", "-2d6"]);
    assert.deepEqual(toHost(negProps["critical-damages"]), ["1d8"]);
    assert.deepEqual(toHost(negProps["critical-damage-types"]), ["Slashing"]);

    // HOMEBREW_MAX (rule 1) maximizes positive damage effect crit dice
    const CriticalRules = localEnv.get("CriticalRules");
    localEnv.context.character = makeChar({ "effects-crusaders-mantle": true }, CriticalRules.HOMEBREW_MAX);
    const maxProps = await localEnv.run(`
        buildAttackRoll(character, "item", "Longbow", "", { "Attack Type": "Ranged" }, ["1d8+3"], ["Piercing"], "+6")
    `);
    assert.deepEqual(toHost(maxProps["critical-damages"]), ["8", "4"]);
    assert.deepEqual(toHost(maxProps["critical-damage-types"]), ["Piercing", "Radiant"]);
});

test("mergeCharacterSettings handles null _settings and Wild Shape consumes one-shot effects via _parent_character", async () => {
    // 1. Character.prototype.mergeCharacterSettings when _settings === null
    let mergedStoragePatch = null;
    let barUpdatedFor = null;
    const charEnv = loadScripts(
        [
            "src/common/constants.js",
            "src/common/utils.js",
            ...effectScripts,
            "src/common/settings.js",
            "src/dndbeyond/base/base.js",
            "src/dndbeyond/base/character.js"
        ],
        {
            window: {
                location: { href: "https://www.dndbeyond.com/characters/42" },
                document: { body: { id: "" } }
            },
            document: { body: { id: "" }, dispatchEvent: () => {} },
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            alertify: { set: () => {}, defaults: {}, dialog: () => {} },
            key_modifiers: {},
            chrome: {
                runtime: {
                    getURL: (p) => `chrome-extension://test/${p}`,
                    sendMessage: () => {}
                },
                storage: {
                    local: {
                        get: (defaults, cb) => cb && cb(defaults),
                        set: (data, cb) => { mergedStoragePatch = data; if (cb) cb(); }
                    },
                    sync: { get: (defaults, cb) => cb && cb(defaults) }
                }
            },
            dndbeyondDiceRoller: { setSettings: () => {} },
            updateRollTypeButtonClasses: () => {},
            updateRollEffectsBar: (c) => { barUpdatedFor = c; },
            initializeAlertify: () => {},
            $: () => ({ length: 0, text: () => "" })
        }
    );
    const Character = charEnv.get("Character");
    const c = Object.create(Character.prototype);
    c._id = "42";
    c._settings = null;
    await new Promise((resolve) => {
        assert.doesNotThrow(() => c.mergeCharacterSettings({ "effects-bless": true }, resolve));
    });
    assert.equal(c._settings["effects-bless"], true);
    assert.equal(barUpdatedFor, c);
    assert.ok(mergedStoragePatch);

    // 2. Wild Shape (no mergeCharacterSettings on creature, owned by _parent_character)
    const wsEnv = createEffectsEnv();
    let lastReq = null;
    let parentPatches = [];
    const parentSettings = {
        "effects-guidance": true,
        "effects-guidance-lock": false
    };
    const parentChar = {
        _settings: parentSettings,
        mergeCharacterSettings: (patch, cb) => {
            parentPatches.push(patch);
            Object.assign(parentSettings, patch);
            if (cb) cb(parentSettings);
        },
        getDict: () => ({ name: "Druid", type: "Character", settings: { ...parentSettings } })
    };
    wsEnv.context.chrome.runtime.sendMessage = (req) => { lastReq = req; };
    wsEnv.context.character = {
        _settings: null,
        _parent_character: parentChar,
        type: () => "Creature",
        getGlobalSetting: withRollEffects(),
        getDict: () => ({
            name: "Brown Bear",
            type: "Creature",
            creatureType: "Wild Shape",
            conditions: [],
            exhaustion: 0,
            settings: parentChar.getDict().settings
        })
    };

    await wsEnv.run(`sendRoll(character, "skill", "1d20+3", { skill: "Perception", ability: "WIS" })`);
    assert.ok(lastReq);
    assert.ok(lastReq.character.settings["custom-roll-dice"].includes("+1d4"));
    assert.equal(parentPatches.length, 1);
    assert.equal(parentSettings["effects-guidance"], false);
});

test("Initiative is treated as a DEX ability check for all 5e ability-check effects", () => {
    // Enhance Ability (DEX) -> advantage; Enhance Ability (STR) -> none
    assert.equal(
        resolveD20RollEffects({ type: "initiative" }, { "effects-enhance-ability": true, "effects-enhance-ability-stat": "DEX" }).advantageDelta,
        "advantage"
    );
    assert.equal(
        resolveD20RollEffects({ type: "initiative" }, { "effects-enhance-ability": true, "effects-enhance-ability-stat": "STR" }).advantageDelta,
        "none"
    );

    // Hex (DEX) -> disadvantage; Hex (WIS) -> none
    assert.equal(
        resolveD20RollEffects({ type: "initiative" }, { "effects-hex-check": true, "effects-hex-check-stat": "DEX" }).advantageDelta,
        "disadvantage"
    );
    assert.equal(
        resolveD20RollEffects({ type: "initiative" }, { "effects-hex-check": true, "effects-hex-check-stat": "WIS" }).advantageDelta,
        "none"
    );

    // Poisoned & Frightened -> disadvantage on Initiative
    assert.equal(
        resolveD20RollEffects({ type: "initiative" }, { "effects-auto-conditions": true }, { conditions: ["Poisoned"] }).advantageDelta,
        "disadvantage"
    );
    assert.equal(
        resolveD20RollEffects({ type: "initiative" }, { "effects-manual-conditions": ["Frightened"] }, {}).advantageDelta,
        "disadvantage"
    );

    // Help -> advantage and consumes on Initiative
    const helpInit = resolveD20RollEffects({ type: "initiative" }, { "effects-help": true });
    assert.equal(helpInit.advantageDelta, "advantage");
    assert.deepEqual(toHost(helpInit.consumedSettings), ["effects-help"]);

    // Emboldening Bond -> +1d4 and consumes on Initiative
    const bondInit = resolveD20RollEffects({ type: "initiative" }, { "effects-emboldening-bond": true });
    assert.equal(bondInit.rollBonus, "+1d4");
    assert.deepEqual(toHost(bondInit.consumedSettings), ["effects-emboldening-bond"]);

    // Synaptic Static -> -1d6 on Initiative
    const synapticInit = resolveD20RollEffects({ type: "initiative" }, { "effects-synaptic-static": true });
    assert.equal(synapticInit.rollBonus, "-1d6");
});

test("temporary option-effects-* key_modifiers apply to d20 and damage rolls without consuming stored one-shots", async () => {
    // Unit check on applyOptionKeyModifiers
    const overlaid = applyOptionKeyModifiers(
        { "effects-bless": false, "effects-bane": true, "effects-cover": "half", "effects-custom": [] },
        { "option-effects-bless": true, "option-effects-bane": true, "option-effects-enlarge": true, "option-effects-cover": true, "option-effects-custom": true }
    );
    assert.equal(overlaid["effects-bless"], true);
    assert.equal(overlaid["effects-bane"], false);
    assert.equal(overlaid["effects-enlarge"], true);
    assert.equal(overlaid["effects-cover"], "half");
    assert.deepEqual(toHost(overlaid["effects-custom"]), []);

    // Integration: holding option-effects-guidance when stored setting is false applies +1d4 without consuming
    const localEnv = createEffectsEnv();
    let lastReq = null;
    let mergedPatches = [];
    const charSettings = {
        "effects-guidance": false,
        "effects-guidance-lock": false,
        "effects-enlarge": false
    };
    localEnv.context.chrome.runtime.sendMessage = (req) => { lastReq = req; };
    localEnv.context.character = {
        _settings: charSettings,
        type: () => "Character",
        hasClass: () => false,
        hasClassFeature: () => false,
        hasFeat: () => false,
        hasRacialTrait: () => false,
        getGlobalSetting: withRollEffects(),
        getSetting: (k, d) => (charSettings[k] !== undefined ? charSettings[k] : d),
        mergeCharacterSettings: (patch) => {
            mergedPatches.push(patch);
            Object.assign(charSettings, patch);
        },
        getDict: () => ({ name: "Kael", type: "Character", conditions: [], exhaustion: 0, settings: { ...charSettings } })
    };

    localEnv.context.key_modifiers["option-effects-guidance"] = true;
    await localEnv.run(`sendRoll(character, "skill", "1d20+2", { skill: "Stealth", ability: "DEX" })`);
    assert.ok(lastReq.character.settings["custom-roll-dice"].includes("+1d4"));
    assert.ok(lastReq.effects.includes("Guidance"));
    assert.equal(mergedPatches.length, 0);
    assert.equal(charSettings["effects-guidance"], false);

    // Holding option-effects-guidance when stored setting is true suppresses it and does NOT consume it
    charSettings["effects-guidance"] = true;
    lastReq = null;
    await localEnv.run(`sendRoll(character, "skill", "1d20+2", { skill: "Stealth", ability: "DEX" })`);
    assert.equal(lastReq.character.settings["custom-roll-dice"], undefined);
    assert.equal(mergedPatches.length, 0);
    assert.equal(charSettings["effects-guidance"], true);

    // Holding option-effects-enlarge in buildAttackRoll adds Enlarge damage and crit dice
    delete localEnv.context.key_modifiers["option-effects-guidance"];
    localEnv.context.key_modifiers["option-effects-enlarge"] = true;
    const props = await localEnv.run(`
        buildAttackRoll(character, "item", "Greatsword", "", { "Attack Type": "Melee" }, ["2d6+4"], ["Slashing"], "+7")
    `);
    assert.deepEqual(toHost(props.damages), ["2d6+4", "+1d4"]);
    assert.deepEqual(toHost(props["critical-damages"]), ["2d6", "1d4"]);
    assert.deepEqual(toHost(props["critical-damage-types"]), ["Slashing", "Enlarge"]);
});

test("5e timing metadata covers every built-in effect, 2014/2024 Bardic Inspiration notes, and 4 new after-roll presets", () => {
    const validTimings = new Set([ROLL_TIMING.ALWAYS, ROLL_TIMING.BEFORE, ROLL_TIMING.EITHER, ROLL_TIMING.AFTER]);
    for (const [key, entry] of Object.entries(ROLL_EFFECT_REGISTRY)) {
        assert.ok(validTimings.has(entry.timing), `${key} must have a valid timing enum`);
    }

    assert.equal(ROLL_EFFECT_REGISTRY["effects-help"].timing, ROLL_TIMING.BEFORE);
    assert.equal(ROLL_EFFECT_REGISTRY["effects-guidance"].timing, ROLL_TIMING.EITHER);
    assert.equal(ROLL_EFFECT_REGISTRY["effects-resistance"].timing, ROLL_TIMING.EITHER);
    assert.equal(ROLL_EFFECT_REGISTRY["effects-emboldening-bond"].timing, ROLL_TIMING.EITHER);
    assert.equal(ROLL_EFFECT_REGISTRY["effects-bardic-inspiration"].timing, ROLL_TIMING.AFTER);
    assert.equal(ROLL_EFFECT_REGISTRY["effects-mind-sliver"].timing, ROLL_TIMING.ALWAYS);
    assert.equal(ROLL_EFFECT_REGISTRY["effects-vicious-mockery"].timing, ROLL_TIMING.ALWAYS);

    // 2014 vs 2024 timing notes
    const bardic = ROLL_EFFECT_REGISTRY["effects-bardic-inspiration"];
    assert.equal(getEffectTimingNote(bardic, 2014), "After roll, before DM declares outcome (2014)");
    assert.equal(getEffectTimingNote(bardic, 2024), "After failing a D20 Test (2024)");

    // Defaults for new settings
    const defaults = getDefaultSettings(character_settings);
    assert.equal(defaults["effects-remind-mode"], REMIND_MODES.PROMPT);
    assert.equal(defaults["effects-flash-of-genius"], false);
    assert.equal(defaults["effects-flash-of-genius-bonus"], "+4");
    assert.equal(defaults["effects-favored-by-the-gods"], false);
    assert.equal(defaults["effects-dark-ones-own-luck"], false);
    assert.equal(defaults["effects-bend-luck"], false);
    assert.equal(defaults["effects-bend-luck-sign"], "+1d4");

    // Flash of Genius: check, save, initiative; configurable +1..+5; NOT attack
    const fog = { "effects-flash-of-genius": true, "effects-flash-of-genius-bonus": "+5" };
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Arcana", ability: "INT" }, fog).rollBonus, "+5");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "DEX" }, fog).rollBonus, "+5");
    assert.equal(resolveD20RollEffects({ type: "initiative" }, fog).rollBonus, "+5");
    assert.equal(resolveD20RollEffects({ type: "attack", "to-hit": "+5" }, fog).rollBonus, "");

    // Favored by the Gods: attack, save, death-save; +2d4; NOT check
    const favored = { "effects-favored-by-the-gods": true };
    assert.equal(resolveD20RollEffects({ type: "attack", "to-hit": "+6" }, favored).rollBonus, "+2d4");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "CON" }, favored).rollBonus, "+2d4");
    assert.equal(resolveD20RollEffects({ type: "death-save" }, favored).rollBonus, "+2d4");
    assert.equal(resolveD20RollEffects({ type: "skill", skill: "Stealth", ability: "DEX" }, favored).rollBonus, "");

    // Dark One's Own Luck: check, save, initiative; +1d10; NOT attack
    const darkLuck = { "effects-dark-ones-own-luck": true };
    assert.equal(resolveD20RollEffects({ type: "ability", ability: "STR" }, darkLuck).rollBonus, "+1d10");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "WIS" }, darkLuck).rollBonus, "+1d10");
    assert.equal(resolveD20RollEffects({ type: "initiative" }, darkLuck).rollBonus, "+1d10");
    assert.equal(resolveD20RollEffects({ type: "attack", "to-hit": "+6" }, darkLuck).rollBonus, "");

    // Bend Luck: all d20 scopes, +1d4 default and -1d4 option
    assert.equal(resolveD20RollEffects({ type: "attack", "to-hit": "+6" }, { "effects-bend-luck": true }).rollBonus, "+1d4");
    assert.equal(resolveD20RollEffects({ type: "saving-throw", ability: "WIS" }, { "effects-bend-luck": true, "effects-bend-luck-sign": "-1d4" }).rollBonus, "-1d4");
    assert.equal(resolveD20RollEffects({ type: "death-save" }, { "effects-bend-luck": true, "effects-bend-luck-sign": "-1d4" }).rollBonus, "-1d4");
});

test("partitionD20RollEffects routes effects across prompt, after-only, auto, locks, mandatory debuffs, and held hotkeys", () => {
    const req = { type: "skill", skill: "Perception", ability: "WIS" };
    const baseSettings = {
        "effects-bless": true,
        "effects-help": true,
        "effects-guidance": true,
        "effects-bardic-inspiration": true,
        "effects-bardic-inspiration-die": "1d8",
        "effects-flash-of-genius": true,
        "effects-flash-of-genius-bonus": "+4",
        "effects-custom": [
            { id: "c-after-adv", name: "Lucky Reroll", enabled: true, bonus: "", advantage: "advantage", scopes: ["check"], oneShot: true, timing: "after" }
        ]
    };

    // 1. "prompt" mode (default)
    const pPrompt = partitionD20RollEffects(req, { ...baseSettings, "effects-remind-mode": "prompt" }, baseSettings, { version: 2024 });
    assert.equal(pPrompt.remindMode, "prompt");
    assert.deepEqual(toHost(pPrompt.beforePrompt.map(i => ({ id: i.id, defaultChecked: i.defaultChecked, canDecideAfter: i.canDecideAfter }))), [
        { id: "effects-help", defaultChecked: true, canDecideAfter: false },
        { id: "effects-guidance", defaultChecked: false, canDecideAfter: true }
    ]);
    assert.deepEqual(toHost(pPrompt.afterReminder.map(i => i.id)), [
        "effects-bardic-inspiration",
        "effects-flash-of-genius",
        "c-after-adv"
    ]);
    assert.equal(pPrompt.afterReminder[0].timingNote, "After failing a D20 Test (2024)");

    // 2. "after-only" mode
    const pAfterOnly = partitionD20RollEffects(req, { ...baseSettings, "effects-remind-mode": "after-only" }, baseSettings);
    assert.equal(pAfterOnly.beforePrompt.length, 0);
    assert.ok(pAfterOnly.automatic.some(item => item.key === "effects-help"));
    assert.deepEqual(toHost(pAfterOnly.afterReminder.map(i => i.id)), [
        "effects-bardic-inspiration",
        "effects-guidance",
        "effects-flash-of-genius",
        "c-after-adv"
    ]);

    // 3. "auto" mode
    const pAuto = partitionD20RollEffects(req, { ...baseSettings, "effects-remind-mode": "auto" }, baseSettings);
    assert.equal(pAuto.beforePrompt.length, 0);
    assert.equal(pAuto.afterReminder.length, 0);
    assert.ok(pAuto.automatic.some(item => item.key === "effects-help"));
    assert.ok(pAuto.automatic.some(item => item.key === "effects-guidance"));
    assert.ok(pAuto.automatic.some(item => item.key === "effects-bardic-inspiration"));

    // 4. Locked effects and mandatory enemy debuffs (Mind Sliver, Vicious Mockery) always auto
    const lockedAndDebuffs = {
        "effects-remind-mode": "prompt",
        "effects-bardic-inspiration": true,
        "effects-bardic-inspiration-lock": true,
        "effects-mind-sliver": true,
        "effects-vicious-mockery": true
    };
    const savePartition = partitionD20RollEffects({ type: "saving-throw", ability: "CON" }, lockedAndDebuffs, lockedAndDebuffs);
    assert.equal(savePartition.beforePrompt.length, 0);
    assert.equal(savePartition.afterReminder.length, 0);
    assert.ok(savePartition.automatic.some(item => item.key === "effects-bardic-inspiration"));
    assert.ok(savePartition.automatic.some(item => item.key === "effects-mind-sliver"));

    const atkPartition = partitionD20RollEffects({ type: "attack", "to-hit": "+5" }, lockedAndDebuffs, lockedAndDebuffs);
    assert.equal(atkPartition.beforePrompt.length, 0);
    assert.equal(atkPartition.afterReminder.length, 0);
    assert.ok(atkPartition.automatic.some(item => item.key === "effects-vicious-mockery"));

    // 5. Temporarily held option-effects-* hotkey auto-applies without prompting
    const rawNoHelp = { "effects-help": false, "effects-remind-mode": "prompt" };
    const effectiveWithHotkey = applyOptionKeyModifiers(rawNoHelp, { "option-effects-help": true });
    const pHotkey = partitionD20RollEffects(req, effectiveWithHotkey, rawNoHelp);
    assert.equal(pHotkey.beforePrompt.length, 0);
    assert.ok(pHotkey.automatic.some(item => item.key === "effects-help"));

    // 6. buildPostRollAction builds standalone formulas, button labels, and single-item patches
    const bardAction = buildPostRollAction(pPrompt.afterReminder[0], { rollLabel: "Perception", rawSettings: baseSettings });
    assert.equal(bardAction.formula, "1d8");
    assert.equal(bardAction.buttonLabel, "Roll +1d8");
    assert.equal(bardAction.consumedPatch["effects-bardic-inspiration"], false);

    const fogAction = buildPostRollAction(pPrompt.afterReminder[1], { rollLabel: "Perception", rawSettings: baseSettings });
    assert.equal(fogAction.formula, "4");
    assert.equal(fogAction.buttonLabel, "Apply +4");
    assert.equal(fogAction.consumedPatch["effects-flash-of-genius"], false);

    const rerollAction = buildPostRollAction(pPrompt.afterReminder[2], { rollLabel: "Perception", rerollFormula: "1d20+6", rawSettings: baseSettings });
    assert.equal(rerollAction.formula, "1d20+6");
    assert.equal(rerollAction.buttonLabel, "Reroll");
    assert.equal(rerollAction.consumedPatch["effects-custom"][0].enabled, false);
});

test("sendRoll integrates pre-roll prompt, post-roll reminder toast, and Remind Me modes end-to-end", async () => {
    const makeLocal = (charSettings) => {
        const localEnv = createEffectsEnv();
        const sentMessages = [];
        const toastCalls = [];
        const promptCalls = [];
        let promptResult = { selectedIds: new Set() };
        localEnv.context.chrome.runtime.sendMessage = (req) => sentMessages.push(req);
        localEnv.context.promptPreRollEffects = async (rollLabel, items) => {
            promptCalls.push({ rollLabel, items });
            return typeof promptResult === "function" ? promptResult(rollLabel, items) : promptResult;
        };
        localEnv.context.showPostRollEffectsReminder = (character, owner, rollContext, items) => {
            toastCalls.push({ character, owner, rollContext, items });
        };
        localEnv.context.character = {
            _settings: charSettings,
            type: () => "Character",
            getGlobalSetting: withRollEffects(),
            getSetting: (k, d) => (charSettings[k] !== undefined ? charSettings[k] : d),
            mergeCharacterSettings: (patch) => Object.assign(charSettings, patch),
            getDict: () => ({
                name: "Lyra",
                type: "Character",
                conditions: [],
                exhaustion: 0,
                version: 2014,
                settings: { ...charSettings }
            })
        };
        return {
            localEnv,
            sentMessages,
            toastCalls,
            promptCalls,
            setPromptResult: (fnOrVal) => { promptResult = fnOrVal; }
        };
    };

    {
        const settings = { "effects-help": true, "effects-remind-mode": "auto" };
        const h = makeLocal(settings);
        h.localEnv.context.character.getGlobalSetting = withRollEffects({ "use-digital-dice": true });
        h.localEnv.context.DigitalDiceManager.isEnabled = () => true;
        h.localEnv.context.dndbeyondDiceRoller.handleRollRequest = async () => { throw Error("digital roll failed"); };
        await assert.rejects(h.localEnv.run(`sendRoll(character, "skill", "1d20+3", { skill: "Stealth", ability: "DEX" })`), /digital roll failed/);
        assert.equal(settings["effects-help"], true, "Help should remain available after a rejected roll");
    }

    {
        const settings = { "effects-help": true, "effects-remind-mode": "auto" };
        const h = makeLocal(settings);
        h.localEnv.context.character.getGlobalSetting = withRollEffects({ "use-digital-dice": true });
        h.localEnv.context.DigitalDiceManager.isEnabled = () => true;
        let finish, rolls = 0;
        h.localEnv.context.dndbeyondDiceRoller.handleRollRequest = () => {
            rolls++;
            return new Promise(resolve => { finish = resolve; });
        };
        const roll = () => h.localEnv.run('sendRoll(character, "skill", "1d20+3", { skill: "Stealth", ability: "DEX" })');
        const first = roll();
        await roll();
        assert.equal(rolls, 1);
        assert.equal(settings["effects-help"], true);
        finish();
        await first;
        assert.equal(settings["effects-help"], false);
    }

    {
        const settings = { "effects-bardic-inspiration": true };
        const h = makeLocal(settings);
        h.localEnv.context.character.getGlobalSetting = withRollEffects({ "use-digital-dice": true });
        h.localEnv.context.DigitalDiceManager.isEnabled = () => true;
        const roller = h.localEnv.context.dndbeyondDiceRoller;
        const roll = () => h.localEnv.run('sendRoll(character, "custom", "1d6", { _pendingConsumedEffects: { settings: ["effects-bardic-inspiration"] } })');
        roller.handleRollRequest = async () => { throw Error("bonus failed"); };
        await assert.rejects(roll(), /bonus failed/);
        assert.equal(settings["effects-bardic-inspiration"], true);
        roller.handleRollRequest = async () => {};
        await roll();
        assert.equal(settings["effects-bardic-inspiration"], false);
    }

    for (const [base, effects, total] of [
        ["+1", { "effects-bless": true, "effects-cover": "half", "effects-dodge": true }, 19],
        ["+6", { "effects-bane": true }, 16]
    ]) {
        const h = makeLocal({ ...effects, "effects-aura-of-protection": true, "effects-aura-of-protection-bonus": "+3" });
        for (let i = 0; i < 2; i++) {
            await h.localEnv.run(`sendRoll(character, "saving-throw", "1d20${base}", {ability:"DEX", modifier:"${base}", name:"Dexterity"})`);
            const request = h.sentMessages[i];
            assert.equal(request.modifier, base);
            const dice = loadScripts(["src/common/dice.js"]);
            forceDice(dice, [10, 3]);
            const Roll = dice.get("DNDBRoll");
            const roll = new Roll("1d20" + request.modifier + " " + request.character.settings["custom-roll-dice"]);
            await roll.roll();
            assert.equal(roll.total, total);
            assert.equal(dice.context.__forced_index, 2);
        }
    }

    {
        const h = makeLocal({ "effects-bardic-inspiration": true });
        h.localEnv.context.character.getGlobalSetting = withRollEffects({ "use-digital-dice": true });
        h.localEnv.context.DigitalDiceManager.isEnabled = () => true;
        let finishRoll;
        h.localEnv.context.dndbeyondDiceRoller.handleRollRequest = () => new Promise(resolve => { finishRoll = resolve; });
        const pending = h.localEnv.run(`sendRoll(character, "skill", "1d20+4", { skill: "Stealth", ability: "DEX" })`);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(h.toastCalls.length, 0);
        finishRoll();
        await pending;
        assert.equal(h.toastCalls.length, 1);
        assert.equal(h.toastCalls[0].rollContext.characterName, "Lyra");
    }

    {
        const h = makeLocal({ "effects-bardic-inspiration": true });
        await h.localEnv.run(`sendRoll(character, "skill", "1d20+4", { skill: "Stealth", ability: "DEX", whisper: WhisperType.HIDE_NAMES })`);
        assert.equal(h.toastCalls[0].rollContext.characterName, "");
        assert.equal(h.toastCalls[0].rollContext.whisper, WhisperType.HIDE_NAMES);
    }

    for (const mode of [WhisperType.YES, WhisperType.HIDE_NAMES]) {
        const h = makeLocal({ "effects-bardic-inspiration": true });
        h.localEnv.context.key_modifiers.whisper = true;
        await h.localEnv.run(`sendRoll(character, "skill", "1d20+4", { skill: "Stealth", ability: "DEX" })`);
        assert.equal(h.toastCalls[0].rollContext.whisper, WhisperType.YES);
        h.localEnv.context.key_modifiers.whisper = false;
        h.localEnv.context.key_modifiers.dont_whisper = true;
        await h.localEnv.run(`sendRoll(character, "custom", "1d6", { _reminderWhisper: ${mode} })`);
        const followUp = h.sentMessages.at(-1);
        assert.equal(followUp.whisper, mode);
        assert.ok(!("_reminderWhisper" in followUp));
    }

    // A. Accepting Help applies Advantage & consumes it; skipping Guidance sends clean roll AND passes Guidance + Bardic to post-roll toast unconsumed
    {
        const s = {
            "effects-remind-mode": "prompt",
            "effects-help": true,
            "effects-guidance": true,
            "effects-bardic-inspiration": true,
            "effects-bardic-inspiration-die": "1d8"
        };
        const h = makeLocal(s);
        h.setPromptResult((_label, items) => {
            // Help defaultChecked=true, Guidance defaultChecked=false; simulate accepting only Help
            assert.equal(items.find(i => i.id === "effects-help").defaultChecked, true);
            assert.equal(items.find(i => i.id === "effects-guidance").defaultChecked, false);
            return { selectedIds: new Set(["effects-help"]) };
        });

        await h.localEnv.run(`sendRoll(character, "skill", "1d20+4", { skill: "Stealth", ability: "DEX" })`);
        assert.equal(h.promptCalls.length, 1);
        assert.equal(h.sentMessages.length, 1);
        assert.equal(h.sentMessages[0].advantage, RollType.ADVANTAGE);
        assert.equal(h.sentMessages[0].character.settings["custom-roll-dice"], undefined);
        assert.equal(s["effects-help"], false); // consumed
        assert.equal(s["effects-guidance"], true); // NOT consumed yet
        assert.equal(s["effects-bardic-inspiration"], true); // NOT consumed yet
        assert.equal(h.toastCalls.length, 1);
        assert.deepEqual(toHost(h.toastCalls[0].items.map(i => i.id)), ["effects-bardic-inspiration", "effects-guidance"]);
    }

    // B. Declining Help leaves it unconsumed and does not grant advantage
    {
        const s = { "effects-remind-mode": "prompt", "effects-help": true };
        const h = makeLocal(s);
        h.setPromptResult({ selectedIds: new Set() });
        await h.localEnv.run(`sendRoll(character, "skill", "1d20+4", { skill: "Perception", ability: "WIS" })`);
        assert.equal(h.sentMessages.length, 1);
        assert.equal(h.sentMessages[0].advantage, RollType.NORMAL);
        assert.equal(s["effects-help"], true);
        assert.equal(h.toastCalls.length, 0);
    }

    // C. Cancelling pre-roll prompt aborts roll with zero consumption and zero toast
    {
        const s = { "effects-remind-mode": "prompt", "effects-help": true, "effects-mind-sliver": true, "effects-bardic-inspiration": true };
        const h = makeLocal(s);
        h.setPromptResult(null);
        await h.localEnv.run(`sendRoll(character, "skill", "1d20+4", { skill: "Perception", ability: "WIS" })`);
        assert.equal(h.sentMessages.length, 0);
        assert.equal(h.toastCalls.length, 0);
        assert.equal(s["effects-help"], true);
        assert.equal(s["effects-bardic-inspiration"], true);
    }

    // D. "auto" mode bakes everything straight into roll with zero prompts or toasts
    {
        const s = {
            "effects-remind-mode": "auto",
            "effects-help": true,
            "effects-guidance": true,
            "effects-bardic-inspiration": true,
            "effects-bardic-inspiration-die": "1d8"
        };
        const h = makeLocal(s);
        await h.localEnv.run(`sendRoll(character, "skill", "1d20+4", { skill: "Perception", ability: "WIS" })`);
        assert.equal(h.promptCalls.length, 0);
        assert.equal(h.toastCalls.length, 0);
        assert.equal(h.sentMessages.length, 1);
        assert.equal(h.sentMessages[0].advantage, RollType.ADVANTAGE);
        assert.equal(h.sentMessages[0].character.settings["custom-roll-dice"], "+1d8 +1d4");
        assert.equal(s["effects-help"], false);
        assert.equal(s["effects-guidance"], false);
        assert.equal(s["effects-bardic-inspiration"], false);
    }

    // E. "after-only" mode auto-applies Help (before) and sends Guidance + Bardic to post-roll toast with zero pre-roll modal
    {
        const s = {
            "effects-remind-mode": "after-only",
            "effects-help": true,
            "effects-guidance": true,
            "effects-bardic-inspiration": true,
            "effects-bardic-inspiration-die": "1d8"
        };
        const h = makeLocal(s);
        await h.localEnv.run(`sendRoll(character, "skill", "1d20+4", { skill: "Perception", ability: "WIS" })`);
        assert.equal(h.promptCalls.length, 0);
        assert.equal(h.sentMessages.length, 1);
        assert.equal(h.sentMessages[0].advantage, RollType.ADVANTAGE);
        assert.equal(h.sentMessages[0].character.settings["custom-roll-dice"], undefined);
        assert.equal(s["effects-help"], false);
        assert.equal(s["effects-guidance"], true);
        assert.equal(s["effects-bardic-inspiration"], true);
        assert.equal(h.toastCalls.length, 1);
        assert.deepEqual(toHost(h.toastCalls[0].items.map(i => i.id)), ["effects-bardic-inspiration", "effects-guidance"]);
    }

    // F. Cancelling queryWhisper suppresses post-roll toast and consumes nothing
    {
        const s = { "effects-remind-mode": "prompt", "effects-bardic-inspiration": true };
        const h = makeLocal(s);
        h.localEnv.context.character.getGlobalSetting = withRollEffects({ "whisper-type": WhisperType.QUERY });
        h.localEnv.context.dndbeyondDiceRoller.queryWhisper = async () => null;
        await h.localEnv.run(`sendRoll(character, "skill", "1d20+4", { skill: "Perception", ability: "WIS" })`);
        assert.equal(h.sentMessages.length, 0);
        assert.equal(h.toastCalls.length, 0);
        assert.equal(s["effects-bardic-inspiration"], true);
    }
});

test("sendRoll reconstructs full rerollFormula across all d20 roll types including d20 modifiers, intuition dice, and active custom-roll-dice", async () => {
    const runCase = async ({ rollType, fallback, args, charSettings, exhaustion = 0 }) => {
        const localEnv = createEffectsEnv();
        const toastCalls = [];
        localEnv.context.chrome.runtime.sendMessage = () => {};
        localEnv.context.showPostRollEffectsReminder = (character, owner, rollContext, items) => {
            toastCalls.push({ character, owner, rollContext, items });
        };
        localEnv.context.character = {
            _settings: charSettings,
            type: () => "Character",
            getGlobalSetting: withRollEffects(),
            getSetting: (k, d) => (charSettings[k] !== undefined ? charSettings[k] : d),
            mergeCharacterSettings: (patch) => Object.assign(charSettings, patch),
            getDict: () => ({
                name: "Lyra",
                type: "Character",
                conditions: [],
                exhaustion,
                version: 2014,
                settings: { ...charSettings }
            })
        };
        localEnv.context._testArgs = args;
        localEnv.context._testType = rollType;
        localEnv.context._testFallback = fallback;
        await localEnv.run(`sendRoll(character, _testType, _testFallback, _testArgs)`);
        assert.equal(toastCalls.length, 1, `Expected post-roll toast for ${rollType}`);
        return toastCalls[0].rollContext.rerollFormula;
    };

    // 1. Skill check: Reliable Talent (1d20min10) + Mark of Shadow (+7+1d4) + Exhaustion 2024 (-2) + user custom-roll-dice without leading '+'
    const skillFormula = await runCase({
        rollType: "skill",
        fallback: "1d20+7",
        args: { skill: "Stealth", ability: "DEX", d20: "1d20min10", modifier: "+7+1d4" },
        charSettings: {
            "effects-remind-mode": "prompt",
            "effects-bardic-inspiration": true,
            "effects-exhaustion-2024": true,
            "custom-roll-dice": "1d4"
        },
        exhaustion: 1
    });
    assert.equal(skillFormula, "1d20min10+7+1d4+1d4 -2");

    // 2. Saving throw: Halfling Lucky (1d20ro<=1) + modifier lacking leading '+' + active Bless (+1d4)
    const saveFormula = await runCase({
        rollType: "saving-throw",
        fallback: "1d20+3",
        args: { name: "Constitution", ability: "CON", d20: "1d20ro<=1", modifier: "3" },
        charSettings: {
            "effects-remind-mode": "prompt",
            "effects-bardic-inspiration": true,
            "effects-bless": true
        }
    });
    assert.equal(saveFormula, "1d20ro<=1+3+1d4");

    // 3. Attack roll: Halfling Lucky + to-hit + Bless + Exhaustion (-2), ignores damage fallback
    const atkFormula = await runCase({
        rollType: "attack",
        fallback: "1d8+4",
        args: { name: "Longsword", d20: "1d20ro<=1", "to-hit": "+8", rollAttack: true },
        charSettings: {
            "effects-remind-mode": "prompt",
            "effects-favored-by-the-gods": true,
            "effects-bless": true,
            "effects-exhaustion-2024": true
        },
        exhaustion: 1
    });
    assert.equal(atkFormula, "1d20ro<=1+8+1d4 -2");

    // 4. Initiative: Halfling Lucky + initiative modifier + Gift of Alacrity (+1d8)
    const initFormula = await runCase({
        rollType: "initiative",
        fallback: "1d20+3",
        args: { d20: "1d20ro<=1", initiative: "+3" },
        charSettings: {
            "effects-remind-mode": "prompt",
            "effects-bardic-inspiration": true,
            "effects-gift-of-alacrity": true
        }
    });
    assert.equal(initFormula, "1d20ro<=1+3+1d8");

    // 5. Death save: Halfling Lucky + empty modifier + Bless (+1d4)
    const deathFormula = await runCase({
        rollType: "death-save",
        fallback: "1d20",
        args: { d20: "1d20ro<=1", modifier: "" },
        charSettings: {
            "effects-remind-mode": "prompt",
            "effects-favored-by-the-gods": true,
            "effects-bless": true
        }
    });
    assert.equal(deathFormula, "1d20ro<=1+1d4");
});

test("sendRoll passes HTML-escaped advantage/disadvantage effect sources to queryAdvantage on RollType.QUERY", async () => {
    const localEnv = createEffectsEnv();
    let capturedQueryArgs = null;
    localEnv.context.dndbeyondDiceRoller.queryAdvantage = async (title, reason) => {
        capturedQueryArgs = { title, reason };
        return RollType.ADVANTAGE;
    };
    localEnv.context.chrome.runtime.sendMessage = () => {};
    localEnv.context.promptPreRollEffects = async () => ({ selectedIds: new Set(["effects-help"]) });
    const charSettings = {
        "effects-remind-mode": "prompt",
        "effects-help": true,
        "effects-auto-conditions": true,
        "effects-custom": [
            { id: "c-xss", name: `<img src=x onerror="alert(1)">`, enabled: true, bonus: "", advantage: "disadvantage", scopes: ["check"], oneShot: false, timing: "always" }
        ]
    };
    localEnv.context.character = {
        _settings: charSettings,
        type: () => "Character",
        getGlobalSetting: withRollEffects({ "roll-type": RollType.QUERY }),
        getSetting: (k, d) => (charSettings[k] !== undefined ? charSettings[k] : d),
        mergeCharacterSettings: (patch) => Object.assign(charSettings, patch),
        getDict: () => ({
            name: "Lyra",
            type: "Character",
            conditions: ["Poisoned"],
            exhaustion: 0,
            version: 2014,
            settings: { ...charSettings }
        })
    };

    await localEnv.run(`sendRoll(character, "skill", "1d20+4", { name: "Perception", skill: "Perception", ability: "WIS", "advantage-query": "Advantage: Keen Sight" })`);
    assert.ok(capturedQueryArgs);
    assert.equal(capturedQueryArgs.title, "Perception");
    assert.ok(capturedQueryArgs.reason.includes("Advantage: Keen Sight"));
    assert.ok(capturedQueryArgs.reason.includes("Advantage: Help"));
    assert.ok(capturedQueryArgs.reason.includes("Disadvantage: Poisoned, &lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.ok(!capturedQueryArgs.reason.includes("<img"));
});

test("sendRoll snapshots max_damage and force_critical hotkeys before async prompts and resolves Wild Shape 2024 version from _parent_character", async () => {
    const localEnv = createEffectsEnv();
    let lastReq = null;
    const toastCalls = [];
    localEnv.context.chrome.runtime.sendMessage = (req) => { lastReq = req; };
    localEnv.context.showPostRollEffectsReminder = (character, owner, rollContext, items) => {
        toastCalls.push({ character, owner, rollContext, items });
    };
    // Simulate player releasing hotkeys while the pre-roll prompt is open
    localEnv.context.promptPreRollEffects = async () => {
        localEnv.context.key_modifiers.max_damage = false;
        localEnv.context.key_modifiers.force_critical = false;
        return { selectedIds: new Set(["effects-help"]) };
    };

    const parentSettings = {
        "effects-remind-mode": "prompt",
        "effects-help": true,
        "effects-bardic-inspiration": true,
        "effects-bardic-inspiration-die": "1d8"
    };
    const parentChar = {
        _version: 2024,
        _settings: parentSettings,
        type: () => "Character",
        mergeCharacterSettings: (patch) => Object.assign(parentSettings, patch),
        getDict: () => ({ name: "Druid", type: "Character", version: 2024, settings: { ...parentSettings } })
    };
    localEnv.context.character = {
        _settings: null,
        _parent_character: parentChar,
        type: () => "Creature",
        getGlobalSetting: withRollEffects(),
        getDict: () => ({
            name: "Brown Bear",
            type: "Creature",
            creatureType: "Wild Shape",
            conditions: [],
            exhaustion: 0,
            // MonsterExtras.getDict() omits version
            settings: { ...parentSettings }
        })
    };

    localEnv.context.key_modifiers.max_damage = true;
    localEnv.context.key_modifiers.force_critical = true;
    await localEnv.run(`sendRoll(character, "attack", "2d6+4", { name: "Claws", "to-hit": "+6", damages: ["2d6+4"], "critical-damages": ["2d6"] })`);

    assert.ok(lastReq);
    assert.deepEqual(toHost(lastReq.damages), ["12+4"]);
    assert.deepEqual(toHost(lastReq["critical-damages"]), ["12"]);
    assert.equal(lastReq.rollCritical, true);
    assert.equal(lastReq["critical-limit"], 1);

    // 2024 version resolved from _parent_character._version
    assert.equal(toastCalls.length, 1);
    assert.equal(toastCalls[0].rollContext.version, 2024);
    assert.equal(toastCalls[0].items[0].timingNote, "After failing a D20 Test (2024)");
});

test("buildPostRollAction skips consumption when effect was locked after rolling", () => {
    const item = {
        kind: "builtin",
        id: "effects-bardic-inspiration",
        key: "effects-bardic-inspiration",
        label: "Bardic Inspiration",
        bonus: "+1d8",
        lockKey: "effects-bardic-inspiration-lock",
        consumesOnUse: true
    };
    const unlockedAction = buildPostRollAction(item, {
        rollLabel: "Perception",
        rawSettings: { "effects-bardic-inspiration": true, "effects-bardic-inspiration-lock": false }
    });
    assert.equal(unlockedAction.consumedPatch["effects-bardic-inspiration"], false);

    const lockedAction = buildPostRollAction(item, {
        rollLabel: "Perception",
        rawSettings: { "effects-bardic-inspiration": true, "effects-bardic-inspiration-lock": true }
    });
    assert.deepEqual(toHost(lockedAction.consumedPatch), {});
});

test("declarative discovery metadata covers every registry entry and every party class promotes at least one buff", () => {
    const partyClassIds = Object.keys(ROLL_EFFECT_PARTY_CLASSES);
    assert.equal(partyClassIds.length, 9);

    for (const [key, entry] of Object.entries(ROLL_EFFECT_REGISTRY)) {
        assert.ok(Array.isArray(entry.tags) && entry.tags.length > 0, `${key} should have non-empty tags`);
        assert.ok(Array.isArray(entry.partyClasses), `${key} should have partyClasses array`);
        assert.ok(Array.isArray(entry.selfFeatures), `${key} should have selfFeatures array`);
        for (const cid of entry.partyClasses) {
            assert.ok(ROLL_EFFECT_PARTY_CLASSES[cid], `${key} references unknown partyClass ${cid}`);
        }
    }
    for (const [condName, condDef] of Object.entries(CONDITION_ROLL_EFFECTS)) {
        assert.ok(Array.isArray(condDef.tags) && condDef.tags.length > 0, `${condName} should have tags`);
        assert.ok(Array.isArray(condDef.partyClasses));
        assert.ok(Array.isArray(condDef.selfFeatures));
    }

    for (const cid of partyClassIds) {
        assert.equal(ROLL_EFFECT_PARTY_CLASSES[cid].effects, undefined, `Party class ${cid} should not duplicate effects list`);
        const matchingRegistryEntries = Object.values(ROLL_EFFECT_REGISTRY)
            .filter(entry => Array.isArray(entry.partyClasses) && entry.partyClasses.includes(cid));
        assert.ok(matchingRegistryEntries.length >= 1, `Party class ${cid} must be referenced by >= 1 ROLL_EFFECT_REGISTRY entry`);
        const promoted = getPromotedRollEffects({ "effects-party-classes": [cid] }, {});
        assert.ok(promoted.length >= 1, `Party class ${cid} must promote >= 1 buff`);
    }

    // Hidden settings defaults & popup exclusion
    const defaults = getDefaultSettings(character_settings);
    assert.deepEqual(toHost(defaults["effects-pinned"]), []);
    assert.deepEqual(toHost(defaults["effects-party-classes"]), []);
    assert.equal(character_settings["effects-pinned"].hidden, true);
    assert.equal(character_settings["effects-party-classes"].hidden, true);
    assert.equal(character_settings["effects-pinned"].type, "array");
    assert.equal(character_settings["effects-party-classes"].type, "array");
    const popupKeys = getPopupEffectSettingKeys(true);
    assert.ok(!popupKeys.includes("effects-pinned"));
    assert.ok(!popupKeys.includes("effects-party-classes"));
    const createHTMLOption = env.get("createHTMLOption");
    assert.equal(createHTMLOption("effects-pinned", false, character_settings), null);
    assert.equal(createHTMLOption("effects-party-classes", false, character_settings), null);
});

test("getSelfDetectedEffectKeys detects RAW self-applicable features with straight/curly apostrophes and excludes ally-only features", () => {
    assert.deepEqual(
        toHost(getSelfDetectedEffectKeys({
            classFeatures: [
                "Aura of Protection",
                "Emboldening Bond",
                "Flash of Genius",
                "Favored by the Gods",
                "Dark One\u2019s Own Luck",
                "Bardic Inspiration",
                "Bend Luck"
            ],
            feats: []
        })),
        [
            "effects-aura-of-protection",
            "effects-emboldening-bond",
            "effects-flash-of-genius",
            "effects-favored-by-the-gods",
            "effects-dark-ones-own-luck"
        ]
    );

    // Straight apostrophe and 2024 suffix also match
    assert.deepEqual(
        toHost(getSelfDetectedEffectKeys({
            classFeatures: ["Dark One's Own Luck 2024", "Bardic Inspiration", "Bend Luck"]
        })),
        ["effects-dark-ones-own-luck"]
    );
});

test("getPromotedRollEffects orders pins -> self -> party, deduplicates, merges reasons, and skips stale custom IDs", () => {
    const settings = {
        "effects-pinned": [
            "effects-guidance",
            "condition:poisoned",
            "custom:c-live",
            "custom:c-deleted",
            "effects-guidance",
            "effects-bogus"
        ],
        "effects-party-classes": ["cleric", "paladin"],
        "effects-custom": [
            { id: "c-live", name: "Haste", enabled: false, bonus: "+2", scopes: ["save"], ability: "DEX" }
        ]
    };
    const state = {
        classFeatures: ["Aura of Protection"]
    };

    const promoted = getPromotedRollEffects(settings, state);
    assert.deepEqual(
        toHost(promoted.map(p => ({ id: p.id, kind: p.kind, reasons: p.reasons, partyLabels: p.partyLabels }))),
        [
            { id: "effects-guidance", kind: "builtin", reasons: ["pinned", "party"], partyLabels: ["Cleric"] },
            { id: "condition:Poisoned", kind: "condition", reasons: ["pinned"], partyLabels: [] },
            { id: "custom:c-live", kind: "custom", reasons: ["pinned"], partyLabels: [] },
            { id: "effects-aura-of-protection", kind: "builtin", reasons: ["self", "party"], partyLabels: ["Paladin"] },
            { id: "effects-bless", kind: "builtin", reasons: ["party"], partyLabels: ["Cleric", "Paladin"] },
            { id: "effects-resistance", kind: "builtin", reasons: ["party"], partyLabels: ["Cleric"] },
            { id: "effects-enhance-ability", kind: "builtin", reasons: ["party"], partyLabels: ["Cleric"] },
            { id: "effects-crusaders-mantle", kind: "builtin", reasons: ["party"], partyLabels: ["Paladin"] }
        ]
    );
});

test("searchRollEffects ranks exact/prefix matches, supports multi-token, class, scope, condition, and custom search", () => {
    const settings = {
        "effects-custom": [
            { id: "c-smite", name: "Radiant Smite", enabled: true, bonus: "+2d8", damageType: "Radiant", scopes: ["damage"], oneShot: true }
        ]
    };

    // Empty / whitespace returns []
    assert.deepEqual(toHost(searchRollEffects("", settings, {})), []);
    assert.deepEqual(toHost(searchRollEffects("   ", settings, {})), []);

    // Name prefix ranking: "bless" -> Bless first
    const blessRes = searchRollEffects("bless", settings, {});
    assert.equal(blessRes[0].key, "effects-bless");
    assert.equal(blessRes[0].score, 1000);

    // Multi-token "dex save" matches Cover, Dodge, Restrained; excludes Bless
    const dexSaveIds = searchRollEffects("dex save", settings, {}).map(r => r.id);
    assert.ok(dexSaveIds.includes("effects-cover"));
    assert.ok(dexSaveIds.includes("effects-dodge"));
    assert.ok(dexSaveIds.includes("condition:Restrained"));
    assert.ok(!dexSaveIds.includes("effects-bless"));

    // Class search "artificer" finds Flash of Genius, Boldness Elixir, Guidance, Enlarge
    const artIds = searchRollEffects("artificer", settings, {}).map(r => r.id);
    assert.ok(artIds.includes("effects-flash-of-genius"));
    assert.ok(artIds.includes("effects-boldness-elixir"));
    assert.ok(artIds.includes("effects-guidance"));
    assert.ok(artIds.includes("effects-enlarge"));

    // Scope search "stealth" finds Pass without Trace (from More 5e Effects)
    const stealthIds = searchRollEffects("stealth", settings, {}).map(r => r.id);
    assert.ok(stealthIds.includes("effects-pass-without-trace"));

    // Condition search "poison" ranks Poisoned at top
    const poisonRes = searchRollEffects("poison", settings, {});
    assert.equal(poisonRes[0].kind, "condition");
    assert.equal(poisonRes[0].id, "condition:Poisoned");

    // Custom modifier search
    const customRes = searchRollEffects("radiant smite", settings, {});
    assert.equal(customRes[0].kind, "custom");
    assert.equal(customRes[0].id, "custom:c-smite");
});

test("buildClearActiveEffectsPatch preserves effects-pinned and effects-party-classes", () => {
    const patch = buildClearActiveEffectsPatch({
        "effects-bless": true,
        "effects-pinned": ["effects-bless", "condition:Poisoned"],
        "effects-party-classes": ["cleric", "bard"],
        "effects-custom": [{ id: "c1", name: "Buff", enabled: true, bonus: "+1", scopes: ["attack"] }]
    });
    assert.equal(patch["effects-bless"], false);
    assert.equal(patch["effects-pinned"], undefined);
    assert.equal(patch["effects-party-classes"], undefined);
});

test("isEffectItemActive, getActiveRollEffectItems, and searchRollEffects({ activeOnly: true }) filter active items", () => {
    const settings = {
        "effects-bless": true,
        "effects-cover": "half",
        "effects-auto-conditions": true,
        "effects-manual-conditions": ["Prone"],
        "effects-custom": [
            { id: "c1", name: "Active Buff", enabled: true, bonus: "+2", scopes: ["attack"] },
            { id: "c2", name: "Inactive Buff", enabled: false, bonus: "+3", scopes: ["attack"] }
        ]
    };
    const state = { conditions: ["Poisoned", "Blinded"] };

    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-bless" }, settings, state), true);
    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-cover" }, settings, state), true);
    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-cover" }, { "effects-cover": "none" }, state), false);
    assert.equal(isEffectItemActive({ kind: "condition", conditionName: "Poisoned" }, settings, state), true);
    assert.equal(isEffectItemActive({ kind: "condition", conditionName: "Poisoned" }, { ...settings, "effects-auto-conditions": false }, state), false);
    assert.equal(isEffectItemActive({ kind: "custom", customId: "c1" }, settings, state), true);
    assert.equal(isEffectItemActive({ kind: "custom", customId: "c2" }, settings, state), false);

    const activeIds = toHost(getActiveRollEffectItems(settings, state).map(i => i.id));
    assert.deepEqual(activeIds, [
        "effects-bless",
        "effects-cover",
        "condition:Poisoned",
        "condition:Blinded",
        "condition:Prone",
        "custom:c1"
    ]);

    // activeOnly with empty query returns all active items
    assert.deepEqual(
        toHost(searchRollEffects("", settings, state, { activeOnly: true }).map(i => i.id)),
        activeIds
    );

    // activeOnly combined with search query narrows to active matches only
    assert.deepEqual(
        toHost(searchRollEffects("buff", settings, state, { activeOnly: true }).map(i => i.id)),
        ["custom:c1", "effects-bless", "effects-cover"]
    );
    assert.deepEqual(
        toHost(searchRollEffects("poison", settings, state, { activeOnly: true }).map(i => i.id)),
        ["condition:Poisoned"]
    );
});

test("loadSettings loads default character_settings including effects-pinned and effects-party-classes without TypeError", () => {
    const jqueryCalls = [];
    const stubJQuery = (selector) => ({
        length: 0,
        prop: (name, val) => jqueryCalls.push(["prop", selector, name, val]),
        text: (val) => jqueryCalls.push(["text", selector, val]),
        val: (val) => jqueryCalls.push(["val", selector, val])
    });
    const settingsEnv = loadScripts(
        [
            "src/common/constants.js",
            "src/common/utils.js",
            "src/common/roll-effects-registry.js",
            "src/common/settings.js"
        ],
        {
            window: { location: { href: "https://www.dndbeyond.com/characters/123" } },
            document: { body: { id: "" }, dispatchEvent: () => {} },
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            $: stubJQuery,
            settings: {},
            chrome: {
                runtime: { getURL: (p) => `chrome-extension://test/${p}`, sendMessage: () => {} },
                storage: { local: { get: () => {}, set: () => {} }, sync: { get: () => {} } }
            }
        }
    );
    const charSettingsDef = settingsEnv.get("character_settings");
    const getDefaults = settingsEnv.get("getDefaultSettings");
    const loadSettings = settingsEnv.get("loadSettings");

    const defaults = getDefaults(charSettingsDef);
    assert.equal(charSettingsDef["effects-pinned"].type, "array");
    assert.equal(charSettingsDef["effects-party-classes"].type, "array");
    assert.doesNotThrow(() => loadSettings(defaults, charSettingsDef));
    assert.ok(jqueryCalls.length > 0, "loadSettings should populate popup controls for non-array settings");
});

test("active exhaustion matches getActiveRollEffectsSummary precedence and rule entries are searchable", () => {
    // 2024 exhaustion active with exhaustion > 0
    const s2024 = { "effects-exhaustion-2024": true, "effects-exhaustion-2014": false, "effects-auto-conditions": true };
    const stateEx2 = { exhaustion: 2 };
    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-exhaustion-2024" }, s2024, stateEx2), true);
    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-exhaustion-2014" }, s2024, stateEx2), false);
    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-auto-conditions" }, s2024, stateEx2), false);

    assert.deepEqual(
        toHost(getActiveRollEffectItems(s2024, stateEx2).map(i => i.id)),
        ["effects-exhaustion-2024"]
    );
    assert.equal(
        getActiveRollEffectItems(s2024, stateEx2).length,
        getActiveRollEffectsSummary(s2024, stateEx2).length
    );

    // Zero exhaustion -> NOT active even when rule toggle is on
    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-exhaustion-2024" }, s2024, { exhaustion: 0 }), false);
    assert.deepEqual(toHost(getActiveRollEffectItems(s2024, { exhaustion: 0 })), []);

    // Both 2024 and 2014 enabled -> 2024 takes precedence, matching getActiveRollEffectsSummary
    const sBoth = { "effects-exhaustion-2024": true, "effects-exhaustion-2014": true };
    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-exhaustion-2024" }, sBoth, stateEx2), true);
    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-exhaustion-2014" }, sBoth, stateEx2), false);
    assert.deepEqual(
        toHost(getActiveRollEffectItems(sBoth, stateEx2).map(i => i.id)),
        ["effects-exhaustion-2024"]
    );

    // 2014 alone active when 2024 is off
    const s2014 = { "effects-exhaustion-2024": false, "effects-exhaustion-2014": true };
    assert.equal(isEffectItemActive({ kind: "builtin", key: "effects-exhaustion-2014" }, s2014, stateEx2), true);
    assert.deepEqual(
        toHost(getActiveRollEffectItems(s2014, stateEx2).map(i => i.id)),
        ["effects-exhaustion-2014"]
    );

    // Searching "exhaustion" when !activeOnly returns both 2024 and 2014 rule entries
    const exSearch = toHost(searchRollEffects("exhaustion", s2024, stateEx2).map(r => r.id));
    assert.ok(exSearch.includes("effects-exhaustion-2024"));
    assert.ok(exSearch.includes("effects-exhaustion-2014"));

    // Searching "auto" when !activeOnly finds effects-auto-conditions, excluded when activeOnly
    const autoSearch = toHost(searchRollEffects("auto", s2024, stateEx2).map(r => r.id));
    assert.ok(autoSearch.includes("effects-auto-conditions"));
    const autoActiveSearch = toHost(searchRollEffects("auto", s2024, stateEx2, { activeOnly: true }).map(r => r.id));
    assert.ok(!autoActiveSearch.includes("effects-auto-conditions"));

    // Searching "exhaustion" with activeOnly returns only active exhaustion
    assert.deepEqual(
        toHost(searchRollEffects("exhaustion", s2024, stateEx2, { activeOnly: true }).map(r => r.id)),
        ["effects-exhaustion-2024"]
    );
});

test("getRollEffectsPreview covers saves, skills, attacks (melee/ranged/damage-only), remind modes, conditions, and exhaustion", () => {
    // Empty settings -> no hints
    const empty = getRollEffectsPreview({ type: "skill", skill: "Stealth" }, {}, {});
    assert.equal(empty.hasHints, false);
    assert.equal(empty.tooltipText, "");

    // Saving throw with Bless + Aura (+4) + Bardic (1d8, prompt mode -> after) + Dodge (DEX only)
    const saveSettings = {
        "effects-remind-mode": "prompt",
        "effects-bless": true,
        "effects-aura-of-protection": true,
        "effects-aura-of-protection-bonus": "+4",
        "effects-bardic-inspiration": true,
        "effects-bardic-inspiration-die": "1d8",
        "effects-dodge": true,
        "effects-exhaustion-2024": true
    };
    const dexSave = getRollEffectsPreview({ type: "saving-throw", ability: "dexterity" }, saveSettings, { exhaustion: 1 });
    assert.equal(dexSave.hasHints, true);
    assert.deepEqual(toHost(dexSave.autoChips), [
        { text: "+1d4 Bless", tone: "buff" },
        { text: "+4 Aura", tone: "buff" },
        { text: "Adv Dodge", tone: "buff" },
        { text: "-2 Exh", tone: "debuff" }
    ]);
    assert.deepEqual(toHost(dexSave.afterChips), [
        { text: "?1d8 Bardic", tone: "after" }
    ]);
    assert.equal(dexSave.tooltipText, [
        "+1d4 from Bless", "+4 from Aura of Protection", "Advantage from Dodge",
        "-2 from Exhaustion", "After rolling", "+1d8 from Bardic Inspiration"
    ].join("\n"));

    // Skill check: Stealth with PWT, Guidance (prompt -> beforePrompt either), Help (beforePrompt before), Flash (+4 after), Poisoned
    const skillSettings = {
        "effects-remind-mode": "prompt",
        "effects-pass-without-trace": true,
        "effects-guidance": true,
        "effects-help": true,
        "effects-flash-of-genius": true,
        "effects-flash-of-genius-bonus": "+4",
        "effects-auto-conditions": true
    };
    const stealthPreview = getRollEffectsPreview({ type: "skill", skill: "Stealth" }, skillSettings, { conditions: ["Poisoned"] });
    assert.deepEqual(toHost(stealthPreview.autoChips), [
        { text: "+10 PWT", tone: "buff" },
        { text: "Disadv Poisoned", tone: "condition" }
    ]);
    assert.deepEqual(toHost(stealthPreview.promptChips), [
        { text: "Adv Help (before)", tone: "before" },
        { text: "?1d4 Guidance", tone: "either" }
    ]);
    assert.deepEqual(toHost(stealthPreview.afterChips), [
        { text: "?+4 Flash", tone: "after" }
    ]);
    assert.equal(stealthPreview.tooltipText, [
        "+10 from Pass without Trace", "Disadvantage from Poisoned", "Before rolling",
        "Advantage from Help", "Before or after rolling", "+1d4 from Guidance",
        "After rolling", "+4 from Flash of Genius"
    ].join("\n"));

    // after-only mode moves Guidance to afterChips and Help to autoChips
    const afterOnlyPreview = getRollEffectsPreview(
        { type: "skill", skill: "Perception", ability: "WIS" },
        { ...skillSettings, "effects-remind-mode": "after-only" },
        {}
    );
    assert.deepEqual(toHost(afterOnlyPreview.autoChips), [{ text: "Adv Help", tone: "buff" }]);
    assert.deepEqual(toHost(afterOnlyPreview.promptChips), []);
    assert.deepEqual(toHost(afterOnlyPreview.afterChips), [
        { text: "?1d4 Guidance", tone: "after" },
        { text: "?+4 Flash", tone: "after" }
    ]);

    // auto mode puts Guidance, Help, Flash into autoChips
    const autoPreview = getRollEffectsPreview(
        { type: "skill", skill: "Perception", ability: "WIS" },
        { ...skillSettings, "effects-remind-mode": "auto" },
        {}
    );
    assert.deepEqual(toHost(autoPreview.autoChips), [
        { text: "+1d4 Guidance", tone: "buff" },
        { text: "Adv Help", tone: "buff" },
        { text: "+4 Flash", tone: "buff" }
    ]);
    assert.deepEqual(toHost(autoPreview.promptChips), []);
    assert.deepEqual(toHost(autoPreview.afterChips), []);

    // Attacks: melee vs ranged vs damage-only vs spell-attack
    const atkSettings = {
        "effects-bless": true,
        "effects-enlarge": true,
        "effects-crusaders-mantle": true
    };
    const meleeFull = getRollEffectsPreview(
        { type: "attack", toHit: "+7", rollAttack: true, rollDamage: true, attackType: "Melee", name: "Longsword" },
        atkSettings
    );
    assert.deepEqual(toHost(meleeFull.autoChips), [
        { text: "+1d4 Bless", tone: "buff" },
        { text: "+1d4 Enlarge dmg", tone: "buff" },
        { text: "+1d4 Mantle dmg", tone: "buff" }
    ]);

    const rangedFull = getRollEffectsPreview(
        { type: "attack", toHit: "+7", rollAttack: true, rollDamage: true, attackType: "Ranged", name: "Longbow" },
        atkSettings
    );
    assert.deepEqual(toHost(rangedFull.autoChips), [
        { text: "+1d4 Bless", tone: "buff" },
        { text: "+1d4 Mantle dmg", tone: "buff" }
    ]);

    const damageOnly = getRollEffectsPreview(
        { type: "attack", toHit: false, rollAttack: false, rollDamage: true, attackType: "Melee", name: "Longsword" },
        atkSettings
    );
    assert.deepEqual(toHost(damageOnly.autoChips), [
        { text: "+1d4 Enlarge dmg", tone: "buff" },
        { text: "+1d4 Mantle dmg", tone: "buff" }
    ]);

    const spellAtk = getRollEffectsPreview(
        { type: "spell-attack", toHit: "+6", rollAttack: true, rollDamage: true, name: "Fire Bolt" },
        atkSettings
    );
    assert.deepEqual(toHost(spellAtk.autoChips), [
        { text: "+1d4 Bless", tone: "buff" }
    ]);
});

test("getTargetedSheetHints separates box-wide vs row-specific hints and prevents broad skill spam", () => {
    const settings = {
        "effects-bless": true,
        "effects-guidance": true,
        "effects-help": true,
        "effects-bardic-inspiration": true,
        "effects-aura-of-protection": true,
        "effects-aura-of-protection-bonus": "+4",
        "effects-dodge": true,
        "effects-cover": "half",
        "effects-enlarge": true,
        "effects-synaptic-static": true,
        "effects-pass-without-trace": true,
        "effects-enhance-ability": true,
        "effects-enhance-ability-stat": "WIS",
        "effects-gift-of-alacrity": true,
        "effects-crusaders-mantle": true,
        "effects-auto-conditions": true,
        "effects-exhaustion-2024": true,
        "effects-custom": [
            { id: "c-save-all", name: "Shield of Faith", enabled: true, bonus: "+2", scopes: ["save"] },
            { id: "c-save-cha", name: "Warding", enabled: true, advantage: "advantage", scopes: ["save"], ability: "CHA" },
            { id: "c-skill", name: "Keen Eye", enabled: true, bonus: "+3", scopes: ["check"], skill: "Investigation" },
            { id: "c-init", name: "Alertness", enabled: true, bonus: "+5", scopes: ["initiative"] }
        ]
    };
    const state = {
        exhaustion: 1,
        conditions: ["Poisoned", "Restrained"]
    };

    const hints = getTargetedSheetHints(settings, state);

    // Broad check buffs (Guidance, Help, Bardic, Poisoned) must NOT spam skill rows
    assert.deepEqual(Object.keys(hints.specificSkills).sort(), ["Investigation", "Stealth"]);
    assert.equal(hints.specificSkills.Stealth[0].text, "+10");
    assert.equal(hints.specificSkills.Investigation[0].text, "+3");
    assert.equal(hints.specificSkills.Perception, undefined);

    // Specific saves: STR (Enlarge A), DEX (Dodge A, Cover +2, Restrained D), CON (Synaptic -1d6), CHA (custom A)
    assert.deepEqual(toHost(hints.specificSaves.STR.map(b => b.text)), ["A"]);
    assert.deepEqual(toHost(hints.specificSaves.DEX.map(b => b.text)), ["A", "+2", "D"]);
    assert.deepEqual(toHost(hints.specificSaves.CON.map(b => b.text)), ["-1d6"]);
    assert.deepEqual(toHost(hints.specificSaves.CHA.map(b => b.text)), ["A"]);
    assert.equal(hints.specificSaves.WIS, undefined);

    // Specific abilities: STR (Enlarge A), WIS (Enhance Ability A)
    assert.deepEqual(toHost(hints.specificAbilities.STR.map(b => b.text)), ["A"]);
    assert.deepEqual(toHost(hints.specificAbilities.WIS.map(b => b.text)), ["A"]);
    assert.equal(hints.specificAbilities.DEX, undefined);

    // Initiative: Gift of Alacrity +1d8 and custom initiative-only +5
    assert.deepEqual(toHost(hints.initiative.map(b => b.text)), ["+1d8", "+5"]);

    // Box-level summaries
    assert.ok(hints.savesBox.some(b => b.text === "+1d4 Bless"));
    assert.ok(hints.savesBox.some(b => b.text === "+4 Aura"));
    assert.ok(hints.savesBox.some(b => b.text === "-2 Exh"));
    assert.ok(hints.savesBox.some(b => b.text === "+2 Shield of Faith"));

    assert.ok(hints.attacksBox.some(b => b.text === "+1d4 Bless"));
    assert.ok(hints.attacksBox.some(b => b.text === "+1d4 Mantle dmg"));
    assert.ok(hints.attacksBox.some(b => b.text === "-1d6 Synaptic"));
    assert.ok(hints.attacksBox.some(b => b.text === "Disadv Poisoned"));
    assert.ok(hints.attacksBox.some(b => b.text === "Disadv Restrained"));
    assert.ok(hints.attacksBox.some(b => b.text === "-2 Exh"));
});

test("getRollEffectsPreview honors temporary option-effects-* keyModifiers for d20 and damage rolls", () => {
    const baseSettings = {
        "effects-bless": false,
        "effects-bane": true,
        "effects-enlarge": false
    };

    const withBlessHeld = getRollEffectsPreview(
        { type: "attack", toHit: "+7", rollAttack: true, rollDamage: true, attackType: "Melee", name: "Longsword" },
        baseSettings,
        {},
        { keyModifiers: { "option-effects-bless": true, "option-effects-enlarge": true } }
    );
    assert.deepEqual(toHost(withBlessHeld.autoChips), [
        { text: "+1d4 Bless", tone: "buff" },
        { text: "-1d4 Bane", tone: "debuff" },
        { text: "+1d4 Enlarge dmg", tone: "buff" }
    ]);

    const withBaneToggledOff = getRollEffectsPreview(
        { type: "saving-throw", ability: "WIS" },
        baseSettings,
        {},
        { keyModifiers: { "option-effects-bane": true } }
    );
    assert.equal(withBaneToggledOff.hasHints, false);
    assert.equal(withBaneToggledOff.tooltipText, "");
});

test("split attack cards show only applicable effects and share dual-scope labels", async () => {
    const env = createEffectsEnv();
    const settings = {
        "effects-bless": true, "effects-synaptic-static": true,
        "effects-enlarge": true, "effects-crusaders-mantle": true,
        "effects-custom": [{ id: "combo", name: "Combo", enabled: true, bonus: "+2", scopes: ["attack", "damage"] }]
    };
    const character = {
        _settings: settings, type: () => "Character",
        hasClass: () => false, hasClassFeature: () => false, hasFeat: () => false, hasRacialTrait: () => false,
        getGlobalSetting: withRollEffects({ "auto-roll-damage": false }),
        getSetting: (key, fallback) => settings[key] ?? fallback,
        getDict: () => ({ type: "Character", name: "Fighter", settings: { ...settings } })
    };
    let request;
    env.context.chrome.runtime.sendMessage = message => { request = message; };
    const props = await env.get("buildAttackRoll")(character, "item", "Battleaxe", "", { "Attack Type": "Melee" }, ["1d8+3"], ["Slashing"], "+5");
    await env.get("sendRoll")(character, "attack", "1d8+3", props);
    const Renderer = loadScripts(["src/common/roll_renderer.js"]).get("Beyond20RollRenderer");
    const renderer = new Renderer();
    const labels = flags => [...renderer.attackEffectLabels({ ...request, ...flags })].sort();
    assert.deepEqual(labels({}), ["Bless", "Combo", "Synaptic Static"]);
    assert.deepEqual(labels({ rollAttack: false, rollDamage: true }), ["Combo", "Crusader's Mantle", "Enlarge"]);
    assert.deepEqual(labels({ rollDamage: true }), ["Bless", "Combo", "Crusader's Mantle", "Enlarge", "Synaptic Static"]);
    assert.deepEqual(labels({ effects: ["Enlarge"] }), []);
    assert.deepEqual([...request.damages], ["1d8+3", "+1d4", "+1d4", "+2"]);
});

test("initiative keeps the right d20 and applies stacked modifier dice once", async () => {
    const dice = loadScripts(["src/common/dice.js", "src/common/roll_renderer.js"], { RollType });
    const Roll = dice.get("DNDBRoll");
    const Renderer = dice.get("Beyond20RollRenderer");
    const renderer = new Renderer({
        roll: (formula, data) => new Roll(formula, data),
        resolveRolls: async (_, rolls) => { for (const roll of rolls) await roll.roll(); }
    });
    renderer.postDescription = (request, title, source, attrs, description, rolls) => rolls;
    forceDice(dice, [9, 6, 1, 12, 1, 8]);
    const original = await renderer.rollInitiative({ advantage: RollType.ADVANTAGE, initiative: "+1", type: "initiative" }, "-1d6 +1d8");
    assert.deepEqual(Array.from(original, r => r.total), [5, 20]);
    renderer.setSettings({ "roll-effects-enabled": true });
    for (const [advantage, values, expected] of [
        [RollType.ADVANTAGE, [9, 12, 6, 1], [8]],
        [RollType.DISADVANTAGE, [12, 9, 6, 1], [5]],
        [RollType.SUPER_ADVANTAGE, [12, 12, 9, 6, 1], [8]],
        [RollType.SUPER_DISADVANTAGE, [12, 9, 8, 6, 1], [4]],
        [RollType.NORMAL, [9, 6, 1], [5]],
        [RollType.DOUBLE, [9, 6, 1, 12, 1, 8], [5, 20]]
    ]) {
        forceDice(dice, values);
        const request = { advantage, initiative: "+1", type: "initiative" };
        const rolls = await renderer.rollInitiative(request, "-1d6 +1d8");
        assert.deepEqual(Array.from(rolls, r => r.total), expected);
        assert.equal(dice.context.__forced_index, values.length);
        assert.equal(request.advantage, advantage);
        assert.equal(rolls[0].dice[0].rolls.filter(r => !r.discarded).length, 1);
    }
});

for (const [mode, locked, expected] of [
    ["prompt", false, "?1d4 Resistance"],
    ["after-only", false, "?1d4 Resistance"],
    ["auto", false, "+1d4 Resistance"],
    ["prompt", true, "+1d4 Resistance"]
]) {
    test(`Resistance fallback agrees with the save preview in ${mode} mode (locked=${locked})`, () => {
        const settings = { "effects-resistance": true, "effects-resistance-lock": locked, "effects-remind-mode": mode };
        const preview = getRollEffectsPreview({ type: "saving-throw", ability: "STR" }, settings);
        assert.ok(preview.tooltipText.endsWith("+1d4 from Resistance"));
        assert.deepEqual(toHost(getTargetedSheetHints(settings).savesBox.map(b => b.text)), [expected]);
    });
}

test("registered effects agree across automatic previews and d20 requests", () => {
    const requests = [
        { type: "attack", "to-hit": "+5" },
        { type: "initiative" },
        { type: "death-save" },
        { type: "skill", skill: "Stealth", ability: "DEX" },
        ...["STR", "DEX", "CON", "INT", "WIS", "CHA"].flatMap(ability =>
            [{ type: "ability", ability }, { type: "saving-throw", ability }])
    ];
    for (const [key, entry] of Object.entries(ROLL_EFFECT_REGISTRY)) {
        assert.equal(entry.key, key);
        assert.ok(character_settings[key], key);
        if (entry.isRulePreference || (!entry.scopes && !entry.rules)) continue;
        const settings = { [key]: entry.type === "combobox" ? "half" : true, "effects-remind-mode": "auto" };
        let matched = false;
        for (const request of requests) {
            const preview = getRollEffectsPreview(request, settings);
            const roll = resolveD20RollEffects(request, settings);
            const context = key + " on " + JSON.stringify(request);
            assert.deepEqual(preview.bonusTerms, roll.bonusTerms, context);
            assert.equal(preview.advantageDelta, roll.advantageDelta, context);
            assert.equal(preview.hasHints, roll.appliedLabels.length > 0, context);
            matched ||= preview.hasHints;
        }
        assert.ok(matched, key + " needs a matching roll example");
    }
});
