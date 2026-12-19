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
        getBonus: (s) => {
            const die = ["1d6", "1d8", "1d10", "1d12"].includes(s?.["effects-bardic-inspiration-die"])
                ? s["effects-bardic-inspiration-die"]
                : "1d6";
            return `+${die}`;
        },
        shortLabel: (s) => {
            const die = ["1d6", "1d8", "1d10", "1d12"].includes(s?.["effects-bardic-inspiration-die"])
                ? s["effects-bardic-inspiration-die"]
                : "1d6";
            return `Bardic ${die}`;
        }
    },
    "effects-guidance": {
        key: "effects-guidance",
        tier: "core",
        name: "Guidance",
        tone: "buff",
        type: "bool",
        default: false,
        title: "Effect: Guidance (Apply to next check only, unless locked)",
        description: "Add 1d4 to one ability check or initiative roll.",
        oneShot: true,
        lockKey: "effects-guidance-lock",
        timing: ROLL_TIMING.EITHER,
        timingNote: "Before or after check (2014); lock for 2024 ongoing skill",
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
        description: "Add a flat bonus (+1 to +5) to saving throws while conscious.",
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
        timingNote: "Before or after save (2014)",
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
        timingNote: "Once/turn, before or after roll (before outcome)",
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
        description: "Subtract 1d4 from the next saving throw.",
        oneShot: true,
        lockKey: "effects-mind-sliver-lock",
        timing: ROLL_TIMING.ALWAYS,
        timingNote: "Applies automatically to next saving throw",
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
        description: "Gain advantage on Strength checks and Strength saving throws. Enlarged weapons deal 1d4 extra damage.",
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
        description: "Until the spell ends, the target also has disadvantage on Strength checks and Strength saving throws. While these weapons are reduced, the target's attacks with them deal 1d4 less damage (this can't reduce the damage below 1).",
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
        description: "Add +10 to Dexterity (Stealth) checks.",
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
        description: "Weapon attacks deal an extra 1d4 Radiant damage.",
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
        description: "Use your reaction to add your Intelligence modifier (+1 to +5) to an ability check or saving throw.",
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
        description: "Add 2d4 to a failed saving throw or missed attack roll.",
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
        description: "Add 1d10 to an ability check or saving throw.",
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
        description: "Applies 2024 rules for exhaustion. This condition is cumulative and effects all D20 rolls applying a -2 * exhaustion level modifier to the roll.",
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
        description: "Applies 2014 rules for exhaustion. This condition is cumulative and applies disadvantage on ability checks at exhaustion >= 1 and disadvantage on attacks and saving throws on exhaustion >= 3.",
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

function getRollScopeFromRequest(request) {
    if (!request || !request.type) return null;
    if (request.type === "attack" || request.type === "spell-attack") {
        if (request.rollAttack === false || !request["to-hit"]) return null;
        return "attack";
    }
    if (request.type === "saving-throw") return "save";
    if (request.type === "death-save") return "death-save";
    if (request.type === "ability" || request.type === "skill") return "check";
    if (request.type === "initiative") return "initiative";
    return null;
}

function getRequestAbility(request) {
    if (!request) return "";
    const direct = normalizeEffectAbility(request.ability);
    if (direct) return direct;
    if (request.skill && ROLL_EFFECT_SKILL_ABILITIES[request.skill]) {
        return ROLL_EFFECT_SKILL_ABILITIES[request.skill];
    }
    if (request.type === "initiative") {
        return "DEX";
    }
    return normalizeEffectAbility(request.name);
}

function applyOptionKeyModifiers(rawSettings = {}, keyModifiers = null) {
    const merged = { ...(rawSettings || {}) };
    if (!keyModifiers || typeof keyModifiers !== "object") {
        return merged;
    }
    for (const [modKey, active] of Object.entries(keyModifiers)) {
        if (!active || !modKey.startsWith("option-")) continue;
        const settingKey = modKey.slice("option-".length);
        if (!settingKey) continue;
        const entry = ROLL_EFFECT_REGISTRY[settingKey];
        if (entry && entry.type === "combobox") continue;
        const current = merged[settingKey];
        if (current === undefined || typeof current === "boolean") {
            merged[settingKey] = !Boolean(current);
        }
    }
    return merged;
}

function matchesScopeRule(rule, ctx) {
    if (!rule || !Array.isArray(rule.scopes) || !rule.scopes.includes(ctx.scope)) {
        return false;
    }
    if (rule.ability && rule.ability !== ctx.ability) {
        return false;
    }
    if (rule.skill && rule.skill.toLowerCase() !== (ctx.skill || "").toLowerCase()) {
        return false;
    }
    return true;
}

function matchesEffectEntry(entry, ctx, settings) {
    if (entry.rules) {
        return entry.rules.some(rule => matchesScopeRule(rule, ctx));
    }
    if (!Array.isArray(entry.scopes)) return false;
    const ability = entry.getAbility ? entry.getAbility(settings) : (entry.ability || "");
    return matchesScopeRule({ scopes: entry.scopes, ability, skill: entry.skill || "" }, ctx);
}

function getCanonicalConditions(characterSettings, characterState) {
    const rawSheet = characterState?.conditions;
    const autoApply = Boolean(characterSettings?.["effects-auto-conditions"]);
    const rawManual = characterSettings?.["effects-manual-conditions"];

    const active = new Map();
    const register = (condName, source) => {
        if (typeof condName !== "string") return;
        const trimmed = condName.trim().toLowerCase();
        const canonicalKey = Object.keys(CONDITION_ROLL_EFFECTS).find(k => k.toLowerCase() === trimmed);
        if (!canonicalKey) return;
        const existing = active.get(canonicalKey) || { name: canonicalKey, fromSheet: false, fromManual: false };
        if (source === "sheet") existing.fromSheet = true;
        if (source === "manual") existing.fromManual = true;
        active.set(canonicalKey, existing);
    };

    if (autoApply && Array.isArray(rawSheet)) {
        for (const c of rawSheet) register(c, "sheet");
    }
    if (Array.isArray(rawManual)) {
        for (const c of rawManual) register(c, "manual");
    }
    return active;
}

function getEffectTimingNote(effect, version) {
    if (Number(version) === 2024 && effect?.timingNote2024) {
        return effect.timingNote2024;
    }
    if (effect?.timingNote) {
        return effect.timingNote;
    }
    switch (effect?.timing) {
        case ROLL_TIMING.BEFORE:
            return "Decide before rolling";
        case ROLL_TIMING.EITHER:
            return "Decide before or after rolling";
        case ROLL_TIMING.AFTER:
            return "Decide after rolling";
        case ROLL_TIMING.ALWAYS:
        default:
            return "Applies automatically";
    }
}

function partitionD20RollEffects(request, effectiveSettings = {}, rawSettings = null, characterState = {}) {
    const settings = effectiveSettings || {};
    const raw = rawSettings || settings;
    const rawRemind = settings["effects-remind-mode"];
    const remindMode = [REMIND_MODES.PROMPT, REMIND_MODES.AFTER_ONLY, REMIND_MODES.AUTO].includes(rawRemind)
        ? rawRemind
        : REMIND_MODES.PROMPT;

    const out = {
        remindMode,
        autoIncludeKeys: [],
        beforePrompt: [],
        afterReminder: []
    };

    const scope = getRollScopeFromRequest(request);
    if (!scope) return out;

    const ctx = {
        scope,
        ability: getRequestAbility(request),
        skill: typeof request?.skill === "string" ? request.skill.trim() : ""
    };
    const version = Number(characterState?.version ?? request?.character?.version ?? 2014) || 2014;

    const routeItem = (item, { isAuto }) => {
        if (isAuto) {
            out.autoIncludeKeys.push(item.key);
            return;
        }
        if ((item.timing === ROLL_TIMING.BEFORE || item.timing === ROLL_TIMING.EITHER) && remindMode === REMIND_MODES.PROMPT) {
            out.beforePrompt.push(item);
        } else {
            out.afterReminder.push(item);
        }
    };

    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (entry.isRulePreference) continue;
        const active = entry.isActive ? entry.isActive(settings) : Boolean(settings[entry.key]);
        if (!active) continue;
        if (!matchesEffectEntry(entry, ctx, settings)) continue;

        const timing = entry.timing || ROLL_TIMING.ALWAYS;
        const locked = Boolean(entry.lockKey && settings[entry.lockKey]);
        const isHeldHotkey = Boolean(!raw[entry.key] && settings[entry.key]);
        const bonus = entry.getBonus ? entry.getBonus(settings) : (entry.bonus || "");
        const label = entry.getLabel ? entry.getLabel(settings) : entry.name;
        const shortLabel = entry.shortLabel ? entry.shortLabel(settings) : label;
        const timingNote = getEffectTimingNote(entry, version);

        const isAuto = (
            locked ||
            timing === ROLL_TIMING.ALWAYS ||
            remindMode === REMIND_MODES.AUTO ||
            (timing === ROLL_TIMING.BEFORE && remindMode === REMIND_MODES.AFTER_ONLY) ||
            isHeldHotkey
        );

        routeItem({
            kind: "builtin",
            id: entry.key,
            key: entry.key,
            label,
            shortLabel,
            bonus,
            advantage: entry.advantage || "none",
            timing,
            timingNote,
            defaultChecked: timing === ROLL_TIMING.BEFORE,
            canDecideAfter: timing === ROLL_TIMING.EITHER,
            oneShot: Boolean(entry.oneShot),
            lockKey: entry.lockKey || "",
            consumesOnUse: Boolean(entry.oneShot && !locked && raw[entry.key])
        }, { isAuto });
    }

    const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
    for (const custom of customEffects) {
        if (!custom.enabled) continue;
        const d20Scopes = custom.scopes.filter(s => s !== "damage");
        if (!matchesScopeRule({ scopes: d20Scopes, ability: custom.ability, skill: custom.skill }, ctx)) {
            continue;
        }
        if (!custom.bonus && custom.advantage === "none") continue;

        const timing = custom.timing || ROLL_TIMING.ALWAYS;
        const timingNote = getEffectTimingNote({ timing }, version);
        const detail = custom.bonus || (custom.advantage === "advantage" ? "(Adv)" : custom.advantage === "disadvantage" ? "(Dis)" : "");
        const shortLabel = detail ? `${custom.name} ${detail}` : custom.name;

        const isAuto = (
            timing === ROLL_TIMING.ALWAYS ||
            remindMode === REMIND_MODES.AUTO ||
            (timing === ROLL_TIMING.BEFORE && remindMode === REMIND_MODES.AFTER_ONLY)
        );

        routeItem({
            kind: "custom",
            id: custom.id,
            key: custom.id,
            label: custom.name,
            shortLabel,
            bonus: custom.bonus,
            advantage: custom.advantage,
            timing,
            timingNote,
            defaultChecked: timing === ROLL_TIMING.BEFORE,
            canDecideAfter: timing === ROLL_TIMING.EITHER,
            oneShot: Boolean(custom.oneShot),
            lockKey: "",
            consumesOnUse: Boolean(custom.oneShot)
        }, { isAuto });
    }

    out.beforePrompt.sort((a, b) => (a.defaultChecked === b.defaultChecked ? 0 : a.defaultChecked ? -1 : 1));
    return out;
}

