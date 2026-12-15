"use strict";

/**
 * Which part types suit a ship type. The global MODULES upgrades only work on suited parts.
 * A ship type may carry its own `suits`; otherwise its class decides.
 */
const SHIP_CLASS_SUITS = {
    starfighter: { defenses: /energy_shield|shield_generator|regen|mirror|prism/, abilities: /charge_shot|charge_shield_sync|dodge_(reflex|sidestep|predictive)|evasion|weapon_systems|player_control/ },
    interceptor: { defenses: /regen|energy_shield|evasion|reflex/, abilities: /dodge|high_speed|agile|spike_drive|charge_drive|rapid_fire|reflex/ },
    heavy_fighter: { defenses: /armor|shield_generator|capacitor|absorber/, abilities: /overcharge|shield_divert|charge_shot|carapace|powerful|devastating/ },
    assault: { defenses: /adaptive|absorber|shield_generator|carapace|armor/, abilities: /charge|spike|versatile|balanced|powerful|dodge_(gyro|afterimage|blink)/ }
};

extendClass(ShipConfigManager, {
    /** Suited weapon ids: what the type ships with, its class favourites and the pilot's faction arms. */
    suitedWeapons(shipId) {
        const cfg = this.getConfig(shipId);
        const fav = typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getShipClassWeaponAffinity
            ? weaponConfigManager.getShipClassWeaponAffinity(cfg.modelClass) : [];
        const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        const own = p && typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getFactionWeaponAffinity
            ? weaponConfigManager.getFactionWeaponAffinity(p.faction) : [];
        const ids = Array.from(new Set((cfg.availableWeapons || []).concat(fav, own)));
        // Every weapon track needs a gun on every ship: fill a missing type.
        if (typeof weaponConfigManager === 'undefined') return ids;
        return ids.concat(fillMissingTypes('weapons', Object.keys(weaponConfigManager.configs), ids, cfg.modelClass));
    },

    suitsPart(shipId, category, partId) {
        const id = String(partId || '');
        if (category === 'weapons') return this.suitedWeapons(shipId).indexOf(id) !== -1;
        if (category === 'energy') {
            // Cores are built for a people: the pilot's own, or the neutral one.
            const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
            return id === 'energy_core' || id.indexOf('energy_core_' + ((p && p.faction) || 'terran') + '_') === 0;
        }
        const cfg = this.getConfig(shipId);
        const rule = (cfg.suits || SHIP_CLASS_SUITS[cfg.modelClass] || SHIP_CLASS_SUITS.starfighter)[category];
        if (!rule) return false;
        if (rule.test(id)) return true;
        if (typeof abilityConfigManager === 'undefined' || typeof shipLoadoutManager === 'undefined') return false;
        const pool = Object.keys(abilityConfigManager.configs).filter((i) => !shipLoadoutManager.isEnergyId(i)
            && (category === 'defenses') === shipLoadoutManager.isDefenseId(i));
        return fillMissingTypes(category, pool, pool.filter((i) => rule.test(i)), cfg.modelClass).indexOf(id) !== -1;
    }
});

extendClass(ProfileManager, {
    /**
     * Global module bonuses as they apply to one ship: a category counts only if a suited part of it
     * is among `parts` ({ weapons: [ids], defenses: [...], abilities: [...], energy: [...] }).
     * Categories not listed in `parts` are left as they are.
     */
    getShipModuleBonuses(shipId, parts, profile) {
        let b = Object.assign({}, this.getModuleUpgradeBonuses(profile, shipId || null));
        if (!shipId || typeof shipConfigManager === 'undefined') return b;
        const neutral = {
            weapons: { weaponDamageMul: 1, weaponCooldownMul: 1, weaponProjectileBonus: 0 },
            defenses: { defenseCapacityMul: 1, defenseHarden: 0, defenseRegenMul: 1 },
            abilities: { abilityCooldownMul: 1, abilityPotencyMul: 1, abilityDurationMul: 1 },
            energy: { energyCapacityBonus: 0, energyRegenBonus: 0, energyDrainMul: 1 }
        };
        Object.keys(parts || {}).forEach((cat) => {
            const suited = (parts[cat] || []).filter((id) => id && shipConfigManager.suitsPart(shipId, cat, id));
            if (!suited.length) Object.assign(b, neutral[cat]);
            else b = onlyTrackedBonuses(b, cat, suited);
        });
        return b;
    }
});

