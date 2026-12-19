const ROLL_EFFECTS_UI_STATE = {
    bar: null,
    strip: null,
    popover: null,
    popoverAnchor: null,
    popoverOpen: false,
    lastSignature: "",
    character: null,
    customFormOpen: false,
    moreOpen: false,
    partyPickerOpen: false,
    activeOnly: false,
    searchQuery: "",
    pendingCustomName: "",
    listenersInstalled: false,
    activeReminder: null
};

function _escapeEffectsHtml(value) {
    return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function _getTimingBadgeLabel(timing, version, entryOrItem) {
    if (timing === ROLL_TIMING.BEFORE) return "Before";
    if (timing === ROLL_TIMING.EITHER) return "Before / After";
    if (timing === ROLL_TIMING.AFTER) {
        const key = entryOrItem && (entryOrItem.key || entryOrItem.id);
        if (key === "effects-bardic-inspiration" && Number(version) === 2024) {
            return "After fail (2024)";
        }
        return "After roll";
    }
    return "";
}

function _getEffectsCharSettings(char) {
    return (char && char._settings) ? char._settings : {};
}

function _getEffectsCharState(char) {
    const settings = _getEffectsCharSettings(char);
    const rawClassFeatures = (Array.isArray(char && char._class_features) && char._class_features.length > 0)
        ? char._class_features
        : (Array.isArray(settings["class-features"]) ? settings["class-features"] : []);
    const rawFeats = (Array.isArray(char && char._feats) && char._feats.length > 0)
        ? char._feats
        : (Array.isArray(settings["feats"]) ? settings["feats"] : []);
    return {
        conditions: Array.isArray(char && char._conditions) ? char._conditions : [],
        exhaustion: Number(char && char._exhaustion) || 0,
        classFeatures: rawClassFeatures,
        feats: rawFeats,
        version: Number(char && char._version) || 2014
    };
}

function _computeEffectsUiSignature(char) {
    const settings = _getEffectsCharSettings(char);
    const state = _getEffectsCharState(char);
    const tracked = {};
    for (const key of Object.keys(ROLL_EFFECT_REGISTRY)) {
        const entry = ROLL_EFFECT_REGISTRY[key];
        tracked[key] = settings[key];
        if (entry.lockKey) tracked[entry.lockKey] = settings[entry.lockKey];
        if (entry.dieSettingKey) tracked[entry.dieSettingKey] = settings[entry.dieSettingKey];
        if (entry.bonusSettingKey) tracked[entry.bonusSettingKey] = settings[entry.bonusSettingKey];
        if (entry.signSettingKey) tracked[entry.signSettingKey] = settings[entry.signSettingKey];
        if (entry.statSettingKey) tracked[entry.statSettingKey] = settings[entry.statSettingKey];
    }
    tracked["effects-remind-mode"] = settings["effects-remind-mode"] || REMIND_MODES.PROMPT;
    tracked["effects-manual-conditions"] = settings["effects-manual-conditions"] || [];
    tracked["effects-custom"] = settings["effects-custom"] || [];
    tracked["effects-pinned"] = normalizePinnedEffects(settings["effects-pinned"]);
    tracked["effects-party-classes"] = normalizePartyClasses(settings["effects-party-classes"]);
    return JSON.stringify({
        id: char && char._id,
        version: Number(char && char._version) || 2014,
        tracked,
        conditions: state.conditions,
        exhaustion: state.exhaustion,
        classFeatures: state.classFeatures,
        feats: state.feats,
        open: ROLL_EFFECTS_UI_STATE.popoverOpen,
        customFormOpen: ROLL_EFFECTS_UI_STATE.customFormOpen,
        partyPickerOpen: ROLL_EFFECTS_UI_STATE.partyPickerOpen,
        activeOnly: ROLL_EFFECTS_UI_STATE.activeOnly,
        searchQuery: ROLL_EFFECTS_UI_STATE.searchQuery
    });
}

function _applyEffectsPatch(char, patch) {
    if (!char || typeof char.mergeCharacterSettings !== "function") return;
    char.mergeCharacterSettings(patch, () => {
        updateRollEffectsBar(char);
    });
}

function _triggerBardicQuickRoll(char) {
    const settings = _getEffectsCharSettings(char);
    const die = ["1d6", "1d8", "1d10", "1d12"].includes(settings["effects-bardic-inspiration-die"])
        ? settings["effects-bardic-inspiration-die"]
        : "1d6";
    if (typeof sendRollWithCharacter === "function") {
        sendRollWithCharacter("custom", die, { name: "Bardic Inspiration" });
    }
    if (!settings["effects-bardic-inspiration-lock"]) {
        _applyEffectsPatch(char, { "effects-bardic-inspiration": false });
    }
}

function _positionEffectsPopover(trigger, popover) {
    if (!popover) return;
    const vw = typeof window !== "undefined" && window.innerWidth ? window.innerWidth : 1024;
    const vh = typeof window !== "undefined" && window.innerHeight ? window.innerHeight : 768;
    const popWidth = Math.min(420, Math.max(280, vw - 16));
    const maxHeight = Math.max(240, Math.min(540, vh - 24));
    const maxTop = Math.max(8, vh - 250);
    popover.style.width = `${popWidth}px`;
    popover.style.maxHeight = `${maxHeight}px`;

    const rect = (trigger && typeof trigger.getBoundingClientRect === "function")
        ? trigger.getBoundingClientRect()
        : null;
    const offScreen = !rect || rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw;

    if (offScreen) {
        const fallbackLeft = Math.max(8, Math.min(vw - popWidth - 8, Math.round((vw - popWidth) / 2)));
        popover.style.left = `${Math.round(fallbackLeft)}px`;
        popover.style.top = "12px";
        popover.style.bottom = "auto";
        return;
    }

    const left = Math.max(8, Math.min(rect.left, vw - popWidth - 8));
    const spaceBelow = vh - rect.bottom - 12;
    popover.style.left = `${Math.round(left)}px`;
    if (spaceBelow >= 260 || spaceBelow >= rect.top) {
        const top = Math.max(8, Math.min(Math.round(rect.bottom + 6), maxTop));
        popover.style.top = `${top}px`;
        popover.style.bottom = "auto";
    } else {
        const bottom = Math.max(8, Math.min(Math.round(vh - rect.top + 6), maxTop));
        popover.style.top = "auto";
        popover.style.bottom = `${bottom}px`;
    }
}

function _focusEffectsSearchInput(popover) {
    const targetPopover = popover || ROLL_EFFECTS_UI_STATE.popover;
    if (!targetPopover) return;
    const searchInput = targetPopover.querySelector(".b20-effects-search-input");
    if (searchInput && typeof searchInput.focus === "function") {
        try {
            searchInput.focus({ preventScroll: true });
        } catch (_err) {
            searchInput.focus();
        }
    }
}

function _closeEffectsPopover() {
    if (!ROLL_EFFECTS_UI_STATE.popoverOpen) return;
    ROLL_EFFECTS_UI_STATE.popoverOpen = false;
    ROLL_EFFECTS_UI_STATE.popoverAnchor = null;
    ROLL_EFFECTS_UI_STATE.searchQuery = "";
    ROLL_EFFECTS_UI_STATE.activeOnly = false;
    ROLL_EFFECTS_UI_STATE.partyPickerOpen = false;
    if (ROLL_EFFECTS_UI_STATE.popover) {
        const searchInput = ROLL_EFFECTS_UI_STATE.popover.querySelector(".b20-effects-search-input");
        if (searchInput) {
            searchInput.value = "";
        }
        ROLL_EFFECTS_UI_STATE.popover.style.display = "none";
    }
    const trigger = ROLL_EFFECTS_UI_STATE.bar && ROLL_EFFECTS_UI_STATE.bar.querySelector(".b20-effects-trigger");
    if (trigger) {
        trigger.setAttribute("aria-expanded", "false");
    }
    ROLL_EFFECTS_UI_STATE.lastSignature = _computeEffectsUiSignature(ROLL_EFFECTS_UI_STATE.character);
}

function _isEditableTarget(target) {
    if (!target) return false;
    const tag = target.tagName ? String(target.tagName).toUpperCase() : "";
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return true;
    if (target.isContentEditable) return true;
    if (typeof target.getAttribute === "function" && target.getAttribute("contenteditable") === "true") return true;
    return false;
}

function _isToggleEffectsShortcut(ev) {
    return Boolean(
        ev &&
        ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey &&
        (ev.code === "KeyE" || (ev.key && ev.key.toLowerCase() === "e"))
    );
}

function _ensureGlobalPopoverListeners() {
    if (ROLL_EFFECTS_UI_STATE.listenersInstalled || typeof document === "undefined") return;
    ROLL_EFFECTS_UI_STATE.listenersInstalled = true;
    document.addEventListener("click", (ev) => {
        if (!ROLL_EFFECTS_UI_STATE.popoverOpen) return;
        const bar = ROLL_EFFECTS_UI_STATE.bar;
        const popover = ROLL_EFFECTS_UI_STATE.popover;
        const target = ev.target;
        if (bar && typeof bar.contains === "function" && bar.contains(target)) return;
        if (popover && typeof popover.contains === "function" && popover.contains(target)) return;
        _closeEffectsPopover();
    });
    document.addEventListener("keydown", (ev) => {
        const hasOpenAlertify = typeof document.querySelector === "function" &&
            Boolean(document.querySelector(".alertify:not(.ajs-hidden)"));
        if (_isToggleEffectsShortcut(ev)) {
            const insideOpenPopover = Boolean(
                ROLL_EFFECTS_UI_STATE.popoverOpen &&
                ROLL_EFFECTS_UI_STATE.popover &&
                typeof ROLL_EFFECTS_UI_STATE.popover.contains === "function" &&
                ROLL_EFFECTS_UI_STATE.popover.contains(ev.target)
            );
            if ((!insideOpenPopover && _isEditableTarget(ev.target)) || hasOpenAlertify) {
                return;
            }
            if (!ROLL_EFFECTS_UI_STATE.bar || !ROLL_EFFECTS_UI_STATE.popover) {
                return;
            }
            if (typeof ev.preventDefault === "function") ev.preventDefault();
            if (typeof ev.stopPropagation === "function") ev.stopPropagation();
            if (ev.repeat) {
                return;
            }
            _toggleEffectsPopover(ROLL_EFFECTS_UI_STATE.character);
            return;
        }
        if (ev.key === "Escape") {
            if (hasOpenAlertify) {
                return;
            }
            if (ROLL_EFFECTS_UI_STATE.popoverOpen) {
                ev._b20PopoverClosed = true;
                if (ROLL_EFFECTS_UI_STATE.searchQuery !== "") {
                    if (typeof ev.preventDefault === "function") ev.preventDefault();
                    ROLL_EFFECTS_UI_STATE.searchQuery = "";
                    const searchInput = ROLL_EFFECTS_UI_STATE.popover && ROLL_EFFECTS_UI_STATE.popover.querySelector(".b20-effects-search-input");
                    if (searchInput) searchInput.value = "";
                    updateRollEffectsBar(ROLL_EFFECTS_UI_STATE.character);
                    _focusEffectsSearchInput(ROLL_EFFECTS_UI_STATE.popover);
                    return;
                }
                if (ROLL_EFFECTS_UI_STATE.activeOnly) {
                    if (typeof ev.preventDefault === "function") ev.preventDefault();
                    ROLL_EFFECTS_UI_STATE.activeOnly = false;
                    updateRollEffectsBar(ROLL_EFFECTS_UI_STATE.character);
                    _focusEffectsSearchInput(ROLL_EFFECTS_UI_STATE.popover);
                    return;
                }
                _closeEffectsPopover();
            }
        }
    });
}

function _findRollEffectsAnchor() {
    for (const type of ["desktop", "tablet", "mobile"]) {
        const primary = $(`.ct-character-header-${type}__group--beyond20`);
        if (primary && primary.length > 0) {
            return { type, anchor: primary.eq(0) };
        }
        const fallback = $(`.ct-character-header-${type}__group--beyond20-hotkeys`);
        if (fallback && fallback.length > 0) {
            return { type, anchor: fallback.eq(0) };
        }
    }
    return null;
}

function _findSheetStripAnchor() {
    if (typeof document === "undefined" || typeof document.querySelector !== "function") return null;
    for (const type of ["desktop", "tablet", "mobile"]) {
        const header = document.querySelector(`.ct-character-header-${type}`);
        if (header) {
            return { mode: "after", el: header };
        }
    }
    const sheet = document.querySelector(".ct-character-sheet");
    if (sheet) {
        return { mode: "prepend", el: sheet };
    }
    return null;
}

function _removeNode(el) {
    if (!el) return;
    if (typeof el.remove === "function") {
        el.remove();
    } else if (el.parentNode && Array.isArray(el.parentNode.childNodes)) {
        const idx = el.parentNode.childNodes.indexOf(el);
        if (idx !== -1) el.parentNode.childNodes.splice(idx, 1);
        el.parentNode = null;
    } else if (el.parentNode && typeof el.parentNode.removeChild === "function") {
        el.parentNode.removeChild(el);
    }
}

function _prependNode(parent, el) {
    if (!parent || !el) return;
    if (typeof parent.prepend === "function") {
        parent.prepend(el);
    } else if (parent.firstChild && typeof parent.insertBefore === "function") {
        parent.insertBefore(el, parent.firstChild);
    } else if (Array.isArray(parent.childNodes)) {
        el.parentNode = parent;
        parent.childNodes.unshift(el);
    } else {
        parent.append(el);
    }
}

function _closestMatch(el, selector) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
        if (typeof cur.matches === "function" && cur.matches(selector)) return cur;
        cur = cur.parentNode;
    }
    return null;
}

