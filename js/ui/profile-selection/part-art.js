"use strict";

// Pixel art of the start parts: every part has its own picture. Colour says what it does, the casing
// says what type of slot it takes. 16×16 px per slot tile; long guns are longer in tall slots.
(function () {
    const { G, ALIAS } = window.vfItemGlyphs;
    // What a part does decides its colour: [light, body, shade].
    const HUE = {
        beam: ['#e6fbff', '#4fc8ff', '#1f5c86'], heavy: ['#fff0c8', '#ff9a3c', '#8a3d12'], spread: ['#fff6b0', '#e8c547', '#7a5f12'],
        living: ['#eaffd0', '#7ddc55', '#2f6b2a'], arcane: ['#f4dcff', '#b46bff', '#4d2486'], metal: ['#eef2f8', '#9aa8bd', '#46536b'],
        shield: ['#dff0ff', '#5a96ff', '#23418f'], mirror: ['#fff6c0', '#ffd24a', '#7d5c10'], absorb: ['#dcffe4', '#4fe08a', '#175a38'],
        fire: ['#ffe2b0', '#ff6a2a', '#7a2410'], ice: ['#ffffff', '#8fe0ff', '#2a6f9a'], tech: ['#e0fff8', '#3fe0c0', '#146256'],
        aim: ['#ffe0e0', '#ff5d6c', '#7a1f30'], dodge: ['#efe4ff', '#9d8cff', '#3d327e'], energy: ['#e8ffd8', '#8cf04a', '#2e6b16']
    };
    // Weapons: one strong, clearly different colour per way of shooting.
    const SHOT_HUE = {
        cyan: ['#ffffff', '#35d6ff', '#0b5573'], white: ['#ffffff', '#dfe8ff', '#4a5680'], pink: ['#ffe3f4', '#ff4fb8', '#72144f'],
        yellow: ['#fffbd0', '#ffe01f', '#6e5a00'], orange: ['#ffe8cc', '#ff8a14', '#7a3400'], red: ['#ffdcd4', '#ff3b30', '#6e0f0c'],
        green: ['#e8ffd6', '#4ee63a', '#155c10'], violet: ['#f0e0ff', '#a64dff', '#3d1177']
    };
    const WEAPON_SHOT = {
        laser: 'cyan', laser_twin: 'cyan',                                                  // beams
        burst: 'pink', burst_carbine: 'pink', pulse_array: 'pink',                          // bursts
        railgun: 'white', lance_driver: 'white', pierce: 'white', hex_lance: 'white',       // piercing
        rapid: 'yellow', fang_repeater: 'yellow', claw_beam: 'yellow',                      // rapid fire
        spread: 'orange', spike_burst: 'orange', grave_scatter: 'orange',                   // spread
        plasma: 'red', siege_maw: 'red', missile: 'red',                                    // heavy hitters
        wave: 'green', spore_needle: 'green', tide_arc: 'green',                            // waves and spores
        ion: 'violet', nova: 'violet', core_driver: 'violet'                                // ion charge
    };
    const PART_HUE = {
        laser: 'beam', burst_carbine: 'beam', lance_driver: 'beam', railgun: 'arcane', claw_beam: 'living', pierce: 'ice',
        plasma: 'heavy', siege_maw: 'fire', fang_repeater: 'aim', spike_burst: 'fire', rapid: 'spread', spread: 'spread', grave_scatter: 'spread', burst: 'spread',
        wave: 'living', spore_needle: 'living', tide_arc: 'tech', hex_lance: 'arcane', ion: 'arcane', nova: 'fire', pulse_array: 'tech', core_driver: 'arcane', missile: 'heavy',
        shield_generator: 'shield', picket_shield: 'mirror', mirror_node_shield: 'mirror', ember_shield: 'fire', leech_shield: 'absorb', prism_bloom_shield: 'arcane',
        ablative_armor: 'metal', slag_armor: 'heavy', bark_armor: 'living', rivet_armor: 'spread', lattice_armor: 'tech', reflex_shell: 'absorb',
        drone_call: 'tech', freeze_shots: 'ice', bio_spores: 'living', ember_burst: 'fire', scrap_mines: 'spread',
        targeting_suite: 'aim', powerful_cannon: 'heavy', blood_fury: 'aim', weapon_systems: 'metal', rapid_fire: 'spread', overclock_loop: 'mirror', looter_rig: 'spread',
        vector_jets: 'beam', ram_burners: 'fire', servo_thrust: 'tech', seer_pod: 'arcane', drift_tendrils: 'living', ghost_sails: 'dodge'
    };
    const cache = {};

    const UP = 4;   // screen px per art pixel: room for bevels and soft light

    /** Moulded-plastic finish: bevelled casing, gloss, and the motif raised with its own edge light and shadow. */
    function plastic(base, glyph, W, H, light) {
        const out = document.createElement('canvas');
        out.width = W * UP; out.height = H * UP;
        const c = out.getContext('2d');
        const w = out.width, h = out.height;
        const solid = (data, x, y) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > 0;
        const bevel = (cv, hi, lo) => {
            const d = cv.getContext('2d').getImageData(0, 0, W, H).data;
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                if (!solid(d, x, y)) continue;
                const X = x * UP, Y = y * UP;
                c.fillStyle = hi;
                if (!solid(d, x, y - 1)) c.fillRect(X, Y, UP, 2);
                if (!solid(d, x - 1, y)) c.fillRect(X, Y, 2, UP);
                c.fillStyle = lo;
                if (!solid(d, x, y + 1)) c.fillRect(X, Y + UP - 2, UP, 2);
                if (!solid(d, x + 1, y)) c.fillRect(X + UP - 2, Y, 2, UP);
            }
        };
        c.imageSmoothingEnabled = false;
        c.drawImage(base, 0, 0, w, h);
        bevel(base, 'rgba(255,255,255,0.55)', 'rgba(0,0,0,0.6)');
        // Light from above: brighter top, deeper bottom (only on the casing itself).
        c.globalCompositeOperation = 'source-atop';
        const shine = c.createLinearGradient(0, 0, 0, h);
        shine.addColorStop(0, 'rgba(255,255,255,0.28)');
        shine.addColorStop(0.45, 'rgba(255,255,255,0.02)');
        shine.addColorStop(1, 'rgba(0,0,0,0.4)');
        c.fillStyle = shine;
        c.fillRect(0, 0, w, h);
        // Drop shadow of the raised motif.
        const sh = document.createElement('canvas');
        sh.width = W; sh.height = H;
        const s = sh.getContext('2d');
        s.drawImage(glyph, 0, 0);
        s.globalCompositeOperation = 'source-in';
        s.fillStyle = '#000';
        s.fillRect(0, 0, W, H);
        c.globalAlpha = 0.55;
        c.drawImage(sh, 3, 5, w, h);
        c.globalAlpha = 1;
        c.globalCompositeOperation = 'source-over';
        c.shadowColor = light;
        c.shadowBlur = 6;
        c.drawImage(glyph, 0, 0, w, h);
        c.shadowBlur = 0;
        bevel(glyph, 'rgba(255,255,255,0.8)', 'rgba(0,0,0,0.45)');
        // Glossy corner glint.
        c.fillStyle = 'rgba(255,255,255,0.22)';
        c.fillRect(2 * UP, UP + 2, Math.round(w * 0.32), 2);
        c.fillRect(UP + 2, 2 * UP, 2, Math.round(h * 0.18));
        return out;
    }

    /** Data URL of a part's picture, `tw`×`th` slot tiles; null without a canvas. */
    function draw(kind, id, tw, th) {
        const full = String(id || ''), mark = /_l$/.test(full) ? 2 : /_m$/.test(full) ? 1 : 0;
        const base = full.replace(/_[ml]$/, '').replace(/^energy_core_.*/, 'energy');
        const key = kind + '|' + full + '|' + tw + 'x' + th;
        if (cache[key]) return cache[key];
        const W = 16 * tw, H = 16 * th;
        const cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        const c = cv.getContext('2d');
        if (!c) return null;
        // Energy cores wear their faction's colour.
        const core = /^energy_core_([a-z]+)_/.exec(full);
        const coreHue = core && { terran: 'beam', kronax: 'fire', voidborn: 'living', pirate: 'spread', machine: 'tech' }[core[1]];
        const hueKey = coreHue || PART_HUE[base] || (kind === 'energy' ? 'energy' : /dodge|evasion/.test(base) ? 'dodge' : kind === 'defense' ? 'shield' : kind === 'ability' ? 'tech' : 'metal');
        const [light, body, shade] = (kind === 'weapon' && SHOT_HUE[WEAPON_SHOT[base]]) || HUE[hueKey];
        const px = (x, y, w, h, color) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
        // One finish for every part: the casing wears the part's colour, the motif is drawn light on it.
        // The casing shape still says the slot type: gun mount, plate with cut corners, round socket, battery.
        const plate = (cut) => {
            px(cut, 0, W - 2 * cut, H, body); px(0, cut, W, H - 2 * cut, body);
            px(cut, 1, W - 2 * cut, H - 2, shade); px(1, cut, W - 2, H - 2 * cut, shade);
        };
        if (kind === 'weapon') { plate(0); px(1, H - 4, W - 2, 3, body); px(2, H - 3, 2, 1, light); px(W - 4, H - 3, 2, 1, light); }
        else if (kind === 'defense') { plate(3); px(5, H - 2, W - 10, 1, light); }
        else if (kind === 'ability') { plate(5); [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]].forEach(([x, y]) => px(x, y, 1, 1, light)); }
        else { plate(2); px(W / 2 - 3, 0, 6, 2, light); px(2, H - 3, W - 4, 1, body); }
        const art = (G[base] || G[ALIAS[base]] || G[kind === 'weapon' ? 'gun' : kind === 'energy' ? 'energy' : 'weapon_systems']).split('/');
        const colors = { '#': light, o: body, '-': body };
        // Biggest whole-pixel scale that fits; a tall slot stretches a gun's barrel rows instead.
        const scale = Math.max(1, Math.floor(Math.min(W - 4, H - 4) / 12));
        let rows = art;
        if (kind === 'weapon' && H > W) rows = art.slice(0, 4).concat(Array(Math.floor((H - 4) / scale) - 12).fill(art[3]), art.slice(4));
        // Centre what is actually drawn: many outlines have empty rows or columns on one side only.
        const inked = rows.map((r, j) => (/[#o-]/.test(r) ? j : -1)).filter((j) => j >= 0);
        const cols = [...Array(12).keys()].filter((i) => rows.some((r) => colors[r[i]]));
        const ox = Math.floor((W - (cols[cols.length - 1] - cols[0] + 1) * scale) / 2) - cols[0] * scale;
        const oy = Math.floor((H - (inked[inked.length - 1] - inked[0] + 1) * scale) / 2) - inked[0] * scale;
        // The motif goes on its own layer so it can be raised off the casing.
        const gv = document.createElement('canvas');
        gv.width = W; gv.height = H;
        const g = gv.getContext('2d');
        rows.forEach((row, j) => [...row.slice(0, 12)].forEach((ch, i) => { if (colors[ch]) { g.fillStyle = colors[ch]; g.fillRect(ox + i * scale, oy + j * scale, scale, scale); } }));
        // Guns that borrow another's outline carry side lugs, so no two look alike.
        if (!G[base] && ALIAS[base]) {
            const many = base === 'pierce' ? 2 : 1, mid = Math.floor(H / 2);
            for (let i = 0; i < many; i++) { px(1, mid - 2 + i * 4, 2, 2, light); px(W - 3, mid - 2 + i * 4, 2, 2, light); }
        }
        // Marks of the stronger versions: one gold pip for MK2, two for MK3; energy cores by tier.
        const tier = /_t(\d)/.exec(full);
        const pips = kind === 'energy' ? (tier ? Number(tier[1]) : 1) : mark;
        for (let i = 0; i < pips; i++) { px(2 + i * 4, 2, 3, 3, '#05060a'); px(2 + i * 4, 2, 2, 2, '#ffd24a'); }
        if (kind === 'energy' && mark) { px(W - 5, 2, 3, 3, '#05060a'); px(W - 5, 2, 2, 2, '#ffffff'); }      // MK2 core
        cache[key] = plastic(cv, gv, W, H, light).toDataURL();
        return cache[key];
    }
    window.vfPartArt = { draw, known: (id) => !!(G[id] || G[ALIAS[id]]) };
})();
