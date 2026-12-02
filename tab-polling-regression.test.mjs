import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const script = readFileSync(new URL('./components/tab-manager.js', import.meta.url), 'utf8')
    .replace('export class TabManager', 'class TabManager');

class Node {
    constructor(id = '', classes = '', tag = 'div') {
        this.id = id; this.className = classes; this.tag = tag;
        this.parentNode = null; this.nodes = []; this.style = {}; this.hidden = false;
        this.attributes = {}; this.scrollTop = 0; this.listeners = new Map();
        this.classList = {
            contains: name => this.className.split(' ').includes(name),
            toggle: (name, on) => {
                const names = new Set(this.className.split(' ').filter(Boolean));
                if (on) names.add(name); else names.delete(name);
                this.className = [...names].join(' ');
            }
        };
    }
    get isConnected() { return this.id === 'document' || Boolean(this.parentNode?.isConnected); }
    get firstChild() { return this.nodes[0] || null; }
    append(...nodes) { for (const node of nodes) { node.remove(); node.parentNode = this; this.nodes.push(node); } }
    insertBefore(node, before) { node.remove(); const index = this.nodes.indexOf(before); if (index < 0) throw Error('missing reference'); node.parentNode = this; this.nodes.splice(index, 0, node); }
    after(...nodes) { const parent = this.parentNode; const next = parent.nodes[parent.nodes.indexOf(this)+1]; for(const node of nodes) next ? parent.insertBefore(node,next) : parent.append(node); }
    replaceChild(node, old) { this.insertBefore(node, old); old.remove(); }
    remove() { if (this.parentNode) { const p = this.parentNode; p.nodes.splice(p.nodes.indexOf(this), 1); this.parentNode = null; } }
    contains(node) { return node === this || this.nodes.some(child => child.contains(node)); }
    matches(selector) { return selector.startsWith('#') ? this.id === selector.slice(1) : selector.startsWith('.') ? this.classList.contains(selector.slice(1)) : this.tag === selector; }
    querySelector(selector) { for (const child of this.nodes) { if (child.matches(selector)) return child; const found = child.querySelector(selector); if (found) return found; } return null; }
    closest(selector) { for(let node = this; node; node = node.parentNode) if (node.matches(selector)) return node; return null; }
    setAttribute(key, value) { this.attributes[key] = String(value); }
    addEventListener(key, fn) { this.listeners.set(key, fn); }
    removeEventListener(key, fn) { if (this.listeners.get(key) === fn) this.listeners.delete(key); }
    focus() { this.focused = true; }
    emit(key, event = {}) { this.listeners.get(key)?.({ preventDefault() {}, ...event }); }
}

