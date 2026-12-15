"use strict";

const CONTROL_ACTION_ICONS = {
    up: '↑', down: '↓', left: '←', right: '→',
    fire: 'navCrosshair', fireA: 'navCrosshair', fireS: 'navCrosshair', fireD: 'navCrosshair',
    boost: 'statSpeed', ability: 'statAbilities', perk: 'navStar',
    next: 'menuLoadHd', cycle: 'navSliders', temp: 'hsCargo', tempSlot: 'statWeapon',
    reload: 'menuRetry', reloadA: 'menuRetry', reloadS: 'menuRetry', reloadD: 'menuRetry',
    pause: 'Ⅱ', confirm: '✓', back: '↶'
};

// Which shot or slot an action is: a short coloured tag on top of the icon.
const CONTROL_ACTION_TAGS = { fire: 'ALL', fireA: '1', fireS: '2', fireD: '3', reload: 'ALL', reloadA: '1', reloadS: '2', reloadD: '3' };
// Pill colour per tag owner (same values as the outline in CSS); the icon is drawn in it.
const CONTROL_TAG_COLORS = { fire: '#ffffff', reload: '#ffffff', fireA: '#ffd24a', reloadA: '#ffd24a', fireS: '#4ad8ff', reloadS: '#4ad8ff', fireD: '#ff7ac8', reloadD: '#ff7ac8', tempSlot: '#6dff8a' };
// D-pad buttons (12-15) hold the temporary weapon slots.
const CONTROL_SLOT_TAGS = { 12: 'T1', 13: 'T2', 14: 'T3', 15: 'T4' };

// The pad dropdown lists its choices in these columns.
const CONTROL_ACTION_GROUPS = [
    ['FIRE', ['fire', 'fireA', 'fireS', 'fireD', 'cycle']],
    ['RELOAD', ['reload', 'reloadA', 'reloadS', 'reloadD']],
    ['SHIP', ['boost', 'ability', 'perk', 'next']],
    ['WEAPONS', ['temp', 'tempSlot']],
    ['MOVE', ['up', 'down', 'left', 'right']],
    ['MENU', ['confirm', 'back', 'pause', 'none']]
];

