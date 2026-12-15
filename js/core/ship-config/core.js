"use strict";

/**
 * Player ship configuration — stats, weapons, abilities per ship.
 * Persisted in localStorage; applied when player ships are selected.
 */
class ShipConfigManager {
    constructor() {
        this.storageKey = 'vf_ship_configs_v2';
        this.availableWeapons = (typeof weaponConfigManager !== 'undefined')
            ? weaponConfigManager.getIds()
            : ['laser', 'spread', 'rapid', 'plasma', 'missile', 'ion', 'wave', 'burst', 'pierce', 'nova', 'claw_beam', 'spike_burst'];
        this._fallbackAbilities = [
            'player_control', 'weapon_systems', 'evasion_boost',
            'high_speed', 'rapid_fire', 'agile_maneuver',
            'heavy_armor', 'powerful_cannon', 'shield_generator',
            'balanced_combat', 'versatile_weapons', 'adaptive_shield',
            'shield_regen'
        ];
        Object.defineProperty(this, 'availableAbilities', {
            get: () => {
                if (typeof abilityConfigManager !== 'undefined') {
                    return abilityConfigManager.getIds();
                }
                return this._fallbackAbilities.slice();
            }
        });
        this.baseTypes = [
            'player_scrap', 'player', 'player_interceptor', 'player_heavy', 'player_assault',
            'player_kronax_raider', 'player_kronax_claw',
            'player_voidborn_phantom', 'player_voidborn_wraith', 'player_pirate_corsair', 'player_pirate_marauder', 'player_machine_drone', 'player_machine_sentinel'
        ];
        this.displayNames = {
            player_scrap: 'SCRAP FIGHTER',
            player: 'STARFIGHTER',
            player_interceptor: 'INTERCEPTOR',
            player_heavy: 'HEAVY FIGHTER',
            player_assault: 'ASSAULT',
            player_kronax_raider: 'KRONAX RAIDER',
            player_kronax_claw: 'KRONAX CLAW',
            player_voidborn_phantom: 'VOIDBORN PHANTOM',
            player_voidborn_wraith: 'VOIDBORN WRAITH',
            player_pirate_corsair: 'PIRATE CORSAIR',
            player_pirate_marauder: 'PIRATE MARAUDER',
            player_machine_drone: 'MACHINE DRONE',
            player_machine_sentinel: 'MACHINE SENTINEL'
        };
        this.modelClassById = {
            player_scrap: 'starfighter',
            player: 'starfighter',
            player_interceptor: 'interceptor',
            player_heavy: 'heavy_fighter',
            player_assault: 'assault',
            player_kronax_raider: 'interceptor',
            player_kronax_claw: 'starfighter',
            player_voidborn_phantom: 'interceptor',
            player_voidborn_wraith: 'starfighter',
            player_pirate_corsair: 'interceptor',
            player_pirate_marauder: 'heavy_fighter',
            player_machine_drone: 'starfighter',
            player_machine_sentinel: 'assault'
        };
        this.configs = this.createDefaults();
        this.load();
    }

