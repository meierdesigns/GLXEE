"use strict";

// CONFIGURE mode of the PARTS step: move and resize hull areas, move mounted parts, pick area shapes.
// Everything is stored in _startOpts (segmentOffset / segmentScale / moduleOffsets / segmentShapes / weaponMounts), the
// same values the profile's loadout uses later.
extendClass(ProfileSelectionManager, {
    partsAreaKey(segId) { return segId === 'wingLeft' || segId === 'wingRight' ? 'wing' : segId; },
    partsAreaName(segId) {
        return { front: 'NOSE', center: 'CORE', back: 'AFT', wing: 'WINGS', spineFront: 'NOSE–CORE LINK', spineBack: 'CORE–AFT LINK' }[this.partsAreaKey(segId)] || String(segId).toUpperCase();
    },
    /** Shapes the faction offers for one area: [{ index, label }]. */
    partsShapes(segId) {
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        const model = this._partsView && this._partsView.model;
        if (!loader || !model || !loader.focusVariantPool) return [];
        const wing = this.partsAreaKey(segId) === 'wing';
        const names = wing ? loader.wingShapeVariants.map((v) => v.label) : loader.bodyShapeVariantLabels(segId);
        const pool = loader.focusVariantPool(loader.resolvePlayerFactionStyle(model), wing ? 'wingLeft' : segId);
        return pool.map((index) => ({ index, label: names[index] }));
    },
    /** Spine joints as boxes in layout units: { id, x, y, width, height }. */
    partsJoints(model) {
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        if (!loader || !loader.spineJointPaths || !model) return [];
        return loader.spineJointPaths(model.layout, 1).map((p) => {
            const half = Math.max(p.half0, p.half1, 1.5);
            return { id: p.id, style: p.style, x: (p.x0 + p.x1) / 2 - half, y: p.y0, width: half * 2, height: Math.max(1, p.y1 - p.y0) };
        });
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
            const key = this.partsAreaKey(seg);          // spineFront | spineBack | wing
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
            `<button type="button" data-ps-style="${group}" data-ps-value="${value}" class="${on ? 'selected' : ''}" tabindex="-1">${label}</button>`;
        const row = (title, chips) => `<div><b>${title}</b>${chips}</div>`;
        const joint = key === 'spineFront' || key === 'spineBack';
        let html = '';
        if (!joint) {
            const picked = (o.segmentShapes || {})[key];
            html += row(this.partsAreaName(seg) + ' SHAPE', chip('shape', '', 'STANDARD', picked == null)
                + this.partsShapes(seg).map((s) => chip('shape', s.index, s.label, s.index === picked)).join(''));
        }
        if (joint || key === 'wing') {
            const model = this._partsView && this._partsView.model;
            const lo = (model && model.layout.loadout) || {};
            const now = (o.styles || {})[key] || (joint ? window.resolveSpineJoint(lo, key).style : lo.wingConnectionStyle) || 'strut';
            html += row(joint ? this.partsAreaName(seg) : 'WING LINK',
                ['strut', 'plate', 'double', 'hinge'].map((v) => chip('link', v, v.toUpperCase(), v === now)).join(''));
        }
        el.innerHTML = html;
    },
    resetPartsShip() {
        this.resetPartsView();
        const o = this._startOpts;
        o.segmentOffset = {}; o.segmentScale = {}; o.moduleOffsets = {}; o.segmentShapes = {}; o.weaponMounts = {}; o.styles = {}; delete o.wingSpread; delete o.wingRotation;
        this.savePilotState();
        this.refreshParts();
        this.renderPartsShapeBar();
    },

    /** Mounts a weapon slot at layout point (x, y): nose/core single or split pair, or a wing pair. */
    movePartsGun(slot, x, y) {
        const slm = shipLoadoutManager, o = this._startOpts, model = this._partsView.model, layout = model.layout;
        const mount = slm.weaponMountAt(layout, x / Math.max(1, layout.width), y / Math.max(1, layout.height));
        const free = mount && slm.freeWeaponMount(layout, layout.loadout, slot, mount, slm.weaponMountSlots(model.slotCaps.weapons));
        // No free spot: the gun stays where it was.
        if (!free) return this._partsPreviewModel || model;
        o.weaponMounts = Object.assign({}, o.weaponMounts, { [slot]: Object.assign({}, free, { fixed: true }) });
        return this.partsModel();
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
            return data[i + 3] > 200 && Math.max(data[i], data[i + 1], data[i + 2]) > 80;
        };
        return { K, width: cv.width, height: cv.height, on: (x, y) => on(Math.floor(x * K), Math.floor(y * K)), pixel: on };
    },

    /** No weapon slot may float: one whose middle is off the hull moves onto the nearest hull surface. */
    snapPartsGuns(gm) {
        const slm = shipLoadoutManager, o = this._startOpts;
        // Seated = the middle of the gun and its four sides lie on the hull.
        const seated = (mask, x, y) => mask.on(x, y) && mask.on(x - 0.6, y) && mask.on(x + 0.6, y) && mask.on(x, y - 0.6) && mask.on(x, y + 0.6);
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
            all.filter((m) => !seated(mask, m.x + m.width / 2, m.y + m.height / 2)
                || (open.has(m.slotIndex) && taken(all.filter((g) => g.slotIndex < m.slotIndex), m.slotIndex, m.x + m.width / 2, m.y + m.height / 2, m.width, m.height)))
                .forEach((m) => { if (!guns.has(m.slotIndex)) guns.set(m.slotIndex, m); });
            let moved = false;
            guns.forEach((m, slot) => {
                const gx = m.x + m.width / 2, gy = m.y + m.height / 2;
                // Nearest spot where the gun still sits on the hull after the layout rounds it to whole units.
                const K = mask.K;
                let best = null, near = Infinity;
                for (let y = 0; y < mask.height; y += 2) for (let x = 0; x < mask.width; x += 2) {
                    const bx = Math.round(x / K - m.width / 2) + m.width / 2, by = Math.round(y / K - m.height / 2) + m.height / 2;
                    const d = (bx - gx) ** 2 + (by - gy) ** 2;
                    if (d < near && seated(mask, bx, by) && !taken(all, slot, bx, by, m.width, m.height) && !(tried.get(slot) || []).some((t) => Math.hypot(t.x - bx, t.y - by) < 1.5)) { near = d; best = { x: bx, y: by }; }
                }
                const mount = best && slm.weaponMountAt(slots.layout, best.x / slots.layout.width, best.y / slots.layout.height);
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
        const step = Math.max(1, Math.round(v.scale * 0.15));
        const fit = Math.max(2, Math.ceil(r.base * 0.5), Math.min(r.base * 4, v.scale + dir * step));
        const u = (x - v.px) / v.scale, w = (y - v.py) / v.scale;          // point on the drawn ship
        this._partsZoom = fit - r.base;
        this._partsPan = { x: x - u * fit - (r.x - r.mw * fit / 2), y: y - w * fit - (r.y - r.mh * fit / 2) };
        // Until the next frame redraws, further wheel steps work from the new view.
        const k = fit / v.scale;
        this._partsView = Object.assign({}, v, { scale: fit, x: x + (v.x - x) * k, y: y + (v.y - y) * k, px: x - u * fit, py: y - w * fit });
    },
    resetPartsView() { this._partsZoom = 0; this._partsPan = { x: 0, y: 0 }; this._partsLock = null; },

    /** Freezes the view on an area that the running drag doesn't move, so the ship stays under the pointer. */
    holdPartsView(id) {
        const v = this._partsView;
        // Measured on the drawn ship (px / py and its model): the slot layout has another origin, and mixing
        // the two threw the whole view sideways as soon as a tool was pressed.
        const model = this._partsPreviewModel || (v && v.model);
        const segs = (model && model.layout.segments) || [];
        const seg = segs.find((g) => g.id === id) || segs.find((g) => g.id === 'center');
        if (v && seg) this._partsHold = { id: seg.id, fit: v.scale, x: v.px + seg.x * v.scale, y: v.py + seg.y * v.scale };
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
        const overlaps = (m) => {
            const s = m.layout.segments || [];
            return this.spineBroken(m) || s.some((a, i) => s.slice(i + 1).some((b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1
                && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1));
        };
        /** What lies under the pointer: the resize corner of the selected area, a part, an area. */
        const pick = (p) => {
            if (!p || !this._partsConfig || !this._partsView) return null;
            const reach = 9 / this._partsView.scale;
            // Link tabs on the left edge (stored in canvas pixels).
            const v = this._partsView;
            const tab = (this._partsLinkTabs || []).find((t) => inside({ x: v.x + p.x * v.scale, y: v.y + p.y * v.scale }, t));
            const px = v.x + p.x * v.scale, py = v.y + p.y * v.scale;
            const slider = (this._partsSliders || []).find((s) => inside({ x: px, y: py }, s));
            if (slider) return { type: 'slider', slider };
            // An area's tab drags the area itself; a link's tab only picks it.
            const tabSeg = tab && segments().find((g) => g.id === tab.id);
            if (tab) return tabSeg ? { type: 'area', seg: tabSeg } : { type: 'joint', joint: tab };
            const sel = segments().find((s) => s.id === this._editSel);
            if (sel && Math.abs(p.x - sel.x - sel.width) < reach && Math.abs(p.y - sel.y - sel.height) < reach) return { type: 'size', seg: sel };
            const mod = (this._partsView.model.layout.modules || []).filter((m) => m.kind === 'weapon' && this.partsOpenGuns().has(m.slotIndex)
                && inside(p, { x: m.x - reach, y: m.y - reach, width: m.width + 2 * reach, height: m.height + 2 * reach })).pop();
            if (mod) return { type: 'part', mod };
            const joint = this.partsJoints(this._partsView.model).find((j) => inside(p, j));
            if (joint) return { type: 'joint', joint };
            const seg = segments().find((s) => inside(p, s));
            return seg ? { type: 'area', seg } : null;
        };
        const clone = (v) => JSON.parse(JSON.stringify(v || {}));
        let drag = null;
        /** Scale one axis of an area by the drag distance; stops flush before areas would collide. */
        const slide = (e) => {
            const o = this._startOpts, sl = drag.slider;
            if (sl.axis === 'spread') {
                const to = Math.max(-2, Math.min(2, drag.spread + (e.clientX - drag.x) / drag.scale / drag.w));
                this._partsPreviewModel = flush((t) => {
                    o.wingSpread = drag.spread + (to - drag.spread) * t;
                    return this.partsModel();
                });
                return;
            }
            if (sl.axis === 'rot') {
                o.wingRotation = Math.max(-45, Math.min(45, Math.round((drag.rot + (e.clientX - drag.x) / 3) / 5) * 5));
                this._partsPreviewModel = this.partsModel();
                return;
            }
            const moved = sl.axis === 'x' ? e.clientX - drag.x : drag.y - e.clientY;       // right / up grows
            const was = Object.assign({ x: 1, y: 1 }, drag.all[drag.id]);
            // One layout unit per 8px, whatever the size of the area: flat nose / aft move as readily as the core.
            if (!drag.dim) {
                const g = (this.partsModel().layout.segments || []).find((a) => a.id === sl.id);
                drag.dim = Math.max(2, g ? g[sl.axis === 'x' ? 'width' : 'height'] : 2);
            }
            // Nose and aft are only a few units deep, so they get the wider range.
            const top = drag.id === 'front' || drag.id === 'back' ? 4 : 2;
            const to = Math.max(0.5, Math.min(top, was[sl.axis] * (1 + moved / (8 * drag.dim))));
            this._partsPreviewModel = flush((t) => {
                const all = clone(drag.all);
                all[drag.id] = Object.assign({}, was, { [sl.axis]: was[sl.axis] + (to - was[sl.axis]) * t });
                o.segmentScale = all;
                return this.partsModel();
            });
        };
        cv.addEventListener('pointerdown', (e) => {
            const hit = pick(at(e));
            // Empty floor (left button) or anywhere (middle button) pans the view.
            if (this._partsConfig && (e.button === 1 || (e.button === 0 && !hit))) {
                e.preventDefault();
                const from = Object.assign({ x: 0, y: 0 }, this._partsPan);
                drag = { type: 'pan', x: e.clientX, y: e.clientY, from };
                cv.setPointerCapture(e.pointerId);
                return;
            }
            if (!hit || e.button !== 0) return;
            if (hit.type === 'joint') { this._editSel = hit.joint.id; this.renderPartsShapeBar(); return; }
            const m = this._partsView.model, o = this._startOpts;
            const base = { type: hit.type, x: e.clientX, y: e.clientY, scale: this._partsView.scale * cv.getBoundingClientRect().width / cv.width, was: overlaps(this.partsModel()), h: m.coreHeight, w: m.coreWidth, spread: Number(m.layout.loadout && m.layout.loadout.wingOffsetX) || 0, rot: Number(o.wingRotation) || 0 };
            if (hit.type === 'slider') {
                const sl = hit.slider;
                this._editSel = sl.id;
                this.renderPartsShapeBar();
                drag = Object.assign(base, { type: 'slider', slider: sl, id: this.partsAreaKey(sl.id), all: clone(o.segmentScale) });
                this._partsScaling = sl.id + sl.axis;
                cv.setPointerCapture(e.pointerId);
                this.holdPartsView(drag.id === 'center' ? 'back' : 'center');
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
                if (hit.type === 'size') drag.all = clone(o.segmentScale);
                else {
                    const off = (o.segmentOffset || {})[id] || { x: 0, y: 0 };
                    Object.assign(drag, { ox: off.x || 0, oy: off.y || 0, all: clone(o.segmentOffset), segs: segments().map((g) => ({ id: g.id, y: g.y, height: g.height })) });
                }
            }
            cv.setPointerCapture(e.pointerId);
            this.holdPartsView(drag.id === 'center' ? 'back' : 'center');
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
        cv.addEventListener('pointermove', (e) => {
            const o = this._startOpts;
            const box = cv.getBoundingClientRect();
            this._partsMouse = { x: (e.clientX - box.left) * cv.width / box.width, y: (e.clientY - box.top) * cv.height / box.height };
            if (!drag) {
                const hit = pick(at(e));
                this._partsHoverSeg = hit && hit.type === 'area' ? hit.seg.id : null;
                this._partsHoverJoint = hit && hit.type === 'joint' ? hit.joint.id : null;
                this._partsHoverSlot = hit && hit.type === 'part' ? hit.mod.slotIndex : null;
                if (this._partsHoverSlot != null) { this._partsPadSlot = this._partsHoverSlot; this._partsPadGrab = false; }
                cv.style.cursor = !hit ? 'default' : (hit.type === 'size' ? 'nwse-resize' : (hit.type === 'slider' ? (hit.slider.axis === 'y' ? 'ns-resize' : 'ew-resize') : (hit.type === 'joint' ? 'pointer' : 'grab')));
                return;
            }
            if (drag.type === 'slider') { slide(e); cv.style.cursor = drag.slider.axis === 'y' ? 'ns-resize' : 'ew-resize'; return; }
            if (drag.type === 'pan') {
                const k = cv.width / cv.getBoundingClientRect().width;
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
                const top = drag.id === 'front' || drag.id === 'back' ? 4 : 2;
                const tx = clamp((was.x || 1) * (1 + 2 * dx * drag.side / drag.seg.width), 0.5, top);
                const ty = clamp((was.y || 1) * (1 + 2 * dy / drag.seg.height), 0.5, top);
                m = flush((t) => {
                    const all = clone(drag.all);
                    all[drag.id] = { x: (was.x || 1) + (tx - (was.x || 1)) * t, y: (was.y || 1) + (ty - (was.y || 1)) * t };
                    o.segmentScale = all;
                    return this.partsModel();
                });
            } else if (drag.id === 'wing') {
                // Sideways = the mirrored spread of both wings; up / down = their offset.
                const x = clamp(drag.spread + drag.side * dx / drag.w, -2, 2), y = clamp(drag.oy + dy / drag.h, -1, 1);
                m = flush((t) => {
                    const all = clone(drag.all);
                    all.wing = { x: 0, y: drag.oy + (y - drag.oy) * t };
                    o.segmentOffset = all;
                    o.wingSpread = drag.spread + (x - drag.spread) * t;
                    return this.partsModel();
                });
            } else m = this.moveSpineArea(drag, dy);
            this._partsPreviewModel = m;
            cv.style.cursor = 'grabbing';
        });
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
        const end = () => { if (drag && drag.type === 'slider' && (drag.slider.axis === 'x' || drag.slider.axis === 'y')) trimScale(); this._partsScaling = null; if (drag && drag.type === 'pan') { drag = null; return; } if (drag) { drag = null; this._partsSettle = this._partsHold; this._partsHold = null; this.savePilotState(); this.renderPartsInfo(); } };
        cv.addEventListener('pointerleave', () => { this._partsHoverSlot = null; this._partsHoverSeg = null; this._partsHoverJoint = null; this._partsMouse = null; });
        cv.addEventListener('pointerup', end);
        cv.addEventListener('pointercancel', end);
    }
});