function buildPostRollAction(item, rollContext = {}) {
    const rawSettings = rollContext?.rawSettings || {};
    const rollLabel = rollContext?.rollLabel ? String(rollContext.rollLabel).trim() : "";
    const rollName = rollLabel ? `${item.label} (${rollLabel})` : item.label;

    const lockKey = item.lockKey || (item.kind === "builtin" ? ROLL_EFFECT_REGISTRY[item.key]?.lockKey : "");
    let consumedPatch = {};
    if (item.consumesOnUse && !(lockKey && rawSettings[lockKey])) {
        if (item.kind === "builtin") {
            consumedPatch = buildConsumedEffectsPatch(rawSettings, [item.key], []);
        } else if (item.kind === "custom") {
            consumedPatch = buildConsumedEffectsPatch(rawSettings, [], [item.id]);
        }
    }

    if (item.bonus) {
        const formula = item.bonus.startsWith("+") ? item.bonus.slice(1) : item.bonus;
        const hasDice = /d\d+/i.test(item.bonus);
        return {
            actionType: "bonus",
            formula,
            rollName,
            buttonLabel: hasDice ? `Roll ${item.bonus}` : `Apply ${item.bonus}`,
            consumedPatch
        };
    }

    const rerollFormula = (typeof rollContext?.rerollFormula === "string" && rollContext.rerollFormula.trim())
        ? rollContext.rerollFormula.trim()
        : "1d20";
    return {
        actionType: "reroll",
        formula: rerollFormula,
        rollName: rollLabel ? `${item.label} Reroll (${rollLabel})` : `${item.label} Reroll`,
        buttonLabel: "Reroll",
        consumedPatch
    };
}

function resolveD20RollEffects(request, characterSettings = {}, characterState = {}, options = {}) {
    const settings = characterSettings || {};
    const excluded = options?.excludedEffectIds instanceof Set
        ? options.excludedEffectIds
        : new Set(
            typeof options?.excludedEffectIds?.[Symbol.iterator] === "function"
                ? Array.from(options.excludedEffectIds)
                : []
        );
    const rawSettings = options?.rawSettings || null;
    const scope = getRollScopeFromRequest(request);
    const result = {
        bonusTerms: [],
        rollBonus: "",
        advantageSources: [],
        disadvantageSources: [],
        advantageDelta: "none",
        appliedLabels: [],
        consumedSettings: [],
        consumedCustomIds: []
    };
    if (!scope) return result;

    const ctx = {
        scope,
        ability: getRequestAbility(request),
        skill: typeof request?.skill === "string" ? request.skill.trim() : ""
    };

    const addLabel = (label) => {
        if (label && !result.appliedLabels.includes(label)) {
            result.appliedLabels.push(label);
        }
    };

    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (entry.isRulePreference) continue;
        if (excluded.has(entry.key)) continue;
        const active = entry.isActive ? entry.isActive(settings) : Boolean(settings[entry.key]);
        if (!active) continue;
        if (!matchesEffectEntry(entry, ctx, settings)) continue;

        const bonus = entry.getBonus ? entry.getBonus(settings) : (entry.bonus || "");
        if (bonus) {
            result.bonusTerms.push(bonus);
        }
        if (entry.advantage === "advantage") {
            result.advantageSources.push(entry.name);
        } else if (entry.advantage === "disadvantage") {
            result.disadvantageSources.push(entry.name);
        }
        const label = entry.getLabel ? entry.getLabel(settings) : entry.name;
        addLabel(label);

        const storedActive = !rawSettings || Boolean(rawSettings[entry.key]);
        if (entry.oneShot && !settings[entry.lockKey] && storedActive && !result.consumedSettings.includes(entry.key)) {
            result.consumedSettings.push(entry.key);
        }
    }

    // 2024 exhaustion takes precedence over 2014 if both are enabled
    const exhaustion = Number(characterState?.exhaustion ?? request?.character?.exhaustion ?? 0) || 0;
    if (exhaustion > 0) {
        if (settings["effects-exhaustion-2024"]) {
            result.bonusTerms.push(`-${exhaustion * 2}`);
            addLabel(`Exhaustion (${exhaustion})`);
        } else if (settings["effects-exhaustion-2014"]) {
            const applies2014 =
                (["attack", "save"].includes(scope) && exhaustion >= 3) ||
                (["check", "initiative", "death-save"].includes(scope) && exhaustion >= 1);
            if (applies2014) {
                result.disadvantageSources.push(`Exhaustion (${exhaustion})`);
                addLabel(`Exhaustion (${exhaustion})`);
            }
        }
    }

    // Merge D&D Beyond sheet auto-conditions with manual overrides
    const effectiveState = {
        conditions: characterState?.conditions ?? request?.character?.conditions ?? []
    };
    const activeConditions = getCanonicalConditions(settings, effectiveState);
    for (const [condName] of activeConditions) {
        const condDef = CONDITION_ROLL_EFFECTS[condName];
        if (!condDef) continue;
        if (!matchesEffectEntry(condDef, ctx, settings)) continue;
        if (condDef.advantage === "advantage") {
            result.advantageSources.push(condDef.name);
        } else if (condDef.advantage === "disadvantage") {
            result.disadvantageSources.push(condDef.name);
        }
        addLabel(condDef.name);
    }

    const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
    for (const custom of customEffects) {
        if (!custom.enabled) continue;
        if (excluded.has(custom.id)) continue;
        const d20Scopes = custom.scopes.filter(s => s !== "damage");
        if (!matchesScopeRule({ scopes: d20Scopes, ability: custom.ability, skill: custom.skill }, ctx)) {
            continue;
        }
        let applied = false;
        if (custom.bonus) {
            result.bonusTerms.push(custom.bonus);
            applied = true;
        }
        if (custom.advantage === "advantage") {
            result.advantageSources.push(custom.name);
            applied = true;
        } else if (custom.advantage === "disadvantage") {
            result.disadvantageSources.push(custom.name);
            applied = true;
        }
        if (applied) {
            addLabel(custom.name);
            if (custom.oneShot && !result.consumedCustomIds.includes(custom.id)) {
                result.consumedCustomIds.push(custom.id);
            }
        }
    }

    result.rollBonus = result.bonusTerms.join(" ");
    if (result.advantageSources.length > 0 && result.disadvantageSources.length > 0) {
        result.advantageDelta = "cancel";
    } else if (result.advantageSources.length > 0) {
        result.advantageDelta = "advantage";
    } else if (result.disadvantageSources.length > 0) {
        result.advantageDelta = "disadvantage";
    }

    return result;
}

