"use strict";

// HomeStationUI methods: the "ship anatomy" modal, opened from the STATION view without
// navigating away. Its editor is the wizard's CONFIGURE SHIP (see anatomy-parts-editor.js).
extendClass(HomeStationUI, {
    /** True while the hangar bay stage is live on screen — either the full HANGAR tab
     *  or this modal — so the many `this.tab === 'hangar'` redraw gates elsewhere also
     *  fire for the modal instead of silently dropping every interactive drag frame. */
    hangarBayActive() {
        return this.tab === 'hangar' || !!this._anatomyModalShipId;
    },
    /** True when the hangar ship-tree sidebar is the place to edit selections.
     *  The anatomy modal has no tree — clicks must open floating style panels. */
    hangarSidebarOpen() {
        if (this._anatomyModalShipId) return false;
        return !this._hangarLeftCollapsed;
    },
    /** NOSE / WINGS / AFT switch: the area's editor icon in its editor colour; switched off it is hollow. */
    anatomyAreaBtnHtml(shipId, area) {
        const A = {
            front: { name: 'NOSE', color: '#ff5c6c', rows: ['...#...', '..###..', '..###..', '.#####.', '.#####.', '#######', '.......'] },
            wing: { name: 'WINGS', color: '#5ee07a', rows: ['.......', '##...##', '###.###', '#######', '###.###', '#.....#', '.......'] },
            back: { name: 'AFT', color: '#c07bff', rows: ['#######', '#######', '.##.##.', '.##.##.', '..#.#..', '.......', '..#.#..'] }
        }[area];
        const on = shipLoadoutManager.isAreaEnabled(shipId, area);
        const cells = A.rows.map((row, y) => Array.from(row).map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');
        const locked = !on && !profileManager.isShipAreaUnlocked(area);
        const label = A.name + (locked ? ' LOCKED · UNLOCK IN UPGRADE → TREE → FLEET' : on ? ' ON' : ' OFF');
        return `<button type="button" class="hs-anatomy-area-btn${on ? ' is-on' : ''}" data-anatomy-modal-area="${area}" style="--area:${locked ? '#6b7486' : A.color}${locked ? ';opacity:0.55' : ''}" ` +
            `title="${label}" aria-label="${label}" aria-pressed="${on}">` +
            `<svg viewBox="0 0 7 7" width="21" height="21" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${cells}"/></svg><span>${A.name}${locked ? ' 🔒' : ''}</span></button>`;
    },

    /** Switches nose, wings or aft; what was mounted there stays usable. */
    toggleAnatomyArea(shipId, area) {
        const on = shipLoadoutManager.isAreaEnabled(shipId, area);
        if (on && area !== 'back') {
            // The first gun moves onto the core instead of being lost with its area.
            const L = JSON.parse(JSON.stringify(shipLoadoutManager.getLoadout(shipId)));
            const own = (L.weaponMounts || {})['0'];
            const there = area === 'front'
                ? !own || own.area === 'front' || (own.area === 'hull' && own.seg === 'front')
                : !!own && (own.area === 'wing' || (own.area === 'hull' && own.seg === 'wingLeft'));
            if (there) {
                L.weaponMounts = Object.assign({}, L.weaponMounts, { 0: { area: 'center', split: !!(own && own.split), off: 0.2, ny: 0.3, fixed: true } });
                shipLoadoutManager.setLoadout(shipId, L);
            }
        }
        if (!shipLoadoutManager.setAreaEnabled(shipId, area, !on).ok) return;
        if (this._anatomyEditor) {
            this._anatomyEditor._editSel = null;
            this._anatomyEditor.loadAnatomy();
        }
        this.refreshAnatomyAreaBtns(shipId);
    },

    refreshAnatomyAreaBtns(shipId) {
        const modal = this.overlay && this.overlay.querySelector('[data-anatomy-modal]');
        if (!modal) return;
        modal.querySelectorAll('[data-anatomy-modal-area]').forEach((btn) => {
            btn.outerHTML = this.anatomyAreaBtnHtml(shipId, btn.getAttribute('data-anatomy-modal-area'));
        });
    },

    renderShipAnatomyModalHtml(shipId) {
        return `<div class="hs-anatomy-modal-overlay" data-anatomy-modal role="dialog" aria-modal="true" aria-label="Ship anatomy">` +
            `<div class="hs-anatomy-modal">` +
            `<div class="hs-anatomy-modal-head">` +
            `<span class="hs-anatomy-modal-title">${this.shipName(shipId)} · ANATOMY</span>` +
            `<span class="hs-anatomy-areas" role="group" aria-label="Ship areas">` +
            ['front', 'wing', 'back'].map((area) => this.anatomyAreaBtnHtml(shipId, area)).join('') +
            `</span>` +
            `<button type="button" class="hs-anatomy-modal-reset action-button" data-anatomy-modal-reset title="Reset the whole anatomy to its defaults">RESET ANATOMY</button>` +
            `<button type="button" class="hs-anatomy-modal-close" data-anatomy-modal-close aria-label="Close">✕</button>` +
            `</div>` +
            `<div class="hs-anatomy-stage">` +
            `<canvas class="ps-parts-canvas" aria-label="Ship anatomy"></canvas>` +
            `<div class="ps-shape-bar"></div>` +
            `</div>` +
            `</div></div>`;
    },

    /**
     * Open ship anatomy as a modal inside the station screen (.home-station-content):
     * dimmed overlay + dialog over the tab body, not over the browser/bezel.
     */
    openShipAnatomyModal(shipId) {
        if (!shipId || !this.overlay) return;
        // Drop a previous modal without a station refresh (we're mounting a new one).
        const prev = this.overlay.querySelector('[data-anatomy-modal]');
        if (prev) prev.remove();
        if (this._anatomyModalKeyHandler) {
            document.removeEventListener('keydown', this._anatomyModalKeyHandler);
            this._anatomyModalKeyHandler = null;
        }
        this.hangarShipId = shipId;
        this._anatomyModalShipId = shipId;
        this._hangarFit = null;
        const root = this.overlay.querySelector('.vf-browser-shell .home-station-content')
            || this.overlay.querySelector('.home-station-content');
        if (!root) {
            this._anatomyModalShipId = null;
            return;
        }
        root.insertAdjacentHTML('beforeend', this.renderShipAnatomyModalHtml(shipId));
        // A page reload comes back into the editor.
        if (typeof menuStateManager !== 'undefined') menuStateManager.save({ anatomy: shipId });
        this.bindShipAnatomyModalEvents();
        // The editor ships with the profile bundle.
        const start = () => {
            const modal = this.overlay && this.overlay.querySelector('[data-anatomy-modal]');
            if (modal && this._anatomyModalShipId === shipId) this.startAnatomyEditor(shipId, modal);
        };
        if (typeof profileSelectionManager !== 'undefined') start();
        else window.ensureVfProfiles(start);
    },

    closeShipAnatomyModal(opts) {
        if (!this.overlay) return;
        const had = !!this._anatomyModalShipId
            || !!this.overlay.querySelector('[data-anatomy-modal]');
        const modal = this.overlay.querySelector('[data-anatomy-modal]');
        if (modal) modal.remove();
        this._anatomyModalShipId = null;
        if (this._anatomyModalKeyHandler) {
            document.removeEventListener('keydown', this._anatomyModalKeyHandler);
            this._anatomyModalKeyHandler = null;
        }
        this._anatomyEditor = null;
        if (had && typeof menuStateManager !== 'undefined') menuStateManager.save({ anatomy: null });
        // The station ship row's own thumb/stats may have changed (e.g. an area
        // toggled off changes stats) — refresh it now that the modal is gone.
        if (had && this.tab === 'station' && !(opts && opts.skipRefresh)) this.createUI();
    },

    bindShipAnatomyModalEvents() {
        const modal = this.overlay && this.overlay.querySelector('[data-anatomy-modal]');
        if (!modal) return;
        const closeBtn = modal.querySelector('[data-anatomy-modal-close]');
        if (closeBtn) closeBtn.addEventListener('click', () => this.closeShipAnatomyModal());
        modal.addEventListener('click', (e) => {
            if (e.target === modal) this.closeShipAnatomyModal();
        });
        // Shape / link chips under the ship: the editor redraws them, so the dialog listens for them.
        modal.addEventListener('click', (e) => {
            const chip = e.target.closest('[data-ps-style]');
            if (chip && this._anatomyEditor) this._anatomyEditor.setPartsStyle(chip.getAttribute('data-ps-style'), chip.getAttribute('data-ps-value'));
        });
        // One listener on the dialog: the switches are redrawn after every change.
        modal.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-anatomy-modal-area]');
            if (btn && this._anatomyModalShipId) this.toggleAnatomyArea(this._anatomyModalShipId, btn.getAttribute('data-anatomy-modal-area'));
        });
        const resetBtn = modal.querySelector('[data-anatomy-modal-reset]');
        if (resetBtn) resetBtn.addEventListener('click', () => {
            const sid = this._anatomyModalShipId || this.hangarShipId;
            if (!sid || !window.confirm('Reset the whole anatomy of this ship to its defaults?')) return;
            ['area', 'wing', 'spine'].forEach((scope) => this.resetAnatomyPanel(scope, sid));
            if (this._anatomyEditor) this._anatomyEditor.loadAnatomy();
            this.refreshAnatomyAreaBtns(sid);
            if (this.showStatusToast) this.showStatusToast('ANATOMY RESET');
        });
        this._anatomyModalKeyHandler = (e) => {
            if (e.key === 'Escape') this.closeShipAnatomyModal();
        };
        document.addEventListener('keydown', this._anatomyModalKeyHandler);
    },
});
