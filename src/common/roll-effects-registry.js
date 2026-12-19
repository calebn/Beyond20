const ROLL_TIMING = {
    ALWAYS: "always",
    BEFORE: "before",
    EITHER: "either",
    AFTER: "after"
};

const REMIND_MODES = {
    PROMPT: "prompt",
    AFTER_ONLY: "after-only",
    AUTO: "auto"
};

const ROLL_EFFECT_SCOPES = ["attack", "save", "check", "initiative", "death-save", "damage"];
const ROLL_EFFECT_ABILITIES = ["STR", "DEX", "CON", "INT", "WIS", "CHA"];
const ROLL_EFFECT_ABILITY_NAMES = {
    STR: "Strength",
    DEX: "Dexterity",
    CON: "Constitution",
    INT: "Intelligence",
    WIS: "Wisdom",
    CHA: "Charisma"
};

const ROLL_EFFECT_SKILL_ABILITIES = {
    "Acrobatics": "DEX",
    "Animal Handling": "WIS",
    "Arcana": "INT",
    "Athletics": "STR",
    "Deception": "CHA",
    "History": "INT",
    "Insight": "WIS",
    "Intimidation": "CHA",
    "Investigation": "INT",
    "Medicine": "WIS",
    "Nature": "INT",
    "Perception": "WIS",
    "Performance": "CHA",
    "Persuasion": "CHA",
    "Religion": "INT",
    "Sleight of Hand": "DEX",
    "Stealth": "DEX",
    "Survival": "WIS"
};

const ROLL_EFFECT_PARTY_CLASSES = {
    "cleric": { id: "cleric", label: "Cleric" },
    "peace-cleric": { id: "peace-cleric", label: "Peace Cleric" },
    "bard": { id: "bard", label: "Bard" },
    "paladin": { id: "paladin", label: "Paladin" },
    "artificer": { id: "artificer", label: "Artificer" },
    "druid": { id: "druid", label: "Druid" },
    "ranger": { id: "ranger", label: "Ranger" },
    "sorcerer": { id: "sorcerer", label: "Sorcerer" },
    "wizard": { id: "wizard", label: "Wizard" }
};

