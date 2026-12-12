"use strict";

// Supply items (js/core/profile-manager/supply.js) as storage-grid tiles.
extendClass(HomeStationUI, {
    supplyIconHtml(type) {
        const c = VF_SUPPLY[type].color;
        const art = type === 'ammo'
            ? '<path fill="#6d7a3a" d="M2 8h12v6H2z"/><path fill="#ffd24a" d="M3 4h2v6H3zM7 4h2v6H7zM11 4h2v6h-2z"/><path fill="#fff2a8" d="M3 2h2v2H3zM7 2h2v2H7zM11 2h2v2h-2z"/>'
            : '<path fill="#1d4a6e" d="M4 3h8v11H4z"/><path fill="#bfeaff" d="M6 1h4v2H6z"/><path fill="#4ac8ff" d="M9 4L5 9h2l-1 4 5-6H9z"/>';
        return `<svg viewBox="0 0 16 16" width="72%" height="72%" shape-rendering="crispEdges" aria-hidden="true" style="pointer-events:none;filter:drop-shadow(1px 0 0 #05060a) drop-shadow(-1px 0 0 #05060a) drop-shadow(0 1px 0 #05060a) drop-shadow(0 -1px 0 #05060a) drop-shadow(0 0 3px ${c})">${art}</svg>`;
    },

    /** Cell specs for the units in one hold (shipId null = station). */
    supplyCellSpecs(profile, shipId) {
        if (typeof profileManager === 'undefined' || !profileManager.getSupplyList) return [];
        if (profileManager.ammoChamber) profileManager.ammoChamber(shipId || (profileManager.getActiveShipId && profileManager.getActiveShipId()));
        const scope = shipId ? 'ship' : 'station';
        const posMap = profileManager.getStoragePosMap(profile, scope, shipId);
        return profileManager.getSupplyList(profile, shipId).filter((u) => u.type !== 'ammo' && VF_SUPPLY[u.type]).map((u) => {
            const def = VF_SUPPLY[u.type];
            const key = 'supply:' + u.type + '#' + u.id;
            return {
                span: [1, 1],
                pos: posMap[key] || null,
                html: `<button type="button" class="hs-storage-cell is-supply" data-supply="${u.type}#${u.id}" data-drag-key="${key}" data-drag-source="${scope}" data-drag-ship="${shipId || ''}" draggable="false" ` +
                    `style="__SPAN__--pk-c:${def.color};display:flex;align-items:center;justify-content:center" data-ui-tip-compact data-ui-tip-head="${def.name}" ` +
                    `data-ui-tip="${def.tip}\nRIGHT-CLICK · SELL +${def.sell}c" aria-label="${def.name}">${this.supplyIconHtml(u.type)}</button>`
            };
        });
    },

    sellSupplyCell(cell) {
        const res = profileManager.sellSupply(cell.getAttribute('data-supply'), cell.getAttribute('data-drag-ship') || null);
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice(res.ok ? 'SOLD +' + res.credits + 'c' : res.reason);
        }
        if (cell.closest('#victoryOverlay') && this._supplyVictoryRefresh) this._supplyVictoryRefresh();
        else if (this.createUI) this.createUI();
    }
});

// Supply can't be equipped, so right-click sells it (capture: runs before the equip handlers).
document.addEventListener('pointerdown', (e) => {
    const cell = e.button === 2 && e.target.closest ? e.target.closest('.hs-storage-cell[data-supply]') : null;
    if (!cell || typeof homeStationUI === 'undefined') return;
    e.preventDefault();
    e.stopPropagation();
    homeStationUI.sellSupplyCell(cell);
}, true);
document.addEventListener('contextmenu', (e) => {
    if (e.target.closest && e.target.closest('.hs-storage-cell[data-supply]')) e.preventDefault();
}, true);

// Hovering a part marks every other part of the same kind: green + = better than the hovered one, red − = worse.
const partCompare = {
    bucket: { weapon: 'weapons', defense: 'defenses', ability: 'abilities', energy: 'energy' },
    /** Weapons: damage per second; everything else: trade value. Each upgrade level adds 10%. */
    score(kind, id) {
        const pm = typeof profileManager !== 'undefined' ? profileManager : null;
        if (!pm || !this.bucket[kind]) return 0;
        const defId = pm.partDefId ? pm.partDefId(id) : id;
        const w = kind === 'weapon' && typeof weaponConfigManager !== 'undefined' ? weaponConfigManager.getWeapon(defId) : null;
        const base = w ? w.damage * (w.bulletCount || 1) * 1000 / Math.max(1, w.cooldown) : pm.getPartSellValue(kind, defId);
        const level = pm.getItemUpgradeLevel ? pm.getItemUpgradeLevel(this.bucket[kind], id, pm.getActiveProfile()) || 0 : 0;
        return base * (1 + 0.1 * level);
    },
    clear() {
        document.querySelectorAll('.hs-cmp-badge').forEach((b) => b.remove());
        this.cell = null;
    },
    show(cell) {
        this.clear();
        this.cell = cell;
        const kind = cell.getAttribute('data-part-kind');
        const mine = this.score(kind, cell.getAttribute('data-part-id'));
        if (!mine) return;
        document.querySelectorAll(`.hs-storage-cell[data-part-kind="${kind}"][data-part-id]`).forEach((other) => {
            const theirs = other === cell ? 0 : this.score(kind, other.getAttribute('data-part-id'));
            if (!theirs || Math.abs(theirs - mine) < mine * 0.01) return;
            const badge = document.createElement('span');
            badge.className = 'hs-cmp-badge ' + (theirs > mine ? 'is-better' : 'is-worse');
            badge.setAttribute('aria-hidden', 'true');
            badge.textContent = theirs > mine ? '+' : '−';
            other.appendChild(badge);
        });
    }
};
document.addEventListener('pointerover', (e) => {
    const cell = e.target.closest ? e.target.closest('.hs-storage-cell[data-part-kind][data-part-id]') : null;
    if (cell === (partCompare.cell || null)) return;
    if (cell) partCompare.show(cell);
    else partCompare.clear();
});
document.addEventListener('pointerdown', () => partCompare.clear(), true);
