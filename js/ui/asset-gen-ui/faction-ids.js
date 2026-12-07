"use strict";

// AssetGenUI methods, split from asset-gen-ui.js.
extendClass(AssetGenUI, {
    factionIds() {
        if (typeof assetGenRegistry !== "undefined" && assetGenRegistry.factionIds) {
            return assetGenRegistry.factionIds();
        }
        return ["terran", "kronax", "voidborn", "pirate", "machine"];
    },

    factionLabel(factionId) {
        if (typeof planetConfigManager !== "undefined" && planetConfigManager.getFactionMeta) {
            const meta = planetConfigManager.getFactionMeta(factionId);
            if (meta && meta.label) return meta.label;
        }
        return String(factionId || "").toUpperCase();
    },

    libraryEntriesForType() {
        if (this.isFactionLibrary() && typeof assetGenRegistry !== "undefined"
            && assetGenRegistry.listFactionLibrary) {
            return assetGenRegistry.listFactionLibrary();
        }
        if (this.isPortraitLibrary && this.isPortraitLibrary()
            && typeof assetGenRegistry !== "undefined" && assetGenRegistry.listPortraits) {
            return assetGenRegistry.listPortraits();
        }
        return (typeof assetGenRegistry !== "undefined" && assetGenRegistry.list)
            ? (assetGenRegistry.list(this.typeId) || [])
            : [];
    },

    filteredFactionEntries() {
        const all = (typeof assetGenRegistry !== "undefined" && assetGenRegistry.listFactionLibrary)
            ? assetGenRegistry.listFactionLibrary()
            : [];
        const cat = this.factionCategory || "all";
        const q = String(this.factionFilterText || "").trim().toLowerCase();
        return all.filter((entry) => {
            if (cat !== "all" && entry.faction !== cat) return false;
            // In a specific faction tab, always show that faction's emblem (even if filter is ship-focused)
            if (cat !== "all" && entry.kind === "emblem") {
                if (!q) return true;
            }
            // On ALL tab, hide emblems from the ship table (emblem only on faction tabs)
            if (cat === "all" && entry.kind === "emblem") return false;
            if (!q) return true;
            const hay = [
                entry.label,
                entry.id,
                entry.faction,
                entry.enemyClass,
                entry.kind
            ].map((x) => String(x || "").toLowerCase()).join(" ");
            return hay.indexOf(q) >= 0;
        });
    },

    visibleLibraryEntries() {
        if (this.isFactionLibrary()) return this.filteredFactionEntries();
        if (this.isPortraitLibrary && this.isPortraitLibrary() && this.filteredPortraitEntries) {
            return this.filteredPortraitEntries();
        }
        if (this.typeId === "backdrop") {
            // Faction tabs filter the 32 backdrops per faction (otherwise all 160 are listed at once).
            const cat = this.factionCategory || "all";
            const all = this.libraryEntriesForType();
            return cat === "all" ? all : all.filter((e) => e.faction === cat);
        }
        return this.libraryEntriesForType();
    },

    syncFactionChrome() {
        if (!this.overlay) return;
        const chrome = this.overlay.querySelector("#agFactionChrome");
        if (!chrome) return;
        const on = this.isFactionLibrary();
        chrome.hidden = !on;
        if (this.syncPortraitChrome) this.syncPortraitChrome();
        if (!on) return;
        this.renderFactionTabs();
        const filterEl = this.overlay.querySelector("#agFactionFilter");
        if (filterEl && filterEl.value !== (this.factionFilterText || "")) {
            filterEl.value = this.factionFilterText || "";
        }
    },

    renderFactionTabs() {
        const host = this.overlay && this.overlay.querySelector("#agFactionTabs");
        if (!host) return;
        host.innerHTML = "";
        const cats = ["all"].concat(this.factionIds());
        cats.forEach((cat) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.dataset.category = cat;
            if (cat === (this.factionCategory || "all")) btn.classList.add("ag-on");
            if (cat === "all") {
                btn.textContent = "ALL";
            } else {
                const color = this.factionColor(cat);
                if (color) {
                    btn.style.setProperty("--ag-faction-color", color);
                    btn.style.borderColor = color;
                    btn.style.color = color;
                }
                const icon = document.createElement("span");
                icon.className = "ag-faction-tab-icon";
                const emblem = (typeof assetGenRegistry !== "undefined" && assetGenRegistry.listFactions)
                    ? (assetGenRegistry.listFactions().find((e) => e.faction === cat) || null)
                    : null;
                if (emblem) this.drawThumbInto(icon, emblem, 14);
                const span = document.createElement("span");
                span.textContent = this.factionLabel(cat);
                btn.appendChild(icon);
                btn.appendChild(span);
            }
            btn.addEventListener("click", () => {
                this.factionCategory = cat;
                this.saveFactionCategory();
                this.selectedId = null;
                this.clearStaging();
                this.renderList();
                this.renderDetail();
                this.persistMenuState();
            });
            host.appendChild(btn);
        });
    },

    selectLibraryEntry(entry) {
        if (!entry) return;
        this.selectedId = entry.id;
        if (entry.kitId) { this.areaSelection().id = entry.id; this.saveAreaSelection(); }
        this.clearStaging();
        this.renderList();
        this.renderDetail();
        this.persistMenuState();
    },

    renderFactionTable(listEl, entries) {
        const showFactionCol = (this.factionCategory || "all") === "all";
        const table = document.createElement("table");
        table.className = "ag-ships-table";
        const thead = document.createElement("thead");
        thead.innerHTML = "<tr>"
            + "<th></th><th></th><th>SHIP</th>"
            + (showFactionCol ? "<th>FACTION</th>" : "")
            + "<th>SIZE</th></tr>";
        table.appendChild(thead);
        const tbody = document.createElement("tbody");

        entries.forEach((entry) => {
            const tr = document.createElement("tr");
            if (entry.id === this.selectedId) tr.classList.add("ag-on");
            tr.dataset.id = entry.id;

            const tdCb = document.createElement("td");
            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.checked = this.checkedIds.has(entry.id);
            cb.addEventListener("click", (e) => e.stopPropagation());
            cb.addEventListener("change", (e) => {
                e.stopPropagation();
                if (cb.checked) this.checkedIds.add(entry.id);
                else this.checkedIds.delete(entry.id);
                this.updateSelectAllState();
            });
            tdCb.appendChild(cb);

            const tdThumb = document.createElement("td");
            const thumb = document.createElement("div");
            thumb.className = "ag-thumb";
            this._observeLazyThumb(thumb, entry, 24);
            thumb.addEventListener("mouseenter", () => {
                if (thumb.dataset.lazyDone !== "1") {
                    this.drawThumbInto(thumb, entry, 24);
                    thumb.dataset.lazyDone = "1";
                }
                this.showHoverZoom(thumb, entry);
            });
            thumb.addEventListener("mouseleave", () => this.hideHoverZoom());
            tdThumb.appendChild(thumb);

            const tdName = document.createElement("td");
            if (entry.kind === "emblem") {
                tdName.textContent = "EMBLEM";
                const kind = document.createElement("span");
                kind.className = "ag-ships-kind";
                kind.textContent = this.factionLabel(entry.faction);
                tdName.appendChild(kind);
            } else {
                tdName.textContent = String(entry.enemyClass || entry.label || "").toUpperCase();
            }

            tr.appendChild(tdCb);
            tr.appendChild(tdThumb);
            tr.appendChild(tdName);

            if (showFactionCol) {
                const tdFac = document.createElement("td");
                tdFac.textContent = this.factionLabel(entry.faction);
                tr.appendChild(tdFac);
            }

            const tdSize = document.createElement("td");
            tdSize.textContent = String(entry.size != null ? entry.size : "—");
            tr.appendChild(tdSize);

            tr.addEventListener("click", () => this.selectLibraryEntry(entry));
            tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        listEl.appendChild(table);
    },

    loadListView() {
        try {
            const v = localStorage.getItem("vf_asset_gen_list_view_v1");
            if (v === "grid" || v === "list") return v;
        } catch (e) { /* ignore */ }
        return "grid";
    },

    saveListView() {
        try {
            localStorage.setItem("vf_asset_gen_list_view_v1", this.listView || "grid");
        } catch (e) { /* ignore */ }
    },

    setListView(view) {
        this.listView = (view === "grid") ? "grid" : "list";
        this.saveListView();
        this.renderList();   // the parts grid has its own (inventory) layout
    },

    applyListView() {
        if (!this.overlay) return;
        const list = this.overlay.querySelector("#agList");
        if (list) list.classList.toggle("is-grid", this.listView === "grid");
        this.overlay.querySelectorAll("#agViewToggle button").forEach((btn) => {
            const on = btn.dataset.view === this.listView;
            btn.classList.toggle("ag-on", on);
            btn.setAttribute("aria-pressed", on ? "true" : "false");
        });
        const toggleHost = this.overlay.querySelector("#agViewToggle");
        if (toggleHost) toggleHost.hidden = this.isFactionLibrary();
        this.applyGridZoom();
        this.applyNamesToggle();
    },

    /** Grid view: names under the thumbnails can be hidden (remembered). */
    applyNamesToggle() {
        if (!this.overlay) return;
        const box = this.overlay.querySelector("#agShowNames");
        const host = this.overlay.querySelector("#agNamesToggle");
        const list = this.overlay.querySelector("#agList");
        if (!box || !list) return;
        if (this.showNames === undefined) {
            let v = true;
            try { v = localStorage.getItem("vf_asset_gen_show_names_v1") !== "0"; } catch (e) { /* ignore */ }
            this.showNames = v;
        }
        if (!box._bound) {
            box._bound = true;
            box.addEventListener("change", () => {
                this.showNames = box.checked;
                try { localStorage.setItem("vf_asset_gen_show_names_v1", this.showNames ? "1" : "0"); } catch (e) { /* ignore */ }
                this.applyNamesToggle();
            });
        }
        box.checked = !!this.showNames;
        list.classList.toggle("ag-hide-names", !this.showNames);
        if (host) host.hidden = !(this.listView === "grid" && !this.isFactionLibrary());
    },

    loadGridZoom() {
        try {
            const n = parseInt(localStorage.getItem("vf_asset_gen_grid_zoom_v1"), 10);
            if (Number.isFinite(n)) return Math.min(160, Math.max(48, n));
        } catch (e) { /* ignore */ }
        return 72;
    },

    saveGridZoom() {
        try {
            localStorage.setItem("vf_asset_gen_grid_zoom_v1", String(this.gridZoom || 72));
        } catch (e) { /* ignore */ }
    },

    setGridZoom(px) {
        this.gridZoom = Math.min(160, Math.max(48, Math.round(px) || 72));
        this.saveGridZoom();
        this.applyGridZoom();
    },

    applyGridZoom() {
        if (!this.overlay) return;
        this.overlay.style.setProperty("--ag-grid-zoom", this.gridZoom + "px");
        const zoomHost = this.overlay.querySelector("#agZoomControl");
        if (zoomHost) zoomHost.hidden = !(this.listView === "grid");
        const zoomInput = this.overlay.querySelector("#agGridZoom");
        if (zoomInput && Number(zoomInput.value) !== this.gridZoom) zoomInput.value = String(this.gridZoom);
    },

    /** Disconnect prior IntersectionObserver used for lazy thumbnails. */
    _teardownThumbObserver() {
        if (this._thumbObserver) {
            try { this._thumbObserver.disconnect(); } catch (e) { /* ignore */ }
            this._thumbObserver = null;
        }
    },

    /** Paint a thumb only when it nears the viewport (portraits are expensive). */
    _observeLazyThumb(thumb, entry, size) {
        if (!thumb || !entry) return;
        thumb.dataset.lazyThumb = "1";
        const paint = () => {
            if (thumb.dataset.lazyDone === "1") return;
            thumb.dataset.lazyDone = "1";
            this.drawThumbInto(thumb, entry, size);
            if (this._thumbObserver) {
                try { this._thumbObserver.unobserve(thumb); } catch (e) { /* ignore */ }
            }
        };
        if (typeof IntersectionObserver === "undefined") {
            paint();
            return;
        }
        if (!this._thumbObserver) {
            this._thumbObserver = new IntersectionObserver((entries) => {
                entries.forEach((ev) => {
                    if (!ev.isIntersecting) return;
                    const el = ev.target;
                    const id = el.dataset.entryId;
                    const ent = (this._lazyThumbEntries && this._lazyThumbEntries.get(id)) || null;
                    const px = Number(el.dataset.thumbSize) || 28;
                    if (ent) this.drawThumbInto(el, ent, px);
                    el.dataset.lazyDone = "1";
                    try { this._thumbObserver.unobserve(el); } catch (e) { /* ignore */ }
                });
            }, { root: this.overlay ? this.overlay.querySelector("#agList") : null, rootMargin: "120px 0px", threshold: 0.01 });
        }
        if (!this._lazyThumbEntries) this._lazyThumbEntries = new Map();
        this._lazyThumbEntries.set(entry.id, entry);
        thumb.dataset.entryId = entry.id;
        thumb.dataset.thumbSize = String(size);
        this._thumbObserver.observe(thumb);
    },

    /** Repaint one list thumbnail after its file changed (accept / batch), without rebuilding the whole list. */
    refreshThumb(entry) {
        if (!this.overlay || !entry) return;
        const row = this.overlay.querySelector('.ag-list-item[data-id="' + entry.id + '"] .ag-thumb');
        if (!row) return;
        const face = entry.type === "portrait" || entry.kind === "portrait";
        row.innerHTML = "";
        row.dataset.lazyDone = "1";
        this.drawThumbInto(row, entry, face ? 72 : 56);
    },

    /** Keep the selected row visible by scrolling ONLY the list itself (scrollIntoView would also scroll the whole column). */
    scrollWithinList(list, el) {
        if (!list || !el) return;
        const lr = list.getBoundingClientRect(), er = el.getBoundingClientRect();
        if (er.top < lr.top) list.scrollTop -= (lr.top - er.top);
        else if (er.bottom > lr.bottom) list.scrollTop += (er.bottom - lr.bottom);
    },

    renderList() {
        if (!this.overlay) return;
        const list = this.overlay.querySelector("#agList");
        this._teardownThumbObserver();
        if (this._lazyThumbEntries) this._lazyThumbEntries.clear();
        list.innerHTML = "";
        this.syncFactionChrome();
        // The sticky toolbar sits right below the sticky card header (see asset-gen-ui.css).
        requestAnimationFrame(() => {
            const card = this.overlay && this.overlay.querySelector("#agSectionFaces");
            const head = card && card.querySelector(":scope > .ag-card-header");
            if (head && head.offsetHeight) card.style.setProperty("--ag-list-head", head.offsetHeight + "px");
        });

        // Hull segments are built from the start profiles, which live in the lazy profiles bundle.
        if (this.typeId === "shipSegment" && typeof profileSelectionManager === "undefined" && window.ensureVfProfiles) {
            window.ensureVfProfiles(() => { if (this.visible && typeof profileSelectionManager !== "undefined") { this.renderList(); this.renderDetail(); } });
        }
        // Back in the list: the area that was selected last.
        if (this.typeId === "shipSegment" && String(this.selectedId || "").indexOf("kit-") !== 0) {
            this.selectedId = this.areaSelection().id || null;
        }
        const entries = this.visibleLibraryEntries();
        if (!this.selectedId && entries[0]) this.selectedId = entries[0].id;
        const valid = new Set(this.libraryEntriesForType().map((e) => e.id));
        this.checkedIds = new Set([...this.checkedIds].filter((id) => valid.has(id)));

        if (this.isFactionLibrary()) {
            this.renderFactionTable(list, entries);
            this.updateSelectAllState();
            this.applyListView();
            const on = list.querySelector("tr.ag-on");
            if (on) this.scrollWithinList(list, on);
            return;
        }

        entries.forEach((entry) => {
            const row = document.createElement("div");
            row.className = "ag-list-item" + (entry.id === this.selectedId ? " ag-on" : "");
            row.dataset.id = entry.id;

            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.checked = this.checkedIds.has(entry.id);
            cb.addEventListener("click", (e) => e.stopPropagation());
            cb.addEventListener("change", (e) => {
                e.stopPropagation();
                if (cb.checked) this.checkedIds.add(entry.id);
                else this.checkedIds.delete(entry.id);
                this.updateSelectAllState();
            });

            const thumb = document.createElement("div");
            const face = entry.type === "portrait" || entry.kind === "portrait";
            thumb.className = "ag-thumb" + (face ? " ag-thumb-face" : "");
            // Defer expensive VXP/getImageData thumbs until the row is near the list viewport.
            if (entry.kitId) { thumb.className = "ag-area-icon"; thumb.innerHTML = agSegmentIcon(entry.segment); }
            else this._observeLazyThumb(thumb, entry, face ? 72 : 56);
            if (!entry.kitId) thumb.addEventListener("mouseenter", () => {
                if (thumb.dataset.lazyDone !== "1") {
                    this.drawThumbInto(thumb, entry, face ? 72 : 56);
                    thumb.dataset.lazyDone = "1";
                }
                this.showHoverZoom(thumb, entry);
            });
            thumb.addEventListener("mouseleave", () => this.hideHoverZoom());

            const label = document.createElement("span");
            label.className = "ag-list-label";
            label.textContent = entry.label;
            // Hull segments: icon label (hull with the part lit); faction and class are in the cluster heads.
            const seg = entry.type === "shipSegment" && AG_SEGMENT_LABELS[entry.segment];
            if (seg) {
                label.classList.add("ag-seg-label");
                label.innerHTML = agSegmentIcon(entry.segment);   // icon only, the name is in the row tooltip
                label.setAttribute("aria-label", seg);
                row.title = entry.label;
            }

            row.appendChild(cb);
            row.appendChild(thumb);
            if (!entry.kitId) row.appendChild(label);
            if (this.addUsageBadge) this.addUsageBadge(row, entry);
            if (entry.kitId) this.addStyleStates(row, entry);
            if (face && this.showStatesHover) {
                row.addEventListener("mouseenter", () => this.showStatesHover(row, entry));
                row.addEventListener("mouseleave", () => this.hideStatesHover());
            }
            row.addEventListener("click", () => this.selectLibraryEntry(entry));
            list.appendChild(row);
        });

        this.applyListClusters(list, entries);
        this.applyListInventory(list, entries);
        this.updateSelectAllState();
        this.applyListView();
        const on = list.querySelector(".ag-list-item.ag-on");
        if (on) this.scrollWithinList(list, on);
    },

    currentEntry() {
        if (typeof assetGenRegistry === "undefined") return null;
        if (this.isFactionLibrary()) {
            return assetGenRegistry.get("faction", this.selectedId)
                || assetGenRegistry.get("factionShip", this.selectedId)
                || null;
        }
        return assetGenRegistry.get(this.typeId, this.selectedId);
    },

    checkedEntries() {
        const byId = new Map();
        this.libraryEntriesForType().forEach((e) => byId.set(e.id, e));
        return [...this.checkedIds].map((id) => byId.get(id)).filter(Boolean);
    },
});


/** Pixels across a hull area picture (the voxel grid the game draws areas with). */
const AG_AREA_GRID = 18;
/** Shades of gray in a hull area picture. */
const AG_AREA_GRAYS = 8;

/** Gray picture → faction colour (dark to the hull colour, lights towards white). */
function agFactionTint(canvas, factionId) {
    const style = typeof factionShipStyles !== "undefined" && factionShipStyles.getFactionStyle(factionId);
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec((style && style.hull) || "");
    if (!m) return;
    const hull = [1, 2, 3].map((i) => parseInt(m[i], 16));
    const ctx = canvas.getContext("2d");
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data, mid = 0.55;
    for (let i = 0; i < d.length; i += 4) {
        const t = d[i] / 255;
        for (let k = 0; k < 3; k++) d[i + k] = t <= mid ? hull[k] * (t / mid) : hull[k] + (255 - hull[k]) * ((t - mid) / (1 - mid));
    }
    ctx.putImageData(img, 0, 0);
}

/** Preview canvas size; "important" because general preview rules would otherwise pin the size. */
function agCanvasSize(canvas, px) {
    ["width", "height", "min-width", "min-height", "max-width", "max-height"].forEach((k) => canvas.style.setProperty(k, px + "px", "important"));
}

/** A wing of the right side: the broad root at the hull (left half), the tip outward. */
function agWingOutward(source) {
    const w = source.width, d = source.getContext("2d").getImageData(0, 0, w, source.height).data;
    let inner = 0, outer = 0;
    for (let i = 3, p = 0; i < d.length; i += 4, p++) {
        if (d[i] < 128) continue;
        if (p % w < w / 2) inner++;
        else outer++;
    }
    if (inner >= outer) return source;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = source.height;
    const g = out.getContext("2d");
    g.translate(w, 0);
    g.scale(-1, 1);
    g.drawImage(source, 0, 0);
    return out;
}

/** Left/right symmetry for body parts: the fuller half is mirrored over the other (same rule as the render service). */
function agMirrorHalf(canvas) {
    const w = canvas.width, h = canvas.height, ctx = canvas.getContext("2d");
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    const half = Math.ceil(w / 2);
    let left = 0, right = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < half; x++) {
        if (d[4 * (y * w + x) + 3] >= 128) left++;
        if (d[4 * (y * w + w - 1 - x) + 3] >= 128) right++;
    }
    const src = new Uint8ClampedArray(d);
    for (let y = 0; y < h; y++) for (let x = 0; x < half; x++) {
        const a = 4 * (y * w + x), b = 4 * (y * w + w - 1 - x);
        const from = right > left ? b : a;
        for (let k = 0; k < 4; k++) d[a + k] = d[b + k] = src[from + k];
    }
    ctx.putImageData(img, 0, 0);
}

