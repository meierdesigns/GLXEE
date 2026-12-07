"use strict";

// Animated faction home-planet, mounted behind the faction-pick card of the
// "new profile" wizard. Spins via PlanetSVGManager.getHeroPlanetSpinModel
// (hero-planet.js), same lazy-frame-rasterize-cache pattern as
// StartStationBackdrop (js/ui/start-screen/station-backdrop.js), plus a soft
// per-faction atmosphere glow drawn underneath it. Only animates while
// mounted (mount()/unmount() start/stop its own rAF loop).
class HeroPlanetBackdrop {
    constructor() {
        this.el = document.createElement('canvas');
        this.el.className = 'hero-planet-canvas';
        this.ctx = this.el.getContext('2d');
        this.W = 0;
        this.H = 0;
        this._container = null;
        this._faction = null;
        this._spinModel = null;
        this._spinId = null;
        this._frameCache = {};
        this._frameLoading = {};
        this._curFrame = null;
        this._raf = 0;
        this._lastT = 0;
        this._accum = 0;
        // Card peek stays cheap; stage homeworld (orbits + defense demo) needs smoother motion.
        this._frameInterval = 1000 / 8;
        this._reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
        // 'card' = wizard preview (planet peeks left of crest). 'stage' = full pane, centered.
        this._layout = 'card';
        this._orbitFleet = null;
        this._focusShipId = null; // SETUP kit hull — that ship leads the defense demo
        this._camX = null;
        this._camY = null;
        this._camZ = null;
        this._fgBake = null;
        this._orbitSpriteCache = null;
        this._weaponDemo = null;
        this._demoLastT = 0;
        this._staticLayer = null;
        this._staticKey = '';
        this._stageCache = null;
        this._planetLayer = null;
        this._planetLayerKey = '';
        this._planetCap = null;
        this._spinHold = 0;
        if (typeof ResizeObserver !== 'undefined') {
            this._ro = new ResizeObserver(() => this._syncSize());
        }
    }

    /** SETUP step: focus defense on the chosen start-profile hull (interceptor, heavy, …). */
    setFocusShip(shipId) {
        const next = shipId ? String(shipId) : null;
        if (next !== this._focusShipId) this._userZoom = 1;
        const had = !!this._focusShipId;
        this._focusShipId = next;
        // Switching hulls keeps the scene (fleet, sprites, fight): only the camera moves to the chosen ship.
        if (!had || !next) {
            this._orbitFleet = null;
            this._orbitSpriteCache = null;
            this._weaponDemo = null;
        }
        // Keep the camera when switching between hulls so it glides over to the new ship (reset only on first focus).
        if (!next) this._camX = this._camY = this._camZ = this._panX = this._panY = null;
        if (this.el && this.el.isConnected && this.draw) this.draw(false);
    }

    setLayout(mode) {
        const next = (mode === 'stage') ? 'stage' : 'card';
        if (next === this._layout) return;
        this._layout = next;
        // Stage defense scene: 20fps so orbits / dives don't stutter. Card peek stays 8fps.
        this._frameInterval = next === 'stage' ? (1000 / 40) : (1000 / 8);
        this._staticLayer = null;
        this._staticKey = '';
        this._planetLayer = null;
        this._planetLayerKey = '';
        this._planetCap = null;
        // Stage needs a cheaper spin model than the card peek.
        if (this._faction) {
            const keep = this._faction;
            this._faction = null;
            this.setFaction(keep);
        }
        if (this.el.isConnected) this.draw();
    }

    mount(container) {
        if (!container) return;
        this._container = container;
        if (this.el.parentNode !== container) {
            // Only promote static hosts — never clobber fixed/absolute
            // (launch-cutscene uses position:fixed; inline relative collapsed it to 0×0).
            const pos = (typeof getComputedStyle === 'function')
                ? getComputedStyle(container).position
                : (container.style.position || 'static');
            if (!pos || pos === 'static') container.style.position = 'relative';
            container.insertBefore(this.el, container.firstChild);
        }
        if (this._ro) this._ro.observe(container);
        this._bindZoomWheel(container);
        this._bindShipPick(container);
        this._bindAssetReady();
        // draw() (called by _startLoop()/below) always re-measures the
        // element's own box first — see draw() — so a stale mid-transition
        // size here self-corrects on the very next paint instead of only
        // resyncing when ResizeObserver happens to fire.
        if (!this._reduceMotion) this._startLoop();
        else this.draw();
    }

    /**
     * After a page refresh, ship/sprite assets arrive late. Orbit hulls baked
     * too early can miss the enemy nose-down flip and stick in _orbitSpriteCache
     * upside-down until a faction swap. Drop the cache when assets finish.
     */
    _bindAssetReady() {
        if (this._assetReadyBound || typeof window === 'undefined') return;
        this._assetReadyBound = true;
        const bump = () => {
            this._orbitSpriteCache = null;
            this._fgBake = null;
            if (this.el && this.el.isConnected && this.draw) this.draw(false);
        };
        window.addEventListener('vf-ships-loaded', bump);
        window.addEventListener('vf-sprites-loaded', bump);
        this._assetReadyBump = bump;
    }

