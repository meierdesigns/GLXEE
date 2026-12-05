"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    /** pointerup: commit the drag, or treat a still click as a selection. */
    onHangarDragUp(h, e) {
        if (!h.drag) return;
        if (h.drag.jointScale) {
            // Resizing a joint keeps it selected; no panel churn.
            h.drag = null;
            this._hangarWingDragState = null;
            if (this._hangarLiveDrawRaf) {
                cancelAnimationFrame(this._hangarLiveDrawRaf);
                this._hangarLiveDrawRaf = 0;
            }
            h.canvas.classList.remove('is-wing-scaling');
            if (h.canvas.hasPointerCapture(e.pointerId)) h.canvas.releasePointerCapture(e.pointerId);
            this.drawHangarBay();
            return;
        }
        if (h.drag.rotateHandle) {
            // Rotating keeps the wing selected; just settle the drag.
            h.drag = null;
            this._hangarWingDragState = null;
            if (this._hangarLiveDrawRaf) {
                cancelAnimationFrame(this._hangarLiveDrawRaf);
                this._hangarLiveDrawRaf = 0;
            }
            h.canvas.classList.remove('is-wing-dragging');
            if (h.canvas.hasPointerCapture(e.pointerId)) h.canvas.releasePointerCapture(e.pointerId);
            h.canvas.style.cursor = 'grab';
            this.drawHangarBay();
            return;
        }
        const wasPanning = !!h.drag.pan;
        const stillClick = Math.abs(e.clientX - h.drag.startX) < 4 && Math.abs(e.clientY - h.drag.startY) < 4;
        const movingModule = !!h.drag.module;
        const clickedModule = movingModule && !h.drag.moved ? h.drag.module : null;
        const clickedSegment = !movingModule && !wasPanning && !h.drag.moved
            ? h.drag.segment
            : null;
        const clickedConnector = !!h.drag.connector && !movingModule && !wasPanning && !h.drag.moved;
        const clickedSegmentSide = clickedSegment ? h.drag.side : null;
        const clickedSpine = clickedConnector ? h.drag.spine || null : null;
        this.applyHangarDrag(h, e);
        h.drag = null;
        this._hangarWingDragState = null;
        if (this._hangarLiveDrawRaf) {
            cancelAnimationFrame(this._hangarLiveDrawRaf);
            this._hangarLiveDrawRaf = 0;
        }
        h.canvas.classList.remove('is-wing-dragging');
        h.canvas.classList.remove('is-wing-scaling');
        h.canvas.classList.remove('is-module-dragging');
        h.canvas.classList.remove('is-panning');
        if (h.canvas.hasPointerCapture(e.pointerId)) h.canvas.releasePointerCapture(e.pointerId);
        if (wasPanning && stillClick) {
            // A still click on empty space deselects part and joint.
            this._hangarSelectedArea = null;
            this._hangarSelectedConnection = null;
            if (this.overlay) {
                this.overlay.querySelectorAll('.hs-floating-area-style').forEach((el) => el.remove());
            }
        }
        if (wasPanning) {
            // Panning ended — resync the dropdown cards/pins/links now,
            // rather than on every frame while dragging.
            h.canvas.style.cursor = 'grab';
            this.drawHangarBay();
            return;
        }
        // A plain click (no drag) on an on-ship component opens its
        // dropdown — the only place the per-module skin selector lives —
        // so a component can be reskinned by clicking it directly instead
        // of having to find the matching card by its label first.
        let moduleToSelect = null;
        let floatingArea = null;
        let floatingConnection = null;
        this._hangarSelectedConnection = null;
        this._hangarSelectedArea = null;
        let floatingSpine = null;
        if (clickedSpine) {
            floatingSpine = clickedSpine;
            this._hangarSuppressNextOutsideClick = true;
        } else if (clickedConnector) {
            floatingConnection = clickedSegmentSide === 'left' ? 'wingLeft' : 'wingRight';
            this._hangarSuppressNextOutsideClick = true;
        } else if (clickedSegment) {
            // A hull click selects that area itself. It used to route
            // through the first module mounted there, so clicking the nose
            // opened the laser instead of the nose section. Modules stay
            // reachable through their own pin.
            const area = clickedSegment === 'wing'
                ? (clickedSegmentSide === 'left' ? 'wingLeft' : 'wingRight')
                : clickedSegment;
            floatingArea = area;
            if (typeof window.componentTree !== 'undefined'
                && window.componentTree.setNodeExpanded) {
                // Symmetric wings live in one merged WINGS branch.
                const treeArea = (area === 'wingLeft' || area === 'wingRight')
                    && typeof profileManager !== 'undefined'
                    && profileManager.getWingStyleSymmetry(this.hangarShipId || 'player_scrap')
                    ? 'wings'
                    : area;
                window.componentTree.setNodeExpanded(`hs-tree-area-${treeArea}`, true);
            }
            this._hangarOpenSlot = null;
            this._hangarSuppressNextOutsideClick = true;
        } else if (clickedModule) {
            const slotIndex = this.findHangarSlotIndexForModule(clickedModule);
            if (slotIndex != null) {
                moduleToSelect = { kind: clickedModule.kind, index: slotIndex };
                this._hangarOpenSlot = { kind: clickedModule.kind, index: slotIndex };
                // createUI() below replaces the canvas with a fresh
                // element; the browser still fires a native 'click'
                // right after this pointerup, targeting the now-detached
                // old canvas. The document-level outside-click watcher
                // (bindHangarSlotEvents) can't recognize that stale,
                // parentless target as "inside" the hangar bay, so
                // without this guard it closed the slot we just opened
                // in the same gesture.
                this._hangarSuppressNextOutsideClick = true;
            }
        }
        // Keep the side dropdown open while an individual module moves.
        // Still refresh canvas + pink pins without rebuilding the hangar DOM.
        // Anatomy modal: never createUI — that remounts the floating dialog.
        if (movingModule && !clickedModule) this.drawHangarBay();
        else if (this._anatomyModalShipId) this.drawHangarBay();
        else this.createUI();

        // Show component details in sidebar AFTER createUI(). With the ship
        // tree open, jump to the slot's own entry there instead of swapping
        // the sidebar over to the details view.
        if (moduleToSelect) {
            // Tree shown: jump to the slot there. Otherwise nothing extra —
            // the separate component details panel is not used for slots.
            if (this.hangarSidebarOpen()) this.focusTreeSlot(moduleToSelect.kind, moduleToSelect.index);
            if (this.panHangarToSelection) this.panHangarToSelection();
            return;
        }
        // With the ship sidebar open, its tree already holds every setting:
        // open the matching section there instead of a second panel on top
        // of the bay.
        if (this.hangarSidebarOpen() && (floatingSpine || floatingConnection || floatingArea)) {
            let nodeId;
            if (floatingSpine) {
                this._hangarSelectedConnection = floatingSpine;
                nodeId = 'hs-tree-conn-hull';
            } else if (floatingConnection) {
                this._hangarSelectedConnection = floatingConnection;
                nodeId = 'hs-tree-conn-wing';
            } else {
                this._hangarSelectedArea = floatingArea;
                const wing = floatingArea === 'wingLeft' || floatingArea === 'wingRight';
                const merged = wing && typeof profileManager !== 'undefined'
                    && profileManager.getWingStyleSymmetry(this.hangarShipId || 'player_scrap');
                nodeId = `hs-tree-area-${merged ? 'wings' : floatingArea}`;
            }
            this.focusTreeSection(nodeId);
            // focusTreeSection bails (no redraw) when the tree node is missing; the wing rotation knob
            // only appears once the bay is redrawn with the new selected area.
            this.drawHangarBay();
            if (this.panHangarToSelection) this.panHangarToSelection();
            return;
        }
        if (floatingSpine) {
            this.showFloatingSpineConnectionStyle(floatingSpine === 'spineBack' ? 'back' : 'front', floatingSpine);
            if (this.panHangarToSelection) this.panHangarToSelection();
        } else if (floatingConnection) {
            this.showFloatingConnectionStyle(floatingConnection);
            if (this.panHangarToSelection) this.panHangarToSelection();
        } else if (floatingArea) {
            this.showFloatingAreaStyle(floatingArea);
            if (this.panHangarToSelection) this.panHangarToSelection();
        }
    },

    /**
     * Open a slot's entry in the sidebar tree: expand its area section (and
     * the entry itself), scroll it into view and flash it. Returns false if
     * the tree has no entry for that slot.
     */
    focusTreeSlot(kind, index) {
        if (!this.overlay) return false;
        const item = this.overlay.querySelector(`#hs-tree-slot-${kind}-${index}`);
        if (!item) return false;
        const branch = item.closest('.hs-tree-branch');
        if (branch && branch.id) {
            branch.parentElement.querySelectorAll(':scope > .hs-tree-branch').forEach((other) => {
                other.open = other === branch;
                if (window.componentTree && window.componentTree.setNodeExpanded) {
                    window.componentTree.setNodeExpanded(other.id, other.open);
                }
            });
        }
        item.open = true;
        if (window.componentTree && window.componentTree.setNodeExpanded) {
            window.componentTree.setNodeExpanded(item.id, true);
        }
        item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        item.classList.add('is-focused');
        setTimeout(() => item.classList.remove('is-focused'), 900);
        return true;
    },

    /** Expand one sidebar tree section, collapse its sibling sections, and scroll it into view. */
    focusTreeSection(nodeId) {
        if (!this.overlay) return;
        const node = this.overlay.querySelector(`#${nodeId}`);
        if (!node) return;
        node.parentElement.querySelectorAll(':scope > .hs-tree-branch').forEach((branch) => {
            branch.open = branch === node;
            if (window.componentTree && window.componentTree.setNodeExpanded) {
                window.componentTree.setNodeExpanded(branch.id, branch.open);
            }
        });
        node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        node.classList.add('is-focused');
        setTimeout(() => node.classList.remove('is-focused'), 900);
        this.drawHangarBay();
    },

    cancelHangarDrag(h) {
        h.drag = null;
        this._hangarWingDragState = null;
        h.canvas.classList.remove('is-wing-dragging');
        h.canvas.classList.remove('is-wing-scaling');
        h.canvas.classList.remove('is-module-dragging');
        h.canvas.classList.remove('is-panning');
    },

    // Scroll-wheel zoom, centered on the ship. The dropdown cards/pins
    // resync only after scrolling stops (debounced), same reasoning as
    // the pan-end resync above — repositioning that DOM every wheel tick
    // would fight the in-progress gesture instead of following it.
    /**
     * One zoom step in (dir > 0) or out. Above one pixel per voxel the bay
     * magnifies in whole pixels, so a step moves by at least one pixel;
     * below that it shrinks smoothly (down to 12 %).
     */
    hangarBayZoomBy(dir) {
        const ref = Math.max(1, this._hangarRefCell || 1);
        const z = Math.max(0.12, Math.min(4, this._hangarZoomTarget || this._hangarBayZoom || 1));
        let target;
        if (ref * z <= 1.0001 && dir < 0) {
            target = z / 1.15;
        } else {
            const cur = Math.max(1, Math.round(ref * z));
            let next = Math.max(1, Math.round(ref * z * (dir > 0 ? 1.15 : 1 / 1.15)));
            if (dir > 0 && next <= cur) next = cur + 1;
            if (dir < 0 && next >= cur) next = cur - 1;
            target = next < 1 ? z / 1.15 : next / ref;
        }
        this.hangarZoomTo(target);
    },

    /** Ease the bay zoom to a target factor (frame-rate independent). */
    hangarZoomTo(target) {
        this._hangarZoomTarget = Math.max(0.12, Math.min(4, target));
        if (this._hangarZoomAnimating) return;
        this._hangarZoomAnimating = true;
        let last = performance.now();
        const tick = (now) => {
            const dt = Math.min(64, now - last);
            last = now;
            const cur = this._hangarBayZoom || 1;
            const goal = this._hangarZoomTarget;
            const k = 1 - Math.pow(0.001, dt / 1000 * 1.6); // ~180 ms settle
            let next = cur + (goal - cur) * k;
            const done = Math.abs(goal - cur) / goal < 0.004;
            if (done) next = goal;
            this._hangarBayZoom = next;
            if (!this.isVisible || !this.hangarBayActive()) {
                this._hangarZoomAnimating = false;
                return;
            }
            if (done) this._hangarZoomAnimating = false;
            this.drawHangarBay(!done);
            if (!done) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    },

    /** Slider position (0..100, logarithmic) <-> zoom factor (12 %..400 %). */
    hangarZoomToSlider(z) {
        return Math.round(100 * Math.log(z / 0.12) / Math.log(4 / 0.12));
    },

    syncHangarZoomSlider() {
        const slider = this.overlay && this.overlay.querySelector('#hsBayZoomSlider');
        if (!slider) return;
        const z = Math.max(0.12, Math.min(4, this._hangarBayZoom || 1));
        if (document.activeElement !== slider) slider.value = String(this.hangarZoomToSlider(z));
        const out = this.overlay.querySelector('#hsBayZoomOut');
        if (out) out.textContent = Math.round(z * 100) + '%';
    },

    /** Slider / FIT button. */
    hangarBayZoomStep(mode, value) {
        if (mode === 'fit') {
            this._hangarZoomTarget = 1;
            this._hangarBayZoom = 1;
            this._hangarRecenter = true;
            this.drawHangarBay();
        } else if (mode === 'set') {
            this.hangarZoomTo(0.12 * Math.pow(4 / 0.12, Number(value) / 100));
        } else {
            this.hangarBayZoomBy(mode === 'in' ? 1 : -1);
        }
    },

    onHangarBayWheel(e) {
        e.preventDefault();
        this.hangarBayZoomBy(e.deltaY < 0 ? 1 : -1);
    },

    applyHangarSlotChoice(kind, slotIndex, moduleId, sourceEl) {
        if (typeof shipLoadoutManager === 'undefined' || !shipLoadoutManager.setSlotModule) return;
        // Captured before setSlotModule mutates the loadout.
        const prevId = this.hangarSlotModuleId(kind, slotIndex);
        const clearedId = !moduleId ? prevId : null;
        const replacedId = (moduleId && prevId && prevId !== moduleId) ? prevId : null;
        const res = shipLoadoutManager.setSlotModule(this.hangarShipId, kind, slotIndex, moduleId);
        if (!res.ok) {
            let msg = 'SLOT UPDATE FAILED';
            if (res.reason === 'NEED_WEAPON') msg = 'NEED AT LEAST ONE WEAPON';
            if (res.reason === 'NEED_ENERGY') msg = 'NEED AN ENERGY CORE';
            if (res.reason === 'NEED_CHARGE_SHOT') msg = 'NEED CHARGE SHOT FIRST';
            if (res.reason === 'NEED_CHARGE_DRIVE') msg = 'NEED CHARGE DRIVE FIRST';
            if (res.reason === 'NO_SLOT') msg = 'NO SLOT';
            if (res.reason === 'TOO_BIG') {
                // Size is per slot: nose gun starts M, everything else S;
                // each can be upgraded — say which applies here.
                const slm = shipLoadoutManager;
                const split = slm.isSplitSlot && slm.isSplitSlot(this.hangarShipId, kind, slotIndex);
                msg = this.hangarModuleLabel(moduleId) + ' (' + slm.slotSizeLabel(res.need) + ')'
                    + ' DOESN\'T FIT · SLOT IS ' + slm.slotSizeLabel(res.have)
                    + (split ? ' (SPLIT) · MOVE IT TO THE CENTRE OR UPGRADE THE SLOT' : ' · UPGRADE THE SLOT');
            }
            if (res.reason === 'AREA_OFF') msg = 'THAT AREA IS OFF';
            if (sourceEl) this.playButtonResult(sourceEl, false, msg);
            else {
                // The hangar has no status line: show it as a toast.
                if (this.showStatusToast) this.showStatusToast(msg);
                if (this.drawHangarBay) this.drawHangarBay();
            }
            return;
        }
        if (typeof shipConfigManager !== 'undefined') {
            const active = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile())
                ? profileManager.getActiveProfile().activeShipId
                : this.hangarShipId;
            if (active === this.hangarShipId) {
                shipConfigManager.applyToRuntime(this.hangarShipId);
            }
        }
        if (typeof profileManager !== 'undefined') {
            const profile = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
            const bucket = shipLoadoutManager.kindToLoadoutKey(kind);
            if (profile) {
                // Unequip / replace: old part returns to ship cargo.
                const backId = clearedId || replacedId;
                if (backId && profileManager.fileUnequippedPart) {
                    profileManager.fileUnequippedPart(profile, this.hangarShipId, bucket, backId);
                }
                // Equip: leave cargo so filed+equipped stays 1 for a single instance.
                if (moduleId && profileManager.consumeFiledPart) {
                    profileManager.consumeFiledPart(profile, this.hangarShipId, bucket, moduleId);
                }
            }
        }
        this._hangarOpenSlot = null;
        const label = moduleId
            ? (this.hangarModuleLabel(moduleId) + ' EQUIPPED')
            : 'SLOT CLEARED';
        if (sourceEl) this.playButtonResult(sourceEl, true, label);
        else this.createUI(); // no success toast: the slot / inventory animation already shows it
    },
});
