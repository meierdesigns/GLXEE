(function () {
"use strict";

// Dev Library: every item of the game in one place, editable.
//   PARTS    weapons (weaponConfigManager), abilities / defense / energy (abilityConfigManager)
//   SHIPS    shipConfigManager
//   RESOURCES / UPGRADES  economyConfig through VFDevItems overrides
// Edits go through each manager's own persistence; RESET restores the factory values of one item.
const DEV_LIB_CAT_SVG = (window.VF_VECTOR_ICONS && window.VF_VECTOR_ICONS.body) || {};
// Vector icon set for clusters + properties (same style as the category icons: 24 grid, rounded strokes, currentColor).
const DEV_LIB_PROP_SVG = {
    identity: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.2"/><path d="M6 16c.6-1.6 2-2.4 3-2.4s2.4.8 3 2.4M14 10h5M14 14h4"/>',
    offense: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor" fill-opacity=".3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    projectile: '<path d="M12 2c3 3 4 7 4 11v6H8v-6c0-4 1-8 4-11z" fill="currentColor" fill-opacity=".2"/><path d="M8 16h8M12 19v3"/>',
    defense: '<path d="M12 3 L20 6 V12 C20 17 16.5 20 12 22 C7.5 20 4 17 4 12 V6 Z"/><path d="M12 7 V17 M8 11 H16"/>',
    energy: '<path d="M13 2 L5 13 H11 L10 22 L19 10 H13 Z" fill="currentColor" fill-opacity=".25"/>',
    cost: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v10M9.5 9.5c0-1 1-1.7 2.5-1.7s2.5.7 2.5 1.7-1 1.5-2.5 1.8-2.5.8-2.5 1.8 1 1.7 2.5 1.7 2.5-.7 2.5-1.7"/>',
    light: '<circle cx="12" cy="12" r="4" fill="currentColor" fill-opacity=".25"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    audio: '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" fill-opacity=".2"/><path d="M16 9c1.5 1.5 1.5 4.5 0 6M19 6.5c3 3 3 8 0 11"/>',
    other: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    name: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3" fill="currentColor"/>',
    description: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 4 3 3-3 4 4"/>',
    mount: '<path d="M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3"/>',
    damage: '<path d="M12 2l2.2 6.3L21 9l-5 4.2L17.5 20 12 16.5 6.5 20 8 13.2 3 9l6.8-.7z" fill="currentColor" fill-opacity=".2"/>',
    speed: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/><circle cx="12" cy="16" r="1.4" fill="currentColor"/>',
    cooldown: '<circle cx="12" cy="13" r="8"/><path d="M12 8v5l3 2M9 2h6"/>',
    energyCost: '<path d="M13 3L6 13h5l-1 8 8-11h-5z"/>',
    ammo: '<path d="M8 21V10c0-2 1-4 2-5 1 1 2 3 2 5v11zM14 21V12c0-1.5.7-3 1.5-4 .8 1 1.5 2.5 1.5 4v9z"/>',
    pierce: '<path d="M3 12h18M16 7l5 5-5 5"/><path d="M9 6v12"/>',
    split: '<path d="M12 21v-8M12 13L6 6M12 13l6-7M6 6V3M6 6H3M18 6V3M18 6h3"/>',
    charge: '<circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity=".3"/><circle cx="12" cy="12" r="7"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/>',
    burst: '<path d="M3 8h4M3 12h7M3 16h4M12 8h3M12 12h6M12 16h3M19 12l3 0"/>',
    fac_terran: '<path d="M12 2.5l8 3v6c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10v-6z" fill="currentColor" fill-opacity=".18"/><path d="M12 7.5l1.4 2.9 3.1.4-2.3 2.1.6 3.1-2.8-1.6-2.8 1.6.6-3.1-2.3-2.1 3.1-.4z" fill="currentColor"/>',
    fac_kronax: '<path d="M3 4l5 4 4-4 4 4 5-4-2 9-3 2-1 5h-6l-1-5-3-2z" fill="currentColor" fill-opacity=".18"/><path d="M8.5 13l2 1M15.5 13l-2 1M12 14v3"/>',
    fac_voidborn: '<path d="M2 12c2.8-4.6 6-6.5 10-6.5s7.2 1.9 10 6.5c-2.8 4.6-6 6.5-10 6.5S4.8 16.6 2 12z" fill="currentColor" fill-opacity=".15"/><circle cx="12" cy="12" r="3.4" fill="currentColor" fill-opacity=".35"/><path d="M12 10.4v3.2M6 18.5c-.8 1.4-1 2.4-.6 3.2M12 18.5v3.5M18 18.5c.8 1.4 1 2.4.6 3.2"/>',
    fac_pirate: '<path d="M12 3c-4 0-6.5 2.7-6.5 6.2 0 2 .9 3.3 2 4.2V16h9v-2.6c1.1-.9 2-2.2 2-4.2C18.5 5.7 16 3 12 3z" fill="currentColor" fill-opacity=".18"/><circle cx="9.3" cy="9.5" r="1.5" fill="currentColor"/><circle cx="14.7" cy="9.5" r="1.5" fill="currentColor"/><path d="M10 16v2M12 16v2M14 16v2M4 19l16 3M20 19L4 22"/>',
    fac_machine: '<circle cx="12" cy="12" r="6.2" fill="currentColor" fill-opacity=".15"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22M5 5l2.5 2.5M16.5 16.5L19 19M19 5l-2.5 2.5M7.5 16.5L5 19"/><rect x="9.2" y="9.2" width="5.6" height="5.6" fill="currentColor"/>',
    traits: '<path d="M12 21v-8M12 13L6 6M12 13l6-7M6 6V3M6 6H3M18 6V3M18 6h3"/><circle cx="12" cy="21" r="1.2" fill="currentColor"/>',
    upgrade: '<path d="M12 3l7 8h-4v10H9V11H5z" fill="currentColor" fill-opacity=".2"/><path d="M5 21h14"/>',
    heat: '<path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z" fill="currentColor" fill-opacity=".2"/>',
    width: '<path d="M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/>',
    height: '<path d="M12 4v16M9 7l3-3 3 3M9 17l3 3 3-3"/>',
    count: '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>',
    spread: '<path d="M12 20L4 6M12 20V4M12 20l8-14"/>',
    wave: '<path d="M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/>',
    radius: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>',
    color: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3c0-5-4-11-8-11z"/><circle cx="8" cy="10" r="1" fill="currentColor"/><circle cx="12" cy="7" r="1" fill="currentColor"/><circle cx="16" cy="10" r="1" fill="currentColor"/>',
    tier: '<path d="M6 17l6-6 6 6M6 11l6-6 6 6"/>',
    health: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2 4.5 4.5 0 0 1 8 2c0 6-8 11-8 11z" fill="currentColor" fill-opacity=".2"/>',
    capacity: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M10 2h4M9 17h6M9 13h6M9 9h6"/>',
    regen: '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>',
    efficiency: '<path d="M4 18L10 11l4 4 6-8M16 7h4v4"/>',
    rar_common: '<circle cx="12" cy="12" r="7" fill="currentColor" fill-opacity=".1" stroke-width="1.4"/>',
    rar_uncommon: '<path d="M12 3.5l7 4v8l-7 4-7-4v-8z" fill="currentColor" fill-opacity=".15"/>',
    rar_rare: '<path d="M12 2.5l7.5 9.5-7.5 9.5L4.5 12z" fill="currentColor" fill-opacity=".22"/><path d="M4.5 12h15M12 2.5v19"/>',
    rar_epic: '<path d="M12 1.5l2.6 8 8 2.5-8 2.5-2.6 8-2.6-8-8-2.5 8-2.5z" fill="currentColor" fill-opacity=".28"/>',
    rar_legendary: '<path d="M12 1l2.2 6.3L20.5 4.5l-2.8 6.3L23 12l-5.3 1.2 2.8 6.3-6.3-2.8L12 23l-2.2-6.3-6.3 2.8 2.8-6.3L1 12l5.3-1.2L3.5 4.5l6.3 2.8z" fill="currentColor" fill-opacity=".32"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>',
    gem: '<path d="M6 4h12l4 6-10 11L2 10z" fill="currentColor" fill-opacity=".2"/><path d="M2 10h20M9 4l-2 6 5 11 5-11-2-6"/>',
    wt_laser: '<path d="M12 2v20" stroke-width="3"/><path d="M8 6v12M16 6v12" opacity=".5"/>',
    wt_plasma: '<circle cx="12" cy="12" r="6" fill="currentColor" fill-opacity=".3"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    wt_ion: '<path d="M12 3l3 5 5 1-4 4 1 6-5-3-5 3 1-6-4-4 5-1z" fill="currentColor" fill-opacity=".2"/>',
    wt_missile: '<path d="M12 2c3 3 3.5 8 3 13H9c-.5-5 0-10 3-13z" fill="currentColor" fill-opacity=".2"/><path d="M9 15l-3 4h3M15 15l3 4h-3M12 17v5"/>',
    wt_spread: '<path d="M12 20L4 6M12 20V4M12 20l8-14"/>',
    wt_rapid: '<path d="M7 9l5-5 5 5M7 15l5-5 5 5M7 21l5-5 5 5"/>',
    wt_wave: '<path d="M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/>',
    wt_burst: '<circle cx="12" cy="12" r="2"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>',
    wt_pierce: '<path d="M3 12h18M16 7l5 5-5 5"/><path d="M9 6v12"/>',
    wt_nova: '<circle cx="12" cy="12" r="4" fill="currentColor" fill-opacity=".3"/><circle cx="12" cy="12" r="9"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>'
};
const DEV_LIB_PROP_MAP = { name: 'name', label: 'name', description: 'description', desc: 'description', iconKey: 'icon', icon: 'icon', mountSprite: 'mount', sprite: 'mount',
    damage: 'damage', speed: 'speed', cooldown: 'cooldown', energyCost: 'energyCost', ammoMax: 'ammo', pierce: 'pierce', split: 'split', heatFollow: 'heat', shotCharge: 'charge', shotChargeTime: 'cooldown', shotChargeMult: 'damage', burstMode: 'burst', burstCount: 'count', burstDelay: 'cooldown',
    width: 'width', height: 'height', bulletCount: 'count', spreadAngle: 'spread', bulletSpacing: 'width', waveAmp: 'wave', lightRadius: 'radius', lightIntensity: 'light',
    lightColor: 'color', color: 'color', soundEffect: 'audio', tier: 'tier', maxHealth: 'health', health: 'health', armor: 'defense', shield: 'defense', shieldMax: 'defense',
    capacity: 'capacity', regen: 'regen', efficiency: 'efficiency', cost: 'cost', price: 'cost', cluster: 'other', faction: 'identity', bulletType: 'projectile' };
const DEV_LIB_ID_FIELDS = {
    name: { id: 'name', color: '#e8c96a', svg: 'name' }, label: { id: 'name', color: '#e8c96a', svg: 'name' },
    description: { id: 'desc', color: '#8fb4c8', svg: 'description' }, desc: { id: 'desc', color: '#8fb4c8', svg: 'description' },
    iconKey: { id: 'icon', color: '#b784ff', svg: 'icon' }, icon: { id: 'icon', color: '#b784ff', svg: 'icon' },
    mountSprite: { id: 'mount', color: '#ff9a3c', svg: 'mount' }, sprite: { id: 'mount', color: '#ff9a3c', svg: 'mount' },
    faction: { id: 'faction', color: '#d8c070', svg: 'identity' },
    bulletType: { id: 'bullet', color: '#ff6fae', svg: 'projectile' }, soundEffect: { id: 'sound', color: '#52e0d0', svg: 'audio' }
};
const DEV_LIB_COLORS = { weapons: '#ff9a3c', defense: '#4fb3ff', energy: '#ffe14a', abilities: '#b784ff', ships: '#52e0d0', resources: '#6fe07a', upgrades: '#ff6fae' };
// Default rarity per weapon (used until a rarity is set explicitly in the editor).
const DEV_LIB_WEAPON_RARITY = {
    laser: 'common', spread: 'common', rapid: 'common', burst: 'common',
    laser_twin: 'uncommon', rapid_pulse: 'uncommon', spread_scatter: 'uncommon', wave: 'uncommon', missile: 'uncommon', wave_ripple: 'uncommon',
    plasma: 'rare', ion: 'rare', pierce: 'rare', plasma_lance: 'rare', missile_swarm: 'rare', ion_lance: 'rare', spike_burst: 'rare', nova_flare: 'rare',
    nova: 'epic', claw_beam: 'epic',
    railgun: 'legendary'
};
const DEV_LIB_RARITIES = [
    { id: 'common', label: 'COMMON', color: '#b8c0c8', weight: 60 },
    { id: 'uncommon', label: 'UNCOMMON', color: '#5fe06a', weight: 25 },
    { id: 'rare', label: 'RARE', color: '#4fa8ff', weight: 10 },
    { id: 'epic', label: 'EPIC', color: '#b784ff', weight: 4 },
    { id: 'legendary', label: 'LEGENDARY', color: '#ffb23c', weight: 1 }
];
const DEV_LIB_CLUSTERS = [
    { id: 'identity', label: 'IDENTITY', icon: 'hsStores', color: '#d8c070', re: /^(name|label|description|desc|id|iconKey|icon|mountSprite|sprite|faction|cluster|tier|custom|kind|type|class|category|uiDescription|baseId|modelClass|variantOf|enemyOnly)$/i },
    { id: 'offense', label: 'OFFENSE', icon: 'statWeapon', color: '#ff9a3c', re: /^(damage|dmg|speed|cooldown|fireRate|energyCost|ammo|ammoMax|pierce|crit|range|dps|power|attack|acceleration|turn|fireRateMul|damageMul)/i },
    { id: 'traits', label: 'TRAIT UPGRADES', icon: 'hsUpgrade', color: '#f0c647', re: /^(split|heatFollow|shotCharge|shotChargeTime|shotChargeMult|burstMode|burstCount|burstDelay|traitMaxLevel)$/i },
    { id: 'projectile', label: 'PROJECTILE', icon: 'shotLaser', color: '#ff6fae', re: /^(width|height|bullet|spread|wave|count|angle|spacing|size|lifetime|homing|projectile|shot)/i },
    { id: 'defense', label: 'DEFENSE', icon: 'statArmor', color: '#4fb3ff', re: /^(armor|shield|hp|health|maxHealth|maxShield|defense|resist|regen|capacity|absorb|reflect|threshold)/i },
    { id: 'energy', label: 'ENERGY', icon: 'statEnergy', color: '#ffe14a', re: /^(energy|battery|charge|drain|recharge|fuel|efficiency)/i },
    { id: 'cost', label: 'COST / ECONOMY', icon: 'hsUpgrade', color: '#6fe07a', re: /^(cost|price|value|credits|sell|buy|upgrade|level|max|min|rate|chance|weight|yield|amount)/i },
    { id: 'mount', label: 'MOUNT / SLOTS', icon: 'hsComponents', color: '#c8a060', re: /^(slot|slots|weaponSlots|hardpoint|mountSlot)/i },
    { id: 'light', label: 'LIGHT / VISUAL', icon: 'statAbilities', color: '#b784ff', re: /^(light|color|glow|tint|opacity|scale|visual|particle|accent|hullSprite|assetKey|previewKey)/i },
    { id: 'audio', label: 'AUDIO', icon: 'menuSettings', color: '#52e0d0', re: /^(sound|sfx|audio|music|volume)/i },
    { id: 'other', label: 'OTHER', icon: 'hsComponents', color: '#a8b0b4', re: /./ }
];
// Weapon types: several weapons can share one type (own stats / shot style each).
const DEV_LIB_WEAPON_TYPES = [
    { id: 'laser', label: 'LASER', icon: 'shotLaser', color: '#4fb3ff' },
    { id: 'plasma', label: 'PLASMA', icon: 'shotPlasma', color: '#ff7a3c' },
    { id: 'ion', label: 'ION', icon: 'shotIon', color: '#b784ff' },
    { id: 'missile', label: 'MISSILE', icon: 'shotMissile', color: '#6fe07a' },
    { id: 'spread', label: 'SPREAD', icon: 'shotSpread', color: '#ffe14a' },
    { id: 'rapid', label: 'RAPID', icon: 'shotRapid', color: '#ffb23c' },
    { id: 'wave', label: 'WAVE', icon: 'shotWave', color: '#52e0d0' },
    { id: 'burst', label: 'BURST', icon: 'shotBurst', color: '#ff6fae' },
    { id: 'pierce', label: 'PIERCE', icon: 'shotPierce', color: '#e8eef2' },
    { id: 'nova', label: 'NOVA', icon: 'shotNova', color: '#ff5a5a' }
];
// Stats a found copy rolls inside its min/max range (see profileManager.rollSalvageVendorStats).
const DEV_LIB_ROLL_STATS = ['damage', 'speed', 'cooldown', 'energyCost', 'ammoMax'];
const DEV_LIB_FACTION_KEY = 'vf_dev_library_faction_bonus_v1';
const DEV_LIB_META_KEY = 'vf_dev_library_meta_v1';
const DEV_LIB_CATS = [
    {
        id: 'weapons', label: 'WEAPONS', icon: 'statWeapon',
        ids: () => Object.keys(weaponConfigManager.configs),
        get: (id) => weaponConfigManager.configs[id],
        set: (id, v) => weaponConfigManager.setWeapon(id, v),
        reset: (id) => weaponConfigManager.resetWeapon(id)
    },
    {
        id: 'defense', label: 'DEFENSE', icon: 'statArmor',
        ids: () => Object.keys(abilityConfigManager.configs).filter((id) => (abilityConfigManager.configs[id].cluster === 'defense')),
        get: (id) => abilityConfigManager.configs[id],
        set: (id, v) => abilityConfigManager.setAbility(id, v),
        reset: (id) => abilityConfigManager.resetAbility(id)
    },
    {
        id: 'energy', label: 'ENERGY', icon: 'statEnergy',
        ids: () => Object.keys(abilityConfigManager.configs).filter((id) => /energy/.test(id) || abilityConfigManager.configs[id].cluster === 'core' && /energy/.test(String(abilityConfigManager.configs[id].name || '').toLowerCase())),
        get: (id) => abilityConfigManager.configs[id],
        set: (id, v) => abilityConfigManager.setAbility(id, v),
        reset: (id) => abilityConfigManager.resetAbility(id)
    },
    {
        id: 'abilities', label: 'ABILITIES', icon: 'statAbilities',
        ids: () => Object.keys(abilityConfigManager.configs).filter((id) => abilityConfigManager.configs[id].cluster !== 'defense' && !/energy/.test(id)),
        get: (id) => abilityConfigManager.configs[id],
        set: (id, v) => abilityConfigManager.setAbility(id, v),
        reset: (id) => abilityConfigManager.resetAbility(id)
    },
    {
        id: 'ships', label: 'SHIPS', icon: 'hsShip',
        ids: () => shipConfigManager.getTypeIds(),
        get: (id) => shipConfigManager.getConfig(id),
        set: (id, v) => shipConfigManager.setConfig(id, v),
        reset: (id) => shipConfigManager.resetConfig(id)
    },
    {
        id: 'resources', label: 'RESOURCES', icon: 'hsStores',
        ids: () => economyConfig.resourceIds.slice(),
        get: (id) => VFDevItems.resourceView(id),
        set: (id, v) => VFDevItems.set('resources', id, v),
        reset: (id) => VFDevItems.reset('resources', id)
    },
    {
        id: 'upgrades', label: 'UPGRADES', icon: 'hsUpgrade',
        ids: () => Object.keys(economyConfig.stationUpgradeNodes),
        get: (id) => VFDevItems.upgradeView(id),
        set: (id, v) => VFDevItems.set('upgrades', id, v),
        reset: (id) => VFDevItems.reset('upgrades', id)
    }
];

class DevLibraryEditorUI {
    constructor() {
        this.cat = 'weapons';
        this.sel = null;
        this.query = '';
        this.sort = 'default';
        this.tab = 'stats';
        this.desc = false;
        try { this.prevCollapsed = localStorage.getItem('vf_dev_library_prevfold_v1') === '1'; } catch (e) { this.prevCollapsed = false; }
        try { this.navMin = localStorage.getItem('vf_dev_library_navmin_v1') === '1'; } catch (e) { this.navMin = false; }
        try {
            const s = JSON.parse(localStorage.getItem('vf_dev_library_ui_v1') || 'null');
            if (s) { this.cat = s.cat || this.cat; this.sel = s.sel || null; this.sort = s.sort || 'default'; this.desc = !!s.desc; this.tab = s.tab === 'size' ? 'size' : 'stats'; }
        } catch (e) { /* ignore */ }
    }

    category() { return DEV_LIB_CATS.find((c) => c.id === this.cat) || DEV_LIB_CATS[0]; }

    // Loot meta per item (rarity, droprate, stat ranges). Stored separately from the item configs.
    allMeta() {
        if (!this._meta) {
            try { this._meta = JSON.parse(localStorage.getItem(DEV_LIB_META_KEY) || '{}') || {}; } catch (e) { this._meta = {}; }
        }
        return this._meta;
    }

    getMeta(catId, id) {
        const m = this.allMeta()[catId + ':' + id] || {};
        let defR = catId === 'weapons' ? DEV_LIB_WEAPON_RARITY[id] : null;
        if (!defR && !m.rarity) {
            // other item types: rarity follows the item's tier (1 common … 5 legendary)
            try {
                const cat = DEV_LIB_CATS.find((x) => x.id === catId), o = cat && cat.get ? cat.get(id) : null;
                const t = Math.round(Number(o && (o.tier != null ? o.tier : o.level)) || 0);
                if (t >= 1) defR = DEV_LIB_RARITIES[Math.min(DEV_LIB_RARITIES.length - 1, t - 1)].id;
            } catch (e) { /* default stays */ }
        }
        const r = DEV_LIB_RARITIES.find((x) => x.id === (m.rarity || defR)) || DEV_LIB_RARITIES[0];
        const dr = Number(m.dropRate);
        return { rarity: r.id, dropRate: isFinite(dr) && m.dropRate != null ? dr : r.weight, ranges: m.ranges || {} };
    }

    setMeta(catId, id, patch) {
        const all = this.allMeta();
        const cur = all[catId + ':' + id] || {};
        all[catId + ':' + id] = Object.assign({}, cur, patch);
        try { localStorage.setItem(DEV_LIB_META_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
    }

    /** Roll an item's stats inside its configured ranges (for drops): { stat: value }. */
    rollStats(catId, id) {
        const c = DEV_LIB_CATS.find((x) => x.id === catId);
        const obj = c && c.get(id);
        const out = {};
        if (!obj) return out;
        const ranges = {};
        DEV_LIB_ROLL_STATS.forEach((k) => { if (typeof obj[k] === 'number') ranges[k] = this.rangeOf(catId, id, k, obj[k]); });
        Object.keys(ranges).forEach((k) => {
            const r = ranges[k];
            const lo = Number(r.min), hi = Number(r.max);
            if (!isFinite(lo) || !isFinite(hi)) return;
            const v = lo + Math.random() * (Math.max(lo, hi) - lo);
            out[k] = Number.isInteger(obj[k]) && Number.isInteger(lo) && Number.isInteger(hi) ? Math.round(v) : Math.round(v * 100) / 100;
        });
        return out;
    }

    /** Preset roll range of a stat when none was set: seeded per item + stat, some wide, some narrow, not symmetric. */
    defaultRange(catId, id, k, v) {
        v = Number(v) || 0;
        const h = this.hash32(catId + ':' + id + ':' + k);
        const down = 0.05 + ((h & 255) / 255) * 0.30;          // 5 – 35 % below
        const up = 0.05 + (((h >>> 8) & 255) / 255) * 0.35;    // 5 – 40 % above
        let lo = v * (1 - down), hi = v * (1 + up);
        if (Number.isInteger(v)) { lo = Math.round(lo); hi = Math.round(hi); if (hi === lo && v > 0) { lo = Math.max(0, v - 1); hi = v + 1; } }
        else { lo = Math.round(lo * 100) / 100; hi = Math.round(hi * 100) / 100; }
        return { min: Math.max(0, lo), max: Math.max(lo, hi) };
    }

    /** Stored range, else the preset. */
    rangeOf(catId, id, k, v) {
        const r = this.getMeta(catId, id).ranges[k];
        // An untouched entry (min = max, never edited) counts as unset and gets the preset.
        return (r && r.min != null && r.max != null && (r.set || r.min !== r.max)) ? r : this.defaultRange(catId, id, k, v);
    }

    saveState(open) {
        try { localStorage.setItem('vf_dev_library_ui_v1', JSON.stringify({ open: !!open, cat: this.cat, sel: this.sel, sort: this.sort, desc: this.desc, tab: this.tab })); } catch (e) { /* ignore */ }
        const dock = document.getElementById('vf-edit-dock');
        if (dock) {
            const tile = dock.querySelector('.vf-bezel-dd-tile[data-tools-action="devLibraryEditor"]');
            const current = dock.querySelector('#vfEditDockCurrent');
            if (tile) {
                tile.classList.toggle('is-active', !!open);
                if (open) tile.setAttribute('aria-current', 'page');
                else tile.removeAttribute('aria-current');
            }
            if (current) current.textContent = open ? 'ITEM' : 'CHOOSE EDITOR';
            if (open) dock.dataset.currentEditor = 'devLibraryEditor';
            else if (dock.dataset.currentEditor === 'devLibraryEditor') delete dock.dataset.currentEditor;
        }
    }

    ensureOverlay() {
        if (document.getElementById('devLibraryOverlay')) return;
        const o = document.createElement('div');
        o.id = 'devLibraryOverlay';
        o.className = 'spe dl hidden';
        o.innerHTML = `
            <header class="spe-head">
                <h2>DEV LIBRARY</h2>
                <span class="dl-context" id="dlContext">ITEM EDITOR</span>
                <span class="spe-sub" id="dlCount"></span>
                <span class="spe-grow"></span>
                <label class="dl-zip-tint" title="Tint of the exported icons (none = original greys)"><input type="color" id="dlZipTint" value="#ffffff"></label><button type="button" class="spe-btn" id="dlZip" title="Download all icon libraries as ZIP of SVG files">ICONS ZIP ↓</button>
                <input type="search" class="dl-search" id="dlSearch" placeholder="Search id / name…" autocomplete="off">
                <button type="button" class="spe-btn" id="dlClose">SCHLIESSEN ×</button>
            </header>
            <div class="spe-body">
                <aside class="spe-nav" id="dlNav"></aside>
                <main class="spe-main dl-main"><div class="dl-list" id="dlList"></div><div class="dl-detail" id="dlDetail"></div></main>
            </div>`;
        document.body.appendChild(o);
        o.querySelector('#dlZip').addEventListener('click', () => this.downloadIconZip(o.querySelector('#dlZipTint').value));
        o.querySelector('#dlClose').addEventListener('click', () => this.hide());
        o.querySelector('#dlSearch').addEventListener('input', (e) => { this.query = e.target.value.toLowerCase(); this.renderList(); });
        o.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.hide(); });
    }

    show() {
        this.ensureOverlay();
        if (typeof startScreenManager !== 'undefined' && startScreenManager) {
            if (startScreenManager.overlayMode) startScreenManager.hideOverlay();
            if (startScreenManager.embeddedMode) startScreenManager.hideEmbedded();
        }
        if (typeof settingsManager !== 'undefined' && settingsManager.hideSettings) settingsManager.hideSettings();
        const o = document.getElementById('devLibraryOverlay');
        if (o.parentNode !== document.body) document.body.appendChild(o);
        o.classList.remove('hidden');
        // Stay invisible until styles + fonts are in and the first render has settled, so nothing visibly re-lays-out after loading.
        const first = !this._shownOnce;
        if (first) o.style.visibility = 'hidden';
        const reveal = () => { o.style.visibility = ''; this._shownOnce = true; };
        const stylesReady = (cb) => {
            let done = false;
            const fin = () => { if (done) return; done = true; const f = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve(); f.then(cb, cb); };
            try { if (typeof window.vfLoadAppCss === 'function') window.vfLoadAppCss(); if (typeof window.vfLoadEditorCss === 'function') window.vfLoadEditorCss(); } catch (e) { /* ignore */ }
            const t0 = performance.now();
            const poll = () => {
                const ids = ['vf-app-css', 'vf-editor-css'];
                const ok = ids.every((i) => { const l = document.getElementById(i); return !l || l.sheet || l.media === 'print' && false; });
                if (ok || performance.now() - t0 > 2500) fin(); else setTimeout(poll, 40);
            };
            poll();
        };
        const go = () => stylesReady(() => requestAnimationFrame(() => {
            if (!o.classList.contains('hidden')) this.render();
            requestAnimationFrame(() => requestAnimationFrame(reveal));
        }));
        // Item casings / part colors live in the station bundle: load it first, else tiles fall back to flat icons.
        if (typeof window.ensureVfStation === 'function') window.ensureVfStation(go); else go();
        this.saveState(true);
    }

    hide() {
        const o = document.getElementById('devLibraryOverlay');
        if (o) o.classList.add('hidden');
        this.stopPreview();
        this.saveState(false);
    }

    esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }

    iconHtml(key, color, size) {
        // Weapon-type pixel icons (shotLaser …) are replaced by the crisp vector set
        const sm = /^shot([A-Za-z]+)$/.exec(String(key || ''));
        if (sm) {
            const t = sm[1].replace(/^Claw.*/, 'Pierce').toLowerCase();
            if (DEV_LIB_PROP_SVG['wt_' + t]) return this.svgIcon('wt_' + t, color || '#d8c070', size || 32);
        }
        const ck = key + '|' + (color || '') + '|' + (size || 32);
        const cache = this._iconCache || (this._iconCache = new Map());
        if (cache.has(ck)) return cache.get(ck);
        const html = this.iconHtmlRaw(key, color, size || 32);
        cache.set(ck, html);
        return html;
    }

    iconHtmlRaw(key, color, size) {
        try {
            if (key && typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml) {
                return String(iconRenderer.imgHtml(key, size || 32, 'hs-pixel', color || '#d8c070', false) || '').replace(/\s(?:data-ui-tip|title)="[^"]*"/g, '');
            }
        } catch (e) { /* no icon */ }
        return '';
    }

    /** Weapon type of a weapon: own choice (meta), else derived from its shot style / icon. */
    weaponTypeId(obj, id) {
        const own = (this.allMeta()['weapons:' + id] || {}).weaponType;
        if (own && DEV_LIB_WEAPON_TYPES.some((t) => t.id === own)) return own;
        const probe = String((obj && obj.bulletType) || '') + ' ' + String((obj && obj.iconKey) || '') + ' ' + id;
        const hit = DEV_LIB_WEAPON_TYPES.find((t) => new RegExp('(^|[_\\s])' + t.id + '|shot' + t.id, 'i').test(probe));
        return hit ? hit.id : 'laser';
    }

    /** Badge info: weapons show their weapon type; everything else its own icon / color. */
    badgeInfo(catId, obj, id, fallbackIcon, fallbackColor) {
        if (catId === 'weapons') {
            const t = DEV_LIB_WEAPON_TYPES.find((x) => x.id === this.weaponTypeId(obj, id)) || DEV_LIB_WEAPON_TYPES[0];
            return { icon: t.icon, color: t.color, label: t.label };
        }
        return { icon: fallbackIcon, color: fallbackColor, label: this.nameOf(obj, id).toUpperCase() };
    }

    badgeHtml(catId, obj, id, catIcon) {
        const b = this.badgeInfo(catId, obj, id, (obj && (obj.iconKey || obj.icon)) || catIcon, this.itemColor(obj, catId, id));
        return `<span class="dl-icon" title="${this.esc(b.label)}" style="--dl-t:${b.color}">${this.iconHtml(b.icon, b.color)}</span>`;
    }

    /** Badge for ships: the icon of the faction the hull belongs to. */
    factionBadgeHtml(obj, typeFallback, id) {
        const top = id ? this.abilityFactions(id)[0] : null;
        const f = this.factionList().find((x) => x.id === String((obj && obj.faction) || '').toLowerCase()) || (top && top.f);
        if (!f) return typeFallback ? this.badgeHtml(this.cat, obj, id || (obj && obj.id) || '', 'statWeapon') : '';
        return `<span class="dl-icon" title="${this.esc(f.label)}" style="--dl-t:${f.color}">${this.logo(f, 16)}</span>`;
    }

    rarBadge(catId, id) {
        const r = DEV_LIB_RARITIES.find((x) => x.id === this.getMeta(catId, id).rarity) || DEV_LIB_RARITIES[0];
        return `<em class="dl-rar" title="${r.label}" style="--rc:${r.color}">${this.rarPips(r)}</em>`;
    }

    /** Rarity as icon: a gem plus one pip per rarity step (common 1 … legendary 5), in the rarity colour. */
    rarPips(r) {
        const n = DEV_LIB_RARITIES.findIndex((x) => x.id === r.id) + 1;
        return this.svgIcon('rar_' + r.id, r.color, 15) + '<span class="dl-pips">' + '<i></i>'.repeat(n) + '</span>';
    }

    // ---- Faction bonuses: each faction boosts a set of abilities (percent). Stored as { factionId: { abilityId: pct } } ----
    /** Compact chips in the detail header: weapon type + faction + id (id only when it differs from the name). */
    headChips(c, obj) {
        const chip = (clr, inner, title) => `<span class="dl-hchip" title="${this.esc(title || '')}" style="--hc:${clr}">${inner}</span>`;
        let out = '';
        if (c.id === 'weapons') {
            const t = DEV_LIB_WEAPON_TYPES.find((x) => x.id === this.weaponTypeId(obj, this.sel));
            if (t) out += chip(t.color, `${this.svgIcon('wt_' + t.id, t.color, 14)}${t.label}`, 'Weapon type');
        }
        const f = obj && obj.faction ? this.factionList().find((x) => x.id === String(obj.faction).toLowerCase()) : null;
        if (f) out += chip(f.color, `${this.logo(f, 14)}${this.esc(f.label)}`, 'Faction');
        const norm = (x) => String(x).toLowerCase().replace(/[\s_\-]+/g, '');
        if (norm(this.sel) !== norm(this.nameOf(obj, this.sel))) out += `<code>${this.esc(this.sel)}</code>`;
        return `<span class="dl-hchips">${out}</span>`;
    }

    /** Faction logos (the ability's best-fit factions) shown in front of the ability name in the list. */
    factionIconsInline(id) {
        const hits = this.abilityFactions(id);
        if (!hits.length) return '';
        return `<span class="dl-fico" style="display:inline-flex;gap:3px;vertical-align:-3px;margin-right:6px">` + hits.map((x) => `<span title="${this.esc(x.f.label)} +${x.pct}%" style="display:inline-flex">${this.logo(x.f, 15)}</span>`).join('') + `</span>`;
    }

    /** Damage-type icon shown in front of a weapon's name in the list. */
    typeIconInline(obj, id) {
        const t = DEV_LIB_WEAPON_TYPES.find((x) => x.id === this.weaponTypeId(obj, id));
        return t ? `<span class="dl-tico" title="${this.esc(t.label)}" style="display:inline-flex;vertical-align:-3px;margin-right:6px">${this.svgIcon('wt_' + t.id, t.color, 16)}</span>` : '';
    }

    /** Faction emblem: own crisp vector logo per faction (game icon / generic card as fallback). */
    logo(f, size) {
        if (DEV_LIB_PROP_SVG['fac_' + f.id]) return this.svgIcon('fac_' + f.id, f.color, size);
        return f.icon ? this.iconHtml(f.icon, f.color, size) : this.svgIcon('identity', f.color, size);
    }

    factionBadgeInline(f) {
        return this.logo(f, 24);
    }

    factionList() {
        let ids = [];
        try { ids = (typeof factionManager !== 'undefined' && factionManager.getFactionIds) ? factionManager.getFactionIds() : []; } catch (e) { ids = []; }
        if (!ids.length) ids = ['terran', 'kronax', 'voidborn', 'pirate', 'machine'];
        const fallback = ['#52a8ff', '#ff5a4a', '#b784ff', '#ffb23c', '#52e0d0', '#6fe07a', '#ff6fae'];
        return ids.map((id, i) => {
            let color = fallback[i % fallback.length], label = id.toUpperCase(), icon = '';
            try {
                const st = (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle) ? factionShipStyles.getFactionStyle(id) : null;
                if (st && st.accent) color = st.accent;
                const m = (typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionMeta) ? planetConfigManager.getFactionMeta(id) : null;
                if (m && m.label) label = String(m.label).toUpperCase();
                if (m && m.icon) icon = m.icon;
            } catch (e) { /* defaults */ }
            return { id: id, label: label, color: color, icon: icon };
        });
    }

    allFactionBonus() {
        if (!this._fb) {
            try { this._fb = JSON.parse(localStorage.getItem(DEV_LIB_FACTION_KEY) || '{}') || {}; } catch (e) { this._fb = {}; }
        }
        return this._fb;
    }

    /** Default faction affinity (keyword based) until a bonus is set by hand. */
    defaultFaction(abilityId) {
        const id = String(abilityId);
        const rules = [[/dodge|evasion|agile|phase|ghost|blink|void|mirage|afterimage/, 'voidborn'],
            [/weapon|rapid|cannon|fire|devastat|offense|damage/, 'kronax'],
            [/shield|armor|defen|repair|hull/, 'terran'],
            [/energy|capacitor|adaptive|control|core|system|speed/, 'machine']];
        const hit = rules.find((r) => r[0].test(id));
        return hit ? hit[1] : 'pirate';
    }

    /** Bonus percent a faction grants to an ability (0 = none). Usable by game code. */
    factionBonus(factionId, abilityId) {
        const all = this.allFactionBonus();
        const row = all[factionId] || {};
        if (Object.prototype.hasOwnProperty.call(row, abilityId)) return Number(row[abilityId]) || 0;
        const touched = Object.keys(all).some((f) => all[f] && Object.prototype.hasOwnProperty.call(all[f], abilityId));
        return !touched && this.defaultFaction(abilityId) === factionId ? 10 : 0;
    }

    setFactionBonus(factionId, abilityId, pct) {
        const all = this.allFactionBonus();
        // Materialise defaults so editing one faction does not resurrect the others.
        this.factionList().forEach((f) => {
            const row = all[f.id] = all[f.id] || {};
            if (!Object.prototype.hasOwnProperty.call(row, abilityId)) row[abilityId] = this.factionBonus(f.id, abilityId);
        });
        all[factionId][abilityId] = pct;
        try { localStorage.setItem(DEV_LIB_FACTION_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
    }

    /** Factions that boost an ability, strongest first: [{ f, pct }]. */
    abilityFactions(abilityId) {
        return this.factionList().map((f) => ({ f: f, pct: this.factionBonus(f.id, abilityId) }))
            .filter((x) => x.pct > 0).sort((a, b) => b.pct - a.pct);
    }

    factionDots(abilityId) {
        const hits = this.abilityFactions(abilityId);
        if (!hits.length) return '';
        return `<span class="dl-ftag">` + hits.map((x) => `<span class="dl-ficon" style="--fc:${x.f.color}" title="${this.esc(x.f.label)} +${x.pct}%">${this.logo(x.f, 14)}</span>`).join('') + `</span>`;
    }

    factionHtml(obj) {
        const id = this.sel;
        const rows = this.factionList().map((f) => {
            const v = this.factionBonus(f.id, id);
            return `<label class="dl-fb-row${v > 0 ? ' on' : ''}" style="--fc:${f.color}"><span class="dl-fb-name"><i></i>${this.esc(f.label)}</span>` +
                `<input type="number" step="1" min="0" max="500" data-fb="${this.esc(f.id)}" value="${v}"><em>%</em>` +
                `<input type="range" class="dl-slider" data-fbs="${this.esc(f.id)}" min="0" max="100" step="1" value="${Math.min(100, v)}"></label>`;
        }).join('');
        return `<div class="dl-loot dl-fb"><h4>FACTION BONUS <small>(Fraktion verstärkt diese Ability um x %)</small></h4><div class="dl-fb-list">${rows}</div></div>`;
    }

    /** Preview: effective value of the ability's numeric stats per faction. */
    factionPreviewHtml(obj) {
        // compact: one tile per faction (logo + bonus %), full stat detail in the tooltip
        const keys = Object.keys(obj).filter((k) => typeof obj[k] === 'number' && k.charAt(0) !== '_' && !/^(tier|cost|price|id)$/i.test(k)).slice(0, 5);
        const tiles = this.factionList().map((f) => {
            const pct = this.factionBonus(f.id, this.sel);
            const tip = f.label + (pct > 0 ? ' +' + pct + '%  ' + keys.map((k) => k + ' ' + (Math.round(obj[k] * (1 + pct / 100) * 100) / 100)).join(' · ') : ' — no bonus');
            return `<span class="dl-ftile ${pct > 0 ? 'on' : 'off'}" style="--fc:${f.color}" title="${this.esc(tip)}">${this.logo(f, 22)}<b>${pct > 0 ? '+' + pct + '%' : '—'}</b></span>`;
        }).join('');
        return `<div class="dl-fprev dl-fprev-c"><div class="dl-ftiles">${tiles}</div></div>`;
    }


    bindFaction(host) {
        const id = this.sel;
        host.querySelectorAll('[data-fb]').forEach((inp) => inp.addEventListener('change', () => {
            const v = Math.max(0, Number(inp.value) || 0);
            const fid = inp.getAttribute('data-fb');
            this.setFactionBonus(fid, id, v);
            this.toast('SAVED');
            const sl = host.querySelector('[data-fbs="' + fid + '"]');
            if (sl) sl.value = Math.min(100, v);
            inp.closest('.dl-fb-row').classList.toggle('on', v > 0);
            const item = document.querySelector('#dlList .dl-item[data-id="' + this.esc(id) + '"]');
            if (item) { const b = item.querySelector('b'); if (b) { const f = b.querySelector('.dl-fico'); if (f) f.remove(); b.insertAdjacentHTML('afterbegin', this.factionIconsInline(id)); } }
            const pv = host.querySelector('.dl-fprev');
            const c = this.category();
            if (pv) pv.outerHTML = this.factionPreviewHtml(c.get(id));
        }));
        host.querySelectorAll('[data-fbs]').forEach((sl) => {
            const num = () => host.querySelector('[data-fb="' + sl.getAttribute('data-fbs') + '"]');
            sl.addEventListener('input', () => { num().value = sl.value; });
            sl.addEventListener('change', () => num().dispatchEvent(new Event('change')));
        });
    }

    applyFactionColor(item, id) {
        const top = this.abilityFactions(id)[0];
        if (top) item.style.setProperty('--dl-fc', top.f.color); else item.style.removeProperty('--dl-fc');
        item.classList.toggle('dl-fac', !!top);
    }

    /** Crisp vector icon for a category (stroked, scales cleanly). */
    catIconHtml(c, size) {
        const col = this.catColor(c.id);
        const body = DEV_LIB_CAT_SVG[c.id];
        if (!body) return this.iconHtml(c.icon, col, size);
        return `<svg class="dl-cat-svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color:${col}">${body}</svg>`;
    }

    // ---- Icon library export: every pixel sprite as a crisp-edges SVG (pixel-renderable at any size), zipped ----
    spriteSvg(sprite, tint) {
        const r = (typeof iconRenderer !== 'undefined') ? iconRenderer : null;
        if (!r || !sprite || !sprite.length) return '';
        const url = r.spriteToSvgUrl(sprite, tint || null, false, false, false);
        const i = url.indexOf(',');
        return i < 0 ? '' : decodeURIComponent(url.slice(i + 1));
    }

    static crc32(bytes) {
        let t = DevLibraryEditorUI._crcT;
        if (!t) {
            t = DevLibraryEditorUI._crcT = new Uint32Array(256);
            for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
        }
        let c = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 255] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }

    /** Store-only ZIP from [{ name, text }]. */
    makeZip(files) {
        const enc = new TextEncoder();
        const parts = [], central = [];
        let offset = 0;
        const u16 = (v) => [v & 255, (v >>> 8) & 255];
        const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
        files.forEach((f) => {
            const name = enc.encode(f.name), data = enc.encode(f.text), crc = DevLibraryEditorUI.crc32(data);
            const head = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
            parts.push(head, name, data);
            central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
            offset += head.length + name.length + data.length;
        });
        let cdSize = 0;
        central.forEach((c) => { cdSize += c.length; });
        const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), 0, 0]);
        return new Blob(parts.concat(central, [end]), { type: 'application/zip' });
    }

    downloadIconZip(tint) {
        const files = [];
        const sprites = (typeof IconSprites !== 'undefined' && IconSprites) ? IconSprites : {};
        Object.keys(sprites).forEach((k) => {
            const sp = sprites[k];
            if (!Array.isArray(sp) || !Array.isArray(sp[0])) return;
            const svg = this.spriteSvg(sp, tint && tint.toLowerCase() !== '#ffffff' ? tint : null);
            if (svg) files.push({ name: 'pixel/' + k + '.svg', text: svg });
        });
        DEV_LIB_CATS.forEach((c) => {
            const body = DEV_LIB_CAT_SVG[c.id];
            if (body) files.push({ name: 'vector/category-' + c.id + '.svg', text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${this.catColor(c.id)}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body.replace(/currentColor/g, this.catColor(c.id))}</svg>` });
        });
        if (!files.length) { this.toast('NO ICONS'); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(this.makeZip(files));
        a.download = 'vf-icon-library.zip';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        this.toast(files.length + ' ICONS');
    }

    // ---- Ship weapon-type bonus: a hull can boost chosen weapon types (percent). Stored in meta ships:<id>.weaponBonus ----
    shipWeaponBonus(shipId, typeId) {
        const wb = (this.allMeta()['ships:' + shipId] || {}).weaponBonus;
        if (wb && Object.prototype.hasOwnProperty.call(wb, typeId)) return Number(wb[typeId]) || 0;
        if (wb) return 0;
        // Default: +15% for the type of the hull's stock weapon.
        let def = null;
        try { const cfg = shipConfigManager.getConfig(shipId); def = cfg && cfg.defaultWeapon; } catch (e) { def = null; }
        if (!def) return 0;
        const w = (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.configs) ? weaponConfigManager.configs[def] : null;
        return this.weaponTypeId(w, def) === typeId ? 15 : 0;
    }

    /** Bonus percent of a ship for a concrete weapon id (usable by game code). */
    shipBonusForWeapon(shipId, weaponId) {
        const w = (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.configs) ? weaponConfigManager.configs[weaponId] : null;
        return this.shipWeaponBonus(shipId, this.weaponTypeId(w, weaponId));
    }

    setShipWeaponBonus(shipId, typeId, pct) {
        const wb = {};
        DEV_LIB_WEAPON_TYPES.forEach((t) => { wb[t.id] = this.shipWeaponBonus(shipId, t.id); });
        wb[typeId] = pct;
        this.setMeta('ships', shipId, { weaponBonus: wb });
    }

    shipBonusHtml() {
        const id = this.sel;
        const rows = DEV_LIB_WEAPON_TYPES.map((t) => {
            const v = this.shipWeaponBonus(id, t.id);
            return `<label class="dl-fb-row${v > 0 ? ' on' : ''}" style="--fc:${t.color}"><span class="dl-fb-name"><i></i>${t.label}</span>` +
                `<input type="number" step="1" min="0" max="500" data-wb="${t.id}" value="${v}"><em>%</em>` +
                `<input type="range" class="dl-slider" data-wbs="${t.id}" min="0" max="100" step="1" value="${Math.min(100, v)}"></label>`;
        }).join('');
        return `<div class="dl-loot dl-fb"><h4>WEAPON TYPE BONUS <small>(Schiff verstärkt diese Waffentypen um x %)</small></h4><div class="dl-fb-list">${rows}</div></div>`;
    }

    shipBonusPreviewHtml() {
        const hits = DEV_LIB_WEAPON_TYPES.map((t) => ({ t: t, v: this.shipWeaponBonus(this.sel, t.id) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
        const w = (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.configs) ? weaponConfigManager.configs : {};
        const cfg = (() => { try { return shipConfigManager.getConfig(this.sel); } catch (e) { return null; } })();
        const avail = ((cfg && cfg.availableWeapons) || []).map((wid) => {
            const pct = this.shipBonusForWeapon(this.sel, wid);
            const dmg = w[wid] ? Number(w[wid].damage) || 0 : 0;
            return `<tr class="${pct > 0 ? 'on' : 'off'}"><td>${this.esc(wid)}</td><td>${pct > 0 ? '+' + pct + '%' : '—'}</td><td>${dmg}</td><td>${pct > 0 ? Math.round(dmg * (1 + pct / 100) * 10) / 10 : dmg}</td></tr>`;
        }).join('');
        return `<div class="dl-fprev"><h4>WEAPON BONUS PREVIEW</h4><div class="dl-prev-chips">` +
            (hits.map((x) => `<span class="dl-chip" style="border-color:${x.t.color}"><b>${x.t.label}</b>+${x.v}%</span>`).join('') || '<span class="dl-chip"><b>—</b>no bonus</span>') +
            `</div><table class="dl-ftable"><tr><th>WEAPON</th><th>BONUS</th><th>DMG</th><th>DMG +BONUS</th></tr>${avail}</table></div>`;
    }

    bindShipBonus(host) {
        const id = this.sel;
        host.querySelectorAll('[data-wb]').forEach((inp) => inp.addEventListener('change', () => {
            const v = Math.max(0, Number(inp.value) || 0);
            this.setShipWeaponBonus(id, inp.getAttribute('data-wb'), v);
            this.toast('SAVED');
            const sl = host.querySelector('[data-wbs="' + inp.getAttribute('data-wb') + '"]');
            if (sl) sl.value = Math.min(100, v);
            inp.closest('.dl-fb-row').classList.toggle('on', v > 0);
            const pv = host.querySelector('.dl-fprev');
            if (pv) pv.outerHTML = this.shipBonusPreviewHtml();
        }));
        host.querySelectorAll('[data-wbs]').forEach((sl) => {
            const num = () => host.querySelector('[data-wb="' + sl.getAttribute('data-wbs') + '"]');
            sl.addEventListener('input', () => { num().value = sl.value; });
            sl.addEventListener('change', () => num().dispatchEvent(new Event('change')));
        });
    }

    /** Rendered hull of a ship type, tinted with its faction colour (so hulls sharing a base model still differ). */
    shipThumb(id, size) {
        const cache = this._shipThumbs || (this._shipThumbs = new Map());
        const ck = id + '|' + size;
        if (cache.has(ck)) return cache.get(ck);
        let url = '';
        try {
            if (typeof shipRenderer !== 'undefined' && shipRenderer.renderShipPreview && typeof shipConfigManager !== 'undefined') {
                if (shipRenderer.init) shipRenderer.init();
                const model = shipConfigManager.getMergedModel(id);
                const cfg = shipConfigManager.getConfig(id) || {};
                const f = this.factionList().find((x) => x.id === String(cfg.faction || '').toLowerCase());
                const raw = document.createElement('canvas');
                raw.width = size; raw.height = size;
                shipRenderer.renderShipPreview(raw, model, 1);
                const out = document.createElement('canvas');
                out.width = size; out.height = size;
                const ctx = out.getContext('2d');
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(raw, 0, 0);
                if (f) {
                    ctx.globalCompositeOperation = 'source-atop';
                    ctx.globalAlpha = 0.45;
                    ctx.fillStyle = f.color;
                    ctx.fillRect(0, 0, size, size);
                    ctx.globalAlpha = 1;
                    ctx.globalCompositeOperation = 'source-over';
                }
                url = out.toDataURL();
            }
        } catch (e) { url = ''; }
        if (url) cache.set(ck, url);
        return url;
    }

    /** Ability tile: the ability's own icon, large, on a faction-coloured plate. */
    abilityTileHtml(obj, id) {
        const col = this.itemColor(obj, 'abilities', id);
        const key = (obj && (obj.iconKey || obj.icon)) || 'statAbilities';
        return `<span class="dl-abil-plate" style="--pc:${col}">${this.iconHtml(key, col, 64)}</span>`;
    }

    /** Weapon tile: its weapon-type icon (shape of the shot) on a plate framed in the faction colour. */
    weaponTileHtml(obj, id) {
        const t = DEV_LIB_WEAPON_TYPES.find((x) => x.id === this.weaponTypeId(obj, id)) || DEV_LIB_WEAPON_TYPES[0];
        const f = this.factionList().find((x) => x.id === String((obj && obj.faction) || '').toLowerCase());
        const frame = f ? f.color : t.color;
        const key = (obj && obj.iconKey) || t.icon;
        return `<span class="dl-abil-plate dl-wpn-plate" style="--pc:${t.color};--fr:${frame}">${this.iconHtml(key, t.color, 64)}</span>`;
    }

    /** Sub-type of a defense / energy part, from its id (drives colour + shape of its tile). */
    defenseKind(id, catId) {
        const k = String(id);
        const rules = catId === 'energy'
            ? [[/regen|recharge/, 'RECHARGE', '#6fe07a'], [/battery|capacitor|cell/, 'STORAGE', '#ffb23c'], [/core|reactor|boost/, 'OUTPUT', '#ffe14a']]
            : [[/adaptive/, 'ADAPTIVE', '#b784ff'], [/reflect|mirror/, 'REFLECT', '#52e0d0'], [/regen|charge|capacitor/, 'REGEN', '#6fe07a'], [/armor|plating|hull|heavy|massive/, 'ARMOR', '#c8a060'], [/shield/, 'SHIELD', '#4fb3ff']];
        const hit = rules.find((r) => r[0].test(k));
        return hit ? { label: hit[1], color: hit[2] } : { label: catId === 'energy' ? 'ENERGY' : 'DEFENSE', color: catId === 'energy' ? '#ffe14a' : '#4fb3ff' };
    }

    defenseTileHtml(obj, id, catId) {
        const kind = this.defenseKind(id, catId);
        const top = this.abilityFactions(id)[0];
        const f = this.factionList().find((x) => x.id === String((obj && obj.faction) || '').toLowerCase()) || (top && top.f);
        const key = (obj && (obj.iconKey || obj.icon)) || (catId === 'energy' ? 'statEnergy' : 'statArmor');
        return `<span class="dl-abil-plate dl-wpn-plate" title="${this.esc(kind.label)}" style="--pc:${kind.color};--fr:${f ? f.color : kind.color}">${this.iconHtml(key, kind.color, 64)}</span>`;
    }

    shipTileHtml(id, size) {
        const url = this.shipThumb(id, size);
        return url ? `<img class="dl-ship-img" src="${url}" width="${size}" height="${size}" alt="" draggable="false">` : '';
    }

    // ---- Faction variants: own items per faction (copy of an ability with the faction's name / colour / bonus) ----
    abilityVariants(baseId) {
        const cm = abilityConfigManager;
        return Object.keys(cm.configs).filter((id) => cm.configs[id].variantOf === baseId).map((id) => cm.configs[id]);
    }

    variantsHtml(obj) {
        const baseId = obj.variantOf || this.sel;
        const base = abilityConfigManager.configs[baseId] || obj;
        const existing = this.abilityVariants(baseId);
        const have = {};
        existing.forEach((v) => { have[v.faction] = v.id; });
        const btns = this.factionList().map((f) => {
            const vid = have[f.id];
            return vid
                ? `<button type="button" class="spe-btn dl-var on" data-var-open="${this.esc(vid)}" style="--fc:${f.color}">${this.esc(f.label)} ✓</button>`
                : `<button type="button" class="spe-btn dl-var" data-var-new="${this.esc(f.id)}" style="--fc:${f.color}" title="Create ${this.esc(f.label)} variant of ${this.esc(base.name)}">+ ${this.esc(f.label)}</button>`;
        }).join('');
        const del = obj.variantOf ? `<button type="button" class="spe-btn" id="dlVarDel">DELETE THIS VARIANT</button>` : '';
        return `<div class="dl-loot dl-fb"><h4>FACTION VARIANTS <small>(${obj.variantOf ? 'Variante von ' + this.esc(base.name) : 'eigenes Item je Fraktion anlegen'})</small></h4><div class="dl-var-row">${btns}${del}</div></div>`;
    }

    bindVariants(host) {
        const cm = abilityConfigManager;
        host.querySelectorAll('[data-var-new]').forEach((b) => b.addEventListener('click', () => {
            const fid = b.getAttribute('data-var-new');
            const f = this.factionList().find((x) => x.id === fid);
            const baseId = (cm.configs[this.sel] || {}).variantOf || this.sel;
            const base = cm.configs[baseId];
            if (!base || !f) return;
            const v = cm.createAbility({
                id: baseId + '_' + fid, name: f.label.charAt(0) + f.label.slice(1).toLowerCase() + ' ' + base.name,
                description: base.description, icon: base.icon, mountSprite: base.mountSprite, cluster: base.cluster, type: base.type,
                tier: base.tier, uiDescription: base.uiDescription, faction: fid, variantOf: baseId
            });
            this.setFactionBonus(fid, v.id, 25);
            this.sel = v.id;
            this.renderList();
            this.toast('VARIANT CREATED');
        }));
        host.querySelectorAll('[data-var-open]').forEach((b) => b.addEventListener('click', () => {
            this.sel = b.getAttribute('data-var-open');
            this.renderList();
        }));
        const del = host.querySelector('#dlVarDel');
        if (del) del.addEventListener('click', () => {
            if (!window.confirm('Delete variant "' + this.sel + '"?')) return;
            const base = (cm.configs[this.sel] || {}).variantOf;
            cm.deleteAbility(this.sel);
            this.sel = base || null;
            this.renderList();
            this.toast('DELETED');
        });
    }

    /** Icon for a boolean property toggle. */
    toggleIcon(key) {
        const k = String(key).toLowerCase();
        const map = { pierce: 'shotPierce', split: 'shotSpread', heatfollow: 'shotMissile', shotcharge: 'shotPlasma', burstmode: 'shotBurst', homing: 'shotMissile', wave: 'shotWave', burst: 'shotBurst' };
        return map[k] || 'statAbilities';
    }

    // ---- Procedural item art: every item gets its own pixel silhouette (motif from kind / id, colour from faction / type) ----
    hash32(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

    itemArtMask(catId, id, obj, rnd) {
        const N = 20, m = [];
        for (let y = 0; y < N; y++) m.push(new Array(N).fill(0));
        const set = (x, y) => { if (x >= 0 && x < N && y >= 0 && y < N) { m[y][x] = 1; m[y][N - 1 - x] = 1; } };
        const rect = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y); };
        const clr = (x, y) => { if (x >= 0 && x < N && y >= 0 && y < N) { m[y][x] = 0; m[y][N - 1 - x] = 0; } };
        const k = String(id).toLowerCase();
        if (catId === 'weapons') {
            const wt = this.weaponTypeId(obj, id);
            const n = Math.max(1, Math.min(3, Number(obj.bulletCount) || 1));
            const len = 4 + Math.round(Math.min(10, (Number(obj.speed) || 10) / 2));
            const disc = (cx, cy, r0, r1) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const d = Math.hypot(x - cx, y - cy); if (d >= r0 && d <= r1) set(x, y); } };
            if (wt === 'laser') {
                rect(9, 1, 9, 12); rect(8, 3, 8, 5); rect(7, 12, 9, 17); rect(5, 14, 6, 18); rect(8, 7, 8, 7); clr(9, 15);
            } else if (wt === 'plasma') {
                rect(8, 1, 9, 4); disc(9.5, 9, 0, 5.2); rect(6, 14, 9, 18); clr(9, 9); clr(8, 8); clr(7, 10); rect(5, 13, 5, 14);
            } else if (wt === 'ion') {
                rect(9, 1, 9, 10); rect(4, 3, 4, 11); rect(2, 11, 9, 12); rect(4, 12, 9, 18); clr(9, 15); clr(6, 15); set(2, 10);
            } else if (wt === 'missile') {
                rect(8, 1, 9, 2); rect(7, 3, 9, 5); rect(6, 6, 9, 16); rect(3, 12, 5, 18); rect(4, 10, 4, 12); clr(9, 17); clr(8, 8); clr(8, 11);
            } else if (wt === 'spread') {
                rect(9, 2, 9, 12); for (let i = 1; i <= 6; i++) { set(9 - i, 11 - i); set(9 - i, 12 - i); } rect(5, 12, 9, 18); clr(8, 15); set(1, 4);
            } else if (wt === 'rapid') {
                rect(6, 1, 7, 9); rect(3, 10, 9, 15); for (let x = 4; x <= 8; x += 2) clr(x, 12); rect(5, 15, 9, 18); clr(9, 12); set(2, 12);
            } else if (wt === 'wave') {
                for (let y = 1; y <= 12; y++) { const x = 9 - Math.round(2.2 * Math.sin(y * 0.85)); set(x, y); set(x - 1, y); } rect(3, 13, 9, 15); rect(6, 15, 9, 18); clr(9, 14);
            } else if (wt === 'burst') {
                rect(2, 1, 9, 4); clr(9, 2); clr(7, 2); clr(5, 2); clr(3, 3); clr(8, 4); rect(5, 5, 9, 11); rect(6, 11, 9, 18); clr(9, 14); rect(3, 8, 4, 10);
            } else if (wt === 'pierce') {
                set(9, 0); rect(9, 1, 9, 13); rect(8, 4, 8, 13); rect(3, 13, 9, 14); rect(8, 15, 9, 18); set(4, 12); set(2, 14); clr(9, 8);
            } else if (wt === 'nova') {
                disc(9.5, 9.5, 5.2, 8); rect(8, 8, 9, 11); clr(9, 9); clr(9, 10);
            } else {
                rect(5, 12, 9, 18);
                const bx = n === 1 ? [9] : n === 2 ? [6, 9] : [4, 7, 9];
                bx.forEach((x) => { rect(x, 18 - len - 6, x, 14); });
            }
            if (String((obj && obj.faction) || '').toLowerCase() === 'voidborn') {
                // Voidborn weapons are GROWN: blobby flesh body, big eye, tentacles, petal bloom, spore buds
                const sd = this.hash32(String(id));
                // 1) round the machined silhouette into soft tissue (grow + smooth)
                const src = m.map((r) => r.slice());
                for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
                    let c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < N && xx >= 0 && xx < N && src[yy][xx]) c++; }
                    m[y][x] = c >= 3 ? 1 : 0;
                }
                // 2) value 2 = glowing flesh (eyes / buds), 0 = dark
                const glow = (x, y) => { if (x >= 0 && x < N && y >= 0 && y < N) { m[y][x] = 2; m[y][N - 1 - x] = 2; } };
                // big central eye: bright sclera, dark slit pupil
                rect(5, 7, 9, 12);
                for (let y = 7; y <= 12; y++) for (let x = 5; x <= 9; x++) if ((x - 9.5) * (x - 9.5) / 20 + (y - 9.5) * (y - 9.5) / 9 <= 1.05) glow(x, y);
                clr(9, 8); clr(9, 9); clr(9, 10); clr(9, 11); clr(8, 9); clr(8, 10);       // slit pupil
                // eyelid notch above
                clr(7, 6); clr(6, 7);
                // two small stalk eyes
                const ex = 2 + (sd % 2);
                clr(ex, 4); glow(ex, 5); glow(ex + 1, 5); glow(ex, 6);
                // 3) tentacles: long, curling, different per weapon
                for (let t = 0; t < 4; t++) {
                    const x0 = 2 + t * 2, ph = (sd >> t) % 5;
                    for (let y = 14; y < N; y++) {
                        const k = y - 14;
                        set(x0 + Math.round(Math.sin((k + ph) * 0.9) * (1 + k * 0.25)), y);
                    }
                }
                set(0, 15); set(0, 16); set(1, 17); set(0, 18);
                // 4) petal bloom at the muzzle
                const tip = (sd % 3 === 0) ? 0 : 1;
                [[8, tip + 2], [7, tip + 1], [6, tip], [5, tip + 2], [4, tip + 3], [9, tip]].forEach(([x, y]) => set(x, y));
                clr(9, tip + 1); glow(9, tip + 2);
                // 5) spore buds on the flanks
                set(2, 9); set(1, 8); glow(1, 9); set(2, 11); glow(2, 10);
            }
        } else if (catId === 'defense') {
            if (/shield/.test(k)) {
                // Seeded dome: width / height / curvature differ per shield, then keyword features are carved or added.
                const hw = 6 + Math.floor(rnd() * 4), top = 1 + Math.floor(rnd() * 4), bot = 14 + Math.floor(rnd() * 4);
                const cy = (top + bot) / 2, ry = Math.max(3, (bot - top) / 2), pw = 1.4 + rnd() * 1.6;
                for (let y = top; y <= bot; y++) { const t = Math.abs(y - cy) / ry; const w = Math.round(Math.pow(Math.max(0, 1 - Math.pow(t, pw)), 1 / pw) * hw); if (w > 0) rect(10 - w, y, 9, y); }
                if (/generator/.test(k)) { rect(8, Math.round(cy) - 2, 9, Math.round(cy) + 2); clr(9, Math.round(cy)); }
                if (/energy/.test(k)) { for (let i = 0; i < 6; i++) clr(9 - (i % 2), Math.round(cy) - 3 + i); }
                if (/capacitor/.test(k)) { rect(10 - hw - 2, Math.round(cy) - 2, 10 - hw, Math.round(cy) + 2); rect(10 - hw - 3, Math.round(cy) - 1, 10 - hw - 3, Math.round(cy) + 1); }
                if (/adaptive/.test(k)) { for (let y = top; y <= bot; y += 3) { clr(10 - hw, y); clr(11 - hw, y); } }
                if (/regen/.test(k)) { rect(9, Math.round(cy) - 3, 9, Math.round(cy) + 3); rect(7, Math.round(cy), 9, Math.round(cy)); clr(9, Math.round(cy)); }
                if (/charge/.test(k)) { rect(8, top - 1, 9, top); rect(9, 0, 9, top - 1); }
                if (/diver|redirect/.test(k)) { for (let y = bot - 3; y <= bot; y++) clr(10 - hw + (bot - y), y); rect(10 - hw - 1, top + 2, 10 - hw, top + 5); }
                if (/sync|link/.test(k)) { rect(6, bot, 9, bot + 1); }
                // seeded ring cutout so no two shields share an interior
                const rr = 2 + Math.floor(rnd() * 3), ro = Math.round(cy) + Math.floor(rnd() * 3) - 1;
                if (rnd() < 0.7) { for (let i = -rr; i <= rr; i++) { clr(9 - Math.abs(i) % 2, ro + i); } }
            }
            else if (/armor|plat|heavy|massive|carapace/.test(k)) { rect(2, 3, 9, 16); rect(0, 7, 2, 12); for (let y = 3; y < 17; y += 4) set(1, y); }
            else if (/reflect|mirror|reflex/.test(k)) { for (let y = 2; y < 17; y++) { const w = 9 - Math.abs(y - 9); rect(10 - Math.max(1, w), y, 9, y); } }
            else if (/adaptive/.test(k)) { rect(4, 3, 9, 4); rect(2, 6, 9, 13); rect(4, 15, 9, 16); }
            else { for (let y = 2; y < 17; y++) { const w = 3 + Math.floor(rnd() * 6); rect(10 - w, y, 9, y); } }
        } else if (catId === 'energy') {
            const tier = Math.max(1, Number(obj.tier) || 1);
            const f = String(obj.faction || '').toLowerCase();
            if (f === 'kronax') { rect(3, 4, 9, 17); for (let i = 0; i < 4; i++) { clr(3 + i * 2 % 6, 3); } rect(8, 1, 9, 3); }                 // spiked reactor
            else if (f === 'voidborn') { for (let y = 3; y < 18; y++) { const w = Math.round(Math.sqrt(Math.max(0, 1 - Math.pow((y - 10.5) / 7.5, 2))) * 8); rect(10 - w, y, 9, y); } for (let y = 7; y < 14; y++) clr(9, y); }  // orb with core slot
            else if (f === 'pirate') { rect(2, 7, 9, 17); rect(5, 3, 7, 6); rect(9, 1, 9, 3); clr(4, 10); clr(7, 13); }                          // barrel dynamo
            else if (f === 'machine') { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { if ((r + c) % 2 === 0 || tier > 1) rect(2 + c * 3 - 0, 3 + r * 5, 3 + c * 3, 6 + r * 5); } }  // cell lattice
            else if (f === 'terran') { rect(4, 6, 9, 17); rect(6, 3, 9, 5); rect(8, 1, 9, 2); }                                                  // fusion cell
            else { rect(4, 5, 9, 17); rect(7, 3, 9, 4); }
            const bars = Math.min(5, 1 + tier + Math.floor(rnd() * 2));
            for (let i = 0; i < bars; i++) clr(9, 16 - i * 2);
            if (tier > 1) { rect(9, 0, 9, 1); }
        } else if (catId === 'ships') {
            rect(8, 2, 9, 16); rect(5, 8, 9, 14); rect(2, 12, 9, 15);
        } else {
            for (let y = 1; y < 19; y++) for (let x = 1; x < 10; x++) if (rnd() < 0.55 - Math.abs(x - 5) * 0.03 - Math.abs(y - 9) * 0.02) set(x, y);
            rect(8, 8, 9, 11);
        }
        return m;
    }

    itemArt(catId, id, obj, color, size, detail) {
        detail = detail == null ? 1 : detail;
        const cache = this._artCache || (this._artCache = new Map());
        const ck = catId + '|' + id + '|' + color + '|' + size + '|' + detail;
        if (cache.has(ck)) return cache.get(ck);
        let N = 20; const h = this.hash32(catId + ':' + id);
        let seed = h; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        let mask = this.itemArtMask(catId, id, obj, rnd);
        if (detail >= 2) {
            // L: double resolution and thicken the silhouette so the big variant reads heavier and can carry real detail
            const M2 = 40, big = [];
            for (let y = 0; y < M2; y++) { big.push([]); for (let x = 0; x < M2; x++) big[y].push(mask[y >> 1] && mask[y >> 1][x >> 1] ? mask[y >> 1][x >> 1] : 0); }
            const fat = big.map((r) => r.slice());
            for (let y = 0; y < M2; y++) for (let x = 0; x < M2; x++) {
                if (big[y][x]) continue;
                if ((x > 0 && big[y][x - 1]) || (x < M2 - 1 && big[y][x + 1]) || (y > 0 && big[y - 1][x]) || (y < M2 - 1 && big[y + 1][x])) fat[y][x] = 1;
            }
            mask = fat; N = M2;
        }
        const rgb = (hx) => { const n = parseInt(String(hx).slice(1), 16) || 0x888888; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
        const base = rgb(color);
        const shade = (t) => `rgb(${base.map((c) => Math.max(0, Math.min(255, Math.round(t > 0 ? c + (255 - c) * t : c * (1 + t))))).join(',')})`;
        const cv = document.createElement('canvas');
        cv.width = N; cv.height = N;
        const g = cv.getContext('2d');
        const at = (x, y) => (y >= 0 && y < N && x >= 0 && x < N) ? mask[y][x] : 0;
        // Distance-from-edge map: gives weapons a rounded, volumetric (lit from top-left) look
        const dist = [];
        for (let y = 0; y < N; y++) { dist.push(new Array(N).fill(0)); for (let x = 0; x < N; x++) dist[y][x] = mask[y][x] ? 99 : 0; }
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (dist[y][x]) dist[y][x] = Math.min(dist[y][x], (x ? dist[y][x - 1] : 0) + 1, (y ? dist[y - 1][x] : 0) + 1, x === 0 || y === 0 ? 1 : 99);
        for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) if (dist[y][x]) dist[y][x] = Math.min(dist[y][x], (x < N - 1 ? dist[y][x + 1] : 0) + 1, (y < N - 1 ? dist[y + 1][x] : 0) + 1);
        const vol = catId === 'weapons';
        const dScale = N / 20;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            if (!at(x, y)) continue;
            const edge = !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1);
            let t = -0.1 + (1 - (x + y) / (2 * N)) * 0.35;
            if (edge) t = (!at(x - 1, y) || !at(x, y - 1)) ? 0.45 : -0.55;
            else if (vol) {
                const d = dist[y][x], dn = Math.min(1, d / (3 * dScale));
                const light = (1 - x / N) * 0.55 + (1 - y / N) * 0.25;
                t = -0.62 + dn * 0.62 + light * 0.55;
                if (d <= 2 * dScale && !at(x - 3 * dScale, y)) t += 0.42;          // left rim light
                else if (d <= 2 * dScale && !at(x + 3 * dScale, y)) t -= 0.25;     // right falloff
                if (d <= 2 * dScale && !at(x, y - 3 * dScale)) t += 0.3;           // top rim light
                if (dn >= 1 && (x + y) % 3 === 0 && x < N * 0.55) t += 0.1;         // soft specular dither
            }
            else if (detail > 0 && rnd() < 0.12) t += rnd() < 0.5 ? 0.25 : -0.25;
            if (detail >= 2) {
                const e2 = !at(x - 2, y) || !at(x + 2, y) || !at(x, y - 2) || !at(x, y + 2);
                const e3 = !at(x - 3, y) || !at(x, y - 3);
                if (!edge) {
                    if (!at(x - 2, y) || !at(x, y - 2)) t += 0.38;          // bevel highlight (top/left)
                    else if (!at(x + 2, y) || !at(x, y + 2)) t -= 0.34;     // bevel shadow (bottom/right)
                    else if (e3) t += 0.1;
                    if (!e2) {
                        if (y % 6 === 0) t -= 0.4;                           // panel seam
                        else if (y % 6 === 1) t += 0.18;                     // seam highlight
                        if (x % 8 === 3 && y % 6 === 3) t += 0.6;            // rivets
                        if ((x + y) % 4 === 0) t -= 0.07;                    // hatch texture
                        if (x === 19 || x === 20) t += 0.3;                  // glowing core line
                    }
                }
            }
            if (detail === 0 && !edge) t = -0.05;
            g.fillStyle = shade(t);
            if (mask[y][x] === 2) g.fillStyle = 'rgb(' + base.map((c) => Math.round(c + (255 - c) * 0.82)).join(',') + ')';
            g.fillRect(x, y, 1, 1);
        }
        // dark outline
        g.fillStyle = '#05060a';
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            if (at(x, y)) continue;
            if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) g.fillRect(x, y, 1, 1);
        }
        const out = document.createElement('canvas');
        out.width = size; out.height = size;
        const o = out.getContext('2d');
        o.imageSmoothingEnabled = false;
        o.drawImage(cv, 0, 0, size, size);
        const url = out.toDataURL();
        cache.set(ck, url);
        return url;
    }

    artTileHtml(catId, id, obj, color, detail) {
        return `<img class="dl-ship-img" src="${this.itemArt(catId, id, obj, color, detail >= 2 ? 120 : 60, detail)}" width="56" height="56" style="image-rendering:pixelated" alt="" draggable="false">`;
    }

    /** Vector icon from the dev-library set (stroked with `color`). */
    svgIcon(id, color, size) {
        const body = DEV_LIB_PROP_SVG[id] || DEV_LIB_PROP_SVG.other;
        return `<svg class="dl-svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color:${color}">${body}</svg>`;
    }

    /** Colour-coded icon chips for a choice (kept in sync with a hidden <select> so the existing handlers keep working). */
    pickerHtml(selId, items, current) {
        const sel = `<select id="${selId}" hidden>${items.map((i) => `<option value="${i.id}"${i.id === current ? ' selected' : ''}>${i.label}</option>`).join('')}</select>`;
        const chips = items.map((i) => `<button type="button" class="dl-pick${i.id === current ? ' on' : ''}" data-pick="${selId}" data-val="${i.id}" style="--pc:${i.color}" title="${this.esc(i.label)}">${this.svgIcon(i.icon, i.color, 20)}<span>${i.label}</span></button>`).join('');
        return `<div class="dl-picker">${sel}${chips}</div>`;
    }

    /** Stepped choice: big icon + name display above a slider (hidden <select> keeps the existing change handlers working). */
    stepHtml(selId, items, current) {
        const idx = Math.max(0, items.findIndex((r) => r.id === current));
        const sel = `<select id="${selId}" hidden>${items.map((r) => `<option value="${r.id}"${r.id === current ? ' selected' : ''}>${r.label}</option>`).join('')}</select>`;
        const cur = items[idx];
        const n = items.length;
        // ticks sit exactly under the slider stops: equal spacing, centred on the thumb's travel (thumb = 16px)
        const ticks = items.map((r, i) => `<span data-rt="${i}" title="${this.esc(r.label)}" style="position:absolute;top:0;left:calc(8px + (100% - 16px) * ${n > 1 ? i / (n - 1) : 0});transform:translateX(-50%);display:flex;opacity:${i === idx ? 1 : .45}">${this.svgIcon(r.icon, r.color, 18)}</span>`).join('');
        const data = this.esc(JSON.stringify(items.map((r) => [r.id, r.label, r.color, r.icon])));
        return `<div class="dl-rarity" data-rarity="${selId}" data-items="${data}" style="display:flex;flex-direction:column;gap:8px;width:100%">${sel}` +
            `<div data-rdisp style="display:flex;align-items:center;gap:10px;color:${cur.color}">${this.svgIcon(cur.icon, cur.color, 34)}<b style="font-size:18px;letter-spacing:3px">${cur.label}</b></div>` +
            `<input type="range" min="0" max="${n - 1}" step="1" value="${idx}" data-rslider style="width:100%;accent-color:${cur.color}">` +
            `<div style="position:relative;height:20px">${ticks}</div></div>`;
    }

    rarityHtml(selId, current) {
        return this.stepHtml(selId, DEV_LIB_RARITIES.map((r) => ({ id: r.id, label: r.label, color: r.color, icon: 'rar_' + r.id })), current);
    }

    bindPickers(host) {
        host.querySelectorAll('[data-rarity]').forEach((box) => {
            const items = JSON.parse(box.getAttribute('data-items')).map((a) => ({ id: a[0], label: a[1], color: a[2], icon: a[3] }));
            const sel = box.querySelector('select'), sl = box.querySelector('[data-rslider]');
            sl.addEventListener('input', () => {
                const r = items[+sl.value];
                sel.value = r.id;
                box.querySelector('[data-rdisp]').style.color = r.color;
                box.querySelector('[data-rdisp]').innerHTML = this.svgIcon(r.icon, r.color, 34) + `<b style="font-size:18px;letter-spacing:3px">${r.label}</b>`;
                sl.style.accentColor = r.color;
                box.querySelectorAll('[data-rt]').forEach((t) => { t.style.opacity = (+t.getAttribute('data-rt') === +sl.value) ? 1 : .45; });
                sel.dispatchEvent(new Event('change'));
            });
        });
        host.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
            const sel = host.querySelector('#' + b.getAttribute('data-pick'));
            if (!sel) return;
            sel.value = b.getAttribute('data-val');
            host.querySelectorAll('[data-pick="' + sel.id + '"]').forEach((x) => x.classList.toggle('on', x === b));
            sel.dispatchEvent(new Event('change'));
        }));
    }

    /** Small icon in front of a property label (own icon for known stats, else its cluster icon). */
    propIcon(path) {
        const last = String(path[path.length - 1]);
        const cl = this.clusterOf(path[0]);
        const id = DEV_LIB_PROP_MAP[last] || (DEV_LIB_PROP_SVG[cl.id] ? cl.id : 'other');
        return `<span class="dl-pico" style="--pc:${cl.color}">${this.svgIcon(id, cl.color, 20)}</span>`;
    }

    /** Short human label for a property path (full path stays in the tooltip). */
    prettyLabel(path) {
        const last = String(path[path.length - 1]);
        if (path.length > 1 && path[path.length - 2] === 'traitMaxLevel') return 'Max level · ' + this.prettyLabel([last]);
        const names = { capacity: 'Capacity', regen: 'Regen / s', efficiency: 'Drain ×', energyCost: 'Energy cost', ammoMax: 'Ammo', traitMaxLevel: 'Max level',
            heatFollow: 'Heat follow', shotCharge: 'Charge shot', shotChargeTime: 'Charge time ms', shotChargeMult: 'Charge dmg ×', burstMode: 'Burst mode', burstCount: 'Burst shots', burstDelay: 'Burst delay ms', uiDescription: 'Summary', iconKey: 'Icon', mountSprite: 'Mount' };
        if (names[last]) return names[last];
        const w = last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
        return w.charAt(0).toUpperCase() + w.slice(1);
    }

    catColor(id) { return DEV_LIB_COLORS[id] || '#d8c070'; }

    itemColor(obj, cat, id) {
        if (cat === 'abilities' && id) {
            const top = this.abilityFactions(id)[0];
            if (top) return top.f.color;
        }
        if (cat === 'weapons' && obj && id) {
            // weapons are colour-coded by damage / weapon type (faction stays on the badge)
            const wt = DEV_LIB_WEAPON_TYPES.find((x) => x.id === this.weaponTypeId(obj, id));
            if (wt) return wt.color;
        }
        if ((cat === 'defense' || cat === 'energy') && obj && obj.faction) {
            // one colour source everywhere: the item's own faction (badge, Faction field, tabs and tile all agree)
            const fo = this.factionList().find((x) => x.id === String(obj.faction).toLowerCase());
            if (fo) return fo.color;
        }
        const kind = { weapons: 'weapon', defense: 'defense', energy: 'energy', abilities: 'ability' }[cat];
        if (kind && id && typeof physicalItem !== 'undefined' && physicalItem.partColor) {
            try { const pc = physicalItem.partColor(kind, id, null); if (typeof pc === 'string' && pc) return pc; } catch (e) { /* fall through */ }
        }
        const c = obj && (obj.color || obj.lightColor);
        if (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) {
            const n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
            if (Math.max(r, g, b) - Math.min(r, g, b) > 24) return c;
        }
        return this.catColor(cat);
    }

    /** Inventory-style casing (physicalItem) behind the card; '' for categories without a part kind. */
    casing(catId, id, color, fallback) {
        const kind = { weapons: 'weapon', defense: 'defense', energy: 'energy', abilities: 'ability' }[catId];
        if (!kind || typeof physicalItem === 'undefined' || !physicalItem.wrap) return fallback || '';
        try { return physicalItem.wrap(kind, id, 56, 56, color, '', { plain: true }); } catch (e) { return fallback || ''; }
    }

    nameOf(obj, id) { return String((obj && (obj.name || obj.label)) || id); }

    render() {
        const o = document.getElementById('devLibraryOverlay');
        if (!o) return;
        const nav = o.querySelector('#dlNav');
        o.classList.toggle('dl-nav-min', !!this.navMin);
        nav.innerHTML = `<button type="button" class="dl-nav-toggle" id="dlNavToggle" title="${this.navMin ? 'Expand' : 'Collapse'} category bar">${this.navMin ? '»' : '« COLLAPSE'}</button>` + DEV_LIB_CATS.map((c) => {
            let n = 0;
            try { n = c.ids().length; } catch (e) { n = 0; }
            return `<button type="button" title="${c.label} (${n})" class="spe-nav-btn${c.id === this.cat ? ' active' : ''}" data-cat="${c.id}" style="--dl-c:${this.catColor(c.id)}">${this.catIconHtml(c, this.navMin ? 40 : 28)}<span>${c.label}</span><i>${n}</i></button>`;
        }).join('');
        nav.querySelector('#dlNavToggle').addEventListener('click', () => {
            this.navMin = !this.navMin;
            try { localStorage.setItem('vf_dev_library_navmin_v1', this.navMin ? '1' : '0'); } catch (e) { /* ignore */ }
            this.render();
        });
        nav.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
            this.cat = b.getAttribute('data-cat');
            this.sel = null;
            this.render();
            this.saveState(true);
        }));
        this.renderList();
    }

    /** Sort options for the list: [id, label]. Type only exists for weapons. */
    sortOptions(c) {
        const o = [['default', 'DEFAULT'], ['name', 'NAME'], ['rarity', 'RARITY'], ['dropRate', 'DROPRATE']];
        if (c.id === 'weapons') o.splice(2, 0, ['type', 'TYPE']);
        ['damage', 'cooldown', 'energyCost', 'speed', 'cost', 'price', 'tier'].forEach((k) => {
            const probe = (() => { try { const ids = c.ids(); const ob = ids.length ? c.get(ids[0]) : null; return ob && typeof ob[k] === 'number'; } catch (e) { return false; } })();
            if (probe) o.push(['stat:' + k, k.toUpperCase()]);
        });
        return o;
    }

    sortRows(rows, c) {
        const rIdx = (r) => DEV_LIB_RARITIES.findIndex((x) => x.id === this.getMeta(c.id, r.id).rarity);
        const cmp = {
            name: (a, b) => this.nameOf(a.obj, a.id).localeCompare(this.nameOf(b.obj, b.id)),
            rarity: (a, b) => rIdx(a) - rIdx(b) || this.nameOf(a.obj, a.id).localeCompare(this.nameOf(b.obj, b.id)),
            dropRate: (a, b) => this.getMeta(c.id, a.id).dropRate - this.getMeta(c.id, b.id).dropRate,
            type: (a, b) => DEV_LIB_WEAPON_TYPES.findIndex((t) => t.id === this.weaponTypeId(a.obj, a.id))
                - DEV_LIB_WEAPON_TYPES.findIndex((t) => t.id === this.weaponTypeId(b.obj, b.id))
                || this.nameOf(a.obj, a.id).localeCompare(this.nameOf(b.obj, b.id))
        };
        let f = cmp[this.sort];
        if (!f && String(this.sort).indexOf('stat:') === 0) {
            const k = this.sort.slice(5);
            f = (a, b) => (Number(a.obj[k]) || 0) - (Number(b.obj[k]) || 0);
        }
        if (!f) return rows;
        const out = rows.slice().sort(f);
        return this.desc ? out.reverse() : out;
    }

    renderList() {
        const o = document.getElementById('devLibraryOverlay');
        const c = this.category();
        let ids = [];
        try { ids = c.ids(); } catch (e) { ids = []; }
        const q = this.query;
        let rows = ids.map((id) => ({ id: id, obj: c.get(id) })).filter((r) => r.obj
            && (!q || String(r.id).toLowerCase().indexOf(q) !== -1 || this.nameOf(r.obj, r.id).toLowerCase().indexOf(q) !== -1));
        rows = this.sortRows(rows, c);
        o.querySelector('#dlCount').textContent = rows.length + ' / ' + ids.length + ' ' + c.label;
        if (!this.sel || !rows.some((r) => r.id === this.sel)) this.sel = rows[0] ? rows[0].id : null;
        const list = o.querySelector('#dlList');
        const opts = this.sortOptions(c);
        if (!opts.some((x) => x[0] === this.sort)) this.sort = 'default';
        const head = `<div class="dl-list-label" style="--cc:${this.catColor(c.id)}">${this.catIconHtml(c, 24)}<span>${c.label}</span><i>${rows.length}</i></div>` +
            `<div class="dl-sortbar"><label>SORT<select id="dlSort">${opts.map((x) => `<option value="${x[0]}"${x[0] === this.sort ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></label>` +
            `<button type="button" class="spe-btn" id="dlDir" title="Ascending / descending">${this.desc ? '▼ DESC' : '▲ ASC'}</button></div>`;
        let lastGroup = null;
        const groupHead = (r) => {
            if (this.sort !== 'type' || c.id !== 'weapons') return '';
            const t = DEV_LIB_WEAPON_TYPES.find((x) => x.id === this.weaponTypeId(r.obj, r.id)) || DEV_LIB_WEAPON_TYPES[0];
            if (t.id === lastGroup) return '';
            lastGroup = t.id;
            const n = rows.filter((x) => this.weaponTypeId(x.obj, x.id) === t.id).length;
            return `<div class="dl-group" style="--cc:${t.color}">${this.iconHtml(t.icon, t.color)}<span>${t.label}</span><i>${n}</i></div>`;
        };
        list.innerHTML = head + rows.map((r) => groupHead(r) + `<button type="button" class="dl-item${r.id === this.sel ? ' active' : ''}" data-id="${this.esc(r.id)}" style="--dl-c:${this.itemColor(r.obj, c.id, r.id)};--dl-cat:${c.id === 'weapons' ? this.itemColor(r.obj, c.id, r.id) : this.catColor(c.id)}">` +
            `<span class="dl-tile">` + (c.id === 'ships' && this.shipTileHtml(r.id, 56) ? this.shipTileHtml(r.id, 56) : ['weapons', 'defense', 'energy', 'abilities'].indexOf(c.id) !== -1 ? this.artTileHtml(c.id, r.id, r.obj, this.itemColor(r.obj, c.id, r.id)) : this.casing(c.id, r.id, this.itemColor(r.obj, c.id, r.id), this.iconHtml(r.obj.iconKey || r.obj.icon || c.icon, this.itemColor(r.obj, c.id, r.id)))) +
            (c.id === 'ships' || c.id === 'weapons' || c.id === 'defense' || c.id === 'energy' ? this.factionBadgeHtml(r.obj, c.id !== 'ships', r.id) : this.badgeHtml(c.id, r.obj, r.id, c.icon)) + `</span>` +
            `<b>${c.id === 'weapons' ? this.typeIconInline(r.obj, r.id) : c.id === 'abilities' ? this.factionIconsInline(r.id) : ''}${this.esc(this.nameOf(r.obj, r.id))}</b><small>${this.esc(r.id)}</small>${this.rarBadge(c.id, r.id)}</button>`).join('') || '<p class="dl-empty">Nothing found.</p>';
        const sortSel = list.querySelector('#dlSort');
        if (sortSel) sortSel.addEventListener('change', () => { this.sort = sortSel.value; this.saveState(true); this.renderList(); });
        const dirBtn = list.querySelector('#dlDir');
        if (dirBtn) dirBtn.addEventListener('click', () => { this.desc = !this.desc; this.saveState(true); this.renderList(); });
        list.querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => {
            this.sel = b.getAttribute('data-id');
            list.querySelectorAll('.dl-item').forEach((x) => x.classList.toggle('active', x === b));
            this.renderDetail();
            this.saveState(true);
        }));
        this.renderDetail();
    }

    /** Primitive leaves (depth ≤ 3) of an item as [[path…], value]. */
    leaves(obj, path, out, depth) {
        Object.keys(obj).forEach((k) => {
            if (k === 'id' || k.charAt(0) === '_') return;
            const v = obj[k];
            const p = path.concat(k);
            if (v == null || typeof v === 'function') return;
            if (typeof v === 'object') { if (depth < 3) this.leaves(v, p, out, depth + 1); return; }
            out.push([p, v]);
        });
        return out;
    }

    renderDetail() {
        const o = document.getElementById('devLibraryOverlay');
        const host = o.querySelector('#dlDetail');
        const c = this.category();
        const obj = this.sel ? c.get(this.sel) : null;
        const context = o.querySelector('#dlContext');
        if (context) context.textContent = c.label + (obj ? ' / ' + this.nameOf(obj, this.sel) : '');
        if (!obj) { host.innerHTML = ''; return; }
        const leaves = this.leaves(obj, [], [], 1);
        host.style.setProperty('--dl-c', this.itemColor(obj, c.id, this.sel));
        const groups = this.clusterRows(leaves.map(([p, v], i) => [p, v, i]), (r) => r[0][0]);
        host.innerHTML = `<div class="dl-detail-head">${['weapons', 'defense', 'energy'].indexOf(c.id) !== -1 ? `<span class="dl-hart">${this.artTileHtml(c.id, this.sel, obj, this.itemColor(obj, c.id, this.sel))}</span>` : this.iconHtml(obj.iconKey || obj.icon || c.icon, this.itemColor(obj, c.id, this.sel))}<h3>${this.esc(this.nameOf(obj, this.sel))}</h3>${this.headChips(c, obj)}` +
            ((c.id === 'weapons' || c.id === 'abilities') ? `<span class="dl-prev-chips dl-head-chips" id="dlPrevChips"></span>` : '') +
            `<span class="spe-grow"></span><button type="button" class="spe-btn dl-icobtn" id="dlReset" title="Reset item" aria-label="Reset item"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg></button></div>` +
            `<div class="dl-tabs"><button type="button" class="dl-tab${this.tab === 'size' ? '' : ' active'}" data-tab="stats">STATS + PREVIEW</button>` +
            `<button type="button" class="dl-tab${this.tab === 'size' ? ' active' : ''}" data-tab="size">SIZE S·M·L</button>` +
                        `<span class="spe-grow"></span><button type="button" class="dl-switch${this.prevCollapsed ? '' : ' on'}" id="dlPrevFold" role="switch" aria-checked="${!this.prevCollapsed}" title="Vorschau-Sidebar an/aus"${this.tab === 'size' ? ' hidden' : ''}><span class="dl-switch-lab">${this.svgIcon('projectile', '#ff6fae', 16)}PREVIEW</span><span class="dl-switch-knob"><i></i></span></button></div>` +
            `<div class="dl-split${this.prevCollapsed ? ' no-prev' : ''}">` +
            `<div class="dl-pane" data-pane="stats"${this.tab === 'size' ? ' hidden' : ''}>` +
            this.secNavHtml(groups, c) +
            groups.map((g) =>
                `<section class="dl-cluster" data-cl="${g.cl.id}" style="--cc:${g.cl.color}">${this.clusterHead(g.cl, g.rows.length)}<div class="dl-fields">` +
                g.rows.map(([p, v, i]) => {
                    const path = p.join('.');
                    let lab = `<span class="dl-lab" title="${this.esc(path)}">${this.propIcon(p)}${this.esc(this.prettyLabel(p))}</span>`;
                    let input;
                    let cls = 'dl-field';
                    let idStyle = '';
                    if (typeof v === 'boolean') { cls += ' dl-tgl'; input = `<span class="dl-tgl-ico">${this.svgIcon(DEV_LIB_PROP_MAP[p[p.length - 1]] || 'other', '#ffffff', 26)}</span><input type="checkbox" data-i="${i}"${v ? ' checked' : ''}>`; }
                    else if (typeof v === 'number') { cls += ' dl-num'; input = `<input type="number" step="${(this.fineSpec(p[0]) || {}).step || 'any'}" data-i="${i}" value="${v}">` + this.sliderHtml(v, `data-sl="${i}"`, p.length === 1 ? p[0] : null); }
                    else if (/^#[0-9a-f]{6}$/i.test(v)) input = `<input type="color" data-i="${i}" value="${v}"><input type="text" data-i="${i}" value="${this.esc(v)}" class="dl-hex">`;
                    else {
                        input = `<input type="text" data-i="${i}" value="${this.esc(v)}">`;
                        if (p.length === 1 && (p[0] === 'type' || p[0] === 'cluster')) {
                            // known vocabulary of this category as a dropdown instead of free text
                            const vals = new Set([String(v)]);
                            try { c.ids().forEach((i2) => { const o2 = c.get(i2); if (o2 && typeof o2[p[0]] === 'string' && o2[p[0]]) vals.add(o2[p[0]]); }); } catch (e) { /* ignore */ }
                            input = `<select data-i="${i}" class="dl-sel">${[...vals].sort().map((x) => `<option value="${this.esc(x)}"${x === v ? ' selected' : ''}>${this.esc(x)}</option>`).join('')}</select>`;
                        }
                        const idk = DEV_LIB_ID_FIELDS[p[p.length - 1]];
                        if (p.length === 1 && idk) {
                            const fac = idk.id === 'faction' ? (this.factionList().find((x) => x.id === String(v || '').toLowerCase()) || null) : null;
                            const clr = fac ? fac.color : idk.color;
                            let lead = '';
                            if (idk.id === 'faction') lead = `<span class="dl-idlead" data-idfac style="display:inline-flex;align-items:center;gap:6px;min-width:110px;color:${clr};font-weight:700">${fac ? this.factionBadgeInline(fac) : this.svgIcon('identity', clr, 22)}<span>${this.esc(fac ? fac.label : (v || 'NONE'))}</span></span>`;
                            else if (idk.id === 'icon') lead = `<span class="dl-idlead" data-idico style="display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;background:#05060a;border:1px solid ${clr}66">${this.iconHtml(String(v || ''), this.itemColor(obj, c.id, this.sel), 28)}</span>`;

                            const dl = idk.id === 'faction' ? `<datalist id="dlFacList">${this.factionList().map((x) => `<option value="${x.id}">${this.esc(x.label)}</option>`).join('')}</datalist>` : '';
                            input = `<span style="display:flex;align-items:center;gap:10px;min-width:0">${lead}<input type="text" data-i="${i}" data-idk="${idk.id}" ${idk.id === 'faction' ? 'list="dlFacList" ' : ''}value="${this.esc(v)}" style="flex:1;min-width:0;border-color:${clr}88;${idk.id === 'name' ? 'font-size:15px;font-weight:700;color:' + clr + ';' : ''}">${dl}</span>`;
                            cls += ' dl-idf';
                            idStyle = `border-left:3px solid ${clr};background:linear-gradient(90deg,${clr}22,transparent 60%)`;
                            lab = `<span class="dl-lab" title="${this.esc(path)}"><span class="dl-pico" style="--pc:${clr}">${this.svgIcon(idk.svg, clr, 20)}</span><span style="color:${clr}">${this.esc(this.prettyLabel(p))}</span></span>`;
                        }
                    }
                    let rng = '';
                    if (p.length === 1 && typeof v === 'number' && DEV_LIB_ROLL_STATS.indexOf(p[0]) !== -1) {
                        // The value slider becomes a range bar: two end handles limit the roll range, dragging the bar shifts both.
                        const r = this.rangeOf(c.id, this.sel, p[0], v);
                        const lo = r.min, hi = r.max, ek = this.esc(p[0]);
                        const bd = this.sliderBounds(v);
                        input = `<span class="dl-rvpair" data-rv="${ek}"><input type="number" step="any" class="dl-rvi" data-rvlo value="${lo}" title="von"><i>–</i><input type="number" step="any" class="dl-rvi" data-rvhi value="${hi}" title="bis"></span><input type="hidden" data-i="${i}" value="${v}">` +
                            `<span class="dl-dual" data-dual="${ek}" data-b="${bd.min},${bd.max},${bd.step}" data-v="${v}"><span class="dl-dual-fill"></span><span class="dl-dual-val"></span><span class="dl-dual-h" data-h="min"></span><span class="dl-dual-h" data-h="max"></span></span>`;
                        rng = `<input type="hidden" step="any" data-rk="${ek}" data-rb="min" value="${lo}"><input type="hidden" step="any" data-rk="${ek}" data-rb="max" value="${hi}">`;
                    }
                    return `<label class="${cls}"${idStyle ? ` style="${idStyle}"` : ''}>${lab}${input}${rng}</label>`;
                }).join('') + `</div></section>`).join('') + this.lootHtml(c, obj) + this.upgradesHtml(c, obj) + (c.id === 'abilities' ? this.factionHtml(obj) + this.variantsHtml(obj) : '') + (c.id === 'ships' ? this.shipBonusHtml() : '') + `</div>` +
            `<div class="dl-pane dl-pane-preview${this.prevCollapsed ? ' is-collapsed' : ''}" data-pane="preview"${this.tab === 'size' ? ' hidden' : ''}>` +
            `<div class="dl-prev-body">${this.previewHtml(c, obj)}</div></div>` +
            `</div>` +
            `<div class="dl-pane" data-pane="size"${this.tab === 'size' ? '' : ' hidden'}>${this.sizeHtml(c, obj)}</div>`;
        this.bindSize(host, c, obj);
        this.stopPreview();
        host.querySelectorAll('[data-secnav]').forEach((b) => b.addEventListener('click', () => {
            const pane = host.querySelector('[data-pane="stats"]'), tgt = host.querySelector('[data-cl="' + b.getAttribute('data-secnav') + '"]');
            if (!pane || !tgt) return;
            const nav = pane.querySelector('.dl-secnav');
            const top = tgt.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - (nav ? nav.offsetHeight + 6 : 0);
            pane.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        }));
        {
            const pane = host.querySelector('[data-pane="stats"]');
            if (pane) {
                const spy = () => {
                    const base = pane.getBoundingClientRect().top + 60;
                    let cur = null;
                    pane.querySelectorAll('[data-cl]').forEach((sec) => { if (sec.getBoundingClientRect().top <= base) cur = sec.getAttribute('data-cl'); });
                    host.querySelectorAll('[data-secnav]').forEach((x) => x.classList.toggle('on', x.getAttribute('data-secnav') === cur));
                };
                pane.addEventListener('scroll', spy, { passive: true }); spy();
            }
        }
        const foldBtn0 = () => host.querySelector('#dlPrevFold');
        host.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
            this.tab = b.getAttribute('data-tab') === 'size' ? 'size' : 'stats';
            host.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
            const split = this.tab !== 'size';
            host.querySelector('.dl-split').hidden = !split;
            host.querySelectorAll('[data-pane]').forEach((x) => { const n = x.getAttribute('data-pane'); x.hidden = n === 'size' ? split : !split; });
            if (split && !this.prevCollapsed) this.startPreview(host, c); else this.stopPreview();
            if (foldBtn0()) foldBtn0().hidden = !split;
            this.saveState(true);
        }));
        const foldBtn = host.querySelector('#dlPrevFold');
        if (foldBtn) foldBtn.addEventListener('click', () => {
            this.prevCollapsed = !this.prevCollapsed;
            try { localStorage.setItem('vf_dev_library_prevfold_v1', this.prevCollapsed ? '1' : '0'); } catch (e) { /* ignore */ }
            host.querySelector('.dl-split').classList.toggle('no-prev', this.prevCollapsed);
            foldBtn.classList.toggle('on', !this.prevCollapsed);
            foldBtn.setAttribute('aria-checked', String(!this.prevCollapsed));
            if (this.prevCollapsed) this.stopPreview(); else this.startPreview(host, c);
        });
        if (this.tab !== 'size' && !this.prevCollapsed) this.startPreview(host, c);
        host.querySelectorAll('[data-sl]').forEach((sl) => {
            const num = host.querySelector('input[type=number][data-i="' + sl.getAttribute('data-sl') + '"]');
            sl.addEventListener('input', () => { num.value = sl.value; });
            sl.addEventListener('change', () => num.dispatchEvent(new Event('change')));
            num.addEventListener('input', () => { if (isFinite(Number(num.value))) sl.value = num.value; });
        });
        this.bindLoot(host, c, obj);
        this.bindUpgrades(host, c);
        this.bindDual(host);
        if (c.id === 'abilities') { this.bindFaction(host); this.bindVariants(host); }
        if (c.id === 'ships') this.bindShipBonus(host);
        this.bindPickers(host);
        host.querySelectorAll('[data-idk]').forEach((inp) => inp.addEventListener('input', () => {
            const k = inp.getAttribute('data-idk'), box = inp.closest('.dl-idf');
            if (!box) return;
            if (k === 'icon') { const t = box.querySelector('[data-idico]'); if (t) t.innerHTML = this.iconHtml(inp.value, this.itemColor(c.get(this.sel), c.id, this.sel), 28); }
            if (k === 'faction') {
                const f = this.factionList().find((x) => x.id === inp.value.trim().toLowerCase()), t = box.querySelector('[data-idfac]');
                if (t) { const clr = f ? f.color : '#d8c070'; t.style.color = clr; t.innerHTML = (f ? this.factionBadgeInline(f) : this.svgIcon('identity', clr, 22)) + `<span>${this.esc(f ? f.label : (inp.value || 'NONE'))}</span>`; }
            }
        }));
        host.querySelectorAll('[data-i]').forEach((inp) => inp.addEventListener('change', () => {
            const [p, old] = leaves[Number(inp.getAttribute('data-i'))];
            let val = inp.type === 'checkbox' ? inp.checked : (typeof old === 'number' ? Number(inp.value) : inp.value);
            if (typeof old === 'number' && !isFinite(val)) return;
            this.commit(c, p, val);
        }));
        host.querySelector('#dlReset').addEventListener('click', () => {
            if (!window.confirm('Reset "' + this.sel + '" to its factory values?')) return;
            try { c.reset(this.sel); } catch (e) { /* no factory entry */ }
            this.renderList();
            this.toast('RESET');
        });
    }

    /** Stat clusters: [id, label, icon key, color, key matcher]. First match wins. */
    clusterOf(key) {
        const k = String(key);
        const C = DEV_LIB_CLUSTERS;
        for (let i = 0; i < C.length - 1; i++) if (C[i].re.test(k)) return C[i];
        return C[C.length - 1];
    }

    sliderBounds(v) {
        const a = Math.max(Math.abs(v), 1);
        const mag = Math.pow(10, Math.floor(Math.log10(a)));
        const max = Math.ceil((a * 2) / mag) * mag;
        return { min: v < 0 ? -max : 0, max: max, step: Number.isInteger(v) ? 1 : (max > 20 ? 0.1 : 0.01) };
    }

    /** Fine ranges / steps for projectile properties (and number-input step). */
    fineSpec(key) {
        return {
            width: { min: 0.5, max: 6, step: 0.1 }, height: { min: 1, max: 24, step: 0.25 }, bulletCount: { min: 1, max: 12, step: 1 },
            spreadAngle: { min: 0, max: 1.57, step: 0.005 }, bulletSpacing: { min: 0, max: 20, step: 0.25 }, waveAmp: { min: 0, max: 6, step: 0.05 },
            shotChargeTime: { min: 0, max: 3000, step: 10 }, shotChargeMult: { min: 1, max: 8, step: 0.1 }, burstCount: { min: 1, max: 10, step: 1 }, burstDelay: { min: 20, max: 400, step: 5 },
            lightRadius: { min: 4, max: 40, step: 0.5 }, lightIntensity: { min: 0, max: 1, step: 0.01 }
        }[key] || null;
    }

    sliderHtml(v, attr, key) {
        const fine = key ? this.fineSpec(key) : null;
        const b = fine ? { min: fine.min, max: Math.max(fine.max, v), step: fine.step } : this.sliderBounds(v);
        return `<input type="range" class="dl-slider" ${attr} min="${b.min}" max="${b.max}" step="${b.step}" value="${v}">`;
    }

    /** Group [path,value,i] rows by cluster, in cluster order. */
    clusterRows(rows, keyOf) {
        const groups = {};
        rows.forEach((r) => { const cl = this.clusterOf(keyOf(r)); (groups[cl.id] = groups[cl.id] || { cl: cl, rows: [] }).rows.push(r); });
        return DEV_LIB_CLUSTERS.filter((cl) => groups[cl.id]).map((cl) => groups[cl.id]);
    }

    upgradeBucket(catId) { return { weapons: 'weapons', defense: 'defenses', abilities: 'abilities', energy: 'energy' }[catId] || null; }

    /** Per-part upgrade tracks (EQUIPMENT tab): which tracks this part offers, max level and cost factor. Saved in the loot meta and read by economyConfig. */
    upgradesHtml(c, obj) {
        const bucket = this.upgradeBucket(c.id);
        if (!bucket || typeof economyConfig === 'undefined' || !economyConfig.itemUpgradeTrackDefs) return '';
        const defs = economyConfig.itemUpgradeTrackDefs[bucket] || {};
        const ov = (this.allMeta()[c.id + ':' + this.sel] || {}).upgrades || {};
        const icon = { dmg: 'damage', rof: 'cooldown', range: 'speed', reflect: 'defense', blast: 'energyCost', chain: 'speed', capacity: 'capacity', harden: 'defense', regen: 'regen', cooldown: 'cooldown', potency: 'damage', duration: 'cooldown' };
        const rows = Object.keys(defs).filter((k) => {
            const d = defs[k]; return !d.weaponIds || !d.weaponIds.length || d.weaponIds.indexOf(String(this.sel).toLowerCase()) !== -1;
        }).map((k) => {
            const d = defs[k], o = ov[k] || {};
            const on = o.enabled !== false, ml = o.maxLevel != null ? o.maxLevel : d.maxLevel, cm = o.costMul != null ? o.costMul : d.costMul;
            return `<div class="dl-uprow${on ? '' : ' off'}" data-up="${k}"><span class="dl-uplab">${this.svgIcon(icon[k] || 'upgrade', '#6fe07a', 20)}<b>${this.esc(d.label)}</b><small>${this.esc(d.desc || '')}</small></span>` +
                `<label class="dl-upf" title="Track on / off for this part"><input type="checkbox" data-upk="${k}" data-upf="enabled"${on ? ' checked' : ''}><i></i></label>` +
                `<label class="dl-upf"><small>MAX LV</small><input type="number" min="1" max="10" step="1" data-upk="${k}" data-upf="maxLevel" value="${ml}"></label>` +
                `<label class="dl-upf"><small>COST ×</small><input type="number" min="0.1" max="5" step="0.05" data-upk="${k}" data-upf="costMul" value="${cm}"></label></div>`;
        }).join('');
        if (!rows) return '';
        return `<section class="dl-cluster dl-upsec" data-cl="upgrade" style="--cc:#6fe07a"><h4 class="dl-cl-head" style="--cc:#6fe07a">${this.svgIcon('upgrade', '#6fe07a', 28)}<span>UPGRADE OPTIONS</span><i>${Object.keys(defs).length}</i></h4><div class="dl-upgrades">${rows}</div></section>`;
    }

    bindUpgrades(host, c) {
        host.querySelectorAll('[data-upk]').forEach((inp) => inp.addEventListener('change', () => {
            const id = this.sel, key = c.id + ':' + id;
            const all = this.allMeta(), cur = (all[key] || {}).upgrades || {};
            const k = inp.getAttribute('data-upk'), f = inp.getAttribute('data-upf');
            const t = Object.assign({}, cur[k] || {});
            if (f === 'enabled') { t.enabled = inp.checked; const row = inp.closest('.dl-uprow'); if (row) row.classList.toggle('off', !inp.checked); }
            else { const v = Number(inp.value); if (!isFinite(v) || v <= 0) return; t[f] = f === 'maxLevel' ? Math.max(1, Math.min(10, Math.round(v))) : v; }
            this.setMeta(c.id, id, { upgrades: Object.assign({}, cur, { [k]: t }) });
            this.toast('SAVED');
        }));
    }

    /** Icon button bar above the settings: one button per section, jumps to it. */
    secNavHtml(groups, c) {
        const items = groups.map((g) => ({ id: g.cl.id, label: g.cl.label, color: g.cl.color, icon: g.cl.id }));
        items.push({ id: 'loot', label: 'LOOT', color: '#ffb23c', icon: 'gem' });
        if (this.upgradeBucket(c.id)) items.push({ id: 'upgrade', label: 'UPGRADES', color: '#6fe07a', icon: 'upgrade' });
        return `<div class="dl-secnav">` + items.map((i) => `<button type="button" class="dl-secbtn" data-secnav="${i.id}" title="${this.esc(i.label)}" style="--sc:${i.color}">${this.svgIcon(i.icon, i.color, 20)}</button>`).join('') + `</div>`;
    }

    clusterHead(cl, n) {
        return `<h4 class="dl-cl-head" style="--cc:${cl.color}">${this.svgIcon(cl.id, cl.color, 28)}<span>${cl.label}</span><i>${n}</i></h4>`;
    }

    // ---- SIZE tab: how a weapon scales when seated in an S / M / L slot (applied in the game) ----
    sizeTable(id) {
        const t = (this.allMeta()['weapons:' + id] || {}).sizeTable || {};
        const row = (k) => Object.assign({ damage: 1, speed: 1, cooldown: 1 }, t[k] || {});
        return { S: row('S'), M: row('M'), L: row('L') };
    }

    sizeHtml(c, obj) {
        if (c.id !== 'weapons') return '<div class="dl-prev-note">Slot-Größen-Skalierung gibt es nur für Waffen.</div>';
        const t = this.sizeTable(this.sel);
        const cols = [['damage', 'DAMAGE', 0.5, 3, '#ff9a3c', 'damage', 'DMG'], ['speed', 'SPEED', 0.5, 2, '#4fb3ff', 'speed', 'SPD'], ['cooldown', 'COOLDOWN', 0.3, 2, '#52e0d0', 'cooldown', 'CD ms']];
        const col = this.itemColor(obj, c.id, this.sel);
        const artOf = { S: this.artTileHtml(c.id, this.sel, obj, col, 0), M: this.artTileHtml(c.id, this.sel, obj, col, 1), L: this.artTileHtml(c.id, this.sel, obj, col, 2) };
        const zoom = { S: .6, M: .85, L: 1.3 };
        const cellSt = (clr) => `style="padding:8px 10px;border-left:3px solid ${clr};background:linear-gradient(90deg,${clr}1f,transparent 70%)"`;
        const rows = ['S', 'M', 'L'].map((sz) => {
            const variant = `<span class="dl-sz-var" style="display:inline-flex;align-items:center;gap:8px"><span style="display:inline-block;zoom:${zoom[sz]};vertical-align:middle">${artOf[sz]}</span><b style="font-size:16px">${sz}</b></span>`;
            const inputs = cols.map(([k, , lo, hi, clr, , outLab]) => `<td class="dl-sz-in" ${cellSt(clr)}><div style="display:flex;align-items:center;gap:8px"><input type="number" step="0.01" min="0.05" data-sz="${sz}" data-k="${k}" value="${t[sz][k]}" style="flex:1;min-width:0;width:0">` +
                `<span style="min-width:48px;text-align:right;color:${clr};font-weight:700"><small style="display:block;font-size:8px;opacity:.7;letter-spacing:1px">${outLab}</small><span data-out="${k}"></span></span></div>` +
                `<input type="range" class="dl-slider" data-szs="${sz}" data-k="${k}" min="${lo}" max="${hi}" step="0.01" value="${t[sz][k]}" style="width:100%;margin-top:6px;accent-color:${clr}"></td>`).join('');
            return `<tr data-row="${sz}"><th style="min-width:110px;text-align:left">${variant}</th>${inputs}` +
                `<td ${cellSt('#6fe07a')}><div style="display:flex;gap:16px;color:#6fe07a;font-weight:700"><span><small style="display:block;font-size:8px;opacity:.7;letter-spacing:1px">DPS</small><span data-out="dps"></span></span><span><small style="display:block;font-size:8px;opacity:.7;letter-spacing:1px">Δ DPS</small><span data-out="delta"></span></span></div></td></tr>`;
        }).join('');
        const head = cols.map(([, lab, , , clr, ic]) => `<th style="text-align:left;color:${clr}"><span style="display:inline-flex;align-items:center;gap:6px">${this.svgIcon(ic, clr, 18)}${lab} ×</span></th>`).join('');
        return `<div class="dl-note-line">Multiplikatoren je Slotgröße, gelten im Spiel für diese Waffe (1,00 = unverändert). Basis: ${this.esc(this.nameOf(obj, this.sel))}.</div>` +
            `<table class="dl-sz" style="width:100%;table-layout:fixed;border-collapse:collapse"><thead><tr><th style="width:120px;text-align:left">SIZE</th>${head}<th style="width:150px;text-align:left;color:#6fe07a"><span style="display:inline-flex;align-items:center;gap:6px">${this.svgIcon('energyCost', '#6fe07a', 18)}DPS</span></th></tr></thead><tbody>${rows}</tbody></table>` +
            `<div class="dl-sz-actions"><button type="button" class="spe-btn" id="dlSzCurve">FILL STANDARD CURVE</button><button type="button" class="spe-btn" id="dlSzReset">RESET TO ×1</button></div>`;
    }

    bindSize(host, c, obj) {
        const tb = host.querySelector('.dl-sz');
        if (!tb) return;
        const id = this.sel;
        const refresh = () => {
            const w = c.get(id) || obj, t = this.sizeTable(id);
            const dps = (sz) => (Number(w.damage) || 0) * Math.max(1, w.bulletCount | 0) * t[sz].damage * 1000 / Math.max(50, (Number(w.cooldown) || 300) * t[sz].cooldown);
            const base = dps('S') || 1;
            ['S', 'M', 'L'].forEach((sz) => {
                const row = tb.querySelector('tr[data-row="' + sz + '"]');
                const set = (k, v) => { row.querySelector('[data-out="' + k + '"]').textContent = v; };
                set('damage', (Math.round((Number(w.damage) || 0) * t[sz].damage * 10) / 10));
                set('speed', (Math.round((Number(w.speed) || 0) * t[sz].speed * 10) / 10));
                set('cooldown', Math.round((Number(w.cooldown) || 0) * t[sz].cooldown));
                set('dps', dps(sz).toFixed(1));
                const d = (dps(sz) / base - 1) * 100;
                set('delta', (d >= 0 ? '+' : '') + d.toFixed(0) + '%');
            });
        };
        const save = (sz, k, v) => {
            if (!isFinite(v) || v <= 0) return;
            const t = this.sizeTable(id);
            t[sz][k] = Math.round(v * 100) / 100;
            this.setMeta('weapons', id, { sizeTable: t });
            if (this._sizeMulCacheReset) this._sizeMulCacheReset();
            refresh();
            this.toast('SAVED');
        };
        tb.querySelectorAll('[data-sz]').forEach((inp) => inp.addEventListener('change', () => {
            save(inp.getAttribute('data-sz'), inp.getAttribute('data-k'), Number(inp.value));
            const sl = tb.querySelector('[data-szs="' + inp.getAttribute('data-sz') + '"][data-k="' + inp.getAttribute('data-k') + '"]'); if (sl) sl.value = inp.value;
        }));
        tb.querySelectorAll('[data-szs]').forEach((sl) => {
            const num = () => tb.querySelector('[data-sz="' + sl.getAttribute('data-szs') + '"][data-k="' + sl.getAttribute('data-k') + '"]');
            sl.addEventListener('input', () => { num().value = sl.value; });
            sl.addEventListener('change', () => save(sl.getAttribute('data-szs'), sl.getAttribute('data-k'), Number(sl.value)));
        });
        const fill = (table) => {
            this.setMeta('weapons', id, { sizeTable: table });
            this.renderDetail();
        };
        host.querySelector('#dlSzCurve').addEventListener('click', () => fill({
            S: { damage: 1, speed: 1, cooldown: 1 }, M: { damage: 1.2, speed: 1.05, cooldown: 0.94 }, L: { damage: 1.45, speed: 1.1, cooldown: 0.88 }
        }));
        host.querySelector('#dlSzReset').addEventListener('click', () => fill({
            S: { damage: 1, speed: 1, cooldown: 1 }, M: { damage: 1, speed: 1, cooldown: 1 }, L: { damage: 1, speed: 1, cooldown: 1 }
        }));
        refresh();
    }

    // ---- PREVIEW tab: short firing simulation (muzzle, flight path, impact) for weapons ----
    previewHtml(c, obj) {
        if (c.id !== 'weapons' && c.id !== 'abilities') {
            const stats = Object.keys(obj).filter((k) => typeof obj[k] === 'number' && k.charAt(0) !== '_').slice(0, 8)
                .map((k) => `<span class="dl-chip"><b>${this.esc(k)}</b>${obj[k]}</span>`).join('');
            return `<div class="dl-prev-note">No projectile for this item type.</div><div class="dl-prev-chips">${stats}</div>` + (c.id === 'abilities' ? this.factionPreviewHtml(obj) : '') + (c.id === 'ships' ? this.shipBonusPreviewHtml() : '');
        }
        const ships = (typeof shipConfigManager !== 'undefined' && shipConfigManager.getTypeIds) ? shipConfigManager.getTypeIds() : [];
        const pv = this.prevState || (this.prevState = { manual: false, ship: null, enemy: null });
        if (!pv.ship || ships.indexOf(pv.ship) === -1) pv.ship = ships.indexOf('player') !== -1 ? 'player' : (ships[0] || null);
        const facs = this.factionList();
        const wf = String((obj && obj.faction) || '').toLowerCase();
        if (!pv.enemy) pv.enemy = (facs.find((f) => f.id !== wf) || facs[0] || { id: 'kronax' }).id;
        const shipOpts = ships.map((i) => `<option value="${this.esc(i)}"${i === pv.ship ? ' selected' : ''}>${this.esc(this.nameOf(shipConfigManager.getConfig(i), i))}</option>`).join('');
        const enemyOpts = facs.map((f) => `<option value="${f.id}"${f.id === pv.enemy ? ' selected' : ''}>${this.esc(f.label)}</option>`).join('');
        return `<div class="dl-prev-ctl"><label>SHIP<select id="dlPrevShip">${shipOpts}</select></label><label>ENEMY<select id="dlPrevEnemy">${enemyOpts}</select></label>` +
            `<button type="button" class="spe-btn${pv.manual ? ' on' : ''}" id="dlPrevMode">${pv.manual ? 'MANUAL' : 'AUTO'}</button>` +
            `<button type="button" class="spe-btn${pv.split ? ' on' : ''}" id="dlPrevSplit" title="M-Slot in zwei S-Waffen links und rechts am Schiff teilen">${pv.split ? '◧ SPLIT 2×S' : '◧ SPLIT'}</button></div>` +
            `<div class="dl-prev"><canvas id="dlPrev" width="360" height="400" tabindex="0"></canvas><div class="dl-prev-hint" id="dlPrevHint">${pv.manual ? 'WASD / ARROWS move · SPACE or click fire' : 'Autopilot tracks the nearest enemy'}</div></div>` + (c.id === 'abilities' ? this.factionPreviewHtml(obj) : '');
    }

    stopPreview() {
        if (this._prevRaf) cancelAnimationFrame(this._prevRaf);
        this._prevRaf = 0;
        if (this._prevCleanup) { this._prevCleanup(); this._prevCleanup = null; }
        if (this._prevKeys) { document.removeEventListener('keydown', this._prevKeys.down, true); document.removeEventListener('keyup', this._prevKeys.up, true); this._prevKeys = null; }
    }

    /** Offscreen image of a player ship, drawn by the game's own ship renderer. */
    prevShipImage(shipId, size) {
        const cache = this._prevImgs || (this._prevImgs = new Map());
        const ck = 'p|' + shipId + '|' + size;
        if (cache.has(ck)) return cache.get(ck);
        let img = null;
        try {
            if (typeof shipRenderer !== 'undefined' && shipRenderer.renderShipPreview && typeof shipConfigManager !== 'undefined') {
                if (shipRenderer.init) shipRenderer.init();
                img = document.createElement('canvas'); img.width = size; img.height = size;
                shipRenderer.renderShipPreview(img, shipConfigManager.getMergedModel(shipId), 1);
            }
        } catch (e) { img = null; }
        if (img) cache.set(ck, img);
        return img;
    }

    /** Offscreen image of a faction enemy (same hull builder as the game). */
    prevEnemyImage(factionId, size) {
        const cache = this._prevImgs || (this._prevImgs = new Map());
        const ck = 'e|' + factionId + '|' + size;
        if (cache.has(ck)) return cache.get(ck);
        let img = null;
        try {
            if (typeof factionShipStyles !== 'undefined' && factionShipStyles.resolveFactionShipVisual) {
                const vis = factionShipStyles.resolveFactionShipVisual({ faction: factionId, enemyClass: 'assault' });
                const model = vis && vis.model;
                img = document.createElement('canvas'); img.width = size; img.height = size;
                if (model && typeof shipRenderer !== 'undefined' && shipRenderer.renderShipPreview) {
                    if (shipRenderer.init) shipRenderer.init();
                    shipRenderer.renderShipPreview(img, model, 1);
                } else if (model && model.sprite) {
                    const g = model.sprite, cell = Math.max(1, Math.floor(size / Math.max(g.length, g[0].length)));
                    const cx = img.getContext('2d');
                    for (let r = 0; r < g.length; r++) for (let q = 0; q < g[r].length; q++) { const px = g[r][q]; if (!px) continue; cx.fillStyle = (model.colors && model.colors[px]) || '#bbb'; cx.fillRect(q * cell, r * cell, cell, cell); }
                }
            }
        } catch (e) { img = null; }
        if (img) cache.set(ck, img);
        return img;
    }

    startPreview(host, c0) {
        this.stopPreview();
        // Abilities are previewed with a stand-in weapon (laser); the ability itself shows as a pulse + cooldown ring around the ship
        const abil = c0.id === 'abilities' ? c0.get(this.sel) : null;
        const c = abil ? DEV_LIB_CATS.find((x) => x.id === 'weapons') : c0;
        const selId = abil ? (c.ids().indexOf('laser') !== -1 ? 'laser' : c.ids()[0]) : this.sel;
        const cv = host.querySelector('#dlPrev');
        if (!cv) return;
        // arena buffer = displayed size (the preview column fills the free space), so nothing is letterboxed or distorted
        { const r = cv.getBoundingClientRect(); if (r.width > 80 && r.height > 80) { cv.width = Math.round(r.width); cv.height = Math.round(r.height); } }
        const id = selId, ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
        ctx.imageSmoothingEnabled = false;
        const ZM = 0.62, S = 3 * ZM, SHIP = Math.round(56 * ZM), FOE = Math.round(52 * ZM);
        const pv = this.prevState;
        const isMissile = (() => { try { return this.weaponTypeId(c.get(selId), selId) === 'missile'; } catch (e) { return false; } })();
        const mkBoom = (x, y, R) => {
            const sparks = [], smoke = [], cols = ['#fff3c0', '#ffc24a', '#ff8a2a', '#ff5a22'];
            for (let q = 0; q < 22; q++) sparks.push({ a: Math.random() * 6.283, v: 0.5 + Math.random() * 0.7, s: 1 + Math.floor(Math.random() * 3), c: cols[q % 4] });
            for (let q = 0; q < 6; q++) smoke.push({ a: Math.random() * 6.283, r: R * (0.18 + Math.random() * 0.14) });
            return { x: x, y: y, t: 0, boom: true, R: R, sparks: sparks, smoke: smoke };
        };
        const st = { bullets: [], fx: [], next: 0, last: performance.now(), t: 0, px: W / 2, py: H - 64, foes: [], keys: {}, mouse: false };
        const spawnFoe = (i) => ({ i: i, hp: 120, max: 120, x: 70 + i * 110, y: 70 + (i % 2) * 34, ph: i * 1.7, dead: 0, flash: 0 });
        for (let i = 0; i < 3; i++) st.foes.push(spawnFoe(i));
        const stars = [];
        for (let i = 0; i < 46; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, s: 0.4 + Math.random() * 1.4 });
        let chipSig = '';
        const chips = abil ? null : host.querySelector('#dlPrevChips');
        // what the ability actually does in the preview: classify by id / cluster, boost scales with tier
        const aeff = (() => {
            if (!abil) return null;
            const k = String(this.sel).toLowerCase(), cl = String(abil.cluster || '').toLowerCase(), tier = Math.max(1, Number(abil.tier) || 1);
            const m = 1 + 0.18 * tier;
            if (/shield|armor|reflect|mirror|adaptive|divert|absorb|barrier/.test(k) || cl === 'defense') return { kind: 'shield', label: 'SHIELD', stat: 'ABSORB', mul: m, color: '#4fb3ff' };
            if (/regen|repair|heal|nano/.test(k)) return { kind: 'heal', label: 'REPAIR', stat: 'HP / s', mul: m, color: '#6fe07a' };
            if (/boost|thruster|speed|dash|engine|maneuv|balanced/.test(k) || cl === 'movement') return { kind: 'speed', label: 'SPEED', stat: 'SPEED', mul: m, color: '#52e0d0' };
            if (/energy|reactor|battery|capacitor/.test(k) || cl === 'energy') return { kind: 'energy', label: 'ENERGY', stat: 'REGEN', mul: m, color: '#ffe14a' };
            if (/charge|overcharge|cannon/.test(k)) return { kind: 'charge', label: 'CHARGE SHOT', stat: 'DMG', mul: 1 + 0.6 * tier, color: '#ff9a3c' };
            return { kind: 'damage', label: 'DAMAGE', stat: 'DMG', mul: m, color: '#ff5a5a' };
        })();
        st.hp = 1; st.en = 0.6; st.ch = 0; st.inc = []; st.incNext = 900; st.ripple = [];
        const ab = abil ? { on: false, t: 0 } : null;
        const abChips = () => {
            const chh = host.querySelector('#dlPrevChips');
            if (!chh || !abil) return;
            const ac = aeff.color, pct = Math.round((aeff.mul - 1) * 100);
            const one = (k, v, ic) => `<span class="dl-chip dl-chip-c" title="${k}" style="--cc:${ac}"><span class="dl-chip-ico">${this.svgIcon(ic || 'upgrade', ac, 20)}</span><b>${k}</b><span class="dl-chip-val">${this.esc(v)}</span></span>`;
            const live = ab.on ? 'ACTIVE' : 'READY';
            chh.innerHTML = one('EFFECT', aeff.label, 'upgrade') + one(aeff.stat, '+' + pct + '%', 'damage') + one('TIER', abil.tier != null ? abil.tier : '—', 'tier') + one('STATE', live, 'cooldown');
        };
        abChips();
        const shipSel = host.querySelector('#dlPrevShip'), enemySel = host.querySelector('#dlPrevEnemy'), modeBtn = host.querySelector('#dlPrevMode');
        if (shipSel) shipSel.onchange = () => { pv.ship = shipSel.value; };
        if (enemySel) enemySel.onchange = () => { pv.enemy = enemySel.value; };
        const setManual = (on) => {
            pv.manual = on;
            if (modeBtn) { modeBtn.textContent = on ? 'MANUAL' : 'AUTO'; modeBtn.classList.toggle('on', on); }
            if (hint) hint.textContent = on ? 'WASD / ARROWS move · SPACE or click fire (manual)' : 'Autopilot tracks the nearest enemy';
            st.keys = {}; st.mouse = false;
            if (on) { if (document.activeElement && document.activeElement.blur && document.activeElement !== cv) document.activeElement.blur(); cv.focus(); }
        };
        if (modeBtn) modeBtn.onclick = () => setManual(!pv.manual);
        const splitBtn = host.querySelector('#dlPrevSplit');
        if (splitBtn) splitBtn.onclick = () => { pv.split = !pv.split; splitBtn.classList.toggle('on', pv.split); splitBtn.textContent = pv.split ? '◧ SPLIT 2×S' : '◧ SPLIT'; chipSig = ''; };
        if (shipSel) shipSel.onchange = () => { pv.ship = shipSel.value; shipSel.blur(); };
        if (enemySel) enemySel.onchange = () => { pv.enemy = enemySel.value; enemySel.blur(); };
        const typing = (e) => { const t = e.target && e.target.tagName; return t === 'INPUT' || t === 'TEXTAREA'; };
        const keyName = (e) => ({ ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ArrowDown: 'd', s: 'd', S: 'd', ' ': 'f' }[e.key] || null);
        this._prevKeys = {
            down: (e) => {
                if (typing(e)) return;
                const k = keyName(e);
                if (!k) return;
                if (!pv.manual) { if (k === 'f' || e.target === document.body || e.target === cv) setManual(true); else return; }
                st.keys[k] = true; e.preventDefault(); e.stopPropagation();
            },
            up: (e) => { const k = keyName(e); if (k) st.keys[k] = false; }
        };
        document.addEventListener('keydown', this._prevKeys.down, true);
        document.addEventListener('keyup', this._prevKeys.up, true);
        // Fire only while the button is actually held (listener re-armed on every press; also released on blur / leaving the field).
        cv.onmousedown = (e) => {
            if (e.button !== 0) return;
            if (!pv.manual) setManual(true);
            st.mouse = true; cv.focus();
            const rel = () => { st.mouse = false; window.removeEventListener('mouseup', rel, true); };
            window.addEventListener('mouseup', rel, true);
        };
        const release = () => { st.mouse = false; st.keys = {}; };
        window.addEventListener('blur', release);
        cv.addEventListener('blur', () => { st.keys = {}; });
        this._prevCleanup = () => window.removeEventListener('blur', release);
        cv.onmousemove = (e) => {
            if (!pv.manual || !(e.buttons & 1)) return;
            const r = cv.getBoundingClientRect();
            st.px = Math.max(SHIP / 2, Math.min(W - SHIP / 2, (e.clientX - r.left) / r.width * W));
            st.py = Math.max(110, Math.min(H - SHIP / 2, (e.clientY - r.top) / r.height * H));
        };

        const alive0 = () => st.foes.filter((f) => f.dead <= 0);
        const frame = (now) => {
            if (!cv.isConnected) return;
            const dt = Math.min(50, now - st.last); st.last = now; st.t += dt / 1000;
            const w = c.get(id);
            if (!w) return;
            const col = this.itemColor(w, c.id, id);
            const n = Math.max(1, w.bulletCount | 0), sp = Number(w.spreadAngle) || 0, gap = (Number(w.bulletSpacing) || 0) * S;
            const spd = Math.max(1, Number(w.speed) || 8) * 54, cd = Math.max(80, Number(w.cooldown) || 300);
            const dmg = Number(w.damage) || 1;

            // --- ability simulation: a periodic trigger applies the ability to the ship (stat boost / charge / shield / repair) ---
            let aMulDmg = 1, aMulSpeed = 1, aShield = false, aCharged = false;
            if (aeff) {
                const per = Math.min(6000, Math.max(2600, Number(abil.cooldown) || 4200)), ph = (now % per) / per;
                const was = ab.on; ab.ph = ph; ab.on = ph < 0.55;
                if (was !== ab.on) abChips();
                if (aeff.kind === 'damage' && ab.on) aMulDmg = aeff.mul;
                if (aeff.kind === 'speed' && ab.on) aMulSpeed = aeff.mul;
                if (aeff.kind === 'shield' && ab.on) aShield = true;
                if (aeff.kind === 'heal' && ab.on) st.hp = Math.min(1, st.hp + dt * 0.00045 * aeff.mul);
                if (aeff.kind === 'energy') st.en = Math.min(1, st.en + dt * 0.00012 * (ab.on ? aeff.mul * 3 : 1)); else st.en = Math.min(1, st.en + dt * 0.00012);
                if (aeff.kind === 'charge') {
                    st.ch = Math.min(1, ph / 0.7);
                    if (ph >= 0.7 && !ab.fired) { ab.fired = true; aCharged = true; }
                    if (ph < 0.1) ab.fired = false;
                }
                // incoming enemy fire so shield / repair have something to do
                if ((aeff.kind === 'shield' || aeff.kind === 'heal') && alive0().length) {
                    st.incNext -= dt;
                    if (st.incNext <= 0) { const f = alive0()[Math.floor(Math.random() * alive0().length)]; st.incNext = 750; st.inc.push({ x: f.x, y: f.y + 14, vx: (st.px - f.x) / 1.1, vy: (st.py - f.y) / 1.1, age: 0 }); }
                }
                for (let i = st.inc.length - 1; i >= 0; i--) {
                    const q = st.inc[i]; q.age += dt / 1000; q.x += q.vx * dt / 1000; q.y += q.vy * dt / 1000;
                    if (Math.hypot(q.x - st.px, q.y - st.py) < SHIP * 0.75 || q.y > H) {
                        if (Math.hypot(q.x - st.px, q.y - st.py) < SHIP * 0.9) {
                            if (aShield) st.ripple.push({ x: q.x, y: q.y, t: 0 }); else { st.hp = Math.max(0.05, st.hp - 0.09); st.fx.push({ x: q.x, y: q.y, t: 0, big: false }); }
                        }
                        st.inc.splice(i, 1);
                    }
                }
                if (!st.inc.length && !aShield && aeff.kind !== 'heal') st.hp = Math.min(1, st.hp + dt * 0.0002);
            }

            // enemies sway; respawn when dead
            st.foes.forEach((f) => {
                if (f.dead > 0) { f.dead -= dt; if (f.dead <= 0) { f.hp = f.max; } return; }
                f.x = W / 2 + Math.sin(st.t * 0.7 + f.ph) * (W / 2 - 50) * (0.55 + 0.1 * f.i) + (f.i - 1) * 26;
                f.flash = Math.max(0, f.flash - dt);
            });
            const alive = st.foes.filter((f) => f.dead <= 0);

            // player: manual keys / autopilot
            const sp2 = 230 * aMulSpeed * dt / 1000;
            if (pv.manual) {
                if (st.keys.l) st.px -= sp2; if (st.keys.r) st.px += sp2; if (st.keys.u) st.py -= sp2; if (st.keys.d) st.py += sp2;
                st.px = Math.max(SHIP / 2, Math.min(W - SHIP / 2, st.px)); st.py = Math.max(110, Math.min(H - SHIP / 2, st.py));
            } else {
                const tgt = alive.slice().sort((a, b) => Math.abs(a.x - st.px) - Math.abs(b.x - st.px))[0];
                st.px += ((tgt ? tgt.x : W / 2) - st.px) * Math.min(1, dt * aMulSpeed / 220);
                st.py += ((H - 64) - st.py) * Math.min(1, dt / 220);
            }

            // fire
            st.next -= dt;
            const firing = pv.manual ? (st.keys.f || st.mouse) : true;
            if (st.next <= 0 && firing) {
                st.next = cd;
                // SPLIT: the M weapon becomes two S weapons, one on each side of the hull (S slot multipliers apply)
                const sx = pv.split ? [-SHIP * 0.62, SHIP * 0.62] : [0];
                const sm = pv.split ? this.sizeTable(id).S : { damage: 1, speed: 1, cooldown: 1 };
                if (pv.split) st.next = cd * sm.cooldown;
                sx.forEach((ox) => {
                    for (let i = 0; i < n; i++) {
                        const k = i - (n - 1) / 2, a = k * sp;
                        st.bullets.push({ x: st.px + ox + k * gap, x0: st.px + ox + k * gap, y: st.py - SHIP / 2 + (pv.split ? 18 : 0), vx: Math.sin(a) * spd * sm.speed, vy: -Math.cos(a) * spd * sm.speed, a: a, age: 0, hit: {}, dm: sm.damage * aMulDmg, boosted: aMulDmg > 1 });
                    }
                });
            } else if (st.next < 0) st.next = 0;
            if (aCharged) st.bullets.push({ x: st.px, x0: st.px, y: st.py - SHIP / 2, vx: 0, vy: -spd * 0.9, a: 0, age: 0, hit: {}, dm: aeff.mul, boosted: true, big: true });

            // --- draw
            ctx.fillStyle = '#04060a'; ctx.fillRect(0, 0, W, H);
            stars.forEach((q) => { q.y += q.s * dt / 18; if (q.y > H) { q.y = 0; q.x = Math.random() * W; } ctx.fillStyle = 'rgba(190,210,255,' + (0.25 + q.s * 0.25) + ')'; ctx.fillRect(q.x | 0, q.y | 0, q.s > 1 ? 2 : 1, q.s > 1 ? 2 : 1); });

            // enemies
            const foeImg = this.prevEnemyImage(pv.enemy, 64);
            st.foes.forEach((f) => {
                if (f.dead > 0) return;
                ctx.save();
                if (f.flash > 0) ctx.globalAlpha = 0.55 + 0.45 * Math.sin(now / 25);
                if (foeImg) ctx.drawImage(foeImg, f.x - FOE / 2, f.y - FOE / 2, FOE, FOE);
                else { ctx.fillStyle = '#7a3a3a'; ctx.fillRect(f.x - FOE / 2, f.y - FOE / 2, FOE, FOE); }
                ctx.restore();
                ctx.fillStyle = '#05060a'; ctx.fillRect(f.x - FOE * 0.45, f.y - FOE / 2 - 8, FOE * 0.9, 5);
                ctx.fillStyle = f.hp / f.max > 0.4 ? '#6fe07a' : '#ff6a4a'; ctx.fillRect(f.x - FOE * 0.45 + 1, f.y - FOE / 2 - 7, (FOE * 0.9 - 2) * Math.max(0, f.hp / f.max), 3);
            });

            // player ship (the game's own render)
            const shipImg = this.prevShipImage(pv.ship, 64);
            if (shipImg) ctx.drawImage(shipImg, st.px - SHIP / 2, st.py - SHIP / 2, SHIP, SHIP);
            else { ctx.fillStyle = '#9aa7b0'; ctx.fillRect(st.px - 14, st.py - 4, 28, 10); ctx.fillRect(st.px - 4, st.py - 12, 8, 10); }
            // ability preview visuals: incoming fire, shield bubble, speed lines, charge bar, HUD bars
            if (aeff) {
                const acol = aeff.color, ph = ab.ph || 0;
                ctx.save(); ctx.shadowBlur = 0;
                // enemy shots heading for the ship
                st.inc.forEach((q) => { ctx.fillStyle = '#ff6a4a'; ctx.fillRect(q.x - 1.5, q.y - 3, 3, 6); });
                if (aeff.kind === 'shield' && ab.on) {
                    const R = SHIP * 0.82, g = ctx.createRadialGradient(st.px, st.py, R * 0.4, st.px, st.py, R);
                    g.addColorStop(0, acol + '00'); g.addColorStop(0.8, acol + '33'); g.addColorStop(1, acol + 'cc');
                    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(st.px, st.py, R, 0, 7); ctx.fill();
                    ctx.strokeStyle = acol; ctx.lineWidth = 2; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(st.px, st.py, R, 0, 7); ctx.stroke();
                }
                for (let i = st.ripple.length - 1; i >= 0; i--) {
                    const r = st.ripple[i]; r.t += dt; const k = r.t / 380;
                    if (k >= 1) { st.ripple.splice(i, 1); continue; }
                    ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r.x, r.y, 4 + k * 16, 0, 7); ctx.stroke();
                }
                if (aeff.kind === 'speed' && ab.on) {
                    ctx.globalAlpha = 0.55; ctx.strokeStyle = acol; ctx.lineWidth = 2;
                    for (let i = -2; i <= 2; i++) { const lx = st.px + i * SHIP * 0.28, ly = st.py + SHIP * 0.35 + ((now / 30 + i * 13) % 30); ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly + 22 + Math.abs(i) * 3); ctx.stroke(); }
                }
                if (aeff.kind === 'heal' && ab.on) {
                    ctx.globalAlpha = 0.8; ctx.fillStyle = acol; const pr = 8;
                    for (let i = 0; i < 4; i++) { const px2 = st.px + Math.sin(now / 300 + i * 1.7) * SHIP * 0.5, py2 = st.py - ((now / 18 + i * 40) % (SHIP * 1.1)) + SHIP * 0.4; ctx.fillRect(px2 - 1, py2 - pr / 2, 2, pr); ctx.fillRect(px2 - pr / 2, py2 - 1, pr, 2); }
                }
                if (aeff.kind === 'damage' && ab.on) {
                    ctx.globalAlpha = 0.5 + 0.3 * Math.sin(now / 80); ctx.strokeStyle = acol; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(st.px, st.py, SHIP * 0.7, 0, 7); ctx.stroke();
                }
                // HUD under the ship: hull, energy, ability charge / cooldown
                const bwid = SHIP * 1.3, bx = st.px - bwid / 2, by = st.py + SHIP * 0.62;
                const bar = (yy, v, clr) => { ctx.globalAlpha = 1; ctx.fillStyle = '#05060a'; ctx.fillRect(bx - 1, yy - 1, bwid + 2, 5); ctx.fillStyle = clr; ctx.fillRect(bx, yy, bwid * Math.max(0, Math.min(1, v)), 3); };
                bar(by, st.hp, st.hp > 0.4 ? '#6fe07a' : '#ff6a4a');
                bar(by + 6, st.en, '#ffe14a');
                bar(by + 12, aeff.kind === 'charge' ? st.ch : (ab.on ? 1 - ph / 0.55 : (ph - 0.55) / 0.45), acol);
                ctx.restore();
            }
            // mounted weapons: the actual weapon art sits on the hull (one hardpoint per barrel, max 3), muzzle flash right after a shot
            {
                const key = id + '|' + col;
                if (st.wKey !== key) { st.wKey = key; st.wImg = new Image(); st.wImg.src = this.itemArt('weapons', id, w, col, 60, 1); }
                if (st.wImg && st.wImg.complete) {
                    const mounts = pv.split ? 2 : Math.min(3, Math.max(1, n)), WS = Math.round((pv.split ? 18 : 26) * ZM * 1.15), spanX = pv.split ? SHIP * 0.62 : SHIP * 0.3;
                    for (let q = 0; q < mounts; q++) {
                        const mx = st.px + (mounts === 1 ? 0 : (q / (mounts - 1) - 0.5) * 2 * spanX), my = st.py - SHIP / 2 + (pv.split ? 24 : 6);
                        ctx.imageSmoothingEnabled = false;
                        ctx.drawImage(st.wImg, mx - WS / 2, my - WS / 2, WS, WS);
                        const since = now - (st.lastShot || 0);
                        if (since < 90) { ctx.save(); ctx.globalAlpha = 1 - since / 90; ctx.fillStyle = '#ffffff'; ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(mx, my - WS / 2 + 2, 4, 0, 7); ctx.fill(); ctx.restore(); }
                    }
                }
            }
            // engine flame
            ctx.fillStyle = 'rgba(120,200,255,' + (0.55 + 0.25 * Math.sin(now / 60)) + ')'; ctx.fillRect(st.px - 3, st.py + SHIP / 2 - 6, 6, 8 + Math.sin(now / 45) * 3);

            // bullets
            ctx.shadowColor = col; ctx.shadowBlur = Math.min(14, (Number(w.lightRadius) || 12) / 2);
            for (let i = st.bullets.length - 1; i >= 0; i--) {
                const b = st.bullets[i];
                b.age += dt / 1000; b.y += b.vy * dt / 1000;
                b.x = b.x0 + b.vx * b.age + Math.sin(b.age * 7) * (Number(w.waveAmp) || 0) * 9;
                const bk = b.big ? 2.6 : b.boosted ? 1.5 : 1, bw = Math.max(2, (Number(w.width) || 2) * S) * bk, bh = Math.max(3, (Number(w.height) || 6) * S) * (b.big ? 1.8 : 1);
                ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
                ctx.fillStyle = b.boosted && aeff ? aeff.color : col; ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
                ctx.fillStyle = '#ffffff'; ctx.fillRect(-bw / 4, -bh / 2, Math.max(1, bw / 2), Math.max(2, bh / 3));
                ctx.restore();
                let remove = false;
                for (let k = 0; k < st.foes.length; k++) {
                    const f = st.foes[k];
                    if (f.dead > 0 || b.hit[k]) continue;
                    if (Math.abs(b.x - f.x) < FOE / 2 && Math.abs(b.y - f.y) < FOE / 2) {
                        b.hit[k] = true; f.hp -= dmg * (b.dm || 1) * 4; f.flash = 120;
                        if (isMissile) {
                            // splash: nearby foes take falloff damage, explosion scales with the weapon's damage
                            const R = 46 + Math.min(30, dmg * 0.8);
                            st.fx.push(mkBoom(b.x, b.y, R));
                            st.foes.forEach((g2, k2) => { if (k2 === k || g2.dead > 0) return; const d2 = Math.hypot(g2.x - b.x, g2.y - b.y); if (d2 < R) { g2.hp -= dmg * 2 * (1 - d2 / R); g2.flash = 120; if (g2.hp <= 0) { g2.dead = 900; st.fx.push(mkBoom(g2.x, g2.y, 56)); } } });
                        } else st.fx.push({ x: b.x, y: b.y, t: 0, big: false });
                        if (f.hp <= 0) { f.dead = 900; st.fx.push(isMissile ? mkBoom(f.x, f.y, 64) : { x: f.x, y: f.y, t: 0, big: true }); }
                        if (!w.pierce) { remove = true; break; }
                    }
                }
                if (remove || b.y < -20 || b.y > H + 20 || b.x < -20 || b.x > W + 20) st.bullets.splice(i, 1);
            }
            ctx.shadowBlur = 0;
            for (let i = st.fx.length - 1; i >= 0; i--) {
                const f = st.fx[i]; f.t += dt;
                if (f.boom) {
                    const k = f.t / 720;
                    if (k >= 1) { st.fx.splice(i, 1); continue; }
                    const e = 1 - Math.pow(1 - k, 3);
                    ctx.save(); ctx.shadowBlur = 0;
                    // smoke puffs
                    f.smoke.forEach((sm) => { const r = sm.r * (0.4 + e); ctx.globalAlpha = Math.max(0, 0.5 * (1 - k) * (k > 0.15 ? 1 : k / 0.15)); ctx.fillStyle = '#3a3633'; ctx.beginPath(); ctx.arc(f.x + Math.cos(sm.a) * f.R * 0.4 * e, f.y + Math.sin(sm.a) * f.R * 0.4 * e - k * 10, r, 0, 7); ctx.fill(); });
                    // fireball
                    if (k < 0.6) {
                        const fr = f.R * 0.55 * (0.35 + e), g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, fr);
                        g.addColorStop(0, 'rgba(255,255,230,' + (1 - k / 0.6) + ')'); g.addColorStop(0.35, 'rgba(255,190,60,' + 0.9 * (1 - k / 0.6) + ')'); g.addColorStop(0.75, 'rgba(255,90,30,' + 0.6 * (1 - k / 0.6) + ')'); g.addColorStop(1, 'rgba(120,30,10,0)');
                        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, fr, 0, 7); ctx.fill();
                    }
                    // shockwave ring
                    ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 3 * (1 - k) + 1; ctx.beginPath(); ctx.arc(f.x, f.y, f.R * e, 0, 7); ctx.stroke();
                    // sparks / debris
                    f.sparks.forEach((sp1) => { const d = sp1.v * e * f.R; ctx.globalAlpha = 1 - k; ctx.fillStyle = sp1.c; ctx.fillRect(f.x + Math.cos(sp1.a) * d - 1, f.y + Math.sin(sp1.a) * d + k * k * 14 - 1, sp1.s, sp1.s); });
                    ctx.restore();
                    continue;
                }
                const k = f.t / (f.big ? 420 : 260);
                if (k >= 1) { st.fx.splice(i, 1); continue; }
                ctx.strokeStyle = f.big ? '#ffb23c' : col; ctx.globalAlpha = 1 - k; ctx.lineWidth = f.big ? 3 : 2;
                ctx.beginPath(); ctx.arc(f.x, f.y, 4 + k * (f.big ? 34 : 16), 0, Math.PI * 2); ctx.stroke();
                ctx.globalAlpha = 1;
            }
            const sig = [w.damage, w.cooldown, w.bulletCount, w.spreadAngle, w.speed, w.pierce, w.waveAmp, pv.split].join('|');
            if (chips && sig !== chipSig) {
                chipSig = sig;
                const smS = pv.split ? this.sizeTable(id).S : { damage: 1, cooldown: 1 }, mc = pv.split ? 2 : 1;
                const dps = ((Number(w.damage) || 0) * smS.damage * n * mc * 1000 / (cd * smS.cooldown)).toFixed(1);
                const spec = { 'SHOTS/S': ['cooldown', '#ffb23c'], BULLETS: ['count', '#ffe14a'], DMG: ['damage', '#ff5a5a'], DPS: ['offense', '#ff9a3c'],
                    SPEED: ['speed', '#4fb3ff'], SPREAD: ['spread', '#6fe07a'], WAVE: ['wave', '#52e0d0'], PIERCE: ['pierce', '#b784ff'] };
                const chip = (k, v) => { const sp0 = spec[k] || ['other', '#d8c070']; const on = !(v === '—' || v === 'NO');
                    return `<span class="dl-chip dl-chip-c${on ? '' : ' off'}" title="${k}" style="--cc:${sp0[1]}"><span class="dl-chip-ico">${this.svgIcon(sp0[0], sp0[1], 20)}</span><b>${({ 'SHOTS/S': 'ROF', BULLETS: 'BUL', SPEED: 'SPD', SPREAD: 'SPR', WAVE: 'WAV', PIERCE: 'PRC' })[k] || k}</b><span class="dl-chip-val">${v}</span></span>`; };
                chips.innerHTML = chip('SHOTS/S', (1000 / cd).toFixed(2)) + chip('BULLETS', pv.split ? n + '×2' : n) + chip('DMG', w.damage) + chip('DPS', dps)
                    + chip('SPEED', w.speed) + chip('SPREAD', sp ? Math.round(sp * 57.3) + '°' : '—') + chip('WAVE', w.waveAmp || '—') + chip('PIERCE', w.pierce ? 'YES' : 'NO');
            }
            this._prevRaf = requestAnimationFrame(frame);
        };
        this._prevRaf = requestAnimationFrame(frame);
    }

    lootHtml(c, obj) {
        const m = this.getMeta(c.id, this.sel);
        const col = (DEV_LIB_RARITIES.find((r) => r.id === m.rarity) || DEV_LIB_RARITIES[0]).color;
        return `<div class="dl-loot" data-cl="loot" style="--rc:${col}"><h4>LOOT</h4>` +
            `<div class="dl-loot-top"><div class="dl-field dl-pick-field"><span>rarity</span>${this.rarityHtml('dlRarity', m.rarity)}</div>` +
            (c.id === 'weapons' ? `<div class="dl-field dl-pick-field"><span>weaponType</span>${this.stepHtml('dlWType', DEV_LIB_WEAPON_TYPES.map((t) => ({ id: t.id, label: t.label, color: t.color, icon: 'wt_' + t.id })), this.weaponTypeId(obj, this.sel))}</div>` : '') +
            `<label class="dl-field"><span>dropRate</span><input type="number" step="any" min="0" id="dlDropRate" value="${m.dropRate}"></label></div>` +
            `<div class="dl-prev-note">Stat ranges: set them directly at the stat (range bar in OFFENSE) — a found copy rolls each value inside its range.</div></div>`;
    }

    /** Dual-handle range slider: drag either end, or drag the bar to shift the whole range. The text field shows "von – bis".
     *  Drag path is DOM-light: cached nodes, state in closure, one rAF-batched paint; saving happens once on release. */
    bindDual(host) {
        host.querySelectorAll('[data-dual]').forEach((el) => {
            const k = el.getAttribute('data-dual');
            const [bmin, bmax, step] = el.getAttribute('data-b').split(',').map(Number);
            const inMin = host.querySelector('input[data-rk="' + k + '"][data-rb="min"]');
            const inMax = host.querySelector('input[data-rk="' + k + '"][data-rb="max"]');
            const label = el.closest('label');
            const txt = label.querySelector('[data-rv]');
            const inLo = txt.querySelector('[data-rvlo]'), inHi = txt.querySelector('[data-rvhi]');
            const base = label.querySelector('input[data-i]');
            const fill = el.querySelector('.dl-dual-fill');
            const hMin = el.querySelector('[data-h="min"]'), hMax = el.querySelector('[data-h="max"]');
            const span = Math.max(1e-9, bmax - bmin);
            const clamp = (v) => Math.min(bmax, Math.max(bmin, v));
            const snap = (v) => Math.round(v / step) * step;
            const fmt = (v) => Math.round(v * 1000) / 1000;
            let lo = Number(inMin.value), hi = Number(inMax.value);
            let raf = 0, dragging = false;
            // The two number fields (von / bis) are animated directly.
            const ovLo = inLo, ovHi = inHi;
            let popReady = false;
            // Odometer roll on every step: the new digits slide in from above (direction follows the change).
            const pop = (n, dir) => {
                if (!popReady || !n.animate) return;
                n.animate([
                    { transform: 'translateY(' + (dir > 0 ? '70%' : '-70%') + ') scale(1.45)', opacity: 0.15, color: '#ffffff', textShadow: '0 0 14px #ffc85a' },
                    { transform: 'translateY(0) scale(1.25)', opacity: 1, color: '#ffffff', textShadow: '0 0 10px #ffc85a', offset: 0.6 },
                    { transform: 'translateY(0) scale(1)', opacity: 1, color: '#f1dfaa', textShadow: '0 0 0 transparent' }
                ], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
            };
            // While dragging, the affected number stays lit (inline style: independent of the stylesheet).
            const light = (n, on) => {
                n.style.color = on ? '#ffffff' : '';
                n.style.textShadow = on ? '0 0 10px #ffc85a' : '';
                n.style.transform = on ? 'scale(1.25)' : '';
                n.style.transition = 'transform .12s, color .12s, text-shadow .12s';
            };
            const lightFor = (mode, on) => { if (mode === 'min' || mode === 'bar') light(ovLo, on); if (mode === 'max' || mode === 'bar') light(ovHi, on); if (!on) { light(ovLo, false); light(ovHi, false); } };
            const paintNow = (force) => {
                raf = 0;
                const a = (clamp(lo) - bmin) / span * 100, b = (clamp(hi) - bmin) / span * 100;
                hMin.style.left = a + '%'; hMax.style.left = b + '%';
                fill.style.left = a + '%'; fill.style.width = (b > a ? b - a : 0) + '%';
                // Fields show the numbers; only the one that changed pops (von = left, bis = right).
                const sl = String(fmt(lo)), sh = String(fmt(hi));
                if (force || document.activeElement !== inLo) { if (inLo.value !== sl) { pop(inLo, Number(sl) - Number(inLo.value || sl)); inLo.value = sl; } }
                if (force || document.activeElement !== inHi) { if (inHi.value !== sh) { pop(inHi, Number(sh) - Number(inHi.value || sh)); inHi.value = sh; } }
            };
            const paint = (force) => { if (force) { paintNow(true); return; } if (!raf) raf = requestAnimationFrame(() => paintNow(false)); };
            const set = (l, h) => { lo = l; hi = h; paint(); };
            // Count the numbers over to their new values (affected: range text, handle bubbles), then bump the field.
            const tweenTo = (l, h, done) => {
                const l0 = lo, h0 = hi, t0 = performance.now(), D = 200;
                const tick = (now) => {
                    const t = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - t, 3);
                    lo = l0 + (l - l0) * e; hi = h0 + (h - h0) * e;
                    paintNow(true);
                    if (t < 1) requestAnimationFrame(tick); else { lo = l; hi = h; if (done) done(); }
                };
                requestAnimationFrame(tick);
            };
            let hit = 'both', lastMode = null;
            const mark = (which) => { hit = which; txt.classList.remove('dl-hit-min', 'dl-hit-max', 'dl-hit-both'); txt.classList.add('dl-hit-' + which); };
            const bump = () => { txt.classList.remove('dl-bump'); void txt.offsetWidth; txt.classList.add('dl-bump'); };
            const commit = () => {
                if (raf) { cancelAnimationFrame(raf); raf = 0; }
                inMin.value = fmt(lo); inMax.value = fmt(hi);
                const mid = (lo + hi) / 2;
                base.value = Number.isInteger(step) && step >= 1 ? Math.round(mid) : fmt(mid);
                // Save min + max together (separate change events overwrote each other's inputs).
                const catId = this.category().id, selId = this.sel;
                const ranges = Object.assign({}, this.getMeta(catId, selId).ranges);
                ranges[k] = { min: lo, max: hi, set: true };
                this.setMeta(catId, selId, { ranges: ranges });
                host.querySelectorAll('[data-rk="' + k + '"], [data-rs="' + k + '"]').forEach((x) => { x.value = x.getAttribute('data-rb') === 'min' ? lo : hi; });
                this.toast('SAVED');
                base.dispatchEvent(new Event('change'));
                paintNow(true);
                bump();
            };
            const startDrag = (mode, e) => {
                e.preventDefault();
                e.stopPropagation();
                const w = Math.max(1, el.getBoundingClientRect().width);
                const lo0 = lo, hi0 = hi, x0 = e.clientX;
                dragging = true; stopPulse();
                el.classList.add('is-drag'); txt.classList.add('dl-live');
                const move = (ev) => {
                    const dx = ev.clientX - x0;
                    if (mode === 'auto') { if (Math.abs(dx) < 3) return; mode = dx > 0 ? 'max' : 'min'; }
                    if (hit !== (mode === 'bar' ? 'both' : mode)) { mark(mode === 'bar' ? 'both' : mode); lastMode = mode; lightFor(mode, true); }
                    const dv = dx / w * span;
                    if (mode === 'min') set(Math.min(snap(clamp(lo0 + dv)), hi0), hi0);
                    else if (mode === 'max') set(lo0, Math.max(snap(clamp(hi0 + dv)), lo0));
                    else { const wd = hi0 - lo0; set(Math.min(bmax - wd, Math.max(bmin, snap(lo0 + dv))), 0); hi = lo + wd; paint(); }
                };
                const up = () => {
                    window.removeEventListener('pointermove', move, true);
                    window.removeEventListener('pointerup', up, true);
                    window.removeEventListener('pointercancel', up, true);
                    dragging = false;
                    lightFor(lastMode, false);
                    hov = null;
                    el.classList.remove('is-drag'); txt.classList.remove('dl-live');
                    setTimeout(() => txt.classList.remove('dl-hit-min', 'dl-hit-max', 'dl-hit-both'), 360);
                    commit();
                };
                window.addEventListener('pointermove', move, true);
                window.addEventListener('pointerup', up, true);
                window.addEventListener('pointercancel', up, true);
            };
            el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
            // Hover: the number(s) the part controls pulse and stay lit while the pointer rests on it.
            let hov = null; const pulses = [];
            const stopPulse = () => { while (pulses.length) { try { pulses.pop().cancel(); } catch (e) { /* gone */ } } };
            const hoverOn = (which) => {
                hov = which; stopPulse();
                const ns = which === 'min' ? [ovLo] : which === 'max' ? [ovHi] : [ovLo, ovHi];
                [ovLo, ovHi].forEach((n) => light(n, ns.indexOf(n) !== -1));
                if (!dragging) ns.forEach((n) => { if (n.animate) pulses.push(n.animate([{ transform: 'scale(1.25)', textShadow: '0 0 6px #ffc85a' }, { transform: 'scale(1.6)', textShadow: '0 0 16px #ffc85a' }], { duration: 480, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' })); });
            };
            const hoverOff = () => { hov = null; stopPulse(); if (!dragging) { light(ovLo, false); light(ovHi, false); } };
            [[hMin, 'min'], [hMax, 'max'], [fill, 'bar']].forEach(([n, w]) => {
                n.addEventListener('pointerenter', () => { if (!dragging) hoverOn(w); });
                n.addEventListener('pointerleave', () => { if (!dragging) hoverOff(); });
            });
            hMin.addEventListener('pointerdown', (e) => startDrag(Math.abs(hi - lo) < 1e-9 ? 'auto' : 'min', e));
            hMax.addEventListener('pointerdown', (e) => startDrag(Math.abs(hi - lo) < 1e-9 ? 'auto' : 'max', e));
            fill.addEventListener('pointerdown', (e) => startDrag('bar', e));
            el.addEventListener('pointerdown', (e) => {
                if (e.target !== el) return;
                const r = el.getBoundingClientRect();
                const v = snap(clamp(bmin + (e.clientX - r.left) / Math.max(1, r.width) * span));
                const tl = Math.abs(v - lo) <= Math.abs(v - hi) ? Math.min(v, hi) : lo, th = Math.abs(v - lo) <= Math.abs(v - hi) ? hi : Math.max(v, lo);
                mark(tl !== lo ? 'min' : 'max');
                tweenTo(tl, th, commit);
                setTimeout(() => txt.classList.remove('dl-hit-min', 'dl-hit-max', 'dl-hit-both'), 620);
            });
            const onField = (which) => () => {
                let l = Number(inLo.value), h = Number(inHi.value);
                if (!isFinite(l) || !isFinite(h)) { paint(true); return; }
                if (which === 'min' && l > h) h = l; if (which === 'max' && h < l) l = h;
                mark(which);
                const f = document.activeElement; if (f && f.blur) f.blur();
                tweenTo(l, h, () => { commit(); });
                setTimeout(() => txt.classList.remove('dl-hit-min', 'dl-hit-max', 'dl-hit-both'), 620);
            };
            inLo.addEventListener('change', onField('min'));
            inHi.addEventListener('change', onField('max'));
            inLo.addEventListener('blur', () => paint(true));
            inHi.addEventListener('blur', () => paint(true));
            paint(true);
            popReady = true;
        });
    }

    bindLoot(host, c, obj) {
        const id = this.sel;
        const rar = host.querySelector('#dlRarity');
        if (!rar) return;
        rar.addEventListener('change', () => {
            const r = DEV_LIB_RARITIES.find((x) => x.id === rar.value);
            const old = this.getMeta(c.id, id);
            const hadCustomRate = (this.allMeta()[c.id + ':' + id] || {}).dropRate != null;
            this.setMeta(c.id, id, { rarity: rar.value });
            if (!hadCustomRate) host.querySelector('#dlDropRate').value = r.weight;
            host.querySelector('.dl-loot').style.setProperty('--rc', r.color);
            this.updateRarityBadge(id);
            this.toast('SAVED');
        });
        const wt = host.querySelector('#dlWType');
        if (wt) wt.addEventListener('change', () => {
            this.setMeta(c.id, id, { weaponType: wt.value });
            const badge = document.querySelector('#dlList .dl-item[data-id="' + this.esc(id) + '"] .dl-icon');
            const info = this.badgeInfo(c.id, obj, id, '', '');
            if (badge) { badge.title = info.label; badge.style.setProperty('--dl-t', info.color); badge.innerHTML = this.iconHtml(info.icon, info.color); }
            this.toast('SAVED');
        });
        host.querySelector('#dlDropRate').addEventListener('change', (e) => {
            const v = Number(e.target.value);
            if (isFinite(v) && v >= 0) { this.setMeta(c.id, id, { dropRate: v }); this.toast('SAVED'); }
        });
        host.querySelectorAll('[data-rs]').forEach((sl) => {
            const num = () => host.querySelector('input[data-rk="' + sl.getAttribute('data-rs') + '"][data-rb="' + sl.getAttribute('data-rb') + '"]');
            sl.addEventListener('input', () => { num().value = sl.value; });
            sl.addEventListener('change', () => num().dispatchEvent(new Event('change')));
        });
        host.querySelectorAll('[data-rk]').forEach((inp) => inp.addEventListener('change', () => {
            const k = inp.getAttribute('data-rk');
            const ranges = Object.assign({}, this.getMeta(c.id, id).ranges);
            const cur = Object.assign({}, this.rangeOf(c.id, id, k, obj[k]), ranges[k]);
            const v = Number(inp.value);
            if (!isFinite(v)) return;
            cur[inp.getAttribute('data-rb')] = v;
            cur.set = true;
            if (cur.min > cur.max) { if (inp.getAttribute('data-rb') === 'min') cur.max = v; else cur.min = v; }
            ranges[k] = cur;
            this.setMeta(c.id, id, { ranges: ranges });
            host.querySelectorAll('[data-rk="' + k + '"], [data-rs="' + k + '"]').forEach((x) => { x.value = cur[x.getAttribute('data-rb')]; });
            this.toast('SAVED');
        }));
    }

    updateRarityBadge(id) {
        const b = document.querySelector('#dlList .dl-item[data-id="' + this.esc(id) + '"] .dl-rar');
        if (!b) return;
        const r = DEV_LIB_RARITIES.find((x) => x.id === this.getMeta(this.cat, id).rarity) || DEV_LIB_RARITIES[0];
        b.innerHTML = this.rarPips(r); b.title = r.label; b.style.setProperty('--rc', r.color);
    }

    commit(c, path, val) {
        const cur = JSON.parse(JSON.stringify(c.get(this.sel)));
        let t = cur;
        for (let i = 0; i < path.length - 1; i++) t = t[path[i]];
        t[path[path.length - 1]] = val;
        const patch = {};
        patch[path[0]] = cur[path[0]];
        // Economy views are replaced whole; managers merge shallowly.
        c.set(this.sel, (c.id === 'resources' || c.id === 'upgrades') ? cur : patch);
        this.toast('SAVED');
    }

    toast(msg) {
        const el = document.getElementById('dlCount');
        if (!el) return;
        const prev = el.textContent;
        el.textContent = msg;
        clearTimeout(this._tt);
        this._tt = setTimeout(() => { this.renderList && (el.textContent = prev); }, 900);
    }
}
const devLibraryEditorUI = new DevLibraryEditorUI();
window.devLibraryEditorUI = devLibraryEditorUI;
})();
