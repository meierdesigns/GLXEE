"use strict";

/**
 * Modular ship layout — hull splits into front / center / back / wings.
 * Modules attach, replace a zone, insert between segments, or expand the hull.
 * Frame upgrades raise per-category slot caps + hull stats.
 */
const SPINE_JOINT_STYLES = ['strut', 'plate', 'double', 'hinge'];

/**
 * Settings of one hull joint ('spineFront' = nose↔core, 'spineBack' =
 * core↔aft). Each joint may override style / strength / offset in
 * loadout.spineJoints; unset values fall back to the shared spine fields.
 */
function resolveSpineJoint(loadout, jointId) {
    const lo = loadout || {};
    const own = (lo.spineJoints && lo.spineJoints[jointId]) || {};
    const pick = (key, shared) => (own[key] != null ? own[key] : shared);
    const width = Number(pick('width', lo.spineConnectionWidth)) || 0.18;
    return {
        style: SPINE_JOINT_STYLES.indexOf(pick('style', lo.spineConnectionStyle)) !== -1
            ? pick('style', lo.spineConnectionStyle) : 'strut',
        width: Math.max(0.05, Math.min(0.6, width)),
        // 0 = same as the start-side strength.
        widthEnd: Math.max(0, Math.min(0.6, Number(pick('widthEnd', lo.spineConnectionWidthEnd)) || 0)),
        x: Math.max(-1, Math.min(1, Number(pick('x', lo.spineConnectionX)) || 0))
    };
}
window.resolveSpineJoint = resolveSpineJoint;

class ShipLoadoutManager {
    constructor() {
        // Mounts use their native 8x8 component footprint. The renderer crops
        // transparent source margins, so the visible art fills this slot.
        this.moduleSize = 8;
        this.moduleGap = 0;
        /** Visible air gap between hull segments (layout units). */
        this.segmentGap = 0;
        this.wingGap = 0;
        /** Source-sprite UV bands used when segment PNGs are missing. */
        this.segmentUv = {
            front: { x: 0.28, y: 0.02, w: 0.44, h: 0.20 },
            center: { x: 0.32, y: 0.26, w: 0.36, h: 0.48 },
            back: { x: 0.30, y: 0.78, w: 0.40, h: 0.20 },
            wing: { x: 0.02, y: 0.30, w: 0.24, h: 0.40 }
        };
        this.coreSizes = {
            interceptor: { width: 10, height: 8 },
            starfighter: { width: 12, height: 10 },
            assault: { width: 14, height: 12 },
            heavy_fighter: { width: 16, height: 14 }
        };
        /** Base W/D/A/E slot caps by modelClass before frame upgrades. */
        this.baseSlotCaps = {
            // weapons = wing guns (mirrored pairs) on top of the nose gun:
            // mounts interceptor 1, starfighter 3, assault 3, heavy 5.
            interceptor: { weapons: 0, defenses: 1, abilities: 1, energy: 1 },
            starfighter: { weapons: 2, defenses: 1, abilities: 1, energy: 1 },
            assault: { weapons: 2, defenses: 2, abilities: 1, energy: 2 },
            heavy_fighter: { weapons: 4, defenses: 2, abilities: 2, energy: 2 }
        };
        this.maxFrameLevel = 9;
        /** Frame level → which category gains +1 slot (1-indexed rotation). Energy excluded. */
        this.frameSlotRotation = ['weapons', 'defenses', 'abilities'];
        this.heavyWeaponIds = {
            plasma: 1, missile: 1, nova: 1, pierce: 1, burst: 1, ion: 1
        };
    }

    getCoreSize(modelClass, model) {
        if (model) {
            const nw = Math.round(Number(model.nativeWidth) || 0);
            const nh = Math.round(Number(model.nativeHeight) || 0);
            if (nw >= 8 && nh >= 8) {
                return { width: nw, height: nh };
            }
            // Prefer pre-layout core dims if layout already applied
            if (model.layout && model.layout.core) {
                const cw = Math.round(Number(model.layout.core.width) || 0);
                const ch = Math.round(Number(model.layout.core.height) || 0);
                if (cw >= 8 && ch >= 8) {
                    return { width: cw, height: ch };
                }
            }
            if (!model.modular && !model.layout) {
                const w = Math.round(Number(model.width) || 0);
                const h = Math.round(Number(model.height) || 0);
                if (w >= 8 && h >= 8) {
                    return { width: w, height: h };
                }
            }
            if (model.sprite && model.sprite.length && model.sprite[0] && model.sprite[0].length) {
                return {
                    width: Math.max(8, model.sprite[0].length),
                    height: Math.max(8, model.sprite.length)
                };
            }
        }
        const key = String(modelClass || 'starfighter');
        return this.coreSizes[key] || this.coreSizes.starfighter;
    }