/** Make every magenta-hued pixel (key colour and its blends) transparent. */
function agDropKey(canvas) {
    const ctx = canvas.getContext("2d");
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
        if (d[i] - d[i + 1] > 28 && d[i + 2] - d[i + 1] > 14 && Math.min(d[i], d[i + 2]) - d[i + 1] > 14) d[i + 3] = 0;
    }
    ctx.putImageData(img, 0, 0);
}

/** Snap a canvas to the area grays with hard transparency. */
function agAreaGrays(canvas) {
    const ctx = canvas.getContext("2d");
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data, step = 255 / (AG_AREA_GRAYS - 1);
    for (let i = 0; i < d.length; i += 4) {
        const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        d[i] = d[i + 1] = d[i + 2] = Math.round(Math.round(l / step) * step);
        d[i + 3] = d[i + 3] >= 128 ? 255 : 0;
    }
    ctx.putImageData(img, 0, 0);
}

// ---- Hull segment icon labels ---------------------------------------------------------------------------------------------
const AG_SEGMENT_LABELS = { front: "FRONT", center: "CENTER", back: "BACK", wingLeft: "WING L" };
function agSegmentIcon(segment) {
    const parts = {
        front: "M12 2 L15 9 H9 Z",
        center: "M9 10 H15 V16 H9 Z",
        back: "M9 17 H15 L14 22 H10 Z",
        wingLeft: "M8 10 V16 L2 19 V15 Z",
        wingRight: "M16 10 V16 L22 19 V15 Z"
    };
    return '<svg class="ag-seg-ico" viewBox="0 0 24 24" aria-hidden="true">' + Object.keys(parts)
        .map((k) => '<path d="' + parts[k] + '"' + (k === segment ? ' class="on"' : "") + "/>").join("") + "</svg>";
}

