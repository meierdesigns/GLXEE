"use strict";

// EnemyManager methods: planet difficulty curve and boss fights
// (phases, faction doctrines, attack patterns, escort calls, HP bar).

/** Per planet tier (EASY .. NIGHTMARE): early planets forgiving, late ones brutal. */
const PLANET_TIER_MODS = [
    // ~±20–30% TTK steps Easy→Nightmare (balance-config). Evasion still ramps soft→hard.
    { health: 0.75, speed: 0.88, damage: 0.75, spawn: 1.3,  boss: 0.9,  evasion: 0.3 },
    { health: 0.95, speed: 0.96, damage: 0.9,  spawn: 1.1,  boss: 0.98, evasion: 0.5 },
    { health: 1.15, speed: 1.05, damage: 1.05, spawn: 0.95, boss: 1.08, evasion: 0.7 },
    { health: 1.35, speed: 1.12, damage: 1.2,  spawn: 0.85, boss: 1.18, evasion: 0.88 },
    { health: 1.55, speed: 1.2,  damage: 1.35, spawn: 0.75, boss: 1.28, evasion: 1 }
];
const PLANET_TIERS = ['EASY', 'NORMAL', 'HARD', 'EXPERT', 'NIGHTMARE'];
const BOSS_SIZE_MUL = 1.6;
const BOSS_MAX_BULLETS = 40;

/** Visual / motion profile per weapon family for boss pattern shots. */
const BOSS_WEAPON_SHOT = {
    laser:      { type: 'enemy_laser',  w: 2.5, h: 9,  light: 16, spd: 1 },
    laser_twin: { type: 'enemy_laser',  w: 2,   h: 8,  light: 14, spd: 1.05 },
    claw_beam:  { type: 'enemy_pierce', w: 3,   h: 12, light: 20, spd: 1.15 },
    pierce:     { type: 'enemy_pierce', w: 2,   h: 14, light: 18, spd: 1.35 },
    rapid:      { type: 'enemy_rapid',  w: 2,   h: 7,  light: 12, spd: 1.25 },
    burst:      { type: 'enemy_spread', w: 3,   h: 7,  light: 14, spd: 0.95 },
    spread:     { type: 'enemy_spread', w: 2.5, h: 7,  light: 14, spd: 1 },
    wave:       { type: 'enemy_wave',   w: 4,   h: 6,  light: 22, spd: 0.85 },
    plasma:     { type: 'enemy_plasma', w: 5,   h: 8,  light: 24, spd: 0.75 },
    ion:        { type: 'enemy_rapid',  w: 2.5, h: 8,  light: 18, spd: 1.1 },
    missile:    { type: 'enemy_plasma', w: 4,   h: 10, light: 20, spd: 0.65 },
    nova:       { type: 'enemy_spread', w: 3,   h: 6,  light: 16, spd: 0.9 },
    spike_burst:{ type: 'enemy_spread', w: 2.5, h: 8,  light: 15, spd: 1 }
};

function planetTierIndex(difficulty) {
    const i = PLANET_TIERS.indexOf(String(difficulty || '').toUpperCase());
    return i < 0 ? 1 : i;
}

function planetTierMods(tier) {
    return PLANET_TIER_MODS[Math.max(0, Math.min(PLANET_TIER_MODS.length - 1, tier | 0))];
}

