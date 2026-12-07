"use strict";

// AssetGenUI portrait batch (reference image → Flux → assets/factions/*/portraits/).
extendClass(AssetGenUI, {
    syncEditorTitle() {
        if (!this.overlay) return;
        const title = this.overlay.querySelector(".ag-title");
        if (!title) return;
        const face = this.isPortraitLibrary && this.isPortraitLibrary();
        title.textContent = "GRAFIKREN · FLUX + COMFYUI" + (face ? " · FACES" : "");
        this.updateHintPorts && this.updateHintPorts();
    },

    loadPortraitBgv() {
        try {
            const n = parseInt(localStorage.getItem("vf_asset_gen_portrait_bgv_v1"), 10);
            if (Number.isFinite(n) && n >= 0) return n % 32;
        } catch (e) { /* ignore */ }
        return 0;
    },

    savePortraitBgv() {
        try {
            localStorage.setItem("vf_asset_gen_portrait_bgv_v1", String(this.portraitBgv | 0));
        } catch (e) { /* ignore */ }
    },

    loadPortraitBga() {
        try {
            const n = parseInt(localStorage.getItem("vf_asset_gen_portrait_bga_v1"), 10);
            if (Number.isFinite(n) && n >= 0) return n % 5;
        } catch (e) { /* ignore */ }
        return 2;
    },

    savePortraitBga() {
        try {
            localStorage.setItem("vf_asset_gen_portrait_bga_v1", String(this.portraitBga | 0));
        } catch (e) { /* ignore */ }
    },

    setPortraitBgv(v) {
        const n = (typeof heroPortrait !== "undefined" && heroPortrait.OPTIONS && heroPortrait.OPTIONS.bgv)
            ? heroPortrait.OPTIONS.bgv
            : 32;
        this.portraitBgv = ((v | 0) % n + n) % n;
        this.savePortraitBgv();
        this.syncPortraitBgvChrome();
        if (this.isPortraitLibrary && this.isPortraitLibrary()) {
            this.renderList();
            this.renderDetail();
        }
    },

    setPortraitBga(v) {
        const n = (typeof heroPortrait !== "undefined" && heroPortrait.OPTIONS && heroPortrait.OPTIONS.bga)
            ? heroPortrait.OPTIONS.bga
            : 5;
        this.portraitBga = ((v | 0) % n + n) % n;
        this.savePortraitBga();
        this.syncPortraitBgvChrome();
        if (this.isPortraitLibrary && this.isPortraitLibrary()) {
            this.renderDetail();
        }
    },

    syncPortraitBgvChrome() {
        if (!this.overlay) return;
        const sl = this.overlay.querySelector("#agPortraitBgv");
        const val = this.overlay.querySelector("#agPortraitBgvVal");
        const bgaSl = this.overlay.querySelector("#agPortraitBga");
        const bgaVal = this.overlay.querySelector("#agPortraitBgaVal");
        const n = (typeof heroPortrait !== "undefined" && heroPortrait.OPTIONS && heroPortrait.OPTIONS.bgv)
            ? heroPortrait.OPTIONS.bgv
            : 32;
        if (sl) {
            sl.max = String(n - 1);
            if (Number(sl.value) !== (this.portraitBgv | 0)) sl.value = String(this.portraitBgv | 0);
        }
        if (val) {
            val.textContent = String((this.portraitBgv | 0) + 1).padStart(2, "0") + " / " + n;
        }
        const bn = (typeof heroPortrait !== "undefined" && heroPortrait.OPTIONS && heroPortrait.OPTIONS.bga)
            ? heroPortrait.OPTIONS.bga
            : 5;
        if (bgaSl) {
            bgaSl.max = String(bn - 1);
            if (Number(bgaSl.value) !== (this.portraitBga | 0)) bgaSl.value = String(this.portraitBga | 0);
        }
        if (bgaVal) {
            const names = (typeof heroPortrait !== "undefined" && heroPortrait.NAMES && heroPortrait.NAMES.bga)
                ? heroPortrait.NAMES.bga
                : ["OFF", "SLOW", "NORMAL", "FAST", "TURBO"];
            bgaVal.textContent = names[this.portraitBga | 0] || String(this.portraitBga | 0);
        }
    },

    syncPortraitChrome() {
        if (!this.overlay) return;
        const chrome = this.overlay.querySelector("#agPortraitChrome");
        if (!chrome) return;
        const on = this.isPortraitLibrary && this.isPortraitLibrary();
        chrome.hidden = !on;
        this.overlay.classList.toggle("is-portraits", !!on);
        this.syncEditorTitle();
        // The faction tabs also filter the BACKDROPS list; hidden for every other type.
        const tabs = this.overlay.querySelector("#agPortraitFactionTabs");
        if (tabs) {
            tabs.hidden = !(on || this.typeId === "backdrop");
            if (!tabs.hidden && !on) this.renderPortraitFactionTabs();
        }
        if (!on) return;
        this.renderPortraitFactionTabs();
        this.renderPortraitReferencePreview();
        this.syncPortraitBgvChrome();
        this.applyCollapsedSections();
    },

    loadCollapsedSections() {
        try {
            const raw = localStorage.getItem("vf_asset_gen_collapsed_v2");
            if (raw) return JSON.parse(raw) || {};
        } catch (e) { /* ignore */ }
        // First run: reference + backdrop start collapsed so the portrait list gets the room.
        return { look: true, light: true, backdrop: true };
    },

    saveCollapsedSections() {
        try {
            localStorage.setItem("vf_asset_gen_collapsed_v2", JSON.stringify(this.collapsedSections || {}));
        } catch (e) { /* ignore */ }
    },

    toggleCardCollapse(name) {
        if (!name) return;
        const collapsed = Object.assign({}, this.collapsedSections || {});
        collapsed[name] = !collapsed[name];
        this.collapsedSections = collapsed;
        this.saveCollapsedSections();
        this.applyCollapsedSections();
    },

    applyCollapsedSections() {
        if (!this.overlay) return;
        const collapsed = this.collapsedSections || {};
        this.overlay.querySelectorAll(".ag-card[data-section]").forEach((card) => {
            const name = card.dataset.section;
            const on = name !== "actions" && !!collapsed[name];   // ACTIONS is always open
            card.classList.toggle("is-collapsed", on);
            const header = card.querySelector(".ag-card-header");
            if (header) header.setAttribute("aria-expanded", on ? "false" : "true");
        });
    },

    renderPortraitFactionTabs() {
        const host = this.overlay && this.overlay.querySelector("#agPortraitFactionTabs");
        if (!host) return;
        host.innerHTML = "";
        const cats = ["all"].concat(this.factionIds());
        cats.forEach((cat) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.dataset.category = cat;
            if (cat === (this.factionCategory || "all")) btn.classList.add("ag-on");
            const label = cat === "all" ? "ALL" : this.factionLabel(cat);
            // iconRenderer directly: profileSelectionManager is lazy-loaded and may not exist here.
            const emblem = (cat !== "all" && typeof iconRenderer !== "undefined" && iconRenderer.imgHtml)
                ? iconRenderer.imgHtml("faction" + cat.charAt(0).toUpperCase() + cat.slice(1), 24, "ag-fac-img", this.factionColor(cat) || undefined, false) : "";
            if (emblem) {
                btn.innerHTML = '<span class="ag-fac-ico">' + emblem + "</span>";
                btn.title = label;
                btn.setAttribute("aria-label", label);
            } else {
                btn.textContent = label;
            }
            const color = cat !== "all" ? this.factionColor(cat) : null;
            if (color) {
                btn.style.setProperty("--ag-faction-color", color);
                btn.style.borderColor = color;
                btn.style.color = color;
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

    filteredPortraitEntries() {
        const all = (typeof assetGenRegistry !== "undefined" && assetGenRegistry.listPortraits)
            ? assetGenRegistry.listPortraits()
            : [];
        const cat = this.factionCategory || "all";
        if (cat === "all") return all;
        return all.filter((e) => e.faction === cat);
    },

    renderPortraitReferencePreview() {
        const box = this.overlay && this.overlay.querySelector("#agPortraitRefPreview");
        if (!box) return;
        box.innerHTML = "";
        if (!this.portraitReferenceDataUrl) {
            box.textContent = "(none)";
            return;
        }
        const img = document.createElement("img");
        img.alt = "Portrait reference";
        img.src = this.portraitReferenceDataUrl;
        box.appendChild(img);
    },

    onPortraitReferenceFile(input) {
        const file = input && input.files && input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            this.portraitReferenceDataUrl = String(reader.result || "");
            this.renderPortraitReferencePreview();
            this.setStatus("Reference loaded · GENERATE ALL to replace portraits");
        };
        reader.onerror = () => this.setStatus("Failed to read reference image");
        reader.readAsDataURL(file);
    },

    async onPortraitReferenceUrl(input, button) {
        const url = String((input && input.value) || "").trim();
        if (!url) {
            this.setStatus("Paste an image URL first");
            return;
        }
        if (button && button.disabled) return;
        const prevLabel = button ? button.textContent : null;
        if (button) {
            button.disabled = true;
            button.textContent = "LOADING…";
        }
        if (input) input.disabled = true;
        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error("HTTP " + res.status);
            const blob = await res.blob();
            if (!blob.type || blob.type.indexOf("image/") !== 0) {
                throw new Error("Not an image (" + (blob.type || "unknown type") + ")");
            }
            const dataUrl = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result || ""));
                reader.onerror = () => reject(reader.error || new Error("Failed to read image"));
                reader.readAsDataURL(blob);
            });
            this.portraitReferenceDataUrl = dataUrl;
            this.renderPortraitReferencePreview();
            this.setStatus("Reference loaded from URL · GENERATE ALL to replace portraits");
        } catch (e) {
            this.setStatus("Could not load that URL (CORS or network) — try LOAD EXAMPLE / download it locally instead.");
        } finally {
            if (button) {
                button.disabled = false;
                button.textContent = prevLabel || "LOAD LINK";
            }
            if (input) input.disabled = false;
        }
    },

    clearPortraitReference() {
        this.portraitReferenceDataUrl = null;
        const input = this.overlay && this.overlay.querySelector("#agPortraitRefFile");
        if (input) input.value = "";
        this.renderPortraitReferencePreview();
        this.setStatus("Reference cleared");
    },

    requirePortraitReference() {
        // A reference image is optional: without one the bridge renders plain text-to-image.
        return true;
    },

    async onGenerateAllPortraits() {
        if (!this.isPortraitLibrary() || this.busy) return;
        if (!this.requirePortraitReference()) return;
        let list = this.checkedEntries();
        if (!list.length) list = this.visibleLibraryEntries();
        if (!list.length) {
            this.setStatus("No portraits to generate.");
            return;
        }
        this.checkedIds = new Set(list.map((e) => e.id));
        const prevAuto = this.renderSettings.autoAcceptBatch;
        this.renderSettings.autoAcceptBatch = true;
        try {
            await this.onGenerateChecked();
        } finally {
            this.renderSettings.autoAcceptBatch = prevAuto;
        }
        if (typeof factionPacks !== "undefined" && factionPacks.reload) {
            await factionPacks.reload();
        }
        if (typeof voxelPortrait !== "undefined" && voxelPortrait.invalidatePainted) {
            voxelPortrait.invalidatePainted();
        }
    },
});

// ---- LOOK: faction-typical options that rewrite the portrait prompt --------------------------------------------------
const PORTRAIT_GLOWS = ["magenta", "violet", "cyan", "red", "green", "amber", "orange", "lime", "blue", "white"];
const PORTRAIT_GENDER = { k: "gender", label: "GENDER", opts: ["male", "female"], strip: [/,\s*(fe)?male(?=,)/g, /,\s*very (masculine|feminine)(, (broad-shouldered|slender|heavy-set, thick neck))?/g, /,\s*(broad-shouldered|slender)(?=,)/g, /,\s*soft feminine form with flowing tendrils/g] };
const PORTRAIT_BUILD = { k: "build", label: "BUILD", opts: ["broad, masculine", "slender, feminine", "bookish, slim", "heavy-set, thick neck"], strip: [/,\s*(bookish, slim|heavy-set, thick neck|broad-shouldered)(?=,)/g] };
const PORTRAIT_GLOW = { k: "glow", label: "GLOW", opts: PORTRAIT_GLOWS, tpl: "# glow accents", strip: [/,\s*[a-z]+ glow accents/g] };
const PORTRAIT_MOOD = { k: "mood", label: "MOOD", opts: ["stern", "calm", "angry", "grinning", "tired", "proud"], tpl: "# expression", strip: [] };
const PORTRAIT_AGE = { k: "age", label: "AGE", opts: ["young", "middle-aged", "weathered veteran", "ancient"], strip: [] };
const PORTRAIT_EXTRA = { k: "extra", label: "EXTRA", opts: ["scar across the face", "gold earring", "eye patch", "small antenna", "small helmet lamp", "breathing canister", "none"], strip: [/,\s*(scar across the face|gold earring|eye patch|small tusks|short antenna|small helmet lamp|breathing canister)/g] };
const PORTRAIT_TRAITS = {
    terran: [PORTRAIT_GENDER, PORTRAIT_BUILD, PORTRAIT_AGE, PORTRAIT_MOOD, PORTRAIT_GLOW,
        { k: "skin", label: "SKIN", opts: ["pale", "tan", "brown", "dark brown"], tpl: "skin tone #", strip: [/,\s*skin tone [a-z -]+/g] },
        { k: "gear", label: "HEADGEAR", opts: ["closed flight helmet", "comm headset", "officer cap", "bare head with short hair"], strip: [/,\s*(closed flight helmet|comm headset under the helmet|officer cap)/g, /,\s*[a-z -]+ hair/g] }, PORTRAIT_EXTRA],
    kronax: [PORTRAIT_GENDER, PORTRAIT_BUILD, PORTRAIT_AGE, PORTRAIT_MOOD, PORTRAIT_GLOW,
        { k: "skin", label: "SKIN", opts: ["chalk white", "ash grey", "pale bone", "grey-blue"], tpl: "skin tone #", strip: [/,\s*skin tone [a-z -]+/g] },
        { k: "gear", label: "HAIR / GEAR", opts: ["long wild black hair", "black mohawk with shaved sides", "spiked scrap-metal helm", "shaved head with a metal brow plate"], strip: [/,\s*(long wild black hair|black mohawk with shaved sides|spiked scrap-metal helm|shaved head with a metal brow plate)/g] },
        { k: "tusks", label: "FEATURE", opts: ["jagged facial scars", "sharp fangs", "metal jaw plate", "none"], strip: [/,\s*(jagged facial scars|sharp fangs|metal jaw plate)/g] }, PORTRAIT_EXTRA],
    pirate: [PORTRAIT_GENDER, PORTRAIT_BUILD, PORTRAIT_AGE, PORTRAIT_MOOD, PORTRAIT_GLOW,
        { k: "skin", label: "SKIN", opts: ["pale", "tan", "brown", "dark brown"], tpl: "skin tone #", strip: [/,\s*skin tone [a-z -]+/g] },
        { k: "gear", label: "HEADGEAR", opts: ["bandana", "headband", "scrap-metal helm", "goggles on forehead"], strip: [/,\s*(bandana|headband|scrap-metal helm)/g] }, PORTRAIT_EXTRA],
    machine: [PORTRAIT_BUILD, PORTRAIT_GLOW,
        { k: "gear", label: "FACEPLATE", opts: ["smooth dome helm", "circuit-etched faceplate", "crested helm", "plate helm"], strip: [/,\s*(smooth dome helm|face plate|crested helm|plate helm)/g] },
        { k: "optic", label: "OPTICS", opts: ["one wide optic bar", "twin glowing optics", "three small optics", "a single round lens"], strip: [/,\s*(wide bar visor|twin eye visors|round lens visor|visor)/g] },
        { k: "wear", label: "CONDITION", opts: ["pristine and polished", "battle-damaged", "rusted and patched", "cracked faceplate"], strip: [] }],
    voidborn: [
        { k: "form", label: "FORM", opts: ["a closed flower bud head", "an open flower head", "a vine-wrapped pod head", "a thorny seed-pod head", "a fungal cap head"], tpl: "head shaped like #", strip: [/forming a hooded bud or flower-pod head with an inhuman elongated shape,?/g] },
        { k: "eyes", label: "EYES", opts: ["one void-portal slit", "three glowing eyes", "five glowing eyes", "no eyes, faint glow"], strip: [/a glowing void-portal slit or cluster of 3 to 5 luminous bioluminescent eyes deep inside the petals,?/g] },
        PORTRAIT_GLOW,
        { k: "growth", label: "GROWTH", opts: ["moss and ferns", "glowing fungus", "thorny vines", "drifting spores", "hanging roots", "crystal-like seed pods"], tpl: "covered in #", strip: [] },
        { k: "tone", label: "COLOUR", opts: ["deep violet", "teal and indigo", "blood red and black", "pale ghostly white", "toxic green"], tpl: "# colour scheme", strip: [/dark indigo-violet/g] }],
};

