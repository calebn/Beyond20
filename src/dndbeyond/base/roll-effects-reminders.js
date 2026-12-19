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
    if (Object.keys(action.consumedPatch).length) {
        rollArgs._pendingConsumedEffects = item.kind === "custom" ? { customIds: [item.id] } : { settings: [item.key] };
    }
    if (rollContext.whisper !== undefined)
        rollArgs._reminderWhisper = rollContext.whisper;
    if (character && typeof character.type === "function" && character.type() !== "Character" && typeof sendRoll === "function") {
        sendRoll(character, "custom", action.formula, rollArgs);
    } else if (typeof sendRollWithCharacter === "function") {
        sendRollWithCharacter("custom", action.formula, rollArgs);
    } else if (typeof sendRoll === "function" && character) {
        sendRoll(character, "custom", action.formula, rollArgs);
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
