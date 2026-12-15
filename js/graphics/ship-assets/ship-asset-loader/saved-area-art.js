"use strict";

import { extendClass } from '../../../core/extend-class-module.js';

import { ShipAssetLoader } from './core.js';

// Hull areas rendered in Asset-Gen replace the built-in shape of their style (hangar, wizard, combat).
// Registry (localStorage vf_area_art_v1): "faction|startShip|area|style" -> picture path.
const KEY = 'vf_area_art_v1';

extendClass(ShipAssetLoader, {
    /** (Re)read the registry and load the pictures; call after Asset-Gen changed it. */
    reloadAreaArt(bust) {
        let all = {};
        try { all = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { all = {}; }
        const art = this._areaArt = new Map();
        this._areaArtVersion = (this._areaArtVersion || 0) + 1;
        return Promise.all(Object.keys(all).map((key) => new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const cells = this.readAreaArt(img);
                if (cells && art === this._areaArt) { art.set(key, cells); this._areaArtVersion += 1; }
                resolve();
            };
            img.onerror = () => resolve();
            img.src = all[key] + (bust ? '?v=' + bust : '');
        })));
    },

    /** Picture -> palette indices (1 edge, 4 shade, 2 hull, 5 light), cut to the painted pixels. */
    readAreaArt(img) {
        const canvas = document.createElement('canvas');
        const w = canvas.width = img.naturalWidth;
        const h = canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, w, h).data;
        const cells = [];
        for (let r = 0; r < h; r++) {
            const row = [];
            for (let c = 0; c < w; c++) {
                const i = 4 * (r * w + c);
                const key = Math.min(d[i], d[i + 2]) - d[i + 1] > 14 && d[i] - d[i + 1] > 28;
                const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
                row.push(d[i + 3] < 128 || key ? 0 : (l < 0.2 ? 1 : l < 0.45 ? 4 : l < 0.75 ? 2 : 5));
            }
            cells.push(row);
        }
        const b = this.litBounds(cells);
        return b ? cells.slice(b.y0, b.y1).map((row) => row.slice(b.x0, b.x1)) : null;
    },

    /**
     * The built-in grid, or the rendered picture in its place: it fills the same box the built-in shape covers,
     * so layout, wing joints and hit areas stay where they are.
     */
    withAreaArt(grid, factionStyle, shapeSeed, segId, variant) {
        const out = this.sameShapeSize(this.paintAreaArt(grid, factionStyle, shapeSeed, segId, variant), factionStyle, shapeSeed, segId, variant);
        return /^wing/.test(segId) ? out : this.trimOverhang(out);
    },

    /** A top or bottom row that is only outline and wider than the part read as a dark stroke: cut to the part. */
    trimOverhang(grid) {
        const lit = grid.map((row, r) => (row.some(Boolean) ? r : -1)).filter((r) => r >= 0);
        if (lit.length < 2) return grid;
        [[lit[0], lit[1]], [lit[lit.length - 1], lit[lit.length - 2]]].forEach(([end, inner]) => {
            if (!grid[end].every((v) => v === 0 || v === 1)) return;
            grid[end] = grid[end].map((v, c) => (grid[inner][c] ? v : 0));
        });
        return grid;
    },

    /** Choosing another shape never resizes a part: its painted box is stretched onto the standard shape's. */
    sameShapeSize(grid, factionStyle, shapeSeed, segId, variant) {
        if (/^wing/.test(segId)) return grid;      // wings are built to size (buildWingGrid `like`): resampling tore them
        const build = { front: 'buildNoseGrid', center: 'buildCenterGrid', back: 'buildAftGrid' }[segId];
        if (!grid || !grid.length || !build) return grid;
        const std = this.hullShapeVariantIndex(shapeSeed, segId, this.bodyShapeVariantCount(segId), factionStyle);
        if (variant === std) return grid;
        const cols = grid[0].length, rows = grid.length;
        const base = this[build](cols, rows, factionStyle, std);
        const from = this.litBounds(grid), to = this.litBounds(this.paintAreaArt(base, factionStyle, shapeSeed, segId, std));
        if (!from || !to) return grid;
        const out = this.blankGrid(cols, rows);
        const w = to.x1 - to.x0, h = to.y1 - to.y0;
        for (let r = 0; r < h; r++) {
            for (let c = 0; c < w; c++) {
                out[to.y0 + r][to.x0 + c] = grid[from.y0 + Math.floor((r + 0.5) * (from.y1 - from.y0) / h)][from.x0 + Math.floor((c + 0.5) * (from.x1 - from.x0) / w)];
            }
        }
        return out;
    },

    paintAreaArt(grid, factionStyle, shapeSeed, segId, variant) {
        if (this._noAreaArt || !factionStyle || typeof factionShipStyles === 'undefined') return grid;
        if (!this._areaArt) this.reloadAreaArt();
        if (!this._areaArt.size) return grid;
        const wing = /^wing/.test(segId);
        const tail = '|' + shapeSeed + '|' + (wing ? 'wing' : segId) + '|' + variant;
        let art = null;
        this._areaArt.forEach((cells, key) => {
            if (!art && key.endsWith(tail)
                && factionShipStyles.getFactionStyle(key.slice(0, key.indexOf('|'))).silhouette === factionStyle.silhouette) art = cells;
        });
        const box = art && this.litBounds(grid);
        if (!box) return grid;
        let source = art;
        if (wing) {
            // The broad end belongs to the hull: left on the right wing, mirrored on the left wing.
            const half = art[0].length / 2;
            let inner = 0, outer = 0;
            art.forEach((row) => row.forEach((v, c) => { if (v) { if (c < half) inner++; else outer++; } }));
            if ((outer > inner) !== (segId === 'wingLeft')) source = art.map((row) => row.slice().reverse());
        }
        const out = this.blankGrid(grid[0].length, grid.length);
        const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
        for (let r = 0; r < bh; r++) {
            for (let c = 0; c < bw; c++) {
                out[box.y0 + r][box.x0 + c] = source[Math.floor((r + 0.5) * source.length / bh)][Math.floor((c + 0.5) * source[0].length / bw)];
            }
        }
        if (!wing) this.mirrorGridLeftToRight(out);
        return out;
    },
});
