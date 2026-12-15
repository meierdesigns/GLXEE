"use strict";

// ShipLoadoutManager: hull areas that can be switched off (nose, aft).
// Stored as loadout.disabledAreas = { front, back, wing }. The core always
// stays. A switched-off area is left out of the layout (not drawn, no
// bbox), its slots disappear, and parts that must live somewhere move to
// the core:
//   nose off → the nose weapon slot (weaponSlots[0]) is gone and emptied
//   aft off  → aft modules (ability pods, drives) sit at the core's tail
//   wings off → wing weapon slots (weaponSlots[1..]) are gone; the first
//               wing weapon moves into a free nose slot
const TOGGLEABLE_AREAS = ['front', 'wing', 'back'];

/**
 * Per-hull anatomy signature: which areas the stock profile is built without.
 * Matches starter-kit roleOff — scrap has no wings, interceptor no aft,
 * heavy no nose (core gun), assault keeps the full frame.
 */
const SHIP_ROLE_OFF_AREAS = {
    player_scrap: ['wing'],
    player: ['wing'],
    player_interceptor: ['back'],
    player_kronax_raider: ['back'],
    player_heavy: ['front'],
    player_assault: []
};

const SHIP_ROLE_CORE_GUN = {
    player_heavy: 'split'
};

extendClass(ShipLoadoutManager, {
    getToggleableAreas() {
        return TOGGLEABLE_AREAS.slice();
    },

    /** Area ids this hull profile is built without (nose / aft / wings). */
    getShipRoleOffAreas(shipId) {
        const id = String(shipId || '');
        const off = SHIP_ROLE_OFF_AREAS[id];
        return off ? off.slice() : [];
    },

    /** disabledAreas object for a hull's stock anatomy signature. */
    getShipRoleDisabledAreas(shipId) {
        const out = { front: false, back: false, wing: false };
        this.getShipRoleOffAreas(shipId).forEach((a) => {
            if (TOGGLEABLE_AREAS.indexOf(a) !== -1) out[a] = true;
        });
        return out;
    },

    /** Heavy (and similar) profiles mount the starter gun in the core. */
    getShipRoleCoreGun(shipId) {
        return SHIP_ROLE_CORE_GUN[String(shipId || '')] || null;
    },

    isAreaEnabled(shipId, areaId) {
        const off = this.getLoadout(shipId).disabledAreas || {};
        return !off[areaId];
    },

    setAreaEnabled(shipId, areaId, enabled) {
        if (TOGGLEABLE_AREAS.indexOf(areaId) === -1) return { ok: false, reason: 'INVALID' };
        // Switching an area ON needs its node in the SHIP DESIGN tree.
        if (enabled && typeof profileManager !== 'undefined' && profileManager.isShipAreaUnlocked
            && profileManager.getActiveProfile() && !profileManager.isShipAreaUnlocked(areaId)) return { ok: false, reason: 'LOCKED' };
        const L = this.getLoadout(shipId);
        L.disabledAreas = Object.assign({ front: false, back: false, wing: false }, L.disabledAreas || {});
        L.disabledAreas[areaId] = !enabled;
        // Slot 0 is only the nose gun while it is mounted there; a core or wing gun stays where it is.
        const own = (L.weaponMounts || {})['0'];
        const onNose = !own || own.area === 'front' || (own.area === 'hull' && own.seg === 'front');
        if (areaId === 'front' && !enabled && onNose) {
            // The nose gun moves to the first free wing slot (so the ship
            // keeps a weapon); with no free wing slot it is unequipped.
            const slots = (L.weaponSlots || L.weapons || []).slice();
            const noseGun = slots[0] || null;
            if (slots.length) slots[0] = null;
            if (noseGun) {
                const caps = this.getSlotCaps(shipId, this.resolveModelClass(shipId));
                const mounts = this.weaponMountSlots ? this.weaponMountSlots(caps.weapons) : caps.weapons;
                for (let i = 1; i < Math.max(2, mounts); i++) {
                    if (!slots[i]) {
                        slots[i] = noseGun;
                        break;
                    }
                }
            }
            while (slots.length && !slots[slots.length - 1]) slots.pop();
            L.weaponSlots = slots;
            L.weapons = slots.filter(Boolean);
        }
        if (areaId === 'wing' && !enabled) {
            const slots = (L.weaponSlots || L.weapons || []).slice();
            const wingGun = slots.slice(1).find(Boolean) || null;
            const noseFree = !slots[0] && !L.disabledAreas.front;
            const next = [noseFree ? wingGun : (slots[0] || null)];
            while (next.length && !next[next.length - 1]) next.pop();
            L.weaponSlots = next;
            L.weapons = next.filter(Boolean);
        }
        const saved = this.setLoadout(shipId, L);
        return { ok: true, loadout: saved };
    },
});