function applyResolvedAdvantage(request, advantageDelta, { manualOverride = false } = {}) {
    if (!request || manualOverride || !advantageDelta || advantageDelta === "none") {
        return request ? request.advantage : undefined;
    }
    const RT = typeof RollType !== "undefined" ? RollType : {
        NORMAL: 0,
        DOUBLE: 1,
        QUERY: 2,
        ADVANTAGE: 3,
        DISADVANTAGE: 4,
        THRICE: 5,
        SUPER_ADVANTAGE: 6,
        SUPER_DISADVANTAGE: 7,
        OVERRIDE_ADVANTAGE: 8,
        OVERRIDE_DISADVANTAGE: 9
    };
    const current = request.advantage === undefined ? RT.NORMAL : request.advantage;
    if ([RT.QUERY, RT.DOUBLE, RT.THRICE].includes(current)) {
        return current;
    }
    const hasExistingAdv = [RT.ADVANTAGE, RT.OVERRIDE_ADVANTAGE, RT.SUPER_ADVANTAGE].includes(current);
    const hasExistingDisadv = [RT.DISADVANTAGE, RT.OVERRIDE_DISADVANTAGE, RT.SUPER_DISADVANTAGE].includes(current);

    if (advantageDelta === "cancel") {
        request.advantage = RT.NORMAL;
    } else if (advantageDelta === "advantage") {
        if (hasExistingDisadv) {
            request.advantage = RT.NORMAL;
        } else if (!hasExistingAdv) {
            request.advantage = RT.ADVANTAGE;
        }
    } else if (advantageDelta === "disadvantage") {
        if (hasExistingAdv) {
            request.advantage = RT.NORMAL;
        } else if (!hasExistingDisadv) {
            request.advantage = RT.DISADVANTAGE;
        }
    }
    return request.advantage;
}

function resolveDamageRollEffects(attackContext = {}, characterSettings = {}) {
    const settings = characterSettings || {};
    const ctx = {
        name: attackContext.name || "",
        attackSource: attackContext.attackSource || attackContext.attack_source || "",
        attackType: attackContext.attackType || attackContext.properties?.["Attack Type"] || "",
        properties: attackContext.properties || {},
        damageTypes: Array.isArray(attackContext.damageTypes) ? attackContext.damageTypes : null
    };
    const hasNonHealingDamage = !ctx.damageTypes || ctx.damageTypes.length === 0 ||
        ctx.damageTypes.some(t => !["Healing", "Temp HP"].includes(t));

    const result = {
        damages: [],
        consumedSettings: [],
        consumedCustomIds: []
    };
    if (!hasNonHealingDamage) return result;

    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (!entry.damage) continue;
        if (!settings[entry.key]) continue;
        if (!entry.damage.matches(ctx)) continue;
        result.damages.push({
            formula: entry.damage.formula,
            type: entry.damage.type,
            label: entry.name
        });
        if (entry.oneShot && !settings[entry.lockKey] && !result.consumedSettings.includes(entry.key)) {
            result.consumedSettings.push(entry.key);
        }
    }

    const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
    for (const custom of customEffects) {
        if (!custom.enabled) continue;
        if (!custom.scopes.includes("damage")) continue;
        if (!custom.bonus) continue;
        result.damages.push({
            formula: custom.bonus,
            type: custom.damageType || "Custom",
            label: custom.name
        });
        if (custom.oneShot && !result.consumedCustomIds.includes(custom.id)) {
            result.consumedCustomIds.push(custom.id);
        }
    }

    return result;
}

function getActiveRollEffectsSummary(characterSettings = {}, characterState = {}) {
    const settings = characterSettings || {};
    const items = [];

    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (entry.isRulePreference) continue;
        const active = entry.isActive ? entry.isActive(settings) : Boolean(settings[entry.key]);
        if (!active) continue;
        const rollFormula = entry.quickRoll && entry.getBonus ? entry.getBonus(settings).replace(/^\+/, "") : "";
        items.push({
            id: entry.key,
            kind: "effect",
            name: entry.name,
            label: entry.shortLabel ? entry.shortLabel(settings) : entry.name,
            tone: entry.getTone ? entry.getTone(settings) : (entry.tone || "buff"),
            settingKey: entry.key,
            lockKey: entry.lockKey || "",
            locked: entry.lockKey ? Boolean(settings[entry.lockKey]) : false,
            oneShot: Boolean(entry.oneShot),
            quickRoll: Boolean(entry.quickRoll),
            rollFormula
        });
    }

    const exhaustion = Number(characterState?.exhaustion ?? 0) || 0;
    if (exhaustion > 0) {
        if (settings["effects-exhaustion-2024"]) {
            items.push({
                id: "effects-exhaustion-2024",
                kind: "effect",
                name: "Exhaustion 2024",
                label: `Exhaustion ${exhaustion} (-${exhaustion * 2})`,
                tone: "debuff",
                settingKey: "effects-exhaustion-2024",
                lockKey: "",
                locked: false,
                oneShot: false,
                quickRoll: false,
                rollFormula: ""
            });
        } else if (settings["effects-exhaustion-2014"]) {
            items.push({
                id: "effects-exhaustion-2014",
                kind: "effect",
                name: "Exhaustion 2014",
                label: `Exhaustion ${exhaustion}`,
                tone: "debuff",
                settingKey: "effects-exhaustion-2014",
                lockKey: "",
                locked: false,
                oneShot: false,
                quickRoll: false,
                rollFormula: ""
            });
        }
    }

    const activeConditions = getCanonicalConditions(settings, characterState);
    for (const [condName, meta] of activeConditions) {
        const condDef = CONDITION_ROLL_EFFECTS[condName];
        items.push({
            id: `condition:${condName}`,
            kind: "condition",
            name: condName,
            label: condName,
            tone: condDef?.tone || "condition",
            conditionName: condName,
            fromSheet: meta.fromSheet,
            fromManual: meta.fromManual
        });
    }

    const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
    for (const custom of customEffects) {
        if (!custom.enabled) continue;
        const parts = [custom.name];
        if (custom.bonus) parts.push(custom.bonus);
        else if (custom.advantage === "advantage") parts.push("(Adv)");
        else if (custom.advantage === "disadvantage") parts.push("(Dis)");
        items.push({
            id: `custom:${custom.id}`,
            kind: "custom",
            customId: custom.id,
            name: custom.name,
            label: parts.join(" "),
            tone: custom.advantage === "disadvantage" || (custom.bonus && custom.bonus.startsWith("-")) ? "debuff" : "buff",
            oneShot: custom.oneShot
        });
    }

    return items;
}