    getBaseSlotCaps(modelClass) {
        const key = String(modelClass || 'starfighter');
        const base = this.baseSlotCaps[key] || this.baseSlotCaps.starfighter;
        return {
            weapons: base.weapons,
            defenses: base.defenses,
            abilities: base.abilities,
            energy: base.energy != null ? base.energy : 1
        };
    }

    getFrameLevel(shipId) {
        if (typeof profileManager !== 'undefined' && profileManager.getShipFrameLevel) {
            return profileManager.getShipFrameLevel(shipId);
        }
        return 0;
    }

    /** Inventory a hull starts with [cols, rows]: the light interceptor 4 x 2 up to the heavy freighter 6 x 3. */
    inventoryStart(shipId) {
        return { player_interceptor: [4, 2], player_scrap: [5, 2], player_assault: [4, 3], player_heavy: [6, 3] }[String(shipId || '')] || [4, 2];
    }

    /** Inventory growth per frame level by hull: fast hulls grow slowly, freighters fast. */
    inventoryGrowth(shipId) {
        return { player_interceptor: 0.25, player_scrap: 0.5, player_assault: 0.5, player_heavy: 0.75 }[String(shipId || '')] || 1;
    }

    /**
     * Inventory grid of a ship. Start size from the start profile (hull + kit); each growth step adds
     * a column up to 8, then a row. Steps = frame level x growth (hull + start profile).
     */
    getInventoryGrid(shipId) {
        const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        const e = p && p.shipUpgrades && p.shipUpgrades[String(shipId || '')];
        const growth = e && Number(e.invGrowth) > 0 ? Number(e.invGrowth) : this.inventoryGrowth(shipId);
        const start = e && Array.isArray(e.invStart) ? e.invStart : this.inventoryStart(shipId);
        const c0 = Math.max(1, Math.min(8, Number(start[0]) || 4)), r0 = Math.max(1, Number(start[1]) || 2);
        const steps = Math.floor(this.getFrameLevel(shipId) * growth);
        const cols = Math.min(8, c0 + steps);
        return { cols, rows: Math.min(6, r0 + Math.max(0, steps - (cols - c0))) };
    }

    /**
     * Slot caps after frame upgrades.
     * Each frame level adds +1 to weapons → defenses → abilities (rotating).
     */
    getSlotCaps(shipId, modelClass) {
        const caps = this.getBaseSlotCaps(modelClass);
        const level = Math.max(0, Math.min(this.maxFrameLevel, this.getFrameLevel(shipId)));
        for (let i = 1; i <= level; i++) {
            const key = this.frameSlotRotation[(i - 1) % this.frameSlotRotation.length];
            caps[key] += 1;
        }
        return caps;
    }

    /** Hull bonuses from frame level: +8 HP and +1 armor per level. */
    getFrameHullBonus(shipId) {
        const level = this.getFrameLevel(shipId);
        return {
            maxHealth: level * 8,
            armor: level * 1
        };
    }

    emptyLoadout() {
        return { weapons: [], defenses: [], abilities: [], energy: [], fireMode: 'auto' };
    }

    normalizeFireMode(mode) {
        const m = String(mode || '').toLowerCase();
        return m === 'charge' ? 'charge' : 'auto';
    }

    normalizeWingJointSides(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const f = (v) => Math.max(0.01, Math.min(0.6, Number(v) || 0.1));
        return { up0: f(raw.up0), down0: f(raw.down0), up1: f(raw.up1), down1: f(raw.down1) };
    }