// ---- LIST clusters: group the rows by part kind (else faction), foldable, each softly tinted -----------------------------
const AG_CLUSTER_KEY = "vf_ag_list_cluster_v1";
const AG_CLUSTER_COLORS = {
    weapon: "#ff6a4a", defense: "#4fb3ff", energy: "#ffd84a", ability: "#b784ff",
    terran: "#4fb3ff", kronax: "#ff6a5a", voidborn: "#b784ff", pirate: "#ffa04a", machine: "#6fe0c0"
};
extendClass(AssetGenUI, {
    clusterState() {
        if (!this._cluster) {
            let v = null;
            try { v = JSON.parse(localStorage.getItem(AG_CLUSTER_KEY) || "null"); } catch (e) { v = null; }
            this._cluster = Object.assign({ off: {}, closed: {} }, v || {});
        }
        return this._cluster;
    },

    saveClusterState() {
        try { localStorage.setItem(AG_CLUSTER_KEY, JSON.stringify(this._cluster)); } catch (e) { /* ignore */ }
    },

    applyListClusters(list, entries) {
        const state = this.clusterState();
        // The switch is remembered per category: ungrouping one list leaves the others grouped.
        state.off = state.off || {};
        const type = this.typeId;
        const on = !state.off[type];
        // Hull segments: faction, then start profile.
        const keyOf = (e) => (e.kitId ? e.faction : e.partKind || (e.type === "weapon" || e.type === "ability" ? e.type : e.faction)) || "";
        const subOf = (e) => e.kitId || "";
        const kitById = new Map(entries.filter((e) => e.kitId).map((e) => [e.id, e]));
        const groups = new Map();
        const subById = new Map();
        entries.forEach((e) => {
            const k = keyOf(e);
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push(e.id);
            subById.set(e.id, subOf(e));
        });
        const useful = groups.size > 1 && !groups.has("");
        // Toolbar switch, shown only where there is something to group.
        const toggle = this.overlay.querySelector("#agViewToggle");
        let btn = this.overlay.querySelector("#agClusterBtn");
        if (!btn && toggle) {
            btn = document.createElement("button");
            btn.type = "button"; btn.id = "agClusterBtn"; btn.className = "ag-view-btn"; btn.textContent = "CLUSTER";
            btn.title = "Group the list";
            btn.addEventListener("click", () => { state.off[this.typeId] = !state.off[this.typeId]; this.saveClusterState(); this.renderList(); });
            toggle.after(btn);
        }
        if (btn) { btn.hidden = !useful; btn.classList.toggle("ag-on", on); btn.setAttribute("aria-pressed", on ? "true" : "false"); }
        if (!useful || !on) return;

        const rows = new Map();
        list.querySelectorAll(":scope > .ag-list-item").forEach((r) => rows.set(r.dataset.id, r));
        groups.forEach((ids, k) => {
            const color = AG_CLUSTER_COLORS[k] || "#8aa0c0";
            const head = document.createElement("button");
            head.type = "button";
            head.className = "ag-cluster-head";
            head.style.setProperty("--cl", color);
            const members = ids.map((id) => rows.get(id)).filter(Boolean);
            const iconKey = { weapon: "agt_weapon", defense: "menuDefense", energy: "agt_ability", ability: "menuAbilities" }[k] || "agt_faction";
            const icon = typeof iconRenderer !== "undefined" && iconRenderer.imgHtml ? iconRenderer.imgHtml(iconKey, 16, "ag-cluster-ico", color, false) : "";
            const text = document.createElement("span");
            head.innerHTML = icon;
            head.appendChild(text);
            // Second level (hull class), only where the entries have one.
            const subs = new Map();
            members.forEach((r) => {
                const sk = subById.get(r.dataset.id) || "";
                if (!subs.has(sk)) subs.set(sk, []);
                subs.get(sk).push(r);
            });
            const subHeads = [];
            const setBtns = [];
            state.only = state.only || {};
            const show = () => {
                const closed = !!state.closed[k];
                text.textContent = k.toUpperCase() + " · " + members.length;
                head.classList.toggle("is-closed", closed);
                head.setAttribute("aria-expanded", closed ? "false" : "true");
                // A picked profile shows exactly its set.
                const only = setBtns.some((b) => b.dataset.kit === state.only[k]) ? state.only[k] : null;
                members.forEach((r) => {
                    const sk = subById.get(r.dataset.id);
                    r.hidden = closed || (only ? sk !== only : !!state.closed[k + "/" + sk]);
                });
                setBtns.forEach((b) => {
                    b.classList.toggle("is-on", b.dataset.kit === only);
                    b.setAttribute("aria-pressed", b.dataset.kit === only ? "true" : "false");
                });
                subHeads.forEach(({ el, key }) => {
                    el.hidden = closed || (!!only && key !== k + "/" + only);
                    el.classList.toggle("is-closed", !!state.closed[key]);
                    el.setAttribute("aria-expanded", state.closed[key] ? "false" : "true");
                });
            };
            const toggleFold = (key) => { state.closed[key] = !state.closed[key]; this.saveClusterState(); show(); };
            head.addEventListener("click", () => toggleFold(k));
            // Start profiles of the faction as buttons in the header: show that set only, click again for all.
            subs.forEach((subRows) => {
                const kit = kitById.get(subRows[0].dataset.id);
                if (!kit) return;
                const b = document.createElement("span");
                b.className = "ag-set-btn";
                b.dataset.kit = kit.kitId;
                b.setAttribute("role", "button");
                b.tabIndex = 0;
                b.title = kit.kitLabel;
                b.setAttribute("aria-label", kit.kitLabel);
                b.innerHTML = typeof iconRenderer !== "undefined" && iconRenderer.imgHtml ? iconRenderer.imgHtml(kit.kitIcon, 24, "ag-set-ico", color, false) : kit.kitLabel.charAt(0);
                const pick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const on = state.only[k] !== kit.kitId;
                    if (on) { state.only[k] = kit.kitId; state.closed[k] = false; }
                    else delete state.only[k];
                    this.saveClusterState();
                    show();
                    const first = on && entries.find((x) => x.id === subRows[0].dataset.id);
                    if (first) this.selectLibraryEntry(first);
                };
                b.addEventListener("click", pick);
                b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") pick(e); });
                setBtns.push(b);
                head.appendChild(b);
            });
            list.appendChild(head);
            subs.forEach((subRows, sk) => {
                if (sk) {
                    const el = document.createElement("button");
                    el.type = "button";
                    el.className = "ag-cluster-head ag-cluster-sub";
                    el.style.setProperty("--cl", color);
                    const kit = kitById.get(subRows[0].dataset.id);
                    const kitIco = kit && typeof iconRenderer !== "undefined" && iconRenderer.imgHtml ? iconRenderer.imgHtml(kit.kitIcon, 28, "ag-class-ico", color, false) : "";
                    el.innerHTML = kitIco + "<span>" + (kit ? kit.kitLabel : sk.toUpperCase()) + " · " + subRows.length + "</span>";
                    const key = k + "/" + sk;
                    el.addEventListener("click", () => toggleFold(key));
                    subHeads.push({ el: el, key: key });
                    list.appendChild(el);
                }
                subRows.forEach((r) => { r.classList.add("ag-clustered"); r.classList.toggle("ag-subclustered", !!sk); r.style.setProperty("--cl", color); list.appendChild(r); });
            });
            show();
        });
    }
});


