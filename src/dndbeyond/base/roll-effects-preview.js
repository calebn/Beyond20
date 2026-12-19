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

function _effectRollHeading(context) {
    const ability = ROLL_EFFECT_ABILITY_NAMES[normalizeEffectAbility(context.ability)];
    switch (context.type) {
        case "saving-throw": return ability ? ability + " save" : "Saving throw";
        case "death-save": return "Death save";
        case "skill": return (context.skill || "Skill") + " check";
        case "ability": return (ability || "Ability") + " check";
        case "initiative": return "Initiative";
        default: return [context.name, context.rollDamage ? "damage" : "attack"].filter(Boolean).join(" ");
    }
}

function _describeRollEffect(item) {
    const parts = [];
    if (item.bonus) parts.push(item.bonus + " from " + item.label);
    if (item.advantage === "advantage") parts.push("Advantage from " + item.label);
    if (item.advantage === "disadvantage") parts.push("Disadvantage from " + item.label);
    return parts.join("\n");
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

    const details = [];
    const optionalDetails = [];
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
            partition
        });

        bonusTerms.push(...resolved.bonusTerms);
        advantageDelta = resolved.advantageDelta;
        for (const item of partition.automatic) {
            details.push(_describeRollEffect(item));
            const name = item.kind === "builtin" ? _getShortEffectName(item.key, item.label) : item.label;
            _pushUniqueChip(autoChips, seenAuto, {
                text: _formatPreviewAutoText(name, item.bonus, item.advantage),
                tone: item.tone
            });
        }

        const exhaustion = Number(state?.exhaustion ?? 0) || 0;
        if (exhaustion > 0 && resolved.appliedLabels.includes(`Exhaustion (${exhaustion})`)) {
            if (settings["effects-exhaustion-2024"]) {
                details.push(`-${exhaustion * 2} from Exhaustion`);
                _pushUniqueChip(autoChips, seenAuto, {
                    text: `-${exhaustion * 2} Exh`,
                    tone: "debuff"
                });
            } else if (settings["effects-exhaustion-2014"]) {
                details.push("Disadvantage from Exhaustion");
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
                details.push("Advantage from " + condName);
                _pushUniqueChip(autoChips, seenAuto, {
                    text: `Adv ${condName}`,
                    tone: condDef.tone || "condition"
                });
            } else if (resolved.disadvantageSources.includes(condName)) {
                details.push("Disadvantage from " + condName);
                _pushUniqueChip(autoChips, seenAuto, {
                    text: `Disadv ${condName}`,
                    tone: condDef.tone || "condition"
                });
            }
        }

        for (const [label, items] of [
            ["Before rolling", partition.beforePrompt.filter(item => !item.canDecideAfter)],
            ["Before or after rolling", partition.beforePrompt.filter(item => item.canDecideAfter)],
            ["After rolling", partition.afterReminder]
        ]) {
            if (items.length) optionalDetails.push(label, ...items.map(_describeRollEffect));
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
            const kind = dmg.type && dmg.type !== dmg.label && dmg.type !== "Custom" ? dmg.type + " " : "";
            details.push(`${dmg.formula} ${kind}damage from ${dmg.label}`);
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
    if (advantageDelta === "cancel") details.unshift("Advantage and disadvantage cancel");
    const tooltipText = details.concat(optionalDetails).join("\n");

    return {
        hasHints,
        bonusTerms,
        optionalTerms,
        advantageDelta,
        autoChips,
        promptChips,
        afterChips,
        tooltipText
    };
}

