"use strict";

/**
 * Player profiles with per-galaxy planet/stage progress.
 * Persist: localStorage vf_profiles_v1
 */
class ProfileManager {
    constructor() {
        this.storageKey = 'vf_profiles_v1';
        this.activeProfileId = null;
        this.profiles = [];
        this.load();
    }

    createId() {
        return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    emptyProgress() {
        return { galaxies: {} };
    }

    ensureGalaxyProgress(profile, galaxyId) {
        if (!profile || !profile.progress) {
            return null;
        }
        const gid = String(galaxyId || '').toLowerCase();
        if (!gid) return null;

        if (!profile.progress.galaxies) {
            profile.progress.galaxies = {};
        }

        let gp = profile.progress.galaxies[gid];
        if (!gp) {
            let startId = null;
            if (typeof planetConfigManager !== 'undefined') {
                const map = planetConfigManager.getGalaxyMap(gid);
                startId = map && map.startPlanetId;
                if (!startId && map && map.nodes && map.nodes[0]) {
                    startId = map.nodes[0].planetId;
                }
                const g = planetConfigManager.getGalaxy(gid);
                if (!startId && g && g.planetIds && g.planetIds[0]) {
                    startId = g.planetIds[0];
                }
            }
            gp = {
                unlockedPlanetIds: startId ? [startId] : [],
                clearedPlanetIds: [],
                stages: {}
            };
            profile.progress.galaxies[gid] = gp;
        }
        if (!Array.isArray(gp.unlockedPlanetIds)) gp.unlockedPlanetIds = [];
        if (!Array.isArray(gp.clearedPlanetIds)) gp.clearedPlanetIds = [];
        if (!gp.stages || typeof gp.stages !== 'object') gp.stages = {};
        return gp;
    }

    getStarterShipId() {
        return (typeof economyConfig !== 'undefined' && economyConfig.starterShipId)
            ? economyConfig.starterShipId
            : 'player_scrap';
    }

    emptyCargo() {
        return { resources: {}, blueprints: {}, parts: {} };
    }

    ensureEconomyDefaults(profile) {
        if (!profile) return null;
        const starter = this.getStarterShipId();
        if (!Array.isArray(profile.ownedShipIds) || !profile.ownedShipIds.length) {
            profile.ownedShipIds = [starter];
        }
        if (!profile.activeShipId || profile.ownedShipIds.indexOf(profile.activeShipId) === -1) {
            profile.activeShipId = profile.ownedShipIds[0];
        }
        if (!Array.isArray(profile.unlockedShopIds)) {
            profile.unlockedShopIds = [];
        }
        if (!profile.blueprints || typeof profile.blueprints !== 'object') {
            profile.blueprints = {};
        }
        if (!profile.parts || typeof profile.parts !== 'object') {
            profile.parts = { weapons: {}, defenses: {}, abilities: {}, energy: {} };
        }
        if (!profile.parts.weapons || typeof profile.parts.weapons !== 'object') {
            profile.parts.weapons = {};
        }
        if (!profile.parts.defenses || typeof profile.parts.defenses !== 'object') {
            profile.parts.defenses = {};
        }
        if (!profile.parts.abilities || typeof profile.parts.abilities !== 'object') {
            profile.parts.abilities = {};
        }
        if (!profile.parts.energy || typeof profile.parts.energy !== 'object') {
            profile.parts.energy = {};
        }
        if ((profile.parts.energy.energy_core || 0) < 1) {
            profile.parts.energy.energy_core = 1;
        }
        if (!profile.shipStorage || typeof profile.shipStorage !== 'object') {
            profile.shipStorage = {};
        }
        if (!profile.resources || typeof profile.resources !== 'object') {
            profile.resources = {};
        }
        if (!Object.prototype.hasOwnProperty.call(profile, 'credits')
            || typeof profile.credits !== 'number'
            || !isFinite(profile.credits)) {
            profile.credits = (typeof economyConfig !== 'undefined' && economyConfig.starterCredits != null)
                ? economyConfig.starterCredits
                : 250;
        }
        profile.credits = Math.max(0, Math.round(profile.credits));
        if (!profile.cargo || typeof profile.cargo !== 'object') {
            profile.cargo = this.emptyCargo();
        }
        if (!profile.cargo.resources || typeof profile.cargo.resources !== 'object') {
            profile.cargo.resources = {};
        }
        if (!profile.cargo.blueprints || typeof profile.cargo.blueprints !== 'object') {
            profile.cargo.blueprints = {};
        }
        if (!profile.cargo.parts || typeof profile.cargo.parts !== 'object') {
            profile.cargo.parts = {};
        }
        // Blueprints are for parts now (`kind:partId`); drop old ship-id blueprints.
        [profile.blueprints, profile.cargo.blueprints, profile.cargo.parts].forEach((map) => {
            Object.keys(map).forEach((k) => {
                if (k.indexOf(':') === -1) delete map[k];
            });
        });
        if (!profile.shipLoadouts || typeof profile.shipLoadouts !== 'object') {
            profile.shipLoadouts = {};
        }
        (profile.ownedShipIds || []).forEach((shipId) => {
            // Re-entrancy guard: building a default loadout reads the hull areas, which come back here for the same profile.
            if (!profile.shipLoadouts[shipId] && !(profile._loadoutBusy && profile._loadoutBusy[shipId]) && typeof shipLoadoutManager !== 'undefined') {
                (profile._loadoutBusy || (profile._loadoutBusy = {}))[shipId] = true;
                try {
                // Pass the profile's own faction: a new profile isn't active yet
                // here, so the active-pilot fallback would give the wrong weapon.
                    profile.shipLoadouts[shipId] = shipLoadoutManager.defaultLoadoutFromShip(shipId, profile.faction);
                } finally { delete profile._loadoutBusy[shipId]; }
            }
        });
        if (profile._loadoutBusy && !Object.keys(profile._loadoutBusy).length) delete profile._loadoutBusy;
        if (!profile.homeStation || typeof profile.homeStation !== 'object') {
            profile.homeStation = { lastTeleportAt: 0 };
        }
        if (!profile.homeStation.upgrades || typeof profile.homeStation.upgrades !== 'object') {
            profile.homeStation.upgrades = {};
        }
        if (typeof economyConfig !== 'undefined' && Array.isArray(economyConfig.stationUpgradeOrder)) {
            economyConfig.stationUpgradeOrder.forEach((id) => {
                if (typeof profile.homeStation.upgrades[id] !== 'number') {
                    profile.homeStation.upgrades[id] = 0;
                }
            });
        }
        if (!profile.homeStation.currentGalaxyId) {
            profile.homeStation.currentGalaxyId = 'milky_way';
        }
        if (!Array.isArray(profile.homeStation.ownedPortalIds)) {
            profile.homeStation.ownedPortalIds = [];
        }
        if (!Array.isArray(profile.homeStation.portalInventory)) {
            profile.homeStation.portalInventory = [];
        }
        if (typeof profile.homeStation.exploreCount !== 'object' || !profile.homeStation.exploreCount) {
            profile.homeStation.exploreCount = {};
        }
        if (!profile.shipUpgrades || typeof profile.shipUpgrades !== 'object') {
            profile.shipUpgrades = {};
        }
        (profile.ownedShipIds || []).forEach((shipId) => {
            if (!profile.shipUpgrades[shipId] || typeof profile.shipUpgrades[shipId] !== 'object') {
                profile.shipUpgrades[shipId] = { frameLevel: 0 };
            }
            if (typeof profile.shipUpgrades[shipId].frameLevel !== 'number') {
                profile.shipUpgrades[shipId].frameLevel = 0;
            }
        });
        if (!profile.moduleUpgrades || typeof profile.moduleUpgrades !== 'object') {
            profile.moduleUpgrades = (typeof economyConfig !== 'undefined' && economyConfig.emptyModuleUpgrades)
                ? economyConfig.emptyModuleUpgrades()
                : { weapons: {}, defenses: {}, abilities: {} };
        }
        if (typeof economyConfig !== 'undefined' && economyConfig.moduleUpgradeDefs) {
            const empty = economyConfig.emptyModuleUpgrades();
            Object.keys(empty).forEach((cat) => {
                if (!profile.moduleUpgrades[cat] || typeof profile.moduleUpgrades[cat] !== 'object') {
                    profile.moduleUpgrades[cat] = {};
                }
                Object.keys(empty[cat]).forEach((track) => {
                    if (typeof profile.moduleUpgrades[cat][track] !== 'number') {
                        profile.moduleUpgrades[cat][track] = 0;
                    }
                });
            });
        }
        if (!profile.itemUpgrades || typeof profile.itemUpgrades !== 'object') {
            profile.itemUpgrades = { weapons: {}, defenses: {}, abilities: {}, energy: {} };
        }
        ['weapons', 'defenses', 'abilities', 'energy'].forEach((bucket) => {
            if (!profile.itemUpgrades[bucket] || typeof profile.itemUpgrades[bucket] !== 'object') {
                profile.itemUpgrades[bucket] = {};
            }
            const bag = profile.itemUpgrades[bucket];
            const trackDefs = (typeof economyConfig !== 'undefined' && economyConfig.itemUpgradeTrackDefs)
                ? economyConfig.itemUpgradeTrackDefs[bucket]
                : null;
            const mainTrack = trackDefs ? Object.keys(trackDefs)[0] : null;
            Object.keys(bag).forEach((itemId) => {
                const entry = bag[itemId];
                // Legacy save: a single flat level number → migrate onto the bucket's first track.
                if (typeof entry === 'number') {
                    bag[itemId] = {
                        tracks: mainTrack ? { [mainTrack]: entry } : {},
                        mode: 'single',
                        tune: 0.5,
                        tuneUnlocked: false
                    };
                    return;
                }
                if (!entry || typeof entry !== 'object') {
                    bag[itemId] = { tracks: {}, mode: 'single', tune: 0.5, tuneUnlocked: false };
                    return;
                }
                if (!entry.tracks || typeof entry.tracks !== 'object') entry.tracks = {};
                if (typeof entry.mode !== 'string') entry.mode = 'single';
                if (typeof entry.tune !== 'number' || !isFinite(entry.tune)) entry.tune = 0.5;
                if (typeof entry.tuneUnlocked !== 'boolean') entry.tuneUnlocked = false;
            });
        });
        if (!profile.progress) {
            profile.progress = this.emptyProgress();
        }
        this.ensureDiscoveryDefaults(profile);
        return profile;
    }

    emptyStationUpgrades() {
        const map = {};
        if (typeof economyConfig !== 'undefined' && Array.isArray(economyConfig.stationUpgradeOrder)) {
            economyConfig.stationUpgradeOrder.forEach((id) => { map[id] = 0; });
        }
        return map;
    }

    getStationUpgradeLevels(profile) {
        const p = profile || this.getActiveProfile();
        if (!p) return this.emptyStationUpgrades();
        this.ensureEconomyDefaults(p);
        return Object.assign({}, p.homeStation.upgrades);
    }

    getStationStats(profile) {
        const p = profile || this.getActiveProfile();
        const levels = this.getStationUpgradeLevels(p);
        if (typeof economyConfig !== 'undefined' && economyConfig.computeStationStats) {
            return economyConfig.computeStationStats(levels);
        }
        return {
            resourceCap: 80,
            cargoCap: 40,
            shipSlots: 2,
            storageSlots: 12,
            craftDiscount: 0,
            dropBonus: 0
        };
    }

    getStationUpgradeLevel(nodeId, profile) {
        const levels = this.getStationUpgradeLevels(profile);
        const node = typeof economyConfig !== 'undefined' && economyConfig.getStationUpgradeNode(nodeId);
        const free = node && (node.shipArea || node.shipClass) ? this.inherentShipSkill(node, profile || this.getActiveProfile()) : 0;
        return Math.max(free, Math.round(Number(levels[nodeId]) || 0));
    }

    /** Exclusive tree a node belongs to: 'diplo', 'doctrine' or null. */
    stationPathOf(nodeId) {
        let node = economyConfig.getStationUpgradeNode(nodeId);
        while (node) {
            if (node.faction) return 'doctrine';
            if (node.id === 'embassy') return 'diplo';
            node = node.requires ? economyConfig.getStationUpgradeNode(node.requires) : null;
        }
        return null;
    }

    /** Exclusive paths already bought into (old saves may hold both). */
    getStationPaths(profile) {
        const owned = (profile && profile.homeStation && profile.homeStation.upgrades) || {};
        return ['diplo', 'doctrine'].filter((path) =>
            Object.keys(owned).some((id) => owned[id] > 0 && this.stationPathOf(id) === path));
    }

    /** The path this node would commit the profile to, or null if nothing is decided by it. */
    stationPathToChoose(nodeId, profile) {
        const path = this.stationPathOf(nodeId);
        return path && !this.getStationPaths(profile || this.getActiveProfile()).length ? path : null;
    }

    canUnlockStationUpgrade(nodeId, profile) {
        const p = profile || this.getActiveProfile();
        if (!p || typeof economyConfig === 'undefined') {
            return { ok: false, reason: 'NO PROFILE' };
        }
        this.ensureEconomyDefaults(p);
        const node = economyConfig.getStationUpgradeNode(nodeId);
        if (!node) return { ok: false, reason: 'INVALID' };
        if (node.faction && node.faction !== p.faction) return { ok: false, reason: 'OTHER FACTION' };
        const path = this.stationPathOf(nodeId);
        const paths = path ? this.getStationPaths(p) : [];
        if (paths.length && paths.indexOf(path) === -1) return { ok: false, reason: 'PATH CLOSED' };
        const level = this.getStationUpgradeLevel(nodeId, p);
        if (level >= node.maxLevel) return { ok: false, reason: 'MAX LEVEL' };
        if (this.upgradeSeal && this.upgradeSeal(nodeId, p)) return { ok: false, reason: 'SEALED' };
        if (node.requires) {
            const reqLv = this.getStationUpgradeLevel(node.requires, p);
            if (reqLv < (node.requireLevel || 1)) {
                return { ok: false, reason: 'LOCKED' };
            }
        }
        if (this.upgradeStepCap && level >= this.upgradeStepCap(nodeId, p).cap) return { ok: false, reason: 'SEALED' };
        const cost = economyConfig.getStationUpgradeCost(nodeId, level + 1);
        if (!cost) return { ok: false, reason: 'INVALID' };
        if (!economyConfig.canAfford(p.resources, cost)) {
            return { ok: false, reason: 'RESOURCES', cost: cost };
        }
        return { ok: true, cost: cost, nextLevel: level + 1 };
    }

    buyStationUpgrade(nodeId) {
        const profile = this.getActiveProfile();
        if (!profile || typeof economyConfig === 'undefined') {
            return { ok: false, reason: 'NO PROFILE' };
        }
        this.ensureEconomyDefaults(profile);
        const check = this.canUnlockStationUpgrade(nodeId, profile);
        if (!check.ok) return check;
        if (!this.spendResources(check.cost)) {
            return { ok: false, reason: 'RESOURCES' };
        }
        profile.homeStation.upgrades[nodeId] = check.nextLevel;
        // Weapon nodes build their weapon into the station stash once, when first bought.
        const nd = economyConfig.getStationUpgradeNode(nodeId);
        if (nd && nd.grantsWeapon && check.nextLevel === 1) {
            profile.parts = profile.parts || {};
            profile.parts.weapons = profile.parts.weapons || {};
            profile.parts.weapons[nd.grantsWeapon] = (profile.parts.weapons[nd.grantsWeapon] || 0) + 1;
            if (this.discover) this.discover('weapons', nd.grantsWeapon);
        }
        this.save();
        return { ok: true, level: check.nextLevel };
    }

    getCurrentGalaxyId(profile) {
        const p = profile || this.getActiveProfile();
        if (!p) return 'milky_way';
        this.ensureEconomyDefaults(p);
        return String(p.homeStation.currentGalaxyId || 'milky_way').toLowerCase();
    }
}
