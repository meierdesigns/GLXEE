"use strict";

/**
 * Faction colour editor (sidebar entry COLORS): sets the main colour of each faction.
 * Stored in planetConfigManager (getFactionPlanetTheme().baseColor), so ships, planets and the GUI follow.
 * The class keeps its old name: settings, menu state and the editor dock address it as themeEditorUI.
 */
// Shipped with the editor: its chunk can load after an app.css that is older than this layout.
const FACTION_COLOR_CSS = `
/* Faction colour editor (replaces the theme editor body). */
html .theme-editor-overlay .fce-body { display: grid; grid-template-columns: 200px minmax(280px, 360px) minmax(0, 1fr); gap: 20px; flex: 1; min-height: 0; }
html .theme-editor-overlay .fce-list, html .theme-editor-overlay .fce-picker { display: flex; flex-direction: column; gap: 10px; min-height: 0; overflow: auto; }
html .theme-editor-overlay .fce-item { display: flex; align-items: center; gap: 10px; min-height: 52px; flex: none; }
html .theme-editor-overlay .fce-item i { width: 24px; height: 24px; background: var(--fce-color); border: 1px solid #05060a; }
html .theme-editor-overlay .fce-item.is-active { border-color: var(--fce-color); box-shadow: inset 5px 0 0 var(--fce-color); }
html .theme-editor-overlay .fce-sv { position: relative; flex: none; height: 300px; cursor: crosshair; touch-action: none;
    background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, var(--fce-hue)); }
html .theme-editor-overlay .fce-hue { position: relative; flex: none; height: 28px; cursor: ew-resize; touch-action: none;
    background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
html .theme-editor-overlay .fce-sv b, html .theme-editor-overlay .fce-hue b { position: absolute; pointer-events: none; border: 3px solid #fff; box-shadow: 0 0 0 2px #05060a; transform: translate(-50%, -50%); }
html .theme-editor-overlay .fce-sv b { width: 14px; height: 14px; border-radius: 50%; }
html .theme-editor-overlay .fce-hue b { width: 8px; height: 30px; top: 50%; }
html .theme-editor-overlay .fce-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
html .theme-editor-overlay .fce-row input { width: 160px; height: 40px; font: inherit; text-align: center; }
html .theme-editor-overlay .fce-swatches { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
html .theme-editor-overlay .fce-swatches button { height: 36px; border: 2px solid #05060a; cursor: pointer; }
html .theme-editor-overlay .fce-preview { display: flex; flex-direction: column; gap: 12px; padding: 14px; min-height: 0; overflow: auto;
    background: var(--color-background); color: var(--color-text); border: 2px solid var(--color-border); }
html .fce-preview .fcp-top { display: flex; gap: 18px; padding: 10px 12px; background: var(--color-surface); border-bottom: 3px solid var(--faction-accent); }
html .fce-preview .fcp-top strong { margin-right: auto; color: var(--color-primary); }
html .fce-preview .fcp-tabs { display: flex; gap: 6px; }
html .fce-preview .fcp-tabs span { flex: 1; padding: 8px; text-align: center; border: 1px solid var(--color-border); color: var(--color-text-secondary); }
html .fce-preview .fcp-tabs span.on { background: var(--color-primary); color: var(--color-background); }
html .fce-preview .fcp-main { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
html .fce-preview .fcp-menu { display: flex; flex-direction: column; gap: 10px; }
html .fce-preview button { min-height: 44px; padding: 0 18px; font: inherit; pointer-events: none;
    background: var(--color-surface); color: var(--color-text); border: 2px solid var(--color-border); }
html .fce-preview button.on { background: var(--color-primary); border-color: var(--color-primary); color: var(--color-background); }
html .fce-preview button:disabled { opacity: 0.45; }
html .fce-preview .fcp-card, html .fce-preview .fcp-dialog { padding: 12px; background: var(--color-background-light); border: 2px solid var(--color-border); }
html .fce-preview h4 { margin: 0 0 8px; color: var(--color-primary); }
html .fce-preview .fcp-ship { display: block; width: 108px; margin: 0 auto 10px; image-rendering: pixelated; }
html .fce-preview .fcp-stat { display: grid; grid-template-columns: 80px 1fr; align-items: center; gap: 8px; }
html .fce-preview .fcp-stat em { height: 10px; background: var(--color-surface); }
html .fce-preview .fcp-stat i { display: block; height: 100%; background: var(--faction-accent); }
html .fce-preview .fcp-dialog p { margin: 0 0 4px; }
html .fce-preview .fcp-dialog small { color: var(--color-text-secondary); }
html .fce-preview .fcp-dialog div { display: flex; justify-content: space-between; margin-top: 12px; }
`;