const ROLL_EFFECT_REGISTRY = {
    "effects-bless": {
        key: "effects-bless",
        tier: "core",
        name: "Bless",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Bless",
        description: "Whenever a target makes an attack roll or a saving throw before the spell ends, the target adds 1d4 to the attack roll or save.",
        bonus: "+1d4",
        scopes: ["attack", "save", "death-save"],
        timing: ROLL_TIMING.ALWAYS,
        tags: ["bless", "buff", "1d4", "d4", "attack", "save", "saving throw", "death save", "spell", "concentration", "cleric", "peace cleric", "paladin"],
        partyClasses: ["cleric", "peace-cleric", "paladin"],
        selfFeatures: [],
        shortLabel: () => "Bless +1d4"
    },
    "effects-bane": {
        key: "effects-bane",
        tier: "core",
        name: "Bane",
        tone: "debuff",
        type: "bool",
        default: false,
        title: "Effect: Bane",
        description: "Subtract 1d4 from attack rolls and saving throws until the spell ends.",
        bonus: "-1d4",
        scopes: ["attack", "save", "death-save"],
        timing: ROLL_TIMING.ALWAYS,
        tags: ["bane", "debuff", "penalty", "1d4", "d4", "attack", "save", "saving throw", "death save", "spell", "concentration"],
        partyClasses: [],
        selfFeatures: [],
        shortLabel: () => "Bane -1d4"
    },
    "effects-bardic-inspiration": {
        key: "effects-bardic-inspiration",
        tier: "core",
        name: "Bardic Inspiration",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Bardic Inspiration (Apply to next roll only, unless locked)",
        description: "Add your Bardic Inspiration die to an ability check, attack roll, or saving throw.",
        oneShot: true,
        lockKey: "effects-bardic-inspiration-lock",
        quickRoll: true,
        timing: ROLL_TIMING.AFTER,
        timingNote: "After roll, before DM declares outcome (2014)",
        timingNote2024: "After failing a D20 Test (2024)",
        dieSettingKey: "effects-bardic-inspiration-die",
        dieChoices: { "1d6": "1d6", "1d8": "1d8", "1d10": "1d10", "1d12": "1d12" },
        dieDefault: "1d6",
        scopes: ["attack", "check", "save", "death-save", "initiative"],
        tags: ["bardic", "inspiration", "bard", "buff", "1d6", "1d8", "1d10", "1d12", "d6", "d8", "d10", "d12", "attack", "check", "skill", "save", "saving throw", "death save", "initiative", "after", "one-shot"],
        partyClasses: ["bard"],
        selfFeatures: [],
        getBonus: settings => "+" + getBardicDie(settings),
        shortLabel: settings => "Bardic " + getBardicDie(settings)
    },
    "effects-guidance": {
        key: "effects-guidance",
        tier: "core",
        name: "Guidance",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Guidance (Apply to next check only, unless locked)",
        description: "Add 1d4 to a check or initiative. Locking applies it to every check and initiative until disabled.",
        oneShot: true,
        lockKey: "effects-guidance-lock",
        timing: ROLL_TIMING.EITHER,
        timingNote: "Before or after a check. Locking applies the die to all checks and initiative.",
        bonus: "+1d4",
        scopes: ["check", "initiative"],
        tags: ["guidance", "buff", "1d4", "d4", "check", "skill", "ability", "initiative", "cantrip", "spell", "before", "after", "one-shot", "cleric", "peace cleric", "artificer", "druid"],
        partyClasses: ["cleric", "peace-cleric", "artificer", "druid"],
        selfFeatures: [],
        shortLabel: () => "Guidance +1d4"
    },
    "effects-aura-of-protection": {
        key: "effects-aura-of-protection",
        tier: "core",
        name: "Aura of Protection",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Aura of Protection",
        description: "Add +1 to +5 to saves, excluding death saves. Turn this off when the aura no longer applies.",
        timing: ROLL_TIMING.ALWAYS,
        bonusSettingKey: "effects-aura-of-protection-bonus",
        bonusChoices: { "+1": "+1", "+2": "+2", "+3": "+3", "+4": "+4", "+5": "+5" },
        bonusDefault: "+3",
        scopes: ["save"],
        tags: ["aura", "protection", "paladin", "buff", "save", "saving throw", "charisma", "flat", "bonus"],
        partyClasses: ["paladin"],
        selfFeatures: ["Aura of Protection"],
        getBonus: (s) => {
            const raw = s?.["effects-aura-of-protection-bonus"];
            return ["+1", "+2", "+3", "+4", "+5"].includes(raw) ? raw : "+3";
        },
        shortLabel: (s) => {
            const raw = s?.["effects-aura-of-protection-bonus"];
            const bonus = ["+1", "+2", "+3", "+4", "+5"].includes(raw) ? raw : "+3";
            return `Aura ${bonus}`;
        }
    },
    "effects-help": {
        key: "effects-help",
        tier: "core",
        name: "Help",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Help / Tactical Advantage (Apply to next roll only, unless locked)",
        description: "Gain advantage on your next attack roll or ability check.",
        oneShot: true,
        lockKey: "effects-help-lock",
        timing: ROLL_TIMING.BEFORE,
        timingNote: "Decide before rolling",
        advantage: "advantage",
        scopes: ["attack", "check", "initiative"],
        tags: ["help", "tactical", "adv", "advantage", "buff", "attack", "check", "skill", "initiative", "before", "one-shot"],
        partyClasses: [],
        selfFeatures: [],
        shortLabel: () => "Help (Adv)"
    },
    "effects-resistance": {
        key: "effects-resistance",
        tier: "core",
        name: "Resistance",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Resistance (Apply to next save only, unless locked)",
        description: "Add 1d4 to one saving throw.",
        oneShot: true,
        lockKey: "effects-resistance-lock",
        timing: ROLL_TIMING.EITHER,
        timingNote: "Before or after a save using the 2014 effect",
        bonus: "+1d4",
        scopes: ["save", "death-save"],
        tags: ["resistance", "buff", "1d4", "d4", "save", "saving throw", "death save", "cantrip", "spell", "before", "after", "one-shot", "cleric"],
        partyClasses: ["cleric"],
        selfFeatures: [],
        shortLabel: () => "Resistance +1d4"
    },
    "effects-emboldening-bond": {
        key: "effects-emboldening-bond",
        tier: "core",
        name: "Emboldening Bond",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Emboldening Bond (Apply to next roll only, unless locked)",
        description: "Add 1d4 to an attack roll, ability check, or saving throw.",
        oneShot: true,
        lockKey: "effects-emboldening-bond-lock",
        timing: ROLL_TIMING.EITHER,
        timingNote: "Before or after the roll, before the outcome. Track the once-per-turn limit manually.",
        bonus: "+1d4",
        scopes: ["attack", "check", "save", "death-save", "initiative"],
        tags: ["emboldening", "bond", "peace", "cleric", "peace cleric", "buff", "1d4", "d4", "attack", "check", "skill", "save", "saving throw", "death save", "initiative", "before", "after", "one-shot"],
        partyClasses: ["peace-cleric"],
        selfFeatures: ["Emboldening Bond"],
        shortLabel: () => "Bond +1d4"
    },
    "effects-mind-sliver": {
        key: "effects-mind-sliver",
        tier: "core",
        name: "Mind Sliver",
        tone: "debuff",
        type: "bool",
        default: false,
        title: "Effect: Mind Sliver (Apply to next save only, unless locked)",
        description: "Subtract 1d4 from the next save other than a death save.",
        oneShot: true,
        lockKey: "effects-mind-sliver-lock",
        timing: ROLL_TIMING.ALWAYS,
        timingNote: "Applies automatically to the next save other than a death save",
        bonus: "-1d4",
        scopes: ["save"],
        tags: ["mind", "sliver", "debuff", "penalty", "1d4", "d4", "save", "saving throw", "cantrip", "spell", "one-shot"],
        partyClasses: [],
        selfFeatures: [],
        shortLabel: () => "Mind Sliver -1d4"
    },
    "effects-enlarge": {
        key: "effects-enlarge",
        tier: "extended",
        name: "Enlarge",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Enlarge",
        description: "Gain advantage on Strength checks and saves. Add 1d4 damage to melee attacks, unarmed strikes and Shadow Blade.",
        timing: ROLL_TIMING.ALWAYS,
        advantage: "advantage",
        scopes: ["check", "save"],
        ability: "STR",
        tags: ["enlarge", "reduce", "buff", "adv", "advantage", "str", "strength", "check", "skill", "save", "saving throw", "damage", "1d4", "d4", "melee", "weapon", "spell", "artificer", "sorcerer", "wizard"],
        partyClasses: ["artificer", "sorcerer", "wizard"],
        selfFeatures: [],
        damage: {
            formula: "+1d4",
            type: "Enlarge",
            matches: (ctx) => ctx.attackType === "Melee" || ctx.attackType === "Unarmed Strike" || (ctx.name || "").includes("Shadow Blade")
        },
        shortLabel: () => "Enlarge +1d4"
    },
    "effects-reduce": {
        key: "effects-reduce",
        tier: "extended",
        name: "Reduce",
        tone: "debuff",
        type: "bool",
        default: false,
        title: "Effect: Reduce",
        description: "Apply disadvantage to Strength checks and saves. Subtract 1d4 damage from melee attacks, unarmed strikes and Shadow Blade. Check the damage minimum manually.",
        timing: ROLL_TIMING.ALWAYS,
        advantage: "disadvantage",
        scopes: ["check", "save"],
        ability: "STR",
        tags: ["reduce", "enlarge", "debuff", "disadv", "disadvantage", "str", "strength", "check", "skill", "save", "saving throw", "damage", "1d4", "d4", "melee", "weapon", "spell"],
        partyClasses: [],
        selfFeatures: [],
        damage: {
            formula: "-1d4",
            type: "Reduce",
            matches: (ctx) => ctx.attackType === "Melee" || ctx.attackType === "Unarmed Strike" || (ctx.name || "").includes("Shadow Blade")
        },
        shortLabel: () => "Reduce -1d4"
    },
    "effects-cover": {
        key: "effects-cover",
        tier: "extended",
        name: "Cover",
        tone: "buff",
        type: "combobox",
        default: "none",
        choices: {
            "none": "None",
            "half": "Half Cover (+2 DEX Saves)",
            "three-quarters": "Three-Quarters Cover (+5 DEX Saves)"
        },
        title: "Effect: Cover",
        description: "Grants +2 (Half) or +5 (Three-Quarters) to Dexterity saving throws.",
        timing: ROLL_TIMING.ALWAYS,
        scopes: ["save"],
        ability: "DEX",
        tags: ["cover", "half", "three-quarters", "buff", "dex", "dexterity", "save", "saving throw", "+2", "+5"],
        partyClasses: [],
        selfFeatures: [],
        isActive: (s) => s?.["effects-cover"] === "half" || s?.["effects-cover"] === "three-quarters",
        getBonus: (s) => {
            if (s?.["effects-cover"] === "half") return "+2";
            if (s?.["effects-cover"] === "three-quarters") return "+5";
            return "";
        },
        getLabel: (s) => {
            if (s?.["effects-cover"] === "half") return "Half Cover";
            if (s?.["effects-cover"] === "three-quarters") return "Three-Quarters Cover";
            return "Cover";
        },
        shortLabel: (s) => s?.["effects-cover"] === "three-quarters" ? "Cover +5 DEX" : "Cover +2 DEX"
    },
    "effects-synaptic-static": {
        key: "effects-synaptic-static",
        tier: "extended",
        name: "Synaptic Static",
        tone: "debuff",
        type: "bool",
        default: false,
        title: "Effect: Synaptic Static",
        description: "Subtract 1d6 from attack rolls, ability checks, and Constitution saving throws.",
        timing: ROLL_TIMING.ALWAYS,
        bonus: "-1d6",
        rules: [
            { scopes: ["attack", "check", "initiative"] },
            { scopes: ["save"], ability: "CON" }
        ],
        tags: ["synaptic", "static", "debuff", "penalty", "1d6", "d6", "attack", "check", "skill", "initiative", "con", "constitution", "save", "saving throw", "spell"],
        partyClasses: [],
        selfFeatures: [],
        shortLabel: () => "Synaptic -1d6"
    },
    "effects-boldness-elixir": {
        key: "effects-boldness-elixir",
        tier: "extended",
        name: "Boldness Elixir",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Boldness Elixir",
        description: "Add 1d4 to attack rolls and saving throws (stacks with Bless).",
        timing: ROLL_TIMING.ALWAYS,
        bonus: "+1d4",
        scopes: ["attack", "save", "death-save"],
        tags: ["boldness", "elixir", "alchemist", "artificer", "buff", "1d4", "d4", "attack", "save", "saving throw", "death save", "potion"],
        partyClasses: ["artificer"],
        selfFeatures: [],
        shortLabel: () => "Boldness +1d4"
    },
    "effects-pass-without-trace": {
        key: "effects-pass-without-trace",
        tier: "extended",
        name: "Pass without Trace",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Pass without Trace",
        description: "Add +10 to checks named Stealth, including checks using a different ability.",
        timing: ROLL_TIMING.ALWAYS,
        bonus: "+10",
        scopes: ["check"],
        skill: "Stealth",
        tags: ["pass", "without", "trace", "pwt", "buff", "+10", "stealth", "dex", "dexterity", "check", "skill", "spell", "druid", "ranger"],
        partyClasses: ["druid", "ranger"],
        selfFeatures: [],
        shortLabel: () => "Pass w/o Trace +10"
    },
    "effects-enhance-ability": {
        key: "effects-enhance-ability",
        tier: "extended",
        name: "Enhance Ability",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Enhance Ability",
        description: "Gain advantage on ability checks with the selected ability.",
        timing: ROLL_TIMING.ALWAYS,
        statSettingKey: "effects-enhance-ability-stat",
        statDefault: "STR",
        advantage: "advantage",
        scopes: ["check", "initiative"],
        tags: ["enhance", "ability", "buff", "adv", "advantage", "check", "skill", "initiative", "str", "dex", "con", "int", "wis", "cha", "spell", "cleric", "bard", "druid", "sorcerer"],
        partyClasses: ["cleric", "bard", "druid", "sorcerer"],
        selfFeatures: [],
        getAbility: (s) => normalizeEffectAbility(s?.["effects-enhance-ability-stat"]) || "STR",
        shortLabel: (s) => `Enhance ${normalizeEffectAbility(s?.["effects-enhance-ability-stat"]) || "STR"}`
    },
    "effects-hex-check": {
        key: "effects-hex-check",
        tier: "extended",
        name: "Hex (Ability Debuff)",
        tone: "debuff",
        type: "bool",
        default: false,
        title: "Effect: Hex (Ability Debuff)",
        description: "Impose disadvantage on ability checks with the selected ability.",
        timing: ROLL_TIMING.ALWAYS,
        statSettingKey: "effects-hex-check-stat",
        statDefault: "STR",
        advantage: "disadvantage",
        scopes: ["check", "initiative"],
        tags: ["hex", "ability", "debuff", "disadv", "disadvantage", "check", "skill", "initiative", "str", "dex", "con", "int", "wis", "cha", "warlock", "spell"],
        partyClasses: [],
        selfFeatures: [],
        getAbility: (s) => normalizeEffectAbility(s?.["effects-hex-check-stat"]) || "STR",
        shortLabel: (s) => `Hex ${normalizeEffectAbility(s?.["effects-hex-check-stat"]) || "STR"}`
    },
    "effects-vicious-mockery": {
        key: "effects-vicious-mockery",
        tier: "extended",
        name: "Vicious Mockery",
        tone: "debuff",
        type: "bool",
        default: false,
        title: "Effect: Vicious Mockery (Apply to next attack only, unless locked)",
        description: "Impose disadvantage on the next attack roll.",
        oneShot: true,
        lockKey: "effects-vicious-mockery-lock",
        timing: ROLL_TIMING.ALWAYS,
        timingNote: "Applies automatically to next attack roll",
        advantage: "disadvantage",
        scopes: ["attack"],
        tags: ["vicious", "mockery", "debuff", "disadv", "disadvantage", "attack", "cantrip", "spell", "bard", "one-shot"],
        partyClasses: [],
        selfFeatures: [],
        shortLabel: () => "Vicious Mockery"
    },
    "effects-dodge": {
        key: "effects-dodge",
        tier: "extended",
        name: "Dodge",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Dodge",
        description: "Gain advantage on Dexterity saving throws.",
        timing: ROLL_TIMING.ALWAYS,
        advantage: "advantage",
        scopes: ["save"],
        ability: "DEX",
        tags: ["dodge", "buff", "adv", "advantage", "dex", "dexterity", "save", "saving throw", "action"],
        partyClasses: [],
        selfFeatures: [],
        shortLabel: () => "Dodge (DEX Adv)"
    },
    "effects-gift-of-alacrity": {
        key: "effects-gift-of-alacrity",
        tier: "extended",
        name: "Gift of Alacrity",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Gift of Alacrity",
        description: "Add 1d8 to initiative rolls.",
        timing: ROLL_TIMING.ALWAYS,
        bonus: "+1d8",
        scopes: ["initiative"],
        tags: ["gift", "alacrity", "buff", "1d8", "d8", "initiative", "dex", "spell", "wizard", "chronurgy"],
        partyClasses: ["wizard"],
        selfFeatures: [],
        shortLabel: () => "Alacrity +1d8"
    },
    "effects-crusaders-mantle": {
        key: "effects-crusaders-mantle",
        tier: "extended",
        name: "Crusader's Mantle",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Crusader's Mantle",
        description: "Add 1d4 radiant damage to attacks marked Melee, Ranged or Unarmed Strike. Turn this off for ineligible attacks.",
        timing: ROLL_TIMING.ALWAYS,
        tags: ["crusader", "crusaders", "mantle", "buff", "1d4", "d4", "damage", "radiant", "attack", "weapon", "spell", "paladin"],
        partyClasses: ["paladin"],
        selfFeatures: [],
        damage: {
            formula: "+1d4",
            type: "Radiant",
            matches: (ctx) => ["Melee", "Ranged", "Unarmed Strike"].includes(ctx.attackType)
        },
        shortLabel: () => "Crusader's +1d4"
    },
    "effects-flash-of-genius": {
        key: "effects-flash-of-genius",
        tier: "extended",
        name: "Flash of Genius",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Flash of Genius (Apply to next check/save only, unless locked)",
        description: "Use your reaction to add the selected bonus (+1 to +5) to a check, initiative or a save other than a death save.",
        oneShot: true,
        lockKey: "effects-flash-of-genius-lock",
        timing: ROLL_TIMING.AFTER,
        timingNote: "Reaction after roll, before outcome",
        bonusSettingKey: "effects-flash-of-genius-bonus",
        bonusChoices: { "+1": "+1", "+2": "+2", "+3": "+3", "+4": "+4", "+5": "+5" },
        bonusDefault: "+4",
        scopes: ["check", "save", "initiative"],
        tags: ["flash", "genius", "artificer", "buff", "intelligence", "int", "check", "skill", "save", "saving throw", "initiative", "after", "reaction", "one-shot"],
        partyClasses: ["artificer"],
        selfFeatures: ["Flash of Genius"],
        getBonus: (s) => {
            const raw = s?.["effects-flash-of-genius-bonus"];
            return ["+1", "+2", "+3", "+4", "+5"].includes(raw) ? raw : "+4";
        },
        shortLabel: (s) => {
            const raw = s?.["effects-flash-of-genius-bonus"];
            const bonus = ["+1", "+2", "+3", "+4", "+5"].includes(raw) ? raw : "+4";
            return `Genius ${bonus}`;
        }
    },
    "effects-favored-by-the-gods": {
        key: "effects-favored-by-the-gods",
        tier: "extended",
        name: "Favored by the Gods",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Favored by the Gods (Apply to next attack/save only, unless locked)",
        description: "Offers 2d4 after an attack or save. Use it only on a miss or failure.",
        oneShot: true,
        lockKey: "effects-favored-by-the-gods-lock",
        timing: ROLL_TIMING.AFTER,
        timingNote: "After missing an attack or failing a save",
        bonus: "+2d4",
        scopes: ["attack", "save", "death-save"],
        tags: ["favored", "gods", "sorcerer", "divine soul", "buff", "2d4", "d4", "attack", "save", "saving throw", "death save", "after", "one-shot"],
        partyClasses: [],
        selfFeatures: ["Favored by the Gods"],
        shortLabel: () => "Favored +2d4"
    },
    "effects-dark-ones-own-luck": {
        key: "effects-dark-ones-own-luck",
        tier: "extended",
        name: "Dark One's Own Luck",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Dark One's Own Luck (Apply to next check/save only, unless locked)",
        description: "Add 1d10 to a check, initiative or a save other than a death save.",
        oneShot: true,
        lockKey: "effects-dark-ones-own-luck-lock",
        timing: ROLL_TIMING.AFTER,
        timingNote: "After roll, before outcome",
        bonus: "+1d10",
        scopes: ["check", "save", "initiative"],
        tags: ["dark", "luck", "fiend", "warlock", "buff", "1d10", "d10", "check", "skill", "save", "saving throw", "initiative", "after", "one-shot"],
        partyClasses: [],
        selfFeatures: ["Dark One's Own Luck"],
        shortLabel: () => "Dark Luck +1d10"
    },
    "effects-bend-luck": {
        key: "effects-bend-luck",
        tier: "extended",
        name: "Bend Luck",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Bend Luck (Apply to next roll only, unless locked)",
        description: "Use your reaction to add or subtract 1d4 from an attack roll, ability check, or saving throw.",
        oneShot: true,
        lockKey: "effects-bend-luck-lock",
        timing: ROLL_TIMING.AFTER,
        timingNote: "Reaction after roll, before outcome",
        signSettingKey: "effects-bend-luck-sign",
        signChoices: { "+1d4": "+1d4", "-1d4": "-1d4" },
        signDefault: "+1d4",
        scopes: ["attack", "check", "save", "initiative", "death-save"],
        tags: ["bend", "luck", "wild magic", "sorcerer", "buff", "debuff", "1d4", "d4", "attack", "check", "skill", "save", "saving throw", "initiative", "death save", "after", "reaction", "one-shot"],
        partyClasses: ["sorcerer"],
        selfFeatures: [],
        getBonus: (s) => (s?.["effects-bend-luck-sign"] === "-1d4" ? "-1d4" : "+1d4"),
        getTone: (s) => (s?.["effects-bend-luck-sign"] === "-1d4" ? "debuff" : "buff"),
        shortLabel: (s) => `Bend Luck ${s?.["effects-bend-luck-sign"] === "-1d4" ? "-1d4" : "+1d4"}`
    },
    "effects-auto-conditions": {
        key: "effects-auto-conditions",
        tier: "rules",
        isRulePreference: true,
        timing: ROLL_TIMING.ALWAYS,
        name: "Auto-apply D&D Beyond Conditions",
        type: "bool",
        default: false,
        title: "Effect: Auto-apply D&D Beyond Conditions",
        description: "Automatically apply 5e roll disadvantage/advantage from active D&D Beyond sheet conditions (Poisoned, Frightened, Restrained, Blinded, Prone, Invisible).",
        tags: ["auto", "conditions", "dndbeyond", "sheet", "adv", "disadv"],
        partyClasses: [],
        selfFeatures: []
    },
    "effects-exhaustion-2024": {
        key: "effects-exhaustion-2024",
        tier: "rules",
        isRulePreference: true,
        timing: ROLL_TIMING.ALWAYS,
        name: "Exhaustion 2024",
        tone: "debuff",
        type: "bool",
        default: false,
        title: "Effect: Exhaustion 2024",
        description: "Subtract 2 per exhaustion level from attacks, checks, initiative and saves.",
        tags: ["exhaustion", "2024", "debuff", "penalty", "condition"],
        partyClasses: [],
        selfFeatures: []
    },
    "effects-exhaustion-2014": {
        key: "effects-exhaustion-2014",
        tier: "rules",
        isRulePreference: true,
        timing: ROLL_TIMING.ALWAYS,
        name: "Exhaustion 2014",
        tone: "debuff",
        type: "bool",
        default: false,
        title: "Effect: Exhaustion 2014",
        description: "Apply disadvantage to checks, initiative and death saves from level 1, and to attacks and other saves from level 3.",
        tags: ["exhaustion", "2014", "debuff", "disadv", "disadvantage", "condition"],
        partyClasses: [],
        selfFeatures: []
    }
};