// ---- LIST grid for parts = an inventory: slot grid, every part with its real footprint (S 1×1 · M 1×2 · L 2×2) -----------
extendClass(AssetGenUI, {
    applyListInventory(list, entries) {
        const isPart = (e) => e.type === "item" || e.type === "weapon" || e.type === "ability";
        const on = this.listView === "grid" && entries.length > 0 && entries.every(isPart)
            && typeof physicalItem !== "undefined" && !!this.itemPartOf;
        list.classList.toggle("is-slots", on);
        if (!on) return;
        const byId = new Map(entries.map((e) => [e.id, e]));
        const spans = [[1, 1], [1, 2], [2, 2]];
        let box = null;
        Array.from(list.children).forEach((el) => {
            if (!el.classList.contains("ag-list-item")) { box = null; return; }   // cluster header: next slot grid
            const entry = byId.get(el.dataset.id);
            if (!entry) return;
            if (!box) { box = document.createElement("div"); box.className = "ag-slots"; list.insertBefore(box, el); }
            box.appendChild(el);
            const part = this.itemPartOf(entry);
            const lv = Math.max(0, Math.min(2, part.level | 0)), span = spans[lv];
            el.classList.add("ag-slot");
            el.style.gridColumn = "span " + span[0];
            el.style.gridRow = "span " + span[1];
            el.title = entry.label;
            const old = el.querySelector(".ag-thumb");
            if (!old) return;
            const art = document.createElement("div");   // new node: the lazy thumbnail drawing must not overwrite it
            art.className = "ag-thumb ag-slot-art";
            const color = (physicalItem.partColor && physicalItem.partColor(part.kind, part.id, "#c08cff")) || "#c08cff";
            art.innerHTML = physicalItem.wrap(part.kind, part.id, span[0] * 48 - 6, span[1] * 48 - 6, color, "", { plain: true, clean: true });
            art.addEventListener("mouseenter", () => this.showHoverZoom(art, entry));
            art.addEventListener("mouseleave", () => this.hideHoverZoom());
            old.replaceWith(art);
        });
    }
});


