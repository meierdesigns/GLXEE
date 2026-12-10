"use strict";

// ShipLoadoutManager: which key fires each weapon slot.
//
//   weaponKeys[slot] = 'a' | 's' | 'd'
//
// No entry = SPACE only. Space always fires every weapon; A / S / D fire just
// the slots assigned to them, so single guns can be triggered on their own.
(function weaponKeys() {
    const proto = ShipLoadoutManager.prototype;
    const KEYS = ['space', 'a', 's', 'd'];

    proto.WEAPON_FIRE_KEYS = KEYS;

    proto.normalizeWeaponKeys = function (raw) {
        const out = {};
        if (!raw || typeof raw !== 'object') return out;
        Object.keys(raw).forEach((k) => {
            const v = String(raw[k] || '').toLowerCase();
            if (v === 'a' || v === 's' || v === 'd') {
                out[String(Math.max(0, Math.round(Number(k) || 0)))] = v;
            }
        });
        return out;
    };

    // weaponKeySets[slot] = ['space', 'a', ...]: every key that fires this slot (any combination). No entry =
    // the legacy single key from weaponKeys (A / S / D), else SPACE only.
    proto.normalizeWeaponKeySets = function (raw) {
        const out = {};
        if (!raw || typeof raw !== 'object') return out;
        Object.keys(raw).forEach((k) => {
            if (!Array.isArray(raw[k])) return;
            const set = KEYS.filter((key) => raw[k].map((v) => String(v).toLowerCase()).indexOf(key) !== -1);
            out[String(Math.max(0, Math.round(Number(k) || 0)))] = set;
        });
        return out;
    };

    // Executable (active) abilities: abilityKeys[abilityId] = 'q' | 'e' | 'f' (R reloads). No entry = unbound.
    const ABILITY_KEYS = ['q', 'e', 'f'];
    proto.ABILITY_KEYS = ABILITY_KEYS;
    proto.normalizeAbilityKeys = function (raw) {
        const out = {};
        if (!raw || typeof raw !== 'object') return out;
        Object.keys(raw).forEach((id) => {
            const v = String(raw[id] || '').toLowerCase();
            if (ABILITY_KEYS.indexOf(v) !== -1) out[id] = v;
        });
        return out;
    };
    proto.getAbilityKey = function (L, abilityId) {
        return (L && L.abilityKeys && L.abilityKeys[abilityId]) || '';
    };
    /** Bind (or clear with '') the key of an executable ability. A key belongs to one ability: the previous owner loses it. */
    proto.setAbilityKey = function (shipId, abilityId, key) {
        const L = this.getLoadout(shipId);
        const k = String(key || '').toLowerCase();
        L.abilityKeys = this.normalizeAbilityKeys(L.abilityKeys);
        Object.keys(L.abilityKeys).forEach((id) => { if (k && L.abilityKeys[id] === k) delete L.abilityKeys[id]; });
        if (ABILITY_KEYS.indexOf(k) !== -1) L.abilityKeys[abilityId] = k; else delete L.abilityKeys[abilityId];
        this.setLoadout(shipId, L);
        return this.getAbilityKey(L, abilityId);
    };

    // Temporary guns: tempEquipKeys[weaponId] = keyboard key that loads THAT gun from the stock (E still loads the next one); tempPadKeys[weaponId] =
    // controller button (d-pad 'up' 'right' 'down' 'left', or SELECT held + 'a' 'b' 'x' 'y' 'lb' 'rb'). A key / button belongs to one gun.
    const TEMP_RESERVED = ['a', 'd', 's', 'q', 'e', 'f', 'r', 'z', 'x', 'c', 'k', 'p', 'm', ' '];
    const validTempKey = (k) => /^[a-z0-9]$/.test(k) && TEMP_RESERVED.indexOf(k) === -1;
    const TEMP_PAD_KEYS = ['up', 'right', 'down', 'left', 'a', 'b', 'x', 'y', 'lb', 'rb'];
    proto.TEMP_PAD_KEYS = TEMP_PAD_KEYS;
    proto.isTempEquipKey = validTempKey;
    const normalizeUnique = (raw, ok) => {
        const out = {}, used = {};
        if (!raw || typeof raw !== 'object') return out;
        Object.keys(raw).forEach((id) => {
            const v = String(raw[id] || '').toLowerCase();
            if (ok(v) && !used[v]) { out[id] = v; used[v] = 1; }
        });
        return out;
    };
    proto.normalizeTempEquipKeys = function (raw) { return normalizeUnique(raw, validTempKey); };
    proto.normalizeTempPadKeys = function (raw) { return normalizeUnique(raw, (v) => TEMP_PAD_KEYS.indexOf(v) !== -1); };
    const getter = (field) => function (L, weaponId) { return (L && L[field] && L[field][weaponId]) || ''; };
    const setter = (field, norm, ok) => function (shipId, weaponId, key) {
        const L = this.getLoadout(shipId);
        const k = String(key || '').toLowerCase();
        L[field] = this[norm](L[field]);
        Object.keys(L[field]).forEach((id) => { if (k && L[field][id] === k) delete L[field][id]; });
        if (ok(k)) L[field][weaponId] = k; else delete L[field][weaponId];
        this.setLoadout(shipId, L);
        return L[field][weaponId] || '';
    };
    proto.getTempEquipKey = getter('tempEquipKeys');
    proto.getTempPadKey = getter('tempPadKeys');
    proto.setTempEquipKey = setter('tempEquipKeys', 'normalizeTempEquipKeys', validTempKey);
    proto.setTempPadKey = setter('tempPadKeys', 'normalizeTempPadKeys', (v) => TEMP_PAD_KEYS.indexOf(v) !== -1);

    const baseNormalize = proto.normalizeLoadout;
    proto.normalizeLoadout = function (src) {
        const L = baseNormalize.call(this, src);
        L.abilityKeys = this.normalizeAbilityKeys(src && src.abilityKeys);
        L.tempEquipKeys = this.normalizeTempEquipKeys(src && src.tempEquipKeys);
        L.tempPadKeys = this.normalizeTempPadKeys(src && src.tempPadKeys);
        L.weaponKeys = this.normalizeWeaponKeys(src && src.weaponKeys);
        L.weaponKeySets = this.normalizeWeaponKeySets(src && src.weaponKeySets);
        const all = String((src && src.allFireKey) || 'space').toLowerCase();
        L.allFireKey = KEYS.indexOf(all) !== -1 ? all : 'space';
        const temp = String((src && src.tempFireKey) || 'space').toLowerCase();
        L.tempFireKey = KEYS.indexOf(temp) !== -1 ? temp : 'space';
        // Heal saved loadouts where a slot shares the ALL key.
        Object.keys(L.weaponKeys).forEach((slot) => {
            if (L.weaponKeys[slot] === L.allFireKey) delete L.weaponKeys[slot];
        });
        return L;
    };

    /** Key that fires a temporary (picked up / bought) weapon, whichever it is: default SPACE. */
    proto.getTempFireKey = function (L) {
        return (L && L.tempFireKey) || 'space';
    };
    proto.setTempFireKey = function (shipId, key) {
        const L = this.getLoadout(shipId);
        const k = String(key || '').toLowerCase();
        L.tempFireKey = KEYS.indexOf(k) !== -1 ? k : 'space';
        this.setLoadout(shipId, L);
        return L.tempFireKey;
    };

    /** Key that fires every weapon at once (the ALL tile): default SPACE. */
    proto.getAllFireKey = function (L) {
        return (L && L.allFireKey) || 'space';
    };

    proto.cycleAllFireKey = function (shipId) {
        const L = this.getLoadout(shipId);
        const cur = this.getAllFireKey(L);
        const next = KEYS[(KEYS.indexOf(cur) + 1) % KEYS.length];
        L.allFireKey = next;
        // Keys stay unique: a slot holding the new ALL key takes the old one.
        L.weaponKeys = this.normalizeWeaponKeys(L.weaponKeys);
        Object.keys(L.weaponKeys).forEach((slot) => {
            if (L.weaponKeys[slot] !== next) return;
            if (cur === 'space') delete L.weaponKeys[slot];
            else L.weaponKeys[slot] = cur;
        });
        this.setLoadout(shipId, L);
        return L.allFireKey;
    };

    /** Fire key of a weapon slot: 'space' | 'a' | 's' | 'd'. */
    proto.getWeaponFireKey = function (L, index) {
        const m = L && L.weaponKeys && L.weaponKeys[String(Math.max(0, Math.round(Number(index) || 0)))];
        return m || 'space';
    };

    /** Every key that fires a weapon slot. */
    proto.getWeaponKeySet = function (L, index) {
        const slot = String(Math.max(0, Math.round(Number(index) || 0)));
        const set = L && L.weaponKeySets && L.weaponKeySets[slot];
        if (Array.isArray(set)) return set.slice();
        const legacy = L && L.weaponKeys && L.weaponKeys[slot];
        return [legacy || 'space'];
    };

    proto.setWeaponKeySet = function (shipId, index, keys) {
        const L = this.getLoadout(shipId);
        const slot = String(Math.max(0, Math.round(Number(index) || 0)));
        L.weaponKeySets = this.normalizeWeaponKeySets(L.weaponKeySets);
        L.weaponKeySets[slot] = KEYS.filter((k) => (keys || []).indexOf(k) !== -1);
        // Keep the single-key field in step (slot badge, older readers): the first A / S / D key, else none.
        L.weaponKeys = this.normalizeWeaponKeys(L.weaponKeys);
        const solo = L.weaponKeySets[slot].find((k) => k !== 'space');
        if (solo) L.weaponKeys[slot] = solo; else delete L.weaponKeys[slot];
        this.setLoadout(shipId, L);
        return L.weaponKeySets[slot].slice();
    };

    proto.toggleWeaponKey = function (shipId, index, key) {
        const set = this.getWeaponKeySet(this.getLoadout(shipId), index);
        const k = String(key || '').toLowerCase();
        const at = set.indexOf(k);
        if (at === -1) set.push(k); else set.splice(at, 1);
        return this.setWeaponKeySet(shipId, index, set);
    };

    proto.setWeaponFireKey = function (shipId, index, key) {
        const L = this.getLoadout(shipId);
        const k = String(key || 'space').toLowerCase();
        const slot = String(Math.max(0, Math.round(Number(index) || 0)));
        L.weaponKeys = this.normalizeWeaponKeys(L.weaponKeys);
        if (k === 'a' || k === 's' || k === 'd') L.weaponKeys[slot] = k;
        else delete L.weaponKeys[slot];
        L.weaponKeySets = this.normalizeWeaponKeySets(L.weaponKeySets);
        L.weaponKeySets[slot] = [k === 'a' || k === 's' || k === 'd' ? k : 'space'];
        this.setLoadout(shipId, L);
        return this.getWeaponFireKey(L, index);
    };

    /** SPACE → A → S → D → SPACE. */
    proto.cycleWeaponFireKey = function (shipId, index) {
        const L = this.getLoadout(shipId);
        const cur = this.getWeaponFireKey(L, index);
        const allKey = this.getAllFireKey(L);
        let next = KEYS[(KEYS.indexOf(cur) + 1) % KEYS.length];
        // Skip the ALL key — that key already fires every weapon.
        if (next === allKey && next !== 'space') next = KEYS[(KEYS.indexOf(next) + 1) % KEYS.length];
        return this.setWeaponFireKey(shipId, index, next);
    };
})();
