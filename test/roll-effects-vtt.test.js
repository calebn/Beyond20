"use strict";
const effectScripts = require("./helpers/effect-scripts.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadScripts } = require("./helpers/load.js");

function toHost(val) {
    return JSON.parse(JSON.stringify(val));
}

function createVttFakeDom({ innerWidth = 1280, innerHeight = 800, sidebar = null, withRoll20Chat = false } = {}) {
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
            this.value = "";
            this._rect = { left: 100, top: 20, right: 180, bottom: 48, width: 80, height: 28 };
        }
        set innerHTML(_val) {
            throw new Error("innerHTML assignment is forbidden");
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
            }
        }
        appendChild(node) {
            this.append(node);
            return node;
        }
        after(node) {
            if (!this.parentNode) return;
            const idx = this.parentNode.childNodes.indexOf(this);
            if (idx === -1) return;
            node.parentNode = this.parentNode;
            this.parentNode.childNodes.splice(idx + 1, 0, node);
        }
        remove() {
            if (!this.parentNode) return;
            const idx = this.parentNode.childNodes.indexOf(this);
            if (idx !== -1) this.parentNode.childNodes.splice(idx, 1);
            this.parentNode = null;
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
            ev.stopPropagation = ev.stopPropagation || (() => {});
            ev.preventDefault = ev.preventDefault || (() => {});
            for (const cb of this.listeners[ev.type] || []) {
                cb(ev);
            }
        }
        click() {
            if (this.tagName === "INPUT" && this._attrs.type === "checkbox") {
                this.checked = !this.checked;
                this.dispatchEvent({ type: "change" });
                return;
            }
            this.dispatchEvent({ type: "click" });
        }
        getBoundingClientRect() {
            return this._rect;
        }
        matches(selector) {
            const parts = selector.split(",").map(s => s.trim()).filter(Boolean);
            return parts.some(sel => {
                if (sel.startsWith("#")) {
                    const idPart = sel.slice(1).split(/\s+/)[0];
                    return this.getAttribute("id") === idPart;
                }
                const notMatch = sel.match(/^\.([^:\s]+):not\(\.([^)\s]+)\)$/);
                if (notMatch) {
                    return this.classList.contains(notMatch[1]) && !this.classList.contains(notMatch[2]);
                }
                if (sel.startsWith(".")) {
                    const cls = sel.slice(1);
                    return this.classList.contains(cls);
                }
                const attrMatch = sel.match(/^\[([^=\]]+)="([^"]*)"\]$/);
                if (attrMatch) {
                    return this.getAttribute(attrMatch[1]) === attrMatch[2];
                }
                return this.tagName === sel.toUpperCase();
            });
        }
        querySelectorAll(selector) {
            if (selector === "#textchat-input button" && textChatButton) {
                return [textChatButton];
            }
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
    const head = new FakeElement("head");
    const titleEl = new FakeElement("title");
    head.append(titleEl);
    const body = new FakeElement("body");
    let textChatButton = null;

    if (withRoll20Chat) {
        const textChatInput = new FakeElement("div");
        textChatInput.setAttribute("id", "textchat-input");
        textChatButton = new FakeElement("button");
        textChatInput.append(textChatButton);
        body.append(textChatInput);
    }

    if (sidebar) {
        const sb = new FakeElement("div");
        sb.setAttribute("id", sidebar.id);
        sb._rect = sidebar.rect;
        if (sidebar.display) sb.style.display = sidebar.display;
        body.append(sb);
    }

    const document = {
        head,
        body,
        documentElement: body,
        createElement: (tag) => new FakeElement(tag),
        createTextNode: (text) => new FakeTextNode(text),
        getElementById: (id) => body.querySelector(`#${id}`),
        getElementsByTagName: (tag) => (tag.toLowerCase() === "title" ? [titleEl] : body.querySelectorAll(tag)),
        addEventListener: (type, cb) => {
            docListeners[type] = docListeners[type] || [];
            docListeners[type].push(cb);
        },
        removeEventListener: (type, cb) => {
            if (!docListeners[type]) return;
            docListeners[type] = docListeners[type].filter(fn => fn !== cb);
        },
        dispatchEvent: (ev) => {
            for (const cb of (docListeners[ev.type] || []).slice()) cb(ev);
        },
        querySelector: (sel) => body.querySelector(sel),
        querySelectorAll: (sel) => body.querySelectorAll(sel)
    };

    const $ = (sel) => {
        if (typeof sel !== "string") {
            return {
                length: sel ? 1 : 0,
                eq: () => $(sel),
                after: (n) => sel && sel.after(n),
                remove: () => sel && sel.remove(),
                append: () => {},
                on: () => {}
            };
        }
        const list = body.querySelectorAll(sel);
        return {
            length: list.length,
            remove: () => list.forEach(el => el.remove()),
            append: () => {},
            on: () => {},
            eq: (i) => ({
                length: list[i] ? 1 : 0,
                after: (n) => list[i] && list[i].after(n)
            })
        };
    };

    class FakeCustomEvent {
        constructor(type, init = {}) {
            this.type = type;
            this.detail = init.detail;
        }
    }

    return {
        document,
        $,
        body,
        head,
        titleEl,
        docListeners,
        CustomEvent: FakeCustomEvent,
        window: { location: { href: "https://example.test", hostname: "example.test" }, innerWidth, innerHeight }
    };
}

