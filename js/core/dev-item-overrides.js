"use strict";

// Dev item overrides for data that has no persistence of its own (resources, station upgrade nodes).
// Weapons / abilities / ships persist through their own config managers; the Dev Library edits those directly.
// Stored in localStorage (vf_dev_item_overrides_v1) and re-applied on every boot.
const VFDevItems = {
    key: 'vf_dev_item_overrides_v1',
    factory: { resources: {}, upgrades: {} },
    load() {
        let d = null;
        try { d = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch (e) { d = null; }
        if (!d || typeof d !== 'object') d = {};
        if (!d.resources) d.resources = {};
        if (!d.upgrades) d.upgrades = {};
        return d;
    },
    save(d) { try { localStorage.setItem(this.key, JSON.stringify(d)); } catch (e) { /* quota */ } },
    resourceView(id) {
        const e = economyConfig;
        return {
            id: id, label: e.resourceLabels[id], color: e.resourceColors[id],
            tradeValue: e.resourceTradeValue[id], iconKey: e.resourceIconKeys[id]
        };
    },
    upgradeView(id) {
        const n = economyConfig.stationUpgradeNodes[id];
        if (!n) return null;
        const out = {};
        Object.keys(n).forEach((k) => { if (typeof n[k] !== 'function') out[k] = n[k]; });
        return out;
    },
    applyResource(id, v) {
        const e = economyConfig;
        if (v.label != null) e.resourceLabels[id] = String(v.label);
        if (v.color != null) e.resourceColors[id] = String(v.color);
        if (v.tradeValue != null) e.resourceTradeValue[id] = Math.max(0, Number(v.tradeValue) || 0);
        if (v.iconKey != null) e.resourceIconKeys[id] = String(v.iconKey);
    },
    applyUpgrade(id, v) {
        const n = economyConfig.stationUpgradeNodes[id];
        if (!n) return;
        Object.keys(v).forEach((k) => { if (k !== 'id' && typeof n[k] !== 'function') n[k] = v[k]; });
    },
    init() {
        if (typeof economyConfig === 'undefined') return;
        economyConfig.resourceIds.forEach((id) => { this.factory.resources[id] = JSON.parse(JSON.stringify(this.resourceView(id))); });
        Object.keys(economyConfig.stationUpgradeNodes).forEach((id) => { this.factory.upgrades[id] = JSON.parse(JSON.stringify(this.upgradeView(id))); });
        const d = this.load();
        Object.keys(d.resources).forEach((id) => { if (this.factory.resources[id]) this.applyResource(id, d.resources[id]); });
        Object.keys(d.upgrades).forEach((id) => { if (this.factory.upgrades[id]) this.applyUpgrade(id, d.upgrades[id]); });
    },
    set(kind, id, view) {
        const d = this.load();
        d[kind][id] = view;
        this.save(d);
        if (kind === 'resources') this.applyResource(id, view); else this.applyUpgrade(id, view);
    },
    reset(kind, id) {
        const d = this.load();
        delete d[kind][id];
        this.save(d);
        const f = this.factory[kind][id];
        if (f) { if (kind === 'resources') this.applyResource(id, f); else this.applyUpgrade(id, JSON.parse(JSON.stringify(f))); }
    }
};
window.VFDevItems = VFDevItems;
VFDevItems.init();
