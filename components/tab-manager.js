/**
 * Organize native Chat Completion settings without cloning their controls.
 */
const RETRY_DELAY = 2000;
const MAX_RETRIES = 3;

export class TabManager {
    constructor(config) {
        this.config = config;
        this.activeTab = config.defaultTab || Object.keys(config.tabs)[0];
        this.enabled = true;
        this.isTabsCreated = false;
        this.tabButtonsContainer = null;
        this.buttons = new Map();
        this.panels = new Map();
        this.originalContentPositions = new Map();
        this.scrollOffsets = new Map();
        this.retryTimer = null;
        this.retryCount = 0;
        this.wasVisible = false;
        this.drawer = null;
        this.drawerObserver = null;
        this.layout = null;
        this.destroyed = false;
        this.visibilityHandler = () => this.syncPolling();
        document.addEventListener('visibilitychange', this.visibilityHandler);
        this.syncPolling(true);
    }

    observeDrawer() {
        const drawer = document.querySelector(this.config.drawerSelector);
        if (drawer === this.drawer) return;
        this.drawerObserver?.disconnect();
        this.drawerObserver = null;
        this.drawer = drawer;
        this.wasVisible = false;
        if (drawer) {
            this.drawerObserver = new MutationObserver(this.visibilityHandler);
            this.drawerObserver.observe(drawer, {
                attributes: true, attributeFilter: ['class', 'hidden', 'style']
            });
        }
    }

    isVisible() {
        const drawer = this.drawer;
        return Boolean(drawer && !document.hidden && !drawer.hidden
            && !drawer.classList.contains('closedDrawer')
            && drawer.style.display !== 'none');
    }

    // Legacy entry point, but no periodic polling in a healthy panel.
    syncPolling(refresh = false) {
        if (!this.enabled || this.destroyed) return;
        this.observeDrawer();
        if (!this.isVisible()) {
            this.wasVisible = false;
            this.stopPolling();
            if (refresh && this.isTabsCreated && !this.config.checkCondition()) this.removeTabs();
            return;
        }
        if (!refresh && this.wasVisible) return;
        this.wasVisible = true;
        this.stopPolling();
        this.retryCount = 0;
        this.attemptInitialize();
    }