function _createTextEl(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "checked" || k === "disabled" || k === "selected") {
            el[k] = Boolean(v);
        } else {
            el.setAttribute(k, String(v));
        }
    }
    for (const child of children) {
        if (child === null || child === undefined || child === false) continue;
        if (typeof child === "string") {
            el.append(document.createTextNode(child));
        } else {
            el.append(child);
        }
    }
    return el;
}

const EFFECTS_SVG_NS = "http://www.w3.org/2000/svg";

function _createSvgEl(tag, attrs = {}, ...children) {
    const el = typeof document.createElementNS === "function"
        ? document.createElementNS(EFFECTS_SVG_NS, tag)
        : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        el.setAttribute(k, String(v));
    }
    for (const child of children) {
        if (child) el.append(child);
    }
    return el;
}

function _buildEffectsSvgIcon(kind, size = 12) {
    const svg = _createSvgEl("svg", {
        class: `b20-effects-icon b20-effects-icon--${kind}`,
        width: size,
        height: size,
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1.75",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true"
    });
    if (kind === "star" || kind === "star-filled") {
        svg.append(_createSvgEl("polygon", {
            points: "8 1.5 10.1 5.7 14.7 6.4 11.35 9.6 12.15 14.2 8 12 3.85 14.2 4.65 9.6 1.3 6.4 5.9 5.7 8 1.5",
            fill: kind === "star-filled" ? "currentColor" : "none"
        }));
    } else if (kind === "lock" || kind === "unlock") {
        svg.append(
            _createSvgEl("rect", { x: "3", y: "7", width: "10", height: "7", rx: "1.5" }),
            _createSvgEl("path", {
                d: kind === "lock"
                    ? "M5.5 7V5a2.5 2.5 0 0 1 5 0v2"
                    : "M5.5 7V5a2.5 2.5 0 0 1 4.9-.7"
            })
        );
    } else if (kind === "dice") {
        svg.append(
            _createSvgEl("rect", { x: "2", y: "2", width: "12", height: "12", rx: "2.2" }),
            _createSvgEl("circle", { cx: "5.5", cy: "5.5", r: "0.75", fill: "currentColor", stroke: "none" }),
            _createSvgEl("circle", { cx: "10.5", cy: "5.5", r: "0.75", fill: "currentColor", stroke: "none" }),
            _createSvgEl("circle", { cx: "8", cy: "8", r: "0.75", fill: "currentColor", stroke: "none" }),
            _createSvgEl("circle", { cx: "5.5", cy: "10.5", r: "0.75", fill: "currentColor", stroke: "none" }),
            _createSvgEl("circle", { cx: "10.5", cy: "10.5", r: "0.75", fill: "currentColor", stroke: "none" })
        );
    }
    return svg;
}

function _removeSummaryItem(char, item) {
    const settings = _getEffectsCharSettings(char);
    if (item.kind === "effect") {
        const entry = ROLL_EFFECT_REGISTRY[item.settingKey];
        const resetVal = entry && entry.type === "combobox" ? entry.default : false;
        _applyEffectsPatch(char, { [item.settingKey]: resetVal });
    } else if (item.kind === "condition") {
        const current = Array.isArray(settings["effects-manual-conditions"])
            ? settings["effects-manual-conditions"]
            : [];
        const next = current.filter(c => String(c).toLowerCase() !== item.conditionName.toLowerCase());
        _applyEffectsPatch(char, { "effects-manual-conditions": next });
    } else if (item.kind === "custom") {
        const list = normalizeCustomRollEffects(settings["effects-custom"]);
        const next = list.map(c => c.id === item.customId ? { ...c, enabled: false } : c);
        _applyEffectsPatch(char, { "effects-custom": next });
    }
}

function _isAfterRollSummaryItem(item, settings) {
    if (!item) return false;
    if (item.kind === "effect" && item.settingKey) {
        return ROLL_EFFECT_REGISTRY[item.settingKey]?.timing === ROLL_TIMING.AFTER;
    }
    if (item.kind === "custom" && item.customId) {
        const customEffects = normalizeCustomRollEffects(settings?.["effects-custom"]);
        const match = customEffects.find(c => c.id === item.customId);
        return Boolean(match && match.timing === ROLL_TIMING.AFTER);
    }
    return false;
}

function _buildActiveEffectChip(item, char, settings) {
    const isAfter = _isAfterRollSummaryItem(item, settings);
    const chip = _createTextEl("span", {
        class: `b20-effects-chip b20-effects-chip--${item.tone}${isAfter ? " b20-effects-chip--after" : ""}`,
        title: item.name
    });
    const labelBtn = _createTextEl("button", {
        type: "button",
        class: "b20-effects-chip-label"
    }, item.label);
    labelBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        _toggleEffectsPopover(char, labelBtn);
    });
    chip.append(labelBtn);

    if (item.quickRoll) {
        const rollBtn = _createTextEl("button", {
            type: "button",
            class: "b20-effects-chip-roll",
            title: `Roll ${item.name} (${item.rollFormula})`,
            "aria-label": `Roll ${item.name}`
        }, _buildEffectsSvgIcon("dice", 12));
        rollBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            _triggerBardicQuickRoll(char);
        });
        chip.append(rollBtn);
    }

    const canRemove = item.kind !== "condition" || item.fromManual;
    if (canRemove) {
        const removeBtn = _createTextEl("button", {
            type: "button",
            class: "b20-effects-chip-remove",
            title: `Disable ${item.name}`,
            "aria-label": `Disable ${item.name}`
        }, "×");
        removeBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            _removeSummaryItem(char, item);
        });
        chip.append(removeBtn);
    }

    return chip;
}

function _renderEffectsTriggerAndStrip(bar, strip, char) {
    const trigger = bar ? bar.querySelector(".b20-effects-trigger") : null;
    const countBadge = bar ? bar.querySelector(".b20-effects-count") : null;
    const settings = _getEffectsCharSettings(char);
    const summary = getActiveRollEffectsSummary(settings, _getEffectsCharState(char));

    if (trigger && countBadge) {
        if (summary.length > 0) {
            trigger.classList.add("b20-effects-trigger--active");
            countBadge.textContent = String(summary.length);
            countBadge.style.display = "inline-flex";
        } else {
            trigger.classList.remove("b20-effects-trigger--active");
            countBadge.textContent = "";
            countBadge.style.display = "none";
        }
    }

    if (!strip) return;
    if (summary.length === 0) {
        strip.style.display = "none";
        strip.textContent = "";
        return;
    }

    strip.style.display = "flex";
    strip.textContent = "";

    const label = _createTextEl("span", { class: "b20-effects-sheet-strip-label" }, "Active Effects");
    const chipsContainer = _createTextEl("div", { class: "b20-effects-sheet-strip-chips" });
    for (const item of summary) {
        chipsContainer.append(_buildActiveEffectChip(item, char, settings));
    }

    const actions = _createTextEl("div", { class: "b20-effects-sheet-strip-actions" });
    const addBtn = _createTextEl("button", {
        type: "button",
        class: "ct-theme-button ct-theme-button--outline ct-theme-button--interactive ct-button character-button b20-effects-btn-compact b20-effects-strip-add",
        title: "Open Roll Effects & Conditions (Alt+E)"
    }, "+ Effects");
    addBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        _toggleEffectsPopover(char, addBtn);
    });
    actions.append(addBtn);

    if (summary.length >= 2) {
        const clearBtn = _createTextEl("button", {
            type: "button",
            class: "b20-effects-strip-clear",
            title: "Clear all active roll effects"
        }, "Clear");
        clearBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            _applyEffectsPatch(char, buildClearActiveEffectsPatch(_getEffectsCharSettings(char)));
        });
        actions.append(clearBtn);
    }

    strip.append(label, chipsContainer, actions);
}

function _togglePinnedEffect(char, pinId) {
    const settings = _getEffectsCharSettings(char);
    const current = normalizePinnedEffects(settings["effects-pinned"]);
    const exists = current.includes(pinId);
    const next = exists ? current.filter(id => id !== pinId) : [...current, pinId];
    _applyEffectsPatch(char, { "effects-pinned": next });
}

function _buildPinButton(pinId, labelName, char, pinnedSet) {
    const isPinned = Boolean(pinnedSet && pinnedSet.has(pinId));
    const btn = _createTextEl("button", {
        type: "button",
        class: `b20-effects-pin-btn${isPinned ? " is-pinned" : ""}`,
        "aria-pressed": isPinned ? "true" : "false",
        title: isPinned ? "Unpin from top" : "Pin to top",
        "aria-label": isPinned ? `Unpin ${labelName}` : `Pin ${labelName}`,
        "data-pin-id": pinId
    }, _buildEffectsSvgIcon(isPinned ? "star-filled" : "star", 13));
    btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        _togglePinnedEffect(char, pinId);
    });
    return btn;
}

