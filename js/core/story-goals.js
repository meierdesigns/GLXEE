"use strict";

// Small, reachable goals per story. Some count inside stages (kills, clears), some outside
// (docking, selling, buying, travelling). Each one pops a toast the moment it is met.
(function () {
    const THEMES = {
        combat: { color: '#ff6a5a', label: 'COMBAT' },
        trade: { color: '#6fe08a', label: 'TRADE' },
        explore: { color: '#5ad1ff', label: 'EXPLORE' },
        industry: { color: '#c98bff', label: 'INDUSTRY' }
    };
    const KIND = { fight: '#ff6a5a', mission: '#ffd35a', trade: '#6fe08a', explore: '#5ad1ff', build: '#c98bff' };
    // story: [theme, goals]. k kills, s stages, m missions, d station docks, v sales, b buys/crafts,
    // c credits earned, t flights to another place, p new planets. The stories of one profile differ in theme.
    const STORIES = {
        void_answer: 'combat k8 m1 k30 s2 t2', ring_crossing: 'explore t2 d1 p1 m1 c200', subtraction: 'industry k15 s3 v2 b1 m2',
        drowned_fleet: 'explore t1 p1 k12 v1 m1', salvage_deep: 'industry v1 b1 c120 s2 d1',
        scrap_haul: 'industry v2 c150 b1 k8 d1', wreck_pick: 'combat k6 s1 v1 k25 m1',
        ore_tribute: 'trade c200 v2 d2 m1 k15', mine_takeover: 'industry b1 s2 k20 c100 m2', banner_war: 'combat k20 s2 m2 k60 t2',
        cold_drift: 'explore t3 p1 k10 m1 d1', nameless_lane: 'combat k7 s1 t2 m1 k35',
        war_routine: 'combat k12 s2 k45 m2 b1', assimilate: 'industry b2 v1 k18 s1 c140', zero_dissent: 'explore p1 t2 k25 m2 s3',
        stolen_guns: 'combat k5 b1 s1 k30 m1', boarding_path: 'trade v1 d1 k12 c180 m2',
        lane_duty: 'trade d2 m1 c100 t1 k8', first_commission: 'combat k4 s1 m1 d1 k20',
        recon_sweep: 'explore t2 p1 d1 k10 m1', signal_trace: 'combat k9 t1 s2 m2 k28',
        arena_path: 'combat k10 s1 k35 m2 s3', claw_challenge: 'industry b1 k22 v1 m1 c130', honor_duel: 'trade c160 k14 d1 b1 m3',
        black_run: 'explore t2 d1 v1 m1 c150', chain_market: 'industry v2 b1 d2 c220 m2', dock_debt: 'trade d1 v1 k10 c300 m3',
        dockyard_call: 'industry b1 d1 s1 v1 m2', hull_recovery: 'explore t1 k14 p1 c110 m1',
        first_raid: 'combat k6 s1 c90 m1 k26', supply_strike: 'trade v1 c170 k16 d1 s2',
        prototype_run: 'combat k11 s2 m1 k38 b1', weapon_trial: 'industry b2 k7 s1 c110 v1', black_box: 'explore t2 p1 s2 m2 d1',
        rift_opening: 'explore p1 t2 m1 s1 p2', echo_chase: 'combat k13 m1 s2 k42 t1', fold_hunt: 'trade d2 k18 c190 t3 m2',
        ore_audit: 'industry v1 c130 b1 s1 t1', feedstock_sweep: 'combat k15 s2 v1 k50 m1', hex_claim: 'trade b1 d2 c180 m2 s2',
        first_compile: 'combat k3 s1 m1 b1 k15', diagnostic_run: 'explore d1 t1 k8 p1 m2',
        hijack_hold: 'combat k14 v1 s2 m2 c160', cargo_fence: 'trade v2 d1 c130 t2 m1', freighter_take: 'explore t3 p1 k20 v1 m3',
        patrol_wing: 'combat k9 s1 m2 k32 t1', convoy_charter: 'trade d1 c120 m1 v1 s2', border_watch: 'explore t2 p1 k16 d2 m2',
        blood_trial: 'combat k5 s1 m1 k25 s3', pack_hunt: 'explore t1 k18 d1 m2 p1'
    };
    const STAT = {
        k: ['fight', 'kills', (n) => 'Shoot down ' + n + ' enemies', (n) => 20 + 4 * n],
        s: ['fight', 'stages', (n) => 'Clear ' + n + (n > 1 ? ' stages' : ' stage'), (n) => 80 * n],
        m: ['mission', 'missions', (n) => 'Finish ' + n + (n > 1 ? ' missions' : ' mission'), (n) => 100 * n],
        d: ['explore', 'docks', (n) => (n > 1 ? 'Dock ' + n + ' times at a station' : 'Dock at a station'), (n) => 30 + 20 * n],
        v: ['trade', 'sales', (n) => (n > 1 ? 'Sell ' + n + ' times' : 'Sell something'), (n) => 40 + 20 * n],
        b: ['build', 'buys', (n) => (n > 1 ? 'Buy or craft ' + n + ' things' : 'Buy or craft something'), (n) => 80 * n],
        c: ['trade', 'earned', (n) => 'Earn ' + n + ' credits', (n) => Math.round(n * 0.6)],
        t: ['explore', 'travels', (n) => (n > 1 ? 'Fly to ' + n + ' other locations' : 'Fly to another location'), (n) => 30 + 20 * n],
        p: ['explore', 'planets', (n) => 'Discover ' + n + (n > 1 ? ' new planets' : ' new planet'), (n) => 100 * n]
    };
    // 9x9 pixel icons, one per kind of goal.
    const ICONS = {
        kills: ['....#....', '..#####..', '.#..#..#.', '.#.....#.', '###.#.###', '.#.....#.', '.#..#..#.', '..#####..', '....#....'],
        stages: ['.##......', '.######..', '.#######.', '.######..', '.##......', '.##......', '.##......', '.##......', '####.....'],
        missions: ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..##.##..', '.##...##.', '.#.....#.'],
        docks: ['....#....', '...###...', '....#....', '.#######.', '##.###.##', '.#######.', '....#....', '...###...', '....#....'],
        sales: ['....##...', '...####..', '..##.###.', '.###..###', '#########', '########.', '######...', '.####....', '..##.....'],
        buys: ['##.......', '.##......', '.########', '.########', '..######.', '..######.', '...####..', '.........', '...#..#..'],
        earned: ['..#####..', '.##...##.', '##..#..##', '##.###.##', '##.#...##', '##.###.##', '##..#..##', '.##...##.', '..#####..'],
        travels: ['.....#...', '.....##..', '########.', '#########', '########.', '.....##..', '.....#...', '.........', '##.##.##.'],
        planets: ['.........', '..####..#', '.######.#', '########.', '###.##.##', '##.#####.', '#.#####..', '#.####...', '.........']
    };
    const icon = (stat, color, size) => {
        let body = '';
        (ICONS[stat] || ICONS.missions).forEach((row, y) => [...row].forEach((v, x) => { if (v === '#') body += 'M' + x + ' ' + y + 'h1v1h-1z'; }));
        return '<svg class="vf-goal-ico" width="' + size + '" height="' + size + '" viewBox="-1 -1 11 11" shape-rendering="crispEdges" aria-hidden="true">'
            + '<path d="' + body + '" fill="none" stroke="#05060a" stroke-width="1"/><path d="' + body + '" fill="' + color + '"/></svg>';
    };
    Object.assign(ICONS, {
        weapon: ['....#....', '...###...', '...###...', '...###...', '.#.###.#.', '.#######.', '.##.#.##.', '.#.....#.', '.........'],
        energy: ['.....##..', '....##...', '...##....', '..######.', '....##...', '...##....', '..##.....', '..#......', '.........'],
        ability: ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..##.##..', '.##...##.', '.#.....#.'],
        slot: ['......##.', '.....####', '....#####', '...#####.', '..##.##..', '.#...#...', '#...#....', '#..#.....', '.##......'],
        portal: ['...###...', '.##...##.', '.#.###.#.', '#.#...#.#', '#.#.#.#.#', '#.#...#.#', '.#.###.#.', '.##...##.', '...###...']
    });
    const REWARD_TINT = { weapon: '#ff9a4a', energy: '#5ff0ff', ability: '#c98bff', slot: '#6fe08a', portal: '#ffd35a' };
    const SPECIAL = ['drone_call', 'freeze_shots', 'bio_spores', 'ember_burst', 'scrap_mines'];
    const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    const partName = (kind, id) => {
        const m = kind === 'weapon' ? window.weaponConfigManager || (typeof weaponConfigManager !== 'undefined' ? weaponConfigManager : null)
            : (typeof abilityConfigManager !== 'undefined' ? abilityConfigManager : null);
        const item = m && (kind === 'weapon' ? m.getWeapon(id) : m.getAbility(id));
        return String((item && item.name) || id).replace(/_/g, ' ').toUpperCase().replace(/(MK\d) MK2$/, '$1+');
    };
    const partReward = (kind, ctx, seed) => {
        let list = window.vfStartParts ? window.vfStartParts.offer(ctx.faction, ctx.kit, kind).map((e) => e.id) : [];
        if (kind === 'ability') {
            const special = list.filter((id) => SPECIAL.indexOf(id) >= 0);
            if (special.length) list = special;
        }
        const id = list.length ? list[hash(seed) % list.length] : null;
        return id ? { type: kind, id, label: partName(kind, id) } : null;
    };
    const portalReward = (ctx, seed) => {
        if (typeof planetConfigManager === 'undefined' || !planetConfigManager.getGalaxyIds) return null;
        const list = planetConfigManager.getGalaxyIds().filter((g) => g !== 'milky_way' && g !== ctx.galaxy
            && !(typeof profileManager !== 'undefined' && ctx.profile
                && (profileManager.ownsPortal(g, ctx.profile) || profileManager.hasPortalInInventory(g, ctx.profile)))
            && (!planetConfigManager.getGalaxyFaction || planetConfigManager.getGalaxyFaction(g) !== ctx.faction));
        if (!list.length) return null;
        const id = list[hash(seed) % list.length], g = planetConfigManager.getGalaxy(id);
        return { type: 'portal', id, label: 'PORTAL ' + String((g && g.name) || id).replace(/_/g, ' ').toUpperCase() };
    };
    const entry = (pathId) => (STORIES[pathId] || 'combat k5 s1 m1 k40 d1').split(' ');
    const themeOf = (pathId) => entry(pathId)[0];
    const goalsOf = (pathId) => entry(pathId).slice(1).map((code) => {
        const [kind, stat, text, reward] = STAT[code[0]], n = Number(code.slice(1));
        return { id: code, stat, target: n, text: text(n), reward: Math.round(reward(n) * 0.5) * 10, color: KIND[kind] };
    });

    const api = {
        icon,
        /** What each goal of a story hands out; the harder the goal, the bigger the prize. */
        rewards(pathId, ctx) {
            const order = this.goals(pathId).slice().sort((a, b) => a.reward - b.reward);
            const out = {};
            order.forEach((g, rank) => {
                const seed = pathId + '|' + g.id;
                const r = rank === 4 ? portalReward(ctx, seed)
                    : rank === 3 ? { type: 'slot', label: 'WEAPON SLOT CAPSULE' }
                    : partReward(['weapon', 'energy', 'ability'][rank], ctx, seed);
                const got = r || partReward('weapon', ctx, seed) || { type: 'weapon', id: 'rapid', label: partName('weapon', 'rapid') };
                out[g.id] = Object.assign(got, { color: REWARD_TINT[got.type] });
            });
            return out;
        },

        context(p) {
            const gid = p && profileManager.getCurrentGalaxyId ? profileManager.getCurrentGalaxyId(p) : '';
            return { profile: p, faction: (p && p.faction) || 'terran', kit: p && p.storyPath && p.storyPath.kitId, galaxy: gid };
        },

        /** Puts the prize into the profile; returns what was really handed out. */
        grant(p, r) {
            if (r.type === 'portal') {
                profileManager.ensureEconomyDefaults(p);
                p.homeStation.portalInventory.push(r.id);
                const f = planetConfigManager.getGalaxyFaction && planetConfigManager.getGalaxyFaction(r.id);
                if (f && profileManager.discoverFaction) profileManager.discoverFaction(f);
                return r;
            }
            if (r.type === 'slot') {
                if (this.grantSlot(p)) return r;
                r = partReward('weapon', this.context(p), 'slot|' + p.storyPath.pathId);
                if (!r) return { type: 'slot', label: 'NOTHING (ALL SLOTS OWNED)', color: REWARD_TINT.slot };
                r.color = REWARD_TINT.weapon;
            }
            profileManager.addCargoPart(r.type, r.id, 1);
            return r;
        },

        /** One more weapon slot on the active ship, delivered as a packed capsule to unpack there. */
        grantSlot(p) {
            const id = profileManager.getActiveShipId && profileManager.getActiveShipId();
            const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
            if (!id || !slm || !profileManager.usesWeaponSlotPurchase || !profileManager.usesWeaponSlotPurchase(p)) return false;
            const bought = profileManager.getWeaponSlotsBought(id, p);
            if (bought >= profileManager.getMaxWeaponSlotsBought()) return false;
            const guns = () => ((slm.buildHangarSlots(id) || {}).slots || []).filter((s) => s && s.kind === 'weapon');
            const had = guns().length;
            if (!p.shipUpgrades) p.shipUpgrades = {};
            if (!p.shipUpgrades[id]) p.shipUpgrades[id] = { frameLevel: 0 };
            p.shipUpgrades[id].weaponSlotsBought = bought + 1;
            const added = guns().filter((s, i) => i >= had).map((s) => s.index);
            // the new mount is delivered empty and packed: the hull would otherwise fill it with a default gun
            added.forEach((i) => slm.setSlotModule(id, 'weapon', i, null));
            if (added.length) slm.setSlotPacked(id, 'weapon', added[added.length - 1], true);
            return true;
        },
        /** Story missions are the main line, so they pay several times a normal sortie. */
        missionReward(reward) {
            const out = {};
            Object.keys(reward || {}).forEach((id) => { out[id] = id.indexOf('part:') === 0 ? reward[id] : (Number(reward[id]) || 0) * 4; });
            return out;
        },
        theme(pathId) { const id = themeOf(pathId); return Object.assign({ id }, THEMES[id]); },
        goals(pathId) { return goalsOf(pathId); },

        profile() {
            if (typeof profileManager === 'undefined' || !profileManager.getActiveProfile) return null;
            const p = profileManager.getActiveProfile();
            return p && p.storyPath && p.storyPath.pathId ? p : null;
        },

        /** Raw totals of the profile; goals count from the moment the tracking started. */
        totals(p) {
            let stages = 0;
            Object.values((p.progress && p.progress.galaxies) || {}).forEach((g) => Object.values((g && g.stages) || {}).forEach((s) => {
                stages += (Number(s.highestStage) || 0) + (s.bossCleared ? 1 : 0);
            }));
            return {
                stages,
                missions: Number(p.missionsCompleted) || 0,
                planets: ((p.discovered && p.discovered.planets) || []).length
            };
        },

        state(p) {
            if (!p.storyGoals || p.storyGoals.path !== p.storyPath.pathId) {
                p.storyGoals = { path: p.storyPath.pathId, base: this.totals(p), count: {}, visited: [], done: {} };
            }
            return p.storyGoals;
        },

        add(stat, n) {
            const p = this.profile();
            if (!p) return;
            const st = this.state(p);
            st.count[stat] = (st.count[stat] || 0) + (n || 1);
            this.check();
        },

        value(st, totals, stat) {
            if (stat in totals) return Math.max(0, totals[stat] - (st.base[stat] || 0));
            return st.count[stat] || 0;
        },

        check() {
            const p = this.profile();
            if (!p) return;
            this.wrap();
            const st = this.state(p);
            this.watchLocation(p, st);
            const totals = this.totals(p), list = this.goals(st.path);
            let changed = false, prizes = null;
            list.forEach((g) => {
                if (st.done[g.id] || this.value(st, totals, g.stat) < g.target) return;
                st.done[g.id] = Date.now();
                changed = true;
                prizes = prizes || this.rewards(st.path, this.context(p));
                const prize = this.grant(p, prizes[g.id]);
                this.toast(g.color, 'GOAL COMPLETE ' + Object.keys(st.done).length + '/' + list.length, g.text,
                    prize.label, icon(g.stat, g.color, 22), icon(prize.type, prize.color, 22));
            });
            if (changed) profileManager.save();
        },

        watchLocation(p, st) {
            if (!profileManager.getShipLocation || !profileManager.getCurrentGalaxyId) return;
            const loc = profileManager.getShipLocation(profileManager.getCurrentGalaxyId(p), p);
            if (!loc || !loc.id) return;
            const key = loc.kind + ':' + loc.id;
            if (st.last === key) return;
            if (st.last) st.count.travels = (st.count.travels || 0) + 1;
            st.last = key;
            if (loc.kind === 'post') st.count.docks = (st.count.docks || 0) + 1;
        },

        /** Sales and purchases are read off the credit balance around the manager's own calls. */
        wrap() {
            if (this._wrapped || typeof ProfileManager === 'undefined') return;
            this._wrapped = true;
            const proto = ProfileManager.prototype;
            Object.getOwnPropertyNames(proto).filter((n) => /^(sell|buy|craft)/.test(n) && typeof proto[n] === 'function').forEach((name) => {
                const base = proto[name];
                const self = this;
                proto[name] = function () {
                    const p = this.getActiveProfile();
                    const before = p ? Number(p.credits) || 0 : 0;
                    const res = base.apply(this, arguments);
                    const diff = (p ? Number(p.credits) || 0 : 0) - before;
                    const ok = res !== false && res !== null && !(res && res.ok === false);
                    if (/^sell/.test(name) && diff > 0) self.add('sales');
                    else if (/^buy/.test(name) && diff < 0) self.add('buys');
                    else if (/^craft/.test(name) && ok) self.add('buys');
                    return res;
                };
            });
            const gain = proto.addCredits;
            if (gain) {
                const self = this;
                proto.addCredits = function (amount) {
                    const res = gain.apply(this, arguments);
                    if (Number(amount) > 0) self.add('earned', Math.round(Number(amount)));
                    return res;
                };
            }
        },

        toast(color, head, text, reward, art, prizeArt) {
            const host = document.fullscreenElement || document.body;
            let box = document.querySelector('.vf-goal-toasts');
            if (!box) {
                box = document.createElement('div');
                box.className = 'vf-goal-toasts';
                box.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483000;display:flex;flex-direction:column;gap:8px;pointer-events:none;';
            }
            if (box.parentNode !== host) host.appendChild(box);
            const el = document.createElement('div');
            el.setAttribute('role', 'status');
            el.style.cssText = 'min-width:220px;max-width:320px;padding:10px 14px;background:#05060a;color:#f2f2f2;border-left:4px solid ' + color
                + ';font:bold 12px/1.5 var(--ui-font-family,monospace);letter-spacing:.08em;text-transform:uppercase;opacity:0;transform:translateX(20px);transition:opacity .25s,transform .25s;';
            const b = document.createElement('div');
            b.style.color = color;
            b.textContent = '★ ' + head;
            const t = document.createElement('div');
            t.textContent = text;
            if (art) {
                t.style.cssText = 'display:flex;align-items:center;gap:8px;';
                t.insertAdjacentHTML('afterbegin', art);
            }
            el.append(b, t);
            if (reward) {
                const r = document.createElement('div');
                r.style.cssText = 'color:#ffd35a;font-size:16px;margin-top:4px;';
                r.textContent = reward;
                r.insertAdjacentHTML('afterbegin', (prizeArt || '') + ' ');
                el.appendChild(r);
            }
            box.appendChild(el);
            requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'none'; });
            setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 4200);
        }
    };
    window.vfStoryGoals = api;
    setInterval(() => { try { api.check(); } catch (e) { console.warn('Story goals', e); } }, 700);
})();
