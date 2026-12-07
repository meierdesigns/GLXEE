"use strict";

// PlanetSVGManager: a bigger, more detailed "hero" planet per faction, used
// as an animated backdrop behind the faction-pick wizard card (instead of a
// generic in-game globe). Reuses the same spin-frame rotation pipeline
// (spin-frames.js) at a higher detail grid.
extendClass(PlanetSVGManager, {
    /** Registers (once) and returns the spin model for faction `factionId`'s hero planet. */
    getHeroPlanetSpinModel(factionId, detail) {
        const faction = String(factionId || 'pirate').toLowerCase();
        const id = 'hero-' + faction;
        // getPlanetSpinModel() always re-derives this id's spec via getPlanetSVG()
        // (ensurePlanetGraphic), which for an id with no planetConfigManager entry
        // falls back to namedStyles[id]/namedPalettes[id] (defaulting to gray if
        // unset). Registering the faction's real style/color there — instead of
        // pre-seeding planetSpecs directly — lets that shared fallback path pick
        // up the right look without having to special-case the spin-model lookup
        // (which is shared by every other planet in the game and must not change).
        this.namedPalettes = this.namedPalettes || {};
        this.namedStyles = this.namedStyles || {};
        if (!this.namedPalettes[id]) {
            const style = this.resolveIconStyle ? this.resolveIconStyle(null, faction) : 'banded';
            const pal = (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle)
                ? factionShipStyles.getFactionStyle(faction) : null;
            this.namedPalettes[id] = (pal && pal.hull) || this.namedPalettes[faction] || '#808080';
            this.namedStyles[id] = style;
        }
        return this.getPlanetSpinModel(id, detail || 16);
    }
});

// Orbital station of a faction in three build-out stages. GrafikRen writes
// assets/stations/sprites/station-<faction>-t<1-3>.png; until then this pixel art is used.
const FACTION_STATION_TIERS = [1, 2, 3];

function factionStationKey(faction, tier) {
    return 'station-' + String(faction || 'terran').toLowerCase() + '-t' + tier;
}

// Art grid (shown at whole multiples, so every cell stays a crisp square) and the middle of the hangar mouth on it (ships launch from there).
const FACTION_STATION_ART = 128;
const FACTION_STATION_EXIT = { x: 0.5, y: 0.83 };

// Per-faction station settings (GrafikRen card STATION). Stored as a vf_ key, so the dev settings sync keeps them.
const STATION_SETTINGS_KEY = 'vf_station_settings_v1';
const STATION_DEFAULTS = { bright: 100, size: 0, posX: 0, posY: 0, bob: 3, exitX: 50, exitY: 83 };

function factionStationSettings(faction) {
    if (!factionStationSettings.all) {
        try { factionStationSettings.all = JSON.parse(localStorage.getItem(STATION_SETTINGS_KEY) || '{}') || {}; }
        catch (e) { factionStationSettings.all = {}; }
    }
    return Object.assign({}, STATION_DEFAULTS, factionStationSettings.all[faction]);
}

/** `values` = null puts the faction back to the defaults. */
function saveFactionStationSettings(faction, values) {
    factionStationSettings(faction);
    if (values) factionStationSettings.all[faction] = values; else delete factionStationSettings.all[faction];
    try { localStorage.setItem(STATION_SETTINGS_KEY, JSON.stringify(factionStationSettings.all)); } catch (e) { /* ignore */ }
}

/**
 * Saved station picture for `path`: calls done(img), or done(null) if there is none (then the built-in art applies).
 * Nothing is drawn before that, so the built-in art never flashes up first. Known pictures answer at once.
 */
function loadStationImage(path, done) {
    const cache = loadStationImage.cache || (loadStationImage.cache = Object.create(null));
    let hit = cache[path];
    if (!hit) {
        hit = cache[path] = { img: null, ready: false, waiting: [] };
        const img = new Image();
        const finish = (ok) => {
            hit.img = ok ? img : null;
            hit.ready = true;
            hit.waiting.splice(0).forEach((fn) => fn(hit.img));
        };
        img.onload = () => finish(true);
        img.onerror = () => finish(false);
        img.src = path + '?v=' + Date.now();
    }
    if (hit.ready) done(hit.img); else hit.waiting.push(done);
}

