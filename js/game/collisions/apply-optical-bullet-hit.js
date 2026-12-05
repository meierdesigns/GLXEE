"use strict";

// CollisionManager methods, split from collisions.js.
extendClass(CollisionManager, {
    /**
     * Crystal optical hit: mirror / prism / kaleidoscope.
     * @returns {boolean} true if fully handled
     */
    applyOpticalBulletHit(bullet, obstacle, sourceSide, bulletIndex, obstacleIndex) {
        const mode = obstacle.opticalMode || 'none';
        if (mode === 'none') return false;
        const tip = this.shotImpactXY(bullet);
        const cx = tip.x;
        const cy = tip.y;
        const explosionId = obstacle.explosionId || 'crystal_shatter';

        if (mode === 'reflector') {
            return this.applyReflectorHit(bullet, obstacle, sourceSide, bulletIndex, obstacleIndex, cx, cy, explosionId);
        }

        if (mode === 'mirror') {
            return this.applySurfaceReflect(bullet, obstacle, sourceSide, bulletIndex, obstacleIndex, cx, cy, explosionId);
        }

        // Only energy shots refract. Solid projectiles (missiles, slugs, spikes, pellets) just chip the crystal.
        if (!this.isEnergyShot(bullet)) {
            if (sourceSide === 'player') bulletManager.removeBullet(bulletIndex);
            else bulletManager.removeEnemyBullet(bulletIndex);
            this.damageObstacleOptical(obstacle, obstacleIndex, cx, cy, explosionId, 'damage');
            return true;
        }

        // prism / kaleidoscope — split into angled child bullets
        const splitCount = mode === 'kaleidoscope'
            ? Math.max(3, obstacle.prismSplitCount || 3)
            : Math.max(2, Math.min(4, obstacle.prismSplitCount || 3));
        const angleSpread = ((obstacle.prismAngleDeg != null ? obstacle.prismAngleDeg : 25) * Math.PI) / 180;
        const baseDamage = (bullet.damage != null ? bullet.damage : 10) / splitCount;
        const baseSpeed = Math.abs(bullet.speed != null ? bullet.speed : 8);
        let baseAngle;
        if (bullet.angle !== undefined) {
            baseAngle = bullet.angle;
        } else {
            baseAngle = 0; // player: up via -cos; enemy list: down via +cos
        }

        // Remove original
        if (sourceSide === 'player') bulletManager.removeBullet(bulletIndex);
        else bulletManager.removeEnemyBullet(bulletIndex);

        // Crystals turn the shards against the shooter (player hit → enemy shards, and vice versa);
        // prism obstacles (prismKeepTeam) fan them out forward on the shooter's own side.
        const toEnemy = obstacle.prismKeepTeam ? sourceSide !== 'player' : sourceSide === 'player';
        for (let s = 0; s < splitCount; s++) {
            const t = splitCount === 1 ? 0 : (s / (splitCount - 1)) - 0.5;
            const ang = baseAngle + t * angleSpread * 2;
            const forward = toEnemy ? 1 : -1;
            const shardW = Math.max(1, Math.min(4, bullet.width || 3));
            const shardH = Math.max(3, Math.min(16, bullet.height || 8));
            const shard = {
                x: cx - shardW / 2,
                y: toEnemy ? cy + 2 : cy - shardH - 2,
                width: shardW,
                height: shardH,
                speed: baseSpeed,
                moveSpeed: baseSpeed,
                angle: ang,
                vx: Math.sin(ang) * baseSpeed,
                vy: forward * Math.cos(ang) * baseSpeed,
                isEnemyShot: !!toEnemy,
                damage: Math.max(1, Math.round(baseDamage)),
                color: bullet.color || (mode === 'kaleidoscope' ? 'var(--color-highlight)' : 'var(--color-accent)'),
                type: bullet.type || 'laser_beam',
                weaponId: bullet.weaponId,
                reflected: true,
                reflectiveShots: false,
                _reflectCount: 1,
                lightRadius: bullet.lightRadius || 50,
                lightIntensity: 1.2,
                lightColor: bullet.lightColor || 'var(--color-highlight)',
                _ignoreObstacle: obstacle,
                _isShot: true
            };
            if (typeof bulletManager !== 'undefined' && bulletManager.normalizeBulletMotion) {
                bulletManager.normalizeBulletMotion(shard, { speed: baseSpeed });
            }
            if (typeof bulletManager !== 'undefined' && bulletManager.pushBullet) {
                if (toEnemy) bulletManager.pushBullet(bulletManager.enemyBullets, shard);
                else bulletManager.pushBullet(bulletManager.bullets, shard);
            } else if (toEnemy) {
                bulletManager.getEnemyBullets().push(shard);
            } else {
                bulletManager.getBullets().push(shard);
            }
        }

        if (typeof soundManager !== 'undefined') soundManager.playReflect();
        if (mode === 'kaleidoscope') {
            this.createDetailedHitEffect(cx, cy, 'reflect', 'crystal_shatter');
        } else {
            this.createDetailedHitEffect(cx, cy, 'reflect');
        }
        this.damageObstacleOptical(obstacle, obstacleIndex, cx, cy, explosionId, 'damage');
        return true;
    },

    /**
     * Steerable reflector: the shot keeps its team but leaves along the mirror's
     * angle (v - 2(v·n)n). Every hit then turns the mirror a step — a shot on
     * the left half turns it one way, on the right half the other.
     */
    applyReflectorHit(bullet, obstacle, sourceSide, bulletIndex, obstacleIndex, cx, cy, explosionId) {
        const asEnemy = sourceSide !== 'player';
        const list = asEnemy ? bulletManager.getEnemyBullets() : bulletManager.getBullets();
        const spd = Math.max(1, Math.abs(Number(bullet.speed) || Number(bullet.moveSpeed) || (asEnemy ? 5 : 6)));
        let vx = Number(bullet.vx) || 0;
        let vy = Number(bullet.vy);
        if (!isFinite(vy) || (vx === 0 && vy === 0)) vy = asEnemy ? spd : -spd;
        // Bounce off the orientation currently visible on screen. The target
        // angle can be ahead while the reflector eases into its turn.
        const hitAngle = obstacle._visAngle != null ? obstacle._visAngle : obstacle.reflectAngle;
        const th = ((hitAngle || 0) * Math.PI) / 180;
        const nx = -Math.sin(th), ny = Math.cos(th);
        const dot = vx * nx + vy * ny;
        let rx = vx - 2 * dot * nx, ry = vy - 2 * dot * ny;
        const shape = obstacle.reflectShape || 'plate';
        const ocx = obstacle.x + obstacle.width / 2;
        const half = Math.max(4, obstacle.width / 2);
        const rot = (x, y, deg) => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return [x * c - y * s, x * s + y * c]; };
        const extra = []; // additional outgoing directions (gem fan)
        if (shape === 'corner') {
            // Retro-reflector: the shot comes straight back where it was fired from (small jitter).
            [rx, ry] = rot(-vx, -vy, (Math.random() - 0.5) * 12);
        } else if (shape === 'dome') {
            // Convex dome: scatters the bounce.
            [rx, ry] = rot(rx, ry, (Math.random() - 0.5) * 70);
        } else if (shape === 'dish') {
            // Focusing dish: the further off-centre the hit, the more the bounce bends back to the axis.
            const off = Math.max(-1, Math.min(1, (cx - ocx) / half));
            [rx, ry] = rot(rx, ry, -off * 40);
        } else if (shape === 'gem') {
            // Faceted gem: the mirror bounce plus a pair of side shots.
            extra.push(rot(rx, ry, 24), rot(rx, ry, -24));
        }
        const norm = (x, y) => { const l = Math.hypot(x, y) || 1; return [(x / l) * spd, (y / l) * spd]; };
        [rx, ry] = norm(rx, ry);
        const count = (Number(bullet._reflectCount) || 0) + 1;
        // Steer: only the flat plate turns by the hit side (wedge is fixed, spinners turn on their own).
        if (shape === 'plate' && !obstacle.reflectSpin) {
            const turn = cx < ocx ? -1 : 1;
            obstacle.reflectAngle = Math.max(-75, Math.min(75, (obstacle.reflectAngle || 0) + turn * 15));
        }
        obstacle._steerFlash = Date.now();
        const b = bulletManager.detachBullet ? bulletManager.detachBullet(list, bulletIndex) : null;
        if (b) {
            if (count > 6) {
                if (bulletManager.releaseBullet) bulletManager.releaseBullet(b);
            } else {
                const out = Object.assign({}, b);
                out.vx = rx;
                out.vy = ry;
                out.speed = spd;
                out.moveSpeed = spd;
                out.angle = undefined;
                out.reflected = true;
                out._reflectCount = count;
                out._ignoreObstacle = obstacle;
                out.x = cx - (out.width || 2) / 2 + (rx / spd) * 4;
                out.y = cy - (out.height || 6) / 2 + (ry / spd) * 4;
                const emit = (o2) => { if (bulletManager.pushBullet) bulletManager.pushBullet(list, o2); else list.push(o2); };
                extra.forEach((v) => {
                    const [ex, ey] = norm(v[0], v[1]);
                    emit(Object.assign({}, out, { vx: ex, vy: ey, x: cx - (out.width || 2) / 2 + (ex / spd) * 4, y: cy - (out.height || 6) / 2 + (ey / spd) * 4 }));
                });
                if (bulletManager.pushBullet) {
                    bulletManager.pushBullet(list, out);
                    if (bulletManager.releaseBullet) bulletManager.releaseBullet(b);
                } else {
                    list.push(out);
                }
            }
        }
        if (typeof soundManager !== 'undefined' && soundManager.playReflect) soundManager.playReflect();
        this.damageObstacleOptical(obstacle, obstacleIndex, cx, cy, explosionId, 'reflect');
        return true;
    },

    /**
     * Reflective plate / mirror surface: energy shots bounce off the face they actually hit
     * (mirror law on that face's normal, in the plate's rotated frame); solid shots are destroyed.
     */
    applySurfaceReflect(bullet, obstacle, sourceSide, bulletIndex, obstacleIndex, cx, cy, explosionId) {
        const asEnemy = sourceSide !== 'player';
        const list = asEnemy ? bulletManager.getEnemyBullets() : bulletManager.getBullets();
        if (!this.isEnergyShot(bullet)) {
            if (asEnemy) bulletManager.removeEnemyBullet(bulletIndex); else bulletManager.removeBullet(bulletIndex);
            this.damageObstacleOptical(obstacle, obstacleIndex, cx, cy, explosionId, 'damage');
            return true;
        }
        const spd = Math.max(1, Math.abs(Number(bullet.speed) || Number(bullet.moveSpeed) || (asEnemy ? 5 : 6)));
        let vx = Number(bullet.vx) || 0;
        let vy = Number(bullet.vy);
        if (!isFinite(vy) || (vx === 0 && vy === 0)) vy = asEnemy ? spd : -spd;
        // Which face was hit: hit point in the plate's local frame, nearest face by normalised distance.
        const ang = Number(obstacle.rotation) || 0;
        const c = Math.cos(ang), s = Math.sin(ang);
        const dx = cx - (obstacle.x + obstacle.width / 2), dy = cy - (obstacle.y + obstacle.height / 2);
        const u = dx * c + dy * s, v = -dx * s + dy * c;
        const hw = Math.max(1, obstacle.width / 2), hh = Math.max(1, obstacle.height / 2);
        let lx = 0, ly = 0;
        if (Math.abs(v) / hh >= Math.abs(u) / hw) ly = v >= 0 ? 1 : -1; else lx = u >= 0 ? 1 : -1;
        let nx = lx * c - ly * s, ny = lx * s + ly * c;
        if (nx * vx + ny * vy > 0) { nx = -nx; ny = -ny; } // normal faces the incoming shot
        const dot = vx * nx + vy * ny;
        let rx = vx - 2 * dot * nx, ry = vy - 2 * dot * ny;
        const len = Math.hypot(rx, ry) || 1;
        rx = (rx / len) * spd; ry = (ry / len) * spd;
        const count = (Number(bullet._reflectCount) || 0) + 1;
        const b = bulletManager.detachBullet ? bulletManager.detachBullet(list, bulletIndex) : null;
        if (b && count <= 6) {
            const out = Object.assign({}, b);
            out.vx = rx; out.vy = ry; out.speed = spd; out.moveSpeed = spd;
            out.angle = undefined; out.reflected = true; out._reflectCount = count;
            out._ignoreObstacle = obstacle;
            out.x = cx - (out.width || 2) / 2 + (rx / spd) * 4;
            out.y = cy - (out.height || 6) / 2 + (ry / spd) * 4;
            if (bulletManager.pushBullet) {
                bulletManager.pushBullet(list, out);
                if (bulletManager.releaseBullet) bulletManager.releaseBullet(b);
            } else list.push(out);
        } else if (b && bulletManager.releaseBullet) {
            bulletManager.releaseBullet(b);
        }
        if (typeof soundManager !== 'undefined' && soundManager.playReflect) soundManager.playReflect();
        this.damageObstacleOptical(obstacle, obstacleIndex, cx, cy, explosionId, 'reflect');
        return true;
    },

    /** Energy = lasers, plasma, ion, nova, waves, pierce beams. Solid = missiles, railgun slugs, spikes, spread/burst/rapid pellets. */
    isEnergyShot(bullet) {
        const kinetic = ['missile', 'missile_swarm', 'railgun', 'spike_burst', 'spread', 'spread_scatter', 'burst', 'rapid'];
        const id = String((bullet && (bullet.weaponId || bullet.type)) || '').toLowerCase().replace(/_shot$/, '');
        return kinetic.indexOf(id) === -1;
    },

    damageObstacleOptical(obstacle, obstacleIndex, x, y, explosionId, hitFx) {
        obstacle.health--;
        if (obstacle.health <= 0) {
            obstacleManager.removeObstacle(obstacleIndex);
            this.createDetailedHitEffect(x, y, 'destroy', explosionId || 'crystal_shatter', obstacle);
            if (typeof soundManager !== 'undefined') soundManager.playExplosion(0.8);
            if (typeof game !== 'undefined') game.score += 12;
        } else {
            this.createDetailedHitEffect(x, y, hitFx || 'damage');
        }
    },

    /**
     * Rockets (missile shots) explode on impact: splash damage + a visible blast around the hit.
     * Radius and damage grow with the weapon's BLAST upgrade (bullet.blastLevel, 0..5).
     */
    rocketBlast(bullet, x, y, skipEnemy) {
        if (!bullet || !(bullet.weaponId === 'missile' || bullet.type === 'missile_shot')) return;
        const lv = Math.max(0, Math.min(5, Number(bullet.blastLevel) || 0));
        const radius = 34 + lv * 12;
        const dmg = Math.max(1, Math.round((Number(bullet.damage) || 10) * (0.4 + lv * 0.12)));
        if (typeof explosionSystem !== 'undefined' && explosionSystem.play) {
            try {
                explosionSystem.play('small_pop', x, y, { width: radius * 1.6, height: radius * 1.6, silent: true, scale: 0.8 + lv * 0.18 });
            } catch (err) { /* optional fx */ }
        }
        if (typeof enemyManager !== 'undefined') {
            const near = (e) => {
                const cx = e.x + e.width / 2, cy = e.y + e.height / 2;
                return Math.hypot(cx - x, cy - y) <= radius + Math.max(e.width, e.height) / 2;
            };
            if (enemyManager.getSideEnemies && enemyManager.damageSideEnemy) {
                const sides = enemyManager.getSideEnemies();
                for (let j = sides.length - 1; j >= 0; j--) {
                    const e = sides[j];
                    if (!e || e === skipEnemy || e.entering || !near(e)) continue;
                    if (enemyManager.damageSideEnemy(e, dmg) && this.destroySideEnemy) this.destroySideEnemy(sides, j);
                }
            }
            const champ = enemyManager.getEnemy ? enemyManager.getEnemy() : null;
            if (champ && champ !== skipEnemy && !(enemyManager.isExploding && enemyManager.isExploding()) && near(champ)) {
                enemyManager.takeDamage(dmg);
            }
        }
        if (typeof obstacleManager !== 'undefined' && obstacleManager.splashObstacles) {
            obstacleManager.splashObstacles(x, y, radius, dmg);
        }
    },

    createExplosion(x, y, presetId, options) {
        const id = presetId || 'default';
        const opts = Object.assign({ silent: true }, options || {});
        // Hit pops stay compact; death bursts keep full preset size.
        if (id === 'small_pop' && opts.scale == null) opts.scale = 0.55;
        if (typeof explosionSystem !== 'undefined' && explosionSystem.play) {
            explosionSystem.play(id, x, y, opts);
            return;
        }
        if (typeof graphicsManager !== 'undefined' && graphicsManager.createHitEffect) {
            const n = Math.max(3, Math.round(6 * (opts.scale != null ? opts.scale : 1)));
            graphicsManager.createHitEffect(x, y, n, 'var(--color-explosion)');
            return;
        }
        if (game && game.renderManager && game.renderManager.ctx) {
            const ctx = game.renderManager.ctx;
            let color = '#ffffff';
            try {
                color = getComputedStyle(document.documentElement).getPropertyValue('--color-highlight').trim() || color;
            } catch (e) { /* ignore */ }
            ctx.fillStyle = color;
            ctx.fillRect(x - 2, y - 2, 8, 8);
        }
    },

    createDetailedHitEffect(x, y, effectType, presetId, source) {
        if (effectType === 'destroy' && typeof explosionSystem !== 'undefined') {
            const w = source && source.width != null ? Number(source.width) : 14;
            const h = source && source.height != null ? Number(source.height) : 14;
            const size = Math.max(w, h);
            // Spread with the rock; particle pixels stay fine on big ones.
            const spread = Math.min(1.85, 0.75 + size / 26);
            const pSizeMul = size >= 16 ? Math.max(0.5, 12 / size) : 0.85;
            explosionSystem.play(presetId || 'asteroid_burst', x, y, {
                silent: true,
                scale: spread,
                particleSizeScale: pSizeMul,
                width: w,
                height: h
            });
            return;
        }
        // Light hits: small particle flecks only — no stacked ring burst.
        if (typeof graphicsManager !== 'undefined') {
            switch (effectType) {
                case 'reflect':
                    graphicsManager.createHitEffect(x, y, 4, 'var(--color-highlight)');
                    break;
                case 'damage':
                    graphicsManager.createHitEffect(x, y, 5, 'var(--color-warning)');
                    break;
                case 'destroy':
                    graphicsManager.createHitEffect(x, y, 8, 'var(--color-explosion)');
                    break;
                case 'impact':
                    graphicsManager.createHitEffect(x, y, 3, 'var(--color-text)');
                    break;
                default:
                    graphicsManager.createHitEffect(x, y, 4);
            }
        }
        // Tiny ring only when an explicit preset is requested.
        if (presetId) {
            this.createExplosion(x, y, presetId, { scale: 0.45 });
        }
    },
});
