"use strict";

// Obstacle management
class ObstacleManager {
    constructor() {
        this.obstacles = [];
        this.lightingBullets = []; // Track bullets for lighting effects
        this.allowedTypes = null; // null = all types; set per planet (legacy)
        this.obstacleDefs = []; // ObstacleEntry[] from planet config
    }

    setAllowedTypes(types) {
        if (!types || !types.length) {
            this.allowedTypes = null;
            return;
        }
        this.allowedTypes = types.slice();
    }

    getAllowedTypes() {
        return this.allowedTypes;
    }

    setObstacleDefs(defs) {
        this.obstacleDefs = Array.isArray(defs) ? defs.slice() : [];
        // Derive legacy allowlist for formation fallbacks
        const types = [];
        this.obstacleDefs.forEach((d) => {
            if (d && d.type && types.indexOf(d.type) === -1) types.push(d.type);
        });
        this.allowedTypes = types.length ? types : null;
    }

    /**
     * Planet environment: rock colour from the planet, accent + obstacle /
     * terrain style from the faction that holds it (see applyToRuntime).
     */
    setEnvironment(env) {
        this.environment = env || null;
        this.terrainDamage = new Map(); // fresh, undamaged walls per planet
        this.terrainCut = new Map(); // crater cuts (absolute wall width per row)
        this._terrainProfile = null;
        this._wallSilCache = null;
        this._terrainDamageEpoch = (this._terrainDamageEpoch || 0) + 1;
    }

    getEnvironment() {
        // Stable default — a fresh literal every call breaks terrainProfile / layer cache identity.
        if (!this.environment) {
            if (!ObstacleManager._DEFAULT_ENV) {
                ObstacleManager._DEFAULT_ENV = { base: '#7a7f88', accent: '#8B6914', style: 'asteroid', faction: null };
            }
            return ObstacleManager._DEFAULT_ENV;
        }
        return this.environment;
    }

    getObstacleDefs() {
        return this.obstacleDefs;
    }

    hasDefs() {
        return this.obstacleDefs && this.obstacleDefs.length > 0;
    }

    pickWeightedDef(list) {
        const pool = list && list.length ? list : this.obstacleDefs;
        if (!pool || !pool.length) return null;
        let total = 0;
        pool.forEach((d) => { total += Math.max(1, d.weight || 1); });
        let r = Math.random() * total;
        for (let i = 0; i < pool.length; i++) {
            r -= Math.max(1, pool[i].weight || 1);
            if (r <= 0) return pool[i];
        }
        return pool[pool.length - 1];
    }