function _appendPromotedBadges(controls, promotedItem, isTopMatch) {
    if (promotedItem && Array.isArray(promotedItem.reasons)) {
        if (promotedItem.reasons.includes("self")) {
            controls.append(_createTextEl("span", {
                class: "b20-effects-source-pill b20-effects-source-pill--self",
                title: "Detected on your character sheet"
            }, "Your sheet"));
        }
        if (promotedItem.reasons.includes("party")) {
            const partyTitle = Array.isArray(promotedItem.partyLabels) && promotedItem.partyLabels.length > 0
                ? `From party: ${promotedItem.partyLabels.join(", ")}`
                : "Granted by party class";
            controls.append(_createTextEl("span", {
                class: "b20-effects-source-pill b20-effects-source-pill--party",
                title: partyTitle
            }, "Party"));
        }
    }
    if (isTopMatch) {
        controls.append(_createTextEl("span", {
            class: "b20-effects-enter-hint",
            title: "Press Enter to toggle"
        }, "↵"));
    }
}

function _toggleSearchResult(char, item) {
    if (!char || !item) return;
    const settings = _getEffectsCharSettings(char);
    if (item.kind === "builtin") {
        const entry = ROLL_EFFECT_REGISTRY[item.key];
        if (!entry) return;
        if (entry.type === "combobox") {
            const cur = settings[entry.key] || entry.default;
            const next = cur === "none" ? "half" : cur === "half" ? "three-quarters" : "none";
            _applyEffectsPatch(char, { [entry.key]: next });
        } else {
            const nextVal = !Boolean(settings[entry.key]);
            const patch = { [entry.key]: nextVal };
            if (entry.key === "effects-exhaustion-2024" && nextVal) {
                patch["effects-exhaustion-2014"] = false;
            } else if (entry.key === "effects-exhaustion-2014" && nextVal) {
                patch["effects-exhaustion-2024"] = false;
            }
            _applyEffectsPatch(char, patch);
        }
    } else if (item.kind === "condition") {
        const condName = item.conditionName;
        const activeConditions = getCanonicalConditions(settings, _getEffectsCharState(char));
        const meta = activeConditions.get(condName);
        if (meta && meta.fromSheet && !meta.fromManual) {
            return;
        }
        const lower = condName.toLowerCase();
        const rawManual = Array.isArray(settings["effects-manual-conditions"])
            ? settings["effects-manual-conditions"]
            : [];
        const isManual = rawManual.some(c => String(c).toLowerCase() === lower);
        const next = isManual
            ? rawManual.filter(c => String(c).toLowerCase() !== lower)
            : [...rawManual, condName];
        _applyEffectsPatch(char, { "effects-manual-conditions": next });
    } else if (item.kind === "custom") {
        const customList = normalizeCustomRollEffects(settings["effects-custom"]);
        const next = customList.map(c => c.id === item.customId ? { ...c, enabled: !c.enabled } : c);
        _applyEffectsPatch(char, { "effects-custom": next });
    }
}

function _buildEffectRow(entry, char, settings, version = 2014, options = {}) {
    const { promotedItem = null, pinnedSet = new Set(), isTopMatch = false } = options;
    const row = _createTextEl("div", {
        class: `b20-effects-row${isTopMatch ? " b20-effects-row--top-match" : ""}`
    });

    if (entry.type === "combobox") {
        const currentVal = settings[entry.key] || entry.default;
        const label = _createTextEl("span", { class: "b20-effects-row-name" }, entry.name);
        const controls = _createTextEl("div", { class: "b20-effects-row-controls" });
        const select = _createTextEl("select", {
            class: "b20-effects-select",
            "data-setting-key": entry.key
        });
        for (const [val, text] of Object.entries(entry.choices || {})) {
            const opt = _createTextEl("option", { value: val, selected: val === currentVal }, text);
            select.append(opt);
        }
        select.addEventListener("change", () => {
            _applyEffectsPatch(char, { [entry.key]: select.value });
        });
        _appendPromotedBadges(controls, promotedItem, isTopMatch);
        controls.append(select);
        if (!entry.isRulePreference) {
            controls.append(_buildPinButton(entry.key, entry.name, char, pinnedSet));
        }
        row.append(label, controls);
        return row;
    }

    const active = Boolean(settings[entry.key]);
    const label = _createTextEl("label", { class: "b20-effects-toggle-label" });
    const checkbox = _createTextEl("input", {
        type: "checkbox",
        class: "b20-effects-checkbox",
        checked: active,
        "data-setting-key": entry.key
    });
    checkbox.addEventListener("change", () => {
        const patch = { [entry.key]: checkbox.checked };
        if (entry.key === "effects-exhaustion-2024" && checkbox.checked) {
            patch["effects-exhaustion-2014"] = false;
        } else if (entry.key === "effects-exhaustion-2014" && checkbox.checked) {
            patch["effects-exhaustion-2024"] = false;
        }
        _applyEffectsPatch(char, patch);
    });
    label.append(checkbox, _createTextEl("span", { class: "b20-effects-row-name" }, entry.name));
    const timingBadge = _getTimingBadgeLabel(entry.timing, version, entry);
    if (timingBadge) {
        label.append(_createTextEl("span", {
            class: `b20-effects-timing-pill b20-effects-timing-pill--${entry.timing}`,
            title: getEffectTimingNote(entry, version)
        }, timingBadge));
    }
    row.append(label);

    const controls = _createTextEl("div", { class: "b20-effects-row-controls" });
    _appendPromotedBadges(controls, promotedItem, isTopMatch);

    if (entry.dieSettingKey) {
        const dieVal = settings[entry.dieSettingKey] || entry.dieDefault;
        const dieSelect = _createTextEl("select", {
            class: "b20-effects-select b20-effects-select--compact",
            "data-setting-key": entry.dieSettingKey
        });
        for (const [val, text] of Object.entries(entry.dieChoices || {})) {
            dieSelect.append(_createTextEl("option", { value: val, selected: val === dieVal }, text));
        }
        dieSelect.addEventListener("change", () => {
            _applyEffectsPatch(char, { [entry.dieSettingKey]: dieSelect.value });
        });
        controls.append(dieSelect);
    }

    if (entry.bonusSettingKey) {
        const bonusVal = settings[entry.bonusSettingKey] || entry.bonusDefault;
        const bonusSelect = _createTextEl("select", {
            class: "b20-effects-select b20-effects-select--compact",
            "data-setting-key": entry.bonusSettingKey
        });
        for (const [val, text] of Object.entries(entry.bonusChoices || {})) {
            bonusSelect.append(_createTextEl("option", { value: val, selected: val === bonusVal }, text));
        }
        bonusSelect.addEventListener("change", () => {
            _applyEffectsPatch(char, { [entry.bonusSettingKey]: bonusSelect.value });
        });
        controls.append(bonusSelect);
    }

    if (entry.signSettingKey) {
        const signVal = settings[entry.signSettingKey] || entry.signDefault;
        const signSelect = _createTextEl("select", {
            class: "b20-effects-select b20-effects-select--compact",
            "data-setting-key": entry.signSettingKey
        });
        for (const [val, text] of Object.entries(entry.signChoices || {})) {
            signSelect.append(_createTextEl("option", { value: val, selected: val === signVal }, text));
        }
        signSelect.addEventListener("change", () => {
            _applyEffectsPatch(char, { [entry.signSettingKey]: signSelect.value });
        });
        controls.append(signSelect);
    }

    if (entry.statSettingKey) {
        const statVal = settings[entry.statSettingKey] || entry.statDefault;
        const statSelect = _createTextEl("select", {
            class: "b20-effects-select b20-effects-select--compact",
            "data-setting-key": entry.statSettingKey
        });
        for (const abbr of ROLL_EFFECT_ABILITIES) {
            statSelect.append(_createTextEl("option", { value: abbr, selected: abbr === statVal }, abbr));
        }
        statSelect.addEventListener("change", () => {
            _applyEffectsPatch(char, { [entry.statSettingKey]: statSelect.value });
        });
        controls.append(statSelect);
    }

    if (entry.quickRoll) {
        const rollBtn = _createTextEl("button", {
            type: "button",
            class: "b20-effects-mini-btn",
            title: `Roll ${entry.name}`
        }, _buildEffectsSvgIcon("dice", 12), "Roll");
        rollBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            _triggerBardicQuickRoll(char);
        });
        controls.append(rollBtn);
    }

    if (entry.lockKey) {
        const locked = Boolean(settings[entry.lockKey]);
        const lockBtn = _createTextEl("button", {
            type: "button",
            class: `b20-effects-lock-btn${locked ? " is-locked" : ""}`,
            title: locked ? "Locked (persists across rolls)" : "One-shot (consumes on matching roll)",
            "aria-label": locked ? `Unlock ${entry.name}` : `Lock ${entry.name}`,
            "aria-pressed": locked ? "true" : "false"
        }, _buildEffectsSvgIcon(locked ? "lock" : "unlock", 12));
        lockBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            _applyEffectsPatch(char, { [entry.lockKey]: !locked });
        });
        controls.append(lockBtn);
    }

    if (!entry.isRulePreference) {
        controls.append(_buildPinButton(entry.key, entry.name, char, pinnedSet));
    }

    if (controls.childNodes.length > 0) {
        row.append(controls);
    }
    return row;
}

function _buildConditionRow(condName, char, settings, state, options = {}) {
    const { promotedItem = null, pinnedSet = new Set(), isTopMatch = false, sectionTag = "" } = options;
    const activeConditions = getCanonicalConditions(settings, state);
    const meta = activeConditions.get(condName);
    const isManual = Boolean(meta && meta.fromManual);
    const isSheet = Boolean(meta && meta.fromSheet);
    const isActive = isManual || isSheet;
    const isSheetOnly = isSheet && !isManual;
    const lower = condName.toLowerCase();

    const rowAttrs = {
        class: `b20-effects-row b20-effects-condition-row${isTopMatch ? " b20-effects-row--top-match" : ""}`,
        "data-condition-name": condName
    };
    if (sectionTag) rowAttrs["data-section"] = sectionTag;
    const row = _createTextEl("div", rowAttrs);

    const sheetOnlyTitle = `${condName} is active on your D&D Beyond sheet`;
    const label = _createTextEl("label", {
        class: "b20-effects-toggle-label",
        title: isSheetOnly
            ? sheetOnlyTitle
            : (isSheet ? `${condName} (active on D&D Beyond sheet)` : condName)
    });
    const cb = _createTextEl("input", {
        type: "checkbox",
        class: "b20-effects-checkbox",
        checked: isActive,
        disabled: isSheetOnly,
        title: isSheetOnly ? sheetOnlyTitle : undefined
    });
    cb.addEventListener("change", () => {
        if (isSheetOnly) return;
        const rawManual = Array.isArray(settings["effects-manual-conditions"])
            ? settings["effects-manual-conditions"]
            : [];
        const next = isManual
            ? rawManual.filter(c => String(c).toLowerCase() !== lower)
            : [...rawManual, condName];
        _applyEffectsPatch(char, { "effects-manual-conditions": next });
    });
    const displayName = isSheet && !isManual ? `${condName} (DDB)` : condName;
    label.append(cb, _createTextEl("span", { class: "b20-effects-row-name" }, displayName));
    row.append(label);

    const controls = _createTextEl("div", { class: "b20-effects-row-controls" });
    _appendPromotedBadges(controls, promotedItem, isTopMatch);
    controls.append(_buildPinButton(`condition:${condName}`, condName, char, pinnedSet));
    row.append(controls);
    return row;
}

