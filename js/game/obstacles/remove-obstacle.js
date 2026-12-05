"use strict";

// ObstacleManager methods, split from obstacles.js.
const FRAGMENT_MIN_PARENT = 18; // px: smaller rocks only burst into debris
const FRAGMENT_MIN_SIZE = 12;   // px: smallest collidable chunk (no dust pebbles)
const DEBRIS_MAX = 260;
const DEBRIS_POOL_MAX = 320;
const FLASH_POOL_MAX = 48;
const DEBRIS_FALLBACK_COLORS = ['#9aa0a8', '#6e737b', '#c8ccd2'];
const FLASH_LAYERS = [[1, '#ff8a2a', 0.55], [0.72, '#ffc15a', 0.7], [0.4, '#fff2c8', 0.9]];

extendClass(ObstacleManager, {
    _acquireDebris() {
        if (!this._debrisPool) this._debrisPool = [];
        return this._debrisPool.pop() || {
            x: 0, y: 0, vx: 0, vy: 0, s: 1, c: '#9aa0a8', life: 0, ttl: 1
        };
    },

    _releaseDebris(p) {
        if (!p) return;
        if (!this._debrisPool) this._debrisPool = [];
        if (this._debrisPool.length < DEBRIS_POOL_MAX) this._debrisPool.push(p);
    },

    _acquireFlash() {
        if (!this._flashPool) this._flashPool = [];
        return this._flashPool.pop() || { x: 0, y: 0, r: 1, life: 0, ttl: 1 };
    },

    _releaseFlash(f) {
        if (!f) return;
        if (!this._flashPool) this._flashPool = [];
        if (this._flashPool.length < FLASH_POOL_MAX) this._flashPool.push(f);
    },

    _trimDebris() {
        const list = this.debris;
        if (!list || list.length <= DEBRIS_MAX) return;
        const drop = list.length - DEBRIS_MAX;
        for (let i = 0; i < drop; i++) this._releaseDebris(list[i]);
        list.splice(0, drop);
    },

    /**
     * Visual-only burst: pixel chips in the rock's own colours fly out,
     * spin down and fade, plus a short flash. No collision.
     */
    spawnDebris(o) {
        if (!this.debris) this.debris = [];
        const colors = this.debrisColors(o);
        const cx = o.x + o.width / 2;
        const cy = o.y + o.height / 2;
        const size = Math.max(o.width, o.height);
        // Big rocks: many fine chips. Small ones keep a few chunkier flecks.
        const fine = size >= 14;
        const n = Math.min(fine ? 64 : 28, Math.round((fine ? 12 : 6) + size * (fine ? 1.55 : 0.7)));
        const cell = this.terrainCell ? this.terrainCell() : 2.5;
        const grit = fine ? Math.max(1, cell * 0.5) : cell;
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 0.4 + Math.random() * (1.2 + size * 0.03);
            const roll = Math.random();
            let s;
            if (fine) {
                s = roll < 0.68 ? grit : roll < 0.92 ? cell : cell * 1.25;
            } else {
                s = cell * (roll < 0.25 ? 2 : 1);
            }
            const p = this._acquireDebris();
            p.x = cx + (Math.random() - 0.5) * o.width * 0.6;
            p.y = cy + (Math.random() - 0.5) * o.height * 0.6;
            p.vx = Math.cos(a) * sp + (o.horizontalSpeed || 0) * 0.5;
            p.vy = Math.sin(a) * sp + (o.verticalSpeed || 0) * 0.5;
            p.s = s;
            p.c = colors[(Math.random() * colors.length) | 0];
            p.life = 0;
            p.ttl = 350 + Math.random() * 450;
            this.debris.push(p);
        }
        // Hot core flash: a few bright chips that die fast.
        const hotN = fine ? 10 : 6;
        for (let i = 0; i < hotN; i++) {
            const a = Math.random() * Math.PI * 2;
            const p = this._acquireDebris();
            p.x = cx;
            p.y = cy;
            p.vx = Math.cos(a) * 2.2;
            p.vy = Math.sin(a) * 2.2;
            p.s = grit;
            p.c = i % 2 ? '#ffe9a8' : '#ffffff';
            p.life = 0;
            p.ttl = 160 + Math.random() * 120;
            this.debris.push(p);
        }
        this.flashes = this.flashes || [];
        const flash = this._acquireFlash();
        flash.x = cx;
        flash.y = cy;
        flash.r = size * (fine ? 0.7 : 0.9);
        flash.life = 0;
        flash.ttl = 140;
        this.flashes.push(flash);
        this._trimDebris();
    },

    /**
     * Directed burst out of the wall at (x, y): `dir` = +1 into the corridor
     * from the left rim, -1 from the right. Used for the compressed-air puff
     * of a launching craft and for rock breaking out of the wall.
     */
    spawnWallBurst(x, y, dir, colors, n, spread, speed) {
        if (!this.debris) this.debris = [];
        const cell = this.terrainCell ? this.terrainCell() : 2.5;
        const count = n || 24;
        const palette = colors && colors.length ? colors : DEBRIS_FALLBACK_COLORS;
        for (let i = 0; i < count; i++) {
            const a = (Math.random() - 0.5) * (spread || 0.9);
            const sp = (speed || 2.6) * (0.45 + Math.random() * 0.9);
            const p = this._acquireDebris();
            p.x = x;
            p.y = y + (Math.random() - 0.5) * 6;
            p.vx = Math.cos(a) * sp * dir;
            p.vy = Math.sin(a) * sp;
            p.s = Math.random() < 0.7 ? Math.max(1, cell * 0.5) : cell;
            p.c = palette[(Math.random() * palette.length) | 0];
            p.life = 0;
            p.ttl = 260 + Math.random() * 420;
            this.debris.push(p);
        }
        this._trimDebris();
    },

    /** Opaque, non-outline colours from the rock's baked art (fallback grey). */
    debrisColors(o) {
        if (o && o._debrisColors) return o._debrisColors;
        const img = o && o._hiRes;
        const out = [];
        try {
            if (img && img.getContext) {
                const d = img.getContext('2d').getImageData(0, 0, img.width, img.height).data;
                for (let i = 0; i < d.length && out.length < 12; i += 4 * 3) {
                    if (d[i + 3] < 200) continue;
                    if (d[i] + d[i + 1] + d[i + 2] < 60) continue; // skip the dark outline
                    out.push('rgb(' + d[i] + ',' + d[i + 1] + ',' + d[i + 2] + ')');
                }
            }
        } catch (e) { /* ignore */ }
        const colors = out.length ? out : DEBRIS_FALLBACK_COLORS;
        if (o) o._debrisColors = colors;
        return colors;
    },

    updateDebris(deltaTime) {
        const dt = Math.max(0, Number(deltaTime) || 16.67);
        const f = Math.min(3, dt / 16.67);
        const drag = f === 1 ? 0.93 : Math.pow(0.93, f);
        const list = this.debris || [];
        for (let i = list.length - 1; i >= 0; i--) {
            const p = list[i];
            p.life += dt;
            if (p.life >= p.ttl) {
                const last = list.length - 1;
                if (i !== last) list[i] = list[last];
                this._releaseDebris(list.pop());
                continue;
            }
            p.x += p.vx * f;
            p.y += p.vy * f;
            p.vx *= drag;
            p.vy *= drag;
        }
        const fl = this.flashes || [];
        for (let i = fl.length - 1; i >= 0; i--) {
            fl[i].life += dt;
            if (fl[i].life >= fl[i].ttl) {
                const last = fl.length - 1;
                if (i !== last) fl[i] = fl[last];
                this._releaseFlash(fl.pop());
            }
        }
    },

    renderDebris(ctx) {
        const cv = typeof window !== 'undefined' ? window.combatVoxels : null;
        const cell = cv && cv.cell ? cv.cell() : null;
        const fl = this.flashes || [];
        if (fl.length) {
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.globalCompositeOperation = 'lighter';
            for (let fi = 0; fi < fl.length; fi++) {
                const f = fl[fi];
                const t = f.life / f.ttl;
                const alpha = 1 - t;
                const r = f.r * (0.6 + t * 0.8);
                // Fine pixel fireball: small steps, nested discs from a pale
                // core out to an orange rim, so big rocks get no blocky plus.
                const step = Math.max(1, cell ? cell * 0.5 : 1);
                for (let li = 0; li < FLASH_LAYERS.length; li++) {
                    const L = FLASH_LAYERS[li];
                    const lr = r * L[0];
                    ctx.globalAlpha = alpha * L[2];
                    ctx.fillStyle = L[1];
                    for (let dy = -lr; dy < lr; dy += step) {
                        const half = Math.sqrt(Math.max(0, lr * lr - (dy + step / 2) * (dy + step / 2)));
                        const x0 = Math.round((f.x - half) / step) * step;
                        const x1 = Math.round((f.x + half) / step) * step;
                        if (x1 > x0) ctx.fillRect(x0, Math.round((f.y + dy) / step) * step, x1 - x0, step);
                    }
                }
            }
            ctx.restore();
        }
        const list = this.debris || [];
        if (!list.length) return;
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        for (let i = 0; i < list.length; i++) {
            const p = list[i];
            const t = p.life / p.ttl;
            const alpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
            let s = Math.max(1, p.s);
            let px = p.x;
            let py = p.y;
            if (cell) {
                // Keep sub-cell grit for big-rock bursts; only inflate chunkier chips.
                const step = s < cell ? Math.max(1, cell * 0.5) : cell;
                s = Math.max(step, Math.round(s / step) * step);
                px = Math.round(px / step) * step;
                py = Math.round(py / step) * step;
            }
            if (cv && cv.fill) cv.fill(ctx, px, py, s, s, p.c, alpha);
            else {
                ctx.globalAlpha = alpha;
                ctx.fillStyle = p.c;
                ctx.fillRect(Math.round(px), Math.round(py), s, s);
            }
        }
        ctx.restore();
    },


    removeObstacle(index) {
        const obstacle = this.obstacles[index];
        if (obstacle && obstacle.isCrate) {
            this.spawnDebris(obstacle);
            // Shot-detonated BOMB crates set _trapSpent: boom already played,
            // do not drop a drifting perk that looks like the bomb flying on.
            if (!obstacle._trapSpent
                && typeof pickupManager !== 'undefined' && pickupManager.spawnPowerUp) {
                pickupManager.spawnPowerUp(obstacle);
            }
            this.obstacles.splice(index, 1);
            return;
        }
        if (obstacle && !obstacle.isFog) {
            const ox = obstacle.x + obstacle.width / 2;
            const oy = obstacle.y + obstacle.height / 2;
            const span = Math.max(obstacle.width, obstacle.height);
            // Breaking rock flings nearby pebbles before it's removed from the list.
            if (this.blastSteerObstacles) {
                this.blastSteerObstacles(ox, oy, Math.max(22, span * 1.6), Math.max(0.85, span / 14), obstacle);
            }
            this.spawnDebris(obstacle);
            // Only big rocks split into real (collidable) chunks; small ones
            // just burst into debris instead of littering the field.
            if (obstacle.fragmentOnDestroy && obstacle.fragmentCount > 0
                && Math.min(obstacle.width, obstacle.height) >= FRAGMENT_MIN_PARENT) {
                this.spawnFragments(obstacle);
            }
        }
        if (obstacle && !obstacle.isFog && typeof explosionSystem !== 'undefined' && obstacle._skipDestroyFx !== true) {
            // Destroy FX is usually played by collisions; only play if explicitly requested
        }
        if (obstacle && typeof pickupManager !== 'undefined' && pickupManager.spawnFromObstacle) {
            pickupManager.spawnFromObstacle(obstacle);
        }
        this.obstacles.splice(index, 1);
    },

    spawnFragments(parent) {
        const count = Math.max(1, Math.min(4, parent.fragmentCount || 2));
        const ratio = Math.max(0.5, parent.fragmentSizeRatio != null ? parent.fragmentSizeRatio : 0.5);
        // Chunks stay big enough to read as rocks on the coarse art grid.
        const fw = Math.max(FRAGMENT_MIN_SIZE, Math.round(parent.width * ratio));
        const fh = Math.max(FRAGMENT_MIN_SIZE, Math.round(parent.height * ratio));
        const generation = (parent.fragmentGeneration || 0) + 1;
        const maxDepth = parent.fragmentDepth != null ? parent.fragmentDepth : 0;
        const canCascade = generation <= maxDepth;
        const childChance = parent.childFragmentChance != null ? parent.childFragmentChance : 0;
        const hardCap = 24;
        let spawned = 0;

        for (let i = 0; i < count; i++) {
            if (spawned >= hardCap) break;
            const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
            const speed = 0.6 + Math.random() * 0.8;
            const willFragment = canCascade && Math.random() < childChance;
            const isCrystal = parent.kind === 'crystal' || parent.opticalMode === 'prism'
                || parent.opticalMode === 'mirror' || parent.opticalMode === 'kaleidoscope';
            this.obstacles.push({
                x: parent.x + parent.width / 2 - fw / 2,
                y: parent.y + parent.height / 2 - fh / 2,
                width: fw,
                height: fh,
                horizontalSpeed: Math.cos(angle) * speed + (parent.horizontalSpeed || 0) * 0.4,
                verticalSpeed: Math.sin(angle) * speed + (parent.verticalSpeed || 0) * 0.4,
                rotation: 0,
                rotationSpeed: 0,
                type: isCrystal ? 'crystal_shard' : 'small_asteroid',
                kind: isCrystal ? 'crystal' : 'asteroid',
                cluster: parent.cluster || 'alpha',
                color: parent.color,
                health: Math.max(1, parent.fragmentHealth || 1),
                maxHealth: Math.max(1, parent.fragmentHealth || 1),
                isDestructible: true,
                reflectsShots: false,
                isFog: false,
                fragmentOnDestroy: willFragment,
                fragmentCount: willFragment ? Math.max(2, Math.round((parent.fragmentCount || 3) * 0.7)) : 0,
                fragmentDepth: parent.fragmentDepth || 0,
                fragmentSizeRatio: Math.max(0.25, ratio * 0.85),
                fragmentDamage: Math.max(1, Math.round((parent.fragmentDamage || 8) * 0.7)),
                fragmentHealth: 1,
                childFragmentChance: Math.max(0, (parent.childFragmentChance || 0) * 0.7),
                collisionDamage: this.scaleCollisionDamage
                    ? this.scaleCollisionDamage(
                        Math.max(1, parent.fragmentDamage != null ? parent.fragmentDamage : 8), fw, fh)
                    : Math.max(1, parent.fragmentDamage != null ? parent.fragmentDamage : 8),
                opticalMode: isCrystal
                    ? (parent.opticalMode === 'kaleidoscope' ? 'prism' : (parent.opticalMode || 'none'))
                    : 'none',
                prismSplitCount: Math.max(2, (parent.prismSplitCount || 3) - 1),
                prismAngleDeg: parent.prismAngleDeg || 25,
                explosionId: parent.explosionId || (isCrystal ? 'crystal_shatter' : 'asteroid_burst'),
                fragmentGeneration: generation,
                pushVx: 0,
                pushVy: 0,
                sprite: isCrystal ? 'crystal' : 'obstacleSmall',
                opacity: 1,
                lightIntensity: isCrystal ? 0.3 : 0,
                lightColor: isCrystal ? 'var(--color-highlight)' : null,
                wallDepth: parent.wallDepth || (Math.random() < 0.55 ? 'under' : 'over')
            });
            spawned++;
        }
    },

    getFogObstacles() {
        // Render asks once per frame. Keep a reusable view instead of
        // allocating a fresh filtered array on every draw.
        const fog = this._fogObstacleCache || (this._fogObstacleCache = []);
        fog.length = 0;
        const obstacles = this.obstacles;
        for (let i = 0; i < obstacles.length; i++) {
            const obstacle = obstacles[i];
            if (obstacle && obstacle.isFog) fog.push(obstacle);
        }
        return fog;
    },

    reset() {
        this.obstacles.length = 0;
        if (this.debris) {
            for (let i = 0; i < this.debris.length; i++) this._releaseDebris(this.debris[i]);
            this.debris.length = 0;
        } else {
            this.debris = [];
        }
        if (this.flashes) {
            for (let i = 0; i < this.flashes.length; i++) this._releaseFlash(this.flashes[i]);
            this.flashes.length = 0;
        } else {
            this.flashes = [];
        }
        this.runTime = 0;
        this.scrollDistance = 0;
        this.terrainOffset = 0;
        this.crateTimer = null;
    },
    /**
     * Scrolling stages: a rock crossing in from a rim must come from somewhere
     * in the environment. Called once, the moment it reaches the field:
     * - 'void': slides out of a hangar opening on its side (moved to its row);
     * - 'breakout': bursts out of the wall at its own row, cratering it;
     * - 'growth': an organic pod clinging to the wall lip, scrolling with it.
     */
    emergeFromTerrain(o, W, H) {
        if (o.isFog || o._origin || !this.hasTerrain || !this.hasTerrain() || !this.terrainWallsOver) return;
        const hs = o.horizontalSpeed || 0;
        if (Math.abs(hs) < Math.abs(o.verticalSpeed || 0)) return; // falls in from the top
        const side = hs > 0 ? 0 : 1;
        const dir = side ? -1 : 1;
        const env = this.getEnvironment();
        const organic = env.style === 'organic';
        const roll = Math.random();
        let kind = roll < (organic ? 0.45 : 0.15) ? 'growth' : (roll < (organic ? 0.7 : 0.55) ? 'void' : 'breakout');
        if (kind === 'void') {
            const y = this.nearestOpeningY(o, side, W, H);
            if (y == null) kind = 'breakout';
            else {
                o.y = y;
                o.x = side ? W : -o.width;
                this.spawnWallBurst(side ? W - 1 : 1, y + o.height / 2, dir,
                    ['#3a3f48', '#5a606a', '#20242a'], 12, 0.7, 1.6);
            }
        }
        o._origin = kind;
        if (kind === 'void') return;
        const walls = this.terrainWallsOver(o.y, o.y + o.height, W);
        if (!walls) return;
        const lip = side ? walls.right : walls.left;
        const cy = o.y + o.height / 2;
        if (kind === 'growth') {
            o.wallAnchor = side;
            o.horizontalSpeed = 0;
            o.verticalSpeed = 0;
            o.rotationSpeed = (o.rotationSpeed || 0) * 0.15;
            o._anchorOff = this.terrainOffset || 0;
            this.followWallAnchor(o, W);
            return;
        }
        // Breakout: start half buried in the rock and blow a crater around it.
        o.x = side ? lip - o.width * 0.5 : lip - o.width * 0.5;
        if (this.damageTerrain) this.damageTerrain(cy, side, { power: 6, radius: Math.max(2, Math.round(o.height / 4)), vsMetal: 2 });
        this.spawnWallBurst(lip, cy, dir, [env.base || '#7a7f88', env.accent || '#8B6914', '#05060a', '#c8ccd2'],
            Math.min(40, 14 + Math.round(o.width)), 1.4, 2.4);
    },

    /** First on-screen y (upper half preferred) where a hangar opening on `side` fits the rock. */
    nearestOpeningY(o, side, W, H) {
        if (!this.terrainOpeningAt) return null;
        const cell = this.terrainCell();
        let best = null;
        for (let y = 8; y < H * 0.75; y += cell) {
            if (this.terrainOpeningAt(this.terrainRowAtY(y + o.height / 2), side) !== 'gap') continue;
            const c = this.terrainWallCells(this.terrainRowAtY(y + o.height / 2), W);
            if ((side ? c.right : c.left) > 1) continue;
            if (best == null || Math.abs(y - o.y) < Math.abs(best - o.y)) best = y;
        }
        return best;
    },

    /** Organic pod stuck to the wall: rides the scroll and hugs the lip contour. */
    followWallAnchor(o, W) {
        const off = this.terrainOffset || 0;
        o.y += off - (o._anchorOff != null ? o._anchorOff : off);
        o._anchorOff = off;
        const walls = this.terrainWallsOver(o.y + o.height * 0.3, o.y + o.height * 0.7, W);
        if (!walls) return;
        // Wall shot away under it → it drifts free into the corridor.
        const lip = o.wallAnchor ? walls.right : walls.left;
        if (o.wallAnchor ? lip >= W - 1 : lip <= 1) {
            o.horizontalSpeed = o.wallAnchor ? -0.3 : 0.3;
            o.wallAnchor = null;
            o.verticalSpeed = 0.3;
            return;
        }
        o.x = o.wallAnchor ? lip - o.width * 0.6 : lip - o.width * 0.4;
    },
});