    /**
     * Functional obstacles mixed into every planet's own set, more often on later stages:
     * a prism that splits shots into a fan, and an indestructible bulwark that shots push away.
     * Returns a def or null (= use the planet's pool).
     */
    maybeFunctionalDef() {
        const danger = this.stageDanger ? this.stageDanger() : 0;
        const bias = this.environmentBias ? this.environmentBias() : { prism: 1, bulwark: 1, rate: 1 };
        if (Math.random() >= (0.12 + 0.1 * danger) * bias.rate) return null;
        // GrafikRen → OBSTACLES can switch each built-in type off or change its values.
        const cfg = (id) => this.obstacleGlobal(id);
        // Steerable mirror: shots are deflected at its angle and each hit turns it further.
        const mirrors = ['plate', 'wedge', 'gem', 'corner', 'dish', 'dome'].filter((s) => cfg('reflector_' + s).enabled !== false);
        const others = ['prism', 'bulwark'].filter((id) => cfg(id).enabled !== false);
        if (mirrors.length && (!others.length || Math.random() < 0.3)) {
            // Shapes differ in how they bounce shots (see applyReflectorHit):
            //   plate  flat mirror, each hit steers it       wedge  fixed skew mirror
            //   gem    reflects and fans a pair of side shots  corner retro-reflector (sends shots back)
            //   dish   focusing bowl (pulls shots to its axis) dome   convex, scatters shots
            const shape = mirrors[Math.floor(Math.random() * mirrors.length)];
            const size = ({ plate: [24, 24], wedge: [22, 22], gem: [22, 22], corner: [22, 22], dish: [24, 24], dome: [20, 20] })[shape];
            // Some mirrors turn on their own (not the symmetric dome): the bounce direction sweeps.
            const canSpin = shape !== 'dome' && Math.random() < 0.4;
            const spin = canSpin ? (Math.random() < 0.5 ? -1 : 1) * (25 + Math.floor(Math.random() * 45)) : 0;
            return this.withObstacleGlobal('reflector_' + shape, { id: 'reflector', kind: 'reflector', type: 'reflector', width: size[0], height: size[1], health: 8, speed: 0.55,
                opticalMode: 'reflector', reflectShape: shape, reflectSpin: spin,
                reflectAngle: shape === 'wedge' ? (Math.random() < 0.5 ? -45 : 45) : ((Math.floor(Math.random() * 9) - 4) * 15 || 30),
                collisionDamage: 10, explosionId: 'crystal_shatter' });
        }
        if (!others.length) return null;
        const prism = others.length > 1 ? Math.random() < bias.prism / (bias.prism + bias.bulwark) : others[0] === 'prism';
        return this.withObstacleGlobal(prism ? 'prism' : 'bulwark', prism
            ? { id: 'prism', kind: 'prism', type: 'prism', width: 14, height: 14, health: 4, speed: 0.6,
                opticalMode: 'prism', prismSplitCount: 3, prismAngleDeg: 18, collisionDamage: 12, explosionId: 'crystal_shatter' }
            : { id: 'bulwark', kind: 'bulwark', type: 'bulwark', width: 16, height: 16, speed: 0.5,
                destructible: false, collisionDamage: 20, explosionId: 'small_pop' });
    }

    /** Settings of a built-in obstacle type (GrafikRen → OBSTACLES); {} = game defaults. */
    obstacleGlobal(id) {
        try { return (JSON.parse(localStorage.getItem('vf_obstacle_global_v1') || '{}') || {})[id] || {}; } catch (e) { return {}; }
    }

    withObstacleGlobal(id, def) {
        const set = this.obstacleGlobal(id);
        ['health', 'speed', 'collisionDamage', 'prismSplitCount', 'prismAngleDeg'].forEach((k) => { if (set[k] != null) def[k] = set[k]; });
        if (set.size != null) def.width = def.height = set.size;
        return def;
    }

    directionToSpeed(direction, speed) {
        const s = Math.max(0.1, Number(speed) || 0.8);
        switch (direction) {
            case 'rtl':
                return { horizontalSpeed: -s, verticalSpeed: -s * 0.12 };
            case 'ttb':
                return { horizontalSpeed: s * 0.15, verticalSpeed: s };
            case 'btt':
                return { horizontalSpeed: s * 0.15, verticalSpeed: -s };
            case 'diag_dr':
                return { horizontalSpeed: s * 0.85, verticalSpeed: s * 0.55 };
            case 'diag_ur':
                return { horizontalSpeed: s * 0.85, verticalSpeed: -s * 0.55 };
            case 'ltr':
            default:
                // Shallow drift so side-crossing obstacles stay in the mid lane.
                return { horizontalSpeed: s, verticalSpeed: s * 0.12 };
        }
    }

    /**
     * Mid lane between the enemy zone (top third) and the player zone
     * (bottom): obstacles mostly cross here so neither ship's flight band is
     * cluttered. A small share still spawns anywhere to keep it unpredictable.
     */
    midLane(canvasHeight) {
        const H = canvasHeight || 300;
        return { top: H * 0.38, bottom: H * 0.64 };
    }

    pickLaneY(canvasHeight, h, strayChance) {
        const H = canvasHeight || 300;
        const size = h || 10;
        if (Math.random() < (strayChance != null ? strayChance : 0.15)) {
            return Math.random() * Math.max(1, H - size);
        }
        const lane = this.midLane(H);
        return lane.top + Math.random() * Math.max(1, lane.bottom - lane.top - size);
    }

