"use strict";

// Voxel pilot portraits, part 3/3: canvas front end. Painted portraits take priority over the generator: put a 4x4 sheet
// at assets/factions/<faction>/portraits.png (16 equal cells, row by row) or single files .../portraits/01.png..16.png
// (listed by factionPacks, so nothing is probed with 404s). canvasHtml(look, accent) returns a <canvas> that scan()/register()
// fill with VXP.build; every portrait blinks now and then. A look is { faction, v } with v = 0..15 (the preset).
// opts.state (data-state): 0 healthy, 1 wounded, 2 dead, 3 joy, 4 anger; a dead pilot never blinks. setState() changes it live.
const voxelPortrait = (() => {
    const entries = new Set();
    let timer = 0;
    const lookOf = (look) => {
        if (typeof look === 'string') return { faction: look, v: 0, bga: 2 };
        const o = look || { faction: 'terran', v: 0 };
        return {
            faction: o.faction || 'terran',
            v: o.v | 0,
            bgv: (o.bgv != null) ? (o.bgv | 0) : undefined,
            bga: (o.bga != null) ? (o.bga | 0) : 2
        };
    };
    const presetOf = (look) => {
        const p = VXP.preset(look.faction, look.v);
        if (look.bgv != null) p.bgv = look.bgv | 0;
        return p;
    };
    const BGA_SPEED = (typeof heroPortrait !== 'undefined' && heroPortrait.BGA_SPEED)
        ? heroPortrait.BGA_SPEED
        : [0, 0.35, 1, 1.85, 2.8];
    const animOf = (look) => {
        const i = ((look && look.bga != null ? look.bga : 2) | 0);
        return BGA_SPEED[((i % BGA_SPEED.length) + BGA_SPEED.length) % BGA_SPEED.length];
    };
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/"/g, '&quot;');

    // Painted art: one sheet per faction (4x4 cells) or single numbered files; resolves to a drawer or null.
    const loadImg = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
    let cache = {};
    let cacheBust = 0;
    const img = (src) => {
        const key = src + (cacheBust ? ('#b' + cacheBust) : '');
        if (cache[key]) return cache[key];
        const busted = cacheBust ? (src + (src.indexOf('?') >= 0 ? '&' : '?') + 'v=' + cacheBust) : src;
        return (cache[key] = loadImg(busted));
    };
    // Number of paintable variants: the 16 base slots plus any extra portraits/17.png … saved by Asset-Gen (ADD AS NEW).
    function pcount(f) {
        let n = VXP.COUNT;
        if (typeof factionPacks !== 'undefined' && factionPacks.files) factionPacks.files(f).forEach((nm) => { const m = /^portraits\/(\d{2})\.png$/.exec(nm); if (m) n = Math.max(n, parseInt(m[1], 10)); });
        return n;
    }
    const pv = (f, v) => { const n = pcount(f); return (((v | 0) % n) + n) % n; };
    async function painted(f, v, st) {
        if (typeof factionPacks === 'undefined') return null;
        await factionPacks.ready;
        const nn = String(v + 1).padStart(2, '0');
        // Rendered state portrait (wounded / dead / joy / anger from Asset-Gen STATES card): same face, so it replaces the base.
        const sk = ['', 'wounded', 'dead', 'joy', 'anger'][st | 0];
        if (sk && factionPacks.has(f, 'portraits/' + nn + '_' + sk + '.png')) {
            const sim = await img(factionPacks.url(f, 'portraits/' + nn + '_' + sk + '.png'));
            if (sim) return { img: sim, sx: 0, sy: 0, w: sim.width, h: sim.height, stateArt: true };
        }
        if (factionPacks.has(f, 'portraits.png')) {
            const sh = await img(factionPacks.url(f, 'portraits.png'));
            if (sh) { const cw = Math.floor(sh.width / 4), ch = Math.floor(sh.height / 4); return { img: sh, sx: (v % 4) * cw, sy: Math.floor(v / 4) * ch, w: cw, h: ch }; }
        }
        const name = 'portraits/' + nn + '.png';
        if (factionPacks.has(f, name)) {
            const im = await img(factionPacks.url(f, name));
            if (im) {
                const art = { img: im, sx: 0, sy: 0, w: im.width, h: im.height };
                const nname = 'normals/' + String(v + 1).padStart(2, '0') + '.png';
                if (factionPacks.has(f, nname)) art.nimg = await img(factionPacks.url(f, nname));   // rendered by Asset-Gen (NORMAL MAP)
                return art;
            }
        }
        return null;
    }

    /** The painted base portrait (single file OR sheet cell) as a PNG data URL, flattened onto the key colour; null if none. */
    async function artDataUrl(f, v) {
        const a = await painted(f, ((v | 0) % VXP.COUNT + VXP.COUNT) % VXP.COUNT, 0);
        if (!a) return null;
        const c = document.createElement('canvas');
        c.width = a.w; c.height = a.h;
        const x = c.getContext('2d');
        x.fillStyle = '#FF00FF'; x.fillRect(0, 0, a.w, a.h);
        x.imageSmoothingEnabled = false;
        x.drawImage(a.img, a.sx, a.sy, a.w, a.h, 0, 0, a.w, a.h);
        try { return c.toDataURL('image/png'); } catch (err) { return null; }
    }

    // ---- Portrait light: a directional light shades the painted bust through its normal map -------------------------
    // Normal map = file from Asset-Gen when present, else derived from luminance + silhouette (same recipe as the bridge).
    const LIGHT_KEY = 'vf_portrait_light_v1';
    const LIGHT_DEF = { on: false, angle: 135, height: 45, intensity: 0.9, ambient: 0.55, color: '#ffffff', steps: 6, ver: 1 };
    let light = Object.assign({}, LIGHT_DEF);
    try { Object.assign(light, JSON.parse(localStorage.getItem(LIGHT_KEY) || '{}'), { ver: 1 }); } catch (err) { /* ignore */ }
    const getLight = () => Object.assign({}, light);
    function normalsOf(a) {
        if (a.nrm) return a.nrm;
        const w = a.w, h = a.h, n = new Float32Array(w * h * 3);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(a.img, a.sx, a.sy, a.w, a.h, 0, 0, w, h);
        const px = x.getImageData(0, 0, w, h).data;
        if (a.nimg) {
            const c2 = document.createElement('canvas');
            c2.width = w; c2.height = h;
            const x2 = c2.getContext('2d', { willReadFrequently: true });
            x2.imageSmoothingEnabled = false;
            x2.drawImage(a.nimg, 0, 0, a.nimg.width, a.nimg.height, 0, 0, w, h);
            const nd = x2.getImageData(0, 0, w, h).data;
            for (let i = 0; i < w * h; i++) {
                const nx = nd[i * 4] / 127.5 - 1, ny = nd[i * 4 + 1] / 127.5 - 1, nz = nd[i * 4 + 2] / 127.5 - 1, l = Math.hypot(nx, ny, nz) || 1;
                n[i * 3] = nx / l; n[i * 3 + 1] = ny / l; n[i * 3 + 2] = nz / l;
            }
            return (a.nrm = n);
        }
        // derived: height = luminance + rounded silhouette bulge
        const box = (src, r) => {
            const t = new Float32Array(w * h), o = new Float32Array(w * h);
            for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) { let s = 0, k = 0; for (let d = -r; d <= r; d++) { const q = xx + d; if (q >= 0 && q < w) { s += src[yy * w + q]; k++; } } t[yy * w + xx] = s / k; }
            for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) { let s = 0, k = 0; for (let d = -r; d <= r; d++) { const q = yy + d; if (q >= 0 && q < h) { s += t[q * w + xx]; k++; } } o[yy * w + xx] = s / k; }
            return o;
        };
        const lum = new Float32Array(w * h), al = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) { lum[i] = (0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2]) / 255; al[i] = px[i * 4 + 3] >= 128 ? 1 : 0; }
        const lb = box(lum, 1);
        let ab = box(al, Math.max(3, Math.round(w / 16))); ab = box(ab, Math.max(2, Math.round(w / 24)));
        const hm = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) hm[i] = 0.55 * lb[i] + 1.3 * ab[i];
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
            const i = yy * w + xx;
            const dx = (hm[yy * w + Math.min(w - 1, xx + 1)] - hm[yy * w + Math.max(0, xx - 1)]) * 0.5;
            const dy = (hm[Math.min(h - 1, yy + 1) * w + xx] - hm[Math.max(0, yy - 1) * w + xx]) * 0.5;
            const nx = -dx * 8.8, ny = -dy * 8.8, l = Math.hypot(nx, ny, 1);
            n[i * 3] = nx / l; n[i * 3 + 1] = ny / l; n[i * 3 + 2] = 1 / l;
        }
        return (a.nrm = n);
    }
    /** The portrait picture with the light applied (cached per light settings); the plain picture when the light is off. */
    function litSource(a) {
        if (!light.on || !a || !a.img) return null;
        if (a.litVer === light.ver && a.lit) return a.lit;
        const w = a.w, h = a.h, nrm = normalsOf(a);
        const c = a.lit || document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.clearRect(0, 0, w, h);
        x.imageSmoothingEnabled = false;
        x.drawImage(a.img, a.sx, a.sy, a.w, a.h, 0, 0, w, h);
        const id = x.getImageData(0, 0, w, h), d = id.data;
        const ang = light.angle * Math.PI / 180, el = Math.max(5, Math.min(85, light.height)) * Math.PI / 180;
        const lx = Math.cos(ang) * Math.cos(el), ly = -Math.sin(ang) * Math.cos(el), lz = Math.sin(el);
        const col = [1, 3, 5].map((k) => parseInt((light.color || '#ffffff').substr(k, 2), 16) / 255);
        const st = Math.max(0, light.steps | 0);
        for (let i = 0; i < w * h; i++) {
            if (d[i * 4 + 3] === 0) continue;
            let df = nrm[i * 3] * lx + nrm[i * 3 + 1] * ly + nrm[i * 3 + 2] * lz;
            df = df > 0 ? df : 0;
            if (st > 1) df = Math.round(df * (st - 1)) / (st - 1);   // hard pixel-art light bands
            for (let k = 0; k < 3; k++) {
                const v = d[i * 4 + k] * (light.ambient + light.intensity * df * col[k]);
                d[i * 4 + k] = v > 255 ? 255 : v;
            }
        }
        x.putImageData(id, 0, 0);
        a.lit = c; a.litVer = light.ver;
        return c;
    }
    function setLight(o) {
        Object.assign(light, o || {});
        light.ver++;
        try { const s = Object.assign({}, light); delete s.ver; localStorage.setItem(LIGHT_KEY, JSON.stringify(s)); } catch (err) { /* ignore */ }
        for (const e of entries) {
            if (!e.canvas || !e.canvas.isConnected) continue;
            if (e.fixedArt && e.fixedArt.apply) e.fixedArt.apply();
            else if (e.art) drawPainted(e, e.art);
        }
    }
    /** Drop painted image cache and re-apply overrides on live canvases (after Asset-Gen accept). */
    function invalidatePainted() {
        cache = {};
        cacheBust = Date.now();
        for (const e of entries) {
            if (!e.canvas || !e.canvas.isConnected) continue;
            e.painted = false;
            e.art = null;
            e.head = null;
            e.lastK = null;
            let look = null;
            try { look = JSON.parse(e.canvas.dataset.look); } catch (err) { look = null; }
            look = lookOf(look);
            if (e.fixedArt) { if (e.fixedArt.apply) e.fixedArt.apply(); continue; }
            loadPainted(e, look, true);
        }
    }
    // A painted portrait with a transparent background (Asset-Gen output) is a head layer like the voxel one: it is
    // composited over the live animated faction backdrop every frame instead of being frozen as a flat picture.
    function hasAlpha(a) {
        if (a.alpha != null) return a.alpha;
        a.alpha = false;
        try {
            const c = document.createElement('canvas');
            c.width = a.w; c.height = a.h;
            const x = c.getContext('2d', { willReadFrequently: true });
            x.drawImage(a.img, a.sx, a.sy, a.w, a.h, 0, 0, a.w, a.h);
            const d = x.getImageData(0, 0, a.w, a.h).data;
            let clear = 0, n = 0;
            for (let i = 3; i < d.length; i += 4) { n++; if (d[i] < 250) clear++; }
            a.alpha = clear > n * 0.02;
            // The bust must run to the bottom edge: measure the lowest opaque row and push the picture down by the gap.
            let last = -1;
            for (let y = a.h - 1; y >= 0 && last < 0; y--) for (let x = 0; x < a.w; x++) if (d[(y * a.w + x) * 4 + 3] > 200) { last = y; break; }
            a.dy = (a.alpha && last >= 0) ? (a.h - 1 - last) : 0;
        } catch (err) { a.alpha = false; }
        return a.alpha;
    }
    function drawPaintedAlpha(e) {
        const a = e.art, W = VXP.W, H = VXP.H;
        const spd = (e.animSpeed != null) ? e.animSpeed : 1;
        const t = (reduceMotion() || spd <= 0) ? 0 : ((performance.now() - e.t0) / 1000) * spd;
        const bg = VXP.background(e.preset.faction, t, e.accent, e.preset.bgv);
        const Q = 28;
        for (let i = 0; i < bg.length; i += 4) { bg[i] = Math.round(bg[i] / Q) * Q; bg[i + 1] = Math.round(bg[i + 1] / Q) * Q; bg[i + 2] = Math.round(bg[i + 2] / Q) * Q; bg[i + 3] = 255; }
        if (!e.bgCv) { e.bgCv = document.createElement('canvas'); e.bgCv.width = W; e.bgCv.height = H; e.bgImg = e.bgCv.getContext('2d').createImageData(W, H); }
        e.bgImg.data.set(bg);
        e.bgCv.getContext('2d').putImageData(e.bgImg, 0, 0);
        if (e.canvas.width !== a.w) { e.canvas.width = a.w; e.canvas.height = a.h; }
        e.ctx.imageSmoothingEnabled = false;
        e.ctx.filter = 'none';
        e.ctx.drawImage(e.bgCv, 0, 0, W, H, 0, 0, a.w, a.h);
        if ((e.state === 1 || e.state === 2) && !a.stateArt && 'filter' in e.ctx) e.ctx.filter = e.state === 2 ? 'grayscale(0.7) brightness(0.65)' : 'sepia(0.35) saturate(1.4) hue-rotate(-20deg)';
        // Idle animation of a painted pilot (hard pixel steps, tempo = backdrop speed, still at speed 0 / reduced motion):
        //  - breathing: the bust grows 2 px taller on every second beat, anchored on the bottom edge;
        // Eased 3-step breathing (0/1/2 px, ~3.2 s period), anchored at the bottom edge.
        const bph = t > 0 ? ((t / 3.2) % 1) : 0;
        const lift = t > 0 ? [0, 1, 2, 2, 1, 0][Math.floor(bph * 6)] : 0, dy = a.dy || 0;
        if (!e.figCv) { e.figCv = document.createElement('canvas'); }
        if (e.figCv.width !== a.w || e.figCv.height !== a.h) { e.figCv.width = a.w; e.figCv.height = a.h; }
        const fx = e.figCv.getContext('2d');
        fx.imageSmoothingEnabled = false;
        fx.globalCompositeOperation = 'source-over';
        fx.clearRect(0, 0, a.w, a.h);
        const ls = litSource(a);   // directional light through the normal map (LIGHT card); plain picture when off
        if (ls) fx.drawImage(ls, 0, 0, a.w, a.h, 0, dy, a.w, a.h);
        else fx.drawImage(a.img, a.sx, a.sy, a.w, a.h, 0, dy, a.w, a.h);
        // Light animations (glow pulse, glitch band, light sweep) removed on purpose: only breathing remains.
        e.ctx.drawImage(e.figCv, 0, 0, a.w, a.h, 0, -lift, a.w, a.h + lift);
        e.ctx.filter = 'none';
    }
    /** Look up the painted portrait first; the procedural voxel face is only drawn when there is none (no flash of the original). */
    function loadPainted(e, look, redrawProcedural) {
        e.pending = true;
        return painted(look.faction, pv(look.faction, look.v), e.state).then((a) => {
            e.pending = false;
            if (!e.canvas.isConnected || e.fixedArt) return;
            if (a) drawPainted(e, a);
            else if (redrawProcedural) draw(e, false);
        }, () => { e.pending = false; if (e.canvas.isConnected && !e.fixedArt) draw(e, false); });
    }
    function drawPainted(e, a) {
        if (e.nobg) {
            // Backdrop-free use (HUD plate, pilot overlays): only a transparent painted portrait can stand in for the voxel one.
            if (!hasAlpha(a)) return;
            e.painted = true;
            e.art = a;
            e.canvas.width = a.w; e.canvas.height = a.h;
            e.ctx.imageSmoothingEnabled = false;
            e.ctx.clearRect(0, 0, a.w, a.h);
            const ls = litSource(a);
            if (ls) e.ctx.drawImage(ls, 0, 0, a.w, a.h, 0, a.dy || 0, a.w, a.h);
            else e.ctx.drawImage(a.img, a.sx, a.sy, a.w, a.h, 0, a.dy || 0, a.w, a.h);
            return;
        }
        if (hasAlpha(a)) {
            e.painted = false;
            e.art = a;
            drawPaintedAlpha(e);
            return;
        }
        e.painted = true;
        e.art = a;
        e.ctx.filter = 'none';
        e.canvas.width = a.w; e.canvas.height = a.h;
        e.ctx.imageSmoothingEnabled = false;
        if ((e.state === 1 || e.state === 2) && !a.stateArt && 'filter' in e.ctx) e.ctx.filter = e.state === 2 ? 'grayscale(0.7) brightness(0.65)' : 'sepia(0.35) saturate(1.4) hue-rotate(-20deg)';
        const ls2 = litSource(a);
        if (ls2) e.ctx.drawImage(ls2, 0, 0, a.w, a.h, 0, 0, a.w, a.h);
        else e.ctx.drawImage(a.img, a.sx, a.sy, a.w, a.h, 0, 0, a.w, a.h);
    }
    // The pilot (head layer, transparent background) is built once per blink state; the faction backdrop is repainted
    // every animation frame behind it (voxel-portrait-bg.js).
    const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    // coarse canvases (the small picker tiles) are drawn at half resolution: 2x2 averaged, shown with hard pixels.
    function present(e) {
        if (!e.coarse) { e.ctx.putImageData(e.img, 0, 0); return; }
        const W = VXP.W, H = VXP.H, w = W >> 1, h = H >> 1, src = e.img.data;
        if (e.canvas.width !== w) { e.canvas.width = w; e.canvas.height = h; }
        if (!e.small) e.small = e.ctx.createImageData(w, h);
        const d = e.small.data;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const o = (y * w + x) * 4;
            for (let c = 0; c < 3; c++) {
                const i = (y * 2 * W + x * 2) * 4 + c;
                d[o + c] = (src[i] + src[i + 4] + src[i + W * 4] + src[i + W * 4 + 4]) >> 2;
            }
            d[o + 3] = 255;
        }
        e.ctx.putImageData(e.small, 0, 0);
    }
    // Rows rendered above the 48x54 head buffer: at SC 0.74 the canvas top samples ~17 rows above it,
    // so tall helmets / hats show in full instead of ending in a flat cut.
    const HEAD_PAD = 18, HEAD_SIDE = 10;
    // The bust must reach the bottom edge: columns whose body ends a few rows early are extended down with their last pixel.
    // The upper body then flares sideways (a shoulder slope) so the torso reaches both frame edges at the bottom row.
    function widenShoulders(buf, W) {
        const rows = VXP.H + HEAD_PAD, y0 = rows - 12;
        const A = (x, y) => buf[(y * W + x) * 4 + 3] > 200;
        const bounds = (y) => { let l = -1, r = -1; for (let x = 0; x < W; x++) if (A(x, y)) { if (l < 0) l = x; r = x; } return [l, r]; };
        const b0 = bounds(y0);
        if (b0[0] < 0) return;
        const put = (x, y, sx, sy) => { const q = (y * W + x) * 4, o = (sy * W + sx) * 4; buf[q] = buf[o]; buf[q + 1] = buf[o + 1]; buf[q + 2] = buf[o + 2]; buf[q + 3] = 255; };
        for (let y = y0 + 1; y < rows; y++) {
            const t = (y - y0) / (rows - 1 - y0), b = bounds(y);
            if (b[0] < 0) continue;
            const nl = Math.min(b[0], Math.round(b0[0] * (1 - t))), nr = Math.max(b[1], Math.round(b0[1] + (W - 1 - b0[1]) * t));
            for (let x = nl; x < b[0]; x++) put(x, y, Math.min(W - 1, b[0] + 3), y);
            for (let x = b[1] + 1; x <= nr; x++) put(x, y, Math.max(0, b[1] - 3), y);
            if (nl < b[0]) put(nl, y, b[0], y);          // the existing dark outline pixel marks the new edge
            if (nr > b[1]) put(nr, y, b[1], y);
        }
    }
    function fillBottom(buf, W) {
        const H = VXP.H, rows = H + HEAD_PAD;
        for (let x = 0; x < W; x++) {
            let last = -1;
            for (let y = rows - 1; y >= rows - 16; y--) if (buf[(y * W + x) * 4 + 3] > 200) { last = y; break; }
            if (last < 0) continue;
            // The last opaque row is the dark outline: replicate the fill colour two rows above instead, so no black bars appear,
            // and let the fill replace the outline row (the bust runs off the frame there).
            const src = Math.max(0, last - 2);
            const o = (src * W + x) * 4;
            for (let y = last - 1; y < rows; y++) {
                const q = (y * W + x) * 4;
                buf[q] = buf[o]; buf[q + 1] = buf[o + 1]; buf[q + 2] = buf[o + 2]; buf[q + 3] = 255;
            }
        }
    }
    function draw(e, blink) {
        if (e.painted || e.pending) return;   // pending: a painted (new) portrait is being looked up: never flash the old procedural face
        if (e.art && e.art.alpha && !e.nobg) { drawPaintedAlpha(e); return; }
        if (!e.art && !e.coarse && e.canvas.width !== VXP.W) { e.canvas.width = VXP.W; e.canvas.height = VXP.H; }   // back from a painted (larger) canvas
        const k = blink ? 1 : 0;
        if (e.nobg && e.lastK === k) return;   // backdrop-free portrait: nothing animates except the blink, repaint only on change
        e.lastK = k;
        if (!e.head) e.head = [null, null];
        if (!e.head[k]) {
            // The head buffer gets HEAD_SIDE extra columns on each side: after the 0.74 scale the buffer edge would otherwise end
            // short of the frame, and the torso must run to both frame edges.
            const raw = VXP.build(e.preset, e.accent, blink, true, e.state, HEAD_PAD), W0 = VXP.W, W2 = W0 + 2 * HEAD_SIDE, rows = VXP.H + HEAD_PAD;
            const wide = new Uint8ClampedArray(W2 * rows * 4);
            for (let y = 0; y < rows; y++) wide.set(raw.subarray(y * W0 * 4, (y + 1) * W0 * 4), (y * W2 + HEAD_SIDE) * 4);
            fillBottom(wide, W2);
            widenShoulders(wide, W2);
            e.head[k] = wide;
        }
        if (!e.img) e.img = e.ctx.createImageData(VXP.W, VXP.H);
        const spd = (e.animSpeed != null) ? e.animSpeed : 1;
        const t = (reduceMotion() || spd <= 0) ? 0 : ((performance.now() - e.t0) / 1000) * spd;
        const head = e.head[k], dst = e.img.data;
        const bg = e.nobg ? new Uint8ClampedArray(VXP.W * VXP.H * 4) : VXP.background(e.preset.faction, t, e.accent, e.preset.bgv);
        // In the portrait picker the selected tile shows the full, brighter backdrop and the others a subdued one
        // (the pilots themselves stay equally bright).
        const pick = e.canvas.closest && e.canvas.closest('.pp-pick');
        if (pick) { const bk = pick.classList.contains('selected') ? 1.18 : 0.5; for (let i = 0; i < bg.length; i += 4) { bg[i] *= bk; bg[i + 1] *= bk; bg[i + 2] *= bk; } }
        // Backdrop gradients are posterised into hard colour bands (no soft ramps), like the rest of the pixel art.
        const Q = 28;
        for (let i = 0; i < bg.length; i += 4) { bg[i] = Math.round(bg[i] / Q) * Q; bg[i + 1] = Math.round(bg[i + 1] / Q) * Q; bg[i + 2] = Math.round(bg[i + 2] / Q) * Q; }
        // The pilot sits a little smaller (anchored a few rows above the bottom edge, not on it)
        // so the faction world shows all around the head, chin included.
        const SC = 0.74, W = VXP.W, H = VXP.H, cx = W / 2, by = H - 1;   // anchored on the bottom edge: the bust runs off the frame like the backdrop
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const o = (y * W + x) * 4, sx = Math.round(cx + (x - cx) / SC), sy = Math.round(by + (y - by) / SC);
            const ho = sx >= -HEAD_SIDE && sy >= -HEAD_PAD && sx < W + HEAD_SIDE && sy < H ? ((sy + HEAD_PAD) * (W + 2 * HEAD_SIDE) + sx + HEAD_SIDE) * 4 : -1, a = ho < 0 ? 0 : head[ho + 3] / 255;
            if (e.nobg) { dst[o] = ho < 0 ? 0 : head[ho]; dst[o + 1] = ho < 0 ? 0 : head[ho + 1]; dst[o + 2] = ho < 0 ? 0 : head[ho + 2]; dst[o + 3] = Math.round(a * 255); continue; }
            dst[o] = ho < 0 ? bg[o] : head[ho] * a + bg[o] * (1 - a);
            dst[o + 1] = ho < 0 ? bg[o + 1] : head[ho + 1] * a + bg[o + 1] * (1 - a);
            dst[o + 2] = ho < 0 ? bg[o + 2] : head[ho + 2] * a + bg[o + 2] * (1 - a);
            dst[o + 3] = e.nobg ? Math.round(a * 255) : 255;
        }
        present(e);
    }
    // Body stage-scale transforms make IntersectionObserver false-negative in Safari /
    // Firefox; treat IO as a hint and confirm with a viewport rect before skipping.
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((list) => list.forEach((r) => { if (r.target.__vx) r.target.__vx.vis = r.isIntersecting; })) : null;
    function onScreen(el) {
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight || document.documentElement.clientHeight || 0;
        const vw = window.innerWidth || document.documentElement.clientWidth || 0;
        return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
    }
    function register(canvas) {
        if (canvas.__vx || !canvas.getContext) return;
        const nobg = canvas.dataset.nobg === '1';
        const ctx = canvas.getContext('2d', { alpha: !!nobg });
        if (!ctx) return;   // no Canvas2D (ancient / locked-down browsers)
        let look = null;
        try { look = JSON.parse(canvas.dataset.look); } catch (err) { look = null; }
        look = lookOf(look);
        ctx.imageSmoothingEnabled = false;
        if ('mozImageSmoothingEnabled' in ctx) ctx.mozImageSmoothingEnabled = false;
        if ('webkitImageSmoothingEnabled' in ctx) ctx.webkitImageSmoothingEnabled = false;
        if ('msImageSmoothingEnabled' in ctx) ctx.msImageSmoothingEnabled = false;
        const e = {
            canvas, ctx, preset: presetOf(look), accent: canvas.dataset.accent || null,
            next: performance.now() + 1500 + Math.random() * 3500,
            coarse: canvas.dataset.coarse === '1', nobg: nobg,
            state: Math.max(0, Math.min(4, parseInt(canvas.dataset.state, 10) || 0)),
            blinkUntil: 0, t0: performance.now() - Math.random() * 4000, vis: true,
            animSpeed: animOf(look), bga: look.bga
        };
        canvas.__vx = e;
        entries.add(e);
        if (io) io.observe(canvas);
        e.pending = true;
        loadPainted(e, look, true);
        if (!timer) timer = requestAnimationFrame(loop);
    }
    /** Live-update face / backdrop / animation without remounting the canvas. */
    function setLook(canvas, look) {
        const e = canvas && canvas.__vx;
        if (!e) return;
        look = lookOf(look);
        try { canvas.dataset.look = JSON.stringify(look); } catch (err) { /* ignore */ }
        e.preset = presetOf(look);
        e.animSpeed = animOf(look);
        e.bga = look.bga;
        e.head = null;
        e.lastK = null;
        e.painted = false;
        e.art = null;
        loadPainted(e, look, true);
    }
    // rAF (not setInterval): stays in sync with the compositor across Chrome / Firefox / Safari / Edge.
    let lastTick = 0;
    function loop(now) {
        timer = 0;
        if (!entries.size) return;
        if (now - lastTick >= 90) {
            lastTick = now;
            tick(now);
        }
        if (entries.size) timer = requestAnimationFrame(loop);
    }
    function tick(now) {
        now = now || performance.now();
        for (const e of entries) {
            if (!e.canvas.isConnected) { entries.delete(e); if (io) io.unobserve(e.canvas); continue; }
            if (e.painted || document.hidden) continue;
            if (e.vis === false && !onScreen(e.canvas)) continue;
            if (now >= e.next && e.state !== 2) { e.blinkUntil = now + 130; e.next = now + 3000 + Math.random() * 4000; }
            draw(e, now < e.blinkUntil);
        }
    }
    /** Switch a live portrait's expression (0 healthy, 1 wounded/pain, 2 dead, 3 joy, 4 anger) and repaint at once. */
    function setState(canvas, state) {
        const e = canvas && canvas.__vx;
        const s = Math.max(0, Math.min(4, state | 0));
        if (!e || e.state === s) return;
        e.state = s;
        e.head = null;
        e.lastK = null;
        if (s === 2) e.blinkUntil = 0;
        if (e.painted || e.art) {
            // painted portrait: swap to the rendered state file when there is one (else the base picture + filter)
            let lk = null; try { lk = lookOf(JSON.parse(e.canvas.dataset.look)); } catch (err) { lk = null; }
            if (lk) painted(lk.faction, pv(lk.faction, lk.v), s).then((a) => { if (a && e.canvas.isConnected && !e.fixedArt) drawPainted(e, a); });
            else if (e.art) drawPainted(e, e.art);
            return;
        }
        draw(e, false);
    }
    const scan = (root) => (root || document).querySelectorAll('canvas.vx-portrait').forEach(register);
    function observe() {
        new MutationObserver((muts) => {
            for (const m of muts) m.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches && n.matches('canvas.vx-portrait')) register(n); else if (n.querySelectorAll) scan(n); } });
        }).observe(document.documentElement, { childList: true, subtree: true });
        const st = document.createElement('style');
        // image-rendering stack: Firefox (-moz-crisp-edges), Safari (-webkit-optimize-contrast),
        // Chrome/Edge (pixelated), legacy IE (nearest-neighbor). Avoid CSS filter on canvas ancestors —
        // Safari freezes putImageData updates under filter.
        st.textContent = [
            'canvas.hero-portrait.vx-portrait{display:block;width:100%;height:auto;image-rendering:-moz-crisp-edges;image-rendering:-webkit-optimize-contrast;image-rendering:pixelated;image-rendering:crisp-edges;-ms-interpolation-mode:nearest-neighbor;object-fit:cover;object-position:50% 0}',
            '.pp-pick canvas.hero-portrait.vx-portrait{width:100%!important;height:100%!important;object-fit:contain!important;object-position:50% 50%!important}',
            '.profile-pilot-portrait canvas.hero-portrait.vx-portrait{width:100%!important;height:100%!important;object-fit:cover!important;object-position:50% 0!important}',
            '.pp-pick.selected{filter:none!important}'
        ].join('');
        document.head.appendChild(st);
        scan(document);
    }
    function canvasHtml(look, accent, opts) {
        return `<canvas class="hero-portrait vx-portrait" width="${VXP.W}" height="${VXP.H}" data-look='${esc(JSON.stringify(lookOf(look)))}'${accent ? ` data-accent="${esc(accent)}"` : ''}${opts && opts.coarse ? ' data-coarse="1"' : ''}${opts && opts.nobg ? ' data-nobg="1"' : ''}${opts && opts.state ? ` data-state="${opts.state | 0}"` : ''} role="img" aria-label="Pilot portrait"></canvas>`;
    }
    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observe); else observe();
    }
    /**
     * Show a given image (Asset-Gen result, still on its chroma-key background) in a live portrait canvas.
     * The key colour is cut out and the faction backdrop animates behind it, exactly like an accepted portrait;
     * opts.showKey keeps the raw key background instead (toggle in the editor).
     */
    function showArt(canvas, dataUrl, opts) {
        opts = opts || {};
        register(canvas);
        const e = canvas && canvas.__vx;
        if (!e || !dataUrl) return;
        const im = new Image();
        im.onload = () => {
            if (!canvas.isConnected) return;
            const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
            const raw = document.createElement('canvas');
            raw.width = w; raw.height = h;
            raw.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0);
            const art = { img: raw, sx: 0, sy: 0, w, h };   // Asset-Gen results are RGBA already: the alpha channel is all we use
            e.fixedArt = { apply: () => { e.painted = false; e.art = null; e.head = null; e.lastK = null; drawPainted(e, art); } };
            e.fixedArt.apply();
        };
        im.src = dataUrl;
    }
    return { artDataUrl, canvasHtml, register, scan, draw, setState, setLook, invalidatePainted, showArt, setLight, getLight };
})();
