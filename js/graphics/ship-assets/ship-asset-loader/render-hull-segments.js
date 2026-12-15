"use strict";

import { extendClass } from '../../../core/extend-class-module.js';

import { ShipAssetLoader } from './core.js';

// ShipAssetLoader methods, split from ship-asset-loader.js.
extendClass(ShipAssetLoader, {
    /**
     * Draw segmented hull: back → wings → center → front.
     * Prefer dedicated segment PNGs; else distinct procedural blocks
     * (full-sprite UV crop only as last soft fallback — it looks fused).
     */
    renderHullSegments(ctx, shipModel, x, y, scale, colorOverlay, overlayIntensity, renderOptions) {
        this.withShipVoxelRaster(shipModel, x, y, scale, () => {
            this.drawMirrored(ctx, this.hullDrawBox(shipModel, x, y, scale),
                (c) => this.renderHullSegmentParts(c, shipModel, x, y, scale, colorOverlay, overlayIntensity, renderOptions),
                shipModel);
        });
    },

    /** The room a hull can paint into, with a margin for turned wings and strut ornaments. */
    hullDrawBox(shipModel, x, y, scale) {
        const segs = (shipModel && shipModel.layout && shipModel.layout.segments) || [];
        if (!segs.length) return null;
        const x0 = Math.min(...segs.map((s) => s.x)), x1 = Math.max(...segs.map((s) => s.x + s.width));
        const y0 = Math.min(...segs.map((s) => s.y)), y1 = Math.max(...segs.map((s) => s.y + s.height));
        const m = Math.max(x1 - x0, y1 - y0) * 0.6;
        return { x0: x + (x0 - m) * scale, x1: x + (x1 + m) * scale, y0: y + (y0 - m) * scale, y1: y + (y1 + m) * scale };
    },

    /**
     * Draw the hull and widen it to mirror symmetry about the ship axis: whatever one side has and the
     * other lacks (joints and odd-width parts round a pixel apart) is filled in from the mirror image.
     */
    drawMirrored(ctx, area, draw, shipModel) {
        const t = ctx.getTransform ? ctx.getTransform() : null;
        const anchor = this._shipVoxelAnchor, cv = ctx.canvas;
        if (!t || !anchor || !area || !cv || !cv.width || !cv.height || t.b || t.c || !(t.a > 0)) return draw(ctx);
        // Only as big as the ship (both mirror halves): full-canvas layers cost a screen's worth per frame.
        const axis = Math.round(t.a * anchor.x + t.e);
        const reach = Math.ceil(Math.max(Math.abs(axis - (t.a * area.x0 + t.e)), Math.abs(t.a * area.x1 + t.e - axis)));
        const bx = Math.max(0, axis - reach), by = Math.max(0, Math.floor(t.d * area.y0 + t.f));
        const bw = Math.min(cv.width, axis + reach) - bx, bh = Math.min(cv.height, Math.ceil(t.d * area.y1 + t.f)) - by;
        if (bw < 1 || bh < 1) return draw(ctx);
        const layer = (key) => {
            const el = this[key] || (this[key] = document.createElement('canvas'));
            if (el.width !== bw || el.height !== bh) { el.width = bw; el.height = bh; }
            const c = el.getContext('2d');
            c.setTransform(1, 0, 0, 1, 0, 0);
            c.globalCompositeOperation = 'source-over';
            c.clearRect(0, 0, el.width, el.height);
            c.imageSmoothingEnabled = false;
            return c;
        };
        const own = layer('_mirrorSrc');
        own.setTransform(t.a, 0, 0, t.d, t.e - bx, t.f - by);
        draw(own);
        const out = layer('_mirrorOut');
        out.drawImage(this._mirrorSrc, 0, 0);
        out.globalCompositeOperation = 'destination-over';
        this._mirrorAxis = axis;
        out.translate(2 * (axis - bx), 0);
        out.scale(-1, 1);
        out.drawImage(this._mirrorSrc, 0, 0);
        if (shipModel) this.joinLooseParts(out, shipModel, Math.max(1, Math.round((this._shipVoxelCell || 1) * t.a)));
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(this._mirrorOut, bx, by);
        ctx.restore();
    },

    /** Whether the player turned, moved or resized anything. */
    isReshaped(loadout) {
        const L = loadout || {};
        return !!(L.wingRotation || L.wingOffsetX || L.wingOffsetY
            || Object.values(L.segmentScale || {}).some((v) => v && (v.x !== 1 || v.y !== 1)));
    },

    /**
     * No part floats. The struts are placed from the unturned wing shape, so a turned or resized wing can miss
     * them: whatever is painted but not touching the rest gets a strut to it, found from the real pixels.
     * Only reshaped ships are checked, and each shape only once (the struts are remembered).
     */
    joinLooseParts(out, shipModel, cell) {
        const layout = shipModel.layout || {}, L = layout.loadout || {};
        if (!this.isReshaped(L)) return;
        const W = out.canvas.width, H = out.canvas.height;
        const key = [W, H, cell, L.wingRotation, JSON.stringify((layout.segments || []).map((g) => [g.id, g.x, g.y, g.width, g.height])),
            (layout.segments || []).map((g) => this.resolveSegmentVariantOverride(shipModel, g.id)).join(), shipModel.id, shipModel.faction].join('|');
        const cache = this._joinCache || (this._joinCache = new Map());
        let struts = cache.get(key);
        if (!struts) {
            struts = this.findStruts(out.getImageData(0, 0, W, H).data, W, H, cell);
            if (cache.size > 40) cache.clear();
            cache.set(key, struts);
        }
        out.save();
        out.setTransform(1, 0, 0, 1, 0, 0);
        out.globalCompositeOperation = 'destination-over';           // behind the hull
        (struts.crumbs || []).forEach((i) => out.clearRect(i % W, (i / W) | 0, 1, 1));
        struts.forEach((r) => { out.fillStyle = r.color; out.fillRect(r.x, r.y, r.size, r.size); });
        out.restore();
    },

    /** Squares that connect every painted island to the largest one, each along its shortest way. */
    findStruts(data, W, H, cell) {
        const N = W * H, label = new Int32Array(N), groups = [null];
        const solid = (i) => data[i * 4 + 3] > 200;
        const each = (i, fn) => {
            const x = i % W, y = (i / W) | 0;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                if ((dx || dy) && x + dx >= 0 && x + dx < W && y + dy >= 0 && y + dy < H) fn(i + dy * W + dx);
            }
        };
        for (let i = 0; i < N; i++) {
            if (label[i] || !solid(i)) continue;
            const id = groups.length, own = [i];
            label[i] = id;
            for (let k = 0; k < own.length; k++) each(own[k], (j) => { if (!label[j] && solid(j)) { label[j] = id; own.push(j); } });
            groups.push(own);
        }
        // Crumbs (a few voxels torn off by turning or resizing) are removed, not tied on with a strut.
        const struts = [];
        struts.crumbs = [];
        const least = 6 * Math.max(1, cell) * Math.max(1, cell);
        for (let id = groups.length - 1; id > 0; id--) {
            if (groups[id].length >= least || groups.length < 3) continue;
            groups[id].forEach((i) => { struts.crumbs.push(i); label[i] = 0; data[i * 4 + 3] = 0; });
            groups.splice(id, 1);
        }
        groups.forEach((g, id) => { if (g) g.forEach((i) => { label[i] = id; }); });
        if (groups.length < 3) return struts;
        let main = 1;
        groups.forEach((g, id) => { if (g && g.length > groups[main].length) main = id; });
        const joined = new Set([main]), body = groups[main].slice();
        const size = Math.max(1, cell);
        for (let round = 1; round < groups.length; round++) {
            // Breadth first from everything joined so far to the nearest loose island.
            const from = new Int32Array(N).fill(-2), queue = body.slice();
            queue.forEach((i) => { from[i] = -1; });
            let hit = -1;
            for (let k = 0; k < queue.length && hit < 0; k++) {
                each(queue[k], (j) => {
                    if (hit >= 0 || from[j] !== -2) return;
                    from[j] = queue[k];
                    if (label[j] && !joined.has(label[j])) hit = j;
                    else queue.push(j);
                });
            }
            if (hit < 0) break;
            const id = label[hit];
            const color = `rgb(${data[hit * 4] * 0.7 | 0},${data[hit * 4 + 1] * 0.7 | 0},${data[hit * 4 + 2] * 0.7 | 0})`;
            for (let i = hit; i >= 0; i = from[i]) {
                struts.push({ x: (i % W) - (size >> 1), y: ((i / W) | 0) - (size >> 1), size, color });
                if (from[i] >= 0 && !label[i]) body.push(i);
            }
            joined.add(id);
            groups[id].forEach((i) => body.push(i));
        }
        return struts;
    },

    /**
     * Run draw() with the ship-wide voxel size and a ship-anchored lattice
     * active, so every part drawn inside (hull, wings, bridges, modules)
     * shares one resolution and lines up instead of sitting a sub-cell apart.
     */
    withShipVoxelRaster(shipModel, x, y, scale, draw) {
        const prevCell = this._shipVoxelCell;
        const prevAnchor = this._shipVoxelAnchor;
        this._shipVoxelCell = this.shipVoxelCell(shipModel, scale);
        // Lattice x-origin = the ship's mirror axis (midpoint of the two wings, else the body),
        // so mirrored parts snap to mirrored cells at every resolution / zoom. Anchored at the
        // left edge instead, an odd-width ship put the axis mid-cell and the two wings rounded
        // in opposite directions (one voxel off).
        const segs = (shipModel && shipModel.layout && shipModel.layout.segments) || [];
        const wl = segs.find((s) => s.id === 'wingLeft');
        const wr = segs.find((s) => s.id === 'wingRight');
        const cs = segs.find((s) => s.id === 'center');
        let axisX = x;
        if (wl && wr) axisX = x + ((wl.x + wr.x + wr.width) / 2) * scale;
        else if (cs) axisX = x + (cs.x + cs.width / 2) * scale;
        this._shipVoxelAnchor = { x: this.devicePx(axisX), y: this.devicePx(y) };
        try {
            draw();
        } finally {
            this._shipVoxelCell = prevCell;
            this._shipVoxelAnchor = prevAnchor;
        }
    },

    /**
     * Lay out collected joint voxels ("col,row" on the ship lattice) as one
     * outlined, faction-plated part — same treatment as every hull piece.
     */
    /**
     * Faction dressing of one joint row, painted inside the filled area (mirrored by `put`).
     * `from`..`to` = columns from the outer edge to the axis, `n` = row within the joint. Deterministic.
     */
    jointDetail(silhouette, n, from, to, seed, put) {
        const hash = (k) => { const v = Math.sin((k + 1) * 12.9898 + seed * 78.233) * 43758.5453; return v - Math.floor(v); };
        const width = to - from + 1;
        const accent = (col) => { if (col >= from && col <= to) put(col, 3); };
        if (silhouette === 'spikes') {
            // Chevron thorns running from the edge towards the axis.
            for (let k = 0; k < width; k++) if ((n + width - k) % 5 === 0) accent(from + k);
        } else if (silhouette === 'rings') {
            // Stacked rings: every fourth row lit across.
            if (n % 4 === 1) for (let col = from; col <= to; col++) accent(col);
        } else if (silhouette === 'scrap') {
            // Welded patch plates of uneven width plus the odd cross brace.
            const patch = Math.floor(hash(n >> 2) * width);
            for (let k = 0; k < 2; k++) accent(from + patch + k);
            if (n % 6 === 2) for (let col = from; col <= to; col++) accent(col);
        } else if (silhouette === 'circuit') {
            // Two conductor runs tied by rungs.
            const rail = from + Math.max(1, Math.round(width * 0.3));
            accent(rail);
            if (n % 4 === 1) for (let col = from; col <= rail; col++) accent(col);
            if (n % 3 === 0) accent(to - 1);
        } else {
            // Modular: bulkhead seams and a centre channel.
            if (n % 4 === 0) for (let col = from + 1; col <= to; col++) accent(col);
            else accent(to);
        }
    },

    drawJointCells(ctx, cells, palette, ox, oy, voxelSize, factionStyle, seedIndex, openAxis = null, insideRects = null) {
        if (!cells.size) return;
        let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
        cells.forEach((val, key) => {
            const [c, r] = key.split(',').map(Number);
            c0 = Math.min(c0, c); c1 = Math.max(c1, c);
            r0 = Math.min(r0, r); r1 = Math.max(r1, r);
        });
        const grid = this.blankGrid(c1 - c0 + 1, r1 - r0 + 1);
        cells.forEach((val, key) => {
            const [c, r] = key.split(',').map(Number);
            grid[r - r0][c - c0] = val;
        });
        this.outlineJointEdges(grid, openAxis);
        // Where the joint runs under a part it joins, it gets no outline:
        // a part's silhouette can dip inward there, and the joint's dark
        // edge then drew a stray line into the part's flank.
        if (insideRects && insideRects.length) {
            for (let r = 0; r < grid.length; r++) {
                for (let c = 0; c < grid[r].length; c++) {
                    if (grid[r][c] !== 1) continue;
                    const px = ox + (c0 + c + 0.5) * voxelSize;
                    const py = oy + (r0 + r + 0.5) * voxelSize;
                    if (insideRects.some((q) => px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h)) {
                        grid[r][c] = 2;
                    }
                }
            }
        }
        this.applyFactionPlating(grid, factionStyle ? factionStyle.silhouette : 'modular', seedIndex);
        this.drawPixelGridHull(
            ctx, grid, palette, ox + c0 * voxelSize, oy + r0 * voxelSize,
            grid[0].length * voxelSize, grid.length * voxelSize, voxelSize
        );
    },

    /**
     * Call mark(col, row) for every ship-lattice voxel whose centre lies in
     * the polygon (screen px). Even-odd ray test; fine for the convex-ish
     * joint shapes.
     */
    markPolygonCells(poly, ox, oy, voxelSize, mark) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        poly.forEach(([px, py]) => {
            minX = Math.min(minX, px); maxX = Math.max(maxX, px);
            minY = Math.min(minY, py); maxY = Math.max(maxY, py);
        });
        const c0 = Math.floor((minX - ox) / voxelSize);
        const c1 = Math.ceil((maxX - ox) / voxelSize);
        const r0 = Math.floor((minY - oy) / voxelSize);
        const r1 = Math.ceil((maxY - oy) / voxelSize);
        for (let row = r0; row <= r1; row++) {
            const cy = oy + (row + 0.5) * voxelSize;
            for (let col = c0; col <= c1; col++) {
                const cx = ox + (col + 0.5) * voxelSize;
                let inside = false;
                for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                    const [xi, yi] = poly[i];
                    const [xj, yj] = poly[j];
                    if ((yi > cy) !== (yj > cy)
                        && cx < (xj - xi) * (cy - yi) / (yj - yi) + xi) inside = !inside;
                }
                if (inside) mark(col, row);
            }
        }
    },

    /**
     * Outline a joint only along its long sides. Its ends sit under the
     * parts it joins; outlining them left dark caps poking out around the
     * parts' silhouettes. openAxis 'x' = runs sideways (wing bridge),
     * 'y' = runs fore/aft (spine joint).
     */
    outlineJointEdges(g, openAxis) {
        if (!openAxis) {
            this.outlineGridEdges(g);
            return;
        }
        const rows = g.length;
        const cols = g[0].length;
        const src = g.map((row) => row.slice());
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (src[r][c] !== 2) continue;
                const empty = openAxis === 'x'
                    ? (r === 0 || !src[r - 1][c] || r === rows - 1 || !src[r + 1][c])
                    : (c === 0 || !src[r][c - 1] || c === cols - 1 || !src[r][c + 1]);
                if (empty) g[r][c] = 1;
            }
        }
    },

    /**
     * Vertical spine joints nose→body→aft, the fore/aft counterpart of the
     * wing bridges: when a part is moved away, a plated strut keeps it
     * visibly attached instead of floating. Drawn before the parts, so it
     * only shows in the gap.
     */
    renderSpineJoints(ctx, layout, segs, x, y, scale, colorOverlay, overlayIntensity, factionStyle, shipModel = null) {
        const paths = this.spineJointPaths(layout, scale, shipModel);
        if (!paths.length) return;
        const palette = this.buildHullPartPalette(colorOverlay, overlayIntensity, factionStyle);
        const voxelSize = this.hullPartResolution(
            1, 1, Number(layout.loadout && layout.loadout.voxelScale) || 0.5, scale
        ).cell;
        const ox = Math.round(x);
        const oy = Math.round(y);
        // Silhouette along the joint: 0 = upper part, 1 = lower part.
        const profileFor = (style) => (t) => {
            const pinch = Math.abs(t * 2 - 1);
            if (style === 'plate') return 1;
            if (style === 'hinge') return 0.4 + 0.6 * pinch;
            if (style === 'double') return 0.9 + 0.1 * pinch;
            return 1;
        };
        paths.forEach((path, index) => {
            const style = path.style;
            const profile = profileFor(style);
            // Reach a little into both parts so the joint is seated, not
            // butted against their outlines.
            const topY = path.seatY0 * scale;
            const botY = path.seatY1 * scale;
            const topX = path.x0 * scale;
            const botX = path.x1 * scale;
            const halfTop = Math.max(voxelSize, path.half0 * scale);
            const halfBot = Math.max(voxelSize, path.half1 * scale);
            const span = botY - topY;
            const cells = new Map();
            const firstRow = Math.floor(topY / voxelSize);
            const lastRow = Math.ceil(botY / voxelSize);
            // Built mirror-symmetric around the parts' shared centre seam:
            // one side is computed in whole voxels and mirrored, so both
            // halves always get the same count. Rounding each strut edge
            // separately left one side a voxel wider than the other.
            for (let row = firstRow; row <= lastRow; row++) {
                // Corner to corner: interpolate across the gap itself, not the seated overlap.
                const t = Math.max(0, Math.min(1, (row * voxelSize + voxelSize / 2 - path.y0 * scale) / Math.max(1, (path.y1 - path.y0) * scale)));
                const half = halfTop + (halfBot - halfTop) * t;
                // Same seam the parts' even-column grids are centred on
                // (their lattice is anchored at the rounded ship origin ox).
                const axis = Math.round((x + topX + (botX - topX) * t - ox) / voxelSize);
                const outer = Math.max(1, Math.round(half * profile(t) / voxelSize));
                // Columns on the left of the seam: axis-outer .. axis-1.
                let from = axis - outer;
                let to = axis - 1;
                if (style === 'double') {
                    // Two posts flush with the outer edges, 35 % of the side.
                    to = from + Math.max(1, Math.round(outer * 0.7)) - 1;
                    if (to >= axis - 1 && outer > 1) to = axis - 2;
                }
                const put = (col, val) => {
                    cells.set(col + ',' + row, val);
                    cells.set((2 * axis - 1 - col) + ',' + row, val);
                };
                for (let col = from; col <= to; col++) put(col, 2);
                this.jointDetail(factionStyle && factionStyle.silhouette, row - firstRow, from, to, index, put);
            }
            if (style === 'hinge') {
                // Accent collars where the joint meets each part.
                [[topX, firstRow, halfTop, 1], [botX, lastRow, halfBot, -1]].forEach(([cx, row, half, dir]) => {
                    const axis = Math.round((x + cx - ox) / voxelSize);
                    const outer = Math.max(1, Math.round(half / voxelSize));
                    for (let col = axis - outer; col < axis + outer; col++) {
                        cells.set(col + ',' + row, 3);
                        cells.set(col + ',' + (row + dir), 3);
                    }
                });
            }
            const frames = [path.upperId, path.lowerId]
                .map((id) => (layout.segments || []).find((seg) => seg.id === id))
                .filter(Boolean)
                .map((seg) => ({ x: x + seg.x * scale, y: y + seg.y * scale, w: seg.width * scale, h: seg.height * scale }));
            this.drawJointCells(ctx, cells, palette, ox, oy, voxelSize, factionStyle, 2 + index, 'y', frames);
        });
    },

    /**
     * Nose→body and body→aft joint centrelines in layout units. Shared by
     * the renderer and the hangar hit test / focus marker, so what you can
     * click is exactly what is drawn. y0..y1 is the visible gap; seatY0/1
     * reach into the parts where the joint is anchored.
     */
    spineJointPaths(layout, scale = 1, shipModel = null) {
        const segs = (layout && layout.segments) || [];
        const byId = {};
        segs.forEach((seg) => { byId[seg.id] = seg; });
        const loadout = (layout && layout.loadout) || {};
        // A joint fills the whole gap, corner to corner; its style only changes how it is filled.
        return [['front', 'center'], ['center', 'back']]
            .map(([a, b]) => [byId[a], byId[b]])
            .filter(([upper, lower]) => upper && lower)
            .map(([upper, lower]) => {
                // Nose↔core and core↔aft are tuned independently.
                const id = upper.id === 'front' ? 'spineFront' : 'spineBack';
                const joint = window.resolveSpineJoint(loadout, id);
                const wide = Number((loadout.spineJointScale || {})[id]) || 1;
                const path = {
                    id: id,
                    style: joint.style,
                    upperId: upper.id,
                    lowerId: lower.id,
                    x0: upper.x + upper.width / 2,
                    x1: lower.x + lower.width / 2,
                    y0: upper.y + upper.height,
                    y1: lower.y,
                    seatY0: upper.y + upper.height * 0.75,
                    seatY1: lower.y + lower.height * 0.25,
                    half0: upper.width / 2 * wide,
                    half1: lower.width / 2 * wide
                };
                if (!shipModel) return path;
                // Each end sits on what its part really paints there, and is never wider than that side.
                [[upper, 1, '0'], [lower, -1, '1']].forEach(([part, side, end]) => {
                    const face = this.paintedFace(part, shipModel, scale, side, path['half' + end]);
                    if (!face) return;
                    path['y' + end] = face.y; path['x' + end] = face.x; path['half' + end] = face.half;
                    path['seatY' + end] = face.seat;
                });
                return path;
            })
            // Touching parts need no joint, and the outer part can hide it.
            .filter((path) => path.seatY1 > path.seatY0 && path.y1 - path.y0 > 0.5
                && !(path.id === 'spineFront' ? loadout.hideSpineFront : loadout.hideSpineBack));
    },

    /**
     * How a link meets a body part's side facing down (side 1) or up (-1): never wider than the part is painted,
     * and seated as deep as it takes for the part to be that wide. { x, y, half, seat } in layout units.
     */
    paintedFace(seg, shipModel, scale, side, want) {
        const lit = this.bodyLitCells(seg, shipModel, scale);
        if (!lit || !lit.pts.length) return null;
        const rows = new Map();
        lit.pts.forEach(([px, py]) => {
            const r = rows.get(py) || [px, px];
            rows.set(py, [Math.min(r[0], px), Math.max(r[1], px)]);
        });
        const order = Array.from(rows.keys()).sort((u, v) => side * (v - u));      // from the facing edge inwards
        const width = (py) => rows.get(py)[1] - rows.get(py)[0] + lit.cell;
        const half = Math.min(want, Math.max(...order.map(width)) / 2);
        const deep = order.find((py) => width(py) >= half * 2 - lit.cell);
        const [x0, x1] = rows.get(deep);
        return { x: (x0 + x1) / 2, y: order[0] + side * lit.cell / 2, half, seat: deep - side * lit.cell * 2 };
    },

    /** Every wing is joined to the body, always — there is no free-flying wing. */
    wingConnectionVisible(layout) {
        return ((layout && layout.segments) || []).some((seg) => seg.id === 'wingLeft' || seg.id === 'wingRight');
    },

    /**
     * Wing joint extents above (up) and below (down) the centreline at the
     * hull end (0) and wing end (1), as strength fractions. Both wings use
     * the same values, so left and right stay mirror images.
     */
    wingJointSides(loadout) {
        const lo = loadout || {};
        const sides = lo.wingJointSides;
        if (sides) return sides;
        const start = Number(lo.wingConnectionWidth) || 0.1;
        const end = Number(lo.wingConnectionWidthEnd) || start;
        return { up0: start, down0: start, up1: end, down1: end };
    },

    /** True if segments AB and CD properly intersect (shared by bridge pairing). */
    segmentsCross(a, b, c, d) {
        const ccw = (p, q, r) => (r[1] - p[1]) * (q[0] - p[0]) > (q[1] - p[1]) * (r[0] - p[0]);
        return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
    },

    /**
     * Hull↔wing bridge in layout units: a trapezoid between two knobs.
     *   OFFSET (wingConnectionY)     → hull end height on the body flank
     *   wingConnectionYEnd           → slide along the wing root
     *   wingConnectionWidth / End    → strength at each end
     * Always meets the wing at its root (rotation pivot), never at whichever
     * lit pixel swung closest to the hull — that pulled the strut onto a tip
     * or corner and crossed the two long sides into a bowtie.
     */
    wingBridgeGeometry(seg, centerSeg, shipModel, scale) {
        const loadout = (shipModel && shipModel.layout && shipModel.layout.loadout) || {};
        const left = seg.id === 'wingLeft';
        const vis = this.wingVisibleRect(seg, shipModel, scale);
        const root = this.wingRootAttach(seg, shipModel, scale);
        const attach = this.wingAttachPoint(seg, shipModel, scale);
        const connectionY = Math.max(-1, Math.min(1, Number(loadout.wingConnectionY) || 0));
        const connectionYEnd = Math.max(-1, Math.min(1, Number(loadout.wingConnectionYEnd) || 0));
        const deg = Math.max(-180, Math.min(180, Number(loadout.wingRotation) || 0));
        const ang = deg * Math.PI / 180 * (left ? -1 : 1);
        const dirX = (left ? -1 : 1) * Math.cos(ang);
        const dirY = (left ? -1 : 1) * Math.sin(ang);
        // Root tangent with +n toward aft so L/R share nose/aft meaning.
        let nX = left ? dirY : -dirY;
        let nY = left ? -dirX : dirX;
        if (nY < 0) { nX = -nX; nY = -nY; }
        const sides = this.wingJointSides(loadout);
        const hullUnit = centerSeg.height;
        const segs = (shipModel.layout && shipModel.layout.segments) || [];
        const other = segs.find((s) => s.id === (left ? 'wingRight' : 'wingLeft'));
        const otherRoot = other ? this.wingRootAttach(other, shipModel, scale) : root;
        const rootH = Math.max(1, (root.height + otherRoot.height) * 0.5);
        const up0 = Math.max(0.5, hullUnit * sides.up0);
        const down0 = Math.max(0.5, hullUnit * sides.down0);
        // Fallback half-widths only when the wing edge can't be sampled.
        const maxEnd = Math.max(0.5, Math.min(rootH, hullUnit) * Math.max(sides.up1, sides.down1));
        const endShift = connectionYEnd * rootH * 0.5;
        const hullX = left ? centerSeg.x : centerSeg.x + centerSeg.width;
        const hintY = attach.y + nY * endShift + hullUnit * connectionY * 0.5;
        // Wing edge corners = connection end corners (no capping).
        const pix = this.wingBridgeEnd(seg, shipModel, scale, hullX, hintY);
        let x1 = attach.x + nX * endShift;
        let y1 = hintY;
        let e0 = null;
        let e1 = null;
        let up1 = Math.max(0.5, maxEnd * 0.5);
        let down1 = up1;
        if (pix) {
            x1 = pix.x;
            y1 = pix.y;
            e0 = [pix.topX, pix.topY];
            e1 = [pix.botX, pix.botY];
            up1 = Math.max(0.5, Math.hypot(pix.topX - pix.x, pix.topY - pix.y));
            down1 = Math.max(0.5, Math.hypot(pix.botX - pix.x, pix.botY - pix.y));
        }
        // Hull end tracks the wing meeting height; HULL HEIGHT offsets from it.
        const y0 = (pix ? y1 : attach.y + nY * endShift) + hullUnit * connectionY * 0.5;
        return {
            left,
            x0: hullX,
            y0,
            x1,
            y1: pix ? y1 : y0,
            e0,
            e1,
            attach,
            root,
            dirX, dirY, nX, nY,
            n0: [0, 1],
            n1: [nX, nY],
            up0, down0, up1, down1,
            half0: (up0 + down0) / 2,
            half1: (up1 + down1) / 2,
            endShift,
            vis
        };
    },

    /**
     * Four corners of the bridge. Hull end is vertical; wing end uses the
     * silhouette corners (e0/e1) when present so it shares the wing's nearest
     * side instead of leaving a flat gap beside a turned root.
     */
    wingBridgeCorners(geo, upA, downA, upB, downB, wingOffset) {
        const off = Number(wingOffset) || 0;
        const ax = geo.x0;
        const ay = geo.y0;
        const bx = geo.x1 + geo.nX * off;
        const by = geo.y1 + geo.nY * off;
        const aTop = [ax, ay - upA];
        const aBot = [ax, ay + downA];
        let bTop;
        let bBot;
        if (geo.e0 && geo.e1 && !off) {
            bTop = [geo.e0[0], geo.e0[1]];
            bBot = [geo.e1[0], geo.e1[1]];
        } else {
            bTop = [bx - geo.nX * upB, by - geo.nY * upB];
            bBot = [bx + geo.nX * downB, by + geo.nY * downB];
        }
        return { aTop, aBot, bTop, bBot, ax, ay, bx, by };
    },

});
