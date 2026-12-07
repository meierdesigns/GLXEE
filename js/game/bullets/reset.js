"use strict";

// BulletManager methods, split from bullets.js.
extendClass(BulletManager, {
    /** Max ammo of a weapon type; 0 = it runs on energy instead. */
    weaponAmmoMax(weaponId) {
        const w = typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeapon
            ? weaponConfigManager.getWeapon(weaponId) : null;
        return Math.max(0, Number(w && w.ammoMax) || 0);
    },

    getAmmo(weaponId) {
        const max = this.weaponAmmoMax(weaponId);
        if (!max) return Infinity;
        if (!this.ammo) this.ammo = {};
        return this.ammo[weaponId] == null ? max : this.ammo[weaponId];
    },

    spendAmmo(weaponId, n) {
        const max = this.weaponAmmoMax(weaponId);
        if (!max) return true;
        if (typeof game !== 'undefined' && game.cheatSystem && game.cheatSystem.cheats && game.cheatSystem.cheats.infiniteAmmo) return true;
        const cur = this.getAmmo(weaponId);
        if (cur < (n || 1)) return false;
        this.ammo[weaponId] = cur - (n || 1);
        return true;
    },

    refillAmmo(weaponId, amount) {
        const max = this.weaponAmmoMax(weaponId);
        if (!max) return;
        this.ammo[weaponId] = Math.min(max, this.getAmmo(weaponId) + (amount == null ? max : amount));
    },

    /** Effect of one supply item. */
    applySupply(type) {
        if (type === 'cell') {
            if (typeof playerManager !== 'undefined' && playerManager.maxEnergy > 0) {
                playerManager.energy = Math.min(playerManager.maxEnergy, playerManager.energy + playerManager.maxEnergy * 0.5);
            }
            return;
        }
        Object.keys(this.ammo || {}).forEach((id) => this.refillAmmo(id, Math.ceil(this.weaponAmmoMax(id) * 0.5)));
    },

    /** Consume one item from the ship hold and apply it; false when none is left. */
    reloadFromSupply(type) {
        if (typeof profileManager === 'undefined' || !profileManager.useShipSupply || !profileManager.useShipSupply(type)) return false;
        this.applySupply(type);
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice(VF_SUPPLY[type].name + ' USED · ' + profileManager.countShipSupply(type) + ' LEFT', { color: VF_SUPPLY[type].color });
        }
        return true;
    },

    /**
     * Manual reload from one ammo pack. fireKey 'a' / 's' / 'd': the weapons on that key that are not full.
     * No fireKey (R): every empty weapon at once. A pack gives each of them half a magazine.
     */
    reloadWeapons(fireKey) {
        const model = this.currentShipModel;
        if (!model || typeof playerManager === 'undefined' || typeof profileManager === 'undefined' || !profileManager.useShipSupply) return false;
        const slots = this.getWeaponFirePositions(playerManager.getPosition()) || [];
        const ids = Array.from(new Set(slots
            .filter((s) => !fireKey || (s.keys || ['space']).indexOf(fireKey) !== -1)
            .map((s) => s.id)))
            .filter((id) => {
                const max = this.weaponAmmoMax(id);
                return max && (fireKey ? this.getAmmo(id) < max : this.getAmmo(id) < 1);
            });
        if (!ids.length) return false;
        const notice = (text, color) => {
            if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) levelInfoManager.showLootNotice(text, { color: color });
        };
        if (!profileManager.useShipSupply('ammo')) {
            notice('NO AMMO PACKS LEFT', '#ff5d5d');
            return false;
        }
        if (!this.ammo) this.ammo = {};
        ids.forEach((id) => this.refillAmmo(id, Math.ceil(this.weaponAmmoMax(id) * 0.5)));
        notice('RELOADED · ' + profileManager.countShipSupply('ammo') + ' PACKS LEFT', VF_SUPPLY.ammo.color);
        return true;
    },

    /** Weapon energy: an empty battery pulls a cell from the hold. */
    spendShotEnergy(cost) {
        if (playerManager.spendEnergy(cost)) return true;
        if (playerManager.isSystemsOnline && !playerManager.isSystemsOnline()) return false;
        return this.reloadFromSupply('cell') && playerManager.spendEnergy(cost);
    },

    reset() {
        // Detach from live lists first — releaseBullet refuses shells that are
        // still indexed on bullets/enemyBullets (dual-membership guard).
        const playerShots = this.bullets.splice(0, this.bullets.length);
        const enemyShots = this.enemyBullets.splice(0, this.enemyBullets.length);
        if (this.releaseBullet) {
            for (let i = 0; i < playerShots.length; i++) this.releaseBullet(playerShots[i]);
            for (let i = 0; i < enemyShots.length; i++) this.releaseBullet(enemyShots[i]);
        }
        this.shotType = 0;
        this.ammo = {}; // full again each stage (lazy: missing entry = full)
        this.tempWeapon = null;
        this._devWeaponCheatId = null;
        this.resetCharge();
        // Reset weapon display
        this.updateWeaponDisplay();
    },
});
