"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    renderShopTab(profile) {
        const post = this.getVisitedTradingPost();
        this.ensureShopCategory();
        let rows = '';
        let title = 'SHIP SHOP';
        let titleIcon = 'hsShop';
        if (this.shopCategory === 'blueprints') {
            title = 'BLUEPRINT SHOP';
            titleIcon = 'hsBlueprint';
            rows = this.renderShopBlueprintRows(profile);
        } else if (this.shopCategory === 'parts') {
            title = 'PARTS SHOP';
            titleIcon = 'hsCraft';
            rows = this.renderShopPartRows(profile);
        } else if (this.shopCategory === 'portals') {
            title = 'PORTALS SHOP';
            titleIcon = 'galaxyMilkyWay';
            rows = this.renderShopPortalRows(profile);
        } else if (this.shopCategory === 'resources') {
            title = 'RESOURCE MARKET';
            titleIcon = 'hsStores';
            rows = this.renderShopResourceRows(profile);
        } else if (this.shopCategory === 'styles') {
            title = 'STYLE SHOP';
            titleIcon = 'hsShip';
            rows = this.renderShopStyleRows(profile);
        } else {
            rows = this.renderShopShipRows(profile);
        }
        const shopFaction = this.getShopFaction(profile).toUpperCase();
        const galaxyId = (typeof profileManager !== 'undefined')
            ? profileManager.getCurrentGalaxyId(profile)
            : 'milky_way';
        const galaxyName = String(galaxyId).replace(/_/g, ' ').toUpperCase();
        let stockHint = '';
        if (this.shopCategory === 'portals') {
            stockHint = `<p class="hs-muted hs-hint">Portal modules go into inventory when bought. Install them in STATION → TRAVEL to unlock that galaxy. Only factions you have met in combat are listed.</p>`;
        } else if (this.shopCategory === 'resources') {
            stockHint = `<p class="hs-muted hs-hint">CREDITS = money (uncapped). SCRAP / ORE / CRYSTAL / VOLTEX = materials. Buy &amp; sell materials for credits, stored on the STATION.</p>`;
        } else if (this.shopCategory === 'styles') {
            stockHint = `<p class="hs-muted hs-hint">The first 3 styles of every part and component are free. Unlock more looks here, then pick them in the HANGAR.</p>`;
        } else {
            stockHint = `<p class="hs-muted hs-hint">Station stock for ${galaxyName} · FACTION ${shopFaction}. Travel to change available ships and parts.</p>`;
        }
        if (post) {
            title = post.name + ' · ' + title;
            if (this.shopCategory === 'parts') stockHint = this.renderTradingPostHint(post);
        }
        let head = this.shopCategory === 'resources'
            ? ''
            : this.renderShopCostHeader();
        if (this.isShopSellMode()) {
            title += ' · SELL';
            rows = this.renderShopSellRows(profile);
            head = this.renderShopSellHeader();
            stockHint = `<p class="hs-muted hs-hint">Sell back for 50% of the price in credits. Your starter and active ship cannot be sold; only uncrafted blueprints are listed.</p>`;
        }
        // The active tab already names the resource market; no title or hint needed.
        const plainResources = this.shopCategory === 'resources' && !post && !this.isShopSellMode();
        const undock = post
            ? `<button type="button" class="hs-shop-cat" id="hsUndock" data-nav-item>` +
                `<span class="hs-chip-icon">${this.iconHtml('hsStation', 32, 'hs-pixel')}</span><span>← UNDOCK</span></button>`
            : '';
        return `<div class="hs-section hs-panel hs-shop-root${post ? ' hs-trading-post' : ''}">` +
            `${undock || this.getAvailableShopCategories().length > 1
                ? `<div class="hs-shop-cats">${undock}${this.renderShopCategoryTabs()}</div>` : ''}` +
            `${plainResources ? '' : this.panelTitle(titleIcon, title) + stockHint}` +
            `${this.renderShopToolbar()}` +
            `${profileManager.shopAmmoBarHtml('home-station')}` +
            `<div class="hs-tab-fill hs-shop-list">` +
            `${head}` +
            `${rows || this.emptyHtml('hsShop', 'EMPTY')}` +
            `</div></div>`;
    },

    /** Cropped thumbnail (data URL): combat voxel lattice + integer NN upscale. */
    shipThumbSrc(shipId, box) {
        const cache = this._shipThumbCache || (this._shipThumbCache = {});
        const key = shipId + '|' + box + '|combat';
        if (cache[key]) return cache[key];
        try {
            const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
            if (!loader || !loader.renderShip || !this.getHangarShipModel) return '';
            const model = this.getHangarShipModel(shipId);
            if (!model) return '';
            const mw = Math.max(8, model.width || 20), mh = Math.max(8, model.height || 16);
            const footW = 18;
            const unit = footW / 36;
            const combatFit = Math.max(0.25, Math.min(unit, (footW * 1.3) / mw, (footW * 1.3) / mh));
            const pad = 2;
            const c = document.createElement('canvas');
            c.width = Math.ceil(mw * combatFit) + pad * 2;
            c.height = Math.ceil(mh * combatFit) + pad * 2;
            const ctx = c.getContext('2d');
            ctx.imageSmoothingEnabled = false;
            loader.renderShip(ctx, model, pad, pad, combatFit, null, 0, { allowColorMountSprites: true });
            const d = ctx.getImageData(0, 0, c.width, c.height).data;
            let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
            for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
                if (d[(y * c.width + x) * 4 + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
            }
            if (x1 < 0) return '';
            const srcW = x1 - x0 + 1, srcH = y1 - y0 + 1;
            const zoom = Math.max(1, Math.floor(Math.min(box / srcW, box / srcH)));
            const o = document.createElement('canvas');
            o.width = srcW * zoom;
            o.height = srcH * zoom;
            const octx = o.getContext('2d');
            octx.imageSmoothingEnabled = false;
            octx.drawImage(c, x0, y0, srcW, srcH, 0, 0, o.width, o.height);
            return (cache[key] = o.toDataURL());
        } catch (e) {
            return '';
        }
    },

    renderCraftTab(profile) {
        const keys = Object.keys(profile.blueprints || {})
            .filter((k) => (profile.blueprints[k] || 0) > 0 && profileManager.parseBlueprintKey(k));
        if (!keys.length) {
            return `<div class="hs-section hs-panel">${this.panelTitle('hsCraft', 'CRAFT')}` +
                `<div class="hs-tab-fill"><div class="hs-empty-state">` +
                `<span class="hs-empty-icon">${this.iconHtml('hsBlueprint@d', 64, 'hs-pixel')}</span>` +
                `<strong class="hs-empty-title">NO BLUEPRINTS YET</strong>` +
                `<p class="hs-empty-text">Blueprints let you build ship parts in the forge.</p>` +
                `<ul class="hs-empty-steps">` +
                `<li><b>1</b><span>Fly missions and defeat enemies - they can drop part blueprints.</span></li>` +
                `<li><b>2</b><span>Teleport cargo to the station to keep them.</span></li>` +
                `<li><b>3</b><span>Come back here and craft the part.</span></li>` +
                `</ul></div></div></div>`;
        }
        const rows = keys.map((key) => this.renderBlueprintRow(key, profile));
        return `<div class="hs-section hs-panel">${this.panelTitle('hsCraft', 'CRAFT FROM BLUEPRINT')}` +
            `<div class="hs-tab-fill">${rows.join('')}</div></div>`;
    },

    /** Module icon HTML; weapons use the shared tilted, per-weapon tinted look. */
    moduleIconHtml(kind, id, size, className, tipLabel, tint) {
        // Default tooltip: name plus what the part does.
        if (tipLabel === undefined && id) tipLabel = this.hangarModuleTip(kind, id);
        if (kind === 'weapon' && id && typeof iconRenderer !== 'undefined' && iconRenderer.weaponImgHtml) {
            return iconRenderer.weaponImgHtml(id, size, className, tipLabel === false ? false : tipLabel);
        }
        return this.iconHtml(this.hangarModuleIconKey(kind, id), size, className, tipLabel, tint);
    },

    hangarModuleIconKey(kind, id) {
        if (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.resolveModuleIcon) {
            const key = shipLoadoutManager.resolveModuleIcon({ kind: kind, id: id });
            if (key) return key;
        }
        if (kind === 'weapon') {
            const wid = String(id || 'laser');
            return 'shot' + wid.charAt(0).toUpperCase() + wid.slice(1);
        }
        if (kind === 'energy') return 'statEnergy';
        return 'ability_' + String(id || '');
    },

    /**
     * Tooltip text for a module: NAME, then what it does (config description
     * + effect line), for weapons their DMG / SPD / rate. One item per line.
     */
    hangarModuleTip(kind, id) {
        const key = String(id || '');
        const lines = [this.hangarModuleLabel(key)];
        if (kind === 'weapon') {
            const w = typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeapon
                ? weaponConfigManager.getWeapon(key) : null;
            const profile = typeof profileManager !== 'undefined' && profileManager.getActiveProfile
                ? profileManager.getActiveProfile() : null;
            const faction = profile && profile.faction;
            if (faction && typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getFactionWeaponMul) {
                const mul = weaponConfigManager.getFactionWeaponMul(faction, key.replace(/#\d+$/, ''));
                if (mul > 1) lines.push('FACTION_MATCH:✓ DEINE FRAKTION · +' + Math.round((mul - 1) * 100) + '% SCHADEN');
            }
            if (w) {
                if (w.description) lines.push(String(w.description));
                const rate = w.cooldown ? (1000 / w.cooldown).toFixed(1) + '/S' : null;
                lines.push(['DMG ' + w.damage, 'SPD ' + w.speed, rate].filter(Boolean).join(' · '));
                if (w.ammoMax > 0) lines.push('AMMO ' + w.ammoMax); else if (w.energyCost != null) lines.push('ENERGY ' + w.energyCost);
            }
        } else {
            const cfg = typeof abilityConfigManager !== 'undefined' && abilityConfigManager.configs
                ? abilityConfigManager.configs[key] : null;
            if (cfg) {
                if (cfg.description) lines.push(String(cfg.description));
                // Concrete numbers for this specific ship, not the ability's flat %: a damage bonus
                // ability reads differently on a fast ship than a slow one, so compute the actual
                // delta from this ship's own base speed (ability-stats.js's ABILITY_STAT_EFFECTS).
                const eff = typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.getAbilityStatEffect
                    ? shipLoadoutManager.getAbilityStatEffect(key) : null;
                const baseCfg = (eff && typeof shipConfigManager !== 'undefined')
                    ? shipConfigManager.getConfig(this.hangarShipId) : null;
                let statLine = null;
                if (eff && eff.speedMul) {
                    statLine = window.vfStats.thrustDelta(eff.speedMul, baseCfg && baseCfg.speed) + ' THRUST';
                } else if (eff && eff.damageMul && baseCfg) {
                    const base = Number(baseCfg.damage) || 0;
                    const delta = Math.round(base * eff.damageMul - base);
                    statLine = (delta >= 0 ? '+' : '') + delta + ' DAMAGE';
                }
                if (eff && eff.armor) {
                    statLine = (statLine ? statLine + ' · ' : '') + (eff.armor >= 0 ? '+' : '') + eff.armor + ' ARMOR';
                }
                // Defense and energy items don't go through ABILITY_STAT_EFFECTS at all — their
                // numbers come from computeDefenseStats/computeEnergyStats (resolve-module-icon.js),
                // the same functions applyLayoutToModel uses, run here for just this one item so
                // its own contribution shows instead of nothing.
                if (!statLine && kind === 'defense' && typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.computeDefenseStats) {
                    const d = shipLoadoutManager.computeDefenseStats([key]);
                    const parts = [];
                    if (d.shieldMax) parts.push('SHIELD +' + d.shieldMax);
                    // Always surface REGEN for shield modules — they self-recharge.
                    if (d.shieldMax || d.shieldRegen) {
                        const r = Math.round((Number(d.shieldRegen) || 0) * 10) / 10;
                        parts.push('REGEN +' + r + '/s');
                    }
                    if (d.damageReduction) parts.push('DMG REDUCTION +' + d.damageReduction);
                    if (d.reflectChance) parts.push('REFLECT ' + d.reflectChance);
                    statLine = parts.join(' · ') || null;
                }
                if (!statLine && kind === 'energy' && typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.computeEnergyStats) {
                    const e = shipLoadoutManager.computeEnergyStats({ energy: [key] });
                    if (e.hasCore) statLine = 'MAX ENERGY ' + e.maxEnergy + ' · REGEN ' + e.regen;
                }
                if (statLine) lines.push(statLine);
                else if (cfg.uiDescription && cfg.uiDescription !== cfg.description) lines.push(String(cfg.uiDescription));
                const type = cfg.type ? String(cfg.type).toUpperCase() : '';
                if (type) lines.push(type + (cfg.tier ? ' · TIER ' + cfg.tier : ''));
            }
        }
        return lines.join('\n');
    },

    hangarModuleLabel(id) {
        const key = String(id || '');
        // Configured display name (read without creating entries), else the id.
        const cfg = (typeof abilityConfigManager !== 'undefined' && abilityConfigManager.configs
                && abilityConfigManager.configs[key])
            || (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.configs
                && weaponConfigManager.configs[key]);
        if (cfg && cfg.name && String(cfg.name).toUpperCase() !== key.toUpperCase()) {
            return String(cfg.name).toUpperCase();
        }
        return String(key || 'EMPTY').replace(/_/g, ' ').toUpperCase();
    },

    /**
     * A second, independent dropdown per slot for choosing the module's
     * visual skin — deliberately separate from the weapon/module select
     * above, so re-skinning a component never changes its stats.
     */
    renderHangarSlotSkinDropdown(slot, kind, current) {
        if (typeof shipLoadoutManager === 'undefined' || !shipLoadoutManager.getAvailableSkins) return '';
        const skins = shipLoadoutManager.getAvailableSkins(kind);
        if (!skins || skins.length <= 1) return '';
        const activeSkin = current && shipLoadoutManager.getModuleSkin
            ? shipLoadoutManager.getModuleSkin(this.hangarShipId, kind, current, slot.face)
            : (shipLoadoutManager.getSlotSkin
                ? shipLoadoutManager.getSlotSkin(this.hangarShipId, kind, slot.index)
                : 'default');
        return `<div class="hs-hangar-slot-skin-wrap">` +
            `<span class="hs-hangar-slot-skin-label">SKIN</span>` +
            `<div class="hs-hangar-slot-skin-options">` +
            skins.map((s) => `<button type="button" class="hs-hangar-slot-skin-option${s.id === activeSkin ? ' is-active' : ''}" data-hangar-slot-skin-set="${kind}" data-slot-index="${slot.index}" data-mod-face="${slot.face || ''}" data-skin-id="${s.id}">${s.label}</button>`).join('') +
            `</div>` +
            `</div>`;
    },

    renderHangarSlotDropdown(slot, inventory, equippedByKind) {
        const kind = slot.kind;
        const poolKey = kind === 'weapon' ? 'weapons'
            : (kind === 'defense' ? 'defenses'
                : (kind === 'energy' ? 'energy' : 'abilities'));
        const pool = (inventory && inventory[poolKey]) ? inventory[poolKey].slice() : [];
        const equipped = equippedByKind[kind] || {};
        const current = slot.id || '';
        const installBlocked = (id) => {
            if (!id || id === current) return null;
            if (typeof shipLoadoutManager === 'undefined' || !shipLoadoutManager.canInstallModule) return null;
            const fit = shipLoadoutManager.partFitsSlot
                ? shipLoadoutManager.partFitsSlot(this.hangarShipId, kind, id, slot.index) : { ok: true };
            if (!fit.ok) return 'TOO_BIG';
            const check = shipLoadoutManager.canInstallModule(this.hangarShipId, kind, id);
            if (check.ok || check.removing || check.reason === 'FULL'
                || check.reason === 'TOO_BIG') return null;
            return check.reason || 'BLOCKED';
        };
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        const partSize = (id) => (slm && slm.partSizeLabel ? slm.partSizeLabel(kind, id) : 'S');
        const slotSize = slm && (slm.getSlotEffectiveSizeLevel || slm.getSlotSizeLevel)
            ? slm.slotSizeLabel((slm.getSlotEffectiveSizeLevel || slm.getSlotSizeLevel).call(slm, this.hangarShipId, kind, slot.index)) : 'S';
        const options = [`<option value="">EMPTY</option>`].concat(pool.map((id) => {
            const usedElsewhere = !!(equipped[id] && id !== current);
            const blocked = installBlocked(id);
            const label = `[${partSize(id)}] ` + this.hangarModuleLabel(id)
                + (blocked === 'NEED_CHARGE_SHOT' ? ' · NEED CHARGE SHOT'
                    : (blocked === 'NEED_CHARGE_DRIVE' ? ' · NEED CHARGE DRIVE'
                        : (blocked === 'TOO_BIG' ? ' · NEEDS ' + partSize(id) + ' SLOT'
                            : (usedElsewhere ? ' · EQUIPPED' : ''))));
            return `<option value="${id}" ${id === current ? 'selected' : ''}${blocked ? ' disabled' : ''}>${label}</option>`;
        }));
        const iconKey = current
            ? this.hangarModuleIconKey(kind, current)
            : (kind === 'weapon' ? 'statWeapon'
                : (kind === 'defense' ? 'statArmor'
                    : (kind === 'energy' ? 'statEnergy' : 'statAbilities')));
        const mark = current ? '●' : '+';
        const name = current ? this.hangarModuleLabel(current) : 'EMPTY';
        const open = (this._hangarOpenSlot
            && this._hangarOpenSlot.kind === kind
            && Number(this._hangarOpenSlot.index) === Number(slot.index)) ? ' is-open' : '';
        const pinX = Math.round((slot.nx != null ? slot.nx : 0.5) * 1000) / 1000;
        const pinY = Math.round((slot.ny != null ? slot.ny : 0.5) * 1000) / 1000;
        const railI = slot.railIndex != null ? slot.railIndex : 0;
        const railN = Math.max(1, slot.railCount != null ? slot.railCount : 1);
        const side = slot.side === 'left' ? 'left' : 'right';
        const factionAccent = this.hangarFactionAccent();
        // Wing weapon slots are a mirrored pair: a second, display-only marker
        // sits on the right wing (same slot, same weapon).
        const mirror = slot.mirrorNx != null;
        const mirrorVars = mirror ? `--pin-mx:${Math.round(slot.mirrorNx * 1000) / 1000};--pin-my:${Math.round(slot.mirrorNy * 1000) / 1000};` : '';
        return `<div class="hs-hangar-slot${slot.empty ? ' is-empty' : ''}${open}${mirror ? ' is-wing-pair' : ''}" data-slot-kind="${kind}" data-slot-size="${slotSize}" data-slot-index="${slot.index}" data-slot-side="${side}" data-slot-mount="${slot.mount || ''}" style="--pin-x:${pinX};--pin-y:${pinY};${mirrorVars}--rail-i:${railI};--rail-n:${railN};">` +
            `<button type="button" class="hs-hangar-slot-pin" data-hangar-slot-toggle="${kind}" data-slot-index="${slot.index}" data-mod-id="${current}" data-mod-face="${slot.face || ''}" title="${slot.label} · SLOT SIZE ${slotSize}">` +
            `<span class="hs-hangar-slot-dot"></span>` +
            `</button>` +
            (mirror ? `<span class="hs-hangar-slot-pin is-mirror" aria-hidden="true"><span class="hs-hangar-slot-dot"></span></span>` : '') +
            `<div class="hs-hangar-slot-card">` +
            `<button type="button" class="hs-hangar-slot-btn" data-nav-item data-hangar-slot-toggle="${kind}" data-slot-index="${slot.index}">` +
            `<span class="hs-btn-icon">${current && kind === 'weapon'
                ? this.moduleIconHtml(kind, current, 20, 'hs-pixel hs-pixel-20')
                : this.iconHtml(iconKey, 20, 'hs-pixel hs-pixel-20', null, factionAccent)}</span>` +
            `<span class="hs-hangar-slot-meta">` +
            `<span class="hs-hangar-slot-kind">${this.slotGlyphHtml(kind)}${slot.label} <span class="hs-slot-size" title="Slot size">${slotSize}</span></span>` +
            `<span class="hs-hangar-slot-name" title="${name}"><span class="hs-hangar-slot-mark">${mark}</span> ${name}</span>` +
            `</span>` +
            `<span class="hs-hangar-slot-caret">▾</span>` +
            `</button>` +
            `<div class="hs-hangar-slot-menu" role="listbox">` +
            (this.renderSlotUpgradeRow ? this.renderSlotUpgradeRow(kind, slot.index) : '') +
            `<label class="hs-hangar-slot-select-wrap">` +
            `<select class="hs-hangar-slot-select" data-hangar-slot-select="${kind}" data-slot-index="${slot.index}" aria-label="${slot.label}">` +
            options.join('') +
            `</select>` +
            `</label>` +
            this.renderHangarSlotSkinDropdown(slot, kind, current) +
            `<div class="hs-hangar-slot-options">` +
            `<button type="button" class="hs-hangar-slot-option${current ? '' : ' is-active'}" data-hangar-slot-set="${kind}" data-slot-index="${slot.index}" data-mod-id="">` +
            `<span class="hs-hangar-slot-mark">○</span><span>EMPTY</span></button>` +
            pool.map((id) => {
                const on = id === current;
                const usedElsewhere = !!(equipped[id] && !on);
                const blocked = installBlocked(id);
                const disabled = blocked ? ' disabled' : '';
                const blockedCls = blocked ? ' is-blocked' : '';
                return `<button type="button" class="hs-hangar-slot-option${on ? ' is-active' : ''}${usedElsewhere ? ' is-used' : ''}${blockedCls}" data-hangar-slot-set="${kind}" data-slot-index="${slot.index}" data-mod-id="${id}"${disabled}>` +
                    `<span class="hs-btn-icon">${this.moduleIconHtml(kind, id, 18, 'hs-pixel hs-pixel-18', null, factionAccent)}</span>` +
                    `<span class="hs-slot-size" title="Part size">${partSize(id)}</span>` +
                    `<span>${this.hangarModuleLabel(id)}${blocked === 'NEED_CHARGE_SHOT' ? ' · NEED CS' : (blocked === 'NEED_CHARGE_DRIVE' ? ' · NEED CD' : (blocked === 'TOO_BIG' ? ' · NEEDS ' + partSize(id) : ''))}</span>` +
                    `<span class="hs-hangar-slot-mark">${on ? '●' : (blocked ? '✕' : (usedElsewhere ? '◇' : '○'))}</span>` +
                    `</button>`;
            }).join('') +
            `</div></div></div></div>`;
    },
});
