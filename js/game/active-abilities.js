"use strict";

// Activatable ship abilities (ability parts of type 'active'): keys Q/E/F, cooldown per ability.
// The effects hook into the existing managers; definitions live in ability-config.
const activeAbilities = {
    /** ms: how long the effect lasts, cd: cooldown from activation. */
    DEFS: {
        time_freeze: { ms: 2500, cd: 18000, color: '#7ec8ff' },
        phase_shift: { ms: 1500, cd: 12000, color: '#c08cff' },
        blink: { ms: 250, cd: 6000, color: '#4fd8e8' },
        decoy: { ms: 4000, cd: 16000, color: '#6dff8a' },
        mirror_burst: { ms: 1200, cd: 14000, color: '#ffd24a' },
        emp_pulse: { ms: 1500, cd: 20000, color: '#ff6ad0' },
        boss_ai: { ms: 5000, cd: 25000, color: '#ff8a4a' }
    },
    until: {},
    ready: {},
    clock: 0,

    isOn(id) { return (this.until[id] || 0) > this.clock; },

    reset() {
        this.until = {};
        this.ready = {};
        this.clock = 0;
    },

    /** Equipped active abilities with their key: the player's binding, else the first free of R F Q E. */
    equipped() {
        if (typeof shipLoadoutManager === 'undefined' || typeof profileManager === 'undefined') return [];
        const shipId = profileManager.getActiveShipId && profileManager.getActiveShipId();
        if (!shipId) return [];
        const L = shipLoadoutManager.getLoadout(shipId);
        const ids = (L.abilities || []).filter((id) => this.DEFS[id]);
        const bound = ids.map((id) => shipLoadoutManager.getAbilityKey(L, id));
        const free = ['f', 'q', 'e'].filter((k) => bound.indexOf(k) === -1);
        return ids.map((id, i) => ({ id: id, key: bound[i] || free.shift() }));
    },

    inCombat() {
        return typeof game !== 'undefined' && game.gameState && game.gameState.isPlaying
            && !game.gameState.isPaused && !game.gameState.isGameOver;
    },

    activate(id) {
        const def = this.DEFS[id];
        if (!def || (this.ready[id] || 0) > this.clock) return false;
        if (typeof playerManager === 'undefined' || !playerManager.isSystemsOnline()) return false;
        this.until[id] = this.clock + def.ms;
        this.ready[id] = this.clock + def.cd;
        const p = playerManager.getPosition();
        if (id === 'phase_shift') playerManager.invuln = Math.max(playerManager.invuln || 0, def.ms);
        if (id === 'blink') this.blink(p);
        if (id === 'emp_pulse') {
            for (let i = bulletManager.enemyBullets.length - 1; i >= 0; i--) bulletManager.removeEnemyBullet(i);
        }
        if (typeof graphicsManager !== 'undefined' && graphicsManager.createHitEffect) {
            graphicsManager.createHitEffect(p.x + p.width / 2, p.y + p.height / 2, 14, def.color);
        }
        if (typeof soundManager !== 'undefined' && soundManager.playPowerUp) soundManager.playPowerUp();
        return true;
    },

    /** Jump in the held arrow direction; without one, to the side with more room. */
    blink(p) {
        const keys = (typeof inputHandler !== 'undefined' && inputHandler.keys) || {};
        const w = game.internalWidth || game.baseWidth || 200;
        let dx = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
        const dy = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0);
        if (!dx && !dy) dx = p.x + p.width / 2 < w / 2 ? 1 : -1;
        p.x = Math.max(0, Math.min(w - p.width, p.x + dx * 70));
        p.y = Math.max(p.minY || 0, Math.min(p.maxY || p.y, p.y + dy * 70));
        playerManager.invuln = Math.max(playerManager.invuln || 0, 250);
    },

    /** Decoy ghosts left and right of the ship; they soak up shots. */
    decoys() {
        const p = playerManager.getPosition();
        return [-1.6, 1.6].map((s) => ({ x: p.x + s * p.width, y: p.y, width: p.width, height: p.height }));
    },

    /** Shield-type effects on incoming shots, once per frame. */
    handleShots() {
        const decoy = this.isOn('decoy');
        const mirror = this.isOn('mirror_burst');
        if (!decoy && !mirror) return;
        const p = playerManager.getPosition();
        const hits = (b, r, pad) => b.x + (b.width || 2) > r.x - pad && b.x < r.x + r.width + pad
            && b.y + (b.height || 8) > r.y - pad && b.y < r.y + r.height + pad;
        const ghosts = decoy ? this.decoys() : [];
        const shots = bulletManager.enemyBullets;
        for (let i = shots.length - 1; i >= 0; i--) {
            const b = shots[i];
            if (mirror && hits(b, p, 10) && typeof collisionManager !== 'undefined') collisionManager.bounceShot(b, i, true);
            else if (ghosts.some((g) => hits(b, g, 0))) bulletManager.removeEnemyBullet(i);
        }
    },

    /** Autopilot: step out of the nearest incoming shot, else line up under the target. */
    steer(keys) {
        const p = playerManager.getPosition();
        const cx = p.x + p.width / 2;
        const out = Object.assign({}, keys, { ArrowLeft: false, ArrowRight: false, ArrowUp: false, ArrowDown: false });
        const threat = bulletManager.enemyBullets
            .filter((b) => b.y < p.y + p.height && p.y - b.y < 90 && Math.abs(b.x - cx) < p.width)
            .sort((a, b) => b.y - a.y)[0];
        let dir = 0;
        if (threat) {
            const w = game.internalWidth || game.baseWidth || 200;
            dir = threat.x > cx ? -1 : 1;
            if (cx < p.width) dir = 1;
            if (cx > w - p.width) dir = -1;
        } else {
            const e = (enemyManager.getEnemy && enemyManager.getEnemy())
                || (enemyManager.getSideEnemies && enemyManager.getSideEnemies()[0]);
            if (e) {
                const diff = e.x + (e.width || 0) / 2 - cx;
                if (Math.abs(diff) > 4) dir = diff > 0 ? 1 : -1;
            }
        }
        out.ArrowLeft = dir < 0;
        out.ArrowRight = dir > 0;
        return out;
    },

    /** Small cooldown strip over the playfield. */
    updateHud() {
        let el = document.getElementById('vf-ability-hud');
        const list = this.inCombat() ? this.equipped() : [];
        if (!list.length) {
            if (el) el.remove();
            return;
        }
        if (!el) {
            el = document.createElement('div');
            el.id = 'vf-ability-hud';
            document.body.appendChild(el);
        }
        const html = list.map(({ id, key }) => {
            const def = this.DEFS[id];
            const a = abilityConfigManager.getAbility(id);
            const wait = Math.max(0, Math.ceil(((this.ready[id] || 0) - this.clock) / 1000));
            const icon = typeof iconRenderer !== 'undefined' ? iconRenderer.imgHtml('ability_' + id, 24, 'hs-pixel', def.color, false) : '';
            return `<span class="vf-ability-chip${this.isOn(id) ? ' is-on' : ''}${wait ? ' is-wait' : ''}" style="--ab-c:${def.color}">` +
                `${icon}<b>${String(key || '').toUpperCase()}</b><span>${a ? a.name.toUpperCase() : id}</span><i>${wait ? wait + 's' : 'READY'}</i></span>`;
        }).join('');
        if (el._html !== html) el.innerHTML = el._html = html;
    },

    install() {
        const self = this;
        // Capture phase: a key bound to an equipped ability does not also trigger perks / weapon cycling.
        document.addEventListener('keydown', (e) => {
            if (!self.inCombat() || e.ctrlKey || e.metaKey || e.altKey) return;
            const hit = self.equipped().find((a) => a.key === String(e.key).toLowerCase());
            if (!hit) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            if (!e.repeat) self.activate(hit.id);
        }, true);

        const wrap = (obj, name, make) => { obj[name] = make(obj[name].bind(obj)); };
        wrap(playerManager, 'update', (base) => (keys, dt) => {
            self.clock += dt || 16.67;
            base(self.isOn('boss_ai') ? self.steer(keys) : keys, dt);
            self.updateHud();
        });
        wrap(playerManager, 'reset', (base) => (...args) => {
            self.reset();
            return base(...args);
        });
        wrap(bulletManager, 'update', (base) => (dt, keys) => {
            const fire = keys && self.isOn('boss_ai') ? Object.assign({}, keys, { ' ': true, Space: true }) : keys;
            const frozen = self.isOn('time_freeze') || self.isOn('emp_pulse');
            const before = frozen ? bulletManager.enemyBullets.map((b) => [b, b.x, b.y]) : null;
            base(dt, fire);
            // Frozen enemy shots keep only a fifth of this frame's movement.
            if (before) before.forEach(([b, x, y]) => { b.x = x + (b.x - x) * 0.2; b.y = y + (b.y - y) * 0.2; });
            self.handleShots();
        });
        // Effects on the ship: see-through while phased, decoy ghosts, a ring per running effect.
        if (typeof graphicsManager !== 'undefined' && graphicsManager.renderPlayerShip) {
            wrap(graphicsManager, 'renderPlayerShip', (base) => (ctx, player, scale) => {
                if (player !== playerManager.getPosition()) return base(ctx, player, scale);
                const ghost = (g, alpha) => {
                    ctx.save();
                    ctx.globalAlpha *= alpha;
                    base(ctx, g, scale);
                    ctx.restore();
                };
                if (self.isOn('decoy')) self.decoys().forEach((g) => ghost(Object.assign({}, player, g), 0.45));
                if (self.isOn('phase_shift')) ghost(player, 0.35);
                else base(ctx, player, scale);
                Object.keys(self.DEFS).filter((id) => id !== 'blink' && id !== 'decoy' && self.isOn(id)).forEach((id, i) => {
                    const r = Math.max(player.width, player.height) * 0.75 + i * 3;
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(player.x + player.width / 2, player.y + player.height / 2, r, 0, Math.PI * 2);
                    ctx.lineWidth = 3;
                    ctx.strokeStyle = '#05060a';
                    ctx.stroke();
                    ctx.lineWidth = 1;
                    ctx.strokeStyle = self.DEFS[id].color;
                    ctx.stroke();
                    ctx.restore();
                });
                return undefined;
            });
        }
        let frame = 0;
        wrap(enemyManager, 'update', (base) => (dt, state) => {
            if (self.isOn('emp_pulse')) return;
            if (self.isOn('time_freeze') && (frame++ % 5)) return;
            base(dt, state);
        });
    }
};
if (typeof window !== 'undefined') window.activeAbilities = activeAbilities;
activeAbilities.install();
