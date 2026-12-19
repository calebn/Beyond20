// Keep the description outside the roll button. D&D Beyond reads its text as a formula.
const rollEffectTooltip = (() => {
    const id = "b20-roll-effect-tooltip";
    const quickPreviews = new WeakMap();
    let owner, tip, openTimer, closeTimer;
    let installed = false;

    function dismiss() {
        clearTimeout(openTimer);
        clearTimeout(closeTimer);
        if (owner && tip) {
            const ids = (owner.getAttribute("aria-describedby") || "").split(/\s+/).filter(value => value && value !== id);
            if (ids.length) owner.setAttribute("aria-describedby", ids.join(" "));
            else owner.removeAttribute("aria-describedby");
            tip.remove();
        }
        owner = tip = null;
    }

    function position() {
        if (!tip) return;
        if (!document.body.contains(owner)) return dismiss();
        const rect = owner.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) return dismiss();
        const margin = 8;
        const above = rect.top - margin * 2;
        const below = window.innerHeight - rect.bottom - margin * 2;
        const quick = document.querySelector(".beyond20-quick-roll-tooltip")?.getBoundingClientRect();
        const iconBelow = quick?.height && quick.top >= rect.bottom && quick.top - rect.bottom < margin;
        tip.style.maxHeight = Math.max(0, above, below) + "px";
        const { width, height } = tip.getBoundingClientRect();
        const left = rect.left + (rect.width - width) / 2;
        tip.style.left = Math.max(margin, Math.min(left, window.innerWidth - width - margin)) + "px";
        tip.style.top = ((below >= height && !iconBelow) || above < height && below >= above ? rect.bottom + margin : rect.top - margin - height) + "px";
    }

    function leave() {
        clearTimeout(openTimer);
        clearTimeout(closeTimer);
        closeTimer = setTimeout(dismiss, 180);
    }

    function show(target, text, immediate = false) {
        if (!text) return dismiss();
        clearTimeout(closeTimer);
        if (owner === target && tip?.textContent === text) return;
        dismiss();
        owner = target;
        function open() {
            if (!document.body.contains(target)) return dismiss();
            const dark = document.querySelector(".ct-character-sheet--dark-mode");
            tip = E.div({ id, role: "tooltip", class: "b20-roll-tooltip" + (dark ? " b20-roll-tooltip--dark" : "") });
            for (const [index, line] of text.split("\n").entries()) {
                if (index) tip.append("\n");
                if (index === 0 && line.includes(" · ")) {
                    tip.append(E.strong({ class: "b20-roll-tooltip-heading" }, line));
                } else if (/^(Before|After).* rolling$/.test(line)) {
                    tip.append(E.strong({ class: "b20-roll-tooltip-section" }, line));
                } else {
                    const match = line.match(/^([+-]?[\dd+-]+) (.+)$/);
                    if (match) tip.append(E.span({}, E.b({}, match[1]), " " + match[2]));
                    else tip.append(E.span({}, line));
                }
            }
            _syncSheetThemeColor(tip);
            tip.addEventListener("mouseenter", () => clearTimeout(closeTimer));
            tip.addEventListener("mouseleave", leave);
            document.body.append(tip);
            const previous = owner.getAttribute("aria-describedby");
            owner.setAttribute("aria-describedby", previous ? previous + " " + id : id);
            position();
        }
        if (immediate) open();
        else openTimer = setTimeout(open, 400);
    }

    function enter(event) {
        const target = event.target.closest?.("[data-b20-breakdown], .beyond20-quick-roll-area");
        if (!target || (event.type === "mouseover" && target.contains(event.relatedTarget))) return;
        const text = target.getAttribute("data-b20-breakdown") ||
            target.querySelector("[data-b20-breakdown]")?.getAttribute("data-b20-breakdown") ||
            quickPreviews.get(target)?.();
        show(event.type === "focusin" ? event.target : target, text, event.type === "focusin");
    }

    function exit(event) {
        if (!owner || !owner.contains(event.target) || owner.contains(event.relatedTarget)) return;
        if (event.type === "mouseout" && owner === document.activeElement) return;
        leave();
    }

    function keydown(event) {
        if (owner && event.key === "Escape") {
            dismiss();
            event.stopPropagation();
        }
    }

    function listen(enabled) {
        if (!enabled) dismiss();
        if (installed === enabled) return;
        installed = enabled;
        const method = enabled ? "addEventListener" : "removeEventListener";
        document[method]("mouseover", enter);
        document[method]("mouseout", exit);
        document[method]("focusin", enter);
        document[method]("focusout", exit);
        document[method]("keydown", keydown, true);
        document[method]("click", dismiss, true);
        document[method]("scroll", position, true);
        window[method]?.("resize", position);
    }

    function invalidate(target) {
        if (owner && (owner === target || owner.contains(target))) dismiss();
    }

    return { listen, quickPreviews, position, invalidate };
})();