function getTargetedSheetHints(settings = {}, state = {}) {
    // A box has no ability or skill. Only show effects that apply across the box.
    function boxHints(context) {
        const preview = getRollEffectsPreview(context, settings, state);
        return [...preview.autoChips, ...preview.promptChips, ...preview.afterChips];
    }

    const savesBox = boxHints({ type: "saving-throw" });
    const attacksBox = boxHints({ type: "attack", rollAttack: true });
    const specificSaves = {};
    const specificSkills = Object.create(null);
    const specificAbilities = {};
    const initiative = [];

    function rowBadges(rule, label, bonus, advantage, tone) {
        const { scopes, ability, skill } = rule;
        if (!scopes) return;
        const badges = [];
        if (bonus) badges.push({ text: bonus, tone, kind: "bonus", title: bonus + " from " + label });
        if (advantage && advantage !== "none") {
            const adv = advantage === "advantage";
            badges.push({ text: adv ? "A" : "D", tone, kind: adv ? "adv" : "disadv", title: (adv ? "Advantage" : "Disadvantage") + " from " + label });
        }
        if (!badges.length) return;
        if (scopes.includes("save") && ability) (specificSaves[ability] ??= []).push(...badges);
        if (scopes.includes("check")) {
            if (skill) (specificSkills[skill] ??= []).push(...badges);
            else if (ability) (specificAbilities[ability] ??= []).push(...badges);
        }
        if (scopes.length === 1 && scopes[0] === "initiative") initiative.push(...badges);
    }

    for (const entry of Object.values(ROLL_EFFECT_REGISTRY)) {
        if (entry.isRulePreference || !(entry.isActive ? entry.isActive(settings) : settings[entry.key])) continue;
        const ability = entry.getAbility ? entry.getAbility(settings) : entry.ability;
        const bonus = entry.getBonus ? entry.getBonus(settings) : entry.bonus;
        const label = entry.getLabel ? entry.getLabel(settings) : entry.name;
        for (const rule of entry.rules || [{ scopes: entry.scopes, ability, skill: entry.skill }]) {
            rowBadges(rule, label, bonus, entry.advantage, entry.tone);
        }
        if (entry.damage?.matches({ attackType: "Melee" }) && entry.damage.matches({ attackType: "Ranged" })) {
            attacksBox.push({ text: entry.damage.formula + " " + _getShortEffectName(entry.key, label) + " dmg", tone: entry.tone });
        }
    }

    for (const badges of Object.values(specificSaves)) {
        badges.sort((a, b) => Number(a.kind === "bonus") - Number(b.kind === "bonus"));
    }

    for (const [name] of getCanonicalConditions(settings, state)) {
        const condition = CONDITION_ROLL_EFFECTS[name];
        for (const rule of condition?.rules || []) {
            rowBadges(rule, name, "", condition.advantage, "condition");
        }
    }

    for (const custom of normalizeCustomRollEffects(settings["effects-custom"])) {
        if (!custom.enabled) continue;
        const tone = custom.advantage === "disadvantage" || custom.bonus.startsWith("-") ? "debuff" : "buff";
        rowBadges(custom, custom.name, custom.bonus, custom.advantage, tone);
        if (custom.bonus && custom.scopes.includes("damage") && !custom.scopes.includes("attack") && !custom.ability) {
            attacksBox.push({ text: custom.bonus + " " + custom.name + " dmg", tone });
        }
    }

    return { savesBox, attacksBox, specificSaves, specificSkills, specificAbilities, initiative };
}

function _buildSheetHintBadge(badge) {
    let modClass = `b20-sheet-hint-badge--${badge.tone || "buff"}`;
    if (badge.kind === "adv" || badge.text === "A") {
        modClass = "b20-sheet-hint-badge--adv";
    } else if (badge.kind === "disadv" || badge.text === "D") {
        modClass = "b20-sheet-hint-badge--disadv";
    }
    return E.span({
        class: `b20-sheet-hint-badge ${modClass}`,
        title: badge.title || badge.text
    }, badge.text);
}

function _findDirectHintChild(container, primaryClass) {
    if (!container || !container.childNodes) return null;
    for (const child of container.childNodes) {
        if (child && child.nodeType === 1 && child.classList && child.classList.contains(primaryClass)) {
            return child;
        }
    }
    return null;
}