if (typeof window !== 'undefined' && window.addEventListener) {
    // A newly accepted render replaces the remembered picture.
    window.addEventListener('vf-asset-accepted', (e) => {
        if (loadStationImage.cache && e.detail && e.detail.entry) delete loadStationImage.cache[e.detail.entry.targetPath];
    });
}

/** Faction colour of a station (same accent the ships wear). */
function factionStationColor(faction) {
    const pal = (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle)
        ? factionShipStyles.getFactionStyle(faction) : null;
    return (pal && (pal.accent || pal.hull)) || '#7ec8ff';
}

/** Draw the visible part of `source` into the art grid at the same size for every faction, centred. */
function fitFactionStationArt(x, source) {
    const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height;
    const probe = document.createElement('canvas');
    probe.width = w;
    probe.height = h;
    const px = probe.getContext('2d');
    px.drawImage(source, 0, 0);
    const d = px.getImageData(0, 0, w, h).data;
    let l = w, r = -1, t = h, b = -1;
    for (let p = 0; p < w * h; p++) {
        if (d[p * 4 + 3] < 128) continue;
        const i = p % w, j = (p / w) | 0;
        l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, j); b = Math.max(b, j);
    }
    if (r < l) return;
    const n = FACTION_STATION_ART, bw = r - l + 1, bh = b - t + 1;
    const k = n * 0.88 / Math.max(bw, bh);
    x.imageSmoothingEnabled = k < 1;
    x.drawImage(probe, l, t, bw, bh, Math.round((n - bw * k) / 2), Math.round((n - bh * k) / 2), Math.round(bw * k), Math.round(bh * k));
    // The hangar exit is set for art standing on the 93 % baseline: remember how far this art ends from it.
    x.canvas.exitShift = (n + bh * k) / 2 / n - 0.93;
}

/** Multiply the grey station art with the faction colour, keeping its own alpha. */
function tintFactionStation(canvas, faction) {
    const mask = document.createElement('canvas');
    mask.width = canvas.width;
    mask.height = canvas.height;
    mask.getContext('2d').drawImage(canvas, 0, 0);
    const x = canvas.getContext('2d');
    x.globalCompositeOperation = 'multiply';
    x.fillStyle = factionStationColor(faction);
    x.fillRect(0, 0, canvas.width, canvas.height);
    const bright = factionStationSettings(faction).bright / 100;
    if (bright !== 1) {
        x.globalCompositeOperation = bright < 1 ? 'source-over' : 'lighter';
        x.globalAlpha = bright < 1 ? 1 - bright : (bright - 1) * 0.6;
        x.fillStyle = bright < 1 ? '#000000' : factionStationColor(faction);
        x.fillRect(0, 0, canvas.width, canvas.height);
        x.globalAlpha = 1;
    }
    x.globalCompositeOperation = 'destination-in';
    x.drawImage(mask, 0, 0);
    x.globalCompositeOperation = 'source-over';
}

/**
 * Grey pixel art, laid out in 192 units on the FACTION_STATION_ART grid (a luminance mask, tinted by the caller). Every faction has its own architecture:
 * terran = modular navy yard, kronax = clawed fortress, voidborn = grown hive, pirate = hollowed asteroid,
 * machine = hex lattice. All open their hangar at the bottom centre (FACTION_STATION_EXIT).
 */
function drawFactionStationArt(ctx, faction, tier) {
    const f = String(faction || 'terran').toLowerCase();
    const k = stationBrush(ctx);
    const draw = { kronax: drawKronaxStation, voidborn: drawVoidbornStation, pirate: drawPirateStation, machine: drawMachineStation }[f]
        || drawTerranStation;
    draw(k, tier);
}

