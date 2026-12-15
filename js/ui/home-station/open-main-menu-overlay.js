"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    openMainMenuOverlay(opts) {
        const o = (opts?.tab === 'layout' || opts?.tab === 'portraits') ? { ...opts, tab: 'settings' } : opts || {};
        if (typeof startScreenManager === 'undefined') return;
        const hasProfile = typeof profileManager !== 'undefined' && profileManager.hasActiveProfile();

        // Without profile: full start menu (not embedded in station).
        if (!hasProfile) {
            this.closeMenuTab(true);
            if (startScreenManager.isOverlayOpen()) {
                startScreenManager.hideOverlay();
            }
            this.hide();
            startScreenManager.show({
                forceMenu: true,
                showSettings: !!o.showSettings,
                showCredits: !!o.showCredits,
                skipPersist: !!o.skipPersist
            });
            return;
        }

        if (o.tab && this._menuOnlyTabs.indexOf(o.tab) !== -1) {
            this.openMenuOnlyTab(o.tab);
            return;
        }

        // With profile: menu is a tab inside the station modal (no separate overlay BG).
        if (this.tab === 'menu' && !o.force && !o.showSettings && !o.showCredits && !o.tab) {
            this.closeMenuTab();
            return;
        }
        // Opening / switching the menu always starts in the tab row.
        this._menuArmed = false;
        this._navLevel = 'tabs';
        if (this.tab === 'menu' && !o.force && o.tab && typeof startScreenManager !== 'undefined') {
            this._menuOpts = Object.assign({}, this._menuOpts || {}, { tab: o.tab });
            startScreenManager.embeddedMenuTab = o.tab;
            this.createUI();
            if (!o.skipPersist) this.persistTab();
            return;
        }
        if (this.tab !== 'menu') {
            this._prevTab = this.tab;
        }
        this.tab = 'menu';
        // The top bar highlights startScreenManager.embeddedMenuTab, and it is
        // drawn before the menu mounts — pick the tab first (same rules as
        // showEmbedded) so highlight and content always match.
        const ssm = startScreenManager;
        if (o.tab && ssm.embeddedMenuTabs.some((t) => t.id === o.tab)) ssm.embeddedMenuTab = o.tab;
        else if (o.showSettings) ssm.embeddedMenuTab = 'settings';
        else if (o.showCredits) ssm.embeddedMenuTab = 'credits';
        else if (!(o.showSettings || o.showCredits || o.tab) || !ssm.embeddedMenuTab) ssm.embeddedMenuTab = 'settings';
        this._menuOpts = {
            tab: o.tab || null,
            showSettings: !!o.showSettings,
            showCredits: !!o.showCredits,
            resetPanels: !(o.showSettings || o.showCredits || o.tab),
            skipPersist: !!o.skipPersist
        };
        this.statusMsg = '';
        this.createUI();
    },

    /** Show a station tab that was moved into the menu row. */
    openMenuOnlyTab(tabId) {
        if (!this._menuOnlyTabs.includes(tabId)) return;
        if (this.tab === 'menu') {
            this.unmountMenuTab();
            this._menuOpts = null;
        }
        this._prevTab = null;
        this._menuArmed = false;
        this._navLevel = 'tabs';
        this.statusMsg = '';
        this.focusIndex = 0;
        this.tab = tabId;
        this.persistTab();
        this.createUI();
        this.focusActiveTab();
    },

    closeMenuTab(silent) {
        const wasMenu = this.tab === 'menu';
        this.unmountMenuTab();
        this._menuOpts = null;
        if (!wasMenu && silent) return;
        if (wasMenu) {
            this.tab = (this._prevTab && this._prevTab !== 'menu') ? this._prevTab : 'station';
        }
        this._prevTab = null;
        if (!silent && wasMenu && this.isVisible) {
            this.disconnectStationColumnResize && this.disconnectStationColumnResize();
            this._softBodyCache = null;
            this._softBodyTab = null;
            this._hsShellReady = false;
            this.createUI();
            this.persistTab(); // closed menu must not reopen on reload
        }
    },

    mountMenuTab(opts) {
        const host = this.overlay && this.overlay.querySelector('#hsMenuHost');
        if (!host || typeof startScreenManager === 'undefined') return;
        const o = opts || this._menuOpts || {};
        startScreenManager.showEmbedded({
            host: host,
            tab: o.tab || null,
            showSettings: !!o.showSettings,
            showCredits: !!o.showCredits,
            resetPanels: o.resetPanels !== false && !(o.showSettings || o.showCredits || o.tab),
            skipPersist: !!o.skipPersist
        });
    },

    unmountMenuTab() {
        if (typeof startScreenManager !== 'undefined') {
            startScreenManager.hideEmbedded();
        }
    },

    openAssetGenFromStation(type, id) {
        const tab = this.tab;
        const stationOnClose = this.onClose;
        const open = () => assetGenUI.show(Object.assign({
            returnToSettings: false,
            onClose: () => this.show({ tab: tab, onClose: stationOnClose })
        }, type && id ? { type: type, id: id } : {}));
        if (window.ensureVfEditors) window.ensureVfEditors(open);
        else open();
    },

    openComponentEditorForModule(kind, modId) {
        this.openAssetGenFromStation(kind === 'weapon' ? 'weapon' : 'ability', String(modId || ''));
    },

    closeMainMenuOverlay() {
        this.unmountMenuTab();
        if (typeof startScreenManager !== 'undefined' && startScreenManager.isOverlayOpen()) {
            startScreenManager.hideOverlay();
        }
    },

    getProfile() {
        if (typeof profileManager === 'undefined') return null;
        const p = profileManager.getActiveProfile();
        if (p) profileManager.ensureEconomyDefaults(p);
        return p;
    },

    shipName(id) {
        if (typeof shipConfigManager !== 'undefined') {
            return shipConfigManager.getDisplayName(id);
        }
        return String(id || '').toUpperCase();
    },

    formatBagMap(map) {
        if (typeof economyConfig !== 'undefined') {
            return economyConfig.formatCost(map);
        }
        return Object.keys(map || {}).map((k) => (map[k] + ' ' + k)).join(' + ') || '—';
    },

    costTotal(map) {
        const ids = (typeof economyConfig !== 'undefined')
            ? economyConfig.resourceIds
            : ['scrap', 'ore', 'crystal', 'voltex'];
        const weights = { scrap: 1, ore: 2, crystal: 3, voltex: 4 };
        let sum = Math.max(0, Math.round(Number((map && map.credits) || 0)));
        sum += ids.reduce((acc, id) => {
            const n = (map && map[id]) || 0;
            return acc + n * (weights[id] || 1);
        }, 0);
        return sum;
    },

    canAffordCredits(costMap, profile) {
        const need = Math.max(0, Math.round(Number((costMap && costMap.credits) || 0)));
        if (need <= 0) return true;
        if (typeof profileManager !== 'undefined' && profileManager.canAffordCredits) {
            return profileManager.canAffordCredits(need, profile);
        }
        return Math.max(0, Math.round(Number((profile && profile.credits) || 0))) >= need;
    },

    canAffordCost(wallet, costMap, profile) {
        const c = costMap || {};
        if (c.credits) {
            if (!this.canAffordCredits(c, profile || this.getProfile())) return false;
        }
        const materials = Object.assign({}, c);
        delete materials.credits;
        if (!Object.keys(materials).length) return true;
        if (typeof economyConfig !== 'undefined') {
            return economyConfig.canAfford(wallet, materials);
        }
        const w = wallet || {};
        return Object.keys(materials).every((id) => (w[id] || 0) >= (materials[id] || 0));
    },

    /** Cost chips for only the resources actually required (no empty placeholder cells). */
    renderCostGrid(costMap, wallet, profile) {
        const cells = [];
        const creditNeed = Math.max(0, Math.round(Number((costMap && costMap.credits) || 0)));
        if (creditNeed > 0) {
            const have = (typeof profileManager !== 'undefined' && profileManager.getCredits)
                ? profileManager.getCredits(profile || this.getProfile())
                : Math.max(0, Math.round(Number(((profile || this.getProfile()) || {}).credits) || 0));
            const short = have < creditNeed;
            const missing = short ? (creditNeed - have) : 0;
            cells.push(
                `<span class="hs-cost-cell hs-res-credits${short ? ' hs-cost-short' : ''}" aria-label="${short ? ('NEED ' + missing) : 'CREDITS'}">` +
                `<span class="hs-cost-icon">${this.iconHtml(this.resourceIconKey('credits'), 20, 'hs-pixel hs-pixel-20')}</span>` +
                `<span class="hs-cost-amt"${short ? ` data-need="−${missing}"` : ''}>${creditNeed}</span>` +
                `</span>`
            );
        }
        const ids = (typeof economyConfig !== 'undefined')
            ? economyConfig.resourceIds
            : ['scrap', 'ore', 'crystal', 'voltex'];
        ids.forEach((id) => {
            const n = Math.max(0, Math.round(Number((costMap && costMap[id]) || 0)));
            if (n <= 0) return;
            const have = (wallet && wallet[id]) || 0;
            const short = have < n;
            const missing = short ? (n - have) : 0;
            const classes = [
                'hs-cost-cell',
                'hs-res-' + id,
                short ? 'hs-cost-short' : ''
            ].filter(Boolean).join(' ');
            const needAttr = short ? ` data-need="−${missing}"` : '';
            cells.push(
                `<span class="${classes}" aria-label="${short ? ('NEED ' + missing) : String(id).toUpperCase()}">` +
                `<span class="hs-cost-icon">${this.iconHtml(this.resourceIconKey(id), 20, 'hs-pixel hs-pixel-20')}</span>` +
                `<span class="hs-cost-amt"${needAttr}>${n}</span>` +
                `</span>`
            );
        });
        if (!cells.length) return '';
        return `<span class="hs-cost-grid">${cells.join('')}</span>`;
    },
});

// Hovering or focusing anything with a price lights up that price and the matching wallet counters.
(function bindCostHighlight() {
    let lit = null;
    const mark = (target) => {
        const box = target && target.closest ? target.closest('.hs-area-card, .hs-line, .hs-craft-line') : null;
        if (box === lit) return;
        lit = box;
        document.querySelectorAll('.is-needed, .is-pricing').forEach((el) => el.classList.remove('is-needed', 'is-pricing'));
        const cells = box ? box.querySelectorAll('.hs-cost-cell') : [];
        if (!cells.length) return;
        box.classList.add('is-pricing');
        cells.forEach((cell) => {
            const cls = Array.from(cell.classList).find((c) => c.indexOf('hs-res-') === 0);
            if (cls) document.querySelectorAll(`[data-wallet-resource="${cls.slice(7)}"]`).forEach((el) => el.classList.add('is-needed'));
        });
    };
    document.addEventListener('pointerover', (e) => mark(e.target), true);
    document.addEventListener('focusin', (e) => mark(e.target), true);
}());