// Intensity sliders per faction (0 = auto, then weaker → stronger); the word is put into the template at "#".
const PS = (k, label, words, tpl) => ({ k: k, label: label, opts: words, tpl: tpl, strip: [] });
const PORTRAIT_SLIDERS = {
    terran: [PS("armor", "ARMOR", ["light", "medium", "heavy", "massive"], "# armor plating"), PS("wear", "WEAR", ["pristine", "used", "scuffed", "battle-worn"], "# gear"), PS("gloww", "GLOW POWER", ["faint", "soft", "bright", "blazing"], "# glowing accents")],
    kronax: [PS("scarw", "SCARS", ["a few thin", "several deep", "heavy", "criss-cross"], "# scars"), PS("wear", "WEAR", ["polished", "used", "scarred", "battered"], "# armor"), PS("chain", "CHAINS", ["thin", "heavy", "thick", "spiked"], "# chain collar and bandolier")],
    pirate: [PS("junk", "SCRAP", ["a little", "some", "lots of", "piled-on"], "# scrap metal plating"), PS("grime", "GRIME", ["clean", "dusty", "dirty", "filthy and oil-stained"], "# look"), PS("trim", "BRASS TRIM", ["a touch of", "some", "much", "gaudy"], "# brass trim")],
    machine: [PS("dmg", "DAMAGE", ["minor scratches", "dents", "exposed wiring", "heavy, with sparks"], "#"), PS("optw", "OPTIC GLOW", ["dim", "steady", "bright", "blinding"], "# glowing optics"), PS("cables", "CABLES", ["a few cables", "several cables", "many cables", "a tangle of cables"], "# trailing from the head")],
    voidborn: [PS("tend", "TENDRILS", ["a few", "several", "many", "a writhing mass of"], "# tendrils around the neck"), PS("fol", "FOLIAGE", ["sparse", "some", "dense", "overgrown"], "# leaves and petals"), PS("gloww", "GLOW POWER", ["faint", "soft", "bright", "blazing"], "# bioluminescence"), PS("alien", "ALIENNESS", ["slightly", "clearly", "very", "utterly"], "# inhuman, alien proportions")],
};
Object.keys(PORTRAIT_SLIDERS).forEach((f) => { PORTRAIT_TRAITS[f] = PORTRAIT_TRAITS[f].concat(PORTRAIT_SLIDERS[f]); });

extendClass(AssetGenUI, {
    loadPortraitTraits() {
        if (this._portraitTraits) return this._portraitTraits;
        let t = {};
        try { t = JSON.parse(localStorage.getItem("vf_ag_portrait_traits_v1") || "{}") || {}; } catch (e) { t = {}; }
        this._portraitTraits = t;
        return t;
    },

    savePortraitTraits() {
        try { localStorage.setItem("vf_ag_portrait_traits_v1", JSON.stringify(this._portraitTraits || {})); } catch (e) { /* ignore */ }
    },

    /** Default prompt of the entry with the chosen LOOK options applied (later options override the generated detail). */
    composePortraitPrompt(entry) {
        const base = String((entry && entry.promptSuffix) || "");
        const faction = entry && entry.faction;
        const defs = PORTRAIT_TRAITS[faction];
        const chosen = (this.loadPortraitTraits()[faction]) || {};
        if (!defs || !Object.keys(chosen).length) return base;
        const cut = base.indexOf(", head and shoulders only");
        let head = cut >= 0 ? base.slice(0, cut) : base;
        const tail = cut >= 0 ? base.slice(cut) : "";
        const add = [];
        defs.forEach((d) => {
            const v = chosen[d.k];
            if (v == null || v === "") return;
            (d.strip || []).forEach((re) => { head = head.replace(re, ""); });
            if (v === "none") return;
            add.push(d.tpl ? d.tpl.replace("#", v) : v);
        });
        return head + (add.length ? ", " + add.join(", ") : "") + tail;
    },

    renderPortraitTraits(entry) {
        const host = this.overlay && this.overlay.querySelector("#agPortraitTraits");
        if (!host) return;
        const faction = entry && entry.faction;
        const defs = PORTRAIT_TRAITS[faction] || [];
        const key = faction + "|" + JSON.stringify(this.loadPortraitTraits()[faction] || {});
        if (host.dataset.key === key) return;
        host.dataset.key = key;
        host.innerHTML = "";
        const chosen = this.loadPortraitTraits()[faction] || {};
        defs.forEach((d) => {
            const f = document.createElement("div");
            f.className = "ag-field";
            f.classList.add("ag-field-range");
            const l = document.createElement("label");
            // The value label is a dropdown: click it to pick an option directly (the slider stays in sync).
            const out = document.createElement("select");
            out.className = "ag-trait-select";
            out.title = "Click to choose";
            ["auto"].concat(d.opts).forEach((t, n) => { const o = document.createElement("option"); o.value = String(n); o.textContent = t; out.appendChild(o); });
            l.textContent = d.label;
            l.appendChild(out);
            // Stepped slider: 0 = auto (generated detail stays), 1..n = the options in order.
            const sel = document.createElement("input");
            sel.type = "range"; sel.min = "0"; sel.max = String(d.opts.length); sel.step = "1";
            const cur0 = d.opts.indexOf(chosen[d.k]);
            sel.value = String(cur0 >= 0 ? cur0 + 1 : 0);
            const show = () => { out.value = String(Number(sel.value)); };
            show();
            sel.addEventListener("input", show);
            out.addEventListener("change", () => {
                sel.value = out.value;
                sel.dispatchEvent(new Event("input", { bubbles: true }));
                sel.dispatchEvent(new Event("change", { bubbles: true }));
            });
            sel.addEventListener("change", () => {
                const i = Number(sel.value);
                const all = this.loadPortraitTraits();
                const cur = Object.assign({}, all[faction] || {});
                if (i) cur[d.k] = d.opts[i - 1]; else delete cur[d.k];
                all[faction] = cur;
                this.savePortraitTraits();
                host.dataset.key = faction + "|" + JSON.stringify(cur);
                const prompt = this.overlay.querySelector("#agPrompt");
                const e = this.currentEntry && this.currentEntry();
                if (prompt && e) { prompt.value = this.composePortraitPrompt(e); this._promptEdited = false; this._promptFor = e.id; }
            });
            f.appendChild(l); f.appendChild(sel);
            host.appendChild(f);
        });
    },

    resetPortraitTraits() {
        const e = this.currentEntry && this.currentEntry();
        if (!e) return;
        const all = this.loadPortraitTraits();
        delete all[e.faction];
        this.savePortraitTraits();
        const prompt = this.overlay && this.overlay.querySelector("#agPrompt");
        if (prompt) { prompt.value = this.composePortraitPrompt(e); this._promptEdited = false; this._promptFor = e.id; }
        this.renderPortraitTraits(e);
    },
});

// ---- LIGHT card: global portrait light + normal map rendering -------------------------------------------------------
extendClass(AssetGenUI, {
    bindPortraitLightUi(root) {
        if (typeof voxelPortrait === "undefined" || !voxelPortrait.getLight) return;
        const L = voxelPortrait.getLight();
        const $ = (id) => root.querySelector("#" + id);
        const toggle = $("agLightToggle");
        if (!toggle) return;
        const paintToggle = () => {
            const on = !!voxelPortrait.getLight().on;
            toggle.textContent = "LIGHT: " + (on ? "ON" : "OFF");
            toggle.setAttribute("aria-pressed", on ? "true" : "false");
            toggle.classList.toggle("active", on);
        };
        paintToggle();
        toggle.addEventListener("click", () => { voxelPortrait.setLight({ on: !voxelPortrait.getLight().on }); paintToggle(); });
        const sliders = [
            ["agLightAngle", "angle", 1, (v) => v + "°"],
            ["agLightHeight", "height", 1, (v) => v + "°"],
            ["agLightIntensity", "intensity", 100, (v) => Math.round(v * 100) + "%"],
            ["agLightAmbient", "ambient", 100, (v) => Math.round(v * 100) + "%"],
            ["agLightSteps", "steps", 1, (v) => (v ? String(v) : "smooth")],
        ];
        sliders.forEach(([id, key, div, fmt]) => {
            const el = $(id), out = $(id + "Out");
            if (!el) return;
            el.value = String(Math.round(L[key] * div));
            if (out) out.textContent = fmt(L[key]);
            el.addEventListener("input", () => {
                const v = (parseFloat(el.value) || 0) / div;
                if (out) out.textContent = fmt(v);
                voxelPortrait.setLight({ [key]: v });
            });
        });
        const col = $("agLightColor");
        if (col) {
            col.value = L.color || "#ffffff";
            col.addEventListener("input", () => voxelPortrait.setLight({ color: col.value }));
        }
        const refresh = () => { if (typeof voxelPortrait.invalidatePainted === "function") voxelPortrait.invalidatePainted(); };
        const one = $("agNormalOne"), all = $("agNormalFaction");
        if (one) one.addEventListener("click", async () => {
            const e = this.currentEntry && this.currentEntry();
            if (!e || e.type !== "portrait" || !e.targetPath) { this.setStatus("Select a portrait first"); return; }
            try {
                this.setStatus("Rendering normal map…");
                const r = await assetGenClient.normalMap(e.targetPath);
                this.setStatus("Normal map saved: " + r.path);
                refresh();
            } catch (err) { this.setStatus(String(err.message || err)); }
        });
        if (all) all.addEventListener("click", async () => {
            const e = this.currentEntry && this.currentEntry();
            if (!e || !e.faction) { this.setStatus("Select a portrait first"); return; }
            const list = ((typeof assetGenRegistry !== "undefined" && assetGenRegistry.listPortraits) ? assetGenRegistry.listPortraits() : []).filter((x) => x.type === "portrait" && x.faction === e.faction && x.targetPath);
            let ok = 0, fail = 0;
            for (const x of list) {
                try { await assetGenClient.normalMap(x.targetPath); ok++; } catch (err) { fail++; }
                this.setStatus("Normal maps " + (ok + fail) + " / " + list.length);
            }
            this.setStatus("Normal maps: " + ok + " rendered" + (fail ? ", " + fail + " without a portrait file" : ""));
            refresh();
        });
    },
});


