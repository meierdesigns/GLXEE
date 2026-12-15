"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    /** Cargo teleport, station upgrade tree, unlocks, purchases and crafting. */
    bindStationEvents() {
        if (this.overlay && this.overlay.id !== 'vf-trading-post-shop') {
            this.overlay.querySelectorAll('[data-buy-supply="ammo"]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const res = profileManager.buySupply('ammo', btn.getAttribute('data-ammo-ship') || null);
                    this.playButtonResult(btn, !!res.ok, res.ok ? 'AMMO CHAMBER +' + res.added : (res.reason || 'FAILED'));
                    if (res.ok) this.createUI();
                });
            });
        }
        // Ship thumb opens the anatomy modal (same as the EDIT ANATOMY badge).
        this.overlay.querySelectorAll('[data-open-anatomy-modal]').forEach((el) => {
            const open = (e) => {
                if (e.target && e.target.closest && e.target.closest('[data-open-hangar]')) return;
                if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                this.openShipAnatomyModal(el.getAttribute('data-open-anatomy-modal'));
            };
            el.addEventListener('click', open);
            el.addEventListener('keydown', open);
        });
        const teleport = this.overlay.querySelector('#hsTeleport');
        if (teleport) {
            teleport.addEventListener('click', () => {
                if (typeof profileManager === 'undefined') return;
                if (!profileManager.hasCargo()) {
                    this.playButtonResult(teleport, false, 'CARGO EMPTY');
                    return;
                }
                const moved = profileManager.teleportCargoToStation();
                if (!moved) {
                    this.playButtonResult(teleport, false, 'STATION FULL — UPGRADE STORAGE');
                    return;
                }
                if (profileManager.hasCargo()) {
                    this.playButtonResult(teleport, true, 'PARTIAL TELEPORT — STORAGE FULL');
                } else {
                    this.playButtonResult(teleport, true, 'CARGO TELEPORTED TO STATION');
                }
            });
        }

        this.overlay.querySelectorAll('[data-upgrade-node]').forEach((btn) => {
            btn.addEventListener('click', (ev) => {
                const id = btn.getAttribute('data-upgrade-node');
                this.selectedUpgradeNode = id;
                if (btn.hasAttribute('data-upgrade')) {
                    return;
                }
                ev.preventDefault();
                const node = (typeof economyConfig !== 'undefined')
                    ? economyConfig.getStationUpgradeNode(id)
                    : null;
                if (!node) return;
                const profile = this.getProfile();
                const level = profileManager.getStationUpgradeLevel(id, profile);
                if (level >= node.maxLevel) {
                    this.playButtonResult(btn, true, node.label + ' · MAX');
                    return;
                }
                const check = profileManager.canUnlockStationUpgrade(id, profile);
                if (check.reason === 'LOCKED') {
                    const req = economyConfig.getStationUpgradeNode(node.requires);
                    const reqName = req ? req.label : String(node.requires || '').toUpperCase();
                    this.playButtonResult(btn, false, 'REQ ' + reqName + ' L' + (node.requireLevel || 1));
                } else if (check.reason === 'RESOURCES') {
                    const cost = check.cost || economyConfig.getStationUpgradeCost(id, level + 1);
                    this.openResourceBuyModal({
                        title: node.label + ' · L' + (level + 1),
                        cost: cost,
                        action: { type: 'station-upgrade', id: id }
                    });
                } else {
                    this.playButtonResult(btn, false, check.reason || node.label);
                }
            });
        });
        this.bindUpgradeTipEvents();

        this.overlay.querySelectorAll('[data-upgrade]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-upgrade');
                this.selectedUpgradeNode = id;
                const res = profileManager.buyStationUpgrade(id);
                if (res.ok) {
                    const node = (typeof economyConfig !== 'undefined')
                        ? economyConfig.getStationUpgradeNode(id)
                        : null;
                    const label = node ? node.label : String(id || '').toUpperCase();
                    this.playButtonResult(btn, true, 'UPGRADED: ' + label + ' L' + res.level);
                } else if (res.reason === 'RESOURCES') {
                    const profile = this.getProfile();
                    const node = (typeof economyConfig !== 'undefined')
                        ? economyConfig.getStationUpgradeNode(id)
                        : null;
                    const level = profileManager.getStationUpgradeLevel(id, profile);
                    const cost = (typeof economyConfig !== 'undefined')
                        ? economyConfig.getStationUpgradeCost(id, level + 1)
                        : null;
                    this.openResourceBuyModal({
                        title: (node ? node.label : String(id || '').toUpperCase()) + ' · L' + (level + 1),
                        cost: cost,
                        action: { type: 'station-upgrade', id: id }
                    });
                } else {
                    this.playButtonResult(btn, false, res.reason || 'FAILED');
                }
            });
        });

        this.overlay.querySelectorAll('[data-buy]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-buy');
                const post = (typeof this.getVisitedTradingPost === 'function') ? this.getVisitedTradingPost() : null;
                const res = profileManager.buyShip(id, (post && post.factionStation && post.faction) ? post.faction : null);
                this.playButtonResult(btn, !!res.ok, res.ok ? ('PURCHASED: ' + this.shipName(id)) : (res.reason || 'FAILED'));
            });
        });

        this.overlay.querySelectorAll('[data-buy-bp]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-buy-bp');
                const res = profileManager.buyBlueprint(id);
                this.playButtonResult(btn, !!res.ok, res.ok ? ('BLUEPRINT: ' + profileManager.getBlueprintName(id)) : (res.reason || 'FAILED'));
            });
        });

        this.overlay.querySelectorAll('[data-buy-part]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const raw = btn.getAttribute('data-buy-part') || '';
                const sep = raw.indexOf(':');
                const kind = sep === -1 ? '' : raw.slice(0, sep);
                const id = sep === -1 ? raw : raw.slice(sep + 1);
                const res = profileManager.buyPart(kind, id, this.visitPostId || null);
                this.playButtonResult(btn, !!res.ok, res.ok ? ('PART: ' + id.toUpperCase()) : (res.reason || 'FAILED'));
            });
        });

        this.overlay.querySelectorAll('[data-buy-portal]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const gid = btn.getAttribute('data-buy-portal');
                const res = profileManager.buyPortal(gid);
                if (res.ok) {
                    const name = String(gid).replace(/_/g, ' ').toUpperCase();
                    this.playButtonResult(btn, true, 'PORTAL BOUGHT: ' + name + ' · INSTALL IN TRAVEL');
                } else if (res.reason === 'UNKNOWN FACTION') {
                    this.playButtonResult(btn, false, 'MEET THIS FACTION IN COMBAT FIRST');
                } else if (res.reason === 'IN INVENTORY') {
                    this.playButtonResult(btn, false, 'ALREADY IN INVENTORY — INSTALL IN TRAVEL');
                } else {
                    this.playButtonResult(btn, false, res.reason || 'FAILED');
                }
            });
        });

        this.overlay.querySelectorAll('[data-craft]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-craft');
                // Using a blueprint tile from storage opens the crafting section (its row highlighted) instead of crafting blindly.
                if (btn.classList.contains('hs-storage-cell')) {
                    if (this.tab === 'menu') { this.unmountMenuTab(); this._menuOpts = null; this._prevTab = null; }
                    this.tab = 'craft';
                    this._craftFocus = id;
                    this._resBuyModal = null;
                    this.statusMsg = '';
                    this.focusIndex = 0;
                    this._navLevel = 'tabs';
                    if (this.persistTab) this.persistTab();
                    this.createUI();
                    const row = this.overlay && this.overlay.querySelector('.hs-craft-line.is-focus');
                    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center' });
                    this._craftFocus = null;
                    return;
                }
                const res = profileManager.craftBlueprint(id);
                this.playButtonResult(btn, !!res.ok, res.ok ? ('CRAFTED: ' + profileManager.getBlueprintName(id)) : (res.reason || 'FAILED'));
            });
        });

        this.overlay.querySelectorAll('[data-move-to-ship]').forEach((btn) => {
            if (btn.closest('.hs-bay-inv')) return; // hangar bay inventory: physical-item.js owns its clicks/drag
            btn.addEventListener('click', (e) => {
                // A right-click on a <button> still fires a trailing 'click' (button 2) as the
                // browser's own activation behavior, after contextmenu resolves — not just the
                // pointerdown/contextmenu pair bindStorageEquipContextMenu reacts to, so this
                // button-2 click must be rejected here too, or it runs this move instead.
                if (e.button !== 0) return;
                const raw = btn.getAttribute('data-move-to-ship') || '';
                const sep = raw.indexOf(':');
                const bucket = sep === -1 ? '' : raw.slice(0, sep);
                const id = sep === -1 ? raw : raw.slice(sep + 1);
                const shipId = btn.getAttribute('data-ship');
                if (!shipId) {
                    this.playButtonResult(btn, false, 'NO ACTIVE SHIP');
                    return;
                }
                if (!this._shipHasRoomFor(shipId, bucket, id)) {
                    this.playButtonResult(btn, false, 'NO ROOM IN SHIP INVENTORY');
                    return;
                }
                const profile = this.getProfile();
                const res = this._transferStorageItemPreservingLayout(profile, 'station', null, 'ship', shipId, bucket, id);
                this.playButtonResult(btn, !!res.ok, res.ok ? 'MOVED TO SHIP STORAGE' : (res.reason || 'FAILED'));
                if (res.ok) this.createUI();
            });
        });

        this.overlay.querySelectorAll('[data-move-to-station]').forEach((btn) => {
            if (btn.closest('.hs-bay-inv')) return; // hangar bay inventory: physical-item.js owns its clicks/drag
            btn.addEventListener('click', (e) => {
                if (e.button !== 0) return; // see the data-move-to-ship handler above
                const raw = btn.getAttribute('data-move-to-station') || '';
                const sep = raw.indexOf(':');
                const bucket = sep === -1 ? '' : raw.slice(0, sep);
                const id = sep === -1 ? raw : raw.slice(sep + 1);
                const shipId = btn.getAttribute('data-ship');
                const profile = this.getProfile();
                const res = this._transferStorageItemPreservingLayout(profile, 'ship', shipId, 'station', null, bucket, id);
                this.playButtonResult(btn, !!res.ok, res.ok ? 'MOVED TO STATION STORAGE' : (res.reason || 'FAILED'));
                if (res.ok) this.createUI();
            });
        });

        this.bindStorageDragAndDrop();
        this.bindStorageEquipContextMenu();
    },

    /** Right-click a part cell in a ship's OWN storage grid (station tab, not the hangar page):
     *  equips it into a free, fitting slot, or unequips it if it's already installed. Never
     *  swaps into an occupied slot and never moves the part between storages. The hangar's own
     *  bay-inventory grid has a similar gesture in physical-item.js, but goes through DOM hangar
     *  slot elements that only exist while the hangar page is open; this grid has none, so it
     *  drives shipLoadoutManager directly from the cell's own data-ship/data-part-kind/-id.
     *  Bound on 'pointerdown' (button 2), not 'contextmenu'/'click': a <button>'s right-click can
     *  fire a trailing synthetic 'click' as its platform default action, which would run the
     *  data-move-to-ship/-station handler bound on this same cell and move it between storages
     *  instead — acting immediately on pointerdown and stopping it there never gives that a chance to fire. */
    bindStorageEquipContextMenu() {
        // Scoped to [data-storage-target="ship"], not just [data-ship]: STATION storage cells
        // carry a data-ship attribute too (the ship a data-move-to-ship click would file it to),
        // which is a different ship than "the ship this part is stored/equipped on" — matching
        // on data-ship alone equipped station items onto the active ship by mistake, making them
        // vanish from the station grid (now equipped elsewhere) with no visible slot to land on.
        this.overlay.querySelectorAll('.hs-storage-grid[data-storage-target="ship"] .hs-storage-cell[data-part-id][data-ship]').forEach((cell) => {
            if (cell.closest('.hs-bay-inv')) return; // physical-item.js already binds these
            cell.addEventListener('contextmenu', (e) => e.preventDefault());
            cell.addEventListener('pointerdown', (e) => {
                if (e.button !== 2) return;
                e.preventDefault();
                e.stopPropagation();
                this._ctxPt = [e.clientX, e.clientY];
                this._capStackT = performance.now();   // the trailing contextmenu must not pack the slot that is empty after this
                this._equipFromStorageCell(cell);
            });
        });
        // Right-click a part sitting in a hull slot: take it out onto the next free non-slot tile.
        this.overlay.querySelectorAll('.hs-storage-grid[data-storage-target="ship"] .hs-storage-cell.is-ship-slot.is-equipped[data-part-id]').forEach((cell) => {
            if (cell.closest('.hs-bay-inv')) return;
            cell.addEventListener('contextmenu', (e) => e.preventDefault());
            cell.addEventListener('pointerdown', (e) => {
                if (e.button !== 2) return;
                e.preventDefault();
                e.stopPropagation();
                this._ctxPt = [e.clientX, e.clientY];
                this._capStackT = performance.now();   // the trailing contextmenu must not pack the slot that is empty after this
                const shipId = cell.getAttribute('data-drag-ship') || (cell.closest('.hs-storage-grid') || {}).getAttribute('data-ship');
                this._applyStorageSlotChoice(shipId, cell.getAttribute('data-part-kind'),
                    Number(cell.getAttribute('data-slot-index')), '', cell, cell.getAttribute('data-part-id'));
            });
        });
    },

    _equipFromStorageCell(cell) {
        if (typeof shipLoadoutManager === 'undefined') return;
        const kind = cell.getAttribute('data-part-kind');
        const id = cell.getAttribute('data-part-id');
        const shipId = cell.getAttribute('data-ship');
        if (!kind || kind === 'blueprint' || !id || !shipId) return;
        const slm = shipLoadoutManager;
        const key = slm.kindToLoadoutKey(kind);
        const caps = slm.getSlotCaps(shipId, slm.resolveModelClass(shipId));
        const cap = key === 'weapons' ? slm.weaponMountSlots(caps.weapons) : Math.max(0, Number(caps[key]) || 0);
        const L = slm.getLoadout(shipId);
        const list = slm.getSlotList(L, kind);
        // Prefer the clicked tile's own slot (several copies of one part may sit in several slots).
        const own = cell.hasAttribute('data-slot-index') ? Number(cell.getAttribute('data-slot-index')) : -1;
        const at = (own >= 0 && list[own] === id) ? own : list.indexOf(id);
        // Only the slotted copy itself unequips; a loose cargo copy of the same part never does.
        if (at !== -1 && cell.classList.contains('is-equipped')) { this._applyStorageSlotChoice(shipId, kind, at, '', cell, id); return; }
        const fits = (i) => !slm.partFitsSlot || slm.partFitsSlot(shipId, kind, id, i).ok;
        let target = -1;
        // Slots swallowed by a merge / capsule stack are not on the grid: a part put there would vanish.
        const gone = (i) => !!(slm.isSlotAbsorbed && slm.isSlotAbsorbed(shipId, kind, i));
        const pill = (i) => !!((slm.isSlotPacked && slm.isSlotPacked(shipId, kind, i)) || (slm.isSlotPackedStack && slm.isSlotPackedStack(shipId, kind, i)));
        for (let i = 0; i < cap; i++) { if (!(list[i] || null) && !gone(i) && !pill(i) && fits(i)) { target = i; break; } }
        // No open slot: unpack a single pill (stacks stay as they are).
        for (let i = 0; target === -1 && i < cap; i++) {
            if ((list[i] || null) || gone(i) || (slm.isSlotPackedStack && slm.isSlotPackedStack(shipId, kind, i)) || !pill(i)) continue;
            slm.setSlotPacked(shipId, kind, i, false);
            if (fits(i)) target = i; else slm.setSlotPacked(shipId, kind, i, true);
        }
        // No free slot: leave everything as it is (no swapping).
        if (target === -1) { this.playButtonResult(cell, false, 'NO FREE ' + kind.toUpperCase() + ' SLOT'); return; }
        this._applyStorageSlotChoice(shipId, kind, target, id, cell);
    },

    /** Small "denied" marker next to the cursor (right-click unslot refused). */
    _showDeniedAtCursor() {
        const pt = this._ctxPt || [0, 0];
        const el = document.createElement('div');
        el.className = 'hs-cursor-denied';
        el.setAttribute('aria-hidden', 'true');
        el.style.left = pt[0] + 'px';
        el.style.top = pt[1] + 'px';
        document.body.appendChild(el);
        setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 700);
    },

    /** Free cells left in the ship's base storage grid (DOM-measured; null = unknown). */
    /**
     * After a slot change (equip / unequip / move between slots): nothing may move. Everything keeps the tile it had
     * (`lay` = layout read BEFORE the change); slots that shrank take their new footprint, and a slot that was freed by
     * a smaller part goes right below (else beside) its host — or, with no room there, to the first free tile.
     * Writes the pins; the caller re-renders afterwards.
     */
    _pinAfterSlotChange(shipId, lay, grid) {
        try {
            const slm = shipLoadoutManager;
            if (!lay || !grid || typeof profileManager === 'undefined') return;
            const prof = this.getProfile();
            const ent = prof && prof.shipUpgrades && prof.shipUpgrades[String(shipId)];
            const near = (ent && ent.slotNear) || {};
            const cols = Number(grid.getAttribute('data-inv-cols')) || 4, rows = Number(grid.getAttribute('data-inv-rows')) || 2;
            const spanOf = (lv) => [[1, 1], [1, 2], [2, 2]][Math.max(0, Math.min(2, lv | 0))];
            const box = {};
            Object.keys(lay).forEach((k) => { box[k] = { col: lay[k].col, row: lay[k].row, w: lay[k].w, h: lay[k].h }; });
            // Slots that changed size keep their top-left tile with the new footprint (packed capsules stay 1x1).
            Object.keys(box).forEach((k) => {
                const m = /^slot:(\w+):(\d+)$/.exec(k);
                if (!m) return;
                const idx = Number(m[2]);
                if (slm.isSlotPacked(shipId, m[1], idx) || slm.isSlotPackedStack(shipId, m[1], idx)) { box[k].w = 1; box[k].h = 1; return; }
                const sp = spanOf((slm.getSlotEffectiveSizeLevel || slm.getSlotSizeLevel).call(slm, shipId, m[1], idx));
                box[k].w = sp[0]; box[k].h = sp[1];
                // Shrunk under a drop: keep the tile the part was dragged onto, not the top one.
                const d = this._dropTile, o = lay[k];
                if (d && d.key === k) {
                    box[k].col = Math.min(Math.max(o.col, d.col - sp[0] + 1), o.col + o.w - sp[0]);
                    box[k].row = Math.min(Math.max(o.row, d.row - sp[1] + 1), o.row + o.h - sp[1]);
                }
            });
            const taken = (c, r, w, h, skip) => c < 1 || r < 1 || c + w - 1 > cols || r + h - 1 > rows
                || Object.keys(box).some((k) => k !== skip && c < box[k].col + box[k].w && box[k].col < c + w && r < box[k].row + box[k].h && box[k].row < r + h);
            // Biggest freed slot first: cut from an L, the M needs the free column before the S takes a tile.
            const sizeOf = (nm) => { const m = /^(\w+):(\d+)$/.exec(nm); return m ? (slm.getSlotEffectiveSizeLevel || slm.getSlotSizeLevel).call(slm, shipId, m[1], Number(m[2])) : 0; };
            Object.keys(near).sort((a, b) => sizeOf(b) - sizeOf(a)).forEach((slotNm) => {
                const sk = 'slot:' + slotNm, hk = 'slot:' + near[slotNm];
                if (box[sk] || !box[hk]) return;   // not freed now / host unknown
                const m = /^(\w+):(\d+)$/.exec(slotNm);
                const sp = spanOf(m ? (slm.getSlotEffectiveSizeLevel || slm.getSlotSizeLevel).call(slm, shipId, m[1], Number(m[2])) : 0);
                const h = box[hk];
                let spot = null;
                // The tiles the host just gave up come first.
                const was = lay[hk];
                for (let r = was.row; r < was.row + was.h && !spot; r++) for (let c = was.col; c < was.col + was.w && !spot; c++) if (!taken(c, r, sp[0], sp[1])) spot = [c, r];
                if (!spot) [[h.col, h.row + h.h], [h.col + h.w, h.row]].some((c) => { if (!taken(c[0], c[1], sp[0], sp[1])) { spot = c; return true; } return false; });
                for (let r = 1; r <= rows && !spot; r++) for (let c = 1; c <= cols && !spot; c++) if (!taken(c, r, sp[0], sp[1])) spot = [c, r];
                if (spot) { box[sk] = { col: spot[0], row: spot[1], w: sp[0], h: sp[1] }; delete near[slotNm]; }
            });
            const pos = {};
            Object.keys(box).forEach((k) => { pos[k] = [box[k].col, box[k].row]; });
            if (this._dropPin) pos[this._dropPin.key] = [this._dropPin.col, this._dropPin.row];
            profileManager.freezeStoragePositions(prof, 'ship', shipId, pos);
        } catch (e) { /* never block the change itself */ }
    },

    /** True when the ship's inventory grid (as shown) has a free rectangle for this item. The grid size is fixed by the hull,
     *  so a move that doesn't fit must be refused instead of growing the grid. Unknown (grid not rendered) → allowed. */
    _shipHasRoomFor(shipId, bucket, id) {
        const grid = this._storageGridEl ? this._storageGridEl('ship', shipId) : null;
        if (!grid) return true;
        let cols = Number(grid.getAttribute('data-inv-cols')) || 0, rows = Number(grid.getAttribute('data-inv-rows')) || 0;
        if (!cols || !rows) return true;
        // Only the hull's own inventory counts: rows a render added on top of it are not real room.
        const base = this._storageGrid ? this._storageGrid(shipId) : null;
        if (base) { cols = Math.min(cols, Math.max(base.cols || 4, 4)); rows = Math.min(rows, Math.max(base.rows || 2, 2)); }
        const span = this._storageItemSpan ? this._storageItemSpan(bucket, id) : [1, 1];
        const w = span[0] || 1, h = span[1] || 1;
        const lay = this._readStorageLayout(grid);
        const hit = (c, r) => Object.keys(lay).some((k) => c < lay[k].col + lay[k].w && lay[k].col < c + w && r < lay[k].row + lay[k].h && lay[k].row < r + h);
        for (let r = 1; r + h - 1 <= rows; r++) for (let c = 1; c + w - 1 <= cols; c++) if (!hit(c, r)) return true;
        return false;
    },

    _shipGridFreeCells(shipId, sourceEl) {
        const grid = sourceEl && sourceEl.closest ? sourceEl.closest('.hs-storage-grid[data-storage-target="ship"]') : null;
        if (!grid) return null;
        const base = this._storageGrid ? this._storageGrid(shipId) : null;
        if (!base) return null;
        const cs = parseFloat(grid.style.getPropertyValue('--cs')) || 0;
        const gap = parseFloat(grid.style.getPropertyValue('--hs-gap')) || 0;
        if (!cs) return null;
        let used = 0;
        // Padding tiles (.hs-storage-cell-empty) ARE the free cells — never count them as used.
        grid.querySelectorAll('.hs-storage-cell:not(.hs-storage-cell-empty)').forEach((c) => {
            const w = Math.max(1, Math.round((c.offsetWidth + gap) / (cs + gap)));
            const h = Math.max(1, Math.round((c.offsetHeight + gap) / (cs + gap)));
            used += w * h;
        });
        // The bay grid can be taller than the base grid (hull-slot tiles add rows): trust the
        // rendered dimensions, never the smaller base size.
        const dc = Number(grid.getAttribute('data-inv-cols')) || 0;
        const dr = Number(grid.getAttribute('data-inv-rows')) || 0;
        const cols = Math.max(base.cols || 4, 4, dc);
        const rows = Math.max(base.rows || 2, 2, dr);
        return cols * rows - used;
    },

    /** Why a part could not go into a slot, in words. */
    slotFailText(res, shipId, kind, moduleId, slotIndex) {
        const slm = shipLoadoutManager;
        const part = moduleId ? this.hangarModuleLabel(moduleId) : 'THIS PART';
        const cfg = typeof shipConfigManager !== 'undefined' ? shipConfigManager.getConfig(shipId) : null;
        const ship = String((cfg && (cfg.name || cfg.label)) || 'THIS SHIP').toUpperCase();
        const texts = {
            'NOT USABLE ON THIS SHIP': part + ' CAN\'T BE MOUNTED ON ' + ship,
            NEED_WEAPON: 'NEED AT LEAST ONE WEAPON',
            NEED_ENERGY: 'NEED AN ENERGY CORE',
            NEED_CHARGE_SHOT: part + ' NEEDS CHARGE SHOT FIRST',
            NEED_CHARGE_DRIVE: part + ' NEEDS CHARGE DRIVE FIRST',
            NO_SLOT: ship + ' HAS NO ' + String(kind).toUpperCase() + ' SLOT',
            AREA_OFF: 'THE SHIP AREA OF THIS SLOT IS SWITCHED OFF',
            'SLOT MERGED': 'THIS SLOT IS MERGED INTO ANOTHER SLOT',
            FULL: 'ALL ' + String(kind).toUpperCase() + ' SLOTS ARE FULL',
            INVALID: 'NOT A VALID PART FOR A ' + String(kind).toUpperCase() + ' SLOT'
        };
        if (res.reason === 'TOO_BIG') {
            const split = slm.isSplitSlot && slm.isSplitSlot(shipId, kind, slotIndex);
            return part + ' (' + slm.slotSizeLabel(res.need) + ') DOESN\'T FIT · SLOT IS ' + slm.slotSizeLabel(res.have)
                + (split ? ' (SPLIT) · MOVE IT TO THE CENTRE OR UPGRADE THE SLOT' : ' · UPGRADE THE SLOT');
        }
        return texts[res.reason] || (part + ' NOT MOUNTED · ' + String(res.reason || 'UNKNOWN REASON'));
    },

    _applyStorageSlotChoice(shipId, kind, slotIndex, moduleId, sourceEl, clearedId, toStationDirect) {
        let sendToStation = false;
        // Pin everything where it is now, so the re-render after equipping / unequipping can't re-sort the grid.
        try {
            const gEl = sourceEl && sourceEl.closest ? sourceEl.closest('.hs-storage-grid[data-storage-target="ship"]') : null;
            if (gEl && !gEl.closest('.hs-bay-inv')) { this._freezeGridLayout(gEl, 'ship', shipId); this._slotChangeLay = { grid: gEl, lay: this._readStorageLayout(gEl) }; }
            else this._slotChangeLay = null;
        } catch (e) { this._slotChangeLay = null; }
        // toStationDirect: the part is being dragged straight to the station, so the ship's own free room is irrelevant.
        if (!moduleId && clearedId && !toStationDirect && typeof profileManager !== 'undefined') {
            const profile0 = this.getProfile ? this.getProfile() : null;
            const bucket0 = shipLoadoutManager.kindToLoadoutKey(kind);
            // Room = a free rectangle for the part inside the hull's own inventory (never an extra row).
            const noRoom = !this._shipHasRoomFor(shipId, bucket0, clearedId);
            if (profile0 && noRoom) {
                // No room on the ship: the part stays in its slot (dragging it straight to the station is the way out).
                this.playButtonResult(sourceEl, false, 'NO ROOM TO UNSLOT');
                this._showDeniedAtCursor();
                return;
            }
        }
        const L = shipLoadoutManager.getLoadout(shipId);
        const key = shipLoadoutManager.kindToLoadoutKey(kind);
        const list = shipLoadoutManager.getSlotList(L, kind);
        const prevId = list[slotIndex] || null;
        const replacedId = (moduleId && prevId && prevId !== moduleId) ? prevId : null;
        const res = shipLoadoutManager.setSlotModule(shipId, kind, slotIndex, moduleId);
        if (!res.ok) {
            const msg = this.slotFailText(res, shipId, kind, moduleId, slotIndex);
            if (sourceEl) this.playButtonResult(sourceEl, false, msg);
            if (this.showStatusToast) this.showStatusToast(msg);
            return;
        }
        const profile = this.getProfile ? this.getProfile() : null;
        if (typeof shipConfigManager !== 'undefined' && profile && profile.activeShipId === shipId) {
            shipConfigManager.applyToRuntime(shipId);
        }
        if (this._slotChangeLay) { this._pinAfterSlotChange(shipId, this._slotChangeLay.lay, this._slotChangeLay.grid); this._slotChangeLay = null; }
        if (profile && typeof profileManager !== 'undefined') {
            const bucket = shipLoadoutManager.kindToLoadoutKey(kind);
            const backId = (!moduleId && clearedId) ? clearedId : replacedId;
            if (backId && profileManager.fileUnequippedPart) {
                profileManager.fileUnequippedPart(profile, shipId, bucket, backId);
            }
            if (moduleId && profileManager.consumeFiledPart) {
                profileManager.consumeFiledPart(profile, shipId, bucket, moduleId);
            }
        }
        // Never let an unequipped part vanish: it must be visible in this ship's storage afterwards.
        if (profile && !moduleId && clearedId && profileManager.getShipStorageQty(profile, shipId, shipLoadoutManager.kindToLoadoutKey(kind), clearedId) <= 0) {
            profileManager.fileUnequippedPart(profile, shipId, shipLoadoutManager.kindToLoadoutKey(kind), clearedId);
        }
        if (sendToStation && profile) {
            const mv = profileManager.moveToStationStorage(profile, shipId, shipLoadoutManager.kindToLoadoutKey(kind), clearedId, 1);
            if (mv && mv.ok) {
                this.playButtonResult(sourceEl, true, 'MOVED TO STATION STORAGE');
                this.createUI();
                return;
            }
        }
        const label = moduleId ? (this.hangarModuleLabel(moduleId) + ' EQUIPPED') : 'SLOT CLEARED';
        this.playButtonResult(sourceEl, true, label);
        this.createUI();
    },

    /** Drag-and-drop for the station/ship storage grids: drag an item cell onto the other
     *  storage's grid to move it there (same transfer the move-to-ship/move-to-station buttons do).
     *  Pointer-based, not native HTML5 DnD (same reasoning as the hangar PARTS list: native drag
     *  doesn't reliably fire dragover/drop in this app shell — only the icon follows the cursor). */
    bindStorageDragAndDrop() {
        // The hangar bay-inventory grid (physical-item.js bayInventoryHtml) renders this exact
        // same renderShipStorage() markup for its own item set/positions, but its cells need
        // the hangar's own drag engine (startHangarPartDrag — equips onto a ship slot when
        // dropped on one, falls back to physicalItem.dropInGrid otherwise), not this one.
        // Binding both here would double-attach a pointerdown handler to the same cell.
        this.overlay.querySelectorAll('.hs-storage-cell[data-drag-key]').forEach((cell) => {
            if (cell.closest('.hs-bay-inv')) return;
            // Empty hull slots (single, packed capsule, stack, open capsule slot) are dragged by the hangar drag engine
            // (physical-item.js document pointerdown → startHangarPartDrag → dropInGrid): never bind a second engine here.
            if (cell.classList.contains('is-ship-slot') && !cell.classList.contains('is-equipped')) return;
            cell.setAttribute('draggable', 'false');
            cell.addEventListener('dragstart', (e) => e.preventDefault());
            cell.addEventListener('pointerdown', (ev) => this._storageDragStart(ev, cell));
        });
    },

    _storageDragStart(downEv, cell) {
        if (downEv.button !== undefined && downEv.button !== 0) return;
        const key = cell.getAttribute('data-drag-key') || '';
        const source = cell.getAttribute('data-drag-source') || '';
        const shipId = cell.getAttribute('data-drag-ship') || '';
        if (!key) return;
        const startX = downEv.clientX, startY = downEv.clientY;
        const THRESH = 6;
        let dragging = false;
        let ghost = null;
        const clearDropMarks = () => this.overlay.querySelectorAll('.hs-storage-grid.is-drag-over')
            .forEach((g) => g.classList.remove('is-drag-over'));
        const gridAt = (x, y) => {
            const el = document.elementFromPoint(x, y);
            return el && el.closest ? el.closest('.hs-storage-grid[data-storage-target]') : null;
        };
        // Dragged item's own footprint in grid cells (read off its own "grid-column: span W;
        // grid-row: span H;" inline style — see _storageGridHtml), so the drop preview covers
        // its real size, not just a single cell, for 1x2 / 2x2 items.
        const spanMatch = (css) => {
            const m = (css || '').match(/span\s+(\d+)/);
            return m ? Math.max(1, parseInt(m[1], 10)) : 1;
        };
        // Hull slots may hold a smaller part (S in M): drag footprint follows the part, not the slot frame.
        const partSpanW = Number(cell.getAttribute('data-part-span-w')) || 0;
        const partSpanH = Number(cell.getAttribute('data-part-span-h')) || 0;
        const spanW = (cell.classList.contains('is-ship-slot') && partSpanW > 0)
            ? partSpanW : spanMatch(cell.style.gridColumn);
        const spanH = (cell.classList.contains('is-ship-slot') && partSpanH > 0)
            ? partSpanH : spanMatch(cell.style.gridRow);
        let hoverCell = null;
        let previewBox = null;
        let cal = null; // { o, k }: fixed-position calibration of the scaled stage (same as the ghost's)
        const clearCellMark = () => {
            hoverCell = null;
            if (previewBox) previewBox.style.display = 'none';
        };
        // Preview the drop position: a box the full size of the dragged item's footprint,
        // anchored at the hovered cell's top-left. It's appended as a normal child of the
        // hovered grid itself (not position:fixed) so CSS Grid's own layout places it
        // correctly without any manual zoom/transform math — the station is rendered inside a
        // scaled stage (body carries transform: scale(--stage-scale)), and a fixed-position
        // element's offsetLeft/top don't line up 1:1 with that scaled coordinate space.
        const syncGhostVisibility = () => {
            // While the drop preview shows the item in its target tile, the item at the cursor hides.
            if (ghost) ghost.classList.toggle('is-faded', !!(previewBox && previewBox.style.display === 'block'));
        };
        const markDropCell = (x, y) => {
            const grid = gridAt(x, y);
            const t = grid ? this._storageGridTarget(grid, cell, x, y) : null;
            if (!t || !previewBox) {
                hoverCell = null;
                if (previewBox) previewBox.style.display = 'none';
                return;
            }
            // Fixed overlay on <body> (like the ghost): never a grid child, so it can neither
            // resize the grid nor be clipped / re-laid-out by it.
            const m = this._storageGridMetrics(grid);
            if (!m || !cal) { previewBox.style.display = 'none'; return; }
            if (previewBox.parentNode !== document.body) document.body.appendChild(previewBox);
            const sx = m.originX + (t.col - 1) * m.step, sy = m.originY + (t.row - 1) * m.step;
            previewBox.style.left = ((sx - cal.o.left) / cal.k) + 'px';
            previewBox.style.top = ((sy - cal.o.top) / cal.k) + 'px';
            hoverCell = t;
            previewBox.style.display = 'block';
        };
        let place = null; // (x, y) => position the ghost at viewport coords (x, y)
        const startDrag = () => {
            dragging = true;
            cell.classList.add('is-dragging');
            // Reuse the hangar part-grab flag: ui-tooltip.js skips showing a NEW tooltip
            // while this is set. Without it, hovering another slot mid-drag pops a tooltip
            // box right at the cursor, which then eats the elementFromPoint hit-test below
            // — the other slot never "sees" the drag.
            document.body.classList.add('hs-part-grabbing');
            if (typeof uiTooltip !== 'undefined' && uiTooltip && uiTooltip.hide) uiTooltip.hide();
            // The ghost itself is a plain positioning frame, unscaled: its own box is what
            // the zoom-calibration measurement right below reads, so anything that visually
            // shrinks the held item (the .hs-storage-drag-ghost-inner scale()) has to live on
            // a child instead — scaling the measured element corrupts that calibration and the
            // item drifts away from the cursor while dragging.
            ghost = document.createElement('div');
            ghost.className = 'hs-storage-drag-ghost';
            let ghostInner = cell.cloneNode(true);
            const partBox = cell.classList.contains('is-ship-slot')
                ? cell.querySelector('.hs-storage-slot-part') : null;
            if (cell.classList.contains('is-ship-slot')) {
                // Hull slot: only the part travels; the slot frame stays put on the grid.
                const travel = partBox || cell.querySelector('.hs-item-body');
                if (travel) {
                    ghostInner = document.createElement('div');
                    ghostInner.style.cssText = 'display:grid;place-items:center;width:100%;height:100%;';
                    ghostInner.appendChild(travel.cloneNode(true));
                }
            }
            ghostInner.classList.add('hs-storage-drag-ghost-inner');
            // Never a scrollbar on the carried copy (packed capsules / stacks have no inner body to travel alone).
            ghostInner.style.overflow = 'hidden';
            ghostInner.querySelectorAll && ghostInner.querySelectorAll('*').forEach((n) => { n.style.overflow = 'hidden'; });
            ghost.appendChild(ghostInner);
            // Measure now: the source changes its look once the drag is running.
            const restBody = (partBox || cell).querySelector('.hs-item-body');
            // The grid sits in a scaled stage, the ghost on <body> does not: s = viewport px per grid px.
            const s = cell.getBoundingClientRect().width / Math.max(1, cell.offsetWidth);
            const restW = restBody ? restBody.offsetWidth * s : 0;
            const restH = restBody ? restBody.offsetHeight * s : 0;
            // Inline, not left to CSS: the dev server hot-rebuilds the JS bundle but not
            // the stylesheet, so a stale/missing .hs-storage-drag-ghost rule must not be
            // able to leave this sitting in normal flow (wrong spot) or eating hit-tests
            // (elementFromPoint would hit the ghost itself instead of the drop target).
            ghost.style.cssText = 'position:fixed;left:0;top:0;margin:0;pointer-events:none;z-index:10050;overflow:hidden;';
            document.body.appendChild(ghost);
            // The station is rendered inside a scaled stage (body carries
            // transform: scale(--stage-scale), possibly combined with a CSS zoom), so
            // a position:fixed element's own box isn't 1 viewport-px per 1 CSS-px.
            // Measure the real ratio instead of assuming it (same trick as the hangar
            // part-grab ghost in hangar-parts-grid-part2.js).
            const o = ghost.getBoundingClientRect();
            ghost.style.left = '100px';
            const k = (ghost.getBoundingClientRect().left - o.left) / 100 || 1;
            cal = { o, k };
            // Ghost size follows the part footprint when dragging out of a larger slot.
            const gcs = getComputedStyle(cell.closest('.hs-storage-grid') || cell);
            const cs = parseFloat(gcs.gridTemplateColumns) || parseFloat(gcs.getPropertyValue('--cs')) || this.STORAGE_CELL_PX;
            const gap = parseFloat(gcs.columnGap) || parseFloat(gcs.getPropertyValue('--hs-gap')) || this.STORAGE_GAP_PX;
            // Held item = its body alone, exactly as big on screen as it rests in the tile.
            const ghostW = restBody ? restW / k : (spanW * cs + (spanW - 1) * gap) * s / k;
            const ghostH = restBody ? restH / k : (spanH * cs + (spanH - 1) * gap) * s / k;
            if (restBody) {
                const held = restBody.cloneNode(true);
                const css = { position: 'absolute', left: '0', top: '0', right: 'auto', bottom: 'auto', width: ghostW + 'px', height: ghostH + 'px', margin: '0', transform: 'none', scale: 'none', visibility: 'visible', opacity: '1' };
                Object.keys(css).forEach((n) => held.style.setProperty(n, css[n], 'important'));
                ghost.textContent = '';
                ghost.appendChild(held);
            }
            ghost.style.left = '0px';
            ghost.style.willChange = 'transform';
            // transform only: moving by left/top re-lays out the whole screen on every pointer move.
            place = (x, y) => {
                ghost.style.transform = `translate3d(${(x - o.left) / k - (ghostW / 2)}px, ${(y - o.top) / k - (ghostH / 2)}px, 0)`;
            };
            ghost.style.width = ghostW + 'px';
            ghost.style.height = ghostH + 'px';
            // Drop-position preview: the item itself shown sitting in the hovered tile — no
            // frame or fill, just its own casing — sized to its full footprint (spanW x spanH
            // cells), rather than a plain highlighted box. Appended into whichever grid is
            // hovered, in markDropCell.
            previewBox = document.createElement('div');
            previewBox.className = 'hs-storage-cell hs-storage-drop-preview';
            previewBox.style.cssText = 'position:fixed;left:0;top:0;margin:0;pointer-events:none;z-index:10049;box-sizing:border-box;display:none;';
            previewBox.style.width = (spanW * cs + (spanW - 1) * gap) * s / k + 'px';
            previewBox.style.height = (spanH * cs + (spanH - 1) * gap) * s / k + 'px';
            const previewPart = partBox || cell.querySelector('.hs-item-body');
            if (previewPart) previewBox.appendChild(previewPart.cloneNode(true));
        };
        // Coalesce pointer moves to one update per frame, same as the hangar part drag
        // (hangar-parts-grid-part2.js) — the grid hit-test and ghost placement both read layout.
        let rafId = 0;
        let lastMove = null;
        const setDropBlocked = (on) => document.body.classList.toggle('hs-drop-blocked', !!on);
        const applyMove = (ev) => {
            if (!dragging) {
                if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < THRESH) return;
                startDrag();
            }
            if (place) place(ev.clientX, ev.clientY);
            clearDropMarks();
            setDropBlocked(false);
            const grid = gridAt(ev.clientX, ev.clientY);
            if (grid) {
                grid.classList.add('is-drag-over');
                // Cross-storage drop into a full station bay: lock cursor (same BAY FULL
                // refusal the actual transfer would return). Same-grid rearrange stays open.
                const tScope = grid.getAttribute('data-storage-target') || '';
                const tShip = grid.getAttribute('data-ship') || '';
                const sameGrid = tScope === source && tShip === shipId;
                if (!sameGrid && tScope === 'station') {
                    const sep = key.indexOf(':');
                    const bucket = sep === -1 ? '' : key.slice(0, sep);
                    const id = sep === -1 ? key : key.slice(sep + 1);
                    const profile = this.getProfile ? this.getProfile() : null;
                    if (profile && this._stationRejectsItem && this._stationRejectsItem(profile, bucket, id)) {
                        setDropBlocked(true);
                    }
                }
                markDropCell(ev.clientX, ev.clientY);
            } else clearCellMark();
            syncGhostVisibility();
        };
        const onMove = (ev) => {
            lastMove = ev;
            if (!rafId) rafId = requestAnimationFrame(() => {
                rafId = 0;
                if (lastMove) applyMove(lastMove);
            });
        };
        const cleanup = () => {
            if (rafId) cancelAnimationFrame(rafId);
            rafId = 0;
            lastMove = null;
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onCancel);
            document.removeEventListener('keydown', onEsc, true);
            try {
                if (downEv.target && downEv.target.releasePointerCapture) downEv.target.releasePointerCapture(downEv.pointerId);
            } catch (err) { /* ignore */ }
            cell.classList.remove('is-dragging');
            document.body.classList.remove('hs-part-grabbing');
            document.body.classList.remove('hs-drop-blocked');
            clearDropMarks();
            clearCellMark();
            if (ghost) { ghost.remove(); ghost = null; }
            if (previewBox) { previewBox.remove(); previewBox = null; }
        };
        const onUp = (ev) => {
            const wasDragging = dragging;
            const dropEl = document.elementFromPoint(ev.clientX, ev.clientY);
            const dropCell = dropEl && dropEl.closest ? dropEl.closest('.hs-storage-cell') : null;
            const droppedOnSelf = dropCell === cell;
            const grid = gridAt(ev.clientX, ev.clientY);
            // Resolve the drop to an absolute (col, row) tile under the cursor — not just
            // "before this other cell" — so the item lands exactly where it was dropped and
            // stays there, the same way the hangar bay-inventory grid pins items.
            const dropTarget = (grid && !droppedOnSelf) ? this._storageGridTarget(grid, cell, ev.clientX, ev.clientY) : null;
            cleanup();
            if (!wasDragging) return;
            this._storageDragEndT = performance.now(); // capsule click handlers ignore the click that trails a drag
            // A real drag still ends with a native 'click' on this button (mouseup landed on
            // it, or close enough) — swallow that one click so it doesn't also fire the cell's
            // own action (data-move-to-ship / data-equip-select) on top of the drop just done.
            const suppressClick = (e) => { e.preventDefault(); e.stopPropagation(); };
            cell.addEventListener('click', suppressClick, { capture: true, once: true });
            setTimeout(() => cell.removeEventListener('click', suppressClick, true), 0);
            if (grid && dropTarget) this._storageDragDrop(key, source, shipId, grid, dropTarget);
            else if (cell.hasAttribute('data-supply') && dropEl && dropEl.closest('#victoryLootSell')) this.sellSupplyCell(cell);
        };
        const onCancel = () => cleanup();
        const onEsc = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            cleanup();
        };
        // Keep receiving moves even when the pointer leaves the cell (same as the hangar drag).
        try {
            if (downEv.target && downEv.target.setPointerCapture) downEv.target.setPointerCapture(downEv.pointerId);
        } catch (err) { /* ignore */ }
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointercancel', onCancel);
        document.addEventListener('keydown', onEsc, true);
    },

    /** Pixel origin (top-left of grid tile col=1,row=1) and step (one tile + gap) for `grid`,
     *  derived from the grid's own box (left/top + its border + padding) rather than assumed
     *  from the first DOM cell's rect: once any item has a pinned position, the first cell in
     *  DOM order is no longer guaranteed to actually render at (col 1, row 1) — dense
     *  auto-flow only puts unpinned cells there — so calibrating off "the first cell" drifted
     *  the whole grid's coordinate math as soon as one item was pinned anywhere else,
     *  corrupting every other position computed afterwards. The scale factor k (for a station
     *  rendered inside a scaled stage, body carries transform: scale(--stage-scale)) still
     *  comes from comparing a cell's rendered vs. layout width — that part doesn't depend on
     *  which cell or where it sits. Null when the grid has no cells to measure from yet. */
    _storageGridMetrics(grid) {
        // Never calibrate off the drop-preview box (hidden → zero size → step 0 → NaN tiles).
        const anyCell = grid.querySelector('.hs-storage-cell:not(.hs-storage-drop-preview)');
        if (!anyCell || !anyCell.offsetWidth) return null;
        const k = anyCell.getBoundingClientRect().width / Math.max(1, anyCell.offsetWidth);
        const gr = grid.getBoundingClientRect();
        const cs = getComputedStyle(grid);
        const originX = gr.left + ((parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0)) * k;
        const originY = gr.top + ((parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0)) * k;
        const cellPx = parseFloat(cs.gridTemplateColumns) || parseFloat(cs.getPropertyValue('--cs')) || this.STORAGE_CELL_PX;
        const gapPx = parseFloat(cs.columnGap) || parseFloat(cs.getPropertyValue('--hs-gap')) || this.STORAGE_GAP_PX;
        return { originX, originY, step: (cellPx + gapPx) * k, k };
    },

    /** Resolve a drop point to an absolute (col, row) tile in `grid`, sized to the dragged
     *  cell's own footprint (read off its inline "grid-column: span W" style). `x`/`y` are the
     *  raw cursor position (the pointer's own point, not a dragged box's top-left corner — unlike
     *  the hangar bay-inventory grid's gridTarget, which snaps a box's corner and so rounds to
     *  the nearest grid line), so the containing cell is found with floor, not round: round
     *  measures distance to the nearest cell CENTER and snaps a cursor sitting anywhere in a
     *  cell's first half into the previous column/row — i.e. the item lands next to, not under,
     *  the cursor. Returns null when the point isn't over the grid, or the grid has no cells to
     *  calibrate against. Clamped so multi-cell items never hang off the grid's far edge. */
    _storageGridTarget(grid, draggedCell, x, y) {
        const gr = grid.getBoundingClientRect();
        if (x < gr.left || x > gr.right || y < gr.top || y > gr.bottom) return null;
        const m = this._storageGridMetrics(grid);
        if (!m) return null;
        const spanMatch = (css) => {
            const match = (css || '').match(/span\s+(\d+)/);
            return match ? Math.max(1, parseInt(match[1], 10)) : 1;
        };
        const w = spanMatch(draggedCell.style.gridColumn);
        const h = spanMatch(draggedCell.style.gridRow);
        const cols = Number(grid.getAttribute('data-inv-cols')) || 8;
        const rows = Number(grid.getAttribute('data-inv-rows')) || 99;
        // The drag ghost is centered on the cursor, so a multi-tile footprint is anchored by its
        // center too (not its top-left) — otherwise 1x2 / 2x2 items land off from where they hover.
        const ax = x - (w - 1) * m.step / 2, ay = y - (h - 1) * m.step / 2;
        const col = Math.max(1, Math.min(cols - w + 1, Math.floor((ax - m.originX) / m.step) + 1));
        const row = Math.max(1, Math.min(rows - h + 1, Math.floor((ay - m.originY) / m.step) + 1));
        return { col, row, w, h };
    },

    /** Every item currently shown in `grid`, as {key: {col, row, w, h}} read off its actual
     *  on-screen tile. Called right before committing a drop, before any position changes, so
     *  the rest of the grid can be pinned exactly where it already was. */
    _readStorageLayout(grid) {
        const m = this._storageGridMetrics(grid);
        const layout = {};
        if (!m) return layout;
        const spanMatch = (css) => {
            const match = (css || '').match(/span\s+(\d+)/);
            return match ? Math.max(1, parseInt(match[1], 10)) : 1;
        };
        grid.querySelectorAll('.hs-storage-cell[data-drag-key]').forEach((c) => {
            const r = c.getBoundingClientRect();
            layout[c.getAttribute('data-drag-key')] = {
                col: Math.round((r.left - m.originX) / m.step) + 1,
                row: Math.round((r.top - m.originY) / m.step) + 1,
                w: spanMatch(c.style.gridColumn),
                h: spanMatch(c.style.gridRow)
            };
        });
        return layout;
    },

    /** True when `swapped` (a layout entry the drop displaces) can trade places with the dragged
     *  item: exactly one displaced item, and it fits at the dragged item's old tile without
     *  hitting anything else, the grid edge, or the dragged item's new tile. */
    _canSwapInto(layout, key, dropTarget, overlapKeys, oldPos, cols) {
        if (!overlapKeys.length) return true;
        if (overlapKeys.length > 1 || !oldPos) return false;
        const o = layout[overlapKeys[0]];
        if (!o) return false;
        const rect = { col: oldPos.col, row: oldPos.row, w: o.w, h: o.h };
        if (rect.col + rect.w - 1 > (cols || 8)) return false;
        const hit = (a, b) => a.col < b.col + b.w && b.col < a.col + a.w && a.row < b.row + b.h && b.row < a.row + a.h;
        if (hit(rect, dropTarget)) return false;
        return !Object.keys(layout).some((k) => k !== key && k !== overlapKeys[0] && hit(rect, layout[k]));
    },

    _storageDragDrop(key, source, shipId, grid, dropTarget) {
        // Steps inside a drop (transfer, unequip, slot choice) ask for a re-render before the target
        // tile is saved. Hold those back and rebuild exactly once, after everything is written.
        const own = Object.prototype.hasOwnProperty.call(this, 'createUI');
        const render = this.createUI;
        const overlay = this.overlay;
        let dirty = false;
        this.createUI = () => { dirty = true; };
        try {
            this._storageDragDropRun(key, source, shipId, grid, dropTarget);
        } finally {
            if (own) this.createUI = render;
            else delete this.createUI;
            this.overlay = overlay;
        }
        if (dirty) render.call(this);
    },

    /** Pin every tile of a grid where it sits now, so a following re-render can't auto-repack unpinned items. */
    _freezeGridLayout(grid, scope, ship) {
        try {
            const lay = this._readStorageLayout(grid);
            const pos = {};
            Object.keys(lay).forEach((k) => { pos[k] = [lay[k].col, lay[k].row]; });
            profileManager.freezeStoragePositions(this.getProfile(), scope, ship, pos);
        } catch (e) { /* ignore */ }
    },

    /** Part count per kind:id over every storage cell currently rendered (cargo + equipped slots, station + ships). */
    _countRenderedParts() {
        const out = {};
        if (!this.overlay) return out;
        this.overlay.querySelectorAll('.hs-storage-grid .hs-storage-cell').forEach((c) => {
            const id = c.getAttribute('data-part-id');
            if (!id || c.classList.contains('is-empty')) return;
            const k = (c.getAttribute('data-part-kind') || '') + ':' + String(id).replace(/#\d+$/, '');
            out[k] = (out[k] || 0) + 1;
        });
        return out;
    },

    /** Every drop must keep the item counts: on any mismatch the whole move is rolled back. */
    _storageDragDropRun(key, source, shipId, grid, dropTarget) {
        let profile = null, snap = null, before = null;
        try {
            profile = this.getProfile();
            snap = JSON.stringify(profile);
            before = this._countRenderedParts();
        } catch (e) { return this._storageDragDropRunInner(key, source, shipId, grid, dropTarget); }
        const ret = this._storageDragDropRunInner(key, source, shipId, grid, dropTarget);
        try {
            const after = this._countRenderedParts();
            const ks = Object.keys(before).concat(Object.keys(after)).filter((k, i, a) => a.indexOf(k) === i);
            const bad = ks.filter((k) => (before[k] || 0) !== (after[k] || 0));
            // Diagnostic only: equipped slot cells and cargo cells don't always carry the same part id, so a count
            // mismatch here is NOT proof of a lost item — rolling back on it blocked legitimate moves.
            if (bad.length) console.warn('[storage] rendered part counts differ after a move', bad.map((k) => k + ' ' + (before[k] || 0) + '→' + (after[k] || 0)));
        } catch (e) { /* never block a move on the check itself */ }
        return ret;
    },

    _storageDragDropRunInner(key, source, shipId, grid, dropTarget) {
        if (source === 'ship-slot') {
            // Equipped mount dragged out: unequip it, then file it into the target storage.
            // Hull slots themselves stay fixed; dropping on the same ship grid does nothing.
            const target0 = grid.getAttribute('data-storage-target');
            const targetShip0 = grid.getAttribute('data-ship') || '';
            if (target0 === 'ship' && targetShip0 === shipId) {
                // Same ship grid: dropped on another slot → move the part there; on a free tile → unequip
                // (part becomes cargo at that tile). The slot frames themselves never move.
                const pp = key.split(':');
                const kind1 = pp[1], idx1 = Number(pp[2]);
                const srcEl = grid.querySelector(`.hs-storage-cell[data-drag-key="${key}"]`);
                const mod1 = srcEl ? srcEl.getAttribute('data-part-id') : '';
                if (typeof shipLoadoutManager === 'undefined') return;
                const lay = this._readStorageLayout(grid);
                const hitKey = Object.keys(lay).find((k) => k !== key && k.indexOf('slot:') === 0
                    && dropTarget.col < lay[k].col + lay[k].w && lay[k].col < dropTarget.col + dropTarget.w
                    && dropTarget.row < lay[k].row + lay[k].h && lay[k].row < dropTarget.row + dropTarget.h);
                if (!mod1) {
                    // Empty packed capsule dropped on another packed capsule / stack of the same kind: stack them.
                    const isCap = (c) => !!(c && (c.hasAttribute('data-packed') || c.getAttribute('data-capsule') === 'closed' || c.getAttribute('data-capsule') === 'open'));
                    const hitEl = hitKey ? grid.querySelector(`.hs-storage-cell[data-drag-key="${hitKey}"]`) : null;
                    if (srcEl && hitEl && isCap(srcEl) && isCap(hitEl) && hitKey.split(':')[1] === kind1) {
                        this._freezeGridLayout(grid, 'ship', shipId);
                        const r = shipLoadoutManager.stackInto(shipId, kind1, Number(hitKey.split(':')[2]), idx1);
                        if (r.ok) { this.setStatus('STACKED ×' + r.n); this.createUI(); }
                        else if (this.showStatusToast) this.showStatusToast(r.reason);
                        return;
                    }
                    // Empty slot (packed or open capsule slot) dropped on free tiles: it just moves there.
                    const me = lay[key];
                    if (!me || hitKey) return;
                    const w0 = me.w, h0 = me.h;
                    const hitsOther = Object.keys(lay).some((k) => k !== key
                        && dropTarget.col < lay[k].col + lay[k].w && lay[k].col < dropTarget.col + w0
                        && dropTarget.row < lay[k].row + lay[k].h && lay[k].row < dropTarget.row + h0);
                    const cols = Number(grid.getAttribute('data-inv-cols')) || 0, rows = Number(grid.getAttribute('data-inv-rows')) || 0;
                    if (w0 * h0 > 1) {
                        // M / L slot = several S tiles: dragging pulls ONE S tile off it; the rest stays where it is.
                        const free1 = !Object.keys(lay).some((k) => dropTarget.col < lay[k].col + lay[k].w && lay[k].col < dropTarget.col + 1
                            && dropTarget.row < lay[k].row + lay[k].h && lay[k].row < dropTarget.row + 1);
                        if (!free1 || (cols && dropTarget.col > cols) || (rows && dropTarget.row > rows)) return;
                        const slm = shipLoadoutManager;
                        let donor = slm.splitLastSlot ? slm.splitLastSlot(shipId, kind1, idx1) : null;
                        if (donor == null && slm.splitBaseSlot) donor = slm.splitBaseSlot(shipId, kind1, idx1);
                        if (donor == null) { if (this.showStatusToast) this.showStatusToast('THIS EMPTY SLOT CANNOT BE SPLIT'); return; }
                        const pos = {};
                        Object.keys(lay).forEach((k) => { pos[k] = [lay[k].col, lay[k].row]; });
                        pos['slot:' + kind1 + ':' + donor] = [dropTarget.col, dropTarget.row];
                        profileManager.freezeStoragePositions(this.getProfile(), 'ship', shipId, pos);
                        this.setStatus('SLOT SPLIT');
                        this.createUI();
                        return;
                    }
                    if (hitsOther || (cols && dropTarget.col + w0 - 1 > cols) || (rows && dropTarget.row + h0 - 1 > rows)) return;
                    this._freezeGridLayout(grid, 'ship', shipId);
                    profileManager.setStoragePos(this.getProfile(), 'ship', shipId, key, dropTarget.col, dropTarget.row);
                    profileManager.save();
                    this.createUI();
                    return;
                }
                const ownHit = lay[key] && dropTarget.col < lay[key].col + lay[key].w && lay[key].col < dropTarget.col + dropTarget.w
                    && dropTarget.row < lay[key].row + lay[key].h && lay[key].row < dropTarget.row + dropTarget.h;
                if (ownHit) return;
                const prof = this.getProfile();
                this._freezeGridLayout(grid, 'ship', shipId);
                // Onto a tile it cannot go into (other slot type, loose part): the mounted tile moves there
                // and whatever was in the way makes room. A free tile below still unmounts the part.
                const onLoose = Object.keys(lay).some((k) => k !== key && k.indexOf('slot:') !== 0
                    && dropTarget.col < lay[k].col + lay[k].w && lay[k].col < dropTarget.col + dropTarget.w
                    && dropTarget.row < lay[k].row + lay[k].h && lay[k].row < dropTarget.row + dropTarget.h);
                if (hitKey ? hitKey.split(':')[1] !== kind1 : onLoose) {
                    if (physicalItem.reflowGrid(shipId, lay, key, dropTarget.col, dropTarget.row,
                        Number(grid.getAttribute('data-inv-cols')), Number(grid.getAttribute('data-inv-rows')))) this.createUI();
                    else this.setStatus('NO ROOM');
                    return;
                }
                if (hitKey) {
                    const hp = hitKey.split(':');
                    // MOVE the part between two slots of this ship: the source slot gets the target's part (swap) or becomes
                    // empty — never a second copy. Nothing is filed into cargo, so nothing can be duplicated or lost.
                    const slm = shipLoadoutManager;
                    const tgtIdx = Number(hp[2]);
                    const tgtId = slm.getSlotList(slm.getLoadout(shipId), kind1)[tgtIdx] || '';
                    const fail = (r) => { if (this.showStatusToast) this.showStatusToast(r && r.reason === 'TOO_BIG' ? 'DOESN\'T FIT THAT SLOT' : 'MOVE FAILED'); if (typeof soundManager !== 'undefined' && soundManager.playUIDeny) soundManager.playUIDeny(); };
                    if (tgtId === mod1 || tgtIdx === idx1) return;
                    const r2 = slm.setSlotModule(shipId, kind1, tgtIdx, mod1);       // target first: the loadout never lacks its last weapon
                    if (!r2.ok) { fail(r2); return; }
                    const r1 = slm.setSlotModule(shipId, kind1, idx1, tgtId);        // then the source takes the target's part (or empties)
                    if (!r1.ok) { slm.setSlotModule(shipId, kind1, tgtIdx, tgtId); fail(r1); return; }
                    if (typeof shipConfigManager !== 'undefined' && prof && prof.activeShipId === shipId) shipConfigManager.applyToRuntime(shipId);
                    profileManager.save();
                    this._pinAfterSlotChange(shipId, lay, grid);
                    this.setStatus(tgtId ? 'PARTS SWAPPED' : 'MOVED TO SLOT');
                    this.createUI();
                    return;
                }
                const bk = kind1 === 'weapon' ? 'weapons' : (kind1 === 'defense' ? 'defenses' : (kind1 === 'energy' ? 'energy' : 'abilities'));
                // Pin first: _applyStorageSlotChoice files the part into ship cargo and re-renders.
                // _pinAfterSlotChange rewrites the whole pin map, so it has to carry this pin along.
                this._dropPin = { key: bk + ':' + mod1, col: dropTarget.col, row: dropTarget.row };
                profileManager.setStoragePos(prof, 'ship', shipId, this._dropPin.key, dropTarget.col, dropTarget.row);
                try { this._applyStorageSlotChoice(shipId, kind1, idx1, '', srcEl, mod1); }
                finally { this._dropPin = null; }
                return;
            }
            const parts = key.split(':');
            const kind = parts[1];
            const idx = Number(parts[2]);
            const srcGrid = this._storageGridEl('ship', shipId);
            const sc = srcGrid ? srcGrid.querySelector(`.hs-storage-cell[data-drag-key="${key}"]`) : null;
            const modId = sc ? sc.getAttribute('data-part-id') : '';
            if (!modId || typeof shipLoadoutManager === 'undefined') return;
            const bucket = kind === 'weapon' ? 'weapons' : (kind === 'defense' ? 'defenses' : (kind === 'energy' ? 'energy' : 'abilities'));
            const profile0 = this.getProfile();
            if (srcGrid) this._freezeGridLayout(srcGrid, 'ship', shipId);
            this._freezeGridLayout(grid, target0 === 'ship' ? 'ship' : 'station', target0 === 'ship' ? targetShip0 : null);
            this._applyStorageSlotChoice(shipId, kind, idx, '', sc, modId, target0 !== 'ship');
            const L9 = shipLoadoutManager.getLoadout(shipId);
            const k9 = shipLoadoutManager.kindToLoadoutKey(kind);
            const l9 = k9 === 'weapons' ? ((L9 && (L9.weaponSlots || L9.weapons)) || []) : ((L9 && L9[k9]) || []);
            if (l9[idx]) return; // unequip refused
            const res0 = this._transferStorageItem(profile0, 'ship', shipId, target0 === 'ship' ? 'ship' : 'station', targetShip0, bucket, modId);
            this.setStatus(res0.ok ? 'MOVED OUT OF SLOT' : (res0.reason || 'FAILED'));
            if (res0.ok) {
                profileManager.setStoragePos(profile0, target0 === 'ship' ? 'ship' : 'station', target0 === 'ship' ? targetShip0 : null, res0.instanceKey || (bucket + ':' + modId), dropTarget.col, dropTarget.row);
                profileManager.save();
            }
            this.createUI();
            return;
        }
        const sep = key.indexOf(':');
        const bucket = sep === -1 ? '' : key.slice(0, sep);
        const id = sep === -1 ? key : key.slice(sep + 1);
        const target = grid.getAttribute('data-storage-target');
        // Dropped onto a hull slot of a ship grid: equip the part there (never pin cargo on a slot tile).
        if (target === 'ship' && grid.getAttribute('data-ship-slots') === '1' && typeof shipLoadoutManager !== 'undefined') {
            const lay = this._readStorageLayout(grid);
            const hit = Object.keys(lay).find((k) => {
                if (k.indexOf('slot:') !== 0) return false;
                const o = lay[k];
                return dropTarget.col < o.col + o.w && o.col < dropTarget.col + dropTarget.w
                    && dropTarget.row < o.row + o.h && o.row < dropTarget.row + dropTarget.h;
            });
            if (hit) {
                const sp = hit.split(':');
                const srcG = this._storageGridEl(source, shipId);
                const sc = srcG ? srcG.querySelector(`.hs-storage-cell[data-drag-key="${key}"]`) : null;
                const kind = sc ? sc.getAttribute('data-part-kind') : '';
                const tShip = grid.getAttribute('data-ship') || '';
                const profile1 = this.getProfile();
                if (kind !== sp[1] || bucket === 'blueprints') {
                    if (source === 'ship' && shipId === tShip && physicalItem.reflowGrid(tShip, lay, key, dropTarget.col, dropTarget.row,
                        Number(grid.getAttribute('data-inv-cols')), Number(grid.getAttribute('data-inv-rows')))) this.createUI();
                    else if (source === 'station' && bucket !== 'blueprints') {
                        // From the station onto another kind's slot: it goes to that tile and the slot makes way.
                        const tr0 = this._transferStorageItem(profile1, 'station', null, 'ship', tShip, bucket, id);
                        if (!tr0.ok) { if (this.showStatusToast) this.showStatusToast(tr0.reason || 'MOVE FAILED'); return; }
                        const k0 = tr0.instanceKey || key;
                        lay[k0] = { col: dropTarget.col, row: 0, w: dropTarget.w, h: dropTarget.h };
                        physicalItem.reflowGrid(tShip, lay, k0, dropTarget.col, dropTarget.row,
                            Number(grid.getAttribute('data-inv-cols')), Number(grid.getAttribute('data-inv-rows')));
                        profileManager.save();
                        this.createUI();
                    } else if (this.showStatusToast) this.showStatusToast(kind ? 'WRONG SLOT TYPE · ' + kind.toUpperCase() + ' PART ON ' + sp[1].toUpperCase() + ' SLOT' : 'WRONG SLOT TYPE');
                    return;
                }
                const parsed = profileManager.parsePartInstanceId ? profileManager.parsePartInstanceId(id) : { defId: id };
                const defId = parsed.defId || id;
                if (srcG) this._freezeGridLayout(srcG, source === 'ship' ? 'ship' : 'station', source === 'ship' ? shipId : null);
                this._freezeGridLayout(grid, 'ship', tShip);
                const slm1 = shipLoadoutManager;
                const slotIdx = Number(sp[2]);
                // Check BEFORE anything moves: a part that does not fit would otherwise end up as loose cargo in a full grid.
                const fit = slm1.partFitsSlot ? slm1.partFitsSlot(tShip, kind, defId, slotIdx) : { ok: true };
                if (fit && fit.ok === false) {
                    if (this.showStatusToast) this.showStatusToast('DOESN\'T FIT · SLOT IS ' + (slm1.slotSizeLabel ? slm1.slotSizeLabel(fit.have) : 'SMALLER'));
                    if (typeof soundManager !== 'undefined' && soundManager.playUIDeny) soundManager.playUIDeny();
                    return;
                }
                // A station item dropped on an occupied ship slot swaps with the assigned
                // part. It leaves for station storage directly, so it does not need a
                // temporary free cargo tile on the ship.
                const prevInSlot = slm1.getSlotList(slm1.getLoadout(tShip), kind)[slotIdx] || '';
                const directSwap = source === 'station' && prevInSlot && prevInSlot !== defId;
                if (prevInSlot && prevInSlot !== defId && !directSwap && !this._shipHasRoomFor(tShip, slm1.kindToLoadoutKey(kind), prevInSlot)) {
                    if (this.showStatusToast) this.showStatusToast('NO ROOM FOR THE REPLACED PART');
                    if (typeof soundManager !== 'undefined' && soundManager.playUIDeny) soundManager.playUIDeny();
                    return;
                }
                const tr = this._transferStorageItem(profile1, source, shipId, 'ship', tShip, bucket, id);
                if (!tr.ok) { if (this.showStatusToast) this.showStatusToast(tr.reason || 'MOVE FAILED'); return; }
                // A smaller part on a bigger slot takes the tile it was dropped on.
                this._dropTile = { key: hit, col: dropTarget.col, row: dropTarget.row };
                try { this._applyStorageSlotChoice(tShip, kind, slotIdx, defId, sc); } finally { this._dropTile = null; }
                // Equip refused for any other reason: the part goes straight back where it came from.
                if (slm1.getSlotList(slm1.getLoadout(tShip), kind)[slotIdx] !== defId
                    && !slm1.getSlotList(slm1.getLoadout(tShip), kind).includes(defId)) {
                    this._transferStorageItem(profile1, 'ship', tShip, source, shipId, bucket, id);
                    profileManager.save();
                    this.createUI();
                    return;
                }
                if (directSwap) {
                    const out = this._transferStorageItem(profile1, 'ship', tShip, 'station', null, bucket, prevInSlot);
                    if (!out.ok) {
                        // The replaced part remains filed in ship storage if station
                        // capacity changed during the drop; it is never discarded.
                        if (this.showStatusToast) this.showStatusToast(out.reason || 'SWAP FAILED');
                    }
                }
                profileManager.save();
                return;
            }
        }
        const targetShip = grid.getAttribute('data-ship') || '';
        const profile = this.getProfile();
        const scope = target === 'ship' ? 'ship' : 'station';
        const scopeShip = target === 'ship' ? targetShip : null;
        if (target === source && targetShip === shipId) {
            // Dropped back onto its own grid: pin it at the exact tile it landed on (manual
            // arrangement only, never an automatic resort). Every other item keeps its tile too
            // — except whichever item(s) the dragged one now overlaps, which swap into the
            // dragged item's OLD tile, so a drop onto an occupied cell trades places instead of
            // just failing to land (which used to look like the grid silently re-sorting).
            const layout = this._readStorageLayout(grid);
            const dragged = layout[key];
            const posByKey = {};
            Object.keys(layout).forEach((k) => {
                if (k === key) return;
                const o = layout[k];
                posByKey[k] = [o.col, o.row];
            });
            if (dragged) {
                const overlaps = Object.keys(layout).filter((k) => {
                    if (k === key) return false;
                    const o = layout[k];
                    return dropTarget.col < o.col + o.w && o.col < dropTarget.col + dropTarget.w
                        && dropTarget.row < o.row + o.h && o.row < dropTarget.row + dropTarget.h;
                });
                if (!this._canSwapInto(layout, key, dropTarget, overlaps, dragged, Number(grid.getAttribute('data-inv-cols')) || 8)) {
                    // No 1:1 swap (several or bigger tiles in the way): they move to free spots instead.
                    if (scope === 'ship' && physicalItem.reflowGrid(scopeShip, layout, key, dropTarget.col, dropTarget.row,
                        Number(grid.getAttribute('data-inv-cols')), Number(grid.getAttribute('data-inv-rows')))) { this.createUI(); return; }
                    if (typeof soundManager !== 'undefined' && soundManager.playUIDeny) soundManager.playUIDeny();
                    this.setStatus('NO ROOM TO SWAP');
                    return;
                }
                overlaps.forEach((k) => { posByKey[k] = [dragged.col, dragged.row]; });
            }
            posByKey[key] = [dropTarget.col, dropTarget.row];
            profileManager.freezeStoragePositions(profile, scope, scopeShip, posByKey);
            this.createUI();
            return;
        }
        if (target === 'ship' && !targetShip) return;
        // Whatever already sits on the dropped-on tile in the OTHER grid swaps back into this
        // item's old tile — same trade-places behaviour as dropping within one grid, just
        // across the station/ship boundary. Read both sides' *full* layouts before anything
        // moves, and pin every item that's staying put (not just the two that trade places):
        // an item the player never dragged has no pinned position of its own, so adding or
        // removing a sibling from its grid would otherwise let dense auto-flow repack it
        // into whatever gap just opened up — a drop quietly resorting the entire grid around it.
        const sourceGrid = this._storageGridEl(source, shipId);
        const sourceLayout = sourceGrid ? this._readStorageLayout(sourceGrid) : {};
        const oldPos = sourceLayout[key] || null;
        const destLayout = this._readStorageLayout(grid);
        const overlapKeys = Object.keys(destLayout).filter((k) => {
            const o = destLayout[k];
            return dropTarget.col < o.col + o.w && o.col < dropTarget.col + dropTarget.w
                && dropTarget.row < o.row + o.h && o.row < dropTarget.row + dropTarget.h;
        });

        const srcCols = Number(sourceGrid && sourceGrid.getAttribute('data-inv-cols')) || 8;
        let swapOk = true;
        if (overlapKeys.length) {
            const o1 = destLayout[overlapKeys[0]];
            const hit = (a, b) => a.col < b.col + b.w && b.col < a.col + a.w && a.row < b.row + b.h && b.row < a.row + a.h;
            const back = oldPos && o1 ? { col: oldPos.col, row: oldPos.row, w: o1.w, h: o1.h } : null;
            swapOk = overlapKeys.length === 1 && !!back && back.col + back.w - 1 <= srcCols
                && !Object.keys(sourceLayout).some((k) => k !== key && hit(back, sourceLayout[k]));
        }
        if (!swapOk) {
            // Several items (or a bigger one) in the way and nowhere to put them: refuse cleanly.
            if (typeof soundManager !== 'undefined' && soundManager.playUIDeny) soundManager.playUIDeny();
            this.setStatus('NO ROOM TO SWAP');
            return;
        }
        if (target === 'ship' && source !== 'ship' && !overlapKeys.length && !this._shipHasRoomFor(targetShip, bucket, id)) {
            if (typeof soundManager !== 'undefined' && soundManager.playUIDeny) soundManager.playUIDeny();
            this.setStatus('NO ROOM IN SHIP INVENTORY');
            return;
        }
        const res = this._transferStorageItem(profile, source, shipId, target, targetShip, bucket, id);
        this.setStatus(res.ok ? (target === 'ship' ? 'MOVED TO SHIP STORAGE' : 'MOVED TO STATION STORAGE') : (res.reason || 'FAILED'));
        if (typeof soundManager !== 'undefined') {
            if (res.ok) { if (soundManager.playUIConfirm) soundManager.playUIConfirm(); }
            else if (soundManager.playUIDeny) soundManager.playUIDeny();
        }
        if (!res.ok) return;
        const pinnedKey = res.instanceKey || key;
        // Everything left behind in the source grid keeps its tile.
        Object.keys(sourceLayout).forEach((k) => {
            if (k === key) return;
            profileManager.setStoragePos(profile, source === 'ship' ? 'ship' : 'station', source === 'ship' ? shipId : null, k, sourceLayout[k].col, sourceLayout[k].row);
        });
        // Everything already in the destination grid keeps its tile too, except what's being
        // swapped out.
        Object.keys(destLayout).forEach((k) => {
            if (overlapKeys.indexOf(k) !== -1) return;
            profileManager.setStoragePos(profile, scope, scopeShip, k, destLayout[k].col, destLayout[k].row);
        });
        profileManager.setStoragePos(profile, scope, scopeShip, pinnedKey, dropTarget.col, dropTarget.row);
        if (!overlapKeys.length && bucket !== 'blueprints' && bucket !== 'supply') {
            this._pinAfterTransfer(profile, bucket, id,
                { scope: source, ship: shipId, layout: sourceLayout },
                { scope: scope, ship: scopeShip, layout: destLayout },
                key, [dropTarget.col, dropTarget.row]);
        }
        if (oldPos && overlapKeys.length) {
            overlapKeys.forEach((ok) => {
                const osep = ok.indexOf(':');
                const obucket = osep === -1 ? '' : ok.slice(0, osep);
                const oid = osep === -1 ? ok : ok.slice(osep + 1);
                const swapRes = this._transferStorageItem(profile, target, targetShip, source, shipId, obucket, oid);
                if (swapRes.ok) {
                    const swapKey = swapRes.instanceKey || ok;
                    profileManager.setStoragePos(profile, source === 'ship' ? 'ship' : 'station', source === 'ship' ? shipId : null, swapKey, oldPos.col, oldPos.row);
                }
            });
        }
        profileManager.save();
        this.createUI();
    },

    /** The live .hs-storage-grid element for one storage scope, or null if not currently
     *  rendered (e.g. a ship panel that's scrolled out / collapsed). */
    _storageGridEl(scope, shipId) {
        if (!this.overlay) return null;
        return scope === 'ship'
            ? this.overlay.querySelector(`.hs-storage-grid[data-storage-target="ship"][data-ship="${shipId}"]`)
            : this.overlay.querySelector('.hs-storage-grid[data-storage-target="station"]');
    },

    /** Move one unit of bucket/id from one storage scope to another ('station' or 'ship'
     *  + shipId), reusing ProfileManager's move-to-ship/move-to-station API. A same-ship
     *  no-op is skipped; ship-to-ship hops through station storage (no direct API for that).
     *  Instance ids (`defId#unit`) strip to defId for the ledger, then remap upgrade bags
     *  so that specific copy keeps its EQUIPMENT levels. */
    _transferStorageItem(profile, fromScope, fromShip, toScope, toShip, bucket, id) {
        if (fromScope === toScope && (fromScope !== 'ship' || fromShip === toShip)) return { ok: true };
        if (bucket === 'supply') {
            return profileManager.moveSupply(profile, id, fromScope === 'ship' ? fromShip : null, toScope === 'ship' ? toShip : null);
        }
        const parsed = (profileManager.parsePartInstanceId)
            ? profileManager.parsePartInstanceId(id)
            : { defId: id, unit: null };
        const defId = parsed.defId || id;
        const movedUnit = parsed.unit;
        const keysBefore = this._storageUnitKeys(profile, toScope, toShip, bucket, defId);
        let res;
        if (fromScope === 'ship' && toScope === 'ship') {
            const r = profileManager.moveToStationStorage(profile, fromShip, bucket, defId, 1);
            res = r.ok ? profileManager.moveToShipStorage(profile, toShip, bucket, defId, 1) : r;
        } else if (toScope === 'ship') {
            res = profileManager.moveToShipStorage(profile, toShip, bucket, defId, 1);
        } else {
            res = profileManager.moveToStationStorage(profile, fromShip, bucket, defId, 1);
        }
        if (res && res.ok && movedUnit != null && bucket !== 'blueprints'
            && profileManager.remapPartInstanceUpgrades && profileManager.getPartInstanceLayout) {
            const layout = profileManager.getPartInstanceLayout(profile, bucket, defId);
            let toIndex = movedUnit;
            if (toScope === 'ship') {
                const units = (layout.ships && layout.ships[toShip]) || [];
                if (units.length) toIndex = units[units.length - 1];
            } else if (layout.station && layout.station.length) {
                toIndex = layout.station[layout.station.length - 1];
            }
            profileManager.remapPartInstanceUpgrades(profile, bucket, defId, movedUnit, toIndex);
            res.instanceKey = bucket + ':' + defId + '#' + toIndex;
        } else if (res && res.ok) {
            res.instanceKey = bucket + ':' + defId + (movedUnit != null ? '#' + movedUnit : '');
        }
        // The drop position is pinned under this key: it has to be the one the destination grid
        // actually renders for the arriving copy (each grid numbers its copies its own way).
        if (res && res.ok) {
            const added = this._storageUnitKeys(profile, toScope, toShip, bucket, defId)
                .filter((k) => keysBefore.indexOf(k) === -1);
            if (added.length) res.instanceKey = added[0];
        }
        return res;
    },

    /**
     * After one copy moved between two grids: everything keeps its tile. Copies of the moved part are
     * renumbered by the transfer, so their new keys are handed the tiles the copies occupied before
     * (plus the drop tile in the destination). `src` / `dst`: { scope, ship, layout }, layouts read before.
     */
    _pinAfterTransfer(profile, bucket, id, src, dst, movedKey, dropPos) {
        const defId = String(id).replace(/#\d+$/, '');
        const prefix = bucket + ':' + defId;
        const isCopy = (k) => k === prefix || k.indexOf(prefix + '#') === 0;
        [src, dst].forEach((side) => {
            const scope = side.scope === 'ship' ? 'ship' : 'station';
            const ship = scope === 'ship' ? side.ship : null;
            const spots = [];
            Object.keys(side.layout).forEach((k) => {
                if (side === src && k === movedKey) return;
                const at = [side.layout[k].col, side.layout[k].row];
                if (isCopy(k)) spots.push(at);
                else if (k.indexOf('slot:') !== 0) profileManager.setStoragePos(profile, scope, ship, k, at[0], at[1]);
            });
            if (side === dst) spots.push(dropPos);
            const keys = this._storageUnitKeys(profile, scope, ship, bucket, defId);
            // The drop tile (last spot) must be taken even if there are fewer keys than tiles seen.
            if (side === dst && keys.length && keys.length < spots.length) spots.splice(0, spots.length - keys.length);
            keys.slice(0, spots.length).forEach((k, i) => {
                profileManager.setStoragePos(profile, scope, ship, k, spots[i][0], spots[i][1]);
            });
        });
        profileManager.save();
    },

    /** Cell keys one storage grid renders for the loose copies of a part. */
    _storageUnitKeys(profile, scope, shipId, bucket, defId) {
        if (bucket === 'blueprints') return [];
        if (scope === 'ship') {
            // Ship grid: copies are numbered 0..n-1.
            const entry = profileManager.getShipStorageEntry(profile, shipId);
            const n = (entry && entry[bucket] && entry[bucket][defId]) || 0;
            return Array.from({ length: n }, (_, i) => bucket + ':' + defId + '#' + i);
        }
        // Station grid: copies carry their ownership-wide unit number.
        const layout = profileManager.getPartInstanceLayout ? profileManager.getPartInstanceLayout(profile, bucket, defId) : null;
        return ((layout && layout.station) || []).map((u) => bucket + ':' + defId + '#' + u);
    },

    /** Same transfer as _transferStorageItem, but pins every item that's staying in either
     *  grid at its current tile first — so the MOVE TO SHIP/STATION STORAGE buttons (which
     *  have no drop target of their own to swap into) don't let the rest of the grid quietly
     *  reflow around the one item that just arrived or left, same as a drag. */
    _transferStorageItemPreservingLayout(profile, fromScope, fromShip, toScope, toShip, bucket, id) {
        const fromGrid = this._storageGridEl(fromScope, fromShip);
        const toGrid = this._storageGridEl(toScope, toShip);
        const fromLayout = fromGrid ? this._readStorageLayout(fromGrid) : {};
        const toLayout = toGrid ? this._readStorageLayout(toGrid) : {};
        const oldKey = bucket + ':' + id;
        const res = this._transferStorageItem(profile, fromScope, fromShip, toScope, toShip, bucket, id);
        if (!res.ok) return res;
        Object.keys(fromLayout).forEach((k) => {
            if (k === oldKey) return;
            profileManager.setStoragePos(profile, fromScope === 'ship' ? 'ship' : 'station', fromScope === 'ship' ? fromShip : null, k, fromLayout[k].col, fromLayout[k].row);
        });
        Object.keys(toLayout).forEach((k) => {
            profileManager.setStoragePos(profile, toScope === 'ship' ? 'ship' : 'station', toScope === 'ship' ? toShip : null, k, toLayout[k].col, toLayout[k].row);
        });
        profileManager.save();
        return res;
    },

    /** Hangar ship list, anatomy reset, module toggles, fire modes and test area. */
    bindHangarTabEvents() {
        this.overlay.querySelectorAll('[data-hangar-ship]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const selectedShipId = btn.getAttribute('data-hangar-ship');
                this._hangarShipDropdownOpen = false;
                if (selectedShipId === this.hangarShipId) {
                    // Same ship re-clicked in the open dropdown: no re-render coming to
                    // close it, so close it here directly.
                    const dd = this.overlay && this.overlay.querySelector('[data-hangar-ship-dropdown]');
                    const toggle = this.overlay && this.overlay.querySelector('[data-hangar-ship-dropdown-toggle]');
                    if (dd) dd.classList.remove('is-open');
                    if (toggle) toggle.setAttribute('aria-expanded', 'false');
                    return;
                }
                this.hangarShipId = selectedShipId;
                this.statusMsg = '';
                this.createUI();
            });
        });
        const shipDropdownToggle = this.overlay.querySelector('[data-hangar-ship-dropdown-toggle]');
        if (shipDropdownToggle) {
            shipDropdownToggle.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this._hangarShipDropdownOpen = !this._hangarShipDropdownOpen;
                const dd = this.overlay.querySelector('[data-hangar-ship-dropdown]');
                if (dd) dd.classList.toggle('is-open', this._hangarShipDropdownOpen);
                shipDropdownToggle.setAttribute('aria-expanded', String(this._hangarShipDropdownOpen));
            });
            if (!this._hangarShipDropdownOutsideBound) {
                this._hangarShipDropdownOutsideBound = true;
                document.addEventListener('click', (e) => {
                    if (!this._hangarShipDropdownOpen) return;
                    if (e.target && e.target.closest && e.target.closest('[data-hangar-ship-dropdown]')) return;
                    this._hangarShipDropdownOpen = false;
                    const dd = this.overlay && this.overlay.querySelector('[data-hangar-ship-dropdown]');
                    const toggle = this.overlay && this.overlay.querySelector('[data-hangar-ship-dropdown-toggle]');
                    if (dd) dd.classList.remove('is-open');
                    if (toggle) toggle.setAttribute('aria-expanded', 'false');
                });
            }
        }

        this.overlay.querySelectorAll('[data-hangar-sidebar]').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.toggleHangarSidebar(btn.getAttribute('data-hangar-sidebar'));
            });
        });
        // A collapsed live-preview strip opens from a click anywhere on it.
        const collapsedPreview = this.overlay.querySelector('.hs-hangar-split.hs-hangar-right-collapsed > .hs-hangar-preview');
        if (collapsedPreview) {
            collapsedPreview.style.cursor = 'pointer';
            collapsedPreview.addEventListener('click', (e) => {
                if (e.target.closest('[data-hangar-sidebar]')) return; // the button handles itself
                this.toggleHangarSidebar('right');
            });
        }
        const resetAnatomy = this.overlay.querySelector('#hsResetAnatomy');
        if (resetAnatomy) resetAnatomy.addEventListener('click', () => this.resetHangarAnatomy());
        const saveAnatomy = this.overlay.querySelector('#hsSaveAnatomyDefault');
        if (saveAnatomy) saveAnatomy.addEventListener('click', () => this.saveHangarAnatomyDefault());
        this.overlay.querySelectorAll('[data-activate-ship]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-activate-ship');
                if (typeof profileManager !== 'undefined' && profileManager.setActiveShip) {
                    profileManager.setActiveShip(id);
                } else if (typeof profileManager !== 'undefined') {
                    const p = profileManager.getActiveProfile();
                    if (p) {
                        p.activeShipId = id;
                        profileManager.save();
                    }
                }
                if (typeof shipConfigManager !== 'undefined') {
                    shipConfigManager.applyToRuntime(id);
                }
                this.playButtonResult(btn, true, 'ACTIVE: ' + this.shipName(id));
            });
        });

        this.overlay.querySelectorAll('[data-toggle-mod]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const kind = btn.getAttribute('data-toggle-mod');
                const modId = btn.getAttribute('data-mod-id');
                if (e.altKey || e.shiftKey) {
                    e.preventDefault();
                    this.openComponentEditorForModule(kind, modId);
                    return;
                }
                if (typeof shipLoadoutManager === 'undefined') return;
                const check = shipLoadoutManager.canInstallModule(this.hangarShipId, kind, modId);
                if (!check.ok && !check.removing) {
                    let msg = 'SLOT FULL — UPGRADE FRAME';
                    if (check.reason === 'NEED_CHARGE_SHOT') msg = 'NEED CHARGE SHOT FIRST';
                    if (check.reason === 'NEED_CHARGE_DRIVE') msg = 'NEED CHARGE DRIVE FIRST';
                    this.playButtonResult(btn, false, msg);
                    return;
                }
                shipLoadoutManager.toggleModule(this.hangarShipId, kind, modId);
                if (typeof shipConfigManager !== 'undefined') {
                    const active = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile())
                        ? profileManager.getActiveProfile().activeShipId
                        : this.hangarShipId;
                    if (active === this.hangarShipId) {
                        shipConfigManager.applyToRuntime(this.hangarShipId);
                    }
                }
                const L = shipLoadoutManager.getLoadout(this.hangarShipId);
                const n = shipLoadoutManager.moduleCount(L);
                this.playButtonResult(btn, true, 'LOADOUT UPDATED · ' + n + ' MODULES');
            });
            btn.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                const kind = btn.getAttribute('data-toggle-mod');
                const modId = btn.getAttribute('data-mod-id');
                this.openComponentEditorForModule(kind, modId);
            });
        });

        // Zoom buttons in the bay (the mouse wheel zooms too).
        const zoomSlider = this.overlay.querySelector('#hsBayZoomSlider');
        if (zoomSlider) {
            zoomSlider.addEventListener('input', () => this.hangarBayZoomStep('set', zoomSlider.value));
            this.syncHangarZoomSlider();
        }
        this.overlay.querySelectorAll('[data-bay-zoom]').forEach((btn) => {
            btn.addEventListener('click', () => this.hangarBayZoomStep(btn.getAttribute('data-bay-zoom')));
        });

        const openTest = this.overlay.querySelector('#hsOpenTestArea');
        if (openTest) {
            openTest.addEventListener('click', () => this.openHangarTestArea());
        }
    },

    /**
     * Ship fire mode (AUTO / CHARGE), set from the weapon details panel.
     * Returns true when the mode was applied.
     */
    setHangarFireMode(mode, btn) {
        if (typeof shipLoadoutManager === 'undefined') return false;
        if (mode === 'charge' && !shipLoadoutManager.ownsChargePart('ability', 'charge_shot')) {
            this.playButtonResult(btn, false, 'BUY CHARGE SHOT IN PARTS SHOP');
            return false;
        }
        const before = shipLoadoutManager.getLoadout(this.hangarShipId);
        shipLoadoutManager.setFireMode(this.hangarShipId, mode);
        const after = shipLoadoutManager.getLoadout(this.hangarShipId);
        if (mode === 'charge' && (after.abilities || []).indexOf('charge_shot') === -1) {
            this.playButtonResult(btn, false, 'NO ABILITY SLOT — UPGRADE FRAME');
            return false;
        }
        if (typeof shipConfigManager !== 'undefined') {
            const active = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile())
                ? profileManager.getActiveProfile().activeShipId
                : this.hangarShipId;
            if (active === this.hangarShipId) {
                shipConfigManager.applyToRuntime(this.hangarShipId);
            }
        }
        if (typeof bulletManager !== 'undefined' && bulletManager.setFireMode) {
            bulletManager.setFireMode(after.fireMode || 'auto');
        }
        if (typeof chargeSystem !== 'undefined' && typeof shipConfigManager !== 'undefined') {
            const model = shipConfigManager.getMergedModel(this.hangarShipId);
            if (model) chargeSystem.syncFromShipModel(model);
        }
        void before;
        this.playButtonResult(btn, true, 'FIRE MODE: ' + String(after.fireMode || 'auto').toUpperCase());
        return true;
    },
});
