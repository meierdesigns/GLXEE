"use strict";

// Faction parts: two weapons, two defenses and two abilities per faction. Data only — every part uses
// existing shot types, shield types and stat effects. Registered into the managers, so saved dev
// configs keep their values and only the missing ids are added.
(function factionParts() {
    const G = (d) => `<path d="${d}" fill="currentColor" fill-opacity=".4"/>`;
    const S = (d) => `<path d="${d}"/>`;
    // [id, faction, name, text, icon, stats]
    const WEAPONS = [
        ['burst_carbine', 'terran', 'Burst Carbine', 'Three quick rounds per pull of the trigger', G('M3 9 H16 V14 H11 L9 19 H5 V14 H3 Z') + S('M18 8 H22 M18 12 H22 M18 16 H22'), { damage: 5, speed: 10.5, cooldown: 420, bulletType: 'laser_beam', burstMode: true, burstCount: 3, burstDelay: 70, height: 10 }],
        ['lance_driver', 'terran', 'Lance Driver', 'One long lance that passes through every hull', G('M12 1 L15 8 H13 V22 H11 V8 H9 Z') + S('M7 13 V20 M17 13 V20'), { damage: 18, speed: 11, cooldown: 540, bulletType: 'pierce_beam', pierce: true, height: 18 }],
        ['fang_repeater', 'kronax', 'Fang Repeater', 'Two fangs that bite in a fast rhythm', G('M5 3 L10 4 L8 20 Z') + G('M19 3 L14 4 L16 20 Z'), { damage: 5, speed: 10.5, cooldown: 260, bulletType: 'pierce_beam', bulletCount: 2, bulletSpacing: 8, height: 9 }],
        ['siege_maw', 'kronax', 'Siege Maw', 'A slow molten slug that hits like a ram', G('M12 3 C18 3 21 8 21 13 C21 18 17 22 12 22 C7 22 3 18 3 13 C3 8 6 3 12 3 Z') + S('M7 11 L10 14 L12 11 L14 14 L17 11'), { damage: 23, speed: 9, cooldown: 600, bulletType: 'plasma_orb', width: 5, height: 7 }],
        ['spore_needle', 'voidborn', 'Spore Needle', 'A stream of needles that drift and weave', G('M12 2 L14 14 L12 22 L10 14 Z') + S('M5 7 C3 10 7 12 5 16 M19 7 C21 10 17 12 19 16'), { damage: 9, speed: 9.5, cooldown: 260, bulletType: 'wave_beam', waveAmp: 1.4, height: 8 }],
        ['tide_arc', 'voidborn', 'Tide Arc', 'Two swaying arcs that sweep a wide lane', G('M2 16 C7 4 17 4 22 16 C17 10 7 10 2 16 Z') + S('M5 21 C9 15 15 15 19 21'), { damage: 9, speed: 9, cooldown: 480, bulletType: 'wave_beam', waveAmp: 2.6, bulletCount: 2, bulletSpacing: 12, width: 4 }],
        ['grave_scatter', 'pirate', 'Grave Scatter', 'Five rusty slugs thrown in a wide fan', G('M3 20 L9 14 L11 16 L5 22 Z') + S('M11 12 L13 3 M13 13 L20 5 M14 14 L22 12 M10 11 L8 3'), { damage: 4, speed: 9.5, cooldown: 500, bulletType: 'spread_beam', bulletCount: 5, spreadAngle: 0.7, height: 7 }],
        ['hex_lance', 'pirate', 'Hex Lance', 'A cursed bolt that runs through a whole column', G('M12 2 L18 7 V14 L12 22 L6 14 V7 Z') + S('M9 9 L15 14 M15 9 L9 14'), { damage: 17, speed: 11, cooldown: 500, bulletType: 'pierce_beam', pierce: true, height: 14 }],
        ['pulse_array', 'machine', 'Pulse Array', 'Three linked emitters firing in step', G('M3 14 H7 V21 H3 Z') + G('M10 10 H14 V21 H10 Z') + G('M17 14 H21 V21 H17 Z') + S('M5 3 V9 M12 2 V6 M19 3 V9'), { damage: 4, speed: 10.5, cooldown: 320, bulletType: 'rapid_bolt', bulletCount: 3, bulletSpacing: 7, height: 8 }],
        ['core_driver', 'machine', 'Core Driver', 'A dense charge that bursts into ions', G('M5 5 H19 V19 H5 Z') + S('M9 9 H15 V15 H9 Z M12 1 V5 M12 19 V23 M1 12 H5 M19 12 H23'), { damage: 20, speed: 9.5, cooldown: 600, bulletType: 'ion_bolt', width: 4, height: 9 }]
    ];
    // [id, faction, kind, name, text, icon, stat effects, shield type]
    const PARTS = [
        ['ablative_armor', 'terran', 'defense', 'Ablative Plate', 'Layers that burn away instead of the hull', G('M4 4 H20 L18 18 L12 22 L6 18 Z') + S('M5 9 H19 M6 14 H18'), { armor: 3, speedMul: 0.96 }],
        ['picket_shield', 'terran', 'defense', 'Picket Shield', 'Fleet screen that bounces some shots back', G('M12 2 L21 6 C20 15 17 19 12 22 C7 19 4 15 3 6 Z') + S('M8 14 L12 9 L16 14'), {}, 'mirror'],
        ['targeting_suite', 'terran', 'ability', 'Targeting Suite', 'Fire control that lines up every shot', `<circle cx="12" cy="12" r="7"/>` + S('M12 1 V8 M12 16 V23 M1 12 H8 M16 12 H23'), { damageMul: 1.10, speedMul: 0.97 }],
        ['vector_jets', 'terran', 'ability', 'Vector Jets', 'Swivel nozzles for tight turns', G('M8 3 H16 L18 12 H6 Z') + S('M8 14 L5 22 M12 14 V22 M16 14 L19 22'), { speedMul: 1.15 }],
        ['slag_armor', 'kronax', 'defense', 'Slag Hide', 'Thick poured iron, heavy and stubborn', G('M3 7 L9 3 L12 6 L15 3 L21 7 L19 19 L12 22 L5 19 Z') + S('M8 11 L11 14 L9 18 M16 10 L14 15'), { armor: 4, speedMul: 0.92 }],
        ['ember_shield', 'kronax', 'defense', 'Ember Ward', 'A furnace skin that swallows part of each hit', G('M12 2 C14 8 20 9 19 15 C18 20 15 22 12 22 C9 22 6 20 5 15 C5 11 8 10 9 7 C10 9 11 9 12 2 Z'), {}, 'absorber'],
        ['blood_fury', 'kronax', 'ability', 'Blood Fury', 'Overdrives the guns at the cost of aim', G('M12 2 C16 9 19 12 19 16 C19 20 16 22 12 22 C8 22 5 20 5 16 C5 12 8 9 12 2 Z') + S('M9 14 L15 18 M15 14 L9 18'), { damageMul: 1.20, speedMul: 0.95 }],
        ['ram_burners', 'kronax', 'ability', 'Ram Burners', 'Raw thrust for a charging attack', G('M7 2 H17 V11 H7 Z') + G('M8 13 L12 23 L16 13 Z'), { speedMul: 1.18 }],
        ['bark_armor', 'voidborn', 'defense', 'Bark Membrane', 'Living rind that closes around impacts', G('M12 2 C19 4 21 10 19 16 C17 21 12 22 12 22 C12 22 7 21 5 16 C3 10 5 4 12 2 Z') + S('M12 5 V19 M12 10 L8 8 M12 14 L16 11'), { armor: 2 }],
        ['prism_bloom_shield', 'voidborn', 'defense', 'Prism Bloom', 'A petal shield that bends and drinks light', G('M12 2 L15 9 L22 12 L15 15 L12 22 L9 15 L2 12 L9 9 Z') + `<circle cx="12" cy="12" r="2.5"/>`, {}, 'prism'],
        ['seer_pod', 'voidborn', 'ability', 'Seer Pod', 'An eye pod that sees the shot before it lands', S('M2 12 C7 4 17 4 22 12 C17 20 7 20 2 12 Z') + G('M12 8 L15 12 L12 16 L9 12 Z'), { dodge: 0.07, damageMul: 1.05, speedMul: 1.02 }],
        ['drift_tendrils', 'voidborn', 'ability', 'Drift Tendrils', 'Trailing vines that swim through the void', G('M8 3 H16 L14 9 H10 Z') + S('M10 10 C6 14 12 17 8 22 M14 10 C18 14 12 17 16 22 M12 10 V16'), { dodge: 0.05, speedMul: 1.10 }],
        ['rivet_armor', 'pirate', 'defense', 'Bone Rivets', 'Scrap and bone bolted over the weak spots', G('M4 5 H20 V17 L16 21 H8 L4 17 Z') + `<circle cx="8" cy="9" r="1.3"/><circle cx="16" cy="9" r="1.3"/><circle cx="8" cy="16" r="1.3"/><circle cx="16" cy="16" r="1.3"/>`, { armor: 2 }],
        ['leech_shield', 'pirate', 'defense', 'Leech Ward', 'Feeds your energy with part of each hit', G('M12 2 L21 7 V14 L12 22 L3 14 V7 Z') + S('M13 6 L9 13 H13 L11 18'), {}, 'absorber'],
        ['looter_rig', 'pirate', 'ability', 'Looter Rig', 'Stripped-down frame with a hot trigger', G('M3 9 H21 V20 H3 Z') + S('M7 9 V5 H17 V9 M12 12 V17 M9 14 H15'), { fireRateMul: 1.10, speedMul: 1.04 }],
        ['ghost_sails', 'pirate', 'ability', 'Ghost Sails', 'Tattered fins that make you hard to read', G('M11 2 V16 L3 16 Z') + G('M13 5 V16 L20 16 Z') + S('M3 19 C7 23 17 23 21 19'), { dodge: 0.06, speedMul: 1.08 }],
        ['lattice_armor', 'machine', 'defense', 'Lattice Armor', 'A rigid grid that spreads the load', G('M12 2 L21 7 V17 L12 22 L3 17 V7 Z') + S('M3 7 L21 17 M21 7 L3 17 M12 2 V22'), { armor: 3, speedMul: 0.95 }],
        ['mirror_node_shield', 'machine', 'defense', 'Mirror Node', 'Projector plates that send shots back', G('M5 3 L19 3 L19 21 L5 21 Z') + S('M8 16 L16 8 M10 8 H16 V14'), {}, 'mirror'],
        ['drone_call', 'terran', 'ability', 'Drone Call', 'Calls two combat drones that circle you and shoot', G('M9 9 H15 V15 H9 Z') + S('M2 6 H8 M16 6 H22 M5 6 V10 M19 6 V10 M8 9 L5 9 M16 9 L19 9'), { speedMul: 0.95 }],
        ['freeze_shots', 'terran', 'ability', 'Frost Rounds', 'Fires ice shards that slow whatever they hit', G('M12 3 L15 12 L12 21 L9 12 Z') + S('M4 8 L20 16 M20 8 L4 16'), { speedMul: 0.97 }],
        ['bio_spores', 'voidborn', 'ability', 'Bio Spores', 'Sheds living spores that drift onto the enemy', `<circle cx="12" cy="13" r="4" fill="currentColor" fill-opacity=".4"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="7" r="2.5"/><circle cx="18" cy="19" r="1.5"/>`, { speedMul: 1.04 }],
        ['ember_burst', 'kronax', 'ability', 'Ember Burst', 'Vents the furnace in a fan of burning slag', G('M12 22 L8 14 L12 16 L16 14 Z') + S('M12 12 V3 M8 12 L4 5 M16 12 L20 5'), { speedMul: 0.96 }],
        ['scrap_mines', 'pirate', 'ability', 'Scrap Mines', 'Drops proximity mines made of junk', `<circle cx="12" cy="12" r="5" fill="currentColor" fill-opacity=".4"/>` + S('M12 3 V7 M12 17 V21 M3 12 H7 M17 12 H21 M6 6 L8 8 M18 18 L16 16'), { speedMul: 0.94 }],
        ['overclock_loop', 'machine', 'ability', 'Overclock Loop', 'Runs the gun timing past its rating', `<circle cx="12" cy="13" r="8" fill="currentColor" fill-opacity=".4"/>` + S('M12 8 V13 L16 15 M9 2 H15'), { fireRateMul: 1.16, speedMul: 1.04 }],
        ['servo_thrust', 'machine', 'ability', 'Servo Thrust', 'Precise motors that waste no movement', `<circle cx="12" cy="12" r="5" fill="currentColor" fill-opacity=".4"/>` + S('M12 2 V7 M12 17 V22 M2 12 H7 M17 12 H22 M5 5 L8.5 8.5 M19 19 L15.5 15.5'), { speedMul: 1.12, dodge: 0.03 }]
    ];
    const ids = (kind) => PARTS.filter((p) => p[2] === kind).map((p) => p[0]);
    const DEFENSE = ids('defense');

    // Icons (vector set of the icon renderer).
    const V = window.VF_VECTOR_ICONS;
    const icon = (key, body) => { if (V) { V.body['vx_' + key] = body; V.map[key] = 'vx_' + key; } };
    WEAPONS.forEach((w) => icon('shot_fp_' + w[0], w[4]));
    PARTS.forEach((p) => icon('ability_x_' + p[0], p[5]));

    const addWeapons = (wcm, target) => WEAPONS.forEach(([id, faction, name, text, , stats]) => {
        if (!target[id]) target[id] = wcm.makeWeapon(Object.assign({ id, name, description: text, iconKey: 'shot_fp_' + id, energyCost: 5, faction, custom: true }, stats));
    });
    const addParts = (acm, target) => PARTS.forEach(([id, faction, kind, name, text]) => {
        if (!target[id]) {
            target[id] = acm.makeAbility({ id, name, description: text, uiDescription: text, faction, icon: 'ability_x_' + id,
                cluster: kind === 'defense' ? 'defense' : 'other', type: 'passive', tier: 1,
                slotMode: 'attach', slotZone: kind === 'defense' ? 'center' : 'back', slotSize: 1 });
        }
    });
    if (typeof weaponConfigManager !== 'undefined') {
        addWeapons(weaponConfigManager, weaponConfigManager.configs);
        if (weaponConfigManager._factoryDefaults) addWeapons(weaponConfigManager, weaponConfigManager._factoryDefaults);
    }
    if (typeof abilityConfigManager !== 'undefined') {
        addParts(abilityConfigManager, abilityConfigManager.configs);
        if (abilityConfigManager._factoryDefaults) addParts(abilityConfigManager, abilityConfigManager._factoryDefaults);
    }

    if (typeof ABILITY_STAT_EFFECTS !== 'undefined') PARTS.forEach((p) => { if (Object.keys(p[6]).length) ABILITY_STAT_EFFECTS[p[0]] = p[6]; });
    if (typeof SHIELD_TYPE_BY_ITEM !== 'undefined') PARTS.forEach((p) => { if (p[7]) SHIELD_TYPE_BY_ITEM[p[0]] = p[7]; });

    // Kind of a part: by the table, not by the words in the id.
    const wrap = (obj, fn, list) => {
        if (!obj || typeof obj[fn] !== 'function') return;
        const base = obj[fn];
        obj[fn] = function (id) { return list.indexOf(String(id || '').toLowerCase()) !== -1 ? true : base.apply(this, arguments); };
    };
    if (typeof shipLoadoutManager !== 'undefined') wrap(shipLoadoutManager, 'isDefenseId', DEFENSE);
    if (typeof profileManager !== 'undefined') wrap(profileManager, 'isDefenseAbilityId', DEFENSE);

    // M versions of the start-screen defense / ability / energy parts: id + '_m', one size bigger and stronger.
    // Registered at load, so saved profiles that carry one find it again.
    const M_SUFFIX = '_m', M_POWER = 1.8;
    if (typeof abilityConfigManager !== 'undefined' && window.vfStartParts && typeof ABILITY_STAT_EFFECTS !== 'undefined') {
        const acm = abilityConfigManager;
        const addM = (target, id, kind) => {
            const base = target[id];
            if (!base || target[id + M_SUFFIX]) return;
            const energy = base.energyStats;
            target[id + M_SUFFIX] = acm.makeAbility(Object.assign({}, base, {
                id: id + M_SUFFIX, name: base.name + ' MK2', variantOf: id,
                // The base text quotes the S numbers.
                description: 'MK2 version: stronger bonuses, takes an M slot', uiDescription: 'MK2 version: stronger bonuses, takes an M slot', tier: (base.tier || 1) + 1,
                slotMode: 'attach', slotZone: kind === 'ability' ? 'back' : 'center', slotSize: 3,
                energyStats: energy ? { capacity: Math.round(energy.capacity * M_POWER), regen: Math.round(energy.regen * M_POWER), efficiency: energy.efficiency } : null
            }));
        };
        window.vfStartParts.allIds().forEach(([kind, id]) => {
            addM(acm.configs, id, kind);
            if (acm._factoryDefaults) addM(acm._factoryDefaults, id, kind);
            const e = ABILITY_STAT_EFFECTS[id];
            const up = {};
            // Bonuses grow by M_POWER, drawbacks stay as they are.
            Object.keys(e || {}).forEach((k) => {
                if (k === 'armor') up[k] = Math.ceil(e[k] * M_POWER);
                else if (k === 'dodge') up[k] = Math.round(e[k] * M_POWER * 100) / 100;
                else up[k] = e[k] > 1 ? Math.round((1 + (e[k] - 1) * M_POWER) * 100) / 100 : e[k];
            });
            if (kind === 'defense') up.armor = (up.armor || 0) + 2;
            if (Object.keys(up).length) ABILITY_STAT_EFFECTS[id + M_SUFFIX] = up;
            if (typeof SHIELD_TYPE_BY_ITEM !== 'undefined' && SHIELD_TYPE_BY_ITEM[id]) SHIELD_TYPE_BY_ITEM[id + M_SUFFIX] = SHIELD_TYPE_BY_ITEM[id];
        });
    }

    // M versions of the start-screen weapons (id + '_m'): the same gun, hitting harder, in an M slot.
    // Weapons that need M or L by themselves (heavy, missile, nova) get none.
    if (typeof weaponConfigManager !== 'undefined' && window.vfStartParts) {
        const wcm = weaponConfigManager;
        const heavy = typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.getPartSizeLevel
            ? (id) => shipLoadoutManager.getPartSizeLevel('weapon', id) > 0 : () => false;
        // MK2 takes an M slot, MK3 an L slot.
        const MARKS = [['_m', 'M', 'MK2', 1.5, 1.4], ['_l', 'L', 'MK3', 2.2, 1.8]];
        const addMarks = (target, id) => {
            const base = target[id];
            if (!base || heavy(id)) return;
            MARKS.forEach(([suffix, size, mark, power, drain]) => {
                const key = id + suffix;
                if (!target[key]) {
                    target[key] = Object.assign(wcm.makeWeapon(Object.assign({}, base, {
                        id: key, name: base.name + ' ' + mark, iconKey: base.iconKey, mountSprite: base.mountSprite,
                        description: mark + ' version: hits harder, takes an ' + size + ' slot',
                        damage: Math.round(base.damage * power), energyCost: Math.round(base.energyCost * drain)
                    })), { variantOf: id });
                }
                target[key].slotSizeClass = size;
            });
        };
        window.vfStartParts.weaponIds().forEach((id) => {
            addMarks(wcm.configs, id);
            if (wcm._factoryDefaults) addMarks(wcm._factoryDefaults, id);
        });
    }

    window.vfFactionParts = { weapons: WEAPONS.map((w) => w[0]), defenses: DEFENSE, abilities: ids('ability') };
})();
