"use strict";

// HomeStationUI methods: per-ship SHORTCUTS menu, opened from the OWNED SHIPS card.
// Lists every filled weapon slot (fire key SPACE/A/S/D, same rules as the hangar row
// dropdown) and every active ability (Q/E/R/F or none), writes through shipLoadoutManager.
extendClass(HomeStationUI, {
    /** Equipped weapons as icons under the ship stats; clicking one opens the shortcut menu for that weapon. */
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
            html += `<button type="button" class="hs-ship-icon-btn hs-ship-wk is-active" data-weapon-key-ship="${shipId}" data-weapon-key-slot="${i}" data-nav-item ` +
                `data-ui-tip="${String(name).toUpperCase()} — SHORTCUT ${key} · CLICK TO CHANGE" aria-label="${name} shortcut ${key}">` +
                `${this.moduleIconHtml ? this.moduleIconHtml('weapon', id, 24, 'hs-pixel', false) : ''}<span class="hs-wk-badge">${key}</span></button>`;
        });
        return html ? `<div class="hs-ship-weapon-keys">${html}</div>` : '';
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
            `${k === all ? ' disabled' : ''}>${k.toUpperCase()}</button>`).join('');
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
        const opt = (v, text, cur, dis) => `<option value="${v}"${v === cur ? ' selected' : ''}${dis ? ' disabled' : ''}>${text}</option>`;
        const all = slm.getAllFireKey ? slm.getAllFireKey(L) : 'space';
        let html = '';
        (slm.getSlotList(L, 'weapon') || []).forEach((id, i) => {
            if (!id || (onlyWeaponSlot != null && i !== onlyWeaponSlot)) return;
            const set = slm.getWeaponKeySet(L, i);
            const cur = set.length === 1 ? set[0] : 'multi';
            const opts = ['space', 'a', 's', 'd'].map((k) => opt(k, k.toUpperCase(), cur, k === all && k !== 'space')).join('')
                + (cur === 'multi' ? opt('multi', 'MULTI', cur, true) : '');
            html += `<label class="hs-keys-row"><span class="hs-keys-slot">WEAPON ${i + 1}</span><span class="hs-keys-name">${label(id)}</span>` +
                `<select data-keys-kind="weapon" data-slot-index="${i}">${opts}</select></label>`;
        });
        (onlyWeaponSlot != null ? [] : (slm.getSlotList(L, 'ability') || [])).forEach((id, i) => {
            if (!id) return;
            const a = typeof abilityConfigManager !== 'undefined' ? abilityConfigManager.getAbility(id) : null;
            if (!a || a.type !== 'active') return;
            const cur = slm.getAbilityKey ? slm.getAbilityKey(L, id) : '';
            const opts = opt('', 'NONE', cur) + (slm.ABILITY_KEYS || []).map((k) => opt(k, k.toUpperCase(), cur)).join('');
            html += `<label class="hs-keys-row"><span class="hs-keys-slot">ABILITY ${i + 1}</span><span class="hs-keys-name">${label(id)}</span>` +
                `<select data-keys-kind="ability" data-part-id="${id}">${opts}</select></label>`;
        });
        return html || '<div class="hs-keys-empty">NO WEAPON OR ACTIVE ABILITY EQUIPPED</div>';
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
            `<div class="hs-keys-hint">Pick the key that fires each weapon (SPACE = main fire) or triggers each active ability.</div>` +
            `<div class="hs-keys-list">${this.shipKeysRowsHtml(shipId, onlyWeaponSlot)}</div>` +
            `<div class="hs-keys-actions"><button type="button" class="hs-keys-close" data-keys-close>CLOSE</button></div></div>`;
        this.overlay.appendChild(modal);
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
        // Delegated: the list is re-rendered after every change (other rows' disabled keys shift).
        modal.addEventListener('change', (e) => {
            const sel = e.target;
            if (!sel || !sel.dataset || !sel.dataset.keysKind) return;
            if (sel.dataset.keysKind === 'weapon' && slm.setWeaponFireKey) {
                slm.setWeaponFireKey(shipId, Number(sel.dataset.slotIndex) || 0, sel.value);
            } else if (sel.dataset.keysKind === 'ability' && slm.setAbilityKey) {
                slm.setAbilityKey(shipId, sel.dataset.partId, sel.value);
            }
            modal.querySelector('.hs-keys-list').innerHTML = this.shipKeysRowsHtml(shipId, onlyWeaponSlot);
            if (this.createUI && this.tab !== 'hangar') this._keysDirty = true;
        });
    }
});
