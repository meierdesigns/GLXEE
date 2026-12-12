"use strict";

const PAD_DIRECTIONS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const PAD_HELD_KEYS = { ...PAD_DIRECTIONS, fire: ' ', fireA: 'a', fireS: 's', fireD: 'd', boost: 'Shift' };
const PAD_TEMP_BUTTONS = ['a', 'b', 'x', 'y', 'lb', 'rb', '', '', '', '', '', '', 'up', 'down', 'left', 'right'];
const PAD_ACTION_KEYS = {
    ability: ['f', 'KeyF'], perk: ['q', 'KeyQ'], next: ['e', 'KeyE'], reload: ['r', 'KeyR'],
    reloadA: ['z', 'KeyZ'], reloadS: ['x', 'KeyX'], reloadD: ['c', 'KeyC']
};
const PAD_HELD_ENTRIES = Object.entries(PAD_HELD_KEYS);
const PAD_ACTION_ENTRIES = Object.entries(PAD_ACTION_KEYS);

extendClass(GamepadManager, {
    /** Pressed actions are combined so releasing one alias keeps the other held. */
    readActions(gamepad, mode, target) {
        target.clear();
        for (let i = 0; i < controlBindings.buttons.length; i++) {
            if (this.isButtonPressed(gamepad, i)) target.add(controlBindings.padAction(mode, i));
        }
        return target;
    },

    updateCombat(gamepad) {
        const input = window.game?.inputHandler;
        if (!input) return;
        const st = this._combatState;
        st.any = true;
        const actions = this.readActions(gamepad, 'combat', this._padActions);
        const modifier = actions.has('temp');
        const priorButtons = st.buttons || (st.buttons = []);
        const pm = typeof pickupManager !== 'undefined' ? pickupManager : null;
        if (modifier && !st.modifier) st.usedChord = false;

        // Ship-specific temporary weapon shortcuts are tied to the physical buttons.
        for (let i = 0; i < controlBindings.buttons.length; i++) {
            const pressed = this.isButtonPressed(gamepad, i);
            const binding = controlBindings.padAction('combat', i);
            const chord = modifier && i < 6 && binding !== 'temp' && PAD_TEMP_BUTTONS[i];
            if (chord && pressed) {
                actions.delete(binding);
                st.usedChord = true;
            }
            if (pressed && !priorButtons[i] && (chord || binding === 'tempSlot')) {
                const keys = typeof bulletManager !== 'undefined'
                    ? bulletManager.currentShipModel?.loadout?.tempPadKeys : null;
                const id = keys && Object.keys(keys).find((key) => keys[key] === PAD_TEMP_BUTTONS[i]);
                if (id) pm?.activateStockedWeapon?.(id);
            }
            priorButtons[i] = pressed;
        }
        // A trigger with the same action as a suppressed face button still works.
        if (modifier) {
            for (let i = 6; i < priorButtons.length; i++) {
                if (priorButtons[i]) actions.add(controlBindings.padAction('combat', i));
            }
        }
        if (!modifier && st.modifier && !st.usedChord) pm?.activateStockedWeapon?.();
        st.modifier = modifier;

        const wasFire = !!input.keys[' '];
        this.addStickDirections(gamepad, actions);
        for (const [action, key] of PAD_HELD_ENTRIES) input.padKeys[key] = actions.has(action);
        const fire = !!input.keys[' '];
        if (fire && !wasFire) this.onSpacePress();
        if (!fire && wasFire) this.onSpaceRelease();

        const previous = st.actions || (st.actions = new Set());
        for (const [action, [key, code]] of PAD_ACTION_ENTRIES) {
            if (actions.has(action) && !previous.has(action)) {
                this.dispatchKey('keydown', key, code);
                this.dispatchKey('keyup', key, code);
            }
        }
        if (actions.has('cycle') && !previous.has('cycle') && typeof bulletManager !== 'undefined') {
            const devOn = typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
            const type = (devOn && bulletManager.devCycleWeaponCheat)
                ? bulletManager.devCycleWeaponCheat(1)
                : bulletManager.switchShotType(1);
            if (typeof uiManager !== 'undefined') uiManager.updateShotTypeDisplay(type);
        }
        const pause = actions.has('pause');
        if (pause && !this._pauseHeld) input.togglePause();
        this._pauseHeld = pause;
        previous.clear();
        for (const action of actions) previous.add(action);
    },

    onSpacePress() {
        if (typeof bulletManager === 'undefined' || typeof playerManager === 'undefined') return;
        const mode = bulletManager.getFireMode ? bulletManager.getFireMode() : 'auto';
        if (mode === 'charge' && !bulletManager.isCharging) bulletManager.beginCharge();
    },

    onSpaceRelease() {
        if (typeof bulletManager === 'undefined' || typeof playerManager === 'undefined') return;
        const mode = bulletManager.getFireMode ? bulletManager.getFireMode() : 'auto';
        if (mode === 'charge' && bulletManager.isCharging) bulletManager.releaseChargeShot(playerManager.getPosition());
    }
});
