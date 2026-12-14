"use strict";

// Supply crates: drift in now and then, break open when shot and drop a
// temporary power-up (stronger, bigger shots for a few seconds).
const CRATE_INTERVAL_MIN = 18000;
const CRATE_INTERVAL_MAX = 28000;
const CRATE_SIZE = 12;
const POWER_SHOT_MS = 12000;
const POWER_SHOT_DAMAGE = 1.6;
const POWER_SHOT_SIZE = 1.3;
const OVERCHARGE_DAMAGE = 2.0;
const OVERCHARGE_SIZE = 1.15;
const FOCUS_DAMAGE = 1.35;
const FOCUS_SIZE = 1.55;
const RAPID_FIRE_MUL = 0.6;      // cooldown × (fires ~1.7× as fast)
const SPRAY_MUL = 0.48;          // cooldown × (fires ~2.1× as fast)
const BARRIER_DAMAGE_MUL = 0.5;  // damage taken ×
const AEGIS_DAMAGE_MUL = 0.7;    // damage taken ×
const SPEED_BOOST_MUL = 1.45;    // move speed ×
const TURBO_MUL = 1.25;          // move speed ×
const FREEZE_SLOW_MUL = 0.4;     // freeze trap: crawl, do not lock
const MAGNET_RADIUS_MUL = 1.8;   // collect radius ×
const MAGNET_BONUS = 3;          // extra magnet strength
const SCRAPPER_RADIUS_MUL = 1.35;
const SCRAPPER_MAGNET_BONUS = 2;
const DOUBLE_LOOT_MUL = 2;       // resource yield ×
const SCRAPPER_LOOT_MUL = 1.5;
const REPAIR_PER_SEC = 0.04;     // share of max hull healed per second
const STIM_PER_SEC = 0.025;
const STIM_BURST = 0.2;          // share of max hull healed on pickup

/**
 * Temporary power-ups a crate can drop. Each has its own colour, silhouette
 * (diamond / hexagon / circle / square) and glyph so they read apart at a glance.
 */
const POWER_UPS = {
    power_shot:  { label: 'POWER SHOT',  ms: POWER_SHOT_MS, color: '#ffcf3a', light: '#fff2a8', shape: 'diamond', glyph: 'arrow' },
    rapid_fire:  { label: 'RAPID FIRE',  ms: 10000, color: '#3ad8ff', light: '#c8f6ff', shape: 'hex', glyph: 'chevrons' },
    barrier:     { label: 'BARRIER',     ms: 10000, color: '#5cff7a', light: '#d4ffdc', shape: 'circle', glyph: 'cross' },
    speed_boost: { label: 'AFTERBURNER', ms: 9000,  color: '#ff8a3a', light: '#ffd8b8', shape: 'triangle', glyph: 'chevrons' },
    magnet:      { label: 'MAGNET',      ms: 12000, color: '#ff5ce0', light: '#ffd0f6', shape: 'square', glyph: 'magnet' },
    double_loot: { label: 'DOUBLE LOOT', ms: 15000, color: '#c49a4a', light: '#f0dca8', shape: 'hex', glyph: 'dots' },
    repair:      { label: 'REPAIR',      ms: 8000,  color: '#ff4a6a', light: '#ffc8d2', shape: 'circle', glyph: 'dots' },
    overcharge:  { label: 'OVERCHARGE',  ms: 9000,  color: '#ff3a3a', light: '#ffb0b0', shape: 'diamond', glyph: 'cross' },
    focus:       { label: 'FOCUS BEAM',  ms: 10000, color: '#a78bfa', light: '#e4d4ff', shape: 'triangle', glyph: 'arrow' },
    spray:       { label: 'SPRAY FIRE',  ms: 9000,  color: '#5ad0ff', light: '#d0f4ff', shape: 'hex', glyph: 'chevrons' },
    aegis:       { label: 'AEGIS',       ms: 11000, color: '#7ec8ff', light: '#d8ecff', shape: 'circle', glyph: 'cross' },
    turbo:       { label: 'TURBO',       ms: 8000,  color: '#ffb347', light: '#ffe0b0', shape: 'triangle', glyph: 'chevrons' },
    scrapper:    { label: 'SCRAPPER',    ms: 14000, color: '#d4a574', light: '#f0e0c8', shape: 'square', glyph: 'magnet' },
    stim:        { label: 'STIM PACK',   ms: 7000,  color: '#ff6b9d', light: '#ffd0e0', shape: 'circle', glyph: 'dots' }
};
const POWER_UP_IDS = Object.keys(POWER_UPS);
const PERK_EFFECT_TEXT = {
    power_shot: 'SCHUSS · Schaden +60%, Größe +30%', rapid_fire: 'WAFFE · Feuerrate +67%',
    barrier: 'SCHILD · Schaden −50%', speed_boost: 'ANTRIEB · Tempo +45%',
    magnet: 'PICKUPS · Radius +80%', double_loot: 'RESSOURCEN · Ertrag ×2',
    repair: 'HÜLLE · +4%/s', overcharge: 'SCHUSS · Schaden ×2, Größe +15%',
    focus: 'SCHUSS · Schaden +35%, Größe +55%', spray: 'WAFFE · Feuerrate +108%',
    aegis: 'SCHILD · Schaden −30%', turbo: 'ANTRIEB · Tempo +25%',
    scrapper: 'PICKUPS · Radius +35%, Ertrag +50%', stim: 'HÜLLE · +20% sofort, +2,5%/s',
    freeze: 'ANTRIEB · Tempo −60%'
};
const ABILITY_EFFECT_TEXT = {
    hull_patch: 'HÜLLE · +20% sofort', bullet_wipe: 'GEGNERISCHE SCHÜSSE · entfernen',
    aegis_dome: 'SCHILD · 4s Schaden −30%', nova_blast: 'GEGNER · Schüsse weg, Boss −30%'
};
const AMMO_DROP_MS = [14000, 22000]; // while a weapon runs low, a box also drifts in on its own
const AMMO_LOW_SHARE = 0.25;
// Vector icons of the current UI style for the pickups in the field (power-ups and F abilities).
const PERK_ICONS = {
    power_shot: 'statDamage', rapid_fire: 'agBatch', barrier: 'statShield', speed_boost: 'statSpeed', magnet: 'navTarget',
    double_loot: 'resCredits', repair: 'navWrench', overcharge: 'navBolt', focus: 'navCrosshair', spray: 'statWeapon',
    aegis: 'navShield', turbo: 'navRocket', scrapper: 'resScrap', stim: 'navHeart',
    hull_patch: 'statHealth', bullet_wipe: 'agTrash', aegis_dome: 'menuDefense', nova_blast: 'navStar'
};

