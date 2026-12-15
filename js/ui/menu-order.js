"use strict";

// Order of the Home Station tab rows. Reorder freely; moving an id between
// the lists moves it between the rows ('station' always stays in main).
//   main: the normal tab row
//   esc:  the row shown after pressing ESC
// Shift+C in the station (dev mode) lets you drag tabs to reorder them;
// that order is saved in the browser and overrides the lists below.
// '|' is a cluster divider (a line between tab groups) and can be moved like a tab.
// Available ids: play, travel, explorations, upgrade, hangar,
// missions, craft, shop, factions, profiles, settings, audio, assets,
// credits
// (Music Editor lives on the bezel AUDIO remote when widened.)
const MENU_ORDER = {
    main: [
        'station',
        'travel',
        'play',
        'explorations',
        '|',
        'tree',
        'upgrade',
        'hangar',
        'missions',
        'craft',
        '|',
        'shop'
    ],
    esc: [
        'settings',
        'audio',
        'assets',
        'credits'
    ]
};

// Built-in menu row order (before any saved order replaces it), for RESET.
const MENU_ORDER_DEFAULT_ESC = MENU_ORDER.esc.slice();

// Coarse navigation areas of the top bar. Each area is one big button; the
// tabs of the active area show up next to it as small icon tabs.
// The first tab of an area is where a click on the area lands first.
const MENU_AREAS = [
    { id: 'station', label: 'STATION', icon: 'hsStation', tabs: ['station', 'travel'], defaultTab: 'station' },
    { id: 'tree', label: 'SKILL TREE', icon: 'hsStation', tabs: ['tree'], defaultTab: 'tree' },
    { id: 'upgrade', label: 'UPGRADE', icon: 'hsUpgrade', tabs: ['upgrade'], defaultTab: 'upgrade' },
    // defaultTab: where a click on the area lands (PLAY / the galaxy map is
    // only opened on purpose).
    { id: 'hangar', label: 'HANGAR', icon: 'hsHangar', tabs: ['hangar', 'craft', 'shop'], defaultTab: 'hangar' },
    { id: 'missions', label: 'MISSIONS', icon: 'hsExplore', tabs: ['missions'], defaultTab: 'missions' },
    { id: 'factions', label: 'FACTIONS', icon: 'menuPeoples', tabs: ['factions', 'ffleet', 'ftrade', 'fcontracts'] }
    // WIKI left the navbar: it is a bezel key now (README modal, js/ui/readme-modal.js).
];

const MENU_ORDER_STORAGE_KEY = 'vf.menuOrder';

(function loadSavedMenuOrder() {
    try {
        const saved = JSON.parse(localStorage.getItem(MENU_ORDER_STORAGE_KEY) || 'null');
        if (!saved || !Array.isArray(saved.main) || !Array.isArray(saved.esc)) return;
        // Ids added to the defaults later still show up at the end of their row.
        const keepTab = (id) => id !== 'layout' && id !== 'components' && id !== 'portraits';
        const savedMain = saved.main.filter(keepTab);
        const esc = saved.esc.filter(keepTab);
        const known = savedMain.concat(esc);
        const isNew = (id) => id !== '|' && known.indexOf(id) === -1;
        // The mission board belongs right before CRAFT, not at the row's end.
        if (known.indexOf('missions') === -1 && savedMain.indexOf('craft') !== -1) {
            savedMain.splice(savedMain.indexOf('craft'), 0, 'missions');
        }
        const main = savedMain.concat(MENU_ORDER.main.filter((id) => isNew(id) && id !== 'station' && savedMain.indexOf(id) === -1));
        // Home Station became movable later: older saves get it back at the front.
        if (main.indexOf('station') === -1) main.unshift('station');
        // Orders saved before dividers existed: put the default dividers back
        // after the same tab they follow in the defaults.
        if (main.indexOf('|') === -1) {
            MENU_ORDER.main.forEach((id, i) => {
                if (id !== '|' || i === 0) return;
                const at = main.indexOf(MENU_ORDER.main[i - 1]);
                if (at !== -1) main.splice(at + 1, 0, '|');
            });
        }
        MENU_ORDER.main = main;
        // MUSIC editor moved to the bezel remote — drop stale ESC-menu entries.
        // AUDIO left SETTINGS: place it right after SETTINGS.
        if (known.indexOf('audio') === -1) {
            if (esc.indexOf('settings') !== -1) esc.splice(esc.indexOf('settings') + 1, 0, 'audio');
            else esc.unshift('audio');
        }
        MENU_ORDER.esc = esc.concat(MENU_ORDER.esc.filter((id) => isNew(id) && esc.indexOf(id) === -1))
            .filter((id) => id !== 'station' && id !== 'music');
    } catch (e) { /* ignore */ }
})();

