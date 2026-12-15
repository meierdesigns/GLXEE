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
        let max = gp <= 2 ? 300000 : 200000;                  // same budget as getRenderScale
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
    /** A few seconds after the last pan, zoom or drag the view drifts back: the core returns to the middle. */
    settlePartsPan(now) {
        const pan = this._partsPan;
        if (!pan) return;
        const seen = [pan.x, pan.y, this._partsZoom].join();
        if (this._partsDown || this._partsHold || seen !== this._partsPanSeen) {
            this._partsPanSeen = seen;
            this._partsTouched = now;
            return;
        }
        if (now - this._partsTouched < 3000 || (!pan.x && !pan.y)) return;
        const ease = (v) => (Math.abs(v) < 1 ? 0 : v * 0.86);
        this._partsPan = { x: ease(pan.x), y: ease(pan.y) };
        this._partsPanSeen = [this._partsPan.x, this._partsPan.y, this._partsZoom].join();
    },

    drawPartsConfig(cv, gm, model, W, H) {
        // The picture stands still: paint only when something it shows changed (twice a second regardless,
        // for art that loads late). Rebuilding the ship every frame made editing sluggish.
        this.settlePartsPan(performance.now());
        const sig = JSON.stringify([W, H, this.pendingFaction, this._startOpts, this._partsZoom, this._partsPan, this._partsHold, this._partsSettle,
            this._partsHoverSeg, this._partsHoverJoint, this._partsHoverSlot, this._partsPadSlot, this._partsPadGrab, this._editSel, this._partsScaling, this._partsHoverCard, this._partsLampRev, this._partsLampMoving, this._partsHoverEdge, this._partsHoverRot, this._partsHoverMove, this._partsHoverSize, this._partsAtMax && Date.now() - this._partsAtMax < 1200]);
        const now = performance.now();
        if (cv._vfSig === sig && now - cv._vfAt < 500 && !this._partsAnimating && !this._partsGlide) return;
        cv._vfSig = sig;
        cv._vfAt = now;
        const mw = Math.max(1, model.width || 20), mh = Math.max(1, model.height || 16);
        // The ship keeps clear of the controls: tabs on the left, RESET on top, style chips below.
        const bar = this.overlay && this.overlay.querySelector('.ps-shape-bar');
        const left = (this._partsTabW || 190) + 24, top = 48, bottom = Math.min(this.fillShare ? 40 : Infinity, (bar && bar.offsetHeight) || 20) + 24;
        const roomW = Math.max(40, W - 2 * left), roomH = Math.max(40, H - top - bottom);
        // Resolution is fixed when editing starts: making the ship wider, taller or turning its wings
        // must change its outline, never the size of its pixels.
        // A base measured for another canvas size (kept across reloads by the anatomy view) is measured again.
        const before = this._partsLock;
        const lock = this._partsLock && this._partsLock.faction === this.pendingFaction && this._partsLock.size === W + 'x' + H ? this._partsLock
            : (this._partsLock = { faction: this.pendingFaction, size: W + 'x' + H, unit: this.partsStockUnit(),
                base: Math.max(1, Math.floor(Math.min(roomW * (this.fillShare || 0.82) / mw, roomH * (this.fillShare || 0.82) / mh))) });
        const base = lock.base;
        if (before && before !== lock) { this._partsZoom = 0; this._partsPan = { x: 0, y: 0 }; }   // a zoom offset counts from its own base
        // Zoom in whole pixels per voxel; panning shifts the ship from the middle of the free room.
        const min = Math.max(2, Math.ceil(base * 0.5));
        const hold = this._partsHold || this._partsSettle;                  // a drag keeps scale and anchor
        const unit = lock.unit;
        const fit = hold ? hold.fit : Math.max(1, Math.round(Math.max(min, Math.min(base * 4, base + (this._partsZoom || 0))) / unit)) * unit;
        const pan = this._partsPan || (this._partsPan = { x: 0, y: 0 });
        // Pan freely, but never lose the ship: any end of it can be brought to the middle, no further
        // (this also pulls a lost, cached pan back).
        const parts = model.layout.segments || [];
        const extent = (a, b) => parts.length ? Math.max(...parts.map((g) => g[a] + g[b])) - Math.min(...parts.map((g) => g[a])) : 0;
        const limit = (v, span, room) => { const m = room * 0.5 + span * fit; return Math.max(-m, Math.min(m, v)); };
        pan.x = limit(pan.x, extent('x', 'width'), roomW);
        pan.y = limit(pan.y, extent('y', 'height'), roomH);
        this._partsRoom = { x: left + roomW / 2, y: top + roomH / 2, mw, mh, base };
        // The core stands in the middle of the room, over the platform (without one, the hull).
        const hull = (model.layout.segments || []).length ? model.layout.segments : [{ x: 0, y: 0, width: mw, height: mh }];
        const heart = hull.find((g) => g.id === 'center');
        const mid = (a, b) => heart ? heart[a] + heart[b] / 2 : (Math.min(...hull.map((g) => g[a])) + Math.max(...hull.map((g) => g[a] + g[b]))) / 2;
        const p = { width: mw * fit, height: mh * fit, x: Math.round(left + roomW / 2 - mid('x', 'width') * fit + pan.x), y: Math.round(top + roomH / 2 - mid('y', 'height') * fit + pan.y) };
        Object.assign(this._partsRoom, { cx: mid('x', 'width'), cy: mid('y', 'height') });      // what stands in the middle
        const anchor = hold && (model.layout.segments || []).find((g) => g.id === hold.id);
        if (anchor) {
            const x = Math.round(hold.x - (anchor.x + anchor.width / 2) * fit), y = Math.round(hold.y - (anchor.y + anchor.height / 2) * fit);
            // Released: glide back to the middle from where the drag left the ship.
            if (this._partsSettle) { this._partsGlide = { x: x - p.x, y: y - p.y, at: now }; this._partsZoom = fit - base; this._partsSettle = null; }
            else { p.x = x; p.y = y; }
        }
        const glide = this._partsHold ? (this._partsGlide = null) : this._partsGlide;
        if (glide) {
            const rest = Math.max(0, 1 - (now - glide.at) / 260), k = rest * rest;
            p.x += Math.round(glide.x * k); p.y += Math.round(glide.y * k);
            if (!rest) this._partsGlide = null;
        }
        // Whenever the ship changed, pull floating weapon slots back onto its surface.
        const shape = JSON.stringify([this.pendingFaction, this._startOpts.off, this._startOpts.parts, this._startOpts.segmentOffset, this._startOpts.segmentScale, this._startOpts.segmentShapes, this._startOpts.weaponMounts, this._startOpts.wingSpread, this._startOpts.wingRotation, this._startOpts.merge]);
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
        // The platform stands still in the room (only the player's panning moves it), whatever the ship does.
        const spot = { x: left + roomW / 2 + pan.x, y: top + roomH / 2 + pan.y };
        this.drawPartsWorkshop(c, W, H, spot, cell, fit);
        model.previewSig = JSON.stringify([this._startOpts.segmentOffset, this._startOpts.segmentScale, this._startOpts.moduleOffsets, this._startOpts.segmentShapes, this._startOpts.weaponMounts, this._startOpts.styles, this._startOpts.wingSpread, this._startOpts.wingRotation, this._startOpts.merge, this._startOpts.off]);
        const lw = (typeof game !== 'undefined' && game.internalWidth) || 240;
        const lh = (typeof game !== 'undefined' && game.internalHeight) || 300;
        this.withPartsPixels(this.partsRenderScale(lw, lh), () => this.drawPartsGhostGuns(c, gm, model, p, fit, W, H, slots, q));
        this.drawPartsCoreSlots(c, model, p, fit, cell);
        if (this._partsAtMax && Date.now() - this._partsAtMax < 1200) {
            c.save();
            c.font = 'bold 15px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillStyle = 'rgba(5,6,10,0.85)'; c.fillRect(W / 2 - 130, 34, 260, 30);
            c.fillStyle = '#ffd24a'; c.fillText('MAXIMUM SHIP SIZE', W / 2, 49);
            c.restore();
        }
        const names = { nose: 'NOSE', front: 'NOSE', core: 'CORE', center: 'CORE', aft: 'AFT', back: 'AFT', wingLeft: 'WING', wingRight: 'WING' };
        c.font = 'bold 11px monospace';
        ((model.layout && model.layout.segments) || []).forEach((s) => {
            // Frames only under the pointer; the picked area keeps just its resize corner.
            const on = s.id === this._partsHoverSeg
                || (this._partsHoverJoint != null && this.partsAreaKey(s.id) === this.partsAreaKey(this._partsHoverJoint));
            const sel = this._editSel != null && this.partsAreaKey(s.id) === this.partsAreaKey(this._editSel);
            const box = (this._partsPainted || {})[s.id];
            const x = box ? box.x : p.x + s.x * fit, y = box ? box.y : p.y + s.y * fit;
            const w = box ? box.width : s.width * fit, h = box ? box.height : s.height * fit;
            if (on || sel) {
                const color = this.partsAreaColor(s.id), lw = sel ? 6 : 4, edge = this._partsHoverEdge;
                c.save(); c.globalAlpha = on ? 0.24 : 0.12; c.fillStyle = color; c.fillRect(x, y, w, h); c.restore();
                // Four edges on their own: a wing's edge on the hull side can't be dragged and stays thin; the one
                // under the pointer lights up and shows the way it pulls.
                [['x', -1, x, y, 0, h], ['x', 1, x + w, y, 0, h], ['y', -1, x, y, w, 0], ['y', 1, x, y + h, w, 0]].forEach(([axis, side, ex, ey, ew, eh]) => {
                    const inner = axis === 'x' && ((s.id === 'wingLeft' && side > 0) || (s.id === 'wingRight' && side < 0));
                    const hot = edge && edge.id === s.id && edge.axis === axis && edge.side === side;
                    const t = hot ? lw + 4 : inner ? 1 : lw;
                    c.fillStyle = hot ? '#ffffff' : color;
                    c.fillRect(Math.round(ex - t / 2), Math.round(ey - t / 2), Math.round(ew + t), Math.round(eh + t));
                    if (hot) {
                        const mx = ex + ew / 2, my = ey + eh / 2;
                        c.fillStyle = '#05060a'; c.fillRect(mx - 20, my - 20, 40, 40);
                        this.drawPartsScaleArrows(c, axis, mx, my, '#ffffff');
                    }
                });
            }
        });
        // One labelled tab per area and per link on the left edge. Links exist only across a gap.
        const entries = [];
        ((model.layout && model.layout.segments) || []).filter((g) => g.id !== 'wingRight')
            .forEach((g) => {
                const box = (this._partsPainted || {})[g.id] || { x: p.x + g.x * fit, y: p.y + g.y * fit, width: g.width * fit, height: g.height * fit };
                entries.push({ id: g.id, mid: box.y + box.height / 2, x: box.x, x2: box.x + box.width });
            });
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        this._partsWingLinks = Object.assign({}, loader && loader.wingLinkLast);    // before thumbnails draw other ships
        const joints = this.partsJoints(slots);
        // Both wing links meeting in the middle are one bar: framed once, with no border between the halves.
        const [l, r] = joints.filter((j) => j.id === 'wingLink' && j.poly);
        const joined = l && r && l.poly[0][0] >= r.poly[0][0] - 1.5
            ? l.poly.slice(0, l.half).reverse().concat(r.poly, l.poly.slice(l.half).reverse()) : null;
        joints.forEach((j) => {
            const box = [q.x + j.x * fit, q.y + j.y * fit, j.width * fit, j.height * fit];
            const hover = j.id === this._partsHoverJoint, sel = j.id === this._editSel;
            const edge = this._partsHoverEdge, hot = edge && edge.id === j.id;
            if (hover || sel || hot) {
                // Its limits: a tinted face and a rim in the link's colour.
                const color = this.partsAreaColor(j.id), at = (pt) => [q.x + pt[0] * fit, q.y + pt[1] * fit];
                c.save();
                c.beginPath();
                const one = j.id === 'wingLink' ? joined : null, outline = one || j.poly;
                if (one && j !== l) c.rect(0, 0, 0, 0);                  // drawn with the other half
                else if (outline) outline.forEach((pt, i) => c[i ? 'lineTo' : 'moveTo'](...at(pt)));
                else c.rect(...box);
                c.closePath();
                c.globalAlpha = 0.3; c.fillStyle = color; c.fill(); c.globalAlpha = 1;
                c.strokeStyle = color; c.lineWidth = sel ? 5 : 4; c.stroke();
                const core = j.id === 'wingLink' && j.poly && !joined && (slots.layout.segments || []).find((g) => g.id === 'center');
                if (core) {                                             // dashed: it runs on under the core to its middle
                    const mid = core.x + core.width / 2;
                    c.setLineDash([9, 6]); c.lineWidth = 3;
                    [j.poly[0], j.poly[j.poly.length - 1]].forEach((pt) => {
                        c.beginPath(); c.moveTo(...at(pt)); c.lineTo(...at([mid, pt[1]])); c.stroke();
                    });
                }
                c.restore();
            }
            if (hot && edge.axis === 'x') {                             // the side that would be pulled
                const ex = edge.side < 0 ? box[0] : box[0] + box[2], my = box[1] + box[3] / 2;
                c.fillStyle = '#ffffff'; c.fillRect(Math.round(ex - 5), Math.round(box[1]), 10, Math.round(box[3]));
                c.fillStyle = '#05060a'; c.fillRect(ex - 20, my - 20, 40, 40);
                this.drawPartsScaleArrows(c, 'x', ex, my, '#ffffff');
            }
            if (j.id === 'wingLink') {                                  // one card for both sides, beside the wings
                if (hot) {
                    const flat = edge.side < 0 ? j.y : j.y + j.height;
                    const line = !j.poly ? [[j.x, flat], [j.x + j.width, flat]]
                        : edge.side < 0 ? j.poly.slice(0, j.half) : j.poly.slice(j.half);
                    const mid = line[Math.floor(line.length / 2)], mx = q.x + mid[0] * fit, ey = q.y + mid[1] * fit;
                    c.strokeStyle = '#ffffff'; c.lineWidth = 8;
                    c.beginPath(); line.forEach((pt, i) => c[i ? 'lineTo' : 'moveTo'](q.x + pt[0] * fit, q.y + pt[1] * fit)); c.stroke();
                    c.fillStyle = '#05060a'; c.fillRect(mx - 20, ey - 20, 40, 40);
                    this.drawPartsScaleArrows(c, 'y', mx, ey, '#ffffff');
                }
                if (!entries.some((q) => q.id === j.id)) entries.push({ id: j.id, mid: box[1] + box[3] / 2, x: box[0], x2: box[0] + box[2] });
                return;
            }
            entries.push({ id: j.id, mid: box[1] + box[3] / 2, x: box[0], x2: box[0] + box[2], link: true });
        });
        // The active area's frame lies over all other frames and lines.
        const active = (model.layout.segments || []).filter((s) => this._editSel != null && this.partsAreaKey(s.id) === this.partsAreaKey(this._editSel));
        active.forEach((s) => {
            const b = (this._partsPainted || {})[s.id];
            if (!b) return;
            c.strokeStyle = this.partsAreaColor(s.id); c.lineWidth = 6; c.strokeRect(b.x, b.y, b.width, b.height);
        });
        this.drawPartsAreaCards(c, entries);
        this.drawPartsRotHandles(c);
        const open = this.partsOpenGuns();
        let inv = null;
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
            // Grab handle on the middle of the gun: big enough to hit at any zoom, the slot size written in it.
            const item = (inv || (inv = this.partsInvItems())).find((it) => !it.capsule && it.id === 'weapon:' + m.slotIndex);
            const level = item ? item.level : this.partsSlotLevel('weapon:' + m.slotIndex);
            const mx = Math.round(box[0] + box[2] / 2), my = Math.round(box[1] + box[3] / 2);
            this.drawPartsGunSocket(c, mx, my, level, color, on || grabbed, empty);
            // Slot number: a mirrored mount is ONE slot with two halves, both carry the same number.
            c.save();
            c.font = 'bold 13px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.lineWidth = 3; c.strokeStyle = '#05060a'; c.fillStyle = '#ffffff';
            c.strokeText(String(m.slotIndex + 1), mx, my - 24); c.fillText(String(m.slotIndex + 1), mx, my - 24);
            c.restore();
        });
    },
    /**
     * A weapon slot as a mount socket in pixel steps: bevelled octagon plate, one barrel per size (S 1, M 2, L 3),
     * an empty one shows the barrels as hollow outlines. `hot` = under the pointer or grabbed.
     */
    drawPartsGunSocket(c, mx, my, level, color, hot, empty) {
        const u = hot ? 4 : 3;                                           // canvas px per drawing pixel
        const oct = (half, cut, fill) => {                               // half width / chamfer in drawing pixels
            c.fillStyle = fill;
            for (let y = -half; y < half; y++) {
                const inset = Math.max(0, cut - Math.min(y + half, half - 1 - y));
                c.fillRect(mx + (inset - half) * u, my + y * u, (half - inset) * 2 * u, u);
            }
        };
        c.save();
        oct(6, 3, '#05060a');                                            // edge against the hull
        oct(5, 2, color);                                                // rim
        oct(4, 2, hot ? '#2a3146' : '#161a27');                          // recessed plate
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(mx - 3 * u, my - 5 * u, 6 * u, u);      // light on the upper rim
        const count = Math.max(1, Math.min(3, level + 1));
        for (let n = 0; n < count; n++) {
            const x = mx + Math.round((n - (count - 1) / 2) * 2.5 * u) - u;
            c.fillStyle = empty ? color : '#dfe6f5'; c.fillRect(x, my - 3 * u, 2 * u, 6 * u);       // barrel
            if (empty) { c.fillStyle = hot ? '#2a3146' : '#161a27'; c.fillRect(x + u / 2, my - 3 * u + u / 2, u, 5 * u); }
            else {
                c.fillStyle = '#7d879b'; c.fillRect(x + u, my - 3 * u, u, 6 * u);                   // shaded side
                c.fillStyle = color; c.fillRect(x, my + u, 2 * u, 2 * u);                           // breech
            }
        }
        c.restore();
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
    /** One colour per area for everything that belongs to it: frame on the ship, leader, card and grip. */
    partsAreaColor(id) {
        return { front: '#ff5c6c', center: '#4fa8ff', wing: '#5ee07a', back: '#c07bff', wingLink: '#ffb454', spineFront: '#ff9ad5', spineBack: '#4fe0d0' }[this.partsAreaKey(id)] || '#9fb4d6';
    },
    /**
     * One card per area in a tidy column: a header that drags the area (icon, name, grip) and, inside the
     * same frame, its labelled tools. Links get a slim card of their own. Fills _partsLinkTabs / _partsSliders.
     */
    drawPartsAreaCards(c, entries) {
        const W = 236, PAD = 6, HEAD = 40, TOOL = 46, GAP = 14, EDGE = 8, STEP = 28;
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
            if (axis === 'spread') {                                // away from the middle line, both ways
                c.beginPath(); c.moveTo(x, y - 9); c.lineTo(x, y + 9); c.stroke();
                [-1, 1].forEach((d) => {
                    c.beginPath(); c.moveTo(x + d * 4, y); c.lineTo(x + d * 8, y); c.stroke();
                    arrow(x + d * 8, y, d, 0, ink);
                });
                return;
            }
            const v = axis === 'y', r = 5;
            c.beginPath(); c.moveTo(x - (v ? 0 : r), y - (v ? r : 0)); c.lineTo(x + (v ? 0 : r), y + (v ? r : 0)); c.stroke();
            arrow(x + (v ? 0 : r), y + (v ? r : 0), v ? 0 : 1, v ? 1 : 0, ink);
            arrow(x - (v ? 0 : r), y - (v ? r : 0), v ? 0 : -1, v ? -1 : 0, ink);
        };
        const min = this._partsCardsTop || 100;                // below the DONE button
        // Cards show their header alone; an active area (selected, hovered or being resized) drops its tools down.
        const same = (t, id) => id != null && (t.link ? id === t.id : !/^spine/.test(id) && this.partsAreaKey(id) === this.partsAreaKey(t.id));
        const active = (t) => same(t, this._editSel) || same(t, this._partsHoverSeg) || t.id === this._partsHoverCard || (!!this._partsScaling && this._partsScaling.indexOf(t.id) === 0
            && /^(move|x|y|at|spread|rot)$/.test(this._partsScaling.slice(t.id.length)));
        const toolsOf = (t) => (t.id === 'wingLink' ? [['y', 'THICKNESS'], ['at', 'POSITION']] : t.link ? [['x', 'THICKNESS']] : [['move', 'MOVE'], ['x', 'WIDTH'], ['y', 'HEIGHT']]).concat(this.partsAreaKey(t.id) === 'wing'
            ? [['spread', 'SPREAD'], ['rot', 'ROTATE']] : []);
        // The spine is always listed NOSE, CORE, AFT with its links in between.
        const rank = (t) => ['front', 'spineFront', 'center', 'spineBack', 'back'].indexOf(t.id);
        const anim = this._partsCardAnim || (this._partsCardAnim = new Map()), now = performance.now();
        this._partsAnimating = false;
        // Each header sits level with its area. Positions never depend on what is open, so nothing gets pushed.
        const cards = entries.sort((u, w) => (rank(u) < 0 || rank(w) < 0 ? u.mid - w.mid : rank(u) - rank(w))).map((t) => {
            const all = toolsOf(t), full = HEAD + all.length * (TOOL + PAD), open = active(t);
            // Opens and closes in 220 ms, eased in and out; the loop redraws every frame anyway.
            const was = anim.get(t.id) || { v: 0, at: now };
            const v = Math.max(0, Math.min(1, was.v + (open ? 1 : -1) * Math.min(34, now - was.at) / 220));
            if (v !== (open ? 1 : 0)) this._partsAnimating = true;      // keeps the frames coming
            anim.set(t.id, { v, at: now });
            const ease = v * v * (3 - 2 * v), h = Math.round(HEAD + (full - HEAD) * ease);
            return { t, tools: h > HEAD ? all : [], head: HEAD, full, h, ease, y: Math.round(t.mid - HEAD / 2) };
        });
        // WINGS stand left of the ship, the spine right of it. Between two spine areas there is always room
        // for a link card, so one appearing or vanishing moves nothing.
        const wing = (card) => !card.t.link && /^wing/.test(this.partsAreaKey(card.t.id));
        const spine = cards.filter((card) => !wing(card));
        [[cards.filter(wing), min, GAP], [spine.filter((card) => !card.t.link), 48, HEAD + 2 * GAP]].forEach(([column, ceil, gap]) => {   // 48: below RESET
            column.forEach((card, i) => { card.y = Math.max(card.y, i ? column[i - 1].y + HEAD + gap : ceil); });
            for (let i = column.length - 1, floor = c.canvas.height - EDGE; i >= 0; i--) {
                column[i].y = Math.min(column[i].y, floor - column[i].full);         // its tools fit below
                floor = column[i].y - gap + column[i].full - HEAD;
            }
        });
        spine.forEach((card, i) => {
            const above = spine[i - 1], below = spine[i + 1];
            if (card.t.link && above && below) card.y = Math.round((above.y + below.y) / 2);
        });
        this._partsOpenCards = [];          // bottom to top
        // Open cards lie over closed ones, the selected one over all.
        const level = (card) => (same(card.t, this._editSel) ? 2 : card.tools.length ? 1 : 0);
        const tabs = cards.slice().sort((u, w) => level(u) - level(w)).map(({ t, tools, head, h, full, ease, y: top }) => {
            const right = t.link || !/^wing/.test(this.partsAreaKey(t.id));
            // Cards stay off the ship where the canvas leaves room: right of its right side, left of its left side.
            // The wing link's card stands just outside the wings, a short way from its link.
            const hull = Object.values(this._partsPainted || {});
            const from = hull.length ? Math.min(...hull.map((b) => b.x)) : t.x, to = hull.length ? Math.max(...hull.map((b) => b.x + b.width)) : t.x2;
            const rest = c.canvas.width - W - EDGE - (t.link ? 0 : STEP);
            const X = t.id === 'wingLink' ? Math.max(EDGE, Math.round(from - W - 44))
                : !right ? EDGE : Math.min(c.canvas.width - W - EDGE, Math.max(rest, Math.round(to + 24)));
            const sel = tools.length > 0;
            const hover = t.id === this._partsHoverJoint || t.id === this._partsHoverSeg;
            if (sel) this._partsOpenCards.push({ id: t.id, x: X, y: top, width: W, height: h });
            const key = t.link || t.id === 'wingLink' ? 'link' : this.partsAreaKey(t.id);
            const accent = this.partsAreaColor(t.id);
            box(X, top, W, h, '#10131f', accent, sel || hover ? 4 : 2);
            c.fillStyle = accent; c.fillRect(X, top, 5, h);              // accent bar ties header and tools together
            c.save(); c.translate(X + 16, top + head / 2 - 10.5); c.scale(1.5, 1.5);
            this.drawPartsAreaIcon(c, key, 0, 0, accent);
            c.restore();
            c.font = 'bold ' + (t.link ? 13 : 15) + 'px monospace';
            c.fillStyle = '#ffffff'; c.fillText(this.partsAreaName(t.id), X + 46, top + head / 2);
            const tw = W - 5 - PAD * 2;                                   // one tool per row
            // The rows ride on the card's lower edge: they slide out from under the header with it and fade in.
            c.save(); c.beginPath(); c.rect(X, top + head, W, Math.max(0, h - head)); c.clip();
            c.globalAlpha = ease;
            tools.forEach(([axis, label], n) => {
                const tool = { id: t.id, axis, x: X + 5 + PAD, y: top + head + n * (TOOL + PAD) + (h - full), width: tw, height: TOOL };
                const pulled = this._partsHoverEdge;                    // the tool a hovered edge stands for
                const at = (id) => id != null && same(t, id);
                // grabbing a wing moves and spreads it; the corner handle sizes both ways; the round knob turns
                const moves = ((axis === 'move' || axis === 'at' || axis === 'spread') && at(this._partsHoverMove))
                    || ((axis === 'x' || axis === 'y') && at(this._partsHoverSize)) || (axis === 'rot' && at(this._partsHoverRot));
                const busy = moves || this._partsScaling === t.id + axis || (!!pulled && pulled.axis === axis && same(t, pulled.id)), ink = busy ? '#10131f' : '#ffffff', mark = busy ? ink : accent;
                box(tool.x, tool.y, tool.width, tool.height, busy ? accent : '#1c2233', accent, 1);
                // Icon only; ROTATE also says where it stands (0 … 359°).
                const turn = axis === 'rot' ? ((Math.round(this._startOpts.wingRotation || 0) % 360) + 360) % 360 + '°' : '';
                c.save(); c.translate(tool.x + tool.width / 2 - (turn ? 24 : 0), tool.y + TOOL / 2); c.scale(1.6, 1.6);
                if (axis === 'move') {                                  // body parts move fore / aft, wings freely
                    icon('y', 0, 0, mark);
                    if (this.partsAreaKey(t.id) === 'wing') icon('x', 0, 0, mark);
                } else icon(axis === 'at' ? 'y' : axis, 0, 0, mark);
                c.restore();
                if (turn) { c.font = 'bold 15px monospace'; c.fillStyle = ink; c.fillText(turn, tool.x + tool.width / 2, tool.y + TOOL / 2 + 1); }
                if (ease === 1) this._partsSliders.push(tool);                   // clickable once it stands
            });
            c.restore();
            if (hover || sel) {                                       // leader to the area, bent if the card had to move
                const level = top + head / 2;
                const from = right ? X : X + W, bend = from + (right ? -12 : 12), to = right ? t.x2 : t.x;
                const bar = (u, v, y) => c.fillRect(Math.min(u, v), y, Math.abs(v - u), 2);
                c.fillStyle = accent;
                bar(from, bend, level);
                c.fillRect(bend, Math.min(level, t.mid), 2, Math.abs(t.mid - level) + 2);
                if (right ? bend > to : to > bend) bar(bend, to, t.mid);
            }
            const tab = { id: t.id, x: X, y: top, width: W, height: head };
            return tab;
        });
        this._partsLinkTabs = tabs;
        c.restore();
    },

    /** A turn handle outside each wing while the wings are hovered, picked or being turned. */
    drawPartsRotHandles(c) {
        const wing = (id) => id != null && this.partsAreaKey(id) === 'wing';
        const on = this._partsConfig && (wing(this._partsHoverSeg) || wing(this._editSel) || wing(this._partsHoverCard) || /^wing(Left|Right)rot$/.test(this._partsScaling || ''));
        this._partsRotHandles = !on ? [] : ['wingLeft', 'wingRight'].filter((id) => (this._partsPainted || {})[id]).map((id) => {
            const b = this._partsPainted[id], side = id === 'wingLeft' ? -1 : 1, r = 18;
            const edge = side < 0 ? b.x : b.x + b.width;
            return { id, side, r, x: Math.max(r + 2, Math.min(c.canvas.width - r - 2, edge + side * r)), y: b.y + b.height / 2 };
        });
        const color = this.partsAreaColor('wingLeft');
        this._partsRotHandles.forEach((h) => {
            const hot = this._partsHoverRot === h.id || this._partsScaling === h.id + 'rot';
            c.save();
            c.fillStyle = hot ? color : '#10131f'; c.strokeStyle = color; c.lineWidth = 3;
            c.beginPath(); c.arc(h.x, h.y, h.r - 2, 0, Math.PI * 2); c.fill(); c.stroke();
            const ink = hot ? '#10131f' : '#ffffff', R = 8, end = Math.PI * 1.75;
            c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = 3;
            c.beginPath(); c.arc(h.x, h.y, R, Math.PI * 0.35, end); c.stroke();
            const ax = h.x + Math.cos(end) * R, ay = h.y + Math.sin(end) * R;     // arrow head along the circle
            c.translate(ax, ay); c.rotate(end + Math.PI / 2);
            c.beginPath(); c.moveTo(6, 0); c.lineTo(-2, -5); c.lineTo(-2, 5); c.closePath(); c.fill();
            c.restore();
        });
    },

    /** The energy core shows as a bar under the ship, never as a tile on it; faint while no core is fitted. */
    drawPartsEnergyBar(c, p, open) {
        const core = open.find((it) => it.kind === 'energy');
        if (!core) return;
        const half = Math.round(p.width * 0.3), mid = Math.round(this._partsAxisX != null ? this._partsAxisX : p.x + p.width / 2), h = 8;
        c.fillStyle = this._startOpts.parts[core.id] ? '#5ff0ff' : 'rgba(95,240,255,0.2)';
        c.fillRect(mid - half, Math.round(p.y + p.height + 12), half * 2, h);
    },
    /** Ability slots in the rear, centred on the ship axis. */
    drawPartsCoreSlots(c, model, p, fit, cell) {
        if (this._partsConfig) return;          // the editor shows the bare ship; the energy bar belongs to the game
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
            const axis = this._partsAxisX != null ? this._partsAxisX : p.x + (seg.x + seg.width / 2) * fit;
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
        // The buffer holds the whole ship, also what is panned out of sight, plus the reach of its shadow:
        // cut at the canvas edge, the shadow came apart into fragments.
        const cast = 140 * ((this._partsFloorMap && this._partsFloorMap.k) || 1);
        const x0 = Math.min(0, p.x - p.width / 2) - cast, y0 = Math.min(0, p.y - p.height / 2) - cast;
        const x1 = Math.max(W, p.x + p.width * 1.5) + cast, y1 = Math.max(H, p.y + p.height * 1.5) + cast;
        const ox = p.x - Math.ceil((p.x - x0) / step) * step, oy = p.y - Math.ceil((p.y - y0) / step) * step;
        const bw = Math.ceil((x1 - ox) / step), bh = Math.ceil((y1 - oy) / step);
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
        const at = {
            x: (p.x - ox) / step + (core(model).x - core(bare).x) * unit, y: (p.y - oy) / step + (core(model).y - core(bare).y) * unit,
            width: bare.width * unit, height: bare.height * unit
        };
        gm.renderPlayerShip(f, at, 1);
        gm.currentPlayerModel = prev;
        const axis = this.partsMirrorAxis(bare, at.x, unit);
        this._partsAxisX = axis != null ? ox + axis * step : null;          // ship axis in canvas px
        if (axis != null) this.snapPartsSlots(slots, axis, { ox, oy, step, unit, q, fit });
        this._partsPainted = this.partsPaintedBoxes(gm.shipAssetLoader, bare, { x: Math.round(at.x), y: Math.round(at.y) }, unit, bw, bh, { ox, oy, step });
        this._partsHull = { data: f.getImageData(0, 0, bw, bh).data, w: bw, h: bh, ox, oy, step };
        this.drawPartsShipShadow(c, full, ox, oy, bw * step, bh * step);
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
                if (axis != null && loader._shipVoxelAnchor) loader._shipVoxelAnchor = { x: axis, y: loader._shipVoxelAnchor.y };
                loader.renderShipModule(f, m, Math.round(gx + m.x * unit), Math.round(gy + m.y * unit),
                    Math.max(1, Math.round(m.width * unit)), Math.max(1, Math.round((m.height != null ? m.height : m.width) * unit)),
                    null, 0, null, style);
            });
            if (loader.withShipVoxelRaster) loader.withShipVoxelRaster(slots, gx, gy, unit, paint); else paint();
            show(filled ? 0.7 : 0.45);
        });
    },
    /** Canvas box around the pixels each area really paints (its layout box can be far larger than its art). */
    partsPaintedBoxes(loader, model, at, unit, bw, bh, view) {
        const out = {};
        if (!loader || !loader.withShipVoxelRaster || !loader.renderProceduralWing) return out;
        const cv = this._partsBoxCv || (this._partsBoxCv = document.createElement('canvas'));
        cv.width = bw; cv.height = bh;
        const c = cv.getContext('2d', { willReadFrequently: true });
        c.imageSmoothingEnabled = false;
        const L = model.layout.loadout || {};
        const style = loader.resolvePlayerFactionStyle(model), seed = loader.resolveHullShapeSeed(model);
        (model.layout.segments || []).forEach((seg) => {
            const sx = at.x + seg.x * unit, sy = at.y + seg.y * unit;
            const sw = Math.max(1, seg.width * unit), sh = Math.max(1, seg.height * unit);
            const variant = loader.resolveSegmentVariantOverride(model, seg.id);
            c.clearRect(0, 0, bw, bh);
            loader.withShipVoxelRaster(model, at.x, at.y, unit, () => {
                c.save();
                if (seg.id === 'wingLeft' || seg.id === 'wingRight') {
                    loader.renderProceduralWing(c, seg, sx, sy, sw, sh, null, 0, style, seed, variant, null,
                        L.wingRotation, L.voxelScale, unit, loader.wingStretch(L));
                } else loader.renderProceduralBodyBand(c, seg, sx, sy, sw, sh, null, 0, style, seed, variant, L.voxelScale, unit);
                c.restore();
            });
            const data = c.getImageData(0, 0, bw, bh).data;
            let x0 = bw, x1 = -1, y0 = bh, y1 = -1;
            for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
                if (data[(y * bw + x) * 4 + 3] <= 200) continue;
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                y1 = y;
            }
            if (x1 >= x0) out[seg.id] = { x: view.ox + x0 * view.step, y: view.oy + y0 * view.step, width: (x1 + 1 - x0) * view.step, height: (y1 + 1 - y0) * view.step };
        });
        return out;
    },
    /**
     * Canvas column the hull drawn at `x` is mirrored about: between the wings, else the middle of the core.
     * Computed here because the game bakes the hull into a cached buffer, so its own axis is buffer-local or stale.
     */
    partsMirrorAxis(model, x, unit) {
        const segs = (model.layout && model.layout.segments) || [];
        const by = (id) => segs.find((s) => s.id === id);
        const wl = by('wingLeft'), wr = by('wingRight'), cs = by('center');
        if (!(wl && wr) && !cs) return null;
        const mid = wl && wr ? (wl.x + wr.x + wr.width) / 2 : cs.x + cs.width / 2;
        return Math.round(x) + Math.round(mid * unit);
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
    /**
     * The editor's art resolution: that of the ship at stock size. The game fits every ship into one footprint,
     * so taking the resized ship here would make its pixels coarser the larger its parts are.
     */
    partsStockUnit() {
        const o = this._startOpts, keep = [o.segmentScale, o.segmentOffset, o.wingSpread, o.wingRotation];
        o.segmentScale = {}; o.segmentOffset = {}; o.wingSpread = undefined; o.wingRotation = undefined;
        const stock = this.partsModel();
        [o.segmentScale, o.segmentOffset, o.wingSpread, o.wingRotation] = keep;
        return this.partsShipUnit(Math.max(1, stock.width || 20), Math.max(1, stock.height || 16)) * (this.artDetail || 1);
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
    /** Workshop floor seen from straight above. */
    drawPartsWorkshop(c, W, H, p, cell, fit) {
        this.drawPartsBackdrop(c, W, H, p, cell, fit);
    },

    /**
     * The workshop behind the grid, pixelated to the ship's own voxel size and lattice, and darkened.
     * The Flux-rendered backdrop (Backdrop Editor → WORKSHOP) wins; until one exists the floor is drawn here.
     */
    drawPartsBackdrop(c, W, H, p, cell, fit) {
        this.ensurePartsSpace(c.canvas);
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
            }
            this._partsFull = { key, full };
            this._partsPix = null;
        }
        // Lit once per room, at a capped resolution, and only scaled for zoom and pan: baking it anew at every
        // zoom step (a few hundred ms at fine voxel sizes) made zooming stutter.
        const d = Math.max(1, base / ((this._partsLock && this._partsLock.unit) || 1));
        const size = d * fit / base;                                             // canvas px per floor voxel
        // A lamp being moved is switched off: the room is lit by the other one until it is set down.
        const off = this.partsLampOff();
        const lit = off == null ? JSON.stringify(this.partsLampSpots()) : 'off' + off + JSON.stringify(this.partsLampSpots().filter((_, n) => n !== off));
        if (!this._partsPix || this._partsPix.d !== d || this._partsPix.lit !== lit) {
            const full = this._partsFull.full;
            const low = document.createElement('canvas');
            low.width = Math.ceil(full.width / d); low.height = Math.ceil(full.height / d);
            const l = low.getContext('2d');
            l.imageSmoothingQuality = 'high';
            l.drawImage(full, 0, 0, low.width, low.height);
            const deck = document.createElement('canvas');
            deck.width = low.width; deck.height = low.height;
            this.drawPartsPlatform(deck.getContext('2d'), W / d, H / d);
            this.lightPartsFloor(l, W / d, H / d, deck, !ready);
            this._partsPix = { d, low, lit };
        }
        // Centred on the room's middle (`p`), never on the ship.
        const low = this._partsPix.low;
        const x = Math.round(p.x - low.width * size / 2), y = Math.round(p.y - low.height * size / 2);
        this._partsFloorMap = { x, y, k: size / d, cell: size };
        const room = this._partsRoomLayer || (this._partsRoomLayer = document.createElement('canvas'));
        const roomKey = [this._partsFull.key, d, x, y, size, W, H, this._partsLampRev].join();
        if (room.vfKey !== roomKey || room.vfLow !== low) {
            room.vfKey = roomKey; room.vfLow = low;
            room.width = W; room.height = H;
            const r = room.getContext('2d');
            r.imageSmoothingEnabled = false;
            r.drawImage(low, x, y, low.width * size, low.height * size);
            this.drawPartsFloodlights(r, W, H);
        }
        c.drawImage(room, 0, 0);
    },

    /**
     * Drifting space behind the editor: nebula and two star depths as tiling layers the browser moves itself
     * (CSS transform), so the editor canvas, transparent there, is not repainted for it.
     */
    ensurePartsSpace(cv) {
        if (!cv.parentNode || cv.previousElementSibling && cv.previousElementSibling.className === 'ps-space') return;
        const hash = (n) => { const v = Math.sin((n + 1) * 91.73) * 43758.5453; return v - Math.floor(v); };
        const tile = (paint) => {
            const t = document.createElement('canvas');
            t.width = t.height = 512;
            paint(t.getContext('2d'));
            return t.toDataURL();
        };
        const stars = (seed, count, size, dim) => tile((c) => {
            for (let n = 0; n < count; n++) {
                const x = Math.floor(hash(seed + n * 3) * 508), y = Math.floor(hash(seed + n * 3 + 1) * 508), b = hash(seed + n * 3 + 2);
                c.fillStyle = `rgba(${b > 0.9 ? '255,224,190' : '200,220,255'},${(0.25 + b * 0.75) * dim})`;
                c.fillRect(x, y, size, size);
            }
        });
        const nebula = tile((c) => {
            for (let n = 0; n < 9; n++) {
                const x = hash(n * 5) * 512, y = hash(n * 5 + 1) * 512, r = 70 + hash(n * 5 + 2) * 130;
                for (let ox = -512; ox <= 512; ox += 512) for (let oy = -512; oy <= 512; oy += 512) {      // wraps seamlessly
                    const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
                    g.addColorStop(0, ['rgba(60,80,170,0.20)', 'rgba(120,60,140,0.16)', 'rgba(40,120,140,0.14)'][n % 3]); g.addColorStop(1, 'rgba(0,0,0,0)');
                    c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r);
                }
            }
        });
        const space = document.createElement('div');
        space.className = 'ps-space';
        [[nebula, 0], [stars(1, 150, 1, 0.7), 110], [stars(900, 55, 2, 1), 55]].forEach(([url, seconds]) => {
            const layer = document.createElement('i');
            layer.style.backgroundImage = `url(${url})`;
            layer.vfSpeed = seconds ? 512 / seconds : 0;               // px per second
            space.appendChild(layer);
        });
        if (getComputedStyle(cv).position === 'static') cv.style.position = 'relative';      // paints above the layers
        cv.parentNode.insertBefore(space, cv);
        // Moved a few times a second by a timer: a running CSS animation makes the browser recomposite every frame.
        if (document.documentElement.hasAttribute('data-vf-performance')) return;
        const since = performance.now();
        const timer = setInterval(() => {
            if (!space.isConnected) { clearInterval(timer); return; }
            const t = (performance.now() - since) / 1000;
            Array.from(space.children).forEach((l) => { if (l.vfSpeed) l.style.transform = `translate3d(0, ${Math.round(t * l.vfSpeed) % 512}px, 0)`; });
        }, 200);
    },

    /** The two floodlights: fixed spots in the room (they pan and zoom with the floor), given in canvas px. */
    /** Where the lamps sit, as fractions of one view: just outside the platform (which spans 0.29 – 0.71). */
    partsLampSpots() {
        if (!this._partsLampPos) {
            let saved = null;
            try { saved = JSON.parse(localStorage.getItem('vfPartsLamps')); } catch (e) { /* defaults */ }
            const ok = Array.isArray(saved) && saved.length === 2 && saved.every((v) => Array.isArray(v) && v.every(Number.isFinite));
            this._partsLampPos = (ok ? saved : [[0.24, 0.2], [0.76, 0.2]]).map(([fx, fy]) => this.partsLampOrbit(fx, fy));
        }
        return this._partsLampPos.map(([fx, fy], n) => [fx, fy, n ? '190,220,255' : '255,226,180']);
    },
    /** The lamps only circle the platform: the point of that ring towards (fx, fy). */
    partsLampOrbit(fx, fy, turn = 0) {
        // Only on the shadows' pixel angles, so lamp and shadow always line up. `turn` = steps along that ring.
        const room = this._partsRoomLayer, W = (room && room.width) || 1418, H = (room && room.height) || 929;
        const spots = [];
        this.partsSlopes().forEach(([u, v]) => [[u, v], [-u, v], [u, -v], [-u, -v]].forEach(([x, y]) => {
            const a = Math.atan2(y / (0.4 * H), x / (0.28 * W));             // ring point lying in that direction
            if (!spots.some((q) => Math.abs(q - a) < 1e-6 || Math.abs(Math.abs(q - a) - 2 * Math.PI) < 1e-6)) spots.push(a);
        }));
        spots.sort((u, v) => u - v);
        const want = Math.atan2((fy - 0.42) / 0.4, (fx - 0.5) / 0.28);
        const off = (a) => Math.abs(Math.atan2(Math.sin(a - want), Math.cos(a - want)));
        const at = spots.reduce((best, a, n) => (off(a) < off(spots[best]) ? n : best), 0);
        const a = spots[(at + turn + spots.length) % spots.length];
        return [0.5 + 0.28 * Math.cos(a), 0.42 + 0.4 * Math.sin(a)];
    },
    partsSlopes() { return [[1, 0], [6, 1], [4, 1], [3, 1], [2, 1], [3, 2], [4, 3], [1, 1], [3, 4], [2, 3], [1, 2], [1, 3], [1, 4], [1, 6], [0, 1]]; },
    /** Puts lamp `n` at (fx, fy) of the view; `done` stores it and lights the floor anew. */
    movePartsLamp(n, fx, fy, done) {
        this.partsLampSpots();
        this._partsLampPos = this._partsLampPos.map((v, i) => (i === n ? this.partsLampOrbit(fx, fy) : v));
        this._partsLampMoving = !done;
        this._partsLampOff = done ? null : n;
        this._partsLampRev = (this._partsLampRev || 0) + 1;                      // repaint
        if (done) try { localStorage.setItem('vfPartsLamps', JSON.stringify(this._partsLampPos)); } catch (e) { /* not stored */ }
    },
    /** Index of the lamp that is switched off because it is being moved, else null. */
    partsLampOff() { return this._partsLampMoving && this._partsLampOff != null ? this._partsLampOff : null; },
    /** The lamp under the canvas point, else -1. */
    partsLampAt(p) {
        const m = this._partsFloorMap, cv = p && this._partsRoomLayer;
        if (!m || !cv) return -1;
        const reach = 16 * Math.max(3, 5 * m.k);
        return this.partsLamps(cv.width, cv.height).findIndex((l) => Math.hypot(p.x - l.x, p.y - l.y) <= reach);
    },
    partsLamps(W, H) {
        const m = this._partsFloorMap || { x: -W, y: -H, k: 1 };
        return this.partsLampSpots()
            .map(([fx, fy, color]) => ({ x: m.x + W * (1 + fx) * m.k, y: m.y + H * (1 + fy) * m.k, k: m.k, color }));
    },

    /**
     * Lights the floor picture as an HDR image, once: linear values that may go far above 1 (lamp lenses),
     * bloom from whatever is that bright, then tone mapping. One pixel per floor voxel, dithered.
     * (W, H) = one view in picture px; the picture is three views wide and high.
     */
    lightPartsFloor(ctx, W, H, deck, open) {
        // Over open space only the middle view holds anything, so only that (plus a rim) is worked on.
        const ox = open ? Math.floor(W * 0.9) : 0, oy = open ? Math.floor(H * 0.9) : 0;
        const w = open ? Math.min(ctx.canvas.width - ox, Math.ceil(W * 1.2)) : ctx.canvas.width;
        const h = open ? Math.min(ctx.canvas.height - oy, Math.ceil(H * 1.2)) : ctx.canvas.height;
        const img = ctx.getImageData(ox, oy, w, h), d = img.data;
        const solid = deck.getContext('2d').getImageData(ox, oy, w, h).data;       // platform pixels take the lamp light
        const hdr = new Float32Array(w * h * 3), bright = new Float32Array(w * h * 3);
        const tx = W * 1.5, ty = H * 1.42;                              // the bay's middle, where the lamps aim
        const lamps = this.partsLamps(W, H).map((l, n) => {
            const spot = this.partsLampSpots()[n], m = { x: W * (1 + spot[0]), y: H * (1 + spot[1]), rgb: l.color.split(',').map((v) => Math.pow(v / 255, 2.2)) };
            const len = Math.hypot(tx - m.x, ty - m.y) || 1;
            return Object.assign(m, { ux: (tx - m.x) / len, uy: (ty - m.y) / len });
        }).filter((_, n) => n !== this.partsLampOff());
        const reach = H * 0.42;
        for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
            const far = Math.hypot((x + ox - tx) / (W * 0.5), (y + oy - ty) / (H * 0.62));
            const ambient = 0.05 + 1.15 * Math.exp(-far * far * 1.6);
            const light = [ambient, ambient, ambient * 1.12];
            lamps.forEach((l) => {
                const dx = x + ox - l.x, dy = y + oy - l.y, dist = Math.hypot(dx, dy) || 1;
                const cone = Math.pow(Math.max(0, (dx * l.ux + dy * l.uy) / dist), 10);       // a floodlight, not a bulb
                const fall = 1 / (1 + (dist / reach) * (dist / reach) * 3);
                const spill = 1 / (1 + (dist * dist) / (H * H * 0.004));
                for (let k = 0; k < 3; k++) light[k] += l.rgb[k] * (7 * cone * fall + 1.6 * spill);
            });
            // Space glows by itself; only the platform is lit.
            const on = solid[i * 4 + 3] > 128;
            for (let k = 0; k < 3; k++) hdr[i * 3 + k] = on ? Math.pow(solid[i * 4 + k] / 255, 2.2) * light[k] : Math.pow(d[i * 4 + k] / 255, 2.2) * 1.5;
        }
        // The lenses are far brighter than white, so the bloom starts at them.
        const u = Math.max(1, H / 70);
        lamps.forEach((l) => {
            const size = Math.max(2, Math.round(u * 1.5));
            const lx = Math.round(l.x - ox + l.ux * u - size / 2), ly = Math.round(l.y - oy + l.uy * u - size / 2);
            for (let py = Math.max(0, ly); py < Math.min(h, ly + size); py++)
                for (let px = Math.max(0, lx); px < Math.min(w, lx + size); px++) hdr.set(l.rgb.map((v) => v * 14), (py * w + px) * 3);
        });
        // Bloom: what exceeds white bleeds over its surroundings (two wide box blurs).
        for (let i = 0; i < hdr.length; i++) bright[i] = Math.max(0, hdr[i] - 1);
        const blur = (r, weight) => {
            let src = Float32Array.from(bright);
            [0, 1, 2].flatMap(() => [[1, w, h, w], [w, h, w, 1]]).forEach(      // three rounds: a round glow, not a square
                ([step, len, lines, line]) => {
                const out = new Float32Array(src.length);
                for (let n = 0; n < lines; n++) for (let k = 0; k < 3; k++) {
                    const at = (q) => (q < 0 || q >= len ? 0 : src[(n * line + q * step) * 3 + k]);
                    let sum = 0;
                    for (let q = -r; q <= r; q++) sum += at(q);
                    for (let q = 0; q < len; q++) { out[(n * line + q * step) * 3 + k] = sum / (2 * r + 1); sum += at(q + r + 1) - at(q - r); }
                }
                src = out;
            });
            for (let i = 0; i < hdr.length; i++) hdr[i] += src[i] * weight;
        };
        const small = Math.max(1, Math.round(u * 2));
        blur(small, 0.6); blur(small * 2, 0.9);
        const tone = (v) => Math.min(1, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14));      // ACES fit
        for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
            const dither = (((x & 1) * 2 + (y & 1) * 3) % 4) / 4 - 0.375;
            for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round(Math.pow(tone(hdr[i * 3 + k]), 1 / 2.2) * 255 + dither);
            // Over open space only the lamps' glow remains; the rest lets the drifting layers through.
            if (open && solid[i * 4 + 3] <= 128) {
                const a = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
                for (let k = 0; k < 3; k++) d[i * 4 + k] = a ? Math.round(d[i * 4 + k] * 255 / a) : 0;
                d[i * 4 + 3] = a;
            } else d[i * 4 + 3] = 255;
        }
        ctx.putImageData(img, ox, oy);
    },

    /** The two work lamps on their brackets, pixel art seen from above, each turned towards the bay's middle. */
    drawPartsFloodlights(c, W, H) {
        const m = this._partsFloorMap;
        if (!m) return;
        const tx = m.x + W * 1.5 * m.k, ty = m.y + H * 1.42 * m.k;
        const px = m.cell, unit = Math.max(3, 5 * m.k);                    // ship pixel; canvas px per drawing unit
        const span = Math.ceil(15 * unit / px);
        const snap = (v, origin) => origin + Math.round((v - origin) / px) * px;
        this.partsLamps(W, H).forEach((l, n) => {
            const dark = n === this.partsLampOff();
            const a = Math.atan2(ty - l.y, tx - l.x), cos = Math.cos(a), sin = Math.sin(a);
            // A work lamp on its bracket, built of rounded metal: a swivel foot, a short neck and a domed head
            // with its lens towards the bay. (f = towards the light, s = sideways; u / v = on screen.)
            const METAL = ['#161a23', '#2a303d', '#414a5d', '#5d677d', '#808ba2', '#aab4c8', '#d5dcea'];
            const metal = (v) => METAL[Math.max(0, Math.min(6, Math.round(v)))];
            // A dome lit from the upper left, whichever way the lamp is turned.
            const dome = (du, dv, r) => {
                const nx = du / r, ny = dv / r, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
                return 0.6 - nx * 3 - ny * 3.6 + nz * 2.6;
            };
            const paint = (u, v) => {
                const f = u * cos + v * sin, s = -u * sin + v * cos;
                const glass = Math.hypot((f - 4.8) / 2.8, s / 5.2);
                if (glass <= 1) {                                                       // lens in its ring
                    if (glass > 0.72) return metal(dome(u - 4.8 * cos, v - 4.8 * sin, 6));
                    if (dark) return glass < 0.3 ? '#4a5368' : '#232935';
                    return glass < 0.38 ? '#ffffff' : `rgb(${l.color})`;
                }
                if (f * f + s * s <= 44) {                                              // head
                    if (Math.abs(f + 1.6) < 0.55) return metal(dome(u, v, 6.8) - 2);    // seam around the shell
                    if (Math.abs(f + 3.6) < 0.8 && Math.abs(Math.abs(s) - 3) < 0.8) return metal(dome(u, v, 6.8) + 2);   // rivets
                    return metal(dome(u, v, 6.8));
                }
                if (f >= -10 && f < -5 && Math.abs(s) <= 2.4) {                          // neck: a round bar
                    const t = s / 2.6;
                    return metal(2.6 + Math.sqrt(Math.max(0, 1 - t * t)) * 1.8 - t * (cos * 2.2 - sin * 1.4));
                }
                const du = u + 11 * cos, dv = v + 11 * sin, foot = Math.hypot(du, dv);   // swivel foot on the bracket
                if (foot <= 4.6) return foot < 1.4 ? '#c9a046' : metal(dome(du, dv, 5) - 0.6);
                return null;
            };
            const solid = new Map();
            for (let y = -span; y <= span; y++) for (let x = -span; x <= span; x++) {
                const color = paint(x * px / unit, y * px / unit);
                if (color) solid.set(x + ',' + y, [x, y, color]);
            }
            const cells = Array.from(solid.values());
            if (dark) {                                                              // its bracket, live while it moves
                const [fx, fy] = this.partsLampSpots()[n];
                const lx = W * (1 + fx), ly = H * (1 + fy), mx = W * 1.5, my = H * 1.42, rx = W * 0.21, ry = H * 0.34;
                const ax = Math.max(mx - rx, Math.min(mx + rx, lx)), ay = Math.max(my - ry, Math.min(my + ry, ly));
                const steps = Math.ceil(Math.max(Math.abs(lx - ax), Math.abs(ly - ay)) * m.k / px);
                for (let i = 0; i <= steps && steps; i++) {
                    const x = snap(m.x + (ax + (lx - ax) * i / steps) * m.k, m.x), y = snap(m.y + (ay + (ly - ay) * i / steps) * m.k, m.y);
                    c.fillStyle = '#3a4150'; c.fillRect(x - px, y - px, Math.ceil(px * 3), Math.ceil(px * 3));
                    c.fillStyle = '#6b7486'; c.fillRect(x - px, y - px, Math.ceil(px * 3), Math.ceil(px));
                }
            }
            const bx = snap(l.x, m.x), by = snap(l.y, m.y);                          // no shadow of its own
            cells.forEach(([x, y, color]) => { c.fillStyle = color; c.fillRect(bx + x * px, by + y * px, Math.ceil(px), Math.ceil(px)); });
            if (dark) return;                                                        // no glow while it is moved
            c.save();
            c.globalCompositeOperation = 'lighter';
            const gx = l.x + cos * 6 * unit, gy = l.y + sin * 6 * unit;
            const g = c.createRadialGradient(gx, gy, 0, gx, gy, 7 * unit);
            g.addColorStop(0, `rgba(${l.color},0.35)`); g.addColorStop(1, `rgba(${l.color},0)`);
            c.fillStyle = g; c.fillRect(gx - 7 * unit, gy - 7 * unit, 14 * unit, 14 * unit);
            c.restore();
        });
    },

    /**
     * The raised platform the ship stands on, painted into the floor picture before it is lit: the same
     * grey steel plates and seams as the deck, one picture pixel per voxel. (W, H) = one view in picture px.
     */
    drawPartsPlatform(c, W, H) {
        const mx = Math.round(W * 1.5), my = Math.round(H * 1.42);
        const rx = Math.max(6, Math.round(W * 0.21)), ry = Math.max(6, Math.round(H * 0.34));
        const cut = Math.round(Math.min(rx, ry) * 0.45), lift = 2;
        const inside = (x, y, d) => Math.abs(x) <= rx - d && Math.abs(y) <= ry - d && Math.abs(x) + Math.abs(y) <= rx + ry - cut - d * 1.5;
        const put = (x, y, color) => { c.fillStyle = color; c.fillRect(mx + x, my + y, 1, 1); };
        const hash = (x, y) => { const v = Math.sin(x * 12.99 + y * 78.23) * 43758.5453; return v - Math.floor(v); };
        for (let y = -ry; y <= ry + lift + 2; y++) for (let x = -rx; x <= rx + 2; x++) {
            if (inside(x, y, 0)) {
                const plate = Math.round(70 + hash(Math.floor((x + rx) / 11), Math.floor((y + ry) / 11)) * 10 + (hash(x, y) - 0.5) * 5);
                const seam = (x + rx) % 11 === 0 || (y + ry) % 11 === 0;
                const worn = !inside(x, y, 3) && inside(x, y, 2) && hash(x, y) > 0.2;           // faded paint line
                const v = seam ? plate - 18 : plate;
                put(x, y, !inside(x, y, 1) ? '#262b35' : !inside(x, y - 1, 1) ? '#7b8393' : worn ? '#77704f' : `rgb(${v - 4},${v},${v + 7})`);
            } else if (inside(x, y - 1, 0) || inside(x, y - lift, 0)) put(x, y, '#2a2f3a');
        }
        // Brackets that carry the floodlights outside the platform's flanks.
        this.partsLampSpots().forEach(([fx, fy], n) => {
            if (n === this.partsLampOff()) return;                  // it travels with its lamp (drawPartsFloodlights)
            const lx = Math.round(W * (1 + fx)), ly = Math.round(H * (1 + fy));
            const ax = Math.max(mx - rx, Math.min(mx + rx, lx)), ay = Math.max(my - ry, Math.min(my + ry, ly));   // nearest edge
            const steps = Math.max(Math.abs(lx - ax), Math.abs(ly - ay));
            for (let n = 0; n <= steps && steps; n++) {
                const x = Math.round(ax + (lx - ax) * n / steps), y = Math.round(ay + (ly - ay) * n / steps);
                c.fillStyle = '#3a4150'; c.fillRect(x - 1, y - 1, 3, 3);
                c.fillStyle = '#6b7486'; c.fillRect(x - 1, y - 1, 3, 1);
            }
        });
    },

    /** The ship's hard drop shadow on the platform, one cast away from each lamp. */
    drawPartsShipShadow(c, art, x, y, w, h) {
        const m = this._partsFloorMap;
        if (!m || !m.cell) return;
        // On the ship's own pixel grid (finer than the floor's), locked to the ship: it cannot swim against it.
        const W = c.canvas.width, H = c.canvas.height;
        const fx = w / art.width, fy = h / art.height;
        // Direction from each lamp to the platform's middle (not to the screen's, which changes with panning), snapped to
        // pixel slopes with a short repeating stair (15 per quadrant): the edges stay even and don't ripple.
        const tx = m.x + W * 1.5 * m.k, ty = m.y + H * 1.42 * m.k;
        const slopes = this.partsSlopes();
        const casts = this.partsLamps(W, H).filter((_, n) => n !== this.partsLampOff()).map((l) => {
            const dx = tx - l.x, dy = ty - l.y, a = Math.atan2(Math.abs(dy), Math.abs(dx));
            const [u, v] = slopes.reduce((best, q) => (Math.abs(Math.atan2(q[1], q[0]) - a) < Math.abs(Math.atan2(best[1], best[0]) - a) ? q : best));
            const t = Math.max(1, Math.round(130 * m.k / fx / Math.hypot(u, v)));
            return [u * t * Math.sign(dx || 1), v * t * Math.sign(dy || 1)];
        });
        const pad = Math.max(1, ...casts.map(([dx, dy]) => Math.max(Math.abs(dx), Math.abs(dy))));
        const cv = this._partsShadow || (this._partsShadow = document.createElement('canvas'));
        cv.width = art.width + 2 * pad; cv.height = art.height + 2 * pad;
        const sh = cv.getContext('2d');
        // Drawn all the way from the ship to the far end, fading with the distance. Far copies first; each nearer
        // one replaces what lies under it (erase, then draw), so alphas never pile up.
        const most = Math.max(1, ...casts.map(([dx, dy]) => Math.max(Math.abs(dx), Math.abs(dy))));
        for (let n = most; n >= 0; n--) casts.forEach(([dx, dy]) => {
            const ax = pad + Math.round(dx * n / most), ay = pad + Math.round(dy * n / most);
            sh.globalCompositeOperation = 'destination-out'; sh.globalAlpha = 1; sh.drawImage(art, ax, ay);
            sh.globalCompositeOperation = 'source-over'; sh.globalAlpha = [1, 0.75, 0.5][Math.min(2, Math.floor(3 * n / (most + 1)))]; sh.drawImage(art, ax, ay);      // three hard bands
        });
        sh.globalAlpha = 1;
        sh.globalCompositeOperation = 'source-in';                             // only the coverage counts: paint it black
        sh.fillStyle = '#000'; sh.fillRect(0, 0, cv.width, cv.height);
        c.save();
        c.imageSmoothingEnabled = false;
        const rx = W * 0.21 * m.k, ry = H * 0.34 * m.k;
        const cut = Math.min(rx, ry) * 0.45;
        c.beginPath();
        [[-rx + cut, -ry], [rx - cut, -ry], [rx, -ry + cut], [rx, ry - cut], [rx - cut, ry], [-rx + cut, ry], [-rx, ry - cut], [-rx, -ry + cut]]
            .forEach(([px, py], n) => c[n ? 'lineTo' : 'moveTo'](tx + px, ty + py));
        c.closePath(); c.clip();
        c.globalAlpha = 0.55;
        c.drawImage(cv, x - pad * fx, y - pad * fy, cv.width * fx, cv.height * fy);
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
