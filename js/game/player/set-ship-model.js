"use strict";

// Fixed in-game player ship width (internal pixels, before contentScale).
const PLAYER_FOOTPRINT_WIDTH = 18;
// Fixed scale: in-game pixels per layout unit (18 px for the 36-unit default
// hull). The ship and its guns keep their size however areas are moved —
// a wider layout makes the ship wider, it no longer shrinks to fit.
const PLAYER_UNIT_SCALE = PLAYER_FOOTPRINT_WIDTH / 36;
// Reference hull size the hangar views fit to (not the edited layout).
const PLAYER_REF_W = 36;
const PLAYER_REF_H = 28;

// PlayerManager methods, split from player.js.
// Same-faction bonus: ship faction === pilot (profile) faction.
const OWN_FACTION_BONUS = { speed: 0.08, maxHealth: 0.12, armor: 0.12, damage: 0.10 };

extendClass(PlayerManager, {
    /** { matched, faction, speed, maxHealth, armor, damage } — fractions; all 0 when the hull is of another faction. */
    getOwnFactionBonus(shipModel) {
        const none = { matched: false, faction: null, speed: 0, maxHealth: 0, armor: 0, damage: 0 };
        try {
            const profile = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile) ? profileManager.getActiveProfile() : null;
            const cfg = (shipModel && shipModel.id && typeof shipConfigManager !== 'undefined') ? shipConfigManager.getConfig(shipModel.id) : null;
            const shipFaction = String((shipModel && shipModel.faction) || (cfg && cfg.faction) || '').toLowerCase();
            const own = String((profile && profile.faction) || '').toLowerCase();
            if (!shipFaction || !own || shipFaction !== own) return none;
            return Object.assign({ matched: true, faction: own }, OWN_FACTION_BONUS);
        } catch (e) { return none; }
    },

    setShipModel(shipModel) {
        if (!shipModel) return;

        this.currentShipModel = shipModel;

        // Flying a hull of your own faction grants bonuses (percent of the base stat).
        const fb = this.getOwnFactionBonus(shipModel);
        this.ownFactionBonus = fb;
        this.player.speed = Math.round((shipModel.speed || 4) * (1 + fb.speed) * 100) / 100;
        this.maxHealth = Math.round((shipModel.maxHealth || 100) * (1 + fb.maxHealth));
        this.health = this.maxHealth;
        this.armor = Math.round((Number(shipModel.armor) || 0) * (1 + fb.armor));
        this.abilityDodge = Number(shipModel.abilityDodge) || 0;

        let shieldMax = Number(shipModel.shieldMax);
        let shieldRegen = Number(shipModel.shieldRegen);
        let damageReduction = Number(shipModel.damageReduction);
        let reflectChance = Number(shipModel.reflectChance);
        let mechs = Array.isArray(shipModel.defenseMechanisms)
            ? shipModel.defenseMechanisms.slice()
            : (Array.isArray(shipModel.abilities) ? shipModel.abilities.slice() : []);

        if ((!shieldMax || shieldMax <= 0) && typeof shipLoadoutManager !== 'undefined'
            && shipLoadoutManager.computeDefenseStats) {
            const stats = shipLoadoutManager.computeDefenseStats(
                shipModel.abilities || mechs
            , shipModel && shipModel.id);
            shieldMax = stats.shieldMax;
            shieldRegen = stats.shieldRegen;
            damageReduction = stats.damageReduction;
            reflectChance = stats.reflectChance;
            mechs = stats.mechs;
        }

        this.shieldMax = Math.max(0, Math.round(shieldMax || 0));
        this.shieldRegen = Math.max(0, shieldRegen || 0);
        this.damageReduction = Math.max(0, damageReduction || 0);
        this.reflectChance = Math.max(0, reflectChance || 0);
        this.defenseMechanisms = mechs;
        this.shield = this.shieldMax;
        this.shieldType = shieldTypeFromItems((shipModel.abilities || []).concat(mechs));
        this.player.shieldColor = this.shieldType.color;

        if (typeof chargeSystem !== 'undefined') {
            chargeSystem.syncFromShipModel(shipModel);
        }

        if (shipModel.energyStats || shipModel.hasEnergyCore != null) {
            this.maxEnergy = Math.max(0, Math.round(Number(shipModel.maxEnergy) || 0));
            this.energyRegen = Math.max(0, Number(shipModel.energyRegen) || 0);
            this.energyIdleDraw = Math.max(0, Number(shipModel.energyIdleDraw) || 0);
            this.energyDrainMul = Math.max(0.4, Number(shipModel.energyDrainMul) || 1);
            this.shotEnergyCost = Math.max(0, Number(shipModel.shotEnergyCost) || 0);
            this.chargeEnergyPerSec = Math.max(0, Number(shipModel.chargeEnergyPerSec) || 0);
            this.shieldAbsorbEnergyPerDmg = Math.max(0, Number(shipModel.shieldAbsorbEnergyPerDmg) || 0.5);
            this.boostEnergyPerSec = Math.max(0, Number(shipModel.boostEnergyPerSec) || 0);
            this.boostSpeedMul = Math.max(1, Number(shipModel.boostSpeedMul) || 1);
        } else if (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.computeEnergyStats) {
            const es = shipLoadoutManager.computeEnergyStats(shipModel.loadout || {
                weapons: shipModel.availableWeapons || [],
                defenses: [],
                abilities: shipModel.abilities || [],
                energy: shipModel.energy || []
            }, shipModel && shipModel.id);
            this.maxEnergy = es.maxEnergy;
            this.energyRegen = es.regen;
            this.energyIdleDraw = es.idleDraw;
            this.energyDrainMul = es.drainMul;
            this.shotEnergyCost = es.shotCost;
            this.chargeEnergyPerSec = es.chargePerSec;
            this.shieldAbsorbEnergyPerDmg = es.shieldAbsorbPerDmg;
            this.boostEnergyPerSec = es.boostPerSec;
            this.boostSpeedMul = es.boostSpeedMul;
        } else {
            this.maxEnergy = 0;
            this.energyRegen = 0;
            this.energyIdleDraw = 0;
        }
        this.energy = this.maxEnergy;

        this.applyFixedFootprint();

        // Full vertical playfield — ignore legacy ship-lane minY (was ~200).
        this.player.minY = 0;
        if (typeof game !== 'undefined') {
            const canvasHeight = game.internalHeight || game.baseHeight || 300;
            this.player.maxY = canvasHeight - this.player.height;
        } else if (shipModel.maxY !== undefined) {
            this.player.maxY = shipModel.maxY;
        }
    },

    /**
     * The in-game ship always occupies the same footprint, whatever the
     * loadout size; the renderer fits the model into it (aspect kept).
     */
    applyFixedFootprint() {
        const contentScale = (typeof game !== 'undefined' && game && game.contentScale != null)
            ? Math.max(0.5, Math.min(3, Number(game.contentScale) || 1))
            : 1;
        const playerSizeMul = (typeof uiAppearanceManager !== 'undefined'
            && uiAppearanceManager.getPlayerSizeMul)
            ? uiAppearanceManager.getPlayerSizeMul() : 1;
        const model = this.currentShipModel || {};
        const mw = Math.max(1, Number(model.width || model.nativeWidth) || 20);
        const mh = Math.max(1, Number(model.height || model.nativeHeight) || 16);
        // Wide layouts (long wings) used to make the ship huge: cap the
        // footprint at 1.3× the reference size, keeping the aspect.
        const k = Math.min(PLAYER_UNIT_SCALE, (PLAYER_FOOTPRINT_WIDTH * 1.3) / mw, (PLAYER_FOOTPRINT_WIDTH * 1.3) / mh);
        this.player.width = Math.max(8, Math.round(mw * k * contentScale * playerSizeMul));
        this.player.height = Math.max(8, Math.round(mh * k * contentScale * playerSizeMul));
        this.refreshPlayerHitMask();
    },

    /**
     * Pixel hit mask of the player ship: the model rendered offscreen exactly
     * as GraphicsManager.renderPlayerShip fits it into the footprint, so hits
     * need real hull pixels (not the empty box between the wings).
     * Retries on later frames while the ship art is still loading.
     */
    refreshPlayerHitMask() {
        const p = this.player;
        const model = (typeof graphicsManager !== 'undefined' && graphicsManager.currentPlayerModel) || this.currentShipModel;
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        if (!p || !model || !loader || !loader.renderShip || (loader.isLoaded && !loader.isLoaded())
            || typeof document === 'undefined') {
            p && (p.collision = null);
            return;
        }
        const W = Math.max(1, Math.round(p.width));
        const H = Math.max(1, Math.round(p.height));
        const key = [model.id || model.name, model.width, model.height, W, H, model.moduleCount || 0].join('|');
        if (this._hitMaskKey === key && p.collision) return;
        const k = 3; // sub-pixel resolution
        const mw = Math.max(1, model.width || W);
        const mh = Math.max(1, model.height || H);
        const fit = Math.max(0.25, Math.min(W / mw, H / mh));
        try {
            const c = document.createElement('canvas');
            c.width = W * k;
            c.height = H * k;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            loader.renderShip(ctx, model, ((W - mw * fit) / 2) * k, ((H - mh * fit) / 2) * k, fit * k, null, 0, {
                showThrusterGlow: false,
                allowColorMountSprites: true
            });
            const data = ctx.getImageData(0, 0, c.width, c.height).data;
            const grid = [];
            let solid = 0;
            let minC = c.width;
            let maxC = -1;
            let minR = c.height;
            let maxR = -1;
            for (let r = 0; r < c.height; r++) {
                const row = new Array(c.width);
                for (let q = 0; q < c.width; q++) {
                    const on = data[(r * c.width + q) * 4 + 3] > 40 ? 1 : 0;
                    row[q] = on;
                    if (on) {
                        solid += 1;
                        if (q < minC) minC = q;
                        if (q > maxC) maxC = q;
                        if (r < minR) minR = r;
                        if (r > maxR) maxR = r;
                    }
                }
                grid.push(row);
            }
            if (solid < 4) { p.collision = null; return; } // art not ready yet
            const pw = W / c.width;
            const ph = H / c.height;
            p.collision = {
                sprite: grid,
                colors: {},
                drawW: W,
                drawH: H,
                insetL: maxC >= minC ? minC * pw : 0,
                insetT: maxR >= minR ? minR * ph : 0,
                insetR: maxC >= minC ? (c.width - 1 - maxC) * pw : 0,
                insetB: maxR >= minR ? (c.height - 1 - maxR) * ph : 0,
                _maskTrust: null
            };
            this._hitMaskKey = key;
        } catch (e) {
            p.collision = null;
        }
    },

    getCurrentShipModel() {
        return this.currentShipModel;
    },
});
