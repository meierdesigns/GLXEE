"use strict";

// HomeStationUI methods, split from home-station.js.
// UPGRADE → EQUIPMENT: station/ship inventory grids for the active ship.
// Equipped parts appear in SHIP STORAGE; select a cell for upgrades/unequip.
extendClass(HomeStationUI, {
    /** bucket (weapons/defenses/abilities/energy) -> kind arg expected by shipLoadoutManager. */
    _itemBucketKind(bucket) {
        return bucket === 'weapons' ? 'weapon'
            : bucket === 'defenses' ? 'defense'
                : bucket === 'energy' ? 'energy' : 'ability';
    },

    /** Whether the active ship currently has this item mounted. */
    _itemIsEquippedOnShip(shipId, bucket, id) {
        if (typeof shipLoadoutManager === 'undefined' || !shipId || !id) return false;
        const L = shipLoadoutManager.getLoadout(shipId);
        if (!L) return false;
        if (bucket === 'weapons') {
            return (L.weaponSlots || L.weapons || []).indexOf(id) !== -1;
        }
        return (L[bucket] || []).indexOf(id) !== -1;
    },

    /** Selected storage item: header + DETAILS upgrades + move/unequip actions.
     *  Empty state when no part is selected in STATION/SHIP STORAGE. */
    renderSelectedEquipItem(profile, shipId) {
        const key = this.expandedEquipItem;
        const wrap = (body) => `<div class="hs-panel hs-equip-col hs-equip-selected">` +
            this.panelTitle('hsHangar', 'SELECTED') + body + `</div>`;
        if (!key || key.indexOf(':') === -1) {
            return wrap(this.emptyHtml('hsHangar', 'SELECT A PART'));
        }
        const sep = key.indexOf(':');
        const bucket = key.slice(0, sep);
        const id = key.slice(sep + 1);
        if (!bucket || !id || bucket === 'blueprints') {
            return wrap(this.emptyHtml('hsHangar', 'SELECT A PART'));
        }
        const parsed = (typeof profileManager !== 'undefined' && profileManager.parsePartInstanceId)
            ? profileManager.parsePartInstanceId(id)
            : { defId: id, unit: null };
        const defId = parsed.defId || id;
        const meta = this._storageItemMeta(bucket, defId);
        const level = (typeof profileManager !== 'undefined') ? profileManager.getItemUpgradeLevel(bucket, id, profile) : 0;
        const trackDefs = (typeof economyConfig !== 'undefined' && economyConfig.itemUpgradeTrackDefs)
            ? economyConfig.itemUpgradeTrackDefs[bucket]
            : null;
        const maxLevel = trackDefs
            ? Object.keys(trackDefs).reduce((sum, t) => {
                if (economyConfig.itemTrackApplies && !economyConfig.itemTrackApplies(bucket, id, t)) return sum;
                return sum + (trackDefs[t].maxLevel || 5);
            }, 0)
            : ((typeof economyConfig !== 'undefined' && economyConfig.itemUpgradeMaxLevel) || 5);
        const kind = this._itemBucketKind(bucket);
        let onStation = false;
        let onShip = false;
        let equipped = false;
        if (parsed.unit != null && profileManager.getPartInstanceLayout) {
            const layout = profileManager.getPartInstanceLayout(profile, bucket, defId);
            onStation = (layout.station || []).indexOf(parsed.unit) !== -1;
            const shipUnits = (layout.ships && layout.ships[shipId]) || [];
            const shipIdx = shipUnits.indexOf(parsed.unit);
            onShip = shipIdx !== -1;
            if (onShip) {
                const eq = profileManager._equippedStorageCount
                    ? profileManager._equippedStorageCount(profile, shipId, bucket, defId)
                    : 0;
                equipped = shipIdx >= 0 && shipIdx < eq;
            }
        } else {
            equipped = this._itemIsEquippedOnShip(shipId, bucket, defId);
            onStation = profileManager.getStationStorageQty(profile, bucket, defId) > 0;
            onShip = profileManager.getShipStorageQty(profile, shipId, bucket, defId) > 0;
        }
        let actionHtml = '';
        if (equipped) {
            actionHtml += `<button class="action-button hs-line-action hs-equip-unequip" data-item-unequip="${shipId}|${kind}|${defId}" title="Unequip">UNEQUIP</button>`;
        }
        // Keep instance id on move attrs so upgrade bags follow this specific copy.
        if (onStation && shipId) {
            actionHtml += `<button class="action-button hs-line-action" data-move-to-ship="${bucket}:${id}" data-ship="${shipId}">TO SHIP</button>`;
        }
        if (onShip) {
            actionHtml += `<button class="action-button hs-line-action" data-move-to-station="${bucket}:${id}" data-ship="${shipId}">TO STATION</button>`;
        }
        const where = equipped ? 'EQUIPPED' : (onStation ? 'STATION' : 'SHIP');
        // Compare selected weapon to what's currently mounted so weaker stats
        // light up (is-bad) — same signal as hangar ability hover.
        let statsHtml = '';
        if (bucket === 'weapons' && this.hangarWeaponStatsHtml) {
            let compareId = null;
            if (!equipped && typeof shipLoadoutManager !== 'undefined') {
                const L = shipLoadoutManager.getLoadout(shipId);
                const mounted = (L && (L.weaponSlots || L.weapons)) || [];
                compareId = mounted.find((w) => w) || null;
            }
            statsHtml = this.hangarWeaponStatsHtml(defId, compareId);
        } else if (bucket === 'abilities' && this.hangarAbilityStatsHtml) {
            statsHtml = this.hangarAbilityStatsHtml(defId);
        } else if (bucket === 'energy' && this.hangarEnergyStatsHtml) {
            statsHtml = this.hangarEnergyStatsHtml(defId);
        }
        const tip = this.hangarModuleTip ? this.hangarModuleTip(kind, defId) : '';
        const desc = tip ? String(tip).split('\n')[1] : '';
        return wrap(
            `<div class="hs-line hs-shop-line hs-equip-line is-expanded">` +
            `<span class="hs-line-name">` +
            `<span class="hs-chip-icon">${meta.icon}</span>` +
            `<span class="hs-line-text">` +
            `<strong>${meta.label}</strong>` +
            `<span class="hs-line-meta">L${level}/${maxLevel} · ${where}</span>` +
            (desc ? `<span class="hs-line-desc">${String(desc).replace(/</g, '&lt;')}</span>` : '') +
            (statsHtml ? `<span class="hs-equip-compare-stats">${statsHtml}</span>` : '') +
            `</span></span>` +
            `<span class="hs-line-actions">${actionHtml}</span>` +
            `</div>` +
            this.renderEquipmentItemDetail(bucket, id, profile)
        );
    },

    /** UPGRADE tab → EQUIPMENT: active ship + station/ship inventory (+ selected part detail). */
    renderEquipmentUpgrades(profile) {
        if (typeof shipLoadoutManager === 'undefined' || typeof profileManager === 'undefined') {
            return '<p class="hs-muted">Equipment management unavailable.</p>';
        }
        const owned = profile.ownedShipIds || [];
        if (!owned.length) return this.emptyHtml('hsShip', 'NO SHIPS OWNED');

        const shipId = (profile.activeShipId && owned.indexOf(profile.activeShipId) !== -1)
            ? profile.activeShipId
            : owned[0];
        const shipPicker = owned.length > 1
            ? `<div class="hs-equip-ship-pick">` + owned.map((id) => {
                const on = id === shipId;
                return `<button type="button" class="action-button hs-equip-ship-btn${on ? ' is-active' : ''}" ` +
                    `data-select-ship="${id}" data-nav-item${on ? ' aria-current="true"' : ''}>` +
                    `${this.shipName(id)}</button>`;
            }).join('') + `</div>`
            : '';

        const selected = this.renderSelectedEquipItem(profile, shipId);

        // After paint: if the selected part is a weaker swap, light up ship-card damage.
        requestAnimationFrame(() => {
            if (this.markShipStatsWorseForSelected) this.markShipStatsWorseForSelected(shipId);
        });

        return `<div class="hs-equip-ship">` +
            shipPicker +
            `<div class="hs-equip-cols">` +
            `<div class="hs-equip-inv">` +
            `<div class="hs-panel hs-equip-col hs-panel-storage">` +
            this.panelTitle('hsCraft', 'STATION STORAGE · ' + this.stationStorageLabel(profile)) +
            `<div class="hs-row">${this.renderStationStorage(profile, { selectKey: this.expandedEquipItem })}</div>` +
            `</div>` +
            `<div class="hs-panel hs-equip-col hs-panel-storage">` +
            this.panelTitle('hsShip', 'SHIP STORAGE') +
            `<div class="hs-row">${this.renderBayShipInventoryGrid(profile, shipId, { selectKey: this.expandedEquipItem })}</div>` +
            `</div>` +
            `</div>` +
            selected +
            `</div>` +
            `</div>`;
    },

    /** Clear up/down marks on ship-card stat chips. */
    clearShipStatCompareMarks() {
        if (!this.overlay) return;
        this.overlay.querySelectorAll('.hs-ship-stat[data-was]').forEach((el) => {
            el.querySelector('b').textContent = el.getAttribute('data-was');
            el.removeAttribute('data-was');
            el.style.width = '';
        });
        this.overlay.querySelectorAll('.hs-ship-stat.is-worse, .hs-ship-stat.is-better, .hs-ship-stat.is-affected').forEach((el) => {
            el.classList.remove('is-worse', 'is-better', 'is-affected');
        });
    },

    /** The ship-card numbers, keyed like their data-stat attribute. */
    shipStatValues(shipId) {
        const cfg = (typeof shipConfigManager !== 'undefined') ? shipConfigManager.getConfig(shipId) : {};
        const m = (typeof shipConfigManager !== 'undefined' && shipConfigManager.getMergedModel)
            ? shipConfigManager.getMergedModel(shipId) : cfg;
        const guns = (m.loadout && m.loadout.weapons) || [];
        return {
            damage: m.weaponConfig
                ? Math.round(guns.reduce((n, w) => n + (Number(m.weaponConfig[w] && m.weaponConfig[w].damage) || 0), 0)
                    * (Number(m.abilityDamageMul) || 1) * 10) / 10
                : cfg.damage,
            health: m.maxHealth,
            armor: (Number(m.armor) || 0) + (Number(m.damageReduction) || 0),
            speed: m.speed,
            energy: m.maxEnergy
        };
    },

    /** The numbers the ship would have with the part mounted: a free slot is filled, else the first swapped. */
    shipStatValuesWith(shipId, kind, defId) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        const bucket = { weapon: 'weapons', defense: 'defenses', ability: 'abilities', energy: 'energy' }[kind];
        if (!slm || !bucket) return null;
        const next = JSON.parse(JSON.stringify(slm.getLoadout(shipId)));
        const caps = slm.getSlotCaps(shipId, slm.resolveModelClass(shipId));
        if (kind === 'weapon') {
            const slots = (next.weaponSlots || next.weapons || []).slice();
            const count = slm.weaponMountSlots ? slm.weaponMountSlots(caps.weapons) : slots.length;
            let at = 0;
            while (at < count && slots[at]) at++;
            slots[at < count ? at : 0] = defId;
            next.weaponSlots = Array.from(slots, (w) => w || null);
            next.weapons = next.weaponSlots.filter(Boolean);
        } else {
            const list = (next[bucket] || []).filter(Boolean);
            if (list.length < (caps[bucket] || 0)) list.push(defId);
            else list[0] = defId;
            next[bucket] = list;
        }
        const own = Object.prototype.hasOwnProperty.call(slm, 'getLoadout');
        const real = slm.getLoadout;
        slm.getLoadout = function (id) {
            return String(id) === String(shipId) ? JSON.parse(JSON.stringify(next)) : real.call(this, id);
        };
        try {
            return this.shipStatValues(shipId);
        } finally {
            if (own) slm.getLoadout = real; else delete slm.getLoadout;
        }
    },

    /** Show the new value in place on every ship-card stat the part would change. */
    previewShipStats(shipId, kind, defId, root) {
        const after = this.shipStatValuesWith(shipId, kind, defId);
        if (!after) return;
        const before = this.shipStatValues(shipId);
        const round = (v) => Math.round((Number(v) || 0) * 100) / 100;
        Object.keys(after).forEach((stat) => {
            const was = round(before[stat]);
            const now = round(after[stat]);
            if (was === now) return;
            (root || this.overlay).querySelectorAll(`.hs-ship-table-name .hs-ship-stat[data-stat="${stat}"]`).forEach((el) => {
                el.classList.remove('is-affected', 'is-worse', 'is-better');
                el.classList.add(now < was ? 'is-worse' : 'is-better');
                const num = el.querySelector('b');
                if (!num) return;
                if (!el.hasAttribute('data-was')) {
                    // Hold the chip at its size: only the number inside changes.
                    if (el.offsetWidth) el.style.width = el.offsetWidth + 'px';
                    el.setAttribute('data-was', num.textContent);
                }
                num.textContent = stat === 'speed' ? window.vfStats.thrust(now) : String(now);
            });
        });
    },

    /** Ship-card stats a part influences (data-stat keys): damage, health, armor, speed, energy. */
    affectedStatsOfPart(kind, id) {
        const out = [];
        if (kind === 'weapon') out.push('damage');
        else if (kind === 'defense') out.push('armor');
        else if (kind === 'energy') out.push('energy');
        else if (kind === 'ability') {
            const e = typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.getAbilityStatEffect
                ? shipLoadoutManager.getAbilityStatEffect(id) : null;
            if (e) {
                if (e.speedMul) out.push('speed');
                if (e.damageMul || e.fireRateMul) out.push('damage');
                if (e.armor) out.push('armor');
            }
        }
        return out;
    },

    /** Light up the ship-card stats the hovered part affects, with the values it would bring. */
    markAffectedStatsForPart(kind, id, scopeEl) {
        if (!this.overlay) return;
        const card = scopeEl && scopeEl.closest ? scopeEl.closest('.hs-ship-card') : null;
        const root = card || this.overlay;
        this.affectedStatsOfPart(kind, id).forEach((stat) => {
            root.querySelectorAll(`.hs-ship-table-name .hs-ship-stat[data-stat="${stat}"]`).forEach((el) => el.classList.add('is-affected'));
        });
        if (scopeEl && scopeEl.classList && scopeEl.classList.contains('is-equipped')) return;
        const p = typeof profileManager !== 'undefined' && profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        const shipId = (scopeEl && scopeEl.getAttribute && (scopeEl.getAttribute('data-drag-ship') || scopeEl.getAttribute('data-ship')))
            || (p && p.activeShipId) || '';
        if (shipId) this.previewShipStats(shipId, kind, id, root);
    },

    /** Preview for a weapon that is not mounted on this ship yet. */
    markShipStatCompareForWeapon(shipId, defId) {
        if (!this.overlay || !shipId || !defId) return;
        if (this._itemIsEquippedOnShip && this._itemIsEquippedOnShip(shipId, 'weapons', defId)) return;
        this.previewShipStats(shipId, 'weapon', defId);
    },

    /** Highlight ship-card numbers for the selected storage part (equipment tab). */
    markShipStatsWorseForSelected(shipId) {
        this.clearShipStatCompareMarks();
        const key = this.expandedEquipItem;
        if (!key || key.indexOf(':') < 0) return;
        const sep = key.indexOf(':');
        const bucket = key.slice(0, sep);
        const rawId = key.slice(sep + 1);
        if (bucket !== 'weapons') return;
        const defId = (typeof profileManager !== 'undefined' && profileManager.parsePartInstanceId)
            ? (profileManager.parsePartInstanceId(rawId).defId || rawId) : rawId;
        this.markShipStatCompareForWeapon(shipId, defId);
    },
});
