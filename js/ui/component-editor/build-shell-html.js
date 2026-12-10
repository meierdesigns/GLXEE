"use strict";

// ComponentEditorUI methods, split from component-editor.js.
extendClass(ComponentEditorUI, {
    buildShellHtml() {
        return `
<div class="hs-comp-layout${this.leftCollapsed ? " left-collapsed" : ""}${this.rightCollapsed ? " right-collapsed" : ""}">
  <div class="hs-comp-topbar">
    <button type="button" class="pe-btn hs-comp-toggle-btn" id="ceCollapseLeft" title="Collapse sidebar">◀</button>
    <div class="hs-comp-type-chips" id="ceTypeChips"></div>
    <button type="button" class="pe-btn hs-comp-toggle-btn" id="ceCollapseRight" title="Collapse sidebar">▶</button>
  </div>
  <aside class="hs-comp-sidebar hs-comp-list-col${this.leftCollapsed ? " is-collapsed" : ""}" id="ceLeftCol">
    <div class="hs-comp-collapsed-strip" id="ceExpandLeft" title="Expand Types & Components">
      <button type="button" class="pe-btn hs-comp-toggle-btn" tabindex="-1">▶</button>
      <span class="hs-comp-vertical-label">COMPONENTS</span>
    </div>
    <div class="hs-comp-sidebar-content">
      <div class="hs-comp-section-title">COMPONENTS</div>
      <div class="hs-comp-list" id="ceList"></div>
    </div>
  </aside>
  <div class="hs-comp-center">
    <div class="hs-comp-section-title hs-comp-section-title-row">
      <span>COMPONENT</span>
      <span class="hs-comp-icon-actions">
        <button type="button" class="hs-comp-icon-btn" id="ceDeleteEntry" title="Delete this icon">
          <svg viewBox="0 0 10 10" width="14" height="14" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M3 1h4v1H3zM2 3h6v1H3v5H2zm2 1h1v4H4zm2 0h1v4H6zm1-1h1v6H7z"/></svg>
          <span>DELETE</span>
        </button>
        <button type="button" class="hs-comp-icon-btn" id="ceRenameEntry" title="Rename this icon">
          <svg viewBox="0 0 10 10" width="14" height="14" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M7 1l2 2-5 5H2V6zM1 8h1v1H1z"/></svg>
          <span>RENAME</span>
        </button>
      </span>
    </div>
    <div class="hs-comp-canvas-wrap" id="ceCanvasWrap">
      <canvas id="ceCanvas" width="256" height="256"></canvas>
    </div>
    <div class="hs-comp-paint-bar" id="cePaintBar">
      <div class="hs-comp-palette-row">
        <span class="hs-comp-field-label">PALETTE</span>
        <div class="hs-comp-palette" id="cePalette"></div>
      </div>
      <span class="hs-comp-paint-sep"></span>
      <div class="hs-comp-paint-group">
        <button type="button" class="pe-btn pe-primary" id="ceToolDraw" data-ce-tool="draw">DRAW</button>
        <button type="button" class="pe-btn" id="ceToolErase" data-ce-tool="erase">ERASE</button>
      </div>
      <span class="hs-comp-paint-sep"></span>
      <div class="hs-comp-brush-group" id="ceBrushGroup">
        <span class="hs-comp-field-label">SIZE</span>
        <button type="button" class="pe-btn hs-comp-size-btn pe-primary" data-ce-size="1">1</button>
        <button type="button" class="pe-btn hs-comp-size-btn" data-ce-size="2">2</button>
        <button type="button" class="pe-btn hs-comp-size-btn" data-ce-size="3">3</button>
        <button type="button" class="pe-btn hs-comp-size-btn" data-ce-size="4">4</button>
      </div>
      <span class="hs-comp-paint-sep"></span>
      <label class="hs-comp-shade-label">SHADE
        <input type="range" id="ceShade" min="1" max="4" step="1" value="3">
        <span id="ceShadeLabel">3</span>
      </label>
      <span class="hs-comp-paint-sep"></span>
      <div class="hs-comp-paint-group">
        <label class="hs-comp-check"><input type="checkbox" id="ceSymmetry" checked> SYMMETRY</label>
        <label class="hs-comp-check" title="Show the generator key colour behind the pixels"><input type="checkbox" id="ceShowBg"> BG</label>
      </div>
      <label class="hs-comp-shade-label" id="ceIconColorRow" title="Default tint for this icon (data/icons-data.json)" style="display: none;">MAIN COLOR
        <input type="color" id="ceIconColor" value="#ffffff">
        <button type="button" class="pe-btn" id="ceIconColorClear" title="Use theme colour instead">RESET</button>
      </label>
      <div class="hs-comp-paint-actions">
        <button type="button" class="pe-btn" id="ceApplySym">MIRROR</button>
        <button type="button" class="pe-btn" id="ceClearPx">CLEAR</button>
        <button type="button" class="pe-btn pe-primary" id="ceSavePixels">SAVE PIXELS</button>
      </div>
    </div>
    <div class="hs-comp-label" id="ceSelectedLabel">—</div>
  </div>
  <aside class="hs-comp-sidebar hs-comp-right-col${this.rightCollapsed ? " is-collapsed" : ""}" id="ceRightCol">
    <div class="hs-comp-collapsed-strip" id="ceExpandRight" title="Expand Preview & Graphics">
      <button type="button" class="pe-btn hs-comp-toggle-btn" tabindex="-1">◀</button>
      <span class="hs-comp-vertical-label">PREVIEW</span>
    </div>
    <div class="hs-comp-sidebar-content">
      <div class="hs-comp-section-title">PREVIEW</div>
      <div class="hs-comp-ship-preview" id="ceShipPreview">
        <canvas id="ceShipCanvas" width="160" height="200"></canvas>
      </div>
      <div id="ceComponentProps" class="hs-comp-component-props" style="display: none;"></div>
      <div class="hs-comp-section-title">GRAPHICS</div>
      <div class="hs-comp-gen-row">
        <div class="hs-comp-thumb" id="ceCurrentThumb" title="Current"></div>
        <div class="hs-comp-thumb" id="ceGenThumb" title="Generated"></div>
      </div>
      <label class="hs-comp-field-label">PROMPT</label>
      <textarea id="cePrompt" class="hs-comp-prompt" rows="3"></textarea>
      <div class="hs-comp-fields">
        <label>OUT SIZE
          <select id="ceOutSize">
            <option value="8">8</option>
            <option value="16">16</option>
            <option value="32">32</option>
            <option value="64">64</option>
            <option value="128">128</option>
          </select>
        </label>
        <label>GEN SIZE
          <select id="ceGenSize">
            <option value="256">256</option>
            <option value="512">512</option>
            <option value="768">768</option>
            <option value="1024">1024</option>
          </select>
        </label>
        <label>BG
          <input type="color" id="ceBg" value="#FF00FF" title="Background / chroma key (separate from base colors)">
        </label>
        <label>STEPS
          <input type="number" id="ceSteps" min="1" max="12" value="4">
        </label>
        <label>SEED
          <input type="text" id="ceSeed" placeholder="random">
        </label>
        <label>HULL SCALE
          <input type="range" id="ceScale" min="25" max="300" step="5" value="100">
          <span id="ceScaleLabel">100%</span>
        </label>
        <label>LENGTH
          <input type="range" id="ceLength" min="25" max="150" step="5" value="100">
          <span id="ceLengthLabel">100%</span>
        </label>
      </div>
      <div class="hs-comp-actions">
        <button type="button" class="action-button pe-btn pe-primary" id="ceGenerate">GENERATE</button>
        <button type="button" class="action-button pe-btn" id="ceProcedural">PROCEDURAL</button>
        <button type="button" class="action-button pe-btn" id="ceAccept">ACCEPT</button>
        <button type="button" class="action-button pe-btn" id="ceDiscard">DISCARD</button>
        <button type="button" class="action-button pe-btn" id="ceSaveMeta">SAVE META</button>
        <button type="button" class="action-button pe-btn" id="ceOpenAg">ASSET GEN</button>
      </div>
      <div class="hs-comp-status" id="ceStatus"></div>
    </div>
  </aside>
</div>`;
    },

    /** Rearrange the shell into LIST · PAINT · PREVIEW columns with cards (all element ids stay). */
    _buildColumns(host) {
        const shell = host && host.querySelector(".hs-comp-layout");
        if (!shell || typeof SoundtrackEditorUI === "undefined") return;
        for (const name of ["cardState", "saveCardState", "_makeSortable", "_applyCardOrder", "_buildNavCards", "_makeCard",
            "_bindSplitter", "_navTarget", "_makeStrip", "_layoutColumns"]) {
            ComponentEditorUI.prototype[name] = SoundtrackEditorUI.prototype[name];
        }
        // Settings of the shared card / column system (see the soundtrack editor).
        this.overlayId = "ceCols";
        this.cardsKey = "vf-ce-cards-geom";
        this.navKey = "vf-ce-nav-geom";
        this.optionCards = ["ce-canvas", "ce-tools"];
        this.optLabel = "PAINT";
        this.mainLabel = "PREVIEW";
        const q = (s) => shell.querySelector(s);
        const el = (tag, cls, id) => {
            const node = document.createElement(tag);
            if (cls) node.className = cls;
            if (id) node.id = id;
            return node;
        };
        const body = el("div", "difficulty-editor-body");
        const nav = el("aside", "difficulty-editor-nav");
        const main = el("main", "difficulty-editor-controls");
        const title = (text) => {
            const node = el("div", "de-section-title");
            node.textContent = text;
            return node;
        };
        nav.append(title("TYPE"), q("#ceTypeChips"), title("COMPONENTS"), q("#ceList"));
        const canvasParts = [q(".hs-comp-icon-actions"), q("#ceCanvasWrap"), q("#ceSelectedLabel")];
        const tools = [q("#cePaintBar")];
        const preview = [q("#ceShipPreview")];
        const props = [q("#ceComponentProps")];
        const gen = [q(".hs-comp-gen-row"), q("#cePrompt").previousElementSibling, q("#cePrompt"),
            q(".hs-comp-fields"), q(".hs-comp-actions"), q("#ceStatus")];
        body.append(nav, main);
        const state = this.cardState();
        [["ce-canvas", "CANVAS", canvasParts], ["ce-tools", "TOOLS", tools], ["ce-preview", "PREVIEW", preview],
            ["ce-props", "PROPERTIES", props], ["ce-gen", "GRAPHICS · GENERATE", gen]]
            .forEach(([key, label, nodes]) => this._makeCard(main, state, key, label, nodes));
        shell.className = "hs-comp-layout ce-cols";
        shell.id = "ceCols";
        shell.replaceChildren(body);
        this._bindSplitter(body);
        this._buildNavCards(nav);
        nav.addEventListener("click", (e) => {
            const head = e.target.closest(".de-section-title");
            if (!head) return;
            const closed = head.classList.toggle("ste-collapsed");
            const now = this.cardState();
            now.closed["nav:" + head.parentElement.dataset.card] = closed;
            this.saveCardState(now);
        });
        this._applyCardOrder(main, "main");
        this._layoutColumns(main);
    },

    toggleLeftSidebar(collapse) {
        if (collapse != null) this.leftCollapsed = !!collapse;
        else this.leftCollapsed = !this.leftCollapsed;
        try {
            localStorage.setItem("vf_ce_left_collapsed", String(this.leftCollapsed));
        } catch (e) {}
        this.applySidebarCollapse();
    },

    toggleRightSidebar(collapse) {
        if (collapse != null) this.rightCollapsed = !!collapse;
        else this.rightCollapsed = !this.rightCollapsed;
        try {
            localStorage.setItem("vf_ce_right_collapsed", String(this.rightCollapsed));
        } catch (e) {}
        this.applySidebarCollapse();
    },

    applySidebarCollapse() {
        const r = this.root;
        if (!r) return;
        const layout = r.querySelector(".hs-comp-layout");
        const leftCol = r.querySelector("#ceLeftCol");
        const rightCol = r.querySelector("#ceRightCol");
        if (layout) {
            layout.classList.toggle("left-collapsed", !!this.leftCollapsed);
            layout.classList.toggle("right-collapsed", !!this.rightCollapsed);
        }
        if (leftCol) leftCol.classList.toggle("is-collapsed", !!this.leftCollapsed);
        if (rightCol) rightCol.classList.toggle("is-collapsed", !!this.rightCollapsed);
        this.drawCenter();
        this.drawShipPreview();
    },

    mount(hostEl, opts) {
        if (!hostEl) return;
        this.unmount();
        this.embedded = true;
        this.hostEl = hostEl;
        this.visible = true;
        this.applyOpts(opts);
        hostEl.innerHTML = this.buildShellHtml();
        this._buildColumns(hostEl);
        this.root = hostEl;
        this.bindRoot();
        this.ensureMeta().then(() => {
            this.refreshAll();
            this.startShipPreview();
        });
    },

    open(opts) {
        this.applyOpts(opts);
        if (opts && opts.host) {
            this.mount(opts.host, opts);
            return;
        }
        this.ensureOverlay();
        this.embedded = false;
        this.visible = true;
        this.overlay.classList.remove("hidden");
        this.root = this.overlay.querySelector("#ceOverlayBody");
        if (this.root && !this.root.querySelector(".hs-comp-layout")) {
            this.root.innerHTML = this.buildShellHtml();
            this._buildColumns(this.root);
        }
        this.bindRoot();
        this.hideBackgroundUI();
        this.startDropdownObserver();
        document.addEventListener("keydown", this._keyHandler, true);
        this.ensureMeta().then(() => {
            this.refreshAll();
            this.startShipPreview();
        });
    },

    applyOpts(opts) {
        const o = opts || {};
        let touched = false;
        if (o.type && this.ingameTypeIds().indexOf(o.type) >= 0) {
            this.typeId = o.type;
            touched = true;
        }
        if (o.id) {
            this.selectedId = String(o.id);
            touched = true;
        }
        if (touched) this.persistSelection();
        if (o.returnTo != null) this.returnTo = o.returnTo;
        if (o.onClose) this.onClose = o.onClose;
    },

    ensureOverlay() {
        if (this.overlay) return;
        const el = document.createElement("div");
        el.id = "componentEditorOverlay";
        el.className = "planet-editor-overlay component-editor-overlay hidden";
        el.innerHTML = `
            <div class="planet-editor-panel hs-comp-overlay-panel">
                <div class="planet-editor-header">
                    <h2>COMPONENT EDITOR</h2>
                    <button type="button" class="pe-btn" id="ceOverlayClose">CLOSE</button>
                </div>
                <div class="planet-editor-body hs-comp-overlay-body" id="ceOverlayBody"></div>
            </div>`;
        document.body.appendChild(el);
        el.querySelector("#ceOverlayClose").addEventListener("click", () => this.hide());
        this.overlay = el;
    },

    unmount() {
        if (this._canvasResizeObs) {
            this._canvasResizeObs.disconnect();
            this._canvasResizeObs = null;
        }
        this.leavePreviewFullscreen();
        this.stopShipPreview();
        if (this.embedded && this.hostEl) {
            this.hostEl.innerHTML = "";
        }
        this.hostEl = null;
        this.root = null;
        this.embedded = false;
        this._bound = false;
    },

    hide() {
        if (this._canvasResizeObs) {
            this._canvasResizeObs.disconnect();
            this._canvasResizeObs = null;
        }
        if (this._dropdownObs) {
            this._dropdownObs.disconnect();
            this._dropdownObs = null;
        }
        this.leavePreviewFullscreen();
        this.stopShipPreview();
        this.visible = false;
        this.showBackgroundUI();
        document.removeEventListener("keydown", this._keyHandler, true);
        if (this.overlay) this.overlay.classList.add("hidden");
        if (this.embedded) this.unmount();
        const cb = this.onClose;
        this.onClose = null;
        if (typeof cb === "function") cb();
    },
});
