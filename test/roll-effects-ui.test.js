"use strict";
const effectScripts = require("./helpers/effect-scripts.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadScripts } = require("./helpers/load.js");

function toHost(val) {
    return val === undefined ? undefined : JSON.parse(JSON.stringify(val));
}

function createFakeDom() {
    class FakeClassList {
        constructor(el) {
            this.el = el;
            this.set = new Set();
        }
        _syncFromAttr(val) {
            this.set = new Set(String(val || "").split(/\s+/).filter(Boolean));
        }
        _syncToAttr() {
            this.el._attrs.class = Array.from(this.set).join(" ");
        }
        add(...names) {
            names.forEach(n => this.set.add(n));
            this._syncToAttr();
        }
        remove(...names) {
            names.forEach(n => this.set.delete(n));
            this._syncToAttr();
        }
        contains(name) {
            return this.set.has(name);
        }
    }

    class FakeTextNode {
        constructor(text) {
            this.nodeType = 3;
            this.textContent = String(text);
        }
    }

    class FakeElement {
        constructor(tagName) {
            this.nodeType = 1;
            this.tagName = tagName.toUpperCase();
            this._attrs = {};
            this.classList = new FakeClassList(this);
            this.childNodes = [];
            this.parentNode = null;
            this.style = {};
            this.listeners = {};
            this.checked = false;
            this.disabled = false;
            this.selected = false;
            this.open = false;
            this.scrollTop = 0;
            this.scrollHeight = 0;
            this.value = "";
            this._innerHTMLWrites = 0;
            this._focusCalls = [];
        }
        focus(opts) {
            if (this._ownerDocument) {
                this._ownerDocument.activeElement = this;
            }
            this._focusCalls.push(opts || null);
        }
        set innerHTML(_val) {
            this._innerHTMLWrites++;
            throw new Error("innerHTML assignment is forbidden in roll-effects-ui");
        }
        get innerHTML() {
            return "";
        }
        set textContent(val) {
            this.childNodes = val === "" ? [] : [new FakeTextNode(val)];
        }
        get textContent() {
            return this.childNodes.map(c => c.textContent).join("");
        }
        setAttribute(k, v) {
            this._attrs[k] = String(v);
            if (k === "class") this.classList._syncFromAttr(v);
            if (k === "value") this.value = String(v);
            if (k === "style") {
                for (const decl of String(v).split(";")) {
                    const idx = decl.indexOf(":");
                    if (idx === -1) continue;
                    const prop = decl.slice(0, idx).trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase());
                    const val = decl.slice(idx + 1).trim();
                    if (prop) this.style[prop] = val;
                }
            }
        }
        getAttribute(k) {
            return this._attrs[k];
        }
        removeAttribute(k) {
            delete this._attrs[k];
            if (k === "class") this.classList._syncFromAttr("");
        }
        append(...nodes) {
            for (const n of nodes) {
                const node = typeof n === "string" ? new FakeTextNode(n) : n;
                if (!node) continue;
                node.parentNode = this;
                this.childNodes.push(node);
                if (this.tagName === "SELECT" && node.tagName === "OPTION" && node.selected) {
                    this.value = node.value;
                }
            }
        }
        after(node) {
            if (!this.parentNode) return;
            const idx = this.parentNode.childNodes.indexOf(this);
            if (idx === -1) return;
            node.parentNode = this.parentNode;
            this.parentNode.childNodes.splice(idx + 1, 0, node);
        }
        prepend(...nodes) {
            for (let i = nodes.length - 1; i >= 0; i--) {
                const n = nodes[i];
                const node = typeof n === "string" ? new FakeTextNode(n) : n;
                if (!node) continue;
                node.parentNode = this;
                this.childNodes.unshift(node);
            }
        }
        remove() {
            if (!this.parentNode) return;
            const idx = this.parentNode.childNodes.indexOf(this);
            if (idx !== -1) this.parentNode.childNodes.splice(idx, 1);
            this.parentNode = null;
        }
        closest(selector) {
            let cur = this;
            while (cur && cur.nodeType === 1) {
                if (cur.matches(selector)) return cur;
                cur = cur.parentNode;
            }
            return null;
        }
        contains(target) {
            if (this === target) return true;
            return this.childNodes.some(c => c.nodeType === 1 && c.contains(target));
        }
        addEventListener(type, cb) {
            this.listeners[type] = this.listeners[type] || [];
            this.listeners[type].push(cb);
        }
        dispatchEvent(ev) {
            ev.target = ev.target || this;
            let stopped = false;
            const origStop = ev.stopPropagation;
            ev.stopPropagation = () => {
                stopped = true;
                if (typeof origStop === "function") origStop();
            };
            ev.preventDefault = ev.preventDefault || (() => {});
            let cur = this;
            while (cur) {
                for (const cb of cur.listeners[ev.type] || []) {
                    cb(ev);
                }
                if (stopped || ev.bubbles === false) break;
                cur = cur.parentNode;
            }
            if (!stopped && ev.bubbles !== false && this._ownerDocument) {
                this._ownerDocument.dispatchEvent(ev);
            }
        }
        click() {
            if (this.disabled) return;
            if (this.tagName === "INPUT" && this._attrs.type === "checkbox") {
                this.checked = !this.checked;
                this.dispatchEvent({ type: "change" });
                return;
            }
            this.dispatchEvent({ type: "click" });
        }
        getBoundingClientRect() {
            return { left: 100, top: 20, right: 180, bottom: 48, width: 80, height: 28 };
        }
        _matchesSingle(sel) {
            let rest = sel.trim();
            if (!rest) return false;
            const notMatch = rest.match(/^\.([^:\s]+):not\(\.([^)\s]+)\)$/);
            if (notMatch) {
                return this.classList.contains(notMatch[1]) && !this.classList.contains(notMatch[2]);
            }
            const tagMatch = rest.match(/^[a-zA-Z0-9_-]+/);
            if (tagMatch) {
                if (this.tagName !== tagMatch[0].toUpperCase()) return false;
                rest = rest.slice(tagMatch[0].length);
            }
            while (rest.length > 0) {
                if (rest.startsWith(".")) {
                    const m = rest.match(/^\.([a-zA-Z0-9_-]+)/);
                    if (!m || !this.classList.contains(m[1])) return false;
                    rest = rest.slice(m[0].length);
                } else if (rest.startsWith("[")) {
                    const present = rest.match(/^\[([\w-]+)\]/);
                    if (present) {
                        if (this.getAttribute(present[1]) == null) return false;
                        rest = rest.slice(present[0].length);
                        continue;
                    }
                    const m = rest.match(/^\[([^=\]*]+)(\*?=)(?:"([^"]*)"|'([^']*)'|([^\]]*))\]/);
                    if (!m) return false;
                    const attrVal = this.getAttribute(m[1]);
                    const targetVal = m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : m[5]);
                    if (m[2] === "*=") {
                        if (typeof attrVal !== "string" || !attrVal.includes(targetVal)) return false;
                    } else if (attrVal !== targetVal) {
                        return false;
                    }
                    rest = rest.slice(m[0].length);
                } else {
                    return false;
                }
            }
            return true;
        }
        matches(selector) {
            const parts = selector.split(",").map(s => s.trim()).filter(Boolean);
            return parts.some(sel => {
                const tokens = sel.replace(/\s*>\s*/g, " > ").trim().split(/\s+/);
                if (!this._matchesSingle(tokens[tokens.length - 1])) return false;
                let cur = this;
                for (let i = tokens.length - 2; i >= 0; i--) {
                    if (tokens[i] === ">") {
                        i--;
                        cur = cur.parentNode;
                        if (!cur || cur.nodeType !== 1 || !cur._matchesSingle(tokens[i])) return false;
                    } else {
                        let ancestor = cur.parentNode;
                        let found = false;
                        while (ancestor && ancestor.nodeType === 1) {
                            if (ancestor._matchesSingle(tokens[i])) {
                                found = true;
                                cur = ancestor;
                                break;
                            }
                            ancestor = ancestor.parentNode;
                        }
                        if (!found) return false;
                    }
                }
                return true;
            });
        }
        querySelectorAll(selector) {
            const results = [];
            const walk = (node) => {
                for (const child of node.childNodes) {
                    if (child.nodeType !== 1) continue;
                    if (child.matches(selector)) results.push(child);
                    walk(child);
                }
            };
            walk(this);
            return results;
        }
        querySelector(selector) {
            return this.querySelectorAll(selector)[0] || null;
        }
    }

    const docListeners = {};
    const body = new FakeElement("body");
    const header = new FakeElement("div");
    header.setAttribute("class", "ct-character-header-desktop");
    const gap = new FakeElement("div");
    gap.setAttribute("class", "ct-character-header-desktop__group ct-character-header-desktop__group--gap");
    const hotkeys = new FakeElement("div");
    hotkeys.setAttribute("class", "ct-character-header-desktop__group ct-character-header-desktop__group--beyond20-hotkeys");
    const anchor = new FakeElement("div");
    anchor.setAttribute("class", "ct-character-header-desktop__group ct-character-header-desktop__group--beyond20");
    header.append(gap, hotkeys, anchor);
    body.append(header);

    const document = {
        body,
        activeElement: body,
        createElement: (tag) => {
            const el = new FakeElement(tag);
            el._ownerDocument = document;
            return el;
        },
        createTextNode: (text) => new FakeTextNode(text),
        addEventListener: (type, cb) => {
            docListeners[type] = docListeners[type] || [];
            docListeners[type].push(cb);
        },
        removeEventListener: (type, cb) => {
            docListeners[type] = (docListeners[type] || []).filter(listener => listener !== cb);
        },
        dispatchEvent: (ev) => {
            for (const cb of docListeners[ev.type] || []) cb(ev);
        },
        querySelector: (sel) => body.querySelector(sel),
        querySelectorAll: (sel) => body.querySelectorAll(sel)
    };

    const $ = (sel) => {
        if (typeof sel !== "string") {
            return { length: sel ? 1 : 0, eq: () => $(sel), after: (n) => sel && sel.after(n) };
        }
        const list = body.querySelectorAll(sel);
        return {
            length: list.length,
            eq: (i) => ({
                length: list[i] ? 1 : 0,
                after: (n) => list[i] && list[i].after(n)
            })
        };
    };

    return { document, $, body, header, gap, hotkeys, anchor };
}

function createUiEnv() {
    const dom = createFakeDom();
    const sentRolls = [];
    const sentMessages = [];
    const charSettings = {
        "effects-bless": false,
        "effects-bane": false,
        "effects-bardic-inspiration": false,
        "effects-bardic-inspiration-die": "1d6",
        "effects-bardic-inspiration-lock": false,
        "effects-guidance": false,
        "effects-guidance-lock": false,
        "effects-auto-conditions": false,
        "effects-exhaustion-2024": false,
        "effects-exhaustion-2014": false,
        "effects-manual-conditions": [],
        "effects-custom": []
    };
    const char = {
        _id: "999",
        _settings: charSettings,
        _conditions: [],
        _exhaustion: 0,
        type: () => "Character",
        getGlobalSetting: (key, fallback) => key === "roll-effects-enabled" ? true : fallback,
        getSetting: (k, d) => charSettings[k] !== undefined ? charSettings[k] : d,
        mergeCharacterSettings: (patch, cb) => {
            Object.assign(charSettings, patch);
            if (cb) cb(charSettings);
        },
        getDict: () => ({
            name: "Lyra",
            type: "Character",
            conditions: char._conditions.slice(),
            exhaustion: char._exhaustion,
            settings: { ...charSettings }
        })
    };

    const env = loadScripts(
        [
            "src/common/constants.js",
            "src/common/utils.js",
            ...effectScripts,
            "src/common/settings.js",
            "src/dndbeyond/base/utils.js",
            "src/common/roll-effects-toast.js",
            "src/dndbeyond/base/roll-effects-ui.js"
        ],
        {
            window: { location: { href: "https://www.dndbeyond.com/characters/999" }, innerWidth: 1280, innerHeight: 800 },
            document: dom.document,
            $: dom.$,
            setTimeout,
            clearTimeout,
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            key_modifiers: {},
            chrome: {
                runtime: {
                    getURL: (p) => `chrome-extension://test/${p}`,
                    sendMessage: (req) => sentMessages.push(req)
                },
                storage: { local: { get: () => {}, set: () => {} }, sync: { get: () => {} } }
            },
            DigitalDiceManager: { isEnabled: () => false },
            dndbeyondDiceRoller: {
                queryWhisper: async () => 0,
                queryAdvantage: async () => 0,
                handleRollRequest: () => {}
            },
            addEffect: (props, label) => {
                props.effects = props.effects || [];
                if (!props.effects.includes(label)) props.effects.push(label);
            },
            sendRollWithCharacter: (type, fallback, args) => {
                sentRolls.push({ type, fallback, args });
                return env.get("sendRoll")(char, type, fallback, args);
            },
            character: char
        }
    );

    return { env, dom, char, charSettings, sentRolls, sentMessages };
}

test("injectRollEffectsBar keeps header slim and syncs all active chips in in-sheet strip without overflow", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const updateRollEffectsBar = env.get("updateRollEffectsBar");

    injectRollEffectsBar(char);
    const bars = dom.body.querySelectorAll(".b20-effects-bar");
    assert.equal(bars.length, 1);
    assert.equal(bars[0].querySelectorAll(".b20-effects-trigger").length, 1);
    assert.equal(bars[0].querySelectorAll(".b20-effects-chips").length, 0);
    assert.equal(bars[0].querySelectorAll(".b20-effects-chip").length, 0);

    // Strip exists directly after header and is hidden when 0 active
    const strips = dom.body.querySelectorAll(".b20-effects-sheet-strip");
    assert.equal(strips.length, 1);
    assert.equal(strips[0].style.display, "none");
    assert.equal(dom.body.childNodes[1], strips[0]);

    // Calling injectRollEffectsBar repeatedly does not duplicate bar, strip, or popover
    injectRollEffectsBar(char);
    assert.equal(dom.body.querySelectorAll(".b20-effects-bar").length, 1);
    assert.equal(dom.body.querySelectorAll(".b20-effects-sheet-strip").length, 1);
    assert.equal(dom.body.querySelectorAll(".b20-effects-popover").length, 1);

    // Enable 5 effects: strip becomes visible with ALL 5 chips (no "+1" overflow!) and header stays slim
    charSettings["effects-bless"] = true;
    charSettings["effects-bane"] = true;
    charSettings["effects-guidance"] = true;
    charSettings["effects-resistance"] = true;
    charSettings["effects-dodge"] = true;
    updateRollEffectsBar(char);

    const countBadge = dom.body.querySelector(".b20-effects-count");
    assert.equal(countBadge.textContent, "5");
    assert.equal(bars[0].querySelectorAll(".b20-effects-chip").length, 0);
    assert.equal(strips[0].style.display, "flex");

    const chips = strips[0].querySelectorAll(".b20-effects-chip");
    assert.equal(chips.length, 5);
    assert.ok(!chips.some(c => c.textContent === "+1"));
    assert.ok(strips[0].querySelector(".b20-effects-strip-add"));
    assert.ok(strips[0].querySelector(".b20-effects-strip-clear"));

    // Clicking × on Bless chip removes it immediately
    const removeBtn = chips[0].querySelector(".b20-effects-chip-remove");
    removeBtn.click();
    assert.equal(charSettings["effects-bless"], false);
    assert.equal(dom.body.querySelector(".b20-effects-count").textContent, "4");
    assert.equal(strips[0].querySelectorAll(".b20-effects-chip").length, 4);

    // Clear button clears remaining effects and hides strip again
    strips[0].querySelector(".b20-effects-strip-clear").click();
    assert.equal(dom.body.querySelector(".b20-effects-count").textContent, "");
    assert.equal(strips[0].style.display, "none");
});