    createDefaults() {
        return {
            player_scrap: this.makeShip({
                id: 'player_scrap',
                statCaps: { hull: 5, armor: 4, damage: 4, thrust: 5, energy: 4 },
                name: 'Scrap Fighter',
                description: 'Self-built starter hull. Basic laser and a simple energy shield. Barely flightworthy.',
                modelClass: 'starfighter',
                speed: 3.5,
                maxHealth: 55,
                armor: 5,
                damage: 12,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'laser',
                availableWeapons: ['laser'],
                weaponDamage: 8,
                weaponSpeed: 8,
                weaponCooldown: 350,
                abilities: ['player_control', 'weapon_systems', 'energy_shield'],
                energy: ['energy_core'],
                tier: 0,
                cost: 0,
                faction: null
            }),
            player: this.makeShip({
                id: 'player',
                statCaps: { hull: 6, armor: 5, damage: 6, thrust: 6, energy: 6 },
                name: 'Starfighter',
                description: 'Fast and agile fighter with precision weapons. High speed and maneuverability.',
                modelClass: 'starfighter',
                speed: 5.0,
                maxHealth: 80,
                armor: 15,
                damage: 25,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'laser',
                availableWeapons: ['laser', 'rapid', 'pierce'],
                weaponDamage: 15,
                weaponSpeed: 10,
                weaponCooldown: 250,
                abilities: ['player_control', 'weapon_systems', 'evasion_boost'],
                tier: 1,
                cost: 45,
                faction: 'terran'
            }),
            player_interceptor: this.makeShip({
                id: 'player_interceptor',
                statCaps: { hull: 4, armor: 3, damage: 6, thrust: 10, energy: 7 },
                name: 'Interceptor',
                description: 'Ultra-fast attack craft. Extreme speed and rapid fire rate. Low durability.',
                modelClass: 'interceptor',
                speed: 6.0,
                maxHealth: 60,
                armor: 8,
                damage: 18,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'rapid',
                availableWeapons: ['rapid', 'laser', 'ion'],
                weaponDamage: 5,
                weaponSpeed: 15,
                weaponCooldown: 240,
                abilities: ['high_speed', 'rapid_fire', 'agile_maneuver'],
                tier: 1,
                cost: 70,
                faction: 'terran'
            }),
            player_heavy: this.makeShip({
                id: 'player_heavy',
                statCaps: { hull: 10, armor: 8, damage: 5, thrust: 3, energy: 5 },
                name: 'Heavy Fighter',
                description: 'Heavily armored combat unit. High health and powerful weapons. Slow but devastating.',
                modelClass: 'heavy_fighter',
                speed: 2.5,
                maxHealth: 150,
                armor: 40,
                damage: 45,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'spread',
                availableWeapons: ['spread', 'plasma', 'missile', 'burst'],
                weaponDamage: 12,
                weaponSpeed: 6,
                weaponCooldown: 500,
                abilities: ['heavy_armor', 'powerful_cannon', 'shield_generator'],
                tier: 2,
                cost: 120,
                faction: 'terran'
            }),
            player_assault: this.makeShip({
                id: 'player_assault',
                statCaps: { hull: 6, armor: 5, damage: 10, thrust: 4, energy: 6 },
                name: 'Assault',
                description: 'Balanced combat craft. Good all-around performance. Versatile weapon systems.',
                modelClass: 'assault',
                speed: 3.5,
                maxHealth: 120,
                armor: 25,
                damage: 35,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'laser',
                availableWeapons: ['laser', 'spread', 'rapid', 'wave', 'nova'],
                weaponDamage: 12,
                weaponSpeed: 8,
                weaponCooldown: 300,
                abilities: ['balanced_combat', 'versatile_weapons', 'adaptive_shield'],
                tier: 1,
                cost: 55,
                faction: 'terran'
            }),
            player_kronax_raider: this.makeShip({
                id: 'player_kronax_raider',
                statCaps: { hull: 4, armor: 4, damage: 8, thrust: 9, energy: 4 },
                name: 'Kronax Raider',
                description: 'Andromeda strike craft. Aggressive Kronax thrusters and claw batteries.',
                modelClass: 'interceptor',
                speed: 6.2,
                maxHealth: 70,
                armor: 10,
                damage: 22,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'claw_beam',
                availableWeapons: ['claw_beam', 'ion', 'spike_burst', 'laser'],
                weaponDamage: 7,
                weaponSpeed: 14,
                weaponCooldown: 330,
                abilities: ['high_speed', 'spike_drive', 'reflex_shell'],
                tier: 1,
                cost: 90,
                faction: 'kronax'
            }),
            player_kronax_claw: this.makeShip({
                id: 'player_kronax_claw',
                statCaps: { hull: 8, armor: 7, damage: 7, thrust: 4, energy: 4 },
                name: 'Kronax Claw',
                description: 'Hardened Kronax hull with carapace plating and spike ordnance.',
                modelClass: 'starfighter',
                speed: 4.4,
                maxHealth: 95,
                armor: 22,
                damage: 30,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'spike_burst',
                availableWeapons: ['spike_burst', 'wave', 'ion', 'claw_beam'],
                weaponDamage: 11,
                weaponSpeed: 9,
                weaponCooldown: 280,
                abilities: ['carapace_armor', 'reflex_shell', 'spike_drive'],
                tier: 2,
                cost: 110,
                faction: 'kronax'
            }),
            player_voidborn_phantom: this.makeShip({
                id: 'player_voidborn_phantom',
                statCaps: { hull: 3, armor: 3, damage: 6, thrust: 9, energy: 10 },
                name: 'Voidborn phantom',
                description: 'Voidborn skirmisher that slips between folds of space. Fast and fragile.',
                modelClass: 'interceptor',
                speed: 6.0,
                maxHealth: 65,
                armor: 8,
                damage: 22,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'ion_lance',
                availableWeapons: ['ion_lance', 'ion', 'wave', 'pierce'],
                weaponDamage: 7,
                weaponSpeed: 13,
                weaponCooldown: 320,
                abilities: ['dodge_phase_skin', 'evasion_boost', 'high_speed'],
                tier: 1,
                cost: 95,
                faction: 'voidborn'
            }),
            player_voidborn_wraith: this.makeShip({
                id: 'player_voidborn_wraith',
                statCaps: { hull: 5, armor: 4, damage: 6, thrust: 6, energy: 10 },
                name: 'Voidborn wraith',
                description: 'Voidborn warship that bends fire around its hull with phase fields.',
                modelClass: 'starfighter',
                speed: 4.6,
                maxHealth: 90,
                armor: 16,
                damage: 28,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'wave_ripple',
                availableWeapons: ['wave_ripple', 'wave', 'ion', 'nova'],
                weaponDamage: 10,
                weaponSpeed: 10,
                weaponCooldown: 300,
                abilities: ['dodge_ghost_drive', 'adaptive_shield', 'agile_maneuver'],
                tier: 2,
                cost: 115,
                faction: 'voidborn'
            }),
            player_pirate_corsair: this.makeShip({
                id: 'player_pirate_corsair',
                statCaps: { hull: 5, armor: 3, damage: 7, thrust: 9, energy: 3 },
                name: 'Pirate corsair',
                description: 'Patched-together raider built for hit-and-run looting.',
                modelClass: 'interceptor',
                speed: 5.8,
                maxHealth: 70,
                armor: 10,
                damage: 24,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'rapid',
                availableWeapons: ['rapid', 'spread', 'laser', 'missile'],
                weaponDamage: 6,
                weaponSpeed: 14,
                weaponCooldown: 240,
                abilities: ['rapid_fire', 'high_speed', 'evasion_boost'],
                tier: 1,
                cost: 85,
                faction: 'pirate'
            }),
            player_pirate_marauder: this.makeShip({
                id: 'player_pirate_marauder',
                statCaps: { hull: 9, armor: 6, damage: 8, thrust: 3, energy: 3 },
                name: 'Pirate marauder',
                description: 'Armoured pirate gunboat with salvaged missile racks.',
                modelClass: 'heavy_fighter',
                speed: 3.8,
                maxHealth: 110,
                armor: 24,
                damage: 32,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'missile_swarm',
                availableWeapons: ['missile_swarm', 'missile', 'spread_scatter', 'plasma'],
                weaponDamage: 12,
                weaponSpeed: 9,
                weaponCooldown: 420,
                abilities: ['heavy_armor', 'powerful_cannon', 'weapon_systems'],
                tier: 2,
                cost: 105,
                faction: 'pirate'
            }),
            player_machine_drone: this.makeShip({
                id: 'player_machine_drone',
                statCaps: { hull: 5, armor: 7, damage: 5, thrust: 5, energy: 8 },
                name: 'Machine drone',
                description: 'Networked combat drone. Precise, efficient, expendable.',
                modelClass: 'starfighter',
                speed: 5.0,
                maxHealth: 75,
                armor: 12,
                damage: 24,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'laser_twin',
                availableWeapons: ['laser_twin', 'laser', 'pierce', 'rapid_pulse'],
                weaponDamage: 8,
                weaponSpeed: 15,
                weaponCooldown: 260,
                abilities: ['energy_core', 'weapon_systems', 'shield_regen'],
                tier: 1,
                cost: 100,
                faction: 'machine'
            }),
            player_machine_sentinel: this.makeShip({
                id: 'player_machine_sentinel',
                statCaps: { hull: 7, armor: 9, damage: 6, thrust: 3, energy: 8 },
                name: 'Machine sentinel',
                description: 'Heavy machine-network platform with a capacitor-fed railgun.',
                modelClass: 'assault',
                speed: 4.0,
                maxHealth: 105,
                armor: 20,
                damage: 30,
                minY: 0,
                maxY: 284,
                defaultWeapon: 'railgun',
                availableWeapons: ['railgun', 'plasma_lance', 'laser_twin', 'pierce'],
                weaponDamage: 14,
                weaponSpeed: 16,
                weaponCooldown: 520,
                abilities: ['shield_generator', 'capacitor_shield_regen', 'powerful_cannon'],
                tier: 2,
                cost: 120,
                faction: 'machine'
            })
        };
    }