const controlSettings = {
    dialog: null,
    view: 'controller',
    listDevice: 'keyboard',
    padMode: 'combat',
    padButton: 0,
    selectedKey: 'Space',
    panelCount: 0,

    open() {
        if (this.dialog?.open) return;
        const dialog = document.createElement('dialog');
        dialog.id = 'vf-control-settings';
        dialog.setAttribute('aria-labelledby', 'vf-controls-title');
        dialog.className = 'vf-control-settings';
        dialog.innerHTML = `
            <header class="vf-controls-header">
                <h2 id="vf-controls-title">Controls</h2>
                <button type="button" class="action-button" data-controls-close>Close</button>
            </header>`;
        document.body.appendChild(dialog);
        this.dialog = dialog;
        dialog.querySelector('[data-controls-close]').addEventListener('click', () => dialog.close());
        dialog.addEventListener('close', () => {
            dialog.remove();
            if (this.dialog === dialog) this.dialog = null;
        });
        const panel = this.createPanel();
        dialog.appendChild(panel);
        dialog.showModal();
        panel.querySelector('[aria-selected="true"]').focus();
    },

    /** Where the player was: tab, list device, pad context and selected key. */
    restorePlace() {
        if (this.placeRestored) return;
        this.placeRestored = true;
        let place = null;
        try { place = JSON.parse(localStorage.getItem('vf-control-settings-place')); } catch (e) { /* defaults */ }
        if (!place) return;
        const pick = (key, allowed) => { if (allowed.includes(place[key])) this[key] = place[key]; };
        pick('view', ['keyboard', 'controller', 'list']);
        pick('listDevice', ['keyboard', 'controller']);
        pick('padMode', ['combat', 'menu']);
        pick('selectedKey', controlBindings.keyOptions.map(([code]) => code));
    },

    savePlace() {
        const { view, listDevice, padMode, selectedKey } = this;
        try {
            localStorage.setItem('vf-control-settings-place', JSON.stringify({ view, listDevice, padMode, selectedKey }));
        } catch (e) { /* the place is kept for this session */ }
    },

    createPanel() {
        this.restorePlace();
        const panel = document.createElement('div');
        panel.className = 'vf-controls-panel';
        panel.innerHTML = `
            <div class="vf-controls-tabs" role="tablist" aria-label="Control views">
                <button type="button" role="tab" data-controls-view="keyboard">Keyboard</button>
                <button type="button" role="tab" data-controls-view="controller">Controller</button>
                <button type="button" role="tab" data-controls-view="list">Liste</button>
            </div>
            <div class="vf-controls-layout" role="tabpanel"></div>`;
        const tabs = Array.from(panel.querySelectorAll('[role="tab"]'));
        const layout = panel.querySelector('[role="tabpanel"]');
        layout.id = 'vf-control-view-' + ++this.panelCount;
        for (const [index, tab] of tabs.entries()) {
            tab.id = layout.id + '-' + tab.dataset.controlsView;
            tab.setAttribute('aria-controls', layout.id);
            tab.addEventListener('click', () => {
                if (tab.getAttribute('aria-selected') === 'true') return;
                this.view = tab.dataset.controlsView;
                this.render(panel);
            });
            tab.addEventListener('keydown', (event) => {
                const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
                if (!offset) return;
                event.preventDefault();
                const next = tabs[(index + offset + tabs.length) % tabs.length];
                next.click();
                next.focus();
            });
        }
        panel.addEventListener('contextmenu', (event) => {
            const cap = event.target.closest('.vf-key-cap, .vf-pad-cap');
            const row = event.target.closest('.vf-control-binding');
            if (!cap && !row) return;
            event.preventDefault();
            let select;
            if (cap) {
                cap.click();
                select = layout.querySelector(':is(.vf-key-assignment, .vf-pad-assignment) select');
            } else {
                select = row.querySelector('select');
            }
            if (!select) return;
            select.focus();
            try {
                select.showPicker?.();
            } catch (e) {
                // Older browsers can still operate the focused dropdown.
            }
        });
        // Native form controls own their keys in both Settings and the pause dialog.
        for (const type of ['keydown', 'keyup']) panel.addEventListener(type, (e) => e.stopPropagation());
        // Any click or choice inside may move the player; note the place after it was applied.
        for (const type of ['click', 'change']) panel.addEventListener(type, () => setTimeout(() => this.savePlace()), true);
        this.render(panel);
        return panel;
    },

    render(panel) {
        const tabs = panel.querySelectorAll('[role="tab"]');
        const layout = panel.querySelector('.vf-controls-layout');
        for (const tab of tabs) {
            const active = tab.dataset.controlsView === this.view;
            tab.setAttribute('aria-selected', String(active));
            tab.tabIndex = active ? 0 : -1;
            if (active) layout.setAttribute('aria-labelledby', tab.id);
        }
        layout.replaceChildren();
        const status = document.createElement('p');
        status.className = 'vf-controls-status';
        status.setAttribute('role', 'status');
        const announce = (message) => { status.textContent = message; };

        if (this.view === 'keyboard') {
            layout.appendChild(this.buildKeyboard(announce));
        } else if (this.view === 'controller') {
            layout.appendChild(this.buildController(announce));
        } else {
            layout.appendChild(this.buildBindingList(announce));
        }
        layout.appendChild(status);
    },

    makeSelect(label, choices, value, change) {
        const select = document.createElement('select');
        select.setAttribute('aria-label', label);
        for (const [key, text] of choices) select.add(new Option(text, key));
        select.value = value;
        select.addEventListener('change', () => change(select));
        return select;
    },

    setActionIcon(icon, action, index) {
        const name = action || 'none';
        const tag = name === 'tempSlot' ? (CONTROL_SLOT_TAGS[index] || 'T') : (CONTROL_ACTION_TAGS[name] || '');
        if (icon.dataset.action === name && icon.dataset.tag === tag) return;
        icon.dataset.action = name;
        icon.dataset.tag = tag;
        const key = CONTROL_ACTION_ICONS[name];
        if (!key || key.length === 1) {
            icon.textContent = key || '–';
            return;
        }
        const size = icon.classList.contains('vf-control-cap-icon') ? 48 : 18;
        icon.innerHTML = typeof iconRenderer !== 'undefined'
            ? iconRenderer.imgHtml(key, size, 'vf-control-icon-image', CONTROL_TAG_COLORS[name], false) : '•';
        if (tag) {
            const group = document.createElement('small');
            group.textContent = tag;
            icon.appendChild(group);
        }
    },

    makeIcon(action, onCap = false) {
        const icon = document.createElement('span');
        icon.className = onCap ? 'vf-control-icon vf-control-cap-icon' : 'vf-control-icon';
        icon.setAttribute('aria-hidden', 'true');
        this.setActionIcon(icon, action);
        return icon;
    },

    makeRow(label, select, action) {
        const row = document.createElement('label');
        row.className = 'vf-control-binding';
        const title = document.createElement('span');
        title.className = 'vf-control-row-title';
        if (action !== undefined) title.appendChild(this.makeIcon(action));
        title.append(label);
        row.append(title, select);
        return row;
    },

    makeCard(title) {
        const card = document.createElement('section');
        card.className = 'vf-controls-card';
        const heading = document.createElement('h3');
        heading.textContent = title;
        card.appendChild(heading);
        return card;
    },

    makeReset(reset) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'action-button vf-controls-reset';
        button.textContent = 'Restore defaults';
        button.addEventListener('click', reset);
        return button;
    },

    buildKeyboard(announce) {
        const shell = document.createElement('div');
        shell.className = 'vf-keyboard-view';
        const keyboard = document.createElement('div');
        keyboard.className = 'vf-keyboard-layout';
        keyboard.setAttribute('role', 'group');
        keyboard.setAttribute('aria-label', 'Physical keyboard keys');
        const inspector = this.makeCard('Keyboard');
        inspector.classList.add('vf-key-inspector');

        let selectedKey = this.selectedKey;
        const keyLabels = new Map(controlBindings.keyOptions);
        const selected = this.makeRow('Selected key', this.makeSelect('Selected key', controlBindings.keyOptions,
            selectedKey, (select) => {
                selectedKey = this.selectedKey = select.value;
                sync();
            }));
        const keySelect = selected.querySelector('select');
        const options = [['', 'Choose action'], ...Object.entries(controlBindings.keyboard).map(([id, [label]]) => [id, label])];
        const actionSelect = this.makeSelect('Keyboard action', options, '', (select) => {
            if (!select.value) return;
            const saved = controlBindings.setKey(select.value, selectedKey);
            announce(saved ? 'Saved.' : 'Applied for this session.');
        });
        actionSelect.options[0].disabled = true;
        const assignment = this.makeRow('Action', actionSelect, 'none');
        assignment.classList.add('vf-key-assignment');
        const buttons = new Map();
        const sync = () => {
            keySelect.value = selectedKey;
            const action = controlBindings.actionForKey(selectedKey);
            actionSelect.value = action || '';
            this.setActionIcon(assignment.querySelector('.vf-control-icon'), action);
            for (const [code, { button, legend, icon }] of buttons) {
                const binding = controlBindings.actionForKey(code);
                const label = keyLabels.get(code);
                legend.textContent = code.startsWith('Shift') ? 'Shift' : label;
                const description = label + ' · ' + (controlBindings.keyboard[binding]?.[0] || 'Unassigned');
                button.title = description;
                button.setAttribute('aria-label', description);
                button.setAttribute('aria-pressed', String(code === selectedKey));
                this.setActionIcon(icon, binding);
            }
        };
        // Full ANSI/ISO board: [code, width in key units, legend for keys that cannot be bound].
        const letters = (text) => Array.from(text, (letter) => ['Key' + letter, 1]);
        const fixed = (code, width, legend) => [code, width, legend];
        const main = [
            [['Escape', 1.5], ...Array.from({ length: 12 }, (_, i) => fixed('F' + (i + 1), 1.125, 'F' + (i + 1)))],
            [fixed('Backquote', 1, '`'), ...Array.from('1234567890', (n) => ['Digit' + n, 1]), fixed('Minus', 1, '-'), fixed('Equal', 1, '='), fixed('Backspace', 2, '⌫')],
            [fixed('Tab', 1.5, 'Tab'), ...letters('QWERTYUIOP'), fixed('BracketLeft', 1, '['), fixed('BracketRight', 1, ']'), fixed('Backslash', 1.5, '\\')],
            [fixed('CapsLock', 1.75, 'Caps'), ...letters('ASDFGHJKL'), fixed('Semicolon', 1, ';'), fixed('Quote', 1, "'"), fixed('Enter', 2.25, 'Enter')],
            [['ShiftLeft', 2.25], ...letters('ZXCVBNM'), fixed('Comma', 1, ','), fixed('Period', 1, '.'), fixed('Slash', 1, '/'), ['ShiftRight', 2.75]],
            [fixed('ControlLeft', 1.5, 'Ctrl'), fixed('MetaLeft', 1.25, 'Win'), fixed('AltLeft', 1.25, 'Alt'), ['Space', 7], fixed('AltRight', 1.25, 'AltGr'), fixed('MetaRight', 1.25, 'Win'), fixed('ControlRight', 1.5, 'Ctrl')]
        ];
        const gap = [null, 1];
        const arrows = [[], [], [], [], [gap, ['ArrowUp', 1], gap], [['ArrowLeft', 1], ['ArrowDown', 1], ['ArrowRight', 1]]];
        let dragged = false;
        const addRows = (block, rows) => {
            for (const row of rows) {
                const line = document.createElement('div');
                line.className = 'vf-keyboard-row';
                for (const [code, width, fixedLegend] of row) {
                    if (!code) {
                        const spacer = document.createElement('span');
                        spacer.style.flex = width + ' 1 0';
                        line.appendChild(spacer);
                        continue;
                    }
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'vf-key-cap';
                    button.dataset.keyCode = code;
                    button.style.flex = width + ' 1 0';
                    const legend = document.createElement('span');
                    legend.className = 'vf-control-key-badge';
                    if (fixedLegend) {
                        // Shown so the board looks complete; the game cannot bind it.
                        legend.textContent = fixedLegend;
                        button.disabled = true;
                        button.tabIndex = -1;
                        button.append(legend);
                        line.appendChild(button);
                        continue;
                    }
                    const icon = this.makeIcon(undefined, true);
                    button.append(legend, icon);
                    button.addEventListener('click', () => {
                        if (dragged) { dragged = false; return; }
                        selectedKey = this.selectedKey = code;
                        sync();
                    });
                    button.addEventListener('pointerdown', (e) => {
                        dragged = false;
                        this.dragCap(e, button, keyboard, '.vf-key-cap', () => { dragged = true; }, (drop) => {
                            // setKey swaps: whatever sat on the target moves back to this key.
                            const to = drop.dataset.keyCode;
                            const saved = controlBindings.setKey(controlBindings.actionForKey(code), to);
                            announce(saved ? 'Swapped.' : 'Swapped for this session.');
                            selectedKey = this.selectedKey = to;
                            sync();
                        });
                    });
                    buttons.set(code, { button, legend, icon });
                    line.appendChild(button);
                }
                if (!row.length) line.classList.add('is-empty');
                block.appendChild(line);
            }
        };
        for (const [name, rows] of [['vf-keyboard-main', main], ['vf-keyboard-arrows', arrows]]) {
            const block = document.createElement('div');
            block.className = name;
            addRows(block, rows);
            keyboard.appendChild(block);
        }
        const reset = this.makeReset(() => {
            const saved = controlBindings.reset('keyboard');
            announce(saved ? 'Keyboard defaults restored.' : 'Keyboard defaults restored for this session.');
        });
        inspector.append(selected, assignment, reset);
        shell.append(keyboard, inspector);
        this.observeBindings(shell, sync);
        sync();
        this.loadKeyLabels([keySelect], (map) => {
            for (const [code] of keyLabels) {
                if (/^(Key|Digit)/.test(code) && map.has(code)) keyLabels.set(code, map.get(code).toUpperCase());
            }
            sync();
        });
        return shell;
    },

    buildBindingList(announce) {
        const list = document.createElement('div');
        list.className = 'vf-controls-list';
        const rows = document.createElement('div');
        // Two choices only: a switch, not a dropdown.
        const device = document.createElement('div');
        device.className = 'vf-device-switch';
        device.setAttribute('role', 'group');
        device.setAttribute('aria-label', 'List device');
        const options = [['keyboard', 'Keyboard'], ['controller', 'Controller']].map(([id, text]) => {
            const option = document.createElement('button');
            option.type = 'button';
            option.textContent = text;
            option.addEventListener('click', () => {
                if (this.listDevice === id) return;
                this.listDevice = id;
                showDevice();
            });
            device.appendChild(option);
            return [id, option];
        });
        const showDevice = () => {
            for (const [id, option] of options) option.setAttribute('aria-pressed', String(id === this.listDevice));
            rows.replaceChildren(this.listDevice === 'keyboard' ? this.buildKeyboardList(announce) : this.buildPadList(announce));
        };
        const head = document.createElement('div');
        head.className = 'vf-control-binding';
        const title = document.createElement('span');
        title.className = 'vf-control-row-title';
        title.textContent = 'Device';
        head.append(title, device);
        list.append(head, rows);
        showDevice();
        return list;
    },

    buildKeyboardList(announce) {
        const section = document.createElement('section');
        section.className = 'vf-controls-device';
        const card = this.makeCard('Keyboard');
        const selects = new Map();
        const sync = () => {
            for (const [action, field] of selects) field.value = controlBindings.keyFor(action);
        };
        for (const [action, [label]] of Object.entries(controlBindings.keyboard)) {
            const select = this.makeSelect(label, controlBindings.keyOptions, controlBindings.keyFor(action), (el) => {
                const saved = controlBindings.setKey(action, el.value);
                announce(saved ? 'Saved.' : 'Applied for this session.');
            });
            selects.set(action, select);
            card.appendChild(this.makeRow(label, select, action));
        }
        this.loadKeyLabels(selects.values());
        section.append(card, this.makeReset(() => {
            const saved = controlBindings.reset('keyboard');
            announce(saved ? 'Keyboard defaults restored.' : 'Keyboard defaults restored for this session.');
        }));
        this.observeBindings(section, sync);
        return section;
    },

    loadKeyLabels(selects, apply) {
        navigator.keyboard?.getLayoutMap?.().then((map) => {
            for (const select of selects) {
                for (const option of select.options) {
                    if (/^(Key|Digit)/.test(option.value) && map.has(option.value)) {
                        option.textContent = map.get(option.value).toUpperCase();
                    }
                }
            }
            if (apply) apply(map);
        }).catch(() => {});
    },

    observeBindings(element, sync) {
        element.dataset.controlBindingView = '';
        element.syncControlBindings = sync;
    },

    makePadMode(change) {
        return this.makeRow('Context', this.makeSelect('Controller context', [['combat', 'Flight'], ['menu', 'Menus']],
            this.padMode, (select) => {
                this.padMode = select.value;
                change(select.value);
            }));
    },

    /** The grouped choice list for one controller button: icon pill and name per action. */
    buildActionMenu(mode, index, pick) {
        const el = document.createElement('div');
        el.className = 'vf-pad-menu';
        el.setAttribute('role', 'listbox');
        el.setAttribute('aria-label', controlBindings.buttons[index]);
        const head = document.createElement('strong');
        head.textContent = controlBindings.buttons[index];
        el.appendChild(head);
        const current = controlBindings.padAction(mode, index);
        const choices = controlBindings.actions[mode];
        for (const [title, ids] of CONTROL_ACTION_GROUPS) {
            const list = ids.filter((id) => Object.hasOwn(choices, id) && (id !== 'tempSlot' || PAD_TEMP_BUTTONS[index]));
            if (!list.length) continue;
            const group = document.createElement('div');
            group.className = 'vf-pad-menu-group';
            group.setAttribute('role', 'group');
            group.setAttribute('aria-label', title);
            const name = document.createElement('em');
            name.textContent = title;
            group.appendChild(name);
            for (const action of list) {
                const item = document.createElement('button');
                item.type = 'button';
                item.setAttribute('role', 'option');
                item.setAttribute('aria-selected', String(action === current));
                const icon = this.makeIcon();
                this.setActionIcon(icon, action, index);
                item.append(icon, choices[action]);
                item.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); pick(action); });
                group.appendChild(item);
            }
            el.appendChild(group);
        }
        return el;
    },

    makePadBinding(mode, index, announce) {
        const label = controlBindings.buttons[index];
        // A dropdown of its own: native options cannot show the icon pills.
        const field = document.createElement('button');
        field.type = 'button';
        field.className = 'vf-action-field';
        field.setAttribute('aria-haspopup', 'listbox');
        field.setAttribute('aria-expanded', 'false');
        const icon = this.makeIcon();
        const text = document.createElement('span');
        field.append(icon, text);
        const show = () => {
            const action = controlBindings.padAction(mode, index);
            this.setActionIcon(icon, action, index);
            text.textContent = controlBindings.actions[mode][action];
            field.setAttribute('aria-label', label + ': ' + text.textContent);
        };
        const row = this.makeRow(label, field); // the pill sits with the action on the right only
        const sync = show;
        field.addEventListener('click', (e) => {
            e.preventDefault();
            const panel = field.closest('.vf-controls-panel');
            if (!panel) return;
            const open = panel.querySelector('.vf-pad-menu');
            const wasOwn = open?.owner === field;
            open?.close();
            if (wasOwn) return;
            const menu = this.buildActionMenu(mode, index, (action) => {
                const result = controlBindings.setButton(mode, index, action);
                announce(result.message || (result.saved ? 'Saved.' : 'Applied for this session.'));
                menu.close();
                sync();
                field.focus();
            });
            const outside = (ev) => { if (!menu.contains(ev.target) && !field.contains(ev.target)) menu.close(); };
            menu.owner = field;
            menu.close = () => {
                menu.remove();
                field.setAttribute('aria-expanded', 'false');
                document.removeEventListener('pointerdown', outside, true);
            };
            menu.addEventListener('keydown', (ev) => {
                if (ev.key !== 'Escape') return;
                ev.preventDefault();
                ev.stopPropagation();
                menu.close();
                field.focus();
            });
            panel.appendChild(menu);
            field.setAttribute('aria-expanded', 'true');
            document.addEventListener('pointerdown', outside, true);
            // Below the field, right-aligned with it; above when the window ends first.
            const box = panel.getBoundingClientRect(), f = field.getBoundingClientRect();
            const z = box.width / panel.offsetWidth || 1;
            const h = menu.offsetHeight * z;
            const top = f.bottom + h + 4 <= window.innerHeight ? f.bottom + 4 : Math.max(4, f.top - h - 4);
            menu.style.left = Math.max(4, (f.right - box.left) / z - menu.offsetWidth) + 'px';
            menu.style.top = (top - box.top) / z + 'px';
            menu.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
        });
        this.observeBindings(row, sync);
        sync();
        return row;
    },

    buildPadList(announce) {
        const section = document.createElement('section');
        section.className = 'vf-controls-device';
        const card = this.makeCard('Controller');
        const rows = document.createElement('div');
        let mode = this.padMode;
        const sync = (context = mode) => {
            mode = context;
            const fields = controlBindings.buttons.map((_, index) => this.makePadBinding(mode, index, announce));
            rows.replaceChildren(...fields);
        };
        card.append(this.makePadMode(sync), rows);
        section.append(card, this.makeReset(() => {
            const saved = controlBindings.reset(mode);
            announce(saved ? 'Controller defaults restored.' : 'Controller defaults restored for this session.');
        }));
        sync();
        return section;
    },

    buildController(announce) {
        const shell = document.createElement('div');
        shell.className = 'vf-controller-view';
        const diagram = document.createElement('div');
        diagram.className = 'vf-pad-layout';
        diagram.setAttribute('role', 'group');
        diagram.setAttribute('aria-label', 'Controller buttons');

        const inspector = this.makeCard('Controller');
        inspector.classList.add('vf-pad-inspector');
        // Body parts that are not buttons: sticks (their click is L3 / R3), D-pad cross, guide button.
        const deco = (name, text) => {
            const part = document.createElement('span');
            part.className = 'vf-pad-deco is-' + name;
            part.setAttribute('aria-hidden', 'true');
            if (text) { const label = document.createElement('small'); label.textContent = text; part.appendChild(label); }
            diagram.appendChild(part);
            return part;
        };
        const leftStick = deco('stick-l', 'L STICK');
        deco('stick-r', 'R STICK');
        deco('dpad', 'D-PAD');
        deco('guide');
        const stickHint = document.createElement('p');
        stickHint.className = 'vf-controls-hint';
        const buttons = new Map();
        let mode = this.padMode;
        let selectedIndex = this.padButton;
        const capLabels = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start',
            'L3', 'R3', '↑', '↓', '←', '→'];
        const updateLabels = () => {
            for (const [index, button] of buttons) {
                const action = controlBindings.padAction(mode, index);
                const label = controlBindings.buttons[index] + ' · ' + controlBindings.actions[mode][action];
                button.setAttribute('aria-label', label);
                button.querySelector('.vf-pad-flyout').textContent = controlBindings.actions[mode][action];
                button.setAttribute('aria-pressed', String(index === selectedIndex));
                this.setActionIcon(button.querySelector('.vf-control-icon'), action, index);
            }
        };
        // Each cap is its own dropdown: the list opens beside it.
        let menu = null;
        let closeTimer = 0;
        const holdMenu = () => clearTimeout(closeTimer);
        const leaveMenu = () => { holdMenu(); closeTimer = setTimeout(() => closeMenu(), 250); };
        const closeMenu = (refocus) => {
            holdMenu();
            if (!menu) return;
            const owner = menu.owner;
            menu.el.remove();
            menu = null;
            document.removeEventListener('pointerdown', outside, true);
            owner.setAttribute('aria-expanded', 'false');
            if (refocus) owner.focus();
        };
        const outside = (e) => {
            if (menu && !menu.el.contains(e.target) && !menu.owner.contains(e.target)) closeMenu();
        };
        const openMenu = (index, owner, focus) => {
            closeMenu();
            const el = this.buildActionMenu(mode, index, (action) => {
                const result = controlBindings.setButton(mode, index, action);
                announce(result.message || (result.saved ? 'Saved.' : 'Applied for this session.'));
                closeMenu(true);
                updateLabels();
            });
            el.addEventListener('keydown', (e) => {
                if (e.key !== 'Escape') return;
                e.preventDefault();
                e.stopPropagation();
                closeMenu(true);
            });
            diagram.appendChild(el);
            menu = { el, owner };
            owner.setAttribute('aria-expanded', 'true');
            // Unfold to the right of the cap, using the whole scroll pane; left only if the right has no room.
            let pane = diagram.parentElement;
            while (pane && !/(auto|scroll|hidden)/.test(getComputedStyle(pane).overflowX + getComputedStyle(pane).overflowY)) pane = pane.parentElement;
            const view = pane ? pane.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
            const box = diagram.getBoundingClientRect(), cap = owner.getBoundingClientRect();
            const z = box.width / diagram.offsetWidth || 1;
            el.style.maxHeight = Math.floor((view.bottom - view.top) / z - 8) + 'px';
            let left = cap.right + 4 * z;
            if (left + el.offsetWidth * z > view.right) left = cap.left - (el.offsetWidth + 4) * z;
            const top = Math.max(view.top + 4, Math.min(cap.top - 40 * z, view.bottom - el.offsetHeight * z - 4));
            el.style.left = (Math.max(view.left + 4, left) - box.left) / z + 'px';
            el.style.top = (top - box.top) / z + 'px';
            el.addEventListener('pointerenter', holdMenu);
            el.addEventListener('pointerleave', leaveMenu);
            document.addEventListener('pointerdown', outside, true);
            if (focus) el.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
        };
        // Drag one cap onto another to swap what they do.
        let dragged = false;
        const startDrag = (e, from, source) => this.dragCap(e, source, diagram, '.vf-pad-cap', () => {
            dragged = true;
            closeMenu();
        }, (drop) => {
            const to = [...buttons].find(([, cap]) => cap === drop)[0];
            // A temp weapon slot only exists on buttons that can carry one.
            const fits = (action, index) => action !== 'tempSlot' || PAD_TEMP_BUTTONS[index];
            if (!fits(controlBindings.padAction(mode, from), to) || !fits(controlBindings.padAction(mode, to), from)) {
                announce('A temp weapon slot cannot sit on that button.');
                return;
            }
            const result = controlBindings.swapButtons(mode, from, to);
            if (result.ok) announce(result.saved ? 'Swapped.' : 'Swapped for this session.');
            selectedIndex = this.padButton = to;
            updateLabels();
        });
        const sync = (context = mode) => {
            mode = context;
            closeMenu();
            updateLabels();
            leftStick.firstChild.textContent = mode === 'combat' ? 'L STICK · MOVE' : 'L STICK · NAVIGATE';
            stickHint.textContent = mode === 'combat'
                ? 'Left stick moves. Set temporary weapons in the ship’s Shortcuts.'
                : 'Left stick navigates menus.';
        };

        // Read the diagram from shoulders through the centre and face controls.
        for (const index of [6, 7, 4, 5, 8, 9, 12, 3, 14, 15, 2, 1, 13, 0, 10, 11]) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'vf-pad-cap vf-pad-button-' + index;
            const badge = document.createElement('span');
            badge.className = 'vf-control-key-badge';
            badge.textContent = capLabels[index];
            button.setAttribute('aria-haspopup', 'listbox');
            button.setAttribute('aria-expanded', 'false');
            const flyout = document.createElement('span');
            flyout.className = 'vf-pad-flyout';
            flyout.setAttribute('aria-hidden', 'true');
            button.append(this.makeIcon(undefined, true), badge, flyout);
            const unfold = (focus) => {
                holdMenu();
                if (menu && menu.owner === button && menu.el.isConnected) {
                    if (focus) menu.el.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
                    return;
                }
                selectedIndex = this.padButton = index;
                sync();
                openMenu(index, button, focus);
            };
            // Hover only unfolds the label (CSS); the list opens on click.
            button.addEventListener('pointerenter', () => { if (menu && menu.owner === button) holdMenu(); });
            button.addEventListener('pointerleave', () => { if (menu && menu.owner === button) leaveMenu(); });
            button.addEventListener('click', (e) => {
                if (dragged) { dragged = false; return; } // the release of a drag is not a click
                unfold(e.detail === 0); // keyboard / pad: move into the list
            });
            button.addEventListener('pointerdown', (e) => { dragged = false; startDrag(e, index, button); });
            buttons.set(index, button);
            diagram.appendChild(button);
        }
        inspector.append(this.makePadMode(sync), stickHint, this.makeReset(() => {
            const saved = controlBindings.reset(mode);
            announce(saved ? 'Controller defaults restored.' : 'Controller defaults restored for this session.');
        }));
        shell.append(diagram, inspector);
        this.observeBindings(shell, updateLabels);
        sync();
        return shell;
    },

    /** Drag a cap (key or pad button) onto another one inside the same board. */
    dragCap(e, source, board, selector, begin, drop) {
        if (e.button !== 0) return;
        const start = { x: e.clientX, y: e.clientY };
        let ghost = null, target = null;
        const capAt = (x, y) => {
            const cap = document.elementFromPoint(x, y)?.closest(selector);
            return cap && cap !== source && !cap.disabled && board.contains(cap) ? cap : null;
        };
        const move = (ev) => {
            if (!ghost) {
                if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
                const icon = source.querySelector('.vf-control-icon');
                if (!icon || icon.dataset.action === 'none') return; // nothing to carry
                begin();
                ghost = icon.cloneNode(true);
                ghost.classList.add('vf-pad-ghost');
                board.appendChild(ghost);
                board.classList.add('is-dragging');
                source.classList.add('is-drag-source');
            }
            const box = board.getBoundingClientRect(), z = box.width / board.offsetWidth || 1;
            ghost.style.setProperty('left', (ev.clientX - box.left) / z + 'px', 'important');
            ghost.style.setProperty('top', (ev.clientY - box.top) / z + 'px', 'important');
            const next = capAt(ev.clientX, ev.clientY);
            if (next !== target) {
                target?.classList.remove('is-drop-target');
                target = next;
                target?.classList.add('is-drop-target');
            }
        };
        const end = (ev) => {
            source.removeEventListener('pointermove', move);
            source.removeEventListener('pointerup', end);
            source.removeEventListener('pointercancel', end);
            const onto = ghost && ev.type === 'pointerup' ? capAt(ev.clientX, ev.clientY) : null;
            ghost?.remove();
            board.classList.remove('is-dragging');
            source.classList.remove('is-drag-source');
            target?.classList.remove('is-drop-target');
            if (onto) drop(onto);
        };
        source.setPointerCapture(e.pointerId);
        source.addEventListener('pointermove', move);
        source.addEventListener('pointerup', end);
        source.addEventListener('pointercancel', end);
    },

    handlePadKey(type, key) {
        const focused = document.activeElement;
        const dialog = this.dialog?.open ? this.dialog : null;
        const section = focused?.closest('details[data-section="controls"][open]');
        const nav = focused?.closest('.settings-nav-item[data-section="controls"]');
        if (nav && !dialog && type === 'keydown' && (key === 'Enter' || key === 'ArrowRight')) {
            nav.click();
            const focusLayout = () => nav.closest('.settings-panel')
                ?.querySelector('details[data-section="controls"][open] [aria-selected="true"]');
            const layout = focusLayout();
            if (layout) layout.focus();
            else requestAnimationFrame(() => { if (document.activeElement === nav) focusLayout()?.focus(); });
            return true;
        }
        const scope = dialog || section?.querySelector('.vf-controls-panel');
        if (!scope) return false;
        if (type !== 'keydown') return true;
        if (key === 'Escape') {
            const open = scope.querySelector('.vf-pad-menu');
            if (open) {
                const owner = scope.querySelector('.vf-pad-cap[aria-expanded="true"]');
                open.remove();
                owner?.setAttribute('aria-expanded', 'false');
                owner?.focus();
                return true;
            }
            if (focused?.closest('.vf-pad-assignment, .vf-key-assignment')) {
                scope.querySelector(':is(.vf-pad-cap, .vf-key-cap)[aria-pressed="true"]')?.focus();
                return true;
            }
            if (dialog) dialog.close();
            else section.closest('.settings-panel')?.querySelector('.settings-nav-item[data-section="controls"]')?.focus();
            return true;
        }
        const items = Array.from(scope.querySelectorAll('button:not([tabindex="-1"]), select'));
        if (focused?.matches('[role="tab"]') && (key === 'ArrowLeft' || key === 'ArrowRight')) {
            focused.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
        } else if (key === 'ArrowUp' || key === 'ArrowDown') {
            const current = items.indexOf(focused);
            const next = (current + (key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
            items[next].focus();
        } else if (focused?.tagName === 'SELECT' && (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Enter')) {
            const next = (focused.selectedIndex + (key === 'ArrowLeft' ? -1 : 1) + focused.length) % focused.length;
            focused.selectedIndex = next;
            focused.dispatchEvent(new Event('change'));
        } else if (key === 'Enter' && focused?.tagName === 'BUTTON') {
            focused.click();
            if (focused.matches('.vf-key-cap')) {
                scope.querySelector('.vf-key-assignment select')?.focus();
            }
        }
        return true;
    }
};

// The store is authoritative for the diagrams and the editable list, including
// when both the embedded and pause settings panels are mounted.
document.addEventListener('vf-control-bindings-change', () => {
    document.querySelectorAll('[data-control-binding-view]').forEach((view) => view.syncControlBindings());
});