    normalizeLoadout(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const uniq = (arr) => {
            const out = [];
            const seen = {};
            (Array.isArray(arr) ? arr : []).forEach((id) => {
                const s = String(id || '');
                if (!s || seen[s]) return;
                seen[s] = true;
                out.push(s);
            });
            return out;
        };
        // Weapon slots are positional, not a set — the same weapon id can be
        // installed in more than one slot at once (e.g. twin lasers), so this
        // only drops empty entries and must NOT dedupe like uniq() does.
        const compact = (arr) => (Array.isArray(arr) ? arr : [])
            .map((id) => String(id || ''))
            .filter((s) => !!s);
        // Enemy-only abilities are dropped from player loadouts (old saves too).
        const abilities = uniq(src.abilities).filter((id) => !this.isEnergyId(id)
            && !(this.isEnemyOnlyAbility && this.isEnemyOnlyAbility(id)));
        // Energy cores may repeat (two identical cores stack their output). Older saves
        // kept the core in the ability list — only add those not already installed.
        const energyFromSrc = compact(src.energy).filter((id) => this.isEnergyId(id));
        const energyFromAbilities = uniq(src.abilities).filter((id) => this.isEnergyId(id)
            && energyFromSrc.indexOf(id) === -1);
        const energy = energyFromSrc.concat(energyFromAbilities);
        const defensesList = uniq(src.defenses).filter((id) => !this.isEnergyId(id));
        // Positional (hole-preserving) copies of the non-weapon lists: slot i keeps its part when
        // another slot is emptied. Dropped (→ null) whenever it disagrees with the compact list.
        const posList = (key, list) => {
            const raw = src.slotLists && Array.isArray(src.slotLists[key]) ? src.slotLists[key] : null;
            if (!raw) return null;
            const out = raw.map((id) => (id && list.indexOf(String(id)) !== -1 ? String(id) : null));
            const present = out.filter(Boolean);
            if (present.length !== list.length || list.some((id) => present.indexOf(id) === -1)) return null;
            return out;
        };
        return {
            slotLists: {
                defenses: posList('defenses', defensesList),
                abilities: posList('abilities', abilities),
                energy: posList('energy', energy)
            },
            weapons: compact(src.weapons),
            // Positional weapon slots (null = empty): slot 0 is the nose
            // mount, slot 1+ are wing pairs (one weapon mirrored on both
            // wings). Older loadouts without it use the weapons list as-is.
            weaponSlots: (Array.isArray(src.weaponSlots) ? src.weaponSlots : compact(src.weapons))
                .map((id) => (id ? String(id) : null)),
            // Where a lone weapon sits: null = nose tip (default), or the
            // wing the player dragged it onto.
            singleWeaponSide: src.singleWeaponSide === 'left' || src.singleWeaponSide === 'right'
                ? src.singleWeaponSide : null,
            defenses: defensesList,
            abilities: abilities,
            energy: energy,
            moduleOffsets: this.normalizeModuleOffsets(src.moduleOffsets),
            slotAnchors: this.normalizeSlotAnchors(src.slotAnchors),
            moduleScales: this.normalizeModuleScales(src.moduleScales),
            moduleSkins: this.normalizeModuleSkins(src.moduleSkins),
            slotSkins: this.normalizeSlotSkins(src.slotSkins),
            // Both wings share the same vertical shift and mirror their
            // horizontal distance from the centerline.
            wingOffsetY: Math.max(-1.5, Math.min(1.5, Number(src.wingOffsetY) || 0)),
            wingOffsetX: Math.max(-4, Math.min(4, Number(src.wingOffsetX) || 0)),
            wingConnectionY: Math.max(-1, Math.min(1, Number(src.wingConnectionY) || 0)),
            // Where the bridge meets the wing root: −1..1 of the wing's height.
            wingConnectionYEnd: Math.max(-1, Math.min(1, Number(src.wingConnectionYEnd) || 0)),
            wingConnectionWidth: Math.max(0.02, Math.min(0.5, Number(src.wingConnectionWidth) || 0.1)),
            wingRotation: Math.max(-180, Math.min(180, Number(src.wingRotation) || 0)),
            voxelScale: Math.max(0.2, Math.min(1.5, Number(src.voxelScale) || 0.5)),
            // 0 = follow the hull's voxelScale instead of its own value.
            wingConnectionVoxelScale: Math.max(0, Math.min(10, Number(src.wingConnectionVoxelScale) || 0)),
            wingLinkWidth: Math.max(0.2, Math.min(4, Number(src.wingLinkWidth) || 1)),
            wingLinkAt: Math.max(-60, Math.min(60, Number(src.wingLinkAt) || 0)),
            wingConnectionStyle: ['strut', 'plate', 'double', 'hinge'].indexOf(src.wingConnectionStyle) !== -1
                ? src.wingConnectionStyle
                : 'strut',
            // Fore/aft spine joints (nose→body→aft), tuned like the wing ones.
            spineConnectionStyle: ['strut', 'plate', 'double', 'hinge'].indexOf(src.spineConnectionStyle) !== -1
                ? src.spineConnectionStyle
                : 'strut',
            spineConnectionWidth: Math.max(0.05, Math.min(0.6, Number(src.spineConnectionWidth) || 0.18)),
            // End-side strength; 0 = same as the start-side strength.
            wingConnectionWidthEnd: Math.max(0, Math.min(0.5, Number(src.wingConnectionWidthEnd) || 0)),
            spineConnectionWidthEnd: Math.max(0, Math.min(0.6, Number(src.spineConnectionWidthEnd) || 0)),
            // Per-joint visibility, toggled from the outer parts' panels.
            hideWingConnection: src.hideWingConnection === true,
            hideSpineFront: src.hideSpineFront === true,
            hideSpineBack: src.hideSpineBack === true,
            // Hull areas switched off entirely (the core always stays).
            disabledAreas: {
                front: !!(src.disabledAreas && src.disabledAreas.front === true),
                back: !!(src.disabledAreas && src.disabledAreas.back === true),
                wing: !!(src.disabledAreas && src.disabledAreas.wing === true)
            },
            // Per-side wing joint extents {up0, down0, up1, down1} (0 = hull
            // end, 1 = wing end), in the same units as the strength values.
            // null = symmetric, taken from the two strength values.
            wingJointSides: this.normalizeWingJointSides(src.wingJointSides),
            // Per-joint overrides for nose↔core and core↔aft (see resolveSpineJoint).
            spineJoints: this.normalizeSpineJoints(src.spineJoints),
            // Drawn width of a link relative to the areas it joins (editor link tool).
            spineJointScale: Object.assign({}, src.spineJointScale),
            spineConnectionX: Math.max(-1, Math.min(1, Number(src.spineConnectionX) || 0)),
            segmentScale: this.normalizeSegmentScale(src.segmentScale),
            segmentOffset: this.normalizeSegmentOffset(src.segmentOffset),
            moduleOffset: this.normalizeModuleOffset(src.moduleOffset),
            segmentUv: src.segmentUv && typeof src.segmentUv === 'object'
                ? src.segmentUv
                : null,
            fireMode: this.fireModeFromAbilities(abilities, src.fireMode)
        };
    }