/**
 * Special abilities (key F): picked up as temporary perks and used a limited
 * number of times — charges depend on rarity (common 3, uncommon 2, rare 1).
 */
const ABILITY_RARITY = {
    common:   { charges: 3, weight: 55, label: 'COMMON' },
    uncommon: { charges: 2, weight: 30, label: 'UNCOMMON' },
    rare:     { charges: 1, weight: 15, label: 'RARE' }
};
const ABILITY_DEFS = {
    hull_patch:  { label: 'HULL PATCH',  rarity: 'common',   color: '#ff4a6a', light: '#ffc8d2', shape: 'circle',  glyph: 'cross' },
    bullet_wipe: { label: 'BULLET WIPE', rarity: 'common',   color: '#5ad0ff', light: '#d0f4ff', shape: 'hex',     glyph: 'dots' },
    aegis_dome:  { label: 'AEGIS DOME',  rarity: 'uncommon', color: '#7ec8ff', light: '#d8ecff', shape: 'circle',  glyph: 'cross' },
    nova_blast:  { label: 'NOVA BLAST',  rarity: 'rare',     color: '#ffcf3a', light: '#fff2a8', shape: 'diamond', glyph: 'arrow' }
};
const ABILITY_IDS = Object.keys(ABILITY_DEFS);
const PERK_STOCK_MAX = 3;
const WEAPON_STOCK_MAX = 4;
function pickAbilityId() {
    const bag = [];
    ABILITY_IDS.forEach((id) => {
        const w = ABILITY_RARITY[ABILITY_DEFS[id].rarity].weight;
        for (let i = 0; i < w; i++) bag.push(id);
    });
    return bag[Math.floor(Math.random() * bag.length)];
}

/**
 * Fake crates / perks. Drawn as obviously harmful red warning triangles. BOMB blasts on contact (shooting the crate disarms it).
 * FREEZE only slows the ship — guns stay free.
 */
const FAKE_CRATE_CHANCE = 0.25;  // share of drifting supply crates that are fake
const TRAP_BLAST_RADIUS = 36;
const TRAP_BLAST_DAMAGE = 0.2;   // share of max hull at the centre
const TRAP_FREEZE_MS = 2200;
const TRAP_IDS = ['bomb', 'freeze'];
const TRAP_WARN = '#ff2a2a';

function pickTrap() {
    return TRAP_IDS[Math.floor(Math.random() * TRAP_IDS.length)];
}

