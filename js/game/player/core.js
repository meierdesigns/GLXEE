"use strict";

// Player management
class PlayerManager {
    constructor() {
        this.player = {
            x: 105,
            y: 270,
            width: 30,
            height: 24,
            speed: 4,
            color: 'var(--gray-1000)',
            type: 'spaceship',
            minY: 0,
            maxY: 276
        };
        this.maxHealth = 100;
        this.health = this.maxHealth;
        this.shield = 0;
        this.shieldMax = 0;
        this.shieldRegen = 0;
        this.maxEnergy = 0;
        this.energy = 0;
        this.energyRegen = 0;
        this.energyIdleDraw = 0;
        this.energyDrainMul = 1;
        this.shotEnergyCost = 4;
        this.lastShotAt = 0;
        this.continuousFireLevel = 0;
        this.chargeEnergyPerSec = 12;
        this.shieldAbsorbEnergyPerDmg = 0.5;
        this.boostEnergyPerSec = 32;
        this.boostSpeedMul = 1.55;
        this.armor = 0;
        this.damageReduction = 0;
        this.reflectChance = 0;
        this.defenseMechanisms = [];
        this.currentShipModel = null;
        // Brief hit-immunity right after entering a stage (ms left), so the
        // ship can't be shredded mid fly-in before the player has control.
        this.invuln = 0;
    }

    isSystemsOnline() {
        return this.maxEnergy > 0 && this.energy > 0;
    }

    update(keys, deltaTime = 16.67) {
        const dt = deltaTime / 1000;
        if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - deltaTime);
        // Pixel hit mask (set-ship-model.js): built once the art is loaded,
        // rebuilt when ship / size change; a cheap key check otherwise.
        if (this.refreshPlayerHitMask) this.refreshPlayerHitMask();

        // Energy regen net of idle draw (idle pauses when offline / empty)
        if (this.maxEnergy > 0) {
            let net = this.energyRegen || 0;
            if (this.energy > 0) {
                net -= (this.energyIdleDraw || 0) * 0.85;
            }
            this.energy = Math.max(0, Math.min(this.maxEnergy, this.energy + net * dt));
        }

        // Shift boost (charge_drive): speed up while held and powered
        if (typeof chargeSystem !== 'undefined' && keys) {
            const shiftHeld = !!(keys['Shift'] || keys['ShiftLeft'] || keys['ShiftRight']);
            const canBoost = shiftHeld && chargeSystem.hasDriveCharge() && this.isSystemsOnline();
            if (canBoost) {
                if (!chargeSystem.isDriveCharging()) chargeSystem.beginDriveCharge();
                else chargeSystem.updateDriveCharge();
                const boostDrain = (this.boostEnergyPerSec != null)
                    ? this.boostEnergyPerSec
                    : (chargeSystem.getBoostDrainPerSec ? chargeSystem.getBoostDrainPerSec() : 32);
                this.energy = Math.max(0, this.energy - boostDrain * dt);
                if (this.energy <= 0) {
                    chargeSystem.releaseDriveCharge();
                }
            } else if (chargeSystem.isDriveCharging()) {
                chargeSystem.releaseDriveCharge();
            }
            chargeSystem.tickShieldEffects(this, deltaTime);
        }

        const speedMultiplier = deltaTime / 16.67;
        let chargeMul = 1;
        if (typeof chargeSystem !== 'undefined' && chargeSystem.isDriveCharging()
            && this.isSystemsOnline()) {
            chargeMul = chargeSystem.getMoveSpeedMul();
        }
        let tetherMul = 1;
        if (typeof enemyManager !== 'undefined' && enemyManager.getTetherSpeedMul) {
            tetherMul = enemyManager.getTetherSpeedMul();
        }
        let diffSpeedMul = 1;
        if (typeof difficultyConfigManager !== 'undefined') {
            const dp = difficultyConfigManager.profiles[difficultyConfigManager.current];
            if (dp && dp.playerSpeedMul > 0) diffSpeedMul = dp.playerSpeedMul;
        }
        // Power-ups (power-crates.js): AFTERBURNER speeds up, FREEZE trap only chills (slow).
        let perkMul = 1;
        if (typeof pickupManager !== 'undefined' && pickupManager.getMoveSpeedMul) {
            perkMul = pickupManager.getMoveSpeedMul();
            const repair = pickupManager.getRepairPerSec(this.maxHealth);
            if (repair > 0 && this.health > 0) this.health = Math.min(this.maxHealth, this.health + repair * dt);
        }
        const moveSpeed = this.player.speed * speedMultiplier * chargeMul * tetherMul * diffSpeedMul * perkMul;
        // Sluice / warp fly-in owns the ship's position — ignore stick input so it cannot steer into a wall.
        const gateEnter = typeof objectiveManager !== 'undefined'
            && objectiveManager.isGateEnter && objectiveManager.isGateEnter();