extendClass(EnemyManager, {
    /** Tier mods of the running level (NORMAL when unknown). */
    currentTierMods() {
        const host = (typeof game !== 'undefined' && game) ? game : null;
        const lm = host && (host.coreLevelManager || host.levelManager);
        const level = lm && lm.getCurrentLevel ? lm.getCurrentLevel() : null;
        return planetTierMods(level && level.planetTier != null ? level.planetTier : 1);
    },

    /**
     * Dodge skill of the running level: planet tier × stage (stage 1 dodges
     * least, later stages ramp toward the tier's full value).
     */
    currentEvasionMul() {
        const host = (typeof game !== 'undefined' && game) ? game : null;
        const lm = host && (host.coreLevelManager || host.levelManager);
        const level = lm && lm.getCurrentLevel ? lm.getCurrentLevel() : null;
        const tier = planetTierMods(level && level.planetTier != null ? level.planetTier : 1);
        const stage = level && level.stageIndex ? level.stageIndex : 1;
        const stageMul = Math.min(1, 0.55 + (stage - 1) * 0.15);
        return (tier.evasion != null ? tier.evasion : 1) * stageMul;
    },

    bossWeaponKitFor(e) {
        if (e && e.bossWeaponKit) return e.bossWeaponKit;
        if (typeof difficultyConfigManager !== 'undefined' && difficultyConfigManager.getBossWeaponKit) {
            return difficultyConfigManager.getBossWeaponKit(e && e.faction);
        }
        return { fan: 'spread', aimed: 'burst', sweep: 'rapid', primary: 'spread' };
    },

    bossBehaviorFor(e) {
        if (e && e.bossBehavior) return e.bossBehavior;
        if (typeof difficultyConfigManager !== 'undefined' && difficultyConfigManager.getBossBehaviorKit) {
            return difficultyConfigManager.getBossBehaviorKit(e && e.faction);
        }
        return {
            style: 'erratic', label: 'BOSS', patterns: ['fan', 'aimed', 'sweep'],
            intervalMul: 1, speedMul: 1, verticalMul: 1, trackPlayer: 0.1,
            evasionMul: 1, escortMul: 1, phaseSpeedMul: 1.3, sweepArc: 0.8, sweepStepMul: 1
        };
    },

    /** Called at the end of spawnEnemy for boss levels. */
    initBoss() {
        const e = this.enemy;
        if (!e || !e.isBoss) return;
        const cx = e.x + e.width / 2;
        const bossMul = (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getBossSizeMul)
            ? uiAppearanceManager.getBossSizeMul() : BOSS_SIZE_MUL;
        e.width = Math.round(e.width * bossMul);
        e.height = Math.round(e.height * bossMul);
        e.x = cx - e.width / 2;
        if (e.collision) {
            e.collision = this.scaleEnemyCollision(e.collision, bossMul);
            e.collision.drawW = e.width;
            e.collision.drawH = e.height;
            e.collision._maskTrust = null;
        }
        const mods = this.currentTierMods();
        // TTK target ~22s boss vs REF laser eDPS (balance-config). Was 0.6.
        this.maxHealth = Math.round(this.maxHealth * mods.boss * 1.45);
        this.health = this.maxHealth;
        if (this.shieldMax > 0) {
            this.shieldMax = Math.round(this.shieldMax * mods.boss * 1.45);
            this.shield = this.shieldMax;
        }
        e.bossTierMul = mods.boss;
        e.bossWeaponKit = this.bossWeaponKitFor(e);
        e.bossBehavior = this.bossBehaviorFor(e);
        const beh = e.bossBehavior;
        // Heavy hull: dodges rarely, briefly and slowly — faction still shades it.
        const eva = beh.evasionMul != null ? beh.evasionMul : 1;
        this.evasionSpeed = (this.evasionSpeed || 2) * 0.3 * Math.max(0.6, eva);
        this.evasionCooldown = Math.max(2500, (this.evasionCooldown || 5000) * 2.5 / Math.max(0.7, eva));
        this.evasionDuration = (this.evasionDuration || 1000) * 0.5 * Math.max(0.7, Math.min(1.4, eva));
        this.evasionChance = (this.evasionChance != null ? this.evasionChance : 1) * 0.35 * eva;
        e.bossPhase = 1;
        e.bossAttackTimer = 1500;
        e.bossPattern = 0;
        e.bossSweep = null;
        e.bossSpecial = null;
        e.bossMoveTimer = 0;
        e.bossBaseSpeed = Math.abs(e.speed) || 0.4;
        e.bossBaseVertical = Math.abs(e.verticalSpeed) || e.bossBaseSpeed * 0.6;
        const spd = e.bossBaseSpeed * (beh.speedMul != null ? beh.speedMul : 1);
        e.speed = Math.sign(e.speed || 1) * spd;
        e.verticalSpeed = Math.sign(e.verticalSpeed || 1)
            * e.bossBaseVertical * (beh.verticalMul != null ? beh.verticalMul : 1);
        e.weaponId = e.bossWeaponKit.primary || e.weaponId || 'laser';
        e.attackRateMul = e.attackRateMul != null ? e.attackRateMul : 1;
        this.bossFlash = 0;
        this.announceBoss(beh.label ? ('BOSS — ' + beh.label) : 'BOSS INCOMING');
    },

    announceBoss(text) {
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice(text);
        }
    },

    /** Faction movement doctrine — runs every boss tick. */
    updateBossMovement(e, dt) {
        const beh = this.bossBehaviorFor(e);
        const style = beh.style || 'patrol';
        e.bossMoveTimer = (e.bossMoveTimer || 0) + dt;

        let px = null;
        if (typeof playerManager !== 'undefined' && playerManager.getPosition) {
            const p = playerManager.getPosition();
            if (p) px = p.x + (p.width || 0) / 2;
        }
        const track = beh.trackPlayer != null ? beh.trackPlayer : 0;
        if (px != null && track > 0 && !e.bossSpecial) {
            const cx = e.x + e.width / 2;
            if (Math.abs(px - cx) > 8) {
                e.speed = Math.sign(px - cx) * Math.abs(e.speed || e.bossBaseSpeed || 0.4);
                // Soft pull toward player X without overriding bounce physics.
                e.x += Math.sign(px - cx) * track * 0.35 * (dt / 16.67);
            }
        }

        if (e.bossGridResume != null) {
            e.bossGridResume -= dt;
            if (e.bossGridResume <= 0) {
                e.bossGridResume = null;
                e.verticalSpeed = Math.sign(Math.random() - 0.5)
                    * e.bossBaseVertical * (beh.verticalMul || 1);
            }
        }

        if (style === 'erratic' && e.bossMoveTimer > 700) {
            e.bossMoveTimer = 0;
            if (Math.random() < 0.45) e.speed = -e.speed;
            if (Math.random() < 0.35) e.verticalSpeed = -e.verticalSpeed;
            const burst = 1 + Math.random() * 0.55;
            e.speed = Math.sign(e.speed || 1) * e.bossBaseSpeed * (beh.speedMul || 1) * burst;
        } else if (style === 'grid' && e.bossMoveTimer > 1100) {
            e.bossMoveTimer = 0;
            // Mechanical lane-step: pause vertical, flip lane, resume after a beat.
            e.verticalSpeed = 0;
            e.speed = -Math.sign(e.speed || 1) * e.bossBaseSpeed * (beh.speedMul || 1);
            e.bossGridResume = 280;
        } else if (style === 'hunter' && e.bossMoveTimer > 900) {
            e.bossMoveTimer = 0;
            // Push lower into the lane while hunting.
            if (e.maxY != null) {
                e.y = Math.min(e.maxY, e.y + 4 + e.bossPhase * 2);
            }
            e.verticalSpeed = Math.abs(e.verticalSpeed || e.bossBaseVertical) * (Math.random() < 0.5 ? 1 : -1);
        } else if (style === 'patrol' && e.bossMoveTimer > 1600) {
            e.bossMoveTimer = 0;
            // Steady drill — keep speed magnitude locked.
            const mag = e.bossBaseSpeed * (beh.speedMul || 1) * (1 + 0.12 * (e.bossPhase - 1));
            e.speed = Math.sign(e.speed || 1) * mag;
            e.verticalSpeed = Math.sign(e.verticalSpeed || 1) * mag * 0.45;
        }
    },

    /** Keeps bosses lively: minimum cruise speed, no sitting on a wall / in a corner. */
    bossAntiStuck(e, dt) {
        const MIN_H = 1.1;
        const MIN_V = 0.55;
        const g = typeof game !== 'undefined' ? game : null;
        const cw = (g && (g.internalWidth || g.baseWidth || g.width)) || 200;
        const minY = e.minY != null ? e.minY : 0;
        const maxY = e.maxY != null ? e.maxY : minY;
        // Slow doctrines / low-speed levels never drop below a readable cruise speed.
        if (!e.bossSpecial) {
            if (Math.abs(e.speed || 0) < MIN_H) e.speed = (Math.sign(e.speed) || 1) * MIN_H;
            if (maxY - minY > 8 && Math.abs(e.verticalSpeed || 0) < MIN_V) {
                e.verticalSpeed = (Math.sign(e.verticalSpeed) || 1) * MIN_V;
            }
        }
        // Edge guard: heading into a wall within the last stretch -> turn back early.
        const edge = Math.max(14, cw * 0.06);
        if (!e.bossSpecial) {
            if (e.x < edge && e.speed < 0) e.speed = Math.abs(e.speed);
            else if (e.x > cw - e.width - edge && e.speed > 0) e.speed = -Math.abs(e.speed);
        }
        // Stuck watch: barely moved over ~1.2 s -> shove toward the open middle.
        e.bossStuckT = (e.bossStuckT || 0) + dt;
        if (e.bossStuckT >= 600) {
            e.bossStuckT = 0;
            const last = e.bossStuckPos;
            e.bossStuckPos = { x: e.x, y: e.y };
            if (last && !e.bossSpecial && Math.hypot(e.x - last.x, e.y - last.y) < 6) {
                e.bossStuckN = (e.bossStuckN || 0) + 1;
                const cx = e.x + e.width / 2;
                const toMid = Math.sign(cw / 2 - cx) || 1;
                e.speed = toMid * Math.max(Math.abs(e.speed || 0), MIN_H * 1.4);
                e.x += toMid * Math.min(16, 6 + e.bossStuckN * 3);
                const midY = (minY + maxY) / 2;
                e.verticalSpeed = (Math.sign(midY - e.y) || 1) * Math.max(Math.abs(e.verticalSpeed || 0), MIN_V * 1.4);
                e.y += Math.sign(midY - e.y) * Math.min(12, 4 + e.bossStuckN * 2);
            } else if (last) {
                e.bossStuckN = 0;
            }
        }
    },

    updateBoss(deltaTime, gameState) {
        const e = this.enemy;
        if (!e || !e.isBoss || this.exploding) return;
        const dt = Math.max(0, Number(deltaTime) || 16.67);
        if (this.bossFlash > 0) this.bossFlash = Math.max(0, this.bossFlash - dt);

        // Phases at 66% / 33% health.
        const ratio = this.maxHealth > 0 ? this.health / this.maxHealth : 1;
        const phase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
        if (phase > e.bossPhase) this.enterBossPhase(phase, gameState);

        this.updateBossMovement(e, dt);
        this.bossAntiStuck(e, dt);

        // Active special (dive / blink / salvo delay) takes the tick.
        if (e.bossSpecial) {
            this.tickBossSpecial(e, dt);
            return;
        }

        // Sweep in progress: one shot per tick along an arc.
        if (e.bossSweep) {
            const s = e.bossSweep;
            const kit = this.bossWeaponKitFor(e);
            s.timer -= dt;
            while (s.timer <= 0 && s.left > 0) {
                const t = 1 - s.left / s.total;
                this.bossFire(e, [s.from + (s.to - s.from) * t], 1.6 + e.bossPhase * 0.2, kit.sweep);
                s.left--;
                s.timer += s.step;
            }
            if (s.left <= 0) e.bossSweep = null;
            return;
        }

        e.bossAttackTimer -= dt;
        if (e.bossAttackTimer > 0) return;
        const beh = this.bossBehaviorFor(e);
        const rate = Math.max(0.45, Number(e.attackRateMul) || 1);
        const interval = [3200, 2400, 1700][e.bossPhase - 1];
        const iMul = beh.intervalMul != null ? beh.intervalMul : 1;
        e.bossAttackTimer = (interval / Math.sqrt(e.bossTierMul || 1) / rate * iMul)
            * (0.85 + Math.random() * 0.3);

        const kit = this.bossWeaponKitFor(e);
        const seq = (beh.patterns && beh.patterns.length) ? beh.patterns : ['fan', 'aimed', 'sweep'];
        const pattern = seq[e.bossPattern++ % seq.length];
        this.runBossPattern(e, pattern, kit);
    },

    runBossPattern(e, pattern, kit) {
        const id = String(pattern || 'fan');
        if (id === 'fan') this.bossFan(e, kit.fan);
        else if (id === 'aimed') this.bossAimed(e, kit.aimed);
        else if (id === 'sweep') this.bossStartSweep(e, kit.sweep);
        else if (id === 'barrage') this.bossBarrage(e, kit);
        else if (id === 'scatter') this.bossScatter(e, kit);
        else if (id === 'dive') this.bossStartDive(e, kit);
        else if (id === 'salvo') this.bossStartSalvo(e, kit);
        else if (id === 'ring') this.bossRing(e, kit);
        else if (id === 'blink') this.bossStartBlink(e, kit);
        else this.bossFan(e, kit.fan);
    },

    enterBossPhase(phase, gameState) {
        const e = this.enemy;
        const beh = this.bossBehaviorFor(e);
        e.bossPhase = phase;
        this.bossFlash = 450;
        const pMul = beh.phaseSpeedMul != null ? beh.phaseSpeedMul : 1.3;
        const sp = e.bossBaseSpeed * (beh.speedMul || 1) * (1 + (pMul - 1) * (phase - 1) / 2);
        e.speed = Math.sign(e.speed || 1) * sp;
        e.verticalSpeed = Math.sign(e.verticalSpeed || 1)
            * e.bossBaseVertical * (beh.verticalMul || 1) * (1 + 0.2 * (phase - 1));
        e.bossAttackTimer = 500;
        const tag = beh.label || 'BOSS';
        this.announceBoss(phase === 3 ? (tag + ' ENRAGED') : (tag + ' PHASE ' + phase));
        if (typeof explosionSystem !== 'undefined' && explosionSystem.play) {
            try { explosionSystem.play('small_pop', e.x + e.width / 2, e.y + e.height / 2); } catch (err) { /* optional fx */ }
        }
        // Escorts scaled by faction doctrine (machine floods, kronax fights alone).
        const escortMul = beh.escortMul != null ? beh.escortMul : 1;
        const escorts = Math.max(0, Math.round((phase - 1) * escortMul));
        const cap = this.sideEnemyCap;
        this.sideEnemyCap = Math.max(cap, this.sideEnemies.length + escorts);
        for (let i = 0; i < escorts; i++) this.spawnSideEnemy(gameState || (typeof game !== 'undefined' ? game : null));
        this.sideEnemyCap = Math.max(cap, 3, this.sideEnemies.length);

        // Faction phase flourish.
        const kit = this.bossWeaponKitFor(e);
        if (phase === 3) {
            if (beh.style === 'blink') this.bossRing(e, kit);
            else if (beh.style === 'hunter') this.bossStartDive(e, kit);
            else if (beh.style === 'grid') this.bossStartSalvo(e, kit);
            else if (beh.style === 'erratic') this.bossScatter(e, kit);
            else this.bossBarrage(e, kit);
        }
    },

    tickBossSpecial(e, dt) {
        const s = e.bossSpecial;
        if (!s) return;
        s.timer -= dt;
        if (s.kind === 'barrage') {
            if (s.timer <= 0) {
                const kit = s.kit || this.bossWeaponKitFor(e);
                this.bossFan(e, kit.fan || 'laser');
                e.bossSpecial = null;
                e.bossAttackTimer = 350;
            }
        } else if (s.kind === 'dive') {
            // Surge toward player X while dropping; fire claw fan on impact.
            if (typeof playerManager !== 'undefined' && playerManager.getPosition) {
                const p = playerManager.getPosition();
                if (p) {
                    const px = p.x + (p.width || 0) / 2;
                    const cx = e.x + e.width / 2;
                    e.x += Math.sign(px - cx) * 1.8 * (dt / 16.67);
                }
            }
            e.y += 1.1 * (dt / 16.67);
            if (s.timer <= 0) {
                this.bossFan(e, s.weapon || 'claw_beam');
                e.bossSpecial = null;
                e.bossAttackTimer = 400;
            }
        } else if (s.kind === 'blink') {
            if (s.timer <= 0) {
                const host = (typeof game !== 'undefined' && game) ? game : null;
                const W = host && (host.internalWidth || host.baseWidth || host.width) || 200;
                e.x = Math.max(0, Math.min(W - e.width, Math.random() * (W - e.width)));
                e.y = Math.max(e.minY || 20, Math.min(e.maxY || 80, (e.minY || 20) + Math.random() * 30));
                this.bossRing(e, s.kit || this.bossWeaponKitFor(e));
                e.bossSpecial = null;
                e.bossAttackTimer = 500;
                this.bossFlash = 280;
            }
        } else if (s.kind === 'salvo') {
            s.pulse = (s.pulse || 0) - dt;
            if (s.pulse <= 0 && s.left > 0) {
                const kit = s.kit || this.bossWeaponKitFor(e);
                const cols = 3 + e.bossPhase;
                const angles = [];
                for (let i = 0; i < cols; i++) {
                    angles.push((i - (cols - 1) / 2) * 0.18 + (Math.random() - 0.5) * 0.04);
                }
                this.bossFire(e, angles, 0.9 + e.bossPhase * 0.1, kit.fan || 'missile');
                s.left--;
                s.pulse = 140;
            }
            if (s.left <= 0 && s.timer <= 0) {
                e.bossSpecial = null;
                e.bossAttackTimer = 600;
            }
        } else {
            e.bossSpecial = null;
        }
    },

    /** Terran: stacked pierce + laser volley. */
    bossBarrage(e, kit) {
        this.bossAimed(e, kit.aimed || 'pierce');
        e.bossSpecial = {
            kind: 'barrage',
            timer: 220,
            kit: kit
        };
    },

    /** Pirate: chaotic shotgun spray. */
    bossScatter(e, kit) {
        const id = String((kit && kit.fan) || 'spread');
        const n = 5 + e.bossPhase * 2;
        const angles = [];
        for (let i = 0; i < n; i++) angles.push((Math.random() - 0.5) * 1.4);
        this.bossFire(e, angles, 1.2 + e.bossPhase * 0.15, id);
    },

    /** Kronax: dive then claw fan. */
    bossStartDive(e, kit) {
        e.bossSpecial = {
            kind: 'dive',
            timer: 420,
            weapon: (kit && kit.fan) || 'claw_beam'
        };
        e.speed = Math.sign(e.speed || 1) * e.bossBaseSpeed * 1.8;
    },

    /** Machine: delayed missile grid. */
    bossStartSalvo(e, kit) {
        e.bossSpecial = {
            kind: 'salvo',
            timer: 520 + e.bossPhase * 80,
            pulse: 0,
            left: 2 + e.bossPhase,
            kit: kit
        };
        this.bossFlash = 200;
    },

    /** Voidborn: circular nova/wave ring. */
    bossRing(e, kit) {
        const id = String((kit && (kit.aimed || kit.fan)) || 'nova');
        const n = 8 + e.bossPhase * 2;
        const angles = [];
        for (let i = 0; i < n; i++) {
            // Map ring to downward-ish cone with wrap (atan-style boss angles).
            angles.push(-1.1 + (2.2 * i) / (n - 1));
        }
        this.bossFire(e, angles, 1.05 + e.bossPhase * 0.12, id);
    },

    /** Voidborn: rift jump then ring. */
    bossStartBlink(e, kit) {
        e.bossSpecial = { kind: 'blink', timer: 280, kit: kit };
        this.bossFlash = 320;
    },

    /** Fan of bullets straight down, wider each phase — faction fan weapon. */
    bossFan(e, weaponId) {
        const id = String(weaponId || 'spread');
        const n = id === 'missile' || id === 'plasma' ? 2 + e.bossPhase
            : (id === 'wave' || id === 'ion' ? 4 + e.bossPhase : 3 + e.bossPhase);
        const spread = id === 'burst' || id === 'spike_burst' ? 0.32
            : (id === 'pierce' || id === 'claw_beam' ? 0.14 : 0.22);
        const angles = [];
        for (let i = 0; i < n; i++) angles.push((i - (n - 1) / 2) * spread);
        this.bossFire(e, angles, 1.4 + e.bossPhase * 0.15, id);
    },

    /** Tight volley aimed at the player — faction aimed weapon. */
    bossAimed(e, weaponId) {
        const id = String(weaponId || 'burst');
        let aim = 0;
        if (typeof playerManager !== 'undefined' && playerManager.getPosition) {
            const p = playerManager.getPosition();
            if (p) {
                const dx = (p.x + (p.width || 0) / 2) - (e.x + e.width / 2);
                const dy = (p.y + (p.height || 0) / 2) - (e.y + e.height);
                aim = Math.atan2(dx, Math.max(8, dy));
            }
        }
        const n = id === 'missile' || id === 'plasma' ? Math.max(1, e.bossPhase)
            : (id === 'pierce' || id === 'claw_beam' ? 1 + e.bossPhase : 1 + e.bossPhase);
        const gap = id === 'pierce' || id === 'claw_beam' ? 0.05 : 0.08;
        const angles = [];
        for (let i = 0; i < n; i++) angles.push(aim + (i - (n - 1) / 2) * gap);
        this.bossFire(e, angles, 2.2 + e.bossPhase * 0.25, id);
    },

    bossStartSweep(e) {
        const beh = this.bossBehaviorFor(e);
        const arc = beh.sweepArc != null ? beh.sweepArc : 0.8;
        const stepMul = beh.sweepStepMul != null ? beh.sweepStepMul : 1;
        const total = 5 + e.bossPhase * 2;
        const dir = Math.random() < 0.5 ? 1 : -1;
        e.bossSweep = {
            from: -arc * dir,
            to: arc * dir,
            total,
            left: total,
            step: Math.max(40, (90 - e.bossPhase * 15) * stepMul),
            timer: 0
        };
    },

    bossFire(e, angles, speed, weaponId) {
        if (typeof bulletManager === 'undefined') return;
        const list = bulletManager.getEnemyBullets();
        const id = String(weaponId || (e && e.weaponId) || 'spread');
        const shot = BOSS_WEAPON_SHOT[id] || BOSS_WEAPON_SHOT.spread;
        const sizeMul = (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getShotSizeMul)
            ? uiAppearanceManager.getShotSizeMul('boss') : 1;
        const sw = Math.max(1, shot.w * sizeMul);
        const sh = Math.max(3, shot.h * sizeMul);
        let color = '#808080';
        if (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeaponUiColor) {
            color = weaponConfigManager.getWeaponUiColor(id) || color;
        }
        const dmgBase = id === 'missile' || id === 'plasma' ? 8
            : (id === 'pierce' || id === 'claw_beam' ? 7 : 5);
        const dmg = Math.max(1, Math.round(dmgBase * (e.damageMul != null ? e.damageMul : 1)));
        const x = e.x + e.width / 2;
        const y = e.y + e.height * 0.85;
        const spd = speed * (shot.spd || 1);
        angles.forEach((a) => {
            if (list.length >= BOSS_MAX_BULLETS) return;
            list.push({
                x: x - sw / 2, y,
                width: sw, height: sh,
                speed: spd, damage: dmg, angle: a,
                color: color, type: shot.type,
                weaponId: id, isEnemyShot: true, isBossShot: true,
                _sweepDx: 0, _sweepDy: 0,
                lightRadius: shot.light * Math.max(0.7, Math.sqrt(sizeMul)),
                lightIntensity: 1.15, lightColor: color
            });
        });
        if (typeof soundManager !== 'undefined' && soundManager.playEnemyShoot) {
            soundManager.playEnemyShoot(id);
        }
    },

    /** Boss HP bar along the top of the play field. */
    renderBossBar(ctx, width) {
        const e = this.enemy;
        if (!e || !e.isBoss || this.exploding || !(this.maxHealth > 0)) return;
        const W = width || 240;
        const bw = Math.round(W * 0.7);
        const x = Math.round((W - bw) / 2);
        const y = 6;
        const ratio = Math.max(0, Math.min(1, this.health / this.maxHealth));
        ctx.save();
        ctx.fillStyle = '#05060a';
        ctx.fillRect(x - 1, y - 1, bw + 2, 6);
        ctx.fillStyle = '#3a1016';
        ctx.fillRect(x, y, bw, 4);
        const phaseCol = ['#e0484e', '#ff8a3a', '#ff3a8a'][Math.max(0, (e.bossPhase || 1) - 1)];
        ctx.fillStyle = this.bossFlash > 0 && Math.floor(this.bossFlash / 60) % 2 ? '#ffffff' : phaseCol;
        ctx.fillRect(x, y, Math.round(bw * ratio), 4);
        // Phase thresholds.
        ctx.fillStyle = '#05060a';
        ctx.fillRect(x + Math.round(bw * 0.33), y, 1, 4);
        ctx.fillRect(x + Math.round(bw * 0.66), y, 1, 4);

        // Shield energy: thin cyan strip above the health bar while the boss has one.
        if (this.shieldMax > 0) {
            const shRatio = Math.max(0, Math.min(1, this.shield / this.shieldMax));
            const sy = y - 4;
            ctx.fillStyle = '#05060a';
            ctx.fillRect(x - 1, sy - 1, bw + 2, 4);
            ctx.fillStyle = '#0a2630';
            ctx.fillRect(x, sy, bw, 2);
            ctx.fillStyle = shRatio > 0 ? '#4ad8ff' : '#1a3a44';
            ctx.fillRect(x, sy, Math.round(bw * shRatio), 2);
        }
        ctx.restore();
    },
});
