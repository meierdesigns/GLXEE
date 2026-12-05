"use strict";

// RenderManager methods, split from render.js.
// Crystal silhouettes: facet count and radius scale (of the box) per shape variant.
const CRYSTAL_SHAPES = {
    gem:   { facets: 0, sx: 1,    sy: 1 },
    spire: { facets: 4, sx: 0.5,  sy: 1.05 },
    slab:  { facets: 6, sx: 1.05, sy: 0.55 },
    tri:   { facets: 3, sx: 1,    sy: 0.95 },
    shard: { facets: 5, sx: 0.62, sy: 1.0 }
};

extendClass(RenderManager, {
    /** Reflector: angled mirror in plate / wedge / gem form with a glowing reflective face. */
    drawReflector(ctx, o) {
        const cell = this.getCombatVoxelCell() || 2.5;
        const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
        const target = o.reflectAngle || 0;
        // Eased turn so steering reads as a motion, not a snap.
        o._visAngle = o._visAngle == null ? target : o._visAngle + (target - o._visAngle) * 0.25;
        const th = (o._visAngle * Math.PI) / 180;
        const cs = Math.cos(th), sn = Math.sin(th);
        const cx = o.x + o.width / 2, cy = o.y + o.height / 2;
        const L = Math.max(o.width, o.height) * 0.5;
        const shape = o.reflectShape || 'plate';
        const c0 = this.themeColor(['--color-highlight', '--color-text'], '#e8ffff');
        const c1 = this.themeColor(['--color-accent', '--color-secondary'], '#88ddff');
        const flash = o._steerFlash && Date.now() - o._steerFlash < 220;
        // Local frame: u along the mirror surface, v along its normal (v < 0 = reflective front).
        const inside = (u, v) => {
            if (shape === 'wedge') return Math.abs(u) <= L && v >= -L * 0.12 && v <= L * 0.5 * (1 - (u + L) / (2 * L)) + L * 0.12;
            if (shape === 'gem') return Math.abs(u) / L + Math.abs(v) / (L * 0.45) <= 1;
            if (shape === 'corner') {
                // Two arms meeting in a right angle (V), tip towards the back.
                const edge = -Math.abs(u) * 0.9 + L * 0.35;
                return Math.abs(u) <= L * 0.85 && Math.abs(v - edge) <= L * 0.16;
            }
            if (shape === 'dish') {
                // Concave bowl: ring segment opening to the reflective front.
                const dv = v + L * 0.3, d = Math.hypot(u, dv);
                return v >= -L * 0.3 && d <= L * 0.95 && d >= L * 0.62;
            }
            if (shape === 'dome') return u * u + v * v <= L * L * 0.72 && v <= L * 0.2;
            return Math.abs(u) <= L && Math.abs(v) <= L * 0.2;
        };
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        const R = Math.ceil(L * 1.5 / cell) * cell;
        const x0 = Math.floor((cx - R) / cell) * cell, y0 = Math.floor((cy - R) / cell) * cell;
        for (let py = y0; py < cy + R; py += cell) {
            for (let px = x0; px < cx + R; px += cell) {
                const dx = px + cell / 2 - cx, dy = py + cell / 2 - cy;
                const u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
                if (!inside(u, v)) continue;
                const front = v < -L * 0.05;
                ctx.globalAlpha = front ? 0.95 : 0.55;
                ctx.fillStyle = flash || (front && Math.sin(t * 4 + u * 0.4) > 0.6) ? '#ffffff' : (front ? c0 : c1);
                ctx.fillRect(px, py, cell, cell);
            }
        }
        // Exit direction hint for a shot coming from below (player fire): reflected ray stub.
        const nx = -sn, ny = cs;
        const rx = 2 * ny * ny - 1, ry = -2 * nx * ny; // up-vector (0,-1) reflected
        ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 5);
        ctx.fillStyle = c0;
        for (let k = 1; k <= 3; k++) {
            ctx.fillRect(Math.round((cx + rx * (L + k * cell * 1.6)) / cell) * cell, Math.round((cy + ry * (L + k * cell * 1.6)) / cell) * cell, cell, cell);
        }
        ctx.restore();
    },

    drawCrystalObstacle(ctx, obstacle) {
        const cell = this.getCombatVoxelCell();
        if (cell != null && cell > 0) {
            this.drawCrystalObstacleVoxel(ctx, obstacle, cell);
            return;
        }

        const x = obstacle.x;
        const y = obstacle.y;
        const w = obstacle.width;
        const h = obstacle.height;
        const cx = x + w / 2;
        const cy = y + h / 2;
        const mode = obstacle.opticalMode || 'prism';
        const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
        const rot = obstacle.rotation || 0;

        const c0 = this.themeColor(['--color-highlight', '--color-text'], '#e8ffff');
        const c1 = this.themeColor(['--color-accent', '--color-secondary'], '#88ddff');
        const c2 = this.themeColor(['--color-primary', '--color-particle'], '#aaffee');
        const c3 = this.themeColor(['--color-explosion', '--color-warning'], '#ffcc88');

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);

        const shp = CRYSTAL_SHAPES[obstacle.crystalShape] || CRYSTAL_SHAPES.gem;
        const facets = shp.facets || (mode === 'kaleidoscope' ? 6 : (mode === 'prism' ? 5 : 4));
        const rx = w * 0.48 * shp.sx;
        const ry = h * 0.48 * shp.sy;

        // Base crystal body
        ctx.beginPath();
        for (let i = 0; i < facets; i++) {
            const a = (Math.PI * 2 * i) / facets - Math.PI / 2;
            const px = Math.cos(a) * rx;
            const py = Math.sin(a) * ry;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = c1;
        ctx.globalAlpha = 0.22; // see-through glass body
        ctx.fill();

        // Facet wedges
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < facets; i++) {
            const a0 = (Math.PI * 2 * i) / facets - Math.PI / 2;
            const a1 = (Math.PI * 2 * (i + 1)) / facets - Math.PI / 2;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a0) * rx, Math.sin(a0) * ry);
            ctx.lineTo(Math.cos(a1) * rx, Math.sin(a1) * ry);
            ctx.closePath();
            const palette = [c0, c1, c2, c3];
            ctx.fillStyle = palette[i % palette.length];
            ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 3 + i);
            ctx.fill();
        }

        // Mirror glint
        if (mode === 'mirror' || mode === 'kaleidoscope') {
            ctx.globalCompositeOperation = 'source-over';
            ctx.strokeStyle = c0;
            ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 6);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(-rx * 0.6, -ry * 0.2);
            ctx.lineTo(rx * 0.5, ry * 0.15);
            ctx.stroke();
        }

        // Outer edge
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = c0;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < facets; i++) {
            const a = (Math.PI * 2 * i) / facets - Math.PI / 2;
            const px = Math.cos(a) * rx;
            const py = Math.sin(a) * ry;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        // Core spark
        ctx.fillStyle = c0;
        ctx.globalAlpha = 0.9;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
    },

    /** VOXEL: hard lattice crystal — no soft path fills / strokes. */
    drawCrystalObstacleVoxel(ctx, obstacle, cell) {
        const x = obstacle.x;
        const y = obstacle.y;
        const w = obstacle.width;
        const h = obstacle.height;
        const cx = x + w / 2;
        const cy = y + h / 2;
        const mode = obstacle.opticalMode || 'prism';
        const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
        const rot = obstacle.rotation || 0;
        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        const shp = CRYSTAL_SHAPES[obstacle.crystalShape] || CRYSTAL_SHAPES.gem;
        const facets = shp.facets || (mode === 'kaleidoscope' ? 6 : (mode === 'prism' ? 5 : 4));
        const rx = w * 0.48 * shp.sx;
        const ry = h * 0.48 * shp.sy;
        const c0 = this.themeColor(['--color-highlight', '--color-text'], '#e8ffff');
        const c1 = this.themeColor(['--color-accent', '--color-secondary'], '#88ddff');
        const c2 = this.themeColor(['--color-primary', '--color-particle'], '#aaffee');
        const c3 = this.themeColor(['--color-explosion', '--color-warning'], '#ffcc88');
        const palette = [c0, c1, c2, c3];

        const verts = [];
        for (let i = 0; i < facets; i++) {
            const a = (Math.PI * 2 * i) / facets - Math.PI / 2;
            const lx = Math.cos(a) * rx;
            const ly = Math.sin(a) * ry;
            verts.push({ x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos });
        }
        const inside = (px, py) => {
            let odd = false;
            for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
                const xi = verts[i].x;
                const yi = verts[i].y;
                const xj = verts[j].x;
                const yj = verts[j].y;
                if (((yi > py) !== (yj > py))
                    && (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi)) {
                    odd = !odd;
                }
            }
            return odd;
        };
        // Rotation can move the crystal's corners outside its unrotated box.
        // Rasterize the full rotated bounds so the shape stays centred instead
        // of being clipped on one side as it turns.
        const extentX = Math.sqrt((rx * cos) ** 2 + (ry * sin) ** 2);
        const extentY = Math.sqrt((rx * sin) ** 2 + (ry * cos) ** 2);
        const x0 = Math.floor((cx - extentX) / cell) * cell;
        const y0 = Math.floor((cy - extentY) / cell) * cell;
        const x1 = Math.ceil((cx + extentX) / cell) * cell;
        const y1 = Math.ceil((cy + extentY) / cell) * cell;
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        for (let py = y0; py < y1; py += cell) {
            for (let px = x0; px < x1; px += cell) {
                const mx = px + cell * 0.5;
                const my = py + cell * 0.5;
                if (!inside(mx, my)) continue;
                const dx = mx - cx;
                const dy = my - cy;
                const ang = Math.atan2(dy * cos - dx * sin, dx * cos + dy * sin);
                let fi = Math.floor(((ang + Math.PI / 2) / (Math.PI * 2)) * facets);
                fi = ((fi % facets) + facets) % facets;
                const edge = Math.hypot(dx, dy) > Math.min(rx, ry) * 0.72;
                ctx.fillStyle = edge ? c0 : palette[fi % palette.length];
                ctx.globalAlpha = edge ? 0.9 : 0.24; // transparent body, bright facet rim
                ctx.fillRect(px, py, cell, cell);
            }
        }
        // Core
        this.fillCombatRect(ctx, cx - cell, cy - cell, cell * 2, cell * 2, c0, 1);
        ctx.restore();
    },

    /** True if fog sits on the line of sight from player to entity. */
    isOccludedByFog(player, entity, fogList) {
        if (!player || !entity || !fogList || !fogList.length) return false;
        const ax = player.x + (player.width || 0) / 2;
        const ay = player.y + (player.height || 0) / 2;
        const bx = entity.x + (entity.width || 0) / 2;
        const by = entity.y + (entity.height || 0) / 2;
        for (let i = 0; i < fogList.length; i++) {
            const fog = fogList[i];
            if (!fog || fog === entity) continue;
            if (!this.segmentIntersectsAabb(ax, ay, bx, by, fog)) continue;
            const fogCx = fog.x + fog.width / 2;
            const fogCy = fog.y + fog.height / 2;
            const dFog = (fogCx - ax) * (fogCx - ax) + (fogCy - ay) * (fogCy - ay);
            const dEnt = (bx - ax) * (bx - ax) + (by - ay) * (by - ay);
            if (dFog < dEnt - 4) return true;
        }
        return false;
    },

    segmentIntersectsAabb(x1, y1, x2, y2, box) {
        const minX = box.x;
        const minY = box.y;
        const maxX = box.x + box.width;
        const maxY = box.y + box.height;
        const dx = x2 - x1;
        const dy = y2 - y1;
        let t0 = 0, t1 = 1, p, q, r;

        // Liang–Barsky clipping, expanded inline to avoid allocating the
        // four pair arrays for every obstacle/entity visibility check.
        p = -dx; q = x1 - minX;
        if (p === 0) { if (q < 0) return false; }
        else {
            r = q / p;
            if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
            else { if (r < t0) return false; if (r < t1) t1 = r; }
        }
        p = dx; q = maxX - x1;
        if (p === 0) { if (q < 0) return false; }
        else {
            r = q / p;
            if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
            else { if (r < t0) return false; if (r < t1) t1 = r; }
        }
        p = -dy; q = y1 - minY;
        if (p === 0) { if (q < 0) return false; }
        else {
            r = q / p;
            if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
            else { if (r < t0) return false; if (r < t1) t1 = r; }
        }
        p = dy; q = maxY - y1;
        if (p === 0) { if (q < 0) return false; }
        else {
            r = q / p;
            if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
            else { if (r < t0) return false; if (r < t1) t1 = r; }
        }
        return t0 <= t1;
    },

    // Calculate bullet lighting based on proximity to elements
    calculateBulletLighting(bullet) {
        // Reuse one result object per frame — avoids GC from hundreds of bullets.
        const out = this._lightOut || (this._lightOut = { intensity: 0, color: null });
        let maxIntensity = 0;
        // Same overlay colour for every bullet this frame — resolve once.
        const now = (typeof performance !== 'undefined') ? performance.now() : 0;
        if (this._lightColorSticky == null || (now - (this._lightColorAt || 0)) > 32) {
            this._lightColorSticky = this.getCurrentColorProfile();
            this._lightColorAt = now;
        }
        const lightingColor = this._lightColorSticky || 'var(--current-text)';
        const bx = bullet.x + bullet.width * 0.5;
        const by = bullet.y + bullet.height * 0.5;

        // Cache obstacle list once per frame (getObstacles can allocate).
        const frame = (typeof game !== 'undefined' && game && game.gameState)
            ? game.gameState.frameCount : now;
        if (this._lightObsFrame !== frame) {
            this._lightObsFrame = frame;
            this._lightObsList = (typeof obstacleManager !== 'undefined' && obstacleManager.getObstacles)
                ? obstacleManager.getObstacles()
                : null;
            this._lightEnemy = (typeof enemyManager !== 'undefined' && enemyManager.getEnemy)
                ? enemyManager.getEnemy() : null;
            this._lightPlayer = (typeof playerManager !== 'undefined' && playerManager.getPosition)
                ? playerManager.getPosition() : null;
        }

        let source = this._lightEnemy;
        if (source) {
            const dx = bx - (source.x + source.width * 0.5);
            const dy = by - (source.y + source.height * 0.5);
            const d2 = dx * dx + dy * dy;
            if (d2 < 1600) maxIntensity = ((40 - Math.sqrt(d2)) / 40) * 0.8;
        }

        const obstacles = this._lightObsList;
        if (obstacles && obstacles.length && maxIntensity < 0.8) {
            for (let i = 0; i < obstacles.length; i++) {
                source = obstacles[i];
                if (!source) continue;
                if (maxIntensity >= 0.6) break;
                const dx = bx - (source.x + source.width * 0.5);
                const dy = by - (source.y + source.height * 0.5);
                const d2 = dx * dx + dy * dy;
                if (d2 < 900) {
                    const intensity = ((30 - Math.sqrt(d2)) / 30) * 0.6;
                    if (intensity > maxIntensity) maxIntensity = intensity;
                }
            }
        }

        source = this._lightPlayer;
        if (source && maxIntensity < 0.7) {
            const dx = bx - (source.x + source.width * 0.5);
            const dy = by - (source.y + source.height * 0.5);
            const d2 = dx * dx + dy * dy;
            if (d2 < 1225) {
                const intensity = ((35 - Math.sqrt(d2)) / 35) * 0.7;
                if (intensity > maxIntensity) maxIntensity = intensity;
            }
        }

        out.intensity = maxIntensity;
        out.color = lightingColor;
        return out;
    },

    // Calculate distance between two objects
    calculateDistance(obj1, obj2) {
        const dx = (obj1.x + obj1.width / 2) - (obj2.x + obj2.width / 2);
        const dy = (obj1.y + obj1.height / 2) - (obj2.y + obj2.height / 2);
        return Math.sqrt(dx * dx + dy * dy);
    },

    /**
     * How strongly the shield should show (0..1) based on nearby threats.
     * Soft ease-in: faint at range, full when close.
     * Default (player): enemy shots, reflected shots, obstacles.
     */
    getShieldThreatProximity(entity, options) {
        if (!entity) return 0;
        const opts = options || {};
        const radius = opts.radius != null ? opts.radius : 72;
        const mode = opts.mode || 'player';
        let best = 0;
        const r2 = radius * radius;
        const ex = entity.x + entity.width * 0.5;
        const ey = entity.y + entity.height * 0.5;
        const consider = (obj) => {
            if (!obj || best >= 0.999) return;
            const dx = ex - (obj.x + obj.width * 0.5);
            const dy = ey - (obj.y + obj.height * 0.5);
            const d2 = dx * dx + dy * dy;
            if (d2 >= r2) return;
            const d = Math.sqrt(d2);
            const t = 1 - (d / radius);
            // Smoothstep ease-in for a soft fade
            const fade = t * t * (3 - 2 * t);
            if (fade > best) best = fade;
        };
        const scanList = (list, reflectedOnly) => {
            if (!list) return;
            for (let i = 0; i < list.length; i++) {
                const b = list[i];
                if (reflectedOnly && !(b && b.reflected)) continue;
                consider(b);
                if (best >= 0.999) return;
            }
        };

        if (typeof bulletManager !== 'undefined') {
            if (mode === 'player') {
                if (bulletManager.getEnemyBullets) scanList(bulletManager.getEnemyBullets(), false);
                if (bulletManager.getBullets) scanList(bulletManager.getBullets(), true);
            } else if (mode === 'enemy') {
                if (bulletManager.getBullets) scanList(bulletManager.getBullets(), false);
                if (bulletManager.getEnemyBullets) scanList(bulletManager.getEnemyBullets(), true);
            }
        }

        if (opts.obstacles !== false
            && typeof obstacleManager !== 'undefined'
            && obstacleManager.getObstacles) {
            const obstacles = obstacleManager.getObstacles();
            for (let i = 0; i < obstacles.length; i++) {
                const o = obstacles[i];
                if (o && o.isFog) continue;
                consider(o);
                if (best >= 0.999) break;
            }
        }
        return best;
    },

    // Get current color profile from color manager
    getCurrentColorProfile() {
        if (typeof colorManager !== 'undefined') {
            return colorManager.getCurrentOverlayColor();
        }
        return 'var(--current-text)'; // Default white
    },
});
