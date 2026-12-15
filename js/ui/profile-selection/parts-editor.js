"use strict";

// CONFIGURE mode of the PARTS step: move and resize hull areas, move mounted parts, pick area shapes.
// Everything is stored in _startOpts (segmentOffset / segmentScale / moduleOffsets / segmentShapes / weaponMounts), the
// same values the profile's loadout uses later.
extendClass(ProfileSelectionManager, {
    partsAreaKey(segId) { return segId === 'wingLeft' || segId === 'wingRight' ? 'wing' : segId; },
    partsAreaName(segId) {
        return { front: 'NOSE', center: 'CORE', back: 'AFT', wing: 'WINGS', wingLink: 'WING LINK', spineFront: 'NOSE–CORE LINK', spineBack: 'CORE–AFT LINK' }[this.partsAreaKey(segId)] || String(segId).toUpperCase();
    },
    /** Shapes the faction offers for one area: [{ index, label }]. */
    partsShapes(segId) {
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        const model = this._partsView && this._partsView.model;
        if (!loader || !model || !loader.focusVariantPool) return [];
        const wing = this.partsAreaKey(segId) === 'wing';
        const names = wing ? loader.wingShapeVariants.map((v) => v.label) : loader.bodyShapeVariantLabels(segId);
        let pool = loader.focusVariantPool(loader.resolvePlayerFactionStyle(model), wing ? 'wingLeft' : segId);
        // The SHAPE SKILL decides how many are offered; the one in use always stays listed.
        const many = typeof profileManager !== 'undefined' && profileManager.shipShapeCount ? profileManager.shipShapeCount(this._shipProfile, this.partsAreaKey(segId)) : Infinity;
        const picked = ((this._startOpts || {}).segmentShapes || {})[this.partsAreaKey(segId)];
        pool = pool.filter((index, n) => n < many || index === picked);
        return pool.map((index) => ({ index, label: names[index] }));
    },
    /** Spine joints as boxes in layout units: { id, x, y, width, height }. */
    partsJoints(model) {
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        if (!loader || !loader.spineJointPaths || !model) return [];
        // The wing links, one box per side: from the hull's side out to the wing.
        const span = loader.wingLinkSpan(model.layout);
        const wings = !span ? [] : (model.layout.segments || []).filter((g) => g.id === 'wingLeft' || g.id === 'wingRight').map((w) => {
            const left = w.id === 'wingLeft', hull = left ? span.body.x : span.body.x + span.body.width;
            // what the ship on screen really shows, moved into this model's coordinates by the core
            const shown = (this._partsWingLinks || {})[w.id];
            const poly = shown && shown.poly.map((q) => [q[0] + span.core.x - shown.core[0], q[1] + span.core.y - shown.core[1]]);
            if (poly) {
                const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
                const x = Math.min(...xs), y = Math.min(...ys);
                // the hull side of the frame is where the core's paint ends
                return { id: 'wingLink', x, y, width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y), hull: poly[0][0], poly, half: shown.half };
            }
            const width = Math.max(4, left ? hull - (w.x + w.width) : w.x - hull);
            return { id: 'wingLink', x: left ? hull - width : hull, y: span.top, width, height: span.bottom - span.top, hull };
        });
        return wings.concat(loader.spineJointPaths(model.layout, 1, model).map((p) => {
            const half = Math.max(p.half0, p.half1, 1.5);
            const poly = [[p.x0 - p.half0, p.y0], [p.x0 + p.half0, p.y0], [p.x1 + p.half1, p.y1], [p.x1 - p.half1, p.y1]];
            return { id: p.id, style: p.style, x: (p.x0 + p.x1) / 2 - half, y: p.y0, width: half * 2, height: Math.max(1, p.y1 - p.y0), poly };
        }));
    },
    /** Picks a shape (areas) or a connection style (joints, wings) for the selected element. */
    setPartsStyle(group, value) {
        const o = this._startOpts, seg = this._editSel;
        if (!seg) return;
        if (group === 'shape') {
            const shapes = o.segmentShapes || (o.segmentShapes = {});
            if (value === '') delete shapes[this.partsAreaKey(seg)];
            else shapes[this.partsAreaKey(seg)] = Number(value);
        } else {
            const key = this.partsAreaKey(seg).replace('wingLink', 'wing');          // spineFront | spineBack | wing
            o.styles = Object.assign({}, o.styles, { [key]: value });
        }
        this.savePilotState();
        this.refreshParts();
        this.renderPartsShapeBar();
    },
    renderPartsShapeBar() {
        const el = this.overlay && this.overlay.querySelector('.ps-shape-bar');
        if (!el) return;
        const seg = this._editSel;
        if (!seg) { el.innerHTML = '<span>CLICK AN AREA OR JOINT FOR STYLES · DRAG: MOVE · CORNER: RESIZE</span>'; return; }
        const key = this.partsAreaKey(seg), o = this._startOpts;
        const chip = (group, value, label, on) =>
            `<button type="button" data-ps-style="${group}" data-ps-value="${value}" class="${on ? 'selected' : ''}" tabindex="-1">` +
            `<canvas width="72" height="56" style="display:block;margin:0 auto 4px;background:#05060a;image-rendering:pixelated"></canvas>${label}</button>`;
        const row = (title, chips) => `<div><b>${title}</b>${chips}</div>`;
        const joint = key === 'spineFront' || key === 'spineBack' || key === 'wingLink';
        let html = '';
        if (!joint) {
            const picked = (o.segmentShapes || {})[key];
            html += row(this.partsAreaName(seg) + ' SHAPE', chip('shape', '', 'STANDARD', picked == null)
                + this.partsShapes(seg).map((s) => chip('shape', s.index, s.label, s.index === picked)).join(''));
        }
        if (joint || key === 'wing') {
            const link = key === 'wingLink' ? 'wing' : key;
            const model = this._partsView && this._partsView.model;
            const lo = (model && model.layout.loadout) || {};
            const now = (o.styles || {})[link] || (link !== 'wing' ? window.resolveSpineJoint(lo, link).style : lo.wingConnectionStyle) || 'strut';
            html += row(link !== 'wing' ? this.partsAreaName(seg) : 'WING LINK',
                ['strut', 'plate', 'double', 'hinge'].map((v) => chip('link', v, v.toUpperCase(), v === now)).join(''));
        }
        el.innerHTML = html;
        el.querySelectorAll('[data-ps-style]').forEach((b) => this.drawPartsThumb(b.querySelector('canvas'), seg,
            b.getAttribute('data-ps-style'), b.getAttribute('data-ps-value')));
    },
    /** Picture on a style button: the area in that shape, or the ship with that link. */
    drawPartsThumb(cv, seg, group, value) {
        const gm = typeof graphicsManager !== 'undefined' ? graphicsManager : null;
        const o = this._startOpts;
        if (!cv || !gm || !o) return;
        const key = this.partsAreaKey(seg).replace('wingLink', 'wing'), keep = [o.segmentShapes, o.styles];
        if (group === 'shape') {
            o.segmentShapes = Object.assign({}, o.segmentShapes);
            if (value === '') delete o.segmentShapes[key];
            else o.segmentShapes[key] = Number(value);
        } else o.styles = Object.assign({}, o.styles, { [key]: value });
        let model;
        try { model = this.partsModel(Object.fromEntries(this.startSlotPlan().filter((s) => s.kind === 'weapon').map((s) => ['weapon:' + s.index, null]))); }
        finally { [o.segmentShapes, o.styles] = keep; }
        model.previewSig = 'thumb|' + JSON.stringify([this.pendingFaction, seg, group, value, o.segmentScale, o.segmentOffset, o.segmentShapes, o.styles, o.wingSpread, o.wingRotation]);
        const unit = this.partsStockUnit(), pad = 8;
        const full = document.createElement('canvas');
        full.width = Math.ceil(model.width * unit) + pad * 2; full.height = Math.ceil(model.height * unit) + pad * 2;
        const f = full.getContext('2d', { willReadFrequently: true });
        f.imageSmoothingEnabled = false;
        const area = group === 'shape' && (model.layout.segments || []).find((g) => g.id === (key === 'wing' ? 'wingLeft' : key));
        if (area) {                                             // the area alone
            const only = Object.assign({}, model, { layout: Object.assign({}, model.layout, { segments: [area] }) });
            const box = this.partsPaintedBoxes(gm.shipAssetLoader, only, { x: pad, y: pad }, unit, full.width, full.height, { ox: 0, oy: 0, step: 1 })[area.id];
            if (box) f.drawImage(this._partsBoxCv, 0, 0);
        } else {
            const prev = gm.currentPlayerModel;
            gm.currentPlayerModel = model;
            gm.renderPlayerShip(f, { x: pad, y: pad, width: model.width * unit, height: model.height * unit }, 1);
            gm.currentPlayerModel = prev;
        }
        // Crop to what is painted and enlarge by whole pixels where it fits.
        const d = f.getImageData(0, 0, full.width, full.height).data;
        let x0 = full.width, x1 = -1, y0 = full.height, y1 = -1;
        for (let y = 0; y < full.height; y++) for (let x = 0; x < full.width; x++) {
            if (d[(y * full.width + x) * 4 + 3] <= 120) continue;
            x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        const c = cv.getContext('2d');
        c.clearRect(0, 0, cv.width, cv.height);
        if (x1 < x0) return;
        const w = x1 - x0 + 1, h = y1 - y0 + 1, fit = Math.min((cv.width - 4) / w, (cv.height - 4) / h);
        const k = fit >= 1 ? Math.floor(fit) : fit;
        c.imageSmoothingEnabled = false;
        c.drawImage(full, x0, y0, w, h, Math.round((cv.width - w * k) / 2), Math.round((cv.height - h * k) / 2), w * k, h * k);
    },
    resetPartsShip() {
        this.resetPartsView();
        const o = this._startOpts;
        o.segmentOffset = {}; o.segmentScale = {}; o.moduleOffsets = {}; o.segmentShapes = {}; o.weaponMounts = {}; o.styles = {}; delete o.wingSpread; delete o.wingRotation;
        this.savePilotState();
        this.refreshParts();
        this.renderPartsShapeBar();
    },

    /** Mounts a weapon slot on the hull pixel nearest to layout point (x, y). */
    /** Largest a whole ship may get, in layout units (a stock heavy fighter is about 40 × 30). */
    /** Grows with the HULL SIZE node of the SHIPYARD tree. */
    get SHIP_MAX() {
        return typeof profileManager !== 'undefined' && profileManager.shipSizeLimit ? profileManager.shipSizeLimit(this._shipProfile) : { width: 80, height: 64 };
    },
    partsExtent(m) {
        const s = m.layout.segments || [];
        if (!s.length) return { width: 0, height: 0 };
        return { width: Math.max(...s.map((g) => g.x + g.width)) - Math.min(...s.map((g) => g.x)),
            height: Math.max(...s.map((g) => g.y + g.height)) - Math.min(...s.map((g) => g.y)) };
    },
    /** The values that shape the ship, as they are now, with the model they give. */
    partsShapeState(model) {
        const o = this._startOpts, m = model || this.partsModel();
        const keep = JSON.stringify([o.segmentScale, o.segmentOffset, o.wingSpread, o.wingRotation, o.styles]);
        return { keep, model: m, size: this.partsExtent(m) };
    },
    /**
     * After a change: `was` = the state before it. A ship may not grow past SHIP_MAX (one already bigger may
     * still shrink); then the change is taken back. Returns the state that now holds.
     */
    partsWithinMax(was, model) {
        const size = this.partsExtent(model);
        const over = ['width', 'height'].some((k) => size[k] > this.SHIP_MAX[k] && size[k] > was.size[k] + 0.01);
        if (!over) return this.partsShapeState(model);
        const o = this._startOpts, v = JSON.parse(was.keep, (key, x) => x);
        [o.segmentScale, o.segmentOffset, o.wingSpread, o.wingRotation, o.styles] = v.map((x) => (x === null ? undefined : x));
        this._partsAtMax = Date.now();
        return was;
    },
    /** Nose, core and aft only move up and down; wings, guns and lamps go any way. */
    partsMoveCursor(id) { return id && /^(front|center|back)$/.test(id) ? 'ns-resize' : 'move'; },
    partsCardAt(p) {
        return (this._partsOpenCards || []).slice().reverse()
            .find((r) => p.x >= r.x && p.y >= r.y && p.x <= r.x + r.width && p.y <= r.y + r.height) || null;
    },
    /**
     * The model at the current scale, with nose and aft pushed out of the core's way. Wings stay where they
     * are: pushed outwards they came loose from the ship. `from` = offsets and spread at the drag start.
     */
    partsMakeRoom(from) {
        const o = this._startOpts;
        const clone = (v) => JSON.parse(JSON.stringify(v || {}));
        const off = clone(from.offsets);
        o.segmentOffset = off; o.wingSpread = from.spread;
        let m = this.partsModel();
        for (let pass = 0; pass < 4; pass++) {
            const by = {};
            (m.layout.segments || []).forEach((g) => { by[g.id] = g; });
            const c = by.center;
            if (!c) return m;
            const H = m.coreHeight || 1;
            const up = by.front ? by.front.y + by.front.height - c.y : 0;
            const down = by.back ? c.y + c.height - by.back.y : 0;
            if (up <= 0.5 && down <= 0.5) return m;
            const move = (id, d) => { const at = off[id] || { x: 0, y: 0 }; off[id] = { x: at.x || 0, y: Math.max(-3, Math.min(3, (at.y || 0) + d / H)) }; };
            if (up > 0.5) move('front', -up);
            if (down > 0.5) move('back', down);
            o.segmentOffset = off;
            m = this.partsModel();
        }
        return m;
    },
    /** A wing changes its width from the link: its inner edge stays put, it grows outwards only. */
    partsHoldWing(m, fromScale, fromSpread) {
        const o = this._startOpts;
        const reach = (model) => {                        // core middle to the left wing's inner edge
            const by = {};
            (model.layout.segments || []).forEach((g) => { by[g.id] = g; });
            return by.wingLeft && by.center ? by.center.x + by.center.width / 2 - by.wingLeft.x - by.wingLeft.width : 0;
        };
        const now = o.segmentScale;
        o.segmentScale = fromScale;
        o.wingSpread = fromSpread;
        const was = reach(this.partsModel());
        o.segmentScale = now;
        const is = reach(this.partsModel());
        o.wingSpread = Math.max(-4, Math.min(4, fromSpread + (was - is) / (m.coreWidth || 1)));
        return this.partsModel();
    },
    movePartsGun(slot, x, y) {
        const o = this._startOpts, model = this._partsView.model;
        const gun = (model.layout.modules || []).find((m) => m.kind === 'weapon' && m.slotIndex === slot);
        const gm = typeof graphicsManager !== 'undefined' ? graphicsManager : null;
        if (!gun || !gm) return this._partsPreviewModel || model;
        // The bare hull only changes with its shape, not while a gun is dragged over it.
        const sig = JSON.stringify([this.pendingFaction, o.off, o.segmentOffset, o.segmentScale, o.segmentShapes, o.styles, o.wingSpread, o.wingRotation]);
        let hull = this._partsMask;
        if (!hull || hull.sig !== sig) {
            const slots = this.partsSlotModel();
            hull = this._partsMask = { sig, slots, mask: this.partsHullMask(slots, gm) };
        }
        // The ship's middle line pulls: a single gun sits there without pixel hunting.
        const core = (hull.slots.layout.segments || []).find((g) => g.id === 'center');
        const mid = core && core.x + core.width / 2;
        const spot = this.partsGunSpot(hull.mask, gun, core && Math.abs(x - mid) < 1.2 ? mid : x, y);
        const mount = spot && shipLoadoutManager.hullMountAt(hull.slots.layout, spot.x, spot.y);
        if (!mount) return this._partsPreviewModel || model;
        o.weaponMounts = Object.assign({}, o.weaponMounts, { [slot]: Object.assign(mount, { fixed: true }) });
        return this.partsModel();
    },

    anchorPartsGuns() {
        const o = this._startOpts, slm = shipLoadoutManager;
        const loose = Object.keys(o.weaponMounts || {}).filter((k) => o.weaponMounts[k].area === 'hull' && !o.weaponMounts[k].seg);
        if (!loose.length) return;
        const layout = this.partsSlotModel().layout;
        const next = Object.assign({}, o.weaponMounts);
        loose.forEach((k) => {
            const spot = slm.weaponBodySpot(layout.segments, next[k]);
            const mount = spot && slm.hullMountAt(layout, spot.x, spot.y);
            if (mount) next[k] = Object.assign(mount, { fixed: true });
        });
        o.weaponMounts = next;
    },

    /** Nearest spot to (x, y) where the middle of the gun lies on a hull pixel (the layout places it in whole units). */
    partsGunSpot(mask, gun, x, y, free) {
        let best = null, near = Infinity;
        const ox = gun.width / 2 - Math.floor(gun.width / 2), oy = gun.height / 2 - Math.floor(gun.height / 2);
        for (let by = oy; by * mask.K < mask.height; by++) for (let bx = ox; bx * mask.K < mask.width; bx++) {
            const d = (bx - x) ** 2 + (by - y) ** 2;
            if (d < near && mask.on(bx, by) && (!free || free(bx, by))) { near = d; best = { x: bx, y: by }; }
        }
        return best;
    },

    /** The ship with every empty weapon slot stood in by the start gun: where all weapon slots sit. */
    partsSlotModel() {
        const picks = this.ensureParts(), gun = this.startGunId(), over = {};
        this.startSlotPlan().filter((s) => s.kind === 'weapon' && !picks['weapon:' + s.index])
            .forEach((s) => { over['weapon:' + s.index] = gun; });
        return this.partsModel(over);
    },

    /** Where the bare hull (no guns) has pixels, K per layout unit, in the layout units of `slots`. */
    partsHullMask(slots, gm) {
        const K = 4;
        const bare = this.partsModel(Object.fromEntries(this.startSlotPlan().filter((s) => s.kind === 'weapon').map((s) => ['weapon:' + s.index, null])));
        bare.previewSig = 'mask|' + JSON.stringify([this.pendingFaction, bare.layout.segments, this._startOpts.segmentShapes]);
        const core = (m) => (m.layout.segments || []).find((g) => g.id === 'center') || { x: 0, y: 0 };
        const dx = core(slots).x - core(bare).x, dy = core(slots).y - core(bare).y;
        const cv = document.createElement('canvas');
        cv.width = Math.ceil(slots.width * K); cv.height = Math.ceil(slots.height * K);
        const c = cv.getContext('2d', { willReadFrequently: true });
        c.imageSmoothingEnabled = false;
        const prev = gm.currentPlayerModel;
        gm.currentPlayerModel = bare;
        gm.renderPlayerShip(c, { x: dx * K, y: dy * K, width: bare.width * K, height: bare.height * K }, 1);
        gm.currentPlayerModel = prev;
        const data = c.getImageData(0, 0, cv.width, cv.height).data;
        // Hull surface only: the dark shadow / outline voxels around the art are not a place for a gun.
        const on = (x, y) => {
            if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return false;
            const i = (y * cv.width + x) * 4;
            return data[i + 3] > 200 && Math.max(data[i], data[i + 1], data[i + 2]) > 40;
        };
        return { K, width: cv.width, height: cv.height, on: (x, y) => on(Math.floor(x * K), Math.floor(y * K)), pixel: on };
    },

    /** No weapon slot may float: one whose middle is off the hull moves onto the nearest hull surface. */
    snapPartsGuns(gm) {
        const slm = shipLoadoutManager, o = this._startOpts;
        // A spot can still end up off the hull once the layout places it (clamps, mirrored half): try the next one.
        const tried = new Map();
        const open = this.partsOpenGuns();
        // Another slot's gun covering more than half of this spot.
        const taken = (guns, slot, x, y, w, h) => guns.some((g) => g.slotIndex !== slot && open.has(g.slotIndex)
            && Math.min(x + w / 2, g.x + g.width) - Math.max(x - w / 2, g.x) > Math.min(w, g.width) / 2
            && Math.min(y + h / 2, g.y + g.height) - Math.max(y - h / 2, g.y) > Math.min(h, g.height) / 2);
        for (let pass = 0; pass < 10; pass++) {
            const slots = this.partsSlotModel();
            const mask = this.partsHullMask(slots, gm);
            const guns = new Map();                  // per slot the first of its guns that is off the hull
            const all = (slots.layout.modules || []).filter((m) => m.kind === 'weapon' && m.slotIndex != null);
            // Off the hull, or on top of an earlier slot's gun.
            all.filter((m) => !mask.on(m.x + m.width / 2, m.y + m.height / 2)
                || (open.has(m.slotIndex) && taken(all.filter((g) => g.slotIndex < m.slotIndex), m.slotIndex, m.x + m.width / 2, m.y + m.height / 2, m.width, m.height)))
                .forEach((m) => { if (!guns.has(m.slotIndex)) guns.set(m.slotIndex, m); });
            let moved = false;
            guns.forEach((m, slot) => {
                const gx = m.x + m.width / 2, gy = m.y + m.height / 2;
                const best = this.partsGunSpot(mask, m, gx, gy, (bx, by) => !taken(all, slot, bx, by, m.width, m.height)
                    && !(tried.get(slot) || []).some((t) => Math.hypot(t.x - bx, t.y - by) < 1.5));
                const mount = best && slm.hullMountAt(slots.layout, best.x, best.y);
                if (!mount) return;
                const next = Object.assign({}, mount, { fixed: true });
                tried.set(slot, (tried.get(slot) || []).concat(best));
                moved = true;
                o.weaponMounts = Object.assign({}, o.weaponMounts, { [slot]: next });
            });
            if (!moved) break;
        }
    },

    /** Weapon slot indices that are unpacked (a tile in the inventory, filled or empty); capsules stay off the ship. */
    partsOpenGuns() {
        return new Set(this.partsInvItems().filter((it) => !it.capsule && it.kind === 'weapon').map((it) => it.index));
    },

    /** Weapon slots on the ship, one module each (the right half of a pair, so ▶ means outwards). */
    partsGuns() {
        const by = new Map();
        ((this._partsView && this._partsView.model.layout.modules) || [])
            .filter((m) => m.kind === 'weapon' && this.partsOpenGuns().has(m.slotIndex)).forEach((m) => by.set(m.slotIndex, m));
        return Array.from(by.values()).sort((a, b) => a.slotIndex - b.slotIndex);
    },

    /** One arrow step for a weapon slot; widens the step until the gun actually moves (gaps, snapping). */
    nudgePartsGun(slot, dx, dy) {
        const gun = this.partsGuns().find((m) => m.slotIndex === slot);
        if (!gun) return;
        const before = JSON.stringify(this._startOpts.weaponMounts || {});
        const spot = (model) => JSON.stringify(model.layout.modules.filter((m) => m.slotIndex === slot && m.kind === 'weapon').map((m) => [m.x, m.y, m.width]));
        const was = spot(this._partsView.model);
        for (let step = 1; step <= 8; step++) {
            const m = this.movePartsGun(slot, gun.x + gun.width / 2 + dx * step, gun.y + gun.height / 2 + dy * step);
            const slots = this.partsSlotModel();
            if (spot(slots) === was) continue;
            this._partsPreviewModel = m;
            this._partsView.model = slots;
            this.savePilotState();
            this.renderPartsInfo();
            return;
        }
        this._startOpts.weaponMounts = JSON.parse(before);
    },

    /**
     * Keyboard / controller (D-pad = arrows, A = Enter, B = Escape): ▲ focuses CONFIGURE SHIP; inside it
     * arrows pick a weapon slot, A grabs it, arrows then move it, A / B drop it, B leaves.
     * A hovered weapon moves with the arrows directly.
     */
    bindPartsKeys(root) {
        this._partsPadSlot = null; this._partsPadGrab = false; this._partsHoverSlot = null;
        const button = root.querySelector('[data-ps-config]');
        const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const onKey = (e) => {
            if (!root.isConnected || !this.isVisible) { window.removeEventListener('keydown', onKey, true); return; }
            const dir = DIR[e.key], ok = e.key === 'Enter' || e.key === ' ', back = e.key === 'Escape';
            const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
            if (!this._partsConfig) {
                const focused = button.classList.contains('nav-focused');
                if (e.key === 'ArrowUp') { take(); button.classList.add('nav-focused'); }
                else if (focused && e.key === 'ArrowDown') { take(); button.classList.remove('nav-focused'); }
                else if (focused && ok) {
                    take(); button.classList.remove('nav-focused'); button.click();
                    this._partsPadSlot = 0;
                }
                return;
            }
            if (!dir && !ok && !back) return;
            take();
            const hover = this._partsHoverSlot;
            if (dir && (this._partsPadGrab || hover != null)) this.nudgePartsGun(this._partsPadGrab ? this._partsPadSlot : hover, dir[0], dir[1]);
            else if (dir) {
                const slots = this.partsGuns().map((m) => m.slotIndex), cur = slots.indexOf(this._partsPadSlot);
                const d = dir[0] + dir[1];
                if (slots.length) this._partsPadSlot = slots[cur < 0 ? 0 : (cur + d + slots.length) % slots.length];
            } else if (ok) this._partsPadGrab = !this._partsPadGrab && this._partsPadSlot != null;
            else if (this._partsPadGrab) this._partsPadGrab = false;
            else { this._partsPadSlot = null; button.click(); }
        };
        window.addEventListener('keydown', onKey, true);
    },

    /** One zoom step in or out, keeping the ship point under (mx, my) (canvas px) where it is. */
    zoomParts(dir, mx, my) {
        const v = this._partsView, r = this._partsRoom;
        if (!v || !r) return;
        const x = mx == null ? r.x : mx, y = my == null ? r.y : my;
        // The drawing only shows whole multiples of the art unit: a smaller step would round back to where it was.
        const unit = (this._partsLock && this._partsLock.unit) || 1;
        const notches = Math.max(1, Math.round(v.scale * 0.15 / unit));
        const most = Math.max(1, Math.round(r.base * 4 / unit)), least = Math.min(most, Math.max(1, Math.round(Math.max(2, r.base * 0.5) / unit)));
        const fit = Math.max(least, Math.min(most, Math.round(v.scale / unit) + dir * notches)) * unit;
        const u = (x - v.px) / v.scale, w = (y - v.py) / v.scale;          // point on the drawn ship
        this._partsZoom = fit - r.base;
        this._partsPan = { x: x - u * fit - (r.x - r.cx * fit), y: y - w * fit - (r.y - r.cy * fit) };
        // Until the next frame redraws, further wheel steps work from the new view.
        const k = fit / v.scale;
        this._partsView = Object.assign({}, v, { scale: fit, x: x + (v.x - x) * k, y: y + (v.y - y) * k, px: x - u * fit, py: y - w * fit });
    },
    resetPartsView() { this._partsZoom = 0; this._partsPan = { x: 0, y: 0 }; this._partsLock = null; this._partsMask = null; },

    /** Freezes the view on an area that the running drag doesn't move, so the ship stays under the pointer. */
    holdPartsView(id) {
        const v = this._partsView;
        // Measured on the drawn ship (px / py and its model): the slot layout has another origin, and mixing
        // the two threw the whole view sideways as soon as a tool was pressed.
        const model = this._partsPreviewModel || (v && v.model);
        const segs = (model && model.layout.segments) || [];
        const seg = segs.find((g) => g.id === id) || segs.find((g) => g.id === 'center');
        if (v && seg) this._partsHold = { id: seg.id, fit: v.scale, x: v.px + (seg.x + seg.width / 2) * v.scale, y: v.py + (seg.y + seg.height / 2) * v.scale };
    },

    bindPartsDrag(cv) {
        if (!cv) return;
        this.resetPartsView();
        this._partsHold = this._partsSettle = null;
        const toCanvas = (e) => {
            const r = cv.getBoundingClientRect();
            return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height };
        };
        let wheel = 0;
        cv.addEventListener('wheel', (e) => {
            if (!this._partsConfig || !e.deltaY) return;
            e.preventDefault();
            const at = toCanvas(e);
            // One step per wheel notch; a touchpad's many small deltas add up to one.
            const delta = e.deltaY * (e.deltaMode === 1 ? 40 : 1);
            if (delta * wheel < 0) wheel = 0;
            wheel += delta;
            if (Math.abs(wheel) < 50) return;
            this.zoomParts(wheel < 0 ? 1 : -1, at.x, at.y);
            wheel = 0;
        }, { passive: false });
        cv.addEventListener('dblclick', (e) => { if (this._partsConfig && !pick(at(e))) this.resetPartsView(); });
        const at = (e) => {
            const r = cv.getBoundingClientRect(), v = this._partsView;
            if (!v || !r.width) return null;
            return { x: ((e.clientX - r.left) * cv.width / r.width - v.x) / v.scale, y: ((e.clientY - r.top) * cv.height / r.height - v.y) / v.scale };
        };
        const inside = (p, b) => p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
        const segments = () => (this._partsView.model.layout.segments || []);
        /** An area as it is seen: the box of its painted pixels, in layout units. */
        const seen = (s) => {
            const v = this._partsView, b = (this._partsPainted || {})[s.id];
            return b ? { id: s.id, x: (b.x - v.x) / v.scale, y: (b.y - v.y) / v.scale, width: b.width / v.scale, height: b.height / v.scale } : s;
        };
        const overlaps = (m) => {
            const s = m.layout.segments || [];
            return this.spineBroken(m) || s.some((a, i) => s.slice(i + 1).some((b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1
                && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1));
        };
        /** What lies under the pointer: the resize corner of the selected area, a part, an area. */
        const pick = (p) => {
            if (!p || !this._partsConfig || !this._partsView) return null;
            const reach = 9 / this._partsView.scale;
            // The turn handles beside the wings lie over everything.
            const turn = (this._partsRotHandles || []).find((h) => Math.hypot(this._partsView.x + p.x * this._partsView.scale - h.x, this._partsView.y + p.y * this._partsView.scale - h.y) <= h.r);
            if (turn) return { type: 'slider', slider: { id: turn.id, axis: 'rot', handle: true } };
            // Link tabs on the left edge (stored in canvas pixels).
            const v = this._partsView;
            const tab = (this._partsLinkTabs || []).find((t) => inside({ x: v.x + p.x * v.scale, y: v.y + p.y * v.scale }, t));
            const px = v.x + p.x * v.scale, py = v.y + p.y * v.scale;
            // Open cards cover what lies beneath them: only the topmost one under the pointer counts.
            const card = this.partsCardAt({ x: px, y: py });
            const slider = card && (this._partsSliders || []).find((s) => s.id === card.id && inside({ x: px, y: py }, s));
            // MOVE in a card drags its area, like dragging the area itself.
            const moved = slider && slider.axis === 'move' && segments().find((g) => g.id === slider.id);
            if (moved) return { type: 'area', seg: moved };
            if (slider) return { type: 'slider', slider };
            if (card && !(tab && tab.id === card.id)) return { type: 'joint', joint: { id: card.id } };
            // An area's tab drags the area itself; a link's tab only picks it.
            const tabSeg = tab && segments().find((g) => g.id === tab.id);
            if (tab) return tabSeg ? { type: 'area', seg: tabSeg } : { type: 'joint', joint: tab };
            const picked = segments().find((s) => s.id === this._editSel), sel = picked && seen(picked);
            if (sel && Math.abs(p.x - sel.x - sel.width) < reach && Math.abs(p.y - sel.y - sel.height) < reach) return { type: 'size', seg: picked };
            // Weapon slots are small on the ship: a generous round catch, and of two the nearer one.
            const catches = Math.max(26 / this._partsView.scale, reach), far = (m) => Math.hypot(p.x - m.x - m.width / 2, p.y - m.y - m.height / 2);
            const mod = (this._partsView.model.layout.modules || []).filter((m) => m.kind === 'weapon' && this.partsOpenGuns().has(m.slotIndex)
                && far(m) <= Math.max(catches, m.width / 2, m.height / 2)).sort((a, b) => far(a) - far(b))[0];
            if (mod) return { type: 'part', mod };
            const joints = this.partsJoints(this._partsView.model);
            // A wing link: its rims set the thickness, its body moves it up and down (the hull edge stays for resizing).
            const wingLink = (body) => {
                for (const j of joints.filter((q) => q.id === 'wingLink')) {
                    const r = Math.min(reach, j.height / 4);
                    if (p.x < j.x || p.x > j.x + j.width || Math.abs(p.x - j.hull) <= reach || p.y < j.y - r || p.y > j.y + j.height + r) continue;
                    const side = Math.abs(p.y - j.y) <= r ? -1 : Math.abs(p.y - j.y - j.height) <= r ? 1 : 0;
                    if (side) return { type: 'edge', joint: j, axis: 'y', side };
                    if (body) return { type: 'joint', joint: j };
                }
                return null;
            };
            // A spine link's sides set its thickness.
            const spine = (body, only) => {
                for (const j of joints.filter((q) => q.id !== 'wingLink' && (!only || q.id === only))) {
                    const r = Math.min(reach, j.width / 4);
                    if (p.y >= j.y && p.y <= j.y + j.height) {
                        const side = Math.abs(p.x - j.x) <= r ? -1 : Math.abs(p.x - j.x - j.width) <= r ? 1 : 0;
                        if (side) return { type: 'edge', joint: j, axis: 'x', side };
                    }
                    if (body && inside(p, j)) return { type: 'joint', joint: j };
                }
                return null;
            };
            // The outer edges of an area's frame resize it along that axis (wings: not the edge on the hull side).
            const frame = (only) => {
                for (const g of segments().filter((q) => !only || this.partsAreaKey(q.id) === only)) {
                    const b = seen(g), rx = Math.min(reach, b.width / 4), ry = Math.min(reach, b.height / 4);
                    const alongY = p.y >= b.y - ry && p.y <= b.y + b.height + ry, alongX = p.x >= b.x - rx && p.x <= b.x + b.width + rx;
                    const sx = !alongY ? 0 : (Math.abs(p.x - b.x) <= rx && g.id !== 'wingRight' ? -1 : Math.abs(p.x - b.x - b.width) <= rx && g.id !== 'wingLeft' ? 1 : 0);
                    const sy = !alongX ? 0 : (Math.abs(p.y - b.y) <= ry ? -1 : Math.abs(p.y - b.y - b.height) <= ry ? 1 : 0);
                    if (sx || sy) return { type: 'edge', seg: g, box: b, axis: sx ? 'x' : 'y', side: sx || sy };
                }
                return null;
            };
            // The active area's handles come first, whatever else lies there.
            const active = this._editSel == null ? null : this.partsAreaKey(this._editSel);
            const own = active == null ? null : active === 'wingLink' ? wingLink(false) : /^spine/.test(active) ? spine(false, active) : frame(active);
            const found = own || wingLink(true) || spine(true) || frame();
            if (found) return found;
            const seg = segments().find((s) => inside(p, seen(s)));
            return seg ? { type: 'area', seg } : null;
        };
        const clone = (v) => JSON.parse(JSON.stringify(v || {}));
        let drag = null;
        /** Start of a link resize: its WIDTH tool, else HEIGHT = the gap. */
        const linkDrag = (e, id, slider) => {
            const o = this._startOpts, m = this._partsView.model;
            const joint = this.partsJoints(m).find((j) => j.id === id);
            if (!joint) return null;
            return { type: 'link', id, wide: slider.axis === 'x', x: e.clientX, y: e.clientY,
                scale: this._partsView.scale * cv.getBoundingClientRect().width / cv.width,
                width: Number((o.styles || {})[id + 'Width']) || 1, gap: joint.height, h: m.coreHeight || 1, all: clone(o.segmentOffset) };
        };
        /** Start of a wing link drag: 'size' pulls a rim, 'at' moves it along the hull. */
        const wingLinkDrag = (e, mode, side) => {
            const o = this._startOpts, m = this._partsView.model, span = graphicsManager.shipAssetLoader.wingLinkSpan(m.layout);
            return { type: 'link', id: 'wingLink', mode, side, x: e.clientX, y: e.clientY,
                scale: this._partsView.scale * cv.getBoundingClientRect().width / cv.width, h: span.core.height,
                size: (span.bottom - span.top) / span.core.height, at: (span.top + span.bottom) / 2 - span.core.y - span.core.height / 2 };
        };
        const dragLink = (e) => {
            const o = this._startOpts;
            if (drag.id === 'wingLink') {
                const d = (e.clientY - drag.y) / drag.scale;
                o.styles = Object.assign({}, o.styles, drag.mode === 'size'
                    ? { wingLinkWidth: Math.max(0.2, Math.min(4, drag.size + 2 * d * drag.side / drag.h)) }
                    : { wingLinkAt: drag.at + d });
                return this.partsModel();
            }
            if (drag.wide) {
                const wide = Math.max(0.2, Math.min(4, drag.width + (e.clientX - drag.x) * (drag.side || 1) / drag.scale / 8));
                o.styles = Object.assign({}, o.styles, { [drag.id + 'Width']: wide });
                return this.partsModel();
            }
            // The outer area moves away from the core: the nose upwards, the aft downwards.
            const dir = drag.id === 'spineFront' ? -1 : 1, area = dir < 0 ? 'front' : 'back';
            // HEIGHT grows upwards like on the areas. A gap stays, or the link is gone.
            const grow = Math.max(1 - drag.gap, (drag.y - e.clientY) / drag.scale);
            const all = clone(drag.all);
            const was = Number((all[area] || {}).y) || 0;
            all[area] = { x: 0, y: Math.max(-3, Math.min(3, was + dir * grow / drag.h)) };
            o.segmentOffset = all;
            return this.partsModel();
        };
        const makeRoom = (from) => this.partsMakeRoom(from);
        const holdWing = (m) => this.partsHoldWing(m, drag.all, drag.spread);
        const roomStart = (m) => ({ offsets: clone(this._startOpts.segmentOffset), spread: Number(m.layout.loadout && m.layout.loadout.wingOffsetX) || 0 });
        /** Scale one axis of an area by the drag distance; stops flush before areas would collide. */
        const slide = (e) => {
            const o = this._startOpts, sl = drag.slider;
            if (sl.axis === 'spread') {
                // Wings move freely: they may lie over the body, a link always holds them.
                o.wingSpread = Math.max(-4, Math.min(4, drag.spread + (e.clientX - drag.x) / drag.scale / drag.w));
                this._partsPreviewModel = this.partsModel();
                return;
            }
            if (sl.axis === 'rot') {
                const pull = sl.handle ? e.clientY - drag.y : e.clientX - drag.x;       // beside a wing: its tip follows up / down
                o.wingRotation = ((((Math.round((drag.rot + pull / 2) / 5) * 5) + 180) % 360 + 360) % 360) - 180;      // runs on past 360°
                this._partsPreviewModel = this.partsModel();
                return;
            }
            const moved = sl.axis === 'x' ? e.clientX - drag.x : drag.y - e.clientY;       // right / up grows
            const was = Object.assign({ x: 1, y: 1 }, drag.all[drag.id]);
            // The edge follows the pointer: areas grow around their middle, so size changes twice as fast.
            if (!drag.dim) {
                const g = (this.partsModel().layout.segments || []).find((a) => a.id === sl.id);
                drag.dim = Math.max(2, g ? g[sl.axis === 'x' ? 'width' : 'height'] : 2);
            }
            const to = Math.max(0.25, Math.min(20, was[sl.axis] * (1 + 2 * moved / (drag.scale * drag.dim))));
            // Scaling never stops at a neighbour: they make room as far as they can.
            const all = clone(drag.all);
            all[drag.id] = Object.assign({}, was, { [sl.axis]: to });
            o.segmentScale = all;
            const m = makeRoom(drag.room);
            this._partsPreviewModel = drag.id === 'wing' && sl.axis === 'x' ? holdWing(m) : m;
        };
        // While a button is held the view never drifts back.
        cv.addEventListener('pointerdown', () => { this._partsDown = true; });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => cv.addEventListener(n, () => { this._partsDown = false; }));
        cv.addEventListener('pointerdown', (e) => {
            let hit = pick(at(e));
            // A floodlight is dragged like a part (pick knows only the ship).
            const rect = cv.getBoundingClientRect();
            const spot = { x: (e.clientX - rect.left) * cv.width / rect.width, y: (e.clientY - rect.top) * cv.height / rect.height };
            const lamp = !hit && e.button === 0 ? this.partsLampAt(spot) : -1;
            if (lamp >= 0) {
                const [fx, fy] = this.partsLampSpots()[lamp];
                drag = { type: 'lamp', lamp, fx, fy, x: e.clientX, y: e.clientY, box: rect };
                cv.setPointerCapture(e.pointerId);
                return;
            }
            // Empty floor (left button) or anywhere (middle button) pans the view.
            if (this._partsConfig && (e.button === 1 || (e.button === 0 && !hit))) {
                e.preventDefault();
                const from = Object.assign({ x: 0, y: 0 }, this._partsPan);
                drag = { type: 'pan', x: e.clientX, y: e.clientY, from, left: e.button === 0 };
                cv.setPointerCapture(e.pointerId);
                return;
            }
            if (!hit || e.button !== 0) return;
            const wl = hit.type === 'slider' ? hit.slider : hit.joint;
            if (wl && wl.id === 'wingLink') {
                this._editSel = 'wingLink';
                this.renderPartsShapeBar();
                const tool = hit.type === 'slider';
                drag = wingLinkDrag(e, (tool ? hit.slider.axis === 'y' : hit.type === 'edge') ? 'size' : 'at', tool ? -1 : hit.side);
                if (tool) this._partsScaling = 'wingLink' + hit.slider.axis;
                cv.setPointerCapture(e.pointerId);
                this.holdPartsView('center');
                return;
            }
            // A spine link can't be moved: a click only opens its card, THICKNESS resizes it.
            if (hit.type === 'joint') { this._editSel = hit.joint.id; this.renderPartsShapeBar(); return; }
            if (hit.type === 'edge' && hit.joint) {
                this._editSel = hit.joint.id;
                this.renderPartsShapeBar();
                drag = linkDrag(e, hit.joint.id, { axis: 'x' });
                if (!drag) return;
                drag.side = hit.side;
                cv.setPointerCapture(e.pointerId);
                this.holdPartsView('center');
                return;
            }
            // Free mounts from older saves hang on the hull as a whole: give them their area before anything moves.
            this.anchorPartsGuns();
            const m = this._partsView.model, o = this._startOpts;
            const base = { type: hit.type, x: e.clientX, y: e.clientY, scale: this._partsView.scale * cv.getBoundingClientRect().width / cv.width, was: overlaps(this.partsModel()), h: m.coreHeight, w: m.coreWidth, spread: Number(m.layout.loadout && m.layout.loadout.wingOffsetX) || 0, rot: Number(o.wingRotation) || 0 };
            if (hit.type === 'slider' && /^spine/.test(hit.slider.id)) {
                this._editSel = hit.slider.id;
                this.renderPartsShapeBar();
                drag = linkDrag(e, hit.slider.id, hit.slider);
                if (!drag) return;
                this._partsScaling = hit.slider.id + hit.slider.axis;
                cv.setPointerCapture(e.pointerId);
                this.holdPartsView('center');
                return;
            }
            if (hit.type === 'slider') {
                const sl = hit.slider;
                this._editSel = sl.id;
                this.renderPartsShapeBar();
                drag = Object.assign(base, { type: 'slider', slider: sl, id: this.partsAreaKey(sl.id), all: clone(o.segmentScale), room: roomStart(m) });
                this._partsScaling = sl.id + sl.axis;
                cv.setPointerCapture(e.pointerId);
                this.holdPartsView('center');
                return;
            }
            if (hit.type === 'part' && hit.mod.kind === 'weapon' && hit.mod.slotIndex != null) {
                // Guns move by their mount, like in the hangar: centreline = single, beside it = split pair.
                const mod = hit.mod;
                drag = Object.assign(base, { type: 'gun', slot: mod.slotIndex, cx: mod.x + mod.width / 2, cy: mod.y + mod.height / 2 });
            } else if (hit.type === 'part') {
                const mod = hit.mod;
                const segId = mod.mountSegment === 'wing' ? (mod.face === 'left' ? 'wingLeft' : 'wingRight') : mod.mountSegment;
                const seg = segments().find((s) => s.id === segId);
                if (!seg) return;
                drag = Object.assign(base, { mod: { kind: mod.kind, id: mod.id, face: mod.face || 'up', x: mod.x, y: mod.y, width: mod.width, height: mod.height }, seg: { x: seg.x, y: seg.y, width: seg.width, height: seg.height }, all: clone(o.moduleOffsets) });
            } else {
                const id = this.partsAreaKey(hit.seg.id);
                this._editSel = hit.seg.id;
                this.renderPartsShapeBar();
                drag = Object.assign(base, { id, seg: { width: hit.seg.width, height: hit.seg.height }, side: hit.seg.id === 'wingLeft' ? -1 : 1 });
                if (hit.type === 'edge') Object.assign(drag, { type: 'size', axis: hit.axis, side: hit.side, seg: { width: hit.box.width, height: hit.box.height } });
                if (hit.type === 'size' || hit.type === 'edge') Object.assign(drag, { all: clone(o.segmentScale), room: roomStart(m) });
                else {
                    const off = (o.segmentOffset || {})[id] || { x: 0, y: 0 };
                    Object.assign(drag, { ox: off.x || 0, oy: off.y || 0, all: clone(o.segmentOffset), segs: segments().map((g) => ({ id: g.id, y: g.y, height: g.height })) });
                }
            }
            cv.setPointerCapture(e.pointerId);
            this.holdPartsView(drag.id === 'center' && (drag.type !== 'size' || drag.axis === 'y') ? 'wingLeft' : 'center');
        });
        const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        /** Apply `t` of the way; if areas would collide, stop flush before it. */
        const flush = (tryAt) => {
            let m = tryAt(1);
            if (drag.was || !overlaps(m)) return m;
            let lo = 0, hi = 1;
            for (let n = 0; n < 7; n++) { const mid = (lo + hi) / 2; if (overlaps(tryAt(mid))) hi = mid; else lo = mid; }
            return tryAt(lo);
        };
        /** Which card header the pointer is on; an open card stays open while the pointer is on its tools. */
        const hoverCard = () => {
            const m = this._partsMouse, on = (r) => !!m && inside(m, r);
            const card = m && this.partsCardAt(m);
            if (card) return card.id;
            const tab = (this._partsLinkTabs || []).find(on);
            return tab ? tab.id : null;
        };
        // Pointers report far faster than the ship can be rebuilt: handle the newest move once per frame.
        let queued = null;
        const flushMove = () => { const e = queued; queued = null; if (e) move(e); };
        cv.addEventListener('pointermove', (e) => {
            if (!queued) requestAnimationFrame(flushMove);
            queued = e;
        });
        const move = (e) => {
            const shaping = drag && !/^(pan|gun|part|lamp)$/.test(drag.type);
            if (shaping && !drag.good) drag.good = this.partsShapeState(this._partsPreviewModel);
            apply(e);
            if (shaping && drag) {
                drag.good = this.partsWithinMax(drag.good, this._partsPreviewModel);
                this._partsPreviewModel = drag.good.model;
            }
        };
        const apply = (e) => {
            const o = this._startOpts;
            // Asking for the box forces a restyle: once per drag is enough.
            const box = drag ? (drag.box || (drag.box = cv.getBoundingClientRect())) : cv.getBoundingClientRect();
            this._partsMouse = { x: (e.clientX - box.left) * cv.width / box.width, y: (e.clientY - box.top) * cv.height / box.height };
            if (!drag) {
                this._partsHoverCard = hoverCard();
                const hit = pick(at(e));
                this._partsHoverRot = hit && hit.slider && hit.slider.handle ? hit.slider.id : null;
                this._partsHoverSeg = this._partsHoverRot || (hit && hit.seg && (hit.type === 'area' || hit.type === 'edge') ? hit.seg.id : null);
                this._partsHoverEdge = hit && hit.type === 'edge' ? { id: (hit.seg || hit.joint).id, axis: hit.axis, side: hit.side } : null;
                this._partsHoverJoint = hit && hit.joint && (hit.type === 'joint' || hit.type === 'edge') ? hit.joint.id : null;
                this._partsHoverSlot = hit && hit.type === 'part' ? hit.mod.slotIndex : null;
                // What a press here would do: the matching tools in its card light up.
                this._partsHoverSize = hit && hit.type === 'size' ? hit.seg.id : null;
                this._partsHoverMove = hit && hit.type === 'area' ? hit.seg.id : hit && hit.type === 'joint' && hit.joint.id === 'wingLink' ? 'wingLink' : null;
                if (this._partsHoverSlot != null) { this._partsPadSlot = this._partsHoverSlot; this._partsPadGrab = false; }
                cv.style.cursor = hit && hit.type === 'edge' ? (hit.axis === 'x' ? 'ew-resize' : 'ns-resize') : !hit ? (this.partsLampAt(this._partsMouse) >= 0 ? 'move' : 'default') : (hit.type === 'size' ? 'nwse-resize' : (hit.type === 'slider' ? (hit.slider.axis === 'y' ? 'ns-resize' : 'ew-resize') : (hit.type === 'joint' ? 'pointer' : this.partsMoveCursor(hit.type === 'area' ? hit.seg.id : null))));
                return;
            }
            if (drag.type === 'lamp') {
                const k = cv.width / box.width / this._partsFloorMap.k;
                this.movePartsLamp(drag.lamp, drag.fx + (e.clientX - drag.x) * k / cv.width, drag.fy + (e.clientY - drag.y) * k / cv.height);
                cv.style.cursor = 'move';
                return;
            }
            if (drag.type === 'link') { this._partsPreviewModel = dragLink(e); cv.style.cursor = drag.wide ? 'ew-resize' : 'ns-resize'; return; }
            if (drag.type === 'slider') { slide(e); cv.style.cursor = drag.slider.axis === 'y' ? 'ns-resize' : 'ew-resize'; return; }
            if (drag.type === 'pan') {
                const k = cv.width / box.width;
                this._partsPan = { x: drag.from.x + (e.clientX - drag.x) * k, y: drag.from.y + (e.clientY - drag.y) * k };
                cv.style.cursor = 'move';
                return;
            }
            const dx = (e.clientX - drag.x) / drag.scale, dy = (e.clientY - drag.y) / drag.scale;
            let m;
            if (drag.type === 'gun') {
                m = this.movePartsGun(drag.slot, drag.cx + dx, drag.cy + dy);
            } else if (drag.type === 'part') {
                const d = drag.mod, s = drag.seg;
                const x = clamp((d.x + dx - s.x - (s.width - d.width) / 2) / s.width, -0.45, 0.45);
                const y = clamp((d.y + dy - s.y - (s.height - d.height) / 2) / s.height, -0.45, 0.45);
                const all = clone(drag.all);
                const kind = all[d.kind] || (all[d.kind] = {});
                kind[d.id + '@' + d.face] = { x, y };
                // Wing parts stay mirrored.
                if (d.face === 'left' || d.face === 'right') kind[d.id + '@' + (d.face === 'left' ? 'right' : 'left')] = { x: -x, y };
                o.moduleOffsets = all;
                m = this.partsModel();
            } else if (drag.type === 'size') {
                const was = drag.all[drag.id] || { x: 1, y: 1 };
                // Areas grow around their middle, so the corner moves half as fast as the size.
                // A wing's width grows outwards only, so its edge follows the pointer one to one.
                const tx = drag.axis === 'y' ? (was.x || 1) : clamp((was.x || 1) * (1 + (drag.axis && drag.id === 'wing' ? 1 : 2) * dx * drag.side / drag.seg.width), 0.25, 20);
                const ty = drag.axis === 'x' ? (was.y || 1) : clamp((was.y || 1) * (1 + 2 * dy * (drag.axis ? drag.side : 1) / drag.seg.height), 0.25, 20);
                const all = clone(drag.all);
                all[drag.id] = { x: tx, y: ty };
                o.segmentScale = all;
                if (drag.axis === 'y') o.segmentOffset = clone(drag.room.offsets);
                m = makeRoom(drag.room);
                if (drag.id === 'wing') m = holdWing(m);
                // Dragging an upper or lower edge grows that way only: the opposite edge is put back where it was.
                if (drag.axis === 'y') {
                    const gap = (model) => {
                        const by = {};
                        (model.layout.segments || []).forEach((g) => { by[g.id] = g; });
                        const g = by[drag.id === 'wing' ? 'wingLeft' : drag.id];
                        const ref = drag.id === 'center' ? (by.wingLeft || by.back || by.front) : by.center;
                        return g && ref ? (drag.side < 0 ? g.y + g.height : g.y) - ref.y - ref.height / 2 : 0;
                    };
                    const scaled = o.segmentScale;
                    o.segmentScale = drag.all;
                    const offs = o.segmentOffset;
                    o.segmentOffset = drag.room.offsets;
                    const was = gap(this.partsModel());
                    o.segmentScale = scaled;
                    o.segmentOffset = offs;
                    const all = clone(o.segmentOffset), at = all[drag.id] || { x: 0, y: 0 };
                    all[drag.id] = { x: at.x || 0, y: clamp((at.y || 0) + (was - gap(m)) / (drag.h || 1), -3, 3) };
                    o.segmentOffset = all;
                    m = this.partsModel();
                }
            } else if (drag.id === 'wing') {
                // Sideways = the mirrored spread of both wings; up / down = their offset.
                const all = clone(drag.all);
                all.wing = { x: 0, y: clamp(drag.oy + dy / drag.h, -3, 3) };
                o.segmentOffset = all;
                o.wingSpread = clamp(drag.spread + drag.side * dx / drag.w, -4, 4);
                m = this.partsModel();
            } else m = this.moveSpineArea(drag, dy);
            this._partsPreviewModel = m;
            cv.style.cursor = this.partsMoveCursor(drag.type === 'move' || drag.type === 'area' ? drag.id : null);
        };
        /**
         * WIDTH / HEIGHT: keep only as much scale as is visible. Pulling past a limit (smallest size,
         * collision, voxel rounding) would otherwise leave dead travel for the next drag.
         */
        const trimScale = () => {
            const sl = drag.slider, o = this._startOpts;
            const dim = sl.axis === 'x' ? 'width' : 'height';
            const now = (o.segmentScale[drag.id] || {})[sl.axis];
            if (now === undefined) return;
            const size = (v) => {
                const all = clone(o.segmentScale);
                all[drag.id][sl.axis] = v;
                const keep = o.segmentScale;
                o.segmentScale = all;
                const g = (this.partsModel().layout.segments || []).find((a) => a.id === sl.id);
                o.segmentScale = keep;
                return g ? g[dim] : 0;
            };
            const from = Object.assign({ x: 1, y: 1 }, drag.all[drag.id])[sl.axis];
            const target = size(now);
            let lo = from, hi = now;
            if (size(from) === target) hi = from;
            else for (let n = 0; n < 7; n++) { const mid = (lo + hi) / 2; if (size(mid) === target) hi = mid; else lo = mid; }
            o.segmentScale[drag.id][sl.axis] = hi;
            this._partsPreviewModel = this.partsModel();
        };
        const end = (e) => { if (drag && drag.type === 'lamp') { const [fx, fy] = this.partsLampSpots()[drag.lamp]; this.movePartsLamp(drag.lamp, fx, fy, true); drag = null; return; }
            if (drag && drag.type === 'slider' && (drag.slider.axis === 'x' || drag.slider.axis === 'y')) trimScale(); this._partsScaling = null; if (drag && drag.type === 'pan') {
                // A click beside the ship (no pan) lets go of the selected area.
                if (drag.left && e && e.type === 'pointerup' && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) { this._editSel = null; this.renderPartsShapeBar(); }
                drag = null;
                return;
            } if (drag) { drag = null; this._partsSettle = this._partsHold; this._partsHold = null; this.savePilotState(); this.renderPartsInfo(); } };
        cv.addEventListener('pointerleave', () => { this._partsHoverSlot = null; this._partsHoverSeg = null; this._partsHoverJoint = null; this._partsHoverCard = null; this._partsHoverEdge = null; this._partsHoverMove = null; this._partsHoverSize = null; this._partsHoverRot = null; this._partsMouse = null; queued = null; });
        cv.addEventListener('pointerup', flushMove);
        cv.addEventListener('pointerup', end);
        cv.addEventListener('pointercancel', end);
    }
});