function buildConsumedEffectsPatch(characterSettings = {}, consumedSettings = [], consumedCustomIds = []) {
    const patch = {};
    for (const key of consumedSettings || []) {
        const entry = ROLL_EFFECT_REGISTRY[key];
        if (entry && entry.type === "combobox") {
            patch[key] = entry.default;
        } else {
            patch[key] = false;
        }
    }
    if (Array.isArray(consumedCustomIds) && consumedCustomIds.length > 0) {
        const customEffects = normalizeCustomRollEffects(characterSettings?.["effects-custom"]);
        patch["effects-custom"] = customEffects.map(item =>
            consumedCustomIds.includes(item.id) ? { ...item, enabled: false } : item
        );
    }
    return patch;
}

function buildClearActiveEffectsPatch(characterSettings = {}) {
    const patch = {};
    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (entry.isRulePreference) continue;
        patch[entry.key] = entry.type === "combobox" ? entry.default : false;
    }
    patch["effects-manual-conditions"] = [];
    const customEffects = normalizeCustomRollEffects(characterSettings?.["effects-custom"]);
    patch["effects-custom"] = customEffects.map(item => ({ ...item, enabled: false }));
    return patch;
}

function _normalizeSearchText(value) {
    return String(value == null ? "" : value)
        .trim()
        .replace(/[\u2018\u2019\u201A\u201B\u2032\u02BC]/g, "'")
        .replace(/\s+/g, " ")
        .toLowerCase();
}

function normalizePinnedEffects(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        if (typeof item !== "string") continue;
        const trimmed = item.trim();
        if (!trimmed) continue;

        let canonical = "";
        if (trimmed.startsWith("condition:")) {
            const condRaw = trimmed.slice("condition:".length).trim().toLowerCase();
            const condKey = Object.keys(CONDITION_ROLL_EFFECTS).find(k => k.toLowerCase() === condRaw);
            if (!condKey) continue;
            canonical = `condition:${condKey}`;
        } else if (trimmed.startsWith("custom:")) {
            const customId = trimmed.slice("custom:".length).trim();
            if (!customId) continue;
            canonical = `custom:${customId}`;
        } else {
            const entry = ROLL_EFFECT_REGISTRY[trimmed];
            if (!entry || entry.isRulePreference) continue;
            canonical = entry.key;
        }

        if (!seen.has(canonical)) {
            seen.add(canonical);
            out.push(canonical);
        }
    }
    return out;
}

function normalizePartyClasses(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        if (typeof item !== "string") continue;
        const id = item.trim().toLowerCase();
        if (!id || !ROLL_EFFECT_PARTY_CLASSES[id]) continue;
        if (!seen.has(id)) {
            seen.add(id);
            out.push(id);
        }
    }
    return out;
}

function _matchesFeatureName(sheetFeature, targetFeature) {
    const normSheet = _normalizeSearchText(sheetFeature);
    const normTarget = _normalizeSearchText(targetFeature);
    if (!normSheet || !normTarget) return false;
    return (
        normSheet === normTarget ||
        normSheet.startsWith(`${normTarget} `) ||
        normSheet.startsWith(`${normTarget}:`) ||
        normSheet.endsWith(`: ${normTarget}`)
    );
}

function getSelfDetectedEffectKeys(characterState = {}) {
    const classFeatures = Array.isArray(characterState?.classFeatures) ? characterState.classFeatures : [];
    const feats = Array.isArray(characterState?.feats) ? characterState.feats : [];
    const allFeatures = [...classFeatures, ...feats].filter(f => typeof f === "string" && f.trim() !== "");
    if (allFeatures.length === 0) return [];

    const out = [];
    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (entry.isRulePreference) continue;
        if (!Array.isArray(entry.selfFeatures) || entry.selfFeatures.length === 0) continue;
        const matched = entry.selfFeatures.some(target =>
            allFeatures.some(sheetFeat => _matchesFeatureName(sheetFeat, target))
        );
        if (matched && !out.includes(entry.key)) {
            out.push(entry.key);
        }
    }
    return out;
}

function getPromotedRollEffects(characterSettings = {}, characterState = {}) {
    const settings = characterSettings || {};
    const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
    const customById = new Map(customEffects.map(c => [c.id, c]));
    const pinnedIds = normalizePinnedEffects(settings["effects-pinned"]);
    const selfKeys = getSelfDetectedEffectKeys(characterState);
    const partyClassIds = normalizePartyClasses(settings["effects-party-classes"]);
    const partyClassSet = new Set(partyClassIds);

    const byId = new Map();
    const ensureDescriptor = (base) => {
        const existing = byId.get(base.id);
        if (existing) return existing;
        const created = { ...base, reasons: [], partyLabels: [] };
        byId.set(base.id, created);
        return created;
    };
    const addReason = (desc, reason) => {
        if (!desc.reasons.includes(reason)) {
            desc.reasons.push(reason);
        }
    };

    for (const pinId of pinnedIds) {
        if (pinId.startsWith("condition:")) {
            const condName = pinId.slice("condition:".length);
            const desc = ensureDescriptor({ kind: "condition", id: pinId, conditionName: condName });
            addReason(desc, "pinned");
        } else if (pinId.startsWith("custom:")) {
            const customId = pinId.slice("custom:".length);
            if (!customById.has(customId)) continue;
            const desc = ensureDescriptor({ kind: "custom", id: pinId, customId });
            addReason(desc, "pinned");
        } else {
            const entry = ROLL_EFFECT_REGISTRY[pinId];
            if (!entry || entry.isRulePreference) continue;
            const desc = ensureDescriptor({ kind: "builtin", id: entry.key, key: entry.key });
            addReason(desc, "pinned");
        }
    }

    for (const key of selfKeys) {
        const entry = ROLL_EFFECT_REGISTRY[key];
        if (!entry || entry.isRulePreference) continue;
        const desc = ensureDescriptor({ kind: "builtin", id: entry.key, key: entry.key });
        addReason(desc, "self");
    }

    if (partyClassSet.size > 0) {
        for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
            if (entry.isRulePreference) continue;
            const matchingClasses = (entry.partyClasses || []).filter(cid => partyClassSet.has(cid));
            if (matchingClasses.length === 0) continue;
            const desc = ensureDescriptor({ kind: "builtin", id: entry.key, key: entry.key });
            addReason(desc, "party");
            for (const cid of matchingClasses) {
                const label = ROLL_EFFECT_PARTY_CLASSES[cid]?.label;
                if (label && !desc.partyLabels.includes(label)) {
                    desc.partyLabels.push(label);
                }
            }
        }
    }

    return Array.from(byId.values());
}

function _getActiveExhaustionKey(characterSettings = {}, characterState = {}) {
    const exhaustion = Number(characterState?.exhaustion ?? 0) || 0;
    if (exhaustion <= 0) return "";
    if (characterSettings?.["effects-exhaustion-2024"]) return "effects-exhaustion-2024";
    if (characterSettings?.["effects-exhaustion-2014"]) return "effects-exhaustion-2014";
    return "";
}

