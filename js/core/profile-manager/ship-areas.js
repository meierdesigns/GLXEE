"use strict";

// ProfileManager: per-ship hull area levels (see ship-loadout/ship-areas.js).
// Stored as profile.shipUpgrades[shipId].areaLevels = { front, center, back, wing }.
extendClass(ProfileManager, {
    getShipAreaLevels(shipId, profile) {
        const p = profile || this.getActiveProfile();
        const out = { front: 0, center: 0, back: 0, wing: 0 };
        if (!p) return out;
        this.ensureEconomyDefaults(p);
        const id = String(shipId || '');
        const entry = p.shipUpgrades && p.shipUpgrades[id];
        if (!entry) return out;
        if (!entry.areaLevels) {
            entry.areaLevels = this.migrateFrameLevelToAreas(entry.frameLevel);
        }
        const max = this.maxShipAreaLevel();
        Object.keys(out).forEach((k) => {
            out[k] = Math.max(0, Math.min(max, Math.round(Number(entry.areaLevels[k]) || 0)));
        });
        return out;
    },

    maxShipAreaLevel() {
        return (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.getMaxAreaLevel)
            ? shipLoadoutManager.getMaxAreaLevel() : 2;
    },

    /**
     * Old frame levels added one slot per level (weapons → defenses →
     * abilities). Hand the same number of levels out to the matching areas
     * so an upgraded ship keeps roughly the slots it had.
     */
    migrateFrameLevelToAreas(frameLevel) {
        const levels = { front: 0, center: 0, back: 0, wing: 0 };
        const order = ['wing', 'center', 'back', 'front'];
        const max = this.maxShipAreaLevel();
        let left = Math.max(0, Math.round(Number(frameLevel) || 0));
        let i = 0;
        while (left > 0 && order.some((a) => levels[a] < max)) {
            const a = order[i % order.length];
            if (levels[a] < max) {
                levels[a] += 1;
                left -= 1;
            }
            i += 1;
        }
        return levels;
    },

    canPurchaseShipAreaUpgrade(shipId, areaId, profile) {
        const p = profile || this.getActiveProfile();
        if (!p || typeof economyConfig === 'undefined') {
            return { ok: false, reason: 'NO PROFILE' };
        }
        this.ensureEconomyDefaults(p);
        const id = String(shipId || '');
        if (!this.ownsShip(id, p)) return { ok: false, reason: 'NOT OWNED' };
        const level = this.getShipAreaLevels(id, p)[areaId];
        if (level == null) return { ok: false, reason: 'INVALID' };
        if (level >= this.maxShipAreaLevel()) return { ok: false, reason: 'MAX LEVEL' };
        const cost = economyConfig.getShipAreaUpgradeCost(areaId, level + 1);
        if (!cost) return { ok: false, reason: 'INVALID' };
        if (!economyConfig.canAfford(p.resources, cost)) {
            return { ok: false, reason: 'RESOURCES', cost: cost, nextLevel: level + 1 };
        }
        return { ok: true, cost: cost, nextLevel: level + 1 };
    },

    purchaseShipAreaUpgrade(shipId, areaId) {
        const profile = this.getActiveProfile();
        if (!profile || typeof economyConfig === 'undefined') {
            return { ok: false, reason: 'NO PROFILE' };
        }
        const id = String(shipId || '');
        const check = this.canPurchaseShipAreaUpgrade(id, areaId, profile);
        if (!check.ok) return check;
        if (!this.spendResources(check.cost)) {
            return { ok: false, reason: 'RESOURCES' };
        }
        if (!profile.shipUpgrades[id]) profile.shipUpgrades[id] = { frameLevel: 0 };
        const entry = profile.shipUpgrades[id];
        if (!entry.areaLevels) entry.areaLevels = this.migrateFrameLevelToAreas(entry.frameLevel);
        entry.areaLevels[areaId] = check.nextLevel;
        // Keep the legacy field in step for anything still reading it.
        entry.frameLevel = Object.values(entry.areaLevels).reduce((s, v) => s + (Number(v) || 0), 0);
        this.save();
        return { ok: true, level: check.nextLevel, area: areaId };
    },
});