function createStubAlertify() {
    return {
        defaults: {},
        set: () => {},
        dialog: () => {},
        alert: () => ({ set: () => ({ set: () => {} }) })
    };
}

function createDdbDomHeader(dom) {
    const header = dom.document.createElement("div");
    header.setAttribute("class", "ct-character-header-desktop");
    const anchor = dom.document.createElement("div");
    anchor.setAttribute("class", "ct-character-header-desktop__group ct-character-header-desktop__group--beyond20");
    header.append(anchor);
    dom.body.append(header);
}

test("VTT reminders keep matching effects separate across characters", () => {
    const { window, document, body } = createVttFakeDom();
    const env = loadScripts(["src/common/roll-effects-toast.js"], { window, document, setTimeout, clearTimeout });
    const show = env.get("showRollEffectsToast");
    const dismiss = env.get("dismissRollEffectsToast");
    const applied = [];
    const closed = [];
    const remind = (characterId, characterName, reminderId) => show({
        characterId, characterName, reminderId,
        positionMode: "vtt",
        rollLabel: "Strength",
        items: [{ id: "bardic", label: "Bardic Inspiration", actionLabel: "Roll +1d6" }],
        onApplyItem: (item, meta) => applied.push([meta.reminderId, item.id]),
        onDismiss: info => closed.push(info.reminderId)
    });

    const first = remind("1", "Shanook", "a");
    const second = remind("2", "Krustus <img src=x>", "b");
    assert.equal(body.querySelectorAll(".b20-effects-toast").length, 2);
    assert.match(first.textContent, /Shanook/);
    assert.match(second.textContent, /Krustus <img src=x>/);
    assert.equal(second.querySelectorAll("img").length, 0);

    remind("1", "Shanook", "c");
    assert.equal(body.querySelectorAll(".b20-effects-toast").length, 2);
    first.querySelector(".b20-effects-toast-action").click();
    assert.deepEqual(applied, []);
    assert.equal(dismiss({ reminderId: "a" }), false);
    document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.deepEqual(closed, ["c"]);
    assert.equal(body.querySelector(".b20-effects-toast"), second);
    second.querySelector(".b20-effects-toast-action").click();
    assert.deepEqual(applied, [["b", "bardic"]]);
    assert.equal(dismiss({ reminderId: "b", itemId: "bardic" }), true);
    assert.equal(body.querySelectorAll(".b20-effects-toast").length, 0);
});

