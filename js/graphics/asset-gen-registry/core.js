"use strict";

/**
 * Registry of regeneratable game graphics for the # Asset Generator.
 */
class AssetGenRegistry {
    constructor() {
        this.styleHint =
            "pixel art, pure grayscale only, monochrome gray shades, NO color NO hue, "
            + "solid magenta background #FF00FF, centered, single object, luminance mask for later tint";
    }

    entry(type, id, opts) {
        const o = opts || {};
        const size = o.size != null ? o.size : 64;
        const folder = o.folder || type;
        const fileId = o.fileId || id;
        const out = {
            type: type,
            id: id,
            label: o.label || this.formatLabel(id),
            promptSuffix: o.promptSuffix || this.defaultPrompt(type, id),
            size: size,
            targetPath: o.targetPath || ("assets/" + folder + "/sprites/" + fileId + ".png"),
            filenamePrefix: o.filenamePrefix || (folder + "/vf_" + type),
            spriteKey: o.spriteKey || id
        };
        if (o.fileId != null) out.fileId = o.fileId;   // portrait slot number ("01" …): used for state files NN_wounded.png etc.
        if (o.faction != null) out.faction = o.faction;
        if (o.enemyClass != null) out.enemyClass = o.enemyClass;
        if (o.kind != null) out.kind = o.kind;
        if (o.variant != null) out.variant = o.variant;
        if (o.segment != null) out.segment = o.segment;
        if (o.parentShip != null) out.parentShip = o.parentShip;
        if (o.mirrorOf != null) out.mirrorOf = o.mirrorOf;
        if (o.integrateModes != null) out.integrateModes = o.integrateModes;
        if (o.zone != null) out.zone = o.zone;
        return out;
    }

    formatLabel(id) {
        return String(id || "")
            .replace(/^mount_/, "")
            .replace(/^ability_/, "")
            .replace(/^shot/, "shot ")
            .replace(/[-_]/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase());
    }

    defaultPrompt(type, id) {
        const name = this.formatLabel(id).toLowerCase();
        switch (type) {
            case "mount":
                return (
                    "tiny top-down hard-surface sci-fi spacecraft subsystem, " + name
                    + ", compact armored mechanical module with vents, panel seams, "
                    + "cabling and a clear functional silhouette, engineered to dock flush "
                    + "to a spaceship hull, chunky 8x8 pixel silhouette, fills frame, "
                    + "high contrast grayscale only, solid simple shape, no text, no fantasy ornament"
                );
            case "icon":
                return (
                    "retro sci-fi spacecraft UI icon, " + name
                    + ", industrial technical glyph, hard-surface geometry, "
                    + "16x16 pixel feel, grayscale only, no text"
                );
            case "ability":
                // Same look as the game's own ability icons: one bold flat glyph, tinted in the game.
                return (
                    "a single flat white pictogram symbol representing " + name + ", minimal game ability icon, "
                    + "very bold thick simple geometric shapes, large chunky forms readable at 16x16 pixels, centered, "
                    + "fills the frame, pure white and light grey on a solid magenta background #FF00FF, flat front view, "
                    + "no shading, no gradient, no fine detail, no frame, no border, no object photo, no text"
                );
            case "ship":
                return (
                    "top-down retro sci-fi player spacecraft, " + name
                    + ", hard-surface plated hull, engine vents, modular panel geometry, "
                    + "crisp pixel silhouette, grayscale only, no text"
                );
            case "enemy":
                return (
                    "top-down hostile retro sci-fi spacecraft, " + name
                    + ", armored industrial hull, weapon hardpoints, mechanical panel seams, "
                    + "hostile silhouette, grayscale only, no text"
                );
            case "shipSegment":
                return this.segmentPrompt(id);
            case "faction":
                return "faction emblem icon, " + name + ", simple glyph, 16x16 pixel feel, game UI icon, grayscale only";
            case "bezel":
                return (
                    "hollow pixel UI screen bezel frame, " + name
                    + ", thick rim band, magenta #FF00FF glass hole and background, "
                    + "chunky retro pixels, no antialiasing, no soft rounded corners"
                );
            case "factionShip":
                return (
                    "top-down faction-specific retro sci-fi spacecraft, " + name
                    + ", unmistakable faction engineering language, readable hard-surface "
                    + "panel hierarchy, weapon hardpoints and engine architecture, "
                    + "hostile silhouette, crisp pixels, grayscale only, no text"
                );
            case "weapon":
                return (
                    "retro sci-fi spacecraft weapon module, " + name
                    + ", compact industrial emitter with barrel, coils, vents and energy core, "
                    + "vertical top-down sprite, pure grayscale luminance only, no color, no text"
                );
            case "planet":
                return "planet surface / scene tile, " + name + ", game background sprite, grayscale only";
            case "obstacle":
                return (
                    "retro sci-fi space obstacle, " + name
                    + ", industrial wreckage or engineered structure, "
                    + "mechanical layered silhouette, grayscale only, no text"
                );
            case "portrait":
                return this.portraitPrompt(id);
            default:
                return name + " game sprite, grayscale only";
        }
    }

