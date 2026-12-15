"use strict";

// Supply items: ammo packs (ammo weapons) and energy cells (energy weapons).
// Every unit is a real 1×1 inventory item with a stable id, either in a ship's hold or at the station.
const VF_SUPPLY = {
    ammo: { name: 'AMMO CHAMBER', color: '#ffd24a', sell: 8, buy: 25, tip: 'REFILLS SHIP AMMO +30 ROUNDS' },
    cell: { name: 'ENERGY CELL', color: '#4ac8ff', sell: 10, tip: 'RECHARGES SHIP ENERGY +50%' }
};
const VF_SUPPLY_SHIP_MAX = 6; // per type
const VF_AMMO_CHAMBER_MAX = 120;
const VF_AMMO_REFILL = 30;
const VF_AMMO_STEP = 30;   // extra rounds per chamber upgrade
const VF_AMMO_LEVELS = 5;

extendClass(ProfileManager, {
    ammoChamberLevel(shipId) {
        const p = this.getActiveProfile();
        return Math.max(0, Math.min(VF_AMMO_LEVELS, Number(p && p.ammoChamberLevels && p.ammoChamberLevels[shipId]) || 0));
    },

    /** Next chamber upgrade: { level, cost } or null at the top. */
    ammoUpgradeOffer(shipId) {
        const lv = this.ammoChamberLevel(shipId);
        return lv >= VF_AMMO_LEVELS ? null : { level: lv, cost: 75 * (lv + 1), step: VF_AMMO_STEP };
    },

    buyAmmoUpgrade(shipId) {
        const p = this.getActiveProfile();
        const offer = p && this.ammoUpgradeOffer(shipId);
        if (!offer) return { ok: false, reason: 'MAX LEVEL' };
        if (!this.spendCredits(offer.cost)) return { ok: false, reason: 'NOT ENOUGH CREDITS' };
        (p.ammoChamberLevels || (p.ammoChamberLevels = {}))[shipId] = offer.level + 1;
        this.save();
        return { ok: true, level: offer.level + 1 };
    },

    ammoChamber(shipId) {
        const profile = this.getActiveProfile();
        const id = shipId || (this.getActiveShipId && this.getActiveShipId());
        if (!profile || !id) return null;
        if (!profile.ammoChambers || typeof profile.ammoChambers !== 'object') profile.ammoChambers = {};
        if (profile.ammoChambers[id] == null) {
            // Existing ammo packs become rounds instead of inventory items.
            const shipPacks = this.getSupplyList(profile, id).filter((u) => u.type === 'ammo').length;
            const stationPacks = this.getSupplyList(profile, null).filter((u) => u.type === 'ammo').length;
            profile.ammoChambers[id] = Math.min(VF_AMMO_CHAMBER_MAX,
                shipPacks + stationPacks ? 60 + (shipPacks + stationPacks) * VF_AMMO_REFILL : VF_AMMO_CHAMBER_MAX);
            this.getSupplyList(profile, id).splice(0, this.getSupplyList(profile, id).length,
                ...this.getSupplyList(profile, id).filter((u) => u.type !== 'ammo'));
            this.getSupplyList(profile, null).splice(0, this.getSupplyList(profile, null).length,
                ...this.getSupplyList(profile, null).filter((u) => u.type !== 'ammo'));
            this.save();
        }
        const max = VF_AMMO_CHAMBER_MAX + this.ammoChamberLevel(id) * VF_AMMO_STEP;
        return { rounds: Math.max(0, Math.min(max, profile.ammoChambers[id] | 0)), max: max };
    },

    changeAmmoChamber(amount, shipId) {
        const chamber = this.ammoChamber(shipId);
        if (!chamber) return 0;
        const profile = this.getActiveProfile();
        const id = shipId || this.getActiveShipId();
        const next = Math.max(0, Math.min(chamber.max, chamber.rounds + Math.round(amount)));
        const changed = next - chamber.rounds;
        if (changed) { profile.ammoChambers[id] = next; this.save(); }
        return changed;
    },
    /** Item list of the station (shipId null) or of one ship's hold: [{ id, type }]. */
    getSupplyList(profile, shipId) {
        if (!profile) return [];
        if (!profile.supply || typeof profile.supply !== 'object') profile.supply = {};
        const s = profile.supply;
        if (!Array.isArray(s.station)) s.station = [];
        if (!s.ships || typeof s.ships !== 'object') s.ships = {};
        if (!shipId) return s.station;
        if (!Array.isArray(s.ships[shipId])) s.ships[shipId] = [];
        return s.ships[shipId];
    },

    countShipSupply(type) {
        if (type === 'ammo') return (this.ammoChamber() || { rounds: 0 }).rounds;
        const shipId = this.getActiveShipId ? this.getActiveShipId() : null;
        if (!shipId) return 0;
        return this.getSupplyList(this.getActiveProfile(), shipId).filter((u) => u.type === type).length;
    },

    /** A collected box goes into the active ship's hold; false when the hold is full. */
    addShipSupply(type) {
        if (type === 'ammo') return this.changeAmmoChamber(Math.ceil(VF_AMMO_REFILL / 2)) > 0;
        const profile = this.getActiveProfile();
        const shipId = this.getActiveShipId ? this.getActiveShipId() : null;
        if (!profile || !shipId || !VF_SUPPLY[type] || this.countShipSupply(type) >= VF_SUPPLY_SHIP_MAX) return false;
        profile.supply.seq = (profile.supply.seq || 0) + 1;
        this.getSupplyList(profile, shipId).push({ id: profile.supply.seq, type: type });
        this.save();
        return true;
    },

    useShipSupply(type) {
        if (type === 'ammo') return false;
        const shipId = this.getActiveShipId ? this.getActiveShipId() : null;
        if (!shipId) return false;
        const list = this.getSupplyList(this.getActiveProfile(), shipId);
        const i = list.findIndex((u) => u.type === type);
        if (i === -1) return false;
        list.splice(i, 1);
        this.save();
        return true;
    },

    /** Move the unit "type#id" between station (shipId null) and ship holds. */
    moveSupply(profile, key, fromShip, toShip) {
        const [type, id] = String(key).split('#');
        const from = this.getSupplyList(profile, fromShip);
        const i = from.findIndex((u) => u.id === Number(id) && u.type === type);
        if (i === -1) return { ok: false, reason: 'NONE LEFT' };
        const to = this.getSupplyList(profile, toShip);
        if (toShip && to.filter((u) => u.type === type).length >= VF_SUPPLY_SHIP_MAX) {
            return { ok: false, reason: 'SHIP HOLD FULL' };
        }
        if (!toShip && typeof homeStationUI !== 'undefined' && homeStationUI._stationRejectsItem
            && homeStationUI._stationRejectsItem(profile, 'supply', key)) {
            return { ok: false, reason: 'BAY FULL' };
        }
        to.push(from.splice(i, 1)[0]);
        this.save();
        return { ok: true, moved: 1, instanceKey: 'supply:' + key };
    },

    /** Almost every shop stocks ammo: seeded per shop, about 1 in 8 has none. */
    shopSellsAmmo(seed) {
        let h = 2166136261;
        const s = String(seed || '') + '|ammo';
        for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
        return ((h >>> 0) >>> 5) % 8 !== 0;
    },

    /** Buy one unit: into the active ship's hold, to the station once the hold is full. */
    buySupply(type, targetShipId) {
        const profile = this.getActiveProfile();
        const def = VF_SUPPLY[type];
        if (!profile || !def || !def.buy) return { ok: false, reason: 'NOT SOLD' };
        if (type === 'ammo') {
            const chamber = this.ammoChamber(targetShipId);
            if (!chamber) return { ok: false, reason: 'NO ACTIVE SHIP' };
            if (chamber.rounds >= chamber.max) return { ok: false, reason: 'AMMO CHAMBER FULL' };
            if (!this.spendCredits(def.buy)) return { ok: false, reason: 'NOT ENOUGH CREDITS' };
            const added = this.changeAmmoChamber(VF_AMMO_REFILL, targetShipId);
            return { ok: true, credits: def.buy, toShip: true, added: added };
        }
        const toShip = !!this.getActiveShipId() && this.countShipSupply(type) < VF_SUPPLY_SHIP_MAX;
        if (!toShip && typeof homeStationUI !== 'undefined' && homeStationUI._stationRejectsItem
            && homeStationUI._stationRejectsItem(profile, 'supply', type + '#new')) {
            return { ok: false, reason: 'BAY FULL' };
        }
        if (!this.spendCredits(def.buy)) return { ok: false, reason: 'NOT ENOUGH CREDITS' };
        if (toShip) this.addShipSupply(type);
        else {
            const list = this.getSupplyList(profile, null);
            profile.supply.seq = (profile.supply.seq || 0) + 1;
            list.push({ id: profile.supply.seq, type: type });
            this.save();
        }
        return { ok: true, credits: def.buy, toShip: toShip };
    },

    /** "Buy ammo" bar for a shop; empty when this shop has none. */
    shopAmmoBarHtml(seed, shipId) {
        if (seed !== 'home-station' && !this.shopSellsAmmo(seed)) return '';
        const def = VF_SUPPLY.ammo;
        const chamber = this.ammoChamber(shipId);
        if (!chamber) return '';
        const have = chamber.rounds;
        const icon = typeof homeStationUI !== 'undefined' && homeStationUI.supplyIconHtml
            ? homeStationUI.supplyIconHtml('ammo') : '';
        const pips = Array.from({ length: 6 }, (_, i) => `<i${i < Math.ceil(have / chamber.max * 6) ? ' class="is-on"' : ''}></i>`).join('');
        return `<button type="button" class="vf-shop-ammo" style="--ammo-c:${def.color}" data-buy-supply="ammo" data-ammo-ship="${shipId || ''}" data-nav-item ` +
            `data-ui-tip="REFILL AMMO CHAMBER +${VF_AMMO_REFILL} ROUNDS" aria-label="Refill ammo chamber for ${def.buy} credits, ${have} of ${chamber.max} rounds" ` +
            `${this.canAffordCredits(def.buy) && have < chamber.max ? '' : 'disabled'}>` +
            `<span class="vf-shop-ammo-ico">${icon}</span>` +
            `<span class="vf-shop-ammo-name">AMMO CHAMBER</span>` +
            `<span class="vf-shop-ammo-hold">${shipId ? 'SELECTED SHIP' : 'ACTIVE SHIP'} <span class="vf-shop-ammo-pips">${pips}</span> ${have}/${chamber.max}</span>` +
            `<span class="vf-shop-ammo-price">BUY · ${def.buy}c</span></button>`;
    },

    sellSupply(key, shipId) {
        const profile = this.getActiveProfile();
        const [type, id] = String(key).split('#');
        const list = this.getSupplyList(profile, shipId);
        const i = list.findIndex((u) => u.id === Number(id) && u.type === type);
        if (i === -1 || !VF_SUPPLY[type]) return { ok: false, reason: 'NONE LEFT' };
        list.splice(i, 1);
        this.addCredits(VF_SUPPLY[type].sell, true);
        this.save();
        return { ok: true, credits: VF_SUPPLY[type].sell };
    }
});