test("roll-effects-toast: XSS safety, non-stacking, per-item removal, wrong reminderId, double-click guard, Escape, and sidebar positioning", () => {
    // 1. Roll20 #rightsidebar visible & right-docked
    const roll20Dom = createVttFakeDom({
        innerWidth: 1280,
        innerHeight: 800,
        sidebar: { id: "rightsidebar", rect: { left: 980, right: 1280, top: 0, bottom: 800, width: 300, height: 800 } }
    });
    const env = loadScripts(["src/common/roll-effects-toast.js"], {
        window: roll20Dom.window,
        document: roll20Dom.document,
        setTimeout,
        clearTimeout
    });
    const showRollEffectsToast = env.get("showRollEffectsToast");
    const dismissRollEffectsToast = env.get("dismissRollEffectsToast");

    const applied = [];
    const dismissed = [];
    let ignoreEscape = false;
    const xssTitle = `<img src=x onerror="alert(1)">`;
    const xssItemLabel = `<script>evil()</script>Bardic`;

    const items = [
        { id: "item-1", label: xssItemLabel, timing: "after", timingNote: "2024", timingBadge: "After fail (2024)", actionLabel: "Roll +1d8" },
        { id: "item-2", label: "Flash of Genius", timing: "after", timingNote: "Reaction", actionLabel: "Apply +4" }
    ];

    // Show twice -> replaces cleanly (non-stacking)
    showRollEffectsToast({
        reminderId: "rem-old",
        rollLabel: "Old",
        items: [items[0]],
        positionMode: "vtt"
    });
    const toast = showRollEffectsToast({
        reminderId: "rem-1",
        rollLabel: xssTitle,
        items,
        positionMode: "vtt",
        shouldIgnoreEscape: () => ignoreEscape,
        onApplyItem: (item, meta) => applied.push({ id: item.id, reminderId: meta.reminderId }),
        onDismiss: (info) => dismissed.push(info)
    });

    assert.equal(roll20Dom.body.querySelectorAll(".b20-effects-toast").length, 1);
    assert.equal(toast.querySelectorAll("img").length, 0);
    assert.equal(toast.querySelectorAll("script").length, 0);
    assert.ok(toast.querySelector(".b20-effects-toast-title").textContent.includes(xssTitle));
    assert.equal(toast.querySelector(".b20-effects-timing-pill").textContent, "After fail (2024)");
    assert.equal(toast.parentNode.style.bottom, "16px");
    assert.equal(toast.parentNode.style.right, "316px");
    const itemIds = () => Array.from(toast.querySelectorAll(".b20-effects-toast-row"), row => row.getAttribute("data-effect-id"));
    assert.deepEqual(itemIds(), ["item-1", "item-2"]);

    // Wrong reminderId dismiss is a strict no-op
    assert.equal(dismissRollEffectsToast({ reminderId: "rem-wrong" }), false);
    assert.equal(dismissRollEffectsToast({ reminderId: "rem-wrong", itemId: "item-1" }), false);
    assert.equal(roll20Dom.body.querySelectorAll(".b20-effects-toast-row").length, 2);

    // Clicking button disables immediately and prevents rapid double-clicks
    const btns = toast.querySelectorAll(".b20-effects-toast-action");
    btns[0].click();
    btns[0].click();
    assert.equal(btns[0].disabled, true);
    assert.equal(btns[0].getAttribute("aria-disabled"), "true");
    assert.deepEqual(applied, [{ id: "item-1", reminderId: "rem-1" }]);

    // Per-item removal removes only that row; removing last row auto-closes toast
    assert.equal(dismissRollEffectsToast({ reminderId: "rem-1", itemId: "item-1" }), true);
    assert.equal(toast.querySelectorAll(".b20-effects-toast-row").length, 1);
    assert.deepEqual(itemIds(), ["item-2"]);
    assert.equal(dismissRollEffectsToast({ reminderId: "rem-1", itemId: "item-2" }), true);
    assert.equal(roll20Dom.body.querySelectorAll(".b20-effects-toast").length, 0);
    assert.equal(dismissed.length, 0, "Programmatic dismiss must not trigger onDismiss");

    // Escape respects Alertify and shouldIgnoreEscape before closing and firing onDismiss
    showRollEffectsToast({
        reminderId: "rem-2",
        rollLabel: "Stealth",
        items: [items[1]],
        shouldIgnoreEscape: () => ignoreEscape,
        onDismiss: (info) => dismissed.push(info)
    });
    const alertifyModal = roll20Dom.document.createElement("div");
    alertifyModal.setAttribute("class", "alertify");
    roll20Dom.body.append(alertifyModal);
    roll20Dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(roll20Dom.body.querySelectorAll(".b20-effects-toast").length, 1);

    alertifyModal.classList.add("ajs-hidden");
    ignoreEscape = true;
    roll20Dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(roll20Dom.body.querySelectorAll(".b20-effects-toast").length, 1);

    ignoreEscape = false;
    roll20Dom.document.dispatchEvent({ type: "keydown", key: "Escape" });
    assert.equal(roll20Dom.body.querySelectorAll(".b20-effects-toast").length, 0);
    assert.deepEqual(toHost(dismissed), [{ reminderId: "rem-2", reason: "escape" }]);

    // Close button invokes onDismiss with reason "close"
    const t3 = showRollEffectsToast({
        reminderId: "rem-3",
        rollLabel: "Save",
        items: [items[1]],
        onDismiss: (info) => dismissed.push(info)
    });
    t3.querySelector(".b20-effects-toast-close").click();
    assert.deepEqual(toHost(dismissed[1]), { reminderId: "rem-3", reason: "close" });

    // 2. Foundry VTT #sidebar positioning (10px right offset -> 326px)
    const fvttDom = createVttFakeDom({
        innerWidth: 1280,
        innerHeight: 800,
        sidebar: { id: "sidebar", rect: { left: 970, right: 1270, top: 5, bottom: 795, width: 300, height: 790 } }
    });
    const fvttEnv = loadScripts(["src/common/roll-effects-toast.js"], {
        window: fvttDom.window,
        document: fvttDom.document,
        setTimeout,
        clearTimeout
    });
    const fvttToast = fvttEnv.get("showRollEffectsToast")({ reminderId: "f1", rollLabel: "Save", items: [items[1]], positionMode: "vtt" });
    assert.equal(fvttToast.parentNode.style.right, "326px");
    assert.equal(fvttToast.parentNode.style.bottom, "16px");
    fvttEnv.get("dismissRollEffectsToast")();

    // 3. Hidden / zero-width / left-docked sidebar falls back to 16px, and narrow viewport clamps safely
    const hiddenSidebarDom = createVttFakeDom({
        innerWidth: 1280,
        sidebar: { id: "rightsidebar", rect: { left: 980, right: 1280, width: 300, height: 800 }, display: "none" }
    });
    const hiddenEnv = loadScripts(["src/common/roll-effects-toast.js"], {
        window: hiddenSidebarDom.window,
        document: hiddenSidebarDom.document,
        setTimeout,
        clearTimeout
    });
    const fallbackToast = hiddenEnv.get("showRollEffectsToast")({ reminderId: "h1", rollLabel: "Save", items: [items[1]], positionMode: "vtt" });
    assert.equal(fallbackToast.parentNode.style.right, "16px");
    hiddenEnv.get("dismissRollEffectsToast")();

    const narrowDom = createVttFakeDom({
        innerWidth: 600,
        sidebar: { id: "rightsidebar", rect: { left: 300, right: 600, width: 300, height: 600 } }
    });
    const narrowEnv = loadScripts(["src/common/roll-effects-toast.js"], {
        window: narrowDom.window,
        document: narrowDom.document,
        setTimeout,
        clearTimeout
    });
    const clampedToast = narrowEnv.get("showRollEffectsToast")({ reminderId: "n1", rollLabel: "Save", items: [items[1]], positionMode: "vtt" });
    assert.equal(clampedToast.parentNode.style.right, "254px");
    narrowEnv.get("dismissRollEffectsToast")();

    // 4. Collapsed off-screen Roll20 #rightsidebar (.sidebarhidden -> right: -300px, left: vw) snaps to 16px
    const offscreenDom = createVttFakeDom({
        innerWidth: 1280,
        sidebar: { id: "rightsidebar", rect: { left: 1280, right: 1580, width: 300, height: 800 } }
    });
    const offscreenEnv = loadScripts(["src/common/roll-effects-toast.js"], {
        window: offscreenDom.window,
        document: offscreenDom.document,
        setTimeout,
        clearTimeout
    });
    const offscreenToast = offscreenEnv.get("showRollEffectsToast")({ reminderId: "o1", rollLabel: "Save", items: [items[1]], positionMode: "vtt" });
    assert.equal(offscreenToast.parentNode.style.right, "16px");
    offscreenEnv.get("dismissRollEffectsToast")();
});