test("Bardic Inspiration quick-roll button rolls die and consumes when unlocked", () => {
    const { env, dom, char, charSettings, sentRolls } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");

    charSettings["effects-bardic-inspiration"] = true;
    charSettings["effects-bardic-inspiration-die"] = "1d8";
    charSettings["effects-bardic-inspiration-lock"] = false;
    injectRollEffectsBar(char);

    const rollBtn = dom.body.querySelector(".b20-effects-chip-roll");
    assert.ok(rollBtn);
    rollBtn.click();

    assert.equal(sentRolls.length, 1);
    assert.equal(sentRolls[0].type, "custom");
    assert.equal(sentRolls[0].fallback, "1d8");
    assert.equal(sentRolls[0].args.name, "Bardic Inspiration");
    // Consumed when unlocked
    assert.equal(charSettings["effects-bardic-inspiration"], false);

    // When locked, quick-roll does not consume
    charSettings["effects-bardic-inspiration"] = true;
    charSettings["effects-bardic-inspiration-lock"] = true;
    env.get("updateRollEffectsBar")(char);
    dom.body.querySelector(".b20-effects-chip-roll").click();
    assert.equal(sentRolls.length, 2);
    assert.equal(charSettings["effects-bardic-inspiration"], true);
});

test("custom effect rendering is XSS-safe and never uses innerHTML", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");

    const xssPayload = `<img src=x onerror="alert(1)">`;
    charSettings["effects-custom"] = [
        { id: "xss-1", name: xssPayload, enabled: true, bonus: "+1d4", advantage: "none", scopes: ["attack"], oneShot: false }
    ];
    injectRollEffectsBar(char);

    // Open popover so custom list is also rendered
    dom.body.querySelector(".b20-effects-trigger").click();

    const chipLabel = dom.body.querySelector(".b20-effects-chip-label");
    assert.ok(chipLabel.textContent.includes(xssPayload));
    assert.equal(chipLabel.querySelectorAll("img").length, 0);

    const customRow = dom.body.querySelector(".b20-effects-custom-row");
    assert.ok(customRow.textContent.includes(xssPayload));
    assert.equal(customRow.querySelectorAll("img").length, 0);
});

test("popover controls toggle effects, enforce exhaustion exclusivity, close on Escape, and sync on sendRoll consumption", async () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    injectRollEffectsBar(char);

    const trigger = dom.body.querySelector(".b20-effects-trigger");
    const popover = dom.body.querySelector(".b20-effects-popover");
    trigger.click();
    assert.equal(popover.style.display, "flex");

    // Exhaustion 2024 and 2014 are mutually exclusive
    const ex2024 = popover.querySelector('[data-setting-key="effects-exhaustion-2024"]');
    const ex2014 = popover.querySelector('[data-setting-key="effects-exhaustion-2014"]');
    ex2024.click();
    assert.equal(charSettings["effects-exhaustion-2024"], true);
    assert.equal(charSettings["effects-exhaustion-2014"], false);

    popover.querySelector('[data-setting-key="effects-exhaustion-2014"]').click();
    assert.equal(charSettings["effects-exhaustion-2024"], false);
    assert.equal(charSettings["effects-exhaustion-2014"], true);

    // Enable Guidance (one-shot), close on Escape, then trigger sendRoll on a skill check -> chip vanishes automatically
    popover.querySelector('[data-setting-key="effects-guidance"]').click();
    assert.equal(charSettings["effects-guidance"], true);
    assert.equal(dom.body.querySelector(".b20-effects-count").textContent, "1");

    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(popover.style.display, "none");

    await env.run(`sendRoll(character, "skill", "1d20+4", { skill: "Perception", ability: "WIS" })`);
    assert.equal(charSettings["effects-guidance"], false);
    assert.equal(dom.body.querySelector(".b20-effects-count").textContent, "");
});

test("injectRollEffectsBar anchors after --beyond20 button so hotkeys popup stays adjacent", () => {
    const { env, dom, char } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");

    injectRollEffectsBar(char);
    const bar = dom.body.querySelector(".b20-effects-bar");
    assert.ok(bar);
    // Header order must be [gap, hotkeys, beyond20, bar]
    assert.deepEqual(dom.header.childNodes, [dom.gap, dom.hotkeys, dom.anchor, bar]);
});

test("More 5e Effects open state and popover scrollTop persist across clicks and re-renders", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    injectRollEffectsBar(char);

    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");

    const details = popover.querySelector(".b20-effects-details");
    assert.equal(details.open, false);
    details.open = true;
    details.dispatchEvent({ type: "toggle" });

    const bodyEl = popover.querySelector(".b20-effects-popover-body");
    bodyEl.scrollTop = 215;

    // Click Enhance Ability inside More 5e Effects -> triggers full popover body re-render
    popover.querySelector('[data-setting-key="effects-enhance-ability"]').click();
    assert.equal(charSettings["effects-enhance-ability"], true);

    const rerenderedDetails = popover.querySelector(".b20-effects-details");
    const rerenderedBody = popover.querySelector(".b20-effects-popover-body");
    assert.equal(rerenderedDetails.open, true);
    assert.equal(rerenderedDetails.getAttribute("open"), "");
    assert.equal(rerenderedBody.scrollTop, 215);
});

test("custom effect form rejects malformed, empty-scope, no-op, and bonus-less damage-only submissions with inline error", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    injectRollEffectsBar(char);

    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");
    popover.querySelector(".b20-effects-add-toggle").click();

    const form = popover.querySelector(".b20-effects-custom-form");
    const inputs = form.querySelectorAll(".b20-effects-input");
    const nameInput = inputs[0];
    const bonusInput = inputs[1];
    const advSelect = form.querySelector(".b20-effects-select");
    const scopeRow = form.querySelector(".b20-effects-scope-pills");
    const errorEl = form.querySelector(".b20-effects-form-error");
    const submitBtn = form.querySelector(".b20-effects-submit-btn");

    // 1. Malformed bonus formula ("d4+")
    nameInput.value = "Bad Dice";
    bonusInput.value = "d4+";
    submitBtn.click();
    assert.equal(charSettings["effects-custom"].length, 0);
    assert.equal(bonusInput.getAttribute("aria-invalid"), "true");
    assert.equal(errorEl.style.display, "block");
    assert.ok(errorEl.textContent.length > 0);
    assert.equal(dom.body.querySelector(".b20-effects-count").textContent, "");

    // 2. Empty bonus + Adv/Dis: None (no-op)
    bonusInput.value = "";
    advSelect.value = "none";
    submitBtn.click();
    assert.equal(charSettings["effects-custom"].length, 0);
    assert.equal(bonusInput.getAttribute("aria-invalid"), "true");
    assert.equal(errorEl.style.display, "block");

    // 3. Zero scopes selected
    bonusInput.value = "+1d4";
    form.querySelector('[data-scope="attack"]').click(); // deselect default "attack"
    submitBtn.click();
    assert.equal(charSettings["effects-custom"].length, 0);
    assert.equal(scopeRow.getAttribute("aria-invalid"), "true");
    assert.equal(errorEl.style.display, "block");

    // 4. Damage-only scope with Advantage and empty bonus
    form.querySelector('[data-scope="damage"]').click();
    bonusInput.value = "";
    advSelect.value = "advantage";
    submitBtn.click();
    assert.equal(charSettings["effects-custom"].length, 0);
    assert.equal(bonusInput.getAttribute("aria-invalid"), "true");
    assert.equal(errorEl.style.display, "block");

    // 5. Valid submission succeeds, closes form, saves effect, and renders active chip
    bonusInput.value = "+1d6";
    submitBtn.click();
    assert.equal(charSettings["effects-custom"].length, 1);
    assert.equal(charSettings["effects-custom"][0].bonus, "+1d6");
    assert.equal(popover.querySelector(".b20-effects-custom-form"), null);
    assert.equal(dom.body.querySelector(".b20-effects-count").textContent, "1");
});

test("promptPreRollEffects escapes XSS payloads in labels/names and returns selectedIds or null on cancel", async () => {
    const { env, dom } = createUiEnv();
    const promptPreRollEffects = env.get("promptPreRollEffects");
    const dndbeyondDiceRoller = env.get("dndbeyondDiceRoller");

    let capturedTitle = "";
    let capturedHtml = "";
    const xssName = `<img src=x onerror="alert(1)">`;
    const xssRoll = `<script>evil()</script>`;

    dndbeyondDiceRoller._prompter = {
        prompt: async (title, html) => {
            capturedTitle = title;
            capturedHtml = html;
            // Build FakeElement checkboxes matching the generated HTML
            const form = dom.document.createElement("form");
            const cb1 = dom.document.createElement("input");
            cb1.setAttribute("type", "checkbox");
            cb1.setAttribute("class", "b20-effects-prompt-cb");
            cb1.setAttribute("data-effect-id", "effects-help");
            cb1.checked = true;
            const cb2 = dom.document.createElement("input");
            cb2.setAttribute("type", "checkbox");
            cb2.setAttribute("class", "b20-effects-prompt-cb");
            cb2.setAttribute("data-effect-id", "xss-custom");
            cb2.checked = false;
            form.append(cb1, cb2);
            return form;
        }
    };

    const res = await promptPreRollEffects(xssRoll, [
        {
            id: "effects-help",
            label: "Help",
            shortLabel: "Help (Adv)",
            timing: "before",
            timingNote: "Decide before rolling",
            defaultChecked: true,
            canDecideAfter: false
        },
        {
            id: "xss-custom",
            label: xssName,
            shortLabel: `${xssName} +1d4`,
            timing: "either",
            timingNote: `Note <b onmouseover="x">here</b>`,
            defaultChecked: false,
            canDecideAfter: true
        }
    ]);

    assert.ok(!capturedTitle.includes("<script>"));
    assert.ok(capturedTitle.includes("&lt;script&gt;evil()&lt;/script&gt;"));
    assert.ok(!capturedHtml.includes("<img"));
    assert.ok(capturedHtml.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.ok(capturedHtml.includes("post-roll reminder"));
    assert.ok(res && res.selectedIds && typeof res.selectedIds.has === "function");
    assert.equal(res.selectedIds.has("effects-help"), true);
    assert.equal(res.selectedIds.has("xss-custom"), false);

    // Cancel returns null
    dndbeyondDiceRoller._prompter = { prompt: async () => null };
    const cancelled = await promptPreRollEffects("Perception", [
        { id: "effects-help", label: "Help", shortLabel: "Help (Adv)", timing: "before", defaultChecked: true }
    ]);
    assert.equal(cancelled, null);
});

test("showPostRollEffectsReminder is XSS-safe, triggers bonus/reroll + single consumption, auto-closes, and never stacks", () => {
    const { env, dom, char, charSettings, sentRolls } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const showPostRollEffectsReminder = env.get("showPostRollEffectsReminder");
    const dismissPostRollEffectsReminder = env.get("dismissPostRollEffectsReminder");

    const xssPayload = `<img src=x onerror="alert(2)">`;
    charSettings["effects-bardic-inspiration"] = true;
    charSettings["effects-bardic-inspiration-die"] = "1d8";
    charSettings["effects-flash-of-genius"] = true;
    charSettings["effects-flash-of-genius-bonus"] = "+4";
    charSettings["effects-custom"] = [
        { id: "c-reroll", name: xssPayload, enabled: true, bonus: "", advantage: "advantage", scopes: ["check"], oneShot: true, timing: "after" }
    ];
    injectRollEffectsBar(char);

    const items = [
        {
            kind: "builtin",
            id: "effects-bardic-inspiration",
            key: "effects-bardic-inspiration",
            label: "Bardic Inspiration",
            bonus: "+1d8",
            advantage: "none",
            timing: "after",
            timingNote: "After roll, before DM declares outcome (2014)",
            consumesOnUse: true
        },
        {
            kind: "builtin",
            id: "effects-flash-of-genius",
            key: "effects-flash-of-genius",
            label: "Flash of Genius",
            bonus: "+4",
            advantage: "none",
            timing: "after",
            timingNote: "Reaction after roll, before outcome",
            consumesOnUse: true
        },
        {
            kind: "custom",
            id: "c-reroll",
            key: "c-reroll",
            label: xssPayload,
            bonus: "",
            advantage: "advantage",
            timing: "after",
            timingNote: "Decide after rolling",
            consumesOnUse: true
        }
    ];

    // Calling twice replaces previous toast without stacking
    showPostRollEffectsReminder(char, char, { rollLabel: "Perception", rerollFormula: "1d20+5", rawSettings: charSettings }, items);
    showPostRollEffectsReminder(char, char, { rollLabel: "Perception", rerollFormula: "1d20+5", rawSettings: charSettings }, items);
    const toasts = dom.body.querySelectorAll(".b20-effects-toast");
    assert.equal(toasts.length, 1);

    const toast = toasts[0];
    assert.equal(toast.querySelectorAll("img").length, 0);
    const rows = toast.querySelectorAll(".b20-effects-toast-row");
    assert.equal(rows.length, 3);
    assert.ok(rows[2].querySelector(".b20-effects-toast-name").textContent.includes(xssPayload));

    // Check button labels: Roll +1d8, Apply +4, Reroll
    const btns = toast.querySelectorAll(".b20-effects-toast-action");
    assert.equal(btns[0].textContent, "Roll +1d8");
    assert.equal(btns[1].textContent, "Apply +4");
    assert.equal(btns[2].textContent, "Reroll");

    // Hover pauses timer and mouseleave resumes without error
    toast.dispatchEvent({ type: "mouseenter" });
    toast.dispatchEvent({ type: "mouseleave" });

    // Click Roll +1d8 -> rolls "1d8", consumes ONLY Bardic Inspiration, removes row 0
    btns[0].click();
    assert.equal(sentRolls.length, 1);
    assert.equal(sentRolls[0].fallback, "1d8");
    assert.equal(charSettings["effects-bardic-inspiration"], false);
    assert.equal(charSettings["effects-flash-of-genius"], true);
    assert.equal(toast.querySelectorAll(".b20-effects-toast-row").length, 2);

    // Click Apply +4 -> rolls "4", consumes Flash of Genius
    btns[1].click();
    assert.equal(sentRolls.length, 2);
    assert.equal(sentRolls[1].fallback, "4");
    assert.equal(charSettings["effects-flash-of-genius"], false);
    assert.equal(toast.querySelectorAll(".b20-effects-toast-row").length, 1);

    // Click Reroll -> rolls "1d20+5", consumes custom effect, and auto-closes toast when empty
    btns[2].click();
    assert.equal(sentRolls.length, 3);
    assert.equal(sentRolls[2].fallback, "1d20+5");
    assert.equal(charSettings["effects-custom"][0].enabled, false);
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 0);

    // Escape dismisses open toast
    showPostRollEffectsReminder(char, char, { rollLabel: "Stealth", rawSettings: charSettings }, [items[0]]);
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 1);
    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 0);
    dismissPostRollEffectsReminder();
});

test("popover displays Remind Me selector, timing pills (2014 vs 2024), custom timing field, and restores scrollTop after footer append", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const updateRollEffectsBar = env.get("updateRollEffectsBar");
    char._version = 2024;
    injectRollEffectsBar(char);

    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");

    // Remind Me selector updates setting
    const remindSelect = popover.querySelector(".b20-effects-remind-select");
    assert.ok(remindSelect);
    remindSelect.value = "after-only";
    remindSelect.dispatchEvent({ type: "change" });
    assert.equal(charSettings["effects-remind-mode"], "after-only");

    // Timing pills show 2024 Bardic Inspiration note & label
    const pills = popover.querySelectorAll(".b20-effects-timing-pill");
    const pillTexts = pills.map(p => p.textContent);
    assert.ok(pillTexts.includes("Before"));
    assert.ok(pillTexts.includes("Before / After"));
    assert.ok(pillTexts.includes("After fail (2024)"));
    const bardicPill = pills.find(p => p.textContent === "After fail (2024)");
    assert.equal(bardicPill.getAttribute("title"), "After failing a D20 Test (2024)");

    // Switching back to 2014 updates pill to "After roll"
    char._version = 2014;
    updateRollEffectsBar(char);
    const updatedPills = popover.querySelectorAll(".b20-effects-timing-pill").map(p => p.textContent);
    assert.ok(updatedPills.includes("After roll"));

    // Custom form saves timing field and reloads it into custom list with timing pill
    popover.querySelector(".b20-effects-add-toggle").click();
    const form = popover.querySelector(".b20-effects-custom-form");
    const inputs = form.querySelectorAll(".b20-effects-input");
    inputs[0].value = "Precision Attack";
    inputs[1].value = "+1d8";
    const timingSelect = form.querySelector(".b20-effects-custom-timing");
    assert.ok(timingSelect);
    timingSelect.value = "after";
    form.querySelector(".b20-effects-submit-btn").click();
    assert.equal(charSettings["effects-custom"].length, 1);
    assert.equal(charSettings["effects-custom"][0].timing, "after");
    const customRow = popover.querySelector(".b20-effects-custom-row");
    assert.equal(customRow.querySelector(".b20-effects-timing-pill").textContent, "After roll");

    // Verify persistent chrome & scrollTop restoration after body rebuild
    const bodyEl = popover.querySelector(".b20-effects-popover-body");
    const searchInputEl = popover.querySelector(".b20-effects-search-input");
    bodyEl.scrollTop = 180;
    const events = [];
    const origAppend = bodyEl.append.bind(bodyEl);
    bodyEl.append = (...nodes) => {
        events.push("body-appended");
        return origAppend(...nodes);
    };
    let st = bodyEl.scrollTop;
    Object.defineProperty(bodyEl, "scrollTop", {
        get: () => st,
        set: (v) => {
            st = v;
            if (v > 0) events.push("scrollTop-restored");
        },
        configurable: true
    });
    popover.querySelector('[data-setting-key="effects-bless"]').click();
    assert.equal(popover.querySelector(".b20-effects-popover-body"), bodyEl);
    assert.equal(popover.querySelector(".b20-effects-search-input"), searchInputEl);
    assert.ok(events.includes("body-appended"));
    assert.equal(events[events.length - 1], "scrollTop-restored");
    assert.equal(popover.querySelector(".b20-effects-popover-body").scrollTop, 180);
});

