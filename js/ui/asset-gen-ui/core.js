"use strict";

/**
 * In-game Asset Generator UI — open with # or Settings → ASSETS.
 * Multi-select + batch render, thumbnails with hover zoom, render settings tab.
 */
class AssetGenUI {
    constructor() {
        this.visible = false;
        this.overlay = null;
        // Reopen the section used last, also after a reload with the library closed.
        let last = null;
        try { last = JSON.parse(localStorage.getItem("vf_asset_gen_last_v1") || "null"); } catch (e) { last = null; }
        this.typeId = (last && last.typeId) || "item";
        this.selectedId = (last && last.selectedId) || null;
        this.checkedIds = new Set();
        this.stagingId = null;
        this.previewDataUrl = null;
        this.portraitReferenceDataUrl = null;
        this.portraitBgv = this.loadPortraitBgv();
        this.portraitBga = this.loadPortraitBga();
        this.busy = false;
        this.statusText = "";
        this.mainTab = "library"; // library | settings
        this.returnToSettings = true;
        this.factionCategory = this.loadFactionCategory();
        this.factionFilterText = "";
        this.listView = this.loadListView();
        this.gridZoom = this.loadGridZoom();
        this.collapsedSections = this.loadCollapsedSections();
        this._pointerX = 0;
        this._pointerY = 0;
        this._hoverZoomEl = null;
        this._keyHandler = (e) => this.handleKeyDown(e);
        this._pointerHandler = (e) => {
            this._pointerX = e.clientX;
            this._pointerY = e.clientY;
        };
        this.renderSettings = this.loadRenderSettings();
        this.applyClientConfig();
        // Persist migrated Quicky defaults (6767) so form never reloads 8188
        try {
            if (Number(this.renderSettings.comfyPort) === 6767) {
                localStorage.setItem("vf_asset_gen_settings_v1", JSON.stringify(this.renderSettings));
            }
        } catch (e) { /* ignore */ }
        this._comfyStatus = null;
        this._pointerBound = false;
    }

    /** Bind hover-zoom pointer tracking only while the overlay is open. */
    _bindPointerTracking() {
        if (this._pointerBound) return;
        document.addEventListener("mousemove", this._pointerHandler, true);
        this._pointerBound = true;
    }

    _unbindPointerTracking() {
        if (!this._pointerBound) return;
        document.removeEventListener("mousemove", this._pointerHandler, true);
        this._pointerBound = false;
    }

    persistMenuState() {
        if (!this.visible) return;
        try { localStorage.setItem("vf_asset_gen_last_v1", JSON.stringify({ typeId: this.typeId, selectedId: this.selectedId })); } catch (e) { /* ignore */ }
        if (typeof menuStateManager === "undefined") return;
        menuStateManager.setScreen("asset-gen", {
            typeId: this.typeId || "item",
            mainTab: this.mainTab || "library",
            selectedId: this.selectedId || null,
            returnToSettings: !!this.returnToSettings,
            factionCategory: this.factionCategory || "all"
        });
    }

    loadFactionCategory() {
        try {
            const v = localStorage.getItem("vf_asset_gen_faction_category");
            if (v) return v;
        } catch (e) { /* ignore */ }
        return "all";
    }

    saveFactionCategory() {
        try {
            localStorage.setItem("vf_asset_gen_faction_category", this.factionCategory || "all");
        } catch (e) { /* ignore */ }
    }

    normalizeTypeId(typeId) {
        if (typeId === "weapon" || typeId === "ability" || typeId === "mount") return "item";   // all parts are listed under ITEMS
        if (typeId === "factionShip") return "faction";
        if (typeId === "enemy") return "ship";   // player and enemy hulls are one list (same standard hulls)
        return typeId;
    }

    /** ITEMS id ("weapon-laser", "energy-…") for a weapon / ability id coming from elsewhere. */
    itemIdOf(typeId, id) {
        if (!id || (typeId !== "weapon" && typeId !== "ability")) return id;
        const slm = (typeof shipLoadoutManager !== "undefined") ? shipLoadoutManager : null;
        let kind = typeId;
        if (kind === "ability" && slm) {
            if (slm.isEnergyId && slm.isEnergyId(id)) kind = "energy";
            else if (slm.isDefenseId && slm.isDefenseId(id)) kind = "defense";
        }
        return kind + "-" + id;
    }