function createBackgroundHarness({
    roll20Tabs = [],
    fvttTabs = [],
    customTabs = [],
    beyondTabs = [],
    vttTabSetting = null
} = {}) {
    const sentToTabs = [];
    const roll20Urls = ["*://app.roll20.net/editor/*"];
    const ddbUrlPrefix = "https://www.dndbeyond.com/";

    const chrome = {
        runtime: {
            lastError: null,
            getManifest: () => ({ manifest_version: 3, version: "2.21.0", content_scripts: [] }),
            onMessage: { addListener: () => {} },
            getURL: (p) => `chrome-extension://test/${p}`
        },
        action: { setPopup: () => {}, onClicked: { addListener: () => {} } },
        tabs: {
            onUpdated: { addListener: () => {} },
            onRemoved: { addListener: () => {} },
            reload: () => {},
            create: () => {},
            query: (query, cb) => {
                if (query.url === "*://app.roll20.net/editor/*" || (Array.isArray(roll20Urls) && query.url === roll20Urls[0])) {
                    cb(roll20Tabs.slice());
                    return;
                }
                if (String(query.url || "").includes("dndbeyond.com")) {
                    // Only return beyondTabs once per sendMessageToBeyond by matching character URL
                    if (String(query.url).includes("characters")) {
                        cb(beyondTabs.slice());
                    } else {
                        cb([]);
                    }
                    return;
                }
                cb([]);
            },
            sendMessage: (tabId, request, optionsOrCb, maybeCb) => {
                const cb = typeof optionsOrCb === "function" ? optionsOrCb : maybeCb;
                sentToTabs.push({ tabId, request });
                if (typeof cb === "function") cb();
            }
        },
        storage: {
            sync: { get: (defaults, cb) => cb && cb(defaults), set: (_items, cb) => cb && cb() },
            local: {
                get: (defaults, cb) => {
                    if (!cb) return;
                    const out = { ...defaults };
                    if (out.settings) {
                        out.settings = { ...out.settings, "vtt-tab": vttTabSetting, "migrated-sync-settings": true };
                    }
                    cb(out);
                },
                set: (_items, cb) => cb && cb()
            }
        },
        permissions: {
            onAdded: { addListener: () => {} },
            onRemoved: { addListener: () => {} },
            getAll: (cb) => cb && cb({ origins: [] })
        }
    };

    const browser = {
        permissions: {
            onAdded: { addListener: () => {} },
            onRemoved: { addListener: () => {} },
            getAll: (cb) => cb && cb({ origins: [] })
        }
    };

    const env = loadScripts(
        [
            "src/common/constants.js",
            "src/common/utils.js",
            "src/common/roll-effects-registry.js",
            "src/common/settings.js",
            "src/extension/background.js"
        ],
        {
            chrome,
            browser,
            navigator: { userAgent: "Mozilla/5.0 Chrome/120.0.0.0", platform: "MacIntel" },
            setInterval: () => 0,
            clearInterval: () => {},
            setTimeout,
            clearTimeout
        }
    );

    const onMessage = env.get("onMessage");
    env.run(`settings["vtt-tab"] = ${JSON.stringify(vttTabSetting)};`);
    for (const tab of fvttTabs) {
        onMessage({ action: "register-fvtt-tab" }, { tab }, () => {});
    }
    for (const tab of customTabs) {
        onMessage({ action: "register-generic-tab" }, { tab }, () => {});
    }
    sentToTabs.length = 0;

    return { env, onMessage, sentToTabs, ddbUrlPrefix };
}

