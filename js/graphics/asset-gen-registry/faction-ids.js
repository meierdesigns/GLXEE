"use strict";

// AssetGenRegistry methods, split from asset-gen-registry.js.
extendClass(AssetGenRegistry, {
    factionIds() {
        if (typeof factionShipStyles !== "undefined" && factionShipStyles.factions) {
            return factionShipStyles.factions.slice();
        }
        if (typeof planetConfigManager !== "undefined" && planetConfigManager.availableFactions) {
            return planetConfigManager.availableFactions.slice();
        }
        return ["terran", "kronax", "voidborn", "pirate", "machine"];
    },

    enemyClassIds() {
        if (typeof factionShipStyles !== "undefined" && factionShipStyles.classes) {
            return factionShipStyles.classes.slice();
        }
        if (typeof planetConfigManager !== "undefined" && planetConfigManager.availableEnemyClasses) {
            return planetConfigManager.availableEnemyClasses.slice();
        }
        return ["scout", "assault", "heavy", "elite", "capital"];
    },

    listPortraits() {
        const factions = this.factionIds();
        const out = [];
        factions.forEach((faction) => {
            // 16 base slots + every extra portrait file already saved as portraits/17.png, 18.png, …
            let count = 16;
            if (typeof factionPacks !== "undefined" && factionPacks.files) {
                factionPacks.files(faction).forEach((n) => {
                    const m = /^portraits\/(\d{2})\.png$/.exec(n);
                    if (m) count = Math.max(count, parseInt(m[1], 10));
                });
            }
            for (let i = 1; i <= count; i++) {
                const nn = String(i).padStart(2, "0");
                const id = "portrait-" + faction + "-" + nn;
                out.push(this.entry("portrait", id, {
                    folder: "factions/" + faction + "/portraits",
                    fileId: nn,
                    size: 96,
                    targetPath: "assets/factions/" + faction + "/portraits/" + nn + ".png",
                    filenamePrefix: "portraits/vf_" + faction,
                    spriteKey: id,
                    label: String(faction).toUpperCase() + " · " + nn + (i > 16 ? " ★" : ""),
                    promptSuffix: this.portraitPrompt(id),
                    faction: faction,
                    kind: "portrait",
                    variant: i - 1
                }));
            }
        });
        return out;
    },

    listPortraitBackdrops() {
        return this.factionIds().flatMap((faction) => Array.from({ length: 32 }, (_, i) => {
            const id = "backdrop-" + faction + "-" + String(i + 1).padStart(2, "0");
            return this.entry("backdrop", id, {
                label: String(faction).toUpperCase() + " · BACKDROP " + String(i + 1).padStart(2, "0"),
                folder: "factions/" + faction + "/backdrops",
                fileId: String(i + 1).padStart(2, "0"),
                size: 96,
                targetPath: "assets/factions/" + faction + "/backdrops/" + String(i + 1).padStart(2, "0") + ".png",
                filenamePrefix: "backdrops/vf_" + faction,
                faction,
                variant: i,
                promptSuffix: "animated pixel-art environment backdrop behind a " + faction + " pilot portrait, variant " + (i + 1) + ", no character, no text, layered architecture and atmosphere, seamless pixel style"
            });
        }));
    },

    listFactions() {
        return this.factionIds().map((id) => {
            const key = (typeof factionShipStyles !== "undefined" && factionShipStyles.emblemKey)
                ? factionShipStyles.emblemKey(id)
                : ("faction-" + id);
            const prompt = (typeof factionShipStyles !== "undefined" && factionShipStyles.buildEmblemPrompt)
                ? factionShipStyles.buildEmblemPrompt(id)
                : this.defaultPrompt("faction", id);
            let label = String(id).toUpperCase();
            if (typeof planetConfigManager !== "undefined" && planetConfigManager.getFactionMeta) {
                const meta = planetConfigManager.getFactionMeta(id);
                if (meta && meta.label) label = meta.label;
            }
            return this.entry("faction", key, {
                folder: "icons",
                fileId: key,
                size: 32,
                filenamePrefix: "icons/vf_faction",
                spriteKey: key,
                label: label,
                promptSuffix: prompt,
                faction: id,
                kind: "emblem"
            });
        });
    },

    listFactionShips() {
        const factions = this.factionIds();
        const classes = this.enemyClassIds();
        const out = [];
        factions.forEach((faction) => {
            classes.forEach((enemyClass) => {
                const key = (typeof factionShipStyles !== "undefined" && factionShipStyles.spriteKey)
                    ? factionShipStyles.spriteKey(faction, enemyClass)
                    : ("enemy-" + faction + "-" + enemyClass);
                const prompt = (typeof factionShipStyles !== "undefined" && factionShipStyles.buildShipPrompt)
                    ? factionShipStyles.buildShipPrompt(faction, enemyClass)
                    : this.defaultPrompt("factionShip", key);
                out.push(this.entry("factionShip", key, {
                    folder: "ships",
                    fileId: key,
                    size: (typeof factionShipStyles !== "undefined"
                        && factionShipStyles.resolutionForClass)
                        ? factionShipStyles.resolutionForClass(enemyClass)
                        : (enemyClass === "scout" ? 16
                            : (enemyClass === "assault" || enemyClass === "heavy" ? 32 : 64)),
                    filenamePrefix: "ships/vf_faction_ship",
                    spriteKey: key,
                    label: String(faction).toUpperCase() + " · " + String(enemyClass).toUpperCase(),
                    promptSuffix: prompt,
                    faction: faction,
                    enemyClass: enemyClass,
                    kind: "ship"
                }));
            });
        });
        return out;
    },

    /** The weapons the game really has (weaponConfigManager, incl. the newest ones); their art is the shot icon of each weapon. */
    listWeapons() {
        const wm = (typeof weaponConfigManager !== "undefined") ? weaponConfigManager : null;
        if (!wm || !wm.getIds) return [];
        return wm.getIds().map((id) => {
            const w = wm.getWeapon(id) || {};
            const iconKey = w.iconKey || ("shot_" + id);
            const name = w.name || this.formatLabel(id);
            return this.entry("weapon", id, {
                folder: "icons",
                fileId: iconKey,
                size: 16,
                filenamePrefix: "weapons/vf_shot",
                spriteKey: iconKey,
                label: String(name).toUpperCase() + (w.faction ? " · " + String(w.faction).toUpperCase() : ""),
                promptSuffix: "retro sci-fi weapon shot icon, " + name
                    + (w.description ? " (" + w.description + ")" : "")
                    + ", compact readable silhouette of the projectile and its muzzle flash, 16x16 pixel feel, pure grayscale luminance only, no color, no text"
            });
        });
    },

    /** Style options of the ITEM STYLE card (first option of each = default / "auto"). */
    ITEM_STYLE_OPTS: {
        shape: ["boxy", "rounded", "angular", "hexagonal", "slim"],
        material: ["painted metal", "brushed steel", "ceramic plating", "carbon fiber", "crystal", "organic bio-plating"],
        palette: ["auto", "red", "orange", "gold", "green", "teal", "blue", "purple", "pink", "white and grey"],
        glow: ["auto", "none", "cyan", "orange", "green", "magenta", "red", "white"],
        wear: ["clean", "used", "battered"],
        detail: ["medium", "simple", "intricate"],
        outline: ["thin dark", "thick dark", "none"],
        shading: ["soft", "flat", "hard cel"],
        light: ["top-left", "top", "top-right"]
    },

    /** Prompt per part kind. The view is ALWAYS straight top-down (like the parts in the game); style = ITEM STYLE card. */
    itemPrompt(kind, name, style) {
        const st = Object.assign({}, style || {});
        const o = this.ITEM_STYLE_OPTS;
        const pick = (k) => (st[k] && o[k].indexOf(st[k]) >= 0) ? st[k] : o[k][0];
        const by = {
            weapon: "a ship-mounted weapon turret block, a short barrel pointing straight up the image, glowing muzzle at the tip, NOT a handheld gun, no grip, no hand",
            ability: "a square circuit-board chip core, gold contacts along the edges, glowing circuit traces",
            defense: "an armored shield-generator block, glowing emitter dome in the middle, heavy plating",
            energy: "a sealed energy cell canister, bright glowing core, metal end caps"
        };
        const palette = pick("palette"), glow = pick("glow"), outline = pick("outline");
        const parts = [
            (by[kind] || by.ability),
            "game inventory item icon of a spaceship " + kind + " module called " + name,
            "strictly top-down orthographic view looking straight down onto the part, flat plan view, no perspective, no side view",
            "one single compact object centered, subject fills the frame",
            pick("shape") + " casing, " + pick("material"),
            palette === "auto" ? "vivid colored panel plating" : palette + " colored panel plating",
            glow === "none" ? "no glow" : (glow === "auto" ? "a glowing accent" : glow + " glowing accent"),
            pick("wear") + " surface, " + pick("detail") + " detail",
            outline === "none" ? "no outline" : outline + " outline",
            pick("shading") + " shading lit from the " + pick("light"),
            "crisp 16-bit pixel art, no hands, no person, no text"
        ];
        return parts.join(", ");
    },

    /** Parts as the inventory shows them (casing + icon): every weapon and ability/defense/energy part the game has. */
    listItems() {
        const out = [];
        const wm = (typeof weaponConfigManager !== "undefined") ? weaponConfigManager : null;
        const am = (typeof abilityConfigManager !== "undefined") ? abilityConfigManager : null;
        const slm = (typeof shipLoadoutManager !== "undefined") ? shipLoadoutManager : null;
        const add = (kind, id, name, iconKey) => {
            const e = this.entry("item", kind + "-" + id, {
                folder: "icons", fileId: iconKey, size: 16, filenamePrefix: "items/vf_item", spriteKey: iconKey,
                label: String(name || id).toUpperCase() + " · " + kind.toUpperCase(),
                promptSuffix: this.itemPrompt(kind, name || id)
            });
            e.partKind = kind; e.partId = id; e.itemName = name || id;
            out.push(e);
        };
        if (wm && wm.getIds) {
            wm.getIds().forEach((id) => {
                const w = wm.getWeapon(id) || {};
                add("weapon", id, w.name || id, w.iconKey || ("shot_" + id));
            });
        }
        if (am && am.getIds) {
            am.getIds().forEach((id) => {
                const a = am.getAbility ? (am.getAbility(id) || {}) : {};
                let kind = "ability";
                if (slm && slm.isEnergyId && slm.isEnergyId(id)) kind = "energy";
                else if (slm && slm.isDefenseId && slm.isDefenseId(id)) kind = "defense";
                add(kind, id, a.name || id, a.icon || ("ability_" + id));
            });
        }
        return out;
    },

    /** The planets the game really has (planetConfigManager), each with its base colour; falls back to the old fixed list. */
    listPlanets() {
        const pm = (typeof planetConfigManager !== "undefined") ? planetConfigManager : null;
        if (pm && pm.getPlanetIds && pm.getConfig) {
            const ids = pm.getPlanetIds();
            if (ids.length) {
                return ids.map((id) => {
                    const c = pm.getConfig(id) || {};
                    const e = this.entry("planet", id, {
                        folder: "levels", fileId: id, size: 128, filenamePrefix: "planets/vf_planet", spriteKey: id,
                        label: String(c.name || id).toUpperCase() + (c.galaxyId ? " · " + String(c.galaxyId).replace(/_/g, " ").toUpperCase() : "")
                    });
                    e.baseColor = c.baseColor || null;
                    return e;
                });
            }
        }
        const names = ["mars", "jupiter", "saturn", "neptune", "pluto"];
        return names.map((id) => this.entry("planet", id, {
            folder: "levels", fileId: id, size: 128, filenamePrefix: "planets/vf_planet", spriteKey: id
        }));
    },

    /** Every obstacle type the planets really use (asteroids, shields, fragmented ones) with the sprite the game draws for it. */
    listObstacles() {
        const found = {};
        const pm = (typeof planetConfigManager !== "undefined") ? planetConfigManager : null;
        if (pm && pm.getPlanetIds && pm.getConfig) {
            pm.getPlanetIds().forEach((pid) => {
                ((pm.getConfig(pid) || {}).obstacles || []).forEach((o) => {
                    if (!o || !o.type) return;
                    const f = found[o.type] || (found[o.type] = { type: o.type, kind: o.kind, sprite: o.sprite, planets: 0, size: o.width || 8 });
                    f.planets += 1;
                });
            });
        }
        const ids = Object.keys(found);
        if (!ids.length) ["small_asteroid", "medium_asteroid", "large_asteroid", "small_shield"].forEach((t) => { found[t] = { type: t, kind: /shield/.test(t) ? "shield" : "asteroid", sprite: null, planets: 0, size: 8 }; });
        // Kinds a planet can use, even if none does yet.
        ["crystal", "fog"].forEach((k) => { if (!Object.keys(found).some((t) => found[t].kind === k)) found[k] = { type: k, kind: k, sprite: k, planets: 0, size: k === "fog" ? 40 : 14 }; });
        // Built into the game: they appear on every planet and have one global setting.
        [["reflector_plate", "reflector", 24], ["reflector_wedge", "reflector", 22], ["reflector_gem", "reflector", 22], ["reflector_corner", "reflector", 22],
            ["reflector_dish", "reflector", 24], ["reflector_dome", "reflector", 20], ["prism", "prism", 14], ["bulwark", "bulwark", 16], ["boulder", "asteroid", 34], ["crate", "crate", 12]]
            .forEach(([t, kind, size]) => { found[t] = { type: t, kind: kind, sprite: null, planets: 0, size: size, builtin: true }; });
        return Object.keys(found).map((t) => {
            const f = found[t];
            const e = this.entry("obstacle", t, {
                folder: "obstacles", fileId: t, size: 32, filenamePrefix: "obstacles/vf_obstacle", spriteKey: t,
                label: this.formatLabel(t) + (f.planets ? " · " + f.planets + " use" : "")
            });
            e.obstacleSprite = f.sprite || null; e.obstacleKind = f.kind;
            e.builtin = !!f.builtin; e.obstacleSize = f.size;
            e.shotGroup = f.builtin ? "everywhere" : "planet";   // list group
            return e;
        });
    },

    /** The orbital station of every faction, one entry per build-out stage. */
    listStations() {
        // Each faction grows in its own way: shared stage texts made them all look alike.
        const stage = {
            terran: {1: "a small navy outpost module with one radar dish and two short docking arms", 2: "grown into a station with a big rotating habitat wheel, flat flight decks and solar panels", 3: "a huge naval fortress with tall command tower, several wheels and wide solar wings"},
            kronax: {1: "a small horned war camp, one jagged armored block with two tusks", 2: "grown into a fortress with many huge curved horns, pincer claws and hanging chains", 3: "a colossal war citadel crowned with gigantic horns and blades"},
            voidborn: {1: "a small living seed pod with a few short tentacles", 2: "grown into a large soft jellyfish-like creature with a bulb body and many long curling tentacles", 3: "a gigantic alien hive organism with swollen sacs, a glowing eye and a mass of long tentacles"},
            pirate: {1: "a small rough asteroid rock with a shack and one crooked antenna bolted on", 2: "a bigger asteroid hideout with wrecked ship hulls welded on, crooked piers and hanging chains", 3: "a huge lopsided scrap fortress of many mismatched wrecks around the asteroid, ragged black sails"},
            machine: {1: "a single plain hexagonal prism with one round lens in the middle", 2: "a honeycomb cluster of seven identical hexagons around the lens", 3: "a vast perfect honeycomb of many identical hexagons with thin needle antennas"}
        };
        const look = {
            terran: "Earth navy engineering: right angles, white-steel modules, rotating habitat wheels, flat decks, radar dishes, solar panels",
            kronax: "brutal warlord fortress: jagged horns, pincer claws, fanged shapes, thick layered armor, aggressive triangular silhouette",
            voidborn: "living alien organism, not built: soft curved flesh and shell, tentacles, thorns, no straight lines, no metal panels",
            pirate: "crude outlaw scrapyard: rock and wreck parts welded together, crooked, patched, chains, nothing matches",
            machine: "cold artificial intelligence construct: pure geometry, hexagons and cubes, repeating identical modules, no windows, no crew parts"
        };
        const out = [];
        this.factionIds().forEach((faction) => {
            FACTION_STATION_TIERS.forEach((tier) => {
                const id = factionStationKey(faction, tier);
                out.push(this.entry("station", id, {
                    folder: "stations", fileId: id, size: 192, filenamePrefix: "stations/vf_station", spriteKey: id,
                    label: "STAGE " + tier + " · " + String(faction).toUpperCase(),
                    // One prompt for all stages of a faction: they are rendered together in one picture.
                    // The faction character leads, so it is not drowned out by the sheet instructions.
                    promptSuffix: (look[faction] || faction + " design") + ". Sprite sheet of the same space base in three growth stages, three separate objects "
                        + "in one horizontal row with wide empty gaps, seen from the front, " + (look[faction] || faction + " design")
                        + ", identical design language, materials and lighting in all three. Left: " + stage[faction][1]
                        + ". Middle: " + stage[faction][2] + ". Right: " + stage[faction][3]
                        + ". Each has an open launch opening at the bottom center. Every object floats freely in empty space with a complete rounded or pointed underside: no ground, no flat base line, not standing on anything. Clean 16-bit pixel art, "
                        + "bold readable silhouette, large flat shaded surfaces, few big details, no tiny greebles, no noise, no dithering, grayscale only, plain flat magenta #FF00FF background, no planet, no text",
                    faction: faction,
                    kind: "station",
                    variant: tier
                }));
            });
        });
        return out;
    },

    /** Looks a projectile can be rendered in (STYLE card). */
    shotStyles() {
        return [
            { key: "beam", label: "BEAM", text: "a clean energy beam bolt with a hard white core" },
            { key: "plasma", label: "PLASMA", text: "a glowing plasma ball with a soft turbulent halo" },
            { key: "slug", label: "SLUG", text: "a solid metal slug with a short tracer" },
            { key: "rocket", label: "ROCKET", text: "a small rocket with fins and an exhaust flame" },
            { key: "arc", label: "ARC", text: "a jagged crackling electric arc" }
        ];
    },

    shotStyleOf(id) {
        let all = {};
        try { all = JSON.parse(localStorage.getItem("vf-shot-style") || "{}") || {}; } catch (e) { all = {}; }
        return this.shotStyles().find((st) => st.key === all[id]) || this.shotStyles()[0];
    },

    setShotStyle(id, key) {
        let all = {};
        try { all = JSON.parse(localStorage.getItem("vf-shot-style") || "{}") || {}; } catch (e) { all = {}; }
        all[id] = key;
        try { localStorage.setItem("vf-shot-style", JSON.stringify(all)); } catch (e) { /* storage unavailable */ }
    },

    /** Lifecycle of every weapon's projectile: muzzle → flight → impact, one picture each. */
    listShots() {
        const wm = (typeof weaponConfigManager !== "undefined") ? weaponConfigManager : null;
        if (!wm || !wm.getIds) return [];
        const states = [
            { suffix: "_muzzle", label: "MUZZLE", text: "muzzle flash at the moment of firing, short burst opening upwards, flat bottom" },
            { suffix: "", label: "FLIGHT", text: "a single projectile flying straight up, tip at the top" },
            { suffix: "_impact", label: "IMPACT", text: "impact explosion where the shot hits, radial sparks and debris" }
        ];
        const out = [];
        wm.getIds().forEach((id) => {
            const w = wm.getWeapon(id) || {};
            const name = String(w.name || this.formatLabel(id));
            const style = this.shotStyleOf(id);
            const type = wm.getWeaponTypeInfo ? wm.getWeaponTypeInfo(id).id : "";
            const group = ["missile", "spread", "burst", "pierce"].indexOf(type) >= 0 ? "physical" : "energy";
            states.forEach((st) => {
                out.push(Object.assign(this.entry("shot", id + st.suffix, {
                    folder: "shots", fileId: id + st.suffix, size: 64, filenamePrefix: "shots/vf_shot", spriteKey: "shotart_" + id + st.suffix,
                    label: name.toUpperCase() + (st.suffix ? " · " + st.label : ""),
                    promptSuffix: "pixel art of the " + name.toLowerCase() + " weapon, " + st.text + ", styled as " + style.text
                        + ", coloured glow, centered, no ship, no text, plain flat magenta #FF00FF background"
                }), { shotGroup: group }));
            });
        });
        return out;
    },

    /** One thumbnail per galaxy (profiles screen). */
    listGalaxies() {
        const pm = (typeof planetConfigManager !== "undefined") ? planetConfigManager : null;
        if (!pm || !pm.getGalaxyIds) return [];
        return pm.getGalaxyIds().map((id) => {
            const g = pm.getGalaxy(id) || {};
            const name = String(g.name || id).replace(/_/g, " ");
            return this.entry("galaxy", id, {
                folder: "galaxies", fileId: id, size: 128, filenamePrefix: "galaxies/vf_galaxy", spriteKey: "galaxy_" + id,
                label: name.toUpperCase(),
                promptSuffix: "pixel art thumbnail of the spiral galaxy " + name.toLowerCase() + ", seen at an angle, bright core, "
                    + "swirling star arms and coloured nebula clouds, single centered object, no text, no planet, plain flat magenta #FF00FF background"
            });
        });
    },

    /** One environment per planet: its background layers + obstacle set, editable in the detail view. */
    listEnvironments() {
        const pm = (typeof planetConfigManager !== "undefined") ? planetConfigManager : null;
        if (!pm || !pm.getPlanetIds) return [];
        return pm.getPlanetIds().map((id) => {
            const c = pm.getConfig(id) || {};
            const e = this.entry("environment", id, {
                folder: "levels", fileId: id, size: 128, filenamePrefix: "environments/vf_env", spriteKey: id,
                label: String(c.name || id).toUpperCase()
            });
            e.galaxy = c.galaxyId ? String(c.galaxyId).replace(/_/g, " ") : "other";   // list group
            e.baseColor = c.baseColor || null;
            return e;
        });
    },

});
