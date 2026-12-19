const EFFECTS_TOAST_TTL_MS = 20000;

const rollEffectToasts = new Map();

function _latestToast() {
    return Array.from(rollEffectToasts.values()).pop();
}

function _toastRemoveEl(el) {
    if (!el) return;
    if (typeof el.remove === "function") {
        el.remove();
        return;
    }
    if (el.parentNode && Array.isArray(el.parentNode.childNodes)) {
        const idx = el.parentNode.childNodes.indexOf(el);
        if (idx !== -1) el.parentNode.childNodes.splice(idx, 1);
        el.parentNode = null;
    }
}

function _toastCreateEl(tag, attrs = {}, ...children) {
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

function _toastGetTimingBadgeLabel(item) {
    if (item && item.timingBadge) {
        return String(item.timingBadge);
    }
    const timing = item && item.timing;
    if (timing === "before") return "Before";
    if (timing === "either") return "Before / After";
    if (timing === "after") return "After roll";
    return "After roll";
}

function _toastEscape(ev) {
    if (ev.key !== "Escape") return;
    const state = _latestToast();
    if (!state || state.shouldIgnoreEscape?.(ev)) return;
    if (document.querySelector(".alertify:not(.ajs-hidden)")) return;
    _closeToast(state, "escape");
}

function _toastFindElementById(id) {
    if (typeof document === "undefined") return null;
    if (typeof document.getElementById === "function") {
        const el = document.getElementById(id);
        if (el) return el;
    }
    if (typeof document.querySelector === "function") {
        return document.querySelector(`#${id}`);
    }
    return null;
}

function _toastIsSidebarVisibleAndRightDocked(el, vw) {
    if (!el || typeof el.getBoundingClientRect !== "function") return null;
    if (el.style && el.style.display === "none") return null;
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
        try {
            const style = window.getComputedStyle(el);
            if (style && (style.display === "none" || style.visibility === "hidden")) {
                return null;
            }
        } catch (_err) {
            // Ignore getComputedStyle errors on mock elements
        }
    }
    const rect = el.getBoundingClientRect();
    if (!rect || !(rect.width > 0)) return null;
    if (rect.height !== undefined && !(rect.height > 0)) return null;
    if (typeof rect.right === "number" && rect.right < vw - 40) {
        return null;
    }
    if (typeof rect.left === "number" && rect.left >= vw - 4) {
        return null;
    }
    return rect;
}

function _toastPositionElement(toast, positionMode) {
    const margin = 16;
    toast.style.bottom = `${margin}px`;
    if (positionMode !== "vtt") {
        toast.style.right = `${margin}px`;
        return;
    }

    const vw = (typeof window !== "undefined" && Number(window.innerWidth)) || 1280;
    const sidebar = _toastFindElementById("rightsidebar") || _toastFindElementById("sidebar");
    const rect = _toastIsSidebarVisibleAndRightDocked(sidebar, vw);
    if (!rect) {
        toast.style.right = `${margin}px`;
        return;
    }

    const rightEdgeOffset = typeof rect.left === "number"
        ? Math.max(0, vw - rect.left)
        : rect.width;
    const desiredRight = Math.round(rightEdgeOffset + margin);
    const toastWidth = Math.min(330, Math.max(200, vw - margin * 2));
    const maxRight = Math.max(margin, vw - toastWidth - margin);
    const clampedRight = Math.max(margin, Math.min(desiredRight, maxRight));
    toast.style.right = `${clampedRight}px`;
}

function _closeToast(state, reason) {
    if (rollEffectToasts.get(state.reminderId) !== state) return;
    rollEffectToasts.delete(state.reminderId);
    clearTimeout(state.timer);
    const parent = state.toast.parentNode;
    _toastRemoveEl(state.toast);
    if (state.positionMode === "vtt" && parent && !parent.childNodes.length) {
        _toastRemoveEl(parent);
    }
    if (!rollEffectToasts.size) document.removeEventListener("keydown", _toastEscape);
    if (reason) state.onDismiss?.({ reminderId: state.reminderId, reason });
}

function dismissRollEffectsToast({ reminderId, itemId } = {}) {
    const state = reminderId == null ? _latestToast() : rollEffectToasts.get(reminderId);
    if (!state) return false;
    if (itemId != null) {
        const row = state.rowsById.get(itemId);
        if (!row) return false;
        state.rowsById.delete(itemId);
        _toastRemoveEl(row);
        if (state.rowsById.size) return true;
    }
    _closeToast(state);
    return true;
}

function clearRollEffectsToasts() {
    for (const state of rollEffectToasts.values()) _closeToast(state);
}

