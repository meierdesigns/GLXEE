"use strict";

// ProfileManager methods: selling ships, unlearned blueprints, parts and
// unlocked styles back to the shop for credits.
const SELL_RATE = 0.5;

extendClass(ProfileManager, {
    /** Credits paid out for an item that was bought for `cost`. */
    getSellValue(cost) {
        if (!cost) return 0;
        const credits = Number(cost.credits) || 0;
        const full = credits > 0
            ? credits
            : ((typeof economyConfig !== 'undefined' && economyConfig.materialCostToCredits)
                ? economyConfig.materialCostToCredits(cost)
                : 0);
        return Math.max(1, Math.floor(full * SELL_RATE));
    },

    /** Why a ship cannot be sold ('' when it can). */
    getShipSellBlock(shipId, profile) {
        const p = profile || this.getActiveProfile();
        if (!p) return 'NO PROFILE';
        const id = String(shipId || '');
        if (p.ownedShipIds.indexOf(id) === -1) return 'NOT OWNED';
        if (id === this.getStarterShipId()) return 'STARTER SHIP';
        if (this.getActiveShipId && this.getActiveShipId() === id) return 'ACTIVE SHIP';
        return '';
    },

    getShipSellValue(shipId) {
        if (typeof economyConfig === 'undefined' || typeof shipConfigManager === 'undefined') return 0;
        return this.getSellValue(economyConfig.getShopCost(shipConfigManager.getConfig(shipId)));
    },

    sellShip(shipId) {
        const profile = this.getActiveProfile();
        const block = this.getShipSellBlock(shipId, profile);
        if (block) return { ok: false, reason: block };
        const credits = this.getShipSellValue(shipId);
        profile.ownedShipIds = profile.ownedShipIds.filter((id) => id !== shipId);
        this.addCredits(credits, true);
        this.save();
        return { ok: true, credits: credits };
    },

    getBlueprintSellValue(key) {
        const bp = this.parseBlueprintKey(key);
        if (!bp || typeof economyConfig === 'undefined') return 0;
        return this.getSellValue(economyConfig.getBlueprintCost(bp.kind, bp.item));
    },

    /** Sells one station blueprint that has not been crafted into a part. */
    sellBlueprint(key, source, shipId) {
        const profile = this.getActiveProfile();
        if (!profile) return { ok: false, reason: 'NO PROFILE' };
        this.ensureEconomyDefaults(profile);
        const id = String(key || '');
        if (!((profile.blueprints[id] || 0) > 0)) return { ok: false, reason: 'NONE LEFT' };
        if (!source) {
            // The station's sell list groups owned blueprints across all bags.
            source = 'station';
            if (this.getStationStorageQty(profile, 'blueprints', id) <= 0) {
                shipId = Object.keys(profile.shipStorage || {}).find((sid) => {
                    const filed = profile.shipStorage[sid]?.blueprints;
                    return filed && filed[id] > 0;
                });
                if (shipId) source = 'ship';
            }
        }
        if (source === 'ship') {
            const filed = ((profile.shipStorage || {})[shipId] || {}).blueprints;
            if (!filed || !(filed[id] > 0)) return { ok: false, reason: 'NOT IN SHIP BAG' };
            filed[id] -= 1;
            if (filed[id] <= 0) delete filed[id];
        } else if (source !== 'station' || this.getStationStorageQty(profile, 'blueprints', id) <= 0) {
            return { ok: false, reason: 'NOT IN STATION BAG' };
        }
        const credits = this.getBlueprintSellValue(id);
        profile.blueprints[id] -= 1;
        if (profile.blueprints[id] <= 0) delete profile.blueprints[id];
        this.addCredits(credits, true);
        this.save();
        return { ok: true, credits: credits };
    },

    getPartItem(kind, partId) {
        if (kind === 'weapon') {
            return typeof weaponConfigManager !== 'undefined' ? weaponConfigManager.getWeapon(partId) : null;
        }
        return typeof abilityConfigManager !== 'undefined' ? abilityConfigManager.getAbility(partId) : null;
    },

    getPartSellValue(kind, partId) {
        if (typeof economyConfig === 'undefined') return 0;
        const id = this.partDefId ? this.partDefId(partId) : String(partId || '');
        const item = this.getPartItem(kind, id);
        return item ? this.getSellValue(economyConfig.getPartCost(kind, item)) : 0;
    },

    /** Drop one instance's upgrade bag and slide higher indices down. */
    _compactPartInstanceUpgradesAfterSell(profile, bucket, defId, unit, ownedBefore) {
        if (!profile || !bucket || !defId || ownedBefore <= 0) return;
        const upBag = profile.itemUpgrades && profile.itemUpgrades[bucket];
        if (!upBag) return;
        const from = unit != null ? Math.max(0, Math.round(Number(unit) || 0)) : (ownedBefore - 1);
        if (ownedBefore <= 1) {
            Object.keys(upBag).forEach((k) => {
                if (k === defId || k.indexOf(defId + '#') === 0) delete upBag[k];
            });
            return;
        }
        if (from >= ownedBefore) return;
        delete upBag[defId];
        delete upBag[defId + '#' + from];
        for (let i = from + 1; i < ownedBefore; i++) {
            const src = defId + '#' + i;
            const dst = defId + '#' + (i - 1);
            if (upBag[src]) {
                upBag[dst] = upBag[src];
                delete upBag[src];
            } else {
                delete upBag[dst];
            }
        }
        delete upBag[defId + '#' + (ownedBefore - 1)];
    },

    /**
     * Pinned storage tiles are keyed per instance (`bucket:defId#unit`). Selling unit u renumbers the
     * higher copies down by one, so their pins must follow — otherwise the next copy slides into the
     * sold copy's tile ("replaces" it) instead of the sold tile simply becoming empty.
     */
    _compactStoragePosAfterSell(profile, bucket, defId, unit, ownedBefore) {
        if (!profile || !profile.storagePos || ownedBefore <= 0) return;
        const from = unit != null ? Math.max(0, Math.round(Number(unit) || 0)) : (ownedBefore - 1);
        const base = bucket + ':' + defId;
        Object.keys(profile.storagePos).forEach((scope) => {
            const map = profile.storagePos[scope];
            if (!map || typeof map !== 'object') return;
            delete map[base + '#' + from];
            if (ownedBefore <= 1) delete map[base];
            for (let i = from + 1; i < ownedBefore; i++) {
                const src = base + '#' + i;
                const dst = base + '#' + (i - 1);
                if (map[src]) { map[dst] = map[src]; delete map[src]; }
                else delete map[dst];
            }
            delete map[base + '#' + (ownedBefore - 1)];
        });
    },

    /** Why a part cannot be sold ('' when it can). The last energy core is always restored by
     *  ensureEconomyDefaults, so paying for it would be free money. */
    getPartSellBlock(bucket, partId, profile) {
        const p = profile || this.getActiveProfile();
        if (bucket === 'energy' && this.parsePartInstanceId(partId).defId === 'energy_core'
            && this._ownedStorageCount(p, 'energy', 'energy_core') <= 1) return 'LAST ENERGY CORE';
        return '';
    },

    /** A sold part stays sold: reconcileShipParts must not hand a starter part out again. */
    _markPartSold(profile, bucket, id) {
        (profile.soldParts || (profile.soldParts = {}))[bucket + ':' + id] = true;
    },

    /** Sells one stored part. Equipping depends on discovery, not the count.
     *  Accepts bare defIds or instance ids (`defId#unit`) from shop inventory cells. */
    sellPart(kind, partId) {
        const profile = this.getActiveProfile();
        if (!profile) return { ok: false, reason: 'NO PROFILE' };
        this.ensureEconomyDefaults(profile);
        const bag = kind === 'weapon' ? profile.parts.weapons
            : (kind === 'defense' ? profile.parts.defenses
                : (kind === 'energy' ? profile.parts.energy : profile.parts.abilities));
        const bucket = kind === 'weapon' ? 'weapons'
            : (kind === 'defense' ? 'defenses'
                : (kind === 'energy' ? 'energy' : 'abilities'));
        const parsed = this.parsePartInstanceId
            ? this.parsePartInstanceId(partId)
            : { defId: String(partId || ''), unit: null };
        const id = parsed.defId || String(partId || '');
        const ownedBefore = (bag && bag[id]) || 0;
        if (!bag || ownedBefore <= 0) return { ok: false, reason: 'NONE LEFT' };
        const block = this.getPartSellBlock(bucket, id, profile);
        if (block) return { ok: false, reason: block };
        this._markPartSold(profile, bucket, id);
        const credits = this.getPartSellValue(kind, id);
        bag[id] -= 1;
        if (bag[id] <= 0) delete bag[id];
        this._compactPartInstanceUpgradesAfterSell(profile, bucket, id, parsed.unit, ownedBefore);
        this._compactStoragePosAfterSell(profile, bucket, id, parsed.unit, ownedBefore);
        this.addCredits(credits, true);
        this.save();
        return { ok: true, credits: credits };
    },

    /** Sell a specific loose inventory cell without taking an equipped or other ship's copy. */
    sellStoredPart(bucket, partId, source, shipId) {
        const profile = this.getActiveProfile();
        const kinds = { weapons: 'weapon', defenses: 'defense', abilities: 'ability', energy: 'energy' };
        if (!profile || !kinds[bucket]) return { ok: false, reason: 'NOT SELLABLE' };
        this.ensureEconomyDefaults(profile);
        const { defId: id, unit } = this.parsePartInstanceId(partId);
        const block = this.getPartSellBlock(bucket, id, profile);
        if (block) return { ok: false, reason: block };
        const owned = this._ownedStorageCount(profile, bucket, id);
        const layout = this.getPartInstanceLayout(profile, bucket, id);
        let units;
        if (source === 'ship') {
            const filed = ((profile.shipStorage || {})[shipId] || {})[bucket];
            const equipped = this._equippedStorageCount(profile, shipId, bucket, id);
            units = (layout.ships[shipId] || []).slice(equipped);
            if (!filed || !(filed[id] > 0) || !units.length || (unit != null && !units.includes(unit))) {
                return { ok: false, reason: 'EQUIPPED OR NOT IN SHIP BAG' };
            }
            filed[id] -= 1;
            if (filed[id] <= 0) delete filed[id];

            if (owned <= 0) {
                const soldUnit = unit ?? units[units.length - 1];
                this._markPartSold(profile, bucket, id);
                const credits = this.getPartSellValue(kinds[bucket], id);
                this._compactPartInstanceUpgradesAfterSell(profile, bucket, id, soldUnit, layout.owned);
                this._compactStoragePosAfterSell(profile, bucket, id, soldUnit, layout.owned);
                this.addCredits(credits, true);
                this.save();
                return { ok: true, credits };
            }
        } else {
            units = layout.station;
            if (source !== 'station' || !units.length || (unit != null && !units.includes(unit))) {
                return { ok: false, reason: 'NOT IN STATION BAG' };
            }
        }
        return this.sellPart(kinds[bucket], id + '#' + (unit ?? units[units.length - 1]));
    },

    /** Bought (not starter) styles of a group the profile owns. */
    getSellableStyles(groupId, profile) {
        const p = profile || this.getActiveProfile();
        const owned = (p && p.unlockedStyles && p.unlockedStyles[groupId]) || [];
        return this.getStyleGroupEntries(groupId)
            .map((style, index) => ({ style: style, index: index }))
            .filter((e) => owned.indexOf(e.style.id) !== -1 && this.getStyleCost(e.index));
    },

    sellStyle(groupId, styleId) {
        const profile = this.getActiveProfile();
        if (!profile) return { ok: false, reason: 'NO PROFILE' };
        const entry = this.getSellableStyles(groupId, profile).find((e) => e.style.id === String(styleId));
        if (!entry) return { ok: false, reason: 'NOT OWNED' };
        const credits = this.getSellValue(this.getStyleCost(entry.index));
        profile.unlockedStyles[groupId] = profile.unlockedStyles[groupId].filter((id) => id !== String(styleId));
        this.addCredits(credits, true);
        this.save();
        return { ok: true, credits: credits };
    },
});
