"use strict";

// Category icons as vectors; applied game-wide by IconRenderer.vectorIconUrl (also used by the Dev Library).
window.VF_VECTOR_ICONS = {
    body: {
    weapons: '<path d="M4 20 L20 4 M14 4 H20 V10 M6 12 L12 18 M3 21 L7 17"/><circle cx="19" cy="5" r="1.6" fill="currentColor"/>',
    defense: '<path d="M12 3 L20 6 V12 C20 17 16.5 20 12 22 C7.5 20 4 17 4 12 V6 Z"/><path d="M12 7 V17 M8 11 H16"/>',
    energy: '<path d="M13 2 L5 13 H11 L10 22 L19 10 H13 Z" fill="currentColor" fill-opacity=".45"/>',
    abilities: '<path d="M12 2 L22 12 L12 22 L2 12 Z"/><circle cx="12" cy="12" r="3.5" fill="currentColor" fill-opacity=".3"/><path d="M12 6 V8.5 M12 15.5 V18 M6 12 H8.5 M15.5 12 H18"/>',
    ships: '<path d="M12 2 L16 10 L22 15 V18 L15 16 L14 21 H10 L9 16 L2 18 V15 L8 10 Z" fill="currentColor" fill-opacity=".4"/>',
    resources: '<path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z" fill="currentColor" fill-opacity=".4"/><path d="M3 7 L12 12 L21 7 M12 12 V22"/>',
    upgrades: '<path d="M12 3 L19 11 H14.5 V21 H9.5 V11 H5 Z" fill="currentColor" fill-opacity=".45"/><path d="M6 21 H18"/>',
    credits: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".4"/><path d="M15.5 9 A4.5 4.5 0 1 0 15.5 15"/>',
    scrap: '<path d="M4 8 L12 4 L20 8 L18 17 L9 20 L5 15 Z" fill="currentColor" fill-opacity=".4"/><path d="M9 10 L15 12 M8 15 L14 14"/>',
    ore: '<path d="M3 17 L7 8 L13 5 L20 10 L21 17 L12 20 Z" fill="currentColor" fill-opacity=".4"/><path d="M7 8 L12 12 L20 10 M12 12 V20"/>',
    crystal: '<path d="M12 2 L19 9 L12 22 L5 9 Z" fill="currentColor" fill-opacity=".4"/><path d="M5 9 H19 M9 9 L12 2 L15 9 L12 22 Z"/>',
    voltex: '<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".4"/><path d="M13 5 L8 13 H12 L11 19 L16 11 H12 Z" fill="currentColor" fill-opacity=".5"/>',
    speed: '<path d="M3 12 H9 M2 8 H8 M2 16 H8"/><path d="M11 5 L21 12 L11 19 L14 12 Z" fill="currentColor" fill-opacity=".45"/>',
    damage: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5" fill="currentColor" fill-opacity=".45"/><path d="M12 1.5 V5 M12 19 V22.5 M1.5 12 H5 M19 12 H22.5"/>',
    health: '<path d="M12 21 C5 16 3 12 3 8.5 A4.5 4.5 0 0 1 12 6.5 A4.5 4.5 0 0 1 21 8.5 C21 12 19 16 12 21 Z" fill="currentColor" fill-opacity=".45"/>'
},
    color: { credits: '#ffd24a', scrap: '#b8b0a0', ore: '#c49a4a', crystal: '#6ec8e8', voltex: '#c86ef0', health: '#ff4a6a', speed: '#7ee8a0', damage: '#ff9a3c', weapons: '#ff9a3c', defense: '#4fb3ff', energy: '#ffe14a', abilities: '#b784ff', ships: '#52e0d0', resources: '#6fe07a', upgrades: '#ff6fae' },
    map: { resCredits: 'credits', menuCredits: 'credits', resScrap: 'scrap', resOre: 'ore', resCrystal: 'crystal', resVoltex: 'voltex', statHealth: 'health', statSpeed: 'speed', statDamage: 'damage', statWeapon: 'weapons', menuWeapons: 'weapons', statArmor: 'defense', menuDefense: 'defense', statShield: 'defense', statEnergy: 'energy',
        statAbilities: 'abilities', menuAbilities: 'abilities', hsShip: 'ships', menuShips: 'ships', hsStores: 'resources', hsUpgrade: 'upgrades' }
};