    spawnOriginForDirection(direction, width, height, gameState) {
        const canvasWidth = (gameState && gameState.width) ? gameState.width : 240;
        const canvasHeight = (gameState && gameState.height) ? gameState.height : 300;
        const w = width || 18;
        const h = height || 18;
        switch (direction) {
            case 'rtl':
                return { x: canvasWidth + 2, y: this.pickLaneY(canvasHeight, h) };
            case 'ttb':
                return { x: Math.random() * Math.max(1, canvasWidth - w), y: -h - 2 };
            case 'btt':
                return { x: Math.random() * Math.max(1, canvasWidth - w), y: canvasHeight + 2 };
            case 'diag_ur':
                return { x: -w - 2, y: canvasHeight * (0.4 + Math.random() * 0.5) };
            case 'diag_dr':
            case 'ltr':
            default:
                return { x: -w - 2, y: this.pickLaneY(canvasHeight, h) };
        }
    }

    createObstacleFromDef(def, overrides) {
        const o = this.buildObstacleFromDef(def, overrides);
        // Pattern-placed rocks (explicit size) keep their slot in the shape.
        const ov = overrides || {};
        return (ov.width == null && this.maybeBoulder) ? this.maybeBoulder(o) : o;
    }

    /**
     * Ram damage tracks footprint: pebbles sting lightly, big rocks keep full weight.
     * Reference span ≈ 12px (medium rock) = 1× base.
     */
    scaleCollisionDamage(base, width, height) {
        const b = Math.max(0, Number(base) || 0);
        if (b <= 0) return 0;
        const span = Math.max(1, Math.min(Number(width) || 1, Number(height) || 1));
        const mul = Math.max(0.25, Math.min(1.15, Math.pow(span / 12, 1.4)));
        return Math.max(1, Math.round(b * mul));
    }

