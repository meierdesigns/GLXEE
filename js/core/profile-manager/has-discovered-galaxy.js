"use strict";

// ProfileManager methods, split from profile-manager.js.
extendClass(ProfileManager, {
    hasDiscoveredGalaxy(galaxyId, profile) {
        const p = profile || this.getActiveProfile();
        if (!p) return false;
        this.ensureDiscoveryDefaults(p);
        const gid = String(galaxyId || '').toLowerCase();
        if (!gid) return false;
        if (gid === 'milky_way') return true;
        return (p.discovered.galaxies || []).indexOf(gid) !== -1;
    },

    discoverGalaxy(galaxyId) {
        const gid = String(galaxyId || '').toLowerCase();
        if (!gid) return false;
        return this.discover('galaxies', gid);
    },

    hasDiscoveredFaction(factionId, profile) {
        const p = profile || this.getActiveProfile();
        if (!p) return false;
        this.ensureDiscoveryDefaults(p);
        const id = String(factionId || '').toLowerCase();
        if (!id) return false;
        if (id === 'terran') return true;
        return (p.discovered.factions || []).indexOf(id) !== -1;
    },

    getDiscoveredFactions(profile) {
        const p = profile || this.getActiveProfile();
        if (!p) return ['terran'];
        this.ensureDiscoveryDefaults(p);
        const list = (p.discovered.factions || []).slice();
        if (list.indexOf('terran') === -1) list.unshift('terran');
        return list;
    },

    discover(category, id) {
        const profile = this.getActiveProfile();
        if (!profile) return false;
        this.ensureEconomyDefaults(profile);
        const cat = String(category || '');
        const item = String(id || '');
        if (!cat || !item || !profile.discovered[cat]) return false;
        if (profile.discovered[cat].indexOf(item) !== -1) return false;
        profile.discovered[cat].push(item);
        this.save();
        return true;
    },

    undiscover(category, id) {
        const profile = this.getActiveProfile();
        if (!profile) return false;
        this.ensureEconomyDefaults(profile);
        const cat = String(category || '');
        const item = String(id || '');
        if (!cat || !item || !profile.discovered[cat]) return false;
        if (cat === 'ships' && item === this.getStarterShipId()) return false;
        const idx = profile.discovered[cat].indexOf(item);
        if (idx === -1) return false;
        profile.discovered[cat].splice(idx, 1);
        this.save();
        return true;
    },

    toggleDiscovered(category, id) {
        if (this.isDiscovered(category, id)) {
            this.undiscover(category, id);
            return false;
        }
        this.discover(category, id);
        return true;
    },

    hasDiscovered(category) {
        const profile = this.getActiveProfile();
        if (!profile) return false;
        this.ensureEconomyDefaults(profile);
        const list = profile.discovered[category];
        return Array.isArray(list) && list.length > 0;
    },

    isDiscovered(category, id) {
        const profile = this.getActiveProfile();
        if (!profile) return false;
        this.ensureEconomyDefaults(profile);
        const list = profile.discovered[category];
        const item = String(id || '');
        return !!item && Array.isArray(list) && list.indexOf(item) !== -1;
    },

    getDiscovered(category) {
        const profile = this.getActiveProfile();
        if (!profile) return [];
        this.ensureEconomyDefaults(profile);
        return (profile.discovered[category] || []).slice();
    },

    isDefenseAbilityId(abilityId) {
        const id = String(abilityId || '').toLowerCase();
        if (id === 'energy_core' || id.indexOf('energy_core') === 0) return false;
        return id.indexOf('shield') !== -1 ||
            id.indexOf('armor') !== -1 ||
            id === 'evasion_boost';
    },

    discoverLoadoutModules(loadout) {
        if (!loadout || typeof loadout !== 'object') return;
        (loadout.weapons || []).forEach((w) => this.discover('weapons', w));
        (loadout.abilities || []).forEach((a) => {
            if (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.isEnergyId
                && shipLoadoutManager.isEnergyId(a)) {
                this.discover('energy', a);
            } else if (this.isDefenseAbilityId(a)) {
                this.discover('defenses', a);
            } else {
                this.discover('abilities', a);
            }
        });
        (loadout.defenses || []).forEach((d) => {
            this.discover('defenses', d);
            this.discover('abilities', d);
        });
        (loadout.energy || []).forEach((e) => this.discover('energy', e));
    },

    discoverShipContents(shipId) {
        const id = String(shipId || '');
        if (!id) return;
        this.discover('ships', id);
        // Starter hull alone does not reveal arsenal entries.
        if (id === this.getStarterShipId()) return;
        // A profile's only hull (the start profile's ship) does not reveal the arsenal either.
        const own = this.getActiveProfile();
        if (own && Array.isArray(own.ownedShipIds) && own.ownedShipIds.length === 1 && own.ownedShipIds[0] === id) return;
        let loadout = null;
        const profile = this.getActiveProfile();
        if (profile && profile.shipLoadouts && profile.shipLoadouts[id]) {
            loadout = profile.shipLoadouts[id];
        } else if (typeof shipLoadoutManager !== 'undefined') {
            loadout = shipLoadoutManager.defaultLoadoutFromShip(id);
        }
        this.discoverLoadoutModules(loadout);
        if (typeof shipConfigManager !== 'undefined') {
            const cfg = shipConfigManager.getConfig(id);
            if (cfg) {
                if (cfg.defaultWeapon) this.discover('weapons', cfg.defaultWeapon);
                (cfg.availableWeapons || []).forEach((w) => this.discover('weapons', w));
            }
        }
    },

    discoverEnemyContents(enemyType) {
        const type = String(enemyType || '');
        if (!type) return;
        this.discover('enemies', type);
        if (typeof enemyConfigManager === 'undefined') return;
        const cfg = enemyConfigManager.getConfig(type);
        if (!cfg) return;
        const factions = (Array.isArray(cfg.factions) && cfg.factions.length)
            ? cfg.factions
            : (enemyConfigManager.getDefaultFaction
                ? [enemyConfigManager.getDefaultFaction(type)]
                : []);
        factions.forEach((fid) => this.discoverFaction(fid));
        const list = cfg.abilities || cfg.defenseMechanisms || [];
        list.forEach((a) => {
            this.discover('abilities', a);
            if (this.isDefenseAbilityId(a)) {
                this.discover('defenses', a);
            }
        });
    },

    load() {
        try {
            const raw = localStorage.getItem(this.storageKey);
            if (!raw) {
                this.profiles = [];
                this.activeProfileId = null;
                return;
            }
            const parsed = JSON.parse(raw);
            this.profiles = Array.isArray(parsed.profiles) ? parsed.profiles : [];
            this.profiles.forEach((p) => {
                this.ensureEconomyDefaults(p);
                if (!p.faction) p.faction = this.normalizeFactionId(null);
            });
            this.activeProfileId = parsed.activeProfileId || null;
            if (this.activeProfileId && !this.getProfile(this.activeProfileId)) {
                this.activeProfileId = this.profiles[0] ? this.profiles[0].id : null;
            }
            this.save();
        } catch (e) {
            this.profiles = [];
            this.activeProfileId = null;
        }
    },

    save() {
        // Any save while a pilot is active counts as playing them.
        const active = this.activeProfileId && this.profiles.find((p) => p.id === this.activeProfileId);
        if (active) active.lastPlayedAt = Date.now();
        this.queueWalletUpdate();
        const data = JSON.stringify({
            activeProfileId: this.activeProfileId,
            profiles: this.profiles
        });
        try {
            localStorage.setItem(this.storageKey, data);
        } catch (e) {
            // Storage full: throw away what can be rebuilt (bezel / nebula caches), then try once more.
            try {
                Object.keys(localStorage).filter((k) => /^(vf-bezel-ready-|vf-bezel-cut-|vf-neb:)/.test(k))
                    .forEach((k) => localStorage.removeItem(k));
                localStorage.setItem(this.storageKey, data);
            } catch (e2) {
                console.warn('ProfileManager: save failed', e2);
            }
        }
    },

    getWalletBalances(profile) {
        const ids = typeof economyConfig !== 'undefined' ? economyConfig.resourceIds : ['scrap', 'ore', 'crystal', 'voltex'];
        const amount = (value) => Math.max(0, Math.round(Number(value) || 0));
        const balances = { credits: amount(profile?.credits) };
        ids.forEach((id) => { balances[id] = amount(profile?.resources?.[id]); });
        return balances;
    },

    queueWalletUpdate() {
        if (this._walletUpdateQueued) return;
        this._walletUpdateQueued = true;
        queueMicrotask(() => {
            this._walletUpdateQueued = false;
            const active = this.getProfile(this.activeProfileId);
            const balances = this.getWalletBalances(active);
            const signature = JSON.stringify([active?.id, balances]);
            if (signature === this._walletSignature) return;
            this._walletSignature = signature;
            window.dispatchEvent(new CustomEvent('vf-wallet-changed', {
                detail: { profileId: active?.id, balances }
            }));
        });
    },

    getProfiles() {
        return this.profiles.slice();
    },

    getProfile(id) {
        const pid = String(id || '');
        return this.profiles.find(p => p.id === pid) || null;
    },

    getActiveProfile() {
        const active = this.getProfile(this.activeProfileId);
        // The profile manager loads before its extension methods are attached. Run
        // the one-time backfill on the first normal profile access, once all item
        // config and Item Editor range helpers are available.
        // Re-entrancy guard: the migration itself reads the active profile (via loadouts).
        if (active && this.migrateExistingWeaponStatRolls && !this._migratingStatRolls) {
            this._migratingStatRolls = true;
            try {
                let changed = false;
                this.profiles.forEach((p) => { if (this.migrateExistingWeaponStatRolls(p)) changed = true; });
                if (changed) this.save();
            } finally {
                this._migratingStatRolls = false;
            }
        }
        return active;
    },

    hasActiveProfile() {
        return !!this.getActiveProfile();
    },

    normalizeFactionId(factionId) {
        const id = String(factionId || '').toLowerCase();
        const ids = (typeof factionManager !== 'undefined' && factionManager.getFactionIds)
            ? factionManager.getFactionIds()
            : ['terran', 'kronax', 'voidborn', 'pirate', 'machine'];
        return ids.indexOf(id) !== -1 ? id : ids[0];
    },
});