    defaultRenderSettings() {
        let colors = 15;
        let bgColor = "#FF00FF";
        try {
            const c = parseInt(localStorage.getItem("vf_pixel_colors"), 10);
            if (c >= 2 && c <= 15) colors = c;
            const bg = localStorage.getItem("vf_pixel_bg");
            /* key colour is internal now (not configurable): always #FF00FF */
        } catch (e) { /* ignore */ }
        return {
            outSize: 64,
            genSize: 512,
            steps: 4,
            direction: 12,
            seed: "",
            colors: colors,
            bgColor: bgColor,
            autoAcceptBatch: true,
            useEntrySize: false,
            prependStyle: true,
            bridgeUrl: "http://127.0.0.1:8787",
            comfyHost: "127.0.0.1",
            comfyPort: 6767,
            comfyRoot: "/mnt/quicky2/stability-matrix/Data/Packages/ComfyUI",
            autoStartComfy: true
        };
    }

    loadRenderSettings() {
        const base = this.defaultRenderSettings();
        try {
            const raw = localStorage.getItem("vf_asset_gen_settings_v1");
            if (!raw) return base;
            const parsed = JSON.parse(raw);
            const merged = Object.assign({}, base, parsed || {});
            // One-time: "Entry size" used to be ON by default and silently overrode the SIZE slider.
            if (!localStorage.getItem("vf_ag_size_mig_v2")) { merged.useEntrySize = false; localStorage.setItem("vf_ag_size_mig_v2", "1"); }
            // Quicky machine: always prefer Stability Matrix port 6767 over stale 8188
            const root = String(merged.comfyRoot || "");
            if (root.indexOf("/mnt/quicky2/") === 0) {
                if (!merged.comfyPort || Number(merged.comfyPort) === 8188) {
                    merged.comfyPort = 6767;
                }
                if (!merged.comfyRoot || merged.comfyRoot === "/mnt/quicky2/stability-matrix") {
                    merged.comfyRoot = base.comfyRoot;
                }
            }
            return merged;
        } catch (e) {
            return base;
        }
    }

    saveRenderSettings() {
        try {
            localStorage.setItem("vf_asset_gen_settings_v1", JSON.stringify(this.renderSettings));
            if (this.renderSettings.colors != null) {
                localStorage.setItem("vf_pixel_colors", String(this.renderSettings.colors));
            }
            if (this.renderSettings.bgColor) {
                localStorage.setItem("vf_pixel_bg", String(this.renderSettings.bgColor).toUpperCase());
            }
        } catch (e) {
            /* ignore */
        }
        if (typeof assetGenClient !== "undefined" && assetGenClient.setBaseUrl) {
            assetGenClient.setBaseUrl(this.renderSettings.bridgeUrl || "http://127.0.0.1:8787");
        }
        this.updateHintPorts();
    }

    updateHintPorts() {
        if (!this.overlay) return;
        const hint = this.overlay.querySelector(".ag-hint");
        if (!hint) return;
        const bridge = this.renderSettings.bridgeUrl || "http://127.0.0.1:8787";
        let bridgePort = "8787";
        try {
            bridgePort = String(new URL(bridge).port || "8787");
        } catch (e) { /* keep */ }
        const comfyPort = this.renderSettings.comfyPort || 6767;
        const face = this.isPortraitLibrary && this.isPortraitLibrary();
        const keys = face ? [["LOAD EXAMPLE", "then GENERATE"], ["ESC", "close"]]
            : [["#", "toggle"], ["MULTI-SELECT", "+ GENERATE"], ["ESC", "close"]];
        const pair = (key, text, tag) => {
            const item = document.createElement("span");
            const k = document.createElement(tag);
            k.textContent = key;
            item.append(k, " " + text);
            if (tag === "b") item.className = "ag-ico ag-ico-" + key.toLowerCase();
            return item;
        };
        hint.replaceChildren(...keys.map((k) => pair(k[0], k[1], "kbd")));
        const ports = this.overlay.querySelector(".ag-head-ports");
        if (ports) ports.replaceChildren(pair("BRIDGE", ":" + bridgePort, "b"), pair("COMFYUI", ":" + comfyPort, "b"));
        this.updateBreadcrumb();
    }