test("Wild Shape toast click routes through sendRoll(creature, ...) with modifier, consumes on _parent_character, and renders 2024 pill", () => {
    const { env, dom, char: parentChar, charSettings, sentRolls, sentMessages } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const showPostRollEffectsReminder = env.get("showPostRollEffectsReminder");

    parentChar._version = 2024;
    charSettings["effects-bardic-inspiration"] = true;
    charSettings["effects-bardic-inspiration-die"] = "1d8";
    charSettings["effects-bardic-inspiration-lock"] = false;
    injectRollEffectsBar(parentChar);

    const creature = {
        _settings: null,
        _parent_character: parentChar,
        type: () => "Creature",
        getGlobalSetting: (key, fallback) => key === "roll-effects-enabled" ? true : fallback,
        getDict: () => ({
            name: "Brown Bear",
            type: "Creature",
            creatureType: "Wild Shape",
            conditions: [],
            exhaustion: 0,
            settings: { ...charSettings }
        })
    };

    const item = {
        kind: "builtin",
        id: "effects-bardic-inspiration",
        key: "effects-bardic-inspiration",
        label: "Bardic Inspiration",
        bonus: "+1d8",
        advantage: "none",
        timing: "after",
        timingNote: "After failing a D20 Test (2024)",
        lockKey: "effects-bardic-inspiration-lock",
        consumesOnUse: true
    };

    showPostRollEffectsReminder(creature, parentChar, { rollLabel: "Bite", rawSettings: charSettings }, [item]);
    const toast = dom.body.querySelector(".b20-effects-toast");
    assert.ok(toast);
    // 2024 pill resolved via settingsOwner._version fallback
    assert.equal(toast.querySelector(".b20-effects-timing-pill").textContent, "After fail (2024)");

    // Click toast button -> MUST route through sendRoll(creature, ...) and NOT humanoid sendRollWithCharacter
    toast.querySelector(".b20-effects-toast-action").click();
    assert.equal(sentRolls.length, 0, "Wild Shape toast must not call humanoid sendRollWithCharacter");
    const rollMsgs = sentMessages.filter(m => m.action === "roll");
    assert.equal(rollMsgs.length, 1);
    assert.equal(rollMsgs[0].character.name, "Brown Bear");
    assert.equal(rollMsgs[0].type, "custom");
    assert.equal(rollMsgs[0].roll, "1d8");
    assert.equal(rollMsgs[0].modifier, "+1d8");
    assert.equal(rollMsgs[0].name, "Bardic Inspiration (Bite)");
    // Consumed on parent character
    assert.equal(charSettings["effects-bardic-inspiration"], false);
});

test("promptPreRollEffects pauses and resumes hotkeys around prompt and preserves outer pause state", async () => {
    const { env, dom } = createUiEnv();
    const promptPreRollEffects = env.get("promptPreRollEffects");
    const dndbeyondDiceRoller = env.get("dndbeyondDiceRoller");

    const calls = [];
    env.context.handleHotKeys = true;
    env.context.pauseHotkeyHandling = () => {
        calls.push("pause");
        env.context.handleHotKeys = false;
    };
    env.context.resumeHotkeyHandling = () => {
        calls.push("resume");
        env.context.handleHotKeys = true;
    };

    dndbeyondDiceRoller._prompter = {
        prompt: async () => {
            calls.push(`prompt(handleHotKeys=${env.context.handleHotKeys})`);
            return dom.document.createElement("form");
        }
    };

    const items = [{ id: "effects-help", label: "Help", shortLabel: "Help (Adv)", timing: "before", defaultChecked: true }];
    await promptPreRollEffects("Stealth", items);
    assert.deepEqual(calls, ["pause", "prompt(handleHotKeys=false)", "resume"]);
    assert.equal(env.context.handleHotKeys, true);

    // If prompt throws, finally still resumes hotkeys
    calls.length = 0;
    dndbeyondDiceRoller._prompter = {
        prompt: async () => {
            calls.push("prompt-throws");
            throw new Error("boom");
        }
    };
    await assert.rejects(() => promptPreRollEffects("Stealth", items), /boom/);
    assert.deepEqual(calls, ["pause", "prompt-throws", "resume"]);
    assert.equal(env.context.handleHotKeys, true);

    // If hotkeys were ALREADY paused by outer execute(), promptPreRollEffects does not resume them early
    calls.length = 0;
    env.context.handleHotKeys = false;
    dndbeyondDiceRoller._prompter = {
        prompt: async () => {
            calls.push("inner-prompt");
            return dom.document.createElement("form");
        }
    };
    await promptPreRollEffects("Stealth", items);
    assert.deepEqual(calls, ["inner-prompt"]);
    assert.equal(env.context.handleHotKeys, false);
});

test("Escape ignores open Alertify modals, dismisses popover before toast, and live lock skips toast consumption", () => {
    const { env, dom, char, charSettings, sentRolls } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const showPostRollEffectsReminder = env.get("showPostRollEffectsReminder");

    charSettings["effects-bardic-inspiration"] = true;
    charSettings["effects-bardic-inspiration-die"] = "1d8";
    charSettings["effects-bardic-inspiration-lock"] = false;
    injectRollEffectsBar(char);

    const item = {
        kind: "builtin",
        id: "effects-bardic-inspiration",
        key: "effects-bardic-inspiration",
        label: "Bardic Inspiration",
        bonus: "+1d8",
        advantage: "none",
        timing: "after",
        lockKey: "effects-bardic-inspiration-lock",
        consumesOnUse: true
    };

    // Open both popover and toast
    dom.body.querySelector(".b20-effects-trigger").click();
    showPostRollEffectsReminder(char, char, { rollLabel: "Perception", whisper: 1, rawSettings: charSettings }, [item]);
    const popover = dom.body.querySelector(".b20-effects-popover");
    assert.equal(popover.style.display, "flex");
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 1);

    // Open Alertify modal present -> Escape does NOT close popover or toast
    const modal = dom.document.createElement("div");
    modal.setAttribute("class", "alertify");
    dom.body.append(modal);
    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(popover.style.display, "flex");
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 1);

    // Hide Alertify modal -> first Escape closes ONLY popover (toast stays open)
    modal.classList.add("ajs-hidden");
    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(popover.style.display, "none");
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 1);

    // Lock Bardic Inspiration after rolling, then click toast button -> rolls with modifier but does NOT consume
    charSettings["effects-bardic-inspiration-lock"] = true;
    dom.body.querySelector(".b20-effects-toast-action").click();
    assert.equal(sentRolls.length, 1);
    assert.equal(sentRolls[0].fallback, "1d8");
    assert.equal(sentRolls[0].args.modifier, "+1d8");
    assert.equal(sentRolls[0].args._reminderWhisper, 1);
    assert.equal(charSettings["effects-bardic-inspiration"], true);

    // Second Escape dismisses toast when popover is already closed
    showPostRollEffectsReminder(char, char, { rollLabel: "Perception", rawSettings: charSettings }, [item]);
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 1);
    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 0);
});

test("instant search auto-focuses input, preserves input element on typing, toggles top match on Enter, and layers Escape", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const showPostRollEffectsReminder = env.get("showPostRollEffectsReminder");

    charSettings["effects-custom"] = [
        { id: "c1", name: "Haste", enabled: false, bonus: "+2", advantage: "none", scopes: ["save"], ability: "DEX" }
    ];
    injectRollEffectsBar(char);

    const trigger = dom.body.querySelector(".b20-effects-trigger");
    const popover = dom.body.querySelector(".b20-effects-popover");
    trigger.click();

    const searchInput = popover.querySelector(".b20-effects-search-input");
    assert.ok(searchInput);
    assert.equal(dom.document.activeElement, searchInput);
    assert.deepEqual(toHost(searchInput._focusCalls[searchInput._focusCalls.length - 1]), { preventScroll: true });

    // Typing filters across Core, More 5e Effects, Conditions, and Custom without replacing input
    searchInput.value = "stealth";
    searchInput.dispatchEvent({ type: "input" });
    assert.equal(popover.querySelector(".b20-effects-search-input"), searchInput);
    assert.equal(dom.document.activeElement, searchInput);
    const searchSection = popover.querySelector(".b20-effects-search-section");
    assert.ok(searchSection);
    assert.ok(searchSection.querySelector('[data-setting-key="effects-pass-without-trace"]'));
    assert.ok(searchSection.querySelector(".b20-effects-row--top-match"));

    // Enter toggles top match (Pass without Trace) and keeps focus on search input
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.equal(charSettings["effects-pass-without-trace"], true);
    assert.equal(popover.querySelector(".b20-effects-search-input"), searchInput);
    assert.equal(dom.document.activeElement, searchInput);

    // Search Cover and press Enter cycles none -> half -> three-quarters -> none
    searchInput.value = "cover";
    searchInput.dispatchEvent({ type: "input" });
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.equal(charSettings["effects-cover"], "half");
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.equal(charSettings["effects-cover"], "three-quarters");
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.equal(charSettings["effects-cover"], "none");

    // Search condition and custom modifier and toggle via Enter
    searchInput.value = "poison";
    searchInput.dispatchEvent({ type: "input" });
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.deepEqual(toHost(charSettings["effects-manual-conditions"]), ["Poisoned"]);

    searchInput.value = "haste";
    searchInput.dispatchEvent({ type: "input" });
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.equal(charSettings["effects-custom"][0].enabled, true);

    // Layered Escape: with toast + open popover + search query:
    // 1st Escape clears searchQuery (keeps popover and toast open)
    showPostRollEffectsReminder(char, char, { rollLabel: "Perception", rawSettings: charSettings }, [
        { kind: "builtin", id: "effects-bless", key: "effects-bless", label: "Bless", bonus: "+1d4", timing: "after" }
    ]);
    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(searchInput.value, "");
    assert.equal(popover.style.display, "flex");
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 1);

    // 2nd Escape closes popover (toast stays open)
    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(popover.style.display, "none");
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 1);

    // 3rd Escape dismisses toast
    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 0);
});

test("zero-match search creates custom effect pre-filled safely with query", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    injectRollEffectsBar(char);

    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");
    const searchInput = popover.querySelector(".b20-effects-search-input");

    const xssQuery = `<img src=x onerror="alert(1)">`;
    searchInput.value = xssQuery;
    searchInput.dispatchEvent({ type: "input" });

    const emptyState = popover.querySelector(".b20-effects-empty-state");
    assert.ok(emptyState);
    assert.ok(emptyState.textContent.includes("No matching effects"));
    const createBtn = emptyState.querySelector(".b20-effects-create-from-search");
    assert.ok(createBtn);
    assert.ok(createBtn.textContent.includes(xssQuery));
    assert.equal(emptyState.querySelectorAll("img").length, 0);

    createBtn.click();
    assert.equal(searchInput.value, "");
    const form = popover.querySelector(".b20-effects-custom-form");
    assert.ok(form);
    const nameInput = form.querySelector(".b20-effects-input");
    assert.equal(nameInput.value, xssQuery);
    assert.equal(charSettings["effects-custom"].length, 0);
});

test("pinning, party classes, and self-detected features promote to Party & Pinned without duplicating Core/More rows", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    char._class_features = ["Aura of Protection", "Dark One\u2019s Own Luck"];
    injectRollEffectsBar(char);

    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");
    const promotedSection = popover.querySelector(".b20-effects-promoted-section");
    assert.ok(promotedSection);

    // Self-detected features show "Your sheet" pill and are NOT duplicated in Core/More
    assert.ok(promotedSection.querySelector('[data-setting-key="effects-aura-of-protection"]'));
    assert.ok(promotedSection.querySelector('[data-setting-key="effects-dark-ones-own-luck"]'));
    assert.ok(promotedSection.textContent.includes("Your sheet"));
    assert.equal(popover.querySelectorAll('[data-setting-key="effects-aura-of-protection"]').length, 1);
    assert.equal(popover.querySelectorAll('[data-setting-key="effects-dark-ones-own-luck"]').length, 1);

    // Clicking ★ on Bless pins it WITHOUT toggling effects-bless active checkbox
    const blessPin = popover.querySelector('[data-pin-id="effects-bless"]');
    assert.ok(blessPin);
    assert.equal(blessPin.getAttribute("aria-pressed"), "false");
    blessPin.click();

    assert.equal(charSettings["effects-bless"], false);
    assert.deepEqual(toHost(charSettings["effects-pinned"]), ["effects-bless"]);
    assert.equal(popover.querySelectorAll('[data-setting-key="effects-bless"]').length, 1);
    assert.ok(popover.querySelector(".b20-effects-promoted-section").querySelector('[data-setting-key="effects-bless"]'));
    assert.equal(popover.querySelector('[data-pin-id="effects-bless"]').getAttribute("aria-pressed"), "true");

    // Unpinning restores Bless back to Core without toggling
    popover.querySelector('[data-pin-id="effects-bless"]').click();
    assert.equal(charSettings["effects-bless"], false);
    assert.deepEqual(toHost(charSettings["effects-pinned"]), []);
    assert.equal(popover.querySelector(".b20-effects-promoted-section").querySelector('[data-setting-key="effects-bless"]'), null);
    assert.equal(popover.querySelectorAll('[data-setting-key="effects-bless"]').length, 1);

    // Selecting Party Classes promotes party buffs with "Party" tag and updates Party (N) button
    const partyBtn = popover.querySelector(".b20-effects-party-btn");
    assert.equal(partyBtn.textContent, "Party");
    partyBtn.click();
    const clericPill = popover.querySelector('[data-party-class="cleric"]');
    assert.ok(clericPill);
    clericPill.click();

    assert.deepEqual(toHost(charSettings["effects-party-classes"]), ["cleric"]);
    assert.equal(popover.querySelector(".b20-effects-party-btn").textContent, "Party (1)");
    const updatedPromoted = popover.querySelector(".b20-effects-promoted-section");
    assert.ok(updatedPromoted.querySelector('[data-setting-key="effects-bless"]'));
    assert.ok(updatedPromoted.querySelector('[data-setting-key="effects-guidance"]'));
    assert.ok(updatedPromoted.textContent.includes("Party"));
    assert.equal(popover.querySelectorAll('[data-setting-key="effects-bless"]').length, 1);
});