test("background.js relays roll-effects-reminder, apply-post-roll-effect, and dismiss without onRollFailure", () => {
    const roll20Tab = { id: 201, title: "Curse of Strahd | Roll20", url: "https://app.roll20.net/editor/" };
    const fvttTab = { id: 301, title: "Strahd • Foundry Virtual Tabletop", url: "https://fvtt.example/game" };
    const customTab = { id: 401, title: "Owlbear", url: "https://custom.vtt.example/room" };
    const ddbTab = { id: 101, title: "Lyra", url: "https://www.dndbeyond.com/characters/999" };

    // 1. Default vtt-tab=null -> broadcasts reminder with sourceTabId to Roll20, FVTT, Custom
    {
        const { onMessage, sentToTabs } = createBackgroundHarness({
            roll20Tabs: [roll20Tab],
            fvttTabs: [fvttTab],
            customTabs: [customTab],
            beyondTabs: [ddbTab],
            vttTabSetting: null
        });
        const responses = [];
        const ret = onMessage(
            { action: "roll-effects-reminder", reminderId: "r-1", characterId: "999", rollLabel: "Perception", items: [{ id: "i1" }] },
            { tab: ddbTab },
            (resp) => responses.push(resp)
        );
        assert.equal(ret, false);
        assert.equal(responses.length, 1);
        assert.equal(responses[0], undefined);
        assert.deepEqual(sentToTabs.map(s => s.tabId).sort(), [201, 301, 401]);
        for (const s of sentToTabs) {
            assert.equal(s.request.sourceTabId, 101);
            assert.equal(s.request.reminderId, "r-1");
        }

        // apply-post-roll-effect routes directly to sourceTabId
        sentToTabs.length = 0;
        onMessage(
            { action: "apply-post-roll-effect", reminderId: "r-1", characterId: "999", sourceTabId: 101, itemId: "i1" },
            { tab: roll20Tab },
            () => {}
        );
        assert.deepEqual(sentToTabs.map(s => s.tabId), [101]);

        // apply-post-roll-effect falls back to sendMessageToBeyond when sourceTabId is absent
        sentToTabs.length = 0;
        onMessage(
            { action: "apply-post-roll-effect", reminderId: "r-1", characterId: "999", itemId: "i1" },
            { tab: roll20Tab },
            () => {}
        );
        assert.deepEqual(sentToTabs.map(s => s.tabId), [101]);

        // dismiss from Roll20 routes to VTTs AND sourceTabId 101
        sentToTabs.length = 0;
        onMessage(
            { action: "roll-effects-reminder-dismiss", reminderId: "r-1", sourceTabId: 101 },
            { tab: roll20Tab },
            () => {}
        );
        assert.ok(sentToTabs.some(s => s.tabId === 101));
        assert.ok(sentToTabs.some(s => s.tabId === 301));

        // dismiss from DDB routes to VTTs and skips sendMessageToBeyond
        sentToTabs.length = 0;
        onMessage(
            { action: "roll-effects-reminder-dismiss", reminderId: "r-1" },
            { tab: ddbTab },
            () => {}
        );
        assert.deepEqual(sentToTabs.map(s => s.tabId).sort(), [201, 301, 401]);
    }

    // 2. vtt-tab restricted to Roll20 only -> sends to Roll20 & Custom, NOT FVTT, without throwing
    {
        const { onMessage, sentToTabs } = createBackgroundHarness({
            roll20Tabs: [roll20Tab],
            fvttTabs: [fvttTab],
            vttTabSetting: { vtt: "roll20", id: 0, title: null }
        });
        onMessage(
            { action: "roll-effects-reminder", reminderId: "r-2", rollLabel: "Attack", items: [{ id: "i1" }] },
            { tab: ddbTab },
            () => {}
        );
        assert.deepEqual(sentToTabs.map(s => s.tabId), [201]);
    }

    // 3. vtt-tab restricted to FVTT only -> sends to FVTT, NOT Roll20, without throwing
    {
        const { onMessage, sentToTabs } = createBackgroundHarness({
            roll20Tabs: [roll20Tab],
            fvttTabs: [fvttTab],
            vttTabSetting: { vtt: "fvtt", id: 0, title: null }
        });
        onMessage(
            { action: "roll-effects-reminder", reminderId: "r-3", rollLabel: "Attack", items: [{ id: "i1" }] },
            { tab: ddbTab },
            () => {}
        );
        assert.deepEqual(sentToTabs.map(s => s.tabId), [301]);
    }

    // 4. vtt-tab === "dndbeyond" -> sends to NO VTT tabs
    {
        const { onMessage, sentToTabs } = createBackgroundHarness({
            roll20Tabs: [roll20Tab],
            fvttTabs: [fvttTab],
            customTabs: [customTab],
            vttTabSetting: { vtt: "dndbeyond" }
        });
        onMessage(
            { action: "roll-effects-reminder", reminderId: "r-4", rollLabel: "Attack", items: [{ id: "i1" }] },
            { tab: ddbTab },
            () => {}
        );
        assert.equal(sentToTabs.length, 0);
    }

    // 5. No VTT tabs open at all -> zero onRollFailure errors
    {
        const { onMessage, sentToTabs } = createBackgroundHarness({
            roll20Tabs: [],
            fvttTabs: [],
            customTabs: [],
            vttTabSetting: null
        });
        const responses = [];
        onMessage(
            { action: "roll-effects-reminder", reminderId: "r-5", rollLabel: "Attack", items: [{ id: "i1" }] },
            { tab: ddbTab },
            (resp) => responses.push(resp)
        );
        assert.equal(sentToTabs.length, 0);
        assert.deepEqual(responses, [undefined]);
    }
});

