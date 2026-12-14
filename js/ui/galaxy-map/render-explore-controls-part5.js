"use strict";

// GalaxyMapManager members, continued from render-explore-controls.js (kept under ~500 lines per file).
extendClass(GalaxyMapManager, {
    /**
     * Position + size of the ship icon in map units. The icon is 13*dk x 17*dk texels, and one texel is
     * exactly the map's one pixel (mapPixelUnitGlobal), the same pixel the planets, sun and nebula use,
     * so ship and planet pixels always match at every zoom.
     */
    shipIconBox() {
        const gp = this.mapGlobalPx();
        // Global Pixel Size: fixed map footprint so zoom does not grow/shrink ship cells;
        // screen pixel size is gp via vfMapPx (or live scale). Bake detail still follows getMapDetail.
        if (gp > 0) {
            const w = 13 * GM_PIXEL_U0, h = 17 * GM_PIXEL_U0;
            return { x: -w / 2, y: -h / 2, w: w, h: h, attrs: `x="${(-w / 2).toFixed(3)}" y="${(-h / 2).toFixed(3)}" width="${w.toFixed(3)}" height="${h.toFixed(3)}"` };
        }
        const dk = Math.max(1, Math.round(this.getMapDetail()));
        const u = this.mapPixelUnitGlobal();
        const w = 13 * dk * u, h = 17 * dk * u;
        return { x: -w / 2, y: -h / 2, w: w, h: h, attrs: `x="${(-w / 2).toFixed(3)}" y="${(-h / 2).toFixed(3)}" width="${w.toFixed(3)}" height="${h.toFixed(3)}"` };
    },
    /**
     * Player's active ship rendered to a small PNG data URL, at `detail`×
     * the base 11×15 grid (cached per model + detail).
     */
    getShipIconUrl(detail) {
        const model = this.getActiveShipModel && this.getActiveShipModel();
        if (!model || typeof shipRenderer === 'undefined' || !shipRenderer.renderShipPreview) return null;
        const dk = Math.max(1, Math.round(detail || this.getMapDetail()));
        const outlinePx = this.getShipOutlineTexels(dk);
        const key = (model.id || model.name || 'ship') + '|' + (model.layout ? JSON.stringify(model.layout).length : 0);
        this._shipIcons = this._shipIcons && this._shipIconsKey === key ? this._shipIcons : {};
        this._shipIconsKey = key;
        const gpx = this.mapGlobalPx();
        const cacheKey = dk + '|' + outlinePx + '|' + gpx;
        if (this._shipIcons[cacheKey]) return this._shipIcons[cacheKey];
        let url = null;
        try {
            const inner = document.createElement('canvas');
            // Small render → coarse voxels when scaled up pixelated on the map.
            inner.width = 11 * dk;
            inner.height = 15 * dk;
            // Global Pixel Size: the hull's own voxels must be exactly one canvas texel
            // (the map shows one texel as one global pixel), not its private lattice.
            const ldr = (typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader) || null;
            const prevCell = ldr ? ldr.globalVoxelCell : null;
            if (ldr && gpx > 0) ldr.globalVoxelCell = 1;
            try {
                shipRenderer.renderShipPreview(inner, model, 1);
            } finally {
                if (ldr) ldr.globalVoxelCell = prevCell;
            }
            // Dark outline (1 base pixel wide, at least 1 px), pixel-exact:
            // empty pixels touching the ship become dark.
            const c = document.createElement('canvas');
            c.width = 13 * dk;
            c.height = 17 * dk;
            const ctx = c.getContext('2d');
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(inner, dk, dk);
            const img = ctx.getImageData(0, 0, c.width, c.height);
            const d = img.data;
            // Hard alpha: faint anti-aliased pixels made a ragged fringe.
            for (let o = 0; o < d.length; o += 4) d[o + 3] = d[o + 3] > 96 ? 255 : 0;
            const width = outlinePx;
            for (let pass = 0; pass < width; pass++) {
                const solid = (x, y) => x >= 0 && y >= 0 && x < c.width && y < c.height && d[(y * c.width + x) * 4 + 3] > 0;
                const edge = [];
                for (let y = 0; y < c.height; y++) {
                    for (let x = 0; x < c.width; x++) {
                        if (solid(x, y)) continue;
                        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) edge.push(x, y);
                    }
                }
                for (let i = 0; i < edge.length; i += 2) {
                    const o = (edge[i + 1] * c.width + edge[i]) * 4;
                    d[o] = 5; d[o + 1] = 5; d[o + 2] = 8; d[o + 3] = 255;
                }
            }
            ctx.putImageData(img, 0, 0);
            url = c.toDataURL();
            // Only cache once ship art is loaded; before that it's a placeholder.
            const ready = typeof spriteLoader === 'undefined' || spriteLoader.loaded;
            if (ready) this._shipIcons[cacheKey] = url;
        } catch (e) {
            url = null;
        }
        return url;
    },
    /**
     * Outline width in texture pixels so it stays ~2 screen px at any zoom.
     * One texel's screen size = (marker px per base pixel / dk) × SVG screen scale.
     */
    getShipOutlineTexels(dk) {
        const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        const ctm = svg && svg.getScreenCTM ? svg.getScreenCTM() : null;
        const scale = ctm ? Math.hypot(ctm.a, ctm.b) : 0;
        if (!scale) return Math.max(1, Math.round(dk * 0.75));
        const basePx = Math.max(1, Math.round(32 * 0.7 / 13)); // same as the marker sizing
        const texelScreen = basePx * scale / dk;
        return Math.max(1, Math.min(dk * 2, Math.round(2 / texelScreen)));
    },
    /** Faction whose look the map cursor takes (the galaxy's main faction). */
    getCursorFaction() {
        if (typeof planetConfigManager === 'undefined' || !planetConfigManager.getGalaxyFaction) return 'terran';
        return String(planetConfigManager.getGalaxyFaction(this.galaxyId) || 'terran').toLowerCase();
    },
    /**
     * Selection cursor around a map node, styled per faction. f = half size,
     * L = arm length, t = stroke thickness. Terran: square brackets; Kronax:
     * heavy chevrons; Machine: pixel ticks; Pirate: jagged hooks; Voidborn:
     * organic curling tendrils that breathe instead of snapping.
     */
    /**
     * Selection corners: fixed on-screen gap/size, snapped to whole screen pixels.
     * Global Pixel Size: whole lattice cells (same grid as planets / vfMapPx).
     */
    updateSelectionFrames() {
        const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        if (!svg || !svg.viewBox || !svg.viewBox.baseVal) {
            this.syncLocateShipButton();
            return;
        }
        if (this._svgSizeEl !== svg || !this._svgSize) {
            const r = svg.getBoundingClientRect();
            const vb0 = svg.viewBox.baseVal;
            const ctm = svg.getScreenCTM && svg.getScreenCTM();
            const fit = vb0.width && vb0.height ? Math.min(r.width / vb0.width, r.height / vb0.height) : 0;
            const c = ctm && fit ? Math.hypot(ctm.a, ctm.b) / fit : 1;
            this._svgSizeEl = svg;
            this._svgSize = { w: r.width * c, h: r.height * c };
            if (!this._svgSizeReset) {
                this._svgSizeReset = () => { this._svgSize = null; };
                window.addEventListener('resize', this._svgSizeReset);
            }
        }
        const vb = svg.viewBox.baseVal;
        const s = vb.width && vb.height ? Math.min(this._svgSize.w / vb.width, this._svgSize.h / vb.height) : 0;
        if (!s) {
            this.syncLocateShipButton();
            return;
        }
        const gpf = this.mapGlobalPx();
        const sx = gpf > 0 ? this.mapScreenScale() : 0;
        const u = (gpf > 0 && sx > 0) ? (gpf / sx) : 0;
        // GP: sizes in whole lattice cells. Off: screen-px → map units.
        const cells = (nCells) => (u > 0 ? Math.max(1, nCells) * u : 0);
        const px = (n) => Math.max(1, Math.round(n)) / s;
        const key = (sx > 0 ? sx : s).toFixed(4) + '|' + gpf + (u > 0 ? '|' + u.toFixed(5) : '');
        svg.querySelectorAll(':is(.gm-node, .gm-post-node, .gm-border-station):is(.selected, .hovered) .gm-frame-slot').forEach((slot) => {
            if (slot._frameKey === key) return;
            slot._frameKey = key;
            const r = Number(slot.getAttribute('data-frame-r')) || 16;
            const ry = slot.hasAttribute('data-frame-ry') ? Number(slot.getAttribute('data-frame-ry')) : null;
            const post = slot.hasAttribute('data-frame-post');
            let gap, arm, thick, f, fy;
            if (u > 0) {
                const uL = this.mapPxLatticeUnit ? this.mapPxLatticeUnit() : u;
                const cu = uL > 0 ? uL : u;
                gap = Math.max(1, post ? 2 : 3) * cu;
                arm = Math.max(1, post ? 4 : 5) * cu;
                thick = cu;
                f = Math.round((r + gap) / cu) * cu;
                fy = ry == null ? null : Math.round((ry + gap) / cu) * cu;
            } else {
                gap = px(post ? 8 : 12);
                arm = px(post ? 10 : 16);
                thick = px(post ? 2 : 2);
                f = r + gap;
                fy = ry == null ? null : ry + gap;
            }
            slot.innerHTML = this.selectionFrameSvg(f, arm, thick, fy);
        });
        this.syncMissionMarkers(svg);
        // Stage labels: keep glyph scale = one lattice cell under GP.
        if (u > 0 && this.stageTextScale) {
            const kS = (this.getMapObjectScale() * this.stageTextScale()).toFixed(4);
            svg.querySelectorAll('.gm-stage-anchor').forEach((g) => {
                const rawR = Number(g.getAttribute('data-r')) || 0;
                const rSnap = Math.round(rawR / u) * u;
                g.setAttribute('data-r', String(rSnap));
                g.setAttribute('transform', `translate(0,${rSnap}) scale(${kS})`);
            });
            svg.querySelectorAll('.gm-px-txt').forEach((g) => {
                g.innerHTML = this.pixelTextSvg(g.dataset.s, +g.dataset.x, +g.dataset.y, g.dataset.a);
            });
        }
        this.syncLocateShipButton();
    },
    selectionFrameSvg(f, L, t, fy) {
        const faction = this.getCursorFaction();
        const gpf = this.mapGlobalPx();
        const live = gpf > 0 ? (this.mapScreenScale() || this._pxScreenScale || 0) : 0;
        const u = (gpf > 0 && live > 0) ? (gpf / live) : 0;
        const snap = (v) => (u > 0 ? Math.round(v / u) * u : v);
        // Under GP every faction uses axis-aligned cell rects (curves/strokes miss the raster).
        const raster = u > 0;
        f = snap(f);
        L = raster ? Math.max(u, snap(L)) : L;
        t = raster ? Math.max(u, snap(t)) : t;
        const fyS = fy == null ? null : snap(fy);
        const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
        let body = '';
        const rectCorner = (x, y, ix, iy) => {
            const x0 = Math.min(x, x + ix * L);
            const y0 = Math.min(y, y + iy * t);
            const x1 = Math.min(x, x + ix * t);
            const y1 = Math.min(y, y + iy * L);
            body += `<rect class="gm-corner" x="${x0}" y="${y0}" width="${L}" height="${t}"/>`;
            body += `<rect class="gm-corner" x="${x1}" y="${y1}" width="${t}" height="${L}"/>`;
        };
        corners.forEach(([sx, sy]) => {
            const x = snap(sx * f);
            const y = snap(sy * (fyS == null ? f : fyS));
            const ix = -sx;
            const iy = -sy;
            if (raster) {
                if (faction === 'machine') {
                    for (let i = 0; i < 3; i++) {
                        const d = i * (t + u);
                        const ox = ix < 0 ? t : 0;
                        const oy = iy < 0 ? t : 0;
                        body += `<rect class="gm-corner" x="${snap(x + ix * d - ox)}" y="${snap(y - oy)}" width="${t}" height="${t}"/>`;
                        if (i) body += `<rect class="gm-corner" x="${snap(x - ox)}" y="${snap(y + iy * d - oy)}" width="${t}" height="${t}"/>`;
                    }
                } else {
                    // Terran / Kronax / Pirate / Voidborn: same L-bracket cells (faction color via CSS).
                    rectCorner(x, y, ix, iy);
                }
                return;
            }
            switch (faction) {
                case 'voidborn': {
                    const c = L * 1.1;
                    body += `<path class="gm-corner-organic" d="M${x + ix * c} ${y + iy} ` +
                        `Q${x + ix * c * 0.35} ${y - iy * 2.5} ${x} ${y} ` +
                        `Q${x - ix * 2.5} ${y + iy * c * 0.35} ${x + ix} ${y + iy * c}"/>`;
                    break;
                }
                case 'kronax': {
                    const k = t * 1.6;
                    body += `<path class="gm-corner" d="M${x} ${y} L${x + ix * L} ${y} L${x + ix * (L - k)} ${y + iy * k} ` +
                        `L${x + ix * k} ${y + iy * k} L${x + ix * k} ${y + iy * (L - k)} L${x} ${y + iy * L} Z"/>`;
                    break;
                }
                case 'machine':
                    for (let i = 0; i < 3; i++) {
                        const d = i * (t + 1.5);
                        const ox = ix < 0 ? t : 0;
                        const oy = iy < 0 ? t : 0;
                        body += `<rect class="gm-corner" x="${x + ix * d - ox}" y="${y - oy}" width="${t}" height="${t}"/>`;
                        if (i) body += `<rect class="gm-corner" x="${x - ox}" y="${y + iy * d - oy}" width="${t}" height="${t}"/>`;
                    }
                    break;
                case 'pirate':
                    body += `<path class="gm-corner-stroke" d="M${x + ix * L} ${y + iy * t} L${x + ix * L * 0.55} ${y} L${x} ${y} ` +
                        `L${x} ${y + iy * L * 0.6} L${x + ix * t} ${y + iy * L}"/>`;
                    break;
                default:
                    rectCorner(x, y, ix, iy);
            }
        });
        return `<g class="gm-selection-frame gm-cursor-${faction}" style="--cursor-t:${t}">${body}</g>`;
    },
    bindNodeClicks() {
        // Hover ends as soon as the pointer leaves the planet disc — the node
        // group (frame, emblems, labels) is much larger, so pointerleave came late.
        const svg = this.overlay.querySelector('.galaxy-map-svg');
        if (svg && !svg._gmHoverBound) {
            svg._gmHoverBound = true;
            const clear = () => { if (this.hoveredPlanetId) this.setHoveredPlanet(null); };
            svg.addEventListener('pointerleave', clear);
            const inDisc = (pid, e) => {
                const ctm = svg.getScreenCTM && svg.getScreenCTM();
                const at = this.locationPoint && this.locationPoint({ kind: 'planet', id: pid });
                if (!ctm || !at) return true;
                const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
                return Math.hypot(pt.x - at.x, pt.y - at.y) <= this.planetNodeSize(pid) / 2;
            };
            // Hovering a dim (locked) lane shows the same lock-icon route preview its
            // locked endpoint would, so the gate reads from the line too, not just the planet.
            const lockedEdgeTarget = (e) => {
                const edge = e.target && e.target.closest && e.target.closest('.gm-edge-hit');
                if (!edge) return null;
                return Array.from(edge.classList)
                    .map((c) => (c.indexOf('gm-e-') === 0 ? c.slice(5) : null))
                    .find((id) => id && !this.isUnlocked(id)) || null;
            };
            svg.addEventListener('pointermove', (e) => {
                const pid = this.hoveredPlanetId;
                if (pid) {
                    if (inDisc(pid, e) || lockedEdgeTarget(e) === pid) return;
                    clear();
                }
                // Back onto the disc from the frame area (no new pointerenter).
                const node = e.target && e.target.closest && e.target.closest('.gm-node[data-planet]');
                const over = node && node.getAttribute('data-planet');
                if (over && inDisc(over, e)) { this.setHoveredPlanet(over); return; }
                const lockedId = lockedEdgeTarget(e);
                if (lockedId) this.setHoveredPlanet(lockedId);
            });
        }
        this.overlay.querySelectorAll('.gm-node').forEach(node => {
            node.addEventListener('pointerenter', () => {
                const pid = node.getAttribute('data-planet');
                if (!pid || this.hoveredPlanetId === pid) return;
                this.setHoveredPlanet(pid);
            });
            node.addEventListener('pointerleave', () => {
                const pid = node.getAttribute('data-planet');
                if (!pid) return;
                if (this.hoveredPlanetId === pid) this.setHoveredPlanet(null);
            });
            node.addEventListener('click', () => {
                const pid = node.getAttribute('data-planet');
                if (!pid) return;
                this.markUserPicked();
                this.selectPlanet(pid);
            });
            node.addEventListener('dblclick', () => {
                const pid = node.getAttribute('data-planet');
                if (!pid) return;
                this.selectPlanet(pid);
                this.confirm();
            });
        });
    },
    /**
     * Visible map window: fits planets and posts snugly (zoomed in), then
     * applies the player's wheel zoom / drag pan kept in this.mapZoom/mapPan.
     */
    getMapViewBox(W, H, pad) {
        // This runs for every coalesced pan frame. Keep bounds as scalars:
        // building/mapping point arrays and spreading into Math.min/max
        // created short lived garbage on each pointer update.
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const nodes = this.map && this.map.nodes || [];
        const posts = this.getTradingPosts();
        const addPoint = (n) => {
            const x = W / 2 + (n.x - 0.5) * (W - pad * 2) * 2.0;
            const y = H / 2 + (n.y - 0.5) * (H - pad * 2) * 2.0;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        };
        for (let i = 0; i < nodes.length; i++) addPoint(nodes[i]);
        for (let i = 0; i < posts.length; i++) addPoint(posts[i]);
        const suns = typeof planetConfigManager !== 'undefined' && planetConfigManager.getGalaxySuns
            ? planetConfigManager.getGalaxySuns(this.galaxyId) || [] : [];
        for (let i = 0; i < suns.length; i++) addPoint(suns[i]);
        let x0 = 0, y0 = 0, x1 = W, y1 = H;
        if (minX !== Infinity) {
            // Room for the faction emblems above each planet, the stage
            // label below, and the galaxy badges in the top-right corner.
            // Keep a generous orbit around the nodes so the galaxy does not
            // look cramped when the map opens.
            x0 = minX - 150;
            x1 = maxX + 190;
            y0 = minY - 140;
            y1 = maxY + 120;
        }
        // Match the on-screen area's aspect so meet-scaling fills it.
        const area = this.overlay && this.overlay.querySelector('#gmMapArea');
        let aspect = this._mapAreaAspect;
        if (!(aspect > 0)) {
            aspect = area && area.clientWidth > 0 && area.clientHeight > 0
                ? area.clientWidth / area.clientHeight : W / H;
            this._mapAreaAspect = aspect;
        }
        let w = x1 - x0, h = y1 - y0;
        if (w / h < aspect) w = h * aspect; else h = w / aspect;
        const baseW = w;
        const baseH = h;
        const baseCx = (x0 + x1) / 2;
        const baseCy = (y0 + y1) / 2;
        let cx = baseCx;
        let cy = baseCy;
        if (this._panAnchor) {
            cx = this._panAnchor.x;
            cy = this._panAnchor.y;
        } else if (!this.mapPan && typeof profileManager !== 'undefined' && profileManager.getShipLocation) {
            const loc = profileManager.getShipLocation(this.galaxyId);
            const target = loc && loc.kind === 'post'
                ? this.getTradingPosts().find((p) => p.id === loc.id)
                : (loc && this.nodeById[loc.id]);
            if (target) {
                cx = W / 2 + (target.x - 0.5) * (W - pad * 2) * 2.0;
                cy = H / 2 + (target.y - 0.5) * (H - pad * 2) * 2.0;
            }
        }
        cx += this.mapPan ? this.mapPan.x : 0;
        cy += this.mapPan ? this.mapPan.y : 0;
        const z = this.mapZoom || 1;
        w /= z;
        h /= z;
        // Keep enough of the galaxy in view that panning never loses the map,
        // while retaining a little overscroll for a natural camera feel.
        const limitCenter = (center, baseCenter, baseSize, viewSize) => {
            const overscroll = Math.min(baseSize, viewSize) * 0.25;
            const min = baseCenter - baseSize / 2 + viewSize / 2 - overscroll;
            const max = baseCenter + baseSize / 2 - viewSize / 2 + overscroll;
            return min > max ? baseCenter : Math.max(min, Math.min(max, center));
        };
        const clampedCx = limitCenter(cx, baseCx, baseW, w);
        const clampedCy = limitCenter(cy, baseCy, baseH, h);
        if (this.mapPan && (clampedCx !== cx || clampedCy !== cy)) {
            const panBaseX = this._panAnchor ? this._panAnchor.x : baseCx;
            const panBaseY = this._panAnchor ? this._panAnchor.y : baseCy;
            this.mapPan.x = clampedCx - panBaseX;
            this.mapPan.y = clampedCy - panBaseY;
        }
        cx = clampedCx;
        cy = clampedCy;
        return [cx - w / 2, cy - h / 2, w, h];
    },
    /**
     * Align mapZoom / pan with the SVG's live viewBox (flight and camera
     * anims write the viewBox directly; without this, the next re-render
     * snaps to a stale mapZoom — usually a zoom-out jump on arrival).
     */
    adoptViewBoxZoom(svg) {
        const el = svg || (this.overlay && this.overlay.querySelector('.galaxy-map-svg'));
        if (!el || !el.viewBox || !el.viewBox.baseVal) return;
        const vb = el.viewBox.baseVal;
        if (!(vb.width > 0) || !(vb.height > 0)) return;
        const z0 = this.mapZoom;
        this.mapZoom = 1;
        const base = this.getMapViewBox(GM_MAP_W, GM_MAP_H, GM_MAP_PAD);
        this.mapZoom = z0;
        const next = Math.min(12, Math.max(0.35, base[2] / vb.width));
        this.mapZoom = next;
        this._userMapZoom = next;
        this._panAnchor = { x: vb.x + vb.width / 2, y: vb.y + vb.height / 2 };
        this.mapPan = { x: 0, y: 0 };
    },
    /**
     * Camera: when the selection changes, glide (animated viewBox) so both
     * the player ship and the selected planet / station are in view. Only
     * zooms out if they don't fit; never zooms in past the player's zoom.
     */
    frameSelectionCamera(withShip) {
        if (this._flight || !this.overlay || typeof profileManager === 'undefined') return;
        const svg = this.overlay.querySelector('.galaxy-map-svg');
        if (!svg || !svg.viewBox || !svg.viewBox.baseVal) return;
        const target = this.selectedPostId
            ? { kind: 'post', id: this.selectedPostId }
            : (this.selectedPlanetId ? { kind: 'planet', id: this.selectedPlanetId } : null);
        const key = target ? target.kind + ':' + target.id : '';
        if (key === this._camKey && !withShip) return;
        this._camKey = key;
        if (!target || !this.locationPoint) return;
        const shipLoc = profileManager.getShipLocation ? profileManager.getShipLocation(this.galaxyId) : null;
        const a = this.locationPoint(target);
        const b = shipLoc ? this.locationPoint(shipLoc) : null;
        if (!a) return;
        // Callers can opt into framing the selected target and the ship together.
        const pts = b && withShip ? [a, b] : [a];
        // Same spot as the ship (or nothing to compare): just centre on it.
        const margin = 110;
        const x0 = Math.min(...pts.map((p) => p.x)) - margin;
        const x1 = Math.max(...pts.map((p) => p.x)) + margin;
        const y0 = Math.min(...pts.map((p) => p.y)) - margin;
        const y1 = Math.max(...pts.map((p) => p.y)) + margin;
        const cur = svg.viewBox.baseVal;
        const from = [cur.x, cur.y, cur.width, cur.height];
        const aspect = cur.width / Math.max(1, cur.height);
        let w = cur.width;
        if (withShip === 'follow' && pts.length > 1) {
            // Keyboard navigation: centre between ship and target and zoom to fit both —
            // further apart = further out, never closer than the player's own zoom.
            const baseW = cur.width * (this.mapZoom || 1);
            const wFit = Math.max(x1 - x0, (y1 - y0) * aspect);
            if (this._userMapZoom == null) this._userMapZoom = this.mapZoom || 1; // remember the player's own zoom
            const userZ = this._userMapZoom;
            // Target on the ship itself: no need to fit anything, keep the player's zoom.
            const apart = Math.hypot(a.x - b.x, a.y - b.y) > 4;
            const z = apart ? Math.max(0.35, Math.min(userZ, baseW / Math.max(1, wFit))) : userZ;
            w = baseW / z;
        } else if (pts.length > 1) {
            // Selecting a single target only pans: keep the user's zoom. Widen
            // the frame only when the ship has to fit in as well.
            if (x1 - x0 > w) w = x1 - x0;
            if ((y1 - y0) * aspect > w) w = (y1 - y0) * aspect;
        }
        // Dead band: tiny zoom corrections just look like jitter — keep the current zoom.
        if (Math.abs(Math.log(w / cur.width)) < 0.15) w = cur.width;
        const h = w / aspect;
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        const to = [cx - w / 2, cy - h / 2, w, h];
        // Pan target now; commit mapZoom only when the glide finishes so an
        // interrupted anim (flight start) cannot leave a stale zoom behind.
        this._panAnchor = { x: cx, y: cy };
        this.mapPan = { x: 0, y: 0 };
        const targetZoom = (this.mapZoom || 1) * (cur.width / w);
        // Animate the viewBox: centre moves linearly, zoom in log space, so pan and zoom stay in sync.
        const start = performance.now();
        const fcx = from[0] + from[2] / 2, fcy = from[1] + from[3] / 2;
        const travel = Math.hypot(cx - fcx, cy - fcy) / Math.max(1, cur.width);
        const dur = Math.round(Math.max(380, Math.min(900, 380 + travel * 700 + Math.abs(Math.log(w / cur.width)) * 300)));
        const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        const lw0 = Math.log(from[2]), lw1 = Math.log(w);
        const token = (this._camAnim = {});
        const step = (now) => {
            if (this._camAnim !== token || !svg.isConnected || this._flight) {
                // Flight / cancel: keep whatever viewBox is showing.
                if (this._flight && this.adoptViewBoxZoom) this.adoptViewBoxZoom(svg);
                return;
            }
            const t = Math.min(1, (now - start) / dur);
            const k = ease(t);
            const vw = Math.exp(lw0 + (lw1 - lw0) * k);
            const vh = vw / aspect;
            const vcx = fcx + (cx - fcx) * k, vcy = fcy + (cy - fcy) * k;
            svg.setAttribute('viewBox', [vcx - vw / 2, vcy - vh / 2, vw, vh].map((v) => v.toFixed(2)).join(' '));
            this.updateSelectionFrames();
            this.syncEdgeMarkers();
            if (t < 1) {
                requestAnimationFrame(step);
                return;
            }
            this.mapZoom = targetZoom;
            this._panAnchor = { x: cx, y: cy };
            this.mapPan = { x: 0, y: 0 };
            this._camAnim = null;
        };
        requestAnimationFrame(step);
    },
    /** Glide the camera (viewBox) to `to` = [x, y, w, h], panning linearly and zooming in log space; resolves false if interrupted. */
    glideViewBox(to, dur) {
        return new Promise((resolve) => {
            const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
            if (!to || this._flight || !svg || !svg.viewBox || !svg.viewBox.baseVal) {
                resolve(false);
                return;
            }
            const cur = svg.viewBox.baseVal;
            const aspect = cur.width / Math.max(1, cur.height);
            const fcx = cur.x + cur.width / 2, fcy = cur.y + cur.height / 2;
            const tcx = to[0] + to[2] / 2, tcy = to[1] + to[3] / 2;
            const lw0 = Math.log(cur.width), lw1 = Math.log(to[2]);
            const ms = dur || 650;
            const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
            const start = performance.now();
            const token = (this._camAnim = {});
            const step = (now) => {
                if (this._camAnim !== token || !svg.isConnected || this._flight) {
                    resolve(false);
                    return;
                }
                const t = Math.min(1, (now - start) / ms);
                const k = ease(t);
                const vw = Math.exp(lw0 + (lw1 - lw0) * k);
                const vh = vw / aspect;
                const vcx = fcx + (tcx - fcx) * k, vcy = fcy + (tcy - fcy) * k;
                svg.setAttribute('viewBox', [vcx - vw / 2, vcy - vh / 2, vw, vh].map((v) => v.toFixed(2)).join(' '));
                this.updateSelectionFrames();
                this.syncEdgeMarkers();
                if (t < 1) {
                    requestAnimationFrame(step);
                    return;
                }
                this._panAnchor = { x: tcx, y: tcy };
                this.mapPan = { x: 0, y: 0 };
                this._camAnim = null;
                resolve(true);
            };
            requestAnimationFrame(step);
        });
    },
    /** Close-up viewBox on a planet (never further out than now), planet left of centre so the scan tip fits beside it. */
    planetCloseUpBox(id) {
        const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        const pt = this.locationPoint ? this.locationPoint({ kind: 'planet', id: id }) : null;
        if (!svg || !svg.viewBox || !svg.viewBox.baseVal || !pt) return null;
        const cur = svg.viewBox.baseVal;
        const aspect = cur.width / Math.max(1, cur.height);
        const node = this.overlay.querySelector(`.gm-node[data-planet="${id}"]`);
        const size = (node && Number(node.getAttribute('data-size'))) || 48;
        const w = Math.min(cur.width, Math.max(size * 7, 180));
        const h = w / aspect;
        const cx = pt.x + w * 0.14;
        return [cx - w / 2, pt.y - h / 2, w, h];
    },
    /** Switch a planet rendered as locked (reveal pending) to its active look, with scan ring and sweep. */
    lightUpPlanetNode(id) {
        if (this._revealPending) delete this._revealPending[id];
        const node = this.overlay && this.overlay.querySelector(`.gm-node[data-planet="${id}"]`);
        if (!node || !node.classList.contains('locked')) return;
        node.classList.remove('locked');
        node.classList.add('unlocked', 'gm-unlock-reveal');
        const lit = node.querySelector('.gm-planet-lit');
        if (lit) {
            lit.classList.remove('is-locked');
            lit.classList.add('is-active');
        }
        const wrap = node.querySelector('.gm-node-icon-wrap');
        if (wrap) {
            const sid = String(id).toLowerCase();
            this._atmoTone = this._atmoTone || {};
            if (!this._atmoTone[sid]) {
                this._atmoTone[sid] = (typeof planetSVGManager !== 'undefined' && planetSVGManager.getPlanetAtmoHaze)
                    ? planetSVGManager.getPlanetAtmoHaze(sid) : '';
            }
            wrap.classList.remove('dimmed');
            wrap.classList.add('has-atmo');
            wrap.style.setProperty('--atmo', this._atmoTone[sid] || '#9fd8ff');
        }
        const lock = node.querySelector('.gm-locked-icon');
        if (lock) {
            lock.classList.add('is-breaking');
            setTimeout(() => lock.remove(), 500);
        }
        const title = node.querySelector(':scope > title');
        if (title) title.textContent = String(id).toUpperCase();
        const r = (Number(node.getAttribute('data-size')) || 48) / 2;
        const fx = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        fx.setAttribute('class', 'gm-unlock-fx');
        fx.innerHTML = `<circle class="gm-unlock-flash" r="${r}"/>`
            + `<circle class="gm-unlock-ring" r="${r + 3}"/>`
            + `<rect class="gm-unlock-scan" x="${-r - 4}" y="${-r - 4}" width="${2 * r + 8}" height="2" style="--scan:${2 * r + 8}px"/>`;
        node.appendChild(fx);
        setTimeout(() => {
            fx.remove();
            node.classList.remove('gm-unlock-reveal');
        }, 1400);
    },
    /** Stats tooltip beside a freshly unlocked planet, built up by a scan line. */
    showUnlockScanTip(id) {
        const node = this.overlay && this.overlay.querySelector(`.gm-node[data-planet="${id}"]`);
        if (!node) return null;
        const anchor = node.querySelector('.gm-planet-lit') || node;
        const nr = anchor.getBoundingClientRect();
        const info = this.getPlanetInfo(id);
        const prog = this.getPlanetStageProgress ? this.getPlanetStageProgress(id) : null;
        const rows = [
            ['STATUS', 'REACHABLE'],
            ['THREAT', String(info.difficulty || '—').toUpperCase()],
            ['HOSTILES', String(info.enemyCount)],
            ['STAGES', prog ? (prog.total - 1) + ' + BOSS' : '3 + BOSS']
        ];
        const tip = document.createElement('div');
        tip.className = 'gm-unlock-tip';
        const head = document.createElement('div');
        head.className = 'gm-unlock-tip-head';
        head.textContent = 'NEW SECTOR · SCAN';
        const name = document.createElement('div');
        name.className = 'gm-unlock-tip-name';
        name.textContent = String(info.name || id).toUpperCase();
        tip.append(head, name);
        rows.forEach(([k, v], i) => {
            const row = document.createElement('div');
            row.className = 'gm-unlock-tip-row';
            row.style.setProperty('--i', String(i));
            const a = document.createElement('span');
            a.textContent = k;
            const b = document.createElement('b');
            b.textContent = v;
            row.append(a, b);
            tip.appendChild(row);
        });
        const scan = document.createElement('i');
        scan.className = 'gm-unlock-tip-scan';
        tip.appendChild(scan);
        tip.style.left = Math.round(nr.right + 14) + 'px';
        tip.style.top = Math.round(nr.top + nr.height / 2) + 'px';
        document.body.appendChild(tip);
        // Keep it on screen: flip to the planet's left side when it would overflow.
        const tr = tip.getBoundingClientRect();
        if (tr.right > window.innerWidth - 8) tip.style.left = Math.max(8, Math.round(nr.left - 14 - tr.width)) + 'px';
        return tip;
    },
    hideUnlockScanTip(tip) {
        if (!tip) return;
        tip.classList.add('is-leaving');
        setTimeout(() => tip.remove(), 260);
    },
    /**
     * After a cleared planet: the camera zooms in on each newly reachable planet,
     * which switches from locked to active while a scan tip lists its stats,
     * then glides back to where it was. A player camera move cuts the tour short
     * and lights the rest up at once.
     */
    revealUnlockedPlanets(ids) {
        const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        const list = (ids || []).filter((id) => this.overlay && this.overlay.querySelector(`.gm-node[data-planet="${id}"]`));
        const lightAll = () => (ids || []).forEach((id) => this.lightUpPlanetNode(id));
        if (!list.length || !svg || !svg.viewBox || !svg.viewBox.baseVal) {
            lightAll();
            return;
        }
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const token = (this._revealRun = {});
        let home = null;
        let tip = null;
        let cut = false;
        let chain = wait(500).then(() => {
            const vb = svg.viewBox.baseVal;
            home = [vb.x, vb.y, vb.width, vb.height];
        });
        list.forEach((id) => {
            chain = chain.then(() => {
                if (cut || this._revealRun !== token) return null;
                return this.glideViewBox(this.planetCloseUpBox(id), 750).then((ok) => {
                    if (!ok) {
                        cut = true;
                        return null;
                    }
                    this.lightUpPlanetNode(id);
                    tip = this.showUnlockScanTip(id);
                    return wait(2300).then(() => {
                        this.hideUnlockScanTip(tip);
                        tip = null;
                        // The player took the camera meanwhile: stop the tour.
                        if (this._camAnim) cut = true;
                    });
                });
            });
        });
        chain.then(() => {
            this.hideUnlockScanTip(tip);
            lightAll();
            if (this._revealRun !== token) return;
            this._revealRun = null;
            if (!cut && home) this.glideViewBox(home, 700);
        });
    },
    /** True when the player ship marker lies in the visible map viewport. */
    isShipOnScreen() {
        const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        if (!svg || !svg.viewBox || !svg.viewBox.baseVal || !this.locationPoint) return true;
        if (typeof profileManager === 'undefined' || !profileManager.getShipLocation) return true;
        const loc = profileManager.getShipLocation(this.galaxyId);
        const p = loc ? this.locationPoint(loc) : null;
        if (!p) return true;
        const vb = svg.viewBox.baseVal;
        const r = svg.getBoundingClientRect();
        if (!vb.width || !vb.height || !r.width || !r.height) return true;
        // preserveAspectRatio meet: only the centred visible slice of the viewBox.
        const s = Math.min(r.width / vb.width, r.height / vb.height);
        const visW = r.width / s;
        const visH = r.height / s;
        const left = vb.x + (vb.width - visW) / 2;
        const top = vb.y + (vb.height - visH) / 2;
        const pad = 16;
        return p.x >= left - pad && p.x <= left + visW + pad
            && p.y >= top - pad && p.y <= top + visH + pad;
    },

    /** FIND SHIP only when the ship has left the screen. */
    syncLocateShipButton() {
        const btn = this.overlay && this.overlay.querySelector('#gmLocateShip');
        if (!btn) return;
        const show = !this.isShipOnScreen();
        btn.hidden = !show;
        btn.setAttribute('aria-hidden', show ? 'false' : 'true');

        this.syncShipEdgeMarker(show);
        this.syncMissionEdgeMarker();
        this.syncMainQuestGuide();
    },

    /** Keep edge arrows locked to the live camera during pan/zoom animation frames. */
    syncEdgeMarkers() {
        if (!this.overlay || !this.overlay.isConnected || this._flight) return;
        this.syncShipEdgeMarker(!this.isShipOnScreen());
        this.syncMissionEdgeMarker();
        this.syncMainQuestGuide();
    },

    /**
     * Main quest: a text hint at the top of the map plus a bouncing arrow over the target planet
     * (when it is on screen; off screen the edge marker already points the way).
     */
    syncMainQuestGuide() {
        const area = this.overlay && this.overlay.querySelector('#gmMapArea');
        const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        if (!area || !svg) return;
        const prof = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile) ? profileManager.getActiveProfile() : null;
        const m = prof && prof.activeMission;
        const pt = (m && m.main && !this._flight) ? this.getActiveMissionPoint() : null;
        let hint = area.querySelector('.gm-main-hint');
        let ptr = area.querySelector('.gm-main-pointer');
        if (!pt) {
            if (hint) hint.hidden = true;
            if (ptr) ptr.hidden = true;
            return;
        }
        if (!hint) {
            hint = document.createElement('div');
            hint.className = 'gm-main-hint';
            area.appendChild(hint);
        }
        const esc = (v) => String(v || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
        const where = m.planetName ? ' → ' + m.planetName : '';
        const text = (m.objective || m.hint || m.name || 'MAIN QUEST');
        const key = text + '|' + where + '|' + (m.name || '');
        if (hint._key !== key) {
            hint._key = key;
            hint.innerHTML = '<b>MAIN QUEST · ' + esc(String(m.name || '').toUpperCase()) + '</b><span>' + esc(text) + esc(where) + '</span>';
        }
        hint.hidden = false;
        if (!ptr) {
            ptr = document.createElement('div');
            ptr.className = 'gm-main-pointer';
            ptr.setAttribute('aria-hidden', 'true');
            area.appendChild(ptr);
        }
        if (!this.isActiveMissionOnScreen()) { ptr.hidden = true; return; }
        const vb = svg.viewBox && svg.viewBox.baseVal;
        const r = svg.getBoundingClientRect();
        const ar = area.getBoundingClientRect();
        if (!vb || !vb.width || !r.width || !ar.width) { ptr.hidden = true; return; }
        const sc = Math.min(r.width / vb.width, r.height / vb.height);
        const left = vb.x + (vb.width - r.width / sc) / 2;
        const top = vb.y + (vb.height - r.height / sc) / 2;
        const z = area.offsetWidth ? ar.width / area.offsetWidth : 1;
        const x = Math.round((r.left + (pt.x - left) * sc - ar.left) / z);
        const y = Math.round((r.top + (pt.y - top) * sc - ar.top) / z);
        ptr.hidden = false;
        if (ptr._k !== x + '|' + y) {
            ptr._k = x + '|' + y;
            ptr.style.left = x + 'px';
            ptr.style.top = y + 'px';
        }
    },

    /** Active-mission planet point in map coords, or null when none / other galaxy. */
    getActiveMissionPoint() {
        if (typeof profileManager === 'undefined' || !profileManager.getActiveProfile) return null;
        if (!this.locationPoint) return null;
        const p = profileManager.getActiveProfile();
        const m = p && p.activeMission;
        if (!m || !m.planetId) return null;
        if (m.galaxyId && this.galaxyId && String(m.galaxyId) !== String(this.galaxyId)) return null;
        return this.locationPoint({ kind: 'planet', id: m.planetId });
    },

    /** True when the active-mission planet lies in the visible map viewport. */
    isActiveMissionOnScreen() {
        const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        if (!svg || !svg.viewBox || !svg.viewBox.baseVal) return true;
        const pt = this.getActiveMissionPoint();
        if (!pt) return true;
        const vb = svg.viewBox.baseVal;
        const r = svg.getBoundingClientRect();
        if (!vb.width || !vb.height || !r.width || !r.height) return true;
        const s = Math.min(r.width / vb.width, r.height / vb.height);
        const visW = r.width / s;
        const visH = r.height / s;
        const left = vb.x + (vb.width - visW) / 2;
        const top = vb.y + (vb.height - visH) / 2;
        const pad = 16;
        return pt.x >= left - pad && pt.x <= left + visW + pad
            && pt.y >= top - pad && pt.y <= top + visH + pad;
    },

    /**
     * Active mission off screen: edge arrow points toward its planet.
     * Click focuses the camera on that mission planet.
     */
    syncMissionEdgeMarker() {
        const area = this.overlay && this.overlay.querySelector('#gmMapArea');
        const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        if (!area || !svg) return;
        let el = area.querySelector('.gm-mission-edge');
        const pt = this.getActiveMissionPoint();
        const show = !!(pt && !this._flight && !this.isActiveMissionOnScreen());
        if (!show) {
            if (el && !el.hidden) el.hidden = true;
            return;
        }
        const p = profileManager.getActiveProfile();
        const m = p && p.activeMission;
        const planetId = m && m.planetId;
        const vb = svg.viewBox && svg.viewBox.baseVal;
        const r = svg.getBoundingClientRect();
        const ar = area.getBoundingClientRect();
        if (!planetId || !vb || !vb.width || !r.width || !ar.width) {
            if (el) el.hidden = true;
            return;
        }
        if (!el) {
            el = document.createElement('button');
            el.type = 'button';
            el.className = 'gm-mission-edge';
            el.innerHTML = `<span class="gm-mission-edge-arrow"></span><span class="gm-mission-edge-ico" aria-hidden="true"></span>`;
            el.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const id = el._missionPlanetId;
                if (!id) return;
                if (this.selectPlanet) this.selectPlanet(id);
                else if (this.frameSelectionCamera) this.frameSelectionCamera('follow');
            });
            ['pointerdown', 'mousedown', 'wheel'].forEach((t) => el.addEventListener(t, (ev) => ev.stopPropagation()));
            area.appendChild(el);
        }
        el._missionPlanetId = planetId;
        const type = String((m && m.type) || 'MISSION').toUpperCase();
        el.title = type + ' · center map on mission';
        el.setAttribute('aria-label', 'Center map on active mission');
        const fStyle = m.factionId && typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle
            ? factionShipStyles.getFactionStyle(m.factionId) : null;
        const accent = (fStyle && fStyle.accent) || '';
        if (accent) el.style.setProperty('--gm-mission-edge-accent', accent);
        else el.style.removeProperty('--gm-mission-edge-accent');
        const icoHost = el.querySelector('.gm-mission-edge-ico');
        if (icoHost && el._missionIcoKey !== type + '|' + accent) {
            el._missionIcoKey = type + '|' + accent;
            icoHost.innerHTML = (typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml)
                ? iconRenderer.imgHtml('navScroll', 18, 'gm-mission-edge-img', '#f2fbff', false)
                : '';
        }
        if (el.hidden) el.hidden = false;
        const s = Math.min(r.width / vb.width, r.height / vb.height);
        const visW = r.width / s;
        const visH = r.height / s;
        const left = vb.x + (vb.width - visW) / 2;
        const top = vb.y + (vb.height - visH) / 2;
        const missionX = r.left + (pt.x - left) * s;
        const missionY = r.top + (pt.y - top) * s;
        const inset = 60;
        const cx = ar.left + ar.width / 2;
        const cy = ar.top + ar.height / 2;
        const dx = missionX - cx;
        const dy = missionY - cy;
        const hx = ar.width / 2 - inset;
        const hy = ar.height / 2 - inset;
        const k = Math.min(dx ? hx / Math.abs(dx) : Infinity, dy ? hy / Math.abs(dy) : Infinity);
        const z = area.offsetWidth ? ar.width / area.offsetWidth : 1;
        const x = Math.round((ar.width / 2 + dx * k) / z);
        const y = Math.round((ar.height / 2 + dy * k) / z);
        const ang = Math.round(Math.atan2(dy, dx) * 180 / Math.PI);
        const key = x + '|' + y + '|' + ang + '|' + planetId;
        if (el._edgeKey === key) return;
        el._edgeKey = key;
        el.style.left = x + 'px';
        el.style.top = y + 'px';
        el.style.setProperty('--gm-edge-angle', ang + 'deg');
    },

    /**
     * Ship off screen: a marker sits on the map edge in the ship's direction.
     * Clicking it glides the camera back to the ship (returnCameraToShip).
     */
    syncShipEdgeMarker(show) {
        const area = this.overlay && this.overlay.querySelector('#gmMapArea');
        const svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        if (!area || !svg) return;
        let el = area.querySelector('.gm-ship-edge');
        if (!show || this._flight) {
            if (el && !el.hidden) el.hidden = true;
            return;
        }
        const loc = profileManager.getShipLocation ? profileManager.getShipLocation(this.galaxyId) : null;
        const p = loc && this.locationPoint ? this.locationPoint(loc) : null;
        const vb = svg.viewBox && svg.viewBox.baseVal;
        const r = svg.getBoundingClientRect();
        const ar = area.getBoundingClientRect();
        if (!p || !vb || !vb.width || !r.width || !ar.width) {
            if (el) el.hidden = true;
            return;
        }
        if (!el) {
            el = document.createElement('button');
            el.type = 'button';
            el.className = 'gm-ship-edge';
            el.title = 'YOUR SHIP · center map on it';
            el.setAttribute('aria-label', 'Center map on your ship');
            const icon = this.getShipIconUrl ? this.getShipIconUrl() : '';
            el.innerHTML = `<span class="gm-ship-edge-arrow"></span>${icon ? `<img class="gm-ship-edge-img" src="${icon}" alt="" draggable="false">` : ''}`;
            el.addEventListener('click', (ev) => {
                ev.stopPropagation();
                this.returnCameraToShip();
            });
            ['pointerdown', 'mousedown', 'wheel'].forEach((t) => el.addEventListener(t, (ev) => ev.stopPropagation()));
            area.appendChild(el);
        }
        if (el.hidden) el.hidden = false;
        // Ship position in client px (preserveAspectRatio meet, same maths as isShipOnScreen).
        const s = Math.min(r.width / vb.width, r.height / vb.height);
        const visW = r.width / s;
        const visH = r.height / s;
        const left = vb.x + (vb.width - visW) / 2;
        const top = vb.y + (vb.height - visH) / 2;
        const shipX = r.left + (p.x - left) * s;
        const shipY = r.top + (p.y - top) * s;
        // Ray from the area centre to the ship, clamped to the inset edge.
        const inset = 60; // room for the arrow that sticks out towards the edge
        const cx = ar.left + ar.width / 2;
        const cy = ar.top + ar.height / 2;
        const dx = shipX - cx;
        const dy = shipY - cy;
        const hx = ar.width / 2 - inset;
        const hy = ar.height / 2 - inset;
        const k = Math.min(dx ? hx / Math.abs(dx) : Infinity, dy ? hy / Math.abs(dy) : Infinity);
        // Layout px may differ from client px under the GUI's CSS zoom.
        const z = area.offsetWidth ? ar.width / area.offsetWidth : 1;
        const x = Math.round((ar.width / 2 + dx * k) / z);
        const y = Math.round((ar.height / 2 + dy * k) / z);
        // Write only on change: idle re-syncs must not dirty the (filtered) map layer.
        const ang = Math.round(Math.atan2(dy, dx) * 180 / Math.PI);
        const key = x + '|' + y + '|' + ang;
        if (el._edgeKey === key) return;
        el._edgeKey = key;
        el.style.left = x + 'px';
        el.style.top = y + 'px';
        el.style.setProperty('--gm-edge-angle', ang + 'deg');
    },

    /** Glide the camera (current zoom) back to centre on the player ship. */
    /**
     * Centre on the ship you play and zoom in. opts.zoom (default 2.4) is the
     * target mapZoom; higher = closer. Also selects the ship's planet/post.
     */
    returnCameraToShip(opts) {
        if (!this.locationPoint) return;
        const loc = profileManager.getShipLocation ? profileManager.getShipLocation(this.galaxyId) : null;
        const p = loc ? this.locationPoint(loc) : null;
        if (!p) return;
        // Mark the location under the ship as the active selection.
        if (loc) {
            if (loc.kind === 'post') {
                this.selectedPostId = loc.id;
                const post = this.getTradingPosts && this.getTradingPosts().find((q) => q.id === loc.id);
                if (post && post.planetId) this.selectedPlanetId = post.planetId;
            } else if (loc.kind === 'planet' || !loc.kind) {
                this.selectedPostId = null;
                this.selectedPlanetId = loc.id;
            }
            this._camKey = '';
            this._picked = true;
            if (this.overlay) this.overlay.classList.add('is-picked');
            if (this.updateDetails) this.updateDetails();
            if (this.raiseSelectedMarker) this.raiseSelectedMarker();
        }
        // Re-query after details refresh — never animate a detached SVG.
        let svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
        if (!svg || !svg.viewBox || !svg.viewBox.baseVal) return;
        const cur = svg.viewBox.baseVal;
        const aspect = cur.width / Math.max(1, cur.height);
        const from = [cur.x, cur.y, cur.width, cur.height];
        const wantZoom = Math.max(2.2, Math.min(4.5,
            Number(opts && opts.zoom) || Math.max(this.mapZoom || 1, 3)));
        const baseW = cur.width * (this.mapZoom || 1);
        const w = baseW / wantZoom;
        const h = w / aspect;
        const to = [p.x - w / 2, p.y - h / 2, w, h];
        const panDist = Math.hypot((to[0] + to[2] / 2) - (from[0] + from[2] / 2),
            (to[1] + to[3] / 2) - (from[1] + from[3] / 2));
        const zoomDelta = Math.abs(Math.log(w / Math.max(1, cur.width)));
        const applyShipScale = () => {
            const live = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
            const shipScale = live && live.querySelector('.gm-ship-scale');
            if (!shipScale) return;
            const z = Math.max(0.35, this.mapZoom || 1);
            const k = Math.max(0.9, Math.min(2.4, 1.75 / Math.sqrt(z)));
            shipScale.setAttribute('transform', `scale(${k.toFixed(3)})`);
        };
        if (panDist < 2 && zoomDelta < 0.05) {
            this.mapZoom = wantZoom;
            this._panAnchor = { x: p.x, y: p.y };
            this.mapPan = { x: 0, y: 0 };
            svg.setAttribute('viewBox', to.map((v) => v.toFixed(2)).join(' '));
            svg.classList.toggle('gm-close-view', wantZoom >= 2.5);
            if (this.updateSelectionFrames) this.updateSelectionFrames();
            applyShipScale();
            this.syncLocateShipButton();
            return;
        }
        this._panAnchor = { x: p.x, y: p.y };
        this.mapPan = { x: 0, y: 0 };
        if (this._userMapZoom == null) this._userMapZoom = this.mapZoom || 1;
        const start = performance.now();
        const dur = Math.min(2400, 900 + panDist * 1.1 + zoomDelta * 400);
        const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        const fcx = from[0] + from[2] / 2;
        const fcy = from[1] + from[3] / 2;
        const tcx = p.x;
        const tcy = p.y;
        const lw0 = Math.log(from[2]);
        const lw1 = Math.log(w);
        const token = (this._camAnim = {});
        const step = (now) => {
            svg = this.overlay && this.overlay.querySelector('.galaxy-map-svg');
            if (this._camAnim !== token || !svg || !svg.isConnected || this._flight) return;
            const t = Math.min(1, (now - start) / dur);
            const k = ease(t);
            const vw = Math.exp(lw0 + (lw1 - lw0) * k);
            const vh = vw / aspect;
            const vcx = fcx + (tcx - fcx) * k;
            const vcy = fcy + (tcy - fcy) * k;
            svg.setAttribute('viewBox', [vcx - vw / 2, vcy - vh / 2, vw, vh].map((v) => v.toFixed(2)).join(' '));
            if (this.updateSelectionFrames) this.updateSelectionFrames();
            if (t < 1) {
                requestAnimationFrame(step);
                return;
            }
            this.mapZoom = wantZoom;
            this._panAnchor = { x: p.x, y: p.y };
            this.mapPan = { x: 0, y: 0 };
            svg.classList.toggle('gm-close-view', wantZoom >= 2.5);
            this._camAnim = null;
            applyShipScale();
            this.syncLocateShipButton();
        };
        requestAnimationFrame(step);
    },
    /**
     * Pointer (client px) → map viewBox coords. Uses the bounding rect, which
     * is zoom-corrected (zoom-rect-fix.js); getScreenCTM ignores the GUI's CSS
     * zoom on some engines, which made the zoom anchor drift and the map jump.
     */
    clientToMapPoint(svg, clientX, clientY) {
        const vb = svg.viewBox && svg.viewBox.baseVal;
        const r = svg.getBoundingClientRect();
        if (!vb || !vb.width || !r.width || !r.height) return null;
        // preserveAspectRatio="xMidYMid meet": uniform scale, centred.
        const s = Math.min(r.width / vb.width, r.height / vb.height);
        const ox = r.left + (r.width - vb.width * s) / 2;
        const oy = r.top + (r.height - vb.height * s) / 2;
        return { x: vb.x + (clientX - ox) / s, y: vb.y + (clientY - oy) / s };
    },
});