    /** Header: ASSETS › group › category › entry, and below it what the opened entry is. */
    updateBreadcrumb() {
        const crumb = this.overlay && this.overlay.querySelector(".ag-crumb");
        const info = this.overlay && this.overlay.querySelector(".ag-head-info");
        if (!crumb || !info || typeof assetGenRegistry === "undefined") return;
        const settings = this.mainTab === "settings";
        const type = this.normalizeTypeId(this.typeId);
        const group = AG_TYPE_GROUPS.find((g) => g.types.indexOf(type) >= 0);
        const typeDef = assetGenRegistry.getTypes().find((t) => t.id === type);
        const entry = (!settings && this.currentEntry && this.currentEntry()) || null;
        const path = settings ? ["ASSETS", "SETTINGS"]
            : ["ASSETS", group && group.label, typeDef && typeDef.label, entry && String(entry.label || entry.id).toUpperCase()].filter(Boolean);
        crumb.style.setProperty("--tc", (!settings && group && group.color) || "#8aa0c0");
        crumb.replaceChildren(...path.map((text, i) => {
            const part = document.createElement("span");
            part.textContent = text;
            // Icons: ASSETS itself, the category, and the opened entry's category in the group colour.
            const icon = i === 0 ? "ag-ico-assets" : (settings ? "ag-ico-settings" : "");
            if (icon) part.className = "ag-ico " + icon;
            else if (i === 2 && typeof iconRenderer !== "undefined" && iconRenderer.vectorIconUrl) {
                const vec = iconRenderer.vectorIconUrl("agt_" + (type === "shipSegment" ? "segment" : type), 24, (group && group.color) || "#8aa0c0");
                if (vec) {
                    const img = document.createElement("img");
                    img.alt = "";
                    img.src = vec.url;
                    part.prepend(img);
                }
            } else if (i === 1) part.className = "ag-crumb-group";
            return part;
        }));
        const facts = [];
        if (settings) facts.push(["", "Bridge, ComfyUI and render settings"]);
        else if (!entry) facts.push(["", "Nothing selected"]);
        else {
            if (entry.targetPath) facts.push(["FILE", entry.targetPath, "file"]);
            if (entry.size) facts.push(["SIZE", entry.size + "×" + entry.size + " px"]);
            if (entry.faction) facts.push(["FACTION", String(entry.faction).toUpperCase()]);
            const status = (typeof AG_USAGE_STATUS !== "undefined") && AG_USAGE_STATUS[entry.type];
            if (status) facts.push(["", status.ok ? "USED BY THE GAME" : "NOT USED BY THE GAME", status.ok ? "ok" : "off"]);
        }
        info.replaceChildren(...facts.map(([name, value, kind]) => {
            const chip = document.createElement("span");
            chip.className = "ag-fact ag-ico" + (kind ? " is-" + kind : "") + " ag-ico-" + (kind || (name || "info").toLowerCase());
            if (name) {
                const label = document.createElement("i");
                label.textContent = name;
                chip.appendChild(label);
            }
            chip.append(value);
            chip.title = (name ? name + " " : "") + value;
            return chip;
        }));
    }

    applyClientConfig() {
        if (typeof assetGenClient !== "undefined" && assetGenClient.setBaseUrl) {
            assetGenClient.setBaseUrl(this.renderSettings.bridgeUrl || "http://127.0.0.1:8787");
        }
    }

    isTypingTarget(el) {
        if (!el) return false;
        const tag = (el.tagName || "").toLowerCase();
        if (tag === "input" || tag === "textarea" || tag === "select") return true;
        if (el.isContentEditable) return true;
        return false;
    }

