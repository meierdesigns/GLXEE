"use strict";

// Generative "physical object" look for inventory items: every part gets a seeded, pixel-shaded metal
// casing (bevel, rivets, vents / label plate / hazard stripe / pipes, scratches, cast shadow) with a
// recessed socket the part icon sits in. Same id -> same item, always.
const physicalItem = (() => {
    const PX = 2; // one object pixel = 2 screen px
    const cache = new Map();

    const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
    const rngOf = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const rgbOf = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); const n = m ? parseInt(m[1], 16) : 0xc88bff; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const css = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a == null ? 1 : a})`;

    /** Faction that prefers this part (weapons via affinity; abilities via config.faction). */
    function preferredFaction(kind, id) {
        const defId = String(id || '').replace(/#\d+$/, '').toLowerCase().replace(/[\s-]+/g, '_');
        if (kind === 'weapon' && typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeaponPreferredFaction) {
            return weaponConfigManager.getWeaponPreferredFaction(defId);
        }
        if (typeof abilityConfigManager !== 'undefined') {
            const a = (abilityConfigManager.getAbility && abilityConfigManager.getAbility(defId))
                || (abilityConfigManager.configs && abilityConfigManager.configs[defId]);
            if (a && a.faction) return String(a.faction).toLowerCase();
        }
        return null;
    }

    /** Accent / UI color for a part — weapon family tint or faction accent. */
    function partColor(kind, id, fallback) {
        const defId = String(id || '').replace(/#\d+$/, '');
        if (kind === 'weapon' && typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeaponUiColor) {
            const c = weaponConfigManager.getWeaponUiColor(defId);
            if (c) return c;
        }
        const fid = preferredFaction(kind, defId);
        if (fid && typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle) {
            const s = factionShipStyles.getFactionStyle(fid);
            if (s && s.accent) return s.accent;
        }
        return fallback;
    }

    /** Slot chrome / BG color — an EMPTY weapon slot is category red; a slotted part uses its own part color. */
    function slotColor(kind, id, fallback) {
        if (kind === 'weapon' && !id) {
            const kc = (typeof iconRenderer !== 'undefined' && iconRenderer.getModuleKindColor)
                ? iconRenderer.getModuleKindColor('weapon') : null;
            return kc || fallback || '#ff6a4a';
        }
        return partColor(kind, id, fallback) || fallback;
    }

    /** Erase every connected pixel group smaller than a few cells. */
    function dropCrumbs(g, cw, ch) {
        const img = g.getImageData(0, 0, cw, ch), a = img.data, seen = new Uint8Array(cw * ch);
        for (let start = 0; start < cw * ch; start++) {
            if (seen[start] || !a[start * 4 + 3]) continue;
            const group = [start];
            seen[start] = 1;
            for (let i = 0; i < group.length; i++) {
                const x = group[i] % cw, y = Math.floor(group[i] / cw);
                [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].forEach(([nx, ny]) => {
                    const n = ny * cw + nx;
                    if (nx < 0 || ny < 0 || nx >= cw || ny >= ch || seen[n] || !a[n * 4 + 3]) return;
                    seen[n] = 1;
                    group.push(n);
                });
            }
            if (group.length < 12) group.forEach((p) => { a[p * 4 + 3] = 0; });
        }
        g.putImageData(img, 0, 0);
    }

    // Per-part drawing settings of the clean icons (GrafikRen STYLE card), factors with 1 = as designed.
    const LOOK_KEY = 'vf_item_look_v1';
    const LOOK_DEFAULTS = { width: 1, length: 1, faction: 1, tint: 1, bright: 1, outline: 1, details: 1 };
    let lookStore = null;
    function lookOf(kind, id) {
        if (!lookStore) {
            try { lookStore = JSON.parse(localStorage.getItem(LOOK_KEY) || '{}') || {}; } catch (e) { lookStore = {}; }
        }
        return Object.assign({}, LOOK_DEFAULTS, lookStore[kind + ':' + String(id || '').replace(/#\d+$/, '')]);
    }
    /** Store one value; name null resets the part. */
    function setLook(kind, id, name, value) {
        lookOf(kind, id);
        const key = kind + ':' + String(id || '').replace(/#\d+$/, '');
        if (name == null) delete lookStore[key];
        else (lookStore[key] || (lookStore[key] = {}))[name] = value;
        try { localStorage.setItem(LOOK_KEY, JSON.stringify(lookStore)); } catch (e) { /* storage unavailable */ }
    }

    /** Stretch around the mirror axis / the bottom edge and set the brightness. */
    function reshape(g, cw, ch, axis, bottom, look) {
        const img = g.getImageData(0, 0, cw, ch), src = new Uint8ClampedArray(img.data), a = img.data;
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
            const sx = Math.floor(axis + (x + 0.5 - axis) / look.width), sy = Math.floor(bottom + (y + 0.5 - bottom) / look.length);
            const to = (y * cw + x) * 4, from = (sy * cw + sx) * 4;
            const inside = sx >= 0 && sy >= 0 && sx < cw && sy < ch;
            for (let k = 0; k < 3; k++) a[to + k] = inside ? src[from + k] * look.bright : 0;
            a[to + 3] = inside ? src[from + 3] : 0;
        }
        g.putImageData(img, 0, 0);
    }

    /** Mirror everything left of the axis (a pixel boundary) onto the right side. */
    function mirrorLeftHalf(g, cw, ch, axis) {
        const img = g.getImageData(0, 0, cw, ch), a = img.data;
        for (let y = 0; y < ch; y++) for (let x = axis; x < cw; x++) {
            const from = 2 * axis - 1 - x, to = (y * cw + x) * 4;
            for (let k = 0; k < 4; k++) a[to + k] = from < 0 ? 0 : a[(y * cw + from) * 4 + k];
        }
        g.putImageData(img, 0, 0);
    }

    /** One dark contour around the whole silhouette (not around every single part). */
    function outlineSilhouette(g, cw, ch, strength) {
        const img = g.getImageData(0, 0, cw, ch), a = img.data, ring = [];
        const solidAt = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && a[(y * cw + x) * 4 + 3] > 40;
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
            if (!solidAt(x, y) && (solidAt(x - 1, y) || solidAt(x + 1, y) || solidAt(x, y - 1) || solidAt(x, y + 1))) ring.push((y * cw + x) * 4);
        }
        ring.forEach((p) => { a[p] = 5; a[p + 1] = 6; a[p + 2] = 10; a[p + 3] = Math.round(255 * (strength == null ? 1 : strength)); });
        g.putImageData(img, 0, 0);
    }

    function render(kind, id, w, h, color, opts) {
        const plain = !!(opts && opts.plain);
        const defId = String(id || '').replace(/#\d+$/, '').toLowerCase().replace(/[\s-]+/g, '_');
        const fid = preferredFaction(kind, defId);
        const look = opts && opts.clean ? lookOf(kind, id) : LOOK_DEFAULTS;
        const cw = Math.max(8, Math.round(w / PX)), ch = Math.max(8, Math.round(h / PX));
        const cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        const g = cv.getContext('2d');
        const rnd = rngOf(hash(kind + ':' + defId));
        const kc = rgbOf(color), K = mix(kc, [255, 255, 255], 0.15);
        const OUT = [5, 6, 10];
        const dot = (x, y, c, a) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= cw || y >= ch) return; g.fillStyle = css(c, a); g.fillRect(x, y, 1, 1); };
        const rect = (x, y, rw, rh, c, a) => { g.fillStyle = css(c === OUT ? seam : c, a); g.fillRect(Math.round(x), Math.round(y), Math.round(rw), Math.round(rh)); };
        const q = (v, n) => Math.round(v * n) / n;
        // Material biased toward the preferred faction's metal, then the part tint.
        const factionBase = {
            terran: [110, 128, 158], kronax: [148, 96, 78], voidborn: [120, 88, 140],
            pirate: [138, 118, 72], machine: [78, 132, 112]
        }[fid] || null;
        const kindBase = { weapon: [128, 134, 148], defense: [104, 128, 160], energy: [150, 122, 96], ability: [112, 96, 150] }[kind] || [120, 124, 140];
        const mat = mix(mix(kindBase, factionBase || kindBase, factionBase ? Math.min(1, 0.55 * look.faction) : 0), kc, Math.min(1, (0.28 + rnd() * 0.1) * look.tint));
        const shade = (m, v) => (v >= 0.5 ? mix(m, [255, 255, 255], (v - 0.5) * 0.9) : mix(m, [8, 9, 16], (0.5 - v) * 1.1));
        // Clean icons: inner edges and seams stay a darker metal; near-black ones read as gaps that break the part up.
        const seam = opts && opts.clean ? mix(mat, OUT, 0.4) : OUT;
        const solid = (x, y, rw, rh, m, fn, cut) => {
            for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) {
                if (cut && ((i < cut || i >= rw - cut) && (j < cut || j >= rh - cut)) && (i + j < cut || (rw - 1 - i) + j < cut || i + (rh - 1 - j) < cut || (rw - 1 - i) + (rh - 1 - j) < cut)) continue;
                // clean: shapes built from 1px slices (funnels, claws) would be ALL edge = solid black; outline only their ends.
                const slice = rh === 1 && !!(opts && opts.clean);
                const edge = slice ? (rw > 2 && (i === 0 || i === rw - 1)) : (i === 0 || j === 0 || i === rw - 1 || j === rh - 1);
                dot(x + i, y + j, edge ? seam : shade(m, q(fn(i / (rw - 1 || 1), j / (rh - 1 || 1)), 5)));
            }
        };
        const cylV = (u) => 1 - Math.abs(u - 0.32) * 1.5;
        const plane = (u, v) => 0.78 - (u * 0.4 + v * 0.45);
        const circle = (cx0, cy0, r, c) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 0.5) dot(cx0 + x, cy0 + y, c); };
        const glowCore = (cx0, cy0, r) => { circle(cx0, cy0, r + 1, OUT); circle(cx0, cy0, r, mix(kc, [0, 0, 0], 0.35)); circle(cx0, cy0, Math.max(1, r - 1), kc); circle(cx0, cy0, Math.max(0, r - 2), mix(kc, [255, 255, 255], 0.75)); };
        const rivet = (x, y) => { dot(x, y, shade(mat, 0.2)); dot(x - 1, y - 1, shade(mat, 0.95), 0.8); };
        const muzzle = (x, y, ww) => { solid(x - 1, y, ww + 2, 3, shade(mat, 0.62), (u, v) => cylV(u) - v * 0.1); rect(x + 2, y + 1, Math.max(1, ww - 4), 1, [3, 3, 6]); };

        const mx = 2, my = 2, bw = cw - mx * 2 - 1, bh = ch - my * 2 - 1;
        // The casing is a faction-shaped piece of hardware, not a square tile.
        // Clip the whole render to a different silhouette for each faction; this
        // keeps the icon readable while giving each family its own outer profile.
        const x0 = mx, y0 = my, x1 = cw - mx, y1 = ch - my, mid = Math.floor((y0 + y1) / 2);
        g.beginPath();
        if (fid === 'kronax') {
            g.moveTo(x0 + 3, y0); g.lineTo(x1 - 4, y0); g.lineTo(x1, y0 + 4);
            g.lineTo(x1 - 2, mid - 5); g.lineTo(x1, mid); g.lineTo(x1 - 2, mid + 5);
            g.lineTo(x1, y1 - 4); g.lineTo(x1 - 4, y1); g.lineTo(x0 + 3, y1);
            g.lineTo(x0, y1 - 4); g.lineTo(x0 + 2, mid + 4); g.lineTo(x0, mid);
            g.lineTo(x0 + 2, mid - 4); g.lineTo(x0, y0 + 4);
        } else if (fid === 'voidborn') {
            g.moveTo(x0 + 4, y0); g.lineTo(x1 - 4, y0); g.quadraticCurveTo(x1, y0, x1, y0 + 4);
            g.lineTo(x1, y1 - 4); g.quadraticCurveTo(x1, y1, x1 - 4, y1);
            g.lineTo(x0 + 4, y1); g.quadraticCurveTo(x0, y1, x0, y1 - 4);
            g.lineTo(x0, y0 + 4); g.quadraticCurveTo(x0, y0, x0 + 4, y0);
        } else if (fid === 'pirate') {
            g.moveTo(x0, y0 + 2); g.lineTo(x1 - 5, y0); g.lineTo(x1, y0 + 5);
            g.lineTo(x1 - 1, y1 - 2); g.lineTo(x1 - 5, y1); g.lineTo(x0 + 3, y1 - 1);
            g.lineTo(x0, y1 - 5);
        } else if (fid === 'machine') {
            g.moveTo(x0 + 2, y0); g.lineTo(x1 - 2, y0); g.lineTo(x1, y0 + 2);
            g.lineTo(x1, y1 - 2); g.lineTo(x1 - 2, y1); g.lineTo(x0 + 2, y1);
            g.lineTo(x0, y1 - 2); g.lineTo(x0, y0 + 2);
        } else {
            g.moveTo(x0 + 3, y0); g.lineTo(x1 - 3, y0); g.lineTo(x1, y0 + 3);
            g.lineTo(x1, y1 - 3); g.lineTo(x1 - 3, y1); g.lineTo(x0 + 3, y1);
            g.lineTo(x0, y1 - 3); g.lineTo(x0, y0 + 3);
        }
        g.closePath(); g.clip();
        if (!(opts && opts.clean)) for (let x = mx + 2; x < mx + bw; x++) for (let y = my + bh - 2; y <= my + bh + 1; y++) dot(x, y, [0, 0, 0], 0.5);   // drop shadow
        const cx = Math.floor(cw / 2);

        // The part's own motif as raised metal inside the box x, y, w × h.
        const table = window.vfItemGlyphs;
        const base = defId.replace(/_[ml]$/, '').replace(/^energy_core(_.*)?$/, 'energy');
        const glyph = table && (table.G[base] || table.G[table.ALIAS[base]]);
        const relief = (x, y, w, h) => {
            const rows = glyph.split('/');
            while (rows.length && !/[#o-]/.test(rows[rows.length - 1])) rows.pop();
            const cells = (dx, dy, paint) => rows.forEach((row, j) => [...row.slice(0, 12)].forEach((ch, i) => {
                if (ch === '.') return;
                const px = Math.round(x + i * w / 12), py = Math.round(y + j * h / rows.length);
                paint(ch, px + dx, py + dy, Math.max(1, Math.round(x + (i + 1) * w / 12) - px), Math.max(1, Math.round(y + (j + 1) * h / rows.length) - py));
            }));
            cells(1, 1, (ch, px, py, pw, ph) => rect(px, py, pw, ph, [3, 3, 6], 0.85));
            cells(0, 0, (ch, px, py, pw, ph) => {
                const tone = ch === 'o' ? mix(kc, [255, 255, 255], 0.65) : ch === '-' ? mix(mat, [8, 9, 16], 0.35) : mix(mat, kc, 0.6);
                rect(px, py, pw, ph, tone);
                rect(px, py, pw, 1, mix(tone, [255, 255, 255], 0.35));
            });
        };

        if (kind === 'weapon') {
            const top = my + 1, brTop = my + Math.round(bh * (fid === 'machine' ? 0.48 : 0.55));
            const breech = () => {
                const bx = mx + 1, bwd = bw - 2, bht = my + bh - brTop - 1;
                if (fid === 'kronax') {
                    solid(bx + 2, brTop, bwd - 4, bht, shade(mat, 0.42), plane, 1);
                    // Forward claws on the breech.
                    for (let i = 0; i < 3; i++) {
                        rect(bx, brTop + 1 + i, 2, 1, shade(mat, 0.3));
                        rect(bx + bwd - 2, brTop + 1 + i, 2, 1, shade(mat, 0.3));
                    }
                    rect(bx + 3, brTop + 2, bwd - 6, 1, K);
                } else if (fid === 'pirate') {
                    solid(bx, brTop, bwd - 1, bht, shade(mat, 0.4), plane, 1);
                    solid(bx + Math.floor(bwd * 0.55), brTop + 1, Math.floor(bwd * 0.4), Math.max(2, bht - 3), shade(mat, 0.55), plane);
                    rivet(bx + 1, brTop + 2); rivet(bx + bwd - 4, brTop + bht - 3);
                    rect(bx + 2, brTop + 3, bwd - 7, 1, mix(kc, [40, 30, 10], 0.3));
                } else if (fid === 'voidborn') {
                    solid(bx + 1, brTop, bwd - 2, bht, mix(mat, kc, 0.2), plane, 2);
                    const r = Math.max(2, Math.round(Math.min(bwd, bht) * 0.28));
                    if (!plain) glowCore(cx, brTop + Math.floor(bht / 2), r);
                    else circle(cx, brTop + Math.floor(bht / 2), r, mix(kc, [0, 0, 0], 0.25));
                } else if (fid === 'machine') {
                    solid(bx, brTop, bwd, bht, shade(mat, 0.48), plane, 0);
                    for (let yy = brTop + 2; yy < brTop + bht - 2; yy += 2) rect(bx + 2, yy, bwd - 4, 1, K, 0.55);
                    rect(bx + 1, brTop + 1, 1, bht - 2, OUT); rect(bx + bwd - 2, brTop + 1, 1, bht - 2, OUT);
                } else {
                    // Terran modular block.
                    solid(bx, brTop, bwd, bht, shade(mat, 0.46), plane, 2);
                    solid(bx + 2, brTop + 2, bwd - 4, Math.max(3, bht - 5), mat, (u, v) => plane(u, v) + 0.05);
                    rect(bx + 3, brTop + 3, bwd - 6, 1, K);
                    rivet(bx + 2, brTop + bht - 3); rivet(bx + bwd - 3, brTop + bht - 3);
                }
            };
            const drawBarrel = (x, bwid, lenTop) => {
                solid(x, lenTop + 2, bwid, brTop - lenTop, mat, (u) => cylV(u));
                muzzle(x, lenTop, bwid);
            };
            // Per-weapon silhouette (matches affinity family).
            if (defId === 'laser_twin' || defId === 'rapid') {
                const bwid = Math.max(3, Math.round(bw * 0.22));
                drawBarrel(cx - bwid - 1, bwid, top);
                drawBarrel(cx + 1, bwid, top);
            } else if (defId === 'railgun' || defId === 'pierce') {
                const bwid = Math.max(3, Math.round(bw * 0.18));
                drawBarrel(cx - Math.floor(bwid / 2), bwid, top);
                const finW = Math.max(5, Math.round(bw * 0.55));
                for (let r = 0; r < 3; r++) rect(cx - Math.floor(finW / 2), top + 4 + r * Math.max(3, Math.round(bh * 0.12)), finW, 1, OUT, 0.5);
            } else if (defId === 'spread' || defId === 'burst') {
                // Three barrels side by side on one yoke: spread = outer ones shorter, burst = all level.
                const bwid = Math.max(3, Math.round(bw * 0.18));
                const step = bwid + 2;
                [-1, 0, 1].forEach((d) => {
                    const drop = defId === 'spread' && d ? 3 : 0;
                    drawBarrel(cx - Math.floor(bwid / 2) + d * step, bwid, top + drop);
                    rect(cx - Math.floor(bwid / 2) + d * step, top + drop, bwid, 1, kc, 0.9);
                });
                solid(cx - step - Math.floor(bwid / 2) - 1, brTop - 3, step * 2 + bwid + 2, 3, shade(mat, 0.5), plane);
            } else if (defId === 'spike_burst') {
                // Three pointed spikes, the middle one longest.
                const sw = Math.max(3, Math.round(bw * 0.18));
                [-1, 0, 1].forEach((d) => {
                    const x = cx - Math.floor(sw / 2) + d * (sw + 2);
                    const y = top + (d ? 3 : 0);
                    solid(x, y + 3, sw, brTop - y - 3, mat, (u) => cylV(u));
                    rect(x + Math.floor(sw / 2), y, 1, 2, kc);
                    rect(x + Math.floor(sw / 2) - 1, y + 2, 3, 1, kc, 0.85);
                });
                solid(cx - sw - 2 - Math.floor(sw / 2) - 1, brTop - 3, (sw + 2) * 2 + sw + 2, 3, shade(mat, 0.5), plane);
            } else if (defId === 'claw_beam') {
                // One solid barrel with two straight prongs, joined by a crossbar (no wavy free-standing claws).
                const bwid = Math.max(5, Math.round(bw * 0.28));
                const pw = Math.max(3, Math.round(bw * 0.14));
                const off = Math.floor(bwid / 2) + 2;
                const barY = brTop - 4;
                drawBarrel(cx - Math.floor(bwid / 2), bwid, top);
                solid(cx - off - pw, top + 3, pw, brTop - top - 3, mat, (u) => cylV(u));
                solid(cx + off, top + 3, pw, brTop - top - 3, mat, (u) => cylV(u));
                solid(cx - off - pw, barY, (off + pw) * 2, 4, shade(mat, 0.5), plane);
                rect(cx - off - pw, top + 3, pw, 2, kc, 0.9);
                rect(cx + off, top + 3, pw, 2, kc, 0.9);
                rect(cx - 1, top + 3, 2, barY - top - 3, kc, 0.8);
            } else if (defId === 'plasma') {
                const bwid = Math.max(5, Math.round(bw * 0.4));
                solid(cx - Math.floor(bwid / 2), top + Math.round(bh * 0.18), bwid, brTop - top - Math.round(bh * 0.18), mat, (u) => cylV(u));
                for (let r = 0; r < 3; r++) rect(cx - Math.floor(bwid / 2) + 1, top + Math.round(bh * 0.28) + r * 3, bwid - 2, 1, kc, 0.75);
                if (!plain) glowCore(cx, top + Math.round(bh * 0.14), Math.max(2, Math.round(bw * 0.18)));
                else circle(cx, top + Math.round(bh * 0.14), Math.max(2, Math.round(bw * 0.16)), kc);
            } else if (defId === 'missile') {
                const tubes = 3, tw = Math.max(2, Math.round(bw * 0.2));
                const total = tubes * tw + (tubes - 1);
                let x0 = cx - Math.floor(total / 2);
                for (let i = 0; i < tubes; i++) {
                    solid(x0, top + 2, tw, brTop - top - 2, mat, (u) => cylV(u));
                    rect(x0, top, tw, 2, kc, 0.85);
                    rect(x0, top + Math.round((brTop - top) * 0.45), tw, 1, OUT, 0.5);
                    x0 += tw + 1;
                }
            } else if (defId === 'wave') {
                // Wave emitter: barrel with curved wavefronts, widest at the muzzle.
                const bwid = Math.max(4, Math.round(bw * 0.24));
                solid(cx - Math.floor(bwid / 2), top + 1, bwid, brTop - top - 1, mat, (u) => cylV(u));
                const arcs = brTop - top >= 14 ? 3 : 2;
                for (let i = 0; i < arcs; i++) {
                    const half = Math.max(4, Math.round(bw * (0.42 - i * 0.09)));
                    const y = top + i * 4;
                    const tone = mix(kc, [0, 0, 0], i * 0.18);
                    rect(cx - half + 2, y, half * 2 - 4, 2, tone);
                    rect(cx - half, y + 1, 3, 2, tone);
                    rect(cx + half - 3, y + 1, 3, 2, tone);
                }
            } else if (defId === 'nova') {
                // Barrel carrying a charged core in an open fork.
                const bwid = Math.max(4, Math.round(bw * 0.24));
                const r = Math.max(2, Math.round(bw * 0.16));
                const cyTop = top + r + 1;
                solid(cx - Math.floor(bwid / 2), cyTop, bwid, brTop - cyTop, mat, (u) => cylV(u));
                solid(cx - r - 3, top + 1, 3, r * 2 + 3, mat, (u) => cylV(u));
                solid(cx + r + 1, top + 1, 3, r * 2 + 3, mat, (u) => cylV(u));
                solid(cx - r - 3, top + r * 2 + 2, r * 2 + 7, 2, shade(mat, 0.5), plane);
                circle(cx, cyTop, r, kc);
                circle(cx, cyTop, Math.max(1, r - 2), mix(kc, [255, 255, 255], 0.7));
            } else if (defId === 'ion') {
                const bwid = Math.max(3, Math.round(bw * 0.2));
                drawBarrel(cx - Math.floor(bwid / 2), bwid, top);
                const ringW = Math.max(5, Math.round(bw * 0.55));
                for (let r = 0; r < 3; r++) rect(cx - Math.floor(ringW / 2), top + 5 + r * Math.max(3, Math.round(bh * 0.1)), ringW, 1, kc, 0.7);
            } else if (glyph && defId.replace(/_[ml]$/, '') !== 'laser') {
                // Guns without a hand-drawn shape wear their own outline.
                const gw = Math.max(12, Math.round(bw * 0.7));
                relief(cx - Math.floor(gw / 2), top, gw, brTop - top + 2);
            } else {
                // laser default — long emitter + cooling fins
                const bwid = Math.max(4, Math.round(bw * 0.3));
                drawBarrel(cx - Math.floor(bwid / 2), bwid, top);
                const finW = Math.max(5, Math.round(bw * 0.5));
                for (let r = 0; r < 3; r++) rect(cx - Math.floor(finW / 2), top + Math.round(bh * 0.28) + r * 3, finW, 1, OUT, 0.45);
            }
            // Faction dressing on the barrel, whatever its shape. Everything starts at the outermost pixel
            // of its row, so nothing floats free.
            const span = (y) => {
                const row = g.getImageData(0, y, cw, 1).data;
                let l = -1, r = -1;
                for (let x = 0; x < cw; x++) if (row[x * 4 + 3] > 40) { if (l < 0) l = x; r = x; }
                return l < 0 ? null : { l: l, r: r };
            };
            const len = brTop - top;
            const at = (k) => top + Math.round(len * k);
            const dress = look.details ? fid : null;
            if (dress === 'kronax') {
                // Hooked blades pointing forward.
                const blade = shade([176, 70, 48], 0.55), tip = [255, 150, 90];
                [at(0.38), at(0.72)].forEach((y) => {
                    const e = span(y);
                    if (!e) return;
                    for (let i = 0; i < 3; i++) {
                        rect(e.l - 3 + i, y - 2 + i, 3 - i, 1, i ? blade : tip);
                        rect(e.r + 1, y - 2 + i, 3 - i, 1, i ? blade : tip);
                    }
                    rect(e.l - 1, y + 1, 1, 1, blade); rect(e.r + 1, y + 1, 1, 1, blade);
                });
            } else if (dress === 'voidborn') {
                // Rounded organic bulbs with a glowing node.
                const skin = mix([128, 88, 168], kc, 0.2), y0 = at(0.55), e = span(y0);
                if (e && defId !== 'wave' && defId !== 'nova') {
                    [1, 2, 3, 3, 2, 1].forEach((out, i) => {
                        rect(e.l - out, y0 - 3 + i, out + 1, 1, shade(skin, 0.62 - i * 0.05));
                        rect(e.r, y0 - 3 + i, out + 1, 1, shade(skin, 0.5 - i * 0.05));
                    });
                    circle(cx, y0, 2, [95, 240, 208]);
                    dot(cx - 1, y0 - 1, [235, 255, 250]);
                }
            } else if (dress === 'pirate') {
                // Strapped-on side pipes with brass bands (mirrored with the rest of the gun).
                const e = span(at(0.7));
                if (e) {
                    const px0 = Math.max(mx, e.l - 3);
                    solid(px0, at(0.3), 3, brTop - at(0.3), [138, 106, 62], (u) => cylV(u));
                    [at(0.45), at(0.78)].forEach((y) => rect(px0, y, cx - px0, 2, [216, 176, 72]));
                    dot(e.l, at(0.45), [90, 60, 20]); dot(e.l, at(0.78), [90, 60, 20]);
                }
            } else if (dress === 'machine') {
                // Stacked square cooling blocks with status diodes.
                [0.3, 0.55, 0.8].forEach((k) => {
                    const y = at(k), e = span(y);
                    if (!e) return;
                    solid(e.l - 2, y, e.r - e.l + 5, 3, [74, 112, 104], plane);
                    dot(e.l - 1, y + 1, [124, 255, 106]); dot(e.r + 1, y + 1, [124, 255, 106]);
                });
            } else if (dress === 'terran') {
                // Clean modular collars with a blue-white service stripe.
                [0.42, 0.74].forEach((k) => {
                    const y = at(k), e = span(y);
                    if (!e) return;
                    solid(e.l - 1, y, e.r - e.l + 3, 4, [128, 150, 184], plane);
                    rect(e.l, y + 1, e.r - e.l + 1, 1, [210, 232, 255]);
                });
            }
            breech();
        } else if (kind === 'defense') {
            const isArmor = /armor|carapace|plating/.test(defId);
            const isShield = /shield|shell|barrier/.test(defId);
            if (fid === 'kronax' || /carapace|reflex|spike/.test(defId)) {
                // Serrated plate / claw shell.
                solid(mx + 1, my + 1, bw - 2, bh - 2, shade(mat, 0.48), plane, 1);
                for (let i = 0; i < 4; i++) {
                    const y = my + 2 + i * Math.max(2, Math.round(bh / 5));
                    rect(mx, y, 2, 1, shade(mat, 0.25));
                    rect(mx + bw - 2, y, 2, 1, shade(mat, 0.25));
                }
                if (!plain && isShield) glowCore(cx, my + Math.floor(bh / 2), Math.max(2, Math.round(Math.min(bw, bh) * 0.18)));
            } else if (fid === 'voidborn') {
                const r = Math.max(3, Math.round(Math.min(bw, bh) * 0.42));
                for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
                    const d = Math.hypot(x, y);
                    if (d > r || d < r * 0.45) continue;
                    dot(cx + x, my + Math.floor(bh / 2) + y, d > r - 1 ? OUT : shade(mix(mat, kc, 0.4), 0.55 + (1 - d / r) * 0.3));
                }
                if (!plain) glowCore(cx, my + Math.floor(bh / 2), Math.max(2, Math.round(r * 0.35)));
            } else if (fid === 'machine') {
                solid(mx, my, bw, bh, shade(mat, 0.5), plane, 0);
                for (let y = my + 2; y < my + bh - 2; y += 2) rect(mx + 2, y, bw - 4, 1, K, 0.4);
                rect(mx + 1, my + 1, bw - 2, 1, OUT); rect(mx + 1, my + bh - 2, bw - 2, 1, OUT);
                if (!plain) glowCore(cx, my + Math.floor(bh / 2), Math.max(2, Math.round(Math.min(bw, bh) * 0.16)));
            } else if (fid === 'pirate') {
                solid(mx, my + 1, bw - 1, bh - 2, shade(mat, 0.45), plane, 1);
                solid(mx + Math.floor(bw * 0.5), my, Math.ceil(bw * 0.5), Math.floor(bh * 0.55), shade(mat, 0.58), plane);
                rivet(mx + 2, my + 2); rivet(mx + bw - 4, my + bh - 4); rivet(mx + 3, my + bh - 5);
            } else if (isArmor) {
                solid(mx, my, bw, bh, shade(mat, 0.5), plane, Math.max(2, Math.round(Math.min(bw, bh) * 0.15)));
                solid(mx + 2, my + 2, bw - 4, bh - 4, mat, (u, v) => plane(u, v) + 0.06, 1);
                for (let i = 0; i < 3; i++) rect(mx + 4, my + 4 + i * 2, bw - 8, 1, OUT, 0.35);
                [[mx + 3, my + 3], [mx + bw - 4, my + 3], [mx + 3, my + bh - 4], [mx + bw - 4, my + bh - 4]].forEach(([x, y]) => rivet(x, y));
            } else {
                // Terran / generic energy shield hex.
                solid(mx + 1, my + 1, bw - 2, bh - 2, shade(mat, 0.5), plane, Math.max(2, Math.round(Math.min(bw, bh) * 0.22)));
                const r = Math.max(2, Math.round(Math.min(bw, bh) * 0.22));
                if (!plain) glowCore(cx, my + Math.floor(bh / 2), r);
                [[mx + 3, my + 3], [mx + bw - 4, my + 3], [mx + 3, my + bh - 4], [mx + bw - 4, my + bh - 4]].forEach(([x, y]) => rivet(x, y));
            }
        } else if (kind === 'energy') {
            const bwid = Math.max(6, Math.round(bw * (fid === 'machine' ? 0.78 : 0.62)));
            const x = cx - Math.floor(bwid / 2);
            if (fid === 'voidborn') {
                solid(cx - 2, my, 5, 2, shade(mat, 0.8), (u) => cylV(u));
                const r = Math.max(3, Math.round(Math.min(bw, bh) * 0.38));
                for (let y = -r; y <= r; y++) for (let xx = -r; xx <= r; xx++) {
                    const d = Math.hypot(xx, y);
                    if (d > r || d < r * 0.4) continue;
                    dot(cx + xx, my + 3 + r + y, d > r - 1 ? OUT : shade(mix(mat, kc, 0.45), 0.5 + (1 - d / r) * 0.35));
                }
                if (!plain) glowCore(cx, my + 3 + r, Math.max(2, Math.round(r * 0.35)));
            } else if (fid === 'kronax') {
                solid(x, my + 2, bwid, bh - 3, mat, (u) => cylV(u));
                for (let i = 0; i < 3; i++) {
                    rect(x - 1, my + 5 + i * Math.max(3, Math.round(bh / 5)), 2, 2, shade(mat, 0.3));
                    rect(x + bwid - 1, my + 5 + i * Math.max(3, Math.round(bh / 5)), 2, 2, shade(mat, 0.3));
                }
                rect(x + 1, my + Math.floor(bh * 0.4), bwid - 2, 2, kc, 0.85);
            } else if (fid === 'machine') {
                solid(x, my + 1, bwid, bh - 2, shade(mat, 0.5), plane, 0);
                for (let yy = my + 3; yy < my + bh - 3; yy += 2) rect(x + 1, yy, bwid - 2, 1, kc, 0.55);
                rect(x, my + bh - 3, bwid, 2, shade(mat, 0.25));
            } else {
                solid(cx - 2, my, 5, 3, shade(mat, 0.8), (u) => cylV(u));
                solid(x, my + 3, bwid, bh - 3, mat, (u) => cylV(u));
                const bands = fid === 'pirate' ? 3 : 2, bandH = Math.max(2, Math.round(bh * 0.1));
                for (let i = 0; i < bands; i++) {
                    const y = my + 5 + Math.round((i + 0.6) * (bh - 10) / (bands + 0.2));
                    for (let xx = x + 1; xx < x + bwid - 1; xx++) for (let yy = 0; yy < bandH; yy++) {
                        dot(xx, y + yy, yy === 0 ? mix(kc, [255, 255, 255], 0.7) : mix(kc, [0, 0, 0], yy * 0.15));
                    }
                }
                rect(x + 1, my + bh - 3, bwid - 2, 2, shade(mat, 0.25));
            }
        } else { // ability
            if (fid === 'kronax') {
                solid(mx + 1, my + 1, bw - 2, bh - 2, mix([80, 40, 28], kc, 0.3), plane, 1);
                for (let i = 0; i < 3; i++) {
                    rect(mx, my + 3 + i * 3, 2, 2, shade(mat, 0.35));
                    rect(mx + bw - 2, my + 3 + i * 3, 2, 2, shade(mat, 0.35));
                }
            } else if (fid === 'machine') {
                solid(mx, my, bw, bh, mix([36, 64, 54], kc, 0.3), plane, 0);
                for (let i = 0; i < 4; i++) {
                    let x = mx + 1 + Math.floor(rnd() * (bw - 2)), y = my + 1 + Math.floor(rnd() * (bh - 2));
                    const len = 3 + Math.floor(rnd() * 5);
                    for (let k = 0; k < len; k++) { dot(x, y, K, 0.7); x++; if (x >= mx + bw - 1) break; }
                }
            } else if (fid === 'voidborn') {
                solid(mx + 1, my + 1, bw - 2, bh - 2, mix([54, 32, 72], kc, 0.35), plane, 2);
                const traces = 4;
                for (let i = 0; i < traces; i++) {
                    const ang = (i / traces) * Math.PI * 2;
                    for (let t = 2; t < Math.min(bw, bh) / 2 - 1; t++) {
                        dot(cx + Math.round(Math.cos(ang) * t), my + Math.floor(bh / 2) + Math.round(Math.sin(ang) * t), K, 0.6);
                    }
                }
            } else if (fid === 'pirate') {
                solid(mx, my, bw - 1, bh, mix([64, 52, 28], kc, 0.3), plane, 1);
                solid(mx + Math.floor(bw * 0.4), my + 1, Math.ceil(bw * 0.55), Math.floor(bh * 0.45), shade(mat, 0.55), plane);
                for (let i = 0; i < 3; i++) { rect(mx, my + 2 + i * 3, 1, 2, [210, 190, 90]); }
            } else {
                solid(mx, my, bw, bh, mix([54, 46, 88], kc, 0.25), plane, 1);
                const traces = 5 + Math.floor(rnd() * 4);
                for (let i = 0; i < traces; i++) {
                    let x = mx + 1 + Math.floor(rnd() * (bw - 2)), y = my + 1 + Math.floor(rnd() * (bh - 2));
                    const len = 3 + Math.floor(rnd() * 6), hz = rnd() < 0.5;
                    for (let k = 0; k < len; k++) { dot(x, y, K, 0.55); if (hz) x++; else y++; if (x >= mx + bw - 1 || y >= my + bh - 1) break; }
                    dot(x, y, K, 0.9);
                }
                for (let i = 0; i < 4; i++) { rect(mx, my + 2 + i * 3, 1, 2, [210, 190, 90]); rect(mx + bw - 1, my + 2 + i * 3, 1, 2, [210, 190, 90]); }
            }
            if (!plain) {
                const r = Math.max(3, Math.round(Math.min(bw, bh) * 0.26)), cy = my + Math.floor(bh / 2);
                for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
                    const d = Math.abs(x) + Math.abs(y);
                    if (d > r) continue;
                    dot(cx + x, cy + y, d === r ? OUT : mix(shade(kc, 0.72 - (x + y) * 0.07 / r * 3), [255, 255, 255], d <= 1 ? 0.7 : 0));
                }
            }
        }
        // Every defense / ability / energy part carries its own motif on the casing.
        if (kind !== 'weapon' && glyph) {
            const size = Math.max(12, Math.round(Math.min(bw, bh) * 0.72));
            relief(cx - Math.floor(size / 2), my + Math.floor((bh - size) / 2), size, size);
            const tier = /_t(\d)/.exec(defId);
            for (let i = 0; kind === 'energy' && tier && i < Number(tier[1]); i++) rect(mx + 2 + i * 3, my + bh - 4, 2, 2, [255, 210, 74]);
        }
        // Friction marks and exposed fasteners vary by faction without adding
        // repeated bands: claws, rivets, a soft energy rim, or machine clamps.
        // Clean icons get none of these: next to the bare part they read as loose pixel fragments.
        if (opts && opts.clean) {
            if (kind === 'weapon') mirrorLeftHalf(g, cw, ch, cx);   // guns are symmetric
            dropCrumbs(g, cw, ch);
            reshape(g, cw, ch, cx, my + bh, look);
            outlineSilhouette(g, cw, ch, look.outline);
            return cv.toDataURL('image/png');
        }
        if (fid === 'kronax') {
            for (let yy = my + 4; yy < ch - my - 3; yy += 7) {
                dot(mx, yy, shade(mat, 0.22)); dot(cw - mx - 1, yy + 2, shade(mat, 0.22));
            }
        } else if (fid === 'pirate') {
            [[mx + 1, my + 1], [cw - mx - 2, my + 2], [mx + 2, ch - my - 2]].forEach(([x, y]) => {
                dot(x, y, [220, 177, 72]); dot(x + 1, y, shade(mat, 0.2));
            });
        } else if (fid === 'machine') {
            [[mx, my + 3], [cw - mx - 1, my + 3], [mx, ch - my - 4], [cw - mx - 1, ch - my - 4]].forEach(([x, y]) => {
                dot(x, y, shade(mat, 0.25)); dot(x, y + 1, K, 0.85);
            });
        } else if (fid === 'voidborn' && !plain) {
            dot(mx, mid, kc, 0.8); dot(cw - mx - 1, mid, kc, 0.8);
        }
        const n = Math.round(cw * ch / 30);
        for (let i = 0; i < n; i++) dot(mx + 2 + Math.floor(rnd() * (bw - 4)), my + 2 + Math.floor(rnd() * (bh - 4)), rnd() < 0.5 ? [255, 255, 255] : [0, 0, 0], 0.12);
        return cv.toDataURL('image/png');
    }

    /** A resource storage silo: metal frame, pipe + lamp trim, and a glass viewport with resource
     *  chunks piled up to the fill level — same seeded-pixel technique as render(), own layout. */
    /** `capMarkPct` = where the default capacity Grenze sits (100 = top of glass). */
    function renderChamber(id, w, h, color, pct, capMarkPct) {
        const cw = Math.max(10, Math.round(w / PX)), ch = Math.max(16, Math.round(h / PX));
        const cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        const g = cv.getContext('2d');
        const rnd = rngOf(hash('chamber:' + id));
        const kc = rgbOf(color);
        const OUT = [5, 6, 10];
        const frame = [52, 56, 66];
        const dot = (x, y, c, a) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= cw || y >= ch) return; g.fillStyle = css(c, a); g.fillRect(x, y, 1, 1); };
        const rect = (x, y, rw, rh, c, a) => { g.fillStyle = css(c, a); g.fillRect(Math.round(x), Math.round(y), Math.round(rw), Math.round(rh)); };
        const shade = (m, v) => (v >= 0.5 ? mix(m, [255, 255, 255], (v - 0.5) * 0.9) : mix(m, [8, 9, 16], (0.5 - v) * 1.1));

        const mx = 1, my = 1, bw = cw - mx * 2, bh = ch - my * 2;
        // Outer bezel.
        rect(mx, my, bw, bh, shade(frame, 0.42));
        rect(mx + 1, my + 1, bw - 2, bh - 2, [6, 7, 11]);
        // Corner rivets.
        [[mx, my], [mx + bw - 1, my], [mx, my + bh - 1], [mx + bw - 1, my + bh - 1]].forEach(([x, y]) => dot(x, y, shade(frame, 0.85)));
        // Top pipe stub (bent elbow) feeding into the silo.
        const pipeX = mx + bw - 4;
        rect(pipeX, my - 1, 2, 3, shade(frame, 0.6));
        rect(pipeX - 3, my - 1, 3, 2, shade(frame, 0.6));
        // Glass viewport.
        const vx = mx + 3, vy = my + 3, vw = bw - 6, vh = bh - 9;
        rect(vx, vy, vw, vh, [10, 12, 18]);
        rect(vx, vy, 1, vh, shade(frame, 0.55)); rect(vx + vw - 1, vy, 1, vh, shade(frame, 0.2));
        // Resource column, bottom-up: level fill surface (grain in colour only — no jagged silhouette
        // that reads as a broken container when the silo is stretched on screen).
        const fillBase = Math.round(vh * Math.max(0, Math.min(1, pct / 100)));
        if (fillBase > 0) {
            const cols = Math.max(1, vw - 2);
            const bottomY = vy + vh - 1;
            const topY = bottomY - fillBase;
            for (let i = 0; i < cols; i++) {
                const x = vx + 1 + i;
                for (let y = topY; y <= bottomY; y++) {
                    const depth = (y - topY) / Math.max(1, fillBase);
                    const grain = 0.5 + (rnd() - 0.5) * 0.3;
                    const v = Math.max(0, Math.min(1, 0.58 - depth * 0.28 + (grain - 0.5) * 0.22));
                    dot(x, y, shade(kc, v));
                }
                // Even lit rim — flat level line across the glass.
                dot(x, topY, mix(kc, [255, 255, 255], 0.4), 0.88);
            }
        }
        // Glass highlight streak + rim light.
        rect(vx + 1, vy + 1, 1, Math.round(vh * 0.4), [255, 255, 255], 0.18);
        // Baseplate with a lit status slot, colored by fill state.
        rect(mx + 2, my + bh - 4, bw - 4, 3, shade(frame, 0.5));
        rect(mx + 4, my + bh - 3, bw - 8, 1, pct >= 100 ? mix(kc, [255, 255, 255], 0.4) : kc, 0.9);
        return cv.toDataURL('image/png');
    }

    return {
        lookOf,
        setLook,
        partColor,
        slotColor,
        preferredFaction,
        /** Wrap `innerHtml` (the part icon) in its generated casing; w/h = footprint in screen px. */
        wrap(kind, id, w, h, color, innerHtml, opts) {
            // Hand-painted art (item painter) replaces the procedural drawing everywhere.
            const painted = !(opts && opts.procedural) && this.paintedArt(kind, id, w, h);
            if (painted) return `<span class="hs-item-body" style="background-image:url(${painted})" aria-hidden="true"></span>${innerHtml}`;
            const plain = !!(opts && opts.plain);
            const tint = partColor(kind, id, color) || color;
            const key = kind + ':' + String(id || '').replace(/#\d+$/, '') + ':' + w + 'x' + h + ':' + tint + (plain ? ':plain' : '') + (opts && opts.clean ? ':clean:' + JSON.stringify(lookOf(kind, id)) : '');
            let url = cache.get(key);
            if (!url) { try { url = render(kind, id, w, h, tint, opts); } catch (e) { url = ''; } cache.set(key, url); }
            return url ? `<span class="hs-item-body" style="background-image:url(${url})" aria-hidden="true"></span>${innerHtml}` : innerHtml;
        },
        paintedKey(kind, id, w, h) {
            const shape = h > w * 1.4 ? '1x2' : (w >= 70 ? '2x2' : '1x1');
            return kind + ':' + String(id || '').replace(/#\d+$/, '') + ':' + shape;
        },
        paintedStore() {
            if (!this._painted) {
                try { this._painted = JSON.parse(localStorage.getItem('vf_item_art_v1') || '{}') || {}; } catch (e) { this._painted = {}; }
            }
            return this._painted;
        },
        paintedArt(kind, id, w, h) { return this.paintedStore()[this.paintedKey(kind, id, w, h)] || ''; },
        /** url = PNG data URL, or empty to go back to the drawn version. Returns false if it could not be stored. */
        setPaintedArt(kind, id, w, h, url) {
            const store = this.paintedStore(), key = this.paintedKey(kind, id, w, h);
            if (url) store[key] = url; else delete store[key];
            try { localStorage.setItem('vf_item_art_v1', JSON.stringify(store)); return true; } catch (e) { return false; }
        },
        /** A resource storage silo casing with its fill level baked in (chunks piled to `pct`, 0-100).
         *  `capMarkPct` places the default capacity Grenze (100 = top of glass). */
        wrapChamber(id, w, h, color, pct, capMarkPct) {
            const bucketedPct = Math.round(pct / 4) * 4;
            const mark = Math.round((Number(capMarkPct) || 100) / 4) * 4;
            const key = 'chamber:' + id + ':' + w + 'x' + h + ':' + color + ':' + bucketedPct + ':' + mark;
            let url = cache.get(key);
            if (!url) { try { url = renderChamber(id, w, h, color, bucketedPct, mark); } catch (e) { url = ''; } cache.set(key, url); }
            return url ? `<span class="hs-item-body" style="background-image:url(${url})" aria-hidden="true"></span>` : '';
        }
    };
})();

// Bucket (plural, used by profile.storagePos / Ship Storage) for a bay-inventory cell's
// data-part-kind (singular, used for ship-slot matching — "blueprint" is a synthetic kind,
// never a real slot type, so a blueprint cell can never register as an equip match).
physicalItem.BUCKET_OF_KIND = { weapon: 'weapons', defense: 'defenses', ability: 'abilities', energy: 'energy', blueprint: 'blueprints' };

// Inventory grid positions per ship: { 'bucket:id': [col, row] } (1-based grid lines) — the
// exact same profile.storagePos map (scope 'ship:<shipId>') that SHIP STORAGE on the station
// tab reads/writes (render-parts-list.js renderShipStorage), not a separate one: dragging an
// item here and seeing it elsewhere use one shared position, not two that can drift apart.
physicalItem.invPositions = function (shipId) {
    if (typeof profileManager === 'undefined' || !profileManager.getStoragePosMap) return {};
    const profile = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
    if (!profile) return {};
    return profileManager.getStoragePosMap(profile, 'ship', shipId);
};
/** Grid target for an inventory item with its top-left at client (x, y): { grid, col, row, w, h, free, all, at } or null. */
physicalItem.gridTarget = function (cell, x, y) {
    const origin = cell && cell.closest('.hs-storage-grid[data-inv-cols][data-inv-rows]');
    if (!origin) return null;
    const spanOf = (c, prop) => Number((c.style[prop].match(/span (\d+)/) || [0, 1])[1]);
    let w = spanOf(cell, 'gridColumn'), h = spanOf(cell, 'gridRow');
    // A split-off piece (empty M/L slot pulled apart) is the smaller held slot, not the whole frame.
    if (cell.dataset && cell.dataset.splitW) { w = Number(cell.dataset.splitW) || w; h = Number(cell.dataset.splitH) || h; }
    // An equipped part dragged out of its (possibly larger) hull slot lands as cargo with the
    // PART's footprint, not the slot's — a 1x2 weapon slot holding a 1x1 gun needs one free tile.
    if (cell.classList.contains('is-ship-slot') && cell.hasAttribute('data-part-id')) {
        const pw = Number(cell.getAttribute('data-part-span-w')), ph = Number(cell.getAttribute('data-part-span-h'));
        if (pw > 0 && ph > 0) { w = pw; h = ph; }
    }
    const stepOf = (g) => {
        const r = g.getBoundingClientRect();
        const gcs = getComputedStyle(g);
        const k = r.width / Math.max(1, g.offsetWidth);
        const cs = parseFloat(gcs.gridTemplateColumns) || parseFloat(gcs.getPropertyValue('--cs')) || 48;
        const gap = parseFloat(gcs.columnGap) || 2;
        return { rect: r, k, step: (cs + gap) * k };
    };
    // Cargo can cross between the SHIP and STATION groups in the bay inventory (two separate
    // .hs-storage-grid elements stacked under one .hs-bay-inv): pick whichever grid the item's
    // centre is actually over right now, not just the grid it started in, or any drag that
    // crosses that boundary resolves against the wrong grid's rect and silently misses.
    const scope = cell.closest('.hs-bay-inv, .vf-iss-panel, .victory-loadout, .hs-ship-storage-row, .hs-tps-ship-inv, .hs-tps-station-inv, .hs-ship-table, .hs-equip-inv');
    const candidates = scope ? Array.from(scope.querySelectorAll('.hs-storage-grid[data-inv-cols][data-inv-rows]')) : [origin];
    const grid = candidates.find((g) => {
        const { rect: r, step } = stepOf(g);
        const cx = x + w * step / 2, cy = y + h * step / 2;
        return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    }) || origin;
    const { rect: gr, k, step } = stepOf(grid);
    // Tile (1,1)'s own top-left, not the grid's outer border-box edge: the grid now also
    // carries the shared .hs-storage-grid border (same card framing as ship/station storage),
    // so content starts border-width (+ any padding) in from gr.left/top — origin must match
    // that or every column/row comes out shifted by that offset, landing drops a slot off.
    const gcs = getComputedStyle(grid);
    const originX = gr.left + ((parseFloat(gcs.borderLeftWidth) || 0) + (parseFloat(gcs.paddingLeft) || 0)) * k;
    const originY = gr.top + ((parseFloat(gcs.borderTopWidth) || 0) + (parseFloat(gcs.paddingTop) || 0)) * k;
    const cols = Number(grid.getAttribute('data-inv-cols')) || 8;
    const rows = Number(grid.getAttribute('data-inv-rows')) || 99;
    // A large item must never create implicit grid tracks. Reject the drop target
    // when its footprint cannot fit inside this inventory's declared bounds.
    if (w > cols || h > rows) return null;
    // Over the grid at all (by the item's centre)?
    const cx = x + w * step / 2, cy = y + h * step / 2;
    if (cx < gr.left || cx > gr.right || cy < gr.top || cy > gr.bottom) return null;
    const col = Math.max(1, Math.min(cols - w + 1, Math.round((x - originX) / step) + 1));
    const row = Math.max(1, Math.min(rows - h + 1, Math.round((y - originY) / step) + 1));
    // Every storage cell with a drag-key occupies space — including empty ship-slot
    // containers (no data-part-id) so cargo cannot land on top of them.
    const all = Array.from(grid.querySelectorAll('.hs-storage-cell[data-drag-key]'));
    const at = (c) => {
        const r = c.getBoundingClientRect();
        return [Math.round((r.left - originX) / step) + 1, Math.round((r.top - originY) / step) + 1, spanOf(c, 'gridColumn'), spanOf(c, 'gridRow')];
    };
    const free = !all.some((c) => {
        if (c === cell) return false;
        const [c0, r0, cw, ch] = at(c);
        return col < c0 + cw && c0 < col + w && row < r0 + ch && r0 < row + h;
    });
    return { grid, col, row, w, h, free, all, at };
};
/** Show where the dragged item would land (null x clears it). */
physicalItem.previewInGrid = function (cell, x, y) {
    const old = document.querySelector('.hs-inv-drop-preview');
    const t = x == null ? null : physicalItem.gridTarget(cell, x, y);
    if (!t) { if (old) old.remove(); return; }
    const gcs = getComputedStyle(t.grid);
    const cs = parseFloat(gcs.gridTemplateColumns) || parseFloat(gcs.getPropertyValue('--cs')) || 48;
    const gap = parseFloat(gcs.columnGap) || 2;
    const step = cs + gap;
    // Dragging over a hull slot: show the item sitting INSIDE that slot (slot-sized frame, part
    // centred at its own footprint), outlined green when it would be equipped, red for the wrong type.
    let slotHit = t.all.find((c) => {
        if (c === cell || !c.classList.contains('is-ship-slot')) return false;
        const [c0, r0, cw, ch] = t.at(c);
        return t.col < c0 + cw && c0 < t.col + t.w && t.row < r0 + ch && r0 < t.row + t.h;
    }) || null;
    if (slotHit && slotHit.getAttribute('data-part-kind') !== (cell && cell.getAttribute('data-part-kind'))) slotHit = null;
    let col = t.col, row = t.row, w = t.w, h = t.h, state = '';
    if (slotHit) {
        const [c0, r0, cw, ch] = t.at(slotHit);
        col = c0; row = r0; w = cw; h = ch;
        state = slotHit.getAttribute('data-part-kind') === (cell && cell.getAttribute('data-part-kind'))
            ? ' is-slot-ok' : ' is-slot-wrong';
    }
    // Dropping an empty slot on a free tile right next to an empty slot of the same kind and size connects them
    // on drop (autoMergeAdjacent): show that result now — the merged footprint and its new size.
    let autoMergeLv = -1;
    if (!slotHit && cell && cell.classList && cell.classList.contains('is-ship-slot') && cell.classList.contains('is-empty') && !cell.hasAttribute('data-packed') && cell.getAttribute('data-capsule') !== 'closed' && t.free) {
        const lvOf0 = (ww, hh) => (ww > 1 ? 2 : (hh > 1 ? 1 : 0));
        const myLv = lvOf0(t.w, t.h);
        if (myLv <= 1) {
            for (const c of t.all) {
                if (c === cell || !c.classList.contains('is-ship-slot') || !c.classList.contains('is-empty')
                    || c.hasAttribute('data-packed') || c.getAttribute('data-capsule') === 'closed'
                    || c.getAttribute('data-part-kind') !== cell.getAttribute('data-part-kind')) continue;
                const [c0, r0, cw, ch] = t.at(c);
                if (lvOf0(cw, ch) !== myLv) continue;
                const stacked = myLv === 0 && c0 === t.col && (r0 + ch === t.row || t.row + t.h === r0);
                const beside = myLv === 1 && r0 === t.row && (c0 + cw === t.col || t.col + t.w === c0);
                if (!stacked && !beside) continue;
                const nc = Math.min(c0, t.col), nr = Math.min(r0, t.row);
                w = stacked ? 1 : cw + t.w; h = stacked ? ch + t.h : ch;
                col = nc; row = nr; autoMergeLv = myLv + 1;
                break;
            }
        }
    }
    const key = slotHit ? slotHit.getAttribute('data-drag-key') : '';
    const sig = col + ',' + row + ',' + w + ',' + h + ',' + state + ',' + key + ',' + autoMergeLv;
    const isNew = !(old && old.parentNode === t.grid);
    const el = isNew ? document.createElement('div') : old;
    if (isNew && old) old.remove();
    // Dropping on an occupied tile swaps instead of being refused, so the preview reads
    // "swap" rather than "blocked" there — never a dead-end red X for a drop that will work.
    el.className = 'hs-inv-drop-preview' + (t.free ? '' : ' is-swap') + (slotHit ? ' is-in-slot' : '') + state;
    // Absolute left/top are from the grid's padding edge; cells sit after padding — match that
    // or the preview paints in the padding gutter while Inspect still shows the cell elsewhere.
    const padL = parseFloat(gcs.paddingLeft) || 0;
    const padT = parseFloat(gcs.paddingTop) || 0;
    el.style.left = `${padL + (col - 1) * step}px`;
    el.style.top = `${padT + (row - 1) * step}px`;
    el.style.width = `${w * step - gap}px`;
    el.style.height = `${h * step - gap}px`;
    // The dragged item's own casing, centred at its own footprint inside the frame.
    if (isNew || el._sig !== sig) {
        el.textContent = '';
        const body = cell && cell.querySelector && (cell.querySelector('.hs-storage-slot-part .hs-item-body') || cell.querySelector('.hs-item-body'));
        if (body) {
            const clone = body.cloneNode(true);
            // Same inset as a resting item (smaller inside a hull slot), so nothing grows while dragging.
            const fill = slotHit ? 0.82 : 0.88;
            clone.style.cssText += `;position:absolute;left:50%;top:50%;width:${(t.w * step - gap) * fill}px;height:${(t.h * step - gap) * fill}px;right:auto;bottom:auto;transform:translate(-50%,-50%);`;
            el.appendChild(clone);
        } else if (cell && cell.classList && cell.classList.contains('is-ship-slot') && cell.classList.contains('is-empty')) {
            // Empty slot in hand: show its type icon and what the drop makes of it.
            const bg = cell.querySelector('.hs-storage-slot-type-bg');
            if (bg) el.appendChild(bg.cloneNode(true));
            const lvOf = (ww, hh) => (ww > 1 ? 2 : (hh > 1 ? 1 : 0));
            const merging = slotHit && slotHit !== cell && slotHit.classList.contains('is-empty') && state === ' is-slot-ok'
                && isCapsuleCell(slotHit) === isCapsuleCell(cell);
            const lab = document.createElement('span');
            lab.className = 'hs-drop-label';
            // Merging shows how many slots end up in the capsule (×N badge); otherwise the slot's own size.
            const spanOfCell = (c) => { const [, , cw, ch] = t.at(c); return Math.max(1, cw * ch); };
            const cnt = (c) => Number(c.getAttribute('data-capsule-n')) || (c.hasAttribute('data-packed') ? 1 : spanOfCell(c));
            if (autoMergeLv > 0) { lab.textContent = '→ ' + 'SML'[autoMergeLv]; el.appendChild(lab); el.classList.add('is-merge'); el._sig = sig; if (!el.parentNode) t.grid.appendChild(el); return; }
            lab.textContent = merging ? (isCapsuleCell(cell) ? '×' + (cnt(cell) + cnt(slotHit)) : '→ ' + 'SML'[Math.min(2, lvOf(w, h) + 1)]) : 'SML'[lvOf(w, h)];
            el.appendChild(lab);
            el.classList.toggle('is-merge', !!merging);
        }
        el._sig = sig;
    }
    if (!el.parentNode) t.grid.appendChild(el);
};
/**
 * Click on a stacked capsule (×N): ONE slot is set down where the stack was, the remaining stack (×N-1)
 * moves to another free tile of the grid. Nothing happens (with a hint) when no tile is free.
 */
physicalItem.unpackOneFromStack = function (ui, cell) {
    const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
    if (!slm || !cell) return false;
    const toast = (m) => { if (ui.showStatusToast) ui.showStatusToast(m); };
    const g0 = cell.closest('.hs-storage-grid');
    const sh = cell.getAttribute('data-drag-ship') || (g0 && g0.getAttribute('data-ship'));
    const kind = cell.getAttribute('data-part-kind');
    const host = Number(cell.getAttribute('data-slot-index'));
    const r0 = cell.getBoundingClientRect();
    // Splitting a stack needs one more tile: the hold never grows for it.
    if (g0 && Number(cell.getAttribute('data-capsule-n')) > 1
        && !g0.querySelector('.hs-storage-cell:not([data-part-kind]):not([data-part-id])')) { toast('INVENTORY FULL'); return false; }
    const t = physicalItem.gridTarget(cell, r0.left, r0.top);
    const profile = ui.getProfile ? ui.getProfile() : null;
    if (!t || !profile || !profile.id && false) return false;
    const [oc, or0] = t.at(cell);
    const cols = Number(t.grid.getAttribute('data-inv-cols')) || 8;
    const rows = Number(t.grid.getAttribute('data-inv-rows')) || 2;
    const taken = (c, r) => t.all.some((o) => {
        const [c0, rr0, cw, ch] = t.at(o);
        return c >= c0 && c < c0 + cw && r >= rr0 && r < rr0 + ch;
    });
    let spot = null;
    for (let r = 1; r <= rows && !spot; r++) for (let c = 1; c <= cols && !spot; c++) if (!taken(c, r)) spot = [c, r];
    if (!spot) { toast('NO FREE TILE FOR THE REMAINING STACK'); return false; }
    const donor = slm.splitLastSlot(sh, kind, host);
    if (donor == null) { toast('CANNOT UNPACK'); return false; }
    if (slm.forceSmallSlot) slm.forceSmallSlot(sh, kind, donor);   // the slot that comes out is a plain S slot
    // Only one slot left in the stack: it stays a single packed capsule.
    const info = slm.getCapsuleInfo(sh, kind, host);
    if (!info || info.state !== 'closed') slm.setSlotPacked(sh, kind, host, true);
    const keyOf = (c) => c.getAttribute('data-drag-key') || (
        (physicalItem.BUCKET_OF_KIND[c.getAttribute('data-part-kind')] || c.getAttribute('data-part-kind')) + ':' + c.getAttribute('data-part-id'));
    const pos = {};
    t.all.forEach((c) => { const [c0, rr0] = t.at(c); pos[keyOf(c)] = [c0, rr0]; });
    pos['slot:' + kind + ':' + donor] = [oc, or0];   // the unpacked slot takes the stack's place
    pos['slot:' + kind + ':' + host] = spot;          // the rest of the stack moves to a free tile
    profileManager.freezeStoragePositions(profile, 'ship', sh, pos);
    // Check right away: the unpacked slot may touch another empty slot of its kind → they connect.
    const am = physicalItem.mergeAfterUnpack(ui, t, sh, kind, donor, oc, or0);
    toast(am ? 'SLOTS CONNECTED → ' + 'SML'[am.size] : 'SLOT UNPACKED · STACK MOVED');
    ui._capFx = 'open'; ui._capFxKey = 'slot:' + kind + ':' + donor;
    ui.createUI();
    setTimeout(() => { ui._capFx = null; }, 700);
    return true;
};
/** Right after a slot came out of a capsule: connect it with touching empty same-kind slots (two S = M, two M = L).
 *  t = gridTarget of the grid, idx/col/row = the freshly unpacked 1x1 slot. Packed capsules never take part. */
physicalItem.mergeAfterUnpack = function (ui, t, shipId, kind, idx, col, row) {
    if (!t || !t.all) return null;
    const ents = [];
    t.all.forEach((c) => {
        if (!c.classList.contains('is-ship-slot') || !c.classList.contains('is-empty') || c.getAttribute('data-part-kind') !== kind || isCapsuleCell(c)) return;
        const i = Number(c.getAttribute('data-slot-index'));
        if (i === idx) return;
        const [c0, r0, cw, ch] = t.at(c);
        ents.push({ idx: i, col: c0, row: r0, w: cw, h: ch });
    });
    ents.push({ idx: idx, col: col, row: row, w: 1, h: 1 });
    return physicalItem.autoMergeAdjacent(ui, shipId, kind, ents);
};
physicalItem.autoMergeAdjacent = function (ui, shipId, kind, entries) {
    const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
    if (!slm || !slm.mergeEmptySlots) return null;   // weapon slots never merge: always S
    const lvOf = (e) => (e.w > 1 ? 2 : (e.h > 1 ? 1 : 0));
    for (const a of entries) {
        for (const b of entries) {
            if (a === b || lvOf(a) !== lvOf(b) || lvOf(a) > 1) continue;
            const lv = lvOf(a);
            const stacked = lv === 0 && a.col === b.col && a.row + a.h === b.row;
            const beside = lv === 1 && a.row === b.row && a.col + a.w === b.col;
            if (!stacked && !beside) continue;
            const r = slm.mergeEmptySlots(shipId, kind, a.idx, b.idx);
            if (r && r.ok) return r;
        }
    }
    return null;
};
/** Packed single slot, stacked capsule or slot of a spread capsule: they stack by drag and never merge into M / L. */
const isCapsuleCell = (c) => !!(c && (c.hasAttribute('data-packed') || c.getAttribute('data-capsule') === 'closed' || c.getAttribute('data-capsule') === 'open'));
/**
 * Move one tile to (col, row) and let whatever lies there make way: each displaced tile takes the free spot
 * nearest to where it was. layout = {key: {col, row, w, h}}. False only when they really cannot all fit.
 */
physicalItem.reflowGrid = function (shipId, layout, key, col, row, cols, rows) {
    const me = layout[key];
    if (!me || typeof profileManager === 'undefined') return false;
    col = Math.max(1, Math.min(cols - me.w + 1, col));
    row = Math.max(1, Math.min(rows - me.h + 1, row));
    if (col === me.col && row === me.row) return false;
    const hit = (a, b) => a.col < b.col + b.w && b.col < a.col + a.w && a.row < b.row + b.h && b.row < a.row + a.h;
    const moved = { col, row, w: me.w, h: me.h };
    const others = Object.keys(layout).filter((k) => k !== key);
    // First only the tiles in the way move; if that leaves no room for a tall / big one, everything
    // may shuffle (big ones first, each as close to its old tile as possible).
    const place = (fixed) => {
        const taken = [moved].concat(fixed.map((k) => layout[k]));
        const pos = { [key]: [col, row] };
        fixed.forEach((k) => { pos[k] = [layout[k].col, layout[k].row]; });
        const rest = others.filter((k) => fixed.indexOf(k) === -1).sort((a, b) => layout[b].w * layout[b].h - layout[a].w * layout[a].h);
        for (const k of rest) {
            const it = layout[k];
            let best = null, dist = Infinity;
            for (let r = 1; r + it.h - 1 <= rows; r++) for (let c = 1; c + it.w - 1 <= cols; c++) {
                const spot = { col: c, row: r, w: it.w, h: it.h };
                if (taken.some((t) => hit(t, spot))) continue;
                // The tile the dragged item just left counts as nearest (a plain swap stays a swap).
                const d = (c === me.col && r === me.row) ? -1 : Math.abs(c - it.col) + Math.abs(r - it.row);
                if (d < dist) { dist = d; best = spot; }
            }
            if (!best) return null;
            taken.push(best);
            pos[k] = [best.col, best.row];
        }
        return pos;
    };
    const pos = place(others.filter((k) => !hit(layout[k], moved))) || place([]);
    if (!pos) return false;
    const profile = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
    profileManager.freezeStoragePositions(profile, 'ship', shipId, pos);
    return true;
};
/** Drop an inventory item with its top-left at client (x, y). Returns true when it landed in the grid. */
physicalItem.dropInGrid = function (ui, cell, x, y) {
    physicalItem.previewInGrid(null);
    const t = physicalItem.gridTarget(cell, x, y);
    if (!t) return false;
    if (typeof profileManager === 'undefined' || !profileManager.freezeStoragePositions) return false;
    const profile = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
    if (!profile) return false;
    const isSlotSrc = cell.classList.contains('is-ship-slot') || cell.getAttribute('data-drag-source') === 'ship-slot';
    const bucketOfKind = (k) => (k === 'weapon' ? 'weapons' : (k === 'defense' ? 'defenses' : (k === 'energy' ? 'energy' : 'abilities')));
    const overlapsAt = t.all.filter((c) => {
        if (c === cell) return false;
        const [c0, r0, cw, ch] = t.at(c);
        return t.col < c0 + cw && c0 < t.col + t.w && t.row < r0 + ch && r0 < t.row + t.h;
    });
    const hitSlot = overlapsAt.find((c) => c.classList.contains('is-ship-slot'));
    const toast = (m) => { if (ui.showStatusToast) ui.showStatusToast(m); };
    const shipId0 = ui.hangarShipId;
    if (isSlotSrc) {
        const kind = cell.getAttribute('data-part-kind');
        const modId = cell.getAttribute('data-part-id');
        const slotKey = cell.getAttribute('data-drag-key') || '';
        const idx = Number((slotKey || '').split(':')[2]);
        // Empty hull slot: only reposition the frame on the ship grid (never to station).
        if (!modId) {
            if ((t.grid.getAttribute('data-storage-target') || 'ship') === 'station') return false;
            // Only PACKED capsules / stacks merge by dropping them on each other; open slots just swap places.
            if (hitSlot && hitSlot !== cell && hitSlot.classList.contains('is-empty')
                && hitSlot.getAttribute('data-part-kind') === cell.getAttribute('data-part-kind')
                && isCapsuleCell(hitSlot) === isCapsuleCell(cell)
                && (t.grid.getAttribute('data-storage-target') || 'ship') !== 'station' && shipLoadoutManager.mergeEmptySlots) {
                const hostI = Number(hitSlot.getAttribute('data-slot-index')), shipX = t.grid.getAttribute('data-ship') || shipId0;
                // Packed capsules stack (×N); plain open slots connect into a bigger slot (M / L).
                const r = isCapsuleCell(cell) ? shipLoadoutManager.stackInto(shipX, kind, hostI, idx)
                    : shipLoadoutManager.mergeEmptySlots(shipX, kind, hostI, idx);
                if (r.ok) { toast(isCapsuleCell(cell) ? 'STACKED ×' + r.n : 'SLOTS CONNECTED → ' + 'SML'[r.size]); ui.createUI(); return true; }
                toast(r.reason);
            }
            // An M / L slot moves as a whole and lands where it is dropped (splitting is the right click).
            // Onto mounted parts or differently sized tiles: they make way.
            {
                const [, , mw, mh] = t.at(cell);
                const uneven = overlapsAt.length > 1 || overlapsAt.some((c) => {
                    const [, , cw, ch] = t.at(c);
                    return cw !== mw || ch !== mh || (c.classList.contains('is-ship-slot') && !c.classList.contains('is-empty'));
                });
                if (uneven) {
                    const layout = {};
                    t.all.forEach((c) => { const [c0, r0, cw, ch] = t.at(c); layout[c.getAttribute('data-drag-key')] = { col: c0, row: r0, w: cw, h: ch }; });
                    const ok = physicalItem.reflowGrid(t.grid.getAttribute('data-ship') || shipId0, layout, slotKey, t.col, t.row,
                        Number(t.grid.getAttribute('data-inv-cols')), Number(t.grid.getAttribute('data-inv-rows')));
                    if (ok) ui.createUI(); else toast('NO ROOM');
                    return ok;
                }
            }
            const keyOf = (c) => c.getAttribute('data-drag-key') || (
                (physicalItem.BUCKET_OF_KIND[c.getAttribute('data-part-kind')] || c.getAttribute('data-part-kind')) +
                ':' + c.getAttribute('data-part-id')
            );
            const posByKey = {};
            t.all.forEach((c) => { const [c0, r0] = t.at(c); posByKey[keyOf(c)] = [c0, r0]; });
            const [oldCol, oldRow] = t.at(cell);
            overlapsAt.forEach((c) => { posByKey[keyOf(c)] = [oldCol, oldRow]; });
            if (slotKey) posByKey[slotKey] = [t.col, t.row];
            profileManager.freezeStoragePositions(profile, 'ship', t.grid.getAttribute('data-ship') || shipId0, posByKey);
            {
                const sh2 = t.grid.getAttribute('data-ship') || shipId0;
                const ents = [];
                t.all.forEach((c) => {
                    if (!c.classList.contains('is-ship-slot') || !c.classList.contains('is-empty') || c.getAttribute('data-part-kind') !== kind || isCapsuleCell(c)) return;
                    const pk = posByKey[c.getAttribute('data-drag-key') || ''];
                    const [c0, r0, cw, ch] = t.at(c);
                    ents.push({ idx: Number(c.getAttribute('data-slot-index')), col: pk ? pk[0] : c0, row: pk ? pk[1] : r0, w: cw, h: ch });
                });
                const am = physicalItem.autoMergeAdjacent(ui, sh2, kind, ents);
                if (am) toast('SLOTS CONNECTED → ' + 'SML'[am.size]);
            }
            ui.createUI();
            return true;
        }
        // Part dragged OUT of a hull slot.
        if (!kind || !(idx >= 0)) return false;
        const bucket = bucketOfKind(kind);
        if (hitSlot) {
            // Onto another slot of the same type: move the part there.
            if (hitSlot === cell || hitSlot.getAttribute('data-part-kind') !== kind) { if (hitSlot !== cell) toast('WRONG SLOT TYPE'); return false; }
            ui.applyHangarSlotChoice(kind, Number(hitSlot.getAttribute('data-slot-index')), modId, null);
            return true;
        }
        if (overlapsAt.length) return false;
        const toStation = (t.grid.getAttribute('data-storage-target') || 'ship') === 'station';
        if (!toStation) {
            profileManager.setStoragePos(profile, 'ship', t.grid.getAttribute('data-ship') || shipId0, bucket + ':' + modId, t.col, t.row);
        }
        ui.applyHangarSlotChoice(kind, idx, '', null); // files the part into ship cargo + re-renders
        if (toStation) {
            const res = ui._transferStorageItem(profile, 'ship', shipId0, 'station', null, bucket, modId);
            if (res.ok) profileManager.setStoragePos(profile, 'station', null, res.instanceKey || (bucket + ':' + modId), t.col, t.row);
            else toast(res.reason || 'CAN\'T MOVE TO STATION');
            profileManager.save();
            ui.createUI();
        }
        return true;
    }
    if (hitSlot) {
        // Cargo dropped onto a hull slot: equip it there (type must match).
        const kind = cell.getAttribute('data-part-kind');
        const slotKind = hitSlot.getAttribute('data-part-kind');
        if (kind !== slotKind) { toast('WRONG SLOT TYPE'); return false; }
        const id = cell.getAttribute('data-part-id');
        const scope = (cell.closest('.hs-storage-grid') || {}).getAttribute
            ? cell.closest('.hs-storage-grid').getAttribute('data-storage-target') : 'ship';
        if (scope === 'station') {
            const k = cell.getAttribute('data-drag-key') || (bucketOfKind(kind) + ':' + id);
            const res = ui._transferStorageItem(profile, 'station', null, 'ship', shipId0, bucketOfKind(kind), k.slice(k.indexOf(':') + 1));
            if (!res.ok) { toast(res.reason || 'CAN\'T MOVE TO SHIP'); return false; }
        }
        ui.applyHangarSlotChoice(kind, Number(hitSlot.getAttribute('data-slot-index')), id, null);
        return true;
    }
    // Cargo dragged across the SHIP / STATION boundary of the bay inventory: really transfer it
    // (a plain re-pin would only move the tile inside its own grid).
    const srcGridEl = cell.closest('.hs-storage-grid');
    const srcScope = (srcGridEl && srcGridEl.getAttribute('data-storage-target')) || 'ship';
    const dstScope = t.grid.getAttribute('data-storage-target') || 'ship';
    if (srcScope !== dstScope && ui._transferStorageItem) {
        const kind0 = cell.getAttribute('data-part-kind');
        if (kind0 === 'blueprint') return false;
        const key0 = cell.getAttribute('data-drag-key') || (bucketOfKind(kind0) + ':' + cell.getAttribute('data-part-id'));
        const sep0 = key0.indexOf(':');
        const bucket0 = sep0 === -1 ? bucketOfKind(kind0) : key0.slice(0, sep0);
        const id0 = sep0 === -1 ? key0 : key0.slice(sep0 + 1);
        const srcShip = srcGridEl ? (srcGridEl.getAttribute('data-ship') || shipId0) : shipId0;
        const dstShip = t.grid.getAttribute('data-ship') || shipId0;
        // Only land on empty tiles — no cross-grid swapping.
        if (overlapsAt.length) { toast('TILE OCCUPIED'); return false; }
        const srcLayout = ui._readStorageLayout(srcGridEl);
        const dstLayout = ui._readStorageLayout(t.grid);
        const res = ui._transferStorageItem(profile, srcScope, srcShip, dstScope, dstShip, bucket0, id0);
        if (!res.ok) { toast(res.reason || (dstScope === 'station' ? 'CAN\'T MOVE TO STATION' : 'CAN\'T MOVE TO SHIP')); return false; }
        profileManager.setStoragePos(profile, dstScope === 'ship' ? 'ship' : 'station', dstScope === 'ship' ? dstShip : null,
            res.instanceKey || (bucket0 + ':' + id0), t.col, t.row);
        if (bucket0 !== 'supply') {
            ui._pinAfterTransfer(profile, bucket0, id0,
                { scope: srcScope, ship: srcShip, layout: srcLayout },
                { scope: dstScope, ship: dstShip, layout: dstLayout },
                key0, [t.col, t.row]);
        }
        profileManager.save();
        ui.createUI();
        return true;
    }
    const key = (c) => c.getAttribute('data-drag-key') || (
        (physicalItem.BUCKET_OF_KIND[c.getAttribute('data-part-kind')] || c.getAttribute('data-part-kind')) +
        ':' + c.getAttribute('data-part-id')
    );
    const overlaps = t.all.filter((c) => {
        if (c === cell) return false;
        const [c0, r0, cw, ch] = t.at(c);
        return t.col < c0 + cw && c0 < t.col + t.w && t.row < r0 + ch && r0 < t.row + t.h;
    });
    // Ship-slot containers stay put — refuse drops that would land on them.
    if (overlaps.some((c) => c.classList.contains('is-ship-slot') || c.getAttribute('data-drag-source') === 'ship-slot')) {
        return false;
    }
    const posByKey = {};
    // Pin every item to where it is now, so the others don't reflow around the moved one.
    t.all.forEach((c) => { const [c0, r0] = t.at(c); posByKey[key(c)] = [c0, r0]; });
    const [oldCol, oldRow] = t.at(cell);
    // Whatever already sits on the dropped-on tile(s) swaps back into this item's old tile.
    overlaps.forEach((c) => { posByKey[key(c)] = [oldCol, oldRow]; });
    posByKey[key(cell)] = [t.col, t.row];
    const target = t.grid.getAttribute('data-storage-target') || 'ship';
    const scope = target === 'ship' ? 'ship' : 'station';
    const scopeShip = target === 'ship'
        ? (t.grid.getAttribute('data-ship') || ui.hangarShipId)
        : null;
    profileManager.freezeStoragePositions(profile, scope, scopeShip, posByKey);
    ui.createUI();
    return true;
};

// Hangar bay: switch the centre ship view to the part inventory. Literally renders through
// HomeStationUI.renderShipStorage (render-parts-list.js) — the exact same function SHIP
// STORAGE on the station tab uses for this ship — instead of a second, independent item
// set/position/grid-size pipeline, which kept drifting out of sync with it (wrong item count,
// wrong grid size, positions landing in the wrong spot).
physicalItem.bayInventoryHtml = function (ui) {
    const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
    if (!slm || !ui || !ui.hangarShipId) return '';
    const profile = typeof profileManager !== 'undefined' && profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
    if (!profile) return '';
    const shipId = ui.hangarShipId;
    const g = (k, d) => (typeof iconRenderer !== 'undefined' && iconRenderer.getModuleKindColor && iconRenderer.getModuleKindColor(k)) || d;
    const colors = { weapon: g('weapon', '#ff6a4a'), defense: g('defense', '#4ac8ff'), energy: g('energy', '#ffd24a'), ability: g('ability', '#c08cff') };
    const filter = ui._bayInvFilter || 'all';
    const cs = (ui.STORAGE_CELL_PX | 0) || 56;
    // SHIP grid = every hull slot (empty + filled) as containers, plus unequipped cargo.
    const gridHtml = (ui.renderBayShipInventoryGrid
        ? ui.renderBayShipInventoryGrid(profile, shipId)
        : ui.renderShipStorage(profile, shipId, { extraGridClass: 'hs-pick-grid', tipAction: false }));
    // Station storage too — its cells already carry data-move-to-ship (render-parts-list.js),
    // so a click/drag here moves the part straight onto this ship without a tab switch.
    const stationGridHtml = ui.renderStationStorage(profile, { extraGridClass: 'hs-pick-grid' });
    const ir = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer : null;
    // Native 16×16 sprite grid — size ≥24 triggers Scale2x and looks mushy in these tiny filter buttons.
    const ico = (key, col) => (ir ? String(ir.imgHtml(key, 16, 'hs-pixel', col, false) || '').replace(/\s(?:data-ui-tip|title)="[^"]*"/g, '') : '');
    const fb = [['all', 'ALL', 'hsCraft', '#ffffff'], ['weapon', 'WEAPONS', 'statWeapon', colors.weapon], ['defense', 'DEFENSE', 'statArmor', colors.defense], ['ability', 'ABILITIES', 'statAbilities', colors.ability], ['energy', 'ENERGY', 'statEnergy', colors.energy]]
        .map(([k, l, key, col]) => `<button type="button" class="hs-bay-inv-filter${k === filter ? ' is-active' : ''}" style="--fc:${col}" data-inv-filter="${k}" data-ui-tip="${l}" aria-label="${l}"><span class="is-off">${ico(key, col)}</span><span class="is-on">${ico(key, '#05060a')}</span></button>`).join('');
    return `<div class="hs-slot-picker hs-bay-inv" data-filter="${filter}" style="--cs:${cs}px"><div class="hs-bay-inv-bar"><div class="hs-bay-inv-filters">${fb}</div>` +
        `</div>` +
        `<div class="hs-bay-inv-body">` +
        `<div class="hs-bay-inv-group"><div class="hs-bay-inv-group-label">SHIP</div>${gridHtml}</div>` +
        `<div class="hs-bay-inv-group"><div class="hs-bay-inv-group-label">STATION</div>${stationGridHtml}</div>` +
        `</div></div>`;
};
document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-bay-inv]');
    if (!b || typeof homeStationUI === 'undefined') return;
    e.preventDefault(); e.stopPropagation();
    homeStationUI._bayInv = !homeStationUI._bayInv;
    try { localStorage.setItem('vf_hs_bay_inv', homeStationUI._bayInv ? '1' : '0'); } catch (err) { /* ignore */ }
    // Refit and centre the ship in the visible part of the bay (zoom back to fit).
    homeStationUI._hangarFit = null; homeStationUI._hangarBayZoom = 1; homeStationUI._hangarZoomTarget = 1;
    homeStationUI.createUI();
}, true);
// The grid itself is HomeStationUI.renderShipStorage's own markup (render-parts-list.js —
// the same SHIP STORAGE grid shown on the station tab), which marks its buttons
// draggable="true" for the *station's* pointer-suppressed-native-drag convention
// (bindStorageDragAndDrop). That bind call skips anything inside .hs-bay-inv (the hangar
// drag below needs those cells instead), so nothing else turns off the browser's native
// HTML5 drag for them — do that here, or a native dragstart fights the pointer-based one.
document.addEventListener('dragstart', (e) => {
    if (e.target.closest && e.target.closest('.hs-bay-inv [data-part-id]')) e.preventDefault();
}, true);
// Drag an inventory part onto a slot (reuses the hangar part drag; a plain click does nothing).
// Empty hull slots are also draggable so their grid position can be rearranged.
document.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest && e.target.closest(
        '.hs-bay-inv [data-part-id], .hs-bay-inv .hs-storage-cell.is-ship-slot.is-empty[data-drag-key], '
        // OWNED SHIPS cards (station tab) and the EQUIPMENT tab: empty hull slots can be rearranged there too.
        + '.hs-ship-table .hs-storage-grid[data-storage-target="ship"] .hs-storage-cell.is-ship-slot.is-empty[data-drag-key], '
        + '.hs-equip-inv .hs-storage-grid[data-storage-target="ship"] .hs-storage-cell.is-ship-slot.is-empty[data-drag-key]'
    );
    // Slot-picker modal (.hs-pick-inv) owns its own drag/click → install into THAT slot.
    if (!cell || cell.closest('.hs-pick-inv')
        || e.button !== 0 || typeof homeStationUI === 'undefined') return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY;
    const off = () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', off, true); window.removeEventListener('pointercancel', off, true); };
    const mv = (m) => { if (Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return; off(); homeStationUI.startHangarPartDrag(cell, e); };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', off, true); window.addEventListener('pointercancel', off, true);
}, true);
// Toggle a bay-inventory part's slot state: installed → unequip, not installed → install into
// a free slot that fits (else swap into the first slot that fits). Shared by a plain click
// (the inventory's main gesture: tap a part to slot/unslot it) and right-click (same toggle,
// kept as a muscle-memory alias for players used to the storage grid's right-click equip).
function toggleHangarInventorySlot(cell) {
    if (typeof homeStationUI === 'undefined') return;
    const ui = homeStationUI, slm = shipLoadoutManager;
    const kind = cell.getAttribute('data-part-kind'), id = cell.getAttribute('data-part-id');
    const idx = [];
    ui.overlay.querySelectorAll(`.hs-hangar-slot[data-slot-kind="${kind}"]`).forEach((el) => { const i = Number(el.getAttribute('data-slot-index') || 0); if (idx.indexOf(i) === -1) idx.push(i); });
    idx.sort((a, b) => a - b);
    // Only the slotted copy toggles off — and exactly THIS slot (several copies of one part may
    // sit in several slots); a loose cargo copy of the same part never does.
    if (cell.classList.contains('is-ship-slot')) {
        const own = Number(cell.getAttribute('data-slot-index'));
        const at = Number.isFinite(own) && ui.hangarSlotModuleId(kind, own) === id ? own : idx.find((i) => ui.hangarSlotModuleId(kind, i) === id);
        if (at != null) { ui.applyHangarSlotChoice(kind, at, '', null); return; }
    }
    const fits = (i) => !slm.partFitsSlot || slm.partFitsSlot(ui.hangarShipId, kind, id, i).ok;
    const target = idx.find((i) => !ui.hangarSlotModuleId(kind, i) && fits(i)); // free slots only, never swaps
    if (target == null) { ui.playButtonResult(cell, false, idx.length ? 'NO FREE ' + kind.toUpperCase() + ' SLOT' : 'NO ' + kind.toUpperCase() + ' SLOT'); return; }
    ui.applyHangarSlotChoice(kind, target, id, null);
}
document.addEventListener('contextmenu', (e) => {
    const cell = e.target.closest && e.target.closest('.hs-bay-inv [data-part-id]');
    if (cell && cell.closest('#vf-in-stage-shop')) return;      // the shop toggles on its own
    // Right-click a part sitting in a hull slot: take it out onto the next free non-slot tile.
    if (cell && !cell.closest('.hs-pick-inv') && cell.classList.contains('is-ship-slot') && cell.classList.contains('is-equipped')
        && typeof homeStationUI !== 'undefined') {
        e.preventDefault();
        const kind = cell.getAttribute('data-part-kind');
        const idx = Number(cell.getAttribute('data-slot-index'));
        if (kind && idx >= 0) homeStationUI.applyHangarSlotChoice(kind, idx, '', null);
        return;
    }
    if (!cell || cell.closest('.hs-pick-inv') || cell.classList.contains('is-ship-slot')
        || cell.getAttribute('data-drag-source') === 'ship-slot') return;
    e.preventDefault();
    toggleHangarInventorySlot(cell);
}, true);
// Plain click: same toggle as right-click above. Needs its own flag since the pointerdown
// handler right above already preventDefault()s and arms a drag-or-not watch — a click fired
// without having dragged (the pointerup below the threshold) is this gesture, not a drag.
// button !== 0 guard: a right-click on a <button> still fires a trailing 'click' (button 2) as
// the browser's own activation behavior, after the 'contextmenu' listener above already ran the
// toggle once — without this guard that trailing click ran the same toggle a second time,
// immediately undoing it (equip-then-unequip), which is what made a part vanish on right-click.
document.addEventListener('click', (e) => {
    if (e.button !== 0) return;
    const cell = e.target.closest && e.target.closest('.hs-bay-inv [data-part-id]');
    if (!cell || cell.closest('.hs-pick-inv') || cell.classList.contains('is-ship-slot')
        || cell.getAttribute('data-drag-source') === 'ship-slot') return;
    e.preventDefault();
    e.stopPropagation();
    toggleHangarInventorySlot(cell);
}, true);

// Inventory filter + zoom: applied in place (no re-render), remembered on the UI.
document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-inv-filter]');
    if (!b || typeof homeStationUI === 'undefined') return;
    e.preventDefault();
    const panel = b.closest('.hs-bay-inv');
    if (!panel) return;
    const next = b.getAttribute('data-inv-filter');
    // Slot-picker modal filter is local — don't overwrite the bay sidebar's remembered filter.
    if (!panel.classList.contains('hs-pick-inv')) {
        homeStationUI._bayInvFilter = next;
        try { localStorage.setItem('vf_hs_bay_inv_filter', next); } catch (err) { /* ignore */ }
        // Same chip also filters the PARTS slot list to the right of inventory.
        const parts = homeStationUI.overlay && homeStationUI.overlay.querySelector('.hs-hangar-parts');
        if (parts) parts.setAttribute('data-filter', next);
    }
    panel.setAttribute('data-filter', next);
    panel.querySelectorAll('[data-inv-filter]').forEach((x) => x.classList.toggle('is-active', x === b));
}, true);

// The inventory switch and its filter are remembered across reloads; restored synchronously
// in HomeStationUI.createUI() (create-ui.js) before the first render/draw, since this
// DOMContentLoaded listener fired too late and raced the hangar tab's own first paint.

/** Left click on an empty slot: grow it (S+S stacked → M, M+M side by side → L); at the largest possible size back to S. */
physicalItem.cycleSlotSize = function (ui, cell) {
    const slm = shipLoadoutManager;
    const grid = cell.closest('.hs-storage-grid');
    const r = cell.getBoundingClientRect();
    const t = grid && physicalItem.gridTarget(cell, r.left, r.top);
    if (!t) return false;
    const sh = cell.getAttribute('data-drag-ship') || grid.getAttribute('data-ship');
    const kind = cell.getAttribute('data-part-kind') || cell.getAttribute('data-slot-pick');
    const idx = Number(cell.getAttribute('data-slot-index'));
    const [col, row, w, h] = t.at(cell);
    const toast = (m) => { if (ui.showStatusToast) ui.showStatusToast(m); };
    const keyOf = (c) => c.getAttribute('data-drag-key') || ((physicalItem.BUCKET_OF_KIND[c.getAttribute('data-part-kind')] || c.getAttribute('data-part-kind')) + ':' + c.getAttribute('data-part-id'));
    const pos = {};
    t.all.forEach((c) => { const [c0, r0] = t.at(c); pos[keyOf(c)] = [c0, r0]; });
    // Partner: an empty slot of the same kind and footprint, the nearest one first.
    const dist = (c) => { const [c0, r0] = t.at(c); return Math.abs(c0 - col) + Math.abs(r0 - row); };
    const partner = t.all.filter((c) => {
        if (c === cell || !c.classList.contains('is-ship-slot') || !c.classList.contains('is-empty')
            || c.getAttribute('data-part-kind') !== kind || c.hasAttribute('data-packed') || c.hasAttribute('data-capsule')) return false;
        const [, , cw, ch] = t.at(c);
        return cw === w && ch === h;
    }).sort((x, y) => dist(x) - dist(y))[0];
    if (partner) {
        const [oCol, oRow] = t.at(partner), oIdx = Number(partner.getAttribute('data-slot-index'));
        const [host, donor] = oRow < row || oCol < col ? [oIdx, idx] : [idx, oIdx];
        const res = slm.mergeEmptySlots(sh, kind, host, donor);
        if (res.ok) {
            pos['slot:' + kind + ':' + host] = [Math.min(col, oCol), Math.min(row, oRow)];
            delete pos['slot:' + kind + ':' + donor];
            profileManager.freezeStoragePositions(ui.getProfile(), 'ship', sh, pos);
            ui.createUI();
            return true;
        }
        if (res.reason !== 'MAX SIZE') { toast(res.reason); return false; }
    }
    // Largest size reached (or nothing to join): split back down to single S slots.
    const pieces = [idx];
    const freed = [];
    for (let i = 0; i < pieces.length; i++) {
        for (let guard = 0; guard < 8; guard++) {
            let donor = slm.splitLastSlot(sh, kind, pieces[i]);
            if (donor == null) donor = slm.splitBaseSlot(sh, kind, pieces[i]);
            if (donor == null) break;
            pieces.push(donor);
            freed.push(donor);
        }
    }
    if (!freed.length) { toast('NO SECOND EMPTY ' + String(kind).toUpperCase() + ' SLOT TO JOIN'); return false; }
    const tiles = [];
    for (let y = row; y < row + h; y++) for (let x = col; x < col + w; x++) tiles.push([x, y]);
    [idx].concat(freed).forEach((n, i) => { if (tiles[i]) pos['slot:' + kind + ':' + n] = tiles[i]; });
    profileManager.freezeStoragePositions(ui.getProfile(), 'ship', sh, pos);
    ui.createUI();
    return true;
};
document.addEventListener('click', (e) => {
    const cell = e.target.closest && e.target.closest('.hs-storage-grid .hs-storage-cell.is-ship-slot.is-empty:not([data-packed]):not([data-capsule]):not([data-equip-select])');
    if (!cell || e.button !== 0 || cell.closest('.hs-bay-inv') || typeof homeStationUI === 'undefined') return;
    if (homeStationUI._storageDragEndT && performance.now() - homeStationUI._storageDragEndT < 400) return;
    e.preventDefault();
    e.stopPropagation();
    physicalItem.cycleSlotSize(homeStationUI, cell);
}, true);