const CONDITION_ROLL_EFFECTS = {
    Poisoned: {
        name: "Poisoned",
        tone: "condition",
        timing: ROLL_TIMING.ALWAYS,
        advantage: "disadvantage",
        rules: [{ scopes: ["attack", "check", "initiative"] }],
        tags: ["poisoned", "condition", "debuff", "disadv", "disadvantage", "attack", "check", "skill", "initiative"],
        partyClasses: [],
        selfFeatures: []
    },
    Frightened: {
        name: "Frightened",
        tone: "condition",
        timing: ROLL_TIMING.ALWAYS,
        advantage: "disadvantage",
        rules: [{ scopes: ["attack", "check", "initiative"] }],
        tags: ["frightened", "fear", "condition", "debuff", "disadv", "disadvantage", "attack", "check", "skill", "initiative"],
        partyClasses: [],
        selfFeatures: []
    },
    Restrained: {
        name: "Restrained",
        tone: "condition",
        timing: ROLL_TIMING.ALWAYS,
        advantage: "disadvantage",
        rules: [{ scopes: ["attack"] }, { scopes: ["save"], ability: "DEX" }],
        tags: ["restrained", "condition", "debuff", "disadv", "disadvantage", "attack", "dex", "dexterity", "save", "saving throw"],
        partyClasses: [],
        selfFeatures: []
    },
    Blinded: {
        name: "Blinded",
        tone: "condition",
        timing: ROLL_TIMING.ALWAYS,
        advantage: "disadvantage",
        rules: [{ scopes: ["attack"] }],
        tags: ["blinded", "blind", "condition", "debuff", "disadv", "disadvantage", "attack"],
        partyClasses: [],
        selfFeatures: []
    },
    Prone: {
        name: "Prone",
        tone: "condition",
        timing: ROLL_TIMING.ALWAYS,
        advantage: "disadvantage",
        rules: [{ scopes: ["attack"] }],
        tags: ["prone", "condition", "debuff", "disadv", "disadvantage", "attack"],
        partyClasses: [],
        selfFeatures: []
    },
    Invisible: {
        name: "Invisible",
        tone: "buff",
        timing: ROLL_TIMING.ALWAYS,
        advantage: "advantage",
        rules: [{ scopes: ["attack"] }],
        tags: ["invisible", "invisibility", "condition", "buff", "adv", "advantage", "attack"],
        partyClasses: [],
        selfFeatures: []
    }
};