/** Parts a hull class cannot mount at all. The ship's own arms and the pilot's faction arms always fit. */
const SHIP_CLASS_BANNED = {
    starfighter: { weapons: /^(railgun|nova)$/, defenses: /massive_armor/, abilities: /devastating/ },
    interceptor: { weapons: /^(railgun|missile|plasma)$/, defenses: /massive_armor|heavy_armor/, abilities: /devastating|overcharge/ },
    heavy_fighter: { weapons: /^(rapid|ion|wave)$/, defenses: /evasion|reflex/, abilities: /dodge|high_speed|agile/ },
    assault: { weapons: /^(laser_twin)$/, defenses: /mirror/, abilities: /dodge_(phase_skin|ghost|void|mirage)/ }
};

/** PERFECT MATCH is the exception: two picks per kind, on top of the broader "suited" rules above. */
const SHIP_CLASS_PERFECT = {
    starfighter: { defenses: ['energy_shield', 'mirror_shield'], abilities: ['charge_shot', 'weapon_systems'] },
    interceptor: { defenses: ['shield_regen', 'evasion_boost'], abilities: ['high_speed', 'dodge_blink_jets'] },
    heavy_fighter: { defenses: ['massive_armor', 'shield_generator'], abilities: ['overcharge_core', 'devastating_cannon'] },
    assault: { defenses: ['adaptive_shield', 'absorber_shield'], abilities: ['versatile_weapons', 'balanced_combat'] }
};

extendClass(ShipConfigManager, {
    /** 'great' | 'ok' | 'no' for mounting a part on a ship type. */
    partRating(shipId, category, partId) {
        const id = String(partId || '');
        const cfg = this.getConfig(shipId);
        const cls = SHIP_CLASS_SUITS[cfg.modelClass] ? cfg.modelClass : 'starfighter';
        if (category === 'weapons') {
            const fav = weaponConfigManager.getShipClassWeaponAffinity(cfg.modelClass);
            if (fav.slice(0, 2).indexOf(id) !== -1) return 'great';
            if (this.suitedWeapons(shipId).indexOf(id) !== -1) return 'ok';
        } else if (category === 'energy') {
            // The pilot's own people's core; the neutral one and the rest simply work.
            return id !== 'energy_core' && this.suitsPart(shipId, category, id) ? 'great' : 'ok';
        } else {
            if (SHIP_CLASS_PERFECT[cls][category].indexOf(id) !== -1) return 'great';
            if (this.suitsPart(shipId, category, id)) return 'ok';
        }
        const banned = SHIP_CLASS_BANNED[cls][category];
        return banned && banned.test(id) ? 'no' : 'ok';
    }
});

/** Each MODULES track works on one type of part: [type name, test on the part id]. */
const MODULE_TRACK_TYPES = (() => {
    const heavy = /plasma|missile|rail|nova/;
    const wide = /spread|wave|spike|claw|pierce/;
    const plating = (id) => !/shield|ward|bloom/.test(id);
    const store = /generator|capacitor|absorber|energy_shield|ember|adaptive/;
    const attack = /cannon|rapid|weapon|charge|spike|fury|round|spore|burst|mine|drone/;
    const move = /dodge|speed|agile|drive|jet|evasion|thrust|sail|reflex/;
    return {
        'weapons:power': ['HEAVY WEAPONS', (id) => heavy.test(id)],
        'weapons:barrel': ['AREA WEAPONS', (id) => !heavy.test(id) && wide.test(id)],
        'weapons:cyclic': ['LIGHT WEAPONS', (id) => !heavy.test(id) && !wide.test(id)],
        'defenses:harden': ['PLATING', plating],
        'defenses:capacity': ['STORAGE SHIELDS', (id) => !plating(id) && store.test(id)],
        'defenses:recover': ['LIGHT SHIELDS', (id) => !plating(id) && !store.test(id)],
        'abilities:potency': ['ATTACK SYSTEMS', (id) => !move.test(id) && attack.test(id)],
        'abilities:duration': ['MOVEMENT SYSTEMS', (id) => move.test(id)],
        'abilities:efficiency': ['SUPPORT SYSTEMS', (id) => !move.test(id) && !attack.test(id)],
        'charge:focus': ['CHARGE TRIGGERS', (id) => /charge_shot|charge_drive|dampen/.test(id)],
        'charge:output': ['CHARGE BOOSTERS', (id) => /overcharge|shield_divert|shield_sync/.test(id)],
        'charge:ballast': ['DRIVE CHARGERS', (id) => /charge_drive|drive_charge/.test(id)],
        'energy:capacity': ['ENERGY CORES', (id) => /^energy_core/.test(id)],
        'energy:regen': ['ENERGY CORES', (id) => /^energy_core/.test(id)],
        'energy:efficiency': ['ENERGY CORES', (id) => /^energy_core/.test(id)]
    };
})();

