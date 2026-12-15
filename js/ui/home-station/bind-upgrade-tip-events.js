"use strict";

// Station upgrade tree: per-faction naming (display only — costs / effects stay in economy-config).
const UPG_FLAVOR = {
    terran: {
        title: 'UGDF STATION GRID',
        trees: { core: 'COMMAND', vault: 'SUPPLY', fleet: 'FLEET', cargo: 'LOGISTICS', drive: 'DRIVE', power: 'POWER', diplo: 'DIPLO' },
        nodes: { core: 'COMMAND DECK', storage: 'SUPPLY DEPOT', hangar: 'FLIGHT DECK', cargo: 'LOGISTICS BAY', impulse_drive: 'IMPULSE ENGINES', reactor: 'FUSION REACTOR',
            compactor: 'SCRAP PRESS', docking_ring: 'DOCKING RING', fabricator: 'FIELD FABRICATOR', warp_drive: 'WARP CORE', cooling: 'COOLANT GRID', refinery: 'ORE REFINERY',
            drone_bay: 'DRONE BAY', sensors: 'RADAR ARRAY', nav_computer: 'NAV COMPUTER', foundry: 'NANO FOUNDRY', quantum_array: 'QUANTUM ARRAY', stargate: 'STARGATE LINK',
            vault_omega: 'OMEGA DEPOT', fleet_yard: 'FLEET YARD', embassy: 'EMBASSY', trade_desk: 'TRADE DESK', war_room: 'WAR ROOM' }
    },
    kronax: {
        title: 'KRONAX WAR NEST',
        trees: { core: 'NEST', vault: 'HOARD', fleet: 'WARFLEET', cargo: 'SPOILS', drive: 'STRIKE', power: 'FORGE', diplo: 'TRUCE' },
        nodes: { core: 'WAR NEST', storage: 'TROPHY VAULT', hangar: 'CLAW HANGAR', cargo: 'SPOILS HOLD', impulse_drive: 'STRIKE DRIVE', reactor: 'FORGE REACTOR',
            compactor: 'SLAG PRESS', docking_ring: 'RAID BERTHS', fabricator: 'WAR FORGE', warp_drive: 'JUMP FORGE', cooling: 'QUENCH GRID', refinery: 'SMELTER',
            drone_bay: 'HUNTER BAY', sensors: 'SCENT ARRAY', nav_computer: 'HUNT CHART', foundry: 'NANO FORGE', quantum_array: 'SHARD ARRAY', stargate: 'RAID GATE',
            vault_omega: 'OMEGA HOARD', fleet_yard: 'WARFLEET YARD', embassy: 'TRUCE HALL', trade_desk: 'TRIBUTE DESK', war_room: 'WAR COUNCIL' }
    },
    voidborn: {
        title: 'VOIDBORN RING SANCTUM',
        trees: { core: 'HEART', vault: 'ECHO', fleet: 'RINGS', cargo: 'PHASE', drive: 'DRIFT', power: 'VOID', diplo: 'CONCLAVE' },
        nodes: { core: 'VOID HEART', storage: 'ECHO VAULT', hangar: 'RING DOCK', cargo: 'PHASE HOLD', impulse_drive: 'DRIFT DRIVE', reactor: 'VOID REACTOR',
            compactor: 'ENTROPY PRESS', docking_ring: 'ORBIT RING', fabricator: 'SHAPING LOOM', warp_drive: 'RIFT ENGINE', cooling: 'STILL GRID', refinery: 'SHADE REFINERY',
            drone_bay: 'WISP BAY', sensors: 'WHISPER ARRAY', nav_computer: 'STAR LOOM', foundry: 'DREAM FOUNDRY', quantum_array: 'ECLIPSE ARRAY', stargate: 'RIFT GATE',
            vault_omega: 'OMEGA ABYSS', fleet_yard: 'HOLLOW YARD', embassy: 'CONCLAVE', trade_desk: 'OFFERING DESK', war_room: 'OMEN ROOM' }
    },
    pirate: {
        title: 'PIRATE SCRAP HAVEN',
        trees: { core: 'HQ', vault: 'STASH', fleet: 'DOCKS', cargo: 'LOOT', drive: 'RUN', power: 'JUNK', diplo: 'DEALS' },
        nodes: { core: 'SCRAP HQ', storage: 'STASH', hangar: 'SCRAP DOCKS', cargo: 'SMUGGLER HOLD', impulse_drive: 'JURY-RIG DRIVE', reactor: 'BOOTLEG REACTOR',
            compactor: 'JUNK CRUSHER', docking_ring: 'RAFT BERTHS', fabricator: 'CHOP SHOP', warp_drive: 'SKIP DRIVE', cooling: 'DUCT-TAPE COOLING', refinery: 'STILL & SMELTER',
            drone_bay: 'SCAV DRONES', sensors: 'SCANNER RIG', nav_computer: 'PIRATE CHARTS', foundry: 'BACK-ALLEY FOUNDRY', quantum_array: 'WILD ARRAY', stargate: 'SMUGGLER GATE',
            vault_omega: 'BLACK VAULT', fleet_yard: 'ARMADA YARD', embassy: 'PARLEY DECK', trade_desk: 'FENCE DESK', war_room: 'RAID ROOM' }
    },
    machine: {
        title: 'MACHINE CORE LATTICE',
        trees: { core: 'NODE', vault: 'ARCHIVE', fleet: 'ASSEMBLY', cargo: 'FREIGHT', drive: 'THRUST', power: 'FLUX', diplo: 'PROTOCOL' },
        nodes: { core: 'CORE NODE', storage: 'DATA VAULT', hangar: 'ASSEMBLY BAY', cargo: 'FREIGHT GRID', impulse_drive: 'THRUST ARRAY', reactor: 'FLUX REACTOR',
            compactor: 'COMPRESSOR UNIT', docking_ring: 'DOCK LATTICE', fabricator: 'AUTO-FABRICATOR', warp_drive: 'WARP MATRIX', cooling: 'THERMAL LATTICE', refinery: 'REFINING UNIT',
            drone_bay: 'SWARM BAY', sensors: 'SENSOR GRID', nav_computer: 'NAV PROCESSOR', foundry: 'NANO ASSEMBLER', quantum_array: 'QUANTUM LATTICE', stargate: 'GATE PROTOCOL',
            vault_omega: 'OMEGA ARCHIVE', fleet_yard: 'FLEET MATRIX', embassy: 'PROTOCOL HUB', trade_desk: 'EXCHANGE NODE', war_room: 'TACTICS CORE' }
    }
};

