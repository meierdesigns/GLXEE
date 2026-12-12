"use strict";

// HomeStationUI: hull area upgrades (slot size S → M → L), shown in the
// hangar head bar and in the upgrade tab's SHIPS list.
extendClass(HomeStationUI, {
    /** One row per area: level, slots it holds, next size, cost, button. */
    renderAreaUpgradeRows(shipId, profile, compact) {
        if (typeof shipLoadoutManager === 'undefined' || !shipLoadoutManager.getShipAreas
            || typeof profileManager === 'undefined' || !profileManager.getShipAreaLevels) return '';
        const slm = shipLoadoutManager;
        const wallet = profile.resources || {};
        const levels = profileManager.getShipAreaLevels(shipId, profile);
        const max = profileManager.maxShipAreaLevel();
        const kindsIn = { front: 'NOSE WEAPON', center: 'DEFENSE · ENERGY', back: 'ABILITY', wing: 'WING WEAPONS (PAIRS)' };
        return slm.getShipAreas().map((area) => {
            const lv = levels[area.id] || 0;
            const size = 'LV' + lv;
            const maxed = lv >= max;
            const check = profileManager.canPurchaseShipAreaUpgrade(shipId, area.id, profile);
            const cost = check.cost || (!maxed ? economyConfig.getShipAreaUpgradeCost(area.id, lv + 1) : null);
            const bonus = !maxed ? slm.getAreaSlotBonusAt(area.id, lv + 1) : [];
            const bonusText = bonus.length ? ' +' + bonus.length + ' ' + this.slotKindName(bonus[0]) + (bonus.length > 1 ? ' SLOTS' : ' SLOT') : '';
            // Missing resources stays clickable: the click opens the buy modal.
            const lockAttr = check.ok ? '' : (check.reason === 'RESOURCES' ? 'data-short="1"' : 'disabled');
            const action = maxed
                ? '<span class="hs-muted hs-line-action">MAX</span>'
                : `<button type="button" class="action-button hs-line-action" data-area-up="${shipId}|${area.id}" ${lockAttr}` +
                    ` title="${area.label}: ${size} → ${('LV' + (lv + 1))}${bonusText}">` +
                    `${size} → ${('LV' + (lv + 1))}</button>`;
            return `<div class="hs-area-row${compact ? ' is-compact' : ''}" data-area="${area.id}">` +
                (compact ? '' : `<canvas class="hs-area-thumb" width="72" height="48" data-area-thumb="${shipId}|${area.id}"` +
                    ` aria-label="${area.label} on ${this.shipName(shipId)}"></canvas>`) +
                `<span class="hs-area-name"><span class="hs-slot-size is-${size}">${size}</span>` +
                `<strong>${area.label}</strong>` +
                (compact ? '' : `<small>${kindsIn[area.id]}${bonusText ? ' · NEXT' + bonusText : ''}</small>`) +
                `</span>` +
                (cost && !maxed ? this.renderCostGrid(cost, wallet) : '<span></span>') +
                action +
                `</div>`;
        }).join('');
    },

    /** Only the resources the cost actually needs, icon + amount, short ones marked. */
    renderCompactCost(cost, wallet) {
        const ids = (typeof economyConfig !== 'undefined') ? economyConfig.resourceIds : ['scrap', 'ore', 'crystal', 'voltex'];
        return ids.filter((id) => (cost[id] || 0) > 0).map((id) => {
            const short = ((wallet && wallet[id]) || 0) < cost[id];
            return `<span class="hs-area-cost${short ? ' is-short' : ''}" title="${id.toUpperCase()}">` +
                `${this.iconHtml(this.resourceIconKey(id), 16, 'hs-pixel hs-pixel-16')}${cost[id]}</span>`;
        }).join('');
    },

    /** Hangar: four compact area tiles — icon + ON/OFF switch. */
    renderHangarAreaUpgrades(shipId, profile) {
        if (typeof shipLoadoutManager === 'undefined' || !shipLoadoutManager.getShipAreas
            || typeof profileManager === 'undefined' || !profileManager.getShipAreaLevels) return '';
        const slm = shipLoadoutManager;
        const toggleable = slm.getToggleableAreas ? slm.getToggleableAreas() : [];
        // ON/OFF switch for every area except the core.
        const switchHtml = (areaId, on) => toggleable.indexOf(areaId) === -1 ? '' :
            `<label class="hs-area-switch" title="${on ? 'Switch off' : 'Switch on'}">` +
            `<input type="checkbox" data-area-toggle="${shipId}|${areaId}"${on ? ' checked' : ''} aria-label="${this.areaLabel(areaId)} on/off">` +
            `<span class="hs-area-switch-track"><span class="hs-area-switch-label">${on ? 'ON' : 'OFF'}</span></span></label>`;
        // The core has no ON/OFF switch, so it gets no tile.
        const tiles = slm.getShipAreas().map((area) => {
            // Icon (ship with this area lit) instead of the text label; label in the tooltip.
            const name = `<strong class="hs-area-icon" data-ui-tip="${area.label}">${this.hangarAreaIconSvg(area.id)}</strong>`;
            if (toggleable.indexOf(area.id) === -1) return ''; // the core cannot be switched, so no tile
            if (slm.isAreaEnabled && !slm.isAreaEnabled(shipId, area.id)) {
                return `<div class="hs-area-tile is-off" data-area="${area.id}">` +
                    `<span class="hs-area-name">${name}${switchHtml(area.id, false)}</span>` +
                    `</div>`;
            }
            return `<div class="hs-area-tile" data-area="${area.id}">` +
                `<span class="hs-area-name">${name}${switchHtml(area.id, true)}</span>` +
                `</div>`;
        }).join('');
        return `<div class="hs-hangar-areas" aria-label="Hull areas">${tiles}</div>`;
    },

    /** Area pictogram (same art as the sidebar's area bar); hull in light, details in the accent. */
    hangarAreaIconSvg(areaId) {
        const H = 'class="ai-hull"';
        const A = 'class="ai-acc"';
        const art = {
            front: '<path ' + H + ' d="M7 1h2v2h1v2h1v2h1v3H4V7h1V5h1V3h1z"/><path ' + A + ' d="M7 4h2v3H7z"/><path ' + H + ' d="M3 12h10v2H3z"/>',
            center: '<path ' + H + ' d="M3 2h10v12H3z"/><path d="M5 4h6v8H5z" fill="#05060a"/><path ' + A + ' d="M6 6h4v4H6z"/><path ' + H + ' d="M7 7h2v2H7z"/>',
            wing: '<path ' + H + ' d="M1 4h4v2h2v2h2v2h2v2h4v2H1z"/><path ' + A + ' d="M2 12h4v1H2zM4 8h2v1H4z"/><path ' + H + ' d="M14 4h1v6h-1z"/>',
            back: '<path ' + H + ' d="M3 2h10v6H3z"/><path d="M4 3h8v4H4z" fill="#05060a"/><path ' + H + ' d="M3 9h4v3H3zM9 9h4v3H9z"/><path ' + A + ' d="M4 13h2v2H4zM10 13h2v2h-2z"/>'
        };
        return '<svg viewBox="0 0 16 16" width="44" height="44" shape-rendering="crispEdges" aria-hidden="true">' + (art[areaId] || art.center) + '</svg>';
    },

    /** Upgrade tab → SHIPS: per ship, its four hull areas. */
    renderShipFrameUpgrades(profile) {
        const owned = profile.ownedShipIds || [];
        if (!owned.length) {
            return this.emptyHtml('hsShip', 'NO SHIPS OWNED');
        }
        const max = (typeof economyConfig !== 'undefined') ? (economyConfig.maxShipFrameLevel || 8) : 8;
        return owned.map((id) => {
            const level = profileManager.getShipFrameLevel(id, profile);
            const caps = (typeof shipLoadoutManager !== 'undefined')
                ? shipLoadoutManager.getSlotCaps(id, this.shipModelClass(id, typeof shipConfigManager !== 'undefined' ? shipConfigManager.getConfig(id) : null) || 'starfighter')
                : { weapons: 1, defenses: 1, abilities: 1, energy: 1 };
            return `<div class="hs-area-ship">` +
                `<div class="hs-line hs-shop-line">` +
                `<span class="hs-line-name">` +
                `<canvas class="hs-area-thumb is-ship" width="72" height="48" data-area-thumb="${id}|"></canvas>` +
                `<span class="hs-line-text">` +
                `<strong>${this.shipName(id)}</strong>` +
                `<span class="hs-line-meta">AREAS ${level}/${max} · SLOTS W${caps.weapons}/D${caps.defenses}/A${caps.abilities}/E${caps.energy || 1}</span>` +
                this.renderShipClassAffinity(id) +
                `</span></span></div>` +
                this.renderAreaUpgradeRows(id, profile, false) +
                `</div>`;
        }).join('');
    },

    /** "+20% LASER · BURST" — the weapon families this hull type favours. */
    renderShipClassAffinity(shipId) {
        if (typeof weaponConfigManager === 'undefined' || !weaponConfigManager.getShipClassWeaponAffinity) return '';
        const cls = this.shipModelClass(shipId, typeof shipConfigManager !== 'undefined' ? shipConfigManager.getConfig(shipId) : null);
        const ids = weaponConfigManager.getShipClassWeaponAffinity(cls);
        if (!ids.length) return '';
        const names = ids.map((w) => (weaponConfigManager.getWeapon(w).name || w).toUpperCase());
        return `<span class="hs-line-meta hs-class-affinity">${this.shipClassLabel(cls)} · +20% DMG: ${names.join(' · ')}</span>`;
    },

    /**
     * Small ship render per area row with that area outlined, so the row
     * shows where on the hull the upgrade lands. Empty area = whole ship.
     */
    drawAreaThumbs() {
        if (!this.overlay || typeof shipLoadoutManager === 'undefined') return;
        const loader = (typeof graphicsManager !== 'undefined') ? graphicsManager.shipAssetLoader : null;
        // Until ship assets are loaded the renderers only produce a stand-in shape;
        // keep the placeholder icon instead (scheduleShipThumbs retries).
        if (!loader || !loader.loaded) return;
        const accent = this.getHangarPreviewAccent ? this.getHangarPreviewAccent() : '#ffffff';
        const models = {};
        this.overlay.querySelectorAll('canvas[data-area-thumb]').forEach((c) => {
            const [shipId, areaId] = (c.getAttribute('data-area-thumb') || '').split('|');
            let model = models[shipId];
            if (!model) {
                model = Object.assign({}, this.getHangarShipModel(shipId));
                if (shipLoadoutManager.applyLayoutToModel) shipLoadoutManager.applyLayoutToModel(model, shipId);
                models[shipId] = model;
            }
            // Match the CSS layout box (offset*, not getBoundingClientRect — the
            // home-station glass host is transform:scale'd). Table thumbs are
            // larger than the legacy 56×44 canvas attributes.
            const cssW = Math.max(1, c.offsetWidth || c.width);
            const cssH = Math.max(1, c.offsetHeight || c.height);
            if (c.width !== cssW) c.width = cssW;
            if (c.height !== cssH) c.height = cssH;
            const ctx = c.getContext('2d');
            ctx.clearRect(0, 0, c.width, c.height);
            ctx.imageSmoothingEnabled = false;
            if (ctx.mozImageSmoothingEnabled !== undefined) ctx.mozImageSmoothingEnabled = false;
            if (ctx.webkitImageSmoothingEnabled !== undefined) ctx.webkitImageSmoothingEnabled = false;
            if (ctx.msImageSmoothingEnabled !== undefined) ctx.msImageSmoothingEnabled = false;
            const mw = Math.max(8, model.width || 20);
            const mh = Math.max(8, model.height || 16);
            // Same combat footprint fit as in-game (PLAYER_FOOTPRINT), then integer
            // nearest-neighbor zoom into the thumb — keeps voxels chunky like flight,
            // not the fine lattice that filled 140×110 1:1.
            const pad = 1;
            const maxW = Math.max(1, c.width - pad * 2);
            const maxH = Math.max(1, c.height - pad * 2);
            // 36 (was 18): render the hull at 2x detail — the station panel is scaled up, so the
            // old 18px source looked far too coarse.
            const footW = 36;
            const unit = footW / 36;
            const combatFit = Math.max(0.25, Math.min(unit, (footW * 1.3) / mw, (footW * 1.3) / mh));
            const bw = Math.max(1, Math.ceil(mw * combatFit));
            const bh = Math.max(1, Math.ceil(mh * combatFit));
            const base = document.createElement('canvas');
            base.width = bw;
            base.height = bh;
            const bctx = base.getContext('2d');
            if (!bctx) return;
            bctx.imageSmoothingEnabled = false;
            try {
                loader.renderShip(bctx, model, 0, 0, combatFit, null, 0, { allowColorMountSprites: true });
            } catch (e) { return; }
            // Table thumbs (no area outline): crop transparent padding so the
            // hull fills the box. Area rows keep the full model bounds.
            let srcX = 0, srcY = 0, srcW = bw, srcH = bh;
            if (!areaId) {
                try {
                    const px = bctx.getImageData(0, 0, bw, bh).data;
                    let minX = bw, minY = bh, maxX = -1, maxY = -1;
                    for (let y = 0; y < bh; y++) {
                        for (let x = 0; x < bw; x++) {
                            if (px[(y * bw + x) * 4 + 3]) {
                                if (x < minX) minX = x;
                                if (y < minY) minY = y;
                                if (x > maxX) maxX = x;
                                if (y > maxY) maxY = y;
                            }
                        }
                    }
                    if (maxX >= minX && maxY >= minY) {
                        srcX = minX;
                        srcY = minY;
                        srcW = maxX - minX + 1;
                        srcH = maxY - minY + 1;
                    }
                } catch (e) { /* keep full bounds */ }
            }
            const fill = Math.min(maxW / srcW, maxH / srcH);
            const zoom = Math.max(1, Math.floor(fill));
            const rw = Math.max(1, srcW * zoom);
            const rh = Math.max(1, srcH * zoom);
            const ox = Math.floor((c.width - rw) / 2);
            const oy = Math.floor((c.height - rh) / 2);
            const scale = (rw / srcW) * combatFit;
            ctx.drawImage(base, srcX, srcY, srcW, srcH, ox, oy, rw, rh);
            // Hide the placeholder icon once the canvas actually has ship pixels.
            if (c.parentNode && c.parentNode.classList) {
                let drawn = false;
                try {
                    const px = ctx.getImageData(0, 0, c.width, c.height).data;
                    for (let i = 3; i < px.length; i += 4) { if (px[i]) { drawn = true; break; } }
                } catch (e) { drawn = true; }
                c.parentNode.classList.toggle('is-drawn', drawn);
            }
            if (!areaId || !model.layout) return;
            const ids = areaId === 'wing' ? ['wingLeft', 'wingRight'] : [areaId];
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1;
            (model.layout.segments || []).filter((seg) => ids.indexOf(seg.id) !== -1).forEach((seg) => {
                ctx.strokeRect(Math.round(ox + seg.x * scale) + 0.5, Math.round(oy + seg.y * scale) + 0.5,
                    Math.max(1, Math.round(seg.width * scale) - 1), Math.max(1, Math.round(seg.height * scale) - 1));
            });
        });
    },

    bindAreaUpgradeButtons() {
        if (!this.overlay) return;
        this.drawAreaThumbs();
        this.overlay.querySelectorAll('[data-area-toggle]').forEach((input) => {
            input.addEventListener('change', () => {
                const [id, area] = (input.getAttribute('data-area-toggle') || '').split('|');
                const res = shipLoadoutManager.setAreaEnabled(id, area, input.checked);
                if (!res.ok) return;
                this._hangarLastModel = null;
                this.statusMsg = this.areaLabel(area) + (input.checked ? ' ON' : ' OFF');
                this._hangarRecenter = true;
                this.createUI();
            });
        });
        this.overlay.querySelectorAll('[data-area-up]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const [id, area] = (btn.getAttribute('data-area-up') || '').split('|');
                this.openAreaUpgradeModal(id, area);
            });
        });
    },

    /** Buy an area level (after the confirm modal). */
    confirmAreaUpgrade(id, area) {
        const label = this.shipName(id) + ' · ' + this.areaLabel(area);
        const btn = this.overlay && this.overlay.querySelector(`[data-area-up="${id}|${area}"]`);
        const res = profileManager.purchaseShipAreaUpgrade(id, area);
        if (res.ok) {
            const msg = label + ' → ' + ('LV' + res.level);
            if (btn) this.playButtonResult(btn, true, msg);
            else this.setStatus(msg);
        } else if (res.reason === 'RESOURCES') {
            this.openResourceBuyModal({
                title: label + ' → ' + ('LV' + (res.nextLevel || 1)),
                cost: res.cost,
                action: { type: 'area-upgrade', id: id, area: area }
            });
        } else if (btn) {
            this.playButtonResult(btn, false, res.reason || 'FAILED');
        }
    },

    /**
     * Confirm dialog for an area upgrade: what changes (slot size, new
     * slots, hull bonus), the cost against the wallet, CONFIRM / CANCEL.
     */
    openAreaUpgradeModal(shipId, areaId) {
        const root = this.overlay && this.overlay.querySelector('.home-station-content');
        if (!root || typeof shipLoadoutManager === 'undefined') return;
        this.closeAreaUpgradeModal();
        const slm = shipLoadoutManager;
        const profile = this.getProfile();
        const lv = profileManager.getShipAreaLevels(shipId, profile)[areaId] || 0;
        const check = profileManager.canPurchaseShipAreaUpgrade(shipId, areaId, profile);
        const cost = check.cost || economyConfig.getShipAreaUpgradeCost(areaId, lv + 1);
        const from = 'LV' + lv;
        const to = ('LV' + (lv + 1));
        const bonus = slm.getAreaSlotBonusAt(areaId, lv + 1);
        // Every area level is one frame level: +8 HP, +1 armor (getFrameHullBonus).
        const hull = { hp: 8, armor: 1 };
        const holds = { front: 'the nose weapon', center: 'defense and energy parts', back: 'ability parts', wing: 'the wing weapons' }[areaId] || '';
        const lines = [
            `<li>${this.areaLabel(areaId)} (${holds}): <strong>${from} → ${to}</strong> — slot sizes are upgraded per slot in the hangar</li>`,
            bonus.length ? `<li>New: <strong>+${bonus.length} ${this.slotKindName(bonus[0])} slot${bonus.length > 1 ? 's' : ''}</strong></li>` : '',
            hull ? `<li>Hull: <strong>+${hull.hp} HP, +${hull.armor} armor</strong></li>` : ''
        ].join('');
        const short = check.reason === 'RESOURCES';
        const modal = document.createElement('div');
        modal.className = 'hs-res-buy-modal hs-area-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Area upgrade');
        modal.innerHTML = `<div class="hs-res-buy-dialog">` +
            `<div class="hs-res-buy-head"><h3>UPGRADE ${this.areaLabel(areaId)}</h3>` +
            `<p class="hs-res-buy-sub">${this.shipName(shipId)} · ${from} → ${to}</p></div>` +
            `<ul class="hs-area-modal-list">${lines}</ul>` +
            `<div class="hs-res-buy-cost">${cost ? this.renderCostGrid(cost, profile.resources || {}, profile) : ''}</div>` +
            (short ? `<p class="hs-area-modal-short">NOT ENOUGH RESOURCES — CONFIRM OPENS THE RESOURCE SHOP</p>` : '') +
            `<div class="hs-res-buy-actions">` +
            `<button type="button" class="action-button hs-res-buy-close" data-area-modal-cancel>CANCEL</button>` +
            `<button type="button" class="action-button" data-area-modal-confirm ${check.ok || short ? '' : 'disabled'}>` +
            `${short ? 'GET RESOURCES' : 'CONFIRM'}</button>` +
            `</div></div>`;
        root.appendChild(modal);
        const confirmBtn = modal.querySelector('[data-area-modal-confirm]');
        const close = () => this.closeAreaUpgradeModal();
        modal.querySelector('[data-area-modal-cancel]').addEventListener('click', close);
        // Click on the dark backdrop cancels too.
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        confirmBtn.addEventListener('click', () => {
            close();
            this.confirmAreaUpgrade(shipId, areaId);
        });
        // ESC cancels, ENTER confirms; the station's own keys stay out of it.
        this._areaModalKeys = (e) => {
            if (e.key === 'Escape' || e.key === 'Backspace') close();
            else if (e.key === 'Enter' && !confirmBtn.disabled) confirmBtn.click();
            else return;
            e.preventDefault();
            e.stopImmediatePropagation();
        };
        document.addEventListener('keydown', this._areaModalKeys, true);
        (confirmBtn.disabled ? modal.querySelector('[data-area-modal-cancel]') : confirmBtn).focus();
    },

    closeAreaUpgradeModal() {
        if (this._areaModalKeys) {
            document.removeEventListener('keydown', this._areaModalKeys, true);
            this._areaModalKeys = null;
        }
        const m = this.overlay && this.overlay.querySelector('.hs-area-modal');
        if (m) m.remove();
    },

    /** Singular slot name for a loadout key (weapons → WEAPON). */
    slotKindName(key) {
        return { weapons: 'WEAPON', defenses: 'DEFENSE', abilities: 'ABILITY', energy: 'ENERGY' }[key]
            || String(key || '').toUpperCase();
    },

    areaLabel(areaId) {
        const a = (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.getShipAreas)
            ? shipLoadoutManager.getShipAreas().find((x) => x.id === areaId) : null;
        return a ? a.label : String(areaId || '').toUpperCase();
    },
});
