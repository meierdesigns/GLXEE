"use strict";

// GamepadManager combat mapping: writes into the same inputHandler.keys map
// the keyboard sets (js/core/input-handler/core.js), so playerManager /
// bulletManager need zero changes.
// Shoulders: LB=a, RB=s, LT=d, RT=space (face A also space for fire-to-start).
// Face X/Y/B still alias a/s/d. L3=boost (Shift), R3=switch shot, Start=pause.
// D-pad = the temp guns bound to it, SELECT = next temp gun, SELECT + A/B/X/Y/LB/RB = a gun bound to that (SHORTCUTS). Movement = left stick.
// K/S debug cheats are intentionally never mapped to a gamepad.
extendClass(GamepadManager, {
    updateCombat(gamepad) {
        const g = window.game;
        const inputHandler = g && g.inputHandler;
        if (!inputHandler) return;
        this._combatState.any = true;

        // The d-pad belongs to the temp guns (SHORTCUTS): movement is the left stick only.
        const ax = gamepad.axes[0] || 0, ay = gamepad.axes[1] || 0, dz = this.deadzone;
        const dir = { left: ax < -dz, right: ax > dz, up: ay < -dz, down: ay > dz };
        inputHandler.keys['ArrowUp'] = dir.up;
        inputHandler.keys['ArrowDown'] = dir.down;
        inputHandler.keys['ArrowLeft'] = dir.left;
        inputHandler.keys['ArrowRight'] = dir.right;

        // RT (front right) + face A → Space
        const spaceHeld = this.isButtonPressed(gamepad, 7) || (!this.isButtonPressed(gamepad, 8) && this.isButtonPressed(gamepad, 0));
        const wasSpaceHeld = !!this._combatState.space;
        inputHandler.keys[' '] = spaceHeld;
        inputHandler.keys['Space'] = spaceHeld;
        if (spaceHeld && !wasSpaceHeld) this.onSpacePress();
        if (!spaceHeld && wasSpaceHeld) this.onSpaceRelease();
        this._combatState.space = spaceHeld;

        // L3 → Charge Drive boost (was RB before shoulders took fire)
        const shiftHeld = this.isButtonPressed(gamepad, 10);
        inputHandler.keys['Shift'] = shiftHeld;
        inputHandler.keys['ShiftLeft'] = shiftHeld;
        inputHandler.keys['ShiftRight'] = shiftHeld;

        // SELECT (Back): alone = load the next temp gun (like E); held + face / shoulder button = load the gun bound to it (SHORTCUTS).
        // While it is held the face / shoulder buttons do not fire.
        const selHeld = this.isButtonPressed(gamepad, 8);
        const st = this._combatState;
        const CHORD = [['a', 0], ['b', 1], ['x', 2], ['y', 3], ['lb', 4], ['rb', 5]];
        const DPAD = [['up', 12], ['down', 13], ['left', 14], ['right', 15]];
        const pm = typeof pickupManager !== 'undefined' ? pickupManager : null;
        const L = typeof bulletManager !== 'undefined' && bulletManager.currentShipModel && bulletManager.currentShipModel.loadout;
        st.pad = st.pad || {};
        CHORD.forEach(([name, idx]) => {
            const down = this.isButtonPressed(gamepad, idx);
            if (selHeld && down && !st.pad[name]) {
                st.selChord = true;
                const map = (L && L.tempPadKeys) || {};
                const wid = Object.keys(map).find((id) => map[id] === name);
                if (wid && pm && pm.activateStockedWeapon) pm.activateStockedWeapon(wid);
            }
            st.pad[name] = down;
        });
        DPAD.forEach(([name, idx]) => {
            const down = this.isButtonPressed(gamepad, idx);
            if (down && !st.pad[name]) {
                const map = (L && L.tempPadKeys) || {};
                const wid = Object.keys(map).find((id) => map[id] === name);
                if (wid && pm && pm.activateStockedWeapon) pm.activateStockedWeapon(wid);
            }
            st.pad[name] = down;
        });
        if (selHeld && !st.sel) st.selChord = false;
        if (!selHeld && st.sel && !st.selChord && pm && pm.activateStockedWeapon) pm.activateStockedWeapon();
        st.sel = selHeld;
        const fire = (i) => !selHeld && this.isButtonPressed(gamepad, i);

        // LB / RB (rear) + face X/Y; LT (front left) + face B
        inputHandler.keys['a'] = fire(4) || fire(2);
        inputHandler.keys['s'] = fire(5) || fire(3);
        inputHandler.keys['d'] = this.isButtonPressed(gamepad, 6) || fire(1);

        // R3 → switch shot type (was LB); DevMode fills all slots like keyboard E
        const switchHeld = this.isButtonPressed(gamepad, 11);
        if (switchHeld && !this._combatState.switchShot) {
            if (typeof bulletManager !== 'undefined') {
                const devOn = typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
                const newType = (devOn && bulletManager.devCycleWeaponCheat)
                    ? bulletManager.devCycleWeaponCheat(1)
                    : bulletManager.switchShotType(1);
                if (typeof uiManager !== 'undefined') uiManager.updateShotTypeDisplay(newType);
            }
        }
        this._combatState.switchShot = switchHeld;

        const startHeld = this.isButtonPressed(gamepad, 9); // Start
        if (startHeld && !this._combatState.start) inputHandler.togglePause();
        this._combatState.start = startHeld;
    },

    onSpacePress() {
        if (typeof bulletManager === 'undefined' || typeof playerManager === 'undefined') return;
        const mode = bulletManager.getFireMode ? bulletManager.getFireMode() : 'auto';
        if (mode === 'charge' && !bulletManager.isCharging) {
            bulletManager.beginCharge();
        }
    },

    onSpaceRelease() {
        if (typeof bulletManager === 'undefined' || typeof playerManager === 'undefined') return;
        const mode = bulletManager.getFireMode ? bulletManager.getFireMode() : 'auto';
        if (mode === 'charge' && bulletManager.isCharging) {
            bulletManager.releaseChargeShot(playerManager.getPosition());
        }
    }
});
