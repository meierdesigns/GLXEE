"use strict";

// ProfileManager: what the SHIP DESIGN / SHIPYARD trees allow. Without a profile (profile wizard) = level 0.
extendClass(ProfileManager, {
    startShipIdOf(profile) {
        return profile ? (profile.startShipId || (profile.ownedShipIds || [])[0] || this.getStarterShipId()) : null;
    },

    /** Level a tree node has for free: the areas and the class the start hull comes with. */
    inherentShipSkill(node, profile) {
        const start = this.startShipIdOf(profile);
        if (!node || !start || typeof shipLoadoutManager === 'undefined') return 0;
        if (node.shipArea) return shipLoadoutManager.getShipRoleOffAreas(start).indexOf(node.shipArea) < 0 ? 1 : 0;
        return node.shipClass === start ? 1 : 0;
    },

    shipSkill(nodeId, profile) {
        return profile ? this.getStationUpgradeLevel(nodeId, profile) : 0;
    },

    isShipAreaUnlocked(area, profile) {
        const p = profile || this.getActiveProfile();
        const id = { front: 'sf_nose', wing: 'sf_wing', back: 'sf_aft' }[area];
        return !p || !id || this.shipSkill(id, p) > 0;
    },

    isShipClassUnlocked(shipId, profile) {
        const p = profile || this.getActiveProfile();
        const id = { player_scrap: 'sf_class_starfighter', player_interceptor: 'sf_class_interceptor', player_heavy: 'sf_class_heavy', player_assault: 'sf_class_assault' }[shipId];
        return !p || !id || this.shipSkill(id, p) > 0;
    },

    shipSizeLimit(profile) {
        const [width, height] = SHIP_SIZE_STEPS[Math.min(4, this.shipSkill('sf_size', profile))];
        return { width, height };
    },

    /** How many shapes (besides STANDARD) are offered per area. */
    shipShapeCount(profile, area) {
        const lv = this.shipSkill('sf_shapes_' + area, profile);
        return lv >= 3 ? Infinity : 1 + 2 * lv;
    },
});