// ---- Hull areas of a start profile: every style of the area as a state tile -----------------------------------------------
extendClass(AssetGenUI, {
    /** Cached selection of the hull areas: last entry and the picked style per entry. */
    areaSelection() {
        if (!this._areaSel) {
            let v = null;
            try { v = JSON.parse(localStorage.getItem("vf_ag_area_sel_v1") || "null"); } catch (e) { v = null; }
            this._areaSel = Object.assign({ id: null, styles: {} }, v || {});
        }
        return this._areaSel;
    },

    saveAreaSelection() {
        try { localStorage.setItem("vf_ag_area_sel_v1", JSON.stringify(this._areaSel)); } catch (e) { /* ignore */ }
    },

    /** Style names of the entry's area and the one the profile's hull wears by default (null without the ship loader). */
    styleStatesInfo(entry) {
        const loader = typeof graphicsManager !== "undefined" && graphicsManager.shipAssetLoader;
        if (!loader || typeof factionShipStyles === "undefined") return null;
        const wing = entry.area === "wing";
        const labels = wing ? loader.wingShapeVariants.map((v) => v.label) : loader.bodyShapeVariantLabels(entry.area);
        const faction = factionShipStyles.getFactionStyle(entry.faction);
        const seed = loader.resolveHullShapeSeed({ id: entry.kitShip });
        const builtin = loader.hullShapeVariantIndex(seed, wing ? "wingLeft" : entry.area, labels.length, faction);
        const set = loader.areaDefaultVariant ? loader.areaDefaultVariant(entry.faction, entry.kitShip, entry.area) : null;
        const active = set != null && set < labels.length ? set : builtin;
        // The picked tile wins over the profile's default (view only, the game is not changed).
        const picked = this.areaSelection().styles[entry.id];
        return { loader: loader, labels: labels, faction: faction, seed: seed, active: active, shown: picked != null ? picked : active, wing: wing };
    },

    drawStyleState(canvas, info, entry, index) {
        const ctx = canvas.getContext("2d");
        const loader = info.loader;
        const aspect = info.wing ? 1.4 : 1.1;
        const boxW = canvas.width - 4, boxH = canvas.height - 4;
        const w = Math.min(boxW, boxH * aspect), h = Math.min(boxH, boxW / aspect);
        const x = 2 + (boxW - w) / 2, y = 2 + (boxH - h) / 2;
        const cell = loader._shipVoxelCell, anchor = loader._shipVoxelAnchor;
        loader._shipVoxelCell = Math.max(1, Math.round(canvas.width / AG_AREA_GRID));
        loader._noAreaArt = true;
        try {
            if (info.wing) loader.renderProceduralWing(ctx, { id: "wingRight" }, x, y, w, h, null, 0, info.faction, info.seed, index, null, 0, 1, 1);
            else loader.renderProceduralBodyBand(ctx, { id: entry.area }, x, y, w, h, null, 0, info.faction, info.seed, index, 1, 1);
        } finally {
            loader._noAreaArt = false;
            loader._shipVoxelCell = cell;
            loader._shipVoxelAnchor = anchor;
        }
    },

    /** The profile's whole hull in neutral gray; only the entry's area wears the faction colour. */
    drawShipWithArea(entry, size, render, solo) {
        const info = this.styleStatesInfo(entry);
        if (!info) return null;
        const mine = this.libraryEntriesForType().filter((e) => e.kitId === entry.kitId && e.faction === entry.faction);
        const byArea = {};
        mine.forEach((e) => { byArea[e.area] = e; });
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        const u = size / 96;
        const loader = info.loader;
        // [area, side, x, y, w, h] on a 96 grid; drawn back to front.
        [["wing", "wingLeft", 0, 36, 36, 34], ["wing", "wingRight", 60, 36, 36, 34],
            ["back", "back", 33, 60, 30, 28], ["center", "center", 31, 33, 34, 31], ["front", "front", 33, 6, 30, 30]
        ].forEach(([area, side, x, y, w, h]) => {
            const part = byArea[area];
            const st = part && this.styleStatesInfo(part);
            if (!st || (solo && (area !== entry.area || side === "wingLeft"))) return;
            // A new render replaces the area: never resized, one render pixel = one voxel of the ship.
            if (render && area === entry.area) {
                const voxel = Math.max(1, Math.round(2 * u));
                const rw = render.width * voxel, rh = render.height * voxel;
                ctx.save();
                ctx.imageSmoothingEnabled = false;
                const rx = Math.round((x + w / 2) * u - rw / 2), ry = Math.round((y + h / 2) * u - rh / 2);
                const art = area === "wing" ? agWingOutward(render) : render;
                if (side === "wingLeft") { ctx.translate(rx + rw, ry); ctx.scale(-1, 1); ctx.drawImage(art, 0, 0, rw, rh); }
                else ctx.drawImage(art, rx, ry, rw, rh);
                ctx.restore();
                return;
            }
            const layer = document.createElement("canvas");
            layer.width = layer.height = size;
            const g = layer.getContext("2d");
            const cell = loader._shipVoxelCell, anchor = loader._shipVoxelAnchor;
            loader._shipVoxelCell = Math.max(1, Math.round(2 * u));
            loader._noAreaArt = true;
            try {
                if (area === "wing") loader.renderProceduralWing(g, { id: side }, x * u, y * u, w * u, h * u, null, 0, st.faction, st.seed, st.shown, null, 0, 1, 1);
                else loader.renderProceduralBodyBand(g, { id: area }, x * u, y * u, w * u, h * u, null, 0, st.faction, st.seed, st.shown, 1, 1);
            } finally {
                loader._noAreaArt = false;
                loader._shipVoxelCell = cell;
                loader._shipVoxelAnchor = anchor;
            }
            if (area !== entry.area) {
                const img = g.getImageData(0, 0, size, size), d = img.data;
                for (let i = 0; i < d.length; i += 4) {
                    d[i] = d[i + 1] = d[i + 2] = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * 0.7;
                }
                g.putImageData(img, 0, 0);
            }
            ctx.drawImage(layer, 0, 0);
        });
        if (!solo) return canvas;
        // Without the ship: cut out the half-size window around the area (same pixels, nothing resized).
        const centre = { front: [48, 21], center: [48, 48], back: [48, 74], wing: [78, 53] }[entry.area];
        const crop = document.createElement("canvas");
        crop.width = crop.height = size / 2;
        crop.getContext("2d").drawImage(canvas, Math.round(size / 4 - centre[0] * u), Math.round(size / 4 - centre[1] * u));
        return crop;
    },

    /** The row shows only the picked style (the one that gets rendered); a slider picks it while hovering. */
    addStyleStates(row, entry) {
        const info = this.styleStatesInfo(entry);
        if (!info) return;
        const strip = document.createElement("div");
        strip.className = "ag-style-states";
        const tile = document.createElement("canvas");
        tile.width = tile.height = 36;
        const range = document.createElement("input");
        range.type = "range";
        range.min = 0; range.max = info.labels.length - 1; range.step = 1; range.value = info.active;
        range.setAttribute("aria-label", "Default style in game");
        range.title = "Default style of this start profile in the game";
        const name = document.createElement("span");
        name.className = "ag-style-name";
        ["click", "pointerdown", "dblclick"].forEach((t) => range.addEventListener(t, (e) => e.stopPropagation()));
        range.addEventListener("input", () => this.setAreaDefault(entry, Number(range.value)));
        strip.append(tile, range, name);
        row.classList.add("ag-has-states");
        row.appendChild(strip);
        // Draw only once the row scrolls into reach.
        if (!this._styleObserver) {
            this._styleObserver = new IntersectionObserver((hits) => hits.forEach((hit) => {
                if (!hit.isIntersecting) return;
                this._styleObserver.unobserve(hit.target);
                if (hit.target._drawStates) hit.target._drawStates();
            }), { rootMargin: "200px" });
        }
        strip._drawStates = () => this.refreshStyleRow(entry, row);
        this.paintStyleName(strip, info);
        this._styleObserver.observe(strip);
    },

    paintStyleName(strip, info) {
        strip.querySelector(".ag-style-name").textContent = "DEFAULT " + info.labels[info.active];
        strip.querySelector("canvas").title = info.labels[info.shown] + (info.shown === info.active ? " (default)" : "");
        strip.querySelector("input").value = info.active;
    },

    refreshStyleRow(entry, host) {
        const row = host || (this.overlay && this.overlay.querySelector('#agList [data-id="' + entry.id + '"]'));
        const strip = row && row.querySelector(".ag-style-states");
        const info = strip && this.styleStatesInfo(entry);
        if (!info) return;
        const tile = strip.querySelector("canvas");
        tile.getContext("2d").clearRect(0, 0, tile.width, tile.height);
        tile.dataset.style = String(info.shown);
        try { this.drawStyleState(tile, info, entry, info.shown); this.drawSavedArea(tile, entry, info.shown); } catch (e) { /* a picture failing must not break the list */ }
        this.paintStyleName(strip, info);
    },

    /** Sets the default the game uses for this faction, start hull and area; null = built-in again. */
    storeAreaDefault(entry, index) {
        let all = {};
        try { all = JSON.parse(localStorage.getItem("vf_area_defaults_v1") || "{}") || {}; } catch (e) { all = {}; }
        const key = entry.faction + "|" + entry.kitShip + "|" + entry.area;
        if (index == null) delete all[key]; else all[key] = index;
        try { localStorage.setItem("vf_area_defaults_v1", JSON.stringify(all)); } catch (e) { /* ignore */ }
    },

    setAreaDefault(entry, index) {
        this.storeAreaDefault(entry, index);
        this.pickAreaStyle(entry, index);
    },

    pickAreaStyle(entry, index) {
        const sel = this.areaSelection();
        if (index !== this.areaStyleIndex(entry)) this.clearStaging();
        sel.styles[entry.id] = index;
        sel.id = entry.id;
        this.saveAreaSelection();
        this.refreshStyleRow(entry);
        if (this.selectedId === entry.id) { this.renderDetail(); this.refreshAreaPrompt(entry); }
        else this.selectLibraryEntry(entry);
    }
});