function _renderSheetHintContainer(container, badges, classNames, insertMode = "append") {
    if (!container) return;
    const primaryClass = classNames.split(/\s+/)[0];
    const existing = _findDirectHintChild(container, primaryClass);

    if (!Array.isArray(badges) || badges.length === 0) {
        if (existing) {
            existing.remove();
        }
        return;
    }

    const sig = JSON.stringify(badges.map(b => [b.text, b.tone || "", b.kind || "", b.title || ""]));
    if (existing && existing.getAttribute("data-b20-hints-sig") === sig) {
        return;
    }

    const wrapper = existing || E.div({ class: classNames });
    wrapper.textContent = "";
    for (const badge of badges) {
        wrapper.append(_buildSheetHintBadge(badge));
    }
    wrapper.setAttribute("data-b20-hints-sig", sig);

    if (!existing) {
        if (insertMode === "prepend") {
            container.prepend(wrapper);
        } else {
            container.append(wrapper);
        }
    }
}

function _extractPaneProperties(pane) {
    const props = {};
    if (!pane || typeof pane.querySelectorAll !== "function") return props;
    const rows = pane.querySelectorAll("[role=list] > div");
    for (const row of rows) {
        let labelEl = row.querySelector(".ct-property-list__property-label, .ddbc-property-list__property-label");
        let valueEl = row.querySelector(".ct-property-list__property-content, .ddbc-property-list__property-content");
        if (!labelEl || !valueEl) {
            for (const child of row.childNodes || []) {
                if (child.nodeType !== 1) continue;
                const cls = String((typeof child.getAttribute === "function" ? child.getAttribute("class") : "") || "").toLowerCase();
                if (!labelEl && (cls.includes("label") || cls.includes("infoitem_label"))) labelEl = child;
                if (!valueEl && (cls.includes("value") || cls.includes("infoitem_value"))) valueEl = child;
            }
        }
        if (labelEl && valueEl) {
            let label = String(labelEl.textContent || "").trim();
            const value = String(valueEl.textContent || "").trim();
            if (label.endsWith(":")) label = label.slice(0, -1);
            if (label) props[label] = value;
        }
    }
    return props;
}