/** Branch colours as one family around the faction accent (hue steps), not a rainbow. */
function upgFactionPalette(factionId) {
    let accent = '#4ec4ff';
    try {
        if (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle) {
            const st = factionShipStyles.getFactionStyle(factionId);
            if (st && /^#[0-9a-f]{6}$/i.test(st.accent || '')) accent = st.accent;
        }
    } catch (e) { /* default accent */ }
    const n = parseInt(accent.slice(1), 16);
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0; const l = (mx + mn) / 2; const d = mx - mn;
    const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (d) {
        if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
        h *= 60; if (h < 0) h += 360;
    }
    const steps = [0, 22, -22, 44, -44, 66, -66]; // core, vault, fleet, cargo, drive, power, diplo
    const light = [62, 58, 66, 60, 68, 56, 64];
    return steps.map(function (dh, i) {
        return 'hsl(' + Math.round((h + dh + 360) % 360) + ' ' + Math.round(Math.max(45, Math.min(95, sat * 100 + 10))) + '% ' + light[i] + '%)';
    });
}

// The station trees are shown in three clusters, one at a time.
const UPG_CLUSTERS = [
    { id: 'base', label: 'BASE', icon: 'hsStores', color: '#ffd24a', trees: ['core', 'vault', 'cargo'] },
    { id: 'fleet', label: 'FLEET', icon: 'hsShip', color: '#6dff8a', trees: ['fleet', 'design', 'yard', 'drive', 'power'] },
    { id: 'path', label: 'PATH', icon: 'hsUpgrade', color: '#ff7ac8', trees: ['diplo', 'faction', 'armory'] }
];

/** Footer values, shared by the bar and its hover preview: [key, icon, label, format]. */
const UPG_SUMMARY = [
    ['store', 'hsStores', 'STORE', (s) => String(s.resourceCap)],
    ['cargo', 'hsCargo', 'CARGO', (s) => String(s.cargoCap)],
    ['ships', 'hsShip', 'SHIPS', (s) => String(s.shipSlots)],
    ['craft', 'hsCraft', 'CRAFT', (s) => `-${Math.round((s.craftDiscount || 0) * 100)}%`],
    ['drop', 'hsBlueprint', 'BP DROP', (s) => `+${Math.round((s.dropBonus || 0) * 1000) / 10}%`],
    ['warp', 'hsUpgrade', 'WARP', (s) => 'L' + (s.warpDrive || 0)]
];

/** What each tree is for; shown when its name is hovered. */
const UPG_TREE_INFO = {
    core: 'The station itself: the command deck and how it is run.',
    vault: 'Storage: more room for resources and items.',
    fleet: 'Your hangar: ship slots and fleet services.',
    cargo: 'Cargo: how much you bring home from a mission.',
    drive: 'Station engines and travel between worlds.',
    power: 'Reactor and power supply.',
    diplo: 'Diplomacy: factions and trade.',
    armory: 'Weapons built by the station.',
    design: 'Hull areas and shapes of your ships.',
    yard: 'Hull size and new ship classes.',
    faction: 'Your faction\'s own doctrine with fleet-wide bonuses.'
};

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    /** Arrows and faded edges wherever the tree goes on; a click scrolls there. */
    bindUpgradeScrollHints(scroll) {
        const wrap = scroll && scroll.parentElement;
        if (!wrap || wrap.dataset.hints) return;
        wrap.dataset.hints = '1';
        const sync = () => {
            const x = scroll.scrollWidth - scroll.clientWidth, y = scroll.scrollHeight - scroll.clientHeight;
            // Padding and the trailing gap are empty: only hint when real content is out of view.
            wrap.classList.toggle('has-left', scroll.scrollLeft > 30);
            wrap.classList.toggle('has-right', x - scroll.scrollLeft > 30);
            wrap.classList.toggle('has-up', scroll.scrollTop > 30);
            wrap.classList.toggle('has-down', y - scroll.scrollTop > 56);
        };
        scroll.addEventListener('scroll', sync, { passive: true });
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(sync).observe(scroll);
        wrap.querySelectorAll('[data-upg-more]').forEach((btn) => btn.addEventListener('click', () => {
            const d = btn.getAttribute('data-upg-more');
            scroll.scrollBy({
                left: (d === 'right' ? 1 : d === 'left' ? -1 : 0) * scroll.clientWidth * 0.6,
                top: (d === 'down' ? 1 : d === 'up' ? -1 : 0) * scroll.clientHeight * 0.6,
                behavior: 'smooth'
            });
        }));
        requestAnimationFrame(sync);
    },

    /** Warning before committing to one of the exclusive trees. */
    openUpgradePathWarning(path, onAccept) {
        const profile = this.getProfile();
        const name = (id) => {
            const fac = UPG_FLAVOR[profile.faction] ? profile.faction : 'terran';
            return id === 'doctrine' ? FACTION_UPGRADE_TREES[fac][0] : UPG_FLAVOR[fac].trees.diplo;
        };
        const other = path === 'diplo' ? 'doctrine' : 'diplo';
        const modal = document.createElement('div');
        modal.className = 'hs-res-buy-modal hs-upg-path-modal';
        modal.setAttribute('role', 'alertdialog');
        modal.setAttribute('aria-modal', 'true');
        modal.innerHTML =
            `<div class="hs-res-buy-dialog">` +
            `<div class="hs-res-buy-head"><h3>ONE PATH ONLY</h3><p class="hs-res-buy-sub">CHOOSE ${name(path)}?</p></div>` +
            `<p class="hs-upg-path-text"><b>${name(other)}</b> will be closed for this profile. This cannot be undone.</p>` +
            `<div class="hs-res-buy-actions">` +
            `<button type="button" class="action-button hs-res-buy-close" data-path-cancel data-nav-item>CANCEL</button>` +
            `<button type="button" class="action-button" data-path-accept data-nav-item>ACCEPT</button>` +
            `</div></div>`;
        this.hideUpgradeTip();
        this.overlay.appendChild(modal);
        modal.querySelector('[data-path-cancel]').addEventListener('click', () => modal.remove());
        modal.querySelector('[data-path-accept]').addEventListener('click', () => { modal.remove(); onAccept(); });
        modal.querySelector('[data-path-cancel]').focus();
    },

    /** Hovering a node writes the value after its next level into the footer, in place. */
    previewStationStats(nodeId) {
        const profile = this.getProfile();
        const node = nodeId && economyConfig.getStationUpgradeNode(nodeId);
        const level = node ? profileManager.getStationUpgradeLevel(nodeId, profile) : 0;
        const now = profileManager.getStationStats(profile);
        let next = now;
        if (node && level < node.maxLevel) {
            const home = profile.homeStation || {};
            next = profileManager.getStationStats(Object.assign({}, profile, {
                homeStation: Object.assign({}, home, { upgrades: Object.assign({}, home.upgrades, { [nodeId]: level + 1 }) })
            }));
        }
        UPG_SUMMARY.forEach(([key, , , format]) => {
            const chip = this.overlay.querySelector(`[data-upg-stat="${key}"]`);
            if (!chip) return;
            const value = format(next);
            chip.classList.toggle('is-preview', value !== format(now));
            chip.querySelector('.hs-chip-value').textContent = value;
        });
    },

    bindUpgradeTipEvents() {
        if (!this.overlay) return;
        this.overlay.querySelectorAll('.hs-upg-node').forEach((btn) => {
            const id = btn.getAttribute('data-upgrade-node');
            ['pointerenter', 'focus'].forEach((ev) => btn.addEventListener(ev, () => this.previewStationStats(id)));
            ['pointerleave', 'blur'].forEach((ev) => btn.addEventListener(ev, () => this.previewStationStats(null)));
            btn.addEventListener('pointerenter', () => this.showUpgradeTip(btn));
            btn.addEventListener('pointerleave', () => {
                if (this._upgTipBtn === btn) this.hideUpgradeTip();
            });
            btn.addEventListener('focus', () => this.showUpgradeTip(btn));
            btn.addEventListener('blur', () => {
                if (this._upgTipBtn === btn) this.hideUpgradeTip();
            });
        });
        const scroll = this.overlay.querySelector('.hs-upg-tree-scroll');
        // First render (or a resized window): lay out again with the real pane width.
        if (scroll && scroll.clientWidth && Math.abs(scroll.clientWidth - (this._upgViewW || 0)) > 24) {
            this._upgViewW = scroll.clientWidth;
            // Next frame: the caller is still binding this DOM, a rebuild now would bind buttons twice.
            requestAnimationFrame(() => { if (scroll.isConnected) this.createUI(); });
        }
        this.bindUpgradeScrollHints(scroll);
        this.overlay.querySelectorAll('[data-upg-cluster]').forEach((chip) => {
            chip.addEventListener('click', (e) => {
                e.preventDefault();
                const id = chip.getAttribute('data-upg-cluster');
                if (id === this.upgradeCluster) return;
                this.upgradeCluster = id;
                this.selectedUpgradeNode = null;
                this.createUI();
            });
        });
        // First step into an exclusive tree asks before anything is bought.
        this.overlay.querySelectorAll('.hs-upg-node').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const id = btn.getAttribute('data-upgrade-node');
                const path = profileManager.stationPathToChoose(id, this.getProfile());
                if (!path || this._upgPathAccepted === path) return;
                const reason = profileManager.canUnlockStationUpgrade(id, this.getProfile()).reason;
                if (reason && reason !== 'RESOURCES') return;
                e.stopImmediatePropagation();
                e.preventDefault();
                this.openUpgradePathWarning(path, () => {
                    this._upgPathAccepted = path;
                    btn.click();
                    this._upgPathAccepted = null;
                });
            }, true);
        });
        if (scroll) {
            scroll.addEventListener('scroll', () => {
                if (!this._upgTipBtn) return;
                this.positionUpgradeTip(this._upgTipBtn, this.ensureUpgradeTipHost());
            }, { passive: true });

            let pan = null;
            scroll.addEventListener('contextmenu', (e) => {
                e.preventDefault();
            });
            // Left drag on empty space or right drag anywhere pans. A left
            // press on a node only pans once it moves a few px, so clicks
            // still buy/select.
            scroll.addEventListener('pointerdown', (e) => {
                if (e.button !== 0 && e.button !== 2) return;
                const onNode = !!(e.target.closest && e.target.closest('.hs-upg-node, button, .hs-upg-dock'));
                pan = {
                    x: e.clientX,
                    y: e.clientY,
                    left: scroll.scrollLeft,
                    top: scroll.scrollTop,
                    active: e.button === 2 || !onNode,
                    pointerId: e.pointerId
                };
                if (pan.active) {
                    scroll.classList.add('is-panning');
                    scroll.setPointerCapture(e.pointerId);
                    e.preventDefault();
                }
            });
            scroll.addEventListener('pointermove', (e) => {
                if (!pan) return;
                if (!pan.active) {
                    if (Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 5) return;
                    pan.active = true;
                    pan.dragged = true;
                    scroll.classList.add('is-panning');
                    scroll.setPointerCapture(e.pointerId);
                }
                // Pointer deltas are visual px, scroll offsets CSS px (zoomed GUI).
                const z = window.vfEffectiveZoom ? window.vfEffectiveZoom(scroll) : 1;
                scroll.scrollLeft = pan.left - (e.clientX - pan.x) / z;
                scroll.scrollTop = pan.top - (e.clientY - pan.y) / z;
                e.preventDefault();
            });
            const stopPan = (e) => {
                if (!pan) return;
                this._upgPanSwallowClick = !!pan.dragged;
                pan = null;
                scroll.classList.remove('is-panning');
                if (e && scroll.hasPointerCapture(e.pointerId)) {
                    scroll.releasePointerCapture(e.pointerId);
                }
            };
            // A drag that started on a node must not also click it.
            scroll.addEventListener('click', (e) => {
                if (!this._upgPanSwallowClick) return;
                this._upgPanSwallowClick = false;
                e.stopPropagation();
                e.preventDefault();
            }, true);
            scroll.addEventListener('pointerup', stopPan);
            scroll.addEventListener('pointercancel', stopPan);
        }
    },

    renderStationUpgradeTree(profile) {
        if (typeof economyConfig === 'undefined' || typeof profileManager === 'undefined') {
            return `<p class="hs-muted">Upgrade system unavailable.</p>`;
        }
        const stats = profileManager.getStationStats(profile);
        const order = economyConfig.stationUpgradeOrder || [];
        const nodes = [];
        const byId = {};
        const facId = (UPG_FLAVOR[profile.faction] ? profile.faction : 'terran');
        const flavor = UPG_FLAVOR[facId];
        const pal = upgFactionPalette(facId);
        order.forEach((id) => {
            const base = economyConfig.getStationUpgradeNode(id);
            if (!base || (base.faction && base.faction !== facId)) return;
            // Faction-flavoured copy (name only; effect / cost callbacks are shared).
            const node = flavor.nodes[id] ? Object.assign({}, base, { label: flavor.nodes[id] }) : base;
            nodes.push(node);
            byId[node.id] = node;
        });

        // Independent color-coded trees side-by-side (NOT one hub from CORE).
        const TREES = [
            { id: 'core', root: 'core', color: pal[0], label: flavor.trees.core },
            { id: 'vault', root: 'storage', color: pal[1], label: flavor.trees.vault },
            { id: 'fleet', root: 'hangar', color: pal[2], label: flavor.trees.fleet },
            { id: 'cargo', root: 'cargo', color: pal[3], label: flavor.trees.cargo },
            { id: 'drive', root: 'impulse_drive', color: pal[4], label: flavor.trees.drive },
            { id: 'power', root: 'reactor', color: pal[5], label: flavor.trees.power },
            { id: 'diplo', root: 'embassy', color: pal[6], label: flavor.trees.diplo },
            { id: 'armory', root: 'armory', color: pal[0], label: flavor.trees.armory || 'ARMORY' },
            { id: 'design', root: 'sf_design', color: pal[2], label: 'DESIGN' },
            { id: 'yard', root: 'sf_size', color: pal[3], label: 'SHIPYARD' },
            { id: 'faction', root: 'f_' + facId + '_1', color: pal[0], label: FACTION_UPGRADE_TREES[facId][0] }
        ].filter((t) => byId[t.root]);
        // Each tree has its own colour (tab, nodes, links), on top of its own node shape.
        const TREE_COLORS = { core: '#ffd24a', vault: '#4ad8ff', fleet: '#6dff8a', cargo: '#ff9d3c', drive: '#b98cff', power: '#ff5d5d', diplo: '#ff7ac8', armory: '#e4e8f4', faction: '#c6ff4a', design: '#5ee07a', yard: '#4fa8ff' };
        TREES.forEach((t) => { t.color = TREE_COLORS[t.id]; });
        const selRoot = (id) => {
            let n = byId[id];
            while (n && !TREES.some((t) => t.root === n.id)) n = byId[n.requires];
            const tree = n && TREES.find((t) => t.root === n.id);
            return tree && UPG_CLUSTERS.find((c) => c.trees.indexOf(tree.id) !== -1);
        };
        // The open tab (BASE / FLEET / PATH) survives a reload; null = follow the selected node instead.
        if (this.upgradeCluster === undefined) {
            try { this.upgradeCluster = localStorage.getItem('vfUpgradeCluster') || undefined; } catch (e) { /* not stored */ }
        }
        const cluster = UPG_CLUSTERS.find((c) => c.id === this.upgradeCluster)
            || selRoot(this.selectedUpgradeNode) || UPG_CLUSTERS[0];
        this.upgradeCluster = cluster.id;
        try { localStorage.setItem('vfUpgradeCluster', cluster.id); } catch (e) { /* not stored */ }
        // Entry animation only for a newly opened cluster, not for every rebuild.
        const entering = this._upgShownCluster !== cluster.id;
        if (this._upgViewW) this._upgShownCluster = cluster.id;
        const seen = this._upgSeenLevels || (this._upgSeenLevels = {});
        const shown = cluster.trees.map((id) => TREES.find((t) => t.id === id)).filter(Boolean);

        const kidsByParent = {};
        nodes.forEach((n) => {
            if (!n.requires || !byId[n.requires]) return;
            // No visual parent link from CORE into other trees — each tree is independent.
            if (n.requires === 'core' && !n.coreChain) return;
            if (!kidsByParent[n.requires]) kidsByParent[n.requires] = [];
            kidsByParent[n.requires].push(n);
        });

        const branchOf = {};
        const colorOf = {};
        TREES.forEach((t) => {
            const stack = [t.root];
            while (stack.length) {
                const id = stack.pop();
                if (branchOf[id]) continue;
                branchOf[id] = t.id;
                colorOf[id] = t.color;
                (kidsByParent[id] || []).forEach((k) => stack.push(k.id));
            }
        });

        // Sealed steps keep their place; open ones come first so each cover spans one block.
        const sealOf = {};
        nodes.forEach((n) => { const seal = profileManager.upgradeSeal(n.id, profile); if (seal) sealOf[n.id] = seal; });
        Object.values(kidsByParent).forEach((kids) => kids.sort((x, y) => (sealOf[x.id] ? 1 : 0) - (sealOf[y.id] ? 1 : 0)));

        // Pixel layout: trees grow left to right (one column per level), stacked top to bottom.
        const nodeSize = 72;
        const half = nodeSize / 2;
        const labelW = 80;
        const padL = labelW + 28;          // tree name column left of every tree
        const padX = 24;
        const padY = 8;
        // The deepest tree (6 levels) spans the measured pane width.
        const colW = Math.max(124, Math.floor(((this._upgViewW || 0) - 24 - padL - padX - nodeSize) / 5));
        const sibGap = 100;
        const treeGap = 20;
        const iconPx = 56;

        const posPx = {}; // id -> { x, y } centre
        const labelPos = []; // label position per tree
        let cursorY = padY;

        shown.forEach((t) => {
            // Local coords: root at ly=0; each sibling pack fans around its parent.
            const local = {};
            let minLy = 0;
            let maxLy = 0;
            const place = (id, ly, depth) => {
                local[id] = { ly, lx: depth * colW };
                minLy = Math.min(minLy, ly);
                maxLy = Math.max(maxLy, ly);
                const kids = kidsByParent[id] || [];
                const spread = (kids.length - 1) * sibGap;
                kids.forEach((k, i) => {
                    place(k.id, ly - spread / 2 + i * sibGap, depth + 1);
                });
            };
            place(t.root, 0, 0);

            // Short trees grow tall enough for their upright name.
            const bandH = Math.max(maxLy - minLy + nodeSize, t.label.length * 21 + 28);
            const originY = cursorY + half - minLy + Math.round((bandH - (maxLy - minLy + nodeSize)) / 2);
            labelPos.push({ y: cursorY, h: bandH });
            Object.keys(local).forEach((id) => {
                posPx[id] = {
                    x: Math.round(padL + half + local[id].lx),
                    y: Math.round(originY + local[id].ly)
                };
            });
            cursorY += bandH + treeGap;
        });

        let maxX = 0;
        Object.keys(posPx).forEach((id) => { maxX = Math.max(maxX, posPx[id].x); });
        const treeW = Math.ceil(maxX + half + padX);
        const treeH = Math.ceil(cursorY + padY);

        const centerOf = (node) => posPx[node.id] || { x: 0, y: 0 };

        const covers = [];
        Object.keys(kidsByParent).forEach((pid) => {
            if (!posPx[pid] || sealOf[pid]) return;
            const hidden = [];
            const stack = kidsByParent[pid].filter((k) => sealOf[k.id]);
            const gate = stack.length && sealOf[stack[0].id];
            while (stack.length) {
                const n = stack.pop();
                hidden.push(posPx[n.id]);
                stack.push(...(kidsByParent[n.id] || []));
            }
            if (!hidden.length) return;
            const xs = hidden.map((p) => p.x);
            const ys = hidden.map((p) => p.y);
            covers.push({
                pid, gate, count: hidden.length,
                x: Math.min(...xs) - half - 8, y: Math.min(...ys) - half - 8,
                w: Math.max(...xs) - Math.min(...xs) + nodeSize + 16, h: Math.max(...ys) - Math.min(...ys) + nodeSize + 16
            });
        });

        const linkParts = [];
        Object.keys(kidsByParent).forEach((pid) => {
            if (!posPx[pid] || sealOf[pid]) return;
            const parent = byId[pid];
            const a = centerOf(parent);
            // From the node's edge to a bus halfway to the next column, so no line doubles back.
            const busX = Math.round(a.x + colW / 2);
            const link = (b, x2, lit, branchId, col) => {
                const x1 = a.x + half;
                const d = Math.abs(b.y - a.y) < 8
                    ? `M ${x1} ${a.y} L ${x2} ${b.y}`
                    : `M ${x1} ${a.y} L ${busX} ${a.y} L ${busX} ${b.y} L ${x2} ${b.y}`;
                linkParts.push(
                    `<path class="hs-upg-link${lit}" data-branch="${branchId}" style="--upg-branch:${col}" d="${d}" fill="none"/>`
                );
            };
            kidsByParent[pid].filter((k) => !sealOf[k.id]).forEach((k) => {
                const b = centerOf(k);
                const childLit = profileManager.getStationUpgradeLevel(k.requires, profile) >= (k.requireLevel || 1)
                    ? ' lit'
                    : '';
                link(b, b.x - half, childLit, branchOf[k.id] || branchOf[pid] || 'core', colorOf[k.id] || colorOf[pid] || 'var(--color-primary)');
            });
            const cover = covers.find((c) => c.pid === pid);
            if (cover) {
                const y = Math.max(cover.y + half, Math.min(cover.y + cover.h - half, a.y));
                link({ y }, cover.x, '', branchOf[pid] || 'core', colorOf[pid] || 'var(--color-primary)');
            }
        });

        const legend = UPG_CLUSTERS.map((c) => {
            const on = c === cluster;
            return `<button type="button" class="hs-upg-branch-chip${on ? ' on' : ''}" data-upg-cluster="${c.id}" data-nav-item` +
                ` style="--upg-branch:${c.color}" aria-pressed="${on}">${this.iconHtml(c.icon, 32, 'hs-pixel')}<span>${c.label}</span></button>`;
        }).join('');

        const selectedId = this.selectedUpgradeNode && posPx[this.selectedUpgradeNode] && !sealOf[this.selectedUpgradeNode]
            ? this.selectedUpgradeNode
            : (shown[0] && shown[0].root);

        const nodeButtons = nodes.map((node) => {
            if (!posPx[node.id] || sealOf[node.id]) return '';
            const level = profileManager.getStationUpgradeLevel(node.id, profile);
            const maxed = level >= node.maxLevel;
            const check = profileManager.canUnlockStationUpgrade(node.id, profile);
            const locked = !maxed && check.reason === 'LOCKED';
            const cost = !maxed
                ? economyConfig.getStationUpgradeCost(node.id, level + 1)
                : null;
            const branchId = branchOf[node.id] || 'core';
            const col = colorOf[node.id] || 'var(--color-primary)';
            let stateClass = 'hs-upg-node';
            if (check.reason === 'PATH CLOSED') stateClass += ' pathclosed';
            if (level < 1) stateClass += ' unbuilt';
            // Raised since the last render: play the build animation once.
            const seenKey = (profile.id || profile.name) + ':' + node.id;
            if (seen[seenKey] !== undefined && level > seen[seenKey]) stateClass += seen[seenKey] < 1 ? ' just-built' : ' just-raised';
            seen[seenKey] = level;
            if (maxed) stateClass += ' maxed';
            else if (locked) stateClass += ' locked';
            else if (check.ok) stateClass += ' available';
            else stateClass += ' blocked';
            if (node.id === selectedId) stateClass += ' selected';

            const c = centerOf(node);
            const top = c.y - half;
            const left = c.x - half;
            const canBuy = !maxed && !locked && check.ok;
            const tip = this.buildUpgradeTooltip(node, level, maxed, locked, check, cost, false);

            return `<button type="button" class="${stateClass}" data-branch="${branchId}"` +
                ` style="left:${left}px;top:${top}px;width:${nodeSize}px;height:${nodeSize}px;--upg-branch:${col};--upg-delay:${Math.round((c.x - padX - half) / colW) * 45}ms"` +
                ` data-nav-item data-upgrade-node="${node.id}"` +
                (canBuy ? ` data-upgrade="${node.id}"` : '') +
                ` aria-label="${node.label} ${level}/${node.maxLevel}">` +
                `<span class="hs-upg-face" aria-hidden="true"></span>` +
                `<span class="hs-upg-icon">${this.upgradeNodeIconHtml(node, iconPx)}</span>` +
                this.buildUpgradeSlotBadges(level, node.maxLevel, profileManager.upgradeStepCap(node.id, profile).cap) +
                tip +
                `</button>`;
        }).join('');

        const sealButtons = covers.map((s) => {
            const gate = s.gate;
            const what = gate.kind === 'boss' ? (gate.need > 1 ? 'BOSSES' : 'BOSS') : (gate.need > 1 ? 'MISSIONS' : 'MISSION');
            const todo = (gate.kind === 'boss' ? 'DEFEAT ' : 'COMPLETE ') + gate.need + ' ' + what;
            return `<div class="hs-upg-seal" role="img" style="left:${s.x}px;top:${s.y}px;` +
                `width:${s.w}px;height:${s.h}px;--upg-branch:${colorOf[s.pid]}"` +
                ` aria-label="${s.count} sealed upgrades. ${todo}, ${gate.have} of ${gate.need}">` +
                `<span class="hs-upg-seal-lock" aria-hidden="true">${this.iconHtml('navLock', 32, 'hs-pixel')}</span>` +
                `<span class="hs-upg-seal-info" aria-hidden="true"><span class="hs-upg-seal-need">${todo}</span>` +
                `<span class="hs-upg-seal-count">${gate.have}/${gate.need} · ${s.count} SEALED</span></span></div>`;
        }).join('');

        // Name left of each tree; hovering it opens what the tree is for to the right.
        const paths = profileManager.getStationPaths(profile);
        const colLabels = shown.map((t, ti) => {
            const path = t.id === 'diplo' ? 'diplo' : (t.id === 'faction' ? 'doctrine' : null);
            const closed = path && paths.length && paths.indexOf(path) === -1;
            const note = !path ? '' : `<small>${closed ? 'CLOSED FOR THIS PROFILE' : (paths.indexOf(path) !== -1 ? 'YOUR PATH' : 'EITHER / OR: ONLY ONE OF THE TWO PATHS')}</small>`;
            return `<span class="hs-upg-col-label" tabindex="0" style="left:8px;top:${labelPos[ti].y}px;width:${labelW}px;height:${labelPos[ti].h}px;--upg-branch:${t.color}"><b>${t.label}</b>` +
                `<span class="hs-upg-col-info" role="tooltip"><strong>${t.label}</strong>${UPG_TREE_INFO[t.id] || ''}${note}</span></span>`;
        }).join('');

        const sel = byId[selectedId];
        let dock = '';
        if (sel) {
            const level = profileManager.getStationUpgradeLevel(sel.id, profile);
            const maxed = level >= sel.maxLevel;
            const check = profileManager.canUnlockStationUpgrade(sel.id, profile);
            const locked = !maxed && check.reason === 'LOCKED';
            const cost = !maxed ? economyConfig.getStationUpgradeCost(sel.id, level + 1) : null;
            const col = colorOf[sel.id] || 'var(--color-primary)';
            dock = `<div class="hs-upg-dock" style="--upg-branch:${col}">${this.buildUpgradeTooltip(sel, level, maxed, locked, check, cost, false, true)
                .replace('hs-upg-tip', 'hs-upg-dock-body')
                .replace(' role="tooltip"', '')}</div>`;
        }

        const summary = `<div class="hs-upg-stats">` + UPG_SUMMARY.map(([key, icon, label, format]) => {
            const value = format(stats);
            return `<span class="hs-chip${/^([-+]0%|L0)$/.test(value) ? ' is-zero' : ''}" data-upg-stat="${key}">` +
                `<span class="hs-chip-icon">${this.iconHtml(icon, 32, 'hs-pixel')}</span>` +
                `<span class="hs-chip-meta">` +
                `<span class="hs-chip-label">${label}</span>` +
                `<span class="hs-chip-value">${value}</span>` +
                `</span></span>`;
        }).join('') + `</div>`;

        return `<div class="hs-upg-faction-title" style="--upg-branch:${pal[0]}"><i></i>${flavor.title}<i></i></div>` +
            `<div class="hs-upg-branch-legend" role="group" aria-label="Upgrade trees">${legend}</div>` +
            `<div class="hs-upg-tree-wrap">` +
            `<div class="hs-upg-tree-scroll">` +
            `<div class="hs-upg-tree${entering ? ' is-entering' : ''}" style="width:${treeW}px;height:${treeH}px">` +
            `<svg class="hs-upg-links" width="${treeW}" height="${treeH}" viewBox="0 0 ${treeW} ${treeH}" preserveAspectRatio="xMinYMin meet" shape-rendering="crispEdges" aria-hidden="true">${linkParts.join('')}</svg>` +
            colLabels + nodeButtons + sealButtons +
            `</div></div>` +
            ['left', 'right', 'up', 'down'].map((d) => `<button type="button" class="hs-upg-more is-${d}" data-upg-more="${d}" tabindex="-1" aria-label="Scroll ${d}">${{ left: '◀', right: '▶ MORE', up: '▲', down: '▼ MORE' }[d]}</button>`).join('') +
            `</div>` +
            dock +
            summary;
    },

    renderShipFrameUpgrades(profile) {
        const owned = profile.ownedShipIds || [];
        if (!owned.length) {
            return this.emptyHtml('hsShip', 'NO SHIPS OWNED');
        }
        const wallet = profile.resources || {};
        const max = (typeof economyConfig !== 'undefined') ? (economyConfig.maxShipFrameLevel || 9) : 9;
        return owned.map((id) => {
            const level = profileManager.getShipFrameLevel(id, profile);
            const check = profileManager.canPurchaseShipFrameUpgrade(id, profile);
            const caps = (typeof shipLoadoutManager !== 'undefined')
                ? shipLoadoutManager.getSlotCaps(id, this.shipModelClass(id, typeof shipConfigManager !== 'undefined' ? shipConfigManager.getConfig(id) : null) || 'starfighter')
                : { weapons: 1, defenses: 1, abilities: 1 };
            const cost = !check.ok && check.cost
                ? check.cost
                : (check.ok ? check.cost : (economyConfig.getShipFrameUpgradeCost(level + 1)));
            const maxed = level >= max;
            let action = '';
            if (maxed) {
                action = '<span class="hs-muted hs-line-action">MAX</span>';
            } else {
                // Missing resources stays focusable: the click opens the buy modal.
                const lockAttr = check.ok ? '' : (check.reason === 'RESOURCES' ? 'data-short="1"' : 'disabled');
                action = `<button class="action-button hs-line-action" data-frame-up="${id}" ${lockAttr}>` +
                    `FRAME L${level + 1}` +
                    `</button>`;
            }
            return `<div class="hs-line hs-shop-line">` +
                `<span class="hs-line-name">` +
                `<span class="hs-chip-icon">${this.iconHtml('hsShip', 32, 'hs-pixel')}</span>` +
                `<span class="hs-line-text">` +
                `<strong>${this.shipName(id)}</strong>` +
                `<span class="hs-line-meta">FRAME L${level}/${max} · SLOTS W${caps.weapons}/D${caps.defenses}/A${caps.abilities}</span>` +
                `</span></span>` +
                (cost && !maxed ? this.renderCostGrid(cost, wallet) : '<span></span>') +
                action +
                `</div>`;
        }).join('');
    },
});
