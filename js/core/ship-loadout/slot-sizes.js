"use strict";

// Slot sizes per slot (replaces "area level = size of every slot").
//
//   size = base + upgrades, capped at L
//   base: almost everything starts S. Only a single centre-line weapon
//         mount (nose gun) starts at M — wing pairs, defense, ability and
//         energy stay S until upgraded in the hangar slot menu (S → M → L).
//
// Area upgrades still open new slots (see ship-areas.js); they no longer
// change slot size. Stored as
//   profile.shipUpgrades[shipId].slotLevels = { 'weapon:1': 1, ... }
(function slotSizes() {
    const MAX = 2;
    const key = (kind, index) => String(kind) + ':' + Math.max(0, Math.round(Number(index) || 0));

    const slm = ShipLoadoutManager.prototype;

    /** True when this slot is a mirrored pair (two half-size sockets). */
    slm.isSplitSlot = function (shipId, kind, index) {
        if (kind !== 'weapon') return false;
        const i = Math.max(0, Math.round(Number(index) || 0));
        const L = this.getLoadout(shipId);
        const m = this.getStoredWeaponMount ? this.getStoredWeaponMount(L, i) : null;
        if (m) {
            const area = String(m.area || m.kind || '').toLowerCase();
            return area === 'wing'
                || !!m.split
                || m.mx != null
                || m.my != null
                || m.mirrorNx != null
                || m.mirrorNy != null;
        }
        // Classic layout: slot 0 is the single nose gun, the rest are wing pairs.
        return i > 0;
    };

    slm.getSlotBaseSizeLevel = function (shipId, kind, index) {
        // Fresh hull: only the single nose/core weapon is M. Everything else
        // (wings, defense, ability, energy) is S so new profiles aren't all-M.
        if (kind === 'weapon' && !this.isSplitSlot(shipId, kind, index)) return 1;
        return 0;
    };

    /**
     * Size factor per weapon slot for the layout. Single guns: S 0.5, M 0.7, L 1 (the full gun).
     * Split (wing) guns: each step above S makes the weapon 25% bigger — and its
     * shots (see shootWithShipWeapon). { slotIndex: factor }, 1 omitted.
     */
    slm.getWeaponSlotScales = function (shipId) {
        const out = {};
        if (!this.getSlotSizeLevel) return out;
        const L = this.getLoadout(shipId);
        const slots = (L.weaponSlots && L.weaponSlots.length ? L.weaponSlots : L.weapons) || [];
        slots.forEach((id, i) => {
            if (!id) return;
            const level = this.getSlotSizeLevel(shipId, 'weapon', i);
            if (!this.isSplitSlot(shipId, 'weapon', i)) {
                // Single (centre-line) guns: L is the full gun size, M a clearly smaller one, S smaller still.
                const f = [0.5, 0.7, 1][Math.max(0, Math.min(2, level))];
                if (f !== 1) out[i] = f;
                return;
            }
            const step = level - this.getSlotBaseSizeLevel(shipId, 'weapon', i);
            if (step > 0) out[i] = 1 + 0.25 * step;
        });
        return out;
    };

    /** Loadout copy carrying the weapon slot size factors for buildLayout. */
    slm.withWeaponSlotScales = function (shipId, loadout) {
        return Object.assign({}, loadout, { weaponSlotScales: this.getWeaponSlotScales(shipId) });
    };

    slm.getSlotUpgradeLevel = function (shipId, kind, index) {
        if (typeof profileManager === 'undefined' || !profileManager.getSlotUpgradeLevels) return 0;
        const levels = profileManager.getSlotUpgradeLevels(shipId);
        const direct = levels[key(kind, index)];
        if (direct != null) return Number(direct) || 0;
        // Accept the legacy plural weapon key used by older saved profiles.
        if (kind === 'weapon' && levels[key('weapons', index)] != null) {
            return Number(levels[key('weapons', index)]) || 0;
        }
        return 0;
    };

    /**
     * Size level (0 S, 1 M, 2 L) of a slot. Without an index, the largest
     * slot of that kind counts — "does this part fit anywhere".
     * Upgrade UI uses this raw value (split wings start S and grow S→M→L).
     */
    slm.getSlotSizeLevel = function (shipId, kind, index) {
        if (index == null) {
            const caps = this.getSlotCaps(shipId, this.resolveModelClass(shipId));
            const n = kind === 'weapon'
                ? (this.weaponMountSlots ? this.weaponMountSlots(caps.weapons) : caps.weapons)
                : caps[this.kindToLoadoutKey(kind)];
            let best = 0;
            for (let i = 0; i < Math.max(1, Number(n) || 1); i++) {
                best = Math.max(best, this.getSlotSizeLevel(shipId, kind, i));
            }
            return best;
        }
        const ov = this.getSlotSizeOverride ? this.getSlotSizeOverride(shipId, kind, index) : null;
        if (ov != null) return Math.max(0, Math.min(MAX, ov));
        return Math.min(MAX, this.getSlotBaseSizeLevel(shipId, kind, index)
            + this.getSlotUpgradeLevel(shipId, kind, index));
    };

    /**
     * Size that governs fit + inventory footprint. A split weapon mount is a
     * pair of half-sockets whose complete mount is at least M — so M guns
     * fit wing/split slots even while the upgrade ladder still starts at S.
     */
    slm.getSlotEffectiveSizeLevel = function (shipId, kind, index) {
        if (index == null) {
            const caps = this.getSlotCaps(shipId, this.resolveModelClass(shipId));
            const n = kind === 'weapon'
                ? (this.weaponMountSlots ? this.weaponMountSlots(caps.weapons) : caps.weapons)
                : caps[this.kindToLoadoutKey(kind)];
            let best = 0;
            for (let i = 0; i < Math.max(1, Number(n) || 1); i++) {
                best = Math.max(best, this.getSlotEffectiveSizeLevel(shipId, kind, i));
            }
            return best;
        }
        let have = this.getSlotSizeLevel(shipId, kind, index);
        if (kind === 'weapon' && this.isSplitSlot && this.isSplitSlot(shipId, kind, index)
            && !(this.isSlotSizeExempt && this.isSlotSizeExempt(shipId, kind, index))) {
            have = Math.max(have, 1);
        }
        return have;
    };

    slm.getMaxSlotSizeLevel = function () {
        return MAX;
    };


    // ── Merge / split of empty slots (replaces resource slot upgrades) ──
    // entry.slotMerge = { 'weapon:1': [3, 5] }: host slot -> donor indices it
    // swallowed (stack; last merged is released first). Donors are hidden.
    const mergeMap = (shipId, create) => {
        if (typeof profileManager === 'undefined') return null;
        const p = profileManager.getActiveProfile && profileManager.getActiveProfile();
        if (!p) return null;
        if (!p.shipUpgrades) { if (!create) return null; p.shipUpgrades = {}; }
        const id = String(shipId || '');
        if (!p.shipUpgrades[id]) { if (!create) return null; p.shipUpgrades[id] = { frameLevel: 0 }; }
        const e = p.shipUpgrades[id];
        if (!e.slotMerge) { if (!create) return null; e.slotMerge = {}; }
        return e.slotMerge;
    };

    slm.isSlotAbsorbed = function (shipId, kind, index) {
        const m = mergeMap(shipId, false);
        if (!m) return false;
        const i = Math.round(Number(index) || 0);
        const pre = kind + ':';
        return Object.keys(m).some((k) => k.indexOf(pre) === 0 && (m[k] || []).indexOf(i) !== -1);
    };

    const setLevel = (shipId, kind, index, level) => {
        const p = profileManager.getActiveProfile();
        const id = String(shipId || '');
        if (!p.shipUpgrades[id]) p.shipUpgrades[id] = { frameLevel: 0 };
        const e = p.shipUpgrades[id];
        if (e.slotSizeOverride) delete e.slotSizeOverride[key(kind, index)]; // merging/splitting works from the real level again
        if (!e.slotLevels) e.slotLevels = {};
        // slm is the prototype: its methods need the live manager as `this` (they read the profile's loadout).
        const baseLv = (typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : slm).getSlotBaseSizeLevel(shipId, kind, index);
        e.slotLevels[key(kind, index)] = Math.max(0, level - baseLv);
        // Below its base size (a cut-down nose slot): remember the exact level.
        if (level < baseLv) { e.slotSizeOverride = e.slotSizeOverride || {}; e.slotSizeOverride[key(kind, index)] = level; }
    };

    /** Connect two empty same-kind slots of equal size: host grows one step, donor is absorbed. */
    slm.mergeEmptySlots = function (shipId, kind, hostIdx, donorIdx) {
        if (hostIdx === donorIdx) return { ok: false, reason: 'SAME SLOT' };
        const L = this.getLoadout(shipId);
        const list = this.getSlotList(L, kind); // positional (slotLists), same as the grid reads
        if (list[hostIdx] || list[donorIdx]) return { ok: false, reason: 'SLOT NOT EMPTY' };
        if (this.isSlotAbsorbed(shipId, kind, hostIdx) || this.isSlotAbsorbed(shipId, kind, donorIdx)) return { ok: false, reason: 'SLOT MERGED' };
        const a = this.getSlotSizeLevel(shipId, kind, hostIdx);
        const b = this.getSlotSizeLevel(shipId, kind, donorIdx);
        if (a !== b) return { ok: false, reason: 'SAME SIZE ONLY' };
        if (a >= MAX) return { ok: false, reason: 'MAX SIZE' };
        const m = mergeMap(shipId, true);
        if (!m) return { ok: false, reason: 'NO PROFILE' };
        const hk = key(kind, hostIdx);
        (m[hk] = m[hk] || []).push(donorIdx);
        setLevel(shipId, kind, hostIdx, a + 1);
        // Merged slots form a capsule stack: single-slot packing no longer applies to them.
        const pe = profileManager.getActiveProfile().shipUpgrades[String(shipId || '')];
        if (pe && pe.slotPacked) { delete pe.slotPacked[key(kind, hostIdx)]; delete pe.slotPacked[key(kind, donorIdx)]; }
        profileManager.save();
        return { ok: true, size: a + 1 };
    };

    /**
     * Self-heal: a host may only swallow as many donors as it grew in size. Older saves (from a merge that
     * failed halfway) kept donors hidden while the host stayed small - release those so the slot comes back.
     */
    slm.repairSlotMerges = function (shipId) {
        const m = mergeMap(shipId, false);
        if (!m) return false;
        let changed = false;
        Object.keys(m).forEach((hk) => {
            const parts = hk.split(':');
            const kind = parts[0];
            const idx = Number(parts[1]);
            const donors = m[hk];
            if (!Array.isArray(donors)) { delete m[hk]; changed = true; return; }
            const allowed = Math.max(0, this.getSlotSizeLevel(shipId, kind, idx) - this.getSlotBaseSizeLevel(shipId, kind, idx));
            while (donors.length > allowed) { donors.pop(); changed = true; }
            if (!donors.length) { delete m[hk]; changed = true; }
        });
        if (changed) profileManager.save();
        return changed;
    };

    /** Fixed size level a slot was cut down to (e.g. a base-M nose slot split into S), or null. */
    slm.getSlotSizeOverride = function (shipId, kind, index) {
        const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile && profileManager.getActiveProfile();
        const e = p && p.shipUpgrades && p.shipUpgrades[String(shipId || '')];
        const v = e && e.slotSizeOverride && e.slotSizeOverride[key(kind, index)];
        return v == null ? null : Number(v);
    };

    /** Slot that exists only as a cell in the inventory grid (cut out of another slot): no pin on the ship's outer view. */
    slm.isSlotGridOnly = function (shipId, kind, index) {
        const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile && profileManager.getActiveProfile();
        const e = p && p.shipUpgrades && p.shipUpgrades[String(shipId || '')];
        return !!(e && e.slotGridOnly && e.slotGridOnly[key(kind, index)]);
    };

    /** buildHangarSlots for the ship's outer view: grid-only slots are left out. */
    slm.buildOuterHangarSlots = function (shipId, modelClass, merged) {
        const res = this.buildHangarSlots(shipId, modelClass, merged);
        if (res && Array.isArray(res.slots)) {
            res.slots = res.slots.filter((sl) => !sl || !this.isSlotGridOnly(shipId, sl.kind, sl.index));
        }
        return res;
    };

    /** Slots cut out of a wing pair are real S slots (no "split mount counts as M" bump). */
    slm.isSlotSizeExempt = function (shipId, kind, index) {
        const m = mergeMap(shipId, false);
        const p = profileManager.getActiveProfile && profileManager.getActiveProfile();
        const e = p && p.shipUpgrades && p.shipUpgrades[String(shipId || '')];
        return !!(e && e.slotExemptS && e.slotExemptS[key(kind, index)]);
    };

    /**
     * Cut one S slot out of an empty wing-pair weapon slot that only counts as M by the split-mount rule:
     * both halves become real S slots (the original + a brand-new extra slot). Returns the new slot index or null.
     */
    slm.splitBaseSlot = function (shipId, kind, index) {
        if (kind !== 'weapon' || typeof profileManager === 'undefined') return null;
        const wingPair = !!(this.isSplitSlot && this.isSplitSlot(shipId, kind, index));
        // Wing pair that only counts as M, or the base-M single nose gun.
        if (wingPair) {
            if (this.isSlotSizeExempt(shipId, kind, index) || this.getSlotSizeLevel(shipId, kind, index) > 0) return null;
        } else if (this.getSlotSizeLevel(shipId, kind, index) !== 1) return null;
        if (!profileManager.usesWeaponSlotPurchase || !profileManager.usesWeaponSlotPurchase()) return null;
        const L = this.getLoadout(shipId);
        const list = L.weaponSlots || L.weapons || [];
        if (list[index]) return null;
        const p = profileManager.getActiveProfile();
        const id = String(shipId || '');
        if (!p.shipUpgrades) p.shipUpgrades = {};
        if (!p.shipUpgrades[id]) p.shipUpgrades[id] = { frameLevel: 0 };
        const e = p.shipUpgrades[id];
        const caps = this.getSlotCaps(id, this.resolveModelClass(id));
        const newIndex = this.weaponMountSlots ? this.weaponMountSlots(caps.weapons) : (Number(caps.weapons) || 0);
        e.weaponSlotsBought = (Number(e.weaponSlotsBought) || 0) + 1;
        e.slotExemptS = e.slotExemptS || {};
        e.slotExemptS[key(kind, index)] = true;
        if (!wingPair) { e.slotSizeOverride = e.slotSizeOverride || {}; e.slotSizeOverride[key(kind, index)] = 0; }
        e.slotExemptS[key(kind, newIndex)] = true;
        e.slotGridOnly = e.slotGridOnly || {};
        e.slotGridOnly[key(kind, newIndex)] = true;
        profileManager.save();
        return newIndex;
    };

    // ── Capsules: a merged empty slot is a collapsed capsule of its member slots. Click spreads it
    // into its single slots, right-click folds them back. entry.slotCapsule = { 'weapon:1': [3, 5] }.
    const capsuleStore = (shipId, create) => {
        const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile && profileManager.getActiveProfile();
        const e = p && p.shipUpgrades && p.shipUpgrades[String(shipId || '')];
        if (!e) return null;
        if (!e.slotCapsule) { if (!create) return null; e.slotCapsule = {}; }
        return e.slotCapsule;
    };

    /** {state:'closed',n} for a merged capsule host, {state:'open',host,n} for any member of a spread one, else null. */
    slm.getCapsuleInfo = function (shipId, kind, index) {
        const m = mergeMap(shipId, false);
        const st = m && m[key(kind, index)];
        // A merged slot is only a packed STACK (pill + ×N) when it was packed as one; a plain merge is just a bigger slot.
        if (st && st.length && this.isSlotPackedStack(shipId, kind, index)) return { state: 'closed', host: index, n: st.length + 1 };
        if (st && st.length) return null;
        const c = capsuleStore(shipId, false);
        if (!c) return null;
        const pre = kind + ':';
        const hk = Object.keys(c).find((k) => k.indexOf(pre) === 0
            && (Number(k.slice(pre.length)) === index || (c[k] || []).indexOf(index) !== -1));
        if (!hk) return null;
        return { state: 'open', host: Number(hk.slice(pre.length)), n: c[hk].length + 1 };
    };

    slm.expandCapsule = function (shipId, kind, hostIdx) {
        const m = mergeMap(shipId, false);
        const st = m && m[key(kind, hostIdx)];
        if (!st || !st.length) return false;
        const donors = st.slice();
        const c = capsuleStore(shipId, true);
        if (!c) return false;
        if (!this.releaseSlotsForPart(shipId, kind, hostIdx, 0)) return false;
        c[key(kind, hostIdx)] = donors;
        profileManager.save();
        return true;
    };

    slm.collapseCapsule = function (shipId, kind, index) {
        const info = this.getCapsuleInfo(shipId, kind, index);
        if (!info || info.state !== 'open') return { ok: false, reason: 'NOT SPREAD' };
        const c = capsuleStore(shipId, false);
        const hk = key(kind, info.host);
        const donors = (c[hk] || []).slice();
        const L = this.getLoadout(shipId);
        const list = this.getSlotList(L, kind); // positional (slotLists), same as the grid reads
        if ([info.host].concat(donors).some((i) => list[i])) return { ok: false, reason: 'EMPTY ALL SLOTS FIRST' };
        // Restore the merge directly: pairwise mergeEmptySlots() refuses the 2nd+ donor (host already grew, so
        // the "same size only" check fails) — capsules of 3+ slots could never be folded back.
        const m = mergeMap(shipId, true);
        if (!m) return { ok: false, reason: 'NO PROFILE' };
        m[key(kind, info.host)] = donors.slice();
        setLevel(shipId, kind, info.host, this.getSlotBaseSizeLevel(shipId, kind, info.host) + donors.length);
        delete c[hk];
        profileManager.save();
        return { ok: true };
    };

    /**
     * Pack one empty slot: it joins the nearest existing packed capsule / stack of the same kind
     * (badge ×N+1); with none around it becomes a single packed capsule of its own.
     */
    slm.packIntoStack = function (shipId, kind, index) {
        const res = this.buildHangarSlots(shipId);
        const all = ((res && res.slots) || []).filter((x) => x && x.kind === kind);
        const me = all.find((x) => x.index === index);
        if (!me || !me.empty) return { ok: false, reason: 'SLOT NOT EMPTY' };
        if (this.getCapsuleInfo(shipId, kind, index) || this.isSlotAbsorbed(shipId, kind, index)) return { ok: false, reason: 'ALREADY IN A CAPSULE' };
        const m = mergeMap(shipId, true);
        if (!m) return { ok: false, reason: 'NO PROFILE' };
        // Stack hosts: closed capsules first, then single packed capsules; nearest index wins.
        const hosts = all.filter((x) => x.index !== index && x.empty && !this.isSlotAbsorbed(shipId, kind, x.index)).map((x) => {
            const ci = this.getCapsuleInfo(shipId, kind, x.index);
            const closed = !!(ci && ci.state === 'closed');
            const solo = !ci && this.isSlotPacked(shipId, kind, x.index);
            return (closed || solo) ? { idx: x.index, closed: closed } : null;
        }).filter(Boolean).sort((p, q) => (q.closed - p.closed) || Math.abs(p.idx - index) - Math.abs(q.idx - index));
        for (const h of hosts) {
            const hk = key(kind, h.idx);
            const donors = (m[hk] || []).length;
            if (donors + 1 >= 3) continue; // stack is full (max ×3)
            (m[hk] = m[hk] || []).push(index);
            setLevel(shipId, kind, h.idx, this.getSlotBaseSizeLevel(shipId, kind, h.idx) + m[hk].length);
            flagStack(shipId, kind, h.idx, index);
            profileManager.save();
            return { ok: true, stacked: true, host: h.idx, n: m[hk].length + 1 };
        }
        const r = this.setSlotPacked(shipId, kind, index, true);
        return r.ok ? { ok: true, stacked: false, n: 1 } : r;
    };

    /** Drop a packed capsule / stack onto another one: they become one stack (max ×3 slots in total). */
    slm.stackInto = function (shipId, kind, hostIdx, srcIdx) {
        if (hostIdx === srcIdx) return { ok: false, reason: 'SAME SLOT' };
        const m = mergeMap(shipId, true);
        if (!m) return { ok: false, reason: 'NO PROFILE' };
        const hk = key(kind, hostIdx), sk = key(kind, srcIdx);
        const hostN = (m[hk] || []).length + 1, srcN = (m[sk] || []).length + 1;
        if (hostN + srcN > 3) return { ok: false, reason: 'STACK FULL (MAX ×3)' };
        const moved = [srcIdx].concat(m[sk] || []);
        m[hk] = (m[hk] || []).concat(moved);
        delete m[sk];
        setLevel(shipId, kind, srcIdx, this.getSlotBaseSizeLevel(shipId, kind, srcIdx));
        setLevel(shipId, kind, hostIdx, this.getSlotBaseSizeLevel(shipId, kind, hostIdx) + m[hk].length);
        flagStack(shipId, kind, hostIdx, srcIdx);
        profileManager.save();
        return { ok: true, n: m[hk].length + 1 };
    };

    /**
     * Right-click on ONE slot of a spread capsule: only that slot is packed away; the capsule record is dropped,
     * so its other slots stay as ordinary single slots (they are not folded with it).
     */
    slm.packSlotFromCapsule = function (shipId, kind, index) {
        const info = this.getCapsuleInfo(shipId, kind, index);
        if (!info || info.state !== 'open') return { ok: false, reason: 'NOT SPREAD' };
        const c = capsuleStore(shipId, false);
        const hk = key(kind, info.host);
        const saved = c && c[hk] ? c[hk].slice() : null;
        if (c) delete c[hk];
        const r = this.packIntoStack(shipId, kind, index);
        if (!r.ok && c && saved) c[hk] = saved; // e.g. the slot holds a part: leave the capsule alone
        else profileManager.save();
        return r;
    };

    slm.isSlotPackedStack = function (shipId, kind, index) {
        const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile && profileManager.getActiveProfile();
        const e = p && p.shipUpgrades && p.shipUpgrades[String(shipId || '')];
        return !!(e && e.slotPacked && e.slotPacked[key(kind, index)] === 2);
    };
    const flagStack = (shipId, kind, host, donor) => {
        const pe = profileManager.getActiveProfile().shipUpgrades[String(shipId || '')];
        pe.slotPacked = pe.slotPacked || {};
        pe.slotPacked[key(kind, host)] = 2;
        if (donor != null) delete pe.slotPacked[key(kind, donor)];
    };
    /** A single empty slot can be packed into a one-cell capsule (UI only; the slot keeps its size). */
    slm.isSlotPacked = function (shipId, kind, index) {
        const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile && profileManager.getActiveProfile();
        const e = p && p.shipUpgrades && p.shipUpgrades[String(shipId || '')];
        return !!(e && e.slotPacked && e.slotPacked[key(kind, index)]);
    };
    slm.setSlotPacked = function (shipId, kind, index, on) {
        const p = profileManager.getActiveProfile();
        const id = String(shipId || '');
        if (!p) return { ok: false, reason: 'NO PROFILE' };
        if (!p.shipUpgrades[id]) p.shipUpgrades[id] = { frameLevel: 0 };
        const e = p.shipUpgrades[id];
        if (on) {
            const sl = ((this.buildHangarSlots(shipId) || {}).slots || []).find((x) => x && x.kind === kind && x.index === index);
            if (!sl || !sl.empty) return { ok: false, reason: 'SLOT NOT EMPTY' };
            if (this.getCapsuleInfo(shipId, kind, index) || this.isSlotAbsorbed(shipId, kind, index)) return { ok: false, reason: 'ALREADY IN A CAPSULE' };
            (e.slotPacked = e.slotPacked || {})[key(kind, index)] = 1;
        } else if (e.slotPacked) {
            delete e.slotPacked[key(kind, index)];
        }
        profileManager.save();
        return { ok: true };
    };

    /**
     * Stack an empty slot with the nearest other empty slot of the same kind and size into a (closed) capsule.
     * Host = the lower index. Open-capsule members, merged donors and filled slots are never touched.
     */
    slm.stackEmptySlot = function (shipId, kind, index) {
        const res = this.buildHangarSlots(shipId);
        const all = ((res && res.slots) || []).filter((sl) => sl && sl.kind === kind);
        const me = all.find((sl) => sl.index === index);
        if (!me || !me.empty) return { ok: false, reason: 'SLOT NOT EMPTY' };
        if (this.isSlotAbsorbed(shipId, kind, index) || this.getCapsuleInfo(shipId, kind, index)) return { ok: false, reason: 'ALREADY STACKED' };
        const lv = this.getSlotSizeLevel(shipId, kind, index);
        const cands = all.filter((sl) => sl.index !== index && sl.empty
            && !this.isSlotAbsorbed(shipId, kind, sl.index) && !this.getCapsuleInfo(shipId, kind, sl.index)
            && this.getSlotSizeLevel(shipId, kind, sl.index) === lv)
            .sort((x, y) => Math.abs(x.index - index) - Math.abs(y.index - index));
        if (!cands.length) return { ok: false, reason: 'NO EMPTY PARTNER OF SAME SIZE' };
        let last = { ok: false, reason: 'CANNOT STACK' };
        for (const c of cands) {
            last = this.mergeEmptySlots(shipId, kind, Math.min(index, c.index), Math.max(index, c.index));
            if (last.ok) return Object.assign({ host: Math.min(index, c.index) }, last);
        }
        return last;
    };

    /** Release the most recently connected slot of an empty host; returns its index or null. */
    slm.splitLastSlot = function (shipId, kind, hostIdx) {
        const m = mergeMap(shipId, false);
        const st = m && m[key(kind, hostIdx)];
        if (!st || !st.length) return null;
        const donor = st[st.length - 1];
        const lv = this.getSlotSizeLevel(shipId, kind, hostIdx);
        return this.releaseSlotsForPart(shipId, kind, hostIdx, lv - 1) ? donor : null;
    };

    /** Part of size `partLv` placed in a bigger merged slot: shrink it left-aligned, free the rest. */
    slm.releaseSlotsForPart = function (shipId, kind, hostIdx, partLv) {
        const m = mergeMap(shipId, false);
        const hk = key(kind, hostIdx);
        if (!m || !m[hk] || !m[hk].length) return false;
        let lv = this.getSlotSizeLevel(shipId, kind, hostIdx);
        let changed = false;
        while (lv > partLv && m[hk].length) {
            m[hk].pop();
            lv -= 1;
            setLevel(shipId, kind, hostIdx, lv);
            changed = true;
        }
        if (!m[hk].length) delete m[hk];
        if (changed) profileManager.save();
        return changed;
    };

    const pm = ProfileManager.prototype;

    pm.getSlotUpgradeLevels = function (shipId, profile) {
        const p = profile || this.getActiveProfile();
        const entry = p && p.shipUpgrades && p.shipUpgrades[String(shipId || '')];
        return (entry && entry.slotLevels) || {};
    };

    /** Cost to grow a slot to `nextSize` (1 M, 2 L); split pairs cost 1.5×. */
    pm.getSlotUpgradeCost = function (nextSize, split) {
        const mul = split ? 1.5 : 1;
        const cost = nextSize >= 2
            ? { scrap: 140, ore: 50, crystal: 25 }
            : { scrap: 60, ore: 20 };
        Object.keys(cost).forEach((k) => { cost[k] = Math.round(cost[k] * mul); });
        return cost;
    };

    pm.canPurchaseSlotUpgrade = function (shipId, kind, index, profile) {
        return { ok: false, reason: 'CONNECT EMPTY SLOTS TO GROW' };
    };
    pm._legacyCanPurchaseSlotUpgrade = function (shipId, kind, index, profile) {
        const p = profile || this.getActiveProfile();
        if (!p || typeof economyConfig === 'undefined' || typeof shipLoadoutManager === 'undefined') {
            return { ok: false, reason: 'NO PROFILE' };
        }
        this.ensureEconomyDefaults(p);
        const id = String(shipId || '');
        if (!this.ownsShip(id, p)) return { ok: false, reason: 'NOT OWNED' };
        const size = shipLoadoutManager.getSlotSizeLevel(id, kind, index);
        if (size >= MAX) return { ok: false, reason: 'MAX SIZE', size: size };
        const cost = this.getSlotUpgradeCost(size + 1, shipLoadoutManager.isSplitSlot(id, kind, index));
        if (!economyConfig.canAfford(p.resources, cost)) {
            return { ok: false, reason: 'RESOURCES', cost: cost, size: size, nextSize: size + 1 };
        }
        return { ok: true, cost: cost, size: size, nextSize: size + 1 };
    };

    pm.purchaseSlotUpgrade = function (shipId, kind, index) {
        const p = this.getActiveProfile();
        const id = String(shipId || '');
        const check = this.canPurchaseSlotUpgrade(id, kind, index, p);
        if (!check.ok) return check;
        if (!this.spendResources(check.cost)) return { ok: false, reason: 'RESOURCES' };
        if (!p.shipUpgrades[id]) p.shipUpgrades[id] = { frameLevel: 0 };
        const entry = p.shipUpgrades[id];
        if (!entry.slotLevels) entry.slotLevels = {};
        const k = key(kind, index);
        entry.slotLevels[k] = (Number(entry.slotLevels[k]) || 0) + 1;
        this.save();
        return { ok: true, size: check.nextSize };
    };
})();
