"use strict";

// PARTS step of profile creation: pick parts for the start hull with a point budget, and move its areas.
extendClass(ProfileSelectionManager, {
    PART_KINDS: {
        weapon: { label: 'WEAPON', bucket: 'weapons', color: '#ff6a4a', icon: 'statWeapon' },
        defense: { label: 'DEFENSE', bucket: 'defenses', color: '#7aa8ff', icon: 'statArmor' },
        energy: { label: 'ENERGY', bucket: 'energy', color: '#ffd24a', icon: 'statEnergy' },
        ability: { label: 'ABILITY', bucket: 'abilities', color: '#6dff8a', icon: 'statAbilities' }
    },
    partsStateKey() { return [this.pendingFaction, this.currentKit().id, this.startShipId()].join('|'); },
    /** Picks of the current faction / profile / hull ({'weapon:0': id}); a new combination starts with empty slots. */
    ensureParts() {
        const o = this._startOpts;
        const key = this.partsStateKey();
        if (!o.parts || o.partsKey !== key) {
            o.parts = {};                                                   // the pilot drags the parts in
            o.reached = Math.min(Number(o.reached) || 0, 3);
            o.partsKey = key;
            o.segmentOffset = {};
            o.weaponMounts = {};
            o.styles = {};
            delete o.wingSpread;
            delete o.wingRotation;
            o.partSlot = 'weapon:0';
            o.deployed = {};                                                // slots start packed in capsules
            o.merge = {}; o.cellPos = {}; o.packed = {};                   // connections belong to the old slot plan
        }
        // Wings spread through wingSpread; a sideways wing offset would push both the same way (stale saves).
        if (o.segmentOffset && o.segmentOffset.wing && o.segmentOffset.wing.x) o.segmentOffset.wing.x = 0;
        if (!o.deployed) o.deployed = {};
        if (!o.cellPos) { o.cellPos = {}; o.merge = {}; o.deployed = {}; o.packed = {}; }  // inventory tiles and merged slots
        if (!o.packed) o.packed = {};                                       // slots put back into their capsule
        // A connection with a slot this profile does not have (stale save) would show an M slot nothing fits into.
        const slotIds = new Set(this.startSlotPlan().map((sl) => sl.kind + ':' + sl.index));
        Object.keys(o.merge || (o.merge = {})).forEach((k) => {
            const list = o.merge[k].filter((i) => slotIds.has(k.split(':')[0] + ':' + i));
            if (!slotIds.has(k) || !list.length) delete o.merge[k];
            else if (list.length !== o.merge[k].length) o.merge[k] = list;     // callers hold on to the array
        });
        Object.keys(o.parts).forEach((k) => { const [kind, i] = k.split(':'); o.deployed[kind] = Math.max(Number(o.deployed[kind]) || 0, Number(i) + 1); });   // count of unpacked slots
        return o.parts;
    },
    startGunId() {
        let dl = {};
        try { dl = shipLoadoutManager.defaultLoadoutFromShip(this.startShipId(), this.pendingFaction) || {}; } catch (e) { /* laser */ }
        return (dl.weaponSlots || []).find(Boolean) || (dl.weapons && dl.weapons[0]) || 'laser';
    },
    /** Offer of one kind, with the hull's standard gun and the faction's second weapon added. */
    partsOffer(kind) {
        const list = vfStartParts.offer(this.pendingFaction, this.currentKit().id, kind);
        if (kind === 'weapon') {
            [this.startGunId(), (this.currentKit().bonus || {}).weapon2].forEach((id, i) => {
                if (id && !list.some((x) => x.id === id)) list.push({ id, cost: i ? 2 : 1, special: true });
            });
            list.sort((a, b) => a.cost - b.cost);
        }
        const max = this.partsMaxLevel(kind);
        return list.filter((x) => this.partSizeLevel(kind, x.id) <= max);
    },
    partSizeLevel(kind, id) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        return slm && slm.getPartSizeLevel ? slm.getPartSizeLevel(kind, id) | 0 : 0;
    },
    /** Gun mounts keep the hull's own size; other slots are S until connected. */
    partsBaseLevel(kind) { return kind === 'weapon' && this.startWeaponSlotSizeLevel ? this.startWeaponSlotSizeLevel() : 0; },
    /** Biggest size this kind can reach: two slots connect to M, four to L. */
    partsMaxLevel(kind) {
        const n = this.startSlotPlan().filter((s) => s.kind === kind).length;
        return Math.max(this.partsBaseLevel(kind), n > 3 ? 2 : n > 1 ? 1 : 0);
    },
    partFitsSlot(key, id) {
        const kind = key.split(':')[0];
        return this.partSizeLevel(kind, id) <= Math.max(this.partsBaseLevel(kind), (((this._startOpts || {}).merge || {})[key] || []).length);
    },
    /** Slot a card goes to: the selected one, else the first open slot of its kind it fits into. */
    partsTargetSlot(id) {
        const o = this._startOpts;
        const kind = o.partSlot.split(':')[0];
        const size = this.partSizeLevel(kind, id);
        const open = this.partsInvItems().filter((it) => !it.capsule && it.kind === kind && this.partFitsSlot(it.id, id));
        // The selected slot if it has the part's size; else a slot of that size (empty first), else any that holds it.
        const exact = open.filter((it) => it.level === size);
        const pick = exact.length ? exact : open;
        const hit = pick.find((it) => it.id === o.partSlot) || pick.find((it) => !o.parts[it.id]) || pick[0];
        return hit ? hit.id : null;
    },
    recommendedParts() {
        const kit = this.currentKit();
        const budget = vfStartParts.budget(kit);
        const picks = {};
        let spent = 0;
        const take = (key, kind, id) => {
            const e = id && this.partsOffer(kind).find((x) => x.id === id);
            if (!e || spent + e.cost > budget || !this.partFitsSlot(key, id)) return false;
            picks[key] = id; spent += e.cost;
            return true;
        };
        const plan = this.startSlotPlan();
        const gun = this.startGunId();
        if (!take('weapon:0', 'weapon', gun)) take('weapon:0', 'weapon', (this.partsOffer('weapon')[0] || {}).id);
        if (plan.some((s) => s.kind === 'weapon' && s.index === 1)) take('weapon:1', 'weapon', (kit.bonus || {}).weapon2);
        ['energy', 'defense', 'ability'].forEach((kind) => take(kind + ':0', kind, (this.partsOffer(kind)[0] || {}).id));
        return picks;
    },
    partCost(key, id) {
        const e = id && this.partsOffer(key.split(':')[0]).find((x) => x.id === id);
        return e ? e.cost : 0;
    },
    partsSpent() {
        const picks = this.ensureParts();
        return this.startSlotPlan().reduce((n, s) => n + this.partCost(s.kind + ':' + s.index, picks[s.kind + ':' + s.index]), 0);
    },
    /** Picks as loadout lists (weapons keep their slot positions). `over` = one slot shown with another part. */
    pickedLoadout(over) {
        const picks = Object.assign({}, this.ensureParts(), over || {});
        const out = { weapons: [], defenses: [], energy: [], abilities: [] };
        this.startSlotPlan().forEach((s) => { out[this.PART_KINDS[s.kind].bucket].push(picks[s.kind + ':' + s.index] || null); });
        return out;
    },
    partName(kind, id) {
        const e = shipLoadoutManager.getModuleConfigEntry(kind, id);
        return String((e && e.name) || id).replace(/_/g, ' ').toUpperCase();
    },
    partIconHtml(kind, id, size) {
        const ir = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer : null;
        if (!ir) return '';
        const K = this.PART_KINDS[kind];
        let html = '';
        if (!id) html = ir.imgHtml(K.icon, size, 'hs-pixel', K.color, false);
        else if (kind === 'weapon') html = ir.weaponImgHtml(id, size, 'hs-pixel', false);
        else html = ir.imgHtml(shipLoadoutManager.resolveModuleIcon({ kind, id }) || K.icon, size, 'hs-pixel', K.color, false);
        return String(html || '').replace(/\s(?:data-ui-tip|title)="[^"]*"/g, '');
    },

    /** The part as it lies in the hangar: its generated (or hand-painted) casing, the icon as a corner badge. */
    partArtHtml(kind, id, size, height) {
        const icon = `<span class="ps-art-badge" style="--pk-c:${this.PART_KINDS[kind].color}">${this.partIconHtml(kind, id, 18)}</span>`;
        // Own picture per part (part-art.js), in the tile's proportions.
        const pic = window.vfPartArt && window.vfPartArt.draw(kind, id, size > 64 ? 2 : 1, (height || size) > 64 ? 2 : 1);
        if (pic) return `<span class="hs-item-body" style="background-image:url(${pic});background-size:contain;background-position:center"></span>${icon}`;
        if (typeof physicalItem === 'undefined' || !physicalItem.wrap) return icon;
        try { return physicalItem.wrap(kind, id, size, height || size, this.PART_KINDS[kind].color, icon, { plain: true }); /* no glow emblem, the badge says it */ } catch (e) { return icon; }
    },

    /** Start model with the picks; `over` previews one slot with another part. */
    partsModel(over) {
        this.ensureParts();
        const patch = this.arenaModelPatch();
        const model = Object.assign({}, shipConfigManager.getMergedModel(this.startShipId()), { id: this.startShipId() }, patch);
        model.previewProfileStats = this.currentKit().stats;
        model.previewParts = this.pickedLoadout(over);
        const copy = (v) => JSON.parse(JSON.stringify(v || {}));
        model.previewSegmentOffset = copy(this._startOpts.segmentOffset);
        model.previewSegmentScale = copy(this._startOpts.segmentScale);
        model.previewModuleOffsets = copy(this._startOpts.moduleOffsets);
        model.previewSegmentShapes = copy(this._startOpts.segmentShapes);
        model.previewWeaponMounts = copy(this._startOpts.weaponMounts);
        model.previewStyles = copy(this._startOpts.styles);
        model.previewWingSpread = this._startOpts.wingSpread;
        model.previewWingRotation = this._startOpts.wingRotation;
        model.previewWeaponSizes = {};                                     // guns are drawn as big as their slot
        this.startSlotPlan().filter((s) => s.kind === 'weapon')
            .forEach((s) => { model.previewWeaponSizes[s.index] = this.partsSlotLevel('weapon:' + s.index); });
        shipLoadoutManager.applyLayoutToModel(model, this.startShipId());
        model.faction = this.pendingFaction;
        return model;
    },

    /** Ship inside a selection frame with drag handles. */
    PART_CONFIG_ART: '<svg viewBox="0 0 48 40" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M22 6h4v4h2v6h2v4h8v10h-6v-4h-4v6h-8v-6h-4v4h-6V20h8v-4h2v-6h2z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3" d="M3 2h42v36H3z"/><path fill="#ffd24a" d="M0 0h6v5H0zM42 0h6v5h-6zM0 35h6v5H0zM42 35h6v5h-6z"/></svg>',

    renderPartsStep() {
        return '<div class="ps-parts">' +
            '<div class="ps-parts-budget" data-ps="budget"></div>' +
            '<div class="ps-parts-stats" data-ps="stats"></div>' +
            '<div class="ps-parts-inv"><button type="button" class="ps-config" data-ps-config tabindex="-1">' + this.PART_CONFIG_ART + '<span>CONFIGURE SHIP</span></button><h3>INVENTORY</h3><div class="ps-parts-cargo" data-ps="cargo"></div>' +
            '<button type="button" class="ps-autodeploy" data-ps-autodeploy tabindex="-1">AUTODEPLOY</button>' +
            '<div class="ps-parts-offer" data-ps="offer"></div></div>' +
            '<div class="ps-parts-mid"><div class="ps-parts-stage"><canvas class="ps-parts-canvas"></canvas><div class="ps-hover-info" data-ps="hover"></div>' +
            '<span class="ps-parts-drag-hint">DRAG NOSE · CORE · AFT · WINGS</span>' +
            '<button type="button" class="ps-parts-reset" data-ps-reset tabindex="-1">RESET</button><div class="ps-shape-bar"></div></div></div>' +
            '</div>';
    },
    /** Size of a slot = how many slots it swallowed: 0 S, 1 M (two S stacked), 2 L (two M side by side). */
    partsSlotLevel(key) { return ((this._startOpts.merge || {})[key] || []).length; },
    partsAbsorbed(key) {
        const [kind, i] = key.split(':');
        return Object.entries(this._startOpts.merge || {}).some(([k, list]) => k.split(':')[0] === kind && list.indexOf(Number(i)) >= 0);
    },
    partsInvSize() {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        const bonus = this.currentKit().bonus || {};
        const st = slm && slm.inventoryStart ? slm.inventoryStart(this.startShipId()) : [4, 2];
        return { cols: Math.max(3, Math.min(8, st[0] + (Number(bonus.invCols) || 0))), rows: Math.max(2, st[1] + (Number(bonus.invRows) || 0)) };
    },
    /** Capsules and unpacked slots with their tile and footprint; new ones take the first free tile. */
    partsInvItems() {
        this.ensureParts();
        const o = this._startOpts;
        const plan = this.startSlotPlan();
        const size = this.partsInvSize();
        const items = [];
        Object.keys(this.PART_KINDS).forEach((kind) => {
            const slots = plan.filter((s) => s.kind === kind);
            const open = Number(o.deployed[kind]) || 0;
            slots.filter((s) => s.index < open).forEach((s) => {
                const key = kind + ':' + s.index;
                if (this.partsAbsorbed(key) || o.packed[key]) return;
                const level = this.partsSlotLevel(key);
                items.push({ id: key, kind, index: s.index, level, w: level > 1 ? 2 : 1, h: level > 0 ? 2 : 1 });
            });
            const inside = slots.filter((s) => s.index >= open || o.packed[kind + ':' + s.index]).length;
            if (inside) items.push({ id: 'cap:' + kind, kind, capsule: inside, w: 1, h: 1 });
        });
        const used = new Set();
        const fits = (it, c, r) => {
            if (c < 0 || r < 0 || c + it.w > size.cols) return false;
            for (let x = 0; x < it.w; x++) for (let y = 0; y < it.h; y++) if (used.has((c + x) + ',' + (r + y))) return false;
            return true;
        };
        const put = (it, c, r) => {
            it.col = c; it.row = r;
            for (let x = 0; x < it.w; x++) for (let y = 0; y < it.h; y++) used.add((c + x) + ',' + (r + y));
        };
        const loose = items.filter((it) => {
            const p = o.cellPos[it.id];
            if (p && fits(it, p[0], p[1])) { put(it, p[0], p[1]); return false; }
            return true;
        });
        loose.forEach((it) => {
            for (let r = 0; ; r++) for (let c = 0; c <= size.cols - it.w; c++) if (fits(it, c, r)) { put(it, c, r); o.cellPos[it.id] = [c, r]; return; }
        });
        items.cols = size.cols;
        items.rows = items.reduce((n, it) => Math.max(n, it.row + it.h), size.rows);
        items.used = used;
        return items;
    },
    /** Inventory of the chosen hull: packed capsules and unpacked slots on the same tiles. */
    partsCargoHtml() {
        const items = this.partsInvItems();
        const picks = this.ensureParts();
        const o = this._startOpts;
        const at = (c, r, w, h) => `grid-column:${c + 1} / span ${w || 1};grid-row:${r + 1} / span ${h || 1}`;
        let html = '';
        for (let r = 0; r < items.rows; r++) for (let c = 0; c < items.cols; c++) if (!items.used.has(c + ',' + r)) html += `<i style="${at(c, r)}"></i>`;
        html += items.map((it) => {
            const K = this.PART_KINDS[it.kind];
            const fx = it.id === this._partsFx ? ' is-fx' : '';
            if (it.capsule) return this.partsCapsuleHtml(it.kind, it.capsule, at(it.col, it.row), fx);
            const id = picks[it.id];
            const sz = 'SML'[it.level];
            const name = `${K.label} ${it.index + 1} · ${sz}: ${id ? this.partName(it.kind, id) : 'EMPTY'}`;
            return `<div class="ps-slot${it.id === this._partsFocus ? ' is-focus' : ''}${id ? ' is-filled' : ''}${it.level ? ' is-big' : ''}${id && this.partSizeLevel(it.kind, id) < it.level ? ' is-part-small' : ''}${fx}" data-ps-slot="${it.id}" data-ps-item="${it.id}" aria-label="${name}" style="--pk-c:${K.color};${at(it.col, it.row, it.w, it.h)}">` +
                (it.level ? `<span class="ps-slot-units" aria-hidden="true" style="--w:${it.w};--h:${it.h}">${'<u></u>'.repeat(it.w * it.h)}</span>` : '') +
                `<span class="ps-slot-ico">${id ? this.partArtHtml(it.kind, id, this.partSizeLevel(it.kind, id) > 1 ? 112 : 56, this.partSizeLevel(it.kind, id) > 0 ? 112 : 56) : this.partIconHtml(it.kind, null, 32)}</span><span class="ps-slot-size">${sz}</span>` +
                (id ? `<span class="ps-slot-cost">${this.partCost(it.id, id)}</span><i class="ps-slot-x" data-ps-remove aria-label="Remove">×</i>` : '') + '</div>';
        }).join('');
        return `<div class="ps-cargo-grid" data-cols="${items.cols}" data-rows="${items.rows}" style="--cols:${items.cols}">${html}</div>`;
    },
    /** A gun that sits on the ship as a mirrored pair gets a dashed centre line behind it in its tile. */
    syncPartsSplit() {
        const root = this.overlay && this.overlay.querySelector('.ps-parts [data-ps="cargo"]');
        if (!root) return;
        const slots = root.querySelectorAll('[data-ps-slot^="weapon:"]');
        if (!slots.length) return;
        const modules = this.partsSlotModel().layout.modules || [];
        slots.forEach((el) => {
            const index = Number(el.getAttribute('data-ps-slot').split(':')[1]);
            const split = !!this._startOpts.parts['weapon:' + index]      // an empty slot shows as one
                && modules.filter((m) => m.kind === 'weapon' && m.slotIndex === index).length > 1;
            el.classList.toggle('is-split', split);
        });
    },
    /** The tile pops and puffs on the next renders: slots connected, or one more stacked into the capsule. */
    partsFx(id) {
        this._partsFx = id;
        clearTimeout(this._partsFxTimer);
        this._partsFxTimer = setTimeout(() => { this._partsFx = null; }, 500);
    },
    /** Two empty slots of one kind and size that touch connect: S over S = M, M beside M = L. */
    /** `only` = just the cluster around this slot; returns the key of the slot it ends up in. */
    mergePartSlots(only) {
        const o = this._startOpts;
        let at = only;
        for (;;) {
            const open = this.partsInvItems().filter((it) => !it.capsule && !o.parts[it.id] && it.level < 2);
            let pair = null;
            open.forEach((a) => open.forEach((b) => {
                if (pair || a === b || a.kind !== b.kind || a.level !== b.level || (at && a.id !== at && b.id !== at)) return;
                const touch = a.level === 0 ? a.col === b.col && Math.abs(a.row - b.row) === 1 : a.row === b.row && Math.abs(a.col - b.col) === 1;
                if (touch) pair = a.index < b.index ? [a, b] : [b, a];
            }));
            if (!pair) return at;
            const [host, donor] = pair;
            if (at) at = host.id;
            (o.merge[host.id] = o.merge[host.id] || []).push(donor.index);
            o.cellPos[host.id] = [Math.min(host.col, donor.col), Math.min(host.row, donor.row)];
            delete o.cellPos[donor.id];
            this.partsFx(host.id);
            this._partsFocus = o.partSlot = host.id;          // the list follows the slot just built
            if (only) return at;                              // a click builds one size up, not the biggest at once
        }
    },
    /** Put a capsule or slot on tile (c, r). M and L move as a whole (a second click on them splits). */
    movePartItem(itemId, c, r) {
        const o = this._startOpts;
        const items = this.partsInvItems();
        const it = items.find((x) => x.id === itemId);
        if (!it) return;
        const hits = (w, h) => items.filter((x) => x !== it && c < x.col + x.w && x.col < c + w && r < x.row + x.h && x.row < r + h);
        c = Math.max(0, Math.min(c, items.cols - it.w));
        r = Math.max(0, r);
        const over = hits(it.w, it.h);
        // Swap with one tile of the same footprint, otherwise only onto free tiles.
        if (over.length > 1 || (over.length === 1 && (over[0].w !== it.w || over[0].h !== it.h))) return;
        if (over.length) { o.cellPos[over[0].id] = [it.col, it.row]; o.cellPos[it.id] = [over[0].col, over[0].row]; }
        else o.cellPos[it.id] = [c, r];
        this.mergePartSlots();
        this.savePilotState();
        this.refreshParts();
    },
    partsCapsuleHtml(kind, n, place, fx) {
        const K = this.PART_KINDS[kind];
        return `<button type="button" class="ps-capsule${fx || ''}" data-ps-capsule="${kind}" data-cap="${kind}" data-ps-item="cap:${kind}" tabindex="-1" style="--pk-c:${K.color};${place}" aria-label="${K.label} CAPSULE ×${n} — right-click to unpack one slot, drag to move">` +
            `<span class="ps-cap-pill" aria-hidden="true"></span><b>×${n}</b></button>`;
    },
    deployCapsule(kind) {
        const o = this._startOpts;
        this.ensureParts();
        const capId = 'cap:' + kind;
        const before = this.partsInvItems();
        const cap = before.find((it) => it.id === capId);
        const back = Object.keys(o.packed).find((k) => k.split(':')[0] === kind);   // one slot per unpack
        const i = back ? Number(back.split(':')[1]) : Number(o.deployed[kind]) || 0;
        if (back) delete o.packed[back]; else o.deployed[kind] = i + 1;
        o.partSlot = kind + ':' + i;
        this._partHover = null;
        // The capsule stays; the slot goes to the next free tile after it. The last one takes the capsule's tile.
        if (cap) {
            // The slot comes out on the capsule's tile; the rest of the capsule moves below it (so the next
            // unpack connects to M), else to the next free tile.
            o.cellPos[o.partSlot] = [cap.col, cap.row];
            delete o.cellPos[capId];
            if (cap.capsule > 1) {
                const free = (c, r) => r < before.rows && !before.used.has(c + ',' + r);
                if (free(cap.col, cap.row + 1)) o.cellPos[capId] = [cap.col, cap.row + 1];
                else for (let n = cap.row * before.cols + cap.col + 1, seen = 0; seen <= 2 * before.cols * before.rows; n++, seen++) {
                    const m = n % (before.cols * before.rows), c = m % before.cols, r = Math.floor(m / before.cols);
                    if (free(c, r)) { o.cellPos[capId] = [c, r]; break; }
                }
            }
        }
        this.mergePartSlots();
        this.savePilotState();
        this.refreshParts();
    },
    /** Right-click: an empty S slot goes back into its capsule; a bigger one gives up one part of itself. */
    packPartSlot(key, dc, dr) {
        const o = this._startOpts;
        const picks = this.ensureParts();
        if (picks[key]) return;
        const kind = key.split(':')[0];
        const it = this.partsInvItems().find((x) => x.id === key);
        if (!it) return;
        const list = o.merge[key];
        let out = key, tile = [it.col, it.row];                             // the clicked part is what leaves
        if (list) ({ out, tile } = this.splitPartSlot(it, dc, dr));
        if (this.partsSlotLevel(out)) o.cellPos[out] = tile;
        else {
            o.packed[out] = true;
            delete o.cellPos[out];
            o.cellPos['cap:' + kind] = tile;                                // the capsule appears on the packed tile
            this.partsFx('cap:' + kind);
        }
        // An M split by packing: the half that stays is S, and two other free S slots of the kind pair up to M.
        if (list && it.level === 1) this.pairPartSlots(kind, key);
        this._partHover = null;
        this.savePilotState();
        this.refreshParts();
    },
    /**
     * Cuts the clicked part out of a merged slot: M leaves two S, L gives the clicked S and keeps an M
     * beside the other S. Returns the cut piece and the tile it lay on.
     */
    splitPartSlot(it, dc, dr) {
        const o = this._startOpts, kind = it.kind, key = it.id;
        const list = o.merge[key];
        const col = it.level > 1 && dc > 0 ? 1 : 0, row = dr > 0 ? 1 : 0;
        let out = kind + ':' + list.pop();
        if (!list.length) delete o.merge[key];
        if (it.level > 1) {
            const donor = out, spare = o.merge[donor];
            if (spare) { out = kind + ':' + spare.pop(); if (!spare.length) delete o.merge[donor]; }
            o.cellPos[key] = [it.col + 1 - col, it.row];
            if (out !== donor) o.cellPos[donor] = [it.col + col, it.row + 1 - row];
        } else o.cellPos[key] = [it.col, it.row + 1 - row];
        return { out, tile: [it.col + col, it.row + row] };
    },
    /** Connects two empty S slots of a kind (not `keep`) into an M, wherever they lie on the grid. */
    pairPartSlots(kind, keep) {
        const o = this._startOpts;
        const free = this.partsInvItems().filter((x) => !x.capsule && x.kind === kind && x.level === 0 && x.id !== keep && !o.parts[x.id])
            .sort((a, b) => a.index - b.index);
        if (free.length < 2) return;
        const [host, donor] = free;
        (o.merge[host.id] = o.merge[host.id] || []).push(donor.index);
        o.cellPos[host.id] = [host.col, Math.max(0, Math.min(host.row, donor.row, this.partsInvSize().rows - 2))];
        delete o.cellPos[donor.id];
        this.partsFx(host.id);
    },
    /** Replaces the fit of the unpacked slots with the best one the budget allows; capsules stay packed. */
    autoDeployParts() {
        const o = this._startOpts;
        this.ensureParts();
        const same = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);
        let next = this.bestPartsSetup();
        for (let i = 0; i < 6 && same(next, o.parts); i++) next = this.bestPartsSetup();      // another set each press
        o.parts = next;
        this._partHover = null;
        this.savePilotState();
        this.refreshParts();
    },
    /**
     * Searches all fits of the open slots. In this order: most slots filled, parts as big as their slot,
     * then points used with a throw of the dice, so every run puts another good set together.
     * A defense or ability fits only once.
     */
    bestPartsSetup() {
        const slots = this.startSlotPlan().map((s) => ({ key: s.kind + ':' + s.index, kind: s.kind }))
            .filter((s) => this.partsInvItems().some((it) => !it.capsule && it.id === s.key));   // unpacked tiles only
        const choices = slots.map((s) => {
            const level = this.partsSlotLevel(s.key);
            return this.partsOffer(s.kind).filter((e) => this.partFitsSlot(s.key, e.id)).map((e) => ({
                id: e.id, cost: e.cost,
                score: 100000 + (this.partSizeLevel(s.kind, e.id) === level ? 1000 : 0) + e.cost * 4 + Math.random() * 30
            }));
        });
        const memo = new Map();
        const solve = (i, left, used) => {
            if (i >= slots.length) return { score: 0, picks: [] };
            const memoKey = i + '|' + left + '|' + used.join();
            if (memo.has(memoKey)) return memo.get(memoKey);
            const unique = slots[i].kind === 'ability' || slots[i].kind === 'defense';
            const skip = solve(i + 1, left, used);
            let best = { score: skip.score, picks: [null].concat(skip.picks) };
            choices[i].forEach((c) => {
                if (c.cost > left || (unique && used.indexOf(c.id) >= 0)) return;
                const rest = solve(i + 1, left - c.cost, unique ? used.concat(c.id).sort() : used);
                // The main gun comes before everything: no ship leaves the dock unarmed.
                const score = rest.score + c.score + (slots[i].key === 'weapon:0' ? 1000000 : 0);
                if (score > best.score) best = { score, picks: [c.id].concat(rest.picks) };
            });
            memo.set(memoKey, best);
            return best;
        };
        const picks = {};
        solve(0, vfStartParts.budget(this.currentKit()), []).picks.forEach((id, i) => { if (id) picks[slots[i].key] = id; });
        return picks;
    },
    /** Capsules and slots move by drag; packing and unpacking is the right click. */
    bindPartsTiles(root) {
        let drag = null, swallow = false;
        const stop = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', stop);
            if (drag && drag.ghost) drag.ghost.remove();
            drag = null;
        };
        const move = (e) => {
            if (!drag) return;
            if (!drag.ghost) {
                if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
                drag.ghost = document.createElement('div');
                drag.ghost.className = 'ps-drag-ghost';
                drag.ghost.style.setProperty('--pk-c', drag.color);
                // As big as the tile it came from, and held where it was grabbed.
                Object.assign(drag.ghost.style, { width: drag.w + 'px', height: drag.h + 'px', margin: -drag.gy + 'px 0 0 ' + -drag.gx + 'px' });
                drag.ghost.innerHTML = drag.html;
                document.documentElement.appendChild(drag.ghost);
            }
            drag.ghost.style.left = e.clientX + 'px';
            drag.ghost.style.top = e.clientY + 'px';
        };
        const up = (e) => {
            const d = drag;
            const grid = root.querySelector('.ps-cargo-grid');
            stop();
            if (!d || !grid) return;
            swallow = true;
            setTimeout(() => { swallow = false; }, 0);
            if (!d.ghost) { swallow = false; return; }                          // a plain click only selects
            const box = grid.getBoundingClientRect(), cols = Number(grid.dataset.cols), rows = Number(grid.dataset.rows);
            // The tile's top-left corner counts, not the pointer: aim with the middle of its first cell.
            const cw = box.width / cols, ch = box.height / rows;
            const c = Math.floor((e.clientX - d.gx + Math.min(d.w, cw) / 2 - box.left) / cw), r = Math.floor((e.clientY - d.gy + Math.min(d.h, ch) / 2 - box.top) / ch);
            if (c >= 0 && c < cols && r >= 0 && r < rows) this.movePartItem(d.id, c, r);
        };
        root.addEventListener('pointerdown', (e) => {
            const tile = e.target.closest('[data-ps-item]');
            if (!tile || e.button !== 0 || e.target.closest('[data-ps-remove]')) return;
            e.preventDefault();
            stop();
            const ico = tile.querySelector('.ps-slot-ico');
            const tr = tile.getBoundingClientRect();
            drag = { id: tile.getAttribute('data-ps-item'), w: tr.width, h: tr.height, gx: e.clientX - tr.left, gy: e.clientY - tr.top, x: e.clientX, y: e.clientY, color: tile.style.getPropertyValue('--pk-c'), html: ico ? ico.innerHTML : '<span class="ps-cap-pill"></span>' };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
            window.addEventListener('pointercancel', stop);
        });
        root.addEventListener('click', (e) => { if (swallow) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    },
    /** Drag a part card onto a slot of its kind; the slots it may go to light up. A plain click still fits it. */
    bindPartsCardDrag(root, change) {
        let drag = null, swallow = false;
        const slotAt = (e) => {
            const el = document.elementFromPoint(e.clientX, e.clientY);
            return el && el.closest ? el.closest('[data-ps-slot]') : null;
        };
        const refusal = (key, id) => {
            const o = this._startOpts, picks = this.ensureParts(), kind = key.split(':')[0];
            if (kind !== drag.kind) return 'WRONG SLOT';
            if (picks[key] === id) return '';
            if (!this.partFitsSlot(key, id)) return 'SLOT TOO SMALL';
            if ((kind === 'ability' || kind === 'defense') && this.startSlotPlan().some((sl) => sl.kind === kind && sl.kind + ':' + sl.index !== key && picks[sl.kind + ':' + sl.index] === id)) return 'ALREADY FITTED';
            const free = vfStartParts.budget(this.currentKit()) - this.partsSpent() + this.partCost(key, o.parts[key]);
            const entry = this.partsOffer(kind).find((x) => x.id === id);
            return entry && entry.cost > free ? 'NOT ENOUGH POINTS' : '';
        };
        const stop = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', stop);
            if (drag && drag.ghost) drag.ghost.remove();
            root.querySelectorAll('[data-ps-slot]').forEach((el) => el.classList.remove('is-target', 'is-over', 'is-refused'));
            drag = null;
        };
        const move = (e) => {
            if (!drag) return;
            if (!drag.ghost) {
                if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
                const g = document.createElement('div');
                g.className = 'ps-drag-ghost';
                g.style.setProperty('--pk-c', this.PART_KINDS[drag.kind].color);
                // Same shape as the card (S, M tall, L big), held where it was grabbed.
                Object.assign(g.style, { width: drag.w + 'px', height: drag.h + 'px', margin: -drag.gy + 'px 0 0 ' + -drag.gx + 'px' });
                g.innerHTML = drag.html;
                document.documentElement.appendChild(g);
                drag.ghost = g;
                root.querySelectorAll('[data-ps-slot]').forEach((el) => {
                    if (!refusal(el.getAttribute('data-ps-slot'), drag.id)) el.classList.add('is-target');
                });
            }
            drag.ghost.style.left = e.clientX + 'px';
            drag.ghost.style.top = e.clientY + 'px';
            const over = slotAt(e);
            root.querySelectorAll('[data-ps-slot]').forEach((el) => {
                el.classList.toggle('is-over', el === over && el.classList.contains('is-target'));
                el.classList.toggle('is-refused', el === over && !el.classList.contains('is-target'));
            });
        };
        const up = (e) => {
            const d = drag;
            if (!d) return stop();
            const over = d.ghost ? slotAt(e) : null;
            const key = over && over.classList.contains('is-target') ? over.getAttribute('data-ps-slot') : null;
            swallow = !!d.ghost;
            stop();
            setTimeout(() => { swallow = false; }, 0);
            if (key) { this._startOpts.partSlot = key; change(key, d.id, true); }
        };
        root.addEventListener('pointerdown', (e) => {
            const card = e.target.closest('[data-ps-part]');
            if (!card || e.button !== 0) return;
            e.preventDefault();
            stop();
            const ico = card.querySelector('.ps-card-ico');
            const cr = card.getBoundingClientRect();
            drag = { w: cr.width, h: cr.height, gx: e.clientX - cr.left, gy: e.clientY - cr.top, id: card.getAttribute('data-ps-part'), kind: this._startOpts.partSlot.split(':')[0], x: e.clientX, y: e.clientY, html: ico ? ico.innerHTML : '' };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
            window.addEventListener('pointercancel', stop);
        });
        // The click that ends a drag must not also fit the card into the selected slot.
        root.addEventListener('click', (e) => { if (swallow) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    },
    bindPartsStep() {
        const root = this.overlay.querySelector('.ps-parts');
        if (!root) return;
        this.ensureParts();
        this._partHover = null;
        this._partsFocus = undefined;
        const o = this._startOpts;
        this._partsConfig = !!o.config;                                 // back in CONFIGURE if the pilot left it open
        if (this._partsConfig) {
            root.classList.add('is-config');
            root.querySelector('[data-ps-config] span').textContent = 'DONE';
            this.renderPartsShapeBar();
        }
        const change = (key, id, dragged) => {
            const card = id && !dragged ? root.querySelector(`[data-ps-part="${id}"] .ps-card-ico`) : null;   // a dragged part is there already
            const from = card ? card.getBoundingClientRect() : null;       // gone after the re-render
            const art = card ? card.innerHTML : '';
            if (id) o.parts[key] = id; else delete o.parts[key];
            this._partHover = null;
            this.partsFx(key);
            this.savePilotState();
            this.refreshParts();
            if (from) this.flyPartToSlot(root, key, from, art);
        };
        this.bindPartsCardDrag(root, change);
        this.bindPartsTiles(root);
        this.bindPartsKeys(root);
        root.addEventListener('click', (e) => {
            const slot = e.target.closest('[data-ps-slot]');
            const card = e.target.closest('[data-ps-part]');
            const cfg = e.target.closest('[data-ps-config]');
            if (cfg) {
                this._partsConfig = !this._partsConfig;
                root.classList.toggle('is-config', this._partsConfig);
                root.classList.remove('is-switch'); void root.offsetWidth; root.classList.add('is-switch');   // replay the transition
                o.config = this._partsConfig;
                this.savePilotState();
                if (this._partsConfig && this.spineBroken(this.partsModel())) { o.segmentOffset = {}; this.savePilotState(); this.refreshParts(); }
                cfg.querySelector('span').textContent = this._partsConfig ? 'DONE' : 'CONFIGURE SHIP';
                this._editSel = null; this._partsHoverSeg = null; this._partsHoverMod = null;
                this.renderPartsShapeBar();
                return;
            }
            if (e.target.closest('[data-ps-autodeploy]')) { this.autoDeployParts(); return; }
            if (e.target.closest('[data-ps-reset]')) { this.resetPartsShip(); return; }
            const style = e.target.closest('[data-ps-style]');
            if (style) { this.setPartsStyle(style.getAttribute('data-ps-style'), style.getAttribute('data-ps-value')); return; }
            if (slot) {
                const key = slot.getAttribute('data-ps-slot');
                if (e.target.closest('[data-ps-remove]')) { change(key, null); return; }
                const again = this._partsFocus === key;
                const it = again && !o.parts[key] && this.partsInvItems().find((x) => x.id === key);
                // Second click: first try to build a bigger cluster with the neighbours.
                const merged = again && !o.parts[key] && this.mergePartSlots(key);
                if (merged && (merged !== key || this.partsSlotLevel(key) > (it ? it.level : 0))) {
                    this._partsFocus = o.partSlot = merged; this._partHover = null;
                    this.savePilotState(); this.refreshParts();
                    return;
                }
                if (it && it.level > 0) {                                  // second click on a merged slot: take one S of it
                    const r = slot.getBoundingClientRect();
                    const cut = this.splitPartSlot(it, e.clientX > r.left + r.width / 2 ? 1 : 0, e.clientY > r.top + r.height / 2 ? 1 : 0);
                    o.cellPos[cut.out] = cut.tile;
                    this._partsFocus = o.partSlot = cut.out; this._partHover = null;
                    this.partsFx(cut.out); this.savePilotState(); this.refreshParts();
                    return;
                }
                this._partsFocus = again ? null : key;                      // a second click shows everything again
                o.partSlot = key; this._partHover = null; this.refreshParts();
            } else if (card && !e.detail) assign(card);                          // keyboard; the mouse assigns by RMB
            else if (!card) this.clearPartsFocus();
        });
        const assign = (card) => {
            if (card.classList.contains('is-locked')) return;
            const id = card.getAttribute('data-ps-part');
            // Picking the installed part again takes it out (the main gun stays).
            const key = this.partsTargetSlot(id);
            if (!key) return;
            if (o.parts[key] !== id && this.partsSpent() - this.partCost(key, o.parts[key]) + this.partCost(key, id) > vfStartParts.budget(this.currentKit())) return;
            o.partSlot = key;
            change(key, o.parts[key] === id && key !== 'weapon:0' ? null : id);
        };
        root.addEventListener('contextmenu', (e) => {
            const cap = e.target.closest('[data-ps-capsule]');
            if (cap) { e.preventDefault(); this.deployCapsule(cap.getAttribute('data-ps-capsule')); return; }
            const card = e.target.closest('[data-ps-part]');
            if (card) { e.preventDefault(); assign(card); return; }
            const slot = e.target.closest('[data-ps-slot]');
            if (!slot) return;
            e.preventDefault();
            const fitted = slot.getAttribute('data-ps-slot');
            if (o.parts[fitted]) { change(fitted, null); return; }              // RMB on a fitted slot takes the part out
            const r = slot.getBoundingClientRect();
            this.packPartSlot(slot.getAttribute('data-ps-slot'), e.clientX > r.left + r.width / 2 ? 1 : 0, e.clientY > r.top + r.height / 2 ? 1 : 0);
        });
        const inv = root.querySelector('[data-ps="cargo"]');
        this._slotHover = null;
        inv.addEventListener('mouseover', (e) => {
            const slot = e.target.closest('[data-ps-slot]');
            const key = slot ? slot.getAttribute('data-ps-slot') : null;
            if (key !== this._slotHover) { this._slotHover = key; this.renderPartsInfo(); }
        });
        inv.addEventListener('mouseleave', () => { this._slotHover = null; this.renderPartsInfo(); });
        root.querySelector('.ps-parts-inv').addEventListener('mouseover', (e) => this.showPartsHoverInfo(e.target.closest('[data-ps-part], [data-ps-slot], [data-ps-capsule]')));
        root.querySelector('.ps-parts-inv').addEventListener('mouseleave', () => this.showPartsHoverInfo(null));
        const offer = root.querySelector('[data-ps="offer"]');
        // A card of another kind first selects a slot of its kind (empty one first), then works as usual.
        const pickKind = (e) => {
            const card = e.target.closest('[data-ps-part]');
            const kind = card && card.getAttribute('data-ps-kind');
            if (!kind || o.partSlot.split(':')[0] === kind) return;
            const slots = this.partsInvItems().filter((it) => !it.capsule && it.kind === kind);
            const slot = slots.find((it) => !o.parts[it.id]) || slots[0];
            if (slot) o.partSlot = slot.id;
        };
        ['mouseover', 'pointerdown', 'contextmenu'].forEach((type) => offer.addEventListener(type, pickKind, true));
        offer.addEventListener('mouseover', (e) => {
            const card = e.target.closest('[data-ps-part]');
            const id = card ? card.getAttribute('data-ps-part') : null;
            if (id !== this._partHover) { this._partHover = id; this.renderPartsInfo(); }
        });
        offer.addEventListener('mouseleave', () => { this._partHover = null; this.renderPartsInfo(); });
        this.bindPartsDrag(root.querySelector('.ps-parts-canvas'));
        this.refreshParts();
        this.startPartsPreview();
    },
    /** Any fitted gun arms the ship: the nose slot can be missing or left empty. */
    partsArmed() {
        const picks = this.ensureParts();
        return this.startSlotPlan().some((s) => s.kind === 'weapon' && !!picks[s.kind + ':' + s.index]);
    },
    refreshParts() {
        const root = this.overlay && this.overlay.querySelector('.ps-parts');
        if (!root) return;
        const o = this._startOpts;
        const picks = this.ensureParts();
        const plan = this.startSlotPlan();
        const open = plan.filter((s) => s.index < (Number(o.deployed[s.kind]) || 0) && !this.partsAbsorbed(s.kind + ':' + s.index) && !o.packed[s.kind + ':' + s.index]);
        if (!open.some((s) => s.kind + ':' + s.index === o.partSlot)) o.partSlot = open.length ? open[0].kind + ':' + open[0].index : 'weapon:0';
        // The lit tile and the filtered list are one thing: whatever is lit is what the list shows.
        if (this._partsFocus !== null && !this.partsInvItems().some((it) => !it.capsule && it.id === this._partsFocus)) this._partsFocus = o.partSlot;
        root.querySelector('[data-ps="cargo"]').innerHTML = this.partsCargoHtml();
        const budget = vfStartParts.budget(this.currentKit());
        // An overdrawn save (older builds allowed it) gives its last parts back.
        for (let i = plan.length - 1; i > 0 && this.partsSpent() > budget; i--) delete picks[plan[i].kind + ':' + plan[i].index];
        const spent = this.partsSpent();
        const next = this.overlay.querySelector('#psSave');              // no ship leaves the dock unarmed
        if (next) { next.disabled = !this.partsArmed(); next.title = this.partsArmed() ? '' : 'Unpack the weapon capsule and fit a weapon'; }
        // One section per kind that still has an empty unpacked slot (plus the selected slot's kind).
        const selected = o.partSlot;
        const emptyOf = (kind) => open.find((sl) => sl.kind === kind && !picks[sl.kind + ':' + sl.index]);
        // A slot the pilot picked narrows the list to its kind and size.
        const focus = this.partsInvItems().find((it) => !it.capsule && it.id === this._partsFocus);
        const kinds = focus ? [focus.kind]
            : Object.keys(this.PART_KINDS);                             // nothing selected = nothing filtered
        const sections = kinds.map((kind) => {
            const spare = emptyOf(kind), taken = open.find((sl) => sl.kind === kind);
            o.partSlot = selected.split(':')[0] === kind ? selected : kind + ':' + ((spare || taken || {}).index || 0);    // what this section fits into
            const html = this.partsOfferSection(kind, budget - spent, kinds.length === 1, focus ? focus.level : null);
            o.partSlot = selected;
            return html;
        }).join('');
        // Another slot or size in the list: start it from the top again.
        const view = focus ? focus.id + ':' + focus.level : 'all';
        const offer = root.querySelector('[data-ps="offer"]');
        const moved = offer.dataset.view !== view;
        offer.dataset.view = view;
        if (moved) offer.scrollTop = 0;
        root.querySelector('[data-ps="offer"]').innerHTML = sections || '<p class="ps-offer-hint">RIGHT-CLICK A CAPSULE TO SEE ITS PARTS</p>';
        this.renderPartsInfo();
    },
    /** One cell per point, coloured by the part it pays for. Hovering shows what a card would
        spend or free; the cells are kept between updates so every change runs as a transition. */
    renderPartsPoints() {
        const box = this.overlay && this.overlay.querySelector('.ps-parts [data-ps="budget"]');
        if (!box) return;
        const o = this._startOpts, picks = this.ensureParts();
        const budget = vfStartParts.budget(this.currentKit());
        const spent = this.partsSpent();
        if (box.childElementCount !== 3 || box.children[1].childElementCount !== budget) {
            box.innerHTML = `<span>POINTS</span><i class="ps-points">${'<u></u>'.repeat(budget)}</i><b></b>`;
        }
        const cells = [];
        this.startSlotPlan().forEach((s) => {
            const key = s.kind + ':' + s.index;
            for (let n = this.partCost(key, picks[key]); n > 0; n--) cells.push({ key, color: this.PART_KINDS[s.kind].color });
        });
        const hover = this._partHover;
        const fitted = hover ? Object.keys(picks).find((k) => picks[k] === hover) : this._slotHover;   // already paid for
        const target = hover && !fitted ? this.partsTargetSlot(hover) : null;
        const delta = target ? this.partCost(target, hover) - this.partCost(target, picks[target]) : 0;
        let free = Math.max(0, -delta);
        for (let i = cells.length - 1; i >= 0 && free > 0; i--) if (cells[i].key === target) { cells[i].free = true; free--; }
        const over = spent + delta > budget;
        const add = target ? this.PART_KINDS[target.split(':')[0]].color : '';
        let step = 0;
        Array.from(box.children[1].children).forEach((el, i) => {
            const cell = cells[i];
            const pending = !cell && i < spent + delta;
            const was = el.classList.contains('is-on');
            const changes = was !== !!cell || el.classList.contains('is-add') !== pending;
            el.style.setProperty('--d', (changes ? step++ * 35 : 0) + 'ms');   // cells run one after another
            if (cell || pending) el.style.setProperty('--c', cell ? cell.color : (over ? '#ff5566' : add));   // an emptied cell keeps its colour while it drains
            el.classList.toggle('is-on', !!cell);
            el.classList.toggle('is-add', pending);
            el.classList.toggle('is-free', !!(cell && cell.free));
            el.classList.toggle('is-held', !!(cell && fitted && cell.key === fitted));
            if (cell && !was && box.dataset.ready) {
                el.classList.remove('is-new');
                void el.offsetWidth;
                el.classList.add('is-new');
            }
        });
        box.dataset.ready = '1';
        box.lastElementChild.innerHTML = (delta ? `<em class="${over ? 'is-over' : delta > 0 ? 'is-spend' : 'is-gain'}">${delta > 0 ? '−' : '+'}${Math.abs(delta)}</em>` : '') + `${spent} / ${budget}`;
    },
    clearPartsFocus() {
        if (!this._partsFocus) return;
        this._partsFocus = null;
        this.refreshParts();
    },
    /** The cards of one kind for the slot in o.partSlot; `left` = unspent points. */
    partsOfferSection(kind, left, only, level = null) {
        const o = this._startOpts, picks = o.parts, plan = this.startSlotPlan();
        const cardHtml = (e) => {
            const target = this.partsTargetSlot(e.id) || o.partSlot;    // what the card would replace
            const free = left + this.partCost(target, picks[target]);
            const on = picks[o.partSlot] === e.id;
            const twice = kind === 'ability' || kind === 'defense'
                ? plan.some((s) => s.kind === kind && s.kind + ':' + s.index !== o.partSlot && picks[s.kind + ':' + s.index] === e.id) : false;
            const why = on ? '' : (!this.partsTargetSlot(e.id) ? 'NEEDS M SLOT' : twice ? 'ALREADY FITTED' : (e.cost > free ? 'NOT ENOUGH POINTS' : ''));
            const level = this.partSizeLevel(kind, e.id);
            const tip = `${this.partName(kind, e.id)} · ${'SML'[level]} · ${e.cost} PT${e.special ? ' · PROFILE' : ''}${why ? ' · ' + why : ''}`;
            // Same tile and footprint the part takes in the inventory above.
            return `<button type="button" class="ps-card${on ? ' selected' : ''}${why ? ' is-locked' : ''}" data-ps-part="${e.id}" data-ps-kind="${kind}" data-why="${why}" tabindex="-1" aria-label="${tip}" style="--pk-c:${this.PART_KINDS[kind].color};${place[e.id]}">` +
                `<span class="ps-card-ico">${this.partArtHtml(kind, e.id, level > 1 ? 112 : 56, level > 0 ? 112 : 56)}</span>` +
                `<span class="ps-card-cost">${e.cost}</span></button>`;
        };
        const all = this._partsFocus === null;                        // deselected: every part of every kind
        const list = all || o.deployed[kind] ? this.partsOffer(kind) : [];
        // Every size there is an unpacked slot for (S slots offer S parts, M slots M parts; merging changes it),
        // each in its own rows. A slot size without parts (L) takes the next smaller one.
        const has = list.map((e) => this.partSizeLevel(kind, e.id));
        const levels = level != null ? [level] : this.partsInvItems().filter((it) => !it.capsule && it.kind === kind).map((it) => it.level);
        const sizes = new Set(levels.map((lv) => Math.max(-1, ...has.filter((l) => l <= lv))));
        const shown = list.filter((e) => all || sizes.has(this.partSizeLevel(kind, e.id)))
            .sort((a, b) => this.partSizeLevel(kind, a.id) - this.partSizeLevel(kind, b.id) || (b.special ? 1 : 0) - (a.special ? 1 : 0) || a.cost - b.cost);
        // A fixed 6 × 6 grid; every size starts its own row.
        const cols = 6, place = {}, used = new Set();
        let col = 0, row = 0, rowH = 0, last = -1;
        shown.forEach((e) => {
            const level = this.partSizeLevel(kind, e.id), w = level > 1 ? 2 : 1, h = level > 0 ? 2 : 1;
            if (level !== last || col + w > cols) { row += rowH; col = 0; last = level; }
            rowH = h;
            place[e.id] = `grid-column:${col + 1} / span ${w};grid-row:${row + 1} / span ${h}`;
            for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) used.add((col + x) + ',' + (row + y));
            col += w;
        });
        let empty = '';
        for (let r = 0; r < Math.max(only ? 6 : 1, row + rowH); r++) for (let c = 0; c < cols; c++) if (!used.has(c + ',' + r)) empty += `<i style="grid-column:${c + 1};grid-row:${r + 1}"></i>`;
        return shown.length
            ? `<h3 data-ps-head="${kind}" style="--pk-c:${this.PART_KINDS[kind].color}">${this.partIconHtml(kind, null, 18)}<span>${this.PART_KINDS[kind].label} PARTS</span></h3><div class="ps-offer-grid" style="--cols:${cols};--pk-c:${this.PART_KINDS[kind].color}">${shown.map(cardHtml).join('')}${empty}</div>` : '';
    },
    /** The part travels from its card into the slot, which pops when it lands. */
    flyPartToSlot(root, key, from, art) {
        const slot = root.querySelector(`[data-ps-slot="${key}"]`);
        if (!slot || !slot.animate || document.documentElement.hasAttribute('data-vf-performance')) return;
        const to = slot.getBoundingClientRect();
        const fly = document.createElement('div');
        fly.className = 'ps-drag-ghost ps-fly';
        fly.style.setProperty('--pk-c', slot.style.getPropertyValue('--pk-c'));
        fly.innerHTML = art;
        document.documentElement.appendChild(fly);
        const ico = slot.querySelector('.ps-slot-ico');
        slot.classList.remove('is-fx');
        if (ico) ico.style.visibility = 'hidden';
        // One straight move on the compositor (transform only), starting fast and settling into the slot.
        Object.assign(fly.style, { left: (to.left + to.width / 2) + 'px', top: (to.top + to.height / 2) + 'px', width: to.width + 'px', height: to.height + 'px' });
        const dx = from.left + from.width / 2 - to.left - to.width / 2, dy = from.top + from.height / 2 - to.top - to.height / 2;
        const done = () => {
            fly.remove();
            if (!ico) return;
            ico.style.visibility = '';
            slot.animate([{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 120, easing: 'ease-out' });
        };
        const run = fly.animate([
            { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})` },
            { transform: 'translate(-50%, -50%)' }
        ], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
        run.onfinish = done;
        run.oncancel = done;
    },

    PART_STATS: {
        'DAMAGE': ['statDamage', '#ff9d3c'], 'DPS': ['statWeapon', '#ff6a4a'], 'SHOTS': ['statWeapon', '#ffb37a'],
        'FIRE RATE': ['statWeapon', '#ffd24a'], 'COOLDOWN': ['statAbilities', '#9ab4c8'], 'DURATION': ['statAbilities', '#9ab4c8'],
        'SHOT SPEED': ['statSpeed', '#8fe3ff'], 'SPEED': ['statSpeed', '#5ad1ff'], 'PIERCE': ['statDamage', '#e0b0ff'],
        'AMMO': ['statEnergy', '#ffb04a'],
        'ENERGY / SHOT': ['statEnergy', '#ffd24a'], 'ENERGY COST': ['statEnergy', '#ffd24a'], 'DRAIN': ['statEnergy', '#ffb04a'],
        'CAPACITY': ['statEnergy', '#6dff8a'], 'ENERGY': ['statEnergy', '#6dff8a'], 'REGEN': ['statEnergy', '#9dffc4'],
        'ARMOR': ['statArmor', '#c9b28a'], 'SHIELD': ['statShield', '#7aa8ff'], 'SHIELD TYPE': ['statShield', '#7aa8ff'],
        'REFLECT': ['statShield', '#ffd24a'], 'ABSORB': ['statShield', '#6dff8a'], 'DODGE': ['statAbilities', '#c9a8ff'],
        'TIER': ['statHealth', '#d8d8e8'], 'HULL': ['statHealth', '#ff7a6a'], 'GUN DPS': ['statWeapon', '#ff6a4a']
    },
    partStatIconHtml(label) {
        const [icon, color] = this.PART_STATS[label] || ['statAbilities', '#c8d0e0'];
        const ir = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer : null;
        return ir ? String(ir.imgHtml(icon, 14, 'hs-pixel', color, false) || '').replace(/\s(?:data-ui-tip|title)="[^"]*"/g, '') : '';
    },
    /** One value: stat icon, label in the stat's colour; a drawback is red. */
    partStatRowHtml(label, value) {
        const color = (this.PART_STATS[label] || [0, '#c8d0e0'])[1];
        const img = this.partStatIconHtml(label);
        const bad = /^[-−]/.test(String(value));
        return `<dt style="color:${color}">${img}<span>${label}</span></dt><dd style="color:${bad ? '#ff6a5a' : color}">${value}</dd>`;
    },

    /** Everything the configs say about a part, as label / value rows. */
    partDetails(kind, id) {
        const rows = [];
        const add = (k, v) => { if (v !== undefined && v !== null && v !== '' && v !== 0) rows.push([k, v]); };
        const slm = shipLoadoutManager;
        const cfg = slm.getModuleConfigEntry(kind, id) || {};
        const round = (v) => Math.round(v * 100) / 100;
        if (kind === 'weapon') {
            const shots = (cfg.bulletCount || 1) * (cfg.burstMode ? (cfg.burstCount || 3) : 1);
            add('DAMAGE', cfg.damage);
            add('SHOTS', shots > 1 ? shots : 0);
            add('COOLDOWN', cfg.cooldown ? cfg.cooldown + ' MS' : 0);
            add('DPS', cfg.cooldown ? Math.round((cfg.damage || 0) * shots * 1000 / cfg.cooldown) : 0);
            add('SHOT SPEED', cfg.speed);
            if (cfg.ammoMax > 0) add('AMMO', cfg.ammoMax + ' ROUNDS');
            else add('ENERGY / SHOT', cfg.energyCost);
            add('PIERCE', cfg.pierce ? 'YES' : 0);
        }
        const es = cfg.energyStats;
        if (es) { add('CAPACITY', es.capacity); add('REGEN', es.regen + ' /S'); add('DRAIN', 'X' + es.efficiency); }
        const e = slm.getAbilityStatEffect ? slm.getAbilityStatEffect(id) : null;
        const pct = (v) => (v > 1 ? '+' : '') + Math.round((v - 1) * 100) + '%';
        if (e) {
            if (e.speedMul) add('SPEED', pct(e.speedMul));
            if (e.damageMul) add('DAMAGE', pct(e.damageMul));
            if (e.fireRateMul) add('FIRE RATE', pct(e.fireRateMul));
            if (e.armor) add('ARMOR', '+' + e.armor);
            if (e.dodge) add('DODGE', '+' + round(e.dodge * 100) + '%');
        }
        if (kind === 'defense' && typeof SHIELD_TYPE_BY_ITEM !== 'undefined' && SHIELD_TYPE_BY_ITEM[id]) {
            const t = SHIELD_TYPES[SHIELD_TYPE_BY_ITEM[id]];
            add('SHIELD TYPE', t.id.toUpperCase());
            if (t.reflect) add('REFLECT', Math.round(t.reflect * 100) + '%');
            if (t.absorb) add('ABSORB', Math.round(t.absorb * 100) + '%');
        }
        add('TIER', cfg.tier);
        return { desc: String(cfg.description || ''), rows };
    },

    /** Under the grids: what lies under the mouse (part, slot or capsule). */
    /** Point use of one part: its cost, the cells it takes (or would take) and what is left. */
    partSpendHtml(kind, id, slotKey) {
        const o = this._startOpts, picks = this.ensureParts();
        const budget = vfStartParts.budget(this.currentKit()), spent = this.partsSpent();
        const held = slotKey && picks[slotKey] === id ? slotKey : Object.keys(picks).find((k) => picks[k] === id);
        const target = held || this.partsTargetSlot(id);
        const cost = this.partCost(held || target || kind + ':0', id);
        const old = !held && target ? this.partCost(target, picks[target]) : 0;      // gets swapped out
        const after = held ? spent : spent - old + cost;
        const short = after - budget;
        // Cells: points of the other parts, then this part's, then what stays free.
        const others = after - cost;
        const cells = Array.from({ length: Math.max(budget, after) }, (_, i) =>
            `<u class="${i < others ? 'is-used' : i < after ? (i < budget ? 'is-part' : 'is-part is-short') : ''}"></u>`).join('');
        const left = short > 0 ? `<b class="is-short">${short} PT SHORT</b>` : `<b>${budget - after} LEFT</b>`;
        const note = held ? `FITTED · REMOVING RETURNS ${cost}`
            : old ? `SWAP: ${old} BACK · ${cost} SPENT`
                : `${spent} → ${after} OF ${budget} USED`;
        return `<div class="ps-hi-spend${held ? ' is-held' : ''}"><div class="ps-hi-cost"><strong>${cost}</strong><i>POINT${cost === 1 ? '' : 'S'}</i>${left}</div>` +
            `<div class="ps-hi-cells">${cells}</div><small>${note}</small></div>`;
    },
    showPartsHoverInfo(el) {
        const box = this.overlay && this.overlay.querySelector('.ps-parts [data-ps="hover"]');
        if (!box) return;
        if (!el) { box.innerHTML = ''; return; }
        const o = this._startOpts;
        const slotKey = el.getAttribute('data-ps-slot'), cap = el.getAttribute('data-ps-capsule');
        const kind = cap || (slotKey || o.partSlot).split(':')[0];
        const K = this.PART_KINDS[kind];
        const id = el.getAttribute('data-ps-part') || (slotKey && o.parts[slotKey]) || null;
        let title, meta, lines, rows = [], desc = '';
        if (id) {
            const fitted = Object.keys(o.parts).find((k) => o.parts[k] === id);
            const why = el.getAttribute('data-why');
            title = this.partName(kind, id);
            meta = [K.label, 'SIZE ' + 'SML'[this.partSizeLevel(kind, id)]];
            const d = this.partDetails(kind, id);
            desc = d.desc; rows = d.rows;
            // Extra values only the ability definition knows (cooldown, duration, …) join the table; no repeats.
            const same = { 'MOVE SPEED': 'SPEED', 'ENERGY RECOVERY': 'REGEN' };
            if (kind !== 'weapon') this.partTip(kind, id).split('&#10;').forEach((l) => {
                const m = /^([A-Z ]+): (.+)$/.exec(l);
                const k = m && (same[m[1]] || m[1]);
                if (k && !rows.some((r) => r[0] === k)) rows.push([k, m[2]]);
            });
            lines = [];
            lines.push(why || (fitted ? 'RIGHT-CLICK TO TAKE OUT' : 'RIGHT-CLICK OR DRAG TO FIT'));
        } else if (cap) {
            title = K.label + ' CAPSULE';
            meta = [el.textContent.trim() + ' SLOTS'];
            lines = ['RIGHT-CLICK TO UNPACK ONE SLOT', 'DRAG TO MOVE'];
        } else {
            title = K.label + ' SLOT';
            meta = ['SIZE ' + 'SML'[this.partsSlotLevel(slotKey)], 'EMPTY'];
            lines = ['RIGHT-CLICK PACKS IT', 'DRAG TO MOVE OR CONNECT'];
        }
        const art = id ? this.partArtHtml(kind, id, 64, 64) : this.partIconHtml(kind, null, 40);
        const spend = id ? this.partSpendHtml(kind, id, slotKey) : '';
        // How the part is fed: energy and ammo in one plain sentence.
        const ammo = id && kind === 'weapon' ? Number((shipLoadoutManager.getModuleConfigEntry(kind, id) || {}).ammoMax) || 0 : 0;
        const feed = kind === 'weapon' && id ? (ammo > 0
            ? `Fires from its own magazine of ${ammo} rounds and takes no energy per shot. The ship still needs an energy core to fire at all.`
            : 'Every shot takes energy from the energy core; it recharges by itself. No core or an empty core: the guns stay silent.')
            : kind === 'energy' ? 'The ship\'s power supply for guns and shields. Without a core neither of them works.' : '';
        box.style.setProperty('--pk-c', K.color);
        box.innerHTML = `<div class="ps-hi-head"><span class="ps-card-ico ps-hi-art">${art}</span><div><h3 style="color:${K.color}">${title}</h3><small>${meta.join(' · ')}</small></div></div>` +
            (desc ? `<p>${desc}</p>` : '') +
            (rows.length ? `<dl>${rows.map(([k, v]) => this.partStatRowHtml(k, v)).join('')}</dl>` : '') + (feed ? `<p>${feed}</p>` : '') + spend +
            lines.map((l) => `<span class="ps-hi-hint">${l}</span>`).join('');
    },

    /** Damage per second of all fitted guns, with the abilities' damage and fire-rate factors. */
    partsGunDps(m) {
        const wcm = typeof weaponConfigManager !== 'undefined' ? weaponConfigManager : null;
        const list = ((m.loadout || {}).weaponSlots || []).filter(Boolean);
        const sum = wcm ? list.reduce((n, id) => {
            const w = wcm.getWeapon(id);
            return w ? n + (w.damage || 0) * (w.bulletCount || 1) * (w.burstMode ? (w.burstCount || 3) : 1) * 1000 / (w.cooldown || 300) : n;
        }, 0) : 0;
        return Math.round(sum * (m.abilityDamageMul || 1) * (m.abilityFireRateMul || 1));
    },

    /** Right column: what the shown part does, and the ship values with and without it. */
    renderPartsInfo() {
        this.renderPartsPoints();
        this.syncPartsSplit();
        const el = this.overlay && this.overlay.querySelector('.ps-parts [data-ps="stats"]');
        if (!el) return;
        const o = this._startOpts;
        const kind = o.partSlot.split(':')[0];
        const id = this._partHover || o.parts[o.partSlot] || null;
        // A card changes only the values. One that is fitted already (or a fitted slot) shows what it is worth.
        const target = this._partHover ? this.partsTargetSlot(this._partHover) : null;
        const fitted = this._partHover ? Object.keys(o.parts).find((k) => o.parts[k] === this._partHover) : this._slotHover;
        const held = fitted && o.parts[fitted] ? fitted : null;
        const over = target && !held ? { [target]: this._partHover } : null;
        const current = this.partsModel();
        const before = held ? this.partsModel({ [held]: null }) : current;
        const after = over ? this.partsModel(over) : current;
        // The ship in the middle keeps what is fitted.
        this._partsPreviewModel = current;
        // Bare hull: every part's share shows as the coloured end of its bar.
        const bare = this.partsModel(Object.fromEntries(this.startSlotPlan().map((sl) => [sl.kind + ':' + sl.index, null])));
        const num = (k, d) => (m) => Math.round((Number(m[k]) || d || 0) * 100) / 100;
        const pct = (k, d) => (m) => Math.round((Number(m[k]) || d || 0) * 100);
        const STATS = [                                                  // offence first, then movement, defence, energy
            ['DAMAGE', pct('abilityDamageMul', 1), '%', '#ff9d3c', 160], ['GUN DPS', (m) => this.partsGunDps(m), '', '#ff6a4a', 120],
            ['FIRE RATE', pct('abilityFireRateMul', 1), '%', '#ffd24a', 160], ['SPEED', num('speed'), '', '#5ad1ff', 6],
            ['HULL', num('maxHealth'), '', '#ff7a6a', 120], ['ARMOR', num('armor'), '', '#c9b28a', 20],
            ['SHIELD', num('shieldMax'), '', '#7aa8ff', 60], ['DODGE', pct('abilityDodge'), '%', '#c9a8ff', 45],
            ['ENERGY', num('maxEnergy'), '', '#6dff8a', 250], ['REGEN', num('energyRegen'), '/s', '#9dffc4', 60]
        ];
        const last = this._partsStatLast || {};
        const now = {};
        const rows = STATS.map(([label, get, u, color, scale]) => {
            const base = get(bare), cur = get(before), next = get(after);
            now[label] = next;
            // Hovering: what this part would change. Otherwise: what the fitted parts add.
            const from = over ? cur : (held ? cur : base);
            const d = Math.round((next - from) * 100) / 100;
            const max = Math.max(scale, next, from) || 1;
            const lo = Math.min(from, next) / max * 100, diff = Math.abs(next - from) / max * 100;
            const dir = d > 0 ? 'up' : (d < 0 ? 'down' : '');
            const flash = label in last && last[label] !== next ? (next > last[label] ? ' is-up' : ' is-down') : '';
            return `<div class="ps-stat${flash}" style="--st:${color}"><strong>${this.partStatIconHtml(label)}</strong><span>${label}</span>` +
                `<em class="${dir}">${d ? ((over || held) ? from + u + ' → ' : '') + (d > 0 ? '▲ +' : '▼ ') + d + u : ''}</em><b class="${dir}">${next}${u}</b>` +
                `<i><u style="width:${lo}%"></u><u class="${dir}" style="width:${diff}%"></u></i></div>`;
        }).join('');
        this._partsStatLast = now;
        el.innerHTML = rows;                      // part details sit under the inventory
    },

    /** Nose, core and aft always stay in this order, top to bottom, without overlapping. */
    spineBroken(model) {
        const by = {};
        (model.layout.segments || []).forEach((g) => { by[g.id] = g; });
        const pairs = [[by.front, by.center], [by.center, by.back]];
        return pairs.some(([a, b]) => a && b && a.y + a.height > b.y + 1);
    },
    /**
     * Move one area of the spine by `d` layout units. Positions are computed from the drag start: the core
     * pushes the nose / aft in front of it, nose and aft stop flush at the core.
     */
    moveSpineArea(drag, d) {
        const by = {};
        drag.segs.forEach((g) => { by[g.id] = g; });
        const H = drag.h || 1;
        const off = (id) => Number((drag.all[id] || {}).y) || 0;
        const gap = (a, b) => (by[a] && by[b] ? Math.max(0, by[b].y - by[a].y - by[a].height) : Infinity);
        const up = (id) => (-1 - off(id)) * H, down = (id) => (1 - off(id)) * H;   // stored offsets end at ±1
        const move = {};
        if (drag.id === 'center') {
            const lo = Math.max(up('center'), by.front ? up('front') - gap('front', 'center') : -Infinity);
            const hi = Math.min(down('center'), by.back ? down('back') + gap('center', 'back') : Infinity);
            d = Math.max(lo, Math.min(hi, d));
            move.center = d;
            if (by.front) move.front = Math.min(0, d + gap('front', 'center'));
            if (by.back) move.back = Math.max(0, d - gap('center', 'back'));
        } else if (drag.id === 'front') {
            move.front = Math.max(up('front'), Math.min(down('front'), gap('front', 'center'), d));
        } else {
            move[drag.id] = Math.min(down(drag.id), Math.max(up(drag.id), -gap('center', 'back'), d));
        }
        const all = JSON.parse(JSON.stringify(drag.all));
        Object.keys(move).forEach((id) => { if (move[id]) all[id] = { x: 0, y: off(id) + move[id] / H }; });
        this._startOpts.segmentOffset = all;
        return this.partsModel();
    },

    /** Carries connected slots into the profile, in the form the station uses (slotMerge + size). */
    applyMergedSlots(p, ship) {
        const merge = this._startOpts.merge || {};
        if (!Object.keys(merge).length) return;
        const all = p.shipUpgrades || (p.shipUpgrades = {});
        const e = all[ship] || (all[ship] = { frameLevel: 0 });
        // Sizes first: asking for a base size reads the loadout, which would drop donors of a slot not yet grown.
        Object.keys(merge).forEach((key) => {
            const [kind, i] = key.split(':');
            const level = merge[key].length, base = shipLoadoutManager.getSlotBaseSizeLevel(ship, kind, Number(i));
            if (level >= base) (e.slotLevels = e.slotLevels || {})[key] = level - base;
            else (e.slotSizeOverride = e.slotSizeOverride || {})[key] = level;
            // A gun mount with an M base swallows slots without growing past it: remember they are meant to be gone.
            (e.slotDonorFloor = e.slotDonorFloor || {})[key] = level;
        });
        e.slotMerge = JSON.parse(JSON.stringify(merge));
    },

    applyPartsStyles(L, styles) {
        shipLoadoutManager.applyLinkStyles(L, styles);
    },

    /** Writes picks and moved areas into the new profile (after the start options). */
    applyPickedParts(p) {
        if (!this._startOpts || !this._startOpts.parts || typeof shipLoadoutManager === 'undefined') return;
        const slm = shipLoadoutManager;
        const ship = p.activeShipId;
        const picked = this.pickedLoadout();
        if (!p.parts || typeof p.parts !== 'object') p.parts = {};
        Object.keys(picked).forEach((bucket) => {
            const count = {};
            picked[bucket].filter(Boolean).forEach((id) => { count[id] = (count[id] || 0) + 1; });
            const own = p.parts[bucket] && typeof p.parts[bucket] === 'object' ? p.parts[bucket] : (p.parts[bucket] = {});
            Object.keys(count).forEach((id) => { own[id] = Math.max(count[id], Number(own[id]) || 0); });
        });
        const L = slm.getLoadout(ship);
        L.weaponSlots = picked.weapons.slice();
        L.weapons = L.weaponSlots.filter(Boolean);
        ['defenses', 'abilities', 'energy'].forEach((k) => { L[k] = picked[k].filter(Boolean); });
        L.slotLists = {};
        L.segmentOffset = JSON.parse(JSON.stringify(this._startOpts.segmentOffset || {}));
        L.segmentScale = JSON.parse(JSON.stringify(this._startOpts.segmentScale || {}));
        L.moduleOffsets = JSON.parse(JSON.stringify(this._startOpts.moduleOffsets || {}));
        L.weaponMounts = Object.assign({}, L.weaponMounts, this._startOpts.weaponMounts);
        this.applyPartsStyles(L, this._startOpts.styles);
        if (this._startOpts.wingSpread != null) L.wingOffsetX = this._startOpts.wingSpread;
        if (this._startOpts.wingRotation != null) L.wingRotation = this._startOpts.wingRotation;
        slm.setLoadout(ship, L);
        const shapes = this._startOpts.segmentShapes || {};
        Object.keys(shapes).forEach((area) => {
            const all = p.segmentShapeVariants || (p.segmentShapeVariants = {});
            const own = all[ship] || (all[ship] = {});
            (area === 'wing' ? ['wing', 'wingLeft', 'wingRight'] : [area]).forEach((id) => { own[id] = shapes[area]; });
        });
        this.applyMergedSlots(p, ship);
    }
});
