"use strict";

/**
 * SHIP DESIGN and SHIPYARD trees (FLEET cluster of the station TREE): hull areas, shape skill,
 * hull size and ship classes. Added after extendStationUpgradeLevels: their levels are fixed.
 * What a profile's start hull already has counts as bought (ProfileManager.inherentShipSkill).
 */
function createShipStationUpgradeNodes() {
    const node = (id, label, icon, requires, maxLevel, costs, desc, skillText, extra) => Object.assign({
        id, label, icon, requires, requireLevel: requires ? 1 : 0, maxLevel, costs, desc, skillText,
        effect: () => ({})
    }, extra || {});
    const unlock = { scrap: 120, ore: 60, crystal: 20 };
    const klass = (id, label, shipId, requires, costs) => node(id, label, 'sfClass' + label[0] + label.slice(1).toLowerCase(), requires, 1, [costs],
        'Unlocks this class in the shipyard so you can buy it.', () => label + ' CLASS', { shipClass: shipId });
    const AREA_ICON = { front: 'Nose', center: 'Core', wing: 'Wing', back: 'Aft' };
    // One branch per area: the section itself, then its own shape skill (the core only has shapes).
    const shapes = (area, name, requires) => node('sf_shapes_' + area, name + ' SHAPES', 'sfShapes' + AREA_ICON[area], requires, 3,
        [{ scrap: 50, ore: 15 }, { scrap: 100, ore: 40, crystal: 15 }, { scrap: 180, ore: 80, crystal: 40 }],
        'More ' + name.toLowerCase() + ' shapes to pick in the ship editor. Each level adds two, level 3 unlocks all.', (lv) => (lv >= 3 ? 'ALL ' + name + ' SHAPES' : (1 + 2 * lv) + ' SHAPES + STANDARD'));
    const section = (id, area, name) => node(id, name + ' SECTION', 'sf' + AREA_ICON[area], 'sf_design', 1, [unlock],
        'Adds the ' + name.toLowerCase() + ' section to your ships, so you can shape it in the ship editor.', () => name + ' UNLOCKED',
        { shipArea: area });
    const list = [
        node('sf_design', 'DESIGN OFFICE', 'hsShip', null, 1, [{ scrap: 30 }],
            'Entry to the design tree: unlocks hull sections and their shapes.', () => 'DESIGN OPEN'),
        section('sf_nose', 'front', 'NOSE'), shapes('front', 'NOSE', 'sf_nose'),
        shapes('center', 'CORE', 'sf_design'),
        section('sf_wing', 'wing', 'WING'), shapes('wing', 'WING', 'sf_wing'),
        section('sf_aft', 'back', 'AFT'), shapes('back', 'AFT', 'sf_aft'),
        node('sf_size', 'HULL SIZE', 'hsUpgrade', null, 4,
            [{ scrap: 100, ore: 30 }, { scrap: 180, ore: 70 }, { scrap: 280, ore: 120, crystal: 40 }, { scrap: 420, ore: 200, crystal: 90 }],
            'Raises the largest hull you can build in the ship editor. Bigger hulls hold longer and wider shapes.', (lv) => 'MAX ' + SHIP_SIZE_STEPS[Math.min(4, lv)].join(' × ')),
        klass('sf_class_starfighter', 'STARFIGHTER', 'player_scrap', 'sf_size', { scrap: 160, ore: 80 }),
        klass('sf_class_heavy', 'HEAVY', 'player_heavy', 'sf_class_starfighter', { scrap: 320, ore: 180, crystal: 70 }),
        klass('sf_class_interceptor', 'INTERCEPTOR', 'player_interceptor', 'sf_size', { scrap: 200, ore: 100, crystal: 40 }),
        klass('sf_class_assault', 'ASSAULT', 'player_assault', 'sf_class_interceptor', { scrap: 360, ore: 200, crystal: 90 })
    ];
    return Object.fromEntries(list.map((n) => [n.id, n]));
}

/** Largest hull (width, height in layout units) per HULL SIZE level. */
const SHIP_SIZE_STEPS = [[52, 42], [58, 46], [66, 52], [73, 58], [80, 64]];
