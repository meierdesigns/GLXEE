"use strict";

// The ANATOMY modal runs the CONFIGURE SHIP editor of the profile wizard (parts-editor.js / parts-preview.js).
// This host inherits that editor and swaps the wizard's start options for the ship's real loadout.
extendClass(HomeStationUI, {
    createAnatomyEditor(shipId, root) {
        const slm = shipLoadoutManager;
        const host = Object.create(profileSelectionManager);
        const copy = (v) => JSON.parse(JSON.stringify(v || {}));
        const profile = () => (typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()
            ? profileManager.getActiveProfile() : null);
        const loadout = () => copy(slm.getLoadout(shipId));
        const gunOf = (L, i) => (L.weaponSlots || [])[i] || null;

        /** The loadout as it looks with the editor's current (maybe not yet saved) values. */
        const edited = () => {
            const o = host._startOpts, L = loadout();
            ['segmentOffset', 'segmentScale', 'moduleOffsets', 'weaponMounts'].forEach((k) => { L[k] = copy(o[k]); });
            slm.applyLinkStyles(L, o.styles);
            if (o.wingSpread != null) L.wingOffsetX = o.wingSpread;
            if (o.wingRotation != null) L.wingRotation = o.wingRotation;
            return L;
        };

        Object.assign(host, {
            overlay: root,
            _partsConfig: true,
            _partsCardsTop: 8,
            _editSel: null,
            _shipProfile: typeof profileManager !== 'undefined' ? profileManager.getActiveProfile() : null,     // tree limits
            _partsLock: null, _partsZoom: 0, _partsPan: { x: 0, y: 0 }, _partsHold: null, _partsSettle: null,
            _partsSnapped: null, _partsMouse: null, _partsBg: null, _partsFull: null, _partsPix: null,
            _partsHull: null, _partsGhost: null, _partsMask: null, _partsAxisX: null, _partsSliders: [], _partsLinkTabs: [],
            _partsHoverSeg: null, _partsHoverJoint: null, _partsHoverSlot: null, _partsPadSlot: null, _partsPadGrab: false,

            /** Reads the editor values from the saved loadout (on open and after a reset). */
            loadAnatomy() {
                const L = loadout(), p = profile();
                const saved = (p && p.segmentShapeVariants && p.segmentShapeVariants[shipId]) || {};
                const shapes = {};
                ['front', 'center', 'back', 'wing'].forEach((k) => { if (saved[k] != null) shapes[k] = saved[k]; });
                this.pendingFaction = String(L.faction || (p && p.faction) || 'terran').toLowerCase();
                this._startOpts = {
                    segmentOffset: copy(L.segmentOffset), segmentScale: copy(L.segmentScale),
                    moduleOffsets: copy(L.moduleOffsets), weaponMounts: copy(L.weaponMounts),
                    segmentShapes: shapes, styles: {}, wingSpread: L.wingOffsetX, wingRotation: L.wingRotation,
                    parts: {}, merge: {},
                    off: copy(L.disabledAreas)          // part of the picture's cache key
                };
                this._partsSnapped = null;
                this.refreshParts();
                this.renderPartsShapeBar();
            },
            savePilotState() {
                slm.setLoadout(shipId, edited());
                const p = profile();
                if (!p) return;
                const all = p.segmentShapeVariants || (p.segmentShapeVariants = {});
                const own = all[shipId] || (all[shipId] = {});
                const shapes = this._startOpts.segmentShapes || {};
                [['front'], ['center'], ['back'], ['wing', 'wingLeft', 'wingRight']].forEach((ids) => {
                    ids.forEach((id) => {
                        if (shapes[ids[0]] == null) delete own[id];
                        else own[id] = shapes[ids[0]];
                    });
                });
                profileManager.save();
            },
            startShipId() { return shipId; },
            partsModel(over) {
                const model = Object.assign({}, shipConfigManager.getMergedModel(shipId), { id: shipId });
                const L = edited();
                if (over) {
                    const guns = (L.weaponSlots || []).slice();
                    Object.keys(over).forEach((key) => { guns[Number(key.split(':')[1])] = over[key]; });
                    L.weaponSlots = Array.from(guns, (g) => g || null);
                    L.weapons = L.weaponSlots.filter(Boolean);
                }
                model.editLoadout = L;
                model.previewSegmentShapes = copy(this._startOpts.segmentShapes);
                slm.applyLayoutToModel(model, shipId);
                model.faction = this.pendingFaction;
                return model;
            },
            startSlotPlan() {
                const model = shipConfigManager.getMergedModel(shipId);
                const n = slm.weaponMountSlots(slm.getSlotCaps(shipId, model && model.modelClass).weapons);
                // A slot swallowed by a merged M/L slot is not a mount of its own.
                return Array.from({ length: n }, (_, index) => ({ kind: 'weapon', index }))
                    .filter((s) => !(slm.isSlotAbsorbed && slm.isSlotAbsorbed(shipId, 'weapon', s.index)));
            },
            startGunId() { return (loadout().weaponSlots || []).find(Boolean) || 'laser'; },
            ensureParts() {
                const L = loadout(), picks = {};
                this.startSlotPlan().forEach((s) => { const id = gunOf(L, s.index); if (id) picks['weapon:' + s.index] = id; });
                (L.abilities || []).forEach((id, i) => { if (id) picks['ability:' + i] = id; });
                (L.energy || []).forEach((id, i) => { if (id) picks['energy:' + i] = id; });
                this._startOpts.parts = picks;
                return picks;
            },
            partsSlotLevel(key) {
                const i = Number(String(key).split(':')[1]);
                return slm.getSlotSizeLevel ? slm.getSlotSizeLevel(shipId, 'weapon', i)
                    : (i === 0 ? 1 : 0) + (slm.getSlotUpgradeLevel ? slm.getSlotUpgradeLevel(shipId, 'weapon', i) : 0);
            },
            partsInvItems() {
                const picks = this.ensureParts();
                const guns = this.startSlotPlan().map((s) => ({ id: 'weapon:' + s.index, kind: 'weapon', index: s.index, level: this.partsSlotLevel('weapon:' + s.index) }));
                return guns.concat(Object.keys(picks).filter((k) => k.indexOf('weapon:') !== 0)
                    .map((id) => ({ id, kind: id.split(':')[0], index: Number(id.split(':')[1]), level: 0 })));
            },
            syncPartsSplit() {},
            refreshParts() { this.ensureParts(); this._partsPreviewModel = this.partsModel(); },
            renderPartsInfo() { this.refreshParts(); }
        });
        return host;
    },

    /** Binds the editor to the modal canvas and keeps it painted while the modal is open. */
    startAnatomyEditor(shipId, root) {
        const cv = root.querySelector('.ps-parts-canvas');
        const host = this.createAnatomyEditor(shipId, root);
        this._anatomyEditor = host;
        host.loadAnatomy();
        host.bindPartsDrag(cv);
        this.bindAnatomyPad(host, root);
        // Zoom and pan outlive a page reload, together with the base they count from.
        const memo = typeof menuStateManager !== 'undefined' ? menuStateManager : null;
        const view = memo && memo.get().anatomyView;
        if (view && view.v === 6 && view.ship === shipId && view.lock) {
            host._partsLock = view.lock;
            host._partsZoom = view.zoom;
            host._partsPan = Object.assign({}, view.pan);
        }
        let kept = '';
        const keepView = () => {
            if (!memo || !host._partsLock) return;
            const now = { v: 6, ship: shipId, lock: host._partsLock, zoom: host._partsZoom || 0, pan: host._partsPan };
            const text = JSON.stringify(now);
            if (text !== kept) { kept = text; memo.save({ anatomyView: now }); }
        };
        // Reading clientWidth every frame made the browser restyle the page each time; only resizes matter.
        // Backing = real screen pixels: the station shell is CSS-scaled, a layout-sized canvas would be
        // squeezed by the browser and the art pixels would come out uneven.
        let size = null, measuredAt = 0;
        const measure = () => {
            const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
            size = [Math.round(r.width * d), Math.round(r.height * d)];
        };
        const watch = new ResizeObserver(() => { measuredAt = 0; });
        watch.observe(cv);
        host.artDetail = 2;                                                    // as fine as the ship flies
        host.fillShare = 0.36;                                                // room for the nose above the centred core
        const loop = () => {
            if (!cv.isConnected) { watch.disconnect(); return; }
            requestAnimationFrame(loop);
            const gm = typeof graphicsManager !== 'undefined' ? graphicsManager : null;
            const now = performance.now();                                     // the shell's scale changes without a resize of the canvas box
            if (now - measuredAt > 500) { measuredAt = now; measure(); }
            const [W, H] = size || [0, 0];
            if (!gm || W < 40 || H < 40) return;
            if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
            host.drawPartsConfig(cv, gm, host._partsPreviewModel || host.partsModel(), W, H);
            keepView();
        };
        requestAnimationFrame(loop);
    },

    /**
     * Keyboard / controller (D-pad = arrows, A = Enter, B = Escape). ▲▼ picks a row (header switches, areas,
     * guns, styles), ◀▶ the entry, A uses it. An area opens MOVE / SIZE / SPREAD / ROTATE (A = next tool),
     * a gun is grabbed and moved. B steps back, at the top it closes the editor.
     */
    bindAnatomyPad(host, root) {
        const hint = document.createElement('div');
        hint.className = 'hs-anatomy-padhint';
        root.querySelector('.hs-anatomy-stage').appendChild(hint);
        let row = null, col = 0, tool = -1, lampGrab = false;                 // row null = the controller was not used yet
        const clone = (v) => JSON.parse(JSON.stringify(v || {}));
        const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        const segments = () => host._partsView.model.layout.segments || [];
        const areas = () => {
            const have = segments().map((g) => g.id);
            const links = host.partsJoints(host._partsView.model).map((j) => j.id);
            return ['front', 'spineFront', 'center', 'spineBack', 'back', 'wingLeft', 'wingLink'].filter((id) => have.indexOf(id) >= 0 || links.indexOf(id) >= 0);
        };
        const rows = () => {
            const list = [
                { kind: 'head', items: Array.from(root.querySelectorAll('.hs-anatomy-modal-head button')) },
                { kind: 'area', items: areas() },
                { kind: 'gun', items: host.partsGuns().map((m) => m.slotIndex) },
                { kind: 'lamp', items: [0, 1] }
            ];
            root.querySelectorAll('.ps-shape-bar > div').forEach((d) => list.push({ kind: 'style', items: Array.from(d.querySelectorAll('button')) }));
            return list.filter((r) => r.items.length);
        };
        const toolsOf = (id) => (id === 'wingLink' ? ['THICKNESS', 'POSITION'] : /^spine/.test(id) ? ['THICKNESS'] : id === 'wingLeft' ? ['MOVE', 'SIZE', 'SPREAD', 'ROTATE'] : ['MOVE', 'SIZE']);
        const paint = (stay = tool >= 0) => {
            root.querySelectorAll('.ps-pad-focus').forEach((b) => b.classList.remove('ps-pad-focus'));
            host._partsPadSlot = null;
            const all = rows(), r = row && all.find((x) => x.kind === row.kind && (x.kind !== 'style' || all.indexOf(x) === row.at));
            if (!r) { hint.textContent = ''; return; }
            // Links appear and vanish while areas move: a running tool stays on its area, not on its place in the list.
            if (r.kind === 'area' && stay) col = Math.max(0, r.items.indexOf(host._editSel));
            col = clamp(col, 0, r.items.length - 1);
            const item = r.items[col];
            if (r.kind === 'head' || r.kind === 'style') item.classList.add('ps-pad-focus');
            if (r.kind === 'gun') host._partsPadSlot = item;
            if (r.kind === 'area' && host._editSel !== item) { host._editSel = item; host.renderPartsShapeBar(); }
            const id = host._editSel;
            hint.textContent = tool >= 0 ? host.partsAreaName(id) + ' · ' + toolsOf(id)[tool] + ' · D-PAD: CHANGE · A: NEXT TOOL · B: DONE'
                : host._partsPadGrab ? 'WEAPON · D-PAD: MOVE · A / B: DROP'
                    : lampGrab ? 'FLOODLIGHT · D-PAD: MOVE · A / B: DROP'
                    : r.kind === 'lamp' ? '▲▼ ROW · ◀▶ ' + (col ? 'RIGHT' : 'LEFT') + ' FLOODLIGHT · A: GRAB · B: CLOSE'
                    : '▲▼ ROW · ◀▶ PICK · A: ' + (r.kind === 'area' ? 'EDIT' : r.kind === 'gun' ? 'GRAB' : 'PRESS') + ' · B: CLOSE';
        };
        /** One controller step of the running tool; dx right, dy down. */
        const change = (dx, dy) => {
            const o = host._startOpts, id = host._editSel, name = toolsOf(id)[tool], m = host._partsView.model;
            const key = host.partsAreaKey(id), H = m.coreHeight || 1, W = m.coreWidth || 1;
            const was = host.partsShapeState();
            const spread = Number(m.layout.loadout && m.layout.loadout.wingOffsetX) || 0;
            if (id === 'wingLink') {
                const span = graphicsManager.shipAssetLoader.wingLinkSpan(m.layout), h = span.core.height, d = dy || -dx;
                o.styles = Object.assign({}, o.styles, name === 'THICKNESS'
                    ? { wingLinkWidth: clamp((span.bottom - span.top) / h - d * 0.1, 0.2, 4) }
                    : { wingLinkAt: (span.top + span.bottom) / 2 - span.core.y - h / 2 + (dy || dx) });
            } else if (/^spine/.test(id)) {
                if (dx) { const k = id + 'Width'; o.styles = Object.assign({}, o.styles, { [k]: clamp((Number((o.styles || {})[k]) || 1) + dx * 0.1, 0.2, 4) }); }
            } else if (name === 'MOVE') {
                if (key === 'wing') {
                    if (dy) { const all = clone(o.segmentOffset); all.wing = { x: 0, y: clamp((Number((all.wing || {}).y) || 0) + dy / H, -3, 3) }; o.segmentOffset = all; }
                    if (dx) o.wingSpread = clamp(spread - dx / W, -4, 4);          // the left wing: right = inwards
                } else if (dy) {
                    host.moveSpineArea({ id: key, h: H, all: clone(o.segmentOffset), segs: segments().map((g) => ({ id: g.id, y: g.y, height: g.height })) }, dy);
                }
            } else if (name === 'SIZE') {
                const from = { offsets: clone(o.segmentOffset), spread }, before = clone(o.segmentScale);
                const all = clone(before), was = Object.assign({ x: 1, y: 1 }, all[key]);
                all[key] = { x: clamp(was.x * (1 + 0.1 * dx), 0.25, 20), y: clamp(was.y * (1 - 0.1 * dy), 0.25, 20) };
                o.segmentScale = all;
                const next = host.partsMakeRoom(from);
                if (key === 'wing' && dx) host.partsHoldWing(next, before, spread);
            } else if (name === 'SPREAD') {
                o.wingSpread = clamp(spread + (dx || -dy) / W, -4, 4);
            } else o.wingRotation = (((((Number(o.wingRotation) || 0) + (dx || -dy) * 5) + 180) % 360 + 360) % 360) - 180;
            host.partsWithinMax(was, host.partsModel());
            host.savePilotState();
            host.refreshParts();
        };
        const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const onKey = (e) => {
            if (!root.isConnected) { window.removeEventListener('keydown', onKey, true); return; }
            const WASD = { w: 'ArrowUp', a: 'ArrowLeft', s: 'ArrowDown', d: 'ArrowRight' };
            const dir = DIR[e.key] || (!e.ctrlKey && !e.metaKey && !e.altKey && DIR[WASD[String(e.key).toLowerCase()]]);
            const ok = e.key === 'Enter' || e.key === ' ', back = e.key === 'Escape' || e.key === 'Backspace';
            if ((!dir && !ok && !back) || !host._partsView) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            if (!row) {
                if (back) { this.closeShipAnatomyModal(); return; }
                row = { kind: 'area', at: 1 };
                col = Math.max(0, areas().indexOf('center'));
                paint();
                return;
            }
            const all = rows();
            let at = all.findIndex((x, i) => x.kind === row.kind && (x.kind !== 'style' || i === row.at));
            if (at < 0) at = Math.min(row.at, all.length - 1);
            const r = all[at], wasTool = tool >= 0;
            if (tool >= 0) {
                if (dir) change(dir[0], dir[1]);
                else if (ok) tool = (tool + 1) % toolsOf(host._editSel).length;
                else tool = -1;
            } else if (host._partsPadGrab) {
                if (dir) host.nudgePartsGun(r.items[col], dir[0], dir[1]);
                else host._partsPadGrab = false;
            } else if (lampGrab) {
                const [fx, fy] = host.partsLampSpots()[col];
                if (dir) host.movePartsLamp(col, ...host.partsLampOrbit(fx, fy, Math.sign(dir[0] + dir[1])), false);         // ▶▼ clockwise
                else { lampGrab = false; host.movePartsLamp(col, fx, fy, true); }                                            // set down: on again
            } else if (back) { this.closeShipAnatomyModal(); return; }
            else if (dir && dir[1]) {
                at = (at + dir[1] + all.length) % all.length;
                row = { kind: all[at].kind, at };
                col = all[at].kind === 'area' ? Math.max(0, all[at].items.indexOf(host._editSel)) : 0;
            } else if (dir) col = (col + dir[0] + r.items.length) % r.items.length;
            else if (r.kind === 'area') tool = 0;
            else if (r.kind === 'gun') { host.anchorPartsGuns(); host._partsPadGrab = true; }
            else if (r.kind === 'lamp') lampGrab = true;
            else r.items[col].click();
            if (root.isConnected) paint(wasTool || tool >= 0);
            if (host._partsPadGrab) host._partsPadSlot = r.items[col];
        };
        window.addEventListener('keydown', onKey, true);
    }
});