function _resolveSidebarPreviewContext(pane, paneClass, char) {
    const autoRollDamage = typeof char?.getGlobalSetting === "function"
        ? Boolean(char.getGlobalSetting("auto-roll-damage", true))
        : true;

    if (paneClass === "ct-skill-pane" || paneClass === "ct-custom-skill-pane") {
        const skillEl = pane.querySelector(`.${paneClass}__header-name`);
        const abEl = pane.querySelector(`.${paneClass}__header-ability`);
        const skill = String(skillEl?.textContent || "").trim();
        const rawAb = String(abEl?.textContent || "").trim();
        const ability = normalizeEffectAbility(rawAb) || (typeof skillToAbility === "function" ? skillToAbility(skill) : "");
        return { type: "skill", skill, ability };
    }
    if (paneClass === "b20-ability-pane" || paneClass === "b20-ability-saving-throws-pane") {
        const heading = String(pane.querySelector(".ct-sidebar__heading")?.textContent || "").trim();
        const firstWord = heading.split(/\s+/)[0] || heading;
        const ability = normalizeEffectAbility(firstWord);
        if (!ability) return null;
        return {
            type: paneClass === "b20-ability-pane" ? "ability" : "saving-throw",
            ability
        };
    }
    if (paneClass === "b20-initiative-pane") {
        return { type: "initiative" };
    }
    if (paneClass === "b20-health-manage-pane") {
        return { type: "death-save" };
    }
    if (paneClass === "b20-item-pane") {
        const nameEl = pane.querySelector(".ct-sidebar__heading .ct-item-name, .ct-sidebar__heading .ddbc-item-name, .ct-sidebar__heading span[class*='styles_itemName'], .ct-sidebar__heading");
        const name = String(nameEl?.textContent || "").trim();
        const props = _extractPaneProperties(pane);
        const damageType = String(props["Damage Type"] || "").trim();
        const isHealing = /^(healing|temp\s*hp)$/i.test(damageType);
        if (isHealing) {
            return {
                type: "attack",
                name,
                toHit: false,
                rollAttack: false,
                rollDamage: false,
                attackType: "",
                damageTypes: [damageType]
            };
        }
        const hasDamage = Object.prototype.hasOwnProperty.call(props, "Damage");
        let toHit = (props["To Hit"] !== undefined && props["To Hit"] !== "" && props["To Hit"] !== "--")
            ? props["To Hit"]
            : null;
        if (toHit === null && name) {
            if (typeof findToHit === "function") {
                toHit = findToHit(
                    name,
                    ".ct-combat-attack--item,.ddbc-combat-attack--item",
                    ".ct-item-name,.ddbc-item-name,span[class*='styles_itemName']",
                    ".ct-combat-attack__tohit,.ddbc-combat-attack__tohit"
                );
            }
            if (toHit === null && typeof char?._getToHitCache === "function") {
                toHit = char._getToHitCache(name);
            }
        }
        const hasToHit = toHit !== null && toHit !== "" && toHit !== "--";
        const hasWeaponProps = Boolean(props["Attack Type"] || props["Reach"] || props["Range"]) && !props["Attack/Save"];
        const isWeaponAttack = hasToHit || hasWeaponProps;
        if (!hasDamage && !isWeaponAttack) return null;
        const attackType = isWeaponAttack
            ? (props["Attack Type"] ||
                (props["Reach"] !== undefined ? "Melee" :
                    props["Range"] !== undefined ? "Ranged" :
                        String(props["Range/Area"] || "").includes("Reach") ? "Melee" :
                            "Melee"))
            : "";
        return {
            type: "attack",
            name,
            toHit: isWeaponAttack ? (hasToHit ? toHit : true) : false,
            rollAttack: isWeaponAttack,
            rollDamage: hasDamage && autoRollDamage,
            attackType,
            damageTypes: damageType ? [damageType] : undefined
        };
    }
    if (paneClass === "b20-action-pane" || paneClass === "ct-custom-action-pane" || paneClass === "b20-custom-action-pane") {
        const name = String(pane.querySelector(".ct-sidebar__heading")?.textContent || "").trim();
        const props = _extractPaneProperties(pane);
        const damageType = String(props["Damage Type"] || "").trim();
        const isHealing = /^(healing|temp\s*hp)$/i.test(damageType);
        const hasDamage = Object.prototype.hasOwnProperty.call(props, "Damage") && !isHealing;
        const hasToHit = props["To Hit"] !== undefined && props["To Hit"] !== "" && props["To Hit"] !== "--";
        if (!hasDamage && !hasToHit) return null;
        const isWeaponAction = hasToHit || (!props["Attack/Save"] && Boolean(props["Attack Type"] || props["Reach"] || props["Range"]));
        const attackType = isWeaponAction
            ? (props["Attack Type"] ||
                (name.toLowerCase().includes("unarmed strike") ? "Unarmed Strike" :
                    props["Reach"] !== undefined ? "Melee" :
                        props["Range"] !== undefined ? "Ranged" : ""))
            : "";
        return {
            type: "attack",
            name,
            toHit: hasToHit,
            rollAttack: hasToHit,
            rollDamage: hasDamage && autoRollDamage,
            attackType,
            damageTypes: damageType ? [damageType] : undefined
        };
    }
    if (paneClass === "ct-spell-pane") {
        const nameEl = pane.querySelector(".ct-sidebar__heading .ct-spell-name, .ct-sidebar__heading .ddbc-spell-name, .ct-sidebar__heading span[class*='styles_spellName'], .ct-sidebar__heading");
        const name = String(nameEl?.textContent || "").trim();
        const props = _extractPaneProperties(pane);
        let toHit = (props["To Hit"] !== undefined && props["To Hit"] !== "" && props["To Hit"] !== "--") ? props["To Hit"] : null;
        if (toHit === null && typeof findToHit === "function" && name) {
            toHit = findToHit(name, ".ct-combat-attack--spell,.ddbc-combat-attack--spell", ".ct-spell-name,.ddbc-spell-name,span[class*='styles_spellName']", ".ct-combat-attack__tohit,.ddbc-combat-attack__tohit") ||
                findToHit(name, ".ct-spells-spell,.ddbc-spells-spell", ".ct-spell-name,.ddbc-spell-name,span[class*='styles_spellName']", ".ct-spells-spell__tohit,.ddbc-spells-spell__tohit");
        }
        const hasDamage = pane.querySelector(".ct-spell-caster__modifiers--damages .ct-spell-caster__modifier--damage") !== null;
        const hasToHit = toHit !== null && toHit !== "" && toHit !== "--";
        if (!hasToHit && !hasDamage) return null;
        return {
            type: "spell-attack",
            name,
            toHit: hasToHit,
            rollAttack: hasToHit,
            rollDamage: hasDamage && autoRollDamage
        };
    }
    return null;
}