// ---- STATES card: wounded / dead / joy / anger variants of one portrait, rendered from the saved base file ----------------
// Files live next to the base portrait: portraits/NN_wounded.png … The base file is the img2img reference (high KEEP), so
// every state keeps the same face; only the expression changes. The game picks them up through voxelPortrait (setState).
const AG_PORTRAIT_STATES = [
    // keepDelta: how much LOWER the KEEP FACE slider is for this state (a bigger change needs more freedom from the base).
    { key: "wounded", n: 1, label: "WOUNDED", color: "#ff9a3c", keepDelta: 4, prompt: "badly wounded, grimace of pain with clenched bared teeth, one eye squeezed shut, deep bruise and swollen cheek, split lip, blood running down from a gash on the forehead and cheek, sweaty and exhausted, clearly hurt" },
    { key: "dead", n: 2, label: "DEAD", color: "#8a94a8", keepDelta: 8, prompt: "dead, both eyes closed or fully glassy and empty without any glow, mouth hanging slightly open, completely slack lifeless face, ashen grey drained skin colour, dried blood trickle from the nose and mouth, no light in the eyes at all" },
    { key: "joy", n: 3, label: "JOY", color: "#6fe07a", keepDelta: 10, prompt: "overjoyed, wide open laughing mouth showing teeth, eyes squinting happily, raised cheeks and raised eyebrows, huge triumphant grin, clearly laughing out loud, very happy" },
    { key: "anger", n: 4, label: "ANGER", color: "#ff5a4a", keepDelta: 10, prompt: "enraged, snarling with the mouth open and teeth bared, deeply furrowed lowered brows, wide glaring eyes, flared nostrils, veins on the forehead, screaming with rage, very aggressive and menacing" },
];
extendClass(AssetGenUI, {
    /** Two-digit slot number of a portrait entry ("01"…"99"), from fileId, targetPath or id. */
    portraitNN(entry) {
        if (!entry) return "00";
        if (entry.fileId != null && /^\d{1,2}$/.test(String(entry.fileId))) return String(entry.fileId).padStart(2, "0");
        const m = /\/portraits\/(\d{2})\.png/.exec(String(entry.targetPath || "")) || /-(\d{2})$/.exec(String(entry.id || ""));
        return m ? m[1] : "00";
    },

    /** Hover over a portrait row in the list: the other states (wounded / dead / joy / anger) pop out to the right. */
    showStatesHover(row, entry) {
        this.hideStatesHover();
        const fp = typeof factionPacks !== "undefined" ? factionPacks : null;
        const pop = document.createElement("div");
        pop.id = "agStatesPop";
        pop.className = "ag-states-pop";
        const bust = this.statesBust || 0;
        const tile = (st) => {
            const name = this.portraitStateFile(entry, st);
            const has = !!(fp && entry.faction && fp.has(entry.faction, name));
            const col = st ? st.color : "#4fb3ff";
            const img = has ? '<img alt="" src="' + fp.url(entry.faction, name) + "?v=" + bust + '">' : (st ? "<span>—</span>" : "");
            return '<div class="ag-states-pop-tile' + (has || !st ? "" : " is-missing") + '" style="--sc:' + col + '"><div class="ag-states-pop-img" data-base="' + (st ? 0 : 1) + '">' + img + "</div><b>" + (st ? st.label : "NORMAL") + "</b></div>";
        };
        pop.innerHTML = tile(null) + AG_PORTRAIT_STATES.map(tile).join("");
        document.body.appendChild(pop);
        const base = pop.querySelector('[data-base="1"]');
        if (base) { try { this.drawThumbInto(base, entry, 72); } catch (e) { /* no base thumb */ } }
        const r = row.getBoundingClientRect();
        const w = pop.offsetWidth, h = pop.offsetHeight;
        let left = r.right + 8;
        if (left + w > window.innerWidth - 4) left = Math.max(4, r.left - w - 8);
        pop.style.left = left + "px";
        pop.style.top = Math.max(4, Math.min(r.top + r.height / 2 - h / 2, window.innerHeight - h - 4)) + "px";
    },

    hideStatesHover() {
        const old = document.getElementById("agStatesPop");
        if (old) old.remove();
    },

    portraitStateFile(entry, st) {
        return "portraits/" + this.portraitNN(entry) + (st ? "_" + st.key : "") + ".png";
    },

    /** Portrait preview: wheel zooms to the pointer, left button drags, double-click resets. */
    bindFaceView(box, on, entry) {
        box.classList.toggle("ag-free", on);
        const v = this._faceView || (this._faceView = { id: null, s: 1, x: 0, y: 0 });
        const apply = () => {
            box.style.setProperty("--fx", v.x + "px");
            box.style.setProperty("--fy", v.y + "px");
            box.style.setProperty("--fs", v.s);
        };
        if (on && entry && v.id !== entry.id) { v.id = entry.id; v.s = 1; v.x = 0; v.y = 0; }
        apply();
        if (box._faceBound) return;
        box._faceBound = true;
        box.addEventListener("wheel", (e) => {
            if (!box.classList.contains("ag-free")) return;
            // Zoom only over the picture itself; everywhere else the wheel scrolls the column.
            const onPicture = Array.from(box.querySelectorAll("canvas")).some((c) => {
                // The canvas element fills the field (object-fit: contain): test the drawn picture inside it.
                const p = c.getBoundingClientRect();
                const k = Math.min(p.width / (c.width || 1), p.height / (c.height || 1));
                return Math.abs(e.clientX - (p.left + p.width / 2)) <= c.width * k / 2
                    && Math.abs(e.clientY - (p.top + p.height / 2)) <= c.height * k / 2;
            });
            if (!onPicture) return;
            e.preventDefault();
            const r = box.getBoundingClientRect(), mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
            const next = Math.max(1, Math.min(8, v.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2))), f = next / v.s;
            v.x = next === 1 ? 0 : mx - (mx - v.x) * f;
            v.y = next === 1 ? 0 : my - (my - v.y) * f;
            v.s = next;
            apply();
        }, { passive: false });
        box.addEventListener("pointerdown", (e) => {
            if (!box.classList.contains("ag-free") || e.button !== 0 || e.target.closest("button")) return;
            e.preventDefault();
            const x0 = e.clientX - v.x, y0 = e.clientY - v.y;
            box.classList.add("is-panning");
            const mv = (ev) => { v.x = ev.clientX - x0; v.y = ev.clientY - y0; apply(); };
            const up = () => { box.classList.remove("is-panning"); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
            window.addEventListener("pointermove", mv);
            window.addEventListener("pointerup", up);
        });
        box.addEventListener("dblclick", () => {
            if (!box.classList.contains("ag-free")) return;
            v.s = 1; v.x = 0; v.y = 0;
            apply();
        });
    },

    /** Explain the STATES controls with the current values, and draw the face zone onto the NORMAL picture. */
    updateStatesHelp() {
        const q = (id) => this.overlay && this.overlay.querySelector(id);
        const keepEl = q("#agStatesKeep"), zoneEl = q("#agStatesZone");
        if (!keepEl || !zoneEl) return;
        const keep = parseInt(keepEl.value, 10) || 84, zone = parseInt(zoneEl.value, 10) || 0;
        const eff = AG_PORTRAIT_STATES.map((st) => st.label + " " + Math.max(55, keep - (st.keepDelta || 0)) + "%").join(" · ");
        q("#agStatesKeepHelp").textContent = "How closely a state sticks to the NORMAL picture. Higher: same face, weak expression. "
            + "Lower: stronger expression, the face may drift. Really used per state: " + eff + ".";
        q("#agStatesZoneHelp").textContent = zone
            ? "Size of the oval (EDIT FACE ZONE, shown on NORMAL) that may change: " + Math.min(100, zone * 2) + "% of the width. Outside it every pixel stays as in NORMAL. "
                + "Too small cuts off mouth or brows, larger also changes helmet and hair."
            : "Off: the whole picture is newly rendered, helmet, body and backdrop can differ between states.";
        const help = q("#agStatesBoxHelp");
        if (help) {
            help.textContent = "REPLACE EXISTING: only for RENDER ALL STATES, redoes states that already exist (↻ on one state always replaces it). "
                + "STATES IN BATCH: BATCH also renders the four states of each portrait"
                + (this.renderSettings.autoAcceptBatch ? "." : " — NO EFFECT right now, because auto-accept for BATCH is off (RENDER settings).")
                + " The sliders only affect states rendered from now on.";
        }
        // Each control + its explanation = one block: text beside it when there is room, else behind an info button.
        ["#agStatesKeepHelp", "#agStatesZoneHelp", "#agStatesBoxHelp"].forEach((id) => {
            const text = q(id);
            if (!text || text.parentNode.classList.contains("ag-states-opt")) return;
            // The slider help sits inside its field (after the range): the block takes label + slider as one.
            let ctrl = text.previousElementSibling;
            if (ctrl && ctrl.tagName === "INPUT") { const field = text.parentNode; field.after(text); ctrl = field; }
            if (!ctrl) return;
            const block = document.createElement("div");
            block.className = "ag-states-opt";
            const info = document.createElement("button");
            info.type = "button"; info.className = "ag-info"; info.textContent = "i";
            info.setAttribute("aria-label", "Explanation"); info.setAttribute("aria-describedby", text.id);
            ctrl.before(block);
            block.append(ctrl, info, text);
        });
        // INFOS switch: off = no explanation texts, only the info buttons (remembered).
        const card = q("#agSectionStates > .ag-card-body"), first = card && card.querySelector(".ag-states-opt");
        if (first && !card.querySelector(".ag-info-toggle")) {
            const KEY = "vf_ag_states_info_v1";
            let off = false;
            try { off = localStorage.getItem(KEY) === "0"; } catch (e) { /* ignore */ }
            const btn = document.createElement("button");
            btn.type = "button"; btn.className = "ag-info-toggle";
            const show = () => {
                card.classList.toggle("ag-noinfo", off);
                btn.innerHTML = this.btnIcon("navInfo", "#4fb3ff") + (off ? "SHOW INFOS" : "HIDE INFOS");
                btn.setAttribute("aria-pressed", off ? "false" : "true");
            };
            btn.addEventListener("click", () => {
                off = !off;
                try { localStorage.setItem(KEY, off ? "0" : "1"); } catch (e) { /* ignore */ }
                show();
            });
            first.before(btn);
            show();
        }
        const img = q('#agStatesRow .ag-state-tile[data-state="base"] .ag-state-img');
        if (!img) return;
        const entry = this.currentEntry();
        if (!entry) return;
        let oval = img.querySelector(".ag-zone-oval");
        if (!oval) {
            oval = document.createElement("i");
            oval.className = "ag-zone-oval";
            oval.title = "Face zone: drag to move · yellow handle or mouse wheel: size · double-click: default position";
            oval.innerHTML = "<b>FACE ✥</b><s></s>";
            img.appendChild(oval);
            this.bindFaceZoneDrag(img, oval);
        }
        // Same ellipse as the bridge: centre = stored position, radius = zone of the width, height radius = 1.1 × zone of the height.
        // The ring is only there in edit mode (EDIT FACE ZONE button left of SHOW INFOS).
        oval.hidden = !zone || !this._zoneEdit;
        const tile = img.closest(".ag-state-tile");
        // Toolbar row below the pictures: [EDIT FACE ZONE] [HIDE / SHOW INFOS].
        const infoBtn = q("#agSectionStates .ag-info-toggle");
        let edit = q("#agSectionStates .ag-zone-edit");
        if (!edit) {
            edit = document.createElement("button");
            edit.type = "button";
            edit.className = "ag-zone-edit";
            edit.innerHTML = this.btnIcon("navTarget", "#ffe14a") + "EDIT FACE ZONE";
            edit.title = "Edit the face zone (move / resize)";
            edit.addEventListener("click", () => { this._zoneEdit = !this._zoneEdit; this.updateStatesHelp(); });
            if (infoBtn) {
                const bar = document.createElement("div");
                bar.className = "ag-states-bar";
                infoBtn.before(bar);
                bar.append(edit, infoBtn);
            }
        }
        edit.classList.toggle("ag-on", !!this._zoneEdit);
        edit.innerHTML = this.btnIcon("navTarget", this._zoneEdit ? "#05060a" : "#ffe14a") + "EDIT FACE ZONE";
        edit.setAttribute("aria-pressed", this._zoneEdit ? "true" : "false");
        tile.classList.toggle("is-zone-edit", !!this._zoneEdit);
        const r = Math.max(5, zone), at = this.faceZonePos(entry);
        oval.style.cssText = "left:" + (at.x * 100 - r) + "%;width:" + (2 * r) + "%;top:" + (at.y * 100 - 1.1 * r) + "%;height:" + (2.2 * r) + "%";
    },

    /** Face zone centre of this portrait (0..1 of width / height), remembered per portrait. */
    faceZonePos(entry) {
        let all = {};
        try { all = JSON.parse(localStorage.getItem("vf_ag_face_pos_v1") || "{}") || {}; } catch (e) { all = {}; }
        const p = entry && all[entry.id];
        return p ? { x: p.x, y: p.y } : { x: 0.5, y: 0.36 };
    },

    setFaceZonePos(entry, pos) {
        let all = {};
        try { all = JSON.parse(localStorage.getItem("vf_ag_face_pos_v1") || "{}") || {}; } catch (e) { all = {}; }
        if (pos) all[entry.id] = pos; else delete all[entry.id];
        try { localStorage.setItem("vf_ag_face_pos_v1", JSON.stringify(all)); } catch (e) { /* ignore */ }
    },

    bindFaceZoneDrag(img, oval) {
        // Size = the FACE ZONE slider (radius in % of the picture width), so ring and slider always agree.
        const setZone = (v) => {
            const slider = this.overlay.querySelector("#agStatesZone");
            slider.value = String(Math.round(Math.max(5, Math.min(Number(slider.max) || 50, v))));
            slider.dispatchEvent(new Event("input"));
        };
        oval.addEventListener("wheel", (e) => {
            e.preventDefault();
            e.stopPropagation();
            setZone((parseInt(this.overlay.querySelector("#agStatesZone").value, 10) || 34) + (e.deltaY < 0 ? 2 : -2));
        }, { passive: false });
        const handle = oval.querySelector("s");
        handle.addEventListener("pointerdown", (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();   // resize, not move
            const box = img.getBoundingClientRect(), at = this.faceZonePos(this.currentEntry());
            const cx = box.left + at.x * box.width, cy = box.top + at.y * box.height;
            const mv = (ev) => {
                // Radius that puts the ellipse through the pointer.
                const rx = (ev.clientX - cx) / box.width, ry = (ev.clientY - cy) / (1.1 * box.height);
                setZone(Math.hypot(rx, ry) * 100);
            };
            const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
            window.addEventListener("pointermove", mv);
            window.addEventListener("pointerup", up);
        });
        oval.addEventListener("click", (e) => e.stopPropagation());   // not "show this state large"
        oval.addEventListener("dblclick", (e) => {
            e.stopPropagation();
            this.setFaceZonePos(this.currentEntry(), null);
            this.updateStatesHelp();
        });
        oval.addEventListener("pointerdown", (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            const entry = this.currentEntry(), box = img.getBoundingClientRect(), from = this.faceZonePos(entry);
            const mv = (ev) => {
                const clamp = (v) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
                this.setFaceZonePos(entry, { x: clamp(from.x + (ev.clientX - e.clientX) / box.width), y: clamp(from.y + (ev.clientY - e.clientY) / box.height) });
                this.updateStatesHelp();
            };
            const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
            window.addEventListener("pointermove", mv);
            window.addEventListener("pointerup", up);
        });
    },

    btnIcon(name, color) {
        return typeof iconRenderer !== "undefined" && iconRenderer.imgHtml ? iconRenderer.imgHtml(name, 16, "ag-state-ico", color, false) : "";
    },

    closeQuickCard() {
        const q = this._quick;
        if (!q) return;
        this._quick = null;
        document.removeEventListener("pointerdown", q.outside, true);
        q.mark.replaceWith(q.card);   // the card goes back exactly where it was
        q.card.classList.toggle("is-collapsed", q.wasCollapsed);
        q.box.remove();
        q.icon.classList.remove("ag-on");
    },

    toggleQuickCard(card, bar, icon) {
        const same = this._quick && this._quick.card === card;
        this.closeQuickCard();
        if (same || !this.overlay) return;
        const box = document.createElement("div");
        box.className = "ag-quick";
        const mark = document.createComment("quick-card");
        const wasCollapsed = card.classList.contains("is-collapsed");
        card.before(mark);
        const outside = (e) => { if (!box.contains(e.target) && !bar.contains(e.target)) this.closeQuickCard(); };
        this._quick = { card: card, bar: bar, icon: icon, box: box, mark: mark, wasCollapsed: wasCollapsed, outside: outside };
        card.classList.remove("is-collapsed");
        box.appendChild(card);
        box.style.animation = "none";   // measure without the slide-in offset
        this.overlay.appendChild(box);
        icon.classList.add("ag-on");
        const r = bar.getBoundingClientRect(), at = icon.getBoundingClientRect();
        box.style.left = Math.max(8, Math.min(r.right + 4, window.innerWidth - box.offsetWidth - 8)) + "px";
        box.style.top = Math.max(8, Math.min(at.top - 8, window.innerHeight - box.offsetHeight - 8)) + "px";
        const want = { x: parseFloat(box.style.left), y: parseFloat(box.style.top) }, got = box.getBoundingClientRect();
        box.style.left = (2 * want.x - got.left) + "px";
        box.style.top = (2 * want.y - got.top) + "px";
        void box.offsetWidth;
        box.style.animation = "";   // now slide in
        document.addEventListener("pointerdown", outside, true);
    },

    stateIcon(key, color) {
        const name = { base: "agFaces", wounded: "statHealth", dead: "navSkull", joy: "navStar", anger: "navBolt" }[key] || "agFaces";
        return typeof iconRenderer !== "undefined" && iconRenderer.imgHtml ? iconRenderer.imgHtml(name, 16, "ag-state-ico", color, false) : "";
    },

    /** Icon buttons beside the big preview: one per state, same effect as clicking its picture below. */
    renderStateRail(row) {
        const view = this.overlay.querySelector("#agCurrent");
        if (!view || !view.parentNode) return;
        const rail = document.createElement("div");
        rail.className = "ag-state-rail";
        row.querySelectorAll(".ag-state-tile").forEach((t) => {
            const key = t.dataset.state;
            const st = AG_PORTRAIT_STATES.find((x) => x.key === key);
            const col = st ? st.color : "#4fb3ff", label = st ? st.label : "NORMAL";
            const img = t.querySelector(".ag-state-img");
            const b = document.createElement("button");
            b.type = "button";
            b.dataset.state = key;
            b.style.setProperty("--sc", col);
            b.className = key === "base" ? "ag-on" : "";
            b.disabled = !(img && img.querySelector("canvas"));
            b.title = label + (b.disabled ? " (not rendered)" : "");
            b.setAttribute("aria-label", b.title);
            b.innerHTML = this.stateIcon(key, col) + "<span>" + label + "</span>";
            b.addEventListener("click", () => { this._stateNoScroll = true; img.click(); this._stateNoScroll = false; });
            rail.appendChild(b);
        });
        view.parentNode.appendChild(rail);
        this.showStateBadge("base");
    },

    /** Left edge of the big preview in the colour of the shown state (the open button of the rail names it). */
    showStateBadge(key) {
        const view = this.overlay && this.overlay.querySelector("#agCurrent");
        const host = view && view.parentNode;
        if (!host) return;
        host.classList.toggle("ag-has-state", !!key);
        if (!key) return;
        const st = AG_PORTRAIT_STATES.find((x) => x.key === key);
        const col = st ? st.color : "#4fb3ff";
        host.style.setProperty("--sc", col);
    },

    showStateBig(entry, stateNo, url) {
        const box = this.overlay && this.overlay.querySelector("#agCurrent");
        if (!box || typeof voxelPortrait === "undefined" || !voxelPortrait.canvasHtml) return;
        if (this.collapsedSections && this.collapsedSections.preview) this.toggleCardCollapse("preview");
        const card = box.closest(".ag-card");
        // Scroll ONLY the column: scrollIntoView also shifts every outer container (header and actions slid out of view).
        const col = card && card.closest(".ag-preview-wrap, .ag-list-wrap, .ag-side");
        if (col && !this._stateNoScroll) {
            col.scrollTo({ top: col.scrollTop + card.getBoundingClientRect().top - col.getBoundingClientRect().top, behavior: "smooth" });
        }
        const layer = document.createElement("div");
        layer.className = "ag-state-big";
        layer.innerHTML = voxelPortrait.canvasHtml({ faction: entry.faction || "terran", v: entry.variant | 0, bgv: this.portraitBgv | 0, bga: this.portraitBga | 0 },
            null, !url && stateNo ? { state: stateNo } : null);
        box.appendChild(layer);
        const cv = layer.querySelector("canvas");
        if (url && cv) voxelPortrait.showArt(cv, url, { showKey: false });
        else if (voxelPortrait.scan) voxelPortrait.scan(layer);
        void layer.offsetWidth;
        layer.classList.add("is-in");
        // Once faded in, it is the only picture in the box.
        setTimeout(() => { Array.from(box.children).forEach((c) => { if (c !== layer && layer.isConnected) c.remove(); }); }, 450);
    },

    renderPortraitStates(entry) {
        const card = this.overlay && this.overlay.querySelector("#agSectionStates");
        if (!card) return;
        const on = !!(entry && entry.type === "portrait");
        card.hidden = !on;
        const oldRail = this.overlay.querySelector(".ag-state-rail");
        if (oldRail) oldRail.remove();
        this.showStateBadge(null);
        if (!on) return;
        if (this.stateStage && this.stateStage.id !== entry.id) this.stateStage = null;
        const staged = (this.stateStage && this.stateStage.items) || {};
        const row = this.overlay.querySelector("#agStatesRow");
        const fp = typeof factionPacks !== "undefined" ? factionPacks : null;
        const bust = this.statesBust || 0;
        const tile = (st) => {
            const name = this.portraitStateFile(entry, st);
            const key = st ? st.key : "base";
            const stg = st ? staged[st.key] : (this.previewDataUrl ? { previewDataUrl: this.previewDataUrl } : null);
            const has = !!(fp && fp.has(entry.faction, name));
            const src = has ? (fp.url(entry.faction, name) + "?v=" + bust) : "";
            const title = st ? st.label : "NORMAL";
            const col = st ? st.color : "#4fb3ff";
            const tag = stg ? (st ? " · NEW" : " · GENERATED") : "";
            // Render button right of the label; NORMAL re-renders the base portrait itself.
            const verb = (has || stg || !st) ? "Re-render " + title : "Render " + title;
            const btn = '<button type="button" class="ag-state-run" ' + (st ? 'data-render="' + st.key + '"' : "data-render-base")
                + ' title="' + verb + '" aria-label="' + verb + '">' + "RENDER</button>";
            return '<div class="ag-state-tile" style="--sc:' + col + '" data-state="' + key + '">'
                + '<div class="ag-label ag-state-name">' + this.stateIcon(key, col) + "<span>" + title + tag + "</span>" + btn + '</div>'
                + '<div class="ag-state-img">' + ((stg || has || !st) ? "" : '<span>(not rendered)</span>') + '</div>'
                + '</div>';
        };
        row.innerHTML = tile(null) + AG_PORTRAIT_STATES.map(tile).join("");
        // Staged pictures (not saved yet) are drawn keyed, like the GENERATED box.
        if (typeof voxelPortrait !== "undefined" && voxelPortrait.showArt && typeof VXP !== "undefined") {
                        const paint = (key, url) => {
                const box = row.querySelector('.ag-state-tile[data-state="' + key + '"] .ag-state-img');
                if (!box || !url) return;
                box.innerHTML = voxelPortrait.canvasHtml({ faction: entry.faction || "terran", v: entry.variant | 0, bgv: this.portraitBgv | 0, bga: this.portraitBga | 0 }, null, null);
                const cv = box.querySelector("canvas");
                if (cv) voxelPortrait.showArt(cv, url, { showKey: false });
            };
            if (this.previewDataUrl) paint("base", this.previewDataUrl);
            Object.keys(staged).forEach((k) => paint(k, staged[k].previewDataUrl));
            // Saved pictures go through the live portrait renderer too: faction backdrop + animation, exactly like CURRENT / in game.
            const live = (key, stateNo) => {
                const box = row.querySelector('.ag-state-tile[data-state="' + key + '"] .ag-state-img');
                if (!box) return;
                box.innerHTML = voxelPortrait.canvasHtml({ faction: entry.faction || "terran", v: entry.variant | 0, bgv: this.portraitBgv | 0, bga: this.portraitBga | 0 }, null, stateNo ? { state: stateNo } : null);
                if (voxelPortrait.scan) voxelPortrait.scan(box);
            };
            if (!this.previewDataUrl) live("base", 0);
            AG_PORTRAIT_STATES.forEach((st) => {
                if (!staged[st.key] && fp && fp.has(entry.faction, this.portraitStateFile(entry, st))) live(st.key, st.n);
            });
        }
        this.renderStateRail(row);
        this.updateStatesHelp();
        const base = row.querySelector("button[data-render-base]");
        if (base) base.addEventListener("click", () => this.onGenerate());

        // Click on a state picture: scroll up to PREVIEW and cross-fade the big view into that state.
        row.querySelectorAll(".ag-state-tile").forEach((t) => {
            const img = t.querySelector(".ag-state-img");
            if (!img || !img.querySelector("canvas")) return;
            img.title = "Show large";
            img.style.cursor = "pointer";
            img.addEventListener("click", () => {
                const key = t.dataset.state;
                const st = AG_PORTRAIT_STATES.find((x) => x.key === key);
                const url = key === "base" ? this.previewDataUrl : (staged[key] && staged[key].previewDataUrl);
                this.showStateBig(entry, st ? st.n : 0, url);
                this.showStateBadge(key);
                row.querySelectorAll(".ag-state-tile").forEach((x) => x.classList.toggle("is-shown", x === t));
                this.overlay.querySelectorAll(".ag-state-rail button").forEach((x) => x.classList.toggle("ag-on", x.dataset.state === key));
            });
        });

        row.querySelectorAll("button[data-render]").forEach((b) => {
            b.addEventListener("click", () => this.renderPortraitState(b.dataset.render));
        });
    },

    stateMsg(t) {
        const el = this.overlay && this.overlay.querySelector("#agStatesMsg");
        if (el) el.textContent = t || "";
        this.setStatus(t);
    },

    /** 4x nearest upscale of a small pixel picture so Flux gets a usable reference. */
    upscaleDataUrl(url, f) {
        return new Promise((res) => {
            const im = new Image();
            im.onload = () => {
                const c = document.createElement("canvas");
                c.width = im.width * f; c.height = im.height * f;
                const x = c.getContext("2d"); x.imageSmoothingEnabled = false;
                x.drawImage(im, 0, 0, c.width, c.height);
                res(c.toDataURL("image/png"));
            };
            im.onerror = () => res(url);
            im.src = url;
        });
    },

    /** Save the staged state pictures next to the accepted base (called by ACCEPT / ADD AS NEW). */
    async acceptStagedStates(target) {
        const items = (this.stateStage && this.stateStage.items) || {};
        const keys = Object.keys(items);
        if (!keys.length || !target) return 0;
        const fileId = this.portraitNN(target);
        let n = 0;
        for (const k of keys) {
            const copy = Object.assign({}, target, {
                id: target.id + "-" + k, spriteKey: target.id + "-" + k,
                targetPath: "assets/factions/" + target.faction + "/portraits/" + fileId + "_" + k + ".png"
            });
            try { await this.acceptResult(copy, items[k].stagingId); n++; } catch (e) { this.stateMsg("State " + k + " not saved: " + String(e && e.message || e)); }
        }
        this.stateStage = null;
        this.statesBust = Date.now();
        return n;
    },

    /**
     * Reference picture for the states = the portrait that is in the game now (single file, or a cell of the old
     * portraits.png sheet). Nothing is saved here: the base portrait is never touched by rendering a state.
     */
    async portraitStateReference(base) {
        const fp = typeof factionPacks !== "undefined" ? factionPacks : null;
        if (fp && fp.has(base.faction, this.portraitStateFile(base, null))) return { path: base.targetPath };
        if (typeof voxelPortrait !== "undefined" && voxelPortrait.artDataUrl) {
            const url = await voxelPortrait.artDataUrl(base.faction, base.variant | 0);
            if (url) return { dataUrl: url };
        }
        return null;
    },

    async renderPortraitState(key, quiet, promptBase) {
        const base = this.currentEntry();
        const st = AG_PORTRAIT_STATES.find((x) => x.key === key);
        if (!base || base.type !== "portrait" || !st) return false;
        if (!quiet && this.busy) return false;
        if (!quiet) this.busy = true;
        try {
            // Reference: the portrait just GENERATED (not saved yet) if there is one, else the one in the game now.
            const staged = !!this.previewDataUrl;
            let ref = null;
            if (staged) ref = { dataUrl: await this.upscaleDataUrl(this.previewDataUrl, 4) };
            else ref = await this.portraitStateReference(base);
            if (!ref) {
                this.stateMsg("Nothing to start from for " + base.label + " — GENERATE a portrait first.");
                return false;
            }
            const fileId = this.portraitNN(base);
            const copy = Object.assign({}, base, {
                id: base.id + "-" + st.key, spriteKey: base.id + "-" + st.key,
                targetPath: "assets/factions/" + base.faction + "/portraits/" + fileId + "_" + st.key + ".png",
                label: base.label + " · " + st.label
            });
            const basePrompt = promptBase || (this.overlay.querySelector("#agPrompt") || {}).value || base.promptSuffix || "";
            const prompt = basePrompt + ", " + st.prompt + ", the SAME character, same head shape, hair, helmet, colours, pose, framing and pixel-art style as the reference image, but with a very clearly readable, exaggerated facial expression that is obvious even at a tiny size";
            const opts = this.buildGenerateOptions(copy, prompt);
            // Start from the base portrait with a high KEEP so the face stays identical across states.
            delete opts.referencePath; delete opts.referenceDataUrl; delete opts.referenceFallbackDataUrl;
            if (ref.path) opts.referencePath = ref.path; else { opts.referenceFallbackDataUrl = ref.dataUrl; opts.keepFallback = true; }
            const kEl = this.overlay.querySelector("#agStatesKeep");
            opts.keep = Math.max(55, (kEl ? (parseInt(kEl.value, 10) || 84) : 84) - (st.keepDelta || 0));
            // Same figure in every state: outside the face oval the pixels come from the base portrait (bridge composite).
            const zEl = this.overlay.querySelector("#agStatesZone");
            const zone = zEl ? (parseInt(zEl.value, 10) || 0) / 100 : 0.34;
            if (zone > 0) {
                // An old bridge ignores FACE ZONE and the states would come out as different figures: refuse instead.
                let hz = null;
                try { hz = await assetGenClient.health(true); } catch (e) { hz = null; }
                if (hz && hz.ok && !hz.faceZone) {
                    this.stateMsg("The bridge is outdated: stop and restart it (npm run assets) so FACE ZONE works, otherwise the states look like different figures.");
                    return false;
                }
                const at = this.faceZonePos(base);
                if (hz && hz.ok && !hz.faceZonePos && (at.x !== 0.5 || at.y !== 0.36)) {
                    this.stateMsg("The bridge is outdated: restart it (npm run assets), otherwise the moved face zone is ignored.");
                    return false;
                }
                opts.faceZone = zone;
                opts.faceX = at.x;
                opts.faceY = at.y;
                if (staged) opts.baseDataUrl = this.previewDataUrl;
                else if (ref.path) opts.referencePath = ref.path;   // the bridge reads the saved base file
            }
            // One seed for every state of the same base: the same noise keeps the face from drifting between states.
            const baseKey = this.previewDataUrl ? String(this.previewDataUrl.length) + ":" + (this.stagingId || "") : base.id;
            if (this._stateSeedKey !== baseKey) { this._stateSeedKey = baseKey; this._stateSeed = Math.floor(Math.random() * 2147483646); }
            if (opts.seed == null || opts.seed === "") opts.seed = this._stateSeed;
            if (this.cancelRequested) return false;
            if (this._abort) opts.signal = this._abort.signal;
            this.stateMsg("Rendering " + st.label + " · " + base.label + "…");
            // Own staging: the main GENERATED / stagingId of the base portrait stays untouched.
            const result = await assetGenClient.generate(copy, opts);
            // States are always saved right away (own files NN_<state>.png); the base portrait is never touched.
            await this.acceptResult(copy, result.stagingId);
            if (this.stateStage && this.stateStage.items) delete this.stateStage.items[st.key];
            this.statesBust = Date.now();
            this.stateMsg(st.label + " saved → " + copy.targetPath);
            this.renderPortraitStates(base);
            return true;
        } catch (e) {
            this.stateMsg("State failed · " + st.label + " · " + String(e && e.message || e));
            return false;
        } finally {
            if (!quiet) this.busy = false;
        }
    },

    /** Batch: all four states of the portrait that was just generated + saved (selectedId is that entry). */
    async renderStatesForBatch(entry, prompt, n, total) {
        for (const st of AG_PORTRAIT_STATES) {
            if (this.cancelRequested) return false;
            this.setStatus("Batch " + n + "/" + total + " · " + entry.label + " · state " + st.label);
            const ok = await this.renderPortraitState(st.key, true, prompt);
            if (!ok) return false;
        }
        return true;
    },

    async renderAllPortraitStates() {
        const base = this.currentEntry();
        if (!base || base.type !== "portrait" || this.busy) return;
        const fp = typeof factionPacks !== "undefined" ? factionPacks : null;
        const over = !!(this.overlay.querySelector("#agStatesOverwrite") || {}).checked;
        this.busy = true;
        this.beginCancelable();
        let ok = 0, skip = 0, failed = null;
        try {
            for (const st of AG_PORTRAIT_STATES) {
                if (this.cancelRequested) { failed = "cancelled"; this.stateMsg("Stopped · " + ok + " state(s) rendered."); break; }
                if (!over && !this.previewDataUrl && fp && fp.has(base.faction, this.portraitStateFile(base, st))) { skip++; continue; }
                if (await this.renderPortraitState(st.key, true)) ok++; else { failed = st.label; break; }
            }
            // A failed state already wrote its own reason into the card (keep it, do not overwrite with "done").
            if (!failed) {
                this.stateMsg(ok
                    ? "States done · rendered " + ok + (skip ? " · kept " + skip + " existing (tick REPLACE EXISTING to redo)" : "")
                    : (skip ? "Nothing to do: all states exist already — tick REPLACE EXISTING to render them again." : "Nothing rendered."));
            }
        } catch (e) {
            this.stateMsg(this.cancelRequested ? "Stopped." : "States failed · " + String(e && e.message || e));
        } finally {
            this.endCancelable();
            this.busy = false;
        }
    },
});


