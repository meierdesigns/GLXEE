"use strict";

// ShipLoadoutManager methods, split from ship-loadout.js.
extendClass(ShipLoadoutManager, {
    resolveModuleIcon(module) {
        if (!module) return null;
        if (module.kind === 'weapon') {
            if (typeof weaponConfigManager !== 'undefined') {
                const w = weaponConfigManager.getWeapon
                    ? weaponConfigManager.getWeapon(module.id)
                    : (weaponConfigManager.getConfig && weaponConfigManager.getConfig(module.id));
                if (w && w.iconKey) return w.iconKey;
            }
            const id = String(module.id || '');
            return 'shot' + id.charAt(0).toUpperCase() + id.slice(1);
        }
        if (module.kind === 'energy') {
            if (typeof abilityConfigManager !== 'undefined') {
                const a = abilityConfigManager.getAbility
                    ? abilityConfigManager.getAbility(module.id)
                    : null;
                if (a && a.icon) return a.icon;
            }
            return 'ability_energy_core';
        }
        if (typeof abilityConfigManager !== 'undefined') {
            const a = abilityConfigManager.getAbility
                ? abilityConfigManager.getAbility(module.id)
                : (abilityConfigManager.getConfig && abilityConfigManager.getConfig(module.id));
            if (a && a.icon) return a.icon;
        }
        return 'ability_' + String(module.id || '');
    },

    /** On-ship hardware graphic key (not the UI icon). */
    resolveModuleShipSprite(module) {
        if (!module) return null;
        if (module.kind === 'weapon') {
            if (typeof weaponConfigManager !== 'undefined') {
                const w = weaponConfigManager.getWeapon
                    ? weaponConfigManager.getWeapon(module.id)
                    : (weaponConfigManager.getConfig && weaponConfigManager.getConfig(module.id));
                if (w && w.mountSprite) return w.mountSprite;
            }
            return 'mount_' + String(module.id || 'weapon');
        }
        if (module.kind === 'energy') {
            if (typeof abilityConfigManager !== 'undefined') {
                const a = abilityConfigManager.getAbility
                    ? abilityConfigManager.getAbility(module.id)
                    : null;
                if (a && a.mountSprite) return a.mountSprite;
            }
            return 'mount_energy_core';
        }
        if (typeof abilityConfigManager !== 'undefined') {
            const a = abilityConfigManager.getAbility
                ? abilityConfigManager.getAbility(module.id)
                : (abilityConfigManager.getConfig && abilityConfigManager.getConfig(module.id));
            if (a && a.mountSprite) return a.mountSprite;
        }
        if (module.kind === 'defense') return 'mount_' + String(module.id || 'defense');
        return 'mount_' + String(module.id || 'ability');
    },

    getModuleShipSprite(module) {
        const key = this.resolveModuleShipSprite(module);
        if (!key || typeof ModuleSprites === 'undefined' || !ModuleSprites) return null;
        if (ModuleSprites[key]) return ModuleSprites[key];
        const role = module.role || this.getModuleVisualRole(module.kind, module.id);
        const fallback = role === 'hardpoint' || module.kind === 'weapon' ? 'mount_hardpoint'
            : (role === 'plating' ? 'mount_plating'
                : (module.kind === 'energy' || role === 'core' ? 'mount_energy_core'
                    : (role === 'thruster' ? 'mount_thruster'
                        : (role === 'pod' ? 'mount_pod' : 'mount_ability'))));
        return ModuleSprites[fallback] || ModuleSprites.mount_ability || null;
    },

    /** Connection styles by element: { wing, spineFront, spineBack } → loadout fields. */
    applyLinkStyles(loadout, styles) {
        const st = styles || {};
        if (st.wing) loadout.wingConnectionStyle = st.wing;
        if (st.wingLinkWidth) loadout.wingLinkWidth = st.wingLinkWidth;
        if (st.wingLinkAt != null) loadout.wingLinkAt = st.wingLinkAt;
        ['spineFront', 'spineBack'].filter((id) => st[id]).forEach((id) => {
            const joint = Object.assign({}, window.resolveSpineJoint(loadout, id), { style: st[id] });
            loadout.spineJoints = Object.assign({}, loadout.spineJoints, { [id]: joint });
        });
        ['spineFront', 'spineBack'].filter((id) => st[id + 'Width']).forEach((id) => {
            loadout.spineJointScale = Object.assign({}, loadout.spineJointScale, { [id]: st[id + 'Width'] });
        });
    },

    applyLayoutToModel(model, shipId) {
        if (!model) return model;
        const id = shipId || model.id;
        const coreSize = this.getCoreSize(model.modelClass, model);
        // A faction preview (profile creation) shows that faction's fresh ship.
        // The anatomy editor lays out its not yet saved values (editLoadout).
        const loadout = model.factionPreview && model.faction
            ? Object.assign(this.defaultLoadoutFromShip(id, model.faction), { faction: model.faction })
            : (model.editLoadout ? Object.assign({}, model.editLoadout) : this.getLoadout(id));
        if (model.factionPreview && model.previewDisabledAreas) loadout.disabledAreas = Object.assign({ front: false, back: false, wing: false }, model.previewDisabledAreas);
        if (model.factionPreview && model.previewSingleGun) {
            const gun = (loadout.weaponSlots || []).find(Boolean) || (loadout.weapons && loadout.weapons[0]) || 'laser';
            // The kit's second weapon sits in the first wing slot.
            loadout.weaponSlots = model.previewWeapon2 ? [gun, model.previewWeapon2] : [gun];
            loadout.weapons = loadout.weaponSlots.slice();
            loadout.defenses = (loadout.defenses || []).slice(0, 1);
            loadout.abilities = (loadout.abilities || []).slice(0, 1);
            loadout.energy = (loadout.energy || []).slice(0, 1);
        }
        if (model.factionPreview && model.previewCoreGun) {
            loadout.weaponMounts = Object.assign({}, loadout.weaponMounts, { 0: { area: 'center', split: model.previewCoreGun === 'split', off: 0.2, ny: 0.5, fixed: true } });
            const ws = (loadout.weaponSlots || []).slice();
            ws[0] = ws[0] || (loadout.weapons && loadout.weapons[0]) || 'laser';
            loadout.weaponSlots = ws;
        }
        // Wizard PARTS step: the picked parts and moved areas, before any profile exists.
        if (model.factionPreview && model.previewParts) {
            const pp = model.previewParts;
            loadout.weaponSlots = (pp.weapons || []).slice();
            loadout.weapons = loadout.weaponSlots.filter(Boolean);
            ['defenses', 'abilities', 'energy'].forEach((k) => { loadout[k] = (pp[k] || []).filter(Boolean); });
        }
        if (model.factionPreview && model.previewWeaponMounts) loadout.weaponMounts = Object.assign({}, loadout.weaponMounts, model.previewWeaponMounts);
        if (model.factionPreview && model.previewStyles) this.applyLinkStyles(loadout, model.previewStyles);
        if (model.factionPreview && model.previewWeaponSizes) loadout.previewWeaponSizes = model.previewWeaponSizes;
        if (model.factionPreview && model.previewWingSpread != null) loadout.wingOffsetX = model.previewWingSpread;
        if (model.factionPreview && model.previewWingRotation != null) loadout.wingRotation = model.previewWingRotation;
        if (model.factionPreview && model.previewSegmentOffset) loadout.segmentOffset = model.previewSegmentOffset;
        if (model.factionPreview && model.previewSegmentScale) loadout.segmentScale = model.previewSegmentScale;
        if (model.factionPreview && model.previewModuleOffsets) loadout.moduleOffsets = model.previewModuleOffsets;
        if (model.segmentUv) loadout.segmentUv = model.segmentUv;
        const caps = this.getSlotCaps(id, model.modelClass);
        // DevMode combat cheat: fill every mount slot with one weapon id
        // (runtime only — loadout came from getLoadout's clamp copy).
        const devFillOn = typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
        if (model._devWeaponFillId && devFillOn) {
            const wid = String(model._devWeaponFillId);
            const n = Math.max(1, this.weaponMountSlots(caps.weapons));
            const filled = [];
            for (let i = 0; i < n; i++) filled.push(wid);
            loadout.weaponSlots = filled;
            loadout.weapons = filled.slice();
        } else if (model._devWeaponFillId && !devFillOn) {
            delete model._devWeaponFillId;
        }
        // Same wing rows as the hangar markers (see buildHangarSlots).
        const layout = this.buildLayout(coreSize.width, coreSize.height, Object.assign(
            this.withWeaponSlotScales ? this.withWeaponSlotScales(id, loadout) : Object.assign({}, loadout),
            { wingSlotRows: model.factionPreview && model.previewWingRows != null ? model.previewWingRows : Math.max(0, this.weaponMountSlots(caps.weapons) - 1) }));
        const hullBonus = this.getFrameHullBonus(id);

        model.coreWidth = coreSize.width;
        model.coreHeight = coreSize.height;
        model.nativeWidth = coreSize.width;
        model.nativeHeight = coreSize.height;
        model.modular = true;
        model.layout = layout;
        model.width = layout.width;
        model.height = layout.height;
        model.loadout = layout.loadout;
        model.moduleCount = layout.moduleCount;
        model.appearance = layout.appearance || null;
        model.slotCaps = caps;
        model.frameLevel = this.getFrameLevel(id);
        model.fireMode = (layout.loadout.abilities || []).indexOf('charge_shot') !== -1
            ? 'charge'
            : 'auto';
        layout.loadout.fireMode = model.fireMode;

        if (hullBonus.maxHealth) {
            model.maxHealth = (Number(model.maxHealth) || 0) + hullBonus.maxHealth;
        }
        if (hullBonus.armor) {
            model.armor = (Number(model.armor) || 0) + hullBonus.armor;
        }
        // Speed / damage / fire rate / armor from equipped abilities (ability-stats.js).
        // The faction armor plates sit in a defense slot and carry stat effects too.
        const statDefs = (layout.loadout.defenses || []).filter((d) => window.vfFactionParts && window.vfFactionParts.defenses.indexOf(d) !== -1);
        if (this.applyAbilityStatsToModel) this.applyAbilityStatsToModel(model, layout.loadout.abilities.concat(statDefs));

        // Stat points of the pilot's profile: one point = +8% speed, +10% hull, +2 armor, +10% damage.
        const active = !model.factionPreview && typeof profileManager !== 'undefined' && profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        const points = model.factionPreview ? model.previewProfileStats : (active && active.profileStats);
        if (points) {
            if (points.speed) model.speed = Math.round((Number(model.speed) || 4) * (1 + 0.08 * points.speed) * 100) / 100;
            if (points.hull) model.maxHealth = Math.round((Number(model.maxHealth) || 0) * (1 + 0.1 * points.hull));
            if (points.armor) model.armor = (Number(model.armor) || 0) + 2 * points.armor;
            if (points.damage) model.abilityDamageMul = (Number(model.abilityDamageMul) || 1) * (1 + 0.1 * points.damage);
        }

        model.availableWeapons = layout.loadout.weapons.length
            ? layout.loadout.weapons.slice()
            : ['laser'];
        model.defaultWeapon = layout.loadout.weapons[0] || model.defaultWeapon || 'laser';
        model.abilities = layout.loadout.abilities.concat(layout.loadout.defenses);
        model.specialAbilities = model.abilities.map((a) =>
            String(a).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        );
        model.weapons = model.availableWeapons.map((w) =>
            String(w).replace(/\b\w/g, (c) => c.toUpperCase())
        );

        // Shield/armor mechanisms aren't only equipped as abilities or defenses — a shield
        // generator can sit in the energy slot too, so computeDefenseStats needs that list as
        // well or an energy-slot shield generator contributes no shieldMax at all.
        const defStats = this.computeDefenseStats(model.abilities.concat(layout.loadout.energy || []), id);
        model.shieldMax = defStats.shieldMax;
        model.shieldRegen = defStats.shieldRegen;
        model.damageReduction = defStats.damageReduction;
        model.reflectChance = defStats.reflectChance;
        model.defenseMechanisms = defStats.mechs.slice();

        const chargeStats = this.computeChargeStats(model.abilities);
        model.chargeStats = chargeStats;

        const energyStats = this.computeEnergyStats(layout.loadout, id);
        model.maxEnergy = energyStats.maxEnergy;
        model.energyRegen = energyStats.regen;
        model.energyIdleDraw = energyStats.idleDraw;
        model.energyDrainMul = energyStats.drainMul;
        model.hasEnergyCore = energyStats.hasCore;
        model.energyStats = energyStats;
        model.shotEnergyCost = energyStats.shotCost;
        model.chargeEnergyPerSec = energyStats.chargePerSec;
        model.shieldAbsorbEnergyPerDmg = energyStats.shieldAbsorbPerDmg;
        model.boostEnergyPerSec = energyStats.boostPerSec;
        model.boostSpeedMul = energyStats.boostSpeedMul;

        this.applyShipStatUpgrades(model, id);
        return model;
    },

    /** Bought base-stat upgrades of this ship (SHIPS tab). */
    applyShipStatUpgrades(model, shipId) {
        if (model.factionPreview || typeof profileManager === 'undefined' || !profileManager.getShipStatLevels) return;
        const st = profileManager.getStationStats ? profileManager.getStationStats() : {};
        if (st.shipHull) model.maxHealth = (Number(model.maxHealth) || 0) + st.shipHull;
        if (st.shipArmor) model.armor = (Number(model.armor) || 0) + st.shipArmor;
        if (st.shipEnergy) model.maxEnergy = (Number(model.maxEnergy) || 0) + st.shipEnergy;
        if (st.shipThrust) model.speed = Math.round((Number(model.speed) || 4) * (1 + st.shipThrust) * 100) / 100;
        if (st.shipDamage) model.abilityDamageMul = (Number(model.abilityDamageMul) || 1) * (1 + st.shipDamage);
        const lv = profileManager.getShipStatLevels(shipId);
        profileManager.shipStatUpgradeDefs().forEach((d) => {
            const n = lv[d.id] || 0;
            if (!n) return;
            if (d.id === 'hull') model.maxHealth = (Number(model.maxHealth) || 0) + d.per * n;
            else if (d.id === 'armor') model.armor = (Number(model.armor) || 0) + d.per * n;
            else if (d.id === 'energy') model.maxEnergy = (Number(model.maxEnergy) || 0) + d.per * n;
            else if (d.id === 'thrust') model.speed = Math.round((Number(model.speed) || 4) * (1 + d.per * n) * 100) / 100;
            else model.abilityDamageMul = (Number(model.abilityDamageMul) || 1) * (1 + d.per * n);
        });
    },

    /**
     * Shield / armor / reflect values from equipped defense modules.
     * Shared by hangar preview and in-game player.
     */
    computeDefenseStats(ids, shipId) {
        const list = Array.isArray(ids) ? ids : [];
        let shieldMax = 0;
        let shieldRegen = 0;
        let damageReduction = 0;
        let reflectChance = 0;
        const mechs = [];
        list.forEach((raw) => {
            const s = String(raw || '');
            if (!s) return;
            mechs.push(s);
            const props = typeof shieldPropsFor === 'function' ? shieldPropsFor(s) : null;
            if (props) {
                shieldMax += props.cap;
                shieldRegen += props.regen;
            } else if (s.indexOf('shield') !== -1) {
                const own = { mirror_shield: 14, absorber_shield: 20, prism_shield: 16 }[s];
                shieldMax += own || (s.indexOf('adaptive') !== -1 ? 18
                    : (s.indexOf('generator') !== -1 ? 22 : 12));
                // Every shield self-recharges; dedicated regen / capacitor banks charge faster.
                // shieldRegen is points per second against shieldMax (playerManager update loop).
                shieldRegen += 1.5;
                if (s.indexOf('regen') !== -1) shieldRegen += 3.5;
                if (s.indexOf('capacitor') !== -1) shieldRegen += 1;
            }
            if (s.indexOf('massive_armor') !== -1) {
                damageReduction = Math.max(damageReduction, 15);
            } else if (s.indexOf('heavy_armor') !== -1) {
                damageReduction = Math.max(damageReduction, 10);
            }
        });
        if (mechs.indexOf('energy_shield') !== -1 || mechs.indexOf('adaptive_shield') !== -1) {
            reflectChance = Math.max(reflectChance, 20);
        }
        if (typeof profileManager !== 'undefined' && profileManager.getModuleUpgradeBonuses) {
            const b = profileManager.getShipModuleBonuses(shipId, { defenses: list.filter((id) => id && this.isDefenseId(id)) });
            shieldMax = Math.round(shieldMax * (b.defenseCapacityMul || 1));
            shieldRegen *= (b.defenseRegenMul || 1);
            damageReduction = Math.min(80, damageReduction + Math.round((b.defenseHarden || 0) * 100));
        }
        return { shieldMax, shieldRegen, damageReduction, reflectChance, mechs };
    },

    /**
     * Idle draw for a single module id/kind.
     */
    getModuleIdleDraw(kind, id) {
        const s = String(id || '').toLowerCase();
        if (kind === 'weapon') {
            return this.heavyWeaponIds[s] ? 1.2 : 0.8;
        }
        if (kind === 'defense') {
            if (s.indexOf('shield') !== -1) return 1.6;
            return 0.4;
        }
        if (kind === 'ability') {
            if (s === 'charge_drive') return 0.4;
            return 0.6;
        }
        if (kind === 'energy') return 0;
        return 0;
    },

    getWeaponShotCost(weaponId) {
        const s = String(weaponId || 'laser').toLowerCase();
        if (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeapon) {
            const weapon = weaponConfigManager.getWeapon(s);
            if (weapon && weapon.energyCost != null) {
                return Math.max(0, Number(weapon.energyCost) || 0);
            }
        }
        return this.heavyWeaponIds[s] ? 6 : 4;
    },

    /**
     * Energy pool + drain multipliers from loadout + upgrades.
     */
    computeEnergyStats(loadout, shipId) {
        const L = this.normalizeLoadout(loadout);
        const hasCore = (L.energy || []).some((id) => this.isEnergyId(id));
        let drainMul = 1;
        let capBonus = 0;
        let regenBonus = 0;
        if (typeof profileManager !== 'undefined' && profileManager.getModuleUpgradeBonuses) {
            const b = profileManager.getShipModuleBonuses(shipId, { energy: L.energy || [] });
            drainMul = Math.max(0.4, Number(b.energyDrainMul) || 1);
            capBonus = Math.max(0, Number(b.energyCapacityBonus) || 0);
            regenBonus = Math.max(0, Number(b.energyRegenBonus) || 0);
            // Per-item EQUIPMENT tracks of the installed energy cores. Track keys are kept for old
            // saves: cooldown = EFFICIENCY (less drain), potency = CAPACITY, duration = RECHARGE.
            if (profileManager.getItemUpgradeBonuses) {
                (L.energy || []).forEach((id) => {
                    if (!id || !this.isEnergyId(id)) return;
                    const ib = profileManager.getItemUpgradeBonuses('energy', id);
                    drainMul = Math.max(0.4, drainMul * (Number(ib.cooldownMul) || 1));
                    capBonus += Math.round(((Number(ib.potencyMul) || 1) - 1) * 350);
                    regenBonus += Math.round(((Number(ib.durationMul) || 1) - 1) * 45);
                });
            }
        }

        if (!hasCore) {
            return {
                hasCore: false,
                maxEnergy: 0,
                regen: 0,
                idleDraw: 0,
                drainMul: drainMul,
                shotCost: 0,
                chargePerSec: 0,
                shieldAbsorbPerDmg: 0,
                boostPerSec: 0,
                boostSpeedMul: 1
            };
        }

        // The installed core defines the pool, recharge and efficiency (see energyStats on the ability config).
        let coreCap = 100, coreRegen = 20, coreEff = 1;
        try {
            // The first core sets pool and efficiency; every further core adds its recharge.
            const cores = (L.energy || []).filter((id) => id && this.isEnergyId(id));
            const statsOf = (id) => {
                const cc = typeof abilityConfigManager !== 'undefined' ? abilityConfigManager.getAbility(String(id).replace(/#\d+$/, '')) : null;
                return cc && cc.energyStats;
            };
            const first = statsOf(cores[0]);
            if (first) { coreCap = first.capacity; coreRegen = first.regen; coreEff = first.efficiency; }
            cores.slice(1).forEach((id) => { const s = statsOf(id); coreRegen += s ? s.regen : 20; });
        } catch (e) { /* defaults */ }
        drainMul = Math.max(0.4, drainMul * coreEff);
        const budget = this.computePowerBudget(L);
        const primaryWeapon = (L.weapons && L.weapons[0]) || 'laser';
        const hasDrive = (L.abilities || []).indexOf('charge_drive') !== -1;
        const hasDampen = (L.abilities || []).indexOf('drive_charge_dampen') !== -1;
        let boostPerSec = hasDrive ? 44 : 0;
        if (hasDrive && hasDampen) boostPerSec *= 0.7;

        return {
            hasCore: true,
            maxEnergy: coreCap + capBonus,
            regen: coreRegen + regenBonus,
            idleDraw: budget.idleDraw,
            drainMul: drainMul,
            // A volley fires every mounted gun, so it costs all of them: nose
            // gun full price, each wing gun 75% (they're the split, weaker shots).
            shotCost: (() => {
                const mounts = this.weaponMounts(L);
                if (!mounts.length) return this.getWeaponShotCost(primaryWeapon) * drainMul;
                const sum = mounts.reduce((acc, m) =>
                    acc + this.getWeaponShotCost(m.id) * (m.mount === 'wing' ? 0.75 : 1), 0);
                return Math.round(sum * drainMul * 1.5 * 100) / 100;
            })(),
            chargePerSec: 24 * drainMul,
            shieldAbsorbPerDmg: 0.5 * drainMul,
            boostPerSec: boostPerSec * drainMul,
            boostSpeedMul: hasDrive ? 1.55 : 1
        };
    },
});
