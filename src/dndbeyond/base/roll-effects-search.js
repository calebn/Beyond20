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