function _updateSidebarPreview(char, settings, state) {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
    const paneTypes = [
        "ct-skill-pane",
        "ct-custom-skill-pane",
        "b20-ability-pane",
        "b20-ability-saving-throws-pane",
        "b20-initiative-pane",
        "b20-item-pane",
        "b20-action-pane",
        "ct-custom-action-pane",
        "b20-custom-action-pane",
        "ct-spell-pane",
        "b20-health-manage-pane"
    ];
    const keyModifiers = typeof key_modifiers !== "undefined" ? key_modifiers : null;
    const seenPanes = new Set();
    const activePreviews = new Set();

    for (const paneClass of paneTypes) {
        const panes = document.querySelectorAll(`.${paneClass}`);
        for (const pane of panes) {
            if (seenPanes.has(pane)) continue;
            seenPanes.add(pane);
            const anchor = pane.querySelector(".ct-beyond20-roll") ||
                (paneClass === "b20-health-manage-pane" ? pane.querySelector(".ct-beyond20-custom-roll-button") : null);
            const existing = pane.querySelector(".b20-effects-sidebar-preview");
            const ctx = anchor ? _resolveSidebarPreviewContext(pane, paneClass, char) : null;
            const preview = ctx ? getRollEffectsPreview(ctx, settings, state, { keyModifiers }) : null;

            if (!anchor || !preview || !preview.hasHints || !preview.tooltipText) {
                if (existing) {
                    existing.remove();
                }
                continue;
            }

            if (existing && existing.getAttribute("data-b20-preview-sig") === preview.tooltipText) {
                activePreviews.add(existing);
                continue;
            }

            const previewEl = existing || E.div({ class: "b20-effects-sidebar-preview" });
            previewEl.textContent = preview.tooltipText;
            previewEl.setAttribute("data-b20-preview-sig", preview.tooltipText);
            if (!existing) {
                const header = anchor.closest(".ct-sidebar__header");
                if (header && header !== pane && typeof pane.contains === "function" && pane.contains(header)) {
                    header.after(previewEl);
                } else {
                    anchor.after(previewEl);
                }
            }
            activePreviews.add(previewEl);
        }
    }

    for (const stale of document.querySelectorAll(".b20-effects-sidebar-preview")) {
        if (!activePreviews.has(stale)) {
            stale.remove();
        }
    }
}

const sheetModifierCache = new WeakMap();