function isEffectItemActive(item, characterSettings = {}, characterState = {}) {
    if (!item || typeof item !== "object") return false;
    const settings = characterSettings || {};
    if (item.kind === "builtin") {
        const entry = ROLL_EFFECT_REGISTRY[item.key || item.id];
        if (!entry) return false;
        if (entry.isRulePreference) {
            return _getActiveExhaustionKey(settings, characterState) === entry.key;
        }
        return entry.isActive ? Boolean(entry.isActive(settings)) : Boolean(settings[entry.key]);
    }
    if (item.kind === "condition") {
        const condName = item.conditionName ||
            (typeof item.id === "string" && item.id.startsWith("condition:") ? item.id.slice("condition:".length) : "");
        if (!condName) return false;
        const activeConditions = getCanonicalConditions(settings, characterState);
        return activeConditions.has(condName);
    }
    if (item.kind === "custom") {
        const customId = item.customId ||
            (typeof item.id === "string" && item.id.startsWith("custom:") ? item.id.slice("custom:".length) : item.id);
        if (!customId) return false;
        const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
        return customEffects.some(c => c.id === customId && c.enabled);
    }
    return false;
}

function getActiveRollEffectItems(characterSettings = {}, characterState = {}) {
    const settings = characterSettings || {};
    const out = [];
    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (entry.isRulePreference) continue;
        const active = entry.isActive ? Boolean(entry.isActive(settings)) : Boolean(settings[entry.key]);
        if (active) {
            out.push({ kind: "builtin", id: entry.key, key: entry.key });
        }
    }
    const activeExhaustionKey = _getActiveExhaustionKey(settings, characterState);
    if (activeExhaustionKey) {
        out.push({ kind: "builtin", id: activeExhaustionKey, key: activeExhaustionKey });
    }
    const activeConditions = getCanonicalConditions(settings, characterState);
    for (const condName of Object.keys(CONDITION_ROLL_EFFECTS)) {
        if (activeConditions.has(condName)) {
            out.push({ kind: "condition", id: `condition:${condName}`, conditionName: condName });
        }
    }
    const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
    for (const custom of customEffects) {
        if (custom.enabled) {
            out.push({ kind: "custom", id: `custom:${custom.id}`, customId: custom.id, custom });
        }
    }
    return out;
}

function _getTimingSearchTerms(timing, version, item) {
    if (!timing) return [];
    const terms = [timing, getEffectTimingNote({ timing, ...item }, version)];
    if (timing === ROLL_TIMING.BEFORE) terms.push("before", "before roll");
    else if (timing === ROLL_TIMING.EITHER) terms.push("before / after", "before or after");
    else if (timing === ROLL_TIMING.AFTER) {
        terms.push("after", "after roll");
        if (item?.key === "effects-bardic-inspiration" && Number(version) === 2024) {
            terms.push("after fail (2024)");
        }
    } else if (timing === ROLL_TIMING.ALWAYS) {
        terms.push("always", "always (auto)");
    }
    return terms;
}