function showVttRollEffectsReminder({ reminderId, rollLabel, characterId, characterName, items, sourceTabId }) {
    showRollEffectsToast({
        reminderId, rollLabel, characterId, characterName, items,
        positionMode: "vtt",
        onApplyItem: item => chrome.runtime.sendMessage({
            action: "apply-post-roll-effect", reminderId, characterId, sourceTabId, itemId: item.id
        }),
        onDismiss: () => chrome.runtime.sendMessage({
            action: "roll-effects-reminder-dismiss", reminderId, sourceTabId
        })
    });
}

function showRollEffectsToast({
    reminderId,
    rollLabel = "",
    characterId = null,
    characterName = "",
    items = [],
    onApplyItem = null,
    onDismiss = null,
    shouldIgnoreEscape = null,
    positionMode = "bottom-right"
} = {}) {
    if (typeof document === "undefined" || !document.body || !Array.isArray(items) || items.length === 0) {
        return null;
    }

    const activeReminderId = reminderId || `b20-rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const titleText = rollLabel ? `After Roll: ${rollLabel}` : "Optional Roll Modifiers";
    const owner = positionMode === "vtt" ? String(characterId ?? "") : null;

    const toast = _toastCreateEl("div", {
        class: "b20-effects-toast",
        role: "status",
        "aria-live": "polite",
        "data-reminder-id": activeReminderId
    });
    const closeBtn = _toastCreateEl("button", {
        type: "button",
        class: "b20-effects-toast-close",
        title: "Dismiss",
        "aria-label": "Dismiss"
    }, "×");
    closeBtn.addEventListener("click", (ev) => {
        if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
        _closeToast(state, "close");
    });
    const title = _toastCreateEl("span", { class: "b20-effects-toast-title" }, titleText);
    if (characterName) {
        title.append(_toastCreateEl("span", { class: "b20-effects-toast-character" }, characterName));
    }
    const header = _toastCreateEl("div", { class: "b20-effects-toast-header" }, title, closeBtn);
    const listEl = _toastCreateEl("div", { class: "b20-effects-toast-list" });
    const rowsById = new Map();

    for (const item of items) {
        if (!item || !item.id) continue;
        const timing = item.timing || "after";
        const badgeText = _toastGetTimingBadgeLabel(item);
        const row = _toastCreateEl("div", {
            class: "b20-effects-toast-row",
            "data-effect-id": item.id
        });
        const info = _toastCreateEl("div", { class: "b20-effects-toast-info" },
            _toastCreateEl("span", { class: "b20-effects-toast-name" }, item.label || ""),
            _toastCreateEl("span", {
                class: `b20-effects-timing-pill b20-effects-timing-pill--${timing}`,
                title: item.timingNote || ""
            }, badgeText)
        );
        const actionBtn = _toastCreateEl("button", {
            type: "button",
            class: "b20-effects-toast-action",
            title: item.timingNote || item.label || ""
        }, item.actionLabel || "Apply");
        actionBtn.addEventListener("click", (ev) => {
            if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
            if (actionBtn.disabled || rollEffectToasts.get(activeReminderId) !== state || !rowsById.has(item.id)) return;
            actionBtn.disabled = true;
            actionBtn.setAttribute("aria-disabled", "true");
            if (typeof onApplyItem === "function") {
                onApplyItem(item, { reminderId: activeReminderId });
            }
        });
        row.append(info, actionBtn);
        listEl.append(row);
        rowsById.set(item.id, row);
    }

    if (rowsById.size === 0) {
        return null;
    }

    toast.append(header, listEl);
    for (const previous of rollEffectToasts.values()) {
        if (previous.owner === owner || previous.reminderId === activeReminderId) _closeToast(previous);
    }
    const state = { reminderId: activeReminderId, owner, rollLabel, positionMode, toast, rowsById,
        onDismiss, shouldIgnoreEscape, timer: null, remainingMs: EFFECTS_TOAST_TTL_MS };
    if (!rollEffectToasts.size) document.addEventListener("keydown", _toastEscape);
    rollEffectToasts.set(activeReminderId, state);

    if (positionMode === "vtt") {
        let stack = document.querySelector(".b20-effects-toast-stack");
        if (!stack) {
            stack = _toastCreateEl("div", { class: "b20-effects-toast-stack" });
            document.body.append(stack);
        }
        _toastPositionElement(stack, positionMode);
        stack.append(toast);
    } else {
        _toastPositionElement(toast, positionMode);
        document.body.append(toast);
    }

    const startTimer = () => {
        state.startedAt = Date.now();
        state.timer = setTimeout(() => _closeToast(state), state.remainingMs);
        state.timer?.unref?.();
    };
    toast.addEventListener("mouseenter", () => {
        clearTimeout(state.timer);
        state.remainingMs = Math.max(1000, state.remainingMs - (Date.now() - state.startedAt));
    });
    toast.addEventListener("mouseleave", startTimer);
    startTimer();
    return toast;
}