function _showSheetModifier(element, context, settings, state, signature) {
    if (!element) return false;
    const target = element.querySelector(".integrated-dice__container") || element;
    const base = target.textContent.trim().replace(/\s/g, "").replace(/−/g, "-");
    const cacheKey = signature + JSON.stringify(context) + base;
    const previous = sheetModifierCache.get(target);
    if (previous?.key === cacheKey) return previous.valid;
    if (previous) rollEffectTooltip.invalidate(target);

    const match = base.match(context.rollDamage ? /^(?:(\d*d\d+)([+-]\d+)?|([+-]?\d+))$/i : /^([+-]?\d+)$/);
    const originalTitle = previous ? previous.title : target.getAttribute("title");
    sheetModifierCache.set(target, { key: cacheKey, title: originalTitle, valid: !!match });
    for (const key of ["value", "tone", "extra", "breakdown"]) target.removeAttribute("data-b20-" + key);
    if (previous) {
        if (originalTitle == null) target.removeAttribute("title");
        else target.setAttribute("title", originalTitle);
    }
    if (!match) return false;

    const preview = getRollEffectsPreview(context, settings, state);
    if (!preview.hasHints) return true;
    const dice = [];
    let delta = 0;
    for (const formula of preview.bonusTerms) {
        for (const term of formula.match(/[+-]?(?:\d*d\d+|\d+)/gi) || []) {
            if (/d/i.test(term)) dice.push(term);
            else delta += Number(term);
        }
    }
    const prefix = context.rollDamage ? match[1] || "" : "";
    const total = Number(prefix ? match[2] || 0 : match[3] || base) + delta;
    const signed = total >= 0 && (prefix || !context.rollDamage) ? "+" + total : String(total);
    const value = prefix && total === 0 ? prefix : prefix + signed;
    if (delta) {
        target.setAttribute("data-b20-value", value);
        target.setAttribute("data-b20-tone", delta > 0 ? "buff" : "debuff");
    }
    const diceTerms = dice.map(term => term.replace(/^([+-])/, "$1 "));
    if (preview.advantageDelta === "advantage") dice.push("ADV");
    if (preview.advantageDelta === "disadvantage") dice.push("DIS");
    dice.push(...preview.optionalTerms);
    if (dice.length) target.setAttribute("data-b20-extra", dice.join(" "));
    const heading = _effectRollHeading(context);
    const formula = [value, ...diceTerms].join(" ");
    const lines = [heading + " · " + formula];
    if (delta || diceTerms.length) lines.push(base + (context.rollDamage ? " base damage" : " character modifier"));
    lines.push(preview.tooltipText);
    target.removeAttribute("title");
    target.setAttribute("data-b20-breakdown", lines.join("\n"));
    return true;
}

