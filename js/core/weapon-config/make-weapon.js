"use strict";

// WeaponConfigManager methods, split from weapon-config.js.
extendClass(WeaponConfigManager, {
    makeWeapon(data) {
        const id = String(data.id || 'laser');
        const dims = this.clampBulletSize(
            data.width != null ? Number(data.width) : 2,
            data.height != null ? Number(data.height) : 8
        );
        const lightRadius = Math.max(4, Math.min(40, data.lightRadius != null ? Number(data.lightRadius) : 16));
        return {
            id: id,
            name: data.name || id.toUpperCase(),
            description: data.description || '',
            iconKey: data.iconKey || ('shot' + id.charAt(0).toUpperCase() + id.slice(1)),
            mountSprite: data.mountSprite || ('mount_' + id),
            damage: data.damage != null ? Number(data.damage) : 10,
            speed: data.speed != null ? Number(data.speed) : 10,
            cooldown: data.cooldown != null ? Math.round(Number(data.cooldown)) : 300,
            energyCost: data.energyCost != null ? Math.max(0, Number(data.energyCost)) : 4,
            // > 0: the weapon fires from limited AMMO (refilled each stage) instead of ship energy.
            ammoMax: data.ammoMax != null ? Math.max(0, Math.round(Number(data.ammoMax))) : 0,
            width: dims.width,
            height: dims.height,
            bulletCount: data.bulletCount != null ? Math.round(Number(data.bulletCount)) : 1,
            spreadAngle: data.spreadAngle != null ? Number(data.spreadAngle) : 0,
            bulletSpacing: data.bulletSpacing != null ? Number(data.bulletSpacing) : 4,
            waveAmp: data.waveAmp != null ? Number(data.waveAmp) : 0,
            pierce: !!data.pierce,
            // Own hit box, independent of the drawn shot. null = the shot's tip (see hitSizeOf in the editor).
            hitWidth: Number(data.hitWidth) > 0 ? Math.min(20, Number(data.hitWidth)) : null,
            hitHeight: Number(data.hitHeight) > 0 ? Math.min(24, Number(data.hitHeight)) : null,
            // Hit box shift: x to the right, y from the tip backwards.
            hitX: Math.max(-12, Math.min(12, Number(data.hitX) || 0)),
            hitY: Math.max(-12, Math.min(12, Number(data.hitY) || 0)),
            // Upgrade traits: shots split into several, or follow heat (homing). Each can be expanded per part
            // up to traitMaxLevel levels (0 = cannot be upgraded).
            split: !!data.split,
            heatFollow: !!data.heatFollow,
            // Charge shot: hold to charge, release for a stronger shot. Burst mode: one trigger pull fires a short burst.
            shotCharge: !!data.shotCharge,
            shotChargeTime: data.shotChargeTime != null ? Math.max(0, Math.round(Number(data.shotChargeTime))) : 800,
            shotChargeMult: data.shotChargeMult != null ? Math.max(1, Number(data.shotChargeMult)) : 2.5,
            burstMode: !!data.burstMode,
            burstCount: data.burstCount != null ? Math.max(1, Math.round(Number(data.burstCount))) : 3,
            burstDelay: data.burstDelay != null ? Math.max(20, Math.round(Number(data.burstDelay))) : 90,
            traitMaxLevel: Object.assign({ pierce: 3, split: 3, heatFollow: 3, shotCharge: 3, burstMode: 3 }, data.traitMaxLevel || {}),
            lightRadius: lightRadius,
            lightIntensity: data.lightIntensity != null ? Math.min(1, Number(data.lightIntensity)) : 0.75,
            lightColor: data.lightColor || '#808080',
            bulletType: data.bulletType || (id + '_beam'),
            soundEffect: data.soundEffect || 'laser-shoot',
            faction: data.faction ? String(data.faction).toLowerCase() : null,
            // Optional per-id visual/slot overrides — when set, these take
            // priority over the generic role-based lookups in
            // ship-asset-loader.js (visual) and ship-loadout.js (slotMode),
            // so a weapon id can have its own distinct icon and hull footprint.
            visual: data.visual || null,
            slotMode: data.slotMode || null,
            slotZone: data.slotZone || null,
            slotSize: data.slotSize != null ? Number(data.slotSize) : null
        };
    },

    /** Keep projectiles tiny relative to ships (~30px). Shot Size setting
     *  scales after spawn, so the clamp only sets the L baseline. */
    clampBulletSize(width, height) {
        const q = (v, lo, hi, d) => { const n = Number(v); return Math.max(lo, Math.min(hi, Math.round((isFinite(n) ? n : d) * 100) / 100)); };
        return {
            // Fine-grained sizes (0.01 precision): thin beams down to 0.5, long ones up to 24.
            width: q(width, 0.5, 6, 2),
            height: q(height, 1, 24, 7)
        };
    },

    clampWeaponShot(cfg) {
        if (!cfg || typeof cfg !== 'object') return cfg;
        const dims = this.clampBulletSize(cfg.width, cfg.height);
        cfg.width = dims.width;
        cfg.height = dims.height;
        if (cfg.damage != null) {
            cfg.damage = Math.max(1, Math.min(28, Math.round((Number(cfg.damage) || 1) * 10) / 10));
        }
        if (cfg.lightRadius != null) {
            cfg.lightRadius = Math.max(4, Math.min(40, Number(cfg.lightRadius) || 16));
        }
        if (!(Number(cfg.speed) > 0)) cfg.speed = 10;
        else cfg.speed = Math.max(1, Math.min(24, Number(cfg.speed)));
        return cfg;
    },

    getIds() {
        return Object.keys(this.configs);
    },

    getWeapon(id) {
        const key = String(id || 'laser').toLowerCase().replace(/[\s-]+/g, '_');
        return this.configs[key] || this.configs[key.replace(/_/g, '')] || this.configs.laser;
    },

    /**
     * Ship class → weapon families it is built around. Weapons in the
     * list deal +20% damage on that hull; everything else is unchanged.
     */
    getShipClassWeaponAffinity(modelClass) {
        return ({
            starfighter: ['laser', 'laser_twin', 'burst'],
            interceptor: ['rapid', 'spread', 'ion', 'wave'],
            heavy_fighter: ['plasma', 'missile', 'railgun'],
            assault: ['pierce', 'nova', 'spike_burst', 'claw_beam']
        })[String(modelClass || '').toLowerCase()] || [];
    },

    /** Damage multiplier for a weapon fired from a hull of this class. */
    getShipClassWeaponMul(modelClass, weaponId) {
        return this.getShipClassWeaponAffinity(modelClass).indexOf(String(weaponId || '')) !== -1 ? 1.2 : 1;
    },

    /**
     * Faction → weapon family it fights best with. Matching weapons deal +20%
     * damage (stacks with the hull-class bonus).
     */
    getFactionWeaponAffinity(factionId) {
        return ({
            terran: ['laser', 'laser_twin', 'railgun'],
            kronax: ['plasma', 'claw_beam', 'spike_burst'],
            voidborn: ['ion', 'wave', 'nova'],
            pirate: ['spread', 'rapid', 'burst'],
            machine: ['missile', 'pierce']
        })[String(factionId || '').toLowerCase()] || [];
    },

    /** Weapons that do not suit a faction's hulls (reduced damage). */
    getFactionWeaponWeakness(factionId) {
        return ({
            terran: ['spread', 'spike_burst'],
            kronax: ['laser', 'missile'],
            voidborn: ['railgun', 'rapid'],
            pirate: ['ion', 'pierce'],
            machine: ['plasma', 'wave']
        })[String(factionId || '').toLowerCase()] || [];
    },

    /** Damage multiplier for a weapon fired by a ship of this faction. */
    getFactionWeaponMul(factionId, weaponId) {
        const id = String(weaponId || '');
        if (this.getFactionWeaponAffinity(factionId).indexOf(id) !== -1) return 1.2;
        return this.getFactionWeaponWeakness(factionId).indexOf(id) !== -1 ? 0.8 : 1;
    },

    /**
     * Faction that prefers this weapon (reverse of getFactionWeaponAffinity).
     * Used by part art / shade ramps so a laser reads Terran even on a Pirate hull.
     */
    getWeaponPreferredFaction(weaponId) {
        const id = String(weaponId || '').toLowerCase().replace(/[\s-]+/g, '_');
        return ({
            laser: 'terran', laser_twin: 'terran', railgun: 'terran',
            plasma: 'kronax', claw_beam: 'kronax', spike_burst: 'kronax',
            ion: 'voidborn', wave: 'voidborn', nova: 'voidborn',
            spread: 'pirate', rapid: 'pirate', burst: 'pirate',
            missile: 'machine', pierce: 'machine',
            spread_scatter: 'pirate', rapid_pulse: 'pirate', plasma_lance: 'kronax',
            ion_lance: 'voidborn', wave_ripple: 'voidborn', nova_flare: 'voidborn', missile_swarm: 'machine'
        })[id] || null;
    },

    /**
     * UI / shot tint per weapon: shades of the faction colour that fights
     * best with it (getFactionWeaponAffinity), distinct within the family.
     */
    /** Weapon type (icon + color) for HUD / UI: Dev Library choice (weaponType) else derived from shot style. */
    getWeaponTypeInfo(weaponId) {
        const TYPES = [
            { id: 'laser', icon: 'shotLaser', color: '#4fb3ff' }, { id: 'plasma', icon: 'shotPlasma', color: '#ff7a3c' },
            { id: 'ion', icon: 'shotIon', color: '#b784ff' }, { id: 'missile', icon: 'shotMissile', color: '#6fe07a' },
            { id: 'spread', icon: 'shotSpread', color: '#ffe14a' }, { id: 'rapid', icon: 'shotRapid', color: '#ffb23c' },
            { id: 'wave', icon: 'shotWave', color: '#52e0d0' }, { id: 'burst', icon: 'shotBurst', color: '#ff6fae' },
            { id: 'pierce', icon: 'shotPierce', color: '#e8eef2' }, { id: 'nova', icon: 'shotNova', color: '#ff5a5a' }
        ];
        const id = String(weaponId || '').toLowerCase().replace(/[\s-]+/g, '_');
        try {
            const cfg = (this.configs && this.configs[id]) || {};
            let own = '';
            try { own = ((JSON.parse(localStorage.getItem('vf_dev_library_meta_v1') || '{}') || {})['weapons:' + id] || {}).weaponType || ''; } catch (e) { own = ''; }
            let t = TYPES.find((x) => x.id === own);
            if (!t) {
                const probe = String(cfg.bulletType || '') + ' ' + String(cfg.iconKey || '') + ' ' + id;
                t = TYPES.find((x) => new RegExp('(^|[_\\s])' + x.id + '|shot' + x.id, 'i').test(probe));
            }
            return t || TYPES[0];
        } catch (e) { return TYPES[0]; }
    },

    /** Slot size scaling (Dev Library → SIZE tab): multipliers for a weapon seated in an S (0) / M (1) / L (2) slot. */
    getSlotSizeMul(weaponId, level) {
        const NEUTRAL = { damage: 1, speed: 1, cooldown: 1 };
        try {
            const now = Date.now();
            if (!this._sizeMulCache || now - this._sizeMulCache.t > 1500) {
                let all = {};
                try { all = JSON.parse(localStorage.getItem('vf_dev_library_meta_v1') || '{}') || {}; } catch (e) { all = {}; }
                this._sizeMulCache = { t: now, all: all };
            }
            const m = this._sizeMulCache.all['weapons:' + String(weaponId || '').toLowerCase().replace(/[\s-]+/g, '_')];
            const row = m && m.sizeTable && m.sizeTable['SML'.charAt(Math.max(0, Math.min(2, level | 0)))];
            if (!row) return NEUTRAL;
            const f = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 1);
            return { damage: f(row.damage), speed: f(row.speed), cooldown: f(row.cooldown) };
        } catch (e) { return NEUTRAL; }
    },

    getWeaponUiColor(weaponId) {
        const id = String(weaponId || '').toLowerCase().replace(/[\s-]+/g, '_');
        return ({
            // Terran — blue
            laser: '#4da6ff',
            laser_twin: '#7ec8ff',
            railgun: '#d8ecff',
            // Kronax — orange / red
            plasma: '#ff7a3d',
            claw_beam: '#ff4a2a',
            spike_burst: '#ffab5c',
            // Voidborn — pink / magenta
            ion: '#ff7ae6',
            wave: '#d65cff',
            nova: '#ffb3f2',
            // Pirate — gold / amber
            spread: '#ffd84a',
            rapid: '#e8b43a',
            burst: '#ffa640',
            // Machine — green
            missile: '#3dff9c',
            pierce: '#a8ffd8',
            // Variants: lighter shade of their type's colour
            spread_scatter: '#ffe98a',
            rapid_pulse: '#f6cf68',
            plasma_lance: '#ffa274',
            missile_swarm: '#8affc4',
            ion_lance: '#ff9deb',
            wave_ripple: '#e88cff',
            nova_flare: '#ffd4f6'
        })[id] || null;
    },

    getDefaultsForShip(weaponId) {
        const w = this.getWeapon(weaponId);
        const cfg = {
            damage: w.damage,
            speed: w.speed,
            cooldown: w.cooldown,
            energyCost: w.energyCost,
            width: w.width,
            height: w.height
        };
        if (w.bulletCount > 1) cfg.bulletCount = w.bulletCount;
        if (w.spreadAngle) cfg.spreadAngle = w.spreadAngle;
        if (w.bulletSpacing) cfg.bulletSpacing = w.bulletSpacing;
        if (w.waveAmp) cfg.waveAmp = w.waveAmp;
        if (w.pierce) cfg.pierce = true;
        return this.clampWeaponShot(cfg);
    },

    setWeapon(id, data) {
        const key = String(id || 'laser').toLowerCase().replace(/[\s-]+/g, '_');
        const prev = this.configs[key] || this.getWeapon(key);
        this.configs[key] = this.makeWeapon(Object.assign({}, prev, data || {}, { id: key }));
        this.save();
        return this.configs[key];
    },

    resetWeapon(id) {
        const key = String(id || 'laser').toLowerCase().replace(/[\s-]+/g, '_');
        const factory = (this._factoryDefaults && this._factoryDefaults[key])
            || this.createDefaults()[key];
        if (!factory) return null;
        this.configs[key] = this.makeWeapon(Object.assign({}, factory));
        this.save();
        return this.configs[key];
    },

    resetAllWeapons() {
        this.configs = this.createDefaults();
        this._factoryDefaults = this.createDefaults();
        this.save();
    },

    save() {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(this.configs));
        } catch (e) {
            if (typeof console !== 'undefined' && console.warn) {
                console.warn('WeaponConfigManager: save failed', e);
            }
        }
    },

    load() {
        try {
            const raw = localStorage.getItem(this.storageKey);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return;
            const defaults = this._factoryDefaults || this.createDefaults();
            Object.keys(defaults).forEach((id) => {
                if (parsed[id]) {
                    this.configs[id] = this.makeWeapon(Object.assign({}, defaults[id], parsed[id], { id: id }));
                }
            });
            Object.keys(parsed).forEach((id) => {
                if (!this.configs[id]) {
                    this.configs[id] = this.makeWeapon(Object.assign({}, parsed[id], { id: id }));
                }
            });
        } catch (e) {
            if (typeof console !== 'undefined' && console.warn) {
                console.warn('WeaponConfigManager: load failed', e);
            }
        }
    },
});
