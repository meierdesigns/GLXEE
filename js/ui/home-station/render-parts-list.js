"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    /** Empty list placeholder: big pixel icon over a short message. */
    emptyHtml(iconKey, text) {
        return `<div class="hs-empty-slot hs-empty-state"><span class="hs-empty-ico">${this.iconHtml(iconKey, 64, 'hs-pixel', false)}</span>` +
            `<span class="hs-empty-txt">${text}</span></div>`;
    },

    /** Border/accent color per bucket, same mapping the hangar bay-inventory grid uses. */
    _storageBucketColor(bucket) {
        const g = (k, d) => (typeof iconRenderer !== 'undefined' && iconRenderer.getModuleKindColor && iconRenderer.getModuleKindColor(k)) || d;
        const kind = bucket === 'weapons' ? 'weapon' : bucket === 'defenses' ? 'defense' : bucket === 'energy' ? 'energy' : 'ability';
        const fallback = { weapon: '#ff6a4a', defense: '#4ac8ff', energy: '#ffd24a', ability: '#c08cff' }[kind];
        return g(kind, fallback);
    },

    /**
     * Parts never stack in the grid: each owned unit is `defId#unit` so it can sit
     * in its own cell and keep its own EQUIPMENT upgrades. Blueprints stay stacked.
     */
    _partInstanceParts(id) {
        const raw = String(id || '');
        const m = raw.match(/^(.*)#(\d+)$/);
        if (m) {
            return {
                defId: m[1],
                unit: Math.max(0, parseInt(m[2], 10) || 0),
                instanceId: raw
            };
        }
        return { defId: raw, unit: null, instanceId: raw };
    },

    _storageDefId(id) {
        return this._partInstanceParts(id).defId;
    },

    /** Expand a positive qty into one storage entry per unit (no ×N stacks). */
    _expandPartUnits(bucket, defId, qty) {
        const n = Math.max(0, Math.round(Number(qty) || 0));
        const out = [];
        for (let i = 0; i < n; i++) {
            out.push({ bucket: bucket, id: defId + '#' + i, defId: defId, unit: i });
        }
        return out;
    },

    /** Display name + icon + label prefix for one storage-bucket item (weapons/defenses/abilities/energy/blueprints).
     *  kind/physId identify the underlying part for the physical-item casing (physical-item.js). */
    _storageItemMeta(bucket, id) {
        const defId = this._storageDefId(id);
        const slotOf = (kind, physId, fallback) => (
            (typeof physicalItem !== 'undefined' && physicalItem.slotColor)
                ? (physicalItem.slotColor(kind, physId, fallback) || fallback) : fallback
        );
        if (bucket === 'blueprints') {
            const name = (typeof profileManager !== 'undefined') ? profileManager.getBlueprintName(defId) : defId;
            const bp = (typeof profileManager !== 'undefined') ? profileManager.parseBlueprintKey(defId) : null;
            const kind = (bp && bp.kind) || 'weapon';
            // Color by what the blueprint actually crafts (weapon/defense/ability/energy), not a
            // flat ability-purple for every blueprint regardless of its real type.
            const colorBucket = kind === 'weapon' ? 'weapons' : kind === 'defense' ? 'defenses' : kind === 'energy' ? 'energy' : 'abilities';
            const physId = (bp && bp.id) || defId;
            const fallback = this._storageBucketColor(colorBucket);
            const color = (typeof physicalItem !== 'undefined' && physicalItem.partColor)
                ? physicalItem.partColor(kind, physId, fallback) : fallback;
            return { icon: this.moduleIconHtml(kind, physId, 32, 'hs-pixel'), label: name, color, slotColor: slotOf(kind, physId, fallback), kind, physId };
        }
        if (bucket === 'weapons') {
            const w = (typeof weaponConfigManager !== 'undefined') ? weaponConfigManager.getWeapon(defId) : null;
            const name = String((w && w.name) || defId).toUpperCase();
            const fallback = this._storageBucketColor(bucket);
            const color = (typeof physicalItem !== 'undefined' && physicalItem.partColor)
                ? physicalItem.partColor('weapon', defId, fallback) : fallback;
            return { icon: this.iconHtml('statWeapon', 32, 'hs-pixel'), label: name, color, slotColor: slotOf('weapon', defId, fallback), kind: 'weapon', physId: defId };
        }
        if (bucket === 'defenses') {
            const name = (typeof abilityConfigManager !== 'undefined')
                ? String(abilityConfigManager.getDisplayName(defId) || defId).toUpperCase() : defId.toUpperCase();
            const fallback = this._storageBucketColor(bucket);
            const color = (typeof physicalItem !== 'undefined' && physicalItem.partColor)
                ? physicalItem.partColor('defense', defId, fallback) : fallback;
            return { icon: this.iconHtml('statArmor', 32, 'hs-pixel'), label: name, color, slotColor: slotOf('defense', defId, fallback), kind: 'defense', physId: defId };
        }
        // abilities / energy
        const name = (typeof abilityConfigManager !== 'undefined')
            ? String(abilityConfigManager.getDisplayName(defId) || defId).toUpperCase() : defId.toUpperCase();
        const kind = bucket === 'energy' ? 'energy' : 'ability';
        const fallback = this._storageBucketColor(bucket);
        const color = (typeof physicalItem !== 'undefined' && physicalItem.partColor)
            ? physicalItem.partColor(kind, defId, fallback) : fallback;
        return { icon: this.iconHtml('statAbilities', 32, 'hs-pixel'), label: name, color, slotColor: slotOf(kind, defId, fallback), kind, physId: defId };
    },

    /** Cost + affordability lines for a blueprint, for its storage-tile tooltip. */
    _blueprintCostLines(profile, key) {
        if (typeof profileManager === 'undefined' || !profileManager.getBlueprintCraftCost) return [];
        const cost = profileManager.getBlueprintCraftCost(key, profile);
        if (!cost) return [];
        const afford = this.canAffordCost(profile.resources, cost, profile);
        const costText = Object.keys(cost).map((k) => cost[k] + ' ' + k.toUpperCase()).join(' · ');
        return costText ? ['COST ' + costText, afford ? 'READY TO CRAFT' : 'NOT ENOUGH RESOURCES'] : [];
    },

    /** Station resources as vertical fill-level chambers (replaces the flat chip row).
     *  The chamber grows with the station's resource-cap upgrade level, not just the fill amount. */
    renderResourceChambers(profile) {
        this.startChamberWatch();
        const ids = (typeof economyConfig !== 'undefined') ? economyConfig.resourceIds : Object.keys((profile && profile.resources) || {});
        const stats = (typeof profileManager !== 'undefined' && profile) ? profileManager.getStationStats(profile) : { resourceCap: 80 };
        const baseCap = (typeof economyConfig !== 'undefined' && economyConfig.stationBaseStats && economyConfig.stationBaseStats.resourceCap) || 80;
        const map = (profile && profile.resources) || {};
        const cells = ids.map((id) => {
            const n = map[id] || 0;
            const label = (typeof economyConfig !== 'undefined') ? economyConfig.getResourceLabel(id) : id.toUpperCase();
            const cap = Math.max(1, profileManager.getResourceCap(profile, id, stats) || 80);
            const clv = profileManager.getChamberLevel(profile, id);
            const cmax = clv >= profileManager.CHAMBER_MAX;
            const ccost = profileManager.getChamberUpgradeCost(profile, id);
            const upBtn = `<button type="button" class="hs-chamber-up action-button" data-chamber-up="${id}"${cmax ? ' disabled' : ''} data-ui-tip="${label} STORE L${clv}/${profileManager.CHAMBER_MAX} · +${profileManager.CHAMBER_STEP} CAPACITY">${cmax ? 'MAX' : this.iconHtml('hsUpgrade', 14, 'hs-pixel hs-pixel-12', false) + '<b>' + ccost + '</b>' + this.iconHtml(this.resourceIconKey('credits'), 14, 'hs-pixel hs-pixel-12', false)}</button>`;
            const pct = Math.max(0, Math.min(100, Math.round(n / cap * 100)));
            const color = (typeof economyConfig !== 'undefined' && economyConfig.resourceColors && economyConfig.resourceColors[id]) || 'var(--color-primary)';
            const full = n >= cap ? ' is-full' : '';
            const empty = n <= 0 ? ' is-empty' : '';
            const casing = this.resourceStoreObject(id, pct, color);
            return `<div class="hs-res-subcard${full}${empty}" style="--chamber-c:${color}" title="${label} ${n}/${cap}">` +
                `<span class="hs-res-chamber-tag">` +
                `<span class="hs-res-chamber-icon" aria-hidden="true">${this.iconHtml(this.resourceIconKey(id), 12, 'hs-pixel hs-pixel-12', false)}</span>` +
                `<span class="hs-res-chamber-label">${label}</span>` +
                `</span>` +
                `<span class="hs-res-store">${casing}${upBtn}</span>` +
                `<span class="hs-res-chamber-value">${n}<span class="hs-res-chamber-cap">/${cap}</span></span>` +
                `</div>`;
        });
        return `<div class="hs-res-chambers">${cells.join('')}</div>`;
    },

    /** The ship's ammo chamber as a silo like the resource stores; a click refills it. */
    renderShipAmmoGauge(shipId) {
        const chamber = profileManager.ammoChamber(shipId);
        if (!chamber) return '';
        const def = VF_SUPPLY.ammo;
        const pct = Math.max(0, Math.min(100, Math.round(chamber.rounds / chamber.max * 100)));
        // Magazine seen from the side: ten cartridges, the empty ones stay dark (fed from the top).
        const loaded = chamber.rounds > 0 ? Math.max(1, Math.round(pct / 10)) : 0;
        const rounds = Array.from({ length: 10 }, (_, i) => `<i class="${i >= 10 - loaded ? 'is-loaded' : ''}"></i>`).join('');
        const plus = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml
            ? String(this.iconHtml('hsShop', 20, 'hs-pixel hs-pixel-20', false) || '').replace(/\s(?:data-ui-tip|title)="[^"]*"/g, '') : '+';
        const can = profileManager.canAffordCredits(def.buy) && chamber.rounds < chamber.max;
        const offer = profileManager.ammoUpgradeOffer(shipId);
        const up = `<button type="button" class="hs-ammo-up" data-ammo-up="${shipId}" data-nav-item` +
            `${offer && profileManager.canAffordCredits(offer.cost) ? '' : ' disabled'} data-ui-tip="${offer
                ? 'AMMO CHAMBER L' + offer.level + ' · +' + offer.step + ' ROUNDS · ' + offer.cost + ' CREDITS'
                : 'AMMO CHAMBER MAXED'}">${offer ? this.iconHtml('hsUpgrade', 14, 'hs-pixel hs-pixel-12', false) + '<b>' + offer.cost + '</b>' : 'MAX'}</button>`;
        return `<div class="hs-ammo-col">${up}<button type="button" class="hs-res-subcard hs-ammo-gauge${pct >= 100 ? ' is-full' : ''}${pct <= 0 ? ' is-empty' : ''}" style="--chamber-c:${def.color}" ` +
            `data-buy-supply="ammo" data-ammo-ship="${shipId}" data-nav-item data-ui-tip="BUY +${VF_AMMO_REFILL} ROUNDS · ${def.buy} CREDITS" ` +
            `aria-label="Refill ammo chamber for ${def.buy} credits, ${chamber.rounds} of ${chamber.max} rounds"${can ? '' : ' disabled'}>` +
            `<span class="hs-res-chamber-tag"><span class="hs-res-chamber-icon" aria-hidden="true">${this.supplyIconHtml ? this.supplyIconHtml('ammo') : ''}</span>` +
            `<span class="hs-res-chamber-label">AMMO</span></span>` +
            `<span class="hs-mag" aria-hidden="true"><span class="hs-mag-body">${rounds}</span></span>` +
            `<span class="hs-res-chamber-value">${chamber.rounds}<span class="hs-res-chamber-cap">/${chamber.max}</span></span>` +
            `<span class="hs-ammo-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>` +
            `<span class="hs-ammo-price" aria-hidden="true">${plus}<b>+</b></span></button></div>`;
    },

    /**
     * Upgrade buttons under the chambers — the skill-tree nodes that raise the store cap, bought
     * through the same data-upgrade / data-upgrade-node handlers as the UPGRADE tab.
     */
    renderStoreUpgrades(profile) {
        return `<div class="hs-store-upgrades"><button type="button" class="hs-store-upg-tree action-button" data-tab="tree" data-upg-focus="storage">OPEN SKILL TREE ›</button></div>`;
    },

    /** One physical container per resource; its contents rise with the fill level. */
    resourceStoreObject(id, pct, color) {
        const clip = 'vfst-' + id;
        const mix = (p, c) => `color-mix(in srgb, ${color} ${p}%, ${c})`;
        const metal = 'color-mix(in srgb, var(--faction-accent, var(--color-primary)) 32%, #7a8296)';
        const dark = 'color-mix(in srgb, var(--faction-accent, var(--color-primary)) 20%, #2b2f3b)';
        const poly = (pts, fill) => `<polygon points="${pts}" style="fill:${fill};stroke:#05060a;stroke-width:1.2"/>`;
        const box = (x, y, w, h, fill, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r || 0}" style="fill:${fill};stroke:#05060a;stroke-width:1.5"/>`;
        const flat = (x, y, w, h, fill, op) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" style="fill:${fill};opacity:${op}"/>`;
        // Inside of the glass: x 10..90, y 24..150. Contents are drawn full and clipped from the bottom.
        const TOP = 26, BOTTOM = 150;
        const level = BOTTOM - (BOTTOM - TOP) * (pct > 0 ? Math.max(7, pct) : 0) / 100;
        const spread = (n, i) => ((i * 37 + n * 17) % 11) - 5;
        const pile = (step, shape) => {
            let out = '';
            for (let y = BOTTOM - step / 3, row = 0; y > TOP - step / 2; y -= step * 0.8, row++) {
                for (let x = 12 + (row % 2) * step / 2, i = 0; x < 94; x += step, i++) {
                    out += shape(x + spread(row, i) / 3, y + spread(i, row) / 3, (row * 3 + i) % 4);
                }
            }
            return out;
        };
        let inside;
        if (id === 'scrap') {
            inside = flat(10, level + 6, 80, 150, mix(30, '#111'), 1) + pile(17, (x, y, k) => [
                poly(`${x - 9},${y - 3} ${x + 6},${y - 9} ${x + 10},${y + 4} ${x - 5},${y + 8}`, mix(90, '#444')),
                `<circle cx="${x}" cy="${y}" r="8" style="fill:none;stroke:${mix(80, '#333')};stroke-width:5;stroke-dasharray:3.4 2"/><circle cx="${x}" cy="${y}" r="6" style="fill:${mix(60, '#333')}"/><circle cx="${x}" cy="${y}" r="2.5" style="fill:#05060a"/>`,
                box(x - 11, y - 4, 22, 8, mix(72, '#666'), 3),
                poly(`${x - 8},${y + 7} ${x},${y - 9} ${x + 9},${y + 6}`, mix(55, '#555'))
            ][k]);
        } else if (id === 'ore') {
            inside = flat(10, level + 6, 80, 150, mix(28, '#110'), 1) + pile(17, (x, y, k) => poly(
                `${x - 11},${y + 2} ${x - 6},${y - 8 - k} ${x + 5},${y - 9} ${x + 11},${y - 1} ${x + 6},${y + 9} ${x - 5},${y + 9}`, mix(96 - k * 15, '#2a1c08')) +
                poly(`${x - 6},${y - 7 - k} ${x + 5},${y - 9} ${x},${y - 1}`, mix(70, '#fff')));
        } else if (id === 'crystal') {
            const shard = (x, base, h, w, p) => poly(`${x - w},${base} ${x - w},${base - h + w * 1.3} ${x},${base - h} ${x + w},${base - h + w * 1.3} ${x + w},${base}`, mix(p, '#0d2438')) +
                poly(`${x - w},${base - h + w * 1.3} ${x},${base - h} ${x},${base}  ${x - w},${base}`, mix(p - 10, '#fff'));
            // The cluster grows with the store: its tallest shard ends at the fill level.
            const h = BOTTOM - level;
            inside = h > 0 ? [[26, .66, 10, 65], [74, .72, 11, 70], [50, 1, 15, 92], [16, .4, 7, 55], [85, .44, 7, 60], [37, .52, 9, 85], [63, .6, 9, 88]]
                .map(([x, f, w, p]) => shard(x, BOTTOM + 2, Math.max(w * 1.6, h * f), w, p)).join('') : '';
        } else {
            const wave = `M10 ${level + 4}Q30 ${level - 5} 50 ${level + 2}T90 ${level + 1}V150H10Z`;
            inside = `<path d="${wave}" style="fill:${mix(80, '#1a0b24')}"/><path d="${wave}" transform="translate(0,12)" style="fill:${mix(70, '#fff')};opacity:.35"/>` +
                [[28, 138, 4], [62, 124, 6], [44, 104, 3], [70, 88, 4], [33, 70, 5], [56, 52, 3]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" style="fill:#fff;opacity:.55"/>`).join('') +
                `<path d="M52 40L38 82L58 88L42 146" style="fill:none;stroke:#fff;stroke-width:2.5;opacity:.8"/>`;
        }
        const glass = box(10, 22, 80, 130, `color-mix(in srgb, ${color} 7%, #0a0c12)`, 6);
        const shine = flat(15, 28, 7, 118, '#fff', .14) + flat(26, 28, 2, 118, '#fff', .1) + flat(80, 28, 5, 118, '#000', .28);
        const gauge = [58, 90, 122].map((y) => flat(78, y, 10, 1.5, '#fff', .35)).join('');
        const cap = box(30, 1, 40, 8, dark, 2) + box(6, 8, 88, 16, metal, 4) + flat(9, 10, 82, 3, '#fff', .3) + box(8, 20, 84, 6, dark, 1);
        const foot = box(8, 148, 84, 6, dark, 1) + box(4, 152, 92, 15, metal, 4) + flat(7, 154, 86, 3, '#fff', .25) +
            box(34, 157, 32, 6, '#07080c', 2) + flat(36, 158.5, 28 * pct / 100, 3, color, 1) + box(10, 166, 18, 4, dark, 1) + box(72, 166, 18, 4, dark, 1);
        const bolts = [[13, 16], [87, 16], [12, 160], [88, 160]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" style="fill:#dfe5f0;stroke:#05060a"/>`).join('');
        return `<svg class="hs-store-obj is-${id}" viewBox="0 0 100 171" aria-hidden="true">` + glass +
            `<clipPath id="${clip}"><rect x="11" y="${id === 'crystal' ? 24 : Math.max(24, level - 10)}" width="78" height="${150 - (id === 'crystal' ? 24 : Math.max(24, level - 10))}"/></clipPath>` +
            (pct > 0 ? `<g clip-path="url(#${clip})">${inside}</g>` : '') + shine + gauge + cap + foot + bolts + `</svg>`;
    },

    /** Signature of everything the chambers show (amounts + cap) — cheap change detection. */
    _chamberSignature() {
        const profile = this.getProfile && this.getProfile();
        if (!profile || typeof profileManager === 'undefined') return '';
        const stats = profileManager.getStationStats(profile);
        const ids = (typeof economyConfig !== 'undefined') ? economyConfig.resourceIds : Object.keys(profile.resources || {});
        return (stats.resourceCap || 0) + '|' + this._storeUpgSig(profile) + '|' + JSON.stringify((profile.homeStation && profile.homeStation.chamberLevels) || {}) + '|' + ids.map((id) => (profile.resources && profile.resources[id]) || 0).join(',');
    },

    /**
     * The chambers are drawn once with the station body, so spending (upgrades, crafting, shop)
     * left them stale while the top bar updated. Watch the stores and repaint just the chamber
     * panel when they change — works for every spend path without hooking each one.
     */
    _storeUpgSig(profile) {
        const lv = (profile && profile.homeStation && profile.homeStation.upgrades) || {};
        return Object.keys(lv).sort().map((k) => k + lv[k]).join(',');
    },

    startChamberWatch() {
        this._chamberSig = this._chamberSignature();
        if (this._chamberTimer) return;
        this._chamberTimer = setInterval(() => {
            const host = document.querySelector('.hs-panel-chambers .hs-row');
            if (!host || !host.isConnected) {
                clearInterval(this._chamberTimer);
                this._chamberTimer = null;
                return;
            }
            const sig = this._chamberSignature();
            if (sig === this._chamberSig) return;
            this._chamberSig = sig;
            const profile = this.getProfile && this.getProfile();
            if (profile) host.innerHTML = this.renderResourceChambers(profile);
        }, 300);
    },

    /** Apply the player's manually-arranged drag order (ProfileManager.getStorageOrderList) to a
     *  bucket/id entry list for one storage grid — never auto-sorts, just replays past drags. */
    _orderStorageEntries(profile, scope, shipId, rawEntries) {
        if (typeof profileManager === 'undefined' || !profileManager.getStorageOrderList) return rawEntries;
        const byKey = {};
        rawEntries.forEach((e) => { byKey[e.bucket + ':' + e.id] = e; });
        const keys = rawEntries.map((e) => e.bucket + ':' + e.id);
        const order = profileManager.getStorageOrderList(profile, scope, shipId, keys);
        return order.map((k) => byKey[k]).filter(Boolean);
    },

    /** Every owned bucket/id pair with a positive count (profile.parts + profile.blueprints). */
    _allStorageEntries(profile) {
        const entries = [];
        ['weapons', 'defenses', 'abilities', 'energy'].forEach((bucket) => {
            const map = (profile.parts && profile.parts[bucket]) || {};
            Object.keys(map).forEach((id) => { if ((map[id] || 0) > 0) entries.push({ bucket, id }); });
        });
        const bpMap = profile.blueprints || {};
        Object.keys(bpMap).forEach((key) => {
            if ((bpMap[key] || 0) > 0 && profileManager.parseBlueprintKey(key)) entries.push({ bucket: 'blueprints', id: key });
        });
        return entries;
    },

    /** N dashed placeholder cells, same look as the hangar bay-inventory grid's empty slots. */
    _emptyStorageCells(count) {
        const cells = [];
        for (let i = 0; i < count; i++) cells.push(`<span class="hs-storage-cell hs-storage-cell-empty"></span>`);
        return cells.join('');
    },

    /**
     * Apply grid span + multi-cell BG classes. M/L footprints paint cell seams in the
     * slot chrome so a tall/wide item still reads as split grid cells, not one block.
     */
    _applyStorageSpan(html, place, w, h) {
        const ww = Math.max(1, w | 0);
        const hh = Math.max(1, h | 0);
        const cls = (ww > 1 ? ' is-span-w' : '') + (hh > 1 ? ' is-span-h' : '') + ((ww > 1 || hh > 1) ? ' is-span' : '');
        let out = String(html || '').replace('__SPAN__', place + `--span-w:${ww};--span-h:${hh};`);
        if (cls) {
            out = out.replace(/class="([^"]*\bhs-storage-cell\b[^"]*)"/, `class="$1${cls}"`);
        }
        return out;
    },

    /** Grid footprint [w, h] in slots for a bucket/id item, same sizing the hangar bay-inventory grid uses. */
    _storageItemSpan(bucket, id) {
        if (bucket === 'supply') return [1, 1];
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        if (!slm || !slm.getPartSizeLevel) return [1, 1];
        const defId = this._storageDefId(id);
        let kind, partId;
        if (bucket === 'blueprints') {
            const bp = (typeof profileManager !== 'undefined') ? profileManager.parseBlueprintKey(defId) : null;
            if (!bp) return [1, 1];
            kind = bp.kind;
            partId = bp.id;
        } else {
            kind = bucket === 'weapons' ? 'weapon' : bucket === 'defenses' ? 'defense' : bucket === 'energy' ? 'energy' : 'ability';
            partId = defId;
        }
        const lv = Math.max(0, Math.min(2, slm.getPartSizeLevel(kind, partId) | 0));
        return [[1, 1], [1, 2], [2, 2]][lv];
    },

    /** Part/module footprint for vendor stock (S/M/L → 1×1 / 1×2 / 2×2). */
    shopPartSpan(kind, id) {
        const bucket = kind === 'weapon' ? 'weapons'
            : (kind === 'defense' ? 'defenses'
                : (kind === 'energy' ? 'energy' : 'abilities'));
        return this._storageItemSpan(bucket, id);
    },

    /**
     * Pack vendor stock cells that may span multiple slots. `cellSpecs` entries
     * are `{ html, span:[w,h] }` with `__SPAN__` in the style attribute.
     * Grows rows until the dense footprint fits the shop bag.
     */
    packShopStockGrid(cellSpecs, cols, minRows, cs, gap, extraClass) {
        const specs = (cellSpecs || []).map((c) => {
            const w = Math.max(1, Math.min(cols, (c.span && c.span[0]) || 1));
            const h = Math.max(1, (c.span && c.span[1]) || 1);
            return { html: c.html, span: [w, h] };
        });
        let used = specs.reduce((n, c) => n + c.span[0] * c.span[1], 0);
        let rows = Math.max(minRows | 0, Math.ceil(Math.max(used, 1) / cols));
        // Tall M/L parts need at least their own height.
        specs.forEach((c) => { if (c.span[1] > rows) rows = c.span[1]; });
        while (used > cols * rows) rows += 1;
        const cells = specs.map((c) => {
            const [w, h] = c.span;
            return this._applyStorageSpan(c.html, `grid-column: span ${w}; grid-row: span ${h};`, w, h);
        });
        const pad = Math.max(0, cols * rows - used);
        for (let i = 0; i < pad; i++) {
            cells.push(`<span class="hs-storage-cell hs-storage-cell-empty" aria-hidden="true"></span>`);
        }
        return `<div class="hs-storage-grid ${extraClass || ''}" data-inv-cols="${cols}" data-inv-rows="${rows}" ` +
            `style="--cs:${cs}px;--hs-gap:${gap}px;grid-auto-flow:row dense;` +
            `grid-template-columns:repeat(${cols},${cs}px);` +
            `grid-template-rows:repeat(${rows},${cs}px);` +
            `width:calc(${cols}*${cs}px + ${cols - 1}*${gap}px);` +
            `height:calc(${rows}*${cs}px + ${rows - 1}*${gap}px)">` +
            cells.join('') +
            `</div>`;
    },

    /** Grid shape (cols x rows) for a ship's storage — the same shape the hangar bay-inventory grid uses for that hull. */
    _storageGrid(shipId) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        return (slm && slm.getInventoryGrid ? slm.getInventoryGrid(shipId) : null) || { cols: 4, rows: 2 };
    },

    /** Max columns the station bay ever reaches — also the cell-size reference so ship storage matches. */
    STATION_STORAGE_COLS: 14,

    /** Profile-backed bay capacity (empty slots + filled). Fresh stations start small. */
    _stationStorageSlots(profile) {
        const stats = (typeof profileManager !== 'undefined' && profile)
            ? profileManager.getStationStats(profile)
            : null;
        const n = stats && stats.storageSlots != null ? stats.storageSlots : 12;
        return Math.max(8, Math.round(n) || 12);
    },

    /** How many bay cells station-filed items currently occupy (one cell set per part copy). */
    _stationStorageUsed(profile) {
        if (!profile || typeof profileManager === 'undefined') return 0;
        return this._allStorageEntries(profile).reduce((n, e) => {
            const qty = profileManager.getStationStorageQty(profile, e.bucket, e.id);
            if (qty <= 0) return n;
            const span = this._storageItemSpan(e.bucket, e.id);
            const cells = span[0] * span[1];
            return n + (e.bucket === 'blueprints' ? cells : cells * qty);
        }, profileManager.getSupplyList ? profileManager.getSupplyList(profile, null).length : 0);
    },

    /** Title suffix like "3/12" for the station bay panel. */
    stationStorageLabel(profile) {
        const used = this._stationStorageUsed(profile);
        const cap = this._stationStorageGrid(profile, used).slots;
        return used + '/' + cap;
    },

    /** True when filing `bucket`/`id` into station storage would exceed the bay budget
     *  (same check moveToStationStorage uses for BAY FULL). */
    _stationRejectsItem(profile, bucket, id) {
        if (!profile) return false;
        const defId = this._storageDefId ? this._storageDefId(id) : String(id || '');
        const span = this._storageItemSpan(bucket, defId);
        const add = Math.max(1, (span[0] || 1) * (span[1] || 1));
        const used = this._stationStorageUsed(profile);
        return used + add > this._stationStorageGrid(profile, used).slots;
    },

    /** True when `shipId` has no free, fitting mount left for this part (equip would refuse). */
    _noFreeShipSlot(shipId, kind, partId) {
        if (!shipId || !kind || kind === 'blueprint' || !partId) return false;
        if (typeof shipLoadoutManager === 'undefined') return false;
        const slm = shipLoadoutManager;
        const key = slm.kindToLoadoutKey(kind);
        const caps = slm.getSlotCaps(shipId, slm.resolveModelClass(shipId));
        const cap = key === 'weapons' ? slm.weaponMountSlots(caps.weapons) : Math.max(0, Number(caps[key]) || 0);
        if (!cap) return true;
        const L = slm.getLoadout(shipId);
        const list = key === 'weapons' ? (L.weaponSlots || L.weapons || []) : (L[key] || []);
        if (list.indexOf(partId) !== -1) return false; // already equipped — unequip still works
        const fits = (i) => !slm.partFitsSlot || slm.partFitsSlot(shipId, kind, partId, i).ok;
        for (let i = 0; i < cap; i++) {
            if (!(list[i] || null) && fits(i) && !(slm.isSlotAbsorbed && slm.isSlotAbsorbed(shipId, kind, i))) return false;
        }
        return true;
    },

    /** Turn station capacity into a fixed rectangular bay. */
    _stationStorageGrid(profile, usedCells, opts) {
        const budget = this._stationStorageSlots(profile);
        let cols = Math.min(this.STATION_STORAGE_COLS, Math.max(1, Math.ceil(budget / 2)));
        let rows = Math.max(1, Math.ceil(budget / cols));
        const maxCols = opts && opts.maxCols != null ? Math.max(1, opts.maxCols | 0) : 0;
        if (maxCols && cols > maxCols) {
            cols = maxCols;
            rows = Math.ceil(budget / cols);
        }
        // The extra cell in an odd-sized rectangular bay is a real usable tile.
        // Contents never add rows or columns; upgrades alone change the footprint.
        return { cols, rows, slots: cols * rows };
    },

    /** Shared square slot size for every station/ship storage bay (px, target before snap). */
    STORAGE_CELL_PX: 56,
    /** Slot divider target (px) — snapped with the cell so lines stay even under glass scale. */
    STORAGE_GAP_PX: 2,

    /** Effective glass zoom (home-station host uses transform:scale(z)). */
    _glassZoom() {
        try {
            const cs = getComputedStyle(document.documentElement);
            return parseFloat(cs.getPropertyValue('--gui-zoom-eff'))
                || parseFloat(cs.getPropertyValue('--gui-zoom'))
                || 0.75;
        } catch (e) {
            return 0.75;
        }
    },

    /**
     * Integer cell + gap near STORAGE_* targets such that gap·z and (cell+gap)·z land on
     * whole device pixels. Fractional scale otherwise makes every other divider 1px vs 2–3px.
     */
    _storageLayoutPx() {
        const z = this._glassZoom();
        const targetCell = this.STORAGE_CELL_PX;
        const targetGap = this.STORAGE_GAP_PX;
        let best = { cell: targetCell, gap: Math.max(2, targetGap), err: Infinity };
        const minCell = Math.max(20, Math.min(40, targetCell - 8));
        for (let gap = 2; gap <= 6; gap++) {
            for (let cell = targetCell - 8; cell <= targetCell + 8; cell++) {
                if (cell < minCell) continue;
                const step = cell + gap;
                const gapErr = Math.abs(gap * z - Math.round(gap * z));
                const stepErr = Math.abs(step * z - Math.round(step * z));
                // Step snap first: a half-pixel stride makes every other divider 1px vs 2–3px.
                const err = stepErr * 10 + gapErr * 5
                    + Math.abs(cell - targetCell) * 0.01
                    + Math.abs(gap - targetGap) * 0.05;
                if (err < best.err) best = { cell, gap, err };
            }
        }
        return { cell: best.cell, gap: best.gap };
    },

    /** Item cells padded out to fill cols x rows. Slot size is snapped for the current glass
     *  zoom so ship + station dividers stay equal under transform:scale.
     *  cellSpecs entries carry an optional `pos: [col, row]` (1-based) — the player's pinned
     *  tile for that item (bind-station-events.js _storageDragDrop). Pinned cells get an
     *  explicit grid-column/row so they stay exactly where dropped; everything else still
     *  auto-packs into the first free gap via `grid-auto-flow: dense`. A pin that collides
     *  with another pin (stale data after an item's footprint changed) is ignored for this
     *  render so the layout never overlaps — the item just falls back to auto-placement. */
    _storageGridHtml(cellSpecs, grid, targetAttrs, extraClass) {
        const usedCells = cellSpecs.reduce((n, c) => n + c.span[0] * c.span[1], 0);
        // Grid dimensions are ship/station capacity. Contents must never silently
        // enlarge the inventory by adding rows; transfers are validated against
        // these declared bounds before their positions are saved.
        const capacity = grid.cols * grid.rows;
        const used = usedCells;
        const pad = Math.max(0, capacity - used);
        const claimed = new Set();
        const claim = (col, row, w, h) => {
            const cells = [];
            for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) cells.push(c + ',' + r);
            if (col < 1 || row < 1 || col + w - 1 > grid.cols || row + h - 1 > grid.rows || cells.some((k) => claimed.has(k))) return false;
            cells.forEach((k) => claimed.add(k));
            return true;
        };
        // No auto-sorting: first claim every pinned tile, then give each unpinned item a fixed free tile
        // (first free, column by column) and remember it, so later changes never reshuffle the grid.
        const tgt = (/data-storage-target="(\w+)"/.exec(targetAttrs || '') || [])[1];
        const tgtShip = (/data-ship="([^"]*)"/.exec(targetAttrs || '') || [])[1] || null;
        const prof = typeof profileManager !== 'undefined' && profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        const okPos = new Map();
        cellSpecs.forEach((c) => { if (c.pos && claim(c.pos[0], c.pos[1], c.span[0], c.span[1])) okPos.set(c, c.pos); });
        cellSpecs.forEach((c) => {
            if (okPos.has(c)) return;
            const [w, h] = c.span;
            for (let col = 1; col + w - 1 <= grid.cols; col++) {
                for (let row = 1; row + h - 1 <= grid.rows; row++) {
                    if (okPos.has(c)) break;
                    if (claim(col, row, w, h)) okPos.set(c, [col, row]);
                }
                if (okPos.has(c)) break;
            }
            const np = okPos.get(c);
            const kk = /data-drag-key="([^"]+)"/.exec(c.html || '');
            if (np && kk && prof && tgt && profileManager.setStoragePos && (tgt === 'station' || tgt === 'ship')) {
                try { profileManager.setStoragePos(prof, tgt, tgt === 'ship' ? tgtShip : null, kk[1], np[0], np[1]); } catch (e) { /* ignore */ }
            }
        });
        const cells = cellSpecs.map((c) => {
            const [w, h] = c.span;
            const pinned = okPos.has(c);
            if (pinned) c.pos = okPos.get(c);
            const place = pinned
                ? `grid-column: ${c.pos[0]} / span ${w}; grid-row: ${c.pos[1]} / span ${h};`
                : `grid-column: span ${w}; grid-row: span ${h};`;
            return this._applyStorageSpan(c.html, place, w, h);
        });
        const layout = this._storageLayoutPx();
        const cs = layout.cell;
        const gap = layout.gap;
        return `<div class="hs-storage-grid${extraClass ? ' ' + extraClass : ''}" ${targetAttrs || ''} data-inv-cols="${grid.cols}" data-inv-rows="${grid.rows}" style="--cs:${cs}px; --hs-gap:${gap}px; --inv-cols:${grid.cols}; --inv-rows:${grid.rows}; grid-auto-flow: column dense; grid-auto-rows:${cs}px; overflow:hidden; grid-template-columns: repeat(${grid.cols}, ${cs}px); grid-template-rows: repeat(${grid.rows}, ${cs}px); width: calc(${grid.cols} * ${cs}px + ${grid.cols - 1} * ${gap}px); height: calc(${grid.rows} * ${cs}px + ${grid.rows - 1} * ${gap}px)">` +
            cells.join('') + this._emptyStorageCells(pad) + `</div>`;
    },

    /** Items not currently filed into any ship's storage or equipped — still sitting at the station, as a grid of icon tiles.
     *  opts.selectKey: when set (EQUIPMENT tab), cells select for the detail panel instead of moving.
     *  Parts expand to one cell per owned unit (no stacks); blueprints stay qty-stacked. */
    renderStationStorage(profile, opts) {
        opts = opts || {};
        const selectMode = opts.selectKey !== undefined;
        const selectKey = opts.selectKey || null;
        const rawEntries = [];
        this._allStorageEntries(profile).forEach((e) => {
            const qty = profileManager.getStationStorageQty(profile, e.bucket, e.id);
            if (qty <= 0) return;
            if (e.bucket === 'blueprints') {
                rawEntries.push(e);
                return;
            }
            const layout = (profileManager.getPartInstanceLayout)
                ? profileManager.getPartInstanceLayout(profile, e.bucket, e.id)
                : null;
            const units = (layout && layout.station) || null;
            if (units && units.length) {
                units.forEach((unit) => {
                    rawEntries.push({ bucket: e.bucket, id: e.id + '#' + unit, defId: e.id, unit });
                });
                return;
            }
            this._expandPartUnits(e.bucket, e.id, qty).forEach((u) => rawEntries.push(u));
        });
        const entries = this._orderStorageEntries(profile, 'station', null, rawEntries);
        const posMap = profileManager.getStoragePosMap(profile, 'station', null);
        const activeShipId = profile.activeShipId;
        const compact = !!opts.compactSpans;
        const cells = entries.map((e) => {
            const defId = e.defId || this._storageDefId(e.id);
            const isBp = e.bucket === 'blueprints';
            const qty = isBp ? profileManager.getStationStorageQty(profile, e.bucket, defId) : 1;
            const meta = this._storageItemMeta(e.bucket, defId);
            const span = compact ? [1, 1] : this._storageItemSpan(e.bucket, defId);
            const cs = this._storageLayoutPx().cell;
            const body = (typeof physicalItem !== 'undefined')
                ? physicalItem.wrap(meta.kind, meta.physId, span[0] * cs - 6, span[1] * cs - 6, meta.color, '', { plain: true }) : '';
            const stats = String(this.hangarModuleTip(meta.kind, meta.physId) || '').split('\n').slice(1);
            if (e.bucket === 'weapons' && typeof shipLoadoutManager !== 'undefined' && activeShipId) {
                const L2 = shipLoadoutManager.getLoadout(activeShipId);
                stats.push('MODE ' + (L2 && L2.fireMode === 'charge' ? 'CHARGE' : 'AUTO'));
            }
            if (!isBp && typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.partSizeLabel) {
                stats.push('SIZE ' + shipLoadoutManager.partSizeLabel(meta.kind, meta.physId));
            }
            if (!isBp && e.unit != null) {
                const lv = (typeof profileManager !== 'undefined' && profileManager.getItemUpgradeLevel)
                    ? profileManager.getItemUpgradeLevel(e.bucket, e.id, profile) : 0;
                if (lv > 0) stats.push('UPGRADE L' + lv);
            }
            const key = e.bucket + ':' + e.id;
            const moveKey = e.bucket + ':' + defId;
            const selected = selectMode && selectKey === key;
            const action = isBp ? `data-craft="${defId}"`
                : (selectMode
                    ? `data-equip-select="${key}"`
                    : `data-move-to-ship="${moveKey}" data-ship="${activeShipId}"`);
            const tip = (isBp ? stats.concat(this._blueprintCostLines(profile, defId)).concat(qty > 1 ? ['×' + qty] : [])
                : stats.concat([selectMode ? 'SELECT' : '→ SHIP'].filter(Boolean))).join('\n').replace(/"/g, '&quot;');
            const ariaLabel = isBp ? `Craft ${meta.label}`
                : (selectMode ? `Select ${meta.label}` : `Move ${meta.label} to ship storage`);
            const dragAttrs = `draggable="true" data-drag-key="${key}" data-drag-source="station"`;
            // data-part-kind/-id: used by the hangar bay-inventory grid (physical-item.js, which
            // reuses this exact markup) to match a dragged cell against a ship slot's
            // data-slot-kind for equip-by-drag, and by its category filter buttons. "blueprint"
            // (not the real weapon/defense/... kind) specifically so a blueprint — not an
            // equippable part — can never register as a slot match and get equipped by accident.
            // Compact shop bags drop pinned multi-cell poses — they fight 1×1 packing.
            const pinnedPos = compact ? null : (posMap[key] || (e.unit === 0 ? posMap[moveKey] : null));
            const html = `<button type="button" class="hs-storage-cell${isBp ? ' is-blueprint' : ''}${selected ? ' is-selected' : ''}" ${action} ${dragAttrs} data-part-kind="${isBp ? 'blueprint' : meta.kind}" data-part-id="${isBp ? defId : meta.physId}" style="__SPAN__--pk-c:${meta.slotColor || meta.color}" ` +
                `data-ui-tip-compact data-ui-tip-head="${meta.label.replace(/"/g, '&quot;')}" ` +
                `data-ui-tip="${tip}" aria-label="${ariaLabel}"${selected ? ' aria-pressed="true"' : ''}>` +
                `${body}` +
                `${isBp && qty > 1 ? `<span class="hs-storage-cell-qty">×${qty}</span>` : ''}` +
                `</button>`;
            return { html, span, pos: pinnedPos };
        });
        if (this.supplyCellSpecs) cells.push(...this.supplyCellSpecs(profile, null));
        const used = cells.reduce((n, c) => n + c.span[0] * c.span[1], 0);
        const cap = this._stationStorageSlots(profile);
        const fullCls = used >= cap ? ' is-capacity-full' : '';
        const extra = ((opts.extraGridClass || '') + fullCls).trim();
        return this._storageGridHtml(
            cells,
            this._stationStorageGrid(profile, used, { maxCols: opts.maxCols }),
            'data-storage-target="station"',
            extra
        );
    },

    /** Items filed into the given ship's storage, plus anything currently equipped on it, as a grid of icon tiles.
     *  opts.selectKey: when set (EQUIPMENT tab), cells select for the detail panel instead of moving.
     *  Parts expand to one cell per owned unit on this ship (no stacks); blueprints stay qty-stacked. */
    renderShipStorage(profile, shipId, opts) {
        opts = opts || {};
        const selectMode = opts.selectKey !== undefined;
        const selectKey = opts.selectKey || null;
        let grid = this._storageGrid(shipId);
        if (!shipId) return this._storageGridHtml([], grid);
        const entry = profileManager.getShipStorageEntry(profile, shipId);
        const rawEntries = [];
        const seenDef = {};
        const addDef = (bucket, defId) => {
            if (!defId) return;
            const dk = bucket + ':' + defId;
            if (seenDef[dk]) return;
            seenDef[dk] = true;
            if (bucket === 'blueprints') {
                rawEntries.push({ bucket, id: defId, defId });
                return;
            }
            const layout = (profileManager.getPartInstanceLayout)
                ? profileManager.getPartInstanceLayout(profile, bucket, defId)
                : null;
            const units = (layout && layout.ships && layout.ships[shipId]) || null;
            if (units && units.length) {
                units.forEach((unit) => {
                    rawEntries.push({ bucket, id: defId + '#' + unit, defId, unit });
                });
                return;
            }
            const qty = profileManager.getShipStorageQty(profile, shipId, bucket, defId);
            if (qty > 0) {
                this._expandPartUnits(bucket, defId, qty).forEach((u) => rawEntries.push(u));
            }
        };
        this.profileManagerShipStorageBuckets().forEach((bucket) => {
            Object.keys(entry[bucket] || {}).forEach((id) => {
                if ((entry[bucket][id] || 0) > 0) addDef(bucket, id);
            });
        });
        const L = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager.getLoadout(shipId) : null;
        const equippedOcc = {};
        if (L) {
            (L.weaponSlots || []).forEach((id) => {
                if (!id) return;
                addDef('weapons', id);
                equippedOcc['weapons:' + id] = (equippedOcc['weapons:' + id] || 0) + 1;
            });
            ['defenses', 'abilities', 'energy'].forEach((bucket) => {
                (L[bucket] || []).forEach((id) => {
                    if (!id) return;
                    addDef(bucket, id);
                    equippedOcc[bucket + ':' + id] = (equippedOcc[bucket + ':' + id] || 0) + 1;
                });
            });
        }
        const equippedUnits = {};
        Object.keys(equippedOcc).forEach((dk) => {
            const sep = dk.indexOf(':');
            const bucket = dk.slice(0, sep);
            const defId = dk.slice(sep + 1);
            const layout = (profileManager.getPartInstanceLayout)
                ? profileManager.getPartInstanceLayout(profile, bucket, defId)
                : null;
            const shipUnits = (layout && layout.ships && layout.ships[shipId]) || [];
            const n = equippedOcc[dk];
            for (let i = 0; i < n && i < shipUnits.length; i++) {
                equippedUnits[bucket + ':' + defId + '#' + shipUnits[i]] = true;
            }
            if (!shipUnits.length) equippedUnits[dk] = true;
        });
        const orderedEntries = this._orderStorageEntries(profile, 'ship', shipId, rawEntries);
        const posMap = profileManager.getStoragePosMap(profile, 'ship', shipId);
        const compact = !!opts.compactSpans;
        const cells = orderedEntries.map((e) => {
            const defId = e.defId || this._storageDefId(e.id);
            const isBp = e.bucket === 'blueprints';
            const qty = isBp ? profileManager.getShipStorageQty(profile, shipId, e.bucket, defId) : 1;
            const meta = this._storageItemMeta(e.bucket, defId);
            const span = compact ? [1, 1] : this._storageItemSpan(e.bucket, defId);
            const cs = this._storageLayoutPx().cell;
            const body = (typeof physicalItem !== 'undefined')
                ? physicalItem.wrap(meta.kind, meta.physId, span[0] * cs - 6, span[1] * cs - 6, meta.color, '', { plain: true }) : '';
            let stats = String(this.hangarModuleTip(meta.kind, meta.physId) || '').split('\n').slice(1);
            if (!isBp && e.unit != null && typeof profileManager !== 'undefined' && profileManager._itemUpgradeEntry) {
                const up = profileManager._itemUpgradeEntry(e.bucket, e.id, profile);
                if (up && up.vendorRoll && this.applyVendorRollToStatLines) {
                    stats = this.applyVendorRollToStatLines(meta.kind, meta.physId, stats, up.vendorRoll);
                }
                if (up && up.vendorClass) {
                    const bcm = typeof balanceConfigManager !== 'undefined' ? balanceConfigManager : null;
                    const label = (bcm && bcm.SHOP_ITEM_CLASSES && bcm.SHOP_ITEM_CLASSES[up.vendorClass]
                        && bcm.SHOP_ITEM_CLASSES[up.vendorClass].label)
                        || String(up.vendorClass).toUpperCase();
                    stats.unshift('CLASS · ' + label);
                }
            }
            if (e.bucket === 'weapons' && typeof shipLoadoutManager !== 'undefined') {
                const L2 = shipLoadoutManager.getLoadout(shipId);
                stats.push('MODE ' + (L2 && L2.fireMode === 'charge' ? 'CHARGE' : 'AUTO'));
            }
            if (!isBp && typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.partSizeLabel) {
                stats.push('SIZE ' + shipLoadoutManager.partSizeLabel(meta.kind, meta.physId));
            }
            if (!isBp && e.unit != null) {
                const lv = (typeof profileManager !== 'undefined' && profileManager.getItemUpgradeLevel)
                    ? profileManager.getItemUpgradeLevel(e.bucket, e.id, profile) : 0;
                if (lv > 0) stats.push('UPGRADE L' + lv);
            }
            const key = e.bucket + ':' + e.id;
            const moveKey = e.bucket + ':' + defId;
            const selected = selectMode && selectKey === key;
            const equipped = !!(equippedUnits[key] || equippedUnits[moveKey]);
            const action = isBp ? `data-craft="${defId}"`
                : (selectMode
                    ? `data-equip-select="${key}"`
                    : `data-move-to-station="${key}" data-ship="${shipId}"`);
            // tipAction:false (hangar bay) drops the station-move hint — click toggles equip there.
            // Lock cursor when equip can't land (no free mount) or — on the station tab —
            // when filing into station storage would hit BAY FULL.
            const slotsFull = !isBp && !equipped && this._noFreeShipSlot(shipId, meta.kind, meta.physId);
            const stationFull = !selectMode && opts.tipAction !== false
                && this._stationRejectsItem(profile, e.bucket, defId);
            const destFull = slotsFull || stationFull;
            const tipAction = selectMode ? 'SELECT'
                : (opts.tipAction === 'equip'
                    ? (slotsFull ? 'SLOTS FULL' : 'RIGHT-CLICK · EQUIP')
                    : (opts.tipAction === false ? (slotsFull ? 'SLOTS FULL' : null)
                        : (stationFull ? 'STATION FULL' : (slotsFull ? 'SLOTS FULL' : '→ STATION'))));
            const tip = (isBp ? stats.concat(this._blueprintCostLines(profile, defId)).concat(qty > 1 ? ['×' + qty] : [])
                : stats.concat([equipped ? 'EQUIPPED' : null, tipAction].filter(Boolean))).join('\n').replace(/"/g, '&quot;');
            const lockReason = stationFull ? 'station storage full' : (slotsFull ? 'all slots full' : null);
            const ariaLabel = isBp ? `Craft ${meta.label}`
                : (selectMode ? `Select ${meta.label}`
                    : (opts.tipAction === 'equip'
                        ? (slotsFull ? `${meta.label} — all slots full` : `Equip ${meta.label}`)
                        : (opts.tipAction === false
                            ? (slotsFull ? `${meta.label} — all slots full` : meta.label)
                            : (lockReason ? `${meta.label} — ${lockReason}` : `Move ${meta.label} to station storage`))));
            const dragAttrs = `draggable="true" data-drag-key="${key}" data-drag-source="ship" data-drag-ship="${shipId}"`;
            // data-part-kind/-id: see renderStationStorage above — same reason, needed here too
            // since this is the function the hangar bay-inventory grid actually calls.
            // Compact shop bags drop pinned multi-cell poses — they fight 1×1 packing.
            const pinnedPos = compact ? null : (posMap[key] || (e.unit === 0 ? posMap[moveKey] : null));
            const html = `<button type="button" class="hs-storage-cell${isBp ? ' is-blueprint' : ''}${selected ? ' is-selected' : ''}${equipped ? ' is-equipped' : ''}${destFull ? ' is-dest-full' : ''}" ${action} ${dragAttrs} data-part-kind="${isBp ? 'blueprint' : meta.kind}" data-part-id="${isBp ? defId : meta.physId}" style="__SPAN__--pk-c:${meta.slotColor || meta.color}" ` +
                `data-ui-tip-compact data-ui-tip-head="${meta.label.replace(/"/g, '&quot;')}" ` +
                `data-ui-tip="${tip}" aria-label="${ariaLabel}"${selected ? ' aria-pressed="true"' : ''}>` +
                `${body}` +
                `${isBp && qty > 1 ? `<span class="hs-storage-cell-qty">×${qty}</span>` : ''}` +
                `</button>`;
            return { html, span, pos: pinnedPos };
        });
        if (this.supplyCellSpecs) cells.push(...this.supplyCellSpecs(profile, shipId));
        // Shop / trading-post bags may clamp hangar width to the vendor bag so
        // multi-slot parts still fit (rows grow) without spilling past DETAIL.
        if (opts.maxCols != null) {
            const maxCols = Math.max(1, opts.maxCols | 0);
            if (grid.cols > maxCols) {
                const used = cells.reduce((n, c) => n + c.span[0] * c.span[1], 0);
                const capacity = Math.max(grid.cols * grid.rows, used);
                grid = {
                    cols: maxCols,
                    rows: Math.max(grid.rows, Math.ceil(capacity / maxCols))
                };
            }
        }
        // Victory screen: grow rows so looted parts stay visible when the hangar
        // bay is already full (otherwise take looks like the item just vanished).
        if (opts.growToFit) {
            const used = cells.reduce((n, c) => n + c.span[0] * c.span[1], 0);
            const capacity = grid.cols * grid.rows;
            if (used > capacity) {
                grid = {
                    cols: grid.cols,
                    rows: Math.max(grid.rows, Math.ceil(used / Math.max(1, grid.cols)))
                };
            }
        }
        // opts.extraGridClass: the hangar bay-inventory grid (physical-item.js bayInventoryHtml)
        // calls this same function for its item set/positions/grid size — one source of truth —
        // and tags the result with its own class for CSS/selector hooks (.hs-pick-grid) that
        // don't apply to this function's own Station-tab callers.
        return this._storageGridHtml(cells, grid, `data-storage-target="ship" data-ship="${shipId}"`, opts.extraGridClass);
    },

    profileManagerShipStorageBuckets() {
        return (typeof profileManager !== 'undefined' && profileManager.SHIP_STORAGE_BUCKETS)
            ? profileManager.SHIP_STORAGE_BUCKETS
            : ['weapons', 'defenses', 'abilities', 'energy', 'blueprints'];
    },

    renderShopCategoryTabs() {
        return this.getAvailableShopCategories().map((id) => {
            const meta = this._shopCatMeta[id] || { label: id.toUpperCase() };
            const active = this.shopCategory === id;
            return `<button type="button" class="hs-shop-cat ${active ? 'active' : ''}" data-shop-cat="${id}" data-nav-item>` +
                `<span class="hs-chip-icon">${this.iconHtml(meta.icon, 32, 'hs-pixel')}</span>` +
                `<span>${meta.label}</span></button>`;
        }).join('');
    },

    catalogShipIds() {
        const starter = (typeof economyConfig !== 'undefined')
            ? economyConfig.starterShipId
            : 'player_scrap';
        const profile = this.getProfile();
        // A faction trading station in space sells the hulls of its own faction.
        const post = (typeof this.getVisitedTradingPost === 'function') ? this.getVisitedTradingPost() : null;
        const shopFaction = (post && post.factionStation && post.faction) ? post.faction : this.getShopFaction(profile);
        if (typeof shipConfigManager === 'undefined') {
            return ['player', 'player_interceptor', 'player_assault', 'player_heavy'];
        }
        return shipConfigManager.getTypeIds().filter((id) => {
            if (id === starter) return false;
            const cfg = shipConfigManager.getConfig(id);
            if (!cfg || cfg.custom) return false;
            if (typeof profileManager !== 'undefined' && profileManager.isShopFactionMatch) {
                return profileManager.isShopFactionMatch(cfg.faction, shopFaction);
            }
            return !cfg.faction || cfg.faction === shopFaction;
        });
    },

    catalogPartListings() {
        const post = this.getVisitedTradingPost();
        if (post) {
            return profileManager.getTradingPostStock(post).map((e) => ({
                kind: e.kind,
                id: e.id,
                name: String((e.item && e.item.name) || e.id).toUpperCase(),
                item: e.item,
                faction: e.faction
            }));
        }
        const list = [];
        const profile = this.getProfile();
        const shopFaction = this.getShopFaction(profile);
        const matchFaction = (item) => {
            if (typeof profileManager !== 'undefined' && profileManager.isShopFactionMatch) {
                return profileManager.isShopFactionMatch(item && item.faction, shopFaction);
            }
            const f = item && item.faction ? String(item.faction).toLowerCase() : '';
            return !f || f === shopFaction;
        };
        if (typeof weaponConfigManager !== 'undefined') {
            weaponConfigManager.getIds().forEach((id) => {
                const w = weaponConfigManager.getWeapon(id);
                if (!matchFaction(w)) return;
                list.push({
                    kind: 'weapon',
                    id: id,
                    name: String((w && w.name) || id).toUpperCase(),
                    item: w
                });
            });
        }
        if (typeof abilityConfigManager !== 'undefined') {
            const byCluster = abilityConfigManager.getIdsByCluster();
            (byCluster.defense || []).forEach((id) => {
                const a = abilityConfigManager.getAbility(id);
                if (!matchFaction(a)) return;
                list.push({
                    kind: 'defense',
                    id: id,
                    name: String((a && a.name) || id).toUpperCase(),
                    item: a
                });
            });
            ['mobility', 'offense', 'combat', 'core', 'other'].forEach((cluster) => {
                (byCluster[cluster] || []).forEach((id) => {
                    const a = abilityConfigManager.getAbility(id);
                    if (!a || a.cluster === 'defense') return;
                    if (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.isEnergyId
                        && shipLoadoutManager.isEnergyId(id)) {
                        return;
                    }
                    // Shop only charge upgrades + Kronax spike drive; skip ship-default fluff
                    const shopIds = {
                        charge_shot: 1,
                        overcharge_core: 1,
                        charge_drive: 1,
                        drive_charge_dampen: 1,
                        spike_drive: 1
                    };
                    if (!shopIds[id]) return;
                    if (!matchFaction(a)) return;
                    list.push({
                        kind: 'ability',
                        id: id,
                        name: String((a && a.name) || id).toUpperCase(),
                        item: a
                    });
                });
            });
            const energyCore = abilityConfigManager.getAbility('energy_core');
            if (energyCore && matchFaction(energyCore)) {
                list.push({
                    kind: 'energy',
                    id: 'energy_core',
                    name: String(energyCore.name || 'ENERGY CORE').toUpperCase(),
                    item: energyCore
                });
            }
        }
        return list;
    },

    renderShopShipRows(profile) {
        const wallet = profile.resources || {};
        let entries = this.catalogShipIds().map((id) => {
            const cfg = (typeof shipConfigManager !== 'undefined')
                ? shipConfigManager.getConfig(id)
                : null;
            const modelClass = this.shipModelClass(id, cfg);
            const cost = (typeof economyConfig !== 'undefined')
                ? economyConfig.getShopCost(cfg)
                : { scrap: 120 };
            return {
                id: id,
                name: this.shipName(id),
                modelClass: modelClass,
                tier: (cfg && cfg.tier != null) ? Number(cfg.tier) : 1,
                cost: cost,
                costTotal: this.costTotal(cost),
                owned: profile.ownedShipIds.indexOf(id) !== -1
            };
        });
        if (this.shopFilter && this.shopFilter !== 'all') {
            entries = entries.filter((e) => e.modelClass === this.shopFilter);
        }
        entries = this.sortShopEntries(entries);
        if (!entries.length) {
            return this.emptyHtml('hsShip', 'NO SHIPS MATCH FILTER');
        }
        return entries.map((e) => {
            const afford = this.canAffordCost(wallet, e.cost, profile);
            const action = e.owned
                ? '<span class="hs-muted hs-line-action">OWNED</span>'
                : `<button class="action-button hs-line-action" data-buy="${e.id}" ${afford ? '' : 'disabled'}>BUY</button>`;
            return `<div class="hs-line hs-shop-line">` +
                `<span class="hs-line-name">` +
                `<span class="hs-chip-icon">${this.iconHtml('hsShip', 32, 'hs-pixel')}</span>` +
                `<span class="hs-line-text">` +
                `<strong>${e.name}</strong>` +
                `<span class="hs-line-meta">${this.shipClassLabel(e.modelClass)} · T${e.tier} · ${this.factionTagHtml(this.shipFaction(e.id))}</span>` +
                `</span></span>` +
                `${this.renderCostGrid(e.cost, wallet, profile)}${action}</div>`;
        }).join('');
    },

    renderShopBlueprintRows(profile) {
        let entries = this.catalogPartListings().map((e) => {
            const key = e.kind + ':' + e.id;
            const cost = economyConfig.getBlueprintCost(e.kind, e.item);
            return {
                key: key,
                kind: e.kind,
                id: e.id,
                name: profileManager.getBlueprintName(key),
                faction: e.faction || (e.item && e.item.faction),
                cost: cost,
                costTotal: this.costTotal(cost),
                count: profile.blueprints[key] || 0
            };
        }).filter((e) => profileManager.parseBlueprintKey(e.key));
        if (this.shopFilter && this.shopFilter !== 'all') {
            entries = entries.filter((e) => e.kind === this.shopFilter);
        }
        entries = this.sortShopEntries(entries);
        if (!entries.length) {
            return this.emptyHtml('hsBlueprint', 'NO BLUEPRINTS MATCH FILTER');
        }
        const wallet = profile.resources || {};
        return entries.map((e) => {
            const stock = e.count > 0 ? ` ×${e.count}` : '';
            const afford = this.canAffordCost(wallet, e.cost, profile);
            return `<div class="hs-line hs-shop-line">` +
                `<span class="hs-line-name">` +
                `<span class="hs-chip-icon">${this.moduleIconHtml(e.kind, e.id, 32, 'hs-pixel')}</span>` +
                `<span class="hs-line-text">` +
                `<strong>BP: ${e.name}${stock}</strong>` +
                `<span class="hs-line-meta">${e.kind.toUpperCase()} · ${this.factionTagHtml(e.faction)}</span>` +
                `</span></span>` +
                `${this.renderCostGrid(e.cost, wallet, profile)}` +
                `<button class="action-button hs-line-action" data-buy-bp="${e.key}" ${afford ? '' : 'disabled'}>BUY</button></div>`;
        }).join('');
    },
});