function getBardicDie(settings) {
    const entry = ROLL_EFFECT_REGISTRY["effects-bardic-inspiration"];
    const die = settings?.[entry.dieSettingKey];
    return Object.hasOwn(entry.dieChoices, die) ? die : entry.dieDefault;
}

function normalizeEffectAbility(value) {
    if (typeof value !== "string") return "";
    const token = value.trim().split(/\s+/)[0].toLowerCase();
    const map = {
        str: "STR", strength: "STR",
        dex: "DEX", dexterity: "DEX",
        con: "CON", constitution: "CON",
        int: "INT", intelligence: "INT",
        wis: "WIS", wisdom: "WIS",
        cha: "CHA", charisma: "CHA"
    };
    return map[token] || "";
}

function normalizeEffectBonus(value) {
    if (typeof value === "number" && Number.isFinite(value) && value !== 0) {
        return value > 0 ? `+${Math.trunc(value)}` : `${Math.trunc(value)}`;
    }
    if (typeof value !== "string") return "";
    const trimmed = value.trim().replace(/\u2212/g, "-");
    if (!trimmed) return "";
    const compact = trimmed.replace(/\s+/g, "");
    if (!/^[+-]?(?:\d*d[1-9]\d*|\d+)(?:[+-](?:\d*d[1-9]\d*|\d+))*$/i.test(compact)) {
        return "";
    }
    const normalized = compact.replace(/D/g, "d");
    return (normalized[0] === "+" || normalized[0] === "-") ? normalized : `+${normalized}`;
}

