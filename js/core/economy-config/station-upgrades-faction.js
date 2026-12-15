"use strict";

/** Price of level i (0-based) of a faction node. */
function factionUpgradeCost(i) {
    const cost = { scrap: 80 + i * 60, ore: 30 + i * 25 };
    if (i >= 2) cost.crystal = 25 + (i - 2) * 25;
    if (i >= 5) cost.voltex = 15 + (i - 5) * 15;
    return cost;
}

// What one level of a faction node gives: [stat key, amount, text shown on screen].
const FACTION_UPGRADE_BONUS = {
    shipHull: { icon: 'statHealth', per: 6, text: (v) => '+' + v + ' HULL (ALL SHIPS)' },
    shipArmor: { icon: 'statArmor', per: 1, text: (v) => '+' + v + ' ARMOR (ALL SHIPS)' },
    shipDamage: { icon: 'statDamage', per: 0.02, text: (v) => '+' + Math.round(v * 100) + '% DAMAGE (ALL SHIPS)' },
    shipThrust: { icon: 'statSpeed', per: 0.015, text: (v) => '+' + Math.round(v * 1000) / 10 + '% THRUST (ALL SHIPS)' },
    shipEnergy: { icon: 'statEnergy', per: 8, text: (v) => '+' + v + ' ENERGY (ALL SHIPS)' },
    cargoCap: { icon: 'hsCargo', per: 20, text: null },
    resourceCap: { icon: 'hsStores', per: 25, text: null },
    storageSlots: { icon: 'hsHangar', per: 1, text: null },
    craftDiscount: { icon: 'hsCraft', per: 0.02, text: null },
    dropBonus: { icon: 'hsBlueprint', per: 0.01, text: null },
    tradeBonus: { icon: 'hsShop', per: 0.02, text: null }
};

// Three nodes per faction, each the requirement of the next: [name, stat, description].
const FACTION_UPGRADE_TREES = {
    terran: ['DOCTRINE', [['FLEET PLATING', 'shipHull', 'Navy-grade hull plates for every ship.'], ['COMPOSITE ARMOR', 'shipArmor', 'Layered armor doctrine.'], ['SUPPLY CONTRACTS', 'craftDiscount', 'Fixed prices from navy suppliers.'], ['RELAY CORE', 'shipEnergy', 'Fleet-standard power relays.'], ['STRIKE CANNONS', 'shipDamage', 'Navy gunnery drills.'], ['AFTERBURNERS', 'shipThrust', 'Sharper burns for interceptors.']]],
    kronax: ['BLOODRITE', [['CLAW GUNNERY', 'shipDamage', 'War rites: every gun bites harder.'], ['HUNTER SINEW', 'shipThrust', 'Overdriven engines for the chase.'], ['BONE CARAPACE', 'shipHull', 'Grown hull for the warfleet.'], ['BLOOD ENGINE', 'shipEnergy', 'The nest feeds the reactors.'], ['TROPHY PLATES', 'shipArmor', 'Armor taken from the beaten.'], ['PLUNDER HOLD', 'cargoCap', 'Room for the spoils.']]],
    voidborn: ['ATTUNEMENT', [['DEEP CURRENT', 'shipEnergy', 'The void feeds your reactors.'], ['DRIFT SONG', 'shipThrust', 'Ships slide along the current.'], ['FAR SIGHT', 'dropBonus', 'Whispers point to better wrecks.'], ['NULL SKIN', 'shipArmor', 'Damage slides off the void.'], ['RIFT EDGE', 'shipDamage', 'Weapons cut through the rift.'], ['ECHO HOLD', 'storageSlots', 'Folded space for more items.']]],
    pirate: ['SMUGGLING', [['FALSE BOTTOMS', 'cargoCap', 'More room than the manifest says.'], ['FENCE NETWORK', 'tradeBonus', 'Friends who pay well and ask nothing.'], ['SAWN-OFF GUNS', 'shipDamage', 'Illegal mods, more punch.'], ['BOLTED PLATES', 'shipHull', 'Scrap welded where it counts.'], ['NITRO FEED', 'shipThrust', 'Fast enough to get away.'], ['LUCKY WRECKS', 'dropBonus', 'You know where to look.']]],
    machine: ['ITERATION', [['CELL ARRAYS', 'shipEnergy', 'Denser energy lattice.'], ['ALLOY PROTOCOL', 'shipArmor', 'Self-similar armor weave.'], ['PRINT OPTIMIZER', 'craftDiscount', 'Less waste per unit.'], ['FRAME LATTICE', 'shipHull', 'Self-repairing frames.'], ['TARGET SOLVER', 'shipDamage', 'Every shot computed.'], ['CACHE BANKS', 'resourceCap', 'Denser material storage.']]]
};