// Base-stat upgrades per ship: profile.shipUpgrades[shipId].statLevels = { hull: 2, ... }
const SHIP_STAT_UPGRADES = [
    { id: 'hull', label: 'HULL', stat: 'health', per: 5, unit: '', text: '+5 HP' },
    { id: 'armor', label: 'ARMOR', stat: 'armor', per: 1, unit: '', text: '+1 ARMOR' },
    { id: 'damage', label: 'DAMAGE', stat: 'damage', per: 0.03, unit: '', text: '+3% WEAPON DAMAGE' },
    { id: 'thrust', label: 'THRUST', stat: 'speed', per: 0.02, unit: '', text: '+2% THRUST' },
    { id: 'energy', label: 'ENERGY', stat: 'energy', per: 8, unit: '', text: '+8 ENERGY' }
];

extendClass(ProfileManager, {
    shipStatUpgradeDefs() { return SHIP_STAT_UPGRADES; },
    /** Upgrade steps of a stat: the ship type defines them (own types inherit their base type's). */
    maxShipStatLevel(shipId, statId) {
        if (typeof shipConfigManager === 'undefined') return 0;
        const cfg = shipConfigManager.getConfig(shipId);
        const defaults = shipConfigManager.createDefaults();
        const own = cfg.statCaps || (defaults[shipId] || defaults[cfg.baseId] || {}).statCaps
            // Unknown type: the first built-in ship of the same class.
            || (Object.values(defaults).find((d) => d.modelClass === cfg.modelClass) || defaults.player).statCaps;
        return Number(own[statId]) || 0;
    },

    getShipStatLevels(shipId, profile) {
        const p = profile || this.getActiveProfile();
        const e = p && p.shipUpgrades && p.shipUpgrades[String(shipId || '')];
        const out = Object.assign({}, e && e.statLevels);
        // Older saves counted in other step sizes: five big steps, then twenty tiny ones.
        if (e && e.statSteps !== 3) {
            Object.keys(out).forEach((k) => {
                out[k] = Math.min(this.maxShipStatLevel(shipId, k), e.fineStats ? Math.ceil(out[k] / 2) : out[k] * 2);
            });
        }
        return out;
    },

    getShipStatUpgradeCost(level) {
        const cost = { scrap: 30 + 15 * level, ore: 12 + 6 * level };
        if (level > 4) cost.crystal = 8 * (level - 4);
        return cost;
    },

    canPurchaseShipStatUpgrade(shipId, statId, profile) {
        const p = profile || this.getActiveProfile();
        if (!p || typeof economyConfig === 'undefined') return { ok: false, reason: 'NO PROFILE' };
        this.ensureEconomyDefaults(p);
        if (!this.ownsShip(String(shipId), p)) return { ok: false, reason: 'NOT OWNED' };
        if (!SHIP_STAT_UPGRADES.some((d) => d.id === statId)) return { ok: false, reason: 'INVALID' };
        const level = this.getShipStatLevels(shipId, p)[statId] || 0;
        if (level >= this.maxShipStatLevel(shipId, statId)) return { ok: false, reason: 'MAX LEVEL' };
        const cost = this.getShipStatUpgradeCost(level + 1);
        const ok = economyConfig.canAfford(p.resources, cost);
        return { ok: ok, reason: ok ? '' : 'RESOURCES', cost: cost, nextLevel: level + 1 };
    },

    purchaseShipStatUpgrade(shipId, statId) {
        const profile = this.getActiveProfile();
        const id = String(shipId || '');
        const check = this.canPurchaseShipStatUpgrade(id, statId, profile);
        if (!check.ok) return check;
        if (!this.spendResources(check.cost)) return { ok: false, reason: 'RESOURCES' };
        if (!profile.shipUpgrades[id]) profile.shipUpgrades[id] = { frameLevel: 0 };
        const entry = profile.shipUpgrades[id];
        entry.statLevels = Object.assign(this.getShipStatLevels(id, profile), { [statId]: check.nextLevel });
        entry.statSteps = 3;
        this.save();
        return { ok: true, level: check.nextLevel };
    }
});

// The frame level shown across the UI is now the sum of the area levels.
(function wrapFrameLevel() {
    const proto = ProfileManager.prototype;
    proto.getShipFrameLevel = function (shipId, profile) {
        const lv = this.getShipAreaLevels(shipId, profile);
        return Object.values(lv).reduce((s, v) => s + v, 0);
    };
})();