// OPEN SKILL TREE under the stores leads to the vault branch: the nodes that raise those resource caps.
document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-upg-focus]') : null;
    if (!btn || typeof homeStationUI === 'undefined') return;
    const id = btn.getAttribute('data-upg-focus');
    homeStationUI.selectedUpgradeNode = id;
    homeStationUI.upgradeCluster = null;
    let tries = 0;
    const show = () => {
        const node = document.querySelector(`.hs-upg-node[data-upgrade-node="${id}"]`);
        if (!node) { if (++tries < 40) setTimeout(show, 50); return; }
        node.scrollIntoView({ block: 'center', inline: 'center' });
        node.classList.add('is-linked');
        if (homeStationUI.showUpgradeInDock) homeStationUI.showUpgradeInDock(node);
        setTimeout(() => node.classList.remove('is-linked'), 3000);
    };
    setTimeout(show, 0);
}, true);

// Ammo chamber upgrade button above the magazine.
document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ammo-up]');
    if (!b || b.disabled) return;
    const res = profileManager.buyAmmoUpgrade(b.getAttribute('data-ammo-up'));
    if (homeStationUI.showStatusToast) homeStationUI.showStatusToast(res.ok ? 'AMMO CHAMBER UPGRADED · L' + res.level : res.reason);
    if (res.ok) homeStationUI.createUI();
});
