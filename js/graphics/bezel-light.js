"use strict";

/**
 * Game events light up the screen bezel.
 * The normal map is derived from whatever art the bezel currently shows (faction art or a custom bezel):
 * Height = chamfered shapes of the art + brightness, one map cell per art pixel so it lies exactly on the art. A steady side light (RELIEF) keeps it plastic between flashes.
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
    const artCache = {};
    let showNormals = false;    // dev view: the normal map itself instead of the lighting
    // Percent values set in the remote (FX tab); 0 switches that part off.
    const KEY = "vf-bezel-light";
    const settings = { strength: 100, range: 100, duration: 100, explosion: 100, shot: 100, hit: 100, depth: 100, relief: 70, shadows: 100, lift: 100, overhang: 14, cut: 60, reach: 36, lip: 0 };
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || "null");
        Object.keys(settings).forEach((k) => { if (saved && Number.isFinite(saved[k])) settings[k] = saved[k]; });
    } catch (e) { /* defaults */ }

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
                const k = Math.floor(((Number(an.currentTime) % ms) / ms) * A.urls.length) % A.urls.length;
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
        const rim = Math.max(8, (parseFloat(cs.borderImageWidth) || parseFloat(cs.borderTopWidth) || 24) * scale);
        const inset = Math.max(0, (parseFloat(cs.top) || 0) * scale);
        // The band is set per side by the bezel editor (thickness, outset past the frame edge, slice): read what is really drawn.
        const px = (v) => parseFloat(v) || 0;
        const b = { t: px(cs.borderTopWidth) * scale, r: px(cs.borderRightWidth) * scale, b: px(cs.borderBottomWidth) * scale, l: px(cs.borderLeftWidth) * scale };
        const sv = (cs.borderImageSlice || "").split(/\s+/).map(parseFloat).filter((n) => Number.isFinite(n));
        const sl = sv.length >= 4 ? { t: sv[0], r: sv[1], b: sv[2], l: sv[3] } : sv.length === 3 ? { t: sv[0], r: sv[1], b: sv[2], l: sv[1] } : sv.length === 2 ? { t: sv[0], r: sv[1], b: sv[0], l: sv[1] } : { t: sv[0] || 32, r: sv[0] || 32, b: sv[0] || 32, l: sv[0] || 32 };
        const box = { l: px(cs.left), t: px(cs.top), w: px(cs.width) || fr.offsetWidth, h: px(cs.height) || fr.offsetHeight };
        if (!(b.t > 0 && b.l > 0 && b.r > 0 && b.b > 0)) { b.t = b.r = b.b = b.l = rim; }
        // The top bar has its own tiled strip under the rim, taller than the rim itself.
        const bar = getComputedStyle(bz, "::before");
        const band = bar.content !== "none" && bar.display !== "none";
        const strip = band && /url\(["']?(.*?)["']?\)/.exec(bar.backgroundImage || "");
        const stripH = band ? (parseFloat(bar.height) || 0) * scale : 0;
        const still = (url ? url[1] : "");
        return { fr, strip: strip ? strip[1] : "", stripH, rect: r, still, url: still, rim, inset, scale, slice: parseFloat(cs.borderImageSlice) || 32, b, sl, box };
    }

    function loadArt(url) {
        if (!url) return Promise.resolve(null);
        if (!artCache[url]) {
            artCache[url] = new Promise((resolve) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => resolve(null);
                img.src = url;
            });
        }
        return artCache[url];
    }

    /** The rim as the browser draws it: 9-slice with per side thickness T R B L and slice sT sR sB sL, edges repeated. */
    function drawRim(g, art, w, h, T, R, B, L, sT, sR, sB, sL) {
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
        const mw = iw - sL - sR;
        const mh = ih - sT - sB;
        const d = (sx, sy, sw, sh, x, y, dw, dh) => { if (sw > 0 && sh > 0 && dw > 0 && dh > 0) g.drawImage(art, sx, sy, sw, sh, x, y, dw, dh); };
        const run = (from, len, tile, put) => {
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
        const { w, h, tL, tR, tB, top, slope, steady, deep } = job;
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
        const nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n), alpha = new Float32Array(n), base = new Float32Array(n);
        const rgba = new Uint8ClampedArray(w * h * 4);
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
            let b = nx[k] * -0.55 + ny[k] * -0.65 + (nz[k] - 1) * 0.52;
            for (let step = 1; step <= 6; step++) {
                const sx = x - step, sy = y - step;
                if (!inBand(sx, sy)) break;
                if ((height[sy * w + sx] - height[p]) * slope > step * 1.3) { b -= 0.35 * (1 - (step - 1) / 7); break; }
            }
            base[k] = b;
            // baked steady light: overlay value (128 = unchanged, above lights, below darkens), transparent where nothing happens
            const r = 128 + b * steady;
            const v = r >= 128 ? r : 128 - (128 - r) * deep;
            const o = p * 4;
            rgba[o] = rgba[o + 1] = rgba[o + 2] = v;
            rgba[o + 3] = 255 * alpha[k] * Math.min(1, Math.abs(r - 128) / 24);
        }
        return { idx, nx, ny, nz, alpha, base, rgba };
    }
    let worker = null, workerOk = typeof Worker !== "undefined" && typeof Blob !== "undefined";
    const pending = new Map();
    let jobId = 0;
    function runCompute(job) {
        const finish = (res) => {
            res.rgba = null;      // no baked image per frame any more: the steady relief is an SVG filter
            res.steadyBmp = null;
            return Promise.resolve(res);
        };
        if (workerOk) {
            try {
                if (!worker) {
                    const src = "const computeMap=" + computeMap.toString() + ";onmessage=function(e){const r=computeMap(e.data.job);postMessage({id:e.data.id,res:r},[r.idx.buffer,r.nx.buffer,r.ny.buffer,r.nz.buffer,r.alpha.buffer,r.base.buffer,r.rgba.buffer]);};";
                    worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
                    worker.onmessage = (e) => { const p = pending.get(e.data.id); pending.delete(e.data.id); if (p) p(e.data.res); };
                    worker.onerror = () => { workerOk = false; worker = null; pending.forEach((f) => f(null)); pending.clear(); };
                }
                return new Promise((resolve) => {
                    const id = ++jobId;
                    const copy = job.data.slice(0);
                    pending.set(id, (res) => resolve(res || computeMap(Object.assign({}, job, { data: copy }))));
                    worker.postMessage({ id, job }, [job.data]);
                }).then(finish);
            } catch (e) { workerOk = false; worker = null; }
        }
        return Promise.resolve(computeMap(job)).then(finish);
    }

    function buildMap(info, art, strip) {
        // One cell per art pixel: each side of the rim is exactly its slice in cells wide, as in the art.
        const b = info.b, sl = info.sl, box = info.box, sc = info.scale || 1;
        // one cell per art pixel (full resolution): the relief lies exactly on the art pixels, clean edges; the work is done in a worker
        const kx = Math.min(1, sl.l / b.l), ky = Math.min(1, sl.t / b.t);
        const w = Math.max(16, Math.round(box.w * sc * kx));
        const h = Math.max(16, Math.round(box.h * sc * ky));
        const tL = Math.max(3, Math.round(b.l * kx)), tR = Math.max(3, Math.round(b.r * kx));
        const tT = Math.max(3, Math.round(b.t * ky)), tB = Math.max(3, Math.round(b.b * ky));
        const src = document.createElement("canvas");
        src.width = w;
        src.height = h;
        const g = src.getContext("2d", { willReadFrequently: true });
        const top = Math.max(tT, Math.round(info.stripH * ky));
        // Back to front, like the page: band fill (so no part of the band stays unlit), top strip, rim art.
        const paint = () => {
            g.imageSmoothingEnabled = false;
            g.fillStyle = "#303030";
            // Only as deep as the solid plate: wider rim art is see-through further in,
            // and lighting that air paints bright bars over the glass.
            const fs = (t, k) => (info.stripH ? Math.min(t, Math.round(info.stripH * k * 0.75)) : t);
            const fT = fs(tT, ky), fB = fs(tB, ky), fL = fs(tL, kx), fR = fs(tR, kx);
            // Not in the cut-out outer zone: nothing is behind it there (lit air = white spikes).
            const cc = (t) => Math.round(t * 0.7 * settings.cut / 100);
            const cT = cc(tT), cB = cc(tB), cL = cc(tL), cR = cc(tR);
            const rr = (x, y, rw, rh) => { if (rw > 0 && rh > 0) g.fillRect(x, y, rw, rh); };
            rr(cL, cT, w - cL - cR, fT - cT);
            rr(cL, h - fB, w - cL - cR, fB - cB);
            rr(cL, fT, fL - cL, h - fT - fB);
            rr(w - fR, fT, fR - cR, h - fT - fB);
        const sw = strip ? (strip.naturalWidth || strip.width) * top / (strip.naturalHeight || strip.height || 1) : 0;
            for (let x = 0; sw >= 1 && x < w; x += sw) g.drawImage(strip, x, 0, sw, top);
            drawRim(g, art, w, h, tT, tR, tB, tL, sl.t, sl.r, sl.b, sl.l);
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
        // the heavy part (distance field, relief, normals, cast shadows, baked steady light) runs in a worker
        const job = { data: data.buffer, w, h, tL, tR, tB, top, slope: settings.depth / 100, steady: settings.relief / 100 * 105, deep: settings.shadows / 100 * 1.2 };
        return runCompute(job).then((res) => Object.assign(res, { w, h, box, fr: info.fr }));
    }

    // ONE overlay layer carries light (above 128) and shadow (below 128): a single blend pass.
    // It sits inside the bezel, in its own coordinates: the page (body) is scaled and the plate sways.
    function useMap(m) {
        const fr = m.fr, box = m.box;
        ["vf-bezel-shadow", "vf-bezel-lift"].forEach((id) => { const old = document.getElementById(id); if (old) old.remove(); });
        let el = document.getElementById("vf-bezel-light");
        if (!el) {
            el = document.createElement("canvas");
            el.id = "vf-bezel-light";
            el.setAttribute("aria-hidden", "true");
            el.style.cssText = "position:absolute;pointer-events:none;z-index:6;image-rendering:pixelated;display:none";
            el.style.mixBlendMode = "overlay";
        }
        if (el.parentNode !== fr.parentNode) fr.parentNode.appendChild(el);
        if (el.width !== m.w || el.height !== m.h) { el.width = m.w; el.height = m.h; }
        el.style.left = (fr.offsetLeft + box.l) + "px";
        el.style.top = (fr.offsetTop + box.t) + "px";
        el.style.width = box.w + "px";
        el.style.height = box.h + "px";
        const ctx = el.getContext("2d");
        if (!m.light || m.light.el !== el || m.light.img.width !== m.w || m.light.img.height !== m.h) m.light = { el, ctx, img: ctx.createImageData(m.w, m.h) };
        else m.light.ctx = ctx;
        return m;
    }

    function hide(m) {
        m.light.el.style.display = "none";
    }

    function paintNormals(m) {
        const out = m.light.img.data;
        for (let k = 0; k < m.idx.length; k++) {
            out.set([(m.nx[k] + 1) * 127.5, (m.ny[k] + 1) * 127.5, (m.nz[k] + 1) * 127.5, 255], m.idx[k] * 4);
        }
        m.light.ctx.putImageData(m.light.img, 0, 0);
        m.light.el.style.mixBlendMode = "normal";
        m.light.el.style.display = "block";
    }

    const sizeOf = (i) => [settings.depth, settings.cut, i.sl.t, i.sl.r, i.sl.b, i.sl.l, i.strip, Math.round(i.stripH), Math.round(i.b.t), Math.round(i.b.r), Math.round(i.b.b), Math.round(i.b.l), Math.round(i.box.l), Math.round(i.box.t), Math.round(i.box.w), Math.round(i.box.h), Math.round(i.rect.width), Math.round(i.rect.height)].join("|");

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
        if (building) return Promise.resolve();
        building = true;
        return Promise.all([loadArt(info.url), loadArt(info.strip)])
            .then((imgs) => {
                if (g !== geoKey) return;
                return buildMap(info, imgs[0], imgs[1]).then((m) => {
                    if (g !== geoKey) return;
                    if (frameMaps.size >= 40) frameMaps.delete(frameMaps.keys().next().value);
                    frameMaps.set(info.url, m);
                    map = useMap(m);
                    steadyMap = null;
                });
            })
            .finally(() => { building = false; });
    }

    function draw(now) {
        raf = 0;
        if (!map) { if (lights.length) raf = requestAnimationFrame(draw); return; }
        if (now - last < FRAME_MS) { raf = requestAnimationFrame(draw); return; }
        last = now;
        if (lights.length) ensureMap();
        for (let i = lights.length - 1; i >= 0; i--) {
            if (now - lights[i].t0 >= lights[i].ms) lights.splice(i, 1);
        }
        render(now);
        if (lights.length) raf = requestAnimationFrame(draw);
    }

    function render(now) {
        if (!map) return;      // being rebuilt for a new size
        const m = map;
        const steady = 0;      // the steady relief is the SVG filter now; this layer only carries the flash
        if (showNormals) { paintNormals(m); return; }
        if (!lights.length && !steady) { hide(m); return; }
        if (!lights.length && m.steadyBmp) {
            // no flash: the baked relief of this frame is just copied (no per-pixel work on the page's thread)
            m.light.ctx.clearRect(0, 0, m.w, m.h);
            m.light.ctx.drawImage(m.steadyBmp, 0, 0);
            m.light.el.style.mixBlendMode = "overlay";
            m.light.el.style.display = "block";
            return;
        }
        const at = m.light.el.getBoundingClientRect();
        const sx = m.w / (at.width || 1);
        const sy = m.h / (at.height || 1);
        const live = lights.map((l) => {
            const k = 1 - (now - l.t0) / l.ms;
            const r = l.radius * sx;
            // Low above the frame: grazing light is what makes the relief readable.
            return { x: (l.x - at.left) * sx, y: (l.y - at.top) * sy, r, z: 14, p: l.power * Math.min(1, k * 2) * k, c: l.rgb };
        });
        const lit = m.light.img.data;
        const deep = settings.shadows / 100 * 1.2;
        for (let k = 0; k < m.idx.length; k++) {
            const p = m.idx[k];
            const x = p % m.w;
            const y = (p / m.w) | 0;
            // 128 = neutral; above goes to the light layer, below to the shadow layer.
            let r = 128 + m.base[k] * steady;
            let g = r;
            let b = r;
            let hit = steady ? 1 : 0;
            for (let j = 0; j < live.length; j++) {
                const l = live[j];
                const dx = l.x - x;
                const dy = l.y - y;
                const d2 = dx * dx + dy * dy;
                if (d2 >= l.r * l.r) continue;
                const d = Math.sqrt(d2);
                const len = Math.sqrt(d2 + l.z * l.z) || 1;
                const fall = (1 - d / l.r) * l.p;
                // Difference to a flat surface: positive on slopes facing the light, negative behind them.
                const relief = (m.nx[k] * dx + m.ny[k] * dy + m.nz[k] * l.z) / len - l.z / len;
                // Glint where the surface mirrors the light towards the viewer.
                const hz = l.z / len + 1;
                const hl = Math.sqrt(d2 / (len * len) + hz * hz);
                const mirror = Math.max(0, (m.nx[k] * dx / len + m.ny[k] * dy / len + m.nz[k] * hz) / hl);
                const m4 = mirror * mirror * mirror * mirror;
                const shade = (relief * 170 + m4 * m4 * m4 * 60) * fall;
                const tint = fall * 0.1;
                r += shade * (0.4 + l.c[0] / 425) + (l.c[0] - 128) * tint;
                g += shade * (0.4 + l.c[1] / 425) + (l.c[1] - 128) * tint;
                b += shade * (0.4 + l.c[2] / 425) + (l.c[2] - 128) * tint;
                hit = 1;
            }
            const o = p * 4;
            const a = hit ? 255 * m.alpha[k] : 0;
            // Overlay: 128 leaves the art as it is, above lights it, below darkens it.
            const f = (v) => (v >= 128 ? v : 128 - (128 - v) * deep);
            lit[o] = Math.max(0, Math.min(255, f(r)));
            lit[o + 1] = Math.max(0, Math.min(255, f(g)));
            lit[o + 2] = Math.max(0, Math.min(255, f(b)));
            // Neutral cells stay transparent: over a gap in the art a blend layer shows its own colour.
            const up = Math.min(1, Math.max(Math.abs(r - 128), Math.abs(g - 128), Math.abs(b - 128)) / 24);
            lit[o + 3] = a * up;
        }
        m.light.ctx.putImageData(m.light.img, 0, 0);
        m.light.el.style.mixBlendMode = "overlay";
        m.light.el.style.display = "block";
    }

    // Steady light: repaint when the art, its size or the setting changed (the frame animates a few variants).
    let steadyMap = null;
    let normalsIv = 0;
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
                '<feDiffuseLighting in="hb" surfaceScale="4" diffuseConstant="1" lighting-color="#9c9c9c" result="d"><feDistantLight azimuth="225" elevation="55"/></feDiffuseLighting>' +
                '<feComposite in="d" in2="SourceAlpha" operator="in" result="dm"/>' +
                '<feBlend in="dm" in2="SourceGraphic" mode="overlay"/></filter>';
            document.body.appendChild(holder);
            const st = document.createElement("style");
            st.textContent = 'html[data-vf-relief] #vf-bezel[data-faction] .vf-fr::after { filter: url(#vf-bz-relief); }';
            document.head.appendChild(st);
            reliefEl = holder.querySelector("feDiffuseLighting");
        }
        if (reliefEl) reliefEl.setAttribute("surfaceScale", String(Math.max(0.5, settings.relief / 100 * 5.5).toFixed(2)));
        root.toggleAttribute("data-vf-relief", !!on);
    }
    function refreshSteady(force) {
        const perfOff = document.documentElement.hasAttribute("data-vf-performance");
        reliefFilter(!showNormals && !perfOff && settings.relief > 0);
        if (!showNormals) { if (!lights.length && map) hide(map); steadyMap = null; return; }
        if (lights.length || raf || document.hidden) { steadyMap = null; return; }
        const off = document.documentElement.hasAttribute("data-vf-performance");
        if (!showNormals && (off || !settings.relief)) {
            if (map) hide(map);
            steadyMap = null;
            return;
        }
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
        if (prefetching || building || !showNormals || !A || !A.urls || !geo) return;
        const url = A.urls.find((u) => !frameMaps.has(u));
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

    // OVERHANG: the whole rim moves outward over the page backdrop (CSS reads --vf-over).
    function refreshOverhang() {
        const root = document.documentElement;
        const px = settings.overhang > 0 ? settings.overhang + "px" : "";
        if (root.style.getPropertyValue("--vf-over") !== (px || "0px")) root.style.setProperty("--vf-over", px || "0px");
        root.toggleAttribute("data-vf-overhang", !!px);
        root.style.setProperty("--vf-reach", settings.reach + "px");
        root.style.setProperty("--vf-lip", settings.lip + "px");
    }
    refreshOverhang();
    setInterval(refreshOverhang, 250);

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
        const k0 = Math.min(1, info.slice / info.rim);
        const w = Math.round(info.rect.width * k0);
        const h = Math.round(info.rect.height * k0);
        const t = Math.max(3, Math.round(info.rim * k0));
        const src = document.createElement("canvas");
        src.width = w;
        src.height = h;
        const g = src.getContext("2d", { willReadFrequently: true });
        g.imageSmoothingEnabled = false;
        drawRim(g, art, w, h, t, t, t, t, info.slice, info.slice, info.slice, info.slice);
        let img;
        try { img = g.getImageData(0, 0, w, h); } catch (e) { return null; }
        const deep = t * 0.7 * settings.cut / 100;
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
        // off at 0, and a bezel that reaches past the screen edge (set in the bezel editor) is never cut
        const info = settings.cut > 0 && !bz.hasAttribute("data-bz-out") ? frameInfo() : null;
        if (!info) { clearCut(bz); return; }
        const key = [settings.cut, info.url, info.slice, Math.round(info.rim), Math.round(info.rect.width), Math.round(info.rect.height)].join("|");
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

    let previewAt = 0;
    window.vfBezelLight = {
        flash,
        get normals() { return showNormals; },
        showNormals(on) {
            showNormals = !!on;
            lights.length = 0;
            steadyMap = null;
            // the normal view follows every frame of the animated bezel (checked often, the maps are cached per frame)
            normalsIv = 0;
            refreshSteady(true);
        },
        get: (name) => settings[name],
        set(name, value) {
            if (!(name in settings) || !Number.isFinite(value)) return;
            settings[name] = value;
            if (name === "cut") {
                try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage blocked */ }
                refreshCut();
                return;
            }
            if (name === "overhang" || name === "reach" || name === "lip") {
                try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage blocked */ }
                refreshOverhang();
                return;
            }
            if (name === "relief" || name === "depth" || name === "shadows" || name === "lift") {
                try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage blocked */ }
                steadyMap = null;
                frameMaps.clear();      // baked relief depends on these
                if (map) { hide(map); map = null; }
                refreshSteady(true);
                if (name !== "depth") return;
            }
            try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage blocked */ }
            // Preview while dragging, not on every input event.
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
