"use strict";

// Live effect preview of the PARTS step, drawn with the game's own code: player ship, enemy ships in their
// playfield size, the real per-mount weapon logic and shot renderer. Sizes are playfield units × one zoom.
extendClass(ProfileSelectionManager, {
    startPartsPreview() {
        if (this._partsRaf) cancelAnimationFrame(this._partsRaf);
        const cv = this.overlay && this.overlay.querySelector('.ps-parts-canvas');
        if (!cv) return;
        const sim = this._partsSim = { t: 0, last: performance.now(), texts: [], rings: [], next: {}, dodged: 0, hits: 0, shield: null, energy: null, sig: '', bm: null, enemies: null };
        const loop = (now) => {
            if (!cv.isConnected) { this._partsRaf = 0; return; }
            this._partsRaf = requestAnimationFrame(loop);
            if (document.hidden) return;
            const dt = Math.min(0.05, (now - sim.last) / 1000);
            sim.last = now;
            const calm = document.documentElement.hasAttribute('data-vf-performance');
            try { this.stepPartsPreview(cv, sim, calm ? 0 : dt); } catch (e) { /* keep the loop alive */ }
        };
        this._partsRaf = requestAnimationFrame(loop);
    },
    /** Backing pixels per playfield unit, as the running game would choose them (see getRenderScale). */
    partsRenderScale(lw, lh) {
        const gp = (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getGlobalPixelPx) ? uiAppearanceManager.getGlobalPixelPx() : 0;
        if (!(gp > 0)) return (typeof renderManager !== 'undefined' && renderManager.getRenderScale) ? renderManager.getRenderScale() : 2;
        let max = gp <= 1 ? 100000 : gp <= 2 ? 140000 : 200000;
        if (document.documentElement.hasAttribute('data-vf-performance')) max = Math.min(max, 120000);
        // The game canvas is hidden here: its on-screen width is that of a playfield filling the window height.
        const k = Math.max(0.05, window.innerHeight / lh / gp);
        return lw * k * lh * k > max ? Math.sqrt(max / (lw * lh)) : k;
    },
    /** Draw with the game's pixel lattice of a running stage (the hidden canvas would report another one). */
    withPartsPixels(k, fn) {
        const rm = typeof renderManager !== 'undefined' ? renderManager : null;
        if (!rm) return fn();
        const own = Object.prototype.hasOwnProperty.call(rm, 'getRenderScale'), prev = rm.getRenderScale;
        rm.getRenderScale = () => k;
        rm._voxelCellStickyFrame = null;
        try { return fn(); } finally {
            if (own) rm.getRenderScale = prev; else delete rm.getRenderScale;
            rm._voxelCellStickyFrame = null;
        }
    },
    /**
     * The start planet's stage background, drawn like a combat frame: dimmed parallax, then the scrolling
     * planet ground and canyon walls. Own renderer and parallax, so the running game stays untouched.
     */
    drawPartsStage(c, sim, W, H, dt) {
        if (typeof ParallaxManager === 'undefined' || typeof planetConfigManager === 'undefined'
            || typeof obstacleManager === 'undefined' || typeof renderManager === 'undefined' || !renderManager.drawScrollTerrain) {
            // The stage code ships with the combat bundle: fetch it once, plain stars until it is there.
            if (!this._partsSkyAsked && window.ensureVfCombat) { this._partsSkyAsked = true; window.ensureVfCombat(() => {}); }
            return false;
        }
        const o = this._startOpts || {};
        const map = (o.galaxy && planetConfigManager.getGalaxyMap && planetConfigManager.getGalaxyMap(String(o.galaxy).toLowerCase())) || {};
        const planet = o.missionPlanetId || map.startPlanetId || (typeof parallaxManager !== 'undefined' ? parallaxManager.currentPlanet : 'mars');
        if (!sim.sky || sim.skyPlanet !== planet) {
            sim.sky = new ParallaxManager();
            sim.sky.applyPlanetConfig(planetConfigManager.getConfig(planet));
            sim.stage = new RenderManager();
            sim.scroll = 0;
            sim.skyPlanet = planet;
        }
        if (dt) { sim.sky.update(dt * 1000); sim.scroll += dt * 60 * 0.4; }
        const prevBg = sim.sky.globalLayerOpacity;
        sim.sky.globalLayerOpacity = (prevBg != null ? prevBg : 1) * renderManager.getCombatBackdropOpacity();
        sim.sky.render(c);
        sim.sky.globalLayerOpacity = prevBg;
        // The terrain code reads the live obstacle manager: lend it this level for the one draw.
        const om = obstacleManager;
        const keep = ['getCurrentLevel', 'terrainOffset', '_terrainProfile'].map((key) => [key, Object.prototype.hasOwnProperty.call(om, key), om[key]]);
        om.getCurrentLevel = () => ({ planetId: planet, level: 1 });
        om.terrainOffset = sim.scroll;
        om._terrainProfile = null;
        try {
            sim.stage.drawScrollTerrain(c, W, H);
            sim.stage.drawScrollTerrainWalls(c);
        } finally {
            keep.forEach(([key, own, value]) => { if (own) om[key] = value; else delete om[key]; });
        }
        return true;
    },

    /** Enemy ships as the game spawns them (size from the SIZES setting), then scaled by the preview zoom. */
    partsEnemies(zoom) {
        const foes = ['pirate', 'kronax', 'voidborn', 'terran'].filter((f) => f !== this.pendingFaction).slice(0, 1);
        return foes.map((faction, i) => {
            const en = { x: 0, y: 0, width: 20, height: 16, type: 'spaceship', faction, enemyClass: 'assault', tier: 1, level: 1, flash: 0, slot: i };
            try {
                Object.create(EnemyManager.prototype).applyEnemyHitProfile(en, { faction, enemyClass: 'assault', tier: 1, level: 1, type: 'spaceship', drawScale: 1 });
            } catch (e) { /* keep the fallback box */ }
            en.width = Math.round(en.width * zoom); en.height = Math.round(en.height * zoom);
            en.collision = null;
            return en;
        });
    },
    /**
     * A "pilot" steers at the ship's game speed: out of an incoming shot's column, else under an enemy.
     * The velocity eases in and out so the flight reads smoothly.
     */
    flyPartsShip(sim, p, W, H, speed, dt) {
        const f = sim.ship || (sim.ship = { x: W / 2 - p.width / 2, y: H * 0.74, dx: 0, dy: 0, think: 0, aim: 0, aimT: 0, homeY: H * 0.74 });
        const cx = f.x + p.width / 2, cy = f.y + p.height / 2;
        f.think -= dt; f.aimT -= dt;
        if (f.aimT <= 0) {                                                  // next target, a new height
            f.aimT = 1.2 + Math.random() * 1.6;
            f.aim = Math.floor(Math.random() * ((sim.enemies || []).length || 1));
            f.homeY = H * (0.6 + Math.random() * 0.24);
        }
        if (f.think <= 0 && dt) {                                           // reaction time of a pilot
            f.think = (0.16 + Math.random() * 0.1) / (sim.agility || 1);
            const threat = ((sim.bm && sim.bm.enemyBullets) || []).find((b) => b.speed > 0 && !b.done
                && b.y < cy && b.y > cy - H * 0.3 && Math.abs(b.x + (b.vx || 0) * (cy - b.y) / b.speed - cx) < p.width * 0.8);
            const en = (sim.enemies || [])[f.aim];
            const tx = en ? en.x + en.width / 2 : W / 2;
            const dead = Math.max(6, speed * 4);
            f.dodge = !!threat;
            if (threat) f.dx = (threat.x > cx && cx > p.width * 1.5) || cx > W - p.width * 1.5 ? -1 : 1;
            else f.dx = Math.abs(tx - cx) > dead ? Math.sign(tx - cx) : 0;
            f.dy = Math.abs(f.homeY - f.y) > dead ? Math.sign(f.homeY - f.y) : 0;
        }
        // Ease the velocity toward the wanted one and brake before the target instead of stopping dead.
        const top = speed * 60 * 0.55, ease = 1 - Math.exp(-dt * 6 * (sim.agility || 1));
        const en = (sim.enemies || [])[f.aim];
        const near = (d) => Math.min(1, Math.abs(d) / (p.width * 1.5));
        const wantX = f.dx * top * (f.dodge || !en ? 1 : near(en.x + en.width / 2 - f.x - p.width / 2));
        const wantY = f.dy * top * 0.7 * near(f.homeY - f.y);
        f.vx = (f.vx || 0) + (wantX - (f.vx || 0)) * ease;
        f.vy = (f.vy || 0) + (wantY - (f.vy || 0)) * ease;
        f.x = Math.max(0, Math.min(W - p.width, f.x + f.vx * dt));
        f.y = Math.max(H * 0.35, Math.min(H - p.height - 24, f.y + f.vy * dt));
        p.x = f.x; p.y = f.y;
    },
    /** Topmost hull pixel per column of the drawn ship (with `pad` px margin), cached until the ship changes. */
    partsHullTop(sim, gm, model, p) {
        const key = sim.sig + '|' + p.width + 'x' + p.height;
        if (sim.hull && sim.hull.key === key) return sim.hull;
        const pad = 6, cv = document.createElement('canvas');
        cv.width = p.width + pad * 2; cv.height = p.height + pad * 2;
        const c = cv.getContext('2d', { willReadFrequently: true });
        const prev = gm.currentPlayerModel;
        gm.currentPlayerModel = model;
        gm.renderPlayerShip(c, { x: pad, y: pad, width: p.width, height: p.height }, 1);
        gm.currentPlayerModel = prev;
        const d = c.getImageData(0, 0, cv.width, cv.height).data, top = [];
        for (let x = 0; x < cv.width; x++) {
            for (let y = 0; y < cv.height; y++) if (d[(y * cv.width + x) * 4 + 3] > 120) { top[x] = y; break; }
        }
        const hull = { key, pad, top };
        if (top.some((v) => v != null)) sim.hull = hull;           // art may still be loading
        return hull;
    },
    /** One evaded hit: the move belongs to the dodge part that did it. `dir` points away from the shot. */
    startPartsEvade(sim, p, W, id, dir) {
        const key = String(id || '').replace(/_m$/, '');
        const look = { dodge_blink_jets: 'blink', dodge_afterimage: 'after', dodge_mirage: 'mirage', dodge_gyro_roll: 'roll',
            dodge_phase_skin: 'phase', dodge_void_slip: 'phase', dodge_ghost_drive: 'phase' }[key] || 'step';
        const kick = { dodge_reflex: 1.5, dodge_predictive: 1.5, dodge_sidestep: 4, evasion_boost: 2.5, dodge_gyro_roll: 3, dodge_ghost_drive: 2 }[key] || 0;
        sim.evade = { id, look, t: sim.t, x: p.x, dir };
        const f = sim.ship;
        if (!f) return;
        if ((p.x <= 1 && dir < 0) || (p.x >= W - p.width - 1 && dir > 0)) dir = -dir;   // no dodging into the edge
        f.vx = dir * p.width * kick * 2.5;
        if (look === 'blink') f.x = Math.max(0, Math.min(W - p.width, f.x + dir * p.width * 1.8));
    },
    /** The game's own ability auras (speed streaks, dodge ring), fed with the preview model. */
    drawPartsAura(c, sim, p, model, ev) {
        if (typeof renderManager === 'undefined' || !renderManager.drawAbilityAura || typeof playerManager === 'undefined') return;
        const own = Object.prototype.hasOwnProperty.call(playerManager, 'getCurrentShipModel'), get = playerManager.getCurrentShipModel, at = playerManager.dodgedAt;
        playerManager.getCurrentShipModel = () => model;
        playerManager.dodgedAt = ev ? Date.now() - (sim.t - ev.t) * 1000 : 0;
        try { renderManager.drawAbilityAura(c, p); } finally {
            if (own) playerManager.getCurrentShipModel = get; else delete playerManager.getCurrentShipModel;
            playerManager.dodgedAt = at;
        }
    },
    /** CONFIGURE mode: the ship alone, large and still, with its hull areas outlined to drag. */
    drawPartsConfig(cv, gm, model, W, H) {
        // The picture stands still: paint only when something it shows changed (twice a second regardless,
        // for art that loads late). Rebuilding the ship every frame made editing sluggish.
        const sig = JSON.stringify([W, H, this.pendingFaction, this._startOpts, this._partsZoom, this._partsPan, this._partsHold, this._partsSettle,
            this._partsHoverSeg, this._partsHoverJoint, this._partsHoverSlot, this._partsPadSlot, this._partsPadGrab, this._editSel, this._partsScaling]);
        const now = performance.now();
        if (cv._vfSig === sig && now - cv._vfAt < 500) return;
        cv._vfSig = sig;
        cv._vfAt = now;
        const mw = Math.max(1, model.width || 20), mh = Math.max(1, model.height || 16);
        // The ship keeps clear of the controls: tabs on the left, RESET on top, style chips below.
        const bar = this.overlay && this.overlay.querySelector('.ps-shape-bar');
        const left = (this._partsTabW || 190) + 24, top = 48, bottom = ((bar && bar.offsetHeight) || 20) + 24;
        const roomW = Math.max(40, W - left - 16), roomH = Math.max(40, H - top - bottom);
        // Resolution is fixed when editing starts: making the ship wider, taller or turning its wings
        // must change its outline, never the size of its pixels.
        const lock = this._partsLock && this._partsLock.faction === this.pendingFaction ? this._partsLock
            : (this._partsLock = { faction: this.pendingFaction, unit: this.partsShipUnit(mw, mh),
                base: Math.max(1, Math.floor(Math.min(roomW * 0.82 / mw, roomH * 0.82 / mh))) });
        const base = lock.base;
        // Zoom in whole pixels per voxel; panning shifts the ship from the middle of the free room.
        const min = Math.max(2, Math.ceil(base * 0.5));
        const hold = this._partsHold || this._partsSettle;                  // a drag keeps scale and anchor
        const unit = lock.unit;
        const fit = hold ? hold.fit : Math.max(1, Math.round(Math.max(min, Math.min(base * 4, base + (this._partsZoom || 0))) / unit)) * unit;
        const pan = this._partsPan || (this._partsPan = { x: 0, y: 0 });
        const k = 3 * fit / base, offX = left + roomW / 2 - W / 2, offY = top + roomH / 2 - H / 2;
        const limit = (v, off, size) => { const m = Math.max(0, (k - 1) * size / 2 - fit * 2); return Math.max(-m - off, Math.min(m - off, v)); };
        pan.x = limit(pan.x, offX, W);
        pan.y = limit(pan.y, offY, H);
        this._partsRoom = { x: left + roomW / 2, y: top + roomH / 2, mw, mh, base };
        const p = { width: mw * fit, height: mh * fit, x: Math.round(left + (roomW - mw * fit) / 2 + pan.x), y: Math.round(top + (roomH - mh * fit) / 2 + pan.y) };
        const anchor = hold && (model.layout.segments || []).find((g) => g.id === hold.id);
        if (anchor) {
            const x = Math.round(hold.x - anchor.x * fit), y = Math.round(hold.y - anchor.y * fit);
            // Released: keep the ship where the drag left it instead of jumping back to the middle.
            if (this._partsSettle) { pan.x += x - p.x; pan.y += y - p.y; this._partsZoom = fit - base; this._partsSettle = null; }
            p.x = x; p.y = y;
        }
        // Whenever the ship changed, pull floating weapon slots back onto its surface.
        const shape = JSON.stringify([this.pendingFaction, this._startOpts.parts, this._startOpts.segmentOffset, this._startOpts.segmentScale, this._startOpts.segmentShapes, this._startOpts.weaponMounts, this._startOpts.wingSpread, this._startOpts.wingRotation, this._startOpts.merge]);
        if (!this._partsHold && shape !== this._partsSnapped) {
            this._partsSnapped = shape;
            const before = JSON.stringify(this._startOpts.weaponMounts);
            this.snapPartsGuns(gm);
            this.syncPartsSplit();
            if (JSON.stringify(this._startOpts.weaponMounts) !== before) {
                this.savePilotState();
                this._partsPreviewModel = model = this.partsModel();
            }
        }
        const slots = this.partsSlotModel();          // boxes and picking include the empty weapon slots
        // The slot layout can have another origin than the drawn ship: place it by the core area.
        const core = (m) => (m.layout.segments || []).find((g) => g.id === 'center') || { x: 0, y: 0 };
        const q = { x: p.x + (core(model).x - core(slots).x) * fit, y: p.y + (core(model).y - core(slots).y) * fit };
        this._partsView = { x: q.x, y: q.y, px: p.x, py: p.y, scale: fit, model: slots };
        const c = cv.getContext('2d');
        c.imageSmoothingEnabled = false;
        c.clearRect(0, 0, W, H);
        // Grid lines sit on the edges of the ship's voxels: same size, anchored at the ship origin.
        // One cell is one pixel of the ship as the game draws it.
        const cell = Math.max(2, Math.round(fit / unit));
        this.drawPartsWorkshop(c, W, H, p, cell, fit);
        model.previewSig = JSON.stringify([this._startOpts.segmentOffset, this._startOpts.segmentScale, this._startOpts.moduleOffsets, this._startOpts.segmentShapes, this._startOpts.weaponMounts, this._startOpts.styles, this._startOpts.wingSpread, this._startOpts.wingRotation, this._startOpts.merge]);
        const lw = (typeof game !== 'undefined' && game.internalWidth) || 240;
        const lh = (typeof game !== 'undefined' && game.internalHeight) || 300;
        this.withPartsPixels(this.partsRenderScale(lw, lh), () => this.drawPartsGhostGuns(c, gm, model, p, fit, W, H, slots, q));
        this.drawPartsCoreSlots(c, model, p, fit, cell);
        const names = { nose: 'NOSE', front: 'NOSE', core: 'CORE', center: 'CORE', aft: 'AFT', back: 'AFT', wingLeft: 'WING', wingRight: 'WING' };
        c.font = 'bold 11px monospace';
        ((model.layout && model.layout.segments) || []).forEach((s) => {
            // Frames only under the pointer; the picked area keeps just its resize corner.
            const on = s.id === this._partsHoverSeg
                || (this._partsHoverJoint != null && this.partsAreaKey(s.id) === this.partsAreaKey(this._partsHoverJoint));
            const x = p.x + s.x * fit, y = p.y + s.y * fit, w = s.width * fit, h = s.height * fit;
            if (on) {
                c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.strokeRect(x, y, w, h);
                c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(x, y, w, h);
            }
        });
        // One labelled tab per area and per link on the left edge. Links exist only across a gap.
        const entries = [];
        ((model.layout && model.layout.segments) || []).filter((g) => g.id !== 'wingRight')
            .forEach((g) => entries.push({ id: g.id, mid: p.y + (g.y + g.height / 2) * fit, x: p.x + g.x * fit }));
        this.partsJoints(slots).forEach((j) => {
            const box = [q.x + j.x * fit, q.y + j.y * fit, j.width * fit, j.height * fit];
            if (j.id === this._partsHoverJoint) { c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.strokeRect(...box); }
            entries.push({ id: j.id, mid: box[1] + box[3] / 2, x: box[0], link: true });
        });
        this.drawPartsAreaCards(c, entries);
        const open = this.partsOpenGuns();
        ((slots.layout && slots.layout.modules) || []).filter((m) => m.kind === 'weapon' && open.has(m.slotIndex)).forEach((m) => {
            const empty = !this._startOpts.parts['weapon:' + m.slotIndex];
            const grabbed = this._partsPadGrab && m.slotIndex === this._partsPadSlot;
            const on = m.slotIndex === this._partsHoverSlot || m.slotIndex === this._partsPadSlot;
            const color = grabbed ? '#ffd24a' : (on ? '#ffffff' : this.PART_KINDS.weapon.color);
            // Frame and handle snap to the ship's pixel grid (one layout voxel = `cell` px, anchored at the ship).
            const snap = (v, origin) => origin + Math.round((v - origin) / cell) * cell;
            const cols = Math.max(1, Math.round(m.width * fit / cell)), rows = Math.max(1, Math.round(m.height * fit / cell));
            const box = [snap(q.x + m.x * fit, p.x), snap(q.y + m.y * fit, p.y), cols * cell, rows * cell];
            if (on || grabbed) {
                c.strokeStyle = color; c.lineWidth = 3;
                c.setLineDash(empty ? [6, 4] : []);
                c.strokeRect(...box);
                c.setLineDash([]);
            }
            // Grab handle: whole pixels on the lower middle piece of the gun (same parity as its width = centred).
            const k = Math.min(cols, cols % 2 ? 1 : 2);
            const item = this.partsInvItems().find((it) => !it.capsule && it.id === 'weapon:' + m.slotIndex);
            const level = item ? item.level : this.partsSlotLevel('weapon:' + m.slotIndex);
            // Same proportions as the inventory tile: S 1×1, M 1 wide × 2 high, L 2×2.
            const size = k * cell, w = size * (level > 1 ? 2 : 1), h = size * (level > 0 ? 2 : 1);
            const hx = box[0] + Math.round((cols - w / cell) / 2) * cell, hy = box[1] + rows * cell - h;
            // See-through: only frame and dots, the gun stays visible underneath.
            c.strokeStyle = 'rgba(5,6,10,0.85)'; c.lineWidth = 4; c.strokeRect(hx + 1, hy + 1, w - 2, h - 2);
            c.strokeStyle = color; c.lineWidth = 2; c.strokeRect(hx + 1, hy + 1, w - 2, h - 2);
            const dot = Math.max(2, Math.round(size / 6));
            // Dots say the slot size: S one, M two on top of each other, L four.
            [[[0.5, 0.5]], [[0.5, 0.25], [0.5, 0.75]], [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]]][Math.max(0, Math.min(2, level))].forEach(([u, v]) => {
                const dx = Math.round(hx + w * u - dot / 2), dy = Math.round(hy + h * v - dot / 2);
                c.fillStyle = '#05060a'; c.fillRect(dx - 1, dy - 1, dot + 2, dot + 2);
                c.fillStyle = color; c.fillRect(dx, dy, dot, dot);
            });
        });
    },
    /** Middle of the hull pixels actually drawn inside a canvas rectangle (the sprite is rounded to its own grid). */
    partsHullMiddle(x, y, w, h) {
        const s = this._partsHull;
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        if (s) {
            for (let j = Math.max(0, Math.round((y - s.oy) / s.step)); j < Math.min(s.h, Math.round((y + h - s.oy) / s.step)); j++) {
                for (let i = Math.max(0, Math.round((x - s.ox) / s.step)); i < Math.min(s.w, Math.round((x + w - s.ox) / s.step)); i++) {
                    if (s.data[(j * s.w + i) * 4 + 3] < 200) continue;
                    x0 = Math.min(x0, i); x1 = Math.max(x1, i + 1); y0 = Math.min(y0, j); y1 = Math.max(y1, j + 1);
                }
            }
        }
        if (x1 < x0) return { x: x + w / 2, y: y + h / 2 };
        return { x: s.ox + (x0 + x1) / 2 * s.step, y: s.oy + (y0 + y1) / 2 * s.step };
    },
    /**
     * One card per area in a tidy column: a header that drags the area (icon, name, grip) and, inside the
     * same frame, its labelled tools. Links get a slim card of their own. Fills _partsLinkTabs / _partsSliders.
     */
    drawPartsAreaCards(c, entries) {
        const W = 236, PAD = 6, HEAD = 40, SLIM = 32, TOOL = 34, GAP = 14, X = 8;
        c.save();
        c.textAlign = 'left'; c.textBaseline = 'middle'; c.setLineDash([]);
        this._partsTabW = W;
        this._partsSliders = [];
        const box = (x, y, w, h, fill, line, lw) => {
            c.fillStyle = fill; c.fillRect(x, y, w, h);
            c.strokeStyle = line; c.lineWidth = lw; c.strokeRect(x + lw / 2, y + lw / 2, w - lw, h - lw);
        };
        const arrow = (x, y, dx, dy, ink) => {
            c.fillStyle = ink; c.beginPath();
            c.moveTo(x + dx * 7, y + dy * 7);
            c.lineTo(x - dy * 6, y - dx * 6); c.lineTo(x + dy * 6, y + dx * 6);
            c.closePath(); c.fill();
        };
        const icon = (axis, x, y, ink) => {                   // 24px wide, centred on x / y
            c.strokeStyle = ink; c.lineWidth = 3;
            if (axis === 'rot') {
                c.beginPath(); c.arc(x, y + 1, 7, -Math.PI * 0.35, Math.PI * 1.3); c.stroke();
                arrow(x + 3, y - 6, 1, 0, ink);
                return;
            }
            const v = axis === 'y', r = 5;
            c.beginPath(); c.moveTo(x - (v ? 0 : r), y - (v ? r : 0)); c.lineTo(x + (v ? 0 : r), y + (v ? r : 0)); c.stroke();
            arrow(x + (v ? 0 : r), y + (v ? r : 0), v ? 0 : 1, v ? 1 : 0, ink);
            arrow(x - (v ? 0 : r), y - (v ? r : 0), v ? 0 : -1, v ? -1 : 0, ink);
        };
        let top = 100;                                        // below the DONE button
        const tabs = entries.sort((u, w) => u.mid - w.mid).map((t) => {
            const hover = t.id === this._partsHoverJoint || t.id === this._partsHoverSeg, sel = t.id === this._editSel;
            const key = t.link ? 'link' : this.partsAreaKey(t.id);
            const accent = sel ? '#ffd24a' : (hover ? '#ffffff' : '#6fc3ff');
            const tools = t.link ? [] : [['x', 'WIDTH'], ['y', 'HEIGHT']].concat(key === 'wing'
                ? [['spread', 'SPREAD'], ['rot', 'ROTATE ' + (this._startOpts.wingRotation || 0) + '°']] : []);
            const head = t.link ? SLIM : HEAD, rows = Math.ceil(tools.length / 2);
            const h = head + (rows ? rows * (TOOL + PAD) : 0);
            box(X, top, W, h, '#10131f', sel || hover ? accent : '#3a4a66', sel || hover ? 3 : 2);
            c.fillStyle = accent; c.fillRect(X, top, 5, h);              // accent bar ties header and tools together
            c.save(); c.translate(X + 16, top + head / 2 - 10.5); c.scale(1.5, 1.5);
            this.drawPartsAreaIcon(c, key, 0, 0, accent);
            c.restore();
            c.font = 'bold ' + (t.link ? 13 : 15) + 'px monospace';
            c.fillStyle = '#ffffff'; c.fillText(this.partsAreaName(t.id), X + 46, top + head / 2);
            if (!t.link) {
                c.fillStyle = '#9fb4d6';                                 // grip: this header can be dragged
                for (let col = 0; col < 2; col++) for (let row = 0; row < 3; row++) c.fillRect(X + W - 22 + col * 8, top + head / 2 - 10 + row * 8, 4, 4);
            }
            const tw = (W - 5 - PAD * 3) / 2;
            tools.forEach(([axis, label], n) => {
                const tool = { id: t.id, axis, x: X + 5 + PAD + (n % 2) * (tw + PAD), y: top + head + Math.floor(n / 2) * (TOOL + PAD), width: tw, height: TOOL };
                const busy = this._partsScaling === t.id + axis, ink = busy ? '#10131f' : '#ffffff';
                box(tool.x, tool.y, tool.width, tool.height, busy ? '#ffd24a' : '#233252', busy ? '#ffd24a' : '#5a78ac', 1);
                icon(axis, tool.x + 18, tool.y + TOOL / 2, busy ? ink : '#6fe0ff');
                c.font = 'bold 11px monospace';
                c.fillStyle = ink; c.fillText(label, tool.x + 34, tool.y + TOOL / 2 + 1);
                this._partsSliders.push(tool);
            });
            if (hover || sel) { c.fillStyle = accent; c.fillRect(X + W, top + head / 2, Math.max(0, t.x - X - W), 2); }
            const tab = { id: t.id, x: X, y: top, width: W, height: head };
            top += h + GAP;
            return tab;
        });
        this._partsLinkTabs = tabs;
        c.restore();
    },

    /** The energy core shows as a bar under the ship, never as a tile on it; faint while no core is fitted. */
    drawPartsEnergyBar(c, p, open) {
        const core = open.find((it) => it.kind === 'energy');
        if (!core) return;
        const half = Math.round(p.width * 0.3), mid = Math.round(p.x + p.width / 2), h = 8;
        c.fillStyle = this._startOpts.parts[core.id] ? '#5ff0ff' : 'rgba(95,240,255,0.2)';
        c.fillRect(mid - half, Math.round(p.y + p.height + 12), half * 2, h);
    },
    /** Ability slots in the rear, centred on the ship axis. */
    drawPartsCoreSlots(c, model, p, fit, cell) {
        const GLYPH = {
            ability: ['..#..', '.###.', '#####', '.###.', '..#..']
        };
        const segs = (model.layout && model.layout.segments) || [];
        const open = this.partsInvItems().filter((it) => !it.capsule);
        this.drawPartsEnergyBar(c, p, open);
        [[['aft', 'back'], ['ability']]].forEach(([ids, kinds]) => {
            const seg = segs.find((g) => ids.indexOf(g.id) >= 0);
            const items = open.filter((it) => kinds.indexOf(it.kind) >= 0).sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
            if (!seg || !items.length) return;
            // One row of tiles, centred on the area, on the ship's pixel grid.
            const size = Math.max(2 * cell, Math.min(4, Math.max(2, Math.floor(seg.height * fit / cell))) * cell);
            const gap = cell, total = items.length * size + (items.length - 1) * gap;
            const mid = this.partsHullMiddle(p.x + seg.x * fit, p.y + seg.y * fit, seg.width * fit, seg.height * fit);
            // Same axis as the slot markers: the nose mount. The painted pixels can be half a voxel off.
            const nose = ((model.layout && model.layout.modules) || []).find((m) => m.kind === 'weapon' && !m.slotIndex);
            const axis = p.x + (nose ? nose.x + nose.width / 2 : seg.x + seg.width / 2) * fit;
            let x = Math.round(axis - total / 2);
            const y = Math.round(mid.y - size / 2);
            items.forEach((it) => {
                const color = this.PART_KINDS[it.kind].color, filled = !!this._startOpts.parts[it.id];
                c.fillStyle = 'rgba(5,6,10,0.8)'; c.fillRect(x, y, size, size);
                c.strokeStyle = color; c.lineWidth = 2; c.setLineDash(filled ? [] : [4, 3]);
                c.strokeRect(x + 1, y + 1, size - 2, size - 2); c.setLineDash([]);
                const px = Math.max(1, Math.floor(size * 0.7 / 5)), off = Math.round((size - px * 5) / 2);
                c.fillStyle = color; c.globalAlpha = filled ? 1 : 0.45;
                GLYPH[it.kind].forEach((row, r) => [...row].forEach((v, k) => { if (v === '#') c.fillRect(x + off + k * px, y + off + r * px, px, px); }));
                c.globalAlpha = 1;
                x += size + gap;
            });
        });
    },
    /** The hull solid, a gun see-through on every open weapon slot (empty ones fainter, with the start gun). */
    drawPartsGhostGuns(c, gm, model, p, fit, W, H, slots, q) {
        const bare = this.partsModel(Object.fromEntries(this.startSlotPlan().filter((s) => s.kind === 'weapon').map((s) => ['weapon:' + s.index, null])));
        bare.previewSig = model.previewSig + '|bare';
        // Both layouts are placed by their core area, in case the guns widen the full one.
        const core = (m) => (m.layout.segments || []).find((g) => g.id === 'center') || { x: 0, y: 0 };
        // Painted at the game's sprite resolution, then enlarged by whole pixels around the ship origin.
        const unit = this._partsLock ? this._partsLock.unit : this.partsShipUnit(Math.max(1, model.width || 20), Math.max(1, model.height || 16));
        const step = fit / unit;
        const ox = p.x - Math.ceil(p.x / step) * step, oy = p.y - Math.ceil(p.y / step) * step;
        const bw = Math.ceil((W - ox) / step), bh = Math.ceil((H - oy) / step);
        const full = this._partsGhost || (this._partsGhost = document.createElement('canvas'));
        full.width = bw; full.height = bh;
        const f = full.getContext('2d', { willReadFrequently: true });
        f.imageSmoothingEnabled = false;
        const show = (alpha) => {
            c.save();
            c.globalAlpha = alpha;
            c.imageSmoothingEnabled = false;
            c.drawImage(full, ox, oy, bw * step, bh * step);
            c.restore();
        };
        const prev = gm.currentPlayerModel;
        gm.currentPlayerModel = bare;
        gm.renderPlayerShip(f, {
            x: (p.x - ox) / step + (core(model).x - core(bare).x) * unit, y: (p.y - oy) / step + (core(model).y - core(bare).y) * unit,
            width: bare.width * unit, height: bare.height * unit
        }, 1);
        gm.currentPlayerModel = prev;
        if (gm.shipAssetLoader && gm.shipAssetLoader._mirrorAxis != null) {
            this.snapPartsSlots(slots, gm.shipAssetLoader._mirrorAxis, { ox, oy, step, unit, q, fit });
        }
        this._partsHull = { data: f.getImageData(0, 0, bw, bh).data, w: bw, h: bh, ox, oy, step };
        show(1);
        // Each gun is painted on its own, so it is never cut by the ship picture or a clip box.
        const loader = gm.shipAssetLoader, styles = typeof factionShipStyles !== 'undefined' ? factionShipStyles : null;
        const style = styles && styles.getFactionStyle ? styles.getFactionStyle(this.pendingFaction) : null;
        const open = this.partsOpenGuns();
        const guns = (slots.layout.modules || []).filter((m) => m.kind === 'weapon' && open.has(m.slotIndex));
        const gx = (q.x - ox) / step, gy = (q.y - oy) / step;
        // snapPartsSlots left every module on whole art pixels, so these roundings only remove float noise.
        [false, true].forEach((filled) => {
            f.clearRect(0, 0, bw, bh);
            const paint = () => guns.filter((m) => !!this._startOpts.parts['weapon:' + m.slotIndex] === filled).forEach((m) => {
                // guns use the hull's mirror column as their lattice, not one of their own
                if (loader._mirrorAxis != null && loader._shipVoxelAnchor) loader._shipVoxelAnchor = { x: loader._mirrorAxis, y: loader._shipVoxelAnchor.y };
                loader.renderShipModule(f, m, Math.round(gx + m.x * unit), Math.round(gy + m.y * unit),
                    Math.max(1, Math.round(m.width * unit)), Math.max(1, Math.round((m.height != null ? m.height : m.width) * unit)),
                    null, 0, null, style);
            });
            if (loader.withShipVoxelRaster) loader.withShipVoxelRaster(slots, gx, gy, unit, paint); else paint();
            show(filled ? 0.7 : 0.45);
        });
    },
    /**
     * Puts guns and area boxes on the painted pixel grid, mirrored about the very column the hull was
     * mirrored about: what is left of the axis lands exactly opposite what is right of it.
     */
    snapPartsSlots(slots, axis, view) {
        const { ox, oy, step, unit, q, fit } = view;
        const layout = slots.layout || {};
        const core = (layout.segments || []).find((s) => s.id === 'center');
        if (!core) return;
        const cx = core.x + core.width / 2;
        const snap = (m) => {
            const d = (m.x + m.width / 2 - cx) * unit;
            let w = Math.max(1, Math.round(m.width * unit)), left;
            if (Math.abs(d) < 0.75) {                       // on the axis: same width on both sides
                if (w % 2) w += 1;
                left = axis - w / 2;
            } else {
                const right = Math.round(axis + Math.abs(d) - w / 2);
                left = d > 0 ? right : 2 * axis - right - w;
            }
            m.x = (ox + left * step - q.x) / fit;
            m.width = w * step / fit;
            const h = m.height != null ? m.height : null;
            const top = Math.round((q.y - oy) / step + m.y * unit);
            m.y = (oy + top * step - q.y) / fit;
            if (h != null) m.height = Math.max(1, Math.round(h * unit)) * step / fit;
        };
        (layout.modules || []).forEach(snap);
        (layout.segments || []).forEach(snap);
    },
    /** Playfield units (= pixels of the game's ship sprite) per model unit. */
    partsShipUnit(mw, mh) {
        const unit = typeof PLAYER_UNIT_SCALE !== 'undefined' ? PLAYER_UNIT_SCALE : 0.5;
        const foot = (typeof PLAYER_FOOTPRINT_WIDTH !== 'undefined' ? PLAYER_FOOTPRINT_WIDTH : 18) * 1.3;
        const mul = (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getPlayerSizeMul) ? uiAppearanceManager.getPlayerSizeMul() : 1;
        return Math.min(unit, foot / mw, foot / mh) * mul;
    },

    /** 7×7 pixel icon of a hull area or link, 2 px per cell. */
    drawPartsAreaIcon(c, key, x, y, color) {
        const ICONS = {
            front: ['...#...', '..###..', '..###..', '.#####.', '.#####.', '#######', '.......'],
            center: ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'],
            back: ['#######', '#######', '.##.##.', '.##.##.', '..#.#..', '.......', '..#.#..'],
            wing: ['.......', '##...##', '###.###', '#######', '###.###', '#.....#', '.......'],
            link: ['#######', '..#.#..', '..#.#..', '..###..', '..#.#..', '..#.#..', '#######']
        };
        c.fillStyle = color;
        (ICONS[key] || ICONS.link).forEach((row, r) => Array.from(row).forEach((ch, i) => {
            if (ch === '#') c.fillRect(x + i * 2, y + r * 2, 2, 2);
        }));
    },
    /** Workshop floor seen from straight above, plus the pixel raster around the pointer. */
    drawPartsWorkshop(c, W, H, p, cell, fit) {
        this.drawPartsBackdrop(c, W, H, p, cell, fit);
        // The raster only shows around the pointer, fading out; its lines fall on the ship's voxel edges.
        const m = this._partsMouse;
        if (!m) return;
        const r = Math.max(90, cell * 10);
        const fade = c.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
        fade.addColorStop(0, 'rgba(160,210,255,0.55)'); fade.addColorStop(1, 'rgba(160,210,255,0)');
        c.fillStyle = fade;
        const first = (v, origin) => v - ((((v - origin) % cell) + cell) % cell);
        for (let x = first(m.x - r, p.x); x <= m.x + r; x += cell) c.fillRect(Math.round(x), m.y - r, 1, 2 * r);
        for (let y = first(m.y - r, p.y); y <= m.y + r; y += cell) c.fillRect(m.x - r, Math.round(y), 2 * r, 1);
    },

    /**
     * The workshop behind the grid, pixelated to the ship's own voxel size and lattice, and darkened.
     * The Flux-rendered backdrop (Backdrop Editor → WORKSHOP) wins; until one exists the floor is drawn here.
     */
    drawPartsBackdrop(c, W, H, p, cell, fit) {
        const faction = String(this.pendingFaction || 'terran').toLowerCase();
        if (!this._partsBg || this._partsBg.faction !== faction) {
            const img = new Image();
            img.src = `assets/factions/${faction}/ui/bg-workshop.png`;
            this._partsBg = { faction, img };
        }
        const img = this._partsBg.img, ready = img.complete && img.naturalWidth > 0;
        // The floor is painted once, one pixel per ship voxel at the unzoomed size; zoom and pan only place it.
        const base = Math.max(2, (this._partsRoom && this._partsRoom.base) || cell);
        const key = [faction, W, H, base, ready].join();
        if (!this._partsFull || this._partsFull.key !== key) {
            // One big room, three views wide and high; nothing is repeated.
            const full = document.createElement('canvas');
            full.width = W * 3; full.height = H * 3;
            const f = full.getContext('2d');
            if (ready) {
                const k = Math.max(full.width / img.naturalWidth, full.height / img.naturalHeight);
                f.drawImage(img, (full.width - img.naturalWidth * k) / 2, (full.height - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
            } else this.drawPartsShopFloor(f, W, H, Math.max(4, Math.round(base * 0.6)));
            this._partsFull = { key, full };
            this._partsPix = null;
        }
        // Painted pixels per floor voxel: the room then grows with the zoom exactly like the ship (3 views at any zoom).
        const d = base * cell / fit;
        if (!this._partsPix || this._partsPix.d !== d) {
            const full = this._partsFull.full;
            const low = document.createElement('canvas');
            low.width = Math.ceil(full.width / d); low.height = Math.ceil(full.height / d);
            const l = low.getContext('2d');
            l.imageSmoothingQuality = 'high';
            l.drawImage(full, 0, 0, low.width, low.height);
            l.fillStyle = 'rgba(3,5,10,0.55)'; l.fillRect(0, 0, low.width, low.height);
            this._partsPix = { d, low };
        }
        // Centred under the ship and on its voxel lattice.
        const low = this._partsPix.low;
        // The floor stands still while something on the ship is dragged.
        const at = this._partsHold && this._partsBgAt ? this._partsBgAt : (this._partsBgAt = {
            x: p.x + Math.round(p.width / 2 / cell - low.width / 2) * cell, y: p.y + Math.round(p.height / 2 / cell - low.height / 2) * cell });
        const x = at.x, y = at.y;
        c.drawImage(low, x, y, low.width * cell, low.height * cell);
    },

    /** Top-down floor plates and workshop gear along the edges, in pixel blocks of size u. */
    drawPartsShopFloor(c, W, H, u) {
        const box = (x, y, w, h, color) => { c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
        // An object seen from above: drop shadow, dark outline, body, lit top edge.
        const solid = (x, y, w, h, body, lit) => {
            box(x + u, y + u, w * u, h * u, 'rgba(0,0,0,0.45)');
            box(x, y, w * u, h * u, '#07090e');
            box(x + u / 2, y + u / 2, (w - 1) * u, (h - 1) * u, body);
            box(x + u / 2, y + u / 2, (w - 1) * u, u / 2, lit);
        };
        const disc = (x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
        // Floor plates with seams and rivets.
        const tile = u * 14;
        for (let ty = 0, j = 0; ty < H * 3; ty += tile, j++) for (let tx = 0, i = 0; tx < W * 3; tx += tile, i++) {
            box(tx, ty, tile, tile, (i + j) % 2 ? '#1a1f29' : '#1d232e');
            box(tx, ty, tile, 2, '#0b0e14'); box(tx, ty, 2, tile, '#0b0e14');
            box(tx + 2, ty + 2, tile - 2, 1, 'rgba(255,255,255,0.07)');
            [[u, u], [tile - 2 * u, u], [u, tile - 2 * u], [tile - 2 * u, tile - 2 * u]].forEach(([dx, dy]) => box(tx + dx, ty + dy, u / 2, u / 2, '#454e60'));
        }
        // Outer room: parked plates, crate stacks, drums and marked bays, each placed once.
        const hash = (n) => { const v = Math.sin((n + 1) * 91.73) * 43758.5453; return v - Math.floor(v); };
        for (let n = 0, gx = 0; gx < 3; gx++) for (let gy = 0; gy < 3; gy++) {
            if (gx === 1 && gy === 1) continue;                              // the middle view keeps its own gear
            for (let i = 0; i < 6; i++, n++) {
                const x = (gx + 0.08 + hash(n * 3) * 0.75) * W, y = (gy + 0.08 + hash(n * 3 + 1) * 0.75) * H, kind = Math.floor(hash(n * 3 + 2) * 4);
                if (kind === 0) solid(x, y, 10 + (n % 3) * 4, 8, '#3b4354', '#667089');
                else if (kind === 1) { solid(x, y, 8, 8, '#54462c', '#8a7446'); solid(x + 9 * u, y + 3 * u, 6, 6, '#4a3a28', '#7a6040'); }
                else if (kind === 2) [0, 1, 2].forEach((d) => { disc(x + d * 8 * u, y, 4 * u, '#07090e'); disc(x + d * 8 * u, y, 3.4 * u, d % 2 ? '#7a3a32' : '#2f6b4a'); disc(x + d * 8 * u, y, 1.2 * u, '#c9d2e0'); });
                else { c.strokeStyle = '#2a3242'; c.lineWidth = u; c.strokeRect(x, y, 30 * u, 22 * u); solid(x + 4 * u, y + 4 * u, 14, 3, '#556074', '#8b96ad'); }
            }
        }
        c.save();
        c.translate(W, H);                                                   // the middle view
        // Workbench on the right wall with tools lying on it.
        const bx = W - 16 * u, by = H * 0.22;
        solid(bx, by, 14, 36, '#4a3a28', '#7a6040');
        [0, 1].forEach((i) => {                                             // open-end wrenches
            const x = bx + (3 + i * 4) * u, y = by + 3 * u;
            box(x, y, u, 9 * u, '#aab4c6');
            box(x - u, y - u, u, 2 * u, '#aab4c6'); box(x + u, y - u, u, 2 * u, '#aab4c6');
            disc(x + u / 2, y + 10 * u, 1.2 * u, '#aab4c6'); disc(x + u / 2, y + 10 * u, 0.5 * u, '#4a3a28');
        });
        box(bx + 3 * u, by + 18 * u, 7 * u, 2 * u, '#8b93a7'); box(bx + 6 * u, by + 18 * u, u, 8 * u, '#b5462f');   // hammer
        solid(bx + 2 * u, by + 28 * u, 10, 6, '#b23b32', '#e0655a');        // toolbox
        box(bx + 5 * u, by + 30 * u, 4 * u, u, '#07090e');
        // Fuel drums in the top right corner.
        [[W - 6 * u, 7 * u], [W - 14 * u, 6 * u]].forEach(([x, y]) => {
            disc(x + u, y + u, 4 * u, 'rgba(0,0,0,0.45)');
            disc(x, y, 4 * u, '#07090e'); disc(x, y, 3.5 * u, '#2f6b4a'); disc(x, y, 2.4 * u, '#3d8a60'); disc(x + u, y - u, 0.8 * u, '#c9d2e0');
        });
        // Spare plates and crates along the bottom.
        solid(W - 26 * u, H - 14 * u, 10, 10, '#3b4354', '#667089');
        solid(W - 15 * u, H - 11 * u, 8, 8, '#54462c', '#8a7446');
        [0, 1, 2].forEach((i) => solid(W * 0.3 + i * 2 * u, H - 9 * u + i * u, 16, 4, '#556074', '#8b96ad'));
        // Service cables snaking in from the bench.
        [['#d0a02a', 0.38], ['#2f77c4', 0.62]].forEach(([color, at], i) => {
            c.lineCap = 'round'; c.beginPath(); c.moveTo(W - 14 * u, H * at);
            c.bezierCurveTo(W - 34 * u, H * at + (i ? 16 : -16) * u, W * 0.62, H * at - (i ? 10 : -10) * u, W * 0.55, H * at);
            c.strokeStyle = '#07090e'; c.lineWidth = u * 1.6; c.stroke();
            c.strokeStyle = color; c.lineWidth = u * 0.8; c.stroke();
        });
        c.restore();
        // Lamp light falling on the middle of the bay.
        c.save();
        c.translate(W, H);
        const light = c.createRadialGradient(W * 0.55, H * 0.45, 0, W * 0.55, H * 0.45, Math.max(W, H) * 0.7);
        light.addColorStop(0, 'rgba(190,215,255,0.10)'); light.addColorStop(1, 'rgba(0,0,0,0.45)');
        c.fillStyle = light; c.fillRect(-W, -H, W * 3, H * 3);
        c.restore();
    },

    /** Double-headed arrow = the direction a scale tool is dragged in. */
    drawPartsScaleArrows(c, axis, cx, cy, color) {
        const len = axis === 'x' ? 16 : 7;
        const at = (a, b) => axis === 'x' ? [cx + a, cy + b] : [cx + b, cy + a];
        c.fillStyle = color;
        c.beginPath();
        [[-len, 0], [-len + 6, -6], [-len + 6, -2], [len - 6, -2], [len - 6, -6], [len, 0], [len - 6, 6], [len - 6, 2], [-len + 6, 2], [-len + 6, 6]]
            .forEach(([a, b], i) => c[i ? 'lineTo' : 'moveTo'](...at(a, b)));
        c.closePath();
        c.fill();
    },
    stepPartsPreview(cv, sim, dt) {
        const model = this._partsPreviewModel;
        const gm = typeof graphicsManager !== 'undefined' ? graphicsManager : null;
        let W = cv.clientWidth, H = cv.clientHeight;
        if (!model || !gm || !gm.renderPlayerShip || W < 40 || H < 40) return;
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        const L = model.loadout || {};
        if (this._partsConfig) { this.drawPartsConfig(cv, gm, model, W, H); return; }
        // Everything below is in playfield units; the picture is the game's pixel buffer, enlarged.
        const lw = (typeof game !== 'undefined' && (game.internalWidth || game.baseWidth)) || 240;
        const lh = (typeof game !== 'undefined' && game.internalHeight) || 300;
        // Zoomed out a little beyond the playfield's width, so ship and enemy have room between them.
        const span = Math.round(lw * 1.4), view = W / span, zoom = 1, zoomK = this.partsRenderScale(lw, lh);
        W = span; H = Math.max(40, Math.round(H / view));
        const unit = typeof PLAYER_UNIT_SCALE !== 'undefined' ? PLAYER_UNIT_SCALE : 0.5;
        const foot = (typeof PLAYER_FOOTPRINT_WIDTH !== 'undefined' ? PLAYER_FOOTPRINT_WIDTH : 18) * 1.3;
        const mw = Math.max(1, model.width || 20), mh = Math.max(1, model.height || 16);
        const mul = (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getPlayerSizeMul) ? uiAppearanceManager.getPlayerSizeMul() : 1;
        const fit = Math.min(unit, foot / mw, foot / mh) * mul * zoom;
        const sig = [this.pendingFaction, zoom, JSON.stringify(L.weaponSlots), JSON.stringify(L.defenses), JSON.stringify(L.abilities), JSON.stringify(L.energy), JSON.stringify(this._startOpts.segmentOffset), JSON.stringify(this._startOpts.segmentScale), JSON.stringify(this._startOpts.segmentShapes), JSON.stringify(this._startOpts.weaponMounts), JSON.stringify(this._startOpts.styles), this._startOpts.wingSpread].join('|');
        if (sim.sig !== sig) {
            sim.sig = sig; sim.shield = model.shieldMax || 0; sim.bm = null; sim.evade = null; sim.shieldState = { broken: false, at: null }; sim.abil = null; sim.energy = model.maxEnergy || 0; sim.dry = false; sim.heat = 0;
            sim.enemies = this.partsEnemies(zoom);
            sim.ship = null;
        }
        model.previewSig = sig;
        sim.t += dt;
        const t = sim.t, frame = dt * 60;
        const ab = L.abilities || [];
        const boost = ab.indexOf('charge_drive') >= 0 && (t % 4) > 2.6 ? 1.8 : 1;
        const p = { width: Math.round(mw * fit), height: Math.round(mh * fit) };
        this.flyPartsShip(sim, p, W, H, (Number(model.speed) || 4) * zoom * boost, dt);
        const cx = p.x + p.width / 2, cy = p.y + p.height / 2;
        const rad = Math.max(p.width, p.height) * 0.65;
        this._partsView = { x: p.x * view, y: p.y * view, scale: fit * view, model };
        const type = shieldTypeFromItems((model.abilities || []).concat(model.defenseMechanisms || []));
        const powered = !(model.maxEnergy <= 0);                 // no energy core = shield offline, as in the game
        const shieldMax = powered ? model.shieldMax || 0 : 0;
        const mods = model.abilityStatMods || {};
        sim.agility = Math.pow(mods.speedMul || 1, 3);
        const dodges = (L.abilities || []).filter((a) => /^(dodge_|evasion_boost)/.test(a || ''));
        const say = (text, color, x, y) => sim.texts.push({ x: x == null ? cx + (Math.random() - 0.5) * rad : x, y: y == null ? cy - rad * 0.6 : y, text, color, age: 0 });
        sim.enemies.forEach((en) => {
            if ((en.frozenUntil || 0) > t) { en.flash = Math.max(0, en.flash - dt); return; }      // held by frost rounds
            en.x = Math.round(W / 2 + en.slot * W * 0.28 - en.width / 2 + Math.sin(t * 0.8 + en.slot * 2) * 14);
            en.y = Math.round(H * 0.14 + Math.abs(en.slot) * 24 + Math.sin(t * 1.4 + en.slot) * 5);
            en.flash = Math.max(0, en.flash - dt);
        });
        // The hangar bay's detached bullet manager, so the shots are the game's own.
        const station = typeof HomeStationUI !== 'undefined' ? HomeStationUI.prototype : null;
        const bm = station && station.getHangarPreviewBulletManager ? station.getHangarPreviewBulletManager(sim, model) : (sim.bm = sim.bm || { bullets: [], enemyBullets: [] });
        const armed = (L.weaponSlots || []).some(Boolean);
        const k = fit / unit;
        sim.energy = Math.max(0, Math.min(model.maxEnergy || 0, sim.energy + ((model.energyRegen || 0) - (model.energyIdleDraw || 0)) * dt));
        // Guns drain the cell as in a stage: sustained fire costs more. Empty, they rest until a quarter is back.
        // Without a core there is no power and nothing fires, exactly as in a stage.
        const max = model.maxEnergy || 0;
        if (max > 0) sim.dry = sim.dry ? sim.energy < max * 0.25 : sim.energy < 1;
        const online = max > 0 && !sim.dry;
        if (dt && armed && online && bm.shootWithShipWeapon) {
            const before = bm.bullets.length;
            try { bm.shootWithShipWeapon(p, Date.now(), { fireKey: 'all' }); /* shots as fast and big as in a stage */ } catch (e) { /* no shot this frame */ }
            if (bm.bullets.length > before && max > 0) {
                sim.heat = t - (sim.firedAt || -9) > 0.9 ? 0 : Math.min(25, (sim.heat || 0) + 1);
                sim.firedAt = t;
                sim.energy = Math.max(0, sim.energy - (model.shotEnergyCost || 0) * (1 + Math.min(3, sim.heat * 0.12)));
            }
        }
        const va = window.vfShipAbilities;
        if (dt && va) {
            va.update(sim.abil || (sim.abil = va.create()), L.abilities, {
                ship: p, targets: sim.enemies,
                hit(en, dmg) { en.flash = 0.12; say(String(dmg), '#ffd24a', en.x + en.width / 2, en.y); },
                freeze(en, ms) { en.frozenUntil = t + ms / 1000; }
            }, dt);
        }
        // Enemy fire.
        if (dt && (sim.next.foe || 0) <= t) {
            sim.next.foe = t + 0.7;
            const en = sim.enemies[Math.floor(Math.random() * sim.enemies.length)];
            if ((en.frozenUntil || 0) > t) sim.next.foe += 0.7;              // frozen guns fire half as often
            const x = en.x + en.width / 2, y = en.y + en.height;
            const speed = 2.2 * zoom;
            bm.enemyBullets.push({ x, y, width: 3 * zoom, height: 8 * zoom, speed, vx: (cx - x) / Math.max(1, (cy - y) / speed), type: 'laser', isPlayer: false });
        }
        sim.shield = Math.min(shieldMax, sim.shield + (model.shieldRegen || 0) * dt);
        const hull = this.partsHullTop(sim, gm, model, p);
        bm.enemyBullets = bm.enemyBullets.filter((f) => {
            f.y += f.speed * frame;
            f.x += f.vx * frame;
            const col = hull.top[Math.round(f.x + 1.5 - p.x) + hull.pad];
            const skin = col == null ? null : p.y - hull.pad + col - (sim.shield > 0 && !sim.shieldState.broken ? 2 : 0);     // the rim sits 2 px out
            if (!f.done && f.speed > 0 && skin != null && f.y + 8 >= skin && f.y < p.y + p.height) {
                f.done = true;
                const hx = f.x + 1.5, hy = skin;
                // Evasion is shown far more often than it happens, so it can be seen; the real chance is printed.
                if (model.abilityDodge > 0 && Math.random() < Math.min(0.8, 0.25 + model.abilityDodge * 1.6)) {
                    sim.dodged++;
                    this.startPartsEvade(sim, p, W, dodges[sim.dodged % Math.max(1, dodges.length)], f.x > cx ? -1 : 1);
                    return true;
                }
                sim.hits++;
                let dmg = 10;
                if (sim.shield > 0 && !sim.shieldState.broken) {
                    const res = shieldReaction(type, dmg, 1);
                    sim.rings.push({ x: hx, y: hy, color: type.color, age: 0, kind: res.reflected ? 'reflect' : 'block' });
                    if (res.reflected) { f.speed = -f.speed; f.vx = -f.vx; f.color = type.color; return true; }
                    if (res.absorbed) {                                    // the swallowed share flows into the ship
                        sim.energy = Math.min(model.maxEnergy || 0, sim.energy + res.absorbed * (type.energy || 0));
                        sim.rings.push({ x: hx, y: hy, color: type.color, age: 0, kind: 'absorb' });
                    }
                    sim.shield = Math.max(0, sim.shield - Math.max(1, res.damage));
                    return false;
                }
                dmg = Math.max(1, Math.round((dmg - (model.armor || 0) * 0.6) * (1 - (model.damageReduction || 0) / 100)));
                if (model.armor > 0) sim.plate = sim.t;
                say('-' + dmg, '#ff7a6a');
                return false;
            }
            if (f.speed < 0) {                                              // a reflected shot strikes back
                const en = sim.enemies.find((e) => f.x > e.x && f.x < e.x + e.width && f.y > e.y && f.y < e.y + e.height);
                if (en) { en.flash = 0.12; return false; }
            }
            return f.y > -30 && f.y < H + 30;
        });
        // The PLAYER SHOTS speed setting, as the stage applies it.
        const pace = frame * ((typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getShotSpeedMul) ? uiAppearanceManager.getShotSpeedMul('player') : 1);
        bm.bullets = bm.bullets.filter((b) => {
            const hit = !b.hit && sim.enemies.find((en) => b.x + b.width > en.x && b.x < en.x + en.width && b.y < en.y + en.height && b.y + b.height > en.y);
            if (hit) {
                b.hit = true; hit.flash = 0.12;
                say(String(Math.max(1, Math.round((Number(b.damage) || 10) * (model.abilityDamageMul || 1)))), '#ffd24a', b.x, hit.y);
                if (!b.pierce) return false;
            }
            if (b.type === 'wave_beam' && b.waveAmp) {
                b.wavePhase = (b.wavePhase || 0) + 0.25 * frame;
                b.x += Math.sin(b.wavePhase) * b.waveAmp * k * 0.5 * frame;
                b.y -= b.speed * pace;
            } else if (b.angle !== undefined) {
                b.x += Math.sin(b.angle) * b.speed * pace;
                b.y -= Math.cos(b.angle) * b.speed * pace;
            } else b.y -= b.speed * pace;
            return b.y + b.height > 0 && b.x > -20 && b.x < W + 20;
        });
        // Draw.
        const buf = sim.frame || (sim.frame = document.createElement('canvas'));
        const bw = Math.round(W * zoomK), bh = Math.round(H * zoomK);
        if (buf.width !== bw || buf.height !== bh) { buf.width = bw; buf.height = bh; }
        let c = buf.getContext('2d');
        c.setTransform(bw / W, 0, 0, bh / H, 0, 0);
        c.imageSmoothingEnabled = false;
        c.clearRect(0, 0, W, H);
        sim.fly = (sim.fly || 0) + dt * 30 * Math.max(1, Number(model.speed) || 3);
        this.withPartsPixels(zoomK, () => {
        const sky = this.drawPartsStage(c, sim, W, H, dt);
        for (let i = 0; !sky && i < 70; i++) {
            const depth = 1 + (i % 3);
            c.fillStyle = 'rgba(200,220,255,' + (0.15 + depth * 0.12) + ')';
            c.fillRect((i * 97.31) % W, (i * 53.77 + sim.fly * depth * 0.45) % H, depth > 2 ? 2 : 1, depth > 2 ? 3 : 1);
        }
        sim.enemies.forEach((en) => {
            c.globalAlpha = en.flash > 0 ? 0.55 : 1;
            gm.renderEnemyShip(c, en, 1);
            c.globalAlpha = 1;
        });
        const draw = (b) => {
            if (typeof renderManager !== 'undefined' && renderManager.drawBullet) renderManager.drawBullet(c, b, null);
            else { c.fillStyle = b.isPlayer ? '#7fe0ff' : '#ff5468'; c.fillRect(b.x, b.y, b.width, b.height); }
        };
        bm.bullets.forEach(draw);
        bm.enemyBullets.forEach(draw);
        const prev = gm.currentPlayerModel;
        gm.currentPlayerModel = model;
        const ev = sim.evade, age = ev ? (sim.t - ev.t) / 0.45 : 1;
        if (ev && age < 1) {
            const ghost = (x, alpha) => { c.save(); c.globalAlpha = alpha * (1 - age); gm.renderPlayerShip(c, { x, y: p.y, width: p.width, height: p.height }, 1); c.restore(); };
            if (ev.look === 'blink') ghost(ev.x, 0.8);
            if (ev.look === 'after') { ghost(ev.x, 0.6); ghost((ev.x + p.x) / 2, 0.4); }
            if (ev.look === 'mirage') { ghost(p.x - p.width * 1.1, 0.7); ghost(p.x + p.width * 1.1, 0.7); }
        }
        c.save();
        if (ev && age < 1 && ev.look === 'phase') c.globalAlpha = 0.25 + 0.15 * Math.sin(age * 30);
        if (ev && age < 1 && ev.look === 'roll') {                        // barrel roll: the hull turns edge-on and back
            const sx = Math.max(0.15, Math.abs(Math.cos(age * Math.PI * 2)));
            c.translate(cx, 0); c.scale(sx, 1); c.translate(-cx, 0);
        }
        gm.renderPlayerShip(c, p, 1);
        c.restore();
        this.drawPartsAura(c, sim, p, model, ev);
        if (va && sim.abil) va.draw(c, sim.abil);
        if (typeof renderManager !== 'undefined' && renderManager.drawShipPowerLights) {
            renderManager.drawShipPowerLights(c, p, model, {
                energy: model.maxEnergy > 0 ? sim.energy / model.maxEnergy : null,
                weapon: (m) => renderManager.gunReady(bm, m, online),
                ability: (a) => (va ? va.readiness(sim.abil, a.id) : 1)
            });
        }
        const plate = sim.plate == null ? 0 : 1 - (sim.t - sim.plate) / 0.28;
        if (plate > 0 && typeof renderManager !== 'undefined' && renderManager.drawArmorFlash) renderManager.drawArmorFlash(c, p, model, plate);
        if (bm.drawMuzzleFlashes) bm.drawMuzzleFlashes(c, p);
        const seg = ((model.layout && model.layout.segments) || []).find((s) => s.id === this._partsHoverSeg);
        if (seg) {
            c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1;
            c.strokeRect(p.x + seg.x * fit, p.y + seg.y * fit, seg.width * fit, seg.height * fit);
        }
        if (shieldMax && gm.drawShieldLife) {
            const st = sim.shieldState, k2 = sim.shield / shieldMax;
            const broken = st.broken ? k2 < 0.25 : sim.shield < 0.5;
            if (broken !== st.broken) {
                st.broken = broken; st.at = sim.t * 1000;
            }
            const flash = sim.rings.length ? 1 : 0.45;            // the rim lights up when struck
            gm.drawShieldLife(c, { x: p.x, y: p.y, width: p.width, height: p.height, shieldColor: type.color }, (0.45 + 0.55 * k2) * flash, model, st, sim.t * 1000);
        }
        // Targeting parts mark the enemy.
        if (mods.damageMul > 1.01) {
            const en = sim.enemies[0], o = 2 + Math.round(Math.sin(sim.t * 5) + 1);
            c.fillStyle = '#ff9a4a';
            [[0, 0, 1, 1], [1, 0, -1, 1], [0, 1, 1, -1], [1, 1, -1, -1]].forEach(([u, v, dx, dy]) => {
                const x = en.x + u * en.width - dx * o, y = en.y + v * en.height - dy * o;
                c.fillRect(Math.min(x, x + dx * 4), y, 4, 1);
                c.fillRect(x, Math.min(y, y + dy * 4), 1, 4);
            });
        }
        gm.currentPlayerModel = prev;
        sim.rings = sim.rings.filter((r) => {
            r.age += dt;
            if (r.age < 0.3 && typeof renderManager !== 'undefined' && renderManager.drawShieldSplash) renderManager.drawShieldSplash(c, r.x, r.y, r.color, r.age / 0.3, r.kind);
            return r.age < 0.3;
        });
        });
        // Enlarge the frame; labels are written on top at screen resolution.
        c = cv.getContext('2d');
        c.imageSmoothingEnabled = false;
        c.clearRect(0, 0, cv.width, cv.height);
        c.drawImage(buf, 0, 0, cv.width, cv.height);
        c.font = 'bold 12px monospace'; c.textAlign = 'center';
        W = cv.width; H = cv.height;
        sim.texts = sim.texts.filter((x) => {
            x.age += dt;
            c.globalAlpha = Math.max(0, 1 - x.age / 0.8); c.fillStyle = x.color; c.fillText(x.text, x.x * view, x.y * view - x.age * 26);
            c.globalAlpha = 1;
            return x.age < 0.8;
        });
        c.textAlign = 'left';
        (L.abilities || []).filter(Boolean).forEach((id, i) => {
            const e = shipLoadoutManager.getAbilityStatEffect(id) || {};
            const pct = (v) => (v > 1 ? '+' : '') + Math.round((v - 1) * 100) + '%';
            const fx = [e.damageMul ? 'DMG ' + pct(e.damageMul) : '', e.fireRateMul ? 'FIRE ' + pct(e.fireRateMul) : '',
                e.speedMul ? 'SPEED ' + pct(e.speedMul) : '', e.dodge ? 'DODGE ' + Math.round(e.dodge * 100) + '%' : ''].filter(Boolean).join(' · ');
            c.fillStyle = '#c9a8ff';
            const line = this.partName('ability', id) + (fx ? '  ' + fx : '');
            c.strokeStyle = '#05060a'; c.lineWidth = 4; c.strokeText(line, 12, 24 + i * 16);
            c.fillText(line, 12, 24 + i * 16);
        });
        c.textAlign = 'center';
        // Why nothing fires, said in the middle of the view.
        const why = !(model.maxEnergy > 0) ? ['NO ENERGY CORE', 'GUNS AND SHIELD NEED POWER · FIT A CORE']
            : (sim.dry ? ['ENERGY EMPTY', 'THE CORE IS RECHARGING'] : null);
        if (why) {
            c.strokeStyle = '#05060a'; c.lineWidth = 4;
            why.forEach((line, i) => {
                c.fillStyle = i ? '#ffd24a' : '#ff7a6a';
                c.strokeText(line, W / 2, H * 0.42 + i * 16); c.fillText(line, W / 2, H * 0.42 + i * 16);
            });
        }
        if (model.shieldMax) {
            c.fillStyle = powered ? type.color : '#ff7a6a';
            if (powered) c.fillRect(10, H - 8, (W - 20) * Math.min(1, sim.shield / model.shieldMax), 5);
            const trait = [type.reflect ? 'REFLECT ' + Math.round(type.reflect * 100) + '%' : '', type.absorb ? 'ABSORB ' + Math.round(type.absorb * 100) + '%' : ''];
            if (type.energy && type.absorb) trait.push('+ENERGY ×' + type.energy);
            trait.push('REGEN ' + Math.round(model.shieldRegen * 10) / 10 + '/s');
            const traits = trait.filter(Boolean).join(' · ');
            c.textAlign = 'right';
            c.fillText(powered ? type.id.toUpperCase() + ' SHIELD ' + Math.round(model.shieldMax) + ' · ' + traits : 'SHIELD OFFLINE · NO ENERGY CORE', W - 10, H - 16);
            c.textAlign = 'center';
        }
        if (model.abilityDodge > 0) {
            c.textAlign = 'left'; c.fillStyle = '#c9a8ff';
            c.fillText('DODGE ' + Math.round(model.abilityDodge * 100) + '%   EVADED ' + sim.dodged + ' / HIT ' + sim.hits, 10, H - 16);
        }
    }
});
