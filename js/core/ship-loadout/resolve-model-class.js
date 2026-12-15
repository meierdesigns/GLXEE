"use strict";

// ShipLoadoutManager methods, split from ship-loadout.js.
extendClass(ShipLoadoutManager, {
    resolveModelClass(shipId) {
        if (typeof shipConfigManager !== 'undefined') {
            const cfg = shipConfigManager.getConfig(shipId);
            if (cfg && cfg.modelClass) return cfg.modelClass;
        }
        return 'starfighter';
    },

    defaultLoadoutFromShip(shipId, factionId) {
        const cfg = (typeof shipConfigManager !== 'undefined')
            ? shipConfigManager.getConfig(shipId)
            : null;
        const shipWeapons = (cfg && cfg.availableWeapons) ? cfg.availableWeapons.slice() : ['laser'];
        // Each faction flies its own standard weapon; the hull's list follows.
        const faction = factionId || (typeof factionShipStyles !== 'undefined' && factionShipStyles.resolveActiveFaction
            ? factionShipStyles.resolveActiveFaction() : null);
        const factionWeapons = faction && typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionDefaultWeapons
            ? factionShipStyles.getFactionDefaultWeapons(faction) : [];
        // A starter part must fit the hull's slots (the faction's standard gun
        // can be bigger than a fresh S mount); fall back to the basic laser.
        // A fresh hull's nose gun is a single M mount (see slot-sizes.js).
        const slotLv = 1;
        const fits = (w) => !this.getPartSizeLevel || this.getPartSizeLevel('weapon', w) <= slotLv;
        let weapons = factionWeapons.concat(shipWeapons.filter((w) => factionWeapons.indexOf(w) === -1)).filter(fits);
        if (!weapons.length) weapons = ['laser'];
        const allAbilities = (cfg && cfg.abilities) ? cfg.abilities.slice() : [];
        const defenses = [];
        const abilities = [];
        const energy = Array.isArray(cfg && cfg.energy) ? cfg.energy.slice() : [];
        allAbilities.forEach((id) => {
            if (this.isEnergyId(id)) energy.push(id);
            else if (this.isDefenseId(id)) defenses.push(id);
            else abilities.push(id);
        });
        if (!energy.length) energy.push('energy_core');
        const modelClass = (cfg && cfg.modelClass) || 'starfighter';
        // Hull profile anatomy first (scrap = no wings, interceptor = no aft,
        // heavy = no nose). Faction stock layout may override afterwards.
        const roleOff = this.getShipRoleDisabledAreas
            ? this.getShipRoleDisabledAreas(shipId)
            : { front: false, back: false, wing: false };
        const base = {
            weapons: weapons,
            defenses: defenses,
            abilities: abilities,
            energy: energy,
            fireMode: 'auto',
            disabledAreas: roleOff
        };
        const coreGun = this.getShipRoleCoreGun ? this.getShipRoleCoreGun(shipId) : null;
        if (coreGun) {
            base.weaponMounts = { 0: { area: 'center', split: coreGun === 'split', off: 0.2, ny: 0.5, fixed: true } };
        }
        if (this.applyFactionLayoutDefaults) this.applyFactionLayoutDefaults(base, faction);
        // A faction anatomy with the nose switched off would drop the
        // starter weapon (slot 0 = nose): move it onto the wings instead,
        // unless this hull already mounts the gun in the core.
        const off = base.disabledAreas || {};
        const gun = weapons[0] || 'laser';
        if (off.front && !off.wing && !coreGun) base.weaponSlots = [null, gun];
        let L = this.clampLoadoutToCaps(base, shipId, modelClass);
        // A new ship always keeps one usable, filled weapon slot.
        const usable = (L.weaponSlots || []).some((id, i) => {
            if (!id) return false;
            if (coreGun && i === 0) return true;
            return !(i === 0 ? off.front : off.wing);
        });
        if (!usable) {
            base.disabledAreas = Object.assign({}, off, { front: false });
            base.weaponSlots = [gun];
            L = this.clampLoadoutToCaps(base, shipId, modelClass);
        }
        return L;
    },

    setFireMode(shipId, fireMode) {
        const L = this.getLoadout(shipId);
        const wantCharge = this.normalizeFireMode(fireMode) === 'charge';
        const has = L.abilities.indexOf('charge_shot') !== -1;
        if (wantCharge && !has) {
            const owns = this.ownsChargePart('ability', 'charge_shot');
            if (!owns) return L;
            const check = this.canInstallModule(shipId, 'ability', 'charge_shot');
            if (!check.ok && !check.removing) return L;
            L.abilities.push('charge_shot');
        } else if (!wantCharge && has) {
            L.abilities.splice(L.abilities.indexOf('charge_shot'), 1);
        }
        L.fireMode = L.abilities.indexOf('charge_shot') !== -1 ? 'charge' : 'auto';
        return this.setLoadout(shipId, L);
    },

    ownsChargePart(kind, partId) {
        if (typeof profileManager === 'undefined' || !profileManager.hasActiveProfile()) return false;
        return profileManager.getPartCount(kind, partId) > 0
            || (kind === 'ability' && (profileManager.getDiscovered('abilities') || []).indexOf(partId) !== -1);
    },

    getFireMode(shipId) {
        const L = this.getLoadout(shipId);
        return (L.abilities || []).indexOf('charge_shot') !== -1 ? 'charge' : 'auto';
    },

    getLoadout(shipId) {
        const id = String(shipId || '');
        if (!id) return this.emptyLoadout();
        const modelClass = this.resolveModelClass(id);
        if (typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()) {
            const profile = profileManager.getActiveProfile();
            profileManager.ensureEconomyDefaults(profile);
            if (!profile.shipLoadouts || typeof profile.shipLoadouts !== 'object') {
                profile.shipLoadouts = {};
            }
            if (!profile.shipLoadouts[id]) {
                profile.shipLoadouts[id] = this.defaultLoadoutFromShip(id);
                profileManager.save();
            }
            // Parts that never fitted (older default loadouts) are unequipped.
            const saved = profile.shipLoadouts[id];
            if (saved && Array.isArray(saved.weaponSlots) && this.getPartSizeLevel) {
                // No getSlotSizeLevel here: isSplitSlot calls getLoadout and would recurse.
                const slotLv = (i) => (i === 0 ? 1 : 0) + (this.getSlotUpgradeLevel ? this.getSlotUpgradeLevel(id, 'weapon', i) : 0);
                let changed = false;
                saved.weaponSlots = saved.weaponSlots.map((w, i) => {
                    if (w && this.getPartSizeLevel('weapon', w) >= 2
                        && slotLv(i) < 2) { changed = true; return null; }
                    return w;
                });
                if (changed) {
                    saved.weapons = saved.weaponSlots.filter(Boolean);
                    profileManager.save();
                }
            }
            // An emptied energy slot stays empty — the player chose that.
            return this.clampLoadoutToCaps(profile.shipLoadouts[id], id, modelClass);
        }
        return this.defaultLoadoutFromShip(id);
    },

    setLoadout(shipId, loadout) {
        const id = String(shipId || '');
        const modelClass = this.resolveModelClass(id);
        const clamped = this.clampLoadoutToCaps(loadout, id, modelClass);
        if (!id || typeof profileManager === 'undefined' || !profileManager.hasActiveProfile()) {
            return clamped;
        }
        const profile = profileManager.getActiveProfile();
        profileManager.ensureEconomyDefaults(profile);
        if (!profile.shipLoadouts || typeof profile.shipLoadouts !== 'object') {
            profile.shipLoadouts = {};
        }
        profile.shipLoadouts[id] = clamped;
        profileManager.save();
        return profile.shipLoadouts[id];
    },

    moduleCount(loadout) {
        const L = this.normalizeLoadout(loadout);
        return L.weapons.length + L.defenses.length + L.abilities.length + L.energy.length;
    },

    /**
     * Scaled component footprint in layout units. displayScale/lengthScale from
     * spriteMeta expand the base slot; one source pixel maps to multiple cells.
     */
    resolveComponentDim(id, kind, base, evenSizeFn) {
        const evenSize = evenSizeFn || ((n) => {
            let v = Math.max(2, Math.round(Number(n) || 0));
            if (v % 2) v -= 1;
            return Math.max(2, v);
        });
        const slot = Math.max(2, Number(base) || this.moduleSize);
        let w = slot;
        let h = slot;
        if (typeof spriteMeta !== 'undefined' && spriteMeta.getDisplayScale) {
            const mountKey = this.resolveModuleShipSprite
                ? this.resolveModuleShipSprite({ kind: kind, id: id })
                : ('mount_' + id);
            const scale = spriteMeta.getDisplayScale(mountKey);
            const length = spriteMeta.getLengthScale
                ? spriteMeta.getLengthScale(mountKey)
                : 1;
            w = evenSize(slot * scale);
            h = evenSize(slot * scale * length);
        }
        return { w: Math.max(2, w), h: Math.max(2, h) };
    },

    /**
     * Dock anchor for a module on a segment: keep contact with the hull root
     * while the module frame grows outward/up/down.
     */
    dockModuleOnSegment(segment, dim, face) {
        if (!segment || !dim) {
            return { x: 0, y: 0 };
        }
        const w = dim.w;
        const h = dim.h;
        let x = segment.x + Math.floor((segment.width - w) / 2);
        let y = segment.y + Math.floor((segment.height - h) / 2);
        if (face === 'left') {
            x = segment.x + segment.width - w;
        } else if (face === 'right') {
            x = segment.x;
        } else if (face === 'up') {
            y = segment.y + Math.max(0, segment.height - h);
            x = segment.x + Math.floor((segment.width - w) / 2);
        } else if (face === 'down') {
            y = segment.y;
            x = segment.x + Math.floor((segment.width - w) / 2);
        } else if (face === 'center') {
            // Horizontal centerline only — keep the caller's vertical stack.
            x = segment.x + Math.floor((segment.width - w) / 2);
            y = null;
        }
        return { x: x, y: y };
    },

    /**
     * Place modules relative to segmented hull (front / center / back / wings).
     * Modules may attach, replace a zone, insert into the center stack, or expand.
     */
    buildLayout(coreWidth, coreHeight, loadout) {
        const ctx = this.createLayoutContext(coreWidth, coreHeight, loadout);
        // Mount (slot + gun) sizes come from the ship with every area at
        // scale 1, so scaling an area never resizes what is mounted on it.
        const L0 = loadout && loadout.segmentScale
            ? Object.assign({}, loadout, { segmentScale: {} }) : null;
        if (L0) {
            const base = this.createLayoutContext(coreWidth, coreHeight, L0);
            this.placeLayoutModules(base);
            ctx.fixedMountSizes = base.mountSizes;
        }
        this.placeLayoutModules(ctx);
        const { segments, wingPanels } = this.buildLayoutSegments(ctx);
        this.dockLayoutParts(ctx, segments);
        this.applyWeaponSlotScales(ctx.parts, loadout && loadout.weaponSlotScales);
        this.applyPreviewGunSizes(ctx.parts, loadout && loadout.previewWeaponSizes);
        this.applyLayoutModuleScales(ctx.parts, segments, ctx.L);
        this.centerAxisParts(ctx.parts, segments);
        return this.finalizeLayout(ctx, segments, wingPanels);
    },
});
