"use strict";

/**
 * No two parts share a picture: parts that would, get a small mark in the corner (one per
 * family), and MK2 versions a double bar. Runs on demand, once all parts are registered.
 */
const PART_MARKS = [
    '',
    '<circle cx="19" cy="19" r="3" fill="currentColor"/>',
    '<path d="M16 16 H22 V22 H16 Z" fill="currentColor"/>',
    '<path d="M19 15 L23 22 H15 Z" fill="currentColor"/>',
    '<path d="M19 15 V23 M15 19 H23"/>',
    '<path d="M19 15 L23 19 L19 23 L15 19 Z" fill="currentColor"/>',
    '<circle cx="19" cy="19" r="3.5"/>',
    '<path d="M16 16 L22 22 M22 16 L16 22"/>',
    '<path d="M15 17 H23 M15 21 H23"/>'
];
const PART_MK2_MARK = '<path d="M17 2 V9 M22 2 V9"/>';

/** MK2, MK3 … only outdo their base part: part lists show each part once, as its MK1. */
function isUpgradedPart(id, name) {
    return /(_m\d*|_mk[2-9]|_t[2-9])$/i.test(id) || /\bMK\s*[2-9]\b/i.test(name || '');
}

/** A part's name without its mark number. */
function partListName(name) {
    return String(name).replace(/\s*\bMK\s*\d+\b/gi, '');
}

function ensureUniquePartIcons() {
    const V = window.VF_VECTOR_ICONS;
    if (!V || typeof abilityConfigManager === 'undefined') return;
    const configs = abilityConfigManager.configs;
    const used = new Map();                                    // picture -> families already on it
    Object.keys(configs).sort().forEach((id) => {
        const c = configs[id];
        if (!c) return;
        if (id.indexOf('energy_core') === 0) {                 // cores have their own drawings per people and tier
            const base = 'ability_x_' + id.replace(/_m$/, '');
            const art = V.body[V.map[base]];
            if (!art) return;
            if (!/_m$/.test(id)) { c.icon = base; return; }
            V.body['vx_part_' + id] = art + PART_MK2_MARK;
            V.color['vx_part_' + id] = V.color[V.map[base]];
            V.map['part_' + id] = 'vx_part_' + id;
            c.icon = 'part_' + id;
            return;
        }
        const source = c.baseIcon || c.icon || '';
        const art = V.body[V.map[source]];
        if (!art) return;
        const mk2 = /_m$/.test(id);
        const family = id.replace(/_m$/, '');
        const list = used.get(art) || used.set(art, []).get(art);
        if (list.indexOf(family) === -1) list.push(family);
        const at = list.indexOf(family);
        const mark = PART_MARKS[at % PART_MARKS.length] + (mk2 ? PART_MK2_MARK : '');
        c.baseIcon = source;
        if (!mark) { c.icon = source; return; }
        const key = 'part_' + id;
        V.body['vx_' + key] = art + mark;
        V.color['vx_' + key] = V.color[V.map[source]];
        V.map[key] = 'vx_' + key;
        c.icon = key;
    });
}
