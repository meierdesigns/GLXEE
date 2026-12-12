"use strict";

const CONTROL_ACTION_ICONS = {
    up: '↑', down: '↓', left: '←', right: '→',
    fire: 'navCrosshair', fireA: 'navCrosshair', fireS: 'navCrosshair', fireD: 'navCrosshair',
    boost: 'statSpeed', ability: 'statAbilities', perk: 'navStar',
    next: 'menuLoadHd', cycle: 'navSliders', temp: 'hsCargo', tempSlot: 'statWeapon',
    reload: 'menuRetry', reloadA: 'menuRetry', reloadS: 'menuRetry', reloadD: 'menuRetry',
    pause: 'Ⅱ', confirm: '✓', back: '↶'
};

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

    createPanel() {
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

    setActionIcon(icon, action) {
        const name = action || 'none';
        if (icon.dataset.action === name) return;
        icon.dataset.action = name;
        const key = CONTROL_ACTION_ICONS[name];
        if (!key || key.length === 1) {
            icon.textContent = key || '–';
            return;
        }
        const size = icon.classList.contains('vf-control-cap-icon') ? 48 : 18;
        icon.innerHTML = typeof iconRenderer !== 'undefined'
            ? iconRenderer.imgHtml(key, size, 'vf-control-icon-image', undefined, false) : '•';
        if (/^(fire|reload)[ASD]$/.test(name)) {
            const group = document.createElement('small');
            group.textContent = name.at(-1);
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
        const codes = (letters) => Array.from(letters, (letter) => 'Key' + letter);
        const rows = [
            ['Escape', ...Array.from('1234567890', (n) => 'Digit' + n)],
            codes('QWERTYUIOP'),
            codes('ASDFGHJKL'),
            ['ShiftLeft', ...codes('ZXCVBNM'), 'ShiftRight'],
            ['Space', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight']
        ];
        for (const row of rows) {
            const line = document.createElement('div');
            line.className = 'vf-keyboard-row';
            for (const code of row) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'vf-key-cap';
                button.dataset.keyCode = code;
                const legend = document.createElement('span');
                legend.className = 'vf-control-key-badge';
                const icon = this.makeIcon(undefined, true);
                button.append(legend, icon);
                button.addEventListener('click', () => {
                    selectedKey = this.selectedKey = code;
                    sync();
                });
                buttons.set(code, { button, legend, icon });
                line.appendChild(button);
            }
            keyboard.appendChild(line);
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
        const device = this.makeSelect('List device', [['keyboard', 'Keyboard'], ['controller', 'Controller']],
            this.listDevice, (field) => {
                this.listDevice = field.value;
                showDevice();
            });
        const showDevice = () => {
            rows.replaceChildren(device.value === 'keyboard' ? this.buildKeyboardList(announce) : this.buildPadList(announce));
        };
        list.append(this.makeRow('Device', device), rows);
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

    makePadBinding(mode, index, announce) {
        const choices = Object.entries(controlBindings.actions[mode])
            .filter(([action]) => action !== 'tempSlot' || PAD_TEMP_BUTTONS[index]);
        const label = controlBindings.buttons[index];
        const select = this.makeSelect(label, choices, controlBindings.padAction(mode, index), (field) => {
            const result = controlBindings.setButton(mode, index, field.value);
            row.syncControlBindings();
            announce(result.message || (result.saved ? 'Saved.' : 'Applied for this session.'));
        });
        const row = this.makeRow(label, select, controlBindings.padAction(mode, index));
        this.observeBindings(row, () => {
            const action = controlBindings.padAction(mode, index);
            select.value = action;
            this.setActionIcon(row.querySelector('.vf-control-icon'), action);
        });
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
        const assignment = document.createElement('div');
        assignment.className = 'vf-pad-assignment';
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
                button.title = label;
                button.setAttribute('aria-label', label);
                button.setAttribute('aria-pressed', String(index === selectedIndex));
                this.setActionIcon(button.querySelector('.vf-control-icon'), action);
            }
        };
        const sync = (context = mode) => {
            mode = context;
            assignment.replaceChildren(this.makePadBinding(mode, selectedIndex, announce));
            updateLabels();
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
            button.append(this.makeIcon(undefined, true), badge);
            button.addEventListener('click', () => {
                selectedIndex = this.padButton = index;
                sync();
            });
            buttons.set(index, button);
            diagram.appendChild(button);
        }
        inspector.append(this.makePadMode(sync), assignment, stickHint, this.makeReset(() => {
            const saved = controlBindings.reset(mode);
            announce(saved ? 'Controller defaults restored.' : 'Controller defaults restored for this session.');
        }));
        shell.append(diagram, inspector);
        this.observeBindings(shell, updateLabels);
        sync();
        return shell;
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
            if (focused.matches('.vf-pad-cap, .vf-key-cap')) {
                scope.querySelector(':is(.vf-pad-assignment, .vf-key-assignment) select')?.focus();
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
