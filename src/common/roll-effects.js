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
