"use strict";

/**
 * Game events light up the screen bezel.
 * The normal map is derived from whatever art the bezel currently shows (faction art or a custom bezel):
 * Height = chamfered shapes of the art + brightness, one map cell per art pixel so it lies exactly on the art. An art relief filter remains independent of flashes and reflected bloom.
 * The light is blended as relief: edges facing it get brighter, edges facing away darker.
 *
 * vfBezelLight.flash(clientX, clientY, '#ffaa44', { power, radius, ms })
 * vfBezelLight.test()              four coloured flashes, one per side
 * vfBezelLight.normalMapDataUrl()  the current normal map as PNG (Promise)
 */
(function () {
    const MAX_LIGHTS = 8;
    const FRAME_MS = 50;      // light updates per frame time: 20/s is enough for a flash
    const lights = [];
    let map = null;            // { key, w, h, left, top, idx, nx, ny, nz, alpha, img, ctx, canvas }
    let building = false;
    let raf = 0;
    let last = 0;
    let lastSourceAt = 0;
    const artCache = new Map();
    const bloomSampleCanvas = document.createElement('canvas');
    bloomSampleCanvas.width = 256;
    bloomSampleCanvas.height = 144;
    const bloomSampleCtx = bloomSampleCanvas.getContext('2d', { willReadFrequently: true });
    let showNormals = false;    // dev view: the normal map itself instead of the lighting
    // Percent values set in the remote (FX tab); 0 switches that part off.
    const KEY = "vf-bezel-light";
    const settings = { strength: 100, range: 100, duration: 100, explosion: 100, shot: 100, hit: 100, depth: 100, relief: 70, cut: 60, lip: 0, bloomStrength: 100, bloomRange: 100, shadow: 100, glare: 100 };
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || "null");
        Object.keys(settings).forEach((k) => { if (saved && Number.isFinite(saved[k])) settings[k] = saved[k]; });
    } catch (e) { /* defaults */ }

    /** A switch of the remote (index.html vfBezelVis). */
    const vis = (key) => !window.vfBezelVis || window.vfBezelVis.get(key);
    // Only PERFORMANCE MODE stops the monitor light. HEAVY FX (off by default) concerns the screen filters.
    const perfOff = () => document.documentElement.hasAttribute("data-vf-performance");
    /** Continuous light (picture on the glass or faction glow) is wanted; it does not need the BLOOM screen effect. */
    const ambientOn = () => !perfOff() && vis('light') && settings.bloomStrength > 0 && (vis('mscreen') || vis('mglow'));
    let movingSource = false;   // a canvas lights the frame: keep the frame loop running
    let paintedKey = '', paintedMap = null;
    // The picture changes every frame; the reflection follows it softly (no flicker), one held source per edge slot.
    const held = new Array(32).fill(null);
    function follow(best) {
        const out = [];
        for (let i = 0; i < held.length; i++) {
            const t = best[i];
            let h = held[i];
            if (t) {
                if (!h) h = held[i] = Object.assign({}, t, { p: 0, c: t.c.slice() });
                const k = 0.12;
                h.x += (t.x - h.x) * k; h.y += (t.y - h.y) * k; h.r += (t.r - h.r) * k; h.p += (t.p - h.p) * k;
                h.c = h.c.map((v, j) => v + (t.c[j] - v) * k);
            } else if (h) {
                h.p *= 0.93;
                if (h.p < 0.02) h = held[i] = null;
            }
            if (h) out.push(Object.assign({}, h, { c: h.c.map(Math.round) }));
        }
        return out;
    }

    // Geometry is measured rarely (it forces style + layout): cached, dropped when the frame resizes / restyles / once a second.
    let geo = null, geoAt = 0;
    const dirty = () => { geo = null; };
    window.addEventListener("resize", dirty);
    (function watch() {
        const bz = document.getElementById("vf-bezel");
        if (!bz) { setTimeout(watch, 500); return; }
        try {
            new MutationObserver(dirty).observe(bz, { attributes: true, attributeFilter: ["style", "class", "data-faction", "data-bz-out", "data-vf-cut"] });
            const fr = bz.querySelector(".vf-fr");
            if (fr && window.ResizeObserver) new ResizeObserver(dirty).observe(fr);
        } catch (e) { /* polling below still refreshes it */ }
    })();
    /** The frame image shown right now. Animated: from the running CSS animation's clock (no style recalc), else the static art. */
    function curUrl(g) {
        const A = window.vfBezelAnim;
        if (A && A.urls && A.urls.length > 1 && document.getAnimations) {
            const an = document.getAnimations().find((a) => a.animationName === "vf-bz-custom");
            if (an && an.currentTime != null) {
                const ms = A.ms || 1000;
                // The light follows four poses of the loop, not every frame: one light map each is a lot of memory and work.
                const step = Math.max(1, Math.ceil(A.urls.length / 4));
                const k = Math.floor((Math.floor(((Number(an.currentTime) % ms) / ms) * A.urls.length) % A.urls.length) / step) * step;
                return A.urls[k] || A.urls[0];
            }
        }
        return g.still;
    }
    function frameInfo() {
        const now = performance.now();
        if (!geo || now - geoAt > 1000) { geo = measure(); geoAt = now; }
        if (!geo) return null;
        return Object.assign({}, geo, { url: curUrl(geo) });
    }
    function measure() {
        const bz = document.getElementById("vf-bezel");
        const fr = bz && bz.querySelector(".vf-fr");
        if (!fr) return null;
        const r = fr.getBoundingClientRect();
        if (r.width < 40 || r.height < 40) return null;
        const cs = getComputedStyle(fr, "::after");
        const url = /url\(["']?(.*?)["']?\)/.exec(cs.borderImageSource || "");
        const scale = r.width / (fr.offsetWidth || r.width);
        const px = (v) => parseFloat(v) || 0;
        const sides = (value, factor = 1) => {
            const values = value.trim().split(/\s+/).map(parseFloat).filter(Number.isFinite);
            const [t = 0, right = t, bottom = t, left = right] = values;
            return { t: t * factor, r: right * factor, b: bottom * factor, l: left * factor };
        };
        const b = sides(cs.borderImageWidth, scale);
        const sl = sides(cs.borderImageSlice);
        const rim = Math.max(8, b.t, b.r, b.b, b.l);
        const inset = Math.max(0, px(cs.top) * scale);
        const band = { ...b };
        if (bz.hasAttribute("data-bz-band")) {
            for (const [side, axis] of [["t", "t"], ["r", "h"], ["b", "b"], ["l", "h"]]) {
                const cut = px(cs.getPropertyValue("--fr-cut-" + axis));
                if (cut > 0) band[side] = b[side] * px(cs.getPropertyValue("--fr-bk-" + axis)) / cut;
            }
        }
        const box = { l: px(cs.left), t: px(cs.top), w: px(cs.width) || fr.offsetWidth, h: px(cs.height) || fr.offsetHeight };
        // The top bar has its own tiled strip under the rim, taller than the rim itself.
        const bar = getComputedStyle(bz, "::before");
        const showStrip = bar.content !== "none" && bar.display !== "none";
        const strip = showStrip && /url\(["']?(.*?)["']?\)/.exec(bar.backgroundImage || "");
        const stripH = showStrip ? (parseFloat(bar.height) || 0) * scale : 0;
        const still = (url ? url[1] : "");
        return { repeat: /^repeat/.test(cs.borderImageRepeat || ""), fr, strip: strip ? strip[1] : "", stripH, rect: r, still, url: still, rim, inset, scale, b, sl, band, box };
    }

    function loadArt(url) {
        if (!url) return Promise.resolve(null);
        if (!artCache.has(url)) {
            if (artCache.size >= 80) artCache.delete(artCache.keys().next().value);
            artCache.set(url, new Promise((resolve) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => resolve(null);
                img.src = url;
            }));
        }
        return artCache.get(url);
    }

    /** The rim as the browser draws it: 9-slice with per side thickness T R B L and slice sT sR sB sL, edges repeated. */
    function drawRim(g, art, w, h, T, R, B, L, sT, sR, sB, sL, repeat) {
        const iw = art ? art.naturalWidth || art.width : 0;
        const ih = art ? art.naturalHeight || art.height : 0;
        if (!iw || !ih) {
            g.strokeStyle = "#888";
            g.lineWidth = Math.max(T, R, B, L);
            const t = g.lineWidth;
            g.strokeRect(t / 2, t / 2, w - t, h - t);
            return;
        }
        sT = Math.min(sT, ih / 2); sB = Math.min(sB, ih / 2); sL = Math.min(sL, iw / 2); sR = Math.min(sR, iw / 2);
        // CSS scales all destination widths together if the corner pairs would overlap.
        const fit = Math.min(1, w / (L + R || 1), h / (T + B || 1));
        T *= fit; R *= fit; B *= fit; L *= fit;
        const mw = iw - sL - sR;
        const mh = ih - sT - sB;
        const d = (sx, sy, sw, sh, x, y, dw, dh) => { if (sw > 0 && sh > 0 && dw > 0 && dh > 0) g.drawImage(art, sx, sy, sw, sh, x, y, dw, dh); };
        const run = (from, len, tile, put) => {
            if (repeat) {       // CSS "repeat": natural size, one tile centred, the ends cut off
                const size = Math.max(1, tile);
                g.save();
                g.beginPath();
                g.rect(0, 0, w, h);
                g.clip();
                const first = from + (len - size) / 2;
                for (let x = first - Math.ceil((first - from) / size) * size; x < from + len; x += size) put(x, size + 0.5);
                g.restore();
                return;
            }
            const n = Math.max(1, Math.round(len / Math.max(1, tile)));
            for (let i = 0; i < n; i++) put(from + (len * i) / n, len / n + 0.5);
        };
        run(L, w - L - R, mw * T / Math.max(1, sT), (x, dw) => d(sL, 0, mw, sT, x, 0, dw, T));
        run(L, w - L - R, mw * B / Math.max(1, sB), (x, dw) => d(sL, ih - sB, mw, sB, x, h - B, dw, B));
        run(T, h - T - B, mh * L / Math.max(1, sL), (y, dh) => d(0, sT, sL, mh, 0, y, L, dh));
        run(T, h - T - B, mh * R / Math.max(1, sR), (y, dh) => d(iw - sR, sT, sR, mh, w - R, y, R, dh));
        d(0, 0, sL, sT, 0, 0, L, T);
        d(iw - sR, 0, sR, sT, w - R, 0, R, T);
        d(0, ih - sB, sL, sB, 0, h - B, L, B);
        d(iw - sR, ih - sB, sR, sB, w - R, h - B, R, B);
    }

    // ---- pure computation: no DOM, no closures over the page, so it can run in a worker --------------------------------
    function computeMap(job) {
        const { w, h, tL, tR, tB, top, slope } = job;
        const data = new Uint8ClampedArray(job.data);
        const inBand = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !(x >= tL && x < w - tR && y >= top && y < h - tB);
        const lum = new Float32Array(w * h);
        const dist = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) {
            const o = i * 4;
            lum[i] = (data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11) / 255;
            dist[i] = data[o + 3] > 20 && lum[i] > 0.14 ? 99 : 0;   // lit parts of the art stand out of the dark plate
        }
        // Distance of every shape pixel to the shape's edge (two chamfer passes) -> rounded domes.
        const near = (i, x, y, cost) => { if (x >= 0 && y >= 0 && x < w && y < h && dist[y * w + x] + cost < dist[i]) dist[i] = dist[y * w + x] + cost; };
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; near(i, x - 1, y, 1); near(i, x, y - 1, 1); near(i, x - 1, y - 1, 1.4); near(i, x + 1, y - 1, 1.4); }
        for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; near(i, x + 1, y, 1); near(i, x, y + 1, 1); near(i, x + 1, y + 1, 1.4); near(i, x - 1, y + 1, 1.4); }
        const idxA = [];
        const height = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (!inBand(x, y)) continue;
                const i = y * w + x;
                height[i] = 2 * Math.min(dist[i], 3) + 6 * lum[i];
                if (data[i * 4 + 3] > 20) idxA.push(i);
            }
        }
        const raw = height.slice();
        for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
                const i = y * w + x;
                if (!inBand(x, y)) continue;
                height[i] = (4 * raw[i] + 2 * (raw[i - 1] + raw[i + 1] + raw[i - w] + raw[i + w])
                    + raw[i - w - 1] + raw[i - w + 1] + raw[i + w - 1] + raw[i + w + 1]) / 16;
            }
        }
        const n = idxA.length;
        const idx = new Int32Array(idxA);
        const nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n), alpha = new Float32Array(n);
        for (let k = 0; k < n; k++) {
            const p = idx[k];
            const x = p % w;
            const y = (p / w) | 0;
            const at = (ax, ay) => (inBand(ax, ay) ? height[ay * w + ax] : height[p]);
            const dx = (at(x + 1, y) - at(x - 1, y)) * 1.1 * slope;
            const dy = (at(x, y + 1) - at(x, y - 1)) * 1.1 * slope;
            const len = Math.hypot(dx, dy, 1);
            nx[k] = -dx / len; ny[k] = -dy / len; nz[k] = 1 / len;
            alpha[k] = data[p * 4 + 3] / 255;
        }
        return { idx, nx, ny, nz, alpha };
    }
    let worker = null, workerOk = typeof Worker !== "undefined" && typeof Blob !== "undefined";
    const pending = new Map();
    let jobId = 0;
    function runCompute(job) {
        if (workerOk) {
            try {
                if (!worker) {
                    const src = "const computeMap=" + computeMap.toString() + ";onmessage=function(e){const r=computeMap(e.data.job);postMessage({id:e.data.id,res:r},[r.idx.buffer,r.nx.buffer,r.ny.buffer,r.nz.buffer,r.alpha.buffer]);};";
                    const workerUrl = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
                    worker = new Worker(workerUrl);
                    URL.revokeObjectURL(workerUrl);
                    worker.onmessage = (e) => { const p = pending.get(e.data.id); pending.delete(e.data.id); if (p) p(e.data.res); };
                    worker.onerror = () => { workerOk = false; worker = null; pending.forEach((f) => f(null)); pending.clear(); };
                }
                return new Promise((resolve) => {
                    const id = ++jobId;
                    const copy = job.data.slice(0);
                    pending.set(id, (res) => resolve(res || computeMap(Object.assign({}, job, { data: copy }))));
                    worker.postMessage({ id, job }, [job.data]);
                });
            } catch (e) { workerOk = false; worker = null; }
        }
        return Promise.resolve(computeMap(job));
    }

    function buildMap(info, art, strip) {
        // One cell per art pixel: each side of the rim is exactly its slice in cells wide, as in the art.
        const b = info.b, sl = info.sl, box = info.box, sc = info.scale || 1;
        // one cell per art pixel (full resolution): the relief lies exactly on the art pixels, clean edges; the work is done in a worker
        // ONE resolution for both axes: sides of a fitted bezel have different art scales, and two different factors
        // drew the tiles elsewhere than CSS does (light on empty background next to the art).
        const kx = Math.min(0.5, Math.max(sl.l / b.l, sl.t / b.t)), ky = kx;
        const w = Math.max(16, Math.round(box.w * sc * kx));
        const h = Math.max(16, Math.round(box.h * sc * ky));
        const tL = Math.max(3, Math.round(b.l * kx)), tR = Math.max(3, Math.round(b.r * kx));
        const tT = Math.max(3, Math.round(b.t * ky)), tB = Math.max(3, Math.round(b.b * ky));
        const src = document.createElement("canvas");
        src.width = w;
        src.height = h;
        const g = src.getContext("2d", { willReadFrequently: true });
        const band = info.band;
        const edgeL = Math.round(band.l * kx), edgeR = Math.round(band.r * kx);
        const edgeT = Math.round(band.t * ky), edgeB = Math.round(band.b * ky);
        const top = Math.max(edgeT, Math.round(info.stripH * ky));
        // Back to front, like the page: band fill (so no part of the band stays unlit), top strip, rim art.
        const paint = () => {
            g.imageSmoothingEnabled = false;
            // Do not synthesize rectangular backing plates in the mask: the lighting
            // mask must follow pixels actually painted by the bezel strip and rim art.
            // Synthetic fills created normals in the glass opening and outside cutouts.
            const sw = strip ? (strip.naturalWidth || strip.width) * top / (strip.naturalHeight || strip.height || 1) : 0;
            for (let x = 0; sw >= 1 && x < w; x += sw) g.drawImage(strip, x, 0, sw, top);
            drawRim(g, art, w, h, tT, tR, tB, tL, sl.t, sl.r, sl.b, sl.l, info.repeat);
            g.clearRect(edgeL, top, Math.max(0, w - edgeL - edgeR), Math.max(0, h - top - edgeB));
        };
        paint();
        let data;
        try { data = g.getImageData(0, 0, w, h).data; } catch (e) {
            // Tainted art (file://): fall back to the plain band.
            g.canvas.width = w;
            art = null;
            strip = null;
            paint();
            data = g.getImageData(0, 0, w, h).data;
        }
        // The distance field and normals are built in a worker.
        const job = { data: data.buffer, w, h, tL: edgeL, tR: edgeR, tB: edgeB, top, slope: settings.depth / 100 };
        return runCompute(job).then((res) => {
            const px = new Uint16Array(res.idx.length), py = new Uint16Array(res.idx.length);
            for (let k = 0; k < res.idx.length; k++) {
                px[k] = res.idx[k] % w;
                py[k] = (res.idx[k] / w) | 0;
            }
            return Object.assign(res, { w, h, box, fr: info.fr, url: info.url, px, py });
        });
    }

    // Both light passes share the normal map's placement and dimensions.
    function attachLayer(m, slot, id, z, fr, box) {
        let el = document.getElementById(id);
        if (!el) {
            el = document.createElement("canvas");
            el.id = id;
            el.setAttribute("aria-hidden", "true");
            el.style.cssText = "position:absolute;pointer-events:none;z-index:" + z + ";image-rendering:pixelated;display:none";
        }
        if (el.parentNode !== fr.parentNode) fr.parentNode.appendChild(el);
        if (el.width !== m.w || el.height !== m.h) { el.width = m.w; el.height = m.h; }
        el.style.left = (fr.offsetLeft + box.l) + "px";
        el.style.top = (fr.offsetTop + box.t) + "px";
        el.style.width = box.w + "px";
        el.style.height = box.h + "px";
        const ctx = el.getContext("2d");
        if (!m[slot] || m[slot].el !== el || m[slot].img.width !== m.w || m[slot].img.height !== m.h) {
            m[slot] = { el, ctx, img: ctx.createImageData(m.w, m.h) };
        } else m[slot].ctx = ctx;
    }

    let normalMapShown = null;
    function useMap(m) {
        const fr = m.fr, box = m.box;
        normalMapShown = null;
        ["vf-bezel-shadow", "vf-bezel-lift"].forEach((id) => { const old = document.getElementById(id); if (old) old.remove(); });
        attachLayer(m, "light", "vf-bezel-light", 6, fr, box);
        // Screen blending alone cannot colour a bright metal pixel. A separate,
        // translucent pigment pass carries the source hue while preserving art detail.
        attachLayer(m, "tint", "vf-bezel-tint", 7, fr, box);
        return m;
    }

    function hide(m) {
        m.light.el.style.display = "none";
        if (m.tint) m.tint.el.style.display = "none";
    }

    function paintNormals(m) {
        if (normalMapShown === m) return;
        const out = m.light.img.data;
        out.fill(0);
        for (let k = 0; k < m.idx.length; k++) {
            const o = m.idx[k] * 4;
            out[o] = (m.nx[k] + 1) * 127.5;
            out[o + 1] = (m.ny[k] + 1) * 127.5;
            out[o + 2] = (m.nz[k] + 1) * 127.5;
            out[o + 3] = 255;
        }
        m.light.ctx.putImageData(m.light.img, 0, 0);
        m.light.el.style.mixBlendMode = "normal";
        m.light.el.style.display = "block";
        if (m.tint) m.tint.el.style.display = "none";
        normalMapShown = m;
    }

    const sizeOf = (i) => [settings.depth, i.sl.t, i.sl.r, i.sl.b, i.sl.l, i.strip, Math.round(i.stripH), Math.round(i.b.t), Math.round(i.b.r), Math.round(i.b.b), Math.round(i.b.l), ...Object.values(i.band).map(Math.round), Math.round(i.box.l), Math.round(i.box.t), Math.round(i.box.w), Math.round(i.box.h), Math.round(i.rect.width), Math.round(i.rect.height)].join("|");

    /** Follow the frame shown right now: one cached map per frame image (built once, lazily), one shared layer. */
    const frameMaps = new Map();
    let geoKey = "";
    function ensureMap() {
        const info = frameInfo();
        if (!info) return Promise.resolve();
        const g = sizeOf(info);
        if (g !== geoKey) {
            // size / band / slice changed: every cached map is wrong, the layer too
            geoKey = g;
            frameMaps.clear();
            if (map) { hide(map); map = null; steadyMap = null; }
        }
        const hit = frameMaps.get(info.url);
        if (hit) { if (map !== hit) { map = useMap(hit); steadyMap = null; } return Promise.resolve(); }
        // A newly selected faction/art must never be illuminated through the
        // previous image's geometry while its own normal map is being built.
        if (map && map.url !== info.url) {
            const anim = window.vfBezelAnim;
            const sameAnimation = anim && anim.urls && anim.urls.includes(map.url) && anim.urls.includes(info.url);
            if (!sameAnimation) { hide(map); map = null; steadyMap = null; }
        }
        if (building) return Promise.resolve();
        building = true;
        return Promise.all([loadArt(info.url), loadArt(info.strip)])
            .then((imgs) => {
                if (g !== geoKey) return;
                return buildMap(info, imgs[0], imgs[1]).then((m) => {
                    if (g !== geoKey) return;
                    if (frameMaps.size >= 40) frameMaps.delete(frameMaps.keys().next().value);
                    frameMaps.set(info.url, m);
                    const current = frameInfo();
                    if (current && current.url === info.url) {
                        map = useMap(m);
                        steadyMap = null;
                    }
                });
            })
            .finally(() => { building = false; });
    }

    function draw(now) {
        raf = 0;
        const ambient = ambientOn();
        if (!map) {
            if (!showNormals && (lights.length || ambient)) { ensureMap(); raf = requestAnimationFrame(draw); }
            return;
        }
        // Ambient light moves slowly: half the rate of a flash is enough.
        if (now - last < (lights.length ? FRAME_MS : FRAME_MS * 2)) { if (!showNormals) raf = requestAnimationFrame(draw); return; }
        last = now;
        if (lights.length || ambient) ensureMap();
        for (let i = lights.length - 1; i >= 0; i--) {
            if (now - lights[i].t0 >= lights[i].ms) lights.splice(i, 1);
        }
        render(now);
        if (!showNormals && (lights.length || (ambient && movingSource))) raf = requestAnimationFrame(draw);
    }

    function glassFalloff(m, glass) {
        if (!glass) return null;
        const key = [glass.left, glass.right, glass.top, glass.bottom, glass.fadeWidth].join('|');
        if (m.glassFadeKey === key) return m.glassFade;
        const fade = new Float32Array(m.idx.length);
        for (let k = 0; k < fade.length; k++) {
            const ox = Math.max(0, glass.left - m.px[k], m.px[k] - glass.right);
            const oy = Math.max(0, glass.top - m.py[k], m.py[k] - glass.bottom);
            fade[k] = Math.exp(-Math.hypot(ox, oy) / glass.fadeWidth);
        }
        m.glassFadeKey = key;
        m.glassFade = fade;
        return fade;
    }

    function render(now) {
        if (!map) return;      // being rebuilt for a new size
        const m = map;
        if (showNormals) { paintNormals(m); return; }
        const fx = typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.fxLevel ? uiAppearanceManager : null;
        const ambient = ambientOn();
        const bloom = Math.max(ambient ? 0.5 : 0, fx ? fx.fxLevel('bloom') : 0);
        movingSource = false;
        if (!lights.length && !ambient) { hide(m); return; }
        m.light.el.style.display = "block";      // a hidden canvas has no box to measure
        const at = m.light.el.getBoundingClientRect();
        const sx = m.w / (at.width || 1);
        const sy = m.h / (at.height || 1);
        const live = lights.map((l) => {
            const k = 1 - (now - l.t0) / l.ms;
            const r = l.radius * sx;
            // Low above the frame: grazing light is what makes the relief readable.
            return { x: (l.x - at.left) * sx, y: (l.y - at.top) * sy, r, z: 14, p: l.power * Math.min(1, k * 2) * k, c: l.rgb };
        });
        let glass = null;
        if (ambient) {
            const spread = fx ? fx.fxLevel('bloomSpread') : 0.2;
            // The start menu paints into its own canvas. The game canvas can still
            // exist underneath it, but contains none of the visible station light.
            const station = document.querySelector('.start-station-canvas');
            const stationVisible = station && station.width && station.height
                && !station.classList.contains('is-swapping')
                && station.getBoundingClientRect().width > 0
                && getComputedStyle(station).visibility !== 'hidden';
            const screen = vis('mscreen') ? (stationVisible ? station : document.getElementById('gameCanvas')) : null;
            const sr = screen && screen.getBoundingClientRect();
            if (sr && sr.width && sr.height && screen.width && screen.height) {
                movingSource = true;
                glass = {
                    left: (sr.left - at.left) * sx, right: (sr.right - at.left) * sx,
                    top: (sr.top - at.top) * sy, bottom: (sr.bottom - at.top) * sy
                };
                glass.fadeWidth = Math.max(3, Math.min(glass.left, m.w - glass.right,
                    glass.top, m.h - glass.bottom)) * 0.8;
                // Sample the actual rendered picture at its perimeter. Bright pixels
                // become local light sources that spill across the glass edge onto the
                // physical frame; dim pixels contribute no light.
                let pixels = null;
                try {
                    bloomSampleCtx.clearRect(0, 0, bloomSampleCanvas.width, bloomSampleCanvas.height);
                    bloomSampleCtx.drawImage(screen, 0, 0, bloomSampleCanvas.width, bloomSampleCanvas.height);
                    pixels = bloomSampleCtx.getImageData(0, 0, bloomSampleCanvas.width, bloomSampleCanvas.height).data;
                } catch (e) { pixels = null; }
                if (pixels) {
                    // The SVG bloom filter thresholds each RGB channel, so a
                    // saturated red or blue emitter must count as bright too.
                    const threshold = 0.25 + 0.6 * (fx ? fx.fxLevel('bloomThreshold') : 0.5);
                    const radius = (60 + 300 * spread) * settings.bloomRange / 100 * sx;
                    // A low screen-bloom value still permits a strong bezel
                    // reflection when INDIRECT STRENGTH is turned up.
                    const reflection = 0.55 + 0.45 * bloom;
                    const step = 3;
                    const best = new Array(32).fill(null);
                    const add = (x, y, inside) => {
                        const i = (y * bloomSampleCanvas.width + x) * 4;
                        const a = pixels[i + 3] / 255;
                        const peak = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) / 255;
                        const bright = Math.max(0, (peak - threshold) / Math.max(0.01, 1 - threshold)) * a;
                        if (bright < 0.025) return;
                        const sxScreen = sr.left + ((x + 0.5) / bloomSampleCanvas.width) * sr.width;
                        const syScreen = sr.top + ((y + 0.5) / bloomSampleCanvas.height) * sr.height;
                        const topDist = y, rightDist = bloomSampleCanvas.width - 1 - x;
                        const bottomDist = bloomSampleCanvas.height - 1 - y, leftDist = x;
                        let edge = 0, nearest = topDist;
                        if (rightDist < nearest) { edge = 1; nearest = rightDist; }
                        if (bottomDist < nearest) { edge = 2; nearest = bottomDist; }
                        if (leftDist < nearest) edge = 3;
                        const slot = Math.min(7, Math.floor((edge % 2 ? y / bloomSampleCanvas.height : x / bloomSampleCanvas.width) * 8));
                        const distanceToEdge = Math.min(
                            sxScreen - sr.left, sr.right - sxScreen,
                            syScreen - sr.top, sr.bottom - syScreen);
                        const source = {
                            x: (sxScreen - at.left) * sx, y: (syScreen - at.top) * sy,
                            r: inside ? Math.max(radius, (distanceToEdge + 60 + 300 * spread) * settings.bloomRange / 100 * sx) : radius,
                            z: 14, p: bright * reflection * settings.bloomStrength / 100 * (1.2 + spread)
                                / (1 + distanceToEdge / (200 + 300 * spread)),
                            c: [pixels[i], pixels[i + 1], pixels[i + 2]], ambient: true,
                        };
                        if (source.p <= 0) return;
                        const index = edge * 8 + slot;
                        if (!best[index] || source.p > best[index].p) best[index] = source;
                    };
                    for (let band = 0; band <= 28; band += 4) {
                        for (let x = 0; x < bloomSampleCanvas.width; x += step) {
                            add(x, band, false);
                            add(x, bloomSampleCanvas.height - 1 - band, false);
                        }
                        for (let y = step; y < bloomSampleCanvas.height - step; y += step) {
                            add(band, y, false);
                            add(bloomSampleCanvas.width - 1 - band, y, false);
                        }
                    }
                    if (!best.some(Boolean)) {
                        // Bright sources can sit well inside the glass while their
                        // bloom still reaches the physical bezel. Its radius starts
                        // at the nearest glass edge, so it cannot wash every side.
                        for (let y = 0; y < bloomSampleCanvas.height; y += 6) {
                            for (let x = 0; x < bloomSampleCanvas.width; x += 6) add(x, y, true);
                        }
                    }
                    live.push(...follow(best));
                }
            }
            const pane = !movingSource && vis('mglow') && document.querySelector('#vf-bezel .vf-bezel-glass');
            if (pane) {
                // No picture to sample: the screen glows in the faction colour along its four edges.
                const pr = pane.getBoundingClientRect();
                glass = { left: (pr.left - at.left) * sx, right: (pr.right - at.left) * sx, top: (pr.top - at.top) * sy, bottom: (pr.bottom - at.top) * sy };
                glass.fadeWidth = Math.max(3, Math.min(glass.left, m.w - glass.right, glass.top, m.h - glass.bottom)) * 0.8;
                bloomSampleCtx.clearRect(0, 0, 1, 1);
                bloomSampleCtx.fillStyle = getComputedStyle(pane).color;
                bloomSampleCtx.fillRect(0, 0, 1, 1);
                const c = bloomSampleCtx.getImageData(0, 0, 1, 1).data;
                const rgb = [c[0], c[1], c[2]];
                const gw = glass.right - glass.left, gh = glass.bottom - glass.top;
                const r = Math.max(gw, gh) * 0.22 * settings.bloomRange / 100;
                const p = 0.45 * settings.bloomStrength / 100;
                const spot = (x, y) => live.push({ x, y, r, z: 14, p, c: rgb, ambient: true });
                [0.1, 0.3, 0.5, 0.7, 0.9].forEach((t) => {
                    spot(glass.left + gw * t, glass.top); spot(glass.left + gw * t, glass.bottom);
                    spot(glass.left, glass.top + gh * t); spot(glass.right, glass.top + gh * t);
                });
            }
        }
        // Same sources on the same map: the canvases already show this.
        const key = lights.length ? '' : live.map((l) => [l.x | 0, l.y | 0, l.r | 0, l.p.toFixed(2), l.c.join()].join()).join(';');
        if (key && key === paintedKey && paintedMap === m && m.light.el.style.opacity === '1') return;
        paintedKey = key;
        paintedMap = m;
        if (!live.length) {
            // A canvas can be blank for one animation frame while it swaps its
            // raster. Fade the previous reflection instead of flashing it off.
            const age = now - lastSourceAt;
            if (movingSource && lastSourceAt && age < 1600) {
                const opacity = Math.min(1, Math.max(0, (1600 - age) / 600));
                m.light.el.style.opacity = String(opacity);
                m.tint.el.style.opacity = String(opacity);
                return;
            }
            if (lastSourceAt) {
                m.light.el.style.opacity = '0';
                m.tint.el.style.opacity = '0';
            } else hide(m);
            return;
        }
        lastSourceAt = now;
        m.light.el.style.opacity = '1';
        m.tint.el.style.opacity = '1';
        for (const l of live) {
            l.r2 = l.r * l.r;
            l.invR = 1 / l.r;
            l.z2 = l.z * l.z;
            if (l.ambient) { l.cr = l.c[0] / 255; l.cg = l.c[1] / 255; l.cb = l.c[2] / 255; }
        }
        const lit = m.light.img.data;
        const tint = m.tint.img.data;
        const fade = glassFalloff(m, glass);
        const glowing = live.some((l) => l.ambient);
        const colorShift = glowing ? 128 : 0;
        let hasTint = false;
        for (let k = 0; k < m.idx.length; k++) {
            const p = m.idx[k];
            const x = m.px[k], y = m.py[k];
            // 128 = neutral; above goes to the light layer, below to the shadow layer.
            let r = 128;
            let g = r;
            let b = r;
            let hit = 0;
            let ambientR = 0, ambientG = 0, ambientB = 0, ambientPower = 0;
            for (let j = 0; j < live.length; j++) {
                const l = live[j];
                const dx = l.x - x;
                const dy = l.y - y;
                const d2 = dx * dx + dy * dy;
                if (d2 >= l.r2) continue;
                const d = Math.sqrt(d2);
                const len = Math.sqrt(d2 + l.z2) || 1;
                const fall = (1 - d * l.invR) * l.p;
                if (l.ambient) {
                    // Light travels from the actual emitting screen pixel toward
                    // this bezel pixel. The normal faces that source, not a fixed
                    // top-left lamp. Keep its RGB ratio when many sources overlap.
                    const facing = Math.max(0, (m.nx[k] * dx + m.ny[k] * dy + m.nz[k] * l.z) / len);
                    const indirect = fall * 240 * (0.25 + 0.75 * facing);
                    ambientR += indirect * l.cr;
                    ambientG += indirect * l.cg;
                    ambientB += indirect * l.cb;
                    ambientPower = Math.max(ambientPower, indirect);
                    hit = 1;
                    continue;
                }
                // Difference to a flat surface: positive on slopes facing the light, negative behind them.
                const relief = (m.nx[k] * dx + m.ny[k] * dy + m.nz[k] * l.z) / len - l.z / len;
                // Glint where the surface mirrors the light towards the viewer.
                const hz = l.z / len + 1;
                const hl = Math.sqrt(d2 / (len * len) + hz * hz);
                const mirror = Math.max(0, (m.nx[k] * dx / len + m.ny[k] * dy / len + m.nz[k] * hz) / hl);
                const m4 = mirror * mirror * mirror * mirror;
                const shade = (relief * 170 + m4 * m4 * m4 * 60) * fall;
                const colorBias = fall * 0.1;
                r += shade * (0.4 + l.c[0] / 425) + (l.c[0] - 128) * colorBias;
                g += shade * (0.4 + l.c[1] / 425) + (l.c[1] - 128) * colorBias;
                b += shade * (0.4 + l.c[2] / 425) + (l.c[2] - 128) * colorBias;
                hit = 1;
            }
            const ambientPeak = Math.max(ambientR, ambientG, ambientB);
            let tintLevel = 0;
            if (ambientPeak > 0) {
                // Many nearby bright pixels describe one luminous patch. Their
                // overlap sets the hue, while the strongest source sets the
                // intensity, avoiding a saturated band across the entire rim.
                // Smooth response across the full slider range; a hard cap made
                // high INDIRECT STRENGTH values visually identical.
                let level = 255 * (1 - Math.exp(-ambientPower / 250));
                // Reflected screen light enters at the inner lip and fades
                // toward the outer bezel. Geometry is cached until it moves.
                if (fade) level *= fade[k];
                tintLevel = level;
                r += level * ambientR / ambientPeak;
                g += level * ambientG / ambientPeak;
                b += level * ambientB / ambientPeak;
            }
            const o = p * 4;
            const a = hit ? 255 * m.alpha[k] : 0;
            // Screen blending makes reflected bloom visible on dark bezel art.
            // Encode only the light above neutral, so untouched art stays intact.
            // Flashes without bloom retain their relief/shadow overlay treatment.
            lit[o] = Math.max(0, Math.min(255, r - colorShift));
            lit[o + 1] = Math.max(0, Math.min(255, g - colorShift));
            lit[o + 2] = Math.max(0, Math.min(255, b - colorShift));
            // Neutral cells stay transparent: over a gap in the art a blend layer shows its own colour.
            const up = Math.min(1, Math.max(Math.abs(r - 128), Math.abs(g - 128), Math.abs(b - 128)) / 24);
            lit[o + 3] = a * up;
            if (tintLevel > 0) {
                tint[o] = 255 * ambientR / ambientPeak;
                tint[o + 1] = 255 * ambientG / ambientPeak;
                tint[o + 2] = 255 * ambientB / ambientPeak;
                tint[o + 3] = 255 * m.alpha[k] * Math.min(0.58, tintLevel / 255 * 0.8);
                hasTint = true;
            } else tint[o + 3] = 0;
        }
        m.light.ctx.putImageData(m.light.img, 0, 0);
        m.light.el.style.mixBlendMode = glowing ? "screen" : "overlay";
        m.light.el.style.display = "block";
        if (hasTint) {
            m.tint.ctx.putImageData(m.tint.img, 0, 0);
            m.tint.el.style.display = "block";
        } else m.tint.el.style.display = "none";
    }

    // Steady light: repaint when the art, its size or the setting changed (the frame animates a few variants).
    let steadyMap = null;
    // STEADY RELIEF = one SVG lighting filter on the bezel's own art (GPU, no extra image or canvas per frame, follows every
    // animation frame by itself). The JS map / layer below is only built for a flash and for the normals view.
    const SVGNS = "http://www.w3.org/2000/svg";
    let reliefEl = null;
    function reliefFilter(on) {
        const root = document.documentElement;
        if (on && !reliefEl) {
            const holder = document.createElementNS(SVGNS, "svg");
            holder.setAttribute("width", "0"); holder.setAttribute("height", "0");
            holder.setAttribute("aria-hidden", "true");
            holder.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
            holder.innerHTML = '<filter id="vf-bz-relief" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
                // luminance of the art = height, only where the art has pixels
                '<feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.3 0.59 0.11 0 0" result="lum"/>' +
                '<feComposite in="lum" in2="SourceAlpha" operator="in" result="h"/>' +
                '<feGaussianBlur in="h" stdDeviation="0.7" result="hb"/>' +
                '<feDiffuseLighting in="hb" surfaceScale="4" diffuseConstant="1" lighting-color="#9c9c9c" result="d"><fePointLight x="0" y="0" z="100"/></feDiffuseLighting>' +
                '<feComposite in="d" in2="SourceAlpha" operator="in" result="dm"/>' +
                '<feBlend in="dm" in2="SourceGraphic" mode="overlay"/></filter>';
            document.body.appendChild(holder);
            const st = document.createElement("style");
            st.textContent = 'html[data-vf-relief] #vf-bezel[data-faction] .vf-fr::after { --vf-bz-base-filter: url(#vf-bz-relief); filter: url(#vf-bz-relief); }';
            document.head.appendChild(st);
            reliefEl = holder.querySelector("feDiffuseLighting");
        }
        if (reliefEl && on) {
            const setChanged = (element, name, value) => {
                const text = String(value);
                if (element.getAttribute(name) !== text) element.setAttribute(name, text);
            };
            setChanged(reliefEl, 'surfaceScale', Math.max(0.01, settings.relief / 100 * 5.5).toFixed(2));
            const fr = document.querySelector('#vf-bezel .vf-fr');
            const point = reliefEl.querySelector('fePointLight');
            if (fr && point) {
                // Filter coordinates follow the unscaled frame box.
                const w = fr.offsetWidth, h = fr.offsetHeight;
                setChanged(point, 'x', w / 2);
                setChanged(point, 'y', vis('mtop') ? -h * 0.2 : h / 2);
                setChanged(point, 'z', Math.max(50, Math.min(w, h) * 0.3));
            }
        }
        root.toggleAttribute("data-vf-relief", !!on);
    }
    function refreshSteady(force) {
        const ambient = ambientOn();
        const root = document.documentElement;
        // The relief filter follows the art and is independent of reflected
        // bloom; disabling it whenever Bloom was on made RELIEF look broken.
        const heavyOff = root.getAttribute("data-vf-perf-heavy") === "off";
        reliefFilter(!showNormals && !perfOff() && !heavyOff && settings.relief > 0);
        // Bloom illumination is continuous. Hiding the map here every 250 ms
        // made the indirect light appear only briefly while a slider moved.
        if (!showNormals) { if (!lights.length && !ambient && map) hide(map); steadyMap = null; return; }
        if (lights.length || raf || document.hidden) { steadyMap = null; return; }
        ensureMap().then(() => {
            if (map && !lights.length && (force || map !== steadyMap)) {
                render(performance.now());
                steadyMap = map;
            }
        });
    }
    // All frames of an animation are built one by one in the background, so nothing is built while the frames run.
    let prefetching = false;
    function prefetch() {
        const A = window.vfBezelAnim;
        if (prefetching || building || (!showNormals && !ambientOn()) || !A || !A.urls || !geo) return;
        const step = Math.max(1, Math.ceil(A.urls.length / 4));
        const url = A.urls.find((u, i) => i % step === 0 && !frameMaps.has(u));
        if (!url) return;
        prefetching = true;
        const info = Object.assign({}, geo, { url });
        const g = geoKey;
        Promise.all([loadArt(url), loadArt(info.strip)]).then((imgs) => {
            return buildMap(info, imgs[0], imgs[1]).then((m) => { if (g === geoKey && !frameMaps.has(url)) frameMaps.set(url, m); });
        }).finally(() => { setTimeout(() => { prefetching = false; }, 30); });
    }
    // an animated bezel changes its frame up to 30x a second: poll quickly then, rarely otherwise
    (function pollSteady() {
        refreshSteady();
        prefetch();
        setTimeout(pollSteady, document.getElementById("vf-bz-anim-style") ? 50 : 250);
    })();

    function refreshLip() {
        document.documentElement.style.setProperty("--vf-lip", settings.lip + "px");
    }
    refreshLip();
    function refreshGlass() {
        document.documentElement.style.setProperty("--vf-mshadow", settings.shadow / 100);
        document.documentElement.style.setProperty("--vf-mglare", settings.glare / 100);
    }
    refreshGlass();

    // EDGE CUT: the frame gets a ragged outer silhouette, the page shows through. Within a band of uneven
    // depth along each edge only the art's shapes stay; further in, everything stays.
    let cutKey = "";
    // One mask per art variant and size: the animated frame cycles through the same few again and again.
    const cutCache = new Map();
    // ── EDGE CUT ────────────────────────────────────────────────────────────────────────────
    // Ragged outer silhouette. Three small steps: (1) is it needed, (2) build the mask once per art / size / setting (cached),
    // (3) hand it to CSS as custom properties (part-23: mask on the rim).

    /** The wave that makes the cut line uneven. A fixed function, so the outline is the same on every load. */
    const cutWave = (v) => 0.55 + 0.25 * Math.sin(v * 0.23) + 0.2 * Math.sin(v * 0.71 + 2);
    /** Pixel belongs to a drawn shape (opaque and not near-black), as opposed to the dark ground. */
    const isShape = (d, n) => d[n * 4 + 3] > 20 && d[n * 4] * 0.3 + d[n * 4 + 1] * 0.59 + d[n * 4 + 2] * 0.11 > 48;

    /** Alpha mask over the rim: the solid core, grown into every shape that touches it (no loose specks beside the frame). */
    function buildCutAlpha(d, w, h, deep) {
        const keep = new Uint8Array(w * h);
        const queue = [];
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const side = Math.min(x, w - 1 - x);
                const flat = Math.min(y, h - 1 - y);
                const along = flat < side ? x : y + 1000;
                if (Math.min(side, flat) >= deep * cutWave(along)) { keep[y * w + x] = 1; queue.push(y * w + x); }
            }
        }
        while (queue.length) {
            const n = queue.pop();
            const x = n % w;
            for (const m of [x > 0 ? n - 1 : -1, x < w - 1 ? n + 1 : -1, n - w, n + w]) {
                if (m >= 0 && m < w * h && !keep[m] && isShape(d, m)) { keep[m] = 1; queue.push(m); }
            }
        }
        return keep;
    }

    /** The CSS custom properties for one art / size / strength, or null when the art cannot be read. */
    function buildCutMask(art, info) {
        const { b, sl, band, box, scale } = info;
        const k0 = Math.min(1, info.sl.t / Math.max(1, b.t), sl.l / Math.max(1, b.l));
        const w = Math.max(1, Math.round(info.rect.width * k0));
        const h = Math.max(1, Math.round(info.rect.height * k0));
        const src = document.createElement("canvas");
        src.width = w;
        src.height = h;
        const g = src.getContext("2d", { willReadFrequently: true });
        g.imageSmoothingEnabled = false;
        const bw = box.w * scale * k0, bh = box.h * scale * k0;
        g.translate(box.l * scale * k0, box.t * scale * k0);
        drawRim(g, art, bw, bh, b.t * k0, b.r * k0, b.b * k0, b.l * k0, sl.t, sl.r, sl.b, sl.l, info.repeat);
        g.clearRect(band.l * k0, band.t * k0,
            Math.max(0, bw - (band.l + band.r) * k0), Math.max(0, bh - (band.t + band.b) * k0));
        let img;
        try { img = g.getImageData(0, 0, w, h); } catch (e) { return null; }
        const deep = Math.min(band.t, band.r, band.b, band.l) * k0 * 0.7 * settings.cut / 100;
        const keep = buildCutAlpha(img.data, w, h, deep);
        for (let n = 0; n < w * h; n++) img.data[n * 4 + 3] = keep[n] ? 255 : 0;
        g.putImageData(img, 0, 0);
        return {
            "--vf-edge-mask": "url(" + src.toDataURL("image/png") + ")",
            "--vf-edge-w": info.fr.offsetWidth + "px",
            "--vf-edge-h": info.fr.offsetHeight + "px",
            "--vf-edge-in": Math.ceil(deep / k0 / (info.scale || 1)) + "px"
        };
    }

    function applyCut(bz, mask) {
        Object.keys(mask).forEach((k) => bz.style.setProperty(k, mask[k]));
        bz.setAttribute("data-vf-cut", "");
        document.documentElement.style.setProperty("--vf-edge-in", mask["--vf-edge-in"]);
        document.documentElement.setAttribute("data-vf-cut", "");
        // Kept for the next page load: the head script applies it before the first paint.
        try {
            localStorage.setItem("vf-bezel-cut-v1", JSON.stringify({ mask, fac: bz.getAttribute("data-faction"), win: innerWidth + "x" + innerHeight }));
        } catch (e) { /* storage full: built again after the scripts */ }
    }
    function clearCut(bz) {
        bz.removeAttribute("data-vf-cut");
        document.documentElement.removeAttribute("data-vf-cut");
        cutKey = "";
    }

    function refreshCut() {
        if (document.hidden) return;
        const bz = document.getElementById("vf-bezel");
        if (!bz) return;
        // The cut also applies to art that extends past the frame. Otherwise the
        // slider was a no-op for the default bezel configuration.
        const info = settings.cut > 0 ? frameInfo() : null;
        if (!info) {
            // EDGE CUT switched off: forget the stored mask. (No geometry yet: leave the restored one in place.)
            if (settings.cut <= 0) { clearCut(bz); try { localStorage.removeItem("vf-bezel-cut-v1"); } catch (e) { /* ignore */ } }
            return;
        }
        const key = [settings.cut, info.url, sizeOf(info)].join("|");
        if (key === cutKey && bz.hasAttribute("data-vf-cut")) return;
        cutKey = key;
        if (cutCache.has(key)) { applyCut(bz, cutCache.get(key)); return; }
        loadArt(info.url).then((art) => {
            if (!art || key !== cutKey) return;
            const mask = buildCutMask(art, info);
            if (!mask) return;
            if (cutCache.size >= 48) cutCache.delete(cutCache.keys().next().value);
            cutCache.set(key, mask);
            applyCut(bz, mask);
        });
    }
    setInterval(refreshCut, 250);

    function rgbOf(color) {
        const hex = /^#([0-9a-f]{6})$/i.exec(color || "");
        const n = parseInt(hex ? hex[1] : "ffb060", 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function flash(x, y, color, opts) {
        if (document.hidden || document.documentElement.hasAttribute("data-vf-performance")) return;
        if (window.vfPerf && window.vfPerf.anim === "OFF") return;
        if (showNormals) return;
        steadyMap = null;
        const o = opts || {};
        const power = (o.power || 1) * settings.strength / 100 * (o.kind ? settings[o.kind] / 100 : 1);
        if (power <= 0) return;
        if (lights.length >= MAX_LIGHTS) lights.shift();
        const idle = !lights.length;
        lights.push({ x, y, rgb: rgbOf(color), power, radius: (o.radius || 380) * settings.range / 100, ms: (o.ms || 320) * settings.duration / 100, t0: performance.now() });
        if (idle) ensureMap();
        if (!raf) raf = requestAnimationFrame(draw);
    }

    /** Playfield coordinates (game canvas pixels) to screen coordinates. */
    function fromGame(x, y) {
        const c = document.getElementById("gameCanvas");
        if (!c) return null;
        const r = c.getBoundingClientRect();
        if (!r.width) return null;
        return { x: r.left + x * r.width / c.width, y: r.top + y * r.height / c.height };
    }

    function gameFlash(x, y, color, opts) {
        const at = fromGame(x, y);
        if (at) flash(at.x, at.y, color, opts);
    }

    // Hook the combat objects once their bundle is there.
    const wrap = (obj, name, after, before) => {
        if (!obj || typeof obj[name] !== "function" || obj[name]._bezelLight) return !!(obj && obj[name]);
        const run = obj[name];
        obj[name] = function (...args) {
            const state = before ? before.call(this) : null;
            const result = run.apply(this, args);
            try { after.call(this, result, args, state); } catch (e) { /* lighting never breaks the game */ }
            return result;
        };
        obj[name]._bezelLight = true;
        return true;
    };

    function hook() {
        const a = wrap(typeof explosionSystem !== "undefined" ? explosionSystem : null, "play", (res, args) => {
            const scale = (args[3] && args[3].scale) || 1;
            gameFlash(args[1], args[2], "#ffa040", { kind: "explosion", power: Math.min(1.4, 0.5 + scale * 0.6), radius: 320 + 160 * Math.min(2, scale), ms: 380 });
        });
        const b = wrap(typeof bulletManager !== "undefined" ? bulletManager : null, "shoot", (fired, args) => {
            const pos = args[0];
            if (fired && pos) gameFlash(pos.x + (pos.width || 0) / 2, pos.y, "#60b0ff", { kind: "shot", power: 0.35, radius: 280, ms: 110 });
        });
        const c = wrap(typeof playerManager !== "undefined" ? playerManager : null, "takeDamage", function (result, args, had) {
            // Dodged or invulnerable hits change nothing: no flash.
            if (this.health + this.shield >= had) return;
            const me = typeof playerManager !== "undefined" && playerManager.getPosition ? playerManager.getPosition() : null;
            const cv = document.getElementById("gameCanvas");
            if (cv) gameFlash(me ? me.x : cv.width / 2, me ? me.y : cv.height, "#ff3030", { kind: "hit", power: 1.3, radius: 700, ms: 420 });
        }, function () { return this.health + this.shield; });
        // Every lit bullet (player, enemy, beams) that is close to a screen edge lights the bezel in its own colour.
        let lastGlow = 0;
        const d = wrap(typeof graphicsManager !== "undefined" ? graphicsManager : null, "renderLighting", (res, args) => {
            const now = performance.now();
            if (now - lastGlow < 70) return;
            const list = args[1];
            const cv = document.getElementById("gameCanvas");
            if (!list || !list.length || !cv) return;
            const M = 150; // canvas px: how near to the edge a light must be to reach the frame
            let n = 0;
            for (let i = list.length - 1; i >= 0 && n < 3; i--) {
                const bl = list[i];
                if (!bl || !bl.lightRadius || !bl.lightIntensity) continue;
                const x = bl.x + (bl.width || 0) / 2;
                const y = bl.y + (bl.height || 0) / 2;
                const edge = Math.min(x, cv.width - x, y, cv.height - y);
                if (edge > M) continue;
                const near = 1 - Math.max(0, edge) / M;
                gameFlash(x, y, bl.lightColor || bl.color, { kind: "shot", power: 0.2 + 0.3 * near, radius: 200 + 120 * near, ms: 130 });
                n++;
            }
            if (n) lastGlow = now;
        });
        const e = wrap(typeof pickupManager !== "undefined" ? pickupManager : null, "collectOne", (res, args) => {
            const pk = args[0];
            if (pk && pk.x != null) gameFlash(pk.x + (pk.width || 0) / 2, pk.y + (pk.height || 0) / 2, pk.color || "#80ffb0", { kind: "shot", power: 0.5, radius: 320, ms: 260 });
        });
        return a && b && c && d && e;
    }
    const timer = setInterval(() => { if (hook()) clearInterval(timer); }, 1000);

    // Bloom spill is continuous ambient illumination, not a combat flash. Start the
    // renderer even when no flash has previously kicked the RAF loop.
    setInterval(() => {
        if (ambientOn() && !showNormals && !raf && !document.hidden) {
            ensureMap();
            raf = requestAnimationFrame(draw);
        }
    }, 250);

    // POWER ON: once the boot veil is gone and the first light is painted, the dark frame lights up.
    (function powerOn() {
        const root = document.documentElement;
        if (root.hasAttribute("data-vf-lit")) return;
        const retry = () => setTimeout(powerOn, 100);
        if (document.getElementById("vf-boot-veil") || root.hasAttribute("data-vf-bz-boot") || root.hasAttribute("data-vf-bz-pending")) { retry(); return; }
        refreshSteady();                       // relief filter
        const on = () => requestAnimationFrame(() => root.setAttribute("data-vf-lit", ""));
        if (!ambientOn()) { on(); return; }
        ensureMap().then(() => {
            if (!map) { retry(); return; }
            render(performance.now());
            on();
        }, on);
    })();

    let previewAt = 0;
    window.vfBezelLight = {
        flash,
        get normals() { return showNormals; },
        showNormals(on) {
            showNormals = !!on;
            lights.length = 0;
            steadyMap = null;
            normalMapShown = null;
            if (showNormals && raf) { cancelAnimationFrame(raf); raf = 0; }
            // the normal view follows every frame of the animated bezel (checked often, the maps are cached per frame)
            refreshSteady(true);
        },
        get: (name) => settings[name],
        set(name, value) {
            if (!(name in settings) || !Number.isFinite(value)) return;
            settings[name] = value;
            try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage blocked */ }
            if (name === "cut") {
                refreshCut();
                return;
            }
            if (name === "lip") {
                refreshLip();
                return;
            }
            if (name === "shadow" || name === "glare") {
                refreshGlass();
                return;
            }
            if (name === "relief") {
                refreshSteady(true);
                return;
            }
            if (name === "depth") {
                frameMaps.clear();
                if (map) { hide(map); map = null; }
                geoKey = "";
                ensureMap();
                // Normal depth needs a source to reveal its shape when Bloom is off.
                if (performance.now() - previewAt > 250) {
                    previewAt = performance.now();
                    flash(window.innerWidth * 0.5, window.innerHeight * 0.5, "#ffd080",
                        { power: 1.2, radius: 600, ms: 600 });
                }
                return;
            }
            if (name === "bloomStrength" || name === "bloomRange") {
                // The live screen pixels already drive a continuous reflection.
                // A fake flash here obscured the value being adjusted.
                if (!showNormals && !raf) raf = requestAnimationFrame(draw);
                return;
            }
            // Preview only the flash controls while dragging.
            if (performance.now() - previewAt > 250) {
                previewAt = performance.now();
                const colors = { explosion: "#ffa040", shot: "#60b0ff", hit: "#ff3030" };
                const power = name === "shot" ? 0.35 : 1.2;
                [[0, 0.5], [1, 0.5]].forEach((s) => flash(s[0] * window.innerWidth, s[1] * window.innerHeight, colors[name] || "#ffd080",
                    { kind: colors[name] ? name : undefined, power, radius: 600, ms: 600 }));
            }
        },
        test() {
            const w = window.innerWidth;
            const h = window.innerHeight;
            [[w / 2, 60, "#ff5040"], [w - 60, h / 2, "#40ff80"], [w / 2, h - 60, "#4090ff"], [60, h / 2, "#ffd040"]]
                .forEach((l) => flash(l[0], l[1], l[2], { power: 1.4, radius: 600, ms: 1500 }));
        },
        normalMapDataUrl() {
            return ensureMap().then(() => {
                if (!map) return null;
                const c = document.createElement("canvas");
                c.width = map.w;
                c.height = map.h;
                const img = c.getContext("2d").createImageData(map.w, map.h);
                map.idx.forEach((p, k) => {
                    img.data.set([(map.nx[k] + 1) * 127.5, (map.ny[k] + 1) * 127.5, (map.nz[k] + 1) * 127.5, map.alpha[k] * 255], p * 4);
                });
                c.getContext("2d").putImageData(img, 0, 0);
                return c.toDataURL("image/png");
            });
        }
    };
})();
