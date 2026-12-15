"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    renderShopPartRows(profile) {
        const wallet = profile.resources || {};
        let entries = this.catalogPartListings().map((entry) => {
            const cost = (typeof economyConfig !== 'undefined')
                ? economyConfig.getPartCost(entry.kind, entry.item)
                : { scrap: 100 };
            const count = (typeof profileManager !== 'undefined')
                ? profileManager.getPartCount(entry.kind, entry.id, profile)
                : 0;
            let tier = Math.max(1, Math.round(Number((entry.item && entry.item.tier) || 1)));
            if (entry.kind === 'weapon') {
                if (typeof balanceConfigManager !== 'undefined' && balanceConfigManager.shopBucketForPower) {
                    const power = balanceConfigManager.computeWeaponPower(entry.item, entry.id);
                    tier = balanceConfigManager.shopBucketForPower(power).tier;
                } else {
                    tier = Math.max(1, Math.round(Number((entry.item && entry.item.damage) || 10) / 12));
                }
            }
            return {
                kind: entry.kind,
                id: entry.id,
                name: entry.name,
                tier: tier,
                cost: cost,
                costTotal: this.costTotal(cost),
                count: count,
                faction: entry.faction != null ? entry.faction : String((entry.item && entry.item.faction) || '')
            };
        });
        if (this.shopFilter && this.shopFilter !== 'all') {
            entries = entries.filter((e) => e.kind === this.shopFilter);
        }
        entries = this.sortShopEntries(entries);
        if (!entries.length) {
            return this.emptyHtml('hsShop', 'NO PARTS MATCH FILTER');
        }
        return entries.map((e) => {
            const stock = e.count > 0 ? ` ×${e.count}` : '';
            const afford = this.canAffordCost(wallet, e.cost, profile);
            const tag = e.kind === 'weapon' ? 'WEAPON'
                : (e.kind === 'ability' ? 'ABILITY'
                    : (e.kind === 'energy' ? 'ENERGY' : 'DEFENSE'));
            const icon = e.kind === 'weapon' ? 'statWeapon'
                : (e.kind === 'ability' ? 'statAbilities'
                    : (e.kind === 'energy' ? 'ability_energy_shield' : 'statArmor'));
            return `<div class="hs-line hs-shop-line">` +
                `<span class="hs-line-name">` +
                `<span class="hs-chip-icon">${this.iconHtml(icon, 32, 'hs-pixel')}</span>` +
                `<span class="hs-line-text">` +
                `<strong>${e.name}${stock}</strong>` +
                `<span class="hs-line-meta">${tag} · T${e.tier}` +
                ` · ${this.factionTagHtml(e.faction)}` +
                `</span>` +
                `</span></span>` +
                `${this.renderCostGrid(e.cost, wallet, profile)}` +
                `<button class="action-button hs-line-action" data-buy-part="${e.kind}:${e.id}" ${afford ? '' : 'disabled'}>BUY</button></div>`;
        }).join('');
    },

    renderShopPortalRows(profile) {
        const wallet = profile.resources || {};
        const discovered = {};
        ((typeof profileManager !== 'undefined' && profileManager.getDiscoveredFactions)
            ? profileManager.getDiscoveredFactions(profile)
            : ['terran']).forEach((fid) => {
            discovered[String(fid).toLowerCase()] = 1;
        });
        const ids = (typeof planetConfigManager !== 'undefined')
            ? planetConfigManager.getGalaxyIds()
            : ['milky_way', 'andromeda'];
        let entries = ids.map((gid) => {
            const g = (typeof planetConfigManager !== 'undefined')
                ? planetConfigManager.getGalaxy(gid)
                : { id: gid, name: String(gid).replace(/_/g, ' ').toUpperCase() };
            const faction = (typeof planetConfigManager !== 'undefined' && planetConfigManager.getGalaxyFaction)
                ? planetConfigManager.getGalaxyFaction(gid)
                : ((g && g.faction) || '');
            const factionId = String(faction || '').toLowerCase();
            if (factionId && !discovered[factionId]) return null;
            const cost = (typeof economyConfig !== 'undefined' && economyConfig.getPortalCost)
                ? economyConfig.getPortalCost(gid)
                : null;
            if (!cost) return null;
            const tier = (typeof economyConfig !== 'undefined' && economyConfig.getPortalTier)
                ? economyConfig.getPortalTier(gid)
                : 1;
            const installed = (typeof profileManager !== 'undefined')
                ? profileManager.ownsPortal(gid, profile)
                : false;
            const inInv = (typeof profileManager !== 'undefined' && profileManager.hasPortalInInventory)
                ? profileManager.hasPortalInInventory(gid, profile)
                : false;
            const meta = (typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionMeta)
                ? planetConfigManager.getFactionMeta(factionId)
                : { label: factionId.toUpperCase(), icon: 'galaxyDefault', lore: '' };
            return {
                id: gid,
                name: String((g && g.name) || gid).replace(/_/g, ' ').toUpperCase(),
                faction: factionId,
                factionLabel: meta.label || factionId.toUpperCase(),
                factionIcon: meta.icon || 'galaxyDefault',
                lore: meta.lore || '',
                tier: tier,
                cost: cost,
                costTotal: this.costTotal(cost),
                owned: installed || inInv,
                installed: installed,
                inInv: inInv
            };
        }).filter(Boolean);

        if (this.shopFilter && this.shopFilter !== 'all') {
            entries = entries.filter((e) => e.faction === this.shopFilter);
        }
        entries = this.sortShopEntries(entries);
        if (!entries.length) {
            return this.emptyHtml('hsTeleport', 'NO PORTALS — MEET NEW FACTIONS IN COMBAT TO UNLOCK');
        }
        return entries.map((e) => {
            const afford = this.canAffordCost(wallet, e.cost, profile);
            let action = '';
            if (e.installed) {
                action = '<span class="hs-muted hs-line-action">INSTALLED</span>';
            } else if (e.inInv) {
                action = '<span class="hs-muted hs-line-action">IN INVENTORY</span>';
            } else {
                action = `<button class="action-button hs-line-action" data-buy-portal="${e.id}" ${afford ? '' : 'disabled'}>BUY</button>`;
            }
            const galaxyIcon = e.id === 'andromeda' ? 'galaxyAndromeda'
                : (e.id === 'milky_way' ? 'galaxyMilkyWay' : 'galaxyDefault');
            return `<div class="hs-line hs-shop-line">` +
                `<span class="hs-line-name">` +
                `<span class="hs-chip-icon">${this.iconHtml(galaxyIcon, 32, 'hs-pixel')}</span>` +
                `<span class="hs-line-text">` +
                `<strong>PORTAL: ${e.name}</strong>` +
                `<span class="hs-line-meta">` +
                `<span class="hs-shop-ctrl-icon">${this.iconHtml(e.factionIcon, 20, 'hs-pixel hs-pixel-20')}</span>` +
                `${this.factionTagHtml(e.faction)} · PORTAL MODULE · WARP L${e.tier}</span>` +
                (e.lore ? `<span class="hs-line-lore">${e.lore}</span>` : '') +
                `<span class="hs-line-lore">Buy → inventory. Install in STATION → TRAVEL to unlock the route.</span>` +
                `</span></span>` +
                `${this.renderCostGrid(e.cost, wallet, profile)}${action}</div>`;
        }).join('');
    },

    renderShopResourceHeader() {
        return `<div class="hs-shop-line hs-shop-head hs-shop-res-line">` +
            `<span class="hs-line-name"><span class="hs-line-meta">RESOURCE</span></span>` +
            `<span class="hs-res-stock-col"><span class="hs-line-meta">STOCK</span></span>` +
            `<span class="hs-cost-grid">` +
            `<span class="hs-cost-cell hs-cost-head hs-res-credits" title="BUY PRICE">` +
            `<span class="hs-cost-label">BUY</span></span>` +
            `<span class="hs-cost-cell hs-cost-head hs-res-credits" title="SELL PAYOUT">` +
            `<span class="hs-cost-label">SELL</span></span>` +
            `</span>` +
            `<span class="hs-line-action"><span class="hs-line-meta">TRADE</span></span>` +
            `</div>`;
    },

    resolveResourceTradeQty(profile, resourceId, bag, mode, quantity) {
        const stockMap = bag === 'cargo'
            ? ((profile.cargo && profile.cargo.resources) || {})
            : (profile.resources || {});
        const stock = Math.max(0, Math.round(Number(stockMap[resourceId]) || 0));
        const selected = quantity || this.shopResourceQty;
        if (selected !== 'all') {
            return Math.max(1, Math.round(Number(selected) || 1));
        }
        if (mode === 'sell') {
            return Math.max(0, stock);
        }
        const credits = (typeof profileManager !== 'undefined' && profileManager.getCredits)
            ? profileManager.getCredits(profile)
            : Math.max(0, Math.round(Number((profile && profile.credits) || 0)));
        // Same per-resource limit as the silo and buyShopResource.
        const cap = bag === 'cargo'
            ? profileManager.getResourceBagCap(bag, profile)
            : profileManager.getResourceCap(profile, resourceId);
        const room = Math.max(0, cap - stock);
        if (room < 1 || typeof economyConfig === 'undefined') return 0;
        const unitCost = economyConfig.getResourceBuyCost(resourceId, 1);
        const creditsPer = unitCost ? Math.max(1, unitCost.credits || 1) : 1;
        const afford = Math.floor(credits / creditsPer);
        return Math.max(0, Math.min(room, afford));
    },

    renderShopResourceRows(profile) {
        const bag = this.shopFilter === 'cargo' ? 'cargo' : 'station';
        const qtyMode = this.shopResourceQty || 1;
        const bagMap = bag === 'cargo'
            ? ((profile.cargo && profile.cargo.resources) || {})
            : (profile.resources || {});
        const credits = (typeof profileManager !== 'undefined' && profileManager.getCredits)
            ? profileManager.getCredits(profile)
            : Math.max(0, Math.round(Number((profile && profile.credits) || 0)));
        const ids = (typeof economyConfig !== 'undefined')
            ? economyConfig.resourceIds
            : ['scrap', 'ore', 'crystal', 'voltex'];
        let entries = ids.map((id) => {
            const tradeable = (typeof economyConfig !== 'undefined')
                ? economyConfig.isResourceTradeable(id)
                : true;
            const stock = Math.max(0, Math.round(Number(bagMap[id]) || 0));
            let buyQty = tradeable ? this.resolveResourceTradeQty(profile, id, bag, 'buy') : 0;
            let sellQty = tradeable ? this.resolveResourceTradeQty(profile, id, bag, 'sell') : 0;
            if (qtyMode !== 'all') {
                buyQty = Math.max(1, buyQty);
                sellQty = Math.max(1, sellQty);
            }
            const buyCost = tradeable && buyQty > 0 && typeof economyConfig !== 'undefined'
                ? economyConfig.getResourceBuyCost(id, buyQty)
                : null;
            const sellPay = tradeable && sellQty > 0 && typeof economyConfig !== 'undefined'
                ? economyConfig.getResourceSellPayout(id, sellQty)
                : null;
            return {
                id: id,
                name: (typeof economyConfig !== 'undefined')
                    ? economyConfig.getResourceLabel(id)
                    : String(id).toUpperCase(),
                tradeable: tradeable,
                stock: stock,
                tier: stock,
                buyQty: buyQty,
                sellQty: sellQty,
                cost: buyCost || {},
                costTotal: buyCost ? this.costTotal(buyCost) : 0,
                buyCost: buyCost,
                sellPay: sellPay
            };
        });
        const qtyLabel = qtyMode === 'all' ? 'ALL' : ('×' + qtyMode);
        const coin = this.iconHtml(this.resourceIconKey('credits'), 20, 'hs-pixel hs-pixel-20');
        const stats = profileManager.getStationStats(profile);
        const baseCap = (economyConfig.stationBaseStats && economyConfig.stationBaseStats.resourceCap) || 80;
        const cards = entries.map((e) => {
            // Same store limits and silo art as the station's resource chambers.
            const cap = Math.max(1, (bag === 'cargo' ? stats.cargoCap : profileManager.getResourceCap(profile, e.id, stats)) || 80);
            const pct = Math.max(0, Math.min(100, Math.round(e.stock / cap * 100)));
            const color = (economyConfig.resourceColors && economyConfig.resourceColors[e.id]) || 'var(--color-primary)';
            const casing = typeof physicalItem !== 'undefined'
                ? physicalItem.wrapChamber(e.id, 48, 140, color, pct, Math.max(1, Math.min(100, Math.round(baseCap / cap * 100))))
                : '';
            const button = (mode, q) => {
                const buying = mode === 'buy';
                let qty = e.tradeable ? this.resolveResourceTradeQty(profile, e.id, bag, mode, q) : 0;
                // A purchase only fills the remaining room, so price exactly that.
                if (buying) qty = Math.min(qty, Math.max(0, cap - e.stock));
                // A blocked purchase (full store, no credits) still shows its price:
                // the requested amount, for ALL whatever would fill the store.
                const priceQty = !buying ? qty : (qty || (q === 'all' ? Math.max(0, cap - e.stock) : q));
                const value = !e.tradeable || (!buying && !qty) ? null : buying
                    ? (economyConfig.getResourceBuyCost(e.id, priceQty) || { credits: 0 }).credits
                    : (economyConfig.getResourceSellPayout(e.id, qty) || {}).credits;
                const short = buying && value > credits;
                const ok = buying ? e.tradeable && qty > 0 && !short : value != null && e.stock >= qty;
                return `<button class="action-button hs-line-action${buying ? '' : ' hs-sell-btn'}${short ? ' hs-cost-short' : ''}" ` +
                    `data-${mode}-res="${e.id}" data-qty="${q}" aria-label="${mode} ${q} ${e.name}" ${ok ? '' : 'disabled'}>` +
                    `<span class="vfs-res-price">${coin}<b>${value == null ? '—' : (buying ? '' : '+') + value}</b></span></button>`;
            };
            const row = (mode) => `<span class="vfs-res-trade is-${mode}"><em>${mode.toUpperCase()}</em>` +
                `${this._resourceQtyOptions.map((q) => button(mode, q)).join('')}</span>`;
            return `<div class="hs-shop-line hs-shop-res-line vfs-res-card vfs-res-${e.id}">` +
                `<span class="vfs-res-gauge">` +
                `<span class="vfs-res-head"><span class="vfs-res-ico" aria-hidden="true">${this.iconHtml(this.resourceIconKey(e.id), 20, 'hs-pixel hs-pixel-20', false)}</span>` +
                `<strong class="vfs-res-name">${e.name}</strong></span>` +
                `<span class="vfs-res-tank" role="meter" aria-label="${e.name} fill level" aria-valuemin="0" aria-valuemax="${cap}" aria-valuenow="${e.stock}">${casing}</span>` +
                `<span class="vfs-res-stock"><b>${e.stock}</b><small>/${cap}</small></span>` +
                `</span>` +
                `<span class="hs-line-actions">` +
                `<span class="vfs-res-trade is-head" aria-hidden="true"><em></em>` +
                `${this._resourceQtyOptions.map((q) => `<b>${q === 'all' ? 'ALL' : '×' + q}</b>`).join('')}</span>` +
                `${row('buy')}${row('sell')}</span></div>`;
        }).join('');
        return `<div class="vfs-res-grid">${cards}</div>`;
    },
});
