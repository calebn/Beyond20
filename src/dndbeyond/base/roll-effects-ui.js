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
    const entry = ROLL_EFFECT_REGISTRY["effects-bardic-inspiration"];
    const args = { name: entry.name };
    if (!settings[entry.lockKey]) args._pendingConsumedEffects = { settings: [entry.key] };
    return sendRollWithCharacter("custom", getBardicDie(settings), args);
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
