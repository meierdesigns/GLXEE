"use strict";

/**
 * Shared ability registry — used by player ships and enemies.
 * Persisted in localStorage; editable via Ability Editor.
 */
class AbilityConfigManager {
    constructor() {
        this.storageKey = 'vf_ability_configs_v2';
        this.clusterOrder = [
            { id: 'core', label: 'CORE' },
            { id: 'mobility', label: 'MOBILITY' },
            { id: 'offense', label: 'OFFENSE' },
            { id: 'defense', label: 'DEFENSE' },
            { id: 'combat', label: 'COMBAT' },
            { id: 'other', label: 'OTHER' }
        ];
        this.configs = this.createDefaults();
        this.load();
        this.applyOwnIcons();
    }

    /** Abilities that used to share an icon get their own (also over old saved configs; custom picks are kept). */
    applyOwnIcons() {
        const shared = ['ability_energy_shield', 'ability_evasion_boost', 'ability_agile_maneuver', 'ability_high_speed', 'ability_adaptive_shield', 'ability_powerful_cannon', 'ability_devastating_cannon', 'ability_heavy_armor'];
        ['energy_core','energy_core_terran_t1','energy_core_terran_t2','energy_core_kronax_t1','energy_core_kronax_t2','energy_core_voidborn_t1','energy_core_voidborn_t2','energy_core_pirate_t1','energy_core_pirate_t2','energy_core_machine_t1','energy_core_machine_t2','charge_shot','overcharge_core','charge_shield_sync','shield_divert','charge_drive','drive_charge_dampen','carapace_armor','reflex_shell','spike_drive','dodge_reflex','dodge_sidestep','dodge_gyro_roll','dodge_phase_skin','dodge_ghost_drive','dodge_afterimage','dodge_blink_jets','dodge_predictive','dodge_void_slip','dodge_mirage'].forEach((id) => {
            const c = this.configs[id];
            if (c && shared.indexOf(c.icon) >= 0) c.icon = 'ability_x_' + id;
        });
    }

    createDefaults() {
        return {
            ...this.createCoreAbilityDefaults(),
            ...this.createCombatAbilityDefaults(),
            ...this.createDodgeAbilityDefaults()
        };
    }

    /** Dodge items: a chance to evade hits completely (effects in ship-loadout/ability-stats.js). */
    createDodgeAbilityDefaults() {
        return {
            dodge_reflex: this.makeAbility({
                id: 'dodge_reflex',
                name: 'Reflex Dodger',
                description: 'Hair-trigger reflex servos that twitch the hull out of harm\'s way',
                icon: 'ability_agile_maneuver',
                cluster: 'mobility',
                type: 'passive',
                tier: 1,
                uiDescription: '+6% dodge chance'
            }),
            dodge_sidestep: this.makeAbility({
                id: 'dodge_sidestep',
                name: 'Sidestep Jets',
                description: 'Lateral micro-jets for quick sidesteps',
                icon: 'ability_agile_maneuver',
                cluster: 'mobility',
                type: 'passive',
                tier: 1,
                uiDescription: '+5% dodge, +4% speed'
            }),
            dodge_gyro_roll: this.makeAbility({
                id: 'dodge_gyro_roll',
                name: 'Gyro Roll',
                description: 'Gyroscopic barrel roll assist',
                icon: 'ability_agile_maneuver',
                cluster: 'mobility',
                type: 'passive',
                tier: 1,
                uiDescription: '+4% dodge, +8% speed'
            }),
            dodge_phase_skin: this.makeAbility({
                id: 'dodge_phase_skin',
                name: 'Phase Skin',
                description: 'Hull coating that briefly phases shots past the ship',
                icon: 'ability_evasion_boost',
                cluster: 'mobility',
                type: 'passive',
                tier: 2,
                uiDescription: '+10% dodge, -3% speed'
            }),
            dodge_ghost_drive: this.makeAbility({
                id: 'dodge_ghost_drive',
                name: 'Ghost Drive',
                description: 'Silent drive that blurs the ship\'s signature',
                icon: 'ability_evasion_boost',
                cluster: 'mobility',
                type: 'passive',
                tier: 2,
                uiDescription: '+8% dodge, +6% speed'
            }),
            dodge_afterimage: this.makeAbility({
                id: 'dodge_afterimage',
                name: 'Afterimage',
                description: 'Leaves a decoy image behind; enemies fire at the ghost',
                icon: 'ability_evasion_boost',
                cluster: 'mobility',
                type: 'passive',
                tier: 2,
                uiDescription: '+12% dodge chance'
            }),
            dodge_blink_jets: this.makeAbility({
                id: 'dodge_blink_jets',
                name: 'Blink Jets',
                description: 'Short-range blink thrusters for hit-and-vanish flying',
                icon: 'ability_high_speed',
                cluster: 'mobility',
                type: 'passive',
                tier: 3,
                uiDescription: '+14% dodge, +5% speed'
            }),
            dodge_predictive: this.makeAbility({
                id: 'dodge_predictive',
                name: 'Predictive Evasion',
                description: 'Targeting AI that predicts incoming fire',
                icon: 'ability_high_speed',
                cluster: 'mobility',
                type: 'passive',
                tier: 3,
                uiDescription: '+12% dodge, +5% fire rate'
            }),
            dodge_void_slip: this.makeAbility({
                id: 'dodge_void_slip',
                name: 'Void Slip',
                description: 'Slips the hull into the void for an instant',
                icon: 'ability_evasion_boost',
                cluster: 'mobility',
                type: 'passive',
                tier: 3,
                uiDescription: '+16% dodge, -5% speed'
            }),
            dodge_mirage: this.makeAbility({
                id: 'dodge_mirage',
                name: 'Mirage Field',
                description: 'Projects a wide mirage field around the ship',
                icon: 'ability_evasion_boost',
                cluster: 'mobility',
                type: 'passive',
                tier: 3,
                uiDescription: '+18% dodge, -10% speed'
            })
        };
    }