function updateSheetRollEffectHints(char) {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function" || !char ||
        !char.getGlobalSetting("roll-effects-enabled", false)) return;
    const settings = _getEffectsCharSettings(char);
    const state = _getEffectsCharState(char);
    rollEffectTooltip.listen(true);
    rollEffectTooltip.position();
    const hints = getTargetedSheetHints(settings, state);
    const signature = _computeEffectsUiSignature(char);
    const display = (el, ctx) => _showSheetModifier(el, ctx, settings, state, signature);
    const saveSelector = ".ct-saving-throws-summary__ability-modifier, .ddbc-saving-throws-summary__ability-modifier";
    const attackSelector = ".ct-combat-attack__tohit, .ddbc-combat-attack__tohit";
    const attackRows = document.querySelectorAll(".ct-combat-attack, .ddbc-combat-attack");
    for (const row of attackRows) {
        const name = row.querySelector(".ct-combat-attack__label, .ddbc-combat-attack__label")?.textContent || "";
        const range = row.querySelector(".ct-combat-attack__range, .ddbc-combat-attack__range")?.textContent || "";
        const spell = row.classList.contains("ddbc-combat-attack--spell") || row.classList.contains("ct-combat-attack--spell");
        const type = spell ? "spell-attack" : "attack";
        display(row.querySelector(attackSelector), { type, name, rollAttack: true });
        const attackType = row.getAttribute("data-attack-type") || (spell ? "" : range.includes("/") ? "Ranged" : "Melee");
        for (const damage of row.querySelectorAll(".ct-combat-attack__damage, .ddbc-combat-attack__damage")) {
            const buttons = damage.querySelectorAll(".integrated-dice__container");
            for (const button of buttons.length ? buttons : [damage]) {
                display(button, { type, name, attackType, rollAttack: false, rollDamage: true });
            }
        }
    }

    const saveBoxes = document.querySelectorAll(".ct-saving-throws-box, .ct-saving-throws-summary");
    for (const box of saveBoxes) {
        if (box.classList && box.classList.contains("ct-saving-throws-summary") &&
            box.parentNode?.closest?.(".ct-saving-throws-box")) {
            continue;
        }
        const infoBox = (box.classList && box.classList.contains("ct-saving-throws-box") && typeof box.querySelector === "function")
            ? box.querySelector(".ct-saving-throws-box__info")
            : null;
        if (infoBox) {
            const staleDirect = _findDirectHintChild(box, "b20-sheet-hints-row");
            if (staleDirect) staleDirect.remove();
        }
        _renderSheetHintContainer(
            infoBox || box,
            box.querySelector(saveSelector) ? [] : hints.savesBox,
            "b20-sheet-hints-row b20-sheet-hints-row--saves",
            infoBox ? "append" : "prepend"
        );
    }

    const attackTargets = [];
    const handledPrimaryBoxes = new Set();

    for (const primary of document.querySelectorAll(".ct-primary-box")) {
        const perAction = primary.querySelector(".ct-actions__attacks-per-action");
        const heading = primary.querySelector(".ct-actions__attacks-heading") ||
            (perAction && perAction.parentNode && perAction.parentNode !== primary ? perAction.parentNode : null);
        if (heading) {
            handledPrimaryBoxes.add(primary);
            attackTargets.push({ container: heading, insertMode: "append", isHeading: true });
        }
    }

    const combatAttackBoxes = Array.from(document.querySelectorAll(".ct-combat-attacks, .ddbc-combat-attacks"));
    for (const box of combatAttackBoxes) {
        const primary = box.closest(".ct-primary-box");
        if (primary) {
            if (handledPrimaryBoxes.has(primary)) continue;
            handledPrimaryBoxes.add(primary);
        }
        attackTargets.push({ container: box, insertMode: "prepend", isHeading: false });
    }

    let hasUnscopedAttackTarget = false;
    for (const atkRow of attackRows) {
        if (atkRow.closest(".ct-combat-attacks, .ddbc-combat-attacks")) continue;
        const primary = atkRow.closest(".ct-primary-box");
        if (primary) {
            if (handledPrimaryBoxes.has(primary)) continue;
            handledPrimaryBoxes.add(primary);
            if (atkRow.parentNode) {
                attackTargets.push({ container: atkRow.parentNode, insertMode: "prepend", isHeading: false });
            }
        } else if (combatAttackBoxes.length === 0 && !hasUnscopedAttackTarget && atkRow.parentNode) {
            hasUnscopedAttackTarget = true;
            attackTargets.push({ container: atkRow.parentNode, insertMode: "prepend", isHeading: false });
        }
    }

    const attackTargetContainers = new Set(attackTargets.map(t => t.container));
    for (const stale of document.querySelectorAll(".b20-sheet-hints-row--attacks")) {
        if (!attackTargetContainers.has(stale.parentNode)) {
            stale.remove();
        }
    }
    for (const { container, insertMode, isHeading } of attackTargets) {
        const classNames = isHeading
            ? "b20-sheet-hints-row b20-sheet-hints-row--attacks b20-sheet-hints-row--inline"
            : "b20-sheet-hints-row b20-sheet-hints-row--attacks";
        _renderSheetHintContainer(container, document.querySelector(attackSelector) ? [] : hints.attacksBox, classNames, insertMode);
    }

    const saveRows = document.querySelectorAll(".ct-saving-throws-summary__ability, .ddbc-saving-throws-summary__ability");
    for (const row of saveRows) {
        const abbrEl = row.querySelector(
            ".ct-saving-throws-summary__ability-name abbr, .ddbc-saving-throws-summary__ability-name abbr, " +
            ".ct-saving-throws-summary__ability-name, .ddbc-saving-throws-summary__ability-name"
        );
        const rawAbility = (abbrEl && (abbrEl.textContent || (typeof abbrEl.getAttribute === "function" && abbrEl.getAttribute("title")))) || "";
        let ability = normalizeEffectAbility(rawAbility);
        if (!ability && row.classList) {
            for (const ab of ROLL_EFFECT_ABILITIES) {
                if (row.classList.contains(`ct-saving-throws-summary__ability--${ab.toLowerCase()}`) ||
                    row.classList.contains(`ddbc-saving-throws-summary__ability--${ab.toLowerCase()}`)) {
                    ability = ab;
                    break;
                }
            }
        }
        const shown = display(row.querySelector(saveSelector), { type: "saving-throw", ability });
        const badges = shown ? [] : hints.specificSaves[ability] || [];
        _renderSheetHintContainer(row, badges, "b20-sheet-hints-inline b20-sheet-hints-inline--save", "append");
    }

    const skillRows = document.querySelectorAll(".ct-skills__item, .ddbc-skills__item");
    for (const row of skillRows) {
        const nameEl = row.querySelector(".ct-skills__col--skill, .ddbc-skills__col--skill");
        const skillName = String(nameEl?.textContent || "").trim();
        let badges = [];
        const ability = row.querySelector(".ct-skills__col--stat, .ddbc-skills__col--stat")?.textContent;
        const shown = display(row.querySelector(".ct-skills__col--modifier, .ddbc-skills__col--modifier"), { type: "skill", skill: skillName, ability });
        if (!shown && skillName) {
            if (hints.specificSkills[skillName]) {
                badges = hints.specificSkills[skillName];
            } else {
                const lower = skillName.toLowerCase();
                for (const [k, v] of Object.entries(hints.specificSkills)) {
                    if (k.toLowerCase() === lower) {
                        badges = v;
                        break;
                    }
                }
            }
        }
        _renderSheetHintContainer(row, badges, "b20-sheet-hints-inline b20-sheet-hints-inline--skill", "append");
    }

    const abilitySummaryEls = Array.from(document.querySelectorAll(".ddbc-ability-summary, .ct-ability-summary"));
    const abilityBoxCandidates = [...abilitySummaryEls];
    for (const outer of document.querySelectorAll(".ct-quick-info__ability, .ct-main-tablet__ability, .ct-main-mobile__ability")) {
        if (!outer.querySelector(".ddbc-ability-summary, .ct-ability-summary")) {
            abilityBoxCandidates.push(outer);
        }
    }
    for (const box of abilityBoxCandidates) {
        const labelEl = box.querySelector(
            ".ct-ability-summary__label, .ddbc-ability-summary__label, " +
            ".ct-ability-summary__abbr, .ddbc-ability-summary__abbr"
        );
        const ability = normalizeEffectAbility(String(labelEl?.textContent || "").trim());
        const badges = (ability && hints.specificAbilities[ability]) || [];
        _renderSheetHintContainer(box, badges, "b20-sheet-hints-inline b20-sheet-hints-inline--ability", "append");
    }

    const initBoxes = document.querySelectorAll(".ct-combat__summary-group--initiative, .ct-combat-tablet__extra--initiative");
    for (const box of initBoxes) {
        const shown = display(box.querySelector(".integrated-dice__container, .ddbc-signed-number, span[class*='styles_numberDisplay']"), { type: "initiative" });
        _renderSheetHintContainer(box, shown ? [] : hints.initiative, "b20-sheet-hints-inline b20-sheet-hints-inline--initiative", "append");
    }

    _updateSidebarPreview(char, settings, state);
}