    buildObstacleFromDef(def, overrides) {
        const d = def || {};
        const ov = overrides || {};
        const direction = d.direction || 'ltr';
        const speeds = this.directionToSpeed(direction, d.speed != null ? d.speed : 0.8);
        const contentScale = (typeof game !== 'undefined' && game && game.contentScale != null)
            ? Math.max(0.5, Math.min(1.35, Number(game.contentScale) || 1))
            : 1;
        const baseW = ov.width != null ? ov.width : (d.width || 10);
        const baseH = ov.height != null ? ov.height : (d.height || 10);
        const width = Math.max(4, Math.min(48, Math.round(baseW * contentScale)));
        const height = Math.max(4, Math.min(48, Math.round(baseH * contentScale)));
        const isFog = d.kind === 'fog';
        const kind = d.kind || 'asteroid';
        const opticalMode = isFog ? 'none' : (kind === 'reflector' ? 'reflector' : d.opticalMode || (kind === 'crystal' || kind === 'prism' ? 'prism' : 'none'));
        const rawDmg = isFog ? 0 : Math.max(1, d.collisionDamage != null ? d.collisionDamage : 15);
        const collisionDamage = isFog ? 0 : this.scaleCollisionDamage(rawDmg, width, height);
        return {
            x: ov.x != null ? ov.x : 0,
            y: ov.y != null ? ov.y : 0,
            width,
            height,
            horizontalSpeed: ov.horizontalSpeed != null ? ov.horizontalSpeed : speeds.horizontalSpeed,
            verticalSpeed: ov.verticalSpeed != null ? ov.verticalSpeed : speeds.verticalSpeed,
            rotation: 0,
            // Optical solids visibly turn; the voxel renderer and collision
            // geometry both read this same angle (radians per second).
            rotationSpeed: isFog ? (Math.random() - 0.5) * 0.02
                : ((kind === 'crystal' || kind === 'prism' || kind === 'reflector' || d.reflectsShots)
                    ? (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.24) : 0),
            type: d.type || d.kind || 'asteroid',
            kind: kind,
            cluster: d.cluster || 'alpha',
            defId: d.id || null,
            color: isFog ? 'var(--current-accent)' : (kind === 'crystal' ? 'var(--color-highlight)' : this.getObstacleColor(d.type || 'medium_asteroid')),
            health: isFog ? 1 : Math.max(1, d.health || 1),
            maxHealth: isFog ? 1 : Math.max(1, d.health || 1),
            isDestructible: isFog ? false : (d.destructible !== false && d.kind !== 'fog'),
            reflectsShots: isFog ? false : !!d.reflectsShots,
            isFog: isFog,
            fragmentOnDestroy: !isFog && !!d.fragmentOnDestroy,
            fragmentCount: !isFog ? Math.max(0, d.fragmentCount || 0) : 0,
            fragmentDepth: !isFog ? Math.max(0, Math.min(3, d.fragmentDepth || 0)) : 0,
            fragmentSizeRatio: d.fragmentSizeRatio != null ? d.fragmentSizeRatio : 0.45,
            fragmentDamage: !isFog ? Math.max(1, d.fragmentDamage != null ? d.fragmentDamage : Math.round(collisionDamage * 0.45)) : 1,
            fragmentHealth: !isFog ? Math.max(1, d.fragmentHealth || 1) : 1,
            childFragmentChance: !isFog ? Math.max(0, Math.min(1, d.childFragmentChance != null ? d.childFragmentChance : 0)) : 0,
            collisionDamage: collisionDamage,
            opticalMode: opticalMode,
            // Crystal silhouette variety + steerable reflector orientation.
            crystalShape: kind === 'crystal' ? (d.crystalShape || ['gem', 'spire', 'slab', 'tri', 'shard'][Math.floor(Math.random() * 5)]) : null,
            reflectShape: d.reflectShape || null,
            reflectAngle: kind === 'reflector' ? (d.reflectAngle != null ? d.reflectAngle : 30) : 0,
            reflectSpin: kind === 'reflector'
                ? (d.reflectSpin != null ? Number(d.reflectSpin) : (Math.random() < 0.5 ? -1 : 1) * (25 + Math.floor(Math.random() * 45))) : 0,
            prismSplitCount: Math.max(2, Math.min(4, d.prismSplitCount || 3)),
            prismAngleDeg: d.prismAngleDeg != null ? d.prismAngleDeg : 25,
            // Prism obstacles fan the shot out on its own side instead of turning it against the shooter.
            prismKeepTeam: kind === 'prism',
            // Bulwark: indestructible, shots shove it along their flight direction.
            pushable: kind === 'bulwark',
            pushVx: 0,
            pushVy: 0,
            explosionId: d.explosionId || (kind === 'crystal' ? 'crystal_shatter' : kind === 'shield' ? 'small_pop' : 'asteroid_burst'),
            fragmentGeneration: ov.fragmentGeneration != null ? ov.fragmentGeneration : 0,
            sprite: d.sprite || (isFog ? 'fog' : kind === 'shield' ? 'shield' : kind === 'crystal' ? 'crystal' : 'obstacle'),
            opacity: d.opacity != null ? d.opacity : (isFog ? 0.4 : 1),
            lightIntensity: kind === 'crystal' || kind === 'prism' || kind === 'reflector' ? 0.4 : 0,
            lightColor: kind === 'crystal' || kind === 'prism' ? 'var(--color-highlight)' : null,
            // under = tucked behind canyon walls; over = sits on top of them
            wallDepth: ov.wallDepth || (isFog ? 'over' : (Math.random() < 0.55 ? 'under' : 'over'))
        };
    }

    /** Pick under/over wall layer (biased under near canyon lips). */
    pickWallDepth(x, width, gameState) {
        const W = (gameState && gameState.width) || 240;
        const cx = (x || 0) + (width || 0) / 2;
        const nearWall = cx < W * 0.28 || cx > W * 0.72;
        return Math.random() < (nearWall ? 0.7 : 0.45) ? 'under' : 'over';
    }

