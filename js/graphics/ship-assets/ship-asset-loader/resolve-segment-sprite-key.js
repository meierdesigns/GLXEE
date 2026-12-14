"use strict";

import { extendClass } from '../../../core/extend-class-module.js';

import { ShipAssetLoader } from './core.js';

// ShipAssetLoader methods, split from ship-asset-loader.js.
extendClass(ShipAssetLoader, {
    /**
     * Resolve PNG key for a hull segment. wingRight falls back to mirrored wingLeft.
     */
    resolveSegmentSpriteKey(shipModel, segmentId) {
        const base = this.getSpriteNameForShip(shipModel);
        if (!base || typeof shipLoadoutManager === 'undefined'
            || !shipLoadoutManager.segmentSpriteKey) {
            return null;
        }
        const sid = String(segmentId || '');
        const tryKeys = [];
        if (sid === 'wingRight') {
            tryKeys.push(shipLoadoutManager.segmentSpriteKey(base, 'wingRight'));
            tryKeys.push(shipLoadoutManager.segmentSpriteKey(base, 'wingLeft'));
            tryKeys.push(shipLoadoutManager.segmentSpriteKey(base, 'wing'));
        } else if (sid === 'wingLeft') {
            tryKeys.push(shipLoadoutManager.segmentSpriteKey(base, 'wingLeft'));
            tryKeys.push(shipLoadoutManager.segmentSpriteKey(base, 'wing'));
        } else {
            tryKeys.push(shipLoadoutManager.segmentSpriteKey(base, sid));
        }
        if (typeof spriteLoader === 'undefined' || !spriteLoader.getSprite) return tryKeys[0] || null;
        for (let i = 0; i < tryKeys.length; i++) {
            if (tryKeys[i] && spriteLoader.getSprite(tryKeys[i])) return tryKeys[i];
        }
        return tryKeys[0] || null;
    },

    /**
     * Resolve segment shape variant override from profile.
     * Returns null if no override is set for this segment.
     */
    resolveSegmentVariantOverride(shipModel, segmentId) {
        // Wizard PARTS step: shapes picked before any profile exists.
        const preview = shipModel && shipModel.previewSegmentShapes;
        if (preview) {
            const v = preview[segmentId === 'wingLeft' || segmentId === 'wingRight' ? 'wing' : segmentId];
            if (v != null) return v;
        }
        if (!shipModel || !segmentId || typeof profileManager === 'undefined') {
            return null;
        }
        const shipId = shipModel.id;
        if (!shipId) return null;
        const isWing = segmentId === 'wingLeft' || segmentId === 'wingRight';
        const profileSegmentId = isWing && profileManager.getWingStyleSymmetry
            && profileManager.getWingStyleSymmetry(shipId)
            ? 'wing'
            : segmentId;
        const picked = profileManager.getSegmentShapeVariant(shipId, profileSegmentId);
        if (picked != null) return picked;
        // No own choice: the default set for this start profile (Asset-Gen → Hull Segments).
        const profile = profileManager.hasActiveProfile && profileManager.hasActiveProfile() ? profileManager.getActiveProfile() : null;
        const faction = shipModel.faction || (profile && profile.faction);
        return this.areaDefaultVariant(faction, shipId, isWing ? 'wing' : segmentId);
    },

    /** Default style of a hull area per faction and start hull, or null (then the built-in pick applies). */
    areaDefaultVariant(faction, shipId, area) {
        let all = null;
        try { all = JSON.parse(localStorage.getItem('vf_area_defaults_v1') || 'null'); } catch (e) { all = null; }
        const v = all && all[faction + '|' + shipId + '|' + area];
        return Number.isInteger(v) ? v : null;
    },
});
