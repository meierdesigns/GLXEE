"use strict";

// Start screen background: the pilot's home station as pixel art.
// Look follows the profile's faction; size/detail follows its station upgrade
// levels. Hovering a pilot on the scoreboard previews that pilot's station.
class StartStationBackdrop {
    static cloneDefaults() {
        const d = StartStationBackdrop.DEFAULT_ADJUST;
        return {
            station: { ...d.station },
            ship: { ...d.ship },
            planet: { ...d.planet }
        };
    }

    constructor() {
        this.W = 320;
        this.H = 180;
        this.palettes = {
            terran: { hull: '#3A6EA5', edge: '#1a3048', accent: '#7ec8ff' },
            kronax: { hull: '#C44B2F', edge: '#4a1810', accent: '#ff7a4a' },
            machine: { hull: '#2F8F6B', edge: '#0e3028', accent: '#50e0a8' },
            pirate: { hull: '#8B6914', edge: '#3a2e08', accent: '#d4a84a' },
            voidborn: { hull: '#7B2E86', edge: '#3a1238', accent: '#f09cff' }
        };
        this.el = document.createElement('div');
        this.el.className = 'start-station-backdrop';
        this.canvas = document.createElement('canvas');
        this.canvas.width = this.W;
        this.canvas.height = this.H;
        this.canvas.className = 'start-station-canvas';
        this.el.appendChild(this.canvas);
        this.ctx = this.canvas.getContext('2d');
        this.baseProfile = null;
        this.shownKey = null;
        this.fadeTimer = 0;
        // Idle animation (float/rotate/blink, stepped to a low rate to match the pixel-art look).
        this._faction = 'pirate';
        this._tier = 0;
        this._seed = 'none';
        // No pilot yet — deep-space vista only (no scrap-pile "home station").
        this._empty = true;
        this._stars = null;
        this._streaks = [];
        this._planetId = null;
        // The player's actual ship, rasterised once from the game's own ship renderer
        // and cached as an <img> so the ~12fps redraw loop can drawImage() it every
        // frame without re-rendering the ship model each time.
        this._shipImg = null;
        this._shipImgKey = null;
        // The decorative planet, animated the same way the galaxy/planet map spins
        // its globes (PlanetSVGManager's spin-frame model) instead of a static
        // image: _planetSpinModel/_planetSpinId identify the current planet's
        // rotation model, _planetFrameCache holds one rasterised <img> per frame
        // index (built lazily, on demand) so repeat frames (a full turn loops)
        // are free, and _planetCurFrame is the last frame actually ready to draw
        // (kept on screen while the next one is still decoding, so it never
        // flashes blank mid-rotation).
        this._planetSpinModel = null;
        this._planetSpinId = null;
        this._planetFrameCache = {};
        this._planetFrameLoading = {};
        this._planetCurFrame = null;
        this._raf = 0;
        this._lastFrameT = 0;
        // 8 fps is enough for bob/twinkle; 12fps + high RES was a main-thread tax on the whole app.
        this._frameInterval = 1000 / 8;
        this._visOk = true;
        this._visAt = 0;
        // Dev-mode layout overrides (drag to move, wheel to scale) per element — session-only
        // for now; "adjust" holds the live values, _hit the last-drawn selection geometry
        // of each element (refreshed every draw) used to hit-test pointer/wheel input against.
        this.adjust = StartStationBackdrop.cloneDefaults();
        this._hit = {};
        this.devResMult = StartStationBackdrop.DEFAULT_RES;
        // Values saved by the Backdrop Editor.
        try {
            const saved = JSON.parse(localStorage.getItem('vf_backdrop_adjust_v1') || 'null');
            if (saved && saved.adjust) {
                ['station', 'ship', 'planet'].forEach((k) => { if (saved.adjust[k]) Object.assign(this.adjust[k], saved.adjust[k]); });
                if (Number(saved.res) > 0) this.devResMult = Number(saved.res);
            }
        } catch (e) { /* defaults */ }
        this._dragKey = null;
        this._dragLast = null;
        this._initDevControls();
        // The canvas's logical resolution tracks the column's real on-screen size (instead of a
        // fixed 320x180 stretched via object-fit:cover), so a tall narrow column doesn't crop the
        // scene down to a thin vertical sliver.
        if (typeof ResizeObserver !== 'undefined') {
            this._ro = new ResizeObserver(() => this._syncSize());
            this._ro.observe(this.el);
        }
        // Global Pixel Size: rebuild the low-res lattice when the setting changes.
        window.addEventListener('vf:pixelsize', () => {
            this.W = 0;
            this.H = 0;
            this._gpCell = 0;
            try { this._loadPlanetImage(this._planetId, this._faction); } catch (e) { /* keep */ }
            this._syncSize();
        });
        this._startLoop();
    }

    /** Global Pixel Size in CSS px (0 = off). */
    _gp() {
        try {
            if (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getGlobalPixelPx) {
                return uiAppearanceManager.getGlobalPixelPx() || 0;
            }
        } catch (e) { /* ignore */ }
        return 0;
    }

    /**
     * Draw a bitmap onto the shared art lattice: dest size is a whole multiple of
     * `cell` (station zoom), via an intermediate nearest-neighbour downsample so
     * ship/planet texels match station block size instead of reading finer.
     */
    _drawLatticeImage(c, img, dx, dy, dw, dh, cell) {
        if (!img || !(dw > 0) || !(dh > 0)) return;
        const k = Math.max(1, Math.round(cell) || 1);
        const outW = Math.max(k, Math.round(dw / k) * k);
        const outH = Math.max(k, Math.round(dh / k) * k);
        const artW = Math.max(1, Math.round(outW / k));
        const artH = Math.max(1, Math.round(outH / k));
        c.imageSmoothingEnabled = false;
        if (k <= 1) {
            c.drawImage(img, dx, dy, outW, outH);
            return;
        }
        if (!this._latticeTmp) this._latticeTmp = document.createElement('canvas');
        const tmp = this._latticeTmp;
        if (tmp.width !== artW) tmp.width = artW;
        if (tmp.height !== artH) tmp.height = artH;
        const tx = tmp.getContext('2d');
        tx.imageSmoothingEnabled = false;
        tx.clearRect(0, 0, artW, artH);
        tx.drawImage(img, 0, 0, artW, artH);
        c.drawImage(tmp, dx, dy, outW, outH);
    }

    /** True only while the start screen's own dev mode (Shift+C) is on. */
    get devMode() {
        return typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
    }

    /** Converts a pointer/wheel event's client coords to this canvas's logical (CSS-pixel) space. */
    _eventToLocal(e) {
        const rect = this.canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return { x: 0, y: 0 };
        return {
            x: (e.clientX - rect.left) * (this.W / rect.width),
            y: (e.clientY - rect.top) * (this.H / rect.height)
        };
    }

    /** Pick the topmost object at the pointer, using the geometry from draw(). */
    _hitTest(x, y) {
        for (const key of ['ship', 'station', 'planet']) {
            const h = this._hit[key];
            if (!h) continue;
            const { left, top, right, bottom } = h;
            if (x < left || x > right || y < top || y > bottom) continue;
            if (!h.circle || Math.hypot(x - h.circle.x, y - h.circle.y) <= h.circle.radius) return key;
        }
        return null;
    }

    /** Visible bounds of the globe where its disc intersects the canvas. */
    _planetBounds(x, y, radius) {
        const dx = Math.max(0, -x, x - this.W);
        const dy = Math.max(0, -y, y - this.H);
        if (Math.hypot(dx, dy) >= radius) return null;
        const halfWidth = Math.sqrt(radius * radius - dy * dy);
        const halfHeight = Math.sqrt(radius * radius - dx * dx);
        return {
            left: Math.max(0, x - halfWidth), right: Math.min(this.W, x + halfWidth),
            top: Math.max(0, y - halfHeight), bottom: Math.min(this.H, y + halfHeight),
            circle: { x, y, radius }
        };
    }

    /** Map the nontransparent pixels of a cached sprite to its draw destination. */
    _spriteBounds(sprite, x, y, width, height) {
        this._spriteBoundsCache ??= new WeakMap();
        if (!this._spriteBoundsCache.has(sprite)) {
            const { width: w, height: h } = sprite;
            const pixels = sprite.getContext('2d').getImageData(0, 0, w, h).data;
            let left = w, top = h, right = 0, bottom = 0;
            for (let row = 0; row < h; row++) {
                for (let col = 0; col < w; col++) {
                    if (!pixels[(row * w + col) * 4 + 3]) continue;
                    left = Math.min(left, col);
                    right = Math.max(right, col + 1);
                    top = Math.min(top, row);
                    bottom = Math.max(bottom, row + 1);
                }
            }
            this._spriteBoundsCache.set(sprite, right ? { left, top, right, bottom } : null);
        }
        const bounds = this._spriteBoundsCache.get(sprite);
        if (!bounds) return null;
        const sx = width / sprite.width, sy = height / sprite.height;
        return {
            x: x + width / 2, y: y + height / 2,
            left: x + bounds.left * sx, right: x + bounds.right * sx,
            top: y + bounds.top * sy, bottom: y + bounds.bottom * sy
        };
    }