/** Crisp (no anti-aliasing) shapes for the station art. */
function stationBrush(ctx) {
    const tones = { seam: '#262626', black: '#121212', dark: '#4a4a4a', mid: '#848484', light: '#c4c4c4', glow: '#ffffff' };
    const s = FACTION_STATION_ART / 192;
    // Snap both edges to the grid; thin details keep at least one cell.
    const box = (x, y, w, h, t) => {
        if (w <= 0 || h <= 0) return;
        const x0 = Math.round(x * s), y0 = Math.round(y * s);
        ctx.fillStyle = tones[t];
        ctx.fillRect(x0, y0, Math.max(1, Math.round((x + w) * s) - x0), Math.max(1, Math.round((y + h) * s) - y0));
    };
    // Scanline polygon fill.
    const poly = (pts, t) => {
        const ys = pts.map((p) => p[1]);
        for (let y = Math.floor(Math.min(...ys)); y < Math.max(...ys); y++) {
            const xs = [];
            pts.forEach((a, i) => {
                const b = pts[(i + 1) % pts.length];
                if ((a[1] <= y + 0.5) !== (b[1] <= y + 0.5)) xs.push(a[0] + (y + 0.5 - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
            });
            xs.sort((a, b) => a - b);
            for (let i = 0; i + 1 < xs.length; i += 2) box(xs[i], y, Math.max(1, Math.round(xs[i + 1] - xs[i])), 1, t);
        }
    };
    const oval = (cx, cy, rx, ry, t) => {
        for (let y = -ry; y < ry; y++) {
            const half = rx * Math.sqrt(Math.max(0, 1 - ((y + 0.5) / ry) ** 2));
            box(cx - half, cy + y, half * 2, 1, t);
        }
    };
    const line = (x0, y0, x1, y1, w, t) => {
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
        for (let i = 0; i <= n; i++) box(x0 + (x1 - x0) * i / n - w / 2, y0 + (y1 - y0) * i / n - w / 2, w, w, t);
    };
    const mirror = (pts) => pts.map((p) => [192 - p[0], p[1]]);
    return {
        box, poly, oval, line,
        /** Polygon on both sides of the middle. */
        both: (pts, t) => { poly(pts, t); poly(mirror(pts), t); },
        lamp: (x, y, s) => box(x - (s || 2) / 2, y - (s || 2) / 2, s || 2, s || 2, 'glow')
    };
}

function drawTerranStation(k, tier) {
    // Plated block with lit top edge and seams.
    const hull = (x, y, w, h, t) => {
        k.box(x, y, w, h, t || 'mid');
        k.box(x, y, w, 2, 'light'); k.box(x, y + h - 2, w, 2, 'dark');
        for (let sx = x + 9; sx < x + w - 3; sx += 11) k.box(sx, y + 3, 1, h - 6, 'seam');
    };
    const windows = (x, y, n) => { for (let i = 0; i < n; i++) k.box(x + i * 5, y, 2, 2, i % 4 === 3 ? 'dark' : 'glow'); };
    // Solar arrays: grids of cells on booms.
    const array = (x, y, cols, rows) => {
        for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
            k.box(x + c * 9, y + r * 13, 7, 11, 'dark'); k.box(x + c * 9, y + r * 13, 7, 1, 'light'); k.box(x + c * 9 + 3, y + r * 13 + 1, 1, 10, 'mid');
        }
    };
    k.box(20, 78, 152, 4, 'light');
    array(8, 46, 3, 2); array(158, 46, 3, 2);
    if (tier >= 2) {
        array(8, 88, 3, 2); array(158, 88, 3, 2);
        // Habitat ring seen at a slant.
        k.oval(96, 58, 66, 22, 'light'); k.oval(96, 58, 60, 17, 'dark'); k.oval(96, 58, 54, 13, 'black');
        for (let a = 0; a < 24; a++) k.lamp(96 + Math.cos(a / 24 * Math.PI * 2) * 63, 58 + Math.sin(a / 24 * Math.PI * 2) * 19.5);
    }
    if (tier >= 3) {
        hull(70, 4, 52, 18); windows(76, 11, 9);
        k.box(95, 0, 2, 5, 'light'); k.line(70, 8, 46, 2, 2, 'mid'); k.line(122, 8, 146, 2, 2, 'mid'); k.lamp(46, 2, 3); k.lamp(146, 2, 3);
        hull(34, 100, 16, 52); hull(142, 100, 16, 52);
        for (let y = 108; y < 148; y += 9) { k.lamp(42, y); k.lamp(150, y); }
        k.box(50, 126, 8, 4, 'light'); k.box(134, 126, 8, 4, 'light');
    }
    hull(78, 20, 36, 98);
    hull(86, 12, 20, 10, 'light'); k.box(95, 4, 2, 8, 'light'); k.lamp(96, 4, 4);
    for (let y = 30; y < 104; y += 12) windows(82, y, 6);
    hull(50, 112, 92, 22); windows(56, 121, 17);
    hull(50, 134, 16, 48); hull(126, 134, 16, 48);
    k.box(66, 134, 60, 46, 'black');
    for (let i = 0; i < 4; i++) { k.box(70 + i * 6, 172 - i * 9, 52 - i * 12, 2, i % 2 ? 'mid' : 'dark'); k.lamp(70 + i * 6, 169 - i * 9); k.lamp(122 - i * 6, 169 - i * 9); }
    k.box(65, 134, 3, 46, 'light'); k.box(124, 134, 3, 46, 'light');
    k.box(52, 182, 24, 4, 'dark'); k.box(116, 182, 24, 4, 'dark');
}

function drawKronaxStation(k, tier) {
    // Pincers that reach down around the hangar.
    k.both([[62, 70], [28, 92], [12, 132], [18, 168], [44, 190], [34, 158], [38, 126], [52, 106], [72, 100]], 'mid');
    k.both([[28, 92], [12, 132], [18, 168], [44, 190], [26, 160], [24, 130], [36, 104]], 'light');
    k.both([[34, 158], [54, 168], [40, 172]], 'light');
    if (tier >= 2) {
        k.both([[60, 66], [2, 52], [26, 70], [8, 84], [58, 92]], 'dark');
        k.both([[60, 66], [2, 52], [30, 64]], 'light');
        k.both([[24, 114], [0, 120], [18, 128]], 'light'); k.both([[22, 144], [2, 158], [22, 156]], 'light');
    }
    if (tier >= 3) {
        k.both([[72, 46], [40, 24], [30, 0], [52, 18], [82, 34]], 'mid');
        k.both([[40, 24], [30, 0], [46, 20]], 'glow');
        k.both([[64, 52], [34, 40], [48, 54], [28, 58], [62, 66]], 'dark');
        k.poly([[84, 30], [96, 0], [108, 30]], 'light');
    }
    // Armoured wedge head.
    k.poly([[96, 14], [124, 44], [146, 62], [128, 110], [140, 136], [52, 136], [64, 110], [46, 62], [68, 44]], 'mid');
    k.poly([[96, 14], [96, 62], [46, 62], [68, 44]], 'light');
    k.poly([[96, 14], [124, 44], [146, 62], [96, 62]], 'dark');
    k.line(46, 63, 146, 63, 3, 'seam'); k.line(64, 110, 128, 110, 3, 'seam'); k.line(96, 64, 96, 108, 2, 'seam');
    // Slit eyes.
    k.both([[62, 76], [88, 88], [86, 94], [64, 86]], 'glow');
    k.both([[72, 98], [90, 102], [76, 106]], 'light');
    // Jaw hangar with fangs.
    k.poly([[56, 130], [136, 130], [128, 186], [64, 186]], 'dark');
    k.poly([[66, 136], [126, 136], [120, 180], [72, 180]], 'black');
    for (let x = 68; x < 122; x += 11) { k.poly([[x, 136], [x + 8, 136], [x + 4, 148]], 'light'); }
    for (let x = 74; x < 116; x += 11) { k.poly([[x, 180], [x + 8, 180], [x + 4, 170]], 'light'); }
    for (let i = 0; i < 3; i++) { k.lamp(76 + i * 5, 168 - i * 8, 3); k.lamp(116 - i * 5, 168 - i * 8, 3); }
}

function drawVoidbornStation(k, tier) {
    // Curved, tapering tendril.
    const vine = (x0, y0, cx, cy, x1, y1, w, t) => {
        for (let i = 0; i <= 40; i++) {
            const u = i / 40, v = 1 - u;
            const x = v * v * x0 + 2 * v * u * cx + u * u * x1, y = v * v * y0 + 2 * v * u * cy + u * u * y1;
            const r = Math.max(1.5, w * (1 - u * 0.8));
            k.oval(x, y, r, Math.round(r), t);
        }
        k.lamp(x1, y1, 3);
    };
    const pair = (x0, y0, cx, cy, x1, y1, w, t) => { vine(x0, y0, cx, cy, x1, y1, w, t); vine(192 - x0, y0, 192 - cx, cy, 192 - x1, y1, w, t); };
    pair(76, 118, 22, 118, 20, 182, 8, 'dark');
    pair(70, 90, 14, 78, 8, 124, 6, 'mid');
    if (tier >= 2) { pair(74, 64, 18, 56, 22, 14, 7, 'dark'); pair(84, 128, 44, 160, 54, 190, 5, 'mid'); pair(56, 88, 30, 100, 44, 138, 4, 'dark'); }
    if (tier >= 3) {
        pair(88, 40, 50, 30, 56, 0, 6, 'mid'); pair(60, 76, 0, 34, 4, 70, 4, 'dark');
        [[32, 62], [160, 62], [24, 150], [168, 150]].forEach(([x, y]) => { k.oval(x, y, 13, 16, 'mid'); k.oval(x - 3, y - 4, 7, 9, 'light'); k.oval(x, y + 3, 4, 5, 'glow'); });
    }
    // Bulb: layered petals over a seed pod.
    k.poly([[96, 2], [112, 34], [96, 52], [80, 34]], 'light');
    k.oval(96, 80, 44, 54, 'mid');
    k.both([[96, 26], [62, 44], [50, 86], [68, 126], [66, 82], [78, 50]], 'dark');
    k.both([[58, 54], [44, 46], [52, 70]], 'light');
    k.oval(84, 58, 16, 22, 'light');
    // Eye cluster.
    k.oval(96, 78, 15, 20, 'black'); k.oval(96, 78, 7, 14, 'glow'); k.oval(96, 78, 2, 11, 'black');
    [[74, 90], [118, 90], [80, 106], [112, 106], [96, 114]].forEach(([x, y]) => { k.oval(x, y, 5, 5, 'seam'); k.oval(x, y, 3, 3, 'glow'); });
    // Maw the ships swim out of, with thorn lips.
    k.oval(96, 154, 44, 32, 'dark');
    k.oval(96, 156, 33, 25, 'black');
    for (let a = 0; a < 14; a++) {
        const t = a / 14 * Math.PI * 2, x = 96 + Math.cos(t) * 33, y = 156 + Math.sin(t) * 25;
        k.line(x, y, 96 + Math.cos(t) * 23, 156 + Math.sin(t) * 17, 2, 'light');
    }
    k.oval(96, 164, 9, 6, 'mid'); k.lamp(96, 164, 4);
}

function drawPirateStation(k, tier) {
    const crate = (x, y, w, h, t) => {
        k.box(x, y, w, h, t); k.box(x, y, w, 2, 'light'); k.box(x, y + h - 2, w, 2, 'seam');
        for (let sx = x + 4; sx < x + w - 2; sx += 5) k.box(sx, y + 3, 1, h - 6, 'seam');
    };
    if (tier >= 2) {
        // Crane arm with a hanging container, left; salvaged ship hulk, right.
        k.line(52, 80, 6, 36, 5, 'mid'); k.line(52, 96, 6, 36, 2, 'dark'); k.line(8, 38, 8, 92, 1, 'light'); crate(0, 92, 24, 16, 'mid');
        k.poly([[134, 96], [190, 112], [186, 128], [160, 134], [132, 124]], 'mid');
        k.poly([[160, 134], [186, 128], [180, 148]], 'dark'); k.line(138, 110, 182, 118, 2, 'seam'); k.lamp(176, 124, 3); k.lamp(164, 122, 3);
    }
    if (tier >= 3) {
        crate(112, 4, 36, 20, 'dark'); crate(122, 24, 22, 14, 'mid'); k.line(130, 38, 118, 62, 4, 'mid');
        k.line(62, 54, 40, 4, 3, 'light'); k.poly([[40, 4], [12, 10], [20, 18], [10, 26], [46, 22]], 'dark');
        k.oval(28, 15, 5, 4, 'glow'); k.box(25, 19, 6, 3, 'glow');
        k.line(150, 70, 188, 40, 5, 'dark'); k.line(188, 40, 190, 22, 3, 'light'); k.lamp(190, 22, 4);
        crate(14, 140, 30, 18, 'dark'); k.line(44, 148, 56, 144, 4, 'mid');
    }
    // The rock.
    k.poly([[84, 30], [118, 38], [128, 58], [152, 72], [148, 108], [160, 136], [138, 180], [112, 190], [74, 186], [46, 170], [34, 132], [46, 108], [38, 80], [62, 62], [66, 40]], 'dark');
    k.poly([[84, 30], [92, 60], [66, 84], [38, 80], [62, 62], [66, 40]], 'mid');
    k.poly([[118, 38], [128, 58], [152, 72], [120, 80], [102, 56]], 'mid');
    k.poly([[34, 132], [60, 124], [58, 156], [46, 170]], 'mid');
    [[70, 58, 9], [128, 94, 11], [52, 100, 6], [142, 152, 8], [100, 44, 5]].forEach(([x, y, r]) => { k.oval(x, y, r, r, 'seam'); k.oval(x + 1, y + 2, r - 3, r - 3, 'dark'); });
    // Bolted-on huts, pipes.
    crate(84, 66, 34, 18, 'mid'); crate(60, 90, 28, 22, 'light'); crate(104, 88, 20, 30, 'mid');
    k.line(74, 112, 74, 126, 4, 'light'); k.line(114, 84, 114, 66, 3, 'light'); k.line(88, 100, 104, 100, 3, 'mid');
    [[90, 74], [98, 74], [108, 74], [68, 100], [78, 100], [110, 96], [110, 108]].forEach(([x, y]) => k.lamp(x, y, 3));
    k.line(94, 30, 94, 12, 2, 'light'); k.lamp(94, 12, 3);
    // Cave hangar propped open with girders.
    k.poly([[70, 134], [86, 124], [112, 128], [126, 146], [122, 182], [68, 182], [62, 154]], 'black');
    k.line(64, 134, 70, 184, 4, 'light'); k.line(128, 140, 122, 184, 4, 'light'); k.line(62, 134, 130, 138, 4, 'mid');
    for (let x = 68; x < 124; x += 14) { k.line(x, 136, x + 8, 128, 2, 'light'); }
    k.lamp(80, 170, 3); k.lamp(96, 160, 3); k.lamp(112, 170, 3);
}

function drawMachineStation(k, tier) {
    const hexPts = (cx, cy, r) => [0, 1, 2, 3, 4, 5].map((i) => [cx + Math.cos(i * Math.PI / 3) * r, cy + Math.sin(i * Math.PI / 3) * r]);
    // Nested hexagon node.
    const node = (cx, cy, r) => {
        k.poly(hexPts(cx, cy, r), 'light'); k.poly(hexPts(cx, cy, r - 3), 'mid'); k.poly(hexPts(cx, cy, r * 0.55), 'black');
        k.poly(hexPts(cx, cy, r * 0.28), 'glow');
    };
    const link = (a, b) => { k.line(a[0], a[1], b[0], b[1], 5, 'dark'); k.line(a[0], a[1], b[0], b[1], 1, 'glow'); };
    const core = [96, 68];
    const inner = [[38, 68], [154, 68]];
    inner.forEach((p) => { link(core, p); link(p, [60, 140]); });
    link([38, 68], [60, 140]); link([154, 68], [132, 140]);
    if (tier >= 2) {
        [[52, 22], [140, 22], [18, 128], [174, 128]].forEach((p, i) => { link(i < 2 ? core : inner[i - 2], p); node(p[0], p[1], 17); });
        link([52, 22], [140, 22]); link([52, 22], [38, 68]); link([140, 22], [154, 68]);
    }
    if (tier >= 3) {
        [[96, 12], [12, 38], [180, 38], [28, 176], [164, 176]].forEach((p) => node(p[0], p[1], 12));
        link([96, 24], [96, 38]); link([12, 38], [38, 68]); link([180, 38], [154, 68]); link([28, 176], [18, 128]); link([164, 176], [174, 128]);
        link([12, 38], [52, 22]); link([180, 38], [140, 22]); link([28, 176], [60, 160]); link([164, 176], [132, 160]);
    }
    inner.forEach((p) => node(p[0], p[1], 20));
    node(core[0], core[1], 38);
    k.box(70, 104, 52, 22, 'mid'); k.box(70, 104, 52, 2, 'light');
    for (let x = 74; x < 120; x += 8) k.box(x, 110, 3, 12, 'glow');
    // Hexagonal gate.
    k.poly(hexPts(96, 156, 40), 'light'); k.poly(hexPts(96, 156, 36), 'dark'); k.poly(hexPts(96, 156, 29), 'black');
    k.poly(hexPts(96, 156, 18), 'seam'); k.poly(hexPts(96, 156, 15), 'black');
    hexPts(96, 156, 33).forEach((p) => k.lamp(p[0], p[1], 4));
    k.lamp(96, 156, 4);
}
