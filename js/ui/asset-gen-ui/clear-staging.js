"use strict";

// AssetGenUI methods, split from asset-gen-ui.js.

// DESIGN of a faction station, its own set per faction: each choice is added to the render prompt. "auto" adds nothing.
const AG_STATION_TRAITS_KEY = "vf_station_traits_v1";
const AG_STATION_TRAITS = {
    terran: [
        { k: "navy", label: "NAVY CLASS", opts: ["customs post", "fleet carrier dock", "orbital fortress", "trade hub"],
            text: ["a compact armed customs checkpoint with radar dish", "long flat flight decks with parked fighters like an aircraft carrier", "a squared naval fortress with bastions at the corners", "stacked cargo container racks and loading cranes"] },
        { k: "ring", label: "HABITAT", opts: ["single gravity ring", "double ring", "dome gardens", "stacked decks"],
            text: ["one large rotating gravity wheel with spokes", "two stacked rotating gravity wheels", "glass domes with green gardens on top", "many stacked rectangular crew decks"] },
        { k: "guns", label: "DEFENSE GRID", opts: ["point defense", "twin railguns", "missile silos", "shield pylons"],
            text: ["rows of small point defense guns", "two huge long railguns pointing sideways", "open missile silo hatches in a grid", "four tall shield pylons"] },
        { k: "command", label: "COMMAND", opts: ["bridge tower", "radar array", "flag spire"],
            text: ["a tall command bridge tower on top", "giant radar dishes and antenna masts", "a slim spire with navigation lights and insignia plates"] },
        { k: "wings", label: "POWER", opts: ["solar wings", "fusion drum", "radiator fins"],
            text: ["two very wide rectangular solar panel wings", "a big banded fusion reactor drum", "large flat radiator fins"] }
    ],
    kronax: [
        { k: "totem", label: "WAR TOTEM", opts: ["horned skull", "claw", "jaw fortress", "blade crown"],
            text: ["the whole station is shaped like a giant horned beast skull", "two enormous pincer claws closing around the core", "a massive fanged jaw as the main body", "a crown of huge curved sword blades"] },
        { k: "armor", label: "ARMOR", opts: ["chitin plates", "forged iron", "bone and iron"],
            text: ["overlapping insect chitin armor plates with ridges", "thick forged iron slabs with giant rivets", "giant bones bound with iron bands"] },
        { k: "trophy", label: "TROPHIES", opts: ["wrecked hulls", "chains", "war banners"],
            text: ["broken enemy ship hulls impaled on spikes", "heavy hanging chains and hooks", "long tattered war banners"] },
        { k: "forge", label: "WAR FORGE", opts: ["lava vents", "anvil core", "ramming prow"],
            text: ["glowing molten forge vents and smoke stacks", "a giant blazing furnace in the center", "a huge pointed ramming prow at the top"] },
        { k: "weapons", label: "ARMS", opts: ["harpoons", "siege cannon", "spike mines"],
            text: ["giant harpoon launchers", "one enormous siege cannon barrel", "spiked mine pods studded all over"] }
    ],
    voidborn: [
        { k: "body", label: "ORGANISM", opts: ["jellyfish", "hive", "coral reef", "leviathan eye", "seed pod"],
            text: ["a huge jellyfish-like bell with long trailing tentacles", "a bulbous insect hive full of honeycomb openings", "branching coral growths", "one gigantic open eye surrounded by flesh", "a split open seed pod with petals"] },
        { k: "growth", label: "GROWTH", opts: ["tendrils", "thorn vines", "crystal spines", "egg sacs"],
            text: ["many long curling tendrils", "twisting thorny vines", "clusters of long crystal spines", "clusters of glowing egg sacs"] },
        { k: "maw", label: "LAUNCH MAW", opts: ["toothed mouth", "membrane slit", "petal gate"],
            text: ["the hangar is a round mouth ringed with teeth", "the hangar is a vertical membrane slit", "the hangar is a gate of folding petals"] },
        { k: "rift", label: "VOID RIFT", opts: ["portal ring", "floating shards", "hollow core"],
            text: ["a broken ring around a swirling dark portal", "detached shards floating around the body", "a hollow see-through core"] },
        { k: "glow", label: "BIOLIGHT", opts: ["veins", "pustules", "eyes"],
            text: ["glowing veins across the surface", "bright glowing pustules", "many small glowing eyes"] }
    ],
    pirate: [
        { k: "base", label: "HIDEOUT", opts: ["hollowed asteroid", "wreck pile", "shipwreck keep", "scaffold den"],
            text: ["built into a big hollowed out rough asteroid rock", "a pile of wrecked ship hulls welded together", "one giant derelict battleship turned into a base", "crooked scaffolding with hanging shacks"] },
        { k: "loot", label: "LOOT", opts: ["cargo nets", "fuel tanks", "treasure vault"],
            text: ["bulging nets full of stolen cargo crates", "mismatched stolen fuel tanks strapped on", "a reinforced vault door with chains"] },
        { k: "mark", label: "JOLLY ROGER", opts: ["skull sign", "black sails", "flags"],
            text: ["a large painted skull sign", "ragged black solar sails", "crooked masts with pirate flags"] },
        { k: "guns", label: "SCAVENGED GUNS", opts: ["mismatched turrets", "harpoon winches", "big salvaged cannon"],
            text: ["mismatched salvaged gun turrets sticking out at odd angles", "grappling harpoons and winches", "one oversized salvaged cannon bolted on one side"] },
        { k: "docks", label: "BLACK DOCK", opts: ["plank piers", "crane arm", "docked raiders"],
            text: ["long improvised docking piers", "one big salvage crane with a claw", "several small raider ships docked outside"] }
    ],
    machine: [
        { k: "geometry", label: "GEOMETRY", opts: ["hex lattice", "monolith", "nested rings", "fractal cross", "octahedron"],
            text: ["a honeycomb lattice of identical hexagonal cells", "a single sharp black monolith slab", "several nested concentric rings around a core", "a fractal pattern of repeating cubes", "a giant sharp octahedron"] },
        { k: "core", label: "CPU CORE", opts: ["single eye", "processor die", "energy sphere"],
            text: ["one large circular lens eye in the center", "a square processor chip with pin rows", "a bright energy sphere held by clamps"] },
        { k: "wiring", label: "CIRCUITRY", opts: ["circuit traces", "thick cables", "heat sinks"],
            text: ["glowing circuit board traces", "thick bundled cables looping between modules", "dense rows of heat sink fins"] },
        { k: "drones", label: "DRONES", opts: ["drone swarm", "assembly arms", "docked cubes"],
            text: ["small identical drones hovering around", "jointed robotic assembly arms", "modular cubes snapped onto the sides"] },
        { k: "emitters", label: "EMITTERS", opts: ["antenna needles", "tesla coils", "prism lasers"],
            text: ["long thin needle antennas", "tesla coil pylons", "prism laser emitters at the corners"] }
    ]
};
extendClass(AssetGenUI, {
    clearStaging() {
        this.stagingId = null;
        this.previewDataUrl = null;
        this.stationStage = null;
        if (this._stationView) this._stationView.id = null;   // next station view starts centred again
    },

    setStatus(msg) {
        this.statusText = msg || "";
        const el = this.overlay && this.overlay.querySelector("#agStatus");
        const footerMessage = this.overlay && this.overlay.querySelector("#agFooterMessage");
        if (footerMessage) footerMessage.textContent = this.statusText;
        else if (el) el.textContent = this.statusText;
        // The bottom bar is often scrolled out of view: mirror the message right under the GENERATE buttons.
        const inl = this.overlay && this.overlay.querySelector("#agStatusInline");
        if (inl) inl.remove();
        // Known, fixable problem: offer a one-click fix right in the message bar.
        if (footerMessage) {
            let fix = this.overlay.querySelector("#agAutofix");
            const fixable = /do not match/i.test(this.statusText) && /text encoder/i.test(this.statusText);
            if (fixable && !fix) {
                fix = document.createElement("button");
                fix.type = "button";
                fix.id = "agAutofix";
                fix.className = "ag-status-action ag-autofix";
                fix.textContent = "AUTOFIX";
                fix.title = "Reset MODEL, CLIP and VAE to the workflow defaults (flux-2-klein-4b + qwen 4B)";
                fix.addEventListener("click", () => this.autofixModels());
                footerMessage.insertAdjacentElement("afterend", fix);
            }
            if (fix) fix.hidden = !fixable;
        }
    },

    /** Model / text encoder mismatch: put MODEL, CLIP and VAE back to the workflow defaults and save. */
    autofixModels() {
        ["Unet", "Clip", "Vae"].forEach((k) => {
            ["agLib", "agSet"].forEach((p) => {
                const el = this.overlay && this.overlay.querySelector("#" + p + k);
                if (el) el.value = "";
            });
        });
        this.renderSettings = Object.assign({}, this.renderSettings, { unetName: "", clipName: "", vaeName: "" });
        this.saveRenderSettings();
        this.setStatus("Fixed: MODEL, CLIP and VAE are back on the workflow defaults. Generate again.");
    },

    updateServiceIndicators(bridgeOk, comfyOk) {
        if (!this.overlay) return;
        const update = (id, online, label) => {
            const el = this.overlay.querySelector(id);
            if (!el) return;
            const state = online ? "online" : "offline";
            el.dataset.state = state;
            el.title = label + " " + (online ? "online" : "offline");
            el.setAttribute("aria-label", label + " " + (online ? "online" : "offline"));
        };
        update("#agBridgeIndicator", bridgeOk, "Asset bridge");
        update("#agComfyIndicator", comfyOk, "ComfyUI");
        const message = this.overlay.querySelector("#agFooterMessage");
        if (message) message.textContent = bridgeOk
            ? (comfyOk ? "Bridge OK · ComfyUI OK · Flux2 Klein ready" : "Bridge OK · ComfyUI offline")
            : "Bridge offline · run npm run assets";
        const start = this.overlay.querySelector("#agComfyQuickStart");
        if (start) start.hidden = !!comfyOk;
        const open = this.overlay.querySelector("#agComfyQuickOpen");
        if (open) {
            const host = this.renderSettings.comfyHost || "127.0.0.1";
            const port = this.renderSettings.comfyPort || 6767;
            open.href = "http://" + host + ":" + port;
            open.hidden = !comfyOk;
        }
    },

    async refreshHealth() {
        const h = await assetGenClient.health();
        this.updateServiceIndicators(!!h.ok, !!(h.ok && h.comfy));
        if (!h.ok) {
            this.setStatus(h.error || "Bridge offline — npm run assets");
            return;
        }
        if (!h.comfy) {
            this.setStatus("Bridge OK · ComfyUI offline — Settings → START COMFYUI");
            return;
        }
        this.setStatus("Bridge OK · ComfyUI OK · Flux2 Klein ready");
    },

    async refreshComfyStatusLine() {
        const el = this.overlay && this.overlay.querySelector("#agComfyStatusLine");
        if (!el) return;
        el.textContent = "ComfyUI: checking…";
        el.className = "ag-status";
        try {
            const h = await assetGenClient.health();
            this.updateServiceIndicators(!!h.ok, !!(h.ok && h.comfy));
            if (!h.ok) {
                el.textContent = "Bridge offline · run: npm run assets";
                el.classList.add("ag-comfy-off");
                return;
            }
            const st = h.comfyStatus || await assetGenClient.comfyStatus();
            this._comfyStatus = st;
            // Adopt discovered port/root from bridge so UI matches live Comfy
            if (st && st.port) {
                const discovered = Number(st.port);
                if (discovered && discovered !== Number(this.renderSettings.comfyPort)) {
                    this.renderSettings.comfyPort = discovered;
                    this.saveRenderSettings();
                    const portInput = this.overlay.querySelector("#agSetComfyPort");
                    if (portInput) portInput.value = String(discovered);
                    this.updateHintPorts();
                }
            }
            if (st.running) {
                el.textContent = "ComfyUI ONLINE · " + (st.url || "") + (st.pid ? (" · pid " + st.pid) : "");
                el.classList.add("ag-comfy-on");
            } else {
                el.textContent = "ComfyUI OFFLINE · " + (st.url || "") + " · press START COMFYUI";
                el.classList.add("ag-comfy-off");
            }
            if (st.rootExists === false) el.textContent += " · root missing";
        } catch (e) {
            this.updateServiceIndicators(false, false);
            el.textContent = "Status error · " + String(e && e.message || e);
            el.classList.add("ag-comfy-off");
        }
    },

    async pushComfyConfigToBridge() {
        this.readSettingsFromForm();
        // Never push stale 8188 while Quicky Comfy is known to use 6767
        const root = String(this.renderSettings.comfyRoot || "");
        if (root.indexOf("/mnt/quicky2/") === 0 && Number(this.renderSettings.comfyPort) === 8188) {
            this.renderSettings.comfyPort = 6767;
            const portInput = this.overlay && this.overlay.querySelector("#agSetComfyPort");
            if (portInput) portInput.value = "6767";
        }
        this.saveRenderSettings();
        return assetGenClient.setComfyConfig({
            host: this.renderSettings.comfyHost,
            port: this.renderSettings.comfyPort,
            root: this.renderSettings.comfyRoot,
            autoStartComfy: this.renderSettings.autoStartComfy
        });
    },

    /** Stop and start the bridge through the dev server; ComfyUI keeps running. */
    async onBridgeRestart() {
        if (this.busy) { this.setStatus("A render is running — restart the bridge afterwards."); return; }
        const btn = this.overlay.querySelector("#agBridgeRestart");
        this.busy = true;
        if (btn) btn.disabled = true;
        this.setStatus("Restarting asset bridge…");
        try {
            await assetGenClient.stopBridgeViaDevServer();
            await assetGenClient.startBridgeViaDevServer();
            let h = null;
            for (let i = 0; i < 20 && !(h && h.ok); i++) {
                await new Promise((r) => setTimeout(r, 300));
                h = await assetGenClient.health(true);
            }
            if (!h || !h.ok) throw new Error("bridge still offline");
            await this.refreshHealth();
            this.setStatus("Asset bridge restarted · " + (h.comfy ? "ComfyUI OK" : "ComfyUI offline"));
        } catch (e) {
            this.setStatus("Restart failed · " + String(e && e.message || e));
        } finally {
            this.busy = false;
            if (btn) btn.disabled = false;
        }
    },

    async onComfyStart() {
        this.setStatus("Starting ComfyUI…");
        try {
            await this.pushComfyConfigToBridge();
            const r = await assetGenClient.startComfy();
            this.setStatus(r.message || (r.already ? "ComfyUI already running" : "ComfyUI started"));
            await this.refreshComfyStatusLine();
            await this.refreshHealth();
        } catch (e) {
            this.setStatus("Start failed · " + String(e && e.message || e) + " · bridge? npm run assets");
            await this.refreshComfyStatusLine();
        }
    },

    async onComfyStop() {
        this.setStatus("Stopping ComfyUI…");
        try {
            const r = await assetGenClient.stopComfy();
            this.setStatus(r.message || "ComfyUI stopped");
            await this.refreshComfyStatusLine();
            await this.refreshHealth();
        } catch (e) {
            this.setStatus("Stop failed · " + String(e && e.message || e));
            await this.refreshComfyStatusLine();
        }
    },

    drawCurrentPreview(entry) {
        const box = this.overlay.querySelector("#agCurrent");
        if (!box) return;
        box.innerHTML = "";
        box.classList.remove("is-inv");
        const res = this.overlay.querySelector("#agEnvRes");
        if (res) res.hidden = !(entry && entry.type === "environment");

        // Ships and ship parts always fly through space (.is-space in asset-gen-ui.css).
        this.overlay.classList.toggle("is-space", !!(entry
            && (["ship", "enemy", "factionShip", "shipSegment"].includes(entry.type) || entry.kitId)));
        if (entry && entry.type === "environment") this.renderEnvStatesCard(entry);
        if (this.bindFaceView) this.bindFaceView(box, !!(entry && (entry.type === "portrait" || entry.kind === "portrait")), entry);
        if (box.parentNode) box.parentNode.querySelectorAll(":scope > .ag-inv-bar").forEach((b) => b.remove());
        if (!entry) return;
        const isFace = !!(entry && (entry.type === "portrait" || entry.kind === "portrait"));
        // Live voxel portrait so BACKDROP + ANIMATION play in CURRENT.
        if (isFace && typeof voxelPortrait !== "undefined" && voxelPortrait.canvasHtml
            && typeof VXP !== "undefined") {
            let v = (entry.variant != null) ? Number(entry.variant) : NaN;
            if (!Number.isFinite(v)) {
                const m = String(entry.id || entry.fileId || "").match(/(\d+)\s*$/);
                v = m ? (parseInt(m[1], 10) - 1) : 0;
            }
            const look = {
                faction: entry.faction || "terran",
                v: v,
                bgv: this.portraitBgv | 0,
                bga: this.portraitBga | 0
            };
            box.innerHTML = voxelPortrait.canvasHtml(look, null, null);
            if (voxelPortrait.scan) voxelPortrait.scan(box);
            // If a painted PNG exists it still wins via voxelPortrait.painted().
            return;
        }
        if (entry.type === "backdrop" && this.drawBackdropInto) {
            // Animated like in game: repaint the backdrop every frame while this box is on screen.
            const t0 = performance.now();
            clearInterval(this._backdropTimer);
            const paint = () => {
                const now = this.currentEntry();   // a fresh object on every call: compare by id
                if (!box.isConnected || !now || now.type !== entry.type || now.id !== entry.id) { clearInterval(this._backdropTimer); return; }
                this.drawBackdropInto(box, entry, 256, (performance.now() - t0) / 1000);
                const cv = box.querySelector("canvas.ag-backdrop-cv");
                if (cv) cv.style.objectFit = "contain";   // the box stretches the canvas: keep its proportions
            };
            paint();
            this._backdropTimer = setInterval(paint, 110);
            return;
        }
        clearInterval(this._backdropTimer);
        if (isFace) { this.drawThumbInto(box, entry, 256); return; }
        if (entry.type === "station") { this.drawStationStages(box, entry); return; }
        if (entry.kitId) { this.drawAreaStage(box, entry); return; }
        // Parts: a normal inventory grid with the item on it (drag & drop to try placements).
        if ((entry.type === "item" || entry.type === "weapon" || entry.type === "ability")
            && this.drawInventoryPreview && typeof physicalItem !== "undefined") {
            this.drawInventoryPreview(box, entry);
            return;
        }
        // The big view is a pure magnification of the small rendering (same pixels, zoomed), never a re-draw at a larger size.
        const BASE = 96;                                       // same rendering as the S / M / L tiles below
        // Width only: the just-emptied box has no height of its own yet. The 1:1 box (~130px) sits to the right.
        const k = Math.max(2, Math.min(4, Math.floor(((box.clientWidth || 376) - 140) / BASE)));
        // Parts always show a size state (picked below, else the one the game uses), exactly like its tile.
        const isPart = !!((entry.type === "item" || entry.type === "weapon" || entry.type === "ability") && this.drawItemCell && this.itemPartOf);
        const picked = this._variantSel && this._variantSel.id === entry.id ? this._variantSel : null;
        const sel = picked || (isPart ? { id: entry.id, lv: this.itemPartOf(entry).level } : null);
        const useState = !!(sel && this.drawItemCell);
        const render = () => {
            if (useState) return this.drawItemCell(entry, BASE, sel.lv);
            const host = document.createElement("div");
            // Environments: the real combat terrain here, the painted thumbnail is for the list only.
            const cfg = entry.type === "environment" && typeof planetConfigManager !== "undefined" ? planetConfigManager.getConfig(entry.id) : null;
            if (cfg) {
                const c = document.createElement("canvas");
                c.width = this.envPreviewRes(); c.height = c.width;
                c.style.cssText = "width:" + BASE + "px;height:" + BASE + "px;image-rendering:pixelated";
                const known = !/^bg/.test(this._envState || "") || (cfg.backgroundLayers || [])[Number(this._envState.slice(2))];
                this.drawEnvironmentState(c, cfg, known ? this._envState || "" : "");
                host.appendChild(c);
                return host;
            }
            this.drawThumbInto(host, entry, BASE);
            return host;
        };
        const big = document.createElement("div");
        big.className = "ag-big";
        const zoom = document.createElement("div");
        zoom.className = "ag-zoom";
        zoom.style.cssText = "width:" + BASE + "px;height:" + BASE + "px";
        zoom.appendChild(render());
        big.appendChild(zoom);
        box.appendChild(big);
        // Pan / zoom survives redraws of the same entry; another entry starts centred at the default factor.
        if (!this._pz || this._pz.id !== entry.id) this._pz = this.newPanZoom(entry.id, k);
        this.bindPreviewTools();
        this.applyPreviewPanZoom();
        // Default zoom = largest whole factor at which the WHOLE grid fits the viewport (known only after layout).
        requestAnimationFrame(() => {
            const pz = this._pz;
            if (!pz || !big.isConnected) return;
            const fit = Math.max(1, Math.floor(Math.min(big.clientWidth - 8, big.clientHeight - 8) / BASE));
            if (pz.s === pz.base) pz.s = fit;   // not zoomed by hand
            if (pz.base > 0) pz.base = fit;
            pz.fit = fit;
            this.applyPreviewPanZoom();
        });
        if (entry.type === "environment") return;   // a scenery has no 1:1 size to compare
        const small = this.addOriginalInset(box, BASE);
        small.appendChild(render());
        small.nextElementSibling.textContent = (useState ? ["S", "M", "L"][sel.lv] + " · " : "") + "1:1";
    },

    /** Pixel resolution of the environment preview (the terrain is drawn at 240). */
    envPreviewRes() {
        const n = parseInt(localStorage.getItem("vf_ag_env_res"), 10);
        return Number.isFinite(n) ? Math.max(48, Math.min(240, n)) : 240;
    },

    /**
     * Station view: all stages or one (stage slider), wheel zoom, drag to pan, double-click to reset.
     * With a staged render a horizontal before/after divider can be pulled up: NEW appears below it.
     * Nothing here changes the list selection, so a staged render is never discarded.
     */
    drawStationStages(box, entry) {
        // How the results are shown (ALL / SINGLE, compare mode, divider position) is remembered across reloads.
        if (!this._stationView) {
            let saved = {};
            try { saved = JSON.parse(localStorage.getItem("vf_ag_station_view") || "{}") || {}; } catch (e) { saved = {}; }
            this._stationView = Object.assign({ mode: "all", compare: "slider", split: 50 }, saved, { z: 1, x: 0, y: 0 });
        }
        const v = this._stationView;
        const remember = () => {
            try { localStorage.setItem("vf_ag_station_view", JSON.stringify({ mode: v.mode, compare: v.compare, split: v.split })); } catch (e) { /* ignore */ }
        };
        if (v.id !== entry.id) { v.id = entry.id; v.tier = entry.variant || 1; v.z = 1; v.x = 0; v.y = 0; }
        const staged = !!(this.previewDataUrl && this.stationStage && this.stationStage.faction === entry.faction);
        const tiers = v.mode === "single" ? [v.tier] : FACTION_STATION_TIERS;
        const redraw = () => { box.innerHTML = ""; this.drawStationStages(box, entry); };
        const el = (tag, cls, text) => {
            const n = document.createElement(tag);
            n.className = cls;
            if (text) n.textContent = text;
            return n;
        };

        const root = el("div", "ag-st");
        const bar = el("div", "ag-st-bar");
        [["all", "ALL"], ["single", "SINGLE"]].forEach(([mode, label]) => {
            const btn = el("button", "ag-st-btn" + (v.mode === mode ? " is-on" : ""), label);
            btn.type = "button";
            btn.addEventListener("click", () => { v.mode = mode; remember(); v.z = 1; v.x = 0; v.y = 0; redraw(); });
            bar.appendChild(btn);
        });
        if (v.mode === "single") {
            const range = el("input", "ag-st-range");
            range.type = "range"; range.min = 1; range.max = FACTION_STATION_TIERS.length; range.step = 1; range.value = v.tier;
            range.addEventListener("input", () => {
                v.tier = Number(range.value); corner.textContent = "STAGE " + v.tier;
                root.querySelectorAll(".ag-st-rail button").forEach((b) => b.classList.toggle("is-on", Number(b.dataset.tier) === v.tier));
                fill();
            });
            bar.append(range);
        }
        // With a new render: both pictures on top of each other with the divider, or one above the other.
        if (staged) {
            [["slider", "SLIDER"], ["stack", "TOP / BOTTOM"], ["result", "ONLY RESULTS"]].forEach(([compare, label], i) => {
                const btn = el("button", "ag-st-btn" + (i ? "" : " ag-st-first") + (v.compare === compare ? " is-on" : ""), label);
                btn.type = "button";
                btn.addEventListener("click", () => { v.compare = compare; remember(); v.z = 1; v.x = 0; v.y = 0; redraw(); });
                bar.appendChild(btn);
            });
        }
        const stacked = staged && v.compare === "stack";
        const onlyResult = staged && v.compare === "result";
        // Hangar exit markers: can be switched off; remembered.
        let marks = true;
        try { marks = localStorage.getItem("vf_ag_station_marks") !== "0"; } catch (e) { marks = true; }
        const markBtn = el("button", "ag-st-btn" + (marks ? " is-on" : ""), "HANGAR MARKER");
        markBtn.type = "button";
        markBtn.title = "Show or hide the yellow hangar exit markers";
        markBtn.addEventListener("click", () => {
            try { localStorage.setItem("vf_ag_station_marks", marks ? "0" : "1"); } catch (e) { /* ignore */ }
            redraw();
        });
        bar.appendChild(markBtn);

        const view = el("div", "ag-st-view");
        view.title = "Wheel: zoom · drag: move · double-click: reset";
        const before = el("div", "ag-st-layer"), after = el("div", "ag-st-layer");
        const rows = [before, after].map((layer) => {
            const row = el("div", "ag-st-row");
            layer.appendChild(row);
            view.appendChild(layer);
            return row;
        });

        const sheet = staged ? new Image() : null;
        const fill = () => {
            const list = v.mode === "single" ? [v.tier] : tiers;
            rows.forEach((row, r) => {
                row.innerHTML = "";
                if (r === 1 && !staged) return;
                list.forEach((tier) => {
                    const cell = el("div", "ag-st-cell");
                    if (r === 0) {
                        const id = factionStationKey(entry.faction, tier);
                        this.drawThumbInto(cell, Object.assign({}, entry, { id: id, spriteKey: id, variant: tier, targetPath: "assets/stations/sprites/" + id + ".png" }), FACTION_STATION_ART);
                    } else {
                        const c = document.createElement("canvas");
                        c.width = c.height = FACTION_STATION_ART;
                        const paint = () => {
                            const w = sheet.naturalWidth / FACTION_STATION_TIERS.length;
                            const x = c.getContext("2d");
                            x.imageSmoothingEnabled = false;
                            x.drawImage(sheet, FACTION_STATION_TIERS.indexOf(tier) * w, 0, w, sheet.naturalHeight, 0, 0, c.width, c.height);
                            tintFactionStation(c, entry.faction);
                        };
                        if (sheet.complete && sheet.naturalWidth) paint(); else sheet.addEventListener("load", paint);
                        cell.appendChild(c);
                    }
                    const set = factionStationSettings(entry.faction);
                    const mark = el("i", "ag-st-exit");
                    mark.title = "Hangar exit";
                    mark.style.left = set.exitX + "%";
                    mark.style.top = (set.exitY / 100 * FACTION_STATION_ART) + "px";
                    if (marks) cell.appendChild(mark);
                    // A single stage is named in the top right corner of the view instead.
                    if (v.mode !== "single") cell.appendChild(el("span", "ag-st-cap", "STAGE " + tier));
                    row.appendChild(cell);
                });
            });
            apply();
            // Saved pictures load a moment later: centre again once they are there.
            [150, 600].forEach((ms) => setTimeout(apply, ms));
        };

        /** Vertical middle (px inside the row) of all opaque pixels of the row's pictures. */
        const artMiddle = (row) => {
            let top = Infinity, bottom = -Infinity;
            row.querySelectorAll("canvas").forEach((c) => {
                const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
                const k = FACTION_STATION_ART / c.height;
                for (let i = 3; i < d.length; i += 4) {
                    if (!d[i]) continue;
                    const y = Math.floor((i >> 2) / c.width);
                    top = Math.min(top, c.offsetTop + y * k);
                    bottom = Math.max(bottom, c.offsetTop + (y + 1) * k);
                }
            });
            return bottom > top ? (top + bottom) / 2 : row.offsetHeight / 2;
        };

        const apply = () => {
            const row = rows[onlyResult ? 1 : 0];
            const h = before.clientHeight;
            const fit = (row.offsetWidth && view.clientWidth)
                ? Math.min((view.clientWidth - 16) / row.offsetWidth, (h - 16) / row.offsetHeight) : 1;
            // The limit grows with the zoom: every edge of the enlarged row can be brought to the middle of the view.
            const maxX = Math.max(view.clientWidth, row.offsetWidth * fit * v.z) / 2;
            const maxY = Math.max(view.clientHeight, row.offsetHeight * fit * v.z) / 2;
            v.x = Math.max(-maxX, Math.min(maxX, v.x));
            v.y = Math.max(-maxY, Math.min(maxY, v.y));
            // Stages stand on a common baseline, so the visible art is not in the middle of its frame: shift it there.
            const dy = (row.offsetHeight / 2 - artMiddle(row)) * fit * v.z;
            const t = "translate(-50%, -50%) translate(" + Math.round(v.x) + "px," + Math.round(v.y + dy) + "px) scale(" + (fit * v.z) + ")";
            rows.forEach((r) => { r.style.transform = t; });
        };

        const corner = el("span", "ag-st-corner", "STAGE " + v.tier);
        if (v.mode === "single") view.appendChild(corner);
        let line = null;
        const split = () => {
            if (!line) return;
            before.style.clipPath = "inset(0 0 " + (100 - v.split) + "% 0)";
            after.style.clipPath = "inset(" + v.split + "% 0 0 0)";
            line.style.top = v.split + "%";
        };
        if (stacked) {
            view.classList.add("is-stacked");
            before.appendChild(el("span", "ag-st-tag is-corner", "BEFORE"));
            after.appendChild(el("span", "ag-st-tag is-corner", "NEW"));
        } else if (onlyResult) {
            before.style.visibility = "hidden";   // keeps its size: fit and centring are measured on it
        } else if (staged) {
            line = el("div", "ag-st-split");
            line.append(el("span", "ag-st-tag is-before", "BEFORE ▲"), el("span", "ag-st-tag is-after", "NEW ▼"));
            view.appendChild(line);
            split();
        }
        if (staged) sheet.src = this.previewDataUrl;

        view.addEventListener("wheel", (e) => {
            e.preventDefault();
            const r = view.getBoundingClientRect();
            const mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
            const z = Math.max(0.25, Math.min(16, v.z * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
            const f = z / v.z;
            v.x = mx - (mx - v.x) * f; v.y = my - (my - v.y) * f; v.z = z;
            apply();
        }, { passive: false });
        view.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            const onLine = !!(line && line.contains(e.target));
            const x0 = e.clientX - v.x, y0 = e.clientY - v.y;
            const mv = (ev) => {
                if (onLine) {
                    const r = view.getBoundingClientRect();
                    v.split = Math.max(0, Math.min(100, (ev.clientY - r.top) / r.height * 100));
                    split();
                } else { v.x = ev.clientX - x0; v.y = ev.clientY - y0; apply(); }
            };
            const up = () => { if (onLine) remember(); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
            window.addEventListener("pointermove", mv);
            window.addEventListener("pointerup", up);
        });
        view.addEventListener("dblclick", () => { v.z = 1; v.x = 0; v.y = 0; apply(); });

        const rail = el("div", "ag-st-rail");
        [0].concat(FACTION_STATION_TIERS).forEach((tier) => {
            const on = tier ? (v.mode === "single" && v.tier === tier) : v.mode === "all";
            const btn = el("button", on ? "is-on" : "");
            btn.type = "button";
            btn.dataset.tier = tier;
            btn.title = tier ? "Stage " + tier : "All stages";
            btn.append(el("b", "", tier ? String(tier) : "ALL"));
            btn.addEventListener("click", () => {
                v.mode = tier ? "single" : "all";
                if (tier) v.tier = tier;
                remember();
                v.z = 1; v.x = 0; v.y = 0;
                redraw();
            });
            rail.appendChild(btn);
        });
        const body = el("div", "ag-st-body");
        body.append(rail, view);
        root.append(bar, body);
        // The box gets its final size after layout (or when its card is opened): centre again then.
        if (typeof ResizeObserver !== "undefined") new ResizeObserver(apply).observe(view);
        if (marks) {
            const legend = el("div", "ag-st-legend");
            legend.append(el("i", "ag-st-key"), el("span", "", "Hangar exit: ships launch from this point. Move it with HANGAR X / Y in the STATION card. It is not part of the graphic."));
            root.appendChild(legend);
        }
        // A running render keeps its progress bar when the view is redrawn.
        if (this._denoiseEl) root.appendChild(this._denoiseEl);
        box.appendChild(root);
        fill();
        requestAnimationFrame(apply);
    },

    /**
     * One denoise frame of a station sheet -> one cut-out per stage: the background (flooded in from the border) is
     * removed, the art turned grey and placed on the common baseline like the finished files.
     */
    cutOutStationFrame(img, lock) {
        // The frames are tiny: enlarge them smoothly first, so the cut-out gets a clean outline.
        const up = Math.max(1, Math.round(384 / img.naturalWidth));
        const w = img.naturalWidth * up, h = img.naturalHeight * up;
        const sheet = document.createElement("canvas");
        sheet.width = w; sheet.height = h;
        const x = sheet.getContext("2d");
        x.imageSmoothingEnabled = true;
        x.imageSmoothingQuality = "high";
        x.drawImage(img, 0, 0, w, h);
        const data = x.getImageData(0, 0, w, h), d = data.data;
        const bg = [0, 1, 2].map((c) => (d[c] + d[(w - 1) * 4 + c] + d[(h - 1) * w * 4 + c] + d[(w * h - 1) * 4 + c]) / 4);
        const isBg = (i) => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) < 90;
        const seen = new Uint8Array(w * h), todo = [];
        const visit = (p) => { if (!seen[p] && isBg(p * 4)) { seen[p] = 1; todo.push(p); } };
        for (let i = 0; i < w; i++) { visit(i); visit((h - 1) * w + i); }
        for (let j = 0; j < h; j++) { visit(j * w); visit(j * w + w - 1); }
        while (todo.length) {
            const p = todo.pop(), px = p % w;
            if (px > 0) visit(p - 1);
            if (px < w - 1) visit(p + 1);
            if (p >= w) visit(p - w);
            if (p < w * (h - 1)) visit(p + w);
        }
        // Drop loose crumbs of background: only connected shapes of some size belong to a station.
        const done = new Uint8Array(w * h), least = w * h * 0.002;
        for (let start = 0; start < w * h; start++) {
            if (seen[start] || done[start]) continue;
            const shape = [start];
            done[start] = 1;
            for (let n = 0; n < shape.length; n++) {
                const p = shape[n], px = p % w;
                [px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1, p - w, p + w].forEach((q) => {
                    if (q >= 0 && q < w * h && !seen[q] && !done[q]) { done[q] = 1; shape.push(q); }
                });
            }
            if (shape.length < least) shape.forEach((p) => { seen[p] = 1; });
        }
        for (let p = 0; p < w * h; p++) {
            const i = p * 4;
            d[i] = d[i + 1] = d[i + 2] = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
            d[i + 3] = seen[p] ? 0 : 255;
        }
        x.putImageData(data, 0, 0);
        const n = FACTION_STATION_TIERS.length;
        // Cut between the stations at the emptiest column near each 1/n mark: they rarely sit exactly in their thirds.
        const filled = new Array(w).fill(0);
        for (let p = 0; p < w * h; p++) if (!seen[p]) filled[p % w]++;
        const cuts = [0];
        for (let k = 1; k < n; k++) {
            const mark = Math.floor(w * k / n), span = Math.floor(w / (n * 3));
            let best = mark;
            for (let i = mark - span; i < mark + span; i++) {
                if (filled[i] < filled[best] || (filled[i] === filled[best] && Math.abs(i - mark) < Math.abs(best - mark))) best = i;
            }
            cuts.push(best);
        }
        cuts.push(w);
        const boxes = FACTION_STATION_TIERS.map((tier, k) => {
            let l = w, r = -1, t = h, b = -1;
            for (let j = 0; j < h; j++) for (let i = cuts[k]; i < cuts[k + 1]; i++) {
                if (seen[j * w + i]) continue;
                l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, j); b = Math.max(b, j);
            }
            return r < l ? null : { l: l, t: t, w: r - l + 1, h: b - t + 1 };
        });
        // The first frame fixes the scale for the whole render, so the stations do not jump in size.
        const fitted = Math.max(1, ...boxes.map((b) => (b ? Math.max(b.w, b.h) : 0))) * 1.14;
        const side = lock ? (lock.side || (lock.side = fitted)) : fitted;
        return boxes.map((b) => {
            const c = document.createElement("canvas");
            c.width = c.height = FACTION_STATION_ART;
            if (b) {
                const k = FACTION_STATION_ART / side, c2 = c.getContext("2d");
                c2.imageSmoothingEnabled = false;
                c2.drawImage(sheet, b.l, b.t, b.w, b.h, (FACTION_STATION_ART - b.w * k) / 2, FACTION_STATION_ART * 0.93 - b.h * k, b.w * k, b.h * k);
            }
            return c;
        });
    },

    /**
     * Draw the running render over the current stations. Before the first frame the static fills their shapes,
     * afterwards the cut-out frames appear with thinning static. Removes the layer when the render is over.
     */
    /** True once a picture has actually been drawn into the canvas. */
    canvasHasArt(canvas) {
        if (!canvas || !canvas.width) return false;
        const d = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < d.length; i += 4) if (d[i]) return true;
        return false;
    },

    paintStationLive() {
        const view = this.overlay && this.overlay.querySelector("#agCurrent .ag-st-view");
        if (!view) return;
        const live = this._stationLive, v = this._stationView;
        let layer = view.querySelector(".ag-st-live");
        const before = view.querySelector(".ag-st-layer:not(.ag-st-live)");
        if (!live || !v || !before || v.id === null || live.entry.id !== v.id) {
            if (layer) layer.remove();
            view.classList.remove("is-rendering", "has-frame");
            return;
        }
        let old = before.querySelectorAll("canvas");
        // Re-render: morph on from the staged result (second layer), not from the saved station again.
        const after = view.querySelectorAll(".ag-st-layer:not(.ag-st-live)")[1];
        const result = after ? after.querySelectorAll("canvas") : [];
        if (result.length === old.length && this.canvasHasArt(result[0])) old = result;
        if (!layer || layer.querySelectorAll("canvas").length !== old.length) {
            if (layer) layer.remove();
            layer = before.cloneNode(true);
            layer.classList.add("ag-st-live");
            layer.style.cssText = "";
            layer.querySelectorAll(".ag-st-exit, .ag-st-tag").forEach((n) => n.remove());
            view.appendChild(layer);
        }
        live.shown = live.shown === undefined ? live.noise : live.shown + (live.noise - live.shown) * 0.15;
        view.classList.add("is-rendering");
        view.classList.toggle("has-frame", !!live.frame);
        layer.firstElementChild.style.transform = before.firstElementChild.style.transform;
        layer.querySelectorAll("canvas").forEach((c, i) => {
            const tier = v.mode === "single" ? v.tier : FACTION_STATION_TIERS[i];
            const source = live.frame ? live.frame[FACTION_STATION_TIERS.indexOf(tier)] : old[i];
            const x = c.getContext("2d");
            x.clearRect(0, 0, c.width, c.height);
            x.imageSmoothingEnabled = false;
            // The outline morphs from the previous picture (first: the current station) into the new one.
            const k = FACTION_STATION_TIERS.indexOf(tier);
            const from = live.last ? live.last[k] : old[i];
            const t = live.frame ? Math.min(1, (Date.now() - live.since) / 900) : 1;
            this.paintStationMorph(c, from, source, t * t * (3 - 2 * t), Math.min(1, live.shown / 0.45), live.entry.faction);
        });
    },

    /** Luminance, alpha and signed outline distance (negative inside) of a station picture; kept on the canvas. */
    stationShape(canvas, size) {
        if (canvas._shape && canvas._shape.stamp === canvas.dataset.stamp) return canvas._shape;
        const n = size || FACTION_STATION_ART;
        const copy = document.createElement("canvas");
        copy.width = copy.height = n;
        const x = copy.getContext("2d");
        x.drawImage(canvas, 0, 0, n, n);
        const d = x.getImageData(0, 0, n, n).data;
        const lum = new Float32Array(n * n), inside = new Uint8Array(n * n);
        for (let p = 0; p < n * n; p++) {
            inside[p] = d[p * 4 + 3] >= 128 ? 1 : 0;
            lum[p] = Math.max(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
        }
        const distanceTo = (value) => {
            const out = new Float32Array(n * n);
            for (let p = 0; p < n * n; p++) out[p] = inside[p] === value ? 0 : n;
            const step = (p, q, cost) => { if (out[q] + cost < out[p]) out[p] = out[q] + cost; };
            for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) {
                const p = y * n + i;
                if (i) step(p, p - 1, 1);
                if (y) { step(p, p - n, 1); if (i) step(p, p - n - 1, 1.4); if (i < n - 1) step(p, p - n + 1, 1.4); }
            }
            for (let y = n - 1; y >= 0; y--) for (let i = n - 1; i >= 0; i--) {
                const p = y * n + i;
                if (i < n - 1) step(p, p + 1, 1);
                if (y < n - 1) { step(p, p + n, 1); if (i < n - 1) step(p, p + n + 1, 1.4); if (i) step(p, p + n - 1, 1.4); }
            }
            return out;
        };
        const toInside = distanceTo(1), toOutside = distanceTo(0);
        const dist = toInside.map((v, p) => (inside[p] ? 0.5 - toOutside[p] : v - 0.5));
        return (canvas._shape = { stamp: canvas.dataset.stamp, lum: lum, inside: inside, dist: dist });
    },

    /**
     * One live frame: the shape at `t` between `from` and `to`, drawn as a hologram (scan lines, bright rim, see-through)
     * to the share `holo`, the rest as the solid station.
     */
    paintStationMorph(canvas, from, to, t, holo, faction, size, color) {
        const n = size || FACTION_STATION_ART;
        const a = this.stationShape(from, n), b = this.stationShape(to, n);
        const hex = color || factionStationColor(faction);
        const base = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
        const x = canvas.getContext("2d");
        const data = x.createImageData(n, n), d = data.data;
        const now = Date.now(), scroll = Math.floor(now / 70), flicker = 0.9 + 0.1 * Math.sin(now / 90) * Math.sin(now / 37);
        const beam = (now / 12) % (n * 1.4);
        const mixed = (p) => a.dist[p] * (1 - t) + b.dist[p] * t;
        for (let p = 0; p < n * n; p++) {
            const here = mixed(p);
            if (here > 0) continue;
            const px = p % n, y = (p / n) | 0;
            const la = a.inside[p] ? a.lum[p] : null, lb = b.inside[p] ? b.lum[p] : null;
            const lum = (la === null ? (lb === null ? 100 : lb) : (lb === null ? la : la * (1 - t) + lb * t)) / 255;
            const rim = here > -1.6 || (px && mixed(p - 1) > 0) || (px < n - 1 && mixed(p + 1) > 0);
            const line = (y + scroll) % 4 < 2 ? 1 : 0.45;
            const sweep = Math.max(0, 1 - Math.abs(y - beam) / 6);
            // Hologram: faction colour washed towards white, lit rim and a beam running down.
            const glow = (0.35 + 0.4 * lum) * line + (rim ? 0.55 : 0) + sweep * 0.5;
            const white = (rim ? 0.45 : 0.15) + sweep * 0.3;
            for (let c = 0; c < 3; c++) {
                const solid = base[c] * lum;
                const light = Math.min(255, (base[c] * (1 - white) + 255 * white) * glow * 1.35);
                d[p * 4 + c] = solid * (1 - holo) + light * holo;
            }
            const see = (rim ? 0.95 : 0.4 + 0.3 * line) * flicker;
            d[p * 4 + 3] = 255 * (1 - holo + see * holo);
        }
        x.putImageData(data, 0, 0);
    },

    loadStationTraits() {
        try { return JSON.parse(localStorage.getItem(AG_STATION_TRAITS_KEY) || "{}") || {}; } catch (e) { return {}; }
    },

    /** `traits` of one faction; null clears them. Rewrites the prompt box for the new design. */
    saveStationTraits(entry, traits) {
        const all = this.loadStationTraits();
        if (traits) all[entry.faction] = traits; else delete all[entry.faction];
        try { localStorage.setItem(AG_STATION_TRAITS_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
        const prompt = this.overlay.querySelector("#agPrompt");
        if (prompt) { prompt.value = this.composePrompt(entry); this._promptEdited = false; this._promptFor = entry.id; }
    },

    composeStationPrompt(entry) {
        const chosen = this.loadStationTraits()[entry.faction] || {};
        const extra = (AG_STATION_TRAITS[entry.faction] || []).filter((d) => chosen[d.k]).map((d) => d.text[d.opts.indexOf(chosen[d.k])]).filter(Boolean);
        if (!extra.length) return entry.promptSuffix;
        // The choices lead the prompt: the model weighs the start most.
        return "Space station design, very clearly visible in all three stations: " + extra.join("; ") + ". " + entry.promptSuffix;
    },

    /** Stepped sliders with a dropdown value, as in the portrait LOOK card. */
    stationDesignGroup(entry) {
        const group = document.createElement("div");
        group.className = "ag-station-group ag-station-design ag-look-grid";
        const legend = document.createElement("b");
        legend.textContent = "DESIGN (changes the prompt — generate to apply)";
        group.appendChild(legend);
        const chosen = Object.assign({}, this.loadStationTraits()[entry.faction]);
        (AG_STATION_TRAITS[entry.faction] || []).forEach((d) => {
            const field = document.createElement("div");
            field.className = "ag-field ag-field-range";
            const label = document.createElement("label");
            label.textContent = d.label;
            const out = document.createElement("select");
            out.className = "ag-trait-select";
            ["auto"].concat(d.opts).forEach((t, n) => { const o = document.createElement("option"); o.value = String(n); o.textContent = t; out.appendChild(o); });
            label.appendChild(out);
            const range = document.createElement("input");
            range.type = "range"; range.min = 0; range.max = d.opts.length; range.step = 1;
            range.value = d.opts.indexOf(chosen[d.k]) + 1;
            range.setAttribute("aria-label", d.label);
            out.value = range.value;
            const commit = (value) => {
                range.value = value; out.value = value;
                const i = Number(value);
                if (i) chosen[d.k] = d.opts[i - 1]; else delete chosen[d.k];
                this.saveStationTraits(entry, chosen);
            };
            range.addEventListener("input", () => commit(range.value));
            out.addEventListener("change", () => commit(out.value));
            field.append(label, range);
            group.appendChild(field);
        });
        return group;
    },

    /** SHOTS only: STYLE card (look of this weapon's projectile) and STATES card (muzzle → flight → impact). */
    /** CANVAS and TOOLS cards: the component editor's pixel painter on the selected pixel sprite. */
    renderPaintCards(entry) {
        const canvasCard = this.overlay.querySelector("#agPaintCanvasCard");
        const toolsCard = this.overlay.querySelector("#agPaintToolsCard");
        if (!canvasCard || !toolsCard) return;
        // An item paints the pixel sprite of its weapon / ability icon.
        if (entry && entry.type === "item") entry = Object.assign({}, entry, { type: entry.partKind === "weapon" ? "weapon" : "ability" });
        const types = ["weapon", "ability", "ship", "enemy", "factionShip", "faction", "obstacle", "icon"];
        const on = !!(entry && !entry.kitId && !entry.builtin && types.indexOf(entry.type) >= 0 && typeof ComponentEditorUI !== "undefined");
        canvasCard.hidden = toolsCard.hidden = !on;
        if (!on) return;
        let painter = this._painter;
        if (!painter) {
            painter = this._painter = new ComponentEditorUI();
            // It paints what the generator has selected and leaves the component editor's own selection alone.
            painter.currentEntry = () => this._paintEntry;
            painter.persistSelection = () => {};
        }
        this._paintEntry = entry;
        painter.typeId = entry.type;
        painter.selectedId = entry.id;
        painter.root = this.overlay;
        painter.visible = true;
        if (!canvasCard.querySelector("#ceCanvas")) {
            const shell = document.createElement("div");
            shell.innerHTML = painter.buildShellHtml();
            canvasCard.querySelector(".ag-card-body").append(shell.querySelector("#ceCanvasWrap"), shell.querySelector("#ceSelectedLabel"));
            const status = document.createElement("div");
            status.id = "ceStatus";
            status.className = "hs-comp-status";
            toolsCard.querySelector(".ag-card-body").append(shell.querySelector("#cePaintBar"), status);
        }
        painter.ensureMeta().then(() => {
            if (this._paintEntry !== entry) return;
            painter.loadEntryFields();
            painter.bindPaint();
            painter.drawCenter();
        });
    },

    renderShotCards(entry) {
        const isShot = !!entry && entry.type === "shot";
        const card = (id) => {
            const el = this.overlay.querySelector(id);
            if (!el) return null;
            el.hidden = !isShot;
            const row = el.querySelector(".ag-shot-row");
            row.replaceChildren();
            return row;
        };
        const styles = card("#agShotStyleCard");
        const states = card("#agShotStatesCard");
        if (!isShot || !styles || !states) return;
        const weapon = entry.id.replace(/_(muzzle|impact)$/, "");
        const current = assetGenRegistry.shotStyleOf(weapon).key;
        assetGenRegistry.shotStyles().forEach((st) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = st.key === current ? "on" : "";
            btn.textContent = st.label;
            btn.addEventListener("click", () => {
                assetGenRegistry.setShotStyle(weapon, st.key);
                this._promptFor = null;
                this.renderDetail();
            });
            styles.appendChild(btn);
        });
        this.renderShotSliders(styles, weapon);
        ["_muzzle", "", "_impact"].forEach((suffix, i) => {
            const state = assetGenRegistry.get("shot", weapon + suffix);
            if (!state) return;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "ag-shot-state" + (state.id === entry.id ? " on" : "");
            const view = document.createElement("span");
            const name = document.createElement("b");
            name.textContent = (i + 1) + " " + ["MUZZLE", "FLIGHT", "IMPACT"][i];
            btn.append(view, name);
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 96;
            view.appendChild(canvas);
            this.animateShot(canvas, state.id);
            btn.addEventListener("click", () => { this.selectLibraryEntry(state); });
            states.appendChild(btn);
        });
    },

    /** STYLE card sliders: change the running animation and, except IMPACT, combat as well. */
    renderShotSliders(host, weapon) {
        const box = document.createElement("div");
        box.className = "ag-shot-fx";
        host.appendChild(box);
        const build = () => {
            if (!box.isConnected || !window.vfShotFx) return;
            box.replaceChildren();
            const values = window.vfShotFx(weapon);
            [
                ["FLIGHT", [["glow", "GLOW", 0, 100], ["core", "CORE", 0, 150], ["trail", "TRAIL LENGTH", 0, 300], ["trailAlpha", "TRAIL STRENGTH", 0, 300], ["pulse", "PULSE", 0, 100]]],
                ["MUZZLE", [["muzzleSize", "SIZE", 40, 300], ["muzzleMs", "TIME (ms)", 40, 400]]],
                ["IMPACT · PREVIEW ONLY", [["impactCount", "SPARKS", 1, 24], ["impactSpeed", "SPREAD", 30, 300]]]
            ].forEach(([title, rows]) => {
                const head = document.createElement("h5");
                head.textContent = title;
                box.appendChild(head);
                rows.forEach(([key, label, min, max]) => {
                    const row = document.createElement("label");
                    const name = document.createElement("span");
                    name.textContent = label;
                    const input = document.createElement("input");
                    input.type = "range";
                    input.min = min; input.max = max; input.value = values[key];
                    const out = document.createElement("output");
                    out.textContent = values[key];
                    input.addEventListener("input", () => {
                        out.textContent = input.value;
                        window.vfSetShotFx(weapon, key, Number(input.value));
                    });
                    row.append(name, input, out);
                    box.appendChild(row);
                });
            });
            const reset = document.createElement("button");
            reset.type = "button";
            reset.textContent = "RESET";
            reset.addEventListener("click", () => { window.vfSetShotFx(weapon, null, null); build(); });
            box.appendChild(reset);
        };
        // The values live with the game's drawing code (combat bundle).
        if (window.ensureVfCombat) window.ensureVfCombat(() => build());
        else build();
    },

    /** Card with the settings of the selected faction's station (all its stages). */
    renderStationPanel(entry) {
        const card = this.overlay.querySelector("#agStationCard");
        if (!card) return;
        const area = !!(entry && entry.kitId);
        this.renderAreaStatesCard(area ? entry : null);
        const on = !!(entry && entry.type === "station") || area;
        card.hidden = !on;
        if (!on) return;
        const title = card.querySelector(".ag-card-title");
        if (title) title.textContent = area ? "STYLE" : "STATION";
        if (area) { this.renderAreaStylePanel(entry, card.querySelector("#agStationSettings")); return; }
        const faction = entry.faction;
        const set = factionStationSettings(faction);
        const box = card.querySelector("#agStationSettings");
        box.innerHTML = "";
        const head = document.createElement("div");
        head.className = "ag-st-cap";
        head.textContent = String(faction).toUpperCase() + " · all stages";
        box.appendChild(head);
        box.appendChild(this.stationDesignGroup(entry));
        const refresh = () => {
            this.drawCurrentPreview(entry);
            this.overlay.querySelectorAll("#agList [data-id^='station-" + faction + "-'] .ag-thumb").forEach((thumb) => {
                const id = thumb.closest("[data-id]").dataset.id;
                this.drawThumbInto(thumb, Object.assign({}, entry, { id: id, spriteKey: id, variant: Number(id.slice(-1)), targetPath: "assets/stations/sprites/" + id + ".png" }), 56);
            });
        };
        // Grouped by what they change; label and value above each slider, like the RENDER card.
        [["DISPLAY", [["bright", "BRIGHTNESS", 50, 160, 5, "%"], ["bob", "FLOATING", 0, 12, 1, " px"]]],
            ["HOMEWORLD (game only)", [["size", "SIZE STEP", -2, 2, 1, ""], ["posX", "POSITION X", -40, 40, 1, "%"], ["posY", "POSITION Y", -100, 100, 5, "%"]]],
            ["HANGAR EXIT", [["exitX", "HANGAR X", 0, 100, 1, "%"], ["exitY", "HANGAR Y", 0, 100, 1, "%"]]]].forEach(([title, fields]) => {
            const group = document.createElement("div");
            group.className = "ag-station-group";
            const legend = document.createElement("b");
            legend.textContent = title;
            group.appendChild(legend);
            fields.forEach(([key, label, min, max, step, unit]) => {
                const field = document.createElement("div");
                field.className = "ag-field ag-field-range";
                const name = document.createElement("label");
                const out = document.createElement("output");
                out.textContent = set[key] + unit;
                name.append(label, out);
                const range = document.createElement("input");
                range.type = "range"; range.min = min; range.max = max; range.step = step; range.value = set[key];
                range.setAttribute("aria-label", label);
                range.addEventListener("input", () => {
                    set[key] = Number(range.value);
                    out.textContent = range.value + unit;
                    saveFactionStationSettings(faction, set);
                    refresh();
                });
                field.append(name, range);
                group.appendChild(field);
            });
            box.appendChild(group);
        });
        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "ag-st-btn";
        reset.textContent = "RESET";
        reset.addEventListener("click", () => { saveFactionStationSettings(faction, null); this.saveStationTraits(entry, null); refresh(); this.renderStationPanel(entry); });
        box.appendChild(reset);
    },

    addOriginalInset(box, px) {
        const wrap = document.createElement("div");
        wrap.className = "ag-orig";
        const body = document.createElement("div");
        body.className = "ag-orig-body";
        body.style.width = body.style.height = px + "px";
        const cap = document.createElement("span");
        cap.textContent = "1:1 · " + px + "px";
        wrap.append(body, cap);
        box.appendChild(wrap);
        return body;
    },

    /** Rebuilding the detail (traits, previews, states) must not move the scrolled columns. */
    renderDetail() {
        if (!this.overlay) return;
        const cols = Array.from(this.overlay.querySelectorAll(".ag-list-wrap,.ag-preview-wrap,.ag-list"));
        const tops = cols.map((c) => c.scrollTop);
        try { this.renderDetailInner(); } finally {
            if (this.updateBreadcrumb) this.updateBreadcrumb();
            cols.forEach((c, i) => { if (c.scrollTop !== tops[i]) c.scrollTop = tops[i]; });
            requestAnimationFrame(() => cols.forEach((c, i) => { if (Math.abs(c.scrollTop - tops[i]) > 1) c.scrollTop = tops[i]; }));
        }
    },

    /** Stats of an item / weapon / ability exactly as the inventory tooltip lists them (name, effect, DMG/SPD, SIZE S/M/L). */
    renderItemStats(entry) {
        let box = this.overlay.querySelector("#agItemStats");
        const isPart = !!(entry && (entry.type === "item" || entry.type === "weapon" || entry.type === "ability"));
        const card = this.overlay.querySelector("#agItemCard");
        if (card) card.hidden = !isPart;
        if (!isPart) { if (box) box.hidden = true; return; }
        if (!box) {
            const top = this.overlay.querySelector(".ag-preview-top");
            if (!top) return;
            box = document.createElement("div");
            box.id = "agItemStats"; box.className = "ag-item-stats";
            top.insertBefore(box, top.firstChild);
        }
        const slm = (typeof shipLoadoutManager !== "undefined") ? shipLoadoutManager : null;
        let kind = entry.partKind || (entry.type === "weapon" ? "weapon" : "ability"), pid = entry.partId || entry.id;
        if (!entry.partKind && kind === "ability" && slm) {
            if (slm.isEnergyId && slm.isEnergyId(pid)) kind = "energy"; else if (slm.isDefenseId && slm.isDefenseId(pid)) kind = "defense";
        }
        let lines = [];
        try {
            if (typeof homeStationUI !== "undefined" && homeStationUI.hangarModuleTip) lines = String(homeStationUI.hangarModuleTip(kind, pid) || "").split("\n").filter(Boolean);
        } catch (e) { lines = []; }
        let size = "S";
        try { if (slm && slm.partSizeLabel) size = slm.partSizeLabel(kind, pid); } catch (e) { /* S */ }
        box.hidden = false;
        box.innerHTML = "";
        const head = document.createElement("div");
        head.className = "ag-item-stats-head";
        const badge = document.createElement("span");
        badge.className = "ag-item-size ag-sz-" + String(size).toLowerCase();
        badge.textContent = size;
        const nm = document.createElement("b");
        nm.textContent = lines[0] || entry.label;
        head.appendChild(badge); head.appendChild(nm);
        // Text beside the size tiles (right) or above them; remembered.
        let side = true;
        try { side = localStorage.getItem("vf_ag_stats_side") !== "0"; } catch (e) { side = true; }
        box.classList.toggle("is-side", side);
        const tg = document.createElement("button");
        tg.type = "button";
        tg.className = "ag-stats-layout";
        const label = () => { tg.textContent = box.classList.contains("is-side") ? "TEXT ▲ OBEN" : "TEXT ▶ RECHTS"; };
        label();
        tg.addEventListener("click", () => {
            const on = !box.classList.contains("is-side");
            box.classList.toggle("is-side", on);
            try { localStorage.setItem("vf_ag_stats_side", on ? "1" : "0"); } catch (e) { /* ignore */ }
            label();
        });
        head.appendChild(tg);
        box.appendChild(head);
        lines.slice(1).forEach((l) => { const d = document.createElement("div"); d.className = "ag-item-stat"; d.textContent = l; box.appendChild(d); });
        // The three size variants of this part (S 1x1 · M 1x2 · L 2x2); the one the game uses is marked.
        if (this.drawItemCell) {
            const row = document.createElement("div");
            row.className = "ag-item-variants";
            const part = this.itemPartOf(entry);
            [0, 1, 2].forEach((lv) => {
                const v = document.createElement("div");
                v.className = "ag-item-variant" + (lv === part.level ? " is-used" : "");
                v.title = ["SMALL 1×1", "MEDIUM 1×2", "LARGE 2×2"][lv] + (lv === part.level ? " · used by the game" : "");
                v.appendChild(this.drawItemCell(entry, 96, lv));
                const cap = document.createElement("span");
                cap.textContent = ["S · 1×1", "M · 1×2", "L · 2×2"][lv] + (lv === part.level ? " ●" : "");
                v.appendChild(cap);
                v.classList.add("ag-var-" + "sml"[lv]);
                const shown = this.inventorySizesShown();
                if (shown[lv] && !shown.every(Boolean)) v.classList.add("is-shown");
                // Same as the S / M / L buttons above the grid; clicking the shown one again = ALL.
                v.addEventListener("click", () => this.selectInventorySize(entry, v.classList.contains("is-shown") ? -1 : lv));
                row.appendChild(v);
            });
            box.appendChild(row);
        }
        const sz = document.createElement("div");
        sz.className = "ag-item-stat";
        sz.textContent = "SIZE " + size + "  ·  " + ({ S: "1×1", M: "1×2", L: "2×2" }[size] || "") + " cells  ·  " + kind.toUpperCase();
        box.appendChild(sz);
    },

    renderDetailInner() {
        if (!this.overlay || this.mainTab !== "library") return;
        const entry = this.currentEntry();
        const prompt = this.overlay.querySelector("#agPrompt");
        const isFace = !!(entry && entry.type === "portrait" && this.composePortraitPrompt);
        if (isFace) this.renderPortraitTraits(entry);
        if (this.renderItemStyle) this.renderItemStyle(entry);
        const addNew = this.overlay.querySelector("#agAcceptNew");
        const restAll = this.overlay.querySelector("#agRestoreAll");
        if (restAll) restAll.hidden = !(entry && entry.type === "portrait");
        const allSt = this.overlay.querySelector("#agStatesAll");
        if (allSt) allSt.hidden = !(entry && entry.type === "portrait");
        if (addNew) { addNew.hidden = !(entry && entry.type === "portrait"); if (this._fitActions) this._fitActions(); }
        if (this.renderPortraitStates) this.renderPortraitStates(entry);
        // The prompt is rebuilt only when another entry is selected (or nothing was typed yet): generating, accepting and
        // other refreshes must keep what the user wrote / composed with the LOOK sliders.
        if (entry && prompt) {
            const changed = this._promptFor !== entry.id;
            if (changed) this._promptEdited = false;
            if ((changed || !this._promptEdited) && document.activeElement !== prompt) {
                prompt.value = this.composePrompt ? this.composePrompt(entry) : (entry.promptSuffix || "");
                this._promptFor = entry.id;
            }
        }
        this.drawCurrentPreview(entry);
        this.renderItemStats(entry);
        this.renderStationPanel(entry);
        this.renderShotCards(entry);
        this.renderPaintCards(entry);
        if (this.renderEnvPanel) this.renderEnvPanel(entry);
        const gen = this.overlay.querySelector("#agGenerated");
        if (!gen) return;
        gen.innerHTML = "";
        // Stations compare old and new inside the left view; the separate result box stays empty (and hidden).
        if (entry && (entry.type === "station" || entry.kitId)) return;
        const isFaceEntry = !!(entry && (entry.type === "portrait" || entry.kind === "portrait"));
        if (this.previewDataUrl && isFaceEntry && typeof voxelPortrait !== "undefined" && voxelPortrait.showArt && typeof VXP !== "undefined") {
            // Same animated presentation as CURRENT: faction backdrop behind the keyed portrait; the key colour is only shown on request.
            let v = (entry.variant != null) ? Number(entry.variant) : NaN;
            if (!Number.isFinite(v)) {
                const m = String(entry.id || entry.fileId || "").match(/(\d+)\s*$/);
                v = m ? (parseInt(m[1], 10) - 1) : 0;
            }
            gen.innerHTML = voxelPortrait.canvasHtml({ faction: entry.faction || "terran", v: v, bgv: this.portraitBgv | 0, bga: this.portraitBga | 0 }, null, null);
            const cv = gen.querySelector("canvas");
            if (cv) voxelPortrait.showArt(cv, this.previewDataUrl, { showKey: false });
            return;
        }
        if (this.previewDataUrl) {
            const keepColor = entry && (entry.type === "portrait" || entry.kind === "portrait");
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement("canvas");
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                const ctx = canvas.getContext("2d");
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(img, 0, 0);
                if (!keepColor && this.renderSettings.colorMode === false) this.desaturateCanvas(canvas);
                gen.innerHTML = "";
                gen.appendChild(canvas);
                if (!(entry && (entry.type === "portrait" || entry.kind === "portrait"))) {
                    const orig = Math.max(16, Math.min(128, (entry && entry.size) || canvas.width || 32));
                    const copy = document.createElement("canvas");
                    copy.width = copy.height = orig;
                    const c2 = copy.getContext("2d");
                    c2.imageSmoothingEnabled = false;
                    c2.drawImage(canvas, 0, 0, orig, orig);
                    this.addOriginalInset(gen, orig).appendChild(copy);
                }
            };
            img.onerror = () => {
                const fallback = document.createElement("img");
                fallback.src = this.previewDataUrl;
                gen.appendChild(fallback);
            };
            img.src = this.previewDataUrl;
        }   // nothing staged: the box stays empty and CSS hides it
    },

    renderSettingsPanel() {
        if (!this.overlay) return;
        const s = this.renderSettings;
        const comfyGrid = this.overlay.querySelector("#agComfyGrid");
        if (comfyGrid) {
            comfyGrid.innerHTML = `
<div class="ag-field">
  <label>BRIDGE URL</label>
  <input type="text" id="agSetBridgeUrl">
</div>
<div class="ag-field">
  <label>COMFY HOST</label>
  <input type="text" id="agSetComfyHost">
</div>
<div class="ag-field">
  <label>COMFY PORT</label>
  <input type="number" id="agSetComfyPort" min="1" max="65535" step="1">
</div>
<div class="ag-field">
  <label>COMFY ROOT</label>
  <input type="text" id="agSetComfyRoot">
</div>
<div class="ag-field ag-field-check">
  <input type="checkbox" id="agSetAutoStartComfy">
  <label for="agSetAutoStartComfy">Auto-start ComfyUI on GENERATE if offline</label>
</div>`;
            comfyGrid.querySelector("#agSetBridgeUrl").value = s.bridgeUrl || "http://127.0.0.1:8787";
            comfyGrid.querySelector("#agSetComfyHost").value = s.comfyHost || "127.0.0.1";
            comfyGrid.querySelector("#agSetComfyPort").value = String(s.comfyPort || 6767);
            comfyGrid.querySelector("#agSetComfyRoot").value = s.comfyRoot || "";
            comfyGrid.querySelector("#agSetAutoStartComfy").checked = !!s.autoStartComfy;
        }
        this.fillRenderSettingsGrid(this.overlay.querySelector("#agSettingsGrid"), "agSet");
        this.fillRenderSettingsGrid(this.overlay.querySelector("#agLibraryRenderGrid"), "agLib");
    },

    fillRenderSettingsGrid(grid, prefix) {
        if (!grid) return;
        const s = this.renderSettings;
        const p = prefix || "agSet";
        grid.classList.add("ag-set4");
        grid.innerHTML = `
<div class="ag-field ag-span2"><label>MODEL</label><select id="${p}Unet"><option value="">default</option></select></div>
<div class="ag-field"><label>CLIP</label><select id="${p}Clip"><option value="">default</option></select></div>
<div class="ag-field"><label>VAE</label><select id="${p}Vae"><option value="">default</option></select></div>
<div class="ag-field ag-field-range"><label title="Output PNG size (portraits: width)">SIZE<output id="${p}OutSizeOut"></output></label><input type="range" id="${p}OutSize" data-values="16,32,64,96,128,192,256,384,512" min="0" max="8" step="1"></div>
<div class="ag-field ag-field-range"><label title="Flux generation size">GEN<output id="${p}GenSizeOut"></output></label><input type="range" id="${p}GenSize" data-values="256,512,768,1024" min="0" max="3" step="1"></div>
<div class="ag-field ag-field-range"><label title="Palette colours (gray levels in gray mode), excluding BG">COLORS<output id="${p}ColorsOut"></output></label><input type="range" id="${p}Colors" min="2" max="15" step="1"></div>
<div class="ag-field ag-field-range"><label>STEPS<output id="${p}StepsOut"></output></label><input type="range" id="${p}Steps" min="1" max="12" step="1"></div>
<div class="ag-field ag-field-range"><label title="Portrait turn to the left in degrees, 0 = frontal">TURN<output id="${p}DirectionOut"></output></label><input type="range" id="${p}Direction" min="0" max="45" step="1"></div>
<div class="ag-field ag-span2"><label title="Empty = random">SEED</label><input type="text" id="${p}Seed" placeholder="random"></div>
<div class="ag-checks">
  <label><input type="checkbox" id="${p}UseEntrySize"><span>Entry size</span></label>
  <label><input type="checkbox" id="${p}AutoAccept"><span>Auto-accept</span></label>
  <label><input type="checkbox" id="${p}Style"><span>Gray prefix</span></label>
  <label title="Full-colour icons instead of grayscale masks"><input type="checkbox" id="${p}ColorMode"><span>Color</span></label>
</div>`;
        const setRange = (id, v) => {
            const el = grid.querySelector("#" + p + id);
            const out = grid.querySelector("#" + p + id + "Out");
            const vals = el.dataset.values ? el.dataset.values.split(",") : null;
            el.value = vals ? String(Math.max(0, vals.indexOf(String(v)))) : String(v);
            const show = () => { if (out) out.textContent = vals ? vals[el.value] : el.value; };
            el.addEventListener("input", show);
            show();
        };
        setRange("OutSize", s.outSize);
        // Moving SIZE means "use this size": turn the entry-size override off.
        grid.querySelector("#" + p + "OutSize").addEventListener("input", () => {
            const ue = grid.querySelector("#" + p + "UseEntrySize");
            if (ue && ue.checked) ue.checked = false;
        });
        setRange("GenSize", s.genSize);
        setRange("Colors", s.colors != null ? s.colors : 15);
        setRange("Steps", s.steps);
        setRange("Direction", s.direction != null ? s.direction : 12);
        grid.querySelector("#" + p + "Seed").value = s.seed != null ? String(s.seed) : "";
        grid.querySelector("#" + p + "UseEntrySize").checked = !!s.useEntrySize;
        grid.querySelector("#" + p + "AutoAccept").checked = !!s.autoAcceptBatch;
        grid.querySelector("#" + p + "Style").checked = !!s.prependStyle;
        grid.querySelector("#" + p + "ColorMode").checked = s.colorMode !== false;
        this.fillModelSelects(grid, p);
        // Cache: every change is saved right away (localStorage), no extra click needed.
        if (!grid._agAutosave) {
            grid._agAutosave = true;
            let timer = null;
            const save = () => {
                clearTimeout(timer);
                timer = setTimeout(() => { this.readSettingsFromForm(); this.saveRenderSettings(); }, 150);
            };
            grid.addEventListener("input", save);
            grid.addEventListener("change", save);
        }
    },

    /** Fill the model dropdowns from ComfyUI (via the bridge); keeps the saved pick, even if ComfyUI is offline. */
    fillModelSelects(grid, p) {
        const s = this.renderSettings;
        const sels = { unet: grid.querySelector("#" + p + "Unet"), clip: grid.querySelector("#" + p + "Clip"), vae: grid.querySelector("#" + p + "Vae") };
        const keep = { unet: s.unetName || "", clip: s.clipName || "", vae: s.vaeName || "" };
        const fill = (key, list) => {
            const el = sels[key];
            if (!el) return;
            const names = list.slice();
            if (keep[key] && names.indexOf(keep[key]) < 0) names.unshift(keep[key]);
            el.innerHTML = "";
            const def = document.createElement("option");
            def.value = ""; def.textContent = "default";
            el.appendChild(def);
            names.forEach((n) => { const o = document.createElement("option"); o.value = n; o.textContent = n; el.appendChild(o); });
            el.value = keep[key] || "";
        };
        fill("unet", []); fill("clip", []); fill("vae", []);
        if (typeof assetGenClient === "undefined" || !assetGenClient.models) return;
        assetGenClient.models().then((m) => {
            fill("unet", m.unet || []); fill("clip", m.clip || []); fill("vae", m.vae || []);
        }).catch(() => { /* ComfyUI offline: dropdowns keep the saved pick */ });
    },

    renderSettingsPrefix() {
        if (!this.overlay) return null;
        if (this.mainTab === "library" && this.overlay.querySelector("#agLibOutSize")) return "agLib";
        if (this.overlay.querySelector("#agSetOutSize")) return "agSet";
        if (this.overlay.querySelector("#agLibOutSize")) return "agLib";
        return null;
    },
});