// ---- Top bar order (dev mode: drag the area buttons and '|' dividers) ----
// A list of area ids, 'profiles', 'menu' and '|' dividers; normalised on every read so
// areas added or removed in the LAYOUT editor always appear exactly once.
const MENU_AREA_ORDER_KEY = 'vf.areaOrder';

function getAreaOrder() {
    const ids = MENU_AREAS.map((a) => a.id).concat(['profiles', 'menu']);
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(MENU_AREA_ORDER_KEY) || 'null'); } catch (e) { /* ignore */ }
    const out = [];
    (Array.isArray(saved) ? saved : []).forEach((id) => {
        if (id === '|') out.push('|');
        else if (ids.indexOf(id) !== -1 && out.indexOf(id) === -1) out.push(id);
    });
    ids.forEach((id) => {
        if (out.indexOf(id) !== -1) return;
        // Older saves had no UPGRADE area — keep it next to HANGAR, not at the end.
        if (id === 'upgrade' && out.indexOf('hangar') !== -1) {
            out.splice(out.indexOf('hangar'), 0, 'upgrade');
            return;
        }
        // SKILL TREE got its own area: older saves get it right before UPGRADE.
        if (id === 'tree' && out.indexOf('upgrade') !== -1) {
            out.splice(out.indexOf('upgrade'), 0, 'tree');
            return;
        }
        // MISSIONS is its own area now — keep it right after HANGAR on older saves.
        if (id === 'missions' && out.indexOf('hangar') !== -1) {
            out.splice(out.indexOf('hangar') + 1, 0, 'missions');
            return;
        }
        if (out.length && out[out.length - 1] !== '|') out.push('|');
        out.push(id);
    });
    return out;
}