    /** Nearest colour word for a #rrggbb value (used to describe skin / glow / hair of the actual voxel preset). */
    _colourWord(hex, table) {
        const h = String(hex || "#000000");
        const c = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) || 0);
        let best = table[0], bd = 1e9;
        table.forEach((t) => {
            const d = Math.abs(c[0] - t[1][0]) + Math.abs(c[1] - t[1][1]) + Math.abs(c[2] - t[1][2]);
            if (d < bd) { bd = d; best = t; }
        });
        return best[0];
    }

    /**
     * Prompt for a painted pilot portrait. It is built from the SAME preset the animated voxel portrait uses
     * (VXP.preset(faction, variant)), so the generated picture shows that pilot: faction look, helmet, visor, gender,
     * build, gear, glow colour. Falls back to generic faction text when the voxel engine is not loaded.
     */
    portraitPrompt(id) {
        const raw = String(id || "");
        const m = raw.match(/^portrait-([a-z]+)-(\d{2})$/i);
        const faction = m ? m[1].toLowerCase() : "terran";
        const idx = m ? (parseInt(m[2], 10) - 1) : 0;
        const base = {
            terran: "human terran fleet pilot in a closed grey-steel flight helmet with a tinted visor, clean armor collar, disciplined military look",
            kronax: "menacing space-biker bounty hunter of the kronax, chalk-white pale skin, heavy square scarred jaw, deep black sunken eye sockets with glowing red-orange eyes, long wild black hair, leather and chain armor with bronze-orange trim and a spiked shoulder pad, rugged anti-hero look; not an orc, no horns, no tusks, not green-skinned",
            voidborn: "truly alien PLANT-LIKE voidborn creature, NOT human: no human face, no nose, no mouth, no skin, no hair; a living botanical being grown from dark indigo-violet vines, thorny roots and woven leaf-petal layers forming a hooded bud or flower-pod head with an inhuman elongated shape, moss and fungal growths, bark-like texture, hanging tendril vines and drifting spores around the neck, a glowing void-portal slit or cluster of 3 to 5 luminous bioluminescent eyes deep inside the petals, eerie and unsettling",
            pirate: "salvage pirate pilot in a scrap-metal helm with mismatched junk plates, scavenged goggles, bandana, worn leather and brass trim",
            machine: "machine-cult pilot, steel-grey chassis head with a circuit-etched faceplate, glowing optic slits, cyan trim, android look"
        };
        const SKIN = [["pale", [224, 191, 166]], ["tan", [185, 138, 104]], ["brown", [147, 104, 74]], ["dark brown", [106, 70, 50]], ["olive green", [102, 121, 76]], ["grey-green", [90, 106, 88]], ["lavender-grey", [170, 164, 200]], ["steel grey", [138, 148, 164]]];
        const GLOW = [["magenta", [255, 46, 200]], ["violet", [154, 92, 255]], ["cyan", [52, 224, 255]], ["red", [255, 58, 74]], ["green", [76, 255, 154]], ["amber", [255, 192, 64]], ["orange", [255, 122, 42]], ["lime", [122, 255, 58]], ["blue", [58, 122, 255]], ["white", [240, 240, 255]]];
        const HAIR = [["black", [22, 17, 14]], ["dark brown", [58, 40, 28]], ["brown", [107, 74, 42]], ["blond", [160, 122, 68]], ["grey", [138, 141, 150]], ["white", [200, 196, 184]], ["red", [90, 28, 24]]];
        let detail = "";
        if (typeof VXP !== "undefined" && VXP.preset) {
            const p = VXP.preset(faction, idx);
            const bits = [];
            const body = { 1: "very masculine, broad-shouldered", 2: "very feminine, slender", 3: "bookish, slim, round glasses", 4: "heavy-set, thick neck" }[p.build];
            if (faction !== "voidborn" && faction !== "machine") bits.push((p.female ? "female" : "male") + (body ? ", " + body : ""));
            else if (body && faction === "machine") bits.push(body.replace(/, round glasses/, ""));
            if (p.soft) bits.push("soft feminine form with flowing tendrils");
            const gear = { helmet: "closed flight helmet", headset: "comm headset under the helmet", cap: "officer cap", bandana: "bandana", headband: "headband", horns: "tall curved horns", mohawk: "mohawk crest", helm: "plate helm", hood: "deep hood", plate: "face plate", dome: "smooth dome helm", crest: "crested helm" }[p.gear];
            if (gear) bits.push(gear);
            if (faction !== "voidborn") bits.push({ bar: "wide bar visor", dual: "twin eye visors", round: "round lens visor" }[p.visor] || "visor");
            if (p.beard && !p.female && faction !== "voidborn" && faction !== "machine") bits.push("stubble beard");
            if (faction !== "voidborn") {
                if (p.scar) bits.push("scar across the face");
                if (p.earring) bits.push("gold earring");
                if (p.patch) bits.push("eye patch");
            }
            if (p.tusks) bits.push("small tusks");
            if (p.antenna) bits.push("short antenna");
            if (p.lamp) bits.push("small helmet lamp");
            if (p.canister) bits.push("breathing canister");
            bits.push(faction === "voidborn" ? "dark violet-indigo bark, leaves and vines" : "skin tone " + this._colourWord(p.skin, SKIN));
            bits.push(this._colourWord(p.glow, GLOW) + " glow accents");
            if (!/hood|helm|plate|dome|crest|horns/.test(p.gear || "") && faction !== "voidborn") bits.push(this._colourWord(p.hair, HAIR) + " hair");
            detail = ", " + bits.join(", ");
        } else {
            const variants = ["young", "scarred", "veteran", "narrow face", "broad jaw", "visor down", "visor up", "battle-worn"];
            detail = ", variant " + variants[((idx % variants.length) + variants.length) % variants.length];
        }
        return (
            "color pixel-art bust portrait of " + (/^(alien|voidborn)/.test(base[faction]) ? "an " : "a ") + (base[faction] || (faction + " sci-fi pilot")) + detail
            + ", bust portrait, head and shoulders with the full upper torso and chest visible, broad shoulders reaching both side edges of the frame, the torso fills the whole lower half and runs off the bottom edge (cropped by the frame, no empty space below the shoulders, never a floating head or narrow neck column), solid magenta background #FF00FF, "
            + "crisp pixels, limited palette, match only the pixel-art style of the reference image, not its human anatomy, "
            + "game UI portrait, no text, no UI"
        );
    }

    /** Prompt for a hull segment (front/center/back/wing). Wings are painted once and mirrored. */
    segmentPrompt(id) {
        const raw = String(id || "");
        const m = raw.match(/-(front|center|back|wingLeft|wingRight|wing)$/);
        const seg = m ? m[1] : "center";
        const shipName = this.formatLabel(raw.replace(/-(front|center|back|wingLeft|wingRight|wing)$/, "")).toLowerCase();
        if (seg === "wing" || seg === "wingLeft" || seg === "wingRight") {
            return (
                "top-down spaceship LEFT WING segment only for " + shipName
                + ", isolated wing panel pointing left, clean vertical root edge on the right for docking, "
                + "no fuselage, no thrusters, grayscale pixel art, solid magenta background #FF00FF, "
                + "will be mirrored for the right wing"
            );
        }
        if (seg === "front") {
            return (
                "top-down spaceship NOSE / FRONT segment only for " + shipName
                + ", pointed tip facing up, flat bottom docking edge, no wings, grayscale pixel art, "
                + "solid magenta background #FF00FF"
            );
        }
        if (seg === "back") {
            return (
                "top-down spaceship AFT / BACK segment only for " + shipName
                + ", thruster bay facing down, flat top docking edge, no wings, grayscale pixel art, "
                + "solid magenta background #FF00FF"
            );
        }
        return (
            "top-down spaceship CENTER FUSELAGE segment only for " + shipName
            + ", rectangular mid body, flat top and bottom docking edges, no wings, "
            + "grayscale pixel art, solid magenta background #FF00FF"
        );
    }

    getTypes() {
        return [
            { id: "portrait", label: "PORTRAITS" },
            { id: "backdrop", label: "BACKDROPS" },
            { id: "item", label: "ITEMS" },
            { id: "icon", label: "ICONS" },
            { id: "ability", label: "ABILITIES" },
            { id: "ship", label: "HULLS" },
            { id: "shipSegment", label: "SEGMENTS" },
            { id: "faction", label: "FACTIONS" },
            { id: "weapon", label: "WEAPONS" },
            { id: "shot", label: "SHOTS" },
            { id: "galaxy", label: "GALAXIES" },
            { id: "planet", label: "PLANETS" },
            { id: "environment", label: "ENVIRONMENTS" },
            { id: "station", label: "STATIONS" },
            { id: "obstacle", label: "OBSTACLES" },
            { id: "bezel", label: "BEZELS" }
        ];
    }

    listBezels() {
        const factions = ["terran", "kronax", "pirate", "machine", "voidborn"];
        return factions.map((id) => this.entry("bezel", id, {
            label: id.toUpperCase() + " BEZEL",
            size: 192,
            folder: "ui",
            fileId: id + "-bezel-art",
            targetPath: "assets/ui/" + id + "-bezel-art.svg",
            filenamePrefix: "ui/vf_bezel_" + id,
            promptSuffix:
                "hollow pixel UI bezel frame for faction " + id
                + ", chunky retro rim, magenta glass hole, no soft corners",
            faction: id,
            kind: "full"
        }));
    }

    list(type) {
        switch (type) {
            case "mount":
                return this.listMounts();
            case "icon":
                return this.listIcons();
            case "ability":
                return this.listAbilities();
            case "ship":
                return this.listShips();
            case "shipSegment":
                return this.listShipSegments();
            case "enemy":
                return this.listEnemies();
            case "faction":
                return this.listFactions();
            case "factionShip":
                return this.listFactionShips();
            case "weapon":
                return this.listWeapons();
            case "shot":
                return this.listShots();
            case "item":
                return this.listItems();
            case "galaxy":
                return this.listGalaxies();
            case "planet":
                return this.listPlanets();
            case "obstacle":
                return this.listObstacles();
            case "environment":
                return this.listEnvironments();
            case "station":
                return this.listStations();
            case "portrait":
                return this.listPortraits();
            case "backdrop":
                return this.listPortraitBackdrops();
            case "bezel":
                return this.listBezels();
            default:
                return [];
        }
    }

    get(type, id) {
        if (type === "faction") {
            const emblem = this.listFactions().find((e) => e.id === id);
            if (emblem) return emblem;
            return this.listFactionShips().find((e) => e.id === id) || null;
        }
        return this.list(type).find((e) => e.id === id) || null;
    }

    /** Emblems + ships for the unified FACTIONS library view. */
    listFactionLibrary() {
        return this.listFactions().concat(this.listFactionShips());
    }

    /** Resolve a sprite/icon key (or hangar module) to a registry entry. */
    findByKey(key) {
        if (!key) return null;
        const k = String(key);
        const types = this.getTypes();
        for (let i = 0; i < types.length; i++) {
            const entries = this.list(types[i].id);
            for (let j = 0; j < entries.length; j++) {
                const e = entries[j];
                if (e.id === k || e.spriteKey === k) return e;
            }
        }
        const ships = this.listFactionShips();
        for (let j = 0; j < ships.length; j++) {
            const e = ships[j];
            if (e.id === k || e.spriteKey === k) return e;
        }
        // factionTerran → faction-terran
        if (/^faction[A-Z]/.test(k)) {
            const id = k.slice(7).toLowerCase();
            const emblem = this.get("faction", "faction-" + id);
            if (emblem) return emblem;
        }
        if (k.indexOf("ability_") === 0) {
            const hit = this.get("ability", k.slice(8));
            if (hit) return hit;
        }
        if (k.indexOf("mount_") === 0) {
            const hit = this.get("mount", k);
            if (hit) return hit;
        }
        return null;
    }
}
