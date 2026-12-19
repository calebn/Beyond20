"use strict";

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
        if (k === "selected") this.selected = true;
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
    appendChild(node) {
        this.append(node);
        return node;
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
        return this._rect || { left: 100, top: 20, right: 180, bottom: 48, width: 80, height: 28 };
    }
    _matchesSingle(sel) {
        let rest = sel.trim();
        if (!rest) return false;
        if (rest.startsWith("#")) return this.getAttribute("id") === rest.slice(1);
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

module.exports = { FakeElement, FakeTextNode };
