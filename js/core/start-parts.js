"use strict";

// PARTS step of profile creation: what each faction and start profile offers, and what it costs in points.
// All numbers of the step live here.
window.vfStartParts = (function () {
    const BUDGET = 10;
    const BUDGET_SLOT_KIT = 12;   // kits with a bonus weapon slot

    const COST = {
        laser: 1, laser_twin: 3, railgun: 5, plasma: 3, spike_burst: 3, claw_beam: 4, rapid: 2, spread: 2, burst: 3, ion: 3, pierce: 3, wave: 2, nova: 4, missile: 3,
        burst_carbine: 3, lance_driver: 4, fang_repeater: 3, siege_maw: 5, spore_needle: 2, tide_arc: 4, grave_scatter: 3, hex_lance: 4, pulse_array: 2, core_driver: 5,
        shield_generator: 3, reflex_shell: 3, ablative_armor: 3, picket_shield: 3, slag_armor: 4, ember_shield: 3, bark_armor: 2, prism_bloom_shield: 4,
        rivet_armor: 2, leech_shield: 3, lattice_armor: 3, mirror_node_shield: 4,
        drone_call: 4, freeze_shots: 3, bio_spores: 3, ember_burst: 3, scrap_mines: 3, targeting_suite: 3, vector_jets: 2, blood_fury: 3, ram_burners: 2, seer_pod: 3, drift_tendrils: 3, looter_rig: 3, ghost_sails: 3, overclock_loop: 3, servo_thrust: 3,
        evasion_boost: 1, weapon_systems: 1, rapid_fire: 2, powerful_cannon: 2,
        dodge_reflex: 1, dodge_sidestep: 1, dodge_gyro_roll: 2, dodge_phase_skin: 3, dodge_ghost_drive: 3, dodge_afterimage: 4, dodge_blink_jets: 4, dodge_predictive: 4, dodge_void_slip: 4, dodge_mirage: 5
    };

    const core = (f, tier) => 'energy_core_' + f + '_t' + tier;
    const COST_CORE = { 1: 2, 2: 3 };

    // Offered by every profile of the faction.
    const FACTION = {
        terran: { weapon: ['laser', 'burst_carbine', 'lance_driver'], defense: ['shield_generator', 'ablative_armor', 'picket_shield'], ability: ['drone_call', 'freeze_shots', 'targeting_suite', 'vector_jets', 'dodge_reflex', 'dodge_gyro_roll', 'dodge_predictive'] },
        kronax: { weapon: ['plasma', 'fang_repeater', 'siege_maw'], defense: ['reflex_shell', 'slag_armor', 'ember_shield'], ability: ['ember_burst', 'blood_fury', 'ram_burners', 'dodge_sidestep', 'dodge_gyro_roll', 'dodge_blink_jets'] },
        voidborn: { weapon: ['wave', 'spore_needle', 'tide_arc'], defense: ['shield_generator', 'bark_armor', 'prism_bloom_shield'], ability: ['bio_spores', 'seer_pod', 'drift_tendrils', 'dodge_phase_skin', 'dodge_void_slip', 'dodge_mirage'] },
        pirate: { weapon: ['spread', 'grave_scatter', 'hex_lance'], defense: ['shield_generator', 'rivet_armor', 'leech_shield'], ability: ['scrap_mines', 'looter_rig', 'ghost_sails', 'dodge_sidestep', 'dodge_ghost_drive', 'dodge_afterimage'] },
        machine: { weapon: ['laser', 'pulse_array', 'core_driver'], defense: ['shield_generator', 'lattice_armor', 'mirror_node_shield'], ability: ['drone_call', 'freeze_shots', 'overclock_loop', 'servo_thrust', 'dodge_reflex', 'dodge_predictive', 'dodge_afterimage'] }
    };

    // What one start profile adds or gets cheaper: [kind, id, cost].
    const KIT = {
        standard_issue: [['weapon', 'rapid', 1]], fleet_charter: [['weapon', 'laser_twin', 2], ['ability', 'evasion_boost', 1]], engineer_corps: [['defense', 'ablative_armor', 2], ['ability', 'weapon_systems', 1]], test_pilot: [['weapon', 'railgun', 4]],
        clan_blood: [['weapon', 'laser', 1]], warlord_tithe: [['defense', 'slag_armor', 3]], raider_pack: [['weapon', 'spike_burst', 2], ['ability', 'ram_burners', 1]], duelist: [['weapon', 'claw_beam', 3]],
        void_drifter: [['weapon', 'pierce', 2]], rift_seeker: [['weapon', 'ion', 2], ['ability', 'dodge_phase_skin', 2]], echo_deep: [['defense', 'bark_armor', 1]], ascendant: [['weapon', 'nova', 3]],
        scavenger: [['defense', 'rivet_armor', 1]], smuggler: [['ability', 'ghost_sails', 2], ['weapon', 'rapid', 1]], brigand: [['weapon', 'burst', 2]], hauler_thief: [['defense', 'leech_shield', 2]],
        boot_sequence: [['weapon', 'rapid', 1]], harvester: [['defense', 'lattice_armor', 2]], scout_unit: [['ability', 'servo_thrust', 2]], combat_protocol: [['weapon', 'pierce', 2], ['ability', 'powerful_cannon', 2]]
    };

    return {
        /** Every weapon the step can offer. */
        weaponIds() {
            const out = Object.keys(FACTION).reduce((all, f) => all.concat(FACTION[f].weapon), []);
            Object.keys(KIT).forEach((k) => KIT[k].forEach((e) => { if (e[0] === 'weapon') out.push(e[1]); }));
            return Array.from(new Set(out));
        },
        /** Every non-weapon part the step can offer, as [kind, id]. */
        allIds() {
            const out = [];
            Object.keys(FACTION).forEach((f) => {
                ['defense', 'ability'].forEach((kind) => FACTION[f][kind].forEach((id) => out.push([kind, id])));
                out.push(['energy', core(f, 1)], ['energy', core(f, 2)]);
            });
            Object.values(KIT).forEach((list) => list.forEach(([kind, id]) => { if (kind !== 'weapon') out.push([kind, id]); }));
            return out;
        },
        budget(kit) { return kit && kit.bonus && kit.bonus.slot ? BUDGET_SLOT_KIT : BUDGET; },
        /** Offered parts of one kind: [{id, cost, special}], cheapest first. */
        offer(faction, kitId, kind) {
            const base = FACTION[faction] || FACTION.terran;
            const list = kind === 'energy'
                ? [{ id: core(faction, 1), cost: COST_CORE[1] }, { id: core(faction, 2), cost: COST_CORE[2] }]
                : (base[kind] || []).map((id) => ({ id, cost: COST[id] || 2 }));
            (KIT[kitId] || []).filter((e) => e[0] === kind).forEach(([, id, cost]) => {
                const hit = list.find((x) => x.id === id);
                if (hit) Object.assign(hit, { cost, special: true });
                else list.push({ id, cost, special: true });
            });
            const mk2 = kind === 'weapon' ? (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.configs)
                : (typeof abilityConfigManager !== 'undefined' && abilityConfigManager.configs);
            if (mk2) {
                list.slice().forEach((x) => {
                    if (mk2[x.id + '_m']) list.push({ id: x.id + '_m', cost: x.cost + 2, special: x.special });
                    if (mk2[x.id + '_l']) list.push({ id: x.id + '_l', cost: x.cost + 4, special: x.special });
                });
            }
            return list.sort((a, b) => a.cost - b.cost);
        }
    };
})();