    makeShip(data) {
        const weapons = Array.isArray(data.availableWeapons)
            ? data.availableWeapons.map(String)
            : ['laser'];
        const abilities = Array.isArray(data.abilities)
            ? data.abilities.map(String)
            : [];
        return {
            id: data.id,
            name: data.name || data.id,
            description: data.description || '',
            modelClass: data.modelClass || 'starfighter',
            statCaps: data.statCaps ? Object.assign({}, data.statCaps) : null,     // upgrade steps per base stat
            baseId: data.baseId || null,
            custom: !!data.custom,
            speed: data.speed != null ? Number(data.speed) : 4,
            maxHealth: data.maxHealth != null ? Math.round(Number(data.maxHealth)) : 100,
            armor: data.armor != null ? Math.round(Number(data.armor)) : 15,
            damage: data.damage != null ? Math.round(Number(data.damage)) : 25,
            minY: data.minY != null ? Math.round(Number(data.minY)) : 0,
            maxY: data.maxY != null ? Math.round(Number(data.maxY)) : 284,
            defaultWeapon: data.defaultWeapon || 'laser',
            availableWeapons: weapons.length ? weapons : ['laser'],
            weaponDamage: data.weaponDamage != null ? Number(data.weaponDamage) : 10,
            weaponSpeed: data.weaponSpeed != null ? Number(data.weaponSpeed) : 8,
            weaponCooldown: data.weaponCooldown != null ? Math.round(Number(data.weaponCooldown)) : 300,
            abilities: abilities,
            energy: Array.isArray(data.energy) ? data.energy.map(String) : [],
            tier: data.tier != null ? Math.round(Number(data.tier)) : 1,
            cost: data.cost != null ? Math.round(Number(data.cost)) : 0,
            faction: data.faction ? String(data.faction).toLowerCase() : null,
            segmentUv: data.segmentUv && typeof data.segmentUv === 'object'
                ? data.segmentUv
                : null
        };
    }

    getTypeIds() {
        const defaults = this.createDefaults();
        const ids = Object.keys(defaults);
        Object.keys(this.configs).forEach((id) => {
            if (ids.indexOf(id) === -1) ids.push(id);
        });
        return ids;
    }

    getDisplayName(typeId) {
        const cfg = this.configs[typeId];
        if (cfg && cfg.name) return String(cfg.name).toUpperCase();
        return this.displayNames[typeId] || String(typeId).toUpperCase();
    }

    getConfig(typeId) {
        const id = String(typeId || 'player');
        if (!this.configs[id]) {
            const defaults = this.createDefaults();
            this.configs[id] = defaults[id] || this.makeShip({ id: id, name: id });
        }
        return this.configs[id];
    }

    setConfig(typeId, data) {
        const id = String(typeId);
        this.configs[id] = this.makeShip(Object.assign({}, this.getConfig(id), data, { id: id }));
        this.save();
        return this.configs[id];
    }
}
