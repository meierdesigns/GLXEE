"use strict";

// HomeStationUI methods: per-ship SHORTCUTS menu, opened from the OWNED SHIPS card.
// Lists every filled weapon slot (fire key SPACE/A/S/D, same rules as the hangar row
// dropdown) and every active ability (Q/E/F or none), writes through shipLoadoutManager.
extendClass(HomeStationUI, {
    /** Equipped weapons as icons under the ship stats; clicking one opens the shortcut menu for that weapon. */
    /** Keyboard fire key + its controller buttons (see core/gamepad/combat.js), e.g. "A / LB·X". */
    fireKeyPadLabel(k) {
        const pad = { space: 'RT·A', a: 'LB·X', s: 'RB·Y', d: 'LT·B' }[k];
        const kb = k === 'space' ? 'SPACE' : String(k).toUpperCase();
        return pad ? kb + ' / ' + pad : kb;
    },

    shipWeaponKeysHtml(shipId) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        if (!slm || !slm.getSlotList) return '';
        const L = slm.getLoadout(shipId) || {};
        let html = '';
        (slm.getSlotList(L, 'weapon') || []).forEach((id, i) => {
            if (!id) return;
            const set = slm.getWeaponKeySet(L, i);
            const key = set.length === 1 ? (set[0] === 'space' ? 'SPC' : set[0].toUpperCase()) : '×' + set.length;
            const name = this.hangarModuleLabel ? this.hangarModuleLabel(id) : String(id);
            html += `<button type="button" class="hs-ship-icon-btn hs-ship-wk is-active" data-weapon-key-ship="${shipId}" data-weapon-key-slot="${i}" data-nav-item style="--wk-c:${(typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeaponUiColor && weaponConfigManager.getWeaponUiColor(id)) || '#ff6a4a'}" ` +
                `data-ui-tip="${String(name).toUpperCase()} — SHORTCUT ${set.length === 1 ? this.fireKeyPadLabel(set[0]) : key} · CLICK TO CHANGE" aria-label="${name} shortcut ${key}">` +
                `${this.moduleIconHtml ? this.moduleIconHtml('weapon', id, 24, 'hs-pixel', false) : ''}<span class="hs-wk-badge">${key}</span></button>`;
        });
        const ico = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? this.iconHtml('hsSettings', 20, 'hs-pixel hs-pixel-20', false) : '';
        html += `<button type="button" class="hs-ship-icon-btn hs-ship-ctrlcfg" data-open-control-config data-nav-item ` +
            `data-ui-tip="KEYBOARD AND CONTROLLER CONFIG">${ico}<span>CONTROLS</span><b aria-hidden="true">›</b></button>`;
        return `<div class="hs-ship-weapon-keys">${html}</div>`;
    },

    /**
     * Small dropdown under a weapon icon: just the extra fire keys A / S / D. SPACE is not listed —
     * it always fires every weapon. Picking the key a weapon already has clears it (SPACE only).
     */
    openWeaponKeyMenu(btn, shipId, slot) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        if (!slm || !btn || !shipId) return;
        const host = btn.parentElement;
        const existing = host && host.querySelector('.hs-wk-menu');
        const sameBtn = existing && existing._for === btn;
        document.querySelectorAll('.hs-wk-menu').forEach((m) => m.remove());
        if (sameBtn) return;
        const L = slm.getLoadout(shipId) || {};
        const set = slm.getWeaponKeySet ? slm.getWeaponKeySet(L, slot) : [];
        const cur = set.length === 1 ? set[0] : 'space';
        const all = slm.getAllFireKey ? slm.getAllFireKey(L) : 'space';
        const menu = document.createElement('div');
        menu.className = 'hs-wk-menu';
        menu._for = btn;
        menu.setAttribute('role', 'listbox');
        menu.innerHTML = ['a', 's', 'd'].map((k) =>
            `<button type="button" class="hs-wk-opt${k === cur ? ' is-on' : ''}" role="option" data-wk-key="${k}"` +
            `${k === all ? ' disabled' : ''}>${this.fireKeyPadLabel(k)}</button>`).join('');
        menu.style.left = btn.offsetLeft + 'px';
        menu.addEventListener('click', (e) => {
            e.stopPropagation();
            const opt = e.target.closest('[data-wk-key]');
            if (!opt || opt.disabled) return;
            const k = opt.getAttribute('data-wk-key');
            slm.setWeaponFireKey(shipId, slot, k === cur ? 'space' : k);
            menu.remove();
            this.createUI();
        });
        ['pointerdown', 'mousedown'].forEach((t) => menu.addEventListener(t, (e) => e.stopPropagation()));
        host.appendChild(menu);
        btn.classList.add('is-menu-open');
        const away = (e) => {
            if (menu.contains(e.target) || btn.contains(e.target)) return;
            menu.remove();
            document.removeEventListener('pointerdown', away, true);
        };
        document.addEventListener('pointerdown', away, true);
    },

    shipKeysRowsHtml(shipId, onlyWeaponSlot) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        if (!slm) return '';
        const L = slm.getLoadout(shipId) || {};
        const label = (id) => (this.hangarModuleLabel ? this.hangarModuleLabel(id) : String(id)).toUpperCase();
        const icon = (kind, id) => (this.moduleIconHtml ? this.moduleIconHtml(kind, id, 32, 'hs-pixel', false) : '');
        // Segmented radio keys: still fire `change` with the chosen value, like the old dropdown.
        const keys = (group, data, list, cur) => `<span class="hs-keys-keys" role="radiogroup">` + list.map((k) =>
            `<label class="hs-keys-key${k.dis ? ' is-off' : ''}"><input type="radio" name="${group}" value="${k.v}" ${data}` +
            `${k.v === cur ? ' checked' : ''}${k.dis ? ' disabled' : ''}><span>${k.t}</span></label>`).join('') + `</span>`;
        const row = (kind, id, slot, control) => `<div class="hs-keys-row"><span class="hs-keys-icon">${icon(kind, id)}</span>` +
            `<span class="hs-keys-info"><span class="hs-keys-slot">${slot}</span><span class="hs-keys-name">${label(id)}</span></span>${control}</div>`;
        const all = slm.getAllFireKey ? slm.getAllFireKey(L) : 'space';
        let html = '';
        (slm.getSlotList(L, 'weapon') || []).forEach((id, i) => {
            if (!id || (onlyWeaponSlot != null && i !== onlyWeaponSlot)) return;
            const set = slm.getWeaponKeySet(L, i);
            const cur = set.length === 1 ? set[0] : 'multi';
            const list = ['space', 'a', 's', 'd'].map((k) => ({ v: k, t: this.fireKeyPadLabel(k), dis: k === all && k !== 'space' }));
            if (cur === 'multi') list.push({ v: 'multi', t: 'MULTI', dis: true });
            html += row('weapon', id, 'WEAPON ' + (i + 1),
                keys('hsk-w' + i, `data-keys-kind="weapon" data-slot-index="${i}"`, list, cur));
        });
        (onlyWeaponSlot != null ? [] : (slm.getSlotList(L, 'ability') || [])).forEach((id, i) => {
            if (!id) return;
            const a = typeof abilityConfigManager !== 'undefined' ? abilityConfigManager.getAbility(id) : null;
            if (!a || a.type !== 'active') return;
            const cur = (slm.getAbilityKey ? slm.getAbilityKey(L, id) : '') || '';
            const list = [{ v: '', t: '—' }].concat((slm.ABILITY_KEYS || []).map((k) => ({ v: k, t: k.toUpperCase() })));
            html += row('ability', id, 'ABILITY ' + (i + 1),
                keys('hsk-a' + i, `data-keys-kind="ability" data-part-id="${id}"`, list, cur));
        });
        if (onlyWeaponSlot == null && slm.getTempFireKey) {
            const list = ['space', 'a', 's', 'd'].map((k) => ({ v: k, t: k.toUpperCase() }));
            html += `<div class="hs-keys-row"><span class="hs-keys-info"><span class="hs-keys-slot">ANY PICKED UP OR BOUGHT GUN · E LOADS IT</span>` +
                `<span class="hs-keys-name">TEMP WEAPON</span></span>` +
                keys('hsk-temp', 'data-keys-kind="temp"', list, slm.getTempFireKey(L)) + `</div>`;
        }
        if (onlyWeaponSlot == null && slm.getTempEquipKey && typeof bulletManager !== 'undefined' && Array.isArray(bulletManager.shotTypes) && bulletManager.shotTypes.length) {
            const pad = this._keysDevice === 'pad';
            const wname = (id) => ((typeof iconRenderer !== 'undefined' && iconRenderer.weaponIconInfo) ? iconRenderer.weaponIconInfo(id).name : id);
            const arrows = { up: 'D-PAD ↑', down: 'D-PAD ↓', left: 'D-PAD ←', right: 'D-PAD →' };
            const padLabel = (k) => (arrows[k] || 'SELECT + ' + String(k).toUpperCase());
            html += `<div class="hs-keys-row hs-keys-temp-grid"><span class="hs-keys-info"><span class="hs-keys-slot">ONE ${pad ? 'BUTTON' : 'KEY'} PER TEMP GUN · LOADS IT FROM THE STOCK (${pad ? 'SELECT' : 'E'} = NEXT) · CLICK, THEN PRESS THE ${pad ? 'BUTTON' : 'KEY'} (ESC CLEARS)</span>` +
                `<span class="hs-keys-name">TEMP WEAPONS</span></span>` +
                `<span class="hs-keys-dev" role="radiogroup"><button type="button" data-keys-device="key" class="${pad ? '' : 'is-on'}">KEYBOARD</button>` +
                `<button type="button" data-keys-device="pad" class="${pad ? 'is-on' : ''}">CONTROLLER</button></span><span class="hs-keys-temp-list">` +
                bulletManager.shotTypes.map((id) => {
                    const cur = pad ? slm.getTempPadKey(L, id) : slm.getTempEquipKey(L, id);
                    const txt = cur ? (pad ? padLabel(cur) : cur.toUpperCase()) : '—';
                    return `<label class="hs-keys-temp"><span>${String(wname(id)).toUpperCase()}</span>` +
                        `<button type="button" class="hs-keys-assign${cur ? ' is-set' : ''}" data-keys-assign="${id}">${txt}</button></label>`;
                }).join('') + `</span></div>`;
        }
        return html || '<div class="hs-keys-empty">NO WEAPON OR ACTIVE ABILITY EQUIPPED</div>';
    },

    /** Draw the ship into the dialog's left pane (running model if it is this ship). */
    drawShipKeysPreview(canvas, shipId) {
        if (!canvas || typeof shipRenderer === 'undefined') return;
        const loader = (typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader)
            || (typeof shipAssetLoader !== 'undefined' ? shipAssetLoader : null);
        const running = typeof bulletManager !== 'undefined' ? bulletManager.currentShipModel : null;
        const model = (running && running.id === shipId) ? running : (loader && loader.getShip(shipId));
        if (!model) return;
        if (!shipRenderer.spriteLoader) shipRenderer.init();
        shipRenderer.renderShipPreview(canvas, model);
    },

    openShipKeysModal(shipId, onlyWeaponSlot) {
        if (!this.overlay || !shipId) return;
        const old = this.overlay.querySelector('.hs-keys-modal');
        if (old) old.remove();
        const name = this.shipName ? this.shipName(shipId) : shipId;
        const modal = document.createElement('div');
        modal.className = 'hs-keys-modal';
        modal.innerHTML = `<div class="hs-keys-box" role="dialog" aria-label="Shortcuts">` +
            `<div class="hs-keys-title">SHORTCUTS · ${String(name).toUpperCase()}</div>` +
            `<div class="hs-keys-hint">Pick the key that fires each weapon (SPACE = main fire) or triggers each active ability. Reload: the key below A / S / D, R for all empty weapons.</div>` +
            `<div class="hs-keys-body"><div class="hs-keys-ship"><canvas width="220" height="220"></canvas></div>` +
            `<div class="hs-keys-list">${this.shipKeysRowsHtml(shipId, onlyWeaponSlot)}</div></div>` +
            `<div class="hs-keys-actions"><button type="button" class="hs-keys-close" data-keys-close>CLOSE</button></div></div>`;
        this.overlay.appendChild(modal);
        this.drawShipKeysPreview(modal.querySelector('.hs-keys-ship canvas'), shipId);
        const close = () => { modal.remove(); if (this._keysDirty) { this._keysDirty = false; this.createUI(); } };
        modal.addEventListener('click', (e) => {
            e.stopPropagation();
            if (e.target === modal || (e.target.closest && e.target.closest('[data-keys-close]'))) close();
        });
        ['pointerdown', 'mousedown', 'keydown', 'keyup'].forEach((t) => modal.addEventListener(t, (e) => {
            if (t === 'keydown' && e.key === 'Escape') close();
            e.stopPropagation();
        }));
        const slm = shipLoadoutManager;
        const refresh = () => { modal.querySelector('.hs-keys-list').innerHTML = this.shipKeysRowsHtml(shipId, onlyWeaponSlot); if (this.createUI && this.tab !== 'hangar') this._keysDirty = true; };
        this._keysDevice = window.vfLastDevice === 'pad' ? 'pad' : 'key';
        modal.querySelector('.hs-keys-list').innerHTML = this.shipKeysRowsHtml(shipId, onlyWeaponSlot);
        let stopAssign = null;
        const PADMAP = { 12: 'up', 13: 'down', 14: 'left', 15: 'right', 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'lb', 5: 'rb' };
        const assign = (btn) => {
            if (stopAssign) stopAssign();
            const id = btn.getAttribute('data-keys-assign'), pad = this._keysDevice === 'pad';
            btn.textContent = pad ? 'PRESS A BUTTON…' : 'PRESS A KEY…';
            btn.classList.add('is-listening');
            let timer = 0;
            const finish = (value) => {
                stopAssign = null;
                document.removeEventListener('keydown', onKey, true);
                if (timer) clearInterval(timer);
                if (value !== undefined) { if (pad) slm.setTempPadKey(shipId, id, value); else slm.setTempEquipKey(shipId, id, value); }
                refresh();
            };
            const onKey = (e) => {
                if (pad) return;
                e.preventDefault(); e.stopPropagation();
                const k = String(e.key).toLowerCase();
                if (k === 'escape' || k === 'backspace' || k === 'delete') return finish('');
                if (slm.isTempEquipKey && !slm.isTempEquipKey(k)) { btn.textContent = 'KEY TAKEN BY THE GAME'; return; }
                finish(k);
            };
            document.addEventListener('keydown', onKey, true);
            if (pad) {
                // buttons already held when assigning starts are ignored until released
                let armed = false;
                timer = setInterval(() => {
                    const gp = (navigator.getGamepads ? Array.from(navigator.getGamepads()) : []).find((g) => g && g.connected);
                    if (!gp) return;
                    const down = Object.keys(PADMAP).filter((i) => gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
                    if (!armed) { if (!down.length) armed = true; return; }
                    if (gp.buttons[8] && gp.buttons[8].pressed && !down.length) return;
                    if (down.length) finish(PADMAP[down[0]]);
                    else if (gp.buttons[9] && gp.buttons[9].pressed) finish('');
                }, 40);
            }
            stopAssign = () => finish();
        };
        modal.addEventListener('click', (e) => {
            const dev = e.target.closest && e.target.closest('[data-keys-device]');
            if (dev) { if (stopAssign) stopAssign(); this._keysDevice = dev.getAttribute('data-keys-device'); refresh(); return; }
            const as = e.target.closest && e.target.closest('[data-keys-assign]');
            if (as) assign(as);
        });
        // Delegated: the list is re-rendered after every change (other rows' disabled keys shift).
        modal.addEventListener('change', (e) => {
            const sel = e.target;
            if (!sel || !sel.dataset || !sel.dataset.keysKind) return;
            if (sel.dataset.keysKind === 'weapon' && slm.setWeaponFireKey) {
                slm.setWeaponFireKey(shipId, Number(sel.dataset.slotIndex) || 0, sel.value);
            } else if (sel.dataset.keysKind === 'ability' && slm.setAbilityKey) {
                slm.setAbilityKey(shipId, sel.dataset.partId, sel.value);
            } else if (sel.dataset.keysKind === 'temp' && slm.setTempFireKey) {
                slm.setTempFireKey(shipId, sel.value);
            }
            modal.querySelector('.hs-keys-list').innerHTML = this.shipKeysRowsHtml(shipId, onlyWeaponSlot);
            if (this.createUI && this.tab !== 'hangar') this._keysDirty = true;
        });
    }
});

// Hovering a weapon key button lifts that weapon in the inventory and dims everything else.
document.addEventListener('pointerover', (e) => {
    const btn = e.target.closest && e.target.closest('[data-weapon-key-slot]');
    document.querySelectorAll('.is-wk-hit, .is-wk-dim').forEach((n) => n.classList.remove('is-wk-hit', 'is-wk-dim'));
    if (!btn) return;
    const ship = btn.getAttribute('data-weapon-key-ship');
    const hits = Array.from(document.querySelectorAll('.hs-storage-cell.is-ship-slot.is-equipped[data-part-kind="weapon"]' +
        `[data-slot-index="${btn.getAttribute('data-weapon-key-slot')}"]`))
        .filter((c) => c.getAttribute('data-drag-ship') === ship);
    hits.forEach((c) => {
        c.classList.add('is-wk-hit');
        c.closest('.hs-storage-grid').querySelectorAll('.hs-storage-cell').forEach((o) => {
            if (o !== c) o.classList.add('is-wk-dim');
        });
    });
});