    update(deltaTime, gameState) {
        // Use gameState instead of game object
        if (!gameState) {
            console.warn('ObstacleManager.update: gameState is undefined');
            return;
        }
        if (!gameState.obstacleSpawnTimer) gameState.obstacleSpawnTimer = 0;
        if (!gameState.obstacleSpawnInterval) gameState.obstacleSpawnInterval = 3000;

        gameState.obstacleSpawnTimer += deltaTime;
        this.runTime = (this.runTime || 0) + deltaTime;
        this.updateDebris(deltaTime);
        // Spinning mirrors: the surface turns continuously (deg/s), so the bounce direction sweeps.
        if (this.obstacles) {
            const sec = deltaTime / 1000;
            for (let i = 0; i < this.obstacles.length; i++) {
                const o = this.obstacles[i];
                if (o && o.kind === 'reflector' && o.reflectSpin) {
                    let a = (o.reflectAngle || 0) + o.reflectSpin * sec;
                    if (a > 180) a -= 360; else if (a < -180) a += 360;
                    o.reflectAngle = a;
                }
            }
        }
        // Victory loot phase: nothing new spawns, the field only drains.
        const frozen = typeof enemyManager !== 'undefined' && enemyManager.spawnFrozen;
        const levelEnding = typeof objectiveManager !== 'undefined' && objectiveManager.isLevelEnding();
        if (this.updateCrates && !frozen) this.updateCrates(deltaTime, gameState);

        // Update lighting bullets from bullet manager
        this.updateLightingBullets();

        if (frozen || levelEnding) {
            // Field clear / sluice: no new obstacles; existing ones only drain off-screen.
            gameState.obstacleSpawnTimer = 0;
            if (this.isScrollStage()) {
                this.updateScrollLayers(deltaTime, gameState);
            }
        } else if (this.isScrollStage()) {
            // Regular stages scroll towards the ship: obstacles arrive from
            // the top in airy layers spaced by scrolled distance.
            this.updateScrollLayers(deltaTime, gameState);
        } else if (gameState.obstacleSpawnTimer >= gameState.obstacleSpawnInterval) {
            const level = this.getCurrentLevel();
            const bossArena = !!(level && level.isBoss);
            if (this.hasDefs()) {
                // Boss arenas: pattern waves only (clusters dump whole groups
                // and pack a static field). Scroll stages keep the mix.
                if (bossArena || Math.random() < 0.8) {
                    this.spawnPatternWave(gameState);
                } else {
                    this.spawnClusterWave(gameState);
                }
            } else if (Math.random() < 0.7) {
                this.spawnObstacleGroup(gameState);
            } else {
                this.spawnObstacle(gameState);
            }
            // Jitter the next wave so the rhythm isn't a metronome; the
            // pause shortens as the run's intensity ramps up.
            // Boss: keep a longer breather between waves in the static arena.
            const pace = bossArena
                ? 1.35 - this.patternIntensity() * 0.15
                : 1.1 - this.patternIntensity() * 0.35;
            gameState.obstacleSpawnTimer = -gameState.obstacleSpawnInterval * (pace * (0.8 + Math.random() * 0.5) - 1);
        }

        // Update existing obstacles
        const canvasWidth = gameState.width || 240;
        const canvasHeight = gameState.height || 300;
        for (let i = this.obstacles.length - 1; i >= 0; i--) {
            const obstacle = this.obstacles[i];

            if (obstacle.wallAnchor != null) {
                this.followWallAnchor(obstacle, canvasWidth);
            } else {
                obstacle.x += obstacle.horizontalSpeed;
                obstacle.y += obstacle.verticalSpeed;
                if (obstacle.pushVx || obstacle.pushVy) {
                    // Shove from shots: carries on, then bleeds off.
                    obstacle.x += obstacle.pushVx;
                    obstacle.y += obstacle.pushVy;
                    obstacle.pushVx *= 0.92;
                    obstacle.pushVy *= 0.92;
                    if (Math.abs(obstacle.pushVx) < 0.01) obstacle.pushVx = 0;
                    if (Math.abs(obstacle.pushVy) < 0.01) obstacle.pushVy = 0;
                }
            }
            obstacle.rotation = (obstacle.rotation || 0) + (obstacle.rotationSpeed || 0) * (deltaTime / 1000);

            this.calculateObstacleLighting(obstacle);

            const margin = Math.max(obstacle.width, obstacle.height) + 8;
            // Pattern rocks start queued outside the field; only cull them
            // once they've been inside (or if they never arrive).
            if (obstacle.entering) {
                obstacle.age = (obstacle.age || 0) + deltaTime;
                const inside = obstacle.x + obstacle.width > 0 && obstacle.x < canvasWidth
                    && obstacle.y + obstacle.height > 0 && obstacle.y < canvasHeight;
                if (inside) {
                    obstacle.entering = false;
                    this.emergeFromTerrain(obstacle, canvasWidth, canvasHeight);
                } else {
                    if (obstacle.age > 20000) this.obstacles.splice(i, 1);
                    continue;
                }
            }
            if (
                obstacle.x > canvasWidth + margin ||
                obstacle.y > canvasHeight + margin ||
                obstacle.x < -margin ||
                obstacle.y < -margin
            ) {
                this.obstacles.splice(i, 1);
            }
        }
    }