// ---- Sortable cards: drag the grip (⠿) of a card header; the order is remembered per browser -----------------------------
const AG_CARD_ORDER_KEY = "vf_asset_gen_card_order_v1";
const AG_SORT_GROUPS = [
    { host: ".ag-side", sections: ["types", "faces"] },
    { host: ".ag-list-wrap", sections: ["reference", "look", "light", "backdrop"] },
    { host: ".ag-preview-wrap", sections: ["preview", "item", "station", "areastates", "prompt", "actions", "states", "itemstyle", "render"] },
];
extendClass(AssetGenUI, {
    loadCardOrder() {
        try { const o = JSON.parse(localStorage.getItem(AG_CARD_ORDER_KEY) || "null"); if (o && typeof o === "object") return o; } catch (e) { /* ignore */ }
        return {};
    },

    /** Cards per column: the saved layout; cards it does not know go to their default column and place. */
    cardLayout() {
        const saved = this.loadCardOrder();
        const known = AG_SORT_GROUPS.reduce((a, g) => a.concat(g.sections), []);
        const seen = {}, out = {};
        AG_SORT_GROUPS.forEach((g) => {
            out[g.host] = (saved[g.host] || []).filter((n) => known.indexOf(n) >= 0 && !seen[n] && (seen[n] = true));
        });
        AG_SORT_GROUPS.forEach((g) => {
            g.sections.forEach((n, i) => {
                if (seen[n]) return;
                const list = out[g.host];
                const prev = g.sections.slice(0, i).reverse().find((p) => list.indexOf(p) >= 0);
                list.splice(prev ? list.indexOf(prev) + 1 : 0, 0, n);
            });
        });
        return out;
    },

    /** Move every card into its column and order it there (CSS `order`). */
    applyCardOrder() {
        if (!this.overlay) return;
        const layout = this.cardLayout();
        AG_SORT_GROUPS.forEach((g) => {
            const host = this.overlay.querySelector(g.host);
            layout[g.host].forEach((name, i) => {
                const card = this.overlay.querySelector('.ag-card[data-section="' + name + '"]');
                if (!host || !card) return;
                card.style.order = String(10 + i);
                const foreign = g.sections.indexOf(name) < 0;
                if (foreign ? card.parentElement !== host : card._agMoved) {
                    if (foreign) host.appendChild(card); else card._agHome.appendChild(card);
                    card._agMoved = foreign;
                }
            });
        });
    },

    /** Open card: drag its bottom border to set the height (remembered), double-click the border = automatic again. */
    bindCardResize(card, name) {
        if (name === "actions" || name === "types") return;   // ACTIONS is one row; TYPE has its own splitter
        const KEY = "vf_ag_card_h_v1";
        const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } };
        const preview = name === "preview";
        const target = () => card.querySelector(preview ? "#agCurrent" : ":scope > .ag-card-body");
        const set = (h) => {
            card.classList.toggle("ag-sized", !!h);
            if (h) card.style.setProperty("--card-h", h + "px"); else card.style.removeProperty("--card-h");
        };
        const store = (h) => {
            const all = load();
            if (h) all[name] = h; else delete all[name];
            try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
        };
        set(load()[name]);
        const onBorder = (e) => {
            if (card.classList.contains("is-collapsed")) return false;
            const b = card.getBoundingClientRect().bottom;
            return e.clientY >= b - 8 && e.clientY <= b + 1;
        };
        card.addEventListener("mousemove", (e) => card.classList.toggle("ag-border-hover", onBorder(e)));
        card.addEventListener("mouseleave", () => card.classList.remove("ag-border-hover"));
        card.addEventListener("dblclick", (e) => { if (onBorder(e)) { e.stopPropagation(); set(0); store(0); } }, true);
        card.addEventListener("pointerdown", (e) => {
            const el = target();
            if (e.button !== 0 || !el || !onBorder(e)) return;
            e.preventDefault();
            e.stopPropagation();   // not a pan of the picture underneath
            const y0 = e.clientY, h0 = el.getBoundingClientRect().height;
            let h = 0;
            const mv = (ev) => {
                if (!h && Math.abs(ev.clientY - y0) < 3) return;
                h = Math.max(preview ? 200 : 60, Math.round(h0 + ev.clientY - y0));
                set(h);
            };
            const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (h) store(h); };
            window.addEventListener("pointermove", mv);
            window.addEventListener("pointerup", up);
        }, true);
    },

    bindCardSorting() {
        const root = this.overlay;
        if (!root) return;
        let drag = null;
        const clearMarks = () => root.querySelectorAll(".ag-drop-before,.ag-drop-after,.ag-dragging").forEach((el) => el.classList.remove("ag-drop-before", "ag-drop-after", "ag-dragging"));
        const finish = () => { drag = null; clearMarks(); root.classList.remove("ag-card-moving"); };
        /** Put card `name` into column `host`, before / after card `ref` (no ref = at the end). */
        const move = (name, host, ref, before) => {
            const layout = this.cardLayout();
            Object.keys(layout).forEach((h) => { layout[h] = layout[h].filter((n) => n !== name); });
            const list = layout[host];
            let at = ref ? list.indexOf(ref) : list.length;
            if (ref && !before) at += 1;
            list.splice(at, 0, name);
            try { localStorage.setItem(AG_CARD_ORDER_KEY, JSON.stringify(layout)); } catch (e) { /* ignore */ }
            finish();
            this.applyCardOrder();
        };
        const hostOf = (card) => AG_SORT_GROUPS.map((g) => g.host).find((h) => card.closest(h));
        AG_SORT_GROUPS.forEach((g) => {
            const column = root.querySelector(g.host);
            if (column) {
                // Free space of a column (also an empty one): drop at its end.
                column.addEventListener("dragover", (e) => {
                    if (!drag || e.target.closest(".ag-card[data-section]")) return;
                    e.preventDefault();
                });
                column.addEventListener("drop", (e) => {
                    if (!drag || e.target.closest(".ag-card[data-section]")) return;
                    e.preventDefault();
                    move(drag, g.host, null, false);
                });
            }
            g.sections.forEach((name) => {
                const card = root.querySelector('.ag-card[data-section="' + name + '"]');
                const head = card && card.querySelector(".ag-card-header");
                if (!card || !head || head.querySelector(".ag-card-grip")) return;
                // Remember the home box. A card moved away must still hide together with it (portrait-only cards).
                const home = card._agHome = card.parentElement;
                if (home.classList.contains("ag-portrait-chrome")) {
                    const sync = () => card.classList.toggle("ag-home-off", home.hidden);
                    new MutationObserver(sync).observe(home, { attributes: true, attributeFilter: ["hidden"] });
                    sync();
                }
                const grip = document.createElement("span");
                grip.className = "ag-card-grip";
                grip.textContent = "⠿";
                grip.title = "Drag to reorder / to another column";
                grip.setAttribute("aria-hidden", "true");
                head.appendChild(grip);
                // Only the grip starts a drag (the header itself is the collapse button).
                grip.addEventListener("mousedown", () => {
                    card.draggable = true;
                    window.addEventListener("mouseup", () => { card.draggable = false; }, { once: true });
                });
                grip.addEventListener("click", (e) => e.stopPropagation());
                this.bindCardResize(card, name);
                // The coloured left edge of the card is a handle too.
                const onEdge = (e) => { const x = e.clientX - card.getBoundingClientRect().left; return x >= 0 && x <= 12; };
                card.addEventListener("mousemove", (e) => card.classList.toggle("ag-edge-hover", onEdge(e)));
                card.addEventListener("mouseleave", () => card.classList.remove("ag-edge-hover"));
                card.addEventListener("mousedown", (e) => {
                    if (e.button !== 0 || !onEdge(e)) return;
                    card.draggable = true;
                    window.addEventListener("mouseup", () => { card.draggable = false; }, { once: true });
                });
                card.addEventListener("click", (e) => { if (onEdge(e)) e.stopPropagation(); }, true);   // grabbing the edge never folds the card
                card.addEventListener("dragstart", (e) => {
                    if (e.target !== card) return;
                    drag = name;
                    if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setDragImage(head, 20, head.offsetHeight / 2);   // header only, not a huge ghost
                        try { e.dataTransfer.setData("text/plain", name); } catch (err) { /* ignore */ }
                    }
                    card.classList.add("ag-dragging");
                    // Deferred: changing the layout inside dragstart cancels the drag in Chrome.
                    setTimeout(() => { if (drag) root.classList.add("ag-card-moving"); }, 0);
                });
                card.addEventListener("dragend", () => { card.draggable = false; finish(); });
                const isBefore = (e) => { const r = card.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; };
                card.addEventListener("dragover", (e) => {
                    if (!drag || drag === name) return;
                    e.preventDefault();
                    root.querySelectorAll(".ag-drop-before,.ag-drop-after").forEach((el) => el.classList.remove("ag-drop-before", "ag-drop-after"));
                    card.classList.add(isBefore(e) ? "ag-drop-before" : "ag-drop-after");
                });
                card.addEventListener("drop", (e) => {
                    if (!drag || drag === name) return;
                    e.preventDefault();
                    move(drag, hostOf(card), name, isBefore(e));
                });
            });
        });
        this.applyCardOrder();
    },
});