test("Active filter toggle filters active built-ins, sheet conditions, and custom modifiers and clears on Escape", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");

    char._conditions = ["Poisoned"];
    charSettings["effects-bless"] = true;
    charSettings["effects-auto-conditions"] = true;
    charSettings["effects-custom"] = [
        { id: "c1", name: "Haste", enabled: true, bonus: "+2", scopes: ["save"], ability: "DEX" },
        { id: "c2", name: "Inactive", enabled: false, bonus: "+1", scopes: ["attack"] }
    ];
    injectRollEffectsBar(char);

    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");
    const searchInput = popover.querySelector(".b20-effects-search-input");
    const activeBtn = popover.querySelector(".b20-effects-active-filter-btn");

    assert.ok(activeBtn);
    assert.equal(activeBtn.textContent, "Active (3)");
    assert.equal(activeBtn.getAttribute("aria-pressed"), "false");

    // Toggle Active filter on without destroying search bar
    activeBtn.click();
    assert.equal(popover.querySelector(".b20-effects-search-input"), searchInput);
    assert.equal(activeBtn.getAttribute("aria-pressed"), "true");
    assert.ok(activeBtn.classList.contains("is-active"));

    const activeSection = popover.querySelector(".b20-effects-active-section");
    assert.ok(activeSection);
    assert.ok(activeSection.textContent.includes("Active Effects & Conditions (3)"));
    assert.ok(activeSection.querySelector('[data-setting-key="effects-bless"]'));
    assert.ok(activeSection.querySelector('[data-condition-name="Poisoned"]'));
    assert.ok(activeSection.querySelector('[data-condition-name="Poisoned"]').textContent.includes("Poisoned (DDB)"));
    assert.ok(activeSection.querySelector('[data-custom-id="c1"]'));
    assert.equal(activeSection.querySelector('[data-custom-id="c2"]'), null);

    // Combine activeOnly with search query
    searchInput.value = "poison";
    searchInput.dispatchEvent({ type: "input" });
    const narrowed = popover.querySelector(".b20-effects-active-section");
    assert.ok(narrowed.textContent.includes("Active Effects & Conditions (1)"));
    assert.ok(narrowed.querySelector('[data-condition-name="Poisoned"]'));
    assert.equal(narrowed.querySelector('[data-setting-key="effects-bless"]'), null);

    // Non-matching search in activeOnly shows empty state with Show all button
    searchInput.value = "guidance";
    searchInput.dispatchEvent({ type: "input" });
    const emptyActive = popover.querySelector(".b20-effects-active-section");
    assert.ok(emptyActive.textContent.includes("No active effects or conditions"));
    const showAllBtn = emptyActive.querySelector(".b20-effects-show-all-btn");
    assert.ok(showAllBtn);

    // 1st Escape clears searchQuery while keeping activeOnly; 2nd Escape clears activeOnly while keeping popover open
    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(searchInput.value, "");
    assert.equal(activeBtn.getAttribute("aria-pressed"), "true");
    assert.equal(popover.style.display, "flex");

    dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(activeBtn.getAttribute("aria-pressed"), "false");
    assert.equal(popover.style.display, "flex");

    // Clicking Show all from zero-active state resets activeOnly
    charSettings["effects-bless"] = false;
    charSettings["effects-auto-conditions"] = false;
    charSettings["effects-custom"][0].enabled = false;
    env.get("updateRollEffectsBar")(char);
    activeBtn.click();
    assert.ok(popover.querySelector(".b20-effects-active-section").textContent.includes("No active effects or conditions"));
    popover.querySelector(".b20-effects-show-all-btn").click();
    assert.equal(activeBtn.getAttribute("aria-pressed"), "false");
    assert.ok(popover.querySelector(".b20-effects-promoted-section"));
});

test("sheet-sourced condition checkbox is disabled and Enter does not add a stuck manual override", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");

    char._conditions = ["Poisoned"];
    charSettings["effects-auto-conditions"] = true;
    charSettings["effects-manual-conditions"] = [];
    injectRollEffectsBar(char);

    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");
    const searchInput = popover.querySelector(".b20-effects-search-input");

    // In Active filter, sheet-sourced Poisoned (DDB) checkbox is disabled with explanatory title
    popover.querySelector(".b20-effects-active-filter-btn").click();
    const activeRow = popover.querySelector('[data-condition-name="Poisoned"]');
    assert.ok(activeRow);
    const activeCb = activeRow.querySelector(".b20-effects-checkbox");
    assert.equal(activeCb.checked, true);
    assert.equal(activeCb.disabled, true);
    assert.equal(activeCb.getAttribute("title"), "Poisoned is active on your D&D Beyond sheet");

    // Clicking or dispatching change on the disabled checkbox does NOT add a manual override
    activeCb.click();
    activeCb.dispatchEvent({ type: "change" });
    assert.deepEqual(toHost(charSettings["effects-manual-conditions"]), []);

    // Pressing Enter in search on sheet-sourced Poisoned is a no-op (no stuck manual override)
    popover.querySelector(".b20-effects-active-filter-btn").click();
    searchInput.value = "poison";
    searchInput.dispatchEvent({ type: "input" });
    const searchRow = popover.querySelector('[data-condition-name="Poisoned"]');
    assert.equal(searchRow.querySelector(".b20-effects-checkbox").disabled, true);
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.deepEqual(toHost(charSettings["effects-manual-conditions"]), []);

    // When BOTH sheet and manual are active, checkbox is enabled and unchecking/Enter clears only manual
    charSettings["effects-manual-conditions"] = ["Poisoned"];
    env.get("updateRollEffectsBar")(char);
    const bothRow = popover.querySelector('[data-condition-name="Poisoned"]');
    const bothCb = bothRow.querySelector(".b20-effects-checkbox");
    assert.equal(bothCb.checked, true);
    assert.equal(bothCb.disabled, false);
    bothCb.click();
    assert.deepEqual(toHost(charSettings["effects-manual-conditions"]), []);
});

test("Active exhaustion increments Active (1) matching bar badge and search Enter enforces 2024/2014 mutual exclusivity", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");

    char._exhaustion = 2;
    charSettings["effects-exhaustion-2024"] = true;
    charSettings["effects-exhaustion-2014"] = false;
    injectRollEffectsBar(char);

    assert.equal(dom.body.querySelector(".b20-effects-count").textContent, "1");

    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");
    const activeBtn = popover.querySelector(".b20-effects-active-filter-btn");
    assert.equal(activeBtn.textContent, "Active (1)");

    activeBtn.click();
    const activeSection = popover.querySelector(".b20-effects-active-section");
    assert.ok(activeSection.textContent.includes("Active Effects & Conditions (1)"));
    assert.ok(activeSection.querySelector('[data-setting-key="effects-exhaustion-2024"]'));

    // Exit Active filter, search "exhaustion 2014", press Enter -> turns on 2014 and turns off 2024
    activeBtn.click();
    const searchInput = popover.querySelector(".b20-effects-search-input");
    searchInput.value = "exhaustion 2014";
    searchInput.dispatchEvent({ type: "input" });
    assert.ok(popover.querySelector('[data-setting-key="effects-exhaustion-2014"]'));
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.equal(charSettings["effects-exhaustion-2014"], true);
    assert.equal(charSettings["effects-exhaustion-2024"], false);

    // Search "exhaustion 2024" and press Enter -> flips back exclusively
    searchInput.value = "exhaustion 2024";
    searchInput.dispatchEvent({ type: "input" });
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });
    assert.equal(charSettings["effects-exhaustion-2024"], true);
    assert.equal(charSettings["effects-exhaustion-2014"], false);
});

test("typing in custom form nameInput does not change UI signature or wipe unsaved form fields on MutationObserver tick", () => {
    const { env, dom, char } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const updateRollEffectsBar = env.get("updateRollEffectsBar");
    const computeSig = env.get("_computeEffectsUiSignature");

    injectRollEffectsBar(char);
    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");
    popover.querySelector(".b20-effects-add-toggle").click();

    const form = popover.querySelector(".b20-effects-custom-form");
    const inputs = form.querySelectorAll(".b20-effects-input");
    const nameInput = inputs[0];
    const bonusInput = inputs[1];
    const advSelect = form.querySelector(".b20-effects-select");

    bonusInput.value = "+1d6";
    advSelect.value = "advantage";
    const sigBefore = computeSig(char);

    nameInput.value = "Inspiring Leader";
    nameInput.dispatchEvent({ type: "input" });
    const sigAfter = computeSig(char);
    assert.equal(sigAfter, sigBefore);

    // Simulated MutationObserver tick must NOT rebuild form or wipe unsaved inputs
    updateRollEffectsBar(char);
    assert.equal(popover.querySelector(".b20-effects-custom-form"), form);
    assert.equal(bonusInput.value, "+1d6");
    assert.equal(advSelect.value, "advantage");
});

test("popover stops keydown/keyup propagation from inputs for hotkeys, allows Escape, clears whitespace search, and scrolls/focuses custom form", () => {
    const { env, dom, char } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    injectRollEffectsBar(char);

    dom.body.querySelector(".b20-effects-trigger").click();
    const popover = dom.body.querySelector(".b20-effects-popover");
    const searchInput = popover.querySelector(".b20-effects-search-input");

    const leakedKeys = [];
    dom.document.addEventListener("keydown", (ev) => leakedKeys.push(`keydown:${ev.key}`));
    dom.document.addEventListener("keyup", (ev) => leakedKeys.push(`keyup:${ev.key}`));

    // Normal letters and Shift inside search input must NOT propagate past popover
    searchInput.dispatchEvent({ type: "keydown", key: "a" });
    searchInput.dispatchEvent({ type: "keyup", key: "a" });
    searchInput.dispatchEvent({ type: "keydown", key: "Shift" });
    searchInput.dispatchEvent({ type: "keyup", key: "Shift" });
    assert.deepEqual(leakedKeys, []);

    // Whitespace-only search query clears on 1st Escape (which MUST propagate) while keeping popover open
    searchInput.value = "   ";
    searchInput.dispatchEvent({ type: "input" });
    searchInput.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.deepEqual(leakedKeys, ["keydown:Escape"]);
    assert.equal(searchInput.value, "");
    assert.equal(popover.style.display, "flex");

    // Clicking "+ Create custom effect" scrolls body to bottom and focuses bonusInput
    const body = popover.querySelector(".b20-effects-popover-body");
    body.scrollHeight = 680;
    searchInput.value = "My Homebrew Buff";
    searchInput.dispatchEvent({ type: "input" });
    popover.querySelector(".b20-effects-create-from-search").click();

    const form = popover.querySelector(".b20-effects-custom-form");
    const formInputs = form.querySelectorAll(".b20-effects-input");
    const nameInput = formInputs[0];
    const bonusInput = formInputs[1];
    assert.equal(nameInput.value, "My Homebrew Buff");
    assert.equal(body.scrollTop, 680);
    assert.equal(dom.document.activeElement, bonusInput);

    // Keys typed inside custom form input/select also do not leak
    leakedKeys.length = 0;
    bonusInput.dispatchEvent({ type: "keydown", key: "d" });
    bonusInput.dispatchEvent({ type: "keyup", key: "d" });
    const advSelect = form.querySelector(".b20-effects-select");
    advSelect.dispatchEvent({ type: "keydown", key: "Shift" });
    advSelect.dispatchEvent({ type: "keyup", key: "Shift" });
    assert.deepEqual(leakedKeys, []);
});

test("in-sheet strip anchors after tablet and mobile headers and applies purple after-roll chip styling", () => {
    for (const type of ["tablet", "mobile"]) {
        const { env, dom, char, charSettings } = createUiEnv();
        dom.header.setAttribute("class", `ct-character-header-${type}`);
        dom.gap.setAttribute("class", `ct-character-header-${type}__group ct-character-header-${type}__group--gap`);
        dom.hotkeys.setAttribute("class", `ct-character-header-${type}__group ct-character-header-${type}__group--beyond20-hotkeys`);
        dom.anchor.setAttribute("class", `ct-character-header-${type}__group ct-character-header-${type}__group--beyond20`);

        charSettings["effects-bardic-inspiration"] = true;
        charSettings["effects-bless"] = true;
        env.get("injectRollEffectsBar")(char);

        const strip = dom.body.querySelector(".b20-effects-sheet-strip");
        assert.ok(strip, `Expected strip for ${type}`);
        assert.equal(dom.body.childNodes[1], strip);
        assert.equal(strip.style.display, "flex");

        const chips = strip.querySelectorAll(".b20-effects-chip");
        assert.equal(chips.length, 2);
        const bardicChip = chips.find(c => c.textContent.includes("Bardic"));
        assert.ok(bardicChip);
        assert.ok(bardicChip.classList.contains("b20-effects-chip--after"));
    }
});

test("Alt+E toggles popover and focuses search while ignoring inputs, contenteditable, and Alertify modals", () => {
    const { env, dom, char } = createUiEnv();
    env.get("injectRollEffectsBar")(char);

    const popover = dom.body.querySelector(".b20-effects-popover");
    assert.equal(popover.style.display, "none");

    // Ignored when target is INPUT, SELECT, TEXTAREA, or contentEditable
    for (const tag of ["input", "select", "textarea"]) {
        const field = dom.document.createElement(tag);
        dom.document.dispatchEvent({ type: "keydown", key: "e", altKey: true, target: field });
        assert.equal(popover.style.display, "none");
    }
    const editableDiv = dom.document.createElement("div");
    editableDiv.isContentEditable = true;
    dom.document.dispatchEvent({ type: "keydown", key: "e", altKey: true, target: editableDiv });
    assert.equal(popover.style.display, "none");

    // Ignored when open Alertify modal exists
    const modal = dom.document.createElement("div");
    modal.setAttribute("class", "alertify");
    dom.body.append(modal);
    dom.document.dispatchEvent({ type: "keydown", key: "e", altKey: true, target: dom.body });
    assert.equal(popover.style.display, "none");

    // Hide modal -> Alt+E (even with macOS Dead key + code: "KeyE") opens popover & focuses search
    modal.classList.add("ajs-hidden");
    dom.document.dispatchEvent({ type: "keydown", key: "Dead", code: "KeyE", altKey: true, target: dom.body });
    assert.equal(popover.style.display, "flex");
    const searchInput = popover.querySelector(".b20-effects-search-input");
    assert.equal(dom.document.activeElement, searchInput);

    // Repeat Alt+E while focused on search input does NOT flicker closed, and prevents default (no ´ on macOS)
    let repeatPrevented = false;
    dom.document.activeElement.dispatchEvent({
        type: "keydown",
        key: "Dead",
        code: "KeyE",
        altKey: true,
        repeat: true,
        preventDefault: () => { repeatPrevented = true; }
    });
    assert.equal(repeatPrevented, true);
    assert.equal(popover.style.display, "flex");

    // Alt+E dispatched directly on dom.document.activeElement (.b20-effects-search-input) bubbles out of popover and closes it cleanly without typing into search
    let closePrevented = false;
    dom.document.activeElement.dispatchEvent({
        type: "keydown",
        key: "Dead",
        code: "KeyE",
        altKey: true,
        preventDefault: () => { closePrevented = true; }
    });
    assert.equal(closePrevented, true);
    assert.equal(popover.style.display, "none");
    assert.equal(searchInput.value, "");

    // External DDB input still blocks Alt+E even when popover is open
    dom.document.dispatchEvent({ type: "keydown", key: "e", code: "KeyE", altKey: true, target: dom.body });
    assert.equal(popover.style.display, "flex");
    const externalInput = dom.document.createElement("input");
    dom.body.append(externalInput);
    externalInput.dispatchEvent({ type: "keydown", key: "e", code: "KeyE", altKey: true });
    assert.equal(popover.style.display, "flex");
    dom.document.activeElement.dispatchEvent({ type: "keydown", key: "e", code: "KeyE", altKey: true });
    assert.equal(popover.style.display, "none");
});

