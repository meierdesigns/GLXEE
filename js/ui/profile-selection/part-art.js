"use strict";

// Pixel art of the start parts: every part has its own picture. Colour says what it does, the casing
// says what type of slot it takes. 16×16 px per slot tile; long guns are longer in tall slots.
(function () {
    // Glyphs 12×12: '#' body, 'o' light, '-' shade.
    const G = {
        laser:        '....oo....../....##....../....##....../....##....../....##....../...####...../...#oo#...../...####...../..######..../..#-##-#..../..######..../.##....##...',
        burst_carbine:'..oo.oo.oo../..##.##.##../..##.##.##../..##.##.##../..########../...######.../...#oooo#.../...######.../....####..../....#--#..../...##..##.../..##....##..',
        lance_driver: '.....oo...../....o##o..../.....##...../.....##...../.....##...../....-##-..../.....##...../....-##-..../.....##...../...######.../...##oo##.../..########..',
        fang_repeater:'.o........o./.##......##./.##......##./..##....##../..##....##../..###..###../...######.../..##oooo##../..########../...#-##-#.../...######.../....#..#....',
        siege_maw:    '...oooooo.../..o######o../..#------#../..#------#../..########../.##########./.##oo##oo##./.##########./.###----###./..########../..##....##../.###....###.',
        spore_needle: '.....o....../.....#....../.o...#...o../.#...#...#../.#..###..#../..#.#o#.#.../..#######.../...#ooo#..../...#ooo#..../....###...../...#.#.#..../..#..#..#...',
        tide_arc:     '....oooo..../..oo####oo../.o##....##o./.##......##./.#...oo...#./...o####o.../..o##..##o../..##....##../.....##...../....####..../...######.../...##--##...',
        grave_scatter:'o....oo....o/.#...##...#./..#..##..#../...#.##.#.../....####..../....####..../...######.../...#o--o#.../...######.../....####..../...##..##.../...#....#...',
        hex_lance:    '.....oo...../....o##o..../...##..##.../...#.oo.#.../...##..##.../....####..../.....##...../..#..##..#../...######.../.....##...../....####..../...##..##...',
        pulse_array:  '.....oo...../.oo..##..oo./.##..##..##./.##..##..##./.##.####.##./.##.#oo#.##./.##########./.##########./..#--##--#../..########../...#....#.../..##....##..',
        core_driver:  '...o.oo.o.../...#.##.#.../...#.##.#.../...######.../..##oooo##../..#o####o#../..#o####o#../..##oooo##../...######.../..########../.##.####.##./.#...##...#.',
        rapid:        '.o..o..o..o./.#..#..#..#./.#..#..#..#./.##########./..########../..#-#-#-##../..########../...######.../...#oooo#.../...######.../....#..#..../...##..##...',
        spread:       'o....o.....o/.#...#....#./..#..#...#../..#..#..#.../...#.#.#..../....###...../...#####..../..##ooo##.../..#######.../...#---#..../...#####..../..##...##...',
        missile:      '.....oo...../....o##o..../....####..../....#--#..../....####..../....#oo#..../....####..../...######.../..###..###../..##....##../.....oo...../....o..o....',
        ion:          '....ooo...../...o###o..../..o#...#o.../..#..o..#.../..o#...#o.../...o###o..../.....#....../...#.#.#..../...#####..../....###...../...##.##..../..##...##...',
        gun:          '....oo....../....##....../...####...../...####...../..##oo##..../..######..../..##--##..../..######..../...####...../...#..#...../..##..##..../............',
        shield_generator:'............/..oooooooo../.o########o./.##--oo--##./.##-o##o-##./.##-o##o-##./.##--oo--##./..##----##../..###..###../...######.../....####..../.....##.....',
        picket_shield:'o....oo....o/##..o##o..##/##.##--##.##/#####--#####/##o######o##/##.##oo##.##/##.#o##o#.##/##.##oo##.##/.#..####..#./.#...##...#./............/............',
        ember_shield: '.....o....../....o#...o../...##o..o#../..o###o.##../..######o#../.##-##-####./.#--o#--###./.#-ooo#--##./.##-ooo-###./..##-o-###../...######.../............',
        leech_shield: '...oooooo.../..##----##../.##..oo..##./.#..o##o..#./.#.o####o.#./.#.##oo##.#./.##.####.##./..##.##.##../...##..##.../..#.####.#../.#...##...#./............',
        prism_bloom_shield:'.....oo...../..o..##..o../..##.##.##../...######.../.o.##oo##.o./.####oo####./.o.##oo##.o./...######.../..##.##.##../..o..##..o../.....oo...../............',
        mirror_node_shield:'.oooooooooo./.#--------#./.#------oo#./.#-----oo-#./.#----oo--#./.#---oo---#./.#--oo----#./.#-oo-----#./.#oo------#./.##########./...##..##.../..###..###..',
        ablative_armor:'............/.oooooooooo./.##########./.----------./.oooooooooo./.##########./.----------./..oooooooo../..########../...------.../....oooo..../....####....',
        slag_armor:   '..o...o...o./.##o.##o.##o/.###########/.##-###-###./.#---#---##./.##-###-###./.####-######/.###---####./..###-####../..#########./...##.##.#../............',
        bark_armor:   '....oooo..../..o##--##o../.##-##-#-##./.#--#--##-#./##-##-##--##/#-##--#--#-#/##--#-##-###/.##-##--##-./.#-##-##-##./..##--####../....####..../............',
        rivet_armor:  '.##########./.#o##--##o#./.###----###./.####--####./.#--------#./.#--------#./.####--####./.###----###./.#o##--##o#./.##########./............/............',
        lattice_armor:'.....oo...../...##..##.../.##..##..##./.#.##..##.#./.#..####..#./.#..####..#./.#.##..##.#./.##..##..##./...##..##.../.....##...../............/............',
        reflex_shell: '....oooo..../..##----##../.#-oooooo-#./#-o######o-#/#-o#----#o-#/#-o#-oo-#o-#/#-o#----#o-#/#-o######o-#/.#-oooooo-#./..##----##../....####..../............',
        drone_call:   'oo......oo../##......##../.##....##.../..##..##..../...####...../...#oo#...../...#oo#...../...####...../..##..##..../.##....##.../##......##../oo......oo..',
        freeze_shots: '.....oo...../..o..##..o../...#.##.#.../....####..../.##.####.##./o##########o/o##########o/.##.####.##./....####..../...#.##.#.../..o..##..o../.....oo.....',
        bio_spores:   '..oo......../.o##o...oo../.####..o##o./..##...####./........##../....oooo..../...o####o.../...##oo##.../...##oo##.../....####..../.oo......oo./.##......##.',
        ember_burst:  'o....o....o./.#...#...#../..#..#..#.../...o###o..../..o##o##o.../.o##ooo##o../.##ooooo##../.##ooooo##../..##ooo##.../...#####..../..#######.../.###...###..',
        scrap_mines:  '.....oo...../.#...##...#./..#.####.#../...######.../..###oo###../o###oooo###o/o###oooo###o/..###oo###../...######.../..#.####.#../.#...##...#./.....oo.....',
        targeting_suite:'....####..../..##.oo.##../.#...##...#./.#.......##./##..#oo#..##/#oo.o##o.oo#/#oo.o##o.oo#/##..#oo#..##/.#.......##./.#...##...#./..##.oo.##../....####....',
        vector_jets:  '....####..../...##oo##.../..##o##o##../..########../...#----#.../..##.##.##../.##..##..##./.#...oo...#./o....oo....o/.....oo...../............/............',
        ram_burners:  '.##########./.##########./.#oo####oo#./..##----##../...######.../...oooooo.../..o.oooo.o../....oooo..../...o.oo.o.../.....oo...../......o...../............',
        servo_thrust: '...o.##.o.../.o.######.o./..###--###../..##....##../o##..oo..##o/##-.o##o.-##/##-.o##o.-##/o##..oo..##o/..##....##../..###--###../.o.######.o./...o.##.o...',
        overclock_loop:'....####..../..##....##../.#...o....#./.#...o....#./#....o.....#/#....ooooo.#/#..........#/#.........##/.#.......###/.#........#./..##....##../....####....',
        blood_fury:   '.....o....../.....#....../....###...../...##o##..../..##ooo##.../..#ooooo#.../.##ooooo##../.##o###o##../.###o#o###../..#######.../...#####..../............',
        seer_pod:     '............/....oooo..../..##----##../.#--oooo--#./#--o####o--#/#-o##..##o-#/#--o####o--#/.#--oooo--#./..##----##../....oooo..../............/............',
        drift_tendrils:'....####..../...##oo##.../...##oo##.../....####..../.##..##..##./##...##...##/.##..##..##./..##.##.##../..#..#...#../.#...#....#./.o...o....o./............',
        looter_rig:   '.....oo...../....#..#..../....#..#..../.##########./.#oooooooo#./.##########./.#--------#./.#--##o#--#./.#--##o#--#./.#--------#./.##########./............',
        ghost_sails:  '.....#....../....o#....../...oo#o...../..ooo#oo..../.oooo#ooo.../ooooo#oooo../.....#....../.##########./..########../...######.../............/............',
        rapid_fire:   '..o..o..o.../.##.##.##.../.##.##.##.../.##.##.##.../.--.--.--.../.##.##.##.../.##.##.##.../............/.oo.oo.oo.../.##.##.##.../.##.##.##.../............',
        powerful_cannon:'....oooo..../....####..../....####..../...######.../...#oooo#.../...######.../..########../..#------#../..########../.##########./.###....###./............',
        weapon_systems:'...#.##.#.../..########../.###----###./##--oooo--##/.#-oo##oo-#./##-o####o-##/##-o####o-##/.#-oo##oo-#./##--oooo--##/.###----###./..########../...#.##.#...',
        evasion_boost:'............/.o....o...../.##...##..../..##...##.../...##...##../....##...##./....##...##./...##...##../..##...##.../.##...##..../.o....o...../............',
        dodge_reflex: '......oo..../.....##...../....##....../...##......./..#######.../.....##...../....##....../...##......./..oo......../............/oo.......oo./##.......##.',
        dodge_sidestep:'............/...o....o.../..##....##../.##......##./############/o##########o/.##......##./..##....##../...o....o.../............/............/............',
        dodge_gyro_roll:'....####..../..##....##../.#..oooo..#./.#.o....o.#./#..o.##.o..#/#..o.##.o..#/#..o....o.../.#..oooo..#./.#.......###/..##....####/....####..#./............',
        dodge_phase_skin:'....#.#...../...#o#o#..../..#o#o#o#.../.#o#o#o#o#../.o#o#o#o#o../.#o#o#o#o#../.o#o#o#o#o../..#o#o#o#.../..o#o#o#o.../...o.o.o..../............/............',
        dodge_ghost_drive:'....oooo..../..oo####oo../.o########o./.##--##--##./.##--##--##./.##########./.##########./.####oo####./.##########./.##.##.##.#./.#..#..#..#./............',
        dodge_afterimage:'o...-...#.../oo..--..##../ooo.---.###./oooo--------/ooo.---.###./oo..--..##../o...-...#.../............/.o..--..##../............/............/............',
        dodge_blink_jets:'......oooo../.....oooo.../....oooo..../...oooo...../..ooooooo.../.....####.../....####..../...###....../..###......./.##........./#.........../............',
        dodge_predictive:'....oooo..../..oo....oo../.o..####..o./.o.#....#.o./o.#..##..#.o/o.#.#oo#.#.o/o.#..##..#.o/.o.#....#.o./.o..####..o./..oo....oo../....oooo..../............',
        dodge_void_slip:'....####..../..##----##../.#--####--#./#--##..##--#/#-##.oo.##-#/#-##.oo.##-#/#--##..##--#/.#--####--#./..##----##../....####..../............/............',
        dodge_mirage: '...##......./..####....../...##.....oo/..####...oooo/.##..##...oo./.#....#..oooo/.........oo..oo/............/....--....../...----...../....--....../...-..-.....',
        energy:       '....####..../..########../..#------#../..#-oooo-#../..#------#../..#-oooo-#../..#------#../..#-oooo-#../..#------#../..########../..########../............'
    };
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
    const ALIAS = { laser_twin: 'fang_repeater', railgun: 'lance_driver', claw_beam: 'fang_repeater', spike_burst: 'grave_scatter', burst: 'burst_carbine', pierce: 'lance_driver', wave: 'tide_arc', nova: 'core_driver', plasma: 'siege_maw' };
    const cache = {};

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
        // Casing by slot type: gun mount with rails, plate with cut corners, round socket, battery with terminal.
        const plate = (cut) => {
            px(cut, 0, W - 2 * cut, H, shade); px(0, cut, W, H - 2 * cut, shade);
            px(cut, 1, W - 2 * cut, H - 2, '#10131f'); px(1, cut, W - 2, H - 2 * cut, '#10131f');
        };
        // A gun's whole casing wears its shot colour: framed in it, filled with its dark shade.
        if (kind === 'weapon') { px(0, 0, W, H, body); px(1, 1, W - 2, H - 2, shade); px(1, H - 4, W - 2, 3, body); px(2, H - 3, 2, 1, light); px(W - 4, H - 3, 2, 1, light); }
        else if (kind === 'defense') { plate(4); px(5, H - 2, W - 10, 1, body); px(5, 1, W - 10, 1, body); }
        else if (kind === 'ability') { plate(5); [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]].forEach(([x, y]) => px(x, y, 1, 1, light)); }
        else { plate(2); px(W / 2 - 3, 0, 6, 2, light); px(2, H - 3, W - 4, 1, body); }
        const art = (G[base] || G[ALIAS[base]] || G[kind === 'weapon' ? 'gun' : kind === 'energy' ? 'energy' : 'weapon_systems']).split('/');
        // On the coloured gun casing the gun itself is drawn light, so it stands out.
        const colors = kind === 'weapon' ? { '#': light, o: body, '-': body } : { '#': body, o: light, '-': shade };
        // Biggest whole-pixel scale that fits; a tall slot stretches a gun's barrel rows instead.
        const scale = Math.max(1, Math.floor(Math.min(W - 4, H - 4) / 12));
        let rows = art;
        if (kind === 'weapon' && H > W) rows = art.slice(0, 4).concat(Array(Math.floor((H - 4) / scale) - 12).fill(art[3]), art.slice(4));
        const ox = Math.floor((W - 12 * scale) / 2), oy = Math.floor((H - rows.length * scale) / 2);
        rows.forEach((row, j) => [...row.slice(0, 12)].forEach((ch, i) => { if (colors[ch]) px(ox + i * scale, oy + j * scale, scale, scale, colors[ch]); }));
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
        cache[key] = cv.toDataURL();
        return cache[key];
    }
    window.vfPartArt = { draw, known: (id) => !!(G[id] || G[ALIAS[id]]) };
})();
