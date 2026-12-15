"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    resourceIconKey(id) {
        const map = {
            credits: 'resCredits',
            scrap: 'resScrap',
            ore: 'resOre',
            crystal: 'resCrystal',
            voltex: 'resVoltex'
        };
        return map[id] || 'resScrap';
    },

    panelTitle(iconKey, label, extraHtml) {
        return `<h3 class="hs-panel-title">` +
            `<span class="hs-panel-icon">${this.iconHtml(iconKey, 32, 'hs-pixel')}</span>` +
            `<span class="hs-panel-label">${label}</span>` +
            (extraHtml || '') +
            `<span class="hs-panel-scan" aria-hidden="true"></span>` +
            `</h3>`;
    },

    /** Whether OWNED SHIPS / STATION STORAGE sit side-by-side instead of stacked, persisted. */
    stationLayoutSideBySide() {
        if (this._stationLayoutSideBySide === undefined) {
            let v = false;
            try { v = localStorage.getItem('vf_hs_station_layout') === 'side'; } catch (err) { /* ignore */ }
            this._stationLayoutSideBySide = v;
        }
        return this._stationLayoutSideBySide;
    },

    /** Capsule slots: click spreads, right-click folds. Overlay-level + idempotent, so every tab that shows slot grids can call it. */
    bindCapsuleEvents() {
        if (!this.overlay) return;
        if (!this.overlay._capsuleBound) {
            this.overlay._capsuleBound = true;
            const afterDrag = () => this._storageDragEndT && performance.now() - this._storageDragEndT < 400;
            const slotInfo = (e) => {
                const c = e.target.closest && e.target.closest('.hs-storage-cell.is-ship-slot.is-empty[data-capsule]');
                if (!c || typeof shipLoadoutManager === 'undefined') return null;
                const g = c.closest('.hs-storage-grid');
                return {
                    cell: c,
                    ship: c.getAttribute('data-drag-ship') || (g && g.getAttribute('data-ship')),
                    kind: c.getAttribute('data-part-kind'),
                    idx: Number(c.getAttribute('data-slot-index'))
                };
            };
            // Click a packed single slot: unpack it back into its slot.
            this.overlay.addEventListener('click', (e) => {
                const c = e.target.closest && e.target.closest('.hs-storage-cell.is-ship-slot[data-packed]');
                if (!c || typeof shipLoadoutManager === 'undefined') return;
                if (afterDrag()) { e.preventDefault(); e.stopPropagation(); return; }
                e.preventDefault(); e.stopPropagation();
                const g = c.closest('.hs-storage-grid');
                const kind = c.getAttribute('data-part-kind'), idx = Number(c.getAttribute('data-slot-index'));
                shipLoadoutManager.setSlotPacked(c.getAttribute('data-drag-ship') || (g && g.getAttribute('data-ship')), kind, idx, false);
                // Check right away: the unpacked slot may touch another empty slot of its kind → they connect.
                let am = null;
                try {
                    const r0 = c.getBoundingClientRect();
                    const t0 = physicalItem.gridTarget(c, r0.left, r0.top);
                    if (t0) { const [cc, rr] = t0.at(c); am = physicalItem.mergeAfterUnpack(this, t0, c.getAttribute('data-drag-ship') || (g && g.getAttribute('data-ship')), kind, idx, cc, rr); }
                } catch (err) { /* never block the unpack itself */ }
                if (this.showStatusToast) this.showStatusToast(am ? 'SLOTS CONNECTED → ' + 'SML'[am.size] : 'CAPSULE UNPACKED');
                this._capFx = 'open'; this._capFxKey = 'slot:' + kind + ':' + idx; this.createUI(); setTimeout(() => { this._capFx = null; }, 700);
            }, true);
            // Click a closed capsule: spread it into its single slots (capture: beat the equip click).
            this.overlay.addEventListener('click', (e) => {
                const i = slotInfo(e);
                if (!i || i.cell.getAttribute('data-capsule') !== 'closed') return;
                e.preventDefault(); e.stopPropagation();
                if (afterDrag()) return;
                physicalItem.unpackOneFromStack(this, i.cell);
            }, true);
            // (No left-click packing on spread capsule slots: a click there equips an item. Packing is the right-click below.)
            // Right-click any slot of a spread capsule: fold it back.
            const fold = (e) => {
                // Plain empty slot: pack JUST this slot into a one-cell capsule (nothing else is pulled in).
                const plain = e.target.closest && e.target.closest('.hs-storage-cell.is-ship-slot.is-empty:not([data-capsule]):not([data-packed])');
                // Acting on 'contextmenu' only: a re-render on pointerdown would put another tile under the cursor.
                if (plain && typeof shipLoadoutManager !== 'undefined' && e.type === 'contextmenu') {
                    e.preventDefault(); e.stopPropagation();
                    if (this._capStackT && performance.now() - this._capStackT < 600) return; // pointerdown + contextmenu = one gesture
                    this._capStackT = performance.now();
                    const g = plain.closest('.hs-storage-grid');
                    const kind = plain.getAttribute('data-part-kind'), idx = Number(plain.getAttribute('data-slot-index'));
                    // M slot (1×2): pack ONLY the clicked half as a single S capsule; the other half stays an open S slot.
                    if (this._packHalfOfM && this._packHalfOfM(e, plain, g, kind, idx)) return;
                    const shPlain = plain.getAttribute('data-drag-ship') || (g && g.getAttribute('data-ship'));
                    let hereLay = null;
                    try { const rc = plain.getBoundingClientRect(); const tg = physicalItem.gridTarget(plain, rc.left, rc.top); if (tg) { const [pc, pr] = tg.at(plain); hereLay = { tg, pc, pr }; } } catch (err) { /* ignore */ }
                    this._freezeCapsuleGrid(plain, shPlain);
                    const r = shipLoadoutManager.packIntoStack(shPlain, kind, idx);
                    // Stacked onto an existing capsule: the stack moves to the tile that was just packed.
                    if (r.ok && r.stacked && r.host != null && hereLay) {
                        const keyOf = (c) => c.getAttribute('data-drag-key') || ((physicalItem.BUCKET_OF_KIND[c.getAttribute('data-part-kind')] || c.getAttribute('data-part-kind')) + ':' + c.getAttribute('data-part-id'));
                        const posAll = {};
                        hereLay.tg.all.forEach((c) => { const [c0, r0] = hereLay.tg.at(c); posAll[keyOf(c)] = [c0, r0]; });
                        posAll['slot:' + kind + ':' + r.host] = [hereLay.pc, hereLay.pr];
                        profileManager.freezeStoragePositions(this.getProfile(), 'ship', shPlain, posAll);
                    }
                    if (this.showStatusToast) this.showStatusToast(r.ok ? (r.stacked ? 'ADDED TO STACK ×' + r.n : 'SLOT PACKED INTO A CAPSULE') : r.reason);
                    if (r.ok) { this._capFx = 'close'; this._capFxKey = 'slot:' + kind + ':' + idx; this.createUI(); setTimeout(() => { this._capFx = null; }, 700); }
                    return;
                }
                // Packed capsule or closed stack: right-click unpacks, same as a left click.
                const packed = e.target.closest && e.target.closest('.hs-storage-cell.is-ship-slot[data-packed], .hs-storage-cell.is-ship-slot[data-capsule="closed"]');
                if (packed) {
                    // Only the right button: a left press must reach the drag handler.
                    if (e.type !== 'contextmenu') return;
                    e.preventDefault(); e.stopPropagation();
                    if (this._capStackT && performance.now() - this._capStackT < 600) return;
                    this._capStackT = performance.now();
                    packed.click();
                    return;
                }
                const i = slotInfo(e);
                if (!i || i.cell.getAttribute('data-capsule') !== 'open') return;
                if (e.type !== 'contextmenu') return;
                e.preventDefault(); e.stopPropagation();
                // One right-click = one capsule: the re-render after pointerdown puts ANOTHER capsule under the
                // cursor, and the trailing contextmenu event would fold that one too.
                if (this._capStackT && performance.now() - this._capStackT < 600) return;
                // (A canvas can sit under the pointer at pointerdown; the contextmenu event still targets the cell, so fold on either.)
                this._capStackT = performance.now();
                this._freezeCapsuleGrid(i.cell, i.ship);
                const r = shipLoadoutManager.packSlotFromCapsule(i.ship, i.kind, i.idx);
                if (this.showStatusToast) this.showStatusToast(r.ok ? 'SLOT PACKED' : r.reason);
                this._capFxKey = 'slot:' + i.kind + ':' + i.idx;
                if (r.ok) { this._capFx = 'close'; this.createUI(); setTimeout(() => { this._capFx = null; }, 700); }
            };
            this.overlay.addEventListener('contextmenu', fold, true);
            this._capsuleFold = fold;   // screens that swallow 'contextmenu' call it from their own right-click
        }
    },

    /** Pin every tile where it is now, so packing moves nothing but the packed slot. */
    _freezeCapsuleGrid(cell, shipId) {
        const grid = cell && cell.closest('.hs-storage-grid');
        if (grid && this._freezeGridLayout) this._freezeGridLayout(grid, 'ship', shipId);
    },

    /** Right-click on an empty M / L slot: split off ONLY the clicked S tile and pack it; the rest stays one open, smaller slot. */
    _packHalfOfM(e, cell, g, kind, idx) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        if (!slm || typeof physicalItem === 'undefined') return false;
        const rect = cell.getBoundingClientRect();
        const t = physicalItem.gridTarget(cell, rect.left, rect.top);
        if (!t) return false;
        const [oc, or0, ow, oh] = t.at(cell);
        // Only the tile that was clicked is packed (M = 2 S tiles, L = 4 S tiles): the rest stays an open, smaller slot.
        if (!((ow === 1 && oh === 2) || (ow === 2 && oh === 2))) return false;
        const sh = cell.getAttribute('data-drag-ship') || (g && g.getAttribute('data-ship'));
        const clickedRow = or0 + ((e.clientY - rect.top) < rect.height / 2 ? 0 : 1);
        const clickedCol = ow === 2 ? oc + ((e.clientX - rect.left) < rect.width / 2 ? 0 : 1) : oc;
        const otherRow = clickedRow === or0 ? or0 + 1 : or0;
        const hostCol = ow === 2 ? (clickedCol === oc ? oc + 1 : oc) : oc;
        const hostRow = ow === 2 ? or0 : otherRow;
        let donor = slm.splitLastSlot ? slm.splitLastSlot(sh, kind, idx) : null;
        if (donor == null && slm.splitBaseSlot) donor = slm.splitBaseSlot(sh, kind, idx);
        if (donor == null) return false;
        // Packing stacks onto an existing capsule of this kind (×N); only without one it becomes a single capsule.
        const r = slm.packIntoStack ? slm.packIntoStack(sh, kind, donor) : slm.setSlotPacked(sh, kind, donor, true);
        const keyOf = (c) => c.getAttribute('data-drag-key') || (
            (physicalItem.BUCKET_OF_KIND[c.getAttribute('data-part-kind')] || c.getAttribute('data-part-kind')) + ':' + c.getAttribute('data-part-id'));
        const pos = {};
        t.all.forEach((c) => { const [c0, r0] = t.at(c); pos[keyOf(c)] = [c0, r0]; });
        pos['slot:' + kind + ':' + donor] = [clickedCol, clickedRow];
        // Stacked onto an existing capsule: the stack comes to the tile that was just packed.
        if (r && r.stacked && r.host != null) pos['slot:' + kind + ':' + r.host] = [clickedCol, clickedRow];
        pos['slot:' + kind + ':' + idx] = [hostCol, hostRow];
        profileManager.freezeStoragePositions(this.getProfile(), 'ship', sh, pos);
        if (this.showStatusToast) this.showStatusToast(r.ok ? (r.stacked ? 'ADDED TO STACK ×' + r.n : 'HALF PACKED · OTHER STAYS OPEN') : r.reason);
        this._capFx = 'close'; this._capFxKey = 'slot:' + kind + ':' + donor;
        this.createUI(); setTimeout(() => { this._capFx = null; }, 700);
        return true;
    },

    /** Binds the stacked/side-by-side layout switch on the station stack panel. */
    bindStationPanelToggles() {
        if (!this.overlay) return;
        this.overlay.querySelectorAll('[data-ship-tab]').forEach((b) => {
            b.addEventListener('click', () => {
                this._ownedShipTab = b.getAttribute('data-ship-tab');
                this.createUI();
            });
        });
        if (!this.overlay._chamberUpBound) {
            this.overlay._chamberUpBound = true;
            this.overlay.addEventListener('click', (e) => {
                const b = e.target.closest && e.target.closest('[data-chamber-up]');
                if (!b || b.disabled) return;
                const res = profileManager.buyChamberUpgrade(b.getAttribute('data-chamber-up'));
                if (this.showStatusToast) this.showStatusToast(res.ok ? 'CHAMBER UPGRADED · L' + res.level : (res.reason === 'CREDITS' ? 'NOT ENOUGH CREDITS' : res.reason));
                if (res.ok) {
                    const host = this.overlay.querySelector('.hs-res-chambers');
                    const prof = this.getProfile();
                    if (host && host.parentNode && prof) host.parentNode.innerHTML = this.renderResourceChambers(prof);
                }
            });
        }
        this.bindCapsuleEvents();
        if (!this.overlay._slotHoverBound) {
            this.overlay._slotHoverBound = true;
            const clear = () => {
                this.overlay.querySelectorAll('.is-slot-fit').forEach((n) => n.classList.remove('is-slot-fit'));
                this.overlay.classList.remove('is-slot-hover');
            };
            this.overlay.addEventListener('mouseover', (e) => {
                const c = e.target.closest && e.target.closest('.hs-storage-cell.is-ship-slot.is-empty');
                if (!c) return;
                if (c._fitOn) return;
                clear();
                const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
                if (!slm) return;
                const g = c.closest('.hs-storage-grid');
                const ship = c.getAttribute('data-drag-ship') || (g && g.getAttribute('data-ship'));
                const kind = c.getAttribute('data-part-kind');
                const idx = Number(c.getAttribute('data-slot-index'));
                const fn = slm.getSlotEffectiveSizeLevel || slm.getSlotSizeLevel;
                let lv = 2;
                try { lv = fn.call(slm, ship, kind, idx) | 0; } catch (err) { /* keep L */ }
                this.overlay.classList.add('is-slot-hover');
                this.overlay.querySelectorAll('.hs-storage-cell[data-part-kind="' + kind + '"][data-part-id]:not(.is-ship-slot), .hs-pick-cell[data-part-kind="' + kind + '"][data-part-id]:not(.is-ship-slot)').forEach((n) => {
                    const pl = slm.getPartSizeLevel ? (slm.getPartSizeLevel(kind, n.getAttribute('data-part-id')) | 0) : 0;
                    if (pl <= lv) n.classList.add('is-slot-fit');
                });
                c._fitOn = true;
                c.addEventListener('mouseleave', () => { c._fitOn = false; clear(); }, { once: true });
            });
        }
        const layoutBtn = this.overlay.querySelector('[data-station-layout-toggle]');
        if (layoutBtn) {
            layoutBtn.addEventListener('click', () => {
                const stack = layoutBtn.closest('.hs-panel-stack');
                const side = !this.stationLayoutSideBySide();
                this._stationLayoutSideBySide = side;
                try { localStorage.setItem('vf_hs_station_layout', side ? 'side' : 'stacked'); } catch (err) { /* ignore */ }
                if (stack) stack.classList.toggle('is-side-by-side', side);
                layoutBtn.setAttribute('aria-pressed', String(side));
                this.createUI();   // the inventory tiles have another size per view
            });
        }
    },

    /** The MENU_AREAS entry that holds a tab, or null. */
    getTabArea(tabId) {
        if (typeof MENU_AREAS === 'undefined') return null;
        return MENU_AREAS.find((area) => area.tabs.indexOf(tabId) !== -1) || null;
    },

    /** Remember the last sub-tab visited inside an area (SHIPYARD, UPGRADE, …). */
    rememberAreaTab(tabId) {
        const area = this.getTabArea(tabId);
        if (!area || tabId === 'play') return;
        if (!this._areaLastTab || typeof this._areaLastTab !== 'object') this._areaLastTab = {};
        if (this._areaLastTab[area.id] === tabId) return;
        this._areaLastTab[area.id] = tabId;
        try {
            localStorage.setItem('vf_hs_area_last_tab', JSON.stringify(this._areaLastTab));
        } catch (e) { /* ignore */ }
    },

    /** Where a click on an area button should land: last section, else ★ default. */
    getAreaLandingTab(area, pages) {
        const list = pages && pages.length ? pages : (area && area.tabs) || [];
        if (!list.length) return null;
        const remembered = this._areaLastTab && this._areaLastTab[area.id];
        if (remembered && list.indexOf(remembered) !== -1) return remembered;
        if (area.defaultTab && list.indexOf(area.defaultTab) !== -1) return area.defaultTab;
        return list[0];
    },

    renderTabs() {
        if (typeof MENU_AREAS !== 'undefined') return this.renderAreaTabs();
        return this.renderOrderedTabs();
    },

    /** Coarse area buttons; the active area expands into its icon tabs. */
    renderAreaTabs() {
        const mainTabs = this._tabs.filter((id) => this._menuOnlyTabs.indexOf(id) === -1);
        const activeArea = this.getTabArea(this.tab);
        // The header is rebuilt on every switch, so CSS transitions can't run:
        // mark what just changed and let keyframes animate it (read again by
        // renderAreaSubnav, which renders right after this).
        const prev = this._navAnimPrev || null;
        const areaIdx = MENU_AREAS.indexOf(activeArea);
        const tabIdx = activeArea ? activeArea.tabs.indexOf(this.tab) : -1;
        this._navAnim = {
            area: !!prev && prev.area !== areaIdx,
            tab: !!prev && prev.tab !== this.tab,
            dir: !prev ? 0 : (prev.area !== areaIdx ? Math.sign(areaIdx - prev.area) : Math.sign(tabIdx - prev.tabIdx))
        };
        this._navAnimPrev = { area: areaIdx, tab: this.tab, tabIdx: tabIdx };
        const anim = this._navAnim;
        const dirClass = anim.dir < 0 ? ' hs-anim-from-right' : ' hs-anim-from-left';
        const areaOrder = getAreaOrder();
        const onProfiles = this.tab === 'menu' && typeof startScreenManager !== 'undefined' && startScreenManager.embeddedMenuTab === 'profiles';
        const profilesBtn = (oi) => `<button type="button" class="hs-tab hs-area-btn${onProfiles ? ' active' : ''}${this.holoJustOn('profiles', onProfiles) ? ' holo-on' : ''}" data-open-menu="1" data-menu-open-tab="profiles" data-area-order-index="${oi}" data-nav-item>` +
            this.areaDecoHtml('profiles') +
            `<span class="hs-tab-icon">${this.navIconHtml('profiles', this.menuIconFor('area:profiles', 'menuProfiles'))}</span>` +
            `<span class="hs-tab-label">${this.menuLabelFor('area:profiles', 'PROFILES')}</span>` +
            `</button>`;
        const menuOn = this.isMenuRowTab() && !onProfiles;
        const menuBtn = (oi) => `<button type="button" class="hs-tab hs-area-btn${menuOn ? ' active' : ''}${this.holoJustOn('menu', menuOn) ? ' holo-on' : ''}" data-open-menu="1" data-area-order-index="${oi}" data-nav-item>` +
            this.areaDecoHtml('menu') +
            `<span class="hs-tab-icon">${this.navIconHtml('menu', 'menuSettings')}</span>` +
            `<span class="hs-tab-label">MENU</span>` +
            `</button>`;
        // Drop locked areas (and orphan dividers) so early-game nav is only LAUNCH + STATION + PROFILES/MENU.
        const visible = [];
        areaOrder.forEach((entry) => {
            if (entry === '|') {
                if (visible.length && visible[visible.length - 1] !== '|') visible.push('|');
                return;
            }
            if (entry === 'profiles' || entry === 'menu') {
                // PROFILES is a dev-mode area; outside dev mode it is hidden (unless its page is open — no dead end).
                if (entry === 'profiles' && !onProfiles
                    && !(typeof startScreenManager !== 'undefined' && startScreenManager.devMode)) return;
                // MENU can be hidden in Settings; never while a menu page is open (no dead end).
                if (entry === 'menu' && typeof isMenuButtonHidden === 'function' && isMenuButtonHidden() && !this.isMenuRowTab()) return;
                visible.push(entry);
                return;
            }
            const area = MENU_AREAS.find((a) => a.id === entry);
            if (area && area.tabs.length && this.isStationAreaVisible(area.id)) visible.push(entry);
        });
        while (visible.length && visible[0] === '|') visible.shift();
        while (visible.length && visible[visible.length - 1] === '|') visible.pop();
        return visible.map((entry, oi) => {
            if (entry === '|') return `<span class="hs-tab-divider" data-area-order-index="${oi}" aria-hidden="true"></span>`;
            if (entry === 'profiles') return profilesBtn(oi);
            if (entry === 'menu') return menuBtn(oi);
            const area = MENU_AREAS.find((a) => a.id === entry);
            if (!area || !area.tabs.length) return '';
            const areaLabel = this.menuLabelFor('area:' + area.id, area.label);
            const tabs = area.tabs.filter((id) => mainTabs.indexOf(id) !== -1);
            if (!tabs.length) return '';
            const active = activeArea === area;
            // Land on the last section visited in this area (cached), else ★ default.
            // PLAY stays out of the landing set so area clicks never open the map.
            const modal = (id) => id === 'play';
            const pages = tabs.filter((id) => !modal(id));
            const target = this.getAreaLandingTab(area, pages) || pages[0] || tabs[0];
            // Dev mode: gated areas that are not progress-unlocked yet render italic.
            const lockedCls = (!this.isHubAreasProgressUnlocked() && area.id !== 'station') ? ' is-locked' : '';
            // Reuse .hs-tab so the area buttons get the faction chrome of the
            // station tabs.
            return `<button type="button" class="hs-tab hs-area-btn${active ? ' active' : ''}${lockedCls}${active && anim.area ? ' hs-anim-activate holo-on' + dirClass : ''}" data-tab="${target}" data-area="${area.id}" data-area-order-index="${oi}" data-nav-item${lockedCls ? ' data-ui-tip="UNLOCKS AFTER CLEARING A PLANET"' : ''}>` +
                this.areaDecoHtml(area.id) +
                `<span class="hs-tab-icon">${this.navIconHtml(area.id, this.menuIconFor('area:' + area.id, area.icon))}</span>` +
                `<span class="hs-tab-label">${areaLabel}</span>` +
                `</button>`;
        }).join('');
    },

    /** WIKI sub-nav: one tab per archive category; opens its viewer. */
    renderExploreSubnav() {
        const items = (this._exploreClusters || []).reduce((acc, c) => acc.concat(c.items), []);
        const tabs = items.map((entry) => {
            const empty = !this.isExploreItemVisible(entry.id);
            const count = this.getExploreItemCount(entry.id);
            const tip = count == null ? entry.id : `${entry.id} (${count})`;
            const on = this._embeddedViewerKind === entry.open;
            return `<button type="button" class="hs-tab hs-subnav-tab hs-explore-subtab${on ? ' active' : ''}${empty ? ' is-empty' : ''}" data-explore="${entry.open}" data-nav-item title="${tip}"${empty ? ' disabled' : ''}>` +
                `<span class="hs-tab-icon">${this.tabIconHtml(entry.icon)}</span>` +
                `<span class="hs-tab-label">${entry.id}</span>` +
                `</button>`;
        }).join('');
        return `<nav class="hs-subnav hs-subnav-explore" aria-label="WIKI">${tabs}</nav>`;
    },

    /** Sub navbar under the top bar: the tabs of the active area. */
    renderAreaSubnav() {
        if (typeof MENU_AREAS === 'undefined') return '';
        // Menu: its tabs (profiles / settings / …) are the sub-nav row under
        // the normal area row, like any other area.
        if (this.isMenuRowTab()) {
            // PROFILES stands on its own: no SETTINGS / CREDITS row under it.
            // The empty bar keeps the row's height, so the page below never shifts between tabs.
            if (this.tab === 'profiles' || (this.tab === 'menu' && typeof startScreenManager !== 'undefined' && startScreenManager.embeddedMenuTab === 'profiles')) return `<nav class="hs-subnav hs-subnav-menu hs-subnav-empty" aria-hidden="true">${this.renderMenuTabs()}</nav>`;
            return `<nav class="hs-subnav hs-subnav-menu" aria-label="MENU">${this.renderMenuTabs()}</nav>`;
        }
        const area = this.getTabArea(this.tab);
        const mainTabs = this._tabs.filter((id) => this._menuOnlyTabs.indexOf(id) === -1);
        // PLAY lives in the big launch button left of the navbars.
        const tabs = area ? area.tabs.filter((id) => id !== 'play' && mainTabs.indexOf(id) !== -1) : [];
        if (tabs.length < 2) {
            // WIKI: its archive categories are the sub-nav tabs.
            return this.tab === 'explorations' ? this.renderExploreSubnav() : '';
        }
        const anim = this._navAnim || {};
        const dirClass = anim.dir < 0 ? ' hs-anim-from-right' : ' hs-anim-from-left';
        const items = tabs.map((id) => {
            const meta = this._tabMeta[id] || { label: id.toUpperCase(), icon: '' };
            const on = this.tab === id;
            // Sub-tab names that would repeat their area's name.
            const label = this.menuLabelFor(id, id === 'station' ? 'STORAGE' : (id === 'hangar' ? 'SHIPYARD' : meta.label));
            const pop = on && anim.tab && !anim.area ? ' hs-anim-activate' + dirClass : '';
            return `<button type="button" class="hs-tab hs-subnav-tab ${on ? 'active' : ''}${pop}" data-tab="${id}" data-nav-item title="${label}">` +
                `<span class="hs-tab-icon">${this.tabIconHtml(this.menuIconFor(id, id === 'station' ? 'hsStores' : meta.icon))}</span>` +
                `<span class="hs-tab-label">${label}</span>` +
                `</button>`;
        }).join('');
        return `<nav class="hs-subnav${anim.area ? ' hs-subnav-enter' : ''}" aria-label="${this.menuLabelFor('area:' + area.id, area.label)}">${items}</nav>`;
    },

    /**
     * Background icons of a main nav card (like PLAY's planets): tinted and
     * pushed out at rest, pulled in and in colour on hover / focus.
     */
    areaDecoHtml(areaId) {
        const res = (id) => this.resourceIconKey(id);
        const sets = {
            station: ['hsStation', 'hsShop', res('ore'), res('crystal')],
            tree: ['hsStation'],
            upgrade: ['hsUpgrade', 'hsShip', 'statWeapon', 'statArmor'],
            hangar: ['hsShip', 'hsCraft', 'statWeapon', 'statArmor'],
            missions: ['hsExplore', 'hsBlueprint', 'statWeapon', 'hsShip'],
            factions: ['menuPeoples', 'hsShip', 'statAbilities', 'statWeapon'],
            explore: ['hsExplore', 'hsBlueprint', 'statEnergy', res('voltex')],
            profiles: ['menuProfiles', 'menuLoad', 'menuNewPilot', 'hsShip'],
            menu: ['menuSettings', 'menuCredits', 'hsLogout', 'hsComponents']
        };
        const keys = sets[areaId] || [];
        const items = keys.map((k, i) =>
            `<span class="hs-area-deco-item hs-area-deco-${i}">${this.iconHtml(k, 24, 'hs-area-deco-img', false)}</span>`).join('');
        return items ? `<span class="hs-area-deco" aria-hidden="true">${items}</span>` : '';
    },

    /** Big PLAY button left of both navbars (and in the main menu panel): planet miniatures + play icon. */
    /** True only on the render where `key` turns on, so re-renders (hover/focus) don't replay the power-on flicker. */
    holoJustOn(key, on) {
        this._holoPrev = this._holoPrev || {};
        const was = !!this._holoPrev[key];
        this._holoPrev[key] = !!on;
        return !!on && !was;
    },

    /** LAUNCH is always part of the header nav (active while on the map). */
    isPlayLaunchUnlocked() {
        return true;
    },

    /**
     * True once a planet is fully cleared (boss on the start world, or any
     * clearedPlanetIds entry). Ignores dev mode — that only previews locked areas.
     */
    isHubAreasProgressUnlocked() {
        if (typeof profileManager === 'undefined') return true;
        if (profileManager.hasClearedFirstPlanet && profileManager.hasClearedFirstPlanet()) return true;
        const p = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        if (!p || !p.progress || !p.progress.galaxies) return false;
        return Object.keys(p.progress.galaxies).some((gid) => {
            const gp = p.progress.galaxies[gid];
            return !!(gp && (gp.clearedPlanetIds || []).length);
        });
    },

    /** Access allowed: progress unlock, or Shift+C so locked areas stay clickable. */
    isHubAreasUnlocked() {
        if (typeof startScreenManager !== 'undefined' && startScreenManager.devMode) return true;
        return this.isHubAreasProgressUnlocked();
    },

    /** Area ids gated behind the first planet clear. STATION / PROFILES / MENU stay open. */
    isStationAreaUnlocked(areaId) {
        if (!areaId || areaId === 'station' || areaId === 'profiles' || areaId === 'menu' || areaId === 'play') return true;
        return this.isHubAreasUnlocked();
    },

    /**
     * Nav visibility: locked Hangar/Factions/Wiki stay hidden in normal play,
     * but appear (italic) in dev mode so their gated state is still readable.
     */
    isStationAreaVisible(areaId) {
        if (!areaId || areaId === 'station' || areaId === 'profiles' || areaId === 'menu' || areaId === 'play') return true;
        if (this.isHubAreasProgressUnlocked()) return true;
        return typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
    },

    /** If the current tab sits in a locked area, fall back to PLAY (or STATION). */
    clampTabToUnlockedAreas() {
        const area = this.getTabArea(this.tab);
        if (!area || this.isStationAreaUnlocked(area.id)) return false;
        this.tab = 'play';
        if (this.persistTab) this.persistTab();
        return true;
    },

    renderPlayLaunch() {
        const ids = (typeof planetSVGManager !== 'undefined') ? ['mars', 'jupiter', 'saturn', 'neptune', 'pluto'] : [];
        const planets = ids.map((id, i) => {
            const svg = planetSVGManager.getPlanetSVG(id);
            return svg ? `<span class="hs-play-launch-planet hs-play-launch-planet-${i}">${svg}</span>` : '';
        }).join('');
        const tint = this.factionTintFilter();
        const label = this.menuLabelFor('play', 'LAUNCH');
        return `<button type="button" class="hs-play-launch${this.tab === 'play' ? ' active' : ''}${this.holoJustOn('play', this.tab === 'play') ? ' holo-on' : ''}" data-play-launch data-nav-item title="${label}">` +
            (tint ? this.factionTintSvg(tint) : '') +
            `<span class="hs-play-launch-planets" aria-hidden="true">${planets}</span>` +
            `<span class="hs-play-launch-ico" aria-hidden="true">${this.iconHtml('menuStart', 64, 'hs-tab-pixel', false)}</span>` +
            `<span class="hs-play-launch-label">${label}</span>` +
            `</button>`;
    },

    /** The GUI's faction colour (--color-primary) as [r, g, b] in 0..1, or ''. */
    factionTintFilter() {
        // Read the variable from the root (set by the palette system; the
        // overlay may not be in the DOM yet) and let a canvas normalise any
        // CSS colour format to #rrggbb.
        let rgb = null;
        try {
            const raw = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim();
            if (!raw) return '';
            const ctx = document.createElement('canvas').getContext('2d');
            ctx.fillStyle = '#000';
            ctx.fillStyle = raw;
            const hex = String(ctx.fillStyle);
            const m = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
            rgb = m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
                : (hex.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
        } catch (e) { return ''; }
        if (!rgb || rgb.length < 3) return '';
        return rgb.map((v) => v / 255);
    },

    /**
     * Inline SVG filter #hsPlayTint: maps each pixel's luminance onto the
     * exact faction colour (brightest planet pixels = the colour itself).
     */
    factionTintSvg(rgb) {
        const k = 1.8;
        const row = (c) => [0.2126, 0.7152, 0.0722].map((w) => (w * c * k).toFixed(4)).join(' ') + ' 0 0';
        const values = `${row(rgb[0])} ${row(rgb[1])} ${row(rgb[2])} 0 0 0 1 0`;
        return `<svg class="hs-play-launch-filter" width="0" height="0" aria-hidden="true" focusable="false">` +
            `<filter id="hsPlayTint" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${values}"/></filter></svg>`;
    },

    renderOrderedTabs() {
        const mainTabs = this._tabs.filter((id) => this._menuOnlyTabs.indexOf(id) === -1);
        const order = (typeof MENU_ORDER !== 'undefined') ? MENU_ORDER.main.slice() : mainTabs;
        if (order.indexOf('station') === -1) order.unshift('station');
        // data-order-index points into MENU_ORDER.main so dev-mode dragging can
        // move tabs and '|' dividers alike.
        const items = [];
        order.forEach((id, i) => {
            if (id === '|' || mainTabs.indexOf(id) !== -1) items.push({ id: id, i: i });
        });
        return items.map(({ id, i }) => {
            if (id === '|') {
                return `<span class="hs-tab-divider" data-order-index="${i}" aria-hidden="true"></span>`;
            }
            const active = this.tab === id;
            if (id === 'station') {
                return `<button type="button" class="hs-home-btn ${active ? 'active' : ''}" data-tab="station" data-order-index="${i}" data-nav-item title="Home Station">` +
                    `<span class="hs-home-icon">${this.iconHtml('hsStation', 32, 'hs-pixel hs-pixel-32')}</span>` +
                    `<span class="hs-home-text">HOME STATION</span>` +
                    `</button>`;
            }
            const meta = this._tabMeta[id] || { label: id.toUpperCase(), icon: '' };
            const playClass = id === 'play' ? ' hs-tab-play' : '';
            const label = this.menuLabelFor(id, meta.label);
            return `<button type="button" class="hs-tab${playClass} ${active ? 'active' : ''}" data-tab="${id}" data-order-index="${i}" data-nav-item title="${label}">` +
                `<span class="hs-tab-icon">${this.tabIconHtml(this.menuIconFor(id, meta.icon))}</span>` +
                `<span class="hs-tab-label">${label}</span>` +
                `</button>`;
        }).join('');
    },

    show(options) {
        if (typeof profileManager !== 'undefined' && !profileManager.hasActiveProfile()) {
            if (typeof profileSelectionManager !== 'undefined') {
                profileSelectionManager.show({
                    onClose: () => {
                        if (profileManager.hasActiveProfile()) {
                            this.show(options);
                        } else if (typeof startScreenManager !== 'undefined') {
                            startScreenManager.show();
                        }
                    }
                });
            }
            return;
        }
        // In-game pause settings must not sit on top of station menus
        const settingsOverlay = document.getElementById('settingsOverlay');
        if (settingsOverlay) settingsOverlay.classList.add('hidden');
        const pauseOverlay = document.getElementById('pauseOverlay');
        if (pauseOverlay) pauseOverlay.classList.add('hidden');
        this.isVisible = true;
        this.onClose = options && options.onClose;
        if (this._mouseMoveHandler) {
            document.removeEventListener('mousemove', this._mouseMoveHandler);
        }
        this._mouseMoveHandler = () => {
            if (!this.isVisible || !this.overlay) return;
            const root = this.overlay.querySelector('.home-station-content');
            if (root) root.classList.add('hs-pointer-mode');
        };
        document.addEventListener('mousemove', this._mouseMoveHandler);
        const opts = options || {};
        // No stage cleared yet: default new sessions to PLAY, but never clobber a
        // section the pilot already opened (hangar/station/…) — that was wiping the cache.
        if (typeof profileManager !== 'undefined' && typeof planetConfigManager !== 'undefined' && profileManager.getPlanetStageState) {
            const tutorialProfile = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
            if (tutorialProfile) {
                const tutorialGalaxyId = profileManager.getCurrentGalaxyId(tutorialProfile);
                const tutorialMap = tutorialGalaxyId && planetConfigManager.getGalaxyMap ? (planetConfigManager.getGalaxyMap(tutorialGalaxyId) || {}) : {};
                const tutorialPlanetId = tutorialMap.startPlanetId || (tutorialMap.nodes && tutorialMap.nodes[0] && tutorialMap.nodes[0].planetId);
                if (tutorialPlanetId) {
                    const st = profileManager.getPlanetStageState(tutorialGalaxyId, tutorialPlanetId);
                    if (!(st && st.highestStage >= 1)) {
                        const preferred = opts.tab || (typeof menuStateManager !== 'undefined' && menuStateManager.get().tab);
                        if (!preferred || preferred === 'play') opts.tab = 'play';
                    }
                }
            }
        }
        const savedTab = opts.tab || (typeof menuStateManager !== 'undefined' && menuStateManager.get().tab);
        const savedState = (typeof menuStateManager !== 'undefined') ? menuStateManager.get() : {};
        const savedShopCat = opts.shopCategory || savedState.shopCategory;
        const restored = savedTab;
        // PLAY sits in the main menu, not in an area's tab row.
        this.tab = (restored === 'play' || this._tabs.includes(restored)) ? restored : 'station';
        this.clampTabToUnlockedAreas();
        this.shopCategory = this._shopCategories.includes(savedShopCat) ? savedShopCat : 'resources';
        this.ensureShopCategory();
        if (savedState.factionDetail) this._factionDetail = savedState.factionDetail;
        if (savedState.factionSection) this._factionSection = savedState.factionSection;
        this._shipModules = '';
        const savedUpgradeSub = opts.upgradeSubTab || savedState.upgradeSubTab;
        this.upgradeSubTab = this._upgradeSubTabs.includes(savedUpgradeSub) ? savedUpgradeSub : 'ships';
        this.applyShopPrefsForCategory(this.shopCategory, {
            filter: opts.shopFilter != null ? opts.shopFilter : savedState.shopFilter,
            sort: opts.shopSort != null ? opts.shopSort : savedState.shopSort,
            qty: opts.shopResourceQty != null ? opts.shopResourceQty : savedState.shopResourceQty
        });
        this.statusMsg = '';
        this.focusIndex = 0;
        this._focusExplore = opts.focusExplore || null;
        const savedMenuTab = opts.menuTab !== undefined ? opts.menuTab : (!opts.tab && savedState.menuTab);
        // Mission cargo lands in the station automatically; this also pulls
        // in anything left over from a run that hit the storage cap.
        if (typeof profileManager !== 'undefined' && profileManager.hasCargo && profileManager.hasCargo()) {
            profileManager.teleportCargoToStation();
        }
        // The anatomy editor was open before a reload: createUI mounts it again.
        if (savedState.anatomy && this.tab === 'station') this._anatomyModalShipId = savedState.anatomy;
        this.createUI();
        if (savedMenuTab && typeof startScreenManager !== 'undefined'
            && startScreenManager.embeddedMenuTabs.some((t) => t.id === savedMenuTab)) {
            this.openMainMenuOverlay({ tab: savedMenuTab, skipPersist: true });
        }
        if (typeof soundManager !== 'undefined') {
            if (soundManager.startMenuMusic) soundManager.startMenuMusic();
            if (soundManager.playUIOpen) soundManager.playUIOpen();
        }
        if (typeof menuStateManager !== 'undefined' && !opts.skipPersist) {
            this.persistTab();
        }
    },

    persistTab() {
        if (typeof menuStateManager === 'undefined') return;
        const tab = this.tab === 'menu'
            ? ((this._prevTab && this._prevTab !== 'menu') ? this._prevTab : 'station')
            : this.tab;
        this.rememberAreaTab(tab);
        this.captureShopPrefs();
        const extra = {
            tab: tab,
            // Open ESC-menu tab (profiles/settings/…) restored on reload.
            menuTab: (this.tab === 'menu' && typeof startScreenManager !== 'undefined')
                ? startScreenManager.embeddedMenuTab : null,
            shopCategory: this.shopCategory,
            upgradeSubTab: this.upgradeSubTab,
            factionDetail: this._factionDetail || null,
            factionSection: this._factionSection || null,
            shopFilter: this.shopFilter,
            shopSort: this.shopSort,
            shopResourceQty: this.shopResourceQty
        };
        if (typeof componentEditorUI !== 'undefined' && componentEditorUI.typeId) {
            extra.componentType = componentEditorUI.typeId;
            extra.componentId = componentEditorUI.selectedId || null;
        }
        menuStateManager.setScreen('home-station', extra);
    },

    loadShopPrefs() {
        try {
            const raw = localStorage.getItem('vf_hs_shop_prefs_v1');
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return (parsed && typeof parsed === 'object') ? parsed : {};
        } catch (e) {
            return {};
        }
    },

    saveShopPrefs() {
        try {
            localStorage.setItem('vf_hs_shop_prefs_v1', JSON.stringify(this._shopPrefs || {}));
        } catch (e) {
            /* ignore */
        }
    },

    captureShopPrefs(category) {
        const cat = category || this.shopCategory || 'ships';
        if (!this._shopPrefs || typeof this._shopPrefs !== 'object') this._shopPrefs = {};
        this._shopPrefs[cat] = {
            filter: this.shopFilter,
            sort: this.shopSort,
            qty: this.shopResourceQty
        };
        this.saveShopPrefs();
    },

    applyShopPrefsForCategory(category, override) {
        const cat = category || 'ships';
        const cached = (this._shopPrefs && this._shopPrefs[cat]) || {};
        const o = override || {};
        const defaultFilter = cat === 'resources' ? 'station' : 'all';
        this.shopFilter = (o.filter != null && o.filter !== '')
            ? o.filter
            : (cached.filter != null ? cached.filter : defaultFilter);
        this.shopSort = (o.sort != null && o.sort !== '')
            ? o.sort
            : (cached.sort != null ? cached.sort : 'name');
        const qtyRaw = (o.qty != null) ? o.qty : cached.qty;
        if (qtyRaw === 'all') this.shopResourceQty = 'all';
        else {
            const n = Math.round(Number(qtyRaw));
            this.shopResourceQty = (this._resourceQtyOptions && this._resourceQtyOptions.indexOf(n) !== -1)
                ? n
                : 1;
        }
    },

    hide() {
        if (typeof soundManager !== 'undefined' && soundManager.playUIClose) soundManager.playUIClose();
        this.isVisible = false;
        this.hideUpgradeTip();
        if (this._upgTipHost) {
            this._upgTipHost.remove();
            this._upgTipHost = null;
        }
        this.closeMenuTab(true);
        this.closeMainMenuOverlay();
        this.destroyHangarPanelResize();
        this.stopHangarPreview();
        // Cleanup HangarUI
        if (this.hangarUI) {
            this.hangarUI.destroy();
        }
        this.unmountPlayTab();
        if (typeof hangarTestArena !== 'undefined' && hangarTestArena.isVisible) {
            hangarTestArena.hide();
        }
        if (this._keyHandler) {
            document.removeEventListener('keydown', this._keyHandler);
            this._keyHandler = null;
        }
        if (this._mouseMoveHandler) {
            document.removeEventListener('mousemove', this._mouseMoveHandler);
            this._mouseMoveHandler = null;
        }
        if (this.overlay) {
            this.overlay.remove();
            this.overlay = null;
        }
    },

    openHangarTestArea() {
        const run = () => {
            if (typeof hangarTestArena === 'undefined') return;
            this.stopHangarPreview();
            hangarTestArena.show({
                shipId: this.hangarShipId || 'player_scrap',
                onClose: () => {
                    if (this.isVisible && this.hangarBayActive()) {
                        this.startHangarPreview();
                    }
                }
            });
        };
        if (typeof ensureVfEditors === 'function') ensureVfEditors(run);
        else run();
    },

    close() {
        if (typeof startScreenManager !== 'undefined' && startScreenManager.isOverlayOpen()) {
            startScreenManager.hideOverlay();
            return;
        }
        const hasProfile = typeof profileManager !== 'undefined' && profileManager.hasActiveProfile();
        // Station is the hub while a profile is loaded — keep it open.
        if (hasProfile) return;

        const cb = this.onClose;
        this.onClose = null;
        if (typeof menuStateManager !== 'undefined') {
            menuStateManager.setScreen('start');
        }
        if (typeof cb === 'function') {
            cb();
        } else if (typeof startScreenManager !== 'undefined') {
            startScreenManager.show({ forceMenu: true });
        }
        this.hide();
    },

    logout() {
        this.closeMenuTab(true);
        this.hide();
        if (typeof profileManager !== 'undefined') profileManager.logout();
        if (typeof startScreenManager !== 'undefined') {
            // Dev-editor restore is for page reloads only, not for a logout.
            startScreenManager._purposeRestored = true;
            startScreenManager.show({ forceMenu: true });
        }
    },
});

// The power-on flicker is a one-shot: drop its class when it ends so no later
// style change (hover, focus, mouse out) can replay it.
document.addEventListener('animationend', (e) => {
    if (e.animationName !== 'hs-holo-on') return;
    const host = e.target && e.target.closest ? e.target.closest('.holo-on') : null;
    if (host) host.classList.remove('holo-on');
}, true);