test("Quick-Roll hover tooltip keeps original box geometry, positions hint above/below by direction, clamps to viewport, and cleans up on removeRollButtons", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const cssText = fs.readFileSync(path.join(__dirname, "..", "src", "extension", "beyond20.css"), "utf8");
    const hintRuleMatch = cssText.match(/\.beyond20-quick-roll-effects-hint\s*\{([^}]+)\}/);
    assert.ok(hintRuleMatch, "beyond20.css must define .beyond20-quick-roll-effects-hint");
    assert.match(hintRuleMatch[1], /position:\s*absolute/);
    assert.match(hintRuleMatch[1], /pointer-events:\s*none/);
    assert.match(hintRuleMatch[1], /white-space:\s*normal/);
    assert.match(hintRuleMatch[1], /max-width:.*80vw/);
    assert.match(hintRuleMatch[1], /z-index:\s*10001/);
    assert.equal(/\.b20-effects-chips\s*\{/.test(cssText), false, "dead .b20-effects-chips CSS must be removed");
    assert.equal(/\.b20-effects-chip--more\s*\{/.test(cssText), false, "dead .b20-effects-chip--more CSS must be removed");

    const dom = createFakeDom();
    function wrap(nodes) {
        const arr = Array.isArray(nodes) ? nodes : (nodes ? [nodes] : []);
        const api = {
            length: arr.length,
            eq: (i) => wrap(arr[i]),
            find: (sel) => {
                const found = [];
                for (const n of arr) {
                    if (n && typeof n.querySelectorAll === "function") {
                        found.push(...n.querySelectorAll(sel));
                    }
                }
                return wrap(found);
            },
            on: (type, cb) => {
                for (const n of arr) n.addEventListener(type, (ev) => cb({ ...ev, currentTarget: n }));
                return api;
            },
            off: (type) => {
                for (const n of arr) {
                    if (n && n.listeners) n.listeners[type] = [];
                }
                return api;
            },
            css: (obj) => {
                for (const n of arr) {
                    if (n && n.style && typeof obj === "object") Object.assign(n.style, obj);
                }
                return api;
            },
            show: () => {
                for (const n of arr) {
                    if (n && n.style) n.style.display = "block";
                }
                return api;
            },
            hide: () => {
                for (const n of arr) {
                    if (n && n.style) n.style.display = "none";
                }
                return api;
            },
            remove: () => {
                for (const n of arr) n.remove();
                return api;
            },
            replaceWith: () => api,
            text: () => arr.map(n => n.textContent).join(""),
            addClass: (c) => {
                for (const n of arr) c.split(/\s+/).filter(Boolean).forEach(cls => n.classList.add(cls));
                return api;
            },
            removeClass: (c) => {
                for (const n of arr) c.split(/\s+/).filter(Boolean).forEach(cls => n.classList.remove(cls));
                return api;
            },
            offset: () => ({ left: 200, top: 200 }),
            outerWidth: () => 42,
            outerHeight: () => 42,
            append: (...children) => {
                for (const n of arr) {
                    for (const ch of children) {
                        if (ch && ch[0]) n.append(ch[0]);
                        else n.append(ch);
                    }
                }
                return api;
            }
        };
        return arr.reduce((acc, el, i) => { acc[i] = el; return acc; }, api);
    }
    const $ = (sel) => {
        if (typeof sel !== "string") return wrap(sel);
        return wrap(dom.body.querySelectorAll(sel));
    };

    const env = loadScripts(
        [
            "src/common/constants.js",
            "src/common/utils.js",
            ...effectScripts,
            "src/common/settings.js",
            "src/dndbeyond/base/utils.js"
        ],
        {
            window: { innerWidth: 800, innerHeight: 600, location: { href: "https://www.dndbeyond.com/characters/123" } },
            document: dom.document,
            CustomEvent: class { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } },
            $,
            setTimeout,
            clearTimeout,
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            alertify: { set: () => {}, defaults: {}, dialog: () => {} },
            key_modifiers: {},
            chrome: {
                runtime: { getURL: (p) => `chrome-extension://test/${p}`, sendMessage: () => {} },
                storage: { local: { get: () => {}, set: () => {} }, sync: { get: () => {} } }
            },
            character: { getGlobalSetting: (_k, d) => d }
        }
    );

    const getQuickRollTooltip = env.get("getQuickRollTooltip");
    const activateTooltipListeners = env.get("activateTooltipListeners");
    const removeRollButtons = env.get("removeRollButtons");

    const tooltip = getQuickRollTooltip();
    assert.match(tooltip[0].style.background, /50% center no-repeat transparent/);
    assert.equal(tooltip[0].style["background-size"], "contain");
    const hintNode = tooltip.find(".beyond20-quick-roll-effects-hint")[0];
    assert.ok(hintNode);
    assert.equal(hintNode.style.display, "none");

    const targetEl = dom.document.createElement("div");
    dom.body.append(targetEl);

    // Direction "up": hint sits ABOVE d20 bubble, centered, tooltip stays at original 42x42 box position
    hintNode.getBoundingClientRect = () => ({ left: 140, right: 300, top: 120, bottom: 140, width: 160, height: 20 });
    const xssPayload = `<img src=x onerror=alert(1)> +1d4 Bless`;
    activateTooltipListeners(wrap(targetEl), "up", tooltip, () => {}, () => xssPayload);
    targetEl.dispatchEvent({ type: "mouseenter" });

    assert.equal(hintNode.style.display, "block");
    assert.equal(hintNode.textContent, xssPayload);
    const previewNode = hintNode.childNodes[0];
    targetEl.dispatchEvent({ type: "mouseenter" });
    assert.equal(hintNode.childNodes[0], previewNode, "Repeated hover must not trigger another childList mutation");
    assert.equal(hintNode.querySelectorAll("img").length, 0);
    assert.equal(hintNode.style.bottom, "calc(100% + 6px)");
    assert.equal(hintNode.style.top, "auto");
    assert.equal(hintNode.style.left, "50%");
    assert.equal(hintNode.style.transform, "translateX(-50%)");
    // Original 42x42 box geometry: left = 200 + 42/2 - 42/2 = 200, top = 200 - 42 - 5 = 153
    assert.equal(tooltip[0].style.left, 200);
    assert.equal(tooltip[0].style.top, 153);

    // Direction "left" near left viewport edge: hint sits BELOW bubble and clamps right to keep left >= 4
    const leftEdgeEl = dom.document.createElement("div");
    dom.body.append(leftEdgeEl);
    hintNode.getBoundingClientRect = () => ({ left: -36, right: 164, top: 248, bottom: 268, width: 200, height: 20 });
    activateTooltipListeners(wrap(leftEdgeEl), "left", tooltip, () => {}, () => "+1d4 Bless · +1d4 Enlarge dmg");
    leftEdgeEl.dispatchEvent({ type: "mouseenter" });
    assert.equal(hintNode.textContent, "+1d4 Bless · +1d4 Enlarge dmg");
    assert.equal(hintNode.style.top, "calc(100% + 6px)");
    assert.equal(hintNode.style.bottom, "auto");
    assert.equal(hintNode.style.transform, "translateX(calc(-50% + 40px))");

    // Direction "right" near right viewport edge (vw = 800): clamps left to keep right <= 796
    const rightEdgeEl = dom.document.createElement("div");
    dom.body.append(rightEdgeEl);
    hintNode.getBoundingClientRect = () => ({ left: 660, right: 860, top: 248, bottom: 268, width: 200, height: 20 });
    activateTooltipListeners(wrap(rightEdgeEl), "right", tooltip, () => {}, () => "+1d4 Bless · +1d4 Enlarge dmg");
    rightEdgeEl.dispatchEvent({ type: "mouseenter" });
    assert.equal(hintNode.style.top, "calc(100% + 6px)");
    assert.equal(hintNode.style.bottom, "auto");
    assert.equal(hintNode.style.transform, "translateX(calc(-50% - 64px))");

    // Calling without previewBuilder hides hint
    const plainEl = dom.document.createElement("div");
    dom.body.append(plainEl);
    activateTooltipListeners(wrap(plainEl), "up", tooltip, () => {});
    plainEl.dispatchEvent({ type: "mouseenter" });
    assert.equal(hintNode.style.display, "none");
    assert.equal(hintNode.textContent, "");

    // removeRollButtons cleans up .b20-effects-sidebar-preview
    const pane = dom.document.createElement("div");
    const preview = dom.document.createElement("div");
    preview.setAttribute("class", "b20-effects-sidebar-preview");
    pane.append(preview);
    dom.body.append(pane);
    assert.equal(pane.querySelectorAll(".b20-effects-sidebar-preview").length, 1);
    removeRollButtons(wrap(pane));
    assert.equal(pane.querySelectorAll(".b20-effects-sidebar-preview").length, 0);
});

test("updateSheetRollEffectHints places targeted micro-badges without skill spam and is strictly idempotent", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const updateRollEffectsBar = env.get("updateRollEffectsBar");
    const updateSheetRollEffectHints = env.get("updateSheetRollEffectHints");

    // Build mock D&D Beyond sheet boxes & rows
    const savesBox = dom.document.createElement("div");
    savesBox.setAttribute("class", "ct-saving-throws-box");
    const savesSummary = dom.document.createElement("div");
    savesSummary.setAttribute("class", "ct-saving-throws-summary");
    const makeSaveRow = (abbrText) => {
        const row = dom.document.createElement("div");
        row.setAttribute("class", "ct-saving-throws-summary__ability");
        const nameSpan = dom.document.createElement("span");
        nameSpan.setAttribute("class", "ct-saving-throws-summary__ability-name");
        const abbr = dom.document.createElement("abbr");
        abbr.textContent = abbrText;
        nameSpan.append(abbr);
        row.append(nameSpan);
        return row;
    };
    const strSaveRow = makeSaveRow("STR");
    const dexSaveRow = makeSaveRow("DEX");
    savesSummary.append(strSaveRow, dexSaveRow);
    savesBox.append(savesSummary);

    const attacksBox = dom.document.createElement("div");
    attacksBox.setAttribute("class", "ct-combat-attacks");

    const skillsBox = dom.document.createElement("div");
    skillsBox.setAttribute("class", "ct-skills");
    const makeSkillRow = (skillName) => {
        const row = dom.document.createElement("div");
        row.setAttribute("class", "ct-skills__item");
        const nameCol = dom.document.createElement("div");
        nameCol.setAttribute("class", "ct-skills__col--skill");
        nameCol.textContent = skillName;
        row.append(nameCol);
        return row;
    };
    const stealthRow = makeSkillRow("Stealth");
    const perceptionRow = makeSkillRow("Perception");
    skillsBox.append(stealthRow, perceptionRow);

    const makeAbilityBox = (labelText) => {
        const outer = dom.document.createElement("div");
        outer.setAttribute("class", "ct-quick-info__ability");
        const summary = dom.document.createElement("div");
        summary.setAttribute("class", "ddbc-ability-summary");
        const label = dom.document.createElement("span");
        label.setAttribute("class", "ddbc-ability-summary__label");
        label.textContent = labelText;
        summary.append(label);
        outer.append(summary);
        return outer;
    };
    const strAbBox = makeAbilityBox("Strength");
    const dexAbBox = makeAbilityBox("Dexterity");

    const initBox = dom.document.createElement("div");
    initBox.setAttribute("class", "ct-combat__summary-group--initiative");

    dom.body.append(savesBox, attacksBox, skillsBox, strAbBox, dexAbBox, initBox);

    charSettings["effects-bless"] = true;
    charSettings["effects-guidance"] = true; // broad check buff must NOT spam skill rows
    charSettings["effects-pass-without-trace"] = true; // Stealth ONLY
    charSettings["effects-dodge"] = true; // DEX save ONLY
    charSettings["effects-enlarge"] = true; // STR save & STR check ONLY
    charSettings["effects-gift-of-alacrity"] = true; // Initiative ONLY

    injectRollEffectsBar(char);

    // Save-wide Bless badge on Saving Throws box (and NOT duplicated onto inner summary)
    assert.equal(savesBox.querySelectorAll(".b20-sheet-hints-row--saves").length, 1);
    assert.ok(savesBox.querySelector(".b20-sheet-hints-row--saves").textContent.includes("+1d4 Bless"));

    // Attack-wide Bless badge on Attacks box
    assert.equal(attacksBox.querySelectorAll(".b20-sheet-hints-row--attacks").length, 1);
    assert.ok(attacksBox.querySelector(".b20-sheet-hints-row--attacks").textContent.includes("+1d4 Bless"));

    // Pass without Trace ONLY on Stealth (not Perception)
    assert.equal(stealthRow.querySelectorAll(".b20-sheet-hint-badge").length, 1);
    assert.equal(stealthRow.querySelector(".b20-sheet-hint-badge").textContent, "+10");
    assert.equal(perceptionRow.querySelectorAll(".b20-sheet-hint-badge").length, 0);

    // Dodge ONLY on DEX Save (not STR Save); Enlarge A ONLY on STR
    assert.equal(dexSaveRow.querySelectorAll(".b20-sheet-hint-badge").length, 1);
    assert.equal(dexSaveRow.querySelector(".b20-sheet-hint-badge").textContent, "A");
    assert.ok(dexSaveRow.querySelector(".b20-sheet-hint-badge").classList.contains("b20-sheet-hint-badge--adv"));
    assert.equal(strSaveRow.querySelectorAll(".b20-sheet-hint-badge").length, 1);
    assert.equal(strSaveRow.querySelector(".b20-sheet-hint-badge").textContent, "A");

    // Enlarge ONLY on STR ability box (not DEX)
    assert.equal(strAbBox.querySelectorAll(".b20-sheet-hint-badge").length, 1);
    assert.equal(dexAbBox.querySelectorAll(".b20-sheet-hint-badge").length, 0);

    // Initiative badge
    assert.equal(initBox.querySelectorAll(".b20-sheet-hint-badge").length, 1);
    assert.equal(initBox.querySelector(".b20-sheet-hint-badge").textContent, "+1d8");

    // Idempotency: repeated updateSheetRollEffectHints / updateRollEffectsBar performs ZERO mutations and leaves same node refs
    const stealthHintsEl = stealthRow.querySelector(".b20-sheet-hints-inline");
    const savesHintsEl = savesBox.querySelector(".b20-sheet-hints-row--saves");
    const origAppend = stealthHintsEl.append.bind(stealthHintsEl);
    let extraAppends = 0;
    stealthHintsEl.append = (...args) => { extraAppends++; return origAppend(...args); };

    updateSheetRollEffectHints(char);
    updateRollEffectsBar(char);
    assert.equal(extraAppends, 0);
    assert.equal(stealthRow.querySelector(".b20-sheet-hints-inline"), stealthHintsEl);
    assert.equal(savesBox.querySelector(".b20-sheet-hints-row--saves"), savesHintsEl);
    assert.equal(stealthRow.querySelectorAll(".b20-sheet-hint-badge").length, 1);

    // Disabling Pass without Trace removes Stealth badge cleanly
    charSettings["effects-pass-without-trace"] = false;
    updateRollEffectsBar(char);
    assert.equal(stealthRow.querySelectorAll(".b20-sheet-hint-badge").length, 0);
});

test("side-panel .b20-effects-sidebar-preview renders below .ct-beyond20-roll and updates live", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const updateRollEffectsBar = env.get("updateRollEffectsBar");

    const skillPane = dom.document.createElement("div");
    skillPane.setAttribute("class", "ct-skill-pane");
    const headerName = dom.document.createElement("span");
    headerName.setAttribute("class", "ct-skill-pane__header-name");
    headerName.textContent = "Stealth";
    const headerAb = dom.document.createElement("span");
    headerAb.setAttribute("class", "ct-skill-pane__header-ability");
    headerAb.textContent = "DEX";
    const rollBtn = dom.document.createElement("div");
    rollBtn.setAttribute("class", "ct-beyond20-roll");
    skillPane.append(headerName, headerAb, rollBtn);
    dom.body.append(skillPane);

    injectRollEffectsBar(char);
    assert.equal(skillPane.querySelector(".b20-effects-sidebar-preview"), null);

    // Enable Pass without Trace + Bardic Inspiration -> preview appears directly beneath .ct-beyond20-roll
    charSettings["effects-pass-without-trace"] = true;
    charSettings["effects-bardic-inspiration"] = true;
    charSettings["effects-bardic-inspiration-die"] = "1d8";
    updateRollEffectsBar(char);

    const previewEl = skillPane.querySelector(".b20-effects-sidebar-preview");
    assert.ok(previewEl);
    assert.equal(skillPane.childNodes[skillPane.childNodes.indexOf(rollBtn) + 1], previewEl);
    assert.equal(previewEl.textContent, "Applies: +10 PWT | After roll: ?1d8 Bardic");

    // Live update when Bless (save/atk only -> no change) vs Guidance (check -> updates preview!) toggles
    charSettings["effects-guidance"] = true;
    updateRollEffectsBar(char);
    assert.equal(previewEl.textContent, "Applies: +10 PWT | Ask before: ?1d4 Guidance | After roll: ?1d8 Bardic");

    // Turning all matching effects off removes preview bar
    charSettings["effects-pass-without-trace"] = false;
    charSettings["effects-bardic-inspiration"] = false;
    charSettings["effects-guidance"] = false;
    updateRollEffectsBar(char);
    assert.equal(skillPane.querySelector(".b20-effects-sidebar-preview"), null);
});