    normalizeModuleOffsets(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const out = {};
        ['weapon', 'defense', 'ability', 'energy'].forEach((kind) => {
            out[kind] = {};
            const values = src[kind] && typeof src[kind] === 'object' ? src[kind] : {};
            Object.keys(values).forEach((id) => {
                const value = values[id] && typeof values[id] === 'object' ? values[id] : {};
                out[kind][id] = {
                    x: Math.max(-0.45, Math.min(0.45, Number(value.x) || 0)),
                    y: Math.max(-0.45, Math.min(0.45, Number(value.y) || 0))
                };
            });
        });
        return out;
    }

    /**
     * Custom anchor for an EMPTY hangar slot (no module id to key an offset
     * to). Keyed by kind + slot index, absolute normalized position within
     * the layout bbox — lets the player pre-position a slot before equipping
     * anything, so it doesn't snap back to the generic defaultAnchor().
     */
    normalizeSlotAnchors(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const out = {};
        ['weapon', 'defense', 'ability', 'energy'].forEach((kind) => {
            out[kind] = {};
            const values = src[kind] && typeof src[kind] === 'object' ? src[kind] : {};
            Object.keys(values).forEach((idx) => {
                const value = values[idx] && typeof values[idx] === 'object' ? values[idx] : {};
                const nx = Number(value.nx);
                const ny = Number(value.ny);
                if (!isFinite(nx) || !isFinite(ny)) return;
                out[kind][idx] = {
                    nx: Math.max(0.04, Math.min(0.96, nx)),
                    ny: Math.max(0.06, Math.min(0.94, ny))
                };
            });
        });
        return out;
    }

    /** Store/clear a custom anchor for an empty slot (see normalizeSlotAnchors). */
    setEmptySlotAnchor(shipId, kind, index, nx, ny) {
        const loadout = this.getLoadout(shipId);
        const anchors = this.normalizeSlotAnchors(loadout.slotAnchors);
        anchors[kind] = anchors[kind] || {};
        const idx = String(Math.max(0, Math.round(Number(index) || 0)));
        if (nx == null || ny == null) {
            delete anchors[kind][idx];
        } else {
            anchors[kind][idx] = {
                nx: Math.max(0.04, Math.min(0.96, Number(nx) || 0.5)),
                ny: Math.max(0.06, Math.min(0.94, Number(ny) || 0.5))
            };
        }
        loadout.slotAnchors = anchors;
        const saved = this.setLoadout(shipId, loadout);
        return { ok: true, loadout: saved };
    }

    /** Per-slot cosmetic skin choice, independent of the module's own stats. */
    normalizeModuleSkins(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const out = {};
        ['weapon', 'defense', 'ability', 'energy'].forEach((kind) => {
            out[kind] = {};
            const values = src[kind] && typeof src[kind] === 'object' ? src[kind] : {};
            Object.keys(values).forEach((key) => {
                if (values[key]) out[kind][key] = String(values[key]);
            });
        });
        return out;
    }

    normalizeSlotSkins(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const out = {};
        ['weapon', 'defense', 'ability', 'energy'].forEach((kind) => {
            out[kind] = {};
            const values = src[kind] && typeof src[kind] === 'object' ? src[kind] : {};
            Object.keys(values).forEach((index) => {
                if (values[index]) out[kind][String(index)] = String(values[index]);
            });
        });
        return out;
    }
}