        // Pilot ship stays on continuous float coords. Lattice stepMove/snap
        // (cell often 4–20 logical px) teleported in jerks instead of adding
        // velocity each frame; FX/bullets keep the Game-Boy raster separately.
        if (typeof game !== 'undefined') {
            const canvasHeight = game.internalHeight || game.baseHeight || 300;
            const canvasWidth = game.internalWidth || game.baseWidth || 200;
            // Full vertical playfield — upper band is open to the player.
            this.player.minY = 0;
            this.player.maxY = canvasHeight - this.player.height;

            // The ship's centre (its guns) may reach either edge, so enemies
            // bouncing along the walls stay hittable.
            const halfW = this.player.width / 2;
            // Arrow keys only: A / S / D fire assigned weapon groups.
            let dx = 0;
            let dy = 0;
            if (!gateEnter) {
                if (keys['ArrowLeft']) dx -= moveSpeed;
                if (keys['ArrowRight']) dx += moveSpeed;
                if (keys['ArrowUp']) dy -= moveSpeed;
                if (keys['ArrowDown']) dy += moveSpeed;
            }
            this.player.x += dx;
            this.player.y += dy;
            this.player.x = Math.max(-halfW, Math.min(canvasWidth - halfW, this.player.x));
            this.player.y = Math.max(this.player.minY, Math.min(this.player.maxY, this.player.y));
            // Pressing on against the bottom edge = fly back down the corridor (transit runs read this).
            this.player.backtrack = !gateEnter && !!keys['ArrowDown'] && this.player.y >= this.player.maxY - 6;
        } else {
            let dx = 0;
            let dy = 0;
            if (!gateEnter) {
                if (keys['ArrowLeft']) dx -= moveSpeed;
                if (keys['ArrowRight']) dx += moveSpeed;
                if (keys['ArrowUp']) dy -= moveSpeed;
                if (keys['ArrowDown']) dy += moveSpeed;
            }
            this.player.x += dx;
            this.player.y += dy;
            this.player.x = Math.max(0, Math.min(200 - this.player.width, this.player.x));
            this.player.y = Math.max(this.player.minY, Math.min(this.player.maxY, this.player.y));
        }

