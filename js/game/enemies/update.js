"use strict";

// EnemyManager methods, split from enemies.js.
extendClass(EnemyManager, {
    update(deltaTime, gameState) {
        this.updateSchedule(deltaTime, gameState);
        if (this.updateDirector) this.updateDirector(deltaTime, gameState);
        this.updateSideEnemies(deltaTime, gameState);

        if (typeof objectiveManager !== 'undefined') {
            objectiveManager.update(deltaTime);
        }

        if (!this.enemy) return;
        // Mission start: still gliding in on the intro path (missionStartManager.updateEnemyEntry), no AI yet.
        if (this.enemy.introEntry) return;

        if (!this.exploding) {
            this.championCombatElapsedMs += deltaTime;
            this.evaluateCombatEvents(gameState);
            if (this.refreshPendingEnemyHitMasks) this.refreshPendingEnemyHitMasks();
        }

        // Apply slow motion cheat
        let effectiveDeltaTime = deltaTime;
        if (typeof game !== 'undefined' && game.cheatSystem && game.cheatSystem.cheats && game.cheatSystem.cheats.slowMotion) {
            effectiveDeltaTime = deltaTime * 0.3; // Slow down to 30% speed
        }

        if (this.enemy && this.enemy.hitFlashMs > 0) {
            this.enemy.hitFlashMs = Math.max(0, this.enemy.hitFlashMs - effectiveDeltaTime);
        }

        if (!this.exploding && this.shieldMax > 0 && this.shield < this.shieldMax && this.shieldRegen > 0
            && Date.now() - (this.shieldHitAt || 0) > 2500) {
            const hasRegen = !this.defenseMechanisms.length
                || this.defenseMechanisms.indexOf('shield_regen') !== -1
                || this.shieldRegen > 0;
            if (hasRegen) {
                this.shield = Math.min(this.shieldMax, this.shield + this.shieldRegen * (effectiveDeltaTime / 1000));
            }
        }

        // Update explosion if enemy is exploding
        if (this.exploding) {
            const explosionFinished = this.updateExplosion(effectiveDeltaTime);
            if (explosionFinished) {
                const entry = this.pendingChampionEntry || (this.enemy && {
                    id: this.enemy.entryId,
                    type: this.currentShipType,
                    champion: true
                });
                this.notifyKill({
                    type: (entry && entry.type) || this.currentShipType,
                    entryId: (entry && entry.id) || (this.enemy && this.enemy.entryId),
                    faction: (entry && entry.faction) || (this.enemy && this.enemy.faction),
                    enemyClass: (entry && entry.enemyClass) || (this.enemy && this.enemy.enemyClass),
                    cluster: (entry && entry.cluster) || (this.enemy && this.enemy.cluster),
                    champion: !!(entry && entry.champion != null ? entry.champion : (this.enemy && this.enemy.champion)),
                    isBoss: !!(this.enemy && this.enemy.isBoss),
                    pickupsSpawned: !!this.pickupsSpawnedAtDeath,
                    x: this.enemy ? this.enemy.x + this.enemy.width / 2 : undefined,
                    y: this.enemy ? this.enemy.y + this.enemy.height / 2 : undefined
                });
                this.pickupsSpawnedAtDeath = false;
                this.enemy = null;
                this.pendingChampionEntry = null;
                this.activeCombatEvents = [];
                this.pendingCombatAnnounces = {};
                this.sideDebuffs = { jammer: false, tether: false };
            }
            return; // Don't update enemy movement during explosion
        }

        // Update enemy position (move left/right and up/down)
        // Calculate frame-rate independent speed multiplier
        let speedMultiplier = effectiveDeltaTime / 16.67; // 16.67ms = 60 FPS baseline
        let bobY = 0;
        if (typeof beatSyncManager !== 'undefined' && beatSyncManager.drivesGameplay()) {
            speedMultiplier *= beatSyncManager.getEnemySpeedMul();
            bobY = beatSyncManager.getEnemyBobOffset() * 0.15;
        }
        if (this.getChainSlowMul) speedMultiplier *= this.getChainSlowMul(this.enemy);
        this.seekCover(effectiveDeltaTime);
        let edx = this.enemy.speed * speedMultiplier;
        let edy = this.enemy.verticalSpeed * speedMultiplier + bobY;

        // Faction/class flight signatures (speed already baked at spawn; weave/dive style here)
        const enemyFlightProfile = this.enemy.flightProfile;
        if (enemyFlightProfile) {
            const style = enemyFlightProfile.driftStyle || 'steady';
            const amp = Number(enemyFlightProfile.wobbleAmp) || 0;
            const freq = Number(enemyFlightProfile.wobbleFreq) || 0.6;
            this.enemy.wobblePhase = (this.enemy.wobblePhase || 0) + freq * (effectiveDeltaTime / 1000)
                * (style === 'skitter' ? 1.6 : style === 'weave' ? 1.25 : 1);
            let wobbleBoost = 1;
            if (typeof beatSyncManager !== 'undefined' && beatSyncManager.drivesGameplay()) {
                wobbleBoost = beatSyncManager.getWobbleAmpMul();
            }
            if (amp > 0) {
                let lat = Math.sin(this.enemy.wobblePhase) * amp * wobbleBoost;
                if (style === 'weave') lat += Math.sin(this.enemy.wobblePhase * 2.1) * amp * 0.45 * wobbleBoost;
                else if (style === 'skitter') lat += Math.sin(this.enemy.wobblePhase * 3.2) * amp * 0.35 * wobbleBoost;
                else if (style === 'lockstep') lat *= 0.15;
                else if (style === 'charge') lat *= 0.3;
                edx += lat * speedMultiplier;
            }
            if (style === 'charge') edy *= 1.2;
            else if (style === 'lockstep') edy *= 0.85;
            else if (style === 'weave') edy += Math.sin(this.enemy.wobblePhase * 0.7) * amp * 0.35 * speedMultiplier;
        }
        // Bosses move only along their own loop (boss.js).
        if (this.enemy.isBoss) { edx = 0; edy = 0; }
        const cv = (typeof window !== 'undefined') ? window.combatVoxels : null;
        if (cv && cv.active && cv.active() && cv.stepMove) {
            cv.stepMove(this.enemy, edx, edy);
        } else {
            this.enemy.x += edx;
            this.enemy.y += edy;
        }

        // Get current canvas dimensions with multiple fallbacks
        const canvasWidth = game?.internalWidth || game?.baseWidth || game?.width || 200;
        const canvasHeight = game?.internalHeight || game?.baseHeight || game?.height || 300;

        // Bounce off walls horizontally with safety margins
        if (this.enemy.x <= 0) {
            this.enemy.x = 0;
            this.enemy.speed = Math.abs(this.enemy.speed); // Force positive speed
        } else if (this.enemy.x >= canvasWidth - this.enemy.width) {
            this.enemy.x = canvasWidth - this.enemy.width;
            this.enemy.speed = -Math.abs(this.enemy.speed); // Force negative speed
        }

        // Bounce off vertical boundaries (1/3 of screen) with safety margins
        if (this.enemy.y <= this.enemy.minY) {
            this.enemy.y = this.enemy.minY;
            this.enemy.verticalSpeed = Math.abs(this.enemy.verticalSpeed); // Force positive speed
        } else if (this.enemy.y >= this.enemy.maxY) {
            this.enemy.y = this.enemy.maxY;
            this.enemy.verticalSpeed = -Math.abs(this.enemy.verticalSpeed); // Force negative speed
        }

        // Enemy evasion behavior
        if (!this.enemy.isBoss) this.updateEvasion(deltaTime, game);
        if (this.enemy.isBoss && this.updateBoss) this.updateBoss(effectiveDeltaTime, gameState);

        // Enemy shooting - use model-specific shooting interval (only if not exploding)
        if (!this.exploding) {
            let shootChance = 0.002; // Reduced default 0.2% chance per frame
            if (this.currentEnemyModel && this.currentEnemyModel.shootInterval) {
                // Convert shootInterval (ms) to chance per frame (60 FPS) with reduced rate
                shootChance = (60 / this.currentEnemyModel.shootInterval) * 0.4; // 40% of original rate
            }
            // Faction/class fireRateMul: scouts chatter, heavies boom slower.
            if (this.enemy && this.enemy.flightProfile && this.enemy.flightProfile.fireRateMul) {
                shootChance *= Math.max(0.45, Number(this.enemy.flightProfile.fireRateMul) || 1);
            }
            if (typeof beatSyncManager !== 'undefined' && beatSyncManager.drivesGameplay()) {
                if (beatSyncManager.justDownbeat) shootChance = Math.max(shootChance, 0.65);
                else if (beatSyncManager.justBeat && beatSyncManager.barBeat === 2) {
                    shootChance = Math.max(shootChance, 0.35);
                } else {
                    shootChance *= 0.25;
                }
            }

            // Bosses fire only their own patterns (boss.js).
            if (!this.enemy.isBoss && Math.random() < shootChance) {
                bulletManager.enemyShoot(this.enemy);
            }
        }

        const finalCanvasWidth = game?.internalWidth || game?.baseWidth || game?.width || 200;
        this.avoidTerrainWalls(finalCanvasWidth);

        // Final safety check - force enemy back into bounds if it somehow escaped
        if (this.enemy.x < 0) {
            console.warn('Enemy escaped left boundary, forcing back');
            this.enemy.x = 0;
            this.enemy.speed = Math.abs(this.enemy.speed);
        }
        if (this.enemy.x > finalCanvasWidth - this.enemy.width) {
            console.warn('Enemy escaped right boundary, forcing back');
            this.enemy.x = finalCanvasWidth - this.enemy.width;
            this.enemy.speed = -Math.abs(this.enemy.speed);
        }
        if (this.enemy.y < this.enemy.minY) {
            console.warn('Enemy escaped top boundary, forcing back');
            this.enemy.y = this.enemy.minY;
            this.enemy.verticalSpeed = Math.abs(this.enemy.verticalSpeed);
        }
        if (this.enemy.y > this.enemy.maxY) {
            console.warn('Enemy escaped bottom boundary, forcing back');
            this.enemy.y = this.enemy.maxY;
            this.enemy.verticalSpeed = -Math.abs(this.enemy.verticalSpeed);
        }
    },

    /**
     * Take cover: stand where an obstacle blocks the line to the player (the "shadow" of the obstacle seen from
     * the player). Re-evaluated ~5x per second; steers by flipping/scaling the horizontal speed, so the normal
     * bounce and terrain-avoidance code keeps working. No obstacle below the enemy → unchanged roaming.
     */
    seekCover(deltaTime) {
        const e = this.enemy;
        if (!e || e.isBoss || e.exploding || typeof obstacleManager === 'undefined' || !obstacleManager.obstacles) return;
        const pm = typeof playerManager !== 'undefined' ? playerManager : null;
        const p = pm && pm.player;
        if (!p) return;
        const W = game?.internalWidth || game?.baseWidth || game?.width || 200;
        e.coverT = (e.coverT || 0) - deltaTime;
        if (e.coverT <= 0) {
            e.coverT = 200;
            const px = p.x + p.width / 2, py = p.y + p.height / 2;
            const ex = e.x + e.width / 2, ey = e.y + e.height / 2;
            let best = null, bestD = Infinity;
            obstacleManager.obstacles.forEach((o) => {
                if (!o || o.isFog || o.width < 8 || o.entering || o.wallDepth === 'under') return;
                const oy = o.y + o.height / 2;
                if (oy < ey + e.height || oy > py - p.height) return;     // must stand between enemy and player
                const ox = o.x + o.width / 2;
                if (ox < -4 || ox > W + 4) return;
                const t = (py - ey) / Math.max(1, py - oy);
                // Centre of the obstacle's shadow at the enemy's height.
                const xc = px + (ox - px) * t;
                if (xc < e.width / 2 || xc > W - e.width / 2) return;
                const d = Math.abs(xc - ex);
                if (d < bestD && d < W * 0.7) { bestD = d; best = xc; }
            });
            e.coverX = best;
        }
        if (e.coverX == null) {
            // No cover left: back to the normal cruise speed (the original magnitude was kept).
            if (e.coverBase) { e.speed = (e.speed < 0 ? -1 : 1) * e.coverBase; e.coverBase = null; }
            return;
        }
        if (!e.coverBase) e.coverBase = Math.abs(e.speed) || 0.5;
        const dx = e.coverX - (e.x + e.width / 2);
        // Slow down on arrival so it settles in the shadow instead of overshooting.
        const k = Math.max(0.15, Math.min(1, Math.abs(dx) / 24));
        e.speed = (dx >= 0 ? 1 : -1) * e.coverBase * k;
    },

    /**
     * Scrolling stages: steer away from the canyon walls before touching
     * them (looking a bit ahead, since the walls scroll down), and never
     * overlap them — the enemy turns around like at the screen edge.
     * @param {number} W canvas width
     * @param {object} [entity] defaults to the main champion enemy
     */
    avoidTerrainWalls(W, entity) {
        if (typeof obstacleManager === 'undefined' || !obstacleManager.terrainWallsOver) return;
        const e = entity || this.enemy;
        if (!e) return;
        const walls = obstacleManager.terrainWallsOver(e.y - 12, e.y + e.height + 4, W);
        if (!walls) return;
        const margin = 4;
        const steer = 14; // start turning this far from a wall
        const left = walls.left + margin;
        const right = walls.right - margin;
        const gap = right - left;
        if (gap < e.width) {
            // Pinch (old sill/gate): slide vertically inside the flight band
            // toward a wider row instead of locking the ship in place.
            e.x = (walls.left + walls.right - e.width) / 2;
            const minY = e.minY != null ? e.minY : 2;
            const maxY = e.maxY != null ? e.maxY : e.y;
            let bestY = e.y;
            let bestGap = gap;
            const step = Math.max(6, Math.round(e.height * 0.35));
            for (let y = minY; y <= maxY; y += step) {
                const w = obstacleManager.terrainWallsOver(y - 8, y + e.height + 4, W);
                if (!w) continue;
                const g = (w.right - margin) - (w.left + margin);
                if (g > bestGap) {
                    bestGap = g;
                    bestY = y;
                }
            }
            if (bestY !== e.y) {
                e.y += Math.max(-1.4, Math.min(1.4, bestY - e.y));
                if (e.verticalSpeed != null) {
                    e.verticalSpeed = bestY > e.y ? Math.abs(e.verticalSpeed || 0.4) : -Math.abs(e.verticalSpeed || 0.4);
                }
            }
            return;
        }
        if (e.x < left + steer) {
            e.x += Math.min(1.2, (left + steer - e.x) * 0.15);
            if (e.speed < 0) e.speed = Math.abs(e.speed);
        } else if (e.x + e.width > right - steer) {
            e.x -= Math.min(1.2, (e.x + e.width - (right - steer)) * 0.15);
            if (e.speed > 0) e.speed = -Math.abs(e.speed);
        }
        if (e.x < left) e.x = left;
        if (e.x + e.width > right) e.x = right - e.width;
    },
});
