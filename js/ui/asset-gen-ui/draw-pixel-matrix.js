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

    /** One lifecycle state of a shot, drawn by the game's own routines (muzzle flash, projectile, hit particles). */
    paintIngameShot(x, entryId, px, muzzleAge, scale) {
        const wm = (typeof weaponConfigManager !== "undefined") ? weaponConfigManager : null;
        const weaponId = entryId.replace(/_(muzzle|impact)$/, "");
        const state = entryId.slice(weaponId.length + 1);
        const w = (wm && wm.getWeapon(weaponId)) || {};
        x.clearRect(0, 0, px, px);
        x.save();
        if (state === "muzzle" && typeof BulletManager !== "undefined") {
            const ship = { width: 40, height: 40 };
            x.translate(px / 2, px * 0.7);
            x.scale(px / 20, px / 20);
            x.translate(-20, -28);
            BulletManager.prototype.drawMuzzleFlashes.call({
                muzzleFlashes: { thumb: { t: performance.now() - (muzzleAge || 0), id: weaponId, muzzle: { lx: 20, ly: 28, lw: 3 } } },
                currentShipModel: { width: 40, height: 40, layout: { width: 40, height: 40 } }
            }, x, Object.assign({ x: 0, y: 0 }, ship));
        } else if (state === "impact" && typeof ParticleSystem !== "undefined") {
            const particles = new ParticleSystem();
            const color = getComputedStyle(document.documentElement).getPropertyValue("--color-text").trim() || "#ffffff";
            x.translate(px / 2, px / 2);
            x.scale(px / 20, px / 20);
            particles.createHitParticles(0, 0, 3, color);
            for (let i = 0; i < 4; i++) particles.update();
            particles.render(x);
        } else if (!state && typeof renderManager !== "undefined" && renderManager.drawTypedBullet) {
            const bw = Math.max(1, Number(w.width) || 2);
            const bh = Math.max(4, Number(w.height) || 8);
            const total = bh + Math.min(14, Math.round(bh * 1.1));
            const color = (wm && wm.getWeaponUiColor && wm.getWeaponUiColor(weaponId)) || "#ffffff";
            const k = scale || Math.max(1, Math.floor(px * 0.95 / total * 2) / 2);   // half steps fill small thumbs better
            x.translate(px / 2, px / 2);
            x.scale(k, k);
            renderManager.drawTypedBullet(x, { weaponId: weaponId, x: -bw / 2, y: -total / 2, width: bw, height: bh }, color, -bw / 2, -total / 2, bw, bh);
        }
        x.restore();
    },

    /** Running lifecycle animation on a canvas; ends by itself once the canvas leaves the page. */
    animateShot(canvas, entryId) {
        const x = canvas.getContext("2d");
        const px = canvas.width;
        const weaponId = entryId.replace(/_(muzzle|impact)$/, "");
        const state = entryId.slice(weaponId.length + 1);
        const start = performance.now();
        let burst = null, burstRound = -1;
        const frame = () => {
            if (!canvas.isConnected) return;
            requestAnimationFrame(frame);
            if (!window.vfShotFx || !canvas.offsetParent) return;
            const fx = window.vfShotFx(weaponId);
            const age = performance.now() - start;
            const art = window.vfShotArt(entryId);
            const color = (typeof weaponConfigManager !== "undefined" && weaponConfigManager.getWeaponUiColor
                && weaponConfigManager.getWeaponUiColor(weaponId)) || "#ffffff";
            x.clearRect(0, 0, px, px);
            x.imageSmoothingEnabled = false;
            x.save();
            if (state === "muzzle") {
                const t = age % (fx.muzzleMs + 350);
                if (art) { if (t < fx.muzzleMs) x.drawImage(art, px / 4, px / 4, px / 2, px / 2); }
                else this.paintIngameShot(x, entryId, px, t);
            } else if (state === "impact") {
                const round = Math.floor(age / 700);
                if (art) {
                    const t = (age % 700) / 300;
                    const side = px * (0.4 + 0.5 * t);
                    if (t < 1) { x.globalAlpha = 1 - t; x.drawImage(art, (px - side) / 2, (px - side) / 2, side, side); }
                } else {
                    if (round !== burstRound) {
                        burstRound = round;
                        burst = new ParticleSystem();
                        burst.createHitParticles(0, 0, fx.impactCount, { speed: 1.35 * fx.impactSpeed / 100, colors: [color, "#ffffff"] });
                    }
                    x.translate(px / 2, px / 2);
                    x.scale(px / 32, px / 32);
                    burst.update();
                    burst.render(x);
                }
            } else {
                // Flies upwards through the box, over and over.
                const w = (typeof weaponConfigManager !== "undefined" && weaponConfigManager.getWeapon(weaponId)) || {};
                const bw = Math.max(1, Number(w.width) || 2);
                const bh = Math.max(4, Number(w.height) || 8);
                const k = Math.max(1, Math.floor(px / (bh * 3)));
                const room = px / k;
                const y = room - (age / 14) % (room + bh * 2);
                x.scale(k, k);
                const left = (room - bw) / 2;
                if (art) x.drawImage(art, left, y, bw, bh);
                else if (typeof renderManager !== "undefined") renderManager.drawTypedBullet(x, { weaponId: weaponId, x: left, y: y, width: bw, height: bh }, color, left, y, bw, bh);
            }
            x.restore();
        };
        const run = () => requestAnimationFrame(frame);
        if (window.ensureVfCombat) window.ensureVfCombat(run);
        else run();
    },

    /** Double a pixel picture and round its staircases (EPX / Scale2x). */
    smoothPixels(source) {
        const w = source.width, h = source.height;
        const from = new Uint32Array(source.getContext("2d").getImageData(0, 0, w, h).data.buffer);
        const out = document.createElement("canvas");
        out.width = w * 2; out.height = h * 2;
        const ctx = out.getContext("2d");
        const image = ctx.createImageData(w * 2, h * 2);
        const to = new Uint32Array(image.data.buffer);
        const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : from[y * w + x]);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const p = at(x, y), a = at(x, y - 1), b = at(x + 1, y), c = at(x - 1, y), d = at(x, y + 1);
                const i = y * 2 * w * 2 + x * 2;
                to[i] = c === a && c !== d && a !== b ? a : p;
                to[i + 1] = a === b && a !== c && b !== d ? b : p;
                to[i + w * 2] = d === c && d !== b && c !== a ? c : p;
                to[i + w * 2 + 1] = b === d && b !== a && d !== c ? d : p;
            }
        }
        ctx.putImageData(image, 0, 0);
        return out;
    },

    /** Cut the empty space off a shot and scale it to the full icon height. */
    fitShotIcon(target, source, px) {
        const sw = source.width, sh = source.height;
        const data = source.getContext("2d").getImageData(0, 0, sw, sh).data;
        let l = sw, t = sh, r = -1, b = -1;
        for (let i = 3; i < data.length; i += 4) {
            if (data[i] < 12) continue;
            const cx = ((i - 3) / 4) % sw, cy = Math.floor((i - 3) / 4 / sw);
            l = Math.min(l, cx); r = Math.max(r, cx); t = Math.min(t, cy); b = Math.max(b, cy);
        }
        target.clearRect(0, 0, px, px);
        if (r < l) return;
        const w = r - l + 1, h = b - t + 1;
        const f = Math.min(px / w, px / h);
        target.imageSmoothingEnabled = true;
        target.imageSmoothingQuality = "high";
        target.drawImage(source, l, t, w, h, (px - w * f) / 2, (px - h * f) / 2, w * f, h * f);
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

        // Bezels show the editor's art, not the static SVG file.
        if (entry.type === "bezel" && window.bezelEditorUI) {
            const art = window.bezelEditorUI.artCanvas(entry.id, px);
            if (art) { box.appendChild(art); return; }
        }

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
                img.src = window.vfArtUrl(entry.targetPath);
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

        // 0b) Icons with a vector version: show the SVG itself, as the game does. A canvas draw would fall back
        // to the old pixel sprite while the vector is still decoding and never repaint.
        if ((entry.type === "icon" || (entry.type === "faction" && entry.kind === "emblem"))
            && typeof iconRenderer !== "undefined" && iconRenderer.vectorIconUrl) {
            // Emblem entries are keyed faction-terran, the drawings factionTerran.
            const vecKey = key.replace(/^faction-(\w)/, (_, c) => "faction" + c.toUpperCase());
            const vec = iconRenderer.vectorIconUrl(vecKey, px, entry.type === "faction" ? factionTint : null);
            if (vec) {
                const img = document.createElement("img");
                img.alt = "";
                img.src = vec.url;
                img.width = px;
                img.height = px;
                box.appendChild(img);
                return;
            }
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
        if (this.drawTerrainEnvironmentInto && this.drawTerrainEnvironmentInto(canvas, cfg)) return;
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

    /** One state of an environment: "" = everything, "floor", "sides" or "bg<n>" (a background layer). */
    drawEnvironmentState(canvas, cfg, state) {
        if (!state) { this.drawEnvironmentInto(canvas, cfg); return; }
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (state === "floor" || state === "sides") { this.drawTerrainEnvironmentInto(canvas, cfg, state); return; }
        const layer = (cfg.backgroundLayers || [])[Number(state.slice(2))];
        if (!layer || typeof parallaxManager === "undefined" || !parallaxManager.drawLayerPattern) return;
        let color = cfg.baseColor || "#808080";
        try { color = planetConfigManager.resolveLayerColor(layer) || color; } catch (e) { /* base colour */ }
        ctx.fillStyle = "#05060a";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        ctx.scale(canvas.width / 400, canvas.height / 600);
        try { parallaxManager.drawLayerPattern(ctx, Object.assign({}, layer, { y: 0, color: color, colorSource: "custom", opacity: 1, visible: true }), 0); } catch (e) { /* skip layer */ }
        ctx.restore();
    },

    /** STATES card of an environment: whole picture, floor, side walls and each background; click = show in PREVIEW. */
    renderEnvStatesCard(entry) {
        const card = this.overlay && this.overlay.querySelector("#agAreaStatesCard");
        const cfg = card && typeof planetConfigManager !== "undefined" && planetConfigManager.getConfig(entry.id);
        if (!cfg) return;
        card.hidden = false;
        const box = card.querySelector("#agAreaStates");
        const grid = document.createElement("div");
        grid.className = "ag-env-states";
        const states = [["", "ALL"], ["floor", "FLOOR"], ["sides", "SIDES"]]
            .concat((cfg.backgroundLayers || []).map((l, i) => ["bg" + i, "BG " + (i + 1)]));
        states.forEach(([id, label]) => {
            const tile = document.createElement("button");
            tile.type = "button";
            tile.className = "ag-env-state" + ((this._envState || "") === id ? " is-on" : "");
            tile.setAttribute("aria-pressed", (this._envState || "") === id ? "true" : "false");
            const c = document.createElement("canvas");
            c.width = 96; c.height = 96;
            this.drawEnvironmentState(c, cfg, id);
            const name = document.createElement("span");
            name.textContent = label;
            tile.append(c, name);
            tile.addEventListener("click", () => { this._envState = id; this.drawCurrentPreview(entry); });
            grid.appendChild(tile);
        });
        box.replaceChildren(grid);
    },

    /** List thumbnail (32x32): a bright mini landscape from the planet's data (colour, surface, canyon width, faction).
     *  The real combat terrain turns into a dark blur at this size; it stays in the large preview. */
    drawEnvironmentThumb(canvas, cfg) {
        const pm = planetConfigManager;
        let env = {};
        try { env = pm.getPlanetEnvironment(cfg.id, cfg) || {}; } catch (e) { env = {}; }
        const hex = /^#[0-9a-f]{6}$/i.test(env.base || "") ? env.base : (/^#[0-9a-f]{6}$/i.test(cfg.baseColor || "") ? cfg.baseColor : "#7a7f88");
        const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
        // Lift dark planet colours to a readable brightness, then derive the shades from that.
        const lift = Math.max(1, 190 / Math.max(1, ...rgb));
        const shade = (f, white) => "rgb(" + rgb.map((v) => Math.round(Math.min(255, v * lift * f) * (1 - (white || 0)) + 255 * (white || 0))).join(",") + ")";
        let seed = [...String(cfg.id || "")].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
        const rnd = (n) => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 16) % n; };
        const ctx = canvas.getContext("2d");
        const box = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };

        box(shade(0.8), 0, 0, 32, 32);
        const surface = env.surface || "plain";
        if (surface === "banded") {
            for (let y = 2 + rnd(3); y < 32; y += 5 + rnd(3)) box(shade(1, 0.18), 0, y, 32, 2);
        } else if (surface === "lava" || surface === "toxic") {
            const hot = surface === "lava" ? ["#ff7a1a", "#ffd04a"] : ["#6fe03a", "#d8ff6a"];
            for (let n = 0; n < 3; n++) {
                let x = 8 + rnd(16);
                for (let y = n * 11; y < n * 11 + 10; y++) { x += rnd(3) - 1; box(hot[0], x, y, 2, 1); if (!rnd(3)) box(hot[1], x, y, 1, 1); }
            }
        } else if (surface === "ice") {
            for (let n = 0; n < 9; n++) { const x = rnd(28), y = rnd(30); box("#eaf8ff", x, y, 3 + rnd(4), 1); box("#bfe6ff", x + 1, y + 1, 2, 1); }
        } else if (surface === "void") {
            for (let n = 0; n < 16; n++) box(n % 3 ? shade(1, 0.5) : "#ffffff", rnd(32), rnd(32), 1, 1);
        } else {
            for (let n = 0; n < 5; n++) { const x = 6 + rnd(17), y = rnd(27); box(shade(0.55), x, y, 4, 3); box(shade(1, 0.3), x, y + 3, 4, 1); }
        }
        // Canyon walls left and right; wider canyons leave narrower walls. Bright rim towards the flight lane.
        const base = Math.round(7 / Math.max(0.7, env.width || 1));
        let left = base, right = base;
        for (let y = 0; y < 32; y += 2) {
            left = Math.max(2, Math.min(10, left + rnd(5) - 2));
            right = Math.max(2, Math.min(10, right + rnd(5) - 2));
            box(shade(0.38), 0, y, left, 2); box(shade(1, 0.4), left, y, 1, 2);
            box(shade(0.38), 32 - right, y, right, 2); box(shade(1, 0.4), 31 - right, y, 1, 2);
        }
        // Holder of the planet: a small faction-coloured marker with a dark outline.
        const mark = { terran: "#4fb3ff", kronax: "#ff4a3a", voidborn: "#c08cff", pirate: "#ffa02a", machine: "#4fe8c0" }[env.homeFaction];
        if (mark) { box("#05060a", 12, 22, 8, 8); box(mark, 14, 24, 4, 4); }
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
        if (t === "obstacle" && this.drawCombatObstacle && typeof planetConfigManager !== "undefined") {
            // As combat draws it on the environment picked in this section.
            this.ensureEnvRenderer();
            const planetId = this.obstaclePlanet();
            const cfg = planetConfigManager.getConfig(planetId) || {};
            const def = (cfg.obstacles || []).find((o) => o.type === entry.id)
                || { type: entry.id, kind: entry.obstacleKind, width: entry.obstacleSize || 7, height: entry.obstacleSize || 7 };
            if (this.drawCombatObstacle(box, planetId, cfg, def, px)) return true;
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
        if (t === "shot") {
            // Exactly what the game draws; a rendered PNG replaces it, as it does in combat.
            const c = document.createElement("canvas");
            c.width = px; c.height = px;
            c.style.cssText = "width:" + px + "px;height:" + px + "px;image-rendering:pixelated";
            const x = c.getContext("2d");
            let hasArt = false;
            const listIcon = px === 48;
            const paint = () => {
                if (hasArt) return;
                if (!listIcon) { this.paintIngameShot(x, entry.id, px); return; }
                const big = document.createElement("canvas");
                big.width = big.height = 48;   // room for glow and trail at one canvas pixel per game pixel
                this.paintIngameShot(big.getContext("2d"), entry.id, 48, 0, 1);
                this.fitShotIcon(x, this.smoothPixels(this.smoothPixels(this.smoothPixels(big))), px);
            };
            // The game's drawing code lives in the combat bundle.
            if (window.vfCombatReady && !window.vfCombatReady()) window.ensureVfCombat(paint);
            else paint();
            const img = new Image();
            img.onload = () => {
                hasArt = true;
                if (listIcon) {
                    const big = document.createElement("canvas");
                    big.width = img.width; big.height = img.height;
                    big.getContext("2d").drawImage(img, 0, 0);
                    this.fitShotIcon(x, big, px);
                    return;
                }
                x.clearRect(0, 0, px, px);
                x.imageSmoothingEnabled = false;
                const f = Math.min(px / img.width, px / img.height);
                x.drawImage(img, (px - img.width * f) / 2, (px - img.height * f) / 2, img.width * f, img.height * f);
            };
            img.src = entry.targetPath + "?v=" + (this._areaBust || 0);
            box.appendChild(c);
            return true;
        }
        if (t === "galaxy") {
            // The accepted picture; empty until one was rendered.
            const img = document.createElement("img");
            img.src = entry.targetPath + "?v=" + (this._areaBust || 0);
            img.alt = "";
            img.onerror = () => img.remove();
            img.style.cssText = "width:" + px + "px;height:" + px + "px;image-rendering:pixelated";
            box.appendChild(img);
            return true;
        }
        if (t === "environment") {
            const pm = (typeof planetConfigManager !== "undefined") ? planetConfigManager : null;
            const cfg = pm && pm.getConfig ? pm.getConfig(entry.id) : null;
            if (!cfg) return false;
            const c = document.createElement("canvas");
            c.width = 32; c.height = 32;
            c.style.cssText = "width:" + px + "px;height:" + px + "px;image-rendering:pixelated";
            this.drawEnvironmentThumb(c, cfg);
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