function normalizeCustomRollEffect(raw, index = 0) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const id = (typeof raw.id === "string" && raw.id.trim())
        ? raw.id.trim().slice(0, 64)
        : `custom-${index}`;
    const name = (typeof raw.name === "string" && raw.name.trim())
        ? raw.name.trim().slice(0, 64)
        : "Custom Effect";
    const enabled = Boolean(raw.enabled);
    const bonus = normalizeEffectBonus(raw.bonus);
    const advantage = (raw.advantage === "advantage" || raw.advantage === "disadvantage")
        ? raw.advantage
        : "none";
    const rawScopes = Array.isArray(raw.scopes) ? raw.scopes : [];
    const scopes = [];
    for (const s of rawScopes) {
        if (typeof s === "string" && ROLL_EFFECT_SCOPES.includes(s) && !scopes.includes(s)) {
            scopes.push(s);
        }
    }
    const ability = normalizeEffectAbility(raw.ability);
    const skill = typeof raw.skill === "string" ? raw.skill.trim().slice(0, 48) : "";
    const damageType = typeof raw.damageType === "string" ? raw.damageType.trim().slice(0, 32) : "";
    const oneShot = Boolean(raw.oneShot);
    const validTimings = [ROLL_TIMING.ALWAYS, ROLL_TIMING.BEFORE, ROLL_TIMING.EITHER, ROLL_TIMING.AFTER];
    const timing = validTimings.includes(raw.timing) ? raw.timing : ROLL_TIMING.ALWAYS;
    return {
        id,
        name,
        enabled,
        bonus,
        advantage,
        scopes,
        ability,
        skill,
        damageType,
        oneShot,
        timing
    };
}