extendClass(ObstacleManager, {
    /** Called every frame from update(): spawn a crate on a timer. */
    updateCrates(deltaTime, gameState) {
        // Ammo supply also in boss fights: without it an empty gun could never come back.
        if (typeof pickupManager !== 'undefined' && pickupManager.updateAmmoSupply) pickupManager.updateAmmoSupply(deltaTime, gameState);
        const level = this.getCurrentLevel();
        if (level && level.isBoss) return;
        if (this.crateTimer == null) this.crateTimer = this.nextCrateDelay() * 0.5;
        this.crateTimer -= Math.max(0, Number(deltaTime) || 16.67);
        if (this.crateTimer > 0) return;
        this.crateTimer = this.nextCrateDelay();
        const set = this.obstacleGlobal('crate');
        if (set.enabled === false) return;
        const fake = set.fake != null ? set.fake / 100 : FAKE_CRATE_CHANCE;
        this.spawnCrate(gameState, Math.random() < fake ? { trap: pickTrap() } : null);
    },

    /** Enemy wreck sheds a fake crate at (x, y) that drifts with the field. */
    spawnFakeCrate(x, y) {
        this.spawnCrate(null, { trap: pickTrap(), x: x - CRATE_SIZE / 2, y: y - CRATE_SIZE / 2 });
    },

    nextCrateDelay() {
        const set = this.obstacleGlobal('crate');
        const min = set.minSec != null ? set.minSec * 1000 : CRATE_INTERVAL_MIN;
        const max = set.maxSec != null ? set.maxSec * 1000 : CRATE_INTERVAL_MAX;
        return min + Math.random() * Math.max(0, max - min);
    },

    spawnCrate(gameState, opts) {
        const o = opts || {};
        const W = (gameState && gameState.width) || 240;
        let x = W * (0.25 + Math.random() * 0.5);
        // Keep it inside the canyon passage.
        const walls = this.terrainWallsAtY ? this.terrainWallsAtY(0, W) : null;
        if (walls) x = walls.left + 6 + Math.random() * Math.max(1, walls.right - walls.left - 12 - CRATE_SIZE);
        const scroll = this.isScrollStage();
        const placed = o.x != null && o.y != null;
        this.obstacles.push({
            trap: o.trap || null,
            x: placed ? o.x : (scroll ? x : -CRATE_SIZE - 2),
            y: placed ? o.y : (scroll ? -CRATE_SIZE - 2 : ((gameState && gameState.height) || 300) * (0.3 + Math.random() * 0.3)),
            width: CRATE_SIZE,
            height: CRATE_SIZE,
            horizontalSpeed: scroll ? (Math.random() - 0.5) * 0.15 : 0.6,
            verticalSpeed: scroll ? this.scrollSpeed() * 0.8 : 0.05,
            rotation: 0,
            rotationSpeed: 0,
            type: 'crate',
            kind: 'crate',
            isCrate: true,
            color: '#c9a45a',
            health: 3,
            maxHealth: 3,
            isDestructible: true,
            reflectsShots: false,
            isFog: false,
            fragmentOnDestroy: false,
            fragmentCount: 0,
            fragmentGeneration: 0,
            collisionDamage: 5,
            opticalMode: 'none',
            explosionId: 'small_pop',
            sprite: 'obstacle',
            opacity: 1,
            entering: !placed,
            age: 0
        });
    },

    /**
     * Shooting a crate disarms BOMB traps — opened crates never explode.
     * Touching an untouched bomb crate still blasts via spawnPowerUp.
     */
    disarmCrateBomb(o) {
        if (!o || !o.isCrate || o.trap !== 'bomb') return false;
        o.trap = null;
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice('BOMB DISARMED');
        }
        return true;
    },

    /** Pixel-art supply crate (baked once). */
    /** Accent colour for the hostile faction in this stage. */
    crateAccent() {
        let v = '';
        try {
            const level = this.getCurrentLevel ? this.getCurrentLevel() : null;
            const enemies = level && Array.isArray(level.enemies) ? level.enemies : [];
            // Use the enemy roster in this stage. The champion is not always
            // representative (transit stages can spawn several factions).
            const factionOf = (enemy) => {
                if (!enemy) return '';
                if (enemy.faction) return String(enemy.faction).toLowerCase();
                return typeof enemyConfigManager !== 'undefined' && enemyConfigManager.getDefaultFaction
                    ? String(enemyConfigManager.getDefaultFaction(enemy.type) || '').toLowerCase() : '';
            };
            const enemy = enemies.find((e) => e && e.type) || null;
            let faction = factionOf(enemy);
            if (!faction && level && typeof planetConfigManager !== 'undefined' && planetConfigManager.getHostileFactions) {
                const hostile = planetConfigManager.getHostileFactions(level.planetId || level.background);
                faction = hostile && hostile[0];
            }
            const style = faction && typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle
                ? factionShipStyles.getFactionStyle(faction) : null;
            v = style && (style.accent || style.hull) || '';
        } catch (e) { v = ''; }
        return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '#ffcf3a';
    },

    crateImage() {
        const accent = this.crateAccent();
        if (this._crateImg && this._crateAccent === accent) return this._crateImg;
        this._crateAccent = accent;
        const rgb = [1, 3, 5].map((i) => parseInt(accent.substr(i, 2), 16));
        const mix = (to, a) => '#' + rgb.map((c, i) => ('0' + Math.round(c + (to[i] - c) * a).toString(16)).slice(-2)).join('');
        const WHITE = [255, 255, 255], BLACK = [5, 6, 10];
        const rows = [
            'OOOOOOOOOO',
            'OLLLLLLLLO',
            'OLbbAAbbDO',
            'OLbAAbAYDO',
            'OLAAbAABDO',
            'OLAAABAYDO',
            'OLbAAbAYDO',
            'OLbbAAbbDO',
            'ODDDDDDDDO',
            'OOOOOOOOOO'
        ];
        const pal = { O: '#05060a', L: mix(WHITE, 0.45), b: mix(BLACK, 0.4), D: mix(BLACK, 0.7), A: accent, Y: mix(WHITE, 0.8) };
        const c = document.createElement('canvas');
        c.width = rows[0].length;
        c.height = rows.length;
        const x = c.getContext('2d');
        rows.forEach((row, py) => {
            for (let px = 0; px < row.length; px++) {
                x.fillStyle = pal[row[px]];
                x.fillRect(px, py, 1, 1);
            }
        });
        this._crateImg = c;
        return c;
    },

    drawTrapMark(ctx, cx, cy, size, t) {
        const blink = Math.floor(t / 180) % 2 === 0;
        const r = size * 0.8;
        ctx.save();
        ctx.globalAlpha = blink ? 0.5 : 0.25;
        ctx.fillStyle = TRAP_WARN;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = TRAP_WARN;
        ctx.lineWidth = Math.max(1, size * 0.1);
        ctx.beginPath();
        for (let i = 0; i <= 16; i++) {                              // spikes
            const a = i / 16 * Math.PI * 2 + t * 0.002, rr = r * (i % 2 ? 1.3 : 1);
            ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        ctx.stroke();
        // Warning triangle over the crate.
        const s = size * 0.62;
        ctx.fillStyle = blink ? '#ffd21f' : TRAP_WARN;
        ctx.strokeStyle = '#05060a';
        ctx.lineWidth = Math.max(1, size * 0.09);
        ctx.beginPath();
        ctx.moveTo(cx, cy - s);
        ctx.lineTo(cx + s, cy + s * 0.75);
        ctx.lineTo(cx - s, cy + s * 0.75);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        const bar = Math.max(1, Math.round(size * 0.14));
        ctx.fillStyle = '#05060a';
        ctx.fillRect(Math.round(cx - bar / 2), Math.round(cy - s * 0.45), bar, Math.round(s * 0.7));
        ctx.fillRect(Math.round(cx - bar / 2), Math.round(cy + s * 0.4), bar, bar);
        ctx.restore();
    },

    drawCrate(ctx, o) {
        const t = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        const cv = typeof window !== 'undefined' ? window.combatVoxels : null;
        const cell = cv && cv.cell ? cv.cell() : null;
        let x = o.x;
        let y = o.y;
        let w = o.width;
        let h = o.height;
        if (cell) {
            x = Math.round(x / cell) * cell;
            y = Math.round(y / cell) * cell;
            w = Math.max(cell, Math.round(w / cell) * cell);
            h = Math.max(cell, Math.round(h / cell) * cell);
        } else {
            x = Math.round(x);
            y = Math.round(y);
            // Soft pulsing glow so crates read as loot, not rocks.
            ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 0.006);
            ctx.fillStyle = this.crateAccent();
            ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
            ctx.globalAlpha = 1;
        }
        const box = typeof iconRenderer !== 'undefined' && iconRenderer.vectorIconImage
            ? iconRenderer.vectorIconImage('navBox', this.crateAccent()) : null;
        if (box) {
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(box, x - 1, y - 1, w + 2, h + 2);
        } else {
            ctx.drawImage(this.crateImage(), x, y, w, h);
        }
        // Fake crate: unmistakably dangerous — red wash, spiked ring and a big "!" sign.
        if (o.trap) this.drawTrapMark(ctx, x + w / 2, y + h / 2, Math.max(w, h), t);
        else if (typeof pickupManager !== 'undefined' && pickupManager.drawCollectMark) {
            ctx.globalCompositeOperation = 'destination-over';      // behind the crate art
            pickupManager.drawCollectMark(ctx, x + w / 2, y + h / 2, Math.max(w, h) * 0.75, this.crateAccent(), t);
        }
        ctx.restore();
    },
});