// ---- Hull areas: STYLE card (same look as the station settings) -----------------------------------------------------------
const AG_AREA_TRAITS_KEY = "vf_ag_area_traits_v1";
const AG_AREA_TRAITS = [
    { k: "plating", label: "PLATING", opts: ["smooth", "paneled", "riveted", "layered"], text: ["completely smooth seamless surface, no seams at all", "surface split into big square panels with deep dark seams", "big round bright rivets in rows all over the surface", "thick stacked armor slabs stepping over each other like scales"] },
    { k: "armor", label: "ARMOR", opts: ["light", "medium", "heavy"], text: ["very thin skeletal frame with big open gaps", "solid compact body with a thick outer rim", "extremely bulky massive block, very wide and fat, huge armor plates"] },
    { k: "detail", label: "DETAIL", opts: ["clean", "vents", "pipes", "antennas"], text: ["plain empty surface without any details", "several large black vent slits side by side", "thick bright pipes running along the whole part", "long thin antennas sticking far out of the outline"] },
    { k: "wear", label: "WEAR", opts: ["new", "used", "battered"], text: ["pristine bright clean metal", "many long dark scratches and stains", "heavily wrecked, big bite-shaped holes in the outline, mismatched patches"] }
];
/** What the shape names look like, for the render model. */
const AG_SHAPE_WORDS = {
    POINTED: "triangular pointed tip", BLUNT: "flat blunt rounded end", FORKED: "forked into two long prongs", NEEDLE: "very thin long needle spike",
    SHOVEL: "wide flat shovel blade", BULB: "round bulbous dome", STEPPED: "staircase stepped outline", ARROWHEAD: "arrowhead with backward barbs",
    SLAB: "plain rectangular slab", PANELED: "rectangle with panel bays", SLIM: "narrow slim bar", HOURGLASS: "hourglass with a pinched waist",
    BARREL: "round barrel bulging sideways", WEDGE: "wedge widening to one end", KEEL: "central keel ridge", RIBBED: "horizontal ribs",
    BLOCK: "square block", TAPER: "tapering narrower to the rear", SKIRT: "flared skirt at the rear", FLARE: "wide flaring exhaust bells",
    NOTCHED: "rear with deep notches", WAIST: "pinched middle", STUB: "short stubby end", FAN: "fan of spreading nozzles"
};
extendClass(AssetGenUI, {
    loadAreaTraits() {
        try { return JSON.parse(localStorage.getItem(AG_AREA_TRAITS_KEY) || "{}") || {}; } catch (e) { return {}; }
    },

    saveAreaTraits(entry, traits) {
        const all = this.loadAreaTraits();
        if (traits) all[entry.id] = traits; else delete all[entry.id];
        try { localStorage.setItem(AG_AREA_TRAITS_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
        this.refreshAreaPrompt(entry);
    },

    refreshAreaPrompt(entry) {
        const prompt = this.overlay && this.overlay.querySelector("#agPrompt");
        if (prompt) { prompt.value = this.composePrompt(entry); this._promptEdited = false; this._promptFor = entry.id; }
    },

    composeAreaPrompt(entry) {
        const info = this.styleStatesInfo(entry);
        const chosen = this.loadAreaTraits()[entry.id] || {};
        const extra = AG_AREA_TRAITS.filter((d) => chosen[d.k]).map((d) => d.text[d.opts.indexOf(chosen[d.k])]);
        const part = { front: "nose", center: "core fuselage", back: "aft engine section", wing: "wing" }[entry.area];
        const name = info ? info.labels[info.shown] : "";
        const shape = (entry.area !== "wing" && AG_SHAPE_WORDS[name]) || (name.toLowerCase() + " wing planform");
        const style = typeof factionShipStyles !== "undefined" && factionShipStyles.getFactionStyle(entry.faction);
        // The choices lead and are repeated: the model weighs the start most, and 18 px only keep big forms.
        const strong = extra.length ? extra.join(", ") + ". " : "";
        return "One detached spaceship " + part + " part, top-down view, " + shape + " silhouette. " + strong
            + (style && style.prompt ? "Design language: " + style.prompt + ". " : "")
            + (strong ? "Clearly exaggerated: " + strong : "")
            + "Only this single part, no complete ship, huge simple forms, strong contrast, solid magenta background #FF00FF, grayscale pixel art";
    },

    /** One stepped slider with a dropdown value; index 0 .. names.length - 1. */
    areaStyleField(label, names, value, onPick) {
        const field = document.createElement("div");
        field.className = "ag-field ag-field-range";
        const head = document.createElement("label");
        head.textContent = label;
        const out = document.createElement("select");
        out.className = "ag-trait-select";
        names.forEach((t, n) => { const o = document.createElement("option"); o.value = String(n); o.textContent = t; out.appendChild(o); });
        head.appendChild(out);
        const range = document.createElement("input");
        range.type = "range"; range.min = 0; range.max = names.length - 1; range.step = 1; range.value = value;
        range.setAttribute("aria-label", label);
        out.value = String(value);
        const commit = (v) => { range.value = v; out.value = v; onPick(Number(v)); };
        range.addEventListener("input", () => commit(range.value));
        out.addEventListener("change", () => commit(out.value));
        field.append(head, range);
        return field;
    },

    renderAreaStylePanel(entry, box) {
        box.innerHTML = "";
        const info = this.styleStatesInfo(entry);
        if (!info) return;
        const head = document.createElement("div");
        head.className = "ag-st-cap";
        head.textContent = entry.label;
        const group = document.createElement("div");
        group.className = "ag-station-group ag-station-design ag-look-grid";
        group.style.gridColumn = "1 / -1";
        const legend = document.createElement("b");
        legend.textContent = "DESIGN (changes the prompt — generate to apply)";
        group.appendChild(legend);
        // SHAPE is the same pick as the style tiles in the list.
        group.appendChild(this.areaStyleField("SHAPE", info.labels, info.shown, (n) => {
            if (n !== this.areaStyleIndex(entry)) this.clearStaging();
            this.areaSelection().styles[entry.id] = n;
            this.saveAreaSelection();
            this.refreshStyleRow(entry);
            this.renderAreaStatesCard(entry);
            this.drawCurrentPreview(entry);
            this.refreshAreaPrompt(entry);
        }));
        const KEEPS = [0, 25, 40, 55, 70, 85];
        group.appendChild(this.areaStyleField("KEEP SHAPE", KEEPS.map((k) => (k ? k + "%" : "free")), Math.max(0, KEEPS.indexOf(this.areaKeep(entry))), (n) => {
            const sel = this.areaSelection();
            sel.keep = sel.keep || {};
            sel.keep[entry.id] = KEEPS[n];
            this.saveAreaSelection();
        }));
        const chosen = Object.assign({}, this.loadAreaTraits()[entry.id]);
        AG_AREA_TRAITS.forEach((d) => {
            group.appendChild(this.areaStyleField(d.label, ["auto"].concat(d.opts), d.opts.indexOf(chosen[d.k]) + 1, (n) => {
                if (n) chosen[d.k] = d.opts[n - 1]; else delete chosen[d.k];
                this.saveAreaTraits(entry, chosen);
            }));
        });
        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "ag-st-btn";
        reset.textContent = "RESET";
        reset.addEventListener("click", () => {
            delete this.areaSelection().styles[entry.id];
            this.storeAreaDefault(entry, null);
            if (this.areaSelection().keep) delete this.areaSelection().keep[entry.id];
            this.saveAreaSelection();
            this.saveAreaTraits(entry, null);
            this.renderList();
            this.renderDetail();
        });
        box.append(head, group, reset);
    }
});


// ---- Hull areas: one preview container (ship before / with the new render), like the station renderer ----------------------
extendClass(AssetGenUI, {
    /** The staged render as the area sprite: key colour out, grid size, grays, faction colour. */
    areaSprite(img, factionId, mirror) {
        const full = document.createElement("canvas");
        full.width = img.naturalWidth;
        full.height = img.naturalHeight;
        full.getContext("2d").drawImage(img, 0, 0);
        agDropKey(full);
        const low = document.createElement("canvas");
        low.width = low.height = AG_AREA_GRID;
        const g = low.getContext("2d");
        g.imageSmoothingEnabled = false;
        g.drawImage(full, 0, 0, AG_AREA_GRID, AG_AREA_GRID);   // a new render already has this size
        agAreaGrays(low);
        agFactionTint(low, factionId);
        if (mirror) agMirrorHalf(low);
        return low;
    },

    drawAreaStage(box, entry) {
        if (!this._areaView) {
            let saved = null;
            try { saved = JSON.parse(localStorage.getItem("vf_ag_area_view_v1") || "null"); } catch (e) { saved = null; }
            this._areaView = Object.assign({ compare: "side", ship: true, split: 50 }, saved || {}, { z: 0, x: 0, y: 0 });
        }
        const v = this._areaView;
        const remember = () => { try { localStorage.setItem("vf_ag_area_view_v1", JSON.stringify({ compare: v.compare, ship: v.ship, split: v.split })); } catch (e) { /* ignore */ } };
        const redraw = () => { v.z = 0; v.x = 0; v.y = 0; remember(); box.innerHTML = ""; this.drawAreaStage(box, entry); };
        if (v.id !== entry.id) { v.id = entry.id; v.z = 0; v.x = 0; v.y = 0; }
        const staged = !!this.previewDataUrl;
        const el = (tag, cls, text) => {
            const n = document.createElement(tag);
            n.className = cls;
            if (text) n.textContent = text;
            return n;
        };
        const root = el("div", "ag-st ag-area-st");
        const bar = el("div", "ag-st-bar");
        const view = el("div", "ag-st-view");
        view.title = "Wheel down: zoom in · wheel up: zoom out · drag: move · double-click: reset";
        if (staged) {
            [["side", "SIDE BY SIDE"], ["slider", "SLIDER"], ["stack", "TOP / BOTTOM"], ["result", "ONLY RESULT"]].forEach(([compare, label]) => {
                const btn = el("button", "ag-st-btn" + (v.compare === compare ? " is-on" : ""), label);
                btn.type = "button";
                btn.addEventListener("click", () => { v.compare = compare; redraw(); });
                bar.appendChild(btn);
            });
        }
        const shipBtn = el("button", "ag-st-btn ag-st-first" + (v.ship ? " is-on" : ""), "SHIP");
        shipBtn.type = "button";
        shipBtn.title = "Show the area on the ship or on its own";
        shipBtn.setAttribute("aria-pressed", v.ship ? "true" : "false");
        shipBtn.addEventListener("click", () => { v.ship = !v.ship; redraw(); });
        bar.appendChild(shipBtn);
        const stacked = staged && v.compare === "stack";
        const sideBySide = staged && v.compare === "side";
        const onlyResult = staged && v.compare === "result";
        const before = el("div", "ag-st-layer"), after = el("div", "ag-st-layer");
        view.append(before, after);
        const SIZE = v.ship ? 96 : 48;
        const place = () => {
            // Whole zoom factors only, so every pixel stays square and equal.
            const w = sideBySide ? view.clientWidth / 2 : view.clientWidth;
            const h = stacked ? view.clientHeight / 2 : view.clientHeight;
            const fit = Math.max(1, Math.floor(Math.min(w - 12, h - 12) / SIZE));
            const z = v.z || fit;
            view.querySelectorAll("canvas").forEach((c) => {
                agCanvasSize(c, SIZE * z);
                c.style.transform = "translate(-50%, -50%) translate(" + Math.round(v.x) + "px," + Math.round(v.y) + "px)";
            });
            return z;
        };
        const show = (layer, canvas) => {
            if (!canvas) return;
            canvas.className = "ag-area-ship";
            const old = layer.querySelector("canvas");
            if (old) old.remove();
            layer.appendChild(canvas);
            place();
        };
        show(before, this.drawShipWithArea(entry, 96, null, !v.ship));
        // An accepted render is the current state of this area (switch SAVED off to see the built-in shape).
        const savedImg = new Image();
        savedImg.onload = () => {
            if (!root.isConnected) return;
            const btn = el("button", "ag-st-btn" + (v.builtin ? "" : " is-on"), "SAVED");
            btn.type = "button";
            btn.title = "Show the saved picture or the built-in shape";
            btn.addEventListener("click", () => { v.builtin = !v.builtin; redraw(); });
            shipBtn.after(btn);
            if (!v.builtin) show(before, this.drawShipWithArea(entry, 96, this.areaSprite(savedImg, entry.faction, entry.area !== "wing"), !v.ship));
        };
        const shownStyle = this.areaStyleIndex(entry);
        if (this.hasSavedStyle(entry, shownStyle)) savedImg.src = this.areaPath(entry, shownStyle) + "?v=" + Date.now();
        let line = null;
        const split = () => {
            if (!line) return;
            before.style.clipPath = "inset(0 0 " + (100 - v.split) + "% 0)";
            after.style.clipPath = "inset(" + v.split + "% 0 0 0)";
            line.style.top = v.split + "%";
        };
        if (staged) {
            const img = new Image();
            img.onload = () => show(after, this.drawShipWithArea(entry, 96, this.areaSprite(img, entry.faction, entry.area !== "wing"), !v.ship));
            img.src = this.previewDataUrl;
        }
        if (stacked || sideBySide) {
            view.classList.add(stacked ? "is-stacked" : "is-side");
            before.appendChild(el("span", "ag-st-tag is-corner", "BEFORE"));
            after.appendChild(el("span", "ag-st-tag is-corner", "NEW"));
        } else if (onlyResult) {
            before.style.visibility = "hidden";
        } else if (staged) {
            line = el("div", "ag-st-split");
            line.append(el("span", "ag-st-tag is-before", "BEFORE ▲"), el("span", "ag-st-tag is-after", "NEW ▼"));
            view.appendChild(line);
            split();
        }
        view.addEventListener("wheel", (e) => {
            e.preventDefault();
            v.z = Math.max(1, Math.min(24, place() + (e.deltaY > 0 ? 1 : -1)));
            place();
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
                } else { v.x = ev.clientX - x0; v.y = ev.clientY - y0; place(); }
            };
            const up = () => { if (onLine) remember(); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
            window.addEventListener("pointermove", mv);
            window.addEventListener("pointerup", up);
        });
        view.addEventListener("dblclick", () => { v.z = 0; v.x = 0; v.y = 0; place(); });
        root.append(bar, view);
        box.appendChild(root);
        requestAnimationFrame(place);
    }
});


// ---- Hull areas: running render (morphing hologram that denoises into the new area), like the station renderer ------------
const AG_AREA_CENTRES = { front: [48, 21], center: [48, 48], back: [48, 74], wing: [78, 53] };   // on the 96 ship grid
extendClass(AssetGenUI, {
    /** A denoise frame as area picture (48 grid): background cut away, one render pixel = one ship voxel. */
    areaFrame(img, wing) {
        const low = document.createElement("canvas");
        low.width = low.height = AG_AREA_GRID;
        const g = low.getContext("2d");
        g.drawImage(img, 0, 0, AG_AREA_GRID, AG_AREA_GRID);
        agDropKey(low);
        const data = g.getImageData(0, 0, AG_AREA_GRID, AG_AREA_GRID), d = data.data, n = AG_AREA_GRID;
        const corners = [0, n - 1, n * (n - 1), n * n - 1].map((p) => p * 4);
        const bg = [0, 1, 2].map((c) => corners.reduce((sum, i) => sum + d[i + c], 0) / 4);
        for (let i = 0; i < d.length; i += 4) {
            if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) < 60) d[i + 3] = 0;
        }
        g.putImageData(data, 0, 0);
        const out = document.createElement("canvas");
        out.width = out.height = 48;
        const o = out.getContext("2d");
        o.imageSmoothingEnabled = false;
        if (!wing) agMirrorHalf(low);
        o.drawImage(wing ? agWingOutward(low) : low, 24 - n, 24 - n, n * 2, n * 2);
        return out;
    },

    /** Re-render: morph from the current result (staged, else the last one of this entry) instead of the built-in shape. */
    startAreaLiveFromResult(live) {
        const url = this.previewDataUrl || (this.areaSelection().results || {})[this.areaPath(live.entry, this.areaStyleIndex(live.entry))];
        if (!url) return;
        const img = new Image();
        img.onload = () => {
            let sprite = this.areaSprite(img, live.entry.faction, live.entry.area !== "wing");
            if (live.entry.area === "wing") sprite = agWingOutward(sprite);
            const out = document.createElement("canvas");
            out.width = out.height = 48;
            const g = out.getContext("2d");
            g.imageSmoothingEnabled = false;
            g.drawImage(sprite, 24 - sprite.width, 24 - sprite.height, sprite.width * 2, sprite.height * 2);
            live.result = out;
        };
        img.src = url;
    },

    /** The shown style of an area entry (the picked tile, else the profile's default). */
    areaStyleIndex(entry) {
        const info = this.styleStatesInfo(entry);
        return info ? info.shown : 0;
    },

    /** Every style of an area has its own picture file. */
    areaPath(entry, index) {
        return entry.targetPath.replace(/\.png$/, "-s" + index + ".png");
    },

    hasSavedStyle(entry, index) {
        return !!(this.areaSelection().saved || {})[this.areaPath(entry, index)];
    },

    markStyleSaved(path) {
        const sel = this.areaSelection();
        sel.saved = sel.saved || {};
        sel.saved[path] = 1;
        this.saveAreaSelection();
        this._areaBust = Date.now();
        delete this.areaPending()[path];
        this.syncAreaArt();
    },

    /** Tell the game which pictures replace which hull styles (all saved renders). */
    syncAreaArt() {
        const saved = this.areaSelection().saved || {};
        const all = {};
        const registry = typeof assetGenRegistry !== "undefined" && assetGenRegistry.listShipSegments ? assetGenRegistry.listShipSegments() : this.libraryEntriesForType();
        registry.filter((e) => e.kitId).forEach((e) => {
            Object.keys(saved).forEach((path) => {
                const m = /-s(\d+)\.png$/.exec(path);
                if (m && this.areaPath(e, Number(m[1])) === path) all[e.faction + "|" + e.kitShip + "|" + e.area + "|" + m[1]] = path;
            });
        });
        try { localStorage.setItem("vf_area_art_v1", JSON.stringify(all)); } catch (err) { /* ignore */ }
        const loader = typeof graphicsManager !== "undefined" && graphicsManager.shipAssetLoader;
        if (loader && loader.reloadAreaArt) loader.reloadAreaArt(this._areaBust || Date.now());
    },

    /** Rendered but not yet saved styles: path -> { entry, index, stagingId, dataUrl }. */
    areaPending() {
        return this._areaPending || (this._areaPending = {});
    },

    async saveAllAreaChanges() {
        if (this.busy) return;
        const list = Object.values(this.areaPending());
        if (!list.length) return;
        this.busy = true;
        let ok = 0;
        let error = "";
        try {
            for (const item of list) {
                this.setStatus("Saving " + (ok + 1) + "/" + list.length + "…");
                try {
                    this._areaStagedPath = this.areaPath(item.entry, item.index);
                    await this.acceptStaged(item.entry, item.stagingId);
                    ok += 1;
                } catch (e) { error = String((e && e.message) || e); }
            }
            this.clearStaging();
            this.renderList();
            this.renderDetail();
            this.setStatus("Saved " + ok + "/" + list.length + (error ? " · " + error : ""));
        } finally {
            this.busy = false;
        }
    },

    /** Render one style and apply it right away: saved and worn by this start profile in the game. */
    async quickRenderArea(entry, index) {
        if (this.busy) { this.setStatus("A render is already running."); return; }
        this.pickAreaStyle(entry, index);
        this.clearStaging();
        await this.onGenerate();
        if (!this.stagingId || this._areaStagedPath !== this.areaPath(entry, index)) return;   // failed: the status says why
        this.busy = true;
        try {
            this.storeAreaDefault(entry, index);
            await this.acceptStaged(entry, this.stagingId);
            this.clearStaging();
            this.renderList();
            this.renderDetail();
            this.setStatus("Applied · " + entry.label + " · " + this.styleStatesInfo(entry).labels[index]);
        } catch (e) {
            this.setStatus(String((e && e.message) || e));
        } finally {
            this.busy = false;
        }
    },

    /** An accepted render replaces the built-in shape of exactly this style. */
    drawSavedArea(canvas, entry, index) {
        const pending = this.areaPending()[this.areaPath(entry, index)];
        if (!pending && !this.hasSavedStyle(entry, index)) return;
        const img = new Image();
        img.onload = () => {
            let sprite = this.areaSprite(img, entry.faction, entry.area !== "wing");
            if (entry.area === "wing") sprite = agWingOutward(sprite);
            const z = Math.max(1, Math.floor(canvas.width / sprite.width));
            const ctx = canvas.getContext("2d");
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingEnabled = false;
            const px = sprite.width * z;
            ctx.drawImage(sprite, (canvas.width - px) / 2, (canvas.height - px) / 2, px, px);
        };
        img.src = pending ? pending.dataUrl : this.areaPath(entry, index) + "?v=" + (this._areaBust || (this._areaBust = Date.now()));
    },

    /** The picked style as render reference: large, gray, on the key colour. */
    areaReference(entry) {
        const info = this.styleStatesInfo(entry);
        if (!info) return null;
        const part = document.createElement("canvas");
        part.width = part.height = 36;
        this.drawStyleState(part, info, entry, info.shown);
        agAreaGrays(part);
        const out = document.createElement("canvas");
        out.width = out.height = 512;
        const g = out.getContext("2d");
        g.fillStyle = "#FF00FF";
        g.fillRect(0, 0, 512, 512);
        g.imageSmoothingEnabled = false;
        g.drawImage(part, 40, 40, 432, 432);
        return out.toDataURL("image/png");
    },

    /** How closely the render follows the picked shape (percent). */
    areaKeep(entry) {
        const v = (this.areaSelection().keep || {})[entry.id];
        return v == null ? 55 : v;
    },

    /** STATES card: every style of the selected area; click = pick (that one gets rendered). */
    renderAreaStatesCard(entry) {
        const card = this.overlay && this.overlay.querySelector("#agAreaStatesCard");
        if (!card) return;
        const info = entry && this.styleStatesInfo(entry);
        card.hidden = !info;
        if (!info) return;
        if (!this._areaArtSynced) { this._areaArtSynced = true; this.syncAreaArt(); }   // renders saved before the game knew them
        const box = card.querySelector("#agAreaStates");
        box.innerHTML = "";
        const checked = this.checkedStyles(entry);
        const bar = document.createElement("div");
        bar.className = "ag-area-bar";
        const button = (text, cls, onClick) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "ag-st-btn" + (cls ? " " + cls : "");
            b.textContent = text;
            b.addEventListener("click", onClick);
            bar.appendChild(b);
            return b;
        };
        // Cancel / clear left, the render actions right.
        button("CLEAR", "", () => { checked.clear(); this.renderAreaStatesCard(entry); });
        button("SELECT ALL", "", () => { info.labels.forEach((l, i) => checked.add(i)); this.renderAreaStatesCard(entry); });
        const selected = button("", "ag-st-first", () => this.renderAreaStyles(entry, [...checked].sort((x, y) => x - y)));
        const syncSelected = () => { selected.textContent = "RENDER SELECTED · " + checked.size; selected.disabled = !checked.size; };
        syncSelected();
        button("RENDER ALL · " + info.labels.length, "", () => this.renderAreaStyles(entry, info.labels.map((l, i) => i)));
        const unsaved = Object.keys(this.areaPending()).length;
        const saveAll = button("SAVE ALL CHANGES" + (unsaved ? " · " + unsaved : ""), unsaved ? "is-on" : "", () => this.saveAllAreaChanges());
        saveAll.disabled = !unsaved;
        box.appendChild(bar);
        info.labels.forEach((label, index) => {
            const tile = document.createElement("div");
            tile.className = "ag-area-state" + (index === info.shown ? " is-selected" : "") + (index === info.active ? " is-default" : "");
            tile.dataset.style = String(index);
            if (this.areaPending()[this.areaPath(entry, index)]) tile.classList.add("is-unsaved");
            tile.title = (this.areaPending()[this.areaPath(entry, index)] ? "UNSAVED · " : "") + label + (index === info.active ? " (default)" : "") + (this.hasSavedStyle(entry, index) ? " · saved render" : "");
            const check = document.createElement("input");
            check.type = "checkbox";
            check.checked = checked.has(index);
            check.setAttribute("aria-label", "Select " + label);
            check.addEventListener("click", (e) => e.stopPropagation());
            check.addEventListener("change", () => { if (check.checked) checked.add(index); else checked.delete(index); syncSelected(); });
            const quick = document.createElement("button");
            quick.type = "button";
            quick.className = "ag-area-quick";
            quick.textContent = "\u25B6";
            quick.title = "Quick render " + label;
            quick.setAttribute("aria-label", "Quick render " + label);
            quick.addEventListener("click", (e) => {
                e.stopPropagation();
                this.quickRenderArea(entry, index);
            });
            const pick = document.createElement("button");
            pick.type = "button";
            pick.className = "ag-area-pick";
            pick.setAttribute("aria-pressed", index === info.shown ? "true" : "false");
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 72;
            const name = document.createElement("span");
            name.textContent = label;
            pick.append(canvas, name);
            tile.append(check, quick, pick);
            try { this.drawStyleState(canvas, info, entry, index); this.drawSavedArea(canvas, entry, index); } catch (e) { /* tile stays empty */ }
            tile.addEventListener("click", () => this.pickAreaStyle(entry, index));
            box.appendChild(tile);
        });
    },

    checkedStyles(entry) {
        const all = this._areaChecked || (this._areaChecked = {});
        return all[entry.id] || (all[entry.id] = new Set());
    },

    /** Render several styles one after the other; the results wait for SAVE ALL CHANGES. */
    async renderAreaStyles(entry, indices) {
        if (this.busy || !indices.length) return;
        this.busy = true;
        this.beginCancelable();
        let ok = 0, fail = 0;
        let stop = null;
        try {
            for (let i = 0; i < indices.length && !this.cancelRequested; i++) {
                const index = indices[i];
                this.clearStaging();
                this.areaSelection().styles[entry.id] = index;
                this.saveAreaSelection();
                this.refreshStyleRow(entry);
                this.renderDetail();
                this.refreshAreaPrompt(entry);
                this.setStatus("Generating " + (i + 1) + "/" + indices.length + " · " + entry.label + " · " + this.styleStatesInfo(entry).labels[index]);
                try {
                    const opts = this.buildGenerateOptions(entry, this.composePrompt(entry));
                    if (this._abort) opts.signal = this._abort.signal;
                    stop = this.startDenoisePreview();
                    const result = await assetGenClient.generate(entry, opts);
                    stop(); stop = null;
                    this._areaStagedPath = this.areaPath(entry, index);
                    this.areaPending()[this._areaStagedPath] = { entry: entry, index: index, stagingId: result.stagingId, dataUrl: result.previewDataUrl };
                    const sel = this.areaSelection();
                    sel.results = sel.results || {};
                    sel.results[this._areaStagedPath] = result.previewDataUrl;
                    this.saveAreaSelection();
                    ok += 1;
                } catch (err) {
                    if (stop) { stop(); stop = null; }
                    if (this.cancelRequested) break;
                    fail += 1;
                    this.setStatus("Failed · " + String((err && err.message) || err));
                }
            }
            this.clearStaging();
            this.refreshStyleRow(entry);
            this.renderDetail();
            this.setStatus((this.cancelRequested ? "Batch STOPPED · " : "Batch done · ") + "rendered " + ok + (fail ? " · fail " + fail : "") + (ok ? " · SAVE ALL CHANGES to apply" : ""));
            this.renderAreaStatesCard(entry);
        } finally {
            if (stop) stop();
            this.endCancelable();
            this.busy = false;
        }
    },

    paintAreaLive() {
        const view = this.overlay && this.overlay.querySelector("#agCurrent .ag-area-st .ag-st-view");
        if (!view) return;
        let layer = view.querySelector(".ag-area-live");
        const live = this._areaLive, v = this._areaView;
        if (!live || !v || live.entry.id !== v.id) {
            if (layer) layer.remove();
            view.classList.remove("is-area-rendering");
            return;
        }
        const entry = live.entry;
        if (!live.start) {
            live.start = this.drawShipWithArea(entry, 96, null, true);
            const empty = document.createElement("canvas");
            empty.width = empty.height = 1;
            live.hull = this.drawShipWithArea(entry, 96, empty);   // the ship without this area
        }
        if (!layer) {
            layer = document.createElement("div");
            layer.className = "ag-st-layer ag-area-live";
            const c = document.createElement("canvas");
            c.className = "ag-area-ship";
            layer.appendChild(c);
            view.appendChild(layer);
        }
        view.classList.add("is-area-rendering");
        const canvas = layer.firstChild;
        const size = v.ship ? 96 : 48;
        if (canvas.width !== size) canvas.width = canvas.height = size;
        live.shown = live.shown === undefined ? live.noise : live.shown + (live.noise - live.shown) * 0.15;
        const morph = this._areaMorph || (this._areaMorph = document.createElement("canvas"));
        morph.width = morph.height = 48;
        const base = live.result || live.start;
        const to = live.frame || base;
        const from = live.last || base;
        const t = live.frame ? Math.min(1, (Date.now() - live.since) / 900) : 1;
        const style = factionShipStyles.getFactionStyle(entry.faction);
        this.paintStationMorph(morph, from, to, t * t * (3 - 2 * t), Math.min(1, live.shown / 0.45), entry.faction, 48, style.hull);
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, size, size);
        if (v.ship) {
            const [cx, cy] = AG_AREA_CENTRES[entry.area];
            ctx.drawImage(live.hull, 0, 0);
            ctx.drawImage(morph, cx - 24, cy - 24);
            if (entry.area === "wing") { ctx.save(); ctx.translate(96, 0); ctx.scale(-1, 1); ctx.drawImage(morph, cx - 24, cy - 24); ctx.restore(); }
        } else {
            ctx.drawImage(morph, 0, 0);
        }
        const z = Math.max(1, Math.floor(Math.min(view.clientWidth - 12, view.clientHeight - 12) / size));
        agCanvasSize(canvas, size * z);
        canvas.style.transform = "translate(-50%, -50%)";
    }
});