        const diverting = typeof chargeSystem !== 'undefined'
            && chargeSystem.isWeaponCharging()
            && chargeSystem.stats.shieldDivert;
        // Same 2.5s post-hit pause as enemy shields — without it regen
        // restocks the barrier between shots and dying becomes impossible.
        const shieldRegenReady = !this.shieldHitAt
            || (Date.now() - this.shieldHitAt > 2500);
        if (!diverting && shieldRegenReady && this.shieldMax > 0
            && this.shieldRegen > 0 && this.shield < this.shieldMax) {
            const mechs = this.defenseMechanisms || [];
            const canRegen = !mechs.length
                || mechs.indexOf('shield_regen') !== -1
                || this.shieldRegen > 0;
            if (canRegen) {
                this.shield = Math.min(
                    this.shieldMax,
                    this.shield + this.shieldRegen * dt
                );
            }
        }
    }

    getPosition() {
        return this.player;
    }

    /** Empty = broken; it stays down until recharged to a quarter. */
    updateShieldBreak() {
        const st = this.shieldState || (this.shieldState = { broken: false, at: null });
        const broken = st.broken ? this.shield < this.shieldMax * 0.25 : this.shield < 0.5;
        if (broken !== st.broken) { st.broken = broken; st.at = Date.now(); }
        return st;
    }

    takeDamage(damage) {
        if (typeof game !== 'undefined' && game.cheatSystem && game.cheatSystem.cheats && game.cheatSystem.cheats.godMode) {
            return false;
        }
        if (this.invuln > 0) return false;
        // Dodge items: a hit is evaded completely.
        if (this.abilityDodge > 0 && Math.random() < this.abilityDodge) {
            this.dodgedAt = Date.now();
            return false;
        }

        let hpDamage = Number(damage) || 0;
        // BARRIER power-up (power-crates.js).
        if (typeof pickupManager !== 'undefined' && pickupManager.getDamageTakenMul) hpDamage *= pickupManager.getDamageTakenMul();
        const online = this.isSystemsOnline();
        const costPer = Math.max(0.01, Number(this.shieldAbsorbEnergyPerDmg) || 0.5);
        const maxAbsByEnergy = online ? (this.energy / costPer) : 0;
        this.updateShieldBreak();
        const usableShield = online && !this.shieldState.broken ? Math.min(this.shield, maxAbsByEnergy) : 0;
        const savedShield = this.shield;

        let shieldUsed = 0;
        if (hpDamage > 0 && typeof enemyManager !== 'undefined' && enemyManager.applyDefenseToDamage) {
            const target = {
                armor: this.armor,
                shield: usableShield,
                damageReduction: this.damageReduction,
                reflectChance: this.reflectChance,
                defenseMechanisms: this.defenseMechanisms
            };
            hpDamage = enemyManager.applyDefenseToDamage(target, hpDamage);
            if (target.shieldHitAt) this.shieldHitAt = target.shieldHitAt;
            shieldUsed = Math.max(0, usableShield - (target.shield || 0));
            this.shield = savedShield - shieldUsed;
            if (shieldUsed > 0) {
                this.energy = Math.max(0, this.energy - shieldUsed * costPer);
            }
        } else if (hpDamage > 0 && usableShield > 0) {
            const absorbed = Math.min(usableShield, hpDamage);
            this.shield = savedShield - absorbed;
            this.energy = Math.max(0, this.energy - absorbed * costPer);
            hpDamage -= absorbed;
            shieldUsed = absorbed;
            this.shieldHitAt = Date.now();
        } else if (hpDamage > 0) {
            this.shieldHitAt = Date.now();
        }

        // Hull flash when armor eats damage; shield spark when the barrier soaks it.
        this.hitSpark = hpDamage > 0 ? 'hull' : (shieldUsed > 0 ? 'shield' : 'hull');

        if (typeof chargeSystem !== 'undefined' && chargeSystem.onPlayerHitWhileCharging) {
            chargeSystem.onPlayerHitWhileCharging();
            if (typeof bulletManager !== 'undefined') {
                bulletManager.chargeLevel = chargeSystem.getWeaponChargeLevel();
            }
        }

        if (hpDamage > 0 && this.armor > 0) this.armorHitAt = Date.now();   // plates flash (render/core.js)
        this.updateShieldBreak();
        this.health -= hpDamage;
        if (this.health <= 0) {
            this.health = 0;
            return true;
        }
        return false;
    }

    getHealth() {
        return this.health;
    }

    getMaxHealth() {
        return this.maxHealth;
    }

    getShield() {
        return this.shield;
    }

    getShieldMax() {
        return this.shieldMax;
    }

    getEnergy() {
        return this.energy;
    }

    getMaxEnergy() {
        return this.maxEnergy;
    }

    spendEnergy(amount) {
        const cost = Math.max(0, Number(amount) || 0);
        if (!this.isSystemsOnline() || this.energy + 0.000001 < cost) return false;
        this.energy = Math.max(0, this.energy - cost);
        return true;
    }

    getShotEnergyCost() {
        const base = Math.max(0, Number(this.shotEnergyCost) || 0);
        if (!base) return 0;
        if (Date.now() - (this.lastShotAt || 0) > 900) this.continuousFireLevel = 0;
        return base * (1 + Math.min(3, (this.continuousFireLevel || 0) * 0.12));
    }

    registerShot() {
        const now = Date.now();
        if (now - (this.lastShotAt || 0) > 900) this.continuousFireLevel = 0;
        this.continuousFireLevel = Math.min(25, (this.continuousFireLevel || 0) + 1);
        this.lastShotAt = now;
    }

    getChargeEnergyPerSec() {
        return Math.max(0, Number(this.chargeEnergyPerSec) || 0);
    }

    reset() {
        let canvasWidth = 200;
        let canvasHeight = 300;

        if (typeof game !== 'undefined') {
            canvasWidth = game.internalWidth || game.baseWidth || 200;
            canvasHeight = game.internalHeight || game.baseHeight || 300;
        }

        this.applyFixedFootprint();
        this.player.x = (canvasWidth / 2) - (this.player.width / 2);
        this.player.y = canvasHeight - this.player.height - 20;
        this.player.minY = 0;
        this.player.maxY = canvasHeight - this.player.height;

        this.health = this.maxHealth;
        this.shield = this.shieldMax;
        this.energy = this.maxEnergy;
        // Covers the fly-in animation plus a short grace period after it.
        this.invuln = 2000;
    }
}
