"use strict";

// ProfileSelectionManager members, continued from core.js: starter kits and loadout.
extendClass(ProfileSelectionManager, {
    /** Starter kits per faction (lore flavoured): id, label, blurb, icon key, hull, bonus {credits, res, slot}. */
    kitDefs() {
        // Each hull role also hands out its own free hull-area level, so the four profiles differ in the ship they build.
        const roleAreas = { player_scrap: { back: 1 }, player_interceptor: { wing: 1 }, player_heavy: { center: 1 }, player_assault: { front: 1 } };
        // Hull areas a start profile is built without — same map as shipLoadoutManager.getShipRoleOffAreas.
        const roleOff = (ship) => (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.getShipRoleOffAreas
            ? shipLoadoutManager.getShipRoleOffAreas(ship)
            : ({ player_scrap: ['wing'], player_interceptor: ['back'], player_heavy: ['front'], player_assault: [] }[ship] || []));
        // Hulls built without a nose carry their gun in the core.
        const roleCore = (ship) => (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.getShipRoleCoreGun
            ? shipLoadoutManager.getShipRoleCoreGun(ship)
            : ({ player_heavy: 'split' }[ship] || null));
        const K = (id, label, text, icon, ship, bonus) => ({ id, label, text, icon, ship, off: roleOff(ship), coreGun: roleCore(ship), bonus: Object.assign({ areas: roleAreas[ship] || {} }, bonus || {}) });
        // Faction doctrine, added on top of every profile of the faction: cargo shape, an extra hull area level and a stash.
        const DOCTRINE = {
            terran: { credits: 60, second: { player_assault: 'railgun', player_interceptor: 'laser_twin' } },                                                               // fleet command: money, balanced hold
            kronax: { invCols: -1, invGrowth: -0.15, areas: { center: 1 }, second: { player_assault: 'plasma', player_interceptor: 'spike_burst' } },                       // brutes: armoured core, cramped hold
            voidborn: { res: { crystal: 12 }, areas: { wing: 1 }, second: { player_assault: 'ion', player_interceptor: 'pierce' } },                              // wanderers: wing level, crystal shards
            pirate: { invCols: 2, invGrowth: 0.25, res: { scrap: 20 }, second: { player_assault: 'burst', player_interceptor: 'rapid' } },                           // smugglers: wide hold that fills fast
            machine: { invCols: -1, invRows: 1, invGrowth: 0.25, res: { ore: 20 }, areas: { front: 1 }, second: { player_assault: 'pierce' } }   // drones: tall modular hold, nose module
        };
        const defs = {
            terran: [
                K('standard_issue', 'STANDARD ISSUE', 'Alliance-issue fighter and a small stipend', 'kitStandardIssue', 'player_scrap', { credits: 100 }),
                K('fleet_charter', 'FLEET CHARTER', 'A navy commission: fast patrol interceptor', 'kitFleetCharter', 'player_interceptor', { credits: 200 }),
                K('engineer_corps', 'ENGINEER CORPS', 'Dockyard supplies and a sturdy hull', 'kitEngineerCorps', 'player_heavy', { res: { scrap: 80, ore: 40 } }),
                K('test_pilot', 'TEST PILOT', 'Prototype assault frame with a spare gun mount', 'kitTestPilot', 'player_assault', { slot: 1 })
            ],
            kronax: [
                K('clan_blood', 'CLAN BLOOD', 'Your clan\'s first hull and a pouch of ore', 'kitClanBlood', 'player_scrap', { res: { ore: 60 } }),
                K('warlord_tithe', 'WARLORD\'S TITHE', 'Tribute from conquered mines on a heavy ship', 'kitWarlordTithe', 'player_heavy', { res: { ore: 120, crystal: 20 } }),
                K('raider_pack', 'RAIDER PACK', 'Loot from early raids and a swift hunter', 'kitRaiderPack', 'player_interceptor', { credits: 150 }),
                K('duelist', 'DUELIST', 'Born to fight: assault ship with an extra gun', 'kitDuelist', 'player_assault', { slot: 1 })
            ],
            voidborn: [
                K('void_drifter', 'VOID DRIFTER', 'Wanderer of the dark with a sliver of crystal', 'kitVoidDrifter', 'player_scrap', { res: { crystal: 15 } }),
                K('rift_seeker', 'RIFT SEEKER', 'Rift-tuned interceptor and crystal shards', 'kitRiftSeeker', 'player_interceptor', { res: { crystal: 40 } }),
                K('echo_deep', 'ECHO OF THE DEEP', 'Salvage from a drowned fleet on a heavy hull', 'kitEchoDeep', 'player_heavy', { res: { crystal: 25, ore: 20 } }),
                K('ascendant', 'ASCENDANT', 'The void answers: assault ship, extra weapon slot', 'kitAscendant', 'player_assault', { slot: 1 })
            ],
            pirate: [
                K('scavenger', 'SCAVENGER', 'Patched-up wreck and a heap of scrap', 'kitScavenger', 'player_scrap', { res: { scrap: 120 } }),
                K('smuggler', 'SMUGGLER', 'Fast ship and a stash of dirty credits', 'kitSmuggler', 'player_interceptor', { credits: 250 }),
                K('brigand', 'BRIGAND', 'Stolen assault frame with an extra gun mount', 'kitBrigand', 'player_assault', { slot: 1 }),
                K('hauler_thief', 'HAULER THIEF', 'Hijacked freighter hull with loaded holds', 'kitHaulerThief', 'player_heavy', { res: { scrap: 80, ore: 60 }, invRows: 1, invGrowth: 0.25 })
            ],
            machine: [
                K('boot_sequence', 'BOOT SEQUENCE', 'Freshly compiled unit with spare parts', 'kitBootSequence', 'player_scrap', { res: { scrap: 60 } }),
                K('harvester', 'HARVESTER UNIT', 'Resource drone chassis, holds full of ore', 'kitHarvester', 'player_heavy', { res: { ore: 100, scrap: 40 }, invRows: 1, invGrowth: 0.25 }),
                K('scout_unit', 'SCOUT UNIT', 'Fast recon frame with a credit cache', 'kitScoutUnit', 'player_interceptor', { credits: 150 }),
                K('combat_protocol', 'COMBAT PROTOCOL', 'War routine loaded: assault frame, +1 weapon slot', 'kitCombatProtocol', 'player_assault', { slot: 1 })
            ]
        };
        // The four profiles every faction offers: same hull, same traits. The faction's own name, stories and doctrine stay.
        const PROFILES = [
            ['player_assault', 'OFFENSIVE', 'Assault frame with a spare gun mount', 'kitOffensive', { slot: 1 }, { speed: 1, damage: 2 }],
            ['player_heavy', 'DEFENSIVE', 'Heavy hull and a store of armor ore', 'kitDefensive', { res: { ore: 80 } }, { hull: 2, armor: 2 }],
            ['player_interceptor', 'TACTICAL', 'Fast interceptor and a credit reserve', 'kitTactical', { credits: 200 }, { speed: 2, damage: 1 }],
            ['player_scrap', 'TECHNICIAN', 'Workshop frame with spare parts', 'kitTechnician', { res: { scrap: 100, crystal: 10 } }, { hull: 1, armor: 1 }]
        ];
        Object.keys(defs).forEach((f) => {
            defs[f] = PROFILES.map(([ship, label, text, icon, bonus, stats]) => {
                const kit = defs[f].find((k) => k.ship === ship);
                return Object.assign(kit, { role: label, text, icon, stats, bonus: Object.assign({ areas: Object.assign({}, roleAreas[ship]) }, JSON.parse(JSON.stringify(bonus))) });
            });
        });
        Object.keys(defs).forEach((f) => {
            const d = DOCTRINE[f] || {};
            defs[f].forEach((kit) => {
                const b = kit.bonus;
                // Some hulls also start with a second weapon type, owned in the inventory.
                if (d.second && d.second[kit.ship] && this.startPartFits('weapon', d.second[kit.ship])) b.weapon2 = d.second[kit.ship];
                ['credits', 'invRows', 'invCols', 'invGrowth'].forEach((n) => { if (d[n]) b[n] = (Number(b[n]) || 0) + d[n]; });
                if (d.res) { b.res = Object.assign({}, b.res); Object.keys(d.res).forEach((r) => { b.res[r] = (b.res[r] || 0) + d.res[r]; }); }
                if (d.areas) { b.areas = Object.assign({}, b.areas); Object.keys(d.areas).forEach((a) => { const t = (kit.off || []).indexOf(a) < 0 ? a : 'center'; b.areas[t] = (b.areas[t] || 0) + d.areas[a]; }); }   // a hull without that area levels its core instead
            });
        });
        return defs;
    },
    /** Starter weapon mounts are M. Defense, energy and ability slots are S. */
    startPartFits(kind, id) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        return !id || !slm || !slm.getPartSizeLevel || slm.getPartSizeLevel(kind, id) <= (kind === 'weapon' ? this.startWeaponSlotSizeLevel() : 0);
    },
    /** Start kits open at most nose + 1 wing row (a wing row is a mirrored pair, so that is 3 guns). More has to be earned. */
    START_MAX_WEAPON_SLOTS: 3,
    /** TEST ONLY: extra weapon slots on the PARTS step, on top of what the kit opens. Set to 0 to remove. */
    PARTS_TEST_WEAPON_SLOTS: 0,
    /** Wing slot rows of the start ship: the kit's wing level (a pair per row), its bought slots, and room for the second weapon. */
    startWingRows(kit) {
        const k = kit || this.currentKit();
        if ((k.off || []).indexOf('wing') >= 0) return 0;
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        const b = k.bonus || {};
        const lv = Math.min(2, Number((b.areas || {}).wing) || 0);
        const pairs = slm && slm.getAreaSlotBonus ? Math.ceil(slm.getAreaSlotBonus('wing', lv).filter((x) => x === 'weapons').length / 2) : 0;
        const rows = Math.max(pairs + (Number(b.slot) || 0), b.weapon2 ? 1 : 0);
        return Math.min(Math.floor((this.START_MAX_WEAPON_SLOTS - 1) / 2), rows);
    },
    /** Weapon slots of the start ship in slot order (nose / core gun, then the wing rows): part id or null when empty. */
    startWeaponSlots(gun) {
        const k = this.currentKit();
        const out = [gun, (k.bonus || {}).weapon2 || null];
        out.length = Math.min(this.START_MAX_WEAPON_SLOTS, 1 + 2 * this.startWingRows(k));
        return Array.from(out, (x) => x || null);
    },
    /** Every start weapon mount is M (nose base M; wing pairs get +1 so the ladder matches the badge). */
    startWeaponSlotSizeLevel(index) {
        return 1;
    },
    /** Once per page load, at idle: build every faction's kit icons and ship sprites so the first faction switch has nothing left to generate (no frame drops). */
    warmFactionAssets() {
        if (this._warmed || this.mode !== 'create') return;
        this._warmed = true;
        const ids = this.getFactionIds();
        const defs = this.kitDefs();
        const idle = window.requestIdleCallback || ((f) => setTimeout(f, 60));
        let i = 0;
        const step = () => {
            if (i >= ids.length) return;
            const id = ids[i++];
            try {
                const ir = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer : null;
                const rk = (k) => (typeof homeStationUI !== 'undefined' && homeStationUI.resourceIconKey ? homeStationUI.resourceIconKey(k) : null);
                (defs[id] || []).forEach((k) => {
                    const key = ['credits', 'scrap', 'ore', 'crystal'].indexOf(k.icon) >= 0 ? rk(k.icon) : k.icon;
                    if (ir && key) ir.imgHtml(key, 24, 'hs-pixel');
                    if (ir && key) ir.imgHtml(key, 28, 'hs-pixel');
                });
                const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
                if (loader && (!loader.isLoaded || loader.isLoaded()) && typeof shipConfigManager !== 'undefined' && shipConfigManager.getMergedModel) {
                    const c = document.createElement('canvas'); c.width = 40; c.height = 30;
                    (defs[id] || []).forEach((k) => {
                        const model = Object.assign({}, shipConfigManager.getMergedModel(k.ship), { id: k.ship, faction: id, factionPreview: true });
                        if (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.applyLayoutToModel) shipLoadoutManager.applyLayoutToModel(model, k.ship);
                        model.faction = id;
                        loader.renderShip(c.getContext('2d'), model, 2, 2, 0.5, null, 0, { showThrusterGlow: true, allowColorMountSprites: true });
                    });
                }
            } catch (e) { /* warm-up is best effort */ }
            idle(step);
        };
        idle(step);
    },
    /** Kits of the pending faction. */
    factionKits() {
        const d = this.kitDefs();
        return d[this.pendingFaction] || d.terran;
    },
    /** The selected kit of the pending faction (falls back to its first one). */
    currentKit() {
        const o = this._startOpts || (this._startOpts = {});
        const list = this.factionKits();
        let k = list.find((x) => x.id === o.kit);
        if (!k) { k = list[0]; o.kit = k.id; o.ship = k.ship; }
        return k;
    },
    /** Top-down hull pictogram with one area lit up (front / center / back / wing). */
    areaSvg(id) {
        const AREA_SHAPES = { front: '<path d="M8 1 L10.5 6 H5.5Z"/>', center: '<rect x="5.5" y="6.5" width="5" height="4"/>', back: '<path d="M5.5 11 H10.5 L11 15 H5Z"/>', wing: '<path d="M5 7 L0.5 13 L5 12Z M11 7 L15.5 13 L11 12Z"/>' };
        return '<svg viewBox="0 0 16 16" shape-rendering="crispEdges">' +
            Object.keys(AREA_SHAPES).map((k) => `<g class="${k === id ? 'on' : ''}">${AREA_SHAPES[k]}</g>`).join('') + '</svg>';
    },
    /** Cargo hold pictogram: 3 x 3 cells with a column / row lit up, or a growth arrow (up = fast, down = slow). */
    cargoSvg(kind, up) {
        const cell = (x, y, on) => `<rect class="${on ? 'on' : ''}" x="${x}" y="${y}" width="4" height="4"/>`;
        if (kind === 'growth') {
            return '<svg viewBox="0 0 16 16" shape-rendering="crispEdges">' + cell(1, 11, true) + cell(6, 11, true) + cell(11, 11, true) +
                (up ? '<path class="on" d="M8 1 L13 6 H10 V9 H6 V6 H3Z"/>' : '<path class="on" d="M6 1 H10 V4 H13 L8 9 L3 4 H6Z"/>') + '</svg>';
        }
        let cells = '';
        [1, 6, 11].forEach((y) => [1, 6, 11].forEach((x) => { cells += cell(x, y, kind === 'col' ? x === 11 : y === 11); }));
        return '<svg viewBox="0 0 16 16" shape-rendering="crispEdges">' + cells + '</svg>';
    },
    /** Kit bonuses as items: full text (tooltip / summary), icon html, short value, drawback flag. */
    kitBonusItems(k) {
        const b = k.bonus || {};
        const items = [];
        const ir = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer : null;
        const rk = (id) => (typeof homeStationUI !== 'undefined' && homeStationUI.resourceIconKey ? homeStationUI.resourceIconKey(id) : null);
        const resIco = (id) => { const key = rk(id); return ir && key ? ir.imgHtml(key, 24, 'hs-pixel', undefined, false) : ''; };
        const add = (text, ico, val, minus) => items.push({ text, ico, val, minus: !!minus });
        if (b.credits) add('+' + b.credits + ' CR', resIco('credits'), '+' + b.credits);
        Object.keys(b.res || {}).forEach((r) => add('+' + b.res[r] + ' ' + r.toUpperCase(), resIco(r), '+' + b.res[r]));
        if (b.slot) add('+' + b.slot + ' WEAPON SLOT', ir ? ir.imgHtml('statWeapon', 24, 'hs-pixel', undefined, false) : '', '+' + b.slot);
        const names = { front: 'NOSE', center: 'CORE', back: 'AFT', wing: 'WINGS' };
        Object.keys(b.areas || {}).forEach((a) => add('+' + b.areas[a] + ' ' + (names[a] || a.toUpperCase()), this.areaSvg(a), '+' + b.areas[a]));
        if (b.weapon2) {
            const w = typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeapon ? weaponConfigManager.getWeapon(b.weapon2) : null;
            const ico = ir && ir.weaponImgHtml ? ir.weaponImgHtml(b.weapon2, 24, 'hs-pixel', false) : '';
            add('+' + String((w && w.name) || b.weapon2).replace(/_/g, ' ').toUpperCase() + ' WEAPON', ico, '+');
        }
        const sign = (n) => (n > 0 ? '+' : '-') + Math.abs(n);
        if (b.invRows) add(sign(b.invRows) + ' CARGO ROW', this.cargoSvg('row'), sign(b.invRows), b.invRows < 0);
        if (b.invCols) add(sign(b.invCols) + ' CARGO COL', this.cargoSvg('col'), sign(b.invCols), b.invCols < 0);
        if (b.invGrowth) add(b.invGrowth > 0 ? 'FAST CARGO GROWTH' : 'SLOW CARGO GROWTH', this.cargoSvg('growth', b.invGrowth > 0), sign(Math.round(b.invGrowth * 100)) + '%', b.invGrowth < 0);
        (k.off || []).forEach((a) => add('NO ' + (names[a] || a.toUpperCase()), this.areaSvg(a), 'OFF', true));
        return items;
    },
    /** Short bonus summary, e.g. "+120 SCRAP · +40 ORE". */
    kitBonusText(k) {
        return this.kitBonusItems(k).map((it) => it.text).join(' · ') || 'NO BONUS';
    },
    /** Starter kits: [id, label, what you get, icon key]. */
    startKits() {
        const rk = (id) => (typeof homeStationUI !== 'undefined' && homeStationUI.resourceIconKey) ? homeStationUI.resourceIconKey(id) : null;
        const ik = (k) => (['credits', 'scrap', 'ore', 'crystal'].indexOf(k.icon) >= 0 ? rk(k.icon) : k.icon);
        return this.factionKits().map((k) => [k.id, k.label, k.text, ik(k), k.role]);
    },
    /** Every start profile launches in its own hull. */
    kitShipId(kit) {
        const k = this.factionKits().find((x) => x.id === kit);
        return k ? k.ship : this.factionKits()[0].ship;
    },
    /** Hulls a new pilot can start in; each start profile suggests one, the SHIP row overrides it. */
    startShips() { return ['player_scrap', 'player_interceptor', 'player_heavy', 'player_assault']; },
    /** The hull chosen for the new pilot: the SHIP pick, else the start profile's own hull. */
    startShipId() {
        this.currentKit();
        const o = this._startOpts || {};
        return (o.ship && this.startShips().indexOf(o.ship) >= 0) ? o.ship : this.kitShipId(o.kit);
    },
    /** Model fields the start preview adds (faction colours, kit guns / disabled areas) — the test arena flies the same hull. */
    arenaModelPatch() {
        const kit = this.currentKit();
        const dis = {};
        (kit.off || []).forEach((a) => { dis[a] = true; });
        const rows = this.startWingRows ? this.startWingRows() : null;
        const o = this._startOpts || {};
        const picked = o.parts && this.partsStateKey && o.partsKey === this.partsStateKey() ? this.pickedLoadout() : null;
        return {
            previewProfileStats: kit.stats,
            previewParts: picked,
            previewSegmentOffset: picked ? o.segmentOffset : null,
            faction: this.pendingFaction,
            factionPreview: true,
            previewDisabledAreas: dis,
            previewCoreGun: kit.coreGun || null,
            previewSingleGun: true,
            previewWeapon2: (kit.bonus || {}).weapon2 || null,
            previewWingRows: rows,
            previewSig: [this.pendingFaction, kit.id, JSON.stringify(dis), kit.coreGun || '', (kit.bonus || {}).weapon2 || '', JSON.stringify(rows), JSON.stringify(picked), JSON.stringify(picked ? o.segmentOffset : null)].join('|')
        };
    },
    /** Ship name + key stats under the preview (start step). */
    renderKitShipInfo() {
        const el = this.overlay && this.overlay.querySelector('.profile-kit-ship');
        if (!el || typeof shipConfigManager === 'undefined') return;
        const cfg = shipConfigManager.getConfig(this.startShipId()) || {};
        const ir = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer : null;
        // Icon is tinted via CSS mask (colour per stat); the label is only a tooltip.
        const stat = (l, v, key, cls) => {
            const m = ir ? /src="([^"]+)"/.exec(ir.imgHtml(key, 28, 'hs-pixel') || '') : null;
            return `<span class="pk-stat pk-${cls}" title="${l}" aria-label="${l}">` +
                `<i class="pk-ico"${m ? ` style="--pk-img:url('${m[1]}')"` : ''}></i><b>${v}</b></span>`;
        };
        const html = `<strong>${String(cfg.name || '').toUpperCase()}</strong><div class="profile-kit-stats">` +
            stat('SPEED', cfg.speed, 'statSpeed', 'speed') + stat('HULL', cfg.maxHealth, 'statHealth', 'hull') +
            stat('ARMOR', cfg.armor, 'statArmor', 'armor') + stat('DAMAGE', cfg.weaponDamage || cfg.damage, 'statDamage', 'damage') + '</div>' +
            `<small>${cfg.description || ''}</small>`;
        if (el.dataset.html !== html) { el.dataset.html = html; el.innerHTML = html; }   // untouched when unchanged: no icon reload flicker
        if (this.updateShipScan) this.updateShipScan();
    },
    /** PROFILE list (left column of the start step): one selectable card per profile; the hovered one shows its role. */
    renderKitListHtml() {
        const sel = this.currentKit().id;
        return `<div class="profile-start-col"><div class="profile-start-row profile-kit-list" data-start-row="kit">
            <span class="profile-start-label">PROFILE</span>
            ${this.startKits().map(([v, l, t, k, role]) => `<button type="button" class="profile-start-chip profile-kit-item${sel === v ? ' selected' : ''}"` +
                ` data-start-opt="kit" data-value="${v}" aria-pressed="${sel === v}" tabindex="-1">` +
                `<span class="profile-kit-icon">${this.kitIconHtml(k)}</span>` +
                `<span class="profile-kit-text"><b>${l}</b></span><span class="profile-kit-more"><span><strong>${role}</strong>${t}</span></span></button>`).join('')}
        </div>
        <div class="profile-ship-scan" aria-label="Hull scan"><canvas class="pss-canvas"></canvas></div>
        <button type="button" class="profile-test-btn pss-config" id="psConfigShip" tabindex="-1" title="Pick parts and arrange the hull">CONFIG</button>
        </div>`;
    },
    /** Profile icon: the vector drawing in a lightened faction colour, with its own dark outline; else the masked sprite. */
    kitIconHtml(key) {
        if (!key || typeof iconRenderer === 'undefined' || !iconRenderer.imgHtml) return '';
        const hex = /^#([0-9a-f]{6})$/i.exec(String(this.getFactionColor(this.pendingFaction) || ''));
        const tint = hex ? '#' + [0, 2, 4].map((i) => { const v = parseInt(hex[1].substr(i, 2), 16); return Math.round(v + (255 - v) * 0.35).toString(16).padStart(2, '0'); }).join('') : null;
        const vec = iconRenderer.vectorIconUrl ? iconRenderer.vectorIconUrl(key, 64, tint) : null;
        if (vec) return `<img class="pk-kit-vec" src="${vec.url}" alt="">`;
        const m = /src="([^"]+)"/.exec(iconRenderer.imgHtml(key, 64, 'hs-pixel') || '');
        return m ? `<i class="pk-kit-ico" style="--pk-img:url('${m[1]}')"></i>` : '';
    },
    /** Free hull-area levels a new pilot may hand out in the start step. */
    startAreaBudget() { return 2; },
    /** Weapon numbers on the same 1-5 scale as the faction ratings: damage per volley and volleys per second. */
    weaponLevels(damage, count, cooldown) {
        const level = (v, steps) => 1 + steps.filter((s) => v > s).length;
        return {
            damage: level((Number(damage) || 0) * Math.max(1, Number(count) || 1), [6, 10, 14, 20]),
            rate: level(1000 / (Number(cooldown) || 300), [1.2, 2, 3, 4.5])
        };
    },
    /** Plain stat lines of a part (description first), joined with line-break entities. */
    partTip(kind, id) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
            const lines = [];
            const e = slm && slm.getModuleConfigEntry ? slm.getModuleConfigEntry(kind, id) : null;
            const num = (label, v, unit) => { if (v != null && v !== '' && isFinite(v) && Number(v) !== 0) lines.push(label + ': ' + (Math.round(Number(v) * 100) / 100) + (unit || '')); };
            if (e) {
                const desc = e.uiDescription || e.description;
                if (desc) lines.push(String(desc).toUpperCase());
                if (kind === 'weapon') {
                    const lv = this.weaponLevels(e.damage, e.bulletCount, e.cooldown);
                    lines.push('DAMAGE: ' + lv.damage + '/5', 'FIRE RATE: ' + lv.rate + '/5');
                } else {
                    num('COOLDOWN', e.cooldown ? e.cooldown / 1000 : 0, 'S'); num('DURATION', e.duration ? e.duration / 1000 : 0, 'S');
                    num('ENERGY COST', e.energyCost); num('ENERGY', e.maxEnergy || e.energy); num('REGEN', e.regen || e.energyRegen, '/S');
                    num('ARMOR', e.armor); num('SHIELD', e.shield || e.shieldHealth);
                }
            }
            // Numbers from the ability definition (effects / activation), e.g. "SHIELD STRENGTH: +25%".
            const ab = kind !== 'weapon' && typeof abilityManager !== 'undefined' && abilityManager.getAbility ? abilityManager.getAbility(id) : null;
            if (ab && ab.effects) {
                Object.keys(ab.effects).forEach((k) => {
                    const v = Number(ab.effects[k]);
                    if (!isFinite(v) || v === 0 || v === 1) return;
                    const label = k.replace(/([A-Z])/g, ' $1').toUpperCase();
                    const rounded = Math.round(v * 100) / 100;
                    let txt;
                    if (/reduction|chance|resist/i.test(k) && v > 0 && v < 1) txt = Math.round(v * 100) + '%';
                    else if (v >= 0.5 && v <= 3) txt = (v >= 1 ? '+' : '−') + Math.round(Math.abs(v - 1) * 100) + '%';
                    else txt = String(rounded);
                    lines.push(label + ': ' + txt);
                });
            }
            if (ab && ab.activation) {
                if (ab.activation.cooldown) lines.push('COOLDOWN: ' + ab.activation.cooldown / 1000 + 'S');
                if (ab.activation.duration) lines.push('DURATION: ' + ab.activation.duration / 1000 + 'S');
                if (ab.activation.cost) lines.push('ENERGY COST: ' + ab.activation.cost);
            }
            const regen = kind === 'energy' && slm && slm.getEnergyCoreRegen ? slm.getEnergyCoreRegen(id) : 0;
            if (regen) lines.push('ENERGY RECOVERY: +' + regen + '/S');
            const fx = kind !== 'weapon' && slm && slm.getAbilityStatEffect ? slm.getAbilityStatEffect(id) : null;
            if (fx) {
                const pct = (m) => (m >= 1 ? '+' : '−') + Math.round(Math.abs(m - 1) * 100) + '%';
                if (fx.speedMul) lines.push('MOVE SPEED: ' + pct(fx.speedMul));
                if (fx.damageMul) lines.push('DAMAGE: ' + pct(fx.damageMul));
                if (fx.fireRateMul) lines.push('FIRE RATE: ' + pct(fx.fireRateMul));
                if (fx.armor) lines.push('ARMOR: ' + (fx.armor > 0 ? '+' : '') + fx.armor);
            }
            return lines.join('&#10;').replace(/"/g, '&quot;') || 'NO STATS';
    },
    /** Read-only hull overview under the ship: size and slots per area, plus the weapon the hull starts with. */
    renderLoadoutHtml() {
        const kitObj = this.currentKit();
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        const list = slm && slm.getShipAreas ? slm.getShipAreas() : [{ id: 'front', label: 'NOSE' }, { id: 'center', label: 'CORE' }, { id: 'back', label: 'AFT' }, { id: 'wing', label: 'WINGS' }];
        const max = slm && slm.getMaxAreaLevel ? slm.getMaxAreaLevel() : 2;
        const size = (l) => (slm && slm.slotSizeLabel ? slm.slotSizeLabel(l) : 'SML'[l]);
        const base = (kitObj.bonus && kitObj.bonus.areas) || {};
        const cfg = (typeof shipConfigManager !== 'undefined' && shipConfigManager.getConfig(this.startShipId())) || {};
        const weapon = String(cfg.defaultWeapon || cfg.weapon || 'laser').replace(/_/g, ' ').toUpperCase();
        const startWeaponId = String(cfg.defaultWeapon || cfg.weapon || 'laser');
        const ir = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer : null;
        const kindColor = { weapon: '#ff6a4a', defense: '#7aa8ff', energy: '#ffd24a', ability: '#6dff8a' };
        const kindIcon = { weapon: 'statWeapon', defense: 'statArmor', energy: 'statEnergy', ability: 'statAbilities' };
        // One slot box: the installed part's icon, or the slot type's icon dimmed when empty.
        // Hover text of a part: name plus its stats from the weapon / ability configs.
        const tipOf = (kind, id) => this.partTip(kind, id);
        const slot = (kind, id, lvl, hoverKey) => {
            let key = kindIcon[kind];
            if (id && slm && slm.resolveModuleIcon) { try { key = slm.resolveModuleIcon({ kind, id }) || key; } catch (e) { /* keep type icon */ } }
            const name = id ? String(id).replace(/_/g, ' ').toUpperCase() : 'EMPTY ' + kind.toUpperCase() + ' SLOT';
            // Slot size = base (slot-sizes.js): nose gun M, everything else S; a fresh pilot has no slot upgrades yet.
            const sLv = lvl != null ? lvl : 0;
            const partSz = id && slm && slm.partSizeLabel ? slm.partSizeLabel(kind, id) : null;
            const sizeTxt = '&#10;SLOT SIZE: ' + size(sLv) + (partSz ? '&#10;PART SIZE: ' + partSz : '');
            const title = (id ? tipOf(kind, id) : 'NO PART INSTALLED') + sizeTxt;
            const raw = !id || !ir ? '' : (kind === 'weapon' && ir.weaponImgHtml ? ir.weaponImgHtml(id, 32, 'hs-pixel', false) : ir.imgHtml(key, 32, 'hs-pixel', kindColor[kind], false));
            let img = id ? (ir ? String(raw || '').replace(/\s(?:data-ui-tip|title)="[^"]*"/g, '') : '') : `<span class="hs-slot-glyph" data-slot-kind="${kind}"></span>`;
            // Filled slot: the part as its physical item, at its own footprint inside the slot.
            if (id && typeof physicalItem !== 'undefined') {
                const box = [40, 56, 72][Math.max(0, Math.min(2, sLv))] - 4;
                const pLv = Math.max(0, Math.min(2, slm && slm.getPartSizeLevel ? slm.getPartSizeLevel(kind, id) | 0 : 0));
                const w = pLv === 1 ? Math.round(box / 2) : box;
                img = `<span class="hs-slotview-part" style="width:${w}px;height:${box}px">${physicalItem.wrap(kind, id, w - 4, box - 4, kindColor[kind], img, { plain: true })}</span>`;
            }
            return `<span style="--pk-c:${kindColor[kind]}" data-kind="${kind}"${hoverKey ? ` data-wslot="${hoverKey}"` : ''} class="pk-slot${lvl != null ? ' pk-lv' + lvl : ''}${id ? ' is-filled' : ''}" data-ui-tip-instant data-ui-tip-head="${name}" data-ui-tip="${title}" aria-label="${name}">${img}</span>`;
        };
        // Area pictogram: top-down hull with the area lit up (replaces the text label).
        const areaIco = (id, label) => `<span class="pl-ico" title="${label}" aria-label="${label}">${this.areaSvg(id)}</span>`;
        const kindIco = (kind, label) => {
            const img = ir ? ir.imgHtml(kindIcon[kind], 32, 'hs-pixel') : '';
            return `<span class="pl-ico" title="${label}" aria-label="${label}">${img}</span>`;
        };
        let dl = {};
        try { dl = (slm && slm.defaultLoadoutFromShip && slm.defaultLoadoutFromShip(this.startShipId(), this.pendingFaction)) || {}; } catch (e) { /* show empty slots */ }
        // Start profiles: one part per type (weapon, defense, energy core, ability).
        // Only parts that fit the start slots are handed out.
        const fit = (kind, l) => (l || []).filter((id) => this.startPartFits(kind, id)).slice(0, 1);
        dl.defenses = fit('defense', dl.defenses); dl.abilities = fit('ability', dl.abilities); dl.energy = fit('energy', dl.energy);
        const pname = (id) => String(id).replace(/_/g, ' ').toUpperCase();
                const filled = (kind, id, lvl, hoverKey) => slot(kind, id, lvl, hoverKey);   // name + stats only as hover tooltip
        const cls = (typeof homeStationUI !== 'undefined' && homeStationUI.shipModelClass && homeStationUI.shipModelClass(this.startShipId(), cfg)) || cfg.modelClass || 'starfighter';
        const caps = slm && slm.getBaseSlotCaps ? slm.getBaseSlotCaps(cls) : { weapons: 1, defenses: 0, abilities: 0, energy: 1 };
        if (slm && slm.baseWeaponMounts) caps.weapons = slm.baseWeaponMounts(caps);
        // Small start base: one slot of each type; the kit's area bonuses open more.
        caps.weapons = 1; caps.defenses = 1; caps.abilities = 1; caps.energy = 1;
        const lvOf = (id) => Math.min(max, Number(base[id]) || 0);
        list.forEach((a) => {
            if (a.id === 'wing') return; // weapon mounts come from startWeaponSlots (max 3)
            (slm && slm.getAreaSlotBonus ? slm.getAreaSlotBonus(a.id, lvOf(a.id)) : []).forEach((k) => { caps[k] = (caps[k] || 0) + 1; });
        });
        // The kit's second weapon is equipped in slot 1 (the pilot gets that slot with the kit).
        const w2 = kitObj.bonus && kitObj.bonus.weapon2;
        const startN = Math.min(this.START_MAX_WEAPON_SLOTS, this.startWeaponSlots(null).length);
        caps.weapons = startN;
        const wslots = { front: Math.min(1, startN), wing: Math.max(0, startN - 1), center: 0, back: 0 };
        // Core gun (nose-less hulls): slot 0 moves into the core, as one gun or a left / right pair.
        if (kitObj.coreGun && caps.weapons > 0) { wslots.front = 0; wslots.center = kitObj.coreGun === 'split' ? 2 : 1; }
        // Start weapon mounts are all M (incl. wing / split-core).
        const wLv = () => 1;
        const rows = list.map((a) => {
            if ((kitObj.off || []).indexOf(a.id) >= 0) {
                return `<div class="pl-row is-off">${areaIco(a.id, a.label)}<span class="pl-slots"><em>OFF</em></span></div>`;
            }
            const n = wslots[a.id] || 0;
            // The start gun sits in the nose (or the core), the kit's second weapon in the first wing slot; the rest stay empty.
            const gun0 = (dl.weaponSlots || []).find(Boolean) || (dl.weapons && dl.weapons[0]) || startWeaponId;
            const ws = [gun0, w2 || null];
            const dmg = cfg.weaponDamage || cfg.damage;
            const txt = n ? Array.from({ length: n }, (_, i) => (a.id === 'front' ? filled('weapon', ws[0] || startWeaponId, wLv(a.id), 'front') : (a.id === 'center' ? filled('weapon', ws[0] || (dl.weapons && dl.weapons[0]) || startWeaponId, wLv(a.id), 'center') : filled('weapon', ws[1 + i] || null, i === 0 && w2 && slm && slm.getPartSizeLevel ? Math.max(wLv(a.id), slm.getPartSizeLevel('weapon', w2)) : wLv(a.id), 'wing:' + i)))).join('') : '<em>NO WEAPON SLOT</em>';
            return `<div class="pl-row">${areaIco(a.id, a.label)}<span class="pl-slots">${txt}</span></div>`;
        }).join('');
        // Non-weapon start slots are S (lvl 0) — matches getSlotBaseSizeLevel.
        const many = (kind, n, list) => Array.from({ length: n }, (_, i) => filled(kind, (list || [])[i] || null, 0)).join('') || '<em>–</em>';
        const parts = `<div class="pl-parts">` +
            [['defense', caps.defenses, dl.defenses], ['energy', caps.energy, dl.energy], ['ability', caps.abilities, dl.abilities]].map(([k, n, l]) => `<div class="pl-row">${kindIco(k, k.toUpperCase())}<span class="pl-slots">${many(k, n || 0, l)}</span></div>`).join('') + `</div>`;
        const invHtml = this.renderStartInvHtml(kitObj, kindColor);
        // Ship stats take the sidebar's top (the inventory below already shows every part).
        const ir2 = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer : null;
        // Each stat tile also carries the hull's slots of the kind that feeds it.
        const plan = this.startSlotPlan();
        const slotChip = (kind, icon) => {
            const n = plan.filter((sl) => sl.kind === kind).length;
            const ico = ir2 ? String(ir2.imgHtml(icon, 16, 'hs-pixel', kindColor[kind], false) || '').replace(/\s(?:data-ui-tip|title)="[^"]*"/g, '') : '';
            return `<span class="pk-slots" style="--pk-c:${kindColor[kind]}" data-ui-tip-instant data-ui-tip-compact data-ui-tip-head="${kind.toUpperCase()} ${n === 1 ? 'SLOT' : 'SLOTS'}" data-ui-tip="EQUIPPED IN THE PARTS STEP">${ico}<em>×${n}</em></span>`;
        };
        const stat = (l, n, key, cls, kind, icon) => {
            const m = ir2 ? /src="([^"]+)"/.exec(ir2.imgHtml(key, 28, 'hs-pixel') || '') : null;
            // Layout inline: older start-step rules restyle .pk-stat.
            return `<span class="pk-stat pk-${cls}${n ? ' is-boost' : ' is-zero'}" style="--pk-c:${kindColor[kind]};display:grid;grid-template-columns:32px 1fr;grid-template-areas:'i v' 'i l';column-gap:10px;align-items:center;padding:8px 10px">` +
                `<i class="pk-ico" style="grid-area:i;display:block;width:32px;height:32px${m ? `;--pk-img:url('${m[1]}')` : ''}"></i>` +
                `<b style="grid-area:v;font-size:20px;line-height:1.1">${n ? '+' + n : '0'}</b><small style="grid-area:l;font-size:12px;letter-spacing:2px">${l}</small>${slotChip(kind, icon)}</span>`;
        };
        // Only what the profile adds, in points (0 to 2).
        const boost = kitObj.stats || {};
        // Same order as the slot kinds everywhere else: weapon, defense, energy, ability.
        const stats = stat('DAMAGE', boost.damage, 'statDamage', 'damage', 'weapon', 'statWeapon') + stat('ARMOR', boost.armor, 'statArmor', 'armor', 'defense', 'statArmor') +
            stat('HULL', boost.hull, 'statHealth', 'hull', 'energy', 'statEnergy') + stat('SPEED', boost.speed, 'statSpeed', 'speed', 'ability', 'statAbilities');
        // Equipped weapons in slot order, each with a slot / fire-key badge (several guns: A / S / D, one gun: SPACE).
        const wcm = typeof weaponConfigManager !== 'undefined' ? weaponConfigManager : null;
        const gunId = (dl.weaponSlots || []).find(Boolean) || (dl.weapons && dl.weapons[0]) || startWeaponId;
        const fam = this.startWeaponSlots(gunId).map(() => null);   // parts are chosen in the PARTS step
        const keyOf = (i) => (fam.length > 1 ? ['A', 'S', 'D'][i] || 'SPACE' : 'SPACE');
        // Start weapon mounts are all M (max 3: A / S / D); part size still shown for fit.
        const partLv = (id) => (id && slm && slm.getPartSizeLevel ? slm.getPartSizeLevel('weapon', id) : 0);
        const slotLv = (i) => this.startWeaponSlotSizeLevel(i);
        const sizeTip = (i, id) => 'SLOT SIZE: ' + size(slotLv(i)) + (id ? '&#10;PART SIZE: ' + size(partLv(id)) : '');
        const weapons = fam.map((wid, wi) => {
            if (!wid) {
                return `<span class="pk-weapon is-empty" data-slot="${wi}" style="--pk-c:#8a84a8" data-ui-tip-instant data-ui-tip-head="EMPTY WEAPON SLOT" data-ui-tip="SLOT ${wi + 1} · KEY ${keyOf(wi)}&#10;${sizeTip(wi)}">` +
                    `<span class="hs-slot-glyph" data-slot-kind="weapon"></span><span class="pk-wslot">${wi + 1}</span><span class="pk-wkey">${keyOf(wi) === 'SPACE' ? 'SPC' : keyOf(wi)}</span></span>`;
            }
            const w = wcm && wcm.getWeapon ? wcm.getWeapon(wid) : null;
            const wname = String((w && w.name) || wid).replace(/_/g, ' ').toUpperCase();
            const ico = ir && ir.weaponImgHtml ? String(ir.weaponImgHtml(wid, 32, 'hs-pixel', false) || '').replace(/\s(?:data-ui-tip|title)="[^"]*"/g, '') : '';
            const facBonus = wcm && wcm.getFactionWeaponMul && wcm.getFactionWeaponMul(this.pendingFaction, wid) > 1;
            const hullBonus = wcm && wcm.getShipClassWeaponMul && wcm.getShipClassWeaponMul(cls, wid) > 1;
            const tip = ['SLOT ' + (wi + 1) + ' · KEY ' + keyOf(wi), sizeTip(wi, wid), facBonus ? '+20% DAMAGE (FACTION)' : '', hullBonus ? '+20% DAMAGE (HULL)' : ''].filter(Boolean).join('&#10;');
            const col = wcm && wcm.getWeaponUiColor ? wcm.getWeaponUiColor(wid) : '#ff6a4a';
            return `<span class="pk-weapon${wi === 0 ? ' is-focus' : ''}" data-slot="${wi}" style="--pk-c:${col}" data-ui-tip-instant data-ui-tip-head="${wname}" data-ui-tip="${tip}">${ico}<span class="pk-wslot">${wi + 1}</span><span class="pk-wkey">${keyOf(wi) === 'SPACE' ? 'SPC' : keyOf(wi)}</span></span>`;
        }).join('');
        return `<div class="profile-loadout-title">STATS</div>
            <div class="profile-side-stats" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">${stats}</div>
            <div class="profile-start-inv" data-tip-side="left">${invHtml}</div>`;
    },
    /**
     * Equipment slots of the chosen start hull: [{kind, index, area}]. Weapon mounts are nose / core gun
     * plus wing rows; the other kinds are one each plus what the kit's area levels open.
     */
    startSlotPlan() {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        const kitObj = this.currentKit();
        const caps = { defenses: 1, abilities: 1, energy: 1 };
        const lvOf = (id) => Math.min(2, Number(((kitObj.bonus || {}).areas || {})[id]) || 0);
        (slm && slm.getShipAreas ? slm.getShipAreas() : []).forEach((a) => {
            if (a.id === 'wing') return;
            (slm.getAreaSlotBonus ? slm.getAreaSlotBonus(a.id, lvOf(a.id)) : []).forEach((key) => { caps[key] = (caps[key] || 0) + 1; });
        });
        const out = [];
        const n = Math.min(this.START_MAX_WEAPON_SLOTS, 1 + 2 * this.startWingRows(kitObj)) + this.PARTS_TEST_WEAPON_SLOTS;
        for (let i = 0; i < n; i++) out.push({ kind: 'weapon', index: i });
        [['defense', 'defenses'], ['energy', 'energy'], ['ability', 'abilities']].forEach(([kind, key]) => {
            for (let i = 0; i < caps[key]; i++) out.push({ kind, index: i });
        });
        return out;
    },
    /** Start inventory: the slots are not spread yet — one packed capsule per part kind, then cargo cells. */
    renderStartInvHtml(kitObj, kindColor) {
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        const st = slm && slm.inventoryStart ? slm.inventoryStart(this.startShipId()) : [4, 2];
        const cols = Math.max(3, Math.min(8, st[0] + (Number((kitObj.bonus || {}).invCols) || 0)));
        let rows = Math.max(1, st[1] + (Number((kitObj.bonus || {}).invRows) || 0));
        const ir = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer : null;
        const kindIcon = { weapon: 'statWeapon', defense: 'statArmor', energy: 'statEnergy', ability: 'statAbilities' };
        const plan = this.startSlotPlan();
        const cells = [];
        // The parts arrive packed: one pill stack per kind with its number of slots, as on the PARTS step.
        Object.keys(this.PART_KINDS).forEach((kind) => {
            const n = plan.filter((sl) => sl.kind === kind).length;
            const K = this.PART_KINDS[kind];
            if (n) cells.push(`<span class="hs-pick-cell ps-capsule" data-cap="${kind}" style="--pk-c:${K.color}" aria-label="${K.label} CAPSULE ×${n}" data-ui-tip="${K.label} CAPSULE ×${n}"><span class="ps-cap-pill" aria-hidden="true"></span><b>×${n}</b></span>`);
        });
        while (cells.length > cols * rows) rows += 1;
        while (cells.length < cols * rows) cells.push('<span class="hs-pick-cell hs-pick-cell-empty" aria-hidden="true"></span>');
        const gap = 4;
        const cs = `clamp(14px, min((100cqw - 20px - ${(cols - 1) * gap}px) / ${cols}, (100cqh - 44px - ${(rows - 1) * gap}px) / ${rows}), 60px)`;
        return `<div class="profile-start-inv-title">INVENTORY <b>${cols} × ${rows}</b></div>` +
            `<div class="hs-slot-picker hs-bay-inv" style="--cs:${cs};--inv-cols:${cols};--inv-rows:${rows}">` +
            `<div class="hs-pick-grid" style="grid-template-columns:repeat(${cols},minmax(0,var(--cs)));grid-template-rows:repeat(${rows},var(--cs));grid-auto-flow:dense;width:min(100%,calc(${cols} * var(--cs) + ${(cols - 1) * gap}px));max-width:100%;height:calc(${rows} * var(--cs) + ${(rows - 1) * gap}px)">${cells.join('')}</div></div>`;
    },
    /** Kit bonus + blurb: its own strip above the ship, beside the hull sidebar. */
    renderKitInfoHtml() {
        const kitObj = this.currentKit();
        const kitRow = this.startKits().find((k) => k[0] === kitObj.id);
        const kitIcon = kitRow && kitRow[3] && typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml ? iconRenderer.imgHtml(kitRow[3], 24, 'hs-pixel') : '';
        // One chip per bonus: icon + short value, the full text as tooltip; drawbacks (cargo cuts, missing hull areas) greyed.
        const chips = this.kitBonusItems(kitObj).map((it) => `<span class="pkb-chip${it.minus ? ' is-minus' : ''}" data-ui-tip-instant data-ui-tip="${it.text}" aria-label="${it.text}">` +
            `<span class="pkb-ico">${it.ico}</span><b>${it.val}</b></span>`).join('');
        return `<div class="pkb-head"><span class="pkb-label">${kitIcon}PROFILE BONUS</span><p class="profile-kit-desc">${kitObj.desc || (kitRow && kitRow[2]) || ''}</p></div>
            <div class="pkb-chips">${chips}</div>`;
    },
    /** Accent colour of the pending faction (portrait glow). */
    pilotAccent() {
        const fss = typeof factionShipStyles !== 'undefined' ? factionShipStyles : null;
        return fss && fss.getFactionStyle ? (fss.getFactionStyle(this.pendingFaction) || {}).accent : null;
    },
});

