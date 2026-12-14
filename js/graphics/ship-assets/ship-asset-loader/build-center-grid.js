"use strict";

import { extendClass } from '../../../core/extend-class-module.js';

import { ShipAssetLoader } from './core.js';

// ShipAssetLoader methods, split from ship-asset-loader.js.
extendClass(ShipAssetLoader, {
    /** Core outline width multiplier for centre style `variant` at row `t`. */
    centerVariantWidth(variant, t) {
        switch (variant) {
        case 1: return 0.9; // paneled
        case 2: return 0.78; // slim
        case 3: return 0.65 + 0.35 * Math.abs(t * 2 - 1); // hourglass
        case 4: return 0.72 + 0.28 * Math.sin(t * Math.PI); // barrel
        case 5: return 0.7 + 0.3 * t; // wedge widening aft
        case 6: return 1 - 0.3 * t; // keel narrowing aft
        case 7: return (t > 0.28 && t < 0.4) || (t > 0.6 && t < 0.72) ? 0.84 : 1; // ribbed: two ribs
        default: return 1; // slab
        }
    },

    buildCenterGrid(cols, rows, factionStyle, shapeVariant) {
        const g = this.blankGrid(cols, rows);
        const silhouette = factionStyle ? factionStyle.silhouette : 'modular';
        const variant = shapeVariant || 0;
        // A continuous tapered fuselage reads as one ship body instead of
        // several stacked rectangular plates.
        for (let r = 0; r < rows; r++) {
            const t = rows <= 1 ? 0.5 : r / (rows - 1);
            const taper = 0.88 + Math.sin(t * Math.PI) * 0.12;
            const variantMul = this.centerVariantWidth(variant, t);
            const prof = this.factionRowProfile(silhouette, t, 4);
            const width = this.evenSpan(cols, Math.max(1, Math.round(cols * taper * variantMul * prof.widthMul)));
            const c0 = Math.max(0, Math.min(cols - width,
                Math.round((cols - width) / 2 + (silhouette === 'scrap' ? 0 : prof.offsetMul * cols))));
            this.gridFillRect(g, c0, r, width, 1, 2);
        }
        this.outlineGridEdges(g);
        this.applyFactionPlating(g, silhouette, 4, false, true, this.factionFocus(factionStyle).armor);
        // Hull footprint: accent stamps below may only land on the hull.
        const hullMask = g.map((row) => row.map((v) => v !== 0));
        // Air intakes: a dark slot just inside each flank, upper body —
        // mirrored, so the core reads as a machined fuselage.
        if (cols >= 8 && rows >= 8) {
            const ra = Math.round(rows * 0.3);
            const rb = Math.round(rows * 0.5);
            for (let r = ra; r < rb; r++) {
                const row = g[r];
                const first = row.findIndex((v) => v && v !== 1);
                if (first < 0) continue;
                const c = first + 1;
                if (c >= cols / 2 - 1) continue;
                if (row[c] && row[c] !== 1) row[c] = 1;
                if (row[cols - 1 - c] && row[cols - 1 - c] !== 1) row[cols - 1 - c] = 1;
            }
        }
        const plainHull = g.map((row) => row.slice());   // before the bright brand / thruster stamps
        if (silhouette === 'rings') {
            // Hollow ring apertures — the voidborn's hallmark void gap: round accent rings around a
            // see-through eye (corner pixels cut), not filled rectangles.
            const ringAt = (cx, cy, size) => {
                const sz = Math.max(4, size);
                const c0 = Math.round(cx - sz / 2), r0 = Math.round(cy - sz / 2);
                this.gridFillRect(g, c0, r0, sz, sz, 3);
                this.gridFillRect(g, c0 + 1, r0 + 1, sz - 2, sz - 2, 0);
                [[0, 0], [sz - 1, 0], [0, sz - 1], [sz - 1, sz - 1]].forEach(([dc, dr]) => this.gridFillRect(g, c0 + dc, r0 + dr, 1, 1, 2));
                if (sz >= 6) this.gridFillRect(g, c0 + sz / 2 - 1, r0 + sz / 2 - 1, 2, 2, 3);
            };
            const holeR = Math.max(4, Math.round(Math.min(cols, rows) * 0.3));
            ringAt(cols / 2, rows * 0.4, holeR);
            if (rows >= 12) ringAt(cols / 2, rows * 0.72, Math.max(4, Math.round(holeR * 0.7)));
        } else if (silhouette === 'spikes') {
            // Diagonal chevron brand — an angled raider V etched into the hull.
            const armW = Math.max(1, Math.round(cols * 0.12));
            const half = Math.max(1, Math.round(rows * 0.5));
            for (let r = 0; r < half; r++) {
                const c = Math.round(cols * 0.5 - (r / half) * cols * 0.3);
                this.gridFillRect(g, c, r, armW, 1, 3);
                this.gridFillRect(g, cols - c - armW, r, armW, 1, 3);
            }
        } else if (silhouette === 'scrap') {
            // Welded patches on the left half (mirrored below).
            this.gridFillRect(g, cols * 0.08, rows * 0.5, cols * 0.34, Math.max(1, rows * 0.3), 3);
            this.gridFillRect(g, cols * 0.62, rows * 0.12, cols * 0.28, Math.max(1, rows * 0.18), 3);
        } else if (silhouette === 'circuit') {
            // Chip node grid — a regular array of small square contacts.
            const nodeW = Math.max(1, Math.round(cols * 0.1));
            const nodeH = Math.max(1, Math.round(rows * 0.12));
            for (let cx = 0; cx < 3; cx++) {
                for (let cy = 0; cy < 2; cy++) {
                    const px = cols * (0.22 + cx * 0.28);
                    const py = rows * (0.28 + cy * 0.34);
                    this.gridFillRect(g, px, py, nodeW, nodeH, 3);
                }
            }
        }
        if (variant === 1 && silhouette !== 'rings') {   // paneled slab brand; the voidborn keep their round apertures
            this.gridFillRect(g, cols * 0.22, rows * 0.24, cols * 0.56, Math.max(1, rows * 0.24), 3);
            this.gridFillRect(g, 1, rows * 0.62, Math.max(1, cols * 0.1), Math.max(1, rows * 0.15), 3);
            this.gridFillRect(g, cols - 1 - Math.max(1, cols * 0.1), rows * 0.62, Math.max(1, cols * 0.1), Math.max(1, rows * 0.15), 3);
        } else if (silhouette === 'modular') {
            this.gridFillRect(g, cols * 0.3, rows * 0.28, cols * 0.4, Math.max(1, rows * 0.22), 3);
        }
        // The core is symmetric for every faction; pirate lopsidedness lives in wings / pods.
        // Accent blocks sit at fixed fractions of the frame; clip them to
        // the hull so none float beside a lopsided or tapered silhouette.
        if (!this.hullBrandStamps) g.forEach((row, i) => row.forEach((v, j) => { row[j] = plainHull[i][j]; }));   // bright accent stamps are off; plating / outline stay
        this.clipGridToMask(g, hullMask);
        this.mirrorGridLeftToRight(g);
        return g;
    },

    renderModularWingPanels(ctx, shipModel, x, y, scale, colorOverlay, overlayIntensity) {
        const panels = shipModel.layout && shipModel.layout.wingPanels;
        if (!panels || !panels.length) return;
        const mid = this.applyHullOverlayHex('#666c5e', colorOverlay, overlayIntensity, 0);
        const core = shipModel.layout.core;
        const coreLeft = x + core.x * scale;
        const coreRight = coreLeft + core.width * scale;
        const coreCenterY = y + (core.y + core.height * 0.5) * scale;
        panels.forEach((panel) => {
            const px = x + panel.x * scale;
            const py = y + panel.y * scale;
            const pw = Math.max(1, panel.width * scale);
            const ph = Math.max(1, panel.height * scale);
            const left = panel.side === 'left';
            const tipX = left ? px : px + pw;
            const rootX = left ? px + pw : px;
            const bridgeX = left ? coreLeft : coreRight;
            const bridgeY = py + ph * 0.5;
            const bridgeHalf = Math.max(2, Math.min(ph, core.height * scale) * 0.16);
            ctx.fillStyle = mid;
            ctx.beginPath();
            ctx.moveTo(bridgeX, coreCenterY - bridgeHalf);
            ctx.lineTo(rootX, bridgeY - Math.max(2, ph * 0.18));
            ctx.lineTo(rootX, bridgeY + Math.max(2, ph * 0.18));
            ctx.lineTo(bridgeX, coreCenterY + bridgeHalf);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = mid;
            ctx.beginPath();
            ctx.moveTo(rootX, py + ph * 0.16);
            ctx.lineTo(tipX, py + ph * 0.42);
            ctx.lineTo(tipX, py + ph * 0.58);
            ctx.lineTo(rootX, py + ph * 0.84);
            ctx.closePath();
            ctx.fill();
        });
    },

    renderModularThrusterGlow(ctx, shipModel, x, y, scale) {
        const modules = (shipModel.layout && shipModel.layout.modules) || [];
        const thrusters = modules.filter((m) => m.role === 'thruster' ||
            (m.kind === 'ability' && typeof shipLoadoutManager !== 'undefined'
                && shipLoadoutManager.isDriveId && shipLoadoutManager.isDriveId(m.id)));
        if (!thrusters.length) return;
        const base = (typeof getComputedStyle !== 'undefined')
            ? (getComputedStyle(document.documentElement).getPropertyValue('--gray-100').trim() || '#f0f0f0')
            : '#f0f0f0';
        thrusters.forEach((mod) => {
            const mx = x + (mod.x + mod.width / 2) * scale;
            const my = y + (mod.y + mod.height) * scale;
            const r = Math.max(2, mod.width * scale * 0.35);
            for (let i = 2; i >= 0; i--) {
                ctx.globalAlpha = 0.18 + i * 0.12;
                ctx.fillStyle = base;
                ctx.fillRect(mx - r - i, my - i, (r + i) * 2, r + i * 2);
            }
            ctx.globalAlpha = 1;
        });
    },

    renderCoreHull(ctx, shipModel, x, y, width, height, colorOverlay, overlayIntensity, fitMode = 'cover') {
        const spriteName = this.getSpriteNameForShip(shipModel);
        const hasSprite = typeof spriteLoader !== 'undefined' && spriteName && spriteLoader.getSprite(spriteName);
        if (hasSprite) {
            // Cover-fill core rect so modules dock flush to visible hull edges.
            const sprite = spriteLoader.getSprite(spriteName);
            const spriteAspect = sprite.width / Math.max(1, sprite.height);
            const targetAspect = width / Math.max(1, height);
            let rw, rh, ox, oy;
            if (fitMode === 'contain') {
                if (spriteAspect > targetAspect) {
                    rw = width;
                    rh = width / spriteAspect;
                    ox = 0;
                    oy = (height - rh) / 2;
                } else {
                    rh = height;
                    rw = height * spriteAspect;
                    ox = (width - rw) / 2;
                    oy = 0;
                }
            } else if (spriteAspect > targetAspect) {
                rh = height;
                rw = height * spriteAspect;
                ox = (width - rw) / 2;
                oy = 0;
            } else {
                rw = width;
                rh = width / spriteAspect;
                ox = 0;
                oy = (height - rh) / 2;
            }
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y, width, height);
            ctx.clip();
            spriteLoader.renderSprite(ctx, spriteName, x + ox, y + oy, rw, rh, colorOverlay, overlayIntensity);
            ctx.restore();
            return;
        }

        // Pixel core: scale entire sprite into core rect
        this.drawPixelGridHull(ctx, shipModel.sprite, shipModel.colors, x, y, width, height);
    },

    /** Current ship rendering style — 'FLAT' (default) or 'VOXEL', set via Settings. */
    getShipRenderStyle() {
        return (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.shipRenderStyle) || 'FLAT';
    },

    /** Shift each RGB channel of a #rrggbb hex color by `amount`, clamped to 0-255. */
    shadeHex(hex, amount) {
        if (!hex || hex.charAt(0) !== '#' || hex.length < 7) return hex;
        const n = parseInt(hex.slice(1, 7), 16);
        const clamp = (v) => Math.max(0, Math.min(255, v));
        const r = clamp(((n >> 16) & 255) + amount);
        const g = clamp(((n >> 8) & 255) + amount);
        const b = clamp((n & 255) + amount);
        return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    },

    /** Fill one clean, axis-aligned cell — snapped to backing pixels (no blur). */
    fillVoxelCell(ctx, x, y, w, h, baseColor) {
        const d = this.getDeviceScale ? this.getDeviceScale() : 1;
        const x0 = Math.round(x * d);
        const y0 = Math.round(y * d);
        const x1 = Math.round((x + w) * d);
        const y1 = Math.round((y + h) * d);
        ctx.fillStyle = baseColor;
        ctx.fillRect(x0 / d, y0 / d, Math.max(1, x1 - x0) / d, Math.max(1, y1 - y0) / d);
    },

    /**
     * Snap a screen coordinate onto the ship-wide voxel lattice (anchored at
     * the ship origin while a hull renders); plain rounding otherwise.
     */
    snapToVoxelLattice(v, cell, axis) {
        const anchor = this._shipVoxelAnchor;
        if (!anchor || !(cell >= 1 / this.getDeviceScale())) return this.devicePx(v);
        const a = anchor[axis];
        // Sign-symmetric rounding: Math.round(-2.5) = -2 but Math.round(2.5) = 3, which made
        // mirrored parts land one cell apart on exact ties.
        const t = (v - a) / cell;
        return a + (t < 0 ? -Math.round(-t) : Math.round(t)) * cell;
    },

    /** Scale an indexed pixel grid (sprite[row][col] -> colors[index]) into any target rect, regenerating cell sizes each call. */
    drawPixelGridHull(ctx, sprite, colors, x, y, width, height, cellPx) {
        if (!sprite || !sprite.length) {
            ctx.fillStyle = '#888';
            ctx.fillRect(x, y, width, height);
            return;
        }
        // Accent bevels soften large blocks — skip in VOXEL so cells stay flat.
        const voxel = this.isVoxelStyle && this.isVoxelStyle();
        if (!voxel && colors && colors[6] && colors[7]) sprite = this.shadeAccentBlocks(sprite);
        ({ grid: sprite, colors } = this.reliefLightGrid(ctx, sprite, colors));
        // Parts sitting on the ship axis get an even number of columns, so they widen by the same
        // pixel on both sides. An odd grid cannot be centred on the axis and leaned one pixel aside.
        const anchor = this._shipVoxelAnchor;
        const onAxis = !!(cellPx && anchor && Math.abs(x + width / 2 - anchor.x) < cellPx);
        if (onAxis && sprite[0].length % 2) {
            const mid = sprite[0].length >> 1;
            sprite = sprite.map((row) => (typeof row === 'string'
                ? row.slice(0, mid + 1) + row.slice(mid)
                : [...row.slice(0, mid + 1), ...row.slice(mid)]));
        }
        const cols = sprite[0].length;
        const rows = sprite.length;
        // Rasterize every generated hull part into equal square 2D voxels.
        // This is also used after rotation, so no part falls back to
        // stretched rectangular pixels.
        // Procedural hull parts pass the ship-wide voxel size; other sprites
        // fit their grid into the rect.
        const cell = cellPx || Math.max(1, Math.min(width / cols, height / rows));
        const gridWidth = cols * cell;
        const gridHeight = rows * cell;
        // Snap the part's origin once, then lay cells out relative to it.
        // Rounding each cell against its absolute screen position instead made
        // the voxel raster depend on where the ship sat, so panning the view
        // reshuffled every cell boundary by a pixel.
        const originX = cellPx
            ? (onAxis ? anchor.x - gridWidth / 2 : this.snapToVoxelLattice(x + (width - gridWidth) * 0.5, cell, 'x'))
            : Math.round(x + (width - gridWidth) * 0.5);
        const originY = cellPx
            ? this.snapToVoxelLattice(y + (height - gridHeight) * 0.5, cell, 'y')
            : Math.round(y + (height - gridHeight) * 0.5);
        const palette = colors || {};
        const resolve = (color) => {
            if (!color || color === 'transparent') return color;
            if (typeof color === 'string' && color.indexOf('var(') === 0) {
                const match = color.match(/var\(\s*(--[^),\s]+)/);
                if (match) {
                    const value = getComputedStyle(document.documentElement).getPropertyValue(match[1]).trim();
                    if (value) return value;
                }
                return '#888888';
            }
            return color;
        };
        // Horizontal RLE: merge consecutive same-colour cells into one fill.
        for (let row = 0; row < rows; row++) {
            let runColor = null;
            let runCol0 = 0;
            let runLen = 0;
            const flush = () => {
                if (!runColor || runLen <= 0) return;
                if (cellPx) {
                    this.fillVoxelCell(
                        ctx,
                        originX + runCol0 * cell,
                        originY + row * cell,
                        cell * runLen,
                        cell,
                        runColor
                    );
                } else {
                    const left = originX + Math.floor(runCol0 * cell);
                    const top = originY + Math.floor(row * cell);
                    const right = originX + Math.ceil((runCol0 + runLen) * cell);
                    const bottom = originY + Math.ceil((row + 1) * cell);
                    this.fillVoxelCell(ctx, left, top, right - left, bottom - top, runColor);
                }
                runColor = null;
                runLen = 0;
            };
            for (let col = 0; col < cols; col++) {
                const pixel = sprite[row][col];
                if (!pixel) {
                    flush();
                    continue;
                }
                const color = resolve(palette[pixel] || '#888888');
                if (color === runColor) {
                    runLen++;
                } else {
                    flush();
                    runColor = color;
                    runCol0 = col;
                    runLen = 1;
                }
            }
            flush();
        }
    },

    /** Player hull modelClass ids that should be skinned via the faction silhouette engine. */
    isPlayerHullModel(shipModel) {
        if (!shipModel || shipModel.forceEnemyOrientation) return false;
        const playerClasses = ['starfighter', 'interceptor', 'heavy_fighter', 'assault'];
        return playerClasses.indexOf(shipModel.modelClass) !== -1;
    },

    /** Resolve the faction color/silhouette style for a player hull, or null when not applicable. */
    resolvePlayerFactionStyle(shipModel) {
        // Hangar / anatomy previews must still get the pilot's faction silhouette
        // even when modelClass is missing briefly — otherwise every area falls
        // back to modular and reads as an upside-down H.
        if (shipModel && shipModel.forceEnemyOrientation) return null;
        if (!this.isPlayerHullModel(shipModel) && !(shipModel && (shipModel.type === 'player' || shipModel.modular))) {
            return null;
        }
        if (typeof factionShipStyles === 'undefined' || !factionShipStyles.getFactionStyle) return null;
        let faction = shipModel && shipModel.faction;
        if (!faction && typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()) {
            faction = profileManager.getActiveProfile().faction;
        }
        if (!faction && typeof factionManager !== 'undefined' && factionManager.getAllegiance) {
            faction = factionManager.getAllegiance();
        }
        if (!faction && typeof factionShipStyles.resolveActiveFaction === 'function') {
            faction = factionShipStyles.resolveActiveFaction();
        }
        if (!faction) faction = 'terran';
        return factionShipStyles.getFactionStyle(faction);
    },

    resolveModuleFactionStyle(shipModel) {
        if (typeof factionShipStyles === 'undefined' || !factionShipStyles.getFactionStyle) return null;
        let faction = shipModel && shipModel.faction;
        if (!faction && typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()) {
            const profile = profileManager.getActiveProfile();
            faction = profile && profile.faction;
        }
        if (!faction && typeof factionManager !== 'undefined' && factionManager.getAllegiance) {
            faction = factionManager.getAllegiance();
        }
        return factionShipStyles.getFactionStyle(faction || 'terran');
    },
});