function _buildCustomEffectRow(custom, customList, char, settings, version, options = {}) {
    const { promotedItem = null, pinnedSet = new Set(), isTopMatch = false, sectionTag = "" } = options;
    const rowAttrs = {
        class: `b20-effects-row b20-effects-custom-row${isTopMatch ? " b20-effects-row--top-match" : ""}`,
        "data-custom-id": custom.id
    };
    if (sectionTag) rowAttrs["data-section"] = sectionTag;
    const itemRow = _createTextEl("div", rowAttrs);

    const label = _createTextEl("label", { class: "b20-effects-toggle-label" });
    const cb = _createTextEl("input", {
        type: "checkbox",
        class: "b20-effects-checkbox",
        checked: custom.enabled
    });
    cb.addEventListener("change", () => {
        const next = customList.map(c => c.id === custom.id ? { ...c, enabled: cb.checked } : c);
        _applyEffectsPatch(char, { "effects-custom": next });
    });
    const metaParts = [];
    if (custom.bonus) metaParts.push(custom.bonus);
    if (custom.advantage !== "none") metaParts.push(custom.advantage === "advantage" ? "Adv" : "Dis");
    if (custom.scopes.length > 0) metaParts.push(custom.scopes.join("/"));
    if (custom.oneShot) metaParts.push("1x");
    const metaText = metaParts.length > 0 ? ` (${metaParts.join(", ")})` : "";
    label.append(
        cb,
        _createTextEl("span", { class: "b20-effects-row-name" }, `${custom.name}${metaText}`)
    );
    const customTimingBadge = _getTimingBadgeLabel(custom.timing, version, custom);
    if (customTimingBadge) {
        label.append(_createTextEl("span", {
            class: `b20-effects-timing-pill b20-effects-timing-pill--${custom.timing}`,
            title: getEffectTimingNote({ timing: custom.timing }, version)
        }, customTimingBadge));
    }

    const controls = _createTextEl("div", { class: "b20-effects-row-controls" });
    _appendPromotedBadges(controls, promotedItem, isTopMatch);
    controls.append(_buildPinButton(`custom:${custom.id}`, custom.name, char, pinnedSet));

    const delBtn = _createTextEl("button", {
        type: "button",
        class: "b20-effects-delete-btn",
        title: `Delete ${custom.name}`,
        "aria-label": `Delete ${custom.name}`
    }, "×");
    delBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const nextCustom = customList.filter(c => c.id !== custom.id);
        const pinId = `custom:${custom.id}`;
        const curPins = normalizePinnedEffects(settings["effects-pinned"]);
        const patch = { "effects-custom": nextCustom };
        if (curPins.includes(pinId)) {
            patch["effects-pinned"] = curPins.filter(id => id !== pinId);
        }
        _applyEffectsPatch(char, patch);
    });
    controls.append(delBtn);
    itemRow.append(label, controls);
    return itemRow;
}

function _ensurePopoverChrome(popover) {
    if (popover.querySelector(".b20-effects-popover-body")) return;
    popover.textContent = "";

    const stopPopoverHotkeyLeak = (ev) => {
        const tag = ev && ev.target && ev.target.tagName ? String(ev.target.tagName).toUpperCase() : "";
        if ((tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") && ev.key !== "Escape" && !_isToggleEffectsShortcut(ev)) {
            if (typeof ev.stopPropagation === "function") {
                ev.stopPropagation();
            }
        }
    };
    popover.addEventListener("keydown", stopPopoverHotkeyLeak);
    popover.addEventListener("keyup", stopPopoverHotkeyLeak);

    const closeBtn = _createTextEl("button", {
        type: "button",
        class: "b20-effects-close-btn",
        "aria-label": "Close"
    }, "×");
    closeBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        _closeEffectsPopover();
    });

    const header = _createTextEl("div", { class: "b20-effects-popover-header" },
        _createTextEl("span", { class: "b20-effects-popover-title" }, "Roll Effects & Conditions"),
        closeBtn
    );

    const searchInput = _createTextEl("input", {
        type: "search",
        class: "b20-effects-search-input",
        placeholder: "Search effects, classes, or roll types...",
        "aria-label": "Search effects, classes, or roll types"
    });
    const clearSearchBtn = _createTextEl("button", {
        type: "button",
        class: "b20-effects-search-clear",
        title: "Clear search",
        "aria-label": "Clear search",
        style: "display: none;"
    }, "×");
    const activeFilterBtn = _createTextEl("button", {
        type: "button",
        class: "b20-effects-active-filter-btn",
        "aria-pressed": "false",
        title: "Show only active effects and conditions"
    }, "Active");

    searchInput.addEventListener("input", () => {
        ROLL_EFFECTS_UI_STATE.searchQuery = searchInput.value || "";
        const activeChar = ROLL_EFFECTS_UI_STATE.character;
        if (activeChar) {
            updateRollEffectsBar(activeChar);
        } else {
            _renderEffectsPopoverBody(popover, activeChar);
        }
    });
    searchInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
            const query = ROLL_EFFECTS_UI_STATE.searchQuery;
            if (query.trim() === "") return;
            const activeChar = ROLL_EFFECTS_UI_STATE.character;
            const results = searchRollEffects(
                query,
                _getEffectsCharSettings(activeChar),
                _getEffectsCharState(activeChar),
                { activeOnly: ROLL_EFFECTS_UI_STATE.activeOnly }
            );
            if (results.length > 0) {
                if (typeof ev.preventDefault === "function") ev.preventDefault();
                if (typeof ev.stopPropagation === "function") ev.stopPropagation();
                _toggleSearchResult(activeChar, results[0]);
                _focusEffectsSearchInput(popover);
            }
        }
    });
    clearSearchBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        ROLL_EFFECTS_UI_STATE.searchQuery = "";
        searchInput.value = "";
        const activeChar = ROLL_EFFECTS_UI_STATE.character;
        if (activeChar) {
            updateRollEffectsBar(activeChar);
        } else {
            _renderEffectsPopoverBody(popover, activeChar);
        }
        _focusEffectsSearchInput(popover);
    });
    activeFilterBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        ROLL_EFFECTS_UI_STATE.activeOnly = !ROLL_EFFECTS_UI_STATE.activeOnly;
        const activeChar = ROLL_EFFECTS_UI_STATE.character;
        if (activeChar) {
            updateRollEffectsBar(activeChar);
        } else {
            _renderEffectsPopoverBody(popover, activeChar);
        }
    });

    const searchBar = _createTextEl("div", { class: "b20-effects-search-bar" },
        searchInput,
        clearSearchBtn,
        activeFilterBtn
    );

    const body = _createTextEl("div", { class: "b20-effects-popover-body" });

    const clearBtn = _createTextEl("button", {
        type: "button",
        class: "b20-effects-clear-btn"
    }, "Clear Active");
    clearBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const activeChar = ROLL_EFFECTS_UI_STATE.character;
        _applyEffectsPatch(activeChar, buildClearActiveEffectsPatch(_getEffectsCharSettings(activeChar)));
    });
    const footer = _createTextEl("div", { class: "b20-effects-popover-footer" }, clearBtn);

    popover.append(header, searchBar, body, footer);
}

function _syncPopoverTheme(popover) {
    if (!popover || !popover.classList || typeof document === "undefined" || typeof document.querySelector !== "function") return;
    const isLightSheet = Boolean(
        document.querySelector(".ct-character-sheet") &&
        !document.querySelector(".ct-character-sheet--dark-mode")
    );
    if (isLightSheet) {
        popover.classList.add("b20-effects-popover--light");
    } else {
        popover.classList.remove("b20-effects-popover--light");
    }
    if (typeof _syncSheetThemeColor === "function") {
        _syncSheetThemeColor(popover);
    }
}

function _syncPopoverChrome(popover, char) {
    _syncPopoverTheme(popover);
    const searchInput = popover.querySelector(".b20-effects-search-input");
    const clearSearchBtn = popover.querySelector(".b20-effects-search-clear");
    const activeFilterBtn = popover.querySelector(".b20-effects-active-filter-btn");

    if (searchInput && searchInput.value !== ROLL_EFFECTS_UI_STATE.searchQuery) {
        searchInput.value = ROLL_EFFECTS_UI_STATE.searchQuery;
    }
    if (clearSearchBtn) {
        clearSearchBtn.style.display = ROLL_EFFECTS_UI_STATE.searchQuery ? "inline-flex" : "none";
    }
    if (activeFilterBtn) {
        const settings = _getEffectsCharSettings(char);
        const state = _getEffectsCharState(char);
        const activeCount = getActiveRollEffectItems(settings, state).length;
        activeFilterBtn.textContent = activeCount > 0 ? `Active (${activeCount})` : "Active";
        activeFilterBtn.setAttribute("aria-pressed", ROLL_EFFECTS_UI_STATE.activeOnly ? "true" : "false");
        if (ROLL_EFFECTS_UI_STATE.activeOnly) {
            activeFilterBtn.classList.add("is-active");
        } else {
            activeFilterBtn.classList.remove("is-active");
        }
    }
}

function _renderDiscoveryItemRow(item, ctx) {
    const { char, settings, state, version, customList, customById, pinnedSet, promotedById, isTopMatch = false, sectionTag = "" } = ctx;
    const promotedItem = item.reasons ? item : (promotedById.get(item.id) || null);
    if (item.kind === "builtin") {
        const entry = ROLL_EFFECT_REGISTRY[item.key];
        if (!entry) return null;
        return _buildEffectRow(entry, char, settings, version, { promotedItem, pinnedSet, isTopMatch });
    }
    if (item.kind === "condition") {
        return _buildConditionRow(item.conditionName, char, settings, state, { promotedItem, pinnedSet, isTopMatch, sectionTag });
    }
    if (item.kind === "custom") {
        const custom = item.custom || customById.get(item.customId);
        if (!custom) return null;
        return _buildCustomEffectRow(custom, customList, char, settings, version, { promotedItem, pinnedSet, isTopMatch, sectionTag });
    }
    return null;
}