// ---- Cancelable long runs (BATCH, RENDER ALL STATES) -------------------------------------------------------------------
extendClass(AssetGenUI, {
    beginCancelable() {
        this.cancelRequested = false;
        this._abort = (typeof AbortController !== "undefined") ? new AbortController() : null;
        const b = this.overlay && this.overlay.querySelector("#agStop");
        if (b) { b.hidden = false; b.disabled = false; }
        if (this._fitActions) this._fitActions();
    },

    endCancelable() {
        this._abort = null;
        const b = this.overlay && this.overlay.querySelector("#agStop");
        if (b) b.hidden = true;
        if (this._fitActions) this._fitActions();
    },

    async cancelBatch() {
        if (!this.busy) return;
        this.cancelRequested = true;
        const b = this.overlay && this.overlay.querySelector("#agStop");
        if (b) b.disabled = true;
        this.setStatus("Stopping… the current job is being interrupted.");
        try { if (this._abort) this._abort.abort(); } catch (e) { /* ignore */ }
        try { await assetGenClient.interrupt(); } catch (e) { /* ignore */ }
    },
});


// ---- RESTORE ALL: one button undoes every accepted portrait (and state) of the shown faction(s) -------------------------
extendClass(AssetGenUI, {
    async onRestoreAll() {
        const entry = this.currentEntry();
        if (!entry || entry.type !== "portrait" || this.busy) return;
        const cat = this.factionCategory || "all";
        const factions = cat === "all" ? this.factionIds() : [cat];
        const names = cat === "all" ? "ALL factions" : String(cat).toUpperCase();
        if (!window.confirm("Restore ALL portraits of " + names + "?\n\nEvery accepted portrait goes back to its original (or to the procedural face), and extra / state portraits made with Asset-Gen are removed.")) return;
        this.busy = true;
        this.setStatus("Restoring all portraits of " + names + "…");
        try {
            const r = await assetGenClient.restoreAll(factions.map((f) => "assets/factions/" + f + "/portraits/"));
            if (typeof factionPacks !== "undefined" && factionPacks.reload) await factionPacks.reload();
            if (typeof voxelPortrait !== "undefined" && voxelPortrait.invalidatePainted) voxelPortrait.invalidatePainted();
            this.clearStaging();
            this.stateStage = null;
            this.statesBust = Date.now();
            this.setStatus("Restored " + r.restored + " file(s) of " + names + (r.restored ? "" : " — nothing had been replaced"));
            this.renderList();
            this.renderDetail();
        } catch (e) {
            this.setStatus(String(e && e.message || e));
        } finally {
            this.busy = false;
        }
    },
});


// ---- USAGE: how often every graphic is referenced in the game code, and in how many sections -------------------------
// The feature bundles (the code the game really runs) are scanned once. A "section" is a feature folder (ui/home-station,
// game/bullets, core, ...). Asset-Gen itself, the registry and dev defaults do not count as use.
const AG_USAGE_BUNDLES = ["deferred-boot", "deferred-station", "deferred-galaxy", "deferred-profiles", "deferred-combat", "deferred-editors"];
const AG_USAGE_SKIP = /asset-gen|dev-defaults|dev-library|\/dev-|theme-editor/;
// Does the game load / draw the files this category writes?  (checked in sprite-loader, faction-gui, factionPacks)
const AG_USAGE_STATUS = {
    portrait: { ok: true, note: "assets/factions/<f>/portraits/NN.png: loaded through factionPacks → voxelPortrait (painted portrait + states)" },
    backdrop: { ok: false, note: "assets/factions/<f>/backdrops: NOT read by the game; the animated backdrops are drawn procedurally (VXP.background)" },
    mount: { ok: true, note: "assets/modules/sprites: PNG override, loaded from its manifest.json" },
    icon: { ok: true, note: "assets/icons/sprites: PNG override, loaded from its manifest.json" },
    ability: { ok: true, note: "assets/icons/sprites: PNG override, loaded from its manifest.json" },
    ship: { ok: true, note: "assets/ships/sprites: loaded by the sprite loader" },
    shipSegment: { ok: true, note: "assets/ships/sprites: loaded by the sprite loader" },
    enemy: { ok: true, note: "assets/ships/sprites: loaded by the sprite loader" },
    factionShip: { ok: true, note: "assets/ships/sprites: loaded by the sprite loader" },
    faction: { ok: true, note: "assets/icons/sprites: emblem PNG override" },
    weapon: { ok: true, note: "assets/icons/sprites: the weapon's shot icon (the old assets/weapons set is no longer loaded)" },
    planet: { ok: false, note: "assets/levels/sprites: NOT loaded by any loader; planets are drawn procedurally (planet SVGs)" },
    obstacle: { ok: true, note: "assets/obstacles/sprites: PNG override, loaded from its manifest.json" },
    bezel: { ok: true, note: "assets/ui/<faction>-bezel-art.svg: loaded by faction-gui" },
    station: { ok: true, note: "assets/stations/sprites: the station floating at the faction homeworld" },
};
// Graphics whose keys are built at run time ("enemy-" + faction + ...): counted by the code that handles the whole family.
const AG_USAGE_FAMILY = {
    portrait: /voxelPortrait|heroPortrait|\bVXP\b|factionPacks/g,
    backdrop: /VXP\.background|\bbgv\b/g,
    ship: /shipAssetLoader|getShipSprite|enemyClass|factionShipStyles|enemy-[a-z]+-/g,
    shipSegment: /shipSegment|hullSegment|segmentSprite/g,
    enemy: /enemyClass|factionShipStyles|enemy-[a-z]+-/g,
    factionShip: /enemyClass|factionShipStyles|enemy-[a-z]+-/g,
    planet: /planetIconHtml|drawPlanet|planetSprite|planet-svgs|planetSvg/g,
    obstacle: /drawObstacle|obstacles?\/sprites|asteroid/g,
    bezel: /bezel/gi,
};
const AG_USAGE_KEYED = new Set(["mount", "icon", "ability", "weapon", "faction"]);