function makeHarness({ hidden = false, closed = false, ready = true, api = true, saved = null } = {}) {
    const document = new Node('document');
    document.hidden = hidden;
    document.createElement = tag => new Node('', '', tag);
    document.createComment = () => new Node('', '', '#comment');
    const drawer = new Node('left-nav-panel', closed ? 'closedDrawer' : '');
    const scroller = new Node('', 'scrollableInner');
    const scope = new Node('ai_response_configuration');
    const preset = new Node('openai_api-presets');
    const anchor = new Node('preset-head');
    const range = new Node('range_block_openai');
    const settings = new Node('openai_settings');
    const newSetting = new Node('new-native-setting');
    const nested = new Node('nested-provider-control', 'range-block');
    const promptWrapper = new Node('prompt-wrapper', 'range-block');
    const prompt = new Node('completion_prompt_manager');
    const other = new Node('other-drawer');
    const unknown = new Node('unclassified-setting');
    document.append(drawer, other);
    drawer.append(scroller); scroller.append(scope);
    scope.append(preset, range, settings, unknown);
    preset.append(anchor); settings.append(newSetting, nested);
    if (ready) settings.append(promptWrapper);
    promptWrapper.append(prompt);
    let id = 0, checks = 0, writes = 0;
    const timers = new Map(), observers = new Set();
    const context = {
        document,
        localStorage: { getItem: () => saved, setItem: (key, value) => { saved = value; writes++; } },
        setTimeout(fn, delay) { assert.equal(delay, 2000); timers.set(++id, fn); return id; },
        clearTimeout(timer) { timers.delete(timer); },
        MutationObserver: class {
            constructor(callback) { this.callback = callback; }
            observe(target) { this.target = target; observers.add(this); }
            disconnect() { observers.delete(this); }
        },
        console: { warn(...args) { throw new Error(args.map(String).join(' ')); } }
    };
    const T = vm.runInNewContext(script + '\nTabManager', context);
    const manager = new T({
        drawerSelector: '#left-nav-panel', containerSelector: '#openai_api-presets',
        insertAfterSelector: '#preset-head', contentRootSelectors: ['#range_block_openai','#openai_settings'],
        tabPrefix: 'openai-tab', className: 'openai-tab', defaultTab: 'parameters',
        activeTabStorageKey: 'openai-active-tab',
        tabs: { parameters: { label: 'Parameters', icon: 'slider' }, prompts: { label: 'Prompts', icon: 'file', contentSelectors: ['#completion_prompt_manager'] } },
        checkCondition: () => { checks++; return api; }
    });
    return { manager, document, drawer, scroller, scope, preset, anchor, range, settings, prompt, promptWrapper, newSetting, nested, unknown, other, timers, observers,
        get checks() { return checks; }, get writes() { return writes; }, get saved() { return saved; },
        close(value) { drawer.classList.toggle('closedDrawer', value); for (const o of [...observers]) o.callback(); },
        visibility(value) { document.hidden = value; document.emit('visibilitychange'); },
        setAPI(value) { api = value; manager.refreshTabs(); },
        mount() { settings.append(promptWrapper); },
        tick() { for (const [key, fn] of [...timers]) { timers.delete(key); fn(); } }
    };
}

test('healthy panel stays idle and preserves native roots, nested controls and unclassified settings', () => {
    const h = makeHarness();
    assert.equal(h.manager.isTabsCreated, true);
    assert.equal(h.timers.size, 0);
    assert.equal(h.observers.size, 1);
    assert.equal(h.settings.parentNode, h.manager.panels.get('parameters'));
    assert.equal(h.range.parentNode, h.manager.panels.get('parameters'));
    assert.equal(h.newSetting.parentNode, h.settings);
    assert.equal(h.nested.parentNode, h.settings);
    assert.equal(h.prompt.parentNode, h.promptWrapper);
    assert.equal(h.promptWrapper.parentNode, h.manager.panels.get('prompts'));
    assert.equal(h.unknown.parentNode, h.scope);
    const checks = h.checks;
    h.tick(); h.close(false);
    assert.equal(h.checks, checks);
    h.manager.destroy();
    assert.equal(h.observers.size, 0);
    assert.equal(h.document.listeners.size, 0);
    assert.equal(h.timers.size, 0);
});

test('API changes immediately restore native order and preserve node identity', () => {
    const h = makeHarness();
    h.setAPI(false);
    assert.equal(h.manager.isTabsCreated, false);
    assert.deepEqual(h.scope.nodes.map(x=>x.id), ['openai_api-presets','range_block_openai','openai_settings','unclassified-setting']);
    assert.deepEqual(h.settings.nodes.map(x=>x.id), ['new-native-setting','nested-provider-control','prompt-wrapper']);
    assert.equal(h.settings.nodes[2], h.promptWrapper);
    assert.equal(h.timers.size, 0);
    h.setAPI(true);
    assert.equal(h.manager.isTabsCreated, true);
    assert.equal(h.timers.size, 0);
    h.manager.destroy();
});

test('closed and hidden drawers are idle and reopen immediately', () => {
    const h = makeHarness({closed:true});
    assert.equal(h.checks, 0);
    assert.equal(h.timers.size, 0);
    h.close(false);
    assert.equal(h.manager.isTabsCreated, true);
    h.visibility(true); h.close(true);
    const checks = h.checks;
    h.tick(); h.visibility(false);
    assert.equal(h.checks, checks);
    h.close(false);
    assert.equal(h.checks, checks+1);
    assert.equal(h.timers.size,0);
    h.manager.destroy();
});