function _renderEffectsPopoverBody(popover, char) {
    _ensurePopoverChrome(popover);
    _syncPopoverChrome(popover, char);

    const body = popover.querySelector(".b20-effects-popover-body");
    if (!body) return;
    const prevScrollTop = body.scrollTop || 0;
    body.textContent = "";

    const settings = _getEffectsCharSettings(char);
    const state = _getEffectsCharState(char);
    const version = Number(char && char._version) || 2014;
    const pinnedSet = new Set(normalizePinnedEffects(settings["effects-pinned"]));
    const selectedPartyClasses = normalizePartyClasses(settings["effects-party-classes"]);
    const partyClassSet = new Set(selectedPartyClasses);
    const customList = normalizeCustomRollEffects(settings["effects-custom"]);
    const customById = new Map(customList.map(c => [c.id, c]));
    const promoted = getPromotedRollEffects(settings, state);
    const promotedById = new Map(promoted.map(p => [p.id, p]));
    const ctx = { char, settings, state, version, customList, customById, pinnedSet, promotedById };

    const trimmedQuery = ROLL_EFFECTS_UI_STATE.searchQuery.trim();

    if (ROLL_EFFECTS_UI_STATE.activeOnly) {
        const activeItems = searchRollEffects(ROLL_EFFECTS_UI_STATE.searchQuery, settings, state, { activeOnly: true });
        const activeSection = _createTextEl("div", { class: "b20-effects-section b20-effects-active-section" },
            _createTextEl("div", { class: "b20-effects-section-title" }, `Active Effects & Conditions (${activeItems.length})`)
        );
        if (activeItems.length === 0) {
            const showAllBtn = _createTextEl("button", {
                type: "button",
                class: "b20-effects-show-all-btn"
            }, "Show all");
            showAllBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                ROLL_EFFECTS_UI_STATE.activeOnly = false;
                updateRollEffectsBar(char);
            });
            activeSection.append(_createTextEl("div", { class: "b20-effects-empty-state" },
                _createTextEl("div", { class: "b20-effects-empty-text" }, "No active effects or conditions"),
                showAllBtn
            ));
        } else {
            for (let i = 0; i < activeItems.length; i++) {
                const row = _renderDiscoveryItemRow(activeItems[i], {
                    ...ctx,
                    isTopMatch: trimmedQuery !== "" && i === 0,
                    sectionTag: "active"
                });
                if (row) activeSection.append(row);
            }
        }
        body.append(activeSection);
        if (prevScrollTop) body.scrollTop = prevScrollTop;
        return;
    }

    if (trimmedQuery !== "") {
        const results = searchRollEffects(ROLL_EFFECTS_UI_STATE.searchQuery, settings, state);
        const searchSection = _createTextEl("div", { class: "b20-effects-section b20-effects-search-section" },
            _createTextEl("div", { class: "b20-effects-section-title" }, `Search Results (${results.length})`)
        );
        if (results.length === 0) {
            const createBtn = _createTextEl("button", {
                type: "button",
                class: "b20-effects-create-from-search"
            }, `+ Create custom effect "${trimmedQuery}"`);
            createBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                ROLL_EFFECTS_UI_STATE.pendingCustomName = trimmedQuery;
                ROLL_EFFECTS_UI_STATE.searchQuery = "";
                const searchInput = popover.querySelector(".b20-effects-search-input");
                if (searchInput) searchInput.value = "";
                ROLL_EFFECTS_UI_STATE.customFormOpen = true;
                updateRollEffectsBar(char);
                const updatedBody = popover.querySelector(".b20-effects-popover-body");
                if (updatedBody) {
                    updatedBody.scrollTop = updatedBody.scrollHeight;
                }
                const customForm = popover.querySelector(".b20-effects-custom-form");
                const formInputs = customForm ? customForm.querySelectorAll(".b20-effects-input") : [];
                const focusTarget = formInputs[1] || formInputs[0];
                if (focusTarget && typeof focusTarget.focus === "function") {
                    try {
                        focusTarget.focus({ preventScroll: true });
                    } catch (_err) {
                        focusTarget.focus();
                    }
                }
            });
            searchSection.append(_createTextEl("div", { class: "b20-effects-empty-state" },
                _createTextEl("div", { class: "b20-effects-empty-text" }, "No matching effects"),
                createBtn
            ));
        } else {
            for (let i = 0; i < results.length; i++) {
                const row = _renderDiscoveryItemRow(results[i], {
                    ...ctx,
                    isTopMatch: i === 0,
                    sectionTag: "search"
                });
                if (row) searchSection.append(row);
            }
        }
        body.append(searchSection);
        if (prevScrollTop) body.scrollTop = prevScrollTop;
        return;
    }

    const remindVal = [REMIND_MODES.PROMPT, REMIND_MODES.AFTER_ONLY, REMIND_MODES.AUTO].includes(settings["effects-remind-mode"])
        ? settings["effects-remind-mode"]
        : REMIND_MODES.PROMPT;
    const remindSelect = _createTextEl("select", {
        class: "b20-effects-select b20-effects-remind-select",
        "data-setting-key": "effects-remind-mode"
    },
        _createTextEl("option", { value: REMIND_MODES.PROMPT, selected: remindVal === REMIND_MODES.PROMPT }, "Remind me (5e timing)"),
        _createTextEl("option", { value: REMIND_MODES.AFTER_ONLY, selected: remindVal === REMIND_MODES.AFTER_ONLY }, "Post-roll reminders only"),
        _createTextEl("option", { value: REMIND_MODES.AUTO, selected: remindVal === REMIND_MODES.AUTO }, "Auto-apply all (no prompts)")
    );
    remindSelect.addEventListener("change", () => {
        _applyEffectsPatch(char, { "effects-remind-mode": remindSelect.value });
    });
    const remindBar = _createTextEl("div", { class: "b20-effects-remind-bar" },
        _createTextEl("span", {
            class: "b20-effects-remind-label",
            title: "Choose whether optional 5e roll effects prompt before rolling, remind after rolling, or auto-apply."
        }, "Remind Me"),
        remindSelect
    );
    body.append(remindBar);

    const partyBtn = _createTextEl("button", {
        type: "button",
        class: `b20-effects-party-btn${ROLL_EFFECTS_UI_STATE.partyPickerOpen || selectedPartyClasses.length > 0 ? " is-active" : ""}`,
        "aria-expanded": ROLL_EFFECTS_UI_STATE.partyPickerOpen ? "true" : "false"
    }, selectedPartyClasses.length > 0 ? `Party (${selectedPartyClasses.length})` : "Party");
    partyBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        ROLL_EFFECTS_UI_STATE.partyPickerOpen = !ROLL_EFFECTS_UI_STATE.partyPickerOpen;
        updateRollEffectsBar(char);
    });

    const promotedSection = _createTextEl("div", { class: "b20-effects-section b20-effects-promoted-section" },
        _createTextEl("div", { class: "b20-effects-section-header" },
            _createTextEl("div", { class: "b20-effects-section-title" }, "Party & Pinned"),
            partyBtn
        )
    );

    if (ROLL_EFFECTS_UI_STATE.partyPickerOpen) {
        const partyGrid = _createTextEl("div", { class: "b20-effects-party-grid" });
        for (const cls of Object.values(ROLL_EFFECT_PARTY_CLASSES)) {
            const isSelected = partyClassSet.has(cls.id);
            const pill = _createTextEl("button", {
                type: "button",
                class: `b20-effects-party-pill${isSelected ? " is-active" : ""}`,
                "data-party-class": cls.id,
                "aria-pressed": isSelected ? "true" : "false"
            }, cls.label);
            pill.addEventListener("click", (ev) => {
                ev.stopPropagation();
                const next = isSelected
                    ? selectedPartyClasses.filter(id => id !== cls.id)
                    : [...selectedPartyClasses, cls.id];
                _applyEffectsPatch(char, { "effects-party-classes": next });
            });
            partyGrid.append(pill);
        }
        promotedSection.append(partyGrid);
    }

    if (promoted.length > 0) {
        for (const item of promoted) {
            const row = _renderDiscoveryItemRow(item, { ...ctx, sectionTag: "promoted" });
            if (row) promotedSection.append(row);
        }
    } else if (!ROLL_EFFECTS_UI_STATE.partyPickerOpen) {
        promotedSection.append(_createTextEl("div", { class: "b20-effects-empty-hint" }, "Pick your party's classes or pin frequent effects"));
    }
    body.append(promotedSection);

    const promotedBuiltinKeys = new Set(promoted.filter(p => p.kind === "builtin").map(p => p.key));

    const coreEntries = Object.values(ROLL_EFFECT_REGISTRY).filter(e => e.tier === "core" && !promotedBuiltinKeys.has(e.key));
    if (coreEntries.length > 0) {
        const coreSection = _createTextEl("div", { class: "b20-effects-section" },
            _createTextEl("div", { class: "b20-effects-section-title" }, "Core Buffs & Debuffs")
        );
        for (const entry of coreEntries) {
            coreSection.append(_buildEffectRow(entry, char, settings, version, { pinnedSet }));
        }
        body.append(coreSection);
    }

    const condSection = _createTextEl("div", { class: "b20-effects-section" },
        _createTextEl("div", { class: "b20-effects-section-title" }, "Conditions & Exhaustion")
    );
    condSection.append(_buildEffectRow(ROLL_EFFECT_REGISTRY["effects-auto-conditions"], char, settings, version, { pinnedSet }));
    condSection.append(_buildEffectRow(ROLL_EFFECT_REGISTRY["effects-exhaustion-2024"], char, settings, version, { pinnedSet }));
    condSection.append(_buildEffectRow(ROLL_EFFECT_REGISTRY["effects-exhaustion-2014"], char, settings, version, { pinnedSet }));

    const manualList = Array.isArray(settings["effects-manual-conditions"])
        ? settings["effects-manual-conditions"].map(c => String(c).toLowerCase())
        : [];
    const sheetList = settings["effects-auto-conditions"]
        ? state.conditions.map(c => String(c).toLowerCase())
        : [];
    const condGrid = _createTextEl("div", { class: "b20-effects-condition-grid" });
    for (const condName of Object.keys(CONDITION_ROLL_EFFECTS)) {
        const lower = condName.toLowerCase();
        const isManual = manualList.includes(lower);
        const isSheet = sheetList.includes(lower);
        const isActive = isManual || isSheet;
        const condItem = _createTextEl("span", { class: "b20-effects-condition-item" });
        const btn = _createTextEl("button", {
            type: "button",
            class: `b20-effects-pill${isActive ? " is-active" : ""}${isSheet && !isManual ? " is-sheet" : ""}`,
            title: isSheet ? `${condName} (active on D&D Beyond sheet)` : condName
        }, isSheet && !isManual ? `${condName} (DDB)` : condName);
        btn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            const rawManual = Array.isArray(settings["effects-manual-conditions"])
                ? settings["effects-manual-conditions"]
                : [];
            const next = isManual
                ? rawManual.filter(c => String(c).toLowerCase() !== lower)
                : [...rawManual, condName];
            _applyEffectsPatch(char, { "effects-manual-conditions": next });
        });
        condItem.append(btn, _buildPinButton(`condition:${condName}`, condName, char, pinnedSet));
        condGrid.append(condItem);
    }
    condSection.append(condGrid);
    body.append(condSection);

    const extendedEntries = Object.values(ROLL_EFFECT_REGISTRY).filter(e => e.tier === "extended" && !promotedBuiltinKeys.has(e.key));
    if (extendedEntries.length > 0) {
        const moreDetails = _createTextEl("details", { class: "b20-effects-details" },
            _createTextEl("summary", { class: "b20-effects-details-summary" }, "More 5e Effects")
        );
        if (ROLL_EFFECTS_UI_STATE.moreOpen) {
            moreDetails.open = true;
            moreDetails.setAttribute("open", "");
        }
        moreDetails.addEventListener("toggle", () => {
            ROLL_EFFECTS_UI_STATE.moreOpen = Boolean(moreDetails.open);
        });
        for (const entry of extendedEntries) {
            moreDetails.append(_buildEffectRow(entry, char, settings, version, { pinnedSet }));
        }
        body.append(moreDetails);
    }

    const customSection = _createTextEl("div", { class: "b20-effects-section" },
        _createTextEl("div", { class: "b20-effects-section-title" }, "Custom Modifiers")
    );
    for (const custom of customList) {
        customSection.append(_buildCustomEffectRow(custom, customList, char, settings, version, { pinnedSet, sectionTag: "custom" }));
    }

    const toggleFormBtn = _createTextEl("button", {
        type: "button",
        class: "b20-effects-add-toggle"
    }, ROLL_EFFECTS_UI_STATE.customFormOpen ? "− Hide Custom Form" : "+ Add Custom Effect");
    toggleFormBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        ROLL_EFFECTS_UI_STATE.customFormOpen = !ROLL_EFFECTS_UI_STATE.customFormOpen;
        if (!ROLL_EFFECTS_UI_STATE.customFormOpen) {
            ROLL_EFFECTS_UI_STATE.pendingCustomName = "";
        }
        updateRollEffectsBar(char);
    });
    customSection.append(toggleFormBtn);

    if (ROLL_EFFECTS_UI_STATE.customFormOpen) {
        const form = _createTextEl("div", { class: "b20-effects-custom-form" });
        const nameInput = _createTextEl("input", {
            type: "text",
            class: "b20-effects-input",
            placeholder: "Name (e.g. Inspiring Leader)"
        });
        if (ROLL_EFFECTS_UI_STATE.pendingCustomName) {
            nameInput.value = ROLL_EFFECTS_UI_STATE.pendingCustomName;
        }
        nameInput.addEventListener("input", () => {
            ROLL_EFFECTS_UI_STATE.pendingCustomName = nameInput.value;
        });
        const bonusInput = _createTextEl("input", {
            type: "text",
            class: "b20-effects-input",
            placeholder: "Bonus (e.g. +1d4 or +2)"
        });
        const advSelect = _createTextEl("select", { class: "b20-effects-select" },
            _createTextEl("option", { value: "none", selected: true }, "Adv/Dis: None"),
            _createTextEl("option", { value: "advantage" }, "Advantage"),
            _createTextEl("option", { value: "disadvantage" }, "Disadvantage")
        );
        const timingSelect = _createTextEl("select", {
            class: "b20-effects-select b20-effects-custom-timing",
            "aria-label": "Timing"
        },
            _createTextEl("option", { value: ROLL_TIMING.ALWAYS, selected: true }, "Always (auto)"),
            _createTextEl("option", { value: ROLL_TIMING.BEFORE }, "Before roll"),
            _createTextEl("option", { value: ROLL_TIMING.EITHER }, "Before or after"),
            _createTextEl("option", { value: ROLL_TIMING.AFTER }, "After roll")
        );
        const scopeRow = _createTextEl("div", { class: "b20-effects-scope-pills" });
        const errorEl = _createTextEl("div", {
            class: "b20-effects-form-error",
            role: "alert",
            style: "display: none;"
        });
        const clearValidation = () => {
            bonusInput.removeAttribute("aria-invalid");
            advSelect.removeAttribute("aria-invalid");
            scopeRow.removeAttribute("aria-invalid");
            errorEl.textContent = "";
            errorEl.style.display = "none";
        };
        const showValidationError = (message, invalidEl) => {
            clearValidation();
            if (invalidEl) {
                invalidEl.setAttribute("aria-invalid", "true");
            }
            errorEl.textContent = message;
            errorEl.style.display = "block";
        };
        bonusInput.addEventListener("input", clearValidation);
        advSelect.addEventListener("change", clearValidation);

        const scopeDefs = [
            { scope: "attack", label: "Atk" },
            { scope: "save", label: "Save" },
            { scope: "check", label: "Check" },
            { scope: "initiative", label: "Init" },
            { scope: "damage", label: "Dmg" }
        ];
        const selectedScopes = new Set(["attack"]);
        for (const sd of scopeDefs) {
            const pill = _createTextEl("button", {
                type: "button",
                class: `b20-effects-pill${selectedScopes.has(sd.scope) ? " is-active" : ""}`,
                "data-scope": sd.scope
            }, sd.label);
            pill.addEventListener("click", (ev) => {
                ev.stopPropagation();
                if (selectedScopes.has(sd.scope)) {
                    selectedScopes.delete(sd.scope);
                    pill.classList.remove("is-active");
                } else {
                    selectedScopes.add(sd.scope);
                    pill.classList.add("is-active");
                }
                clearValidation();
            });
            scopeRow.append(pill);
        }
        const oneShotLabel = _createTextEl("label", { class: "b20-effects-toggle-label" });
        const oneShotCb = _createTextEl("input", { type: "checkbox", class: "b20-effects-checkbox" });
        oneShotLabel.append(oneShotCb, _createTextEl("span", {}, "One-shot (consume after roll)"));

        const submitBtn = _createTextEl("button", {
            type: "button",
            class: "b20-effects-submit-btn"
        }, "Add");
        submitBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            const rawBonus = bonusInput.value.trim();
            const created = normalizeCustomRollEffect({
                id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: nameInput.value,
                enabled: true,
                bonus: rawBonus,
                advantage: advSelect.value,
                scopes: Array.from(selectedScopes),
                oneShot: oneShotCb.checked,
                timing: timingSelect.value
            });
            if (!created) return;
            if (rawBonus !== "" && !created.bonus) {
                showValidationError("Invalid bonus formula (use e.g. +1d4 or +2).", bonusInput);
                return;
            }
            if (created.scopes.length === 0) {
                showValidationError("Select at least one roll scope.", scopeRow);
                return;
            }
            if (created.scopes.every(s => s === "damage") && !created.bonus) {
                showValidationError("Damage-only effects require a bonus formula.", bonusInput);
                return;
            }
            if (!created.bonus && created.advantage === "none") {
                showValidationError("Enter a bonus formula or choose Advantage/Disadvantage.", bonusInput);
                return;
            }
            clearValidation();
            ROLL_EFFECTS_UI_STATE.customFormOpen = false;
            ROLL_EFFECTS_UI_STATE.pendingCustomName = "";
            _applyEffectsPatch(char, { "effects-custom": [...customList, created] });
        });

        form.append(nameInput, bonusInput, advSelect, timingSelect, scopeRow, oneShotLabel, errorEl, submitBtn);
        customSection.append(form);
    }

    body.append(customSection);
    if (prevScrollTop) {
        body.scrollTop = prevScrollTop;
    }
}

