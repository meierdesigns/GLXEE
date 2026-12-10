"use strict";

// Type menu clusters (order = menu order).
const AG_TYPE_GROUPS = [
    { id: "people", label: "PEOPLE", color: "#5cb8ff", types: ["portrait", "backdrop", "faction"] },
    { id: "parts", label: "PARTS", color: "#e0a050", types: ["item", "shot"] },
    { id: "ships", label: "SHIPS", color: "#6fe08a", types: ["ship", "shipSegment"] },
    { id: "world", label: "WORLD", color: "#b784ff", types: ["galaxy", "planet", "environment", "obstacle", "station"] },
    { id: "ui", label: "UI", color: "#ffd86a", types: ["icon", "bezel"] }
];

// Registry types without a menu entry of their own: their parts are listed under ITEMS.
const AG_MERGED_TYPES = new Set(["weapon", "ability"]);

// Asset-type buttons: [icon key, colour] per type.
const AG_TYPE_STYLE = {
    portrait: ["menuPeoples", "#5cb8ff"], backdrop: ["agBg", "#4fd1b8"], mount: ["hsComponents", "#f2c14e"],
    item: ["hsCargo", "#e0a050"], icon: ["hsStar", "#ffd86a"], ability: ["menuAbilities", "#c07cff"], ship: ["hsShip", "#6fe08a"],
    shipSegment: ["hsBlueprint", "#4fbf9a"], enemy: ["menuEnemies", "#ff6a5c"], faction: ["factionTerran", "#ff9a4f"],
    weapon: ["menuWeapons", "#ff7a7a"], planet: ["menuPlanets", "#7aa6f0"], obstacle: ["resOre", "#b9a58a"], environment: ["hsExplore", "#4fd1b8"],
    shot: ["menuWeapons", "#ffb23c"], galaxy: ["menuPlanets", "#c08cff"], bezel: ["agTab", "#9fb4d0"], station: ["hsBlueprint", "#8fe0ff"]
};

