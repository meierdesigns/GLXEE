"use strict";

// RenderManager members, continued from core.js (kept under ~500 lines per file).
extendClass(RenderManager, {
    /**
     * Solid (non-fog) obstacles for one canyon depth:
     * 'under' = behind walls, 'over' = in front (default).
     */
    drawSolidObstacles(ctx, fogList, player, depth) {
        if (typeof obstacleManager === 'undefined' || !obstacleManager.getObstacles) return;
        const wantUnder = depth === 'under';
        const obstacles = obstacleManager.getObstacles();
        for (let i = 0; i < obstacles.length; i++) {
            const obstacle = obstacles[i];
            if (!obstacle || obstacle.isFog) continue;
            const under = obstacle.wallDepth === 'under';
            if (wantUnder ? !under : under) continue;
            if (this.isOccludedByFog(player, obstacle, fogList)) continue;
            this.drawObstacleSprite(ctx, obstacle);
        }
    },
    drawObstacleSprite(ctx, obstacle) {
        if (!obstacle || typeof graphicsManager === 'undefined') return;
        // Avoid baking/drawing scenery that is wholly outside the playfield.
        // This is especially useful for voxel crystals, whose sprite path
        // rasterizes each lattice cell every frame.
        const fw = this._fieldW || (ctx.canvas && ctx.canvas.width) || 240;
        const fh = this._fieldH || (ctx.canvas && ctx.canvas.height) || 300;
        const margin = obstacle.isFog
            ? Math.max(12, Math.max(obstacle.width || 0, obstacle.height || 0) * 0.15 + 4)
            : 12;
        if (obstacle.x + obstacle.width < -margin || obstacle.x > fw + margin
            || obstacle.y + obstacle.height < -margin || obstacle.y > fh + margin) return;
        if (obstacle.isCrate && obstacleManager.drawCrate) {
            obstacleManager.drawCrate(ctx, obstacle);
            return;
        }
        if (obstacle.kind === 'reflector' && this.drawReflector) {
            this.drawReflector(ctx, obstacle);
            return;
        }
        // Functional obstacles get their own baked look (see bakeObstacleImage).
        if (obstacle.kind === 'prism' || obstacle.kind === 'bulwark') {
            this.drawHiResObstacle(ctx, obstacle, false);
            return;
        }
        const spriteName = obstacle.sprite
            || (obstacle.isFog ? 'fog'
                : (obstacle.kind === 'crystal' || obstacle.opticalMode === 'mirror'
                    || obstacle.opticalMode === 'prism' || obstacle.opticalMode === 'kaleidoscope')
                    ? 'crystal'
                    : (obstacle.reflectsShots ? 'shield' : 'obstacle'));
        const lightingIntensity = obstacle.lightIntensity || 0;
        const lightingColor = obstacle.lightColor || 'var(--current-text-secondary)';
        const sprite = graphicsManager.getSprite(spriteName)
            || graphicsManager.getSprite(obstacle.reflectsShots ? 'shield' : 'obstacle');
        const alpha = obstacle.opacity != null ? obstacle.opacity : 1;
        ctx.save();
        if (alpha < 1) ctx.globalAlpha = alpha;
        const isCrystal = spriteName === 'crystal' || obstacle.kind === 'crystal'
            || obstacle.opticalMode === 'mirror' || obstacle.opticalMode === 'prism'
            || obstacle.opticalMode === 'kaleidoscope';
        if (obstacle.isFog) {
            this.drawAnimatedFog(ctx, obstacle);
        } else if (!isCrystal) {
            // Every solid obstacle (incl. planet-specific sprite names) gets
            // the same hi-res look so nothing renders as chunky pixels.
            this.drawHiResObstacle(ctx, obstacle,
                !!obstacle.reflectsShots);
        } else if (!isCrystal && sprite && spriteName !== 'crystal') {
            graphicsManager.drawSprite(
                ctx, sprite,
                obstacle.x, obstacle.y, obstacle.width, obstacle.height,
                lightingIntensity, lightingColor
            );
        } else if (spriteName === 'crystal' || obstacle.kind === 'crystal'
            || obstacle.opticalMode === 'mirror' || obstacle.opticalMode === 'prism'
            || obstacle.opticalMode === 'kaleidoscope') {
            this.drawCrystalObstacle(ctx, obstacle);
        } else if (sprite) {
            graphicsManager.drawSprite(
                ctx, sprite,
                obstacle.x, obstacle.y, obstacle.width, obstacle.height,
                lightingIntensity, lightingColor
            );
        }
        ctx.restore();
    },
    /**
     * Asteroids and shield plates as pixel art on a finer grid than the old
     * 6×8 sprites (OBSTACLE_ART_DENSITY art pixels per logical pixel). Each
     * obstacle bakes its own shape once; it is drawn unrotated and snapped to
     * the art grid so every pixel stays axis-aligned and equally sized.
     */
    drawHiResObstacle(ctx, obstacle, isShield) {
        let img = obstacle._hiRes;
        if (!img || img._w !== obstacle.width || img._h !== obstacle.height) {
            img = this.bakeObstacleImage(obstacle, isShield);
            obstacle._hiRes = img;
        }
        // Snap to combat lattice in VOXEL; whole px otherwise.
        const cell = this.getCombatVoxelCell();
        let x = obstacle.x;
        let y = obstacle.y;
        let dw = obstacle.width;
        let dh = obstacle.height;
        if (cell) {
            x = Math.round(x / cell) * cell;
            y = Math.round(y / cell) * cell;
            dw = Math.max(cell, Math.round(dw / cell) * cell);
            dh = Math.max(cell, Math.round(dh / cell) * cell);
        } else {
            x = Math.round(x);
            y = Math.round(y);
        }
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        const glass = obstacle.kind === 'prism';
        if (glass) ctx.globalAlpha = 0.5; // prisms are see-through crystal
        const rotating = !!obstacle.reflectsShots || obstacle.kind === 'prism' || obstacle.kind === 'bulwark';
        if (rotating) {
            ctx.save();
            ctx.translate(x + dw / 2, y + dh / 2);
            ctx.rotate(obstacle.rotation || 0);
            ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
            ctx.restore();
        } else ctx.drawImage(img, x, y, dw, dh);
        if (glass) ctx.globalAlpha = 1;
        if (isShield && obstacle.reflectsShots) {
            // Polished mirror plate: a bright glint sweeps across it.
            const ph = (((performance.now ? performance.now() : Date.now()) / 1600) + (obstacle.x + obstacle.y) * 0.013) % 1.6;
            ctx.save();
            ctx.translate(x + dw / 2, y + dh / 2);
            ctx.rotate(obstacle.rotation || 0);
            ctx.beginPath();
            ctx.rect(-dw / 2, -dh / 2, dw, dh);
            ctx.clip();
            ctx.globalCompositeOperation = 'lighter';
            const gx = -dw * 0.5 + ph * dw * 1.6;
            const g = ctx.createLinearGradient(gx, -dh / 2, gx + dw * 0.35, dh / 2);
            g.addColorStop(0, 'rgba(255,255,255,0)');
            g.addColorStop(0.5, 'rgba(255,255,255,0.75)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(-dw / 2, -dh / 2, dw, dh);
            ctx.strokeStyle = 'rgba(220,245,255,0.8)';
            ctx.lineWidth = 1;
            ctx.strokeRect(-dw / 2 + 0.5, -dh / 2 + 0.5, dw - 1, dh - 1);
            ctx.restore();
        }
        const li = obstacle.lightIntensity || 0;
        if (li > 0) {
            // Bullet light tints the rock's own pixels.
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = Math.min(0.6, li * 0.45);
            if (rotating) {
                ctx.save();
                ctx.translate(x + dw / 2, y + dh / 2);
                ctx.rotate(obstacle.rotation || 0);
                ctx.drawImage(this.tintedObstacleImage(img, this.resolveCss(obstacle.lightColor, '#88ffcc')),
                    -dw / 2, -dh / 2, dw, dh);
                ctx.restore();
            } else {
                ctx.drawImage(this.tintedObstacleImage(img, this.resolveCss(obstacle.lightColor, '#88ffcc')),
                    x, y, dw, dh);
            }
        }
        ctx.restore();
    },
    tintedObstacleImage(img, color) {
        if (img._tint && img._tintColor === color) return img._tint;
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        x.globalCompositeOperation = 'source-in';
        x.fillStyle = color;
        x.fillRect(0, 0, c.width, c.height);
        img._tint = c;
        img._tintColor = color;
        return c;
    },
    /** Lighten (amt > 0) or darken (amt < 0) a hex/rgb colour. */
    shadeColor(color, amt) {
        let r = 128, g = 128, b = 128;
        const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color).trim());
        if (hex) {
            let v = hex[1];
            if (v.length === 3) v = v.split('').map((ch) => ch + ch).join('');
            r = parseInt(v.slice(0, 2), 16);
            g = parseInt(v.slice(2, 4), 16);
            b = parseInt(v.slice(4, 6), 16);
        } else {
            const m = String(color).match(/(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
            if (m) { r = +m[1]; g = +m[2]; b = +m[3]; }
        }
        const t = amt < 0 ? 0 : 255;
        const p = Math.abs(amt);
        const f = (v) => Math.round(v + (t - v) * p);
        return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
    },
});