test('missing host layout fails open; retries are bounded and recover on next event', () => {
    const h = makeHarness({ready:false});
    assert.equal(h.manager.isTabsCreated, false);
    assert.equal(h.range.parentNode, h.scope);
    assert.equal(h.timers.size, 1);
    h.tick(); h.tick(); h.tick();
    assert.equal(h.checks, 4);
    assert.equal(h.timers.size, 0);
    h.tick();
    assert.equal(h.checks, 4);
    h.mount(); h.manager.refreshTabs();
    assert.equal(h.manager.isTabsCreated, true);
    assert.equal(h.timers.size, 0);
    h.manager.destroy();
});

test('close, hide and disable cancel retries; enabling recovers once', () => {
    const h = makeHarness({ready:false});
    h.close(true);
    assert.equal(h.timers.size, 0);
    h.close(false);
    assert.equal(h.timers.size, 1);
    h.visibility(true);
    assert.equal(h.timers.size, 0);
    h.visibility(false);
    assert.equal(h.timers.size, 1);
    h.manager.setEnabled(false);
    assert.equal(h.timers.size, 0);
    assert.equal(h.observers.size, 0);
    h.mount(); h.manager.refreshTabs(); h.tick();
    assert.equal(h.manager.isTabsCreated, false);
    h.manager.setEnabled(true);
    assert.equal(h.manager.isTabsCreated, true);
    assert.equal(h.observers.size, 1);
    h.manager.destroy();
});

test('selected tab and independent scroll survive ordinary refresh without touching another drawer', () => {
    const h = makeHarness({saved:'prompts'});
    const bar = h.manager.tabButtonsContainer;
    assert.equal(h.manager.activeTab,'prompts');
    assert.equal(h.writes,0);
    h.scroller.scrollTop=220; h.other.scrollTop=777;
    h.manager.switchTab('parameters');
    assert.equal(h.scroller.scrollTop,0);
    h.scroller.scrollTop=360;
    h.manager.switchTab('prompts');
    assert.equal(h.scroller.scrollTop,220);
    h.manager.refreshTabs();
    assert.equal(h.manager.tabButtonsContainer,bar);
    assert.equal(h.scroller.scrollTop,220);
    h.manager.switchTab('parameters');
    assert.equal(h.scroller.scrollTop,360);
    const writes=h.writes;
    h.manager.switchTab('parameters');
    assert.equal(h.writes,writes);
    assert.equal(h.other.scrollTop,777);
    assert.equal(h.saved,'parameters');
    h.manager.destroy();
});

test('keyboard navigation sets accessible state and moves focus', () => {
    const h = makeHarness();
    const a=h.manager.buttons.get('parameters'), b=h.manager.buttons.get('prompts');
    a.emit('keydown',{key:'ArrowRight'});
    assert.equal(h.manager.activeTab,'prompts');
    assert.equal(a.attributes['aria-selected'],'false');
    assert.equal(b.attributes['aria-selected'],'true');
    assert.equal(b.tabIndex,0);
    assert.equal(b.focused,true);
    assert.equal(h.manager.panels.get('prompts').classList.contains('active'),true);
    h.manager.destroy();
});

test('disable keeps untracked controls and leaves host-relocated controls alone', () => {
    const h=makeHarness();
    const extra=new Node('extension-control');
    h.manager.panels.get('parameters').append(extra);
    h.scope.append(h.range);
    h.manager.setEnabled(false);
    assert.equal(h.range.parentNode,h.scope);
    assert.equal(extra.isConnected,true);
    assert.equal(h.settings.parentNode,h.scope);
    assert.equal(h.promptWrapper.parentNode,h.settings);
    assert.equal(h.manager.isTabsCreated,false);
    h.manager.destroy();
});