// Start step: big "machine vision" scan of the chosen hull in the free space under the profile list.
extendClass(ProfileSelectionManager, {
    /** Keeps the scan canvas alive (one rAF loop per overlay); called whenever the ship preview refreshes. */
    updateShipScan() {
        const cv = this.overlay && this.overlay.querySelector('.pss-canvas');
        if (!cv) return;
        const st = this._scan || (this._scan = { t0: performance.now(), key: '', ship: null, raf: 0, cv: null });
        st.cv = cv;
        st.shipId = this.startShipId();
        st.faction = this.pendingFaction;
        st.kitId = this.currentKit().id;
        if (st.raf) return;
        const loop = (now) => {
            st.raf = 0;
            if (!st.cv || !st.cv.isConnected) { this._scan = null; return; }
            if (!document.hidden && !document.documentElement.hasAttribute('data-vf-performance')) {
                try { this._drawShipScan(st, now); } catch (e) { /* keep the loop alive */ }
            }
            st.raf = requestAnimationFrame(loop);
        };
        st.raf = requestAnimationFrame(loop);
    },

    _scanShipSprite(st, scale) {
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        if (!loader || (loader.isLoaded && !loader.isLoaded()) || typeof shipConfigManager === 'undefined' || !shipConfigManager.getMergedModel) return null;
        const kit = this.currentKit();
        const model = Object.assign({}, shipConfigManager.getMergedModel(st.shipId), { id: st.shipId, faction: st.faction, factionPreview: true, previewProfileStats: this.currentKit().stats });
        const dis = {};
        (kit.off || []).forEach((a) => { dis[a] = true; });
        model.previewDisabledAreas = dis;
        model.previewCoreGun = kit.coreGun || null;
        model.previewSingleGun = true;
        model.previewWeapon2 = (kit.bonus || {}).weapon2 || null;
        model.previewWingRows = this.startWingRows();
        if (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.applyLayoutToModel) shipLoadoutManager.applyLayoutToModel(model, st.shipId);
        model.faction = st.faction;
        const mw = Math.max(1, model.width || 20), mh = Math.max(1, model.height || 16), pad = 6;
        const c = document.createElement('canvas');
        c.width = Math.round(mw * scale) + pad * 2;
        c.height = Math.round(mh * scale) + pad * 2;
        const x = c.getContext('2d');
        x.imageSmoothingEnabled = false;
        loader.renderShip(x, model, pad, pad, scale, null, 0, { showThrusterGlow: true, allowColorMountSprites: true });
        return c;
    },

    _drawShipScan(st, now) {
        const cv = st.cv;
        const bw = cv.clientWidth, bh = cv.clientHeight;
        if (bw < 40 || bh < 40) return;
        if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; st.key = ''; }
        const c = cv.getContext('2d');
        c.imageSmoothingEnabled = false;
        const T = (now - st.t0) / 1000;
        const cfg = (typeof shipConfigManager !== 'undefined' && shipConfigManager.getConfig(st.shipId)) || {};
        // Scan colours follow the active faction: R = line colour, RL = highlight, rgb(k, a) = shade k of it.
        const hex = /^#([0-9a-f]{6})$/i.exec(String(this.getFactionColor(st.faction) || '')) || [0, 'c4503c'];
        const base = [0, 2, 4].map((n) => parseInt(hex[1].substr(n, 2), 16));
        const rgb = (k, a) => 'rgba(' + base.map((v) => Math.round(k <= 1 ? v * k : v + (255 - v) * (k - 1))).join(',') + ',' + a + ')';
        const R = rgb(1, 1), RL = rgb(1.45, 1);
        const mm = (typeof shipConfigManager !== 'undefined' && shipConfigManager.getMergedModel) ? shipConfigManager.getMergedModel(st.shipId) : null;
        const mw = Math.max(1, (mm && mm.width) || 20), mh = Math.max(1, (mm && mm.height) || 16);

        // Layout: text only above and below the hull; the hull gets the full width in between.
        const fs = bw < 300 ? 9 : 10, lh = fs + 4;
        const topH = 18 + lh * 2 + 4;
        const botH = lh + 8 + Math.max(30, Math.min(52, Math.round(bh * 0.2))) + 6;
        const areaY = topH, areaH = Math.max(40, bh - topH - botH);
        const fit = Math.min((bw * 0.9) / mw, (areaH - 28) / mh);
        const scale = Math.max(1, Math.floor(fit * 2) / 2);
        const key = [st.shipId, st.faction, st.kitId, scale].join('|');
        if (st.key !== key) {
            const spr = this._scanShipSprite(st, scale);
            if (!spr) return;
            const tint = document.createElement('canvas');
            tint.width = spr.width + 4; tint.height = spr.height + 4;
            const tc = tint.getContext('2d');
            tc.imageSmoothingEnabled = false;
            const sil = document.createElement('canvas');
            sil.width = spr.width; sil.height = spr.height;
            const sc = sil.getContext('2d');
            sc.drawImage(spr, 0, 0);
            sc.globalCompositeOperation = 'source-in';
            sc.fillStyle = RL; sc.fillRect(0, 0, sil.width, sil.height);
            const body = document.createElement('canvas');
            body.width = spr.width; body.height = spr.height;
            const bc = body.getContext('2d');
            bc.drawImage(spr, 0, 0);
            bc.globalCompositeOperation = 'source-atop';
            bc.globalAlpha = 0.5;
            bc.fillStyle = R; bc.fillRect(0, 0, body.width, body.height);
            tc.drawImage(body, 2, 2);
            st.sprite = tint; st.key = key; st.typeStart = now;
        }
        const spr = st.sprite;

        c.clearRect(0, 0, bw, bh);
        const g = c.createRadialGradient(bw / 2, bh / 2, 10, bw / 2, bh / 2, Math.max(bw, bh) * 0.7);
        g.addColorStop(0, rgb(0.22, 0.5)); g.addColorStop(1, rgb(0.07, 0.9));
        c.fillStyle = g; c.fillRect(0, 0, bw, bh);
        c.strokeStyle = rgb(1.1, 0.05); c.lineWidth = 1;
        for (let x = 0; x < bw; x += 16) { c.beginPath(); c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, bh); c.stroke(); }
        for (let y = 0; y < bh; y += 16) { c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(bw, y + 0.5); c.stroke(); }

        // Hull, centred in its band, with the scan sweep.
        const sx = Math.round((bw - spr.width) / 2), sy = Math.round(areaY + (areaH - spr.height) / 2);
        const sweep = (T * 0.55) % 1;
        const jit = 0;   // no horizontal glitch tick: the hull stays rock steady
        c.globalAlpha = 0.8; c.drawImage(spr, sx + jit, sy); c.globalAlpha = 1;
        const by = sy + sweep * spr.height;
        c.save();
        c.beginPath(); c.rect(sx - 8, by - 3, spr.width + 16, 6); c.clip();
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.3;
        c.drawImage(spr, sx + jit, sy);
        c.restore();
        c.fillStyle = rgb(1.15, 0.55); c.fillRect(sx - 14, Math.round(by), spr.width + 28, 1);
        c.fillStyle = rgb(1.15, 0.08); c.fillRect(sx - 14, Math.round(by) - 6, spr.width + 28, 6);
        const pad = 8, bx = sx - pad, byy = sy - pad, bww = spr.width + pad * 2, bhh = spr.height + pad * 2, arm = 12;
        c.strokeStyle = rgb(1, 0.7); c.lineWidth = 1;
        [[bx, byy, 1, 1], [bx + bww, byy, -1, 1], [bx, byy + bhh, 1, -1], [bx + bww, byy + bhh, -1, -1]].forEach(([x, y, dx, dy]) => {
            c.beginPath(); c.moveTo(x, y + dy * arm); c.lineTo(x, y); c.lineTo(x + dx * arm, y); c.stroke();
        });
        c.lineWidth = 1; c.strokeStyle = rgb(1, 0.3);
        c.beginPath(); c.moveTo(bx + arm, byy + bhh + 0.5); c.lineTo(bx + bww - arm, byy + bhh + 0.5); c.stroke();
        for (let i = 0; i <= 10; i++) { const x = bx + arm + ((bww - arm * 2) * i) / 10; c.beginPath(); c.moveTo(x + 0.5, byy + bhh - 3); c.lineTo(x + 0.5, byy + bhh + 3); c.stroke(); }

        // Text: characters decode from noise, and the data keeps shimmering afterwards.
        const GL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&$@?/<>+=';
        const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
        const since = Math.max(0, (now - (st.typeStart || now)) / 1000);
        const decode = (txt, row, delay) => {
            let out = '';
            for (let i = 0; i < txt.length; i++) {
                const ch = txt[i];
                if (ch === ' ') { out += ' '; continue; }
                const settle = delay + i * 0.035;                       // when this glyph locks in
                if (since < settle - 0.35) { out += ''; break; }        // not started yet
                const tick = Math.floor(T * 18);
                if (since < settle) out += GL[Math.floor(hash(i + row * 31, tick) * GL.length)];
                else if (hash(i + row * 17, Math.floor(T * 9)) > 0.965) out += GL[Math.floor(hash(i, tick + row) * GL.length)];   // live shimmer
                else out += ch;
            }
            return out;
        };
        const wcount = this.startWeaponSlots ? this.startWeaponSlots(null).length : 1;
        const threat = Math.round((Number(cfg.weaponDamage || cfg.damage) || 1) * (1 + wcount) + (Number(cfg.maxHealth) || 0) / 20 + (Number(cfg.armor) || 0));
        const kitL = String(this.currentKit().label || '').slice(0, 10);
        const top = [
            ['TARGET ' + String(cfg.name || st.shipId || '').toUpperCase().slice(0, 18), 'CLASS ' + String((mm && mm.class) || cfg.role || 'LIGHT').toUpperCase().slice(0, 8)],
            ['HULL ' + (cfg.maxHealth != null ? cfg.maxHealth : '--'), 'ARMOR ' + (cfg.armor != null ? cfg.armor : '--'), 'SPEED ' + (cfg.speed != null ? cfg.speed : '--'), 'DMG ' + (cfg.weaponDamage || cfg.damage || '--')]
        ];
        const bottom = ['MOUNTS ' + wcount, 'KIT ' + kitL.toUpperCase(), 'THREAT ' + threat + (threat > 30 ? ' HI' : threat > 16 ? ' MID' : ' LOW')];
        c.font = 'bold ' + fs + 'px monospace'; c.textBaseline = 'top';
        const rowOut = (cells, y, row, delay, color) => {
            // Cells are laid out by their real text width (spread over the row), so long names never collide.
            const ws = cells.map((t) => c.measureText(t).width);
            const free = Math.max(0, (bw - 16) - ws.reduce((a, b) => a + b, 0));
            const gap = cells.length > 1 ? free / (cells.length - 1) : 0;
            let x = 8;
            cells.forEach((t, i) => {
                c.textAlign = 'left';
                c.fillStyle = (row === 0 && i === 0) ? RL : color;
                c.fillText(decode(t, row * 7 + i, delay + i * 0.12), x, y);
                x += ws[i] + gap;
            });
        };
        c.fillStyle = R; c.textAlign = 'left'; c.fillText('CYBERDYNE VISION v1.0', 8, 5);
        c.textAlign = 'right'; c.fillStyle = RL; c.fillText(String(Math.floor(T * 100) % 10000).padStart(4, '0'), bw - 8, 5);
        rowOut(top[0], 18, 0, 0.0, R);
        rowOut(top[1], 18 + lh, 1, 0.5, R);
        const by0 = bh - botH;
        rowOut(bottom, by0 + 2, 2, 1.0, R);

        // Spectrometer + sine wave in the bottom strip.
        const sy0 = by0 + lh + 6, sh = bh - sy0 - 6, sw = bw - 16, sxo = 8;
        c.strokeStyle = rgb(1, 0.25); c.lineWidth = 1;
        c.strokeRect(sxo + 0.5, sy0 + 0.5, sw - 1, sh - 1);
        const bars = Math.max(12, Math.floor(sw / 7)), bwid = sw / bars;
        const energy = 0.55 + 0.45 * Math.sin(T * 0.9);                      // slow breathing of the whole spectrum
        for (let i = 0; i < bars; i++) {
            const f = i / bars;
            const v = (0.5 + 0.5 * Math.sin(T * 5.2 + i * 0.7)) * (0.55 + 0.45 * Math.sin(T * 2.3 + i * 1.9)) * (1 - f * 0.45) * energy
                + hash(i, Math.floor(T * 14)) * 0.18;
            const h = Math.max(1, Math.round(Math.min(1, v) * (sh - 4)));
            c.fillStyle = rgb(1, 0.3);
            c.fillRect(Math.round(sxo + 2 + i * bwid), sy0 + sh - 2 - h, Math.max(2, Math.floor(bwid) - 2), h);
            c.fillStyle = RL;                                                   // peak cap
            c.fillRect(Math.round(sxo + 2 + i * bwid), sy0 + sh - 2 - h, Math.max(2, Math.floor(bwid) - 2), 1);
        }
        // Sine wave over the bars (two harmonics, scrolling).
        c.strokeStyle = rgb(1.45, 0.7); c.lineWidth = 1; c.beginPath();
        for (let x = 0; x <= sw; x += 2) {
            const ph = x / sw * Math.PI * 6 - T * 4;
            const y = sy0 + sh / 2 + Math.sin(ph) * (sh * 0.28) * (0.6 + 0.4 * Math.sin(T * 1.3)) + Math.sin(ph * 2.6 + T) * (sh * 0.07);
            if (x === 0) c.moveTo(sxo + x, y); else c.lineTo(sxo + x, y);
        }
        c.stroke();

        // Scanlines + faint flicker.
        c.fillStyle = 'rgba(0,0,0,0.18)';
        for (let y = 0; y < bh; y += 3) c.fillRect(0, y, bw, 1);
        c.fillStyle = rgb(1.1, 0.01 + 0.01 * Math.sin(T * 9));
        c.fillRect(0, 0, bw, bh);
    }
});