test("native Conditions drawer injects into .ct-condition-manage-pane, toggles settings, and is idempotent", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const injectConditionsDrawerEffects = env.get("injectConditionsDrawerEffects");

    injectRollEffectsBar(char);

    const pane = dom.document.createElement("div");
    pane.setAttribute("class", "ct-condition-manage-pane");
    dom.body.append(pane);

    // Without pins/party classes, shows Core 5 quick toggles + Auto-apply Conditions toggle
    injectConditionsDrawerEffects(char, pane);
    const drawer = pane.querySelector(".b20-effects-conditions-drawer");
    assert.ok(drawer);
    assert.ok(drawer.textContent.includes("Beyond 20 Roll Effects"));

    const autoToggle = drawer.querySelector(".b20-effects-drawer-auto-toggle");
    assert.equal(autoToggle.checked, false);
    autoToggle.click();
    assert.equal(charSettings["effects-auto-conditions"], true);

    const quickBtns = drawer.querySelectorAll(".b20-effects-drawer-toggle");
    assert.equal(quickBtns.length, 5);
    assert.ok(quickBtns.some(b => b.getAttribute("data-setting-key") === "effects-bless"));
    assert.ok(quickBtns.some(b => b.getAttribute("data-setting-key") === "effects-help"));

    // Toggling Bless in drawer updates charSettings AND syncs in-sheet strip
    drawer.querySelector('[data-setting-key="effects-bless"]').click();
    assert.equal(charSettings["effects-bless"], true);
    assert.equal(dom.body.querySelector(".b20-effects-count").textContent, "1");
    assert.equal(drawer.querySelector('[data-setting-key="effects-bless"]').getAttribute("aria-pressed"), "true");

    // Idempotent under repeated MutationObserver calls: zero DOM rebuild when unchanged
    const origBtn = drawer.querySelector('[data-setting-key="effects-bless"]');
    injectConditionsDrawerEffects(char, pane);
    assert.equal(pane.querySelectorAll(".b20-effects-conditions-drawer").length, 1);
    assert.equal(drawer.querySelector('[data-setting-key="effects-bless"]'), origBtn);

    // When Party & Pinned has built-in effects, drawer shows those promoted effects
    charSettings["effects-pinned"] = ["effects-dodge", "effects-pass-without-trace"];
    env.get("updateRollEffectsBar")(char);
    const promotedBtns = drawer.querySelectorAll(".b20-effects-drawer-toggle");
    assert.deepEqual(
        promotedBtns.map(b => b.getAttribute("data-setting-key")),
        ["effects-dodge", "effects-pass-without-trace"]
    );

    // Clicking "All Effects..." opens full popover anchored cleanly to the drawer button
    const allBtn = drawer.querySelector(".b20-effects-drawer-all-btn");
    allBtn.getBoundingClientRect = () => ({ left: 680, top: 180, right: 780, bottom: 208, width: 100, height: 28 });
    const headerTrigger = dom.body.querySelector(".b20-effects-trigger");
    headerTrigger.getBoundingClientRect = () => ({ left: 100, top: -450, right: 180, bottom: -420, width: 80, height: 30 });
    allBtn.click();
    const popover = dom.body.querySelector(".b20-effects-popover");
    assert.equal(popover.style.display, "flex");
    assert.equal(popover.style.top, "214px");
    assert.equal(popover.style.bottom, "auto");
});

test("_positionEffectsPopover keeps scrolled-off anchors inside viewport and preserves drawer anchor on updates", () => {
    const { env, dom, char } = createUiEnv();
    env.get("injectRollEffectsBar")(char);
    const popover = dom.body.querySelector(".b20-effects-popover");
    const trigger = dom.body.querySelector(".b20-effects-trigger");

    // Simulate scrolled-down header trigger (rect.bottom = -420) opened via Alt+E
    trigger.getBoundingClientRect = () => ({ left: 120, top: -450, right: 200, bottom: -420, width: 80, height: 30 });
    dom.document.dispatchEvent({ type: "keydown", key: "e", code: "KeyE", altKey: true, target: dom.body });
    assert.equal(popover.style.display, "flex");
    const topPx = parseInt(popover.style.top, 10);
    assert.ok(topPx >= 8, `expected top >= 8 when trigger is off-screen, got ${popover.style.top}`);
    assert.equal(popover.style.top, "12px");
    assert.equal(popover.style.bottom, "auto");

    // Partially scrolled-off top edge clamps top >= 8
    const _positionEffectsPopover = env.get("_positionEffectsPopover");
    _positionEffectsPopover({ getBoundingClientRect: () => ({ left: 120, top: -25, right: 200, bottom: 1 }) }, popover);
    assert.equal(popover.style.top, "8px");

    // Off-bottom trigger falls back cleanly to top: 12px
    _positionEffectsPopover({ getBoundingClientRect: () => ({ left: 120, top: 920, right: 200, bottom: 950 }) }, popover);
    assert.equal(popover.style.top, "12px");
});

test("_updateSidebarPreview deduplicates multi-class panes (0 infinite loop writes) and b20-item-pane ignores healing/save items while previewing weapons", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    charSettings["effects-bless"] = true;
    charSettings["effects-enlarge"] = true;
    charSettings["effects-crusaders-mantle"] = true;
    env.get("injectRollEffectsBar")(char);

    // Dual-class pane (b20-ability-pane + b20-ability-saving-throws-pane) must be processed once & stay idempotent
    const dualPane = dom.document.createElement("div");
    dualPane.setAttribute("class", "b20-ability-pane b20-ability-saving-throws-pane");
    const heading = dom.document.createElement("div");
    heading.setAttribute("class", "ct-sidebar__heading");
    heading.textContent = "Strength";
    const rollBtn = dom.document.createElement("div");
    rollBtn.setAttribute("class", "ct-beyond20-roll");
    dualPane.append(heading, rollBtn);
    dom.body.append(dualPane);

    let afterCalls = 0;
    const origAfter = rollBtn.after.bind(rollBtn);
    rollBtn.after = (...args) => { afterCalls++; return origAfter(...args); };

    const updateSheetRollEffectHints = env.get("updateSheetRollEffectHints");
    updateSheetRollEffectHints(char);
    assert.equal(afterCalls, 1);
    const previewEl = dualPane.querySelector(".b20-effects-sidebar-preview");
    assert.ok(previewEl);
    let textWrites = 0;
    const origDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(previewEl), "textContent");
    Object.defineProperty(previewEl, "textContent", {
        get() { return origDesc.get.call(this); },
        set(v) { textWrites++; return origDesc.set.call(this, v); },
        configurable: true
    });
    updateSheetRollEffectHints(char);
    updateSheetRollEffectHints(char);
    assert.equal(afterCalls, 1, "must not remove and re-insert preview on repeated passes");
    assert.equal(textWrites, 0, "must perform zero textContent writes on steady-state passes");

    const buildItemPane = (itemName, propPairs) => {
        const pane = dom.document.createElement("div");
        pane.setAttribute("class", "b20-item-pane");
        const h = dom.document.createElement("div");
        h.setAttribute("class", "ct-sidebar__heading");
        const n = dom.document.createElement("span");
        n.setAttribute("class", "ct-item-name");
        n.textContent = itemName;
        h.append(n);
        const btn = dom.document.createElement("div");
        btn.setAttribute("class", "ct-beyond20-roll");
        pane.append(h, btn);
        const list = dom.document.createElement("div");
        list.setAttribute("role", "list");
        for (const [k, v] of propPairs) {
            const prop = dom.document.createElement("div");
            prop.setAttribute("class", "ct-property-list__property");
            const lbl = dom.document.createElement("div");
            lbl.setAttribute("class", "ct-property-list__property-label");
            lbl.textContent = `${k}:`;
            const val = dom.document.createElement("div");
            val.setAttribute("class", "ct-property-list__property-content");
            val.textContent = v;
            prop.append(lbl, val);
            list.append(prop);
        }
        pane.append(list);
        return pane;
    };

    // Potion of Healing -> NO Bless, Enlarge, or Crusader's Mantle preview
    const potionPane = buildItemPane("Potion of Healing", [["Damage", "2d4 + 2"], ["Damage Type", "Healing"]]);
    // Save-only wand -> NO Bless, Enlarge, or Crusader's Mantle preview
    const wandPane = buildItemPane("Wand of Fireballs", [["Damage", "8d6"], ["Damage Type", "Fire"], ["Attack/Save", "DEX 15"], ["Range", "150 ft."]]);
    // Real melee weapon -> previews Bless + Enlarge dmg + Mantle dmg
    const swordPane = buildItemPane("Longsword", [["Damage", "1d8 + 4"], ["Damage Type", "Slashing"], ["Reach", "5 ft."]]);
    // Cached toHit melee item -> previews Bless + Enlarge dmg + Mantle dmg
    char._getToHitCache = (name) => (name === "Battleaxe" ? "+7" : null);
    const axePane = buildItemPane("Battleaxe", [["Damage", "1d8 + 4"], ["Damage Type", "Slashing"]]);

    dom.body.append(potionPane, wandPane, swordPane, axePane);
    updateSheetRollEffectHints(char);

    assert.equal(potionPane.querySelector(".b20-effects-sidebar-preview")?.textContent || null, null);
    assert.equal(wandPane.querySelector(".b20-effects-sidebar-preview")?.textContent || null, null);
    assert.equal(
        swordPane.querySelector(".b20-effects-sidebar-preview").textContent,
        "Applies: +1d4 Bless, +1d4 Enlarge dmg, +1d4 Mantle dmg"
    );
    assert.equal(
        axePane.querySelector(".b20-effects-sidebar-preview").textContent,
        "Applies: +1d4 Bless, +1d4 Enlarge dmg, +1d4 Mantle dmg"
    );
});

