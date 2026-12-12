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
        const chamber = typeof profileManager !== 'undefined' && profileManager.ammoChamber ? profileManager.ammoChamber() : null;
        return chamber ? Math.min(max, chamber.rounds) : 0;
    },

    spendAmmo(weaponId, n) {
        const max = this.weaponAmmoMax(weaponId);
        if (!max) return true;
        if (typeof game !== 'undefined' && game.cheatSystem && game.cheatSystem.cheats && game.cheatSystem.cheats.infiniteAmmo) return true;
        const cur = this.getAmmo(weaponId);
        if (cur < (n || 1)) return false;
        return typeof profileManager !== 'undefined' && profileManager.changeAmmoChamber
            ? profileManager.changeAmmoChamber(-(n || 1)) === -(n || 1) : false;
    },

    refillAmmo(weaponId, amount) {
        const max = this.weaponAmmoMax(weaponId);
        if (!max) return;
        if (typeof profileManager !== 'undefined' && profileManager.changeAmmoChamber) profileManager.changeAmmoChamber(amount == null ? max : amount);
    },

    /** Effect of one supply item. */
    applySupply(type) {
        if (type === 'cell') {
            if (typeof playerManager !== 'undefined' && playerManager.maxEnergy > 0) {
                playerManager.energy = Math.min(playerManager.maxEnergy, playerManager.energy + playerManager.maxEnergy * 0.5);
            }
            return;
        }
        if (typeof profileManager !== 'undefined' && profileManager.changeAmmoChamber) profileManager.changeAmmoChamber(Math.ceil(VF_AMMO_REFILL / 2));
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

    /** Ammo weapons draw directly from the persistent chamber. */
    reloadWeapons(fireKey) {
        return false;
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
        this.ammo = {}; // compatibility only; ship ammo chamber persists across stages
        this.tempWeapon = null;
        this._devWeaponCheatId = null;
        this.resetCharge();
        // Reset weapon display
        this.updateWeaponDisplay();
    },
});
