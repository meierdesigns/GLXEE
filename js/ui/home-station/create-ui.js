"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    createUI() {
        const previousTab = this._softBodyTab;
        this._tabFade?.cancel();
        this._tabFade = null;
        this._uiGen = (this._uiGen || 0) + 1;
        // Drop station column RO before any body park/wipe so a 0×0 callback
        // cannot rewrite grid-template-columns mid-Esc menu toggle.
        if (this.disconnectStationColumnResize) this.disconnectStationColumnResize();
        // Restore the hangar inventory-panel toggle before the first render/draw, not on
        // DOMContentLoaded (too late: it raced createUI()'s own first call on refresh, so
        // drawHangarBay() fit the ship as if the panel were closed even though it reopened).
        if (!this._bayInvRestored) {
            this._bayInvRestored = true;
            try {
                if (localStorage.getItem('vf_hs_bay_inv') === '1') this._bayInv = true;
                const fl = localStorage.getItem('vf_hs_bay_inv_filter');
                if (fl) this._bayInvFilter = fl;
                const invW = parseInt(localStorage.getItem('vf_hs_bay_inv_w'), 10);
                if (invW) this._hangarInvW = `${invW}px`;
            } catch (err) { /* ignore */ }
        }
        // The TRAVEL tab is a page listing the galaxies; the planet map still opens its own travel modal.
        if (this._travelKey) {
            document.removeEventListener('keydown', this._travelKey, true);
            this._travelKey = null;
        }
        if (this.tab !== 'play') {
            this._travelModal = false;
            this._armPlayOnMount = false;
        }
        // A rebuild replaces the body, so an embedded WIKI viewer ends here.
        if (this._embeddedViewer) this.closeEmbeddedViewer();
        // Trading-post modal owns overlay while open — restore HS shell first.
        if (this.restoreTradingPostHomeOverlay) this.restoreTradingPostHomeOverlay();
        // Leaving PLAY while docked closes the trader modal.
        if (this.tab !== 'play' && this._tpsModalOpen && this.undockTradingPost) {
            this.undockTradingPost();
        }
        this.stopHangarPreview();
        const scrollState = this.captureScrollState();
        if (this._keyHandler) {
            document.removeEventListener('keydown', this._keyHandler);
            this._keyHandler = null;
        }

        const profile = this.getProfile();
        const reuse = !!this.overlay && this.overlay.isConnected;
        if (!reuse) {
            if (this.overlay) this.overlay.remove();
            this.overlay = document.createElement('div');
            this.overlay.className = 'profile-selection-overlay home-station-overlay';
            this._hsShellReady = false;
        } else {
            this.overlay.className = 'profile-selection-overlay home-station-overlay';
        }
        this.overlay.dataset.hsTab = this.tab || 'station';
        this.applyFactionTheme();
        // Delegated on the overlay root itself (idempotent, guarded inside), so it's
        // live from the first frame regardless of which tab-render path runs below —
        // unlike binding it per-tab after the body swap, which could race a soft/
        // cached re-render that skips rebinding.
        this.bindShipSlotDotHoverHighlight();

        // Soft tab switch: keep header/shell, only swap .hs-body (H10 — full setOverlayHtml was ~70–100ms).
        if (profile && this._hsShellReady && this._trySoftTabSwitch(profile, scrollState)) {
            return;
        }

        if (!profile) {
            this.overlay.dataset.hsTab = 'station';
            this.setOverlayHtml(`
                <div class="profile-selection-content home-station-content vf-glass">
                    <div class="hs-header">
                        <div class="hs-topbar">
                            <span class="hs-home-label">HOME STATION</span>
                            <span class="hs-topbar-spacer"></span>
                            <div class="hs-topbar-actions">
                                <button type="button" class="hs-menu-btn" id="hsMenu" aria-label="Menu" title="Menu" data-nav-item>${this.menuButtonHtml()}</button>
                            </div>
                        </div>
                    </div>
                    <p class="hs-empty">NO ACTIVE PROFILE</p>
                    <div class="profile-selection-instructions"><p>ESC Menu</p></div>
                </div>`);
            if (!reuse) document.body.appendChild(this.overlay);
            this.overlay.querySelector('#hsMenu').addEventListener('click', () => this.openMainMenuOverlay());
            this.bindKeyNav();
            this.refreshFocus();
            if (typeof VFBgMouseParallax !== 'undefined' && VFBgMouseParallax.refresh) {
                VFBgMouseParallax.refresh();
            }
            return;
        }

        this.clampTabToUnlockedAreas();
        const built = this._buildTabBody(profile);
        const { body, bodyClass, isPlay, isMenu, hideTabsForTutorial } = built;

        this.unmountMenuTab();
        this.unmountPlayTab();
        // Tabs with no separate "tabs vs content" browsing step land directly on
        // interactive content (mouse clicks work regardless of nav level), so they
        // must never sit dimmed at the default .hs-nav-tabs opacity like station.
        const undimmedTabs = ['hangar', 'shop', 'upgrade', 'missions', 'craft', 'travel', 'explorations', 'factions', 'ffleet', 'ftrade', 'fcontracts'];
        const modeClass = undimmedTabs.indexOf(this.tab) !== -1 ? ` hs-mode-${this.tab}` : '';
        this.setOverlayHtml(`
            <div class="vf-browser-shell vf-glass">
              <div class="profile-selection-content home-station-content hs-nav-tabs${this.tab === 'station' ? ' hs-mode-station' : ''}${isPlay ? ' hs-mode-play' : ''}${isMenu || this.isMenuRowTab() ? ' hs-mode-menu' : ''}${modeClass}">
                <div class="hs-header hs-header-split">
                    <div class="hs-pilot-card">
                        <span class="hs-pilot-crest" aria-hidden="true">${this.factionCrestHtml(profile, 'card')}</span>
                        <div class="hs-pilot-info">
                            <p class="hs-profile hs-pilot-name">${profile.name}</p>
                        </div>
                    </div>
                    ${this.renderPlayLaunch()}
                    <div class="hs-header-main">
                        <div class="hs-topbar">
                            <div class="hs-tabs${hideTabsForTutorial ? ' hs-tabs-hidden' : ''}">
                                ${hideTabsForTutorial ? '' : this.renderTabs()}
                            </div>
                        </div>
                    </div>
                    <!-- Wallet card right of both navbars: resources + logout. -->
                    <div class="hs-wallet-card">
                        <div class="hs-wallet-res hs-pilot-res">${this.renderCreditsBar(profile.resources, profile)}</div>
                        ${typeof vfFullscreen !== 'undefined' ? vfFullscreen.buttonHtml('hs-logout-btn hs-fullscreen-btn', 'hsFullscreen') : ''}
                        <button type="button" class="hs-logout-btn" id="hsLogout" aria-label="Logout" data-nav-item>
                            <span class="hs-logout-icon" aria-hidden="true">${this.iconHtml('hsLogout', 32, 'hs-tab-pixel', false)}</span>
                        </button>
                    </div>
                </div>
                <!-- Sub-nav opens the content area, under the active index-card tab. -->
                ${this.renderAreaSubnav()}
                <div class="${bodyClass}">${body}</div>
                ${this.renderResourceBuyModal(profile)}
              </div>
            </div>
            <label class="hs-frame-ui-scale" for="hsFrameUiScale">
                <span>GUI</span>
                <input type="range" id="hsFrameUiScale" min="50" max="125" step="5" value="${typeof uiAppearanceManager !== 'undefined' ? uiAppearanceManager.uiScale : '75'}" aria-label="GUI scale">
                <output id="hsFrameUiScaleValue">${typeof uiAppearanceManager !== 'undefined' ? uiAppearanceManager.uiScale : '75'}%</output>
            </label>`);
        if (!reuse) {
            this.overlay.classList.add('vf-menu-enter');
            document.body.appendChild(this.overlay);
        }
        this._softBodyCache = null;
        this._softBodyTab = null;
        this._finishTabMount(scrollState, { bindChrome: true });
        if (reuse && previousTab && previousTab !== this.tab) this.fadeStationContent(this.overlay.querySelector('.hs-body'));
        this._hsShellReady = true;
        this._softBodyTab = this.tab;
        this._hsHubAreasUnlocked = (!!this.isHubAreasProgressUnlocked() ? '1' : '0')
            + ((typeof startScreenManager !== 'undefined' && startScreenManager.devMode) ? 'D' : '');
        this._syncTabsUnlockReveal(this.overlay.querySelector('.hs-tabs'), hideTabsForTutorial);
    },

    /**
     * Never blank the whole navbar — LAUNCH + STATION stay. Hangar/Factions/Wiki
     * are filtered per-area in renderAreaTabs once a planet is cleared.
     */
    shouldHideTabsForTutorial(profile) {
        return false;
    },

    /**
     * Shift+C: refresh only nav chrome (area tabs + subnav). Keeps the shell
     * and active body so toggling dev mode stays cheap (~DOM patch, no rebuild).
     */
    /** Keep the header LAUNCH button present across soft tab switches; only sync active state. */
    _syncPlayLaunchButton(content) {
        let playBtn = content.querySelector('.hs-header-split > [data-play-launch]');
        if (!playBtn) {
            const header = content.querySelector('.hs-header');
            const headerMain = header && header.querySelector('.hs-header-main');
            if (header && headerMain) {
                const wrap = document.createElement('div');
                wrap.innerHTML = this.renderPlayLaunch();
                const el = wrap.firstElementChild;
                if (el) {
                    header.insertBefore(el, headerMain);
                    el.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        this.launchPlay();
                    });
                    playBtn = el;
                }
            }
        }
        if (playBtn) {
            playBtn.classList.toggle('active', this.tab === 'play');
            playBtn.classList.toggle('holo-on', this.holoJustOn('play', this.tab === 'play'));
        }
    },

    syncDevModeChrome() {
        if (!this.isVisible || !this.overlay) return;
        const content = this.overlay.querySelector('.vf-browser-shell .home-station-content')
            || this.overlay.querySelector('.home-station-content');
        if (!content) return;
        // Leaving a gated area while disabling dev mode: hop back to PLAY.
        if (this.clampTabToUnlockedAreas()) {
            this.createUI();
            return;
        }
        this._syncPlayLaunchButton(content);
        const profile = this.getProfile();
        const hide = this.shouldHideTabsForTutorial(profile);
        const tabsWrap = content.querySelector('.hs-tabs');
        if (tabsWrap) {
            tabsWrap.classList.toggle('hs-tabs-hidden', !!hide);
            // Keep prev hub sig so locked preview tabs can animate out/in.
            this._syncHubAreaTabs(content, tabsWrap, hide);
            this._syncTabsUnlockReveal(tabsWrap, hide);
        }
        const bodyEl = Array.from(content.children).find((el) => el.classList && el.classList.contains('hs-body'));
        // Force subnav rebuild so COMPONENTS / LAYOUT appear or vanish.
        this._softAreaId = null;
        if (this._syncSoftNavChrome(content, bodyEl, hide)) {
            const sub = content.querySelector(':scope > .hs-subnav');
            if (sub) this._bindSoftTabButtons(sub);
        }
        if (this.statusMsg && this.showStatusToast) {
            this.showStatusToast(this.statusMsg);
            this.statusMsg = '';
        }
    },

    /** First-planet unlock: when the nav tabs flip from hidden to shown, play a reveal animation. */
    _syncTabsUnlockReveal(tabsWrap, hideTabsForTutorial) {
        if (!tabsWrap) return;
        if (!this._hsTabsRevealInit) {
            this._hsTabsRevealInit = true;
            this._hsTabsWereHidden = !!hideTabsForTutorial;
            return;
        }
        if (!hideTabsForTutorial && this._hsTabsWereHidden) {
            if (!tabsWrap.firstElementChild) tabsWrap.innerHTML = this.renderTabs();
            tabsWrap.classList.add('hs-tabs-reveal');
            tabsWrap.addEventListener('animationend', () => tabsWrap.classList.remove('hs-tabs-reveal'), { once: true });
        }
        this._hsTabsWereHidden = !!hideTabsForTutorial;
    },

    /**
     * Rebuild area buttons when Hangar/Factions/Wiki unlock after a planet clear
     * (soft switches otherwise only patch active classes on existing buttons).
     * Dev-mode preview of locked areas animates in/out on Shift+C.
     */
    _syncHubAreaTabs(content, tabsWrap, hideTabsForTutorial) {
        if (!tabsWrap || hideTabsForTutorial) return;
        const progress = !!this.isHubAreasProgressUnlocked();
        const dev = !!(typeof startScreenManager !== 'undefined' && startScreenManager.devMode);
        const sig = (progress ? '1' : '0') + (dev ? 'D' : '');
        const prev = this._hsHubAreasUnlocked;
        const needRebuild = (prev === undefined) ? !tabsWrap.firstElementChild
            : (prev !== sig || !tabsWrap.firstElementChild);
        if (!needRebuild) {
            this._hsHubAreasUnlocked = sig;
            return;
        }

        const wasDevPreview = typeof prev === 'string' && prev.indexOf('D') !== -1 && prev.charAt(0) !== '1';
        const nowDevPreview = !progress && dev;
        const reduceMotion = !!(typeof matchMedia === 'function'
            && matchMedia('(prefers-reduced-motion: reduce)').matches);

        // Dev OFF while still gated: play exit on the italic locked cards, then rebuild.
        if (wasDevPreview && !nowDevPreview && !progress && !reduceMotion) {
            const locked = Array.from(tabsWrap.querySelectorAll('.hs-area-btn.is-locked'));
            if (locked.length) {
                if (!this._hsHubAnimGen) this._hsHubAnimGen = 0;
                const gen = ++this._hsHubAnimGen;
                this._hsHubAreasUnlocked = sig;
                locked.forEach((btn) => {
                    btn.classList.add('hs-area-lock-out');
                    btn.setAttribute('aria-hidden', 'true');
                    btn.tabIndex = -1;
                });
                let finished = false;
                const finish = () => {
                    if (finished || gen !== this._hsHubAnimGen) return;
                    finished = true;
                    this._applyHubAreaTabsHtml(tabsWrap, {
                        revealProgress: false,
                        lockIn: false
                    });
                };
                locked.forEach((btn) => btn.addEventListener('animationend', finish, { once: true }));
                clearTimeout(this._hsHubAnimTimer);
                this._hsHubAnimTimer = setTimeout(finish, 320);
                this._softAreaId = null;
                return;
            }
        }

        this._hsHubAreasUnlocked = sig;
        this._applyHubAreaTabsHtml(tabsWrap, {
            revealProgress: typeof prev === 'string' && prev.charAt(0) !== '1' && progress,
            lockIn: nowDevPreview && !wasDevPreview && !reduceMotion
        });
    },

    _applyHubAreaTabsHtml(tabsWrap, opts) {
        if (!tabsWrap) return;
        tabsWrap.innerHTML = this.renderTabs();
        if (opts && opts.revealProgress) {
            tabsWrap.classList.add('hs-tabs-reveal');
            tabsWrap.addEventListener('animationend', () => tabsWrap.classList.remove('hs-tabs-reveal'), { once: true });
        }
        if (opts && opts.lockIn) {
            tabsWrap.querySelectorAll('.hs-area-btn.is-locked').forEach((btn) => {
                btn.classList.add('hs-area-lock-in');
                btn.addEventListener('animationend', () => btn.classList.remove('hs-area-lock-in'), { once: true });
            });
        }
        this._bindSoftTabButtons(tabsWrap);
        tabsWrap.querySelectorAll('[data-open-menu]').forEach((menuBtn) => {
            if (menuBtn.dataset.vfSoftBound === '1') return;
            menuBtn.dataset.vfSoftBound = '1';
            menuBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.openMainMenuOverlay(this.menuButtonOpts(menuBtn));
            });
        });
        this._softAreaId = null;
    },

    /** Ship shown in the OWNED SHIPS card (one tab per owned ship). */
    _activeShipTab(owned) {
        if (!owned || !owned.length) return '';
        if (owned.indexOf(this._ownedShipTab) === -1) this._ownedShipTab = owned[0];
        return this._ownedShipTab;
    },

    _shipTabsHtml(owned) {
        if (!owned || !owned.length) return '';
        const act = this._activeShipTab(owned);
        const name = (id) => {
            let n = id;
            try { const c = shipConfigManager.getConfig(id); n = (c && (c.name || c.label)) || id; } catch (e) { /* id */ }
            return String(n).toUpperCase().replace(/</g, '&lt;');
        };
        return `<div class="hs-ship-tabs" role="tablist">${owned.map((id) =>
            `<button type="button" class="hs-ship-tab${id === act ? ' active' : ''}" role="tab" aria-selected="${id === act}" data-ship-tab="${id}" data-nav-item>${name(id)}</button>`).join('')}</div>`;
    },

    /** Build tab body HTML + chrome flags shared by hard and soft createUI paths. */
    _buildTabBody(profile) {
        const stats = (typeof profileManager !== 'undefined')
            ? profileManager.getStationStats(profile)
            : { shipSlots: 2 };
        const owned = profile.ownedShipIds || [];
        // Each owned ship is one card: ship info left, Ship Storage grid right (stacks when narrow).
        const emptyShipSlots = Math.max(0, (Number(stats.shipSlots) || 0) - owned.length);
        const emptyShipCards = Array.from({ length: emptyShipSlots }, () =>
            `<tbody class="hs-ship-card is-empty-slot"><tr class="hs-ship-empty-row"><td colspan="4">` +
            `<div class="hs-ship-empty-slot" data-ui-tip="FREE SHIP SLOT — BUY A SHIP IN THE SHOP">` +
            `${this.iconHtml('hsShip', 24, 'hs-pixel', false)}<span>EMPTY SHIP SLOT</span></div></td></tr></tbody>`).join('');
        const ownedHtml = owned.length
            ? `<table class="hs-ship-table">${owned.filter((id) => id === this._activeShipTab(owned)).map((id) => {
                const row = this.renderShipTableRow(id, 'hs-ship-thumb-owned', '',
                    `<button type="button" class="hs-ship-icon-btn hs-ship-hangar-badge" data-open-hangar="${id}" data-nav-item data-ui-tip="EDIT ANATOMY" aria-label="Edit ship anatomy">` +
                    `${this.iconHtml('hsHangar', 20, 'hs-pixel hs-pixel-20', false)}</button>`);
                const storageRow = `<tr class="hs-ship-storage-row"><td colspan="4">` +
                    `<div class="hs-row">${this.renderBayShipInventoryGrid ? this.renderBayShipInventoryGrid(profile, id) : this.renderShipStorage(profile, id)}</div>` +
                    `</td></tr>`;
                return `<tbody class="hs-ship-card">${row}${storageRow}</tbody>`;
            }).join('')}</table>`
            : this.emptyHtml('hsShip', 'NO SHIPS OWNED');
        const slotsLabel = `${owned.length}/${stats.shipSlots}`;

        let body = '';
        if (this.tab === 'menu') {
            body = `<div class="hs-menu-host" id="hsMenuHost"></div>`;
        } else if (this.tab === 'shop') {
            body = this.renderShopTab(profile);
        } else if (this.tab === 'missions') {
            body = this.renderMissionsTab(profile);
        } else if (this.tab === 'craft') {
            body = this.renderCraftTab(profile);
        } else if (this.tab === 'hangar') {
            body = this.renderHangarTab(profile);
        } else if (this.tab === 'upgrade') {
            body = this.renderUpgradeTab(profile);
        } else if (this.tab === 'travel') {
            body = this.renderTravelTab(profile);
        } else if (this.tab === 'explorations') {
            body = this.renderExplorationsTab(profile);
        } else if (this.tab === 'factions') {
            body = this.renderFactionsTab(profile);
        } else if (this.tab === 'ffleet') {
            body = this.renderFactionFleetTab(profile);
        } else if (this.tab === 'ftrade') {
            body = this.renderFactionTradeTab(profile);
        } else if (this.tab === 'fcontracts') {
            body = this.renderFactionContractsTab(profile);
        } else if (this.tab === 'play') {
            body = this.renderPlayTab(profile);
        } else {
            body = `
                <div class="hs-station-grid">
                    <div class="hs-station-cover" aria-label="Home station">
                        <div class="hs-station-cover-image"></div>
                        <div class="hs-station-cover-faction" aria-hidden="true"></div>
                        <div class="hs-station-cover-scanline"></div>
                        <div class="hs-station-cover-crest" aria-hidden="true">${this.factionCrestHtml(profile, 'banner')}</div>
                        <div class="hs-station-cover-caption">
                            <span class="hs-station-cover-kicker">HOME STATION // STORAGE</span>
                            <strong>STATION STORAGE</strong>
                        </div>
                    </div>
                    <div class="hs-panel hs-panel-stack hs-panel-parts hs-panel-ships hs-panel-storage${this.stationLayoutSideBySide() ? ' is-side-by-side' : ''}">
                        <button type="button" class="hs-panel-layout-toggle" data-station-layout-toggle aria-pressed="${this.stationLayoutSideBySide()}" aria-label="Switch layout" data-ui-tip="SWITCH LAYOUT">⇄</button>
                        <section class="hs-station-section" data-station-section="storage">
                            ${this.panelTitle('hsCraft', 'STATION STORAGE · ' + this.stationStorageLabel(profile))}
                            <div class="hs-row hs-station-storage-row">${this.renderStationStorage(profile)}</div>
                        </section>
                        <section class="hs-station-section" data-station-section="ships">
                            ${this.panelTitle('hsShip', 'OWNED SHIPS · ' + slotsLabel, this._shipTabsHtml(owned))}
                            ${profileManager.shopAmmoBarHtml('home-station', this._activeShipTab(owned))}
                            <div class="hs-row hs-ship-row">${ownedHtml}</div>
                        </section>
                    </div>
                    <div class="hs-panel hs-panel-chambers">
                        ${this.panelTitle('hsStores', 'STATION STORES')}
                        <div class="hs-row">${this.renderResourceChambers(profile)}</div>
                        ${this.renderStoreUpgrades(profile)}
                    </div>
                </div>`;
        }

        const hideTabsForTutorial = this.shouldHideTabsForTutorial(profile);
        const isPlay = this.tab === 'play';
        const isMenu = this.tab === 'menu';
        const bodyClass = isPlay ? 'hs-body hs-body-play' : (isMenu ? 'hs-body hs-body-menu' : 'hs-body');
        return { body, bodyClass, isPlay, isMenu, hideTabsForTutorial };
    },

    /**
     * Soft tab switch: keep shell/header, swap .hs-body + tab/subnav chrome only.
     * Avoids full setOverlayHtml (~70–100ms) on every LAUNCH↔STATION↔HANGAR hop.
     */
    _softBodyFingerprint(profile) {
        if (!profile) return '';
        const res = profile.resources || {};
        return [
            this.tab,
            profile.activeShipId || '',
            profile.credits != null ? profile.credits : (res.credits || 0),
            ...['scrap', 'ore', 'crystal', 'voltex'].map((id) => res[id] || 0),
            (profile.ownedShipIds || []).length,
            this.upgradeSubTab || '',
            this.shopCategory || '',
            this.visitPostId || '',
            this.hangarShipId || ''
        ].join('|');
    },

    _parkSoftBody(bodyEl, leavingTab) {
        // Hangar owns a live canvas + ResizeObservers — parking it across Esc
        // menu toggles left stale rAFs sizing a detached viewport (layout trash).
        // Those tabs must still empty the body: otherwise a later soft restore
        // of STATION (appendChild of the parked frag) stacks under leftover
        // hangar DOM and the UI "stays in hangar".
        if (!bodyEl || !leavingTab) return;
        if (leavingTab === 'play' || leavingTab === 'menu' || leavingTab === 'hangar') {
            bodyEl.innerHTML = '';
            return;
        }
        if (!this._softBodyCache) this._softBodyCache = Object.create(null);
        const frag = document.createDocumentFragment();
        while (bodyEl.firstChild) frag.appendChild(bodyEl.firstChild);
        this._softBodyCache[leavingTab] = {
            frag,
            className: bodyEl.className,
            fp: this._softBodyParkFp || ''
        };
    },

    _restoreSoftBody(bodyEl, profile) {
        const cache = this._softBodyCache && this._softBodyCache[this.tab];
        if (!cache) return false;
        const fp = this._softBodyFingerprint(profile);
        if (cache.fp && cache.fp !== fp) {
            delete this._softBodyCache[this.tab];
            return false;
        }
        bodyEl.className = cache.className;
        bodyEl.appendChild(cache.frag);
        delete this._softBodyCache[this.tab];
        return true;
    },

    _trySoftTabSwitch(profile, scrollState) {
        // syncNavZone swaps hs-nav-tabs/sub/content — do not require hs-nav-tabs.
        const content = this.overlay && (
            this.overlay.querySelector('.vf-browser-shell .home-station-content')
            || this.overlay.querySelector('.home-station-content')
        );
        if (!content) return false;
        const bodyEl = Array.from(content.children).find((el) => el.classList && el.classList.contains('hs-body'));
        if (!bodyEl) return false;

        const leavingTab = this._softBodyTab || null;
        // Menu open/close must hard-remount the shell. Soft-parking the station
        // body kept its column ResizeObserver alive on a detached grid (0×0),
        // which rewrote grid-template-columns and left cover/panels destroyed
        // after Esc left the menu.
        if (leavingTab === 'menu' || this.tab === 'menu') {
            this.disconnectStationColumnResize();
            this._softBodyCache = null;
            this._softBodyTab = null;
            this._hsShellReady = false;
            return false;
        }
        // Fingerprint uses this.tab — compute for the tab we are parking.
        if (leavingTab && leavingTab !== 'play' && leavingTab !== 'menu' && leavingTab !== 'hangar') {
            const cur = this.tab;
            this.tab = leavingTab;
            this._softBodyParkFp = this._softBodyFingerprint(profile);
            this.tab = cur;
        } else {
            this._softBodyParkFp = '';
            // Drop any stale hangar park from older builds / mid-session hot reload.
            if (leavingTab === 'hangar' && this._softBodyCache) {
                delete this._softBodyCache.hangar;
                // Equip/move/storage-position edits in Hangar don't touch any field the
                // fingerprint tracks (tab/activeShipId/credits/ownedShipIds.length/...), so a
                // parked STATION body would get restored stale on return — the OWNED SHIPS
                // card showing items in the positions they were in before the Hangar visit
                // ("nicht wie im Shipyard gesynced"). Drop it so Station always rebuilds fresh
                // after Hangar.
                delete this._softBodyCache.station;
            }
        }

        this.unmountMenuTab();
        this.unmountPlayTab();
        // Same-tab rerender (e.g. hangar SHIPS/PARTS/SLOTS): never restore the stale
        // parked DOM, rebuild the body so the new state shows.
        if (leavingTab === this.tab) {
            if (this._softBodyCache) delete this._softBodyCache[this.tab];
        } else {
            // Park leaving body DOM (keeps listeners) before wiping.
            this._parkSoftBody(bodyEl, leavingTab);
        }

        this.clampTabToUnlockedAreas();
        const cacheHit = this._restoreSoftBody(bodyEl, profile);
        let hideTabsForTutorial = this.shouldHideTabsForTutorial(profile);
        const isPlay = this.tab === 'play';
        const isMenu = this.tab === 'menu';
        if (!cacheHit) {
            const built = this._buildTabBody(profile);
            const { body, bodyClass } = built;
            hideTabsForTutorial = built.hideTabsForTutorial;
            bodyEl.className = bodyClass;
            bodyEl.innerHTML = body;
        }
        const undimmedTabs = ['hangar', 'shop', 'upgrade', 'missions', 'craft', 'travel', 'explorations', 'factions', 'ffleet', 'ftrade', 'fcontracts'];

        Array.from(content.classList).filter((c) => c.indexOf('hs-mode-') === 0).forEach((c) => content.classList.remove(c));
        if (this.tab === 'station') content.classList.add('hs-mode-station');
        if (isPlay) content.classList.add('hs-mode-play');
        if (isMenu || this.isMenuRowTab()) content.classList.add('hs-mode-menu');
        if (undimmedTabs.indexOf(this.tab) !== -1) content.classList.add('hs-mode-' + this.tab);

        const tabsWrap = content.querySelector('.hs-tabs');
        if (tabsWrap) tabsWrap.classList.toggle('hs-tabs-hidden', !!hideTabsForTutorial);
        this._syncHubAreaTabs(content, tabsWrap, hideTabsForTutorial);
        this._syncTabsUnlockReveal(tabsWrap, hideTabsForTutorial);

        // Sync active classes in place — full renderTabs()/subnav rebuild was costly.
        const subRebound = this._syncSoftNavChrome(content, bodyEl, hideTabsForTutorial);

        this._syncPlayLaunchButton(content);

        // Fresh body needs binds; cache hit already has listeners on parked nodes.
        if (!cacheHit) this._bindSoftBodyChrome(bodyEl);
        if (subRebound) {
            const sub = content.querySelector(':scope > .hs-subnav');
            if (sub) this._bindSoftTabButtons(sub);
        }
        this._finishTabMount(scrollState, { bindChrome: false, soft: true, bodyCached: cacheHit });
        if (bodyEl.isConnected && leavingTab && leavingTab !== this.tab) this.fadeStationContent(bodyEl);
        this._softBodyTab = this.tab;

        return true;
    },

    /** Fade only the incoming content, including when a parked tab is restored. */
    fadeStationContent(content) {
        const root = document.documentElement;
        if (!content?.animate || root.dataset.vfPerfAnim === 'off'
            || root.hasAttribute('data-vf-performance')
            || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        this._tabFade?.cancel();
        this._tabFade = content.animate([{ opacity: 0.86 }, { opacity: 1 }], {
            duration: 110,
            easing: 'ease-out'
        });
    },

    /** Update area/subnav active state; rebuild subnav only when the area changes. */
    _syncSoftNavChrome(content, bodyEl, hideTabsForTutorial) {
        if (hideTabsForTutorial) return false;
        const activeArea = this.getTabArea(this.tab);
        const onProfiles = this.tab === 'menu' && typeof startScreenManager !== 'undefined'
            && startScreenManager.embeddedMenuTab === 'profiles';
        const onMenu = this.isMenuRowTab() && !onProfiles;
        const areaId = activeArea ? activeArea.id
            : (onProfiles ? 'profiles' : (onMenu ? 'menu' : (this.tab === 'play' ? 'play' : null)));

        content.querySelectorAll('.hs-area-btn').forEach((btn) => {
            let on = false;
            if (btn.hasAttribute('data-menu-open-tab')) {
                on = onProfiles && btn.getAttribute('data-menu-open-tab') === 'profiles';
            } else if (btn.hasAttribute('data-open-menu')) {
                on = onMenu;
            } else if (btn.hasAttribute('data-area')) {
                on = !!(activeArea && btn.getAttribute('data-area') === activeArea.id);
            }
            btn.classList.toggle('active', on);
            btn.classList.remove('hs-anim-activate', 'holo-on', 'hs-anim-from-left', 'hs-anim-from-right');
            // Keep area → landing-tab cache hot across soft switches (stale data-tab
            // was sending clicks back to the area's ★ default, or worse).
            if (btn.hasAttribute('data-area') && typeof MENU_AREAS !== 'undefined'
                && typeof this.getAreaLandingTab === 'function') {
                const area = MENU_AREAS.find((a) => a.id === btn.getAttribute('data-area'));
                if (area && area.tabs && area.tabs.length) {
                    const pages = area.tabs.filter((id) => id !== 'play');
                    const land = this.getAreaLandingTab(area, pages) || pages[0] || area.tabs[0];
                    if (land) btn.setAttribute('data-tab', land);
                }
            }
        });
        content.querySelectorAll('.hs-home-btn[data-tab="station"]').forEach((btn) => {
            btn.classList.toggle('active', this.tab === 'station');
        });

        const areaChanged = this._softAreaId !== areaId;
        this._softAreaId = areaId;
        if (!areaChanged) {
            content.querySelectorAll('.hs-subnav [data-tab]').forEach((btn) => {
                btn.classList.toggle('active', btn.getAttribute('data-tab') === this.tab);
            });
            return false;
        }

        content.querySelectorAll(':scope > .hs-subnav').forEach((el) => el.remove());
        const subHtml = this.renderAreaSubnav();
        if (subHtml) {
            const tmp = document.createElement('div');
            tmp.innerHTML = subHtml;
            const subEl = tmp.firstElementChild;
            if (subEl) content.insertBefore(subEl, bodyEl);
        }
        return true;
    },

    _bindSoftTabButtons(scope) {
        if (!scope) return;
        scope.querySelectorAll('[data-tab]').forEach((btn) => {
            if (btn.dataset.vfSoftBound === '1') return;
            btn.dataset.vfSoftBound = '1';
            btn.addEventListener('click', () => {
                const next = btn.getAttribute('data-tab') || 'station';
                if (this.tab === 'menu' && next !== 'menu') {
                    this.unmountMenuTab();
                    this._menuOpts = null;
                    this._prevTab = null;
                }
                this.tab = next;
                this._resBuyModal = null;
                this.statusMsg = '';
                this.focusIndex = 0;
                this._navLevel = 'tabs';
                this.persistTab();
                this.createUI();
            });
        });
        // Menu sub-nav (SETTINGS / LAYOUT / CREDITS …) is rebuilt on a soft switch too.
        scope.querySelectorAll('[data-menu-tab]').forEach((btn) => {
            if (btn.dataset.vfSoftBound === '1') return;
            btn.dataset.vfSoftBound = '1';
            btn.addEventListener('click', () => {
                this.openMainMenuOverlay({ tab: btn.getAttribute('data-menu-tab') });
            });
        });
    },

    _bindSoftBodyChrome(bodyEl) {
        if (!bodyEl) return;
        bodyEl.querySelectorAll('[data-explore]').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.openExploration(btn.getAttribute('data-explore'));
            });
        });
        bodyEl.querySelectorAll('[data-tab]').forEach((btn) => {
            if (btn.dataset.vfSoftBound === '1') return;
            btn.dataset.vfSoftBound = '1';
            btn.addEventListener('click', () => {
                this.tab = btn.getAttribute('data-tab') || 'station';
                this._resBuyModal = null;
                this.statusMsg = '';
                this.focusIndex = 0;
                this._navLevel = 'tabs';
                this.persistTab();
                this.createUI();
            });
        });
    },

    /** Shared post-body mount: hangar/play/menu + focus/scroll. */
    _finishTabMount(scrollState, opts) {
        const soft = !!(opts && opts.soft);
        const bindChrome = !!(opts && opts.bindChrome);
        if (bindChrome) {
            this.bindEvents();
            const playBtn = this.overlay.querySelector('.hs-header-split > [data-play-launch]');
            if (playBtn) {
                playBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    this.launchPlay();
                });
            }
            this.bindControlsToggle();
            this.bindStationColumnResize();
            this.bindStationPanelToggles();
            this.syncTopbarResLayout();
            this.overlay.querySelectorAll('[data-open-menu]').forEach((menuBtn) => {
                menuBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    this.openMainMenuOverlay(this.menuButtonOpts(menuBtn));
                });
            });
        } else {
            // Soft path: only bind handlers the active tab's body needs.
            // Cached body DOM already has listeners from the prior visit.
            const t = this.tab;
            if (!(opts && opts.bodyCached)) {
                if (t === 'shop' || t === 'upgrade' || t === 'craft' || t === 'travel') this.bindShopEvents();
                // The station upgrade tree lives on the UPGRADE tab: its nodes need these handlers (tooltips, select, buy).
                if (t === 'station' || t === 'shop' || t === 'craft' || t === 'upgrade') this.bindStationEvents();
                if (t === 'station') this.bindShipSlotDotHoverHighlight();
                if (t === 'hangar') { this.bindHangarTabEvents(); this.bindStorageDragAndDrop(); }
                this.bindCapsuleEvents();
                // Touching empty slots connect on their own (re-renders itself once per merge).
                if (t === 'station' || t === 'hangar') { try { if (typeof physicalItem !== 'undefined' && physicalItem.autoMergeGrid && physicalItem.autoMergeGrid(this)) return; } catch (e) { /* never block the render */ } }
                // Storage grid is rebuilt on soft switch — reattach the 2-column resize grip.
                if (t === 'station') {
                    this.bindStationColumnResize();
                    this.bindStationPanelToggles();
                }
            }
            this.bindKeyNav();
        }
        this.moveHangarBayTools();
        if (this.statusMsg) {
            this.showStatusToast(this.statusMsg);
            this.statusMsg = '';
        }
        if (['factions', 'ffleet', 'ftrade', 'fcontracts'].indexOf(this.tab) !== -1) this.bindFactionEvents();
        this.restoreScrollState(scrollState);
        this.applyPendingFlash();
        // Buys from the trader call setStatus→createUI; remount the modal on top.
        if (this._tpsModalOpen && this.visitPostId && this.mountTradingPostModal) {
            this.mountTradingPostModal();
        }
        // Anatomy modal lives outside .hs-body; hard createUI wipes it — remount
        // while still on STATION, otherwise drop the stale flag.
        if (this._anatomyModalShipId && this.openShipAnatomyModal) {
            if (this.tab === 'station') {
                if (!this.overlay.querySelector('[data-anatomy-modal]')) {
                    this.openShipAnatomyModal(this._anatomyModalShipId);
                }
            } else {
                this.closeShipAnatomyModal({ skipRefresh: true });
            }
        }
        // Soft: defer focus walk + hint (was ~15–22ms) so body paints first.
        // Generation guard: a later createUI (Esc menu mash) invalidates these.
        const gen = this._uiGen;
        if (soft) {
            requestAnimationFrame(() => {
                if (gen !== this._uiGen) return;
                this.restoreNavFocus();
                if (this._focusExplore) {
                    this.focusExploreItem(this._focusExplore);
                    this._focusExplore = null;
                }
                this.syncNavHint();
            });
        } else {
            this.restoreNavFocus();
            if (this._focusExplore) {
                this.focusExploreItem(this._focusExplore);
                this._focusExplore = null;
            }
            this.syncNavHint();
        }
        if (this.tab === 'hangar') {
            this.setupHangarPanelResize();
            this.setupHangarInvResize();
            // Soft: hangar canvas draw was ~30–65ms on the click path.
            // Left-panel tabs (SHIPS / PARTS / SLOTS) bind right away so they
            // work even when the deferred frame is late or the draw throws.
            if (soft) {
                this.bindHangarPartsGrid();
                requestAnimationFrame(() => {
                    if (gen !== this._uiGen || this.tab !== 'hangar') return;
                    this.startHangarPreview();
                    this.drawHangarBay();
                    this.bindHangarSlotEvents();
                });
            } else {
                this.startHangarPreview();
                this.drawHangarBay();
                this.bindHangarSlotEvents();
                this.bindHangarPartsGrid();
            }
        } else {
            this.destroyHangarPanelResize();
            this.destroyHangarInvResize();
            this._hangarOpenSlot = null;
            if (this._hangarBayResizeObs) {
                this._hangarBayResizeObs.disconnect();
                this._hangarBayResizeObs = null;
            }
        }
        if (this.tab === 'missions') this.bindMissionEvents();
        if (this.tab === 'play') {
            if (soft) {
                // Paint the selected tab and loading state before building the map.
                requestAnimationFrame(() => requestAnimationFrame(() => {
                    if (gen === this._uiGen && this.tab === 'play' && this.overlay?.isConnected) this.mountPlayTab();
                }));
            } else {
                this.mountPlayTab();
            }
        }
        if (this.tab === 'menu') this.mountMenuTab(this._menuOpts);
        else if (this.isMenuRowTab() && typeof startScreenManager !== 'undefined') {
            const slot = this.overlay.querySelector('.hs-subnav-menu > .hs-settings-menu-slot');
            startScreenManager.mountSettingsMenuCategories(slot, null, (id) => {
                startScreenManager.requestedSettingsMenuCategory = id;
                this.openMainMenuOverlay({ tab: 'settings' });
            });
        }
        // Soft: defer ship thumbs + skip parallax (shell/bg unchanged) so the tab paints first.
        if (soft && this.tab === 'play') {
            /* play body has no ship thumbs */
        } else if (soft) {
            requestAnimationFrame(() => {
                if (gen !== this._uiGen) return;
                this.scheduleShipThumbs();
                this.bindShipSelectButtons();
            });
        } else {
            this.scheduleShipThumbs();
            this.bindShipSelectButtons();
            if (typeof VFBgMouseParallax !== 'undefined' && VFBgMouseParallax.refresh) {
                VFBgMouseParallax.refresh();
            }
        }
        if (soft) {
            requestAnimationFrame(() => {
                if (gen !== this._uiGen) return;
                this.syncTabDrop();
            });
        } else {
            this.syncTabDrop();
        }
        this.syncStationMusic();
    },

    /** Keep hub BGM matched to shop vs map vs menu tabs. */
    syncStationMusic() {
        if (typeof soundManager === 'undefined') return;
        if (this._tpsModalOpen) return;
        if (typeof inStageShop !== 'undefined' && inStageShop.isOpen) return;
        if (this.tab === 'shop') {
            if (soundManager.startShopMusic) {
                const planet = (typeof galaxyMapManager !== 'undefined' && galaxyMapManager.selectedPlanetId)
                    || 'mars';
                soundManager.startShopMusic(planet, { resume: 'menu' });
            }
            return;
        }
        if (this.tab === 'play'
            && typeof galaxyMapManager !== 'undefined'
            && galaxyMapManager.isVisible
            && soundManager.startMapMusic) {
            soundManager.startMapMusic(galaxyMapManager.selectedPlanetId || 'mars', { immediate: true });
            return;
        }
        // Station / ship / any other tab = calm hub track. Leave shop and map
        // motifs behind, otherwise they bleed into the other tabs.
        const ck = (typeof vfTrackerManager !== 'undefined' && vfTrackerManager.currentKey)
            ? String(vfTrackerManager.currentKey)
            : '';
        if (ck === 'shop' || ck.indexOf('shop:') === 0
            || ck === 'map' || ck.indexOf('map:') === 0 || ck.indexOf('map-void') === 0) {
            if (soundManager.startMenuMusic) soundManager.startMenuMusic({ hub: true });
        }
    },

    /**
     * Ship thumbs need graphicsManager.shipAssetLoader, which loads async and
     * may still be missing (or its part images still decoding) on first render.
     * Draw now and redraw a few times until the loader is ready.
     */
    scheduleShipThumbs() {
        clearTimeout(this._shipThumbTimer);
        let tries = 0;
        const run = () => {
            this.drawAreaThumbs();
            const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
            const ready = !!(loader && loader.loaded);
            tries += 1;
            if (tries < (ready ? 3 : 40)) this._shipThumbTimer = setTimeout(run, ready ? 400 : 250);
        };
        run();
    },

    /** SELECT buttons in the owned-ships table: make that ship the active one. */
    bindShipSelectButtons() {
        if (!this.overlay) return;
        this.overlay.querySelectorAll('[data-select-ship]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-select-ship');
                if (typeof profileManager === 'undefined') return;
                if (profileManager.setActiveShip) {
                    profileManager.setActiveShip(id);
                } else {
                    const p = profileManager.getActiveProfile();
                    if (!p) return;
                    p.activeShipId = id;
                    profileManager.save();
                }
                if (typeof shipConfigManager !== 'undefined') shipConfigManager.applyToRuntime(id);
                this.statusMsg = 'ACTIVE: ' + this.shipName(id);
                this.createUI();
            });
        });
        // Equipped-weapon icon under the ship stats: click opens the shortcut menu for that weapon.
        this.overlay.querySelectorAll('[data-weapon-key-slot]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.openWeaponKeyMenu(btn, btn.getAttribute('data-weapon-key-ship'), Number(btn.getAttribute('data-weapon-key-slot')));
            });
        });
        // Badge and ship thumb both open the floating anatomy modal.
        this.overlay.querySelectorAll('[data-open-hangar]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.openShipAnatomyModal(btn.getAttribute('data-open-hangar'));
            });
        });
    },

    focusExploreItem(kind) {
        if (!kind || !this.overlay) return;
        const list = this.getFocusables();
        const btn = this.overlay.querySelector(`[data-explore="${kind}"]`);
        const idx = btn ? list.indexOf(btn) : -1;
        if (idx >= 0) {
            this._navLevel = 'content';
            this.focusIndex = idx;
            this.refreshFocus();
            this.syncNavHint();
        }
    },

    launchPlay() {
        if (this.tab === 'menu') {
            this.unmountMenuTab();
            this._menuOpts = null;
            this._prevTab = null;
        }
        this.tab = 'play';
        this._navLevel = 'tabs';
        this._travelModal = false;
        this.statusMsg = '';
        this.focusIndex = 0;
        this.persistTab();
        this.createUI();
        if (!this.enterPlayMap()) this._armPlayOnMount = true;
    },

    renderPlayTab(profile) {
        return `<div class="hs-play-shell" id="hsPlayMount" data-nav-section="play"><div class="hs-play-loading" role="status">LOADING MAP…</div></div>`;
    },

    /**
     * Top bar too narrow for tabs + resources: the numbers first fold into a
     * compact grid, and only when that still doesn't fit move to their own
     * strip above the nav bar instead of squeezing the tabs.
     */
    /**
     * Index-card tabs: the active main tab's body runs down into the sub-nav.
     * CSS needs the exact gap between the two (--hs-tab-drop) so the tab's
     * side lines meet the sub-nav's border and cover it just under the tab.
     */
    syncTabDrop() {
        // The tab rows clip overflow, so the bridge between the active main
        // tab and the sub-nav is its own element on the station window.
        const measure = () => {
            const root = this.overlay && this.overlay.querySelector('.home-station-content');
            if (!root || !root.isConnected) return;
            let bridge = root.querySelector(':scope > .hs-tab-bridge');
            const btn = root.querySelector('.hs-area-btn.active');
            let sub = root.querySelector('.hs-subnav');
            // No sub-nav (e.g. PROFILES): the card opens into the body box.
            const bodyBox = sub ? null : (root.querySelector('.hs-body .start-screen-content-embedded') || root.querySelector('.hs-body'));
            if (!sub && bodyBox) sub = bodyBox;
            if (!btn || !sub) {
                if (bridge) bridge.remove();
                return;
            }
            if (!bridge) {
                bridge = document.createElement('div');
                bridge.className = 'hs-tab-bridge';
                bridge.setAttribute('aria-hidden', 'true');
                root.appendChild(bridge);
            }
            bridge.classList.toggle('is-body-bridge', !!bodyBox);
            const r = root.getBoundingClientRect();
            const b = btn.getBoundingClientRect();
            const s = sub.getBoundingClientRect();
            // From the tab's top edge to 2 px into the sub-nav (over its top
            // line): one outline for tab + bridge; only the part below the
            // tab is filled, the tab itself stays visible through it.
            // Breathing room between the tab's label and its outline.
            const pad = 0;
            // Rects are visual px; the bridge lives in zoomed CSS px.
            const z = window.vfEffectiveZoom ? window.vfEffectiveZoom(root) : 1;
            const top = (b.top - r.top) / z - pad;
            bridge.style.setProperty('--tab-h', Math.round(b.height / z + pad) + 'px');
            bridge.style.left = Math.round((b.left - r.left) / z - pad) + 'px';
            bridge.style.width = Math.round(b.width / z + 2 * pad) + 'px';
            bridge.style.top = Math.round(top) + 'px';
            bridge.style.height = Math.max(0, Math.round((s.top - r.top) / z + 2 - top)) + 'px';
            // Sub-nav top line has a gap right under the active tab.
            if (bodyBox) return;
            sub.style.setProperty('--hs-gap-l', Math.round((b.left - s.left) / z + 2) + 'px');
            sub.style.setProperty('--hs-gap-r', Math.round((b.right - s.left) / z - 2) + 'px');
        };
        measure();
        requestAnimationFrame(measure);
        if (!this._tabDropResizeBound) {
            this._tabDropResizeBound = true;
            window.addEventListener('resize', () => requestAnimationFrame(measure));
        }
    },

    syncTopbarResLayout() {
        const bar = this.overlay && this.overlay.querySelector('.hs-topbar');
        if (!bar || !bar.querySelector('.hs-topbar-res')) return;
        const check = () => {
            if (!bar.isConnected) return;
            // 1) one row  2) compact grid (2 rows) beside the tabs  3) own strip above.
            bar.classList.remove('is-res-stacked', 'is-res-grid');
            const tabs = bar.querySelector('.hs-tabs');
            const tight = () => bar.scrollWidth > bar.clientWidth + 1
                || !!(tabs && tabs.scrollWidth > tabs.clientWidth + 1);
            if (!tight()) return;
            bar.classList.add('is-res-grid');
            if (!tight()) return;
            bar.classList.remove('is-res-grid');
            bar.classList.add('is-res-stacked');
        };
        check();
        requestAnimationFrame(check);
        if (this._topbarResObserver) this._topbarResObserver.disconnect();
        if (typeof ResizeObserver !== 'undefined') {
            // React to width changes only: the layout switch itself changes
            // the height, which must not re-trigger the check (feedback loop).
            let busy = false;
            let lastW = -1;
            this._topbarResObserver = new ResizeObserver((entries) => {
                const w = Math.round(entries[0] && entries[0].contentRect ? entries[0].contentRect.width : 0);
                if (busy || w === lastW) return;
                lastW = w;
                busy = true;
                requestAnimationFrame(() => { check(); busy = false; });
            });
            this._topbarResObserver.observe(bar.parentElement || bar);
        }
    },
});