    resolveHoveredEntry() {
        if (typeof assetGenRegistry === "undefined" || !assetGenRegistry.findFromElement) return null;
        let el = null;
        try {
            el = document.elementFromPoint(this._pointerX, this._pointerY);
        } catch (err) {
            el = null;
        }
        if (!el) return null;
        if (this.overlay && this.overlay.contains(el)) return null;
        return assetGenRegistry.findFromElement(el);
    }

    toggle(focusEntry) {
        if (this.visible) this.hide();
        else this.show(focusEntry || null);
    }

    show(focusEntry) {
        const opts = focusEntry || null;
        // Portrait prompts are built from the voxel presets (VXP, station chunk): load it, then refresh the prompt.
        if (typeof VXP === "undefined" && typeof window.ensureVfStation === "function") {
            window.ensureVfStation(() => { if (this.visible && this.renderDetail) { this.renderList && this.renderList(); this.renderDetail(); } });
        }
        const skipPersist = !!(opts && opts.skipPersist);
        // A viewer or the station that opened us gets control back on close.
        if (!this.visible) this._onClose = null;
        if (opts && typeof opts.onClose === "function") this._onClose = opts.onClose;
        if (opts && Object.prototype.hasOwnProperty.call(opts, "returnToSettings")) {
            this.returnToSettings = !!opts.returnToSettings;
        } else if (!skipPersist) {
            this.returnToSettings = !!(typeof startScreenManager !== "undefined" && startScreenManager.showSettings);
        }
        if (opts && opts.typeId && !opts.type) {
            this.typeId = this.normalizeTypeId(opts.typeId);
            this.selectedId = this.itemIdOf(opts.typeId, opts.selectedId) || null;
            this.clearStaging();
            this.mainTab = opts.mainTab || "library";
            if (opts.factionCategory) this.factionCategory = opts.factionCategory;
        } else if (opts && opts.type && opts.id) {
            this.typeId = this.normalizeTypeId(opts.type);
            this.selectedId = this.itemIdOf(opts.type, opts.id);
            this.checkedIds.add(this.selectedId);
            this.clearStaging();
            this.mainTab = "library";
            if (opts.type === "factionShip" || (opts.id && String(opts.id).indexOf("enemy-") === 0)) {
                this.typeId = "faction";
                const parsed = this.parseFactionShipKey(opts.id);
                if (parsed && parsed.faction) this.factionCategory = parsed.faction;
            }
        } else if (opts && opts.mainTab) {
            this.mainTab = opts.mainTab;
            if (opts.selectedId) this.selectedId = opts.selectedId;
            if (opts.factionCategory) this.factionCategory = opts.factionCategory;
        }
        if (this.visible) {
            this.renderMainTabs();
            this.renderTypes();
            this.renderList();
            this.renderDetail();
            this.renderSettingsPanel();
            this.syncPanelVisibility();
            if (this.syncPortraitChrome) this.syncPortraitChrome();
            else if (this.syncEditorTitle) this.syncEditorTitle();
            if (!skipPersist) this.persistMenuState();
            return;
        }
        this.visible = true;
        this.build();
        this.renderTypes();
        if (this.applyCollapsedSections) this.applyCollapsedSections();
        if (typeof this._bindPointerTracking === "function") this._bindPointerTracking();
        document.addEventListener("keydown", this._keyHandler, true);
        this.renderList();
        this.renderDetail();
        this.renderSettingsPanel();
        this.syncPanelVisibility();
        if (this.syncPortraitChrome) this.syncPortraitChrome();
        else if (this.syncEditorTitle) this.syncEditorTitle();
        if (!opts || !(opts.type && opts.id)) this.refreshHealth();
        if (!skipPersist) this.persistMenuState();
        if (typeof VFBgMouseParallax !== "undefined" && VFBgMouseParallax.refresh) {
            VFBgMouseParallax.refresh();
        }
    }

    focusEntry(entry) {
        if (!entry) return;
        this.show(entry);
        this.setStatus("Focused · " + (entry.label || entry.id) + " · press GENERATE");
    }
}