// Deeper rows for every faction's station trees: [id, label, stat, parent, description].
const DEEP_UPGRADE_NODES = [
    ['core_ops', 'OPERATIONS', 'craftDiscount', 'core', 'Tighter routines, cheaper builds.'],
    ['core_stock', 'QUARTERMASTER', 'resourceCap', 'core_ops', 'Better bookkeeping, fuller stores.'],
    ['core_bays', 'BAY PLANNER', 'storageSlots', 'core_stock', 'Every corner gets a shelf.'],
    ['core_freight', 'FREIGHT OFFICE', 'cargoCap', 'core_bays', 'Loads more per run.'],
    ['core_scouts', 'SCOUT DESK', 'dropBonus', 'core_freight', 'Tips on rich wrecks.'],
    ['deep_vault', 'DEEP VAULT', 'resourceCap', 'vault_omega', 'A second floor of storage.'],
    ['vault_racks', 'HIGH RACKS', 'storageSlots', 'deep_vault', 'Stack it higher.'],
    ['hull_works', 'HULL WORKS', 'shipHull', 'fleet_yard', 'The yard reinforces every hull.'],
    ['armor_works', 'ARMOR WORKS', 'shipArmor', 'hull_works', 'Fitted plating from the yard.'],
    ['salvage_lab', 'SALVAGE LAB', 'dropBonus', 'quantum_array', 'Recover more from wrecks.'],
    ['cargo_web', 'CARGO WEB', 'cargoCap', 'salvage_lab', 'Nets the overflow.'],
    ['engine_tuning', 'ENGINE TUNING', 'shipThrust', 'stargate', 'Gate research applied to engines.'],
    ['drive_cells', 'DRIVE CELLS', 'shipEnergy', 'engine_tuning', 'Gate-grade energy cells.'],
    ['power_grid', 'POWER GRID', 'shipEnergy', 'cooling', 'Station power for the fleet.'],
    ['weapon_bus', 'WEAPON BUS', 'shipDamage', 'power_grid', 'More power to the guns.'],
    ['shield_bank', 'HULL BANK', 'shipHull', 'weapon_bus', 'Reserve plating.'],
    ['aux_store', 'AUX TANKS', 'resourceCap', 'shield_bank', 'Spare tanks by the reactor.'],
    ['guild_hall', 'GUILD HALL', 'tradeBonus', 'war_room', 'Traders meet here.'],
    ['freight_pact', 'FREIGHT PACT', 'cargoCap', 'guild_hall', 'Allies share their holds.'],
    ['supply_pact', 'SUPPLY PACT', 'craftDiscount', 'freight_pact', 'Allied parts at cost.'],
    ['war_chest', 'WAR CHEST', 'resourceCap', 'supply_pact', 'Shared reserves.']
];

function createFactionStationUpgradeNodes() {
    const out = {};
    DEEP_UPGRADE_NODES.forEach(([id, label, stat, parent, desc], i) => {
        const bonus = FACTION_UPGRADE_BONUS[stat];
        out[id] = {
            id: id, label: label, bonusStat: stat, icon: bonus.icon, maxLevel: 5,
            requires: parent, requireLevel: 2, coreChain: parent.indexOf('core') === 0, desc: desc,
            effect: (lv) => ({ [stat]: Math.round(lv * bonus.per * 1000) / 1000 }),
            costs: Array.from({ length: 5 }, (_, n) => factionUpgradeCost(n + 2))
        };
    });
    Object.keys(FACTION_UPGRADE_TREES).forEach((faction) => {
        FACTION_UPGRADE_TREES[faction][1].forEach(([label, stat, desc], i) => {
            const id = 'f_' + faction + '_' + (i + 1);
            const bonus = FACTION_UPGRADE_BONUS[stat];
            out[id] = {
                id: id,
                faction: faction,
                bonusStat: stat,
                label: label,
                icon: bonus.icon,
                maxLevel: 8,
                requires: i ? 'f_' + faction + '_' + i : 'core',
                requireLevel: i ? 3 : 1,
                desc: desc,
                effect: (lv) => ({ [stat]: Math.round(lv * bonus.per * 1000) / 1000 }),
                costs: Array.from({ length: 8 }, (_, n) => factionUpgradeCost(n + i))      // deeper = dearer
            };
        });
    });
    return out;
}

/** Half again as many levels on the tiered nodes; each further level costs a quarter more. */
function extendStationUpgradeLevels(nodes) {
    Object.values(nodes).forEach((node) => {
        // Warp levels open galaxies and one-off unlocks have no steps.
        if (node.faction || node.bonusStat || node.maxLevel < 3 || node.id === 'warp_drive' || node.id === 'stargate') return;
        const target = Math.min(15, Math.round(node.maxLevel * 1.5));
        while (node.costs.length < target) {
            const last = node.costs[node.costs.length - 1];
            const next = {};
            Object.keys(last).forEach((k) => { next[k] = Math.round(last[k] * 1.25 / 5) * 5; });
            node.costs.push(next);
        }
        node.maxLevel = target;
    });
    return nodes;
}
