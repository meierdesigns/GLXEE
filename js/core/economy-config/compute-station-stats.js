"use strict";

// EconomyConfig methods, split from economy-config.js.
extendClass(EconomyConfig, {
    computeStationStats(levels) {
        const lv = levels || {};
        const stats = Object.assign({}, this.stationBaseStats, {
            impulseDrive: 0,
            warpDrive: 0,
            exploreBudget: 1,
            repGainMul: 1,
            tradeBonus: 0,
            contractRepBonus: 0,
            contractPayMul: 1
        });
        this.stationUpgradeOrder.forEach((id) => {
            const node = this.stationUpgradeNodes[id];
            if (!node || typeof node.effect !== 'function') return;
            const n = Math.max(0, Math.min(node.maxLevel, Math.round(Number(lv[id]) || 0)));
            if (n <= 0) return;
            const bonus = node.effect(n) || {};
            Object.keys(bonus).forEach((k) => {
                // Multipliers replace (take max), additive stats sum.
                if (k === 'repGainMul' || k === 'contractPayMul') {
                    stats[k] = Math.max(stats[k] || 1, bonus[k] || 1);
                } else {
                    stats[k] = (stats[k] || 0) + (bonus[k] || 0);
                }
            });
        });
        stats.resourceCap = Math.max(1, Math.round(stats.resourceCap));
        stats.cargoCap = Math.max(1, Math.round(stats.cargoCap));
        stats.shipSlots = Math.max(1, Math.round(stats.shipSlots));
        stats.storageSlots = Math.max(8, Math.round(stats.storageSlots || 12));
        stats.craftDiscount = Math.max(0, Math.min(0.7, Number(stats.craftDiscount) || 0));
        stats.dropBonus = Math.max(0, Math.min(0.25, Number(stats.dropBonus) || 0));
        stats.impulseDrive = Math.max(0, Math.round(stats.impulseDrive || 0));
        stats.warpDrive = Math.max(0, Math.round(stats.warpDrive || 0));
        stats.exploreBudget = Math.max(1, Math.round(this.getExploreBudget(lv)));
        stats.repGainMul = Math.max(1, Number(stats.repGainMul) || 1);
        stats.tradeBonus = Math.max(0, Math.min(0.35, Number(stats.tradeBonus) || 0));
        stats.contractRepBonus = Math.max(0, Math.round(stats.contractRepBonus || 0));
        stats.contractPayMul = Math.max(1, Number(stats.contractPayMul) || 1);
        return stats;
    },

    getResourceLabel(id) {
        return this.resourceLabels[id] || String(id || '').toUpperCase();
    },

    getResourceColor(id) {
        const key = String(id || '').toLowerCase();
        return this.resourceColors[key] || '#b8b0a0';
    },

    /** Push resource + vital bar colours onto :root for HUD CSS. */
    applyResourceCssVars(root) {
        const el = root || (typeof document !== 'undefined' && document.documentElement);
        if (!el || !el.style || !el.style.setProperty) return;
        const ids = this.resourceIds || ['scrap', 'ore', 'crystal', 'voltex'];
        ids.forEach((id) => {
            el.style.setProperty('--res-' + id, this.getResourceColor(id));
        });
        // Hull ← scrap, Energy ← voltex, Shield ← crystal
        el.style.setProperty('--vital-hull', this.getResourceColor('scrap'));
        el.style.setProperty('--vital-energy', this.getResourceColor('voltex'));
        el.style.setProperty('--vital-shield', this.getResourceColor('crystal'));
    },

    getResourceIconKey(id) {
        const key = String(id || '').toLowerCase();
        return this.resourceIconKeys[key] || 'resScrap';
    },

    resourceIdFromIconKey(iconKey) {
        const k = String(iconKey || '');
        const entry = Object.keys(this.resourceIconKeys || {}).find((id) => this.resourceIconKeys[id] === k);
        return entry || null;
    },

    getVictoryLootGraceMs() {
        const n = Number(this.victoryLootGraceMs);
        return Math.max(3000, isFinite(n) ? n : 10000);
    },

    getResourceTradeValue(id) {
        const key = String(id || '').toLowerCase();
        const v = this.resourceTradeValue[key];
        return v != null ? v : 1;
    },

    isResourceTradeable(id) {
        const key = String(id || '').toLowerCase();
        return key && this.resourceIds.indexOf(key) !== -1;
    },

    /** Credits cost to buy `amount` units of a material resource. */
    getResourceBuyCost(id, amount) {
        const key = String(id || '').toLowerCase();
        const n = Math.max(0, Math.round(Number(amount) || 0));
        if (!this.isResourceTradeable(key) || n <= 0) return null;
        // Whole-credit unit price, so ×10 always costs exactly ten times ×1.
        const unit = Math.max(1, Math.ceil(this.getResourceTradeValue(key) * this.resourceBuyMult));
        return { credits: unit * n };
    },

    /** Credits payout for selling `amount` units of a material resource. */
    getResourceSellPayout(id, amount) {
        const key = String(id || '').toLowerCase();
        const n = Math.max(0, Math.round(Number(amount) || 0));
        if (!this.isResourceTradeable(key) || n <= 0) return null;
        const unit = Math.max(1, Math.floor(this.getResourceTradeValue(key) * this.resourceSellMult));
        return { credits: unit * n };
    },

    /**
     * Convert a material cost map into an uncapped CREDITS price.
     */
    materialCostToCredits(costMap) {
        let total = 0;
        Object.keys(costMap || {}).forEach((id) => {
            const n = Math.max(0, Math.round(Number(costMap[id]) || 0));
            if (n <= 0) return;
            if (id === 'credits') {
                total += n;
                return;
            }
            total += n * this.getResourceTradeValue(id);
        });
        return Math.max(1, Math.ceil(total));
    },

    /**
     * Material breakdown for a ship (used by craft). Scrap is a real resource here.
     */
    getShopMaterialCost(shipConfig) {
        const cost = Math.max(0, Math.round(Number((shipConfig && shipConfig.cost) || 0)));
        if (cost <= 0) {
            return { scrap: 120 };
        }
        if (cost <= 50) {
            return {
                scrap: Math.ceil(cost * 4),
                ore: Math.ceil(cost * 2)
            };
        }
        if (cost <= 75) {
            return {
                scrap: Math.ceil(cost * 3.2),
                ore: Math.ceil(cost * 2.5),
                crystal: Math.ceil(cost * 1.2)
            };
        }
        return {
            scrap: Math.ceil(cost * 2.8),
            ore: Math.ceil(cost * 2.2),
            crystal: Math.ceil(cost * 1.6),
            voltex: Math.max(40, Math.ceil(cost * 0.6))
        };
    },

    /**
     * Shop buy price in CREDITS (money). Materials stay for craft/upgrades.
     */
    getShopCost(shipConfig) {
        return { credits: this.materialCostToCredits(this.getShopMaterialCost(shipConfig)) };
    },

    /** Craft costs materials (scrap/ore/…), more than shop credit value implies. */
    getCraftCost(shipConfig) {
        const shop = this.getShopMaterialCost(shipConfig);
        const craft = {};
        Object.keys(shop).forEach((id) => {
            craft[id] = Math.ceil(shop[id] * 1.5);
        });
        if (!craft.scrap) craft.scrap = 80;
        return craft;
    },

    /**
     * Part shop price in CREDITS.
     * kind: 'weapon' | 'defense' | 'ability' | 'energy'
     */
    getPartMaterialCost(kind, item) {
        if (kind === 'weapon') {
            let power = 1;
            if (typeof balanceConfigManager !== 'undefined' && balanceConfigManager.computeWeaponPower) {
                power = balanceConfigManager.computeWeaponPower(item, item && item.id);
            } else {
                const dmg = Math.max(1, Number((item && item.damage) || 10));
                const count = Math.max(1, Math.round(Number((item && item.bulletCount) || 1)));
                const cd = Math.max(50, Number((item && item.cooldown) || 300));
                power = (dmg * count * (1000 / cd)) / 40;
            }
            if (item && (item.slotSize >= 3 || item.slotMode === 'expand')) power += 0.12;
            if (typeof balanceConfigManager !== 'undefined' && balanceConfigManager.shopBucketForPower) {
                return balanceConfigManager.shopBucketForPower(power).cost;
            }
            if (power <= 0.85) return { scrap: 70, ore: 28 };
            if (power <= 1) return { scrap: 110, ore: 42, crystal: 12 };
            if (power <= 1.15) return { scrap: 160, ore: 60, crystal: 28 };
            if (power <= 1.35) return { scrap: 210, ore: 85, crystal: 40, voltex: 12 };
            return { scrap: 260, ore: 100, crystal: 55, voltex: 22 };
        }
        const tier = Math.max(0, Math.round(Number((item && item.tier) || 1)));
        if (kind === 'energy') {
            if (tier <= 1) return { scrap: 95, ore: 40, crystal: 15 };
            if (tier <= 2) return { scrap: 150, ore: 60, crystal: 35 };
            return { scrap: 210, ore: 85, crystal: 50, voltex: 25 };
        }
        if (kind === 'ability') {
            if (tier <= 1) return { scrap: 110, ore: 45 };
            if (tier <= 2) return { scrap: 170, ore: 70, crystal: 40 };
            return { scrap: 240, ore: 95, crystal: 55, voltex: 30 };
        }
        if (tier <= 1) return { scrap: 100, ore: 40 };
        if (tier <= 2) return { scrap: 160, ore: 65, crystal: 35 };
        return { scrap: 220, ore: 85, crystal: 50, voltex: 25 };
    },

    getPartCost(kind, item) {
        return { credits: this.materialCostToCredits(this.getPartMaterialCost(kind, item)) };
    },

    /** Part blueprint listing — CREDITS, cheaper than the finished part. */
    getBlueprintCost(kind, item) {
        const mat = this.getPartMaterialCost(kind, item);
        const bpMat = {};
        Object.keys(mat).forEach((id) => {
            bpMat[id] = Math.ceil(mat[id] * 0.45);
        });
        return { credits: this.materialCostToCredits(bpMat) };
    },

    /** Resources to build a part from its blueprint. */
    getBlueprintCraftCost(kind, item) {
        const mat = this.getPartMaterialCost(kind, item);
        const out = {};
        Object.keys(mat).forEach((id) => {
            out[id] = Math.max(1, Math.ceil(mat[id] * 0.6));
        });
        return out;
    },

    getBlueprintDropChance(info) {
        if (!info) return this.blueprintDropChance.default;
        if (info.isBoss && this.blueprintDropChance.boss != null) return this.blueprintDropChance.boss;
        if (info.champion) return this.blueprintDropChance.champion;
        const cls = String(info.enemyClass || '').toLowerCase();
        if (this.blueprintDropChance[cls] != null) return this.blueprintDropChance[cls];
        return this.blueprintDropChance.default;
    },

    getPartDropChance(info) {
        const table = this.partDropChance || {};
        if (!info) return table.default != null ? table.default : 0.012;
        if (info.isBoss && table.boss != null) return table.boss;
        if (info.champion) return table.champion != null ? table.champion : 0.08;
        const cls = String(info.enemyClass || '').toLowerCase();
        if (table[cls] != null) return table[cls];
        return table.default != null ? table.default : 0.012;
    },

    rollAmount(min, max) {
        const a = Math.max(0, Math.round(Number(min) || 0));
        const b = Math.max(a, Math.round(Number(max) || a));
        return a + Math.floor(Math.random() * (b - a + 1));
    },

    rollPlanetResources(resourceTable) {
        const table = Array.isArray(resourceTable) ? resourceTable : [];
        const granted = {};
        table.forEach((entry) => {
            const id = String((entry && entry.id) || '').toLowerCase();
            if (!id || this.resourceIds.indexOf(id) === -1) return;
            const amount = this.rollAmount(entry.min, entry.max);
            if (amount > 0) {
                granted[id] = (granted[id] || 0) + amount;
            }
        });
        return granted;
    },

    getPlanetResourceTable(planetId) {
        const pid = String(planetId || '').toLowerCase();
        if (typeof planetConfigManager !== 'undefined') {
            const cfg = planetConfigManager.getConfig(pid);
            if (cfg && Array.isArray(cfg.resources) && cfg.resources.length) {
                return cfg.resources;
            }
        }
        return this.defaultPlanetResources[pid] || this.defaultPlanetResources.mars || [
            { id: 'scrap', weight: 4, min: 1, max: 3 },
            { id: 'ore', weight: 2, min: 1, max: 2 }
        ];
    },

    getEnemyDropScale(info) {
        if (!info) return this.enemyDropScale.default;
        if (info.isBoss && this.enemyDropScale.boss != null) return this.enemyDropScale.boss;
        if (info.champion) return this.enemyDropScale.champion;
        const cls = String(info.enemyClass || '').toLowerCase();
        if (this.enemyDropScale[cls] != null) return this.enemyDropScale[cls];
        return this.enemyDropScale.default;
    },

    /** Effective roll chances after station dropBonus (for dev HUD / viewer). */
    previewKillDropRates(info, dropBonus) {
        const bonus = Math.max(0, Number(dropBonus) || 0);
        return {
            blueprint: Math.min(0.3, this.getBlueprintDropChance(info) * (1 + bonus)),
            part: Math.min(0.1, this.getPartDropChance(info) * (1 + bonus)),
            resourceScale: this.getEnemyDropScale(info)
        };
    },

    formatDropPct(rate) {
        const n = Math.max(0, Math.min(1, Number(rate) || 0));
        return (Math.round(n * 1000) / 10).toFixed(1) + '%';
    },
});