function _extractSearchWords(text) {
    const norm = _normalizeSearchText(text);
    if (!norm) return [];
    const spaceTokens = norm.split(/\s+/).filter(Boolean);
    const alphaTokens = norm.split(/[^a-z0-9']+/).filter(Boolean);
    const noAposTokens = norm.replace(/'/g, "").split(/[^a-z0-9]+/).filter(Boolean);
    return Array.from(new Set([...spaceTokens, ...alphaTokens, ...noAposTokens]));
}

function _scoreSearchCandidate(normalizedQuery, tokens, name, primaryFields, secondaryFields) {
    const normName = _normalizeSearchText(name);
    const normNameNoApos = normName.replace(/'/g, "");
    const primaryWords = _extractSearchWords(primaryFields.join(" "));
    const secondaryWords = _extractSearchWords(secondaryFields.join(" "));

    const tokenMatchesName = (tok) => normName.includes(tok) || normNameNoApos.includes(tok);
    const tokenMatchesPrimary = (tok) => primaryWords.some(w => w.startsWith(tok));
    const tokenMatchesSecondary = (tok) => secondaryWords.some(w => w.startsWith(tok));

    if (!tokens.every(tok => tokenMatchesName(tok) || tokenMatchesPrimary(tok) || tokenMatchesSecondary(tok))) {
        return 0;
    }

    const queryNoApos = normalizedQuery.replace(/'/g, "");
    if (normName === normalizedQuery || normNameNoApos === queryNoApos) {
        return 1000;
    }
    if (normName.startsWith(normalizedQuery) || normNameNoApos.startsWith(queryNoApos)) {
        return 800;
    }
    const nameWords = normName.split(/[^a-z0-9]+/).filter(Boolean);
    if (nameWords.some(w => w.startsWith(normalizedQuery) || w.startsWith(queryNoApos))) {
        return 700;
    }
    if (normName.includes(normalizedQuery) || normNameNoApos.includes(queryNoApos)) {
        return 650;
    }
    if (tokens.every(tok => tokenMatchesName(tok))) {
        return 600;
    }
    if (tokens.every(tok => tokenMatchesName(tok) || tokenMatchesPrimary(tok))) {
        return 400;
    }
    return 250;
}

function searchRollEffects(query, characterSettings = {}, characterState = {}, options = {}) {
    const settings = characterSettings || {};
    const activeOnly = Boolean(options?.activeOnly);
    const normalizedQuery = _normalizeSearchText(query);
    if (!normalizedQuery) {
        if (activeOnly) {
            return getActiveRollEffectItems(settings, characterState).map(item => ({ ...item, score: 0 }));
        }
        return [];
    }
    const tokens = normalizedQuery.split(" ").filter(Boolean);
    if (tokens.length === 0) {
        if (activeOnly) {
            return getActiveRollEffectItems(settings, characterState).map(item => ({ ...item, score: 0 }));
        }
        return [];
    }

    const version = Number(characterState?.version ?? 2014) || 2014;
    const results = [];

    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        const candidate = { kind: "builtin", id: entry.key, key: entry.key };
        if (activeOnly && !isEffectItemActive(candidate, settings, characterState)) continue;

        const scopes = [];
        if (Array.isArray(entry.scopes)) scopes.push(...entry.scopes);
        if (Array.isArray(entry.rules)) {
            for (const r of entry.rules) {
                if (Array.isArray(r.scopes)) scopes.push(...r.scopes);
                if (r.ability) scopes.push(r.ability, ROLL_EFFECT_ABILITY_NAMES[r.ability] || "");
            }
        }
        if (entry.ability) scopes.push(entry.ability, ROLL_EFFECT_ABILITY_NAMES[entry.ability] || "");
        if (entry.getAbility) {
            const ab = entry.getAbility(settings);
            if (ab) scopes.push(ab, ROLL_EFFECT_ABILITY_NAMES[ab] || "");
        }
        if (entry.skill) scopes.push(entry.skill);
        if (entry.damage) scopes.push("damage", entry.damage.formula || "", entry.damage.type || "");

        const bonusValues = [];
        if (entry.bonus) bonusValues.push(entry.bonus);
        if (entry.getBonus) bonusValues.push(entry.getBonus(settings));
        if (entry.choices) bonusValues.push(...Object.keys(entry.choices), ...Object.values(entry.choices));
        if (entry.dieChoices) bonusValues.push(...Object.keys(entry.dieChoices));
        if (entry.bonusChoices) bonusValues.push(...Object.keys(entry.bonusChoices));
        if (entry.signChoices) bonusValues.push(...Object.keys(entry.signChoices));
        if (entry.advantage) bonusValues.push(entry.advantage);

        const partyLabels = (entry.partyClasses || [])
            .map(cid => ROLL_EFFECT_PARTY_CLASSES[cid]?.label || cid);

        const primaryFields = [
            ...(entry.tags || []),
            ...partyLabels,
            ...scopes
        ];
        const secondaryFields = [
            entry.description || "",
            entry.title || "",
            entry.tone || "",
            ...bonusValues,
            ..._getTimingSearchTerms(entry.timing, version, entry)
        ];

        const score = _scoreSearchCandidate(normalizedQuery, tokens, entry.name, primaryFields, secondaryFields);
        if (score > 0) {
            results.push({ ...candidate, score });
        }
    }

    for (const [condName, condDef] of Object.entries(CONDITION_ROLL_EFFECTS)) {
        const candidate = { kind: "condition", id: `condition:${condName}`, conditionName: condName };
        if (activeOnly && !isEffectItemActive(candidate, settings, characterState)) continue;

        const scopes = [];
        for (const r of condDef.rules || []) {
            if (Array.isArray(r.scopes)) scopes.push(...r.scopes);
            if (r.ability) scopes.push(r.ability, ROLL_EFFECT_ABILITY_NAMES[r.ability] || "");
        }
        const primaryFields = [
            ...(condDef.tags || []),
            "condition",
            ...scopes
        ];
        const secondaryFields = [
            condDef.advantage || "",
            condDef.tone || "",
            ..._getTimingSearchTerms(condDef.timing, version, condDef)
        ];
        const score = _scoreSearchCandidate(normalizedQuery, tokens, condDef.name, primaryFields, secondaryFields);
        if (score > 0) {
            results.push({ ...candidate, score });
        }
    }

    const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
    for (const custom of customEffects) {
        const candidate = { kind: "custom", id: `custom:${custom.id}`, customId: custom.id, custom };
        if (activeOnly && !isEffectItemActive(candidate, settings, characterState)) continue;

        const advTags = custom.advantage === "advantage"
            ? ["advantage", "adv", "buff"]
            : custom.advantage === "disadvantage"
                ? ["disadvantage", "disadv", "debuff"]
                : [];
        const primaryFields = [
            "custom",
            ...custom.scopes,
            custom.ability,
            ROLL_EFFECT_ABILITY_NAMES[custom.ability] || "",
            custom.skill,
            custom.damageType,
            ...advTags
        ];
        const secondaryFields = [
            custom.bonus,
            custom.oneShot ? "one-shot 1x" : "",
            ..._getTimingSearchTerms(custom.timing, version, custom)
        ];
        const score = _scoreSearchCandidate(normalizedQuery, tokens, custom.name, primaryFields, secondaryFields);
        if (score > 0) {
            results.push({ ...candidate, score });
        }
    }

    results.sort((a, b) => b.score - a.score);
    return results;
}

const ROLL_EFFECT_SHORT_NAMES = {
    "effects-bless": "Bless",
    "effects-bane": "Bane",
    "effects-bardic-inspiration": "Bardic",
    "effects-guidance": "Guidance",
    "effects-aura-of-protection": "Aura",
    "effects-help": "Help",
    "effects-resistance": "Resistance",
    "effects-emboldening-bond": "Bond",
    "effects-mind-sliver": "Mind Sliver",
    "effects-enlarge": "Enlarge",
    "effects-reduce": "Reduce",
    "effects-cover": "Cover",
    "effects-synaptic-static": "Synaptic",
    "effects-boldness-elixir": "Boldness",
    "effects-pass-without-trace": "PWT",
    "effects-enhance-ability": "Enhance",
    "effects-hex-check": "Hex",
    "effects-vicious-mockery": "Vicious Mockery",
    "effects-dodge": "Dodge",
    "effects-gift-of-alacrity": "Alacrity",
    "effects-crusaders-mantle": "Mantle",
    "effects-flash-of-genius": "Flash",
    "effects-favored-by-the-gods": "Favored",
    "effects-dark-ones-own-luck": "Dark Luck",
    "effects-bend-luck": "Bend Luck"
};

function _getShortEffectName(key, fallbackName = "") {
    return ROLL_EFFECT_SHORT_NAMES[key] || fallbackName || key;
}

function _formatPreviewPromptBonus(bonus) {
    if (!bonus) return "";
    if (bonus.startsWith("+") && /d\d+/i.test(bonus)) {
        return `?${bonus.slice(1)}`;
    }
    return `?${bonus}`;
}

function _formatPreviewAutoText(shortName, bonus, advantage) {
    const advLabel = advantage === "advantage" ? "Adv" : advantage === "disadvantage" ? "Disadv" : "";
    if (bonus && advLabel) return `${bonus}/${advLabel} ${shortName}`;
    if (bonus) return `${bonus} ${shortName}`;
    if (advLabel) return `${advLabel} ${shortName}`;
    return shortName;
}

function _formatPreviewPromptText(item, shortName) {
    if (item.timing === ROLL_TIMING.BEFORE) {
        return `${_formatPreviewAutoText(shortName, item.bonus, item.advantage)} (before)`;
    }
    if (item.bonus) {
        return `${_formatPreviewPromptBonus(item.bonus)} ${shortName}`;
    }
    if (item.advantage === "advantage") return `?Adv ${shortName}`;
    if (item.advantage === "disadvantage") return `?Disadv ${shortName}`;
    return `?${shortName}`;
}

function _pushUniqueChip(list, seen, chip) {
    if (!chip || !chip.text) return;
    const key = `${chip.tone || ""}:${chip.text}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push(chip);
}

function getRollEffectsPreview(previewContext = {}, characterSettings = {}, characterState = {}, options = {}) {
    const ctxInput = previewContext && typeof previewContext === "object" ? previewContext : {};
    const rawSettings = characterSettings || {};
    const keyModifiers = options && options.keyModifiers ? options.keyModifiers : null;
    const settings = keyModifiers ? applyOptionKeyModifiers(rawSettings, keyModifiers) : rawSettings;
    const state = characterState || {};

    const normalizedAbility = normalizeEffectAbility(ctxInput.ability) ||
        (ctxInput.skill && ROLL_EFFECT_SKILL_ABILITIES[ctxInput.skill]) ||
        (ctxInput.type === "initiative" ? "DEX" : "");

    const request = {
        type: ctxInput.type || "",
        ability: normalizedAbility,
        skill: typeof ctxInput.skill === "string" ? ctxInput.skill.trim() : "",
        name: typeof ctxInput.name === "string" ? ctxInput.name.trim() : ""
    };
    if (ctxInput.rollAttack !== undefined) {
        request.rollAttack = ctxInput.rollAttack;
    }
    const rawToHit = ctxInput["to-hit"] !== undefined
        ? ctxInput["to-hit"]
        : (ctxInput.toHit !== undefined ? ctxInput.toHit : (ctxInput.rollAttack === true ? "+0" : ""));
    if (rawToHit) {
        request["to-hit"] = rawToHit === true ? "+0" : rawToHit;
    }

    const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
    const customById = new Map(customEffects.map(c => [c.id, c]));

    const bonusTerms = [];
    const optionalTerms = [];
    let advantageDelta = "none";
    const autoChips = [];
    const promptChips = [];
    const afterChips = [];
    const seenAuto = new Set();
    const seenPrompt = new Set();
    const seenAfter = new Set();

    const scope = getRollScopeFromRequest(request);
    if (scope) {
        const partition = partitionD20RollEffects(request, settings, rawSettings, state);
        const excludedEffectIds = new Set([
            ...partition.beforePrompt.map(item => item.id),
            ...partition.afterReminder.map(item => item.id)
        ]);
        const resolved = resolveD20RollEffects(request, settings, state, {
            excludedEffectIds,
            rawSettings
        });

        bonusTerms.push(...resolved.bonusTerms);
        advantageDelta = resolved.advantageDelta;
        for (const id of partition.autoIncludeKeys) {
            const entry = ROLL_EFFECT_REGISTRY[id];
            if (entry) {
                const shortName = _getShortEffectName(entry.key, entry.name);
                const bonus = entry.getBonus ? entry.getBonus(settings) : (entry.bonus || "");
                const tone = entry.getTone ? entry.getTone(settings) : (entry.tone || "buff");
                _pushUniqueChip(autoChips, seenAuto, {
                    text: _formatPreviewAutoText(shortName, bonus, entry.advantage || "none"),
                    tone
                });
                continue;
            }
            const custom = customById.get(id);
            if (custom) {
                const tone = (custom.advantage === "disadvantage" || (custom.bonus && custom.bonus.startsWith("-")))
                    ? "debuff"
                    : "buff";
                _pushUniqueChip(autoChips, seenAuto, {
                    text: _formatPreviewAutoText(custom.name, custom.bonus, custom.advantage),
                    tone
                });
            }
        }

        const exhaustion = Number(state?.exhaustion ?? 0) || 0;
        if (exhaustion > 0 && resolved.appliedLabels.includes(`Exhaustion (${exhaustion})`)) {
            if (settings["effects-exhaustion-2024"]) {
                _pushUniqueChip(autoChips, seenAuto, {
                    text: `-${exhaustion * 2} Exh`,
                    tone: "debuff"
                });
            } else if (settings["effects-exhaustion-2014"]) {
                _pushUniqueChip(autoChips, seenAuto, {
                    text: "Disadv Exh",
                    tone: "debuff"
                });
            }
        }

        const activeConditions = getCanonicalConditions(settings, state);
        for (const [condName] of activeConditions) {
            const condDef = CONDITION_ROLL_EFFECTS[condName];
            if (!condDef) continue;
            if (resolved.advantageSources.includes(condName)) {
                _pushUniqueChip(autoChips, seenAuto, {
                    text: `Adv ${condName}`,
                    tone: condDef.tone || "condition"
                });
            } else if (resolved.disadvantageSources.includes(condName)) {
                _pushUniqueChip(autoChips, seenAuto, {
                    text: `Disadv ${condName}`,
                    tone: condDef.tone || "condition"
                });
            }
        }

        for (const item of partition.beforePrompt) {
            optionalTerms.push((item.bonus || "") + "?");
            const shortName = item.kind === "builtin" ? _getShortEffectName(item.key, item.label) : item.label;
            _pushUniqueChip(promptChips, seenPrompt, {
                text: _formatPreviewPromptText(item, shortName),
                tone: item.timing === ROLL_TIMING.EITHER ? "either" : "before"
            });
        }

        for (const item of partition.afterReminder) {
            const shortName = item.kind === "builtin" ? _getShortEffectName(item.key, item.label) : item.label;
            _pushUniqueChip(afterChips, seenAfter, {
                text: _formatPreviewPromptText(item, shortName),
                tone: "after"
            });
        }
    }

    if (ctxInput.rollDamage) {
        const attackContext = {
            name: ctxInput.name || "",
            attackSource: ctxInput.attackSource || ctxInput.attack_source || (ctxInput.type === "spell-attack" ? "spell" : ""),
            attackType: ctxInput.attackType || ctxInput.properties?.["Attack Type"] || "",
            properties: ctxInput.properties || {},
            damageTypes: Array.isArray(ctxInput.damageTypes) ? ctxInput.damageTypes : undefined
        };
        const dmgResult = resolveDamageRollEffects(attackContext, settings);
        for (const dmg of dmgResult.damages) {
            bonusTerms.push(dmg.formula);
            const shortDmgName = dmg.label === "Crusader's Mantle" ? "Mantle" : dmg.label;
            const tone = dmg.formula.startsWith("-") ? "debuff" : "buff";
            _pushUniqueChip(autoChips, seenAuto, {
                text: `${dmg.formula} ${shortDmgName} dmg`,
                tone
            });
        }
    }

    const allChips = [...autoChips, ...promptChips, ...afterChips];
    const hasHints = allChips.length > 0;
    const tooltipText = allChips.map(c => c.text).join(" \u00B7 ");

    const sidebarParts = [];
    if (autoChips.length > 0) {
        sidebarParts.push(`Applies: ${autoChips.map(c => c.text).join(", ")}`);
    }
    if (promptChips.length > 0) {
        sidebarParts.push(`Ask before: ${promptChips.map(c => c.text).join(", ")}`);
    }
    if (afterChips.length > 0) {
        sidebarParts.push(`After roll: ${afterChips.map(c => c.text).join(", ")}`);
    }
    const sidebarText = sidebarParts.join(" | ");

    return {
        hasHints,
        bonusTerms,
        optionalTerms,
        advantageDelta,
        autoChips,
        promptChips,
        afterChips,
        tooltipText,
        sidebarText
    };
}

function getTargetedSheetHints(characterSettings = {}, characterState = {}) {
    const settings = characterSettings || {};
    const state = characterState || {};

    const savesBox = [];
    const attacksBox = [];
    const specificSaves = {};
    const specificSkills = {};
    const specificAbilities = {};
    const initiative = [];

    const addToMap = (map, key, badge) => {
        if (!key) return;
        if (!map[key]) map[key] = [];
        map[key].push(badge);
    };

    if (settings["effects-bless"]) {
        savesBox.push({ text: "+1d4 Bless", tone: "buff", title: "Bless: +1d4 to saving throws" });
        attacksBox.push({ text: "+1d4 Bless", tone: "buff", title: "Bless: +1d4 to attack rolls" });
    }
    if (settings["effects-bane"]) {
        savesBox.push({ text: "-1d4 Bane", tone: "debuff", title: "Bane: -1d4 to saving throws" });
        attacksBox.push({ text: "-1d4 Bane", tone: "debuff", title: "Bane: -1d4 to attack rolls" });
    }
    if (settings["effects-aura-of-protection"]) {
        const bonus = ROLL_EFFECT_REGISTRY["effects-aura-of-protection"].getBonus(settings);
        savesBox.push({ text: `${bonus} Aura`, tone: "buff", title: `Aura of Protection: ${bonus} to saving throws` });
    }
    if (settings["effects-resistance"]) {
        const text = settings["effects-resistance-lock"] ? "+1d4 Res" : "?1d4 Res";
        savesBox.push({ text, tone: "buff", title: "Resistance: +1d4 to saving throws" });
    }
    if (settings["effects-mind-sliver"]) {
        savesBox.push({ text: "-1d4 Mind Sliver", tone: "debuff", title: "Mind Sliver: -1d4 to next saving throw" });
    }
    if (settings["effects-boldness-elixir"]) {
        savesBox.push({ text: "+1d4 Boldness", tone: "buff", title: "Boldness Elixir: +1d4 to saving throws" });
        attacksBox.push({ text: "+1d4 Boldness", tone: "buff", title: "Boldness Elixir: +1d4 to attack rolls" });
    }
    if (settings["effects-crusaders-mantle"]) {
        attacksBox.push({ text: "+1d4 Mantle dmg", tone: "buff", title: "Crusader's Mantle: +1d4 Radiant weapon damage" });
    }
    if (settings["effects-vicious-mockery"]) {
        attacksBox.push({ text: "Disadv Vicious Mockery", tone: "debuff", title: "Vicious Mockery: Disadvantage on next attack roll" });
    }

    if (settings["effects-enlarge"]) {
        addToMap(specificSaves, "STR", { text: "A", tone: "buff", kind: "adv", title: "Enlarge: Advantage on Strength saving throws" });
        addToMap(specificAbilities, "STR", { text: "A", tone: "buff", kind: "adv", title: "Enlarge: Advantage on Strength ability checks" });
    }
    if (settings["effects-reduce"]) {
        addToMap(specificSaves, "STR", { text: "D", tone: "debuff", kind: "disadv", title: "Reduce: Disadvantage on Strength saving throws" });
        addToMap(specificAbilities, "STR", { text: "D", tone: "debuff", kind: "disadv", title: "Reduce: Disadvantage on Strength ability checks" });
    }
    if (settings["effects-dodge"]) {
        addToMap(specificSaves, "DEX", { text: "A", tone: "buff", kind: "adv", title: "Dodge: Advantage on Dexterity saving throws" });
    }
    if (ROLL_EFFECT_REGISTRY["effects-cover"].isActive(settings)) {
        const coverBonus = ROLL_EFFECT_REGISTRY["effects-cover"].getBonus(settings);
        const coverLabel = ROLL_EFFECT_REGISTRY["effects-cover"].getLabel(settings);
        addToMap(specificSaves, "DEX", { text: coverBonus, tone: "buff", kind: "bonus", title: `${coverLabel}: ${coverBonus} to Dexterity saving throws` });
    }
    if (settings["effects-synaptic-static"]) {
        attacksBox.push({ text: "-1d6 Synaptic", tone: "debuff", title: "Synaptic Static: -1d6 to attack rolls" });
        addToMap(specificSaves, "CON", { text: "-1d6", tone: "debuff", kind: "bonus", title: "Synaptic Static: -1d6 to Constitution saving throws" });
    }
    if (settings["effects-pass-without-trace"]) {
        addToMap(specificSkills, "Stealth", { text: "+10", tone: "buff", kind: "bonus", title: "Pass without Trace: +10 to Stealth checks" });
    }
    if (settings["effects-enhance-ability"]) {
        const ab = ROLL_EFFECT_REGISTRY["effects-enhance-ability"].getAbility(settings);
        addToMap(specificAbilities, ab, { text: "A", tone: "buff", kind: "adv", title: `Enhance Ability: Advantage on ${ab} checks` });
    }
    if (settings["effects-hex-check"]) {
        const ab = ROLL_EFFECT_REGISTRY["effects-hex-check"].getAbility(settings);
        addToMap(specificAbilities, ab, { text: "D", tone: "debuff", kind: "disadv", title: `Hex: Disadvantage on ${ab} checks` });
    }
    if (settings["effects-gift-of-alacrity"]) {
        initiative.push({ text: "+1d8", tone: "buff", kind: "bonus", title: "Gift of Alacrity: +1d8 to Initiative" });
    }

    const exhaustion = Number(state?.exhaustion ?? 0) || 0;
    if (exhaustion > 0) {
        if (settings["effects-exhaustion-2024"]) {
            const exBadge = {
                text: `-${exhaustion * 2} Exh`,
                tone: "debuff",
                title: `Exhaustion (${exhaustion}): -${exhaustion * 2} to all D20 rolls`
            };
            savesBox.push(exBadge);
            attacksBox.push({ ...exBadge });
        } else if (settings["effects-exhaustion-2014"] && exhaustion >= 3) {
            const exBadge = {
                text: "Disadv Exh",
                tone: "debuff",
                title: `Exhaustion (${exhaustion}): Disadvantage on attacks and saving throws`
            };
            savesBox.push(exBadge);
            attacksBox.push({ ...exBadge });
        }
    }

    const activeConditions = getCanonicalConditions(settings, state);
    for (const [condName] of activeConditions) {
        const condDef = CONDITION_ROLL_EFFECTS[condName];
        if (!condDef) continue;
        if (matchesEffectEntry(condDef, { scope: "attack", ability: "", skill: "" }, settings)) {
            const isAdv = condDef.advantage === "advantage";
            attacksBox.push({
                text: isAdv ? `Adv ${condName}` : `Disadv ${condName}`,
                tone: condDef.tone || "condition",
                title: `${condName}: ${isAdv ? "Advantage" : "Disadvantage"} on attack rolls`
            });
        }
        if (condName === "Restrained") {
            addToMap(specificSaves, "DEX", {
                text: "D",
                tone: "condition",
                kind: "disadv",
                title: "Restrained: Disadvantage on Dexterity saving throws"
            });
        }
    }

    const customEffects = normalizeCustomRollEffects(settings["effects-custom"]);
    for (const custom of customEffects) {
        if (!custom.enabled) continue;
        const isDebuff = custom.advantage === "disadvantage" || (custom.bonus && custom.bonus.startsWith("-"));
        const tone = isDebuff ? "debuff" : "buff";
        const detail = custom.bonus || (custom.advantage === "advantage" ? "Adv" : custom.advantage === "disadvantage" ? "Disadv" : "");
        const boxText = detail ? `${detail} ${custom.name}` : custom.name;

        if (custom.scopes.includes("save")) {
            if (custom.ability) {
                if (custom.bonus) {
                    addToMap(specificSaves, custom.ability, { text: custom.bonus, tone, kind: "bonus", title: `${custom.name}: ${custom.bonus} to ${custom.ability} saving throws` });
                }
                if (custom.advantage === "advantage" || custom.advantage === "disadvantage") {
                    const isAdv = custom.advantage === "advantage";
                    addToMap(specificSaves, custom.ability, {
                        text: isAdv ? "A" : "D",
                        tone: isAdv ? "buff" : "debuff",
                        kind: isAdv ? "adv" : "disadv",
                        title: `${custom.name}: ${isAdv ? "Advantage" : "Disadvantage"} on ${custom.ability} saving throws`
                    });
                }
            } else if (detail) {
                savesBox.push({ text: boxText, tone, title: `${custom.name}: ${detail} to saving throws` });
            }
        }

        const hasAtk = custom.scopes.includes("attack");
        const hasDmg = custom.scopes.includes("damage") && Boolean(custom.bonus);
        if ((hasAtk || hasDmg) && !custom.ability) {
            if (!hasAtk && hasDmg) {
                attacksBox.push({
                    text: `${custom.bonus} ${custom.name} dmg`,
                    tone: custom.bonus.startsWith("-") ? "debuff" : "buff",
                    title: `${custom.name}: ${custom.bonus} damage`
                });
            } else if (detail) {
                attacksBox.push({ text: boxText, tone, title: `${custom.name}: ${detail} to attacks` });
            }
        }

        if (custom.scopes.includes("check")) {
            if (custom.skill) {
                if (custom.bonus) {
                    addToMap(specificSkills, custom.skill, { text: custom.bonus, tone, kind: "bonus", title: `${custom.name}: ${custom.bonus} to ${custom.skill} checks` });
                }
                if (custom.advantage === "advantage" || custom.advantage === "disadvantage") {
                    const isAdv = custom.advantage === "advantage";
                    addToMap(specificSkills, custom.skill, {
                        text: isAdv ? "A" : "D",
                        tone: isAdv ? "buff" : "debuff",
                        kind: isAdv ? "adv" : "disadv",
                        title: `${custom.name}: ${isAdv ? "Advantage" : "Disadvantage"} on ${custom.skill} checks`
                    });
                }
            } else if (custom.ability) {
                if (custom.bonus) {
                    addToMap(specificAbilities, custom.ability, { text: custom.bonus, tone, kind: "bonus", title: `${custom.name}: ${custom.bonus} to ${custom.ability} checks` });
                }
                if (custom.advantage === "advantage" || custom.advantage === "disadvantage") {
                    const isAdv = custom.advantage === "advantage";
                    addToMap(specificAbilities, custom.ability, {
                        text: isAdv ? "A" : "D",
                        tone: isAdv ? "buff" : "debuff",
                        kind: isAdv ? "adv" : "disadv",
                        title: `${custom.name}: ${isAdv ? "Advantage" : "Disadvantage"} on ${custom.ability} checks`
                    });
                }
            }
        }

        if (custom.scopes.includes("initiative") && custom.scopes.every(s => s === "initiative")) {
            if (custom.bonus) {
                initiative.push({ text: custom.bonus, tone, kind: "bonus", title: `${custom.name}: ${custom.bonus} to Initiative` });
            }
            if (custom.advantage === "advantage" || custom.advantage === "disadvantage") {
                const isAdv = custom.advantage === "advantage";
                initiative.push({
                    text: isAdv ? "A" : "D",
                    tone: isAdv ? "buff" : "debuff",
                    kind: isAdv ? "adv" : "disadv",
                    title: `${custom.name}: ${isAdv ? "Advantage" : "Disadvantage"} on Initiative`
                });
            }
        }
    }

    return {
        savesBox,
        attacksBox,
        specificSaves,
        specificSkills,
        specificAbilities,
        initiative
    };
}
