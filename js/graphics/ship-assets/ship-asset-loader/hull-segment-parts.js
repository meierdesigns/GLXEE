"use strict";

import { extendClass } from '../../../core/extend-class-module.js';

import { ShipAssetLoader } from './core.js';

extendClass(ShipAssetLoader, {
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
                const geo = this.wingBridgeGeometry(wing, centerSeg, shipModel, scale);
                const centerEdge = x + geo.x0 * scale;
                const wingEdge = x + geo.attach.x * scale;
                const style = layout.loadout && layout.loadout.wingConnectionStyle || 'strut';
                // Bridges use the ship-wide voxel size like every hull part.
                const voxelSize = this.hullPartResolution(
                    1, 1, Number(layout.loadout && layout.loadout.voxelScale) || 0.5, scale
                ).cell;
                // Layout units only — never divide a canvas-x pixel by scale
                // (that used to double the origin and shoot the strut past the tip).
                // Wings never fly free: the strut starts on the ship axis (hidden under the body, which
                // may taper well inside its box) and ends inside the wing art.
                const rootOverlap = (voxelSize * 2) / scale;
                const x0 = centerSeg.x + centerSeg.width / 2;
                const x1 = isLeft ? Math.min(geo.x1 - rootOverlap, x0) : Math.max(geo.x1 + rootOverlap, x0);
                const y0 = Math.max(centerSeg.y + centerSeg.height * 0.2,
                    Math.min(centerSeg.y + centerSeg.height * 0.8, geo.y0));
                const bridgeStartPx = x + x0 * scale;
                const pxGeo = {
                    x0: x0,
                    y0: y0,
                    x1: x1,
                    y1: geo.y1,
                    nX: geo.nX, nY: geo.nY,
                    e0: geo.e0, e1: geo.e1,
                    attach: geo.attach
                };
                const up0 = Math.max(1, geo.up0 * scale);
                const down0 = Math.max(1, geo.down0 * scale);
                const up1 = Math.max(1, geo.up1 * scale);
                const down1 = Math.max(1, geo.down1 * scale);
                const centerHalf = Math.max(2, (up0 + down0) / 2);
                const wingHalf = Math.max(2, (up1 + down1) / 2);
                const shapeProfile = (t) => {
                    const pinch = Math.abs(t * 2 - 1);
                    if (style === 'plate') return 1;
                    if (style === 'hinge') return 0.4 + 0.6 * pinch;
                    if (style === 'double') return 0.9 + 0.1 * pinch;
                    return 0.75 + 0.25 * pinch;
                };
                const ox = Math.round(x);
                const oy = Math.round(y);
                const cells = new Map();
                const mark = (col, row, val) => {
                    const key = col + ',' + row;
                    if (!cells.has(key) || val === 3) cells.set(key, val);
                };
                // One continuous polygon per strut. Corners are paired so the
                // long sides never cross, even when the root is past 90°.
                const drawBridge = (hullYOffset, wingOffset, upA, downA, upB, downB) => {
                    const shifted = Object.assign({}, pxGeo, {
                        y0: pxGeo.y0 + (Number(hullYOffset) || 0) / scale
                    });
                    const c = this.wingBridgeCorners(
                        shifted, upA / scale, downA / scale, upB / scale, downB / scale, wingOffset / scale
                    );
                    const aTop = [x + c.aTop[0] * scale, y + c.aTop[1] * scale];
                    const aBot = [x + c.aBot[0] * scale, y + c.aBot[1] * scale];
                    const bTop = [x + c.bTop[0] * scale, y + c.bTop[1] * scale];
                    const bBot = [x + c.bBot[0] * scale, y + c.bBot[1] * scale];
                    const ax = x + c.ax * scale;
                    const ay = y + c.ay * scale;
                    const bx = x + c.bx * scale;
                    const by = y + c.by * scale;
                    const pinch = shapeProfile(0.5);
                    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
                    const mc = mid([ax, ay], [bx, by]);
                    const squeeze = (pt) => [mc[0] + (pt[0] - mc[0]) * pinch, mc[1] + (pt[1] - mc[1]) * pinch];
                    const poly = [aTop, squeeze(mid(aTop, bTop)), bTop, bBot, squeeze(mid(aBot, bBot)), aBot];
                    this.markPolygonCells(poly, ox, oy, voxelSize, (col, row) => mark(col, row, 2));
                };
                if (style === 'double') {
                    // Each strut sits on its own side of the outer extents.
                    const sa = (v) => Math.max(voxelSize * 1.5, v * 0.35);
                    drawBridge(-(up0 - sa(up0)), -(up1 - sa(up1)), sa(up0), sa(up0), sa(up1), sa(up1));
                    drawBridge(down0 - sa(down0), down1 - sa(down1), sa(down0), sa(down0), sa(down1), sa(down1));
                } else {
                    const m = (v) => Math.max(voxelSize * 1.5, v);
                    drawBridge(0, 0, m(up0), m(down0), m(up1), m(down1));
                }
                if (style === 'hinge') {
                    const cap = (cx, cy, half) => {
                        const col0 = Math.round((cx - x) / voxelSize) - 1;
                        const rows = Math.max(1, Math.round(half * 2 / voxelSize));
                        const row0 = Math.round((cy - half - y) / voxelSize);
                        for (let r = 0; r < rows; r++) {
                            mark(col0, row0 + r, 3);
                            mark(col0 + 1, row0 + r, 3);
                        }
                    };
                    cap(centerEdge, y + y0 * scale, centerHalf);
                    cap(x + x1 * scale, y + geo.y1 * scale, wingHalf);
                }
                // Backbone from the axis to the wing's pivot and on to its nearest pixels: whatever
                // the style's outline does, these cells hold the two parts together.
                const spine = (ax, ay, bx, by) => {
                    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (voxelSize * 0.5)));
                    for (let k = 0; k <= n; k++) {
                        const col = Math.floor((ax + (bx - ax) * k / n - ox) / voxelSize);
                        const row = Math.floor((ay + (by - ay) * k / n - oy) / voxelSize);
                        mark(col, row, 2); mark(col, row + 1, 2);
                    }
                };
                const axisX = x + x0 * scale, hullY = y + y0 * scale;
                spine(axisX, hullY, x + geo.x1 * scale, y + geo.y1 * scale);
                spine(x + geo.x1 * scale, y + geo.y1 * scale, x + geo.attach.x * scale, y + geo.attach.y * scale);
                this.decorateWingBridge(factionStyle && factionStyle.silhouette, shapeSeed,
                    [centerEdge, hullY], [x + geo.x1 * scale, y + geo.y1 * scale],
                    (up0 + down0) / 2, (up1 + down1) / 2, voxelSize,
                    (px, py, val) => mark(Math.floor((px - ox) / voxelSize), Math.floor((py - oy) / voxelSize), val));
                this.drawJointCells(ctx, cells, wingPalette, ox, oy, voxelSize, factionStyle, isLeft ? 0 : 1, 'x', [{
                    x: x + centerSeg.x * scale,
                    y: y + centerSeg.y * scale,
                    w: centerSeg.width * scale,
                    h: centerSeg.height * scale
                }]);
            });
        }
        this.renderSpineJoints(ctx, layout, segs, x, y, scale, colorOverlay, overlayIntensity, factionStyle);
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
