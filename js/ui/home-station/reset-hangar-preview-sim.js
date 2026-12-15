"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    resetHangarPreviewSim() {
        const canvas = this._hangarPreviewCanvas;
        if (!canvas) return;
        const shipId = this.hangarShipId || 'player_scrap';
        // Layout-applied model: its size is what gets drawn and where mounts fire from.
        const model = this.getHangarPreviewModel(shipId);
        const size = this.hangarCloseupSize(model, canvas.width, canvas.height);
        this._hangarPreviewShipId = shipId;
        this._hangarPreviewSim = {
            player: {
                x: (canvas.width - size.width) / 2,
                y: canvas.height * 0.68,
                width: size.width,
                height: size.height,
                dir: 1
            },
            // Target at the top (sized and moved in updateHangarPreviewSim).
            // Same defaults the game spawns with (spawn-enemy.js).
            enemy: {
                x: 0, y: 0, width: 1, height: 1,
                type: 'spaceship', faction: 'pirate', enemyClass: 'assault', tier: 1, level: 1,
                maxHealth: 120, health: 120, shieldMax: 40, shield: 40,
                sinceHit: 0, respawn: 0, hitFlash: 0
            },
            damageTexts: [],
            bullets: [],
            thrust: [],
            phase: 0,
            shootAcc: 0,
            burstLeft: 0,
            burstGap: 0,
            nextBurst: 900,
            mode: 'fly',
            modeTimer: 1800
        };
        this._hangarPreviewLastTs = 0;
    },

    destroyHangarPanelResize() {
        if (this._hangarPanelResize) {
            this._hangarPanelResize.destroy();
            this._hangarPanelResize = null;
        }
    },

    setupHangarPanelResize() {
        this.destroyHangarPanelResize();
        if (!this.overlay || typeof setupPanelResize !== 'function') return;
        const body = this.overlay.querySelector('.hs-hangar-split');
        if (!body) return;
        this._hangarPanelResize = setupPanelResize({
            body,
            root: body,
            storageKey: 'hsHangarPanelWidths',
            leftVar: '--hs-hangar-left-w',
            rightVar: '--hs-hangar-right-w',
            defaults: { left: 320, right: 220 },
            mins: { left: 240, right: 160, center: 140 },
            isRightHidden: () => !!this._hangarRightCollapsed,
            hiddenRightW: 44
        });
    },

    destroyHangarInvResize() {
        if (this._hangarInvResizeOff) {
            this._hangarInvResizeOff();
            this._hangarInvResizeOff = null;
        }
    },

    /** Dedicated drag handle for the bay inventory column (--hs-inv-w): a single standalone
     *  track, not a left/right pair around a flexible centre, so this doesn't reuse
     *  setupPanelResize — it only ever touches its own custom property, never the
     *  grid-template-columns of sibling tracks (--hs-hangar-left-w stays independently
     *  resizable via setupHangarPanelResize). */
    setupHangarInvResize() {
        this.destroyHangarInvResize();
        const body = this.overlay && this.overlay.querySelector('.hs-hangar-split');
        const handle = this.overlay && this.overlay.querySelector('.hs-hangar-inv > .pe-resize-handle[data-resize="inv"]');
        if (!body || !handle) return;
        const MIN_W = 280;
        const MAX_W = 640;
        let dragging = false;
        let startX = 0;
        let startW = 0;
        const invAside = () => this.overlay && this.overlay.querySelector('.hs-hangar-inv');
        const onMove = (e) => {
            if (!dragging) return;
            const aside = invAside();
            if (!aside) return;
            const rect = aside.getBoundingClientRect();
            const sc = aside.offsetWidth && rect.width ? rect.width / aside.offsetWidth : 1;
            const w = Math.round(Math.max(MIN_W, Math.min(MAX_W, startW + (e.clientX - startX) / sc)));
            body.style.setProperty('--hs-inv-w', `${w}px`);
        };
        const onUp = () => {
            if (!dragging) return;
            dragging = false;
            document.body.classList.remove('pe-resizing');
            handle.classList.remove('pe-resize-active');
            const aside = invAside();
            if (aside) {
                try { localStorage.setItem('vf_hs_bay_inv_w', String(aside.offsetWidth)); } catch (_) { /* ignore */ }
            }
        };
        const onDown = (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            const aside = invAside();
            if (!aside) return;
            dragging = true;
            startX = e.clientX;
            startW = aside.offsetWidth;
            document.body.classList.add('pe-resizing');
            handle.classList.add('pe-resize-active');
        };
        handle.addEventListener('mousedown', onDown);
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        window.addEventListener('blur', onUp);
        this._hangarInvResizeOff = () => {
            handle.removeEventListener('mousedown', onDown);
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            window.removeEventListener('blur', onUp);
        };
    },

    toggleHangarSidebar(side) {
        if (side === 'left') {
            return; // ship sidebar stays open
        } else if (side === 'right') {
            this._hangarRightCollapsed = !this._hangarRightCollapsed;
        }
        try {
            localStorage.setItem('vf_hs_hangar_sidebar_prefs_v1', JSON.stringify({
                left: this._hangarLeftCollapsed,
                right: this._hangarRightCollapsed
            }));
        } catch (e) { /* ignore */ }
        this.createUI();
    },

    toggleHangarAreaGuides() {
        this._hangarShowGuides = !this._hangarShowGuides;
        this._hangarSegmentHover = null;
        this._hangarSelectedModule = null;
        this.drawHangarBay();
        const button = this.overlay && this.overlay.querySelector('#hsToggleAreaGuides');
        if (button) button.textContent = this._hangarShowGuides ? 'HIDE AREAS' : 'SHOW AREAS';
    },

    recalculateHangarAreas() {
        this._hangarSegmentHover = null;
        this._hangarSelectedModule = null;
        this._hangarWingDragState = null;
        this.drawHangarBay();
        this.updateHangarSlotPins(this._hangarLastModel);
    },

    resetHangarAnatomy() {
        const shipId = this.hangarShipId || 'player_scrap';
        if (typeof shipLoadoutManager !== 'undefined') {
            const loadout = shipLoadoutManager.getLoadout(shipId);
            loadout.wingOffsetX = 0;
            loadout.wingOffsetY = 0;
            loadout.wingConnectionY = 0;
            loadout.wingConnectionYEnd = 0;
            loadout.wingConnectionWidth = 0.1;
            loadout.wingRotation = 0;
            loadout.voxelScale = 0.5;
            loadout.wingConnectionVoxelScale = 0;
            loadout.wingConnectionStyle = 'strut';
            loadout.spineConnectionStyle = 'strut';
            loadout.spineConnectionWidth = 0.18;
            loadout.spineConnectionX = 0;
            loadout.wingConnectionWidthEnd = 0;
            loadout.wingJointSides = null;
            loadout.spineConnectionWidthEnd = 0;
            loadout.spineJoints = null;
            loadout.spineJointScale = {};
            loadout.hideWingConnection = false;
            loadout.hideSpineFront = false;
            loadout.hideSpineBack = false;
            loadout.segmentScale = {};
            loadout.segmentOffset = {};
            loadout.moduleOffset = {};
            loadout.moduleOffsets = {};
            // Moved empty slots go back to their default spots too.
            loadout.slotAnchors = {};
            loadout.singleWeaponSide = null;
            // Restore the hull profile's anatomy signature (scrap = no wings,
            // interceptor = no aft, heavy = no nose), then layer faction stock.
            loadout.disabledAreas = shipLoadoutManager.getShipRoleDisabledAreas
                ? shipLoadoutManager.getShipRoleDisabledAreas(shipId)
                : { front: false, back: false, wing: false };
            const coreGun = shipLoadoutManager.getShipRoleCoreGun
                ? shipLoadoutManager.getShipRoleCoreGun(shipId) : null;
            if (coreGun) {
                loadout.weaponMounts = Object.assign({}, loadout.weaponMounts, {
                    0: { area: 'center', split: coreGun === 'split', off: 0.2, ny: 0.5, fixed: true }
                });
            }
            // Factions with a stock anatomy reset to that instead of the bare frame.
            if (shipLoadoutManager.applyFactionLayoutDefaults) shipLoadoutManager.applyFactionLayoutDefaults(loadout);
            shipLoadoutManager.setLoadout(shipId, loadout);
        }
        if (typeof shipConfigManager !== 'undefined') {
            const stockUv = shipLoadoutManager.getFactionLayoutDefaults
                ? (shipLoadoutManager.getFactionLayoutDefaults(
                    typeof factionShipStyles !== 'undefined' && factionShipStyles.resolveActiveFaction
                        ? factionShipStyles.resolveActiveFaction() : null) || {}).segmentUv
                : null;
            shipConfigManager.setConfig(shipId, { segmentUv: stockUv || null });
        }
        if (typeof profileManager !== 'undefined' && profileManager.getActiveProfile) {
            const profile = profileManager.getActiveProfile();
            if (profile) {
                if (profile.segmentShapeVariants) delete profile.segmentShapeVariants[shipId];
                if (profile.wingStyleSymmetry) delete profile.wingStyleSymmetry[shipId];
                // Faction stock wing shapes / symmetry, if it has any.
                const stock = shipLoadoutManager.getFactionLayoutDefaults
                    ? shipLoadoutManager.getFactionLayoutDefaults(
                        typeof factionShipStyles !== 'undefined' && factionShipStyles.resolveActiveFaction
                            ? factionShipStyles.resolveActiveFaction() : null)
                    : null;
                if (stock && stock.segmentShapeVariants) {
                    profile.segmentShapeVariants = profile.segmentShapeVariants || {};
                    profile.segmentShapeVariants[shipId] = stock.segmentShapeVariants;
                }
                if (stock && stock.wingStyleSymmetry != null) {
                    profile.wingStyleSymmetry = profile.wingStyleSymmetry || {};
                    profile.wingStyleSymmetry[shipId] = stock.wingStyleSymmetry;
                }
                if (profileManager.save) profileManager.save();
            }
        }
        this._hangarSegmentHover = null;
        this._hangarSelectedModule = null;
        // Reset also re-fits and re-centres the ship in the bay.
        this._hangarFit = null;
        this._hangarBayPanX = 0;
        this._hangarBayPanY = 0;
        this.createUI();
    },

    /** Store the current ship anatomy as this faction's RESET ANATOMY target. */
    saveHangarAnatomyDefault() {
        if (typeof shipLoadoutManager === 'undefined' || !shipLoadoutManager.saveFactionLayoutDefault) return;
        const ok = shipLoadoutManager.saveFactionLayoutDefault(this.hangarShipId || 'player_scrap');
        const btn = this.overlay && this.overlay.querySelector('#hsSaveAnatomyDefault');
        if (btn) {
            btn.textContent = ok ? 'SAVED AS DEFAULT' : 'SAVE FAILED';
            setTimeout(() => { btn.textContent = 'SET AS DEFAULT'; }, 1500);
        }
    },

    startHangarPreview() {
        this.stopHangarPreview();
        if (!this.overlay) return;
        const canvas = this.overlay.querySelector('#hsHangarPreview');
        if (!canvas) return;
        this._hangarPreviewCanvas = canvas;
        this._hangarPreviewCtx = canvas.getContext('2d');
        // Fill the whole viewport (it is much taller than the old fixed
        // 240×360 canvas); refit when the panel resizes.
        const viewport = canvas.parentElement;
        const fit = () => {
            if (!viewport) return;
            // Cap the backing store: CSS scales the pixel canvas up. Full-viewport
            // buffers (often 500×800+) at 30 fps were a hangar FPS sink.
            const maxW = 320;
            const cssW = Math.max(120, Math.floor(viewport.clientWidth));
            const cssH = Math.max(160, Math.floor(viewport.clientHeight));
            const scale = Math.min(1, maxW / cssW);
            const w = Math.max(120, Math.floor(cssW * scale));
            const h = Math.max(160, Math.floor(cssH * scale));
            if (canvas.width === w && canvas.height === h) return;
            canvas.width = w;
            canvas.height = h;
            this.resetHangarPreviewSim();
        };
        fit();
        if (viewport && typeof ResizeObserver !== 'undefined') {
            this._hangarPreviewResizeObs = new ResizeObserver(fit);
            this._hangarPreviewResizeObs.observe(viewport);
        }
        this.resetHangarPreviewSim();
        this.bindHangarPreviewZoom();
        // Shared station ticker (~30 fps) — one RAF chain for hangar + fleet.
        if (typeof vfStationAnim !== 'undefined' && vfStationAnim.subscribe) {
            vfStationAnim.subscribe('hangarPreview', (dt) => {
                if (!this.isVisible || this.tab !== 'hangar') {
                    vfStationAnim.unsubscribe('hangarPreview');
                    this._hangarPreviewAnimId = 0;
                    return;
                }
                this.updateHangarPreviewSim(dt);
                this.drawHangarPreview();
            }, 30);
            this._hangarPreviewAnimId = 1;
        } else {
            const frameInterval = 1000 / 30;
            const loop = (ts) => {
                if (!this.isVisible || this.tab !== 'hangar') {
                    this._hangarPreviewAnimId = 0;
                    return;
                }
                this._hangarPreviewAnimId = requestAnimationFrame(loop);
                if (document.hidden) return;
                if (!this._hangarPreviewLastTs) this._hangarPreviewLastTs = ts;
                const elapsed = ts - this._hangarPreviewLastTs;
                if (elapsed < frameInterval) return;
                const dt = Math.min(50, elapsed);
                this._hangarPreviewLastTs = ts;
                this.updateHangarPreviewSim(dt);
                this.drawHangarPreview();
            };
            this._hangarPreviewAnimId = requestAnimationFrame(loop);
        }
    },

    stopHangarPreview() {
        if (this._hangarPreviewResizeObs) {
            this._hangarPreviewResizeObs.disconnect();
            this._hangarPreviewResizeObs = null;
        }
        if (this._hangarPreviewWheelBound) {
            const viewport = this.overlay && this.overlay.querySelector('#hsHangarPreviewViewport');
            if (viewport) viewport.removeEventListener('wheel', this._hangarPreviewWheelBound);
            this._hangarPreviewWheelBound = null;
        }
        if (typeof vfStationAnim !== 'undefined' && vfStationAnim.unsubscribe) {
            vfStationAnim.unsubscribe('hangarPreview');
        }
        // Sentinel 1 = station-anim subscription; real ids are RAF handles.
        if (this._hangarPreviewAnimId && this._hangarPreviewAnimId !== 1) {
            cancelAnimationFrame(this._hangarPreviewAnimId);
        }
        this._hangarPreviewAnimId = null;
        this._hangarPreviewLastTs = 0;
        this._hangarPreviewSim = null;
        this._hangarPreviewCanvas = null;
        this._hangarPreviewCtx = null;
        this._hangarPreviewShipId = null;
    },

    _bindHangarEvents() {
        // Bind events for the new HangarUI module
        if (!this.hangarUI || !this.overlay) return;

        // Slot selection
        this.overlay.addEventListener('click', (e) => {
            const slotItem = e.target.closest('.hs-slot-item');
            if (slotItem) {
                const idx = parseInt(slotItem.dataset.slotIdx);
                this.hangarUI.onSlotSelected(idx);
            }
        });

        // Collapse/Expand sidebars
        this.overlay.addEventListener('click', (e) => {
            const collapseBtn = e.target.closest('.hs-hangar-collapse-btn');
            if (collapseBtn) {
                const side = collapseBtn.dataset.side;
                if (side === 'left') {
                    this.hangarUI.leftCollapsed = !this.hangarUI.leftCollapsed;
                } else if (side === 'right') {
                    this.hangarUI.rightCollapsed = !this.hangarUI.rightCollapsed;
                }
                this.hangarUI.savePrefs();
                this.createUI();
            }
        });

        // Equipment selection
        this.overlay.addEventListener('change', (e) => {
            const select = e.target.closest('.hs-hangar-slot-select');
            if (select) {
                const idx = parseInt(select.dataset.slotIdx);
                const newId = select.value;
                this.hangarUI.onSlotEquipmentChange(idx, newId);
            }
        });
    },
});