(function wrapAreaToggles() {
    const proto = ShipLoadoutManager.prototype;

    // Layout: drop switched-off segments and move their modules to the core.
    const baseSegments = proto.buildLayoutSegments;
    proto.buildLayoutSegments = function (ctx) {
        const res = baseSegments.call(this, ctx);
        const off = (ctx.L && ctx.L.disabledAreas) || {};
        if (!off.front && !off.back && !off.wing) return res;
        const center = res.segments.find((s) => s.id === 'center');
        const isOff = (id) => !!off[id] || (off.wing && (id === 'wingLeft' || id === 'wingRight'));
        res.segments = res.segments.filter((s) => !isOff(s.id));
        if (off.wing) {
            res.wingPanels.length = 0;
            // Wing mounts go with the wings.
            for (let i = ctx.parts.length - 1; i >= 0; i--) {
                const p = ctx.parts[i];
                if (p.face === 'left' || p.face === 'right') ctx.parts.splice(i, 1);
            }
            if (ctx.L) ctx.L.hideWingConnection = true;
        }
        const coreTop = center ? center.y : ctx.centerY;
        const coreBottom = center ? center.y + center.height : ctx.centerY + ctx.centerH;
        if (off.front) {
            // bbox starts at the core; nose parts (the nose gun) are gone.
            ctx.frontY = coreTop;
            for (let i = ctx.parts.length - 1; i >= 0; i--) {
                const p = ctx.parts[i];
                if (p.kind === 'weapon' && p.face === 'up' && p.y < coreTop && !(p.bodyMount && p.mountSegment !== 'front')) ctx.parts.splice(i, 1);
            }
            if (ctx.L) ctx.L.hideSpineFront = true;
        }
        if (off.back) {
            ctx.hullBottom = coreBottom;
            // Aft modules tuck into the lower core instead — inset from the
            // bottom edge, where the hull tapers and a pod would stick out.
            const inset = center ? Math.max(1, Math.round(center.height * 0.18)) : 1;
            ctx.parts.forEach((p) => {
                if (p.face === 'left' || p.face === 'right') return; // wing mounts stay
                if (p.y + p.height > coreBottom - inset) p.y = Math.max(coreTop, coreBottom - inset - p.height);
            });
            if (ctx.L) ctx.L.hideSpineBack = true;
        }
        if (off.front || off.back) {
            // layout.core (hull span the renderers use, e.g. for the engine
            // glow) must end where the hull now ends, not at the old aft.
            ctx.totalCoreH = Math.max(1, ctx.hullBottom - ctx.frontY);
        }
        return res;
    };

    /** An S part sitting in a bigger slot: the rest becomes its own S slot (merged donors first, then a built-in M). */
    proto.splitForSmallPart = function (shipId, kind, index) {
        const id = this.getSlotList(this.getLoadout(shipId), kind)[index];
        if (!id || !this.getPartSizeLevel || (this.getPartSizeLevel(kind, id) | 0) > 0) return;
        if (this.releaseSlotsForPart) this.releaseSlotsForPart(shipId, kind, index, 0);
        const donor = this.splitBaseSlot ? this.splitBaseSlot(shipId, kind, index, true) : null;
        if (donor == null) return;
        const entry = profileManager.getActiveProfile().shipUpgrades[String(shipId)];
        (entry.slotNear = entry.slotNear || {})[kind + ':' + donor] = kind + ':' + index;
        profileManager.save();
    };

    /** Saves made before the split rule: fix S parts that still sit in M / L slots. */
    proto.repairSmallInBig = function (shipId) {
        if (typeof profileManager === 'undefined' || !profileManager.getActiveProfile()) return;
        ['weapon', 'defense', 'ability', 'energy'].forEach((kind) => {
            (this.getSlotList(this.getLoadout(shipId), kind) || []).forEach((id, i) => {
                if (id) this.splitForSmallPart(shipId, kind, i);
            });
        });
    };

    // Keep the slot in the hangar's available-slot list when its area is
    // disabled. The area disappears from the ship layout, but the slot must
    // remain visible and reusable when the area is enabled again.
    const baseSlots = proto.buildHangarSlots;
    proto.buildHangarSlots = function (shipId, modelClass, model) {
        if (this.repairSlotMerges) this.repairSlotMerges(shipId);
        this.repairSmallInBig(shipId);
        const res = baseSlots.call(this, shipId, modelClass, model);
        if (res && res.slots && this.isSlotAbsorbed) {
            res.slots = res.slots.filter((sl) => !sl || !this.isSlotAbsorbed(shipId, sl.kind, sl.index));
        }
        return res;
    };

    // Nothing can be installed into the nose weapon slot while it is off.
    const baseSet = proto.setSlotModule;
    proto.setSlotModule = function (shipId, kind, slotIndex, moduleId) {
        // An item of this type dropped on / put into a packed capsule: unpack it first, the item lands in the freed S slot.
        if (moduleId && this.unpackForEquip) slotIndex = this.unpackForEquip(shipId, kind, Number(slotIndex) || 0);
        const nose = (Number(slotIndex) || 0) === 0;
        if (moduleId && kind === 'weapon') {
            const loadout = this.getLoadout(shipId);
            const mount = this.getStoredWeaponMount
                ? this.getStoredWeaponMount(loadout, Number(slotIndex) || 0)
                : null;
            const mountArea = mount && String(mount.area || '').toLowerCase();
            // When the nose is disabled, the remaining wing mount can be
            // compacted to slot index 0 by the hangar UI.
            const area = mountArea === 'center' || mountArea === 'hull' ? 'center'
                : (mountArea === 'front' ? 'front'
                    : (mountArea === 'wing'
                        ? 'wing'
                        : (nose && this.isAreaEnabled(shipId, 'front') ? 'front' : 'wing')));
            if (area !== 'center' && !this.isAreaEnabled(shipId, area)) {
                return { ok: false, reason: 'AREA_OFF', loadout: loadout };
            }
        }
        if (moduleId && this.isSlotAbsorbed && this.isSlotAbsorbed(shipId, kind, slotIndex)) {
            return { ok: false, reason: 'SLOT MERGED', loadout: this.getLoadout(shipId) };
        }
        const out = baseSet.call(this, shipId, kind, slotIndex, moduleId);
        if (moduleId && out && out.ok !== false && this.releaseSlotsForPart && this.getPartSizeLevel) {
            this.releaseSlotsForPart(shipId, kind, Number(slotIndex) || 0, this.getPartSizeLevel(kind, moduleId) | 0);
        }
        if (moduleId && out && out.ok !== false) this.splitForSmallPart(shipId, kind, Number(slotIndex) || 0);
        return out;
    };
})();

// No aft, no engine glow: the model's glow belongs to the aft section.
(function wrapAftGlow() {
    const proto = ShipLoadoutManager.prototype;
    const base = proto.applyLayoutToModel;
    if (!base) return;
    proto.applyLayoutToModel = function (model, shipId) {
        const res = base.apply(this, arguments);
        const target = model || res;
        const off = target && target.layout && target.layout.loadout && target.layout.loadout.disabledAreas;
        if (off && off.back) target.engineGlow = null;
        return res;
    };
})();
