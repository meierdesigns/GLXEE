"use strict";

// Global controls are stored per device/browser. Ship loadouts still select
// which slots, abilities and temporary weapons respond to each fire group.
const controlBindings = (() => {
    const keyboard = {
        up: ['Move up', 'ArrowUp', 'ArrowUp'],
        down: ['Move down', 'ArrowDown', 'ArrowDown'],
        left: ['Move left', 'ArrowLeft', 'ArrowLeft'],
        right: ['Move right', 'ArrowRight', 'ArrowRight'],
        fire: ['Primary fire', 'Space', ' '],
        fireA: ['Fire group A', 'KeyA', 'a'],
        fireS: ['Fire group S', 'KeyS', 's'],
        fireD: ['Fire group D', 'KeyD', 'd'],
        boost: ['Boost / charge drive', 'ShiftLeft', 'Shift'],
        ability: ['Use ability', 'KeyF', 'f'],
        perk: ['Use stored perk / previous weapon', 'KeyQ', 'q'],
        next: ['Load temporary weapon / next weapon', 'KeyE', 'e'],
        reload: ['Reload all', 'KeyR', 'r'],
        reloadA: ['Reload group A', 'KeyZ', 'z'],
        reloadS: ['Reload group S', 'KeyX', 'x'],
        reloadD: ['Reload group D', 'KeyC', 'c'],
        pause: ['Pause / resume', 'Escape', 'Escape']
    };
    const combat = {
        none: 'Unassigned',
        up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right',
        fire: 'All shots', fireA: 'Shot 1 (primary)', fireS: 'Shot 2 (secondary)', fireD: 'Shot 3 (third)',
        boost: 'Boost', ability: 'Ability', perk: 'Use perk', next: 'Next weapon',
        reload: 'Reload all', reloadA: 'Reload shot 1', reloadS: 'Reload shot 2', reloadD: 'Reload shot 3',
        pause: 'Pause', cycle: 'Cycle gun', temp: 'Temp modifier', tempSlot: 'Temp weapon slot'
    };
    const menu = { none: 'Unassigned', confirm: 'Confirm', back: 'Back', up: 'Up', down: 'Down', left: 'Left', right: 'Right' };
    const actions = { combat, menu };
    const buttons = ['A / ✕', 'B / ○', 'X / □', 'Y / △', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2',
        'Back / Share', 'Start / Opt.', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'];
    const defaults = {
        keyboard: Object.fromEntries(Object.entries(keyboard).map(([id, [, code]]) => [id, code])),
        combat: ['fire', 'fireD', 'fireA', 'fireS', 'fireA', 'fireS', 'fireD', 'fire',
            'temp', 'pause', 'boost', 'cycle', 'tempSlot', 'tempSlot', 'tempSlot', 'tempSlot'],
        menu: ['confirm', 'back', 'none', 'none', 'none', 'none', 'none', 'none',
            'back', 'none', 'none', 'none', 'up', 'down', 'left', 'right']
    };
    const keyOptions = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => ['Key' + c, c])
        .concat([...'1234567890'].map((c) => ['Digit' + c, c]), [
            ['ArrowUp', '↑'], ['ArrowDown', '↓'], ['ArrowLeft', '←'], ['ArrowRight', '→'],
            ['Space', 'Space'], ['ShiftLeft', 'Left Shift'], ['ShiftRight', 'Right Shift'], ['Escape', 'Esc']
        ]);
    const validKeys = new Set(keyOptions.map(([code]) => code));
    const defaultsByCode = new Map(Object.entries(defaults.keyboard).map(([id, code]) => [code, id]));
    // Device-specific settings should not be exported alongside saves/dev settings.
    const storageKey = 'glxee-control-bindings-v1';
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch (e) { /* use defaults */ }
    const keys = { ...defaults.keyboard };
    for (const id of Object.keys(keys)) {
        const code = saved?.keyboard?.[id];
        if (validKeys.has(code)) keys[id] = code;
    }
    if (new Set(Object.values(keys)).size !== Object.keys(keys).length) Object.assign(keys, defaults.keyboard);
    const pads = {};
    for (const mode of ['combat', 'menu']) {
        pads[mode] = defaults[mode].map((id, i) => {
            const value = saved?.[mode]?.[i];
            return Object.hasOwn(actions[mode], value) ? value : id;
        });
    }
    for (const id of ['confirm', 'back']) {
        if (!pads.menu.includes(id)) pads.menu = defaults.menu.slice();
    }
    let keyboardByCode;
    const indexKeys = () => { keyboardByCode = new Map(Object.entries(keys).map(([id, code]) => [code, id])); };
    indexKeys();

    const persist = () => {
        let saved = false;
        try {
            localStorage.setItem(storageKey, JSON.stringify({ keyboard: keys, ...pads }));
            saved = true;
        } catch (e) { /* bindings still apply in this session */ }
        document.dispatchEvent(new Event('vf-control-bindings-change'));
        return saved;
    };
    return {
        keyboard, keyOptions, buttons, actions,
        keyFor: (id) => keys[id],
        actionForKey: (code) => keyboardByCode.get(code),
        padAction: (mode, index) => pads[mode][index],
        setKey(id, code) {
            if (!Object.hasOwn(keys, id) || !validKeys.has(code)) return false;
            const prev = keyboardByCode.get(code);
            if (prev) keys[prev] = keys[id];
            keys[id] = code;
            indexKeys();
            return persist();
        },
        setButton(mode, index, id) {
            const map = pads[mode];
            if (!map || !Number.isInteger(index) || index < 0 || index >= buttons.length
                || !Object.hasOwn(actions[mode], id)) return { ok: false };
            const old = map[index];
            if (mode === 'menu' && (old === 'confirm' || old === 'back')
                && old !== id && map.indexOf(old) === map.lastIndexOf(old)) {
                return { ok: false, message: 'Assign ' + menu[old] + ' to another button first.' };
            }
            map[index] = id;
            return { ok: true, saved: persist() };
        },
        /** Exchange two controller buttons; nothing gets lost, so Confirm / Back stay assigned. */
        swapButtons(mode, a, b) {
            const map = pads[mode];
            if (!map || a === b || ![a, b].every((i) => Number.isInteger(i) && i >= 0 && i < buttons.length)) return { ok: false };
            [map[a], map[b]] = [map[b], map[a]];
            return { ok: true, saved: persist() };
        },
        reset(mode) {
            if (mode === 'keyboard') {
                Object.assign(keys, defaults.keyboard);
                indexKeys();
            } else {
                pads[mode] = defaults[mode].slice();
            }
            return persist();
        },
        /** Return the existing gameplay key/code for a customized physical key. */
        mapKey(code, key) {
            const id = keyboardByCode.get(code);
            if (id) {
                const [, canonicalCode, canonicalKey] = keyboard[id];
                // Reload has always used physical positions, even on non-US layouts.
                if (defaults.keyboard[id] === code
                    && (id.startsWith('reload') || key.toLowerCase() === canonicalKey.toLowerCase())) return undefined;
                return { code: canonicalCode, key: canonicalKey };
            }
            if (defaultsByCode.has(code)) return null;
            // Shift had two physical aliases. Keep the alias until either Shift is reassigned.
            if (code === 'ShiftRight' && keys.boost !== 'ShiftLeft') return null;
            return undefined;
        }
    };
})();