function normalizeCustomRollEffects(list) {
    if (!Array.isArray(list)) return [];
    const seenIds = new Set();
    const out = [];
    for (let i = 0; i < list.length; i++) {
        const normalized = normalizeCustomRollEffect(list[i], i);
        if (!normalized) continue;
        if (seenIds.has(normalized.id)) continue;
        seenIds.add(normalized.id);
        out.push(normalized);
    }
    return out;
}

function buildRollEffectCharacterSettings() {
    const out = {};
    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (entry.type === "combobox") {
            out[entry.key] = {
                title: entry.title,
                description: entry.description,
                type: "combobox",
                default: entry.default,
                choices: { ...entry.choices }
            };
        } else {
            const def = {
                title: entry.title,
                description: entry.description,
                type: "bool",
                default: Boolean(entry.default)
            };
            if (entry.lockKey) {
                def.lock = entry.lockKey;
            }
            out[entry.key] = def;
        }
        if (entry.lockKey) {
            out[entry.lockKey] = {
                type: "bool",
                default: false,
                hidden: true
            };
        }
        if (entry.dieSettingKey) {
            out[entry.dieSettingKey] = {
                title: `${entry.name} Die`,
                description: `Die size used for ${entry.name}.`,
                type: "combobox",
                default: entry.dieDefault,
                choices: { ...entry.dieChoices }
            };
        }
        if (entry.bonusSettingKey) {
            out[entry.bonusSettingKey] = {
                title: `${entry.name} Bonus`,
                description: `Flat bonus used for ${entry.name}.`,
                type: "combobox",
                default: entry.bonusDefault,
                choices: { ...entry.bonusChoices }
            };
        }
        if (entry.signSettingKey) {
            out[entry.signSettingKey] = {
                title: `${entry.name} Modifier`,
                description: `Bonus or penalty die used for ${entry.name}.`,
                type: "combobox",
                default: entry.signDefault,
                choices: { ...entry.signChoices }
            };
        }
        if (entry.statSettingKey) {
            out[entry.statSettingKey] = {
                title: `${entry.name} Ability`,
                description: `Ability affected by ${entry.name}.`,
                type: "combobox",
                default: entry.statDefault,
                choices: { ...ROLL_EFFECT_ABILITY_NAMES }
            };
        }
    }
    out["effects-remind-mode"] = {
        title: "Roll Effects Reminder Timing",
        description: "Choose whether optional 5e roll effects prompt before rolling, remind after rolling, or auto-apply.",
        type: "combobox",
        default: REMIND_MODES.PROMPT,
        choices: {
            [REMIND_MODES.PROMPT]: "Remind me (5e timing)",
            [REMIND_MODES.AFTER_ONLY]: "Post-roll reminders only",
            [REMIND_MODES.AUTO]: "Auto-apply all (no prompts)"
        }
    };
    out["effects-manual-conditions"] = {
        type: "array",
        default: [],
        hidden: true
    };
    out["effects-custom"] = {
        type: "array",
        default: [],
        hidden: true
    };
    out["effects-pinned"] = {
        description: "Pinned roll effect IDs shown at the top of the Roll Effects popover.",
        type: "array",
        hidden: true,
        default: []
    };
    out["effects-party-classes"] = {
        description: "Party classes whose shared roll buffs are promoted in the Roll Effects popover.",
        type: "array",
        hidden: true,
        default: []
    };
    return out;
}

const LEGACY_ROLL_EFFECT_KEYS = [
    "effects-exhaustion-2024",
    "effects-exhaustion-2014",
    "effects-bless",
    "effects-bane",
    "effects-enlarge",
    "effects-reduce"
];

function isExpandedRollEffectSetting(key) {
    return key.startsWith("effects-") && !LEGACY_ROLL_EFFECT_KEYS.includes(key);
}

function getPopupEffectSettingKeys(enabled = false) {
    if (!enabled) return LEGACY_ROLL_EFFECT_KEYS;
    const keys = [
        "effects-remind-mode",
        "effects-auto-conditions",
        "effects-exhaustion-2024",
        "effects-exhaustion-2014"
    ];
    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (entry.isRulePreference) continue;
        keys.push(entry.key);
        if (entry.dieSettingKey) keys.push(entry.dieSettingKey);
        if (entry.bonusSettingKey) keys.push(entry.bonusSettingKey);
        if (entry.signSettingKey) keys.push(entry.signSettingKey);
        if (entry.statSettingKey) keys.push(entry.statSettingKey);
    }
    return keys;
}