extendClass(PickupManager, {
    /**
     * Crate broke open: drop a random power-up at its centre. A BOMB crate
     * (untouched — usually from ramming) blows up instead; FREEZE drops a
     * disguised chill perk.
     */
    spawnPowerUp(o) {
        // Already detonated on shot contact — nothing left to drop.
        if (o && o._trapSpent) return;
        if (o && o.trap === 'bomb') {
            this.trapBlast(o.x + o.width / 2, o.y + o.height / 2);
            return;
        }
        // Crates hand out supply for the hold, more often when a gun is nearly out.
        const type = this.supplyType();
        if (!(o && o.trap) && type && Math.random() < (this.supplyNeed(type) <= AMMO_LOW_SHARE ? 0.7 : 0.3)) {
            this.spawnAmmoPickup(o.x + o.width / 2, o.y + o.height / 2, type);
            return;
        }
        if (!(o && o.trap) && Math.random() < 0.3) {
            this.spawnAbilityPickup(o.x + o.width / 2, o.y + o.height / 2);
            return;
        }
        const id = POWER_UP_IDS[Math.floor(Math.random() * POWER_UP_IDS.length)];
        this.pickups.push({
            id: id,
            powerUp: id,
            trap: (o && o.trap) || null,
            amount: 0,
            x: o.x + o.width / 2,
            y: o.y + o.height / 2,
            vx: (o.horizontalSpeed || 0) * 0.3,
            vy: (o.verticalSpeed || 0) * 0.3,
            age: 0,
            life: 12000,
            size: 10
        });
    },

    /** Fill share (0..1) the type is meant for: emptiest ammo weapon, or ship energy. */
    supplyNeed(type) {
        if (type === 'cell') {
            const pm = typeof playerManager !== 'undefined' ? playerManager : null;
            return pm && pm.maxEnergy > 0 ? pm.energy / pm.maxEnergy : 1;
        }
        const chamber = typeof profileManager !== 'undefined' && profileManager.ammoChamber ? profileManager.ammoChamber() : null;
        return chamber && chamber.max ? chamber.rounds / chamber.max : 1;
    },

    /** Supply types the mounted weapons can use and the hold still has room for. */
    supplyTypes() {
        const bm = typeof bulletManager !== 'undefined' ? bulletManager : null;
        if (!bm || !bm.getWeaponFirePositions || !bm.currentShipModel || !bm.currentShipModel.weaponConfig) return [];
        const slots = bm.getWeaponFirePositions(playerManager.getPosition()) || [];
        const types = [];
        if (slots.some((s) => bm.weaponAmmoMax(s.id) > 0)) types.push('ammo');
        if (slots.some((s) => !bm.weaponAmmoMax(s.id))) types.push('cell');
        return types.filter((t) => t === 'ammo'
            ? (profileManager.ammoChamber() || { rounds: 0, max: 0 }).rounds < VF_AMMO_CHAMBER_MAX
            : t === 'cell' || profileManager.countShipSupply(t) < VF_SUPPLY_SHIP_MAX);
    },

    supplyType() {
        const types = this.supplyTypes();
        return types[Math.floor(Math.random() * types.length)] || null;
    },

    spawnAmmoPickup(x, y, type) {
        this.pickups.push({ id: 'ammo', ammoBox: true, supply: type || 'ammo', amount: 0, x: x, y: y, vx: 0, vy: 0.6, age: 0, life: 14000, size: 10 });
    },

    updateAmmoSupply(deltaTime) {
        // Extra boxes only when a gun is low and the hold has nothing left for it.
        const low = this.pickups.some((p) => p.ammoBox) ? null : this.supplyTypes()
            .find((t) => t === 'ammo'
                ? (profileManager.ammoChamber() || { rounds: 0, max: 1 }).rounds / VF_AMMO_CHAMBER_MAX <= AMMO_LOW_SHARE
                : this.supplyNeed(t) <= AMMO_LOW_SHARE && !profileManager.countShipSupply(t));
        if (!low) { this.ammoTimer = null; return; }
        if (this.ammoTimer == null) this.ammoTimer = 4000;   // first box soon after running low
        this.ammoTimer -= Math.max(0, Number(deltaTime) || 16.67);
        if (this.ammoTimer > 0) return;
        this.ammoTimer = AMMO_DROP_MS[0] + Math.random() * (AMMO_DROP_MS[1] - AMMO_DROP_MS[0]);
        const pl = typeof playerManager !== 'undefined' && playerManager.getPosition ? playerManager.getPosition() : null;
        // Near the ship's column, so it can be reached between canyon walls.
        const x = pl ? pl.x + pl.width / 2 + (Math.random() - 0.5) * 60 : 120;
        this.spawnAmmoPickup(x, 16, low);
    },

    /** Collected box: into the hold; with a full hold it is used right away. */
    collectAmmo(p) {
        const type = (p && p.supply) || 'ammo';
        const def = VF_SUPPLY[type];
        // Energy cells charge the ship on the spot; ammo goes into the hold first.
        const stored = type !== 'cell' && profileManager.addShipSupply(type);
        if (!stored && typeof bulletManager !== 'undefined') bulletManager.applySupply(type);
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice(type === 'ammo' ? 'AMMO CHAMBER +' + Math.ceil(VF_AMMO_REFILL / 2)
                : type === 'cell' ? 'ENERGY CHARGED' : def.name + (stored ? ' +1' : ' · HOLD FULL, USED'), { color: def.color });
        }
        if (typeof soundManager !== 'undefined' && soundManager.playPowerUp) soundManager.playPowerUp();
    },

    /** Ammo box in the field: an olive crate with three rounds, dark outline and pulsing glow. */
    drawAmmoBox(ctx, x, y, type) {
        const t = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        x = Math.round(x);
        y = Math.round(y);
        const fill = (color, dx, dy, w, h) => { ctx.fillStyle = color; ctx.fillRect(x + dx, y + dy, w, h); };
        ctx.save();
        ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 0.008);
        fill(type === 'cell' ? '#4ac8ff' : '#ffd24a', -9, -9, 18, 18);
        ctx.globalAlpha = 1;
        fill('#05060a', -7, -7, 14, 14);
        if (type === 'cell') {
            fill('#1d4a6e', -4, -4, 8, 10);
            fill('#bfeaff', -2, -6, 4, 2);
            fill('#4ac8ff', 0, -3, 2, 3);
            fill('#4ac8ff', -2, 0, 4, 2);
            fill('#4ac8ff', -2, 2, 2, 3);
            ctx.restore();
            return;
        }
        fill('#6d7a3a', -6, -1, 12, 7);
        fill('#9aab55', -6, -1, 12, 1);
        [-4, -1, 2].forEach((dx) => {
            fill('#ffd24a', dx, -4, 2, 6);
            fill('#fff2a8', dx, -6, 2, 2);
        });
        ctx.restore();
    },

    /** Grants `id` (one of POWER_UPS) for `ms` milliseconds, e.g. an in-stage shop purchase. */
    grantPowerUp(id, ms) {
        if (!POWER_UPS[id]) return false;
        if (!this.powerUntil) this.powerUntil = {};
        const until = Date.now() + Math.max(1000, Number(ms) || POWER_UPS[id].ms);
        this.powerUntil[id] = Math.max(this.powerUntil[id] || 0, until);
        if (id === 'power_shot') this.powerShotUntil = this.powerUntil[id];
        return true;
    },

    /** Q / E / F stock belongs to the active ship and stays there until used up (profile.shipStock). */
    stockHome() {
        const pm = typeof profileManager !== 'undefined' ? profileManager : null;
        const profile = pm && pm.getActiveProfile && pm.getActiveProfile();
        const shipId = profile && pm.getActiveShipId();
        return shipId ? { profile: profile, shipId: shipId } : null;
    },
    loadStock() {
        const home = this.stockHome();
        const s = (home && home.profile.shipStock && home.profile.shipStock[home.shipId]) || {};
        const copy = (list) => (Array.isArray(list) ? list.map((x) => Object.assign({}, x)) : []);
        this.storedPerks = copy(s.perks);
        this.weaponStock = copy(s.weapons).filter((w, i, all) => all.findIndex((x) => x.id === w.id) === i);      // one gun per type
        this.abilityStock = copy(s.abilities);
        this._stockShip = home ? home.profile.id + '|' + home.shipId : null;
    },
    /** Load once per pilot and ship, so the shop sees the stock before the first stage. */
    syncStock() {
        const home = this.stockHome();
        if (home && this._stockShip !== home.profile.id + '|' + home.shipId) this.loadStock();
    },
    /** persist = false: only update the profile object (per shot); the next save writes it. */
    saveStock(persist) {
        const home = this.stockHome();
        if (!home) return;
        const temp = typeof bulletManager !== 'undefined' && bulletManager.tempWeapon;
        // A gun in use goes back with its remaining shots.
        const inUse = temp && temp.shotsLeft > 0 ? [{ id: bulletManager.currentWeapon, shots: temp.shotsLeft }] : [];
        if (!home.profile.shipStock) home.profile.shipStock = {};
        home.profile.shipStock[home.shipId] = {
            perks: (this.storedPerks || []).slice(),
            weapons: inUse.concat(this.weaponStock || []),
            abilities: (this.abilityStock || []).slice()
        };
        if (persist !== false) profileManager.save();
    },

    /** Weapon perks bought in the in-stage shop wait in stock until the player presses F. */
    WEAPON_PERK_IDS: ['power_shot', 'overcharge', 'focus', 'rapid_fire', 'spray'],
    isWeaponPerk(id) { return this.WEAPON_PERK_IDS.indexOf(id) !== -1; },
    storePerk(id, ms) {
        if (!POWER_UPS[id]) return false;
        this.syncStock();
        if (!this.storedPerks) this.storedPerks = [];
        this.storedPerks.push({ id: id, ms: Math.max(1000, Number(ms) || POWER_UPS[id].ms) });
        this.saveStock();
        return true;
    },
    getStoredPerks() { return this.storedPerks || []; },

    /** Drops a special-ability pickup (F slot) at x/y. */
    spawnAbilityPickup(x, y, abilityId) {
        const id = abilityId || pickAbilityId();
        this.pickups.push({
            id: id, abilityId: id, amount: 0, x: x, y: y,
            vx: (Math.random() - 0.5) * 0.8, vy: (Math.random() - 0.5) * 0.8,
            age: 0, life: 14000, size: 10
        });
    },

    /** Ability pickup collected: adds charges (by rarity) to the F stock. */
    collectAbility(p) {
        const def = ABILITY_DEFS[p.abilityId];
        if (!def) return false;
        this.syncStock();
        if (!this.abilityStock) this.abilityStock = [];
        const charges = ABILITY_RARITY[def.rarity].charges;
        const have = this.abilityStock.find((a) => a.id === p.abilityId);
        if (have) have.charges += charges;
        else this.abilityStock.push({ id: p.abilityId, charges: charges, max: charges });
        this.saveStock();
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice('[F] ' + def.label + ' x' + charges + ' · ' + ABILITY_RARITY[def.rarity].label, { color: def.color });
        }
        if (typeof graphicsManager !== 'undefined' && graphicsManager.createHitEffect) {
            graphicsManager.createHitEffect(p.x, p.y, 6, def.color);
        }
        if (typeof soundManager !== 'undefined' && soundManager.playPowerUp) soundManager.playPowerUp();
        return true;
    },
    getAbilityStock() { return this.abilityStock || []; },

    /** F key: uses one charge of the first stocked special ability. */
    useAbility() {
        this.syncStock();
        const st = this.getAbilityStock();
        if (!st.length) return false;
        const a = st[0];
        const def = ABILITY_DEFS[a.id];
        a.charges -= 1;
        if (a.charges <= 0) st.shift();
        this.saveStock();
        const wipe = () => {
            if (typeof bulletManager === 'undefined' || !bulletManager.enemyBullets) return;
            for (let i = bulletManager.enemyBullets.length - 1; i >= 0; i--) bulletManager.removeEnemyBullet(i);
        };
        const pl = (typeof playerManager !== 'undefined' && playerManager.getPosition) ? playerManager.getPosition() : null;
        if (a.id === 'hull_patch') {
            if (typeof playerManager !== 'undefined') {
                const maxHp = playerManager.getMaxHealth ? playerManager.getMaxHealth() : (playerManager.maxHealth || 100);
                if (playerManager.health != null) playerManager.health = Math.min(maxHp, playerManager.health + maxHp * 0.2);
            }
        } else if (a.id === 'bullet_wipe') {
            wipe();
        } else if (a.id === 'aegis_dome') {
            this.grantPowerUp('aegis', 4000);
        } else if (a.id === 'nova_blast') {
            wipe();
            if (typeof enemyManager !== 'undefined' && enemyManager.getEnemy && enemyManager.getEnemy()
                && !(enemyManager.isExploding && enemyManager.isExploding())) {
                enemyManager.takeDamage(Math.max(1, (enemyManager.maxHealth || 100) * 0.3));
            }
        }
        if (pl && typeof graphicsManager !== 'undefined' && graphicsManager.createHitEffect) {
            graphicsManager.createHitEffect(pl.x + pl.width / 2, pl.y + pl.height / 2, 12, def.color);
        }
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice(def.label + (a.charges > 0 ? ' · ' + a.charges + ' LEFT' : ' · USED UP'), { color: def.color });
        }
        if (typeof soundManager !== 'undefined' && soundManager.playPowerUp) soundManager.playPowerUp();
        return true;
    },

    /** Temp weapon picked up: only ONE gun per type. A second one of a type already held (in the stock or in use) refills it. */
    stockTempWeapon(weaponId, shots) {
        this.syncStock();
        if (!this.weaponStock) this.weaponStock = [];
        const n = Math.max(1, Math.round(Number(shots) || 1));
        const bm = typeof bulletManager !== 'undefined' ? bulletManager : null;
        if (bm && bm.tempWeapon && bm.currentWeapon === weaponId) {
            bm.tempWeapon.shotsLeft = Math.max(bm.tempWeapon.shotsLeft, n);
        } else {
            const have = this.weaponStock.find((w) => w.id === weaponId);
            if (have) have.shots = Math.max(have.shots, n);
            else {
                this.weaponStock.push({ id: weaponId, shots: n });
                if (this.weaponStock.length > WEAPON_STOCK_MAX) this.weaponStock.shift();
            }
        }
        this.saveStock();
        return true;
    },
    getWeaponStock() { return this.weaponStock || []; },
    /** E key: equips the next stocked temp weapon; a gun's own key (SHORTCUTS) equips that type (weaponId). */
    activateStockedWeapon(weaponId) {
        this.syncStock();
        if (!this.weaponStock || !this.weaponStock.length || typeof bulletManager === 'undefined') return false;
        const at = weaponId ? this.weaponStock.findIndex((w) => w.id === weaponId) : 0;
        if (at < 0) return false;
        const w = this.weaponStock[at];
        const prev = bulletManager.tempWeapon && bulletManager.tempWeapon.shotsLeft > 0 ? { id: bulletManager.currentWeapon, shots: bulletManager.tempWeapon.shotsLeft } : null;
        if (!bulletManager.equipTemporaryWeapon(w.id, w.shots)) return false;
        this.weaponStock.splice(at, 1);
        if (prev && prev.id !== w.id) this.weaponStock.push(prev);      // the gun that was in use goes back with its shots
        this.saveStock();
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice(String(w.id).toUpperCase() + ' · ' + w.shots + ' SHOTS');
        }
        if (typeof soundManager !== 'undefined' && soundManager.playPowerUp) soundManager.playPowerUp();
        return true;
    },
    /** Q key: starts the next stored perk for its duration. */
    activateStoredPerk() {
        this.syncStock();
        if (!this.storedPerks || !this.storedPerks.length) return false;
        const perk = this.storedPerks.shift();
        this.grantPowerUp(perk.id, perk.ms);
        this.saveStock();
        const def = POWER_UPS[perk.id];
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice(def.label + ' ' + Math.round(perk.ms / 1000) + 's' +
                (this.storedPerks.length ? ' · ' + this.storedPerks.length + ' LEFT' : ''), { color: def.color });
        }
        if (typeof soundManager !== 'undefined' && soundManager.playPowerUp) soundManager.playPowerUp();
        return true;
    },

    /** Returns true if the pickup was a power-up (handled here). */
    collectPowerUp(p) {
        if (p && p.abilityId) return this.collectAbility(p);
        if (!p || !p.powerUp) return false;
        if (p.trap) {
            this.triggerTrap(p);
            return true;
        }
        // Positive perks wait in the Q slot (use with Q); a full stock applies at once.
        if (POWER_UPS[p.powerUp] && this.getStoredPerks().length < PERK_STOCK_MAX) {
            this.storePerk(p.powerUp, POWER_UPS[p.powerUp].ms);
            if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
                levelInfoManager.showLootNotice('[Q] ' + POWER_UPS[p.powerUp].label, { color: POWER_UPS[p.powerUp].color });
            }
            if (typeof graphicsManager !== 'undefined' && graphicsManager.createHitEffect) {
                graphicsManager.createHitEffect(p.x, p.y, 6, POWER_UPS[p.powerUp].color);
            }
            if (typeof soundManager !== 'undefined' && soundManager.playPowerUp) soundManager.playPowerUp();
            return true;
        }
        const def = POWER_UPS[p.powerUp] || POWER_UPS.power_shot;
        const id = POWER_UPS[p.powerUp] ? p.powerUp : 'power_shot';
        if (!this.powerUntil) this.powerUntil = {};
        const now = Date.now();
        const prev = this.powerUntil[id];
        const cur = prev && prev > now ? prev : now;
        // Stacking extends the timer (capped at twice the base duration).
        this.powerUntil[id] = Math.min(now + def.ms * 2, cur + def.ms);
        if (id === 'power_shot') this.powerShotUntil = this.powerUntil[id];
        if (id === 'stim') this.applyStimBurst();
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice(def.label + ' ' + Math.round((this.powerUntil[id] - now) / 1000) + 's', { color: def.color });
        }
        if (typeof graphicsManager !== 'undefined' && graphicsManager.createHitEffect) {
            graphicsManager.createHitEffect(p.x, p.y, 6, def.color);
        }
        if (typeof soundManager !== 'undefined') {
            if (soundManager.playPowerUp) soundManager.playPowerUp();
            else if (soundManager.playReflect) soundManager.playReflect();
        }
        return true;
    },

    /** STIM PACK: instant hull burst on pickup. */
    applyStimBurst() {
        if (typeof playerManager === 'undefined') return;
        const maxHp = playerManager.getMaxHealth ? playerManager.getMaxHealth()
            : (playerManager.maxHealth || 100);
        const cur = playerManager.health != null ? playerManager.health
            : (playerManager.getHealth ? playerManager.getHealth() : 0);
        if (!(maxHp > 0) || !(cur > 0)) return;
        playerManager.health = Math.min(maxHp, cur + maxHp * STIM_BURST);
    },

    /** Fake perk picked up: spring its trap on the player. */
    triggerTrap(p) {
        if (p.trap === 'bomb') {
            this.trapBlast(p.x, p.y);
            return;
        }
        if (!this.powerUntil) this.powerUntil = {};
        this.powerUntil.freeze = Date.now() + TRAP_FREEZE_MS;
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice('FAKE! CHILLED');
        }
        if (typeof graphicsManager !== 'undefined' && graphicsManager.createHitEffect) {
            graphicsManager.createHitEffect(p.x, p.y, 8, '#9fdcff');
        }
        if (typeof soundManager !== 'undefined' && soundManager.playHurt) soundManager.playHurt();
    },

    /** Trap explosion: hull damage falls off with distance to the player. */
    trapBlast(x, y) {
        if (typeof explosionSystem !== 'undefined' && explosionSystem.play) {
            try { explosionSystem.play('small_pop', x, y, { width: TRAP_BLAST_RADIUS, height: TRAP_BLAST_RADIUS }); } catch (err) { /* optional fx */ }
        }
        if (typeof graphicsManager !== 'undefined' && graphicsManager.createHitEffect) {
            graphicsManager.createHitEffect(x, y, 10, TRAP_WARN);
        }
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice('FAKE! BOOM');
        }
        if (typeof playerManager === 'undefined' || !playerManager.getPosition) return;
        const pl = playerManager.getPosition();
        if (!pl) return;
        const dx = pl.x + pl.width / 2 - x;
        const dy = pl.y + pl.height / 2 - y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > TRAP_BLAST_RADIUS) return;
        const maxHp = playerManager.getMaxHealth ? playerManager.getMaxHealth() : 100;
        const dmg = maxHp * TRAP_BLAST_DAMAGE * (1 - 0.6 * dist / TRAP_BLAST_RADIUS);
        if (playerManager.takeDamage(dmg) && typeof game !== 'undefined') game.gameOver();
        if (typeof collisionManager !== 'undefined' && collisionManager.spawnPlayerHitFx) {
            collisionManager.spawnPlayerHitFx(x, y);
        }
        if (typeof soundManager !== 'undefined') {
            if (playerManager.hitSpark === 'shield' && soundManager.playShieldHit) soundManager.playShieldHit();
            else if (soundManager.playHurt) soundManager.playHurt();
        }
    },

    /** Active power-up state { left, total } or null. */
    getPowerUp(id) {
        const until = id === 'power_shot' ? this.powerShotUntil : (this.powerUntil && this.powerUntil[id]);
        const left = (until || 0) - Date.now();
        if (left <= 0) return null;
        return { left, total: id === 'freeze' ? TRAP_FREEZE_MS : POWER_UPS[id].ms };
    },

    /** FREEZE trap: ship is chilled (slow), not locked. */
    isFrozen() {
        return !!this.getPowerUp('freeze');
    },

    /** Move speed multiplier (AFTERBURNER / TURBO / FREEZE chill). */
    getMoveSpeedMul() {
        let mul = 1;
        if (this.getPowerUp('speed_boost')) mul *= SPEED_BOOST_MUL;
        if (this.getPowerUp('turbo')) mul *= TURBO_MUL;
        if (this.getPowerUp('freeze')) mul *= FREEZE_SLOW_MUL;
        return mul;
    },

    /** Hull healed per second (REPAIR / STIM). */
    getRepairPerSec(maxHealth) {
        let rate = 0;
        if (this.getPowerUp('repair')) rate += REPAIR_PER_SEC;
        if (this.getPowerUp('stim')) rate += STIM_PER_SEC;
        return (Number(maxHealth) || 0) * rate;
    },

    /** Applies MAGNET / SCRAPPER / DOUBLE LOOT to collect stats in place. */
    applyCollectPerks(stats) {
        if (this.getPowerUp('magnet')) {
            stats.radius *= MAGNET_RADIUS_MUL;
            stats.magnet += MAGNET_BONUS;
        }
        if (this.getPowerUp('scrapper')) {
            stats.radius *= SCRAPPER_RADIUS_MUL;
            stats.magnet += SCRAPPER_MAGNET_BONUS;
            stats.yieldMul *= SCRAPPER_LOOT_MUL;
        }
        if (this.getPowerUp('double_loot')) stats.yieldMul *= DOUBLE_LOOT_MUL;
        return stats;
    },

    /** Current shot multipliers from active power-ups. */
    getPowerShot() {
        let damage = 1;
        let size = 1;
        let left = 0;
        let total = POWER_SHOT_MS;
        if (this.getPowerUp('power_shot')) {
            damage *= POWER_SHOT_DAMAGE;
            size *= POWER_SHOT_SIZE;
            const s = this.getPowerUp('power_shot');
            left = Math.max(left, s.left);
            total = Math.max(total, s.total);
        }
        if (this.getPowerUp('overcharge')) {
            damage *= OVERCHARGE_DAMAGE;
            size *= OVERCHARGE_SIZE;
            const s = this.getPowerUp('overcharge');
            left = Math.max(left, s.left);
            total = Math.max(total, s.total);
        }
        if (this.getPowerUp('focus')) {
            damage *= FOCUS_DAMAGE;
            size *= FOCUS_SIZE;
            const s = this.getPowerUp('focus');
            left = Math.max(left, s.left);
            total = Math.max(total, s.total);
        }
        if (damage <= 1 && size <= 1) return null;
        return { left: left || 1, total, damage, size };
    },

    /** Weapon cooldown multiplier (RAPID FIRE / SPRAY). */
    getFireRateMul() {
        let mul = 1;
        if (this.getPowerUp('rapid_fire')) mul *= RAPID_FIRE_MUL;
        if (this.getPowerUp('spray')) mul *= SPRAY_MUL;
        return mul;
    },

    /** Incoming damage multiplier (BARRIER / AEGIS). */
    getDamageTakenMul() {
        let mul = 1;
        if (this.getPowerUp('barrier')) mul *= BARRIER_DAMAGE_MUL;
        if (this.getPowerUp('aegis')) mul *= AEGIS_DAMAGE_MUL;
        return mul;
    },

    drawPowerUp(ctx, p, x, y) {
        let def = p.abilityId ? ABILITY_DEFS[p.abilityId] : (POWER_UPS[p.powerUp] || POWER_UPS.power_shot);
        // Fake perks look plainly harmful: red warning triangle with a "!" glyph.
        if (p.trap) def = { color: '#c4151c', light: '#ff4a3a', shape: 'triangle', glyph: 'warn' };
        const t = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const cv = typeof window !== 'undefined' ? window.combatVoxels : null;
        const cell = cv && cv.cell ? cv.cell() : null;
        let r = 5 + Math.round(Math.sin(t * 0.01) * 1);
        if (cell) {
            x = Math.round(x / cell) * cell;
            y = Math.round(y / cell) * cell;
            r = Math.max(cell, Math.round(r / cell) * cell);
        } else {
            x = Math.round(x);
            y = Math.round(y);
        }
        const step = cell || 1;
        // Vector icon (dark outline built in) with a pulsing halo; the pixel shape below is only the fallback.
        const key = !p.trap && PERK_ICONS[p.abilityId || p.powerUp];
        const icon = key && typeof iconRenderer !== 'undefined' && iconRenderer.vectorIconImage
            ? iconRenderer.vectorIconImage(key, def.color) : null;
        if (icon) {
            const size = 14 + Math.round(Math.sin(t * 0.01));
            ctx.save();
            ctx.imageSmoothingEnabled = true;
            ctx.fillStyle = def.color;
            ctx.globalAlpha = 0.22;
            ctx.beginPath();
            ctx.arc(x, y, size * 0.65, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.drawImage(icon, x - size / 2, y - size / 2, size, size);
            ctx.restore();
            return;
        }
        // Silhouette as pixel rows: half-width per row offset dy.
        const half = (dy, rr) => {
            const a = Math.abs(dy);
            if (def.shape === 'diamond') return rr - a;
            if (def.shape === 'hex') return Math.min(rr - step, (rr - a) * 2);
            if (def.shape === 'square') return rr - step;
            if (def.shape === 'triangle') return Math.round((rr - step) * ((dy + rr) / (2 * rr || 1)));
            return Math.round(Math.sqrt(Math.max(0, rr * rr - a * a)));
        };
        const shape = (rr, color, alpha) => {
            if (alpha != null) ctx.globalAlpha = alpha;
            ctx.fillStyle = color;
            for (let dy = -rr; dy <= rr; dy += step) {
                const h = half(dy, rr);
                if (h >= 0) {
                    const hw = cell ? Math.max(cell, Math.round(h / cell) * cell) : h;
                    if (cv && cv.fill) cv.fill(ctx, x - hw, y + dy, hw * 2 + step, step, color, alpha == null ? 1 : alpha);
                    else ctx.fillRect(x - hw, y + dy, hw * 2 + step, step);
                }
            }
            if (alpha != null) ctx.globalAlpha = 1;
        };
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        // Coloured halo so the type reads even when tiny — skipped in VOXEL.
        if (!cell) {
            ctx.globalAlpha = 0.35;
            shape(r + 3, def.color);
            ctx.globalAlpha = 1;
        }
        shape(r + step, '#05060a');
        shape(r, def.color);
        shape(Math.max(step, r - 3 * step), def.light);
        const mark = (mx, my, mw, mh) => {
            if (cv && cv.fill) cv.fill(ctx, mx, my, mw, mh, '#05060a', 1);
            else {
                ctx.fillStyle = '#05060a';
                ctx.fillRect(mx, my, mw, mh);
            }
        };
        if (def.glyph === 'arrow') {
            mark(x, y - 2 * step, step, 5 * step);
            mark(x - step, y - step, 3 * step, step);
            mark(x - 2 * step, y, 5 * step, step);
        } else if (def.glyph === 'chevrons') {
            for (let k = 0; k < 2; k++) {
                const yy = y - 2 * step + k * 3 * step;
                mark(x, yy, step, step);
                mark(x - step, yy + step, step, step);
                mark(x + step, yy + step, step, step);
                mark(x - 2 * step, yy + 2 * step, step, step);
                mark(x + 2 * step, yy + 2 * step, step, step);
            }
        } else if (def.glyph === 'magnet') {
            mark(x - 2 * step, y - 2 * step, step, 4 * step);
            mark(x + 2 * step, y - 2 * step, step, 4 * step);
            mark(x - step, y + step, 3 * step, step);
        } else if (def.glyph === 'warn') {
            mark(x, y - 2 * step, step, 3 * step);
            mark(x, y + 2 * step, step, step);
        } else if (def.glyph === 'dots') {
            mark(x - 2 * step, y - step, 2 * step, 2 * step);
            mark(x + step, y - step, 2 * step, 2 * step);
        } else {
            mark(x, y - 2 * step, step, 5 * step);
            mark(x - 2 * step, y, 5 * step, step);
        }
        // Fake perk: pulsing red outline so it reads as a threat at a glance.
        if (p.trap && Math.floor(t / 220) % 2) {
            ctx.globalAlpha = 0.5;
            shape(r + 2 * step, TRAP_WARN);
            ctx.globalAlpha = 1;
        }
        ctx.restore();
    },

    /**
     * Left HUD under the weapon list: key legend, the temporary weapon in use,
     * stored perks (F) and running power-ups.
     * Called every combat frame; DOM is only rewritten when the content changes.
     */
    updatePickupHud() {
        const el = document.getElementById('pickupHud');
        if (!el) return;
        const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const row = (key, color, name, info, cls, effect, progress) =>
            '<div class="ph-row' + (cls ? ' ' + cls : '') + '" style="--ph:' + color + '">' +
            '<span class="ph-key">' + esc(key) + '</span><span class="ph-body">' +
            '<span class="ph-main"><span class="ph-name">' + esc(name) + '</span>' +
            '<span class="ph-info">' + esc(info) + '</span></span>' +
            (effect ? '<span class="ph-effect">' + esc(effect) + '</span>' : '') +
            (progress == null ? '' : '<span class="ph-track"><span style="width:' + Math.round(progress * 100) + '%"></span></span>') +
            '</span></div>';
        const bm = typeof bulletManager !== 'undefined' ? bulletManager : null;
        let html = '';
        // Temp weapons live in the weapon list, with their key.
        if (bm && bm.renderTempWeaponCards) bm.renderTempWeaponCards();
        // Q: positive perks
        this.getStoredPerks().forEach((perk, i) => {
            const def = POWER_UPS[perk.id] || { label: perk.id, color: '#ffffff' };
            html += row(i === 0 ? 'Q' : '·', def.color, def.label, Math.round(perk.ms / 1000) + 's', i === 0 ? 'ph-ready' : 'ph-queued', PERK_EFFECT_TEXT[perk.id]);
        });
        // F: special abilities with limited charges
        this.getAbilityStock().forEach((a, i) => {
            const def = ABILITY_DEFS[a.id];
            html += row(i === 0 ? 'F' : '·', def.color, def.label, 'x' + a.charges, i === 0 ? 'ph-ready' : 'ph-queued', ABILITY_EFFECT_TEXT[a.id]);
        });
        // Running effects
        POWER_UP_IDS.concat('freeze').forEach((id) => {
            const ps = this.getPowerUp(id);
            if (!ps) return;
            const def = POWER_UPS[id] || { label: 'FROZEN', color: '#9fdcff' };
            html += row('ON', def.color, def.label, (ps.left / 1000).toFixed(1) + 's', ps.left < 2500 ? 'ph-ending' : '', PERK_EFFECT_TEXT[id], Math.max(0, Math.min(1, ps.left / ps.total)));
        });
        // Frame the boxes in the colours of the faction fought on this planet.
        try {
            const lf = (typeof enemyManager !== 'undefined' && enemyManager.levelFactions && enemyManager.levelFactions[0]) || null;
            const fs = (lf && typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle) ? factionShipStyles.getFactionStyle(String(lf).toLowerCase()) : null;
            if (fs) {
                el.style.setProperty('--pf', fs.accent || fs.hull || '');
                el.style.setProperty('--pf-hull', fs.hull || fs.accent || '');
                el.style.setProperty('--pf-edge', fs.edge || '#05060a');
                el.dataset.faction = String(lf).toLowerCase();
            }
        } catch (e) { /* keep default colours */ }
        if (html !== this._pickupHudHtml) {
            this._pickupHudHtml = html;
            el.innerHTML = html;
        }
    },

    /** Remaining power-up times as thin bars under the player, one per type in its colour. */
    drawPowerShotBar(ctx) {
        if (typeof playerManager === 'undefined' || !playerManager.getPosition) return;
        const pl = playerManager.getPosition();
        if (!pl) return;
        const w = Math.max(12, pl.width || 16);
        const x = Math.round(pl.x + (pl.width || 16) / 2 - w / 2);
        let y = Math.round(pl.y + (pl.height || 16) + 3);
        ctx.save();
        POWER_UP_IDS.concat('freeze').forEach((id) => {
            const ps = this.getPowerUp(id);
            if (!ps) return;
            const def = POWER_UPS[id] || { color: '#9fdcff', light: '#ffffff' };
            ctx.fillStyle = '#05060a';
            ctx.fillRect(x - 1, y - 1, w + 2, 4);
            ctx.fillStyle = ps.left < 2500 && Math.floor(ps.left / 150) % 2 ? def.light : def.color;
            ctx.fillRect(x, y, Math.round(w * Math.min(1, ps.left / ps.total)), 2);
            y += 4;
        });
        ctx.restore();
    },
});
