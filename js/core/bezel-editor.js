"use strict";

/**
 * DevMode Bezel Editor — resolution, regions, organic, live/flux/export.
 * Default contract: SLICE=32, GRID=192, RIM=56u (editable per pack).
 */
(function () {
    const DEF_SLICE = 32;
    const DEF_GRID = 192;
    const RIM_U = 56;
    const STORE_KEY = 'vf-bezel-pack-edit-v1';
    const OPEN_KEY = 'vf-bezel-editor-open-v1';
    const GEOM_KEY = 'vf-bezel-editor-geom-v1';
    const UI_KEY = 'vf-bezel-editor-ui-v1';
    const SAVED_KEY = 'vf-bezel-saved-v1';
    const FACTIONS = ['terran', 'kronax', 'pirate', 'machine', 'voidborn'];
    const RES_PRESETS = [
        { slice: 16, grid: 96, label: '16 / 96' },
        { slice: 24, grid: 144, label: '24 / 144' },
        { slice: 32, grid: 192, label: '32 / 192 ★' },
        { slice: 48, grid: 288, label: '48 / 288' },
        { slice: 64, grid: 384, label: '64 / 384' }
    ];
    const TOKENS = {
        terran: { hull: '#131a26', lit: '#2a3a52', dark: '#05080e', accent: '#c9a24a' },
        kronax: { hull: '#1c0d0a', lit: '#4a1d14', dark: '#060202', accent: '#e0603a' },
        pirate: { hull: '#14160f', lit: '#3a4030', dark: '#040503', accent: '#cdc7a4' },
        machine: { hull: '#071312', lit: '#143832', dark: '#020706', accent: '#50e0a8' },
        voidborn: { hull: '#3a0f36', lit: '#7a2468', dark: '#14041c', accent: '#d45cc0' }
    };
    const REGIONS = [
        ['full', 'FULL'],
        ['tl', 'TL'], ['tr', 'TR'], ['bl', 'BL'], ['br', 'BR'],
        ['top', 'TOP'], ['bottom', 'BOT'], ['left', 'LEFT'], ['right', 'RIGHT'],
        ['topstrip', 'STRIP']
    ];

    const state = {
        open: false,
        tab: 'tile',
        pack: null,
        tone: 2,
        brush: 2,
        region: 'full',
        painting: false,
        blobUrl: null,
        fluxPart: 'full',
        fluxBusy: false,
        fluxStatus: '',
        draftSlice: DEF_SLICE,
        draftGrid: DEF_GRID,
        geom: null
    };

    const UI_TABS = ['contract', 'frame', 'tools', 'palette', 'tile', 'organic', 'live', 'bg', 'crop', 'flux', 'export', 'atlas'];
    const UI_REGIONS = ['full', 'tl', 'tr', 'bl', 'br', 'top', 'bottom', 'left', 'right', 'topstrip'];
    (function loadUi() {
        try {
            const u = JSON.parse(localStorage.getItem(UI_KEY) || 'null');
            if (!u) return;
            if (UI_TABS.indexOf(u.tab) >= 0) state.tab = u.tab;
            if (UI_REGIONS.indexOf(u.region) >= 0) state.region = u.region;
            if (u.tone >= 0 && u.tone <= 8) state.tone = u.tone | 0;
            if (FACTIONS.indexOf(u.fac) >= 0) state.fac = u.fac;
            state.max = !!u.max;
            if (u.brush >= 1 && u.brush <= 8) state.brush = u.brush | 0;
            if (['full', 'corner', 'edge', 'topstrip'].indexOf(u.fluxPart) >= 0) state.fluxPart = u.fluxPart;
        } catch (e) { /* ignore */ }
    })();
    function saveUi() {
        try {
            localStorage.setItem(UI_KEY, JSON.stringify({
                max: !!state.max, tab: state.tab, fac: (state.pack && state.pack.id) || state.fac, region: state.region, tone: state.tone, brush: state.brush, fluxPart: state.fluxPart
            }));
        } catch (e) { /* ignore */ }
    }

    // Where the game cuts the art (border-image slice); by default the band depth, movable without redrawing.
    // Cut = where the game cuts the art (border-image slice); left/right share one value (horizontal, symmetric),
    // top and bottom can differ (cutT / cutB, 0 = same as horizontal). Inner crop = the same three values for the
    // part towards the glass that is hidden (inner / innT / innB, 0 = no crop on that side).
    function clampCut(p, v) { return Math.max(1, Math.min((p.grid / 2 - 1) | 0, Math.round(v))); }
    function cutOf(p) { return clampCut(p, Number(p.cut) || p.slice); }
    function sidesOf(p) {
        const H = cutOf(p);
        const T = Number(p.cutT) ? clampCut(p, Number(p.cutT)) : H;
        const B = Number(p.cutB) ? clampCut(p, Number(p.cutB)) : H;
        // all ranges are free (0 … half the grid); only the defaults follow: inner = cut, top / bottom = left + right
        const lim = (p.grid / 2 - 1) | 0;
        const ic = function (v, dflt) { const n = Number(v); return n ? Math.max(1, Math.min(lim, n)) : dflt; };
        const oc = function (v) { return Math.max(-lim, Math.min(lim, Number(v) || 0)); };   // negative = the bezel reaches out past the screen edge
        return { cH: H, cT: T, cB: B, iH: ic(p.inner, H), iT: ic(p.innT, T), iB: ic(p.innB, B), oH: oc(p.outer), oT: oc(p.outT), oB: oc(p.outB) };
    }
    // CUT partitions the source. BAND START / END position and clip that
    // art on screen. All three sides use the same size per source cell.
    const BAND_K = 3;
    // The game screen is the same for every bezel: fixed distances (in --bz-u) from the stage edge to the glass.
    // Each bezel is scaled as a whole (never stretched) to fit into that margin, its inner edge flush with the glass.
    const SCREEN_OPEN = { h: 64, t: 72, b: 72 };
    function applySliceVars(bz, p) {
        if (!bz) return;
        const d = sidesOf(p);
        const q = BAND_K / Math.max(1, p.slice);
        const set = function (k, v) { bz.style.setProperty(k, String(Math.round(v * 10000) / 10000)); };
        // Old animation frames cut for other lines would put corner pieces into the sides: stop them at once.
        if (state.animLayoutKey && state.animLayoutKey !== animLayoutKey(p)) revokeAnim();
        const fit = fittedArt(p.cells, p);
        bz.style.setProperty('--fr-slice', [fit.t, fit.h2, fit.b, fit.h2].join(' '));
        // INNER stays where it is (source cell k sits k cells in from the stage edge), OUTER is the other end of the
        // band: the side art is scaled to fill exactly this width.
        const th = function (o, i) { return Math.max(1, i - o) * q; };
        const rim = p.rim || RIM_U;
        const band = { h: th(d.oH, d.iH), t: th(d.oT, d.iT), b: th(d.oB, d.iB) };
        const k = Math.min(SCREEN_OPEN.h / (band.h * rim), SCREEN_OPEN.t / (band.t * rim), SCREEN_OPEN.b / (band.b * rim));
        ['h', 't', 'b'].forEach(function (s) {
            set('--fr-cut-' + s, band[s] * k);
            set('--fr-bk-' + s, band[s] * k);
            set('--fr-ok-' + s, band[s] * k - SCREEN_OPEN[s] / rim);
        });
        bz.setAttribute('data-bz-band', '');
        bz.toggleAttribute('data-bz-out', false);
        applyOpening(bz);
    }
    // The game screen is exactly what lies inside the INNER line (purple in the editor): band thickness minus the
    // outward offset, per side. Same formula as the head script (index.html) and .vf-bezel-glass.
    function applyOpening(bz) {
        const root = document.documentElement;
        let changed = false;
        [['side', 'h'], ['top', 't'], ['bottom', 'b']].forEach(function (s) {
            const n = bz ? (parseFloat(bz.style.getPropertyValue('--fr-bk-' + s[1])) || 0) - (parseFloat(bz.style.getPropertyValue('--fr-ok-' + s[1])) || 0) : 0;
            const value = n > 0 ? 'calc(' + Math.round(n * 10000) / 10000 + ' * var(--fr-rim) * var(--bz-u))' : '';
            if (root.style.getPropertyValue('--fr-open-' + s[0]) === value) return;
            changed = true;
            if (value) root.style.setProperty('--fr-open-' + s[0], value);
            else root.style.removeProperty('--fr-open-' + s[0]);
        });
        if (changed) window.dispatchEvent(new Event('resize'));
    }
    function cropInner(cells) { return cells; }      // the art is never cell-cropped any more: the screen band is set separately
    // WALL TILE: only the part [START .. END] of every wall (between the corners) is the repeating piece. The image the bezel
    // shows is built from the four corners and that part of the walls, so the rest of the wall is simply not used.
    // Pull TILE START outside of the image: every side gets `ext` more cells (slice + ext, grid + 2 ext), the art is generated again
    // with that much empty room, and the cut lines keep their distance from the art.
    function growMargin(ext) {
        const p = state.pack;
        ext = Math.min(Math.round(ext), Math.floor((512 - p.grid) / 2));
        if (!p || ext <= 0) { if (p) p.pad = 0; applyLive(); render(); return; }
        pushHist();
        p.slice += ext;
        p.grid += 2 * ext;
        p.cells = new Uint8Array(p.grid * p.grid);
        p.frames = [];
        ['cut', 'cutT', 'cutB'].forEach(function (k) { if (Number(p[k])) p[k] = Number(p[k]) + ext; });
        p.pad = 0;
        p.pad = ext;
        state.draftSlice = p.slice; state.draftGrid = p.grid;
        generateOrganic(p.cells, p.organic || defaultOrganic(p.id), 'full');
        state.cropOnly = false;
        applyLive();
        render();
    }
    function wallsOf(p) {
        const d = sidesOf(p);
        const room = Math.max(0, p.grid - 2 * Math.max(d.cH, d.cT, d.cB) - 8);
        const a = Math.max(0, Math.min(room, Math.round(Number(p.wallA) || 0)));
        const b = Math.max(0, Math.min(room - a, Math.round(Number(p.wallB) || 0)));
        return { a: a, b: b };
    }
    // TILEABILITY: the wall piece repeats along its wall, so its end has to run into its start. The last M columns are cross-faded into
    // the first M (dithered, per cell) and cut off: column L'-1 is then followed by what really follows it in the art. Done per axis
    // (top / bottom walls along x, left / right walls along y), the corners stay untouched.
    function healSeams(cells, g, d) {
        const Lx = g - 2 * d.cH, Ly = g - d.cT - d.cB;
        const M = Math.max(3, Math.min(14, Math.round(Math.min(Lx, Ly) * 0.2)));
        if (Math.min(Lx, Ly) < 16 || M * 2 >= Math.min(Lx, Ly)) return { cells: cells, g: g };
        // one pass per axis, the same M on both (the image stays square): vert=false shrinks the width, vert=true the height
        const pass = function (c, W, H, c0, c1, vert) {
            const L = c1 - c0;
            const W2 = vert ? W : W - M, H2 = vert ? H - M : H;
            const o = new Uint8Array(W2 * H2);
            for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
                const u = vert ? y : x;
                let su = u;
                if (u >= c0 + L - M) su = u + M;
                else if (u >= c0 && u < c0 + M) {
                    const t = (u - c0 + 0.5) / M, hh = (((x * 73856093) ^ (y * 19349663)) >>> 0) % 1000 / 1000;
                    su = hh < t ? u : c0 + L - M + (u - c0);
                }
                o[y * W2 + x] = vert ? c[su * W + x] : c[y * W + su];
            }
            return { cells: o, w: W2, h: H2 };
        };
        const a = pass(cells, g, g, d.cH, g - d.cH, false);
        const b = pass(a.cells, a.w, a.h, d.cT, g - d.cB, true);
        return { cells: b.cells, g: b.w };
    }
    function composeWalls(cells, p) {
        const d = sidesOf(p);
        const r = composeWalls0(cells, p);
        const composed = healSeams(r.cells, r.g, d);
        // Share one tile phase and corner silhouette across both vertical
        // strips, including when a saved draft or an animation is asymmetric.
        // Leave the draft and the horizontal artwork between the corners intact.
        const art = composed.cells === cells ? cells.slice() : composed.cells;
        const g = composed.g;
        for (let y = 0; y < g; y++) {
            const row = y * g;
            for (let x = 0; x < d.cH; x++) art[row + g - 1 - x] = art[row + x];
        }
        return { cells: art, g: g };
    }
    // FIT TO BAND: each side of the bezel fills the whole band from the INNER line out to the OUTER line. The art of
    // a side is what lies between its first drawn cell and INNER; it becomes the border-image slice as it is (no
    // resampling), so CSS scales it evenly to the band width and see-through holes stay see-through. Corners that start
    // elsewhere than their walls are sampled (nearest cell) into the corner box. The result is w x h, not square.
    function fitBand(cells, g, p) {
        const d = sidesOf(p);
        const still = composeWalls0(p.cells, p);
        const base = healSeams(still.cells, still.g, d).cells.slice();      // same size as `cells`; all frames fit alike
        for (let y = 0; y < g; y++) for (let x = 0; x < d.cH; x++) base[y * g + g - 1 - x] = base[y * g + x];
        const cH = d.cH, cT = d.cT, cB = d.cB, mw = g - 2 * cH, mh = g - cT - cB;
        // first drawn cell from the outer edge (never outside a positive OUTER), within [from, to) along the edge
        const margin = function (o, inner, from, to, at) {
            for (let m = Math.max(0, o); m < inner; m++) for (let j = from; j < to; j++) if (base[at(m, j)]) return m;
            return Math.max(0, o);
        };
        const atL = function (m, y) { return y * g + m; };
        const atT = function (m, x) { return m * g + x; };
        const atB = function (m, x) { return (g - 1 - m) * g + x; };
        const iH = Math.min(d.iH, cH), iT = Math.min(d.iT, cT), iB = Math.min(d.iB, cB);
        const sL = margin(d.oH, iH, cT, g - cB, atL), sT = margin(d.oT, iT, cH, g - cH, atT), sB = margin(d.oB, iB, cH, g - cH, atB);
        const D = { h: Math.max(1, iH - sL), t: Math.max(1, iT - sT), b: Math.max(1, iB - sB) };
        const w = 2 * D.h + mw, h = D.t + D.b + mh;
        const pick = function (k, size, start, end) { return start + Math.floor(k * (end - start) / size); };
        // A corner box is as wide as the side band and as high as the top / bottom band, which scale differently. The
        // corner art (everything drawn in the corner, nothing cut off) gets ONE scale for both directions and sits in
        // the outer corner; what stays free of the box is filled by the adjoining walls.
        const fitCorner = function (bottom, o, inner, size) {
            const at = function (x, y) { return base[(bottom ? g - 1 - y : y) * g + x]; };
            const ch = bottom ? cB : cT;
            let x0 = cH, y0 = ch, x1 = 0, y1 = 0;
            for (let y = 0; y < ch; y++) for (let x = 0; x < cH; x++) if (at(x, y)) {
                x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
            }
            if (x1 <= x0 || y1 <= y0) return null;
            const wide = d.iH - d.oH, high = inner - o;                  // box in screen units
            const u = Math.min(wide / (x1 - x0), high / (y1 - y0));
            return function (kx, ky) {                                  // source cell for box cell, or what runs over
                const sx = x0 + Math.floor((kx + 0.5) * wide / D.h / u);
                const sy = y0 + Math.floor((ky + 0.5) * high / size / u);
                return sx < x1 && sy < y1 ? [sx, sy] : { overX: sx >= x1, overY: sy >= y1 };
            };
        };
        const ct = fitCorner(false, d.oT, d.iT, D.t);
        const cbm = fitCorner(true, d.oB, d.iB, D.b);
        const out = new Uint8Array(w * h);
        for (let Y = 0; Y < h; Y++) {
            const top = Y < D.t, bot = Y >= h - D.b;
            for (let X = 0; X < w; X++) {
                const left = X < D.h, right = X >= w - D.h;
                const kx = left ? X : w - 1 - X, ky = top ? Y : h - 1 - Y;
                let sx, sy;
                if (!left && !right) sx = cH + X - D.h;
                else sx = pick(kx, D.h, sL, iH);
                if (!top && !bot) sy = cT + Y - D.t;
                else sy = pick(ky, top ? D.t : D.b, top ? sT : sB, top ? iT : iB);
                const corner = (left || right) && (top ? ct : bot ? cbm : null);
                if (corner) {
                    const at = corner(kx, ky);
                    if (Array.isArray(at)) { sx = at[0]; sy = at[1]; }
                    else if (at.overX && at.overY) continue;                 // inner notch of the corner: see-through
                    else if (at.overX) sx = cH + (kx % Math.max(1, mw));     // the top / bottom wall runs on
                    else sy = cT + (ky % Math.max(1, mh));                   // the side wall runs on
                }
                if (right) sx = g - 1 - sx;
                if (bot) sy = g - 1 - sy;
                out[Y * w + X] = cells[sy * g + sx];
            }
        }
        return { cells: out, w: w, h: h, t: D.t, h2: D.h, b: D.b };
    }
    // Loose bits of a few cells that touch nothing: at the large scale of a wide side they read as pixel dirt.
    const SPECK = 8;
    function dropSpecks(a) {
        const cells = a.cells, w = a.w, h = a.h, seen = new Uint8Array(w * h);
        for (let s = 0; s < w * h; s++) {
            if (!cells[s] || seen[s]) continue;
            const island = [s];
            seen[s] = 1;
            for (let k = 0; k < island.length; k++) {
                const i = island[k], x = i % w;
                [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].forEach(function (j) {
                    if (j >= 0 && j < w * h && cells[j] && !seen[j]) { seen[j] = 1; island.push(j); }
                });
            }
            if (island.length < SPECK) island.forEach(function (i) { cells[i] = 0; });
        }
        return a;
    }
    // Kronax, Pirate, Voidborn and Machine are drawn on a coarser grid with loose single pixels. They are cleaned
    // (a pixel no neighbour shares takes the tone around it) and doubled with EPX, which turns stair steps into
    // clean diagonals: the same fineness as Terran.
    const FINE = 360;
    function despeckle(a) {
        const w = a.w, h = a.h, src = a.cells.slice();
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
            const i = y * w + x, t = src[i];
            const n = [src[i - 1], src[i + 1], src[i - w], src[i + w]];
            if (n.indexOf(t) >= 0) continue;
            let best = t, most = 1;
            n.forEach(function (v) {
                const c = n.filter(function (x2) { return x2 === v; }).length;
                if (c > most) { most = c; best = v; }
            });
            a.cells[i] = best;
        }
        return a;
    }
    function epx(a) {
        const w = a.w, h = a.h, s = a.cells, out = new Uint8Array(4 * w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = y * w + x, p0 = s[i];
            const up = y ? s[i - w] : p0, dn = y < h - 1 ? s[i + w] : p0, lf = x ? s[i - 1] : p0, rt = x < w - 1 ? s[i + 1] : p0;
            const o = 2 * y * 2 * w + 2 * x;
            out[o] = lf === up && lf !== dn && up !== rt ? up : p0;
            out[o + 1] = up === rt && up !== lf && rt !== dn ? rt : p0;
            out[o + 2 * w] = dn === lf && dn !== rt && lf !== up ? lf : p0;
            out[o + 2 * w + 1] = rt === dn && rt !== up && dn !== lf ? dn : p0;
        }
        return { cells: out, w: 2 * w, h: 2 * h, t: 2 * a.t, h2: 2 * a.h2, b: 2 * a.b };
    }
    function fittedArt(cells, p) {
        const c = composeWalls(cells, p);
        let a = dropSpecks(fitBand(c.cells, c.g, p));
        if (p.id === 'terran') return a;
        a = despeckle(despeckle(a));
        return a.w < FINE ? epx(a) : a;
    }

    // Length (cells) of the wall piece that really repeats, per axis: the piece between the corners, minus the cross-fade overlap that
    // healSeams cuts off. A generator that makes its stems periodic over exactly this length tiles without any visible seam.
    function wallPeriods(p) {
        const w = wallsOf(p), d = sidesOf(p), gc = p.grid - w.a - w.b;
        const Lx = gc - 2 * d.cH, Ly = gc - d.cT - d.cB;
        if (Math.min(Lx, Ly) < 16) return { h: Lx, v: Ly };
        const M = Math.max(3, Math.min(14, Math.round(Math.min(Lx, Ly) * 0.2)));
        if (M * 2 >= Math.min(Lx, Ly)) return { h: Lx, v: Ly };
        return { h: Lx - M, v: Ly - M };
    }
    let wallPer = null;      // set by genPadded while a generator runs: {h, v}
    function composeWalls0(cells, p) {
        const w = wallsOf(p);
        if (!w.a && !w.b) return { cells: cells, g: p.grid };
        const d = sidesOf(p), g = p.grid, gc = g - w.a - w.b, dz = g - gc;
        const out = new Uint8Array(gc * gc);
        const sx = function (x) { return x < d.cH ? x : x >= gc - d.cH ? x + dz : x + w.a; };
        const syv = function (y) { return y < d.cT ? y : y >= gc - d.cB ? y + dz : y + w.a; };
        for (let y = 0; y < gc; y++) { const yy = syv(y) * g; for (let x = 0; x < gc; x++) out[y * gc + x] = cells[yy + sx(x)]; }
        return { cells: out, g: gc };
    }
    function S() { return (state.pack && state.pack.slice) || DEF_SLICE; }
    function G() { return (state.pack && state.pack.grid) || DEF_GRID; }

    function clampRes(slice, grid) {
        let s = Math.max(8, Math.min(128, Math.round(Number(slice) || DEF_SLICE)));
        let g = Math.max(s * 2, Math.min(512, Math.round(Number(grid) || DEF_GRID)));
        if (g % 2) g += 1;
        if (s * 2 > g) s = (g / 2) | 0;
        return { slice: s, grid: g };
    }

    function shiftHex(hex, amount) {
        const h = String(hex || '#000').replace('#', '');
        const n = parseInt(h.length === 3 ? h.split('').map(function (c) { return c + c; }).join('') : h, 16);
        const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
        function ch(v) {
            return amount < 0 ? Math.round(v * (1 + amount)) : Math.round(v + (255 - v) * amount);
        }
        return '#' + [ch(r), ch(g), ch(b)].map(function (v) {
            return Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
        }).join('');
    }

    function buildPalette(tok) {
        return {
            0: null,
            1: tok.dark,
            2: tok.hull,
            3: tok.lit,
            4: shiftHex(tok.hull, -0.38),
            5: shiftHex(tok.hull, 0.34),
            6: shiftHex(tok.accent, -0.4),
            7: tok.accent,
            8: shiftHex(tok.accent, 0.35)
        };
    }

    function emptyCells(n) {
        n = n || DEF_GRID;
        return new Uint8Array(n * n);
    }

    function inferGrid(arr, fallback) {
        if (!arr || !arr.length) return fallback || DEF_GRID;
        const n = Math.round(Math.sqrt(arr.length));
        if (n * n === arr.length) return n;
        return fallback || DEF_GRID;
    }

    function scaleCells(src, oldN, newN) {
        const out = emptyCells(newN);
        if (!src || !oldN || !newN) return out;
        if (oldN === newN) {
            out.set(src.length === newN * newN ? src : src.subarray(0, newN * newN));
            return out;
        }
        for (let y = 0; y < newN; y++) {
            const sy = Math.min(oldN - 1, ((y * oldN) / newN) | 0);
            for (let x = 0; x < newN; x++) {
                const sx = Math.min(oldN - 1, ((x * oldN) / newN) | 0);
                out[y * newN + x] = src[sy * oldN + sx] & 15;
            }
        }
        return out;
    }

    function inBand(x, y) {
        const s = S(), g = G();
        return x < s || y < s || x >= g - s || y >= g - s;
    }

    function regionRect(id) {
        const s = S(), g = G();
        switch (id) {
            case 'tl': return { x0: 0, y0: 0, x1: s - 1, y1: s - 1 };
            case 'tr': return { x0: g - s, y0: 0, x1: g - 1, y1: s - 1 };
            case 'bl': return { x0: 0, y0: g - s, x1: s - 1, y1: g - 1 };
            case 'br': return { x0: g - s, y0: g - s, x1: g - 1, y1: g - 1 };
            case 'top': return { x0: s, y0: 0, x1: g - s - 1, y1: s - 1 };
            case 'bottom': return { x0: s, y0: g - s, x1: g - s - 1, y1: g - 1 };
            case 'left': return { x0: 0, y0: s, x1: s - 1, y1: g - s - 1 };
            case 'right': return { x0: g - s, y0: s, x1: g - 1, y1: g - s - 1 };
            case 'topstrip': return { x0: 0, y0: 0, x1: g - 1, y1: s - 1 };
            case 'full':
            default: return { x0: 0, y0: 0, x1: g - 1, y1: g - 1 };
        }
    }

    function inRegion(x, y, id) {
        const r = regionRect(id || 'full');
        if (x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1) return false;
        if ((id || 'full') === 'full' || id === 'topstrip') return id === 'topstrip' ? true : inBand(x, y);
        return true;
    }

    function forRegion(id, fn) {
        const r = regionRect(id || 'full');
        for (let y = r.y0; y <= r.y1; y++) {
            for (let x = r.x0; x <= r.x1; x++) {
                if (!inRegion(x, y, id)) continue;
                fn(x, y);
            }
        }
    }

    function bandFill(cells, tone, region) {
        const t = tone || 2;
        const g = G();
        forRegion(region || 'full', function (x, y) {
            cells[y * g + x] = t;
        });
    }

    function clearRegion(cells, region) {
        const g = G();
        forRegion(region || 'full', function (x, y) {
            cells[y * g + x] = 0;
        });
    }

    function vh(a, b, k) {
        return (((a * 73856093) ^ (b * 19349663) ^ ((k | 0) * 83492791)) & 0x7fffffff) % 100;
    }

    function putDisk(cells, cx, cy, r, tone, region) {
        const g = G();
        const r2 = r * r;
        for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
                if (dx * dx + dy * dy > r2) continue;
                const x = cx + dx, y = cy + dy;
                if (x < 0 || y < 0 || x >= g || y >= g) continue;
                if (region && !inRegion(x, y, region)) continue;
                if (!inBand(x, y) && region !== 'topstrip') continue;
                cells[y * g + x] = tone;
            }
        }
    }

    function generateVines(cells, opts, region) {
        const num = function (v, d) { const n = Number(v); return (v == null || v === '' || !isFinite(n)) ? d : n; };
        const amount = Math.max(0, Math.min(100, num(opts.amount, 70)));
        const wave = Math.max(0, Math.min(20, num(opts.wave, 8)));
        const buds = Math.max(0, Math.min(40, num(opts.buds, 16)));
        const thorns = Math.max(0, Math.min(20, num(opts.thorns, 8)));
        const lush = Math.max(0, Math.min(100, num(opts.lush, 40)));
        const seed = (Number(opts.seed) || 1) | 0;
        const reg = region || 'full';
        const s = S(), g = G();
        const R = function (i, k) { return vh(i, seed, k) / 100; };

        forRegion(reg, function (x, y) { cells[y * g + x] = 0; });

        const K = Math.max(0.5, S() / DEF_SLICE);
        const th = Math.max(1, Math.round((lush >= 80 ? 4 : (lush >= 55 ? 3 : (lush >= 25 ? 2 : 1))) * K));
        const cy = s / 2;
        // the stems keep clear of the outer edge unless every side is linked
        const lkA = linkOf(state.pack), edgeRoom = (lkA.on && lkA.t && lkA.r && lkA.b && lkA.l) ? 3 : 7;
        const amp = Math.max(1, Math.min(s / 2 - th - edgeRoom, K * (1.5 + wave * 0.35 * (0.4 + amount / 100))));
        const period = Math.max(24, s * 1.8) + (seed % 9);
        const TAU = Math.PI * 2;
        // CONNECT TO OUTSIDE: on every side that is not linked, all parts (leaves, buds, tendrils, thorns) stay inside this box
        const lk = linkOf(state.pack), GAP = 4;
        const loX = lk.on && lk.l ? 0 : GAP, hiX = g - 1 - (lk.on && lk.r ? 0 : GAP);
        const loY = lk.on && lk.t ? 0 : GAP, hiY = g - 1 - (lk.on && lk.b ? 0 : GAP);
        const sw = curAnim.mv.sway ? mvP('sway') * TAU : 0;
        let tIdx = 0;
        const bk = curAnim.mv.breathe ? 0.7 * mvA('breathe') * Math.sin(mvP('breathe') * TAU) : 0;
        const ampK = 1 + (curAnim.mv.sway ? 0.5 * mvA('sway') * Math.sin(mvP('sway') * TAU) : 0);
        const strokes = [], leaves = [], bulbs = [], thornPts = [];

        // the stems are periodic over the repeating wall piece (a whole number of waves), so the tiles join without a seam
        function perOf(e) {
            const L = wallPer ? (e < 2 ? wallPer.h : wallPer.v) : 0;
            if (!(L > 8)) return { per: period, L: 0 };
            return { per: L / Math.max(1, Math.round(L / period)), L: L };
        }
        const PER = [perOf(0), perOf(0), perOf(2), perOf(2)];
        function edgeAt(e, u, phase) {
            const per = PER[e].per;
            const off = ampK * (amp * Math.sin(u / per * TAU + phase + seed * 0.7 + sw)) +
                ampK * amp * 0.25 * Math.sin(u / (per / 2) * TAU + seed + sw * 2);
            const c = cy + off;
            if (e === 0) return { x: u, y: c, tx: 1, ty: 0, nx: 0, ny: 1 };
            if (e === 1) return { x: u, y: g - 1 - c, tx: 1, ty: 0, nx: 0, ny: -1 };
            if (e === 2) return { x: c, y: u, tx: 0, ty: 1, nx: 1, ny: 0 };
            return { x: g - 1 - c, y: u, tx: 0, ty: 1, nx: -1, ny: 0 };
        }

        // twisted main stems along every edge
        const phases = amount > 25 ? [0, Math.PI] : [0];
        if (lush > 65) phases.push(Math.PI / 2);
        for (let e = 0; e < 4; e++) {
            phases.forEach(function (ph) {
                const pts = [];
                // a stem ends at the corner spiral unless that end is linked to the outside (then it runs to the tile edge)
                const lo = e < 2 ? (lk.on && lk.l ? 0 : cy) : (lk.on && lk.t ? 0 : cy);
                const hi = e < 2 ? (lk.on && lk.r ? g - 1 : g - 1 - cy) : (lk.on && lk.b ? g - 1 : g - 1 - cy);
                for (let u = Math.round(lo); u <= Math.round(hi); u++) {
                    const p = edgeAt(e, u, ph);
                    const Pe = PER[e];
                    // thickness modulation: whole number of cycles over the repeating piece (free-running only without a tile length)
                    const f1 = Pe.L ? TAU * Math.max(1, Math.round(Pe.L * 0.07 / TAU)) / Pe.L : 0.07;
                    const f2 = Pe.L ? TAU * Math.max(1, Math.round(Pe.L * 0.11 / TAU)) / Pe.L : 0.11;
                    const sw = Math.sin(u * f1 + ph * 1.7 + e + seed);
                    const r = Math.max(1, Math.round((th * (0.75 + 0.25 * Math.sin(u * f2 + ph + e)) + (lush / 100) * 2.2 * Math.max(0, sw * sw * sw)) * (1 + bk)));
                    pts.push([p.x, p.y, r, 1.8 * Math.cos(u / Pe.per * TAU + ph + seed * 0.7)]);
                }
                strokes.push(pts);
            });
        }

        // tendril: curved taper that rolls up at its end
        function tendril(x, y, ang, len, r0, cs) {
            const pts = [];
            const cf = 1 + (curAnim.mv.curl ? 1.2 * Math.sin(mvP('curl') * TAU + (tIdx++) * 1.3) : 0);
            const n = Math.max(6, Math.round(len));
            for (let i = 0; i < n; i++) {
                const t = i / (n - 1);
                pts.push([x, y, Math.max(1, Math.round(r0 * (1 - t) + 1 * t)), 1.2]);
                x += Math.cos(ang);
                y += Math.sin(ang);
                // never out of the tile: at the outer border (and in the corners) the tendril turns back instead of being cut off
                const mg = Math.max(2, r0 + 2), x0 = loX + mg, x1 = hiX - mg, y0 = loY + mg, y1 = hiY - mg;
                if (x < x0) { x = x0 + (x0 - x); ang = Math.PI - ang; } else if (x > x1) { x = x1 - (x - x1); ang = Math.PI - ang; }
                if (y < y0) { y = y0 + (y0 - y); ang = -ang; } else if (y > y1) { y = y1 - (y - y1); ang = -ang; }
                ang += cs * (0.015 + 0.16 * t * t) * cf;
            }
            strokes.push(pts);
            return pts;
        }

        const nb = Math.round(buds * (0.5 + amount / 100));
        // Buds / tendrils / leaves / thorns repeat with the wall period (same shape every period), so the wall tiles join seamlessly.
        // Without a tile length (no wall data) they are placed freely as before.
        const avgPer = (PER[0].L && PER[2].L) ? (PER[0].per + PER[2].per) / 2 : 0;
        const span = Math.max(1, g - 2 * s);
        function perPlaces(e, i, k, fn) {
            const Pe = PER[e];
            if (!Pe.L) { fn(s + R(i, k) * span); return; }
            const u0 = R(i, k) * Pe.per;
            for (let u = u0 + Math.ceil((s - u0) / Pe.per) * Pe.per; u <= g - s; u += Pe.per) fn(u);
        }
        const nbEach = avgPer ? Math.max(4, Math.ceil(nb * avgPer / span)) : nb;
        for (let i = 0; i < nbEach; i++) perPlaces(i % 4, i, 1, function (u) { addBud(i, u); });
        function addBud(i, u) {
            const e = i % 4;
            tIdx = i * 7;      // same curl phase for every repeat
            const p = edgeAt(e, u, (i & 4) ? Math.PI : 0);
            const side = (i & 1) ? 1 : -1;
            const nSide = -1; // outward on every edge (index parity made e=1,3 grow inward)
            const dT = R(i, 2) < 0.5 ? -0.6 : 0.6;
            const ang = Math.atan2(p.ny * nSide * 0.8 + p.ty * dT, p.nx * nSide * 0.8 + p.tx * dT);
            const len = s * (0.5 + 0.6 * R(i, 3)) * (0.6 + amount / 100 * 0.6) * (curAnim.mv.grow ? Math.max(0.15, 1 + 0.9 * mvA('grow') * Math.sin(mvP('grow') * TAU + i)) : 1);
            const cs = side * ((i % 3) ? 1 : -1);
            const pts = tendril(p.x, p.y, ang, len, Math.max(1, th - 1), cs);
            const mid = pts[pts.length >> 1], end = pts[pts.length - 1];
            if (i % 2 === 0 || lush > 70) bulbs.push({ x: end[0], y: end[1], r: Math.round((2 + (i % 3) + Math.round(lush / 40)) * K) });
            const la = ang + cs * 1.0;
            const lk = 1 + lush / 60;
            leaves.push({ x: mid[0], y: mid[1], dx: Math.cos(la), dy: Math.sin(la), len: (4 + R(i, 4) * 5) * lk * K });
            if (lush > 60) {
                const q2 = pts[Math.max(0, (pts.length * 3) >> 2)];
                leaves.push({ x: q2[0], y: q2[1], dx: Math.cos(la - cs * 1.4), dy: Math.sin(la - cs * 1.4), len: (3 + R(i, 7) * 4) * lk * K });
            }
            if (amount > 50 || lush > 50) {
                const lb = ang - cs * 1.0;
                const q = pts[Math.max(0, (pts.length >> 2))];
                leaves.push({ x: q[0], y: q[1], dx: Math.cos(lb), dy: Math.sin(lb), len: (3 + R(i, 5) * 4) * K });
            }
        }

        // corner spirals
        if (amount > 20) {
            [[cy, cy, 1], [g - 1 - cy, cy, -1], [cy, g - 1 - cy, -1], [g - 1 - cy, g - 1 - cy, 1]].forEach(function (c, k) {
                const pts = [];
                const rad = s * 0.42;
                const a0 = k * Math.PI / 2 + seed * 0.3;
                for (let i = 0; i <= 40; i++) {
                    const t = i / 40;
                    const a = a0 + c[2] * t * 5.2;
                    const rr = rad * (1 - t * 0.9);
                    pts.push([c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr, Math.max(1, Math.round(th * (1 - t) + t)), 1.2]);
                }
                strokes.push(pts);
                const e = pts[pts.length - 1];
                bulbs.push({ x: e[0], y: e[1], r: 2 });
            });
        }

        const thEach = avgPer ? Math.max(Math.min(thorns, 4), Math.ceil(thorns * avgPer / span)) : thorns;
        for (let i = 0; i < thEach; i++) perPlaces(i % 4, i, 6, function (u) {
            const e = i % 4;
            const p = edgeAt(e, u, (i & 1) ? Math.PI : 0);
            const side = (i & 4) ? 1 : -1;
            thornPts.push({ x: p.x, y: p.y, nx: p.nx * side, ny: p.ny * side, r: th });
        });

        // fit: shorten leaves until the whole leaf lies inside the box, pull buds in, drop thorns that would stick out
        leaves.forEach(function (l) {
            for (let tries = 0; tries < 14 && l.len > 2; tries++) {
                const w = l.len * 0.3 + 1, ex = l.x + l.dx * l.len, ey = l.y + l.dy * l.len, mx = l.x + l.dx * l.len / 2, my = l.y + l.dy * l.len / 2;
                const ok = [[ex, ey, 1], [mx, my, w]].every(function (q) { return q[0] - q[2] >= loX && q[0] + q[2] <= hiX && q[1] - q[2] >= loY && q[1] + q[2] <= hiY; });
                if (ok) break;
                l.len *= 0.85;
            }
        });
        bulbs.forEach(function (b) {
            b.x = Math.max(loX + b.r + 1, Math.min(hiX - b.r - 1, b.x));
            b.y = Math.max(loY + b.r + 1, Math.min(hiY - b.r - 1, b.y));
        });
        for (let i = thornPts.length - 1; i >= 0; i--) {
            const t = thornPts[i], tx = t.x + t.nx * (t.r + 4), ty = t.y + t.ny * (t.r + 4);
            if (tx < loX + 1 || tx > hiX - 1 || ty < loY + 1 || ty > hiY - 1) thornPts.splice(i, 1);
        }

        const sc = makeSculptor(cells, reg, { bulge: 0, relief: num(opts.relief, 60) });
        const splat = function (x, y, r, e, k) { sc.splat(x, y, r, e, k, 0); };
        const outline = sc.outline, g2 = sc.g2;
        const ribs = [], cores = [];
        function leafWalk(l, fn) {
            const n = Math.max(2, Math.round(l.len));
            for (let k = 0; k <= n; k++) {
                const w = Math.sin(Math.PI * k / n) * (l.len * 0.3) + 0.3;
                fn(l.x + l.dx * k, l.y + l.dy * k, w, k, n);
            }
        }
        strokes.forEach(function (st) {
            st.forEach(function (p, i) {
                outline(p[0], p[1], p[2]);
                splat(p[0], p[1], p[2], p[3] || 0, 1);
                if (p[2] >= 2 && i % 5 === 0) cores.push(p);
            });
        });
        leaves.forEach(function (l) {
            leafWalk(l, function (x, y, w, k, n) {
                outline(x, y, w);
                splat(x, y, w, 1.0, 0.6);
                if (k > 0 && k < n) ribs.push([x, y]);
            });
        });
        bulbs.forEach(function (b) { outline(b.x, b.y, b.r); splat(b.x, b.y, b.r, 1.4, 1.1); });

        sc.shade(0);
        cores.forEach(function (p) { g2(p[0] + 1, p[1] + 1, 7); });
        ribs.forEach(function (p, i) { if (i % 2 === 0) g2(p[0], p[1], 7); });
        bulbs.forEach(function (b, bi) {
            const on = curAnim.mv.glow ? Math.sin(mvP('glow') * TAU + bi * 1.7) > 0 : true;
            if (stampElement(sc, 'bulb', b.x, b.y, b.r * 2 + 3, { light: on ? 1.25 : 0.85 })) return;
            g2(b.x - 1, b.y - 1, on ? 8 : 3);
            g2(b.x, b.y, 3);
            if (curAnim.mv.glow && on) { g2(b.x + 1, b.y, 3, 5); g2(b.x, b.y + 1, 3, 5); }
        });
        thornPts.forEach(function (t) {
            for (let j = 0; j < 4; j++) {
                const x = t.x + t.nx * (t.r + j), y = t.y + t.ny * (t.r + j);
                if (j < 3) { g2(x + t.ny, y + t.nx, 1); g2(x - t.ny, y - t.nx, 1); }
                g2(x, y, j === 3 ? 8 : (j === 0 ? 2 : 5));
            }
        });
        stampExtras(sc);
        stampCorners(sc);
    }

    // Animation context read by the generators: phase 0..1 of the cycle + which parts move.
    const TAU2 = Math.PI * 2;
    let curAnim = { ph: 0, mv: {}, amt: 0.7 };
    // Move values: false/0 = off, true/1 = normal, else a named variant (see MOVE_MODES).
    const MOVE_MODES = [['0', 'OFF', 0, 0], ['1', 'NORMAL', 1, 1], ['2', 'SOFT', 1, 0.5], ['3', 'STRONG', 1, 1.7], ['4', 'FAST x2', 2, 1], ['5', 'REVERSE', -1, 1], ['6', 'WILD', 3, 1.7]];
    // One movement = ON/OFF + AMOUNT (size, % of the global motion amount) + SPEED (x of the loop speed, negative = backwards).
    // Old saves used one "mode" (OFF / NORMAL / SOFT / STRONG / FAST / REVERSE / WILD): it is converted by migrateMoves().
    function mvLegacy(k) { const v = curAnim.mv[k]; const n = v === true ? 1 : (Number(v) || 0); return MOVE_MODES[n] || MOVE_MODES[n > 0 ? 1 : 0]; }
    function mvSpd(k) { return curAnim.spd && curAnim.spd[k] != null ? Number(curAnim.spd[k]) : mvLegacy(k)[2]; }
    function mvOn(k) { const v = curAnim.mv[k]; return (v === true || Number(v) > 0) && mvSpd(k) !== 0; }
    function mvP(k) { return curAnim.ph * mvSpd(k); }
    // Per-movement slider in the ANIMATE tab: 1 = as designed.
    function mvS(k) { const v = curAnim.str && curAnim.str[k]; return v == null ? 1 : v / 100; }
    function mvA(k) { return curAnim.amt * (curAnim.spd && curAnim.spd[k] != null ? 1 : mvLegacy(k)[3]) * mvS(k); }

    // ---------- shared sculpting toolkit (height map + light from the screen) ----------
    const FX_BULGE = ['bulge', 'BULGE', 0, 100, 35];
    const FX_RELIEF = ['relief', 'RELIEF', 0, 100, 60];
    function makeSculptor(cells, reg, fx) {
        const g = G();
        const bulgeK = Math.max(0, Math.min(100, Number(fx && fx.bulge) || 0)) / 100;
        const reliefK = Math.max(0, Math.min(100, fx && fx.relief != null ? Number(fx.relief) : 60)) / 100;
        const hm = new Float32Array(g * g).fill(-1e9);
        const ol = new Uint8Array(g * g);
        const bm = new Float32Array(g * g);
        function okCell(x, y) {
            if (x < 0 || y < 0 || x >= g || y >= g) return false;
            if (!inRegion(x, y, reg)) return false;
            if (!inBand(x, y) && reg !== 'topstrip') return false;
            return true;
        }
        function put(xx, yy, h, bias) {
            if (!okCell(xx, yy)) return;
            const i = yy * g + xx;
            if (h > hm[i]) { hm[i] = h; bm[i] = bias || 0; }
        }
        function splat(x, y, r, elev, k, bias) {
            r = r * (1 + bulgeK * 0.35);
            k = k * (1 + bulgeK * 0.8);
            elev = elev * (1 + bulgeK * 0.6);
            const R = r + 0.5, R2 = R * R;
            for (let yy = Math.floor(y - R); yy <= Math.ceil(y + R); yy++) {
                for (let xx = Math.floor(x - R); xx <= Math.ceil(x + R); xx++) {
                    const d2 = (xx - x) * (xx - x) + (yy - y) * (yy - y);
                    if (d2 > R2) continue;
                    put(xx, yy, elev + k * Math.sqrt(R2 - d2), bias);
                }
            }
        }
        function outline(x, y, r) {
            const R = r + 1.6, R2 = R * R;
            for (let yy = Math.floor(y - R); yy <= Math.ceil(y + R); yy++) {
                for (let xx = Math.floor(x - R); xx <= Math.ceil(x + R); xx++) {
                    const d2 = (xx - x) * (xx - x) + (yy - y) * (yy - y);
                    if (d2 <= R2 && okCell(xx, yy)) ol[yy * g + xx] = 1;
                }
            }
        }
        function box(x0, y0, x1, y1, elev, bev, bias) {
            x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
            for (let yy = y0 - 1; yy <= y1 + 1; yy++) {
                for (let xx = x0 - 1; xx <= x1 + 1; xx++) {
                    if (xx < x0 || xx > x1 || yy < y0 || yy > y1) {
                        if (okCell(xx, yy)) ol[yy * g + xx] = 1;
                        continue;
                    }
                    const md = Math.min(xx - x0, x1 - xx, yy - y0, y1 - yy);
                    const bv = bev * (1 + bulgeK * 1.4);
                    let h = elev * (1 + bulgeK * 0.6) + Math.min(bv, md + 0.5);
                    if (bulgeK > 0) {
                        const fu = Math.sin(Math.PI * (xx - x0 + 0.5) / (x1 - x0 + 1));
                        const fv = Math.sin(Math.PI * (yy - y0 + 0.5) / (y1 - y0 + 1));
                        h += bulgeK * 3.2 * fu * fv;
                    }
                    put(xx, yy, h, bias);
                }
            }
        }
        const LZ = 0.7;
        function hAt(x, y) {
            if (x < 0 || y < 0 || x >= g || y >= g) return 0;
            const v = hm[y * g + x];
            return v < -1e8 ? 0 : v;
        }
        function covered(x, y) { return x >= 0 && y >= 0 && x < g && y < g && hm[y * g + x] > -1e8; }
        function shade(gbias) {
            forRegion(reg, function (x, y) {
                const i = y * g + x;
                if (hm[i] < -1e8) { cells[i] = ol[i] ? 1 : 0; return; }
                const h = hm[i];
                if (reliefK > 0.15 && (covered(x - 1, y) && hm[i - 1] > h + 1.4) || (covered(x, y - 1) && hm[i - g] > h + 1.4) ||
                    (covered(x + 1, y) && hm[i + 1] > h + 2.2) || (covered(x, y + 1) && hm[i + g] > h + 2.2)) {
                    cells[i] = 1; return;
                }
                const nf = 0.08 + reliefK * 0.85;
                const nx = -(hAt(x + 1, y) - hAt(x - 1, y)) * nf;
                const ny = -(hAt(x, y + 1) - hAt(x, y - 1)) * nf;
                const nl = Math.sqrt(nx * nx + ny * ny + 1);
                // Every side faces the opening: top receives light from below,
                // left from the right, etc. A fixed upper-left vector bakes
                // the wrong illumination into regenerated bezel art.
                const vx = (g / 2 - x) / g, vy = (g / 2 - y) / g;
                const vl = Math.hypot(vx, vy) || 1;
                const lx = vx / vl * 0.55, ly = vy / vl * 0.55;
                const lam = (nx * lx + ny * ly + LZ) / (nl * Math.hypot(lx, ly, LZ)) + (gbias || 0) + bm[i];
                let t;
                if (lam < 0.3) t = 4;
                else if (lam < 0.62) t = 2;
                else if (lam < 0.86) t = 5;
                else t = 3;
                if (lam > 0.97) t = 8;
                cells[i] = t;
            });
        }
        function g2(x, y, t, only) {
            x = Math.round(x); y = Math.round(y);
            if (x < 0 || y < 0 || x >= g || y >= g || !inRegion(x, y, reg)) return;
            if (only && cells[y * g + x] !== only) return;
            cells[y * g + x] = t;
        }
        return { splat: splat, outline: outline, box: box, shade: shade, g2: g2, covered: covered, put: put };
    }

    function bandGeom() {
        const g = G();
        function pt(e, u, d) {
            if (e === 0) return { x: u, y: d };
            if (e === 1) return { x: u, y: g - 1 - d };
            if (e === 2) return { x: d, y: u };
            return { x: g - 1 - d, y: u };
        }
        function rect(e, u0, u1, d0, d1) {
            const a = pt(e, u0, d0), b = pt(e, u1, d1);
            return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) };
        }
        return { pt: pt, rect: rect };
    }

    function styleSetup(cells, opts, region, defs) {
        const reg = region || 'full';
        const seed = (Number(opts.seed) || 1) | 0;
        forRegion(reg, function (x, y) { cells[y * G() + x] = 0; });
        const P = function (k) {
            const d = defs.concat([FX_BULGE, FX_RELIEF]).filter(function (q) { return q[0] === k; })[0];
            const n = Number(opts[k]);
            const v = (opts[k] == null || opts[k] === '' || !isFinite(n)) ? d[4] : n;
            return Math.max(d[2], Math.min(d[3], v));
        };
        return {
            reg: reg, seed: seed, s: S(), g: G(), K: Math.max(0.5, S() / DEF_SLICE), P: P, sc: makeSculptor(cells, reg, { bulge: P('bulge'), relief: P('relief') }), B: bandGeom(),
            R: function (i, k) { return vh(i, seed, k) / 100; }
        };
    }

    // Corner caps + an elbow that runs from every cap into both adjacent edges (centred on the band), so
    // the corners are procedurally welded to the sides instead of sitting next to them. Scales with the band.
    function corners(c, elev, bev, bias, elbow) {
        const s = c.s, g = c.g;
        [[0, 0], [g - s, 0], [0, g - s], [g - s, g - s]].forEach(function (q) {
            c.sc.box(q[0] + 1, q[1] + 1, q[0] + s - 2, q[1] + s - 2, elev, bev, bias);
        });
        if (!elbow) return;                                     // plated factions: the plates themselves run into the caps
        const t = Math.max(2, Math.round(s * 0.26));          // elbow thickness
        const reach = Math.round(s * 0.5);                      // how far it runs into the edge
        [[0, 0], [g - s, 0], [0, g - s], [g - s, g - s]].forEach(function (q) {
            const cx = q[0] + s / 2, cy = q[1] + s / 2;
            const left = q[0] === 0, top = q[1] === 0;
            const hx0 = left ? cx : q[0] - reach, hx1 = left ? q[0] + s + reach : cx;     // along the top/bottom edge
            const vy0 = top ? cy : q[1] - reach, vy1 = top ? q[1] + s + reach : cy;       // along the left/right edge
            c.sc.box(hx0, cy - t / 2, hx1, cy + t / 2, elev + 0.8, Math.max(1, t / 2 - 0.5), bias);
            c.sc.box(cx - t / 2, vy0, cx + t / 2, vy1, elev + 0.8, Math.max(1, t / 2 - 0.5), bias);
        });
    }

    // TERRAN — white cel-shaded space armor: rounded plates with clean line art, mechanical joints, energy lamps.
    // Band depth d runs from 0 (outer edge) to s (glass).
    const DEFS_TERRAN = [
        ['plates', 'SEGMENTS / TILE', 1, 24, 2], ['vary', 'SIZE VARIATION', 0, 100, 70], ['height', 'PLATE HEIGHT', 20, 100, 70],
        ['joint', 'JOINT LENGTH', 10, 60, 28], ['lamps', 'LAMP SHARE', 0, 100, 55], ['stripes', 'LAMP SIZE', 0, 100, 70],
        ['bevel', 'ROUNDNESS', 1, 6, 4], ['rivets', 'ENERGY CELLS', 0, 8, 2], ['gap', 'PANEL LINES', 0, 6, 2], ['wear', 'WEAR', 0, 100, 0]
    ];
    // One armor colour (1 line, 4 recess, 2 shadow, 5 mid, 3 base, 8 shine); only energy is coloured (6, 7, 9).
    const TERRAN_PAL = { 0: null, 1: '#1b2232', 2: '#b4bfd0', 3: '#e8ecef', 4: '#566178', 5: '#d0d8e2', 6: '#1d5c9c', 7: '#38a0ea', 8: '#ffffff', 9: '#b4f0ff' };
    const TERRAN_STYLE_VER = 4;
    function genTerran(cells, o, region) {
        const c = styleSetup(cells, o, region, DEFS_TERRAN), sc = c.sc, B = c.B, s = c.s, g = c.g, R = c.R, P = c.P;
        const n = P('plates');
        const span = g - 2 * s, vary = P('vary') / 100;
        const lw = Math.max(1, Math.round(s / 36));
        const relief = P('relief') / 100, bulge = P('bulge') / 100, wear = P('wear') / 100, lines = P('gap');
        const at = function (e, u, d, tone) { const q = B.pt(e, Math.round(u), Math.round(d)); sc.g2(q.x, q.y, tone); };
        const xy = function (x, y, tone) { sc.g2(Math.round(x), Math.round(y), tone); };
        const wrap = function (v) { return ((v % 1) + 1) % 1; };
        // Outlined, cel-shaded plate: the light-facing edge points toward the screen.
        const plate = function (x0, y0, x1, y1, rad) {
            x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
            rad = Math.max(1, Math.min(rad, (x1 - x0) / 2, (y1 - y0) / 2));
            const small = Math.min(x1 - x0, y1 - y0);
            // RELIEF = how deep the shading cuts, BULGE = how round the plate looks.
            const sh = Math.round(small * 0.42 * relief);
            const soft = sh + Math.round(small * 0.4 * bulge);
            const shine = Math.max(1, Math.round(lw * (0.5 + 2.5 * bulge)));
            const lx = Math.sign(g / 2 - (x0 + x1) / 2);
            const ly = Math.sign(g / 2 - (y0 + y1) / 2);
            rad = Math.min(rad + small * 0.22 * bulge, (x1 - x0) / 2, (y1 - y0) / 2);
            const inside = function (x, y, m) {
                if (x < x0 + m || x > x1 - m || y < y0 + m || y > y1 - m) return false;
                const r = Math.max(0, rad - m);
                const dx = Math.max(x0 + m + r - x, 0, x - (x1 - m - r)), dy = Math.max(y0 + m + r - y, 0, y - (y1 - m - r));
                return dx * dx + dy * dy <= r * r + 0.5;
            };
            for (let y = y0; y <= y1; y++) {
                for (let x = x0; x <= x1; x++) {
                    if (!inside(x, y, 0)) continue;
                    let t = 3;
                    if (!inside(x, y, lw)) t = 1;
                    else if (sh && !inside(x - lx * sh, y - ly * sh, lw)) t = relief > 0.75 && !inside(x - lx * (sh >> 1), y - ly * (sh >> 1), lw) ? 4 : 2;
                    else if (relief && !inside(x + lx * shine, y + ly * shine, lw)) t = 8;
                    else if (bulge && !inside(x - lx * soft, y - ly * soft, lw)) t = 5;
                    xy(x, y, t);
                }
            }
        };
        const box = function (e, u0, u1, d0, d1, rad) { const r = B.rect(e, Math.round(u0), Math.round(u1), Math.round(d0), Math.round(d1)); plate(r.x0, r.y0, r.x1, r.y1, rad); };
        // Round energy lamp: armor collar, dark socket, glowing core that breathes.
        const lamp = function (x, y, r, level, spin) {
            if (stampElement(sc, spin != null ? 'corner' : 'lamp', x, y, r * 2 + 1, { light: 0.6 + level * 0.6 })) return;
            const lx = Math.sign(g / 2 - x), ly = Math.sign(g / 2 - y);
            for (let dy = -r; dy <= r; dy++) {
                for (let dx = -r; dx <= r; dx++) {
                    const d = Math.sqrt(dx * dx + dy * dy);
                    if (d > r + 0.4) continue;
                    let t;
                    if (d > r - lw) t = 1;
                    else if (d > r * 0.72) {
                        t = dx * lx + dy * ly > 0 ? 8 : 2;
                        if (spin != null && wrap(Math.atan2(dy, dx) / TAU2 * 8 - spin) < 0.35) t = 4;
                    }
                    else if (d > r * 0.58) t = 1;
                    else if (d > r * (0.2 + 0.32 * level)) t = 6;
                    else t = level > 0.55 && d < r * 0.24 ? 9 : 7;
                    if (d < r * 0.5 && Math.abs(dx - lx * r * 0.2) < lw && Math.abs(dy - ly * r * 0.2) < lw) t = 9;
                    xy(x + dx, y + dy, t);
                }
            }
        };
        const cellsN = 2 + P('rivets');
        const size = 0.6 + P('stripes') / 250;
        for (let e = 0; e < 4; e++) {
            // Undersuit rail with the trim towards the glass.
            for (let u = Math.round(s * 0.6); u <= g - s * 0.6; u++) {
                for (let d = Math.round(s * 0.34); d < s * 0.78; d++) at(e, u, d, d < s * 0.34 + lw || d >= s * 0.78 - lw ? 1 : 4);
                // Solid from the rail to the glass, so the screen never shows through the frame.
                for (let d = Math.round(s * 0.78); d < s; d++) at(e, u, d, d < s * 0.8 || d >= s - lw ? 1 : (d < s * 0.86 ? 3 : (d < s * 0.93 ? 2 : 4)));
            }
            // Uneven segment lengths, different per edge and seed; together they still fill the edge exactly.
            const weight = [];
            for (let k = 0; k < n; k++) weight.push(Math.max(0.35, 1 + vary * (R(e * 40 + k, 3) - 0.5) * 1.6));
            const total = weight.reduce(function (a, v) { return a + v; }, 0);
            let from = s;
            for (let k = 0; k < n; k++) {
                const id = e * 40 + k;
                const len = span * weight[k] / total;
                const u0 = from, joint = len * P('joint') / 100;
                from += len;
                // Plate height varies too; the glass side stays put, the outer edge steps in and out.
                const high = Math.max(0.2, Math.min(1, P('height') / 100 + vary * (R(id, 4) - 0.5) * 0.9));
                const top = s * (0.44 - 0.38 * high);
                const isLamp = R(id, 5) * 100 < P('lamps');
                // Mechanical joint: two pistons that drive in and out, plus ribbed bellows.
                const move = mvOn('pistons') ? Math.sin(mvP('pistons') * TAU2 + k * 1.9 + e) * Math.min(1, mvA('pistons')) : 0;
                [0.45, 0.65].forEach(function (depth, i) {
                    const mid = s * depth, half = Math.max(1, Math.round(s * 0.045));
                    const head = u0 + joint * (0.55 + 0.3 * move * (i ? -1 : 1));
                    for (let u = Math.round(u0); u < u0 + joint; u++) {
                        const rod = u > head;
                        const h = rod ? Math.max(1, half - 1) : half + 1;
                        for (let t = -h; t <= h; t++) at(e, u, mid + t, Math.abs(t) === h ? 1 : (t < 0 ? 8 : (rod ? 5 : 2)));
                    }
                    for (let t = -half - 2; t <= half + 2; t++) at(e, head, mid + t, 1);
                });
                // Armor plate of the segment.
                const a = u0 + joint, b = u0 + len - lw;
                box(e, a, b, top, s * 0.78, s * 0.06 * P('bevel'));
                const pl = b - a;
                // PANEL LINES: one seam per step, alternating slanted and lengthwise, with screws.
                for (let q = 0; q < lines && pl > s * 0.25; q++) {
                    if (q % 2 === 0) {
                        const lu = a + pl * (0.1 + 0.8 * R(id, 20 + q));
                        for (let d = Math.round(top) + lw; d < s * 0.78 - lw; d++) for (let w = 0; w < lw; w++) at(e, lu + w + Math.abs(d - s * 0.46) * 0.2, d, 1);
                    } else {
                        const ld = top + (s * 0.78 - top) * (0.2 + 0.65 * R(id, 20 + q));
                        for (let u = Math.round(a + pl * 0.1); u < b - pl * 0.1; u++) for (let w = 0; w < lw; w++) at(e, u, ld + w, 4);
                        [0.14, 0.86].forEach(function (x) { for (let w = 0; w <= lw; w++) at(e, a + pl * x + w, ld - lw * 2, 1); });
                    }
                }
                const uc = a + pl * 0.58;
                if (isLamp) {
                    const level = mvOn('pulse') ? Math.max(0, Math.min(1, 0.5 + 0.5 * mvS('pulse') * Math.sin(mvP('pulse') * TAU2 + k + e))) : 0.8;
                    const q = B.pt(e, Math.round(uc), Math.round(s * 0.46));
                    lamp(q.x, q.y, Math.max(3, Math.round(Math.min(s * 0.24 * size * (1 + vary * (R(id, 7) - 0.5)), pl * 0.3))), level, null);
                } else {
                    // Energy gauge: cells fill up one after the other.
                    const step = Math.max(3, Math.min(s * 0.16 * size, pl * 0.7 / cellsN));
                    const full = mvOn('charge') ? 1 + Math.floor(wrap(mvP('charge') + k * 0.23 + e * 0.17) * cellsN * Math.min(1, mvS('charge'))) : cellsN - 1;
                    for (let i = 0; i < cellsN; i++) {
                        const cu = uc - step * cellsN / 2 + i * step;
                        for (let u = 0; u < step - lw; u++) {
                            for (let d = 0; d < s * 0.2; d++) {
                                const rim = u < lw || u >= step - lw * 2 || d < lw || d >= s * 0.2 - lw;
                                at(e, cu + u, s * 0.36 + d, rim ? 1 : (i < full ? (d < s * 0.08 ? 9 : 7) : 6));
                            }
                        }
                    }
                }
                // Vent louvers that open and close.
                const open = mvOn('vents') ? Math.max(0, Math.min(1, 0.5 + 0.5 * mvS('vents') * Math.sin(mvP('vents') * TAU2 + k * 1.3))) : 0.4;
                for (let i = 0; i < 3; i++) {
                    const vu = a + pl * 0.22 + i * lw * 4;
                    for (let d = Math.round(top + s * 0.06); d < top + s * 0.2; d++) {
                        for (let w = 0; w <= Math.round(open * lw * 2); w++) at(e, vu + w, d, w === 0 || !open ? 1 : 4);
                    }
                }
                // WEAR: scratches and chipped paint, more and longer the higher it is.
                const marks = Math.round(wear * wear * 6 + wear * 4);
                for (let m = 0; m < marks; m++) {
                    const mu = a + pl * (0.08 + 0.84 * R(id * 13 + m, 31)), md = top + (s * 0.78 - top) * (0.1 + 0.8 * R(id * 13 + m, 32));
                    const long = Math.max(2, s * (0.05 + 0.18 * wear) * R(id * 13 + m, 33));
                    if (R(id * 13 + m, 34) < 0.65) {
                        for (let j = 0; j < long; j++) { at(e, mu + j, md + j * 0.6, 4); at(e, mu + j, md + j * 0.6 + 1, 8); }
                    } else {
                        const r = Math.max(1, Math.round(long * 0.3));
                        for (let du = -r; du <= r; du++) for (let dd = -r; dd <= r; dd++) if (du * du + dd * dd <= r * r) at(e, mu + du, md + dd, du + dd < 0 ? 4 : 2);
                    }
                }
            }
        }
        stampExtras(sc);
        // Corner pauldrons with a turning rotor ring around the main core.
        [[0, 0], [g - s, 0], [0, g - s], [g - s, g - s]].forEach(function (q, i) {
            plate(q[0] + s * 0.1, q[1] + s * 0.1, q[0] + s * 0.92, q[1] + s * 0.92, s * 0.07 * P('bevel'));
            const level = mvOn('pulse') ? Math.max(0, Math.min(1, 0.5 + 0.5 * mvS('pulse') * Math.sin(mvP('pulse') * TAU2 + i * 1.6))) : 0.9;
            lamp(q[0] + Math.round(s * 0.51), q[1] + Math.round(s * 0.51), Math.max(4, Math.round(s * 0.31 * size)), level,
                mvOn('rotor') ? wrap(mvP('rotor') * Math.round(mvS('rotor'))) * (i % 2 ? -1 : 1) : 0);
        });
    }

    // ---------- element atlas: FLUX-rendered parts that replace the drawn ones, animated by the generator ----------
    const ATLAS_KEY = 'vf-bezel-atlas-v1';
    // VIEW STATE per card (tab): zoom + pan of the preview, the selected atlas element (per faction) and the scroll position of its
    // detail - kept in localStorage, so a card is exactly as it was left, also after a reload.
    const VIEW_KEY = 'vf-bezel-view-v1';
    const viewStore = { tabs: {}, sel: {}, scroll: {} };
    try { const v = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}'); if (v && typeof v === 'object') { viewStore.tabs = v.tabs || {}; viewStore.sel = v.sel || {}; viewStore.scroll = v.scroll || {}; } } catch (e) { /* defaults */ }
    let viewTimer = 0, viewTab = null, viewApply = false;
    function saveView() { clearTimeout(viewTimer); viewTimer = setTimeout(function () { try { localStorage.setItem(VIEW_KEY, JSON.stringify(viewStore)); } catch (e) { /* not kept */ } }, 300); }
    const ATLAS_CELL = 64;
    const ATLAS_LOOK = {
        terran: 'pixel art game sprite, clean white military space armor, blue energy, ',
        kronax: 'pixel art game sprite, dark gritty mature realism, grim brutal warlord armor, heavily weathered black iron, soot and old blood, desaturated, menacing, not cartoon, not cute, ',
        pirate: 'pixel art game sprite, space pirate scrap, rusty salvaged metal, ',
        machine: 'pixel art game sprite, cold machine circuitry, dark teal metal, green light, ',
        voidborn: 'pixel art game sprite, alien organic void growth, purple and magenta flesh, '
    };
    // [id, label, default prompt] — the order is the cell order inside the atlas: add new ones at the end only.
    const ATLAS_ELEMENTS = {
        terran: [
            ['corner', 'CORNER CORE', 'round armored reactor core with a metal collar, glowing blue center'],
            ['lamp', 'EDGE LAMP', 'small round energy lamp in a white armor socket'],
            ['vent', 'VENT', 'armored air vent grille with blue glow, horizontal', { n: 2, size: 0.7, turn: true }],
            ['emblem', 'TOP EMBLEM', 'military wing emblem badge, white and gold', { n: 1, size: 0.95, top: true }],
            ['antenna', 'SENSOR', 'small radar sensor dome with blue light', { n: 1, size: 0.6, pulse: true }],
            ['piston', 'PISTON', 'hydraulic piston, horizontal, white armor sleeve', { n: 2, size: 0.85, turn: true }]
        ],
        kronax: [
            ['corner', 'CORNER SKULL', 'menacing horned warlord skull trophy, cracked bone, scarred, hollow eye sockets with a faint dull red ember, realistic anatomy'],
            ['skull', 'EDGE SKULL', 'weathered human skull, cracked brow, realistic, dark hollow sockets with a faint dull red glow'],
            ['bone', 'BONES', 'two crossed old bones, grimy, charred, realistic'],
            ['spike', 'SPIKE', 'one sharp scarred black iron spike pointing straight up, riveted base, dull and worn'],
            ['link', 'CHAIN LINK', 'one heavy dark steel chain link lying horizontally, oily, scratched, dull'],
            ['pipe', 'EXHAUST PIPE', 'scorched blackened iron exhaust pipe, dull metal, horizontal', { n: 1, size: 1.2, turn: true }],
            ['engine', 'ENGINE BLOCK', 'v-twin motorcycle engine cylinder with cooling fins', { n: 0, size: 0.95 }],
            ['emblem', 'TOP EMBLEM', 'flat front-facing heraldic emblem, symmetrical shield badge with a horned skull in the centre and two crossed axes behind it, clear readable silhouette, black iron with dark red edge', { n: 1, size: 1.0, top: true }],
            ['light', 'HEADLIGHT', 'round dim furnace light in a rusty iron cage, faint dull orange glow', { n: 0, size: 0.7, pulse: true }],
            ['flame', 'FLAME', 'small dim ember flame, deep orange', { n: 0, size: 0.7, pulse: true }],
            ['ribs', 'RIB CAGE', 'broken rib cage and spine segment, horizontal', { n: 0, size: 1.1, turn: true }]
        ],
        pirate: [
            ['corner', 'CORNER TROPHY', 'pirate skull with eye patch bolted on a rusty metal plate'],
            ['bolt', 'BOLT', 'one big rusty hex bolt head, top view'],
            ['link', 'CHAIN LINK', 'one rusty chain link lying horizontally'],
            ['plank', 'PLANK', 'broken wooden plank with iron nails, horizontal', { n: 1, size: 1.2, turn: true }],
            ['emblem', 'TOP EMBLEM', 'jolly roger badge on a torn metal flag', { n: 1, size: 1.0, top: true }],
            ['hook', 'HOOK', 'rusty iron boarding hook', { n: 0, size: 0.8 }],
            ['lantern', 'LANTERN', 'old ship lantern with warm light', { n: 1, size: 0.7, pulse: true }]
        ],
        machine: [
            ['corner', 'CORNER NODE', 'square processor core with glowing green lens, top view'],
            ['chip', 'CHIP', 'one small microchip with pins, top view'],
            ['fan', 'COOLING FAN', 'round cooling fan, top view', { n: 1, size: 0.85 }],
            ['emblem', 'TOP EMBLEM', 'machine collective logo plate, gear and eye', { n: 1, size: 0.95, top: true }],
            ['port', 'PORT', 'row of data connector ports, horizontal', { n: 0, size: 0.9, turn: true }],
            ['led', 'LED', 'small round green status light', { n: 2, size: 0.4, pulse: true }]
        ],
        voidborn: [
            ['corner', 'CORNER EYE', 'alien eye pod wrapped in tendrils, glowing'],
            ['bulb', 'BUD', 'one glowing alien seed bud, round'],
            ['eye', 'EYE', 'alien eyeball in a fleshy socket', { n: 1, size: 0.7, pulse: true }],
            ['emblem', 'TOP EMBLEM', 'void crystal heart wrapped in roots', { n: 1, size: 1.0, top: true }],
            ['crystal', 'CRYSTAL', 'sharp purple crystal cluster', { n: 0, size: 0.8, pulse: true }],
            ['maw', 'MAW', 'round alien mouth with teeth', { n: 0, size: 0.8 }]
        ]
    };
    // Per element settings: [key, label, min, max, default, step]
    const ATLAS_DEFS = [
        ['size', 'SIZE %', 25, 250, 100, 5], ['rot', 'ROTATE', 0, 3, 0, 1], ['dx', 'SHIFT X', -20, 20, 0, 1],
        ['dy', 'SHIFT Y', -20, 20, 0, 1], ['bright', 'BRIGHT %', 40, 200, 100, 5], ['count', 'COUNT', 0, 8, 1, 1], ['jaw', 'JAW %', 0, 200, 100, 10],
        ['contrast', 'CONTRAST %', 50, 200, 100, 5], ['flip', 'MIRROR', 0, 1, 0, 1],
        ['spread', 'SPREAD %', 20, 100, 100, 5], ['along', 'SLIDE %', -40, 40, 0, 1],
        ['depth', 'DEPTH %', 20, 80, 50, 5], ['pulse', 'PULSE %', 0, 200, 100, 10],
        ['gap', 'SPACING %', 40, 250, 100, 5]
    ];
    // Every element gets the sliders that make sense for it: all can be sized, turned, shifted, lit, contrasted and mirrored; decoration
    // that sits along the edges (it has a spec) also gets how many, how spread out, slid along the edge and how deep in the band;
    // glowing ones get a pulse; the kronax skulls their jaw.
    function atlasDefsFor(fac, id) {
        const el = (ATLAS_ELEMENTS[fac] || []).filter(function (e) { return e[0] === id; })[0];
        const spec = el && el[3];
        const keys = { size: 1, rot: 1, dx: 1, dy: 1, bright: 1, contrast: 1, flip: 1 };
        if (spec) { keys.count = 1; keys.depth = 1; if (!spec.top) { keys.spread = 1; keys.along = 1; } if (spec.pulse) keys.pulse = 1; }
        if (fac === 'kronax' && (id === 'skull' || id === 'corner')) keys.jaw = 1;
        if (id === 'link' || id === 'spike') keys.gap = 1;      // elements the style repeats along the edges: how far apart
        return ATLAS_DEFS.filter(function (d) { return keys[d[0]]; });
    }
    const atlasSet = {};     // faction -> element -> settings
    const atlasOpen = {};    // faction:element -> settings unfolded
    function elementSetting(fac, id, key) {
        const v = atlasSet[fac] && atlasSet[fac][id] && atlasSet[fac][id][key];
        if (v != null) return v;
        if (key === 'count') { const sp = elementSpec(fac, id); return sp ? sp.n : 0; }
        return ATLAS_DEFS.filter(function (d) { return d[0] === key; })[0][4];
    }
    function elementSpec(fac, id) {
        const el = (ATLAS_ELEMENTS[fac] || []).filter(function (e) { return e[0] === id; })[0];
        return (el && el[3]) || null;
    }
    // Decoration elements have no drawn counterpart: they sit evenly on the edges once they are in the atlas.
    function stampExtras(sc) {
        const fac = state.pack && state.pack.id;
        const s = S(), g = G(), B = bandGeom();
        (ATLAS_ELEMENTS[fac] || []).forEach(function (el, k) {
            const spec = el[3];
            if (!spec || !hasElement(el[0])) return;
            const n = elementSetting(fac, el[0], 'count');
            for (let e = 0; e < (spec.top ? 1 : 4); e++) {
                for (let i = 0; i < n; i++) {
                    const len = g - 2 * s, spread = elementSetting(fac, el[0], 'spread') / 100, along = elementSetting(fac, el[0], 'along') / 100;
                    const u = spec.top ? s + (i + 1) * len / (n + 1) : g / 2 + ((i + 1) / (n + 1) - 0.5) * len * spread + along * len;
                    const p = B.pt(e, u, s * elementSetting(fac, el[0], 'depth') / 100);
                    const light = spec.pulse && curAnim.mv && Object.keys(curAnim.mv).length
                        ? 1 + 0.3 * (elementSetting(fac, el[0], 'pulse') / 100) * Math.sin(curAnim.ph * TAU2 + k + e * 1.7 + i) : 1;
                    stampElement(sc, el[0], p.x, p.y, s * spec.size, { turn: spec.turn && e > 1 ? 1 : 0, light: light });
                }
            }
        });
    }
    function setElement(fac, id, key, value) {
        const all = loadAtlas();
        const a = atlasEntry(all, fac);
        a.set = a.set || {};
        (a.set[id] = a.set[id] || {})[key] = value;
        delete stampLog[fac + ':' + id];      // positions of the old look are stale
        atlasSet[fac] = a.set;
        try { localStorage.setItem(ATLAS_KEY, JSON.stringify(all)); } catch (e) { /* not kept */ }
    }
    const atlasPix = {};     // faction -> element -> { w, h, data } (cropped to its pixels)
    const atlasStaged = {};  // faction:element -> freshly rendered data URL, not inserted yet
    function loadAtlas() {
        try { return JSON.parse(localStorage.getItem(ATLAS_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function atlasEntry(all, fac) {
        return all[fac] || (all[fac] = { png: '', cell: ATLAS_CELL, has: {}, prompts: {} });
    }
    function imageOf(url) {
        return new Promise(function (res, rej) {
            const im = new Image();
            im.onload = function () { res(im); };
            im.onerror = function () { rej(new Error('image could not be read')); };
            im.src = url;
        });
    }
    function cropSprite(img, index, keepPink) {
        const c = document.createElement('canvas');
        c.width = c.height = ATLAS_CELL;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, index * ATLAS_CELL, 0, ATLAS_CELL, ATLAS_CELL, 0, 0, ATLAS_CELL, ATLAS_CELL);
        const keyed = ctx.getImageData(0, 0, ATLAS_CELL, ATLAS_CELL);
        const d = keyed.data;
        for (let i = 0; i < d.length; i += 4) {
            if (!keepPink && d[i] > 170 && d[i + 2] > 170 && d[i + 1] < 80) d[i + 3] = 0;
        }
        ctx.putImageData(keyed, 0, 0);
        let x0 = ATLAS_CELL, y0 = ATLAS_CELL, x1 = -1, y1 = -1;
        for (let y = 0; y < ATLAS_CELL; y++) {
            for (let x = 0; x < ATLAS_CELL; x++) {
                if (d[(y * ATLAS_CELL + x) * 4 + 3] < 128) continue;
                x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
            }
        }
        if (x1 < 0) return null;
        const w = x1 - x0 + 1, h = y1 - y0 + 1;
        return { w: w, h: h, data: ctx.getImageData(x0, y0, w, h).data };
    }
    function decodeAtlas(fac) {
        const a = loadAtlas()[fac];
        atlasSet[fac] = (a && a.set) || {};
        if (!a || !a.png) { atlasPix[fac] = {}; return Promise.resolve(); }
        return imageOf(a.png).then(function (img) {
            const out = {};
            (ATLAS_ELEMENTS[fac] || []).forEach(function (el, i) {
                if (a.has[el[0]]) out[el[0]] = cropSprite(img, i, fac === 'voidborn');
            });
            atlasPix[fac] = out;
        });
    }
    // Writes one element into the faction's atlas (url '' empties the cell).
    function putElement(fac, id, url) {
        const index = ATLAS_ELEMENTS[fac].map(function (e) { return e[0]; }).indexOf(id);
        const a0 = loadAtlas()[fac];
        return Promise.all([a0 && a0.png ? imageOf(a0.png) : null, url ? imageOf(url) : null]).then(function (im) {
            const c = document.createElement('canvas');
            c.width = ATLAS_CELL * ATLAS_ELEMENTS[fac].length;
            c.height = ATLAS_CELL;
            const ctx = c.getContext('2d');
            ctx.imageSmoothingEnabled = false;
            if (im[0]) ctx.drawImage(im[0], 0, 0);
            ctx.clearRect(index * ATLAS_CELL, 0, ATLAS_CELL, ATLAS_CELL);
            if (im[1]) ctx.drawImage(im[1], index * ATLAS_CELL, 0, ATLAS_CELL, ATLAS_CELL);
            const all = loadAtlas();
            const a = atlasEntry(all, fac);
            a.png = c.toDataURL('image/png');
            if (url) a.has[id] = true; else delete a.has[id];
            localStorage.setItem(ATLAS_KEY, JSON.stringify(all));
            // Also as files in the repo (local dev bridge only).
            if (typeof assetGenClient !== 'undefined' && assetGenClient.writePng) {
                const base = 'assets/factions/' + fac + '/ui/bezel-atlas';
                const cells = {};
                ATLAS_ELEMENTS[fac].forEach(function (e, i) { if (a.has[e[0]]) cells[e[0]] = { x: i * ATLAS_CELL, y: 0, w: ATLAS_CELL, h: ATLAS_CELL }; });
                assetGenClient.writePng(base + '.png', a.png).then(function () { return assetGenClient.writeJson(base + '.json', cells); })
                    .catch(function (err) { console.warn('bezel atlas file not written', err); });
            }
            return decodeAtlas(fac);
        });
    }
    function atlasRebuild() {
        pushHist();
        generateOrganic(state.pack.cells, org(), 'full');
        applyLive();
        render();
    }
    function atlasAction(act, id) {
        const fac = state.pack.id;
        const key = fac + ':' + id;
        const fail = function (err) { state.atlasStatus = String((err && err.message) || err); state.atlasBusy = false; render(); };
        if (act === 'atlasGen') {
            const el = ATLAS_ELEMENTS[fac].filter(function (e) { return e[0] === id; })[0];
            const input = q('[data-bz-prompt="' + id + '"]');
            const prompt = (input && input.value.trim()) || el[2];
            const all = loadAtlas();
            atlasEntry(all, fac).prompts[id] = prompt;
            try { localStorage.setItem(ATLAS_KEY, JSON.stringify(all)); } catch (e) { /* prompt not kept */ }
            if (typeof assetGenClient === 'undefined') { fail('assetGenClient missing — run npm run assets'); return; }
            state.atlasBusy = true;
            state.atlasStatus = 'Rendering ' + el[1] + '…';
            render();
            assetGenClient.generate({ type: 'sprite', id: fac + '-' + id }, {
                mode: 'sprite', prompt: ATLAS_LOOK[fac] + 'front view, single object, ' + prompt, size: ATLAS_CELL, genSize: 512, steps: 8, colors: 15, colorMode: true,
                filenamePrefix: 'ui/vf_bezel_atlas_' + fac + '_' + id
            }).then(function (res) {
                atlasStaged[key] = res.previewDataUrl || '';
                state.atlasStatus = el[1] + ' ready — INSERT puts it into the bezel.';
                state.atlasBusy = false;
                render();
            }).catch(fail);
            return;
        }
        const url = act === 'atlasUse' ? atlasStaged[key] : '';
        if (act === 'atlasUse' && !url) return;
        putElement(fac, id, url).then(function () {
            delete atlasStaged[key];
            state.atlasStatus = url ? 'Inserted into the atlas.' : 'Back to the drawn shape.';
            atlasRebuild();
        }).catch(fail);
    }
    // COMFYUI STATUS + POWER (ATLAS and FLUX tabs): shows whether the asset bridge / ComfyUI answer and starts / stops them
    // (assetGenClient.setComfyStack = bridge via the dev server + ComfyUI). Refreshed in place, no re-render.
    const comfy = { ok: false, comfy: false, busy: '', err: '', at: 0 };
    function comfyBarHtml() {
        return '<div class="vf-bz-comfy" data-bz-comfy="1"><span class="vf-bz-comfy-dot"></span><span class="vf-bz-comfy-txt"></span>' +
            '<button type="button" data-bz="comfyPower" class="vf-bz-ed-toggle vf-bz-comfy-btn"></button></div>';
    }
    function comfyPaint() {
        const st = comfy.busy ? 'busy' : !comfy.ok ? 'down' : comfy.comfy ? 'up' : 'bridge';
        const txt = comfy.busy ? (comfy.busy === 'on' ? 'STARTING COMFYUI …' : 'STOPPING COMFYUI …') :
            !comfy.ok ? 'BRIDGE OFFLINE' : comfy.comfy ? 'COMFYUI RUNNING' : 'COMFYUI OFF · bridge is up';
        qa('.vf-bz-comfy').forEach(function (bar) {
            bar.setAttribute('data-st', st);
            bar.querySelector('.vf-bz-comfy-txt').textContent = txt + (comfy.err && !comfy.busy ? ' · ' + comfy.err : '');
            const b = bar.querySelector('.vf-bz-comfy-btn');
            b.textContent = '⏻ ' + (comfy.ok && comfy.comfy ? 'POWER OFF' : 'POWER ON');
            b.disabled = !!comfy.busy;
            b.classList.toggle('is-on', !!(comfy.ok && comfy.comfy));
            b.title = comfy.ok && comfy.comfy ? 'Stop ComfyUI and the asset bridge' : 'Start the asset bridge and ComfyUI';
        });
    }
    function comfyRefresh(force) {
        if (typeof assetGenClient === 'undefined' || !assetGenClient.health) { comfy.ok = false; comfy.err = 'assetGenClient missing'; comfyPaint(); return; }
        assetGenClient.health(!!force).then(function (h) {
            comfy.ok = !!(h && h.ok); comfy.comfy = !!(h && h.ok && h.comfy); comfy.at = Date.now();
            if (comfy.ok) comfy.err = '';
            comfyPaint();
        }, function () { comfy.ok = false; comfy.comfy = false; comfyPaint(); });
    }
    function comfyPower() {
        if (comfy.busy || typeof assetGenClient === 'undefined' || !assetGenClient.setComfyStack) return;
        const on = !(comfy.ok && comfy.comfy);
        comfy.busy = on ? 'on' : 'off'; comfy.err = ''; comfyPaint();
        assetGenClient.setComfyStack(on).then(function (h) {
            comfy.ok = !!(h && h.ok); comfy.comfy = !!(h && h.ok && h.comfy);
        }, function (err) { comfy.err = String((err && err.message) || err); }).then(function () { comfy.busy = ''; comfyPaint(); comfyRefresh(true); });
    }
    (function comfyLoop() {
        try {
            if (qa('.vf-bz-comfy').length) {
                comfyPaint();
                if (!comfy.busy && Date.now() - comfy.at > 5000) comfyRefresh(false);
            }
        } catch (e) { /* ignore */ }
        setTimeout(comfyLoop, 1000);
    })();
    // PROMPT SETTINGS: per element a few choices that build the render prompt. Each choice swaps its own phrase inside the prompt text
    // (AUTO = no phrase), so a hand-edited prompt stays as it is. Works for every faction: the choices follow the element id.
    const T_COND = ['CONDITION', [['AUTO', ''], ['PRISTINE', 'pristine, factory new'], ['WORN', 'worn and scratched'], ['RUSTY', 'rusty and corroded'], ['SCORCHED', 'scorched and burnt'], ['DAMAGED', 'battle damaged, cracked']]];
    const T_GLOW = ['GLOW', [['AUTO', ''], ['NONE', 'no glow'], ['RED', 'glowing red'], ['ORANGE', 'glowing orange'], ['BLUE', 'glowing blue'], ['GREEN', 'glowing green'], ['PURPLE', 'glowing purple'], ['YELLOW', 'glowing yellow']]];
    const T_INTENS = ['STRENGTH', [['AUTO', ''], ['NONE', 'no glow'], ['FAINT', 'faint glow'], ['SOFT', 'soft glow'], ['STRONG', 'strong bright glow'], ['BLINDING', 'blinding intense glow']]];
    const T_DETAIL = ['DETAIL', [['AUTO', ''], ['SIMPLE', 'simple clean shapes'], ['DETAILED', 'highly detailed'], ['ORNATE', 'ornate and decorated']]];
    const T_LOOK = ['LIGHTING', [['AUTO', ''], ['DARK', 'dark moody lighting'], ['BRIGHT', 'bright saturated colors'], ['MUTED', 'muted desaturated colors']]];
    const PROMPT_TRAITS = {
        'kronax:corner': [['HORNS', [['AUTO', ''], ['NONE', 'no horns'], ['SHORT', 'short horns'], ['CURVED', 'long curved horns'], ['HUGE', 'huge spiked horns']]], ['TEETH', [['AUTO', ''], ['INTACT', 'intact teeth'], ['BROKEN', 'broken teeth'], ['FANGED', 'sharp fangs'], ['GRIN', 'wide grinning teeth']]], ['EYES', [['AUTO', ''], ['HOLLOW', 'empty hollow eye sockets'], ['GLOWING', 'glowing eyes'], ['ONE EYE', 'a single glowing eye'], ['EYEPATCH', 'an eye patch']]]],
        'terran:corner': [['CORE', [['AUTO', ''], ['ROUND', 'round reactor core'], ['SQUARE', 'square reactor housing'], ['TRIPLE', 'triple lens reactor']]], ['COLLAR', [['AUTO', ''], ['METAL', 'thick metal collar'], ['ARMORED', 'heavy armored ring'], ['THIN', 'thin polished ring']]]],
        'pirate:corner': [['SKULL', [['AUTO', ''], ['EYEPATCH', 'skull with an eye patch'], ['BONES', 'skull over crossed bones'], ['HAT', 'skull wearing a tricorn hat']]], ['PLATE', [['AUTO', ''], ['RUSTY', 'rusty metal plate'], ['WOOD', 'splintered wooden plate'], ['RIVETED', 'riveted iron plate']]]],
        'machine:corner': [['SHAPE', [['AUTO', ''], ['SQUARE', 'square processor core'], ['ROUND', 'round core'], ['HEX', 'hexagonal core']]], ['LENS', [['AUTO', ''], ['SINGLE', 'single glowing lens'], ['TRIPLE', 'three small lenses'], ['SLIT', 'narrow slit lens']]]],
        'voidborn:corner': [['EYE', [['AUTO', ''], ['SINGLE', 'single large eye'], ['MANY', 'cluster of small eyes'], ['SLIT', 'slit pupil eye']]], ['WRAP', [['AUTO', ''], ['TENDRILS', 'wrapped in tendrils'], ['ROOTS', 'wrapped in thick roots'], ['THORNS', 'wrapped in thorny vines']]]],
        skull: [['TEETH', [['AUTO', ''], ['INTACT', 'intact teeth'], ['BROKEN', 'missing and broken teeth'], ['FANGED', 'sharp fangs']]], ['EYES', [['AUTO', ''], ['HOLLOW', 'empty hollow eye sockets'], ['GLOWING', 'glowing eyes'], ['ONE EYE', 'a single glowing eye']]], ['CRACKS', [['AUTO', ''], ['NONE', 'smooth bone'], ['CRACKED', 'cracked brow'], ['SHATTERED', 'shattered and patched']]]],
        bone: [['BONES', [['AUTO', ''], ['FEMURS', 'two crossed femur bones'], ['RIBS', 'curved rib bones'], ['VERTEBRAE', 'a stack of vertebrae'], ['SKULL+BONES', 'a small skull over crossed bones']]]],
        spike: [['LENGTH', [['AUTO', ''], ['STUBBY', 'short stubby spike'], ['LONG', 'long thin spike'], ['CURVED', 'curved horn-like spike'], ['BARBED', 'barbed spike']]], ['BASE', [['AUTO', ''], ['RIVETED', 'riveted base'], ['WELDED', 'welded base'], ['BARE', 'no base plate']]]],
        link: [['SIZE', [['AUTO', ''], ['HEAVY', 'one heavy thick link'], ['THIN', 'one thin small link']]], ['FINISH', [['AUTO', ''], ['OILY', 'oily steel'], ['CHROME', 'polished chrome'], ['RUSTED', 'rusted iron']]]],
        pipe: [['FINISH', [['AUTO', ''], ['CHROME', 'polished chrome'], ['BLACK', 'matte black'], ['RUSTY', 'rusty']]], ['TIPS', [['AUTO', ''], ['SINGLE', 'single pipe'], ['DUAL', 'dual pipes'], ['FLARED', 'flared tip']]]],
        engine: [['LAYOUT', [['AUTO', ''], ['V-TWIN', 'v-twin cylinders'], ['SINGLE', 'single cylinder'], ['FOUR', 'four cylinders']]], ['FINS', [['AUTO', ''], ['FINNED', 'deep cooling fins'], ['SMOOTH', 'smooth casing']]]],
        emblem: [['SHAPE', [['AUTO', ''], ['SHIELD', 'shield shaped badge'], ['ROUND', 'round badge'], ['WINGED', 'winged badge']]], ['RIM', [['AUTO', ''], ['PLAIN', 'plain metal rim'], ['ORNATE', 'ornate decorated rim']]]],
        light: [['SHAPE', [['AUTO', ''], ['ROUND', 'round lens'], ['SQUARE', 'square lens'], ['HEX', 'hexagonal lens']]], ['HOUSING', [['AUTO', ''], ['CAGED', 'protective cage'], ['DOME', 'glass dome'], ['BARE', 'bare bulb']]]],
        lamp: [['SHAPE', [['AUTO', ''], ['ROUND', 'round lens'], ['SQUARE', 'square lens'], ['HEX', 'hexagonal lens']]], ['HOUSING', [['AUTO', ''], ['SOCKET', 'armored socket'], ['DOME', 'glass dome'], ['BARE', 'bare bulb']]]],
        lantern: [['SHAPE', [['AUTO', ''], ['CLASSIC', 'classic ship lantern'], ['SQUARE', 'square glass lantern'], ['HANGING', 'hanging chain lantern']]], ['FLAME', [['AUTO', ''], ['CALM', 'calm warm flame'], ['FLICKER', 'flickering flame']]]],
        led: [['SHAPE', [['AUTO', ''], ['ROUND', 'round light'], ['SQUARE', 'square light'], ['BAR', 'thin light bar']]]],
        flame: [['FLAME SIZE', [['AUTO', ''], ['SMALL', 'small flame'], ['LARGE', 'large roaring flame'], ['FLICKER', 'thin flickering flame']]]],
        ribs: [['STATE', [['AUTO', ''], ['INTACT', 'intact rib cage'], ['BROKEN', 'broken rib cage'], ['SPINE', 'rib cage with a long spine']]]],
        vent: [['STYLE', [['AUTO', ''], ['SLATS', 'horizontal slats'], ['GRILLE', 'fine grille'], ['MESH', 'mesh cover']]]],
        antenna: [['TYPE', [['AUTO', ''], ['DOME', 'radar dome'], ['DISH', 'small satellite dish'], ['ROD', 'thin antenna rod']]]],
        piston: [['SLEEVE', [['AUTO', ''], ['ARMORED', 'armored sleeve'], ['EXPOSED', 'exposed chrome rod']]]],
        bolt: [['HEAD', [['AUTO', ''], ['HEX', 'hex head'], ['ROUND', 'round head'], ['RIVET', 'domed rivet']]]],
        plank: [['WOOD', [['AUTO', ''], ['WEATHERED', 'weathered grey wood'], ['CHARRED', 'charred black wood'], ['NAILED', 'with many iron nails']]]],
        hook: [['SHAPE', [['AUTO', ''], ['SINGLE', 'single curved hook'], ['DOUBLE', 'double hook'], ['GRAPPLE', 'grappling hook']]]],
        chip: [['PINS', [['AUTO', ''], ['MANY', 'many pins on all sides'], ['FEW', 'few pins on two sides']]]],
        fan: [['BLADES', [['AUTO', ''], ['THREE', 'three blades'], ['FIVE', 'five blades'], ['SEVEN', 'seven thin blades']]]],
        port: [['ROWS', [['AUTO', ''], ['SINGLE', 'single row'], ['DOUBLE', 'double row']]]],
        eye: [['PUPIL', [['AUTO', ''], ['SLIT', 'slit pupil'], ['ROUND', 'round pupil'], ['MANY', 'multiple small pupils']]]],
        bulb: [['SHAPE', [['AUTO', ''], ['ROUND', 'round bud'], ['SPIKY', 'spiky bud'], ['POD', 'long pod']]]],
        crystal: [['FORM', [['AUTO', ''], ['SINGLE', 'single large crystal'], ['CLUSTER', 'crystal cluster'], ['SHARDS', 'scattered thin shards']]]],
        maw: [['TEETH', [['AUTO', ''], ['SHARP', 'sharp needle teeth'], ['MANY', 'many rows of teeth'], ['FEW', 'few large teeth']]]]
    };
    // ordered choices (a scale) are sliders, the rest (colour, material, shape) are dropdowns
    const SLIDER_TRAITS = { 'CONDITION': 1, 'DETAIL': 1, 'STRENGTH': 1, 'LENGTH': 1, 'BLADES': 1, 'FLAME SIZE': 1 };
    // FACTION traits: on every element of that faction, they push the prompt towards the faction's look.
    const O = function (n, list) { return [n, [['AUTO', '']].concat(list)]; };
    const FACTION_TRAITS = {
        terran: [O('ARMOR', [['CERAMIC', 'white ceramic armor'], ['STEEL', 'brushed steel armor'], ['GOLD TRIM', 'gold trimmed armor']]),
            O('ACCENT', [['BLUE', 'blue accent lights'], ['CYAN', 'cyan accent stripes'], ['HAZARD', 'orange hazard stripes']]),
            O('PANELS', [['FLAT', 'clean flat panels'], ['SEAMS', 'bolted panel seams'], ['GROOVED', 'grooved panels']])],
        kronax: [O('GRIME', [['CLEAN', 'clean'], ['OILY', 'oil stained'], ['SOOT', 'soot black'], ['BLOOD', 'blood splattered']]),
            O('METAL', [['IRON', 'black iron'], ['STEEL', 'dull steel'], ['SCRAP', 'scrap metal patchwork']]),
            O('MARKINGS', [['NONE', 'no markings'], ['WAR PAINT', 'painted war marks'], ['TALLY', 'scratched tally marks'], ['RED', 'red war paint']])],
        pirate: [O('WEAR', [['SALTY', 'sea salt crusted'], ['BARNACLES', 'barnacle covered'], ['BLEACHED', 'sun bleached']]),
            O('MATERIAL', [['DRIFTWOOD', 'driftwood and rope'], ['SCRAP', 'salvaged scrap plates'], ['BRASS', 'tarnished brass']]),
            O('EXTRAS', [['ROPE', 'with rope wrapping'], ['CLOTH', 'with torn cloth'], ['CHAINS', 'with dangling chains']])],
        machine: [O('CIRCUITS', [['FINE', 'fine circuit traces'], ['BUS', 'thick bus lines'], ['NONE', 'no circuit traces']]),
            O('SURFACE', [['PLASTIC', 'matte black plastic'], ['ALUMINIUM', 'brushed aluminium'], ['PCB', 'glossy pcb green']]),
            O('STATUS', [['IDLE', 'idle standby'], ['ACTIVE', 'active processing'], ['ERROR', 'error warning state']])],
        voidborn: [O('GROWTH', [['SMOOTH', 'smooth organic'], ['VEINY', 'veiny'], ['THORNY', 'thorny overgrowth']]),
            O('FLESH', [['MEMBRANE', 'translucent membrane'], ['CHITIN', 'chitin shell'], ['SLIME', 'wet slimy skin']]),
            O('AURA', [['MIST', 'faint void mist'], ['ENERGY', 'crackling void energy'], ['NONE', 'no aura']])]
    };
    const T_EXTRA = [O('SCALE', [['TINY', 'tiny'], ['LARGE', 'oversized']]), O('SYMMETRY', [['SYMMETRIC', 'perfectly symmetric'], ['ASYMMETRIC', 'asymmetric, uneven']]),
        O('BG', [['DARK', 'plain dark background'], ['TRANSPARENT', 'isolated on a transparent background']])];
    // colour coding: what a setting changes
    const TRAIT_COLORS = { form: '#4fe0ff', material: '#ff9a4d', light: '#ffd84a', detail: '#b58cff', faction: '#6be08a' };
    function traitCat(fac, name) {
        if ((FACTION_TRAITS[fac] || []).some(function (t) { return t[0] === name; })) return 'faction';
        if (/GLOW|LIGHT|FLAME|EYES|PULSE|STRENGTH/.test(name)) return 'light';
        if (/CONDITION|FINISH|WOOD|PLATE|FINS|BASE|RIM|SLEEVE|HOUSING|METAL|MATERIAL/.test(name)) return 'material';
        if (/DETAIL|SCALE|SYMMETRY|BG/.test(name)) return 'detail';
        return 'form';
    }
    const DEF_COLORS = { size: '#4fe0ff', rot: '#4fe0ff', dx: '#4fe0ff', dy: '#4fe0ff', flip: '#4fe0ff', bright: '#ffd84a', contrast: '#ffd84a', pulse: '#ffd84a' };
    function traitsFor(fac, id) { return (PROMPT_TRAITS[fac + ':' + id] || PROMPT_TRAITS[id] || []).concat(FACTION_TRAITS[fac] || [], [T_COND, T_GLOW, T_INTENS, T_DETAIL, T_LOOK], T_EXTRA); }
    function swapPhrase(text, oldP, newP) {
        let t = String(text || '');
        if (oldP) t = t.replace(new RegExp('(,\\s*)?' + oldP.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), '');
        t = t.replace(/^\s*,\s*/, '').replace(/\s+,/g, ',').trim();
        return newP ? (t ? t + ', ' + newP : newP) : t;
    }
    function setTrait(fac, id, key, idx) {
        const tr = traitsFor(fac, id).filter(function (t) { return t[0] === key; })[0];
        if (!tr) return;
        const el = ATLAS_ELEMENTS[fac].filter(function (e) { return e[0] === id; })[0];
        const all = loadAtlas(), a = atlasEntry(all, fac);
        a.traits = a.traits || {};
        const cur = a.traits[id] = a.traits[id] || {};
        const input = q('[data-bz-prompt="' + id + '"]');
        const text = input ? input.value : (a.prompts[id] || el[2]);
        const oldP = tr[1][cur[key] || 0][1], newP = tr[1][idx][1];
        const next = swapPhrase(text, oldP, newP);
        cur[key] = idx;
        a.prompts[id] = next;
        try { localStorage.setItem(ATLAS_KEY, JSON.stringify(all)); } catch (e) { /* not kept */ }
        if (input) input.value = next;
    }
    function resetPrompt(fac, id) {
        const el = ATLAS_ELEMENTS[fac].filter(function (e) { return e[0] === id; })[0];
        const all = loadAtlas(), a = atlasEntry(all, fac);
        delete a.prompts[id];
        if (a.traits) delete a.traits[id];
        try { localStorage.setItem(ATLAS_KEY, JSON.stringify(all)); } catch (e) { /* not kept */ }
        render();
    }
    function traitHtml(fac, id) {
        const a = loadAtlas()[fac] || {};
        const cur = (a.traits && a.traits[id]) || {};
        return '<div class="vf-bz-ed-title">PROMPT SETTINGS</div><div class="vf-bz-trait-grid">' + traitsFor(fac, id).map(function (t) {
            const v = cur[t[0]] || 0;
            const key = id + ':' + t[0], col = TRAIT_COLORS[traitCat(fac, t[0])];
            return '<label class="vf-bz-trait is-slider" style="--c:' + col + '"><span>' + t[0] + '</span><span class="vf-bz-trait-row"><input type="range" data-bz-trait="' + key + '" min="0" max="' + (t[1].length - 1) + '" step="1" value="' + v + '">' +
                '<select data-bz-trait="' + key + '">' + t[1].map(function (o, i) {
                    return '<option value="' + i + '"' + (v === i ? ' selected' : '') + '>' + o[0] + '</option>';
                }).join('') + '</select></span></label>';
        }).join('') + '</div><div class="vf-bz-ed-actions"><button type="button" data-bz="promptReset" data-el="' + id + '" title="Back to the default prompt of this element">RESET PROMPT</button></div>';
    }
    // ATLAS tab: a grid of cards (title, picture, buttons). The selected card gets its DETAIL VIEW (big picture, prompt, settings) in the
    // preview column on the right; without that column the detail sits under the grid.
    // EXISTING look of an element that has no atlas render yet: a band-thick square cut out of the current bezel art at the place where
    // that element sits (corner element = the corner box, edge decoration = its spot on the top edge). Returns a data URL, '' when empty.
    function existingThumb(fac, id) {
        const p = state.pack && state.pack.id === fac ? state.pack : null;
        if (!p || !p.cells) return '';
        const g = p.grid, sd = sidesOf(p), s = sd.cH, list = ATLAS_ELEMENTS[fac] || [];
        const idx = Math.max(0, list.findIndex(function (e) { return e[0] === id; }));
        const spec = (list[idx] || [])[3];
        if (spec && id !== 'corner') return '';   // optional extras have no drawn look: a crop of the rim would just repeat the same chain
        let cx;
        if (id === 'corner') cx = s / 2;
        else if (spec && spec.n >= 2) cx = g / 2 - (g - 2 * s) / 6;
        else if (spec) cx = g / 2;
        else cx = s + (g - 2 * s) * (0.5 + ((idx * 0.23) % 0.4 - 0.2));
        const x0 = Math.max(0, Math.min(g - s, Math.round(cx - s / 2)));
        const cv = document.createElement('canvas');
        cv.width = s; cv.height = s;
        const ctx = cv.getContext('2d');
        let n = 0;
        for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
            const t = p.cells[y * g + x0 + x], col = t && p.palette[t];
            if (!col) continue;
            ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); n++;
        }
        return n ? cv.toDataURL() : '';
    }
    function drawnSpan(fac, id, big) {
        const el = (ATLAS_ELEMENTS[fac] || []).filter(function (e) { return e[0] === id; })[0];
        const th = existingThumb(fac, id);
        const cls = 'vf-bz-atlas-img' + (big ? ' is-big' : '');
        if (th) return '<span class="' + cls + ' is-existing" title="Current look in the bezel (no atlas render yet)" style="background-image:url(' + th + ')"></span>';
        return '<span class="' + cls + ' is-drawn">' + (el && el[3] ? 'EMPTY' : 'DRAWN') + '</span>';
    }
    const atlasScroll = { id: '', pos: {} };      // scroll positions of the atlas detail (settings / top block)
    function atlasSelId(fac) {
        const list = ATLAS_ELEMENTS[fac] || [];
        const want = viewStore.sel[fac] || state.atlasSel;
        return list.some(function (e) { return e[0] === want; }) ? want : (list[0] && list[0][0]) || null;
    }
    function atlasDetailHtml(fac) {
        const list = ATLAS_ELEMENTS[fac], id = atlasSelId(fac);
        if (!list || !id) return '';
        const i = list.findIndex(function (e) { return e[0] === id; }), el = list[i];
        const a = loadAtlas()[fac] || { has: {}, prompts: {} };
        const staged = atlasStaged[fac + ':' + id];
        const esc = function (v) { return String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); };
        const now = a.has[id]
            ? '<span class="vf-bz-atlas-img is-big" style="background-image:url(' + a.png + ');background-size:auto 100%;background-position:calc(var(--cell, 64px) * -' + i + ') 0"></span>'
            : drawnSpan(fac, id, true);
        return '<div class="vf-bz-atlas-detail"><div class="vf-bz-atlas-top"><div class="vf-bz-ed-title">' + el[1] + '</div>' +
            '<div class="vf-bz-atlas-pics">' + now + (staged ? '<span>→</span><img class="vf-bz-atlas-img is-big" alt="new render" src="' + staged + '">' : '') + '</div>' +
            '<div class="vf-bz-ed-actions">' +
            '<button type="button" data-bz="atlasDrop" data-el="' + id + '"' + (a.has[id] ? '' : ' disabled') + '>REMOVE</button>' +
            '<button type="button" data-bz="atlasGen" data-el="' + id + '"' + (state.atlasBusy ? ' disabled' : '') + '>RENDER</button>' +
            '<button type="button" data-bz="atlasUse" data-el="' + id + '"' + (staged ? '' : ' disabled') + '>INSERT</button></div></div>' +
            '<div class="vf-bz-atlas-settings"><label class="vf-bz-ed-prompt">PROMPT<input type="text" data-bz-prompt="' + id + '" title="Prompt" value="' + esc(a.prompts[id] || el[2]) + '"></label>' + traitHtml(fac, id) +
            '<div class="vf-bz-ed-title">PLACEMENT</div>' +
            (!a.has[id] && !staged ? '<p class="vf-bz-ed-note">No atlas render yet: the values apply as soon as one is inserted.</p>' : '') + ('<div class="vf-bz-atlas-set">' +
                atlasDefsFor(fac, id).map(function (d) {
                    const v = elementSetting(fac, id, d[0]);
                    return '<div class="vf-bz-ed-row" style="--c:' + (DEF_COLORS[d[0]] || '#6be08a') + '"><span>' + d[1] + '</span><input type="range" data-bz-elset="' + id + ':' + d[0] + '" min="' + d[2] + '" max="' + d[3] +
                        '" step="' + d[5] + '" value="' + v + '">' + presetSelect(d, v, id) + '</div>';
                }).join('') + '</div>') + '</div></div>';
    }
    // dropdown next to a slider: a handful of preset values (min .. max in even steps, the default) plus the current value
    function presetSelect(d, v, id) {
        const lo = d[2], hi = d[3], st = d[5], vals = [];
        const n = Math.min(6, Math.floor((hi - lo) / st) + 1);
        for (let i = 0; i < n; i++) vals.push(lo + Math.round((hi - lo) * i / Math.max(1, n - 1) / st) * st);
        vals.push(d[4]);
        vals.sort(function (a, b) { return a - b; });
        const u = vals.filter(function (x, i) { return vals.indexOf(x) === i; });
        const cur = u.indexOf(v) < 0;
        return '<select data-bz-elset="' + id + ':' + d[0] + '">' + u.map(function (x) {
            return '<option value="' + x + '"' + (x === v ? ' selected' : '') + '>' + x + (x === d[4] ? ' •' : '') + '</option>';
        }).join('') + (cur ? '<option value="' + v + '" selected>' + v + '</option>' : '') + '</select>';
    }
    // keep the slider and the dropdown of one setting in step
    function syncPair(el, v) {
        const row = el.parentElement;
        if (!row) return;
        const rg = row.querySelector('input[type="range"]'), sel = row.querySelector('select');
        if (rg && el !== rg) rg.value = v;
        if (sel && el !== sel) {
            let o = Array.from(sel.options).filter(function (x) { return x.value === String(v); })[0];
            if (!o) { o = sel.querySelector('option[data-custom]') || sel.appendChild(Object.assign(document.createElement('option'), { })); o.setAttribute('data-custom', '1'); o.value = String(v); o.textContent = String(v); }
            sel.value = String(v);
        }
    }
    // EVERY slider row of the editor (all cards) gets the same dropdown with preset values next to the slider.
    function enhanceRows() {
        const roots = [document.getElementById('vf-bezel-editor'), state.host].filter(Boolean);
        roots.forEach(function (root) {
            root.querySelectorAll('.vf-bz-ed-row').forEach(function (row) {
                const rg = row.querySelector(':scope > input[type="range"]');
                if (!rg || row.querySelector('select')) return;
                const lo = Number(rg.min), hi = Number(rg.max), st = Number(rg.step) || 1, v = Number(rg.value);
                if (!(hi > lo)) return;
                const n = Math.min(6, Math.floor((hi - lo) / st) + 1), vals = [];
                for (let i = 0; i < n; i++) vals.push(Math.round((lo + (hi - lo) * i / Math.max(1, n - 1)) / st) * st);
                if (vals.indexOf(v) < 0) vals.push(v);
                vals.sort(function (a, b) { return a - b; });
                const u = vals.filter(function (x, i) { return vals.indexOf(x) === i; });
                const sel = document.createElement('select');
                sel.className = 'vf-bz-preset';
                sel.title = 'Preset values';
                sel.innerHTML = u.map(function (x) { return '<option value="' + x + '"' + (x === v ? ' selected' : '') + '>' + (Math.round(x * 100) / 100) + '</option>'; }).join('');
                row.appendChild(sel);
                row.classList.add('has-preset');
            });
        });
    }
    document.addEventListener('change', function (e) {
        const sel = e.target;
        if (!sel || !sel.classList || !sel.classList.contains('vf-bz-preset')) return;
        const rg = sel.parentElement.querySelector(':scope > input[type="range"]');
        if (!rg) return;
        e.stopPropagation();
        rg.value = sel.value;
        rg.dispatchEvent(new Event('input', { bubbles: true }));
        rg.dispatchEvent(new Event('change', { bubbles: true }));
    }, true);
    document.addEventListener('input', function (e) {
        const rg = e.target;
        if (!rg || rg.type !== 'range' || !rg.parentElement) return;
        const sel = rg.parentElement.querySelector(':scope > select.vf-bz-preset');
        if (!sel) return;
        const v = String(rg.value);
        let o = Array.from(sel.options).filter(function (x) { return x.value === v; })[0];
        if (!o) { o = sel.querySelector('option[data-custom]') || sel.appendChild(document.createElement('option')); o.setAttribute('data-custom', '1'); o.value = v; o.textContent = v; }
        sel.value = v;
    }, true);
    function atlasHtml(fac) {
        const list = ATLAS_ELEMENTS[fac];
        if (!list) return '';
        const a = loadAtlas()[fac] || { has: {}, prompts: {} };
        const sel = atlasSelId(fac);
        return comfyBarHtml() + '<div class="vf-bz-atlas-grid">' + list.map(function (el, i) {
            const id = el[0], staged = atlasStaged[fac + ':' + id];
            const now = a.has[id]
                ? '<span class="vf-bz-atlas-img" style="background-image:url(' + a.png + ');background-size:auto 100%;background-position:calc(var(--cell, 64px) * -' + i + ') 0"></span>'
                : drawnSpan(fac, id, false);
            return '<div class="vf-bz-atlas-row is-tile' + (id === sel ? ' is-sel' : '') + (staged ? ' has-new' : '') + '" data-bz-atlas-pick="' + id + '" title="' + el[1] + (staged ? ' - new render waiting' : '') + '">' +
                now + '<div class="vf-bz-ed-title">' + el[1] + '</div>' +
                // quick functions: shown at the right edge while the pointer is over the tile
                '<div class="vf-bz-atlas-fn">' +
                '<button type="button" data-bz="atlasGen" data-el="' + id + '" title="RENDER"' + (state.atlasBusy ? ' disabled' : '') + '>↻</button>' +
                '<button type="button" data-bz="atlasUse" data-el="' + id + '" title="INSERT the new render"' + (staged ? '' : ' disabled') + '>⤓</button>' +
                '<button type="button" data-bz="atlasDrop" data-el="' + id + '" title="REMOVE (back to the drawn shape)"' + (a.has[id] ? '' : ' disabled') + '>✕</button>' +
                '</div></div>';
        }).join('') + '</div>' + (atlasSideOn() ? '' : atlasDetailHtml(fac)) +
            '<p class="vf-bz-ed-note">' + (state.atlasStatus || 'Needs ComfyUI + bridge. Select a card for its detail view.') + '</p>';
    }
    function atlasSideOn() { return !!(sideOn && !state.host); }
    // Paints an atlas element centred on (cx, cy) into a size×size box, quantised to the bezel palette. false = none.
    // Where each element was put in the last render (cell coordinates): the preview focuses the selected one with it.
    const stampLog = {};
    function logStamp(fac, id, cx, cy, size) {
        const k = fac + ':' + id, l = stampLog[k] = stampLog[k] || [];
        const x = Math.round(cx), y = Math.round(cy);
        for (let i = 0; i < l.length; i++) if (l[i][0] === x && l[i][1] === y) { l[i][2] = size; return; }
        l.push([x, y, size]);
        if (l.length > 64) l.shift();
    }
    function stampElement(sc, id, cx, cy, size, o) {
        if (state.pack) {
            const f0 = state.pack.id;
            logStamp(f0, id, cx + elementSetting(f0, id, 'dx') * S() / 40, cy + elementSetting(f0, id, 'dy') * S() / 40, size * elementSetting(f0, id, 'size') / 100);
        }
        const sp = state.pack && atlasPix[state.pack.id] && atlasPix[state.pack.id][id];
        if (!sp) return false;
        o = o || {};
        const fac = state.pack.id;
        const turn = ((o.turn || 0) + elementSetting(fac, id, 'rot')) % 4;   // quarter turns clockwise
        size = size * elementSetting(fac, id, 'size') / 100;
        cx += elementSetting(fac, id, 'dx') * S() / 40;
        cy += elementSetting(fac, id, 'dy') * S() / 40;
        const light = elementSetting(fac, id, 'bright') / 100 * (o.light == null ? 1 : o.light);
        const contrast = elementSetting(fac, id, 'contrast') / 100, flip = elementSetting(fac, id, 'flip') > 0;
        // Only the band is shown (game and preview): shrink what is deeper than it instead of cutting it off.
        const s = S(), g = G();
        const sw = turn % 2 ? sp.h : sp.w, sh = turn % 2 ? sp.w : sp.h;
        let k = size / Math.max(sp.w, sp.h);
        const inX = cx < s || cx >= g - s, inY = cy < s || cy >= g - s;
        if (!o.clip) {
            if (inX) k = Math.min(k, s / sw);
            if (inY) k = Math.min(k, s / sh);
        }
        const w = Math.max(1, Math.round(sp.w * k)), h = Math.max(1, Math.round(sp.h * k));
        const dw = turn % 2 ? h : w, dh = turn % 2 ? w : h;
        let x0 = Math.round(cx - dw / 2), y0 = Math.round(cy - dh / 2);
        if (!o.clip) {
            // ...and push it back inside when its centre or a shift would put a part past the frame.
            if (inX) x0 = cx < s ? Math.max(0, Math.min(s - dw, x0)) : Math.max(g - s, Math.min(g - dw, x0));
            if (inY) y0 = cy < s ? Math.max(0, Math.min(s - dh, y0)) : Math.max(g - s, Math.min(g - dh, y0));
        }
        const pal = Object.keys(state.pack.palette).filter(function (t) { return state.pack.palette[t]; }).map(function (t) {
            const n = parseInt(state.pack.palette[t].slice(1), 16);
            return [Number(t), n >> 16, (n >> 8) & 255, n & 255];
        });
        const drop = o.jaw ? Math.round(Math.min(o.jaw, Math.max(1, Math.round(h * 0.07))) * elementSetting(fac, id, 'jaw') / 100) : 0;
        const chin = Math.round(h * 0.74);
        for (let y = 0; y < dh + drop; y++) {
            for (let x = 0; x < dw; x++) {
                let u = x, v = y;
                if (turn === 1) { u = y; v = h - 1 - x; }
                else if (turn === 2) { u = w - 1 - x; v = h - 1 - y; }
                else if (turn === 3) { u = w - 1 - y; v = x; }
                let gap = false;
                if (drop && v >= chin && Math.abs(u - (w - 1) / 2) <= w * 0.24) {   // the mouth behind it is dark
                    if (v < chin + drop) gap = true;
                    else v -= drop;
                }
                if (flip) u = w - 1 - u;
                if (u < 0 || v < 0 || u >= w || v >= h) continue;
                const i = (Math.min(sp.h - 1, (v / k) | 0) * sp.w + Math.min(sp.w - 1, (u / k) | 0)) * 4;
                if (sp.data[i + 3] < 128) continue;
                if (o.clip && !o.clip(x0 + x, y0 + y)) continue;
                let r = sp.data[i], gr = sp.data[i + 1], b = sp.data[i + 2];
                let tone = 1;
                if (!gap) {
                    if (o.glow != null && r > 150 && r > gr * 2.2 && r > b * 2.2 && v > h * 0.28 && v < h * 0.66 && Math.abs(u - (w - 1) / 2) < w * 0.34) tone = o.glow > 0.66 ? 9 : (o.glow > 0.33 ? 7 : 6);
                    else {
                        if (contrast !== 1) { r = (r - 128) * contrast + 128; gr = (gr - 128) * contrast + 128; b = (b - 128) * contrast + 128; }
                        r = Math.max(0, Math.min(255, r * light)); gr = Math.max(0, Math.min(255, gr * light)); b = Math.max(0, Math.min(255, b * light));
                        let best = 1e9;
                        pal.forEach(function (c) {
                            const d = (c[1] - r) * (c[1] - r) + (c[2] - gr) * (c[2] - gr) + (c[3] - b) * (c[3] - b);
                            if (d < best) { best = d; tone = c[0]; }
                        });
                    }
                }
                sc.g2(x0 + x, y0 + y, tone);
            }
        }
        return true;
    }

    function hasElement(id) { return !!(state.pack && atlasPix[state.pack.id] && atlasPix[state.pack.id][id]); }
    // Corner element of the factions whose corners are not built from it already.
    function stampCorners(sc) {
        const s = S(), g = G();
        [[0, 0], [g - s, 0], [0, g - s], [g - s, g - s]].forEach(function (q) {
            stampElement(sc, 'corner', q[0] + s / 2, q[1] + s / 2, s * 0.9);
        });
    }

    // KRONAX — space biker gang: riveted iron, drive chain, spikes, chattering skulls on crossed bones, lava cracks.
    const DEFS_KRONAX = [
        ['skulls', 'SKULLS / EDGE', 0, 5, 1], ['skullsize', 'SKULL SIZE', 50, 100, 60], ['bones', 'BONES', 0, 100, 28],
        ['chain', 'DRIVE CHAIN', 0, 100, 70], ['blades', 'SPIKES / EDGE', 0, 16, 5], ['length', 'SPIKE LENGTH', 10, 60, 28],
        ['cracks', 'LAVA CRACKS', 0, 30, 7], ['heat', 'HEAT', 0, 100, 30], ['rim', 'IRON RIM', 1, 6, 4]
    ];
    // 1 line, 4 recess, 2 shadow, 5 mid, 3 base, 8 shine, 6/7 lava, 9 white heat, 10-12 bone dark/mid/light, 13/14 steel.
    const KRONAX_PAL = { 0: null, 1: '#080303', 2: '#24100c', 3: '#3b1b15', 4: '#110605', 5: '#2b1410', 6: '#8a2410', 7: '#d4551a', 8: '#6a3a2c', 9: '#e8b060', 10: '#5e554a', 11: '#948a78', 12: '#c2b9a4', 13: '#5d5a60', 14: '#b9b5b8' };
    const KRONAX_STYLE_VER = 6;
    function genKronax(cells, o, region) {
        const c = styleSetup(cells, o, region, DEFS_KRONAX), sc = c.sc, B = c.B, s = c.s, g = c.g, R = c.R, P = c.P;
        const K = s / DEF_SLICE, L = g - 2 * s;
        const wrap = function (v) { return ((v % 1) + 1) % 1; };
        const at = function (e, u, d, t) { const q = B.pt(e, Math.round(u), Math.round(d)); sc.g2(q.x, q.y, t); };
        const dot = function (x, y, r, t) {
            for (let yy = Math.floor(y - r); yy <= Math.ceil(y + r); yy++) {
                for (let xx = Math.floor(x - r); xx <= Math.ceil(x + r); xx++) {
                    if ((xx - x) * (xx - x) + (yy - y) * (yy - y) <= r * r) sc.g2(xx, yy, t);
                }
            }
        };

        // iron band
        const half = Math.min(s / 2 - 2, (P('rim') + 3) * s / 24 + (mvOn('rimpulse') ? Math.sin(mvP('rimpulse') * TAU2) * mvA('rimpulse') * K : 0));
        corners(c, 1, 3 * K, -0.1, false);
        for (let e = 0; e < 4; e++) {
            const r = B.rect(e, s, g - s - 1, s / 2 - half, s / 2 + half);
            sc.box(r.x0, r.y0, r.x1, r.y1, 0.5, Math.max(1, 2.5 * K), -0.12);
        }
        sc.shade(-0.05);

        // lava cracks, under all the hardware
        for (let i = 0; i < P('cracks'); i++) {
            const e = i % 4;
            let p = B.pt(e, s + R(i, 6) * L, s / 2);
            let a = (e < 2 ? 0 : Math.PI / 2) + (R(i, 7) - 0.5);
            const hot = mvOn('lava')
                ? (Math.sin((R(i, 12) + mvP('lava')) * TAU2) + 1) / 2 > 1 - P('heat') / 100
                : R(i, 11) * 100 < P('heat');
            for (let j = 0; j < (10 + R(i, 8) * 18) * K; j++) {
                if (sc.covered(Math.round(p.x), Math.round(p.y))) sc.g2(p.x, p.y, hot ? 7 : 6);
                a += (R(i * 31 + j, 9) - 0.5) * 1.1;
                p = { x: p.x + Math.cos(a), y: p.y + Math.sin(a) };
            }
        }

        // spikes: grow out of the band towards the glass and the outer edge
        const nS = Math.max(0, Math.round(P('blades') / (elementSetting('kronax', 'spike', 'gap') / 100)));      // SPACING % of the spike element
        for (let e = 0; e < 4; e++) {
            for (let i = 0; i < nS; i++) {
                const u = s + (i + 0.5) * L / nS;
                const dir = i % 2 ? -1 : 1;
                const sway = mvOn('blades') ? Math.sin((i / nS + mvP('blades')) * TAU2) * mvA('blades') * 3 * K : 0;
                const grow = mvOn('grow') ? 1 + 0.35 * mvA('grow') * Math.sin((R(e * 40 + i, 14) + mvP('grow')) * TAU2) : 1;
                const len = Math.min(s / 2 - 1, P('length') / 60 * s * 0.55 * grow);
                const mid = B.pt(e, u + sway / 2, s / 2 + dir * (half - 1 + len / 2));
                // turn so the sprite's tip (up) points away from the band
                if (stampElement(sc, 'spike', mid.x, mid.y, len, { turn: e === 0 ? (dir > 0 ? 2 : 0) : e === 1 ? (dir > 0 ? 0 : 2) : e === 2 ? (dir > 0 ? 1 : 3) : (dir > 0 ? 3 : 1) })) continue;
                for (let t = 0; t <= len; t++) {
                    const w = Math.round((1 - t / len) * 3.2 * K);
                    const uu = u + sway * t / len, d = s / 2 + dir * (half - 1 + t);
                    for (let q = -w - 1; q <= w + 1; q++) at(e, uu + q, d, Math.abs(q) > w ? 1 : (q < 0 ? 14 : 13));
                }
            }
        }

        // drive chain: links alternate flat / edge-on and run once per link pair, so the loop is seamless
        if (P('chain') > 0) {
            const pairs = Math.max(1, Math.round(L / Math.max(8, 14 * K * elementSetting('kronax', 'link', 'gap') / 100)));
            const pitch = L / pairs / 2;
            const shift = mvOn('chain') ? wrap(mvP('chain')) * pitch * 2 : 0;
            const hr = Math.max(2, 4.2 * K * (0.6 + P('chain') / 250));
            const sprite = atlasPix.kronax && atlasPix.kronax.link;
            for (let e = 0; e < 4; e++) {
                if (sprite) {
                    const inEdge = function (x, y) { const v = e < 2 ? x : y; return v >= s && v < g - s; };
                    for (let n = -1; n <= pairs; n++) {
                        const m = B.pt(e, s + n * pitch * 2 + pitch + shift, s / 2);
                        stampElement(sc, 'link', m.x, m.y, pitch * 2.2, { turn: e < 2 ? 0 : 1, clip: inEdge });
                    }
                    continue;
                }
                for (let u = 0; u < L; u++) {
                    const k = ((u - shift) % (pitch * 2) + pitch * 2) % (pitch * 2);
                    const flat = k < pitch;
                    const x = (flat ? k : k - pitch) / pitch;
                    const h = flat ? hr * (x < 0.15 || x > 0.85 ? 0.7 : 1) : Math.max(1, hr * 0.38);
                    for (let d = -Math.round(h) - 1; d <= Math.round(h) + 1; d++) {
                        let t = d < 0 ? 14 : 13;
                        if (Math.abs(d) > h) t = 1;
                        else if (flat && x > 0.28 && x < 0.72 && Math.abs(d) < h * 0.45) t = 1;
                        at(e, s + u, s / 2 + d, t);
                    }
                }
            }
        }

        const bone = function (x0, y0, x1, y1, r) {
            const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
            const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1;
            const ox = -dy / l * r, oy = dx / l * r;
            const pass = function (grow, tone) {
                [[x0, y0], [x1, y1]].forEach(function (q) {
                    dot(q[0] + ox, q[1] + oy, r * 1.25 + grow, tone);
                    dot(q[0] - ox, q[1] - oy, r * 1.25 + grow, tone);
                });
                for (let i = 0; i <= n; i++) dot(x0 + dx * i / n, y0 + dy * i / n, r + grow, tone);
            };
            pass(1.2, 1); pass(0, 10); pass(-Math.max(0.6, r * 0.45), 11);
        };

        // front-facing skull around (cx, cy), half width w; the jaw drops and the eyes flare
        const skull = function (cx, cy, w, id, part) {
            cx = Math.round(cx); cy = Math.round(cy);
            const jaw = mvOn('jaw') ? Math.round(Math.max(0, Math.sin((R(id, 21) + mvP('jaw')) * TAU2)) * mvA('jaw') * w * 0.28) : 0;
            const glow = mvOn('eyes') ? (Math.sin((R(id, 22) + mvP('eyes')) * TAU2) + 1) / 2 * Math.min(1, mvA('eyes')) : 0.5;
            if (stampElement(sc, part, cx, cy, w * 2.3, { jaw: jaw, glow: glow })) return;
            const inside = function (nx, ny) {
                if (nx * nx + (ny + 0.22) * (ny + 0.22) / 0.62 <= 1) return 1;                       // cranium
                if (Math.abs(nx) <= 0.66 && ny > 0 && ny <= 0.56) return 1;                          // upper jaw
                const j = ny - jaw / w;
                if (j > 0.58 && j <= 1.04 && Math.abs(nx) <= 0.56 - Math.max(0, j - 0.85)) return 2;  // lower jaw
                return 0;
            };
            const R0 = Math.ceil(w * 1.1) + jaw + 1;
            for (let y = -R0; y <= R0; y++) {
                for (let x = -R0; x <= R0; x++) {
                    const nx = x / w, ny = y / w;
                    const part = inside(nx, ny);
                    if (!part) {
                        if (inside((x - 1) / w, ny) || inside((x + 1) / w, ny) || inside(nx, (y - 1) / w) || inside(nx, (y + 1) / w)) sc.g2(cx + x, cy + y, 1);
                        else if (jaw && ny > 0.5 && ny < 0.6 + jaw / w && Math.abs(nx) < 0.5) sc.g2(cx + x, cy + y, 4);
                        continue;
                    }
                    const light = -nx * 0.55 - ny * 0.7;
                    let t = light > 0.42 ? 12 : (light > -0.28 ? 11 : 10);
                    const ex = (Math.abs(nx) - 0.43) / 0.3, ey = (ny + 0.1 - (0.4 - Math.abs(nx)) * 0.35) / 0.25;
                    const eye = ex * ex + ey * ey;
                    const teethY = part === 1 ? ny > 0.38 : ny - jaw / w < 0.76;
                    if (part === 1 && eye <= 1) t = eye < 0.12 + glow * 0.1 ? (glow > 0.6 ? 9 : 7) : (eye < glow * 0.75 ? 6 : 1);
                    else if (part === 1 && ny > 0.14 && ny < 0.34 && Math.abs(nx) < (ny - 0.12) * 0.7) t = 1;   // nose
                    else if (teethY && Math.abs(nx) < 0.5 && (x + 60) % Math.max(2, Math.round(w * 0.24)) === 0) t = 1;
                    // split brow
                    if (t >= 10 && ny < -0.3 && Math.abs(nx - 0.2 - (ny + 0.6) * 0.35 * (R(id, 23) - 0.5) * 4) < 0.7 / w) t = 4;
                    sc.g2(cx + x, cy + y, t);
                }
            }
        };

        stampExtras(sc);
        const size = P('skullsize') / 100, boneK = P('bones') / 100;
        const bw = Math.max(1, 1.7 * K);
        const nK = P('skulls');
        for (let e = 0; e < 4; e++) {
            for (let i = 0; i < nK; i++) {
                const p = B.pt(e, s + (i + 0.5) * L / nK, s / 2);
                const w = s * 0.36 * size;
                const arm = s * 0.55 * boneK;
                if (boneK > 0 && !stampElement(sc, 'bone', p.x, p.y, s * boneK, { turn: e < 2 ? 0 : 1 })) {
                    const dx = e < 2 ? arm : arm * 0.6, dy = e < 2 ? arm * 0.6 : arm;
                    bone(p.x - dx, p.y - dy, p.x + dx, p.y + dy, bw);
                    bone(p.x - dx, p.y + dy, p.x + dx, p.y - dy, bw);
                }
                skull(p.x, p.y - w * 0.04, w, e * 10 + i + 5, 'skull');
            }
        }
        [[0, 0], [g - s, 0], [0, g - s], [g - s, g - s]].forEach(function (q, i) {
            const cx = q[0] + (s - 1) / 2, cy = q[1] + (s - 1) / 2, arm = s * 0.36;
            if (boneK > 0 && !stampElement(sc, 'bone', cx, cy, s * boneK)) {
                bone(cx - arm, cy - arm, cx + arm, cy + arm, bw * 1.2);
                bone(cx - arm, cy + arm, cx + arm, cy - arm, bw * 1.2);
            }
            skull(cx, cy - s * 0.02, s * 0.42 * size, i, atlasPix.kronax && atlasPix.kronax.corner ? 'corner' : 'skull');
        });
    }

    // PIRATE — scavenged scrap patchwork with chain and rust
    const DEFS_PIRATE = [
        ['patches', 'PATCHES / EDGE', 3, 20, 9], ['chain', 'CHAIN LENGTH', 0, 100, 40],
        ['rust', 'RUST', 0, 100, 45], ['rivets', 'BOLTS', 0, 4, 2]
    ];
    function genPirate(cells, o, region) {
        const c = styleSetup(cells, o, region, DEFS_PIRATE), sc = c.sc, B = c.B, s = c.s, g = c.g, R = c.R, P = c.P;
        const K = c.K;
        corners(c, 1, 2 * K, 0.05);
        const n = P('patches');
        const bolts = [], linkAt = [];
        for (let e = 0; e < 4; e++) {
            let u = s - 2, k = 0;
            while (u < g - s) {
                const id = e * 50 + k++;
                const w = Math.max(5, ((g - 2 * s) / n) * (0.6 + R(id, 1) * 0.9));
                const d0 = Math.round((2 + Math.floor(R(id, 2) * 4)) * K), d1 = s - Math.round((3 + Math.floor(R(id, 3) * 4)) * K);
                const elev = Math.max(0, Math.floor(R(id, 4) * 4) * 0.8 + (mvOn('shift') ? Math.sin(mvP('shift') * TAU2 + id) * mvA('shift') * 1.6 : 0));
                const us = mvOn('shift') ? Math.sin(mvP('shift') * TAU2 + id * 0.9) * mvA('shift') * 6 : 0;
                const db = mvOn('shift') ? Math.round(Math.sin(mvP('shift') * TAU2 + id * 1.3) * mvA('shift') * 4) : 0;
                const r = B.rect(e, u + us, Math.min(g - s + 1, u + w) + us, d0, Math.max(d0 + 4, d1 + db));
                sc.box(r.x0, r.y0, r.x1, r.y1, elev, (1 + Math.floor(R(id, 5) * 2)) * K, (R(id, 6) - 0.5) * 0.5);
                for (let q = 0; q < P('rivets'); q++) {
                    const ri = Math.round(3 * K);
                    const p = B.pt(e, q % 2 ? u + w - ri : u + ri, q < 2 ? d0 + ri : d1 - ri);
                    if (hasElement('bolt')) bolts.push(p);
                    else sc.splat(p.x, p.y, Math.max(1, K * 0.9), elev + 1.5, 1, 0.12);
                }
                u += w - 1;
            }
            const linkGap = elementSetting('pirate', 'link', 'gap') / 100;
            const links = Math.round((g - 2 * s) * P('chain') / 100 / (5 * K * linkGap));
            for (let l = 0; l < links; l++) {
                const p = B.pt(e, s + l * 5 * K * linkGap + 2, s / 2 + (mvOn('chain') ? Math.sin((l / 3 + mvP('chain')) * Math.PI * 2) * (0.6 + mvA('chain') * 1.6) : 0));
                const horiz = (e < 2) === (l % 2 === 0);
                if (hasElement('link')) { linkAt.push({ p: p, turn: e < 2 ? 0 : 1 }); continue; }
                for (let a = 0; a < 8; a++) {
                    const an = a / 8 * Math.PI * 2;
                    const rx = (horiz ? 2.4 : 1.2) * K, ry = (horiz ? 1.2 : 2.4) * K;
                    sc.outline(p.x + Math.cos(an) * rx, p.y + Math.sin(an) * ry, 0.8 * K);
                }
                for (let a = 0; a < 8; a++) {
                    const an = a / 8 * Math.PI * 2;
                    const rx = (horiz ? 2.4 : 1.2) * K, ry = (horiz ? 1.2 : 2.4) * K;
                    sc.splat(p.x + Math.cos(an) * rx, p.y + Math.sin(an) * ry, 0.8 * K, 4, 1, 0.2);
                }
            }
        }
        sc.shade(0);
        const rust = P('rust');
        forRegion(c.reg, function (x, y) {
            const i = y * g + x;
            if (!cells[i] || cells[i] === 1) return;
            const h = vh(x, y, c.seed + 17);
            if (h < rust / 5) cells[i] = 6;
            else if (h < rust / 2.5) cells[i] = 4;
        });
        if (mvOn('sparks')) {
            const key = Math.round(curAnim.ph * 100);
            for (let i = 0; i < 10; i++) {
                const q = B.pt(i % 4, s + Math.floor(vh(i, key, 41) / 100 * (g - 2 * s)), Math.floor(vh(i, key, 42) / 100 * s));
                const x = Math.round(q.x), y = Math.round(q.y);
                if (x >= 0 && y >= 0 && x < g && y < g && cells[y * g + x] > 1) sc.g2(x, y, 8);
            }
        }
        stampExtras(sc);
        bolts.forEach(function (p) { stampElement(sc, 'bolt', p.x, p.y, 5 * K); });
        linkAt.forEach(function (l) { stampElement(sc, 'link', l.p.x, l.p.y, 7 * K, { turn: l.turn }); });
        stampCorners(sc);
    }

    // MACHINE — conduits, circuit traces, nodes and data pulses
    const DEFS_MACHINE = [
        ['traces', 'CONDUITS', 1, 3, 2], ['thick', 'CABLE THICKNESS', 1, 8, 2], ['jogs', 'BENDS', 0, 16, 6], ['nodes', 'NODES / CHIPS', 0, 24, 8],
        ['pulse', 'DATA PULSE', 0, 100, 40]
    ];
    function genMachine(cells, o, region) {
        const c = styleSetup(cells, o, region, DEFS_MACHINE), sc = c.sc, B = c.B, s = c.s, g = c.g, R = c.R, P = c.P;
        const lanes = P('traces');
        const K = c.K;
        const rad = P('thick') * 0.8 * K;
        const am = Math.min(1.3, curAnim.amt);
        const rmax = rad * (mvOn('throb') ? 1.35 : 1);
        corners(c, 1, 2 * K, -0.08, true);
        const paths = [];
        for (let e = 0; e < 4; e++) {
            for (let l = 0; l < lanes; l++) {
                const base = s * (l + 1) / (lanes + 1);
                const jogs = [];
                for (let j = 0; j < P('jogs'); j++) {
                    jogs.push({ u: s + R(e * 99 + l * 13 + j, 1) * (g - 2 * s), h: (R(e * 99 + l * 13 + j, 2) - 0.5) * s * 0.4 });
                }
                const path = [];
                for (let u = s; u < g - s; u += 0.5) {
                    let d = base;
                    // a bend is a smooth bump: ramps out over 4 cells, holds, ramps back (no cliff)
                    jogs.forEach(function (j) {
                        const up = Math.max(0, Math.min(1, (u - j.u) / (4 * K))), dn = Math.max(0, Math.min(1, (j.u + 16 * K - u) / (4 * K)));
                        d += j.h * (up * up * (3 - 2 * up)) * (dn * dn * (3 - 2 * dn));
                    });
                    if (mvOn('wiggle')) d += am * 1.6 * K * Math.sin(u * 0.22 / K + mvP('wiggle') * TAU2 + e + l);
                    d = Math.max(rmax + 3, Math.min(s - rmax - 3, d));
                    const pt = B.pt(e, u, d);
                    // throb = a thickening that flows along the cable (never pulses the whole cable thin)
                    pt.r = mvOn('throb') ? Math.max(1.4, rad * (1 + 0.25 * am * Math.sin(u * 0.14 - mvP('throb') * TAU2 + e + l))) : rad;
                    path.push(pt);
                }
                paths.push(path);
            }
        }
        paths.forEach(function (path) { path.forEach(function (p) { sc.outline(p.x, p.y, p.r); }); });
        paths.forEach(function (path) { path.forEach(function (p) { sc.splat(p.x, p.y, p.r, 1, 1, 0); }); });
        const chips = [];
        for (let i = 0; i < P('nodes'); i++) {
            const e = i % 4;
            const u = s + 4 + R(i, 3) * (g - 2 * s - 8);
            const big = i % 3 === 0;
            const hw = Math.round((big ? 5 : 2) * K), hd = Math.round((big ? 3 : 2) * K);
            const p = B.pt(e, u, s / 2);
            const r = B.rect(e, u - hw, u + hw, s / 2 - hd, s / 2 + hd);
            sc.box(r.x0, r.y0, r.x1, r.y1, 2, 1, 0.05);
            chips.push({ p: p, big: big, e: e, hw: hw, hd: hd, u: u });
        }
        sc.shade(-0.04);
        chips.forEach(function (ch, ci) {
            sc.g2(ch.p.x, ch.p.y, mvOn('leds') ? (((ci + Math.round(mvP('leds') * 2)) % 2 === 0) ? 8 : 6) : 8); sc.g2(ch.p.x + 1, ch.p.y, 7); sc.g2(ch.p.x, ch.p.y + 1, 7);
            if (ch.big) {
                for (let k = -ch.hw + 1; k < ch.hw; k += 2) {
                    [-ch.hd - 1, ch.hd + 1].forEach(function (dd) { const q = B.pt(ch.e, ch.u + k, s / 2 + dd); sc.g2(q.x, q.y, 5); });
                }
            }
        });
        const pulse = P('pulse');
        paths.forEach(function (path, i) {
            path.forEach(function (p, j) {
                if (mvOn('pulse')) {
                    if (vh(i, c.seed, 50) > pulse + 10) return;
                    const per = Math.round(14 * K);
                    const m = (((j - Math.round(mvP('pulse') * per)) % per) + per) % per;
                    if (m === 0) sc.g2(p.x, p.y, 8);
                    else if (m === per - 1 || m === per - 2) sc.g2(p.x, p.y, 7);
                    return;
                }
                const h = vh(j, c.seed + i, 21);
                if (h < pulse / 14) sc.g2(p.x, p.y, h < pulse / 40 ? 8 : 7, undefined);
            });
        });
        chips.forEach(function (ch, ci) {
            const lit = !mvOn('leds') || (ci + Math.round(mvP('leds') * 2)) % 2 === 0;
            stampElement(sc, 'chip', ch.p.x, ch.p.y, Math.max(ch.hw, ch.hd) * 2 + 2, { light: lit ? 1.2 : 0.85 });
        });
        stampExtras(sc);
        stampCorners(sc);
    }

    // Kronax, Pirate and Voidborn are drawn by bezel-styles.js, into exactly the band the lines leave visible.
    function genFaction(id) {
        return function (cells, opts) {
            const p = state.pack, g = G(), d = sidesOf(p);
            cells.fill(0);
            const K = window.vfBezelStyles;
            if (!K) return;
            const inner = function (i, c) { return Math.min(i, c); };
            const phase = {};
            ['glow', 'sway', 'bite'].forEach(function (k) { phase[k] = curAnim.mv && curAnim.mv[k] ? (((mvP(k) % 1) + 1) % 1) : null; });
            K.draw(id, function (x, y, t) { if (x >= 0 && y >= 0 && x < g && y < g) cells[y * g + x] = t; }, {
                g: g, cH: d.cH, cT: d.cT, cB: d.cB,
                d0H: Math.max(0, d.oH), d0T: Math.max(0, d.oT), d0B: Math.max(0, d.oB),
                iH: inner(d.iH, d.cH), iT: inner(d.iT, d.cT), iB: inner(d.iB, d.cB),
                perH: wallPer ? wallPer.h : 0, perV: wallPer ? wallPer.v : 0
            }, phase, opts);
        };
    }

    function factionDefs(id) { return (window.vfBezelStyles && window.vfBezelStyles.DEFS[id]) || [['seed', 'SEED', 1, 99, 1]]; }

    const STYLES = {
        terran: { moves: [['pistons', 'PISTONS · form'], ['vents', 'VENTS · form'], ['rotor', 'CORNER ROTORS · form'], ['charge', 'ENERGY CHARGE'], ['pulse', 'CORE PULSE']], tab: 'ARMOR', note: 'Terran: white space armor with pistons, vents and energy lamps.', defs: DEFS_TERRAN.concat([FX_BULGE, FX_RELIEF]), gen: genTerran },
        kronax: { moves: [['glow', 'FURNACE BREATHE']], tab: 'FORGE', note: 'Kronax: forged black iron, blade plates and furnace slits.', defs: factionDefs('kronax'), gen: genFaction('kronax') },
        pirate: { moves: [['glow', 'ENERGY FLOW']], tab: 'NECRO', note: 'Pirate: undead black metal, green energy rods and glyphs.', defs: factionDefs('pirate'), gen: genFaction('pirate') },
        machine: { moves: [['wiggle', 'CONDUIT RIPPLE · form'], ['throb', 'CABLE THROB · form'], ['pulse', 'DATA PULSE FLOW'], ['leds', 'CHIP LEDS']], tab: 'CIRCUIT', note: 'Machine: conduits, circuit traces and data pulses.', defs: DEFS_MACHINE.concat([FX_BULGE, FX_RELIEF]), gen: genMachine },
        voidborn: { moves: [['sway', 'STALKS SWAY'], ['bite', 'MAWS BITE'], ['glow', 'EYES LOOK']], tab: 'ORGANIC', note: 'Voidborn: mutant plant with maws, eye pods and tendrils.', defs: factionDefs('voidborn'), gen: genFaction('voidborn') }
    };

    // TILE RANGE: the art is generated INSIDE the range START (pad, from the outer edge) .. END (the cut = 9-slice line):
    // the style is drawn into a tile of (cut - pad) cells per band and put in the middle of the full image, so nothing of it
    // reaches the outer edge, and what lies behind the cut is not generated at all. GENERATE BG also fills the gaps of the range.
    function padOf(p) { return Math.max(0, Math.min(cutOf(p) - 8, Math.round(Number(p.pad) || 0))); }
    function genPadded(gen, cells, opts, region) {
        const p = state.pack;
        wallPer = p ? wallPeriods(p) : null;
        try { genPadded0(gen, cells, opts, region); } finally { wallPer = null; }
    }
    // CONNECT TO OUTSIDE: by default the generated art stays clear of the outer edge of its tile (nothing runs into the area outside the
    // bezel). With link.on the sides that are ticked (top / right / bottom / left) may run right up to the edge and connect.

    function linkOf(p) {
        const l = (p && p.link) || {};
        return { on: !!l.on, t: l.t !== false, r: l.r !== false, b: l.b !== false, l: l.l !== false };
    }
    function edgeGap(arr, w, p) {
        const k = linkOf(p), m = Math.min(3, (w / 4) | 0);
        const cT = !(k.on && k.t), cB = !(k.on && k.b), cL = !(k.on && k.l), cR = !(k.on && k.r);
        if (!cT && !cB && !cL && !cR) return;
        for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
            if ((cT && y < m) || (cB && y >= w - m) || (cL && x < m) || (cR && x >= w - m)) arr[y * w + x] = 0;
        }
    }
    function genPadded0(gen, cells, opts, region) {
        const p = state.pack;
        if (!p || region !== 'full') return gen(cells, opts, region);
        const pad = padOf(p), cv = cutOf(p), ss = Math.max(8, cv - pad);
        if (!pad && ss === p.slice && !p.genBg) { gen(cells, opts, region); edgeGap(cells, p.grid, p); return; }
        const s0 = p.slice, g0 = p.grid, gs = g0 - 2 * pad;
        const tmp = new Uint8Array(gs * gs);
        p.slice = ss; p.grid = gs;
        try { gen(tmp, opts, region); } finally { p.slice = s0; p.grid = g0; }
        edgeGap(tmp, gs, p);
        cells.fill(0);
        for (let y = 0; y < gs; y++) for (let x = 0; x < gs; x++) cells[(y + pad) * g0 + x + pad] = tmp[y * gs + x];
        if (p.genBg) {
            // background of the range: the first dark tone of the palette in every empty cell between START and END
            const bg = [4, 2, 1].find(function (t) { return p.palette && p.palette[t]; }) || 1;
            for (let y = pad; y < g0 - pad; y++) for (let x = pad; x < g0 - pad; x++) {
                if (x >= cv && x < g0 - cv && y >= cv && y < g0 - cv) continue;
                if (!cells[y * g0 + x]) cells[y * g0 + x] = bg;
            }
        }
    }
    function generateOrganic(cells, opts, region) {
        const id = (state.pack && state.pack.id) || 'voidborn';
        genPadded((STYLES[id] || STYLES.voidborn).gen, cells, opts, region);
    }

    function defaultOrganic(id) {
        const o = { seed: 1 };
        (STYLES[id] || STYLES.voidborn).defs.forEach(function (d) { o[d[0]] = d[4]; });
        return o;
    }

    // ONE timing model: FRAMES (length of the loop) x FPS (frames per second). The cycle time is derived, never set by hand.
    function fpsOf(an) {
        const n = Math.max(1, Number(an.frames) || 12);
        const f = Number(an.fps) || (an.ms ? n / (an.ms / 1000) : 8);
        return Math.max(1, Math.min(30, Math.round(f * 10) / 10));
    }
    function animMs(an) { return Math.max(100, Math.round((Math.max(2, Number(an.frames) || 12) / fpsOf(an)) * 1000)); }
    // Old per-move "mode" -> separate ON / AMOUNT / SPEED (done once, in place).
    function migrateMoves(an) {
        an.speed = an.speed || {};
        an.strength = an.strength || {};
        Object.keys(an.moves || {}).forEach(function (k) {
            if (an.speed[k] != null) return;
            const v = an.moves[k];
            const n = v === true ? 1 : (Number(v) || 0);
            const md = MOVE_MODES[n] || MOVE_MODES[n > 0 ? 1 : 0];
            an.speed[k] = md[2] || 1;
            an.strength[k] = Math.round((an.strength[k] == null ? 100 : an.strength[k]) * (md[3] || 1));
            an.moves[k] = n > 0;
        });
    }
    // sliders: left part = small values (quadratic), speed has its zero in the middle
    const mvAmtFromPos = function (p) { return Math.round(200 * Math.pow(p / 1000, 2) * 10) / 10; };
    const mvAmtToPos = function (v) { return Math.round(1000 * Math.sqrt(Math.max(0, v) / 200)); };
    const mvSpdFromPos = function (p) { const q = (p - 500) / 500; return Math.round(Math.sign(q) * 3 * q * q * 100) / 100; };
    const mvSpdToPos = function (v) { return Math.round(500 + Math.sign(v) * 500 * Math.sqrt(Math.abs(v) / 3)); };
    const mvSpdText = function (v) { return v === 0 ? 'STOP' : (v < 0 ? '◂ ' : '') + '×' + Math.abs(v).toFixed(2); };
    function defaultAnim(id) {
        const mv = {};
        ((STYLES[id] || STYLES.voidborn).moves || []).forEach(function (m) { mv[m[0]] = true; });
        return { on: true, frames: 16, fps: 8, ms: 1500, flicker: 0, amount: 70, moves: mv };
    }

    function defaultPack(id, slice, grid) {
        const res = clampRes(slice || DEF_SLICE, grid || DEF_GRID);
        const tok = TOKENS[id] || TOKENS.terran;
        const prev = state.pack;
        state.pack = { id: id, slice: res.slice, grid: res.grid, cells: emptyCells(res.grid), palette: id === 'terran' ? Object.assign({}, TERRAN_PAL) : (window.vfBezelStyles && window.vfBezelStyles.PALETTES[id]) ? Object.assign({}, window.vfBezelStyles.PALETTES[id]) : buildPalette(tok), frames: [], liveMs: 60000, organic: defaultOrganic(id), anim: defaultAnim(id), rim: RIM_U };
        const organic = state.pack.organic;
        if (STYLES[id] && id !== 'machine') generateOrganic(state.pack.cells, organic, 'full');
        else bandFill(state.pack.cells, 2, 'full');
        const pack = state.pack;
        state.pack = prev;
        return pack;
    }

    function cellsToJson(cells) { return Array.from(cells); }

    function jsonToCells(arr, grid) {
        const n = grid || inferGrid(arr, DEF_GRID);
        const out = emptyCells(n);
        if (!arr || !arr.length) return out;
        const len = Math.min(out.length, arr.length);
        for (let i = 0; i < len; i++) out[i] = arr[i] & 15;
        return out;
    }

    function loadDrafts() {
        try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; }
        catch (e) { return {}; }
    }

    function saveDraft(pack) {
        const all = loadDrafts();
        all[pack.id] = {
            styleVer: pack.id === 'terran' ? TERRAN_STYLE_VER : FACTION_VER[pack.id],
            id: pack.id,
            slice: pack.slice,
            cut: pack.cut || 0,
            inner: pack.inner || 0, cutT: pack.cutT || 0, cutB: pack.cutB || 0, innT: pack.innT || 0, innB: pack.innB || 0, outer: pack.outer || 0, outT: pack.outT || 0, outB: pack.outB || 0, pad: pack.pad || 0, genBg: !!pack.genBg, link: linkOf(pack), wallA: pack.wallA || 0, wallB: pack.wallB || 0,
            grid: pack.grid,
            liveMs: pack.liveMs,
            rim: pack.rim || RIM_U,
            cells: cellsToJson(pack.cells),
            frames: (pack.frames || []).map(cellsToJson),
            palette: pack.palette,
            organic: pack.organic || defaultOrganic(pack.id),
            anim: pack.anim || defaultAnim(pack.id)
        };
        try { localStorage.setItem(STORE_KEY, JSON.stringify(all)); return true; } catch (e) { return false; }
    }

    // Older terran drafts move to the current armor once; the first old one is kept aside.
    function upgradeTerran(raw) {
        if (raw.styleVer === 3) {
            // Same style, new generator: keep every setting and rebuild the art from it.
            const prev = state.pack;
            raw.styleVer = TERRAN_STYLE_VER;
            const grid = Number(raw.grid) || DEF_GRID;
            const pack = defaultPack('terran', Number(raw.slice) || DEF_SLICE, grid);
            Object.assign(pack.organic, raw.organic || {}, { plates: Math.max(3, Number((raw.organic || {}).plates) || 3) });
            pack.anim = Object.assign(pack.anim, raw.anim || {});
            pack.rim = Number(raw.rim) || RIM_U;
            state.pack = pack;
            generateOrganic(pack.cells, pack.organic, 'full');
            state.pack = prev;
            saveDraft(pack);
            return pack;
        }
        try { if (!localStorage.getItem('bezelTerranBackup')) localStorage.setItem('bezelTerranBackup', JSON.stringify(raw)); } catch (e) { /* no room: still upgrade */ }
        const slice = Number(raw.slice) || DEF_SLICE;
        const res = clampRes(Math.min(slice, 64), Math.min(slice, 64) * 6);
        const pack = defaultPack('terran', res.slice, res.grid);
        pack.rim = Math.max(Number(raw.rim) || RIM_U, RIM_U);
        pack.anim = Object.assign(pack.anim, { frames: 8, ms: 2400 });
        saveDraft(pack);
        return pack;
    }

    // Drafts of the former style keep their geometry (grid, lines, rim); art and colours are drawn anew, once.
    // The old draft stays aside in bezel<Faction>Backup-v<n>.
    const FACTION_VER = { kronax: KRONAX_STYLE_VER, pirate: 4, voidborn: 4 };
    function upgradeFaction(id, raw) {
        const key = 'bezel' + id.charAt(0).toUpperCase() + id.slice(1) + 'Backup-v' + FACTION_VER[id];
        try { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(raw)); } catch (e) { /* no room: still upgrade */ }
        const up = Object.assign({}, raw, { styleVer: FACTION_VER[id], cells: null, frames: [], palette: null, organic: null, anim: null, genBg: false });
        // Coarse drafts get twice the cells (same proportions on screen), so the art has room for detail.
        if (up.grid && up.grid <= 256) {
            ['grid', 'slice', 'cut', 'cutT', 'cutB', 'inner', 'innT', 'innB', 'outer', 'outT', 'outB', 'pad', 'wallA', 'wallB'].forEach(function (k) { if (Number(up[k])) up[k] = Number(up[k]) * 2; });
        }
        const all = loadDrafts();
        all[id] = up;
        try { localStorage.setItem(STORE_KEY, JSON.stringify(all)); } catch (e) { /* not kept */ }
        const pack = loadPack(id);
        const prev = state.pack;
        state.pack = pack;
        generateOrganic(pack.cells, pack.organic, 'full');
        state.pack = prev;
        saveDraft(pack);
        return pack;
    }

    // Once: the brightness flicker stored in older drafts is switched off (the editor slider still sets it).
    (function calmDrafts() {
        try {
            if (localStorage.getItem('vf-bezel-calm-v1')) return;
            const all = loadDrafts();
            Object.keys(all).forEach(function (id) { if (all[id] && all[id].anim) all[id].anim.flicker = 0; });
            localStorage.setItem(STORE_KEY, JSON.stringify(all));
            localStorage.setItem('vf-bezel-calm-v1', '1');
        } catch (e) { /* storage unavailable: nothing to calm */ }
    })();
    // Once: the new faction art has moves of its own; older drafts have them switched off.
    (function wakeDrafts() {
        try {
            if (localStorage.getItem('vf-bezel-moves-v1')) return;
            const all = loadDrafts();
            ['kronax', 'pirate', 'voidborn'].forEach(function (id) { if (all[id]) all[id].anim = null; });
            localStorage.setItem(STORE_KEY, JSON.stringify(all));
            localStorage.setItem('vf-bezel-moves-v1', '1');
        } catch (e) { /* storage unavailable */ }
    })();
    function loadPack(id) {
        const all = loadDrafts();
        const raw = all[id];
        if (!raw) return defaultPack(id);
        if (id === 'terran' && raw.styleVer !== TERRAN_STYLE_VER) return upgradeTerran(raw);
        if (FACTION_VER[id] && raw.styleVer !== FACTION_VER[id]) return upgradeFaction(id, raw);
        const grid = Number(raw.grid) || inferGrid(raw.cells, DEF_GRID);
        const slice = Number(raw.slice) || Math.round(grid / 6) || DEF_SLICE;
        const res = clampRes(slice, grid);
        const pack = defaultPack(id, res.slice, res.grid);
        if (raw.cells) pack.cells = jsonToCells(raw.cells, res.grid);
        if (raw.cells && inferGrid(raw.cells, res.grid) !== res.grid) {
            pack.cells = scaleCells(jsonToCells(raw.cells, inferGrid(raw.cells, res.grid)), inferGrid(raw.cells, res.grid), res.grid);
        }
        pack.frames = (raw.frames || []).map(function (f) {
            const fn = inferGrid(f, res.grid);
            const cells = jsonToCells(f, fn);
            return fn === res.grid ? cells : scaleCells(cells, fn, res.grid);
        });
        pack.liveMs = Number(raw.liveMs) || 60000;
        if (raw.palette) pack.palette = raw.palette;
        if (raw.organic) pack.organic = Object.assign(defaultOrganic(id), raw.organic);
        pack.rim = Number(raw.rim) >= 20 ? Number(raw.rim) : RIM_U;
        if (raw.anim) {
            const da = defaultAnim(id);
            pack.anim = Object.assign(da, raw.anim);
            pack.anim.moves = Object.assign(da.moves, (raw.anim && raw.anim.moves) || {});
        }
        pack.slice = res.slice;
        pack.grid = res.grid;
        pack.cut = Number(raw.cut) || 0;
        pack.inner = Number(raw.inner) || 0;
        pack.cutT = Number(raw.cutT) || 0; pack.cutB = Number(raw.cutB) || 0; pack.innT = Number(raw.innT) || 0; pack.innB = Number(raw.innB) || 0;
        pack.outer = Number(raw.outer) || 0; pack.outT = Number(raw.outT) || 0; pack.outB = Number(raw.outB) || 0; pack.pad = Number(raw.pad) || 0; pack.genBg = !!raw.genBg; pack.link = linkOf({ link: raw.link }); pack.wallA = Number(raw.wallA) || 0; pack.wallB = Number(raw.wallB) || 0;
        return pack;
    }

    function applyResolution(slice, grid) {
        const res = clampRes(slice, grid);
        const p = state.pack;
        if (!p) return;
        const oldG = p.grid;
        if (oldG !== res.grid) {
            p.cells = scaleCells(p.cells, oldG, res.grid);
            p.frames = (p.frames || []).map(function (f) {
                return scaleCells(f, oldG, res.grid);
            });
        }
        // crop values are cells: scale them with the resolution so cut / band start / band end keep their place on screen
        const f = res.slice / Math.max(1, p.slice);
        ['cut', 'cutT', 'cutB', 'inner', 'innT', 'innB', 'outer', 'outT', 'outB', 'wallA', 'wallB', 'pad'].forEach(function (k) {
            const v = Number(p[k]) || 0;
            p[k] = v ? Math.round(v * f) || (v > 0 ? 1 : -1) : 0;
        });
        p.slice = res.slice;
        p.grid = res.grid;
        state.draftSlice = res.slice;
        state.draftGrid = res.grid;
        saveDraft(p);
    }

    // SHAPE FILL: every empty cell that cannot be reached from the outside (flood fill over empty cells, starting at the outer
    // edges of the art) is part of the bezel's silhouette. Returns the indices of those cells.
    function interiorCells(cells, n, rows, stripMode) {
        const out = new Uint8Array(n * rows), seen = new Uint8Array(n * rows), st = [];
        const push = function (x, y) { if (x < 0 || y < 0 || x >= n || y >= rows) return; const i = y * n + x; if (seen[i] || cells[i]) return; seen[i] = 1; st.push(i); };
        for (let x = 0; x < n; x++) { push(x, 0); if (!stripMode) push(x, rows - 1); }
        for (let y = 0; y < rows; y++) { push(0, y); push(n - 1, y); }
        while (st.length) { const i = st.pop(), x = i % n, y = (i / n) | 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
        for (let i = 0; i < n * rows; i++) if (!cells[i] && !seen[i]) out[i] = 1;
        return out;
    }
    function gridToSvg(cells, palette, n, rows, solid) {
        n = n || G();
        rows = rows || n;
        const byTone = {};
        if (solid && solid.color) {
            const inn = interiorCells(cells, n, rows, solid.strip);
            const d = [];
            for (let y = 0; y < rows; y++) for (let x = 0; x < n; ) {
                if (!inn[y * n + x]) { x++; continue; }
                let w = 1; while (x + w < n && inn[y * n + x + w]) w++;
                d.push('M' + x + ' ' + y + 'h' + w + 'v1h-' + w + 'z'); x += w;
            }
            if (d.length) byTone.a0 = d;
            palette = Object.assign({}, palette, { a0: solid.color });
        }
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < n; ) {
                const t = cells[y * n + x];
                if (!t) { x++; continue; }
                let w = 1;
                while (x + w < n && cells[y * n + x + w] === t) w++;
                (byTone[t] || (byTone[t] = [])).push('M' + x + ' ' + y + 'h' + w + 'v1h-' + w + 'z');
                x += w;
            }
        }
        let body = '';
        Object.keys(byTone).sort().forEach(function (t) {
            const hex = palette[t];
            if (!hex) return;
            body += '<path fill="' + hex + '" d="' + byTone[t].join('') + '"/>';
        });
        return "<svg xmlns='http://www.w3.org/2000/svg' width='" + n + "' height='" + rows +
            "' viewBox='0 0 " + n + " " + rows + "' shape-rendering='crispEdges'>" + body + '</svg>';
    }

    function download(name, text, mime) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: mime || 'image/svg+xml' }));
        a.download = name;
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    }

    function factionOf() {
        const bz = document.getElementById('vf-bezel');
        return (bz && bz.getAttribute('data-faction')) || 'terran';
    }

    function loadGeom() {
        try {
            const g = JSON.parse(localStorage.getItem(GEOM_KEY) || 'null');
            if (g && isFinite(g.l) && isFinite(g.t)) return g;
        } catch (e) { /* ignore */ }
        return null;
    }

    function saveGeom(g) {
        try { localStorage.setItem(GEOM_KEY, JSON.stringify(g)); } catch (e) { /* ignore */ }
    }

    function applyGeom(plate, g) {
        if (!plate) return;
        if (state.max) { plate.style.maxHeight = ''; applyMaxRect(plate); return; }
        const sz = state.size;
        plate.style.width = sz ? Math.max(300, Math.min(sz.w, window.innerWidth - 8)) + 'px' : '';
        plate.style.height = sz ? Math.max(180, Math.min(sz.h, window.innerHeight - 8)) + 'px' : '';
        if (!g || !isFinite(g.l) || !isFinite(g.t)) {
            plate.style.left = '';
            plate.style.top = '';
            plate.style.right = '';
            plate.style.maxHeight = '';
            plate.classList.remove('is-placed');
            return;
        }
        const W = window.innerWidth, H = window.innerHeight;
        const w = plate.offsetWidth || 360;
        const h = Math.min(plate.offsetHeight || 200, H);
        // free movement, also partly outside the window: only a grab strip of the head has to stay reachable
        const l = Math.max(-(w - 110), Math.min(g.l, W - 110));
        const t = Math.max(0, Math.min(g.t, H - 40));
        plate.style.left = l + 'px';
        plate.style.top = t + 'px';
        plate.style.right = 'auto';
        // Never run past the window bottom, or the SAVE footer gets lost.
        plate.style.maxHeight = Math.max(160, H - t - 8) + 'px';
        plate.classList.add('is-placed');
        syncGrips();
    }

    function startPlateDrag(e, plate) {
        if (state.max) return;
        if (e.button != null && e.button !== 0) return;
        if (e.target.closest && e.target.closest('button')) return;
        e.preventDefault();
        const sx = e.clientX, sy = e.clientY;
        const r = plate.getBoundingClientRect();
        // the page may be scaled (stage transform): screen pixels -> layout pixels, same as in startPlateResize
        const k = plate.offsetWidth ? (r.width / plate.offsetWidth) || 1 : 1;
        const g0 = k === 1 ? { l: r.left, t: r.top } : { l: plate.offsetLeft, t: plate.offsetTop };
        plate.classList.add('is-dragging');
        plate.style.right = 'auto';
        plate.classList.add('is-placed');
        try { plate.setPointerCapture(e.pointerId); } catch (err) { /* document listeners still work */ }
        const move = function (ev) {
            const g = { l: g0.l + (ev.clientX - sx) / k, t: g0.t + (ev.clientY - sy) / k };
            applyGeom(plate, g);
            state.geom = g;
        };
        const up = function () {
            plate.classList.remove('is-dragging');
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', up);
            if (state.geom) saveGeom(state.geom);
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
    }

    // Maximized = exactly the glass opening of the bezel (band stays visible around it).
    function applyMaxRect(plate) {
        const bz = document.getElementById('vf-bezel');
        const back = bz && bz.querySelector('.vf-bezel-back');
        if (!bz || !back) return;
        const r = back.getBoundingClientRect();
        const k = back.offsetWidth ? r.width / back.offsetWidth : 1;
        const cs = getComputedStyle(back);
        let l = r.left + (parseFloat(cs.paddingLeft) || 0) * k;
        let t = r.top + (parseFloat(cs.paddingTop) || 0) * k;
        let w = r.width - ((parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)) * k;
        let h = r.height - ((parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)) * k;
        // Docked EDIT sidebar: the editor fills the area beside the dock, never underneath it.
        const dockEl = document.getElementById('vf-edit-dock');
        if (dockEl && document.documentElement.classList.contains('vf-edit-docked')) {
            const dw = dockEl.offsetWidth;
            l = dockEl.classList.contains('is-right') ? 0 : dw;
            t = 0; h = window.innerHeight; w = window.innerWidth - dw;
            if (dockEl.classList.contains('is-top') || dockEl.classList.contains('is-bottom')) {
                const dh = dockEl.offsetHeight;
                l = 0; w = window.innerWidth; h = window.innerHeight - dh; t = dockEl.classList.contains('is-top') ? dh : 0;
            }
        }
        if (!(w > 200 && h > 200)) return;
        const set = function (n, v) { plate.style.setProperty(n, v, 'important'); };
        set('left', Math.round(l) + 'px');
        set('top', Math.round(t) + 'px');
        set('right', 'auto');
        set('bottom', 'auto');
        set('width', Math.round(w) + 'px');
        set('height', Math.round(h) + 'px');
        plate.style.setProperty('--max-h', Math.round(h) + 'px');
    }
    function clearMaxRect(plate) {
        ['left', 'top', 'right', 'bottom', 'width', 'height', '--max-h'].forEach(function (n) { plate.style.removeProperty(n); });
        if (state.geom) applyGeom(plate, state.geom);
    }

    // The stage scale / bezel layout settles after boot: keep the maximized plate glued to the opening.
    setInterval(function () {
        const pl = document.getElementById('vf-bezel-editor');
        if (pl && state.open && state.max) applyMaxRect(pl);
        syncGrips();
        syncCropOverlay();
    }, 400);
    setInterval(function () { try { syncMarks(); } catch (e) { /* ignore */ } }, 250);

    // Animated preview inside the ANIMATE tab: plays the generated frames at the configured rate.
    let prevK = 0;
    (function previewLoop() {
        let per = 200;
        try {
            const pv = state.open && (state.host || state.tab === 'live') ? q('[data-bz-preview]') : null;
            const fr = state.animFrames;
            const an = state.pack && state.pack.anim;
            if (an) per = Math.max(60, Math.min(5000, animMs(an) / Math.max(1, (fr && fr.cells.length) || an.frames || 8)));
            if (stagedFrames.length > 1 && !(fr && fr.cells.length > 1)) prevK = (prevK + 1) % stagedFrames.length;
            if (pv && fr && state.pack && fr.id === state.pack.id && fr.grid === state.pack.grid && fr.cells.length > 1) {
                prevK = (prevK + 1) % fr.cells.length;
                paintCanvas(pv, fr.cells[prevK]);
                const lb = q('[data-bz-prev-label]');
                if (lb) lb.textContent = 'preview · frame ' + (prevK + 1) + ' / ' + fr.cells.length;
            }
            // NEW side (and both halves of the compare slider).
            if (state.host && stagedFrames.length > 1) {
                const f = stagedFrames[(prevK + 1) % stagedFrames.length];
                state.host.querySelectorAll('canvas.vf-bz-staged, .vf-bz-compare canvas.is-new').forEach(function (c) { c._bzCells = f; drawArt(c); });
            }
            // GrafikRen: the animation plays in its PREVIEW card.
            if (state.host && an && an.on && fr && state.pack && fr.id === state.pack.id && fr.grid === state.pack.grid && fr.cells.length > 1) {
                const views = document.querySelectorAll('#agCurrent canvas[data-bz-art="' + fr.id + '"], .vf-bz-compare canvas[data-bz-art="' + fr.id + '"]:not(.is-new)');
                if (views.length) {
                    prevK = (prevK + 1) % fr.cells.length;
                    views.forEach(function (c) { drawArt(c, fr.cells[prevK]); });
                }
            }
        } catch (e) { /* ignore */ }
        setTimeout(previewLoop, per);
    })();

    function ensurePlate() {
        let plate = document.getElementById('vf-bezel-editor');
        if (plate) return plate;
        plate = document.createElement('div');
        plate.id = 'vf-bezel-editor';
        plate.className = 'vf-bezel-editor';
        plate.hidden = true;
        // Floating editor stays above the screen FX layer; embedded mode later
        // moves this plate into the asset editor's own host.
        document.documentElement.appendChild(plate);
        bindEditorEvents(plate);
        plate.addEventListener('pointerdown', function (e) {
            const head = e.target.closest && e.target.closest('.vf-bz-ed-head');
            if (head) {
                startPlateDrag(e, plate);
                return;
            }
            onPaintDown(e);
        });
        plate.addEventListener('dblclick', function (e) {
            if (!(e.target.closest && e.target.closest('.vf-bz-ed-head'))) return;
            if (e.target.closest('button')) return;
            state.geom = null;
            state.size = null;
            try { localStorage.removeItem(GEOM_KEY); localStorage.removeItem(SIZE_KEY); } catch (err) { /* ignore */ }
            applyGeom(plate, null);
            render();
        });
        window.addEventListener('pointerup', function () { state.painting = false; });
        window.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && state.open && state.max) { e.stopPropagation(); state.max = false; render(); }
        }, true);
        window.addEventListener('resize', function () {
            if (state.max) applyMaxRect(plate);
            else if (state.geom) applyGeom(plate, state.geom);
        });
        state.geom = loadGeom();
        try { const z = JSON.parse(localStorage.getItem(SIZE_KEY) || 'null'); if (z && z.w > 100 && z.h > 100) state.size = z; } catch (err) { /* ignore */ }
        state.sizeWide = !!(state.size && state.size.w >= 760);
        applyGeom(plate, state.geom);
        return plate;
    }


    // ---- toggleable, animated preview sidebar next to the window (drag the dashed line = move the cut) ----
    const SIDE_KEY = 'vf-bezel-side-v1', SIZE_KEY = 'vf-bezel-editor-size-v1';
    let sideOn = false, sideW = 340, sideK = 0, sideFrame = null, sideNode = null;
    try {
        const u = JSON.parse(localStorage.getItem(SIDE_KEY) || 'null');
        if (u) { sideOn = !!u.on; if (u.w >= 220) sideW = u.w | 0; }
    } catch (e) { /* defaults */ }
    function saveSide() { try { localStorage.setItem(SIDE_KEY, JSON.stringify({ on: sideOn, w: sideW })); } catch (e) { /* not kept */ } }
    const sidePz = { s: 1, x: 0, y: 0 };
    function sideEl() { return sideNode; }
    function applySidePz(el) {
        const cv = el.querySelector('canvas');
        const st = el.querySelector('.vf-bz-side-stage');
        const lx = st.clientWidth * sidePz.s / 2, ly = st.clientHeight * sidePz.s / 2;
        sidePz.x = Math.max(-lx, Math.min(lx, sidePz.x));
        sidePz.y = Math.max(-ly, Math.min(ly, sidePz.y));
        if (!el._pzRaf) el._pzRaf = requestAnimationFrame(function () { el._pzRaf = 0; drawArt(cv, sideFrame); });
        cv.style.transform = 'translate(' + Math.round(sidePz.x) + 'px,' + Math.round(sidePz.y) + 'px) scale(' + sidePz.s + ')';
        updateOutRect(el);
        if (state.tab && viewTab === state.tab) { viewStore.tabs[state.tab] = { s: Math.round(sidePz.s * 1000) / 1000, x: Math.round(sidePz.x), y: Math.round(sidePz.y) }; saveView(); }
    }
    // BAND START beyond the art edge (negative) lies outside the canvas: shown as its own dashed green frame on the stage.
    function updateOutRect(el) {
        const st = el && el.querySelector('.vf-bz-side-stage'), cv = el && el.querySelector('canvas');
        if (!st || !cv || !state.pack) return;
        let r = st.querySelector('.vf-bz-side-out');
        const d = sidesOf(state.pack);
        const pn = Math.min(0, Number(state.pack.pad) || 0);      // green start dragged out of the image
        const any = d.oH < 0 || d.oT < 0 || d.oB < 0 || pn < 0;
        if (!any) { if (r) r.hidden = true; return; }
        if (!r) { r = document.createElement('div'); r.className = 'vf-bz-side-out'; r.title = 'Band start beyond the art edge'; st.appendChild(r); }
        r.hidden = false;
        // the canvas has to leave room for the frame outside of the art: fit it again when that room changed
        if (!el._relaying && Math.abs((parseFloat(cv.style.width) || 0) - sideCanvasPx(st)) > 2) { el._relaying = true; try { layoutSide(el); } finally { el._relaying = false; } return; }
        const g = state.pack.grid, n = (parseFloat(cv.style.width) || cv.clientWidth) * sidePz.s;
        const cx = st.clientWidth / 2 + sidePz.x, cy = (st.clientHeight - (parseFloat(st.style.paddingBottom) || 0)) / 2 + sidePz.y;
        const u = n / g, x0 = cx - n / 2, y0 = cy - n / 2;
        const l = x0 + Math.min(0, d.oH, pn) * u, t = y0 + Math.min(0, d.oT, pn) * u;
        const rr = x0 + n - Math.min(0, d.oH, pn) * u, b = y0 + n - Math.min(0, d.oB, pn) * u;
        r.style.cssText = 'left:' + l + 'px;top:' + t + 'px;width:' + Math.max(0, rr - l) + 'px;height:' + Math.max(0, b - t) + 'px';
    }
    function ensureSide() {
        let el = sideNode;
        if (el) return el;
        el = sideNode = document.createElement('aside');
        el.id = 'vf-bz-side';
        el.className = 'vf-bz-side';
        el.innerHTML = '<div class="vf-bz-side-split" title="Drag to resize the preview"></div><div class="vf-bz-side-head"><strong>PREVIEW</strong><span class="vf-bz-side-lb"></span><span class="vf-bz-side-btns">' +
            '<button type="button" data-bz="toggleGrips" title="Draggable band handles on the bezel in the game">GRIPS</button>' +
            '<button type="button" data-bz-side="screen" title="Mark where the screen starts">SCREEN</button>' +
            '<button type="button" data-bz-side="box" title="Show / hide the grey box behind the art">BOX</button>' +
            '<button type="button" data-bz-side="crop" title="Show / hide the value table">VALUES</button>' +
            '<button type="button" data-bz-side="fit" title="Reset zoom">FIT</button>' +
            '<button type="button" data-bz-side="close" title="Close">✕</button></span></div>' +
            '<div class="vf-bz-side-info"></div><div class="vf-bz-side-atlas"></div><div class="vf-bz-side-modes"></div><div class="vf-bz-side-crop-title" data-bz-side="crop" title="Collapse / expand the coordinates">COORDINATES</div><div class="vf-bz-side-crop"></div><div class="vf-bz-side-stage"><canvas data-bz-art=""></canvas></div>' +
            '<div class="vf-bz-side-note">wheel = zoom · drag = pan · yellow = crop (cut) · green / pink = tile range on screen (display only) · double-click = reset</div>';
        el.querySelector('.vf-bz-side-modes').innerHTML = modesHtml();
        try { if (localStorage.getItem('vf-bezel-crop-closed-v1') === '1') el.classList.add('is-crop-closed'); } catch (err) { /* ignore */ }
        try { if (localStorage.getItem('vf-bezel-box-hidden-v1') === '1') el.classList.add('is-box-hidden'); } catch (err) { /* ignore */ }
        el.querySelector('.vf-bz-side-btns [data-bz-side="box"]').classList.toggle('is-on', !el.classList.contains('is-box-hidden'));
        el.querySelector('.vf-bz-side-btns [data-bz-side="crop"]').classList.toggle('is-on', !el.classList.contains('is-crop-closed'));
        const st = el.querySelector('.vf-bz-side-stage');
        // The border between editor and preview: the preview grows, the editor part shrinks (the window stays).
        el.querySelector('.vf-bz-side-split').addEventListener('pointerdown', function (e) {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            const plate = document.getElementById('vf-bezel-editor');
            const x0 = e.clientX, w0 = sideW;
            const mv = function (ev) {
                const room = plate ? plate.offsetWidth - (state.max ? 700 : 300) : 600;
                sideW = Math.round(Math.max(200, Math.min(Math.max(200, room), w0 - (ev.clientX - x0))));
                if (plate) plate.style.setProperty('--bz-side-w', sideW + 'px');
                layoutSide(el);
            };
            const up = function () {
                window.removeEventListener('pointermove', mv, true);
                window.removeEventListener('pointerup', up, true);
                saveSide();
                render();
            };
            window.addEventListener('pointermove', mv, true);
            window.addEventListener('pointerup', up, true);
        });
        el.addEventListener('click', function (e) {
            const b = e.target.closest('[data-bz-side]');
            if (!b) return;
            const k = b.getAttribute('data-bz-side');
            if (k === 'close') { sideOn = false; saveSide(); render(); return; }
            if (k === 'crop') {
                const cl = el.classList.toggle('is-crop-closed');
                try { localStorage.setItem('vf-bezel-crop-closed-v1', cl ? '1' : '0'); } catch (err) { /* not kept */ }
                el.querySelector('.vf-bz-side-btns [data-bz-side="crop"]').classList.toggle('is-on', !cl);
                layoutSide(el);
                return;
            }
            if (k === 'box') {
                const hid = el.classList.toggle('is-box-hidden');
                b.classList.toggle('is-on', !hid);
                try { localStorage.setItem('vf-bezel-box-hidden-v1', hid ? '1' : '0'); } catch (err) { /* not kept */ }
                return;
            }
            if (k === 'fit') { sidePz.s = 1; sidePz.x = sidePz.y = 0; applySidePz(el); return; }
            showScreen = !showScreen;
            try { localStorage.setItem('vf-bezel-screen-v1', showScreen ? '1' : '0'); } catch (err) { /* not kept */ }
            document.querySelectorAll('canvas[data-bz-art]').forEach(function (c) { drawArt(c); });
            syncSide();
        });
        st.addEventListener('wheel', function (e) {
            e.preventDefault();
            const r = st.getBoundingClientRect();
            const mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
            const next = Math.max(0.5, Math.min(16, sidePz.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
            const f = next / sidePz.s;
            sidePz.x = mx - (mx - sidePz.x) * f;
            sidePz.y = my - (my - sidePz.y) * f;
            sidePz.s = next;
            applySidePz(el);
        }, { passive: false });
        st.addEventListener('pointerdown', function (e) {
            e.preventDefault();
            const x0 = e.clientX - sidePz.x, y0 = e.clientY - sidePz.y;
            const mv = function (ev) { sidePz.x = ev.clientX - x0; sidePz.y = ev.clientY - y0; applySidePz(el); };
            const up = function () { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
            window.addEventListener('pointermove', mv);
            window.addEventListener('pointerup', up);
        });
        st.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        st.addEventListener('dblclick', function () { sidePz.s = 1; sidePz.x = sidePz.y = 0; applySidePz(el); });
        // the stage changes size without the aside changing (the crop table above it grows / shrinks): observe the stage itself
        window.addEventListener('resize', function () { if (el.isConnected) layoutSide(el); });
        if (window.ResizeObserver) { const ro = new ResizeObserver(function () { if (el.isConnected) layoutSide(el); }); ro.observe(el); ro.observe(st); }
        bindLineDrag();
        return el;
    }
    // The aside can reach below the screen (the editor window is taller than the viewport): only the part inside the viewport counts.
    function stageHidden(st) {
        if (st.closest('.vf-bezel-editor > .vf-bz-main, .vf-bezel-editor') && document.querySelector('#vf-bezel-editor > .vf-bz-main')) return 0;      // the preview column scrolls itself: nothing is cut off
        const q = st.getBoundingClientRect();
        return Math.max(0, Math.min(st.clientHeight * 0.8, q.bottom - (window.innerHeight - 8)));
    }
    function sideCanvasPx(st) {
        const dd = state.pack ? sidesOf(state.pack) : null;
        const ext = dd ? Math.max(0, -Math.min(dd.oH, dd.oT, dd.oB)) / state.pack.grid : 0;      // room for a band start beyond the art edge
        return Math.floor((Math.min(st.clientWidth, st.clientHeight - stageHidden(st)) - 56) / (1 + 2 * ext));      // margin all around: lines and handles at the edge stay reachable
    }
    function layoutSide(el) {
        const inf = el.querySelector('.vf-bz-side-info');
        if (inf && !inf.textContent && state.pack && state.pack.anim) inf.textContent = animStatusText(state.pack.anim, STYLES[state.pack.id] || STYLES.voidborn);
        const st = el.querySelector('.vf-bz-side-stage'), cv = el.querySelector('canvas');
        st.style.boxSizing = 'border-box';
        st.style.paddingBottom = Math.round(stageHidden(st) - (parseFloat(st.style.paddingBottom) || 0) * 0) + 'px';
        if (sidePz.s === 1) { sidePz.x = 0; sidePz.y = 0; }      // unzoomed = always centered
        const n = sideCanvasPx(st);
        if (n > 20 && cv.style.width !== n + 'px') { cv.style.width = n + 'px'; cv.style.height = n + 'px'; }
        applySidePz(el);
    }
    // The preview is a column of the editor window itself (it moves, resizes and closes with it).
    function syncSide() {
        bindLineDrag();      // the slice grabbers also work on the editor's own canvases, with or without the side preview
        const plate = document.getElementById('vf-bezel-editor');
        const el = sideNode;
        const on = sideOn && state.open && !state.host && plate && !plate.hidden && state.pack;
        if (plate) plate.classList.toggle('has-side', !!on);
        if (!on) { if (el && el.parentElement) el.remove(); syncGrips(); return; }
        ensureSide();
        plate.style.setProperty('--bz-side-w', sideW + 'px');
        if (sideNode.parentElement !== plate) plate.appendChild(sideNode);
        // Own scroll column for the controls (the preview scrolls on its own, not the whole card).
        const wrapOn = !state.max && !plate.classList.contains('is-columns');
        let main = plate.querySelector(':scope > .vf-bz-main');
        if (wrapOn && !main) {
            main = document.createElement('div');
            main.className = 'vf-bz-main';
            Array.from(plate.children).forEach(function (c) { if (c !== sideNode && !c.classList.contains('vf-bz-ed-top')) main.appendChild(c); });
            plate.insertBefore(main, sideNode);
        } else if (!wrapOn && main) {
            while (main.firstChild) plate.insertBefore(main.firstChild, main);
            main.remove();
        }
        if (viewTab !== state.tab) {      // another card: its own zoom / pan
            viewTab = state.tab;
            const vw = viewStore.tabs[state.tab];
            sidePz.s = vw ? Number(vw.s) || 1 : 1; sidePz.x = vw ? Number(vw.x) || 0 : 0; sidePz.y = vw ? Number(vw.y) || 0 : 0;
            viewApply = true;
        }
        const atlasDet = state.tab === 'atlas' && !!ATLAS_ELEMENTS[state.pack.id];
        sideNode.classList.toggle('is-atlas', atlasDet);
        const adBox = sideNode.querySelector('.vf-bz-side-atlas');
        if (adBox) {
            // the detail is rebuilt after every change (the side node itself may be new too): the scroll position is tracked by a scroll
            // listener and put back for the same element, so adjusting a value does not jump to the top
            const selId = atlasDet ? state.pack.id + ':' + atlasSelId(state.pack.id) : '';
            if (atlasScroll.id !== selId) { atlasScroll.id = selId; atlasScroll.pos = (selId && viewStore.scroll[selId]) || {}; }
            adBox.innerHTML = atlasDet ? atlasDetailHtml(state.pack.id) : '';
            Object.keys(atlasScroll.pos).forEach(function (sel) { const e = adBox.querySelector(sel); if (e) e.scrollTop = atlasScroll.pos[sel]; });
        }
        const cv = sideNode.querySelector('canvas');
        if (cv.getAttribute('data-bz-art') !== state.pack.id) cv.setAttribute('data-bz-art', state.pack.id);
        const sb = sideNode.querySelector('[data-bz-side="screen"]');
        if (sb) sb.classList.toggle('is-on', showScreen);
        const cb = sideNode.querySelector('.vf-bz-side-crop');
        if (!cb.firstChild) cb.innerHTML = cropRowsHtml(state.pack); else syncCropInputs();
        layoutSide(sideNode);
        if (viewApply) { viewApply = false; applySidePz(sideNode); }
        drawArt(cv, sideFrame);
        syncGrips();
        enhanceRows();
    }

    // ---- resize grips of the window (right edge, bottom edge, corner) ----
    function syncGrips() {
        const plate = document.getElementById('vf-bezel-editor');
        let box = document.getElementById('vf-bz-grips');
        const on = plate && !plate.hidden && state.open && !state.host && !state.max;
        if (!on) { if (box) box.hidden = true; return; }
        if (!box) {
            box = document.createElement('div');
            box.id = 'vf-bz-grips';
            box.innerHTML = '<i data-g="e"></i><i data-g="s"></i><i data-g="w"></i><i data-g="n"></i><i data-g="se"></i><i data-g="sw"></i><i data-g="ne"></i><i data-g="nw"></i>';
            box.addEventListener('pointerdown', function (e) {
                const g = e.target.getAttribute && e.target.getAttribute('data-g');
                if (g) startPlateResize(e, g);
            });
            document.body.appendChild(box);
        }
        if (box.parentElement !== plate.parentElement) plate.parentElement.appendChild(box);
        box.hidden = false;
        const l = plate.offsetLeft, t = plate.offsetTop, w = plate.offsetWidth, h = plate.offsetHeight;
        const put = function (g, x, y, ww, hh) {
            const n = box.querySelector('[data-g="' + g + '"]');
            n.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + ww + 'px;height:' + hh + 'px';
        };
        put('e', l + w - 3, t + 24, 9, Math.max(10, h - 48));
        put('w', l - 6, t + 24, 9, Math.max(10, h - 48));
        put('s', l + 24, t + h - 3, Math.max(10, w - 48), 9);
        put('n', l + 24, t - 5, Math.max(10, w - 48), 8);
        put('se', l + w - 12, t + h - 12, 18, 18);
        put('sw', l - 6, t + h - 12, 18, 18);
        put('ne', l + w - 12, t - 5, 16, 14);
        put('nw', l - 6, t - 5, 16, 14);
    }
    function startPlateResize(e, mode) {
        if (e.button !== 0) return;
        const plate = document.getElementById('vf-bezel-editor');
        if (!plate) return;
        e.preventDefault();
        e.stopPropagation();
        if (!state.geom) { state.geom = { l: plate.offsetLeft, t: plate.offsetTop }; applyGeom(plate, state.geom); }
        const x0 = e.clientX, y0 = e.clientY, w0 = plate.offsetWidth, h0 = plate.offsetHeight;
        const l0 = plate.offsetLeft, t0 = plate.offsetTop;
        // the page may be scaled (stage transform): screen pixels -> window pixels
        const k = plate.offsetWidth ? (plate.getBoundingClientRect().width / plate.offsetWidth) || 1 : 1;
        const mv = function (ev) {
            const W = window.innerWidth, H = window.innerHeight;
            const dx = (ev.clientX - x0) / k, dy = (ev.clientY - y0) / k;
            let w = w0, h = h0, l = l0, t = t0;
            if (mode.indexOf('e') >= 0) w = Math.max(320, Math.min(W - l0, w0 + dx));
            if (mode.indexOf('s') >= 0) h = Math.max(200, Math.min(H - t0, h0 + dy));
            if (mode.indexOf('w') >= 0) { w = Math.max(320, w0 - dx); l = l0 + w0 - w; }          // the right edge stays
            if (mode.indexOf('n') >= 0) { h = Math.max(200, h0 - dy); t = t0 + h0 - h; if (t < 0) { h += t; t = 0; } }   // the bottom edge stays
            state.size = { w: w, h: h };
            state.geom = { l: l, t: t };
            applyGeom(plate, state.geom);
            syncGrips();
        };
        const up = function () {
            window.removeEventListener('pointermove', mv, true);
            window.removeEventListener('pointerup', up, true);
            if (state.size) { try { localStorage.setItem(SIZE_KEY, JSON.stringify(state.size)); } catch (err) { /* not kept */ } }
            if (state.geom) saveGeom(state.geom);
            render();       // the card layout follows the width
        };
        window.addEventListener('pointermove', mv, true);
        window.addEventListener('pointerup', up, true);
    }
    (function sideLoop() {
        let per = 200;
        try {
            const el = sideEl();
            const p = state.pack;
            if (el && !el.hidden && p && !dragSlice) {
                const fr = state.animFrames, an = p.anim;
                if (an) per = Math.max(60, Math.min(5000, animMs(an) / Math.max(1, (fr && fr.cells.length) || an.frames || 8)));
                const lb = el.querySelector('.vf-bz-side-lb');
                const inf = el.querySelector('.vf-bz-side-info');
                if (inf && an) inf.textContent = animStatusText(an, STYLES[p.id] || STYLES.voidborn) + ' · grid ' + p.grid + ' · band ' + p.slice + ' · cut ' + cutOf(p);
                if (an && an.on && fr && fr.id === p.id && fr.grid === p.grid && fr.cells.length > 1) {
                    sideK = (sideK + 1) % fr.cells.length;
                    sideFrame = fr.cells[sideK];
                    drawArt(el.querySelector('canvas'), sideFrame);
                    if (lb) lb.textContent = 'frame ' + (sideK + 1) + ' / ' + fr.cells.length;
                } else {
                    // not animating (or frames not built / of another faction): drop the old frame, else the preview keeps drawing stale cells
                    if (sideFrame) { sideFrame = null; sideK = 0; drawArt(el.querySelector('canvas')); }
                    if (lb) lb.textContent = an && an.on ? 'building…' : 'static';
                }
            }
        } catch (e) { /* ignore */ }
        setTimeout(sideLoop, per);
    })();


    // ---- crop handles ON the bezel: outer edge (green), cut rect (yellow), inner edge (pink) ----
    const CROP_MAP = {
        outer: { l: 'outer', r: 'outer', t: 'outT', b: 'outB' },
        cut: { l: 'cut', r: 'cut', t: 'cutT', b: 'cutB' },
        inner: { l: 'inner', r: 'inner', t: 'innT', b: 'innB' }
    };
    const CROP_COL = { outer: '#6aff9a', cut: '#ffd84a', inner: '#ff6ad5' };
    const CROP_FRAC = { outer: 0.25, cut: 0.5, inner: 0.75 };
    let cropOv = null;
    const CROP_KEYS = { outer: ['outer', 'h'], outT: ['outer', 't'], outB: ['outer', 'b'], cut: ['cut', 'h'], cutT: ['cut', 't'], cutB: ['cut', 'b'], inner: ['inner', 'h'], innT: ['inner', 't'], innB: ['inner', 'b'] };
    // Clamps and writes one crop value into the pack (no side effects on the screen).
    function writeCrop(pk, key, v) {
        const m = CROP_KEYS[key];
        if (!m) return null;
        const L = (pk.grid / 2 - 1) | 0;
        v = Math.round(Number(v) || 0);
        if (m[0] === 'cut') v = clampCut(pk, v);
        else {
            const d = sidesOf(pk), ix = m[1] === 'h' ? 0 : m[1] === 't' ? 1 : 2;
            if (m[0] === 'inner') v = Math.max(1, Math.min(L, Math.max(v, [d.oH, d.oT, d.oB][ix] + 1)));
            else v = Math.max(-L, Math.min([d.iH, d.iT, d.iB][ix] - 1, v));
        }
        setSide(pk, m[0], m[1], v);
        return m;
    }
    function setCropKey(key, v) {
        const f = factionOf();
        const pk = cropPack();
        if (!writeCrop(pk, key, v)) return;
        state.cropOnly = true;
        applySliceVars(document.getElementById('vf-bezel'), pk);
        if (pk === state.pack) {
            document.querySelectorAll('canvas[data-bz-art="' + pk.id + '"]').forEach(function (c) { drawArt(c, c.closest('.vf-bz-side-stage') ? sideFrame : undefined); });
            syncCropInputs();
            liveSoon();
        } else {
            clearTimeout(state.cropT);
            state.cropT = setTimeout(function () { saveDraft(pk); setSaved(f, true); applyPackArt(pk); }, 200);
        }
        syncCropOverlay();
    }
    // ---- dragging a handle on the bezel: only cheap work per frame, the full rebuild happens on release ----
    let dragRaf = 0, dragPend = null, artBusy = false, artAgain = false, lastArtUrl = null;
    function lightArt(pk) {
        if (artBusy) { artAgain = true; return; }
        artBusy = true;
        pngOf(pk.cells, pk).then(function (url) {
            const bz = document.getElementById('vf-bezel');
            if (bz) bz.style.setProperty('--fr-art', 'url("' + url + '")');
            const old = lastArtUrl;
            lastArtUrl = url;
            if (old) setTimeout(function () { try { URL.revokeObjectURL(old); } catch (e) { /* ignore */ } }, 500);
            artBusy = false;
            if (artAgain) { artAgain = false; lightArt(pk); }
        });
    }
    function dragCrop(pk, key, v) {
        dragPend = { pk: pk, key: key, v: v };
        if (dragRaf) return;
        dragRaf = requestAnimationFrame(function () {
            dragRaf = 0;
            const q = dragPend;
            dragPend = null;
            if (!q) return;
            const m = writeCrop(q.pk, q.key, q.v);
            if (!m) return;
            applySliceVars(document.getElementById('vf-bezel'), q.pk);
            lightArt(q.pk);            // the side art is fitted to the lines: redraw it while dragging
            syncCropOverlay();
        });
    }
    function rimPxOf(frame) {
        const pr = document.createElement('div');
        pr.style.cssText = 'position:absolute;left:0;top:0;height:0;visibility:hidden;pointer-events:none;width:var(--fr-art-th, 40px)';
        frame.appendChild(pr);
        const w = pr.getBoundingClientRect().width;
        pr.remove();
        return w > 4 ? w : 40;
    }
    // ONE pack object for the crop handles: the one of the editor (created on demand), never a fresh copy per call.
    function cropPack() {
        const f = factionOf();
        if (!state.pack || state.pack.id !== f) {
            state.pack = loadPack(f);
            state.fac = f;
            syncDraftRes();
        }
        return state.pack;
    }
    // Measured band geometry WITHOUT the outset of a negative OUTER, cached: measuring forces a layout, so it must not
    // happen per pointer move (it did, several times per frame). Lines and drags are computed from it analytically.
    let baseCache = null;
    function bezelBase(fresh) {
        const now = performance.now();
        if (!fresh && baseCache && now - baseCache.t < 800) return baseCache.v;
        const g = bezelGeom();
        const frame = document.getElementById('vf-bezel');
        if (!g || !frame) return null;
        // screen px of the rim (--fr-art-th) -> one art cell = BAND_K * rim / slice; the outset factors are of the rim too
        const rim = rimPxOf(frame);
        const n = function (k) { return (parseFloat(frame.style.getPropertyValue(k)) || 0) * rim; };
        const oh = n('--fr-ok-h'), ot = n('--fr-ok-t'), ob = n('--fr-ok-b');
        // where the glass (the game picture) really starts: the frame's opening on each side, in screen px
        const open = {};
        ['ol', 'or', 'ot', 'ob'].forEach(function (k) {
            const pr = document.createElement('div');
            pr.style.cssText = 'position:absolute;left:0;top:0;height:0;visibility:hidden;pointer-events:none;width:var(--fr-' + k + ', 0px)';
            frame.appendChild(pr);
            open[k] = pr.getBoundingClientRect().width;
            pr.remove();
        });
        // the real glass opening = the hole element of the plate (untransformed one), not frame box + guessed offsets
        const hole = frame.querySelector('.vf-fr-dark .vf-fr-hole') || frame.querySelector('.vf-fr-hole');
        const hr = hole ? hole.getBoundingClientRect() : null;
        const v = { sc: g.sc, rim: rim, l: g.l + oh, r: g.r - oh, t: g.t + ot, b: g.b - ob, open: open, hole: hr && hr.width > 0 ? { l: hr.left, t: hr.top, r: hr.right, b: hr.bottom } : null };
        baseCache = { t: now, v: v };
        return v;
    }
    window.addEventListener('resize', function () { baseCache = null; });
    // The real art band on screen: the box of the frame's ::after and its border widths (per side), in screen px.
    function bezelGeom() {
        const frame = document.getElementById('vf-bezel');
        if (!frame) return null;
        const fr = frame.querySelector('.vf-fr') || frame;
        const r = fr.getBoundingClientRect();
        const sc = fr.offsetWidth ? (r.width / fr.offsetWidth) || 1 : 1;
        const num = function (v) { return parseFloat(v) || 0; };
        let cs = null;
        try { cs = getComputedStyle(fr, '::after'); } catch (e) { cs = null; }
        if (cs && cs.content !== 'none' && num(cs.width) > 0 && num(cs.height) > 0) {
            const l = r.left + num(cs.left) * sc, t = r.top + num(cs.top) * sc;
            return { sc: sc, l: l, t: t, r: l + num(cs.width) * sc, b: t + num(cs.height) * sc,
                bl: num(cs.borderLeftWidth) * sc, bt: num(cs.borderTopWidth) * sc, br: num(cs.borderRightWidth) * sc, bb: num(cs.borderBottomWidth) * sc };
        }
        const rim = rimPxOf(frame), q = frame.getBoundingClientRect();
        return { sc: 1, l: q.left, t: q.top, r: q.right, b: q.bottom, bl: rim, bt: rim, br: rim, bb: rim };
    }
    // Rect = depth of the line from the frame edge; one art cell = rim / band cells on screen.
    function syncCropOverlay() {
        const frame = document.getElementById('vf-bezel');
        const on = !!(frame && fit() && fit().isFrameEditOn && fit().isFrameEditOn());
        if (!on) { if (cropOv) cropOv.hidden = true; return; }
        if (!cropOv) {
            cropOv = document.createElement('div');
            cropOv.id = 'vf-bz-crop-ov';
            cropOv.innerHTML = '<div class="vf-bz-cr-rect vf-bz-cr-screen" title="Outer edge of the screen"></div>' + ['outer', 'inner'].map(function (k) {
                return '<div class="vf-bz-cr-rect" data-k="' + k + '" style="--cc:' + CROP_COL[k] + '"></div>' +
                    ['l', 'r', 't', 'b'].map(function (sd) {
                        return '<i class="vf-bz-cr-h" data-k="' + k + '" data-s="' + sd + '" style="--cc:' + CROP_COL[k] + '" title="' +
                            (k === 'outer' ? 'BAND START (screen)' : 'BAND END (screen)') + ' · ' + (sd === 'l' || sd === 'r' ? 'left + right' : sd === 't' ? 'top' : 'bottom') + '"></i>';
                    }).join('');
            }).join('');
            cropOv.addEventListener('pointerdown', onCropDown);
            document.documentElement.appendChild(cropOv);
        }
        cropOv.hidden = false;
        const pk = cropPack();
        const m = cropMetrics(pk);
        if (!m) return;
        const d = m.d, g = m.g;
        const vals = { outer: [d.oH, d.oT, d.oB], inner: [d.iH, d.iT, d.iB] };
        const sr = cropOv.querySelector('.vf-bz-cr-screen');
        const og = g.open || { ol: 0, or: 0, ot: 0, ob: 0 };
        if (sr && g.hole) sr.style.cssText = 'left:' + g.hole.l + 'px;top:' + g.hole.t + 'px;width:' + Math.max(0, g.hole.r - g.hole.l) + 'px;height:' + Math.max(0, g.hole.b - g.hole.t) + 'px';
        else if (sr) sr.style.cssText = 'left:' + (m.x0 + og.ol) + 'px;top:' + (m.y0 + og.ot) + 'px;width:' + Math.max(0, m.x1 - m.x0 - og.ol - og.or) + 'px;height:' + Math.max(0, m.y1 - m.y0 - og.ot - og.ob) + 'px';
        const free = { l: 14, t: 14, r: window.innerWidth - 14, b: window.innerHeight - 14 };
        ['#vf-bz-side', '.vf-bz-ed-modal', '#vf-bz-ed'].forEach(function (sel) {
            const pn = document.querySelector(sel);
            if (!pn || pn.hidden) return;
            const q = pn.getBoundingClientRect();
            if (q.width < 40 || q.height < 40) return;
            if (q.left > window.innerWidth * 0.5) free.r = Math.min(free.r, q.left - 14);
            else if (q.right < window.innerWidth * 0.5) free.l = Math.max(free.l, q.right + 14);
        });
        let edr = null;
        const edp = document.getElementById('vf-bezel-editor');
        if (edp && !edp.hidden) { const q = edp.getBoundingClientRect(); if (q.width > 40 && q.height > 40) edr = { l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height }; }
        Object.keys(vals).forEach(function (kind) {
            const v = vals[kind];
            // OUTER may be negative (the art reaches out past the frame edge), the others stay on the inside
            const f = function (n) { return n; };
            const x0 = m.x0 + f(v[0]) * m.k, x1 = m.x1 - f(v[0]) * m.k;
            const y0 = m.y0 + f(v[1]) * m.k, y1 = m.y1 - f(v[2]) * m.k;
            const fr = CROP_FRAC[kind];
            const rect = cropOv.querySelector('.vf-bz-cr-rect[data-k="' + kind + '"]');
            rect.style.cssText = 'left:' + x0 + 'px;top:' + y0 + 'px;width:' + Math.max(0, x1 - x0) + 'px;height:' + Math.max(0, y1 - y0) + 'px;--cc:' + CROP_COL[kind];
            const at = { l: [x0, y0 + (y1 - y0) * fr], r: [x1, y0 + (y1 - y0) * fr], t: [x0 + (x1 - x0) * fr, y0], b: [x0 + (x1 - x0) * fr, y1] };
            Object.keys(at).forEach(function (sd) {
                const hd = cropOv.querySelector('.vf-bz-cr-h[data-k="' + kind + '"][data-s="' + sd + '"]');
                // an outside line keeps its grabber stuck at the edge of the free screen (not under the docked preview/editor)
                let hx = Math.max(free.l, Math.min(free.r, at[sd][0])), hy = Math.max(free.t, Math.min(free.b, at[sd][1]));
                // the editor window lies over the game: a grabber under it moves out to the nearest free side of the window (still on its line's axis)
                hd.style.display = '';
                if (edr) {
                    if (edr.w > window.innerWidth * 0.92 && edr.h > window.innerHeight * 0.92) hd.style.display = 'none';
                    else if (hx > edr.l - 6 && hx < edr.r + 6 && hy > edr.t - 6 && hy < edr.b + 6) {
                        if (sd === 'l' || sd === 'r') hx = (hx - edr.l < edr.r - hx) ? Math.max(14, edr.l - 14) : Math.min(window.innerWidth - 14, edr.r + 14);
                        else hy = (hy - edr.t < edr.b - hy) ? Math.max(14, edr.t - 14) : Math.min(window.innerHeight - 14, edr.b + 14);
                    }
                }
                hd.style.left = hx + 'px';
                hd.style.top = hy + 'px';
            });
        });
    }
    // One model for lines AND drags: a line sits at  edge + value * px-per-cell  (screen px). The edge is the art's own
    // outer edge (without the outset of a negative OUTER), px-per-cell is the band thickness / band cells of that side.
    function cropMetrics(pk) {
        const g = bezelBase();
        if (!g) return null;
        const k = BAND_K * g.rim / Math.max(1, pk.slice);      // screen px per art cell, the same on every side
        return { d: sidesOf(pk), g: g, k: k, kl: k, kr: k, kt: k, kb: k, x0: g.l, x1: g.r, y0: g.t, y1: g.b };
    }
    function onCropDown(e) {
        const h = e.target.closest && e.target.closest('.vf-bz-cr-h');
        if (!h || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const kind = h.getAttribute('data-k'), sd = h.getAttribute('data-s');
        const key = CROP_MAP[kind][sd];
        const pk = cropPack();
        pushHist();
        h.classList.add('is-dragging');
        try { h.setPointerCapture(e.pointerId); } catch (err) { /* window listeners still work */ }
        // Relative drag: the value moves by the pointer's travel (px per cell), so it works even when the line itself is
        // out of the window (a band start far beyond the screen edge) and never jumps when grabbed.
        const d0 = sidesOf(pk);
        const v0 = kind === 'outer' ? [d0.oH, d0.oT, d0.oB] : [d0.iH, d0.iT, d0.iB];
        const val0 = v0[sd === 'l' || sd === 'r' ? 0 : sd === 't' ? 1 : 2];
        const px0 = e.clientX, py0 = e.clientY;
        const mv = function (ev) {
            const m = cropMetrics(pk);
            if (!m) return;
            const dd = sd === 'l' ? ev.clientX - px0 : sd === 'r' ? px0 - ev.clientX : sd === 't' ? ev.clientY - py0 : py0 - ev.clientY;
            dragCrop(pk, key, val0 + dd / m.k);
        };
        const up = function () {
            h.classList.remove('is-dragging');
            window.removeEventListener('pointermove', mv, true);
            window.removeEventListener('pointerup', up, true);
            if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; const q = dragPend; dragPend = null; if (q) writeCrop(q.pk, q.key, q.v); }
            saveDraft(pk);
            setSaved(factionOf(), true);
            syncCropInputs();
            syncCropOverlay();
        };
        window.addEventListener('pointermove', mv, true);
        window.addEventListener('pointerup', up, true);
    }
    window.addEventListener('resize', syncCropOverlay);
    // The number fields of the crop table work like sliders: press and drag sideways to change the value live.
    document.addEventListener('pointerdown', function (e) {
        const inp = e.target.closest && e.target.closest('input[type="number"][data-bz-crop]');
        if (!inp || e.button !== 0 || document.activeElement === inp) return;
        const x0 = e.clientX, v0 = Number(inp.value) || 0;
        let moved = false;
        const mv = function (ev) {
            if (!moved && Math.abs(ev.clientX - x0) < 4) return;
            if (!moved) { moved = true; try { inp.setPointerCapture(e.pointerId); } catch (err) { /* window listeners still work */ } }
            ev.preventDefault();
            inp.value = String(Math.round(v0 + (ev.clientX - x0) / 2));
            inp.dispatchEvent(new Event('input', { bubbles: true }));
        };
        const up = function () {
            window.removeEventListener('pointermove', mv, true);
            window.removeEventListener('pointerup', up, true);
            if (moved) { inp.dispatchEvent(new Event('change', { bubbles: true })); inp.blur(); }
        };
        window.addEventListener('pointermove', mv, true);
        window.addEventListener('pointerup', up, true);
    }, true);

    function measureN() {
        const frame = document.getElementById('vf-bezel');
        return (BAND_K * (frame ? rimPxOf(frame) : RIM_U) / S()).toFixed(2);
    }

    function fit() { return window.vfFitScope || null; }

    function frameVal(key, fallback) {
        const ns = fit();
        if (ns && typeof ns.phFrValue === 'function') {
            const v = ns.phFrValue(key);
            return v != null ? v : fallback;
        }
        return fallback;
    }

    function setFrame(key, v) {
        const ns = fit();
        if (ns && typeof ns.phSetFr === 'function') ns.phSetFr(key, v);
        if (ns && typeof ns.renderFrameEditGrips === 'function') ns.renderFrameEditGrips();
        syncFrameBtn();
    }

    function toggleGrips(force) {
        const ns = fit();
        if (!ns || typeof ns.toggleFrameEdit !== 'function') return;
        ns.toggleFrameEdit(force);
        syncFrameBtn();
    }

    function syncFrameBtn() {
        const on = !!(fit() && fit().isFrameEditOn && fit().isFrameEditOn());
        document.querySelectorAll('.vf-bezel-tools [data-tool="frameEdit"]').forEach(function (btn) {
            btn.classList.toggle('is-open', on);
        });
        document.querySelectorAll('[data-bz="toggleGrips"]').forEach(function (btn) { btn.classList.toggle('is-on', on); });
    }

    function org() {
        if (!state.pack.organic) state.pack.organic = defaultOrganic(state.pack.id);
        return state.pack.organic;
    }

    function syncDraftRes() {
        state.draftSlice = S();
        state.draftGrid = G();
    }

    // LAYOUT: card columns or the compact single column - switched by hand (header button), never by the window size.
    let layoutCols = null;      // null = not chosen yet: the first view picks by size, the header button fixes it
    try { const v = localStorage.getItem('vf-bezel-layout-v1'); if (v) layoutCols = v === 'columns'; } catch (e) { /* default */ }
    function colsNow() { const pl = document.getElementById('vf-bezel-editor'); return layoutCols == null ? !!(state.max || (pl && pl.offsetWidth >= 760)) : layoutCols; }
    // GRABBER MODES: which lines are shown and can be dragged (CUT = yellow, START = green, WALLS = purple). Kept in localStorage.
    const grabModes = { cut: true, pad: true, inner: true, wall: true };
    try { Object.assign(grabModes, JSON.parse(localStorage.getItem('vf-bezel-grab-v1') || '{}')); } catch (e) { /* defaults */ }
    const GRAB_DEFS = [['cut', 'CUT', '#ffd84a', 'Yellow: where the art is cut (corner size)'], ['pad', 'START', '#6aff9a', 'Green: where the generated tile art starts'], ['inner', 'INNER', '#ff6ad5', 'Pink: inner edge of the rendering (where the band ends towards the glass)'], ['wall', 'WALLS', '#b48cff', 'Purple: the repeating part of the walls']];
    function modesHtml() {
        return '<div class="vf-bz-ed-row vf-bz-modes"><span>GRABBERS</span>' + GRAB_DEFS.map(function (m) {
            return '<button type="button" data-bz="gripMode" data-bz-gm="' + m[0] + '" class="vf-bz-ed-toggle' + (grabModes[m[0]] ? ' is-on' : '') + '" style="--gc:' + m[2] + '" title="' + m[3] + '">' + m[1] + '</button>';
        }).join('') + '</div>';
    }
    function repaintMarks() {
        document.querySelectorAll('.vf-bz-modes [data-bz-gm]').forEach(function (b) { b.classList.toggle('is-on', !!grabModes[b.getAttribute('data-bz-gm')]); });
        document.querySelectorAll('canvas[data-bz-art]').forEach(function (c) { drawArt(c); });
        document.querySelectorAll('#vf-bezel-editor canvas[data-bz-preview], #vf-bezel-editor canvas[data-bz-canvas]').forEach(function (c) { paintCanvas(c); });
    }
    // BG SETTINGS: the layers behind the bezel art. Default OFF - only the bezel art stays. Kept in localStorage, applied via <html> attributes.
    const BG_LAYERS = [
        ['back', 'HULL PLATES + FILL', 'The dark plates and the fill between the art band and the glass opening'],
        ['fx', 'FACTION FX LAYER', 'The faction glow / scanline / arc layer on the bezel'],
        ['tools', 'TOOL KEY TRAY', 'The recessed dark tray (plate + shadow) behind the bezel tool keys; the keys stay'],
        ['pilot', 'PILOT SCREENS', 'Pilot plate, resources screen and hover screen set into the bezel'],
        ['cables', 'CABLES', 'The cables running across the frame'],
        ['light', 'LIGHT FLASH LAYER', 'The normal-map light that flashes on the bezel for shots and explosions'],
        ['crest', 'PILOT CREST', 'The pilot crest badge on the frame'],
        ['edbg', 'EDITOR VIEW FILL', 'The dark fill the editor preview paints in every empty cell and in the glass opening; off = transparent']
    ];
    // The switches live in window.vfBezelVis (index.html head); the editor shares its state object.
    const VIS = window.vfBezelVis;
    const bgState = VIS ? VIS.state : { back: true, fx: false, art: true, tools: true, pilot: true, cables: true, light: true, crest: true, edbg: true, hide: [], dark: false };
    function saveBg() { if (VIS) VIS.save(); }
    function applyBg() { if (VIS) VIS.apply(); }
    applyBg();
    // art / tone changes rebuild the bezel art (also when the remote flips them)
    if (VIS) VIS.onChange(function (k) {
        if (k === 'art' || k === 'dark' || k === 'hide' || k === 'solid' || k === 'reset') { state.appliedFac = null; applySavedForCurrent(); }
        if (k !== 'show' && k !== 'stage') render();
    });
    function bodyHtml(tab) {
        const p = state.pack;
        const o = org();
        const g = G(), s = S();
        const toolLayout = window.vfBezelToolsLayout ? window.vfBezelToolsLayout.get() : { x: 79, y: 0, scale: 1 };
        let h = '';
        if (tab === 'tools') {
            const editing = !!(window.vfBezelToolsLayout && window.vfBezelToolsLayout.isEditing());
            h += '<div class="vf-bz-ed-section"><h3>TOOL BUTTON LAYOUT</h3>' +
                '<p class="vf-bz-ed-note">Position and scale are stored proportionally on the bezel frame and shared by every faction bezel.</p>' +
                '<div class="vf-bz-ed-row"><span>HORIZONTAL</span><input type="range" data-bz="toolX" min="0" max="95" step="1" value="' + toolLayout.x + '"><output>' + Math.round(toolLayout.x) + '%</output></div>' +
                '<div class="vf-bz-ed-row"><span>VERTICAL</span><input type="range" data-bz="toolY" min="0" max="15" step="0.5" value="' + toolLayout.y + '"><output>' + Math.round(toolLayout.y * 10) / 10 + '%</output></div>' +
                '<div class="vf-bz-ed-row"><span>BUTTON SIZE</span><input type="range" data-bz="toolScale" min="0.7" max="1.5" step="0.05" value="' + toolLayout.scale + '"><output>' + Math.round(toolLayout.scale * 100) + '%</output></div>' +
                '<div class="vf-bz-ed-actions"><button type="button" data-bz="toolsEdit" class="vf-bz-ed-toggle' + (editing ? ' is-on' : '') + '">' + (editing ? 'FINISH PLACING' : 'DRAG BUTTON TRAY') + '</button>' +
                '<button type="button" data-bz="toolsReset">RESET PLACEMENT</button></div>' +
                '<p class="vf-bz-ed-note">Drag each key separately. Keys snap to the tray grid; small offsets snap back into the row. The layout is shared across faction bezels.</p>' +
                '<div class="vf-bz-ed-actions"><button type="button" data-bz="toolsResetButtons">RESET ALL KEYS</button>' +
                '<select data-bz="toolResetKey" aria-label="Reset one key"><option value="">RESET ONE KEY…</option>' +
                ['res','mute','fs','wiki','fx','logout','soundtrack','hud','frameEdit','ctxMenu','layout','save','reset'].map(function (key) { return '<option value="' + key + '">' + key.toUpperCase() + '</option>'; }).join('') +
                '</select></div></div>';
        } else if (tab === 'tile' || tab === 'organic' || tab === 'flux') {
            const rl = (REGIONS.filter(function (r) { return r[0] === state.region; })[0] || ['full', 'FULL'])[1];
            h += '<div class="vf-bz-ed-region-info"><div>REGION <b>' + rl + '</b><br><span>' +
                (tab === 'tile' ? 'Right-click the preview to pick' : 'Click the preview to pick') +
                ' a corner or edge · centre = FULL · click it again to go back · Shift+click top = STRIP</span></div>' +
                (tab === 'flux' ? '<canvas class="vf-bz-ed-mini" width="150" height="150" data-bz-mini="1"></canvas>' : '') + '</div>' + (tab === 'flux' ? '' : modesHtml());
        }

        if (tab === 'contract') {
            const presetKey = state.draftSlice + '/' + state.draftGrid;
            h += '<div class="vf-bz-ed-row"><span>PRESET</span><select data-bz="resPreset">' +
                '<option value="">custom…</option>' +
                RES_PRESETS.map(function (pr) {
                    const k = pr.slice + '/' + pr.grid;
                    return '<option value="' + k + '"' + (presetKey === k ? ' selected' : '') + '>' + pr.label + '</option>';
                }).join('') + '</select></div>' +
                '<div class="vf-bz-ed-row"><span>SLICE</span><input type="number" data-bz="draftSlice" min="8" max="128" step="1" value="' + state.draftSlice + '"></div>' +
                '<div class="vf-bz-ed-row"><span>GRID</span><input type="number" data-bz="draftGrid" min="32" max="512" step="2" value="' + state.draftGrid + '"></div>' +
                '<div class="vf-bz-ed-actions">' +
                '<button type="button" data-bz="applyRes">SET RESOLUTION</button>' +
                '<button type="button" data-bz="lockRatio">GRID = 6×SLICE</button>' +
                '</div>' +
                '<div class="vf-bz-ed-row"><span>ACTIVE</span><output>' + s + ' / ' + g + '</output></div>' +
                '<div class="vf-bz-ed-row"><span>RIM_U</span><output>' + RIM_U + '</output></div>' +
                '<div class="vf-bz-ed-row"><span>N (px/art)</span><output>' + measureN() + '</output></div>' +
                '<p class="vf-bz-ed-note">SET RESOLUTION scales the tile (nearest). APPLY LIVE pushes slice + art to the bezel.</p>';
        } else if (tab === 'crop') {
            h += cropCardHtml(p);
        } else if (tab === 'frame') {
            const gripsOn = !!(window.vfFitScope && window.vfFitScope.isFrameEditOn && window.vfFitScope.isFrameEditOn());
            const vine = frameVal('vineInset', 0);
            const cutNow = frameVal('cut', 32);
            h += cropCardHtml(p) + rimRowHtml(p) + '<div class="vf-bz-ed-row"><span>GRIPS</span>' +
                '<button type="button" data-bz="toggleGrips" class="vf-bz-ed-toggle' + (gripsOn ? ' is-on' : '') + '">' +
                (gripsOn ? 'ON' : 'OFF') + '</button></div>' +
                '<div class="vf-bz-ed-row"><span>VINE INSET</span>' +
                '<input type="range" data-bz-fr="vineInset" min="0" max="8" step="1" value="' + vine + '">' +
                '<output>' + vine + '</output></div>' +
                '<div class="vf-bz-ed-row" title="Where the game cuts the art into corners and edges (also the dashed line in the GrafikRen preview)"><span>ART CUT</span>' +
                '<input type="range" data-bz-fr="cut" min="4" max="64" step="1" value="' + cutNow + '">' +
                '<output>' + cutNow + '</output></div>' +
                '<div class="vf-bz-ed-actions">' +
                '<button type="button" data-bz="resetFrame">RESET FRAME</button>' +
                '<button type="button" data-bz="toggleGrips">' + (gripsOn ? 'HIDE GRIPS' : 'SHOW GRIPS') + '</button>' +
                '</div>' +
                '<div class="vf-bz-ed-actions">' +
                '<button type="button" data-bz="organicFull">BUILD BEZEL</button>' +
                '<button type="button" data-bz-tab="organic">STYLE SETTINGS…</button>' +
                '</div>' +
                '<p class="vf-bz-ed-note">Same knobs as DevBar crosshair. Grips drag on the bezel band; sliders write live.</p>';
        } else if (tab === 'palette') {
            h += [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(function (t) { return t < 9 || p.palette[9]; }).map(function (t) {
                return '<label class="vf-bz-ed-swatch' + (state.tone === t ? ' is-on' : '') +
                    '" data-bz-tone="' + t + '" style="--sw:' + (p.palette[t] || '#000') +
                    '"><input type="color" data-bz-pal="' + t + '" value="' + (p.palette[t] || '#000000') +
                    '"><span>' + t + '</span></label>';
            }).join('') +
                '<button type="button" data-bz="resetPal">RESET PALETTE</button>';
        } else if (tab === 'tile') {
            h += '<div class="vf-bz-ed-tones">' + [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (t) {
                const c = t === 0 ? 'transparent' : (p.palette[t] || '#000');
                return '<button type="button" data-bz-tone="' + t + '" class="vf-bz-ed-tone' +
                    (state.tone === t ? ' is-on' : '') + '" style="background:' + c +
                    '" title="tone ' + t + '"></button>';
            }).join('') + '</div>' +
                '<div class="vf-bz-ed-row"><span>BRUSH</span><input type="range" data-bz="brush" min="1" max="8" value="' + state.brush + '"><output>' + state.brush + '</output></div>' +
                '<canvas class="vf-bz-ed-canvas" width="' + g + '" height="' + g +
                '" data-bz-canvas="1"></canvas>' +
                '<div class="vf-bz-ed-actions">' +
                '<button type="button" data-bz="fillRegion">FILL REGION</button>' +
                '<button type="button" data-bz="clearRegion">CLEAR REGION</button>' +
                '<button type="button" data-bz="apply">APPLY LIVE</button>' +
                '</div>' +
                '<p class="vf-bz-ed-note">' + g + '² · slice ' + s + ' · region <b>' + state.region.toUpperCase() + '</b></p>';
        } else if (tab === 'organic') {
            const st = STYLES[p.id] || STYLES.voidborn;
            h += '<p class="vf-bz-ed-note">' + st.note + '</p>' + rimRowHtml(p);
            st.defs.forEach(function (d) {
                const v = o[d[0]] == null ? d[4] : o[d[0]];
                h += '<div class="vf-bz-ed-row"><span>' + d[1] + '</span><input type="range" data-bz-org="' + d[0] +
                    '" min="' + d[2] + '" max="' + d[3] + '" value="' + v + '"><output>' + v + '</output></div>';
            });
            h += '<div class="vf-bz-ed-row"><span>SEED</span><input type="number" data-bz-org="seed" min="0" max="9999" value="' + o.seed + '"></div>' +
                '<canvas class="vf-bz-ed-canvas" width="' + g + '" height="' + g + '" data-bz-canvas="1"></canvas>' +
                '<div class="vf-bz-ed-actions">' +
                '<button type="button" data-bz="organicRegion">BUILD IN REGION</button>' +
                '<button type="button" data-bz="organicFull">BUILD FULL</button>' +
                '</div><div class="vf-bz-ed-actions">' +
                '<button type="button" data-bz="randomize">RANDOMIZE</button>' +
                '<button type="button" data-bz="rollSeed">NEW SEED</button>' +
                '<button type="button" data-bz="resetStyle">RESET STYLE</button>' +
                '<button type="button" data-bz="apply">APPLY LIVE</button>' +
                '</div>' +
                '<p class="vf-bz-ed-note">' + st.tab + ' @ ' + g + '² / slice ' + s + '</p>';
        } else if (tab === 'live') {
            const an = p.anim || (p.anim = defaultAnim(p.id));
            const stl = STYLES[p.id] || STYLES.voidborn;
            h += '<div class="vf-bz-ed-row"><span>ANIMATE</span>' +
                '<button type="button" data-bz="animToggle" class="vf-bz-ed-toggle' + (an.on ? ' is-on' : '') + '" title="Turn the animation on / off">' + (an.on ? 'ON' : 'OFF') + '</button></div>' +
                '<div class="vf-bz-ed-row"><span>FRAMES</span><input type="range" data-bz-anim="frames" min="2" max="36" step="1" value="' + an.frames + '"><output>' + an.frames + '</output></div>' +
                '<div class="vf-bz-ed-row"><span>FPS</span><input type="range" data-bz-anim="fps" min="1" max="30" step="0.5" title="Frames per second. Right = faster. The loop takes FRAMES / FPS seconds." value="' + fpsOf(an) + '"><output>' + fpsOf(an) + '</output></div>' +
                '<div class="vf-bz-ed-row"><span>MOTION SPEED</span><input type="range" data-bz-anim="step" min="0" max="1000" step="1" title="How far the movement advances per frame, in % of a full cycle. Left = very small steps, AUTO = one cycle over all frames." value="' + stepToPos(an.step || 0) + '"><output>' + stepText(an.step) + '</output></div>' +
                '<div class="vf-bz-ed-row"><span>MOTION AMOUNT</span><input type="range" data-bz-anim="amount" min="0" max="1000" step="1" title="Size of the movement. The left part of the slider is the small values." value="' + amountToPos(an.amount == null ? 70 : an.amount) + '"><output>' + (an.amount == null ? 70 : an.amount) + '</output></div>' +
                '<div class="vf-bz-ed-row"><span>FLICKER</span><input type="range" data-bz-anim="flicker" min="0" max="100" step="5" value="' + an.flicker + '"><output>' + an.flicker + '</output></div>' +
                '<p class="vf-bz-ed-note vf-bz-ed-anim-status">' + animStatusText(an, stl) + '</p>' +
                (state.host ? '' : modesHtml() + '<canvas class="vf-bz-ed-canvas" width="' + g + '" height="' + g + '" data-bz-preview="1"></canvas>' +
                    '<div class="vf-bz-ed-note" data-bz-prev-label>preview</div>') +
                '<div class="vf-bz-ed-title">WHAT MOVES</div>' +
                (migrateMoves(an), (stl.moves || []).map(function (m) {
                    const k = m[0], on = an.moves[k] === true || Number(an.moves[k]) > 0;
                    const amt = an.strength[k] == null ? 100 : an.strength[k], spd = an.speed[k] == null ? 1 : an.speed[k];
                    return '<div class="vf-bz-ed-move-group' + (on ? '' : ' is-off') + '">' +
                        '<div class="vf-bz-ed-row vf-bz-ed-move"><span>' + m[1] + '</span>' +
                        '<button type="button" data-bz="moveToggle" data-k="' + k + '" class="vf-bz-ed-toggle' + (on ? ' is-on' : '') + '" title="Turn this movement on / off">' + (on ? 'ON' : 'OFF') + '</button></div>' +
                        '<div class="vf-bz-ed-row"><span>AMOUNT</span><input type="range" data-bz-mva="' + k + '" min="0" max="1000" step="1" title="Size of this movement" value="' + mvAmtToPos(amt) + '"><output>' + amt + '%</output></div>' +
                        '<div class="vf-bz-ed-row"><span>SPEED</span><input type="range" data-bz-mvs="' + k + '" min="0" max="1000" step="1" title="Speed of this movement relative to the loop. Middle = stop, left = backwards" value="' + mvSpdToPos(spd) + '"><output>' + mvSpdText(spd) + '</output></div>' +
                        '</div>';
                }).join('')) +
                '<div class="vf-bz-ed-actions"><button type="button" data-bz="apply">APPLY LIVE</button></div>' +
                '<p class="vf-bz-ed-note">Frames are rebuilt from the ' + stl.tab + ' settings (hand-painted cells are not animated). Saved with SAVE BEZEL.</p>';
        } else if (tab === 'atlas') {
            h += atlasHtml(p.id);
        } else if (tab === 'flux') {
            h += comfyBarHtml() + '<div class="vf-bz-ed-row"><span>PART</span><select data-bz="fluxPart">' +
                [['full', 'FULL'], ['corner', 'CORNER'], ['edge', 'EDGE'], ['topstrip', 'TOPSTRIP']].map(function (o2) {
                    return '<option value="' + o2[0] + '"' + (state.fluxPart === o2[0] ? ' selected' : '') + '>' + o2[1] + '</option>';
                }).join('') + '</select></div>' +
                '<label class="vf-bz-ed-prompt">PROMPT<textarea data-bz="fluxPrompt" rows="3" placeholder="organic vine hollow frame…"></textarea></label>' +
                '<div class="vf-bz-ed-actions">' +
                '<button type="button" data-bz="fluxGen"' + (state.fluxBusy ? ' disabled' : '') + '>GENERATE</button>' +
                '<button type="button" data-bz="fluxMerge"' + (state.fluxBusy ? ' disabled' : '') + '>MERGE → REGION</button>' +
                '</div>' +
                '<p class="vf-bz-ed-note">' + (state.fluxStatus || 'Needs ComfyUI + bridge. Size = active GRID ' + g + '.') + '</p>' +
                (state.fluxPreview ? '<img class="vf-bz-ed-preview" alt="flux preview" src="' + state.fluxPreview + '">' : '');
        } else if (tab === 'bg') {
            h += '<p class="vf-bz-ed-note">What sits behind / around the bezel art. Off = only the bezel art itself is shown. Applies to every bezel.</p>';
            BG_LAYERS.forEach(function (L) {
                const on = bgState[L[0]];
                h += '<div class="vf-bz-ed-row"><span>' + L[1] + '</span><button type="button" data-bz="bgToggle" data-bz-bg="' + L[0] + '" class="vf-bz-ed-toggle' + (on ? ' is-on' : '') + '" title="' + L[2] + '">' + (on ? 'ON' : 'OFF') + '</button></div>';
            });
            h += '<div class="vf-bz-ed-row"><span>HIDE ALL DARK TONES (BEZEL BG)</span><button type="button" data-bz="darkHide" class="vf-bz-ed-toggle' + (bgState.dark ? ' is-on' : '') + '" title="Stops painting every dark tone of the art: the fill behind the lines becomes transparent">' + (bgState.dark ? 'ON' : 'OFF') + '</button></div>';
            // Hide single palette tones of the art (e.g. the dark fill behind the vines): each swatch is one tone of this bezel's palette.
            h += '<p class="vf-bz-ed-note">ART TONES: switch a colour of the art off to stop painting it (all cells of that tone become transparent).</p>';
            Object.keys((state.pack && state.pack.palette) || {}).filter(function (t) { return state.pack.palette[t]; }).forEach(function (t) {
                const hid = (bgState.hide || []).indexOf(Number(t)) >= 0;
                h += '<div class="vf-bz-ed-row"><span><i style="display:inline-block;width:14px;height:14px;vertical-align:middle;margin-right:6px;border:1px solid #fff4;background:' + state.pack.palette[t] + '"></i>TONE ' + t + ' · ' + String(state.pack.palette[t]).toUpperCase() + '</span><button type="button" data-bz="toneHide" data-bz-hidetone="' + t + '" class="vf-bz-ed-toggle' + (hid ? '' : ' is-on') + '">' + (hid ? 'OFF' : 'ON') + '</button></div>';
            });
            // the generated fill INSIDE the art (the dark tone in every empty cell of the tile range) - same switch as BG in the FRAME tab
            h += '<div class="vf-bz-ed-row"><span>ART BACKGROUND (GENERATED FILL)</span><button type="button" data-bz="genBgToggle" class="vf-bz-ed-toggle' + (p.genBg ? ' is-on' : '') + '" title="The generated fill between the art elements. Switching rebuilds the art of this faction.">' + (p.genBg ? 'ON' : 'OFF') + '</button></div>' +
                '<p class="vf-bz-ed-note">Switching ART BACKGROUND rebuilds the art of this faction. A background that is drawn by the faction style itself (plates, textures) belongs to the art and is not part of this switch.</p>';
        } else if (tab === 'export') {
            h += '<div class="vf-bz-ed-actions">' +
                '<button type="button" data-bz="saveDraft">SAVE DRAFT</button>' +
                '<button type="button" data-bz="dlSvg">DOWNLOAD SVG</button>' +
                '<button type="button" data-bz="exportJson">EXPORT JSON</button>' +
                '<label class="vf-bz-ed-file">IMPORT JSON<input type="file" accept="application/json,.json" data-bz="importFile" hidden></label>' +
                '<button type="button" data-bz="apply">APPLY LIVE</button>' +
                '<button type="button" data-bz="clearApply">CLEAR OVERRIDE</button>' +
                '</div>' +
                '<p class="vf-bz-ed-note">SVG ' + g + '² · slice ' + s + ' · drafts in localStorage.</p>';
        }
        return h;
    }

    function footHtml() {
        const p = state.pack;
        const hh = H();
        return '<div class="vf-bz-ed-foot"><span class="vf-bz-ed-foot-tools">' +
            '<button type="button" data-bz="undo" title="Undo"' + (hh.u.length ? '' : ' disabled') + '>↶</button>' +
            '<button type="button" data-bz="redo" title="Redo"' + (hh.r.length ? '' : ' disabled') + '>↷</button>' +
            '<button type="button" data-bz="compare" title="Show the original faction bezel"' + (state.compare ? ' class="is-on"' : '') + '>ORIGINAL</button></span>' +
            '<span class="vf-bz-ed-foot-msg">' +
            (state.saveMsg || (loadSaved()[p.id] ? '● ' + p.id.toUpperCase() + ' bezel saved' : 'not saved yet')) +
            '</span><button type="button" class="vf-bz-ed-save" data-bz="saveBezel">SAVE BEZEL</button></div>';
    }

    // Where the editor currently lives: the GrafikRen cards (one per tab) or its own window.
    function roots() {
        if (state.host) return Array.from(state.host.querySelectorAll('[data-bz-card]'));
        const pl = document.getElementById('vf-bezel-editor');
        return pl ? [pl] : [];
    }
    function qa(sel) {
        return roots().reduce(function (list, r) { return list.concat(Array.from(r.querySelectorAll(sel))); }, []);
    }
    function q(sel) { return qa(sel)[0] || null; }

    function bindEditorEvents(el) {
        el.addEventListener('click', onClick);
        el.addEventListener('scroll', function (e) {
            const t = e.target;
            if (!t || !t.classList) return;
            ['vf-bz-atlas-settings', 'vf-bz-atlas-top'].forEach(function (c) { if (t.classList.contains(c)) atlasScroll.pos['.' + c] = Math.round(t.scrollTop); });
            if (atlasScroll.id) { viewStore.scroll[atlasScroll.id] = atlasScroll.pos; saveView(); }
        }, true);
        el.addEventListener('toggle', function (e) {
            const id = e.target.getAttribute && e.target.getAttribute('data-bz-setbox');
            if (id && state.pack) atlasOpen[state.pack.id + ':' + id] = e.target.open;
        }, true);
        el.addEventListener('input', onInput);
        el.addEventListener('change', onInput);
        el.addEventListener('pointermove', onPaintMove);
        el.addEventListener('pointerout', function (e) {
            const c = e.target.closest && e.target.closest('[data-bz-canvas],[data-bz-mini]');
            if (c && !(e.relatedTarget && c.contains(e.relatedTarget))) clearHover(c);
        });
        el.addEventListener('contextmenu', function (e) {
            if (e.target.closest && e.target.closest('[data-bz-canvas],[data-bz-mini]')) e.preventDefault();
        });
    }

    // The bezel as it is in the editor (list thumbs + preview of GrafikRen). null = none edited yet.
    // What the GrafikRen preview shows: the whole bezel, one corner, one edge tile or the element atlas.
    const VIEWS = [['bezel', 'BEZEL'], ['corner', 'CORNER'], ['edge', 'EDGE'], ['atlas', 'ATLAS']];
    let artView = 'bezel';
    // How current and new are compared (needs a rendered, not yet inserted element).
    const MODES = [['side', 'SIDE BY SIDE'], ['slider', 'COMPARE SLIDER'], ['new', 'ONLY NEW']];
    let dragSlice = 0, dragKind = 'cut';
    let showScreen = true;
    try { showScreen = localStorage.getItem('vf-bezel-screen-v1') !== '0'; } catch (e) { /* default */ }
    let cmpMode = 'side';
    try { cmpMode = localStorage.getItem('vf-bezel-compare-v1') || 'side'; } catch (e) { /* default */ }
    let stagedCells = null;
    let stagedFrames = [];
    let cmpCut = 50;
    function applyCompare() {
        const pair = state.host && state.host.querySelector('.ag-preview-pair');
        if (!pair) return;
        const mode = stagedCells ? cmpMode : 'side';
        pair.setAttribute('data-bz-mode', mode);
        let box = state.host.querySelector('.vf-bz-compare');
        if (mode !== 'slider') { if (box) box.remove(); return; }
        if (!box) {
            box = document.createElement('div');
            box.className = 'vf-bz-compare';
            box.innerHTML = '<div class="vf-bz-compare-stage"><canvas></canvas><canvas class="is-new"></canvas><i></i></div>' +
                '<div class="vf-bz-compare-bar"><span>CURRENT</span><input type="range" min="0" max="100" aria-label="Compare current and new"><span>NEW</span></div>';
            box.querySelector('input').addEventListener('input', function (e) {
                cmpCut = Number(e.target.value);
                box.style.setProperty('--bz-cut', cmpCut + '%');
            });
            pair.parentNode.insertBefore(box, pair.nextSibling);
        }
        box.style.setProperty('--bz-cut', cmpCut + '%');
        box.querySelector('input').value = cmpCut;
        const cv = box.querySelectorAll('canvas');
        cv[0].setAttribute('data-bz-art', state.pack.id);
        cv[1].setAttribute('data-bz-art', state.pack.id);
        cv[1]._bzCells = stagedCells;
        drawArt(cv[0]);
        drawArt(cv[1]);
    }
    // The marks (lines + grabbers) live on their OWN canvas over the art canvas, drawn in screen resolution: grabbers and line widths do not
    // depend on the grid resolution; only the positions snap to whole cells (the pixels of the bezel).
    function marksOverlay(canvas, p, sd, g, handles, z) {
        let ov = canvas._bzMk;
        const W = canvas.offsetWidth, H = canvas.offsetHeight;
        if (!W || !H || !canvas.parentNode) { if (ov) ov.style.display = 'none'; return; }
        if (!ov || !ov.isConnected) {
            ov = canvas._bzMk = document.createElement('canvas');
            ov.className = 'vf-bz-marks';
            ov._owner = canvas;
            ov.style.cssText = 'position:absolute;pointer-events:none;image-rendering:auto;z-index:2;transform-origin:50% 50%';
            canvas.parentNode.insertBefore(ov, canvas.nextSibling);
        }
        const dpr = Math.min(2, window.devicePixelRatio || 1), zz = Math.max(1, Math.min(8, z || 1));
        const bw = Math.min(4096, Math.round(W * dpr * zz)), bh = Math.min(4096, Math.round(H * dpr * zz));
        if (ov.width !== bw || ov.height !== bh) { ov.width = bw; ov.height = bh; }
        ov.style.display = '';
        ov.style.left = canvas.offsetLeft + 'px'; ov.style.top = canvas.offsetTop + 'px';
        ov.style.width = W + 'px'; ov.style.height = H + 'px';
        ov.style.transform = canvas.style.transform || '';
        // containers (grid / flex with padding) can give the overlay another origin than the canvas: measure and correct
        const ra = ov.getBoundingClientRect(), rc = canvas.getBoundingClientRect(), sc = rc.width / (W * (parseFloat((/scale\(([^)]+)\)/.exec(canvas.style.transform) || [])[1]) || 1)) || 1;
        if (Math.abs(rc.x - ra.x) > 0.5 || Math.abs(rc.y - ra.y) > 0.5) {
            ov.style.left = (canvas.offsetLeft + (rc.x - ra.x) / sc) + 'px'; ov.style.top = (canvas.offsetTop + (rc.y - ra.y) / sc) + 'px';
        }
        ov._sig = canvas.offsetLeft + '|' + canvas.offsetTop + '|' + W + '|' + H + '|' + canvas.style.transform;
        const ctx = ov.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, bw, bh);
        ctx.setTransform(bw / g, 0, 0, bh / g, 0, 0);
        const kz = Math.max(0.05, W * (z || 1) / g);      // displayed px per cell
        ctx.save();
        ctx.strokeStyle = '#05060a';
        drawSliceMarks(ctx, p, sd, g, [0, 0], Math.max(0.3, 1.5 / kz), kz, handles);
        ctx.restore();
    }
    // The overlays follow their canvas: when the layout moves / resizes it (cards, columns, scroll container) or removes it, they are
    // placed again or dropped - never left behind at an old position.
    function syncMarks() {
        document.querySelectorAll('canvas.vf-bz-marks').forEach(function (ov) {
            const cv = ov._owner;
            if (!cv || !cv.isConnected || cv.parentNode !== ov.parentNode) { ov.remove(); if (cv && cv._bzMk === ov) cv._bzMk = null; return; }
            if (!cv.offsetWidth) { ov.style.display = 'none'; return; }
            const sig = cv.offsetLeft + '|' + cv.offsetTop + '|' + cv.offsetWidth + '|' + cv.offsetHeight + '|' + cv.style.transform;
            if (ov._sig === sig && ov.style.display !== 'none') return;
            if (cv.hasAttribute('data-bz-canvas') || cv.hasAttribute('data-bz-preview')) paintCanvas(cv); else drawArt(cv);
        });
    }
    function hideMarks(canvas) { if (canvas._bzMk) canvas._bzMk.style.display = 'none'; }
    // Slice marks shared by the side preview, the live views and the editor's preview canvas: corners (orange), wall tile range
    // (purple), tile start (green) and - with `handles` - the diamond grabbers.
    function drawSliceMarks(ctx, p, sd, g, r, lw, kz, handles) {
        const hoverDia = function () {
            if (!hoverMark || hoverMark.c !== ctx.canvas._owner) return;
            const dq = Math.max(1.2, 8 / kz);
            ctx.save();
            ctx.setLineDash([]);
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#05060a';
            ctx.lineWidth = Math.max(0.3, 1.5 / kz);
            ctx.beginPath();
            ctx.moveTo(hoverMark.x - r[0], hoverMark.y - r[1] - dq); ctx.lineTo(hoverMark.x - r[0] + dq, hoverMark.y - r[1]); ctx.lineTo(hoverMark.x - r[0], hoverMark.y - r[1] + dq); ctx.lineTo(hoverMark.x - r[0] - dq, hoverMark.y - r[1]); ctx.closePath();
            ctx.fill(); ctx.stroke();
            ctx.restore();
        };
        // CORNERS (orange) and the WALL TILE range (purple) along every wall; only the modes that are switched on
        const wl = wallsOf(p);
        const gm = grabModes;
        ctx.setLineDash([lw * 2, lw * 2]);
        ctx.lineWidth = lw;
        ctx.strokeStyle = '#ff9a3c';
        if (gm.cut) [[0, 0, sd.cH, sd.cT], [g - sd.cH, 0, sd.cH, sd.cT], [0, g - sd.cB, sd.cH, sd.cB], [g - sd.cH, g - sd.cB, sd.cH, sd.cB]].forEach(function (c) {
            ctx.strokeRect(c[0] - r[0] + lw / 2, c[1] - r[1] + lw / 2, c[2] - lw, c[3] - lw);
        });
        ctx.strokeStyle = '#b48cff';
        const wx0 = sd.cH + wl.a, wx1 = g - sd.cH - wl.b, wy0 = sd.cT + wl.a, wy1 = g - sd.cB - wl.b;
        if (gm.wall) [wx0, wx1].forEach(function (x) { ctx.beginPath(); ctx.moveTo(x - r[0], 0 - r[1]); ctx.lineTo(x - r[0], sd.cT - r[1]); ctx.moveTo(x - r[0], g - sd.cB - r[1]); ctx.lineTo(x - r[0], g - r[1]); ctx.stroke(); });
        if (gm.wall) [wy0, wy1].forEach(function (y) { ctx.beginPath(); ctx.moveTo(0 - r[0], y - r[1]); ctx.lineTo(sd.cH - r[0], y - r[1]); ctx.moveTo(g - sd.cH - r[0], y - r[1]); ctx.lineTo(g - r[0], y - r[1]); ctx.stroke(); });
        // TILE START (green): where the generated art begins; the yellow line (cut) is where it ends / is sliced
        const pd = padOf(p);
        ctx.strokeStyle = '#6aff9a';
        ctx.lineWidth = lw;
        ctx.setLineDash([lw * 3, lw * 2]);
        if (gm.pad) ctx.strokeRect(pd - r[0] + lw / 2, pd - r[1] + lw / 2, g - 2 * pd - lw, g - 2 * pd - lw);
        // INNER edge of the rendering (pink): where the band ends towards the glass
        if (gm.inner) {
            ctx.strokeStyle = '#ff6ad5';
            ctx.setLineDash([lw * 2, lw * 3]);
            ctx.strokeRect(sd.iH - r[0] + lw / 2, sd.iT - r[1] + lw / 2, g - 2 * sd.iH - lw, g - sd.iT - sd.iB - lw);
        }
        if (handles) {
            // grab handles: yellow = cut, pink = inner crop (side midpoints)
            const hs = Math.max(0.8, 5 / kz);
            ctx.setLineDash([]);
            ctx.strokeStyle = '#05060a';
            ctx.lineWidth = Math.max(0.3, 1 / kz);
            [[sd.cH, sd.cT, sd.cB, '#ffd84a', 1, 0.5, 'cut'], [padOf(p), padOf(p), padOf(p), '#6aff9a', 0.8, 0.25, 'pad'], [sd.iH, sd.iT, sd.iB, '#ff6ad5', 0.9, 0.75, 'inner']].forEach(function (L) {
                if (!gm[L[6]]) return;
                ctx.fillStyle = L[3];
                const q = hs * L[4];
                const fq = L[5];
                [[g * fq, L[1]], [g * fq, g - L[2]], [L[0], g * fq], [g - L[0], g * fq]].forEach(function (h) {
                    // diamonds: the preview grabbers differ from the square ones on the bezel in the game
                    const dq = q * 1.35;
                    ctx.beginPath();
                    ctx.moveTo(h[0], h[1] - dq); ctx.lineTo(h[0] + dq, h[1]); ctx.lineTo(h[0], h[1] + dq); ctx.lineTo(h[0] - dq, h[1]); ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                });
            });
            // CUT corner grabbers (orange): the inner corner of every orange corner box; dragging it sets the corner width AND height
            if (gm.cut) {
                ctx.fillStyle = '#ff9a3c';
                [[sd.cH, sd.cT], [g - sd.cH, sd.cT], [sd.cH, g - sd.cB], [g - sd.cH, g - sd.cB]].forEach(function (h) {
                    const dq = hs * 1.35;
                    ctx.beginPath();
                    ctx.moveTo(h[0], h[1] - dq); ctx.lineTo(h[0] + dq, h[1]); ctx.lineTo(h[0], h[1] + dq); ctx.lineTo(h[0] - dq, h[1]); ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                });
            }
            // wall tile handles (purple diamonds on the top wall): START and END of the repeating piece
            ctx.fillStyle = '#b48cff';
            if (gm.wall) {
            const dia = function (x, y) {
                const dq = hs * 1.1;
                ctx.beginPath();
                ctx.moveTo(x, y - dq); ctx.lineTo(x + dq, y); ctx.lineTo(x, y + dq); ctx.lineTo(x - dq, y); ctx.closePath();
                ctx.fill();
                ctx.stroke();
            };
            [wx0, wx1].forEach(function (x) { dia(x, sd.cT * 0.5); dia(x, g - sd.cB * 0.5); });
            [wy0, wy1].forEach(function (y) { dia(sd.cH * 0.5, y); dia(g - sd.cH * 0.5, y); });
            }
        }
        hoverDia();
    }
    function drawArt(canvas, frame) {
        const id = canvas.getAttribute('data-bz-art');
        const p = state.pack && state.pack.id === id ? state.pack : (loadDrafts()[id] ? loadPack(id) : null);
        if (!p) return false;
        const view = canvas.closest('#agCurrent, #agGenerated, .vf-bz-compare') ? artView : 'bezel';
        const ctx = canvas.getContext('2d');
        if (view === 'atlas') {
            const a = loadAtlas()[id];
            const n = (ATLAS_ELEMENTS[id] || []).length || 1;
            canvas.width = ATLAS_CELL * n;
            canvas.height = ATLAS_CELL;
            if (a && a.png) imageOf(a.png).then(function (im) { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(im, 0, 0); });
            return true;
        }
        const g = p.grid;
        const live = !!canvas.closest('#agCurrent, #agGenerated, .vf-bz-compare, .vf-bz-side-stage');
        const sd = sidesOf(p);
        const s = sd.cH;
        const r = view === 'corner' ? [0, 0, s, sd.cT] : view === 'edge' ? [s, 0, g - 2 * s, sd.cT] : [0, 0, g, g];
        if (canvas.width !== r[2] || canvas.height !== r[3]) { canvas.width = r[2]; canvas.height = r[3]; }
        ctx.clearRect(0, 0, r[2], r[3]);
        const inSide = !!canvas.closest('.vf-bz-side-stage');
        const cells = canvas._bzCells || (frame instanceof Uint8Array && frame.length === g * g ? frame : p.cells);      // a frame of another grid size is ignored
        for (let y = r[1]; y < r[1] + r[3]; y++) {
            for (let x = r[0]; x < r[0] + r[2]; x++) {
                if (!inSide && x >= sd.cH && x < g - sd.cH && y >= sd.cT && y < g - sd.cB) continue;      // glass opening (the preview column shows every cell, like the editor canvas)
                const sourceX = x >= g - s ? g - 1 - x : x;
                const t = cells[y * g + sourceX];
                const col = t && p.palette[t];
                if (!col) continue;
                ctx.fillStyle = col;
                ctx.fillRect(x - r[0], y - r[1], 1, 1);
            }
        }
        // Where the screen (glass) starts: everything inside the line is the game picture.
        if (showScreen && canvas.closest('#agCurrent, #agGenerated, .vf-bz-compare, .vf-bz-side-stage')) {
            const sideCv = !!canvas.closest('.vf-bz-side-stage');
            // in the sidebar lines + handles keep their screen size, however far it is zoomed
            const kz = sideCv ? Math.max(0.05, (parseFloat(canvas.style.width) || canvas.clientWidth || g) / g * sidePz.s) : 1;
            const lw = sideCv ? Math.max(0.4, 1.5 / kz) : Math.max(1, Math.round(g / 150));
            ctx.save();
            ctx.fillStyle = 'rgba(79, 179, 255, 0.16)';
            ctx.fillRect(sd.cH - r[0], sd.cT - r[1], g - 2 * sd.cH, g - sd.cT - sd.cB);
            ctx.strokeStyle = '#4fe0ff';
            ctx.lineWidth = lw;
            ctx.setLineDash([lw * 4, lw * 3]);
            ctx.strokeRect(sd.cH - r[0] - lw / 2, sd.cT - r[1] - lw / 2, g - 2 * sd.cH + lw, g - sd.cT - sd.cB + lw);
            ctx.restore();
        }
        // lines + grabbers: always (SCREEN only shows / hides the glass area), only the modes that are switched on
        if (canvas.closest('#agCurrent, #agGenerated, .vf-bz-compare, .vf-bz-side-stage') && view === 'bezel') {
            marksOverlay(canvas, p, sd, g, !!canvas.closest('.vf-bz-side-stage, #agCurrent'), canvas.closest('.vf-bz-side-stage') ? sidePz.s : 1);
            if (canvas.closest('.vf-bz-side-stage')) updateOutRect(sideEl());
        } else hideMarks(canvas);
        if (view === 'bezel' && canvas.closest('.vf-bz-side-stage') && state.tab === 'atlas') focusElement(ctx, id, g);
        return true;
    }
    // Pan + zoom the preview to the selected element; clicking it again goes on to the next one of that type.
    const focusIdx = {};
    function panToElement(next) {
        const fac = state.pack && state.pack.id, id = fac && atlasSelId(fac), l = id && stampLog[fac + ':' + id];
        const el = sideNode, cv = el && el.querySelector('canvas');
        if (!l || !l.length || !cv) return;
        const k = fac + ':' + id;
        const sorted = l.slice().sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; });
        focusIdx[k] = next ? ((focusIdx[k] || 0) + 1) % sorted.length : 0;
        const q = sorted[focusIdx[k]], g = state.pack.grid;
        const u = (parseFloat(cv.style.width) || cv.clientWidth) / g;
        sidePz.s = Math.max(sidePz.s, 3);
        sidePz.x = -(q[0] - g / 2) * u * sidePz.s;
        sidePz.y = -(q[1] - g / 2) * u * sidePz.s;
        applySidePz(el);
    }
    // FOCUS: the element selected in the atlas stays bright and framed, the rest of the preview is dimmed.
    function focusElement(ctx, fac, g) {
        const l = stampLog[fac + ':' + atlasSelId(fac)];
        if (!l || !l.length) return;
        const pad = Math.max(2, g / 80);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, g, g);
        l.forEach(function (q) { const h = q[2] / 2 + pad; ctx.rect(q[0] - h, q[1] - h, h * 2, h * 2); });
        ctx.fillStyle = 'rgba(2, 3, 8, 0.82)';
        ctx.fill('evenodd');
        ctx.strokeStyle = '#ffb347';
        ctx.lineWidth = Math.max(0.35, g / 900);
        l.forEach(function (q) { const h = q[2] / 2 + pad; ctx.strokeRect(q[0] - h, q[1] - h, h * 2, h * 2); });
        ctx.restore();
    }
    // Wheel zoom + drag on the NEW side, like the CURRENT side; double-click resets.
    const newPz = { s: 1, x: 0, y: 0 };
    function applyNewPz(box) {
        const c = box.querySelector('canvas.vf-bz-staged');
        if (!c) return;
        const lx = box.clientWidth * newPz.s / 2, ly = box.clientHeight * newPz.s / 2;
        newPz.x = Math.max(-lx, Math.min(lx, newPz.x));
        newPz.y = Math.max(-ly, Math.min(ly, newPz.y));
        c.style.transform = 'translate(' + Math.round(newPz.x) + 'px,' + Math.round(newPz.y) + 'px) scale(' + newPz.s + ')';
    }
    function bindNewPanZoom() {
        const box = state.host && state.host.querySelector('#agGenerated');
        if (!box || box._bzPz) return;
        box._bzPz = true;
        box.style.overflow = 'hidden';
        box.style.touchAction = 'none';
        box.addEventListener('wheel', function (e) {
            if (!box.querySelector('canvas.vf-bz-staged')) return;
            e.preventDefault();
            const r = box.getBoundingClientRect();
            const mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
            const next = Math.max(0.5, Math.min(16, newPz.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
            const f = next / newPz.s;
            newPz.x = mx - (mx - newPz.x) * f;
            newPz.y = my - (my - newPz.y) * f;
            newPz.s = next;
            applyNewPz(box);
        }, { passive: false });
        box.addEventListener('pointerdown', function (e) {
            if (!box.querySelector('canvas.vf-bz-staged') || (e.button !== 0 && e.button !== 2)) return;
            e.preventDefault();
            const x0 = e.clientX - newPz.x, y0 = e.clientY - newPz.y;
            const mv = function (ev) { newPz.x = ev.clientX - x0; newPz.y = ev.clientY - y0; applyNewPz(box); };
            const up = function () { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
            window.addEventListener('pointermove', mv);
            window.addEventListener('pointerup', up);
        });
        box.addEventListener('contextmenu', function (e) { if (box.querySelector('canvas.vf-bz-staged')) e.preventDefault(); });
        box.addEventListener('dblclick', function () { newPz.s = 1; newPz.x = newPz.y = 0; applyNewPz(box); });
    }

    // NEW side of the preview: the bezel with the rendered, not yet inserted elements. Nothing is changed by it.
    function showStaged() {
        bindNewPanZoom();
        const box = state.host && state.host.querySelector('#agGenerated');
        if (!box || !state.pack) return;
        const fac = state.pack.id;
        const ids = (ATLAS_ELEMENTS[fac] || []).map(function (e) { return e[0]; }).filter(function (id) { return atlasStaged[fac + ':' + id]; });
        const old = box.querySelector('canvas.vf-bz-staged');
        if (!ids.length) { if (old) old.remove(); stagedCells = null; stagedFrames = []; viewBar(); applyCompare(); return; }
        Promise.all(ids.map(function (id) { return imageOf(atlasStaged[fac + ':' + id]); })).then(function (imgs) {
            if (!state.host || !state.pack || state.pack.id !== fac) return;
            const merged = Object.assign({}, atlasPix[fac]);
            imgs.forEach(function (im, i) {
                const c = document.createElement('canvas');
                c.width = c.height = ATLAS_CELL;
                c.getContext('2d').drawImage(im, 0, 0, ATLAS_CELL, ATLAS_CELL);
                merged[ids[i]] = cropSprite(c, 0, fac === 'voidborn');
            });
            const keep = atlasPix[fac];
            const cells = new Uint8Array(state.pack.grid * state.pack.grid);
            atlasPix[fac] = merged;
            const an = state.pack.anim;
            const st = STYLES[fac] || STYLES.voidborn;
            stagedFrames = [];
            try {
                generateOrganic(cells, org(), 'full');
                // the same frames buildAnim makes, with the new elements
                if (an && an.on) {
                    const n = Math.max(2, Math.min(36, Math.round(an.frames) || 6));
                    for (let k = 0; k < n; k++) {
                        curAnim = { ph: framePhase(k, n, an.step, an.ease), str: an.strength, spd: an.speed, mv: an.moves, amt: ((an.amount == null ? 70 : an.amount) / 100) * 1.5 };
                        const f = new Uint8Array(cells.length);
                        st.gen(f, org(), 'full');
                        stagedFrames.push(f);
                    }
                }
            } finally { atlasPix[fac] = keep; curAnim = { ph: 0, mv: {}, amt: 0.7 }; }
            const c = document.createElement('canvas');
            c.className = 'vf-bz-staged';
            c.setAttribute('data-bz-art', fac);
            c.title = 'With the new elements — INSERT applies them';
            c._bzCells = cells;
            box.innerHTML = '';
            box.appendChild(c);
            drawArt(c);
            applyNewPz(box);
            stagedCells = cells;
            viewBar();
            applyCompare();
        }).catch(function (err) { console.warn('bezel preview', err); });
    }
    // Drag the dashed line in the preview: it sets where the game cuts the art (corner / edge); the art itself is not redrawn.
    function lineHit(e) {
        if (!state.pack) return null;      // the grabbers do not depend on the SCREEN button
        let c = null;
        if (state.host) {
            if (artView !== 'bezel') return null;
            c = state.host.querySelector('#agCurrent .ag-big canvas[data-bz-art]');
        } else {
            const sd = sideEl();
            const cands = [].slice.call(document.querySelectorAll('#vf-bezel-editor canvas[data-bz-preview], #vf-bezel-editor canvas[data-bz-canvas]')).concat([sd && !sd.hidden ? sd.querySelector('canvas[data-bz-art]') : null]);
            c = cands.find(function (cc) {
                if (!cc) return false;
                const q = cc.getBoundingClientRect();
                return q.width >= 20 && e.clientX >= q.left - 8 && e.clientX <= q.right + 8 && e.clientY >= q.top - 8 && e.clientY <= q.bottom + 8;
            }) || null;
        }
        if (!c) return null;
        const r = c.getBoundingClientRect();
        if (r.width < 20) return null;
        if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return null;
        const g = state.pack.grid, sd = sidesOf(state.pack);
        const x = (e.clientX - r.left) / r.width * g, y = (e.clientY - r.top) / r.height * g;
        // Only the grabbers (diamonds) can be dragged, never the lines: a hit is a distance to a diamond centre.
        const tol = Math.max(2.5, 11 / r.width * g);
        const near = function (hx, hy) { return Math.hypot(x - hx, y - hy); };
        // wall tile grabbers (purple): START / END diamonds on the walls
        const wl = wallsOf(state.pack);
        let wh = null;
        if (grabModes.wall) [['wallA', 0], ['wallB', 1]].forEach(function (q) {
            const ax = q[1] ? g - sd.cH - wl.b : sd.cH + wl.a, ay = q[1] ? g - sd.cB - wl.b : sd.cT + wl.a;
            [[ax, sd.cT * 0.5, 'x'], [ax, g - sd.cB * 0.5, 'x'], [sd.cH * 0.5, ay, 'y'], [g - sd.cH * 0.5, ay, 'y']].forEach(function (h) {
                const d = near(h[0], h[1]);
                if (d < tol && (!wh || d < wh.d)) wh = { d: d, k: q[0], axis: h[2], vertical: h[2] === 'x', hx: h[0], hy: h[1] };
            });
        });
        if (wh) return { c: c, r: r, g: g, vertical: wh.vertical, kind: wh.k, axis: wh.axis, side: 'h', dir: 'l', score: 0, pos: wh.vertical ? wh.hx : wh.hy, px: wh.hx, py: wh.hy };
        // CUT corner grabbers (orange): inner corner of each corner box
        if (grabModes.cut) {
            let ch = null;
            [['tl', sd.cH, sd.cT], ['tr', g - sd.cH, sd.cT], ['bl', sd.cH, g - sd.cB], ['br', g - sd.cH, g - sd.cB]].forEach(function (q) {
                const d = near(q[1], q[2]);
                if (d < tol * 1.3 && (!ch || d < ch.d)) ch = { d: d, id: q[0], cx: q[1], cy: q[2] };
            });
            if (ch) return { c: c, r: r, g: g, vertical: true, kind: 'cutCorner', corner: ch.id, side: 'h', dir: 'l', score: 0, pos: ch.cx, px: ch.cx, py: ch.cy };
        }
        // cut (yellow) and start (green) grabbers at the side midpoints / quarter points
        let best = null;
        [['cut', sd.cH, sd.cT, sd.cB, 0.5], ['pad', padOf(state.pack), padOf(state.pack), padOf(state.pack), 0.25], ['inner', sd.iH, sd.iT, sd.iB, 0.75]].forEach(function (L) {
            if (!grabModes[L[0]]) return;
            const H = L[1], T = L[2], B = L[3], fq = L[4];
            [['h', true, H, [H, g * fq]], ['h', true, g - H, [g - H, g * fq]], ['t', false, T, [g * fq, T]], ['b', false, g - B, [g * fq, g - B]]].forEach(function (ed, k) {
                const d = near(ed[3][0], ed[3][1]);
                if (d >= tol) return;
                if (!best || d < best.score) best = { c: c, r: r, g: g, vertical: ed[1], kind: L[0], side: ed[0], dir: k === 1 ? 'r' : 'l', score: d, pos: ed[2], px: ed[3][0], py: ed[3][1] };
            });
        });
        return best;
    }
    function sliceAt(e, hit) {
        const x = (e.clientX - hit.r.left) / hit.r.width * hit.g, y = (e.clientY - hit.r.top) / hit.r.height * hit.g;
        const d = Math.round(hit.side === 'h' ? Math.min(x, hit.g - x) : hit.side === 't' ? y : hit.g - y);
        const sd = sidesOf(state.pack);
        const lim = (hit.g / 2 - 1) | 0;
        if (hit.kind === 'cut') return clampCut(state.pack, d);
        if (hit.kind === 'pad') return Math.max(-80, Math.min(sd.cH - 8, d));      // negative = out of the image: it grows when released
        if (hit.kind === 'wallA' || hit.kind === 'wallB') {
            const room = Math.max(0, hit.g - 2 * Math.max(sd.cH, sd.cT, sd.cB) - 8);
            if (hit.axis === 'y') {
                const yy = (e.clientY - hit.r.top) / hit.r.height * hit.g;
                return Math.max(0, Math.min(room, Math.round(hit.kind === 'wallA' ? yy - sd.cT : hit.g - sd.cB - yy)));
            }
            const xx = (e.clientX - hit.r.left) / hit.r.width * hit.g;
            return Math.max(0, Math.min(room, Math.round(hit.kind === 'wallA' ? xx - sd.cH : hit.g - sd.cH - xx)));
        }
        // band start / end: free like the screen handles (start may go negative = beyond the screen edge)
        const raw = hit.side === 'h' ? (e.clientX - hit.r.left) / hit.r.width * hit.g : hit.side === 't' ? (e.clientY - hit.r.top) / hit.r.height * hit.g : hit.g - (e.clientY - hit.r.top) / hit.r.height * hit.g;
        const ix = hit.side === 'h' ? 0 : hit.side === 't' ? 1 : 2;
        const v = Math.round(hit.side === 'h' && hit.dir === 'r' ? hit.g - (e.clientX - hit.r.left) / hit.r.width * hit.g : raw);
        return hit.kind === 'inner' ? Math.max(1, Math.min(lim, Math.max(v, [sd.oH, sd.oT, sd.oB][ix] + 1))) : Math.max(-lim, Math.min([sd.iH, sd.iT, sd.iB][ix] - 1, v));
    }
    // Writes one dragged value into the pack (top / bottom may differ from the horizontal value).
    function setSide(p, kind, side, v) {
        const sd = sidesOf(p);
        if (kind === 'wallA') {
            p.wallA = v;
        } else if (kind === 'wallB') {
            p.wallB = v;
        } else if (kind === 'pad') {
            p.pad = v;
        } else if (kind === 'cut') {
            if (side === 'h') p.cut = v;
            else if (side === 't') p.cutT = v === sd.cH ? 0 : v;
            else p.cutB = v === sd.cH ? 0 : v;
        } else if (kind === 'outer') {
            p[side === 'h' ? 'outer' : side === 't' ? 'outT' : 'outB'] = v;
        } else {
            const base = side === 'h' ? sd.cH : side === 't' ? sd.cT : sd.cB;
            p[side === 'h' ? 'inner' : side === 't' ? 'innT' : 'innB'] = v === base ? 0 : v;
        }
    }
    let lineBound = false;
    let hoverMark = null;      // the grabber under the pointer: shown big, on the line, at the pointer
    function bindLineDrag() {
        if (lineBound) return;
        lineBound = true;
        window.addEventListener('pointermove', function (e) {
            if (dragSlice) return;
            const box = (state.host && state.host.querySelector('#agCurrent .ag-big')) || (sideEl() && sideEl().querySelector('.vf-bz-side-stage'));
            if (!box) return;
            const hit = lineHit(e);
            const prev = hoverMark;
            hoverMark = hit ? { c: hit.c, x: hit.vertical ? hit.pos : hit.px, y: hit.vertical ? hit.py : hit.pos } : null;
            if ((prev && prev.c) !== (hoverMark && hoverMark.c) || (hoverMark && (!prev || prev.x !== hoverMark.x || prev.y !== hoverMark.y))) {
                [prev && prev.c, hoverMark && hoverMark.c].forEach(function (c) { if (c && c.isConnected) { if (c.hasAttribute('data-bz-canvas') || c.hasAttribute('data-bz-preview')) paintCanvas(c); else drawArt(c); } });
            }
            box.style.cursor = hit ? (hit.kind === 'cutCorner' ? 'move' : hit.vertical ? 'col-resize' : 'row-resize') : '';
        }, true);
        window.addEventListener('pointerdown', function (e) {
            const hit = e.button === 0 && lineHit(e);
            if (!hit) return;
            e.preventDefault();
            e.stopPropagation();      // not the pan of the preview
            pushHist();
            const redraw = function () { document.querySelectorAll('#agCurrent canvas[data-bz-art], .vf-bz-side-stage canvas[data-bz-art]').forEach(function (c) { drawArt(c); }); document.querySelectorAll('#vf-bezel-editor canvas[data-bz-preview], #vf-bezel-editor canvas[data-bz-canvas]').forEach(function (c) { paintCanvas(c); }); };
            // live: the pack, the preview and the bezel itself follow every move
            const apply = function (ev) {
                let v;
                if (hit.kind === 'cutCorner') {
                    // both sides of the corner box at once: width from the left / right, height from the top / bottom
                    const gx = (ev.clientX - hit.r.left) / hit.r.width * hit.g, gy = (ev.clientY - hit.r.top) / hit.r.height * hit.g;
                    const right = hit.corner.charAt(1) === 'r', bottom = hit.corner.charAt(0) === 'b';
                    setSide(state.pack, 'cut', 'h', clampCut(state.pack, Math.round(right ? hit.g - gx : gx)));
                    v = clampCut(state.pack, Math.round(bottom ? hit.g - gy : gy));
                    setSide(state.pack, 'cut', bottom ? 'b' : 't', v);
                } else {
                    v = sliceAt(ev, hit);
                    setSide(state.pack, hit.kind, hit.side, v);
                }
                dragSlice = v || 1;
                const bz = document.getElementById('vf-bezel');
                if (bz) applySliceVars(bz, state.pack);
                redraw();
                if (hit.kind === 'wallA' || hit.kind === 'wallB') syncCropInputs();
                else if (hit.kind === 'cut' || hit.kind === 'cutCorner' || hit.kind === 'pad') syncCropInputs();      // the art itself is generated when the handle is released
                else { syncCropInputs(); syncCropOverlay(); clearTimeout(state.cropT); state.cropT = setTimeout(function () { saveDraft(state.pack); setSaved(factionOf(), true); }, 200); }
            };
            apply(e);
            const mv = function (ev) { apply(ev); };
            const up = function () {
                window.removeEventListener('pointermove', mv, true);
                window.removeEventListener('pointerup', up, true);
                dragSlice = 0;
                if (hit.kind === 'wallA' || hit.kind === 'wallB') {
                    state.cropOnly = false;
                    applyLive();      // the image is composed from the corners and the chosen part of the walls
                } else if (hit.kind === 'pad' && (Number(state.pack.pad) || 0) < 0) {
                    growMargin(-state.pack.pad);      // the green line was pulled out of the image: the image gets more room
                } else if (hit.kind === 'cut' || hit.kind === 'cutCorner' || hit.kind === 'pad') {
                    // the bezel image is generated INTO the new range
                    state.cropOnly = false;
                    generateOrganic(state.pack.cells, state.pack.organic || defaultOrganic(state.pack.id), 'full');
                    applyLive();
                } else { saveDraft(state.pack); setSaved(factionOf(), true); }
                render();
            };
            window.addEventListener('pointermove', mv, true);
            window.addEventListener('pointerup', up, true);
        }, true);
    }

    function viewBar() {
        bindLineDrag();
        const pair = state.host && state.host.querySelector('.ag-preview-pair');
        if (!pair) return;
        let bar = state.host.querySelector('.vf-bz-views');
        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'vf-bz-views';
            bar.addEventListener('click', function (e) {
                const gb = e.target.closest('[data-bz-gm]');
                if (gb) { const k = gb.getAttribute('data-bz-gm'); grabModes[k] = !grabModes[k]; try { localStorage.setItem('vf-bezel-grab-v1', JSON.stringify(grabModes)); } catch (err) { /* not kept */ } repaintMarks(); return; }
                if (e.target.closest('[data-bz-screen]')) {
                    showScreen = !showScreen;
                    try { localStorage.setItem('vf-bezel-screen-v1', showScreen ? '1' : '0'); } catch (err) { /* not kept */ }
                    viewBar();
                    document.querySelectorAll('canvas[data-bz-art]').forEach(function (c) { drawArt(c); });
                    return;
                }
                const m = e.target.closest('[data-bz-mode-btn]');
                if (m) { cmpMode = m.getAttribute('data-bz-mode-btn'); try { localStorage.setItem('vf-bezel-compare-v1', cmpMode); } catch (err) { /* not kept */ } viewBar(); applyCompare(); return; }
                const b = e.target.closest('[data-bz-view]');
                if (!b) return;
                artView = b.getAttribute('data-bz-view');
                viewBar();
                document.querySelectorAll('canvas[data-bz-art]').forEach(function (c) { drawArt(c); });
            });
            pair.parentNode.insertBefore(bar, pair);
        }
        bar.innerHTML = VIEWS.map(function (v) {
            return '<button type="button" data-bz-view="' + v[0] + '"' + (v[0] === artView ? ' class="is-on"' : '') + '>' + v[1] + '</button>';
        }).join('') + '<button type="button" data-bz-screen="1" title="Mark where the screen starts"' + (showScreen ? ' class="is-on"' : '') + '>SCREEN</button>' +
            '<span class="vf-bz-views-gap"></span>' + MODES.map(function (m) {
            return '<button type="button" data-bz-mode-btn="' + m[0] + '"' + (m[0] === cmpMode ? ' class="is-on"' : '') +
                (stagedCells ? '' : ' title="Used as soon as an element is rendered"') + '>' + m[1] + '</button>';
        }).join('') + modesHtml();
    }
    function artCanvas(id, px) {
        const c = document.createElement('canvas');
        c.setAttribute('data-bz-art', id);
        c.style.cssText = 'width:' + px + 'px;height:' + px + 'px;object-fit:contain;image-rendering:pixelated;background:#3a4256';
        if (!drawArt(c)) return null;
        refreshArtSoon();      // again once it is on the page: the preview may show a crop
        return c;
    }
    let artTimer = 0;
    function refreshArtSoon() {
        clearTimeout(artTimer);
        artTimer = setTimeout(function () {
            if (state.pack) document.querySelectorAll('canvas[data-bz-art="' + state.pack.id + '"]').forEach(function (c) { drawArt(c); });
        }, 150);
    }

    function paintViews() {
        refreshArtSoon();
        qa('[data-bz-canvas],[data-bz-preview]').forEach(function (c) { paintCanvas(c); });
        qa('[data-bz-mini]').forEach(function (c) { paintMini(c); });
    }

    function renderCards() {
        state.hover = null;
        saveUi();
        if (!state.pack) { state.pack = loadPack(factionOf()); syncDraftRes(); }
        roots().forEach(function (el) {
            const tab = el.getAttribute('data-bz-card');
            el.innerHTML = '<div class="vf-bz-ed-body">' + bodyHtml(tab) + '</div>' + (tab === 'export' ? footHtml() : '');
            el.querySelectorAll('.vf-bz-ed-body').forEach(function (b) { b.classList.toggle('has-canvas', !!b.querySelector(':scope > .vf-bz-ed-canvas')); });
        });
        paintViews();
        viewBar();
        showStaged();
    }

    // Remember where the user was in each section: the scroll position of the editor's scroller, per tab (kept across reloads).
    const SCROLL_KEY = 'vf-bezel-scroll-v1';
    let scrollMem = {};
    try { scrollMem = JSON.parse(localStorage.getItem(SCROLL_KEY) || '{}') || {}; } catch (e) { scrollMem = {}; }
    let scrollTimer = 0;
    document.addEventListener('scroll', function (e) {
        const t = e.target;
        if (!(t instanceof Element) || !t.closest('.vf-bezel-editor, #vf-bezel-editor') || !t.className || typeof t.className !== 'string') return;
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(function () {
            scrollMem[state.tab] = [t.className.trim().split(/\s+/)[0], Math.round(t.scrollTop)];
            try { localStorage.setItem(SCROLL_KEY, JSON.stringify(scrollMem)); } catch (err) { /* not kept */ }
        }, 200);
    }, true);
    let scrollRestoredFor = '';
    function restoreScrollOnce() {
        if (scrollRestoredFor === state.tab) return;
        const m = scrollMem[state.tab];
        if (!m) { scrollRestoredFor = state.tab; return; }
        const el = document.querySelector('.' + m[0]);
        if (!el) return;       // not built yet: try again on the next render
        el.scrollTop = m[1];
        scrollRestoredFor = state.tab;
    }
    function render() {
        // A re-render rebuilds the cards: keep every scroll position of the editor (a button press must not jump back to the top).
        const root = state.host || document.getElementById('vf-bezel-editor') || document;
        const keep = [];
        root.querySelectorAll('*').forEach(function (el) { if (el.scrollTop > 0 || el.scrollLeft > 0) keep.push([el, el.scrollTop, el.scrollLeft, el.className, el.id]); });
        render0(); enhanceRows();
        const restore = function () {
            keep.forEach(function (k) {
                let el = k[0].isConnected ? k[0] : null;
                if (!el && k[4]) el = document.getElementById(k[4]);
                if (!el && k[3] && typeof k[3] === 'string') { const sel = '.' + k[3].trim().split(/\s+/).join('.'); try { el = (state.host || document).querySelector(sel); } catch (e) { el = null; } }
                if (el) { el.scrollTop = k[1]; el.scrollLeft = k[2]; }
            });
        };
        restore();
        requestAnimationFrame(restore);
        restoreScrollOnce();
        requestAnimationFrame(restoreScrollOnce);
    }
    function render0() {
        if (state.host) { renderCards(); syncSide(); return; }
        const plate = ensurePlate();
        if (!state.open) { plate.hidden = true; syncSide(); return; }
        plate.hidden = false;
        state.hover = null;
        plate.classList.toggle('is-max', !!state.max);
        // The body is the scaled game stage. Keep the editor outside it in
        // both window sizes, so it remains a viewport window above screen FX.
        const host = document.documentElement;
        if (plate.parentElement !== host) host.appendChild(plate);
        if (state.max) plate.style.maxHeight = '';
        if (state.max) applyMaxRect(plate); else clearMaxRect(plate);
        saveUi();
        if (!state.pack) {
            state.pack = loadPack(factionOf());
            syncDraftRes();
        }
        const p = state.pack;
        const o = org();
        const g = G(), s = S();
        const tabs = [
            ['contract', 'CONTRACT'],
            ['frame', 'FRAME'],
            ['tools', 'BUTTONS'],
            ['palette', 'PALETTE'],
            ['tile', 'TILE'],
            ['organic', (STYLES[p.id] || STYLES.voidborn).tab],
            ['live', 'ANIMATE'],
            ['bg', 'BG SETTINGS'],
            ['atlas', 'ATLAS'],
            ['flux', 'FLUX'],
            ['export', 'EXPORT']
        ];
        let h = '<div class="vf-bz-ed-top"><div class="vf-bz-ed-head" title="Drag to move · double-click to reset">' +
            '<strong>BEZEL EDITOR</strong>' +
            '<span class="vf-bz-ed-head-btns">' +
            '<button type="button" data-bz="toggleGrips" class="vf-bz-head-toggle ' + ((window.vfFitScope && window.vfFitScope.isFrameEditOn && window.vfFitScope.isFrameEditOn()) ? 'is-on' : '') + '" title="Draggable band handles on the bezel in the game (BAND START / END)">⌗ BEZEL GRIPS</button>' +
            '<button type="button" data-bz="layoutToggle" class="vf-bz-head-toggle ' + (colsNow() ? 'is-on' : '') + '" title="Layout: cards in columns / one compact column (manual)">' + (colsNow() ? '▥ COLUMNS' : '▤ COMPACT') + '</button>' +
            '<button type="button" data-bz="sideToggle" class="vf-bz-head-toggle ' + (sideOn ? 'is-on' : '') + '" title="Show / hide the animated preview column">◫ PREVIEW</button>' +
            '<button type="button" data-bz="maxToggle" title="' + (state.max ? 'Restore window (Esc)' : 'Maximize to full screen') + '">' + (state.max ? '❐' : '⛶') + '</button>' +
            '<button type="button" data-bz="close" title="Close">✕</button></span></div>';
        h += '<div class="vf-bz-ed-tabs vf-bz-ed-factabs">' + FACTIONS.map(function (f) {
            return '<button type="button" data-bz-fac="' + f + '" title="' + f.toUpperCase() + '" style="--fc:' + TOKENS[f].accent + '"' + (p.id === f ? ' class="is-on"' : '') + '>' + emblemHtml(f) + '</button>';
        }).join('') + '</div>';
        h += '<div class="vf-bz-ed-tabs">' + tabs.map(function (t) {
            return '<button type="button" data-bz-tab="' + t[0] + '"' +
                (state.tab === t[0] ? ' class="is-on"' : '') + '>' + t[1] + '</button>';
        }).join('') + '</div></div><div class="vf-bz-ed-body">';

        h += bodyHtml(state.tab);
        h += '</div>';
        h += footHtml();
        plate.innerHTML = h;
        plate.querySelectorAll('.vf-bz-ed-body').forEach(function (b) { b.classList.toggle('has-canvas', !!b.querySelector(':scope > .vf-bz-ed-canvas')); });
        toColumns(plate);
        paintViews();
        syncSide();
    }

    // ---- wide window: the shared card / column system of the other editors (see the soundtrack editor) ----
    let cardHost = null;

    function bindColumnsPan(plate) {
        const area = plate.querySelector('.difficulty-editor-controls.ste-columns');
        if (!area || area._vfPanBound) return;
        area._vfPanBound = true;
        let pan = null;
        area.addEventListener('contextmenu', function (e) {
            if (e.target.closest('img, canvas, picture, video, [style*="background-image"]')) return;
            if (typeof startScreenManager !== 'undefined' && startScreenManager.devMode) e.preventDefault();
        });
        area.addEventListener('pointerdown', function (e) {
            if (typeof startScreenManager === 'undefined' || !startScreenManager.devMode || e.button !== 2 || e.target.closest('img, canvas, picture, video, [style*="background-image"]')) return;
            e.preventDefault();
            const column = e.target.closest('.ste-col');
            pan = { column: column };
            try { area.setPointerCapture(e.pointerId); } catch (err) { /* pointer may already be released */ }
            if (area.requestPointerLock) area.requestPointerLock();
            area.classList.add('vf-bz-panning');
            if (column) column.classList.add('vf-dev-column-panning');
        });
        area.addEventListener('pointermove', function (e) {
            if (!pan) return;
            if (pan.column) {
                const dy = e.movementY || 0;
                pan.column.scrollTop -= dy;
                const dir = dy > 0 ? 'up' : dy < 0 ? 'down' : '';
                if (dir) { pan.column.dataset.panDirection = dir; pan.column.style.setProperty('--vf-pan-shift', Math.min(20, Math.abs(dy)) + 'px'); }
            }
            else area.scrollTop -= e.movementY || 0;
            area.scrollLeft -= e.movementX || 0;
        });
        const endPan = function () {
            if (pan && pan.column) {
                pan.column.classList.remove('vf-dev-column-panning');
                delete pan.column.dataset.panDirection;
                pan.column.style.removeProperty('--vf-pan-shift');
            }
            if (pan) try { if (area.hasPointerCapture(pan.pointerId)) area.releasePointerCapture(pan.pointerId); } catch (err) { /* already released */ }
            pan = null; area.classList.remove('vf-bz-panning');
            if (document.pointerLockElement === area && document.exitPointerLock) document.exitPointerLock();
        };
        area.addEventListener('pointerup', endPan);
        area.addEventListener('pointercancel', endPan);
    }

    let waiting = false;
    function waitForCards(until) {
        if (waiting) return;
        waiting = true;
        (function poll() {
            if (typeof SoundtrackEditorUI !== 'undefined') { waiting = false; if (state.open) render(); return; }
            // After 6 s show the plain layout rather than nothing.
            if (Date.now() > until) { waiting = false; const p = document.getElementById('vf-bezel-editor'); if (p) p.style.visibility = ''; return; }
            if (window.ensureVfEditors) window.ensureVfEditors(function () {});
            setTimeout(poll, 60);
        })();
    }

    /** Re-arranges the freshly rendered markup; events are delegated on the plate, so moved nodes keep working. */
    function toColumns(plate) {
        const wide = colsNow();      // manual switch in the header, not the window size
        plate.classList.toggle('is-columns', false);
        plate.style.visibility = '';
        if (!wide) return;
        if (typeof SoundtrackEditorUI === 'undefined') {
            // Restored on reload before the card system is there: stay unseen instead of showing the old layout first.
            plate.style.visibility = 'hidden';
            waitForCards(Date.now() + 6000);
            return;
        }
        if (!cardHost) {
            cardHost = { overlayId: 'vf-bezel-editor', cardsKey: 'vf-bz-cards-geom', navKey: 'vf-bz-nav-geom', optLabel: 'SETTINGS', mainLabel: 'PREVIEW' };
            ['cardState', 'saveCardState', '_makeSortable', '_applyCardOrder', '_buildNavCards', '_makeCard', '_bindSplitter', '_navTarget', '_makeStrip', '_layoutColumns']
                .forEach(function (n) { cardHost[n] = SoundtrackEditorUI.prototype[n]; });
        }
        const el = function (tag, cls, id) {
            const n = document.createElement(tag);
            if (cls) n.className = cls;
            if (id) n.id = id;
            return n;
        };
        const old = plate.querySelector('.vf-bz-ed-body');
        const tabRows = plate.querySelectorAll('.vf-bz-ed-tabs');
        const body = el('div', 'difficulty-editor-body');
        const nav = el('aside', 'difficulty-editor-nav');
        const main = el('main', 'difficulty-editor-controls');
        [['FACTION', 'bzNavFac', tabRows[0]], ['SECTIONS', 'bzNavTabs', tabRows[1]]].forEach(function (c) {
            const title = el('div', 'de-section-title');
            title.textContent = c[0];
            if (c[1] === 'bzNavTabs') title.classList.add('is-bz-tabs');
            c[2].id = c[1];
            nav.append(title, c[2]);
        });
        const sets = [], acts = [], notes = [], moves = [], views = [];
        Array.from(old.children).forEach(function (n) {
            if (n.matches('.vf-bz-ed-title, .vf-bz-crop-wrap')) { n.remove(); return; }
            if (n.matches('canvas, img, [data-bz-prev-label], .vf-bz-ed-region-info, .vf-bz-modes')) views.push(n);
            else if (n.matches('.vf-bz-ed-move')) moves.push(n);
            else if (n.matches('.vf-bz-ed-actions, [data-bz="resetPal"]')) acts.push(n);
            else if (n.matches('.vf-bz-ed-note')) notes.push(n);
            else sets.push(n);
        });
        body.append(nav, main);
        old.replaceWith(body);
        plate.classList.add('is-columns');
        cardHost._bindSplitter(body);
        cardHost._buildNavCards(nav);
        // FACTION and SECTIONS are both always needed: no list filter bar here.
        const filter = nav.querySelector(':scope > .ste-filterbar');
        if (filter) filter.remove();
        nav.querySelectorAll('.ste-filtered-out').forEach(function (c) { c.classList.remove('ste-filtered-out'); });
        nav.addEventListener('click', function (e) {
            const title = e.target.closest('.de-section-title');
            if (!title) return;
            const closed = title.classList.toggle('ste-collapsed');
            const st = cardHost.cardState();
            st.closed['nav:' + title.parentElement.dataset.card] = closed;
            cardHost.saveCardState(st);
            title.nextElementSibling.style.display = closed ? 'none' : '';
        });
        nav.querySelectorAll('.de-section-title.ste-collapsed').forEach(function (t) { t.nextElementSibling.style.display = 'none'; });
        // Without a preview the actions take the right column, so it never stays empty.
        cardHost.optionCards = views.length ? ['bz-crop', 'bz-set', 'bz-motion', 'bz-act', 'bz-info'] : ['bz-crop', 'bz-set', 'bz-motion'];
        cardHost.mainLabel = views.length ? 'PREVIEW' : 'ACTIONS';
        const st = cardHost.cardState();
        cardHost._makeCard(main, st, 'bz-view', 'PREVIEW', views);
        const cropBox = document.createElement('div');
        cropBox.innerHTML = cropCardHtml(state.pack);
        cardHost._makeCard(main, st, 'bz-crop', 'CROP · RANGE', [cropBox.firstElementChild]);
        cardHost._makeCard(main, st, 'bz-set', 'SETTINGS', sets);
        cardHost._makeCard(main, st, 'bz-motion', 'WHAT MOVES', moves);
        cardHost._makeCard(main, st, 'bz-act', 'ACTIONS', acts);
        cardHost._makeCard(main, st, 'bz-info', 'INFO', notes);
        cardHost._applyCardOrder(main, 'main');
        cardHost._layoutColumns(main);
        bindColumnsPan(plate);
    }

    function paintCanvas(canvas, cellsOverride) {
        const ctx = canvas.getContext('2d');
        const p = state.pack;
        const cells = cellsOverride || p.cells;
        const g = G(), s = S();
        const img = ctx.createImageData(g, g);
        const d = img.data;
        const r = regionRect(state.region);
        const isPrev = canvas.hasAttribute('data-bz-preview');
        const sdv = sidesOf(p);
        for (let i = 0; i < cells.length; i++) {
            const o = i * 4;
            const x = i % g, y = (i / g) | 0;
            const sourceX = isPrev && x >= g - sdv.cH ? g - 1 - x : x;
            const t = cells[y * g + sourceX];
            const dim = !inRegion(x, y, state.region);
            // the preview shows only the bezel the game draws: what lies inside the cut (the glass opening) is not part of it
            const glass = isPrev && x >= sdv.cH && x < g - sdv.cH && y >= sdv.cT && y < g - sdv.cB;
            if (!t || glass) {
                d[o] = dim ? 12 : 20; d[o + 1] = dim ? 12 : 20; d[o + 2] = dim ? 18 : 28; d[o + 3] = bgState.edbg === false ? 0 : 255;
                continue;
            }
            const hex = (p.palette[t] || '#888888').replace('#', '');
            const n = parseInt(hex, 16);
            let rr = (n >> 16) & 255, gg = (n >> 8) & 255, bb = n & 255;
            if (dim) { rr = (rr * 0.35) | 0; gg = (gg * 0.35) | 0; bb = (bb * 0.35) | 0; }
            d[o] = rr; d[o + 1] = gg; d[o + 2] = bb; d[o + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        ctx.strokeStyle = 'rgba(255,220,80,0.85)';
        ctx.lineWidth = 1;
        ctx.strokeRect(r.x0 + 0.5, r.y0 + 0.5, r.x1 - r.x0, r.y1 - r.y0);
        ctx.strokeStyle = 'rgba(255,255,255,0.2)';
        ctx.strokeRect(0.5, 0.5, s - 1, s - 1);
        ctx.strokeRect(g - s + 0.5, 0.5, s - 1, s - 1);
        ctx.strokeRect(0.5, g - s + 0.5, s - 1, s - 1);
        ctx.strokeRect(g - s + 0.5, g - s + 0.5, s - 1, s - 1);
        if (isPrev || canvas.hasAttribute('data-bz-canvas')) marksOverlay(canvas, p, sdv, g, true, 1);
        else hideMarks(canvas);
        drawRegionMarks(ctx, g, false);
    }

    // ---- region picking straight in the view ----
    function regionAt(x, y, shift) {
        const s = S(), g = G();
        const l = x < s, r = x >= g - s, t = y < s, b = y >= g - s;
        if (t && shift) return 'topstrip';
        if (t && l) return 'tl';
        if (t && r) return 'tr';
        if (b && l) return 'bl';
        if (b && r) return 'br';
        if (t) return 'top';
        if (b) return 'bottom';
        if (l) return 'left';
        if (r) return 'right';
        return 'full';
    }
    function pickRegionAt(canvas, e) {
        const xy = canvasXY(canvas, e);
        let reg = regionAt(xy.x, xy.y, e.shiftKey);
        if (reg === state.region && reg !== 'full') reg = 'full';
        state.region = reg;
        state.hover = null;
        render();
    }
    function hoverRegion(canvas, e) {
        const xy = canvasXY(canvas, e);
        const reg = regionAt(xy.x, xy.y, e.shiftKey);
        if (reg === state.hover) return;
        state.hover = reg;
        if (canvas.hasAttribute('data-bz-mini')) paintMini(canvas); else paintCanvas(canvas);
    }
    function clearHover(canvas) {
        if (!state.hover) return;
        state.hover = null;
        if (canvas.hasAttribute('data-bz-mini')) paintMini(canvas); else paintCanvas(canvas);
    }
    function drawRegionMarks(ctx, g, small) {
        const lab = function (id) { return (REGIONS.filter(function (r) { return r[0] === id; })[0] || ['', id])[1]; };
        if (state.hover && state.hover !== state.region) {
            const h = regionRect(state.hover);
            ctx.save();
            ctx.setLineDash([3, 2]);
            ctx.strokeStyle = 'rgba(255,255,255,0.95)';
            ctx.lineWidth = small ? 1.5 : 1;
            ctx.strokeRect(h.x0 + 0.5, h.y0 + 0.5, h.x1 - h.x0, h.y1 - h.y0);
            ctx.restore();
            ctx.font = (small ? 11 : 9) + 'px monospace';
            const tx = Math.max(2, Math.min(g - 46, h.x0 + 3)), ty = Math.max(11, h.y0 + 11);
            ctx.fillStyle = 'rgba(0,0,0,0.75)';
            ctx.fillRect(tx - 2, ty - 9, 44, 12);
            ctx.fillStyle = '#fff';
            ctx.fillText(lab(state.hover), tx, ty);
        }
    }
    // Small region map (FLUX tab has no big preview).
    function paintMini(canvas) {
        const ctx = canvas.getContext('2d');
        const g = G(), W = canvas.width, k = W / g;
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = '#0a0e15';
        ctx.fillRect(0, 0, g, g);
        REGIONS.forEach(function (r) {
            if (r[0] === 'full' || r[0] === 'topstrip') return;
            const q = regionRect(r[0]);
            ctx.fillStyle = r[0] === state.region ? 'rgba(255,216,74,0.5)' : 'rgba(120,140,170,0.22)';
            ctx.fillRect(q.x0, q.y0, q.x1 - q.x0 + 1, q.y1 - q.y0 + 1);
            ctx.strokeStyle = 'rgba(255,255,255,0.35)';
            ctx.lineWidth = 1 / k;
            ctx.strokeRect(q.x0 + 0.5 / k, q.y0 + 0.5 / k, q.x1 - q.x0, q.y1 - q.y0);
        });
        if (state.region === 'full') { ctx.strokeStyle = 'rgba(255,216,74,0.95)'; ctx.lineWidth = 2 / k; ctx.strokeRect(1 / k, 1 / k, g - 2 / k, g - 2 / k); }
        if (state.region === 'topstrip') { ctx.fillStyle = 'rgba(255,216,74,0.5)'; ctx.fillRect(0, 0, g, S()); }
        drawRegionMarks(ctx, g, true);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    function canvasXY(canvas, e) {
        const g = G();
        const r = canvas.getBoundingClientRect();
        const x = Math.floor((e.clientX - r.left) / r.width * g);
        const y = Math.floor((e.clientY - r.top) / r.height * g);
        return {
            x: Math.max(0, Math.min(g - 1, x)),
            y: Math.max(0, Math.min(g - 1, y))
        };
    }

    function paintAt(canvas, e) {
        const { x, y } = canvasXY(canvas, e);
        const g = G();
        const br = state.brush | 0;
        for (let dy = -br; dy <= br; dy++) {
            for (let dx = -br; dx <= br; dx++) {
                if (dx * dx + dy * dy > br * br) continue;
                const xx = x + dx, yy = y + dy;
                if (xx < 0 || yy < 0 || xx >= g || yy >= g) continue;
                if (!inRegion(xx, yy, state.region)) continue;
                state.pack.cells[yy * g + xx] = state.tone & 15;
            }
        }
        paintCanvas(canvas);
        liveSoon();
    }

    // Throttled live apply (painting / dragging a colour): never more than ~8 per second.
    // Numeric crop settings (also in the preview column): OUTER = where the art starts (the bezel reaches out of the
    // screen), CUT = where the game cuts it, INNER = where it ends towards the screen. L+R are one value, top / bottom apart.
    function cropRowsHtml(p, sliders) {
        const d = sidesOf(p);
        const rows = [
            ['outer', 'BAND START', '#6aff9a', 'ON SCREEN: where the tile graphics start (negative = beyond the screen edge)', [d.oH, d.oT, d.oB]],
            ['cut', 'ART CUT', '#ffd84a', 'IN THE PREVIEW: where the art is cut into corners and edges', [d.cH, d.cT, d.cB]],
            ['inner', 'BAND END', '#ff6ad5', 'ON SCREEN: where the tile graphics end towards the glass', [d.iH, d.iT, d.iB]]
        ];
        const max = Math.max(8, Math.floor(p.grid / 2) - 1);
        if (sliders) {
            // card: one line per value  (label · slider · number), grouped under OUTER / CUT / INNER
            const names = { h: 'LEFT + RIGHT', t: 'TOP', b: 'BOTTOM' };
            return '<div class="vf-bz-crop is-list">' + rows.map(function (r) {
                return '<div class="vf-bz-crop-group" style="--cc:' + r[2] + '"><div class="vf-bz-crop-title"><b>' + r[1] + '</b><span>' + r[3] + '</span></div>' +
                    ['h', 't', 'b'].map(function (sd, i) {
                        const key = r[0] + ':' + sd;
                        return '<div class="vf-bz-crop-line"><label>' + names[sd] + '</label>' +
                            '<input type="range" min="' + (r[0] === 'outer' ? -max : 0) + '" max="' + max + '" step="1" data-bz-crop="' + key + '" value="' + r[4][i] + '">' +
                            '<input type="number" min="' + (r[0] === 'outer' ? -max : 0) + '" max="' + max + '" step="1" data-bz-crop="' + key + '" value="' + r[4][i] + '"></div>';
                    }).join('') + '</div>';
            }).join('') + '</div>';
        }
        return '<div class="vf-bz-crop"><div class="vf-bz-crop-row vf-bz-crop-head"><span>CROP · RANGE</span><span>L + R</span><span>TOP</span><span>BOTTOM</span></div>' +
            rows.map(function (r) {
                return '<div class="vf-bz-crop-row" title="' + r[3] + '"><b style="color:' + r[2] + '">' + r[1] + '</b>' +
                    ['h', 't', 'b'].map(function (sd, i) {
                        return '<span class="vf-bz-crop-cell"><input type="number" min="' + (r[0] === 'outer' ? -max : 0) + '" max="' + max + '" step="1" data-bz-crop="' + r[0] + ':' + sd + '" value="' + r[4][i] + '" title="Drag left / right to change it like a slider"></span>';
                    }).join('') + '</div>';
            }).join('') + '</div>';
    }
    // Card: the toggles + all crop values with sliders and input fields.
    function cropCardHtml(p) {
        return '<div class="vf-bz-crop-wrap"><div class="vf-bz-ed-row vf-bz-crop-toggles">' +
            (state.host ? '' : '<button type="button" data-bz="sideToggle" class="vf-bz-ed-toggle' + (sideOn ? ' is-on' : '') + '" title="Animated preview column next to the editor">PREVIEW ' + (sideOn ? 'ON' : 'OFF') + '</button>') +
            '<button type="button" data-bz="toggleGrips" class="vf-bz-ed-toggle' + ((window.vfFitScope && window.vfFitScope.isFrameEditOn && window.vfFitScope.isFrameEditOn()) ? ' is-on' : '') + '" title="Draggable handles directly on the bezel">BEZEL GRIPS</button>' +
            '<button type="button" data-bz="resetCrop" class="vf-bz-ed-toggle" title="Back to defaults: band start 0, art cut = band, band end = cut">RESET CROP</button>' +
            '<button type="button" data-bz="linesToggle" class="vf-bz-ed-toggle' + (showScreen ? ' is-on' : '') + '" title="Show the crop lines / handles in the preview">LINES ' + (showScreen ? 'ON' : 'OFF') + '</button></div>' +
            cropRowsHtml(p, true) +
            '<div class="vf-bz-crop-group" style="--cc:#4fe0ff"><div class="vf-bz-crop-title"><b>TILE START</b><span>Where the generated art begins (from the outer edge). It is generated between START and the yellow cut line.</span></div>' +
            '<div class="vf-bz-crop-line"><label>CELLS</label><input type="range" min="0" max="' + Math.max(4, cutOf(p) - 8) + '" step="1" data-bz-pad="1" value="' + padOf(p) + '"><input type="number" min="0" max="' + Math.max(4, cutOf(p) - 8) + '" step="1" data-bz-pad="1" value="' + padOf(p) + '"></div>' +
            '<div class="vf-bz-crop-line"><label>BG</label><button type="button" data-bz="genBgToggle" class="vf-bz-ed-toggle' + (p.genBg ? ' is-on' : '') + '" title="Also generate the background of the range (fills the gaps)">' + (p.genBg ? 'GENERATE BG: ON' : 'GENERATE BG: OFF') + '</button></div></div>' +
            (function () {
                const k = linkOf(p);
                return '<div class="vf-bz-crop-group" style="--cc:#ff9a3c"><div class="vf-bz-crop-title"><b>CONNECT TO OUTSIDE</b><span>OFF: the art keeps a gap to the outer edge. ON: the ticked sides run up to the edge and connect.</span></div>' +
                    '<div class="vf-bz-crop-line"><label>LINK</label><button type="button" data-bz="linkToggle" class="vf-bz-ed-toggle' + (k.on ? ' is-on' : '') + '">' + (k.on ? 'CONNECT: ON' : 'CONNECT: OFF') + '</button></div>' +
                    (k.on ? '<div class="vf-bz-crop-line"><label>SIDES</label>' + [['t', 'TOP'], ['r', 'RIGHT'], ['b', 'BOTTOM'], ['l', 'LEFT']].map(function (q) {
                        return '<button type="button" data-bz="linkSide" data-bz-ls="' + q[0] + '" class="vf-bz-ed-toggle' + (k[q[0]] ? ' is-on' : '') + '">' + q[1] + '</button>';
                    }).join('') + '</div>' : '') + '</div>';
            })() +
            '<div class="vf-bz-crop-group" style="--cc:#b48cff"><div class="vf-bz-crop-title"><b>WALL TILE</b><span>Which part of every wall (between the corners) is the repeating piece. Corners are the orange boxes.</span></div>' +
            ['wallA:START', 'wallB:END'].map(function (q) {
                const k = q.split(':')[0], lb = q.split(':')[1], mx = Math.max(4, p.grid - 2 * cutOf(p) - 8), v = wallsOf(p)[k === 'wallA' ? 'a' : 'b'];
                return '<div class="vf-bz-crop-line"><label>' + lb + '</label><input type="range" min="0" max="' + mx + '" step="1" data-bz-wall="' + k + '" value="' + v + '"><input type="number" min="0" max="' + mx + '" step="1" data-bz-wall="' + k + '" value="' + v + '"></div>';
            }).join('') + '</div>' +
            '<p class="vf-bz-ed-note">Two separate settings: YELLOW art cut is set in the PREVIEW (where the art is cut). GREEN / PINK are set on the bezel on screen (BEZEL GRIPS): from where to where the tile graphics run. L + R share one value, top and bottom are separate.</p></div>';
    }
    function syncCropInputs() {
        if (!state.pack) return;
        const d = sidesOf(state.pack);
        const v = { outer: [d.oH, d.oT, d.oB], cut: [d.cH, d.cT, d.cB], inner: [d.iH, d.iT, d.iB] };
        document.querySelectorAll('[data-bz-crop]').forEach(function (i) {
            if (i === document.activeElement) return;
            const a = i.getAttribute('data-bz-crop').split(':');
            i.value = v[a[0]][['h', 't', 'b'].indexOf(a[1])];
        });
    }
    function liveSoon() {
        if (state.liveT) return;
        state.liveT = setTimeout(function () { state.liveT = 0; applyLive(); }, 120);
    }

    function onPaintDown(e) {
        const mini = e.target.closest && e.target.closest('[data-bz-mini]');
        if (mini) { pickRegionAt(mini, e); e.preventDefault(); return; }
        const canvas = e.target.closest && e.target.closest('[data-bz-canvas]');
        if (!canvas) return;
        // TILE paints with the left button and picks a region with the right one; the other tabs just pick.
        const card = canvas.closest('[data-bz-card]');
        if ((card ? card.getAttribute('data-bz-card') : state.tab) !== 'tile' || e.button === 2) { pickRegionAt(canvas, e); e.preventDefault(); return; }
        if (e.button != null && e.button !== 0) return;
        state.painting = true;
        pushHist();
        canvas.setPointerCapture(e.pointerId);
        paintAt(canvas, e);
        e.preventDefault();
    }

    function onPaintMove(e) {
        const hc = e.target.closest && e.target.closest('[data-bz-canvas],[data-bz-mini]');
        if (!state.painting) {
            if (hc) hoverRegion(hc, e);
            return;
        }
        const canvas = e.target.closest && e.target.closest('[data-bz-canvas]');
        if (!canvas) return;
        paintAt(canvas, e);
    }

    // FRAME COLORS (remote → DISPLAY → FACTIONS): HULL / LIT / DARK recolour the applied art. Every palette colour is placed on the
    // dark → hull → lit ramp by its brightness, so the art keeps its shading. Without custom colours the palette stays as drawn.
    function frameStyleOf(id) {
        const vfs = window.vfFitScope && window.vfFitScope.vfs;
        const st = vfs && vfs.frameStyles && vfs.frameStyles[id];
        return st && (st.hull || st.lit || st.dark) ? st : null;
    }
    function tintSig(id) { const st = frameStyleOf(id); return mainColor(id) + (st ? [st.hull, st.lit, st.dark].join('|') : '') + (bgState.art === false ? '|nobg' : '') + ((bgState.hide && bgState.hide.length) ? '|hide' + bgState.hide.join(',') : '') + (bgState.dark ? '|dark' : ''); }
    // FACTION PRIMARY: every tone takes on the faction's main colour at its own brightness, the glow tones fully.
    // Only the near-black outlines stay.
    function mainColor(id) {
        const pm = typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionMainColor ? planetConfigManager.getFactionMainColor(id) : null;
        const fs = typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle ? factionShipStyles.getFactionStyle(id) : null;
        const c = pm || (fs && fs.accent) || '';
        return /^#[0-9a-f]{6}$/i.test(c) ? c : '';
    }
    const PRIMARY_MIX = 0.65;
    function withPrimary(id, pal) {
        const main = mainColor(id);
        if (!main || !pal) return pal;
        const rgb = function (h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
        const lum = function (c) { return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; };
        const m = rgb(main), lm = Math.min(0.9, Math.max(0.1, lum(m)));
        const out = Object.assign({}, pal);
        Object.keys(pal).forEach(function (t) {
            if (!/^#[0-9a-f]{6}$/i.test(pal[t] || '')) return;
            const c = rgb(pal[t]), l = lum(c);
            if (l < 0.07) return;
            const at = m.map(function (v) { return l < lm ? v * l / lm : v + (255 - v) * (l - lm) / (1 - lm); });
            const k = (t === '6' || t === '7') ? 1 : PRIMARY_MIX;
            out[t] = '#' + c.map(function (v, i) { return ('0' + Math.max(0, Math.min(255, Math.round(v + (at[i] - v) * k))).toString(16)).slice(-2); }).join('');
        });
        return out;
    }
    // ART BG OFF: the tone the art uses as its background (first of 4 / 2 / 1) is not painted, so only the drawn elements stay.
    function artPalette(p) {
        const pal = p && withPrimary(p.id, artPalette0(p));
        if (!pal) return pal;
        const hide = (bgState.hide || []).slice();
        if (bgState.dark) {
            // every tone darker than ~20% luminance (the fill / shadow tones behind the drawn lines)
            Object.keys(pal).forEach(function (t) {
                const m = /^#([0-9a-f]{6})$/i.exec(pal[t] || '');
                if (!m) return;
                const n = parseInt(m[1], 16);
                if ((0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.2) hide.push(t);
            });
        }
        if (bgState.art === false) { const bgTone = [4, 2, 1].find(function (t) { return pal[t]; }); if (bgTone) hide.push(bgTone); }
        if (!hide.length) return pal;
        const out = Object.assign({}, pal);
        hide.forEach(function (t) { delete out[t]; });
        return out;
    }
    function artPalette0(p) {
        const st = p && frameStyleOf(p.id);
        if (!st || !p.palette) return p.palette;
        const rgb = function (h) { const n = parseInt(String(h).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
        const lum = function (c) { return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; };
        const tones = Object.keys(p.palette).filter(function (k) { return /^#[0-9a-f]{6}$/i.test(p.palette[k] || ''); });
        if (!tones.length) return p.palette;
        const L = tones.map(function (k) { return lum(rgb(p.palette[k])); });
        const lo = Math.min.apply(null, L), hi = Math.max.apply(null, L), span = Math.max(0.001, hi - lo);
        const at = function (t) { return rgb(p.palette[tones[L.indexOf(t === 0 ? lo : hi)]]); };
        const dark = /^#[0-9a-f]{6}$/i.test(st.dark || '') ? rgb(st.dark) : at(0);
        const lit = /^#[0-9a-f]{6}$/i.test(st.lit || '') ? rgb(st.lit) : at(1);
        const hull = /^#[0-9a-f]{6}$/i.test(st.hull || '') ? rgb(st.hull) : dark.map(function (v, i) { return Math.round((v + lit[i]) / 2); });
        const mix = function (a2, b2, t) { return a2.map(function (v, i) { return Math.round(v + (b2[i] - v) * t); }); };
        const hex = function (c) { return '#' + c.map(function (v) { return ('0' + Math.max(0, Math.min(255, v)).toString(16)).slice(-2); }).join(''); };
        const out = Object.assign({}, p.palette);
        tones.forEach(function (k, i) {
            const t = (L[i] - lo) / span;
            out[k] = hex(t < 0.5 ? mix(dark, hull, t * 2) : mix(hull, lit, (t - 0.5) * 2));
        });
        return out;
    }
    function blobOf(cells, p) {
        const c = fittedArt(cells, p);
        return URL.createObjectURL(new Blob([gridToSvg(c.cells, artPalette(p), c.w, c.h)], { type: 'image/svg+xml' }));
    }
    // Frames are PNGs, not SVGs: a raster image is decoded once and then only swapped. An SVG border-image is
    // re-rasterised whenever it comes into use, which showed up as black / half-drawn frames between the steps.
    function pngOf(cells, p) {
        const raw = cells;
        const c = fittedArt(cells, p);
        const n = c.w, rows = c.h;
        cells = c.cells;
        const cv = document.createElement('canvas');
        cv.width = n;
        cv.height = rows;
        const ctx = cv.getContext('2d');
        const pal = artPalette(p);
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < n; ) {
                const t = cells[y * n + x];
                const col = t && pal[t];
                if (!col) { x++; continue; }
                let w = 1;
                while (x + w < n && cells[y * n + x + w] === t) w++;
                ctx.fillStyle = col;
                ctx.fillRect(x, y, w, 1);
                x += w;
            }
        }
        return new Promise(function (res) {
            cv.toBlob(function (b) { res(b ? URL.createObjectURL(b) : blobOf(raw, p)); }, 'image/png');
        });
    }
    function loadImg(url) {
        return new Promise(function (res) {
            const im = new Image();
            im.onload = im.onerror = function () { res(im); };
            im.src = url;
            if (im.decode) im.decode().then(function () { res(im); }, function () { res(im); });
        });
    }
    function revokeAnim() {
        window.vfBezelAnim = null;
        state.animImgs = null;
        state.animFrames = null;
        state.animLayoutKey = null;
        if (state.animDrv) { clearInterval(state.animDrv); state.animDrv = 0; }
        // Revoke late: the compositor may still paint one of these frames after the style is gone (flash).
        const dead = state.animUrls || [];
        setTimeout(function () { dead.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } }); }, 1500);
        state.animUrls = [];
        const el = document.getElementById('vf-bz-anim-style');
        if (el) el.remove();
    }
    function animStatusText(an, stl) {
        const n = (stl.moves || []).filter(function (m) { return an.moves[m[0]]; }).length;
        if (!an.on) return '';
        if (!n) return 'No movement selected: only the flicker runs. Tick something below.';
        return 'RUNNING · ' + n + ' movement' + (n > 1 ? 's' : '') + ' · ' + an.frames + ' frames · ' + fpsOf(an) + ' fps · loop ' + (animMs(an) / 1000).toFixed(1) + ' s · motion ' + an.amount + '%';
    }
    // Update the toggle + status line in place (no re-render, so a slider drag is not interrupted).
    function syncAnimUi() {
        if (!state.pack || !state.pack.anim) return;
        const an = state.pack.anim;
        const tg = q('[data-bz="animToggle"]');
        if (tg) { tg.classList.toggle('is-on', !!an.on); tg.textContent = an.on ? 'ON' : 'OFF'; }
        const st = q('.vf-bz-ed-anim-status');
        if (st) st.textContent = animStatusText(an, STYLES[state.pack.id] || STYLES.voidborn);
    }

    function releasePending() { document.documentElement.removeAttribute('data-vf-bz-pending'); }
    function decodeUrl(url) {
        return new Promise(function (res) {
            const im = new Image();
            im.onload = im.onerror = function () { res(); };
            im.src = url;
            if (im.decode) im.decode().then(res, res);
        });
    }
    function bumpApply() { state.applyTok = (state.applyTok || 0) + 1; return state.applyTok; }

    // Some engines don't step border-image-source from @keyframes: if the computed image never changes,
    // drive the frames from a timer instead (same frames, same cycle time).
    function verifyAnim(urls, a, tok) {
        if (urls.length < 2) return;
        const per = animMs(a) / urls.length;
        setTimeout(function () {
            if (tok !== state.applyTok) return;
            const el = document.querySelector('#vf-bezel .vf-fr');
            if (!el) return;
            const seen = {};
            let n = 0;
            const iv = setInterval(function () {
                const v = getComputedStyle(el, '::after').borderImageSource;
                seen[v] = 1;
                if (++n < Math.min(12, urls.length * 2)) return;
                clearInterval(iv);
                if (tok !== state.applyTok || Object.keys(seen).length > 1) return;
                const bz = document.getElementById('vf-bezel');
                const st = document.getElementById('vf-bz-anim-style');
                if (!bz) return;
                if (st) st.textContent = '#vf-bezel.vf-bezel[data-faction] .vf-fr::after { animation: none !important; }\n';
                let k = 0;
                state.animDrv = setInterval(function () {
                    k = (k + 1) % urls.length;
                    bz.style.setProperty('--fr-art', 'url("' + urls[k] + '")');
                }, per);
            }, Math.max(60, per * 0.7));
        }, 400);
    }

    // Animation frames are built one per tick (no long task) and swapped in only once all are decoded.
    function stepText(v) { return v ? (v < 10 ? Number(v).toFixed(2) : Number(v).toFixed(1)) + '% / frame' : 'AUTO'; }
    // Fine control at the low end: the slider position p (0..1000) maps quadratically, so the first part of the slider is the small values.
    const stepFromPos = function (p) { return p <= 0 ? 0 : Math.max(0.01, Math.round(50 * Math.pow(p / 1000, 2) * 100) / 100); };
    const stepToPos = function (v) { return v ? Math.round(1000 * Math.sqrt(v / 50)) : 0; };
    const amountFromPos = function (p) { return Math.round(100 * Math.pow(p / 1000, 2) * 100) / 100; };
    const amountToPos = function (v) { return Math.round(1000 * Math.sqrt(Math.max(0, v) / 100)); };
    // Phase of frame k. Always runs in ONE direction: a chosen step is rounded to a whole number of cycles over
    // the loop, so the loop closes without a jump and never plays backwards.
    function framePhase(k, n, step, ease) {
        if (!step) return k / n;
        const c = n * step / 100;
        // slower than one cycle per loop: out and back (continuous at the wrap, no jump); otherwise whole cycles in one direction
        if (c < 1) { const t = k / n; return c * (1 - Math.abs(1 - 2 * t)); }
        return k * Math.round(c) / n;
    }

    function animLayoutKey(p) {
        const d = sidesOf(p);
        const { a, b } = wallsOf(p);
        return [p.id, p.grid, d.cH, d.cT, d.cB, d.iH, d.iT, d.iB, d.oH, d.oT, d.oB, a, b].join('|');
    }

    // Finished animation frames of the last build, per faction (IndexedDB): the next load reads them instead of
    // generating them again (~90 ms per frame). Raise FRAME_CACHE_VER when the frame generator or pngOf changes.
    const FRAME_CACHE_VER = 15;
    function frameStore(mode, run) {
        return new Promise(function (resolve) {
            try {
                const open = indexedDB.open('vf-bezel-frames', 1);
                open.onupgradeneeded = function () { open.result.createObjectStore('f'); };
                open.onerror = function () { resolve(null); };
                open.onsuccess = function () {
                    const db = open.result;
                    const req = run(db.transaction('f', mode).objectStore('f'));
                    req.onsuccess = function () { db.close(); resolve(req.result || null); };
                    req.onerror = function () { db.close(); resolve(null); };
                };
            } catch (e) { resolve(null); }         // no storage: frames are generated as before
        });
    }
    /** Everything a frame depends on, as one short hash. */
    function frameKey(p, N) {
        const s = JSON.stringify([FRAME_CACHE_VER, N, p, artPalette(p), bgState]);
        let h = 2166136261;
        for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
        return s.length + ':' + (h >>> 0);
    }

    function buildAnim(p, tok, cropOnly) {
        const a = p.anim;
        const st = STYLES[p.id] || STYLES.voidborn;
        const anyMove = !!a && (st.moves || []).some(function (m) { return a.moves && a.moves[m[0]]; });
        if (!a || !a.on || (!anyMove && !(a.flicker > 0))) { revokeAnim(); return; }
        const N = anyMove ? Math.max(2, Math.min(36, Math.round(a.frames) || 6)) : 4;
        const urls = [];
        const layoutKey = animLayoutKey(p);
        let cellFrames = [];
        // The crop (outer / cut / inner) is applied when the PNGs are made, so a crop-only change keeps the generated
        // frames (the expensive part: ~90 ms per frame) and only re-encodes them.
        const rawKey = JSON.stringify([p.id, p.grid, p.slice, p.anim, p.organic, N]);
        function abort() { urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } }); }
        const cacheKey = anyMove ? frameKey(p, N) : '';
        function finish(cached) {
            const srcs = anyMove ? cellFrames : [p.cells];
            const source = cached
                ? Promise.resolve(cached.map(function (b) { return URL.createObjectURL(b); }))
                : Promise.all(srcs.map(function (c) { return pngOf(c, p); }));
            source.then(function (made) {
                if (anyMove && !cached) {
                    Promise.all(made.map(function (u) { return fetch(u).then(function (r) { return r.blob(); }); })).then(function (blobs) {
                        frameStore('readwrite', function (st2) { return st2.put({ key: cacheKey, cells: srcs, blobs: blobs }, p.id); });
                    }).catch(function () { /* not kept */ });
                }
                made.forEach(function (u) { urls.push(u); });
                return Promise.all(made.map(loadImg)).then(function (imgs) { return imgs; });
            }).then(function (imgs) {
                if (tok !== state.applyTok) { abort(); return; }
                revokeAnim();
                state.animImgs = imgs;      // keeps the decoded frames alive while they play
                const list = anyMove ? urls : [urls[0]];
                state.animUrls = list;
                state.animFrames = { id: p.id, grid: p.grid, cells: anyMove ? cellFrames : [p.cells] };
                state.animLayoutKey = layoutKey;
                // Flicker animates brightness, but must keep the currently active
                // relief/solid filter chain. CSS variables update when those
                // controls change without regenerating every animation frame.
                let css = '@keyframes vf-bz-custom {\n';
                for (let k = 0; k < N; k++) {
                    const br = 1 + (a.flicker / 100) * 0.22 * ((vh(k, 7, 3) / 100) - 0.35);
                    const u = anyMove ? urls[k] : urls[0];
                    css += (k / N * 100).toFixed(3) + '% { border-image-source: url("' + u + '");' + (a.flicker > 0 ? ' filter: var(--vf-bz-base-filter, ) brightness(' + br.toFixed(3) + ');' : '') + ' }\n';
                }
                css += '100% { border-image-source: url("' + urls[0] + '");' + (a.flicker > 0 ? ' filter: var(--vf-bz-base-filter, ) brightness(1);' : '') + ' }\n}\n' +
                    '#vf-bezel.vf-bezel[data-faction] .vf-fr::after { animation: vf-bz-custom ' + animMs(a) + 'ms steps(1, end) infinite !important; }\n';
                const el = document.createElement('style');
                el.id = 'vf-bz-anim-style';
                el.textContent = css;
                document.head.appendChild(el);
                window.vfBezelAnim = anyMove ? { urls: list.slice(), ms: animMs(a) } : null;      // the light system follows these frames
                verifyAnim(list, a, tok);
            });
        }
        if (!anyMove) { finish(); return; }
        function generate() {
        if (cropOnly && state.animRaw && state.animRaw.key === rawKey) { cellFrames = state.animRaw.frames; finish(); return; }
        let k = 0;
        (function step() {
            if (tok !== state.applyTok) { abort(); return; }
            const prev = state.pack;
            state.pack = p;
            try {
                curAnim = { ph: framePhase(k, N, a.step, a.ease), str: a.strength, spd: a.speed, mv: a.moves, amt: ((a.amount == null ? 70 : a.amount) / 100) * 1.5 };
                const cells = new Uint8Array(p.grid * p.grid);
                genPadded(st.gen, cells, p.organic || defaultOrganic(p.id), 'full');
                cellFrames.push(cells);
            } finally { curAnim = { ph: 0, mv: {}, amt: 0.7 }; state.pack = prev; }
            k++;
            // a short pause between frames: the page keeps painting and answering the pointer while the frames are made
            if (k < N) setTimeout(step, 24); else { state.animRaw = { key: rawKey, frames: cellFrames }; finish(); }
        })();
        }
        frameStore('readonly', function (st2) { return st2.get(p.id); }).then(function (hit) {
            if (tok !== state.applyTok) return;
            if (!hit || hit.key !== cacheKey) { generate(); return; }
            cellFrames = hit.cells;
            state.animRaw = { key: rawKey, frames: cellFrames };
            finish(hit.blobs);
        });
    }

    function applyPackArt(p, cropOnly) {
        refreshArtSoon();
        state.compare = false;
        state.appliedFac = p.id;
        state.appliedEl = document.getElementById('vf-bezel');
        const tok = bumpApply();
        // These frames have real see-through openings: nothing is filled in behind them.
        const open = !!(window.vfBezelStyles && window.vfBezelStyles.has(p.id));
        const shapeFill = !open && bgState.art !== false ? ((artPalette(p) && artPalette(p)[1]) || '#05060a') : null;
        const composed = fittedArt(p.cells, p);
        const artSvg = gridToSvg(composed.cells, artPalette(p), composed.w, composed.h, shapeFill ? { color: shapeFill } : null);
        const url = URL.createObjectURL(new Blob([artSvg], { type: 'image/svg+xml' }));
        // Header strip (taller than the rim) is cut from the top band of the new art, so the stock strip doesn't show.
        const topSvg = gridToSvg(composed.cells, artPalette(p), composed.w, composed.t, shapeFill ? { color: shapeFill, strip: true } : null);
        const topUrl = URL.createObjectURL(new Blob([topSvg], { type: 'image/svg+xml' }));
        Promise.all([decodeUrl(url), decodeUrl(topUrl)]).then(function () {
            if (tok !== state.applyTok) { URL.revokeObjectURL(url); URL.revokeObjectURL(topUrl); return; }
            const old = state.blobUrl, oldTop = state.topUrl;
            if (state.animLayoutKey && state.animLayoutKey !== animLayoutKey(p)) revokeAnim();
            state.blobUrl = url;
            state.topUrl = topUrl;
            const bz = document.getElementById('vf-bezel');
            if (bz) {
                const dark = (artPalette(p) && artPalette(p)[1]) || '#05060a';
                state.tintSig = tintSig(p.id);
                applyRimVars(p.rim);
                bz.style.setProperty('--fr-topstrip', 'url("' + topUrl + '")');
                bz.style.setProperty('--fr-band-fill', open ? 'transparent' : dark);       // ART BG off: screen-frame.css overrides both with transparent
                bz.style.setProperty('--fr-art-fallback', open ? 'transparent' : dark);
                bz.style.setProperty('--fr-art', 'url("' + url + '")');
                bz.toggleAttribute('data-bz-shape', !!shapeFill || open);
                applySliceVars(bz, p);
                const ms = (p.anim && p.anim.on) ? animMs(p.anim) : p.liveMs;
                if (ms) bz.style.setProperty('--fr-live-dur', ms + 'ms');
                // Cache the exact composed art and geometry for the next load.
                // The inline boot script applies it before the first paint, so
                // stock art never appears and then switches to the saved bezel.
                try {
                    const key = 'vf-bezel-ready-v3';
                    const stored = localStorage.getItem(key) || '{}';
                    const props = {};
                    ['--fr-slice', '--fr-cut-h', '--fr-cut-t', '--fr-cut-b', '--fr-bk-h', '--fr-bk-t', '--fr-bk-b', '--fr-ok-h', '--fr-ok-t', '--fr-ok-b', '--fr-live-dur'].forEach(function (name) {
                        props[name] = bz.style.getPropertyValue(name);
                    });
                    const entry = { art: artSvg, top: topSvg, props: props, dark: dark,
                        shape: !!shapeFill || open, out: bz.hasAttribute('data-bz-out'), rim: p.rim || RIM_U };
                    // Unchanged since the last load: no need to parse and rewrite ~1 MB.
                    if (stored.indexOf(JSON.stringify(p.id) + ':' + JSON.stringify(entry)) < 0) {
                        const all = JSON.parse(stored);
                        all[p.id] = entry;
                        localStorage.setItem(key, JSON.stringify(all));
                    }
                } catch (e) { /* storage may be full; normal async apply still works */ }
            }
            if (old) setTimeout(function () { try { URL.revokeObjectURL(old); } catch (e) { /* ignore */ } }, 800);
            if (oldTop) setTimeout(function () { try { URL.revokeObjectURL(oldTop); } catch (e) { /* ignore */ } }, 800);
            releasePending();
            buildAnim(p, tok, cropOnly);
        });
    }

    let applyTimer = 0;
    function scheduleApply() {
        clearTimeout(applyTimer);
        applyTimer = setTimeout(function () { applyLive(); }, (state.pack && state.pack.anim && state.pack.anim.on) ? 160 : 0);
    }

    function applyLive() {
        const p = state.pack;
        if (!p) return;
        const co = state.cropOnly;
        state.cropOnly = false;
        applyPackArt(p, co);
        // Autosave: what is shown on the bezel is what comes back after a reload.
        const ok = saveDraft(p);
        if (ok) setSaved(p.id, true);
        state.saveMsg = ok ? '● ' + p.id.toUpperCase() + ' autosaved' : 'NOT SAVED · browser storage full';
        const msg = document.querySelector('.vf-bz-ed-foot-msg');
        if (msg) msg.textContent = state.saveMsg;
        state.fluxStatus = 'Applied live · ' + p.grid + '² slice ' + p.slice;
    }

    function loadSaved() {
        try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function setSaved(id, on) {
        const all = loadSaved();
        if (on) all[id] = true; else delete all[id];
        try { localStorage.setItem(SAVED_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
    }

    // ---- undo / redo ----
    const histMap = {};
    function H() {
        const id = state.pack.id;
        return histMap[id] || (histMap[id] = { u: [], r: [] });
    }
    function snap() {
        const p = state.pack;
        return {
            id: p.id, cells: p.cells.slice(), grid: p.grid, slice: p.slice, cut: p.cut || 0, inner: p.inner || 0, cutT: p.cutT || 0, cutB: p.cutB || 0, innT: p.innT || 0, innB: p.innB || 0, outer: p.outer || 0, outT: p.outT || 0, outB: p.outB || 0, pad: p.pad || 0, genBg: !!p.genBg, link: linkOf(p), wallA: p.wallA || 0, wallB: p.wallB || 0, rim: p.rim || RIM_U,
            organic: JSON.parse(JSON.stringify(p.organic || {})),
            anim: JSON.parse(JSON.stringify(p.anim || {})),
            palette: JSON.parse(JSON.stringify(p.palette || {}))
        };
    }
    function pushHist(throttle) {
        if (!state.pack) return;
        const now = Date.now();
        const quick = throttle && now - (state.histAt || 0) < 900;
        state.histAt = now;
        if (quick) return;
        const h = H();
        h.u.push(snap());
        if (h.u.length > 40) h.u.shift();
        h.r = [];
    }
    function restoreSnap(sn) {
        const p = state.pack;
        p.cells = sn.cells.slice();
        p.cut = sn.cut || 0;
        p.inner = sn.inner || 0; p.cutT = sn.cutT || 0; p.cutB = sn.cutB || 0; p.innT = sn.innT || 0; p.innB = sn.innB || 0; p.outer = sn.outer || 0; p.outT = sn.outT || 0; p.outB = sn.outB || 0; p.pad = sn.pad || 0; p.genBg = !!sn.genBg; p.link = linkOf({ link: sn.link }); p.wallA = sn.wallA || 0; p.wallB = sn.wallB || 0;
        if (sn.grid) { p.grid = sn.grid; p.slice = sn.slice; p.rim = sn.rim || RIM_U; syncDraftRes(); }
        p.organic = sn.organic;
        p.anim = sn.anim;
        if (sn.palette) p.palette = sn.palette;
    }
    function undo() {
        const h = H();
        if (!h.u.length) return;
        h.r.push(snap());
        restoreSnap(h.u.pop());
        applyLive();
        render();
    }
    function redo() {
        const h = H();
        if (!h.r.length) return;
        h.u.push(snap());
        restoreSnap(h.r.pop());
        applyLive();
        render();
    }
    function toggleCompare() {
        if (state.compare) { applyLive(); render(); return; }
        const bz = document.getElementById('vf-bezel');
        if (bz) clearApplyInline(bz);
        state.compare = true;
        render();
    }
    function randomizeStyle() {
        pushHist();
        const o = org();
        (STYLES[state.pack.id] || STYLES.voidborn).defs.forEach(function (d) {
            o[d[0]] = d[2] + Math.round(Math.random() * (d[3] - d[2]));
        });
        o.seed = 1 + Math.floor(Math.random() * 9998);
        generateOrganic(state.pack.cells, o, 'full');
        applyLive();
        render();
    }
    function exportJson() {
        const p = state.pack;
        download(p.id + '-bezel.json', JSON.stringify({
            id: p.id, slice: p.slice, grid: p.grid, liveMs: p.liveMs, palette: p.palette,
            organic: p.organic, anim: p.anim, cells: cellsToJson(p.cells)
        }), 'application/json');
    }
    function importJson(file) {
        if (!file) return;
        const rd = new FileReader();
        rd.onload = function () {
            try {
                const raw = JSON.parse(String(rd.result));
                const p = state.pack;
                pushHist();
                if (raw.organic) p.organic = Object.assign(defaultOrganic(p.id), raw.organic);
                if (raw.anim) {
                    const da = defaultAnim(p.id);
                    p.anim = Object.assign(da, raw.anim);
                    p.anim.moves = Object.assign(da.moves, raw.anim.moves || {});
                }
                if (raw.palette) p.palette = raw.palette;
                if (raw.cells && inferGrid(raw.cells, 0) === p.grid) p.cells = jsonToCells(raw.cells, p.grid);
                else generateOrganic(p.cells, p.organic, 'full');
                applyLive();
                state.saveMsg = 'Imported ' + file.name;
            } catch (err) { state.saveMsg = 'Import failed: ' + err.message; }
            render();
        };
        rd.readAsText(file);
    }

    function saveBezel() {
        const p = state.pack;
        if (!p) return;
        applyPackArt(p);
        if (!saveDraft(p)) { state.saveMsg = 'NOT SAVED · browser storage full'; return; }
        setSaved(p.id, true);
        state.saveMsg = 'Saved ' + p.id.toUpperCase() + ' · ' + p.grid + '² / slice ' + p.slice;
    }

    // The frame colours changed (remote): paint the shown bezel again with them. Only when they really differ from what is applied.
    function refreshColors() {
        const fac = factionOf();
        if (!loadSaved()[fac] || !loadDrafts()[fac]) return;
        if (state.appliedFac !== fac || (state.tintSig || '') === tintSig(fac)) return;
        state.appliedFac = null;
        applySavedForCurrent();
    }
    // Re-apply the saved bezel of the faction currently shown (boot + faction change).
    function applySavedForCurrent() {
        const fac = factionOf();
        if (loadSaved()[fac] && loadDrafts()[fac]) {
            // Boot fires several data-faction writes (boot faction, then profile faction): re-applying the same
            // art each time swaps the border image and rebuilds the animation = visible flicker. Only apply once.
            const bz0 = document.getElementById('vf-bezel');
            if (state.appliedFac === fac && state.appliedEl === bz0 && bz0 && bz0.style.getPropertyValue('--fr-art')) return;
            applyPackArt(loadPack(fac));
        }
        else {
            const bz = document.getElementById('vf-bezel');
            if (bz && bz.style.getPropertyValue('--fr-art')) clearApplyInline(bz);
            releasePending();
        }
    }
    // Everything a custom bezel overrides: art, slice, timing, the header strip and the band fill underneath.
    // Bezel thickness is layout: the opening (and so the whole stage) follows it. Lives on <html>, per faction.
    function applyRimVars(rim) {
        const root = document.documentElement;
        const v = Number(rim);
        const key = (v >= 20 && v !== RIM_U) ? String(v) : '';
        if (state.rimApplied === key) return;
        state.rimApplied = key;
        if (key) {
            root.style.setProperty('--fr-rim', key);
            root.style.setProperty('--fr-open-side', 'calc(' + key + ' * var(--bz-u))');
            root.style.setProperty('--fr-open-bottom', 'calc(' + key + ' * var(--bz-u))');
        } else {
            ['--fr-rim', '--fr-open-side', '--fr-open-bottom'].forEach(function (n) { root.style.removeProperty(n); });
        }
        window.dispatchEvent(new Event('resize'));   // the game re-reads the opening on resize
    }
    function clearBezelVars(bz) {
        applyRimVars(null);
        ['--fr-art', '--fr-slice', '--fr-cut-h', '--fr-cut-t', '--fr-cut-b', '--fr-bk-h', '--fr-bk-t', '--fr-bk-b', '--fr-ok-h', '--fr-ok-t', '--fr-ok-b', '--fr-live-dur', '--fr-topstrip', '--fr-band-fill', '--fr-art-fallback'].forEach(function (n) { bz.style.removeProperty(n); });
        bz.removeAttribute('data-bz-shape');
        bz.removeAttribute('data-bz-band');
        bz.removeAttribute('data-bz-out');
        applyOpening(null);
    }
    function clearApplyInline(bz) {
        state.appliedFac = null;
        bumpApply();
        revokeAnim();
        clearBezelVars(bz);
    }
    function setPreview(f) {
        const bz = document.getElementById('vf-bezel');
        if (window.vfFitScope && window.vfFitScope.setPreviewFaction) window.vfFitScope.setPreviewFaction(f);
        else if (bz) bz.setAttribute('data-faction', f);
    }
    // Faction on the bezel changed (preview, profile load, boot): keep editor + saved art in step.
    function onFactionAttr() {
        applySavedForCurrent();
        if (!state.open) return;
        const f = factionOf();
        if (state.pack && state.pack.id !== f) {
            state.pack = loadPack(f);
            state.fac = f;
            syncDraftRes();
            render();
        }
    }
    let watchedEl = null, watchObs = null;
    function bindSavedWatch() {
        const bz = document.getElementById('vf-bezel');
        if (!bz || bz === watchedEl) return;
        watchedEl = bz;
        if (watchObs) watchObs.disconnect();
        watchObs = new MutationObserver(onFactionAttr);
        watchObs.observe(bz, { attributes: true, attributeFilter: ['data-faction'] });
        applySavedForCurrent();
    }
    // The game may create / replace #vf-bezel after this script ran: keep checking.
    setInterval(bindSavedWatch, 1000);

    function clearApply() {
        state.appliedFac = null;
        bumpApply();
        revokeAnim();
        const bz = document.getElementById('vf-bezel');
        if (bz) {
            clearBezelVars(bz);
        }
        if (state.blobUrl) { URL.revokeObjectURL(state.blobUrl); state.blobUrl = null; }
        if (state.topUrl) { URL.revokeObjectURL(state.topUrl); state.topUrl = null; }
    }

    function mergeFluxIntoRegion(dataUrl) {
        return new Promise(function (resolve, reject) {
            const img = new Image();
            img.onload = function () {
                const g = G();
                const c = document.createElement('canvas');
                c.width = g; c.height = g;
                const ctx = c.getContext('2d');
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(img, 0, 0, g, g);
                const data = ctx.getImageData(0, 0, g, g).data;
                const pal = state.pack.palette;
                const tones = [1, 2, 3, 4, 5, 6, 7, 8].map(function (t) {
                    const hex = (pal[t] || '#000').replace('#', '');
                    const n = parseInt(hex, 16);
                    return { t: t, r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
                });
                for (let i = 0; i < g * g; i++) {
                    const x = i % g, y = (i / g) | 0;
                    if (!inRegion(x, y, state.region)) continue;
                    const o = i * 4;
                    const r = data[o], gv = data[o + 1], b = data[o + 2], a = data[o + 3];
                    if (a < 40 || (r > 200 && gv < 40 && b > 200)) {
                        state.pack.cells[i] = 0;
                        continue;
                    }
                    let best = 2, bd = Infinity;
                    for (let k = 0; k < tones.length; k++) {
                        const dd = (r - tones[k].r) ** 2 + (gv - tones[k].g) ** 2 + (b - tones[k].b) ** 2;
                        if (dd < bd) { bd = dd; best = tones[k].t; }
                    }
                    state.pack.cells[i] = best;
                }
                resolve();
            };
            img.onerror = reject;
            img.src = dataUrl;
        });
    }

    async function fluxGenerate() {
        state.fluxBusy = true;
        state.fluxStatus = 'Generating…';
        render();
        try {
            if (typeof assetGenClient === 'undefined' || !assetGenClient.generate) {
                throw new Error('assetGenClient missing — run npm run assets');
            }
            const promptEl = q('[data-bz="fluxPrompt"]');
            const prompt = (promptEl && promptEl.value) || '';
            const tok = TOKENS[state.pack.id] || TOKENS.terran;
            const g = G();
            const part = state.region === 'topstrip' ? 'topstrip'
                : (state.region === 'tl' || state.region === 'tr' || state.region === 'bl' || state.region === 'br') ? 'corner'
                    : (state.region === 'top' || state.region === 'bottom' || state.region === 'left' || state.region === 'right') ? 'edge'
                        : (state.fluxPart || 'full');
            const entry = {
                type: 'bezel', id: state.pack.id, faction: state.pack.id, kind: part,
                size: g, filenamePrefix: 'ui/vf_bezel_' + state.pack.id, promptSuffix: prompt
            };
            const res = await assetGenClient.generate(entry, {
                mode: 'bezel', faction: state.pack.id, part: part, prompt: prompt,
                palette: { hull: tok.hull, lit: tok.lit, dark: tok.dark, accent: tok.accent },
                size: g, genSize: Math.max(512, g * 2), steps: 8, prependStyle: false,
                filenamePrefix: 'ui/vf_bezel_' + state.pack.id
            });
            state.fluxPreview = res.previewDataUrl || '';
            state.fluxStagingId = res.stagingId || '';
            state.fluxStatus = 'Ready — Merge → ' + state.region.toUpperCase();
            state._fluxCellsHint = res.cells || null;
        } catch (err) {
            state.fluxStatus = String(err && err.message ? err.message : err);
        }
        state.fluxBusy = false;
        render();
    }

    async function fluxMerge() {
        if (!state.fluxPreview && !state._fluxCellsHint) {
            state.fluxStatus = 'Generate first.';
            render();
            return;
        }
        state.fluxBusy = true;
        state.fluxStatus = 'Merging into ' + state.region + '…';
        render();
        try {
            const g = G();
            if (state._fluxCellsHint && state._fluxCellsHint.length === g * g && state.region === 'full') {
                state.pack.cells = jsonToCells(state._fluxCellsHint, g);
            } else if (state.fluxPreview) {
                await mergeFluxIntoRegion(state.fluxPreview);
            }
            applyLive();
            state.fluxStatus = 'Merged into ' + state.region.toUpperCase();
            state.tab = 'tile';
        } catch (err) {
            state.fluxStatus = String(err && err.message ? err.message : err);
        }
        state.fluxBusy = false;
        render();
    }

    // Only RESOLUTION (art cells per side) is offered here. Changing it rescales the crop values with it, so the grabbers stay where they are.
    function rimRowHtml(p) {
        return '<div class="vf-bz-ed-row"><span>RESOLUTION</span><input type="range" data-bz-res="1" min="12" max="84" step="2" value="' + p.slice + '">' +
            '<output data-res-out>' + p.slice + ' cells</output></div>';
    }
    // Length of the repeating side piece in band widths: longer = fewer repeats along each side.
    function maxTileLen(slice) { return Math.max(2, Math.floor(512 / slice) - 2); }
    function tileLen(p) { return Math.max(2, Math.round(p.grid / p.slice) - 2); }
    function applyArtSize(slice, len) {
        const p = state.pack;
        const l = Math.max(2, Math.min(maxTileLen(slice), len));
        const grid = slice * (l + 2);
        if (!p || (slice === p.slice && grid === p.grid)) return;
        applyResolution(slice, grid);
        generateOrganic(p.cells, p.organic || defaultOrganic(p.id), 'full');
        applyLive();
        render();
    }
    function refreshCanvasesLabelOnly() {
        if (!state.pack) return;
        qa('[data-rim-out]').forEach(function (o) { o.textContent = (state.pack.rim || RIM_U) + 'u'; });
    }
    function refreshCanvases() {
        if (!state.pack) return;
        const g = G();
        qa('[data-bz-canvas],[data-bz-preview]').forEach(function (c) { c.width = g; c.height = g; });
        paintViews();
        refreshCanvasesLabelOnly();
        qa('[data-res-out]').forEach(function (o) { o.textContent = state.pack.slice + ' cells'; });
    }
    function applyThickness() {
        if (state.pack) applyLive();
    }
    function emblemHtml(f) {
        try {
            if (typeof iconRenderer !== 'undefined' && typeof factionShipStyles !== 'undefined' && iconRenderer.imgHtml) {
                const key = factionShipStyles.emblemCamelKey(f) + '@2x';
                const html = iconRenderer.imgHtml(key, 24, 'vf-bz-ed-emblem', TOKENS[f].accent, f);
                if (html) return html;
            }
        } catch (e) { /* fall back to the name */ }
        return f.toUpperCase();
    }

    function switchFaction(f) {
        if (!state.pack || state.pack.id === f) return;
        saveDraft(state.pack);
        state.pack = loadPack(f);
        state.fac = f;
        state.saveMsg = '';
        syncDraftRes();
        setPreview(f);
        render();
    }

    function onClick(e) {
        if (e.target.closest('[data-bz="comfyPower"]')) { comfyPower(); return; }
        const pr = e.target.closest('[data-bz="promptReset"]');
        if (pr) { resetPrompt(state.pack.id, pr.getAttribute('data-el')); return; }
        const pick = e.target.closest('[data-bz-atlas-pick]');
        if (pick && !e.target.closest('button, input, select, label')) {
            state.atlasSel = pick.getAttribute('data-bz-atlas-pick');
            const again = viewStore.sel[state.pack.id] === state.atlasSel;
            viewStore.sel[state.pack.id] = state.atlasSel; saveView();
            panToElement(again);      // zoom / pan first, so the render already draws at the final scale
            render();
            return;
        }
        const t = e.target.closest('[data-bz],[data-bz-fac],[data-bz-tab],[data-bz-tone],[data-bz-region]');
        if (!t) return;
        if (t.dataset.bz === 'close') { hide(); return; }
        if (t.dataset.bz === 'resetCrop') {
            const pk = cropPack();
            pushHist();
            pk.cut = pk.cutT = pk.cutB = pk.inner = pk.innT = pk.innB = pk.outer = pk.outT = pk.outB = 0;
            applySliceVars(document.getElementById('vf-bezel'), pk);
            state.cropOnly = true;
            applyLive();
            render();
            syncCropOverlay();
            return;
        }
        if (t.dataset.bz === 'linesToggle') {
            showScreen = !showScreen;
            try { localStorage.setItem('vf-bezel-screen-v1', showScreen ? '1' : '0'); } catch (err) { /* not kept */ }
            document.querySelectorAll('canvas[data-bz-art]').forEach(function (c) { drawArt(c); });
            render();
            return;
        }
        if (t.dataset.bz === 'sideToggle') { sideOn = !sideOn; saveSide(); render(); return; }
        if (t.dataset.bz === 'maxToggle') { state.max = !state.max; render(); return; }
        if (t.dataset.bzFac) { switchFaction(t.dataset.bzFac); return; }
        if (t.dataset.bzTab) { state.tab = t.dataset.bzTab; render(); return; }
        if (t.dataset.bzTone != null) {
            state.tone = Number(t.dataset.bzTone) || 0;
            // A palette swatch holds the native colour picker: rebuilding it would detach the picker.
            if (t.classList.contains('vf-bz-ed-swatch')) {
                t.parentElement.querySelectorAll('.vf-bz-ed-swatch').forEach(function (n) { n.classList.toggle('is-on', n === t); });
                return;
            }
            render();
            return;
        }
        if (t.dataset.bzRegion) { state.region = t.dataset.bzRegion; render(); return; }
        const act = t.dataset.bz;
        if (act === 'atlasGen' || act === 'atlasUse' || act === 'atlasDrop') { atlasAction(act, t.dataset.el); return; }
        if (act === 'toolsEdit') {
            if (window.vfBezelToolsLayout) window.vfBezelToolsLayout.setEditing(!window.vfBezelToolsLayout.isEditing());
            render();
            return;
        }
        if (act === 'toolsReset') {
            if (window.vfBezelToolsLayout) window.vfBezelToolsLayout.reset();
            render();
            return;
        }
        if (act === 'toolsResetButtons') {
            if (window.vfBezelToolsLayout) window.vfBezelToolsLayout.resetButtons();
            render();
            return;
        }
        if (act === 'toolResetKey') {
            if (t.value && window.vfBezelToolsLayout) window.vfBezelToolsLayout.resetButton(t.value);
            render();
            return;
        }
        if (act === 'applyRes') {
            applyResolution(state.draftSlice, state.draftGrid);
            applyLive();
            render();
        } else if (act === 'lockRatio') {
            state.draftGrid = Math.max(32, state.draftSlice * 6);
            pushHist();
            applyResolution(state.draftSlice, state.draftGrid);
            applyLive();
            render();
        } else if (act === 'toggleGrips') {
            toggleGrips();
            render();
        } else if (act === 'resetFrame') {
            const ns = fit();
            const fac = factionOf();
            if (ns && ns.vfs && ns.vfs.frameStyles && ns.vfs.frameStyles[fac]) {
                delete ns.vfs.frameStyles[fac].vineInset;
            }
            if (state.pack && state.pack.id === fac && state.pack.cut) { pushHist(); state.pack.cut = 0; applyLive(); }
            if (ns && typeof ns.saveFrameStyles === 'function') ns.saveFrameStyles();
            if (ns && typeof ns.applyFrameStyle === 'function') ns.applyFrameStyle();
            if (ns && typeof ns.renderFrameEditGrips === 'function') ns.renderFrameEditGrips();
            render();
        } else if (act === 'undo') { undo(); }
        else if (act === 'redo') { redo(); }
        else if (act === 'compare') { toggleCompare(); }
        else if (act === 'randomize') { randomizeStyle(); }
        else if (act === 'rollSeed') {
            pushHist();
            org().seed = 1 + Math.floor(Math.random() * 9998);
            generateOrganic(state.pack.cells, org(), state.region);
            applyLive();
            render();
        }
        else if (act === 'resetStyle') {
            pushHist();
            state.pack.organic = defaultOrganic(state.pack.id);
            generateOrganic(state.pack.cells, state.pack.organic, 'full');
            applyLive();
            render();
        }
        else if (act === 'exportJson') { exportJson(); }
        else if (act === 'fillRegion') { pushHist(); bandFill(state.pack.cells, state.tone || 2, state.region); applyLive(); render(); }
        else if (act === 'clearRegion') { pushHist(); clearRegion(state.pack.cells, state.region); applyLive(); render(); }
        else if (act === 'organicRegion') {
            pushHist();
            generateOrganic(state.pack.cells, org(), state.region);
            applyLive();
            render();
        } else if (act === 'organicFull') {
            pushHist();
            generateOrganic(state.pack.cells, org(), 'full');
            applyLive();
            render();
        } else if (act === 'apply') { applyLive(); render(); }
        else if (act === 'clearApply') { clearApply(); if (state.pack) setSaved(state.pack.id, false); state.fluxStatus = 'Override cleared.'; render(); }
        else if (act === 'layoutToggle') { layoutCols = !colsNow(); try { localStorage.setItem('vf-bezel-layout-v1', layoutCols ? 'columns' : 'compact'); } catch (e2) { /* not kept */ } render(); }
        else if (act === 'gripMode') {
            const k = t.getAttribute('data-bz-gm');
            if (k in grabModes) { grabModes[k] = !grabModes[k]; try { localStorage.setItem('vf-bezel-grab-v1', JSON.stringify(grabModes)); } catch (e2) { /* not kept */ } repaintMarks(); }
        }
        else if (act === 'darkHide') {
            if (VIS) VIS.set('dark', !bgState.dark);
        }
        else if (act === 'toneHide') {
            const tn = Number(t.getAttribute("data-bz-hidetone"));
            const hide = (bgState.hide || []).slice();
            const i = hide.indexOf(tn);
            if (i >= 0) hide.splice(i, 1); else hide.push(tn);
            if (VIS) VIS.set('hide', hide);
        }
        else if (act === 'bgToggle') {
            const k = t.getAttribute('data-bz-bg');
            if (VIS && k in bgState) VIS.set(k, !bgState[k]);
        }
        else if (act === 'genBgToggle') {
            pushHist();
            state.pack.genBg = !state.pack.genBg;
            generateOrganic(state.pack.cells, state.pack.organic || defaultOrganic(state.pack.id), 'full');
            applyLive();
            render();
        }
        else if (act === 'linkToggle' || act === 'linkSide') {
            pushHist();
            const k = linkOf(state.pack);
            if (act === 'linkToggle') k.on = !k.on; else { const sd = t.getAttribute('data-bz-ls'); k[sd] = !k[sd]; }
            state.pack.link = k;
            generateOrganic(state.pack.cells, state.pack.organic || defaultOrganic(state.pack.id), 'full');
            applyLive();
            render();
        }
        else if (act === 'moveToggle') {
            const an = state.pack.anim || (state.pack.anim = defaultAnim(state.pack.id));
            migrateMoves(an);
            pushHist(true);
            an.moves[t.dataset.k] = !(an.moves[t.dataset.k] === true || Number(an.moves[t.dataset.k]) > 0);
            an.on = true;
            applyLive();
            render();
        }
        else if (act === 'animToggle') {
            const an = state.pack.anim || (state.pack.anim = defaultAnim(state.pack.id));
            an.on = !an.on;
            applyLive();
            render();
        }
        else if (act === 'saveBezel') { saveBezel(); render(); }
        else if (act === 'saveDraft') { saveDraft(state.pack); state.fluxStatus = 'Draft saved.'; render(); }
        else if (act === 'dlSvg') download(state.pack.id + '-bezel-art.svg', gridToSvg(state.pack.cells, state.pack.palette, G()));
        else if (act === 'resetPal') {
            pushHist();
            state.pack.palette = state.pack.id === 'terran' ? Object.assign({}, TERRAN_PAL) : buildPalette(TOKENS[state.pack.id] || TOKENS.terran);
            applyLive();
            render();
        } else if (act === 'pushFrame') {
            if (state.pack.frames.length < 8) state.pack.frames.push(state.pack.cells.slice());
            render();
        } else if (act === 'popFrame') { state.pack.frames.pop(); render(); }
        else if (act === 'fluxGen') fluxGenerate();
        else if (act === 'fluxMerge') fluxMerge();
    }

    function onInput(e) {
        const el = e.target;
        if (el.dataset && (el.dataset.bz === 'toolX' || el.dataset.bz === 'toolY' || el.dataset.bz === 'toolScale')) {
            const api = window.vfBezelToolsLayout;
            if (!api) return;
            const key = el.dataset.bz === 'toolX' ? 'x' : (el.dataset.bz === 'toolY' ? 'y' : 'scale');
            const value = Number(el.value);
            api.set({ [key]: value });
            const output = el.parentElement && el.parentElement.querySelector('output');
            if (output) output.textContent = key === 'scale' ? Math.round(value * 100) + '%' : (Math.round(value * 10) / 10) + '%';
            return;
        }
        if (el.dataset && el.dataset.bzTrait) {
            const tp = el.dataset.bzTrait.split(':');
            syncPair(el, Number(el.value) || 0);
            if (e.type === 'change') setTrait(state.pack.id, tp[0], tp[1], Number(el.value) || 0);
            return;
        }
        if (el.dataset.bz === 'resPreset' && el.value) {
            const parts = el.value.split('/');
            state.draftSlice = Number(parts[0]) || DEF_SLICE;
            state.draftGrid = Number(parts[1]) || DEF_GRID;
            pushHist();
            applyResolution(state.draftSlice, state.draftGrid);
            applyLive();
            render();
            return;
        }
        if (el.dataset.bz === 'draftSlice') {
            state.draftSlice = Math.max(8, Math.min(128, Number(el.value) || DEF_SLICE));
            if (e.type === 'change') { pushHist(); applyResolution(state.draftSlice, state.draftGrid); applyLive(); render(); }
            return;
        }
        if (el.dataset.bz === 'draftGrid') {
            state.draftGrid = Math.max(32, Math.min(512, Number(el.value) || DEF_GRID));
            if (e.type === 'change') { pushHist(); applyResolution(state.draftSlice, state.draftGrid); applyLive(); render(); }
            return;
        }
        if (el.dataset.bzCrop) {
            const a = el.dataset.bzCrop.split(':');
            pushHist(true);
            const names = { outer: ['outer', 'outT', 'outB'], cut: ['cut', 'cutT', 'cutB'], inner: ['inner', 'innT', 'innB'] };
            writeCrop(state.pack, names[a[0]][['h', 't', 'b'].indexOf(a[1])], Number(el.value) || 0);      // clamped like the grabbers
            state.cropOnly = true;
            const bz = document.getElementById('vf-bezel');
            if (bz) applySliceVars(bz, state.pack);
            document.querySelectorAll('canvas[data-bz-art="' + state.pack.id + '"]').forEach(function (c) { drawArt(c, c.closest('.vf-bz-side-stage') ? sideFrame : undefined); });
            syncCropInputs();
            syncCropOverlay();
            if (a[0] === 'cut') { if (e.type === 'change') { generateOrganic(state.pack.cells, state.pack.organic || defaultOrganic(state.pack.id), 'full'); state.cropOnly = false; applyLive(); } }      // the art is generated into the new range on release
            else { clearTimeout(state.cropT); state.cropT = setTimeout(function () { saveDraft(state.pack); setSaved(factionOf(), true); }, 200); }
            return;
        }
        if (el.dataset.bzFr) {
            const key = el.dataset.bzFr;
            let v = Number(el.value);
            setFrame(key, v);
            const out = el.parentElement && el.parentElement.querySelector('output');
            if (out) out.textContent = String(v);
            return;
        }
        if (el.dataset.bz === 'liveMs') state.pack.liveMs = Math.max(1000, Number(el.value) || 60000);
        if (el.dataset.bz === 'fluxPart') { state.fluxPart = el.value; saveUi(); }
        if (el.dataset.bz === 'brush') {
            state.brush = Math.max(1, Math.min(8, Number(el.value) || 1));
            saveUi();
            const out = el.parentElement && el.parentElement.querySelector('output');
            if (out) out.textContent = String(state.brush);
            return;
        }
        if (el.dataset.bz === 'importFile') { importJson(el.files && el.files[0]); el.value = ''; return; }
        if (el.dataset.bzRes) {
            const cells = Number(el.value) || DEF_SLICE;
            qa('[data-res-out]').forEach(function (o) { o.textContent = cells + ' cells'; });
            if (e.type === 'change') { pushHist(); applyArtSize(cells, tileLen(state.pack)); }
            return;
        }
        if (el.dataset.bzLen) {
            const len = Number(el.value) || 4;
            qa('[data-len-out]').forEach(function (o) { o.textContent = len + '×'; });
            if (e.type === 'change') { pushHist(); applyArtSize(state.pack.slice, len); }
            return;
        }
        if (el.dataset.bzRim) {
            pushHist(true);
            state.pack.rim = Number(el.value) || RIM_U;
            refreshCanvasesLabelOnly();
            // Apply on release only: a new thickness resizes the glass opening and with it a maximized
            // editor, so applying mid-drag pulls the slider away from under the pointer.
            if (e.type === 'change') applyThickness();
            return;
        }
        if (el.dataset.bzAnim) {
            pushHist(true);
            const an = state.pack.anim || (state.pack.anim = defaultAnim(state.pack.id));
            an[el.dataset.bzAnim] = Number(el.value) || 0;
            if (el.dataset.bzAnim === 'step') an.step = stepFromPos(Number(el.value) || 0);
            if (el.dataset.bzAnim === 'amount') an.amount = amountFromPos(Number(el.value) || 0);
            if (el.dataset.bzAnim === 'frames' || el.dataset.bzAnim === 'fps') { an.fps = fpsOf(an); an.ms = animMs(an); state.pack.liveMs = an.ms; }
            an.on = true;
            const out = el.parentElement && el.parentElement.querySelector('output');
            if (out) out.textContent = el.dataset.bzAnim === 'step' ? stepText(an.step) : el.dataset.bzAnim === 'fps' ? String(fpsOf(an)) : String(an[el.dataset.bzAnim]);
            syncAnimUi();
            scheduleApply();
            return;
        }
        if (el.dataset.bzWall) {
            const v = Math.max(0, Math.round(Number(el.value) || 0));
            qa('[data-bz-wall="' + el.dataset.bzWall + '"]').forEach(function (i) { if (i !== el) i.value = String(v); });
            state.pack[el.dataset.bzWall] = v;
            document.querySelectorAll('canvas[data-bz-art="' + state.pack.id + '"]').forEach(function (c) { drawArt(c, c.closest('.vf-bz-side-stage') ? sideFrame : undefined); });
            if (e.type !== 'change') return;
            pushHist();
            state.cropOnly = false;
            applyLive();
            render();
            return;
        }
        if (el.dataset.bzPad) {
            const v = Math.max(0, Math.round(Number(el.value) || 0));
            qa('[data-bz-pad]').forEach(function (i) { if (i !== el) i.value = String(v); });
            // regenerating the art is the heavy part: on release only
            if (e.type !== 'change') return;
            pushHist();
            state.pack.pad = v;
            generateOrganic(state.pack.cells, state.pack.organic || defaultOrganic(state.pack.id), 'full');
            applyLive();
            render();
            return;
        }
        if (el.dataset.bzMva || el.dataset.bzMvs) {
            const k = el.dataset.bzMva || el.dataset.bzMvs;
            const an = state.pack.anim || (state.pack.anim = defaultAnim(state.pack.id));
            migrateMoves(an);
            const out = el.parentElement && el.parentElement.querySelector('output');
            if (el.dataset.bzMva) { an.strength[k] = mvAmtFromPos(Number(el.value) || 0); if (out) out.textContent = an.strength[k] + '%'; }
            else { an.speed[k] = mvSpdFromPos(Number(el.value) || 0); if (out) out.textContent = mvSpdText(an.speed[k]); }
            // rebuilding all frames mid-drag stutters: apply on release
            if (e.type !== 'change') return;
            pushHist(true);
            an.on = true;
            scheduleApply();
            return;
        }
        if (el.dataset.bzElset) {
            const part = el.dataset.bzElset.split(':');
            syncPair(el, el.value);
            if (e.type !== 'change') return;      // rebuilding all frames mid-drag stutters
            atlasOpen[state.pack.id + ':' + part[0]] = true;
            setElement(state.pack.id, part[0], part[1], Number(el.value));
            // Only an inserted element changes the bezel; a staged one just redraws the NEW side.
            if (hasElement(part[0])) atlasRebuild(); else render();
            return;
        }
        if (el.dataset.bzOrg) {
            pushHist(true);
            const key = el.dataset.bzOrg;
            org()[key] = Number(el.value) || 0;
            const out = el.parentElement && el.parentElement.querySelector('output');
            if (out && key !== 'seed') out.textContent = String(org()[key]);
            if (!state.orgRaf) {
                state.orgRaf = requestAnimationFrame(function () {
                    state.orgRaf = 0;
                    generateOrganic(state.pack.cells, org(), state.region);
                    scheduleApply();
                    qa('[data-bz-canvas]').forEach(function (cv) { paintCanvas(cv); });
                });
            }
            return;
        }
        if (el.dataset.bzPal) {
            pushHist(true);
            state.pack.palette[Number(el.dataset.bzPal)] = el.value;
            if (el.parentElement) el.parentElement.style.setProperty('--sw', el.value);
            liveSoon();
        }
    }

    function persistOpen(on) {
        try { localStorage.setItem(OPEN_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
    }
    function wantOpen() {
        try { return localStorage.getItem(OPEN_KEY) === '1'; } catch (e) { return false; }
    }

    function show() {
        if (state.host) unmount();
        state.open = true;
        persistOpen(true);
        // The editor follows the faction the player is actually in; a preview only lasts until the next refresh.
        state.fac = factionOf();
        state.pack = loadPack(factionOf());
        syncDraftRes();
        render();
        const plate = ensurePlate();
        if (!state.geom) state.geom = loadGeom();
        applyGeom(plate, state.geom);
    }
    function showTab(tab) {
        if (tab) state.tab = tab;
        show();
        if (tab === 'frame') {
            const ns = fit();
            if (ns && !ns.isFrameEditOn()) toggleGrips(true);
            else syncFrameBtn();
        }
    }
    // GrafikRen hosts the editor as one card per tab ([data-bz-card] below host); its list picks the faction.
    function mount(host, faction) {
        if (!host) return;
        if (state.host !== host) {
            if (!state.host) state.wasMax = state.max;
            const plate = ensurePlate();
            if (state.max) clearMaxRect(plate);
            plate.hidden = true;
            state.host = host;
            state.open = true;
            state.max = false;
            state.pack = null;
            roots().forEach(function (el) {
                if (el._bzBound) return;
                el._bzBound = true;
                bindEditorEvents(el);
                el.addEventListener('pointerdown', onPaintDown);
                window.addEventListener('pointerup', function () { state.painting = false; });
            });
        }
        const f = FACTIONS.indexOf(faction) >= 0 ? faction : factionOf();
        if (!state.pack) {
            state.pack = loadPack(f);
            state.fac = f;
            syncDraftRes();
            setPreview(f);
            render();
            applyPackArt(state.pack);      // builds the animation frames, without autosaving
        } else if (state.pack.id !== f) { switchFaction(f); applyPackArt(state.pack); }
    }
    function unmount() {
        if (!state.host) return;
        roots().forEach(function (el) { el.innerHTML = ''; });
        stagedCells = null;
        const pair = state.host.querySelector('.ag-preview-pair');
        if (pair) pair.removeAttribute('data-bz-mode');
        state.host.querySelectorAll('.vf-bz-views, .vf-bz-compare, canvas.vf-bz-staged').forEach(function (el) { el.remove(); });
        state.host = null;
        state.max = !!state.wasMax;
        if (window.vfFitScope && window.vfFitScope.endPreviewFaction) window.vfFitScope.endPreviewFaction();
        state.open = false;
        render();
        if (wantOpen()) show();
    }
    function hide() {
        if (state.host) { unmount(); persistOpen(false); state.open = false; render(); return; }
        state.open = false;
        persistOpen(false);
        render();
    }
    function toggle() { if (state.open) hide(); else show(); }

    function tryRestore() {
        bindSavedWatch();
        if (!wantOpen() || state.open) return;
        if (!document.getElementById('vf-bezel')) return;
        show();
    }
    // Animation frames are built from the generator: rebuild them once the atlas pixels are there.
    FACTIONS.forEach(function (fac) {
        decodeAtlas(fac).then(function () {
            if (atlasPix[fac] && Object.keys(atlasPix[fac]).length && state.appliedFac === fac) applyPackArt(loadPack(fac));
        }).catch(function (err) { console.warn('bezel atlas', err); });
    });
    window.addEventListener('vf-bezel-tools-sync', tryRestore);
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { setTimeout(tryRestore, 0); });
    } else {
        setTimeout(tryRestore, 0);
    }

    window.bezelEditorUI = {
        refreshColors: refreshColors,
        getBg: function (k) { return VIS ? VIS.get(k) : !!bgState[k]; },
        setBg: function (k, v) { if (VIS) VIS.set(k, v); },
        resetBg: function () { if (VIS) VIS.reset(); },
        show: show,
        showTab: showTab,
        hide: hide,
        toggle: toggle,
        mount: mount,
        unmount: unmount,
        artCanvas: artCanvas,
        // All nine crop values (outer / cut / inner × L+R, top, bottom) for the bezel grips and the HUD editor.
        getCrop: function (key) {
            const d = sidesOf(cropPack());
            return { outer: d.oH, outT: d.oT, outB: d.oB, cut: d.cH, cutT: d.cT, cutB: d.cB, inner: d.iH, innT: d.iT, innB: d.iB }[key];
        },
        setCrop: setCropKey,
        syncCropOverlay: syncCropOverlay,
        getCut: function () {
            const f = factionOf();
            const p = state.pack && state.pack.id === f ? state.pack : loadPack(f);
            return cutOf(p);
        },
        setCut: function (v) { setCropKey('cut', v); },
        isOpen: function () { return state.open; }
    };
})();
