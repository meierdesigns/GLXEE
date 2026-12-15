"use strict";

// StartScreenManager methods, split from start-screen.js.
extendClass(StartScreenManager, {
    buildFontMenuItems() {
        const ua = (typeof uiAppearanceManager !== 'undefined') ? uiAppearanceManager : null;
        return [
            {
                name: 'Family',
                value: ua ? ua.font : 'COURIER',
                options: ua ? ua.getFontOptions() : ['COURIER', 'MONO', 'SYSTEM', 'SERIF'],
                type: 'font'
            },
            {
                name: 'LG · Titles Size',
                value: ua ? ua.fontSizes.h1 : '20',
                options: ua ? ua.getFontSizeOptions('h1') : ['20', '24', '28', '32', '36', '40', '48'],
                type: 'fontSize',
                sizeKey: 'h1'
            },
            {
                name: 'LG · Titles Font',
                value: ua ? ua.fontFamilies.h1 : 'GLOBAL',
                options: ua ? ua.getFontFamilyOptions() : ['GLOBAL', 'COURIER', 'MONO', 'SYSTEM', 'SERIF'],
                type: 'fontFamilyType',
                sizeKey: 'h1'
            },
            {
                name: 'MD · Values Size',
                value: ua ? ua.fontSizes.h2 : '14',
                options: ua ? ua.getFontSizeOptions('h2') : ['10', '11', '12', '14', '16', '18', '20', '24'],
                type: 'fontSize',
                sizeKey: 'h2'
            },
            {
                name: 'MD · Values Font',
                value: ua ? ua.fontFamilies.h2 : 'GLOBAL',
                options: ua ? ua.getFontFamilyOptions() : ['GLOBAL', 'COURIER', 'MONO', 'SYSTEM', 'SERIF'],
                type: 'fontFamilyType',
                sizeKey: 'h2'
            },
            {
                name: 'SM · Labels Size',
                value: ua ? ua.fontSizes.small : '11',
                options: ua ? ua.getFontSizeOptions('small') : ['7', '8', '9', '10', '11', '12'],
                type: 'fontSize',
                sizeKey: 'small'
            },
            {
                name: 'SM · Labels Font',
                value: ua ? ua.fontFamilies.small : 'GLOBAL',
                options: ua ? ua.getFontFamilyOptions() : ['GLOBAL', 'COURIER', 'MONO', 'SYSTEM', 'SERIF'],
                type: 'fontFamilyType',
                sizeKey: 'small'
            },
            {
                name: 'In-Game HUD %',
                value: ua ? ua.fontSizes.game : '100',
                options: ua ? ua.getFontSizeOptions('game') : ['70', '85', '100', '115', '130', '150'],
                type: 'fontSize',
                sizeKey: 'game'
            }
        ];
    },

    getGlobalLookValue(key, fallback) {
        if (typeof colorPaletteSystem === 'undefined' || !colorPaletteSystem.getGlobalLook) {
            return String(fallback);
        }
        const look = colorPaletteSystem.getGlobalLook();
        return String(look[key] == null ? fallback : Math.round(look[key]));
    },

    syncFontMenuItems() {
        this.fontMenuItems = this.buildFontMenuItems();
    },

    loadDevMode() {
        if (window.VF_DEPLOY) return false;
        try {
            return localStorage.getItem(this.devModeStorageKey) === 'true';
        } catch (e) {
            return false;
        }
    },

    saveDevMode() {
        try {
            localStorage.setItem(this.devModeStorageKey, this.devMode ? 'true' : 'false');
        } catch (e) { /* ignore */ }
    },

    toggleDevMode() {
        if (window.VF_DEPLOY) return false;
        // Multiple keydown listeners (start screen, station, profile overlay, combat HUD)
        // can all see the same Shift+C. Without a same-press lock they cancel each other
        // (ON toast / OFF state) or flip twice on OS key-repeat.
        const now = (typeof performance !== 'undefined' && performance.now)
            ? performance.now()
            : Date.now();
        if (this._devToggleLockAt != null && (now - this._devToggleLockAt) < 200) {
            return this.devMode;
        }
        this._devToggleLockAt = now;

        this.devMode = !this.devMode;
        this.saveDevMode();
        // Leaving DevMode closes every editor (and drops editor chunks still on their way in).
        const scope = window.vfFitScope;
        if (!this.devMode && scope) {
            scope._toolsSeq = (scope._toolsSeq || 0) + 1;
            if (scope.closeOpenEditors) scope.closeOpenEditors();
            if (scope.closeHudEditor) scope.closeHudEditor();
        }
        // Open settings remote: dev-only categories / tabs appear or vanish immediately.
        try {
            const fit = window.vfFitScope;
            if (fit && fit.refreshFxRemote) fit.refreshFxRemote();
        } catch (e) { /* ignore */ }
        const finishToggle = () => {
            this.rebuildVisibleMenu();
            if (this.selectedIndex >= this.menuItems.length) {
                this.selectedIndex = Math.max(0, this.menuItems.length - 1);
            }
            // Shift+C also toggles this mid-combat (see js/ui/hud-layout-editor.js, bindGlobalToggle),
            // where the start screen's own overlay DOM isn't even attached/visible — a full
            // createStartScreenUI() rebuild there is pure wasted work (innerHTML='' + rebuilding the
            // whole menu tree) and is exactly what made toggling devMode feel slow. Only rebuild it
            // when it's actually on screen to look at.
            if (this.visible) this.createStartScreenUI();
            // Dev-only tabs + tutorial-locked area nav: patch chrome only (no full rebuild).
            if (typeof homeStationUI !== 'undefined' && homeStationUI.isVisible) {
                if (!homeStationUI.statusMsg) {
                    homeStationUI.statusMsg = this.devMode
                        ? 'DEV MODE ON — NAV + COMPONENTS + LAYOUT UNLOCKED'
                        : 'DEV MODE OFF';
                }
                if (homeStationUI.syncDevModeChrome) {
                    homeStationUI.syncDevModeChrome();
                } else if (homeStationUI.createUI) {
                    homeStationUI._hsShellReady = false;
                    homeStationUI._softBodyCache = null;
                    homeStationUI._softAreaId = null;
                    homeStationUI.createUI();
                }
            }
            // Overlay create flow (openProfileCreate) is not remounted by createStartScreenUI;
            // refresh so later steps pick up / drop the DevMode faction swatches without
            // resetting pendingFaction.
            if (typeof profileSelectionManager !== 'undefined'
                && profileSelectionManager.isVisible
                && profileSelectionManager.mode === 'create'
                && !this.showProfiles
                && profileSelectionManager.createUI) {
                profileSelectionManager.createUI();
            }
            // First-run onboarding sits above a hidden start screen — remount so swatches /
            // pilot chrome pick up DevMode without resetting the current step.
            if (typeof onboardingManager !== 'undefined'
                && onboardingManager.isVisible
                && onboardingManager.createUI) {
                onboardingManager.createUI();
            }
            try {
                window.dispatchEvent(new CustomEvent('vf-bezel-tools-sync', { detail: { devToggle: true } }));
            } catch (e) { /* ignore */ }
            // Combat Q/E weapon-fill cheat must not stick after DevMode is off.
            if (!this.devMode && typeof bulletManager !== 'undefined'
                && bulletManager.clearDevWeaponFill) {
                bulletManager.clearDevWeaponFill();
            }
        };
        // Switch the chrome at once; editors (layout / component / asset-gen) live in the lazy bundle
        // and only need a second tool sync when they arrive.
        finishToggle();
        if (this.devMode && typeof ensureVfEditors === 'function') {
            ensureVfEditors(() => {
                if (this.devMode) window.dispatchEvent(new CustomEvent('vf-bezel-tools-sync', { detail: { devToggle: true } }));
            });
        }
        return this.devMode;
    },

    isMenuItemVisible(itemId) {
        // Already inside the station modal — STATION entry is redundant.
        if (itemId === 'STATION') {
            return !(this.embeddedMode || this.overlayMode);
        }
        // PROFILES too: it is how a first pilot gets created or picked.
        if (itemId === 'PROFILES' || itemId === 'SETTINGS' || itemId === 'ASSETS' || itemId === 'CREDITS' || itemId === 'GALAXIES') {
            return true;
        }
        if (this.devMode) return true;
        return false;
    },

    isExploreItemVisible(itemId) {
        if (this.devMode) return true;
        if (typeof profileManager === 'undefined' || !profileManager.hasActiveProfile()) return false;
        if (itemId === 'SHIPS') return profileManager.hasDiscovered('ships');
        if (itemId === 'PLANETS') return profileManager.hasDiscovered('planets');
        if (itemId === 'ENEMIES') return profileManager.hasDiscovered('enemies');
        if (itemId === 'FACTIONS') return profileManager.hasDiscovered('factions');
        if (itemId === 'EVENTS') return profileManager.hasDiscovered('events');
        if (itemId === 'WEAPONS') return profileManager.hasDiscovered('weapons');
        if (itemId === 'ABILITIES') return profileManager.hasDiscovered('abilities');
        if (itemId === 'DEFENSE SYSTEMS') return profileManager.hasDiscovered('defenses');
        if (itemId === 'ENERGY SYSTEMS') return profileManager.hasDiscovered('energy');
        if (itemId === 'COMPONENTS') {
            return profileManager.hasDiscovered('weapons')
                || profileManager.hasDiscovered('abilities')
                || profileManager.hasDiscovered('defenses');
        }
        return false;
    },

    rebuildVisibleMenu() {
        this.visibleMenuClusters = this.menuClusters.map((cluster) => {
            const items = cluster.items.filter((entry) => this.isMenuItemVisible(entry.id));
            return { id: cluster.id, label: cluster.label, items: items };
        }).filter((cluster) => cluster.items.length > 0);

        this.menuItems = this.visibleMenuClusters.reduce((acc, cluster) => {
            return acc.concat(cluster.items.map((item) => item.id));
        }, []);
    },

    get planets() {
        if (typeof planetSelectionManager !== 'undefined') {
            return planetSelectionManager.planets;
        }
        return [];
    },

    hasActiveProfile() {
        return typeof profileManager !== 'undefined' && profileManager.hasActiveProfile();
    },

    hasAnyProfiles() {
        return typeof profileManager !== 'undefined'
            && typeof profileManager.getProfiles === 'function'
            && profileManager.getProfiles().length > 0;
    },

    isMenuItemLocked(itemId) {
        if (itemId === 'PROFILES') return !this.hasAnyProfiles();
        return false;
    },

    /** Hub after leave/quit: Station when profile loaded, else start menu. */
    returnToHub(options) {
        const opts = options || {};
        if (this.hasActiveProfile()) {
            const open = () => {
                if (typeof homeStationUI === 'undefined') {
                    this.show(Object.assign({}, opts, { forceMenu: true }));
                    return;
                }
                this.hide();
                homeStationUI.show(opts);
            };
            if (typeof homeStationUI === 'undefined' && typeof window.ensureVfStation === 'function') {
                window.ensureVfStation(() => open());
                return;
            }
            open();
            return;
        }
        this.show(Object.assign({}, opts, { forceMenu: true }));
    },

    isOverlayOpen() {
        return !!(this.overlayMode && this.visible && this.overlayEl);
    },

    isEmbeddedOpen() {
        return !!(this.embeddedMode && this.visible && this.embeddedHost);
    },

    isStationMenuContext() {
        return this.isOverlayOpen() || this.isEmbeddedOpen();
    },

    getUIHost() {
        if (this.embeddedMode && this.embeddedHost) {
            return this.embeddedHost;
        }
        if (this.overlayMode && this.overlayEl) {
            return this.overlayEl.querySelector('.hs-main-menu-host') || this.overlayEl;
        }
        return document.getElementById('startScreen');
    },

    show(options) {
        const opts = options || {};

        if (opts.asOverlay) {
            // With profile: embed menu as station tab (no separate overlay BG).
            if (!this.hasActiveProfile()) {
                this.show(Object.assign({}, opts, { asOverlay: false, forceMenu: true }));
                return;
            }
            if (typeof homeStationUI !== 'undefined') {
                if (!homeStationUI.isVisible) {
                    homeStationUI.show({
                        skipPersist: opts.skipPersist,
                        tab: opts.tab,
                        shopCategory: opts.shopCategory
                    });
                }
                homeStationUI.openMainMenuOverlay({
                    force: true,
                    showSettings: !!opts.showSettings,
                    showCredits: !!opts.showCredits,
                    skipPersist: !!opts.skipPersist
                });
                return;
            }
            this.showOverlay(opts);
            return;
        }

        // Profile loaded → Station is the hub; fullscreen start menu only without profile.
        if (!opts.forceMenu && this.hasActiveProfile()) {
            const openStation = () => {
                if (typeof homeStationUI === 'undefined') {
                    this.show(Object.assign({}, opts, { forceMenu: true }));
                    return;
                }
                this.hide();
                const startScreen = document.getElementById('startScreen');
                if (startScreen) startScreen.classList.add('hidden');
                homeStationUI.show({
                    skipPersist: opts.skipPersist,
                    tab: opts.tab,
                    shopCategory: opts.shopCategory,
                    onClose: opts.onClose
                });
            };
            if (typeof homeStationUI === 'undefined' && typeof window.ensureVfStation === 'function') {
                window.ensureVfStation(() => openStation());
                return;
            }
            if (typeof homeStationUI !== 'undefined') {
                openStation();
                return;
            }
        }

        this.hideEmbedded();
        this.teardownOverlay();
        this.overlayMode = false;
        this.visible = true;
        this.rebuildVisibleMenu();
        // Restore menu theme before baking icon data-URLs (context theme may still be active after gameplay)
        if (typeof themeContextManager !== 'undefined') {
            themeContextManager.restoreAppTheme();
            if (this.settingsItems && this.settingsItems[0] && this.settingsItems[0].type === 'palette') {
                this.settingsItems[0].value = themeContextManager.getAppTheme();
            }
            this.syncSecondBaseSettingValue();
        }
        const startScreen = document.getElementById('startScreen');
        if (startScreen) startScreen.classList.remove('hidden');
        this.createStartScreenUI();
        if (typeof soundManager !== 'undefined' && soundManager.startMenuMusic) {
            soundManager.startMenuMusic();
        }
        const skipPersist = opts.skipPersist;
        if (!skipPersist && typeof menuStateManager !== 'undefined') {
            if (this.showSettings) menuStateManager.setScreen('settings');
            else if (this.showCredits) menuStateManager.setScreen('credits');
            else menuStateManager.setScreen('start');
        }
    },
});