function _toggleEffectsPopover(char, anchorEl = null) {
    const bar = ROLL_EFFECTS_UI_STATE.bar;
    const popover = ROLL_EFFECTS_UI_STATE.popover;
    if (!bar || !popover) return;
    ROLL_EFFECTS_UI_STATE.popoverOpen = !ROLL_EFFECTS_UI_STATE.popoverOpen;
    const trigger = bar.querySelector(".b20-effects-trigger");
    if (trigger) {
        trigger.setAttribute("aria-expanded", ROLL_EFFECTS_UI_STATE.popoverOpen ? "true" : "false");
    }
    if (ROLL_EFFECTS_UI_STATE.popoverOpen) {
        const resolvedAnchor = anchorEl || trigger;
        ROLL_EFFECTS_UI_STATE.popoverAnchor = resolvedAnchor;
        ROLL_EFFECTS_UI_STATE.searchQuery = "";
        _syncPopoverTheme(popover);
        _renderEffectsPopoverBody(popover, char || ROLL_EFFECTS_UI_STATE.character);
        popover.style.display = "flex";
        _positionEffectsPopover(resolvedAnchor, popover);
        _focusEffectsSearchInput(popover);
    } else {
        ROLL_EFFECTS_UI_STATE.popoverAnchor = null;
        ROLL_EFFECTS_UI_STATE.searchQuery = "";
        ROLL_EFFECTS_UI_STATE.activeOnly = false;
        ROLL_EFFECTS_UI_STATE.partyPickerOpen = false;
        popover.style.display = "none";
    }
    ROLL_EFFECTS_UI_STATE.lastSignature = _computeEffectsUiSignature(char || ROLL_EFFECTS_UI_STATE.character);
}

function removeRollEffectsUI() {
    _closeEffectsPopover();
    for (const key of ["bar", "strip", "popover"]) {
        _removeNode(ROLL_EFFECTS_UI_STATE[key]);
        ROLL_EFFECTS_UI_STATE[key] = null;
    }
    ROLL_EFFECTS_UI_STATE.lastSignature = "";
    ROLL_EFFECTS_UI_STATE.character = null;
    if (ROLL_EFFECTS_UI_STATE.activeReminder) {
        dismissPostRollEffectsReminder();
    }
    for (const node of document.querySelectorAll(".b20-sheet-hints-row, .b20-sheet-hints-inline, .b20-effects-sidebar-preview, .b20-effects-conditions-drawer")) {
        _removeNode(node);
    }
    for (const node of document.querySelectorAll("[data-b20-breakdown]")) {
        const previous = sheetModifierCache.get(node);
        if (previous) {
            if (previous.title == null) node.removeAttribute("title");
            else node.setAttribute("title", previous.title);
            sheetModifierCache.delete(node);
        }
        for (const key of ["value", "tone", "extra", "breakdown"]) node.removeAttribute("data-b20-" + key);
    }
    for (const hint of document.querySelectorAll(".beyond20-quick-roll-effects-hint")) {
        hint.style.display = "none";
        hint.textContent = "";
    }
}

function injectRollEffectsBar(char) {
    if (typeof document === "undefined" || !char) return;
    if (!char.getGlobalSetting("roll-effects-enabled", false)) {
        if (ROLL_EFFECTS_UI_STATE.character || ROLL_EFFECTS_UI_STATE.activeReminder) removeRollEffectsUI();
        return;
    }
    _ensureGlobalPopoverListeners();
    ROLL_EFFECTS_UI_STATE.character = char;

    const existingBar = ROLL_EFFECTS_UI_STATE.bar;
    const inDom = existingBar && document.body && typeof document.body.contains === "function" && document.body.contains(existingBar);
    if (!inDom) {
        const found = _findRollEffectsAnchor();
        if (!found) return;

        const bar = _createTextEl("div", {
            class: `ct-character-header-${found.type}__group b20-effects-bar`
        });
        const trigger = _createTextEl("button", {
            type: "button",
            class: `ct-character-header-${found.type}__button b20-effects-trigger`,
            "aria-expanded": "false",
            title: "Beyond20 Roll Effects & Conditions (Alt+E)"
        },
            _createTextEl("span", { class: `ct-character-header-${found.type}__button-label b20-effects-trigger-label` }, "Effects"),
            _createTextEl("span", { class: "b20-effects-count", style: "display: none;" })
        );
        trigger.addEventListener("click", (ev) => {
            ev.stopPropagation();
            _toggleEffectsPopover(ROLL_EFFECTS_UI_STATE.character, trigger);
        });
        bar.append(trigger);
        found.anchor.after(bar);
        ROLL_EFFECTS_UI_STATE.bar = bar;

        if (!ROLL_EFFECTS_UI_STATE.popover || !document.body.contains(ROLL_EFFECTS_UI_STATE.popover)) {
            const popover = _createTextEl("div", {
                class: "b20-effects-popover",
                style: "display: none;"
            });
            _syncPopoverTheme(popover);
            document.body.append(popover);
            ROLL_EFFECTS_UI_STATE.popover = popover;
        }
        ROLL_EFFECTS_UI_STATE.lastSignature = "";
    }

    const existingStrip = ROLL_EFFECTS_UI_STATE.strip;
    const stripInDom = existingStrip && document.body && typeof document.body.contains === "function" && document.body.contains(existingStrip);
    if (!stripInDom) {
        const stripAnchor = _findSheetStripAnchor();
        if (stripAnchor) {
            const strip = _createTextEl("div", {
                class: "b20-effects-sheet-strip",
                style: "display: none;"
            });
            if (stripAnchor.mode === "after") {
                stripAnchor.el.after(strip);
            } else {
                _prependNode(stripAnchor.el, strip);
            }
            ROLL_EFFECTS_UI_STATE.strip = strip;
            ROLL_EFFECTS_UI_STATE.lastSignature = "";
        }
    }

    updateRollEffectsBar(char);
    updateSheetRollEffectHints(char);
}

