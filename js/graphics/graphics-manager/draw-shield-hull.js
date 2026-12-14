"use strict";

// GraphicsManager methods, split from graphics-manager.js.
extendClass(GraphicsManager, {
    /**
     * A shield that can break: `st` = { broken, at (ms) }. Broken it bursts into shards and is gone;
     * back again it builds up from the stern. `now` in the same clock as `st.at`.
     */
    drawShieldLife(ctx, box, ratio, model, st, now, opts) {
        const k = st && st.at != null ? (now - st.at) / 600 : 1;
        if (st && st.broken) {
            if (k >= 1) return;
            const pad = 16, w = Math.ceil(box.width) + pad * 2, h = Math.ceil(box.height) + pad * 2;
            const cv = this._shieldShardCanvas || (this._shieldShardCanvas = document.createElement('canvas'));
            cv.width = w; cv.height = h;
            this.drawShieldHull(cv.getContext('2d'), Object.assign({}, box, { x: pad, y: pad }), 1, false, model);
            const n = 4, tw = w / n, th = h / n;
            ctx.save();
            ctx.globalAlpha *= 1 - k;
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < n; j++) {
                    const dx = (i - (n - 1) / 2) * 9 * k, dy = (j - (n - 1) / 2) * 9 * k + 10 * k * k;   // apart, then falling
                    ctx.drawImage(cv, i * tw, j * th, tw, th, Math.round(box.x - pad + i * tw + dx), Math.round(box.y - pad + j * th + dy), tw, th);
                }
            }
            ctx.restore();
            return;
        }
        ctx.save();
        if (k < 1) {
            const reach = box.height + 20;
            ctx.beginPath();
            ctx.rect(box.x - 20, box.y + box.height + 10 - reach * k, box.width + 40, reach * k);
            ctx.clip();
            ctx.globalAlpha *= (Math.floor(k * 14) % 2) ? 0.55 : 1;       // flickers while it forms
        }
        this.drawShieldHull(ctx, box, k < 1 ? 1 : ratio, false, model, opts || null);
        ctx.restore();
    },
    /**
     * Draw an energy-shield outline that follows the ship silhouette.
     * Built on the ship's own voxel grid (detected from its silhouette): one
     * voxel of gap, rim one voxel thick, so it has the ship's resolution.
     * Color follows the shield type (entity.shieldColor, else the type of its faction).
     * @param {CanvasRenderingContext2D} ctx
     * @param {object} entity - { x, y, width, height }
     * @param {number} ratio - visibility 0..1 (proximity fade × shield strength)
     * @param {boolean} [flip] - enemy orientation
     * @param {object} [model] - optional ship model override
     * @param {object} [opts] - optional { thick, pulse, silhouette: canvas, silhouetteFlip };
     *   a silhouette is wrapped instead of the rendered ship model (menu preview sprites).
     */
    drawShieldHull(ctx, entity, ratio, flip = false, model = null, opts = null) {
        if (!ctx || !entity || !(ratio > 0.01)) return;
        // Gap and rim in voxels (px values only size the padding; the ship's
        // voxel is at most MAX_CELL px here). Prefer the shared combat lattice.
        const sharedCell = (typeof window !== 'undefined' && window.combatVoxels && window.combatVoxels.cell)
            ? window.combatVoxels.cell()
            : null;
        // Whole px only: detectShieldVoxelGrid sizes an array with it (a fractional or NaN cell threw RangeError).
        const MAX_CELL = sharedCell > 0 && isFinite(sharedCell) ? Math.max(1, Math.ceil(sharedCell)) : 8;
        const gapCells = 1;  // freiraum between hull and shield rim
        // One voxel thin, hugging the hull; only a charge shot swells it.
        const thickCells = opts && opts.thick ? Math.max(2, Math.round(opts.thick / 2) + 1) : 1;
        const pulse = (opts && opts.pulse != null) ? opts.pulse : 1;
        // Euclidean dilation wraps the silhouette; Chebyshev looked like a padded box.
        const DIST_MODE = 'eu';
        const maxR = (gapCells + thickCells) * MAX_CELL;
        const ew = Math.max(1, Math.ceil(entity.width));
        const eh = Math.max(1, Math.ceil(entity.height));
        const shipModel = model
            || (flip ? this.currentEnemyModel : this.currentPlayerModel);
        const mw = Math.max(ew, Math.ceil((shipModel && shipModel.width) || ew));
        const mh = Math.max(eh, Math.ceil((shipModel && shipModel.height) || eh));
        // Extra bleed: cover-fill sprite overhang + thruster/aura pixels outside entity box
        const bleed = 8;
        const overX = Math.max(0, Math.ceil((mw - ew) / 2));
        const overY = Math.max(0, Math.ceil((mh - eh) / 2));
        const padX = maxR + 1 + overX + bleed;
        const padY = maxR + 1 + overY + bleed;
        const w = ew + padX * 2;
        const h = eh + padY * 2;
        // Faction enemies are drawn from the entity's faction/class, not from
        // the legacy model: key the cache on that so each keeps its own rim.
        const factionSig = flip && entity.faction
            ? '|' + entity.faction + ':' + (entity.enemyClass || '') + ':' + (entity.tier || entity.level || '') + ':' + (entity.type || '') + ':' + (entity.hullSeed || 0)
            : '';
        const modelId = ((shipModel && (shipModel.id || shipModel.name)) || 'ship') + factionSig;
        const layoutSig = this.getShieldLayoutSignature(shipModel);
        const silhouette = opts && opts.silhouette;
        if (silhouette && !silhouette._shieldId) silhouette._shieldId = (this._shieldSilhouetteSeq = (this._shieldSilhouetteSeq || 0) + 1);
        // Voidborn grow their shield: a living membrane that breathes in eight frames.
        const organic = String((flip ? entity.faction : (shipModel && shipModel.faction) || entity.faction) || '').toLowerCase() === 'voidborn';
        const thin = !(opts && opts.thick);
        const frame = organic ? Math.floor(Date.now() / 150) % 8 : 0;
        const cacheKey = (organic ? 'org' + frame + '|' : '') + (silhouette ? 's' + silhouette._shieldId + (opts.silhouetteFlip ? 'f|' : '|') : '') + modelId + '|' + ew + 'x' + eh + '|g' + gapCells + 't' + thickCells
            + '|p' + padX + 'x' + padY + '|' + (flip ? 1 : 0) + '|' + layoutSig + '|' + String((shipModel && shipModel.previewSig) || '') + '|' + DIST_MODE;

        let rim = this._shieldHullCache[cacheKey];
        if (!rim) {
            const off = document.createElement('canvas');
            off.width = w;
            off.height = h;
            const octx = off.getContext('2d');
            if (!octx) return;
            octx.imageSmoothingEnabled = false;

            // Carry faction / class / tier so the baked silhouette is the ship
            // actually drawn (without them every enemy baked as the default hull).
            const ghost = {
                x: padX, y: padY, width: entity.width, height: entity.height,
                faction: entity.faction, enemyClass: entity.enemyClass,
                tier: entity.tier, level: entity.level, type: entity.type, hullSeed: entity.hullSeed,
                // Same livery variant as the ship itself (enemy-variants.js).
                variantSeed: entity.variantSeed != null ? entity.variantSeed : 0,
                champion: entity.champion, renegade: entity.renegade, renegadeColor: entity.renegadeColor
            };
            const prevPlayer = this.currentPlayerModel;
            const prevEnemy = this.currentEnemyModel;
            const prevBake = this._shieldSilhouetteBake;
            this._shieldSilhouetteBake = true;
            if (model) {
                if (flip) this.currentEnemyModel = model;
                else this.currentPlayerModel = model;
            }
            if (silhouette) {
                octx.save();
                if (opts.silhouetteFlip) {
                    octx.translate(0, padY * 2 + silhouette.height);
                    octx.scale(1, -1);
                }
                octx.drawImage(silhouette, padX, padY);
                octx.restore();
            } else if (flip) this.renderEnemyShip(octx, ghost, 1);
            else this.renderPlayerShip(octx, ghost, 1);
            this.currentPlayerModel = prevPlayer;
            this.currentEnemyModel = prevEnemy;
            this._shieldSilhouetteBake = prevBake;

            const src = octx.getImageData(0, 0, w, h);
            const sd = src.data;
            const out = octx.createImageData(w, h);
            const od = out.data;
            const opaque = (x, y) => {
                if (x < 0 || y < 0 || x >= w || y >= h) return false;
                return sd[(y * w + x) * 4 + 3] > 40;
            };
            // Ship voxel size + grid offset, so the rim uses the same pixels.
            const grid = this.detectShieldVoxelGrid(sd, w, h, MAX_CELL);
            // Rim runs on half the ship voxel (min 2 px): same gap to the
            // hull, but finer steps and a thinner rim than the hull pixels.
            const shipCell = grid.cell;
            const c = shipCell >= 4 ? Math.ceil(shipCell / 2) : shipCell;
            const sub = shipCell / c;
            grid.ox = grid.ox % c;
            grid.oy = grid.oy % c;
            const gx0 = grid.ox - Math.ceil(grid.ox / c) * c; // first column start (<= 0)
            const gy0 = grid.oy - Math.ceil(grid.oy / c) * c;
            const cols = Math.ceil((w - gx0) / c);
            const rows = Math.ceil((h - gy0) / c);
            // Voxel occupied if any of its pixels is.
            const occ = new Uint8Array(cols * rows);
            for (let y = 0; y < h; y++) {
                const r = Math.floor((y - gy0) / c);
                for (let x = 0; x < w; x++) {
                    if (opaque(x, y)) occ[r * cols + Math.floor((x - gx0) / c)] = 1;
                }
            }
            const gapFine = Math.max(1, Math.round(gapCells * sub));
            const R = gapFine + thickCells;
            const gap2 = gapFine * gapFine;
            const R2 = R * R;
            const search = organic ? 6 : Math.ceil(R);
            // Middle of the hull, for the angle the membrane's lobes and pods are placed by.
            let sx = 0, sy = 0, n = 0;
            for (let i = 0; i < occ.length; i++) if (occ[i]) { sx += i % cols; sy += (i / cols) | 0; n++; }
            const mx = sx / Math.max(1, n), my = sy / Math.max(1, n), turn = frame * Math.PI / 4;
            const put = (q, r, alpha) => {
                for (let y = Math.max(0, gy0 + r * c); y < Math.min(h, gy0 + (r + 1) * c); y++) {
                    for (let x = Math.max(0, gx0 + q * c); x < Math.min(w, gx0 + (q + 1) * c); x++) {
                        const i = (y * w + x) * 4;
                        od[i] = od[i + 1] = od[i + 2] = 255;
                        od[i + 3] = Math.max(od[i + 3], alpha);
                    }
                }
            };
            // Cells to the nearest hull cell, counted in straight steps: an exact, unbroken contour.
            const steps = (q, r) => {
                let best = 99;
                for (let dy = -search; dy <= search; dy++) {
                    const rr = r + dy;
                    if (rr < 0 || rr >= rows) continue;
                    for (let dx = -search; dx <= search; dx++) {
                        const qq = q + dx;
                        if (qq >= 0 && qq < cols && occ[rr * cols + qq]) best = Math.min(best, Math.abs(dx) + Math.abs(dy));
                    }
                }
                return best;
            };
            if (thin || organic) {
                for (let r = 0; r < rows; r++) {
                    for (let q = 0; q < cols; q++) {
                        if (occ[r * cols + q]) continue;
                        const d = steps(q, r);
                        if (!organic) { if (d === 2) put(q, r, 235); continue; }
                        const a = Math.atan2(r - my, q - mx);
                        const skin = 2 + (Math.sin(a * 7 + turn) + 0.6 * Math.sin(a * 3 - turn) > 0.45 ? 1 : 0);
                        const pod = Math.sin(a * 5 - turn / 2) > 0.93;
                        const vein = ((q * 7 + r * 13 + frame) % 11) === 0;
                        if (d === skin) put(q, r, pod ? 255 : 220);
                        else if (d > 1 && d < skin) put(q, r, vein ? 190 : 110);        // membrane with veins
                        else if (d === 1 && vein) put(q, r, 90);                        // roots on the hull
                        else if (pod && d <= skin + 2 && d > skin) put(q, r, d === skin + 1 ? 255 : 130);   // spore pods
                    }
                }
            } else
            for (let r = 0; r < rows; r++) {
                for (let q = 0; q < cols; q++) {
                    if (occ[r * cols + q]) continue;
                    let minD2 = R2 + 1;
                    for (let dy = -search; dy <= search; dy++) {
                        const rr = r + dy;
                        if (rr < 0 || rr >= rows) continue;
                        const dy2 = dy * dy;
                        for (let dx = -search; dx <= search; dx++) {
                            const qq = q + dx;
                            if (qq < 0 || qq >= cols || !occ[rr * cols + qq]) continue;
                            const d2 = dx * dx + dy2;
                            if (d2 < minD2) minD2 = d2;
                        }
                    }
                    // Soft energy shell: just outside the hull gap, rounded by Euclidean metric.
                    if (minD2 <= gap2 || minD2 > R2) continue;
                    const dist = Math.sqrt(minD2);
                    const edge = (dist - gapFine) / Math.max(0.001, R - gapFine);
                    // Peak in the middle of the rim so it reads as a wrap, not a hard box edge.
                    const a = Math.max(0.75, Math.sin(Math.max(0, Math.min(1, edge)) * Math.PI));
                    const alpha = Math.round(255 * a);
                    const x0 = Math.max(0, gx0 + q * c);
                    const y0 = Math.max(0, gy0 + r * c);
                    const x1 = Math.min(w, gx0 + (q + 1) * c);
                    const y1 = Math.min(h, gy0 + (r + 1) * c);
                    for (let y = y0; y < y1; y++) {
                        for (let x = x0; x < x1; x++) {
                            const i = (y * w + x) * 4;
                            od[i] = 255;
                            od[i + 1] = 255;
                            od[i + 2] = 255;
                            od[i + 3] = Math.max(od[i + 3], alpha);
                        }
                    }
                }
            }
            octx.putImageData(out, 0, 0);
            rim = off;
            const sk = Object.keys(this._shieldHullCache);
            if (sk.length > 96) {
                for (let i = 0; i < 8; i++) delete this._shieldHullCache[sk[i]];
            }
            this._shieldHullCache[cacheKey] = rim;
        }

        const themeColor = entity.shieldColor || shieldTypeForFaction(entity.faction).color;

        if (!this._shieldTintCanvas) {
            this._shieldTintCanvas = document.createElement('canvas');
        }
        const tint = this._shieldTintCanvas;
        if (tint.width !== w) tint.width = w;
        if (tint.height !== h) tint.height = h;
        const tctx = tint.getContext('2d');
        if (!tctx) return;
        tctx.clearRect(0, 0, w, h);
        tctx.globalCompositeOperation = 'source-over';
        tctx.drawImage(rim, 0, 0);
        tctx.globalCompositeOperation = 'source-in';
        tctx.fillStyle = themeColor;
        tctx.fillRect(0, 0, w, h);
        tctx.globalCompositeOperation = 'source-over';

        // A raised shield is always clearly visible; proximity / strength only add to it.
        const vis = Math.max(0, Math.min(1, ratio)) * Math.max(0.2, Math.min(1.2, pulse));
        // The ship is centred on its box and rounded to whole pixels: round the rim the same way.
        let x = Math.round(entity.x) - padX;
        let y = Math.round(entity.y) - padY;
        if (!flip && !silhouette && shipModel && shipModel.width && shipModel.height) {
            const ds = Math.max(0.25, Math.min(entity.width / shipModel.width, entity.height / shipModel.height));
            const offX = (shipModel.width * ds - entity.width) / 2, offY = (shipModel.height * ds - entity.height) / 2;
            x = Math.round(entity.x - offX) - Math.round(padX - offX);
            y = Math.round(entity.y - offY) - Math.round(padY - offY);
        }
        if (!this._shieldEdgeCanvas) this._shieldEdgeCanvas = document.createElement('canvas');
        const edgeCv = this._shieldEdgeCanvas;
        if (edgeCv.width !== w) edgeCv.width = w;
        if (edgeCv.height !== h) edgeCv.height = h;
        const ectx = edgeCv.getContext('2d');
        ectx.globalCompositeOperation = 'source-over';
        ectx.clearRect(0, 0, w, h);
        ectx.drawImage(rim, 0, 0);
        ectx.globalCompositeOperation = 'source-in';
        ectx.fillStyle = '#05060a';
        ectx.fillRect(0, 0, w, h);
        ctx.save();
        const outer = ctx.globalAlpha;
        ctx.globalAlpha = outer * Math.min(1, 0.65 + 0.35 * vis);
        // Dark outline first, then the coloured rim with its glow.
        [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => ctx.drawImage(edgeCv, x + dx, y + dy));
        ctx.shadowColor = themeColor;
        ctx.shadowBlur = 2 + 2 * Math.min(1, vis);                   // a hint of glow, not a halo
        ctx.drawImage(tint, x, y);
        ctx.restore();
    },

    // Get available enemy ship types
    /**
     * Voxel size of a baked ship silhouette: the most common short run of
     * opaque / empty pixels along rows and columns, plus where the grid
     * starts (mode of run starts modulo the size). Falls back to 1 px.
     */
    detectShieldVoxelGrid(sd, w, h, maxCell) {
        const a = (x, y) => sd[(y * w + x) * 4 + 3] > 40;
        const hist = new Array(maxCell + 1).fill(0);
        const startsX = [];
        const startsY = [];
        for (let y = 0; y < h; y++) {
            let run = 0;
            for (let x = 0; x <= w; x++) {
                const on = x < w && a(x, y);
                const prev = x > 0 && a(x - 1, y);
                if (x > 0 && (x === w || on !== prev)) {
                    if (run <= maxCell) hist[run]++;
                    if (x < w) startsX.push(x);
                    run = 0;
                }
                run++;
            }
        }
        for (let x = 0; x < w; x++) {
            let run = 0;
            for (let y = 0; y <= h; y++) {
                const on = y < h && a(x, y);
                const prev = y > 0 && a(x, y - 1);
                if (y > 0 && (y === h || on !== prev)) {
                    if (run <= maxCell) hist[run]++;
                    if (y < h) startsY.push(y);
                    run = 0;
                }
                run++;
            }
        }
        const total = hist.reduce((s, n) => s + n, 0);
        let cell = 1;
        for (let l = 1; l <= maxCell; l++) {
            if (hist[l] >= total * 0.12) { cell = l; break; }
        }
        const modeMod = (arr) => {
            const m = new Array(cell).fill(0);
            arr.forEach((v) => { m[v % cell]++; });
            return m.indexOf(Math.max.apply(null, m));
        };
        return { cell, ox: cell > 1 ? modeMod(startsX) : 0, oy: cell > 1 ? modeMod(startsY) : 0 };
    },

    getAvailableEnemyShips() {
        if (this.shipAssetLoader && this.shipAssetLoader.isLoaded()) {
            return this.shipAssetLoader.getEnemyShips();
        } else {
            return this.shipModels.getAvailableShips().filter(type => type.startsWith('enemy'));
        }
    },

    drawSprite(ctx, sprite, x, y, width, height, lightingIntensity = 0, lightingColor = 'var(--current-text)', overlayColor = null, overlayIntensity = 0) {
        if (!sprite) return;

        const pixelWidth = width / sprite[0].length;
        const pixelHeight = height / sprite.length;
        const resolve = (c) => this.colorPalette.resolveCssColor(c);

        // Use global overlay settings if not specified
        const finalOverlayColor = resolve(overlayColor || globalOverlayColor);
        const finalOverlayIntensity = overlayIntensity > 0 ? overlayIntensity : globalOverlayIntensity;
        const resolvedLighting = resolve(lightingColor);

        for (let row = 0; row < sprite.length; row++) {
            for (let col = 0; col < sprite[row].length; col++) {
                const colorIndex = sprite[row][col];
                let color = this.colorPalette.getColor(colorIndex);

                if (color !== 'transparent') {
                    // Apply lighting effect if present
                    if (lightingIntensity > 0) {
                        color = this.colorPalette.applyLighting(color, lightingIntensity, resolvedLighting);
                    }

                    // Apply color overlay if present
                    if (finalOverlayColor && finalOverlayIntensity > 0) {
                        color = this.colorPalette.applyColorOverlay(color, finalOverlayColor, finalOverlayIntensity);
                    }

                    ctx.fillStyle = color;
                    const left = Math.floor(x + col * pixelWidth);
                    const top = Math.floor(y + row * pixelHeight);
                    const right = Math.ceil(x + (col + 1) * pixelWidth);
                    const bottom = Math.ceil(y + (row + 1) * pixelHeight);
                    ctx.fillRect(left, top, right - left, bottom - top);
                }
            }
        }
    },

    getSprite(name) {
        // First try to get from sprite factory (programmatic sprites)
        let sprite = this.spriteFactory.getSprite(name);

        // If not found, try to get from sprite loader (loaded PNG files)
        if (!sprite && typeof window !== 'undefined' && window.spriteLoader) {
            sprite = window.spriteLoader.getSprite(name);
        }

        return sprite;
    },

    // Global overlay functions
    setOverlayColor(color) {
        globalOverlayColor = color;
    },

    setOverlayIntensity(intensity) {
        globalOverlayIntensity = Math.max(0, Math.min(1, intensity));
    },

    getOverlayColor() {
        return globalOverlayColor;
    },

    getOverlayIntensity() {
        return globalOverlayIntensity;
    },

    // Create Game Boy style background patterns
    createBackgroundPattern(ctx, width, height) {
        // Fill with darkest green
        ctx.fillStyle = this.colorPalette.getPalette().black;
        ctx.fillRect(0, 0, width, height);

        // Add subtle grid pattern
        ctx.fillStyle = this.colorPalette.getPalette().dark;
        for (let x = 0; x < width; x += 8) {
            for (let y = 0; y < height; y += 8) {
                if ((x + y) % 16 === 0) {
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
    },

    updateParticles() {
        this.particleSystem.update();
    },

    renderParticles(ctx) {
        this.particleSystem.render(ctx);
    },

    renderColorOverlay(ctx, width, height) {
        if (!this.colorOverlay.enabled) return;

        // Save context state
        ctx.save();

        // Create additive color overlay
        ctx.globalCompositeOperation = 'screen'; // Additive blending
        ctx.fillStyle = this.colorPalette.resolveCssColor(this.colorOverlay.color);
        ctx.globalAlpha = this.colorOverlay.intensity;
        ctx.fillRect(0, 0, width, height);

        // Restore context state
        ctx.restore();
    },

    createHitEffect(x, y, count = 8, color = null) {
        const fx = color || 'var(--color-highlight)';
        this.particleSystem.createHitParticles(x, y, count, fx);
    },

    clearParticles() {
        this.particleSystem.clear();
    },

    // Delegate lighting methods
    renderLighting(ctx, bullets, obstacles, player, enemy) {
        this.lightingSystem.renderLighting(ctx, bullets, obstacles, player, enemy);
    },
});
