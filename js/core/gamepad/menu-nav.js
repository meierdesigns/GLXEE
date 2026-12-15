"use strict";

// GamepadManager menu mapping: every screen outside combat (start screen,
// profile selection, galaxy map, home station, pause menu, modals) already
// listens for real ArrowUp/Down/Left/Right, Enter and Escape keydown events
// on document/window. Rather than rebuild per-screen focus logic, this
// dispatches the same synthetic KeyboardEvents those listeners already
// handle, so D-pad/stick = arrows, A = Enter, B = Escape everywhere a
// keyboard equivalent exists.
//
// One dispatch per press, no auto-repeat: the stick/d-pad must be released
// and pressed again to move further. Holding a direction down must not
// walk through several menu entries - that read as the menu "skipping"
// entries during testing, so repeat-while-held was removed on purpose.
extendClass(GamepadManager, {
    dispatchKey(type, key, code = key) {
        if (typeof controlSettings !== 'undefined' && controlSettings.handlePadKey(type, key)) return;
        const target = (document.activeElement && document.body.contains(document.activeElement))
            ? document.activeElement
            : document.body;
        const event = new KeyboardEvent(type, {
            key,
            code,
            bubbles: true,
            cancelable: true
        });
        event.vfGamepad = true;
        target.dispatchEvent(event);
    },

    updateMenuDirection(name, key, pressed) {
        const st = this._menuState[name];
        if (pressed && !st.active) {
            st.active = true;
            // Map stick focus: keep the HTML HUD frame off so markGamepad
            // cannot latch onto a leftover .nav-focused tab/button.
            const mapStick = typeof galaxyMapManager !== 'undefined'
                && galaxyMapManager.isInputActive && galaxyMapManager.isInputActive()
                && (!galaxyMapManager.hasCardFocus || !galaxyMapManager.hasCardFocus());
            if (typeof gamepadCursor !== 'undefined') {
                if (mapStick && gamepadCursor._fadeOut) gamepadCursor._fadeOut();
                else gamepadCursor.markGamepad();
            }
            this.dispatchKey('keydown', key);
        } else if (!pressed && st.active) {
            st.active = false;
            this.dispatchKey('keyup', key);
        }
    },

    updateMenu(gamepad) {
        // Shop: X / LB / RB are free in menus and drive equip + area jumps.
        const held = this._shopPad || (this._shopPad = {});
        for (const [name, index] of [['x', 2], ['lb', 4], ['rb', 5]]) {
            const down = this.isButtonPressed(gamepad, index);
            if (down && !held[name] && typeof inStageShop !== 'undefined' && inStageShop.isOpen
                && controlBindings.padAction('menu', index) === 'none') {
                if (typeof gamepadCursor !== 'undefined') gamepadCursor.markGamepad();
                inStageShop.padButton(name);
            }
            held[name] = down;
        }
        const actions = this.readActions(gamepad, 'menu', this._padActions);
        this.addStickDirections(gamepad, actions);
        for (const [direction, key] of Object.entries(PAD_DIRECTIONS)) {
            this.updateMenuDirection(direction, key, actions.has(direction));
        }

        const aHeld = actions.has('confirm');
        if (aHeld && !this._menuState.a) {
            if (typeof gamepadCursor !== 'undefined') gamepadCursor.markGamepad();
            this.dispatchKey('keydown', 'Enter');
        }
        if (!aHeld && this._menuState.a) this.dispatchKey('keyup', 'Enter');
        this._menuState.a = aHeld;

        const bHeld = actions.has('back');
        if (bHeld && !this._menuState.b) {
            if (typeof gamepadCursor !== 'undefined') gamepadCursor.markGamepad();
            this.dispatchKey('keydown', 'Escape');
        }
        if (!bHeld && this._menuState.b) this.dispatchKey('keyup', 'Escape');
        this._menuState.b = bHeld;
    }
});