extendClass(AssetGenUI, {
    usageSection(path) {
        const p = String(path || "").replace(/\?.*$/, "").split("/");
        if (p[1] === "ui") return p.length > 3 ? "ui/" + p[2] : "ui/" + String(p[2] || "").replace(/\.js$/, "");
        if (p[1] === "game" || p[1] === "graphics") return p.length > 3 ? p[1] + "/" + p[2] : p[1];
        return p[1] || "core";
    },

    /** Loads the bundle sources once → { files: [{path, section, text}] }. */
    async ensureUsageIndex() {
        if (this._usageIndex) return this._usageIndex;
        if (this._usagePromise) return this._usagePromise;
        this._usagePromise = (async () => {
            const files = [];
            for (const name of AG_USAGE_BUNDLES) {
                let txt = "";
                try { txt = await (await fetch("js/bundles/" + name + ".js")).text(); } catch (e) { continue; }
                const parts = txt.split(/\/\* --- ([^*]+?) --- \*\//);
                for (let i = 1; i + 1 < parts.length; i += 2) {
                    const path = parts[i].trim();
                    if (AG_USAGE_SKIP.test(path) || /^js\/graphics\/asset-gen/.test(path)) continue;
                    files.push({ path: path, section: this.usageSection(path), text: parts[i + 1] });
                }
            }
            this._usageIndex = { files: files, cache: new Map() };
            return this._usageIndex;
        })();
        return this._usagePromise;
    },

    /** { hits, files, sections: Map(section → hits) } for a list of regexes (global) or literal needles. */
    usageCount(rxList) {
        const idx = this._usageIndex;
        const out = { hits: 0, files: 0, sections: new Map() };
        if (!idx) return out;
        idx.files.forEach((f) => {
            let n = 0;
            rxList.forEach((rx) => { rx.lastIndex = 0; const m = f.text.match(rx); if (m) n += m.length; });
            if (n) { out.hits += n; out.files += 1; out.sections.set(f.section, (out.sections.get(f.section) || 0) + n); }
        });
        return out;
    },

    usageNeedles(entry) {
        const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const keys = new Set();
        [entry.spriteKey, entry.fileId].forEach((k) => { if (k && !/^\d+$/.test(String(k)) && String(k).length > 3) keys.add(String(k)); });
        if (entry.type === "faction" && entry.id) keys.add("faction" + String(entry.id).replace(/^faction-/, "").replace(/^./, (c) => c.toUpperCase()));
        return [...keys].map((k) => new RegExp("[\"'`]" + esc(k) + "[\"'`]", "g"));
    },

    /** Usage of one entry (keyed graphics) or of its whole family (graphics whose keys are built at run time). */
    usageOf(entry) {
        const idx = this._usageIndex;
        if (!idx || !entry) return null;
        const hit = idx.cache.get(entry.type + "|" + entry.id);
        if (hit) return hit;
        let u;
        if (AG_USAGE_KEYED.has(entry.type)) {
            u = this.usageCount(this.usageNeedles(entry));
            u.scope = "graphic";
        } else {
            const famKey = "family|" + entry.type;
            u = idx.cache.get(famKey);
            if (!u) { u = this.usageCount([AG_USAGE_FAMILY[entry.type] || /$^/g]); u.scope = "family"; idx.cache.set(famKey, u); }
        }
        idx.cache.set(entry.type + "|" + entry.id, u);
        return u;
    },

    usageText(entry) {
        const u = this.usageOf(entry);
        if (!u) return "";
        const secs = [...u.sections.entries()].sort((a, b) => b[1] - a[1]);
        return (u.scope === "family" ? "Whole category (keys built at run time): " : "") + u.hits + " references in " + u.files + " files, "
            + u.sections.size + " sections" + (secs.length ? "\n" + secs.map((s) => s[0] + " ×" + s[1]).join("\n") : "");
    },

    /** Small "×N" badge on a list row; filled as soon as the index is there. */
    addUsageBadge(row, entry) {
        const b = document.createElement("span");
        b.className = "ag-use";
        const paint = () => {
            const u = this.usageOf(entry);
            if (!u) return;
            const status = AG_USAGE_STATUS[entry.type];
            // The usage numbers are part of the row tooltip.
            row.title = entry.label + "\n" + this.usageText(entry);
            if (status && !status.ok) { b.textContent = "unused"; b.classList.add("is-zero"); }
            else if (u.scope === "family") { b.remove(); return; }   // nothing per-graphic to show: tooltip only
            else { b.textContent = "×" + u.hits + " · " + u.sections.size + "§"; if (!u.hits) b.classList.add("is-zero"); }
            b.title = this.usageText(entry);
        };
        // Paint badges in small batches per frame (the regex scan per row froze the list on first open).
        if (!this._badgeQ) this._badgeQ = [];
        const q = this._badgeQ;
        const pump = () => {
            this._badgePumping = false;
            const t0 = performance.now();
            while (q.length && performance.now() - t0 < 8) { const f = q.shift(); if (f.b.isConnected) f.paint(); }
            if (q.length) { this._badgePumping = true; requestAnimationFrame(pump); }
        };
        const enqueue = () => { q.push({ b, paint }); if (!this._badgePumping) { this._badgePumping = true; requestAnimationFrame(pump); } };
        if (this._usageIndex) enqueue(); else this.ensureUsageIndex().then(enqueue);
        row.appendChild(b);
    },

    /** Full overview of every category: where it is used, whether the game loads its files, and the per-graphic numbers. */
    async showUsageReport() {
        await this.ensureUsageIndex();
        const reg = assetGenRegistry;
        const lines = ["GRAPHICS USAGE (references in the code that the game runs · sections = feature folders)", ""];
        const types = reg.getTypes().map((t) => t.id);
        types.forEach((type) => {
            const list = (reg.list ? reg.list(type) : []) || [];
            const st = AG_USAGE_STATUS[type];
            const fam = AG_USAGE_FAMILY[type] ? this.usageCount([AG_USAGE_FAMILY[type]]) : null;
            lines.push("== " + type.toUpperCase() + " · " + list.length + " graphics · " + (st ? (st.ok ? "IN USE" : "NOT USED") : "?"));
            if (st) lines.push("   " + st.note);
            if (fam) lines.push("   whole category: " + fam.hits + " references, " + fam.files + " files, " + fam.sections.size + " sections: "
                + [...fam.sections.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map((s) => s[0] + " ×" + s[1]).join(", "));
            if (AG_USAGE_KEYED.has(type)) {
                const rows = list.map((e) => ({ e: e, u: this.usageOf(e) })).sort((a, b) => a.u.hits - b.u.hits);
                const unused = rows.filter((r) => !r.u.hits);
                lines.push("   per graphic: " + (list.length - unused.length) + " referenced, " + unused.length + " never by name");
                rows.slice(0, 40).forEach((r) => lines.push("     " + (r.e.spriteKey || r.e.id) + ": ×" + r.u.hits + " · " + r.u.files + " files · " + r.u.sections.size + " sections"));
                if (rows.length > 40) lines.push("     … " + (rows.length - 40) + " more (top: " + rows.slice(-3).map((r) => (r.e.spriteKey || r.e.id) + " ×" + r.u.hits).join(", ") + ")");
            }
            lines.push("");
        });
        const text = lines.join("\n");
        let box = this.overlay.querySelector("#agUsageReport");
        if (!box) {
            box = document.createElement("div");
            box.id = "agUsageReport";
            box.className = "ag-usage-report";
            box.innerHTML = '<div class="ag-usage-bar"><b>GRAPHICS USAGE</b><button type="button" data-copy>COPY</button><button type="button" data-close>CLOSE</button></div><pre></pre>';
            box.querySelector("[data-close]").addEventListener("click", () => { box.hidden = true; });
            box.querySelector("[data-copy]").addEventListener("click", () => { try { navigator.clipboard.writeText(box.querySelector("pre").textContent); } catch (e) { /* ignore */ } });
            this.overlay.appendChild(box);
        }
        box.querySelector("pre").textContent = text;
        box.hidden = false;
    },
});


// ---- Collapsible columns: a thin strip in front of each column hides / shows it (state remembered) -------------------------
const AG_COL_KEY = "vf_asset_gen_cols_v1";
extendClass(AssetGenUI, {
    bindColumnCollapse() {
        const root = this.overlay;
        const wrap = root && root.querySelector(".ag-library > .ag-col");
        if (!wrap) return;
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem(AG_COL_KEY) || "{}") || {}; } catch (e) { saved = {}; }
        // Draggable border between TYPE and LIST: drag the bar at the bottom of the TYPE card (height remembered).
        const tc = root.querySelector("#agSectionTypes");
        if (tc && !tc.querySelector(".ag-split")) {
            const body = tc.querySelector(".ag-card-body");
            const grip = document.createElement("div");
            grip.className = "ag-split"; grip.title = "Drag to resize TYPE / LIST (double-click: reset)";
            tc.appendChild(grip);
            const setH = (h) => {
                if (h == null) { tc.style.flex = ""; tc.style.height = ""; tc.style.maxHeight = ""; if (body) { body.style.overflowY = ""; } return; }
                tc.style.flex = "0 0 auto"; tc.style.height = h + "px"; tc.style.maxHeight = "none";
                if (body) { body.style.overflowY = "auto"; body.style.maxHeight = Math.max(30, h - 44) + "px"; }
            };
            if (saved.typeH) setH(saved.typeH);
            const store = (h) => { saved.typeH = h; try { localStorage.setItem(AG_COL_KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ } };
            grip.addEventListener("dblclick", () => { setH(null); if (body) body.style.maxHeight = ""; store(0); });
            grip.addEventListener("pointerdown", (ev) => {
                ev.preventDefault(); grip.setPointerCapture(ev.pointerId);
                const y0 = ev.clientY, h0 = tc.getBoundingClientRect().height;
                const mv = (e) => setH(Math.max(70, Math.round(h0 + e.clientY - y0)));
                const up = () => { grip.removeEventListener("pointermove", mv); grip.removeEventListener("pointerup", up); store(parseInt(tc.style.height, 10) || 0); };
                grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up);
            });
        }
        // Column widths: the collapse strips ARE the borders (drag = resize the column left of the strip, click = hide / show).
        // Per strip: the columns left of it, nearest first. Collapsed ones are skipped, so adjacent strips act as one border.
        const SIDE = [".ag-side", "sideW", 64], MID = [".ag-list-wrap", "midW", 120];
        const WIDTHS = { mid: [SIDE], view: [MID, SIDE] };
        const setW = (col, w) => {
            if (!w) { col.style.flex = ""; col.style.minWidth = ""; col.style.maxWidth = ""; return; }
            col.style.flex = "0 0 " + w + "px"; col.style.minWidth = "0"; col.style.maxWidth = "none";
        };
        [SIDE, MID].forEach((d) => {
            const col = wrap.querySelector(":scope > " + d[0]);
            if (col && saved[d[1]]) setW(col, saved[d[1]]);
        });
        [[".ag-side", "side", "TYPE · LIST"], [".ag-list-wrap", "mid", "OPTIONS"], [".ag-preview-wrap", "view", "PREVIEW"]].forEach((c) => {
            const col = wrap.querySelector(":scope > " + c[0]);
            if (!col || col.previousElementSibling && col.previousElementSibling.classList.contains("ag-colbar")) return;
            // A div, not a <button>: elements inside a button get neither :hover nor clicks in some browsers.
            const bar = document.createElement("div");
            bar.className = "ag-colbar";
            bar.setAttribute("role", "button");
            bar.tabIndex = 0;
            bar.addEventListener("keydown", (e) => { if (e.target === bar && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); bar.click(); } });
            // Collapsed strip: show the icons of the cards inside that column (in their current order).
            const icons = () => {
                if (this._quick && this._quick.bar === bar) return;   // its card is out in the quick menu: keep the strip as is
                // Column without any content for this type (OPTIONS for items): no strip, there is nothing to open.
                bar.hidden = c[1] === "mid" && !col.querySelector(":scope > .ag-card:not([hidden]):not(.ag-home-off), :scope > .ag-faction-chrome:not([hidden]), :scope > .ag-portrait-chrome:not([hidden])");
                const old = bar.querySelector(".ag-colbar-icons");
                if (old) old.remove();
                if (!col.classList.contains("ag-col-collapsed")) return;
                const host = document.createElement("span");
                host.className = "ag-colbar-icons";
                Array.from(col.querySelectorAll(".ag-card[data-section]"))
                    .filter((card) => !card.closest("[hidden]") && !card.classList.contains("ag-home-off"))
                    .sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0))
                    .forEach((card) => {
                        const img = card.querySelector(":scope > .ag-card-header > .ag-icon");
                        if (!img) return;
                        const i = img.cloneNode(true);
                        const t = card.querySelector(":scope > .ag-card-header > .ag-card-title");
                        i.title = t ? t.textContent.trim() : card.dataset.section;
                        i.style.setProperty("--agc", getComputedStyle(card).borderLeftColor || "#888");   // card colour
                        // Click on the icon: that card as a quick menu beside the strip (the column stays collapsed).
                        i.setAttribute("role", "button");
                        i.tabIndex = 0;
                        ["pointerdown", "mousedown"].forEach((ev) => i.addEventListener(ev, (e) => e.stopPropagation()));
                        const openIt = (e) => { e.preventDefault(); e.stopPropagation(); this.toggleQuickCard(card, bar, i); };
                        i._agOpen = openIt;
                        i.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") openIt(e); });
                        host.appendChild(i);
                    });
                bar.appendChild(host);
            };
            new MutationObserver(icons).observe(col, { subtree: true, attributes: true, attributeFilter: ["hidden", "class"], childList: true });
            const apply = (collapsed) => {
                col.classList.toggle("ag-col-collapsed", collapsed);
                bar.classList.toggle("ag-on", collapsed);
                bar.innerHTML = '<span class="ag-colbar-ch">' + (collapsed ? "▸" : "◂") + '</span><span class="ag-colbar-t">' + c[2] + "</span>";
                bar.title = (collapsed ? "Show " : "Hide ") + c[2] + (c[1] === "side" ? "" : " · drag to resize");
                bar.setAttribute("aria-expanded", collapsed ? "false" : "true");
            };
            apply(!!saved[c[1]]);
            icons();
            const iconAt = (e) => (e.clientX || e.clientY) && Array.from(bar.querySelectorAll(".ag-colbar-icons .ag-icon")).find((i) => {
                const r = i.getBoundingClientRect();
                return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
            });
            const drag = WIDTHS[c[1]];
            let dragged = false;
            if (drag) {
                bar.classList.add("ag-colbar-drag");
                bar.addEventListener("pointerdown", (ev) => {
                    const open = (d) => {
                        const el = wrap.querySelector(":scope > " + d[0] + ":not(.ag-col-collapsed)");
                        return el && el.offsetWidth ? el : null;   // an empty (hidden) column cannot be resized
                    };
                    const hit = drag.find(open);
                    dragged = false;
                    if (ev.button !== 0 || !hit || iconAt(ev)) return;   // on an icon: no resize
                    const target = open(hit);
                    const x0 = ev.clientX, w0 = target.getBoundingClientRect().width;
                    const mv = (e) => {
                        if (!dragged && Math.abs(e.clientX - x0) < 4) return;
                        dragged = true;
                        setW(target, Math.max(hit[2], Math.round(w0 + e.clientX - x0)));
                    };
                    const up = () => {
                        window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up);
                        if (!dragged) return;
                        saved[hit[1]] = Math.round(target.getBoundingClientRect().width);
                        try { localStorage.setItem(AG_COL_KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ }
                    };
                    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
                });
            }
            bar.addEventListener("click", (ev0) => {
                if (dragged) { dragged = false; return; }   // that was a resize, not a click
                // Hit test by position: not every browser delivers clicks to elements inside a <button>.
                const hit = iconAt(ev0);
                if (hit) { hit._agOpen(ev0); return; }
                this.closeQuickCard();
                const next = !col.classList.contains("ag-col-collapsed");
                apply(next);
                icons();
                saved[c[1]] = next;
                try { localStorage.setItem(AG_COL_KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ }
            });
            wrap.insertBefore(bar, col);
        });
    },
});


// ---- ENVIRONMENTS: per planet, edit the background layers and the obstacle set right in the generator ---------------------
extendClass(AssetGenUI, {
    renderEnvPanel(entry) {
        let box = this.overlay.querySelector("#agEnvPanel");
        const on = !!(entry && entry.type === "environment" && typeof planetConfigManager !== "undefined");
        if (!on) { if (box) box.hidden = true; return; }
        if (!box) {
            const top = this.overlay.querySelector(".ag-preview-top");
            if (!top) return;
            box = document.createElement("div");
            box.id = "agEnvPanel"; box.className = "ag-env-panel";
            top.insertBefore(box, top.firstChild);
        }
        box.hidden = false;
        const pm = planetConfigManager;
        const cfg = JSON.parse(JSON.stringify(pm.getConfig(entry.id) || {}));
        const patterns = pm.getAllPatternIds ? pm.getAllPatternIds() : [];
        let timer = null;
        const commit = (refresh) => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                try { pm.setConfig(entry.id, cfg); if (pm.saveGalaxies) pm.saveGalaxies(); } catch (e) { this.setStatus("Save failed: " + (e && e.message || e)); return; }
                this.setStatus("Saved environment " + entry.id);
                const th = this.overlay.querySelector('#agList [data-id="' + entry.id + '"] .ag-thumb');
                if (th) this.drawThumbInto(th, entry, 56);
                this.drawCurrentPreview(entry);
                if (refresh) this.renderEnvPanel(entry);
            }, 250);
        };
        const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
        const num = (obj, key, min, max, step) => {
            const i = el("input"); i.type = "number"; i.min = min; i.max = max; i.step = step; i.value = obj[key] != null ? obj[key] : 0;
            i.addEventListener("input", () => { obj[key] = Number(i.value); commit(false); });
            return i;
        };
        box.innerHTML = "";
        box.appendChild(el("div", "ag-env-title", "ENVIRONMENT · " + String(cfg.name || entry.id).toUpperCase()));

        // Backgrounds
        const bgs = el("div", "ag-env-sec"); bgs.style.setProperty("--tc", "#4fd1b8");
        bgs.appendChild(el("div", "ag-env-head", "BACKGROUNDS"));
        (cfg.backgroundLayers || []).forEach((layer, i) => {
            const row = el("div", "ag-env-row");
            const vis = el("input"); vis.type = "checkbox"; vis.checked = layer.visible !== false;
            vis.addEventListener("change", () => { layer.visible = vis.checked; commit(false); });
            const sel = el("select");
            const ids = patterns.indexOf(layer.pattern) >= 0 ? patterns : [layer.pattern].concat(patterns);
            ids.forEach((id) => { const o = el("option", null, id); o.value = id; if (id === layer.pattern) o.selected = true; sel.appendChild(o); });
            sel.addEventListener("change", () => { layer.pattern = sel.value; commit(false); });
            const op = el("input"); op.type = "range"; op.min = 0; op.max = 1; op.step = 0.01; op.value = layer.opacity != null ? layer.opacity : 0.2; op.title = "opacity";
            op.addEventListener("input", () => { layer.opacity = Number(op.value); commit(false); });
            const del = el("button", "ag-env-x", "✕"); del.type = "button"; del.title = "Remove layer";
            del.addEventListener("click", () => { cfg.backgroundLayers.splice(i, 1); commit(true); });
            row.append(vis, sel, op, el("span", "ag-env-lbl", "SPD"), num(layer, "speed", 0, 5, 0.05), del);
            bgs.appendChild(row);
        });
        const addBg = el("button", "ag-env-add", "+ BACKGROUND"); addBg.type = "button";
        addBg.addEventListener("click", () => {
            cfg.backgroundLayers = cfg.backgroundLayers || [];
            cfg.backgroundLayers.push({ pattern: patterns[0] || "stars", speed: 0.3, opacity: 0.15, scale: 1, visible: true, colorSource: "primary", color: null, height: 300, y: 0 });
            commit(true);
        });
        bgs.appendChild(addBg);
        box.appendChild(bgs);

        // Obstacles
        const obs = el("div", "ag-env-sec"); obs.style.setProperty("--tc", "#b9a58a");
        obs.appendChild(el("div", "ag-env-head", "OBSTACLES"));
        const known = (this.constructor && assetGenRegistry.listObstacles) ? assetGenRegistry.listObstacles() : [];
        (cfg.obstacles || []).forEach((o, i) => {
            const row = el("div", "ag-env-row");
            const th = el("span", "ag-env-th");
            const ent = known.find((k) => k.id === o.type) || { type: "obstacle", id: o.type, obstacleSprite: o.sprite, obstacleKind: o.kind };
            this.drawThumbInto(th, ent, 24);
            const sel = el("select");
            const types = known.map((k) => k.id); if (types.indexOf(o.type) < 0) types.unshift(o.type);
            types.forEach((id) => { const op = el("option", null, id); op.value = id; if (id === o.type) op.selected = true; sel.appendChild(op); });
            sel.addEventListener("change", () => { o.type = sel.value; const k = known.find((x) => x.id === sel.value); if (k) { o.kind = k.obstacleKind || o.kind; if (k.obstacleSprite) o.sprite = k.obstacleSprite; } commit(true); });
            const del = el("button", "ag-env-x", "✕"); del.type = "button"; del.title = "Remove obstacle";
            del.addEventListener("click", () => { cfg.obstacles.splice(i, 1); commit(true); });
            row.append(th, sel, el("span", "ag-env-lbl", "WGT"), num(o, "weight", 0, 20, 1), el("span", "ag-env-lbl", "SPD"), num(o, "speed", 0, 5, 0.05), el("span", "ag-env-lbl", "HP"), num(o, "health", 1, 99, 1), del);
            obs.appendChild(row);
        });
        const addOb = el("button", "ag-env-add", "+ OBSTACLE"); addOb.type = "button";
        addOb.addEventListener("click", () => {
            cfg.obstacles = cfg.obstacles || [];
            const base = cfg.obstacles[0] ? JSON.parse(JSON.stringify(cfg.obstacles[0])) : { kind: "asteroid", type: "small_asteroid", weight: 1, direction: "ltr", speed: 0.8, width: 7, height: 7, destructible: true, health: 1, sprite: "obstacleSmall", opacity: 1 };
            base.id = "o" + (cfg.obstacles.length + 1) + "_" + Date.now().toString(36).slice(-3);
            cfg.obstacles.push(base); commit(true);
        });
        obs.appendChild(addOb);
        box.appendChild(obs);
    },
});