/**
 * Parts to add so that every track of a category has something on a hull: for each type with
 * nothing suited, the parts of it the class may mount (all of them if it may mount none).
 */
function fillMissingTypes(category, pool, suited, modelClass) {
    const banned = (SHIP_CLASS_BANNED[modelClass] || SHIP_CLASS_BANNED.starfighter)[category];
    let extra = [];
    Object.keys(MODULE_TRACK_TYPES).forEach((key) => {
        if (key.indexOf(category + ':') !== 0) return;
        const test = MODULE_TRACK_TYPES[key][1];
        if (suited.some(test)) return;
        const all = pool.filter(test);
        const free = all.filter((i) => !(banned && banned.test(i)));
        extra = extra.concat(free.length ? free : all);
    });
    return extra;
}

/** Which bonus values each track drives, with their untouched value. */
const MODULE_TRACK_VALUES = {
    'weapons:power': { weaponDamageMul: 1 }, 'weapons:cyclic': { weaponCooldownMul: 1 }, 'weapons:barrel': { weaponProjectileBonus: 0 },
    'defenses:capacity': { defenseCapacityMul: 1 }, 'defenses:harden': { defenseHarden: 0 }, 'defenses:recover': { defenseRegenMul: 1 },
    'abilities:efficiency': { abilityCooldownMul: 1 }, 'abilities:potency': { abilityPotencyMul: 1 }, 'abilities:duration': { abilityDurationMul: 1 }
};

/** Bonuses for these parts only: a track whose type none of them has is left out. */
function onlyTrackedBonuses(bonuses, category, partIds) {
    const b = Object.assign({}, bonuses);
    Object.keys(MODULE_TRACK_VALUES).forEach((key) => {
        if (key.indexOf(category + ':') !== 0) return;
        if (!(partIds || []).some((id) => id && MODULE_TRACK_TYPES[key][1](String(id)))) Object.assign(b, MODULE_TRACK_VALUES[key]);
    });
    return b;
}

/** MODULES tracks a hull class has no hardware for. */
const SHIP_CLASS_LOCKED_TRACKS = {
    starfighter: ['defenses:harden', 'charge:ballast'],
    interceptor: ['weapons:power', 'defenses:capacity', 'defenses:harden', 'charge:output'],
    heavy_fighter: ['weapons:cyclic', 'abilities:duration', 'charge:ballast', 'collector:magnet'],
    assault: ['abilities:efficiency', 'defenses:recover', 'collector:radius']
};

/** What the builders add to every hull of theirs, and what they leave out. */
const SHIP_FACTION_TRACKS = {
    terran: { gain: 'abilities:efficiency', lose: 'charge:output' },
    kronax: { gain: 'weapons:power', lose: 'defenses:recover' },
    voidborn: { gain: 'abilities:duration', lose: 'defenses:harden' },
    pirate: { gain: 'collector:magnet', lose: 'energy:efficiency' },
    machine: { gain: 'energy:efficiency', lose: 'abilities:potency' }
};

/** Bonus values of the tracks that have no part test, untouched. */
const MODULE_OTHER_VALUES = {
    'charge:focus': { chargeFocus: 0 }, 'charge:output': { chargeOutput: 0 }, 'charge:ballast': { chargeBallast: 0 },
    'energy:capacity': { energyCapacityBonus: 0 }, 'energy:regen': { energyRegenBonus: 0 }, 'energy:efficiency': { energyDrainMul: 1 },
    'collector:radius': { collectRadiusBonus: 0 }, 'collector:yield': { collectYieldMul: 1 }, 'collector:magnet': { collectMagnet: 0 }
};

extendClass(ShipConfigManager, {
    /** Whether this ship ('category:track') can use a MODULES track: its class, then its builders. */
    trackAvailable(shipId, key) {
        const cfg = shipId ? this.getConfig(shipId) : null;
        if (!cfg) return true;
        const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        const house = SHIP_FACTION_TRACKS[cfg.faction || (p && p.faction)] || {};
        if (house.gain === key) return true;
        if (house.lose === key) return false;
        return (SHIP_CLASS_LOCKED_TRACKS[cfg.modelClass] || SHIP_CLASS_LOCKED_TRACKS.starfighter).indexOf(key) === -1;
    },

    /** Drops the bonuses of every track the ship cannot use. */
    limitModuleBonuses(shipId, bonuses) {
        const values = Object.assign({}, MODULE_TRACK_VALUES, MODULE_OTHER_VALUES);
        Object.keys(values).forEach((key) => { if (!this.trackAvailable(shipId, key)) Object.assign(bonuses, values[key]); });
        return bonuses;
    }
});
