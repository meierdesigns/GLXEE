"use strict";

// RenderManager members, continued from draw-environment.js (kept under ~500 lines per file).
extendClass(RenderManager, {
    /**
     * Sparse faction doctrine marks on top of the planet floor: growth pores,
     * rivets, claw scores or scrap welds — never a full replacement pattern.
     */
    terrainFactionTint(env, pal, cx, wr, col, n) {
        // Defense-only, and only at 16-cell block corners — keeps RLE runs intact.
        if ((cx & 15) !== 0 || (wr & 15) !== 0) return col;
        const style = this.resolveMixedStyle(env, cx >> 4, wr >> 4);
        const g = pal.ground;
        switch (style) {
            case 'organic':
                return this.envHash(cx * 3 + 11, wr * 3 + 7) < 0.55 ? pal.accent : g[0];
            case 'tech':
                return this.envHash(cx, wr + 19) < 0.5 ? pal.accent : g[1];
            case 'spike':
                return this.envHash(cx, wr + 41) < 0.5 ? pal.craterPit : g[0];
            case 'scrap':
                return this.envHash(cx, wr + 7) < 0.5 ? pal.accent : g[3];
            default:
                return pal.accent;
        }
    },
    /**
     * Living environment on top of the canyon walls: tendrils / fronds that
     * sway out of the rock and drift with the scroll, plus ambient particles
     * (embers, spores, flakes, wisps or dust by planet surface). Organic
     * factions get more and longer growth. Purely visual, drawn in cell steps.
     */
    drawEnvironmentLife(ctx, width, height) {
        if (typeof obstacleManager === 'undefined' || !obstacleManager.hasTerrain || !obstacleManager.hasTerrain()
            || !obstacleManager.terrainWallsAtY) return;
        const env = this.getCombatEnvironment();
        const W = width || this._fieldW || 240;
        const H = height || 300;
        const cell = obstacleManager.terrainCell ? obstacleManager.terrainCell() : 2.5;
        const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
        const off = obstacleManager.terrainOffset || 0;
        const organic = env.style === 'organic' || env.planetStyle === 'organic';
        const surf = env.surface || '';
        const accent = this.shadeColor(env.accent || '#8B6914', 0.25);
        const tipCol = this.shadeColor(env.accent || '#8B6914', 0.7);
        const stem = this.mixColor(env.base || '#7a7f88', '#05060a', 0.45);
        const mote = { lava: '#ff9a3a', ice: '#e8f6ff', toxic: '#a8e04a', void: '#b784ff' }[surf]
            || (organic ? accent : this.shadeColor(env.base || '#7a7f88', 0.5));
        const rising = surf === 'lava';
        const px = (x, y, w, h, c, a) => {
            ctx.globalAlpha = a == null ? 1 : a;
            ctx.fillStyle = c;
            ctx.fillRect(Math.round(x / cell) * cell, Math.round(y / cell) * cell, w * cell, h * cell);
        };
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        // Fronds: fixed world spacing so they scroll with the walls.
        const spacing = organic ? 34 : 70;
        // World slot idx sits at screen y = idx * spacing + off, so identities stay stable while scrolling.
        const first = Math.floor((-spacing - off) / spacing);
        const last = Math.ceil((H - off) / spacing);
        for (let idx = first; idx <= last; idx++) {
            const ay = idx * spacing + off;
            const walls = obstacleManager.terrainWallsAtY(Math.max(0, Math.min(H - 1, ay)), W);
            if (!walls) continue;
            for (let side = 0; side < 2; side++) {
                const h = this.envHash(idx * 2 + side + 301, 17);
                if (h > (organic ? 0.8 : 0.4)) continue;
                const dir = side ? -1 : 1;
                const ax = side ? walls.right : walls.left;
                const segs = (organic ? 6 : 4) + Math.floor(h * 4);
                const ph = h * 40;
                for (let i = 0; i < segs; i++) {
                    const f = i / segs;
                    const sway = Math.sin(t * 1.3 + ph + i * 0.7) * (1 + i * 0.55);
                    const x = ax + dir * (i * cell * 1.1) - (side ? cell : 0);
                    const y2 = ay + sway * cell * 0.8 + Math.sin(i * 0.9 + ph) * cell * 0.5;
                    if (i === segs - 1) {
                        const pulse = 0.55 + 0.45 * Math.sin(t * 3 + ph);
                        px(x - dir * cell, y2 - cell, 3, 3, accent, 0.35 * pulse);
                        px(x, y2, 1, 1, tipCol, 0.7 + 0.3 * pulse);
                    } else {
                        px(x, y2, 1, 1, f < 0.5 ? stem : accent, 0.95);
                    }
                }
            }
        }
        // Ambient particles drifting through the corridor (parallax 0.7).
        const count = organic ? 22 : 14;
        for (let i = 0; i < count; i++) {
            const sx = this.envHash(i + 55, 3) * W;
            const speed = 6 + this.envHash(i + 9, 71) * 10;
            const dirY = rising ? -1 : 1;
            let y = (this.envHash(i + 21, 5) * H + dirY * (t * speed + off * 0.7)) % H;
            if (y < 0) y += H;
            const x = sx + Math.sin(t * 0.9 + i * 1.7) * 6;
            const walls = obstacleManager.terrainWallsAtY(Math.min(H - 1, y), W);
            if (!walls || x < walls.left + cell || x > walls.right - cell) continue;
            const tw = 0.35 + 0.35 * Math.sin(t * 2.2 + i);
            px(x, y, 1, 1, mote, Math.max(0.15, tw));
        }
        ctx.restore();
    },
    drawAnimatedFog(ctx, o) {
        const W = this._fieldW || 240;
        const shared = (typeof renderManager !== 'undefined' && renderManager.getCombatVoxelCell)
            ? renderManager.getCombatVoxelCell()
            : null;
        const cell = (shared != null && shared > 0) ? shared : this.planetPixelSize(W);
        const rawT = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
        // Quantise time so the living cloud only re-samples a few times per second.
        const t = Math.floor(rawT / FOG_ANIM_STEP) * FOG_ANIM_STEP;
        if (o._fogSeed == null) o._fogSeed = Math.random() * 1000;
        const seed = o._fogSeed;
        // Structure scale per cloud: 0 = broad soft banks, 1 = fine wisps.
        if (o._fogFine == null) o._fogFine = o.fogFineness != null ? o.fogFineness : Math.random();
        const fine = o._fogFine;
        const fq = 1 + fine * 1.6; // noise frequency multiplier
        const base = this.resolveCss ? this.resolveCss(o.color, '#8fa3b8') : (o.color || '#8fa3b8');
        const light = this.shadeColor(base, 0.45);
        const dark = this.shadeColor(base, -0.25);
        // Breathing: the cloud swells and shrinks a little.
        const pad = Math.max(o.width, o.height) * 0.15;
        const cx = o.x + o.width / 2;
        const cy = o.y + o.height / 2;
        const hw = o.width / 2 + pad;
        const hh = o.height / 2 + pad;
        // Cells sit on the fixed world grid (like the terrain), so the cloud
        // glides across it instead of the grid jumping with the cloud; each
        // cell covers whole screen pixels, so there are no seams.
        const gx0 = Math.floor((cx - hw) / cell);
        const gx1 = Math.ceil((cx + hw) / cell);
        const gy0 = Math.floor((cy - hh) / cell);
        const gy1 = Math.ceil((cy + hh) / cell);
        const alphaMul = o.opacity != null ? o.opacity : 1;
        // Reuse last density fills while the cloud sits on the same grid cells
        // and the animation step hasn't advanced (corridor stages often have
        // several large clouds; full re-noise was the main frame hitch).
        // Snap cloud centre to the art grid so a sub-cell drift reuses fills.
        const qcx = Math.round(cx / cell);
        const qcy = Math.round(cy / cell);
        const cache = o._fogFillCache;
        const sameGrid = cache && cache.qcx === qcx && cache.qcy === qcy
            && cache.gx0 === gx0 && cache.gx1 === gx1
            && cache.gy0 === gy0 && cache.gy1 === gy1 && cache.t === t
            && cache.cell === cell && cache.seed === seed;
        let fills;
        if (sameGrid) {
            fills = cache.fills;
        } else {
            const breathe = 1 + Math.sin(t * 0.9 + seed) * 0.06;
            fills = [[], [], []];
            // One cheap octave for fog (look stays cloudy; corridor stages stay playable).
            const fogNoise = (x, y) => {
                const ix = Math.floor(x), iy = Math.floor(y);
                const tx = x - ix, ty = y - iy;
                const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
                const a = this.envHash(ix, iy), b = this.envHash(ix + 1, iy);
                const c = this.envHash(ix, iy + 1), d = this.envHash(ix + 1, iy + 1);
                return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
            };
            for (let gy = gy0; gy < gy1; gy++) {
                for (let gx = gx0; gx < gx1; gx++) {
                    // Position relative to the cloud (moves with it, smoothly).
                    const lx = (gx + 0.5) * cell - cx;
                    const ly = (gy + 0.5) * cell - cy;
                    const nx = lx / hw;
                    const ny = ly / hh;
                    const a = Math.atan2(ny, nx);
                    const edge = (0.8 + 0.1 * Math.sin(a * 3 + t * 0.6 + seed)
                        + 0.05 * Math.sin(a * 5 - t * 0.9 + seed * 2)) * breathe;
                    const rad = Math.hypot(nx, ny) / edge;
                    if (rad >= 1.1) continue;
                    const sx = lx / cell, sy = ly / cell;
                    const n1 = fogNoise(sx * 0.1 * fq + t * 1.2 + seed, sy * 0.1 * fq + t * 0.4);
                    const n2 = fogNoise(sx * 0.16 * fq - t * 0.9 + seed * 3, sy * 0.16 * fq - t * 0.7 + 40);
                    const n4 = fine > 0.35
                        ? fogNoise(sx * 0.35 * fq + t * 2 + seed * 7, sy * 0.18 * fq - t * 0.8 + 13) : 0.5;
                    const holes = fogNoise(sx * 0.04 - t * 0.25 + seed * 5, sy * 0.04 + t * 0.2 + 7);
                    const body = n1 * 0.6 + n2 * 0.4;
                    const detail = 1 - fine * 0.7 + fine * 0.7 * (n4 * 1.6 - 0.3);
                    const d = body * detail * (1.1 - rad) * 1.6
                        * Math.max(0, (holes - 0.25) * 1.8);
                    if (d < FOG_MIN_DENSITY) continue;
                    fills[d > 0.8 ? 2 : d > 0.5 ? 1 : 0].push(gx, gy);
                }
            }
            o._fogFillCache = { qcx, qcy, gx0, gx1, gy0, gy1, t, cell, seed, fills };
        }
        // Batched per density step: one fillStyle/alpha change each.
        const colors = [dark, base, light];
        const alphas = [0.14, 0.26, 0.42];
        ctx.save();
        for (let k = 0; k < 3; k++) {
            const f = fills[k];
            if (!f.length) continue;
            ctx.globalAlpha = alphaMul * alphas[k];
            ctx.fillStyle = colors[k];
            ctx.beginPath();
            for (let i = 0; i < f.length; i += 2) {
                const px = Math.round(f[i] * cell);
                const py = Math.round(f[i + 1] * cell);
                ctx.rect(px, py, Math.round((f[i] + 1) * cell) - px, Math.round((f[i + 1] + 1) * cell) - py);
            }
            ctx.fill();
        }
        ctx.restore();
    },
});