test("character.js markPane strips stale SPECIAL_PANES classes and activateQuickRolls filters save/healing spells/actions & honors custom skill stat", () => {
    const dom = createFakeDom();
    dom.document.head = { appendChild: () => {} };
    function wrap(nodes) {
        const arr = Array.isArray(nodes) ? nodes : (nodes ? [nodes] : []);
        const api = {
            length: arr.length,
            toArray: () => arr.slice(),
            eq: (i) => wrap(arr[i]),
            first: () => wrap(arr[0]),
            parent: () => wrap(arr[0]?.parentNode ? [arr[0].parentNode] : []),
            closest: (sel) => wrap(arr[0]?.closest?.(sel) ? [arr[0].closest(sel)] : []),
            find: (sel) => {
                const found = [];
                for (const n of arr) {
                    if (n && typeof n.querySelectorAll === "function") {
                        found.push(...n.querySelectorAll(sel));
                    }
                }
                return wrap(found);
            },
            each: (fn) => { arr.forEach((el, i) => fn(i, el)); return api; },
            on: (type, cb) => {
                for (const n of arr) n.addEventListener(type, (ev) => cb({ ...ev, currentTarget: n }));
                return api;
            },
            off: (type) => {
                for (const n of arr) {
                    if (n && n.listeners) n.listeners[type] = [];
                }
                return api;
            },
            trigger: (type) => {
                for (const n of arr) n.dispatchEvent({ type });
                return api;
            },
            css: (obj) => {
                if (typeof obj === "string") return arr[0]?.style?.[obj] || "";
                for (const n of arr) {
                    if (n && n.style && typeof obj === "object") Object.assign(n.style, obj);
                }
                return api;
            },
            show: () => {
                for (const n of arr) { if (n && n.style) n.style.display = "block"; }
                return api;
            },
            hide: () => {
                for (const n of arr) { if (n && n.style) n.style.display = "none"; }
                return api;
            },
            remove: () => { for (const n of arr) n.remove(); return api; },
            replaceWith: () => api,
            text: () => arr.map(n => n.textContent).join(""),
            html: () => "",
            attr: (k) => arr[0]?.getAttribute?.(k),
            hasClass: (c) => Boolean(arr[0]?.classList?.contains(c)),
            addClass: (c) => {
                for (const n of arr) c.split(/\s+/).filter(Boolean).forEach(cls => n.classList.add(cls));
                return api;
            },
            removeClass: (c) => {
                for (const n of arr) c.split(/\s+/).filter(Boolean).forEach(cls => n.classList.remove(cls));
                return api;
            },
            offset: () => ({ left: 200, top: 200 }),
            outerWidth: () => 42,
            outerHeight: () => 42,
            after: (node) => {
                const target = node && node[0] ? node[0] : node;
                if (arr[0] && target) arr[0].after(target);
                return api;
            },
            append: (...children) => {
                for (const n of arr) {
                    for (const ch of children) {
                        n.append(ch && ch[0] ? ch[0] : ch);
                    }
                }
                return api;
            }
        };
        return arr.reduce((acc, el, i) => { acc[i] = el; return acc; }, api);
    }
    const $ = (sel) => {
        if (typeof sel !== "string") return wrap(sel);
        return wrap(dom.body.querySelectorAll(sel));
    };

    const keyModifiers = {};
    const env = loadScripts(
        [
            "src/common/constants.js",
            "src/common/utils.js",
            ...effectScripts,
            "src/common/settings.js",
            "src/dndbeyond/base/base.js",
            "src/dndbeyond/base/character.js",
            "src/dndbeyond/base/utils.js",
            "src/dndbeyond/base/roll-effects-ui.js",
            "src/dndbeyond/content-scripts/character.js"
        ],
        {
            window: {
                document: dom.document,
                innerWidth: 1024,
                innerHeight: 768,
                location: { href: "https://www.dndbeyond.com/characters/123" },
                addEventListener: () => {},
                MutationObserver: class { observe() {} disconnect() {} }
            },
            document: dom.document,
            CustomEvent: class { constructor(type, opts) { this.type = type; this.detail = opts?.detail; } },
            $,
            setTimeout,
            clearTimeout,
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            alertify: { set: () => {}, defaults: {}, dialog: () => {}, alert: () => {} },
            key_modifiers: keyModifiers,
            DigitalDiceManager: { updateNotifications: () => null, isEnabled: () => false },
            dndbeyondDiceRoller: { setSettings: () => {} },
            injectPageScript: () => {},
            addCustomEventListener: () => {},
            sendCustomEvent: () => {},
            getKeyBindings: () => ({}),
            updateHotkeysList: () => {},
            chrome: {
                runtime: {
                    id: "test-ext",
                    getURL: (p) => `chrome-extension://test/${p}`,
                    sendMessage: () => {},
                    onMessage: { addListener: () => {} }
                },
                storage: {
                    local: { get: (k, cb) => cb && cb(typeof k === "object" ? k : {}), set: (_d, cb) => cb && cb() },
                    sync: { get: (k, cb) => cb && cb(typeof k === "object" ? k : {}), set: (_d, cb) => cb && cb() }
                }
            }
        }
    );

    const char = env.get("character");
    char.updateInfo = () => {};
    char._settings = {
        "effects-bless": true,
        "effects-enlarge": true,
        "effects-crusaders-mantle": true
    };
    const settings = env.get("settings");
    settings["roll-effects-enabled"] = true;
    settings["quick-rolls"] = true;
    settings["auto-roll-damage"] = true;
    char.setGlobalSettings(settings);

    // 1. SPECIAL_PANES switching: b20-ability-pane -> b20-ability-saving-throws-pane strips stale class & is zero-mutation on steady state
    const portal = dom.document.createElement("div");
    portal.setAttribute("class", "ct-sidebar__portal");
    const container = dom.document.createElement("div");
    const header = dom.document.createElement("div");
    header.setAttribute("class", "ct-sidebar__header");
    header.textContent = "Strength";
    const iconSvg = dom.document.createElement("svg");
    iconSvg.setAttribute("class", "ddbc-ability-icon");
    container.append(header, iconSvg);
    portal.append(container);
    dom.body.append(portal);

    const documentModified = env.get("documentModified");
    documentModified([], { disconnect: () => {} });
    assert.equal(container.classList.contains("b20-ability-pane"), true);
    assert.equal(container.classList.contains("b20-ability-saving-throws-pane"), false);

    // Switch same sidebar container to Saving Throw
    const interactiveDiv = dom.document.createElement("div");
    interactiveDiv.setAttribute("class", "styles_interactive__abc");
    header.append(interactiveDiv);
    documentModified([], { disconnect: () => {} });
    assert.equal(container.classList.contains("b20-ability-pane"), false);
    assert.equal(container.classList.contains("b20-ability-saving-throws-pane"), true);

    // Steady-state call performs zero add/remove mutations on container.classList
    let classMutations = 0;
    const origAdd = container.classList.add.bind(container.classList);
    const origRemove = container.classList.remove.bind(container.classList);
    container.classList.add = (...args) => { classMutations++; return origAdd(...args); };
    container.classList.remove = (...args) => { classMutations++; return origRemove(...args); };
    documentModified([], { disconnect: () => {} });
    assert.equal(classMutations, 0);

    // 2. Quick-roll previews for spells, actions, and custom-stat skills
    const makeSpellRow = (spellName, toHit, dmg) => {
        const row = dom.document.createElement("div");
        row.setAttribute("class", "ct-spells-spell");
        const act = dom.document.createElement("div");
        act.setAttribute("class", "ct-spells-spell__action");
        const nameEl = dom.document.createElement("span");
        nameEl.setAttribute("class", "ct-spell-name");
        nameEl.textContent = spellName;
        row.append(act, nameEl);
        if (toHit !== null) {
            const th = dom.document.createElement("div");
            th.setAttribute("class", "ct-spells-spell__tohit");
            th.textContent = toHit;
            row.append(th);
        }
        if (dmg !== null) {
            const d = dom.document.createElement("div");
            d.setAttribute("class", "ct-spells-spell__damage");
            d.textContent = dmg;
            row.append(d);
        }
        return { row, trigger: act };
    };
    const fireball = makeSpellRow("Fireball", null, "8d6");
    const shield = makeSpellRow("Shield", null, null);
    const cureWounds = makeSpellRow("Cure Wounds", null, "1d8 + 3 Healing");
    const fireBolt = makeSpellRow("Fire Bolt", "+6", "1d10");

    const makeAttackRow = (atkName, toHit, dmg, range) => {
        const row = dom.document.createElement("div");
        row.setAttribute("class", "ddbc-combat-attack");
        const icon = dom.document.createElement("div");
        icon.setAttribute("class", "ddbc-combat-attack__icon");
        const nameWrap = dom.document.createElement("div");
        nameWrap.setAttribute("class", "ddbc-combat-attack__name");
        const label = dom.document.createElement("span");
        label.setAttribute("class", "ddbc-combat-attack__label");
        label.textContent = atkName;
        nameWrap.append(label);
        row.append(icon, nameWrap);
        if (toHit !== null) {
            const th = dom.document.createElement("div");
            th.setAttribute("class", "ddbc-combat-attack__tohit");
            th.textContent = toHit;
            row.append(th);
        }
        if (dmg !== null) {
            const d = dom.document.createElement("div");
            d.setAttribute("class", "ddbc-combat-attack__damage");
            const diceBtn = dom.document.createElement("span");
            diceBtn.setAttribute("class", "integrated-dice__container");
            diceBtn.textContent = dmg;
            d.append(diceBtn);
            row.append(d);
            return { row, trigger: icon, dmgTrigger: diceBtn };
        }
        if (range !== null) {
            const r = dom.document.createElement("div");
            r.setAttribute("class", "ddbc-combat-attack__range");
            r.textContent = range;
            row.append(r);
        }
        return { row, trigger: icon };
    };
    const breathWeapon = makeAttackRow("Breath Weapon", null, "2d6 Fire", null);
    const longsword = makeAttackRow("Longsword", "+7", "1d8 + 4", "5 ft.");

    // Custom STR Intimidation skill row
    const skillsBox = dom.document.createElement("div");
    skillsBox.setAttribute("class", "ct-skills");
    const skillsList = dom.document.createElement("div");
    skillsList.setAttribute("class", "ct-skills__list");
    const intimRow = dom.document.createElement("div");
    intimRow.setAttribute("class", "ct-skills__item");
    const intimStat = dom.document.createElement("div");
    intimStat.setAttribute("class", "ct-skills__col--stat");
    intimStat.textContent = "STR";
    const intimSkill = dom.document.createElement("div");
    intimSkill.setAttribute("class", "ct-skills__col--skill");
    intimSkill.textContent = "Intimidation";
    const intimMod = dom.document.createElement("div");
    intimMod.setAttribute("class", "ct-skills__col--modifier");
    intimMod.textContent = "+5";
    intimRow.append(intimStat, intimSkill, intimMod);
    skillsList.append(intimRow);
    skillsBox.append(skillsList);

    dom.body.append(
        fireball.row, shield.row, cureWounds.row, fireBolt.row,
        breathWeapon.row, longsword.row, skillsBox
    );

    env.get("activateQuickRolls")();
    const tooltip = env.get("getQuickRollTooltip")();
    const hintNode = tooltip.find(".beyond20-quick-roll-effects-hint")[0];

    // Save/utility/healing spells & save action produce NO false previews
    for (const el of [fireball.trigger, shield.trigger, cureWounds.trigger, breathWeapon.trigger]) {
        el.dispatchEvent({ type: "mouseenter" });
        assert.equal(hintNode.style.display, "none");
        assert.equal(hintNode.textContent, "");
    }

    // Spell attack (Fire Bolt) previews Bless ONLY (not Enlarge/Mantle)
    fireBolt.trigger.dispatchEvent({ type: "mouseenter" });
    assert.equal(hintNode.style.display, "block");
    assert.equal(hintNode.textContent, "+1d4 Bless");

    // Melee weapon (Longsword) previews Bless + Enlarge dmg + Mantle dmg on attack hover, and Enlarge + Mantle on damage hover
    longsword.trigger.dispatchEvent({ type: "mouseenter" });
    assert.equal(hintNode.textContent, "+1d4 Bless · +1d4 Enlarge dmg · +1d4 Mantle dmg");
    longsword.dmgTrigger.dispatchEvent({ type: "mouseenter" });
    assert.equal(hintNode.textContent, "+1d4 Enlarge dmg · +1d4 Mantle dmg");

    // Custom STR Intimidation previews Adv Enlarge (because .ct-skills__col--stat is STR)
    intimMod.dispatchEvent({ type: "mouseenter" });
    assert.equal(hintNode.style.display, "block");
    assert.equal(hintNode.textContent, "Adv Enlarge");

    // Held option-effects-guidance key_modifier previews on skill hover
    keyModifiers["option-effects-guidance"] = true;
    intimMod.dispatchEvent({ type: "mouseenter" });
    assert.ok(hintNode.textContent.includes("Guidance"));
});

test("live DDB placement: .ct-saving-throws-box__info, single attacks-row deduplication, .ct-sidebar__header preview, top Conditions drawer, and light/dark popover class", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const updateRollEffectsBar = env.get("updateRollEffectsBar");
    const updateSheetRollEffectHints = env.get("updateSheetRollEffectHints");
    const injectConditionsDrawerEffects = env.get("injectConditionsDrawerEffects");
    const _positionEffectsPopover = env.get("_positionEffectsPopover");

    // 1. Light/Dark popover class toggling & 420px width
    injectRollEffectsBar(char);
    const popover = dom.body.querySelector(".b20-effects-popover");
    const trigger = dom.body.querySelector(".b20-effects-trigger");
    // No .ct-character-sheet -> dark default (no --light class)
    trigger.click();
    assert.equal(popover.style.display, "flex");
    assert.equal(popover.classList.contains("b20-effects-popover--light"), false);
    assert.equal(popover.style.width, "420px");
    _positionEffectsPopover(trigger, popover);
    assert.equal(popover.style.width, "420px");

    // Light sheet (.ct-character-sheet without --dark-mode) -> adds --light class
    const sheet = dom.document.createElement("div");
    sheet.setAttribute("class", "ct-character-sheet");
    dom.body.append(sheet);
    env.get("_renderEffectsPopoverBody")(popover, char);
    assert.equal(popover.classList.contains("b20-effects-popover--light"), true);

    // Dark sheet (.ct-character-sheet--dark-mode) -> removes --light class
    sheet.classList.add("ct-character-sheet--dark-mode");
    env.get("_renderEffectsPopoverBody")(popover, char);
    assert.equal(popover.classList.contains("b20-effects-popover--light"), false);

    // 2. .ct-saving-throws-box__info placement (appended inside __info, not prepended at top of box)
    const savesBox = dom.document.createElement("div");
    savesBox.setAttribute("class", "ct-saving-throws-box");
    const savesSummary = dom.document.createElement("div");
    savesSummary.setAttribute("class", "ct-saving-throws-summary");
    const savesInfo = dom.document.createElement("div");
    savesInfo.setAttribute("class", "ct-saving-throws-box__info");
    const emptyMods = dom.document.createElement("div");
    emptyMods.setAttribute("class", "ct-saving-throws-box__modifiers ct-saving-throws-box__modifiers--empty");
    emptyMods.textContent = "Saving Throw Modifiers";
    savesInfo.append(emptyMods);
    savesBox.append(savesSummary, savesInfo);

    // 3. Attacks-row deduplication:
    // Case A: .ct-primary-box with .ct-actions__attacks-heading AND 4 .ddbc-combat-attack groups -> only 1 inline row in heading
    const primaryWithHeading = dom.document.createElement("div");
    primaryWithHeading.setAttribute("class", "ct-primary-box");
    const attacksHeading = dom.document.createElement("div");
    attacksHeading.setAttribute("class", "ct-actions__attacks-heading");
    attacksHeading.textContent = "ACTIONS • Attacks per Action: 1";
    primaryWithHeading.append(attacksHeading);
    for (let i = 0; i < 4; i++) {
        const group = dom.document.createElement("div");
        group.setAttribute("class", `attack-group-${i}`);
        const atk = dom.document.createElement("div");
        atk.setAttribute("class", "ddbc-combat-attack");
        group.append(atk);
        primaryWithHeading.append(group);
    }

    // Case B: .ct-primary-box WITHOUT heading or .ct-combat-attacks, containing 4 separate .ddbc-combat-attack parents -> only 1 row stamped
    const primaryFallback = dom.document.createElement("div");
    primaryFallback.setAttribute("class", "ct-primary-box");
    for (let i = 0; i < 4; i++) {
        const group = dom.document.createElement("div");
        group.setAttribute("class", `fallback-group-${i}`);
        const atk = dom.document.createElement("div");
        atk.setAttribute("class", "ddbc-combat-attack");
        group.append(atk);
        primaryFallback.append(group);
    }

    sheet.append(savesBox, primaryWithHeading, primaryFallback);

    charSettings["effects-bless"] = true;
    updateRollEffectsBar(char);

    // Verify saves hint is appended inside .ct-saving-throws-box__info (after emptyMods), NOT at top of savesBox
    assert.equal(savesBox.childNodes[0], savesSummary);
    assert.equal(savesInfo.childNodes.length, 2);
    assert.equal(savesInfo.childNodes[0], emptyMods);
    assert.ok(savesInfo.childNodes[1].classList.contains("b20-sheet-hints-row--saves"));
    assert.ok(savesInfo.childNodes[1].textContent.includes("+1d4 Bless"));

    // Verify primaryWithHeading has exactly ONE .b20-sheet-hints-row--attacks inside attacksHeading with --inline
    assert.equal(primaryWithHeading.querySelectorAll(".b20-sheet-hints-row--attacks").length, 1);
    const headingHints = attacksHeading.querySelector(".b20-sheet-hints-row--attacks");
    assert.ok(headingHints);
    assert.ok(headingHints.classList.contains("b20-sheet-hints-row--inline"));
    assert.ok(headingHints.textContent.includes("+1d4 Bless"));

    // Verify primaryFallback deduplicates 4 .ddbc-combat-attack parents down to 1
    assert.equal(primaryFallback.querySelectorAll(".b20-sheet-hints-row--attacks").length, 1);
    assert.ok(primaryFallback.querySelector(".fallback-group-0 .b20-sheet-hints-row--attacks"));

    // 4. .ct-sidebar__header after-header preview placement
    const skillPane = dom.document.createElement("div");
    skillPane.setAttribute("class", "ct-skill-pane");
    const sidebarHeader = dom.document.createElement("div");
    sidebarHeader.setAttribute("class", "ct-sidebar__header");
    const headerName = dom.document.createElement("span");
    headerName.setAttribute("class", "ct-skill-pane__header-name");
    headerName.textContent = "Stealth";
    const headerAb = dom.document.createElement("span");
    headerAb.setAttribute("class", "ct-skill-pane__header-ability");
    headerAb.textContent = "DEX";
    const rollBtn = dom.document.createElement("div");
    rollBtn.setAttribute("class", "ct-beyond20-roll");
    sidebarHeader.append(headerName, headerAb, rollBtn);
    const paneBody = dom.document.createElement("div");
    paneBody.setAttribute("class", "ct-skill-pane__body");
    skillPane.append(sidebarHeader, paneBody);
    dom.body.append(skillPane);

    charSettings["effects-pass-without-trace"] = true;
    updateSheetRollEffectHints(char);
    const previewEl = skillPane.querySelector(".b20-effects-sidebar-preview");
    assert.ok(previewEl);
    assert.equal(skillPane.childNodes[1], previewEl, "preview must be inserted directly after .ct-sidebar__header");
    assert.equal(sidebarHeader.querySelector(".b20-effects-sidebar-preview"), null);

    // 5. Top-of-drawer Conditions placement (both with direct .ct-sidebar__header and without)
    const condPaneWithHeader = dom.document.createElement("div");
    condPaneWithHeader.setAttribute("class", "ct-condition-manage-pane");
    const condHeader = dom.document.createElement("div");
    condHeader.setAttribute("class", "ct-sidebar__header");
    const condList = dom.document.createElement("div");
    condList.setAttribute("class", "ct-condition-manage-pane__conditions");
    condPaneWithHeader.append(condHeader, condList);
    dom.body.append(condPaneWithHeader);

    injectConditionsDrawerEffects(char, condPaneWithHeader);
    assert.ok(
        condPaneWithHeader.childNodes[1].classList.contains("b20-effects-conditions-drawer"),
        "drawer must sit immediately after direct .ct-sidebar__header above native conditions"
    );

    const condPanePlain = dom.document.createElement("div");
    condPanePlain.setAttribute("class", "ct-condition-manage-pane");
    const condListPlain = dom.document.createElement("div");
    condListPlain.setAttribute("class", "ct-condition-manage-pane__conditions");
    condPanePlain.append(condListPlain);
    injectConditionsDrawerEffects(char, condPanePlain);
    assert.ok(
        condPanePlain.childNodes[0].classList.contains("b20-effects-conditions-drawer"),
        "drawer must prepend at top when no direct .ct-sidebar__header exists"
    );
});