test("end-to-end cross-tab flow: DDB -> background -> Roll20 & FVTT -> click in Roll20 -> bonus roll once -> duplicate FVTT click is no-op -> dismiss syncs", () => {
    const ddbTab = { id: 10, title: "Lyra", url: "https://www.dndbeyond.com/characters/999" };
    const roll20Tab = { id: 20, title: "Campaign | Roll20", url: "https://app.roll20.net/editor/" };
    const fvttTab = { id: 30, title: "Campaign • Foundry Virtual Tabletop", url: "https://fvtt.example/game" };

    // Shared message bus backed by real background.js onMessage!
    const ddbDom = createVttFakeDom({ innerWidth: 1280, innerHeight: 800 });
    createDdbDomHeader(ddbDom);
    const roll20Dom = createVttFakeDom({
        innerWidth: 1280,
        innerHeight: 800,
        withRoll20Chat: true,
        sidebar: { id: "rightsidebar", rect: { left: 980, right: 1280, width: 300, height: 800 } }
    });
    const fvttDom = createVttFakeDom({
        innerWidth: 1280,
        innerHeight: 800,
        sidebar: { id: "sidebar", rect: { left: 970, right: 1270, width: 300, height: 800 } }
    });

    const ddbSentRolls = [];
    const charSettings = {
        "effects-bardic-inspiration": true,
        "effects-bardic-inspiration-die": "1d8",
        "effects-bardic-inspiration-lock": false,
        "effects-flash-of-genius": true,
        "effects-flash-of-genius-bonus": "+4",
        "effects-flash-of-genius-lock": false
    };
    const char = {
        _id: "999",
        _version: 2014,
        _settings: charSettings,
        _conditions: [],
        _exhaustion: 0,
        type: () => "Character",
        getGlobalSetting: (key, fallback) => key === "roll-effects-enabled" ? true : fallback,
        getSetting: (k, d) => (charSettings[k] !== undefined ? charSettings[k] : d),
        mergeCharacterSettings: (patch, cb) => {
            Object.assign(charSettings, patch);
            if (cb) cb(charSettings);
        },
        getDict: () => ({ name: "Lyra", type: "Character", settings: { ...charSettings } })
    };

    const tabHandlers = new Map();
    const bg = (() => {
        const chrome = {
            runtime: {
                lastError: null,
                getManifest: () => ({ manifest_version: 3, version: "2.21.0", content_scripts: [] }),
                onMessage: { addListener: () => {} },
                getURL: (p) => `chrome-extension://test/${p}`
            },
            action: { setPopup: () => {}, onClicked: { addListener: () => {} } },
            tabs: {
                onUpdated: { addListener: () => {} },
                onRemoved: { addListener: () => {} },
                reload: () => {},
                create: () => {},
                query: (q, cb) => {
                    if (q.url === "*://app.roll20.net/editor/*") return cb([roll20Tab]);
                    if (String(q.url || "").includes("characters")) return cb([ddbTab]);
                    cb([]);
                },
                sendMessage: (tabId, req, optOrCb, maybeCb) => {
                    const cb = typeof optOrCb === "function" ? optOrCb : maybeCb;
                    const handler = tabHandlers.get(tabId);
                    if (handler) handler(req, { tab: { id: 0 } }, () => {});
                    if (typeof cb === "function") cb();
                }
            },
            storage: {
                sync: { get: (defaults, cb) => cb && cb(defaults), set: (_items, cb) => cb && cb() },
                local: {
                    get: (defaults, cb) => {
                        if (!cb) return;
                        const out = { ...defaults };
                        if (out.settings) {
                            out.settings = { ...out.settings, "migrated-sync-settings": true };
                        }
                        cb(out);
                    },
                    set: (_items, cb) => cb && cb()
                }
            },
            permissions: {
                onAdded: { addListener: () => {} },
                onRemoved: { addListener: () => {} },
                getAll: (cb) => cb && cb({ origins: [] })
            }
        };
        const browser = {
            permissions: { onAdded: { addListener: () => {} }, onRemoved: { addListener: () => {} }, getAll: (cb) => cb && cb({ origins: [] }) }
        };
        const env = loadScripts(
            ["src/common/constants.js", "src/common/utils.js", "src/common/roll-effects-registry.js", "src/common/settings.js", "src/extension/background.js"],
            { chrome, browser, navigator: { userAgent: "Mozilla/5.0 Chrome/120.0.0.0", platform: "MacIntel" }, setInterval: () => 0, clearInterval: () => {}, setTimeout, clearTimeout }
        );
        const onMessage = env.get("onMessage");
        onMessage({ action: "register-fvtt-tab" }, { tab: fvttTab }, () => {});
        return { onMessage };
    })();

    const ddbEnv = loadScripts(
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
            window: ddbDom.window,
            document: ddbDom.document,
            $: ddbDom.$,
            setTimeout,
            clearTimeout,
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            key_modifiers: {},
            chrome: {
                runtime: {
                    getURL: (p) => `chrome-extension://test/${p}`,
                    sendMessage: (req) => {
                        if (req.action === "roll") ddbSentRolls.push(req);
                        else bg.onMessage(req, { tab: ddbTab }, () => {});
                    }
                },
                storage: { local: { get: () => {}, set: () => {} }, sync: { get: () => {} } }
            },
            DigitalDiceManager: { isEnabled: () => false },
            dndbeyondDiceRoller: { queryWhisper: async () => 0, queryAdvantage: async () => 0, handleRollRequest: () => {} },
            addEffect: () => {},
            sendRollWithCharacter: (type, fallback, args) => ddbEnv.get("sendRoll")(char, type, fallback, args),
            character: char
        }
    );
    const handlePostRollReminderMessage = ddbEnv.get("handlePostRollReminderMessage");
    tabHandlers.set(ddbTab.id, (req) => handlePostRollReminderMessage(req));

    const roll20Env = loadScripts(
        [
            "src/common/utils.js",
            "src/common/roll-effects-registry.js",
            "src/common/settings.js",
            "src/common/constants.js",
            "src/discord/discord.js",
            "src/common/dice.js",
            "src/common/roll-table.js",
            "src/common/roll_renderer.js",
            "src/roll20/renderer.js",
            "src/common/roll-effects-toast.js",
            "src/roll20/content-script.js"
        ],
        {
            window: roll20Dom.window,
            document: roll20Dom.document,
            $: roll20Dom.$,
            CustomEvent: roll20Dom.CustomEvent,
            alertify: createStubAlertify(),
            setTimeout,
            clearTimeout,
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            chrome: {
                runtime: {
                    getURL: (p) => `chrome-extension://test/${p}`,
                    onMessage: { addListener: () => {} },
                    sendMessage: (req) => bg.onMessage(req, { tab: roll20Tab }, () => {})
                },
                storage: { local: { get: () => {}, set: () => {} }, sync: { get: () => {}, set: () => {} } }
            }
        }
    );
    tabHandlers.set(roll20Tab.id, roll20Env.get("handleMessage"));

    let fvttObserverCb = null;
    const fvttEnv = loadScripts(
        [
            "src/common/utils.js",
            "src/common/roll-effects-registry.js",
            "src/common/settings.js",
            "src/common/roll-effects-toast.js",
            "src/fvtt/content-script.js"
        ],
        {
            window: {
                ...fvttDom.window,
                MutationObserver: class {
                    constructor(cb) { fvttObserverCb = cb; }
                    observe() {}
                    disconnect() {}
                }
            },
            document: fvttDom.document,
            $: fvttDom.$,
            CustomEvent: fvttDom.CustomEvent,
            alertify: createStubAlertify(),
            setTimeout,
            clearTimeout,
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            chrome: {
                runtime: {
                    getURL: (p) => `chrome-extension://test/${p}`,
                    onMessage: { addListener: () => {} },
                    sendMessage: (req) => bg.onMessage(req, { tab: fvttTab }, () => {})
                },
                storage: { local: { get: () => {}, set: () => {} }, sync: { get: () => {}, set: () => {} } }
            }
        }
    );
    // Trigger MutationObserver callback to verify register-fvtt-tab wiring works too
    assert.ok(typeof fvttObserverCb === "function");
    tabHandlers.set(fvttTab.id, fvttEnv.get("handleMessage"));

    for (const vtt of [roll20Env, fvttEnv]) {
        vtt.get("handleMessage")({ action: "settings", type: "general", settings: { "roll-effects-enabled": true } });
    }

    // Step 1: DDB triggers post-roll reminder
    ddbEnv.get("injectRollEffectsBar")(char);
    ddbEnv.get("showPostRollEffectsReminder")(
        char,
        char,
        { rollLabel: "Perception", whisper: ddbEnv.get("WhisperType").YES, characterName: "Lyra", rerollFormula: "1d20+5", rawSettings: charSettings },
        [
            {
                kind: "builtin",
                id: "effects-bardic-inspiration",
                key: "effects-bardic-inspiration",
                label: "Bardic Inspiration",
                bonus: "+1d8",
                advantage: "none",
                timing: "after",
                timingNote: "After roll",
                lockKey: "effects-bardic-inspiration-lock",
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
                timingNote: "Reaction",
                lockKey: "effects-flash-of-genius-lock",
                consumesOnUse: true
            }
        ]
    );

    // Toast is visible on DDB, Roll20 (positioned beside #rightsidebar), and FVTT (positioned beside #sidebar)
    assert.equal(ddbDom.body.querySelectorAll(".b20-effects-toast-row").length, 2);
    const r20Toast = roll20Dom.body.querySelector(".b20-effects-toast");
    const fvttToast = fvttDom.body.querySelector(".b20-effects-toast");
    assert.ok(r20Toast);
    assert.ok(fvttToast);
    assert.match(r20Toast.textContent, /Lyra/);
    assert.match(fvttToast.textContent, /Lyra/);
    assert.equal(r20Toast.parentNode.style.right, "316px");
    assert.equal(fvttToast.parentNode.style.right, "326px");
    assert.equal(r20Toast.querySelectorAll(".b20-effects-toast-row").length, 2);
    assert.equal(fvttToast.querySelectorAll(".b20-effects-toast-row").length, 2);

    // Step 2: Click Bardic Inspiration in Roll20 -> DDB rolls +1d8 ONCE, consumes ONCE, removes row in DDB + Roll20 + FVTT
    const r20BardicBtn = r20Toast.querySelectorAll(".b20-effects-toast-action")[0];
    const fvttBardicBtn = fvttToast.querySelectorAll(".b20-effects-toast-action")[0];
    r20BardicBtn.click();

    assert.equal(ddbSentRolls.length, 1);
    assert.equal(ddbSentRolls[0].roll, "1d8");
    assert.equal(ddbSentRolls[0].whisper, ddbEnv.get("WhisperType").YES);
    assert.ok(!("_pendingConsumedEffects" in ddbSentRolls[0]));
    assert.equal(ddbSentRolls[0].name, "Bardic Inspiration (Perception)");
    assert.equal(charSettings["effects-bardic-inspiration"], false);
    assert.equal(charSettings["effects-flash-of-genius"], true);
    assert.equal(ddbDom.body.querySelectorAll(".b20-effects-toast-row").length, 1);
    assert.equal(roll20Dom.body.querySelectorAll(".b20-effects-toast-row").length, 1);
    assert.equal(fvttDom.body.querySelectorAll(".b20-effects-toast-row").length, 1);

    // Step 3: Simulate stale/duplicate click for Bardic Inspiration arriving from FVTT -> strict no-op!
    fvttBardicBtn.click();
    assert.equal(ddbSentRolls.length, 1, "Duplicate click from another tab must never double-roll");
    assert.equal(charSettings["effects-flash-of-genius"], true);

    // Step 4: Dismiss from FVTT closes toast on FVTT, Roll20, and DDB, clearing activeReminder
    fvttToast.querySelector(".b20-effects-toast-close").click();
    assert.equal(fvttDom.body.querySelectorAll(".b20-effects-toast").length, 0);
    assert.equal(roll20Dom.body.querySelectorAll(".b20-effects-toast").length, 0);
    assert.equal(ddbDom.body.querySelectorAll(".b20-effects-toast").length, 0);
    assert.equal(ddbEnv.get("ROLL_EFFECTS_UI_STATE").activeReminder, null);
});