function updateRollEffectsBar(char) {
    const targetChar = char || ROLL_EFFECTS_UI_STATE.character;
    if (!targetChar || !targetChar.getGlobalSetting("roll-effects-enabled", false)) return;
    ROLL_EFFECTS_UI_STATE.character = targetChar;

    const bar = ROLL_EFFECTS_UI_STATE.bar;
    if (!bar) return;

    _syncPopoverTheme(ROLL_EFFECTS_UI_STATE.popover);

    const sig = _computeEffectsUiSignature(targetChar);
    if (sig === ROLL_EFFECTS_UI_STATE.lastSignature) return;
    ROLL_EFFECTS_UI_STATE.lastSignature = sig;

    _renderEffectsTriggerAndStrip(bar, ROLL_EFFECTS_UI_STATE.strip, targetChar);
    if (ROLL_EFFECTS_UI_STATE.popoverOpen && ROLL_EFFECTS_UI_STATE.popover) {
        _renderEffectsPopoverBody(ROLL_EFFECTS_UI_STATE.popover, targetChar);
        const anchor = (ROLL_EFFECTS_UI_STATE.popoverAnchor &&
            typeof document !== "undefined" && document.body &&
            typeof document.body.contains === "function" &&
            document.body.contains(ROLL_EFFECTS_UI_STATE.popoverAnchor))
            ? ROLL_EFFECTS_UI_STATE.popoverAnchor
            : bar.querySelector(".b20-effects-trigger");
        _positionEffectsPopover(anchor, ROLL_EFFECTS_UI_STATE.popover);
    }
    updateSheetRollEffectHints(targetChar);
    if (typeof document !== "undefined" && typeof document.querySelector === "function") {
        const condPane = document.querySelector(".ct-condition-manage-pane");
        if (condPane) {
            injectConditionsDrawerEffects(targetChar, condPane);
        }
    }
}

async function promptPreRollEffects(rollLabel, items = []) {
    if (!Array.isArray(items) || items.length === 0) {
        return { selectedIds: new Set() };
    }
    if (typeof dndbeyondDiceRoller === "undefined" || !dndbeyondDiceRoller ||
        !dndbeyondDiceRoller._prompter || typeof dndbeyondDiceRoller._prompter.prompt !== "function") {
        return { selectedIds: new Set(items.map(item => item.id)) };
    }

    const safeTitle = `Roll Modifiers: ${_escapeEffectsHtml(rollLabel || "Roll")}`;
    const hasEither = items.some(item => item.canDecideAfter);
    const rowsHtml = items.map((item) => {
        const safeId = _escapeEffectsHtml(item.id);
        const safeLabel = _escapeEffectsHtml(item.shortLabel || item.label);
        const safeNote = _escapeEffectsHtml(item.timingNote || "");
        const timingKey = _escapeEffectsHtml(item.timing || ROLL_TIMING.BEFORE);
        const badgeText = _escapeEffectsHtml(_getTimingBadgeLabel(item.timing, 2014, item) || item.timing);
        const checkedAttr = item.defaultChecked ? " checked" : "";
        return (
            `<label class="b20-effects-prompt-row" title="${safeNote}">` +
            `<input type="checkbox" class="b20-effects-prompt-cb" data-effect-id="${safeId}"${checkedAttr} />` +
            `<span class="b20-effects-prompt-label">${safeLabel}</span>` +
            `<span class="b20-effects-timing-pill b20-effects-timing-pill--${timingKey}">${badgeText}</span>` +
            `</label>`
        );
    }).join("");
    const hintHtml = hasEither
        ? `<p class="b20-effects-prompt-hint">Unchecked &#39;Before or after&#39; effects will stay available in a post-roll reminder.</p>`
        : "";
    const formHtml = `<form class="b20-effects-prompt-form">${rowsHtml}${hintHtml}</form>`;

    const shouldPauseHotkeys = typeof handleHotKeys !== "undefined" && handleHotKeys &&
        typeof pauseHotkeyHandling === "function" && typeof resumeHotkeyHandling === "function";
    if (shouldPauseHotkeys) {
        pauseHotkeyHandling();
    }
    let el;
    try {
        el = await dndbeyondDiceRoller._prompter.prompt(safeTitle, formHtml, "Roll", "Cancel");
    } finally {
        if (shouldPauseHotkeys) {
            resumeHotkeyHandling();
        }
    }
    if (el === null || el === undefined) {
        return null;
    }

    const selectedIds = new Set();
    const root = el && el[0] ? el[0] : el;
    if (root && typeof root.querySelectorAll === "function") {
        const checkboxes = root.querySelectorAll(".b20-effects-prompt-cb");
        for (const cb of checkboxes) {
            if (cb.checked) {
                const id = cb.getAttribute("data-effect-id");
                if (id) selectedIds.add(id);
            }
        }
    } else if (el && typeof el.find === "function") {
        const checkboxes = el.find(".b20-effects-prompt-cb");
        const len = checkboxes.length || 0;
        for (let i = 0; i < len; i++) {
            const cb = checkboxes[i] || (typeof checkboxes.eq === "function" ? checkboxes.eq(i)[0] : null);
            if (cb && cb.checked) {
                const id = cb.getAttribute ? cb.getAttribute("data-effect-id") : null;
                if (id) selectedIds.add(id);
            }
        }
    }
    return { selectedIds };
}

function _sendRollEffectsRuntimeMessage(payload) {
    try {
        if (typeof chrome !== "undefined" && chrome && chrome.runtime && typeof chrome.runtime.sendMessage === "function") {
            chrome.runtime.sendMessage(payload);
        }
    } catch (err) {
        console.warn("Beyond20: Failed to send roll effects reminder message:", err);
    }
}