test("reuses DDB native button classes, renders inline SVG icons without emoji, and upholds CSS design tokens", () => {
    for (const type of ["desktop", "tablet", "mobile"]) {
        const { env, dom, char, charSettings } = createUiEnv();
        dom.header.setAttribute("class", `ct-character-header-${type}`);
        dom.gap.setAttribute("class", `ct-character-header-${type}__group ct-character-header-${type}__group--gap`);
        dom.hotkeys.setAttribute("class", `ct-character-header-${type}__group ct-character-header-${type}__group--beyond20-hotkeys`);
        dom.anchor.setAttribute("class", `ct-character-header-${type}__group ct-character-header-${type}__group--beyond20`);

        charSettings["effects-bardic-inspiration"] = true;
        env.get("injectRollEffectsBar")(char);

        const trigger = dom.body.querySelector(".b20-effects-trigger");
        assert.ok(trigger.classList.contains(`ct-character-header-${type}__button`));
        const triggerLabel = trigger.querySelector(".b20-effects-trigger-label");
        assert.ok(triggerLabel.classList.contains(`ct-character-header-${type}__button-label`));
        assert.equal(triggerLabel.textContent, "Effects");

        const stripAdd = dom.body.querySelector(".b20-effects-strip-add");
        for (const cls of ["ct-theme-button", "ct-theme-button--outline", "ct-theme-button--interactive", "ct-button", "character-button", "b20-effects-btn-compact"]) {
            assert.ok(stripAdd.classList.contains(cls), `strip add button must carry ${cls}`);
        }

        const condPane = dom.document.createElement("div");
        condPane.setAttribute("class", "ct-condition-manage-pane");
        dom.body.append(condPane);
        env.get("injectConditionsDrawerEffects")(char, condPane);
        const allBtn = condPane.querySelector(".b20-effects-drawer-all-btn");
        for (const cls of ["ct-theme-button", "ct-theme-button--outline", "ct-theme-button--interactive", "ct-button", "character-button", "b20-effects-btn-compact"]) {
            assert.ok(allBtn.classList.contains(cls), `drawer All Effects button must carry ${cls}`);
        }

        // Inline SVG icons replace emoji UI glyphs while preserving accessibility attributes
        const chipRoll = dom.body.querySelector(".b20-effects-chip-roll");
        const chipRollSvg = chipRoll.querySelector("svg.b20-effects-icon");
        assert.ok(chipRollSvg, "chip quick-roll button must render inline SVG icon");
        assert.equal(chipRollSvg.getAttribute("aria-hidden"), "true");
        assert.equal(chipRollSvg.getAttribute("stroke"), "currentColor");
        assert.equal(chipRollSvg.getAttribute("stroke-width"), "1.75");
        assert.equal(chipRoll.getAttribute("aria-label"), "Roll Bardic Inspiration");

        trigger.click();
        const popover = dom.body.querySelector(".b20-effects-popover");
        const lockBtn = popover.querySelector(".b20-effects-lock-btn");
        assert.ok(lockBtn.querySelector("svg.b20-effects-icon--unlock"));
        assert.equal(lockBtn.getAttribute("aria-pressed"), "false");
        assert.ok(lockBtn.getAttribute("aria-label"));
        lockBtn.click();
        const lockedBtn = popover.querySelector(".b20-effects-lock-btn");
        assert.ok(lockedBtn.querySelector("svg.b20-effects-icon--lock"));
        assert.equal(lockedBtn.getAttribute("aria-pressed"), "true");

        const pinBtn = popover.querySelector('[data-pin-id="effects-bless"]');
        assert.ok(pinBtn.querySelector("svg.b20-effects-icon--star"));
        pinBtn.click();
        assert.ok(popover.querySelector('[data-pin-id="effects-bless"] svg.b20-effects-icon--star-filled'));

        const miniRoll = popover.querySelector(".b20-effects-mini-btn");
        assert.ok(miniRoll.querySelector("svg.b20-effects-icon--dice"));
        assert.equal(miniRoll.textContent, "Roll");
        for (const glyph of ["🎲", "🔒", "🔓", "☆", "★"]) {
            assert.equal(popover.textContent.includes(glyph), false, `popover must not contain Unicode icon ${glyph}`);
            assert.equal(dom.body.querySelector(".b20-effects-sheet-strip").textContent.includes(glyph), false);
        }
    }

    const fs = require("node:fs");
    const path = require("node:path");
    const cssText = fs.readFileSync(path.join(__dirname, "..", "src", "extension", "beyond20.css"), "utf8");
    const hintCss = cssText.match(/\.beyond20-quick-roll-effects-hint\s*\{([^}]+)\}/)[1];
    assert.match(hintCss, /background:\s*rgba\(20,\s*22,\s*28,\s*0\.96\)/);
    assert.equal(/--theme-background-solid/.test(hintCss), false);
    const triggerCss = cssText.match(/\.b20-effects-trigger\s*\{([^}]+)\}/)[1];
    assert.equal(/(?:^|[;\s])(height|padding|font-family|font-size):/.test(triggerCss), false);
    assert.match(triggerCss, /color:\s*inherit/);
    assert.match(triggerCss, /min-height:\s*31px/);
    assert.match(triggerCss, /box-sizing:\s*border-box/);
    const compactCss = cssText.match(/\.b20-effects-btn-compact\s*\{([^}]+)\}/)[1];
    assert.match(compactCss, /min-height:\s*0/);
    assert.match(compactCss, /height:\s*auto/);
    assert.equal(/border-left:\s*3px/.test(cssText), false);
    assert.match(cssText, /\.ct-character-sheet--dark-mode,\s*\.ct-sidebar--is-dark-mode/);
    assert.match(cssText, /--b20-fx-accent-text:\s*color-mix\(in srgb,\s*var\(--theme-color,\s*#66c3cc\)\s*65%,\s*#ffffff\)/);
    assert.match(cssText, /\.ct-quick-info__ability,\s*\.ct-main-tablet__ability,\s*\.ct-main-mobile__ability\s*\{\s*position:\s*relative;/);
});

test("updateRollEffectsBar forwards --theme-color and syncs theme live before signature early-return, and _updateSidebarPreview cleans up stale previews on pane switch to b20-feat-pane", () => {
    const dom = createFakeDom();
    const sheet = dom.document.createElement("div");
    sheet.setAttribute("class", "ct-character-sheet");
    dom.body.append(sheet);

    let computedThemeColor = "#c53131";
    const charSettings = {
        "effects-bless": true,
        "effects-manual-conditions": [],
        "effects-custom": []
    };
    const char = {
        _id: "999",
        _settings: charSettings,
        _conditions: [],
        _exhaustion: 0,
        type: () => "Character",
        getGlobalSetting: (key, fallback) => key === "roll-effects-enabled" ? true : fallback,
        getSetting: (k, d) => charSettings[k] !== undefined ? charSettings[k] : d,
        mergeCharacterSettings: (patch, cb) => {
            Object.assign(charSettings, patch);
            if (cb) cb(charSettings);
        },
        getDict: () => ({ name: "Lyra", type: "Character", conditions: [], exhaustion: 0, settings: { ...charSettings } })
    };

    const wrap = (nodes) => {
        const arr = Array.isArray(nodes) ? nodes : (nodes ? [nodes] : []);
        const api = {
            length: arr.length,
            eq: (i) => wrap(arr[i]),
            find: (sel) => {
                const found = [];
                for (const n of arr) {
                    if (n && typeof n.querySelectorAll === "function") found.push(...n.querySelectorAll(sel));
                }
                return wrap(found);
            },
            on: (type, cb) => {
                for (const n of arr) n.addEventListener(type, (ev) => cb({ ...ev, currentTarget: n }));
                return api;
            },
            off: (type) => {
                for (const n of arr) { if (n && n.listeners) n.listeners[type] = []; }
                return api;
            },
            css: (obj) => {
                for (const n of arr) { if (n && n.style && typeof obj === "object") Object.assign(n.style, obj); }
                return api;
            },
            show: () => {
                for (const n of arr) { if (n && n.style) n.style.display = "block"; }
                return api;
            },
            hide: () => {
                for (const n of arr) { if (n && n.style) n.style.display = "none"; }
                return api;
            },
            after: (n) => {
                const target = n && n[0] ? n[0] : n;
                if (arr[0] && target) arr[0].after(target);
                return api;
            },
            append: (...children) => {
                for (const n of arr) {
                    for (const ch of children) n.append(ch && ch[0] ? ch[0] : ch);
                }
                return api;
            },
            removeClass: () => api,
            addClass: () => api,
            offset: () => ({ left: 200, top: 200 }),
            outerWidth: () => 42,
            outerHeight: () => 42
        };
        return arr.reduce((acc, el, i) => { acc[i] = el; return acc; }, api);
    };
    const $ = (sel) => typeof sel !== "string" ? wrap(sel) : wrap(dom.body.querySelectorAll(sel));

    const env = loadScripts(
        [
            "src/common/constants.js",
            "src/common/utils.js",
            ...effectScripts,
            "src/common/settings.js",
            "src/dndbeyond/base/utils.js",
            "src/common/roll-effects-toast.js",
            "src/dndbeyond/base/roll-effects-ui.js"
        ],
        {
            window: {
                location: { href: "https://www.dndbeyond.com/characters/999" },
                innerWidth: 1280,
                innerHeight: 800,
                getComputedStyle: (el) => ({
                    getPropertyValue: (prop) => (el === sheet && prop === "--theme-color" ? computedThemeColor : "")
                })
            },
            document: dom.document,
            $,
            setTimeout,
            clearTimeout,
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            key_modifiers: {},
            chrome: {
                runtime: { getURL: (p) => `chrome-extension://test/${p}`, sendMessage: () => {} },
                storage: { local: { get: () => {}, set: () => {} }, sync: { get: () => {} } }
            },
            DigitalDiceManager: { isEnabled: () => false },
            dndbeyondDiceRoller: { queryWhisper: async () => 0, queryAdvantage: async () => 0, handleRollRequest: () => {} },
            addEffect: () => {},
            sendRollWithCharacter: () => {},
            character: char
        }
    );

    const injectRollEffectsBar = env.get("injectRollEffectsBar");
    const updateRollEffectsBar = env.get("updateRollEffectsBar");
    const updateSheetRollEffectHints = env.get("updateSheetRollEffectHints");

    // Track setProperty calls on popover.style
    injectRollEffectsBar(char);
    const popover = dom.body.querySelector(".b20-effects-popover");
    const styleProps = {};
    popover.style.setProperty = (k, v) => { styleProps[k] = v; popover.style[k] = v; };
    popover.style.removeProperty = (k) => { delete styleProps[k]; delete popover.style[k]; };

    // Initial light theme forwards #c53131 and adds --light class
    updateRollEffectsBar(char);
    assert.equal(popover.classList.contains("b20-effects-popover--light"), true);
    assert.equal(styleProps["--theme-color"], "#c53131");

    // Live toggle to dark mode + new --theme-color with NO character setting change (same signature!)
    sheet.classList.add("ct-character-sheet--dark-mode");
    computedThemeColor = "#66c3cc";
    updateRollEffectsBar(char);
    assert.equal(popover.classList.contains("b20-effects-popover--light"), false);
    assert.equal(styleProps["--theme-color"], "#66c3cc");

    // Quick-roll tooltip also forwards computed --theme-color from .ct-character-sheet
    const tooltip = env.get("getQuickRollTooltip")();
    assert.equal(tooltip[0].style["--theme-color"], "#66c3cc");

    // Stale sidebar preview cleanup: switching sidebar.parent() from b20-ability-saving-throws-pane to b20-feat-pane removes old preview
    const sidebar = dom.document.createElement("div");
    sidebar.setAttribute("class", "b20-ability-saving-throws-pane");
    const heading = dom.document.createElement("div");
    heading.setAttribute("class", "ct-sidebar__heading");
    heading.textContent = "Dexterity Saving Throw";
    const rollBtn = dom.document.createElement("div");
    rollBtn.setAttribute("class", "ct-beyond20-roll");
    sidebar.append(heading, rollBtn);
    sheet.append(sidebar);

    updateSheetRollEffectHints(char);
    assert.equal(sidebar.querySelectorAll(".b20-effects-sidebar-preview").length, 1);

    // Switch sidebar pane class to b20-feat-pane (non-roll-preview pane)
    sidebar.classList.remove("b20-ability-saving-throws-pane");
    sidebar.classList.add("b20-feat-pane");
    updateSheetRollEffectHints(char);
    assert.equal(dom.body.querySelectorAll(".b20-effects-sidebar-preview").length, 0);
});

test("sheet modifiers stay separate from roll inputs across stacking, rerenders and clearing", () => {
    const { env, dom, char, charSettings } = createUiEnv();
    const update = () => env.get("updateSheetRollEffectHints")(char);
    const add = (parent, cls, text = "") => {
        const el = dom.document.createElement("div");
        el.setAttribute("class", cls);
        el.textContent = text;
        parent.append(el);
        return el;
    };
    const row = add(dom.body, "ct-saving-throws-summary__ability");
    add(row, "ct-saving-throws-summary__ability-name", "DEX");
    const save = add(row, "ct-saving-throws-summary__ability-modifier", "+1");
    save.setAttribute("title", "Dexterity");
    Object.assign(charSettings, {
        "effects-bless": true, "effects-cover": "half", "effects-dodge": true,
        "effects-aura-of-protection": true, "effects-aura-of-protection-bonus": "+3"
    });
    update();
    update();
    assert.equal(save.textContent, "+1");
    assert.equal(save.getAttribute("data-b20-value"), "+6");
    assert.equal(save.getAttribute("data-b20-extra"), "+1d4 ADV");
    assert.match(save.getAttribute("title"), /Base \+1.*Aura.*Cover.*Effective \+6/);
    const inject = env.get("injectRollEffectsBar");
    inject(char);
    const enabledSettings = char.getGlobalSetting;
    char.getGlobalSetting = (key, fallback) => fallback;
    inject(char);
    update();
    assert.equal(dom.body.querySelector(".b20-effects-bar"), null);
    assert.equal(save.getAttribute("data-b20-value") ?? null, null);
    assert.equal(save.getAttribute("data-b20-extra") ?? null, null);
    assert.equal(save.getAttribute("title"), "Dexterity");
    char.getGlobalSetting = enabledSettings;
    inject(char);
    update();
    assert.equal(dom.body.querySelectorAll(".b20-effects-bar").length, 1);
    assert.equal(save.getAttribute("data-b20-value"), "+6");
    save.textContent = "+6";
    update();
    assert.equal(save.getAttribute("data-b20-value"), "+11");
    char._settings = { "effects-resistance": true };
    update();
    assert.equal(save.getAttribute("data-b20-value") ?? null, null);
    assert.equal(save.getAttribute("data-b20-extra"), "+1d4?");
    char._settings = {};
    update();
    assert.equal(save.getAttribute("data-b20-extra") ?? null, null);
    assert.equal(save.getAttribute("title"), "Dexterity");
});

test("mixed attack and damage terms preserve dice and only combine guaranteed modifiers", () => {
    const { env, dom, charSettings } = createUiEnv();
    const display = env.get("_showSheetModifier");
    charSettings["effects-custom"] = [
        { id: "a", name: "Weapon", enabled: true, scopes: ["attack", "damage"], bonus: "+1d4-3" }
    ];
    for (const [ctx, base, expected] of [
        [{ rollAttack: true }, "+2", "-1"],
        [{ rollAttack: false, rollDamage: true }, "1d8+3", "1d8"],
        [{ rollAttack: false, rollDamage: true }, "4", "1"]
    ]) {
        const el = dom.document.createElement("button");
        el.textContent = base;
        display(el, { type: "attack", ...ctx }, charSettings, {}, "test");
        assert.equal(el.getAttribute("data-b20-value"), expected);
        assert.equal(el.getAttribute("data-b20-tone"), "debuff");
        assert.equal(el.getAttribute("data-b20-extra"), "+1d4");
        assert.equal(el.textContent, base);
    }
});

test("opposing advantage sources leave no advantage badge on an attack", () => {
    const { env, dom } = createUiEnv();
    const attack = dom.document.createElement("button");
    attack.textContent = "+5";
    env.get("_showSheetModifier")(attack, { type: "attack", rollAttack: true }, {
        "effects-help": true, "effects-vicious-mockery": true, "effects-bless": true, "effects-remind-mode": "auto"
    }, {}, "test");
    assert.equal(attack.getAttribute("data-b20-extra"), "+1d4");
    assert.equal(attack.textContent, "+5");
});

test("Bardic quick roll reserves the die until success and releases it on failure", async () => {
    const { env, char, charSettings } = createUiEnv();
    charSettings["effects-bardic-inspiration"] = true;
    char.getGlobalSetting = (key, fallback) => ["roll-effects-enabled", "use-digital-dice"].includes(key) || fallback;
    env.context.DigitalDiceManager.isEnabled = () => true;
    let fail, count = 0;
    env.context.dndbeyondDiceRoller.handleRollRequest = () => {
        count++;
        return new Promise((resolve, reject) => { fail = reject; });
    };
    const quickRoll = env.get("_triggerBardicQuickRoll");
    const first = quickRoll(char);
    await quickRoll(char);
    assert.equal(count, 1);
    assert.equal(charSettings["effects-bardic-inspiration"], true);
    fail(Error("digital dice failed"));
    await assert.rejects(first, /digital dice failed/);
    assert.equal(charSettings["effects-bardic-inspiration"], true);
    env.context.dndbeyondDiceRoller.handleRollRequest = async () => {};
    await quickRoll(char);
    assert.equal(charSettings["effects-bardic-inspiration"], false);
});