// IconRenderer methods, split from icon-renderer.js.
extendClass(IconRenderer, {
    /**
     * Global category color code — weapon/defense/ability/energy icons use a
     * consistent hue everywhere they appear (loadout chips, hangar, ship
     * editor, ...) instead of all sharing the same neutral theme tint, so a
     * category reads at a glance regardless of which screen shows it.
     */
    getModuleKindColor(kind) {
        const colors = {
            weapon: '#ff6a4a',
            defense: '#4ac8ff',
            ability: '#c08cff',
            energy: '#ffd24a'
        };
        return colors[String(kind || '').toLowerCase()] || null;
    },

    getThemeTint() {
        try {
            if (typeof colorManager !== 'undefined' && colorManager.getCurrentOverlayColor) {
                const c = colorManager.getCurrentOverlayColor();
                if (c && c.charAt(0) === '#') return c;
            }
            const root = getComputedStyle(document.documentElement);
            const props = ['--color-basecolor', '--current-primary', '--color-primary', '--color-text'];
            for (let i = 0; i < props.length; i++) {
                const v = root.getPropertyValue(props[i]).trim();
                if (!v) continue;
                if (v.charAt(0) === '#') return v;
                const probe = document.createElement('div');
                probe.style.color = v;
                probe.style.display = 'none';
                document.body.appendChild(probe);
                const rgb = getComputedStyle(probe).color;
                document.body.removeChild(probe);
                const m = rgb && rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                if (m) {
                    const hex = '#' + [m[1], m[2], m[3]].map((n) => {
                        const h = Number(n).toString(16);
                        return h.length === 1 ? '0' + h : h;
                    }).join('');
                    return hex;
                }
            }
        } catch (e) { /* ignore */ }
        return '#80ff80';
    },

    clearCache() {
        this._cache = {};
        this._colorCache = {};
    },

    escapeAttr(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    },

    /**
     * Human label for icon keys (tooltips / a11y).
     * Optional override via IconLabels[key].
     */
    labelFor(key) {
        const k = String(key || '');
        if (!k) return '';
        if (typeof IconLabels !== 'undefined' && IconLabels && IconLabels[k]) {
            return String(IconLabels[k]);
        }
        let s = k;
        if (s.indexOf('ability_') === 0) s = s.slice(8);
        else if (s.indexOf('shot') === 0 && s.length > 4 && s.charAt(4) === s.charAt(4).toUpperCase()) {
            s = 'SHOT_' + s.slice(4);
        } else if (s.indexOf('stat') === 0 && s.length > 4) s = s.slice(4);
        else if (s.indexOf('menu') === 0 && s.length > 4) s = s.slice(4);
        else if (s.indexOf('hs') === 0 && s.length > 2 && s.charAt(2) === s.charAt(2).toUpperCase()) {
            s = s.slice(2);
        } else if (s.indexOf('res') === 0 && s.length > 3 && s.charAt(3) === s.charAt(3).toUpperCase()) {
            s = s.slice(3);
        } else if (s.indexOf('galaxy') === 0 && s.length > 6) s = s.slice(6);
        else if (s.indexOf('faction') === 0 && s.length > 7) s = s.slice(7);
        s = s
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .toUpperCase();
        return s || k.toUpperCase();
    },

    applyTip(el, key, tipLabel) {
        if (!el) return;
        const label = tipLabel != null ? String(tipLabel) : this.labelFor(key);
        if (!label) return;
        el.setAttribute('data-ui-tip', label);
        el.classList.add('ui-icon-tip');
        if (el.removeAttribute) el.removeAttribute('title');
        if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', label);
    },

    /** Vector replacements for the category pixel icons (game-wide). Off with localStorage vf_vector_icons = '0'. */
    vectorIconUrl(key, size, tint) {
        const V = window.VF_VECTOR_ICONS;
        if (!V) return null;
        try { if (localStorage.getItem('vf_vector_icons') === '0') return null; } catch (e) { /* default on */ }
        const base = String(key || '').replace(/@(?:[24]x|d)$/, '');
        const id = V.map[base];
        if (!id || !V.body[id]) return null;
        const col = tint || V.color[id];
        const ck = 'vec|' + id + '|' + col;
        if (!this._cache[ck]) {
            const body = V.body[id].replace(/currentColor/g, col);
            // Dark outline underneath (house style for glowing icons), then the coloured shape.
            const dark = V.body[id].replace(/currentColor/g, '#05060a');
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
                `<g stroke="#05060a" stroke-width="4.4">${dark}</g><g stroke="${col}" stroke-width="2.2">${body}</g></svg>`;
            this._cache[ck] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        }
        const cssSize = Math.max(16, Math.round((size || 16) / 16) * 16);
        return { url: this._cache[ck], cssSize: cssSize };
    },

    /** Loaded <img> for a vector icon (canvas use); null until decoded, then redraws are requested. */
    vectorIconImage(key, tint) {
        const vec = this.vectorIconUrl(key, 24, tint);
        if (!vec) return null;
        const cache = this._vecImgs || (this._vecImgs = {});
        let rec = cache[vec.url];
        if (!rec) {
            const img = new Image();
            rec = cache[vec.url] = { img: img, ready: false };
            img.onload = () => {
                rec.ready = true;
                // Canvas HUD icons paint once and cache by signature: ask them to repaint.
                try { if (typeof uiManager !== 'undefined') { uiManager._playerStatIconKey = null; uiManager._playerShipIconKey = null; } } catch (e) { /* ignore */ }
                try { window.dispatchEvent(new Event('vf-vector-icons-ready')); } catch (e) { /* ignore */ }
            };
            img.src = vec.url;
        }
        return rec.ready ? rec.img : null;
    },

    toDataUrl(key, size, tint, contrast, brightness, saturation) {
        const vec = this.vectorIconUrl(key, size, tint);
        if (vec) return vec;
        const raw = contrast === false;
        const ic = raw ? false : (Number.isFinite(Number(contrast)) ? Number(contrast) : this.getIconContrast());
        const ib = raw ? false : (Number.isFinite(Number(brightness)) ? Number(brightness) : this.getIconBrightness());
        const is = raw ? false : (Number.isFinite(Number(saturation)) ? Number(saturation) : this.getIconSaturation());
        key = this.detailKey(key, size);
        const png = this.getPngOverride(key);
        const cssSize = Math.max(1, Math.round(size || 16));
        // Snap to sprite grid (16) then ≥2× backing for HiDPI / fractional DPR
        const grid = 16;
        const logical = Math.max(grid, Math.round(cssSize / grid) * grid);
        let dpr = 1;
        try {
            dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? Number(window.devicePixelRatio) : 1;
        } catch (e) { dpr = 1; }
        if (!Number.isFinite(dpr) || dpr < 1) dpr = 1;
        const scale = Math.max(2, Math.ceil(dpr));
        const canvasSize = logical * scale;
        // Faction emblems + any upscale past the authored grid: SVG-as-<img> often
        // bilinear-filters when stretched (reported as "matschig"), even with
        // image-rendering:pixelated. Bake a nearest-neighbor PNG via canvas instead
        // (drawSprite paints whole cells; imageSmoothingEnabled stays false).
        const isFactionEmblem = /^faction[A-Z]/.test(key.replace(/@[24]x$/, ''));
        const spriteForGate = (!png && !isFactionEmblem) ? this.getSprite(key) : null;
        const spriteDim = (spriteForGate && spriteForGate[0]) ? spriteForGate[0].length : 0;
        const needsNnRaster = isFactionEmblem || (spriteDim > 0 && logical > spriteDim);
        if (!png && !needsNnRaster) {
            // 1:1 procedural sprites: SVG is fine (browser paints crispEdges cells).
            const svgKey = key + '|svg|' + (tint || '') + (raw ? '|raw' : ('|ic' + Math.round(ic) + '|ib' + Math.round(ib) + '|is' + Math.round(is)));
            if (this._cache[svgKey]) return { url: this._cache[svgKey], cssSize: logical };
            if (!spriteForGate) return { url: '', cssSize: logical };
            const svgUrl = this.spriteToSvgUrl(spriteForGate, tint, raw ? false : ic, raw ? false : ib, raw ? false : is);
            this._cache[svgKey] = svgUrl;
            return { url: svgUrl, cssSize: logical };
        }
        const cacheKey = key + '|' + canvasSize + '|' + (tint || '') + (raw ? '|raw' : ('|ic' + Math.round(ic) + '|ib' + Math.round(ib) + '|is' + Math.round(is))) + (png ? '|png' : '') + '|nn2';
        if (this._cache[cacheKey]) return { url: this._cache[cacheKey], cssSize: logical };
        const canvas = document.createElement('canvas');
        canvas.width = canvasSize;
        canvas.height = canvasSize;
        const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: false });
        ctx.imageSmoothingEnabled = false;
        if (ctx.mozImageSmoothingEnabled !== undefined) ctx.mozImageSmoothingEnabled = false;
        if (ctx.webkitImageSmoothingEnabled !== undefined) ctx.webkitImageSmoothingEnabled = false;
        if (ctx.msImageSmoothingEnabled !== undefined) ctx.msImageSmoothingEnabled = false;
        if (png) {
            this.drawPng(ctx, png, 0, 0, canvasSize);
        } else {
            const sprite = this.getSprite(key);
            if (!sprite) return { url: '', cssSize: logical };
            this.drawSprite(ctx, sprite, 0, 0, canvasSize, tint, ic, ib, is);
        }
        const url = canvas.toDataURL('image/png');
        this._cache[cacheKey] = url;
        return { url, cssSize: logical };
    },

    /**
     * CSS size whose real screen pixels are a whole multiple of the 16px
     * sprite grid. At fractional display scaling (e.g. 125%) 32 CSS px are
     * 40 device px = 2.5 per sprite pixel, so pixels alternate 2/3 px wide
     * and look distorted. Snap to 16·k device px instead (k ≥ 1).
     * Global Pixel Size: one sprite texel == gp CSS px (× integer k).
     */
    devicePixelSnap(cssPx) {
        let gp = 0;
        try {
            if (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.getGlobalPixelPx) {
                gp = uiAppearanceManager.getGlobalPixelPx() || 0;
            }
        } catch (e) { gp = 0; }
        if (gp > 0) {
            const step = 16 * gp;
            const k = Math.max(1, Math.round((Number(cssPx) || 16) / step));
            return step * k;
        }
        let dpr = 1;
        try { dpr = Number(window.devicePixelRatio) || 1; } catch (e) { dpr = 1; }
        if (!(dpr > 0)) dpr = 1;
        const k = Math.max(1, Math.round((cssPx * dpr) / 16));
        return Math.round((16 * k / dpr) * 1000) / 1000;
    },

    /** Resource icons: fixed resource color (16x16 sprite grid, shown at 16·k px), never theme/faction tinted. */
    resourceIconColor(key) {
        const ids = { menuCredits: 'credits', resCredits: 'credits', resScrap: 'scrap', resOre: 'ore', resCrystal: 'crystal', resVoltex: 'voltex' };
        const id = ids[key];
        if (!id) return null;
        if (id === 'credits') return '#e8c85a';
        try {
            if (typeof economyConfig !== 'undefined' && economyConfig.getResourceColor) return economyConfig.getResourceColor(id);
        } catch (e) { /* ignore */ }
        return null;
    },

    imgHtml(key, size, className, tint, tipLabel) {
        const resTint = this.resourceIconColor(key);
        if (resTint) tint = resTint;
        let jsonTint = null;
        try { if (tint === undefined && typeof IconColors !== 'undefined' && IconColors) jsonTint = IconColors[key] || null; } catch (e) { /* ignore */ }
        if (jsonTint) tint = jsonTint;
        const themed = tint === undefined && !resTint && !jsonTint;
        const resolvedTint = tint === undefined ? this.getThemeTint() : tint;
        // HTML UI icons: nearest-neighbor only — no contrast/brightness/saturation remapping
        const packed = this.toDataUrl(key, size || 16, resolvedTint || null, false, false, false);
        const url = packed && packed.url;
        if (!url) return '';
        const px = this.devicePixelSnap((packed && packed.cssSize) || size || 16);
        const cls = className ? ` class="${className}"` : '';
        const ag = key ? ` data-ag-key="${String(key).replace(/"/g, '')}"` : '';
        const label = tipLabel === false
            ? ''
            : (tipLabel != null ? String(tipLabel) : this.labelFor(key));
        const tipAttr = label ? ` data-ui-tip="${this.escapeAttr(label)}"` : '';
        const alt = this.escapeAttr(label || '');
        // Theme-tinted icons remember how to redraw themselves (see retintThemeIcons).
        const themeAttr = themed ? ` data-ic-theme="${Math.round(size || 16)}" data-ic-tint="${resolvedTint || ''}"` : '';
        const img = `<img${cls}${ag}${themeAttr} src="${url}" width="${px}" height="${px}" alt="${alt}" draggable="false" style="image-rendering:-moz-crisp-edges;image-rendering:pixelated;image-rendering:crisp-edges;width:${px}px;height:${px}px">`;
        if (!label) return img;
        return `<span class="ui-icon-tip"${tipAttr} role="img" aria-label="${alt}">${img}</span>`;
    },

    /**
     * Theme-tinted <img> icons bake the tint into their src when built. After a faction / palette change the
     * ones already on screen would keep the old colour, so redraw every icon whose tint is out of date.
     */
    retintThemeIcons() {
        const tint = this.getThemeTint();
        document.querySelectorAll('img[data-ic-theme]').forEach((img) => {
            if (img.getAttribute('data-ic-tint') === tint) return;
            const packed = this.toDataUrl(img.getAttribute('data-ag-key'), Number(img.getAttribute('data-ic-theme')) || 16, tint || null, false, false, false);
            if (!packed || !packed.url) return;
            img.src = packed.url;
            img.setAttribute('data-ic-tint', tint || '');
        });
    },

    /** Re-tint icons whenever the document's theme variables / faction attributes change. */
    watchTheme() {
        if (this._themeWatch || typeof MutationObserver === 'undefined') return;
        let queued = false;
        this._themeWatch = new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; try { this.retintThemeIcons(); } catch (e) { /* ignore */ } });
        });
        const opts = { attributes: true, attributeFilter: ['style', 'class', 'data-faction', 'data-vf-faction', 'data-vf-boot-theme'] };
        this._themeWatch.observe(document.documentElement, opts);
        if (document.body) this._themeWatch.observe(document.body, opts);
    },

    drawToCanvas(canvas, key, tint, contrast, brightness, saturation) {
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = 'low';
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const size = Math.min(canvas.width, canvas.height);
        this.drawKey(ctx, key, 0, 0, size, tint, contrast, brightness, saturation);
        this.applyTip(canvas, key);
    },

    /** Icon key + UI tint for a weapon id (weapons share shot sprites, the tint tells them apart). */
    weaponIconInfo(weaponId) {
        let id = String(weaponId || 'laser').toLowerCase().replace(/[\s-]+/g, '_');
        // Display names like "LASER" / "Rapid Fire" → config ids.
        if (id === 'normal') id = 'laser';
        if (id === 'rapidfire' || id === 'rapid_fire') id = 'rapid';
        if (id === 'spreadshot' || id === 'spread_shot') id = 'spread';
        const wcm = typeof weaponConfigManager !== 'undefined' ? weaponConfigManager : null;
        const w = wcm && wcm.getWeapon ? wcm.getWeapon(id) : null;
        const resolved = (w && w.id) || id;
        const key = (w && w.iconKey) || ('shot' + resolved.charAt(0).toUpperCase() + resolved.slice(1).replace(/_([a-z])/g, (_, c) => c.toUpperCase()));
        const tint = wcm && wcm.getWeaponUiColor ? wcm.getWeaponUiColor(resolved) : null;
        const name = String((w && w.name) || resolved).toUpperCase();
        return { key, tint, name, id: resolved };
    },

    /** HTML weapon icon: tinted per weapon and tilted 45° (see .ui-weapon-tilt). */
    weaponImgHtml(weaponId, size, className, tipLabel) {
        const info = this.weaponIconInfo(weaponId);
        const tip = tipLabel === undefined ? info.name : tipLabel;
        return `<span class="ui-weapon-tilt">${this.imgHtml(info.key, size, className, info.tint, tip)}</span>`;
    },

    /** Canvas weapon icon, same look as weaponImgHtml. */
    drawWeapon(ctx, weaponId, x, y, size, tintOverride) {
        const info = this.weaponIconInfo(weaponId);
        const cx = x + size / 2;
        const cy = y + size / 2;
        // Rotated square must fit the box: shrink by 1/√2.
        const inner = Math.max(8, Math.round(size / Math.SQRT2));
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.translate(cx, cy);
        ctx.rotate(Math.PI / 4);
        this.drawKey(ctx, info.key, -inner / 2, -inner / 2, inner, tintOverride || info.tint);
        ctx.restore();
    },

    drawWeaponToCanvas(canvas, weaponId) {
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        this.drawWeapon(ctx, weaponId, 0, 0, Math.min(canvas.width, canvas.height));
        this.applyTip(canvas, this.weaponIconInfo(weaponId).key, this.weaponIconInfo(weaponId).name);
    },
});

// Decode all vector icons up front so canvas HUDs have them on their first paint.
document.addEventListener('DOMContentLoaded', () => {
    try {
        if (typeof iconRenderer === 'undefined' || !iconRenderer.vectorIconImage) return;
        Object.keys(window.VF_VECTOR_ICONS.map).forEach((k) => iconRenderer.vectorIconImage(k, null));
    } catch (e) { /* optional */ }
});
