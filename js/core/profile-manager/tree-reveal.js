"use strict";

/**
 * How much of the station TREE a pilot sees. Every step below a tree's root is sealed until
 * enough bosses are beaten or missions flown; steps open one after the other. Upgrades that
 * are already built always stay visible.
 */

/** Gates per tree root, one per level below the root: ['boss' | 'mission', how many]. */
const TREE_REVEAL_GATES = (() => {
    const b = (n) => ['boss', n];
    const m = (n) => ['mission', n];
    return {
        core: [m(1), b(1), m(6), b(3), m(12)],
        hangar: [b(1), m(4), b(3), m(10), b(5)],
        storage: [m(2), b(2), m(8), b(4), m(14)],
        cargo: [m(3), b(2), m(9), b(4), m(15)],
        sf_design: [b(1), m(3), b(2), m(7), b(4)],
        sf_size: [m(5), b(2), m(11), b(4), m(16)],
        impulse_drive: [m(4), b(2), m(10), b(5), m(16)],
        reactor: [b(2), m(6), b(4), m(14), b(6)],
        embassy: [m(2), b(2), m(8), b(4), m(14)],
        armory: [b(1), m(5), b(3), m(11), b(5)],
        faction: [b(2), m(6), b(4), m(12), b(6)]
    };
})();

/** Nodes with many levels show only the first block of steps; each further block has its own gate. */
const STEP_BLOCK = 3;
const STEP_BLOCK_GATES = [['mission', 6], ['boss', 3], ['mission', 14], ['boss', 5]];

extendClass(ProfileManager, {
    /** How many levels of this node are open, and what opens the next block (null when all are). */
    upgradeStepCap(nodeId, profile) {
        const node = economyConfig.getStationUpgradeNode(nodeId);
        const max = node ? node.maxLevel : 0;
        if (max <= STEP_BLOCK + 1) return { cap: max, next: null };
        const have = this.revealProgress(profile);
        const built = this.getStationUpgradeLevel(nodeId, profile);
        let cap = STEP_BLOCK;
        for (let i = 0; cap < max; i++) {
            const [kind, need] = STEP_BLOCK_GATES[Math.min(i, STEP_BLOCK_GATES.length - 1)];
            if (have[kind] < need && built <= cap) return { cap, next: { kind, need, have: have[kind] } };
            cap = Math.min(max, cap + STEP_BLOCK);
        }
        return { cap: max, next: null };
    },

    revealProgress(profile) {
        const p = profile || this.getActiveProfile();
        let bosses = 0;
        Object.values((p && p.progress && p.progress.galaxies) || {}).forEach((g) => {
            bosses += Object.values((g && g.stages) || {}).filter((s) => s && s.bossCleared).length;
        });
        return { boss: bosses, mission: Number(p && p.missionsCompleted) || 0 };
    },

    /** The first gate still shut above this node, or null when the node may be shown. */
    upgradeSeal(nodeId, profile) {
        const p = profile || this.getActiveProfile();
        let node = economyConfig.getStationUpgradeNode(nodeId);
        if (!node || this.getStationUpgradeLevel(nodeId, p) > 0) return null;
        let depth = 0;
        // CORE is its own tree: other roots may require it without belonging to it.
        while (node.requires && (node.requires !== 'core' || node.coreChain)) {
            const parent = economyConfig.getStationUpgradeNode(node.requires);
            if (!parent) break;
            node = parent;
            depth++;
        }
        const gates = TREE_REVEAL_GATES[node.id] || TREE_REVEAL_GATES.faction;
        const have = this.revealProgress(p);
        for (let i = 0; i < depth; i++) {
            const [kind, need] = gates[Math.min(i, gates.length - 1)];
            if (have[kind] < need) return { kind, need, have: have[kind] };
        }
        return null;
    }
});