function saveAreaOrder(list) {
    try { localStorage.setItem(MENU_AREA_ORDER_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
}

function saveMenuOrder() {
    try {
        localStorage.setItem(MENU_ORDER_STORAGE_KEY, JSON.stringify(MENU_ORDER));
    } catch (e) { /* ignore */ }
}

// ---- Area layout (DevMode → EDIT → MENU LAYOUT) ------------------------
// Saved as [{ id, tabs, defaultTab }] in the order of the areas; labels and
// icons always come from the defaults above. Tabs the save doesn't know
// (added later) go back into their default area.
const MENU_AREAS_STORAGE_KEY = 'vf.menuAreas';
const MENU_AREAS_DEFAULTS = MENU_AREAS.map((a) => Object.assign({}, a, { tabs: a.tabs.slice() }));

function applyMenuAreasLayout(layout) {
    if (!Array.isArray(layout) || !layout.length) return false;
    const byId = {};
    MENU_AREAS_DEFAULTS.forEach((a) => { byId[a.id] = a; });
    const allTabs = MENU_AREAS_DEFAULTS.flatMap((area) => area.tabs);
    // Tabs moved into the menu row stay there (not re-added to an area).
    const seen = {};
    (MENU_ORDER.esc || []).forEach((t) => { seen[t] = true; });
    const next = [];
    layout.forEach((entry) => {
        const base = entry && byId[entry.id];
        if (!base || next.some((a) => a.id === base.id)) return;
        const tabs = (Array.isArray(entry.tabs) ? entry.tabs : []).filter((t) => allTabs.indexOf(t) !== -1 && !seen[t]);
        tabs.forEach((t) => { seen[t] = true; });
        next.push(Object.assign({}, base, { tabs: tabs, defaultTab: entry.defaultTab || base.defaultTab }));
    });
    MENU_AREAS_DEFAULTS.forEach((base) => {
        let area = next.find((a) => a.id === base.id);
        if (!area) { area = Object.assign({}, base, { tabs: [] }); next.push(area); }
        base.tabs.forEach((t) => { if (!seen[t]) { seen[t] = true; area.tabs.push(t); } });
    });
    next.forEach((a) => { if (a.tabs.indexOf(a.defaultTab) === -1) a.defaultTab = a.tabs[0]; });
    MENU_AREAS.length = 0;
    next.forEach((a) => MENU_AREAS.push(a));
    return true;
}

function saveMenuAreas() {
    try {
        localStorage.setItem(MENU_AREAS_STORAGE_KEY, JSON.stringify(
            MENU_AREAS.map((a) => ({ id: a.id, tabs: a.tabs.slice(), defaultTab: a.defaultTab || null }))));
    } catch (e) { /* ignore */ }
}

function resetMenuAreas() {
    try { localStorage.removeItem(MENU_AREAS_STORAGE_KEY); } catch (e) { /* ignore */ }
    // The menu row goes back to its built-in order too.
    MENU_ORDER.esc = MENU_ORDER_DEFAULT_ESC.slice();
    if (typeof saveMenuOrder === 'function') saveMenuOrder();
    MENU_AREAS.length = 0;
    MENU_AREAS_DEFAULTS.forEach((a) => MENU_AREAS.push(Object.assign({}, a, { tabs: a.tabs.slice() })));
}

(function loadSavedMenuAreas() {
    try {
        let saved = JSON.parse(localStorage.getItem(MENU_AREAS_STORAGE_KEY) || 'null');
        if (!saved) return;
        // UPGRADE is its own top-level area again — pull it out of HANGAR (or any other area).
        let migrated = false;
        const next = saved.map((entry) => {
            if (!entry || !Array.isArray(entry.tabs)) return entry;
            if (entry.id === 'upgrade') {
                if (entry.tabs.length !== 1 || entry.tabs[0] !== 'upgrade') migrated = true;
                return Object.assign({}, entry, { tabs: ['upgrade'], defaultTab: 'upgrade' });
            }
            if (entry.tabs.indexOf('upgrade') === -1) return entry;
            migrated = true;
            const tabs = entry.tabs.filter((t) => t !== 'upgrade');
            const defaultTab = entry.defaultTab === 'upgrade' ? (tabs[0] || null) : entry.defaultTab;
            return Object.assign({}, entry, { tabs: tabs, defaultTab: defaultTab });
        });
        // MISSIONS became its own top-level area — pull it out of HANGAR.
        next.forEach((entry, i) => {
            if (!entry || !Array.isArray(entry.tabs) || entry.id === 'missions') return;
            if (entry.tabs.indexOf('missions') === -1) return;
            migrated = true;
            const tabs = entry.tabs.filter((t) => t !== 'missions');
            next[i] = Object.assign({}, entry, { tabs: tabs, defaultTab: entry.defaultTab === 'missions' ? (tabs[0] || null) : entry.defaultTab });
        });
        if (!next.some((e) => e && e.id === 'missions')) {
            migrated = true;
            const hIdx = next.findIndex((e) => e && e.id === 'hangar');
            const ms = { id: 'missions', tabs: ['missions'], defaultTab: 'missions' };
            if (hIdx !== -1) next.splice(hIdx + 1, 0, ms);
            else next.push(ms);
        } else {
            next.forEach((e, i) => { if (e && e.id === 'missions' && !(e.tabs || []).length) next[i] = Object.assign({}, e, { tabs: ['missions'], defaultTab: 'missions' }); });
        }
        if (!next.some((e) => e && e.id === 'upgrade')) {
            migrated = true;
            const hangarIdx = next.findIndex((e) => e && e.id === 'hangar');
            const upg = { id: 'upgrade', tabs: ['upgrade'], defaultTab: 'upgrade' };
            if (hangarIdx !== -1) next.splice(hangarIdx, 0, upg);
            else next.push(upg);
        }
        if (!next.some((e) => e && e.id === 'tree')) {
            migrated = true;
            const upgradeIdx = next.findIndex((e) => e && e.id === 'upgrade');
            next.splice(Math.max(0, upgradeIdx), 0, { id: 'tree', tabs: ['tree'], defaultTab: 'tree' });
        }
        saved = next;
        if (applyMenuAreasLayout(saved) && migrated) saveMenuAreas();
    } catch (e) { /* ignore */ }
})();

// ---- Player-chosen tab / area icons (Menu → LAYOUT, click an icon) ------
// Keys: a tab id ('shop', 'settings', …) or 'area:<id>' for an area button.
const MENU_ICONS_STORAGE_KEY = 'vf.menuIcons';
let MENU_ICONS = {};
try { MENU_ICONS = JSON.parse(localStorage.getItem(MENU_ICONS_STORAGE_KEY) || '{}') || {}; } catch (e) { MENU_ICONS = {}; }

function getMenuIcon(key, fallback) {
    return MENU_ICONS[key] || fallback;
}

function setMenuIcon(key, icon) {
    if (icon) MENU_ICONS[key] = icon;
    else delete MENU_ICONS[key];
    try { localStorage.setItem(MENU_ICONS_STORAGE_KEY, JSON.stringify(MENU_ICONS)); } catch (e) { /* ignore */ }
}

function resetMenuIcons() {
    MENU_ICONS = {};
    try { localStorage.removeItem(MENU_ICONS_STORAGE_KEY); } catch (e) { /* ignore */ }
}

// ---- Player-chosen tab / area names (Menu → LAYOUT, pencil next to a name)
// Same keys as the icons: a tab id or 'area:<id>'.
const MENU_LABELS_STORAGE_KEY = 'vf.menuLabels';
let MENU_LABELS = {};
try { MENU_LABELS = JSON.parse(localStorage.getItem(MENU_LABELS_STORAGE_KEY) || '{}') || {}; } catch (e) { MENU_LABELS = {}; }

function getMenuLabel(key, fallback) {
    return MENU_LABELS[key] || fallback;
}

function setMenuLabel(key, label) {
    if (label) MENU_LABELS[key] = label;
    else delete MENU_LABELS[key];
    try { localStorage.setItem(MENU_LABELS_STORAGE_KEY, JSON.stringify(MENU_LABELS)); } catch (e) { /* ignore */ }
}

function resetMenuLabels() {
    MENU_LABELS = {};
    try { localStorage.removeItem(MENU_LABELS_STORAGE_KEY); } catch (e) { /* ignore */ }
}

// ---- MENU button visibility (Main menu → Settings → "Station MENU Button") ----
// The station nav's MENU button can be hidden; ESC and the main-menu Settings still reach everything.
const MENU_BTN_HIDDEN_KEY = 'vf.menuBtnHidden';
function isMenuButtonHidden() {
    try { return localStorage.getItem(MENU_BTN_HIDDEN_KEY) === '1'; } catch (e) { return false; }
}
function setMenuButtonHidden(hidden) {
    try { localStorage.setItem(MENU_BTN_HIDDEN_KEY, hidden ? '1' : '0'); } catch (e) { /* ignore */ }
}
