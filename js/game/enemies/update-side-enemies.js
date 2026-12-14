"use strict";

// EnemyManager methods, split from enemies.js.
extendClass(EnemyManager, {
    updateSideEnemies(deltaTime, gameState) {
        if (!gameState) return;
        const canSpawnSides = !this.sideFleeing && !this.spawnFrozen
            && !(typeof objectiveManager !== 'undefined' && objectiveManager.isLevelEnding())
            && !!(this.enemy && !this.exploding);
        if (canSpawnSides && !this.schedule.length && this.sideEnemyPool.length) {
            this.sideEnemySpawnTimer += deltaTime;
            if (this.sideEnemySpawnTimer >= this.sideEnemySpawnInterval) {
                this.sideEnemySpawnTimer = 0;
                // stageScale raises ambient pressure on later stages (balance-config).
                let ambientChance = 0.25;
                try {
                    const host = (typeof game !== 'undefined' && game) ? game : null;
                    const lm = host && (host.coreLevelManager || host.levelManager);
                    const level = lm && lm.getCurrentLevel ? lm.getCurrentLevel() : null;
                    const ss = level && Number(level.stageScale);
                    if (ss > 0) ambientChance = Math.min(0.45, 0.18 + ss * 0.12);
                } catch (e) { /* ignore */ }
                if (this.sideEnemies.length < this.sideEnemyCap && Math.random() < ambientChance) {
                    this.spawnSideEnemy(gameState);
                }
            }
        }
        const canvasWidth = gameState.width || 200;
        const canvasHeight = gameState.height || 300;
        let baseSpeedMul = (deltaTime || 16.67) / 16.67;
        if (typeof beatSyncManager !== 'undefined' && beatSyncManager.drivesGameplay()) {
            baseSpeedMul *= beatSyncManager.getEnemySpeedMul();
        }
        const chainMulOf = (target) => (this.getChainSlowMul ? this.getChainSlowMul(target) : 1);
        const bobY = (typeof beatSyncManager !== 'undefined' && beatSyncManager.drivesGameplay())
            ? beatSyncManager.getEnemyBobOffset()
            : 0;
        const mainAlive = this.enemy && !this.exploding;
        // Keep calling while the field is clearing so late / stuck sides also flee.
        // Transit stages have no champion: the side craft are the whole stage.
        const transit = !!(this.levelMods && this.levelMods.transit);
        const transitDone = transit && typeof objectiveManager !== 'undefined' && objectiveManager.completed;
        // Fire the flee a few seconds before the exit gate scrolls in, so side craft
        // are visibly peeling off and gone by the time the player reaches it, instead
        // of vanishing the instant the run completes.
        const om = typeof objectiveManager !== 'undefined' ? objectiveManager : null;
        const nearingGoal = transit && om && om.objective && !om.goal
            && om.elapsedMs >= (Number(om.objective.seconds) || 0) * 1000 - 3500;
        if (this.sideEnemies.length && (transit ? (transitDone || nearingGoal) : !mainAlive)) {
            this.beginSideEnemyFlee(gameState);
        }
        const pendingCluster = this.pendingChampionEntry
            ? (this.pendingChampionEntry.cluster || 'alpha')
            : null;
        let hasJammer = false;
        let hasTether = false;
        // Transit gate in view: no ship slips away behind the bulkhead. Flybys, chains and fleeing craft
        // turn around and stay in the fight below the gate until the player is through.
        const gateFloor = !transitDone && typeof objectiveManager !== 'undefined' && objectiveManager.getGateFloor
            ? objectiveManager.getGateFloor() : null;

        for (let i = this.sideEnemies.length - 1; i >= 0; i--) {
            const e = this.sideEnemies[i];
            const speedMul = baseSpeedMul * chainMulOf(e);
            if (e && e.hitFlashMs > 0) {
                e.hitFlashMs = Math.max(0, e.hitFlashMs - deltaTime);
            }
            // Mission start: still gliding in on the intro path, so neither moved nor culled off screen.
            if (e.introEntry) continue;
            const eCluster = e.cluster || 'alpha';
            const teamWithMain = mainAlive && eCluster === (this.enemy.cluster || 'alpha');
            const teamPending = !!pendingCluster && eCluster === pendingCluster;
            const role = e.role || 'assault';
            e.repairBeamActive = false;

            if (e.isEscort && e.formationReleaseAt && Date.now() >= e.formationReleaseAt
                && Math.random() < 0.08) {
                e.isEscort = false;
                e.escortSlot = -1;
                e.speed = (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 0.5);
                e.verticalSpeed = (Math.random() - 0.5) * 0.7;
                e.lifetimeMs = 12000 + Math.random() * 7000;
            }

            if (gateFloor != null && !this.sideFleeing) {
                const waiting = (e.chain && !e.chain.entered) || (e.pass && !e.pass.entered);
                if (waiting) { this.sideEnemies.splice(i, 1); continue; }
                if (e.chain || e.pass || e.fleeing || e.lifetimeMs != null) {
                    e.chain = null;
                    e.pass = null;
                    e.fleeing = false;
                    e.entering = false;
                    e.lifetimeMs = null;
                    e.arrived = true;
                    e.speed = (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.5);
                    e.verticalSpeed = 0.3 + Math.random() * 0.3;
                }
            }

            const pad = 4;
            const w = e.width || 8;
            const h = e.height || 8;
            // Corridor bounds from terrain walls (fallback: canvas edges).
            let laneLeft = pad;
            let laneRight = canvasWidth - pad;
            if (!e.fleeing && typeof obstacleManager !== 'undefined'
                && obstacleManager.terrainWallsOver) {
                const walls = obstacleManager.terrainWallsOver(
                    e.y - 8, e.y + h + 4, canvasWidth
                );
                if (walls) {
                    laneLeft = walls.left + pad;
                    laneRight = walls.right - pad;
                    if (laneRight - laneLeft < w) {
                        const mid = (walls.left + walls.right) * 0.5;
                        laneLeft = mid - w * 0.5;
                        laneRight = mid + w * 0.5;
                    }
                }
            }
            const clampX = (x) => Math.max(laneLeft, Math.min(laneRight - w, x));
            const clampY = (y) => Math.max(pad, Math.min(canvasHeight - h - pad, y));
            // Binary presence: inside = active, outside = fled / irrelevant.
            const fullyInside = e.x >= 0 && e.x + w <= canvasWidth
                && e.y >= 0 && e.y + h <= canvasHeight;

            if (e.lifetimeMs != null && e.lifetimeMs <= 0 && !e.fleeing && !e.entering && !this.isHeroCraft(e)) {
                // Lifetime flyby done → flee out (then cull as outside).
                e.fleeing = true;
                e.isEscort = false;
                e.entering = false;
                const awayX = (e.x + w * 0.5) < canvasWidth * 0.5 ? -1 : 1;
                e.speed = awayX * (1.55 + Math.random() * 0.85);
                e.verticalSpeed = -(1.55 + Math.random() * 0.75);
            }

            if (e.entering && !e.fleeing) {
                if (e.isEscort && (teamWithMain || teamPending) && mainAlive) {
                    e.entryTargetX = clampX(this.enemy.x + this.enemy.width * 0.5
                        + (e.formOffsetX || 0) - e.width * 0.5);
                    e.entryTargetY = clampY(this.enemy.y + this.enemy.height * 0.5
                        + (e.formOffsetY || 0) - e.height * 0.5);
                } else if (e.entryOffset != null && e.entryFromSide != null) {
                    // Re-anchor to the current wall: the level keeps scrolling
                    // while the ship glides in, so the gap it launched from has
                    // since moved — chase the live lane edge, not a stale spot.
                    e.entryTargetX = e.entryFromSide === 0
                        ? laneLeft + e.entryOffset
                        : laneRight - w - e.entryOffset;
                }
                // Rim transit through an empty edge opening — not combat-ready yet.
                const tx = e.entryTargetX != null ? e.entryTargetX : clampX(e.x);
                const ty = e.entryTargetY != null ? e.entryTargetY : e.y;
                const dir = e.entryFromSide === 1 ? -1 : 1;
                // Out of a wall hole: never slower than a brisk dart.
                let spd = Math.max(e.entryFromSide != null ? 2.2 : 0.75, Math.abs(e.speed) || 1);
                if (e.launchV > spd) {
                    spd = e.launchV;
                    e.launchV *= Math.pow(0.93, speedMul);
                }
                e.x += dir * spd * speedMul;
                // Nudge toward the gap row / formation Y while sliding in.
                e.y += ((e.entryTargetY != null ? e.entryTargetY : ty) - e.y)
                    * Math.min(1, 0.12 * speedMul);
                const reachedX = e.entryFromSide === 1 ? e.x <= tx : e.x >= tx;
                if (reachedX) {
                    e.x = clampX(tx);
                    e.y = clampY(e.entryTargetY != null ? e.entryTargetY : ty);
                    e.entering = false;
                    e.arrived = true;
                    e.entryFromSide = null;
                    e.launchV = 0;
                    // Short terrain-scrape grace right after entry: the scroll
                    // may have shifted the gap out from under it while it slid
                    // in, so the wall it now reads against shouldn't bite at once.
                    e._terrainHitAt = Date.now();
                    e.wallImmuneUntil = Date.now() + 1500;          // time to clear the hole and nearby rock
                    if (e.isEscort && (teamWithMain || teamPending)) {
                        e.speed = 0;
                        e.verticalSpeed = 0;
                    } else {
                        e.speed = e.cruiseSpeed != null
                            ? e.cruiseSpeed
                            : (-0.35 - Math.random() * 0.25);
                        e.verticalSpeed = e.cruiseVerticalSpeed != null
                            ? e.cruiseVerticalSpeed
                            : (Math.random() - 0.5) * 0.25;
                    }
                }
            } else if (e.fleeing) {
                // Exit flight — no combat; remove as soon as fully outside.
                const fx = e.speed || ((e.x + w * 0.5) < canvasWidth * 0.5 ? -1.6 : 1.6);
                const fy = (e.verticalSpeed != null && e.verticalSpeed < -0.2)
                    ? e.verticalSpeed
                    : -1.6;
                e.speed = fx;
                e.verticalSpeed = fy;
                e.x += fx * speedMul;
                e.y += fy * speedMul;
            } else if (e.chain) {
                // Chain member: position comes from the shared path (see spawnChainWave).
                e.chain.t += deltaTime * (speedMul / Math.max(0.001, (deltaTime || 16.67) / 16.67));
                if (!this.placeOnChain(e, canvasWidth, canvasHeight)) e.chain.done = true;
                if (!e.chain.entered && e.x + w > 0 && e.x < canvasWidth && e.y + h > 0) e.chain.entered = true;
                e.arrived = true;
            } else if (e.pass) {
                // Fly-through row: keep heading, no hovering, no bounce.
                e.x += e.speed * speedMul;
                e.y += e.verticalSpeed * speedMul;
                if (e.pass.sway) {
                    e.pass.phase += 0.04 * speedMul;
                    e.x += Math.sin(e.pass.phase) * e.pass.sway * speedMul;
                }
                if (!e.pass.entered && e.x + w > 0 && e.x < canvasWidth && e.y + h > 0) {
                    e.pass.entered = true;
                }
                e.arrived = true;
            } else if (e.isEscort && mainAlive && (teamWithMain || teamPending)) {
                const formationTightness = e.flightProfile ? e.flightProfile.formationTightness : 1;
                const formationPulse = (typeof beatSyncManager !== 'undefined' && beatSyncManager.drivesGameplay())
                    ? beatSyncManager.getFormationPulseMul()
                    : 1;
                const tx = clampX(this.enemy.x + this.enemy.width * 0.5
                    + (e.formOffsetX || 0) - e.width * 0.5);
                const ty = clampY(this.enemy.y + this.enemy.height * 0.5
                    + (e.formOffsetY || 0) - e.height * 0.5);
                const follow = Math.min(1, 0.08 * speedMul * formationTightness * formationPulse);
                e.x += (tx - e.x) * follow;
                e.y += (ty - e.y) * follow;
                e.x = clampX(e.x);
                e.y = clampY(e.y);
                if (this.avoidTerrainWalls) this.avoidTerrainWalls(canvasWidth, e);
                e.speed = 0;
                e.verticalSpeed = 0;
                e.arrived = true;
            } else {
                if (e.isEscort) {
                    e.isEscort = false;
                    if (!e.speed) e.speed = (-0.3 - Math.random() * 0.2);
                    if (!e.verticalSpeed) e.verticalSpeed = (Math.random() - 0.5) * 0.2;
                    if (!e.lifetimeMs) e.lifetimeMs = 12000 + Math.random() * 6000;
                }
                // Free craft fight on their own, in small swarms or as defenders (chains / pass rows are handled above).
                const fromX = e.x;
                const fromY = e.y;
                this.steerFreeCraft(e, deltaTime, speedMul, canvasWidth, canvasHeight, mainAlive);
                if (bobY) e.y += bobY * 0.12;
                const push = this.computeObstacleAvoidance(e);
                if (push) {
                    e.x += push.x * 1.6 * speedMul;
                    e.y += push.y * 1.2 * speedMul;
                }
                e.speed = (e.x - fromX) / Math.max(0.001, speedMul);
                e.verticalSpeed = (e.y - fromY) / Math.max(0.001, speedMul);
                if (e.lifetimeMs != null) e.lifetimeMs -= deltaTime;
                // Active craft stay in the corridor — never into the rock walls.
                e.x = clampX(e.x);
                e.y = clampY(e.y);
                if (this.avoidTerrainWalls) this.avoidTerrainWalls(canvasWidth, e);
                e.arrived = true;
            }
            if (mainAlive && !e.fleeing && !e.entering && (role === 'repair' || role === 'shieldBattery')) {
                const dx = (e.x + e.width / 2) - (this.enemy.x + this.enemy.width / 2);
                const dy = (e.y + e.height / 2) - (this.enemy.y + this.enemy.height / 2);
                const dist = Math.sqrt(dx * dx + dy * dy);
                const range = e.repairRange || 70;
                if (dist <= range) {
                    const dtSec = deltaTime / 1000;
                    if (role === 'repair' && this.health < this.maxHealth) {
                        const heal = Math.min(e.repairRate || 6, 10) * dtSec;
                        this.health = Math.min(this.maxHealth, this.health + heal);
                        e.repairBeamActive = true;
                    }
                    if (role === 'shieldBattery' && this.shieldMax > 0 && this.shield < this.shieldMax) {
                        const recharge = Math.min(e.shieldBatteryRate || 8, 12) * dtSec;
                        this.shield = Math.min(this.shieldMax, this.shield + recharge);
                        e.repairBeamActive = true;
                    }
                }
            }

            // Combat only while fully inside (not entering, not fleeing).
            if (fullyInside && !e.entering && !e.fleeing
                && (role === 'gunner' || role === 'assault' || role === 'bomber' || (role === 'blocker' && !e.lightClass))) {
                e.shootTimer = (e.shootTimer || 0) + deltaTime;
                let interval = e.shootInterval || 1900;
                // Class/faction fireRateMul: scouts chatter, heavies/capitals boom slower.
                const fireRateMul = e.flightProfile && e.flightProfile.fireRateMul
                    ? Math.max(0.45, Number(e.flightProfile.fireRateMul) || 1) : 1;
                interval = Math.max(420, Math.round(interval / fireRateMul));
                if (typeof beatSyncManager !== 'undefined' && beatSyncManager.drivesGameplay()) {
                    const beatMs = beatSyncManager.beatDurationMs();
                    interval = Math.max(beatMs * 2, interval * 0.85);
                    if (e.shootTimer >= interval * 0.7 && beatSyncManager.justDownbeat) {
                        e.shootTimer = interval;
                    }
                }
                if (e.shootTimer >= interval) {
                    e.shootTimer = 0;
                    if (typeof bulletManager !== 'undefined' && bulletManager.enemyShoot) {
                        bulletManager.enemyShoot(e);
                    }
                }
            }

            if (!e.fleeing && !e.entering && role === 'jammer') hasJammer = true;
            if (!e.fleeing && !e.entering && role === 'tether') hasTether = true;

            if (e.shieldMax > 0 && e.shield < e.shieldMax && e.shieldRegen > 0
                && Date.now() - (e.shieldHitAt || 0) > 2500) {
                const mechs = e.abilities || e.defenseMechanisms || [];
                const canRegen = !mechs.length || mechs.indexOf('shield_regen') !== -1
                    || e.shieldRegen > 0;
                if (canRegen) {
                    e.shield = Math.min(e.shieldMax, e.shield + e.shieldRegen * (deltaTime / 1000));
                }
            }

            if (gateFloor != null && e.y < gateFloor + 2) {
                e.y = gateFloor + 2;
                if (e.verticalSpeed < 0) e.verticalSpeed = -e.verticalSpeed;
            }

            // Outside = fled / irrelevant → drop (re-check after this frame's move).
            const nowOutside = e.x + w < 0 || e.x > canvasWidth
                || e.y + h < 0 || e.y > canvasHeight;
            const passPending = (e.pass && !e.pass.entered && !e.fleeing) || (e.chain && !e.chain.done && !e.fleeing);
            if (!(e.entering && !e.fleeing) && !passPending && nowOutside) {
                this.sideEnemies.splice(i, 1);
            }
        }

        this.separateFreeCraft(canvasWidth);

        this.sideDebuffs.jammer = hasJammer;
        this.sideDebuffs.tether = hasTether;
        if (this.sideFleeing && (!this.sideEnemies || !this.sideEnemies.length)
            && !this.exploding && !this.enemy) {
            this.sideFleeing = false;
        }
    },

    /** Free = not entering, fleeing, in a chain / pass row, on the intro path or bound to a champion formation. */
    isFreeCraft(e) {
        return !!e && !e.entering && !e.fleeing && !e.chain && !e.pass && !e.isEscort && !e.introEntry;
    },

    /**
     * Role of a free craft, decided once:
     *  - guard: heavy / capital and support craft hold back and screen the champion (or the upper field);
     *  - swarm: loose factions group up (up to 4) and dive together;
     *  - hunter: goes for the player on its own.
     */
    assignFreeRole(e) {
        const support = e.role === 'repair' || e.role === 'shieldBattery' || e.role === 'blocker' || e.role === 'jammer';
        const cls = e.enemyClass;
        e.aiSeed = Math.random();
        if (support || cls === 'heavy' || cls === 'capital') { e.ai = 'guard'; return; }
        const tight = e.flightProfile && e.flightProfile.formationTightness != null ? e.flightProfile.formationTightness : 0.7;
        if (Math.random() < 0.25 + (1 - tight) * 0.5) {
            e.ai = 'swarm';
            const mates = this.sideEnemies.filter((o) => o !== e && o.ai === 'swarm' && o.faction === e.faction);
            const open = mates.find((o) => mates.filter((m) => m.swarmId === o.swarmId).length < 4);
            e.swarmId = open ? open.swarmId : (this._swarmSeq = (this._swarmSeq || 0) + 1);
        } else {
            e.ai = 'hunter';
        }
    },

    steerFreeCraft(e, deltaTime, speedMul, canvasWidth, canvasHeight, mainAlive) {
        if (!e.ai) this.assignFreeRole(e);
        const fp = e.flightProfile || {};
        const w = e.width || 8;
        const style = fp.driftStyle || 'steady';
        const speed = Math.max(0.4, Number(fp.speedMul) || 1);
        const tight = fp.formationTightness != null ? Number(fp.formationTightness) : 0.7;
        const sway = canvasWidth * (0.015 + Math.min(0.8, Number(fp.wobbleAmp) || 0) * 0.12);
        e.aiTime = (e.aiTime || 0) + (deltaTime || 16.67) / 1000;
        const p = e.aiTime * (0.6 + (Number(fp.wobbleFreq) || 0.6)) + e.aiSeed * 6.28;
        const player = (typeof playerManager !== 'undefined' && playerManager.getPosition) ? playerManager.getPosition() : null;
        const aim = player ? player.x + (player.width || 0) / 2 : canvasWidth / 2;
        // Own offset beside the player so hunters do not stack on one column; loose factions spread wider.
        const spread = (e.aiSeed - 0.5) * canvasWidth * (0.25 + (1 - tight) * 0.55);
        const band = canvasHeight * 0.38;
        let x;
        let y;
        if (e.ai === 'guard') {
            const boss = mainAlive ? this.enemy : null;
            const home = boss ? boss.x + boss.width / 2 : canvasWidth / 2;
            x = home + (e.aiSeed - 0.5) * canvasWidth * 0.6 + (aim - home) * 0.25 + Math.sin(p * 0.5) * sway * 0.5;
            y = boss ? boss.y + boss.height + 6 + e.aiSeed * 14 : canvasHeight * (0.1 + e.aiSeed * 0.1);
        } else if (e.ai === 'swarm') {
            // The swarm shares one centre and one dive rhythm; members circle in it.
            const clock = Date.now() / 1000 + e.swarmId * 2.3;
            const dive = Math.max(0, Math.sin(clock * 0.9)); // down together, then regroup
            const centre = canvasWidth / 2 + Math.sin(clock * 0.45) * canvasWidth * 0.28;
            const radius = w * (1.2 + (1 - tight) * 1.6);
            x = centre + (aim - centre) * dive + Math.cos(p * 1.6) * radius;
            y = canvasHeight * 0.12 + dive * canvasHeight * 0.28 + Math.sin(p * 1.6) * radius * 0.6;
        } else {
            x = aim + spread;
            y = canvasHeight * (0.1 + e.aiSeed * 0.2);
            if (style === 'charge') y += Math.max(0, Math.sin(p * 1.4)) * canvasHeight * 0.18;
            if (style === 'weave') x += Math.sin(p) * sway * 2;
            else if (style === 'skitter') x += (Math.sin(p * 3.3) + Math.sin(p * 1.9)) * sway;
            else if (style !== 'lockstep') x += Math.sin(p) * sway;
        }
        x -= w / 2;
        y = Math.max(10, Math.min(band, y));
        // Fly there with a speed limit; no jumps when the target moves.
        const max = (e.ai === 'guard' ? 0.55 : 0.95) * speed * speedMul;
        const dx = x - e.x;
        const dy = y - e.y;
        const len = Math.hypot(dx, dy);
        if (len > 0.01) {
            const step = Math.min(max, len * 0.06 * speedMul);
            e.x += (dx / len) * step;
            e.y += (dy / len) * step;
        }
    },

    /** Free craft never overlap each other, other craft or the champion. */
    separateFreeCraft(canvasWidth) {
        const list = this.sideEnemies || [];
        const free = list.filter((e) => this.isFreeCraft(e) && e.ai);
        if (!free.length) return;
        const others = list.filter((e) => free.indexOf(e) < 0 && !e.introEntry);
        if (this.enemy && !this.exploding) others.push(this.enemy);
        for (let pass = 0; pass < 4; pass++) free.forEach((a, i) => {
            const rest = free.slice(i + 1).concat(others);
            rest.forEach((b) => {
                const ox = (a.width + b.width) / 2 + 1 - Math.abs(a.x + a.width / 2 - b.x - b.width / 2);
                const oy = (a.height + b.height) / 2 + 1 - Math.abs(a.y + a.height / 2 - b.y - b.height / 2);
                if (ox <= 0 || oy <= 0) return;
                const horizontal = ox < oy;
                const key = horizontal ? 'x' : 'y';
                const size = horizontal ? 'width' : 'height';
                const dir = a[key] + a[size] / 2 <= b[key] + b[size] / 2 ? 1 : -1;
                const movable = free.indexOf(b) >= 0;
                // Eased, so a collision course turns into a swerve instead of a jump.
                const push = Math.min(2, horizontal ? ox : oy) * dir;
                a[key] -= movable ? push / 2 : push;
                if (movable) b[key] += push / 2;
            });
            a.x = Math.max(2, Math.min(canvasWidth - a.width - 2, a.x));
            a.y = Math.max(2, a.y);
        });
    },

    hasJammerDebuff() {
        return !!(this.sideDebuffs && this.sideDebuffs.jammer);
    },

    hasTetherDebuff() {
        return !!(this.sideDebuffs && this.sideDebuffs.tether);
    },

    /** True when every scheduled foe is done and nothing is left alive. */
    isFieldClear() {
        if (this.enemy || this.exploding) return false;
        if (this.sideEnemies && this.sideEnemies.length > 0) return false;
        // Entries parked at 999999 never spawn, and once the objective is done
        // (or the goal gate is already on screen, freezing updateSchedule)
        // any remaining normals/champions can no longer spawn — none may
        // block the win.
        const scheduleFrozen = typeof objectiveManager !== 'undefined'
            && (objectiveManager.completed || objectiveManager.exitGate
                || (objectiveManager.isLevelEnding && objectiveManager.isLevelEnding()));
        if (this.schedule && this.schedule.some((e) => !e.spawned && e.spawnAt < 999999 && !scheduleFrozen)) return false;
        return true;
    },

    getJammerCooldownMul() {
        return this.hasJammerDebuff() ? 1.75 : 1;
    },

    getTetherSpeedMul() {
        return this.hasTetherDebuff() ? 0.55 : 1;
    },

    notifyKill(info) {
        if (this.directorOnKill) this.directorOnKill(info);
        if (window.vfStoryGoals) window.vfStoryGoals.add('kills');
        if (typeof objectiveManager !== 'undefined') {
            objectiveManager.onEnemyKilled(info);
        }
        const planetId = this.levelMods.planetId || 'mars';
        if (typeof dailyTracker !== 'undefined' && info) {
            dailyTracker.onEnemyKilled(planetId, info);
        }
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.stats) {
            levelInfoManager.stats.enemiesKilled = (levelInfoManager.stats.enemiesKilled || 0) + 1;
            if (levelInfoManager.updateElement) {
                levelInfoManager.updateElement('enemiesKilled', levelInfoManager.stats.enemiesKilled);
            }
        }
        if (typeof game !== 'undefined') {
            const points = info && info.champion ? 100 : 25;
            game.score = (game.score || 0) + points;
            if (typeof levelInfoManager !== 'undefined' && levelInfoManager.stats) {
                levelInfoManager.stats.score = game.score;
                if (levelInfoManager.updateElement) {
                    levelInfoManager.updateElement('currentScore', game.score);
                }
            }
        }
        if (!(info && info.pickupsSpawned) && typeof pickupManager !== 'undefined' && pickupManager.spawnFromKill) {
            let x = info && info.x;
            let y = info && info.y;
            if ((x == null || y == null) && this.enemy) {
                x = this.enemy.x + this.enemy.width / 2;
                y = this.enemy.y + this.enemy.height / 2;
            }
            pickupManager.spawnFromKill(Object.assign({}, info || {}, { x: x, y: y }));
        }
        if (typeof profileManager !== 'undefined' && profileManager.discoverEnemyContents && info) {
            const enemyType = info.type || null;
            if (enemyType) profileManager.discoverEnemyContents(enemyType);
        } else if (typeof profileManager !== 'undefined' && profileManager.discover && info) {
            const enemyType = info.type || null;
            if (enemyType) profileManager.discover('enemies', enemyType);
        }
    },

    // Set enemy ship type based on level
    async setShipType(type) {
        this.currentShipType = type;

        // Update graphics manager
        if (typeof graphicsManager !== 'undefined') {
            graphicsManager.setEnemyShipType(type);
        }

        // Get ship model for weapon configuration
        this.currentEnemyModel = await this.getEnemyShipModel(type);

    },
});