    /** Current level from whichever level manager is live. */
    getCurrentLevel() {
        const host = (typeof game !== 'undefined' && game) ? game
            : ((typeof gameCore !== 'undefined' && gameCore) ? gameCore : null);
        const lm = host && (host.coreLevelManager || host.levelManager);
        return (lm && lm.getCurrentLevel && lm.getCurrentLevel()) || null;
    }

    /** Canyon walls + planet ground: scroll stages and boss arenas (static there), but not space ambushes. */
    hasTerrain() {
        const level = this.getCurrentLevel();
        const pid = String((level && level.planetId) || '');
        return pid.indexOf('ambush_') !== 0;
    }

    /**
     * Level scroll direction / pace: 1 normally, -1/3 while the player backs down a transit
     * corridor (holds DOWN at the bottom edge, gate not in view yet).
     */
    levelScrollMul() {
        const transit = typeof enemyManager !== 'undefined' && enemyManager.levelMods && enemyManager.levelMods.transit;
        const pl = typeof playerManager !== 'undefined' && playerManager.player;
        const goal = typeof objectiveManager !== 'undefined' && objectiveManager.goal;
        return transit && pl && pl.backtrack && !goal ? -1 / 3 : 1;
    }

    /** Non-boss stages scroll down; boss arenas stay static. */
    isScrollStage() {
        const level = this.getCurrentLevel();
        return !(level && level.isBoss);
    }

    spawnFromDef(def, gameState = null, offsetX, offsetY) {
        if (!def) return null;
        const direction = def.direction || 'ltr';
        const origin = this.spawnOriginForDirection(direction, def.width, def.height, gameState);
        const obstacle = this.createObstacleFromDef(def, {
            x: origin.x + (offsetX || 0),
            y: origin.y + (offsetY || 0)
        });
        this.obstacles.push(obstacle);
        return obstacle;
    }

    spawnClusterWave(gameState = null) {
        if (!this.hasDefs()) return;
        const alive = this.obstacles.filter((o) => !o.isFog).length;
        const maxAlive = this.obstacleMaxAlive ? this.obstacleMaxAlive() : 48;
        if (alive >= maxAlive) return;
        const clusters = {};
        this.obstacleDefs.forEach((d) => {
            const c = d.cluster || 'alpha';
            if (!clusters[c]) clusters[c] = [];
            clusters[c].push(d);
        });
        const keys = Object.keys(clusters);
        if (!keys.length) return;
        const clusterId = keys[Math.floor(Math.random() * keys.length)];
        const members = clusters[clusterId];
        // Shared direction from first member (or random member)
        const lead = members[Math.floor(Math.random() * members.length)];
        const direction = lead.direction || 'ltr';
        const speeds = this.directionToSpeed(direction, lead.speed != null ? lead.speed : 0.8);
        const baseOrigin = this.spawnOriginForDirection(direction, lead.width, lead.height, gameState);
        const budget = Math.max(0, maxAlive - alive);

        members.slice(0, budget).forEach((def, i) => {
            const col = i % 3;
            const row = Math.floor(i / 3);
            const ox = col * ((def.width || 18) * 0.95);
            const oy = row * ((def.height || 18) * 0.95);
            const obs = this.createObstacleFromDef(def, {
                x: baseOrigin.x + (direction === 'rtl' ? -ox : ox),
                y: baseOrigin.y + oy,
                horizontalSpeed: speeds.horizontalSpeed,
                verticalSpeed: speeds.verticalSpeed
            });
            this.obstacles.push(obs);
        });
    }
}