class ThemeEditorUI {
    constructor() {
        this.visible = false;
        this.overlay = null;
        this.factions = ['terran', 'kronax', 'voidborn', 'pirate', 'machine'];
        this.selected = 'terran';
        this.returnToSettings = false;
        this.returnToInGameSettings = false;
        this._keyHandler = (e) => {
            if (e.key !== 'Escape' || !this.visible) return;
            e.preventDefault();
            e.stopPropagation();
            this.hide();
        };
    }

    show(options) {
        const opts = options || {};
        this.returnToSettings = !!opts.returnToSettings;
        this.returnToInGameSettings = !!opts.returnToInGameSettings;
        this.visible = true;
        this.createUI();
        document.addEventListener('keydown', this._keyHandler, true);
        if (typeof menuStateManager !== 'undefined' && !opts.skipPersist) {
            menuStateManager.setScreen('theme-editor', {});
        }
    }

    hide() {
        if (!this.visible) return;
        this.visible = false;
        document.removeEventListener('keydown', this._keyHandler, true);
        if (this.overlay) {
            this.overlay.remove();
            this.overlay = null;
        }
        if (this.returnToInGameSettings) {
            this.returnToInGameSettings = false;
            this.returnToSettings = false;
            if (typeof settingsManager !== 'undefined') settingsManager.showSettings();
            return;
        }
        if (this.returnToSettings && typeof startScreenManager !== 'undefined') {
            this.returnToSettings = false;
            startScreenManager.showSettings = true;
            startScreenManager.showCredits = false;
            if (startScreenManager.hasActiveProfile && startScreenManager.hasActiveProfile()
                && typeof homeStationUI !== 'undefined') {
                if (!homeStationUI.isVisible) homeStationUI.show({ skipPersist: true });
                startScreenManager.show({ asOverlay: true, showSettings: true });
            } else {
                startScreenManager.show({ forceMenu: true });
            }
            return;
        }
        if (typeof menuStateManager !== 'undefined') menuStateManager.setScreen('start');
    }

    colorOf(id) {
        return String(planetConfigManager.getFactionPlanetTheme(id).baseColor).toLowerCase();
    }

    setColor(id, hex) {
        this.save(id, hex);
        this.refresh();
    }

    /** Store without moving the picker (a drag keeps its hue even at zero saturation). */
    save(id, hex) {
        planetConfigManager.setFactionMainColor(id, hex);
        if (typeof factionShipStyles !== 'undefined') {
            // A hue / saturation tweak on the hull would shift the picked colour.
            factionShipStyles.setColorOverride(id, 'hull', null, null);
        }
        if (this.overlay) this.paintShip();
    }

