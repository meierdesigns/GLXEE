"use strict";

/**
 * Faction art of the bezel editor: Kronax, Pirate, Voidborn. Each frame is a monitor case (raised outer rim, a
 * faction recess with see-through openings, a bevel around the screen), drawn exactly into the part of the band
 * that is visible, and periodic over the repeating wall piece so the tiles join without a seam.
 * Tones: 1 line, 4 recess, 2 shadow, 5 mid, 3 base, 8 shine, 6 / 7 / 9 glow (dark to hot), 10 - 12 extra.
 */
(function () {
    const PALETTES = {
        kronax: { 0: null, 1: '#070405', 2: '#2a1d1c', 3: '#54403a', 4: '#150d0e', 5: '#3d2c29', 6: '#6e1608', 7: '#d24a12', 8: '#9a7a68', 9: '#ffc25a', 10: '#3a0d0b', 11: '#641a14', 12: '#8e2a1c' },
        pirate: { 0: null, 1: '#050807', 2: '#2b3632', 3: '#66756d', 4: '#111815', 5: '#465249', 6: '#0c5a2a', 7: '#22d45a', 8: '#b9c9bf', 9: '#d2ffdc', 10: '#3d3a22', 11: '#77703c', 12: '#b3a65a' },
        voidborn: { 0: null, 1: '#0d0412', 2: '#3b1147', 3: '#7d2a83', 4: '#220a2b', 5: '#5a1c63', 6: '#3f7a12', 7: '#8fdc22', 8: '#d77ad0', 9: '#eaff8a', 10: '#1d3a1e', 11: '#35632a', 12: '#d9d2a4' }
    };
    const LINE = 1, SHADE = 2, BASE = 3, DEEP = 4, MID = 5, GLOW_LO = 6, GLOW = 7, SHINE = 8, HOT = 9;

    /** Smooth back and forth over the loop, -1..1; a move that is switched off (null) rests at 0. */
    function wave(p, offset) { return p == null ? 0 : Math.sin((p + (offset || 0)) * Math.PI * 2); }
    /** Width of the outer case in cells: share of the band, scaled by the CASE WIDTH setting. */
    function width(D, share, percent, min) { return Math.max(3, Math.min(Math.round(D * 0.45), Math.round(Math.max(min, D * share) * percent / 100))); }
    // The editor's generator sliders: [key, label, min, max, default].
    const COMMON = [['length', 'MOTIF LENGTH %', 50, 200, 100], ['shift', 'PATTERN SHIFT %', 0, 100, 0], ['case', 'CASE WIDTH %', 40, 200, 100], ['bevel', 'SCREEN BEVEL', 3, 12, 6]];
    const DEFS = {
        kronax: COMMON.concat([['plate', 'BLADE WIDTH %', 8, 40, 20], ['open', 'OPENINGS', 0, 12, 2], ['grate', 'GRATE SPACING', 3, 12, 5], ['bolt', 'BOLT SIZE', 0, 5, 2]]),
        pirate: COMMON.concat([['open', 'OPEN SHARE %', 20, 90, 66], ['rods', 'ENERGY RODS', 0, 3, 2], ['ribs', 'RIB SPACING', 0, 24, 8], ['glyph', 'GLYPH SIZE %', 0, 180, 100]]),
        voidborn: COMMON.concat([['stalk', 'STALK THICKNESS %', 0, 200, 100], ['maw', 'MAW SIZE %', 0, 150, 100], ['eye', 'EYE SIZE %', 0, 150, 100], ['tendril', 'TENDRIL LENGTH %', 0, 180, 100]])
    };
    /** Stored settings, clamped; anything missing takes its default. */
    function settingsOf(id, opts) {
        const o = {};
        DEFS[id].forEach(function (d) {
            const n = opts && opts[d[0]] != null && opts[d[0]] !== '' ? Number(opts[d[0]]) : NaN;
            o[d[0]] = isFinite(n) ? Math.round(Math.max(d[2], Math.min(d[3], n))) : d[4];
        });
        const seed = Number(opts && opts.seed) || 1;                 // the editor's SEED field moves the pattern too
        o.shift = (o.shift + (seed - 1) * 13) % 101;
        return o;
    }

    /** The raised outer rim and the bevel around the screen: the monitor itself. Light from the top left. */
    function monitor(put, u, D, bottom, rim, bevel) {
        const outer = bottom ? [LINE, DEEP, SHADE, MID, BASE, SHINE] : [LINE, SHINE, BASE, BASE, MID, SHADE];
        for (let d = 0; d < rim; d++) put(u, d, d === rim - 1 ? LINE : outer[Math.min(5, Math.floor(d * 6 / (rim - 1)))]);
        const inner = bottom ? [LINE, SHINE, BASE, MID, SHADE, LINE] : [LINE, DEEP, DEEP, SHADE, BASE, LINE];    // screen outwards
        for (let k = 0; k < bevel; k++) put(u, D - 1 - k, k === bevel - 1 ? LINE : inner[Math.min(4, Math.floor(k * 5 / (bevel - 1)))]);
    }

    function disc(put, cx, cy, rx, ry, tone) {
        for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
            for (let x = -Math.ceil(rx); x <= Math.ceil(rx); x++) {
                const d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
                if (d <= 1.05) put(Math.round(cx + x), Math.round(cy + y), typeof tone === 'function' ? tone(x / rx, y / ry, d) : tone);
            }
        }
    }

    // ---------- KRONAX: forged black iron, overlapping blade plates, furnace slits behind a grate ----------
    function kronaxEdge(put, L, D, per, bottom, glow, o) {
        const rim = width(D, 0.24, o.case, 6), bevel = o.bevel;
        const top = rim, bot = D - bevel, high = bot - top, mid = top + (high - 1) / 2;
        for (let u = 0; u < L; u++) {
            monitor(put, u, D, bottom, rim, bevel);
            const p = u % per, m = Math.min(p, per - 1 - p);                      // mirrored inside the motif
            const slant = Math.round(Math.abs((top + high / 2) - 0));             // keeps the chevron tied to the band
            for (let d = top; d < bot; d++) {
                const c = m - Math.round(Math.abs(d - mid) * 0.7);                 // chevron shaped plate edge
                const edge = Math.round(per * o.plate / 100);
                if (c < edge) {                                                    // blade plate over the joint
                    let t = c >= edge - 1 ? LINE : (c === edge - 2 ? SHINE : (d < mid ? BASE : MID));
                    if (d === top) t = LINE; else if (d === bot - 1) t = DEEP;
                    put(u, d, t);
                } else if (c >= edge && c < edge + o.open) {
                    continue;                                                      // see-through cut beside the blade
                } else {
                    const rel = Math.abs(d - mid) / Math.max(1, high / 2);
                    let t = SHADE;
                    if (rel > 0.86) t = LINE;
                    else if (rel > 0.66) t = d < mid ? 12 : 10;                    // crimson iron cheeks
                    else if (rel > 0.55) t = LINE;
                    else if (c < edge + o.open + 2 || slant < 0) t = DEEP;
                    else if ((u % o.grate) < 2) t = d < mid ? MID : SHADE;               // grate bar
                    else {
                        const heat = 0.5 + 0.5 * wave(o.glow, p / per);
                        t = rel < 0.05 + 0.24 * heat ? HOT : (rel < 0.22 + 0.3 * heat ? GLOW : GLOW_LO);
                    }
                    put(u, d, t);
                }
            }
            const bolt = per * 0.1;
            if (o.bolt && Math.abs(m - bolt) < 0.6) disc(put, u, mid, o.bolt, o.bolt, function (x, y) { return x + y < -0.4 ? SHINE : (x * x + y * y > 0.6 ? LINE : BASE); });
        }
    }
    function kronaxCorner(put, w, h, bottom) {
        const cut = Math.round(Math.min(w, h) * 0.22);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (x + y < cut) continue;                                             // forged, faceted corner
            const e = Math.min(x, y, x + y - cut);
            let t = SHADE;
            if (e === 0) t = LINE;
            else if (e <= 2) t = bottom && y <= x ? DEEP : SHINE;
            else if (e <= 4) t = BASE;
            else if (e === 5) t = LINE;
            if (x >= w - 2 || y >= h - 2) t = LINE;
            else if (x >= w - 5 || y >= h - 5) t = bottom ? MID : DEEP;
            put(x, y, t);
        }
        const cx = Math.round(w * 0.52), cy = Math.round(h * 0.52), r = Math.min(w, h) * 0.22;
        for (let y = -Math.ceil(r); y <= r; y++) for (let x = -Math.ceil(r); x <= r; x++) {
            const d = Math.abs(x) + Math.abs(y);                                   // diamond furnace
            if (d > r + 2) continue;
            put(cx + x, cy + y, d > r ? LINE : (d > r - 2 ? 11 : (d > r * 0.55 ? LINE : (d > r * 0.3 ? GLOW : HOT))));
        }
    }

    // ---------- PIRATE: undead metal. Black slabs, straight cuts, green energy rods over open slots, glyphs ----------
    function pirateEdge(put, L, D, per, bottom, glow, o) {
        const rim = width(D, 0.18, o.case, 5), bevel = o.bevel;
        const top = rim, bot = D - bevel, high = bot - top, mid = Math.floor(top + high / 2);
        const count = high >= 20 ? o.rods : Math.min(1, o.rods);                        // a narrow side carries one rod
        const rods = count === 1 ? [0] : count === 2 ? [-0.2, 0.2] : count === 3 ? [-0.3, 0, 0.3] : [];
        const slab = Math.round(per * (100 - o.open) / 100);
        for (let u = 0; u < L; u++) {
            monitor(put, u, D, bottom, rim, bevel);
            const run = ((u - Math.round((o.glow || 0) * 18)) % 18 + 18) % 18;
            put(u, Math.floor(rim / 2), run < 5 ? GLOW : (run % 9 < 6 ? GLOW_LO : LINE));                // dashed energy seam in the case
            const p = u % per;
            if (p < slab) {                                                        // slab with a glyph
                const e = Math.min(p, slab - 1 - p);
                for (let d = top; d < bot; d++) {
                    let t = d < mid ? MID : SHADE;
                    if (e === 0 || d === top || d === bot - 1) t = LINE;
                    else if (e === 1 || d === top + 1) t = SHINE;
                    else if (e === 3) t = LINE;
                    else if (e === 4) t = BASE;
                    put(u, d, t);
                }
            } else {                                                               // open slot crossed by rods
                const q = p - slab, len = per - slab;
                const rib = o.ribs && q % o.ribs < 2;
                for (let d = top; d < bot; d++) {
                    if (d === top || d === bot - 1) put(u, d, LINE);
                    else if (d === top + 1) put(u, d, DEEP);
                    else if (d === bot - 2) put(u, d, BASE);
                }
                rods.forEach(function (at, i) {
                    const y = mid + Math.round(high * at);
                    const pulse = o.glow != null && ((q / len - o.glow + i * 0.5 + 2) % 1) < 0.3;
                    put(u, y - 2, LINE); put(u, y - 1, GLOW_LO); put(u, y, pulse ? HOT : GLOW); put(u, y + 1, GLOW_LO); put(u, y + 2, LINE);
                });
                if (rib) for (let d = top + 1; d < bot - 1; d++) put(u, d, q % o.ribs === 0 ? BASE : SHADE);       // vertebrae
            }
        }
        for (let u0 = 0; u0 + slab <= L; u0 += per) {                              // glyph: ring, stem and bars
            const cx = u0 + Math.floor(slab / 2), r = Math.max(2, Math.min(slab, high) * 0.16 * o.glyph / 100);
            if (!o.glyph) continue;
            disc(put, cx, mid - r, r, r, function (x, y, d) { return d > 0.45 ? GLOW : LINE; });
            for (let d = mid; d <= Math.min(bot - 4, mid + r * 2); d++) { put(cx, d, GLOW); put(cx + 1, d, GLOW_LO); }
            for (let x = -Math.round(r); x <= r; x++) { put(cx + x, Math.round(mid + 1), GLOW); }
        }
    }
    function pirateCorner(put, w, h, bottom) {
        const n = Math.min(w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {                  // stepped pyramid block
            const e = Math.min(x, y, w - 1 - x, h - 1 - y);
            const step = Math.min(3, Math.floor(e / Math.max(3, Math.round(n * 0.1))));
            const k = e % Math.max(3, Math.round(n * 0.1));
            let t = [SHADE, MID, BASE, MID][step];
            if (e === 0 || (k === 0 && step < 3)) t = LINE;
            else if (k === 1 && step < 3) t = (bottom ? h - 1 - y : y) === e || x === e ? SHINE : DEEP;
            put(x, y, t);
        }
        const cx = (w - 1) / 2, cy = (h - 1) / 2, r = n * 0.2;
        disc(put, cx, cy, r + 2, r + 2, LINE);
        disc(put, cx, cy, r, r, function (x, y, d) { return d > 0.7 ? GLOW_LO : (d > 0.35 ? LINE : (d > 0.08 ? GLOW : HOT)); });
    }

    // ---------- VOIDBORN: mutant plant. Twisted stalks, toothed maws, eye pods, tendrils ----------
    function voidEdge(put, L, D, per, bottom, glow, o) {
        const bark = width(D, 0.16, o.case, 5), lip = o.bevel;
        const top = bark, bot = D - lip, high = bot - top, mid = top + high / 2;
        const TAU = Math.PI * 2;
        for (let u = 0; u < L; u++) {
            const p = u % per, w = p / per * TAU;
            // knotted outer bark, ragged towards the outside
            const ragged = Math.round(1.6 + 1.6 * Math.sin(w * 3) * Math.sin(w * 2 + 1));
            const end = bark + Math.round(1.5 * Math.sin(w * 4 + 2));
            for (let d = ragged; d <= end; d++) {
                const k = d - ragged;
                put(u, d, k === 0 || d === end ? LINE : (k === 1 ? (bottom ? DEEP : 8) : ((p + d * 3) % 11 < 2 ? DEEP : (k < 4 ? BASE : MID))));
            }
            // fleshy lip around the screen
            const lipTones = [LINE, MID, bottom ? 8 : BASE, bottom ? BASE : SHADE];
            for (let k = 0; k < lip; k++) put(u, D - 1 - k, k === lip - 1 ? LINE : lipTones[Math.min(3, Math.floor(k * 4 / (lip - 1)))]);
            // two twisting stalks
            [0, Math.PI].forEach(function (ph, i) {
                const y = mid + Math.sin(w + ph + 0.7 * wave(o.sway, i * 0.25)) * high * 0.32, r = Math.max(2, high * (i ? 0.09 : 0.14) * o.stalk / 100);
                if (!o.stalk) return;
                for (let k = -Math.ceil(r) - 1; k <= Math.ceil(r) + 1; k++) {
                    const f = k / r;
                    const t = Math.abs(f) > 1 ? LINE : (f < -0.45 ? (i ? 11 : 8) : (f < 0.3 ? (i ? 11 : BASE) : (i ? 10 : SHADE)));
                    if (Math.abs(k) <= r + 1) put(u, Math.round(y + k), t);
                }
            });
        }
        for (let u0 = 0; u0 + per <= L + per - 1; u0 += per) {
            if (o.maw) maw(put, u0 + per * 0.25, mid, Math.min(per * 0.14, high * 0.62) * o.maw / 100, high * 0.47 * Math.min(1, o.maw / 100), wave(o.bite, 0));
            if (o.eye) eyePod(put, u0 + per * 0.75, mid, Math.min(per * 0.1, high * 0.4) * o.eye / 100, high * 0.4 * o.eye / 100, glow);
            if (o.tendril) {
                tendril(put, u0 + per * 0.5, top, high * 0.8 * o.tendril / 100, 1, wave(o.sway, 0.2));
                tendril(put, u0 + per * 0.98, bot - 1, high * 0.7 * o.tendril / 100, -1, wave(o.sway, 0.7));
            }
        }
    }
    /** A flytrap maw: two toothed lobes, open in between. */
    function maw(put, cx, cy, rx, ry, bite) {
        const gap = Math.max(2, ry * (0.3 + 0.2 * bite));
        for (let x = -Math.ceil(rx); x <= rx; x++) {
            const k = 1 - (x * x) / (rx * rx);
            if (k <= 0) continue;
            const half = Math.round(ry * Math.sqrt(k)), open = Math.round(gap * Math.sqrt(k));
            for (let y = -half; y <= half; y++) {
                const a = Math.abs(y);
                let t;
                if (a >= half) t = LINE;
                else if (a > open + 2) t = y < 0 ? (a >= half - 2 ? 8 : BASE) : (a >= half - 2 ? SHADE : MID);
                else if (a > open) t = 10;
                else if (a > open - 1) t = LINE;
                else t = DEEP;                                                     // throat
                const tooth = ((Math.round(cx + x) % 5) + 5) % 5;                  // interlocking teeth
                if (a <= open && a > open - 4 && tooth < (y < 0 ? 3 - (open - a) : 0)) t = 12;
                if (a <= open && a > open - 4 && y >= 0 && tooth > 1 + (open - a)) t = 12;
                put(Math.round(cx + x), Math.round(cy + y), t);
            }
        }
    }
    function eyePod(put, cx, cy, rx, ry, glow) {
        const look = Math.round(rx * 0.28 * wave(glow, 0));
        disc(put, cx, cy, rx + 2, ry + 2, LINE);
        disc(put, cx, cy, rx + 1, ry + 1, function (x, y) { return x + y < -0.5 ? 8 : (x + y > 0.6 ? SHADE : BASE); });
        disc(put, cx, cy, rx * 0.68, ry * 0.68, function (x, y, d) { return d > 0.75 ? GLOW_LO : (x + y < -0.6 || d < 0.12 + 0.1 * wave(glow, 0.25) ? HOT : GLOW); });
        disc(put, cx + look, cy, Math.max(1, rx * 0.16), ry * 0.56, LINE);                // slit pupil
    }
    function tendril(put, x, y, len, dir, curl) {
        let a = dir * Math.PI / 2;
        for (let i = 0; i < len * 1.7; i++) {
            x += Math.cos(a); y += Math.sin(a) * 0.9;
            a += 0.06 + i / (len * 1.7) * (0.22 + 0.07 * curl);                                    // curls tighter towards its tip
            const thick = i < len * 0.6 ? 3 : 2;
            for (let k = 0; k < thick; k++) put(Math.round(x) + k, Math.round(y), k === 0 ? 7 : 11);
            put(Math.round(x) + thick, Math.round(y), LINE);
        }
    }
    function voidCorner(put, w, h, bottom, glow) {
        const n = Math.min(w, h), cx = (w - 1) / 2, cy = (h - 1) / 2;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {                  // knotted bulb, ragged outside
            const ang = Math.atan2(y - cy, x - cx);
            const d = Math.pow(Math.pow(Math.abs(x - cx) / (w / 2), 4) + Math.pow(Math.abs(y - cy) / (h / 2), 4), 0.25)
                + 0.06 * Math.sin(ang * 7);
            const near = Math.min(w - 1 - x, h - 1 - y);
            if (d > 1.04 && near > 4) continue;
            let t = (x + y * 2) % 13 < 2 ? DEEP : MID;
            if (d > 0.93) t = LINE;
            else if (d > 0.84) t = x + y < cx + cy ? 8 : SHADE;
            else if (d > 0.6) t = (Math.round(ang * 5) % 2) ? BASE : MID;
            put(x, y, t);
        }
        eyePod(put, Math.round(cx), Math.round(cy), n * 0.22, n * 0.22, glow);
        for (let i = 0; i < 6; i++) {                                              // thorns
            const a = Math.PI * (0.9 + i * 0.14), r = n * 0.4;
            for (let k = 0; k < n * 0.14; k++) put(Math.round(cx + Math.cos(a) * (r - k)), Math.round(cy + Math.sin(a) * (r - k)), k < 3 ? 12 : SHINE);
        }
    }

    const STYLES = {
        kronax: { edge: kronaxEdge, corner: kronaxCorner, ratio: 2.6 },
        pirate: { edge: pirateEdge, corner: pirateCorner, ratio: 2.8 },
        voidborn: { edge: voidEdge, corner: voidCorner, ratio: 3.6 }
    };

    /**
     * geo: {g, cH, cT, cB, d0H, d0T, d0B, iH, iT, iB, perH, perV}: grid, corner sizes, first visible cell and INNER
     * line per side, repeating wall length. glow 0..1 is the animation phase. set(x, y, tone) paints one cell.
     */
    function draw(id, set, geo, phases, opts) {
        const st = STYLES[id], g = geo.g, o = settingsOf(id, opts);
        Object.assign(o, { glow: null, sway: null, bite: null }, phases);
        const glow = o.glow;
        const side = function (from, to) { return { from: from, D: Math.max(14, to - from) }; };
        const H = side(geo.d0H, geo.iH), T = side(geo.d0T, geo.iT), B = side(geo.d0B, geo.iB);
        const period = function (L, D) { return L / Math.max(1, Math.round(L / (D * st.ratio * o.length / 100))); };
        const edge = function (s, len, wall, bottom, map) {
            const per = Math.max(8, Math.round(period(wall > 8 ? wall : len, s.D)));
            const off = Math.round(per * o.shift / 100);               // shifts the pattern along the wall
            st.edge(function (u, d, t) { const x = u - off; if (x >= 0 && x < len && d >= 0 && d < s.D) map(x, s.from + d, t); }, len + off, s.D, per, bottom, glow, o);
        };
        const lx = g - 2 * geo.cH, ly = g - geo.cT - geo.cB;
        edge(T, lx, geo.perH, false, function (u, d, t) { set(geo.cH + u, d, t); });
        edge(B, lx, geo.perH, true, function (u, d, t) { set(geo.cH + u, g - 1 - d, t); });
        edge(H, ly, geo.perV, false, function (u, d, t) { set(d, geo.cT + u, t); set(g - 1 - d, geo.cT + u, t); });
        [[T, false], [B, true]].forEach(function (c) {
            const V = c[0], bottom = c[1];
            st.corner(function (x, y, t) {
                if (x < 0 || y < 0 || x >= H.D || y >= V.D) return;
                const X = H.from + x, Y = bottom ? g - 1 - (V.from + y) : V.from + y;
                set(X, Y, t);
                set(g - 1 - X, Y, t);
            }, H.D, V.D, bottom, glow);
        });
    }

    window.vfBezelStyles = { PALETTES: PALETTES, DEFS: DEFS, has: function (id) { return !!STYLES[id]; }, draw: draw };
})();
