"use strict";

/** What each base stat does, in the player's words. */
const SHIP_STAT_INFO = {
    hull: 'The ship\'s health. At 0 it is destroyed.',
    armor: 'Lowers the damage of every hit.',
    damage: 'How hard your weapons hit.',
    thrust: 'How fast the ship moves.',
    energy: 'The pool your shots and systems draw from.'
};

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
                    `<span>${size} → ${('LV' + (lv + 1))}</span>${compact || !cost ? '' : this.renderCostGrid(cost, wallet)}</button>`;
            if (!compact) {
                // One card per area: big ship picture, level steps, what it holds, then price and button.
                const steps = Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'is-on' : ''}"></i>`).join('');
                return `<div class="hs-area-card${maxed ? ' is-max' : ''}" data-area="${area.id}">` +
                    `<div class="hs-area-card-head"><strong>${area.label}</strong><span class="hs-area-steps" aria-label="${size}">${steps}</span></div>` +
                    `<canvas class="hs-area-thumb" width="200" height="140" data-area-thumb="${shipId}|${area.id}"` +
                    ` aria-label="${area.label} on ${this.shipName(shipId)}"></canvas>` +
                    `<div class="hs-area-card-info"><span>${kindsIn[area.id]}</span>` +
                    `<b>${maxed ? 'FULLY UPGRADED' : 'NEXT: ' + (bonusText ? bonusText.trim() : 'BIGGER SLOTS') + ' · +8 HP · +1 ARMOR'}</b></div>` +
                    `<div class="hs-area-card-foot">${action}</div>` +
                    `</div>`;
            }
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

    /** Upgrade tab → SHIPS: per ship, its values and base stat upgrades. */
    renderShipFrameUpgrades(profile) {
        const owned = profile.ownedShipIds || [];
        if (!owned.length) {
            return this.emptyHtml('hsShip', 'NO SHIPS OWNED');
        }
        return owned.map((id) => {
            const [openId, openView] = this.shipModulesOpen().split('|');
            const view = openId === id ? openView || 'modules' : '';
            const button = (key, label) => `<button type="button" class="action-button${view === key ? ' is-open' : ''}"` +
                ` data-ship-modules="${id}|${key}" aria-expanded="${view === key}" data-nav-item>` +
                `${this.iconHtml({ stats: 'navChart', modules: 'hsCraft', parts: 'hsComponents' }[key], 32, 'hs-pixel')}<span>${label}</span></button>`;
            return `<div class="hs-area-ship">` +
                `<div class="hs-area-head">` +
                `<canvas class="hs-area-thumb is-ship" width="200" height="200" data-area-thumb="${id}|"></canvas>` +
                `<div class="hs-area-head-text">` +
                `<strong class="hs-area-head-name">${this.shipTypeIconHtml(id, 48)}${this.shipName(id)}</strong>` +
                `<div class="hs-area-head-groups">` +
                this.shipHeadGroup('STATS', this.renderShipStatChips(id, profile)) +
                `</div>` +
                `</div>` +
                `<div class="hs-area-head-actions">${button('stats', 'BASE STATS')}${button('modules', 'MODULES')}${button('parts', 'SUITED PARTS')}</div>` +
                `</div>` +
                // Under the card: only what a button opened.
                (view === 'modules' ? this.renderModuleTypeUpgrades(profile, id)
                    : view === 'parts' ? this.renderShipSuits(profile, id)
                        : view === 'stats' ? `<h4 class="hs-area-title">BASE STATS</h4>` +
                            `<div class="hs-area-cards is-stats">${this.renderShipStatCards(id, profile)}</div>` : '') +
                `</div>`;
        }).join('');
    },

    /** The block open under a ship card, 'shipId|view' ('' = none); closed again on every entry. */
    shipModulesOpen() {
        return this._shipModules || '';
    },

    /** The type's silhouette; own types use their base type's. */
    shipTypeIconHtml(shipId, size) {
        const cfg = typeof shipConfigManager !== 'undefined' ? shipConfigManager.getConfig(shipId) : {};
        const map = window.VF_VECTOR_ICONS.map;
        const id = [shipId, cfg.baseId, 'player'].find((t) => map['shipType_' + t]);
        return this.iconHtml('shipType_' + id, size, 'hs-pixel');
    },

    /** Which parts move this stat on this ship, best first; unusable ones struck through. */
    shipStatPartsTip(shipId, stat) {
        if (typeof shipConfigManager === 'undefined' || !shipConfigManager.partRating) return '';
        if (typeof ensureUniquePartIcons === 'function') ensureUniquePartIcons();
        const abilities = typeof abilityConfigManager !== 'undefined' ? abilityConfigManager.configs : {};
        const fx = typeof ABILITY_STAT_EFFECTS !== 'undefined' ? ABILITY_STAT_EFFECTS : {};
        const pct = (mul) => (mul >= 1 ? '+' : '−') + Math.abs(Math.round((mul - 1) * 100)) + '%';
        const rows = [];
        const TINT = { defenses: '#4fb3ff', abilities: '#b784ff', energy: '#ffe14a' };
        // Every row carries its part's icon; the colour says which kind of part it is.
        const icon = (cat, id) => (cat === 'weapons'
            ? (typeof iconRenderer !== 'undefined' && iconRenderer.weaponImgHtml ? iconRenderer.weaponImgHtml(id, 24, 'hs-pixel', false) : '')
            : this.iconHtml((abilities[id] && abilities[id].icon) || 'statAbilities', 24, 'hs-pixel', false, TINT[cat]));
        const add = (cat, id, name, effect) => !isUpgradedPart(id, name) && rows.push({ cat, icon: icon(cat, id), name: partListName(name).toUpperCase(), effect, rate: shipConfigManager.partRating(shipId, cat, id) });
        const cat = (id) => (shipLoadoutManager.isDefenseId(id) ? 'defenses' : 'abilities');
        const each = (test, effect) => Object.keys(abilities).forEach((id) => {
            if (!shipLoadoutManager.isEnergyId(id) && test(id, fx[id] || {})) add(cat(id), id, abilities[id].name || id, effect(fx[id] || {}, id));
        });
        if (stat === 'damage') {
            const guns = new Set(shipConfigManager.suitedWeapons(shipId).concat(Object.keys(weaponConfigManager.createDefaults ? weaponConfigManager.createDefaults() : {})));
            guns.forEach((id) => {
                const w = weaponConfigManager.getWeapon(id) || {};
                add('weapons', id, w.name || id, w.damage ? w.damage + ' DMG' : 'WEAPON');
            });
            each((id, e) => e.damageMul, (e) => pct(e.damageMul));
        } else if (stat === 'armor') {
            each((id, e) => e.armor || /armor/.test(id), (e) => (e.armor ? '+' + e.armor : 'LESS DAMAGE'));
        } else if (stat === 'thrust') {
            each((id, e) => e.speedMul, (e) => pct(e.speedMul));
        } else if (stat === 'energy') {
            Object.keys(abilities).filter((id) => shipLoadoutManager.isEnergyId(id)).forEach((id) => add('energy', id, abilities[id].name || id, ''));
        }
        const groups = [['great', '★ PERFECT MATCH'], ['ok', '✓ COMPATIBLE'], ['no', '✕ INCOMPATIBLE']].map(([rate, title]) => {
            const list = rows.filter((r) => r.rate === rate);
            return list.length ? `<span class="hs-fit is-${rate}"><em>${title}</em>` +
                list.map((r) => `<span class="is-${r.cat}">${r.icon}<i>${r.name}</i><small class="${String(r.effect).charAt(0) === '−' ? 'is-minus' : ''}">${r.effect}</small></span>`).join('') + `</span>` : '';
        }).join('');
                return `<span class="hs-fit-tip" role="tooltip"><span class="hs-fit-what" role="note">${this.iconHtml('navInfo', 32, 'hs-pixel', false, '#4fb3ff')}<span><b>${stat.toUpperCase()}</b>${SHIP_STAT_INFO[stat] || ''}</span></span>${groups || '<span class="hs-fit"><em>NO PART CHANGES THIS STAT</em></span>'}</span>`;
    },

    /** Icon, value and name in the stat's colour. */
    shipHeadChip(icon, title, value, color, label, tip) {
        return `<span class="hs-head-tile" tabindex="0" style="--st:${color}" aria-label="${title}">${this.iconHtml(icon, 32, 'hs-pixel', false, color)}<b>${value}</b><small>${label}</small>${tip || ''}</span>`;
    },

    /** A titled cluster of header tiles. */
    shipHeadGroup(title, tiles) {
        return `<div class="hs-head-group"><span class="hs-head-group-title">${title}</span><div>${tiles}</div></div>`;
    },

    /** The ship's base stats for its header, same numbers as the BASE STATS cards. */
    renderShipStatChips(shipId, profile) {
        const now = this.shipStatValues(shipId);
        const keys = { hull: 'health', armor: 'armor', damage: 'damage', energy: 'energy', thrust: 'speed' };
        return profileManager.shipStatUpgradeDefs().map((d) => {
            const v = Number(now[keys[d.id]]) || 0;
            const shown = d.id === 'thrust' ? window.vfStats.thrust(v) : String(Math.round(v * 10) / 10);
            return this.shipHeadChip(window.vfStats.icon(d.stat), d.label, shown, window.vfStats.color(d.stat), d.label, this.shipStatPartsTip(shipId, d.id));
        }).join('');
    },

    /** The same values with nothing mounted: hull plus its bought upgrades. */
    shipBaseStatValues(shipId) {
        const slm = shipLoadoutManager;
        const bare = Object.assign({}, slm.getLoadout(shipId), { weapons: [], weaponSlots: [], defenses: [], abilities: [], energy: [] });
        const own = Object.prototype.hasOwnProperty.call(slm, 'getLoadout');
        const real = slm.getLoadout;
        slm.getLoadout = function (id) {
            return String(id) === String(shipId) ? JSON.parse(JSON.stringify(bare)) : real.call(this, id);
        };
        try {
            return this.shipStatValues(shipId);
        } finally {
            if (own) slm.getLoadout = real; else delete slm.getLoadout;
        }
    },

    /** One card per base stat: value now → next, level steps, price and button. */
    renderShipStatCards(shipId, profile) {
        const wallet = profile.resources || {};
        const levels = profileManager.getShipStatLevels(shipId, profile);
        const now = this.shipStatValues(shipId);          // same numbers as the ship card
        const bare = this.shipBaseStatValues(shipId);     // hull and upgrades only, no parts
        return profileManager.shipStatUpgradeDefs().map((d) => {
            const max = profileManager.maxShipStatLevel(shipId, d.id);
            const lv = levels[d.id] || 0;
            const maxed = lv >= max;
            const key = { hull: 'health', armor: 'armor', damage: 'damage', energy: 'energy', thrust: 'speed' }[d.id];
            const total = Number(now[key]) || 0;
            const base = Number(bare[key]) || 0;
            const show = (v) => (d.id === 'thrust' ? window.vfStats.thrust(v) : String(Math.round(v * 10) / 10));
            const color = window.vfStats.color(d.stat);
            // Damage comes from the guns: the ship's own share is the bonus it gives them.
            const isDamage = d.id === 'damage';
            // The ship's own value at any step of this stat.
            const at = (k) => (isDamage ? '+' + Math.round(d.per * k * 1000) / 10 + '%'
                : show(d.id === 'thrust' ? base / (1 + d.per * lv) * (1 + d.per * k) : base + d.per * (k - lv)));
            const big = at(lv);
            const parts = Math.round((total - base) * 10) / 10;
            const sum = isDamage ? `WEAPONS <b>${show(total)}</b>`
                : `${parts >= 0 ? '+' : '−'} ${show(Math.abs(parts))} PARTS = <b>${show(total)}</b>`;
            const steps = Array.from({ length: max }, (_, i) =>
                `<i class="${i < lv ? 'is-on' : ''}" data-info="STEP ${i + 1} · ${at(i + 1)}"></i>`).join('');
            const check = profileManager.canPurchaseShipStatUpgrade(shipId, d.id, profile);
            const action = maxed
                ? '<span class="hs-muted hs-line-action">MAX</span>'
                : `<button type="button" class="action-button hs-line-action" data-nav-item data-stat-up="${shipId}|${d.id}"` +
                    ` ${check.ok ? '' : (check.reason === 'RESOURCES' ? 'data-short="1"' : 'disabled')}><span>UPGRADE</span>${this.renderCostGrid(check.cost, wallet)}</button>`;
            return `<div class="hs-area-card is-stat${maxed ? ' is-max' : ''}" style="--st:${color}">` +
                `<div class="hs-area-card-head">${this.iconHtml(window.vfStats.icon(d.stat), 32, 'hs-pixel', false, color)}<strong>${d.label}</strong></div>` +
                `<div class="hs-stat-big"><b>${big}</b></div>` +
                `<span class="hs-area-steps is-fine" aria-label="${lv} of ${max}">${steps}</span><span class="hs-stat-level">${lv}/${max}</span>` +
                `<div class="hs-stat-sum">${sum}</div>` +
                `<div class="hs-area-card-info"><span>${d.text} PER LEVEL</span></div>` +
                `<div class="hs-area-card-foot">${action}</div>` +
                `</div>`;
        }).join('');
    },

    buyShipStat(shipId, statId) {
        const res = profileManager.purchaseShipStatUpgrade(shipId, statId);
        const def = profileManager.shipStatUpgradeDefs().find((d) => d.id === statId);
        const label = this.shipName(shipId) + ' · ' + def.label;
        if (res.ok) {
            this._hangarLastModel = null;
            this.statusMsg = label + ' → LV' + res.level;
            this.createUI();
        } else if (res.reason === 'RESOURCES') {
            this.openResourceBuyModal({
                title: label + ' → LV' + (res.nextLevel || 1),
                cost: res.cost,
                action: { type: 'stat-upgrade', id: shipId, stat: statId }
            });
        } else {
            this.setStatus(res.reason || 'FAILED');
        }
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
            const cssW = Math.max(1, c.clientWidth || c.width);
            const cssH = Math.max(1, c.clientHeight || c.height);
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
            // Drawn at the size it is shown, like the hangar: magnifying a tiny render gave coarse blocks.
            const combatFit = Math.max(0.25, Math.min((c.width * 0.9) / mw, (c.height * 0.9) / mh));
            const bw = Math.max(1, Math.ceil(mw * combatFit));
            const bh = Math.max(1, Math.ceil(mh * combatFit));
            const base = document.createElement('canvas');
            const room = Math.max(bw, bh);                    // parts may stick out of the model box
            base.width = bw + room * 2;
            base.height = bh + room * 2;
            const bctx = base.getContext('2d');
            if (!bctx) return;
            bctx.imageSmoothingEnabled = false;
            try {
                loader.renderShip(bctx, model, room, room, combatFit, null, 0, { allowColorMountSprites: true });
            } catch (e) { return; }
            // Crop to the painted hull so it sits in the middle of the box.
            let srcX = room, srcY = room, srcW = bw, srcH = bh;
            try {
                const px = bctx.getImageData(0, 0, base.width, base.height).data;
                let minX = base.width, minY = base.height, maxX = -1, maxY = -1;
                for (let y = 0; y < base.height; y++) {
                    for (let x = 0; x < base.width; x++) {
                        if (px[(y * base.width + x) * 4 + 3] > 40) {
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
            } catch (e) { /* keep the model box */ }
            const fill = Math.min((c.width - 2) / srcW, (c.height - 2) / srcH);
            const zoom = fill < 1 ? fill : Math.floor(fill);
            const rw = Math.max(1, Math.round(srcW * zoom));
            const rh = Math.max(1, Math.round(srcH * zoom));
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
            // The area = the hull's painted pixels inside its segment boxes: the line follows the real shape.
            const own = document.createElement('canvas');
            own.width = base.width;
            own.height = base.height;
            const octx = own.getContext('2d');
            const boxes = (model.layout.segments || []).filter((seg) => ids.indexOf(seg.id) !== -1);
            if (!boxes.length) return;
            octx.beginPath();
            boxes.forEach((seg) => {
                const x = Math.round(room + seg.x * combatFit);
                const y = Math.round(room + seg.y * combatFit);
                octx.rect(x, y, Math.round(room + (seg.x + seg.width) * combatFit) - x, Math.round(room + (seg.y + seg.height) * combatFit) - y);
            });
            octx.clip();
            octx.drawImage(base, 0, 0);
            this.markThumbArea(ctx, own, { srcX, srcY, srcW, srcH, ox, oy, rw, rh });
        });
    },

    /** Dim everything but the area and trace its exact edge with a crisp line. */
    markThumbArea(ctx, own, at) {
        const W = ctx.canvas.width;
        const H = ctx.canvas.height;
        const mask = document.createElement('canvas');
        mask.width = W;
        mask.height = H;
        const m = mask.getContext('2d');
        m.imageSmoothingEnabled = false;
        m.drawImage(own, at.srcX, at.srcY, at.srcW, at.srcH, at.ox, at.oy, at.rw, at.rh);
        const px = m.getImageData(0, 0, W, H).data;
        const lit = (x, y) => x >= 0 && y >= 0 && x < W && y < H && px[(y * W + x) * 4 + 3] > 120;
        const img = ctx.getImageData(0, 0, W, H);
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                if (!lit(x, y)) img.data[(y * W + x) * 4 + 3] *= 0.28;
            }
        }
        ctx.putImageData(img, 0, 0);
        // Two-pixel line just outside the area, so none of its own pixels are covered.
        ctx.fillStyle = '#ffffff';
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                if (!lit(x, y)) continue;
                if (!lit(x - 1, y)) ctx.fillRect(x - 2, y, 2, 1);
                if (!lit(x + 1, y)) ctx.fillRect(x + 1, y, 2, 1);
                if (!lit(x, y - 1)) ctx.fillRect(x, y - 2, 1, 2);
                if (!lit(x, y + 1)) ctx.fillRect(x, y + 1, 1, 2);
            }
        }
    },

    bindAreaUpgradeButtons() {
        if (!this.overlay) return;
        this.drawAreaThumbs();
        // Pick a module track: swap the detail card in place, no rebuild.
        this.overlay.querySelectorAll('[data-mod-pick]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const key = btn.getAttribute('data-mod-pick');
                const split = btn.closest('.hs-mod-split');
                this._modTrack = key;
                split.querySelectorAll('[data-mod-pick]').forEach((b) => {
                    b.classList.toggle('is-open', b === btn);
                    b.setAttribute('aria-pressed', String(b === btn));
                });
                split.querySelectorAll('[data-mod-detail]').forEach((c) => {
                    c.classList.toggle('is-shown', c.getAttribute('data-mod-detail') === key);
                });
            });
        });
        this.overlay.querySelectorAll('[data-suit-all]').forEach((btn) => {
            btn.addEventListener('click', () => {
                this._suitAll = btn.getAttribute('data-suit-all') === '1';
                try { localStorage.setItem('vfSuitAll', this._suitAll ? '1' : '0'); } catch (e) { /* not stored */ }
                this.createUI();
            });
        });
        this.overlay.querySelectorAll('[data-ship-modules]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-ship-modules');       // 'shipId|view'
                this._shipModules = this.shipModulesOpen() === id ? '' : id;
                this.createUI();
            });
        });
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
        this.overlay.querySelectorAll('[data-stat-up]').forEach((btn) => {
            btn.addEventListener('click', () => this.buyShipStat(...(btn.getAttribute('data-stat-up') || '').split('|')));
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