    createUI() {
        if (this.overlay) this.overlay.remove();
        this.overlay = document.createElement('div');
        this.overlay.className = 'theme-editor-overlay';
        const swatches = ['#3a6ea5', '#4fb3ff', '#2fbfb0', '#2f8f6b', '#6fbf3a', '#d4b03a',
            '#e08a2a', '#c44b2f', '#d6405a', '#c04aa0', '#7b2e86', '#8890a0'];
        this.overlay.innerHTML = `
            <style>${FACTION_COLOR_CSS}</style>
            <div class="theme-editor-panel">
                <h2 class="theme-editor-title">FACTION COLORS</h2>
                <p class="theme-editor-hint">Main color per faction · saves when you release the mouse</p>
                <div class="fce-body">
                    <aside class="fce-list">${this.factions.map((id) =>
                        `<button type="button" class="pe-btn fce-item" data-fce="${id}"><i></i>${id.toUpperCase()}</button>`).join('')}</aside>
                    <div class="fce-picker">
                        <div class="fce-sv"><b></b></div>
                        <div class="fce-hue"><b></b></div>
                        <label class="fce-row">HEX<input type="text" id="fceHex" maxlength="7" spellcheck="false"></label>
                        <div class="fce-swatches">${swatches.map((c) =>
                            `<button type="button" data-sw="${c}" style="background:${c}" title="${c.toUpperCase()}"></button>`).join('')}</div>
                    </div>
                    <div class="fce-preview">${this.previewHtml()}</div>
                </div>
                <div class="theme-editor-footer">
                    <button type="button" class="pe-btn" id="fceReset">RESET</button>
                    <button type="button" class="pe-btn" id="fceClose">CLOSE</button>
                </div>
            </div>`;
        document.body.appendChild(this.overlay);
        const q = (sel) => this.overlay.querySelector(sel);
        this.overlay.querySelectorAll('[data-fce]').forEach((b) => b.addEventListener('click', () => {
            this.selected = b.dataset.fce;
            this.refresh();
        }));
        this.overlay.querySelectorAll('[data-sw]').forEach((b) =>
            b.addEventListener('click', () => this.setColor(this.selected, b.dataset.sw)));
        this.bindDrag(q('.fce-sv'), (x, y) => { this.hsv.s = x; this.hsv.v = 1 - y; });
        this.bindDrag(q('.fce-hue'), (x) => { this.hsv.h = x * 360; });
        const hex = q('#fceHex');
        hex.addEventListener('change', () => {
            const v = '#' + hex.value.trim().replace(/^#/, '');
            if (/^#[0-9a-f]{6}$/i.test(v)) this.setColor(this.selected, v);
            else this.refresh();
        });
        hex.addEventListener('keydown', (e) => e.stopPropagation());
        q('#fceReset').addEventListener('click', () => this.setColor(this.selected, null));
        q('#fceClose').addEventListener('click', () => this.hide());
        this.refresh();
    }

    /** Drag on the colour field / hue bar: preview while moving, save on release. */
    bindDrag(el, apply) {
        const move = (e) => {
            const r = el.getBoundingClientRect();
            const clamp = (v) => Math.max(0, Math.min(1, v));
            apply(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
            this.paint(this.hsvToHex(this.hsv));
        };
        el.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            el.setPointerCapture(e.pointerId);
            move(e);
            el.addEventListener('pointermove', move);
            const up = () => {
                el.removeEventListener('pointermove', move);
                el.removeEventListener('pointerup', up);
                el.removeEventListener('pointercancel', up);
                this.save(this.selected, this.hsvToHex(this.hsv));
            };
            el.addEventListener('pointerup', up);
            el.addEventListener('pointercancel', up);
        });
    }

    previewHtml() {
        const bar = (label, pct) => `<div class="fcp-stat"><span>${label}</span><em><i style="width:${pct}%"></i></em></div>`;
        return `
            <div class="fcp-top"><strong>GLXEE · STATION</strong><span>CREDITS 12 480</span><span>ORE 312</span></div>
            <div class="fcp-tabs"><span class="on">HANGAR</span><span>SHOP</span><span>FACTIONS</span><span>LAUNCH</span></div>
            <div class="fcp-main">
                <div class="fcp-menu">
                    <button type="button" tabindex="-1" class="on">CONTINUE</button>
                    <button type="button" tabindex="-1">NEW GAME</button>
                    <button type="button" tabindex="-1">SETTINGS</button>
                    <button type="button" tabindex="-1" disabled>LOCKED</button>
                </div>
                <div class="fcp-card">
                    <h4>CURRENT SHIP</h4>
                    <canvas class="fcp-ship" width="1" height="1"></canvas>
                    ${bar('SPEED', 70)}${bar('HULL', 55)}${bar('ARMOR', 30)}${bar('DAMAGE', 45)}
                </div>
            </div>
            <div class="fcp-dialog">
                <p>Primary text on this faction.</p><small>Secondary text, hints and descriptions.</small>
                <div><button type="button" tabindex="-1">BACK</button><button type="button" tabindex="-1" class="on">CONFIRM</button></div>
            </div>`;
    }

    /** Same palette derivation as the live GUI (themeContextManager.ensureFactionPalette). */
    paint(color) {
        if (!this.overlay) return;
        const pal = colorPaletteSystem.expandPalette({
            name: 'preview', baseColor: color, secondBaseColor: themeContextManager.lightenHex(color, 0.72)
        });
        const root = this.overlay.querySelector('.fce-preview');
        const vars = {
            '--color-primary': pal.primary, '--color-secondary': pal.secondary, '--color-accent': pal.accent,
            '--color-background': pal.background, '--color-background-light': pal.backgroundLight,
            '--color-surface': pal.surface, '--color-border': pal.border, '--color-text': pal.text,
            '--color-text-secondary': pal.textSecondary, '--faction-accent': color
        };
        Object.keys(vars).forEach((k) => root.style.setProperty(k, vars[k]));
        const sv = this.overlay.querySelector('.fce-sv');
        sv.style.setProperty('--fce-hue', 'hsl(' + Math.round(this.hsv.h) + ',100%,50%)');
        sv.firstElementChild.style.left = (this.hsv.s * 100) + '%';
        sv.firstElementChild.style.top = ((1 - this.hsv.v) * 100) + '%';
        this.overlay.querySelector('.fce-hue b').style.left = (this.hsv.h / 3.6) + '%';
        this.overlay.querySelector('#fceHex').value = color.toUpperCase();
        this.overlay.querySelector('.fce-item.is-active').style.setProperty('--fce-color', color);
    }

    paintShip() {
        const canvas = this.overlay.querySelector('.fcp-ship');
        const px = typeof factionShipStyles !== 'undefined' && factionShipStyles.getPixelSprite
            ? factionShipStyles.getPixelSprite(this.selected, 'assault') : null;
        canvas.hidden = !px;
        if (!px) return;
        const colors = factionShipStyles.buildFactionColors(this.selected);
        canvas.width = px[0].length;
        canvas.height = px.length;
        const ctx = canvas.getContext('2d');
        px.forEach((row, y) => Array.from(row).forEach((v, x) => {
            if (!Number(v) || !colors[v]) return;
            ctx.fillStyle = colors[v];
            ctx.fillRect(x, y, 1, 1);
        }));
    }

    hexToHsv(hex) {
        const n = parseInt(hex.slice(1), 16);
        const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
        const v = Math.max(r, g, b), d = v - Math.min(r, g, b);
        let h = 0;
        if (d) h = v === r ? ((g - b) / d) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return { h: (h * 60 + 360) % 360, s: v ? d / v : 0, v: v };
    }

    hsvToHex(c) {
        const f = (n) => {
            const k = (n + c.h / 60) % 6;
            const x = c.v - c.v * c.s * Math.max(0, Math.min(k, 4 - k, 1));
            return Math.round(x * 255).toString(16).padStart(2, '0');
        };
        return '#' + f(5) + f(3) + f(1);
    }

    refresh() {
        if (!this.overlay) return;
        this.overlay.querySelectorAll('[data-fce]').forEach((b) => {
            b.classList.toggle('is-active', b.dataset.fce === this.selected);
            b.style.setProperty('--fce-color', this.colorOf(b.dataset.fce));
        });
        const color = this.colorOf(this.selected);
        this.hsv = this.hexToHsv(color);
        this.paint(color);
        this.paintShip();
    }
}