// ---- ITEM STYLE card: material / shape / colours / glow / wear ... for item icons (the view is always top-down) -----------
const AG_ITEM_STYLE_KEY = "vf_ag_item_style_v1";
const AG_ITEM_STYLE_LABELS = { shape: "SHAPE", material: "MATERIAL", palette: "COLOUR", glow: "GLOW", wear: "WEAR", detail: "DETAIL", outline: "OUTLINE", shading: "SHADING", light: "LIGHT FROM" };
extendClass(AssetGenUI, {
    loadItemStyle() {
        try { return JSON.parse(localStorage.getItem(AG_ITEM_STYLE_KEY) || "{}") || {}; } catch (e) { return {}; }
    },

    saveItemStyle(st) {
        try { localStorage.setItem(AG_ITEM_STYLE_KEY, JSON.stringify(st || {})); } catch (e) { /* ignore */ }
    },

    /** Prompt for one entry: items are composed from the ITEM STYLE card, everything else keeps its own prompt. */
    composePrompt(entry) {
        if (entry && entry.type === "item" && typeof assetGenRegistry !== "undefined" && assetGenRegistry.itemPrompt) {
            return assetGenRegistry.itemPrompt(entry.partKind || "ability", entry.itemName || entry.label || "part", this.loadItemStyle());
        }
        if (entry && entry.type === "portrait" && this.composePortraitPrompt) return this.composePortraitPrompt(entry);
        if (entry && entry.type === "station") return this.composeStationPrompt(entry);
        if (entry && entry.kitId) return this.composeAreaPrompt(entry);
        return (entry && entry.promptSuffix) || "";
    },

    renderItemStyle(entry) {
        const card = this.overlay && this.overlay.querySelector("#agSectionItemStyle");
        if (!card) return;
        const on = !!(entry && entry.type === "item");
        card.hidden = !on;
        if (!on) return;
        const grid = card.querySelector("#agItemStyleGrid");
        const opts = (typeof assetGenRegistry !== "undefined" && assetGenRegistry.ITEM_STYLE_OPTS) || {};
        const st = this.loadItemStyle();
        const key = JSON.stringify(st);
        if (grid.dataset.key === key) return;
        grid.dataset.key = key;
        grid.innerHTML = "";
        Object.keys(AG_ITEM_STYLE_LABELS).forEach((k) => {
            const list = opts[k]; if (!list) return;
            const f = document.createElement("div");
            f.className = "ag-field";
            const l = document.createElement("label"); l.textContent = AG_ITEM_STYLE_LABELS[k];
            const sel = document.createElement("select");
            list.forEach((v) => { const o = document.createElement("option"); o.value = v; o.textContent = v; sel.appendChild(o); });
            sel.value = st[k] && list.indexOf(st[k]) >= 0 ? st[k] : list[0];
            sel.addEventListener("change", () => {
                const cur = this.loadItemStyle(); cur[k] = sel.value; this.saveItemStyle(cur);
                grid.dataset.key = JSON.stringify(cur);
                const prompt = this.overlay.querySelector("#agPrompt");
                const e = this.currentEntry && this.currentEntry();
                if (prompt && e) { prompt.value = this.composePrompt(e); this._promptEdited = false; this._promptFor = e.id; }
            });
            f.appendChild(l); f.appendChild(sel); grid.appendChild(f);
        });
    },

    resetItemStyle() {
        this.saveItemStyle({});
        const e = this.currentEntry && this.currentEntry();
        const prompt = this.overlay && this.overlay.querySelector("#agPrompt");
        if (prompt && e) { prompt.value = this.composePrompt(e); this._promptEdited = false; this._promptFor = e.id; }
        this.renderItemStyle(e);
    }
});