    attemptInitialize() {
        if (!this.enabled || !this.isVisible()) return;
        if (this.checkConditionAndInitialize()) return;
        // Only an incomplete host mount gets bounded, cancellable retries.
        if (this.retryTimer !== null || this.retryCount >= MAX_RETRIES) return;
        this.retryCount++;
        this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            this.attemptInitialize();
        }, RETRY_DELAY);
    }

    stopPolling() {
        if (this.retryTimer !== null) clearTimeout(this.retryTimer);
        this.retryTimer = null;
    }

    setEnabled(enabled) {
        if (this.destroyed || this.enabled === enabled) return;
        this.enabled = enabled;
        if (!enabled) {
            this.stopPolling();
            this.drawerObserver?.disconnect();
            this.drawerObserver = null;
            this.drawer = null;
            this.wasVisible = false;
            this.removeTabs();
        } else {
            this.syncPolling(true);
        }
    }

    checkConditionAndInitialize() {
        if (!this.config.checkCondition()) {
            if (this.isTabsCreated) this.removeTabs();
            return true;
        }
        if (this.isTabsCreated && this.isLayoutCurrent()) return true;
        if (this.isTabsCreated) this.removeTabs();
        return this.createTabs();
    }

    resolveLayout() {
        const preset = this.drawer?.querySelector(this.config.containerSelector);
        const scope = preset?.closest('#ai_response_configuration') || this.drawer;
        const anchor = scope?.querySelector(this.config.insertAfterSelector);
        if (!preset || !anchor || anchor.parentNode !== preset) return null;
        const roots = this.config.contentRootSelectors.map(selector => scope.querySelector(selector));
        if (roots.some(root => !root)) return null;
        const parameterRoots = roots.filter((root, index) =>
            roots.indexOf(root) === index && !roots.some(other => other !== root && other.contains(root)));
        const prompt = scope.querySelector(this.config.tabs.prompts.contentSelectors[0]);
        if (!prompt || !parameterRoots.some(root => root !== prompt && root.contains(prompt))) return null;
        const wrapper = prompt.closest('.range-block');
        const promptRoot = wrapper && parameterRoots.some(root => root !== wrapper && root.contains(wrapper))
            ? wrapper : prompt;
        if (parameterRoots.some(root => root.contains(preset) || root.contains(anchor))) return null;
        return { preset, scope, anchor, roots, parameterRoots, prompt, promptRoot };
    }

    isLayoutCurrent() {
        const layout = this.layout;
        if (!layout || !this.drawer?.contains(this.tabButtonsContainer)
            || !layout.scope.isConnected || !layout.preset.isConnected
            || this.drawer.querySelector(this.config.containerSelector) !== layout.preset
            || this.tabButtonsContainer.parentNode !== layout.preset) return false;
        if ([...this.panels.values()].some(panel => panel.parentNode !== layout.preset)) return false;
        if (this.config.contentRootSelectors.some((selector, index) =>
            layout.scope.querySelector(selector) !== layout.roots[index])) return false;
        if (layout.scope.querySelector(this.config.tabs.prompts.contentSelectors[0]) !== layout.prompt) return false;
        return [...this.originalContentPositions].every(([node, position]) =>
            node.parentNode === position.panel && position.marker.isConnected);
    }

    createTabs() {
        // Preflight all native roots before moving anything; fail open if a
        // different host layout is not supported yet.
        const layout = this.resolveLayout();
        if (!layout || this.drawer.querySelector('.' + this.config.className + '-buttons')) return false;
        this.layout = layout;
        const prefix = this.config.tabPrefix;
        const css = this.config.className;
        const bar = document.createElement('div');
        bar.className = css + '-buttons';
        bar.setAttribute('role', 'tablist');
        bar.setAttribute('aria-label', 'Chat Completion');
        this.tabButtonsContainer = bar;
        try {
            for (const [id, tab] of Object.entries(this.config.tabs)) {
                const button = document.createElement('button');
                button.type = 'button';
                button.id = prefix + '-btn-' + id;
                button.className = css + '-button';
                button.setAttribute('role', 'tab');
                button.setAttribute('aria-controls', prefix + '-content-' + id);
                const icon = document.createElement('i');
                icon.className = tab.icon;
                icon.setAttribute('aria-hidden', 'true');
                const label = document.createElement('span');
                label.setAttribute('data-i18n', tab.label);
                label.textContent = tab.label;
                button.append(icon, label);
                bar.append(button);
                this.buttons.set(id, button);
                const panel = document.createElement('div');
                panel.id = prefix + '-content-' + id;
                panel.className = css + '-content';
                panel.setAttribute('role', 'tabpanel');
                panel.setAttribute('aria-labelledby', button.id);
                this.panels.set(id, panel);
            }
            layout.anchor.after(bar, ...this.panels.values());
            // Keep nested provider settings and future controls in their
            // original native roots; only extract the prompt wrapper.
            for (const root of layout.parameterRoots) this.moveContent(root, this.panels.get('parameters'));
            this.moveContent(layout.promptRoot, this.panels.get('prompts'));
            this.bindEvents();
            this.isTabsCreated = true;
            this.setInitialState();
            return true;
        } catch (error) {
            console.warn('[ChatCompletionTabs] Could not arrange settings; restoring native UI.', error);
            this.removeTabs();
            return false;
        }
    }

    moveContent(node, panel) {
        if (!node.parentNode || !panel || node.contains(panel)) throw new Error('Invalid tab layout');
        const parent = node.parentNode;
        const marker = document.createComment('Chat Completion Tabs original position');
        parent.insertBefore(marker, node);
        this.originalContentPositions.set(node, { marker, parent, panel });
        panel.append(node);
    }

    removeTabs() {
        // Restore complete roots first, then the prompt wrapper.
        for (const [node, { marker, parent, panel }] of this.originalContentPositions) {
            if (node.parentNode === panel) {
                if (marker.isConnected) marker.parentNode.replaceChild(node, marker);
                else if (parent.isConnected) parent.append(node);
                else if (panel.isConnected) panel.parentNode.insertBefore(node, panel);
            }
            marker.remove();
        }
        this.originalContentPositions.clear();
        // Do not delete settings inserted directly into a tab by another extension.
        for (const panel of this.panels.values()) {
            if (panel.isConnected) {
                while (panel.firstChild) panel.parentNode.insertBefore(panel.firstChild, panel);
            }
            panel.remove();
        }
        this.tabButtonsContainer?.remove();
        this.tabButtonsContainer = null;
        this.panels.clear();
        this.buttons.clear();
        this.layout = null;
        this.isTabsCreated = false;
    }

    bindEvents() {
        const ids = [...this.buttons.keys()];
        for (const [id, button] of this.buttons) {
            button.addEventListener('click', event => {
                event.preventDefault();
                this.switchTab(id);
            });
            button.addEventListener('keydown', event => {
                const index = ids.indexOf(id);
                let next;
                if (event.key === 'ArrowRight') next = ids[(index + 1) % ids.length];
                else if (event.key === 'ArrowLeft') next = ids[(index + ids.length - 1) % ids.length];
                else if (event.key === 'Home') next = ids[0];
                else if (event.key === 'End') next = ids[ids.length - 1];
                else return;
                event.preventDefault();
                this.switchTab(next);
                this.buttons.get(next)?.focus({ preventScroll: true });
            });
        }
    }

    getScrollContainer() {
        return this.tabButtonsContainer?.closest('.scrollableInner') || this.drawer;
    }

    switchTab(tabId, initial = false) {
        if (!this.buttons.has(tabId) || (!initial && this.activeTab === tabId)) return;
        const scroller = this.getScrollContainer();
        if (scroller && !initial) this.scrollOffsets.set(this.activeTab, scroller.scrollTop);
        for (const [id, button] of this.buttons) {
            const active = id === tabId;
            button.classList.toggle('active', active);
            button.setAttribute('aria-selected', String(active));
            button.tabIndex = active ? 0 : -1;
            this.panels.get(id).classList.toggle('active', active);
        }
        this.activeTab = tabId;
        if (scroller) scroller.scrollTop = this.scrollOffsets.get(tabId) ?? (initial ? scroller.scrollTop : 0);
        if (!initial) this.saveTabPreference(tabId);
        this.config.onTabSwitch?.(tabId);
    }

    setInitialState() {
        const saved = this.loadTabPreference();
        this.switchTab(this.buttons.has(saved) ? saved : this.activeTab, true);
    }

    saveTabPreference(tabId) {
        if (!this.config.activeTabStorageKey) return;
        try { localStorage.setItem(this.config.activeTabStorageKey, tabId); } catch { /* Storage may be unavailable. */ }
    }

    loadTabPreference() {
        if (!this.config.activeTabStorageKey) return null;
        try { return localStorage.getItem(this.config.activeTabStorageKey); } catch { return null; }
    }

    refreshTabs() { this.syncPolling(true); }

    destroy() {
        if (this.destroyed) return;
        this.setEnabled(false);
        document.removeEventListener('visibilitychange', this.visibilityHandler);
        this.destroyed = true;
    }
}
