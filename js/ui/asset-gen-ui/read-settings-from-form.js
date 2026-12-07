"use strict";

// AssetGenUI methods, split from asset-gen-ui.js.
extendClass(AssetGenUI, {
    readSettingsFromForm() {
        if (!this.overlay) return;
        const g = this.overlay;
        const prefix = this.renderSettingsPrefix();
        if (!prefix) return;
        const outEl = g.querySelector("#" + prefix + "OutSize");
        if (!outEl) return;
        const rv = (el) => (el.dataset && el.dataset.values ? el.dataset.values.split(",")[parseInt(el.value, 10)] : el.value);
        const outSize = parseInt(rv(outEl), 10);
        const genSize = parseInt(rv(g.querySelector("#" + prefix + "GenSize")), 10);
        const colorsRaw = parseInt(g.querySelector("#" + prefix + "Colors").value, 10);
        const steps = parseInt(g.querySelector("#" + prefix + "Steps").value, 10);
        const dirEl = g.querySelector("#" + prefix + "Direction");
        const direction = dirEl ? parseInt(dirEl.value, 10) : this.renderSettings.direction;
        const seedRaw = String(g.querySelector("#" + prefix + "Seed").value || "").trim();
        const bridgeUrl = g.querySelector("#agSetBridgeUrl")
            ? String(g.querySelector("#agSetBridgeUrl").value || "").trim()
            : (this.renderSettings.bridgeUrl || "http://127.0.0.1:8787");
        const comfyHost = g.querySelector("#agSetComfyHost")
            ? String(g.querySelector("#agSetComfyHost").value || "").trim()
            : (this.renderSettings.comfyHost || "127.0.0.1");
        const comfyPort = g.querySelector("#agSetComfyPort")
            ? parseInt(g.querySelector("#agSetComfyPort").value, 10)
            : this.renderSettings.comfyPort;
        const comfyRoot = g.querySelector("#agSetComfyRoot")
            ? String(g.querySelector("#agSetComfyRoot").value || "").trim()
            : this.renderSettings.comfyRoot;
        const autoStartComfy = g.querySelector("#agSetAutoStartComfy")
            ? !!g.querySelector("#agSetAutoStartComfy").checked
            : !!this.renderSettings.autoStartComfy;
        this.renderSettings = {
            outSize: [16, 32, 64, 96, 128, 192, 256, 384, 512].indexOf(outSize) >= 0 ? outSize : 64,
            genSize: [256, 512, 768, 1024].indexOf(genSize) >= 0 ? genSize : 512,
            unetName: g.querySelector("#" + prefix + "Unet") ? String(g.querySelector("#" + prefix + "Unet").value || "") : (this.renderSettings.unetName || ""),
            clipName: g.querySelector("#" + prefix + "Clip") ? String(g.querySelector("#" + prefix + "Clip").value || "") : (this.renderSettings.clipName || ""),
            vaeName: g.querySelector("#" + prefix + "Vae") ? String(g.querySelector("#" + prefix + "Vae").value || "") : (this.renderSettings.vaeName || ""),
            colors: Math.max(2, Math.min(15, colorsRaw || 15)),
            bgColor: "#FF00FF",   // internal only: the model paints on this flat colour, the bridge turns it into an alpha channel
            steps: Math.max(1, Math.min(12, steps || 4)),
            direction: Math.max(0, Math.min(45, Number.isFinite(direction) ? direction : 12)),
            seed: seedRaw === "random" ? "" : seedRaw,
            useEntrySize: !!g.querySelector("#" + prefix + "UseEntrySize").checked,
            autoAcceptBatch: !!g.querySelector("#" + prefix + "AutoAccept").checked,
            prependStyle: !!g.querySelector("#" + prefix + "Style").checked,
            colorMode: g.querySelector("#" + prefix + "ColorMode") ? !!g.querySelector("#" + prefix + "ColorMode").checked : this.renderSettings.colorMode !== false,
            bridgeUrl: bridgeUrl || "http://127.0.0.1:8787",
            comfyHost: comfyHost || "127.0.0.1",
            comfyPort: Number.isFinite(comfyPort) ? comfyPort : 6767,
            comfyRoot: comfyRoot,
            autoStartComfy: autoStartComfy
        };
        this.applyClientConfig();
    },

    buildGenerateOptions(entry, promptOverride) {
        if (this.overlay && this.renderSettingsPrefix()) {
            this.readSettingsFromForm();
        }
        const s = this.renderSettings;
        const isPortrait = !!(entry && entry.type === "portrait");
        const isBezel = !!(entry && entry.type === "bezel");
        const size = (s.useEntrySize && entry && entry.size) ? entry.size : s.outSize;
        const opts = {
            size: isPortrait ? s.outSize : (isBezel ? (entry.size || 192) : size),
            genSize: s.genSize,
            unetName: s.unetName || "",
            clipName: s.clipName || "",
            vaeName: s.vaeName || "",
            steps: s.steps,
            prependStyle: (isPortrait || isBezel) ? false : s.prependStyle,
            colors: isPortrait ? 24 : (s.colors != null ? s.colors : 15),
            bgColor: s.bgColor || "#FF00FF",
            colorMode: s.colorMode !== false
        };
        // Ability icons: 16x16 flat glyph mask like the built-in ones (the game tints it), whatever the sliders say.
        if (entry && entry.type === "ability") {
            opts.size = 16;
            opts.colorMode = false;
            opts.prependStyle = false;
            opts.glyph = true;
        }
        // Hull areas: rendered on the same coarse pixel grid as the areas the game draws.
        if (entry && entry.kitId) {
            opts.size = AG_AREA_GRID;
            opts.colorMode = false;       // black and white, like all hull areas
            opts.colors = AG_AREA_GRAYS;
            // The picked style tile goes along as the shape to start from.
            opts.symmetric = entry.area !== "wing";   // nose, core and aft sit on the centre line
            const ref = this.areaReference(entry);
            if (ref) { opts.referenceDataUrl = ref; opts.keep = this.areaKeep(entry); }
        }
        // Stations: all build-out stages in one picture; gray, the faction colour is added on display.
        if (entry && entry.type === "station") {
            opts.mode = "station-sheet";
            opts.size = FACTION_STATION_ART;   // the grid the game shows: no second resampling
            opts.colorMode = false;
            opts.prependStyle = false;
        }
        if (isPortrait) {
            opts.mode = "portrait";
            // Portraits always follow the SIZE slider (width; height keeps 96:108).
            opts.outWidth = s.outSize;
            opts.outHeight = Math.round(opts.outWidth * 108 / 96);
            opts.direction = s.direction != null ? s.direction : 12;
            if ((this.portraitKeep | 0) > 0 && entry.targetPath) {
                opts.referencePath = entry.targetPath;
                opts.keep = this.portraitKeep | 0;   // bridge falls back to the reference image when the file does not exist
                if (this.portraitReferenceDataUrl) opts.referenceFallbackDataUrl = this.portraitReferenceDataUrl;
            } else if (this.portraitReferenceDataUrl) {
                opts.referenceDataUrl = this.portraitReferenceDataUrl;
            }
        }
        if (isBezel) {
            opts.mode = "bezel";
            opts.faction = entry.faction || entry.id;
            opts.part = entry.kind || "full";
            opts.filenamePrefix = entry.filenamePrefix || ("ui/vf_bezel_" + (entry.id || "frame"));
        }
        if (s.seed !== "" && s.seed != null) opts.seed = Number(s.seed);
        if (promptOverride != null) opts.prompt = promptOverride;
        return opts;
    },

    /** Remember the single stage pictures of a station sheet (ACCEPT saves all of them). */
    keepStationStages(entry, result) {
        if (entry.type !== "station") { this.stationStage = null; return; }
        if (!result.stageIds) throw new Error("Asset bridge is outdated — restart it, then generate again");
        this.stationStage = { faction: entry.faction, ids: result.stageIds };
    },

    /** Accept what is staged for this entry: for a station that is every build-out stage of its faction. */
    async acceptStaged(entry, stagingId) {
        const st = this.stationStage;
        if (entry.type !== "station" || !st || st.faction !== entry.faction) return this.acceptResult(entry, stagingId);
        let result = null;
        for (let i = 0; i < FACTION_STATION_TIERS.length; i++) {
            const id = factionStationKey(entry.faction, FACTION_STATION_TIERS[i]);
            result = await this.acceptResult(Object.assign({}, entry, {
                id: id, spriteKey: id, targetPath: "assets/stations/sprites/" + id + ".png"
            }), st.ids[i]);
        }
        result.path = "assets/stations/sprites (" + entry.faction + ", all stages)";
        return result;
    },

    async acceptResult(entry, stagingId) {
        // Hull areas: only the style the render was made for is written, never the area as a whole.
        const stylePath = entry.kitId ? (this._areaStagedPath || this.areaPath(entry, this.areaStyleIndex(entry))) : null;
        const result = await assetGenClient.accept(stagingId, stylePath || entry.targetPath);
        if (stylePath) {
            this.markStyleSaved(stylePath);
            this.refreshStyleRow(entry);
        }
        const key = entry.spriteKey || entry.id;
        if (typeof spriteLoader !== "undefined" && spriteLoader.reloadSprite) {
            await spriteLoader.reloadSprite(key, result.url);
        }
        if (typeof iconRenderer !== "undefined" && iconRenderer.clearCache) {
            iconRenderer.clearCache();
        }
        if (entry && entry.type === "portrait") {
            if (typeof factionPacks !== "undefined" && factionPacks.reload) {
                await factionPacks.reload();
            }
            if (typeof voxelPortrait !== "undefined" && voxelPortrait.invalidatePainted) {
                voxelPortrait.invalidatePainted(result.url);
            }
            if (this.refreshThumb) this.refreshThumb(entry);
        }
        window.dispatchEvent(new CustomEvent("vf-asset-accepted", {
            detail: { entry: entry, path: result.path, url: result.url, key: key }
        }));
        return result;
    },

    /** While a render runs: poll the bridge and show the denoise steps (latent preview) in the GENERATED box. Returns stop(). */
    startDenoisePreview() {
        let box = this.overlay && this.overlay.querySelector("#agGenerated");
        if (!box || typeof assetGenClient === "undefined" || !assetGenClient.progress) return () => {};
        // Stations show the progress under the stage view instead of in the separate result box.
        const entry = this.currentEntry();
        const stages = entry && entry.type === "station" && this.overlay.querySelector("#agCurrent .ag-st");
        // Hull areas: the same live view inside their preview container.
        const areaStage = entry && entry.kitId && this.overlay.querySelector("#agCurrent .ag-area-st");
        if (areaStage) {
            box = document.createElement("div");
            box.className = "ag-st-progress";
            areaStage.appendChild(box);
            this._areaLive = { entry: entry, frame: null, last: null, noise: 1 };
            this.startAreaLiveFromResult(this._areaLive);
        }
        if (stages) {
            box = this._denoiseEl = document.createElement("div");
            box.className = "ag-st-progress";
            stages.appendChild(box);
        }
        let alive = true, lastSeq = -1, url = null, timer = 0, started = false;
        box.innerHTML = '<div class="ag-denoise"><img class="ag-denoise-img" alt="" hidden><div class="ag-denoise-bar"><i></i></div><span class="ag-denoise-txt">starting…</span></div>';
        const img = box.querySelector(".ag-denoise-img"), bar = box.querySelector(".ag-denoise-bar i"), txt = box.querySelector(".ag-denoise-txt");
        // Noising: moving static over the picture that thins out step by step (full static before the first frame).
        // Stations: no separate picture, the frames are cut out and drawn over the current stations.
        if (stages) {
            img.remove();
            this._stationLive = { entry: entry, frame: null, noise: 1 };
        }
        if (areaStage) img.remove();
        const noise = document.createElement("canvas");
        noise.className = "ag-denoise-noise";
        noise.width = noise.height = 128;
        if (!stages && !areaStage) {
            const frame = document.createElement("div");
            frame.className = "ag-denoise-frame";
            img.parentNode.insertBefore(frame, img);
            frame.append(img, noise);
        }
        const nx = noise.getContext("2d");
        const pixels = nx.createImageData(noise.width, noise.height);
        const paintNoise = () => {
            const d = pixels.data;
            for (let i = 0; i < d.length; i += 4) {
                d[i] = d[i + 1] = d[i + 2] = (Math.random() * 256) | 0;
                d[i + 3] = 255;
            }
            nx.putImageData(pixels, 0, 0);
        };
        const animate = stages ? () => this.paintStationLive() : areaStage ? () => this.paintAreaLive() : paintNoise;
        animate();
        const noiseTimer = setInterval(animate, stages || areaStage ? 55 : 90);
        const tick = async () => {
            if (!alive) return;
            try {
                const p = await assetGenClient.progress();
                if (!alive) return;
                // Until the new job reports in, the bridge still holds the last step and frame of the previous render.
                if (!started) started = !p.max || p.value < p.max;
                if (started && p.max) {
                    bar.style.width = Math.round(100 * p.value / p.max) + "%";
                    if (stages && this._stationLive && this._stationLive.frame) this._stationLive.noise = Math.max(0, 0.6 * (1 - p.value / p.max));
                    if (areaStage && this._areaLive && this._areaLive.frame) this._areaLive.noise = Math.max(0, 0.6 * (1 - p.value / p.max));
                    if (!img.hidden) noise.style.opacity = String(Math.max(0, 0.75 * (1 - p.value / p.max)));
                    txt.textContent = "denoise step " + p.value + " / " + p.max;
                }
                if (started && p.hasPreview && p.seq !== lastSeq) {
                    lastSeq = p.seq;
                    const u = await assetGenClient.progressPreviewUrl();
                    if (u && alive) {
                        img.onload = () => {
                            if (alive && areaStage && this._areaLive) {
                                const al = this._areaLive;
                                al.last = al.frame; al.frame = this.areaFrame(img, al.entry.area === "wing"); al.since = Date.now();
                                return;
                            }
                            const live = alive && stages && this._stationLive;
                            if (!live) return;
                            live.last = live.frame; live.frame = this.cutOutStationFrame(img, live); live.since = Date.now();
                        };
                        img.src = u; img.hidden = false; if (url) URL.revokeObjectURL(url); url = u;
                    }
                }
            } catch (e) { /* bridge busy: try again */ }
            if (alive) timer = setTimeout(tick, 250);
        };
        tick();
        return () => {
            alive = false; clearTimeout(timer); clearInterval(noiseTimer); if (url) URL.revokeObjectURL(url);
            if (stages) {
                box.remove(); if (this._denoiseEl === box) this._denoiseEl = null;
                this._stationLive = null;
                this.paintStationLive();
            }
            if (areaStage) {
                box.remove();
                this._areaLive = null;
                this.paintAreaLive();
            }
        };
    },

    async onGenerate() {
        const entry = this.currentEntry();
        if (!entry || this.busy) return;
        if (entry.type === "portrait" && !this.requirePortraitReference()) return;
        this.busy = true;
        let stopPreview = null;
        this.setStatus("Generating via Flux2…");
        try {
            const prompt = this.overlay.querySelector("#agPrompt").value;
            const opts = this.buildGenerateOptions(entry, prompt);
            stopPreview = this.startDenoisePreview();
            const result = await assetGenClient.generate(entry, opts);
            stopPreview(); stopPreview = null;
            this.stagingId = result.stagingId;
            this.stateStage = null;   // staged states belonged to the previous face
            this.keepStationStages(entry, result);
            if (entry.type === "portrait") {
                this.previewDataUrl = result.previewDataUrl;
            } else {
                this.previewDataUrl = this.renderSettings.colorMode !== false ? result.previewDataUrl : (await this.dataUrlToGrayDataUrl(result.previewDataUrl) || result.previewDataUrl);
            }
            if (entry.kitId) {
                const sel = this.areaSelection();
                sel.results = sel.results || {};
                this._areaStagedPath = this.areaPath(entry, this.areaStyleIndex(entry));
                sel.results[this._areaStagedPath] = this.previewDataUrl;   // the next render morphs from this one
                this.saveAreaSelection();
            }
            const torsoBad = entry.type === "portrait" && result.torsoWidth != null && (result.torsoWidth < 0.62 || result.bottomFilled === false);
            this.setStatus("Ready · seed " + result.seed + " · Accept to apply"
                + (torsoBad ? " · ⚠ upper body missing / too narrow (" + Math.round(result.torsoWidth * 100) + "% width at the bottom) — generate again" : ""));
            this.renderDetail();
            this.renderList();
        } catch (e) {
            if (stopPreview) { stopPreview(); stopPreview = null; this.renderDetail(); }
            this.setStatus(String(e && e.message || e));
        } finally {
            if (stopPreview) stopPreview();
            this.busy = false;
        }
    },

    async onGenerateChecked() {
        let list = this.checkedEntries();
        if (!list.length) {
            const cur = this.currentEntry();
            if (cur) list = [cur];
        }
        if (!list.length || this.busy) {
            this.setStatus("Check one or more assets first.");
            return;
        }
        if (list.some((e) => e.type === "portrait") && !this.requirePortraitReference()) return;
        // One station render covers all stages of a faction.
        list = list.filter((e, i) => e.type !== "station" || list.findIndex((o) => o.type === "station" && o.faction === e.faction) === i);
        this.busy = true;
        this.beginCancelable();
        const auto = !!this.renderSettings.autoAcceptBatch;
        let ok = 0;
        let fail = 0;
        try {
            for (let i = 0; i < list.length; i++) {
                if (this.cancelRequested) break;
                const entry = list[i];
                this.selectedId = entry.id;
                // Avoid full list+thumb rebuild per batch item — only refresh selection chrome.
                if (this.overlay) {
                    const listEl = this.overlay.querySelector("#agList");
                    if (listEl) {
                        listEl.querySelectorAll(".ag-list-item.ag-on, tr.ag-on").forEach((el) => el.classList.remove("ag-on"));
                        const on = listEl.querySelector('.ag-list-item[data-id="' + entry.id + '"], tr[data-id="' + entry.id + '"]');
                        if (on) on.classList.add("ag-on");
                    }
                }
                this.renderDetail();
                this.setStatus("Generating " + (i + 1) + "/" + list.length + " · " + entry.label);
                try {
                    const opts = this.buildGenerateOptions(entry, this.composePrompt ? this.composePrompt(entry) : entry.promptSuffix);
                    // Unique seed per portrait slot when batch seed empty
                    if ((opts.seed == null || opts.seed === "") && entry.type === "portrait") {
                        opts.seed = (Date.now() + i * 9973) % 2147483647;
                    }
                    if (this._abort) opts.signal = this._abort.signal;
                    const result = await assetGenClient.generate(entry, opts);
                    this.stagingId = result.stagingId;
                    this.keepStationStages(entry, result);
                    if (entry.type === "portrait") {
                        this.previewDataUrl = result.previewDataUrl;
                    } else {
                        this.previewDataUrl = this.renderSettings.colorMode !== false ? result.previewDataUrl : (await this.dataUrlToGrayDataUrl(result.previewDataUrl) || result.previewDataUrl);
                    }
                    this.renderDetail();
                    if (auto) {
                        await this.acceptStaged(entry, result.stagingId);
                        this.clearStaging();
                        // BATCH renders (and saves) the four states of every portrait too — same face, from the saved base.
                        const withStates = entry.type === "portrait" && this.renderStatesForBatch
                            && !!(this.overlay.querySelector("#agStatesInBatch") || { checked: true }).checked;
                        if (withStates) await this.renderStatesForBatch(entry, opts.prompt, i + 1, list.length);
                    }
                    ok += 1;
                } catch (err) {
                    if (this.cancelRequested) break;
                    fail += 1;
                    this.setStatus("Failed · " + entry.label + " · " + String(err && err.message || err));
                }
            }
            this.renderList();
            this.renderDetail();
            this.setStatus(
                (this.cancelRequested ? "Batch STOPPED · " : "Batch done · ") + "ok " + ok + (fail ? (" · fail " + fail) : "")
                + (auto ? " · auto-accepted" : " · last result staged — Accept")
            );
        } finally {
            this.endCancelable();
            this.busy = false;
        }
    },

    async onAccept() {
        const entry = this.currentEntry();
        if (!entry || !this.stagingId || this.busy) {
            this.setStatus("Generate first, then Accept.");
            return;
        }
        this.busy = true;
        this.setStatus("Writing PNG…");
        try {
            const result = await this.acceptStaged(entry, this.stagingId);
            const nSt = this.acceptStagedStates ? await this.acceptStagedStates(entry) : 0;
            this.clearStaging();
            this.setStatus("Accepted → " + result.path + (nSt ? " + " + nSt + " states" : ""));
            this.renderDetail();
            this.renderList();
        } catch (e) {
            this.setStatus(String(e && e.message || e));
        } finally {
            this.busy = false;
        }
    },

    /** Save the staged portrait as an ADDITIONAL one (next free number after the existing files) instead of replacing. */
    async onAcceptNew() {
        const entry = this.currentEntry();
        if (!entry || entry.type !== "portrait" || !this.stagingId || this.busy) {
            this.setStatus("Generate a portrait first, then ADD AS NEW.");
            return;
        }
        const faction = entry.faction;
        let next = 17;
        if (typeof factionPacks !== "undefined" && factionPacks.files) {
            factionPacks.files(faction).forEach((n) => {
                const m = /^portraits\/(\d{2})\.png$/.exec(n);
                if (m) next = Math.max(next, parseInt(m[1], 10) + 1);
            });
        }
        if (next > 99) { this.setStatus("Portrait limit reached (99)."); return; }
        const nn = String(next).padStart(2, "0");
        const id = "portrait-" + faction + "-" + nn;
        const copy = Object.assign({}, entry, {
            id: id, fileId: nn, spriteKey: id, variant: next - 1,
            targetPath: "assets/factions/" + faction + "/portraits/" + nn + ".png",
            label: String(faction).toUpperCase() + " · " + nn + " ★"
        });
        this.busy = true;
        this.setStatus("Writing additional portrait " + nn + "…");
        try {
            const result = await this.acceptResult(copy, this.stagingId);
            if (this.acceptStagedStates) await this.acceptStagedStates(copy);
            this.clearStaging();
            this.selectedId = id;
            this.setStatus("Added → " + result.path);
            this.renderList();
            this.renderDetail();
        } catch (e) {
            this.setStatus(String(e && e.message || e));
        } finally {
            this.busy = false;
        }
    },
});
