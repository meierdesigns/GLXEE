"use strict";

// Active ship abilities: drones, frost shots, bio spores, ember bursts, scrap mines. They fire by themselves.
// The simulation knows only rectangles, so a stage and the profile-creation preview run the same code.
window.vfShipAbilities = (function () {
    const DEF = {
        drone_call:   { every: 9,   life: 6 },
        freeze_shots: { every: 1.6 },
        bio_spores:   { every: 2.6 },
        ember_burst:  { every: 4 },
        scrap_mines:  { every: 3 }
    };
    const HOLD = 0.9;                                                   // seconds shown as ready before firing
    const base = (id) => String(id || '').replace(/_m$/, '');
    const mid = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    const near = (targets, x, y) => targets.reduce((best, e) => {
        const d = Math.hypot(mid(e).x - x, mid(e).y - y);
        return !best || d < best.d ? { e, d } : best;
    }, null);
    const inside = (e, x, y, pad) => x >= e.x - pad && x <= e.x + e.width + pad && y >= e.y - pad && y <= e.y + e.height + pad;

    function create() { return { t: 0, next: {}, drones: [], shots: [], frozen: [] }; }

    function cast(st, id, ship, power, mk2) {
        const c = mid(ship);
        const add = (o) => st.shots.push(Object.assign({ x: c.x, y: ship.y, vx: 0, vy: -90, age: 0, life: 4, dmg: 4 }, o));
        if (id === 'drone_call') {
            st.drones = [];
            for (let i = 0; i < (mk2 ? 3 : 2); i++) st.drones.push({ i, x: c.x, y: c.y, until: st.t + DEF.drone_call.life, fire: st.t + 0.3 * i, power });
        } else if (id === 'freeze_shots') {
            add({ kind: 'ice', vy: -130, dmg: 6 * power, home: 2 });
        } else if (id === 'bio_spores') {
            for (let i = 0; i < 6; i++) add({ kind: 'spore', x: c.x, y: c.y, vx: (i - 2.5) * 22, vy: -12 - (i % 3) * 10, dmg: 3 * power, home: 1.6, life: 5 });
        } else if (id === 'ember_burst') {
            for (let i = 0; i < 9; i++) add({ kind: 'ember', vx: (i - 4) * 20, vy: -110 + Math.abs(i - 4) * 6, dmg: 4 * power, life: 1.1 });
        } else if (id === 'scrap_mines') {
            add({ kind: 'mine', x: c.x + (st.t % 2 < 1 ? -ship.width * 0.6 : ship.width * 0.6), y: c.y, vy: -28, dmg: 14 * power, life: 7 });
        }
    }

    /** env = { ship, targets: [rects], hit(target, dmg), freeze(target, ms) } */
    function update(st, ids, env, dt) {
        const ship = env.ship, targets = env.targets || [];
        st.t += dt;
        const fitted = {};
        (ids || []).forEach((raw) => { if (DEF[base(raw)]) fitted[base(raw)] = /_m$/.test(raw); });
        Object.keys(fitted).forEach((id) => {
            if (st.next[id] == null) st.next[id] = st.t + 0.6;
            if (st.t < st.next[id] || !targets.length) return;
            st.next[id] = st.t + DEF[id].every;
            cast(st, id, ship, fitted[id] ? 1.5 : 1, fitted[id]);
        });
        const c = mid(ship);
        st.drones = st.drones.filter((d) => d.until > st.t && fitted.drone_call != null);
        st.drones.forEach((d) => {
            const a = st.t * 2.2 + d.i * Math.PI * 2 / st.drones.length, r = ship.width * 0.8 + 6;
            const k = 1 - Math.exp(-dt * 8);
            d.x += (c.x + Math.cos(a) * r - d.x) * k;
            d.y += (c.y + Math.sin(a) * r * 0.45 - d.y) * k;
            const hit = st.t >= d.fire && near(targets, d.x, d.y);
            if (!hit) return;
            d.fire = st.t + 0.45;
            const to = mid(hit.e), len = Math.max(1, hit.d);
            st.shots.push({ kind: 'bolt', x: d.x, y: d.y, vx: (to.x - d.x) / len * 150, vy: (to.y - d.y) / len * 150, dmg: 3 * d.power, age: 0, life: 2 });
        });
        st.shots = st.shots.filter((s) => {
            s.age += dt;
            const aim = s.home && s.age > 0.25 && near(targets, s.x, s.y);
            if (aim) {
                const to = mid(aim.e), k = 1 - Math.exp(-dt * s.home * 2), speed = s.kind === 'ice' ? 130 : 70;
                s.vx += ((to.x - s.x) / Math.max(1, aim.d) * speed - s.vx) * k;
                s.vy += ((to.y - s.y) / Math.max(1, aim.d) * speed - s.vy) * k;
            }
            s.x += s.vx * dt; s.y += s.vy * dt;
            if (s.kind === 'mine') { s.vx = 0; s.vy *= 1 - dt * 0.6; }
            const e = targets.find((t) => inside(t, s.x, s.y, s.kind === 'mine' ? 8 : 1));
            if (!e) return s.age < s.life;
            env.hit(e, Math.max(1, Math.round(s.dmg)));
            if (s.kind === 'ice') {
                env.freeze(e, 1800);
                st.frozen = st.frozen.filter((f) => f.e !== e).concat({ e, until: st.t + 1.8 });
            }
            if (s.kind === 'mine') st.shots.push({ kind: 'blast', x: s.x, y: s.y, vx: 0, vy: 0, age: 0, life: 0.35, dmg: 0, dead: true });
            return false;
        }).concat();
        st.frozen = st.frozen.filter((f) => f.until > st.t);
    }

    function draw(ctx, st) {
        const px = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
        st.drones.forEach((d) => {
            px(d.x - 3, d.y - 1, 7, 3, '#05060a'); px(d.x - 2, d.y - 1, 5, 2, '#9fc4ff'); px(d.x, d.y - 2, 1, 1, '#ffffff');
            px(d.x - 3, d.y, 1, 2, '#5ab8ff'); px(d.x + 3, d.y, 1, 2, '#5ab8ff');
        });
        st.shots.forEach((s) => {
            if (s.kind === 'ice') { px(s.x - 1, s.y - 3, 2, 6, '#dff6ff'); px(s.x - 2, s.y - 1, 4, 2, '#7fd4ff'); px(s.x, s.y + 4, 1, 3, '#5ab8ff'); }
            else if (s.kind === 'spore') { const b = Math.floor(s.age * 6) % 2; px(s.x - 1 - b, s.y - 1, 2 + b * 2, 2, '#7dff6a'); px(s.x - 1, s.y - 1 - b, 2, 2 + b * 2, '#7dff6a'); px(s.x, s.y, 1, 1, '#f2ffd0'); }
            else if (s.kind === 'ember') { px(s.x - 1, s.y - 1, 2, 3, '#ffb040'); px(s.x - s.vx * 0.03, s.y - s.vy * 0.03, 1, 2, '#ff5a20'); }
            else if (s.kind === 'mine') { px(s.x - 2, s.y - 2, 5, 5, '#05060a'); px(s.x - 1, s.y - 1, 3, 3, '#b8a070'); px(s.x, s.y, 1, 1, Math.floor(s.age * 5) % 2 ? '#ff3030' : '#601010'); }
            else if (s.kind === 'bolt') px(s.x - 1, s.y - 1, 2, 2, '#9fe8ff');
            else if (s.kind === 'blast') {
                const r = 3 + s.age * 40;
                for (let i = 0; i < 12; i++) px(s.x + Math.cos(i * 0.52) * r * (i % 2 ? 1 : 0.6), s.y + Math.sin(i * 0.52) * r * (i % 2 ? 1 : 0.6), 2, 2, i % 2 ? '#ffd24a' : '#ff6a20');
            }
        });
        // Frost on the hulls that are held.
        st.frozen.forEach((f) => {
            const e = f.e;
            for (let i = 0; i < 10; i++) px(e.x + ((i * 37) % 97) / 97 * e.width, e.y + ((i * 61) % 89) / 89 * e.height, 2, 2, i % 3 ? '#bfeaff' : '#ffffff');
        });
    }

    /** How far an ability has charged (0..1, 1 = goes off now). Passive parts are always on. `st` null = the stage. */
    function readiness(st, id) {
        const s = st || stage, def = DEF[base(id)];
        if (!def || !s || s.next[base(id)] == null) return 1;
        // Full a moment before it goes off, so "ready" can be seen.
        return Math.max(0, Math.min(1, (s.t - (s.next[base(id)] - def.every)) / (def.every - Math.min(HOLD, def.every * 0.3))));
    }

    // ---- stage -------------------------------------------------------------
    let stage = null, stageModel = null;
    function tickGame(ms) {
        if (typeof playerManager === 'undefined' || typeof enemyManager === 'undefined' || !playerManager.getCurrentShipModel) return;
        const model = playerManager.getCurrentShipModel();
        if (!model) return;
        const ids = (model.loadout && model.loadout.abilities) || [];
        if (model !== stageModel) { stageModel = model; stage = create(); }
        const main = enemyManager.getEnemy && !(enemyManager.isExploding && enemyManager.isExploding()) ? enemyManager.getEnemy() : null;
        const sides = (enemyManager.getSideEnemies && enemyManager.getSideEnemies()) || [];
        update(stage, ids, {
            ship: playerManager.getPosition(),
            targets: (main ? [main] : []).concat(sides).filter((e) => e && e.health !== 0 && e.y + e.height > 0),
            hit(e, dmg) {
                if (e === main) { enemyManager.takeDamage(dmg); return; }
                const j = sides.indexOf(e);
                if (j >= 0 && enemyManager.damageSideEnemy(e, dmg) && typeof collisionManager !== 'undefined') collisionManager.destroySideEnemy(sides, j);
            },
            freeze(e, time) { if (enemyManager.applyChainSlow) enemyManager.applyChainSlow(e, time); }
        }, Math.min(0.05, (Number(ms) || 16) / 1000));
    }
    function renderGame(ctx) { if (stage) draw(ctx, stage); }

    return { create, update, draw, readiness, tickGame, renderGame, ids: Object.keys(DEF) };
})();