    /** Movement, weapon, armor and shield abilities. */
    createCoreAbilityDefaults() {
        return {
            player_control: this.makeAbility({
                id: 'player_control',
                // Id kept for saves; the ship is always player-flown, so the
                // name says what it adds: sharper steering.
                name: 'Flight Assist',
                description: 'Flight computer that sharpens steering response',
                icon: 'ability_player_control',
                cluster: 'core',
                type: 'passive',
                tier: 1,
                uiDescription: '+20% steering sensitivity, +15% precision'
            }),
            weapon_systems: this.makeAbility({
                id: 'weapon_systems',
                name: 'Weapon Systems',
                description: 'Integrated targeting and fire-control suite',
                icon: 'ability_weapon_systems',
                cluster: 'core',
                type: 'passive',
                tier: 1,
                uiDescription: 'Improved weapon targeting systems'
            }),
            energy_core: this.makeAbility({
                id: 'energy_core',
                name: 'Energy Core',
                description: 'Ship power plant. Supplies weapons, shields and boost systems',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 1,
                uiDescription: 'Power grid generator for ship modules',
                faction: null,
                energyStats: { capacity: 100, regen: 20, efficiency: 1 }
            }),
            energy_core_terran_t1: this.makeAbility({
                id: 'energy_core_terran_t1',
                name: 'Fusion Cell MK1',
                description: 'Balanced fusion power plant of the Terran fleet.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 1,
                uiDescription: 'Pool 120 / regen 22 / drain x1.0',
                faction: 'terran',
                energyStats: { capacity: 120, regen: 22, efficiency: 1.0 }
            }),
            energy_core_terran_t2: this.makeAbility({
                id: 'energy_core_terran_t2',
                name: 'Fusion Cell MK2',
                description: 'Balanced fusion power plant of the Terran fleet.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 2,
                uiDescription: 'Pool 160 / regen 26 / drain x0.95',
                faction: 'terran',
                energyStats: { capacity: 160, regen: 26, efficiency: 0.95 }
            }),
            energy_core_kronax_t1: this.makeAbility({
                id: 'energy_core_kronax_t1',
                name: 'Blood Reactor MK1',
                description: 'Aggressive Kronax reactor: fast recharge, hungry weapons.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 1,
                uiDescription: 'Pool 90 / regen 30 / drain x1.1',
                faction: 'kronax',
                energyStats: { capacity: 90, regen: 30, efficiency: 1.1 }
            }),
            energy_core_kronax_t2: this.makeAbility({
                id: 'energy_core_kronax_t2',
                name: 'Blood Reactor MK2',
                description: 'Aggressive Kronax reactor: fast recharge, hungry weapons.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 2,
                uiDescription: 'Pool 110 / regen 38 / drain x1.1',
                faction: 'kronax',
                energyStats: { capacity: 110, regen: 38, efficiency: 1.1 }
            }),
            energy_core_voidborn_t1: this.makeAbility({
                id: 'energy_core_voidborn_t1',
                name: 'Void Tap MK1',
                description: 'Draws power from folded space: huge pool, slow refill, very efficient.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 1,
                uiDescription: 'Pool 150 / regen 16 / drain x0.85',
                faction: 'voidborn',
                energyStats: { capacity: 150, regen: 16, efficiency: 0.85 }
            }),
            energy_core_voidborn_t2: this.makeAbility({
                id: 'energy_core_voidborn_t2',
                name: 'Void Tap MK2',
                description: 'Draws power from folded space: huge pool, slow refill, very efficient.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 2,
                uiDescription: 'Pool 210 / regen 18 / drain x0.8',
                faction: 'voidborn',
                energyStats: { capacity: 210, regen: 18, efficiency: 0.8 }
            }),
            energy_core_pirate_t1: this.makeAbility({
                id: 'energy_core_pirate_t1',
                name: 'Scrap Dynamo MK1',
                description: 'Cobbled-together dynamo. Cheap, steady, no frills.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 1,
                uiDescription: 'Pool 105 / regen 24 / drain x1.0',
                faction: 'pirate',
                energyStats: { capacity: 105, regen: 24, efficiency: 1.0 }
            }),
            energy_core_pirate_t2: this.makeAbility({
                id: 'energy_core_pirate_t2',
                name: 'Scrap Dynamo MK2',
                description: 'Cobbled-together dynamo. Cheap, steady, no frills.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 2,
                uiDescription: 'Pool 135 / regen 28 / drain x1.0',
                faction: 'pirate',
                energyStats: { capacity: 135, regen: 28, efficiency: 1.0 }
            }),
            energy_core_machine_t1: this.makeAbility({
                id: 'energy_core_machine_t1',
                name: 'Quantum Lattice MK1',
                description: 'Networked cell lattice with minimal waste.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 1,
                uiDescription: 'Pool 130 / regen 20 / drain x0.8',
                faction: 'machine',
                energyStats: { capacity: 130, regen: 20, efficiency: 0.8 }
            }),
            energy_core_machine_t2: this.makeAbility({
                id: 'energy_core_machine_t2',
                name: 'Quantum Lattice MK2',
                description: 'Networked cell lattice with minimal waste.',
                icon: 'ability_energy_shield',
                mountSprite: 'mount_energy_core',
                cluster: 'core',
                type: 'passive',
                tier: 2,
                uiDescription: 'Pool 180 / regen 24 / drain x0.7',
                faction: 'machine',
                energyStats: { capacity: 180, regen: 24, efficiency: 0.7 }
            }),
            evasion_boost: this.makeAbility({
                id: 'evasion_boost',
                name: 'Evasion Boost',
                description: 'Enhanced maneuverability and evasion capabilities',
                icon: 'ability_evasion_boost',
                cluster: 'mobility',
                type: 'active',
                tier: 1,
                uiDescription: 'Temporary speed and evasion boost'
            }),
            high_speed: this.makeAbility({
                id: 'high_speed',
                name: 'High Speed',
                description: 'Extreme thruster output for interceptor craft',
                icon: 'ability_high_speed',
                cluster: 'mobility',
                type: 'passive',
                tier: 1,
                uiDescription: 'Significantly increased top speed'
            }),
            agile_maneuver: this.makeAbility({
                id: 'agile_maneuver',
                name: 'Agile Maneuver',
                description: 'Precision thrusters for tight combat turns',
                icon: 'ability_agile_maneuver',
                cluster: 'mobility',
                type: 'passive',
                tier: 1,
                uiDescription: 'Improved turning and dodge response'
            }),
            rapid_fire: this.makeAbility({
                id: 'rapid_fire',
                name: 'Rapid Fire',
                description: 'Accelerated weapon cycling for high fire rate',
                icon: 'ability_rapid_fire',
                cluster: 'offense',
                type: 'passive',
                tier: 1,
                uiDescription: 'Faster weapon cooldown'
            }),
            powerful_cannon: this.makeAbility({
                id: 'powerful_cannon',
                name: 'Powerful Cannon',
                description: 'Heavy ordnance with devastating impact',
                icon: 'ability_powerful_cannon',
                cluster: 'offense',
                type: 'passive',
                tier: 2,
                uiDescription: 'Increased weapon damage'
            }),
            versatile_weapons: this.makeAbility({
                id: 'versatile_weapons',
                name: 'Versatile Weapons',
                description: 'Multi-mode armament switching',
                icon: 'ability_versatile_weapons',
                cluster: 'offense',
                type: 'passive',
                tier: 1,
                uiDescription: 'Access to multiple weapon modes'
            }),
            devastating_cannon: this.makeAbility({
                id: 'devastating_cannon',
                name: 'Devastating Cannon',
                description: 'Boss-grade heavy cannon barrage',
                icon: 'ability_devastating_cannon',
                cluster: 'offense',
                type: 'active',
                tier: 3,
                uiDescription: 'Extreme burst damage'
            }),
            heavy_armor: this.makeAbility({
                id: 'heavy_armor',
                name: 'Heavy Armor',
                description: 'Reinforced plating for frontline durability',
                icon: 'ability_heavy_armor',
                cluster: 'defense',
                type: 'passive',
                tier: 1,
                uiDescription: 'Increased armor rating',
                faction: 'terran'
            }),
            massive_armor: this.makeAbility({
                id: 'massive_armor',
                name: 'Massive Armor',
                description: 'Battleship-grade hull plating',
                icon: 'ability_massive_armor',
                cluster: 'defense',
                type: 'passive',
                tier: 3,
                uiDescription: 'Extreme damage resistance',
                faction: 'terran'
            }),
            shield_generator: this.makeAbility({
                id: 'shield_generator',
                name: 'Shield Generator',
                description: 'Energy barrier generation system. Self-recharges while undamaged.',
                icon: 'ability_shield_generator',
                cluster: 'defense',
                type: 'passive',
                tier: 2,
                uiDescription: 'Shield capacity + self-recharge',
                faction: 'terran'
            }),
            energy_shield: this.makeAbility({
                id: 'energy_shield',
                name: 'Energy Shield',
                description: 'High-capacity energy deflection field with built-in self-recharge.',
                icon: 'ability_energy_shield',
                cluster: 'defense',
                type: 'passive',
                tier: 2,
                uiDescription: 'Strong shield + REGEN',
                faction: 'terran'
            }),
            capacitor_shield_regen: this.makeAbility({
                id: 'capacitor_shield_regen',
                name: 'Capacitor Shield',
                description: 'Bulkier shield capacitor bank. Higher capacity and faster self-recharge, needs a larger core mount.',
                icon: 'ability_capacitor_shield',
                cluster: 'defense',
                type: 'passive',
                tier: 3,
                uiDescription: 'Large shield + strong REGEN',
                faction: null,
                visual: 'plating_capacitor',
                slotMode: 'insert',
                slotZone: 'center',
                slotSize: 3
            }),
            adaptive_shield: this.makeAbility({
                id: 'adaptive_shield',
                name: 'Adaptive Shield',
                description: 'Shield that adapts to incoming damage types and slowly self-recharges.',
                icon: 'ability_adaptive_shield',
                cluster: 'defense',
                type: 'passive',
                tier: 2,
                uiDescription: 'Adaptive shield + REGEN',
                faction: 'terran'
            }),
            mirror_shield: this.makeAbility({
                id: 'mirror_shield',
                name: 'Mirror Shield',
                description: 'Gold mirror field. While it holds, 35% of incoming shots bounce back at the shooter.',
                icon: 'ability_adaptive_shield',
                cluster: 'defense',
                type: 'passive',
                tier: 3,
                uiDescription: 'Reflects 35% of shots',
                faction: null
            }),
            absorber_shield: this.makeAbility({
                id: 'absorber_shield',
                name: 'Absorber Shield',
                description: 'Green capture field. Swallows 35% of every hit and feeds it back into the energy pool.',
                icon: 'ability_capacitor_shield',
                cluster: 'defense',
                type: 'passive',
                tier: 2,
                uiDescription: 'Absorbs 35% damage into energy',
                faction: null
            }),
            prism_shield: this.makeAbility({
                id: 'prism_shield',
                name: 'Prism Shield',
                description: 'Violet hybrid field. Reflects 18% of shots and absorbs 20% of the rest.',
                icon: 'ability_energy_shield',
                cluster: 'defense',
                type: 'passive',
                tier: 3,
                uiDescription: 'Reflects 18%, absorbs 20%',
                faction: null
            }),
            shield_regen: this.makeAbility({
                id: 'shield_regen',
                name: 'Shield Regen',
                description: 'Boosts automatic shield recharge rate over time',
                icon: 'ability_shield_regen',
                cluster: 'defense',
                type: 'passive',
                tier: 1,
                uiDescription: 'Extra shield REGEN /s',
                faction: 'terran'
            })
        };
    }
}
