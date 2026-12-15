"use strict";

/**
 * The one stat system: every screen takes a stat's name, icon and colour from here, and weapon
 * numbers are computed here, so the same value never looks or reads differently between screens.
 */
(function () {
    const C = {
        damage: '#ff6a4a', fireRate: '#ffa04a', shotSpeed: '#4ad8ff', speed: '#6dff8a', defense: '#7aa8ff',
        shield: '#5ce1ff', hull: '#ff7a6a', energy: '#ffd24a', dodge: '#c9a0ff', effect: '#c08cff',
        tier: '#d8d8e8', money: '#ffd24a', area: '#7ec8ff', time: '#9ab4c8', other: '#9fb6cc'
    };
    // id -> [icon, colour, label pattern]. Order matters for match(): the more specific pattern comes first.
    const DEFS = [
        ['shotSpeed', 'statSpeed', C.shotSpeed, /SHOT ?SPEED|^SPD$|PROJECTILE/],
        ['fireRate', 'shotRapid', C.fireRate, /FIRE ?RATE|^RATE$/],
        ['dps', 'statDamage', C.damage, /DPS/],
        ['shots', 'statWeapon', C.damage, /^SHOTS$/],
        ['ammo', 'statWeapon', C.fireRate, /AMMO/],
        ['energy', 'statEnergy', C.energy, /ENERGY|POWER|DRAIN|CAPACITY|REGEN/],
        ['damage', 'statDamage', C.damage, /DAMAGE|^DMG$|PIERCE|GOOD AGAINST/],
        ['dodge', 'ability_evasion_boost', C.dodge, /DODGE|EVASION/],
        ['speed', 'statSpeed', C.speed, /SPEED|THRUST/],
        ['shield', 'statShield', C.shield, /SHIELD|ABSORB|REFLECT/],
        ['armor', 'statArmor', C.defense, /ARMOR|DEFENSE/],
        ['hull', 'statHealth', C.hull, /HULL|HEALTH|^HP$/],
        ['tier', 'hsBlueprint', C.tier, /TIER|LEVEL/],
        ['money', 'resCredits', C.money, /COST|PRICE|CREDITS|ECONOMY/],
        ['time', 'statAbilities', C.time, /COOLDOWN|DURATION/],
        ['use', 'statSpeed', C.tier, /^USE/],
        ['effect', 'statAbilities', C.effect, /^EFFECT/],
        ['area', 'menuFactions', C.area, /^AREA|FACTION/],
        ['size', 'hsBlueprint', C.fireRate, /NEEDS|REQUIRE|SIZE|SLOT/]
    ].map(([id, icon, color, re]) => ({ id, icon, color, re }));
    const byId = Object.fromEntries(DEFS.map((d) => [d.id, d]));
    const other = { id: 'other', icon: 'statAbilities', color: C.other };
    const match = (label) => {
        const key = String(label || '').trim().toUpperCase();
        return DEFS.find((d) => d.re.test(key)) || other;
    };
    const num = (v) => Math.round(Number(v) * 10) / 10;

    window.vfStats = {
        match,
        /** Flight speed is shown as engine power: 1 game unit = 100 MW. */
        thrust: (speed) => Math.round((Number(speed) || 0) * 100) + ' MW',
        /** What a speed factor adds to or takes from a ship of that base speed, signed. */
        thrustDelta(mul, base) {
            const mw = Math.round(((Number(mul) || 1) - 1) * (Number(base) || 4) * 100);
            return (mw < 0 ? '−' : '+') + Math.abs(mw) + ' MW';
        },
        get: (id) => byId[id] || other,
        color: (id) => (byId[id] || other).color,
        icon: (id) => (byId[id] || other).icon,
        /** "LABEL: value" lines of a weapon: the real numbers, in the same units on every screen. */
        weaponLines(cfg, damageMul) {
            const c = cfg || {};
            const lines = [];
            const damage = Math.round((Number(c.damage) || 0) * (damageMul || 1));
            const shots = Math.max(1, Number(c.bulletCount) || 1);
            const cd = Number(c.cooldown) || 0;
            if (damage) lines.push('DAMAGE: ' + damage);
            if (shots > 1) lines.push('SHOTS: ' + shots);
            if (cd) {
                lines.push('FIRE RATE: ' + num(1000 / cd) + '/S');
                lines.push('DPS: ' + Math.round(damage * shots * 1000 / cd));
            }
            if (Number(c.speed)) lines.push('SHOT SPEED: ' + num(c.speed));
            if (Number(c.ammoMax) > 0) lines.push('AMMO: ' + c.ammoMax);
            else if (Number(c.energyCost)) lines.push('ENERGY / SHOT: ' + num(c.energyCost));
            return lines;
        }
    };
}());
