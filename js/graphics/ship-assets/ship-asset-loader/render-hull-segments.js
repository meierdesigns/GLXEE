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
            this.renderHullSegmentParts(ctx, shipModel, x, y, scale, colorOverlay, overlayIntensity, renderOptions);
        });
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
    renderSpineJoints(ctx, layout, segs, x, y, scale, colorOverlay, overlayIntensity, factionStyle) {
        const paths = this.spineJointPaths(layout, scale);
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
            return 0.75 + 0.25 * pinch;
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
                const t = Math.max(0, Math.min(1, (row * voxelSize + voxelSize / 2 - topY) / span));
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
                for (let col = from; col <= to; col++) {
                    cells.set(col + ',' + row, 2);
                    cells.set((2 * axis - 1 - col) + ',' + row, 2);
                }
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
    spineJointPaths(layout, scale = 1) {
        const segs = (layout && layout.segments) || [];
        const byId = {};
        segs.forEach((seg) => { byId[seg.id] = seg; });
        const loadout = (layout && layout.loadout) || {};
        // Strength alone sets the joint's outer width; styles only change
        // how that width is filled, so switching style never resizes it.
        const plateMul = 1;
        return [['front', 'center'], ['center', 'back']]
            .map(([a, b]) => [byId[a], byId[b]])
            .filter(([upper, lower]) => upper && lower)
            .map(([upper, lower]) => {
                // Nose↔core and core↔aft are tuned independently.
                const id = upper.id === 'front' ? 'spineFront' : 'spineBack';
                const joint = window.resolveSpineJoint(loadout, id);
                const startFrac = joint.width;
                const endFrac = joint.widthEnd || startFrac;
                const offsetX = joint.x;
                const narrow = Math.min(upper.width, lower.width);
                // Offset slides the joint sideways within the narrower part.
                const shift = offsetX * narrow * 0.4;
                return {
                    id: id,
                    style: joint.style,
                    upperId: upper.id,
                    lowerId: lower.id,
                    x0: upper.x + upper.width / 2 + shift,
                    x1: lower.x + lower.width / 2 + shift,
                    y0: upper.y + upper.height,
                    y1: lower.y,
                    seatY0: upper.y + upper.height * 0.75,
                    seatY1: lower.y + lower.height * 0.25,
                    half0: narrow * startFrac * plateMul,
                    half1: narrow * endFrac * plateMul
                };
            })
            // Touching parts need no joint, and the outer part can hide it.
            .filter((path) => path.seatY1 > path.seatY0 && path.y1 - path.y0 > 0.5
                && !(path.id === 'spineFront' ? loadout.hideSpineFront : loadout.hideSpineBack));
    },

    /**
     * A wing bridge is drawn as long as it still has length once both ends
     * are tucked under the parts they join — i.e. until the wing root really
     * sits inside the hull. Measuring against the hull's bounding box alone
     * hid it too early: faction hulls taper inward, so a visible air gap
     * opens well before the wing clears the box edge. Hidden also when the
     * wing panel switched the joint off.
     */
    wingConnectionVisible(layout, isLeft, centerEdge, wingEdge, scale) {
        if (layout.loadout && layout.loadout.hideWingConnection) return false;
        const gap = isLeft ? centerEdge - wingEdge : wingEdge - centerEdge;
        const center = (layout.segments || []).find((seg) => seg.id === 'center');
        const voxel = this.hullPartResolution
            ? this.hullPartResolution(1, 1, Number(layout.loadout && layout.loadout.voxelScale) || 0.5, scale).cell
            : Math.max(1, scale);
        const rootOverlap = voxel * 2;
        // Same reach into the hull as the bridge itself (see renderHullSegmentParts).
        const hullOverlap = Math.max(rootOverlap, center ? center.width * scale * 0.2 : rootOverlap);
        return gap + hullOverlap - rootOverlap > voxel;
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