// Mission icon right of the navbar (all sections): the invasion / mission text only shows as a hover tooltip.
extendClass(HomeStationUI, {
    renderMissionButton() {
        const gm = typeof galaxyMapManager !== 'undefined' ? galaxyMapManager : null;
        const info = gm && gm.getSituationInfo ? gm.getSituationInfo() : null;
        const sit = info && info.sit;
        const calm = !sit || sit.kind === 'NO ACTIVE MISSION';
        const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
        const tip = (gm && gm.formatSituationTip) ? gm.formatSituationTip(sit)
            : { head: 'NO ACTIVE MISSION', body: 'TAKE ONE AT THE HANGAR MISSION BOARD' };
        const accent = info && info.accent ? info.accent : 'var(--color-primary)';
        // Icon always bright white-cyan — faction accent can be too dark on the slot fill.
        return `<button type="button" class="hs-logout-btn hs-mission-btn${calm ? ' is-calm' : ''}" id="hsMissionBtn" style="--mission-accent:${accent}" ` +
            `data-ui-tip-head="${esc(tip.head)}" data-ui-tip="${esc(tip.body)}" aria-label="${esc(tip.head)}" data-nav-item>` +
            `<span class="hs-logout-icon" aria-hidden="true">${this.iconHtml('navScroll', 40, 'hs-tab-pixel hs-mission-ico', false, '#f2fbff')}</span></button>`;
    },
    bindMissionButton() {
        const btn = this.overlay && this.overlay.querySelector('#hsMissionBtn');
        if (!btn) return;
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const gm = typeof galaxyMapManager !== 'undefined' ? galaxyMapManager : null;
            const info = gm && gm.getSituationInfo ? gm.getSituationInfo() : null;
            if (info && info.sit && gm.openSituationModal) gm.openSituationModal(info.sit);
        });
    }
});