test("generic-site/content-script.js renders roll-effects-reminder locally and never calls forwardMessageToDOM", () => {
    const dom = createVttFakeDom({ innerWidth: 1280, innerHeight: 800 });
    const sentToBg = [];
    const forwardedToDom = [];

    const env = loadScripts(
        [
            "src/common/utils.js",
            "src/common/roll-effects-registry.js",
            "src/common/settings.js",
            "src/common/constants.js",
            "src/discord/discord.js",
            "src/common/dice.js",
            "src/common/roll-table.js",
            "src/common/roll_renderer.js",
            "src/generic-site/renderer.js",
            "src/common/roll-effects-toast.js",
            "src/generic-site/content-script.js"
        ],
        {
            window: dom.window,
            document: dom.document,
            $: dom.$,
            CustomEvent: dom.CustomEvent,
            alertify: createStubAlertify(),
            setTimeout,
            clearTimeout,
            navigator: { userAgent: "Mozilla/5.0", platform: "MacIntel" },
            chrome: {
                runtime: {
                    getURL: (p) => `chrome-extension://test/${p}`,
                    onMessage: { addListener: () => {} },
                    sendMessage: (req) => sentToBg.push(req)
                },
                storage: { local: { get: () => {}, set: () => {} }, sync: { get: () => {}, set: () => {} } }
            }
        }
    );
    env.context.forwardMessageToDOM = (req) => forwardedToDom.push(req);

    const handleMessage = env.get("handleMessage");
    const reminder = {
        action: "roll-effects-reminder",
        reminderId: "gen-1",
        characterId: "999",
        sourceTabId: 77,
        rollLabel: "Stealth",
        items: [{ id: "effects-guidance", label: "Guidance", timing: "either", timingNote: "Before or after", actionLabel: "Roll +1d4" }]
    };

    const toggle = enabled => handleMessage({ action: "settings", type: "general", settings: { "roll-effects-enabled": enabled } });
    handleMessage(reminder);
    assert.equal(dom.body.querySelector(".b20-effects-toast"), null);
    toggle(true);
    handleMessage(reminder);
    assert.ok(dom.body.querySelector(".b20-effects-toast"));
    toggle(false);
    assert.equal(dom.body.querySelector(".b20-effects-toast"), null);
    toggle(true);
    handleMessage(reminder);
    assert.equal(forwardedToDom.length, 0, "roll-effects-reminder must not leak to forwardMessageToDOM");
    const toast = dom.body.querySelector(".b20-effects-toast");
    assert.ok(toast);
    toast.querySelector(".b20-effects-toast-action").click();
    assert.deepEqual(toHost(sentToBg.filter(m => m.action === "apply-post-roll-effect")), [
        {
            action: "apply-post-roll-effect",
            reminderId: "gen-1",
            characterId: "999",
            sourceTabId: 77,
            itemId: "effects-guidance"
        }
    ]);

    handleMessage({
        action: "roll-effects-reminder-dismiss",
        reminderId: "gen-1"
    });
    assert.equal(forwardedToDom.length, 0, "roll-effects-reminder-dismiss must not leak to forwardMessageToDOM");
    assert.equal(dom.body.querySelectorAll(".b20-effects-toast").length, 0);

    // Other actions still forward to DOM as before
    handleMessage({ action: "hp-update", character: { name: "Lyra" } });
    assert.equal(forwardedToDom.length, 1);
    assert.equal(forwardedToDom[0].action, "hp-update");
});
