"use strict";

// AssetGenUI methods, split from asset-gen-ui.js.
extendClass(AssetGenUI, {
    drawPixelMatrix(box, sprite, colors, px, keepColor) {
        if (!sprite || !sprite.length) return false;
        const rows = sprite.length;
        const cols = sprite[0].length || 1;
        const canvas = document.createElement("canvas");
        canvas.width = px;
        canvas.height = px;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        const cell = Math.max(1, Math.floor(Math.min(px / cols, px / rows)));
        const ox = Math.floor((px - cols * cell) / 2);
        const oy = Math.floor((px - rows * cell) / 2);
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const v = sprite[r][c];
                if (!v) continue;
                let color = (colors && colors[v]) || "#aaaaaa";
                if (typeof color === "string" && color.indexOf("var(") === 0) {
                    const m = color.match(/var\(\s*(--[^),\s]+)/);
                    color = m
                        ? (getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || "#aaaaaa")
                        : "#aaaaaa";
                }
                if (!color || color === "transparent") continue;
                ctx.fillStyle = keepColor ? color : this.toGrayHex(color);
                ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
            }
        }
        box.appendChild(canvas);
        return true;
    },

    /** Force R=G=B for asset-gen previews (tint happens in-engine later). */
    toGrayHex(color) {
        const hex = String(color || "#aaaaaa").trim();
        const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
        if (!m) return "#aaaaaa";
        const n = parseInt(m[1], 16);
        const r = (n >> 16) & 255;
        const g = (n >> 8) & 255;
        const b = n & 255;
        const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        const h = y.toString(16).padStart(2, "0");
        return "#" + h + h + h;
    },

    desaturateCanvas(canvas) {
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imageData.data;
        for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] === 0) continue;
            const r = d[i];
            const g = d[i + 1];
            const b = d[i + 2];
            // Magenta key residue → transparent
            if (Math.abs(r - 255) + Math.abs(g - 0) + Math.abs(b - 255) <= 160) {
                d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
                continue;
            }
            const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
            d[i] = d[i + 1] = d[i + 2] = y;
        }
        ctx.putImageData(imageData, 0, 0);
    },

    async dataUrlToGrayDataUrl(dataUrl) {
        return new Promise((resolve) => {
            if (!dataUrl) {
                resolve(null);
                return;
            }
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement("canvas");
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                const ctx = canvas.getContext("2d");
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(img, 0, 0);
                this.desaturateCanvas(canvas);
                resolve(canvas.toDataURL("image/png"));
            };
            img.onerror = () => resolve(dataUrl);
            img.src = dataUrl;
        });
    },

    parseFactionShipKey(key) {
        const parts = String(key || "").split("-");
        if (parts[0] === "enemy" && parts.length >= 3) {
            return { faction: parts[1], enemyClass: parts.slice(2).join("-") };
        }
        return null;
    },

    factionColor(factionId) {
        if (typeof factionShipStyles !== "undefined" && factionShipStyles.getFactionColor) {
            return factionShipStyles.getFactionColor(factionId);
        }
        if (typeof planetConfigManager !== "undefined" && planetConfigManager.getFactionPlanetTheme) {
            const t = planetConfigManager.getFactionPlanetTheme(factionId);
            if (t && t.baseColor) return t.baseColor;
        }
        return null;
    },

    entryFactionId(entry) {
        if (!entry) return null;
        if (entry.faction) return String(entry.faction).toLowerCase();
        const key = entry.spriteKey || entry.id || "";
        if (entry.type === "faction" || String(key).indexOf("faction-") === 0) {
            return String(key).replace(/^faction[-_]?/i, "").toLowerCase();
        }
        const parsed = this.parseFactionShipKey(key);
        return parsed ? parsed.faction : null;
    },

    keepFactionColor(entry) {
        if (!entry) return false;
        return entry.type === "factionShip" || entry.type === "faction" || entry.type === "portrait"
            || entry.kind === "portrait"
            || !!(entry.faction && (entry.type === "ship" || entry.type === "enemy" || entry.kind === "ship" || entry.kind === "emblem"));
    },

    /** One frame of the procedural faction backdrop (variant = backdrop number) as a hard-pixel canvas in box. */
    drawBackdropInto(box, entry, px, t) {
        if (typeof VXP === "undefined" || !VXP.background) return false;
        const faction = entry.faction || "terran";
        const bg = VXP.background(faction, t || 0, null, entry.variant | 0);
        if (!bg) return false;
        const W = VXP.W, H = VXP.H, Q = 28;
        const src = document.createElement("canvas");
        src.width = W; src.height = H;
        const sctx = src.getContext("2d");
        const img = sctx.createImageData(W, H);
        for (let i = 0; i < bg.length; i += 4) {
            img.data[i] = Math.round(bg[i] / Q) * Q;
            img.data[i + 1] = Math.round(bg[i + 1] / Q) * Q;
            img.data[i + 2] = Math.round(bg[i + 2] / Q) * Q;
            img.data[i + 3] = 255;
        }
        sctx.putImageData(img, 0, 0);
        let canvas = box.querySelector("canvas.ag-backdrop-cv");
        if (!canvas) {
            box.innerHTML = "";
            canvas = document.createElement("canvas");
            canvas.className = "ag-backdrop-cv";
            canvas.style.cssText = "image-rendering:pixelated;display:block";
            box.appendChild(canvas);
        }
        const h = px, w = Math.max(16, Math.round(px * W / H));
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(src, 0, 0, w, h);
        return true;
    },

    /** Part kind + id of an item / weapon / ability entry. */
    itemPartOf(entry) {
        const slm = (typeof shipLoadoutManager !== "undefined") ? shipLoadoutManager : null;
        let kind = entry.partKind, pid = entry.partId || entry.id;
        if (!kind) {
            kind = entry.type === "weapon" ? "weapon" : "ability";
            if (kind === "ability" && slm) {
                if (slm.isEnergyId && slm.isEnergyId(pid)) kind = "energy";
                else if (slm.isDefenseId && slm.isDefenseId(pid)) kind = "defense";
            }
        }
        return { kind: kind, id: pid, level: (slm && slm.getPartSizeLevel) ? Math.max(0, Math.min(2, slm.getPartSizeLevel(kind, pid) | 0)) : 0 };
    },

    /** One inventory-style cell. level = null → plain square (list); 0/1/2 → footprint S 1x1 / M 1x2 / L 2x2 with its badge. */
    drawItemCell(entry, px, level) {
        const part = this.itemPartOf(entry);
        const cell = document.createElement("div");
        cell.className = "ag-item-cell";
        cell.style.cssText = "width:" + px + "px;height:" + px + "px";
        const color = (physicalItem.partColor && physicalItem.partColor(part.kind, part.id, "#c08cff")) || "#c08cff";
        let span = [1, 1];
        if (level != null) span = [[1, 1], [1, 2], [2, 2]][level];
        const unit = px / 2;   // one common cell size: S = 1x1, M = 1x2, L = 2x2 of it (L fills the box)
        const bw = Math.round(level == null ? px : span[0] * unit), bh = Math.round(level == null ? px : span[1] * unit);
        const body = physicalItem.wrap(part.kind, part.id, bw - 6, bh - 6, color, '', { plain: true, clean: true });
        cell.innerHTML = '<span class="ag-item-fp" style="width:' + bw + 'px;height:' + bh + 'px">' + body + "</span>";
        if (level != null) {
            const L = ["S", "M", "L"][level];
            cell.insertAdjacentHTML("beforeend", '<span class="ag-item-size ag-sz-' + L.toLowerCase() + '">' + L + "</span>");
        }
        return cell;
    },

    drawThumbInto(box, entry, size) {
        const info = entry && entry.kitId && this.styleStatesInfo(entry);
        if (info) {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = size || 56;
            this.drawStyleState(canvas, info, entry, info.shown);
            box.innerHTML = "";
            box.appendChild(canvas);
            this.drawSavedArea(canvas, entry, info.shown);
            return;
        }
        box.innerHTML = "";
        if (!entry) return;
        const key = entry.spriteKey || entry.id;
        const px = Math.max(16, size || 28);
        const keepColor = this.keepFactionColor(entry);
        const factionTint = keepColor && entry.type !== "portrait"
            ? this.factionColor(this.entryFactionId(entry)) : null;

        // Stations always go through their own path: a loaded PNG override would otherwise be shown grey.
        if (entry.type === "station") { this.drawFallbackThumb(box, entry, px, key); return; }

        // 0a) Backdrops: the procedural animated faction backdrop (frame t=0 for thumbs; CURRENT animates it, see below).
        if (entry.type === "backdrop") {
            if (this.drawBackdropInto(box, entry, px, 0)) return;
        }
        // 0) Portraits: painted PNG if present, else procedural voxel face (readable).
        if (entry.type === "portrait" || entry.kind === "portrait") {
            const aspect = (typeof VXP !== "undefined" && VXP.W && VXP.H)
                ? (VXP.W / VXP.H)
                : (96 / 108);
            const h = px;
            const w = Math.max(16, Math.round(px * aspect));
            const drawProceduralFace = () => {
                if (typeof VXP === "undefined" || !VXP.build || !VXP.preset) return false;
                const faction = entry.faction || "terran";
                let v = (entry.variant != null) ? Number(entry.variant) : NaN;
                if (!Number.isFinite(v)) {
                    const m = String(entry.id || entry.fileId || "").match(/(\d+)\s*$/);
                    v = m ? (parseInt(m[1], 10) - 1) : 0;
                }
                const preset = VXP.preset(faction, v);
                const bgv = (this.portraitBgv != null)
                    ? (this.portraitBgv | 0)
                    : (preset.bgv | 0);
                preset.bgv = bgv;
                const src = document.createElement("canvas");
                src.width = VXP.W;
                src.height = VXP.H;
                const sctx = src.getContext("2d");
                // Transparent head + faction animated backdrop (t=0 frame for thumbs).
                const head = VXP.build(preset, null, false, true, 0);
                const bg = (VXP.background)
                    ? VXP.background(faction, 0, null, bgv)
                    : null;
                const img = sctx.createImageData(VXP.W, VXP.H);
                const dst = img.data;
                for (let i = 0; i < dst.length; i += 4) {
                    const a = head[i + 3] / 255;
                    if (bg) {
                        dst[i] = head[i] * a + bg[i] * (1 - a);
                        dst[i + 1] = head[i + 1] * a + bg[i + 1] * (1 - a);
                        dst[i + 2] = head[i + 2] * a + bg[i + 2] * (1 - a);
                        dst[i + 3] = 255;
                    } else {
                        dst[i] = head[i];
                        dst[i + 1] = head[i + 1];
                        dst[i + 2] = head[i + 2];
                        dst[i + 3] = head[i + 3];
                    }
                }
                sctx.putImageData(img, 0, 0);
                const canvas = document.createElement("canvas");
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext("2d");
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(src, 0, 0, w, h);
                box.innerHTML = "";
                box.appendChild(canvas);
                return true;
            };
            // Only request the PNG when the faction's file list says it exists (no 404 noise for unpainted slots).
            const listed = (typeof factionPacks !== "undefined" && factionPacks.files && entry.faction)
                ? factionPacks.files(entry.faction) : [];
            const fileMissing = listed.length > 0 && listed.indexOf("portraits/" + (this.portraitNN ? this.portraitNN(entry) : String(entry.fileId || "").padStart(2, "0")) + ".png") < 0;
            if (entry.targetPath && !fileMissing) {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement("canvas");
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext("2d");
                    ctx.imageSmoothingEnabled = false;
                    // A painted portrait has a transparent background: put the faction backdrop behind it (same as in game).
                    try {
                        if (typeof VXP !== "undefined" && VXP.background && VXP.preset) {
                            const faction = entry.faction || "terran";
                            let v = (entry.variant != null) ? Number(entry.variant) : NaN;
                            if (!Number.isFinite(v)) {
                                const m = String(entry.id || "").match(/(\d+)\s*$/);
                                v = m ? (parseInt(m[1], 10) - 1) : 0;
                            }
                            const bgv = (this.portraitBgv != null) ? (this.portraitBgv | 0) : (VXP.preset(faction, v).bgv | 0);
                            const bg = VXP.background(faction, 0, null, bgv);
                            if (bg) {
                                const bc = document.createElement("canvas");
                                bc.width = VXP.W; bc.height = VXP.H;
                                const id = bc.getContext("2d").createImageData(VXP.W, VXP.H);
                                for (let i = 0; i < id.data.length; i += 4) { id.data[i] = bg[i]; id.data[i + 1] = bg[i + 1]; id.data[i + 2] = bg[i + 2]; id.data[i + 3] = 255; }
                                bc.getContext("2d").putImageData(id, 0, 0);
                                ctx.drawImage(bc, 0, 0, w, h);
                            }
                        }
                    } catch (err) { /* thumbnail without backdrop is still fine */ }
                    const art = img;
                    ctx.drawImage(art, 0, 0, w, h);
                    box.innerHTML = "";
                    box.appendChild(canvas);
                };
                img.onerror = () => { drawProceduralFace(); };
                // The file is known to exist: wait for it, do NOT flash the old procedural face in the meantime.
                if (listed.length > 0 || !drawProceduralFace()) {
                    const miss = document.createElement("span");
                    miss.textContent = "…";
                    miss.style.color = "#888";
                    box.appendChild(miss);
                }
                img.src = entry.targetPath + (entry.targetPath.indexOf("?") >= 0 ? "&" : "?") + "v=" + Date.now();
            } else if (!drawProceduralFace()) {
                const miss = document.createElement("span");
                miss.textContent = "FACE";
                miss.style.color = "#888";
                miss.style.fontSize = Math.max(9, Math.floor(px / 6)) + "px";
                box.appendChild(miss);
            }
            return;
        }

        // 0a) Items / abilities / weapons: the inventory look (casing + coloured part icon). The list shows the part once;
        // the three size variants (S / M / L) are in the detail view.
        if ((entry.type === "item" || entry.type === "ability" || entry.type === "weapon") && typeof physicalItem !== "undefined" && physicalItem.wrap) {
            box.appendChild(this.drawItemCell(entry, px, null));
            return;
        }

        // 1) Loaded PNG override
        if (typeof spriteLoader !== "undefined" && spriteLoader.getSprite && spriteLoader.getSprite(key)) {
            const canvas = document.createElement("canvas");
            canvas.width = px;
            canvas.height = px;
            const ctx = canvas.getContext("2d");
            ctx.imageSmoothingEnabled = false;
            spriteLoader.renderSprite(ctx, key, 0, 0, px, px);
            if (!keepColor) this.desaturateCanvas(canvas);
            else if (factionTint && typeof iconRenderer !== "undefined" && iconRenderer.tintColor) {
                this.tintCanvas(canvas, factionTint);
            }
            box.appendChild(canvas);
            return;
        }

        // 2) Faction ship pixel fallback — fill canvas (not renderEnemyShip scale path)
        if ((entry.type === "factionShip" || entry.type === "enemy" || (entry.type === "ship" && entry.faction)) &&
            typeof factionShipStyles !== "undefined" && factionShipStyles.resolveFactionShipVisual) {
            const parsed = this.parseFactionShipKey(key);
            const visual = factionShipStyles.resolveFactionShipVisual({
                faction: parsed ? parsed.faction : null,
                enemyClass: parsed ? parsed.enemyClass : null,
                typeId: entry.type === "enemy" ? key : null,
                tier: 2
            });
            if (visual && visual.model && this.drawPixelMatrix(box, visual.model.sprite, visual.model.colors, px, true)) {
                return;
            }
        }

        // 3) Icons / mounts / faction emblems
        if ((entry.type === "icon" || entry.type === "ability" || entry.type === "mount" || entry.type === "faction") &&
            typeof iconRenderer !== "undefined") {
            if (entry.type === "mount" && typeof ModuleSprites !== "undefined" && ModuleSprites[key]) {
                const canvas = document.createElement("canvas");
                canvas.width = px;
                canvas.height = px;
                iconRenderer.drawSprite(canvas.getContext("2d"), ModuleSprites[key], 0, 0, px, null);
                this.desaturateCanvas(canvas);
                box.appendChild(canvas);
                return;
            }
            const camel = key.indexOf("faction-") === 0
                ? ("faction" + key.slice(8).charAt(0).toUpperCase() + key.slice(9))
                : key;
            const drawKey = (iconRenderer.getSprite(camel) || (iconRenderer.getPngOverride && iconRenderer.getPngOverride(camel)))
                ? camel
                : key;
            if (iconRenderer.getSprite(drawKey) || (iconRenderer.getPngOverride && iconRenderer.getPngOverride(drawKey))) {
                const canvas = document.createElement("canvas");
                canvas.width = px;
                canvas.height = px;
                iconRenderer.drawToCanvas(canvas, drawKey, keepColor ? factionTint : null);
                if (!keepColor) this.desaturateCanvas(canvas);
                box.appendChild(canvas);
                return;
            }
            // Pixel IconSprites (faction emblems etc.)
            if (typeof IconSprites !== "undefined" && (IconSprites[camel] || IconSprites[key])) {
                const canvas = document.createElement("canvas");
                canvas.width = px;
                canvas.height = px;
                iconRenderer.drawSprite(
                    canvas.getContext("2d"),
                    IconSprites[camel] || IconSprites[key],
                    0, 0, px, keepColor ? factionTint : null
                );
                if (!keepColor) this.desaturateCanvas(canvas);
                box.appendChild(canvas);
                return;
            }
        }

        // 4) Generic ship / enemy hull models (pixel)
        if ((entry.type === "ship" || entry.type === "enemy") && typeof graphicsManager !== "undefined") {
            let model = null;
            const loader = graphicsManager.shipAssetLoader;
            if (loader && loader.getShip) {
                model = loader.getShip(key)
                    || loader.getShip(String(key).replace(/^enemy-/, "").replace(/^player-/, ""))
                    || null;
            }
            if (model && model.sprite && this.drawPixelMatrix(box, model.sprite, model.colors, px, keepColor)) {
                return;
            }
        }

        // 5) Types without a loaded PNG: show the game's own current art instead of an empty slot.
        if (this.drawFallbackThumb && this.drawFallbackThumb(box, entry, px, key)) return;

        const miss = document.createElement("span");
        miss.textContent = "·";
        miss.style.color = "#777";
        miss.style.fontSize = Math.max(10, Math.floor(px / 3)) + "px";
        box.appendChild(miss);
    },

    /** Pixel matrix of an obstacle entry (config sprite name first, then by type name). */
    obstacleMatrix(entry, f) {
        const key = String(entry.id || "");
        const byType = { small_asteroid: "obstacleSmall", medium_asteroid: "obstacle", large_asteroid: "obstacleLarge", fragmented_asteroid: "obstacleSmall",
            small_shield: "shield", medium_shield: "shield", large_shield: "shield", fragmented_shield: "shield", "energy-shield": "shield" };
        return (entry.obstacleSprite && f.getSprite(entry.obstacleSprite)) || f.getSprite(byType[key] || "obstacle") || null;
    },

    /** Environment preview: the planet's parallax background layers + its obstacle sprites along the bottom. */
    drawEnvironmentInto(canvas, cfg) {
        const w = canvas.width, h = canvas.height, ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = "#05060a"; ctx.fillRect(0, 0, w, h);
        const pm = (typeof planetConfigManager !== "undefined") ? planetConfigManager : null;
        if (typeof parallaxManager !== "undefined" && parallaxManager.drawLayerPattern) {
            ctx.save();
            ctx.scale(w / 400, h / 600);
            (cfg.backgroundLayers || []).forEach((layer) => {
                if (layer.visible === false) return;
                let color = cfg.baseColor || "#808080";
                try { if (pm && pm.resolveLayerColor) color = pm.resolveLayerColor(layer) || color; } catch (e) { /* base colour */ }
                ctx.globalAlpha = Math.min(1, (layer.opacity != null ? layer.opacity : 0.2) * 3);
                try { parallaxManager.drawLayerPattern(ctx, Object.assign({}, layer, { y: 0, color: color, colorSource: "custom", opacity: 1, visible: true }), 0); } catch (e) { /* skip layer */ }
            });
            ctx.restore();
        }
        ctx.globalAlpha = 1;
        const f = (typeof graphicsManager !== "undefined" && graphicsManager.spriteFactory) || null;
        const obs = (cfg.obstacles || []).slice(0, 4);
        if (f && obs.length) {
            const cell = Math.max(1, Math.floor(w / 24));
            obs.forEach((o, i) => {
                const sp = f.getSprite(o.sprite || "") || f.getSprite("obstacle");
                if (!sp) return;
                const shield = o.kind === "shield";
                const cols = shield ? { 1: "#2a6fa8", 2: "#4fb3ff", 3: "#9fdcff", 4: "#e0f6ff" } : { 1: "#5a4e42", 2: "#7d6e5c", 3: "#a39076", 4: "#cdbb98" };
                const ox = Math.round(w * (0.12 + i * 0.22)), oy = Math.round(h * (0.55 + (i % 2) * 0.22));
                sp.forEach((row, r) => row.forEach((v, cc) => { if (!v) return; ctx.fillStyle = cols[v] || "#aaa"; ctx.fillRect(ox + cc * cell, oy + r * cell, cell, cell); }));
            });
        }
    },

    /** Segments (crop of the parent hull), planets (pixel globe), obstacles (sprite factory) and bezels (SVG). */
    drawFallbackThumb(box, entry, px, key) {
        const t = entry.type;
        if (t === "bezel" && entry.targetPath) {
            const img = new Image();
            img.className = "ag-thumb-svg";
            img.style.cssText = "width:" + px + "px;height:" + px + "px;object-fit:contain;image-rendering:pixelated";
            img.src = entry.targetPath;
            box.appendChild(img);
            return true;
        }
        if (t === "shipSegment" && typeof graphicsManager !== "undefined") {
            const parent = String(entry.parentShip || "");
            const loader = graphicsManager.shipAssetLoader;
            // Faction parents first: getShip() answers unknown names with the default player hull.
            let model = null;
            const parsed = this.parseFactionShipKey(parent);
            if (parsed && typeof factionShipStyles !== "undefined" && factionShipStyles.resolveFactionShipVisual) {
                const vis = factionShipStyles.resolveFactionShipVisual({ faction: parsed.faction, enemyClass: parsed.enemyClass, tier: 2 });
                model = vis && vis.model;
            }
            if (!model && loader && loader.getShip) {
                model = loader.getShip(parent) || loader.getShip(parent.replace(/^enemy-/, "").replace(/^player-/, ""));
            }
            if (model && model.sprite && model.sprite.length) {
                const sp = model.sprite, R = sp.length, C = sp[0].length;
                const th = (n) => Math.max(1, Math.round(n / 3));
                let r0 = 0, r1 = R, c0 = 0, c1 = C;
                switch (entry.segment) {
                    case "front": r1 = th(R); break;
                    case "center": r0 = th(R); r1 = R - th(R); break;
                    case "back": r0 = R - th(R); break;
                    case "wingLeft": c1 = th(C); break;
                    case "wingRight": c0 = C - th(C); break;
                    default: break;
                }
                const crop = sp.slice(r0, r1).map((row) => row.slice(c0, c1));
                return this.drawPixelMatrix(box, crop, model.colors, px, true);
            }
            return false;
        }
        if (t === "obstacle" && typeof graphicsManager !== "undefined" && graphicsManager.spriteFactory) {
            const f = graphicsManager.spriteFactory;
            const sp = this.obstacleMatrix(entry, f);
            if (sp) {
                const shield = entry.obstacleKind === "shield" || /shield/.test(key);
                const colors = shield
                    ? { 1: "#2a6fa8", 2: "#4fb3ff", 3: "#9fdcff", 4: "#e0f6ff" }
                    : { 1: "#5a4e42", 2: "#7d6e5c", 3: "#a39076", 4: "#cdbb98" };
                return this.drawPixelMatrix(box, sp, colors, px, true);
            }
            return false;
        }
        if (t === "station") {
            const c = document.createElement("canvas");
            c.width = FACTION_STATION_ART; c.height = FACTION_STATION_ART;
            c.style.cssText = "width:" + px + "px;height:" + px + "px;image-rendering:pixelated";
            const show = (src) => { const x = c.getContext("2d"); x.clearRect(0, 0, c.width, c.height); x.imageSmoothingEnabled = !!(src && src.width > c.width); x.imageSmoothingQuality = "high"; if (src) x.drawImage(src, 0, 0, c.width, c.height); else drawFactionStationArt(x, entry.faction, entry.variant); tintFactionStation(c, entry.faction); };
            loadStationImage(entry.targetPath, show);
            box.appendChild(c);
            return true;
        }
        if (t === "environment") {
            const pm = (typeof planetConfigManager !== "undefined") ? planetConfigManager : null;
            const cfg = pm && pm.getConfig ? pm.getConfig(entry.id) : null;
            if (!cfg) return false;
            const c = document.createElement("canvas");
            c.width = px; c.height = px;
            c.style.cssText = "width:" + px + "px;height:" + px + "px;image-rendering:pixelated";
            this.drawEnvironmentInto(c, cfg);
            box.appendChild(c);
            return true;
        }
        if (t === "planet") {
            const base = (entry.baseColor && /^#[0-9a-f]{6}$/i.test(entry.baseColor)) ? entry.baseColor : null;
            const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const ch = (v) => Math.max(0, Math.min(255, Math.round(v * f))); return "#" + [ch(n >> 16 & 255), ch(n >> 8 & 255), ch(n & 255)].map((v) => v.toString(16).padStart(2, "0")).join(""); };
            const pal = base ? [shade(base, 0.55), shade(base, 0.9), shade(base, 1.3)] : {
                mars: ["#7a2e1a", "#b5502c", "#d98a58"], jupiter: ["#8a6a4a", "#c9a27a", "#e8d2ae"],
                saturn: ["#8a7a4a", "#c9b878", "#ecdca0"], neptune: ["#1c3a8a", "#3a6ad0", "#7aa6f0"],
                pluto: ["#5a4a40", "#9a8a7c", "#d0c4b8"]
            }[String(key).split("-")[0]] || ["#444", "#888", "#ccc"];
            const n = 32, c = document.createElement("canvas");
            c.width = n; c.height = n;
            const x = c.getContext("2d");
            let seed = 0; for (let i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
            const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
            const band = []; for (let i = 0; i < n; i++) band.push(rnd());
            for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) {
                const dx = (xx + 0.5 - n / 2) / (n / 2 - 1), dy = (yy + 0.5 - n / 2) / (n / 2 - 1), d = dx * dx + dy * dy;
                if (d > 1) continue;
                const lit = 1 - Math.min(1, Math.max(0, (dx * -0.6 + dy * -0.6 + 1) / 2.2));
                let k = Math.floor((band[yy] * 0.5 + lit * 1.6) * 1.4);
                k = Math.max(0, Math.min(2, 2 - k + (d > 0.8 ? -1 : 0)));
                x.fillStyle = pal[Math.max(0, Math.min(2, k))];
                x.fillRect(xx, yy, 1, 1);
            }
            c.style.cssText = "width:" + px + "px;height:" + px + "px;image-rendering:pixelated";
            box.appendChild(c);
            return true;
        }
        return false;
    },

    tintCanvas(canvas, tint) {
        if (!canvas || !tint || typeof iconRenderer === "undefined") return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imageData.data;
        for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] === 0) continue;
            const hex = "#" + [d[i], d[i + 1], d[i + 2]].map((n) => {
                const h = n.toString(16);
                return h.length === 1 ? "0" + h : h;
            }).join("");
            const out = iconRenderer.tintColor(hex, tint);
            const n = parseInt(out.slice(1), 16);
            d[i] = (n >> 16) & 255;
            d[i + 1] = (n >> 8) & 255;
            d[i + 2] = n & 255;
        }
        ctx.putImageData(imageData, 0, 0);
    },

    showHoverZoom(fromThumb, entry) {
        this.hideHoverZoom();
        if (!fromThumb || !entry) return;
        const zoom = document.createElement("div");
        zoom.className = "ag-zoom";
        zoom.style.left = "50%";
        zoom.style.top = "50%";
        const inner = document.createElement("div");
        inner.className = "ag-zoom-inner";
        this.drawThumbInto(inner, entry, 280);
        zoom.appendChild(inner);
        document.body.appendChild(zoom);
        this._hoverZoomEl = zoom;
    },

    hideHoverZoom() {
        if (this._hoverZoomEl && this._hoverZoomEl.parentNode) {
            this._hoverZoomEl.parentNode.removeChild(this._hoverZoomEl);
        }
        this._hoverZoomEl = null;
    },
});