function _generateReminderId() {
    return `b20-rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function dismissPostRollEffectsReminder() {
    const active = ROLL_EFFECTS_UI_STATE.activeReminder;
    ROLL_EFFECTS_UI_STATE.activeReminder = null;
    if (typeof dismissRollEffectsToast === "function") {
        dismissRollEffectsToast(active ? { reminderId: active.reminderId } : {});
    }
}

function applyActivePostRollEffect(reminderId, itemId) {
    const active = ROLL_EFFECTS_UI_STATE.activeReminder;
    if (!active || !active.character.getGlobalSetting("roll-effects-enabled", false) ||
        active.reminderId !== reminderId || !active.itemsById.has(itemId)) {
        return false;
    }
    const item = active.itemsById.get(itemId);
    // Atomic guard before dispatch so duplicate clicks across tabs never double-roll or double-consume
    active.itemsById.delete(itemId);

    const { character, settingsOwner, rollContext } = active;
    const owner = settingsOwner || (typeof character?.mergeCharacterSettings === "function" ? character : null);
    const latestSettings = owner?._settings || rollContext?.rawSettings || {};
    const action = buildPostRollAction(item, { ...rollContext, rawSettings: latestSettings });

    const rollArgs = { name: action.rollName, modifier: item.bonus || action.formula };
    if (rollContext.whisper !== undefined)
        rollArgs._reminderWhisper = rollContext.whisper;
    if (character && typeof character.type === "function" && character.type() !== "Character" && typeof sendRoll === "function") {
        sendRoll(character, "custom", action.formula, rollArgs);
    } else if (typeof sendRollWithCharacter === "function") {
        sendRollWithCharacter("custom", action.formula, rollArgs);
    } else if (typeof sendRoll === "function" && character) {
        sendRoll(character, "custom", action.formula, rollArgs);
    }

    if (item.consumesOnUse && owner && typeof owner.mergeCharacterSettings === "function") {
        if (action.consumedPatch && Object.keys(action.consumedPatch).length > 0) {
            owner.mergeCharacterSettings(action.consumedPatch, () => {
                updateRollEffectsBar(owner);
            });
        }
    }

    if (typeof dismissRollEffectsToast === "function") {
        dismissRollEffectsToast({ reminderId, itemId });
    }

    _sendRollEffectsRuntimeMessage({
        action: "roll-effects-reminder-dismiss",
        reminderId,
        characterId: active.characterId,
        itemId
    });

    if (active.itemsById.size === 0 && ROLL_EFFECTS_UI_STATE.activeReminder === active) {
        ROLL_EFFECTS_UI_STATE.activeReminder = null;
    }
    return true;
}

function handlePostRollReminderMessage(request) {
    if (!request || !request.action) return false;
    const active = ROLL_EFFECTS_UI_STATE.activeReminder;
    if (request.action === "apply-post-roll-effect") {
        if (!active || active.reminderId !== request.reminderId) {
            return false;
        }
        if (request.characterId && active.characterId && String(request.characterId) !== String(active.characterId)) {
            return false;
        }
        return applyActivePostRollEffect(request.reminderId, request.itemId);
    }
    if (request.action === "roll-effects-reminder-dismiss") {
        if (!active || active.reminderId !== request.reminderId) {
            return false;
        }
        if (request.characterId && active.characterId && String(request.characterId) !== String(active.characterId)) {
            return false;
        }
        if (request.itemId) {
            active.itemsById.delete(request.itemId);
            if (active.itemsById.size === 0 && ROLL_EFFECTS_UI_STATE.activeReminder === active) {
                ROLL_EFFECTS_UI_STATE.activeReminder = null;
            }
        } else {
            ROLL_EFFECTS_UI_STATE.activeReminder = null;
        }
        if (typeof dismissRollEffectsToast === "function") {
            dismissRollEffectsToast({ reminderId: request.reminderId, itemId: request.itemId });
        }
        return true;
    }
    return false;
}

function showPostRollEffectsReminder(character, settingsOwner, rollContext = {}, items = []) {
    if (!character.getGlobalSetting("roll-effects-enabled", false) ||
        typeof document === "undefined" || !document.body || !Array.isArray(items) || items.length === 0) {
        return null;
    }
    _ensureGlobalPopoverListeners();

    const reminderId = _generateReminderId();
    const version = Number(rollContext?.version ?? character?._version ?? settingsOwner?._version ?? 2014) || 2014;
    const itemsById = new Map();
    const serializedItems = [];
    for (const item of items) {
        if (!item || !item.id) continue;
        const action = buildPostRollAction(item, rollContext);
        const timingBadge = _getTimingBadgeLabel(item.timing, version, item) || "After roll";
        itemsById.set(item.id, item);
        serializedItems.push({
            id: item.id,
            label: item.label,
            timing: item.timing || ROLL_TIMING.AFTER,
            timingNote: item.timingNote || "",
            timingBadge,
            actionLabel: action.buttonLabel
        });
    }
    if (serializedItems.length === 0) {
        return null;
    }

    const resolvedOwner = settingsOwner || (typeof character?.mergeCharacterSettings === "function" ? character : null);
    const characterId = resolvedOwner?._id || character?._id || null;
    ROLL_EFFECTS_UI_STATE.activeReminder = {
        reminderId,
        character,
        settingsOwner: resolvedOwner,
        characterId,
        rollContext,
        itemsById
    };

    const rollLabel = rollContext?.rollLabel || "Roll";
    const toast = showRollEffectsToast({
        reminderId,
        rollLabel,
        items: serializedItems,
        positionMode: "bottom-right",
        shouldIgnoreEscape: (ev) => Boolean(ROLL_EFFECTS_UI_STATE.popoverOpen || ev?._b20PopoverClosed),
        onApplyItem: (item) => {
            applyActivePostRollEffect(reminderId, item.id);
        },
        onDismiss: () => {
            if (ROLL_EFFECTS_UI_STATE.activeReminder && ROLL_EFFECTS_UI_STATE.activeReminder.reminderId === reminderId) {
                ROLL_EFFECTS_UI_STATE.activeReminder = null;
            }
            _sendRollEffectsRuntimeMessage({
                action: "roll-effects-reminder-dismiss",
                reminderId,
                characterId
            });
        }
    });

    if (toast && typeof _syncSheetThemeColor === "function") {
        _syncSheetThemeColor(toast);
    }

    _sendRollEffectsRuntimeMessage({
        action: "roll-effects-reminder",
        reminderId,
        characterId,
        characterName: rollContext.characterName,
        rollLabel,
        items: serializedItems
    });
    return toast;
}

function _buildSheetHintBadge(badge) {
    let modClass = `b20-sheet-hint-badge--${badge.tone || "buff"}`;
    if (badge.kind === "adv" || badge.text === "A") {
        modClass = "b20-sheet-hint-badge--adv";
    } else if (badge.kind === "disadv" || badge.text === "D") {
        modClass = "b20-sheet-hint-badge--disadv";
    }
    return _createTextEl("span", {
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
            _removeNode(existing);
        }
        return;
    }

    const sig = JSON.stringify(badges.map(b => [b.text, b.tone || "", b.kind || "", b.title || ""]));
    if (existing && existing.getAttribute("data-b20-hints-sig") === sig) {
        return;
    }

    const wrapper = existing || _createTextEl("div", { class: classNames });
    wrapper.textContent = "";
    for (const badge of badges) {
        wrapper.append(_buildSheetHintBadge(badge));
    }
    wrapper.setAttribute("data-b20-hints-sig", sig);

    if (!existing) {
        if (insertMode === "prepend") {
            _prependNode(container, wrapper);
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

            if (!anchor || !preview || !preview.hasHints || !preview.sidebarText) {
                if (existing) {
                    _removeNode(existing);
                }
                continue;
            }

            if (existing && existing.getAttribute("data-b20-preview-sig") === preview.sidebarText) {
                activePreviews.add(existing);
                continue;
            }

            const previewEl = existing || _createTextEl("div", { class: "b20-effects-sidebar-preview" });
            previewEl.textContent = preview.sidebarText;
            previewEl.setAttribute("data-b20-preview-sig", preview.sidebarText);
            if (!existing) {
                const header = _closestMatch(anchor, ".ct-sidebar__header");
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
            _removeNode(stale);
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
    if (preview.advantageDelta === "advantage") dice.push("ADV");
    if (preview.advantageDelta === "disadvantage") dice.push("DIS");
    dice.push(...preview.optionalTerms);
    if (dice.length) target.setAttribute("data-b20-extra", dice.join(" "));
    const detail = [`Base ${base}`, preview.tooltipText, `Effective ${delta ? value : base}`].join(" · ");
    target.setAttribute("data-b20-breakdown", detail);
    target.setAttribute("title", detail);
    return true;
}

function updateSheetRollEffectHints(char) {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function" || !char ||
        !char.getGlobalSetting("roll-effects-enabled", false)) return;
    const settings = _getEffectsCharSettings(char);
    const state = _getEffectsCharState(char);
    const hints = getTargetedSheetHints(settings, state);
    const signature = _computeEffectsUiSignature(char);
    const display = (el, ctx) => _showSheetModifier(el, ctx, settings, state, signature);
    const saveSelector = ".ct-saving-throws-summary__ability-modifier, .ddbc-saving-throws-summary__ability-modifier";
    const attackSelector = ".ct-combat-attack__tohit, .ddbc-combat-attack__tohit";
    for (const row of document.querySelectorAll(".ct-combat-attack, .ddbc-combat-attack")) {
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
            _closestMatch(box.parentNode, ".ct-saving-throws-box")) {
            continue;
        }
        const infoBox = (box.classList && box.classList.contains("ct-saving-throws-box") && typeof box.querySelector === "function")
            ? box.querySelector(".ct-saving-throws-box__info")
            : null;
        if (infoBox) {
            const staleDirect = _findDirectHintChild(box, "b20-sheet-hints-row");
            if (staleDirect) _removeNode(staleDirect);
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
        const primary = _closestMatch(box, ".ct-primary-box");
        if (primary) {
            if (handledPrimaryBoxes.has(primary)) continue;
            handledPrimaryBoxes.add(primary);
        }
        attackTargets.push({ container: box, insertMode: "prepend", isHeading: false });
    }

    let hasUnscopedAttackTarget = false;
    for (const atkRow of document.querySelectorAll(".ct-combat-attack, .ddbc-combat-attack")) {
        if (_closestMatch(atkRow, ".ct-combat-attacks, .ddbc-combat-attacks")) continue;
        const primary = _closestMatch(atkRow, ".ct-primary-box");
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
            _removeNode(stale);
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

const CORE_DRAWER_QUICK_KEYS = [
    "effects-bless",
    "effects-bane",
    "effects-bardic-inspiration",
    "effects-guidance",
    "effects-help"
];

function injectConditionsDrawerEffects(char, pane) {
    if (typeof document === "undefined" || !char || !char.getGlobalSetting("roll-effects-enabled", false)) return;
    const root = (pane && pane[0])
        ? pane[0]
        : (pane || (typeof document.querySelector === "function" ? document.querySelector(".ct-condition-manage-pane") : null));
    if (!root) return;

    const settings = _getEffectsCharSettings(char);
    const state = _getEffectsCharState(char);
    const autoConditions = Boolean(settings["effects-auto-conditions"]);

    const promotedBuiltins = getPromotedRollEffects(settings, state).filter(item => item.kind === "builtin");
    const quickKeys = promotedBuiltins.length > 0
        ? promotedBuiltins.map(item => item.key)
        : CORE_DRAWER_QUICK_KEYS;

    const quickItems = [];
    for (const key of quickKeys) {
        const entry = ROLL_EFFECT_REGISTRY[key];
        if (!entry || entry.isRulePreference) continue;
        const isActive = entry.isActive ? Boolean(entry.isActive(settings)) : Boolean(settings[entry.key]);
        const label = entry.shortLabel ? entry.shortLabel(settings) : entry.name;
        quickItems.push({ entry, isActive, label });
    }

    const sig = JSON.stringify({
        id: char._id || "",
        autoConditions,
        items: quickItems.map(i => [i.entry.key, i.isActive, i.label])
    });

    const existing = typeof root.querySelector === "function"
        ? root.querySelector(".b20-effects-conditions-drawer")
        : null;
    if (existing && existing.getAttribute("data-b20-drawer-sig") === sig) {
        return;
    }

    const drawer = existing || _createTextEl("div", { class: "b20-effects-conditions-drawer" });
    drawer.textContent = "";

    const allBtn = _createTextEl("button", {
        type: "button",
        class: "ct-theme-button ct-theme-button--outline ct-theme-button--interactive ct-button character-button b20-effects-btn-compact b20-effects-drawer-all-btn",
        title: "Open all Roll Effects & Conditions"
    }, "All Effects...");
    allBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (!ROLL_EFFECTS_UI_STATE.popoverOpen) {
            _toggleEffectsPopover(char, allBtn);
        } else {
            ROLL_EFFECTS_UI_STATE.popoverAnchor = allBtn;
            _positionEffectsPopover(allBtn, ROLL_EFFECTS_UI_STATE.popover);
            _focusEffectsSearchInput(ROLL_EFFECTS_UI_STATE.popover);
        }
    });

    const header = _createTextEl("div", { class: "b20-effects-drawer-header" },
        _createTextEl("span", { class: "b20-effects-drawer-title" }, "Beyond 20 Roll Effects"),
        allBtn
    );

    const autoCb = _createTextEl("input", {
        type: "checkbox",
        class: "b20-effects-checkbox b20-effects-drawer-auto-toggle",
        checked: autoConditions,
        "data-setting-key": "effects-auto-conditions"
    });
    autoCb.addEventListener("change", () => {
        _applyEffectsPatch(char, { "effects-auto-conditions": autoCb.checked });
    });
    const autoRow = _createTextEl("label", { class: "b20-effects-drawer-auto-row" },
        autoCb,
        _createTextEl("span", { class: "b20-effects-drawer-auto-label" }, "Auto-apply Conditions to Rolls")
    );

    const quickGrid = _createTextEl("div", { class: "b20-effects-drawer-quick-grid" });
    for (const { entry, isActive, label } of quickItems) {
        const btn = _createTextEl("button", {
            type: "button",
            class: `b20-effects-drawer-toggle${isActive ? " is-active" : ""}`,
            "data-setting-key": entry.key,
            "aria-pressed": isActive ? "true" : "false",
            title: entry.description || entry.name
        }, label);
        btn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            if (entry.type === "combobox") {
                const cur = settings[entry.key] || entry.default;
                const next = cur === "none" ? "half" : cur === "half" ? "three-quarters" : "none";
                _applyEffectsPatch(char, { [entry.key]: next });
            } else {
                _applyEffectsPatch(char, { [entry.key]: !isActive });
            }
        });
        quickGrid.append(btn);
    }

    drawer.append(header, autoRow, quickGrid);
    drawer.setAttribute("data-b20-drawer-sig", sig);
    if (!existing) {
        let directHeader = null;
        if (root.childNodes) {
            for (const child of root.childNodes) {
                if (child && child.nodeType === 1 && child.classList && child.classList.contains("ct-sidebar__header")) {
                    directHeader = child;
                    break;
                }
            }
        }
        if (directHeader && typeof directHeader.after === "function") {
            directHeader.after(drawer);
        } else if (typeof root.prepend === "function") {
            root.prepend(drawer);
        } else if (root.firstChild && typeof root.insertBefore === "function") {
            root.insertBefore(drawer, root.firstChild);
        } else {
            root.append(drawer);
        }
    }
}
