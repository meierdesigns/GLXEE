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