    /** Screen point -> the SETUP hull under it (camera transform undone), or null. */
    _shipAt(clientX, clientY) {
        const fl = this._orbitFleet;
        if (!fl || !fl.uniform || this._camX == null || !this.W) return null;
        const r = this.el.getBoundingClientRect();
        if (!r.width || clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
        const z = this._camZ || 1;
        const x = (clientX - r.left) * (this.W / r.width);
        const y = (clientY - r.top) * (this.H / r.height);
        const wx = (x - this.W * 0.5) / z + this._camX;
        const wy = (y - this.H * 0.5) / z + this._camY;
        let best = null, bd = Infinity;
        fl.ships.forEach((sh) => {
            const hw = Math.max(14, (sh._sw || 20) * 0.6), hh = Math.max(14, (sh._sh || 20) * 0.6);
            const dx = Math.abs(wx - sh._sx), dy = Math.abs(wy - sh._sy);
            if (dx <= hw && dy <= hh && dx + dy < bd) { bd = dx + dy; best = sh; }
        });
        return best;
    }

    /** SETUP: clicking a ship picks that hull (onShipPick); pointer turns into a hand over ships. */
    _bindShipPick(container) {
        if (this._pickHost === container) return;
        if (this._pickHost) {
            this._pickHost.removeEventListener('click', this._onPickClick, true);
            this._pickHost.removeEventListener('pointermove', this._onPickMove);
            this._pickHost.removeEventListener('pointerdown', this._onPanDown);
            this._pickHost.removeEventListener('dblclick', this._onPanReset);
        }
        this._pickHost = container;
        // Drag the stage to pan the camera (left or middle button); double-click centres it again.
        const onStage = (e) => {
            if (!this._focusShipId || (e.target.closest && e.target.closest('button, a, input, select, textarea, [draggable="true"]'))) return false;
            for (let n = e.target; n && n !== container; n = n.parentElement) {
                if (n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return false;
            }
            const r = this.el.getBoundingClientRect();
            return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        };
        this._onPanDown = (e) => {
            this._panned = false;
            if ((e.button !== 0 && e.button !== 1) || !onStage(e)) return;
            e.preventDefault();
            let x = e.clientX;
            let y = e.clientY;
            const move = (ev) => {
                if (!this._panned && Math.hypot(ev.clientX - x, ev.clientY - y) < 4) return;
                this._panned = true;
                container.style.cursor = 'grabbing';
                const r = this.el.getBoundingClientRect();
                const k = (this.W / (r.width || this.W)) / (this._camZ || 1);
                const px = Math.max(-this.W, Math.min(this.W, (this._panX || 0) - (ev.clientX - x) * k));
                const py = Math.max(-this.H, Math.min(this.H, (this._panY || 0) - (ev.clientY - y) * k));
                // Move the camera with the pointer, without the follow easing.
                if (this._camX != null) {
                    this._camX += px - (this._panX || 0);
                    this._camY += py - (this._panY || 0);
                }
                this._panX = px;
                this._panY = py;
                x = ev.clientX;
                y = ev.clientY;
                if (this._reduceMotion) this.draw();
            };
            const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
                window.removeEventListener('pointercancel', up);
                container.style.cursor = '';
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
            window.addEventListener('pointercancel', up);
        };
        this._onPanReset = (e) => {
            if (!onStage(e)) return;
            this._panX = this._panY = 0;
            if (this._reduceMotion) this.draw();
        };
        container.addEventListener('pointerdown', this._onPanDown);
        container.addEventListener('dblclick', this._onPanReset);
        this._onPickClick = (e) => {
            // The click that ends a drag picks nothing.
            if (this._panned) { this._panned = false; return; }
            if (!this._focusShipId || !this.onShipPick) return;
            if (e.target.closest && e.target.closest('button, a, input')) return;
            const sh = this._shipAt(e.clientX, e.clientY);
            // Picking a hull centres the camera on it again.
            if (sh && sh.playerShipId) { this._panX = this._panY = 0; this.onShipPick(sh.playerShipId); }
        };
        this._onPickMove = (e) => {
            if (!this._focusShipId) return;
            const hit = !!this._shipAt(e.clientX, e.clientY) && !(e.target.closest && e.target.closest('button, a, input'));
            if (!e.buttons) container.style.cursor = hit ? 'pointer' : (onStage(e) ? 'grab' : '');
        };
        container.addEventListener('click', this._onPickClick, true);
        container.addEventListener('pointermove', this._onPickMove);
    }

    /** SETUP: mouse wheel over the backdrop (not over a scrolling panel) zooms the camera in / out. */
    _bindZoomWheel(container) {
        if (this._wheelHost === container) return;
        if (this._wheelHost && this._onWheel) this._wheelHost.removeEventListener('wheel', this._onWheel);
        this._wheelHost = container;
        this._onWheel = (e) => {
            if (!this._focusShipId) return;
            for (let n = e.target; n && n !== container; n = n.parentElement) {
                if (n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return;
            }
            // Only the left backdrop area: ignore wheel over the right-hand panels.
            const r = this.el.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
            e.preventDefault();
            const z0 = this._userZoom || 1;
            const z = Math.max(0.6, Math.min(4, z0 * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
            this._userZoom = z;
        };
        container.addEventListener('wheel', this._onWheel, { passive: false });
    }

    unmount() {
        if (this._ro) this._ro.disconnect();
        this._stopLoop();
        if (this._assetReadyBump && typeof window !== 'undefined') {
            window.removeEventListener('vf-ships-loaded', this._assetReadyBump);
            window.removeEventListener('vf-sprites-loaded', this._assetReadyBump);
            this._assetReadyBump = null;
            this._assetReadyBound = false;
        }
        if (this.el.parentNode) this.el.parentNode.removeChild(this.el);
    }

    /** Global Pixel Size: spin detail so one art cell is gp screen px; else the given default. */
    _pixelDetail(def) {
        const gp = (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getGlobalPixelPx)
            ? uiAppearanceManager.getGlobalPixelPx() : 0;
        // Stage homeworld: hard-cap detail — @16 a ringed globe is ~288² cells per spin frame.
        const cap = this._layout === 'stage' ? 6 : 10;
        const base = Math.min(cap, def || cap);
        if (!(gp > 0)) return base;
        const w = this.W || (this.el && this.el.clientWidth) || window.innerHeight;
        return Math.max(1, Math.min(cap, Math.round(w / (18 * gp))));
    }

    setFaction(factionId) {
        const faction = String(factionId || 'pirate').toLowerCase();
        if (faction === this._faction) return;
        this._faction = faction;
        this._orbitFleet = null;
        this._fgBake = null;
        this._orbitSpriteCache = null;
        this._weaponDemo = null;
        // Keep _focusShipId — SETUP kit persists across faction recolour.
        this._demoLastT = 0;
        this._staticLayer = null;
        this._staticKey = '';
        this._stageCache = null;
        this._planetLayer = null;
        this._planetLayerKey = '';
        this._planetCap = null;
        this._spinHold = 0;
        if (typeof planetSVGManager === 'undefined' || !planetSVGManager.getHeroPlanetSpinModel) return;
        try {
            const model = planetSVGManager.getHeroPlanetSpinModel(faction, this._pixelDetail(6));
            if (!model || model === this._spinModel) return;
            this._spinId = 'hero-' + faction;
            this._spinModel = model;
            this._frameCache = {};
            this._frameLoading = {};
            this._frameIdx = 0;
            // Keep showing the previous faction's frame while the new one rasterizes: _currentFrame()
            // already falls back to it on a cache miss, and the vf-fswap fade (CSS) dips the canvas's
            // opacity right as this swap happens, so the old planet reads as a quick crossfade out
            // instead of popping to an empty ring for however long the new raster takes to decode.
        } catch (err) { /* keep whatever was already showing */ }
        if (this._reduceMotion) this.draw();
    }

    _syncSize() {
        const parent = this.el.parentNode;
        if (!parent) return;
        const w = Math.round(parent.clientWidth);
        const h = Math.round(parent.clientHeight);
        if (w < 10 || h < 10 || (w === this.W && h === this.H)) return;
        this.W = w;
        this.H = h;
        this._fgBake = null;
        this._orbitSpriteCache = null;
        this._weaponDemo = null;
        this._staticLayer = null;
        this._staticKey = '';
        this._stageCache = null;
        this._planetLayer = null;
        this._planetLayerKey = '';
        this._planetCap = null;
        // Stage: 1× CSS pixels. Retina just multiplies fill cost on a full-pane canvas.
        const dpr = this._layout === 'stage' ? 1 : Math.min(1.25, window.devicePixelRatio || 1);
        this.el.width = Math.round(w * dpr);
        this.el.height = Math.round(h * dpr);
        this.el.style.width = w + 'px';
        this.el.style.height = h + 'px';
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // draw() itself calls _syncSize() first thing now (see draw()), so
        // it doesn't need a trigger from here too — doing both caused a
        // harmless but wasteful double-paint on every resize frame.
        if (!this._inDraw) this.draw();
    }

    _startLoop() {
        if (this._raf || this._idleTimer) return;
        this._lastT = 0;
        this._accum = 0;
        this._visOk = true;
        this._visCheckAt = 0;
        const schedule = (delay) => {
            if (this._idleTimer) {
                clearTimeout(this._idleTimer);
                this._idleTimer = 0;
            }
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
            if (!this.el.isConnected) {
                if (this._idleTimer) { clearTimeout(this._idleTimer); this._idleTimer = 0; }
                return;
            }
            if (document.hidden || document.documentElement.hasAttribute('data-vf-performance')) {
                schedule(1000);
                return;
            }
            // Avoid getComputedStyle on the hot path — opacity fades are brief; skip only when display:none via offsetParent.
            if (!this.el.offsetParent && this.el.style.position !== 'fixed') {
                schedule(500);
                return;
            }
            // Pace draws to _frameInterval without keeping a 60 Hz rAF chain alive.
            if (!this._lastT) this._lastT = now;
            const wait = this._frameInterval - (now - this._lastT);
            if (wait > 0) {
                schedule(wait);
                return;
            }
            this._lastT = now;
            try { this.draw(true); } catch (err) { /* keep the stage loop alive */ }
            schedule(this._frameInterval);
        };
        this._raf = requestAnimationFrame(tick);
    }

    _stopLoop() {
        if (this._raf) cancelAnimationFrame(this._raf);
        this._raf = 0;
        if (this._idleTimer) {
            clearTimeout(this._idleTimer);
            this._idleTimer = 0;
        }
    }

    /**
     * Lazily rasterizes+caches the spin frame to show; returns the last good frame while a new one decodes.
     * Does NOT use planetSVGManager.getPlanetSpinIndex()'s wall-clock formula: that spreads a planet's
     * ~600+ frames over a shared 60s spinPeriod, which at this backdrop's 12fps draw rate lands on a
     * brand-new, never-cached frame almost every tick — the async rasterize+decode for one frame never
     * catches up before "now" has already moved to a different frame, so the sphere never finishes its
     * first paint. Instead this keeps its own pointer, and only moves on to the NEXT frame once the
     * current one has actually finished loading (one in-flight load at a time, always in order), so
     * playback is paced to whatever this backdrop can actually keep loaded rather than the wall clock.
     */
    /** Rasterizes+caches spin frame `f` of `model` if it isn't already cached or in flight. */
    _loadFrame(model, f) {
        if (this._frameCache[f] || this._frameLoading[f] || typeof planetSVGManager === 'undefined') return;
        // Only one spin decode in flight — getPlanetSpinFrame is sync main-thread work.
        for (const k in this._frameLoading) {
            if (this._frameLoading[k]) return;
        }
        const loading = this._frameLoading;
        const cache = this._frameCache;
        loading[f] = true;
        const run = () => {
            if (this._spinModel !== model || this._frameCache !== cache) {
                loading[f] = false;
                return;
            }
            try {
                const svg = planetSVGManager.getPlanetSpinFrame(model, f);
                const conv = planetSVGManager.planetSvgToImg(svg, 0.45);
                const img = new Image();
                const store = (src) => {
                    loading[f] = false;
                    if (this._spinModel !== model || this._frameCache !== cache) return;
                    cache[f] = { img: src, scale: conv.scale };
                    if (!this._raf) this.draw();
                };
                img.onload = () => {
                    if (typeof createImageBitmap === 'function') createImageBitmap(img).then(store, () => store(img));
                    else store(img);
                };
                img.onerror = () => { loading[f] = false; };
                img.src = conv.url;
            } catch (err) { loading[f] = false; }
        };
        // Defer heavy SVG build off the paint frame when possible.
        if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 120 });
        else setTimeout(run, 0);
    }

    _currentFrame(advance) {
        const model = this._spinModel;
        const id = this._spinId;
        if (!model || !id || typeof planetSVGManager === 'undefined') return this._curFrame;
        if (this._frameIdx == null) this._frameIdx = 0;
        // Few slots + hold: stage stays readable without decoding dozens of heavy frames/sec.
        const maxSlots = this._layout === 'stage' ? 36 : 64;
        const step = Math.max(1, Math.ceil(model.count / maxSlots));
        const slots = Math.max(1, Math.ceil(model.count / step));
        const slot = this._frameIdx % slots;
        const f = slot * step;
        const cached = this._frameCache[f];
        if (cached) {
            this._curFrame = cached;
            if (advance) {
                this._spinHold = (this._spinHold || 0) + 1;
                const hold = this._layout === 'stage' ? 3 : 2;
                if (this._spinHold >= hold) {
                    this._spinHold = 0;
                    this._frameIdx = (slot + 1) % slots;
                    // Prefetch only the next slot — never more than one in flight.
                    this._loadFrame(model, ((slot + 1) % slots) * step);
                }
            }
            return cached;
        }
        this._loadFrame(model, f);
        return this._curFrame;
    }

    /**
     * Paints the atmosphere rings and the planet disc, in that order, all
     * centered on the same (cx, cy, r) from _stageRect() — one shared
     * geometry so none of them can ever drift apart or end up on different
     * centers, radii or clip bounds.
     *
     *   atmosphere: the same baked dithered halo the galaxy map uses
     *   (applyAtmosphere in planet-svgs/apply-rings.js) — it's part of the
     *   rasterized spin frame itself (planetSvgToImg's margin keeps the
     *   halo pixels outside the disc box), not a separate canvas gradient
     *   or stroke drawn on top. A synthetic canvas ring/gradient was tried
     *   here before and never quite matched the map's look, so this just
     *   stops clipping the frame draw to the disc radius and lets the
     *   planet's own halo show, same as everywhere else in the game.
     *
     *   disc: an opaque ambient base (so the full circle is always visible,
     *   including the sphere's own near-black unlit night side) with the
     *   actual spin frame drawn on top at slightly reduced opacity, so the
     *   base still shows through everywhere, lit side included.
     */
    draw(advance) {
        const c = this.ctx;
        // ResizeObserver owns size. Reading clientWidth every paint forces layout thrash.
        if (!this.W || !this.H) {
            this._inDraw = true;
            this._syncSize();
            this._inDraw = false;
        }
        if (!this.W || !this.H) return;
        c.clearRect(0, 0, this.W, this.H);
        const pal = (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle)
            ? factionShipStyles.getFactionStyle(this._faction) : null;
        const accent = (pal && (pal.accent || pal.hull)) || '#7ec8ff';
        const hull = (pal && pal.hull) || accent;
        const stage = this._stageRect();
        const cx = stage.cx, cy = stage.cy, r = stage.r;
        const stageLayout = this._layout === 'stage';
        const orbit = stageLayout ? this._orbitPositions(cx, cy, r) : null;

        // Homeworld view: the planet is drawn 5x as large, its lower edge unchanged, so it is cut off at the top.
        // Only the drawing: ships keep their size and positions (they derive from cx / cy / r).
        const big = stageLayout && !this._focusShipId ? 5 : 1;
        const pr = r * big;
        // The globe fills about 0.72 of its art grid: keep the disc's own lower edge (not the grid's) where
        // the normal-size planet has it, or every enlargement pushes the surface further up behind the header.
        const py = big > 1 ? cy + (r - pr) * 0.72 : cy;

        c.save();
        c.beginPath();
        c.rect(stage.x, stage.y, stage.w, stage.h);
        c.clip();

        // SETUP: camera follows + zooms the kit hull you play.
        if (stageLayout && this._focusShipId) {
            this._applyFocusCamera(c, orbit, cx, cy);
        }

        if (stageLayout) {
            this._blitStaticLayer(c, accent, hull, cx, py, pr);
            this._drawOrbitShips(c, orbit, false);
        }

        // The huge globe is painted cell by cell for the visible part only; if that fails, the spin frames take over.
        if (!(big > 1 && this._blitPlanetCap(c, accent, cx, py, pr, advance))) {
            this._blitPlanet(c, this._currentFrame(advance), accent, cx, py, pr);
        }

        // The station floats at the homeworld in the faction pick and, smaller, in SETUP.
        if (stageLayout) this._drawHomeStation(c, accent, cx, cy, r);

        if (stageLayout) {
            this._drawOrbitShips(c, orbit, true);
            // Rival hostiles dive in; own faction ships shoot them.
            this._tickWeaponDemo(advance);
            this._drawWeaponDemo(c, accent);
            this._drawForegroundShips(c);
        }
        c.restore();
    }

    /**
     * SETUP camera: ease toward the chosen kit hull and zoom in so YOU is readable.
     * Target sits mostly on the ship, with a little planet still in frame.
     */
    _applyFocusCamera(c, orbit, planetCx, planetCy) {
        const focus = (orbit || []).find((s) => s && s.ship && s.ship.isFocus);
        const wantZ = 1.18 * (this._userZoom || 1);
        let tx = planetCx;
        let ty = planetCy;
        if (focus) {
            // Track the lane seat, not the weave — camera chase on strafe felt wild.
            const fx = (focus.ship && focus.ship._baseX != null) ? focus.ship._baseX : focus.sx;
            const fy = (focus.ship && focus.ship._baseY != null) ? focus.ship._baseY : focus.sy;
            // Zoom homes in on the selected kit hull (YOU): the more zoom, the closer the camera sits on it.
            const k = Math.min(1, 0.55 + 0.45 * Math.min(1, ((this._userZoom || 1) - 1) / 1.5 + (this._userZoom > 1 ? 0.0 : 0)));
            tx = fx * k + planetCx * (1 - k);
            ty = fy * k + planetCy * (1 - k);
        }
        if (this._camX == null || this._camY == null || this._camZ == null) {
            this._camX = tx;
            this._camY = ty;
            this._camZ = 1;
        }
        tx += this._panX || 0;
        ty += this._panY || 0;
        const ease = this._reduceMotion ? 1 : 0.14;
        this._camX += (tx - this._camX) * ease;
        this._camY += (ty - this._camY) * ease;
        this._camZ += (wantZ - this._camZ) * ease;
        const z = this._camZ;
        c.translate(this.W * 0.5, this.H * 0.5);
        c.scale(z, z);
        c.translate(-this._camX, -this._camY);
    }

    /** Planet disc + halo; only recompose when the spin bitmap / seat changes. */
    _blitPlanet(c, frame, accent, cx, cy, r) {
        if (!frame) {
            c.lineWidth = Math.max(1.5, r * 0.03);
            c.strokeStyle = accent + 'b0';
            c.beginPath();
            c.arc(cx, cy, r, 0, Math.PI * 2);
            c.stroke();
            return;
        }
        const key = [this._faction, Math.round(cx), Math.round(cy), Math.round(r), this._frameIdx | 0].join('|');
        if (!this._planetLayer || this._planetLayerKey !== key) {
            const layer = this._planetLayer || document.createElement('canvas');
            layer.width = Math.max(1, this.W);
            layer.height = Math.max(1, this.H);
            const lc = layer.getContext('2d');
            lc.setTransform(1, 0, 0, 1, 0, 0);
            lc.clearRect(0, 0, layer.width, layer.height);
            lc.imageSmoothingEnabled = false;
            const dr = r * frame.scale;
            lc.save();
            lc.beginPath();
            lc.arc(cx, cy, r, 0, Math.PI * 2);
            lc.clip();
            lc.fillStyle = accent + '2a';
            lc.fill();
            lc.restore();
            lc.globalAlpha = 0.85;
            lc.drawImage(frame.img, cx - dr, cy - dr, dr * 2, dr * 2);
            lc.globalAlpha = 1;
            this._planetLayer = layer;
            this._planetLayerKey = key;
        }
        c.drawImage(this._planetLayer, 0, 0);
    }

    /**
     * Fine-grained globe for the cut-off homeworld view: the grid is much denser than the
     * spin frames, and each rotation step only computes the cells inside the canvas.
     */
    _blitPlanetCap(c, accent, cx, cy, r, advance) {
        const psm = typeof planetSVGManager !== 'undefined' ? planetSVGManager : null;
        if (!psm || !psm.getHeroPlanetSpinModel) return false;
        // About 3 screen px per cell.
        const k = Math.max(6, Math.min(24, Math.round((r * 2) / (3 * 16))));
        const key = [this._faction, k, this.W, this.H, Math.round(cx), Math.round(cy), Math.round(r)].join('|');
        let cap = this._planetCap;
        if (!cap || cap.key !== key) {
            // Only the underside of the globe is in view: put the sun below it (step 5 = lower left).
            if (!psm.getHeroPlanetSpinModel(this._faction, 1)) return false;
            const model = psm.getPlanetSpinModel('hero-' + this._faction, k, '5');
            if (!model) return false;
            const cell = (r * 2) / model.n;
            const left = cx - r;
            const top = cy - r;
            const x0 = Math.max(0, Math.floor(-left / cell));
            const y0 = Math.max(0, Math.floor(-top / cell));
            const x1 = Math.min(model.n, Math.ceil((this.W - left) / cell));
            const y1 = Math.min(model.n, Math.ceil((this.H - top) / cell));
            if (x1 <= x0 || y1 <= y0) return false;
            const canvas = document.createElement('canvas');
            canvas.width = x1 - x0;
            canvas.height = y1 - y0;
            cap = this._planetCap = {
                key, model, canvas, x0, y0, x1, y1,
                x: left + x0 * cell, y: top + y0 * cell,
                w: canvas.width * cell, h: canvas.height * cell,
                // Halo and limb light do not turn with the globe: work them out once.
                rgb: Object.create(null), turn: 0, drawnAt: -1
            };
        }
        const now = Date.now();
        // One cell of travel per redraw is enough; the globe turns slowly.
        if (cap.drawnAt < 0 || (advance && !this._reduceMotion && now - cap.drawnAt >= 120)) {
            cap.drawnAt = now;
            cap.turn += 1;
            this._paintPlanetCap(cap, psm);
        }
        const disc = r * (cap.model.r / (cap.model.n / 2));
        c.save();
        c.imageSmoothingEnabled = false;
        c.fillStyle = accent + '2a';
        c.beginPath();
        c.arc(cx, cy, disc, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = 0.85;
        c.drawImage(cap.canvas, cap.x, cap.y, cap.w, cap.h);
        // Atmosphere: one smooth glow over the limb, no dithered rings.
        c.globalAlpha = 1;
        const inner = disc * 0.93;
        const outer = disc * 1.09;
        const edge = (disc - inner) / (outer - inner);
        const glow = c.createRadialGradient(cx, cy, inner, cx, cy, outer);
        glow.addColorStop(0, accent + '00');
        glow.addColorStop(edge * 0.6, accent + '1c');
        glow.addColorStop(edge, accent + '8c');
        glow.addColorStop(edge + (1 - edge) * 0.35, accent + '38');
        glow.addColorStop(1, accent + '00');
        c.fillStyle = glow;
        c.beginPath();
        c.arc(cx, cy, outer, 0, Math.PI * 2);
        c.arc(cx, cy, inner, 0, Math.PI * 2, true);
        c.fill();
        c.restore();
        return true;
    }

    /** One rotation step: same longitude mapping as PlanetSVGManager.getPlanetSpinFrame. */
    _paintPlanetCap(cap, psm) {
        const model = cap.model;
        const { base, final, cx, cy, r, n } = model;
        const phase = (cap.turn / Math.max(1, Math.round(2 * Math.PI * r))) * Math.PI * 2;
        const ctx = cap.canvas.getContext('2d');
        const image = ctx.createImageData(cap.canvas.width, cap.canvas.height);
        const data = image.data;
        const isRing = (t) => t === 'ring' || t === 'ringDark';
        let i = 0;
        for (let y = cap.y0; y < cap.y1; y++) {
            const dy = y - cy;
            const hw = Math.sqrt(Math.max(0, r * r - dy * dy));
            for (let x = cap.x0; x < cap.x1; x++, i += 4) {
                const shade = base[y][x];
                const done = final[y][x];
                let tone = shade;
                if (shade === null || isRing(done)) tone = done;
                else if (hw >= 0.5) {
                    const s = Math.max(-1, Math.min(1, (x - cx) / hw));
                    let lon = Math.asin(s) - phase;
                    lon = Math.atan2(Math.sin(lon), Math.cos(lon));
                    if (lon > Math.PI / 2) lon -= Math.PI;
                    else if (lon < -Math.PI / 2) lon += Math.PI;
                    const sx = Math.round(cx + Math.sin(lon) * hw);
                    const src = sx >= 0 && sx < n ? final[y][sx] : null;
                    if (src !== null && src !== base[y][sx] && !isRing(src)) {
                        tone = psm.reshadeTone(src, psm.toneLevel(base[y][sx]), psm.toneLevel(shade));
                    }
                }
                if (!tone) continue;
                const rgb = cap.rgb[tone] || (cap.rgb[tone] = this._toneRgba(psm.toneFill(tone, model.palette)));
                data[i] = rgb[0];
                data[i + 1] = rgb[1];
                data[i + 2] = rgb[2];
                data[i + 3] = rgb[3];
            }
        }
        ctx.putImageData(image, 0, 0);
    }

    /** Any CSS colour (incl. var(--…)) as RGBA bytes, by painting one pixel. */
    _toneRgba(color) {
        const gm = typeof graphicsManager !== 'undefined' ? graphicsManager : null;
        let css = String(color);
        if (css.indexOf('var(') === 0 && gm && gm.colorPalette && gm.colorPalette.resolveCssColor) {
            css = gm.colorPalette.resolveCssColor(css) || css;
        }
        const px = document.createElement('canvas');
        px.width = px.height = 1;
        const ctx = px.getContext('2d');
        ctx.fillStyle = '#808080';
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        return ctx.getImageData(0, 0, 1, 1).data;
    }

    /** This scene only appears while a pilot is set up, so every faction shows its first build-out stage. */
    _homeStationTier() {
        return 1;
    }

    /** Station art tinted in the faction colour: the GrafikRen PNG if there is one, else the built-in pixel art. */
    _homeStationSprite(accent) {
        const tier = this._homeStationTier();
        const key = factionStationKey(this._faction, tier);
        const cacheKey = key + ':' + factionStationSettings(this._faction).bright;
        this._stationArt = this._stationArt || Object.create(null);
        let art = this._stationArt[cacheKey];
        if (art) return art;
        art = this._stationArt[cacheKey] = document.createElement('canvas');
        const faction = this._faction;
        const paint = (img) => {
            // Generated pictures are sampled down to the same grid, so they stay as pixelated as the built-in art.
            const size = FACTION_STATION_ART;
            art.width = art.height = size;
            const x = art.getContext('2d');
            x.imageSmoothingQuality = 'high';
            let source = img;
            if (!source) {
                source = document.createElement('canvas');
                source.width = source.height = size;
                drawFactionStationArt(source.getContext('2d'), faction, tier);
            }
            fitFactionStationArt(x, source);
            tintFactionStation(art, faction);
        };
        art.width = art.height = FACTION_STATION_ART;   // empty until the picture is known
        loadStationImage('assets/stations/sprites/' + key + '.png', paint);
        return art;
    }

    /** Where the station floats and where its hangar mouth is (stage cx / cy / r). */
    _homeStationRect(cx, cy, r) {
        // Whole multiples of the art grid only: uneven scaling would smear the pixels.
        const set = factionStationSettings(this._faction);
        const size = FACTION_STATION_ART * Math.max(1, set.size + Math.round(Math.min(r * 3.2, (this.W || 360) * 0.95) / FACTION_STATION_ART));
        const bob = this._reduceMotion ? 0 : Math.sin(Date.now() / 1600) * set.bob;
        if (this._focusShipId) {
            // SETUP: the planet keeps its normal size, so the station sits in front of its upper half.
            const small = FACTION_STATION_ART * Math.max(1, Math.round(r * 1.2 / FACTION_STATION_ART));
            const sx = Math.round(cx - small / 2), sy = Math.round(cy - r * 0.25 - small / 2 + bob);
            return { x: sx, y: sy, size: small, exitX: sx + small * set.exitX / 100, exitY: sy + small * set.exitY / 100 };
        }
        const x = Math.round(cx + (this.W || 360) * (set.posX / 100 - 0.08) - size / 2);
        const y = Math.round(cy + r * (set.posY / 100 - 0.4) - size / 2 + bob);
        const art = this._stationShown;
        const shift = (art && art.exitShift) || 0;
        return { x, y, size, exitX: x + size * set.exitX / 100, exitY: y + size * (set.exitY / 100 + shift) };
    }

    _drawHomeStation(c, accent, cx, cy, r) {
        const art = this._stationShown = this._homeStationSprite(accent);
        const at = this._homeStationRect(cx, cy, r);
        c.save();
        c.imageSmoothingEnabled = false;
        c.drawImage(art, at.x, at.y, at.size, at.size);
        c.restore();
    }

    /** Soft faction lattice behind the homeworld disc (no crest watermarks). */
    _drawFactionBg(c, accent, hull, cx, cy, r) {
        c.save();
        c.imageSmoothingEnabled = false;
        const step = Math.max(22, Math.round(r * 0.22));
        c.globalAlpha = 0.07;
        c.strokeStyle = accent;
        c.lineWidth = 1;
        for (let x = (Math.round(cx) % step); x < this.W; x += step) {
            c.beginPath();
            c.moveTo(x + 0.5, 0);
            c.lineTo(x + 0.5, this.H);
            c.stroke();
        }
        for (let y = (Math.round(cy) % step); y < this.H; y += step) {
            c.beginPath();
            c.moveTo(0, y + 0.5);
            c.lineTo(this.W, y + 0.5);
            c.stroke();
        }
        // Diagonal hatch wedges in the corners.
        c.globalAlpha = 0.1;
        c.fillStyle = hull;
        const hatch = Math.max(10, Math.round(step * 0.55));
        for (let i = 0; i < 5; i++) {
            const o = i * hatch;
            c.fillRect(o, 8, hatch - 2, 2);
            c.fillRect(this.W - o - hatch, this.H - 10, hatch - 2, 2);
            c.fillRect(8, this.H - o - hatch, 2, hatch - 2);
            c.fillRect(this.W - 10, o, 2, hatch - 2);
        }
        c.restore();
    }

    /** Grid + orbit rings are static per size/faction — bake once, blit every frame. */
    _blitStaticLayer(c, accent, hull, cx, cy, r) {
        const key = [this._faction, this.W, this.H, Math.round(cx), Math.round(cy), Math.round(r)].join('|');
        if (!this._staticLayer || this._staticKey !== key) {
            const layer = document.createElement('canvas');
            layer.width = Math.max(1, this.W);
            layer.height = Math.max(1, this.H);
            const lc = layer.getContext('2d');
            lc.imageSmoothingEnabled = false;
            this._drawFactionBg(lc, accent, hull, cx, cy, r);
            this._drawOrbitRings(lc, accent, cx, cy, r);
            this._staticLayer = layer;
            this._staticKey = key;
        }
        c.drawImage(this._staticLayer, 0, 0);
    }

    /**
     * Faction crest placements in the near foreground (replaces the old oversized
     * hulls). Layouts differ per faction; crests sit near edges, slightly cropped.
     */
    _foregroundCrestLayout() {
        const layouts = HeroPlanetBackdrop.FOREGROUND_CRESTS;
        return layouts[this._faction] || layouts.terran || [];
    }

    /**
     * Fine crest matrix: hand-drawn Hi art (32²) → Scale2x twice (128²) → rim shade.
     * Much denser than a plain @4x blit so large homeworld Wappen keep readable detail.
     */
    _fineCrestSprite(baseKey) {
        if (!baseKey || typeof IconSprites === 'undefined') return null;
        const ir = typeof iconRenderer !== 'undefined' ? iconRenderer : null;
        if (!ir || !ir.scale2x) return null;
        this._crestSpriteCache = this._crestSpriteCache || Object.create(null);
        if (this._crestSpriteCache[baseKey]) return this._crestSpriteCache[baseKey];
        let sprite = IconSprites[baseKey + 'Hi'] || IconSprites[baseKey] || null;
        if (!sprite) return null;
        // Hi is 32² → 128²; 16² base → 64². Extra Scale2x pass keeps slopes soft at hero size.
        sprite = ir.scale2x(ir.scale2x(sprite));
        if (IconSprites[baseKey + 'Hi']) sprite = ir.scale2x(sprite); // 32→256 for max fine detail
        const h = sprite.length, w = sprite[0].length;
        const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : sprite[y][x];
        const out = sprite.map((row) => row.slice());
        const rim = 4;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const v = sprite[y][x];
                if (!v) {
                    let near = false;
                    for (let d = 1; d <= 2 && !near; d++) {
                        near = at(x - d, y) || at(x + d, y) || at(x, y - d) || at(x, y + d);
                    }
                    if (near) out[y][x] = 1;
                    continue;
                }
                let lit = false, shade = false;
                for (let d = 1; d <= rim; d++) {
                    if (!at(x - d, y) || !at(x, y - d)) lit = true;
                    if (!at(x + d, y) || !at(x, y + d)) shade = true;
                }
                if (lit && !shade) out[y][x] = Math.min(15, v + 4);
                else if (shade && !lit) out[y][x] = Math.max(2, v - 5);
            }
        }
        this._crestSpriteCache[baseKey] = out;
        return out;
    }

    /** Bake faction crest(s) once; blit integer pixels each frame. */
    _ensureFgBake() {
        const layout = this._foregroundCrestLayout();
        const key = 'crestFine3|' + this._faction + '|' + this.W + 'x' + this.H + '|' + layout.length;
        if (this._fgBake && this._fgBake.key === key) return this._fgBake.ships;
        const ir = typeof iconRenderer !== 'undefined' ? iconRenderer : null;
        const fss = typeof factionShipStyles !== 'undefined' ? factionShipStyles : null;
        const pal = fss && fss.getFactionStyle ? fss.getFactionStyle(this._faction) : null;
        const accent = (pal && (pal.accent || pal.hull)) || '#c8a050';
        const baseKey = fss && fss.emblemCamelKey ? fss.emblemCamelKey(this._faction) : null;
        const fine = this._fineCrestSprite(baseKey);
        const base = Math.min(this.W, this.H);
        const ships = layout.map((spec) => {
            const size = Math.max(96, Math.round((spec.scale != null ? spec.scale : 0.55) * base));
            // Snap to sprite cell grid so NN blit stays crisp.
            const cells = fine ? fine.length : 64;
            const snap = Math.max(cells, Math.round(size / cells) * cells);
            const canvas = document.createElement('canvas');
            canvas.width = snap;
            canvas.height = snap;
            const bc = canvas.getContext('2d');
            bc.imageSmoothingEnabled = false;
            try {
                if (fine && ir && ir.drawSprite) {
                    ir.drawSprite(bc, fine, 0, 0, snap, accent);
                } else if (ir && baseKey && ir.drawKey) {
                    ir.drawKey(bc, baseKey, 0, 0, snap, accent);
                } else {
                    bc.fillStyle = accent;
                    bc.fillRect(Math.floor(snap * 0.2), Math.floor(snap * 0.2), Math.floor(snap * 0.6), Math.floor(snap * 0.6));
                }
            } catch (err) { /* keep stage alive */ }
            return {
                canvas,
                cw: snap, ch: snap,
                ax: spec.ax != null ? spec.ax : 0.5,
                ay: spec.ay != null ? spec.ay : 0.75,
                alpha: spec.alpha != null ? spec.alpha : 0.92,
                bobAmp: Math.max(1, Math.round(snap * 0.008))
            };
        });
        this._fgBake = { key, ships };
        return ships;
    }

    _drawForegroundShips(c) {
        // SETUP focus mode: only the kit hull — no crest overlays competing with it.
        if (this._focusShipId) return;
        const crests = this._ensureFgBake();
        if (!crests.length) return;
        const t = this._reduceMotion ? 0 : Date.now();
        c.imageSmoothingEnabled = false;
        crests.forEach((s, i) => {
            const bob = this._reduceMotion ? 0
                : Math.round(Math.sin(t / 2200 + i * 1.7) * s.bobAmp);
            const sx = Math.round(this.W * s.ax) - Math.floor(s.cw / 2);
            const sy = Math.round(this.H * s.ay) - Math.floor(s.ch / 2) + bob;
            c.save();
            c.globalAlpha = s.alpha;
            c.drawImage(s.canvas, sx, sy);
            c.restore();
        });
    }

    /**
     * Homeworld stage showcase: hostiles dive toward the planet; orbiting
     * friendlies cycle every gun the wizard lists for this faction
     * (PREFERRED + BONUS affinity — same chips as the focus strip).
     */
    _profileMgr() {
        return (typeof profileSelectionManager !== 'undefined' && profileSelectionManager)
            || (typeof window !== 'undefined' && window.profileSelectionManager)
            || null;
    }

    /** Guns mounted on the chosen SETUP kit (nose + weapon2), in slot order. */
    _kitWeaponIds() {
        const psm = this._profileMgr();
        const out = [];
        const add = (wid) => {
            const id = String(wid || '').toLowerCase();
            if (!id || out.indexOf(id) !== -1) return;
            out.push(id);
        };
        if (psm && this._focusShipId) {
            try {
                const cfg = (typeof shipConfigManager !== 'undefined' && shipConfigManager.getConfig)
                    ? shipConfigManager.getConfig(this._focusShipId) : null;
                const core = (cfg && (cfg.defaultWeapon || cfg.weapon)) || 'laser';
                if (typeof psm.startWeaponSlots === 'function') {
                    (psm.startWeaponSlots(core) || []).forEach(add);
                } else {
                    add(core);
                    const kit = psm.currentKit && psm.currentKit();
                    if (kit && kit.bonus && kit.bonus.weapon2) add(kit.bonus.weapon2);
                }
            } catch (err) { /* fall through */ }
        }
        return out.length ? out : this._preferredWeapons().slice(0, 2);
    }

    _preferredWeapons() {
        const fid = this._faction;
        const out = [];
        const add = (wid) => {
            const id = String(wid || '').toLowerCase();
            if (!id || out.indexOf(id) !== -1) return;
            out.push(id);
        };
        if (this._focusShipId) {
            this._kitWeaponIds().forEach(add);
            if (out.length) return out;
        }
        if (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionDefaultWeapons) {
            (factionShipStyles.getFactionDefaultWeapons(fid) || []).forEach(add);
        }
        const wcm = typeof weaponConfigManager !== 'undefined' ? weaponConfigManager : null;
        if (wcm && wcm.getFactionWeaponAffinity) {
            (wcm.getFactionWeaponAffinity(fid) || []).forEach(add);
        }
        // Kit second-guns from the wizard start kits (e.g. railgun / laser_twin).
        const psm = this._profileMgr();
        if (psm && typeof psm.kitDefs === 'function') {
            try {
                const defs = psm.kitDefs();
                const pack = defs && defs[fid];
                if (pack && pack.length) {
                    pack.forEach((kit) => {
                        const w2 = kit && kit.bonus && kit.bonus.weapon2;
                        if (w2) add(w2);
                    });
                }
            } catch (err) { /* ignore */ }
        }
        // Doctrine seconds even if kitDefs isn't mounted yet (faction-pick stage).
        const doctrineExtra = {
            terran: ['railgun', 'laser_twin'],
            kronax: ['plasma', 'spike_burst'],
            voidborn: ['ion', 'pierce'],
            pirate: ['burst', 'rapid'],
            machine: ['pierce']
        }[fid];
        if (doctrineExtra) doctrineExtra.forEach(add);
        return out.length ? out : ['laser'];
    }

    /**
     * Hardpoint offsets for the focus hull: nose on the aim axis, extras on the wings.
     * Returns [{ wid, lat, fwd }] in ship-local px (fwd along aim, lat perpendicular).
     */
    _focusHardpoints(ship) {
        const guns = this._kitWeaponIds();
        const sw = (ship && ship._sw) || 24;
        const sh = (ship && ship._sh) || 18;
        const n = Math.max(1, guns.length);
        const pts = [];
        for (let i = 0; i < n; i++) {
            const wid = guns[i] || guns[0] || 'laser';
            if (n === 1) {
                pts.push({ wid, lat: 0, fwd: sh * 0.48 });
            } else if (i === 0) {
                pts.push({ wid, lat: 0, fwd: sh * 0.48 });
            } else {
                const side = (i % 2 === 1) ? -1 : 1;
                const row = Math.floor((i - 1) / 2);
                pts.push({
                    wid,
                    lat: side * sw * (0.32 + row * 0.08),
                    fwd: sh * (0.12 - row * 0.06)
                });
            }
        }
        return pts;
    }

    /** Faction playstyle ratings (1–5) from the onboarding focus strip. */
    _factionRatings() {
        const id = this._faction || 'terran';
        const table = (typeof ProfileSelectionManager !== 'undefined'
            && ProfileSelectionManager.prototype
            && ProfileSelectionManager.prototype.FACTION_RATINGS)
            ? ProfileSelectionManager.prototype.FACTION_RATINGS
            : {
                terran: { damage: 3, defense: 3, speed: 3, evasion: 3, economy: 3 },
                kronax: { damage: 5, defense: 3, speed: 4, evasion: 2, economy: 2 },
                voidborn: { damage: 3, defense: 2, speed: 4, evasion: 5, economy: 2 },
                pirate: { damage: 3, defense: 2, speed: 3, evasion: 3, economy: 5 },
                machine: { damage: 3, defense: 5, speed: 2, evasion: 2, economy: 4 }
            };
        return table[id] || table.terran;
    }

    /** Map a 1–5 rating onto a movement / fire multiplier (≈0.55 … 1.55). */
    _statMul(key, def) {
        const R = this._factionRatings();
        const n = Math.max(1, Math.min(5, Number(R && R[key]) || (def != null ? def : 3)));
        return 0.55 + ((n - 1) / 4) * 1.0;
    }

    _weaponFx(wid) {
        const id = String(wid || 'laser').toLowerCase();
        const wcm = typeof weaponConfigManager !== 'undefined' ? weaponConfigManager : null;
        const live = wcm && wcm.getWeapon ? wcm.getWeapon(id) : null;
        const uiColor = wcm && wcm.getWeaponUiColor ? wcm.getWeaponUiColor(id) : null;
        // Shape / feel per family — counts/spread/speed come from the live registry when present.
        const kinds = {
            laser: 'beam', laser_twin: 'beam', twin_laser: 'beam', railgun: 'beam',
            pierce: 'beam', claw_beam: 'beam',
            wave: 'wave',
            missile: 'missile',
            plasma: 'blob', nova: 'nova',
            spread: 'pellet', rapid: 'pellet', burst: 'pellet',
            spike_burst: 'pellet', ion: 'pellet'
        };
        const kind = kinds[id] || (live && live.pierce ? 'beam'
            : (live && Number(live.bulletCount) > 1 ? 'pellet' : 'beam'));
        const count = Math.max(1, Math.round(Number((live && live.bulletCount) || (kind === 'pellet' ? 2 : 1))));
        const spread = Number((live && live.spreadAngle) || (count > 1 ? 0.28 : 0));
        const spacing = Number((live && live.bulletSpacing) || 0);
        const speed = Math.max(3.2, Number((live && live.speed) || 10) * 0.55);
        const w = Math.max(2, Math.round(Number((live && live.width) || 2) + (kind === 'blob' || kind === 'nova' ? 4 : 1)));
        const h = Math.max(3, Math.round(Number((live && live.height) || 8) * (kind === 'beam' ? 1.1 : 0.9)));
        const color = uiColor
            || ({ laser: '#4da6ff', laser_twin: '#7ec8ff', railgun: '#d8ecff', pierce: '#a8ffd8',
                claw_beam: '#ff4a2a', wave: '#d65cff', missile: '#3dff9c', plasma: '#ff7a3d',
                nova: '#ffb3f2', spread: '#ffd84a', rapid: '#e8b43a', burst: '#ffa640',
                spike_burst: '#ffab5c', ion: '#ff7ae6' })[id]
            || '#7ec8ff';
        return { id, color, kind, count, spread, spacing, speed, w, h };
    }

    /** Per-class doctrine gun — prototypes keep their kit; escorts pick by hull role. */
    _classWeapon(cls, ship, faction) {
        if (ship && ship.isFocus) {
            const kit = this._kitWeaponIds();
            if (kit.length) return kit[0];
        }
        const fid = faction || this._faction || 'terran';
        const byFaction = {
            terran:   { scout: 'laser', assault: 'laser_twin', heavy: 'railgun', elite: 'railgun', capital: 'laser_twin' },
            kronax:   { scout: 'spike_burst', assault: 'claw_beam', heavy: 'plasma', elite: 'claw_beam', capital: 'plasma' },
            voidborn: { scout: 'ion', assault: 'wave', heavy: 'nova', elite: 'pierce', capital: 'wave' },
            pirate:   { scout: 'rapid', assault: 'spread', heavy: 'burst', elite: 'spread', capital: 'burst' },
            machine:  { scout: 'pierce', assault: 'missile', heavy: 'missile', elite: 'pierce', capital: 'missile' }
        };
        const table = byFaction[fid] || byFaction.terran;
        return table[cls] || table.assault || this._preferredWeapons()[0] || 'laser';
    }

    /** Fire profile for a fleet seat (faction + class + optional start-kit prototype). */
    _shipFireProfile(ship) {
        const cls = (ship && ship.cls) || 'assault';
        const pid = ship && ship.playerShipId;
        if (typeof flightProfiles !== 'undefined' && flightProfiles.resolveFire) {
            return flightProfiles.resolveFire(this._faction, cls, pid);
        }
        if (typeof flightProfiles !== 'undefined' && flightProfiles.resolve) {
            return flightProfiles.resolve(this._faction, cls);
        }
        return { fireStyle: 'volley', fireRateMul: 1, spreadMul: 1, shotCountMul: 1, aimJitter: 0.05, speedMul: 1 };
    }

    /**
     * Spawn one volley from a hull. Fire cone / count / cadence come from
     * faction fireStyle + class/prototype multipliers — not a flat down-beam.
     */
    _emitShipShots(demo, ship, ax, ay) {
        if ((demo.shots || []).filter((sh) => !sh.foe).length > 40) return;
        const wid = ship.weapon || this._classWeapon(ship.cls, ship);
        const mounts = ship.isFocus
            ? this._focusHardpoints(ship).slice(0, 3)
            : [{ lat: 0, wid }];
        mounts.forEach((m) => {
            this._gamePattern(m.wid || wid, ship._sw || 24, ship._sh || 18, 1).forEach((shot) => {
                shot.x += ax + (m.lat || 0);
                shot.y += ay;
                demo.shots.push(shot);
                demo.ownFired = (demo.ownFired || 0) + 1;
            });
        });
        ship.weapon = wid;
        ship.muzzle = 8;
    }

    /** Weapon values as the game uses them (same lookup as bulletManager.fireWeaponByType). */
    _gameWeaponConfig(wid) {
        const wcm = typeof weaponConfigManager !== 'undefined' ? weaponConfigManager : null;
        let cfg = wcm && wcm.getDefaultsForShip ? wcm.getDefaultsForShip(wid)
            : (wcm && wcm.getWeapon ? wcm.getWeapon(wid) : null);
        cfg = Object.assign({}, cfg || {});
        if (wcm && wcm.clampWeaponShot) cfg = wcm.clampWeaponShot(cfg);
        return cfg;
    }

    /**
     * One volley in the in-game pattern of the weapon (see game/bullets: shoot*). Positions are relative to the
     * ship centre, `fwd` is +1 for guns pointing down and -1 for guns pointing up. Speeds are scaled to the stage.
     */
    _gamePattern(wid, shipW, shipH, fwd) {
        const cfg = this._gameWeaponConfig(wid);
        const fx = this._weaponFx(wid);
        const speed = Math.max(2.5, (Number(cfg.speed) || 10) * 0.45);
        const w = Math.max(2, Number(cfg.width) || fx.w || 2);
        const h = Math.max(3, Number(cfg.height) || fx.h || 8);
        const nose = fwd * shipH * 0.45;
        const out = [];
        const add = (dx, angle, extra) => out.push(Object.assign({
            x: dx, y: nose, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed * fwd,
            w, h, kind: fx.kind, color: fx.color, weapon: wid, life: 140
        }, extra || {}));
        const fan = (n, step) => { for (let i = 0; i < n; i++) add(0, (i - (n - 1) / 2) * step); };
        const row = (n, gap) => { for (let i = 0; i < n; i++) add((i - (n - 1) / 2) * gap, 0); };
        switch (wid) {
            case 'spread': fan(cfg.bulletCount || 3, cfg.spreadAngle || 0.3); break;
            case 'burst':
            case 'spike_burst': fan(cfg.bulletCount || 5, cfg.spreadAngle || 0.45); break;
            case 'rapid':
            case 'laser_twin': row(cfg.bulletCount || 2, w + 1); break;
            case 'ion': row(cfg.bulletCount || 3, cfg.bulletSpacing || 5); break;
            case 'claw_beam': {
                // Two lances from the outer edges that cross ahead of the ship.
                const half = Math.max(4, (cfg.bulletSpacing || 6) + shipW * 0.25);
                const angle = Math.atan2(half, h * 5);
                [-1, 1].forEach((side) => add(side * half, -side * angle));
                break;
            }
            case 'pierce':
            case 'railgun': add(0, 0, { pierce: true }); break;
            case 'wave': add(0, 0, { waveAmp: cfg.waveAmp || 1.2, wavePhase: 0 }); break;
            case 'nova': {
                const n = Math.max(6, Math.round(Number(cfg.bulletCount) || 8));
                const ring = Math.max(shipW, shipH) * 0.55 + 2;
                for (let i = 0; i < n; i++) {
                    const angle = (i / n) * Math.PI * 2;
                    add(Math.sin(angle) * ring, angle, { y: Math.cos(angle) * ring * fwd, life: 60 });
                }
                break;
            }
            default: add(0, 0);
        }
        return out;
    }

    /** Escort hardpoints by class — capital/elite get wing guns, scouts a single nose. */
    _classHardpoints(ship, wid) {
        const sw = (ship && ship._sw) || 24;
        const sh = (ship && ship._sh) || 18;
        const cls = (ship && ship.cls) || 'assault';
        const primary = wid || ship.weapon || 'laser';
        if (cls === 'scout') {
            return [{ wid: primary, lat: 0, fwd: sh * 0.48 }];
        }
        if (cls === 'heavy') {
            return [{ wid: primary, lat: 0, fwd: sh * 0.4 }];
        }
        if (cls === 'elite') {
            return [
                { wid: primary, lat: -sw * 0.28, fwd: sh * 0.35 },
                { wid: primary, lat: sw * 0.28, fwd: sh * 0.35 }
            ];
        }
        if (cls === 'capital') {
            const secondary = (this._preferredWeapons()[1]) || primary;
            return [
                { wid: primary, lat: -sw * 0.38, fwd: sh * 0.2 },
                { wid: primary, lat: sw * 0.38, fwd: sh * 0.2 },
                { wid: secondary, lat: 0, fwd: sh * 0.48 }
            ];
        }
        // assault: nose + optional faction second
        const second = (this._preferredWeapons()[1]) || null;
        if (second && second !== primary) {
            return [
                { wid: primary, lat: 0, fwd: sh * 0.48 },
                { wid: second, lat: 0, fwd: sh * 0.2 }
            ];
        }
        return [{ wid: primary, lat: 0, fwd: sh * 0.45 }];
    }

    _ensureWeaponDemo() {
        if (this._weaponDemo && this._weaponDemo.faction === this._faction) return this._weaponDemo;
        const speedMul = this._statMul('speed');
        const evadeMul = this._statMul('evasion');
        const dmgMul = this._statMul('damage');
        this._weaponDemo = {
            faction: this._faction,
            weapons: this._preferredWeapons(),
            wIdx: 0,
            enemies: [],
            allies: [],
            shots: [],
            scraps: [],
            booms: [],
            nextEnemyAt: 0,
            nextAllyAt: 500,
            speedMul,
            evadeMul,
            dmgMul
        };
        return this._weaponDemo;
    }

    /** Spawn one rival hostile — from below the planet, climbing into its disc. */
    _spawnDemoRival(demo, W, H, planetX, planetY, speedMul) {
        const spd = (0.45 + Math.random() * 0.35) * (0.85 + (speedMul || 1) * 0.25);
        const stage = this._stageRect();
        const planetR = Math.max(24, (stage && stage.r) || 40);
        // Spawn under the planet so the climb hits the disc, not empty space beside it.
        const sx = Math.round(planetX + (Math.random() - 0.5) * planetR * 0.9);
        const sy = H - 10;
        const rival = this._demoRivalFaction();
        const cls = (['scout', 'assault', 'heavy'])[Math.floor(Math.random() * 3)];
        const disp = (typeof factionShipStyles !== 'undefined' && factionShipStyles.displaySizeForClass)
            ? factionShipStyles.displaySizeForClass(cls)
            : { width: 32, height: 24 };
        const mul = 0.6;
        const fp = (typeof flightProfiles !== 'undefined' && flightProfiles.resolve)
            ? flightProfiles.resolve(rival, cls)
            : { speedMul: 1, wobbleAmp: 0.2, wobbleFreq: 0.8, driftStyle: 'steady' };
        const style = fp.driftStyle || 'steady';
        let diveMul = 1.15;
        if (style === 'charge') diveMul = 1.55;
        else if (style === 'lockstep') diveMul = 0.78;
        else if (style === 'weave') diveMul = 1.05;
        else if (style === 'skitter') diveMul = 1.25;
        const dive = spd * (fp.speedMul || 1) * diveMul;
        const wobble = Math.min(0.35, Number(fp.wobbleAmp != null ? fp.wobbleAmp : 0.2));
        const freq = Math.min(1.2, Number(fp.wobbleFreq != null ? fp.wobbleFreq : 0.8));
        const evade = Math.min(1.3, Number(fp.evasionFreqMul != null ? fp.evasionFreqMul : 1));
        demo.enemies.push({
            x: sx,
            y: sy,
            homeX: sx,
            targetX: planetX,
            w: Math.max(16, Math.round(disp.width * mul)),
            h: Math.max(12, Math.round(disp.height * mul)),
            vx: 0,
            vy: -dive,
            strafeAmp: Math.min(10, (4 + Math.random() * 4) * (0.35 + wobble)),
            strafePhase: Math.random() * Math.PI * 2,
            strafeSpeed: Math.min(0.028, (0.01 + Math.random() * 0.008) * freq * evade),
            hp: 1,
            shield: 1,
            shieldMax: 1,
            faction: rival,
            cls,
            shieldType: this._demoShieldType(rival, cls),
            fp
        });
    }

    /** Two to five rivals arriving in a V; each keeps its own class and flight profile (speed, sway, drift style). */
    _spawnDemoSquadron(demo, W, H, planetX, planetY, speedMul) {
        let lead = null;
        const count = 2 + Math.floor(Math.random() * 4);
        [[0, 0], [-1, 1], [1, 1], [-2, 2], [2, 2]].slice(0, count).forEach(([side, row]) => {
            this._spawnDemoRival(demo, W, H, planetX, planetY, speedMul);
            const e = demo.enemies[demo.enemies.length - 1];
            if (!lead) { lead = e; e.hp = 2; e.shield = e.shieldMax = 2; return; }
            e.homeX = lead.homeX;
            e.offX = side * W * (0.07 + this._swarmLoose(e.fp) * 0.15);
            e.x = e.homeX + e.offX;
            e.y = lead.y + row * lead.h * (1 + this._swarmLoose(e.fp) * 1.6);
        });
    }

    /** Per wave a random 2-5 of the home fleet turn out; the rest stay down on the planet. */
    _rollDefenders() {
        if (this._focusShipId) return;
        const ships = this._ensureOrbitFleet().ships;
        const count = Math.min(ships.length, 2 + Math.floor(Math.random() * 4));
        const order = ships.map((s) => ({ s, k: Math.random() })).sort((a, b) => a.k - b.k);
        // A new wave: shields recharged, destroyed hulls replaced.
        // Ships that are not out yet leave the station's hangar one after another.
        const now = Date.now();
        let slot = 0;
        const opening = !this._ensureOrbitFleet().rolled;
        order.forEach((o, i) => {
            const s = o.s;
            const out = i < count;
            const inside = opening || s.away || s.down;
            s.down = false;
            s.shield = null;
            s._launchAt = out && inside ? now + 350 * slot++ : 0;
            s.away = !out || inside;
            if (inside) s._px = null;
        });
    }

    /**
     * Dogfight: every defender picks its own attacker (no two share one while there are enough) and flies its own
     * attack pattern against it; without a target it returns to its station. Hulls never overlap.
     * Not in SETUP, where the camera follows the YOU hull.
     */
    _applySortie(out, cx, cy, r) {
        const now = Date.now();
        const dt = Math.min(100, now - (this._sortieT || now));
        this._sortieT = now;
        const demo = this._weaponDemo;
        const foes = (demo && demo.enemies) || [];
        const W = this.W || 360;
        const taken = new Set();
        const exit = this._homeStationRect(cx, cy, r);
        out.forEach((o) => {
            const s = o.ship;
            if (s._launchAt && now >= s._launchAt) {
                s._launchAt = 0;
                s.away = false;
                s._px = exit.exitX;
                s._py = exit.exitY;
            }
        });
        out.forEach((o) => {
            if (o.ship.away) o.ship._target = null;
            const t = o.ship._target;
            if (t && t.hp > 0 && foes.indexOf(t) >= 0 && !taken.has(t)) taken.add(t);
            else o.ship._target = null;
        });
        // Heavy and capital hulls defend: they take no target and hold a line in front of the planet.
        const isGuard = (o) => o.cls === 'heavy' || o.cls === 'capital';
        out.forEach((o) => {
            if (isGuard(o)) o.ship._target = null;
            if (o.ship.away || isGuard(o) || o.ship._target) return;
            const from = o.ship._px != null ? o.ship._px : o.sx;
            const free = foes.filter((e) => !taken.has(e)).sort((a, b) => Math.abs(a.x - from) - Math.abs(b.x - from));
            o.ship._target = free[0] || null;
            if (free[0]) taken.add(free[0]);
        });
        let engaged = 0;
        out.forEach((o, i) => {
            const s = o.ship;
            const t = s._target;
            let x = o.sx;
            let y = o.sy;
            let ms = 700;
            if (s.away) {
                x = exit.exitX;
                y = exit.exitY;
                ms = 500;
            } else if (isGuard(o)) {
                // Slide only part of the way toward the closest threat to the planet.
                const threat = foes.reduce((a, e) => (!a || e.y < a.y ? e : a), null);
                const post = cx + (o.cls === 'capital' ? 0.22 : -0.22) * W;
                x = threat ? post + (threat.x - post) * (threat.y - cy < r * 2.2 ? 1 : 0.3) : post;
                y = cy + r * (o.cls === 'capital' ? 0.7 : 0.82);
                ms = 900 / Math.max(0.4, Number(s.fp && s.fp.speedMul) || 1);
            } else if (t) {
                const pattern = this._attackPattern(s, now * 0.001 + i * 1.9, r, t.x < cx ? 1 : -1);
                const loose = this._swarmLoose(s.fp);
                const lane = out.length > 1 ? i / (out.length - 1) - 0.5 : 0;
                const laneX = cx + lane * W * (0.15 + loose * 0.8);
                const aimX = cx + (t.x - cx) * (0.2 + loose * 0.8); // close order follows its target only a little sideways
                const near = t.y - (s._py != null ? s._py : o.sy) < r * 2.4;
                // Close in: sit where a straight shot meets the target (about 20 sim steps ahead of its drift).
                x = near ? t.x + (t._vx || 0) * 20 + pattern.dx * 0.15 : laneX * 0.6 + aimX * 0.4 + pattern.dx;
                y = Math.max(cy + r * 0.7, Math.min(cy + r * 1.3, t.y - r * pattern.gap)) + ((i % 2 ? 1 : -1) * loose * r * 0.18);
                ms = pattern.ms;
                engaged = Math.max(engaged, y);
            }
            x = Math.max(cx - W * 0.28, Math.min(cx + W * 0.28, x));
            if (s._px == null) { s._px = s.away ? x : o.sx; s._py = s.away ? y : o.sy; }
            const k = Math.min(1, dt / ms);
            s._px += (x - s._px) * k;
            s._py += (y - s._py) * k;
        });
        this._sortieY = engaged || null;
        // Hidden once back at the planet; a ship called up again starts from there.
        out.forEach((o) => { o.ship.gone = !!o.ship.down || !!o.ship.away && Math.hypot(o.ship._px - exit.exitX, o.ship._py - exit.exitY) < r * 0.25; });
        out.forEach((o) => {
            if (!o.ship.away) return;
            o.sx = o.ship._sx = Math.round(o.ship._px);
            o.sy = o.ship._sy = Math.round(o.ship._py);
        });
        const boxes = out.filter((o) => !o.ship.away)
            .map((o) => ({ x: o.ship._px, y: o.ship._py, w: o.w, h: o.h, own: o }));
        this._separate(boxes.concat(foes.map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h, fixed: true }))), W, cx);
        boxes.forEach((b) => {
            const s = b.own.ship;
            s._px = b.x;
            s._py = b.y;
            b.own.sx = s._sx = Math.round(b.x);
            b.own.sy = s._sy = Math.round(b.y);
        });
    }

    /**
     * Attack pattern from flightProfiles: drift style = shape of the movement, wobble / evasion = its size and tempo,
     * speed = how quickly the hull follows, class = distance kept to the target.
     * Returns dx (sideways), gap (distance in planet radii), ms (follow time).
     */
    _attackPattern(ship, time, r, side) {
        const fp = ship.fp || {};
        const speed = Math.max(0.4, Number(fp.speedMul) || 1);
        const sway = r * (0.04 + Math.min(0.8, Number(fp.wobbleAmp) || 0) * 0.45);
        const tempo = (0.8 + (Number(fp.wobbleFreq) || 0.6)) * Math.max(0.5, Number(fp.evasionFreqMul) || 1);
        const p = time * tempo;
        const gap = ({ scout: 0.8, assault: 1.0, elite: 0.9, heavy: 1.2, capital: 1.45 })[ship.cls] || 1;
        const ms = 600 / speed;
        switch (fp.driftStyle) {
            case 'charge': // dives at the target and pulls back
                return { dx: Math.sin(p) * sway, gap: gap * (0.85 + 0.45 * Math.sin(time * 1.8 * speed)), ms: ms * 0.6 };
            case 'weave': // wide S curves
                return { dx: Math.sin(p) * sway, gap: gap + Math.sin(p * 2) * 0.15, ms: ms * 0.7 };
            case 'skitter': // jerky, off to one side
                return { dx: side * r * 0.2 + (Math.sin(p * 3.3) + Math.sin(p * 1.9)) * sway * 0.5, gap: gap * 0.9, ms: ms * 0.45 };
            case 'lockstep': // straight onto the target, far and calm
                return { dx: 0, gap: gap * 1.2, ms: ms * 1.3 };
            default: // steady: gentle sway in front of the target
                return { dx: Math.sin(p) * sway, gap, ms };
        }
    }

    /** 0 = flies in close order, 1 = swarms out. From flightProfiles.formationTightness of the faction. */
    _swarmLoose(fp) {
        const tight = fp && fp.formationTightness != null ? Number(fp.formationTightness) : 0.7;
        return Math.max(0, Math.min(1, (1 - tight) / 0.75));
    }

    /** Push overlapping boxes apart along the shorter axis; `fixed` boxes do not move. Positions are centres. */
    _separate(boxes, W, mid) {
        const half = W * 0.32; // outer edge of a hull, just beyond the flight corridor
        const c = mid != null ? mid : W / 2;
        for (let pass = 0; pass < 12; pass++) {
            let moved = false;
            for (let i = 0; i < boxes.length; i++) {
                for (let j = i + 1; j < boxes.length; j++) {
                    const a = boxes[i];
                    const b = boxes[j];
                    if (a.fixed && b.fixed) continue;
                    const ox = (a.w + b.w) / 2 + 2 - Math.abs(a.x - b.x);
                    const oy = (a.h + b.h) / 2 + 2 - Math.abs(a.y - b.y);
                    if (ox <= 0 || oy <= 0) continue;
                    moved = true;
                    const key = ox < oy ? 'x' : 'y';
                    const push = (ox < oy ? ox : oy) * (a[key] <= b[key] ? 1 : -1);
                    const share = a.fixed || b.fixed ? 1 : 0.5;
                    if (!a.fixed) a[key] -= push * share;
                    if (!b.fixed) b[key] += push * share;
                }
            }
            boxes.forEach((b) => { if (!b.fixed) b.x = Math.max(c - half + b.w / 2, Math.min(c + half - b.w / 2, b.x)); });
            if (!moved) break;
        }
    }

    /**
     * Guns are fixed like in the game: true when a shot flying straight ahead would meet the moving target.
     * `fwd` +1 = guns point down, -1 = up. Velocities are per sim step, `half` is the target's half width.
     */
    _lineOfFire(x, y, fwd, speed, tx, ty, tvx, tvy, half) {
        const ahead = (ty - y) * fwd;
        if (ahead <= 0) return false;
        const t = ahead / Math.max(0.5, speed - tvy * fwd);
        return Math.abs(tx + tvx * t - x) <= half;
    }

    /** A hit takes shield first, then hull. True when the ship is destroyed. */
    _damageDemoShip(demo, ship, x, y, color) {
        if (ship.shield > 0) {
            ship.shield -= 1;
            ship.shieldFlash = 18;
            return false;
        }
        ship.hp -= 1;
        for (let p = 0; p < 3; p++) {
            demo.scraps.push({
                x, y,
                vx: (Math.random() - 0.5) * 2.8,
                vy: (Math.random() - 0.5) * 2.8,
                life: 8 + Math.floor(Math.random() * 6),
                color
            });
        }
        return ship.hp <= 0;
    }

    _addDemoBoom(demo, x, y, size) {
        const bits = [];
        for (let i = 0; i < 14; i++) {
            const a = Math.random() * Math.PI * 2;
            bits.push({ x: Math.cos(a), y: Math.sin(a), v: 0.35 + Math.random() * 0.8, s: 2 + Math.floor(Math.random() * 3) });
        }
        demo.booms.push({ x, y, size: Math.max(16, size), age: 0, bits });
    }

    /** The faction's shield type; heavy hulls carry a mirror, scouts an absorber, so every type shows up. */
    _demoShieldType(faction, cls) {
        if (cls === 'heavy') return SHIELD_TYPES.mirror;
        if (cls === 'scout') return SHIELD_TYPES.absorber;
        return shieldTypeForFaction(faction);
    }

    /** Shield reaction to a demo shot: true when it was bounced back (it stays in flight for the other side). */
    _demoShieldBounce(ship, sh) {
        if (!(ship.shield > 0) || !ship.shieldType || sh.bounced) return false;
        const react = shieldReaction(ship.shieldType, 1, 1);
        // Absorbed share: now and then the hit costs no shield at all.
        if (react.absorbed > 0 && Math.random() < react.absorbed) {
            ship.shieldFlash = 18;
            return 'absorbed';
        }
        if (!react.reflected) return false;
        ship.shieldFlash = 18;
        sh.vx = -sh.vx * 0.5;
        sh.vy = -sh.vy;
        sh.x += sh.vx * 2;
        sh.y += sh.vy * 2;
        sh.foe = !sh.foe;
        sh.bounced = true;
        sh.color = ship.shieldType.color;
        sh.life = 90;
        return 'reflected';
    }

    /** Defender shield / hull, set once per sortie. */
    _armDefender(s) {
        if (s.shield != null) return;
        const big = s.cls === 'heavy' || s.cls === 'capital';
        s.shieldMax = big ? 4 : 2;
        s.shield = s.shieldMax;
        s.hp = big ? 3 : 2;
        s.shieldType = this._demoShieldType(this._faction, s.cls);
    }

    /** The in-game shield shell around the hull, only while a hit is soaking into it. */
    _drawDemoShield(c, x, y, sprite, ship, flipped) {
        if (!(ship.shieldFlash > 0)) return;
        const flash = ship.shieldFlash / 18;
        if (!this._reduceMotion) ship.shieldFlash -= 1;
        const gm = typeof graphicsManager !== 'undefined' ? graphicsManager : null;
        if (!gm || !gm.drawShieldHull || !sprite || !this._spriteAlpha(sprite)) return;
        gm.drawShieldHull(c, {
            x: x - Math.floor(sprite.width / 2),
            y: y - Math.floor(sprite.height / 2),
            width: sprite.width,
            height: sprite.height,
            shieldColor: ship.shieldType && ship.shieldType.color
        }, Math.min(1.2, flash * 1.5), false, null,
        { thick: 3, pulse: 1.2, silhouette: sprite, silhouetteFlip: flipped });
    }

    _drawDemoBooms(c, demo) {
        demo.booms.forEach((b) => {
            const k = b.age / 36;
            c.save();
            c.globalCompositeOperation = 'lighter';
            if (k < 0.35) {
                c.globalAlpha = 1 - k / 0.35;
                c.fillStyle = '#fff3c0';
                c.beginPath();
                c.arc(b.x, b.y, b.size * (0.25 + k), 0, Math.PI * 2);
                c.fill();
            }
            c.globalAlpha = Math.max(0, 1 - k);
            c.strokeStyle = '#ff9a3c';
            c.lineWidth = 2;
            c.beginPath();
            c.arc(b.x, b.y, b.size * (0.2 + k * 0.9), 0, Math.PI * 2);
            c.stroke();
            b.bits.forEach((p, i) => {
                const d = b.size * p.v * (0.2 + k * 1.3);
                c.fillStyle = i % 3 === 0 ? '#ffffff' : (i % 3 === 1 ? '#ffd24a' : '#ff6a3c');
                c.fillRect(Math.round(b.x + p.x * d), Math.round(b.y + p.y * d), p.s, p.s);
            });
            c.restore();
        });
    }

    /** Attackers steer under a defender and shoot straight ahead; one volley per ship every few seconds. */
    _tickFoeFire(demo, fleet) {
        const ships = (fleet.ships || []).filter((o) => o._sx != null && !o.away);
        if (!ships.length) return;
        demo.enemies.forEach((e) => {
            const prey = ships.reduce((a, o) => (!a || Math.abs(o._sx - e.x) < Math.abs(a._sx - e.x) ? o : a), null);
            const mid = (this.W || 360) / 2;
            e.targetX = mid + (prey._sx - mid) * 0.7 - (e.offX || 0);
            if (e.cooldown == null) e.cooldown = 2500 + Math.random() * 6500;
            e.cooldown -= 16.67;
            if (e.cooldown > 0) return;
            if (e.y > this.H - 8) return;
            const wid = this._classWeapon(e.cls, null, e.faction);
            const volley = this._gamePattern(wid, e.w, e.h, -1);
            const speed = Math.max(2.5, (Number(this._gameWeaponConfig(wid).speed) || 10) * 0.45);
            if (!this._lineOfFire(e.x, e.y - e.h * 0.45, -1, speed, prey._sx, prey._sy, prey._vx || 0, prey._vy || 0, (prey._sw || 20) * 0.4)) return;
            // Many-projectile weapons (nova, burst) wait longer, so attackers stay clearly below the defense.
            e.cooldown = (Number(this._gameWeaponConfig(wid).cooldown) || 320) * 6 * Math.max(1, volley.length / 1.5)
                + Math.random() * 1500;
            if ((demo.foeFired || 0) + volley.length > (demo.ownFired || 0) * 0.4) return;
            demo.foeFired = (demo.foeFired || 0) + volley.length;
            volley.forEach((shot) => {
                demo.shots.push(Object.assign(shot, { x: shot.x + e.x, y: shot.y + e.y, foe: true }));
            });
        });
    }

    _tickWeaponDemo(advance) {
        if (this._reduceMotion || !advance) return;
        const now = Date.now();
        if (!this._demoLastT) this._demoLastT = now;
        const dt = Math.min(48, now - this._demoLastT);
        this._demoLastT = now;
        const demo = this._ensureWeaponDemo();
        const W = this.W;
        const H = this.H;
        if (W < 40 || H < 40) return;
        const stage = this._stageRect();
        const planetX = stage.cx;
        const planetY = stage.cy;
        const planetR = Math.max(24, stage.r || 40);
        // Only open fire once hostiles are close to the rim — not across the whole stage.
        // Defenders that pushed forward also engage from further out.
        const fireRange = Math.max(planetR * 1.75, this._sortieY ? this._sortieY - planetY + planetR * 1.5 : 0);
        const speedMul = demo.speedMul || 1;
        const evadeMul = demo.evadeMul || 1;
        const dmgMul = demo.dmgMul || 1;

        const fleetNow = this._ensureOrbitFleet();
        // Rivals attack as one squadron; the next one starts shortly after this one is gone.
        if (demo.enemies.length) {
            demo.nextEnemyAt = now + Math.round(1400 / Math.max(0.7, speedMul));
        } else if (now >= demo.nextEnemyAt) {
            this._spawnDemoSquadron(demo, W, H, planetX, planetY, speedMul);
            if (fleetNow.fresh) {
                // Opening wave: the attackers are already in the fight.
                fleetNow.fresh = false;
                const top = Math.min(...demo.enemies.map((e) => e.y));
                const lift = Math.max(0, top - Math.min(H - 60, planetY + planetR * 3));
                demo.enemies.forEach((e) => { e.y -= lift; });
            } else {
                this._rollDefenders();
            }
        }

        // Impact on the planet's lower face (not center) so climbs don't slip past the sides.
        const impactY = planetY + planetR * 0.88;
        // Refresh orbit seats so every faction hull can aim from its live path.
        this._orbitPositions(planetX, planetY, planetR);
        const fleet = this._ensureOrbitFleet();
        // Fixed 60 Hz sim steps from accumulated time (rounding per draw made shots run up to 1.5x fast at 40 fps).
        demo._acc = Math.min(100, (demo._acc || 0) + dt);
        const steps = Math.floor(demo._acc / 16.67);
        demo._acc -= steps * 16.67;
        for (let s = 0; s < steps; s++) {
            // Smoothed drift per step, so guns can aim ahead.
            (fleet.ships || []).forEach((o) => {
                if (o._sx == null) return;
                this._armDefender(o);
                if (o._lx != null) {
                    o._vx = (o._vx || 0) * 0.85 + (o._sx - o._lx) / steps * 0.15;
                    o._vy = (o._vy || 0) * 0.85 + (o._sy - o._ly) / steps * 0.15;
                }
                if (s === 0) { o._nx = o._sx; o._ny = o._sy; }
                if (s === steps - 1) { o._lx = o._nx; o._ly = o._ny; }
            });
            demo.enemies.forEach((e) => { e._ox = e.x; });
            this._tickFoeFire(demo, fleet);
            demo.enemies.forEach((e) => {
                // Faction dive signatures: lockstep = straight, weave/skitter = lateral, charge = fast climb.
                const tx = e.targetX != null ? e.targetX : planetX;
                const style = (e.fp && e.fp.driftStyle) || 'steady';
                const homeLerp = style === 'lockstep' ? 0.045 : (style === 'charge' ? 0.035 : 0.02);
                e.homeX = (e.homeX != null ? e.homeX : e.x) + (tx - e.homeX) * homeLerp;
                e.strafePhase = (e.strafePhase || 0) + (e.strafeSpeed || 0.04);
                let lat = Math.sin(e.strafePhase) * (e.strafeAmp || 12);
                if (style === 'weave') lat += Math.sin(e.strafePhase * 2.1) * (e.strafeAmp || 12) * 0.45;
                else if (style === 'skitter') lat += Math.sin(e.strafePhase * 3.3) * (e.strafeAmp || 12) * 0.35;
                else if (style === 'lockstep') lat *= 0.12;
                else if (style === 'charge') lat *= 0.28;
                e.x = Math.max(planetX - W * 0.28, Math.min(planetX + W * 0.28, e.homeX + lat + (e.offX || 0)));
                e.y += e.vy || -0.5;
            });
            const foeBoxes = demo.enemies.map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h }));
            this._separate(foeBoxes, W, planetX);
            demo.enemies.forEach((e, i) => {
                e.x = foeBoxes[i].x;
                e.y = foeBoxes[i].y;
                e._vx = (e._vx || 0) * 0.85 + (e.x - e._ox) * 0.15;
            });
            demo.enemies = demo.enemies.filter((e) => {
                if (e.hp <= 0) return false;
                // Hit the planet underside — remove before they can climb past.
                return e.y > impactY;
            });

            const inbound = demo.enemies.filter((e) => {
                return e.y < planetY + fireRange && e.y > impactY
                    && Math.abs(e.x - planetX) < planetR * 1.4;
            });

            (fleet.ships || []).forEach((ship) => {
                if (ship.muzzle > 0) ship.muzzle -= 1;
                if (ship.away) return;
                ship.cooldown = (ship.cooldown || 0) - 16.67;
                if (ship.cooldown > 0) return;
                const ax = ship._sx;
                const ay = ship._sy;
                if (ax == null || ay == null) return;
                // Fire only when the straight course of the gun meets a hostile.
                const wid = ship.weapon || this._classWeapon(ship.cls, ship);
                const speed = Math.max(2.5, (Number(this._gameWeaponConfig(wid).speed) || 10) * 0.45);
                const lined = inbound.some((e) => e.y > ay + 8
                    && this._lineOfFire(ax, ay + (ship._sh || 18) * 0.45, 1, speed, e.x, e.y, e._vx || 0, e.vy || 0, e.w * 0.4));
                if (!lined) return;
                ship.weapon = wid;
                ship.cooldown = Number(this._gameWeaponConfig(wid).cooldown) || 320;
                this._emitShipShots(demo, ship, ax, ay);
            });
            demo.allies = [];

            demo.shots.forEach((sh) => {
                // Wave weapons: lateral sine around the straight course.
                if (sh.waveAmp) {
                    sh.wavePhase = (sh.wavePhase || 0) + 0.22;
                    sh.x += Math.sin(sh.wavePhase) * sh.waveAmp * 0.35;
                }
                sh.x += sh.vx;
                sh.y += sh.vy;
                sh.life -= 1;
            });
            demo.shots = demo.shots.filter((sh) => {
                if (sh.life <= 0 || sh.y < -20 || sh.y > H + 20 || sh.x < -20 || sh.x > W + 20) return false;
                if (sh.foe) {
                    // Attacker fire hits the first defender it meets: shield bubble, then hull.
                    let at = null;
                    let victim = null;
                    (fleet.ships || []).some((o) => {
                        if (o.away || o._sx == null) return false;
                        const sprite = o.kind === 'station' ? null
                            : this._orbitHullSprite(o.cls, o._sw, o._sh, this._faction, o.playerShipId);
                        at = this._demoShotContact(sh, o._sx, o._sy, o._sw || 20, o._sh || 14, sprite, false, o.shield > 0);
                        victim = o;
                        return !!at;
                    });
                    if (at) {
                        demo.scraps.push({ x: at.x, y: at.y, vx: (Math.random() - 0.5) * 2, vy: 1, life: 8, color: sh.color });
                        const soak = this._demoShieldBounce(victim, sh);
                        if (soak) return soak === 'reflected';
                        const dead = this._damageDemoShip(demo, victim, at.x, at.y, '#94a3b8');
                        // SETUP and stations only take the sparks.
                        if (dead && !this._focusShipId && victim.kind !== 'station') {
                            this._addDemoBoom(demo, victim._sx, victim._sy, victim._sw);
                            victim.down = victim.away = victim.gone = true;
                            victim._px = null;
                        }
                        return false;
                    }
                    return Math.hypot(sh.x - planetX, sh.y - planetY) >= planetR * 0.85;
                }
                // Cull shots that reach the planet disc.
                if (Math.hypot(sh.x - planetX, sh.y - planetY) < planetR * 0.85) return false;
                for (let i = 0; i < demo.enemies.length; i++) {
                    const e = demo.enemies[i];
                    if (e.hp <= 0 || (sh.hits && sh.hits.has(e))) continue;
                    const sprite = this._orbitHullSprite(e.cls || 'assault', e.w, e.h, e.faction || this._demoRivalFaction());
                    const at = this._demoShotContact(sh, e.x, e.y, e.w, e.h, sprite, true, e.shield > 0);
                    if (at) {
                        const soak = this._demoShieldBounce(e, sh);
                        if (soak) return soak === 'reflected';
                        if (this._damageDemoShip(demo, e, at.x, at.y, '#94a3b8')) this._addDemoBoom(demo, e.x, e.y, e.w);
                        if (!sh.pierce) return false;
                        (sh.hits || (sh.hits = new Set())).add(e);
                    }
                }
                return true;
            });

            demo.scraps.forEach((p) => {
                p.x += p.vx;
                p.y += p.vy;
                p.vy += 0.08;
                p.life -= 1;
            });
            demo.booms.forEach((b) => { b.age += 1; });
            demo.booms = demo.booms.filter((b) => b.age < 36);
            if (demo.scraps.length > 24) demo.scraps.length = 24;
            demo.scraps = demo.scraps.filter((p) => p.life > 0);
        }
    }

    /**
     * Where a demo shot touches a hull this step, or null. The shot is drawn from its
     * position forward along its course, so the path runs from the last position to the
     * drawn nose; only opaque sprite pixels count.
     */
    _demoShotContact(sh, cx, cy, w, h, sprite, flipped, shielded) {
        const speed = Math.hypot(sh.vx || 0, sh.vy || 0) || 1;
        const ux = (sh.vx || 0) / speed;
        const uy = (sh.vy || 0) / speed;
        const round = sh.kind === 'blob' || sh.kind === 'nova';
        const nose = round ? (sh.w || 2) / 2 : (sh.h || 4);
        const half = (sh.w || 2) / 2;
        const reach = speed + nose + half;
        const shell = shielded ? 3 : 0;
        if (Math.abs(sh.x - cx) > w / 2 + shell + reach || Math.abs(sh.y - cy) > h / 2 + shell + reach) return null;
        const mask = sprite ? this._spriteAlpha(sprite) : null;
        const left = cx - Math.floor(w / 2);
        const pixel = (x, y) => {
            const px = Math.floor(x - left);
            const py = Math.floor(flipped ? cy + Math.floor(h / 2) - y : y - cy + Math.floor(h / 2));
            if (!mask) return px >= 0 && py >= 0 && px < w && py < h;
            return px >= 0 && py >= 0 && px < mask.w && py < mask.h && mask.data[(py * mask.w + px) * 4 + 3] > 40;
        };
        const solid = (x, y) => pixel(x, y) || (shell > 0 && (pixel(x - shell, y) || pixel(x + shell, y)
            || pixel(x, y - shell) || pixel(x, y + shell)));
        for (let d = -speed; d <= nose; d += 1) {
            const x = sh.x + ux * d;
            const y = sh.y + uy * d;
            for (let k = -1; k <= 1; k++) {
                const px = x - uy * half * k;
                const py = y + ux * half * k;
                if (solid(px, py)) return { x: px, y: py };
            }
        }
        return null;
    }

    /** Pixel data of a baked hull sprite, read once. Null while it is still blank. */
    _spriteAlpha(sprite) {
        if (sprite._alpha !== undefined) return sprite._alpha;
        let mask = null;
        try {
            const data = sprite.getContext('2d').getImageData(0, 0, sprite.width, sprite.height).data;
            for (let i = 3; i < data.length; i += 4) {
                if (data[i] > 40) { mask = { data, w: sprite.width, h: sprite.height }; break; }
            }
        } catch (e) { return null; }
        if (mask) sprite._alpha = mask;
        return mask;
    }

    _drawWeaponDemo(c, accent) {
        const demo = this._weaponDemo;
        if (!demo) return;
        c.imageSmoothingEnabled = false;

        demo.enemies.forEach((e) => {
            const sprite = this._orbitHullSprite(e.cls || 'assault', e.w, e.h, e.faction || this._demoRivalFaction());
            c.save();
            c.translate(Math.round(e.x), Math.round(e.y));
            // Orbit hulls bake nose-down; divers climb +planet (−Y) so flip them nose-up.
            c.scale(1, -1);
            c.drawImage(sprite, -Math.floor(e.w / 2), -Math.floor(e.h / 2));
            c.restore();
        });

        // Allies are the orbiting faction hulls (drawn in _drawOrbitShips).
        demo.enemies.forEach((e) => {
            const sprite = this._orbitHullSprite(e.cls || 'assault', e.w, e.h, e.faction || this._demoRivalFaction());
            this._drawDemoShield(c, e.x, e.y, sprite, e, true);
        });
        this._ensureOrbitFleet().ships.forEach((o) => {
            if (o.gone || o.away || o._sx == null || o.kind === 'station') return;
            const sprite = this._orbitHullSprite(o.cls, o._sw, o._sh, this._faction, o.playerShipId);
            this._drawDemoShield(c, o._sx, o._sy, sprite, o, false);
        });

        demo.shots.forEach((sh) => {
            c.save();
            c.translate(Math.round(sh.x), Math.round(sh.y));
            c.rotate(Math.atan2(sh.vy || 1, sh.vx || 0) - Math.PI / 2);
            c.fillStyle = sh.color || accent;
            if (sh.kind === 'beam') {
                c.fillRect(-Math.floor(sh.w / 2), 0, sh.w, sh.h);
                c.globalAlpha = 0.55;
                c.fillStyle = '#fff';
                c.fillRect(-Math.max(1, Math.floor(sh.w / 4)), 0, Math.max(1, Math.floor(sh.w / 2)), Math.max(3, Math.floor(sh.h * 0.55)));
            } else if (sh.kind === 'wave') {
                c.fillRect(-Math.floor(sh.w / 2), 0, sh.w, sh.h);
                c.globalAlpha = 0.45;
                c.fillRect(-Math.floor(sh.w / 2) - 4, 2, sh.w + 8, Math.max(2, sh.h - 2));
                c.globalAlpha = 0.3;
                c.fillRect(-Math.floor(sh.w / 2) - 8, 4, sh.w + 16, Math.max(2, sh.h - 3));
            } else if (sh.kind === 'missile') {
                c.fillRect(-Math.floor(sh.w / 2), 0, sh.w, sh.h);
                c.fillStyle = '#f87171';
                c.fillRect(-1, sh.h, 2, 4);
                c.fillStyle = '#fbbf24';
                c.fillRect(-2, sh.h + 3, 4, 2);
            } else if (sh.kind === 'blob' || sh.kind === 'nova') {
                const r = Math.max(2, Math.floor(sh.w / 2));
                c.beginPath();
                c.arc(0, 0, r, 0, Math.PI * 2);
                c.fill();
                c.globalAlpha = 0.4;
                c.fillStyle = '#fff';
                c.beginPath();
                c.arc(0, 0, Math.max(1, Math.floor(r * 0.45)), 0, Math.PI * 2);
                c.fill();
            } else {
                // Pellets (spread / rapid / burst / ion / spike).
                c.fillRect(-Math.floor(sh.w / 2), 0, sh.w, sh.h);
                c.globalAlpha = 0.5;
                c.fillStyle = '#fff8d0';
                c.fillRect(-Math.max(1, Math.floor(sh.w / 2) - 1), 0, Math.max(1, sh.w - 2), Math.max(2, Math.floor(sh.h * 0.4)));
            }
            c.restore();
        });

        demo.scraps.forEach((p) => {
            c.fillStyle = p.color || accent;
            c.globalAlpha = Math.max(0.2, p.life / 18);
            c.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
            c.globalAlpha = 1;
        });
        this._drawDemoBooms(c, demo);
    }

    /** Fixed rival per host faction so demo hostiles read as one opposing fleet. */
    _demoRivalFaction() {
        return ({
            terran: 'kronax',
            kronax: 'terran',
            voidborn: 'machine',
            pirate: 'terran',
            machine: 'voidborn'
        })[this._faction] || 'pirate';
    }

    _orbitHullSprite(cls, w, h, factionId, playerShipId) {
        if (!this._orbitSpriteCache) this._orbitSpriteCache = Object.create(null);
        const fid = factionId || this._faction;
        const pid = playerShipId ? String(playerShipId) : '';
        const key = fid + '|' + (pid || cls) + '|' + w + 'x' + h;
        let sprite = this._orbitSpriteCache[key];
        if (sprite) return sprite;
        const gm = typeof graphicsManager !== 'undefined' ? graphicsManager : null;
        const loader = gm && gm.shipAssetLoader;
        const assetsReady = !!(loader && loader.isLoaded && loader.isLoaded());
        const pal = (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle)
            ? factionShipStyles.getFactionStyle(fid) : null;
        const accent = (pal && (pal.accent || pal.hull)) || '#c8a050';
        const hull = (pal && pal.hull) || accent;
        const edge = (pal && pal.edge) || '#1a2030';
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(4, w);
        canvas.height = Math.max(4, h);
        const bc = canvas.getContext('2d');
        bc.imageSmoothingEnabled = false;
        // Hangar paints nose-up with faction style. forceEnemyOrientation must NOT be
        // set on kit models — resolvePlayerFactionStyle returns null then and the hull
        // bakes as a flat grey scrap block. Flip Y after bake so stage fire stays +Y.
        let ok = false;
        let solid = 0;
        const countSolid = () => {
            let n = 0;
            try {
                const data = bc.getImageData(0, 0, canvas.width, canvas.height).data;
                for (let i = 3; i < data.length; i += 16) {
                    if (data[i] > 16) n += 1;
                }
            } catch (e) { n = 0; }
            return n;
        };
        const flipNoseDown = () => {
            try {
                const tmp = document.createElement('canvas');
                tmp.width = canvas.width;
                tmp.height = canvas.height;
                const tc = tmp.getContext('2d');
                tc.imageSmoothingEnabled = false;
                tc.translate(0, canvas.height);
                tc.scale(1, -1);
                tc.drawImage(canvas, 0, 0);
                bc.clearRect(0, 0, canvas.width, canvas.height);
                bc.drawImage(tmp, 0, 0);
            } catch (e) { /* keep upright */ }
        };
        const paintPreview = (model) => {
            if (!model || typeof shipRenderer === 'undefined' || !shipRenderer.renderShipPreview) return false;
            try {
                shipRenderer.renderShipPreview(canvas, model, 1);
                return countSolid() > 8;
            } catch (e) { return false; }
        };
        if (pid && typeof shipConfigManager !== 'undefined' && shipConfigManager.getMergedModel) {
            try {
                const model = Object.assign({}, shipConfigManager.getMergedModel(pid), {
                    id: pid,
                    faction: fid,
                    factionPreview: true
                });
                if (pid === this._focusShipId) {
                    const guns = this._kitWeaponIds();
                    model.previewSingleGun = true;
                    model.previewCoreGun = guns[0] || null;
                    model.previewWeapon2 = guns[1] || null;
                    const psm = this._profileMgr();
                    if (psm && typeof psm.startWingRows === 'function') {
                        try { model.previewWingRows = psm.startWingRows(); } catch (e) { /* ignore */ }
                    }
                }
                if (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.applyLayoutToModel) {
                    try { shipLoadoutManager.applyLayoutToModel(model, pid); } catch (e) { /* ignore */ }
                }
                ok = paintPreview(model);
                if (ok) flipNoseDown();
            } catch (err) { ok = false; }
        }
        // Escorts / rivals: renderEnemyShip keeps faction hull colours. shipRenderer
        // on resolveFactionShipVisual models washes to near-invisible mud under VOXEL.
        if (!ok) {
            const enemy = {
                x: 0, y: 0, width: canvas.width, height: canvas.height,
                type: 'spaceship',
                faction: fid,
                enemyClass: cls,
                hullSeed: 1,
                tier: cls === 'capital' ? 3 : 1,
                level: cls === 'capital' ? 5 : 1,
                skipGuns: true,
                variantSeed: 1
            };
            try {
                if (gm && gm.renderEnemyShip) {
                    gm.renderEnemyShip(bc, enemy, 1);
                    ok = countSolid() > 8;
                }
            } catch (err) { ok = false; }
        }
        solid = countSolid();
        if (solid <= 8) {
            bc.clearRect(0, 0, canvas.width, canvas.height);
            const cw = canvas.width, ch = canvas.height;
            const bw = Math.max(6, Math.floor(cw * 0.55));
            const bh = Math.max(8, Math.floor(ch * 0.72));
            const bx = Math.floor((cw - bw) / 2);
            const by = Math.floor((ch - bh) / 2);
            bc.fillStyle = edge;
            bc.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
            bc.fillStyle = hull;
            bc.fillRect(bx, by, bw, bh);
            bc.fillStyle = accent;
            bc.fillRect(bx + 1, by + Math.floor(bh * 0.35), bw - 2, Math.max(2, Math.floor(bh * 0.18)));
            bc.fillRect(bx + Math.floor(bw / 2) - 2, by + bh - 3, 4, 3);
            solid = 8;
            ok = false;
        }
        if (assetsReady && solid > 8 && ok) {
            this._orbitSpriteCache[key] = canvas;
        } else {
            this._bindAssetReady();
        }
        return canvas;
    }

    _drawOrbitRings(c, accent, cx, cy, r) {
        c.save();
        c.strokeStyle = accent;
        c.lineWidth = 1;
        // One soft lane — multi-ring stacks competed with planetary rings / atmosphere.
        c.globalAlpha = 0.14;
        c.beginPath();
        c.ellipse(cx, cy, r * 1.42, r * 1.42 * 0.56, -0.18, 0, Math.PI * 2);
        c.stroke();
        c.restore();
    }

    _ensureOrbitFleet() {
        const focusKey = this._focusShipId || '';
        if (this._orbitFleet
            && this._orbitFleet.faction === this._faction
            && this._orbitFleet.focus === focusKey) return this._orbitFleet;
        if (this._orbitFleet && this._orbitFleet.faction === this._faction && focusKey && this._orbitFleet.focus) {
            // Profile switch inside SETUP: no new ships, only the YOU marker (and so the camera) moves to that hull's ship.
            const fl = this._orbitFleet;
            const tgt = fl.ships.find((x) => x.playerShipId === focusKey);
            if (tgt) fl.ships.forEach((x) => { x.isFocus = (x === tgt); });
            fl.focus = focusKey;
            this._orbitSpriteCache = null;   // kit guns show on the YOU hull only: repaint sprites, same ships
            return fl;
        }
        const fss = typeof factionShipStyles !== 'undefined' ? factionShipStyles : null;
        const ratingSpeed = this._statMul('speed');
        const mk = (cls, i, opts) => {
            const o = opts || {};
            const disp = o.disp || (fss && fss.displaySizeForClass
                ? fss.displaySizeForClass(cls)
                : { width: 36 + i * 12, height: 28 + i * 8 });
            const pid = o.playerShipId || null;
            const fp = (typeof flightProfiles !== 'undefined' && flightProfiles.resolveFire)
                ? flightProfiles.resolveFire(this._faction, cls, pid)
                : ((typeof flightProfiles !== 'undefined' && flightProfiles.resolve)
                    ? flightProfiles.resolve(this._faction, cls)
                    : { speedMul: 1, wobbleAmp: 0.2, wobbleFreq: 0.8, formationTightness: 0.7, fireStyle: 'volley' });
            const base = o.baseSpeed != null ? o.baseSpeed : (0.00034 + i * 0.00004);
            const tempo = base * ratingSpeed * fp.speedMul;
            const seat = {
                kind: 'ship',
                cls,
                playerShipId: pid,
                orbit: o.orbit != null ? o.orbit : (1.22 + i * 0.08),
                speed: (i % 2 === 0 ? 1 : -1) * tempo * (o.tempoMul || 1),
                phase: o.phase != null ? o.phase : (i * 1.1),
                tilt: o.tilt != null ? o.tilt : (0.46 + (i % 3) * 0.05),
                sizeMul: o.sizeMul != null ? o.sizeMul : 1.35,
                baseW: disp.width,
                baseH: disp.height,
                fp,
                weapon: null,
                cooldown: 40 + i * 55 + Math.floor(Math.random() * 60),
                muzzle: 0,
                aimDirX: 0,
                aimDirY: 1,
                isFocus: !!o.isFocus
            };
            seat.weapon = this._classWeapon(cls, seat);
            return seat;
        };
        let ships;
        if (this._focusShipId) {
            // SETUP: one ship per start hull, all on stage at once. Picking a profile only moves the YOU marker
            // and the camera to that hull's ship; the ships themselves are never swapped.
            const psm = this._profileMgr();
            const hulls = (psm && psm.startShips) ? psm.startShips() : [this._focusShipId];
            const roles = { player_scrap: 'scout', player_interceptor: 'assault', player_heavy: 'heavy', player_assault: 'elite' };
            ships = hulls.map((hid, i) => {
                // Real hull footprint (the size shown in the inventory), so scrap / interceptor / heavy / assault differ.
                const mm = (typeof shipConfigManager !== 'undefined' && shipConfigManager.getMergedModel)
                    ? shipConfigManager.getMergedModel(hid) : null;
                return mk(roles[hid] || 'assault', i, {
                    playerShipId: hid,
                    disp: { width: Math.max(8, Number(mm && mm.width) || 28), height: Math.max(8, Number(mm && mm.height) || 22) },
                    orbit: 1.38 + i * 0.03,
                    tilt: 0.52,
                    sizeMul: 1.2,
                    baseSpeed: 0.00018,
                    phase: Math.PI * 0.55 + i * 1.57,
                    isFocus: hid === this._focusShipId
                });
            });
            ships.uniform = true;
        } else {
            // Faction homeworld: the hulls the start profiles fly, in this faction's colours. Class sizes keep
            // them readable; heavy / assault additionally appear as the capital guard of a full wing of five.
            const psm = this._profileMgr();
            const hulls = (psm && psm.startShips) ? psm.startShips()
                : ['player_scrap', 'player_interceptor', 'player_heavy', 'player_assault'];
            const roles = { player_scrap: 'scout', player_interceptor: 'assault', player_heavy: 'heavy', player_assault: 'elite' };
            const wing = hulls.concat(hulls.slice(-1));
            ships = wing.map((hid, i) => {
                const cls = i === wing.length - 1 ? 'capital' : (roles[hid] || 'assault');
                return mk(cls, i, {
                    playerShipId: hid,
                    orbit: cls === 'capital' ? 1.48 : (1.22 + i * 0.08),
                    sizeMul: cls === 'capital' ? 1.85 : 1.35,
                    baseSpeed: cls === 'capital' ? 0.00022 : undefined,
                    tilt: cls === 'capital' ? 0.42 : undefined,
                    phase: (i / wing.length) * Math.PI * 2 + i * 0.55
                });
            });
        }
        this._orbitFleet = { faction: this._faction, focus: focusKey, ships, uniform: !!ships.uniform };
        return this._orbitFleet;
    }

    _orbitPositions(cx, cy, r) {
        const fleet = this._ensureOrbitFleet();
        const uni = !!fleet.uniform;
        const t = this._reduceMotion ? 0 : Date.now();
        // Stage defense: own fleet must read clearly against the dark grid.
        const scale = Math.max(0.85, Math.min(1.25, (r * 0.55) / 48));
        const n = fleet.ships.length || 1;
        const out = fleet.ships.map((s, i) => {
            // Stage parade uses a mild slice of combat flightProfiles — raw combat
            // wobbleAmp (esp. voidborn/pirate) made ships thrash off-screen.
            const fp = s.fp || {};
            const tight = Math.max(0.35, Math.min(1, Number(fp.formationTightness != null ? fp.formationTightness : 0.7)));
            const wobble = Math.min(0.28, Number(fp.wobbleAmp != null ? fp.wobbleAmp : 0.2) * 0.4);
            const freq = Math.min(1.1, Number(fp.wobbleFreq != null ? fp.wobbleFreq : 0.8));
            const evade = Math.min(1.25, Number(fp.evasionFreqMul != null ? fp.evasionFreqMul : 1));
            const spd = Math.min(1.2, Math.max(0.7, Number(fp.speedMul != null ? fp.speedMul : 1)));
            const style = fp.driftStyle || 'steady';
            const lane = (i - (n - 1) / 2) / Math.max(1, n - 1);
            // SETUP camera zooms the YOU hull — keep wingmen in a tight parade lane.
            const isF = s.isFocus && !uni;
            const laneSpread = uni ? 2.1 : isF ? 0.06 : (this._focusShipId
                ? (0.14 + (1 - tight) * 0.12)
                : (0.32 + (1 - tight) * 0.45));
            const baseX = cx + lane * r * laneSpread;
            const baseY = cy + r * (uni ? (0.66 + (i % 2) * 0.16) : isF
                ? 0.78
                : (this._focusShipId
                    ? (0.70 + (i % 3) * 0.04)
                    : (0.58 + (i % 3) * (0.08 + (1 - tight) * 0.05))));
            let strafeAmp = r * (isF ? 0.12 : 0.08) * (0.5 + wobble);
            let surgeAmp = r * (isF ? 0.06 : 0.05) * (0.55 + wobble * 0.8);
            let strafeHz = (0.0008 + i * 0.0001) * freq * evade * (0.75 + spd * 0.3);
            let surgeHz = (0.0006 + i * 0.00008) * freq * (0.8 + spd * 0.25);
            if (style === 'charge') {
                surgeAmp *= 1.35; strafeAmp *= 0.4; surgeHz *= 1.2;
            } else if (style === 'weave') {
                strafeAmp *= 1.25; surgeAmp *= 1.1; strafeHz *= 1.15;
            } else if (style === 'skitter') {
                strafeAmp *= 1.15; strafeHz *= 1.3; surgeHz *= 1.2;
            } else if (style === 'lockstep') {
                strafeAmp *= 0.2; surgeAmp *= 0.25; strafeHz *= 0.45; surgeHz *= 0.5;
            }
            strafeAmp = Math.min(strafeAmp, r * (isF ? 0.16 : 0.11));
            surgeAmp = Math.min(surgeAmp, r * (isF ? 0.08 : 0.06));
            if (uni) {
                // SETUP parade: clear, lively sway so every hull visibly flies (neighbours stay apart via their phases).
                strafeAmp = r * 0.15; surgeAmp = r * 0.09;
                // Tempo follows the hull's speed stat (scrap/assault 3.5 = baseline, interceptor 6 is fastest, heavy 2.5 slowest).
                const cfg = (s.playerShipId && typeof shipConfigManager !== 'undefined' && shipConfigManager.getConfig)
                    ? shipConfigManager.getConfig(s.playerShipId) : null;
                const sm = Math.max(0.4, Math.min(2.2, (Number(cfg && cfg.speed) || 3.5) / 3.5));
                strafeHz = 0.0018 * sm; surgeHz = 0.0013 * sm;
                strafeAmp *= Math.min(1.3, 0.8 + sm * 0.25);
            }
            let strafe = this._reduceMotion ? 0
                : Math.sin(t * strafeHz + s.phase) * strafeAmp;
            let surge = this._reduceMotion ? 0
                : Math.sin(t * surgeHz + s.phase * 1.3) * surgeAmp;
            if (!this._reduceMotion && style === 'weave') {
                strafe += Math.sin(t * strafeHz * 2.0 + s.phase) * strafeAmp * 0.22;
            } else if (!this._reduceMotion && style === 'skitter') {
                strafe += Math.sin(t * strafeHz * 2.6 + s.phase * 0.7) * strafeAmp * 0.18;
            }
            const sx = baseX + strafe;
            const sy = baseY + surge;
            const mul = scale * (s.sizeMul || 1) * (uni || this._focusShipId ? 1 : 0.6);
            const w = uni ? Math.max(8, Math.round(s.baseW * mul)) : Math.max(isF ? 42 : 14, Math.round(s.baseW * mul));
            const h = uni ? Math.max(8, Math.round(s.baseH * mul)) : Math.max(isF ? 32 : 11, Math.round(s.baseH * mul));
            // Always in front of the disc — no orbit flip behind the planet.
            s._front = true;
            s._baseX = baseX;
            s._baseY = baseY;
            s._sx = sx;
            s._sy = sy;
            s._sw = w;
            s._sh = h;
            return {
                kind: s.kind || 'ship',
                cls: s.cls,
                ship: s,
                sx: Math.round(sx),
                sy: Math.round(sy),
                w, h,
                front: true,
                muzzle: s.muzzle || 0,
                alpha: 1
            };
        });
        if (!uni && !this._focusShipId && !this._reduceMotion) {
            // First frame: the line-up of the first wave is already decided, nobody has to leave.
            const fleet = this._ensureOrbitFleet();
            if (!fleet.rolled) { this._rollDefenders(); fleet.rolled = fleet.fresh = true; }
        }
        if (!uni && !this._focusShipId && !this._reduceMotion) this._applySortie(out, cx, cy, r);
        // SETUP: soft spacing so wingmen stay near YOU (not shoved off-camera).
        const foc = uni ? null : out.find((o) => o.ship.isFocus);
        if (foc) {
            const minD = Math.max(foc.w, foc.h) * 1.15 + r * 0.08;
            out.forEach((o) => {
                if (o === foc) return;
                let dx = o.sx - foc.sx;
                let dy = o.sy - foc.sy;
                let d = Math.hypot(dx, dy);
                if (d >= minD) return;
                if (d < 1) { dx = 1; dy = -0.4; d = Math.hypot(dx, dy); }
                o.sx = Math.round(foc.sx + dx / d * minD);
                o.sy = Math.round(foc.sy + dy / d * minD);
                o.ship._sx = o.sx;
                o.ship._sy = o.sy;
            });
        }
        return out;
    }

    _drawOrbitShips(c, orbit, front) {
        if (!orbit || !orbit.length) return;
        const pal = (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle)
            ? factionShipStyles.getFactionStyle(this._faction) : null;
        const accent = (pal && (pal.accent || pal.hull)) || '#c8a050';
        const hull = (pal && pal.hull) || '#6a5a40';
        const edge = (pal && pal.edge) || '#2a2418';
        orbit.forEach((s) => {
            if (!!s.front !== !!front || (s.ship && s.ship.gone)) return;
            c.save();
            c.globalAlpha = s.alpha;
            c.imageSmoothingEnabled = false;
            c.translate(s.sx, s.sy);
            if (s.kind === 'station') {
                this._drawOrbitStation(c, s.w, s.h, hull, edge, accent);
            } else {
                // Stay upright — fire without yawing; only strafe / surge in position.
                const ship = s.ship;
                if (ship && ship.isFocus) this._drawYouMarker(c, s, accent);
                const sprite = this._orbitHullSprite(
                    s.cls, s.w, s.h, this._faction, ship && ship.playerShipId
                );
                const ox = -Math.floor(s.w / 2);
                const oy = -Math.floor(s.h / 2);
                // Sprite canvas stays alpha-cleared — never fill a solid AABB behind it.
                c.drawImage(sprite, ox, oy);
                if (ship && ship.muzzle > 0) {
                    c.globalAlpha = Math.min(1, ship.muzzle / 8);
                    c.fillStyle = '#fff6c8';
                    c.fillRect(-2, Math.floor(s.h / 2) - 1, 4, 5);
                    c.fillStyle = accent;
                    c.fillRect(-1, Math.floor(s.h / 2) + 2, 2, 4);
                }
            }
            c.restore();
        });
    }

    /** Mark the SETUP kit hull as the craft you play (glow + ring + YOU). */
    _drawYouMarker(c, s, accent) {
        // Selection = a soft pulsing glow around the hull (no ring, brackets or dashes).
        const rr = Math.max(s.w, s.h) * 0.8;
        const pulse = this._reduceMotion ? 0.7
            : (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(Date.now() / 700)));
        c.save();
        c.globalCompositeOperation = 'lighter';
        const g = c.createRadialGradient(0, 0, rr * 0.15, 0, 0, rr * 1.7);
        g.addColorStop(0, accent + '30');
        g.addColorStop(0.5, accent + '12');
        g.addColorStop(1, accent + '00');
        c.globalAlpha = 0.5 + 0.35 * pulse;
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, rr * 1.7, 0, Math.PI * 2);
        c.fill();
        c.globalCompositeOperation = 'source-over';
        const labelY = -rr * 0.95 - 14;
        c.font = 'bold 15px monospace';
        c.textAlign = 'center';
        c.textBaseline = 'bottom';
        c.lineWidth = 4;
        c.strokeStyle = '#050508';
        const hid = s.ship && s.ship.playerShipId;
        const cfg = (hid && typeof shipConfigManager !== 'undefined' && shipConfigManager.getConfig) ? shipConfigManager.getConfig(hid) : null;
        const label = hid ? String((cfg && cfg.name) || hid).replace(/^player_/, '').replace(/_/g, ' ').toUpperCase() : 'YOU';
        c.strokeText(label, 0, labelY);
        c.fillStyle = accent;
        c.fillText(label, 0, labelY);
        // Coarse pixel marker under the label: a stepped, down-pointing wedge (3 rows of 4px blocks) with a dark outline.
        const B = 4, my = labelY + 4;
        const rows = [5, 3, 1];
        c.fillStyle = '#050508';
        rows.forEach((n, i) => c.fillRect(-n * B / 2 - 1, my + i * B - 1, n * B + 2, B + 2));
        c.fillStyle = accent;
        rows.forEach((n, i) => c.fillRect(-n * B / 2, my + i * B, n * B, B));
        c.restore();
    }

    /** Pixel outpost / orbital station in the active faction's hull colors. */
    _drawOrbitStation(c, w, h, hull, edge, accent) {
        const bw = Math.max(12, Math.round(w));
        const bh = Math.max(10, Math.round(h));
        const x = -Math.floor(bw / 2);
        const y = -Math.floor(bh / 2);
        const cx = 0;
        // Core spire
        c.fillStyle = edge;
        c.fillRect(x + Math.floor(bw * 0.38), y, Math.max(4, Math.floor(bw * 0.24)), bh);
        // Docking collar
        c.fillStyle = hull;
        c.fillRect(x, y + Math.floor(bh * 0.36), bw, Math.max(4, Math.floor(bh * 0.28)));
        // Upper / lower hubs
        c.fillStyle = edge;
        c.fillRect(x + Math.floor(bw * 0.28), y + Math.floor(bh * 0.08), Math.floor(bw * 0.44), Math.max(3, Math.floor(bh * 0.14)));
        c.fillRect(x + Math.floor(bw * 0.28), y + Math.floor(bh * 0.78), Math.floor(bw * 0.44), Math.max(3, Math.floor(bh * 0.14)));
        // Side pods
        c.fillStyle = hull;
        c.fillRect(x, y + Math.floor(bh * 0.42), Math.max(3, Math.floor(bw * 0.16)), Math.max(3, Math.floor(bh * 0.16)));
        c.fillRect(x + bw - Math.max(3, Math.floor(bw * 0.16)), y + Math.floor(bh * 0.42), Math.max(3, Math.floor(bw * 0.16)), Math.max(3, Math.floor(bh * 0.16)));
        // Beacon (static — pulsing Date.now() every orbit draw was free lag)
        c.fillStyle = accent;
        c.fillRect(cx - 2, y + Math.floor(bh * 0.02), 4, 4);
    }

    /**
     * Where the disc + glow are drawn: anchored on the actual emblem
     * element (.profile-faction-preview-emblem) when present, so it always
     * tracks the real on-screen logo regardless of how the surrounding
     * flex layout (emblem + text, grouped and centered as a block)
     * distributes the card's height — guessing that split from
     * container-height-minus-text-height drifted from the emblem's real
     * position whenever the group wasn't top-anchored, reading as
     * "Atmosphäre nicht zum Planeten/Logo zentriert". Falls back to the
     * old top-anchored heuristic when there's no emblem to measure against
     * (e.g. launch-cutscene's bare canvas). Single source of truth for
     * cx/cy/r so the glow and the disc can't end up using different
     * bounds.
     *
     * Deliberately offset LEFT_OFFSET to the left of the emblem's own
     * center, not behind it: a planet directly behind the crest just reads
     * as a glow outline around the icon, whereas peeking out from beside
     * it reads as its own background object — "positioniere die nicht
     * hinter dem Wappen sondern etwas links davon".
     *
     * The radius is then capped (_fitRadius) so the atmosphere's outer
     * ring (r * GLOW_OUTER) never runs into the stage edge, with a real
     * dark margin (EDGE_MARGIN) instead of touching it exactly — see
     * _fitRadius for why a mathematically-zero edge still read as the glow
     * washing into the card border.
     */
    _stageRect() {
        if (this._layout === 'stage') {
            if (this._stageCache
                && this._stageCache.w === this.W
                && this._stageCache.h === this.H) {
                return this._stageCache;
            }
            const size = Math.min(this.W, this.H);
            const cx = this.W * 0.5;
            // Larger disc, seated higher — lower half stays clear for the defense fleet.
            const cy = this.H * 0.30;
            const desired = size * 0.58;
            // Softer top fit so a bigger/higher planet isn't crushed by glow margin.
            const room = Math.min(cx, this.W - cx, cy + desired * 0.18, this.H - cy) * 0.94;
            const r = Math.min(desired, room / 1.55);
            this._stageCache = { x: 0, y: 0, w: this.W, h: this.H, cx: cx, cy: cy, r: r };
            return this._stageCache;
        }
        const emblemEl = this._container && this._container.querySelector
            ? this._container.querySelector('.profile-faction-preview-emblem')
            : null;
        if (emblemEl && this._container) {
            // offsetLeft/offsetTop are pre-CSS-transform layout pixels, same
            // coordinate space as parent.clientWidth/Height (what this.W/H
            // and every draw() coordinate already use). getBoundingClientRect()
            // was tried here first, but it reports POST-transform on-screen
            // pixels — the whole game renders inside a scaled viewport-fit
            // wrapper (screen-frame.css) — and converting back with a
            // measured scale factor still drifted under real page scales,
            // reported as "Glow ist nicht zentriert am Planeten". Walking the
            // offsetParent chain instead never leaves layout-pixel space, so
            // there's no scale factor to get wrong.
            let x = 0, y = 0, node = emblemEl, reached = false;
            while (node) {
                x += node.offsetLeft || 0;
                y += node.offsetTop || 0;
                node = node.offsetParent;
                if (node === this._container) { reached = true; break; }
            }
            const ew = emblemEl.offsetWidth;
            const eh = emblemEl.offsetHeight;
            if (reached && (ew > 0 || eh > 0)) {
                const size = Math.max(ew, eh);
                const cx = (x + ew * 0.5) - size * HeroPlanetBackdrop.LEFT_OFFSET;
                const cy = y + eh * 0.5;
                // Bigger than the emblem itself: dominates the card as a hero visual.
                const r = this._fitRadius(cx, cy, size * HeroPlanetBackdrop.DISC_SCALE);
                return { x: 0, y: 0, w: this.W, h: this.H, cx: cx, cy: cy, r: r };
            }
        }
        const textEl = this._container && this._container.querySelector
            ? this._container.querySelector('.profile-faction-preview-text')
            : null;
        const textH = textEl ? textEl.offsetHeight : 0;
        const h = Math.max(this.H * 0.4, this.H - textH);
        const w = this.W;
        const size = Math.min(w, h);
        const cx = w * 0.5 - size * HeroPlanetBackdrop.LEFT_OFFSET;
        const cy = h * 0.5;
        // Bigger than the in-game globes: dominates the card as a hero visual.
        const r = this._fitRadius(cx, cy, size * HeroPlanetBackdrop.DISC_SCALE);
        return { x: 0, y: 0, w: w, h: h, cx: cx, cy: cy, r: r };
    }

    /**
     * Shrinks `desired` (the disc radius) only as far as needed so the
     * atmosphere ring around it (desired * GLOW_OUTER) still fits inside
     * this.W/this.H with a visible dark margin, while never growing it
     * past `desired` — a small/centered emblem keeps its full hero size,
     * only a cramped or off-center one gets reined in.
     *
     * The raw mathematical fit (room / GLOW_OUTER) puts the gradient's
     * zero-alpha point exactly on the stage edge — zero in theory, but the
     * gradient interpolates linearly in radius, not in perceived
     * brightness, so the pixels right next to that edge are still clearly
     * lit, reading as the glow washing straight into the card border (and,
     * on a card whose nearest edge sits just under the faction-tab row,
     * into the tabs above it) — reported as "der helle Bereich um den
     * Planeten" still touching the frame after the first fit pass.
     * EDGE_MARGIN reserves a slice of that room as an actually-dark buffer.
     */
    _fitRadius(cx, cy, desired) {
        if (!(desired > 0)) return desired;
        const room = Math.min(cx, this.W - cx, cy, this.H - cy) * HeroPlanetBackdrop.EDGE_MARGIN;
        if (!(room > 0)) return desired;
        return Math.min(desired, room / HeroPlanetBackdrop.GLOW_OUTER);
    }
}
HeroPlanetBackdrop.DISC_SCALE = 1.05;
// Raising this (to try to reserve more room for the widened halo, see apply-rings.js) made the
// top/bottom clipping WORSE, not better, which means the model behind that reasoning is wrong
// somewhere this file can't see cleanly (probably an interaction with DISC_SCALE/the emblem's own
// measured size that isn't as simple as "bigger GLOW_OUTER always shrinks r"). Left at the
// original value; the halo's own width was dialed back in apply-rings.js instead, which is the
// variable that's actually under direct control here.
HeroPlanetBackdrop.GLOW_OUTER = 1.9;
HeroPlanetBackdrop.EDGE_MARGIN = 0.82;
HeroPlanetBackdrop.LEFT_OFFSET = 0.55;
// Near-camera faction crests: ax/ay are canvas fractions; scale is relative to min(W,H).
// Positions sit near edges so the Wappen reads cropped ("leicht angeschnitten").
// Crest lives in the HTML label (top-left + faction name) — no canvas watermarks.
HeroPlanetBackdrop.FOREGROUND_CRESTS = {
    terran: [],
    kronax: [],
    voidborn: [],
    pirate: [],
    machine: []
};