// ---- Preview tools: pan / zoom in the big CURRENT view --------------------
extendClass(AssetGenUI, {
    /** Start view of an entry: the cached zoom / position if there is one, else "fit" (base) at the given default. */
    newPanZoom(id, def) {
        let v = null;
        try { v = JSON.parse(localStorage.getItem("vf_ag_preview_zoom_v1") || "null"); } catch (e) { v = null; }
        // Hand-set zoom and position belong to the entry they were made on: another graphic starts centred and fitted.
        if (v && v.s > 0 && v.id === id) return { id: id, s: v.s, base: 0, x: v.x || 0, y: v.y || 0 };
        return { id: id, s: def, base: def, x: 0, y: 0 };
    },

    savePanZoom(clear) {
        try {
            if (clear) localStorage.removeItem("vf_ag_preview_zoom_v1");
            else if (this._pz) localStorage.setItem("vf_ag_preview_zoom_v1", JSON.stringify({ id: this._pz.id, s: this._pz.s, x: this._pz.x, y: this._pz.y }));
        } catch (e) { /* ignore */ }
    },

    applyPreviewPanZoom() {
        const z = this.overlay && this.overlay.querySelector("#agCurrent .ag-zoom");
        const pz = this._pz;
        if (!z || !pz) return;
        // The middle of the graphic never leaves the viewport, so it cannot be dragged or zoomed out of sight.
        const big = z.parentNode;
        if (big && big.clientWidth && big.clientHeight) {
            pz.x = Math.max(-big.clientWidth / 2, Math.min(big.clientWidth / 2, pz.x));
            pz.y = Math.max(-big.clientHeight / 2, Math.min(big.clientHeight / 2, pz.y));
        }
        z.style.transform = "translate(-50%, -50%) translate(" + Math.round(pz.x) + "px," + Math.round(pz.y) + "px) scale(" + pz.s + ")";
    },

    bindPreviewTools() {
        const box = this.overlay && this.overlay.querySelector("#agCurrent");
        if (box && !box._pzBound) {
            box._pzBound = true;
            box.title = "Wheel: zoom · drag (left or right button): move · double-click: reset";
            box.addEventListener("contextmenu", (e) => { if (e.target.closest(".ag-big")) e.preventDefault(); });
            box.addEventListener("wheel", (e) => {
                const big = e.target.closest(".ag-big");
                if (!big || !this._pz) return;
                e.preventDefault();
                const pz = this._pz, r = big.getBoundingClientRect();
                const mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
                const next = Math.max(0.25, Math.min(16, pz.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
                const f = next / pz.s;
                pz.x = mx - (mx - pz.x) * f; pz.y = my - (my - pz.y) * f; pz.s = next;
                this.applyPreviewPanZoom();
                this.savePanZoom();
            }, { passive: false });
            box.addEventListener("pointerdown", (e) => {
                const big = e.target.closest(".ag-big");
                if (!big || !this._pz || (e.button !== 0 && e.button !== 2)) return;   // left or right button pans
                e.preventDefault();
                const pz = this._pz, x0 = e.clientX - pz.x, y0 = e.clientY - pz.y;
                big.classList.add("is-panning");
                const mv = (ev) => { pz.x = ev.clientX - x0; pz.y = ev.clientY - y0; this.applyPreviewPanZoom(); };
                const up = () => { this.savePanZoom(); big.classList.remove("is-panning"); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
                window.addEventListener("pointermove", mv);
                window.addEventListener("pointerup", up);
            });
            box.addEventListener("dblclick", (e) => {
                if (!e.target.closest(".ag-big") || !this._pz) return;
                const big = e.target.closest(".ag-big"), z = big.querySelector(".ag-zoom");
                if (!(this._pz.base > 0) && z) this._pz.base = Math.max(0.25, Math.min((big.clientWidth - 4) / z.offsetWidth, (big.clientHeight - 4) / z.offsetHeight));
                this._pz.s = this._pz.base; this._pz.x = 0; this._pz.y = 0;
                this.applyPreviewPanZoom();
                this.savePanZoom(true);
            });
        }
    }
});


// ---- Inventory preview: S / M / L on a normal slot grid, each toggleable and movable (test only, nothing saved in game) --
const AG_INV = { cell: 48, cols: 6, rows: 6, key: "vf_ag_inv_sizes_v1" };
const AG_INV_SIZES = [
    { n: "S", span: [1, 1], at: { x: 0, y: 0 } },
    { n: "M", span: [1, 2], at: { x: 2, y: 0 } },
    { n: "L", span: [2, 2], at: { x: 4, y: 0 } }
];
extendClass(AssetGenUI, {
    /** Pixel painter for the item art of one size (0 S · 1 M · 2 L). */
    openPainter(entry, lv) {
        const part = this.itemPartOf(entry);
        const span = AG_INV_SIZES[lv].span, w = span[0] * AG_INV.cell - 6, h = span[1] * AG_INV.cell - 6;
        const color = (physicalItem.partColor && physicalItem.partColor(part.kind, part.id, "#c08cff")) || "#c08cff";
        const urlOf = (opts) => (/url\(([^)]+)\)/.exec(physicalItem.wrap(part.kind, part.id, w, h, color, "", opts)) || [])[1];
        const cv = document.createElement("canvas");
        const g = cv.getContext("2d", { willReadFrequently: true });
        const undo = [];
        let tool = "pen", ink = color, down = false;

        const box = document.createElement("div");
        box.className = "ag-paint";
        box.innerHTML = '<div class="ag-paint-win" role="dialog" aria-label="Item painter">'
            + '<div class="ag-paint-title"></div>'
            + '<div class="ag-paint-tools"><button type="button" data-tool="pen" class="ag-on">PEN</button><button type="button" data-tool="erase">ERASE</button>'
            + '<button type="button" data-tool="pick">PICK</button><input type="color" aria-label="Colour"><button type="button" data-act="undo">UNDO</button></div>'
            + '<div class="ag-paint-swatches"></div><div class="ag-paint-stage"></div>'
            + '<div class="ag-paint-foot"><button type="button" data-act="cancel">CANCEL</button><button type="button" data-act="reset">RESET TO DRAWN</button>'
            + '<button type="button" data-act="save">SAVE</button></div></div>';
        box.querySelector(".ag-paint-title").textContent = entry.label + " · " + AG_INV_SIZES[lv].n;
        const colorIn = box.querySelector("input[type=color]");
        const hex = (c) => "#" + [c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, "0")).join("");
        const setInk = (c) => { ink = c; if (/^#[0-9a-f]{6}$/i.test(c)) colorIn.value = c; };
        const setTool = (t) => { tool = t; box.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("ag-on", b.dataset.tool === t)); };
        setInk(color);
        colorIn.addEventListener("input", () => { ink = colorIn.value; setTool("pen"); });

        const load = (url) => {
            const img = new Image();
            img.onload = () => {
                cv.width = img.width; cv.height = img.height;
                g.clearRect(0, 0, cv.width, cv.height);
                g.drawImage(img, 0, 0);
                const scale = Math.max(2, Math.floor(Math.min(480 / cv.width, 480 / cv.height)));
                cv.style.width = cv.width * scale + "px"; cv.style.height = cv.height * scale + "px";
                // Swatches: the colours already used in this picture (most frequent first).
                const d = g.getImageData(0, 0, cv.width, cv.height).data, count = new Map();
                for (let i = 0; i < d.length; i += 4) {
                    if (d[i + 3] < 200) continue;
                    const c = hex([d[i], d[i + 1], d[i + 2]]);
                    count.set(c, (count.get(c) || 0) + 1);
                }
                const sw = box.querySelector(".ag-paint-swatches");
                sw.innerHTML = "";
                Array.from(count).sort((a, b) => b[1] - a[1]).slice(0, 16).forEach(([c]) => {
                    const b = document.createElement("button");
                    b.type = "button"; b.style.background = c; b.title = c;
                    b.addEventListener("click", () => { setInk(c); setTool("pen"); });
                    sw.appendChild(b);
                });
            };
            img.src = url;
        };

        const paint = (e) => {
            const r = cv.getBoundingClientRect();
            const x = Math.floor((e.clientX - r.left) / r.width * cv.width), y = Math.floor((e.clientY - r.top) / r.height * cv.height);
            if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return;
            if (tool === "pick") {
                const d = g.getImageData(x, y, 1, 1).data;
                if (d[3]) { setInk(hex(d)); setTool("pen"); }
                down = false;
                return;
            }
            g.clearRect(x, y, 1, 1);
            if (tool === "pen") { g.fillStyle = ink; g.fillRect(x, y, 1, 1); }
        };
        cv.addEventListener("pointerdown", (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            if (tool !== "pick") { undo.push(g.getImageData(0, 0, cv.width, cv.height)); if (undo.length > 50) undo.shift(); }
            down = true;
            cv.setPointerCapture(e.pointerId);
            paint(e);
        });
        cv.addEventListener("pointermove", (e) => { if (down) paint(e); });
        cv.addEventListener("pointerup", () => { down = false; });

        const close = () => box.remove();
        const done = (url, msg) => {
            if (!physicalItem.setPaintedArt(part.kind, part.id, w, h, url)) { this.setStatus("Could not save (browser storage full)."); return; }
            close();
            this.renderList();
            this.renderDetail();
            this.setStatus(msg);
        };
        box.addEventListener("click", (e) => {
            const b = e.target.closest("button");
            if (!b) return;
            if (b.dataset.tool) setTool(b.dataset.tool);
            else if (b.dataset.act === "undo") { const last = undo.pop(); if (last) g.putImageData(last, 0, 0); }
            else if (b.dataset.act === "cancel") close();
            else if (b.dataset.act === "reset") done("", "Item art reset to the drawn version.");
            else if (b.dataset.act === "save") done(cv.toDataURL("image/png"), "Item art saved: " + entry.label + " · " + AG_INV_SIZES[lv].n);
        });

        box.querySelector(".ag-paint-stage").appendChild(cv);
        this.overlay.appendChild(box);
        load(urlOf({ plain: true, clean: true }));
    },

    /** Show one size (0 S · 1 M · 2 L) or all (-1) on the grid and glide onto it. */
    selectInventorySize(entry, lv) {
        const shown = this.inventorySizesShown();
        shown.forEach((v, i) => { shown[i] = lv < 0 || i === lv; });
        try { localStorage.setItem(AG_INV.key, JSON.stringify(shown)); } catch (e) { /* ignore */ }
        this._invFocusPending = true;
        this.drawCurrentPreview(entry);
    },

    inventorySizesShown() {
        if (!this._invShow) {
            let v = null;
            try { v = JSON.parse(localStorage.getItem(AG_INV.key) || "null"); } catch (e) { v = null; }
            this._invShow = Array.isArray(v) && v.length === 3 && v.filter(Boolean).length === 1 ? v.map(Boolean) : [true, true, true];
        }
        return this._invShow;
    },

    drawInventoryPreview(box, entry) {
        const C = AG_INV.cell, W = AG_INV.cols * C, H = AG_INV.rows * C;
        const part = this.itemPartOf(entry);
        const color = (physicalItem.partColor && physicalItem.partColor(part.kind, part.id, "#c08cff")) || "#c08cff";
        const shown = this.inventorySizesShown();
        const POS_KEY = "vf_ag_inv_pos_v1";   // dragged places per entry, kept across reloads
        if (!this._invPos) {
            try { this._invPos = JSON.parse(localStorage.getItem(POS_KEY) || "{}") || {}; } catch (e) { this._invPos = {}; }
        }
        const all = this._invPos[entry.id] || (this._invPos[entry.id] = AG_INV_SIZES.map((z) => ({ x: z.at.x, y: z.at.y })));

        // Keep the tiles in the ITEM card in step with the selection.
        this.overlay.querySelectorAll("#agItemStats .ag-item-variant").forEach((t, i) => t.classList.toggle("is-shown", shown[i] && !shown.every(Boolean)));

        let newRect = null;   // the fresh render on the grid (px), if any
        const stage = document.createElement("div");
        stage.className = "ag-inv-stage";
        const bar = document.createElement("div");
        bar.className = "ag-inv-bar";
        // ALL shows every size; S / M / L show only that one.
        const allOn = shown.every(Boolean);
        const allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = "ag-inv-toggle" + (allOn ? " is-on" : "");
        allBtn.setAttribute("aria-pressed", allOn ? "true" : "false");
        allBtn.textContent = "ALL";
        allBtn.title = "Show all sizes";
        allBtn.addEventListener("click", () => this.selectInventorySize(entry, -1));
        bar.appendChild(allBtn);
        AG_INV_SIZES.forEach((z, lv) => {
            const b = document.createElement("button");
            b.type = "button";
            const only = shown[lv] && !allOn;
            b.className = "ag-inv-toggle ag-sz-" + z.n.toLowerCase() + (only ? " is-on" : "");
            b.setAttribute("aria-pressed", only ? "true" : "false");
            b.innerHTML = z.n + '<span class="ag-inv-dim">' + z.span[0] + "×" + z.span[1] + "</span>";
            b.title = "Show only " + z.n;
            b.addEventListener("click", () => this.selectInventorySize(entry, lv));
            bar.appendChild(b);
        });

        const big = document.createElement("div");
        big.className = "ag-big";
        const zoom = document.createElement("div");
        zoom.className = "ag-zoom";
        zoom.style.cssText = "width:" + W + "px;height:" + H + "px";

        // FOCUS ALL: centre and zoom onto every visible part (the whole grid if all are hidden).
        const focus = document.createElement("button");
        focus.type = "button";
        focus.className = "ag-inv-toggle is-on ag-inv-focus";
        focus.innerHTML = '<svg viewBox="0 0 16 16" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M1.5 5.5v-4h4M10.5 1.5h4v4M14.5 10.5v4h-4M5.5 14.5h-4v-4"/><rect x="5.5" y="5.5" width="5" height="5"/></svg>';
        focus.setAttribute("aria-label", "Focus all");
        focus.title = "Focus all: zoom to all visible parts";
        focus.addEventListener("click", () => {
            const vis = AG_INV_SIZES.map((z, lv) => shown[lv] ? { x: all[lv].x * C, y: all[lv].y * C, w: z.span[0] * C, h: z.span[1] * C } : null).filter(Boolean);
            if (newRect) vis.push(newRect);
            const x0 = vis.length ? Math.min(...vis.map((r) => r.x)) : 0, y0 = vis.length ? Math.min(...vis.map((r) => r.y)) : 0;
            const x1 = vis.length ? Math.max(...vis.map((r) => r.x + r.w)) : W, y1 = vis.length ? Math.max(...vis.map((r) => r.y + r.h)) : H;
            const pz = this._pz;
            if (!pz) return;
            pz.s = Math.max(0.25, Math.min(8, (big.clientWidth - 24) / (x1 - x0), (big.clientHeight - 24) / (y1 - y0)));
            pz.x = (W / 2 - (x0 + x1) / 2) * pz.s;
            pz.y = (H / 2 - (y0 + y1) / 2) * pz.s;
            this.applyPreviewPanZoom();
            this.savePanZoom();
        });
        bar.appendChild(focus);
        const grid = document.createElement("div");
        grid.className = "ag-inv";
        grid.style.cssText = "width:" + W + "px;height:" + H + "px;background-size:" + C + "px " + C + "px";
        const drop = document.createElement("div");
        drop.className = "ag-inv-drop";
        drop.hidden = true;
        grid.appendChild(drop);

        AG_INV_SIZES.forEach((z, lv) => {
            if (!shown[lv]) return;
            const iw = z.span[0] * C, ih = z.span[1] * C;
            const pos = all[lv];
            const item = document.createElement("div");
            item.className = "ag-inv-item";
            item.innerHTML = physicalItem.wrap(part.kind, part.id, iw - 6, ih - 6, color, "", { plain: true, clean: true })
                + '<span class="ag-item-size ag-sz-' + z.n.toLowerCase() + '">' + z.n + "</span>";
            item.title = z.n + " · drag to move";
            const run = document.createElement("button");
            run.type = "button"; run.className = "ag-inv-redo"; run.textContent = "▶"; run.title = "Render this part";
            run.addEventListener("pointerdown", (e) => e.stopPropagation());   // not a drag of the item
            run.addEventListener("click", (e) => { e.stopPropagation(); this.onGenerate(); });
            item.appendChild(run);
            const edit = document.createElement("button");
            edit.type = "button"; edit.className = "ag-inv-redo ag-inv-edit"; edit.textContent = "✎"; edit.title = "Edit this item";
            edit.addEventListener("pointerdown", (e) => e.stopPropagation());
            edit.addEventListener("click", (e) => { e.stopPropagation(); this.openPainter(entry, lv); });
            item.appendChild(edit);
            const place = (el, x, y) => { el.style.cssText = "left:" + x + "px;top:" + y + "px;width:" + iw + "px;height:" + ih + "px"; };
            place(item, pos.x * C, pos.y * C);
            grid.appendChild(item);
            item.addEventListener("pointerdown", (e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();   // moving the item, not panning the view
                const scale = (this._pz && this._pz.s) || 1;
                const x0 = e.clientX, y0 = e.clientY, sx = pos.x * C, sy = pos.y * C;
                let nx = pos.x, ny = pos.y, free = true;
                item.classList.add("is-dragging");
                // A drop is refused when it would overlap another visible size.
                const fits = (x, y) => AG_INV_SIZES.every((o, j) => j === lv || !shown[j]
                    || x + z.span[0] <= all[j].x || all[j].x + o.span[0] <= x
                    || y + z.span[1] <= all[j].y || all[j].y + o.span[1] <= y);
                const mv = (ev) => {
                    const px = sx + (ev.clientX - x0) / scale, py = sy + (ev.clientY - y0) / scale;
                    item.style.left = px + "px"; item.style.top = py + "px";
                    nx = Math.max(0, Math.min(AG_INV.cols - z.span[0], Math.round(px / C)));
                    ny = Math.max(0, Math.min(AG_INV.rows - z.span[1], Math.round(py / C)));
                    free = fits(nx, ny);
                    drop.hidden = false;
                    place(drop, nx * C, ny * C);
                    drop.classList.toggle("is-blocked", !free);
                };
                const up = () => {
                    window.removeEventListener("pointermove", mv);
                    window.removeEventListener("pointerup", up);
                    if (free) {
                        pos.x = nx; pos.y = ny;
                        try { localStorage.setItem(POS_KEY, JSON.stringify(this._invPos)); } catch (err) { /* ignore */ }
                    }
                    drop.hidden = true;
                    item.classList.remove("is-dragging");
                    place(item, pos.x * C, pos.y * C);
                };
                window.addEventListener("pointermove", mv);
                window.addEventListener("pointerup", up);
            });
        });

        // A fresh (not yet accepted) render sits on the SAME grid, right of the current part.
        if (this.previewDataUrl) {
            const rects = AG_INV_SIZES.map((z, lv) => shown[lv] ? { x: all[lv].x, y: all[lv].y, w: z.span[0], h: z.span[1], lv: lv } : null).filter(Boolean);
            const ref = rects.find((r) => r.lv === part.level) || rects[0] || { x: 0, y: 0, w: 1, h: 1, lv: 0 };
            const w = AG_INV_SIZES[ref.lv].span[0], h = AG_INV_SIZES[ref.lv].span[1];
            const free = (x, y) => x >= 0 && y >= 0 && x + w <= AG_INV.cols && y + h <= AG_INV.rows
                && rects.every((r) => x >= r.x + r.w || x + w <= r.x || y >= r.y + r.h || y + h <= r.y);
            let at = free(ref.x + ref.w, ref.y) ? { x: ref.x + ref.w, y: ref.y } : null;
            for (let y = 0; !at && y < AG_INV.rows; y++) for (let x = 0; !at && x < AG_INV.cols; x++) if (free(x, y)) at = { x: x, y: y };
            if (at) {
                newRect = { x: at.x * C, y: at.y * C, w: w * C, h: h * C };
                const fresh = document.createElement("div");
                fresh.className = "ag-inv-new";
                fresh.style.cssText = "left:" + newRect.x + "px;top:" + newRect.y + "px;width:" + newRect.w + "px;height:" + newRect.h + "px";
                const img = document.createElement("img");
                img.src = this.previewDataUrl; img.alt = "new render"; img.draggable = false;
                const redo = document.createElement("button");
                redo.type = "button"; redo.className = "ag-inv-redo"; redo.textContent = "↻"; redo.title = "Render again";
                redo.addEventListener("pointerdown", (e) => e.stopPropagation());
                redo.addEventListener("click", () => this.onGenerate());
                fresh.append(img, redo);
                grid.appendChild(fresh);
            }
        }

        zoom.appendChild(grid);
        big.appendChild(zoom);
        stage.append(bar, big);
        box.classList.add("is-inv");
        box.appendChild(stage);
        // Too narrow for one row: the toolbar jumps out of the field and sits underneath it; back inside when there is room.
        const fitBar = () => {
            if (!stage.isConnected) { if (this._invBarObs) this._invBarObs.disconnect(); return; }
            const narrow = box.clientWidth < 320;
            if (narrow && bar.parentNode !== box.parentNode) { bar.classList.add("is-out"); box.after(bar); }
            else if (!narrow && bar.parentNode !== stage) { bar.classList.remove("is-out"); stage.prepend(bar); }
        };
        if (this._invBarObs) this._invBarObs.disconnect();
        if (window.ResizeObserver) { this._invBarObs = new ResizeObserver(fitBar); this._invBarObs.observe(box); }
        fitBar();

        if (!this._pz || this._pz.id !== entry.id) this._pz = this.newPanZoom(entry.id, 1);
        this.bindPreviewTools();
        this.applyPreviewPanZoom();
        requestAnimationFrame(() => {
            const pz = this._pz;
            if (!pz || !big.isConnected) return;
            // Remembered position: keep it, only stop the grid from being completely out of view.
            const mx = (big.clientWidth + W * pz.s) / 2 - 48, my = (big.clientHeight + H * pz.s) / 2 - 48;
            pz.x = Math.max(-mx, Math.min(mx, pz.x));
            pz.y = Math.max(-my, Math.min(my, pz.y));
            // Largest zoom (quarter steps) at which the whole grid stays visible.
            const fit = Math.max(0.25, Math.min((big.clientWidth - 4) / W, (big.clientHeight - 4) / H));
            if (pz.s === pz.base) pz.s = fit;
            if (pz.base > 0) pz.base = fit;
            this.applyPreviewPanZoom();
            // Size just switched: glide from the previous view onto the shown part(s).
            if (!this._invFocusPending) return;
            this._invFocusPending = false;
            void zoom.offsetWidth;   // commit the old transform before the transition starts
            zoom.classList.add("is-focusing");
            focus.click();
            setTimeout(() => zoom.classList.remove("is-focusing"), 400);
        });
    }
});


// ---- Scroll positions of the columns (and their inner scrollers) survive re-renders, closing and reloads --------------------
const AG_SCROLL_KEY = "vf_ag_scroll_v1";
const AG_SCROLLERS = [".ag-side", ".ag-list-wrap", ".ag-preview-wrap", "#agSectionTypes > .ag-card-body", "#agTypeList",
    "#agSectionFaces > .ag-card-body", "#agList"];
extendClass(AssetGenUI, {
    bindScrollCache() {
        const root = this.overlay;
        if (!root || root._scrollBound) return;
        root._scrollBound = true;
        let saved = {};
        try { saved = JSON.parse(localStorage.getItem(AG_SCROLL_KEY) || "{}") || {}; } catch (e) { saved = {}; }
        let ready = false, timer = 0;   // not before the first restore: empty columns would store 0
        const store = () => { try { localStorage.setItem(AG_SCROLL_KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ } };
        root.addEventListener("scroll", (e) => {
            if (!ready) return;
            const key = AG_SCROLLERS.find((sel) => e.target.matches && e.target.matches(sel));
            if (!key) return;
            saved[key] = e.target.scrollTop;
            clearTimeout(timer);
            timer = setTimeout(store, 200);
        }, true);
        this.restoreScroll = () => AG_SCROLLERS.forEach((sel) => {
            const el = root.querySelector(sel);
            if (el && saved[sel] != null) el.scrollTop = saved[sel];
        });
        // Lists and cards fill in over a few frames: try again until the content is there.
        [0, 120, 400].forEach((ms) => setTimeout(() => { this.restoreScroll(); if (ms === 400) ready = true; }, ms));
        // Own the instance methods so a rebuild keeps the position.
        ["renderList", "renderDetail"].forEach((name) => {
            if (Object.prototype.hasOwnProperty.call(this, name)) return;
            const orig = this[name];
            this[name] = function (...args) {
                const out = orig.apply(this, args);
                if (this.overlay && this.overlay._scrollReady) this.restoreScroll();
                return out;
            };
        });
        setTimeout(() => { root._scrollReady = true; }, 450);
    }
});


// After a page reload the editor can be open before the faction file lists have arrived: the STATES card then said
// "(not rendered)" for files that exist. Draw it again as soon as the lists are (re)loaded.
["vf-faction-packs-ready", "vf-faction-packs-reloaded"].forEach((name) => document.addEventListener(name, () => {
    const ui = typeof assetGenUI !== "undefined" ? assetGenUI : null;
    if (!ui || !ui.overlay || !ui.visible || ui.busy) return;
    const entry = ui.currentEntry();
    if (entry && entry.type === "portrait") ui.renderDetail();
}));