// AssetGenUI methods, split from asset-gen-ui.js.
extendClass(AssetGenUI, {
    /** A card's button bar lives in its header area: right under the title row (not inside it, that is a button). */
    dockHeadBar(card, bar) {
        const head = card && card.querySelector(":scope > .ag-card-header");
        if (!head) return;
        card.querySelectorAll(":scope > .ag-head-bar").forEach((old) => { if (old !== bar) old.remove(); });
        bar.classList.add("ag-head-bar");
        bar.removeAttribute("style");
        head.after(bar);
    },

    hide() {
        if (!this.visible) return;
        this.visible = false;
        this.hideHoverZoom();
        if (this.closeStripFlyout) this.closeStripFlyout();
        if (typeof this._unbindPointerTracking === "function") this._unbindPointerTracking();
        if (typeof this._teardownThumbObserver === "function") this._teardownThumbObserver();
        document.removeEventListener("keydown", this._keyHandler, true);
        if (window.bezelEditorUI) window.bezelEditorUI.unmount();
        if (this.overlay && this.overlay.parentNode) {
            this.overlay.parentNode.removeChild(this.overlay);
        }
        this.overlay = null;
        if (this._onClose) {
            const back = this._onClose;
            this._onClose = null;
            back();
            return;
        }
        if (this.returnToSettings && typeof startScreenManager !== "undefined") {
            this.returnToSettings = false;
            startScreenManager.showSettings = true;
            startScreenManager.showCredits = false;
            if (startScreenManager.hasActiveProfile && startScreenManager.hasActiveProfile()
                && typeof homeStationUI !== "undefined") {
                if (!homeStationUI.isVisible) {
                    homeStationUI.show({ skipPersist: true });
                }
                startScreenManager.show({
                    asOverlay: true,
                    showSettings: true
                });
            } else {
                startScreenManager.show({ forceMenu: true });
            }
            return;
        }
        if (typeof startScreenManager !== "undefined") {
            startScreenManager.showSettings = false;
            startScreenManager.showCredits = false;
            startScreenManager.returnToHub();
            return;
        }
        if (typeof menuStateManager !== "undefined") {
            menuStateManager.setScreen("start");
        }
    },

    /** The files ACCEPT writes for this entry: a hull area per style, a station per build-out stage. */
    restorePaths(entry) {
        if (entry.kitId) {
            const checked = [...this.checkedStyles(entry)];
            return (checked.length ? checked : [this.areaStyleIndex(entry)]).map((i) => this.areaPath(entry, i));
        }
        if (entry.type === "station") {
            return FACTION_STATION_TIERS.map((tier) => "assets/stations/sprites/" + factionStationKey(entry.faction, tier) + ".png");
        }
        return [entry.targetPath];
    },

    async onRestoreOriginal() {
        const entry = this.currentEntry();
        if (!entry || !entry.targetPath || this.busy) { this.setStatus("Select an entry first."); return; }
        this.busy = true;
        this.setStatus("Restoring original…");
        let restored = 0;
        const errors = [];
        try {
            for (const path of this.restorePaths(entry)) {
                try {
                    const result = await assetGenClient.restoreOriginal(path);
                    restored += 1;
                    if (typeof voxelPortrait !== "undefined" && voxelPortrait.invalidatePainted) voxelPortrait.invalidatePainted(result.url);
                } catch (e) {
                    const msg = String((e && e.message) || e);
                    if (msg.indexOf("never replaced") < 0) { errors.push(msg); continue; }   // nothing stored = already the original
                }
                if (entry.kitId) {
                    const sel = this.areaSelection();
                    if (sel.saved) delete sel.saved[path];
                    if (sel.results) delete sel.results[path];
                    delete this.areaPending()[path];
                    this.saveAreaSelection();
                    this._areaBust = Date.now();
                    this.syncAreaArt();
                }
            }
            this.clearStaging();
            this._areaBust = Date.now();
            // The game still holds the generated picture: load the original, or drop the sprite if there is no file.
            if (typeof spriteLoader !== "undefined" && spriteLoader.reloadSprite && restored && !entry.kitId) {
                for (const path of this.restorePaths(entry)) {
                    const key = entry.type === "station" ? path.split("/").pop().replace(".png", "") : (entry.spriteKey || entry.id);
                    await spriteLoader.reloadSprite(key, path + "?v=" + this._areaBust).catch(() => null);
                }
            }
            if (entry.type === "portrait" && typeof factionPacks !== "undefined" && factionPacks.reload) await factionPacks.reload();
            if (typeof iconRenderer !== "undefined" && iconRenderer.clearCache) iconRenderer.clearCache();
            this.renderList();
            this.renderDetail();
            this.setStatus(errors.length ? "Restore failed · " + errors[0]
                : restored ? "Original restored · " + restored + " file(s)" : "Already the original — nothing had been replaced");
        } finally {
            this.busy = false;
        }
    },

    handleKeyDown(e) {
        if (!this.visible) return;
        if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            if (this._hoverZoomEl) {
                this.hideHoverZoom();
                return;
            }
            this.hide();
        }
    },

    build() {
        if (window.bezelEditorUI) window.bezelEditorUI.unmount();
        if (this.overlay) {
            this.overlay.parentNode && this.overlay.parentNode.removeChild(this.overlay);
        }
        const root = document.createElement("div");
        root.className = "ag-overlay vf-glass";
        root.innerHTML = `
<div class="ag-panel">
  <h2 class="ag-title">ASSET GENERATOR · FLUX2</h2>
  <div class="ag-topbar">
    <div class="ag-row ag-tabs" id="agMainTabs">
      <button type="button" data-tab="library">LIBRARY</button>
      <button type="button" data-tab="settings">SETTINGS</button>
    </div>
    <div class="ag-head">
      <div class="ag-head-row"><nav class="ag-crumb" aria-label="Breadcrumb"></nav><div class="ag-head-ports"></div></div>
      <div class="ag-head-row"><div class="ag-head-info"></div><p class="ag-hint"></p></div>
    </div>
  </div>
  <div class="ag-body">
    <div class="ag-library" id="agLibraryPane">
      <div class="ag-col">
        <aside class="ag-side" id="agSide">
          <div class="ag-side-types ag-card" id="agSectionTypes" data-section="types">
            <button type="button" class="ag-card-header" data-collapse="types" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">TYPE</span>
            </button>
            <div class="ag-card-body">
              <select id="agTypeSelect" class="ag-type-select" aria-label="Asset type" hidden></select>
              <div class="ag-type-list" id="agTypeList" role="listbox" aria-label="Asset type"></div>
            </div>
          </div>
          <div class="ag-list-card ag-card" id="agSectionFaces" data-section="faces">
            <button type="button" class="ag-card-header" data-collapse="faces" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">LIST</span>
            </button>
            <div class="ag-card-body ag-list-body">
            <div class="ag-list-tools">
            <div class="ag-faction-tabs" id="agPortraitFactionTabs"></div>
          <div class="ag-toolbar">
            <div class="ag-view-toggle" id="agViewToggle" role="group" aria-label="List view">
              <button type="button" class="ag-view-btn" data-view="list" title="List view">LIST</button>
              <button type="button" class="ag-view-btn" data-view="grid" title="Grid view">GRID</button>
            </div>
            <label title="Select all / none">
              <input type="checkbox" id="agSelectAll">
              <span>SELECT ALL</span>
            </label>
            <button type="button" id="agClearChecks" title="Clear the selection" aria-label="Clear the selection">CLEAR</button>
            <span class="ag-label" id="agCheckCount">0 selected</span>
            <label class="ag-names-toggle" id="agNamesToggle" title="Show names under the thumbnails" hidden>
              <input type="checkbox" id="agShowNames" checked>
              <span>NAMES</span>
            </label>
            <div class="ag-zoom-control" id="agZoomControl" hidden>
              <label for="agGridZoom" title="Thumbnail size">ZOOM</label>
              <input type="range" id="agGridZoom" min="24" max="160" step="4" value="72" aria-label="Thumbnail size">
            </div>
          </div>
          <div class="ag-type-filter" id="agTypeFilter" role="group" aria-label="Filter by type" hidden></div>
            </div>
          <div class="ag-list" id="agList"></div>
            </div>
          </div>
        </aside>
        <div class="ag-list-wrap">
          <div class="ag-faction-chrome" id="agFactionChrome" hidden>
            <div class="ag-faction-tabs" id="agFactionTabs"></div>
            <input type="search" class="ag-faction-filter" id="agFactionFilter" placeholder="FILTER SHIPS…" autocomplete="off">
          </div>
          <div class="ag-portrait-chrome" id="agPortraitChrome" hidden>
            <div class="ag-portrait-ref ag-card" id="agSectionReference" data-section="reference">
              <button type="button" class="ag-card-header" data-collapse="reference" aria-expanded="true">
                <span class="ag-card-chevron" aria-hidden="true">▾</span>
                <span class="ag-card-title">REFERENCE (style for all faces)</span>
              </button>
              <div class="ag-card-body">
                <div class="ag-portrait-ref-row">
                  <div class="ag-portrait-ref-preview" id="agPortraitRefPreview">(none)</div>
                  <div class="ag-portrait-ref-actions">
                    <input type="file" id="agPortraitRefFile" accept="image/png,image/jpeg,image/webp" hidden>
                    <button type="button" id="agPortraitRefPick" title="Load an example image from disk">LOAD</button>
                    <input type="url" class="ag-portrait-ref-url" id="agPortraitRefUrl" placeholder="image URL…" autocomplete="off">
                    <button type="button" id="agPortraitRefUrlLoad" title="Load the example from the pasted URL">LINK</button>
                    <button type="button" id="agPortraitRefClear">CLEAR</button>
                    
                    <button type="button" id="agPortraitGenerateAll" title="Replace every checked / all portraits">ALL</button>
                  </div>
                </div>
                <div class="ag-field ag-field-range ag-keep">
                  <label title="How much of the portrait that is in the game now is kept. 0 = only the reference image is used for style, 100 = only small changes">KEEP CURRENT<output id="agPortraitKeepOut">0%</output></label>
                  <input type="range" id="agPortraitKeep" min="0" max="100" step="5" value="0">
                </div>
                <p class="ag-portrait-hint">One example image → Flux img2img → replaces every checked / all portraits under assets/factions/*/portraits/</p>
              </div>
            </div>
            <div class="ag-portrait-look ag-card" id="agSectionLook" data-section="look">
              <button type="button" class="ag-card-header" data-collapse="look" aria-expanded="true">
                <span class="ag-card-chevron" aria-hidden="true">▾</span>
                <span class="ag-card-title">LOOK (changes the prompt)</span>
              </button>
              <div class="ag-card-body">
                <div class="ag-look-grid" id="agPortraitTraits"></div>
                <button type="button" id="agPortraitTraitsReset">RESET LOOK</button>
              </div>
            </div>
            <div class="ag-portrait-light ag-card" id="agSectionLight" data-section="light">
              <button type="button" class="ag-card-header" data-collapse="light" aria-expanded="true">
                <span class="ag-card-chevron" aria-hidden="true">▾</span>
                <span class="ag-card-title">LIGHT (normal map)</span>
              </button>
              <div class="ag-card-body">
                <div class="ag-light-row">
                  <button type="button" id="agLightToggle" aria-pressed="false" title="Light the portraits (preview + in game)">LIGHT: OFF</button>
                  <button type="button" id="agNormalOne" title="Render the normal map of the selected portrait (needs an accepted portrait file)">NORMAL MAP</button>
                  <button type="button" id="agNormalFaction" title="Render normal maps for every portrait file of this faction">ALL OF FACTION</button>
                </div>
                <div class="ag-look-grid" id="agLightGrid">
                  <div class="ag-field ag-field-range"><label>ANGLE<output id="agLightAngleOut"></output></label><input type="range" id="agLightAngle" min="0" max="360" step="5"></div>
                  <div class="ag-field ag-field-range"><label>HEIGHT<output id="agLightHeightOut"></output></label><input type="range" id="agLightHeight" min="5" max="85" step="5"></div>
                  <div class="ag-field ag-field-range"><label>INTENSITY<output id="agLightIntensityOut"></output></label><input type="range" id="agLightIntensity" min="0" max="400" step="5"></div>
                  <div class="ag-field ag-field-range"><label>AMBIENT<output id="agLightAmbientOut"></output></label><input type="range" id="agLightAmbient" min="0" max="100" step="5"></div>
                  <div class="ag-field ag-field-range"><label title="Hard light bands, 0 = smooth">BANDS<output id="agLightStepsOut"></output></label><input type="range" id="agLightSteps" min="0" max="8" step="1"></div>
                  <div class="ag-field"><label>COLOUR</label><input type="color" id="agLightColor" value="#ffffff"></div>
                </div>
              </div>
            </div>
            <div class="ag-portrait-bg ag-card" id="agSectionBackdrop" data-section="backdrop">
              <button type="button" class="ag-card-header" data-collapse="backdrop" aria-expanded="true">
                <span class="ag-card-chevron" aria-hidden="true">▾</span>
                <span class="ag-card-title">ANIMATED BACKDROP (preview)</span>
              </button>
              <div class="ag-card-body">
                <div class="ag-portrait-bg-row">
                  <input type="range" id="agPortraitBgv" min="0" max="31" step="1" value="0" aria-label="Animated backdrop">
                  <b class="ag-portrait-bg-val" id="agPortraitBgvVal">01 / 32</b>
                  <button type="button" id="agPortraitBgvRand" title="Random backdrop">RND</button>
                </div>
                <div class="ag-label">ANIMATION</div>
                <div class="ag-portrait-bg-row">
                  <input type="range" id="agPortraitBga" min="0" max="4" step="1" value="2" aria-label="Backdrop animation speed">
                  <b class="ag-portrait-bg-val" id="agPortraitBgaVal">NORMAL</b>
                </div>
                <p class="ag-portrait-hint">Backdrop + motion speed — same controls as Pilot create (BACKDROP / ANIMATION).</p>
              </div>
            </div>
          </div>
        </div>
        <div class="ag-preview-wrap">
          <div class="ag-card ag-card-usage" data-section="usage" id="agUsageCard" hidden>
            <button type="button" class="ag-card-header" data-collapse="usage" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">USAGE</span>
            </button>
            <div class="ag-card-body">
              <div class="ag-usage-bar"><button type="button" data-copy title="Copy the full report as text">COPY</button></div>
              <div class="ag-usage-body">Scanning…</div>
            </div>
          </div>
          <div class="ag-card ag-card-preview" data-section="preview">
            <button type="button" class="ag-card-header" data-collapse="preview" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">PREVIEW</span>
            </button>
              <label class="ag-env-res" id="agEnvRes" title="Resolution of the terrain preview (240 = full)" hidden>RES
                <input type="range" min="48" max="240" step="24" aria-label="Preview resolution"><b></b>
              </label>
            <div class="ag-card-body">
          <div class="ag-preview-pair">
            <div>
              <div class="ag-preview" id="agCurrent"></div>
              <button type="button" class="ag-focus-all" id="agFocusAll" title="Focus all: fit the whole picture into the view" aria-label="Focus all">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5"/><circle cx="12" cy="12" r="2.5"/></svg>
              </button>
            </div>
            <div class="ag-new">
              <div class="ag-preview" id="agGenerated"></div>
              <button type="button" class="ag-rerender" id="agRerender" title="Render again" aria-label="Render again">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 3v5h-5"/></svg>
              </button>
            </div>
          </div>
            </div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-style" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-style" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">STYLE</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="organic"></div></div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-anim" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-anim" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">ANIMATION</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="live"></div></div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-atlas" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-atlas" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">ELEMENT ATLAS</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="atlas"></div></div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-palette" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-palette" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">PALETTE</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="palette"></div></div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-tile" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-tile" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">TILE PAINT</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="tile"></div></div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-frame" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-frame" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">FRAME</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="frame"></div></div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-crop" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-crop" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">CROP · RANGE</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="crop"></div></div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-contract" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-contract" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">CONTRACT</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="contract"></div></div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-flux" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-flux" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">FLUX PARTS</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="flux"></div></div>
          </div>
          <div class="ag-card ag-card-bz" data-section="bz-export" hidden>
            <button type="button" class="ag-card-header" data-collapse="bz-export" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">SAVE / EXPORT</span>
            </button>
            <div class="ag-card-body"><div class="vf-bezel-editor is-embedded" data-bz-card="export"></div></div>
          </div>
          <div class="ag-preview-top">
            <div class="ag-card ag-card-item" data-section="item" id="agItemCard" hidden>
            <button type="button" class="ag-card-header" data-collapse="item" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">ITEM</span>
            </button>
              <div class="ag-card-body"><div class="ag-item-stats" id="agItemStats"></div></div>
            </div>
            <div class="ag-card ag-card-station" data-section="station" id="agStationCard" hidden>
            <button type="button" class="ag-card-header" data-collapse="station" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">STATION</span>
            </button>
              <div class="ag-card-body"><div id="agStationSettings"></div></div>
            </div>
            <div class="ag-card ag-card-areastates" data-section="areastates" id="agAreaStatesCard" hidden>
            <button type="button" class="ag-card-header" data-collapse="areastates" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">STATES</span>
            </button>
              <div class="ag-card-body"><div id="agAreaStates"></div></div>
            </div>
            <div class="ag-card ag-card-paint" data-section="paintcanvas" id="agPaintCanvasCard" hidden>
            <button type="button" class="ag-card-header" data-collapse="paintcanvas" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">CANVAS</span>
            </button>
              <div class="ag-card-body"></div>
            </div>
            <div class="ag-card ag-card-paint" data-section="painttools" id="agPaintToolsCard" hidden>
            <button type="button" class="ag-card-header" data-collapse="painttools" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">TOOLS</span>
            </button>
              <div class="ag-card-body"></div>
            </div>
            <div class="ag-card ag-card-shot" data-section="shotstyle" id="agShotStyleCard" hidden>
            <button type="button" class="ag-card-header" data-collapse="shotstyle" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">STYLE</span>
            </button>
              <div class="ag-card-body"><div class="ag-shot-row"></div></div>
            </div>
            <div class="ag-card ag-card-shot" data-section="shotstates" id="agShotStatesCard" hidden>
            <button type="button" class="ag-card-header" data-collapse="shotstates" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">STATES · LIFECYCLE</span>
            </button>
              <div class="ag-card-body"><div class="ag-shot-row"></div></div>
            </div>
            <div class="ag-prompt-col" style="flex:1;min-width:220px">
            <div class="ag-card ag-card-prompt" data-section="prompt">
              <button type="button" class="ag-card-header" data-collapse="prompt" aria-expanded="true">
                <span class="ag-card-chevron" aria-hidden="true">▾</span>
                <span class="ag-card-title">PROMPT</span>
              </button>
              <div class="ag-card-body">
              <textarea class="ag-prompt" id="agPrompt" aria-label="Prompt"></textarea>
              </div>
            </div>
            <div class="ag-card ag-card-actions" data-section="actions">
              <button type="button" class="ag-card-header" data-collapse="actions" aria-expanded="true">
                <span class="ag-card-chevron" aria-hidden="true">▾</span>
                <span class="ag-card-title">ACTIONS</span>
              </button>
              <div class="ag-card-body">
              <div class="ag-row ag-actions">
                <div class="ag-act-group ag-act-run">
                <button type="button" id="agGenerate" title="Generate the selected item">GENERATE</button>
                <button type="button" id="agGenerateChecked" title="Generate all checked items">BATCH</button>
                <button type="button" id="agStop" title="Stop the running batch / state rendering (the current job is interrupted)" hidden>STOP</button>
                <button type="button" id="agStatesAll" title="Render every state portrait (wounded, dead, joy, anger) of the selected portrait: same figure, only the face changes" hidden>RENDER ALL STATES</button>
                </div>
                <div class="ag-act-group ag-act-save">
                <button type="button" id="agAccept">ACCEPT</button>
                <button type="button" id="agAcceptNew" title="Keep the current portrait and save this result as an additional one (next free number)" hidden>ADD AS NEW</button>
                </div>
                <div class="ag-act-group ag-act-undo">
                <button type="button" id="agDiscard">DISCARD</button>
                <button type="button" id="agRestore" title="Put the original back (undo every accepted generation for this entry)">RESTORE ORIGINAL</button>
                <button type="button" id="agRestoreChecked" title="Undo every accepted generation of all SELECTED (checked) items: originals come back" hidden>RESTORE SELECTED <b class="ag-cnt"></b></button>
                <button type="button" id="agRestoreAll" title="Undo ALL accepted portraits of the shown faction(s) in one go: originals come back, extra portraits and state portraits are removed" hidden>RESTORE ALL</button>
                </div>
                <div class="ag-act-group ag-act-view">
                <button type="button" id="agNewTab" title="Open this editor in its own browser tab">TAB</button>
                <button type="button" id="agClose">CLOSE</button>
                </div>
              </div>
              </div>
            </div>
            </div>
          </div>
          <div class="ag-states ag-card" id="agSectionStates" data-section="states" hidden>
            <button type="button" class="ag-card-header" data-collapse="states" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">STATES (same face)</span>
            </button>
            <div class="ag-card-body">
              <div class="ag-states-row" id="agStatesRow"></div>
              <div class="ag-field ag-field-range ag-states-keep">
                <label title="How much of the base portrait is kept. Higher = same face, smaller expression change. Lower = stronger expression, face may drift">KEEP FACE<output id="agStatesKeepOut">84%</output></label>
                <input type="range" id="agStatesKeep" min="60" max="98" step="1" value="84">
                <p class="ag-states-help" id="agStatesKeepHelp"></p>
              </div>
              <div class="ag-field ag-field-range ag-states-keep">
                <label title="Only this oval over the face is taken from the new picture; helmet, body, outline and backdrop stay pixel-identical to the base. 0 = off (whole picture from the model)">FACE ZONE<output id="agStatesZoneOut">34%</output></label>
                <input type="range" id="agStatesZone" min="0" max="50" step="1" value="34">
                <p class="ag-states-help" id="agStatesZoneHelp"></p>
              </div>
              <div class="ag-label ag-states-msg" id="agStatesMsg"></div>
              <div class="ag-row ag-actions">
                <label class="ag-states-over"><input type="checkbox" id="agStatesOverwrite"> <span>REPLACE EXISTING</span></label>
                <label class="ag-states-over"><input type="checkbox" id="agStatesInBatch" checked> <span>STATES IN BATCH</span></label>
              </div>
              <p class="ag-states-help" id="agStatesBoxHelp"></p>
            </div>
          </div>
          <div class="ag-card" id="agSectionAdjust" data-section="adjust" hidden>
            <button type="button" class="ag-card-header" data-collapse="adjust" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">ADJUSTMENTS</span>
            </button>
            <div class="ag-card-body"></div>
          </div>
          <div class="ag-item-style ag-card" id="agSectionItemStyle" data-section="itemstyle" hidden>
            <button type="button" class="ag-card-header" data-collapse="itemstyle" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">STYLE</span>
            </button>
            <div class="ag-card-body">
              <div class="ag-item-view" title="Fixed: every part is drawn straight from above, like in the game">VIEW <b>TOP-DOWN</b> <i>locked</i></div>
              <div class="ag-look-grid" id="agItemStyleGrid"></div>
              <button type="button" id="agItemStyleReset">RESET STYLE</button>
            </div>
          </div>
          <div class="ag-library-render ag-card" id="agLibraryRender" data-section="render">
            <button type="button" class="ag-card-header" data-collapse="render" aria-expanded="true">
              <span class="ag-card-chevron" aria-hidden="true">▾</span>
              <span class="ag-card-title">RENDER</span>
            </button>
            <div class="ag-card-body">
              <div class="ag-settings-grid" id="agLibraryRenderGrid"></div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="ag-settings" id="agSettingsPane" hidden>
      <p class="ag-settings-note">Render + ComfyUI. Bridge: <code>npm run assets</code> (Comfy + Bridge). Dann hier <b>START COMFYUI</b> / Generate.</p>
      <div class="ag-card" data-section="comfy">
        <button type="button" class="ag-card-header" data-collapse="comfy" aria-expanded="true">
          <span class="ag-card-chevron" aria-hidden="true">▾</span>
          <span class="ag-card-title">COMFYUI</span>
        </button>
        <div class="ag-card-body">
          <div class="ag-row ag-actions" id="agComfyActions" style="margin-bottom:10px">
            <button type="button" id="agComfyStart">START COMFYUI</button>
            <button type="button" id="agComfyStop">STOP COMFYUI</button>
            <button type="button" id="agComfyRefresh">REFRESH STATUS</button>
            <button type="button" id="agComfyOpen">OPEN UI</button>
          </div>
          <div class="ag-status" id="agComfyStatusLine" style="margin:0 0 10px">ComfyUI: …</div>
          <div class="ag-settings-grid" id="agComfyGrid"></div>
        </div>
      </div>
      <div class="ag-card" data-section="render-settings">
        <button type="button" class="ag-card-header" data-collapse="render-settings" aria-expanded="true">
          <span class="ag-card-chevron" aria-hidden="true">▾</span>
          <span class="ag-card-title">RENDER</span>
        </button>
        <div class="ag-card-body">
          <div class="ag-settings-grid" id="agSettingsGrid"></div>
          <div class="ag-row ag-actions" style="margin-top:10px">
            <button type="button" id="agSettingsSave">SAVE SETTINGS</button>
            <button type="button" id="agSettingsReset">RESET DEFAULTS</button>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div class="ag-status ag-footer" id="agStatus" role="status" aria-live="polite">
    <span class="ag-footer-icon" aria-hidden="true">◉</span>
    <span class="ag-footer-message" id="agFooterMessage"></span>
    <span class="ag-status-services" id="agStatusServices" aria-label="Service status">
      <span class="ag-service-state" id="agBridgeIndicator" data-state="unknown" title="Asset bridge status" aria-label="Asset bridge status">◉</span>
      <span class="ag-service-state" id="agComfyIndicator" data-state="unknown" title="ComfyUI status" aria-label="ComfyUI status">◉</span>
      <button type="button" class="ag-status-action" id="agBridgeRestart" title="Stop and start the asset bridge (loads changed bridge code)">RESTART BRIDGE</button>
      <button type="button" class="ag-status-action" id="agComfyQuickStart">START COMFYUI</button>
      <a class="ag-status-action" id="agComfyQuickOpen" href="http://127.0.0.1:6767" target="_blank" rel="noopener">OPEN COMFYUI ↗</a>
    </span>
  </div>
</div>`;
        document.body.appendChild(root);
        this.overlay = root;
        ["#agComfyActions", "#agSettingsSave"].forEach((sel) => {
            const hit = root.querySelector(sel);
            const bar = hit && hit.closest(".ag-actions");
            if (bar) this.dockHeadBar(bar.closest(".ag-card"), bar);
        });
        // Pixel icons on section headers and the main action buttons.
        if (typeof iconRenderer !== "undefined") {
            const ico = (key, tint) => iconRenderer.imgHtml(key, 24, "ag-icon-img", tint || undefined);
            const cardIcons = { paintcanvas: "agStates", painttools: "agLook", adjust: "agLook", shotstyle: "agLook", shotstates: "agStates", reference: "agRef", states: "agLook", look: "agLook", light: "agLight", backdrop: "agBg", faces: "agFaces", types: "navGrid", comfy: "agComfy", render: "agRender", preview: "agBg", station: "agRender", item: "agt_item", prompt: "agRef", itemstyle: "agLook", "render-settings": "agRender", usage: "navChart", areastates: "agStates", "bz-atlas": "agRender", "bz-style": "agLook", "bz-anim": "agStates", "bz-palette": "agBg", "bz-tile": "navGrid", "bz-frame": "agTab", "bz-crop": "agTab", "bz-contract": "agRef", "bz-flux": "agRender", "bz-export": "agStar" };
            const cardColors = { reference: "#4fb3ff", states: "#ff7a6e", look: "#b784ff", light: "#ffe14a", backdrop: "#52e0d0", faces: "#6fe07a", types: "#4fb3ff",
                comfy: "#4fb3ff", render: "#f2c14e", preview: "#4fb3ff", item: "#e0a050", prompt: "#4fb3ff", itemstyle: "#ffb347", adjust: "#ffb347", station: "#4fb3ff", "render-settings": "#f2c14e", usage: "#ffd86a", areastates: "#ff7a6e", "bz-atlas": "#f2c14e", "bz-style": "#ffb347", "bz-anim": "#ff7a6e", "bz-palette": "#52e0d0", "bz-tile": "#6fe07a", "bz-frame": "#9fb4d0", "bz-crop": "#6aff9a", "bz-contract": "#b784ff", "bz-flux": "#f2c14e", "bz-export": "#4fb3ff" };
            const groupColors = { "ag-act-run": "#4fb3ff", "ag-act-save": "#5fd070", "ag-act-undo": "#ff7a5a", "ag-act-view": "#8a94a8" };
            root.querySelectorAll(".ag-card-header").forEach((h) => {
                const key = cardIcons[h.dataset.collapse];
                if (!key || h.querySelector(".ag-icon")) return;
                const col = cardColors[h.dataset.collapse];   // fixed: at boot the stylesheet may not be applied yet (icons came out cream)
                h.insertAdjacentHTML("afterbegin", '<span class="ag-icon">' + ico(key, col) + "</span>");
            });
            const btnIcons = { agGenerate: "agPlay", agGenerateChecked: "agBatch", agStop: "agStop", agStatesAll: "agStates", agAccept: "agCheck", agAcceptNew: "agPlus", agNewTab: "agTab", agClose: "agClose", agDiscard: "agTrash", agRestore: "agUndo", agRestoreChecked: "agUndo", agRestoreAll: "agUndoAll", agComfyStart: "agPlay", agComfyRefresh: "agRetry", agSettingsSave: "agStar", agSettingsReset: "agRetry" };
            Object.keys(btnIcons).forEach((id) => {
                const b = root.querySelector("#" + id);
                if (b && !b.querySelector(".ag-icon")) {
                    // Icon-only mode needs a real tooltip (the icon image must not answer with its own key like "AG TRASH").
                    const tips = {
                        agGenerate: "GENERATE: render the selected item",
                        agGenerateChecked: "BATCH: render all checked items",
                        agStop: "STOP: interrupt the running batch / state rendering",
                        agStatesAll: "RENDER ALL STATES: wounded, dead, joy, anger of this portrait (same face)",
                        agAccept: "ACCEPT: save the generated result as the new file",
                        agAcceptNew: "ADD AS NEW: keep the current portrait and save this result as an additional one",
                        agDiscard: "DISCARD: throw the generated result away",
                        agRestore: "RESTORE ORIGINAL: undo every accepted generation of this entry",
                        agNewTab: "TAB: open this editor in its own browser tab",
                        agClose: "CLOSE the editor (Esc)"
                    };
                    if (!b.title && tips[id]) b.title = tips[id];
                    else if (!b.title) b.title = (b.textContent || "").trim();
                    const grp = b.closest(".ag-act-group");
                    const cls = grp && Object.keys(groupColors).find((c) => grp.classList.contains(c));
                    const col = cls ? groupColors[cls] : "#4fb3ff";   // colour of the button group
                    b.insertAdjacentHTML("afterbegin", '<span class="ag-icon">' + ico(btnIcons[id], col) + "</span>");
                }
            });
        }

        if (this.bindCardSorting) this.bindCardSorting();
        if (this.bindColumnCollapse) this.bindColumnCollapse();
        if (this.bindScrollCache) this.bindScrollCache();

        // Too narrow for the labelled action buttons → icon-only (tooltips keep the names).
        const actRow = root.querySelector("#agGenerate") && root.querySelector("#agGenerate").closest(".ag-actions");
        if (actRow && typeof ResizeObserver !== "undefined") {
            // Always icon-only; the hovered button shows its label as an overlay (nothing else moves).
            const fit = () => {
                actRow.classList.add("ag-compact");
                actRow.querySelectorAll("button").forEach((b) => {
                    const label = b.textContent.replace(/\s+/g, " ").trim();
                    if (!label) return;
                    b.dataset.lbl = label;
                    b.setAttribute("aria-label", label);
                    b.removeAttribute("title");   // no second tooltip on top of the label
                });
            };
            new ResizeObserver(fit).observe(actRow);
            actRow.addEventListener("pointerover", fit);   // counters in labels and re-set titles stay current
            this._fitActions = fit;
            requestAnimationFrame(fit);
        }

        root.querySelectorAll("#agMainTabs button").forEach((btn) => {
            btn.addEventListener("click", () => {
                if (this.renderSettingsPrefix()) this.readSettingsFromForm();
                this.mainTab = btn.dataset.tab || "library";
                // Both render forms show the current values, else the stale one overwrites them.
                this.fillRenderSettingsGrid(this.overlay.querySelector("#agSettingsGrid"), "agSet");
                this.fillRenderSettingsGrid(this.overlay.querySelector("#agLibraryRenderGrid"), "agLib");
                this.renderMainTabs();
                this.syncPanelVisibility();
                this.persistMenuState();
            });
        });

        const typeSelect = root.querySelector("#agTypeSelect");
        if (typeSelect) {
            (assetGenRegistry.getTypes() || []).filter((t) => !AG_MERGED_TYPES.has(t.id)).forEach((t) => {
                const opt = document.createElement("option");
                opt.value = t.id;
                opt.textContent = t.label;
                if (t.id === this.typeId) opt.selected = true;
                typeSelect.appendChild(opt);
            });
            const tl = root.querySelector("#agTypeList");
            if (tl) {
                // Clustered by category: a heading per group (click to fold), types in group order.
                const allTypes = (assetGenRegistry.getTypes() || []).filter((t) => !AG_MERGED_TYPES.has(t.id));
                const grpOf = (id) => AG_TYPE_GROUPS.findIndex((g) => g.types.indexOf(id) >= 0);
                const rank = (id) => { const gi = grpOf(id); return gi < 0 ? 999 : gi * 100 + AG_TYPE_GROUPS[gi].types.indexOf(id); };
                allTypes.sort((x, y) => rank(x.id) - rank(y.id));
                let foldState = {};
                try { foldState = JSON.parse(localStorage.getItem("vf_asset_gen_typegrp_v1") || "{}") || {}; } catch (e) { foldState = {}; }
                const groupBodies = {};
                let lastGrp = -2;
                allTypes.forEach((t) => {
                    const gi = grpOf(t.id);
                    if (gi !== lastGrp) {
                        lastGrp = gi;
                        const g = AG_TYPE_GROUPS[gi] || { id: "other", label: "OTHER", color: "#8aa0c0" };
                        const hd = document.createElement("button");
                        hd.type = "button"; hd.className = "ag-type-group";
                        hd.style.setProperty("--tc", g.color);
                        hd.innerHTML = '<span class="ag-type-group-ch">' + (foldState[g.id] ? "▸" : "▾") + "</span><span>" + g.label + "</span>";
                        const body = document.createElement("div");
                        body.className = "ag-type-group-body"; body.hidden = !!foldState[g.id];
                        groupBodies[gi] = body;
                        hd.addEventListener("click", () => {
                            body.hidden = !body.hidden;
                            hd.firstChild.textContent = body.hidden ? "▸" : "▾";
                            foldState[g.id] = body.hidden;
                            try { localStorage.setItem("vf_asset_gen_typegrp_v1", JSON.stringify(foldState)); } catch (e) { /* ignore */ }
                        });
                        tl.appendChild(hd); tl.appendChild(body);
                    }
                    const host = groupBodies[gi] || tl;
                    const b = document.createElement("button");
                    b.type = "button";
                    b.className = "ag-type-btn";
                    b.dataset.type = t.id;
                    b.title = String(t.label || t.name || t.id).toUpperCase();   // icon-only (narrow column): label on hover
                    const style = AG_TYPE_STYLE[t.id] || ["menuAssets", "#8aa0c0"];
                    const tm = [style[0], (AG_TYPE_GROUPS[gi] || {}).color || style[1]];   // one colour per group
                    b.style.setProperty("--tc", tm[1]);
                    // Vector icon as <img> (a canvas drawn before the SVG is loaded kept showing the old pixel sprite).
                    const ic = document.createElement("img");
                    ic.className = "ag-type-ico"; ic.alt = ""; ic.decoding = "sync";
                    const vec = typeof iconRenderer !== "undefined" && iconRenderer.vectorIconUrl
                        && iconRenderer.vectorIconUrl("agt_" + (t.id === "shipSegment" ? "segment" : t.id), 24, tm[1]);
                    if (vec) ic.src = vec.url;
                    b.appendChild(ic);
                    const lb = document.createElement("span");
                    lb.textContent = t.label;
                    b.appendChild(lb);
                    b.addEventListener("click", () => {
                        typeSelect.value = t.id;
                        typeSelect.dispatchEvent(new Event("change"));
                    });
                    host.appendChild(b);
                });
            }
            typeSelect.addEventListener("change", () => {
                this.typeId = this.normalizeTypeId(typeSelect.value);
                this.selectedId = (this.typeId === "environment" && this._lastEnvId) || null;
                this.checkedIds = new Set();
                this.clearStaging();
                this.renderTypes();
                this.syncPortraitChrome();
                this.syncFactionChrome();
                this.syncEditorTitle && this.syncEditorTitle();
                this.renderList();
                this.renderDetail();
                this.persistMenuState();
            });
        }

        root.querySelector("#agSelectAll").addEventListener("change", (e) => {
            const on = !!e.target.checked;
            const entries = this.visibleLibraryEntries().filter((x) => !this.isTypeFiltered(x));
            this.checkedIds = new Set(on ? entries.map((x) => x.id) : []);
            this.renderList();
        });
        const res = root.querySelector("#agEnvRes input");
        res.value = String(this.envPreviewRes());
        root.querySelector("#agEnvRes b").textContent = res.value;
        res.addEventListener("input", () => {
            root.querySelector("#agEnvRes b").textContent = res.value;
            try { localStorage.setItem("vf_ag_env_res", res.value); } catch (e) { /* ignore */ }
            const entry = this.currentEntry();
            if (entry) this.drawCurrentPreview(entry);
            if (entry && entry.type === "environment") this.renderEnvPanel(entry);   // obstacles follow the resolution
        });
        // FOCUS ALL = the views' own double-click reset (fit and centre).
        root.querySelector("#agFocusAll").addEventListener("click", () => {
            const view = root.querySelector("#agCurrent .ag-big, #agCurrent .ag-st-view");
            if (view) view.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        });
        root.querySelector("#agClearChecks").addEventListener("click", () => {
            this.checkedIds = new Set();
            this.renderList();
        });
        root.querySelectorAll("#agViewToggle button").forEach((btn) => {
            btn.addEventListener("click", () => this.setListView(btn.dataset.view));
        });
        const zoomInput = root.querySelector("#agGridZoom");
        if (zoomInput) {
            zoomInput.value = String(this.gridZoom || 72);
            zoomInput.addEventListener("input", () => this.setGridZoom(Number(zoomInput.value)));
        }
        root.querySelectorAll(".ag-card-header").forEach((btn) => {
            btn.addEventListener("click", () => this.toggleCardCollapse(btn.dataset.collapse));
        });

        const filterEl = root.querySelector("#agFactionFilter");
        if (filterEl) {
            filterEl.value = this.factionFilterText || "";
            filterEl.addEventListener("input", () => {
                this.factionFilterText = filterEl.value || "";
                this.renderList();
            });
        }

        root.querySelector("#agGenerate").addEventListener("click", () => this.onGenerate());
        root.querySelector("#agGenerateChecked").addEventListener("click", () => this.onGenerateChecked());
        root.querySelector("#agAccept").addEventListener("click", () => this.onAccept());
        const stKeep = root.querySelector("#agStatesKeep");
        stKeep.addEventListener("input", () => { root.querySelector("#agStatesKeepOut").textContent = stKeep.value + "%"; this.updateStatesHelp(); });
        const stZone = root.querySelector("#agStatesZone");
        stZone.addEventListener("input", () => { root.querySelector("#agStatesZoneOut").textContent = stZone.value + "%"; this.updateStatesHelp(); });
        root.querySelector("#agStop").addEventListener("click", () => this.cancelBatch());
        root.querySelector("#agStatesAll").addEventListener("click", () => this.renderAllPortraitStates());
        root.querySelector("#agAcceptNew").addEventListener("click", () => this.onAcceptNew());
        const refPick = root.querySelector("#agPortraitRefPick");
        const refFile = root.querySelector("#agPortraitRefFile");
        const refUrlInput = root.querySelector("#agPortraitRefUrl");
        const refUrlLoad = root.querySelector("#agPortraitRefUrlLoad");
        const refClear = root.querySelector("#agPortraitRefClear");
        const refAll = root.querySelector("#agPortraitGenerateAll");
        const keep = root.querySelector("#agPortraitKeep");
        if (keep) {
            let v = 0;
            try { v = parseInt(localStorage.getItem("vf_ag_portrait_keep"), 10) || 0; } catch (err) { /* ignore */ }
            this.portraitKeep = Math.max(0, Math.min(100, v));
            keep.value = String(this.portraitKeep);
            const out = root.querySelector("#agPortraitKeepOut");
            const show = () => { if (out) out.textContent = this.portraitKeep + "%"; };
            show();
            keep.addEventListener("input", () => {
                this.portraitKeep = parseInt(keep.value, 10) || 0;
                try { localStorage.setItem("vf_ag_portrait_keep", String(this.portraitKeep)); } catch (err) { /* ignore */ }
                show();
            });
        }
        this.bindPortraitLightUi(root);
        const itemReset = root.querySelector("#agItemStyleReset");
        if (itemReset) itemReset.addEventListener("click", () => this.resetItemStyle());
        const traitsReset = root.querySelector("#agPortraitTraitsReset");
        if (traitsReset) traitsReset.addEventListener("click", () => this.resetPortraitTraits());
        if (refPick && refFile) {
            refPick.addEventListener("click", () => refFile.click());
            refFile.addEventListener("change", () => this.onPortraitReferenceFile(refFile));
        }
        if (refUrlLoad && refUrlInput) {
            refUrlLoad.addEventListener("click", () => this.onPortraitReferenceUrl(refUrlInput, refUrlLoad));
            refUrlInput.addEventListener("keydown", (e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                this.onPortraitReferenceUrl(refUrlInput, refUrlLoad);
            });
        }
        if (refClear) refClear.addEventListener("click", () => this.clearPortraitReference());
        if (refAll) refAll.addEventListener("click", () => this.onGenerateAllPortraits());
        const bgvSl = root.querySelector("#agPortraitBgv");
        const bgvRnd = root.querySelector("#agPortraitBgvRand");
        const bgaSl = root.querySelector("#agPortraitBga");
        if (bgvSl) {
            bgvSl.value = String(this.portraitBgv | 0);
            bgvSl.addEventListener("input", () => {
                this.setPortraitBgv(Number(bgvSl.value) || 0);
            });
        }
        if (bgvRnd) {
            bgvRnd.addEventListener("click", () => {
                const n = (typeof heroPortrait !== "undefined" && heroPortrait.OPTIONS && heroPortrait.OPTIONS.bgv)
                    ? heroPortrait.OPTIONS.bgv
                    : 32;
                this.setPortraitBgv(Math.floor(Math.random() * n));
            });
        }
        if (bgaSl) {
            bgaSl.value = String(this.portraitBga | 0);
            bgaSl.addEventListener("input", () => {
                this.setPortraitBga(Number(bgaSl.value) || 0);
            });
        }
        root.querySelector("#agPrompt").addEventListener("input", () => { this._promptEdited = true; });
        root.querySelector("#agRestoreChecked").addEventListener("click", async () => {
            const list = this.checkedEntries().filter((e) => e.targetPath);
            if (!list.length || this.busy) { this.setStatus("Select (check) some items first."); return; }
            if (!window.confirm("Restore the originals of " + list.length + " selected item(s)?\n\nEvery accepted generation of these items is undone.")) return;
            this.busy = true;
            let ok = 0, none = 0;
            try {
                for (const e of list) {
                    this.setStatus("Restoring " + (ok + none + 1) + " / " + list.length + "…");
                    try { await assetGenClient.restoreOriginal(e.targetPath); ok++; } catch (err) { none++; }
                }
                if (typeof factionPacks !== "undefined" && factionPacks.reload) await factionPacks.reload();
                if (typeof voxelPortrait !== "undefined" && voxelPortrait.invalidatePainted) voxelPortrait.invalidatePainted();
                if (typeof iconRenderer !== "undefined" && iconRenderer.clearCache) iconRenderer.clearCache();
                this.clearStaging();
                this.statesBust = Date.now();
                this.setStatus("Restored " + ok + " of " + list.length + " selected" + (none ? " (" + none + " had nothing to restore)" : ""));
                this.renderList();
                this.renderDetail();
            } finally {
                this.busy = false;
            }
        });
        root.querySelector("#agRestore").addEventListener("click", () => this.onRestoreOriginal());
        root.querySelector("#agRestoreAll").addEventListener("click", () => this.onRestoreAll());
        root.querySelector("#agDiscard").addEventListener("click", () => {
            this.clearStaging();
            this.setStatus("Discarded.");
            this.renderDetail();
        });
        root.querySelector("#agRerender").addEventListener("click", () => this.onGenerate());
        root.querySelector("#agNewTab").addEventListener("click", () => this.openInNewTab());
        root.querySelector("#agClose").addEventListener("click", () => this.hide());
        root.querySelector("#agSettingsSave").addEventListener("click", () => {
            this.readSettingsFromForm();
            this.saveRenderSettings();
            this.pushComfyConfigToBridge().then(() => {
                this.setStatus("Settings saved · pushed to bridge");
                this.refreshComfyStatusLine();
            }).catch((e) => {
                this.setStatus("Saved locally · bridge: " + String(e && e.message || e));
            });
        });
        root.querySelector("#agSettingsReset").addEventListener("click", () => {
            this.renderSettings = this.defaultRenderSettings();
            this.saveRenderSettings();
            this.renderSettingsPanel();
            this.setStatus("Settings reset.");
        });
        root.querySelector("#agComfyStart").addEventListener("click", () => this.onComfyStart());
        root.querySelector("#agComfyQuickStart").addEventListener("click", () => this.onComfyStart());
        root.querySelector("#agBridgeRestart").addEventListener("click", () => this.onBridgeRestart());
        root.querySelector("#agComfyStop").addEventListener("click", () => this.onComfyStop());
        root.querySelector("#agComfyRefresh").addEventListener("click", () => this.refreshComfyStatusLine());
        root.querySelector("#agComfyOpen").addEventListener("click", () => {
            const host = this.renderSettings.comfyHost || "127.0.0.1";
            const port = this.renderSettings.comfyPort || 6767;
            window.open("http://" + host + ":" + port, "_blank", "noopener");
        });
        root.querySelector("#agComfyQuickOpen").addEventListener("click", (e) => {
            const host = this.renderSettings.comfyHost || "127.0.0.1";
            const port = this.renderSettings.comfyPort || 6767;
            e.currentTarget.href = "http://" + host + ":" + port;
        });
        root.addEventListener("click", (e) => {
            if (e.target === root) this.hide();
        });

        this.renderMainTabs();
        this.syncPanelVisibility();
        this.updateHintPorts();
        this.applyListView();
        this.applyCollapsedSections();
    },

    renderMainTabs() {
        if (!this.overlay) return;
        this.overlay.querySelectorAll("#agMainTabs button").forEach((btn) => {
            btn.classList.toggle("ag-on", btn.dataset.tab === this.mainTab);
        });
    },

    syncPanelVisibility() {
        if (!this.overlay) return;
        if (this.updateBreadcrumb) this.updateBreadcrumb();
        const lib = this.overlay.querySelector("#agLibraryPane");
        const set = this.overlay.querySelector("#agSettingsPane");
        if (lib) lib.hidden = this.mainTab !== "library";
        if (set) set.hidden = this.mainTab !== "settings";
        this.renderSettingsPanel();
        if (this.mainTab === "settings") {
            this.refreshComfyStatusLine();
        }
    },

    renderTypes() {
        if (!this.overlay) return;
        const sel = this.overlay.querySelector("#agTypeSelect");
        if (!sel) return;
        const id = this.normalizeTypeId(this.typeId);
        if (sel.value !== id) sel.value = id;
        this.overlay.querySelectorAll(".ag-type-btn").forEach((b) => {
            b.classList.toggle("ag-on", b.dataset.type === id);
        });
    },

    updateSelectAllState() {
        if (!this.overlay) return;
        const master = this.overlay.querySelector("#agSelectAll");
        const countEl = this.overlay.querySelector("#agCheckCount");
        const entries = this.visibleLibraryEntries().filter((e) => !this.isTypeFiltered(e));
        const total = entries.length;
        const n = entries.filter((e) => this.checkedIds.has(e.id)).length;
        if (countEl) countEl.textContent = this.checkedIds.size + " selected";
        const rc = this.overlay.querySelector("#agRestoreChecked");
        if (rc) {
            rc.hidden = this.checkedIds.size === 0;
            const cnt = rc.querySelector(".ag-cnt");
            if (cnt) cnt.textContent = "(" + this.checkedIds.size + ")";
            if (this._fitActions) this._fitActions();
        }
        if (!master) return;
        master.indeterminate = n > 0 && n < total;
        master.checked = total > 0 && n === total;
    },

    isFactionLibrary() {
        return this.typeId === "faction";
    },

    isPortraitLibrary() {
        return this.typeId === "portrait";
    },

    // Opens a fresh, independent tab that boots straight into this same editor
    // (same type + tab), so it keeps running on its own if this tab reloads/closes.
    openInNewTab() {
        try {
            const url = new URL(location.href);
            url.searchParams.set("assetGen", this.typeId || "weapon");
            url.searchParams.set("assetGenTab", this.mainTab || "library");
            if (this.selectedId) url.searchParams.set("assetGenId", this.selectedId);
            else url.searchParams.delete("assetGenId");
            window.open(url.toString(), "_blank", "noopener");
            this.setStatus("Opened in new tab.");
        } catch (e) {
            this.setStatus("Could not open new tab: " + String(e && e.message || e));
        }
    },
});
