"use strict";

// Ship stat effects of equipped abilities (speed, damage, fire rate, armor).
//
// Applied once in applyLayoutToModel, so the game, the hangar preview and
// the hangar stats all read the same numbers:
//   model.speed      × speedMul
//   model.armor      + armor
//   model.abilityDamageMul / abilityFireRateMul → shootWithShipWeapon
// Abilities not listed here (charge, shield, drive …) keep their own systems.
// Offense stack soft-cap ~1.35 damageMul (or fire-rate equivalent).
const ABILITY_STAT_EFFECTS = {
    player_control:     { speedMul: 1.10 },                        // Flight Assist
    high_speed:         { speedMul: 1.20 },
    agile_maneuver:     { speedMul: 1.10 },
    evasion_boost:      { speedMul: 1.05 },
    rapid_fire:         { fireRateMul: 1.12 },
    powerful_cannon:    { damageMul: 1.12 },
    devastating_cannon: { damageMul: 1.28, fireRateMul: 0.90 },
    heavy_armor:        { armor: 2, speedMul: 0.95 },
    massive_armor:      { armor: 4, speedMul: 0.90 },
    weapon_systems:     { damageMul: 1.04 },
    balanced_combat:    { speedMul: 1.08 },
    // Dodge items: `dodge` = chance to evade a hit completely (stacks, capped at DODGE_CAP).
    dodge_reflex:       { dodge: 0.06 },
    dodge_sidestep:     { dodge: 0.05, speedMul: 1.04 },
    dodge_gyro_roll:    { dodge: 0.04, speedMul: 1.08 },
    dodge_phase_skin:   { dodge: 0.10, speedMul: 0.97 },
    dodge_ghost_drive:  { dodge: 0.08, speedMul: 1.06 },
    dodge_afterimage:   { dodge: 0.12 },
    dodge_blink_jets:   { dodge: 0.14, speedMul: 1.05 },
    dodge_predictive:   { dodge: 0.12, fireRateMul: 1.05 },
    dodge_void_slip:    { dodge: 0.16, speedMul: 0.95 },
    dodge_mirage:       { dodge: 0.18, speedMul: 0.90 }
};
const DODGE_CAP = 0.45;

// Shield types: colour and reaction to a hit while the shield is up.
//   reflect = chance the shot bounces back at its sender
//   absorb  = share of the damage that is swallowed; `energy` per swallowed point refills the player's pool
const SHIELD_TYPES = {
    deflector: { id: 'deflector', color: '#5ab8ff', reflect: 0,    absorb: 0,    energy: 0 },
    mirror:    { id: 'mirror',    color: '#ffd24a', reflect: 0.35, absorb: 0,    energy: 0 },
    absorber:  { id: 'absorber',  color: '#6dff8a', reflect: 0,    absorb: 0.35, energy: 1.5 },
    prism:     { id: 'prism',     color: '#c98bff', reflect: 0.18, absorb: 0.2,  energy: 1 }
};
const SHIELD_TYPE_BY_ITEM = { mirror_shield: 'mirror', absorber_shield: 'absorber', prism_shield: 'prism' };
const SHIELD_TYPE_BY_FACTION = { terran: 'deflector', kronax: 'absorber', voidborn: 'prism', pirate: 'deflector', machine: 'mirror' };

/** Type from the installed items (special shields win over plain ones). */
function shieldTypeFromItems(ids) {
    const hit = (ids || []).find((id) => SHIELD_TYPE_BY_ITEM[id]);
    return SHIELD_TYPES[hit ? SHIELD_TYPE_BY_ITEM[hit] : 'deflector'];
}

function shieldTypeForFaction(faction) {
    return SHIELD_TYPES[SHIELD_TYPE_BY_FACTION[String(faction || '').toLowerCase()] || 'deflector'];
}

/**
 * Outcome of one hit on a raised shield. `strength` scales both chances
 * (1 = player, 0.5 = enemies). Returns { reflected, damage, absorbed }.
 */
function shieldReaction(type, damage, strength) {
    const k = strength == null ? 1 : strength;
    if (type.reflect > 0 && Math.random() < type.reflect * k) return { reflected: true, damage: 0, absorbed: 0 };
    const absorbed = damage * type.absorb * k;
    return { reflected: false, damage: damage - absorbed, absorbed };
}

extendClass(ShipLoadoutManager, {
    /** Stat effects of one ability, or null. */
    getAbilityStatEffect(id) {
        return ABILITY_STAT_EFFECTS[String(id || '')] || null;
    },

    /** Combined effects of a list of ability ids (multipliers multiply, armor adds). */
    getAbilityStatMods(abilityIds) {
        const mods = { speedMul: 1, damageMul: 1, fireRateMul: 1, armor: 0, dodge: 0 };
        (abilityIds || []).forEach((id) => {
            const e = this.getAbilityStatEffect(id);
            if (!e) return;
            if (e.speedMul) mods.speedMul *= e.speedMul;
            if (e.damageMul) mods.damageMul *= e.damageMul;
            if (e.fireRateMul) mods.fireRateMul *= e.fireRateMul;
            if (e.armor) mods.armor += e.armor;
            if (e.dodge) mods.dodge = Math.min(DODGE_CAP, mods.dodge + e.dodge);
        });
        return mods;
    },

    /** Apply the equipped abilities' effects to a freshly built model. */
    applyAbilityStatsToModel(model, abilityIds) {
        const mods = this.getAbilityStatMods(abilityIds);
        model.baseSpeed = Number(model.speed) || 4;
        model.speed = Math.round(model.baseSpeed * mods.speedMul * 100) / 100;
        if (mods.armor) model.armor = (Number(model.armor) || 0) + mods.armor;
        model.abilityDamageMul = mods.damageMul;
        model.abilityFireRateMul = mods.fireRateMul;
        model.abilityDodge = mods.dodge;
        model.abilityStatMods = mods;
        return model;
    }
});
