"use strict";

import { extendClass } from '../../../core/extend-class-module.js';

import { ShipAssetLoader } from './core.js';

extendClass(ShipAssetLoader, {
    /** The wing's painted pixels nearest the core, as a point in layout units (from the meat behind them, not a tip). */
    wingPaintedAnchor(ctx, shipModel, wing, core, x, y, scale) {
        const L = shipModel.layout.loadout || {};
        const t = ctx.getTransform(), W = ctx.canvas.width, H = ctx.canvas.height;
        const style = this.resolvePlayerFactionStyle(shipModel), seed = this.resolveHullShapeSeed(shipModel);
        const variant = this.resolveSegmentVariantOverride(shipModel, wing.id);
        const key = [wing.id, wing.x, wing.y, wing.width, wing.height, core.x, core.y, core.width, core.height, L.wingRotation, L.voxelScale,
            scale, t.a, t.d, variant, seed, style && style.silhouette, this._shipVoxelCell].join('|');
        const cache = this._anchorCache || (this._anchorCache = new Map());
        if (cache.has(key)) return cache.get(key);
        const cv = this._anchorCv || (this._anchorCv = document.createElement('canvas'));
        cv.width = W; cv.height = H;
        const c = cv.getContext('2d', { willReadFrequently: true });
        c.imageSmoothingEnabled = false;
        c.setTransform(t.a, 0, 0, t.d, t.e, t.f);
        this.renderProceduralWing(c, wing, x + wing.x * scale, y + wing.y * scale, Math.max(1, wing.width * scale), Math.max(1, wing.height * scale),
            null, 0, style, seed, variant, null, L.wingRotation, L.voxelScale, scale, this.wingStretch(L));
        const data = c.getImageData(0, 0, W, H).data;
        const cx = t.a * (x + (core.x + core.width / 2) * scale) + t.e, cy = t.d * (y + (core.y + core.height / 2) * scale) + t.f;
        const lit = [];
        let near = Infinity, first = null;
        for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
            if (data[(py * W + px) * 4 + 3] <= 200) continue;
            lit.push(px, py);
            const d = (px - cx) ** 2 + (py - cy) ** 2;
            if (d < near) { near = d; first = [px, py]; }
        }
        let out = null;
        if (first) {
            const reach = Math.max(3, (this._shipVoxelCell || 1) * t.a * 4);
            let sx = 0, sy = 0, n = 0;
            for (let i = 0; i < lit.length; i += 2) {
                if (Math.hypot(lit[i] - first[0], lit[i + 1] - first[1]) <= reach) { sx += lit[i]; sy += lit[i + 1]; n++; }
            }
            const layoutX = (px) => ((px - t.e) / t.a - x) / scale, layoutY = (py) => ((py - t.f) / t.d - y) / scale;
            out = { x: layoutX(sx / n), y: layoutY(sy / n) };
            // The wing's whole inner edge: per pixel row the painted pixel closest to the hull.
            const left = wing.id === 'wingLeft', rows = new Map();
            for (let i = 0; i < lit.length; i += 2) {
                const px = lit[i], py = lit[i + 1], was = rows.get(py);
                if (was == null || (left ? px > was : px < was)) rows.set(py, px);
            }
            out.edge = Array.from(rows.keys()).sort((u, v) => u - v).map((py) => [layoutX(rows.get(py) + (left ? 0 : 1)), layoutY(py + 0.5)]);
        }
        if (cache.size > 80) cache.clear();
        cache.set(key, out);
        return out;
    },

    /** Where the wing links meet the hull: height (wingLinkWidth, of the core's) and place (wingLinkAt, from its middle). */
    wingLinkSpan(layout) {
        const L = layout.loadout || {}, segs = layout.segments || [];
        const core = segs.find((g) => g.id === 'center');
        if (!core) return null;
        const hull = segs.filter((g) => g.id === 'front' || g.id === 'center' || g.id === 'back');
        const low = Math.min(...hull.map((g) => g.y)), high = Math.max(...hull.map((g) => g.y + g.height));
        const wings = segs.filter((g) => g.id === 'wingLeft' || g.id === 'wingRight');
        // never taller than the hull, nor than the wings it holds
        const height = Math.min(high - low, ...wings.map((g) => g.height), core.height * Math.max(0.2, Math.min(4, Number(L.wingLinkWidth) || 1)));
        const want = core.y + core.height / 2 + (Number(L.wingLinkAt) || 0);
        const mid = Math.max(low + height / 2, Math.min(high - height / 2, want));
        // the hull part at that height gives the side the link starts from
        const away = (g) => Math.max(g.y - mid, 0, mid - g.y - g.height);
        const body = hull.slice().sort((u, v) => away(u) - away(v) || (u === core ? -1 : v === core ? 1 : 0))[0];
        return { top: mid - height / 2, bottom: mid + height / 2, body, core };
    },

    renderHullSegmentParts(ctx, shipModel, x, y, scale, colorOverlay, overlayIntensity, renderOptions) {
        const layout = shipModel.layout;
        const order = { back: 0, wingLeft: 1, wingRight: 2, center: 3, front: 4 };
        const segs = (layout.segments || []).slice().sort((a, b) => {
            const oa = order[a.id] != null ? order[a.id] : 9;
            const ob = order[b.id] != null ? order[b.id] : 9;
            return oa - ob;
        });
        const showGuides = !!(renderOptions && renderOptions.showSegmentGuides === true);
        // Player hulls always render each segment as its own faction-styled
        // procedural graphic — regenerated fresh (never a stretched bitmap)
        // every time a segment's size or position changes.
        const factionStyle = this.resolvePlayerFactionStyle(shipModel);
        const shapeSeed = this.resolveHullShapeSeed(shipModel);
        const centerSeg = segs.find((seg) => seg.id === 'center');
        if (centerSeg) {
            const wingPalette = this.buildHullPartPalette(colorOverlay, overlayIntensity, factionStyle);
            ctx.fillStyle = wingPalette[2];
            segs.filter((seg) => seg.id === 'wingLeft' || seg.id === 'wingRight').forEach((wing) => {
                const isLeft = wing.id === 'wingLeft';
                // Every link starts in the middle of the core; only without one, at the nearest hull part.
                const mid = wing.y + wing.height / 2;
                const away = (g) => Math.max(g.y - mid, 0, mid - g.y - g.height);
                const body = centerSeg || segs.filter((g) => g.id === 'front' || g.id === 'back').sort((u, v) => away(u) - away(v))[0];
                let geo = this.wingBridgeGeometry(wing, body, shipModel, scale);
                // A turned or resized wing is met where it is really painted, with the full link.
                const hit = this.wingPaintedAnchor(ctx, shipModel, wing, body, x, y, scale);
                if (hit) geo = Object.assign({}, geo, { x1: hit.x, y1: hit.y, attach: hit, e0: null, e1: null, up1: geo.up0 * 0.8, down1: geo.down0 * 0.8 });
                const centerEdge = x + geo.x0 * scale;
                const wingEdge = x + geo.attach.x * scale;
                const style = layout.loadout && layout.loadout.wingConnectionStyle || 'strut';
                // Bridges use the ship-wide voxel size like every hull part.
                const voxelSize = this.hullPartResolution(
                    1, 1, Number(layout.loadout && layout.loadout.voxelScale) || 0.5, scale
                ).cell;
                // A solid panel: the full side of the core (or the linked part) to the full inner edge of the wing.
                const span = this.wingLinkSpan(layout);
                const inX = x + (span.body.x + span.body.width / 2) * scale;
                const top = y + span.top * scale, bottom = y + span.bottom * scale;
                const into = (isLeft ? -1 : 1) * voxelSize * 2;                  // reaches into the wing art
                const whole = (hit ? hit.edge : [[geo.attach.x, wing.y], [geo.attach.x, wing.y + wing.height]])
                    .map((p) => [x + p[0] * scale + into, y + p[1] * scale]);
                // At the wing the panel is never taller than at the core: of a long edge, only that much,
                // the stretch closest to the core's height.
                const reach = bottom - top, low = whole[0][1], high = whole[whole.length - 1][1];
                const centre = Math.max(low + reach / 2, Math.min(high - reach / 2, (top + bottom) / 2));
                const band = high - low <= reach ? whole : whole.filter((q) => Math.abs(q[1] - centre) <= reach / 2);
                // Only the wing's near face takes the link: rows that fall back along a swept edge stay out of it.
                const near = isLeft ? Math.max(...band.map((q) => q[0])) : Math.min(...band.map((q) => q[0]));
                const edge = band.filter((q) => Math.abs(q[0] - near) <= voxelSize * 4);
                if (!edge.length) edge.push(whole[0]);
                const first = edge[0], last = edge[edge.length - 1];
                const ox = Math.round(x);
                const oy = Math.round(y);
                const cells = new Map();
                const mark = (col, row, val) => {
                    const key = col + ',' + row;
                    if (!cells.has(key) || val === 3) cells.set(key, val);
                };
                // The rims run from the core side into the wing edge in one soft S: no kink at either end.
                // The link reaches in to the next thing that is painted: the hull's flank in the link's rows (its
                // typical row, not a lone full-width one). A hull with nothing there is met in its middle.
                const flank = new Map();
                this.bodyLitCells(span.body, shipModel, scale).pts.forEach(([px, py]) => {
                    if (py < span.top || py > span.bottom) return;
                    const was = flank.get(py);
                    if (was == null || (isLeft ? px < was : px > was)) flank.set(py, px);
                });
                const rims = Array.from(flank.values()).sort((u, v) => (isLeft ? u - v : v - u));
                const paint = rims.length ? rims[Math.floor(rims.length * 0.6)] : span.body.x + span.body.width / 2;
                const side = x + paint * scale;
                const rim = (from, to) => Array.from({ length: 9 }, (_, i) => {
                    const k = i / 8;
                    return [side + (to[0] - side) * k, from + (to[1] - from) * k * k * (3 - 2 * k)];
                });
                const upper = rim(top, first), lower = rim(bottom, last);
                const taut = [[inX, top]].concat(upper, edge.slice(1, -1), lower.slice().reverse(), [[inX, bottom]]);
                {   // What shows of the panel, on its voxel grid, in layout units: the editor frames exactly this.
                    const lx = (v) => (ox + Math.round((v - ox) / voxelSize) * voxelSize - x) / scale;
                    const ly = (v) => (oy + Math.round((v - oy) / voxelSize) * voxelSize - y) / scale;
                    const seen = (list) => list.map((q) => [lx(q[0] - (q === list[0] ? 0 : into * (list.indexOf(q) / 8))), ly(q[1])]);
                    (this.wingLinkLast || (this.wingLinkLast = {}))[wing.id] = { core: [centerSeg.x, centerSeg.y], half: 9,
                        poly: seen(upper).concat(seen(lower).reverse()) };
                }
                this.markPolygonCells(taut, ox, oy, voxelSize, (col, row) => {
                    // where the voxel sits between the panel's upper (0) and lower (1) rim
                    const px = ox + (col + 0.5) * voxelSize, py = oy + (row + 0.5) * voxelSize;
                    const at = (from, end) => {
                        const k = Math.max(0, Math.min(1, (px - side) / ((end[0] - side) || 1)));
                        return from + (end[1] - from) * k * k * (3 - 2 * k);
                    };
                    const hi = at(top, first), lo = at(bottom, last);
                    const t = (py - hi) / ((lo - hi) || 1);
                    if (style === 'double' && t > 0.36 && t < 0.64) return;
                    const seam = style === 'plate' ? Math.abs(t - 0.5) < 0.08
                        : style === 'hinge' && Math.abs(px - (inX + (first[0] + last[0]) / 2) / 2) < voxelSize;
                    mark(col, row, seam ? 3 : 2);
                });
                this.drawJointCells(ctx, cells, wingPalette, ox, oy, voxelSize, factionStyle, isLeft ? 0 : 1, 'x', [{
                    x: x + body.x * scale,
                    y: y + body.y * scale,
                    w: body.width * scale,
                    h: body.height * scale
                }]);
            });
        }
        this.renderSpineJoints(ctx, layout, segs, x, y, scale, colorOverlay, overlayIntensity, factionStyle, shipModel);
        const hasDedicatedSegments = !factionStyle && segs.some((seg) => {
            const key = this.resolveSegmentSpriteKey(shipModel, seg.id);
            return key
                && typeof spriteLoader !== 'undefined'
                && spriteLoader.getSprite
                && spriteLoader.getSprite(key);
        });
        // Without authored segment assets, split the original sprite into
        // source-backed body and wing pieces. This preserves the ship's
        // anatomy while making both wings independently movable.
        if (!hasDedicatedSegments) {
            this.renderFallbackSegmentedHull(
                ctx,
                shipModel,
                segs,
                x,
                y,
                scale,
                colorOverlay,
                overlayIntensity,
                renderOptions,
                factionStyle,
                shapeSeed
            );
            if (showGuides) {
                this.drawSegmentGuides(
                    ctx,
                    layout,
                    x,
                    y,
                    scale,
                    colorOverlay,
                    overlayIntensity
                );
            }
            return;
        }

        segs.forEach((seg) => {
            const renderSeg = seg;
            const sx = x + renderSeg.x * scale;
            const sy = y + renderSeg.y * scale;
            const sw = Math.max(1, renderSeg.width * scale);
            const sh = Math.max(1, renderSeg.height * scale);

            // Module replace: draw mount art stretched into the segment box
            if (seg.replace && seg.replace.id && seg.replace.kind === 'weapon' && !(renderOptions && renderOptions.hideModules)) {
                const replaceModule = (layout.modules || []).find(
                    (m) => m.kind === seg.replace.kind && m.id === seg.replace.id
                );
                const mod = {
                    id: seg.replace.id,
                    kind: seg.replace.kind,
                    role: (typeof shipLoadoutManager !== 'undefined'
                        && shipLoadoutManager.getModuleVisualRole)
                        ? shipLoadoutManager.getModuleVisualRole(seg.replace.kind, seg.replace.id)
                        : seg.replace.kind,
                    face: seg.id === 'wingRight' ? 'right'
                        : (seg.id === 'wingLeft' ? 'left'
                            : (seg.id === 'back' ? 'down' : 'up')),
                    skin: replaceModule ? replaceModule.skin : null
                };
                this.renderShipModule(
                    ctx,
                    mod,
                    Math.round(sx),
                    Math.round(sy),
                    Math.round(sw),
                    Math.round(sh),
                    colorOverlay,
                    overlayIntensity,
                    renderOptions,
                    factionStyle
                );
                if (showGuides) {
                    this.drawSegmentSeam(ctx, seg.id, sx, sy, sw, sh, colorOverlay, overlayIntensity);
                }
                return;
            }

            const segKey = factionStyle ? null : this.resolveSegmentSpriteKey(shipModel, seg.id);
            const hasSegPng = segKey
                && typeof spriteLoader !== 'undefined'
                && spriteLoader.getSprite
                && spriteLoader.getSprite(segKey);

            if (hasSegPng) {
                ctx.save();
                if (seg.mirror) {
                    ctx.translate(sx + sw, sy);
                    ctx.scale(-1, 1);
                    spriteLoader.renderSprite(ctx, segKey, 0, 0, sw, sh, colorOverlay, overlayIntensity);
                } else {
                    spriteLoader.renderSprite(ctx, segKey, sx, sy, sw, sh, colorOverlay, overlayIntensity);
                }
                ctx.restore();
                if (showGuides) {
                    this.drawSegmentSeam(ctx, seg.id, sx, sy, sw, sh, colorOverlay, overlayIntensity);
                }
                return;
            }

            // Soft fallback: crop UV region from full ship sprite only when
            // at least one authored segment exists and the missing part needs
            // a temporary visual. Player hulls with a faction style skip this
            // entirely — each segment is generated procedurally instead.
            if (this.renderSegmentFromFullSprite(
                ctx, shipModel, seg, sx, sy, sw, sh, colorOverlay, overlayIntensity
            )) {
                if (showGuides) {
                    this.drawSegmentSeam(ctx, seg.id, sx, sy, sw, sh, colorOverlay, overlayIntensity);
                }
                return;
            }

            const variantOverride = this.resolveSegmentVariantOverride(shipModel, seg.id);
            if (seg.id === 'wingLeft' || seg.id === 'wingRight') {
                this.renderProceduralWing(
                    ctx, seg, sx, sy, sw, sh, colorOverlay, overlayIntensity, factionStyle, shapeSeed,
                    variantOverride, null,
                    shipModel.layout && shipModel.layout.loadout && shipModel.layout.loadout.wingRotation,
                    shipModel.layout && shipModel.layout.loadout && shipModel.layout.loadout.voxelScale,
                    scale, this.wingStretch(shipModel.layout && shipModel.layout.loadout)
                );
            } else {
                this.renderProceduralBodyBand(
                    ctx, seg, sx, sy, sw, sh, colorOverlay, overlayIntensity, factionStyle, shapeSeed,
                    variantOverride,
                    shipModel.layout && shipModel.layout.loadout && shipModel.layout.loadout.voxelScale,
                    scale
                );
            }
            if (showGuides) {
                this.drawSegmentSeam(ctx, seg.id, sx, sy, sw, sh, colorOverlay, overlayIntensity);
            }
        });

        if (showGuides) {
            this.drawSegmentConnectors(ctx, layout, x, y, scale, colorOverlay, overlayIntensity);
        }
    },

    /**
     * Faction build of the wing strut, grown from the ship's shape seed. `from`/`to` = visible ends
     * (hull edge → wing), halves = strength there, plot(x, y, value) sets one voxel (3 = accent).
     * Both wings pass the same seed and run hull → wing, so they stay mirror images.
     */
    decorateWingBridge(silhouette, shapeSeed, from, to, half0, half1, v, plot) {
        let state = 0;
        [...String(shapeSeed) + silhouette].forEach((c) => { state = (state * 31 + c.charCodeAt(0)) >>> 0; });
        const rnd = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
        const len = Math.max(v, Math.abs(to[0] - from[0]));
        // Ornaments only dress a real gap; on a wing that sits against the hull they stuck out as noise.
        const outward = (to[0] - from[0]) * (to[0] < from[0] ? -1 : 1);
        if (outward < v * 4 && silhouette !== 'rings') return;
        const at = (t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
        const half = (t) => half0 + (half1 - half0) * t;
        const line = (a, b, val) => {
            const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (v * 0.5)));
            for (let k = 0; k <= n; k++) plot(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, val);
        };
        const up = (pt, d) => [pt[0], pt[1] - d];
        const count = Math.max(2, Math.min(6, Math.round(len / (v * 3)) + Math.floor(rnd() * 2)));
        if (silhouette === 'spikes') {
            // Bone thorns, swept aft, on both edges.
            for (let k = 0; k < count; k++) {
                const t = (k + 0.5) / count, p = at(t), h = half(t), reach = v * (2 + Math.floor(rnd() * 3));
                line(up(p, h), [p[0], p[1] - h - reach], 2);
                line(up(p, -h), [p[0] + (to[0] - from[0]) / count * 0.4, p[1] + h + reach * 0.6], 2);
                plot(p[0], p[1], 3);
            }
        } else if (silhouette === 'rings') {
            // Two living tendrils bowing around the strut, with nodes where they swell.
            const bow = half0 + v * (1 + Math.floor(rnd() * 2)), waves = 1 + Math.floor(rnd() * 2);
            [1, -1].forEach((side) => {
                let last = at(0);
                for (let k = 1; k <= 12; k++) {
                    const t = k / 12, p = up(at(t), side * bow * Math.sin(Math.PI * t * waves));
                    line(last, p, 2);
                    last = p;
                }
            });
            for (let k = 1; k <= count; k++) {
                const p = at(k / (count + 1));
                [[0, 0], [v, 0], [0, v], [-v, 0], [0, -v]].forEach(([dx, dy], i) => plot(p[0] + dx, p[1] + dy, i ? 2 : 3));
            }
        } else if (silhouette === 'scrap') {
            // A second rod bolted on somewhere, braced crosswise with whatever was lying around.
            const side = rnd() < 0.5 ? -1 : 1, off = half0 + v * (2 + Math.floor(rnd() * 2));
            line(up(at(0), side * off), up(at(1), side * off * 0.6), 2);
            for (let k = 0; k < count; k++) {
                const t = (k + rnd() * 0.6) / count, u = Math.min(1, t + 1 / count);
                line(at(t), up(at(u), side * off * (1 - 0.4 * u)), 2);
                const p = at(t);
                plot(p[0], p[1], 3); plot(p[0] + v, p[1], 3);
            }
        } else if (silhouette === 'circuit') {
            // Two conductor rails tied by rungs, lit contacts on the rungs.
            const off = half0 + v * (1 + Math.floor(rnd() * 2));
            line(up(at(0), off), up(at(1), off), 2);
            line(up(at(0), -off), up(at(1), -off), 2);
            for (let k = 0; k <= count; k++) {
                const p = at(k / count);
                line(up(p, off), up(p, -off), 2);
                plot(p[0], p[1] - off, 3); plot(p[0], p[1] + off, 3);
            }
        } else {
            // Service truss: an upper spar on posts with diagonals.
            const off = half0 + v * (2 + Math.floor(rnd() * 2));
            line(up(at(0), off), up(at(1), half1 + v), 2);
            for (let k = 0; k < count; k++) {
                const t = k / count, u = (k + 1) / count, height = (s) => off + (half1 + v - off) * s;
                line(at(t), up(at(t), height(t)), 2);
                line(at(t), up(at(u), height(u)), 2);
                plot(at(u)[0], at(u)[1], 3);
            }
        }
    },
});