    /** The same corner and edge midpoint positions are used to paint and pick handles. */
    _handlePoints({ left, top, right, bottom }) {
        const midX = (left + right) / 2, midY = (top + bottom) / 2;
        return [
            [left, top], [midX, top], [right, top],
            [left, midY], [right, midY],
            [left, bottom], [midX, bottom], [right, bottom]
        ];
    }

    /** Which handle (if any) of the currently SELECTED element a point lands on. */
    _handleHitTest(x, y) {
        if (!this.selectedKey) return -1;
        const h = this._hit[this.selectedKey];
        if (!h) return -1;
        const pts = this._handlePoints(h);
        for (let i = 0; i < pts.length; i++) {
            if (Math.hypot(x - pts[i][0], y - pts[i][1]) <= 9) return i;
        }
        return -1;
    }

    _initDevControls() {
        // The currently *selected* element (persists after the click/drag ends, so its
        // bounding box + corner/edge handles stay visible until something else is picked
        // or empty space is clicked) — separate from _dragKey, which only matters mid-drag.
        this.selectedKey = null;
        // Resizing (handle drag) is a separate mode from moving (body drag): grabbing a
        // handle scales uniformly from the element's own center, like a ship-editor zone
        // resize, instead of the free per-axis drag the body itself does.
        this._dragHandle = null;
        this.canvas.addEventListener('pointerdown', (e) => {
            if (!this.devMode) return;
            const p = this._eventToLocal(e);
            const hIdx = this._handleHitTest(p.x, p.y);
            if (hIdx >= 0) {
                e.preventDefault();
                const h = this._hit[this.selectedKey];
                this._dragHandle = {
                    key: this.selectedKey,
                    cx: h.x, cy: h.y,
                    startR: Math.max(8, Math.hypot(p.x - h.x, p.y - h.y)),
                    startScale: this.adjust[this.selectedKey].scale
                };
                this.canvas.setPointerCapture(e.pointerId);
                return;
            }
            const key = this._hitTest(p.x, p.y);
            this.selectedKey = key;
            this._syncDevPanel();
            if (!key) return;
            e.preventDefault();
            this._dragKey = key;
            this._dragLast = p;
            this.canvas.setPointerCapture(e.pointerId);
        });
        this.canvas.addEventListener('pointermove', (e) => {
            if (!this.devMode) return;
            if (this._dragHandle) {
                const p = this._eventToLocal(e);
                const dh = this._dragHandle;
                const r = Math.max(8, Math.hypot(p.x - dh.cx, p.y - dh.cy));
                this.adjust[dh.key].scale = Math.max(0.2, Math.min(10, dh.startScale * (r / dh.startR)));
                this.draw(this._faction, this._tier, this._seed, this._lastFrameT);
                this._syncDevPanel();
                return;
            }
            if (!this._dragKey) return;
            const p = this._eventToLocal(e);
            const a = this.adjust[this._dragKey];
            a.dx += p.x - this._dragLast.x;
            a.dy += p.y - this._dragLast.y;
            this._dragLast = p;
            this.draw(this._faction, this._tier, this._seed, this._lastFrameT);
            this._syncDevPanel();
        });
        const endDrag = () => { this._dragKey = null; this._dragLast = null; this._dragHandle = null; };
        this.canvas.addEventListener('pointerup', endDrag);
        this.canvas.addEventListener('pointercancel', endDrag);
        this.canvas.addEventListener('wheel', (e) => {
            if (!this.devMode) return;
            const p = this._eventToLocal(e);
            const key = this._hitTest(p.x, p.y);
            if (!key) return;
            e.preventDefault();
            const a = this.adjust[key];
            a.scale = Math.max(0.2, Math.min(10, a.scale * (1 - e.deltaY * 0.001)));
            this.draw(this._faction, this._tier, this._seed, this._lastFrameT);
            this._syncDevPanel();
        }, { passive: false });

        // Small floating dev panel: resolution slider + current values + reset/copy.
        // Hidden unless dev mode is actually on (checked every frame via the draw loop).
        this.devPanel = document.createElement('div');
        this.devPanel.className = 'start-station-dev-panel';
        this.devPanel.hidden = true;
        // The small editor is opt-in; entering the start page in DevMode must not open it.
        this._smallBackdropEditorClosed = true;
        this.devPanel.innerHTML =
            '<div class="start-station-dev-head"><span>BACKDROP</span><span class="ssd-window-actions"><button type="button" class="ssd-window-toggle" aria-label="Maximize Backdrop editor" title="Maximize">□</button><button type="button" class="ssd-window-close" aria-label="Close Backdrop editor" title="Close">×</button></span></div>' +
            '<div class="start-station-dev-row ssd-render-mode"><span>RENDER</span><button type="button" id="ssdRenderMode">PIXEL</button></div>' +
            '<div class="start-station-dev-row ssd-res">' +
            '<label>RES <input type="range" id="ssdRes" min="0.25" max="3" step="0.05" value="' +
            StartStationBackdrop.DEFAULT_RES + '"><span id="ssdResOut">' +
            StartStationBackdrop.DEFAULT_RES.toFixed(2) + 'x</span></label>' +
            '</div>' +
            '<div class="start-station-dev-row start-station-dev-px">' +
            '<span>PIXEL</span>' +
            '<button type="button" data-ssd-px="1">1</button>' +
            '<button type="button" data-ssd-px="2">2</button>' +
            '<button type="button" data-ssd-px="4">4</button>' +
            '</div>' +
            '<div class="start-station-dev-meta" id="ssdMeta"></div>' +
            '<div class="start-station-dev-vals" id="ssdVals"></div>' +
            '<div class="start-station-dev-row">' +
            '<button type="button" id="ssdReset">RESET</button>' +
            '<button type="button" id="ssdCopy">COPY VALUES</button>' +
            '</div>';
        // On <html>, outside the scaled and clipped stage, so it can be moved anywhere in the window.
        // Movable by its free area; the position is remembered.
        document.querySelectorAll('html > .start-station-dev-panel').forEach((old) => old.remove());
        document.documentElement.appendChild(this.devPanel);
        const panel = this.devPanel;
        const POS_KEY = 'vf-ssd-panel-pos';
        const MODE_KEY = 'vf-ssd-render-mode';
        this.normalRendering = localStorage.getItem(MODE_KEY) === 'normal';
        panel.querySelector('#ssdRenderMode').addEventListener('click', () => {
            this.normalRendering = !this.normalRendering;
            localStorage.setItem(MODE_KEY, this.normalRendering ? 'normal' : 'pixel');
            this.W = 0; this.H = 0;
            this._syncSize();
            this._syncDevPanel();
        });
        const maxButton = panel.querySelector('.ssd-window-toggle');
        maxButton.addEventListener('click', () => {
            const open = () => {
                if (typeof backdropEditorUI !== 'undefined') backdropEditorUI.show();
            };
            if (typeof backdropEditorUI !== 'undefined') open();
            else if (typeof ensureVfEditors === 'function') ensureVfEditors(open);
        });
        panel.querySelector('.ssd-window-close').addEventListener('click', () => {
            this._smallBackdropEditorClosed = true;
            panel.style.display = 'none';
        });
        const place = (x, y) => {
            // While hidden the size is 0: the spot is then only kept inside the window.
            const r = panel.getBoundingClientRect();
            // The EDIT sidebar (left or right) is off limits.
            const dock = document.getElementById('vf-edit-dock');
            const d = dock ? dock.getBoundingClientRect() : null;
            const right = dock && dock.classList.contains('is-right');
            const minX = d && !right ? d.right : 0;
            const maxX = d && right ? d.left : window.innerWidth;
            x = Math.max(minX, Math.min(maxX - r.width, x));
            y = Math.max(0, Math.min(window.innerHeight - r.height, y));
            Object.assign(panel.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
        };
        Object.assign(panel.style, { position: 'fixed', zIndex: '100101', transformOrigin: '0 0', transform: 'scale(var(--stage-scale, 1))' });
        // It no longer lives inside the backdrop: follow the backdrop's visibility.
        clearInterval(this._devPanelWatch);
        this._devPanelWatch = setInterval(() => {
            const shown = !!this.devMode && !this._smallBackdropEditorClosed && !this._largeBackdropEditorOpen && this.el.isConnected && this.el.getClientRects().length > 0
                && getComputedStyle(this.el).visibility !== 'hidden';
            panel.style.display = shown ? '' : 'none';
            if (!shown) return;
            // Never moved: start on the backdrop's top-left corner. Moved: re-check, the sidebar may have grown.
            if (!localStorage.getItem(POS_KEY)) {
                const r = this.el.getBoundingClientRect();
                place(r.left + 10, r.top + 10);
            } else {
                place(panel.offsetLeft, panel.offsetTop);
            }
        }, 300);
        panel.style.cursor = 'move';
        panel.style.touchAction = 'none';
        panel.style.userSelect = 'none';
        try {
            const saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
            if (saved) place(saved.x, saved.y);
        } catch (e) { /* default position */ }
        panel.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || e.target.closest('input, button, label')) return;
            e.preventDefault();
            e.stopPropagation();
            const startX = panel.offsetLeft, startY = panel.offsetTop, px = e.clientX, py = e.clientY;
            panel.setPointerCapture(e.pointerId);
            const move = (m) => place(startX + m.clientX - px, startY + m.clientY - py);
            const up = () => {
                panel.removeEventListener('pointermove', move);
                panel.removeEventListener('pointerup', up);
                panel.removeEventListener('pointercancel', up);
                try { localStorage.setItem(POS_KEY, JSON.stringify({ x: panel.offsetLeft, y: panel.offsetTop })); } catch (err) { /* optional */ }
            };
            panel.addEventListener('pointermove', move);
            panel.addEventListener('pointerup', up);
            panel.addEventListener('pointercancel', up);
        });
        const resInput = this.devPanel.querySelector('#ssdRes');
        const resOut = this.devPanel.querySelector('#ssdResOut');
        resInput.addEventListener('input', () => {
            this.devResMult = Number(resInput.value) || 1;
            resOut.textContent = this.devResMult.toFixed(2) + 'x';
            this.W = 0; this.H = 0; // force _syncSize to re-apply at the new multiplier
            this._syncSize();
            this._syncDevPanel();
        });
        this.devPanel.querySelectorAll('[data-ssd-px]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const v = String(btn.getAttribute('data-ssd-px') || '2');
                try {
                    this.normalRendering = false;
                    localStorage.setItem('vf-ssd-render-mode', 'pixel');
                    if (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.setFx) {
                        uiAppearanceManager.setFx('pixelSize', v);
                    }
                } catch (e) { /* ignore */ }
                this.W = 0; this.H = 0; this._gpCell = 0;
                this._syncSize();
                this._syncDevPanel();
            });
        });
        this.devPanel.querySelector('#ssdReset').addEventListener('click', () => {
            this.adjust = StartStationBackdrop.cloneDefaults();
            this.devResMult = StartStationBackdrop.DEFAULT_RES;
            resInput.value = String(StartStationBackdrop.DEFAULT_RES);
            resOut.textContent = StartStationBackdrop.DEFAULT_RES.toFixed(2) + 'x';
            this.W = 0; this.H = 0;
            this._syncSize();
            this._syncDevPanel();
        });
        this.devPanel.querySelector('#ssdCopy').addEventListener('click', () => {
            const text = 'Station backdrop dev values:\n' + JSON.stringify(this.adjust, null, 2) +
                '\nres: ' + this.devResMult + '\npixelSize: ' + this._gp();
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
        });
    }

    _syncDevPanel() {
        if (!this.devPanel) return;
        const on = this.devMode;
        if (this.devPanel.hidden === on) this.devPanel.hidden = !on;
        if (!on) return;
        const gp = this.normalRendering ? 0 : this._gp();
        const effectiveGp = this.normalRendering ? 0 : gp;
        const modeButton = this.devPanel.querySelector('#ssdRenderMode');
        if (modeButton) {
            modeButton.textContent = this.normalRendering ? 'NORMAL' : 'PIXEL';
            modeButton.classList.toggle('is-active', this.normalRendering);
        }
        const meta = this.devPanel.querySelector('#ssdMeta');
        if (meta) {
            meta.textContent = this.W + '×' + this.H +
                (effectiveGp > 0 ? (' · gp ' + effectiveGp + 'px') : ' · full') +
                ' · res ' + (Number(this.devResMult) || 1).toFixed(2) + 'x';
        }
        this.devPanel.querySelectorAll('[data-ssd-px]').forEach((btn) => {
            const v = Number(btn.getAttribute('data-ssd-px'));
            btn.classList.toggle('is-active', !this.normalRendering && gp > 0 && v === gp);
        });
        const vals = this.devPanel.querySelector('#ssdVals');
        if (vals) {
            const head = '<div class="ssd-line ssd-cols"><b></b><i>DX</i><i>DY</i><i>SCALE</i></div>';
            vals.innerHTML = head + Object.keys(this.adjust).map((k) => {
                const a = this.adjust[k];
                const sel = k === this.selectedKey;
                return `<div class="ssd-line start-station-dev-val${sel ? ' is-selected' : ''}" data-ssd-key="${k}">` +
                    `<b>${k.toUpperCase()}</b><i>${a.dx.toFixed(0)}</i><i>${a.dy.toFixed(0)}</i><i>${a.scale.toFixed(2)}</i></div>`;
            }).join('');
        }
    }

    _syncSize() {
        // Match the container's aspect ratio (fixes the old crop-to-a-sliver bug).
        // Global Pixel Size on: one backing texel == one shared art pixel (== gp CSS px
        // after CSS nearest-neighbour stretch) so station, ship and planet share a grid.
        // Off: full CSS-pixel buffer × devicePixelRatio (previous HiDPI path).
        const w = Math.round(this.el.clientWidth), h = Math.round(this.el.clientHeight);
        if (w < 10 || h < 10) return;
        if (window.vfResizing) { this._deferSync(); return; }

        const gp = this.normalRendering ? 0 : this._gp();
        let cell = 1;
        if (gp > 0) {
            try {
                cell = (uiAppearanceManager.getMapPxCellCss && uiAppearanceManager.getMapPxCellCss()) || gp;
            } catch (e) { cell = gp; }
            if (!(cell > 0)) cell = gp;
        }
        // DevMode RES slider: scales art resolution. With Global Pixel Size, 1× = one
        // backing texel per gp CSS px; below 1× coarsens, above 1× adds detail for previews.
        // Without GP, it multiplies devicePixelRatio (legacy HiDPI path).
        // Keep the backdrop lattice at the configured pixel size, but render the
        // player's ship into a denser buffer below. Increasing this multiplier
        // would also sharpen and multiply the cost of the entire animated scene.
        const mult = Math.max(0.25, Math.min(3, Number(this.devResMult) || 1));
        let logicalW;
        let logicalH;
        let dpr;
        if (gp > 0) {
            logicalW = Math.max(1, Math.round((w / cell) * mult));
            logicalH = Math.max(1, Math.round((h / cell) * mult));
            dpr = 1;
        } else {
            logicalW = w;
            logicalH = h;
            // Snapped to a whole multiple: a fractional devicePixelRatio reselects different
            // source pixels on every redraw under software/sub-pixel compositing (seen in
            // embedded browsers such as VS Code's webview), which reads as the pixelated
            // backdrop flickering even though nothing in the scene actually changed.
            dpr = Math.max(1, Math.round((window.devicePixelRatio || 1) * mult));
        }
        // Soft-cap backing store: CSS still stretches full-bleed; oversize buffers
        // (RES 2.4 × large window) made every idle frame dominate main-thread time.
        const maxEdge = StartStationBackdrop.MAX_EDGE;
        const longEdge = Math.max(logicalW, logicalH);
        if (maxEdge > 0 && longEdge > maxEdge) {
            const s = maxEdge / longEdge;
            logicalW = Math.max(1, Math.round(logicalW * s));
            logicalH = Math.max(1, Math.round(logicalH * s));
        }
        if (logicalW === this.W && logicalH === this.H && this._gpCell === cell &&
            this._syncDpr === dpr && this._syncMult === mult) return;

        this.W = logicalW;
        this.H = logicalH;
        this._gpCell = cell;
        this._syncDpr = dpr;
        this._syncMult = mult;
        this._stars = null; // rebuild layered starfield for the new aspect
        if (gp > 0) {
            this.canvas.width = logicalW;
            this.canvas.height = logicalH;
            this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        } else {
            this.canvas.width = Math.round(w * dpr);
            this.canvas.height = Math.round(h * dpr);
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        this.draw(this._faction, this._tier, this._seed, this._lastFrameT);
    }

    /** Resize in progress: apply the new backing-store size once, after the drag ends. */
    _deferSync() {
        if (this._rsBound) return;
        this._rsBound = true;
        window.addEventListener('vf-resize-end', () => { this._rsBound = false; this._syncSize(); }, { once: true });
    }

    _startLoop() {
        if (this._raf || this._idleTimer) return;
        const schedule = (delay) => {
            this._clearIdleTimer();
            if (delay > 16) {
                this._idleTimer = setTimeout(() => {
                    this._idleTimer = 0;
                    this._raf = requestAnimationFrame(tick);
                }, delay);
            } else {
                this._raf = requestAnimationFrame(tick);
            }
        };
        const tick = (now) => {
            this._raf = 0;
            if (!this.canvas.isConnected) {
                this._clearIdleTimer();
                return;
            }
            if (document.hidden || window.vfResizing) {
                this._parkLoop(400);
                return;
            }
            // Settings → DEBUG → PERFORMANCE MODE, and OS-level reduced-motion: freeze the
            // idle float/breathe/spin redraw. In some embedded/software-rendered webviews
            // (e.g. VS Code's) clearing and repainting this canvas on every tick reads as
            // the whole backdrop flickering even though the scene itself barely moves —
            // this gives those setups a static (non-flickering) backdrop instead.
            if (document.documentElement.hasAttribute('data-vf-performance') ||
                (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
                this._parkLoop(1000);
                return;
            }
            // Pilot wizard / profile overlay sits on top — stop burning CPU on the menu backdrop.
            try {
                if (typeof profileSelectionManager !== 'undefined' && profileSelectionManager.isVisible) {
                    this._parkLoop(500);
                    return;
                }
            } catch (e0) { /* continue */ }
            // Pause while the start screen is off-DOM or covered / display:none.
            // getComputedStyle every rAF forced layout; throttle visibility checks.
            try {
                const host = this.el.closest('.start-screen, .start-screen-overlay') || this.el;
                if (host.classList.contains('hidden')) {
                    this._parkLoop(500);
                    return;
                }
                if (!this._visAt || now - this._visAt > 400) {
                    this._visAt = now;
                    const st = getComputedStyle(host);
                    this._visOk = st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.02;
                }
                if (!this._visOk) {
                    this._parkLoop(500);
                    return;
                }
            } catch (e) { /* draw anyway */ }
            const wait = this._frameInterval - (now - this._lastFrameT);
            if (wait > 0) {
                schedule(wait);
                return;
            }
            this._lastFrameT = now;
            this.draw(this._faction, this._tier, this._seed, now);
            // ~8 Hz draw cadence — do not keep a 60 Hz rAF chain alive between frames.
            schedule(this._frameInterval);
        };
        this._raf = requestAnimationFrame(tick);
        if (!this._visBound) {
            this._visBound = true;
            document.addEventListener('visibilitychange', this._onDocVis = () => {
                if (document.hidden) this._parkLoop(800);
                else {
                    this._clearIdleTimer();
                    this._startLoop();
                }
            });
        }
    }

    /** Sleep the scheduler while hidden/paused so idle menus do not burn 60 Hz rAF. */
    _parkLoop(ms) {
        this._stopLoop();
        this._clearIdleTimer();
        this._idleTimer = setTimeout(() => {
            this._idleTimer = 0;
            this._startLoop();
        }, Math.max(200, ms || 500));
    }

    _clearIdleTimer() {
        if (this._idleTimer) {
            clearTimeout(this._idleTimer);
            this._idleTimer = 0;
        }
    }

    _stopLoop() {
        if (this._raf) cancelAnimationFrame(this._raf);
        this._raf = 0;
        this._clearIdleTimer();
    }

    /** Sum of all station upgrade levels -> 0..5 build stage. */
    static tierOf(profile) {
        const ups = (profile && profile.homeStation && profile.homeStation.upgrades) || {};
        let sum = 0;
        Object.keys(ups).forEach((k) => { sum += Math.max(0, Number(ups[k]) || 0); });
        const tier = sum >= 30 ? 5 : sum >= 18 ? 4 : sum >= 9 ? 3 : sum >= 4 ? 2 : sum >= 1 ? 1 : 0;
        return { sum, tier };
    }

    /** The station shown when nothing is hovered. */
    setBase(profile) {
        this.baseProfile = profile || null;
        this.show(this.baseProfile);
    }

    hover(profile) {
        this.show(profile || this.baseProfile);
    }

    /** Planet the profile's ship currently sits at (if any), for the decorative planet below the station. */
    static currentPlanetId(profile) {
        if (!profile || typeof profileManager === 'undefined' || !profileManager.getShipLocation) return null;
        const galaxyId = profileManager.getCurrentGalaxyId ? profileManager.getCurrentGalaxyId(profile) : 'milky_way';
        const loc = profileManager.getShipLocation(galaxyId, profile);
        return (loc && loc.kind === 'planet' && loc.id) ? String(loc.id) : null;
    }

    /** Rasterises the profile's actual active ship (not a generic shape) once and caches it. */
    _loadShipImage(profile) {
        if (typeof shipRenderer === 'undefined' || !shipRenderer.renderShipPreview || typeof shipConfigManager === 'undefined' || !shipConfigManager.getMergedModel) {
            return;
        }
        // Ship sprites load asynchronously and the start screen mounts very early in boot —
        // if they aren't ready yet, renderShipPreview() silently draws nothing, caching a
        // blank image. Wait for 'vf-sprites-loaded' and retry once instead of giving up.
        if (typeof spriteLoader !== 'undefined' && spriteLoader.isLoaded && !spriteLoader.isLoaded()) {
            if (!this._shipRetryBound) {
                this._shipRetryBound = true;
                window.addEventListener('vf-sprites-loaded', () => {
                    this._shipRetryBound = false;
                    this._shipImgKey = null;
                    this._loadShipImage(profile);
                    this.draw(this._faction, this._tier, this._seed, this._lastFrameT);
                }, { once: true });
            }
            return;
        }
        const shipId = (profile && profile.activeShipId)
            || (typeof profileManager !== 'undefined' && profileManager.getStarterShipId && profileManager.getStarterShipId())
            || 'player_scrap';
        const previewFaction = (profile && profile.faction) || null;
        const cacheKey = shipId + '|' + (previewFaction || '');
        if (this._shipImgKey === cacheKey) return;
        try {
            const model = shipConfigManager.getMergedModel(shipId);
            if (!model) { this._shipImgKey = null; return; }
            // getMergedModel() remaps stock hulls to the globally ACTIVE profile's faction
            // (js/core/ship-config/create-ship.js). Scoreboard hover must skin the ship for
            // the previewed pilot instead — always overwrite with their faction (stock hulls
            // only; custom hulls keep their baked-in faction).
            const cfg = shipConfigManager.getConfig && shipConfigManager.getConfig(shipId);
            if (previewFaction && !(cfg && cfg.custom)) {
                model.faction = previewFaction;
            }
            // Rasterised in draw(), at the size it is shown (_rasterShip).
            this._shipModel = model;
            this._shipImg = null;
            this._shipImgKey = cacheKey;
        } catch (err) { this._shipImgKey = null; }
    }

    /**
     * The ship at exactly w×h buffer pixels, so it is never rescaled afterwards
     * (uneven block widths). Cached until the size or the ship changes.
     */
    _rasterShip(w, h) {
        const img = this._shipImg;
        if (img && img.width === w && img.height === h) return img;
        const out = document.createElement('canvas');
        out.width = w;
        out.height = h;
        // Same voxel detail as in combat, else the blocks come out twice as big.
        const loader = (typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader) || null;
        const prevDetail = loader ? loader.voxelDetail : null;
        if (loader) {
            // The menu ship is a small preview, so use the loader's finest voxel
            // detail. Combat's coarser setting is tuned for performance at scale.
            loader.voxelDetail = 1;
        }
        try {
            shipRenderer.renderShipPreview(out, this._shipModel, 1);
        } catch (err) {
            return null;
        } finally {
            if (loader) loader.voxelDetail = prevDetail;
        }
        this._shipImg = out;
        return out;
    }

    /**
     * Builds (once per planet/faction) the same rotation model the galaxy/planet
     * map spins its globes from (PlanetSVGManager.getPlanetSpinModel) at a high
     * detail grid (12). Falls back to a faction-themed planet, registered as its
     * own synthetic spec first (getPlanetSpinModel needs a registered planet,
     * not just an ad-hoc SVG), when the profile hasn't actually visited anywhere
     * yet. Actual per-frame rasterising happens lazily in _currentPlanetFrame(),
     * called from the draw loop.
     */
    _loadPlanetImage(planetId, faction) {
        if (typeof planetSVGManager === 'undefined' || !planetSVGManager.getPlanetSpinModel) return;
        const pal = this.palettes[faction] || this.palettes.pirate;
        let id = planetId;
        try {
            if (id) {
                planetSVGManager.getPlanetSVG(id); // ensures it's registered (sets planetSpecs[id])
            } else {
                id = 'backdrop-' + faction;
                if (!(planetSVGManager.planetSpecs && planetSVGManager.planetSpecs[id])) {
                    const style = planetSVGManager.resolveIconStyle ? planetSVGManager.resolveIconStyle(null, faction) : 'banded';
                    planetSVGManager.createPixelPlanetSVG(id, style, faction, pal.hull, {}, 1);
                }
            }
            // This globe fills a large part of the screen, so a 12-cell detail
            // model enlarged it into visible blocks. Build a denser source grid;
            // global pixel size can still lower detail when the user asks for it.
            const gp = typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getGlobalPixelPx
                ? uiAppearanceManager.getGlobalPixelPx() : 0;
            const detail = gp > 0
                ? Math.max(1, Math.min(24, Math.round(window.innerHeight / (8 * gp))))
                : 24;
            const model = planetSVGManager.getPlanetSpinModel(id, detail);
            if (!model || model === this._planetSpinModel) return;
            this._planetSpinId = id;
            this._planetSpinModel = model;
            this._planetFrameCache = {};
            this._planetFrameLoading = {};
            // Keep the last drawn frame until the new planet's first raster is ready —
            // clearing here made the globe vanish for a beat on every scoreboard hover.
        } catch (err) { /* keep whatever was already showing */ }
    }

    /**
     * The planet frame to draw this tick: looks up the model's current
     * wall-clock rotation index and lazily rasterises+caches that frame as an
     * <img> (cheap again next time this same index comes up, which happens
     * once per full rotation). Returns the last frame that finished loading
     * while a new one is still decoding, so the planet never blanks out
     * mid-turn — and null only before the very first frame has ever loaded.
     */
    _currentPlanetFrame() {
        const model = this._planetSpinModel;
        const id = this._planetSpinId;
        if (!model || !id || typeof planetSVGManager === 'undefined') return this._planetCurFrame;
        // A rotation can be ~500 frames of 300KB SVG each: rasterising a new one every ~120ms (and re-rasterising
        // the SVG on every drawImage) was the idle CPU cost of this screen. Step the spin so one rotation is at most
        // 128 frames, and keep every frame as a bitmap — after the first lap nothing is regenerated.
        const step = Math.max(1, Math.ceil(model.count / 48));
        const f = (Math.floor(planetSVGManager.getPlanetSpinIndex(id, model) / step) * step) % model.count;
        const cached = this._planetFrameCache[f];
        if (cached) {
            this._planetCurFrame = cached;
            return cached;
        }
        // Behind the LAUNCH map the globe holds still: rasterising one new frame blocks the page ~250 ms.
        if (this._planetCurFrame && typeof homeStationUI !== 'undefined' && homeStationUI.tab === 'play') return this._planetCurFrame;
        if (!this._planetFrameLoading[f]) {
            const cache = this._planetFrameCache, loading = this._planetFrameLoading;
            loading[f] = true;
            try {
                const svg = planetSVGManager.getPlanetSpinFrame(model, f);
                const conv = planetSVGManager.planetSvgToImg(svg);
                const img = new Image();
                const store = (src) => {
                    loading[f] = false;
                    if (this._planetFrameCache !== cache) return;   // faction / planet changed while decoding
                    cache[f] = { img: src, scale: conv.scale };
                    this.draw(this._faction, this._tier, this._seed, this._lastFrameT);
                };
                img.onload = () => {
                    if (typeof createImageBitmap === 'function') {
                        createImageBitmap(img).then(store, () => store(img));
                    } else store(img);
                };
                img.src = conv.url;
            } catch (err) { this._planetFrameLoading[f] = false; }
        }
        return this._planetCurFrame;
    }

    show(profile) {
        const empty = !profile;
        const faction = String((profile && profile.faction) || (empty ? 'voidborn' : 'pirate'));
        const { sum, tier } = StartStationBackdrop.tierOf(profile);
        const planetId = StartStationBackdrop.currentPlanetId(profile);
        const key = `${profile ? profile.id : '-'}|${faction}|${tier}|${planetId}|e${empty ? 1 : 0}`;
        if (key === this.shownKey) return;
        this.shownKey = key;
        this._empty = empty;
        this._faction = faction;
        this._tier = empty ? 0 : tier;
        this._planetId = planetId;
        this._seed = profile ? String(profile.id || profile.name) : 'none';
        if (empty) {
            this._shipImg = null;
            this._shipImgKey = null;
        } else {
            this._loadShipImage(profile);
        }
        this._loadPlanetImage(planetId, faction);
        // Quick fade-swap so the change reads as a different station
        this.canvas.classList.add('is-swapping');
        clearTimeout(this.fadeTimer);
        this.fadeTimer = setTimeout(() => {
            this.draw(this._faction, this._tier, this._seed, this._lastFrameT);
            this.canvas.classList.remove('is-swapping');
        }, 110);
    }

    /**
     * The faction's station picture, prepared like on the pilot screen (same file, framing and tint).
     * null while loading, false if there is no picture.
     */
    _stationSprite(faction) {
        if (typeof loadStationImage !== 'function') return false;
        this._stationArt = this._stationArt || Object.create(null);
        if (this._stationArt[faction] !== undefined) return this._stationArt[faction];
        this._stationArt[faction] = null;
        loadStationImage('assets/stations/sprites/' + factionStationKey(faction, 1) + '.png', (img) => {
            if (!img) {
                this._stationArt[faction] = false;
                return;
            }
            const art = document.createElement('canvas');
            art.width = art.height = FACTION_STATION_ART;
            fitFactionStationArt(art.getContext('2d'), img);
            tintFactionStation(art, faction);
            this._stationArt[faction] = art;
        });
        return this._stationArt[faction];
    }

    /** Blends a hex color toward black (amt > 0) or white (amt < 0) by |amt| (0..1). */
    darken(hex, amt) {
        const h = String(hex || '#808080').replace('#', '');
        const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
        const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
        const toward = amt >= 0 ? 0 : 255;
        const k = Math.min(1, Math.abs(amt));
        const mix = (v) => Math.round(v + (toward - v) * k);
        return '#' + [mix(r), mix(g), mix(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
    }

    rngFor(seed) {
        let h = 2166136261;
        for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
        return () => {
            h += 0x6D2B79F5;
            let t = Math.imul(h ^ (h >>> 15), 1 | h);
            t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /**
     * Sparse, clustered starfield — rebuilt on resize. Uneven pockets of sky
     * instead of a uniform sprinkle; near stars stay chunky (2–3px).
     */
    _rebuildStars() {
        const srnd = this.rngFor('stars:' + this.W + 'x' + this.H);
        const area = Math.max(1, this.W * this.H);
        // ~1/3 of the previous density; layers stay few and calm.
        const layers = [
            { n: Math.round(area / 1600), size: 1, speed: 0.55, twinkle: 0.12, bright: 0.18 },
            { n: Math.round(area / 2800), size: 2, speed: 1.1, twinkle: 0.2, bright: 0.32 },
            { n: Math.max(3, Math.round(area / 9000)), size: 3, speed: 1.8, twinkle: 0.28, bright: 0.55 }
        ];
        // A handful of soft cluster centres so density varies across the frame.
        const clusters = [];
        const clusterN = 4 + Math.floor(srnd() * 3);
        for (let i = 0; i < clusterN; i++) {
            clusters.push({
                x: srnd() * this.W,
                y: srnd() * this.H * 0.85,
                r: Math.min(this.W, this.H) * (0.12 + srnd() * 0.22),
                w: 0.55 + srnd() * 1.4
            });
        }
        const pickPos = () => {
            // Mostly near a cluster; sometimes alone in the void.
            if (srnd() < 0.72 && clusters.length) {
                const cl = clusters[Math.floor(srnd() * clusters.length)];
                const ang = srnd() * Math.PI * 2;
                const d = Math.pow(srnd(), 0.55) * cl.r;
                return {
                    x: (cl.x + Math.cos(ang) * d * cl.w + this.W) % this.W,
                    y: (cl.y + Math.sin(ang) * d * 0.7 + this.H) % this.H
                };
            }
            return { x: srnd() * this.W, y: srnd() * this.H };
        };
        const stars = [];
        layers.forEach((L, li) => {
            for (let i = 0; i < L.n; i++) {
                const p = pickPos();
                stars.push({
                    x: p.x,
                    y: p.y,
                    size: L.size,
                    speed: L.speed * (0.5 + srnd() * 0.9),
                    phase: srnd() * Math.PI * 2,
                    twinkle: L.twinkle * (0.4 + srnd() * 0.8),
                    bright: srnd() < L.bright,
                    accent: srnd() < 0.1,
                    layer: li,
                    // Most stars barely pulse; a few actually blink.
                    calm: srnd() < 0.7
                });
            }
        });
        this._stars = stars;
    }

    /** Deep-space wash + slow drifting stars + rare shooting streak. */
    _drawSpace(c, pal, tt, bob) {
        if (!this._stars) this._rebuildStars();
        c.fillStyle = '#02040a';
        c.fillRect(0, 0, this.W, this.H);

        // Quiet nebula — barely moves, low opacity.
        const nebAmt = this._empty ? 0.12 : 0.06;
        const nx = this.W * (0.28 + Math.sin(tt * 0.04) * 0.015);
        const ny = this.H * (0.36 + Math.cos(tt * 0.03) * 0.02) + bob * 0.2;
        const nr = Math.min(this.W, this.H) * (this._empty ? 0.55 : 0.4);
        const neb = c.createRadialGradient(nx, ny, 4, nx, ny, nr);
        neb.addColorStop(0, (pal.accent || '#7ec8ff') + Math.round(nebAmt * 255).toString(16).padStart(2, '0'));
        neb.addColorStop(0.55, (pal.accent || '#7ec8ff') + '0c');
        neb.addColorStop(1, '#02040a00');
        c.fillStyle = neb;
        c.fillRect(0, 0, this.W, this.H);

        const dim = '#4a5570';
        const mid = '#9aabcd';
        const hot = '#e8eef8';
        for (let i = 0; i < this._stars.length; i++) {
            const s = this._stars[i];
            const drift = (tt * s.speed) % (this.W + 8);
            const x = Math.floor((s.x - drift + this.W + 8) % (this.W + 8) - 4);
            const y = Math.floor((s.y + Math.sin(tt * 0.12 + s.phase) * (0.25 + s.layer * 0.35)
                + bob * (0.08 + s.layer * 0.05) + this.H) % this.H);
            const pulse = s.calm
                ? (0.78 + 0.22 * Math.sin(tt * (0.25 + s.twinkle * 0.3) + s.phase))
                : (0.5 + 0.5 * Math.max(0, Math.sin(tt * (0.45 + s.twinkle) + s.phase)));
            if (pulse < 0.28) continue;
            let col = s.accent ? pal.accent : (s.bright ? mid : dim);
            if (s.size >= 3 && pulse > 0.9) col = hot;
            c.globalAlpha = Math.min(1, 0.4 + pulse * 0.55);
            c.fillStyle = col;
            c.fillRect(x, y, s.size, s.size);
            // Soft cross only on the rare bright near stars
            if (!s.calm && s.size >= 3 && pulse > 0.9) {
                c.fillRect(x - 1, y + 1, s.size + 2, 1);
                c.fillRect(x + 1, y - 1, 1, s.size + 2);
            }
        }
        c.globalAlpha = 1;

        // Rare shooting star on the empty title — at most one, infrequently.
        if (this._empty && !this._streaks.length
            && Math.sin(tt * 0.17) > 0.995 && Math.cos(tt * 0.41) > 0.6) {
            this._streaks.push({
                x: Math.random() * this.W * 0.65,
                y: Math.random() * this.H * 0.4,
                vx: 70 + Math.random() * 40,
                vy: 22 + Math.random() * 22,
                life: 0,
                max: 0.7 + Math.random() * 0.35
            });
        }
        this._streaks = (this._streaks || []).filter((st) => {
            st.life += this._frameInterval / 1000;
            if (st.life >= st.max) return false;
            const u = st.life / st.max;
            const x = st.x + st.vx * u;
            const y = st.y + st.vy * u;
            const len = 8 + (1 - u) * 10;
            c.globalAlpha = (1 - u) * 0.7;
            c.fillStyle = '#d8e4f4';
            for (let k = 0; k < len; k++) {
                c.fillRect(Math.floor(x - k * 0.9), Math.floor(y - k * 0.35), k < 2 ? 2 : 1, 1);
            }
            c.globalAlpha = 1;
            return true;
        });
    }

    draw(faction, tier, seed, t) {
        const pal = this.palettes[faction] || this.palettes.pirate;
        const c = this.ctx;
        const rnd = this.rngFor(seed);
        const tt = (t || 0) / 1000;
        c.clearRect(0, 0, this.W, this.H);
        // Pushed up and further toward the left of the full-bleed backdrop, so it
        // reads as a background element sitting left of the menu rather than the
        // screen's focal point.
        const sAdj = this.adjust.station;
        const cx = Math.round(this.W * 0.24) + sAdj.dx;
        const cy = Math.round(this.H * 0.32) + sAdj.dy;
        // Slow vertical float, like the station drifting in zero-g.
        // Keep the backdrop steady during editing, including when a drag starts.
        const devEditing = this.devMode;
        const gpOn = !this.normalRendering && this._gp() > 0;
        const bob = devEditing ? 0 : (gpOn ? Math.round(Math.sin(tt * 0.7) * 3) : Math.sin(tt * 0.7) * 3);

        this._drawSpace(c, pal, tt, bob);
        // A real planet: a sphere whose cap rises from the bottom edge, rendered with
        // PlanetSVGManager's chunky ordered-dither pixel-art and spun the same way the
        // galaxy/planet map animates its globes (_currentPlanetFrame(), detail 12)
        // instead of a smooth canvas gradient or a static image. Styled after the
        // actual planet the profile's ship is currently at (falls back to a
        // faction-themed placeholder otherwise).
        // Bigger, more dominant planet. Size from the shorter axis so a wide
        // screen doesn't push a W-sized disc mostly off the left edge (only a
        // thin crescent + bottom strip stayed visible). Cap fraction is high
        // enough that the globe reads as a planet, not a flat horizon line.
        const pAdj = this.adjust.planet;
        let pr = Math.min(this.W, this.H) * 0.82 * pAdj.scale;
        if (gpOn) pr = Math.max(1, Math.round(pr));
        const capFrac = 0.58;
        // Keep the disc mostly on-screen: centre sits near the station column,
        // but never so far left that (planetCx - pr) eats most of the sphere.
        const planetCx = Math.round(Math.max(pr * 0.7, Math.min(this.W * 0.36, cx))) + Math.round(pAdj.dx);
        const pcy = Math.round(this.H + pr * (1 - capFrac) + bob * 0.4 + pAdj.dy);
        const planetFrame = this._currentPlanetFrame();
        const planetBounds = this.devMode && planetFrame ? this._planetBounds(planetCx, pcy, pr) : null;
        this._hit.planet = planetBounds && { ...planetBounds, x: planetCx, y: pcy - pr * (1 - capFrac) };
        if (planetFrame) {
            // planetSvgToImg() pads the viewBox by a margin (so rings/moons outside
            // the disc aren't clipped) — the raster is `scale`× bigger than the disc
            // itself, so it's sized up to match before drawing at radius pr.
            const dr = pr * planetFrame.scale;
            c.save();
            c.beginPath();
            c.arc(planetCx, pcy, pr, 0, Math.PI * 2);
            c.clip();
            // Draw the globe at the canvas' full backing resolution. Re-latticing
            // it to the station's large pixel blocks discarded most of the planet
            // shading before it was enlarged across the bottom of the screen.
            this._drawLatticeImage(c, planetFrame.img, planetCx - dr, pcy - dr, dr * 2, dr * 2, 1);
            c.restore();
        }
        // Empty title (no pilot): planet + living starfield only — the old default
        // pirate scrap-pile read as a broken "city" blob next to NEW PILOT.
        if (this._empty) {
            this._hit.station = null;
            this._hit.ship = null;
            if (this.devMode) this._drawDevOverlay(c);
            this._syncDevPanel();
            return;
        }

        // Everything below is drawn in fixed "station units"; scale it with however
        // big the column actually is so a wide/tall column gets a bigger, more
        // detailed station instead of the same small silhouette floating in more
        // empty space. Global Pixel Size: keep zoom on whole lattice cells so
        // hull blocks never land between art pixels.
        let fit = Math.max(0.9, Math.min(7.5, Math.min(this.W, this.H) / 90)) * sAdj.scale;
        if (gpOn) fit = Math.max(1, Math.round(fit));
        // soft faction-colored halo behind the station, breathing gently
        const haloR = (92 + Math.sin(tt * 0.9) * 6) * fit;
        this._hit.station = null;
        const g = c.createRadialGradient(cx, cy + bob, 4, cx, cy + bob, haloR);
        g.addColorStop(0, pal.accent + '38');
        g.addColorStop(1, pal.accent + '00');
        c.fillStyle = g;
        c.fillRect(0, 0, this.W, this.H);
        // the station itself floats a little and scales with the available space
        let zoom = (1.05 - tier * 0.09) * fit;
        if (gpOn) zoom = Math.max(1, Math.round(zoom));
        const art = this._stationSprite(faction);
        if (art) {
            const size = 48 * zoom;
            c.save();
            c.imageSmoothingEnabled = false;
            const dx = Math.round(cx - size / 2), dy = Math.round(cy + bob - size / 2);
            c.drawImage(art, dx, dy, size, size);
            if (this.devMode) this._hit.station = this._spriteBounds(art, dx, dy, size, size);
            c.restore();
        } else if (art === false) {
        // No station picture for this faction: built-in drawing.
        c.save();
        c.translate(cx, cy + bob);
        c.scale(zoom, zoom);
        c.translate(-cx, -cy);

        const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
        const r = (x, y, w, h, col) => {
            const px = Math.round(x), py = Math.round(y);
            c.fillStyle = col;
            c.fillRect(px, py, w, h);
            if (devEditing) {
                bounds.left = Math.min(bounds.left, px);
                bounds.top = Math.min(bounds.top, py);
                bounds.right = Math.max(bounds.right, px + w);
                bounds.bottom = Math.max(bounds.bottom, py + h);
            }
        };
        // block with dark outline, lit top edge, panel seams and a grid of lit windows.
        // The station used to read as "low-res" next to the finely-shaded ship sprite not
        // because of canvas resolution (verified fine at 1:1 CSS-pixel/devicePixelRatio) but
        // because each hull block was one big flat-colored rectangle with only a couple of
        // window dots. Splitting it into shaded halves, thin seam lines and a denser window
        // grid gives it the same per-pixel detail density as the ship art, at the same style.
        const block = (x, y, w, h, col) => {
            const base = col || pal.hull;
            r(x - 1, y - 1, w + 2, h + 2, '#05060a');
            r(x, y, w, h, base);
            // lower half shaded darker so the block reads as a lit 3D panel, not a flat chip
            if (h > 4) r(x, y + Math.ceil(h / 2), w, Math.floor(h / 2), this.darken(base, 0.22));
            r(x, y, w, 1, pal.accent + '99');
            r(x, y + h - 1, w, 1, pal.edge);
            // seams (vertical and, on taller panels, horizontal too) carve big panels
            // into a visible grid of smaller sub-plates instead of one flat chip
            if (w > 6) {
                const seam = this.darken(base, 0.4) + '99';
                for (let sx = x + 4; sx < x + w - 1; sx += 4) r(sx, y + 1, 1, h - 2, seam);
            }
            if (h > 8) {
                const seamH = this.darken(base, 0.4) + '77';
                for (let sy = y + 4; sy < y + h - 1; sy += 4) r(x + 1, sy, w - 2, 1, seamH);
            }
            // dense window grid for fine surface detail — every 2 units, not 3
            for (let wy = y + 1; wy <= y + h - 2; wy += 2) {
                for (let wx = x + 1; wx <= x + w - 2; wx += 2) {
                    if (rnd() < 0.55) r(wx, wy, 1, 1, pal.accent);
                    else if (rnd() < 0.2) r(wx, wy, 1, 1, '#fff');
                }
            }
        };
        const line = (x0, y0, x1, y1, col, th) => {
            const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
            for (let i = 0; i <= n; i++) r(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, th, th, col);
        };
        // Rings slowly rotate (segmented rings: a faction-colored ring station turning on its axis).
        const ring = (rad, th, col, gapEvery, spin) => {
            const off = spin ? tt * 14 : 0;
            for (let a = 0; a < 360; a += 1.5) {
                if (gapEvery && Math.floor((a + off) / 15) % gapEvery === 0) continue;
                const rad2 = (a + off) * Math.PI / 180;
                r(cx + Math.cos(rad2) * rad, cy + Math.sin(rad2) * rad * 0.82, th, th, col);
            }
        };
        // Each light has its own blink phase (derived from the seeded rnd stream) so the
        // station reads as alive instead of a static silhouette.
        const blinkAlpha = (phase, speed) => {
            const v = 0.45 + 0.55 * Math.max(0, Math.sin(tt * speed + phase));
            return Math.round(v * 255).toString(16).padStart(2, '0');
        };
        const lights = (n, spread) => {
            for (let i = 0; i < n; i++) {
                const phase = rnd() * Math.PI * 2;
                const speed = 1.4 + rnd() * 1.8;
                const col = rnd() < 0.5 ? pal.accent : '#fff';
                r(cx + (rnd() - 0.5) * spread, cy + (rnd() - 0.5) * spread * 0.7, 2, 2, col + blinkAlpha(phase, speed));
            }
        };
        if (faction === 'terran') {
            // vertical spine + horizontal truss with habitat blocks
            const span = 34 + tier * 12;
            block(cx - 8, cy - 22, 16, 44, pal.hull);
            block(cx - span, cy - 3, span * 2, 6, pal.edge);
            for (let i = 0; i <= tier + 1; i++) {
                const ox = 14 + i * 14;
                if (ox > span) break;
                block(cx - ox - 10, cy - 12 - (i & 1) * 6, 10, 12 + (i & 1) * 6, pal.hull);
                block(cx + ox, cy - 12 - (i & 1) * 6, 10, 12 + (i & 1) * 6, pal.hull);
            }
            if (tier >= 2) {
                [-1, 1].forEach((s) => {
                    for (let k = 0; k < 2 + (tier >> 1); k++) {
                        block(cx + s * (span - 8) - 6, cy + 8 + k * 9, 12, 7, '#1d4e86');
                        r(cx + s * (span - 8) - 6, cy + 8 + k * 9 + 3, 12, 1, pal.accent + '66');
                    }
                });
            }
            if (tier >= 3) {
                line(cx, cy - 22, cx, cy - 36 - tier * 2, pal.accent, 1);
                r(cx - 1, cy - 38 - tier * 2, 3, 3, '#ff4a4a');
            }
        } else if (faction === 'kronax') {
            // armored core with radiating spikes
            const spikes = 4 + tier * 2;
            const len = 22 + tier * 9;
            for (let i = 0; i < spikes; i++) {
                const a = (i / spikes) * Math.PI * 2 + 0.3;
                const x1 = cx + Math.cos(a) * len, y1 = cy + Math.sin(a) * len * 0.82;
                line(cx, cy, x1, y1, '#05060a', 5);
                line(cx, cy, x1, y1, pal.hull, 3);
                line(cx + Math.cos(a) * len * 0.5, cy + Math.sin(a) * len * 0.41, x1, y1, pal.accent, 1);
            }
            block(cx - 10, cy - 8, 20, 16, pal.hull);
            r(cx - 4, cy - 3, 8, 6, pal.accent);
            r(cx - 2, cy - 1, 4, 2, '#fff');
            if (tier >= 3) ring(len * 0.55, 2, pal.edge, 3, true);
        } else if (faction === 'machine') {
            // circuit grid of nodes joined by traces
            const nodes = [[0, 0]];
            const rings = 1 + (tier >> 1) + (tier > 0 ? 1 : 0);
            for (let rr = 1; rr <= rings; rr++) {
                const d = rr * 24;
                [[d, 0], [-d, 0], [0, d * 0.8], [0, -d * 0.8], [d, d * 0.8], [-d, -d * 0.8]].forEach((n) => {
                    if (rnd() < 0.5 + tier * 0.1) nodes.push(n);
                });
            }
            nodes.forEach((n) => {
                if (n[0] || n[1]) {
                    line(cx, cy, cx + n[0], cy + n[1], '#05060a', 3);
                    line(cx, cy, cx + n[0], cy + n[1], pal.edge, 1);
                }
            });
            nodes.forEach((n, i) => {
                const s = i === 0 ? 20 : 12;
                block(cx + n[0] - s / 2, cy + n[1] - s / 2, s, s, i === 0 ? pal.hull : pal.edge);
                r(cx + n[0] - 1, cy + n[1] - 1, 3, 3, pal.accent);
            });
        } else if (faction === 'voidborn') {
            // concentric rings around a glowing core — each ring built from individual
            // hull segments (not one flat stroke) so it reads with the same panel/rivet
            // density as the rest of the station instead of a bare circle outline.
            const radii = [14, 26, 38, 50].slice(0, 1 + Math.min(3, (tier + 1) >> 1));
            const segRing = (rad, spin) => {
                const off = spin ? tt * 14 : 0;
                const segN = Math.max(10, Math.round(rad * 0.9));
                for (let i = 0; i < segN; i++) {
                    const a = (i / segN) * 360 + off;
                    if (Math.floor(a / 15) % 7 === 0) continue; // gaps
                    const rad2 = a * Math.PI / 180;
                    const sx = cx + Math.cos(rad2) * rad, sy = cy + Math.sin(rad2) * rad * 0.82;
                    const shaded = (i % 2 === 0) ? pal.hull : this.darken(pal.hull, 0.22);
                    r(sx - 1, sy - 1, 3, 3, '#05060a');
                    r(sx, sy, 1, 1, shaded);
                    // every third segment carries a small rivet/light for fine surface detail
                    if (i % 3 === 0) r(sx, sy, 1, 1, pal.accent + (rnd() < 0.5 ? 'cc' : '55'));
                }
            };
            radii.forEach((rad, i) => {
                ring(rad, 4, '#05060a', 0, false);
                ring(rad, 2, i % 2 ? pal.accent : pal.hull, 6 + i, true);
                segRing(rad, i % 2 === 0);
            });
            // radial spokes tying the rings back to the core, like structural struts
            const spokeN = 4 + tier;
            for (let i = 0; i < spokeN; i++) {
                const a = (i / spokeN) * Math.PI * 2 + 0.4;
                const outer = radii[radii.length - 1];
                line(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8 * 0.82, cx + Math.cos(a) * outer, cy + Math.sin(a) * outer * 0.82, this.darken(pal.hull, 0.3) + '77', 1);
            }
            r(cx - 6, cy - 6, 12, 12, '#05060a');
            r(cx - 4, cy - 4, 8, 8, pal.accent);
            r(cx - 2, cy - 2, 4, 4, '#fff');
            // fine core surface texture (was a flat two-tone square)
            for (let wy = -3; wy <= 2; wy++) {
                for (let wx = -3; wx <= 2; wx++) {
                    if ((wx + wy) % 2 === 0) r(cx + wx, cy + wy, 1, 1, pal.accent + '33');
                }
            }
            for (let k = 0; k < 3 + tier * 2; k++) {
                const a = rnd() * Math.PI * 2, d = 20 + rnd() * (30 + tier * 6);
                r(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.82, 3, 3, pal.hull);
            }
        } else {
            // pirate: scrap pile of mismatched hull plates
            const n = 7 + tier * 5;
            block(cx - 12, cy - 8, 24, 16, pal.hull);
            for (let i = 0; i < n; i++) {
                const w = 8 + Math.floor(rnd() * 14), h = 5 + Math.floor(rnd() * 9);
                const x = cx + (rnd() - 0.5) * (50 + tier * 22) - w / 2;
                const y = cy + (rnd() - 0.5) * (30 + tier * 11) - h / 2;
                block(x, y, w, h, rnd() < 0.5 ? pal.hull : pal.edge);
            }
            // Drawn in the same scaled "station unit" space as everything else above,
            // so these fine mast lines got multiplied by the full station zoom (up to
            // 7.5x) just like the ship sprite used to (see the ship's own comment below) —
            // at a big/wide window that turned two subtle ~20px antenna strokes into a
            // single huge black X dominating the whole backdrop. mastScale keeps them
            // capped to how they already looked at a normal, moderate zoom instead of
            // ballooning further once the station itself gets drawn bigger.
            const mastScale = Math.min(1, 2.5 / zoom);
            for (let i = 0; i < 2 + (tier >> 1); i++) {
                const ax = cx + (rnd() - 0.5) * 40 * mastScale;
                line(ax, cy - 14 * mastScale, ax + (rnd() - 0.5) * 20 * mastScale, cy - (34 + tier * 2) * mastScale, '#05060a', 2 * mastScale);
            }
            r(cx - 2, cy - 2, 4, 4, '#ff4a4a');
        }

        if (devEditing) {
            this._hit.station = {
                x: cx, y: cy + bob,
                left: cx + (bounds.left - cx) * zoom, right: cx + (bounds.right - cx) * zoom,
                top: cy + bob + (bounds.top - cy) * zoom, bottom: cy + bob + (bounds.bottom - cy) * zoom
            };
        }
        lights(Math.round((6 + tier * 4) * Math.min(3, fit)), 70 + tier * 14);
        c.restore();
        }
        // The player's real ship, drawn OUTSIDE the station's zoom transform (not inside
        // the c.scale(zoom) block above) so it keeps a sane, fixed on-screen size instead
        // of ballooning with however big the station itself has been scaled up to — a
        // small "station unit" size multiplied by a big zoom was rendering the hangar
        // preview sprite at near full-screen size, exposing it as a blown-up, wrong-looking
        // blob instead of a small ship. It also floats independently, on its own gentle
        // bob, rather than being pinned rigidly to the station's own float phase.
        this._hit.ship = null;
        if (this._shipModel && this._shipImgKey) {
            // The 2.2 cap this used right after decoupling from the station's zoom made it
            // readable at small/default sizes but left it a tiny dot once the station itself
            // got much bigger (fit up to 7.5) — the cap didn't grow with it. Use a higher cap
            // so the ship keeps scaling (just a bit less aggressively than the station) instead
            // of flattening out early, with a hard ceiling so it still can't balloon into a
            // distorted blob like it did when it shared the station's full zoom outright.
            const shAdj = this.adjust.ship;
            // baseFit (screen-responsive only) places the ship's ANCHOR relative to the
            // station; shAdj.scale (the resize handles) must only affect its SIZE, not
            // feed back into that placement math too — it used to multiply both, so
            // resizing also dragged the anchor itself further from the station with it,
            // which is what showed up as "falscher Pivot": the handles assumed a fixed
            // center while the actual drawn center kept sliding as you resized.
            const baseFit = Math.min(5, fit);
            const shipBob = devEditing ? 0 : (gpOn ? Math.round(Math.sin(tt * 1.3 + 0.6) * 4) : Math.sin(tt * 1.3 + 0.6) * 4);
            let sh = Math.min(520, 38 * baseFit * shAdj.scale);
            if (gpOn) sh = Math.max(zoom, Math.round(sh / zoom) * zoom);
            const sw = sh * (44 / 60);
            const sy = Math.round(cy + bob + (34 * baseFit) + shipBob + shAdj.dy);
            const sx = Math.round(Math.max(sw / 2 + 4, cx - (28 + tier * 2) * baseFit) + shAdj.dx);
            // Render at the backdrop's native backing resolution. Dividing by the
            // station zoom here made the ship preview discard most of its source
            // pixels whenever Global Pixel Size was enabled.
            const artW = Math.max(1, Math.round(sw));
            const artH = Math.max(1, Math.round(sh));
            const ship = this._rasterShip(artW, artH);
            if (ship) {
                // Keep pixel-art edges crisp while using the more detailed source.
                const dx = Math.round(sx - sw / 2);
                const dy = Math.round(sy - sh / 2);
                c.imageSmoothingEnabled = false;
                c.drawImage(ship, dx, dy);
                if (devEditing) this._hit.ship = this._spriteBounds(ship, dx, dy, artW, artH);
            }
        }
        if (this.devMode) this._drawDevOverlay(c);
        this._syncDevPanel();
    }

    /** Dashed bounding box + corner/edge handles around the selected element, and a
     * light hover-style dot on the others, so edges/size are visible while dev-editing. */
    _drawDevOverlay(c) {
        const colors = { station: '#7ec8ff', ship: '#ffd25a', planet: '#ff9c6a' };
        Object.keys(this._hit).forEach((key) => {
            const h = this._hit[key];
            if (!h) return;
            const selected = key === this.selectedKey;
            const col = colors[key] || '#fff';
            c.save();
            if (selected) {
                const { left, top, right, bottom } = h;
                c.strokeStyle = col;
                c.lineWidth = 1.5;
                c.setLineDash([6, 4]);
                c.strokeRect(left, top, right - left, bottom - top);
                c.setLineDash([]);
                // corner + edge-midpoint handles — drag one to resize proportionally
                // (uniform scale from the element's center), drag the body to move.
                const pts = this._handlePoints(h);
                c.fillStyle = col;
                pts.forEach(([px, py]) => { c.fillRect(px - 3, py - 3, 6, 6); c.strokeRect(px - 3, py - 3, 6, 6); });
                // label with the element name + current scale, above the box
                c.font = '11px monospace';
                c.textBaseline = 'bottom';
                const label = `${key.toUpperCase()}  ${this.adjust[key].scale.toFixed(2)}x`;
                const tw = c.measureText(label).width;
                c.fillStyle = 'rgba(3,5,11,.82)';
                const labelY = Math.max(18, top);
                c.fillRect(left, labelY - 18, tw + 8, 16);
                c.fillStyle = col;
                c.fillText(label, left + 4, labelY - 2);
            } else {
                c.fillStyle = col + 'aa';
                c.beginPath();
                c.arc((h.left + h.right) / 2, (h.top + h.bottom) / 2, 3, 0, Math.PI * 2);
                c.fill();
            }
            c.restore();
        });
    }
}
// Dev-mode layout baseline — picked via the dev panel's drag/scale handles, then
// "COPY VALUES" pasted back in here as the new default once a good composition was
// found. RESET in dev mode returns to these, not to a bare identity transform.
StartStationBackdrop.DEFAULT_ADJUST = {
    station: { dx: 0, dy: 0, scale: 1 },
    // Keep the docked ship a small accent next to the station — 2.7× made it
    // fill most of the voidborn core / station hit box on a normal window.
    ship: { dx: -1.7306609313578178, dy: 25.100620544578646, scale: 1.25 },
    planet: { dx: 0, dy: 0, scale: 1 }
};
/** DevMode RES baseline (COPY VALUES → paste here). pixelSize stays on uiAppearance (2). */
StartStationBackdrop.DEFAULT_RES = 3;
/** Soft cap on canvas long-edge texels (CSS still fills). Keeps RES>1 from melting the main thread. */
StartStationBackdrop.MAX_EDGE = 1600;

extendClass(StartScreenManager, {
    /** Mounts the station as a full-bleed backdrop behind the main menu content. */
    mountStationBackdrop(content, base) {
        if (!this._stationBackdrop) this._stationBackdrop = new StartStationBackdrop();
        const bd = this._stationBackdrop;
        // Insert once the content is attached to the start-screen host.
        queueMicrotask(() => {
            if (!content.parentNode) return;
            content.parentNode.insertBefore(bd.el, content);
        });
        // Let show()'s own key comparison decide whether anything actually
        // changed — forcing shownKey to null here replayed the opacity-0
        // "is-swapping" fade on every re-mount (every menu rebuild), even
        // when the same pilot/station was shown again, which read as the
        // backdrop flickering to black.
        bd.setBase(base);
        return bd;
    }
});
